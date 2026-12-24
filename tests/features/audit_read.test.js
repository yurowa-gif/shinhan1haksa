/** T13 점검 5번: '기록 보기'가 audit_log 전체를 읽지 않는다 — readRowsWhere_는 한 열만 먼저 읽고 맞는 줄만 가져온다. 결과는 readAll_로 거른 것과 같다. 가짜 데이터만. */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');

const OWNER = 'owner@example.com';
function newEnv() {
  const env = createGasEnv({ owner: OWNER, now: '2027-04-20T10:00:00' });
  env.asOwner((c) => c.setup());
  env.asOwner((c) => c.seedFakeData());
  return env;
}
function count(env) {
  const proto = Object.getPrototypeOf(env.file('db').getSheetByName('students'));
  const orig = proto._cellsGet, st = { reads: 0, cells: 0 };
  proto._cellsGet = function (r, c, nr, nc) { st.reads++; st.cells += nr * nc; return orig.call(this, r, c, nr, nc); };
  st.restore = () => { proto._cellsGet = orig; };
  return st;
}

test('readRowsWhere_: 결과가 readAll_ + 거르기와 같고(_row 포함, 시트 순서), 읽는 칸은 크게 줄어든다', () => {
  const env = newEnv();
  const N = 3000;   // 줄이 많은 audit_log(실제 1년은 수만 줄) — 맞는 줄은 일부
  env.asOwner((c) => {
    const rows = [];
    for (let i = 0; i < N; i++) rows.push({ sheet: (i >= 2000 && i < 2060) || i % 700 === 5 ? 'exceptions_aaaaaaaa' : 'students', row_id: 'r' + i, action: i % 250 === 3 ? 'timetable:return' : 'update', before: '{"x":"' + 'ㄱ'.repeat(200) + '"}', after: '{"y":"' + 'ㄴ'.repeat(200) + '"}', detail: '' });
    c.bulkAppend_('audit_log', rows, OWNER);
  });
  const all = env.asOwner((c) => plain(c.readAll_('audit_log')));
  [['sheet', 'exceptions_aaaaaaaa'], ['action', 'timetable:return'], ['sheet', '없는탭']].forEach(([col, val]) => {
    const want = all.filter((r) => r[col] === val);
    env.asOwner((c) => c.invalidate_('db', 'audit_log'));
    const st = count(env);
    let got;
    try { got = env.asOwner((c) => plain(c.readRowsWhere_('audit_log', 'db', col, (v) => v === val))); } finally { st.restore(); }
    assert.deepStrictEqual(got, want, col + '=' + val);
    assert.ok(st.cells < all.length * 9 / 5, col + '=' + val + ' 읽은 칸 ' + st.cells + ' (전체 ' + all.length * 9 + ')');
  });
  const none = env.asOwner((c) => plain(c.readRowsWhere_('audit_log', 'db', 'action', () => false)));
  assert.deepStrictEqual(none, []);
  assert.throws(() => env.asOwner((c) => c.readRowsWhere_('audit_log', 'db', 'nope', () => true)), /열을 찾을 수 없습니다/);
});

test('시간표 반려 사유(ttcAuditRows_)는 전과 같은 결과(특이사항 기록 보기는 exceptions_peek·exceptions_bulk 시험이 지킨다)', () => {
  const env = newEnv();
  env.asOwner((c) => {
    c.writeAudit_('fixed_schedules', '', 'timetable:return', null, null, OWNER, 'db', JSON.stringify({ s: 'sid1', m: '2027-05', by: 'teacher', n: '가짜', r: '사유' }));
    c.writeAudit_('fixed_schedules', '', 'timetable:other', null, null, OWNER, 'db', JSON.stringify({ s: 'sid1', m: '2027-05' }));
  });
  const rows = env.asOwner((c) => plain(c.ttcAuditRows_('timetable:return')));
  assert.strictEqual(rows.length, 1); assert.strictEqual(rows[0].action, 'timetable:return');
  assert.deepStrictEqual(env.asOwner((c) => plain(c.ttcLastAudit_('timetable:return', 'sid1', '2027-05'))), { s: 'sid1', m: '2027-05', by: 'teacher', n: '가짜', r: '사유' });
});

test('맞는 줄이 흩어져 덩어리가 20개를 넘어도 결과는 같다(호출은 두 번)', () => {
  const env = newEnv();
  env.asOwner((c) => {
    const rows = [];
    for (let i = 0; i < 2500; i++) rows.push({ sheet: i % 60 === 7 ? 'exceptions_bbbbbbbb' : 'students', row_id: 'r' + i, action: 'update', before: '', after: '', detail: '' });
    c.bulkAppend_('audit_log', rows, OWNER);
  });
  const want = env.asOwner((c) => plain(c.readAll_('audit_log').filter((r) => r.sheet === 'exceptions_bbbbbbbb')));
  assert.ok(want.length > 40);
  const st = count(env);
  let got; try { got = env.asOwner((c) => plain(c.readRowsWhere_('audit_log', 'db', 'sheet', (v) => v === 'exceptions_bbbbbbbb'))); } finally { st.restore(); }
  assert.deepStrictEqual(got, want);
  assert.ok(st.reads <= 4, '읽기 호출 ' + st.reads + '번');
});
