/**
 * C54 설정 화면(관리자만, 8단계). settings 탭(설정 스프레드시트)의 값을 고친다. 키를 만들거나 없애지 않는다(값 바꾸기만).
 * 키 명세·묶음·이름·도움말·종류·검사·경고 문장은 모두 규칙 SettingRules(R32)가 정한다 — 여기에는 시트 읽기·쓰기, 쓰임 건수 세기, 권한·락·감사만 있다.
 * - getSettings(): 묶음·지금 값·기본값·누가 언제 바꿨는지·고를 수 있는 값·뺄 수 없는 이름
 * - previewSetting(key, value): 규칙 검사 + 경고(쓰이고 있는 값을 뺄 때 건수). 쓰지 않는다.
 * - saveSetting(key, value, expect): 락 안에서 다시 읽고 다시 검사한 뒤 updateRecord_(audit_log 전후 값)로 저장. 화면이 본 값(expect.current)과 지금이 다르면 stale.
 * ASSUMPTION: 쓰이고 있는 값 건수는 이번 운영 기간 탭(특이사항·시설)과 한 장짜리 탭(일정·상담일지)만 센다 — 지난 기간 탭은 훑지 않는다. 응답의 usedBasis가 그렇게 센 것을 알린다.
 */
var SET_APPLY_NOTE = '화면을 새로 불러올 때부터 바뀐 값이 쓰입니다.';

/** 설정 행 → {키: 값}(행이 없으면 빈 문자열 — 규칙이 기본값으로 본다) */
function setCurrentMap_(rows) {
  var m = {};
  SETTING_SPECS.forEach(function (s) { m[s.key] = ''; });
  (rows || []).forEach(function (r) {
    var k = String(r.key || '').trim();
    if (m.hasOwnProperty(k)) m[k] = String(r.value === undefined || r.value === null ? '' : r.value);
  });
  return m;
}

function setRows_() {
  invalidate_('config', 'settings');
  return readAll_('settings', 'config');
}

function setRowOf_(rows, key) {
  return (rows || []).filter(function (r) { return String(r.key || '').trim() === key; })[0] || null;
}

/** 규칙 ctx의 특별 요일 유형(자습 블록에 쓰이는 코드) */
function setDayTypes_() {
  return calKnownDayTypes_(readAll_('blocks')).filter(function (t) { return CAL_BASE_DAY_TYPES.indexOf(t) < 0; });
}

/** 값 하나의 지금 값(비면 기본값) */
function setValueOf_(map, key) {
  var v = String(map[key] || '').trim();
  return v || settingSpec_(key).def;
}

function setSplit2_(v) {
  return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}

/** 쓰이고 있는 값 건수를 세는 곳(키 → 탭·열). 취소 행은 세지 않는다 */
var SET_USAGE = {
  'exception.types': { base: 'exceptions', col: 'type', term: true },
  'facility.names': { base: 'facility_logs', col: 'facility', term: true },
  'event.kinds': { tab: 'events', col: 'kind' },
  'counsel.types': { tab: 'counsel_notes', kind: 'counsel', col: 'type' }
};

/** 그 키의 탭에서 names(뺄 이름)가 쓰인 건수 → {used:{이름: 건수}, basis:센 범위 설명} */
function setUsage_(key, names) {
  var u = SET_USAGE[key], n = {}, basis = '';
  if (!u || !names.length) return { used: n, basis: basis };
  var rows = [];
  if (u.term) {
    var term = getCurrentTerm_();
    basis = term ? '이번 운영 기간(' + term.name + ')의 기록만 센 건수입니다.' : '';
    if (term) { try { rows = readAll_(termSheetName_(u.base, term.id)); } catch (e) { if (String(e.message).indexOf('탭이 없습니다') < 0) throw e; } }
  } else {
    rows = readAll_(u.tab, u.kind);
  }
  rows.forEach(function (r) {
    if (String(r.status || '').trim() === '취소') return;
    var v = String(r[u.col] === undefined || r[u.col] === null ? '' : r[u.col]).trim();
    if (names.indexOf(v) >= 0) n[v] = (n[v] || 0) + 1;
  });
  return { used: n, basis: basis };
}

/**
 * 검사 한 곳(미리 보기·저장이 같이 쓴다). 목록이 줄어들면 빠지는 이름의 쓰임 건수를 세어 규칙에 한 번 더 넘긴다.
 * → {check: settingCheck_ 결과, basis}
 */
function setCheckWithUsage_(key, value, rows) {
  var ctx = { settings: setCurrentMap_(rows), used: {}, dayTypes: setDayTypes_() }, spec = settingSpec_(key);
  var check = settingCheck_(key, value, ctx), basis = '';
  if (spec && check.ok && SET_USAGE[key]) {
    var oldList = setSplit2_(setValueOf_(ctx.settings, key)), newList = setSplit2_(check.value);
    var removed = oldList.filter(function (x) { return newList.indexOf(x) < 0; });
    if (removed.length) {
      var u = setUsage_(key, removed);
      ctx.used = u.used; basis = u.basis;
      check = settingCheck_(key, value, ctx);
    }
  }
  return { check: check, basis: basis };
}

/** exception.types에서 뺄 수 없는 이름 → {이름: 까닭}(화면은 그 줄의 [빼기]를 꺼 두고 까닭을 줄 아래에 적는다). 규칙의 SETTING_LOCKED_TYPES를 쓴다 */
function setLockedOf_(key, map) {
  var out = {};
  if (key !== 'exception.types') return out;
  var auto = setSplit2_(setValueOf_(map, 'exception.auto_out_types'));
  setSplit2_(setValueOf_(map, 'exception.types')).forEach(function (t) {
    if (SETTING_LOCKED_TYPES.indexOf(attTypeBase_(t)) >= 0) out[t] = '기능이 이 이름을 써서 뺄 수 없습니다';
    else if (auto.indexOf(t) >= 0) out[t] = '자동 1OUT 유형에 들어 있어 뺄 수 없습니다. 먼저 거기서 빼 주세요';
  });
  return out;
}

/* ───────────── 화면에서 부르는 서버 함수(관리자만) ───────────── */

/** 묶음별 설정 목록: {ok, groups:[{group, items:[{key,label,help,kind,editable,def,value,isDefault,choices,locked,pair,pairLabel,updatedAt,updatedBy,updatedByName}]}], applyNote} */
function getSettings() {
  requirePermission_('settings.view');
  var rows = setRows_(), map = setCurrentMap_(rows), names = {};
  readAll_('users').forEach(function (u) { names[normalizeEmail_(u.email)] = String(u.name || ''); });
  var ctx = { settings: map, used: {}, dayTypes: setDayTypes_() };
  var groups = settingList_(map).map(function (g) {
    return { group: g.group, items: g.items.map(function (it) {
      var row = setRowOf_(rows, it.key), by = row ? String(row.updated_by || '') : '';
      var changed = !!(row && by && (!it.isDefault || row.updated_at !== row.created_at));
      var spec = settingSpec_(it.key);
      return Object.assign({}, it, { choices: settingChoices_(it.key, ctx), locked: setLockedOf_(it.key, map), pair: spec.pair || '', pairLabel: spec.pair ? settingSpec_(spec.pair).label : '',
        updatedAt: changed ? String(row.updated_at || '') : '', updatedBy: changed ? by : '', updatedByName: changed && by ? (names[normalizeEmail_(by)] || '') : '' });
    }) };
  });
  return { ok: true, groups: groups, applyNote: SET_APPLY_NOTE };
}

/** 미리 보기: 검사 + 경고. 쓰지 않는다. */
function previewSetting(key, value) {
  requirePermission_('settings.view');
  key = String(key || '');
  var rows = setRows_(), r = setCheckWithUsage_(key, value, rows);
  var cur = settingSpec_(key) ? setValueOf_(setCurrentMap_(rows), key) : '';
  return { ok: r.check.ok, key: key, value: r.check.value, current: cur, changed: r.check.ok && r.check.value !== cur, errors: r.check.errors, warnings: r.check.warnings, usedBasis: r.basis };
}

/** 저장. expect = {current: 화면이 본 지금 값} — 다르면 {stale:true}. 경고는 막지 않는다(화면이 미리 보기에서 보여 준 뒤 저장). */
function saveSetting(key, value, expect) {
  var user = requirePermission_('settings.edit');
  key = String(key || '');
  return withLock_(function () {
    var rows = setRows_(), r = setCheckWithUsage_(key, value, rows), c = r.check;
    if (!c.ok) return { ok: false, key: key, errors: c.errors, warnings: c.warnings };
    var cur = setValueOf_(setCurrentMap_(rows), key), row = setRowOf_(rows, key);
    if (!expect || String(expect.current === undefined || expect.current === null ? '' : expect.current) !== cur) {
      return { ok: false, stale: true, key: key, current: cur, errors: ['다른 관리자가 먼저 바꿨습니다. 새로 불러온 뒤 다시 해 주세요.'] };
    }
    if (c.value === cur) return { ok: true, nothingToDo: true, key: key, value: cur };
    if (row) updateRecord_('settings', row.id, { value: c.value }, user.email, 'config');
    else appendRecord_('settings', { key: key, value: c.value, description: settingSpec_(key).label }, user.email, 'config');
    invalidate_('config', 'settings');
    return { ok: true, key: key, value: c.value, previous: cur, warnings: c.warnings, usedBasis: r.basis, note: SET_APPLY_NOTE };
  });
}
