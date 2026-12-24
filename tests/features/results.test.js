/** C33 F11 출결 결과 정리 격자: 순수 도우미 + 서버 함수(권한·락·stale·대체·자동 OUT·메일 합치기·끝난 기간). gas-fakes, 가짜 데이터만. */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const ATT = 'test.attendance@example.com', ADMIN = 'test.admin@example.com';
const RT = 'fake.rt@fakeschool.invalid', RH = 'fake.rh@fakeschool.invalid';
const D1 = '2027-03-08', D2 = '2027-03-09';

function makeEnv(now) {
  const env = createGasEnv({ now: now || '2027-03-10T20:00:00' });
  env.seedFake({ stage1: true });
  const term = env.rows('terms').find((t) => t.name === '2027 1학기');
  const late = env.rows('status_changes').find((c) => c.item === '학사' && c.effective_date === '2027-03-15');
  const students = env.rows('students').filter((s) => !late || s.id !== late.student_id);
  const enr = (sid) => env.rows('enrollments').find((e) => e.term_id === term.id && e.student_id === sid);
  const a = students[2], b = students[3];
  env.asOwner((c) => {
    c.addUser(RT, '실가짜담당', 'hall_teacher'); c.addUser(RH, '실가짜담임', 'homeroom', '1-1');
    c.updateRecord_('users', env.rows('users').find((u) => u.email === RH).id, { homeroom_class: a.grade + '-' + a.class_no }, ADMIN);
    c.updateRecord_('enrollments', enr(a.id).id, { teacher_email: RT }, ADMIN);
  });
  const etab = () => env.rows('exceptions_' + term.id.slice(0, 8));
  const vtab = () => env.rows('violations_' + term.id.slice(0, 8));
  const range = { from: D1, to: '2027-03-12' };
  const cell = (s, o) => Object.assign({ studentId: s.id, date: D1, kind: '결석', type: '미인정결석', blocks: '', reason: '' }, o || {});
  const prev = (who, cells) => plain(env.call(who, 'previewResults', { range, cells }));
  const save = (who, cells, sig) => {
    const sent = [];
    const r = plain(env.as(who, (c) => {
      c.MailApp = { sendEmail(to, subject, body) { sent.push({ to, body }); }, getRemainingDailyQuota: () => 100 };
      const p = sig === undefined ? c.previewResults({ range, cells }) : { sig };
      return c.saveResults({ range, cells }, p.sig);
    }));
    return { r, sent };
  };
  return { env, term, a, b, etab, vtab, range, cell, prev, save };
}

test('순수: 유형 선택지는 R22 대응(결석·지각·조퇴 + 가정사유), 기본 시간, 메일 합치기', () => {
  const env = createGasEnv({ now: '2027-03-10T20:00:00' });
  const o = plain(env.asOwner((c) => c.resOptions_(['병결', '병지각', '병조퇴', '미인정결석', '미인정지각', '미인정조퇴', '가정사유', '학원', '기타'])));
  assert.deepStrictEqual(o['결석'].map((x) => x.type), ['병결', '미인정결석', '가정사유']);
  assert.deepStrictEqual(o['지각'].map((x) => x.type), ['병지각', '미인정지각', '가정사유']);
  assert.deepStrictEqual(o['조퇴'].map((x) => x.recognized), [true, false, true]);
  assert.ok(!JSON.stringify(o).includes('학원') && !JSON.stringify(o).includes('기타'), '학원·기타는 선택지에 없다');
  const blocks = [{ start: '18:00', end: '20:00' }, { start: '20:00', end: '22:00' }];
  const d = (k) => plain(env.asOwner((c) => c.resDefaultBlocks_(k, blocks)));
  assert.deepStrictEqual([d('결석'), d('지각'), d('조퇴')], ['ALL', '18:00-20:00', '20:00-22:00']);
  const m = plain(env.asOwner((c) => c.resMergeMails_([{ to: ['b@x', 'A@x'], body: '하나' }, { to: ['a@x', 'c@x'], body: '둘' }, { to: ['c@x'], body: '둘' }, { to: ['d@x'], body: '셋' }])));
  assert.deepStrictEqual(m.map((x) => x.to), [['b@x'], ['a@x'], ['c@x'], ['d@x']], '사람마다 한 통(받는 사람 목록이 달라도)');
  const a = m.find((x) => x.to[0] === 'a@x');
  assert.ok(a.body.includes('2건') && a.body.includes('하나') && a.body.includes('둘'), a.body);
  assert.ok(m.find((x) => x.to[0] === 'c@x').body === '둘', '같은 본문은 한 번만');
  assert.strictEqual(m.find((x) => x.to[0] === 'd@x').body, '셋');
});

test('권한: 보기=exception.view, 저장·취소=exception.confirm. 담당 교사는 자기 학생만 보고 저장은 못 한다', () => {
  const x = makeEnv();
  for (const fn of ['getResultGrid', 'getResultTotals']) {
    x.env.expectAllowed(ATT, fn, x.range);
    x.env.expectAllowed(ADMIN, fn, x.range);
    x.env.expectAllowed(RT, fn, x.range);
  }
  for (const fn of ['previewResults', 'saveResults', 'cancelResult']) x.env.expectDenied(RT, 'exception.confirm', fn, {}, '');
  x.env.expectDenied(RH, 'exception.confirm', 'previewResults', {});
  const g = plain(x.env.call(RT, 'getResultGrid', { from: D1, to: D1, all: true }));
  const nAll = plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: D1, all: true })).students.length;
  assert.ok(g.ok && g.students.length === nAll && nAll > 1, '학사 교사는 보기에서 학사생 전체(결정 110): ' + g.students.length + '/' + nAll);
  assert.ok(plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: D1, all: true })).students.length > 1);
});

test('저장: 미인정결석 → 확정 행 1 + 자동 1OUT, 격자에 ×·미인정, 같은 학생 같은 날은 한 묶음', () => {
  const x = makeEnv();
  const { r } = x.save(ATT, [x.cell(x.a), x.cell(x.a, { kind: '조퇴', type: '병조퇴', blocks: '' })]);
  assert.strictEqual(r.ok, false, '결석과 조퇴는 한 날에 함께 못 넣는다(R22 결석 우선): ' + JSON.stringify(r));
  const ok = x.save(ATT, [x.cell(x.a)]);
  assert.strictEqual(ok.r.ok, true, JSON.stringify(ok.r));
  const rows = x.etab().filter((e) => e.student_id === x.a.id && e.status === '확정');
  assert.deepStrictEqual([rows.length, rows[0].type, rows[0].blocks, rows[0].confirmed_by], [1, '미인정결석', 'ALL', ATT]);
  assert.strictEqual(x.vtab().filter((v) => v.student_id === x.a.id && v.status === '유효').length, 1);
  const g = plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: D1, all: true }));
  assert.deepStrictEqual(g.cells[x.a.id][D1].slice(1), ['×', 1]);
});

test('stale: 미리보기 뒤 다른 사람이 바꾸면 저장 거절, sig 없으면 거절', () => {
  const x = makeEnv();
  const p = x.prev(ATT, [x.cell(x.a)]);
  x.env.setNow('2027-03-10T20:05:00');
  assert.strictEqual(plain(x.env.call(ADMIN, 'saveException', { studentId: x.b.id, from: D1, to: D1, blocks: 'ALL', type: '병결', reason: '' })).ok, true);
  const r = plain(x.env.call(ATT, 'saveResults', { range: x.range, cells: [x.cell(x.a)] }, p.sig));
  assert.strictEqual(r.stale, true);
  assert.strictEqual(plain(x.env.call(ATT, 'saveResults', { range: x.range, cells: [x.cell(x.a)] }, '')).stale, true);
  assert.strictEqual(x.etab().filter((e) => e.student_id === x.a.id).length, 0);
});

test('대체: 사전 특이사항을 결과로 바꾸면 그날 겹치는 행만 취소(자동 사유)·경고, 겹치지 않는 행은 유지', () => {
  const x = makeEnv();
  x.env.call(ADMIN, 'saveException', { studentId: x.a.id, from: D1, to: D2, blocks: 'ALL', type: '학원(보강 포함)', reason: '' });
  const p = x.prev(ATT, [x.cell(x.a, { type: '병결' })]);
  assert.ok(p.ok && p.replaceCount === 1 && p.warnings.some((w) => w.includes('사전 특이사항 "학원(보강 포함)"')), JSON.stringify(p));
  assert.strictEqual(x.save(ATT, [x.cell(x.a, { type: '병결' })]).r.ok, true);
  const rows = x.etab().filter((e) => e.student_id === x.a.id);
  const d1 = rows.filter((e) => e.date === D1), d2 = rows.filter((e) => e.date === D2);
  assert.deepStrictEqual(d1.map((e) => [e.type, e.status, e.cancel_reason]).sort(), [['병결', '확정', ''], ['학원(보강 포함)', '취소', '결과 정리에서 바꿈']]);
  assert.deepStrictEqual(d2.map((e) => e.status), ['확정'], '다른 날 행은 그대로');
  // 겹치지 않는 부분 특이사항은 둘 다 둔다: D2 지각(첫 블록) 결과 + 마지막 블록 학원
  const y = makeEnv();
  const cellInfo = plain(y.env.call(ATT, 'getResultCell', y.a.id, D1));
  const last = cellInfo.blocks[cellInfo.blocks.length - 1];
  y.env.call(ADMIN, 'saveException', { studentId: y.a.id, from: D1, to: D1, blocks: last.start + '-' + last.end, type: '학원(보강 포함)', reason: '' });
  const q = y.save(ATT, [y.cell(y.a, { kind: '지각', type: '병지각' })]);
  assert.strictEqual(q.r.ok, true, JSON.stringify(q.r));
  assert.strictEqual(q.r.replaced, 0);
  assert.deepStrictEqual(y.etab().filter((e) => e.student_id === y.a.id && e.status === '확정').map((e) => e.type).sort(), ['병지각', '학원(보강 포함)']);
});

test('검증: 쓸 수 없는 유형·미래 날짜·범위 밖 학생·조퇴가 결석 시간·중복은 거절', () => {
  const x = makeEnv();
  const bad = (c) => x.prev(ATT, [c]);
  assert.strictEqual(bad(x.cell(x.a, { type: '학원' })).ok, false);
  assert.strictEqual(bad(x.cell(x.a, { type: '미인정지각' })).ok, false, '결석에 지각 유형');
  assert.strictEqual(bad(x.cell(x.a, { date: '2027-03-11' })).ok, false, '오늘(3/10) 이후');
  assert.strictEqual(bad(x.cell({ id: 'nope' })).ok, false);
  assert.strictEqual(x.prev(ATT, [x.cell(x.a), x.cell(x.a)]).ok, false, '중복');
  assert.strictEqual(bad(x.cell(x.a, { kind: '조퇴', type: '가정사유', blocks: 'ALL' })).ok, false, '가정사유 ALL은 결석');
  assert.strictEqual(plain(x.env.call(ATT, 'previewResults', { range: x.range, cells: [] })).ok, false);
});

test('취소: 사유 2자 이상, 결과 행·자동 OUT 함께 취소, 이미 취소되면 stale', () => {
  const x = makeEnv();
  assert.strictEqual(x.save(ATT, [x.cell(x.a)]).r.ok, true);
  const tok = () => plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: '2027-03-12', all: true })).token;
  const inp = (o) => Object.assign({ studentId: x.a.id, date: D1, kind: '결석', reason: '잘못 입력', range: x.range, token: tok() }, o || {});
  assert.strictEqual(plain(x.env.call(ATT, 'cancelResult', inp({ reason: '아' }))).ok, false);
  x.env.expectDenied(RT, 'exception.confirm', 'cancelResult', inp());
  const r = plain(x.env.call(ATT, 'cancelResult', inp()));
  assert.deepStrictEqual([r.ok, r.out.canceled], [true, 1]);
  assert.strictEqual(x.vtab().filter((v) => v.student_id === x.a.id && v.status === '유효').length, 0);
  assert.strictEqual(plain(x.env.call(ATT, 'cancelResult', inp())).stale, true);
});

test('메일: 담당 교사에게 한 번에 여러 건이어도 받는 사람마다 한 통', () => {
  const x = makeEnv();
  x.env.scriptProps.MAIL_ENABLED = 'true';
  const { r, sent } = x.save(ATT, [x.cell(x.a), x.cell(x.a, { date: D2 })]);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.out.created, 2, '날짜가 다르면 다른 묶음 = 2OUT');
  const count = {};
  sent.forEach((m) => { count[m.to] = (count[m.to] || 0) + 1; });
  assert.ok(Object.keys(count).length >= 1 && Object.values(count).every((n) => n === 1), JSON.stringify(count));
});

test('끝난 기간: 종료 14일 안은 저장 가능(안내), 지나면 읽기만', () => {
  const end = (n) => makeEnv('2027-03-10T20:00:00');
  const x = end();
  const t = x.term;
  x.env.asOwner((c) => c.updateRecord_('terms', t.id, { end_date: '2027-03-09' }, ADMIN));
  const p = x.prev(ATT, [x.cell(x.a)]);
  assert.ok(p.ok && p.ended && p.warnings.some((w) => w.includes('끝난 운영 기간의 기록 정리')), JSON.stringify(p));
  x.env.setNow('2027-03-30T09:00:00');
  const q = x.prev(ATT, [x.cell(x.a)]);
  assert.strictEqual(q.ok, false);
  const g = plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: D2, all: true }));
  assert.deepStrictEqual([g.ok, g.editable], [true, false]);
});

test('누적: 학생별 결석·지각·조퇴 인정/미인정(칸마다 1), 기록 목록에 자동 OUT 표시', () => {
  const x = makeEnv();
  assert.strictEqual(x.save(ATT, [x.cell(x.a), x.cell(x.a, { date: D2, type: '병결' })]).r.ok, true);
  const t = plain(x.env.call(ATT, 'getResultTotals', { from: D1, to: '2027-03-12', all: true }));
  const row = t.rows.find((q) => q.student.id === x.a.id);
  assert.deepStrictEqual([row.total['결석']['미인정'], row.total['결석']['인정']], [1, 1]);
  assert.deepStrictEqual([t.sum['결석']['미인정'], t.sum['결석']['인정']], [1, 1]);
  const rec = plain(x.env.call(ATT, 'getResultRecords', x.a.id, D1, '2027-03-12'));
  assert.deepStrictEqual(rec.records.map((q) => [q.date, q.autoOut]), [[D1, true], [D2, false]]);
  assert.ok(!JSON.stringify(rec).includes('@'), '이메일 없음');
});

test('R22 보충: 같은 학생·같은 날은 F11 묶음 하나, 학원 같은 사전 특이사항은 결과 취소가 건드리지 않고, 누적에 학습량(빠진 시간 까닭별)이 나온다', () => {
  const x = makeEnv();
  const info = plain(x.env.call(ATT, 'getResultCell', x.a.id, D1));
  const last = info.blocks[info.blocks.length - 1];
  x.env.call(ADMIN, 'saveException', { studentId: x.a.id, from: D1, to: D1, blocks: last.start + '-' + last.end, type: '학원(보강 포함)', reason: '' });
  assert.strictEqual(x.save(ATT, [x.cell(x.a, { kind: '지각', type: '병지각' })]).r.ok, true);
  const mine = x.etab().filter((e) => e.student_id === x.a.id && e.status === '확정');
  const res = mine.find((e) => e.type === '병지각');
  assert.strictEqual(res.group_id, 'F11:' + x.a.id + ':' + D1);
  const tok = () => plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: '2027-03-12', all: true })).token;
  const c = plain(x.env.call(ATT, 'cancelResult', { studentId: x.a.id, date: D1, kind: '지각', reason: '잘못 입력', range: x.range, token: tok() }));
  assert.strictEqual(c.ok, true, JSON.stringify(c));
  const after = x.etab().filter((e) => e.student_id === x.a.id);
  assert.deepStrictEqual(after.map((e) => [e.type, e.status]).sort(), [['병지각', '취소'], ['학원(보강 포함)', '확정']], '학원 행은 그대로');
  const t = plain(x.env.call(ATT, 'getResultTotals', { from: D1, to: '2027-03-12', all: true }));
  const row = t.rows.find((q) => q.student.id === x.a.id).total;
  assert.ok(row['학습량'].days >= 1 && row['학습량'].minutes > row['학습량'].studiedMinutes, JSON.stringify(row['학습량']));
  assert.ok(Object.keys(row['학습량'].missedMinutes).length >= 1, '빠진 시간 까닭');
  assert.ok(t.sum['학습량'].minutes >= row['학습량'].minutes);
});

test('C47 getResultTotals rows.outs: 이번 기간 살아 있는 OUT 합계(자동 1OUT 포함, 취소 제외, 범위와 상관없음), 다른 학생은 0 — 권한은 그대로', () => {
  const x = makeEnv();
  const totals = (from, to) => plain(x.env.call(ATT, 'getResultTotals', { from, to, all: true }));
  const outsOf = (t, id) => t.rows.find((q) => q.student.id === id).outs;
  assert.strictEqual(plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: '2027-03-12', all: true })).endLabel, '정상 종료', '격자 응답에 정상 종료 글자');
  const t0 = totals(D1, '2027-03-12');
  assert.ok(t0.rows.every((r) => r.outs === 0), '시작은 전부 0');
  const s = x.save(ATT, [x.cell(x.a)]);
  assert.strictEqual(s.r.ok, true, JSON.stringify(s.r));
  const t1 = totals(D1, '2027-03-12');
  assert.strictEqual(outsOf(t1, x.a.id), 1, '미인정결석 → 자동 1OUT');
  assert.strictEqual(outsOf(t1, x.b.id), 0);
  assert.strictEqual(outsOf(totals(D2, '2027-03-12'), x.a.id), 1, 'OUT은 기간 합계라 범위가 좁아도 같다');
  const tok = plain(x.env.call(ATT, 'getResultGrid', { from: D1, to: '2027-03-12', all: true })).token;
  assert.strictEqual(plain(x.env.call(ATT, 'cancelResult', { studentId: x.a.id, date: D1, kind: '결석', reason: '잘못 입력', range: x.range, token: tok })).ok, true);
  assert.strictEqual(outsOf(totals(D1, '2027-03-12'), x.a.id), 0, '취소한 자동 OUT은 세지 않는다');
  for (const who of ['test.student@example.com', 'test.parent@example.com']) x.env.expectDenied(who, 'exception.view', 'getResultTotals', { from: D1, to: D1 });
});

test('결과 칸·기록(getResultCell·getResultRecords): 담당 아닌 교사·남의 반 담임은 거부 + denied:exception.view, 자기 학생은 허용(T13 10번)', () => {
  const x = makeEnv();
  const other = x.env.rows('students').find((s) => s.id !== x.a.id && !(String(s.grade) === String(x.a.grade) && String(s.class_no) === String(x.a.class_no)) && x.env.rows('enrollments').some((e) => e.term_id === x.term.id && e.student_id === s.id));
  x.env.expectAllowed(RT, 'getResultCell', x.a.id, D1);
  x.env.expectAllowed(RT, 'getResultRecords', x.a.id, D1, D2);
  x.env.expectAllowed(RH, 'getResultCell', x.a.id, D1);
  // 결정 110: 학사 교사는 보기에서 학사생 전체 — 담당이 아닌 학생의 칸·기록도 본다. 담임은 자기 반만
  x.env.expectAllowed(RT, 'getResultCell', other.id, D1);
  x.env.expectAllowed(RT, 'getResultRecords', other.id, D1, D2);
  x.env.expectDenied(RH, 'exception.view', 'getResultCell', other.id, D1);
  x.env.expectDenied(RH, 'exception.view', 'getResultRecords', other.id, D1, D2);
});

test('결정 110: 결과 정리 보기 범위 — 학사 교사 = 전체, 담임 = 자기 반만, 담임+학사 교사 = 전체, 근무표 담당·학생·학부모 거부, 저장·취소 범위 그대로, 새 칸(연락처) 없음', () => {
  const x = makeEnv();
  const both = 'fake.both@fakeschool.invalid', DUTY = 'test.duty@example.com', STUDENT = 'test.student@example.com', PARENT = 'test.parent@example.com';
  x.env.asOwner((c) => c.addUser(both, '실가짜겸임', 'homeroom,hall_teacher', x.a.grade + '-' + x.a.class_no));
  const f = { from: D1, to: D1, all: true };
  const n = (who) => { const g = plain(x.env.call(who, 'getResultGrid', f)); assert.ok(g.ok, who); return g.students.length; };
  const nAll = n(ATT), nOwnClass = n(RH);
  assert.ok(nAll > nOwnClass && nOwnClass >= 1, '담임은 자기 반만: ' + nOwnClass + '/' + nAll);
  assert.strictEqual(n(RT), nAll, '학사 교사 = 전체');
  assert.strictEqual(n(both), nAll, '담임 + 학사 교사 = 전체');
  assert.strictEqual(n(ADMIN), nAll);
  for (const who of [DUTY, STUDENT, PARENT]) { x.env.expectDenied(who, 'exception.view', 'getResultGrid', f); x.env.expectDenied(who, 'exception.view', 'getResultTotals', f); }
  const t = plain(x.env.call(RT, 'getResultTotals', { from: D1, to: D1, all: true }));
  assert.strictEqual(t.rows.length, nAll, '누적도 전체');
  // 저장·취소는 그대로: 학사 교사·담임은 못 한다(exception.confirm), 확정 권한자(출결·관리자)의 저장 범위는 늘지 않는다
  for (const who of [RT, both]) for (const fn of ['previewResults', 'saveResults', 'cancelResult']) x.env.expectDenied(who, 'exception.confirm', fn, {}, '');
  const other = x.env.rows('students').find((s) => s.id !== x.a.id);
  const pr = x.prev(ATT, [x.cell(other)]);
  assert.ok(pr.ok !== false || !/볼 수 없/.test(JSON.stringify(pr)), '출결 담당은 전체 저장 가능(전과 같다): ' + JSON.stringify(pr).slice(0, 120));
  const text = JSON.stringify([plain(x.env.call(RT, 'getResultGrid', f)), plain(x.env.call(RT, 'getResultCell', other.id, D1)), plain(x.env.call(RT, 'getResultRecords', other.id, D1, D2))]);
  const hit = text.replace(/fake\.[a-z0-9.]+@fakeschool\.invalid|test\.[a-z]+@example\.com/g, '').match(/phone|연락처|parent_email|01\d-?\d{3,4}-?\d{4}|@/);
  assert.ok(!/phone|연락처|parent_email|01\d-?\d{3,4}-?\d{4}|@/.test(text.replace(/fake\.[a-z0-9.]+@fakeschool\.invalid|test\.[a-z]+@example\.com/g, '')), '연락처·이메일 칸이 새로 나가지 않는다');
});

test('결정 110: 저장·취소는 좁은 범위 그대로(resLoad_ 기본값) — 보기만 opts.wide로 넓힌다', () => {
  const x = makeEnv();
  const nNarrow = plain(x.env.as(RT, (c) => Object.keys(c.resLoad_(c.getCurrentUser_(), D1, D1, { noFixed: true }).visible).length));
  const nWide = plain(x.env.as(RT, (c) => Object.keys(c.resLoad_(c.getCurrentUser_(), D1, D1, { noFixed: true, wide: c.excViewWide_() }).visible).length));
  assert.strictEqual(nNarrow, 1, '기본은 담당 학생만');
  assert.ok(nWide > nNarrow, '보기에서만 넓어진다');
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../src/features/Results.gs'), 'utf8');
  assert.ok(/resLoad_\(user, range\.from, range\.to, \{ noFixed: true \}\)/.test(src), '저장 계획·취소는 wide를 주지 않는다');
  assert.ok(!/wide/.test(require('fs').readFileSync(require('path').join(__dirname, '../../src/features/Timeline.gs'), 'utf8')), 'Timeline은 자기 권한 검사로 좁게 둔다(wide를 주지 않는다)');
});
