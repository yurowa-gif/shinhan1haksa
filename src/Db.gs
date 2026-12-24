/**
 * 시트 읽기·쓰기 공통 함수.
 * - 스프레드시트 ID는 Script Properties(DB_ID, COUNSEL_ID, CONFIG_ID)에만 둔다.
 * - 모든 값은 문자열로 저장·반환한다(날짜는 yyyy-MM-dd, 시각은 ISO 형식).
 * - 쓰기는 반드시 withLock_ 안에서 한다.
 * - 행은 지우지 않는다. 취소는 status 값을 바꾸고 audit_log에 남긴다.
 */

var TZ = 'Asia/Seoul';
var LOCK_WAIT_MS = 10000;

/** 한 번의 서버 실행 안에서만 쓰는 메모리 캐시 */
var _dbMemo = { files: {}, rows: {} };

function props_() {
  return PropertiesService.getScriptProperties();
}

function openFile_(kind) {
  if (_dbMemo.files[kind]) return _dbMemo.files[kind];
  var def = DB_FILES[kind];
  if (!def) throw new Error('알 수 없는 데이터 파일: ' + kind);
  var id = props_().getProperty(def.prop);
  if (!id) throw new Error('데이터 파일이 아직 없습니다. 편집기에서 setup()을 먼저 실행하세요.');
  var ss = SpreadsheetApp.openById(id);
  _dbMemo.files[kind] = ss;
  return ss;
}

function getSheet_(kind, sheetName) {
  var sh = openFile_(kind).getSheetByName(sheetName);
  if (!sh) throw new Error('탭이 없습니다: ' + sheetName + ' (setup()을 다시 실행하세요)');
  return sh;
}

function nowIso_() {
  return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
}

function today_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}

/** 셀 값 → 문자열 (날짜 객체가 섞여 들어와도 yyyy-MM-dd로) */
function cellToString_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  }
  return String(v);
}

/**
 * 개인 연락처 열(결정 76). readAll_는 이 열을 지운 행만 돌려준다 — 기존·새 코드가 응답·출력물·메일에 실수로 담을 수 없다.
 * 값이 필요한 곳은 readContacts_ 하나뿐이고, 그것을 부르는 서버 함수는 contact.view를 첫 줄에서 통과한 뒤 학생별로 내보낸다.
 * 감사 기록(writeAudit_)도 이 열의 값은 '(생략)'으로만 남긴다.
 */
var SENSITIVE_COLS = { students: ['phone'], guardian_links: ['name', 'phone'] };

/**
 * 글 칸(결정 42, 6단계 결정 101): audit_log에는 이 열의 내용 대신 글자 수만 남는다 — 상담·진로·탐구·피드백 글이 운영 DB의 감사 기록으로 복사되지 않게.
 * 바깥 키는 파일 종류(kind), 안쪽은 탭 → 열. 상담일지 파일(counsel)은 탭마다 따로 적지 않은 탭도 content·agreement를 가린다(옛 동작 그대로).
 */
var AUDIT_TEXT_COLS = {
  db: {
    career_profiles: ['hopes', 'targets', 'interests', 'strengths', 'concerns'],
    inquiry_records: ['title', 'question', 'memo'],
    feedback: ['content']
  },
  counsel: { counsel_notes: ['content', 'agreement', 'cancel_reason'], counsel_requests: ['memo', 'cancel_reason'] }   // 취소·반려 사유도 상담 글이라 글자 수만 남긴다(CLAUDE.md 6, 결정 42). 시트 행의 cancel_reason은 그대로 남는다
};

function auditTextCols_(sheetName, kind) {
  var by = AUDIT_TEXT_COLS[kind || 'db'];
  if (!by) return [];
  if (Object.prototype.hasOwnProperty.call(by, sheetName)) return by[sheetName];
  return (kind || 'db') === 'counsel' ? ['content', 'agreement'] : [];
}

function sensitiveCols_(sheetName, kind) {
  return (kind || 'db') === 'db' && Object.prototype.hasOwnProperty.call(SENSITIVE_COLS, sheetName) ? SENSITIVE_COLS[sheetName] : [];
}

/**
 * 탭 전체를 객체 배열로 읽는다. 키는 1행 헤더.
 * 각 객체에 _row(시트 행 번호)를 붙인다. 개인 연락처 열(SENSITIVE_COLS)은 빠진다.
 */
function readAll_(sheetName, kind) {
  return readTab_(sheetName, kind, false);
}

/** 연락처 열을 포함한 행(내부 전용: 쓰기 함수·contact.view를 통과한 함수만). 이름 끝 _ — 브라우저에서 부를 수 없다 */
function readContacts_(sheetName) {
  return readTab_(sheetName, 'db', true);
}

function readTab_(sheetName, kind, withContacts) {
  kind = kind || 'db';
  var hide = withContacts ? [] : sensitiveCols_(sheetName, kind);
  var key = (withContacts ? 'raw:' : '') + kind + '/' + sheetName;
  if (_dbMemo.rows[key]) return _dbMemo.rows[key];
  var sh = getSheet_(kind, sheetName);
  var values = sh.getDataRange().getValues();
  if (values.length < 1) return [];
  var headers = values[0].map(cellToString_);
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (row.every(function (c) { return c === '' || c === null; })) continue;
    var obj = { _row: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      if (headers[c] && hide.indexOf(headers[c]) < 0) obj[headers[c]] = cellToString_(row[c]);
    }
    out.push(obj);
  }
  _dbMemo.rows[key] = out;
  return out;
}

/**
 * 한 열의 값이 accept(값 문자열) → true인 줄만 읽는다(readAll_과 같은 모양: _row 포함, 연락처 열 제외).
 * 그 열만 먼저 읽어 줄 번호를 고르고, 이어지거나 가까운 줄은 한 번에 가져온다(흩어져 20덩어리를 넘으면 첫~끝 줄을 한 번에 읽고 거른다) — audit_log처럼 줄이 많고 한 줄이 큰 탭에서 '기록 보기'가 전체를 읽지 않게(T13 점검 5번).
 * 메모(readAll_ 캐시)는 쓰지도 채우지도 않는다. 결과 순서는 시트 순서.
 */
function readRowsWhere_(sheetName, kind, col, accept) {
  kind = kind || 'db';
  var hide = sensitiveCols_(sheetName, kind);
  var sh = getSheet_(kind, sheetName), lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2) return [];
  var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(cellToString_);
  var ci = headers.indexOf(col);
  if (ci < 0) throw new Error('열을 찾을 수 없습니다: ' + sheetName + '/' + col);
  var colVals = sh.getRange(2, ci + 1, lastRow - 1, 1).getValues();
  var hit = {}, runs = [];
  for (var i = 0; i < colVals.length; i++) {
    if (!accept(cellToString_(colVals[i][0]))) continue;
    var rowNo = i + 2, last = runs[runs.length - 1];
    hit[rowNo] = true;
    // 가까운 줄(사이 30줄 이하)은 한 번에 가져온다 — 호출 횟수도 줄인다(Apps Script는 한 번 부를 때마다 느리다)
    if (last && rowNo - last.end <= 31) last.end = rowNo; else runs.push({ start: rowNo, end: rowNo });
  }
  // 맞는 줄이 여기저기 흩어져 덩어리가 많으면, 첫 줄부터 끝 줄까지 한 번에 읽고 거른다(호출 수십 번보다 낫다)
  if (runs.length > 20) runs = [{ start: runs[0].start, end: runs[runs.length - 1].end }];
  var out = [];
  runs.forEach(function (run) {
    var values = sh.getRange(run.start, 1, run.end - run.start + 1, lastCol).getValues();
    values.forEach(function (row, k) {
      if (!hit[run.start + k]) return;
      if (row.every(function (c) { return c === '' || c === null; })) return;
      var obj = { _row: run.start + k };
      for (var c = 0; c < headers.length; c++) {
        if (headers[c] && hide.indexOf(headers[c]) < 0) obj[headers[c]] = cellToString_(row[c]);
      }
      out.push(obj);
    });
  });
  return out;
}

function findById_(sheetName, id, kind) {
  if (id === undefined || id === null || String(id).trim() === '') return null;   // 빈 id는 어떤 줄도 가리키지 않는다(id가 빈 줄에 닿지 않게)
  var rows = readAll_(sheetName, kind);
  for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
  return null;
}

function invalidate_(kind, sheetName) {
  delete _dbMemo.rows[(kind || 'db') + '/' + sheetName];
  delete _dbMemo.rows['raw:' + (kind || 'db') + '/' + sheetName];
}

/** 이 실행이 지금 스크립트 락을 갖고 있는지(중첩 호출 시 다시 잡거나 먼저 풀지 않도록) */
var _lockDepth = 0;

/** LockService로 감싼다. 락을 못 얻으면 사용자에게 보일 문구로 실패한다. 중첩 호출은 바깥 락을 그대로 쓴다. */
function withLock_(fn, waitMs) {
  if (_lockDepth > 0) return fn();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || LOCK_WAIT_MS)) {
    throw new Error('다른 사람이 저장 중입니다. 잠시 후 다시 저장해 주세요.');
  }
  _lockDepth++;
  try {
    return fn();
  } finally {
    _lockDepth--;
    lock.releaseLock();
  }
}

/** 시트 끝에 n행을 쓸 자리가 없으면 늘린다(새 시트는 1000행). 락 안에서 부른다. */
function ensureRows_(sh, firstRow, n) {
  var need = firstRow + n - 1 - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), Math.max(need, 500));
}

/** 헤더 순서대로 객체를 한 행 배열로 바꾼다 */
function toRowArray_(headers, obj) {
  return headers.map(function (h) {
    var v = obj[h];
    return v === undefined || v === null ? '' : String(v);
  });
}

/**
 * 행 추가. id·created_*·updated_*는 자동으로 채운다.
 * @param {string} actorEmail 기록자(서버에서 확인한 접속자 이메일)
 * @return {Object} 저장된 객체
 */
function appendRecord_(sheetName, data, actorEmail, kind, opts) {
  kind = kind || 'db';
  opts = opts || {};
  var run = function () {
    var sh = getSheet_(kind, sheetName);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(cellToString_);
    var now = nowIso_();
    var rec = {};
    Object.keys(data).forEach(function (k) { rec[k] = data[k]; });
    rec.id = rec.id || Utilities.getUuid();
    rec.created_at = now;
    rec.created_by = actorEmail || '';
    rec.updated_at = now;
    rec.updated_by = actorEmail || '';
    var rowNo = sh.getLastRow() + 1;
    ensureRows_(sh, rowNo, 1);
    var range = sh.getRange(rowNo, 1, 1, headers.length);
    range.setNumberFormat('@');
    range.setValues([toRowArray_(headers, rec)]);
    invalidate_(kind, sheetName);
    if (!opts.skipAudit && sheetName !== 'audit_log') {
      writeAudit_(sheetName, rec.id, 'create', null, rec, actorEmail, kind);
    }
    return rec;
  };
  return withLock_(run);
}

/**
 * 쓰기 전 id 확인: 같은 id의 줄이 둘 이상이면(시트에서 복사·붙여넣은 줄) 어느 줄인지 알 수 없으므로 고치지 않는다.
 * 빈 id는 findById_가 null을 돌려주므로 '기록을 찾을 수 없습니다'로 끝난다.
 */
function assertUniqueId_(sheetName, id, kind) {
  var n = 0, rows = readAll_(sheetName, kind);
  for (var i = 0; i < rows.length; i++) if (rows[i].id === id) n++;
  if (n > 1) throw new Error('같은 id의 줄이 여러 개라 고칠 수 없습니다(' + sheetName + '). 시트 소유자에게 알려 주세요.');
}

/**
 * 행 수정(부분 갱신). 변경 전·후를 audit_log에 남긴다.
 */
function updateRecord_(sheetName, id, patch, actorEmail, kind) {
  kind = kind || 'db';
  return withLock_(function () {
    invalidate_(kind, sheetName);
    var before = findById_(sheetName, id, kind);
    if (!before) throw new Error('기록을 찾을 수 없습니다: ' + id);
    assertUniqueId_(sheetName, id, kind);
    // 연락처 열은 readAll_에서 빠지므로, 줄 전체를 다시 쓸 때 지워지지 않게 그 줄의 원래 값을 쓴다
    if (sensitiveCols_(sheetName, kind).length) {
      var rawRow = readTab_(sheetName, kind, true).filter(function (r) { return r.id === id; })[0];
      if (rawRow) before = rawRow;
    }
    var sh = getSheet_(kind, sheetName);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(cellToString_);
    var after = {};
    headers.forEach(function (h) { after[h] = before[h]; });
    Object.keys(patch).forEach(function (k) {
      if (k === 'id' || k === 'created_at' || k === 'created_by') return;
      after[k] = patch[k];
    });
    after.updated_at = nowIso_();
    after.updated_by = actorEmail || '';
    var range = sh.getRange(before._row, 1, 1, headers.length);
    range.setNumberFormat('@');
    range.setValues([toRowArray_(headers, after)]);
    invalidate_(kind, sheetName);
    var cleanBefore = {};
    headers.forEach(function (h) { cleanBefore[h] = before[h]; });
    writeAudit_(sheetName, id, 'update', cleanBefore, after, actorEmail, kind);
    return after;
  });
}

/**
 * audit_log 기록. 락 안에서 부른다(appendRecord_가 바깥 락을 그대로 쓴다).
 * 상담일지(kind 'counsel')의 content·agreement와 6단계 글 칸(AUDIT_TEXT_COLS)은 글자 수만 남긴다 — 상담 내용이 운영 DB로 복사되지 않게(CLAUDE.md 6).
 * JSON.stringify의 replacer라 행 객체와 bulk_update의 {id: {열: 값}} 모양 모두 가려진다.
 * 그래서 옛 상담 글은 어디에도 남지 않는다: 상담 content·agreement는 제자리에서 고치지 말고 '취소' + 새 행으로 바로잡는다(결정 42).
 */
function writeAudit_(sheetName, rowId, action, before, after, actorEmail, kind, detail) {
  var hidden = sensitiveCols_(sheetName, kind);   // 개인 연락처 열은 값을 남기지 않는다(결정 76) — 바뀌었다는 표시만
  var text = auditTextCols_(sheetName, kind);     // 글 칸은 글자 수만(결정 42)
  var mask = text.length ? function (k, v) {
    return text.indexOf(k) >= 0 && v ? '(내용 생략, ' + String(v).length + '자)' : v;
  } : hidden.length ? function (k, v) {
    return hidden.indexOf(k) >= 0 && v ? '(연락처 생략)' : v;
  } : null;
  appendRecord_('audit_log', {
    sheet: (kind && kind !== 'db' ? kind + '/' : '') + sheetName,
    row_id: rowId || '',
    action: action,
    before: before ? JSON.stringify(before, mask) : '',
    after: after ? JSON.stringify(after, mask) : '',
    detail: detail || ''
  }, actorEmail, 'db', { skipAudit: true });
}

/**
 * 권한 거부 기록. 아무 구글 계정이나 접속할 수 있으므로 같은 계정·같은 기능의 거부는
 * 10분에 한 번만 남긴다(audit_log 도배 방지). 락을 짧게 시도하고, 못 얻으면 넘어간다
 * (거부 기록 때문에 화면이 멈추면 안 되므로).
 */
var DENY_LOG_INTERVAL_SEC = 600;

function logDenied_(actorEmail, action, detail) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'deny:' + Utilities.base64EncodeWebSafe(String(actorEmail || '-') + '|' + action).slice(0, 200);
    if (cache.get(key)) return;
    withLock_(function () {
      // 상세는 500자로 자른다(큰 입력 한 번으로 감사 쓰기가 실패하지 않게). 10분 제한 캐시는 기록에 성공한 뒤에 둔다
      writeAudit_('-', '', 'denied:' + action, null, null, actorEmail || '(이메일 없음)', 'db', String(detail === undefined ? '' : detail).slice(0, 500));
    }, 2000);
    cache.put(key, '1', DENY_LOG_INTERVAL_SEC);
  } catch (e) {
    console.warn('거부 기록 생략: ' + e.message);
  }
}

/**
 * 여러 행을 한 번에 쓴다(가짜 데이터·기본값 시드, 명단·좌석·특이사항 저장).
 * audit_log after에는 새 행 id 목록(JSON 배열)만 남긴다(행 값은 행의 created_*와 이후 수정 기록으로 본다).
 * 칸 한도를 넘지 않게 AUDIT_CHUNK_CHARS 단위로 나눠 여러 줄로 쓴다.
 */
function bulkAppend_(sheetName, rows, actorEmail, kind) {
  if (!rows.length) return;
  kind = kind || 'db';
  withLock_(function () {
    var sh = getSheet_(kind, sheetName);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(cellToString_);
    var now = nowIso_();
    var ids = [];
    var values = rows.map(function (r) {
      var rec = {};
      Object.keys(r).forEach(function (k) { rec[k] = r[k]; });
      rec.id = rec.id || Utilities.getUuid();
      rec.created_at = rec.updated_at = now;
      rec.created_by = rec.updated_by = actorEmail;
      ids.push(String(rec.id));
      return toRowArray_(headers, rec);
    });
    var firstRow = sh.getLastRow() + 1;
    ensureRows_(sh, firstRow, values.length);
    var range = sh.getRange(firstRow, 1, values.length, headers.length);
    range.setNumberFormat('@');
    range.setValues(values);
    invalidate_(kind, sheetName);
    // 감사 기록: JSON 배열 길이 = 1 + Σ(JSON 문자열 길이 + 쉼표 1)
    var chunks = [[]], size = 1;
    ids.forEach(function (id) {
      var add = JSON.stringify(id).length + 1;
      if (chunks[chunks.length - 1].length && size + add > AUDIT_CHUNK_CHARS) { chunks.push([]); size = 1; }
      chunks[chunks.length - 1].push(id); size += add;
    });
    chunks.forEach(function (ch, i) {
      writeAudit_(sheetName, '', 'bulk_create', null, ch, actorEmail, kind,
        rows.length + '행 (일괄 추가' + (chunks.length > 1 ? ' ' + (i + 1) + '/' + chunks.length : '') + ')');
    });
  });
}

/**
 * 여러 행을 한 번에 고친다(명단 업로드처럼 수십~수백 행). 시트를 한 번 읽고 한 번 쓴다.
 * audit_log에는 바뀐 칸의 이전·이후 값을 남긴다: before = {id: {열: 이전}}, after = {id: {열: 이후}}.
 * 한 칸에 5만 자를 못 넣으므로 크면 여러 줄로 나눠 쓴다. 행마다 한 줄씩 쓰지 않는다(시간 한도).
 * @param {{id:string, patch:Object}[]} patches
 * @return {number} 실제로 바뀐 행 수
 */
var AUDIT_CHUNK_CHARS = 20000;   // before·after 각각 이 글자 수 안(시트 칸 한도 5만자보다 넉넉히 작게)

function bulkUpdateRecords_(sheetName, patches, actorEmail, kind) {
  kind = kind || 'db';
  if (!patches || !patches.length) return 0;
  return withLock_(function () {
    invalidate_(kind, sheetName);
    var sh = getSheet_(kind, sheetName);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(cellToString_);
    var rows = readAll_(sheetName, kind);
    var byId = {}, dup = {};
    rows.forEach(function (r) { if (byId[r.id]) dup[r.id] = true; byId[r.id] = r; });
    var firstRow = 2;
    var values = rows.length ? sh.getRange(firstRow, 1, sh.getLastRow() - 1, headers.length).getValues() : [];
    var now = nowIso_();
    var changed = [];   // [{id, before:{col:old}, after:{col:new}}]
    patches.forEach(function (p) {
      var row = p.id === undefined || p.id === null || String(p.id).trim() === '' ? null : byId[p.id];
      if (!row) throw new Error('기록을 찾을 수 없습니다: ' + p.id);
      if (dup[p.id]) throw new Error('같은 id의 줄이 여러 개라 고칠 수 없습니다(' + sheetName + '). 시트 소유자에게 알려 주세요.');
      var idx = row._row - firstRow;
      var before = {}, after = {};
      Object.keys(p.patch).forEach(function (k) {
        if (k === 'id' || k === 'created_at' || k === 'created_by') return;
        var c = headers.indexOf(k);
        if (c < 0) throw new Error('없는 열입니다: ' + sheetName + '.' + k);
        var v = p.patch[k] === undefined || p.patch[k] === null ? '' : String(p.patch[k]);
        var old = cellToString_(values[idx][c]);
        if (old !== v) { before[k] = old; after[k] = v; values[idx][c] = v; }
      });
      if (Object.keys(after).length) {
        values[idx][headers.indexOf('updated_at')] = now;
        values[idx][headers.indexOf('updated_by')] = actorEmail || '';
        changed.push({ id: p.id, before: before, after: after });
      }
    });
    if (!changed.length) return 0;
    var range = sh.getRange(firstRow, 1, values.length, headers.length);
    range.setNumberFormat('@');
    range.setValues(values);
    invalidate_(kind, sheetName);
    // 감사 기록: 칸 한도를 넘지 않게 덩어리로 나눠 쓴다
    var chunks = [], cur = { before: {}, after: {}, n: 0, size: 0 };
    changed.forEach(function (c) {
      var size = JSON.stringify(c.before).length + JSON.stringify(c.after).length + c.id.length + 10;
      if (cur.n && cur.size + size > AUDIT_CHUNK_CHARS) { chunks.push(cur); cur = { before: {}, after: {}, n: 0, size: 0 }; }
      cur.before[c.id] = c.before; cur.after[c.id] = c.after; cur.n++; cur.size += size;
    });
    chunks.push(cur);
    chunks.forEach(function (ch, i) {
      writeAudit_(sheetName, '', 'bulk_update', ch.before, ch.after, actorEmail, kind,
        changed.length + '행 변경 중 ' + ch.n + '행' + (chunks.length > 1 ? ' (' + (i + 1) + '/' + chunks.length + ')' : ''));
    });
    return changed.length;
  });
}
