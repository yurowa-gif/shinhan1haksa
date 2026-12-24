/** C59 결정 112: 방학 블록 안내(관리자만) — 순수 걸러내기 + getScheduleData·getHomeData 연결. 가짜 자료만. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const ADMIN = 'test.admin@example.com', ATT = 'test.attendance@example.com', T1 = 'test.teacher@example.com', HR = 'test.homeroom@example.com', DUTY = 'test.duty@example.com';
const VAC = { name: '가짜 여름방학', type: '방학', start_date: '2027-07-19', end_date: '2027-08-22', career_due: '', memo: '가짜 데이터' };

function makeEnv(now, vac) {
  const env = createGasEnv({ now: now || '2027-06-10T10:00:00' });
  env.seedFake({ stage1: true });
  if (vac !== null) env.asOwner((c) => c.appendRecord_('terms', Object.assign({}, VAC, vac || {}), ADMIN));
  return env;
}
const sched = (env, who) => plain(env.call(who || ADMIN, 'getScheduleData', '2027-06'));
const home = (env) => plain(env.call(ADMIN, 'getHomeData', 'admin'));
const vacBlocks = (env, types) => env.asOwner((c) => types.forEach((dt) => c.appendRecord_('blocks', { term_type: '방학', day_type: dt, seq: 1, start: '09:00', end: '12:00', label: '', status: '유효' }, ADMIN)));

test('방학 60일 전부터 관리자에게만 보인다(경계: 60일 전 ○, 61일 전 ×), 문장에 방학 이름·시작일·요일', () => {
  const near = makeEnv('2027-05-20T10:00:00');   // 7/19까지 60일
  const g = sched(near).vacationGaps;
  assert.strictEqual(g.length, 1, JSON.stringify(g));
  assert.ok(/가짜 여름방학\(7월 19일 시작\)의 자습 시간을 아직 넣지 않았습니다\(.+\)\. 넣지 않으면 학기 시간으로 출석부가 나옵니다\./.test(g[0].text), g[0].text);
  assert.ok(g[0].missing.map((m) => m.dayType).includes('mon_thu') && g[0].ongoing === false);
  assert.strictEqual(sched(makeEnv('2027-05-19T10:00:00')).vacationGaps.length, 0, '61일 전에는 안 보인다');
  assert.strictEqual(sched(makeEnv('2027-08-01T10:00:00')).vacationGaps[0].ongoing, true, '진행 중이면 지금 진행 중');
  assert.strictEqual(sched(makeEnv('2027-08-23T10:00:00')).vacationGaps.length, 0, '끝난 방학은 안 보인다');
  assert.strictEqual(sched(makeEnv('2027-05-25T10:00:00', null)).vacationGaps.length, 0, '방학이 없으면 없음');
});

test('관리자만: 다른 역할의 자습 일정·홈 응답에는 안내가 없다', () => {
  const env = makeEnv('2027-07-01T10:00:00');
  assert.ok(sched(env).vacationGaps.length === 1 && home(env).vacationGaps.length === 1);
  for (const who of [ATT, T1, HR, DUTY]) assert.deepStrictEqual(sched(env, who).vacationGaps, [], who);
  for (const [who, role] of [[ATT, 'attendance'], [T1, 'hall_teacher'], [HR, 'homeroom'], [DUTY, 'duty_manager']]) assert.ok(!('vacationGaps' in plain(env.call(who, 'getHomeData', role))), role + ' 홈');
});

test('방학 블록을 모두 넣으면 사라지고, 일부만 넣으면 남은 요일만 나온다', () => {
  const env = makeEnv('2027-07-01T10:00:00');
  vacBlocks(env, ['mon_thu', 'fri']);
  const left = sched(env).vacationGaps[0].missing.map((m) => m.dayType);
  assert.ok(!left.includes('mon_thu') && !left.includes('fri') && left.includes('sat') && left.includes('sun'), left.join());
  vacBlocks(env, ['sat', 'sun']);
  assert.deepStrictEqual(sched(env).vacationGaps.filter((x) => x.missing.some((m) => ['mon_thu', 'fri', 'sat', 'sun'].includes(m.dayType))), []);
  assert.deepStrictEqual(home(env).vacationGaps.filter((x) => x.missing.some((m) => ['mon_thu', 'fri', 'sat', 'sun'].includes(m.dayType))), []);
});

test('방학에 그 요일 날짜가 모두 "운영 안 함"이면 안내에서 빠진다(하나라도 운영하면 남는다)', () => {
  const env = makeEnv('2027-07-01T10:00:00');
  const sundays = ['2027-07-25', '2027-08-01', '2027-08-08', '2027-08-15', '2027-08-22'];
  const off = (d, op) => ({ date: d, operating: op, start: '', end: '', day_type: '', memo: '', status: '유효' });
  env.asOwner((c) => sundays.slice(0, 4).forEach((d) => c.appendRecord_('day_schedules', off(d, 'FALSE'), ADMIN)));
  assert.ok(sched(env).vacationGaps[0].missing.some((m) => m.dayType === 'sun'), '하나가 남으면 그대로 알린다');
  env.asOwner((c) => c.appendRecord_('day_schedules', off(sundays[4], 'FALSE'), ADMIN));
  const miss = sched(env).vacationGaps[0].missing.map((m) => m.dayType);
  assert.ok(!miss.includes('sun') && miss.includes('sat'), '일요일은 빠지고 토요일은 남는다: ' + miss.join());
  // 취소한 운영 안 함은 세지 않는다
  const id = env.rows('day_schedules').find((r) => r.date === '2027-08-22').id;
  env.asOwner((c) => c.updateRecord_('day_schedules', id, { status: '취소' }, ADMIN));
  assert.ok(sched(env).vacationGaps[0].missing.some((m) => m.dayType === 'sun'), '취소하면 다시 알린다');
});

test('순수 calVacFilter_: 남은 날이 없는 요일(이미 지난 요일)·다른 유형(holiday)은 규칙대로', () => {
  const env = makeEnv('2027-08-22T10:00:00');   // 방학 마지막 날(일요일)
  const gaps = [{ termId: 'x', name: 'v', start_date: '2027-07-19', end_date: '2027-08-22', missing: [{ dayType: 'mon_thu', label: '월~목' }, { dayType: 'sun', label: '일' }, { dayType: 'holiday', label: '휴일' }] }];
  const r = plain(env.asOwner((c) => c.calVacFilter_(gaps, [], '2027-08-22')));
  assert.deepStrictEqual(r[0].missing.map((m) => m.dayType), ['sun', 'holiday'], '월~목은 남은 날이 없어 빠지고, 마지막 일요일은 남는다, holiday는 그대로');
});

test('읽기 횟수: 방학이 멀면 terms만(blocks·day_schedules를 읽지 않음), 가까우면 둘을 한 번씩 더', () => {
  const count = (now) => {
    const env = makeEnv(now);
    return plain(env.asOwner((c) => {
      const real = c.readAll_, seen = {};
      c.readAll_ = (n, k) => { seen[n] = (seen[n] || 0) + 1; return real(n, k); };
      try { c.calVacationGaps_(c.today_()); } finally { c.readAll_ = real; }
      return seen;
    }));
  };
  const far = count('2027-03-10T10:00:00'), near = count('2027-07-01T10:00:00');
  assert.deepStrictEqual(far, { terms: 1 }, JSON.stringify(far));
  assert.deepStrictEqual(near, { terms: 1, blocks: 1, day_schedules: 1 }, JSON.stringify(near));
});

test('화면(정적): 방학은 미리 채우지 않고 [학기 시간 불러와서 고치기]를 눌렀을 때만 제안 틀(저장 호출 없음), 링크 값·운영 안 함 안내·홈 안내 줄', () => {
  const ui = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', f), 'utf8');
  const s = ui('screen_schedule.html'), h = ui('home_admin.html'), code = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'Code.gs'), 'utf8');
  assert.ok(/아직 넣지 않음 — 지금은 학기 블록을 빌려 씁니다/.test(s) && /text: '학기 시간 불러와서 고치기'/.test(s), '빈 상태 문구와 단추');
  const btn = s.slice(s.indexOf("text: '학기 시간 불러와서 고치기'"), s.indexOf("text: '학기 시간 불러와서 고치기'") + 500);
  assert.ok(!/call\(/.test(btn) && /rows = g\.map/.test(btn) && /redraw\(\)/.test(btn), '단추는 화면의 rows만 채운다(서버 호출 없음)');
  assert.ok(/아직 저장되지 않은 제안 틀/.test(s), '기존 제안 틀 경고를 같이 쓴다');
  assert.ok(/'운영 안 함'/.test(s) && /기간 일괄 설정/.test(s), '운영 안 함 안내');
  assert.strictEqual((s.match(/vacationGaps/g) || []).length, 2, '안내는 달력 위 한 곳에서만 그린다(블록 칸에서 다시 그리지 않는다 — 요일 고르기에서 읽기만)');
  assert.ok(/state\.data = data; drawVac\(\); drawCal\(\); drawBlocks\('저장했습니다\.'\)/.test(s), '블록 저장 뒤 안내(drawVac)도 다시 그린다 — 저장한 요일이 안내에서 빠진다');
  assert.ok(/if \(P\.term && !state\.scrolled\) \{ state\.scrolled = true;/.test(s), '링크로 들어온 첫 화면에서만 한 번 블록 칸으로 옮긴다');
  assert.ok(/P\.term === '방학'/.test(s) && /P\.daytype/.test(s) && /\['학기', '방학'\]\.indexOf\(String\(p\.term\)\)/.test(code), '링크 값은 학기·방학만');
  assert.ok(/d\.vacationGaps/.test(h) && /class: 'notice warn'/.test(h) && /term=' \+ encodeURIComponent\('방학'\)/.test(h), '홈 안내 줄과 링크');
});
