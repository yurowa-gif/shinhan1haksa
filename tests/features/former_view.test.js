/** 전 담당교사(결정 97·104)가 타임라인에서 ?student=로 올 때: 서버는 자기 담당 기간 것만 주고 viewer.former로 '읽기 전용' 안내를 알린다. 쓰는 단추(canFeedback·canConfirm)는 false. */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const OWNER = 'owner@example.com', ST = 'test.student@example.com', PA = 'test.parent@example.com', T1 = 'test.teacher@example.com', HR = 'test.homeroom@example.com',
  AD = 'test.admin@example.com', PREV = 'test.prev@example.com', OTHER = 'fake.teacher1@example.com';

function world() {
  const env = createGasEnv({ owner: OWNER, now: '2027-04-20T10:00:00' });
  Object.assign(env.scriptProps, { TEST_TEACHER_EMAIL: T1, TEST_STUDENT_EMAIL: ST, TEST_PARENT_EMAIL: PA, TEST_HOMEROOM_EMAIL: HR });
  env.asOwner((c) => c.setup());
  env.asOwner((c) => c.seedFakeData());
  env.asOwner((c) => c.seedFakeStage1());
  env.asOwner((c) => c.seedFakeStage6());
  env.asOwner((c) => c.addUser(AD, '시험 관리자', 'admin'));
  env.rows('course_plans').forEach((r) => env.asOwner((c) => c.updateRecord_('course_plans', r.id, { status: '취소', cancel_reason: '시험' }, OWNER)));
  const me = env.rows('students').find((s) => s.email === ST), now = env.rows('terms').find((t) => t.name === '2027 1학기');
  const old = env.rows('terms').find((t) => t.id !== now.id && t.end_date < now.start_date);
  const oldEnr = env.rows('enrollments').find((e) => e.term_id === old.id && e.student_id === me.id);
  assert.ok(old && oldEnr, '지난 기간 등록이 가짜 데이터에 있다');
  const profs = env.rows('career_profiles').filter((r) => r.student_id === me.id && r.status === '유효').sort((a, b) => Number(a.version) - Number(b.version));
  env.asOwner((c) => {
    c.addUser(PREV, '시험 전 담당', 'hall_teacher');
    c.updateRecord_('enrollments', oldEnr.id, { teacher_email: PREV }, OWNER);
    c.updateRecord_('career_profiles', profs[0].id, { term_id: old.id }, OWNER);
    c.appendRecord_('course_plans', { term_id: old.id, student_id: me.id, entry_year: String(2027 - Number(me.grade) + 1), grade: '1', semester: '1', choice_group: '선택군 A', course: '화법과 언어', state: '계획',
      confirmed_by: '', confirmed_at: '', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' }, OWNER);
    c.appendRecord_('course_plans', { term_id: now.id, student_id: me.id, entry_year: String(2027 - Number(me.grade) + 1), grade: '1', semester: '2', choice_group: 'B', course: '기하', state: '계획',
      confirmed_by: '', confirmed_at: '', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' }, OWNER);
  });
  return { env, me, now, old, oldVersion: Number(profs[0].version) };
}

test('전 담당: 진로 프로필은 자기 기간 버전만, viewer.former·formerTerms로 안내하고 쓰는 단추(canFeedback)는 없다', () => {
  const w = world(), r = w.env.call(PREV, 'getCareerStudent', w.me.id, 0);
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(plain(r.viewer), { role: 'none', former: true, formerTerms: [w.old.name] });
  assert.deepStrictEqual(r.versions.map((v) => v.version), [w.oldVersion], '자기 담당 기간 버전만');
  assert.strictEqual(r.canFeedback, false); assert.strictEqual(r.canWrite, false);
  assert.ok(!JSON.stringify(r).includes(w.now.name), '이번 기간 이름은 싣지 않는다');
});

test('전 담당: 이수 계획은 자기 기간 줄만(이번 기간 줄 없음), canConfirm false, 고르기 옵션 없음', () => {
  const w = world(), r = w.env.call(PREV, 'getCoursePlanStudent', w.me.id);
  assert.deepStrictEqual(plain(r.viewer), { role: 'none', former: true, formerTerms: [w.old.name] });
  assert.deepStrictEqual(plain(r.semesters.flatMap((s) => s.rows.map((x) => x.course))), ['화법과 언어'], '자기 기간의 줄만');
  assert.strictEqual(r.canConfirm, false); assert.strictEqual(r.canWrite, false); assert.ok(!r.options);
  w.env.expectDenied(PREV, 'plan.confirm', 'confirmCoursePlan', w.me.id, []);
});

test('전 담당 표시는 전 담당에게만: 지금 담당·관리자·학생·학부모 응답에는 former가 없다, 담당한 적 없는 교사는 거부', () => {
  const w = world();
  [[T1, 'getCareerStudent'], [AD, 'getCareerStudent'], [ST, 'getCareerStudent'], [PA, 'getCareerStudent'], [T1, 'getCoursePlanStudent'], [ST, 'getCoursePlanStudent']].forEach(([who, fn]) => {
    const r = w.env.call(who, fn, ...(fn === 'getCareerStudent' ? [w.me.id, 0] : [w.me.id]));
    assert.ok(!JSON.stringify(r).includes('"former"'), who + ' ' + fn);
  });
  w.env.expectDenied(OTHER, 'career.view', 'getCareerStudent', w.me.id, 0);
  w.env.expectDenied(OTHER, 'plan.view', 'getCoursePlanStudent', w.me.id);
});
