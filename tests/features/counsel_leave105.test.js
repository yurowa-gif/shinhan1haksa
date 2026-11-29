/** 결정 105 연결(C53 전): 퇴실한 학생의 상담일지·신청 쓰기 막기와 열린 신청 닫기. 관리자이면서 학사 교사인 owner가 담당인 경우 포함. R4 gas-fakes, 가짜 데이터만. (전체 흐름 시험은 acceptance/t12c) */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const ADMIN = 'test.admin@example.com', STUDENT = 'test.student@example.com', TODAY = '2027-03-10';

function makeEnv() {
  const env = createGasEnv({ now: TODAY + 'T20:00:00' });
  env.seedFake({ stage1: true });
  const term = env.rows('terms').find((t) => t.name === '2027 1학기');
  const me = env.rows('students').find((s) => s.email === STUDENT);
  const enr = env.rows('enrollments').find((e) => e.term_id === term.id && e.student_id === me.id);
  const leave = () => env.asOwner((c) => c.appendRecord_('status_changes', { student_id: me.id, item: '학사', value: '퇴실', effective_date: TODAY, effective_date_auto: TODAY, requested_at: TODAY + 'T09:00:00',
    reason: '', doc_submitted: '', linked_change_id: '', source: 'F6', status: '유효', memo: '', cancel_reason: '' }, ADMIN));
  return { env, term, me, enr, leave };
}
const call = (x, who, fn, ...a) => plain(x.env.call(who, fn, ...a));
const note = (x) => ({ studentId: x.me.id, date: TODAY, type: '생활', target: '학생', content: 'ZZ-퇴실뒤-상담' });

test('퇴실한 학생: 담당교사가 상담을 새로 쓰거나 고치거나 취소하지 못한다(학사생이 아닌 학생) — 2OUT 면담 경로는 이 문이 아니다, 입실 중에는 그대로 쓴다', () => {
  const x = makeEnv();
  const teacher = x.enr.teacher_email;
  const r1 = call(x, teacher, 'saveCounselNote', note(x));
  assert.strictEqual(r1.ok, true, '입실 중에는 쓴다');
  x.leave();
  const w = call(x, teacher, 'saveCounselNote', Object.assign(note(x), { content: 'ZZ-두번째' }));
  assert.strictEqual(w.ok, false);
  assert.ok(/학사생이 아닌 학생/.test(JSON.stringify(w.errors)), JSON.stringify(w));
  const n = x.env.rows('counsel_notes', 'counsel').length;
  assert.ok(/학사생이 아닌 학생/.test(JSON.stringify(call(x, teacher, 'cancelCounselNote', r1.id, '가짜 사유').errors)), '취소 거부');
  assert.ok(/학사생이 아닌 학생/.test(JSON.stringify(call(x, teacher, 'reviseCounselNote', r1.id, note(x), '가짜 사유').errors)), '고치기 거부');
  assert.strictEqual(x.env.rows('counsel_notes', 'counsel').length, n, '시트는 그대로');
  assert.strictEqual(x.env.rows('counsel_notes', 'counsel').find((q) => q.id === r1.id).status, '유효');
});

test('owner(관리자+학사 교사)가 담당인 학생이 퇴실하면 owner도 쓰지 못하고, 열린 신청은 crqCloseForLeave_가 닫는다(audit에 남음)', () => {
  const x = makeEnv();
  const owner = x.env.owner;
  x.env.asOwner((c) => c.updateRecord_('enrollments', x.enr.id, { teacher_email: owner }, ADMIN));
  assert.strictEqual(call(x, owner, 'saveCounselNote', note(x)).ok, true, '담당 owner는 입실 중에 쓴다');
  const rq = call(x, STUDENT, 'submitCounselRequest', { dates: ['2027-03-12'], topic: '진로', memo: '' });
  assert.strictEqual(rq.ok, true, JSON.stringify(rq));
  x.leave();
  const w = call(x, owner, 'saveCounselNote', Object.assign(note(x), { content: 'ZZ-두번째' }));
  assert.ok(w.ok === false && /학사생이 아닌 학생/.test(JSON.stringify(w.errors)), JSON.stringify(w));
  const a0 = x.env.rows('audit_log').length;
  assert.strictEqual(x.env.asOwner((c) => c.crqCloseForLeave_(owner)), 1);
  const row = x.env.rows('counsel_requests', 'counsel').find((q) => q.id === rq.id);
  assert.deepStrictEqual([row.status, row.cancel_reason], ['취소', '퇴실']);
  assert.ok(x.env.rows('audit_log').slice(a0).some((l) => l.row_id === rq.id && l.action === 'update'), 'audit_log에 닫은 기록');
  assert.strictEqual(x.env.asOwner((c) => c.crqCloseForLeave_(owner)), 0, '두 번째는 닫을 것이 없다');
  assert.deepStrictEqual(call(x, owner, 'getCounselRequestList').requests.filter((q) => q.id === rq.id).map((q) => q.canDecide), [false]);
});

test('밤 작업: 닫기가 실패해도 백업은 돌고 실패가 audit_log에 남는다 · 닫은 건수도 남는다', () => {
  const x = makeEnv();
  const rq = call(x, STUDENT, 'submitCounselRequest', { dates: ['2027-03-12'], topic: '진로', memo: '' });
  x.leave();
  const a0 = x.env.rows('audit_log').length;
  const res = x.env.asOwner((c) => c.nightlyBackup());
  assert.ok(res && res.date, '백업은 돈다');
  const log = x.env.rows('audit_log').slice(a0);
  assert.ok(log.some((l) => l.action === 'leave:close' && /1건 닫음/.test(JSON.stringify(l)) && JSON.stringify(l).includes(rq.id)), '밤 작업도 닫은 신청 id를 남긴다: ' + JSON.stringify(log.map((l) => l.action)));
  assert.strictEqual(x.env.rows('counsel_requests', 'counsel').find((q) => q.id === rq.id).status, '취소');
  // 닫기 실패: 신청 시트 쓰기가 던지게 한다
  const y = makeEnv();
  call(y, STUDENT, 'submitCounselRequest', { dates: ['2027-03-12'], topic: '진로', memo: '' });
  y.leave();
  const b0 = y.env.rows('audit_log').length;
  const res2 = y.env.asOwner((c) => { const real = c.crqCloseForLeave_; c.crqCloseForLeave_ = () => { throw new Error('닫기 시험 오류'); }; try { return c.nightlyBackup(); } finally { c.crqCloseForLeave_ = real; } });
  assert.ok(res2 && res2.date, '닫기가 실패해도 백업은 돈다');
  assert.ok(y.env.rows('audit_log').slice(b0).some((l) => l.action === 'leave:close-failed'), '실패가 audit_log에');
});

test('감사 기록: 상담 신청 반려·취소 사유와 상담 취소 사유는 audit_log에 글 그대로 남지 않고 (내용 생략, N자)만 · 자동 닫기는 leave:close 한 줄(건수만)', () => {
  const x = makeEnv();
  const teacher = x.enr.teacher_email, REJ = 'ZZ-반려사유-표식', CAN = 'ZZ-신청취소-표식', NOTE = 'ZZ-상담취소-표식';
  const r1 = call(x, STUDENT, 'submitCounselRequest', { dates: ['2027-03-12'], topic: '진로', memo: '' });
  assert.strictEqual(call(x, teacher, 'decideCounselRequest', { studentId: x.me.id, requestId: r1.id, action: 'reject', reason: REJ }).ok, true);
  const r2 = call(x, STUDENT, 'submitCounselRequest', { dates: ['2027-03-13'], topic: '학습', memo: '' });
  assert.strictEqual(call(x, STUDENT, 'cancelCounselRequest', r2.id, CAN).ok, true);
  const n = call(x, teacher, 'saveCounselNote', note(x));
  const REV = 'ZZ-고치기사유-표식';
  const rv = call(x, teacher, 'reviseCounselNote', n.id, Object.assign(note(x), { content: 'ZZ-고친내용' }), REV);
  assert.strictEqual(rv.ok, true, JSON.stringify(rv));
  assert.strictEqual(call(x, teacher, 'cancelCounselNote', rv.id, NOTE).ok, true);
  const audit = JSON.stringify(x.env.rows('audit_log'));
  for (const m of [REJ, CAN, NOTE, REV]) assert.ok(!audit.includes(m), 'audit_log에 ' + m + ' 없음');
  assert.ok(audit.includes('(내용 생략, ' + REJ.length + '자)') && audit.includes('(내용 생략, ' + NOTE.length + '자)'), '글자 수만');
  assert.ok(x.env.rows('counsel_requests', 'counsel').some((q) => q.cancel_reason === REJ), '시트 행의 사유는 그대로');
  // 퇴실 저장 락 안에서 닫을 때도 leave:close 한 줄(건수만)
  const r3 = call(x, STUDENT, 'submitCounselRequest', { dates: ['2027-03-14'], topic: '진로', memo: '' });
  x.leave();
  const a0 = x.env.rows('audit_log').length;
  x.env.asOwner((c) => c.crqCloseLeaveSafe_(teacher));
  const lines = x.env.rows('audit_log').slice(a0).filter((l) => l.action === 'leave:close');
  assert.strictEqual(lines.length, 1);
  assert.ok(/1건 닫음/.test(JSON.stringify(lines[0])) && JSON.stringify(lines[0]).includes(r3.id) && !/희망|주제|진로/.test(JSON.stringify(lines[0].detail)), '건수 + 닫은 신청 id, 신청 내용(날짜·주제)은 없음');
  assert.strictEqual(x.env.asOwner((c) => c.crqCloseLeaveSafe_(teacher)), 0);
  assert.strictEqual(x.env.rows('audit_log').slice(a0).filter((l) => l.action === 'leave:close').length, 1, '닫은 것이 0건이면 줄을 남기지 않는다');
});
