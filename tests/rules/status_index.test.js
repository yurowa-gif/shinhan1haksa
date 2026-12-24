/** R33(T13 점검 4번): statusRowOn_ 묶음(statusIndex_) — 옛 구현(전체 훑기)과 같은 입력 수백 개로 견주어 결과가 한 줄도 다르지 않다. 가짜 자료만. */
const assert = require('assert');
const { test, loadGs } = require('../helpers/harness');

const ctx = loadGs(['src/rules/DateRules.gs', 'src/rules/StatusRules.gs']);

// 옛 구현 그대로(R33 전 StatusRules.gs) — 견줌 기준
function oldRowOn(changes, studentId, item, ymd) {
  const sid = ctx.ruleStr_(studentId), it = ctx.ruleStr_(item);
  let best = null;
  (changes || []).forEach((c) => {
    if (!c || !ctx.ruleRowLive_(c)) return;
    if (ctx.ruleStr_(c.student_id) !== sid || ctx.ruleStr_(c.item) !== it) return;
    const eff = ctx.ruleStr_(c.effective_date);
    if (!ctx.ymdIsValid_(eff) || eff > ymd) return;
    const cand = { eff, req: ctx.ruleIso_(c.requested_at), created: ctx.ruleIso_(c.created_at), row: c };
    if (!best || cand.eff > best.eff || (cand.eff === best.eff && (cand.req > best.req || (cand.req === best.req && cand.created >= best.created)))) best = cand;
  });
  return best ? best.row : null;
}

let seed = 20271224;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const pick = (a) => a[rnd(a.length)];
const SIDS = ['s1', 's2', ' s3 ', 's4', 3, null];
const ITEMS = ['학사', '기숙사', '석식', ' 조식', '중식'];
const EFFS = ['2027-03-02', '2027-03-15', '2027-03-15', '2027-04-01', '2027-02-30', '', '2027-3-5', '2027-05-10'];
const AT = ['2027-03-01T09:00:00', '2027-03-01 09:00:00', '2027-03-14T08:00:00', '', '2027-03-14T08:00:00'];
const row = (i) => ({ id: 'r' + i, student_id: pick(SIDS), item: pick(ITEMS), value: pick(['입실', '퇴실', '실시', '미실시']), effective_date: pick(EFFS),
  requested_at: pick(AT), created_at: pick(AT), status: pick(['유효', '유효', '', '취소', '요청']) });
const DAYS = ['2027-03-01', '2027-03-02', '2027-03-15', '2027-03-20', '2027-04-01', '2027-06-01'];

test('무작위 600개 입력: statusRowOn_ = 옛 구현(같은 행 객체), statusOn_도 같다', () => {
  for (let t = 0; t < 600; t++) {
    const n = rnd(40), arr = [];
    for (let i = 0; i < n; i++) arr.push(rnd(15) ? row(i) : null);
    for (let q = 0; q < 6; q++) {
      const sid = pick(SIDS), it = pick(ITEMS), d = pick(DAYS);
      assert.strictEqual(ctx.statusRowOn_(arr, sid, it, d), oldRowOn(arr, sid, it, d), 'case ' + t + ' ' + sid + ' ' + it + ' ' + d);
    }
  }
});

test('배열이 바뀌면 낡은 묶음을 쓰지 않는다: push로 행 추가 · 행의 칸을 그 자리에서 바꿈(취소·적용일) · 새 배열', () => {
  for (let t = 0; t < 200; t++) {
    const arr = [];
    for (let i = 0; i < 1 + rnd(20); i++) arr.push(row(i));
    const q = () => [pick(SIDS), pick(ITEMS), pick(DAYS)];
    const same = (tag) => { for (let k = 0; k < 5; k++) { const [s, it, d] = q(); assert.strictEqual(ctx.statusRowOn_(arr, s, it, d), oldRowOn(arr, s, it, d), tag + ' ' + t); } };
    same('처음');
    arr.push(row(100 + t)); same('push 뒤');
    const r = arr[rnd(arr.length)]; r.status = pick(['취소', '유효', '']); r.effective_date = pick(EFFS); r.value = '바뀜'; same('칸 바꿈 뒤');
    const copy = arr.slice(0, -1); for (let k = 0; k < 5; k++) { const [s, it, d] = q(); assert.strictEqual(ctx.statusRowOn_(copy, s, it, d), oldRowOn(copy, s, it, d), '새 배열 ' + t); }
  }
});

test('묶음은 배열에 보이지 않게 붙는다(열거·JSON에 나오지 않음), null·빈 배열·얼린 배열도 된다', () => {
  const arr = [{ student_id: 's1', item: '학사', value: '입실', effective_date: '2027-03-02', status: '유효' }];
  assert.strictEqual(ctx.statusOn_(arr, 's1', '학사', '2027-03-10'), '입실');
  assert.deepStrictEqual(Object.keys(arr), ['0']);
  assert.strictEqual(JSON.stringify(arr).includes('statusIdx'), false);
  assert.strictEqual(ctx.statusRowOn_(null, 's1', '학사', '2027-03-10'), null);
  assert.strictEqual(ctx.statusRowOn_([], 's1', '학사', '2027-03-10'), null);
  const frozen = Object.freeze(arr.slice());
  assert.strictEqual(ctx.statusOn_(frozen, 's1', '학사', '2027-03-10'), '입실');
});
