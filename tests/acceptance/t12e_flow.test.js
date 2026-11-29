/**
 * T12 6단계 흐름 인수 시험(docs/plan/stage6.md T12 '흐름'). 가짜 데이터만. 화면과 같은 공개 함수만 써서 한 학생의 한 줄기를 따라간다.
 *   ① 학생이 진로 프로필을 내고 '목표 진학'만 공개 → ② 관리자가 교육과정을 올리고 학생이 이수 계획을 골라 한 과목만 공개, 담당이 확정
 *   → ②-1 탐구 기록 올리기(이름 다름 확인)·진행·하나만 공개 → ③ 학생 상담 신청 → 담당이 날짜 확정 → ④ 담당이 상담일지(합의 사항)를 그 신청에 이어 씀 → 신청 '완료'
 *   → ⑤ 학생이 합의 사항 공개 → 학부모가 상담 기록·포털에서 봄 → ⑥ 담당교사가 바뀜(같은 기간) → 새 담당은 모두 보고 쓰고, 옛 담당은 못 봄
 *   → ⑦ 학생이 새 신청 → 퇴실 → 열린 신청 자동 취소(사유 '퇴실'), 쓰기는 모두 거부, 본인·학부모·새 담당은 계속 본다(결정 97·105).
 * 각 단계에서 학부모 응답에 공개하지 않은 것이 없는지도 본다.
 */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');
const { textOf } = require('../helpers/leak-scan');

const OWNER = 'owner@example.com', ST = 'test.student@example.com', PA = 'test.parent@example.com', T = 'test.teacher@example.com',
  HR = 'test.homeroom@example.com', AD = 'test.admin@example.com', T2 = 'fake.teacher1@example.com';
const TODAY = '2027-04-20';
const X = { interests: 'ZZ12F관심', target: 'ZZ12F목표대학', pub: 'ZZ12F공개과목', priv: 'ZZ12F비공개과목', memo: 'ZZ12F신청메모', content: 'ZZ12F상담내용', agreement: 'ZZ12F합의', fb: 'ZZ12F새담당피드백', iqPub: 'ZZ12F탐구공개메모', iqPriv: 'ZZ12F탐구비공개메모' };
const IQ_FILE = require('fs').readFileSync(require('path').join(__dirname, '../fixtures/discovery/fake-export.json'), 'utf8');

test('T12 흐름: 프로필 → 이수 계획 → 상담 신청·확정 → 상담일지(합의) → 학생 공개 → 학부모 봄 → 담당 바뀜 → 퇴실(자동 취소·쓰기 거부·보기 유지)', () => {
  const env = createGasEnv({ owner: OWNER, now: TODAY + 'T10:00:00' });
  Object.assign(env.scriptProps, { TEST_TEACHER_EMAIL: T, TEST_STUDENT_EMAIL: ST, TEST_PARENT_EMAIL: PA, TEST_HOMEROOM_EMAIL: HR });
  ['setup', 'seedFakeData', 'seedFakeStage1', 'seedFakeStage6'].forEach((f) => env.asOwner((c) => c[f]()));
  env.asOwner((c) => c.addUser(AD, '시험 관리자', 'admin'));
  const call = (who, fn, ...a) => plain(env.call(who, fn, ...a));
  const ok = (r, what) => { assert.strictEqual(r && r.ok, true, what + ' ' + JSON.stringify(r).slice(0, 300)); return r; };
  const term = env.as(OWNER, (c) => c.getCurrentTerm_());
  const A = env.rows('students').find((s) => s.email === ST), sid = A.id;
  const parentSees = () => textOf([call(PA, 'getCareerStudent', sid), call(PA, 'getCoursePlanStudent', sid), call(PA, 'getMyCounselNotes', sid), call(PA, 'getInquiryStudent', sid), call(PA, 'getPortalStudent', sid)]);
  const req = (id) => env.rows('counsel_requests', 'counsel').find((r) => r.id === id);
  // 가짜 데이터의 열린 신청·이수 계획 줄은 치우고 시작한다(학생이 취소 / 시험 정리)
  env.rows('counsel_requests', 'counsel').filter((r) => r.student_id === sid && ['신청', '확정'].includes(r.status)).forEach((r) => ok(call(ST, 'cancelCounselRequest', r.id, '가짜 정리'), '정리'));
  env.rows('course_plans').filter((r) => r.student_id === sid && r.status !== '취소').forEach((r) => env.asOwner((c) => c.updateRecord_('course_plans', r.id, { status: '취소', cancel_reason: '시험' }, OWNER)));

  // ① 진로 프로필: 목표 진학만 공개
  const v = ok(call(ST, 'submitCareerProfile', { hopes: [{ rank: 1, field: '가짜 분야', job: '가짜 직업' }], targets: [{ university: X.target, unit: '가짜학과', track: '학생부종합' }],
    interests: X.interests, strengths: '가짜 강점', concerns: '가짜 고민', fields: { hopes: false, targets: true, interests: false, strengths: false, concerns: false } }), '프로필').version;
  let p = parentSees();
  assert.ok(p.includes(X.target) && !p.includes(X.interests), '① 학부모: 목표 진학만');
  assert.strictEqual(call(T, 'getCareerStudent', sid).current.version, v, '① 담당은 새 버전을 본다');

  // ② 이수 계획: 관리자가 교육과정을 올리고, 학생이 고르고 한 과목만 공개, 담당이 확정
  const e = String(2027 - Number(A.grade) + 1);
  const cur = ['entry_year,grade,semester,choice_group,pick_n,course', `${e},1,1,선택군 A,2,${X.pub}`, `${e},1,1,선택군 A,2,${X.priv}`, `${e},1,1,선택군 A,2,가짜 다른 과목`].join('\n');
  ok(call(AD, 'saveCurriculum', 'curriculum', cur, { kind: 'curriculum', counts: call(AD, 'previewCurriculum', 'curriculum', cur).counts }), '교육과정');
  ok(call(ST, 'saveCoursePlan', [{ grade: '1', semester: '1', choice_group: '선택군 A', course: X.pub }, { grade: '1', semester: '1', choice_group: '선택군 A', course: X.priv }]), '고르기');
  const planRow = (c) => env.rows('course_plans').find((r) => r.student_id === sid && r.course === c && r.status !== '취소');
  ok(call(ST, 'setCoursePlanPublish', planRow(X.pub).id, true), '과목 공개');
  assert.strictEqual(ok(call(T, 'confirmCoursePlan', sid, []), '확정').count, 2);
  const parentPlan = [].concat(...call(PA, 'getCoursePlanStudent', sid).semesters.map((s) => s.rows));
  assert.deepStrictEqual(parentPlan.map((r) => [r.course, r.state]), [[X.pub, '확정']], '② 학부모: 공개한 과목만, 확정 상태');
  assert.ok(!parentSees().includes(X.priv));

  // ②-1 탐구 기록: 학생이 탐구발견 파일을 올리고(파일 속 이름이 달라 확인) 하나는 진행·메모를 적고 공개, 다른 하나는 메모만(비공개)
  ok(call(ST, 'uploadInquiryFile', IQ_FILE, true), '탐구 올리기');
  const iq = env.rows('inquiry_records').filter((r) => r.student_id === sid && /^rec-/.test(r.source_id)).sort((a, b) => (a.source_id < b.source_id ? -1 : 1));
  ok(call(ST, 'saveInquiryProgress', iq[0].id, { progress: '진행 중', memo: X.iqPub }), '탐구 진행');
  ok(call(ST, 'saveInquiryProgress', iq[1].id, { memo: X.iqPriv }), '탐구 메모');
  ok(call(ST, 'setInquiryShare', iq[0].id, true), '탐구 공개');
  p = parentSees();
  assert.ok(p.includes(X.iqPub) && p.includes(iq[0].title) && !p.includes(X.iqPriv) && !p.includes(iq[1].title), '②-1 학부모: 공개한 탐구 기록만');
  assert.ok(JSON.stringify(call(T, 'getInquiryStudent', sid)).includes('"name_mismatch":"TRUE"'), '②-1 담당: 이름 다름 표시');

  // ③ 상담 신청 → 담당 홈 숫자 → 날짜 확정
  const home0 = call(T, 'getHomeData', 'hall_teacher').counselreq;
  const rid = ok(call(ST, 'submitCounselRequest', { dates: ['2027-04-22', '2027-04-23'], topic: '진로', memo: X.memo }), '신청').id;
  assert.strictEqual(call(T, 'getHomeData', 'hall_teacher').counselreq.open, home0.open + 1, '③ 담당 홈에 신청 1건');
  assert.strictEqual(call(ST, 'getCounselRequestsOfStudent', sid).canRequest, false, '③ 열린 신청은 1건(결정 95)');
  ok(call(T, 'decideCounselRequest', { studentId: sid, requestId: rid, action: 'confirm', date: '2027-04-22' }), '확정');
  assert.deepStrictEqual(call(ST, 'getCounselRequestsOfStudent', sid).requests.filter((r) => r.id === rid).map((r) => [r.status, r.decided_date]), [['확정', '2027-04-22']]);
  assert.ok(!textOf(call(HR, 'getCounselRequestsOfStudent', sid)).includes(X.memo), '③ 담임에게 신청 메모 없음(결정 96)');

  // ④ 상담 날 — 담당이 신청에 이어 상담일지(합의 사항) → 신청 완료
  env.setNow('2027-04-22T17:00:00');
  const nid = ok(call(T, 'saveCounselNote', { studentId: sid, date: '2027-04-22', type: '진로', target: '학생', content: X.content, agreement: X.agreement, profileVersion: v, requestId: rid, showToParent: true }), '상담일지').id;
  assert.deepStrictEqual([req(rid).status, req(rid).linked_note_id], ['완료', nid], '④ 신청 완료 + 일지 연결');
  const stNote = call(ST, 'getMyCounselNotes', sid).notes.find((n) => n.id === nid);
  assert.ok(stNote && stNote.agreement === X.agreement && !('content' in stNote), '④ 학생: 합의 사항은 보고 내용은 없음');
  p = parentSees();
  assert.ok(call(PA, 'getMyCounselNotes', sid).notes.some((n) => n.id === nid) && !p.includes(X.agreement) && !p.includes(X.content), '④ 학부모: 상담 날짜·교사만');

  // ⑤ 학생이 합의 사항 공개 → 학부모가 상담 기록과 포털에서 본다
  ok(call(ST, 'setAgreementShare', nid, true), '공개');
  assert.ok(call(PA, 'getMyCounselNotes', sid).notes.find((n) => n.id === nid).agreement === X.agreement, '⑤ 학부모 상담 기록');
  assert.ok(call(PA, 'getPortalStudent', sid).counsel.some((n) => n.agreement === X.agreement), '⑤ 학부모 포털');
  p = parentSees();
  assert.deepStrictEqual([X.content, X.memo, X.interests, X.priv, X.iqPriv, T].filter((m) => p.includes(m)), [], '⑤ 학부모에게 공개하지 않은 것은 여전히 없음');

  // ⑥ 담당교사가 바뀜(같은 기간): 새 담당은 모두 보고 쓰고, 옛 담당은 이번 기간 기록을 못 본다
  const enr = env.rows('enrollments').find((x) => x.term_id === term.id && x.student_id === sid);
  env.asOwner((c) => c.updateRecord_('enrollments', enr.id, { teacher_email: T2 }, OWNER));
  const t2 = textOf([call(T2, 'getCareerStudent', sid), call(T2, 'getCoursePlanStudent', sid), call(T2, 'getCounselRequestsOfStudent', sid), call(T2, 'getCounselNotes', sid), call(T2, 'getInquiryStudent', sid)]);
  assert.deepStrictEqual([X.interests, X.pub, X.priv, X.memo, X.content, X.agreement, X.iqPub, X.iqPriv].filter((m) => !t2.includes(m)), [], '⑥ 새 담당은 모든 기록');
  const prof = call(T2, 'getCareerStudent', sid);
  ok(call(T2, 'addCareerFeedback', sid, env.rows('career_profiles').find((r) => r.student_id === sid && Number(r.version) === v).id, X.fb), '⑥ 새 담당 피드백');
  assert.ok(prof.canFeedback === true);
  // 옛 담당(T)은 지난 기간(2026 2학기) 담당이라 첫 줄은 통과하지만 이번 기간 기록은 하나도 없다(결정 104)
  const old = textOf([call(T, 'getCareerStudent', sid), call(T, 'getCoursePlanStudent', sid), call(T, 'getCounselRequestsOfStudent', sid), call(T, 'getCounselNotes', sid), call(T, 'getInquiryStudent', sid)]);
  assert.deepStrictEqual([X.interests, X.pub, X.memo, X.content, X.agreement, X.fb, X.iqPub, X.iqPriv].filter((m) => old.includes(m)), [], '⑥ 옛 담당은 이번 기간 기록을 못 봄');
  const oldTl = call(T, 'getStudentTimeline', sid), tlJson = JSON.stringify(oldTl);
  assert.ok(oldTl.viewer.kind === 'former' && oldTl.groups.length > 0 && oldTl.groups.every((g) => g.termId !== term.id) && oldTl.summary === null, '⑥ 옛 담당 타임라인은 자기 기간 묶음만');
  assert.deepStrictEqual(Object.values(X).filter((m) => tlJson.includes(m)), [], '⑥ 옛 담당 타임라인에 이번 기간 글 없음');
  assert.ok(call(T2, 'getStudentTimeline', sid).groups.some((g) => g.termId === term.id), '⑥ 새 담당 타임라인에는 이번 기간 묶음');
  env.expectDenied(T, 'feedback.write', 'addCareerFeedback', sid, env.rows('career_profiles').find((r) => r.student_id === sid && Number(r.version) === v).id, '가짜');
  env.expectDenied(T, 'plan.confirm', 'confirmCoursePlan', sid, []);
  assert.ok(textOf(call(ST, 'getCareerStudent', sid)).includes(X.fb) && !parentSees().includes(X.fb), '⑥ 피드백은 학생에게만(결정 91)');

  // ⑦ 학생이 새 신청 → 퇴실 → 자동 취소, 쓰기 거부, 보기 유지
  const rid2 = ok(call(ST, 'submitCounselRequest', { dates: ['2027-04-26'], topic: '생활', memo: '가짜 둘째 신청' }), '둘째 신청').id;
  const dorm = env.as(OWNER, (c) => c.statusOn_(c.readAll_('status_changes'), sid, '기숙사', '2027-04-22')) === '입실';
  const mv = { studentId: sid, type: dorm ? '학사 및 기숙사 퇴실' : '학사 퇴실', requestedAt: '2027-04-22T16:30:00', effectiveDate: '2027-04-22', dinner: '중단', docSubmitted: false, reason: '가짜 퇴실' };
  const pv = ok(call(T2, 'previewMove', mv), '퇴실 미리 보기');
  ok(call(T2, 'saveMove', mv, pv.expect), '퇴실');
  assert.deepStrictEqual([req(rid2).status, req(rid2).cancel_reason], ['취소', '퇴실'], '⑦ 열린 신청 자동 취소(결정 105)');
  const WHY = /학사생이 아닌 학생/;
  const refused = [[ST, 'submitCareerProfile', { hopes: [{ rank: 1, field: '가짜', job: '가짜' }], targets: [], interests: '', strengths: '', concerns: '' }],
    [ST, 'setAgreementShare', nid, false], [ST, 'submitCounselRequest', { dates: ['2027-04-27'], topic: '생활', memo: '' }], [T2, 'saveCounselNote', { studentId: sid, date: '2027-04-22', type: '생활', target: '학생', content: '가짜' }],
    [T2, 'addCareerFeedback', sid, env.rows('career_profiles').find((r) => r.student_id === sid && Number(r.version) === v).id, '가짜'], [T2, 'confirmCoursePlan', sid, []], [ST, 'setInquiryShare', iq[1].id, true], [ST, 'uploadInquiryFile', IQ_FILE, true]]
    .map(([who, fn, ...a]) => { const r = call(who, fn, ...a); return fn + (r.ok === false && WHY.test(JSON.stringify(r.errors)) ? ' 거부' : ' ' + JSON.stringify(r).slice(0, 100)); });
  assert.deepStrictEqual(refused, ['submitCareerProfile', 'setAgreementShare', 'submitCounselRequest', 'saveCounselNote', 'addCareerFeedback', 'confirmCoursePlan', 'setInquiryShare', 'uploadInquiryFile'].map((f) => f + ' 거부'), '⑦ 쓰기는 모두 거부');
  assert.ok(call(PA, 'getMyCounselNotes', sid).notes.find((n) => n.id === nid).agreement === X.agreement, '⑦ 학부모는 계속 본다');
  assert.ok(textOf(call(ST, 'getCareerStudent', sid)).includes(X.interests) && textOf(call(T2, 'getCounselNotes', sid)).includes(X.content), '⑦ 본인·새 담당은 계속 본다');
  assert.ok(!env.rows('audit_log').some((r) => /delete/i.test(r.action)), '처음부터 끝까지 지운 것 없음');
});
