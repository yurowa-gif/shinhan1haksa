/**
 * 로그인·권한 (PRD 4절, 6.1절).
 *
 * 모든 서버 함수는 첫 줄에서 requirePermission_(action, context)을 부른다.
 * 화면에서 버튼을 숨기는 것은 편의일 뿐 보안 장치가 아니다.
 *
 * 판정 = 역할(roles) + 범위 조건(scope).
 *  - 역할: users 탭의 roles(쉼표 구분)
 *  - 범위: 학생 단위 접근은 canAccessStudentByFacts_로 판정
 */

/**
 * 기능별 권한표. roles 중 하나라도 가지면 1차 통과, scope가 있으면 범위까지 확인한다.
 * 새 기능을 만들 때 여기에 한 줄씩 추가한다.
 */
// 함수로 둔 이유: 파일 맨 위(전역)에서 다른 파일의 ROLES를 쓰면 파일 로드 순서에 따라
// "ROLES is not defined"가 날 수 있다. 전역 코드에서는 다른 파일의 값을 참조하지 않는다.
function permissions_() {
  return {
    // 홈 화면: 요청한 역할(context.role)을 실제로 가진 사람만
    'home.view': { roles: ROLES, scope: 'ownRole' },
    // 포털(F14, C36, 결정 82): 학생은 본인, 학부모는 연결된 자녀만(교사 역할은 이 키로 못 연다). home은 역할만, view는 scope student(isOwn·isGuardian)
    'portal.home': { roles: ['student', 'parent'] },
    'portal.view': { roles: ['student', 'parent'], scope: 'student' },
    // 시간표(F9, C37): 학생 본인 제출, 학부모 동의(연결된 자녀), 담당교사·관리자 확인. 신원은 portalWho_. screen = 화면을 여는 역할만
    'timetable.screen': { roles: ['student', 'parent', 'hall_teacher', 'admin'] },
    'timetable.mine': { roles: ['student'] },
    // 확인함(C46): 처리할 것이 하나라도 있을 수 있는 역할만. 줄마다 처리 권한은 종류별 기존 키·범위로 다시 판정한다(새 규칙 없음)
    'inbox.view': { roles: ['admin', 'attendance', 'hall_teacher'] },
    'timetable.submit': { roles: ['student'] },
    'timetable.parent': { roles: ['parent'], scope: 'student' },
    'timetable.agree': { roles: ['parent'], scope: 'student' },
    'timetable.list': { roles: ['admin', 'hall_teacher'] },
    'timetable.view': { roles: ['admin', 'hall_teacher'], scope: 'student', noDuty: true },
    'timetable.confirm': { roles: ['admin', 'hall_teacher'], scope: 'student', noDuty: true },
    'timetable.enter': { roles: ['admin', 'hall_teacher'], scope: 'student', noDuty: true },   // 담당교사 대신 입력(결정 84)
    // 학생 한 명의 기본 정보 보기
    // wideView: 보기 키만 — 학사 교사도 이번 기간 학사생 전체를 본다(결정 45). 쓰기 키·counsel.view에는 달지 않는다
    'student.view': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom', 'student', 'parent'], scope: 'student', wideView: true },
    // 계정 목록 보기(관리자 홈 요약)
    'admin.users.view': { roles: ['admin'] },
    // 교사 계정 화면(C55, 8단계): 목록·미리 보기·저장은 관리자만(학생·학부모 계정은 명단 올리기). 자기 끄기·마지막 관리자는 서버가 막는다
    'users.view': { roles: ['admin'] },
    'users.edit': { roles: ['admin'] },
    // 운영 기간: 교사 계정은 보기, 추가·수정은 관리자만
    'term.view': { roles: ['admin', 'attendance', 'hall_teacher', 'duty_manager', 'homeroom'] },
    'term.edit': { roles: ['admin'] },
    // 명단 업로드: 관리자만
    'roster.edit': { roles: ['admin'] },
    // 출석부(F2): 관리자·출결 담당·학사 교사만(담임·학생·학부모는 거부)
    'sheet.view': { roles: ['admin', 'attendance', 'hall_teacher'] },
    // 자습 일정·블록: 교사 역할은 보기, 수정은 관리자만
    'schedule.view': { roles: ['admin', 'attendance', 'hall_teacher', 'duty_manager', 'homeroom'] },
    'schedule.edit': { roles: ['admin'] },
    // 사전 특이사항(F1): 출결 담당·관리자는 입력(바로 확정)·확정, 담임(자기 반)·학사 교사(담당 학생)는 요청만, 취소는 출결 담당·관리자 또는 본인 요청
    // wideView는 목록·학생별 보기 범위(excVisibleIds_)에서 쓴다. 입력 화면의 학생 선택 목록은 넓히지 않는다
    'exception.view': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom'], wideView: true },
    // noDuty: 근무일(isOnDuty)은 범위에 넣지 않는다 — 저장은 담당·담임·출결·관리자만(ASSUMPTION: F3 이후에도 근무일 교사가 모든 학생에게 요청하지는 못하게)
    'exception.save': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom'], scope: 'student', noDuty: true },
    'exception.confirm': { roles: ['admin', 'attendance'] },
    'exception.cancel': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom'] },
    // 좌석: 보기는 교사 역할, 학생 배정은 관리자·학사 교사, 격자(공간 구조) 편집은 관리자
    'seat.view': { roles: ['admin', 'attendance', 'hall_teacher', 'duty_manager', 'homeroom'] },
    'seat.edit': { roles: ['admin', 'hall_teacher'] },
    'seat.layout': { roles: ['admin'] },
    // ── 3단계(결정 64). 떨어뜨릴 짝은 관리자·학사 교사만(담임·출결·근무표 담당자에게도 내보내지 않는다). 방은 보기만 넓게 ──
    'avoid.view': { roles: ['admin', 'hall_teacher'] },
    'avoid.edit': { roles: ['admin', 'hall_teacher'] },
    'room.view': { roles: ['admin', 'hall_teacher', 'attendance', 'duty_manager'] },
    'room.edit': { roles: ['admin', 'hall_teacher'] },
    'room.layout': { roles: ['admin'] },
    // ── 5단계(결정 80, F13). 월별 일정: 교사 역할은 모두 보기, 등록·취소는 관리자만. 학생·학부모는 F14(0단계 진단 뒤) ──
    'event.view': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom', 'duty_manager'] },
    'event.edit': { roles: ['admin'] },
    // ── 7단계(결정 82·83, F10 시설 사용 일지). 쓰기는 학생 본인(scope student → isOwn, 신원은 portalWho_), 보기는 그날 근무교사(dutyWindow 0 = 그날 실제 근무자만)·관리자, 누적은 관리자 ──
    'facility.write': { roles: ['student'], scope: 'student', noDuty: true },
    'facility.view': { roles: ['admin', 'hall_teacher'], dutyWindow: 0 },
    'facility.report': { roles: ['admin'] },
    // ── 4단계(결정 75·76, S4-0). 서류 체크리스트·프로그램·연락처. 학생·학부모·담임에게는 내보내지 않는다 ──
    'doc.view': { roles: ['admin', 'hall_teacher', 'attendance'] },
    'doc.edit': { roles: ['admin', 'hall_teacher'], scope: 'student' },
    'doc.types': { roles: ['admin'] },
    // 프로그램: 특강·체험학습은 학사 교사가 운영한다. 만든 사람과 상관없이 생기는 특이사항은 '확정'(학교가 정한 일정), 만든 이는 감사 기록에. 출결 담당은 목록에서 본다
    'program.view': { roles: ['admin', 'attendance', 'hall_teacher'] },
    'program.edit': { roles: ['admin', 'attendance', 'hall_teacher'] },
    // 학년 일괄 퇴실(결정 74①, C26): 한 학년을 한 번에 퇴실시키고 되돌린다. 관리자만(가정 승인)
    'batch.leave': { roles: ['admin'] },
    // 연락처(전화·보호자 이름): 그 학생의 담당교사·관리자·그날 근무교사만(hall_teacher + scope student). 출결·담임·근무표 담당자는 안 된다
    // 연락처를 볼 수 있는 학생 목록(번호 없음): 학사 교사는 담당 학생, 관리자·오늘 근무교사는 이번 기간 학사생 전체
    'contact.list': { roles: ['admin', 'hall_teacher'] },
    'contact.view': { roles: ['admin', 'hall_teacher'], scope: 'student' },
    // ── 2단계(docs/plan/stage2.md 2절 "2단계 권한 키"). 학생·학부모는 3단계(F14)에서 연다 ──
    // 근무표(F3): 보기는 1학사 교사(담임만인 계정 제외), 편성은 관리자·근무표 담당자, 교대는 본인 칸(함수 안에서 확인), 기록표 파일은 관리자·근무표 담당자
    'duty.view': { roles: ['admin', 'duty_manager', 'hall_teacher', 'attendance'] },
    'duty.edit': { roles: ['admin', 'duty_manager'] },
    // 그날 "운영 안 함" 켜고 끄기(운영 여부·메모만): 관리자는 자습 일정에서, 근무표 담당자는 근무표에서(결정 44)
    'duty.operating': { roles: ['admin', 'duty_manager'] },
    'duty.swap': { roles: ['admin', 'duty_manager', 'hall_teacher'] },
    'duty.record': { roles: ['admin', 'duty_manager'] },   // 기록표 파일(엑셀): 관리자·근무표 담당자(결정 48)
    // OUT(F4): 보기 범위는 함수 안(vioVisibleIds_). 1학사 교사(학사 교사·출결 담당)는 학사생 전체, 담임은 자기 반(결정 45)
    'out.view': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom'], wideView: true },   // 보기 목록만 넓게(결정 45·53), out.save는 그대로
    // dutyWindow: 발생일(ymd)의 실제 근무자가 ymd ≤ 오늘 ≤ ymd+N 동안 통과(isOnDutyFor_, C8s). 없으면 0 = ymd가 오늘인 근무자만
    'out.save': { roles: ['admin', 'hall_teacher'], scope: 'student', dutyWindow: 1 },
    'out.cancel': { roles: ['admin'] },
    'out.rules': { roles: ['admin'] },
    'out.dismiss': { roles: ['admin'] },
    // 2OUT 학부모 면담(F12): 출결 담당은 넣지 않는다(넣으면 canAccessStudentByFacts_가 학사생 전체를 허용한다)
    // 상담일지 화면·홈 카드(C32): 역할만(학생 범위는 getCounselContext가 계산). 기록 한 학생의 내용은 counsel.view가 다시 판정
    'counsel.list': { roles: ['admin', 'hall_teacher', 'homeroom'] },
    'counsel.view': { roles: ['admin', 'hall_teacher', 'homeroom'], scope: 'student', noDuty: true, pastAssigned: true },   // 지난 기간 담당도 첫 줄 통과 — getCounselNotes·getCounselRoster가 기록마다 s6RoleForRow_로 거른다(결정 97·104)
    'counsel.save': { roles: ['hall_teacher'], scope: 'student', noDuty: true },
    // 2OUT 학부모 면담 기록(결정 108·109): 첫 줄은 역할만. '그 학생의 지금 담당교사'인지는 락 안에서 outMeetingTeacher_(새 기간 명단에 담당이 있으면 그 교사, 없으면 지난 기간 퇴실 대상일 때 지난 기간 담당)로 판정한다.
    // counsel.save(일반 상담일지)의 범위를 넓히지 않는다 — 지난 기간 담당에게 일반 상담일지가 열리면 안 된다
    'counsel.out2.save': { roles: ['hall_teacher'] },
    // 2OUT 학부모 면담 취소(결정 108): 지금 담당 학사 교사 또는 관리자. 첫 줄은 역할만, 학생 범위는 락 안에서 counsel.save로 다시 판정(관리자는 범위 없음). 일반 상담일지 취소(counsel.cancel)에는 관리자를 넣지 않는다
    'counsel.out2.cancel': { roles: ['admin', 'hall_teacher'] },
    'counsel.cancel': { roles: ['hall_teacher'] },   // 행 id만 받는 첫 줄(역할만), 범위는 락 안에서 counsel.save로 다시
    // ── 6단계(결정 89~101, S6-0, 표는 docs/plan/s6-0-design.md). 대상은 학사생만. 열람 = 학사 담당교사·담임(자기 반)·관리자.
    // 출결 담당·근무표 담당은 어느 키에도 넣지 않는다(출결 담당을 넣으면 canAccessStudentByFacts_가 학사생 전체를 허용한다). 근무일(isOnDuty) 범위도 쓰지 않는다(noDuty).
    // 학생·학부모 신원은 portalWho_ 한 곳(결정 82). 키는 역할·범위만 막고, 보는 사람에 맞는 칸만 응답에 담는 것(s6Visible_)은 기능(C49~C53)의 몫이다.
    // 퇴실·졸업 뒤(결정 97·104): 교사는 기록의 term_id 기간 담당 또는 지금 담당이 보고, 본인·학부모는 계속 보기, 쓰기는 지금 담당만 — 기능 함수가 기록마다 s6RoleForRow_로 판정한다.
    // pastAssigned: 지난 기간 담당이었던 학사 교사도 첫 줄을 통과(보기 키에만). 이 키를 쓰는 기능은 반드시 기록마다 s6RoleForRow_ + s6Visible_로 거른다.
    // 진로 프로필(F15): 제출·공개는 학생 본인만. list = 미제출 목록·홈 배지(역할만, 범위는 함수가 계산)
    'career.view': { roles: ['admin', 'hall_teacher', 'homeroom', 'student', 'parent'], scope: 'student', noDuty: true, pastAssigned: true },
    'career.submit': { roles: ['student'], scope: 'student', noDuty: true },
    'career.publish': { roles: ['student'], scope: 'student', noDuty: true },
    'career.list': { roles: ['admin', 'hall_teacher'] },
    // 이수 계획(F15): 작성·바꾸기·공개는 학생, 확정(담당교사 확인 표시)은 학사 담당교사
    'plan.view': { roles: ['admin', 'hall_teacher', 'homeroom', 'student', 'parent'], scope: 'student', noDuty: true, pastAssigned: true },
    'plan.edit': { roles: ['student'], scope: 'student', noDuty: true },
    'plan.confirm': { roles: ['hall_teacher'], scope: 'student', noDuty: true },
    'plan.publish': { roles: ['student'], scope: 'student', noDuty: true },
    // 탐구 기록(F16): 올리기·진행 기록·공개는 학생 본인(교사가 대신 올리지 않는다). cleanup = 졸업·퇴실 1년 뒤 원본 파일 '정리 대상'(결정 100, 관리자만)
    'inquiry.view': { roles: ['admin', 'hall_teacher', 'homeroom', 'student', 'parent'], scope: 'student', noDuty: true, pastAssigned: true },
    'inquiry.upload': { roles: ['student'], scope: 'student', noDuty: true },
    'inquiry.progress': { roles: ['student'], scope: 'student', noDuty: true },
    'inquiry.publish': { roles: ['student'], scope: 'student', noDuty: true },
    'inquiry.cleanup': { roles: ['admin'] },
    // 교사 피드백: 학부모에게는 보이지 않는다(결정 91). 쓰기는 학사 담당교사만, 관리자는 보기만. cancel은 행 id만 받는 첫 줄(역할만), 범위는 락 안에서 feedback.write로 다시
    'feedback.view': { roles: ['admin', 'hall_teacher', 'homeroom', 'student'], scope: 'student', noDuty: true, pastAssigned: true },
    'feedback.write': { roles: ['hall_teacher'], scope: 'student', noDuty: true },
    'feedback.cancel': { roles: ['hall_teacher'] },
    // 상담 신청(F17, 결정 16·95·96): 신청은 학생만, 처리(확정·반려·완료)는 학사 담당교사. 학부모는 보지 않는다. list = 홈 배지(역할만)
    // cancel은 행 id만 받는 첫 줄(역할만), 본인 신청인지는 락 안에서 다시 확인. 신청 메모 칸은 담임에게 내보내지 않는다(결정 96, 응답에서 거른다)
    'counsel.request.create': { roles: ['student'], scope: 'student', noDuty: true },
    'counsel.request.cancel': { roles: ['student'] },
    'counsel.request.view': { roles: ['admin', 'hall_teacher', 'homeroom', 'student'], scope: 'student', noDuty: true, pastAssigned: true },
    'counsel.request.list': { roles: ['admin', 'hall_teacher'] },
    'counsel.request.decide': { roles: ['hall_teacher'], scope: 'student', noDuty: true },
    // 학생·학부모가 보는 상담 기록(결정 90·94): 날짜·교사(·학생이 공개한 합의 사항)만. 합의 사항 공개는 학생이 건마다(행 id → 본인 확인은 락 안에서)
    'counsel.note.view': { roles: ['student', 'parent'], scope: 'student', noDuty: true },
    'counsel.agreement.publish': { roles: ['student'] },
    // 교육과정 올리기(S6-1, 결정 102): 편제표·권장 이수 과목을 설정 시트에 올린다. 관리자만. 읽기는 서버 내부 함수(plan.view를 거친 기능이 쓴다)
    'curriculum.edit': { roles: ['admin'] },
    // 설정 화면(C54, 8단계): settings 탭의 값 고치기. 관리자만. 키를 만들거나 없애지 않는다(값 바꾸기만)
    'settings.view': { roles: ['admin'] },
    'settings.edit': { roles: ['admin'] },
    // 학생 타임라인(F17, 교사용): 프로필·계획·탐구·상담·OUT·출결 요약
    'timeline.view': { roles: ['admin', 'hall_teacher', 'homeroom'], scope: 'student', noDuty: true, pastAssigned: true },
    'timeline.list': { roles: ['admin', 'hall_teacher', 'homeroom'] },   // 학생 고르기·화면 열기(역할만, 학생별 범위는 getTimelineRoster가 계산하고 한 명은 timeline.view가 다시 판정)
    // 입퇴실·급식(F6·F7): list는 화면 열기·행 id 함수 첫 줄(역할만), 저장은 근무일 제외
    // 보기: 1학사 교사(학사 교사·출결 담당)는 학사생 전체, 담임은 자기 반(결정 45). 저장은 담당·관리자
    'status.list': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom'] },
    'status.view': { roles: ['admin', 'attendance', 'hall_teacher', 'homeroom'], scope: 'student', wideView: true },
    'status.edit': { roles: ['admin', 'hall_teacher'], scope: 'student', noDuty: true },
    'meal.count': { roles: ['admin'] }
  };
}

/**
 * 화면에 보이는 공통 오류 문구(writing.md 4.1, 한 곳). 권한 거부는 누구에게 요청하는지 알려 주고,
 * '다른 사람이 먼저 고침'은 어느 기능이든 같은 말로 한다(저장 쪽은 stale:true와 함께 돌려준다).
 */
var DENIED_MESSAGE = '이 기능을 쓸 권한이 없습니다. 필요하면 관리자 선생님께 요청해 주세요.';
var STALE_MESSAGE = '그사이 다른 선생님이 이 기록을 고쳤습니다. 새로 불러온 뒤 다시 저장해 주세요.';

/** 한 번의 실행 안에서 접속자 정보를 다시 읽지 않도록 */
var _authMemo = { user: undefined, portal: undefined };

function normalizeEmail_(v) {
  return String(v || '').trim().toLowerCase();
}

function isTruthy_(v) {
  var s = String(v || '').trim().toLowerCase();
  return ['true', 'o', 'y', 'yes', '1', '예', '활성'].indexOf(s) >= 0;
}

/** users.roles 문자열 → 알려진 역할 코드 배열(우선순위 순) */
function parseRoles_(raw) {
  var list = String(raw || '').split(/[,\s·]+/).map(function (r) { return r.trim().toLowerCase(); });
  return ROLE_PRIORITY.filter(function (r) { return list.indexOf(r) >= 0; });
}

/** 접속자 이메일. 개인 gmail + "나로 실행"이면 빈 값이 올 수 있다(6.1 위험). */
function getActiveEmail_() {
  return normalizeEmail_(Session.getActiveUser().getEmail());
}

/**
 * 접속자 정보.
 * @return {{email:string, registered:boolean, name:string, roles:string[], homeroomClass:string, userId:string}}
 */
function getCurrentUser_() {
  if (_authMemo.user !== undefined) return _authMemo.user;
  var email = getActiveEmail_();
  var user = { email: email, registered: false, name: '', roles: [], homeroomClass: '', userId: '' };
  if (email) {
    var rows = readAll_('users');
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (normalizeEmail_(r.email) !== email || !isTruthy_(r.active)) continue;
      var roles = parseRoles_(r.roles);
      if (!roles.length) continue;
      user.registered = true;
      user.name = r.name;
      user.roles = roles;
      user.homeroomClass = String(r.homeroom_class || '').trim();
      user.userId = r.id;
      break;
    }
  }
  _authMemo.user = user;
  return user;
}

function hasRole_(user, role) {
  return user.roles.indexOf(role) >= 0;
}

/**
 * 학생·학부모 신원 판정 — **이 함수 한 곳**(결정 82, docs/contracts/identity.md).
 * 지금은 PRD 6.1의 1안: 접속 이메일(getCurrentUser_) → users 역할(student·parent) → students.email로 본인 학생 id,
 * guardian_links.parent_email로 자녀 id 목록. 0단계 진단 결과가 2·3안이면 이 함수(와 doGet 진입)만 바꾼다.
 * 학생·학부모 공개 함수는 모두 이 함수와 requirePermission_(scope student)를 거친다. studentFacts_의 isOwn·isGuardian도 여기서 나온다.
 * @return {{email:string, registered:boolean, roles:string[], isStudent:boolean, isParent:boolean,
 *           studentId:string, ownStudentIds:string[], childIds:string[]}}
 *   studentId = 본인 학생 id(없으면 ''), ownStudentIds = 같은 이메일을 쓰는 모든 학생(보통 1명), childIds = 연결된 자녀 id(중복 없음, 시트 순서).
 *   역할이 없으면 해당 목록은 비어 있다(학생 역할이 아닌 계정은 본인 학생이 없다).
 */
function portalWho_() {
  if (_authMemo.portal !== undefined) return _authMemo.portal;
  var user = getCurrentUser_();
  var who = { email: user.email, registered: user.registered, roles: user.roles.slice(), isStudent: false, isParent: false,
    studentId: '', ownStudentIds: [], childIds: [] };
  if (user.registered && user.email) {
    if (hasRole_(user, 'student')) {
      who.isStudent = true;
      readAll_('students').forEach(function (st) {
        if (st.email && normalizeEmail_(st.email) === user.email && who.ownStudentIds.indexOf(st.id) < 0) who.ownStudentIds.push(st.id);
      });
      who.studentId = who.ownStudentIds[0] || '';
    }
    if (hasRole_(user, 'parent')) {
      who.isParent = true;
      readAll_('guardian_links').forEach(function (g) {
        if (g.student_id && normalizeEmail_(g.parent_email) === user.email && who.childIds.indexOf(g.student_id) < 0) who.childIds.push(g.student_id);
      });
    }
  }
  _authMemo.portal = who;
  return who;
}

/** 오늘 날짜가 속한 운영 기간. 없으면 오늘 이전에 시작한 가장 최근 기간. */
function getCurrentTerm_() {
  var t = today_();
  var terms = readAll_('terms');
  // 시작일이 늦은 순(겹치면 나중에 시작한 기간), 아직 시작하지 않은 기간은 고르지 않는다
  var started = terms.filter(function (x) { return x.start_date && x.start_date <= t; })
    .sort(function (a, b) { return a.start_date < b.start_date ? 1 : -1; });
  var inRange = started.filter(function (x) { return t <= x.end_date; });
  return inRange[0] || started[0] || null;
}

/** 날짜가 속한 운영 기간(겹치면 나중에 시작한 것). 없으면 null. terms를 안 주면 시트에서 읽는다 */
function termOnDate_(ymd, terms) {
  var hit = null;
  (terms || readAll_('terms')).forEach(function (t) {
    if (!t.start_date || !t.end_date || ymd < t.start_date || ymd > t.end_date) return;
    if (!hit || t.start_date >= hit.start_date) hit = t;
  });
  return hit;
}

/**
 * 근무교사 시간 범위(PRD §12): ymd(발생일, 없으면 오늘)의 실제 근무자이고 ymd ≤ 오늘 ≤ ymd + windowDays면 참(windowDays 기본 0).
 * 예비 지정만·교대로 넘긴 원래 근무자·취소된 칸은 거짓. 근무표(duty_slots)를 읽지 못하면(탭 없음 등) 오류 없이 거짓 — 권한은 넓히지 않는다.
 * 규칙은 R8 dutyIsOn_가 판정하고 여기서는 시트를 읽기만 한다(readAll_은 실행당 한 번 읽어 쓴다).
 */
function isOnDutyFor_(email, ymd, windowDays) {
  var rows;
  try { rows = readAll_('duty_slots'); } catch (e) {
    // 탭이 없으면 조용히 거짓. 그 밖의 읽기 오류는 거짓으로 두되 알아볼 수 있게 남긴다
    if (String(e && e.message).indexOf('탭이 없습니다') < 0) console.warn('근무표를 읽지 못해 근무교사 범위를 적용하지 않았습니다: ' + (e && e.message));
    return false;
  }
  var today = today_();
  return dutyIsOn_(rows, email, ymd || today, today, windowDays);
}

/**
 * 학생 한 명에 대한 범위 판정에 필요한 사실을 모은다.
 */
function studentFacts_(user, student, ymd, windowDays, noDuty) {
  // ymd(YYYY-MM-DD)를 주면 그 날짜가 속한 운영 기간으로 판정한다(다음 기간 신입생 입력 등). 없으면 오늘의 기간.
  // 어떤 기간에도 속하지 않는 날짜는 오늘의 기간으로 판정한다(저장 단계의 입력 검사가 "기간에 속하지 않음"으로 막는다)
  var term = (ymd ? termOnDate_(ymd) : null) || getCurrentTerm_();
  var termId = term ? term.id : '';
  var enrolled = readAll_('enrollments').some(function (en) { return en.term_id === termId && en.student_id === student.id; });
  var facts = {
    isEnrolled: enrolled,
    // 본인·보호자 판정은 신원 판정 한 곳(portalWho_)에서 — user는 접속자 그대로여야 한다(다른 사람 신원을 넣지 않는다)
    isOwn: portalWho_().ownStudentIds.indexOf(student.id) >= 0,
    isGuardian: portalWho_().childIds.indexOf(student.id) >= 0,
    isAssigned: readAll_('enrollments').some(function (en) {
      return en.term_id === termId && en.student_id === student.id &&
        normalizeEmail_(en.teacher_email) === user.email;
    }),
    // 어느 기간이든 그 학생의 담당이었던 적이 있다(결정 97·104) — pastAssigned 보기 키에서만 쓴다. 기록마다 보이는지는 기능이 s6RoleForRow_로 거른다
    wasAssigned: readAll_('enrollments').some(function (en) {
      return en.student_id === student.id && normalizeEmail_(en.teacher_email) === user.email;
    }),
    // 근무교사: 열람 키는 ymd = 오늘의 실제 근무자만(windowDays 0), out.save는 발생일의 근무자가 다음 날까지(규칙의 dutyWindow). 화면이 보낸 ymd로는 넓어지지 않는다
    isOnDuty: !noDuty && hasRole_(user, 'hall_teacher') && isOnDutyFor_(user.email, ymd || '', windowDays || 0),   // noDuty 키는 근무표를 읽지 않는다
    // 담임은 "자기 반 학사생"만: 같은 반 + 이번 운영 기간 등록 학생
    inHomeroom: sameClass_(user.homeroomClass, student.grade, student.class_no) && enrolled
  };
  return facts;
}

/** 담임 학급 "1-3"(또는 "1-03", "1 - 3")과 학생 학년·반이 같은지 */
function sameClass_(homeroomClass, grade, classNo) {
  var m = String(homeroomClass || '').match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
  if (!m) return false;
  return parseInt(m[1], 10) === parseInt(grade, 10) && parseInt(m[2], 10) === parseInt(classNo, 10);
}

/**
 * 순수 판정 함수(단위 테스트 대상). 시트를 읽지 않는다.
 * @param {string[]} roles 접속자 역할
 * @param {Object} facts studentFacts_ 결과
 * @param {string[]} allowedRoles 이 기능에 허용된 역할
 * @param {boolean=} wide 보기 키(wideView): 학사 교사도 이번 기간 학사생이면 통과
 * @param {boolean=} pastAssigned 6단계 보기 키(결정 97·104): 지난 기간에 담당이었던 학사 교사도 통과(기록마다 거르기는 기능의 몫)
 */
function canAccessStudentByFacts_(roles, facts, allowedRoles, wide, pastAssigned) {
  var allowed = function (r) { return roles.indexOf(r) >= 0 && allowedRoles.indexOf(r) >= 0; };
  if (allowed('admin')) return true;
  // 출결 담당: 이번 기간 학사생 전체
  if (allowed('attendance') && facts.isEnrolled) return true;
  // 근무일이어도 이번 기간 등록 학생에게만(미등록 학생은 제외). 보기 키(wide)는 학사생 전체
  if (allowed('hall_teacher') && (facts.isAssigned || (pastAssigned && facts.wasAssigned) || (facts.isOnDuty && facts.isEnrolled) || (wide && facts.isEnrolled))) return true;
  if (allowed('homeroom') && facts.inHomeroom) return true;
  if (allowed('student') && facts.isOwn) return true;
  if (allowed('parent') && facts.isGuardian) return true;
  return false;
}

/**
 * 순수 판정 함수: 역할 1차 통과 여부.
 */
function hasAnyAllowedRole_(roles, allowedRoles) {
  return roles.some(function (r) { return allowedRoles.indexOf(r) >= 0; });
}

/**
 * 모든 서버 함수 첫 줄에서 호출한다.
 * @param {string} action permissions_()의 키
 * @param {Object=} context 범위 판정에 필요한 값(예: {studentId}, {role})
 * @return {Object} 접속자(user)
 */
function requirePermission_(action, context) {
  context = context || {};
  var user = getCurrentUser_();
  var deny = function (why) {
    logDenied_(user.email, action, why + (context ? ' ' + JSON.stringify(context) : ''));
    throw new Error(DENIED_MESSAGE);
  };

  if (!user.email) deny('이메일 확인 불가');
  if (!user.registered) deny('등록되지 않은 계정');

  var rule = permissions_()[action];
  if (!rule) deny('정의되지 않은 기능');
  if (!hasAnyAllowedRole_(user.roles, rule.roles)) deny('역할 불일치');

  if (rule.scope === 'ownRole') {
    if (!context.role || !hasRole_(user, context.role)) deny('본인 역할 아님');
  } else if (rule.scope === 'student') {
    // ymd가 주어졌는데 날짜가 아니면 오늘로 대신하지 않고 거부한다(공백·형식 우회 방지). 빈 값은 "없음" = 오늘의 기간
    var ymd = context.ymd === undefined || context.ymd === null || context.ymd === '' ? '' : context.ymd;
    if (ymd && (typeof ymd !== 'string' || !ymdIsValid_(ymd))) deny('날짜 형식');
    var student = context.studentId ? findById_('students', context.studentId) : null;
    if (!student) deny('학생 없음');
    var facts = studentFacts_(user, student, ymd, rule.dutyWindow, rule.noDuty);
    if (rule.noDuty) facts.isOnDuty = false;
    if (!canAccessStudentByFacts_(user.roles, facts, rule.roles, !!rule.wideView, !!rule.pastAssigned)) deny('범위 밖 학생');
  }
  return user;
}
