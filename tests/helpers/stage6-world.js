/**
 * 6단계 인수 시험 공통 도구(T12·결정 105). 가짜 데이터만.
 *   world()  가짜 데이터 1~6단계 + 시험 계정 + 학생 A(가짜 1번)의 기록을 화면과 같은 공개 함수로 심는다(칸마다 표시 글 M).
 *            → {env, term, A, B, profile, feedback, request, note, table(S6_TABLE), call, ok}
 *   leave(w) 학생 A를 오늘부터 학사 퇴실(previewMove → saveMove, 하루 전 신청)
 *   VIEWERS·READS·allowed·colsOf·expectCols·*_MAP: 보는 사람 × 기록 표 시험용(t12_stage6.test.js)
 */
const assert = require('assert');
const { plain } = require('./harness');
const { createGasEnv } = require('./gas-fakes');

const OWNER = 'owner@example.com', A_EMAIL = 'test.student@example.com', PA = 'test.parent@example.com', T = 'test.teacher@example.com',
  HR = 'test.homeroom@example.com', HR2 = 'test.homeroom2@example.com', AD = 'test.admin@example.com', ATT = 'test.attendance@example.com',
  DUTY = 'test.duty@example.com', T_OTHER = 'fake.teacher1@example.com', B_EMAIL = 'fake.student03@example.com', PB = 'fake.parent03@example.com';
const NOW = '2027-04-20T10:00:00', TODAY = NOW.slice(0, 10);
// 칸마다 다른 표시 글(누출 감시). 키 = 기록 종류.열
const M = {
  'profile.hopes': 'ZZ12희망직업', 'profile.targets': 'ZZ12목표대학', 'profile.interests': 'ZZ12관심', 'profile.strengths': 'ZZ12강점', 'profile.concerns': 'ZZ12고민',
  'feedback.content': 'ZZ12피드백', 'request.memo': 'ZZ12신청메모', 'note.content': 'ZZ12상담내용', 'note.agreement': 'ZZ12합의'
};
const NOTE_TYPE = '건강', NOTE_TARGET = '학부모';

// 응답 키 → 시트 열(가상 칸 teacher_name 포함). 함수가 내보낼 수 있는 칸 = 값들
const PROFILE_MAP = { id: 'id', version: 'version', submittedAt: 'submitted_at', hopes: 'hopes', targets: 'targets', interests: 'interests', strengths: 'strengths', concerns: 'concerns', parentFields: 'parent_fields' };
const FB_MAP = (role) => ({ id: 'id', content: 'content', teacherName: role === 'student' ? 'teacher_name' : 'teacher_email', at: 'created_at', version: 'target_id', mine: 'teacher_email' });
const REQ_COLS = ['id', 'term_id', 'student_id', 'requester_email', 'wish_dates', 'topic', 'memo', 'status', 'decided_date', 'linked_note_id', 'cancel_reason', 'created_at'];
const REQ_MAP = Object.assign(Object.fromEntries(REQ_COLS.map((c) => [c, c])), { wishDates: 'wish_dates' });
const NOTE_STAFF_MAP = { id: 'id', date: 'date', dateKo: 'date', type: 'type', target: 'target', teacher: 'teacher_email', content: 'content', showToParent: 'show_to_parent',
  status: 'status', cancelReason: 'cancel_reason', fixed: 'type', mine: 'teacher_email', canEdit: 'status', agreement: 'agreement', agreementToParent: 'agreement_to_parent',
  profileVersion: 'profile_version', requestId: 'request_id' };
const NOTE_MINE_MAP = { id: 'id', date: 'date', dateKo: 'date', teacher_name: 'teacher_name', agreement: 'agreement', agreement_to_parent: 'agreement_to_parent' };
const PORTAL_NOTE_MAP = { date: 'date', dateKo: 'date', teacher: 'teacher_name', agreement: 'agreement' };

function world() {
  const env = createGasEnv({ owner: OWNER, now: NOW });
  Object.assign(env.scriptProps, { TEST_TEACHER_EMAIL: T, TEST_STUDENT_EMAIL: A_EMAIL, TEST_PARENT_EMAIL: PA, TEST_HOMEROOM_EMAIL: HR });
  ['setup', 'seedFakeData', 'seedFakeStage1', 'seedFakeStage6'].forEach((f) => env.asOwner((c) => c[f]()));
  env.asOwner((c) => {
    c.addUser(AD, '시험 관리자', 'admin'); c.addUser(ATT, '시험 출결', 'attendance'); c.addUser(DUTY, '시험 근무표', 'duty_manager');
    c.addUser(HR2, '시험 담임 2', 'homeroom', '3-7'); c.addUser(B_EMAIL, '가짜 학생 B', 'student'); c.addUser(PB, '가짜 학부모 B', 'parent');
  });
  const term = env.as(OWNER, (c) => c.getCurrentTerm_());
  const A = env.rows('students').find((s) => s.email === A_EMAIL), B = env.rows('students').find((s) => s.email === B_EMAIL);
  const teacherOf = (sid) => env.rows('enrollments').find((e) => e.term_id === term.id && e.student_id === sid).teacher_email;
  assert.deepStrictEqual([teacherOf(A.id), A.grade + '-' + A.class_no, teacherOf(B.id) !== T, teacherOf(B.id) !== T_OTHER], [T, '1-1', true, true], '가짜 데이터 전제');
  assert.ok(env.rows('guardian_links').some((g) => g.student_id === B.id && g.parent_email === PB) && !env.rows('guardian_links').some((g) => g.student_id === A.id && g.parent_email === PB));
  const call = (who, fn, ...a) => plain(env.call(who, fn, ...a));
  const ok = (r, what) => { assert.strictEqual(r && r.ok, true, what + ' ' + JSON.stringify(r).slice(0, 300)); return r; };
  // 심기(화면과 같은 공개 함수로): 진로 프로필 새 버전(hopes만 공개)·피드백·상담 신청·상담일지(학부모에게 상담 보임)·합의 사항 공개 켜기
  const open = env.rows('counsel_requests', 'counsel').filter((r) => r.student_id === A.id && ['신청', '확정'].includes(r.status));
  open.forEach((r) => ok(call(A_EMAIL, 'cancelCounselRequest', r.id, '가짜 취소'), '열린 신청 취소'));
  ok(call(A_EMAIL, 'submitCareerProfile', { hopes: [{ rank: 1, field: '가짜 분야', job: M['profile.hopes'] }], targets: [{ university: M['profile.targets'], unit: '가짜학과', track: '학생부종합' }],
    interests: M['profile.interests'], strengths: M['profile.strengths'], concerns: M['profile.concerns'], fields: { hopes: true, targets: false, interests: false, strengths: false, concerns: false } }), '프로필');
  const profile = env.rows('career_profiles').filter((r) => r.student_id === A.id).sort((a, b) => Number(b.version) - Number(a.version))[0];
  ok(call(T, 'addCareerFeedback', A.id, profile.id, M['feedback.content']), '피드백');
  const feedback = env.rows('feedback').find((f) => f.content === M['feedback.content']);
  ok(call(A_EMAIL, 'submitCounselRequest', { dates: ['2027-04-22', '2027-04-23'], topic: '학습', memo: M['request.memo'] }), '신청');
  const request = env.rows('counsel_requests', 'counsel').find((r) => r.memo === M['request.memo']);
  ok(call(T, 'saveCounselNote', { studentId: A.id, date: TODAY, type: NOTE_TYPE, target: NOTE_TARGET, content: M['note.content'], agreement: M['note.agreement'], showToParent: true }), '상담일지');
  const note = env.rows('counsel_notes', 'counsel').find((n) => n.content === M['note.content']);
  ok(call(A_EMAIL, 'setAgreementShare', note.id, true), '합의 사항 공개');
  const table = env.as(OWNER, (c) => JSON.parse(JSON.stringify(c.S6_TABLE)));
  return { env, term, A, B, profile, feedback, request, note, table, call, ok };
}

/** 보는 사람 → 기록마다 s6Visible_ 역할(null = 첫 줄 거부). 표의 'none' 교사·남의 학생·남의 학부모는 권한 키에서 막힌다 */
const VIEWERS = [
  { k: '학생 본인', email: A_EMAIL, role: 'student' }, { k: '다른 학생', email: B_EMAIL, role: null },
  { k: '학부모', email: PA, role: 'parent' }, { k: '다른 학부모', email: PB, role: null },
  { k: '지금 담당', email: T, role: 'assigned' }, { k: '담당 아닌 학사 교사', email: T_OTHER, role: null },
  { k: '담임(자기 반)', email: HR, role: 'homeroom' }, { k: '담임(남의 반)', email: HR2, role: null },
  { k: '관리자', email: AD, role: 'admin' }, { k: 'owner(관리자+학사 교사)', email: OWNER, role: 'admin' },
  { k: '출결 담당', email: ATT, role: null }, { k: '근무표 담당', email: DUTY, role: null }
];
// 기록 종류 → [공개 함수, 권한 키, 그 함수를 부를 수 있는 역할]
const READS = {
  career: { fn: 'getCareerStudent', key: 'career.view', roles: ['student', 'parent', 'assigned', 'homeroom', 'admin'] },
  request: { fn: 'getCounselRequestsOfStudent', key: 'counsel.request.view', roles: ['student', 'assigned', 'homeroom', 'admin'] },
  notesStaff: { fn: 'getCounselNotes', key: 'counsel.view', roles: ['assigned', 'homeroom', 'admin'] },
  notesMine: { fn: 'getMyCounselNotes', key: 'counsel.note.view', roles: ['student', 'parent'] }
};

const allowed = (w, kind, role) => { const spec = w.table[kind][role]; return spec === 'ALL' ? w.table[kind].cols.slice() : Array.isArray(spec) ? spec.slice() : null; };
/** 응답 객체의 키를 열 이름으로 되돌린 집합. 대응표에 없는 키는 '?키'로 남겨 비교에서 드러나게 한다 */
const colsOf = (obj, map) => [...new Set(Object.keys(obj || {}).map((k) => map[k] || '?' + k))].sort();
const expectCols = (allow, map) => [...new Set(Object.values(map))].filter((c) => allow.includes(c)).sort();

/** 학생을 오늘부터 학사 퇴실시킨다(화면과 같은 previewMove → saveMove, 하루 전에 신청) */
function leave(w) {
  const sid = w.A.id;
  const dorm = w.env.as(OWNER, (c) => c.statusOn_(c.readAll_('status_changes'), sid, '기숙사', TODAY)) === '입실';
  const mv = { studentId: sid, type: dorm ? '학사 및 기숙사 퇴실' : '학사 퇴실', requestedAt: '2027-04-19T10:00:00', effectiveDate: TODAY, dinner: '중단', docSubmitted: false, reason: '가짜 퇴실' };
  w.env.setNow('2027-04-19T10:00:00');
  const pv = w.call(T, 'previewMove', mv);
  w.ok(pv, '퇴실 미리 보기');
  w.ok(w.call(T, 'saveMove', mv, pv.expect), '퇴실 저장');
  w.env.setNow(TODAY + 'T12:00:00');
  assert.strictEqual(w.env.as(OWNER, (c) => c.statusOn_(c.readAll_('status_changes'), sid, '학사', TODAY)), '퇴실');
}

module.exports = { OWNER, A_EMAIL, PA, T, HR, HR2, AD, ATT, DUTY, T_OTHER, B_EMAIL, PB, NOW, TODAY, M, NOTE_TYPE, NOTE_TARGET, PROFILE_MAP, FB_MAP, REQ_COLS, REQ_MAP, NOTE_STAFF_MAP, NOTE_MINE_MAP, PORTAL_NOTE_MAP, world, VIEWERS, READS, allowed, colsOf, expectCols, leave };
