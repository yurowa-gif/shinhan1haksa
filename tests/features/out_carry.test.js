/** C56 결정 109: 기간 끝에 마무리 못 한 2OUT을 다음 기간 끝까지 — 연결 시험(규칙 R35는 tests/rules). 1학기 말 2OUT → 여름방학에 면담·확정. R4 gas-fakes, 가짜 데이터만. */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const ADMIN = 'test.admin@example.com', T1 = 'test.teacher@example.com', T2 = 'fake.t2@example.com', ATT = 'test.attendance@example.com', HR = 'test.homeroom@example.com';
const MARK = 'ZZ-면담-표식';

/** 1학기(~7/17) 말에 2OUT이 된 학생들. keep: 방학 명단에 남는 학생 {id: 방학 담당 이메일}. prevFor: 1학기 말 2OUT을 만들 학생 수 */
function makeCarry(prevFor, opts) {
  const env = createGasEnv({ now: '2027-07-17T20:00:00' });
  env.seedFake({ stage1: true });
  env.asOwner((c) => c.addUser(T2, '가짜교사2', 'hall_teacher'));
  const term1 = env.rows('terms').find((t) => t.name === '2027 1학기');
  env.asOwner((c) => c.bulkAppend_('terms', [
    { name: '2027 여름방학', type: '방학', start_date: '2027-07-18', end_date: '2027-08-16', career_due: '', memo: '가짜' },
    { name: '2027 2학기', type: '학기', start_date: '2027-08-17', end_date: '2028-01-05', career_due: '', memo: '가짜' }].slice(0, (opts && opts.noFall) ? 1 : 2), ADMIN));
  const summer = env.rows('terms').find((t) => t.name === '2027 여름방학'), fall = env.rows('terms').find((t) => t.name === '2027 2학기') || null;
  const enr1 = env.rows('enrollments').filter((e) => e.term_id === term1.id && e.teacher_email === T1);
  const left = (s) => env.rows('status_changes').some((c) => c.student_id === s.id && c.item === '학사' && c.effective_date > '2027-07-17');
  const mine = env.rows('students').find((s) => !left(s) && enr1.some((e) => e.student_id === s.id));
  const moved = env.rows('students').find((s) => s.id !== mine.id && !left(s) && enr1.some((e) => e.student_id === s.id));
  const other = env.rows('students').find((s) => s.id !== mine.id && s.id !== moved.id && !left(s) && enr1.some((e) => e.student_id === s.id));
  const e1 = (s) => enr1.find((e) => e.student_id === s.id);
  // 여름방학 명단: moved(담당 T2로 바뀜), other(그대로). mine은 방학 명단에 없다
  env.asOwner((c) => c.bulkAppend_('enrollments', [moved, other].map((s) => ({ term_id: summer.id, student_id: s.id, teacher_email: s === moved ? T2 : T1, veritas: e1(s).veritas, commute_type: e1(s).commute_type, end_type: e1(s).end_type, memo: '' })), ADMIN));
  const rule = env.rows('violation_rules').find((r) => r.name.startsWith('휴대폰'));
  env.asOwner((c) => { c.ensureTermSheet_('violations', summer.id); if (fall) c.ensureTermSheet_('violations', fall.id); });
  const tab = (t) => 'violations_' + t.id.slice(0, 8);
  const addOut = (t, s, at) => env.asOwner((c) => c.appendRecord_(tab(t), { term_id: t.id, student_id: s.id, occurred_at: at, rule_id: rule.id, rule_name: rule.name, memo: '', detected_by: T1, entered_by: T1, status: '유효', source: '직접', source_exception_id: '', cancel_reason: '' }, ADMIN));
  const two = (t, s, d1, d2) => { addOut(t, s, d1 + 'T20:00:00'); addOut(t, s, d2 + 'T19:00:00'); };
  [mine, moved, other].slice(0, prevFor).forEach((s) => two(term1, s, '2027-07-16', '2027-07-17'));
  env.setNow('2027-07-20T10:00:00');
  const dorm = (s) => env.rows('status_changes').some((r) => r.student_id === s.id && r.item === '기숙사' && r.value === '입실');
  return { env, term1, summer, fall, mine, moved, other, two, addOut, typeOf: (s) => (dorm(s) ? '학사 및 기숙사 퇴실' : '학사 퇴실') };
}
const call = (x, who, fn, ...a) => plain(x.env.call(who, fn, ...a));
const targets = (x, who) => call(x, who, 'listOuts', { scope: 'targets' });
const rowOf = (l, s) => l.summary.find((r) => r.studentId === s.id);
const meet = (x, who, s, date) => call(x, who, 'saveOutMeeting', { studentId: s.id, date: date || '2027-07-20', content: MARK + ' 통화' });

test('1학기 말 2OUT → 여름방학: 방학 명단에 없는 학생도 퇴실 대상 탭에 "지난 기간"으로 나오고, 면담(지난 기간 담당)·퇴실 확정까지 끝난다 — 새 기간 OUT 수에는 더하지 않는다', () => {
  const x = makeCarry(1);
  const l = targets(x, ADMIN), r = rowOf(l, x.mine);
  assert.deepStrictEqual([r.carried, r.carriedTerm.name, r.count, r.curCount, r.state, r.label], [true, '2027 1학기', 2, 0, 'need', '퇴실 대상']);
  assert.strictEqual(l.items.filter((i) => i.studentId === x.mine.id && i.carried).length, 2, '지난 기간 OUT 줄');
  assert.ok(l.items.every((i) => !i.carried || i.canCancel === false), '지난 기간 OUT은 취소 못 한다');
  assert.deepStrictEqual([l.stats.out2Students, l.stats.out1Students], [0, 0], '새 기간 숫자에 더하지 않는다');
  // 면담: 방학 명단에 없는 학생이라 지난 기간 담당(T1)이 쓴다
  const t1 = rowOf(targets(x, T1), x.mine);
  assert.deepStrictEqual([t1.carried, t1.canMeeting, t1.isMine], [true, true, true]);
  assert.strictEqual(call(x, T1, 'saveOutMeeting', { studentId: x.mine.id, date: '2027-07-15', content: MARK }).ok, false, '2OUT이 된 날(7/17)보다 이른 날짜');
  const m = meet(x, T1, x.mine);
  assert.strictEqual(m.ok, true, JSON.stringify(m));
  const note = x.env.rows('counsel_notes', 'counsel').pop();
  const trigger = x.env.rows('violations_' + x.term1.id.slice(0, 8)).filter((v) => v.student_id === x.mine.id).sort((a, b) => (a.occurred_at < b.occurred_at ? -1 : 1))[1];
  assert.strictEqual(note.linked_violation_id, trigger.id, '연결 OUT은 지난 기간의 둘째 OUT');
  assert.ok(!JSON.stringify(x.env.rows('audit_log')).includes(MARK), '면담 내용은 운영 DB 어디에도 없다');
  const a = rowOf(targets(x, ADMIN), x.mine);
  assert.deepStrictEqual([a.state, a.canConfirm, !!a.meeting.noteId], ['recorded', true, true]);
  // 퇴실 확정(적용일은 방학 안)
  const g = call(x, ADMIN, 'confirmOutDismissal', x.mine.id);
  assert.strictEqual(g.ok, true, JSON.stringify(g));
  const base = { studentId: x.mine.id, type: x.typeOf(x.mine), requestedAt: '2027-07-20T09:30:00', dinner: '중단', docSubmitted: false, outDismissal: true };
  const tryEff = (eff) => { const i = Object.assign({ effectiveDate: eff }, base); const p = call(x, ADMIN, 'previewMove', i); return call(x, ADMIN, 'saveMove', i, p.expect || ''); };
  const ok = tryEff('2027-07-21'); assert.strictEqual(ok.ok, true, JSON.stringify(ok));
  // 방학 명단에 없는 학생도 입퇴실 확인서가 나온다(진짜 양식, PDF 변환만 흉내). 담당은 지난 기간 담당, 2OUT 사유는 종이에 적지 않는다
  let paper = ''; const pdf = plain(x.env.as(ADMIN, (c) => { c.sheetMakePdf_ = (h) => { paper = h; return { getBytes: () => [37, 80, 68, 70] }; }; return c.getMoveConfirmPdf(ok.id); }));
  assert.strictEqual(pdf.ok, true, JSON.stringify(pdf));
  assert.ok(paper.includes(x.mine.name) && !/2OUT/.test(paper), '이름이 있고 2OUT은 없다');
  assert.ok(x.env.rows('status_changes').some((c) => c.student_id === x.mine.id && c.item === '학사' && c.value === '퇴실' && c.reason === '2OUT 퇴실' && c.effective_date === '2027-07-21'));
  // 퇴실이 잡히면 지난 기간 퇴실 대상도 끝난다
  assert.strictEqual(rowOf(targets(x, ADMIN), x.mine), undefined);
  assert.deepStrictEqual(call(x, ADMIN, 'confirmOutDismissal', x.mine.id).ok, false);
});

test('담당이 바뀐 학생: 새 담당(T2)이 면담을 쓰고, 옛 담당(T1)은 거부 · 일반 상담일지는 지난 담당에게 열리지 않는다', () => {
  const x = makeCarry(2);
  const t2 = rowOf(targets(x, T2), x.moved);
  assert.deepStrictEqual([t2.carried, t2.canMeeting], [true, true]);
  const t1 = rowOf(targets(x, T1), x.moved);
  assert.ok(!t1 || (!t1.canMeeting && !t1.state), '옛 담당에게는 면담 칸이 없다');
  x.env.expectDenied(T1, 'counsel.out2.save', 'saveOutMeeting', { studentId: x.moved.id, date: '2027-07-20', content: MARK });
  x.env.expectDenied(T2, 'counsel.out2.save', 'saveOutMeeting', { studentId: x.mine.id, date: '2027-07-20', content: MARK });   // mine은 방학 명단에 없어 지난 담당(T1)만
  assert.strictEqual(x.env.rows('counsel_notes', 'counsel').length, 0);
  assert.strictEqual(meet(x, T2, x.moved).ok, true);
  const noteId = x.env.rows('counsel_notes', 'counsel').pop().id;
  x.env.expectDenied(T1, 'counsel.out2.cancel', 'cancelOutMeeting', noteId, '옛 담당이 취소');
  assert.strictEqual(call(x, T2, 'cancelOutMeeting', noteId, '새 담당이 취소합니다').ok, true);
  assert.strictEqual(meet(x, T2, x.moved).ok, true, '취소 뒤 다시 기록');
  assert.strictEqual(call(x, ADMIN, 'cancelOutMeeting', x.env.rows('counsel_notes', 'counsel').pop().id, '관리자가 취소합니다').ok, true);
  // 일반 상담일지: 지난 담당(T1)에게 열리지 않는다(counsel.save의 범위는 오늘 기간 명단)
  x.env.expectDenied(T1, 'counsel.save', 'saveCounselNote', { studentId: x.mine.id, date: '2027-07-20', type: '학습', target: '학생', content: '가짜 일반 상담', showToParent: false });
  // 지난 담당(T1)이 mine의 면담을 취소할 수 있다(방학 명단에 담당이 없으므로)
  assert.strictEqual(meet(x, T1, x.mine).ok, true);
  assert.strictEqual(call(x, T1, 'cancelOutMeeting', x.env.rows('counsel_notes', 'counsel').pop().id, '지난 담당이 취소').ok, true);
});

test('볼 수 있는 범위는 넓히지 않는다: 방학 명단에 없는 학생은 출결 담당·담임·다른 교사에게 안 보인다(관리자·지난 담당만)', () => {
  const x = makeCarry(1);
  for (const who of [ATT, HR, T2]) assert.strictEqual(rowOf(targets(x, who), x.mine), undefined, who);
  assert.ok(rowOf(targets(x, ADMIN), x.mine) && rowOf(targets(x, T1), x.mine));
});

test('두 기간 모두 대상이면 한 줄(지난 기간 먼저), 지난 기간 OUT은 새 기간 수에 더하지 않는다 · 홈 숫자는 한 번만 센다', () => {
  const x = makeCarry(3);
  x.two(x.summer, x.other, '2027-07-18', '2027-07-19');
  const l = targets(x, ADMIN);
  const rows = l.summary.filter((r) => r.studentId === x.other.id);
  assert.strictEqual(rows.length, 1, '한 줄');
  assert.deepStrictEqual([rows[0].carried, rows[0].count, rows[0].curCount], [true, 2, 2]);
  assert.ok(l.summary.slice(0, 3).every((r) => r.carried), '지난 기간이 먼저');
  assert.strictEqual(l.carriedCount, 3);
  assert.strictEqual(l.stats.out2Students, 1, '새 기간 퇴실 대상은 other 한 명');
  const home = call(x, ADMIN, 'getHomeData', 'admin').out;
  assert.deepStrictEqual([home.out2, home.carried, home.targets.n, home.targets.need], [3, 3, 3, 3], 'mine·moved·other 각각 한 번');
  assert.strictEqual(home.out1, 0);
  const th = call(x, T2, 'getHomeData', 'hall_teacher').out;   // T2는 moved의 방학 담당 — 내 학생(moved)·지난 기간 담당인 학생(없음)
  assert.deepStrictEqual([th.out2, th.carried], [1, 1], 'T2: 방학 담당인 moved 한 명(지난 기간 대상)');
});

test('여름방학이 끝나 2학기가 되면 지난 기간 퇴실 대상은 목록에서 사라진다(한 칸만 넘어간다)', () => {
  const x = makeCarry(2);
  assert.ok(rowOf(targets(x, ADMIN), x.mine));
  x.env.setNow('2027-08-18T10:00:00');   // 2학기 중 — 바로 앞 기간은 여름방학, 1학기 말 2OUT은 두 칸 전
  assert.strictEqual(rowOf(targets(x, ADMIN), x.mine), undefined);
  assert.strictEqual(call(x, ADMIN, 'confirmOutDismissal', x.mine.id).ok, false);
  x.env.expectDenied(T1, 'counsel.out2.save', 'saveOutMeeting', { studentId: x.mine.id, date: '2027-08-18', content: MARK });   // 방학 명단에 있던 학생이 아니라 지금 담당이 없다
});

test('첫 운영 기간(앞 기간 없음)·앞 기간 violations 탭이 없어도 오류 없이 지금처럼 동작한다', () => {
  const env = createGasEnv({ now: '2027-03-03T20:00:00' });
  env.seedFake({ stage1: true });
  const term = env.rows('terms').find((t) => t.name === '2027 1학기');
  env.asOwner((c) => c.bulkAppend_('terms', [{ name: '앞 기간(탭 없음)', type: '방학', start_date: '2027-01-01', end_date: '2027-02-27', career_due: '', memo: '가짜' }], ADMIN));
  const x = { env };
  const l = call(x, ADMIN, 'listOuts', { scope: 'targets' });
  assert.strictEqual(l.ok, true); assert.deepStrictEqual(l.summary, []);
  assert.ok(term);
});

test('시트 읽기 횟수가 지난 기간 퇴실 대상 학생 수만큼 늘지 않는다', () => {
  const reads = (n) => {
    const x = makeCarry(n);
    const proto = Object.getPrototypeOf(x.env.file('db').getSheetByName('students'));
    const orig = proto._cellsGet; let reads = 0;
    proto._cellsGet = function (r, c, nr, nc) { reads++; return orig.call(this, r, c, nr, nc); };
    try { assert.strictEqual(targets(x, ADMIN).carriedCount, n); } finally { proto._cellsGet = orig; }
    return reads;
  };
  const one = reads(1), three = reads(3);
  assert.strictEqual(three, one, '1명 ' + one + '번, 3명 ' + three + '번');
});

test('퇴실 적용일 한도(dismissUntil): 지금 기간 끝 다음 날까지, 기간 사이 빈 날에는 내일까지', () => {
  const x = makeCarry(3, { noFall: true });   // 여름방학 뒤 다음 기간 없음. other는 방학 명단에 남아 있는 지난 기간 퇴실 대상
  assert.strictEqual(meet(x, T1, x.other).ok, true);
  const mk = (s, who, req, eff) => { const i = { studentId: s.id, type: x.typeOf(s), requestedAt: req, effectiveDate: eff, dinner: '중단', docSubmitted: false, outDismissal: true }; const p = call(x, who, 'previewMove', i); return call(x, who, 'saveMove', i, p.expect || ''); };
  const late = mk(x.other, ADMIN, '2027-07-20T09:30:00', '2027-08-18');
  assert.strictEqual(late.ok, false); assert.ok(late.errors.some((e) => e.field === 'effectiveDate'), JSON.stringify(late));
  const edge = mk(x.other, ADMIN, '2027-07-20T09:30:00', '2027-08-17');
  assert.strictEqual(edge.ok, true, '방학 끝 다음 날은 된다: ' + JSON.stringify(edge));
  // 기간 사이 빈 날: 방학이 끝난 뒤(8/20) 방학 중 2OUT이 된 학생 — 내일(8/21)까지
  x.env.setNow('2027-08-16T21:00:00');
  x.two(x.summer, x.moved, '2027-08-15', '2027-08-16');
  x.env.setNow('2027-08-20T10:00:00');
  assert.strictEqual(meet(x, T2, x.moved, '2027-08-20').ok, true);   // 방학 담당(T2)
  const tooLate = mk(x.moved, ADMIN, '2027-08-20T09:30:00', '2027-08-22');
  assert.strictEqual(tooLate.ok, false); assert.ok(tooLate.errors.some((e) => e.field === 'effectiveDate'), JSON.stringify(tooLate));
  assert.strictEqual(mk(x.moved, ADMIN, '2027-08-20T09:30:00', '2027-08-21').ok, true, '빈 날에도 내일은 된다(예전에는 이미 지난 날짜가 한도였다)');
});

/* ───── C56 후속(Codex 지적 3건, 총괄 확인) ───── */

test('후속 1: 지난 기간 꼬리표(carried·carriedTerm·curCount)는 면담을 못 보는 출결 담당에게도 붙는다 — 면담 칸은 볼 수 있는 사람에게만', () => {
  const x = makeCarry(3);
  const row = rowOf(targets(x, ATT), x.other);
  assert.ok(row, '출결 담당은 방학 명단의 학생 OUT 수는 본다');
  assert.deepStrictEqual([row.carried, row.carriedTerm && row.carriedTerm.name, row.curCount, row.count], [true, '2027 1학기', 0, 2]);
  assert.deepStrictEqual([row.state, row.meeting, row.canMeeting, row.canConfirm], [undefined, undefined, undefined, undefined], '면담 칸은 없다');
  assert.ok(rowOf(targets(x, ADMIN), x.other).state, '관리자는 면담 칸이 있다');
});

test('후속 3: 방학 명단에 없는 학생의 면담을 지난 담당이 저장한 뒤 getCounselNotes로 읽을 수 있다 — 새 담당이 있으면 옛 담당에게는 안 열리고, 일반 상담일지·연결 없는 면담은 그대로 안 열린다', () => {
  const x = makeCarry(2);
  assert.strictEqual(meet(x, T1, x.mine).ok, true);
  const names = (who, s) => call(x, who, 'getCounselNotes', s.id).notes.map((n) => n.type + ':' + n.date);
  assert.deepStrictEqual(names(T1, x.mine), ['2OUT 학부모 면담:2027-07-20'], '지난 담당이 방금 쓴 면담을 읽는다');
  assert.strictEqual(names(ADMIN, x.mine).length, 1);
  // 일반 상담일지(연결 없음)·연결 OUT이 없는 2OUT형 행은 지난 담당에게 열리지 않는다
  x.env.asOwner((c) => {
    c.appendRecord_('counsel_notes', { student_id: x.mine.id, date: '2027-07-20', teacher_email: T1, type: '학습', target: '학생', linked_violation_id: '', content: '가짜 일반', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' }, ADMIN, 'counsel');
    c.appendRecord_('counsel_notes', { student_id: x.mine.id, date: '2027-07-20', teacher_email: T1, type: '2OUT 학부모 면담', target: '학부모', linked_violation_id: '', content: '가짜 연결 없음', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' }, ADMIN, 'counsel');
  });
  assert.deepStrictEqual(names(T1, x.mine), ['2OUT 학부모 면담:2027-07-20'], '연결된 2OUT 면담만 예외');
  assert.strictEqual(names(ADMIN, x.mine).length, 3);
  // 담당이 바뀐 학생: 새 담당(T2)은 읽고 옛 담당(T1)은 못 읽는다
  assert.strictEqual(meet(x, T2, x.moved).ok, true);
  assert.deepStrictEqual(names(T2, x.moved), ['2OUT 학부모 면담:2027-07-20']);
  assert.deepStrictEqual(names(T1, x.moved), [], '상담 날짜의 기간(방학)에 담당이 있으면 그 교사가 우선 — 옛 담당에게는 안 열린다');
});
