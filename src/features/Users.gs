/**
 * C55 교사 계정 화면 서버(관리자만, 전역 이름 접두어 usr). docs/plan/stage8.md 2·3절.
 * 지금까지 교사 계정은 편집기에서 addUser()(Setup.gs, 소유자 실행)로만 추가되고 역할을 바꾸거나 끄는 화면이 없었다. 이 파일이 그 일을 화면 서버로 옮긴다.
 *
 * - 보기(users.view)·저장(users.edit)은 관리자만. 첫 줄 requirePermission_, 저장은 락 안에서 다시 읽고 다시 검사, 쓰기는 appendRecord_/updateRecord_(audit_log가 전후 값을 남긴다).
 * - 지우지 않는다: 끄기 = active FALSE(그 계정이 남긴 상담일지 작성자 등 기록은 그대로). 켜기도 같은 저장.
 * - 이 화면에서 줄 수 있는 역할은 관리자·근무표 담당·출결 담당·학사 교사·담임뿐이다(학생·학부모 계정은 명단 올리기가 만든다 — 여기서는 건수만 보여 주고 고치지 않는다).
 *   한 사람이 학생·학부모 역할도 같이 가진 계정이면 그 역할은 그대로 두고 교사 쪽 역할만 바꾼다.
 * - 막는 것: 자기 자신 끄기, 마지막 켜진 관리자의 관리자 역할 빼기·끄기, 이 화면에서 student·parent 역할 주기, 알 수 없는 역할·이메일·담임 반 모양.
 *   경고만 하는 것(저장은 된다): 끌 때(또는 학사 교사 역할을 뺄 때) 이번 기간 담당 학생 수, 남은 근무(오늘 이후 칸), 유일한 켜진 출결 담당·근무표 담당, 담임 반을 비우는 것.
 * - 담당 학생을 바꾸는 일(enrollments)은 명단·등록 쪽이다 — 이 화면은 enrollments를 고치지 않는다.
 * - 이메일은 관리자 화면 응답에만 싣는다(다른 화면 응답에는 쓰지 않는다).
 * ASSUMPTION: 규칙 R32(UserRules의 userCheck_)가 오면 usrCheck_의 입력 검사를 그것으로 바꾼다. 같은 이메일·역할 이름 판정은 addUser()도 usrUnknownRoles_·usrFindByEmail_를 쓴다(두 군데에 따로 두지 않는다).
 */
var USR_EDIT_ROLES = ['admin', 'duty_manager', 'attendance', 'hall_teacher', 'homeroom'];   // 이 화면에서 줄 수 있는 역할(ROLES 순서)
var USR_OTHER_ROLES = ['student', 'parent'];                                              // 명단 올리기가 만드는 역할 — 여기서는 건드리지 않는다
var USR_NAME_MAX = 30;
var USR_EMAIL_RE = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+$/;

/** 알 수 없는 역할 이름 목록(쉼표 문자열 또는 배열). addUser()와 이 화면이 같이 쓴다 */
function usrUnknownRoles_(roles) {
  var list = Array.isArray(roles) ? roles : String(roles || '').split(',');
  return list.map(function (r) { return String(r).trim(); }).filter(function (r) { return r && ROLES.indexOf(r) < 0; });
}

/** 같은 이메일의 users 행(없으면 null). 이메일은 소문자·공백 정리로 비교. addUser()와 이 화면이 같이 쓴다 */
function usrFindByEmail_(email) {
  var e = normalizeEmail_(email);
  return readAll_('users').filter(function (u) { return normalizeEmail_(u.email) === e; })[0] || null;
}

function usrRolesOf_(row) { return String(row.roles || '').split(',').map(function (r) { return r.trim(); }).filter(Boolean); }

/** 담임 반 '1-3'(공백·앞 0 허용) → '1-3', 모양이 틀리면 ''(빈 문자열도 '') */
function usrClassNorm_(text) {
  var m = String(text || '').match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
  return m ? parseInt(m[1], 10) + '-' + parseInt(m[2], 10) : '';
}

/**
 * 입력 검사(순수 — 시트를 읽지 않는다). input = {email, name, roles:[…]|'a,b', homeroomClass, active:true|false}, existing = 같은 이메일의 users 행 또는 null.
 * → {errors:[{field,message}], rec:{email, name, roles(쉼표, ROLES 순서·학생/학부모 역할은 기존 것을 보존), homeroom_class, active:'TRUE'|'FALSE'}}
 */
function usrCheck_(input, existing) {
  input = input || {};
  var errors = [], err = function (field, message) { errors.push({ field: field, message: message }); };
  var email = normalizeEmail_(input.email);
  if (!email) err('email', '이메일을 적어 주세요.');
  else if (!USR_EMAIL_RE.test(email) || email.length > 100) err('email', '이메일 모양이 맞지 않습니다.');
  var name = String(input.name === undefined || input.name === null ? '' : input.name).trim();
  if (!name) err('name', '이름을 적어 주세요.');
  else if (name.length > USR_NAME_MAX) err('name', '이름은 ' + USR_NAME_MAX + '자 안으로 적어 주세요.');
  var raw = Array.isArray(input.roles) ? input.roles : String(input.roles || '').split(',');
  var picked = raw.map(function (r) { return String(r).trim(); }).filter(Boolean);
  var unknown = usrUnknownRoles_(picked);
  if (unknown.length) err('roles', '알 수 없는 역할입니다: ' + unknown.join(', '));
  else if (picked.some(function (r) { return USR_OTHER_ROLES.indexOf(r) >= 0; })) err('roles', '학생·학부모 계정은 명단 올리기에서 만듭니다. 이 화면에서는 줄 수 없습니다.');
  var teacherRoles = USR_EDIT_ROLES.filter(function (r) { return picked.indexOf(r) >= 0; });
  if (!unknown.length && !teacherRoles.length) err('roles', '역할을 하나 이상 골라 주세요.');
  var keep = existing ? usrRolesOf_(existing).filter(function (r) { return USR_OTHER_ROLES.indexOf(r) >= 0; }) : [];   // 학생·학부모 역할은 그대로 둔다
  var hc = String(input.homeroomClass === undefined || input.homeroomClass === null ? '' : input.homeroomClass).trim();
  var cls = usrClassNorm_(hc);
  if (teacherRoles.indexOf('homeroom') >= 0) {
    if (!hc) err('homeroomClass', '담임은 담임 반(예: 1-3)을 적어 주세요.');
    else if (!cls) err('homeroomClass', '담임 반은 "학년-반" 모양으로 적어 주세요(예: 1-3).');
  } else if (hc) err('homeroomClass', '담임 반은 담임 역할을 골랐을 때만 적습니다.');
  if (existing && keep.length && !teacherRoles.length && !errors.length) err('roles', '이 계정은 학생·학부모 역할만 있습니다. 교사 역할을 주려면 역할을 골라 주세요.');
  var roles = ROLES.filter(function (r) { return teacherRoles.indexOf(r) >= 0 || keep.indexOf(r) >= 0; }).join(',');
  return { errors: errors, rec: errors.length ? null : { email: email, name: name, roles: roles, homeroom_class: teacherRoles.indexOf('homeroom') >= 0 ? cls : '', active: input.active === false ? 'FALSE' : 'TRUE' } };
}

/** 화면에 내보내는 계정 한 줄 */
function usrView_(row, selfEmail, names, adminLeft) {
  var roles = usrRolesOf_(row);
  var by = names ? String(names[normalizeEmail_(row.updated_by)] || '') : '';   // 마지막으로 바꾼 사람은 이름만(이메일은 싣지 않는다)
  return { id: row.id, email: normalizeEmail_(row.email), name: String(row.name || ''), roles: roles.filter(function (r) { return USR_EDIT_ROLES.indexOf(r) >= 0; }),
    rolesKo: roles.filter(function (r) { return USR_EDIT_ROLES.indexOf(r) >= 0; }).map(function (r) { return ROLE_LABELS[r] || r; }),
    homeroomClass: String(row.homeroom_class || '').trim(), active: isTruthy_(row.active), isSelf: normalizeEmail_(row.email) === normalizeEmail_(selfEmail),
    alsoStudentParent: roles.some(function (r) { return USR_OTHER_ROLES.indexOf(r) >= 0; }), token: usrToken_(row),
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
  var term = getCurrentTerm_();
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

/**
 * 이 저장이 막히는 까닭과 경고를 모은다(시트를 읽는다, 쓰지 않는다). rec = usrCheck_ 결과 rec, existing = 지금 행 또는 null, me = 접속자.
 * → {blocks:[문장], warnings:[문장], changes:[문장]}
 */
function usrJudge_(rec, existing, me, rows) {
  var blocks = [], warnings = [], changes = [], facts = { students: 0, dutyDays: 0, onlyRoles: [], homeroomEmpty: '' };   // facts = 화면이 확인 시트에 숫자로 보일 맡은 일
  var after = { active: rec.active === 'TRUE', roles: usrRolesOf_(rec) };
  if (existing) {
    var before = { active: isTruthy_(existing.active), roles: usrRolesOf_(existing) };
    var self = normalizeEmail_(existing.email) === normalizeEmail_(me.email);
    if (self && before.active && !after.active) blocks.push('내 계정은 이 화면에서 끌 수 없습니다. 다른 관리자 선생님께 부탁해 주세요.');
    if (before.roles.indexOf('admin') >= 0 && before.active && !(after.active && after.roles.indexOf('admin') >= 0) && usrActiveWithRole_(rows, 'admin', existing.id) < 1) {
      blocks.push('마지막 관리자입니다. 다른 관리자를 먼저 정한 뒤에 관리자 역할을 빼거나 끌 수 있습니다.');
    }
    if (before.roles.join() !== after.roles.join()) {
      var added = after.roles.filter(function (r) { return before.roles.indexOf(r) < 0; }), removed = before.roles.filter(function (r) { return after.roles.indexOf(r) < 0; });
      if (added.length) changes.push('역할 추가: ' + added.map(function (r) { return ROLE_LABELS[r] || r; }).join(', '));
      if (removed.length) changes.push('역할 빼기: ' + removed.map(function (r) { return ROLE_LABELS[r] || r; }).join(', '));
    }
    if (String(existing.homeroom_class || '').trim() !== rec.homeroom_class) changes.push('담임 반: ' + (String(existing.homeroom_class || '').trim() || '없음') + ' → ' + (rec.homeroom_class || '없음'));
    if (String(existing.name || '') !== rec.name) changes.push('이름 바꿈');
    if (before.active !== after.active) changes.push(after.active ? '켬' : '끔');
    var lost = before.active && (!after.active || (before.roles.indexOf('hall_teacher') >= 0 && after.roles.indexOf('hall_teacher') < 0));
    if (lost) {
      var n = usrAssignedCount_(existing.email);
      facts.students = n;
      if (n) warnings.push('이번 기간 담당 학생이 ' + n + '명 있습니다. 담당을 바꾸는 일은 명단·등록 화면에서 합니다. 그때까지 이 학생들의 담당 기능은 이 계정으로 열리지 않습니다.');
    }
    if (before.active && !after.active) {
      var duty = usrDutyAhead_(existing.email);
      facts.dutyDays = duty;
      if (duty) warnings.push('오늘 이후 근무가 ' + duty + '일 남아 있습니다. 근무표에서 다른 선생님으로 바꿔 주세요.');
    }
    ['attendance', 'duty_manager'].forEach(function (role) {
      var had = before.active && before.roles.indexOf(role) >= 0, has = after.active && after.roles.indexOf(role) >= 0;
      if (had && !has && usrActiveWithRole_(rows, role, existing.id) < 1) facts.onlyRoles.push(role);
      if (had && !has && usrActiveWithRole_(rows, role, existing.id) < 1) warnings.push('켜진 ' + ROLE_LABELS[role] + ' 계정이 이 선생님 한 분뿐입니다. 빼면 ' + ROLE_LABELS[role] + ' 일을 할 사람이 없어집니다.');
    });
    if (before.roles.indexOf('homeroom') >= 0 && after.roles.indexOf('homeroom') < 0 && String(existing.homeroom_class || '').trim()) { facts.homeroomEmpty = String(existing.homeroom_class).trim(); warnings.push(String(existing.homeroom_class).trim() + ' 반에 담임이 없어집니다.'); }
    if (!changes.length) changes.push('바뀐 것이 없습니다.');
  } else {
    changes.push('새 계정을 만듭니다(' + (rec.roles.split(',').map(function (r) { return ROLE_LABELS[r] || r; }).join(', ')) + (rec.homeroom_class ? ' · ' + rec.homeroom_class : '') + ').');
  }
  return { blocks: blocks, warnings: warnings, changes: changes, facts: facts };
}

/** 입력 → 기존 행 찾기 + 검사 + 판정(preview와 save가 같이 쓴다) → {errors, rec, existing, judge} */
function usrPlan_(input, me) {
  var email = normalizeEmail_(input && input.email), existing = email ? usrFindByEmail_(email) : null;
  if (existing && !usrIsTeacherSide_(existing)) {
    return { errors: [{ field: 'email', message: '학생·학부모 계정입니다. 명단 올리기에서 관리합니다.' }], rec: null, existing: existing, judge: null };
  }
  var c = usrCheck_(input, existing);
  if (c.errors.length) return { errors: c.errors, rec: null, existing: existing, judge: null };
  return { errors: [], rec: c.rec, existing: existing, judge: usrJudge_(c.rec, existing, me, readAll_('users')) };
}

/**
 * 저장 전 미리 보기(users.edit). 쓰지 않는다. input = {email, name, roles:[…], homeroomClass, active}.
 * → {ok:true, isNew, changes:[…], warnings:[…], blocks:[…], expect} | {ok:false, errors:[{field,message}]}
 * 막힘이 있으면 ok는 true지만 blocks가 비어 있지 않다(화면은 [저장]을 끈다). expect는 화면이 본 계정 행의 표(저장 때 락 안에서 비교).
 */
function previewUser(input) {
  var me = requirePermission_('users.edit');
  invalidate_('db', 'users');
  var p = usrPlan_(input, me);
  if (p.errors.length) return { ok: false, errors: p.errors };
  return { ok: true, isNew: !p.existing, changes: p.judge.changes, warnings: p.judge.warnings, blocks: p.judge.blocks, facts: p.judge.facts, expect: usrToken_(p.existing) };
}

/**
 * 저장(users.edit): 추가·역할·담임 반·이름·켜기·끄기. 락 안에서 다시 읽고 다시 검사한다. expect가 지금 행과 다르면 {ok:false, stale:true}(다른 관리자가 먼저 바꿈).
 * 막힘(자기 끄기·마지막 관리자 등)이면 쓰지 않고 {ok:false, errors}. 경고는 저장을 막지 않고 응답에 담아 돌려준다.
 * → {ok:true, user:usrView_, warnings, changes} | {ok:false, stale?, errors}
 */
function saveUser(input, expect) {
  var me = requirePermission_('users.edit');
  return withLock_(function () {
    invalidate_('db', 'users');
    var p = usrPlan_(input, me);
    if (p.errors.length) return { ok: false, errors: p.errors };
    if (String(expect === undefined || expect === null ? '' : expect) !== usrToken_(p.existing)) {
      return { ok: false, stale: true, errors: [{ field: '', message: '그사이 다른 관리자 선생님이 이 계정을 바꿨습니다. 화면을 새로 불러온 뒤 다시 해 주세요.' }] };
    }
    if (p.judge.blocks.length) return { ok: false, errors: p.judge.blocks.map(function (m) { return { field: '', message: m }; }) };
    var saved;
    if (p.existing) {
      var patch = { name: p.rec.name, roles: p.rec.roles, homeroom_class: p.rec.homeroom_class, active: p.rec.active };
      saved = updateRecord_('users', p.existing.id, patch, me.email);
    } else {
      saved = appendRecord_('users', { email: p.rec.email, name: p.rec.name, roles: p.rec.roles, homeroom_class: p.rec.homeroom_class, active: p.rec.active, memo: '' }, me.email);
    }
    invalidate_('db', 'users');
    var all = readAll_('users'), names = {};
    all.forEach(function (r) { names[normalizeEmail_(r.email)] = String(r.name || ''); });
    var row = all.filter(function (u) { return u.id === (saved && saved.id || (p.existing && p.existing.id)); })[0];
    return { ok: true, user: row ? usrView_(row, me.email, names, usrActiveWithRole_(all, 'admin', '') - 1) : null, warnings: p.judge.warnings, changes: p.judge.changes };
  });
}
