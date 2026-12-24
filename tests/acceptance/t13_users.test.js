/**
 * T13 권한 행렬 — C55 교사 계정 화면(src/features/Users.gs: getUserList·previewUser·saveUser·findPortalAccount·setPortalAccountActive). 가짜 계정만.
 *  1) 역할 7개 × 함수 5개: 관리자만 통과, 나머지 6역할은 첫 줄 거부 + denied:users.view/users.edit, 시트는 그대로.
 *  2) 막기: 자기 끄기(이메일 대소문자를 바꿔도), 혼자 남은 관리자의 관리자 역할 빼기, 학생·학부모 역할 주기, 섞인 계정(교사+학생) 고치기·켜고 끄기 — 쓰지 않는다.
 *  3) stale: 화면이 본 뒤 다른 관리자가 바꾸면 saveUser·setPortalAccountActive가 쓰지 않는다.
 *  4) audit: 바꾼 줄의 전후 값이 audit_log에 남고, 화면 응답의 '바꾼 사람'은 이름뿐(이메일 아님).
 *  5) 끈 계정은 바로 다음 요청부터 거부(교사·학생), 다시 켜면 돌아온다.
 *  6) findPortalAccount: 교사·섞인 계정·없는 이메일에 똑같은 답(교사 계정이 있는지 흘리지 않는다).
 *  7) 응답에 다른 탭 정보가 없다(학생 학번·연락처·보호자·담당·근무 이메일 등).
 */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const OWNER = 'owner@example.com', AD = 'test.admin@example.com', T = 'test.teacher@example.com', HR = 'test.homeroom@example.com', ATT = 'test.attendance@example.com',
  DUTY = 'test.duty@example.com', ST = 'test.student@example.com', PA = 'test.parent@example.com', MIX = 'fake.mixed@example.com';
const ROLE_ACCOUNTS = { admin: AD, duty_manager: DUTY, attendance: ATT, hall_teacher: T, homeroom: HR, student: ST, parent: PA };

function makeEnv() {
  const env = createGasEnv({ now: '2027-04-20T10:00:00' });
  env.seedFake({});
  // 섞인 계정: 교사 역할 + 학생 역할(시트에서 손으로 만든 경우)
  env.asOwner((c) => c.appendRecord_('users', { email: MIX, name: '가짜섞인계정', roles: 'hall_teacher,student', homeroom_class: '', active: 'TRUE', memo: '가짜 데이터' }, OWNER));
  return env;
}
const call = (env, who, fn, ...a) => plain(env.call(who, fn, ...a));
const userRow = (env, email) => env.rows('users').find((u) => String(u.email).toLowerCase() === email);
const viewOf = (env, email) => call(env, AD, 'getUserList').users.find((u) => u.email === email);
const input = (u, o) => Object.assign({ email: u.email, name: u.name, roles: u.roles, homeroomClass: u.homeroomClass, active: u.active }, o || {});

test('T13 권한 행렬(C55): 역할 7개 × 함수 5개 — 관리자만 통과, 나머지는 첫 줄 거부 + denied:users.view/edit, 시트는 그대로', () => {
  const env = makeEnv();
  const t = viewOf(env, T), st = call(env, AD, 'findPortalAccount', ST).account;
  const fns = [['users.view', 'getUserList', []], ['users.edit', 'previewUser', [input(t, { name: '바뀐이름' })]], ['users.edit', 'saveUser', [input(t, { name: '바뀐이름' }), t.token]],
    ['users.view', 'findPortalAccount', [ST]], ['users.edit', 'setPortalAccountActive', [ST, false, st.token]]];
  const before = JSON.stringify(env.rows('users'));
  for (const [role, who] of Object.entries(ROLE_ACCOUNTS)) {
    if (role === 'admin') continue;
    for (const [key, fn, args] of fns) env.expectDenied(who, key, fn, ...args);
  }
  assert.strictEqual(JSON.stringify(env.rows('users')), before, '거부된 호출은 users 탭을 바꾸지 않는다');
  for (const [, fn, args] of fns.filter(([k]) => k === 'users.view').concat([fns[1]])) env.expectAllowed(AD, fn, ...args);
  assert.strictEqual(call(env, AD, 'saveUser', input(t, { name: '바뀐이름' }), t.token).ok, true, '관리자는 저장까지');
});

test('T13 막기(C55): 자기 끄기(대소문자 바꿔도)·혼자 남은 관리자의 관리자 빼기·학생/학부모 역할 주기·섞인 계정 고치기와 켜고 끄기 — 모두 쓰지 않는다', () => {
  const env = makeEnv();
  const n0 = env.rows('audit_log').length;
  const me = viewOf(env, AD);
  for (const em of [AD, AD.toUpperCase(), ' ' + AD + ' ']) {
    const r = call(env, AD, 'saveUser', input(me, { email: em, active: false }), me.token);
    assert.strictEqual(r.ok, false, '자기 끄기 ' + em);
  }
  // 소유자의 관리자 역할을 빼서 관리자를 한 명으로 만든 뒤, 그 한 명이 자기 관리자 역할을 빼거나 꺼도 막힌다
  const ow = viewOf(env, OWNER);
  assert.strictEqual(call(env, AD, 'saveUser', input(ow, { roles: ['hall_teacher'] }), ow.token).ok, true, '다른 관리자가 있으면 뺄 수 있다');
  const me2 = viewOf(env, AD);
  assert.strictEqual(me2.lastAdmin, true);
  const n1 = env.rows('audit_log').length;
  assert.strictEqual(call(env, AD, 'previewUser', input(me2, { roles: ['hall_teacher'] })).ok, false, '마지막 관리자 빼기(미리 보기)');
  assert.strictEqual(call(env, AD, 'saveUser', input(me2, { roles: ['hall_teacher'] }), me2.token).ok, false, '마지막 관리자 빼기(저장)');
  assert.strictEqual(call(env, AD, 'saveUser', input(me2, { active: false }), me2.token).ok, false, '마지막 관리자 끄기');
  // 학생·학부모 역할 주기
  const t = viewOf(env, T);
  for (const roles of [['hall_teacher', 'student'], ['parent'], ['student']]) assert.strictEqual(call(env, AD, 'saveUser', input(t, { roles }), t.token).ok, false, roles.join(','));
  assert.strictEqual(call(env, AD, 'saveUser', { email: 'fake.newparent@example.com', name: '가짜새보호자', roles: ['parent'], homeroomClass: '', active: true }, '').ok, false, '새 계정에 학부모 역할');
  // 섞인 계정: 교사 화면에서도(readOnly), 학생·학부모 찾기에서도 고칠 수 없다
  const mix = viewOf(env, MIX);
  assert.strictEqual(mix.readOnly, true);
  assert.strictEqual(call(env, AD, 'saveUser', input(mix, { name: '바꿈' }), mix.token).ok, false, '섞인 계정 이름');
  assert.strictEqual(call(env, AD, 'saveUser', input(mix, { active: false }), mix.token).ok, false, '섞인 계정 끄기');
  assert.strictEqual(call(env, AD, 'setPortalAccountActive', MIX, false, mix.token).ok, false, '학생·학부모 쪽으로도 못 끈다');
  assert.strictEqual(env.rows('audit_log').length, n1, '막힌 저장은 쓰지 않는다(audit_log 그대로)');
  assert.ok(n1 > n0);
  assert.deepStrictEqual([userRow(env, AD).active, userRow(env, AD).roles, userRow(env, MIX).active, userRow(env, MIX).name], ['TRUE', 'admin', 'TRUE', '가짜섞인계정']);
});

test('T13 stale(C55): 화면이 본 뒤 다른 관리자가 바꾸면 saveUser·setPortalAccountActive는 쓰지 않는다', () => {
  const env = makeEnv();
  const t = viewOf(env, T), p = call(env, AD, 'previewUser', input(t, { name: '가짜이름A' }));
  assert.strictEqual(p.ok, true);
  assert.strictEqual(call(env, OWNER, 'saveUser', input(t, { name: '가짜이름B' }), t.token).ok, true, '다른 관리자가 먼저');
  const r = call(env, AD, 'saveUser', input(t, { name: '가짜이름A' }), p.expect);
  assert.deepStrictEqual([r.ok, r.stale], [false, true]);
  assert.strictEqual(userRow(env, T).name, '가짜이름B');
  const st = call(env, AD, 'findPortalAccount', ST).account;
  assert.strictEqual(call(env, OWNER, 'setPortalAccountActive', ST, false, st.token).ok, true);
  const r2 = call(env, AD, 'setPortalAccountActive', ST, true, st.token);
  assert.deepStrictEqual([r2.ok, r2.stale], [false, true]);
  assert.strictEqual(userRow(env, ST).active, 'FALSE');
});

test('T13 audit(C55): 바꾼 줄의 전후 값이 audit_log에 남고, 화면 응답의 바꾼 사람은 이름뿐이다', () => {
  const env = makeEnv();
  const t = viewOf(env, T);
  assert.strictEqual(call(env, AD, 'saveUser', input(t, { roles: ['hall_teacher', 'attendance'] }), t.token).ok, true);
  const st = call(env, AD, 'findPortalAccount', PA).account;
  assert.strictEqual(call(env, AD, 'setPortalAccountActive', PA, false, st.token).ok, true);
  const rows = env.rows('audit_log').filter((a) => a.sheet === 'users' && a.action === 'update');
  const tRow = rows.find((a) => a.row_id === userRow(env, T).id), pRow = rows.find((a) => a.row_id === userRow(env, PA).id);
  assert.deepStrictEqual([JSON.parse(tRow.before).roles, JSON.parse(tRow.after).roles, tRow.created_by], ['hall_teacher', 'attendance,hall_teacher', AD]);
  assert.deepStrictEqual([JSON.parse(pRow.before).active, JSON.parse(pRow.after).active], ['TRUE', 'FALSE']);
  const v = viewOf(env, T), list = call(env, AD, 'getUserList');
  assert.strictEqual(v.updatedBy, userRow(env, AD).name, '바꾼 사람 = 이름');
  assert.ok(list.users.every((u) => !/@/.test(u.updatedBy)), '바꾼 사람 칸에 이메일 없음');
  // 이메일은 각 줄의 email 칸에만(다른 칸·경고 문장에 남의 이메일 없음)
  for (const u of list.users) { const o = Object.assign({}, u); delete o.email; assert.ok(!/@/.test(JSON.stringify(o)), u.email + ' 줄의 다른 칸에 이메일'); }
});

test('T13 끄기(C55): 끈 교사·학생 계정은 바로 다음 요청부터 거부되고, 다시 켜면 돌아온다', () => {
  const env = makeEnv();
  env.expectAllowed(T, 'getHomeData', 'hall_teacher');
  const t = viewOf(env, T);
  assert.strictEqual(call(env, AD, 'saveUser', input(t, { active: false }), t.token).ok, true);
  env.expectDenied(T, 'home.view', 'getHomeData', 'hall_teacher');
  const st = call(env, AD, 'findPortalAccount', ST).account;
  assert.strictEqual(call(env, AD, 'setPortalAccountActive', ST, false, st.token).ok, true);
  env.expectDenied(ST, 'home.view', 'getHomeData', 'student');
  const t2 = viewOf(env, T);
  assert.strictEqual(call(env, AD, 'saveUser', input(t2, { active: true }), t2.token).ok, true);
  env.expectAllowed(T, 'getHomeData', 'hall_teacher');
  const st2 = call(env, AD, 'findPortalAccount', ST).account;
  assert.strictEqual(call(env, AD, 'setPortalAccountActive', ST, true, st2.token).ok, true);
  env.expectAllowed(ST, 'getHomeData', 'student');
});

test('T13 findPortalAccount(C55): 교사·섞인 계정·꺼진 교사·없는 이메일은 같은 답 — 교사 계정이 있는지 흘리지 않는다', () => {
  const env = makeEnv();
  const t = viewOf(env, 'fake.teacher2@example.com');
  assert.strictEqual(call(env, AD, 'saveUser', input(t, { active: false }), t.token).ok, true);
  const answers = [T, AD, MIX, 'fake.teacher2@example.com', 'fake.nobody@example.com', 'FAKE.NOBODY@example.com '].map((e) => JSON.stringify(call(env, AD, 'findPortalAccount', e)));
  assert.strictEqual(new Set(answers).size, 1, answers.join('\n'));
  const off = [T, MIX, 'fake.nobody@example.com'].map((e) => { const r = call(env, AD, 'setPortalAccountActive', e, false, 'x'); return JSON.stringify([r.ok, r.stale, r.errors]); });
  assert.strictEqual(new Set(off).size, 1, '켜고 끄기 거부도 같은 답');
});

test('T13 응답(C55): 다른 탭 정보가 없다 — 목록은 교사 쪽 계정과 건수만, 학생 찾기는 이름·학년·반만', () => {
  const env = makeEnv();
  const list = call(env, AD, 'getUserList'), text = JSON.stringify(list);
  const students = env.rows('students'), links = env.rows('guardian_links');
  const leak = [].concat(students.map((s) => s.email), students.map((s) => s.student_no), students.map((s) => s.name), links.map((l) => l.parent_email)).filter((x) => x && text.includes(String(x)));
  assert.deepStrictEqual(leak, [], '목록에 학생·보호자 정보 없음');
  assert.deepStrictEqual(Object.keys(list.counts).sort(), ['active', 'parents', 'students', 'teachers']);
  assert.ok(!list.users.some((u) => u.email === ST || u.email === PA), '학생·학부모 계정 줄 없음');
  const s = call(env, AD, 'findPortalAccount', ST).account, me = students.find((x) => x.email === ST);
  assert.deepStrictEqual(Object.keys(s).sort(), ['active', 'classNo', 'email', 'grade', 'name', 'roleKo', 'token']);
  assert.ok(!JSON.stringify(s).includes(String(me.student_no)) && !JSON.stringify(s).includes(me.id), '학번·학생 id 없음');
  const p = call(env, AD, 'findPortalAccount', PA).account;
  assert.deepStrictEqual(Object.keys(p).sort(), ['active', 'email', 'name', 'roleKo', 'token'], '학부모는 자녀 정보 없음');
});
