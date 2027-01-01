/**
 * F0 자습 일정·블록(C4). PRD 3.3. 날짜·블록 계산은 RULES의 resolveDayPlan_·validateBlocks_·pickDaySchedule_을 부른다.
 *
 * - 요일 유형별 출석 블록(blocks 탭) 편집. 관리자만.
 * - 날짜별 일정(day_schedules 탭): 운영 안 함·시작·종료·요일 유형·메모. 관리자만.
 * - 지우지 않는다: 바꾸거나 되돌릴 때 이전 행의 status를 '취소'로 바꾸고(updateRecord_ → audit_log) 새 행을 쓴다.
 * - 보기(달력·미리보기)는 교사 역할 모두.
 *
 * 순수 함수(cal…)는 tests/features/schedule.test.js가 검사한다.
 * ASSUMPTION: 날짜가 어떤 운영 기간에도 속하지 않으면 '학기' 블록을 쓴다.
 * ASSUMPTION: 블록은 시작 시각 순으로 저장하고 순서(seq)는 1부터 다시 매긴다(R1 resolveDayPlan_과 같은 방식).
 */

var CAL_MAX_BLOCKS = 8;
var CAL_BASE_DAY_TYPES = ['mon_thu', 'fri', 'sat', 'sun', 'holiday'];
/**
 * 휴일(공휴일·재량휴업일, 결정 72) 기본 틀: 09:00~21:50. 오전은 토요일 블록, 오후·저녁은 일요일 블록(마지막 블록 20:30–21:50).
 * blocks 탭에는 넣어 두지 않았다(이미 운영 중인 시트의 기본 블록과 섞지 않기 위해). 관리자가 블록 편집에서 '휴일'을 고르면 이 값이 채워져 있고 저장하면 생긴다.
 */
var CAL_HOLIDAY_DEFAULT = { start: '09:00', end: '21:50' };
var CAL_HOLIDAY_BLOCKS = [['09:00', '12:00'], ['14:00', '15:30'], ['15:30', '17:00'], ['19:00', '20:30'], ['20:30', '21:50']];
var CAL_DAY_TYPE_KO = { mon_thu: '월~목', fri: '금', sat: '토', sun: '일', holiday: '휴일' };
var CAL_DAY_TYPE_RE = /^[a-z0-9_]{1,20}$/;
var CAL_MEMO_MAX = 100;

/** 그 날짜의 운영 기간 → resolveDayPlan_의 {termType:'학기'|'방학', termId}. 겹치면 나중에 시작한 기간, 없으면 '학기'(가정). */
function calTermOn_(terms, ymd) {
  var hit = null;
  (terms || []).forEach(function (t) {
    if (!t.start_date || !t.end_date || ymd < t.start_date || ymd > t.end_date) return;
    if (!hit || t.start_date >= hit.start_date) hit = t;
  });
  return { termType: hit && hit.type === '방학' ? '방학' : '학기', termId: hit ? String(hit.id) : '' };
}

/** settings 행 → resolveDayPlan_의 defaults. 빈 키는 PRD 3.3 기본값. */
function calDefaults_(settingsRows) {
  var kv = {};
  (settingsRows || []).forEach(function (r) { kv[String(r.key || '').trim()] = String(r.value || '').trim(); });
  var pick = function (prefix, s, e) { return { start: kv[prefix + '.start'] || s, end: kv[prefix + '.end'] || e }; };
  return {
    mon_thu: pick('study.weekday', '18:30', '23:50'),
    fri: pick('study.fri', '18:30', '23:00'),
    sat: pick('study.sat', '09:00', '17:00'),
    sun: pick('study.sun', '14:00', '22:00'),
    holiday: pick('study.holiday', CAL_HOLIDAY_DEFAULT.start, CAL_HOLIDAY_DEFAULT.end)
  };
}

/**
 * 날짜별 일정 입력 검사.
 * @param {Object} input {date, operating:boolean, start, end, day_type, memo}
 * @param {string[]} knownDayTypes 블록이 있는 요일 유형(특별 코드 포함)
 * @return {{ok:boolean, errors:{field:string,message:string}[], record:Object}}
 */
function calValidateDay_(input, knownDayTypes) {
  input = input || {};
  var errors = [];
  var add = function (field, message) { errors.push({ field: field, message: message }); };
  var date = String(input.date || '').trim();
  if (!ymdIsValid_(date)) add('date', '날짜를 yyyy-MM-dd 형식으로 골라 주세요.');
  var operating = input.operating === true || input.operating === 'TRUE';
  var start = String(input.start || '').trim();
  var end = String(input.end || '').trim();
  var startHm = start ? schedNormHm_(start) : '';
  var endHm = end ? schedNormHm_(end) : '';
  if (start && (!startHm || startHm === '24:00')) add('start', '시작 시각을 18:00처럼 24시간제로 적어 주세요.');
  if (end && !endHm) add('end', '종료 시각을 22:00처럼 24시간제로 적어 주세요(자정은 24:00).');
  var startOk = !start || (startHm && startHm !== '24:00');
  if (operating && startOk && startHm && endHm && hmToMin_(startHm) >= hmToMin_(endHm)) {
    add('end', '종료가 시작보다 앞입니다. 종료를 시작 이후로 고쳐 주세요.');
  }
  var dayType = String(input.day_type || '').trim();
  var allowed = CAL_BASE_DAY_TYPES.concat(knownDayTypes || []);
  if (dayType && allowed.indexOf(dayType) < 0) add('day_type', '목록에 없는 요일 유형입니다. 목록에서 골라 주세요.');
  var memo = String(input.memo || '').trim();
  if (memo.length > CAL_MEMO_MAX) add('memo', '메모는 ' + CAL_MEMO_MAX + '자 안으로 적어 주세요.');
  if (!operating && (start || end || dayType)) {
    // 운영 안 함인데 시각·유형을 넣어도 의미가 없으므로 비운다
    startHm = ''; endHm = ''; dayType = '';
  }
  if (!errors.length && operating && !startHm && !endHm && !dayType && !memo) {
    add('operating', '바꿀 내용이 없습니다. 기본으로 되돌리려면 "기본으로 되돌리기"를 눌러 주세요.');
  }
  return {
    ok: errors.length === 0, errors: errors,
    record: { date: date, operating: operating ? 'TRUE' : 'FALSE', start: startHm || '', end: endHm || '',
      day_type: dayType, memo: memo, status: '유효' }
  };
}

/**
 * 한 (기간 유형, 요일 유형)의 블록을 새 목록으로 바꾸는 계획.
 * incoming: [{start, end}] (순서는 시작 시각 순으로 다시 정하고 라벨은 시각에서 계산한다). existing: 같은 묶음의 지금 유효한 행.
 * @return {{ok:boolean, errors:{index:number,message:string}[], keep:Object[], cancel:Object[], create:Object[]}}
 */
function calBlocksDiff_(termType, dayType, incoming, existing, termId) {
  var errors = [];
  var list = (incoming || []).map(function (b, i) {
    return { i: i, start: schedNormHm_(b && b.start), end: schedNormHm_(b && b.end) };
  });
  if (!list.length) return { ok: false, errors: [{ index: 0, message: '블록이 하나도 없습니다. 최소 한 개는 필요합니다.' }], keep: [], cancel: [], create: [] };
  if (list.length > CAL_MAX_BLOCKS) {
    return { ok: false, errors: [{ index: 0, message: '블록은 ' + CAL_MAX_BLOCKS + '개까지 만들 수 있습니다.' }], keep: [], cancel: [], create: [] };
  }
  list.forEach(function (b) {
    if (!b.start || !b.end) errors.push({ index: b.i, message: '시각을 18:00처럼 24시간제로 적어 주세요.' });
  });
  if (errors.length) return { ok: false, errors: errors, keep: [], cancel: [], create: [] };
  list.sort(function (a, b) { return hmToMin_(a.start) - hmToMin_(b.start) || a.i - b.i; });
  var rows = list.map(function (b, k) {
    // 라벨은 시각에서 계산한다(시각만 바꿨을 때 예전 라벨이 남지 않도록)
    return { term_type: termType, term_id: termId || '', day_type: dayType, seq: String(k + 1), start: b.start, end: b.end,
      label: schedBlockLabel_(b.start, b.end), status: '유효' };
  });
  validateBlocks_(rows).forEach(function (e) { errors.push({ index: list[e.index].i, message: e.message }); });
  if (errors.length) return { ok: false, errors: errors, keep: [], cancel: [], create: [] };

  var keep = [], create = [];
  var left = (existing || []).slice();
  rows.forEach(function (r) {
    var at = -1;
    for (var j = 0; j < left.length; j++) {
      var e = left[j];
      if (String(e.seq) === r.seq && schedNormHm_(e.start) === r.start && schedNormHm_(e.end) === r.end &&
          (String(e.label || '').trim() === r.label || String(e.label || '').trim() === '')) { at = j; break; }
    }
    if (at >= 0) { keep.push(left.splice(at, 1)[0]); } else { create.push(r); }
  });
  return { ok: true, errors: [], keep: keep, cancel: left, create: create };
}

/** 한 달의 날짜별 요약(달력 목록용). resolveDayPlan_ 결과를 화면용으로 줄인 것. */
function calMonthPlans_(month, ctx) {
  var first = month + '-01';
  var days = [];
  var d = first;
  while (d.slice(0, 7) === month) {
    var ds = pickDaySchedule_(ctx.daySchedules, d);
    var on = calTermOn_(ctx.terms, d), planOf = function (row) { return resolveDayPlan_(d, Object.assign({ daySchedule: row, blocks: ctx.blocks, defaults: ctx.defaults }, on)); };
    var plan = planOf(ds);
    var base = ds && (ds.start || ds.end) ? planOf(Object.assign({}, ds, { start: '', end: '' })) : plan;   // 시각 칸을 비웠을 때 쓰일 시각(방학은 방학 블록)
    days.push({
      date: d, weekdayKo: ymdWeekdayKo_(d), dayType: plan.dayType, operating: plan.operating,
      start: plan.start, end: plan.end, baseStart: base.start, baseEnd: base.end, blockLabels: plan.blocks.map(function (b) { return b.label; }),
      memo: plan.memo, overridden: !!ds, warnings: plan.warnings, termType: on.termType,
      override: ds ? { operating: ds.operating, start: ds.start || '', end: ds.end || '', day_type: ds.day_type || '' } : null
    });
    d = ymdAddDays_(d, 1);
  }
  return days;
}

/* ───────────── 읽기 도우미 ───────────── */

function calLoadCtx_() {
  return {
    terms: readAll_('terms'),
    daySchedules: readAll_('day_schedules'),
    blocks: readAll_('blocks'),
    defaults: calDefaults_(readAll_('settings', 'config'))
  };
}

function calKnownDayTypes_(blocks) {
  var seen = {};
  blocks.forEach(function (b) { if (String(b.status || '').trim() !== '취소' && b.day_type) seen[String(b.day_type).trim()] = true; });
  return Object.keys(seen);
}

/* ───────────── 방학 블록 안내(C59, 결정 112) ───────────── */

/**
 * 순수: 규칙(vacationBlockGaps_)이 준 '방학 블록이 없는 요일 유형'에서, 그 방학에 남은 그 요일 날짜가 모두 '운영 안 함'(또는 남은 날이 없음)인 것을 뺀다 —
 * 빌려 쓸 학기 시간이 쓰일 날이 없으니 알릴 필요가 없다. holiday 같은 다른 유형은 날짜별 일정으로 그 유형을 정한 날이 있을 때만 남는다.
 * gaps = vacationBlockGaps_ 결과, daySchedules = day_schedules 행, ymd = 오늘. → 빠진 유형이 남은 방학만(missing 줄인 사본)
 */
function calVacFilter_(gaps, daySchedules, ymd) {
  var out = [];
  (gaps || []).forEach(function (g) {
    var from = g.start_date > ymd ? g.start_date : ymd;
    var missing = g.missing.filter(function (m) {
      var running = 0;
      for (var x = from, i = 0; x <= g.end_date && i < 400; x = ymdAddDays_(x, 1), i++) {
        var ds = pickDaySchedule_(daySchedules, x);
        var dt = (ds && ruleStr_(ds.day_type)) || baseDayType_(x);
        if (dt === m.dayType && (!ds || schedOperatingParse_(ds.operating).value)) running++;
      }
      return running > 0;
    });
    if (missing.length) out.push({ termId: g.termId, name: g.name, start_date: g.start_date, end_date: g.end_date, missing: missing });
  });
  return out;
}

/**
 * 관리자 안내용: 지금이거나 60일 안에 시작하는 방학 중 방학 블록이 없는 요일이 있는 것(읽기만).
 * 방학이 그 기간에 없으면 terms만 읽고 끝낸다(blocks·day_schedules를 읽지 않는다 — 홈 읽기 횟수가 늘지 않게).
 * → [{termId, name, startKo, ongoing, missing:[{dayType, label}], text}]
 */
function calVacationGaps_(ymd) {
  var terms = readAll_('terms'), horizon = ymdAddDays_(ymd, 60);
  var near = terms.some(function (t) { return ruleStr_(t.type) === '방학' && ruleStr_(t.end_date) >= ymd && ruleStr_(t.start_date) <= horizon; });
  if (!near) return [];
  var gaps = calVacFilter_(vacationBlockGaps_(terms, readAll_('blocks'), ymd), readAll_('day_schedules'), ymd);
  return gaps.map(function (g) {
    var ongoing = g.start_date <= ymd, startKo = ymdKo_(g.start_date).replace(/\(.\)$/, '');
    var days = g.missing.map(function (m) { return m.label; }).join('·');
    return { termId: g.termId, name: g.name, startKo: startKo, ongoing: ongoing, missing: g.missing,
      text: g.name + '(' + (ongoing ? '지금 진행 중' : startKo + ' 시작') + ')의 자습 시간을 아직 넣지 않았습니다(' + days + '). 넣지 않으면 학기 시간으로 출석부가 나옵니다.' };
  });
}

/* ───────────── 화면이 최신인가 확인(token) ───────────── */

var CAL_STALE_MSG = '다른 선생님이 먼저 바꿨습니다. 새로 불러온 뒤 다시 해 주세요.';

/** 살아 있는 행들의 표: 각 행 id|updated_at을 정렬해 이은 글(없으면 ''). 행이 취소·추가·수정되면 바뀐다 */
function calRowsToken_(rows) {
  return rows.map(function (r) { return r.id + '|' + (r.updated_at || ''); }).sort().join(';');
}

/** 블록 행이 속한 기간(결정 113): 학기 블록은 '학기'(공통), 방학 블록은 그 방학의 id */
function calBlockPeriod_(b) { return String(b.term_type).trim() === '방학' ? ruleStr_(b.term_id) : '학기'; }

/** (기간, 요일 유형)의 살아 있는 블록 행. 기간 = calBlockPeriod_ */
function calBlockGroupRows_(blocks, period, dt) {
  return blocks.filter(function (b) {
    return String(b.status || '').trim() !== '취소' && calBlockPeriod_(b) === period && String(b.day_type).trim() === dt;
  });
}

/** 그 날짜의 살아 있는 날짜별 일정 행 */
function calDayRows_(rows, date) {
  return rows.filter(function (r) { return String(r.status || '').trim() !== '취소' && String(r.date).trim() === date; });
}

/* ───────────── 화면에서 부르는 서버 함수 ───────────── */

/**
 * 달력(한 달)과 블록 목록. month 'yyyy-MM'. 비우면 이번 달.
 */
function getScheduleData(month) {
  var user = requirePermission_('schedule.view');
  var m = String(month || '').trim() || today_().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(m) || !ymdIsValid_(m + '-01')) throw new Error('달을 yyyy-MM 형식으로 골라 주세요.');
  var ctx = calLoadCtx_();
  var groups = {};
  ctx.blocks.forEach(function (b) {
    if (String(b.status || '').trim() === '취소') return;
    var key = calBlockPeriod_(b) + '|' + b.day_type;
    (groups[key] = groups[key] || []).push({ seq: b.seq, start: schedNormHm_(b.start) || b.start, end: schedNormHm_(b.end) || b.end, label: b.label || '' });
  });
  Object.keys(groups).forEach(function (k) { groups[k].sort(function (a, b) { return +a.seq - +b.seq; }); });
  // 화면이 본 값의 표: 저장할 때 보내면 서버가 락 안에서 지금과 비교한다(다른 관리자가 먼저 바꿨으면 {stale:true})
  var blockTokens = {}, dayTokens = {};
  Object.keys(groups).forEach(function (k) { var p = k.split('|'); blockTokens[k] = calRowsToken_(calBlockGroupRows_(ctx.blocks, p[0], p[1])); });
  calMonthPlans_(m, ctx).forEach(function (d) { dayTokens[d.date] = calRowsToken_(calDayRows_(ctx.daySchedules, d.date)); });
  return {
    month: m, today: today_(), blockTokens: blockTokens, dayTokens: dayTokens,
    canEdit: hasAnyAllowedRole_(user.roles, permissions_()['schedule.edit'].roles),
    days: calMonthPlans_(m, ctx),
    blockGroups: groups,
    vacations: ctx.terms.filter(function (t) { return t.type === '방학' && String(t.end_date) >= today_(); }).sort(function (a, b) { return a.start_date < b.start_date ? -1 : 1; })
      .map(function (t) { return { id: t.id, name: t.name }; }),   // 블록을 넣을 수 있는 방학(끝난 방학은 지난 출석부가 바뀌므로 뺀다)
    dayTypeNames: CAL_DAY_TYPE_KO,
    vacationGaps: hasAnyAllowedRole_(user.roles, permissions_()['schedule.edit'].roles) ? calVacationGaps_(today_()) : [],   // 관리자에게만(결정 112, C59)
    suggestedBlocks: { '학기|holiday': CAL_HOLIDAY_BLOCKS.map(function (b) { return { start: b[0], end: b[1] }; }) },
    dayTypes: CAL_BASE_DAY_TYPES.concat(calKnownDayTypes_(ctx.blocks).filter(function (t) { return CAL_BASE_DAY_TYPES.indexOf(t) < 0; })),
    defaults: ctx.defaults
  };
}

/**
 * (기간, 요일 유형)의 블록을 통째로 바꾼다. 관리자만. period = '학기'(모든 학기 공통) 또는 방학 운영 기간의 id(결정 113). 끝난 방학은 지난 출석부가 바뀌므로 거부.
 * @param {Object[]} blocks [{start, end}]
 * @param {string} token getScheduleData의 blockTokens[기간|요일유형]. 락 안에서 지금과 다르면 {ok:false, stale:true}(다른 관리자가 먼저 바꿈).
 */
function saveBlocks(period, dayType, blocks, token) {
  var user = requirePermission_('schedule.edit');
  var pd = String(period || '').trim();
  var dt = String(dayType || '').trim();
  if (!CAL_DAY_TYPE_RE.test(dt)) throw new Error('요일 유형을 목록에서 골라 주세요.');
  return withLock_(function () {
    invalidate_('db', 'blocks');
    invalidate_('db', 'terms');
    var vac = pd !== '학기' ? findById_('terms', pd) : null;
    if (pd !== '학기' && (!vac || vac.type !== '방학')) throw new Error('학기 또는 방학 하나를 골라 주세요.');
    if (vac && String(vac.end_date) < today_()) throw new Error('끝난 방학의 자습 시간은 바꿀 수 없습니다.');
    var existing = calBlockGroupRows_(readAll_('blocks'), pd, dt);
    if (typeof token !== 'string' || token !== calRowsToken_(existing)) return { ok: false, stale: true, error: CAL_STALE_MSG };
    var plan = calBlocksDiff_(vac ? '방학' : '학기', dt, blocks, existing, vac ? vac.id : '');
    if (!plan.ok) return { ok: false, errors: plan.errors };
    plan.cancel.forEach(function (r) { updateRecord_('blocks', r.id, { status: '취소' }, user.email); });
    plan.create.forEach(function (r) { appendRecord_('blocks', r, user.email); });
    return { ok: true, kept: plan.keep.length, cancelled: plan.cancel.length, created: plan.create.length };
  });
}

/**
 * 날짜별 일정을 새로 정한다(그 날짜의 이전 유효 행은 '취소'). 관리자만.
 * 운영 안 함이 되는 날에 살아 있는 근무 칸은 취소한다(결정 54): 칸이 있으면 먼저 {ok:false, needsConfirm:true, warnings, confirmIds}를 돌려주고,
 * 확인창이 본 칸 id를 input.confirmIds로 다시 보내면 저장과 함께 칸을 '취소'로 바꾼다. 이미 운영 안 함인 날을 다시 저장해도 남은 칸을 정리한다.
 */
function saveDaySchedule(input) {
  var user = requirePermission_('schedule.edit');
  return withLock_(function () {
    invalidate_('db', 'blocks');
    invalidate_('db', 'day_schedules');
    invalidate_('db', 'duty_slots');
    invalidate_('db', 'users');
    var check = calValidateDay_(input, calKnownDayTypes_(readAll_('blocks')));
    if (!check.ok) return { ok: false, errors: check.errors };
    // 화면이 본 그 날짜의 일정(input.token = getScheduleData의 dayTokens[날짜])이 지금과 같아야 한다
    if (typeof (input && input.token) !== 'string' || input.token !== calRowsToken_(calDayRows_(readAll_('day_schedules'), check.record.date))) return { ok: false, stale: true, error: CAL_STALE_MSG };
    var chk = check.record.operating === 'FALSE' ? dtyCancelCheck_(check.record.date, input) : { rows: [], resp: null };
    if (chk.resp) return chk.resp;
    calCancelDay_(check.record.date, user.email);
    appendRecord_('day_schedules', check.record, user.email);
    dtyCancelSlots_(chk.rows, user.email);
    return { ok: true, canceledSlots: chk.rows.length };
  });
}

/** 그 날짜를 기본으로 되돌린다(유효 행을 '취소'). 관리자만. 기본은 늘 운영이라 근무 칸은 건드리지 않는다. */
function cancelDaySchedule(date) {
  var user = requirePermission_('schedule.edit');
  var d = String(date || '').trim();
  if (!ymdIsValid_(d)) throw new Error('날짜를 yyyy-MM-dd 형식으로 골라 주세요.');
  return withLock_(function () {
    invalidate_('db', 'day_schedules');
    return { ok: true, cancelled: calCancelDay_(d, user.email) };
  });
}

/** 그 날짜의 유효 행을 모두 '취소'로. 락 안에서 부른다. 취소한 행 수. */
function calCancelDay_(date, email) {
  var rows = readAll_('day_schedules').filter(function (r) {
    return String(r.date).trim() === date && String(r.status || '').trim() !== '취소';
  });
  rows.forEach(function (r) { updateRecord_('day_schedules', r.id, { status: '취소' }, email); });
  return rows.length;
}
