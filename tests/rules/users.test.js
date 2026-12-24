/** R32 교사 계정 화면 규칙(UserRules): 추가·고치기 검사, 끄기·역할 빼기 판정(자기 자신·마지막 관리자)과 경고. 가짜 계정만. */
const assert = require('assert');
const { test, loadGs, plain } = require('../helpers/harness');

const ctx = loadGs(['src/Schema.gs', 'src/Auth.gs', 'src/rules/DateRules.gs', 'src/rules/UserRules.gs']);
const U = (id, email, roles, extra) => Object.assign({ id, email, name: '가짜' + id, roles, homeroom_class: '', active: 'TRUE' }, extra || {});
const USERS = [U('a1', 'admin1@example.com', 'admin,hall_teacher'), U('t1', 'teacher1@example.com', 'hall_teacher'),
  U('h1', 'homeroom1@example.com', 'homeroom', { homeroom_class: '1-3' }), U('d1', 'duty1@example.com', 'duty_manager,attendance'),
  U('x1', 'off@example.com', 'hall_teacher', { active: 'FALSE' }), U('s1', 'student1@example.com', 'student'), U('p1', 'parent1@example.com', 'parent')];
const ck = (input, c, users) => plain(ctx.userCheck_(input, users || USERS, c || { selfEmail: 'admin1@example.com' }));

test('역할·켜짐·이메일·반 읽기가 Auth.gs와 같다(USER_TEACHER_ROLES ⊂ ROLES, userActive_ = isTruthy_, userEmail_ = normalizeEmail_, userClass_ ↔ sameClass_)', () => {
  assert.deepStrictEqual(plain(ctx.USER_TEACHER_ROLES).concat(plain(ctx.USER_PORTAL_ROLES)).sort(), plain(ctx.ROLES).slice().sort());
  ['TRUE', 'true', ' O ', 'y', 'yes', '1', '예', '활성', 'FALSE', '', 'no', '0', 'x', undefined].forEach((v) => assert.strictEqual(ctx.userActive_(v), ctx.isTruthy_(v), String(v)));
  [' A@B.kr ', 'x@y.z', ''].forEach((v) => assert.strictEqual(ctx.userEmail_(v), ctx.normalizeEmail_(v)));
  Object.keys(plain(ctx.ROLE_LABELS)).forEach((r) => assert.strictEqual(ctx.USER_ROLE_KO[r], ctx.ROLE_LABELS[r], r));
  [['1-3', '1-3'], [' 1 - 03 ', '1-3'], ['2-10', '2-10'], ['1반', ''], ['0-3', ''], ['1-', '']].forEach(([v, w]) => {
    assert.strictEqual(ctx.userClass_(v), w, v);
    if (w) assert.ok(ctx.sameClass_(w, w.split('-')[0], w.split('-')[1]) && ctx.sameClass_(v, w.split('-')[0], w.split('-')[1]), v + ' sameClass_');
  });
});

test('추가: 이메일 모양·중복(대소문자 무시, 꺼진 계정은 켜라고), 이름, 역할(교사 쪽만, 순서대로), 담임 반 모양·비우기', () => {
  const ok = ck({ email: ' New.Teacher@Example.com ', name: ' 가짜새교사 ', roles: ['homeroom', 'hall_teacher'], homeroomClass: '2 - 05' });
  assert.deepStrictEqual(ok, { ok: true, row: { email: 'new.teacher@example.com', name: '가짜새교사', roles: 'hall_teacher,homeroom', homeroom_class: '2-5' }, errors: [], warnings: [] });
  assert.match(ck({ email: 'bad', name: 'x', roles: 'hall_teacher' }).errors[0], /^이메일 주소를 확인해 주세요\(지금 bad\)\.$/);
  assert.match(ck({ email: '', name: 'x', roles: 'hall_teacher' }).errors[0], /이메일을 적어 주세요/);
  assert.match(ck({ email: 'TEACHER1@example.com', name: 'x', roles: 'hall_teacher' }).errors[0], /^이미 있는 계정입니다\(가짜t1\)\. 그 계정을 열어 역할을 바꿔 주세요\.$/);
  assert.match(ck({ email: 'off@example.com', name: 'x', roles: 'hall_teacher' }).errors[0], /^이미 있는 계정입니다\(가짜x1, 꺼짐\)\. 새로 추가하지 말고 꺼진 계정에서 다시 켜 주세요\.$/);
  assert.match(ck({ email: 'n@example.com', name: '', roles: 'hall_teacher' }).errors[0], /이름을 적어 주세요/);
  assert.match(ck({ email: 'n@example.com', name: 'ㄱ'.repeat(21), roles: 'hall_teacher' }).errors[0], /20자까지/);
  assert.match(ck({ email: 'n@example.com', name: 'x', roles: [] }).errors[0], /역할을 하나 이상/);
  assert.match(ck({ email: 'n@example.com', name: 'x', roles: 'hall_teacher,student' }).errors[0], /학생·학부모 역할은 이 화면에서 주지 않습니다/);
  assert.match(ck({ email: 'n@example.com', name: 'x', roles: 'boss' }).errors[0], /모르는 역할입니다: boss/);
  assert.match(ck({ email: 'n@example.com', name: 'x', roles: 'homeroom', homeroomClass: '1반' }).errors[0], /담임 반을 1-3처럼/);
  assert.deepStrictEqual(ck({ email: 'n@example.com', name: 'x', roles: 'homeroom' }).errors, ['담임이면 반을 골라 주세요.']);
  const notHr = ck({ email: 'n@example.com', name: 'x', roles: 'hall_teacher', homeroomClass: '1-2' });
  assert.deepStrictEqual([notHr.ok, notHr.row.homeroom_class, notHr.warnings], [true, '', ['담임이 아니어서 담임 반은 비우고 저장합니다.']]);
  assert.match(ck({ email: 'n@example.com', name: 'x', roles: 'homeroom', homeroomClass: '1-03' }).warnings[0], /1-3반 담임이 이미 있습니다\(가짜h1\)/);
  assert.deepStrictEqual(ck({ email: 'n@example.com', name: 'x', roles: 'admin·attendance' }).row.roles, 'admin,attendance', '가운뎃점도 읽는다');
});

test('고치기: 이메일은 그대로, 학생·학부모 계정은 못 고침, 없는 계정, 역할을 빼면 끄기와 같은 판정', () => {
  const r = ck({ id: 't1', name: '가짜고친이름', roles: 'hall_teacher,homeroom', homeroomClass: '3-1' });
  assert.deepStrictEqual(r.row, { email: 'teacher1@example.com', name: '가짜고친이름', roles: 'hall_teacher,homeroom', homeroom_class: '3-1' });
  assert.match(ck({ id: 't1', email: 'other@example.com', name: 'x', roles: 'hall_teacher' }).errors[0], /이메일은 바꿀 수 없습니다/);
  assert.strictEqual(ck({ id: 't1', email: 'TEACHER1@example.com', name: 'x', roles: 'hall_teacher' }).ok, true, '같은 이메일(대소문자)은 괜찮다');
  assert.match(ck({ id: 's1', name: 'x', roles: 'hall_teacher' }).errors[0], /명단 올리기에서 바꿉니다/);
  assert.match(ck({ id: 'zz', name: 'x', roles: 'hall_teacher' }).errors[0], /계정을 찾을 수 없습니다/);
  assert.match(ck({ id: 'a1', name: 'x', roles: 'hall_teacher' }).errors[0], /^관리자가 한 분뿐이라 뺄 수 없습니다\. 다른 선생님을 먼저 관리자로 정해 주세요\.$/, '마지막 관리자의 admin 빼기');
  const w = ck({ id: 't1', name: 'x', roles: 'homeroom', homeroomClass: '2-1' }, { selfEmail: 'admin1@example.com', counts: { assignedStudents: 5 } });
  assert.deepStrictEqual([w.ok, w.warnings], [true, ['담당 학생 5명이 이 선생님 이름으로 남아 있습니다. 담당 선생님을 바꿔 주세요. 바꾸기 전까지는 이 학생들의 상담 신청·피드백을 맡을 선생님이 없습니다.']]);
  assert.deepStrictEqual(ck({ id: 'd1', name: 'x', roles: 'duty_manager' }).warnings, ['출결 담당이 이 선생님 한 분뿐입니다. 빼면 사전 특이사항을 확인할 사람이 없습니다.']);
});

test('끄기·켜기: 자기 자신은 못 끔, 마지막 켜진 관리자는 못 끔(꺼진 관리자는 세지 않음), 경고(담당 학생·남은 근무·유일한 출결·근무표 담당)', () => {
  const act = (id, on, c, users) => plain(ctx.userActiveCheck_(id, on, users || USERS, c || { selfEmail: 'admin1@example.com' }));
  const admins2 = USERS.concat([U('a2', 'admin2@example.com', 'admin')]);
  assert.match(act('a1', false, { selfEmail: 'Admin1@example.com' }, admins2).errors[0], /^내 계정은 내가 끌 수 없습니다\. 다른 관리자 선생님께 부탁해 주세요\.$/);
  assert.match(act('a1', false, { selfEmail: 'teacher1@example.com' }).errors[0], /^관리자가 한 분뿐이라 끌 수 없습니다/);
  assert.strictEqual(act('a1', false, { selfEmail: 'admin2@example.com' }, admins2).ok, true, '다른 관리자가 켜져 있으면 끌 수 있다');
  const offAdmin2 = USERS.concat([U('a2', 'admin2@example.com', 'admin', { active: 'FALSE' })]);
  assert.strictEqual(act('a1', false, { selfEmail: 'teacher1@example.com' }, offAdmin2).ok, false, '꺼진 관리자는 세지 않는다');
  const t = act('t1', false, { selfEmail: 'admin1@example.com', counts: { assignedStudents: 3, dutyLeft: 2 } });
  assert.deepStrictEqual(t, { ok: true, patch: { active: 'FALSE' }, errors: [],
    warnings: ['담당 학생 3명이 이 선생님 이름으로 남아 있습니다. 담당 선생님을 바꿔 주세요. 바꾸기 전까지는 이 학생들의 상담 신청·피드백을 맡을 선생님이 없습니다.', '앞으로 남은 근무 2일이 이 선생님 이름으로 남아 있습니다. 근무표를 바꿔 주세요. 바꾸기 전까지는 그날 근무 칸에 이 선생님 이름이 그대로 나옵니다.'] });
  assert.deepStrictEqual(act('d1', false).warnings, ['출결 담당이 이 선생님 한 분뿐입니다. 끄면 사전 특이사항을 확인할 사람이 없습니다.', '근무표 담당이 이 선생님 한 분뿐입니다. 끄면 근무표를 짤 사람이 없습니다.']);
  assert.deepStrictEqual(act('x1', true), { ok: true, patch: { active: 'TRUE' }, errors: [], warnings: [] }, '켜기');
  assert.deepStrictEqual(act('t1', true), { ok: true, patch: {}, errors: [], warnings: [] }, '이미 켜짐 = 바꿀 것 없음');
  assert.match(act('p1', false).errors[0], /명단 올리기에서 바꿉니다/);
  assert.match(act('zz', false).errors[0], /계정을 찾을 수 없습니다/);
});

test('자기 관리자 역할 빼기: 다른 관리자가 있으면 경고만(저장 뒤 이 화면을 못 엶)', () => {
  const admins2 = USERS.concat([U('a2', 'admin2@example.com', 'admin')]);
  const r = ck({ id: 'a1', name: 'x', roles: 'hall_teacher' }, { selfEmail: 'admin1@example.com' }, admins2);
  assert.deepStrictEqual([r.ok, r.warnings], [true, ['내 관리자 역할을 빼면 저장한 뒤 이 화면을 다시 열 수 없습니다.']]);
});
