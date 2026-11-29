/**
 * T12 6단계 입구 거부 줄(마무리 점검 ①~③). 가짜 데이터만. 도구는 tests/helpers/stage6-world.js.
 *  1) saveCoursePlan(plan.edit)은 학생 본인만 — 교사·담임·관리자·학부모·출결·근무표는 첫 줄 거부 + denied:plan.edit, 시트에 줄이 늘지 않는다.
 *  2) getCareerContext·getCoursePlanContext는 '보고 싶은 역할'을 요청값으로 받는다(home.view, scope ownRole).
 *     가지지 않은 역할을 요청하면 거부 + denied:home.view(역할 사칭). 자기 역할 요청은 허용, 모르는 역할 이름은 자기 역할로 바뀐다.
 */
const assert = require('assert');
const { test } = require('../helpers/harness');
const { A_EMAIL, PA, T, HR, AD, ATT, DUTY, world } = require('../helpers/stage6-world');

test('T12 saveCoursePlan: 학생 본인 말고는 첫 줄 거부 + denied:plan.edit, 줄이 늘지 않는다', () => {
  const w = world(), env = w.env;
  const before = env.rows('course_plans').length;
  [T, HR, AD, PA, ATT, DUTY].forEach((who) => env.expectDenied(who, 'plan.edit', 'saveCoursePlan', []));
  assert.strictEqual(env.rows('course_plans').length, before, '거부된 호출이 시트에 쓰면 안 된다');
  env.expectAllowed(A_EMAIL, 'saveCoursePlan', []);   // 감시가 헛돌지 않게: 본인은 첫 줄을 지난다
});

// [누가, 요청한 역할] — 모두 그 사람이 가지지 않은 역할
const SPOOF = [[PA, 'admin'], [PA, 'homeroom'], [PA, 'student'], [A_EMAIL, 'hall_teacher'], [A_EMAIL, 'parent'], [A_EMAIL, 'admin'],
  [T, 'admin'], [T, 'homeroom'], [HR, 'admin'], [AD, 'student'], [ATT, 'admin'], [DUTY, 'hall_teacher']];
const OWN = [[A_EMAIL, 'student', 'student'], [PA, 'parent', 'parent'], [T, 'hall_teacher', 'staff'], [HR, 'homeroom', 'staff'], [AD, 'admin', 'staff']];

['getCareerContext', 'getCoursePlanContext'].forEach((fn) => {
  test(`T12 ${fn}: 가지지 않은 역할 요청은 거부 + denied:home.view(역할 사칭), 자기 역할은 허용`, () => {
    const w = world(), env = w.env;
    SPOOF.forEach(([who, role]) => env.expectDenied(who, 'home.view', fn, role));
    OWN.forEach(([who, role, mode]) => {
      const r = env.as(who, (c) => c[fn](role));
      assert.ok(r && r.ok, `${who} ${role}: ${JSON.stringify(r)}`);
      assert.strictEqual(r.mode, mode, `${who} ${role}`);
      if (mode === 'staff') assert.strictEqual(r.role, role, '응답의 역할은 요청(=가진) 역할');
    });
    // 모르는 역할 이름 → 자기 역할로 바뀐다(사칭이 아니라 기본값). 학부모가 'owner'를 넣어도 학부모 화면
    const r = env.as(PA, (c) => c[fn]('owner'));
    assert.strictEqual(r.mode, 'parent');
  });
});
