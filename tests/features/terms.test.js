/** C1 운영 기간: 입력 검사(순수 함수)와 화면 라우팅 판정·권한표 */
const assert = require('assert');
const { test, loadGs, plain } = require('../helpers/harness');

const ctx = loadGs(['src/rules/DateRules.gs', 'src/Schema.gs', 'src/Auth.gs', 'src/Code.gs', 'src/features/Terms.gs']);

const good = { name: '2027 1학기', type: '학기', start_date: '2027-03-02', end_date: '2027-07-17', memo: '' };
const v = (input, terms) => plain(ctx.termValidate_(input, terms || []));
const fields = (r) => r.errors.map((e) => e.field);

test('올바른 입력은 통과하고 값을 다듬어 돌려준다', () => {
  const r = v(Object.assign({}, good, { name: '  2027 1학기  ' }));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.record.name, '2027 1학기');
});

test('시작일이 종료일보다 늦으면 거부한다', () => {
  const r = v(Object.assign({}, good, { start_date: '2027-07-18', end_date: '2027-07-17' }));
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(fields(r), ['end_date']);
  assert.ok(r.errors[0].message.includes('시작일 이후'), '무엇을 하면 되는지 알려 준다');
});

test('시작일과 종료일이 같은 하루짜리 기간은 허용한다', () => {
  assert.strictEqual(v(Object.assign({}, good, { start_date: '2027-03-02', end_date: '2027-03-02' })).ok, true);
});

test('이름 비어 있음·유형 오류·날짜 형식 오류(없는 날 포함)를 모두 잡는다(나쁜 입력)', () => {
  assert.deepStrictEqual(fields(v({})), ['name', 'type', 'start_date', 'end_date']);
  assert.deepStrictEqual(fields(v(Object.assign({}, good, { type: '여름' }))), ['type']);
  assert.deepStrictEqual(fields(v(Object.assign({}, good, { start_date: '2027-02-30' }))), ['start_date']);
  assert.deepStrictEqual(fields(v(Object.assign({}, good, { end_date: '2027/07/17' }))), ['end_date']);
  assert.deepStrictEqual(fields(v(Object.assign({}, good, { name: 'ㄱ'.repeat(41) }))), ['name']);
  assert.strictEqual(ctx.termYmdOk_('2028-02-29'), true);
  assert.strictEqual(ctx.termYmdOk_('2027-02-29'), false);
});

test('같은 이름은 거부하되 자기 자신을 고칠 때는 허용한다', () => {
  const others = [{ id: 'a', name: '2027 1학기', start_date: '2027-03-02', end_date: '2027-07-17' }];
  assert.deepStrictEqual(fields(v(good, others)), ['name']);
  assert.strictEqual(v(Object.assign({ id: 'a' }, good), others).ok, true);
});

test('날짜가 겹치면 막지 않고 경고한다(가정)', () => {
  const others = [{ id: 'a', name: '2026 2학기', start_date: '2026-08-17', end_date: '2027-03-05' }];
  const r = v(good, others);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.warnings.length, 1);
  assert.ok(r.warnings[0].includes('2026 2학기'));
  const none = v(good, [{ id: 'b', name: '겨울방학', start_date: '2026-12-21', end_date: '2027-03-01' }]);
  assert.deepStrictEqual(none.warnings, [], '하루 차이로 붙어 있으면 겹침이 아니다');
});

test('termSort_: 시작일 순', () => {
  const s = plain(ctx.termSort_([{ name: 'b', start_date: '2027-03-02' }, { name: 'a', start_date: '2026-08-17' }]));
  assert.deepStrictEqual(s.map((x) => x.name), ['a', 'b']);
});

/* ───── 권한표·라우팅 ───── */

const rolesOf = (code) => ctx.permissions_()[code].roles;

test('운영 기간 수정은 관리자만, 보기는 교사 역할만(학생·학부모 제외)', () => {
  assert.deepStrictEqual(plain(rolesOf('term.edit')), ['admin']);
  const view = plain(rolesOf('term.view'));
  assert.ok(view.includes('admin') && view.includes('hall_teacher') && view.includes('attendance'));
  assert.ok(!view.includes('student') && !view.includes('parent'));
});

test('화면 라우팅: 허용 역할만 열고 모르는 화면·학생·학부모는 거부한다', () => {
  const r = (page, roles) => plain(ctx.screenResolve_(page, roles));
  assert.strictEqual(r('terms', ['admin']).ok, true);
  assert.strictEqual(r('terms', ['hall_teacher']).ok, true);
  assert.strictEqual(r('terms', ['student']).ok, false);
  assert.strictEqual(r('terms', ['parent', 'student']).ok, false);
  assert.strictEqual(r('nope', ['admin']).ok, false);
  assert.strictEqual(r('constructor', ['admin']).ok, false, '객체 기본 속성 이름으로 우회 불가');
  assert.strictEqual(r('__proto__', ['admin']).ok, false);
  assert.strictEqual(r(undefined, ['admin']).ok, false);
});

test('SCREENS의 모든 화면 파일이 실제로 있고 permissions_ 키가 정의되어 있다', () => {
  const fs = require('fs');
  const path = require('path');
  for (const [page, s] of Object.entries(plain(ctx.SCREENS))) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'src', s.file + '.html')), page + ': ' + s.file);
    assert.ok(ctx.permissions_()[s.view], page + ': ' + s.view);
  }
});

/* ───── 서버 함수 권한(가짜 서비스) ───── */

function makeServer(email, roles) {
  const denied = [];
  const users = [{ id: 'u1', email, active: 'TRUE', roles: roles.join(','), name: '가짜교사', homeroom_class: '' }];
  const c = loadGs(['src/rules/DateRules.gs', 'src/Schema.gs', 'src/Auth.gs', 'src/features/Terms.gs'], {
    Session: { getActiveUser: () => ({ getEmail: () => email }) },
    readAll_: (sheet) => (sheet === 'users' ? users : []),
    findById_: () => null,
    today_: () => '2027-03-03',
    logDenied_: (who, action, why) => denied.push({ who, action, why }),
    withLock_: (fn) => fn(),
    invalidate_: () => {},
    appendRecord_: () => { throw new Error('저장되면 안 됩니다'); },
    updateRecord_: () => { throw new Error('저장되면 안 됩니다'); }
  });
  return { c, denied };
}

test('saveTerm: 관리자가 아니면 "권한이 없습니다."로 거부하고 denied:term.edit 기록을 남긴다', () => {
  for (const roles of [['hall_teacher'], ['attendance'], ['homeroom'], ['student'], ['parent']]) {
    const s = makeServer('t@example.com', roles);
    assert.throws(() => s.c.saveTerm(good), /권한이 없습니다/, roles.join());
    assert.strictEqual(s.denied.length, 1);
    assert.strictEqual(s.denied[0].action, 'term.edit');
  }
});

test('listTerms: 학생·학부모는 거부, 교사 역할은 통과', () => {
  assert.throws(() => makeServer('s@example.com', ['student']).c.listTerms(), /권한이 없습니다/);
  assert.throws(() => makeServer('p@example.com', ['parent']).c.listTerms(), /권한이 없습니다/);
  const r = plain(makeServer('t@example.com', ['hall_teacher']).c.listTerms());
  assert.deepStrictEqual(r.terms, []);
});

test('saveTerm: 0100~0999년 날짜(오타 0227-03-02)는 규칙 함수와 같게 거부하고 저장하지 않는다', () => {
  const s = makeServer('a@example.com', ['admin']);
  const r = plain(s.c.saveTerm(Object.assign({}, good, { start_date: '0227-03-02' })));
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.errors.map((e) => e.field), ['start_date']);
});

// ───── 진로 프로필 제출 마감일(career_due, 결정 98·101) ─────
const { createGasEnv } = require('../helpers/gas-fakes');
const OWNER = 'owner@example.com', T1 = 'test.teacher@example.com';
function dueEnv() {
  const env = createGasEnv({ owner: OWNER, now: '2027-03-20T10:00:00' });
  env.asOwner((c) => c.setup());
  env.asOwner((c) => c.seedFakeData());
  return env;
}
const first = (env) => plain(env.call(OWNER, 'listTerms')).terms[0];
const asInput = (t, extra) => Object.assign({ id: t.id, token: t.token, name: t.name, type: t.type, start_date: t.start_date, end_date: t.end_date, memo: t.memo }, extra);

test('career_due: 기간 안의 날짜는 저장되고 목록에 나온다, 빈칸은 마감 없음으로 지운다, audit_log에 전후 값이 남는다', () => {
  const env = dueEnv(), t = first(env), due = t.start_date.slice(0, 8) + '28';
  assert.strictEqual(t.career_due, '' , '처음엔 마감 없음');
  const r = plain(env.call(OWNER, 'saveTerm', asInput(t, { career_due: due })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(env.rows('terms').find((x) => x.id === t.id).career_due, due);
  assert.strictEqual(first(env).career_due, due);
  const au = env.rows('audit_log').filter((a) => a.sheet === 'terms' && a.action === 'update').pop();
  assert.ok(au && /career_due/.test(au.after) && au.after.indexOf(due) >= 0, '바꾼 값이 audit_log에 남는다');
  const t2 = first(env);
  assert.strictEqual(plain(env.call(OWNER, 'saveTerm', asInput(t2, { career_due: '' }))).ok, true);
  assert.strictEqual(env.rows('terms').find((x) => x.id === t.id).career_due, '', '빈칸 = 마감 없음');
});

test('career_due: 기간 밖·날짜가 아님은 쉬운 말로 거부하고 저장하지 않는다 · 화면이 값을 안 보내면 기존 값 그대로', () => {
  const env = dueEnv(), t = first(env), due = t.start_date.slice(0, 8) + '28';
  env.call(OWNER, 'saveTerm', asInput(t, { career_due: due }));
  const t2 = first(env), before = JSON.stringify(env.rows('terms'));
  const out = plain(env.call(OWNER, 'saveTerm', asInput(t2, { career_due: '2099-01-01' })));
  assert.strictEqual(out.ok, false); assert.deepStrictEqual(out.errors.map((e) => e.field), ['career_due']);
  assert.ok(/운영 기간.*안의 날짜여야 합니다/.test(out.errors[0].message) && /비워 두세요/.test(out.errors[0].message));
  const bad = plain(env.call(OWNER, 'saveTerm', asInput(t2, { career_due: '2027-02-30' })));
  assert.strictEqual(bad.ok, false); assert.ok(/날짜로 골라 주세요/.test(bad.errors[0].message));
  assert.strictEqual(JSON.stringify(env.rows('terms')), before, '거부하면 아무것도 쓰지 않는다');
  // career_due를 안 보내는 호출(다른 화면·옛 화면)은 마감일을 지우지 않는다
  assert.strictEqual(plain(env.call(OWNER, 'saveTerm', asInput(first(env), { memo: '메모만' }))).ok, true);
  assert.strictEqual(env.rows('terms').find((x) => x.id === t.id).career_due, due);
});

test('career_due: 관리자만 바꾼다(교사는 거부, 쓰기 0건) — 마감일은 학사 교사 홈의 미제출 숫자에 쓰인다', () => {
  const env = dueEnv(), t = first(env), due = t.start_date.slice(0, 8) + '28';
  env.expectDenied(T1, 'term.edit', 'saveTerm', asInput(t, { career_due: due }));
  assert.strictEqual(env.rows('terms').find((x) => x.id === t.id).career_due, '');
});
