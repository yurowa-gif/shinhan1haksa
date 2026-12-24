/* D28 정적 시안: 8단계(운영 준비) 관리자 화면 두 개 — 설정, 교사 계정. 브라우저에서 돈다(design/preview/stage8.js가 stage2-screens.js의 도우미 + Styles·Client·Components와 함께 묶는다).
   실제 화면 코드가 아니다 — 서버를 부르지 않고, 이름·이메일·날짜·숫자는 모두 가짜다. 결정 88 안(감색 면 + 살구 신호) 그대로.
   가짜 오늘 = 2027년 2월 22일(월). 보는 사람은 관리자 한선생.
   설명서: docs/design/stage8/screens.md */

/* 시안 전용 스타일. 색은 토큰만 쓴다 */
(function () {
  var css = '.set-g{margin:16px 4px 4px;font-weight:700}.set-g:first-child{margin-top:0}' +
    '.ld-row .pill{white-space:nowrap;flex:0 0 auto}' +
    '.vrow{display:flex;align-items:center;gap:8px;min-height:var(--tap);padding:4px 0;border-bottom:1px solid var(--line);word-break:keep-all}.vrow:last-child{border-bottom:0}' +
    '.vrow .vname{flex:1 1 auto;min-width:0}.vrow.gone .vname>span:first-child{text-decoration:line-through;color:var(--muted-ink)}.vrow .btn{flex:0 0 auto}' +
    '.vadd{display:flex;gap:8px;align-items:flex-end;margin-top:12px}.vadd .field{flex:1 1 auto;margin:0}.vadd .btn{flex:0 0 auto}' +
    '.diff{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;font-size:1.15rem;font-weight:700;margin:4px 0 8px}.diff .was{color:var(--muted-ink);font-weight:400;text-decoration:line-through}' +
    '.kvs{margin:8px 0 0}.kvs dt{color:var(--muted);font-size:var(--font-sm);margin-top:10px}.kvs dt:first-child{margin-top:0}.kvs dd{margin:0;word-break:keep-all}' +
    '.pair{display:grid;grid-template-columns:1fr 5.5em;gap:8px;align-items:center;padding:4px 0;border-bottom:1px solid var(--line);word-break:keep-all}.pair:last-child{border-bottom:0}.pair input{min-height:var(--tap);width:100%;font:inherit;padding:0 10px;border:1px solid var(--field-line);border-radius:var(--radius-sm)}' +
    '.role{padding:4px 0;border-bottom:1px solid var(--line)}.role:last-child{border-bottom:0}.role .muted{margin:-6px 0 6px 36px;font-size:var(--font-sm);word-break:keep-all}' +
    '.urow-pills{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}';
  document.head.appendChild(el('style', { text: css }));
})();

/* ───────── 도우미 ───────── */
function p(text, cls) { return el('div', { class: cls || 'muted', style: 'word-break:keep-all', text: text }); }
function btn(text, kind, disabled) { var b = el('button', { type: 'button', class: 'btn ' + (kind || 'secondary') + ' row-btn', text: text }); if (disabled) b.disabled = true; return b; }
function kvs(rows) { var dl = el('dl', { class: 'kvs' }); rows.forEach(function (r) { dl.appendChild(el('dt', { text: r[0] })); dl.appendChild(el('dd', {}, [].concat(r[1]))); }); return dl; }
function notice(kind, text) { return el('div', { class: 'notice ' + kind, style: 'word-break:keep-all', text: text }); }
function diff(was, now) { return el('div', { class: 'diff' }, [el('span', { class: 'was', text: was }), el('span', { 'aria-hidden': 'true', text: '→' }), el('span', { text: now })]); }

/* ═════════ 설정 값(가짜 "지금 값"). name·use는 규칙 세션(R32)이 정할 말의 초안이다 ═════════ */
var TYPES = ['병결', '병지각', '병조퇴', '가정사유(가족여행 포함)', '학원(보강 포함)', '학사 외 프로그램', '학사 내 프로그램(파워클래스·면접특강 등)', '미인정지각', '미인정조퇴', '미인정결석', '기타'];
var SHORT = ['병결', '병지', '병조', '가정', '학원', '외부', '내부', '무지', '무조', '무결', '기타'];
var SET = [
  { g: '자습 시간', items: [
    { k: 'study.weekday.start', name: '월~목 자습 시작', val: '18:30', def: '18:30' },
    { k: 'study.weekday.end', name: '월~목 자습 종료', val: '23:50', def: '23:50', use: '월~목 출석부의 마지막 칸이 끝나는 시각입니다. 자습 일정·블록 화면이 이 시각까지 칸을 만듭니다.' },
    { k: 'study.fri.start', name: '금요일 자습 시작', val: '18:30', def: '18:30' },
    { k: 'study.fri.end', name: '금요일 자습 종료', val: '22:30', def: '23:00', by: '한선생 · 2027년 2월 18일 16:40' },
    { k: 'study.sat.start', name: '토요일 자습 시작', val: '09:00', def: '09:00' },
    { k: 'study.sat.end', name: '토요일 자습 종료', val: '17:00', def: '17:00' },
    { k: 'study.sun.start', name: '일요일 자습 시작', val: '14:00', def: '14:00' },
    { k: 'study.sun.end', name: '일요일 자습 종료', val: '22:00', def: '22:00' }] },
  { g: '급식', items: [
    { k: 'meal.morning_cutoff', name: '급식 변경 당일 마감', val: '11:30', def: '11:30' }] },
  { g: '특이사항', items: [
    { k: 'exception.types', name: '사전 특이사항 유형', val: '11가지', def: '11가지', use: '사전 특이사항을 적을 때 고르는 유형 목록입니다. 학생·담임·출결 담당 화면에 같은 목록이 나옵니다.' },
    { k: 'exception.auto_out_types', name: '자동 1OUT 유형', val: '3가지', def: '3가지', use: '출결 담당이 이 유형으로 확정하면 그 자리에서 1OUT이 기록됩니다.' },
    { k: 'exception.type_short', name: '출석부에 쓰는 짧은 이름', val: '11쌍', def: '11쌍', use: '출석부 칸은 좁아서 유형을 두 글자로 줄여 찍습니다.' }] },
  { g: '출석부·인쇄', items: [
    { k: 'print.title', name: '출석부 제목', val: '신한1학사 출석부', def: '신한학사 출석부', by: '한선생 · 2027년 2월 10일 09:12', use: '출석부 맨 위에 찍히는 제목입니다.' },
    { k: 'attendance.legend', name: '출석부 범례', val: '○ 출석, × 결석, △ 지각, 조 조퇴, 학 학원, 가 가정', def: '○ 출석, × 결석, △ 지각, 조 조퇴, 학 학원, 가 가정', locked: true, use: '지금 출석부는 이 값을 읽지 않고 정해진 범례를 인쇄합니다. 그래서 여기서 고치지 않습니다.' },
    { k: 'print.vacant_label', name: '빈 좌석 표기', val: '공석', def: '공석' },
    { k: 'attendance.end_type_day_types', name: '23:00 종료를 표시하는 요일', val: '월~목', def: '월~목', use: '23시에 끝나는 학생의 마지막 칸에 종료 표시를 하는 요일입니다.' },
    { k: 'attendance.end_label', name: '23:00 종료 학생의 마지막 칸', val: '정상 종료', def: '정상 종료' }] },
  { g: '시간표 제출', items: [
    { k: 'timetable.submit_start_day', name: '제출 시작일(매월)', val: '25일', def: '25일', use: '학생이 다음 달 시간표를 낼 수 있게 되는 날입니다. 이날부터 학생 홈에 "시간표를 내 주세요"가 나옵니다.' },
    { k: 'timetable.submit_end_day', name: '제출 마감', val: '말일', def: '말일' }] },
  { g: '고르는 목록', items: [
    { k: 'counsel.types', name: '상담 유형', val: '7가지', def: '7가지' },
    { k: 'event.kinds', name: '월별 일정 종류', val: '5가지', def: '5가지' },
    { k: 'facility.names', name: '시설 이름', val: '3곳', def: '2곳', by: '한선생 · 2027년 2월 20일 11:05' }] }
];
function setItem(k) { var hit = null; SET.forEach(function (g) { g.items.forEach(function (i) { if (i.k === k) hit = i; }); }); return hit; }
function changedPill() { return UI.statusPill('mute', '기본값과 다름'); }
function setList(current) {
  var box = el('div', { class: 'card ld-list' });
  SET.forEach(function (g) {
    box.appendChild(el('div', { class: 'set-g', text: g.g }));
    g.items.forEach(function (i) {
      box.appendChild(el('div', { class: 'ld-row' }, [el('button', { type: 'button', class: 'ld-pick', 'aria-current': i.k === current ? 'true' : 'false' }, [el('span', { class: 'ld-name', text: i.name }), el('span', { class: 'muted', text: i.val })]), i.locked ? UI.statusPill('mute', '여기서 고치지 않음') : i.val !== i.def ? changedPill() : null]));
    });
  });
  return box;
}
/** 설정 화면 틀: 목록 | 값 하나(노트북은 두 칸, 휴대폰은 번갈아). detail이 없으면 목록만 */
function setScreen(root, note, current, detail, bar) {
  var m = frame(root, { title: '설정', who: '한선생', note: note, bar: bar });
  m.classList.add('wide');
  if (!current) m.appendChild(notice('info', '여기서 바꾼 값은 앱 전체에 반영됩니다. 한 번에 한 값만 고치고, 저장하기 전에 무엇이 바뀌는지 먼저 보여 드립니다.'));
  var det = el('div', { class: 'ld-detail' }, detail || [el('div', { class: 'ld-empty muted', text: '왼쪽에서 값을 고르면 여기에서 고칩니다.' })]);
  m.appendChild(el('div', { class: 'ld' + (detail ? ' has-detail' : '') }, [setList(current), det]));
  return m;
}
/** 값 하나의 머리 카드: 이름·어디에 쓰이는지·지금 값·기본값·마지막으로 바꾼 사람 */
function setHead(i, nowText, defText) {
  var changed = i.val !== i.def;
  return card(i.name, [p(i.use || ''), kvs([
    ['지금 값', [el('b', { text: nowText || i.val }), changed ? el('span', { style: 'margin-left:8px' }, [changedPill()]) : null]],
    ['기본값', defText || i.def],
    ['마지막으로 바꾼 사람', i.by || '아직 바꾼 적이 없습니다(기본값 그대로)']
  ]), el('div', { style: 'margin-top:12px' }, [btn('목록으로')])]);
}
function timeField(label, value, error) {
  var f = UI.field(label, el('input', { type: 'time', value: value }), { hint: '기기에 따라 오전·오후로 보입니다. 미리 보기에서 24시간(예: 23:30)으로 다시 보여 드립니다.' });
  if (error) f.setError(error);
  return f;
}

/* ═════════ 0. 들어가는 길 ═════════ */
def('a-home-entry', '관리자 · 들어가는 길', '관리자 홈 "전체 기능"의 운영 설정 묶음', {}, function (root) {
  root.appendChild(el('header', { class: 'top' }, [el('h1', { text: '신한1학사 · 관리자' }), el('div', { class: 'who', text: '한선생' })]));
  var m = el('main', { class: 'home' }); root.appendChild(m);
  m.appendChild(noteBox('관리자 홈 · 새 카드를 만들지 않는다. "전체 기능"의 "운영 설정" 묶음 끝에 줄 두 개("설정", "교사 계정")만 더한다. 숫자 배지는 없다(처리할 일이 아니다).'));
  m.appendChild(UI.featureList([
    { title: '출결', items: [{ text: '사전 특이사항', href: '#', badge: 3 }, { text: '출결 결과 정리', href: '#' }, { text: '학사 프로그램', href: '#' }, { text: '출석부', href: '#' }, { text: '좌석표', href: '#' }, { text: '떨어뜨릴 짝', href: '#' }] },
    { title: '학생·생활', items: [{ text: 'OUT 기록', href: '#', badge: 1 }, { text: '서류 체크리스트', href: '#' }, { text: '상담일지', href: '#' }, { text: '상담 신청', href: '#' }, { text: '연락처', href: '#' }, { text: '시간표', href: '#' }] },
    { title: '운영 설정', items: [{ text: '운영 기간', href: '#' }, { text: '명단 올리기', href: '#' }, { text: '교육과정 올리기', href: '#' }, { text: '자습 일정·블록', href: '#' }, { text: '설정', href: '#' }, { text: '교사 계정', href: '#' }] }
  ]));
});

/* ═════════ 1. 설정 ═════════ */
def('a-set-list', '관리자 · 설정', '설정 목록(묶음 6개, 값 22개)', {}, function (root) {
  setScreen(root, '관리자 화면 · 묶음은 관리자가 자주 찾는 순서다. 줄마다 이름과 지금 값이 보이고, 기본값과 다른 값에만 회색 꼬리표 "기본값과 다름"이 붙는다(지금 사실만 말한다). 줄을 누르면 그 값 하나가 열린다.');
});
def('a-set-time', '관리자 · 설정', '값 하나 열기: 시각', {}, function (root) {
  var i = setItem('study.weekday.end');
  setScreen(root, '관리자 화면 · 시각 값. 맨 위에 "이 값이 어디에 쓰이는지"가 한 줄로 있고, 지금 값·기본값·마지막으로 바꾼 사람이 보인다. 고친 뒤 [미리 보기]를 눌러야 저장할 수 있다.', i.k,
    [setHead(i), card('고치기', [timeField('새 값', '23:30')])], [{ text: '미리 보기', kind: 'primary' }]);
});
def('a-set-time-preview', '관리자 · 설정', '미리 보기: 무엇이 바뀌는지', {}, function (root) {
  var i = setItem('study.weekday.end');
  setScreen(root, '관리자 화면 · [미리 보기]를 누른 뒤. 아직 저장하지 않았다. 바뀌는 값, 어디에 언제부터 반영되는지, 조심할 것을 보여 준다. 입력 칸을 다시 건드리면 이 카드는 사라지고 [미리 보기]로 돌아간다.', i.k,
    [setHead(i), card('고치기', [timeField('새 값', '23:30')]),
      card('바뀌는 것 (아직 저장하지 않았습니다)', [diff('23:50', '23:30'),
        p('오늘부터 새로 여는 출석부에 반영됩니다.', ''), p('이미 받아 둔 출석부 PDF와 지난 날짜의 기록은 바뀌지 않습니다.'),
        notice('warn', '자습 일정·블록에 23:30 뒤에 끝나는 칸이 1개 있습니다(5교시 22:40~23:50). 저장한 뒤 자습 일정·블록 화면에서 칸을 맞춰 주세요.')])],
    [{ text: '저장', kind: 'primary' }, { text: '다시 고치기', kind: 'secondary' }]);
});
def('a-set-confirm', '관리자 · 설정', '저장 확인 시트', { sheet: true }, function (root) {
  var i = setItem('study.weekday.end');
  setScreen(root, '관리자 화면 · [저장]을 누르면 한 번 더 묻는다. 시트에는 값 이름, 바뀌는 값, 반영되는 때, 기록에 남는다는 것만 있다. 포커스는 [돌아가기].', i.k,
    [setHead(i), card('바뀌는 것 (아직 저장하지 않았습니다)', [diff('23:50', '23:30')])], [{ text: '저장', kind: 'primary' }, { text: '다시 고치기', kind: 'secondary' }]);
  UI.confirmSheet({ title: '설정 바꾸기', lead: '월~목 자습 종료', lines: ['23:50 → 23:30', '오늘부터 새로 여는 출석부에 반영됩니다.', '누가 언제 바꿨는지 기록에 남습니다.'], message: '바꿀까요?', confirmText: '바꾸기', onconfirm: function () {} });
});
def('a-set-saved', '관리자 · 설정', '저장한 뒤', {}, function (root) {
  var i = { k: 'study.weekday.end', name: '월~목 자습 종료', val: '23:30', def: '23:50', by: '한선생 · 2027년 2월 22일 14:10', use: setItem('study.weekday.end').use };
  var m = setScreen(root, '관리자 화면 · 저장한 뒤. 초록 상자에 "어디에 언제부터 반영되는지"가 한 줄로 남고, 머리 카드의 지금 값·"기본값과 다름"·마지막으로 바꾼 사람이 바로 바뀐다. 기본값과 다를 때만 [기본값으로 되돌리기]가 나오고, 누르면 같은 미리 보기 → 확인을 거친다.', i.k,
    [notice('ok', '바꿨습니다. 오늘부터 새로 여는 출석부에 23:30으로 반영됩니다. 이미 받아 둔 PDF는 그대로입니다.'), setHead(i),
      card('고치기', [timeField('새 값', '23:30'), el('div', { style: 'margin-top:8px' }, [btn('기본값(23:50)으로 되돌리기')])])], [{ text: '미리 보기', kind: 'primary', disabled: true }]);
  var row = m.querySelector('.ld-pick[aria-current="true"]'); if (row) { row.querySelector('.muted').textContent = '23:30'; row.parentNode.appendChild(changedPill()); }
});
def('a-set-error', '관리자 · 설정', '저장할 수 없는 값(검사 실패)', {}, function (root) {
  var i = setItem('study.weekday.end');
  setScreen(root, '관리자 화면 · 규칙 검사에 걸린 값. 입력 칸 바로 아래에 무엇이 틀렸고 어떻게 고치는지가 나오고, [저장]은 나오지 않는다. 아무것도 저장되지 않았다.', i.k,
    [setHead(i), card('고치기', [timeField('새 값', '18:00', '종료는 시작(18:30)보다 늦어야 합니다. 18:31부터 23:59 사이로 적어 주세요.'), p('저장하지 않았습니다. 지금 값은 23:50 그대로입니다.')])],
    [{ text: '미리 보기', kind: 'primary' }]);
});

/* 목록 값: 한 줄에 하나. 빼기·되살리기·더하기 */
function moveBtn(up, off) { var b = el('button', { type: 'button', class: 'btn secondary', style: 'flex:0 0 48px;min-width:48px;padding:0', 'aria-label': up ? '위로' : '아래로', text: up ? '↑' : '↓' }); if (off) b.disabled = true; return b; }
function valueRows(rows) {
  var live = rows.filter(function (r) { return r.state !== 'gone'; });
  return el('div', {}, rows.map(function (r) {
    var kids = [el('span', { class: 'vname' }, [el('span', { text: r.t }), r.state === 'new' ? el('span', { style: 'display:block;margin-top:2px' }, [UI.statusPill('mute', '새로 더함')]) : null, r.state === 'gone' ? el('span', { style: 'display:block;margin-top:2px' }, [UI.statusPill('mute', '빼는 중')]) : null])];
    if (r.state === 'gone') kids.push(btn('되살리기'));
    else { kids.push(moveBtn(true, live[0] === r)); kids.push(moveBtn(false, live[live.length - 1] === r)); kids.push(btn('빼기')); }
    return el('div', { class: 'vrow' + (r.state === 'gone' ? ' gone' : '') }, kids);
  }));
}
function addRow(label, value, error) {
  var f = UI.field(label, el('input', { type: 'text', value: value || '' }));
  if (error) f.setError(error);
  return el('div', { class: 'vadd' }, [f, btn('더하기')]);
}
var TYPE_ROWS = TYPES.map(function (t) { return { t: t, state: t === '학사 외 프로그램' ? 'gone' : '' }; }).concat([{ t: '대회 참가', state: 'new' }]);
def('a-set-list-edit', '관리자 · 설정', '값 하나 열기: 목록(더하고 빼기)', {}, function (root) {
  var i = setItem('exception.types');
  setScreen(root, '관리자 화면 · 목록 값. 쉼표를 치지 않는다 — 한 줄에 하나씩 보이고 [↑]·[↓]·[빼기]·[되살리기]·[더하기]로 고친다(이름이 길어 칩보다 줄이 읽기 쉽다). 여기 순서가 곧 고르는 화면의 순서다. 맨 위 줄의 [↑]와 맨 아래 줄의 [↓]는 꺼져 있다. 뺀 줄은 저장 전까지 줄이 그어진 채 남는다.', i.k,
    [setHead(i, '11가지', '11가지(기본 목록)'), card('고치기', [p('위에서부터 이 순서대로 고르는 화면에 나옵니다.'), valueRows(TYPE_ROWS), addRow('새 유형', '')])], [{ text: '미리 보기', kind: 'primary' }]);
});
def('a-set-list-warn', '관리자 · 설정', '미리 보기: 이미 쓰인 값을 뺄 때', {}, function (root) {
  var i = setItem('exception.types');
  setScreen(root, '관리자 화면 · 이미 기록에 쓰인 값을 빼려 할 때. 막지 않고 숫자와 함께 알린다 — 지난 기록은 그대로 남고 새로 고를 수만 없게 된다. 짝이 되는 다른 값(짧은 이름)이 어떻게 되는지도 한 줄로.', i.k,
    [setHead(i, '11가지', '11가지(기본 목록)'),
      card('바뀌는 것 (아직 저장하지 않았습니다)', [
        kvs([['빼는 것', '학사 외 프로그램'], ['더하는 것', '대회 참가']]),
        notice('warn', '"학사 외 프로그램"으로 이미 기록된 12건은 그대로 남고, 새로 고를 수만 없습니다.'),
        p('"대회 참가" — 출석부에 쓰는 짧은 이름이 아직 없습니다. 정하기 전에는 출석부에 "대회 참가" 그대로 찍힙니다. 저장한 뒤 "출석부에 쓰는 짧은 이름"에서 정해 주세요.', ''),
        p('지금부터 새로 적는 사전 특이사항에 반영됩니다.')])],
    [{ text: '저장', kind: 'primary' }, { text: '다시 고치기', kind: 'secondary' }]);
});
def('a-set-list-blocked', '관리자 · 설정', '뺄 수 없는 값(다른 설정이 쓰는 중)', {}, function (root) {
  var i = setItem('exception.types');
  var rows = TYPES.map(function (t) { return { t: t, state: t === '미인정지각' ? 'gone' : '' }; });
  setScreen(root, '관리자 화면 · 다른 설정이 쓰고 있어 뺄 수 없는 값. [미리 보기]를 누르면 저장 단추 대신 까닭과 먼저 할 일이 나온다. 어느 설정인지 이름으로 말하고 그 값으로 가는 줄을 둔다.', i.k,
    [setHead(i, '11가지', '11가지(기본 목록)'), card('고치기', [valueRows(rows),
      el('div', { class: 'error', role: 'alert', style: 'margin-top:12px;word-break:keep-all', text: '"미인정지각" — 자동 1OUT 유형에 들어 있어 뺄 수 없습니다. 먼저 자동 1OUT 유형에서 빼 주세요.' }),
      UI.rowLink({ href: '#', text: '자동 1OUT 유형 열기' }), p('저장하지 않았습니다.')])],
    [{ text: '미리 보기', kind: 'primary' }]);
});
def('a-set-subset', '관리자 · 설정', '값 하나 열기: 정해진 것 중에서 고르기', {}, function (root) {
  var i = setItem('exception.auto_out_types');
  var on = { '미인정지각': 1, '미인정조퇴': 1, '미인정결석': 1 };
  setScreen(root, '관리자 화면 · 다른 목록 안에서만 고를 수 있는 값(자동 1OUT 유형, 23:00 종료를 표시하는 요일). 글자를 치지 않고 체크만 한다. OUT이 걸린 값이라 "이미 준 OUT은 그대로"를 고치기 전에 보여 준다.', i.k,
    [setHead(i, '미인정지각, 미인정조퇴, 미인정결석', '미인정지각, 미인정조퇴, 미인정결석'),
      card('고치기', [p('사전 특이사항 유형 11가지 가운데 고릅니다.')].concat(TYPES.map(function (t) { return checkRow(t, !!on[t]); })).concat([p('바꿔도 이미 기록된 OUT은 그대로입니다. 지금부터 확정하는 것만 달라집니다.')]))],
    [{ text: '미리 보기', kind: 'primary' }]);
});
def('a-set-days', '관리자 · 설정', '값 하나 열기: 요일 고르기(휴일 포함)', {}, function (root) {
  var i = setItem('attendance.end_type_day_types');
  setScreen(root, '관리자 화면 · 정해진 것 중 고르기의 두 번째 값. 선택지는 월~목·금·토·일·휴일 다섯 칸이다(결정 72). 하나도 고르지 않으면 어느 요일에도 종료 표시를 하지 않는다는 뜻이라 저장할 수 있고, 미리 보기에서 그렇게 말한다.', i.k,
    [setHead(i), card('고치기', [checkRow('월~목', true), checkRow('금', false), checkRow('토', false), checkRow('일', false), checkRow('휴일', false)])],
    [{ text: '미리 보기', kind: 'primary' }]);
});
def('a-set-locked', '관리자 · 설정', '여기서 고치지 않는 값', {}, function (root) {
  var i = setItem('attendance.legend');
  setScreen(root, '관리자 화면 · 이 화면에서 고치지 않는 값(출석부 범례). 목록에서는 회색 꼬리표 "여기서 고치지 않음", 열면 까닭 한 줄과 지금 값만 보이고 "고치기" 카드와 아래 바가 없다. 숨기지 않고 보여 주는 까닭: 설정 시트에는 있는 값이라 "어디 갔지?"가 되지 않게.', i.k,
    [card(i.name, [notice('info', i.use), kvs([['지금 값', i.val]]), el('div', { style: 'margin-top:12px' }, [btn('목록으로')])])]);
});
def('a-set-pairs', '관리자 · 설정', '값 하나 열기: 짝 목록(유형 → 짧은 이름)', {}, function (root) {
  var i = setItem('exception.type_short');
  var list = TYPES.concat(['대회 참가']), shorts = SHORT.concat(['']);
  setScreen(root, '관리자 화면 · 짝 목록. 왼쪽 유형은 "사전 특이사항 유형"에서 오므로 여기서는 못 바꾸고, 오른쪽 짧은 이름만 고친다. 비어 있는 짝은 무엇으로 찍히는지 알려 준다. 두 글자를 넘으면 칸에서 잘린다는 것을 미리 말한다.', i.k,
    [setHead(i, '11쌍 · 비어 있는 것 1개', '11쌍(기본 목록)'),
      card('고치기', [p('출석부 칸에는 두 글자까지 들어갑니다. 유형을 더하거나 빼려면 "사전 특이사항 유형"에서 합니다.'),
        el('div', {}, list.map(function (t, n) { return el('div', { class: 'pair' }, [el('span', { text: t }), el('input', { type: 'text', value: shorts[n], maxlength: '2', 'aria-label': t + '의 짧은 이름', placeholder: '두 글자' })]); })),
        p('"대회 참가"는 짧은 이름이 비어 있어 출석부에 "대회 참가" 그대로 찍힙니다. 칸이 좁아 글자가 작아지거나 잘릴 수 있습니다.')])],
    [{ text: '미리 보기', kind: 'primary' }]);
});
def('a-set-number', '관리자 · 설정', '값 하나 열기: 숫자', {}, function (root) {
  var i = setItem('timetable.submit_start_day');
  setScreen(root, '관리자 화면 · 숫자 값. 넣을 수 있는 범위를 칸 아래에 적는다. "제출 마감"처럼 숫자 대신 "말일"을 쓸 수 있는 값은 [말일] [날짜 정하기] 두 칸 고르기로 먼저 묻는다.', i.k,
    [setHead(i, '매월 25일', '매월 25일'),
      card('고치기', [UI.field('새 값(일)', el('input', { type: 'number', inputmode: 'numeric', min: '1', max: '28', value: '20' }), { hint: '1부터 28까지. 29~31일은 없는 달이 있어 쓸 수 없습니다.' })])],
    [{ text: '미리 보기', kind: 'primary' }]);
});
def('a-set-text', '관리자 · 설정', '값 하나 열기: 한 줄 글', {}, function (root) {
  var i = setItem('print.title');
  setScreen(root, '관리자 화면 · 한 줄 글. 기본값과 다른 값이라 머리 카드에 "기본값과 다름"과 마지막으로 바꾼 사람·때가 보이고, [기본값으로 되돌리기]가 있다. 인쇄물에 찍히는 글은 길이 제한을 적는다.', i.k,
    [setHead(i), card('고치기', [UI.field('새 값', el('input', { type: 'text', value: '신한1학사 출석부', maxlength: '20' }), { hint: '20자까지. 출석부 한 줄에 들어가는 길이입니다.' }),
      el('div', { style: 'margin-top:8px' }, [btn('기본값(신한학사 출석부)으로 되돌리기')])])],
    [{ text: '미리 보기', kind: 'primary' }]);
});

/* ═════════ 2. 교사 계정 ═════════ */
var ROLES = [
  ['관리자', '모든 화면을 보고, 설정과 계정을 바꿉니다.'],
  ['근무표 담당', '근무표를 짜고, 교대 알림을 받습니다.'],
  ['출결 담당', '학사생 전체의 사전 특이사항을 확인하고 출결 결과를 정리합니다.'],
  ['학사 교사', '근무를 서고, 담당 학생의 상담·입퇴실·급식을 맡습니다.'],
  ['담임', '자기 반 학사생을 보고 특이사항을 요청합니다.']
];
var USERS = [
  { n: '한선생', e: 'teacher1@example.com', r: ['관리자', '학사 교사'], me: true },
  { n: '정선생', e: 'teacher2@example.com', r: ['근무표 담당', '학사 교사'] },
  { n: '이선생', e: 'teacher3@example.com', r: ['출결 담당'] },
  { n: '박선생', e: 'teacher4@example.com', r: ['학사 교사'] },
  { n: '김선생', e: 'teacher5@example.com', r: ['학사 교사', '담임'], hr: '2-1' },
  { n: '최선생', e: 'teacher6@example.com', r: ['담임'], hr: '1-3' },
  { n: '윤선생', e: 'teacher7@example.com', r: ['담임'], hr: '3-2' },
  { n: '강선생', e: 'teacher8@example.com', r: ['학사 교사'] }
];
var OFF = [
  { n: '오선생', e: 'teacher9@example.com', r: ['학사 교사'], off: '2027년 2월 19일에 끔' },
  { n: '문선생', e: 'teacher10@example.com', r: ['담임'], hr: '2-4', off: '2027년 2월 19일에 끔' }
];
function rolePills(u) {
  var out = u.r.map(function (r) { return UI.statusPill('mute', r === '담임' && u.hr ? '담임 ' + u.hr : r); });
  if (u.me) out.push(UI.statusPill('mute', '나'));
  if (u.off) out.push(UI.statusPill('canceled', '꺼짐'));
  return out;
}
function userList(list, current) {
  return el('div', { class: 'card ld-list' }, list.map(function (u) {
    return el('div', { class: 'ld-row' }, [el('button', { type: 'button', class: 'ld-pick', 'aria-current': u.n === current ? 'true' : 'false' }, [
      el('span', { class: 'ld-name', text: u.n }), el('span', { class: 'muted', text: u.off ? u.e + ' · ' + u.off : u.e }), el('span', { class: 'urow-pills' }, rolePills(u))])]);
  }));
}
function userTabs(off) {
  return UI.segmented({ label: '보기', value: off ? 'off' : 'on', options: [{ value: 'on', label: '켜진 계정 8' }, { value: 'off', label: '꺼진 계정 2' }], onchange: function () {} });
}
function usersScreen(root, note, list, current, detail, bar, off) {
  var m = frame(root, { title: '교사 계정', who: '한선생', note: note, bar: bar });
  m.classList.add('wide');
  var left = el('div', {}, [userTabs(off), userList(list, current)]);
  var det = el('div', { class: 'ld-detail' }, detail || [el('div', { class: 'ld-empty muted', text: '왼쪽에서 선생님을 고르면 여기에서 역할을 바꿉니다.' })]);
  m.appendChild(el('div', { class: 'ld' + (detail ? ' has-detail' : '') }, [el('div', { class: 'ld-list' }, [left]), det]));
  return m;
}
/** 역할 고르기. on = {역할:true}, locked = {역할:'까닭'} */
function roleChecks(on, locked) {
  locked = locked || {};
  return el('fieldset', { style: 'border:0;margin:0;padding:0' }, [el('legend', { style: 'font-weight:700;padding:0;margin-bottom:4px', text: '역할 (여러 개 고를 수 있습니다)' })].concat(ROLES.map(function (r) {
    var row = checkRow(r[0], !!on[r[0]]);
    if (locked[r[0]]) row.querySelector('input').disabled = true;
    return el('div', { class: 'role' }, [row, el('div', { class: 'muted', text: locked[r[0]] ? locked[r[0]] : r[1] })]);
  })));
}
function hrFields(g, c) {
  return el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px' }, [selectField('담임 학년', ['고르기', '1학년', '2학년', '3학년'], g || '고르기'), selectField('담임 반', ['고르기', '1반', '2반', '3반', '4반', '5반', '6반', '7반', '8반', '9반'], c || '고르기')]);
}
function userHead(u, lines) {
  return card(u.n, [p(u.e), el('div', { class: 'urow-pills', style: 'margin:8px 0' }, rolePills(u))].concat(lines || []).concat([el('div', { style: 'margin-top:8px' }, [btn('목록으로')])]));
}
function studentNote() {
  return card('', [el('b', { text: '학생·학부모 계정은 여기에 없습니다' }), p('학생과 학부모 계정은 "명단 올리기"에서 관리합니다. 이 화면에서는 고칠 수 없습니다.'), UI.rowLink({ href: '#', text: '명단 올리기 열기' })]);
}

def('a-users-list', '관리자 · 교사 계정', '교사 계정 목록', {}, function (root) {
  var m = usersScreen(root, '관리자 화면 · 줄마다 이름·이메일(작게)·역할 꼬리표·담임 반. 내 계정에는 "나". 위에서 켜진 계정/꺼진 계정을 바꿔 본다. 지우기는 없다 — 끄기만 한다. 이메일은 모두 가짜다.', USERS, '', null, [{ text: '교사 추가', kind: 'primary' }]);
  m.appendChild(studentNote());
});
def('a-users-off-list', '관리자 · 교사 계정', '꺼진 계정 보기', {}, function (root) {
  usersScreen(root, '관리자 화면 · 꺼진 계정. 줄에 "꺼짐"(줄 그은 회색)과 끈 날이 보인다. 꺼진 계정은 들어올 수 없지만 그 선생님이 남긴 기록(근무·상담일지·OUT)은 그대로 있다. 한 명을 열면 [다시 켜기].', OFF, '', null, null, true);
});
def('a-users-off-one', '관리자 · 교사 계정', '꺼진 계정 한 명: 다시 켜기', {}, function (root) {
  var u = OFF[0];
  usersScreen(root, '관리자 화면 · 꺼진 계정 한 명. 역할은 끌 때 그대로 남아 있고(읽기만), [다시 켜기]를 누르면 확인 시트("오선생 계정을 다시 켭니다. 역할: 학사 교사. 켤까요?") 뒤에 켜진다. 역할을 바꾸려면 켠 뒤에 바꾼다.', OFF, u.n,
    [userHead(u, [notice('info', '꺼진 계정입니다. 이 계정으로는 들어올 수 없습니다. 이 선생님이 남긴 기록은 그대로 있습니다.'), kvs([['끈 사람', '한선생 · 2027년 2월 19일 15:02'], ['끌 때의 역할', '학사 교사']])]),
      card('', [btn('다시 켜기', 'primary')])], null, true);
});
def('a-users-add', '관리자 · 교사 계정', '교사 추가', {}, function (root) {
  var m = frame(root, { title: '교사 추가', who: '한선생', bar: [{ text: '추가', kind: 'primary' }, { text: '목록으로', kind: 'secondary' }], note: '관리자 화면 · 이메일·이름·역할(여러 개)·담임이면 반. 역할마다 무엇을 할 수 있는지 한 줄. "담임"을 체크했을 때만 학년·반 칸이 나온다. 이메일은 로그인에 쓰는 구글 계정이라 나중에 바꿀 수 없다고 미리 말한다.' });
  m.appendChild(card('', [inputField('이메일', 'email', 'teacher11@example.com', '선생님이 로그인할 구글 계정입니다. 추가한 뒤에는 바꿀 수 없습니다.'), inputField('이름', 'text', '서선생')]));
  m.appendChild(card('', [roleChecks({ '학사 교사': 1, '담임': 1 }), hrFields('1학년', '5반')]));
});
def('a-users-add-error', '관리자 · 교사 추가', '교사 추가: 오류', {}, function (root) {
  var m = frame(root, { title: '교사 추가', who: '한선생', bar: [{ text: '추가', kind: 'primary' }, { text: '목록으로', kind: 'secondary' }], note: '관리자 화면 · 검사에 걸렸을 때. 맨 위에 몇 군데인지, 칸마다 무엇을 고치면 되는지. 이미 있는 이메일이면 누구 계정인지 말하고(꺼진 계정이면 "다시 켜 주세요"), 담임인데 반이 없으면 반 칸에.' });
  m.appendChild(card('고칠 곳이 2군데 있습니다', [p('추가하지 않았습니다.')]));
  var f = inputField('이메일', 'email', 'teacher9@example.com', '선생님이 로그인할 구글 계정입니다. 추가한 뒤에는 바꿀 수 없습니다.');
  f.setError('이미 있는 계정입니다(오선생, 꺼짐). 새로 추가하지 말고 꺼진 계정에서 다시 켜 주세요.');
  m.appendChild(card('', [f, inputField('이름', 'text', '오선생')]));
  var hr = hrFields('1학년', '');
  m.appendChild(card('', [roleChecks({ '담임': 1 }), hr, el('div', { class: 'error', role: 'alert', style: 'margin-top:8px', text: '담임이면 반을 골라 주세요.' })]));
});
def('a-users-one', '관리자 · 교사 계정', '한 명: 역할·담임 반 바꾸기', {}, function (root) {
  var u = USERS[4];
  usersScreen(root, '관리자 화면 · 한 명을 열어 역할과 담임 반을 바꾼다. 이메일은 못 바꾼다(틀렸으면 끄고 새로 추가). [저장] 뒤 알림 "김선생의 역할을 바꿨습니다. 다음에 화면을 열 때부터 반영됩니다." 맨 아래에 [계정 끄기].', USERS, u.n,
    [userHead(u, [kvs([['마지막으로 바꾼 사람', '한선생 · 2027년 2월 15일 10:20']])]),
      card('역할 바꾸기', [roleChecks({ '학사 교사': 1, '담임': 1 }), hrFields('2학년', '1반'), el('div', { style: 'margin-top:12px' }, [btn('저장', 'primary')])]),
      card('계정 끄기', [p('끄면 이 계정으로 들어올 수 없습니다. 기록은 지워지지 않고, 나중에 다시 켤 수 있습니다.'), el('div', { style: 'margin-top:8px' }, [btn('계정 끄기', 'danger')])])]);
});
def('a-users-self', '관리자 · 교사 계정', '내 계정(마지막 관리자): 못 하는 것', {}, function (root) {
  var u = USERS[0];
  usersScreen(root, '관리자 화면 · 내 계정이면서 관리자가 나 하나뿐일 때. "관리자" 체크 칸이 꺼져 있고 그 아래에 까닭이 있다. [계정 끄기]도 꺼져 있고 까닭과 할 일을 말한다. 관리자가 둘 이상이면 "관리자"는 뺄 수 있고, 내 계정 끄기만 막힌다.', USERS, u.n,
    [userHead(u, []),
      card('역할 바꾸기', [roleChecks({ '관리자': 1, '학사 교사': 1 }, { '관리자': '관리자가 한 분뿐이라 뺄 수 없습니다. 다른 선생님을 먼저 관리자로 정해 주세요.' }), el('div', { style: 'margin-top:12px' }, [btn('저장', 'primary')])]),
      card('계정 끄기', [p('내 계정은 내가 끌 수 없습니다. 다른 관리자 선생님께 부탁해 주세요.'), el('div', { style: 'margin-top:8px' }, [btn('계정 끄기', 'danger', true)])])]);
});
def('a-users-off-confirm', '관리자 · 교사 계정', '계정 끄기 확인 시트(맡은 일이 남아 있을 때)', { sheet: true }, function (root) {
  var u = USERS[2];
  usersScreen(root, '관리자 화면 · [계정 끄기]를 누르면 그 선생님이 지금 맡고 있는 일을 숫자로 보여 주고 묻는다(담당 학생 수·남은 근무 날 수·유일한 출결 담당). 맡은 일이 없으면 위 세 줄 없이 아래 두 줄만 나온다. 빨간 단추, 포커스는 [돌아가기].', USERS, u.n,
    [userHead(u, []), card('계정 끄기', [el('div', { style: 'margin-top:8px' }, [btn('계정 끄기', 'danger')])])]);
  UI.confirmSheet({ title: '계정 끄기', lead: '이선생', lines: ['출결 담당이 이 선생님 한 분뿐입니다. 끄면 사전 특이사항을 확인할 사람이 없습니다.', '담당 학생 28명 · 앞으로 남은 근무 6일이 이 선생님 이름으로 남아 있습니다.', '끄면 이 계정으로 들어올 수 없습니다. 기록은 지워지지 않고, 다시 켤 수 있습니다.'], message: '끌까요?', confirmText: '계정 끄기', danger: true, onconfirm: function () {} });
});
