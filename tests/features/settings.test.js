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

test('목록: 키 22개 전부 묶음 안에 있고(규칙 SettingRules가 정한 이름·순서), 기본값 그대로면 isDefault, 고치지 않는 값은 editable false', () => {
  const env = newEnv();
  const r = env.call(OWNER, 'getSettings');
  assert.deepStrictEqual(plain(r.groups.map((g) => g.group)), ['자습 시간', '급식', '특이사항', '출석부·인쇄', '시간표 제출', '고르는 목록']);
  const items = [].concat(...r.groups.map((g) => g.items));
  assert.strictEqual(items.length, 22);
  assert.deepStrictEqual(plain(items.map((i) => i.key)).sort(), plain(env.asOwner((c) => c.DEFAULT_SETTINGS.map((s) => s[0]))).sort());
  assert.ok(items.every((i) => i.isDefault && i.label && i.help && i.value === i.def));
  assert.deepStrictEqual(plain(items.filter((i) => !i.editable).map((i) => i.key)), ['attendance.legend']);
  assert.strictEqual(items.find((i) => i.key === 'study.weekday.end').pair, 'study.weekday.start');
});

test('기본값을 그대로 미리 보기하면 모두 통과하고 바뀌는 것은 없다(고치지 않는 값은 오류)', () => {
  const env = newEnv();
  const items = [].concat(...env.call(OWNER, 'getSettings').groups.map((g) => g.items));
  items.filter((i) => i.editable).forEach((i) => {
    const p = env.call(OWNER, 'previewSetting', i.key, i.def);
    assert.ok(p.ok && !p.changed && p.value === i.def, i.key + ' ' + JSON.stringify(p.errors));
  });
  const lg = env.call(OWNER, 'previewSetting', 'attendance.legend', 'x');
  assert.strictEqual(lg.ok, false); assert.ok(/고치지 않습니다/.test(lg.errors[0]));
});

test('미리 보기: 잘못된 값은 규칙 문장으로 오류, 쓰지는 않는다', () => {
  const env = newEnv();
  const bad = [['study.weekday.start', '25:00'], ['study.weekday.end', '18:00'], ['timetable.submit_start_day', '29'], ['timetable.submit_end_day', 'abc'],
    ['exception.types', ''], ['exception.types', '병결,병결'], ['exception.auto_out_types', '없는유형'], ['attendance.end_type_day_types', 'mon_thu,xx'],
    ['exception.type_short', '병결:병결병'], ['print.title', 'ㅁ'.repeat(21)], ['attendance.legend', 'x'], ['nope.key', 'x']];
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

test('쓰이고 있는 값을 목록에서 빼면 건수 경고(막지는 않는다) — 일정 종류·상담 유형·특이사항(이번 기간 기준 안내)', () => {
  const env = newEnv();
  env.asOwner((c) => { c.appendRecord_('events', { start_date: '2027-04-22', end_date: '2027-04-22', title: '가짜 시험', kind: '시험', memo: '', status: '유효', cancel_reason: '' }, OWNER); });
  const p = env.call(OWNER, 'previewSetting', 'event.kinds', '행사,특강,휴업,기타');
  assert.ok(p.ok && p.warnings.some((w) => /"시험"/.test(w) && /일정 1건/.test(w)), JSON.stringify(p));
  assert.strictEqual(env.call(OWNER, 'saveSetting', 'event.kinds', '행사,특강,휴업,기타', { current: '시험,행사,특강,휴업,기타' }).ok, true, '경고는 저장을 막지 않는다');
  assert.strictEqual(env.rows('events').filter((r) => r.kind === '시험').length, 1, '기존 기록은 그대로');
  const p2 = env.call(OWNER, 'previewSetting', 'counsel.types', '학습,생활,진로,진학,건강,가정');
  assert.ok(p2.ok);
  // 특이사항: 이번 기간 탭에서 센다 → 기준 안내가 따라온다
  const term = env.asOwner((c) => plain(c.getCurrentTerm_()));
  env.asOwner((c) => { c.ensureTermSheet_('exceptions', term.id); c.appendRecord_(c.termSheetName_('exceptions', term.id), { term_id: term.id, group_id: 'g', student_id: 's', date: '2027-04-20', blocks: 'ALL', type: '기타', reason: '', status: '확정', requested_by: OWNER, requested_at: '', confirmed_by: '', confirmed_at: '', cancel_reason: '' }, OWNER); });
  const types = env.asOwner((c) => c.DEFAULT_SETTINGS.filter((s) => s[0] === 'exception.types')[0][1]);
  const q = env.call(OWNER, 'previewSetting', 'exception.types', types.split(',').filter((x) => x !== '기타').join(','));
  assert.ok(q.ok && q.warnings.some((w) => /"기타"/.test(w) && /특이사항 1건/.test(w)), JSON.stringify(q));
  assert.ok(/이번 운영 기간/.test(q.usedBasis), q.usedBasis);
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

test('다른 설정이 쓰는 값은 뺄 수 없다(자동 1OUT 유형) — 막고 까닭을 말한다. 새로 더한 유형은 짧은 이름이 없다는 경고', () => {
  const env = newEnv();
  const types = env.asOwner((c) => c.DEFAULT_SETTINGS.filter((s) => s[0] === 'exception.types')[0][1]);
  const without = types.split(',').filter((x) => x !== '미인정지각').join(',');
  const p = env.call(OWNER, 'previewSetting', 'exception.types', without);
  assert.strictEqual(p.ok, false);
  assert.ok(p.errors.some((e) => /미인정지각/.test(e) && /자동 1OUT 유형/.test(e)), JSON.stringify(p.errors));
  assert.strictEqual(env.call(OWNER, 'saveSetting', 'exception.types', without, { current: types }).ok, false);
  assert.strictEqual(row(env, 'exception.types').value, types);
  const q = env.call(OWNER, 'previewSetting', 'exception.types', types + ',대회 참가');
  assert.ok(q.ok && q.warnings.some((w) => /대회 참가/.test(w) && /짧은 이름/.test(w)), JSON.stringify(q));
});

test('목록 응답: 고르기 종류에는 choices, 뺄 수 없는 유형은 locked(까닭), 마지막으로 바꾼 사람 이름(users에서)', () => {
  const env = newEnv();
  const items = () => [].concat(...env.call(OWNER, 'getSettings').groups.map((g) => g.items));
  const auto = items().find((i) => i.key === 'exception.auto_out_types');
  assert.strictEqual(auto.kind, 'subset'); assert.ok(auto.choices.some((c) => c.value === '미인정지각'));
  assert.deepStrictEqual(plain(items().find((i) => i.key === 'attendance.end_type_day_types').choices.map((c) => c.label)), ['월~목', '금', '토', '일', '휴일']);
  const locked = items().find((i) => i.key === 'exception.types').locked;
  assert.ok(locked['병결'] && locked['학사 내 프로그램(파워클래스·면접특강 등)'] && !locked['기타'], JSON.stringify(locked));
  assert.ok(/자동 1OUT/.test(locked['미인정지각']) === false, '기능이 쓰는 이름이면 그 까닭이 먼저');
  assert.strictEqual(env.call(OWNER, 'saveSetting', 'print.title', '새 제목', { current: '신한학사 출석부' }).ok, true);
  const t = items().find((i) => i.key === 'print.title');
  assert.ok(!('updatedBy' in t), '이메일은 내보내지 않는다'); assert.ok(t.updatedAt && typeof t.updatedByName === 'string'); assert.strictEqual(t.isDefault, false);
});
