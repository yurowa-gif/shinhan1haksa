/**
 * doGet ?role=(Code.gs 역할 전환): 가지지 않은 역할을 요청하면 자기 첫 역할의 화면 틀이 나오고, 요청한 역할의 화면 틀·이름·탭은 나오지 않는다.
 * (데이터는 화면이 부르는 getHomeData(role)의 첫 줄 거부가 막는다 — gas_fakes·skeleton 시험.) 가진 역할로 바꾸는 것은 된다. 가짜 데이터만.
 */
const assert = require('assert');
const { test } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const open = (env, who, role) => env.as(who, (c) => c.doGet({ parameter: role === undefined ? {} : { role } }));
const view = (p) => JSON.parse(JSON.stringify({ role: p._vars.role, label: p._vars.roleLabel, tabs: p._vars.roleTabs.map((t) => t.code), title: p._title, content: p._content }));

test('doGet ?role=: 가지지 않은 역할 요청은 자기 첫 역할의 화면 틀과 똑같다(요청한 역할의 이름·탭·제목 없음)', () => {
  const env = createGasEnv({ now: '2027-03-03T20:00:00' });
  env.seedFake({});
  const cases = [['test.parent@example.com', 'admin'], ['test.parent@example.com', 'student'], ['test.student@example.com', 'hall_teacher'], ['test.student@example.com', 'parent'],
    ['test.teacher@example.com', 'admin'], ['test.homeroom@example.com', 'admin'], ['test.parent@example.com', 'owner'], ['test.student@example.com', '<b>admin</b>']];
  for (const [who, role] of cases) {
    const plain = view(open(env, who)), spoof = view(open(env, who, role));
    assert.deepStrictEqual(spoof, plain, who + ' ?role=' + role);
    assert.ok(!spoof.tabs.includes(role) && spoof.role !== role, who + ' ' + role);
  }
  // 화면이 요청한 역할로 데이터를 부르면 첫 줄 거부(계정마다 한 번 — 같은 계정·같은 키의 거부 기록은 10분에 한 줄)
  for (const [who, role] of [['test.parent@example.com', 'admin'], ['test.student@example.com', 'hall_teacher'], ['test.teacher@example.com', 'admin'], ['test.homeroom@example.com', 'admin']]) {
    env.expectDenied(who, 'home.view', 'getHomeData', role);
  }
});

test('doGet ?role=: 가진 역할로는 바꿀 수 있다(감시가 헛돌지 않게)', () => {
  const env = createGasEnv({ now: '2027-03-03T20:00:00' });
  env.seedFake({});
  const o = view(open(env, 'owner@example.com', 'hall_teacher'));
  assert.deepStrictEqual([o.role, o.label, o.tabs.includes('admin')], ['hall_teacher', '학사 교사', true]);
  assert.strictEqual(view(open(env, 'owner@example.com', 'admin')).role, 'admin');
});
