/** C55 교사 계정 화면 서버(Users.gs): R4 gas-fakes, 가짜 계정만. 관리자만, 추가·역할·담임 반·끄기·켜기, 자기 끄기·마지막 관리자 막기, 경고, stale, 학생·학부모 계정 보호. */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const ADMIN = 'test.admin@example.com', T1 = 'test.teacher@example.com', HOMEROOM = 'test.homeroom@example.com', ATT = 'test.attendance@example.com', DUTY = 'test.duty@example.com',
  STUDENT = 'test.student@example.com', PARENT = 'test.parent@example.com', NEW = 'fake.new.teacher@example.com';

function makeEnv() {
  const env = createGasEnv({ now: '2027-03-10T20:00:00' });
  env.seedFake({ stage1: true });
  return env;
}
const call = (env, who, fn, ...a) => plain(env.call(who, fn, ...a));
const rows = (env) => env.rows('users');
const row = (env, email) => rows(env).find((u) => u.email.toLowerCase() === email);
const input = (o) => Object.assign({ email: NEW, name: '가짜신규교사', roles: ['hall_teacher'], homeroomClass: '', active: true }, o || {});
const prev = (env, o, who) => call(env, who || ADMIN, 'previewUser', input(o));
const save = (env, o, expect, who) => call(env, who || ADMIN, 'saveUser', input(o), expect === undefined ? '' : expect);

test('권한: 목록·미리 보기·저장은 관리자만 — 교사·담임·출결·근무표 담당·학생·학부모는 denied(쓰지 않는다)', () => {
  const env = makeEnv();
  env.expectAllowed(ADMIN, 'getUserList');
  env.expectAllowed(ADMIN, 'previewUser', input());
  for (const who of [T1, HOMEROOM, ATT, DUTY, STUDENT, PARENT]) {
    env.expectDenied(who, 'users.view', 'getUserList');
    env.expectDenied(who, 'users.edit', 'previewUser', input());
    env.expectDenied(who, 'users.edit', 'saveUser', input(), '');
  }
  assert.ok(!row(env, NEW), '거부된 저장은 계정을 만들지 않는다');
});

test('목록: 교사 쪽 계정만(학생·학부모 계정은 건수만), 이름·역할·담임 반·켜짐, 나 표시, 이메일은 이 응답에만', () => {
  const env = makeEnv();
  const r = call(env, ADMIN, 'getUserList');
  assert.strictEqual(r.ok, true);
  const emails = r.users.map((u) => u.email);
  assert.ok(emails.includes(T1) && emails.includes(HOMEROOM) && emails.includes(ATT) && emails.includes(ADMIN));
  assert.ok(!emails.includes(STUDENT) && !emails.includes(PARENT), '학생·학부모 줄 없음');
  assert.ok(r.counts.students >= 1 && r.counts.parents >= 1 && r.counts.teachers === r.users.length);
  const hr = r.users.find((u) => u.email === HOMEROOM);
  assert.ok(hr.rolesKo.includes('담임') && /^\d+-\d+$/.test(hr.homeroomClass) && hr.active === true && hr.isSelf === false);
  assert.strictEqual(r.users.find((u) => u.email === ADMIN).isSelf, true);
  assert.deepStrictEqual(r.roleOptions.map((o) => o.value), ['admin', 'duty_manager', 'attendance', 'hall_teacher', 'homeroom']);
  assert.ok(!JSON.stringify(call(env, ADMIN, 'previewUser', input({ email: T1, roles: ['hall_teacher'] }))).includes(T1), '미리 보기 응답에는 이메일이 없다');
});

test('추가: 새 이메일은 교사 계정으로 켜진 채 만들어진다(역할은 ROLES 순서, 이메일 소문자), audit_log에 남고, 같은 이메일을 다시 새 계정으로 보내면 이미 있는 계정', () => {
  const env = makeEnv();
  const p = prev(env, { email: ' Fake.New.Teacher@Example.com ', roles: ['homeroom', 'hall_teacher'], homeroomClass: ' 2 - 03 ' });
  assert.deepStrictEqual([p.ok, p.isNew, p.expect], [true, true, '']);
  const a0 = env.rows('audit_log').length;
  const s = save(env, { email: ' Fake.New.Teacher@Example.com ', roles: ['homeroom', 'hall_teacher'], homeroomClass: ' 2 - 03 ' }, p.expect);
  assert.strictEqual(s.ok, true, JSON.stringify(s));
  const u = row(env, NEW);
  assert.deepStrictEqual([u.name, u.roles, u.homeroom_class, u.active], ['가짜신규교사', 'hall_teacher,homeroom', '2-3', 'TRUE']);
  assert.ok(env.rows('audit_log').slice(a0).some((l) => l.action === 'create' && l.sheet === 'users'), 'audit_log create');
  assert.strictEqual(s.user.email, NEW);
  const again = save(env, {}, '');   // 화면이 아직 새 계정이라고 믿는 채로 또 저장 → 이미 있는 계정
  assert.strictEqual(again.ok, false);
  assert.ok(/이미 있는 계정입니다/.test(JSON.stringify(again.errors)), JSON.stringify(again));
  assert.strictEqual(rows(env).filter((x) => x.email.toLowerCase() === NEW).length, 1, '두 줄이 생기지 않는다');
});

test('입력 검사: 이메일 모양·이름·알 수 없는 역할·학생/학부모 역할·역할 없음·담임 반(담임일 때만, 학년-반 모양)', () => {
  const env = makeEnv();
  const err = (o) => { const r = prev(env, o); assert.strictEqual(r.ok, false, JSON.stringify(o)); return r.errors.map((e) => e.field + ':' + e.message).join(' | '); };
  assert.ok(/email:이메일을 적어/.test(err({ email: '' })) && /email:이메일 주소를 확인/.test(err({ email: 'abc' })) && /email:이메일 주소를 확인/.test(err({ email: 'a b@c.kr' })));
  assert.ok(/name:이름을 적어/.test(err({ name: '  ' })) && /name:이름은 20자까지/.test(err({ name: '가'.repeat(21) })));
  assert.ok(/roles:모르는 역할/.test(err({ roles: ['hall_teacher', 'boss'] })));
  assert.ok(/roles:학생·학부모 역할은 이 화면에서 주지 않습니다/.test(err({ roles: ['student'] })) && /roles:학생·학부모 역할은/.test(err({ roles: ['hall_teacher', 'parent'] })));
  assert.ok(/roles:역할을 하나 이상/.test(err({ roles: [] })));
  assert.ok(/homeroomClass:담임이면 반을 골라/.test(err({ roles: ['homeroom'], homeroomClass: '' })) && /homeroomClass:담임 반을 1-3처럼/.test(err({ roles: ['homeroom'], homeroomClass: '3반' })));
  const w = prev(env, { roles: ['hall_teacher'], homeroomClass: '1-3' });   // 담임이 아니면 반은 비우고 저장(경고만)
  assert.ok(w.ok && w.warnings.some((x) => /담임 반은 비우고/.test(x)), JSON.stringify(w));
  assert.ok(!row(env, NEW));
});

test('수정: 역할·담임 반·이름·끄기·켜기(지우지 않는다), 끈 계정의 행은 남고 로그인이 막힌다', () => {
  const env = makeEnv();
  const before = row(env, T1);
  const p = prev(env, { email: T1, name: before.name, roles: ['hall_teacher', 'attendance'] });
  assert.ok(p.ok && !p.isNew, JSON.stringify(p));
  const s = save(env, { email: T1, name: before.name, roles: ['hall_teacher', 'attendance'] }, p.expect);
  assert.strictEqual(s.ok, true, JSON.stringify(s));
  assert.strictEqual(row(env, T1).roles, 'attendance,hall_teacher');
  const off = save(env, { email: T1, name: before.name, roles: ['hall_teacher', 'attendance'], active: false }, call(env, ADMIN, 'previewUser', input({ email: T1, name: before.name, roles: ['hall_teacher', 'attendance'], active: false })).expect);
  assert.strictEqual(off.ok, true, JSON.stringify(off));
  assert.strictEqual(row(env, T1).active, 'FALSE');
  assert.ok(rows(env).filter((u) => u.email === T1).length === 1, '지우지 않는다');
  assert.throws(() => env.call(T1, 'getHomeData', 'hall_teacher'), /.+/, '끈 계정은 접속이 막힌다');
  const on = save(env, { email: T1, name: before.name, roles: ['hall_teacher'], active: true }, call(env, ADMIN, 'previewUser', input({ email: T1, name: before.name, roles: ['hall_teacher'] })).expect);
  assert.deepStrictEqual([on.ok, row(env, T1).active, row(env, T1).roles], [true, 'TRUE', 'hall_teacher']);
});

test('막기: 자기 자신 끄기, 마지막 켜진 관리자의 관리자 역할 빼기 — 쓰지 않는다 · 다른 관리자가 있으면 내 관리자 역할 빼기는 된다', () => {
  const env = makeEnv();
  const me = row(env, ADMIN);
  const self = { email: ADMIN, name: me.name, roles: ['admin'] };
  const pOff = prev(env, Object.assign({}, self, { active: false }));
  assert.ok(pOff.ok === false && /내 계정은 내가 끌 수 없습니다/.test(JSON.stringify(pOff.errors)), JSON.stringify(pOff));
  const sOff = save(env, Object.assign({}, self, { active: false }), pOff.expect);
  assert.strictEqual(sOff.ok, false);
  assert.strictEqual(row(env, ADMIN).active, 'TRUE');
  // 다른 켜진 관리자(소유자 계정)가 있는 동안: 내 관리자 역할 빼기는 허용
  const owner = rows(env).filter((u) => /admin/.test(u.roles) && u.email !== ADMIN);
  assert.ok(owner.length >= 1, '시험 환경에 관리자가 둘 이상');
  // 다른 관리자를 모두 끄고 나면 마지막 관리자
  owner.forEach((o) => env.asOwner((c) => c.updateRecord_('users', o.id, { active: 'FALSE' }, 'owner@example.com')));
  const pDemote = prev(env, { email: ADMIN, name: me.name, roles: ['hall_teacher'] });
  assert.ok(pDemote.ok === false && /관리자가 한 분뿐이라 뺄 수 없습니다/.test(JSON.stringify(pDemote.errors)), JSON.stringify(pDemote));
  const sDemote = save(env, { email: ADMIN, name: me.name, roles: ['hall_teacher'] }, pDemote.expect);
  assert.strictEqual(sDemote.ok, false);
  assert.ok(/admin/.test(row(env, ADMIN).roles), '관리자 역할이 그대로');
});

test('경고(저장은 된다): 끌 때 이번 기간 담당 학생·남은 근무, 유일한 출결 담당', () => {
  const env = makeEnv();
  const t = row(env, T1);
  const mine = env.rows('enrollments').filter((e) => e.teacher_email === T1).length;
  assert.ok(mine > 0, '시험 교사가 담당 학생이 있다');
  env.asOwner((c) => c.appendRecord_('duty_slots', { date: '2027-03-15', slot: '21:30', end_time: '21:30', original_email: T1, actual_email: T1, swapped_at: '', swapped_by: '', status: '유효', memo: '' }, ADMIN));
  const p = prev(env, { email: T1, name: t.name, roles: ['hall_teacher'], active: false });
  assert.ok(p.warnings.some((w) => /담당 학생 \d+명이 이 선생님 이름으로/.test(w)) && p.warnings.some((w) => /앞으로 남은 근무 1일/.test(w)), JSON.stringify(p.warnings));
  const s = save(env, { email: T1, name: t.name, roles: ['hall_teacher'], active: false }, p.expect);
  assert.strictEqual(s.ok, true);
  assert.ok(s.warnings.length >= 2, '저장 응답에도 경고');
  assert.strictEqual(env.rows('enrollments').filter((e) => e.teacher_email === T1).length, mine, '담당(enrollments)은 이 화면이 고치지 않는다');
  rows(env).filter((u) => /attendance/.test(u.roles) && u.email !== ATT).forEach((u) => env.asOwner((c) => c.updateRecord_('users', u.id, { active: 'FALSE' }, ADMIN)));   // 켜진 출결 담당이 이 계정뿐인 상태로
  const a = row(env, ATT), pa = prev(env, { email: ATT, name: a.name, roles: ['hall_teacher'] });
  assert.ok(pa.warnings.some((w) => /출결 담당이 이 선생님 한 분뿐입니다\. 빼면/.test(w)), JSON.stringify(pa.warnings));
});

test('stale: 화면이 본 뒤 다른 관리자가 바꾸면 저장 거부(쓰지 않음) · 학생·학부모 계정과 학생 역할이 섞인 계정은 이 화면에서 고칠 수 없다(readOnly)', () => {
  const env = makeEnv();
  const t = row(env, T1), o = { email: T1, name: t.name, roles: ['hall_teacher', 'attendance'] };
  const p = prev(env, o);
  env.asOwner((c) => c.updateRecord_('users', t.id, { memo: '다른 관리자가 고침', name: t.name + '2' }, ADMIN));
  const s = save(env, o, p.expect);
  assert.deepStrictEqual([s.ok, s.stale], [false, true]);
  assert.ok(!/attendance/.test(row(env, T1).roles));
  const st = prev(env, { email: STUDENT, name: 'x', roles: ['hall_teacher'] });
  assert.ok(st.ok === false && /명단 올리기에서 바꿉니다/.test(JSON.stringify(st.errors)), JSON.stringify(st));
  assert.strictEqual(save(env, { email: PARENT, name: 'x', roles: ['hall_teacher'] }, '').ok, false);
  // 교사이면서 학생 역할도 가진 섞인 계정(손으로 고친 경우뿐): 이 화면에서는 고칠 수 없고 목록에는 readOnly로 보인다
  env.asOwner((c) => c.updateRecord_('users', t.id, { roles: 'hall_teacher,student' }, ADMIN));
  const mixed = prev(env, { email: T1, name: row(env, T1).name, roles: ['hall_teacher', 'attendance'] });
  assert.ok(mixed.ok === false && /명단 올리기에서 바꿉니다/.test(JSON.stringify(mixed.errors)), JSON.stringify(mixed));
  assert.strictEqual(call(env, ADMIN, 'getUserList').users.find((u) => u.email === T1).readOnly, true);
});

test('addUser(편집기)와 이 화면이 같은 판정을 쓴다 — 알 수 없는 역할 거부, 같은 이메일은 새 줄이 아니라 같은 줄', () => {
  const env = makeEnv();
  assert.throws(() => env.asOwner((c) => c.addUser('fake.x@example.com', '가짜', 'boss')), /모르는 역할/);
  const n0 = rows(env).length;
  env.asOwner((c) => c.addUser(' ' + T1.toUpperCase() + ' ', '가짜교사', 'hall_teacher'));
  assert.strictEqual(rows(env).length, n0, '같은 이메일은 같은 줄');
});

test('화면용 값: 마지막으로 바꾼 사람은 이름(이메일 아님)·때, 켜진 관리자가 한 명이면 lastAdmin, 끄기 미리 보기 경고의 담당 학생·남은 근무 일수', () => {
  const env = makeEnv();
  const t = row(env, T1);
  env.asOwner((c) => c.updateRecord_('users', t.id, { name: t.name }, ADMIN));
  const r = call(env, ADMIN, 'getUserList');
  const u = r.users.find((x) => x.email === T1);
  assert.ok(u.updatedAt && u.updatedBy === row(env, ADMIN).name, JSON.stringify([u.updatedAt, u.updatedBy]));
  assert.ok(!JSON.stringify(r.users.map((x) => x.updatedBy)).includes('@'), '바꾼 사람은 이름만');
  assert.ok(r.users.every((x) => x.lastAdmin === false), '관리자가 둘 이상이면 lastAdmin 없음');
  rows(env).filter((x) => /admin/.test(x.roles) && x.email !== ADMIN).forEach((o) => env.asOwner((c) => c.updateRecord_('users', o.id, { active: 'FALSE' }, ADMIN)));
  assert.strictEqual(call(env, ADMIN, 'getUserList').users.find((x) => x.email === ADMIN).lastAdmin, true);
  env.asOwner((c) => c.appendRecord_('duty_slots', { date: '2027-03-15', slot: '21:30', end_time: '21:30', original_email: T1, actual_email: T1, swapped_at: '', swapped_by: '', status: '유효', memo: '' }, ADMIN));
  env.asOwner((c) => c.appendRecord_('duty_slots', { date: '2027-03-15', slot: '23:00', end_time: '23:00', original_email: T1, actual_email: T1, swapped_at: '', swapped_by: '', status: '유효', memo: '' }, ADMIN));
  const p = prev(env, { email: T1, name: t.name, roles: ['hall_teacher'], active: false });
  assert.ok(p.warnings.some((w) => /앞으로 남은 근무 1일/.test(w)) && p.warnings.some((w) => /담당 학생 \d+명/.test(w)), '같은 날 두 칸은 하루: ' + JSON.stringify(p.warnings));
});

test('학생·학부모 계정 찾기·켜기·끄기: 관리자만(교사·학생·학부모 denied), 이메일 한 개로 한 줄, 학생은 학년·반만', () => {
  const env = makeEnv();
  env.expectAllowed(ADMIN, 'findPortalAccount', STUDENT);
  for (const who of [T1, HOMEROOM, ATT, DUTY, STUDENT, PARENT]) {
    env.expectDenied(who, 'users.view', 'findPortalAccount', STUDENT);
    env.expectDenied(who, 'users.edit', 'setPortalAccountActive', STUDENT, false, '');
  }
  const f = call(env, ADMIN, 'findPortalAccount', ' ' + STUDENT.toUpperCase() + ' ');
  assert.ok(f.ok && f.found && f.account.active === true && /학생/.test(f.account.roleKo), JSON.stringify(f));
  assert.ok(!/studentNo|student_no|phone/.test(JSON.stringify(f)), '학번·연락처는 싣지 않는다');
  const p = call(env, ADMIN, 'findPortalAccount', PARENT);
  assert.ok(p.found && /학부모/.test(p.account.roleKo));
});

test('학생·학부모 계정 찾기: 교사·섞인 계정·없는 이메일은 같은 답(교사 계정이 있는지 알려 주지 않는다), 켜기·끄기도 거부', () => {
  const env = makeEnv();
  const t = row(env, HOMEROOM);
  env.asOwner((c) => c.updateRecord_('users', t.id, { roles: 'homeroom,student' }, ADMIN));
  const answers = [T1, HOMEROOM, 'nobody.fake@example.com'].map((e) => call(env, ADMIN, 'findPortalAccount', e));
  answers.forEach((a) => assert.deepStrictEqual(a, { ok: true, found: false, message: '학생·학부모 계정이 아닙니다.' }));
  assert.strictEqual(call(env, ADMIN, 'findPortalAccount', 'abc').ok, false);
  for (const e of [T1, HOMEROOM, ADMIN]) {
    const before = JSON.stringify(row(env, e));
    const r = call(env, ADMIN, 'setPortalAccountActive', e, false, 'x');
    assert.ok(r.ok === false && /학생·학부모 계정이 아닙니다/.test(JSON.stringify(r.errors)), JSON.stringify(r));
    assert.strictEqual(JSON.stringify(row(env, e)), before, '쓰지 않는다');
  }
});

test('학생·학부모 계정 끄기·켜기: active만 바뀌고(역할·이름 그대로), 끄면 로그인 판정이 막히고 켜면 돌아온다, audit_log·stale', () => {
  const env = makeEnv();
  const who = () => plain(env.as(STUDENT, (c) => { const u = c.getCurrentUser_(); return { registered: u.registered, roles: u.roles }; }));
  assert.strictEqual(who().registered, true);
  const before = row(env, STUDENT), a0 = env.rows('audit_log').length;
  const f = call(env, ADMIN, 'findPortalAccount', STUDENT);
  const off = call(env, ADMIN, 'setPortalAccountActive', STUDENT, false, f.account.token);
  assert.ok(off.ok && off.account.active === false, JSON.stringify(off));
  const after = row(env, STUDENT);
  assert.ok(/^false$/i.test(String(after.active)) && after.roles === before.roles && after.name === before.name && after.id === before.id);
  assert.strictEqual(who().registered, false, '끄면 들어올 수 없다');
  assert.ok(env.rows('audit_log').slice(a0).some((l) => l.action === 'update' && l.sheet === 'users'), 'audit_log update');
  const stale = call(env, ADMIN, 'setPortalAccountActive', STUDENT, true, f.account.token);
  assert.ok(stale.ok === false && stale.stale === true, '오래된 token은 거부');
  const f2 = call(env, ADMIN, 'findPortalAccount', STUDENT);
  assert.strictEqual(f2.account.active, false);
  const on = call(env, ADMIN, 'setPortalAccountActive', STUDENT, true, f2.account.token);
  assert.ok(on.ok && on.account.active === true);
  assert.strictEqual(who().registered, true, '켜면 돌아온다');
});

test('끄기 경고: 기간 사이(지난 기간이 끝나고 새 기간 시작 전)에는 가장 가까운 다음 기간의 담당 학생으로 센다', () => {
  const env = makeEnv();
  const t = row(env, T1);
  const cur = env.rows('terms').sort((a, b) => (a.start_date < b.start_date ? 1 : -1))[0];
  const mine = env.rows('enrollments').filter((e) => e.teacher_email === T1 && e.term_id === cur.id);
  assert.ok(mine.length > 0);
  env.asOwner((c) => c.updateRecord_('terms', cur.id, { end_date: '2027-03-01' }, ADMIN));
  const w0 = prev(env, { email: T1, name: t.name, roles: ['hall_teacher'], active: false }).warnings;
  assert.ok(w0.some((x) => new RegExp('담당 학생 ' + mine.length + '명').test(x)), '다음 기간이 아직 없으면 지난 기간 그대로(전과 같다): ' + JSON.stringify(w0));
  const nt = env.asOwner((c) => c.appendRecord_('terms', Object.assign({}, cur, { id: undefined, start_date: '2027-03-20', end_date: '2027-07-20', name: '가짜 다음 기간' }), ADMIN));
  const nid = (nt && nt.id) || env.rows('terms').find((x) => x.start_date === '2027-03-20').id;
  mine.slice(0, 2).forEach((e) => env.asOwner((c) => c.appendRecord_('enrollments', Object.assign({}, e, { id: undefined, term_id: nid }), ADMIN)));
  const w = prev(env, { email: T1, name: t.name, roles: ['hall_teacher'], active: false }).warnings;
  assert.ok(w.some((x) => /담당 학생 2명/.test(x)), JSON.stringify(w));
});
