/**
 * 결정 105(2026-11-29, 결정 97 보충) 인수 시험 — 퇴실한 학생의 6단계 기록 쓰기를 모두 막는다. 가짜 데이터만.
 * 기능(R30 규칙 → Coding A 피드백 취소 · Coding B 상담일지·신청 취소·자동 취소·홈 숫자·목록 단추)이 들어오기 전에 미리 쓴 시험이라
 * 그 전에는 실패하는 것이 맞다(건너뛰기·끄기 없음).
 *  1) 퇴실 뒤 다섯 곳(피드백 취소·신청 취소·상담 쓰기·고치기·취소)이 모두 거부되고 시트가 바뀌지 않는다. '부모님께 보이기' 끄기도 거부.
 *  2) 퇴실을 저장하면 열려 있던 상담 신청('신청'·'확정')이 '취소'(사유 '퇴실')로 닫히고 audit_log에 남는다. 홈 숫자에서 빠지고 처리 단추(canDecide)가 꺼진다.
 *  3) 적용일이 앞날인 퇴실: 그날 전에는 신청이 그대로 열려 있고 처리도 된다. 그날이 되면 홈 숫자·단추는 '오늘 입실인가'로 걸러지고, 밤 작업(nightlyBackup과 같은 때) 뒤 닫힌다.
 *  4) 임시 퇴실도 같다(총괄 가정 ①).
 *  5) 2OUT 학부모 면담 기록은 퇴실 확정 전에 쓰는 것이라 그대로 된다.
 *  6) 이수 계획(C51) 쓰기 — 고르기·부모님께 보이기·확정·피드백 — 도 거부.
 */
const assert = require('assert');
const { test } = require('../helpers/harness');
const { OWNER, A_EMAIL, T, AD, TODAY, world } = require('../helpers/stage6-world');

const WHY = /학사생이 아닌 학생/;

/** 학생 A를 퇴실시킨다. o = {effective(기본 오늘), type('퇴실'|'임시'), requestedAt(기본 오늘 — 저장하는 날 = 적용일이어야 저장 때 바로 닫는다)} */
function leaveOn(w, o) {
  o = o || {};
  const sid = w.A.id, eff = o.effective || TODAY;
  const dorm = w.env.as(OWNER, (c) => c.statusOn_(c.readAll_('status_changes'), sid, '기숙사', TODAY)) === '입실';
  const kind = o.type === '임시' ? '임시 퇴실' : '퇴실';
  const mv = { studentId: sid, type: (dorm ? '학사 및 기숙사 ' : '학사 ') + kind, requestedAt: o.requestedAt || TODAY + 'T10:00:00', effectiveDate: eff,
    dinner: '중단', docSubmitted: false, reason: '가짜 퇴실' };
  if (o.type === '임시') Object.assign(mv, { returnDate: '2027-05-20', reason: '가짜 입원' });
  const now = w.env.nowIso ? w.env.nowIso() : null;
  w.env.setNow(mv.requestedAt);
  const pv = w.call(T, 'previewMove', mv);
  w.ok(pv, '퇴실 미리 보기');
  w.ok(w.call(T, 'saveMove', mv, pv.expect), '퇴실 저장');
  w.env.setNow(o.after || (now && now > mv.requestedAt ? now : TODAY + 'T12:00:00'));
}
const req = (w) => w.env.rows('counsel_requests', 'counsel').find((r) => r.id === w.request.id);
const home = (w) => w.call(T, 'getHomeData', 'hall_teacher').counselreq;
const listRow = (w) => w.call(T, 'getCounselRequestList').requests.find((r) => r.id === w.request.id);

test('결정 105: 퇴실 뒤 다섯 곳(피드백 취소·신청 취소·상담 쓰기·고치기·취소)과 공개 끄기가 모두 거부되고 시트는 그대로다', () => {
  const w = world(), sid = w.A.id;
  leaveOn(w);
  const snap = () => JSON.stringify(['career_profiles', 'feedback'].map((t) => w.env.rows(t)).concat(['counsel_requests', 'counsel_notes'].map((t) => w.env.rows(t, 'counsel'))));
  const before = snap();
  const tries = [
    [T, 'cancelCareerFeedback', w.feedback.id, '가짜 피드백 취소'],
    [A_EMAIL, 'cancelCounselRequest', w.request.id, '가짜 신청 취소'],
    [T, 'saveCounselNote', { studentId: sid, date: TODAY, type: '생활', target: '학생', content: '가짜 퇴실 뒤 상담' }],
    [T, 'reviseCounselNote', w.note.id, { date: TODAY, type: '생활', target: '학생', content: '가짜 고침' }, '가짜 고침 사유'],
    [T, 'cancelCounselNote', w.note.id, '가짜 취소 사유'],
    [A_EMAIL, 'setAgreementShare', w.note.id, false],
    [A_EMAIL, 'setCareerPublish', w.profile.id, { hopes: false }]
  ];
  const got = tries.map(([who, fn, ...a]) => {
    let r; try { r = w.call(who, fn, ...a); } catch (e) { return fn + ' 예외 ' + e.message.slice(0, 60); }
    // 신청은 퇴실 때 이미 자동 취소되므로 '지금 상태(취소)…' 문구로 거부돼도 된다. 나머지는 퇴실 문구
    const text = JSON.stringify(r.errors || '');
    const fine = r.ok === false && (WHY.test(text) || (fn === 'cancelCounselRequest' && /취소/.test(text)));
    return fn + ' ' + (fine ? '거부' : JSON.stringify(r).slice(0, 120));
  });
  assert.deepStrictEqual(got, tries.map(([, fn]) => fn + ' 거부'));
  assert.strictEqual(snap(), before, '거부된 쓰기는 시트를 바꾸지 않는다');
});

test('결정 105: 퇴실을 저장하면 열린 상담 신청이 취소(사유 "퇴실")로 닫히고 audit_log에 남는다 — 홈 숫자에서 빠지고 처리 단추가 꺼진다', () => {
  for (const state of ['신청', '확정']) {
    const w = world(), sid = w.A.id;
    if (state === '확정') w.ok(w.call(T, 'decideCounselRequest', { studentId: sid, requestId: w.request.id, action: 'confirm', date: '2027-04-22' }), '확정');
    const h0 = home(w);
    const auditBefore = w.env.rows('audit_log').length;
    leaveOn(w);
    const r = req(w);
    assert.deepStrictEqual([r.status, r.cancel_reason], ['취소', '퇴실'], state + ' 신청이 닫힘');
    assert.ok(w.env.rows('audit_log').slice(auditBefore).some((a) => a.sheet === 'counsel/counsel_requests' && a.row_id === r.id && a.action === 'update'), state + ': audit_log에 닫은 기록');
    const h1 = home(w);
    assert.deepStrictEqual([h1.open, h1.fixed], state === '신청' ? [h0.open - 1, h0.fixed] : [h0.open, h0.fixed - 1], state + ' 홈 숫자에서 빠짐 ' + JSON.stringify([h0, h1]));
    const row = listRow(w);
    assert.ok(!row || row.canDecide === false, state + ' 목록 처리 단추 ' + JSON.stringify(row));
    assert.strictEqual(w.call(T, 'getCounselRequestsOfStudent', sid).canDecide, false);
  }
});

test('결정 105 가정 ②: 적용일이 앞날인 퇴실 — 그날 전에는 신청이 열려 있고, 그날이 되면 홈 숫자·단추에서 빠지며, 밤 작업 뒤 취소(사유 "퇴실")로 닫힌다', () => {
  const w = world(), sid = w.A.id;
  const h0 = home(w);
  leaveOn(w, { effective: '2027-04-23', requestedAt: '2027-04-20T10:00:00', after: '2027-04-21T12:00:00' });
  assert.strictEqual(req(w).status, '신청', '적용일 전에는 그대로');
  assert.deepStrictEqual(home(w), h0, '적용일 전 홈 숫자 그대로');
  assert.strictEqual(listRow(w).canDecide, true, '적용일 전에는 처리 단추');
  w.env.setNow('2027-04-23T09:00:00');   // 적용일 아침(밤 작업 전)
  const h1 = home(w);
  assert.strictEqual(h1.open, h0.open - 1, "그날이 되면 '오늘 입실인가'로 걸러 홈 숫자에서 빠짐 " + JSON.stringify([h0, h1]));
  assert.strictEqual(listRow(w).canDecide, false, '그날이 되면 처리 단추 꺼짐');
  w.env.setNow('2027-04-24T02:00:00');   // 그날 밤 작업
  w.env.asOwner((c) => c.nightlyBackup());
  assert.deepStrictEqual([req(w).status, req(w).cancel_reason], ['취소', '퇴실'], '밤 작업 뒤 닫힘');
});

test('결정 105 가정 ①: 임시 퇴실도 같다 — 열린 신청이 취소(사유 "퇴실")로 닫히고 쓰기가 거부된다', () => {
  const w = world(), sid = w.A.id;
  leaveOn(w, { type: '임시' });
  assert.deepStrictEqual([req(w).status, req(w).cancel_reason], ['취소', '퇴실']);
  const r = w.call(T, 'saveCounselNote', { studentId: sid, date: TODAY, type: '생활', target: '학생', content: '가짜 임시 퇴실 뒤 상담' });
  assert.ok(r.ok === false && WHY.test(JSON.stringify(r.errors)), JSON.stringify(r).slice(0, 160));
  const f = w.call(T, 'cancelCareerFeedback', w.feedback.id, '가짜 취소');
  assert.ok(f.ok === false && WHY.test(JSON.stringify(f.errors)), JSON.stringify(f).slice(0, 160));
});

test('결정 105: 2OUT 학부모 면담 기록은 퇴실 확정 전에 쓰는 것이라 그대로 된다(막기 대상이 아님)', () => {
  const w = world(), sid = w.A.id;
  const vtab = 'violations_' + w.term.id.slice(0, 8);
  const rules = w.env.rows('violation_rules');
  w.env.asOwner((c) => [1, 2].forEach((i) => c.appendRecord_(vtab, { term_id: w.term.id, student_id: sid, occurred_at: '2027-04-1' + i + 'T20:00:00', rule_id: rules[i - 1].id,
    rule_name: rules[i - 1].name, memo: '가짜', detected_by: T, entered_by: T, status: '유효', source: '직접', source_exception_id: '', cancel_reason: '' }, AD)));
  const r = w.call(T, 'saveOutMeeting', { studentId: sid, date: TODAY, content: '가짜 2OUT 면담' });
  assert.strictEqual(r.ok, true, JSON.stringify(r).slice(0, 200));
  assert.ok(w.env.rows('counsel_notes', 'counsel').some((n) => n.student_id === sid && n.type === '2OUT 학부모 면담' && n.status === '유효'));
});

test('결정 105: 퇴실 뒤 이수 계획 쓰기(고르기·부모님께 보이기·확정·피드백)도 모두 퇴실 문구로 거부되고 시트는 그대로다', () => {
  const w = world(), sid = w.A.id;
  const live = w.env.rows('course_plans').filter((r) => r.student_id === sid && r.status !== '취소');
  assert.ok(live.length >= 2, '가짜 데이터에 이수 계획 줄이 있다');
  leaveOn(w);
  const snap = () => JSON.stringify([w.env.rows('course_plans'), w.env.rows('feedback')]);
  const before = snap();
  const tries = [
    [A_EMAIL, 'saveCoursePlan', [{ grade: live[0].grade, semester: live[0].semester, choice_group: live[0].choice_group, course: live[0].course }]],
    [A_EMAIL, 'setCoursePlanPublish', live[0].id, live[0].show_to_parent !== 'TRUE'],
    [T, 'confirmCoursePlan', sid, []],
    [T, 'addPlanFeedback', sid, '가짜 퇴실 뒤 이수 피드백']
  ];
  const got = tries.map(([who, fn, ...a]) => { const r = w.call(who, fn, ...a); return fn + ' ' + (r.ok === false && WHY.test(JSON.stringify(r.errors)) ? '거부' : JSON.stringify(r).slice(0, 120)); });
  assert.deepStrictEqual(got, tries.map(([, fn]) => fn + ' 거부'));
  assert.strictEqual(snap(), before);
  assert.deepStrictEqual([w.call(A_EMAIL, 'getCoursePlanStudent', sid).canWrite, w.call(T, 'getCoursePlanStudent', sid).canConfirm], [false, false], '단추도 꺼짐');
});
