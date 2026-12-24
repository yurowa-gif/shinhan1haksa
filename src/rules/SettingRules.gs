/**
 * R32 관리자 설정 화면(C54)이 쓰는 규칙 — 설정 키 명세·값 검사·쓰이고 있는 값을 뺄 때의 경고. 순수 함수.
 * 키 목록 = Schema.gs DEFAULT_SETTINGS 22개(D28 시안의 묶음·이름·순서). 키를 만들거나 없애지 않는다(값 바꾸기만).
 * 이 화면 밖: study.holiday.start·end(설정 행이 없고 기본값 CAL_HOLIDAY_DEFAULT), out.instant_rule_ids(OUT 항목 화면).
 * 기본값(def)은 DEFAULT_SETTINGS와 같다(시험이 지킨다).
 * 읽는 쪽(excSettings_·calDefaults_·foodCutoff_·evtKinds_·facNames_·sheetSettings_·cnlTypes_·ttSubmitWindow_)은 값이 비거나 틀리면
 * 기본값으로 떨어진다. settingCheck_를 통과한 값은 읽는 쪽이 기본값으로 떨어지지 않는다(시험이 지킨다).
 */

/** 화면 묶음(이 순서로 보인다, D28 시안) */
var SETTING_GROUPS = ['자습 시간', '급식', '특이사항', '출석부·인쇄', '시간표 제출', '고르는 목록'];

/** 결과 격자가 읽는 특이사항 유형(attResultTable_의 이름)·프로그램 유형 — exception.types에서 빼면 기능이 깨진다 */
var SETTING_LOCKED_TYPES = ['병결', '병지각', '병조퇴', '미인정지각', '미인정조퇴', '미인정결석', '학사 내 프로그램'];
var SETTING_RESERVED_COUNSEL = '2OUT 학부모 면담';   // Counsel.gs CNS_TYPE_OUT2 — 상담 유형으로 넣어도 읽는 쪽이 뺀다
/** 23:00 종료 요일로 고를 수 있는 값(Schedule.gs CAL_BASE_DAY_TYPES와 같은 순서) */
var SETTING_DAY_CHOICES = [{ value: 'mon_thu', label: '월~목' }, { value: 'fri', label: '금' }, { value: 'sat', label: '토' }, { value: 'sun', label: '일' }, { value: 'holiday', label: '휴일' }];
var SETTING_TEXT_MAX = 20;   // 출석부 한 줄에 들어가는 길이(D28)
var SETTING_DAY_MAX = 28;    // 29~31일은 없는 달이 있다(D28)
var SETTING_SHORT_MAX = 2;   // 출석부 칸의 짧은 이름(D28)

/**
 * 키 명세(Schema.gs DEFAULT_SETTINGS 22개, 그 순서가 아니라 화면 순서).
 * kind: 'time'(HH:mm) | 'number'(날짜, 마감은 'last'도) | 'list'(이름 목록) | 'subset'(정해진 것 중 고르기 — from에서) |
 *       'pairs'(유형:짧은 이름 — 왼쪽은 from 그대로, 읽기만) | 'text'(한 줄 글).
 * from: 고를 수 있는 값이 어디서 오나 — 다른 설정 키 이름, 또는 'dayTypes'(SETTING_DAY_CHOICES + ctx.dayTypes).
 * pair: 같은 요일의 짝(시작 < 종료 검사). editable false = 이 화면에서 고치지 않음(까닭은 help).
 */
var SETTING_SPECS = [
  { key: 'study.weekday.start', group: '자습 시간', label: '월~목 자습 시작', kind: 'time', def: '18:30', pair: 'study.weekday.end', help: '월요일부터 목요일까지 출석부의 첫 칸이 시작하는 시각입니다. 운영 기간마다 정한 일정이 없을 때 씁니다.' },
  { key: 'study.weekday.end', group: '자습 시간', label: '월~목 자습 종료', kind: 'time', def: '23:50', pair: 'study.weekday.start', help: '월요일부터 목요일까지 출석부의 마지막 칸이 끝나는 시각입니다.' },
  { key: 'study.fri.start', group: '자습 시간', label: '금요일 자습 시작', kind: 'time', def: '18:30', pair: 'study.fri.end', help: '금요일 출석부의 첫 칸이 시작하는 시각입니다.' },
  { key: 'study.fri.end', group: '자습 시간', label: '금요일 자습 종료', kind: 'time', def: '23:00', pair: 'study.fri.start', help: '금요일 출석부의 마지막 칸이 끝나는 시각입니다. 금요일은 23시에 모두 귀가합니다.' },
  { key: 'study.sat.start', group: '자습 시간', label: '토요일 자습 시작', kind: 'time', def: '09:00', pair: 'study.sat.end', help: '토요일 출석부의 첫 칸이 시작하는 시각입니다.' },
  { key: 'study.sat.end', group: '자습 시간', label: '토요일 자습 종료', kind: 'time', def: '17:00', pair: 'study.sat.start', help: '토요일 출석부의 마지막 칸이 끝나는 시각입니다.' },
  { key: 'study.sun.start', group: '자습 시간', label: '일요일 자습 시작', kind: 'time', def: '14:00', pair: 'study.sun.end', help: '일요일 출석부의 첫 칸이 시작하는 시각입니다.' },
  { key: 'study.sun.end', group: '자습 시간', label: '일요일 자습 종료', kind: 'time', def: '22:00', pair: 'study.sun.start', help: '일요일 출석부의 마지막 칸이 끝나는 시각입니다.' },
  { key: 'meal.morning_cutoff', group: '급식', label: '급식 변경 당일 마감', kind: 'time', def: '11:30', help: '이 시각 전에 낸 석식 변경은 그날부터 적용합니다. 미실시 신청은 수요일 이 시각까지 내야 다음 주 월요일부터 적용합니다.' },
  { key: 'exception.types', group: '특이사항', label: '사전 특이사항 유형', kind: 'list', def: '병결,병지각,병조퇴,가정사유(가족여행 포함),학원(보강 포함),학사 외 프로그램,학사 내 프로그램(파워클래스·면접특강 등),미인정지각,미인정조퇴,미인정결석,기타', help: '특이사항을 적을 때 고르는 유형입니다. 이 순서대로 보입니다. 병결·병지각·병조퇴·미인정 세 가지·학사 내 프로그램은 출결 결과와 프로그램 기능이 쓰므로 뺄 수 없습니다.' },
  { key: 'exception.auto_out_types', group: '특이사항', label: '자동 1OUT 유형', kind: 'subset', from: 'exception.types', def: '미인정지각,미인정조퇴,미인정결석', help: '이 유형의 특이사항을 확정하면 1OUT이 자동으로 기록됩니다. 바꿔도 이미 기록된 OUT은 그대로이고, 지금부터 확정하는 것만 달라집니다.' },
  { key: 'exception.type_short', group: '특이사항', label: '출석부에 쓰는 짧은 이름', kind: 'pairs', from: 'exception.types', def: '병결:병결,병지각:병지,병조퇴:병조,가정사유(가족여행 포함):가정,학원(보강 포함):학원,학사 외 프로그램:외부,학사 내 프로그램(파워클래스·면접특강 등):내부,미인정지각:무지,미인정조퇴:무조,미인정결석:무결,기타:기타', help: '출석부 칸에 유형 대신 쓰는 두 글자입니다. 비워 두면 괄호 설명을 뗀 유형 이름이 그대로 찍힙니다.' },
  { key: 'print.title', group: '출석부·인쇄', label: '출석부 제목', kind: 'text', def: '신한학사 출석부', help: '출석부 맨 위에 인쇄하는 제목입니다.' },
  { key: 'attendance.legend', group: '출석부·인쇄', label: '출석부 범례', kind: 'text', def: '○ 출석, × 결석, △ 지각, 조 조퇴, 학 학원, 가 가정', editable: false, help: '지금 출석부는 이 값을 읽지 않고 정해진 범례를 인쇄합니다. 그래서 여기서 고치지 않습니다.' },
  { key: 'print.vacant_label', group: '출석부·인쇄', label: '빈 좌석 표기', kind: 'text', def: '공석', help: '출석부에서 아무도 앉지 않은 좌석에 적는 글자입니다.' },
  { key: 'attendance.end_label', group: '출석부·인쇄', label: '23:00 종료 학생의 마지막 칸', kind: 'text', def: '정상 종료', help: '23시에 끝나는 학생의 마지막 칸에 적는 글자입니다.' },
  { key: 'attendance.end_type_day_types', group: '출석부·인쇄', label: '23:00 종료를 표시하는 요일', kind: 'subset', from: 'dayTypes', def: 'mon_thu', help: '23시에 끝나는 학생의 마지막 칸에 종료 표시를 하는 요일입니다.' },
  { key: 'timetable.submit_start_day', group: '시간표 제출', label: '제출 시작일', kind: 'number', def: '25', help: '학생이 다음 달 시간표를 내기 시작하는 날(매달)입니다. 1부터 28까지 고릅니다.' },
  { key: 'timetable.submit_end_day', group: '시간표 제출', label: '제출 마감', kind: 'number', def: 'last', help: '시간표를 내는 마지막 날(매달)입니다. 말일(last)이나 1부터 28까지 고릅니다.' },
  { key: 'counsel.types', group: '고르는 목록', label: '상담 유형', kind: 'list', def: '학습,생활,진로,진학,건강,가정,기타', help: '상담일지를 쓸 때 고르는 유형입니다. 이 순서대로 보입니다. "2OUT 학부모 면담"은 OUT 화면에서만 쓰므로 넣을 수 없습니다.' },
  { key: 'event.kinds', group: '고르는 목록', label: '월별 일정 종류', kind: 'list', def: '시험,행사,특강,휴업,기타', help: '월별 일정을 등록할 때 고르는 종류입니다. 이 순서대로 보입니다.' },
  { key: 'facility.names', group: '고르는 목록', label: '시설 이름', kind: 'list', def: '특강실,원형테이블', help: '시설 사용 일지에서 고르는 시설입니다. 이 순서대로 보입니다.' }
];

/** 키 → 명세(없으면 null) */
function settingSpec_(key) {
  var k = ruleStr_(key);
  return SETTING_SPECS.filter(function (s) { return s.key === k; })[0] || null;
}

/** 화면 목록: 묶음 순서대로 [{group, items:[{key, label, help, kind, editable, def, value(지금 값 — 비면 기본값), isDefault}]}]. current = {키: 값} */
function settingList_(current) {
  var cur = current || {};
  return SETTING_GROUPS.map(function (g) {
    return { group: g, items: SETTING_SPECS.filter(function (s) { return s.group === g; }).map(function (s) {
      var v = ruleStr_(cur[s.key]);
      return { key: s.key, label: s.label, help: s.help, kind: s.kind, editable: s.editable !== false, def: s.def, value: v || s.def, isDefault: !v || v === s.def };
    }) };
  }).filter(function (g) { return g.items.length; });
}

/** 고르기(subset)·짝(pairs) 키의 고를 수 있는 값 → [{value, label}]. ctx = settingCheck_와 같다. 그 밖의 키는 [] */
function settingChoices_(key, ctx) {
  var spec = settingSpec_(key), c = ctx || {};
  if (!spec || !spec.from) return [];
  if (spec.from === 'dayTypes') {
    var out = SETTING_DAY_CHOICES.map(function (d) { return { value: d.value, label: d.label }; });
    (c.dayTypes || []).map(ruleStr_).forEach(function (t) { if (t && !out.some(function (d) { return d.value === t; })) out.push({ value: t, label: t }); });
    return out;
  }
  return settingSplit_(settingCur_(c, spec.from)).filter(Boolean).map(function (t) { return { value: t, label: t }; });
}

function settingSplit_(v) { return ruleStr_(v).split(',').map(function (x) { return x.trim(); }); }

/** ctx.settings(지금 값, 비면 기본값)에서 다른 키의 값 */
function settingCur_(ctx, key) {
  var v = ruleStr_(((ctx || {}).settings || {})[key]);
  return v || (settingSpec_(key) || {}).def || '';
}

/** 'n'·'last' → 비교용 수(last = 99), 틀리면 NaN */
function settingDayNum_(v) {
  var s = ruleStr_(v).toLowerCase();
  if (s === 'last') return 99;
  return /^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= SETTING_DAY_MAX ? Number(s) : NaN;
}

/**
 * 한 값 검사. ctx = {settings:{키: 지금 값}(짝·교차 검사용 — 비면 기본값으로 본다), used:{이름: 건수}(목록에서 뺄 이름이 지금 쓰인 건수, 기능이 센다),
 *   dayTypes:[특별 요일 유형 코드](attendance.end_type_day_types에 더 허용할 것)}.
 * → {ok, value(다듬은 값 — 저장은 이 값으로), errors:[문장], warnings:[문장]}. errors가 있으면 저장하지 않는다.
 */
function settingCheck_(key, value, ctx) {
  var spec = settingSpec_(key), c = ctx || {}, errors = [], warnings = [];
  var done = function (v) { return { ok: !errors.length, value: errors.length ? '' : v, errors: errors, warnings: errors.length ? [] : warnings }; };
  if (!spec) { errors.push('모르는 설정입니다' + ruleNowText_(key) + '.'); return done(''); }
  if (spec.editable === false) { errors.push(spec.label + ': 이 화면에서 고치지 않습니다. ' + spec.help); return done(''); }
  var raw = ruleStr_(value);
  if (!raw) { errors.push(spec.label + ': 값을 적어 주세요. 처음 값은 ' + spec.def + '입니다.'); return done(''); }

  if (spec.kind === 'time') {
    var hm = hmNorm_(raw);
    if (!hm) { errors.push(spec.label + ': 18:30처럼 적어 주세요' + ruleNowText_(raw) + '.'); return done(''); }
    if (spec.pair) {
      var other = hmNorm_(settingCur_(c, spec.pair)), isStart = /\.start$/.test(spec.key);
      var start = isStart ? hm : other, end = isStart ? other : hm;
      if (start && end && start >= end) errors.push('시작 시각은 종료 시각보다 빨라야 합니다. 지금 시작 ' + start + ', 종료 ' + end + '입니다.');
    }
    return done(hm);
  }

  if (spec.kind === 'number') {
    var isEnd = spec.key === 'timetable.submit_end_day', low = raw.toLowerCase();
    var n = settingDayNum_(low);
    if (isNaN(n) || (!isEnd && n === 99)) {
      errors.push(spec.label + ': 1부터 ' + SETTING_DAY_MAX + ' 사이의 날짜' + (isEnd ? '나 말일(last)을' : '를') + ' 골라 주세요' + ruleNowText_(raw) + '. 29~31일은 없는 달이 있어 쓸 수 없습니다.');
      return done('');
    }
    var norm = n === 99 ? 'last' : String(n);
    var s2 = isEnd ? settingDayNum_(settingCur_(c, 'timetable.submit_start_day')) : n;
    var e2 = isEnd ? n : settingDayNum_(settingCur_(c, 'timetable.submit_end_day'));
    if (!isNaN(s2) && !isNaN(e2) && s2 > e2) errors.push('시작일이 마감일보다 늦으면 시간표를 낼 수 없습니다. 지금 시작 ' + s2 + '일, 마감 ' + e2 + '일입니다.');
    return done(norm);
  }

  if (spec.kind === 'list' || spec.kind === 'pairs' || spec.kind === 'subset') {
    var parts = settingSplit_(raw), items = parts.filter(Boolean);
    if (items.length < parts.length) warnings.push('빈 항목은 빼고 저장합니다.');
    if (!items.length) { errors.push(spec.label + ': 하나 이상 적어 주세요.'); return done(''); }
    var seen = {}, dups = [];
    var name = function (x) { return spec.kind === 'pairs' ? (x.lastIndexOf(':') > 0 ? x.slice(0, x.lastIndexOf(':')).trim() : x) : x; };
    items.forEach(function (x) { var k = name(x); if (seen[k]) { if (dups.indexOf(k) < 0) dups.push(k); } seen[k] = true; });
    if (dups.length) errors.push('같은 이름이 두 번 있습니다: ' + dups.join(', ') + '. 하나만 남겨 주세요.');
    settingListRules_(spec, items, c, errors, warnings);
    // ASSUMPTION: 상담 유형의 예약어는 막지 않고 빼고 저장한다(읽는 쪽도 뺀다) — 저장 전 경고로 알린다
    if (spec.key === 'counsel.types') items = items.filter(function (x) { return x !== SETTING_RESERVED_COUNSEL; });
    if (spec.kind === 'pairs') items = items.map(function (x) { var i = x.lastIndexOf(':'); return x.slice(0, i).trim() + ':' + x.slice(i + 1).trim(); });
    return done(items.join(','));
  }

  // text
  if (raw.length > SETTING_TEXT_MAX) errors.push(spec.label + ': ' + SETTING_TEXT_MAX + '자까지 적을 수 있습니다. 지금 ' + raw.length + '자입니다.');
  if (/[\r\n]/.test(raw)) errors.push(spec.label + ': 한 줄로 적어 주세요.');
  return done(raw);
}

/** 목록 키마다의 규칙(오류·경고를 더한다) */
function settingListRules_(spec, items, c, errors, warnings) {
  var k = spec.key;
  var types = k === 'exception.types' ? items : settingSplit_(settingCur_(c, 'exception.types')).filter(Boolean);
  var removedUsed = function (oldList, noun) {
    var used = c.used || {};
    settingSplit_(oldList).filter(Boolean).forEach(function (x) {
      if (items.indexOf(x) >= 0 || !(Number(used[x]) > 0)) return;
      warnings.push('"' + x + '" — 이미 적은 ' + noun + ' ' + Number(used[x]) + '건은 그대로 남습니다. 새로 고를 수만 없습니다.');
    });
  };
  if (k === 'exception.types') {
    var bases = items.map(attTypeBase_);
    var missing = SETTING_LOCKED_TYPES.filter(function (t) { return bases.indexOf(t) < 0; });
    if (missing.length) errors.push('다음 유형은 뺄 수 없습니다: ' + missing.join(', ') + '. 출결 결과·프로그램 기능이 이 이름을 씁니다.');
    removedUsed(settingCur_(c, k), '특이사항');
    var auto = settingSplit_(settingCur_(c, 'exception.auto_out_types')).filter(function (x) { return x && items.indexOf(x) < 0; });
    // 다른 설정이 쓰는 값은 막고(D28 a-set-list-blocked), 기록에 쓰인 값은 경고만(a-set-list-warn)
    if (auto.length) errors.push(auto.map(function (x) { return '"' + x + '"'; }).join(', ') + ' — 자동 1OUT 유형에 들어 있어 뺄 수 없습니다. 먼저 자동 1OUT 유형에서 빼 주세요.');
    var shortMap = {};
    settingSplit_(settingCur_(c, 'exception.type_short')).forEach(function (x) { var p = x.lastIndexOf(':'); if (p > 0) shortMap[x.slice(0, p).trim()] = x.slice(p + 1).trim(); });
    var known = settingSplit_(settingCur_(c, k));
    items.filter(function (x) { return known.indexOf(x) < 0; }).forEach(function (x) {
      var base = attTypeBase_(x);   // attTypeShort_: 짧은 이름이 없으면 괄호 설명을 뗀 유형 이름을 그대로 찍는다
      if (!Object.keys(shortMap).some(function (n) { return attTypeBase_(n) === base; })) {
        warnings.push('"' + x + '" — 출석부에 쓰는 짧은 이름이 아직 없습니다. 정하기 전에는 출석부에 "' + attTypeShort_(x, shortMap) + '" 그대로 찍힙니다.');
      }
    });
  } else if (spec.kind === 'subset') {
    var choices = settingChoices_(k, c).map(function (d) { return d.value; });
    var bad = items.filter(function (x) { return choices.indexOf(x) < 0; });
    if (bad.length) errors.push('고를 수 없는 값입니다: ' + bad.join(', ') + '. ' + (spec.from === 'dayTypes' ? '정해진 요일 중에서 골라 주세요.' : '사전 특이사항 유형에 먼저 넣어 주세요.'));
  }
  if (k === 'exception.auto_out_types') {
    var added = items.filter(function (x) { return settingSplit_(settingCur_(c, k)).indexOf(x) < 0; });
    if (added.length) warnings.push('새로 넣은 ' + added.join(', ') + ' — 지금부터 확정하는 특이사항에만 1OUT이 붙습니다. 이미 확정한 기록에는 붙지 않습니다.');
  } else if (k === 'exception.type_short') {
    items.forEach(function (x) {
      var i = x.lastIndexOf(':');
      if (i <= 0 || !x.slice(i + 1).trim()) { errors.push('"' + x + '": "유형:약어"처럼 적어 주세요.'); return; }
      var t = x.slice(0, i).trim();
      if (types.indexOf(t) < 0) errors.push('"' + t + '": 특이사항 유형에 없는 이름입니다. 유형 이름을 그대로 적어 주세요.');
      if (x.slice(i + 1).trim().length > SETTING_SHORT_MAX) errors.push('짧은 이름 "' + x.slice(i + 1).trim() + '" — ' + SETTING_SHORT_MAX + '글자까지 적을 수 있습니다. 출석부 칸이 좁습니다.');
    });
  } else if (k === 'counsel.types') {
    if (items.indexOf(SETTING_RESERVED_COUNSEL) >= 0) warnings.push('"' + SETTING_RESERVED_COUNSEL + '" — OUT 화면에서만 쓰는 이름이라 빼고 저장합니다.');
    if (!items.filter(function (x) { return x !== SETTING_RESERVED_COUNSEL; }).length) errors.push('상담 유형을 하나 이상 적어 주세요.');
    removedUsed(settingCur_(c, k), '상담일지');
  } else if (k === 'event.kinds') {
    removedUsed(settingCur_(c, k), '일정');
  } else if (k === 'facility.names') {
    removedUsed(settingCur_(c, k), '시설 사용 기록');
  }
}
