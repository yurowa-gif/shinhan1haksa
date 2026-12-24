/**
 * 결정 108~111 인수 시험(화면이 부르는 순서대로 끝까지 + 권한 경계). 기능 시험(out_carry·counsel_gate·results·facility)과 겹치지 않게 흐름과 경계만 본다. 가짜 데이터만.
 *  108·109: 1학기 말 2OUT → 여름방학 → 면담 기록 → 취소 → 다시 기록 → 퇴실 확정 → 확정 뒤 면담 취소 거부 → 퇴실 확정 취소 → 다시 지난 기간 퇴실 대상.
 *           담당이 바뀐 학생·방학 명단에 없는 학생·작성자 계정이 꺼진 경우. 방학 명단에 없는 학생의 이름·OUT 메모가 남의 응답에 나오지 않는다.
 *  110: 학사 교사는 결과 정리 보기에서 학사생 전체, 담임은 자기 반, 저장·되돌리기는 그대로 거부, 학생 기록 모아보기(Timeline)는 넓어지지 않는다.
 *  111: 시설 일지 친구 찾기는 한 글자(이름·초성·앞뒤 빈칸)로 이름이 나오지 않고, 남은 인원 수가 응답에 없다.
 */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const OWNER = 'owner@example.com', ADMIN = 'test.admin@example.com', T1 = 'test.teacher@example.com', T2 = 'fake.t2@example.com', ATT = 'test.attendance@example.com', HR = 'test.homeroom@example.com';
const MARK = 'ZZ108-면담-표식', OUTMEMO = 'ZZ109-OUT메모-표식', OUTMEMO2 = 'ZZ109-다른학생메모';
const call = (x, who, fn, ...a) => plain(x.env.call(who, fn, ...a));

/** 1학기(~7/17) 말 2OUT: mine(방학 명단 없음, 1학기 담당 T1), moved(방학 담당 T2). 오늘 = 여름방학 7/20 */
function world() {
  const env = createGasEnv({ now: '2027-07-17T20:00:00' });
  env.seedFake({ stage1: true });
  env.asOwner((c) => c.addUser(T2, '가짜교사2', 'hall_teacher'));
  const term1 = env.rows('terms').find((t) => t.name === '2027 1학기');
  env.asOwner((c) => c.bulkAppend_('terms', [{ name: '2027 여름방학', type: '방학', start_date: '2027-07-18', end_date: '2027-08-16', career_due: '', memo: '가짜' }], ADMIN));
  const summer = env.rows('terms').find((t) => t.name === '2027 여름방학');
  const enr1 = env.rows('enrollments').filter((e) => e.term_id === term1.id && e.teacher_email === T1);
  const left = (s) => env.rows('status_changes').some((c) => c.student_id === s.id && c.item === '학사' && c.effective_date > '2027-07-17');
  const cands = env.rows('students').filter((s) => !left(s) && enr1.some((e) => e.student_id === s.id));
  const mine = cands[0], moved = cands[1];
  const e1 = (s) => enr1.find((e) => e.student_id === s.id);
  env.asOwner((c) => c.bulkAppend_('enrollments', [{ term_id: summer.id, student_id: moved.id, teacher_email: T2, veritas: e1(moved).veritas, commute_type: e1(moved).commute_type, end_type: e1(moved).end_type, memo: '' }], ADMIN));
  const rule = env.rows('violation_rules').find((r) => r.name.startsWith('휴대폰'));
  env.asOwner((c) => c.ensureTermSheet_('violations', summer.id));
  const tab = 'violations_' + term1.id.slice(0, 8);
  const addOut = (s, at) => env.asOwner((c) => c.appendRecord_(tab, { term_id: term1.id, student_id: s.id, occurred_at: at, rule_id: rule.id, rule_name: rule.name, memo: s === mine ? OUTMEMO : OUTMEMO2,
    detected_by: T1, entered_by: T1, status: '유효', source: '직접', source_exception_id: '', cancel_reason: '' }, ADMIN));
  [mine, moved].forEach((s) => { addOut(s, '2027-07-16T20:00:00'); addOut(s, '2027-07-17T19:00:00'); });
  env.setNow('2027-07-20T10:00:00');
  const dorm = (s) => env.rows('status_changes').some((r) => r.student_id === s.id && r.item === '기숙사' && r.value === '입실');
  return { env, term1, summer, mine, moved, typeOf: (s) => (dorm(s) ? '학사 및 기숙사 퇴실' : '학사 퇴실') };
}
const targets = (x, who) => call(x, who, 'listOuts', { scope: 'targets' });
const rowOf = (x, who, s) => targets(x, who).summary.find((r) => r.studentId === s.id);
const meet = (x, who, s) => call(x, who, 'saveOutMeeting', { studentId: s.id, date: '2027-07-20', content: MARK + ' 통화' });
const liveNote = (x, s) => x.env.rows('counsel_notes', 'counsel').filter((n) => n.student_id === s.id && n.type === '2OUT 학부모 면담' && n.status === '유효');
const dismiss = (x, s, eff) => {
  const i = { studentId: s.id, type: x.typeOf(s), requestedAt: '2027-07-20T09:30:00', effectiveDate: eff || '2027-07-21', dinner: '중단', docSubmitted: false, outDismissal: true };
  const p = call(x, ADMIN, 'previewMove', i);
  return call(x, ADMIN, 'saveMove', i, p.expect || '');
};

test('결정 108·109 흐름: 1학기 말 2OUT → 방학에 면담 → 취소 → 다시 기록 → 퇴실 확정 → 확정 뒤 면담 취소 거부 → 확정 취소 → 다시 지난 기간 퇴실 대상', () => {
  const x = world();
  // ① 방학 명단에 없는 학생: 지난 기간 담당(T1)이 면담을 쓴다
  let r = rowOf(x, T1, x.mine);
  assert.deepStrictEqual([r.carried, r.state, r.canMeeting], [true, 'need', true]);
  assert.strictEqual(meet(x, T1, x.mine).ok, true);
  const n1 = liveNote(x, x.mine)[0];
  // ② 취소: 담당 아닌 교사(T2) 거부, 지금 담당(T1)은 된다 — noteId는 취소할 수 있는 사람의 응답에만
  assert.strictEqual(rowOf(x, T1, x.mine).meeting.noteId, n1.id);
  assert.strictEqual(rowOf(x, ADMIN, x.mine).meeting.noteId, n1.id);
  x.env.expectDenied(T2, 'counsel.out2.cancel', 'cancelOutMeeting', n1.id, '가짜 사유');
  assert.strictEqual(call(x, T1, 'cancelOutMeeting', n1.id, '가').ok, false, '사유 2자 이상');
  assert.strictEqual(call(x, T1, 'cancelOutMeeting', n1.id, '날짜 잘못').ok, true);
  assert.strictEqual(rowOf(x, ADMIN, x.mine).state, 'need', '취소하면 다시 면담 필요');
  const cancelAudit = x.env.rows('audit_log').filter((a) => a.sheet === 'counsel/counsel_notes' && a.row_id === n1.id && a.action === 'update');
  assert.strictEqual(cancelAudit[0].created_by, T1, '취소한 사람이 audit_log에');
  // ③ 다시 기록 → 퇴실 확정
  assert.strictEqual(meet(x, T1, x.mine).ok, true);
  const n2 = liveNote(x, x.mine)[0];
  assert.strictEqual(rowOf(x, ADMIN, x.mine).state, 'recorded');
  assert.strictEqual(call(x, ADMIN, 'confirmOutDismissal', x.mine.id).ok, true);
  const sv = dismiss(x, x.mine);
  assert.strictEqual(sv.ok, true, JSON.stringify(sv));
  // ④ 확정 뒤에는 관리자·옛 담당 모두 면담 취소 거부(쓰지 않는다). 관리자는 '확정에 쓰인 면담' 안내, 옛 담당(T1)은 퇴실이 잡혀 지난 기간 대상이 아니므로
  //    지금 담당이 아니어서 첫 판정에서 거부(denied) — 어느 쪽이든 취소되지 않는다
  const a4 = call(x, ADMIN, 'cancelOutMeeting', n2.id, '취소 시도');
  assert.strictEqual(a4.ok, false); assert.match(JSON.stringify(a4.errors), /퇴실 확정에 쓰인|퇴실이 잡힌/);
  x.env.expectDenied(T1, 'counsel.out2.cancel', 'cancelOutMeeting', n2.id, '취소 시도');
  assert.strictEqual(liveNote(x, x.mine).length, 1);
  assert.strictEqual(rowOf(x, ADMIN, x.mine), undefined, '퇴실이 잡히면 퇴실 대상에서 빠진다');
  // ⑤ 퇴실 확정(입퇴실 기록)을 취소하면 다시 지난 기간 퇴실 대상(면담은 기록된 채)
  const head = x.env.rows('status_changes').find((c) => c.student_id === x.mine.id && c.item === '학사' && c.value === '퇴실' && c.reason === '2OUT 퇴실' && c.status !== '취소');
  const pc = call(x, ADMIN, 'previewCancelMove', head.id);
  assert.strictEqual(pc.ok, true, JSON.stringify(pc));
  assert.strictEqual(call(x, ADMIN, 'cancelMove', head.id, '잘못 확정함', pc.expect).ok, true);
  r = rowOf(x, ADMIN, x.mine);
  assert.ok(r, '다시 퇴실 대상');
  assert.deepStrictEqual([r.carried, r.state], [true, 'recorded']);
  assert.strictEqual(call(x, T1, 'cancelOutMeeting', n2.id, '다시 면담').ok, true, '확정이 취소되면 면담도 다시 취소할 수 있다');
});

test('결정 108 경계: 담당이 바뀐 학생은 새 담당만 쓰고·취소하고(옛 담당 거부), 작성자 계정이 꺼져도 관리자가 취소한다', () => {
  const x = world();
  x.env.expectDenied(T1, 'counsel.out2.save', 'saveOutMeeting', { studentId: x.moved.id, date: '2027-07-20', content: MARK });
  assert.strictEqual(meet(x, T2, x.moved).ok, true);
  const n = liveNote(x, x.moved)[0];
  x.env.expectDenied(T1, 'counsel.out2.cancel', 'cancelOutMeeting', n.id, '옛 담당');
  assert.ok(!JSON.stringify(targets(x, T1)).includes(n.id), '옛 담당 응답에 noteId 없음');
  // 작성자(T2) 계정을 끈다 → T2는 아무것도 못 하고, 관리자는 취소할 수 있다
  const u = call(x, ADMIN, 'getUserList').users.find((v) => v.email === T2);
  assert.strictEqual(call(x, ADMIN, 'saveUser', { email: T2, name: u.name, roles: u.roles, homeroomClass: '', active: false }, u.token).ok, true);
  x.env.expectDenied(T2, 'counsel.out2.cancel', 'cancelOutMeeting', n.id, '꺼진 계정');
  assert.strictEqual(call(x, ADMIN, 'cancelOutMeeting', n.id, '작성자 계정 꺼짐').ok, true);
  assert.strictEqual(liveNote(x, x.moved).length, 0);
});

const HEAD = '학번,학년,반,번호,이름,성별,계열,학사,기숙사,베리타스,조식,석식,통학구분,담당교사이메일,학생구글계정,비고';
/** 지난 기간 명단에 한 학생 한 줄(지금 상태 그대로, 담당교사만 teacher로) */
function rosterLine(x, s, termId, teacher) {
  const e = x.env.rows('enrollments').find((r) => r.term_id === termId && r.student_id === s.id);
  const on = (item) => x.env.as(ADMIN, (c) => c.statusOn_(c.readAll_('status_changes'), s.id, item, '2027-07-17'));
  return [HEAD, [s.student_no, s.grade, s.class_no, s.number, s.name, s.gender, s.track, on('학사') === '입실' ? 'O' : 'X', on('기숙사') === '입실' ? 'O' : 'X',
    e.veritas === 'TRUE' ? 'O' : 'X', on('조식') === '실시' ? 'O' : 'X', on('석식') === '학사 석식' ? '학사' : on('석식') === '일반 석식' ? '일반' : '미실시', e.commute_type, teacher, s.email, ''].join(',')].join('\n');
}

test('결정 109 막힘 풀기(총괄 확인 길): 지난 담당 계정이 꺼진 새 명단 밖 학생 — 관리자가 지난 기간 명단에 그 학생 한 줄만 새 담당으로 올리면 새 담당이 면담·퇴실 확정까지 가고, 다른 학생의 명단·상태 행은 그대로, 꺼진 옛 담당은 거부', () => {
  const x = world();
  const u = call(x, ADMIN, 'getUserList').users.find((v) => v.email === T1);
  assert.strictEqual(call(x, ADMIN, 'saveUser', { email: T1, name: u.name, roles: u.roles, homeroomClass: '', active: false }, u.token).ok, true);
  x.env.expectDenied(T2, 'counsel.out2.save', 'saveOutMeeting', { studentId: x.mine.id, date: '2027-07-20', content: MARK });   // 막힌 상태
  const strip = (rows) => JSON.stringify(rows.map((r) => { const o = Object.assign({}, r); delete o.updated_at; delete o.updated_by; return o; }));
  const others = (rows) => rows.filter((r) => !(r.student_id === x.mine.id && r.term_id === x.term1.id));
  const enr0 = strip(others(x.env.rows('enrollments'))), sc0 = strip(x.env.rows('status_changes')), users0 = strip(x.env.rows('users')), stu0 = strip(x.env.rows('students'));
  const blank = ['학사', '기숙사', '조식', '석식'].filter((it) => x.env.as(ADMIN, (c) => c.statusOn_(c.readAll_('status_changes'), x.mine.id, it, '2027-07-20')) === '');
  const ctxR = call(x, ADMIN, 'getRosterContext'), t1 = ctxR.terms.find((t) => t.id === x.term1.id);
  const opts = { termId: x.term1.id, ymd: t1.defaultYmd };
  const text = rosterLine(x, x.mine, x.term1.id, T2);
  const p = call(x, ADMIN, 'previewRoster', text, opts);
  assert.strictEqual(p.ok, true, JSON.stringify(p).slice(0, 400));
  // 그 학생의 지금 상태와 같은 값으로 올렸으므로 상태 행은 새로 생기지 않는다 — 단, 가짜 자료에서 값이 비어 있던 항목(기숙사·조식)은 명단이 '퇴실·미실시'로 채운다(뜻은 같다)
  assert.deepStrictEqual([p.counts.updatedEnrollments, p.counts.newEnrollments, p.counts.newChanges, p.counts.newStudents, p.counts.updatedStudents], [1, 0, blank.length, 0, 0], JSON.stringify(p.counts));
  const r = call(x, ADMIN, 'commitRoster', text, opts, { counts: p.counts, termId: p.term.id, ymd: p.ymd });
  assert.strictEqual(r.ok, true, JSON.stringify(r).slice(0, 300));
  // 그 학생의 지난 기간 담당만 바뀌고, 나머지 명단·상태·학생·계정 행은 그대로
  assert.strictEqual(x.env.rows('enrollments').find((e) => e.term_id === x.term1.id && e.student_id === x.mine.id).teacher_email, T2);
  assert.strictEqual(strip(others(x.env.rows('enrollments'))), enr0, '다른 학생·다른 기간 명단 그대로');
  const sc1 = x.env.rows('status_changes');
  assert.strictEqual(strip(sc1.slice(0, JSON.parse(sc0).length)), sc0, '있던 상태 행 그대로(파일에 없는 학생을 퇴실시키지 않는다)');
  assert.deepStrictEqual(sc1.slice(JSON.parse(sc0).length).map((c) => [c.student_id === x.mine.id, c.item, c.value]).sort(),
    blank.map((it) => [true, it, it === '기숙사' || it === '학사' ? '퇴실' : '미실시']).sort(), '새 행은 그 학생의 빈 항목뿐');
  assert.strictEqual(strip(x.env.rows('students')), stu0);
  assert.strictEqual(strip(x.env.rows('users')), users0);
  assert.ok(!x.env.rows('enrollments').some((e) => e.term_id === x.summer.id && e.student_id === x.mine.id), '방학 명단에 넣지 않았다');
  // 새 담당(T2)이 면담 → 관리자 확정, 꺼진 옛 담당은 거부
  assert.strictEqual(meet(x, T2, x.mine).ok, true);
  x.env.expectDenied(T1, 'counsel.out2.save', 'saveOutMeeting', { studentId: x.mine.id, date: '2027-07-20', content: MARK });
  assert.strictEqual(rowOf(x, ADMIN, x.mine).state, 'recorded');
  assert.strictEqual(call(x, ADMIN, 'confirmOutDismissal', x.mine.id).ok, true);
  assert.strictEqual(dismiss(x, x.mine).ok, true);
  assert.strictEqual(rowOf(x, ADMIN, x.mine), undefined);
});

test('#417 ③ 경계: 새 명단 밖 학생의 연결된 2OUT 면담은 지난 담당이 읽고, 같은 학생의 방학 중 일반 상담일지와 담당이 바뀐 학생의 2OUT 면담은 옛 담당에게 안 나온다', () => {
  const x = world();
  assert.strictEqual(meet(x, T1, x.mine).ok, true);
  const out2 = liveNote(x, x.mine)[0];
  const GEN = 'ZZ417-일반상담-표식';
  // 방학 중 일반 상담일지: 방학 명단에 없는 학생이라 화면으로 쓸 담당이 없으므로 관리자가 시트에 남긴 줄로 둔다(counsel.save는 학사 교사만)
  x.env.asOwner((c) => c.appendRecord_('counsel_notes', { student_id: x.mine.id, date: '2027-07-20', teacher_email: ADMIN, type: '생활', target: '학생', linked_violation_id: '', content: GEN,
    agreement: '', agreement_to_parent: 'FALSE', profile_version: '', request_id: '', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' }, ADMIN, 'counsel'));
  assert.strictEqual(meet(x, T2, x.moved).ok, true);
  const movedNote = liveNote(x, x.moved)[0];
  // 시트에서 손으로 일반 상담일지에 지난 기간 OUT을 연결해 둔 줄도(화면은 일반 상담에 연결 OUT을 쓰지 않는다) 2OUT 면담이 아니므로 안 나온다 — 유형 조건이 지킨다
  const GEN2 = 'ZZ417-손연결-일반상담';
  x.env.asOwner((c) => c.appendRecord_('counsel_notes', { student_id: x.mine.id, date: '2027-07-20', teacher_email: ADMIN, type: '생활', target: '학생', linked_violation_id: out2.linked_violation_id, content: GEN2,
    agreement: '', agreement_to_parent: 'FALSE', profile_version: '', request_id: '', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' }, ADMIN, 'counsel'));
  const mineView = call(x, T1, 'getCounselNotes', x.mine.id), mineText = JSON.stringify(mineView);
  assert.ok(!mineText.includes(GEN2), '연결 OUT이 있어도 일반 상담일지는 안 나온다');
  assert.ok(mineView.notes.some((n) => n.id === out2.id), '지난 담당은 연결된 2OUT 면담을 읽는다');
  assert.ok(mineText.includes(MARK), '면담 내용도');
  assert.ok(!mineText.includes(GEN), '방학 중 일반 상담일지는 안 나온다');
  const movedText = JSON.stringify(call(x, T1, 'getCounselNotes', x.moved.id));
  assert.ok(!movedText.includes(movedNote.id) && !movedText.includes(MARK), '담당이 바뀐 학생의 2OUT 면담은 옛 담당에게 안 나온다');
  // 새 담당·관리자에게는 나온다(감시가 헛돌지 않게)
  assert.ok(JSON.stringify(call(x, T2, 'getCounselNotes', x.moved.id)).includes(movedNote.id));
  assert.ok(JSON.stringify(call(x, ADMIN, 'getCounselNotes', x.mine.id)).includes(GEN));
});

test('결정 109 누출: 새 기간 명단에 없는 학생의 이름·OUT 메모가 담임·출결 담당·다른 교사·다른 학생·다른 학부모의 응답 어디에도 없다', () => {
  const x = world();
  const name = x.mine.name;
  assert.strictEqual(x.env.rows('students').filter((s) => s.name === name).length, 1, '이름이 겹치지 않는 학생으로 본다');
  const otherSt = x.env.rows('students').find((s) => s.email === 'fake.student03@example.com'), otherPa = 'fake.parent03@example.com';
  assert.ok(otherSt.id !== x.mine.id && otherSt.id !== x.moved.id);
  const askers = [[HR, 'homeroom'], [ATT, 'attendance'], [T2, 'hall_teacher'], ['fake.student03@example.com', 'student'], [otherPa, 'parent']];
  const leaks = [];
  for (const [who, role] of askers) {
    const calls = [['getHomeData', role]];
    if (['homeroom', 'attendance', 'hall_teacher'].includes(role)) calls.push(['listOuts', { scope: 'targets' }], ['listOuts', { scope: 'term' }], ['listOuts', {}], ['getOutContext', '2027-07-20'], ['listExceptions', {}]);
    if (role === 'hall_teacher' || role === 'attendance') calls.push(['getResultGrid', { from: '2027-07-18', to: '2027-07-20', all: true }]);   // 방학(지금 기간) 날짜만 — 1학기 날짜는 그 기간 명단으로 보는 것이 맞다
    if (role === 'student' || role === 'parent') calls.push(['getPortalHome']);
    for (const [fn, ...a] of calls) {
      let text;
      try { text = JSON.stringify(call(x, who, fn, ...a)); } catch (e) { text = ''; }
      if (text.includes(name) || text.includes(OUTMEMO) || text.includes(x.mine.id)) leaks.push(who + ' ' + fn + ' ' + JSON.stringify(a));
    }
  }
  assert.deepStrictEqual(leaks, []);
  // 볼 수 있는 사람(관리자·지난 기간 담당)에게는 나온다 — 감시가 헛돌지 않게
  assert.ok(JSON.stringify(targets(x, ADMIN)).includes(OUTMEMO) && JSON.stringify(targets(x, T1)).includes(name));
});

test('결정 110: 학사 교사는 결과 정리 보기에서 학사생 전체, 담임은 자기 반, 저장·되돌리기는 거부, 학생 기록 모아보기는 넓어지지 않는다', () => {
  const env = createGasEnv({ now: '2027-03-10T20:00:00' });
  env.seedFake({ stage1: true });
  const term = env.rows('terms').find((t) => t.name === '2027 1학기');
  const enrolled = new Set(env.rows('enrollments').filter((e) => e.term_id === term.id).map((e) => e.student_id));
  const mineIds = new Set(env.rows('enrollments').filter((e) => e.term_id === term.id && e.teacher_email === T1).map((e) => e.student_id));
  const notMine = env.rows('students').find((s) => enrolled.has(s.id) && !mineIds.has(s.id));
  const g = call({ env }, T1, 'getResultGrid', { from: '2027-03-08', to: '2027-03-10', all: true });
  assert.ok(g.ok && g.students.length > mineIds.size && g.students.some((s) => s.id === notMine.id), '학사 교사: 담당 아닌 학생도 보인다');
  env.expectAllowed(T1, 'getResultCell', notMine.id, '2027-03-08');
  env.expectAllowed(T1, 'getResultRecords', notMine.id, '2027-03-02', '2027-03-10');
  const hrClass = env.rows('users').find((u) => u.email === HR).homeroom_class;
  const gh = call({ env }, HR, 'getResultGrid', { from: '2027-03-08', to: '2027-03-10', all: true });
  assert.ok(gh.students.length && gh.students.every((s) => s.grade + '-' + s.classNo === hrClass), '담임: 자기 반만 ' + hrClass);
  const otherClass = env.rows('students').find((s) => enrolled.has(s.id) && s.grade + '-' + s.class_no !== hrClass);
  env.expectDenied(HR, 'exception.view', 'getResultCell', otherClass.id, '2027-03-08');
  for (const fn of ['previewResults', 'saveResults', 'cancelResult']) env.expectDenied(T1, 'exception.confirm', fn, {}, '');
  env.expectDenied(T1, 'timeline.view', 'getStudentTimeline', notMine.id);
});

test('결정 111: 시설 일지 친구 찾기 — 한 글자(이름·초성·앞뒤 빈칸·전각 빈칸)로는 이름이 나오지 않고, 두 글자부터 찾으며, 남은 인원 수는 응답에 없다', () => {
  const env = createGasEnv({ now: '2027-03-10T20:00:00' });
  env.seedFake({ stage1: true });
  const ST = 'test.student@example.com';
  const term = env.rows('terms').find((t) => t.name === '2027 1학기');
  const enrolled = new Set(env.rows('enrollments').filter((e) => e.term_id === term.id).map((e) => e.student_id));
  const friend = env.rows('students').find((s) => enrolled.has(s.id) && s.email !== ST);
  const search = (q) => call({ env }, ST, 'searchFacilityStudents', q, '2027-03-10');
  const cho = env.as(ST, (c) => c.facChosung_(friend.name));
  const one = [friend.name[0], ' ' + friend.name[0], friend.name[0] + ' ', ' ' + friend.name[0] + ' ', cho[0], cho[0] + ' ', ' ' + cho[0], cho[0] + '\u3000', '\t' + cho[0] + '\n', ' ', '', 'ㅎ'];
  for (const q of one) {
    const r = search(q);
    assert.deepStrictEqual(Object.keys(r).sort(), ['ok', 'results'], JSON.stringify(q));
    assert.deepStrictEqual(r.results, [], '한 글자 ' + JSON.stringify(q));
  }
  const two = search(friend.name.slice(0, 2));
  assert.ok(two.results.some((h) => h.name === friend.name), '두 글자부터 찾는다');
  assert.ok(search(cho.slice(0, 2)).results.some((h) => h.name === friend.name), '초성 두 글자');
  assert.deepStrictEqual(Object.keys(two).sort(), ['ok', 'results'], '남은 인원 수 칸 없음');
  assert.ok(two.results.every((h) => Object.keys(h).sort().join() === 'handle,name'), '이름과 표식뿐');
  // 많이 걸리는 초성 두 글자도 8명까지, 몇 명 더 있는지는 없다
  const many = ['ㄱㅁ', 'ㅇㅅ', 'ㄱㅅ', 'ㅂㅎ', 'ㅈㅇ', 'ㅇㅇ', 'ㄱㅇ'].map(search);
  assert.ok(many.every((r) => r.results.length <= 8 && Object.keys(r).length === 2));
});
