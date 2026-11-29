# 공통 컴포넌트 (D3) — `UI.*`

코드: `src/ui/Components.html`(전역 이름은 `UI` 하나). 화면 파일은 `renderScreen`/`renderHome` 안에서 부른다.
모양·문구 규칙은 `docs/design/rules.md`. 미리보기: `node design/preview/components.js`(360px PNG, `design/preview/out/`).

## 약속

- **서버를 부르지 않는다.** 데이터와 콜백만 받는다. 저장·조회는 화면 파일이 `call()`로 한다.
- **글자는 모두 textContent.** HTML 문자열을 넣는 방법이 없다(`npm test`가 `innerHTML`류를 막는다).
- 반환값은 DOM 노드다(`el()`처럼 `appendChild`로 붙인다). 값을 읽는 컴포넌트는 노드에 `getValue()`를 붙여 돌려준다.
- 값 형식: 날짜 `'yyyy-MM-dd'`, 시각 `'HH:mm'`, 블록 범위 `'ALL'` 또는 `'HH:mm-HH:mm;…'`(`docs/contracts/vocabulary.md`).
- 누르는 칸은 48px 이상. 색만으로 뜻을 전하지 않는다(선택됨 = ✓ 글자 + 굵은 글씨).
- 이 문서의 `### UI.이름` 목록은 실제 `UI` 키와 같아야 한다(`tests/design/components.test.js`가 검사).

## 상태·알림

### UI.statusPill
`UI.statusPill(kind, text?)` → `span.pill`. kind: `confirmed` `requested` `canceled` `hak` `ga` `byung` `out1` `out2` `todo` `mute`. text를 안 주면 기본 낱말(확정·요청·취소·학·가·병결·1OUT·퇴실 대상·확인 필요). 모르는 kind는 오류를 던진다.

### UI.badge
`UI.badge(n)` → `span.count`. 0 이하는 `null`(`el`의 자식으로 넣으면 건너뜀). 100 이상은 `99+`. 스크린리더용 `aria-label="n건"`.

### UI.emptyState
`UI.emptyState(message, action?)` → **왼쪽 정렬 한 줄**(결정 85). `action = {text, onclick, kind?}`면 버튼 하나를 붙인다. 문구는 다음 할 일을 쓴다(rules.md 5절).

### UI.rowLink
`UI.rowLink({text, href})` 또는 `UI.rowLink({text, onclick})` → `a.row-link` / `button.row-link` — **"열기 ›" 한 줄**(48px, 결정 85). **다른 화면으로 가는 링크는 버튼(`.btn`) 대신 이것을 쓴다.** 홈의 할 일 카드(`card todo`)에서는 그 카드의 **첫 줄 링크만** 폭 가득 코발트 주 버튼 모양이 된다. 저장·확정처럼 실제로 일을 하는 버튼은 계속 `.btn`(`makeBtn`·`UI.actionBar`)이다.

### UI.layoutHome
`UI.layoutHome(root)` — 교사 홈의 카드들을 **맨 위 한 줄(`.home-head`) + 해야 할 일(`.home-main`: `card todo`·`card key`) + 참고(`.home-side`)** 로 다시 놓는다. `Index.html`이 `renderHome` 뒤에 한 번 부른다(학생·학부모 홈은 부르지 않음). 카드는 옮길 뿐 다시 만들지 않는다. 할 일이 없으면 "지금 처리할 일이 없습니다." 한 줄. 휴대폰은 한 줄로 이어지고 840px 이상은 두 열(CSS `.home-cols`).

### UI.layoutPortal
`UI.layoutPortal(root)` — 학생·학부모 홈 본문의 카드를 **왼쪽 열(할 일·OUT·출결) / 오른쪽 열(`card side`: 자리·급식·상담·일정)** 로 나눈다. 맨 위 카드(이름)와 안내 줄은 위에 그대로. `Portal.html`이 홈을 다 그린 뒤 한 번 부른다. 휴대폰은 한 줄, 840px 이상은 두 열(CSS `.pt-cols`).

### UI.cardClass
`UI.cardClass(kind)` → 카드 class 문자열. `'todo'` = **진짜 할 일**(마감·미처리 건수가 0보다 클 때만, 노란 띠 상자), `'key'` = **중요한 숫자·상태**(OUT 등, 코발트 띠 상자), 그 밖(`''`)은 참고 정보(상자 없음, 줄로만 나눔). 0건이면 `todo`를 붙이지 않는다 — 노란 띠가 늘 떠 있으면 아무것도 눈에 안 띈다.

### UI.todoList
`UI.todoList({title:'오늘 처리할 것', items:[{label, count, href, hint}], none})` → 관리자·출결 담당 홈 맨 위 **'오늘 처리할 것'** 카드(D17). 건수가 0보다 큰 줄만 보이고(0건은 숨김), 줄마다 `[건수 | 이름 ›]`을 눌러 그 화면으로 간다. 하나도 없으면 카드 대신 회색 한 줄(`none`, 기본 "지금 처리할 일이 없습니다."). 건수가 있을 때만 노란 띠(`card todo`, 결정 85). 홈 데이터에 있는 숫자만 쓴다.

### UI.featureList
`UI.featureList([{title, items:[{text, href, badge}]}], title?)` → **'전체 기능'** 줄 링크 목록(`<nav class="card rail">`). 카드 수십 장을 대신하고, `badge`(처리할 수)는 `UI.todoList`와 같은 숫자를 재사용한다(0이면 안 보임). 840px 이상에서는 `UI.layoutHome`이 `.rail`을 알아보고 홈 왼쪽 레일 메뉴로 놓는다.

### UI.refreshStamp
`UI.refreshStamp(onrefresh, at?)` → "15:20 기준 · ↻ 새로고침" 한 줄. **실시간이 아니라 불러온 시각**임을 알리고, 누르면 `onrefresh()`(보통 화면을 다시 불러온다). 홈(교사)·포털(학생·학부모)·요청 처리 목록 위에 하나씩. `at`을 안 주면 지금 시각. 순수 함수 `UI.util.clockText(Date)`·`waitedText(requestedAt, today)`('오늘/어제/N일 전 보냄')·`sortWaitedFirst(groups, today)`(하루 넘게 기다린 것을 위로, 새 배열)가 같이 있다(D16 G1·G3).

### UI.toast
`UI.toast(message, {kind:'ok'|'warn'|'info', ms:3000})` → 아래에 잠깐 뜨는 한 줄(`role="status"`). 저장 성공 같은 확인용이고, 되돌릴 수 없는 일의 확인은 `confirmSheet`를 쓴다.

### UI.actionBar
`UI.actionBar(buttons, {mount:true}?)` → `.actionbar`. `buttons = [{text, onclick(e, btn), kind:'primary'|'secondary'|'danger', disabled}]`. `mount`를 주면 body에 붙이고 `main`에 `has-actionbar`를 표시한다. 주 버튼은 한 화면에 하나.

## 입력

### UI.field
`UI.field(label, controlNode, {hint?, name?})` → `.field`. 라벨↔입력 연결, 힌트, 고칠 점 칸(`.fix`)을 만든다. 노드: `control`, `setError(msg | '')`(오류가 있으면 `.invalid`). 이관 후보였던 `localField`를 대체한다(서버 오류의 `field` 이름은 `name`으로 맞춘다).

### UI.dateField
`UI.dateField({label, value?, min?, max?, name?, shortcuts?:[{label, value}], onchange(value)})` → `.field`. 달력 입력 + "3월 3일(수)" 확인 줄 + 바로가기 칩(오늘·내일 같은 값은 화면이 계산해서 준다). 노드: `getValue()`, `setValue(v)`, `setError(msg)`. 시계를 읽지 않는다.

### UI.rangeField
`UI.rangeField({label?, from?, to?, shortcuts?, onchange({from,to,days,valid})})` → `.card`. 시작일을 고르면 종료일이 비었거나 앞서 있을 때 같은 날로 맞춘다(하루 입력은 시작일만 고르면 된다). 종료일이 앞서면 "종료일이 시작일보다 빠릅니다. 종료일을 같은 날이나 뒤로 고쳐 주세요." 노드: `getValue()`, `setValue(from, to)`.

### UI.blockChips
`UI.blockChips({blocks:[{seq,start,end,label}], value?:{all,seqs}, onchange(value)})` → 칩 줄(전체 + 블록별). 블록을 다 고르면 "전체"로 바뀐다. `getValue()` → `{all, seqs, spec, valid}`: `spec`은 `'ALL'` 또는 `'18:00-20:00;22:00-24:00'`, 아무것도 안 골랐으면 `valid:false`. "15:00부터 귀가"는 화면이 시각 입력으로 따로 받는다(`UI.util.blockSpec`는 블록 칩만 다룬다).

### UI.segmented
`UI.segmented({options:[{value,label}], value?, label?, onchange(value)})`(`value`를 안 주면 첫 칸, `value:''`면 아무것도 고르지 않은 상태 — 꼭 골라야 하는 칸) → 2~4개 중 하나 고르기(`role="radiogroup"`). 노드: `getValue()`, `setValue(v)`. 예: 하루 / 기간.

### UI.studentPicker
`UI.studentPicker({students:[{id,name,grade,classNo,number,studentNo}], onpick(student|null), label?, placeholder?, maxResults?:8})` → 검색 + 결과 목록. 이름 일부·초성(ㄱㄱㅇ)·학번 앞자리로 찾고, 고르면 "1. 김가온 · 1-3 5번 [변경]"으로 바뀐다. 결과가 없으면 다음 할 일을 알려 준다. 노드: `getValue()`, `clear()`. 이메일·성별 같은 값은 화면에 쓰지 않는다.

## 시트(아래에서 올라오는 창)

### UI.bottomSheet
`UI.bottomSheet({title, content:Node, actions:[{text,onclick,kind,disabled}], onclose, initialFocus?:0})` → `{open(), close(), el, buttons}`. 바깥 누르기·Esc로 닫히고, 닫으면 포커스가 원래 자리로 돌아간다. **열린 직후 350ms 동안은 시트 안 버튼 클릭을 무시한다**(화면 아래 바 버튼을 빠르게 두 번 누르면 두 번째 탭이 같은 자리에 막 열린 확인 시트의 버튼을 눌러, 확인창을 보지도 않고 저장되는 것을 막는다. `confirmSheet`·`confirmWithReason` 모두 같다).

### UI.confirmSheet
`UI.confirmSheet({title, lead?, lines?, message?, confirmText?:'확인', cancelText?:'취소', danger?, onconfirm, oncancel})` → 열린 시트. 포커스는 **취소** 쪽. 무엇이 바뀌는지 `message`에 한 줄로 쓴다(rules.md 6절). 적용일처럼 꼭 봐야 할 한 줄은 `lead`(크고 굵게, 예 "3월 5일(금)부터 학사 퇴실"), 그 아래 바뀌는 것 목록은 `lines`(문자열 배열). `lead`·`lines`만 주면 `message`는 없어도 된다.

### UI.confirmWithReason
`UI.confirmWithReason({title, message, reasonLabel?:'사유', confirmText?:'확인', minLength?:2, danger?:true, onconfirm(reason), oncancel})` → 열린 시트. 사유를 `minLength`자 이상 적어야 확인 버튼이 켜진다. `onconfirm`에는 앞뒤 공백을 자른 사유가 온다. 사유 저장·`audit_log`는 서버 몫이다.

### UI.shareCheck
`UI.shareCheck({label?:'부모님께 보이기', on, disabled?, itemName?, confirmOff?, onText?, offText?, onKind?, offKind?, onchange(next, done)})` → 한 줄(체크 칸 + 지금 상태 꼬리표 "지금 보이는 중"/"나만 보는 중"). 노드: `setOn(v)`, `isOn()`. `confirmOff`면 끄는 순간 확인 시트("보이기 끄기", 항목 이름 `itemName`, "끄면 부모님 화면에서 바로 사라집니다.", "이미 보신 내용은 되돌릴 수 없습니다.", 결정 92)를 띄우고 확인해야 꺼진다. 꼬리표 글·색 기본값은 "지금 보이는 중"(초록 `confirmed`)/"나만 보는 중"(회색 `mute`)로, **체크하는 순간 저장되는** 화면(보기 화면·상담 기록·탐구 목록)용이다. 제출해야 바뀌는 입력 화면은 `onText`·`offText`·`onKind`·`offKind`로 사실대로 바꾼다(진로 프로필 입력: "제출하면 보임"(`requested`)/"제출해도 나만 봄"(`mute`)). 저장이 끝나면 `done(true)`, 실패하면 `done(false)`로 이전 상태로 되돌린다. 진로 프로필(C50)이 쓰고, 상담·탐구 기록(C49·C52)도 같은 부품을 쓴다.

### UI.versionNav
`UI.versionNav({index, total, label, sub?, onchange(index)})` → ‹ n번째 기록 · 낸 날 › 한 줄. `index`는 0부터. 첫 기록에서는 ‹, 가장 최근에서는 ›가 꺼진다(`disabled`). 학생·교사 진로 프로필 화면(C50).

### UI.timeline
`UI.timeline(items, {href(item)→주소|'', kindLabels?})` → 날짜 칸 + 종류 꼬리표·제목(굵게)·한두 줄 목록(`<ul class="tl">`). `items = [{at:'yyyy-MM-dd…', kind, title, detail, tags:[…]}]`. 같은 날짜가 이어지면 날짜는 한 번만 쓴다. `href`가 주소를 주는 줄은 줄 전체가 링크(48px)이고 끝에 ›가 붙는다, 안 주면 글만(› 없음). `kind` 꼬리표 글은 진로 프로필·이수 계획·상담 신청·상담·탐구·OUT·출결(기본). `tags`는 회색 꼬리표(예 "이름 다름"). 학생 타임라인(C53) 화면이 쓴다. 기간 구분 줄은 부품이 아니라 그 화면의 `.tl-term`(Styles.html).

## 좌석

### UI.seatGrid
`UI.seatGrid({rows, cols, cells:[{row,col,kind:'seat'|'pillar'|'door'|'window', seatLabel, text, vacant, bad?}], mode?:'single'|'swap', onselect(picked:[{row,col}], done)})` → 격자 상자. `cells`는 `docs/contracts/sheet-model.md`의 `cells[]`와 같은 모양에 `text`(칸에 보일 글자, 예 "1. 김가온")를 더한 것이다. `bad: true`인 칸은 규칙 위반(3단계): 굵은 빨간 테두리 + ⚠ + 읽어 주는 말 "(규칙 위반)"(색만으로 알리지 않음). 좌석 칸만 누를 수 있고, `cells`에 없는 칸은 통로다. `single`은 한 칸, `swap`은 두 칸을 차례로 누르면 `done=true`(같은 칸을 다시 누르면 해제). 격자가 넓으면 상자 안에서만 가로로 밀린다(화면 전체는 안 밀림). 노드: `getSelection()`, `clearSelection()`. 맞바꾸기 확인은 화면이 `confirmSheet`로 받는다.

## 순수 함수

### UI.util
브라우저 없이 `npm test`로 검사하는 함수 모음. 화면 파일도 써도 된다.

| 함수 | 뜻 |
| --- | --- |
| `ymdParse(s)` | `'yyyy-MM-dd'` → `{y,m,d,wd}` 또는 `null`(없는 날짜 거부) |
| `formatDateKo(ymd, withYear?)` | `'3월 3일(수)'`, withYear면 `'2027년 3월 3일(수)'`, 잘못된 값은 `''` |
| `daysBetween(from, to)` | 양 끝 포함 날 수, 틀리면 0 |
| `formatRangeKo(from, to)` | `'3월 3일(수)–3월 5일(금) · 3일'` |
| `chosung(str)` | `'김가온'` → `'ㄱㄱㅇ'` |
| `matchStudent(query, s)` | 이름 일부·초성·학번 앞자리 |
| `studentLabel(s)` | `'1. 김가온'` |
| `seatSelect(state, key, mode)` | 칸 선택 상태기계 → `{picked, done}` |
| `blockSpec(blocks, value)` | 블록 선택 → `'ALL'`·`'HH:mm-HH:mm;…'`·`''` |
| `sheetClickAllowed(openedAt, now)` | 시트 안 버튼 클릭을 받아도 되나(열린 지 `SHEET_GUARD_MS`=350ms 이상일 때만 참, 열기 전 0이면 참) |
