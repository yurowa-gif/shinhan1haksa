/**
 * T13 권한 행렬 2부 — C54 설정 화면(src/features/Settings.gs: getSettings·previewSetting·saveSetting, 규칙 SettingRules.gs). 가짜 데이터만.
 *  1) 역할 7개 × 함수 3개: 관리자만 통과, 나머지는 첫 줄 거부 + denied:settings.view/edit, settings 탭은 그대로.
 *  2) 저장되지 않는 것: 모르는 키, 고치지 않는 키(attendance.legend), 잠긴 유형 빼기, 다른 설정(자동 1OUT)이 쓰는 유형 빼기, 시각 짝·제출일 순서가 뒤집히는 값.
 *  3) stale: 두 관리자가 같은 키를 고치면 나중 사람은 쓰지 않는다. audit_log에 전후 값.
 *  4) 저장 뒤 읽는 쪽이 다음 호출부터 바뀐다: 상담 유형 목록, 특이사항 칩 순서, 급식 당일 마감(적용일 판정).
 *  5) 22개 키의 기본값을 그대로 저장하면 아무것도 쓰지 않는다.
 *  6) 두 값을 차례로 바꿔야 하는 경우(시각 짝·제출 시작일/마감)에 막혀서 영영 못 가는 조합이 없다 — 어떤 값에서 어떤 값으로든 '넓히고 → 좁히기' 순서로 간다.
 */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const OWNER = 'owner@example.com', AD = 'test.admin@example.com', T = 'test.teacher@example.com', HR = 'test.homeroom@example.com', ATT = 'test.attendance@example.com',
  DUTY = 'test.duty@example.com', ST = 'test.student@example.com', PA = 'test.parent@example.com';
const OTHERS = [DUTY, ATT, T, HR, ST, PA];

function makeEnv(now) {
  const env = createGasEnv({ now: now || '2027-03-10T09:00:00' });
  env.seedFake({ stage1: true });
  return env;
}
const call = (env, who, fn, ...a) => plain(env.call(who, fn, ...a));
const items = (env) => call(env, AD, 'getSettings').groups.flatMap((g) => g.items);
const cur = (env, key) => items(env).find((i) => i.key === key).value;
const save = (env, key, value, who) => call(env, who || AD, 'saveSetting', key, value, { current: cur(env, key) });
const settingsTab = (env) => JSON.stringify(env.rows('settings', 'config').map((r) => [r.key, r.value]));

test('T13 권한 행렬(C54): 역할 7개 × 함수 3개 — 관리자만 통과, 나머지는 첫 줄 거부 + denied:settings.view/edit, settings 탭 그대로', () => {
  const env = makeEnv();
  const before = settingsTab(env);
  for (const who of OTHERS) {
    env.expectDenied(who, 'settings.view', 'getSettings');
    env.expectDenied(who, 'settings.view', 'previewSetting', 'print.title', '가짜 제목');
    env.expectDenied(who, 'settings.edit', 'saveSetting', 'print.title', '가짜 제목', { current: '신한학사 출석부' });
  }
  assert.strictEqual(settingsTab(env), before, '거부된 호출은 쓰지 않는다');
  env.expectAllowed(AD, 'getSettings');
  env.expectAllowed(AD, 'previewSetting', 'print.title', '가짜 제목');
  assert.strictEqual(save(env, 'print.title', '가짜 제목').ok, true);
  assert.strictEqual(cur(env, 'print.title'), '가짜 제목');
});

test('T13 막기(C54): 모르는 키·고치지 않는 키·잠긴 유형 빼기·자동 1OUT이 쓰는 유형 빼기·순서가 뒤집히는 시각과 날짜는 저장되지 않는다', () => {
  const env = makeEnv();
  const before = settingsTab(env), audit0 = env.rows('audit_log').length;
  const types = cur(env, 'exception.types').split(',');
  const bad = [
    ['study.weekday.nope', '18:00'], ['attendance.legend', '○ 출석'],
    ['exception.types', types.filter((t) => t !== '병결').join(',')],                  // 잠긴 유형
    ['exception.types', types.filter((t) => !/^학사 내 프로그램/.test(t)).join(',')],   // 잠긴 유형(괄호 설명 붙은 이름)
    ['exception.types', types.filter((t) => t !== '미인정결석').join(',')],            // 잠김 + 자동 1OUT 유형
    ['exception.auto_out_types', '미인정지각,없는유형'],                                 // 유형에 없는 값
    ['study.sat.end', '08:00'], ['study.sat.start', '17:00'],                          // 시작 >= 종료
    ['timetable.submit_start_day', '29'], ['timetable.submit_end_day', '0'], ['meal.morning_cutoff', '25:00'],
    ['counsel.types', '2OUT 학부모 면담'], ['print.title', 'x'.repeat(21)], ['print.title', '두\n줄'], ['exception.type_short', '병결:병결병']
  ];
  for (const [key, value] of bad) {
    const p = call(env, AD, 'previewSetting', key, value);
    assert.strictEqual(p.ok, false, '미리 보기 ' + key + ' = ' + value);
    const r = call(env, AD, 'saveSetting', key, value, { current: p.current });
    assert.strictEqual(r.ok, false, '저장 ' + key + ' = ' + value);
  }
  // 자동 1OUT 유형으로 쓰는 (잠기지 않은) 유형: 먼저 자동 1OUT에 넣은 뒤 유형에서 빼려 하면 막힌다 → 자동 1OUT에서 빼면 뺄 수 있다
  assert.strictEqual(save(env, 'exception.auto_out_types', '미인정지각,미인정조퇴,미인정결석,기타').ok, true);
  assert.strictEqual(save(env, 'exception.types', types.filter((t) => t !== '기타').join(',')).ok, false, '자동 1OUT이 쓰는 유형');
  assert.strictEqual(save(env, 'exception.auto_out_types', '미인정지각,미인정조퇴,미인정결석').ok, true);
  assert.strictEqual(save(env, 'exception.types', types.filter((t) => t !== '기타').join(',')).ok, true, '먼저 자동 1OUT에서 빼면 뺄 수 있다');
  const changed = env.rows('audit_log').slice(audit0).filter((a) => a.sheet === 'config/settings').map((a) => JSON.parse(a.after).key);
  assert.deepStrictEqual(changed, ['exception.auto_out_types', 'exception.auto_out_types', 'exception.types'], '막힌 저장은 audit_log에도 없다');
  assert.notStrictEqual(settingsTab(env), before);
});

test('T13 stale·audit(C54): 두 관리자가 같은 키를 고치면 나중 사람은 쓰지 않는다(같은 값이어도) · audit_log에 전후 값과 바꾼 사람', () => {
  const env = makeEnv();
  const seen = cur(env, 'print.vacant_label');
  assert.strictEqual(call(env, OWNER, 'saveSetting', 'print.vacant_label', '빈자리', { current: seen }).ok, true);
  for (const v of ['비었음', '빈자리']) {
    const r = call(env, AD, 'saveSetting', 'print.vacant_label', v, { current: seen });
    assert.deepStrictEqual([r.ok, r.stale], [false, true], v);
  }
  assert.strictEqual(call(env, AD, 'saveSetting', 'print.vacant_label', '비었음', null).ok, false, '본 값이 없으면 저장하지 않는다');
  assert.strictEqual(cur(env, 'print.vacant_label'), '빈자리');
  const a = env.rows('audit_log').filter((x) => x.sheet === 'config/settings' && x.action === 'update');
  assert.strictEqual(a.length, 1);
  assert.deepStrictEqual([JSON.parse(a[0].before).value, JSON.parse(a[0].after).value, a[0].created_by], ['공석', '빈자리', OWNER]);
  const it = items(env).find((i) => i.key === 'print.vacant_label');
  assert.ok(!('updatedBy' in it), '이메일은 응답에 없다(바꾼 사람 이메일은 audit_log의 created_by로 확인)');
  assert.deepStrictEqual([typeof it.updatedByName, !!it.updatedAt, it.isDefault], ['string', true, false]);
});

test('T13 읽는 쪽(C54): 저장 다음 호출부터 상담 유형 목록·특이사항 칩 순서·급식 당일 마감이 바뀐다', () => {
  const env = makeEnv();
  // 상담 유형
  assert.strictEqual(save(env, 'counsel.types', '진로,학습,생활,가짜유형').ok, true);
  assert.deepStrictEqual(call(env, T, 'getCounselContext').types, ['진로', '학습', '생활', '가짜유형']);
  // 특이사항 칩 순서(뒤집기)
  const types = cur(env, 'exception.types').split(',');
  assert.strictEqual(save(env, 'exception.types', types.slice().reverse().join(',')).ok, true);
  assert.deepStrictEqual(call(env, ATT, 'getExceptionContext', '2027-03-10').types.map((c) => c.name), types.slice().reverse());
  // 급식 당일 마감: 08:00 신청은 11:30 마감이면 그날, 07:30 마감이면 다음 날(같은 입력, 다음 호출)
  const HALL = T, sid = env.rows('enrollments').find((e) => e.teacher_email === HALL && env.as(AD, (c) => c.statusOn_(c.readAll_('status_changes'), e.student_id, '석식', '2027-03-10')) === '학사 석식').student_id;
  const inp = { studentId: sid, chip: 'd_gen', requestedAt: '2027-03-10T08:00:00', docSubmitted: false };
  const p0 = call(env, HALL, 'previewMealChange', inp);
  assert.strictEqual(p0.date, '2027-03-10', '11:30 마감 ' + JSON.stringify(p0.errors));
  assert.strictEqual(save(env, 'meal.morning_cutoff', '07:30').ok, true);
  assert.strictEqual(call(env, HALL, 'previewMealChange', inp).date, '2027-03-11', '07:30 마감');
});

test('T13 기본값(C54): 22개 키의 지금 값(=기본값)을 그대로 저장하면 아무것도 쓰지 않는다', () => {
  const env = makeEnv();
  const all = items(env);
  assert.strictEqual(all.length, 22);
  const before = settingsTab(env), audit0 = env.rows('audit_log').length;
  for (const it of all) {
    assert.strictEqual(it.isDefault, true, it.key);
    const r = call(env, AD, 'saveSetting', it.key, it.def, { current: it.value });
    if (it.editable) assert.deepStrictEqual([r.ok, r.nothingToDo], [true, true], it.key + ' ' + JSON.stringify(r));
    else assert.strictEqual(r.ok, false, it.key + '는 고치지 않는 키');
  }
  assert.strictEqual(settingsTab(env), before);
  assert.strictEqual(env.rows('audit_log').length, audit0, 'audit_log도 그대로');
});

test('T13 순서(C54): 시각 짝과 제출 시작일·마감은 어떤 값에서 어떤 값으로든 갈 수 있다(넓히고 → 좁히기) — 막혀서 못 가는 조합이 없다', () => {
  const env = makeEnv();
  /** a → b로 두 키를 옮긴다: 먼저 '넓히는' 쪽(시작은 더 이르게, 끝은 더 늦게)을 저장하고 나머지를 저장. 둘 다 저장되어야 한다 */
  const move = (startKey, endKey, to, num) => {
    const v = (k) => cur(env, k), lt = num ? (x, y) => (x === 'last' ? 99 : +x) < (y === 'last' ? 99 : +y) : (x, y) => x < y;
    const order = lt(to[0], v(startKey)) ? [[startKey, to[0]], [endKey, to[1]]] : [[endKey, to[1]], [startKey, to[0]]];
    for (const [k, x] of order) if (v(k) !== x) assert.strictEqual(save(env, k, x).ok, true, k + ' → ' + x + ' (지금 ' + v(startKey) + '–' + v(endKey) + ')');
    assert.deepStrictEqual([v(startKey), v(endKey)], to);
  };
  // 토요일: 09:00–17:00 → 18:00–22:00(겹치지 않게 뒤로) → 06:00–08:00(겹치지 않게 앞으로) → 07:00–23:59(감싸기) → 12:00–12:01(안으로)
  for (const to of [['18:00', '22:00'], ['06:00', '08:00'], ['07:00', '23:59'], ['12:00', '12:01'], ['00:00', '00:01'], ['23:58', '23:59']]) move('study.sat.start', 'study.sat.end', to);
  // 시간표 제출: 25–last → 1–10 → 20–28 → 28–last → 1–1 → 28–28
  for (const to of [['1', '10'], ['20', '28'], ['28', 'last'], ['1', '1'], ['28', '28']]) move('timetable.submit_start_day', 'timetable.submit_end_day', to, true);
  // 같은 순서를 거꾸로(나중 것을 먼저) 하면 막히는 것도 실제로 있다 — 화면이 '넓히고 → 좁히기'를 안내해야 하는 까닭
  assert.strictEqual(save(env, 'study.sat.end', '23:00').ok, false, '23:58–23:59에서 끝만 23:00으로 당기면 막힘(시작을 먼저 당겨야 한다)');
  assert.strictEqual(save(env, 'timetable.submit_end_day', '10').ok, false, '28–28에서 마감만 10일로 당기면 막힘(시작일을 먼저 당겨야 한다)');
  // 유형을 뺀 뒤에도 짧은 이름을 고칠 수 있다: 화면은 지금 유형 목록으로 짝을 다시 만들어 보내므로, 뺀 유형의 옛 짝('기타:기타')이 남아 있어도 막히지 않는다
  const types = cur(env, 'exception.types').split(',');
  assert.strictEqual(save(env, 'exception.types', types.filter((t) => t !== '기타').join(',')).ok, true);
  const shorts = Object.fromEntries(cur(env, 'exception.type_short').split(',').map((q) => [q.slice(0, q.lastIndexOf(':')), q.slice(q.lastIndexOf(':') + 1)]));
  const fromScreen = cur(env, 'exception.types').split(',').filter((t) => shorts[t]).map((t) => t + ':' + (t === '병결' ? '병' : shorts[t])).join(',');
  assert.strictEqual(save(env, 'exception.type_short', fromScreen).ok, true, '화면이 보내는 모양으로는 저장된다');
  assert.ok(!cur(env, 'exception.type_short').includes('기타:'), '뺀 유형의 옛 짝도 그때 정리된다');
});
