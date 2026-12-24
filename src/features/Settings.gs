/**
 * C54 설정 화면(관리자만, 8단계). settings 탭(설정 스프레드시트)의 값을 고친다. 키를 만들거나 없애지 않는다(값 바꾸기만).
 * - getSettings(): 묶음·이름·설명·지금 값·기본값·누가 언제 바꿨는지
 * - previewSetting(key, value): 검사 + 경고(쓰이고 있는 값을 뺄 때 건수). 쓰지 않는다.
 * - saveSetting(key, value, expect): 락 안에서 다시 읽고 다시 검사한 뒤 updateRecord_(audit_log 전후 값)로 저장. 화면이 본 값(expect.current)과 지금이 다르면 stale.
 * ASSUMPTION: 검사·화면 이름·묶음은 R32(SettingRules)가 오기 전까지 이 파일의 setMeta_·setCheck_ 한 곳에 둔다. R32가 오면 setCheck_를 settingCheck_로 바꾼다.
 * ASSUMPTION: 쓰이고 있는 값 건수는 이번 기간 탭(없으면 건너뜀)과 한 장짜리 탭(일정·상담일지)만 센다 — 지난 기간 탭은 훑지 않는다.
 */
var SET_APPLY_NOTE = '저장했습니다. 화면을 새로 불러올 때부터 바뀐 값이 쓰입니다.';
var SET_DAY_TYPES = ['mon_thu', 'fri', 'sat', 'sun'];   // ASSUMPTION: AttendanceRules의 요일 유형(특별 유형은 달력 요일 기본 유형으로 판정한다)
var SET_TEXT_MAX = 40;
var SET_GROUP_ORDER = ['자습 시간', '급식', '특이사항', '출석부·인쇄', '시간표 제출', '고르는 목록'];

/** 키 → {group, label, kind, uses}. kind: time·day·endday·list·pairs·text. 26개 키 전부(Schema.gs DEFAULT_SETTINGS와 같은 키) */
function setMeta_() {
  var M = {};
  var add = function (key, group, label, kind, uses, extra) { M[key] = Object.assign({ key: key, group: group, label: label, kind: kind, uses: uses }, extra || {}); };
  add('study.weekday.start', '자습 시간', '월~목 시작', 'time', '출석부·일정 화면의 평일 자습 시작');
  add('study.weekday.end', '자습 시간', '월~목 종료', 'time', '출석부·일정 화면의 평일 자습 종료', { after: 'study.weekday.start' });
  add('study.fri.start', '자습 시간', '금요일 시작', 'time', '출석부·일정 화면의 금요일 자습 시작');
  add('study.fri.end', '자습 시간', '금요일 종료', 'time', '출석부·일정 화면의 금요일 자습 종료', { after: 'study.fri.start' });
  add('study.sat.start', '자습 시간', '토요일 시작', 'time', '출석부·일정 화면의 토요일 자습 시작');
  add('study.sat.end', '자습 시간', '토요일 종료', 'time', '출석부·일정 화면의 토요일 자습 종료', { after: 'study.sat.start' });
  add('study.sun.start', '자습 시간', '일요일 시작', 'time', '출석부·일정 화면의 일요일 자습 시작');
  add('study.sun.end', '자습 시간', '일요일 종료', 'time', '출석부·일정 화면의 일요일 자습 종료', { after: 'study.sun.start' });
  add('meal.morning_cutoff', '급식', '당일 적용 마감 시각', 'time', '급식 실시·일반 석식 변경 신청이 당일/다음 날로 갈리는 시각');
  add('exception.types', '특이사항', '특이사항 유형', 'list', '사전 특이사항 등록 화면의 유형 목록', { usedIn: 'exceptions' });
  add('exception.auto_out_types', '특이사항', '자동 1OUT 유형', 'list', '기록하면 바로 1OUT이 되는 유형(특이사항 유형 안에서 고른다)');
  add('exception.type_short', '특이사항', '출석부 약어', 'pairs', '출석부 칸에 쓰는 유형 약어(유형:약어)');
  add('attendance.legend', '출석부·인쇄', '범례', 'text', '출석부 범례 줄', { max: 120 });
  add('attendance.end_type_day_types', '출석부·인쇄', '23:00 종료 표시 요일 유형', 'daytypes', '23:00 종료 표시를 하는 요일 유형');
  add('attendance.end_label', '출석부·인쇄', '정상 종료 표기', 'text', '23:00 종료 학생의 마지막 블록 표시');
  add('print.title', '출석부·인쇄', '출석부 제목', 'text', '출력 출석부 머리말');
  add('print.vacant_label', '출석부·인쇄', '빈 좌석 표기', 'text', '출력 출석부의 빈 좌석 칸');
  add('event.kinds', '고르는 목록', '일정 종류', 'list', '월별 일정 등록 화면의 종류 목록', { usedIn: 'events' });
  add('timetable.submit_start_day', '시간표 제출', '제출 시작일', 'day', '매월 시간표 제출 기간의 시작일');
  add('timetable.submit_end_day', '시간표 제출', '제출 마감', 'endday', "매월 시간표 제출 기간의 마감('last' = 말일)");
  add('counsel.types', '고르는 목록', '상담 유형', 'list', '상담일지 상담 유형(2OUT 학부모 면담은 예약어라 넣을 수 없다)', { usedIn: 'counsel' });
  add('facility.names', '고르는 목록', '시설 이름', 'list', '시설 사용 일지의 시설 목록', { usedIn: 'facility' });
  return M;
}

function setDefaultOf_(key) {
  var v = '';
  DEFAULT_SETTINGS.forEach(function (s) { if (s[0] === key) v = s[1]; });
  return v;
}

function setDescriptionOf_(key) {
  var v = '';
  DEFAULT_SETTINGS.forEach(function (s) { if (s[0] === key) v = s[2]; });
  return v;
}

function setSplit_(text) {
  var out = [];
  String(text === undefined || text === null ? '' : text).split(',').forEach(function (x) { x = x.trim(); if (x) out.push(x); });
  return out;
}

function setHm_(t) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(t));
  return m && +m[1] <= 23 && +m[2] <= 59 ? (('0' + m[1]).slice(-2) + ':' + m[2]) : '';
}

/** 지금 저장된 값(행이 없거나 비면 기본값) → {row, value, isDefault} */
function setCurrent_(key, rows) {
  var row = (rows || []).filter(function (r) { return String(r.key || '').trim() === key; })[0];
  var raw = row ? String(row.value === undefined || row.value === null ? '' : row.value) : '';
  var empty = raw.trim() === '';
  return { row: row || null, value: empty ? setDefaultOf_(key) : raw, isDefault: empty };
}

/**
 * 검사(순수) — 키마다 종류별로 값을 검사하고 정리한다. R32가 오면 settingCheck_로 바꾼다.
 * ctx = {rows:[settings 행], usage:function(key, removedValues) → {값: 건수}} (usage는 경고 계산용, 없으면 건너뜀)
 * → {ok, errors:[문구], warnings:[문구], value:정리된 값, removed:[빠지는 값]}
 */
function setCheck_(key, value, ctx) {
  var meta = setMeta_()[key];
  var out = { ok: false, errors: [], warnings: [], value: '', removed: [] };
  if (!meta) { out.errors.push('바꿀 수 없는 설정입니다.'); return out; }
  ctx = ctx || {};
  var raw = String(value === undefined || value === null ? '' : value).trim();
  var cur = setCurrent_(key, ctx.rows).value;
  var err = function (m) { out.errors.push(m); };
  if (!raw) { err('값을 비울 수 없습니다. 기본값을 쓰려면 [기본값으로]를 누르세요.'); return out; }
  if (raw.length > 600) { err('너무 깁니다(600자 안).'); return out; }
  var val = raw;
  if (meta.kind === 'time') {
    val = setHm_(raw);
    if (!val) { err('시각을 "18:30"처럼 시:분으로 적어 주세요.'); return out; }
    if (meta.after) {
      var start = setHm_(setCurrent_(meta.after, ctx.rows).value);
      if (start && val <= start) err('종료 시각은 시작 시각(' + start + ')보다 늦어야 합니다.');
    }
    // 시작 시각을 종료 시각보다 늦추는 변경도 막는다(짝 키는 아래 pair 표)
    var pair = { 'study.weekday.start': 'study.weekday.end', 'study.fri.start': 'study.fri.end', 'study.sat.start': 'study.sat.end', 'study.sun.start': 'study.sun.end' }[key];
    if (pair) { var end = setHm_(setCurrent_(pair, ctx.rows).value); if (end && val >= end) err('시작 시각은 종료 시각(' + end + ')보다 빨라야 합니다.'); }
  } else if (meta.kind === 'day') {
    if (!/^\d{1,2}$/.test(raw) || +raw < 1 || +raw > 28) { err('1부터 28까지의 숫자로 적어 주세요. 29~31일은 없는 달이 있어 쓸 수 없습니다.'); return out; }
    val = String(+raw);
  } else if (meta.kind === 'endday') {
    if (raw !== 'last' && (!/^\d{1,2}$/.test(raw) || +raw < 1 || +raw > 28)) { err("말일 또는 1부터 28까지의 숫자로 적어 주세요."); return out; }
    val = raw === 'last' ? 'last' : String(+raw);
  } else if (meta.kind === 'text') {
    var max = meta.max || SET_TEXT_MAX;
    if (raw.length > max) err(max + '자 안으로 적어 주세요.');
    val = raw;
  } else {
    var items = setSplit_(raw);
    if (!items.length) { err('하나 이상 적어 주세요.'); return out; }
    var seen = {};
    items.forEach(function (x) { if (seen[x]) err('두 번 들어 있는 항목이 있습니다: ' + x); seen[x] = true; });
    if (meta.kind === 'daytypes') items.forEach(function (x) { if (SET_DAY_TYPES.indexOf(x) < 0) err('요일 유형이 아닙니다: ' + x + ' (쓸 수 있는 값: ' + SET_DAY_TYPES.join('·') + ')'); });
    if (key === 'counsel.types' && items.indexOf(CNS_TYPE_OUT2) >= 0) err('예약어라 넣을 수 없습니다: ' + CNS_TYPE_OUT2 + ' (OUT 화면에서만 기록합니다)');
    if (key === 'exception.auto_out_types') {
      var types = setSplit_(setCurrent_('exception.types', ctx.rows).value);
      items.forEach(function (x) { if (types.indexOf(x) < 0) err('특이사항 유형에 없는 항목입니다: ' + x + ' (먼저 유형 목록에 넣어 주세요)'); });
    }
    if (meta.kind === 'pairs') {
      var types2 = setSplit_(setCurrent_('exception.types', ctx.rows).value);
      var shorts = {};
      items.forEach(function (x) {
        var i = x.lastIndexOf(':');
        if (i <= 0 || i === x.length - 1) { err('유형:약어 모양이 아닙니다: ' + x); return; }
        var t = x.slice(0, i).trim(), s = x.slice(i + 1).trim();
        if (types2.indexOf(t) < 0) err('특이사항 유형에 없는 항목입니다: ' + t);
        if (s.length > 6) err('약어는 6자 안으로 적어 주세요: ' + s);
        shorts[t] = true;
      });
    }
    val = items.join(',');
    // 빠지는 값 — 목록 키이고 지금 값보다 줄어들 때만
    if (key !== 'exception.type_short' && meta.kind === 'list') {
      out.removed = setSplit_(cur).filter(function (x) { return items.indexOf(x) < 0; });
      if (out.removed.length && ctx.usage && meta.usedIn) {
        var counts = ctx.usage(key, out.removed) || {};
        out.removed.forEach(function (x) {
          if (counts[x]) out.warnings.push("'" + x + "' " + counts[x] + '건에 이미 쓰였습니다. 목록에서 빼도 기록은 남지만 새로 고를 수는 없습니다.');
        });
      }
      if (key === 'exception.types' && out.removed.length) {
        var auto = setSplit_(setCurrent_('exception.auto_out_types', ctx.rows).value).filter(function (x) { return out.removed.indexOf(x) >= 0; });
        auto.forEach(function (x) { err("'" + x + "'은 뺄 수 없습니다. '자동 1OUT 유형'에 들어 있습니다. 먼저 거기에서 빼 주세요."); });
      }
      if (key === 'exception.types') {
        var shortMap = {};
        setSplit_(setCurrent_('exception.type_short', ctx.rows).value).forEach(function (x) { var i = x.lastIndexOf(':'); if (i > 0) shortMap[x.slice(0, i).trim()] = true; });
        items.forEach(function (x) { if (!shortMap[x] && cur.split(',').map(function (y) { return y.trim(); }).indexOf(x) < 0) out.warnings.push("'" + x + "'은 출석부에 쓰는 짧은 이름이 아직 없습니다. 저장한 뒤 '출석부에 쓰는 짧은 이름'에서 정해 주세요. 정하기 전에는 앞 두 글자로 찍힙니다."); });
      }
    }
  }
  out.value = val;
  out.ok = out.errors.length === 0;
  return out;
}

/** 쓰이고 있는 값 건수(경고용) — 이번 기간 탭과 한 장짜리 탭만. removed = 빠지는 값 목록 → {값: 건수} */
function setUsage_(key, removed) {
  var meta = setMeta_()[key], n = {};
  var tally = function (rows, col, extra) {
    rows.forEach(function (r) {
      if (extra && !extra(r)) return;
      var v = String(r[col] === undefined || r[col] === null ? '' : r[col]).trim();
      if (removed.indexOf(v) >= 0) n[v] = (n[v] || 0) + 1;
    });
  };
  var live = function (r) { return String(r.status || '').trim() !== '취소'; };
  var tabOfTerm = function (base) {
    var term = getCurrentTerm_();
    if (!term) return [];
    try { return readAll_(termSheetName_(base, term.id)); } catch (e) { if (String(e.message).indexOf('탭이 없습니다') >= 0) return []; throw e; }
  };
  if (meta.usedIn === 'exceptions') tally(tabOfTerm('exceptions'), 'type', live);
  else if (meta.usedIn === 'events') tally(readAll_('events'), 'kind', live);
  else if (meta.usedIn === 'counsel') tally(readAll_('counsel_notes', 'counsel'), 'type', live);
  else if (meta.usedIn === 'facility') tally(tabOfTerm('facility_logs'), 'facility', live);
  return n;
}

function setRows_() {
  invalidate_('config', 'settings');
  return readAll_('settings', 'config');
}

/* ───────────── 화면에서 부르는 서버 함수(관리자만) ───────────── */

/** 요일 유형 화면 이름 */
var SET_DAY_LABELS = { mon_thu: '월~목', fri: '금', sat: '토', sun: '일' };

/** 묶음별 설정 목록: {ok, groups:[{name, items:[{key,label,description,uses,kind,choices,value,defaultValue,isDefault,updatedAt,updatedBy,updatedByName}]}]}. kind: time·day·endday·list·pairs·text·subset */
function getSettings() {
  requirePermission_('settings.view');
  var rows = setRows_(), meta = setMeta_(), groups = [], byName = {}, names = {};
  readAll_('users').forEach(function (u) { names[normalizeEmail_(u.email)] = String(u.name || ''); });
  var types = setSplit_(setCurrent_('exception.types', rows).value);
  Object.keys(meta).forEach(function (key) {
    var m = meta[key], cur = setCurrent_(key, rows), def = setDefaultOf_(key);
    var g = byName[m.group];
    if (!g) { g = { name: m.group, items: [] }; byName[m.group] = g; groups.push(g); }
    var subset = m.kind === 'daytypes' || key === 'exception.auto_out_types';
    var by = cur.row ? String(cur.row.updated_by || '') : '';
    g.items.push({ key: key, label: m.label, description: setDescriptionOf_(key), uses: m.uses, kind: subset ? 'subset' : m.kind,
      choices: key === 'exception.auto_out_types' ? types.map(function (t) { return { value: t, label: t }; }) : m.kind === 'daytypes' ? SET_DAY_TYPES.map(function (d) { return { value: d, label: SET_DAY_LABELS[d] }; }) : null,
      value: cur.value, defaultValue: def, isDefault: cur.value === def,
      updatedAt: cur.row && cur.row.updated_by && (cur.value !== def || cur.row.updated_at !== cur.row.created_at) ? String(cur.row.updated_at || '') : '', updatedBy: by, updatedByName: by ? (names[normalizeEmail_(by)] || '') : '' });
  });
  groups.sort(function (a, b) { return SET_GROUP_ORDER.indexOf(a.name) - SET_GROUP_ORDER.indexOf(b.name); });
  return { ok: true, groups: groups, applyNote: SET_APPLY_NOTE };
}

/** 미리 보기: 검사 + 경고. 쓰지 않는다. */
function previewSetting(key, value) {
  requirePermission_('settings.view');
  key = String(key || '');
  var rows = setRows_();
  var c = setCheck_(key, value, { rows: rows, usage: setUsage_ });
  var cur = setCurrent_(key, rows);
  return { ok: c.ok, key: key, value: c.value, current: cur.value, changed: c.ok && c.value !== cur.value, errors: c.errors, warnings: c.warnings, removed: c.removed };
}

/** 저장. expect = {current: 화면이 본 지금 값} — 다르면 {stale:true}. 경고는 막지 않는다(화면이 미리 보기에서 보여 준 뒤 저장). */
function saveSetting(key, value, expect) {
  var user = requirePermission_('settings.edit');
  key = String(key || '');
  return withLock_(function () {
    var rows = setRows_();
    var c = setCheck_(key, value, { rows: rows, usage: setUsage_ });
    if (!c.ok) return { ok: false, key: key, errors: c.errors, warnings: c.warnings };
    var cur = setCurrent_(key, rows);
    if (!expect || String(expect.current === undefined || expect.current === null ? '' : expect.current) !== cur.value) {
      return { ok: false, stale: true, key: key, current: cur.value, errors: ['다른 관리자가 먼저 바꿨습니다. 새로 불러온 뒤 다시 해 주세요.'] };
    }
    if (c.value === cur.value) return { ok: true, nothingToDo: true, key: key, value: cur.value };
    if (cur.row) updateRecord_('settings', cur.row.id, { value: c.value }, user.email, 'config');
    else appendRecord_('settings', { key: key, value: c.value, description: setDescriptionOf_(key) }, user.email, 'config');
    invalidate_('config', 'settings');
    return { ok: true, key: key, value: c.value, previous: cur.value, warnings: c.warnings, note: SET_APPLY_NOTE };
  });
}
