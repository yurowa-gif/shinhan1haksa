/** C54 설정 화면 서버(관리자만): 목록·미리 보기·저장. 키 26개, 기본값은 전부 검사를 통과, 락·감사·stale·권한. 가짜 데이터만. */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const OWNER = 'owner@example.com', TEACHER = 'test.teacher@example.com';

function newEnv() {
  const env = createGasEnv({ owner: OWNER, now: '2027-04-20T10:00:00' });
  env.scriptProps.TEST_TEACHER_EMAIL = TEACHER;
  env.asOwner((c) => c.setup());
  env.asOwner((c) => c.seedFakeData());
  return env;
}
const row = (env, key) => env.rows('settings', 'config').filter((r) => r.key === key)[0];

test('목록: 키 전부(DEFAULT_SETTINGS) 묶음 안에 있고 기본값 그대로면 isDefault', () => {
  const env = newEnv();
  const r = env.call(OWNER, 'getSettings');
  const items = [].concat(...r.groups.map((g) => g.items));
  assert.strictEqual(items.length, env.asOwner((c) => c.DEFAULT_SETTINGS.length));
  assert.deepStrictEqual(plain(items.map((i) => i.key)).sort(), plain(env.asOwner((c) => c.DEFAULT_SETTINGS.map((s) => s[0]))).sort());
  assert.ok(items.every((i) => i.isDefault && i.label && i.uses && i.value === i.defaultValue));
});

test('기본값은 모두 자기 검사를 통과한다(어긋나면 지금 동작과 달라진다)', () => {
  const env = newEnv();
  env.asOwner((c) => {
    c.DEFAULT_SETTINGS.forEach((s) => {
      const out = plain(c.setCheck_(s[0], s[1], { rows: [] }));
      assert.ok(out.ok, s[0] + ': ' + out.errors.join('/'));
      assert.strictEqual(out.value, s[1], s[0] + ' 정리된 값이 기본값과 같다');
    });
  });
});

test('미리 보기: 잘못된 값은 오류, 쓰지는 않는다', () => {
  const env = newEnv();
  const bad = [['study.weekday.start', '25:00'], ['study.weekday.end', '18:00'], ['timetable.submit_start_day', '40'], ['timetable.submit_end_day', 'abc'],
    ['exception.types', ''], ['exception.types', '병결,병결'], ['counsel.types', '학습,2OUT 학부모 면담'], ['exception.auto_out_types', '없는유형'],
    ['attendance.end_type_day_types', 'mon_thu,xx'], ['exception.type_short', '병결병'], ['print.title', 'ㅁ'.repeat(41)], ['nope.key', 'x']];
  bad.forEach(([k, v]) => { const p = env.call(OWNER, 'previewSetting', k, v); assert.strictEqual(p.ok, false, k + '=' + v); assert.ok(p.errors.length, k); });
  assert.strictEqual(row(env, 'study.weekday.start').value, '18:30');
});

test('저장: 값 바뀜·정리(쉼표 앞뒤 공백)·audit 전후 값·updated_by', () => {
  const env = newEnv();
  const before = env.auditActions ? plain(env.auditActions()).length : 0;
  const r = env.call(OWNER, 'saveSetting', 'event.kinds', ' 시험 , 행사,특강 ', { current: '시험,행사,특강,휴업,기타' });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(row(env, 'event.kinds').value, '시험,행사,특강');
  assert.strictEqual(row(env, 'event.kinds').updated_by, OWNER);
  assert.ok(/화면을 새로 불러올 때부터/.test(r.note));
  const logs = env.rows('audit_log').filter((a) => a.sheet === 'config/settings' && a.row_id === row(env, 'event.kinds').id && a.action === 'update');
  assert.strictEqual(logs.length, 1);
  assert.ok(/시험,행사,특강,휴업,기타/.test(logs[0].before) && /시험,행사,특강/.test(logs[0].after));
  assert.ok(plain(env.call(OWNER, 'getSettings').groups).some((g) => g.items.some((i) => i.key === 'event.kinds' && i.value === '시험,행사,특강' && !i.isDefault)));
});

test('저장: 같은 값이면 아무것도 안 한다, 화면이 본 값과 다르면 stale, 오류면 저장 안 함', () => {
  const env = newEnv();
  assert.strictEqual(env.call(OWNER, 'saveSetting', 'print.title', '신한학사 출석부', { current: '신한학사 출석부' }).nothingToDo, true);
  const s = env.call(OWNER, 'saveSetting', 'print.title', '새 제목', { current: '다른 값' });
  assert.strictEqual(s.stale, true); assert.strictEqual(row(env, 'print.title').value, '신한학사 출석부');
  assert.strictEqual(env.call(OWNER, 'saveSetting', 'print.title', '새 제목').stale, true, 'expect 없으면 stale');
  const e = env.call(OWNER, 'saveSetting', 'study.weekday.end', '18:00', { current: '23:50' });
  assert.strictEqual(e.ok, false); assert.strictEqual(row(env, 'study.weekday.end').value, '23:50');
});

test('쓰이고 있는 값을 목록에서 빼면 건수 경고(막지는 않는다) — 일정 종류·상담 유형', () => {
  const env = newEnv();
  env.asOwner((c) => { c.appendRecord_('events', { start_date: '2027-04-22', end_date: '2027-04-22', title: '가짜 시험', kind: '시험', memo: '', status: '유효', cancel_reason: '' }, OWNER); });
  const p = env.call(OWNER, 'previewSetting', 'event.kinds', '행사,특강,휴업,기타');
  assert.ok(p.ok && p.removed.indexOf('시험') >= 0);
  assert.ok(p.warnings.some((w) => /'시험'/.test(w) && /1건/.test(w)), JSON.stringify(p.warnings));
  assert.strictEqual(env.call(OWNER, 'saveSetting', 'event.kinds', '행사,특강,휴업,기타', { current: '시험,행사,특강,휴업,기타' }).ok, true, '경고는 저장을 막지 않는다');
  assert.strictEqual(env.rows('events').filter((r) => r.kind === '시험').length, 1, '기존 기록은 그대로');
  const p2 = env.call(OWNER, 'previewSetting', 'counsel.types', '학습,생활,진로,진학,건강,가정');
  assert.ok(p2.ok); assert.deepStrictEqual(plain(p2.removed), ['기타']);
});

test('행이 없어도(설정 시트에 키가 없어도) 저장하면 그 키 한 줄만 만든다 — 다른 키는 만들지 않는다', () => {
  const env = newEnv();
  const r = row(env, 'print.vacant_label');
  env.asOwner((c) => c.updateRecord_('settings', r.id, { key: 'zz.unused', value: 'x' }, OWNER, 'config'));
  const n = env.rows('settings', 'config').length;
  assert.strictEqual(env.call(OWNER, 'saveSetting', 'print.vacant_label', '비어 있음', { current: '공석' }).ok, true);
  assert.strictEqual(env.rows('settings', 'config').length, n + 1);
  assert.strictEqual(row(env, 'print.vacant_label').value, '비어 있음');
  assert.ok(!env.call(OWNER, 'saveSetting', 'zz.unused', 'y', { current: 'x' }).ok);
});

test('권한: 교사·학생·낯선 계정은 보기·미리 보기·저장 모두 거부, 값은 그대로', () => {
  const env = newEnv();
  ['getSettings', 'previewSetting', 'saveSetting'].forEach((fn) => {
    const perm = fn === 'saveSetting' ? 'settings.edit' : 'settings.view';
    env.expectDenied(TEACHER, perm, fn, 'print.title', '새 제목', { current: '신한학사 출석부' });
    env.expectDenied('stranger@example.com', perm, fn, 'print.title', '새 제목', { current: '신한학사 출석부' });
  });
  assert.strictEqual(row(env, 'print.title').value, '신한학사 출석부');
  assert.strictEqual(env.rows('audit_log').filter((a) => a.sheet === 'config/settings' && a.action === 'update').length, 0);
});
