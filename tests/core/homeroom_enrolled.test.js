/** 담임은 '자기 반 학사생'만(Auth.gs studentFacts_ inHomeroom = 같은 반 + 이번 기간 등록, T13 7번). 가짜 데이터만. */
const assert = require('assert');
const { test } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const HR = 'test.homeroom@example.com';

test('담임: 이번 기간 등록이 없는 자기 반 학생은 거부 + denied:student.view, 등록된 자기 반 학생은 허용', () => {
  const env = createGasEnv({ now: '2027-04-20T10:00:00' });
  env.seedFake({});
  const s1 = env.rows('students')[0];   // 담임 반(seedFake: 학생 1번의 반)
  const other = env.asOwner((c) => c.appendRecord_('students', {
    student_no: '1' + ('0' + s1.class_no).slice(-2) + '98', name: '가짜같은반미등록', gender: '여', grade: String(s1.grade), class_no: String(s1.class_no), number: '98', track: '',
    email: 'fake.sameclass@example.com', memo: '가짜 데이터(등록 없음)'
  }, env.owner));
  env.expectAllowed(HR, 'getStudentSummary', s1.id);
  env.expectDenied(HR, 'student.view', 'getStudentSummary', other.id);
  assert.ok(!env.rows('enrollments').some((e) => e.student_id === other.id), '정말 등록이 없는 학생');
});
