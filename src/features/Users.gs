/**
 * C55 교사 계정 화면 서버(관리자만, 전역 이름 접두어 usr). docs/plan/stage8.md 2·3절, 시안 docs/design/stage8/screens.md 4절.
 * 지금까지 교사 계정은 편집기에서 addUser()(Setup.gs, 소유자 실행)로만 추가되고 역할을 바꾸거나 끄는 화면이 없었다. 이 파일이 그 일을 화면 서버로 옮긴다.
 *
 * - 보기(users.view)·저장(users.edit)은 관리자만. 첫 줄 requirePermission_, 저장은 락 안에서 다시 읽고 규칙으로 다시 판정, 쓰기는 appendRecord_/updateRecord_(audit_log가 전후 값을 남긴다).
 * - **판정은 모두 규칙(R32 src/rules/UserRules.gs의 userCheck_·userActiveCheck_·userGuard_)이 한다.** 이 파일은 시트를 읽고 맡은 일의 수(ctx.counts)를 세어 넘기고, 규칙이 돌려준 patch를 쓴다.
 *   막는 것(자기 끄기·마지막 관리자·학생/학부모 역할·중복 이메일·모양)과 경고(맡은 일)의 내용은 규칙 문서를 본다. addUser()(편집기)도 같은 규칙을 부른다.
 * - 지우지 않는다: 끄기 = active FALSE(그 계정이 남긴 기록은 그대로). 켜기도 같은 저장. 학생·학부모 역할이 든 계정은 이 화면에서 고칠 수 없다(readOnly로 보이고 시트에서 고친다).
 * - 담당 학생을 바꾸는 일(enrollments)은 명단·등록 쪽이다 — 이 화면은 enrollments를 고치지 않는다.
 * - 이메일은 관리자 화면 응답(getUserList)에만 싣는다. 마지막으로 바꾼 사람은 이름만.
 */
var USR_EDIT_ROLES = ['admin', 'duty_manager', 'attendance', 'hall_teacher', 'homeroom'];   // 이 화면에서 줄 수 있는 역할(ROLES 순서)
var USR_OTHER_ROLES = ['student', 'parent'];                                              // 명단 올리기가 만드는 역할 — 여기서는 건드리지 않는다

/** 같은 이메일의 users 행(없으면 null). 이메일은 소문자·공백 정리로 비교. addUser()와 이 화면이 같이 쓴다 */
function usrFindByEmail_(email) {
  var e = normalizeEmail_(email);
  return readAll_('users').filter(function (u) { return normalizeEmail_(u.email) === e; })[0] || null;
}

function usrRolesOf_(row) { return String(row.roles || '').split(',').map(function (r) { return r.trim(); }).filter(Boolean); }

/** 화면에 내보내는 계정 한 줄 */
function usrView_(row, selfEmail, names, adminLeft) {
  var roles = usrRolesOf_(row);
  var by = names ? String(names[normalizeEmail_(row.updated_by)] || '') : '';   // 마지막으로 바꾼 사람은 이름만(이메일은 싣지 않는다)
  return { id: row.id, email: normalizeEmail_(row.email), name: String(row.name || ''), roles: roles.filter(function (r) { return USR_EDIT_ROLES.indexOf(r) >= 0; }),
    rolesKo: roles.filter(function (r) { return USR_EDIT_ROLES.indexOf(r) >= 0; }).map(function (r) { return ROLE_LABELS[r] || r; }),
    homeroomClass: String(row.homeroom_class || '').trim(), active: isTruthy_(row.active), isSelf: normalizeEmail_(row.email) === normalizeEmail_(selfEmail),
    alsoStudentParent: roles.some(function (r) { return USR_OTHER_ROLES.indexOf(r) >= 0; }), readOnly: roles.some(function (r) { return USR_OTHER_ROLES.indexOf(r) >= 0; }), token: usrToken_(row),
    updatedAt: String(row.updated_at || ''), updatedBy: by,
    lastAdmin: adminLeft !== undefined && isTruthy_(row.active) && roles.indexOf('admin') >= 0 && adminLeft < 1 };   // 켜진 관리자가 이 사람 한 명뿐(화면이 '관리자' 칸을 꺼 두고 까닭을 적는다)
}

/** 이 계정 행이 '화면이 본 그대로인가' 표(행 id + updated_at). 새 계정은 ''. 이메일이 토큰에 들어가지 않는다 */
function usrToken_(row) { return row ? dtyHash_([row.id, row.updated_at || '', row.roles, row.active, row.homeroom_class, row.name].join('|')) : ''; }

/** 교사 쪽 계정 줄만(학생·학부모 역할만 있는 계정은 뺀다) */
function usrIsTeacherSide_(row) { return usrRolesOf_(row).some(function (r) { return USR_EDIT_ROLES.indexOf(r) >= 0; }) || !usrRolesOf_(row).length; }

/**
 * 교사 계정 목록(users.view — 관리자만). → {ok, today, users:[usrView_…(이름 순)], roleOptions:[{value,label}], counts:{teachers, active, students, parents}}
 * 학생·학부모 계정은 줄에 넣지 않고 건수만 센다. 이메일은 이 응답에만 있다.
 */
function getUserList() {
  var me = requirePermission_('users.view');
  invalidate_('db', 'users');
  var rows = readAll_('users');
  var teacher = rows.filter(usrIsTeacherSide_);
  var names = {};
  rows.forEach(function (r) { names[normalizeEmail_(r.email)] = String(r.name || ''); });
  var activeAdmins = usrActiveWithRole_(rows, 'admin', '');
  var users = teacher.map(function (r) { return usrView_(r, me.email, names, activeAdmins - 1); }).sort(function (a, b) { return a.active !== b.active ? (a.active ? -1 : 1) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  var countRole = function (role) { return rows.filter(function (r) { return usrRolesOf_(r).indexOf(role) >= 0 && isTruthy_(r.active); }).length; };
  return { ok: true, today: today_(), users: users, roleOptions: USR_EDIT_ROLES.map(function (r) { return { value: r, label: ROLE_LABELS[r] }; }),
    counts: { teachers: users.length, active: users.filter(function (u) { return u.active; }).length, students: countRole('student'), parents: countRole('parent') } };
}

/** 이번 기간 이 교사가 담당인 학생 수 */
function usrAssignedCount_(email) {
  var term = getCurrentTerm_(), t = today_();
  if (!term || String(term.end_date) < t) {   // 기간 사이(방학 끝~새 학기 직전)에는 가장 가까운 다음 기간으로 센다 — 새 학기 직전에 끄는 경우가 흔하다
    var next = readAll_('terms').filter(function (x) { return x.start_date && String(x.start_date) > t; }).sort(function (p, q) { return p.start_date < q.start_date ? -1 : 1; })[0];
    term = next || term;
  }
  if (!term) return 0;
  var e = normalizeEmail_(email), seen = {};
  readAll_('enrollments').forEach(function (x) { if (x.term_id === term.id && normalizeEmail_(x.teacher_email) === e) seen[x.student_id] = true; });
  return Object.keys(seen).length;
}

/** 오늘 이후 이 교사가 근무인 날 수(같은 날 두 칸이어도 하루, 취소 칸 제외) */
function usrDutyAhead_(email) {
  var e = normalizeEmail_(email), today = today_(), days = {};
  try {
    readAll_('duty_slots').forEach(function (s) {
      if (String(s.date) < today || String(s.status || '').trim() === '취소') return;
      var who = normalizeEmail_(s.actual_email) || normalizeEmail_(s.original_email);
      if (who === e) days[String(s.date)] = true;
    });
  } catch (err) { if (String(err.message).indexOf('탭이 없습니다') < 0) throw err; }
  return Object.keys(days).length;
}

function usrActiveWithRole_(rows, role, exceptId) {
  return rows.filter(function (r) { return r.id !== exceptId && isTruthy_(r.active) && usrRolesOf_(r).indexOf(role) >= 0; }).length;
}

/** 규칙이 돌려준 오류 문장 → 어느 칸 문제인지(화면이 그 칸 아래에 보인다). 모르면 '' */
function usrErrField_(msg) {
  var m = String(msg);
  if (/이메일/.test(m) || /이미 있는 계정/.test(m)) return 'email';
  if (/이름/.test(m)) return 'name';
  if (/담임 반|담임이면|반을/.test(m)) return 'homeroomClass';
  if (/역할/.test(m) && !/관리자가 한 분뿐/.test(m)) return 'roles';
  return '';
}

/** 규칙에 넘길 맥락: 접속자 이메일 + 이 교사가 맡은 일의 수(기능이 센다 — R32 userGuard_ 설명) */
function usrCtx_(me, email) {
  return { selfEmail: me.email, counts: email ? { assignedStudents: usrAssignedCount_(email), dutyLeft: usrDutyAhead_(email) } : {} };
}

/**
 * 입력 → 규칙 판정(시트를 읽는다, 쓰지 않는다). 판정은 모두 규칙(UserRules.gs userCheck_·userActiveCheck_·userGuard_)이 한다 — 여기에 따로 두지 않는다.
 * input = {email, name, roles:[…], homeroomClass, active}. → {errors:[{field,message}], warnings:[문장], existing, row, patch, isNew}
 */
function usrPlan_(input, me) {
  input = input || {};
  var users = readAll_('users'), email = normalizeEmail_(input.email), existing = email ? usrFindByEmail_(email) : null;
  var wantActive = input.active !== false;
  var ctx = usrCtx_(me, existing ? existing.email : '');
  var chk = userCheck_({ id: existing ? existing.id : '', email: email, name: input.name, roles: input.roles, homeroomClass: input.homeroomClass }, users, ctx);
  var errors = chk.errors.slice(), warnings = chk.warnings.slice(), patch = {};
  if (existing && !errors.length && wantActive !== userActive_(existing.active)) {
    var act = userActiveCheck_(existing.id, wantActive, users, ctx);
    errors = errors.concat(act.errors); warnings = warnings.concat(act.warnings.filter(function (w) { return warnings.indexOf(w) < 0; }));
    if (act.patch) patch = act.patch;
  }
  var seen = {}, uniq = [];
  errors.forEach(function (m) { if (!seen[m]) { seen[m] = true; uniq.push({ field: usrErrField_(m), message: m }); } });
  return { errors: uniq, warnings: warnings, existing: existing, row: chk.row, patch: patch, isNew: !existing, ctx: ctx };
}

/**
 * 저장 전 미리 보기(users.edit). 쓰지 않는다. input = {email, name, roles:[…], homeroomClass, active}.
 * → {ok:true, isNew, warnings:[…], expect} | {ok:false, errors:[{field,message}]}. 막힘(자기 끄기·마지막 관리자·중복 이메일 등)은 모두 errors.
 * warnings는 경고만(저장은 된다). expect는 화면이 본 계정 행의 표(저장 때 락 안에서 비교).
 */
function previewUser(input) {
  var me = requirePermission_('users.edit');
  invalidate_('db', 'users');
  var p = usrPlan_(input, me);
  if (p.errors.length) return { ok: false, errors: p.errors };
  return { ok: true, isNew: p.isNew, warnings: p.warnings, expect: usrToken_(p.existing) };
}

/**
 * 저장(users.edit): 추가·역할·담임 반·이름·끄기·켜기. 락 안에서 다시 읽고 규칙으로 다시 판정한다. expect가 지금 행과 다르면 {ok:false, stale:true}(다른 관리자가 먼저 바꿈).
 * 막힘이면 쓰지 않고 {ok:false, errors}. 경고는 저장을 막지 않고 응답에 담는다. 새 계정은 켜진 채 만들고, 끄기·켜기는 active만 바꾼다.
 * → {ok:true, user:usrView_, warnings} | {ok:false, stale?, errors}
 */
function saveUser(input, expect) {
  var me = requirePermission_('users.edit');
  return withLock_(function () {
    invalidate_('db', 'users');
    var p = usrPlan_(input, me);
    if (p.errors.length) return { ok: false, errors: p.errors };
    if (p.existing && !expect) {   // 새 계정으로 추가하려는데 같은 이메일이 이미 있다 → 규칙의 '이미 있는 계정입니다(…, 꺼짐이면 다시 켜 주세요)'
      var dup = userCheck_({ id: '', email: input.email, name: input.name, roles: input.roles, homeroomClass: input.homeroomClass }, readAll_('users'), usrCtx_(me, ''));
      return { ok: false, errors: dup.errors.map(function (m) { return { field: usrErrField_(m), message: m }; }) };
    }
    if (String(expect === undefined || expect === null ? '' : expect) !== usrToken_(p.existing)) {
      return { ok: false, stale: true, errors: [{ field: '', message: '그사이 다른 관리자 선생님이 이 계정을 바꿨습니다. 화면을 새로 불러온 뒤 다시 해 주세요.' }] };
    }
    var id;
    if (p.existing) {
      var patch = { name: p.row.name, roles: p.row.roles, homeroom_class: p.row.homeroom_class };
      if (p.patch.active) patch.active = p.patch.active;
      updateRecord_('users', p.existing.id, patch, me.email);
      id = p.existing.id;
    } else {
      id = appendRecord_('users', { email: p.row.email, name: p.row.name, roles: p.row.roles, homeroom_class: p.row.homeroom_class, active: input.active === false ? 'FALSE' : 'TRUE', memo: '' }, me.email).id;
    }
    invalidate_('db', 'users');
    var all = readAll_('users'), names = {};
    all.forEach(function (r) { names[normalizeEmail_(r.email)] = String(r.name || ''); });
    var row = all.filter(function (u) { return u.id === id; })[0];
    return { ok: true, user: row ? usrView_(row, me.email, names, usrActiveWithRole_(all, 'admin', '') - 1) : null, warnings: p.warnings };
  });
}

/* ───────────── 학생·학부모 계정 찾기(켜기·끄기만) ─────────────
 * 학생·학부모 계정은 명단 올리기가 만든다. 그런데 손으로 꺼진 계정(보호자 요청 등)을 켜는 길이 없어서, 이메일 한 개로 그 계정 한 줄만 찾아 켜기·끄기만 한다.
 * 교사·관리자 역할이 섞인 계정과 없는 이메일에는 똑같이 "학생·학부모 계정이 아닙니다"만 돌려준다(교사 계정이 있는지 알려 주지 않는다). 목록은 싣지 않는다.
 * active가 막는 것: getCurrentUser_가 꺼진 행을 건너뛰어 포털·모든 공개 함수가 '등록되지 않은 계정'으로 거부한다.
 */
var USR_NOT_PORTAL = '학생·학부모 계정이 아닙니다.';

/** 학생·학부모 역할만 가진 계정이면 그 행, 아니면 null */
function usrPortalRow_(email) {
  var row = email ? usrFindByEmail_(email) : null;
  if (!row) return null;
  var roles = usrRolesOf_(row);
  return roles.length && roles.every(function (r) { return USR_OTHER_ROLES.indexOf(r) >= 0; }) ? row : null;
}

function usrPortalView_(row) {
  var e = normalizeEmail_(row.email), roles = usrRolesOf_(row), out = { email: e, name: String(row.name || ''), roleKo: roles.map(function (r) { return ROLE_LABELS[r]; }).join('·'), active: isTruthy_(row.active), token: usrToken_(row) };
  if (roles.indexOf('student') >= 0) {   // 학생이면 학년·반만(학번·연락처는 싣지 않는다)
    var st = readAll_('students').filter(function (s) { return normalizeEmail_(s.email) === e; })[0];
    if (st) { out.grade = +st.grade; out.classNo = st.class_no; }
  }
  return out;
}

/** 이메일 한 개로 학생·학부모 계정 한 줄 찾기(users.view). → {ok:true, found:false, message} | {ok:true, found:true, account:{email, name, roleKo, active, grade?, classNo?, token}} */
function findPortalAccount(email) {
  requirePermission_('users.view');
  invalidate_('db', 'users');
  var e = normalizeEmail_(email);
  if (!e || e.indexOf('@') < 0) return { ok: false, errors: [{ field: 'email', message: '이메일 주소를 확인해 주세요.' }] };
  var row = usrPortalRow_(e);
  return row ? { ok: true, found: true, account: usrPortalView_(row) } : { ok: true, found: false, message: USR_NOT_PORTAL };
}

/**
 * 학생·학부모 계정 켜기·끄기(users.edit). 락 안에서 다시 읽고 active만 바꾼다(역할·이름·학생 연결은 그대로). token이 지금 행과 다르면 stale.
 * 교사·관리자 역할이 섞였거나 없는 이메일이면 거부. → {ok:true, account} | {ok:false, stale?, errors}
 */
function setPortalAccountActive(email, active, token) {
  var me = requirePermission_('users.edit');
  var e = normalizeEmail_(email);
  return withLock_(function () {
    invalidate_('db', 'users');
    var row = usrPortalRow_(e);
    if (!row) return { ok: false, errors: [{ field: 'email', message: USR_NOT_PORTAL }] };
    if (String(token || '') !== usrToken_(row)) return { ok: false, stale: true, errors: [{ field: '', message: '그사이 이 계정이 바뀌었습니다. 다시 찾아 주세요.' }] };
    var want = active === true || /^true$/i.test(String(active));
    if (want !== isTruthy_(row.active)) updateRecord_('users', row.id, { active: want ? 'TRUE' : 'FALSE' }, me.email);
    invalidate_('db', 'users');
    return { ok: true, account: usrPortalView_(usrPortalRow_(e)) };
  });
}
