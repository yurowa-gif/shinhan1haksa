/**
 * 실제 크기 점검(T13): 가짜 학사생 180명·교사 8명·운영 기간 4개·한 학기 기록을 가짜 시트에 만들고,
 * 주요 공개 함수가 시트를 몇 번 읽는지(getValues 횟수)·몇 칸을 읽는지·Node에서 몇 ms 걸리는지 잰다.
 * 실제 자료는 쓰지 않는다(src/dev 가짜 데이터 생성기 + 같은 모양의 가짜 행). 시험(npm test)이 아니라 손으로 돌리는 도구다.
 *   node tests/tools/scale-probe.js            → 표(마크다운)
 *   node tests/tools/scale-probe.js 30         → 학생 30명(기본 가짜 데이터)으로 같은 표 — 비례 여부 비교용
 * Apps Script에서는 getValues 한 번이 대략 수백 ms라, 읽기 횟수가 학생·날짜 수에 비례하면 6분 제한·화면 지연이 생긴다.
 */
const { createGasEnv } = require('../helpers/gas-fakes');

const N = Number(process.argv[2] || 180);
const NOW = '2027-06-15T10:00:00';           // 1학기 중간(화요일)
const TERM1 = { start: '2027-03-02', end: '2027-07-17' };
const OWNER = 'owner@example.com';
const T = 'test.teacher@example.com', HR = 'test.homeroom@example.com', AD = 'test.admin@example.com', ATT = 'test.attendance@example.com',
  DUTY = 'test.duty@example.com', ST = 'test.student@example.com', PA = 'test.parent@example.com';

function build() {
  const env = createGasEnv({ now: NOW });
  // seedFake()와 같은 시험 계정, 단 단계별 가짜 데이터(1~4·6단계)를 모두 먼저 심는다(seedFake가 더하는 '등록 없는 학생'이 있으면 단계 씨앗이 거부한다)
  Object.assign(env.scriptProps, { TEST_STUDENT_EMAIL: ST, TEST_PARENT_EMAIL: PA, TEST_TEACHER_EMAIL: T, TEST_HOMEROOM_EMAIL: HR });
  ['setup', 'seedFakeData', 'seedFakeStage1', 'seedFakeStage2', 'seedFakeStage3', 'seedFakeStage4', 'seedFakeStage6'].forEach((f) => {
    try { env.asOwner((c) => c[f]()); } catch (e) { console.error('씨앗 건너뜀 ' + f + ': ' + e.message.slice(0, 80)); }
  });
  env.asOwner((c) => { c.addUser(AD, '시험 관리자', 'admin'); c.addUser(ATT, '시험 출결', 'attendance'); c.addUser(DUTY, '시험 근무표', 'duty_manager'); });
  env.asOwner((c) => {
    const owner = OWNER;
    const terms = c.readAll_('terms');
    const t1 = terms.find((t) => t.start_date === TERM1.start);
    // 운영 기간 4개: 없는 것만 더한다(여름·겨울방학, 2학기)
    const want = [['2027 여름방학', '방학', '2027-07-18', '2027-08-16'], ['2027 2학기', '학기', '2027-08-17', '2028-01-05'], ['2027 겨울방학', '방학', '2028-01-06', '2028-02-28']];
    const add = want.filter((w) => !terms.some((t) => t.start_date === w[2])).map((w) => ({ name: w[0], type: w[1], start_date: w[2], end_date: w[3], career_due: '', memo: '가짜 데이터' }));
    if (add.length) c.bulkAppend_('terms', add, owner);
    // 교사 8명(학사 교사)
    const teachers = [T, 'fake.teacher1@example.com', 'fake.teacher2@example.com', 'fake.teacher3@example.com'];
    for (let i = 4; i <= 7; i++) { const e = 'fake.teacher' + i + '@example.com'; c.addUser(e, '가짜교사' + i, 'hall_teacher'); teachers.push(e); }
    if (N > 30) {
      const big = c.buildFakeData_({ count: N, ownerEmail: owner });
      const newStudents = big.students.slice(30), ids = newStudents.map((s) => s.id);
      c.bulkAppend_('students', newStudents, owner);
      c.bulkAppend_('enrollments', big.enrollments.filter((e) => ids.indexOf(e.student_id) >= 0), owner);
      c.bulkAppend_('guardian_links', big.guardianLinks.filter((g) => ids.indexOf(g.student_id) >= 0), owner);
      // 학생 2번의 상태 변경 행(입실·조식·석식 등)을 새 학생마다 복제
      const tmpl = c.readAll_('status_changes').filter((r) => r.student_id === c.readAll_('students')[1].id && r.status !== '취소');
      const rows = [];
      ids.forEach((sid) => tmpl.forEach((r) => { const o = {}; Object.keys(r).forEach((k) => { if (k !== '_row' && k !== 'id' && !/^(created|updated)_/.test(k)) o[k] = r[k]; }); o.student_id = sid; rows.push(o); }));
      c.bulkAppend_('status_changes', rows, owner);
    }
    // SC_X=k: 상태 변경 기록을 k배로(1년 운영 뒤처럼 급식·입퇴실 변경이 쌓인 경우). 더한 행은 적용일이 앞선 같은 값이라 결과는 같다
    const x = Number(process.env.SC_X || 1);
    if (x > 1) {
      c.invalidate_('db', 'status_changes');
      const base = c.readAll_('status_changes').filter((r) => r.status !== '취소');
      const more = [];
      for (let k = 1; k < x; k++) base.forEach((r) => { const o = {}; Object.keys(r).forEach((f) => { if (f !== '_row' && f !== 'id' && !/^(created|updated)_/.test(f)) o[f] = r[f]; });
        o.effective_date = c.ymdAddDays_(String(r.effective_date).slice(0, 10) || '2026-08-17', -k); o.memo = '가짜 반복'; more.push(o); });
      c.bulkAppend_('status_changes', more, owner);
    }
    // 1학기 담당을 8명에게 고르게
    c.invalidate_('db', 'enrollments');
    c.readAll_('enrollments').filter((e) => e.term_id === t1.id).forEach((e, i) => {
      if (i % 8 >= 4) c.updateRecord_('enrollments', e.id, { teacher_email: teachers[i % 8] }, owner);
    });
    // 한 학기 기록: 학생마다 사전 특이사항 15일, 고정 일정 월마다 1행, 3명에 1명 OUT 1건
    c.invalidate_('db', 'students');
    const studs = c.readAll_('students').filter((s) => /^가짜/.test(String(s.memo)));
    const days = []; for (let d = TERM1.start; d < NOW.slice(0, 10); d = c.ymdAddDays_(d, 1)) if (c.ymdWeekday_ ? c.ymdWeekday_(d) % 7 !== 0 : true) days.push(d);
    const ex = [], fx = [], vio = [];
    const types = ['병결', '병지각', '가정사유(가족여행 포함)', '학원(보강 포함)', '미인정지각'];
    studs.forEach((s, i) => {
      for (let k = 0; k < 15; k++) {
        const d = days[(i * 7 + k * 5) % days.length];
        ex.push({ term_id: t1.id, group_id: 'g' + i + '-' + k, student_id: s.id, date: d, blocks: 'ALL', type: types[(i + k) % types.length], reason: '가짜', status: '확정',
          requested_by: T, requested_at: d + 'T09:00:00', confirmed_by: ATT, confirmed_at: d + 'T10:00:00', cancel_reason: '' });
      }
      ['2027-03', '2027-04', '2027-05', '2027-06'].forEach((m) => fx.push({ student_id: s.id, month: m, weekday: String(1 + (i % 4)), blocks: 'ALL', code: '학',
        submitted_at: m + '-01T09:00:00', parent_agreed_at: m + '-01T10:00:00', teacher_confirmed_at: m + '-02T09:00:00', status: '확정' }));
      if (i % 3 === 0) vio.push({ term_id: t1.id, student_id: s.id, occurred_at: days[i % days.length] + 'T21:00:00', rule_id: '', rule_name: '가짜 위반', memo: '', detected_by: T, entered_by: T,
        status: '유효', source: '수동', source_exception_id: '', cancel_reason: '' });
    });
    c.ensureTermTabs_ && c.ensureTermTabs_(t1.id);
    c.bulkAppend_(c.termSheetName_('exceptions', t1.id), ex, owner);
    c.bulkAppend_('fixed_schedules', fx, owner);
    c.bulkAppend_(c.termSheetName_('violations', t1.id), vio, owner);
  });
  return env;
}

/** getValues 횟수·읽은 칸 수 세기: 가짜 시트의 읽기 입구(_cellsGet)를 감싼다 */
function instrument(env) {
  const proto = Object.getPrototypeOf(env.file('db').getSheetByName('students'));
  const orig = proto._cellsGet, origSet = proto._cellsSet;
  const st = { reads: 0, cells: 0, writes: 0, tabs: {} };
  proto._cellsGet = function (r, c, nr, nc) { st.reads++; st.cells += nr * nc; st.tabs[this._name] = (st.tabs[this._name] || 0) + 1; return orig.call(this, r, c, nr, nc); };
  proto._cellsSet = function (r, c, v) { st.writes++; return origSet.call(this, r, c, v); };
  return st;
}

function main() {
  const env = build();
  const st = instrument(env);
  const sid = env.rows('students')[0].id, students = env.rows('students').length;
  const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5 + 1;
  const cases = [
    ['홈(관리자)', AD, 'getHomeData', ['admin']], ['홈(출결 담당)', ATT, 'getHomeData', ['attendance']], ['홈(학사 교사)', T, 'getHomeData', ['hall_teacher']],
    ['홈(담임)', HR, 'getHomeData', ['homeroom']], ['홈(근무표)', DUTY, 'getHomeData', ['duty_manager']], ['홈(학생)', ST, 'getHomeData', ['student']], ['홈(학부모)', PA, 'getHomeData', ['parent']],
    ['출석부 미리보기', ATT, 'getAttendanceSheet', ['2027-06-14']], ['출석부 PDF', ATT, 'getAttendanceSheetPdf', ['2027-06-14']],
    ['결과 격자(주, 한 반)', ATT, 'getResultGrid', [{ from: '2027-06-07', to: '2027-06-13' }]], ['결과 격자(월, 전체)', ATT, 'getResultGrid', [{ from: '2027-05-01', to: '2027-05-31', all: true }]],
    ['결과 합계(학기)', ATT, 'getResultTotals', [{ from: TERM1.start, to: '2027-06-14' }]],
    ['결과 격자(월, 전체) 학사 교사', T, 'getResultGrid', [{ from: '2027-05-01', to: '2027-05-31', all: true }]], ['결과 합계(학기) 학사 교사', T, 'getResultTotals', [{ from: TERM1.start, to: '2027-06-14' }]],
    ['식수 집계', AD, 'getMealCounts', ['2027-06-14']], ['식수 집계 PDF', AD, 'getMealCountsPdf', ['2027-06-14']], ['식수 집계 xlsx', AD, 'getMealCountsXlsx', ['2027-06-14']],
    ['타임라인(학생 1명)', AD, 'getStudentTimeline', [sid]], ['타임라인 학생 고르기', AD, 'getTimelineRoster', []],
    ['포털 홈(학생)', ST, 'getPortalHome', []], ['포털 홈(학부모)', PA, 'getPortalHome', []], ['포털 학생(월)', PA, 'getPortalStudent', [sid, '2027-06']],
    ['받은 일(관리자)', AD, 'getInbox', []], ['사전 특이사항 목록', ATT, 'listExceptions', [{}]], ['OUT 목록', AD, 'listOuts', [{}]],
    ['근무 월', DUTY, 'getDutyMonth', ['2027-06']], ['일정 월', AD, 'getScheduleData', ['2027-06']]
  ];
  const out = [];
  for (const [label, who, fn, args] of cases) {
    let note = '', ms = Infinity;
    for (let k = 0; k < 3; k++) {   // 첫 실행은 코드 준비 시간이 섞이므로 세 번 중 가장 짧은 시간
      st.reads = 0; st.cells = 0; st.writes = 0; st.tabs = {};
      const t0 = process.hrtime.bigint();
      try { const r = env.call(who, fn, ...args); if (r && r.ok === false) note = '응답 ok:false ' + JSON.stringify(r.error || r.errors || r.reason || '').slice(0, 60); }
      catch (e) { note = '오류: ' + e.message.slice(0, 70); }
      ms = Math.min(ms, Number(process.hrtime.bigint() - t0) / 1e6);
    }
    const top = Object.entries(st.tabs).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k.replace(/_[0-9a-f]{8}$/, '_기간') + '×' + v).join(', ');
    out.push({ label, fn, reads: st.reads, cells: st.cells, writes: st.writes, ms: Math.round(ms), top, note });
  }
  const rowsOf = (t) => env.rows(t).length;
  console.log(`학생 ${students}명 · 기간 ${rowsOf('terms')}개 · status_changes ${rowsOf('status_changes')}행 · fixed_schedules ${rowsOf('fixed_schedules')}행 · now ${NOW}\n`);
  console.log('| 화면(함수) | 시트 읽기 횟수 | 읽은 칸 | 시트 쓰기 | Node ms(3회 중 최소) | 많이 읽은 탭 | 비고 |');
  console.log('|---|---:|---:|---:|---:|---|---|');
  out.forEach((o) => console.log(`| ${o.label} (\`${o.fn}\`) | ${o.reads} | ${o.cells} | ${o.writes} | ${o.ms} | ${o.top} | ${o.note} |`));
}
if (require.main === module) main();
module.exports = { build, instrument };
