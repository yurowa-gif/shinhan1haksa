/**
 * T12 쓰기 감사: 상담 쪽 사유 칸도 글자 수만(총괄 결정, 결정 42 그대로 — 상담 글이 운영 DB의 audit_log로 복사되지 않게). 가짜 데이터만.
 *  1) counsel_requests.cancel_reason(반려·학생 취소 사유)과 counsel_notes.cancel_reason(상담 취소·고치기 사유)은 audit_log에 "(내용 생략, N자)"로만 남는다.
 *  2) 퇴실로 자동으로 닫힌 신청(결정 105)은 사유가 가려져도 audit_log로 알아볼 수 있다:
 *     밤 작업·퇴실 저장 때 모두 'leave:close' 줄 1개(닫은 수 + 닫은 신청 id, #373) + 그 신청의 update 줄.
 *     update 줄의 actor: 밤 작업 = owner, 저장 때 = 퇴실을 저장한 교사(신청한 학생이 아님 — 학생 스스로 취소와 구별).
 */
const assert = require('assert');
const { test } = require('../helpers/harness');
const { OWNER, A_EMAIL, T, TODAY, world } = require('../helpers/stage6-world');

const R = { reject: 'ZZ12J반려사유가짜', cancel: 'ZZ12J학생취소사유', noteCancel: 'ZZ12J상담취소사유', revise: 'ZZ12J고침사유' };
const MASK = /^\(내용 생략, \d+자\)$/;
const auditOf = (w, sheet) => w.env.rows('audit_log').filter((r) => r.sheet === 'counsel/' + sheet);
const side = (r, s) => (r[s] ? JSON.parse(r[s]) : {});

function leaveA(w, requestedAt, effective) {
  const sid = w.A.id;
  const dorm = w.env.as(OWNER, (c) => c.statusOn_(c.readAll_('status_changes'), sid, '기숙사', TODAY)) === '입실';
  const mv = { studentId: sid, type: dorm ? '학사 및 기숙사 퇴실' : '학사 퇴실', requestedAt, effectiveDate: effective, dinner: '중단', docSubmitted: false, reason: '가짜 퇴실' };
  w.env.setNow(requestedAt);
  const pv = w.call(T, 'previewMove', mv);
  w.ok(pv, '퇴실 미리 보기');
  w.ok(w.call(T, 'saveMove', mv, pv.expect), '퇴실 저장');
}

test('T12 쓰기 감사: 상담 신청·상담일지의 사유 칸(cancel_reason)은 audit_log에 글자 수만 남는다', () => {
  const w = world(), sid = w.A.id;
  w.ok(w.call(T, 'decideCounselRequest', { studentId: sid, requestId: w.request.id, action: 'reject', reason: R.reject }), '반려');
  const r2 = w.ok(w.call(A_EMAIL, 'submitCounselRequest', { dates: ['2027-04-26'], topic: '학습', memo: '' }), '신청').id;
  w.ok(w.call(A_EMAIL, 'cancelCounselRequest', r2, R.cancel), '학생 취소');
  const n2 = w.ok(w.call(T, 'saveCounselNote', { studentId: sid, date: TODAY, type: '생활', target: '학생', content: '가짜 상담 둘' }), '상담 쓰기').id;
  w.ok(w.call(T, 'reviseCounselNote', w.note.id, { date: TODAY, type: '생활', target: '학생', content: '가짜 고친 상담' }, R.revise), '상담 고치기');
  w.ok(w.call(T, 'cancelCounselNote', n2, R.noteCancel), '상담 취소');
  const all = JSON.stringify(w.env.rows('audit_log'));
  assert.deepStrictEqual(Object.values(R).filter((m) => all.includes(m)), [], 'audit_log 어디에도 사유 글이 없다');
  const seen = [];
  for (const sheet of ['counsel_requests', 'counsel_notes']) for (const r of auditOf(w, sheet)) for (const s of ['before', 'after']) {
    const v = side(r, s).cancel_reason;
    if (v) { assert.ok(MASK.test(v), sheet + ' ' + s + '.cancel_reason = ' + String(v).slice(0, 40)); seen.push(sheet); }
  }
  assert.deepStrictEqual([...new Set(seen)].sort(), ['counsel_notes', 'counsel_requests'], '감시가 헛돌지 않게: 두 탭 모두 가린 사유가 있다');
  // 시트에는 사유가 그대로(가리는 것은 감사 기록뿐)
  const req = w.env.rows('counsel_requests', 'counsel'), notes = w.env.rows('counsel_notes', 'counsel');
  assert.deepStrictEqual([req.find((x) => x.id === w.request.id).cancel_reason, req.find((x) => x.id === r2).cancel_reason, notes.find((x) => x.id === n2).cancel_reason],
    [R.reject, R.cancel, R.noteCancel]);
});

test("T12 쓰기 감사: 퇴실로 자동으로 닫힌 신청은 사유가 가려져도 audit_log의 'leave:close' 줄(신청 id)과 actor로 알아볼 수 있다(밤 작업·저장 때)", () => {
  // 밤 작업: 적용일이 앞날인 퇴실 → 그날 밤 닫힘
  const w = world();
  leaveA(w, '2027-04-19T10:00:00', TODAY);
  w.env.setNow('2027-04-21T02:00:00');
  w.env.asOwner((c) => c.nightlyBackup());
  const night = auditOf(w, 'counsel_requests').filter((r) => r.row_id === w.request.id && r.action === 'update');
  assert.strictEqual(night.length, 1, '닫은 신청의 update 줄');
  assert.deepStrictEqual([side(night[0], 'after').status, night[0].created_by], ['취소', OWNER]);
  assert.ok(MASK.test(side(night[0], 'after').cancel_reason), '사유는 글자 수만');
  const lc = w.env.rows('audit_log').filter((r) => r.action === 'leave:close');
  assert.strictEqual(lc.length, 1, "밤 작업의 'leave:close' 줄");
  assert.ok(/1건/.test(lc[0].detail) && lc[0].detail.includes(w.request.id), lc[0].detail);
  assert.strictEqual(lc[0].created_by, OWNER);
  // 퇴실 저장 때: 저장하는 날 = 적용일 → 그 자리에서 닫힘. 같은 leave:close 줄 1개, actor는 퇴실을 저장한 교사(신청한 학생 아님)
  const v = world();
  leaveA(v, TODAY + 'T10:00:00', TODAY);
  const now = auditOf(v, 'counsel_requests').filter((r) => r.row_id === v.request.id && r.action === 'update');
  assert.strictEqual(now.length, 1);
  assert.deepStrictEqual([side(now[0], 'after').status, now[0].created_by], ['취소', T]);
  assert.notStrictEqual(now[0].created_by, v.env.rows('counsel_requests', 'counsel').find((x) => x.id === v.request.id).requester_email, '학생이 스스로 취소한 줄과 actor로 구별된다');
  const lc2 = v.env.rows('audit_log').filter((r) => r.action === 'leave:close');
  assert.strictEqual(lc2.length, 1, "저장 때 닫기도 'leave:close' 줄");
  assert.ok(/1건/.test(lc2[0].detail) && lc2[0].detail.includes(v.request.id), lc2[0].detail);
  assert.strictEqual(lc2[0].created_by, T);
  // 닫은 것이 없는 밤 작업은 줄을 남기지 않는다
  v.env.setNow('2027-04-21T02:00:00');
  v.env.asOwner((c) => c.nightlyBackup());
  assert.strictEqual(v.env.rows('audit_log').filter((r) => r.action === 'leave:close').length, 1, '닫은 것이 없으면 leave:close 줄 없음');
});
