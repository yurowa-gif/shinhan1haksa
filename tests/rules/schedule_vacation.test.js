/** R36 결정 112 — 방학 블록이 있으면 하루 시작·종료도 방학 블록에서(학기 기본값을 쓰지 않음) + vacationBlockGaps_. 가짜 값만. */
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { test, loadGs, plain } = require('../helpers/harness');

const ctx = loadGs(['src/rules/DateRules.gs', 'src/rules/ScheduleRules.gs']);

test('고정: 학기 날짜·방학 블록이 없는 방학 날짜의 결과는 R36 전과 한 글자도 같다(810가지)', () => {
  const inputs = require('./fixtures/day_plan_golden_inputs.js')();
  const want = {};
  fs.readFileSync(path.join(__dirname, 'fixtures', 'day_plan_golden.txt'), 'utf8').trim().split('\n').forEach((l) => { const [k, h] = l.split(' '); want[k] = h; });
  assert.strictEqual(inputs.length, Object.keys(want).length);
  for (const x of inputs) {
    const got = plain(ctx.resolveDayPlan_(x.ymd, x.src));
    const h = crypto.createHash('sha1').update(JSON.stringify(got)).digest('hex').slice(0, 16);
    assert.strictEqual(h, want[x.name], x.name + ' 바뀜: ' + JSON.stringify(got));
  }
});

const blk = (term_type, day_type, seq, start, end, extra) => Object.assign({ term_type, day_type, seq: String(seq), start, end, label: '', status: '', updated_at: '2026-11-01T09:00:00' }, extra || {});
const SEM = [
  blk('학기', 'mon_thu', 1, '18:00', '20:00'), blk('학기', 'mon_thu', 2, '20:00', '22:00'), blk('학기', 'mon_thu', 3, '22:00', '24:00'),
  blk('학기', 'sat', 1, '09:00', '12:00'), blk('학기', 'sat', 2, '14:00', '15:30'), blk('학기', 'sat', 3, '15:30', '17:00'),
  blk('학기', 'holiday', 1, '10:00', '12:00'),
];
const VAC = [
  blk('방학', 'mon_thu', 1, '09:00', '12:00'), blk('방학', 'mon_thu', 2, '13:00', '17:00'), blk('방학', 'mon_thu', 3, '19:00', '21:30'),
  blk('방학', 'sat', 1, '13:00', '16:00'), blk('방학', 'sat', 2, '19:00', '21:00'),
];
const DEF = { mon_thu: { start: '18:30', end: '23:50' }, fri: { start: '18:30', end: '23:00' }, sat: { start: '09:00', end: '17:00' }, sun: { start: '14:00', end: '22:00' }, holiday: { start: '09:00', end: '18:00' } };
const ds = (date, extra) => Object.assign({ date, operating: '', start: '', end: '', day_type: '', memo: '', status: '', updated_at: '2026-11-02T10:00:00' }, extra || {});
const plan = (ymd, over) => plain(ctx.resolveDayPlan_(ymd, Object.assign({ termType: '방학', daySchedule: null, blocks: SEM.concat(VAC), defaults: DEF }, over || {})));
const keys = (p) => p.blocks.map((b) => b.key);

test('방학 블록이 있으면 날짜별 일정이 없을 때 시작·종료 = 방학 블록 처음 시작·가장 늦은 끝(학기 기본값 아님), 경고 없음', () => {
  const mon = plan('2027-07-26');
  assert.deepStrictEqual([mon.start, mon.end, keys(mon), mon.warnings], ['09:00', '21:30', ['09:00-12:00', '13:00-17:00', '19:00-21:30'], []]);
  // 토요일 19:00 블록이 기본 종료 17:00 때문에 사라지지 않는다
  const sat = plan('2027-07-31');
  assert.deepStrictEqual([sat.start, sat.end, keys(sat), sat.warnings], ['13:00', '21:00', ['13:00-16:00', '19:00-21:00'], []]);
  // 기본값이 아예 없어도 같은 결과, '기본 자습 시각이 없어…' 경고 없음
  assert.deepStrictEqual(plan('2027-07-26', { defaults: undefined }).warnings, []);
});

test('방학 블록이 있어도 날짜별 일정의 시각이 가장 앞선다(종료를 당기면 그 뒤 블록은 빠짐), 한쪽만 주면 다른 쪽은 방학 블록', () => {
  const both = plan('2027-07-26', { daySchedule: ds('2027-07-26', { start: '10:00', end: '18:00' }) });
  assert.deepStrictEqual([both.start, both.end, keys(both)], ['10:00', '18:00', ['09:00-12:00', '13:00-17:00']]);
  const endOnly = plan('2027-07-26', { daySchedule: ds('2027-07-26', { end: '19:00' }) });
  assert.deepStrictEqual([endOnly.start, endOnly.end, keys(endOnly)], ['09:00', '19:00', ['09:00-12:00', '13:00-17:00']]);
  const startOnly = plan('2027-07-31', { daySchedule: ds('2027-07-31', { start: '12:00' }) });
  assert.deepStrictEqual([startOnly.start, startOnly.end, startOnly.warnings], ['12:00', '21:00', []]);
});

test('방학 블록이 없는 요일 유형(학기 블록을 빌려 씀)은 지금 그대로 학기 기본값', () => {
  const fri = plan('2027-07-30', { blocks: SEM.concat(VAC, [blk('학기', 'fri', 1, '18:00', '22:00')]) });
  assert.deepStrictEqual([fri.start, fri.end, keys(fri)], ['18:30', '23:00', ['18:00-22:00']]);
});

test('휴일 유형도 방학 블록이 따로 있으면 같은 규칙, 없으면 학기 휴일 블록 + 휴일 기본값', () => {
  const H = ds('2027-08-15', { day_type: 'holiday' });
  const own = plan('2027-08-15', { daySchedule: H, blocks: SEM.concat(VAC, [blk('방학', 'holiday', 1, '08:00', '11:00'), blk('방학', 'holiday', 2, '19:00', '20:00')]) });
  assert.deepStrictEqual([own.dayType, own.start, own.end, keys(own), own.warnings], ['holiday', '08:00', '20:00', ['08:00-11:00', '19:00-20:00'], []]);
  const borrow = plan('2027-08-15', { daySchedule: H });
  assert.deepStrictEqual([borrow.start, borrow.end, keys(borrow)], ['09:00', '18:00', ['10:00-12:00']]);
});

test('운영 안 하는 날은 방학 블록이 있어도 블록 없음(지금과 같음)', () => {
  const off = plan('2027-07-26', { daySchedule: ds('2027-07-26', { operating: 'N' }) });
  assert.deepStrictEqual([off.operating, off.blocks, off.start, off.end], [false, [], '09:00', '21:30']);
});

/* ───── vacationBlockGaps_ ───── */

const TERMS = [
  { id: 'S1', name: '1학기', type: '학기', start_date: '2027-03-02', end_date: '2027-07-16' },
  { id: 'V1', name: '여름방학', type: '방학', start_date: '2027-07-17', end_date: '2027-08-15' },
  { id: 'S2', name: '2학기', type: '학기', start_date: '2027-08-16', end_date: '2027-12-24' },
  { id: 'V2', name: '겨울방학', type: '방학', start_date: '2027-12-25', end_date: '2028-02-28' },
];
// 방학 블록은 그 방학의 것(term_id, 결정 113) — 표시가 없으면 여름방학(V1) 것으로 둔다
const own = (blocks, id) => blocks.map((b) => (b.term_type === '방학' && !b.term_id ? Object.assign({}, b, { term_id: id || 'V1' }) : b));
const gaps = (blocks, ymd, terms) => plain(ctx.vacationBlockGaps_(terms || TERMS, own(blocks), ymd));

test('vacationBlockGaps_: 지금이거나 60일 안에 시작하는 방학마다 방학 블록이 없는 요일 유형(기본 넷 + 학기 블록에 있는 유형)', () => {
  const r = gaps(SEM.concat(VAC), '2027-06-01');
  assert.deepStrictEqual(r, [{ termId: 'V1', name: '여름방학', start_date: '2027-07-17', end_date: '2027-08-15',
    missing: [{ dayType: 'fri', label: '금요일' }, { dayType: 'sun', label: '일요일' }, { dayType: 'holiday', label: '휴일' }] }]);
  assert.deepStrictEqual(gaps(SEM.concat(VAC), '2027-05-17'), [], '61일 뒤 시작은 아직');
  assert.strictEqual(gaps(SEM.concat(VAC), '2027-05-18').length, 1, '60일 뒤 시작');
  assert.deepStrictEqual(gaps(SEM.concat(VAC), '2027-08-15').map((g) => g.termId), ['V1'], '방학 마지막 날');
  assert.deepStrictEqual(gaps(SEM.concat(VAC), '2027-08-16'), [], '끝난 방학, 겨울방학은 아직 멀다');
  assert.deepStrictEqual(gaps(SEM, '2027-11-01').map((g) => [g.termId, g.missing.map((m) => m.dayType)]), [['V2', ['mon_thu', 'fri', 'sat', 'sun', 'holiday']]]);
});

test('vacationBlockGaps_: 모두 있으면 빈 목록, 취소·잘못된 방학 블록은 없는 것으로, 짧은 방학은 그 날짜에 있는 요일 유형만', () => {
  const all = VAC.concat([blk('방학', 'fri', 1, '09:00', '12:00'), blk('방학', 'sun', 1, '09:00', '12:00'), blk('방학', 'holiday', 1, '09:00', '12:00')]);
  assert.deepStrictEqual(gaps(SEM.concat(all), '2027-07-20'), []);
  assert.deepStrictEqual(gaps(SEM.concat(all, [blk('학기', 'exam', 1, '19:00', '21:00', { status: '취소' })]), '2027-07-20'), [], '취소된 학기 시험 블록은 살펴보지 않음');
  assert.deepStrictEqual(gaps(SEM.concat(all, [blk('학기', 'exam', 1, '19:00', '21:00')]), '2027-07-20')[0].missing, [{ dayType: 'exam', label: 'exam' }]);
  const bad = all.filter((b) => b.day_type !== 'sun').concat([blk('방학', 'sun', 1, '12:00', '09:00'), blk('방학', 'sun', 2, '13:00', '14:00', { status: '취소' })]);
  assert.deepStrictEqual(gaps(SEM.concat(bad), '2027-07-20')[0].missing, [{ dayType: 'sun', label: '일요일' }]);
  const SHORT = [{ id: 'VS', name: '짧은 방학', type: '방학', start_date: '2027-07-19', end_date: '2027-07-21' }];   // 월~수
  assert.deepStrictEqual(gaps([], '2027-07-01', SHORT)[0].missing, [{ dayType: 'mon_thu', label: '월~목' }]);
  assert.deepStrictEqual(gaps([], '2027-07-01', [{ id: 'X', type: '방학', start_date: '', end_date: '' }]), [], '날짜 없는 행은 건너뜀');
});

test('결정 113: 여름방학 블록은 겨울방학에 쓰이지 않는다 — 겨울은 학기 블록을 빌려 쓰고 안내가 나온다', () => {
  const blocks = SEM.concat(own(VAC));
  const on = (ymd, termId) => plan(ymd, { termId, blocks });
  assert.deepStrictEqual([on('2027-07-26', 'V1').start, keys(on('2027-07-26', 'V1'))[0]], ['09:00', '09:00-12:00'], '여름은 여름 것');
  assert.deepStrictEqual([on('2028-01-03', 'V2').start, keys(on('2028-01-03', 'V2'))[0]], ['18:30', '18:00-20:00'], '겨울은 학기 것을 빌림');
  assert.deepStrictEqual(gaps(blocks, '2027-12-01').map((g) => [g.termId, g.missing[0].dayType]), [['V2', 'mon_thu']], '여름을 다 넣었어도 겨울 안내가 나온다');
  const both = blocks.concat(own([blk('방학', 'mon_thu', 1, '10:00', '12:00')], 'V2'));
  assert.deepStrictEqual(keys(plan('2028-01-03', { termId: 'V2', blocks: both })), ['10:00-12:00']);
  assert.deepStrictEqual(keys(plan('2027-07-26', { termId: 'V1', blocks: both })), ['09:00-12:00', '13:00-17:00', '19:00-21:30'], '겨울을 넣어도 지난 여름은 그대로(순서 번호가 같아도 섞이지 않는다)');
});

test('resolveDayPlan_을 부르는 곳은 모두 그 날짜의 기간(calTermOn_ 또는 termId)을 넘긴다 — 빠지면 방학 블록을 못 찾는다', () => {
  const dir = path.join(__dirname, '..', '..', 'src');
  const files = ['features', 'rules'].flatMap((d) => fs.readdirSync(path.join(dir, d)).map((f) => path.join(dir, d, f)));
  let n = 0;
  files.forEach((f) => fs.readFileSync(f, 'utf8').split('\n').forEach((l, i, all) => {
    if (!/= resolveDayPlan_\(|return resolveDayPlan_\(/.test(l)) return;
    n++; assert.ok(/calTermOn_\(|termId: |\}, on\)/.test(l + all[i + 1]), path.basename(f) + ':' + (i + 1) + ' ' + l.trim());
  }));
  assert.ok(n >= 9, '찾은 곳 ' + n);
});
