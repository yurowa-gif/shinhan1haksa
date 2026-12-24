/**
 * R32 교사 계정 화면(C55)이 쓰는 규칙 — 추가·고치기 검사, 끄기·역할 빼기 판정과 경고. 순수 함수.
 * users 탭: email, name, roles(쉼표), homeroom_class('학년-반', Auth.gs sameClass_가 읽는 모양), active(TRUE·FALSE), memo.
 * 학생·학부모 계정은 명단 올리기가 만든다 — 이 규칙은 그 계정을 쓰지 않는다(화면은 보기만).
 */

/** 이 화면에서 줄 수 있는 역할(Schema.gs ROLES 중 교사 쪽, 그 순서로 저장) */
var USER_TEACHER_ROLES = ['admin', 'duty_manager', 'attendance', 'hall_teacher', 'homeroom'];
var USER_PORTAL_ROLES = ['student', 'parent'];
var USER_ROLE_KO = { admin: '관리자', duty_manager: '근무표 담당', attendance: '출결 담당', hall_teacher: '학사 교사', homeroom: '담임', student: '학생', parent: '학부모' };
var USER_NAME_MAX = 20;

/** 이메일 다듬기(Auth.gs normalizeEmail_와 같게: 앞뒤 공백 빼고 소문자) */
function userEmail_(v) { return ruleStr_(v).toLowerCase(); }

/** 켜져 있는가(Auth.gs isTruthy_와 같은 값들 — 시험이 지킨다) */
function userActive_(v) { return ['true', 'o', 'y', 'yes', '1', '예', '활성'].indexOf(ruleStr_(v).toLowerCase()) >= 0; }

/** roles 칸(쉼표·공백·가운뎃점) → 역할 배열(모르는 값도 그대로 — 검사는 부르는 쪽) */
function userRoles_(v) {
  if (Array.isArray(v)) return v.map(function (r) { return ruleStr_(r).toLowerCase(); }).filter(Boolean);
  return ruleStr_(v).split(/[,\s·]+/).map(function (r) { return r.trim().toLowerCase(); }).filter(Boolean);
}

/** 담임 반 '1-3'·'1 - 03' → '1-3', 틀리면 '' */
function userClass_(v) {
  var m = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(ruleStr_(v));
  if (!m || Number(m[1]) < 1 || Number(m[2]) < 1) return '';
  return Number(m[1]) + '-' + Number(m[2]);
}

function userById_(users, id) { return (users || []).filter(function (u) { return u && ruleStr_(u.id) === ruleStr_(id); })[0] || null; }

/**
 * 추가·고치기 검사. input = {id(고칠 때), email, name, roles(배열 또는 쉼표), homeroomClass}, existing = users 행,
 * ctx = {selfEmail, counts}(counts는 userGuard_와 같다 — 고칠 때 역할을 빼면 경고에 쓴다).
 * → {ok, row:{email, name, roles, homeroom_class}, errors, warnings}. 새 계정은 active TRUE로 저장한다(부르는 쪽).
 * 고칠 때 이메일은 바꾸지 않는다(로그인 계정이 바뀌므로 끄고 새로 만든다).
 */
function userCheck_(input, existing, ctx) {
  var i = input || {}, users = existing || [], errors = [], warnings = [];
  var before = i.id ? userById_(users, i.id) : null;
  if (i.id && !before) return { ok: false, row: null, errors: ['계정을 찾을 수 없습니다. 목록을 새로 불러와 주세요.'], warnings: [] };
  if (before && userRoles_(before.roles).some(function (r) { return USER_PORTAL_ROLES.indexOf(r) >= 0; })) {
    return { ok: false, row: null, errors: ['학생·학부모 계정은 명단 올리기에서 바꿉니다.'], warnings: [] };
  }
  var email = before ? userEmail_(before.email) : userEmail_(i.email);
  if (!before) {
    if (!email) errors.push('이메일을 적어 주세요.');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('이메일 주소를 확인해 주세요' + ruleNowText_(i.email) + '.');
    else {
      var dup = users.filter(function (u) { return u && userEmail_(u.email) === email; })[0];
      var who = ruleStr_(dup && dup.name) || email;
      if (dup) errors.push(userActive_(dup.active) ? '이미 있는 계정입니다(' + who + '). 그 계정을 열어 역할을 바꿔 주세요.' : '이미 있는 계정입니다(' + who + ', 꺼짐). 새로 추가하지 말고 꺼진 계정에서 다시 켜 주세요.');
    }
  } else if (i.email !== undefined && userEmail_(i.email) && userEmail_(i.email) !== email) {
    errors.push('이메일은 바꿀 수 없습니다. 새 이메일로 계정을 만들고 이 계정은 꺼 주세요.');
  }
  var name = ruleStr_(i.name);
  if (!name) errors.push('이름을 적어 주세요.');
  else if (name.length > USER_NAME_MAX) errors.push('이름은 ' + USER_NAME_MAX + '자까지 적을 수 있습니다. 지금 ' + name.length + '자입니다.');
  var asked = userRoles_(i.roles);
  var portal = asked.filter(function (r) { return USER_PORTAL_ROLES.indexOf(r) >= 0; });
  var unknown = asked.filter(function (r) { return USER_TEACHER_ROLES.indexOf(r) < 0 && USER_PORTAL_ROLES.indexOf(r) < 0; });
  if (portal.length) errors.push('학생·학부모 역할은 이 화면에서 주지 않습니다. 명단 올리기가 만듭니다.');
  if (unknown.length) errors.push('모르는 역할입니다: ' + unknown.join(', ') + '.');
  var roles = USER_TEACHER_ROLES.filter(function (r) { return asked.indexOf(r) >= 0; });
  if (!roles.length && !portal.length && !unknown.length) errors.push('역할을 하나 이상 골라 주세요.');
  var cls = '';
  if (roles.indexOf('homeroom') >= 0) {
    cls = userClass_(i.homeroomClass);
    if (!cls) errors.push(ruleStr_(i.homeroomClass) ? '담임 반을 1-3처럼 학년-반으로 적어 주세요' + ruleNowText_(i.homeroomClass) + '.' : '담임이면 반을 골라 주세요.');
    else {
      var same = users.filter(function (u) {
        return u && userActive_(u.active) && userEmail_(u.email) !== email && userRoles_(u.roles).indexOf('homeroom') >= 0 && userClass_(u.homeroom_class) === cls;
      });
      if (same.length) warnings.push(cls + '반 담임이 이미 있습니다(' + same.map(function (u) { return ruleStr_(u.name) || userEmail_(u.email); }).join(', ') + '). 두 사람 모두 그 반을 봅니다.');
    }
  } else if (ruleStr_(i.homeroomClass)) warnings.push('담임이 아니어서 담임 반은 비우고 저장합니다.');
  if (before && !errors.length) {
    var g = userGuard_(before, { roles: roles, active: true }, users, ctx);
    errors = errors.concat(g.errors);
    warnings = warnings.concat(g.warnings);
  }
  return { ok: !errors.length, row: errors.length ? null : { email: email, name: name, roles: roles.join(','), homeroom_class: cls },
    errors: errors, warnings: errors.length ? [] : warnings };
}

/**
 * 끄기·켜기. → {ok, patch:{active:'TRUE'|'FALSE'}, errors, warnings}. ctx = userGuard_와 같다.
 */
function userActiveCheck_(userId, active, existing, ctx) {
  var u = userById_(existing, userId);
  if (!u) return { ok: false, patch: null, errors: ['계정을 찾을 수 없습니다. 목록을 새로 불러와 주세요.'], warnings: [] };
  if (userRoles_(u.roles).some(function (r) { return USER_PORTAL_ROLES.indexOf(r) >= 0; })) {
    return { ok: false, patch: null, errors: ['학생·학부모 계정은 명단 올리기에서 바꿉니다.'], warnings: [] };
  }
  if (!!active === userActive_(u.active)) return { ok: true, patch: {}, errors: [], warnings: [] };
  if (active) return { ok: true, patch: { active: 'TRUE' }, errors: [], warnings: [] };
  var g = userGuard_(u, { roles: userRoles_(u.roles), active: false }, existing, ctx);
  return { ok: !g.errors.length, patch: g.errors.length ? null : { active: 'FALSE' }, errors: g.errors, warnings: g.errors.length ? [] : g.warnings };
}

/**
 * 끄기·역할 빼기 판정. before = users 행, next = {roles:[], active}, users = 모든 행,
 * ctx = {selfEmail, counts:{assignedStudents(지금 운영 기간에 이 교사가 담당인 학생 수), dutyLeft(오늘 이후 근무표에 이 교사 이름이 있는 날 수)}}
 * — counts는 기능이 센다(enrollments의 지금 기간·teacher_email, duty 근무표의 오늘 이후 칸).
 * errors(막음): 자기 자신 끄기, 마지막 켜진 관리자의 관리자 역할 빼기·끄기.
 * warnings(알림만): 담당 학생이 있는 학사 교사를 끄거나 학사 교사 역할을 뺌, 남은 근무가 있는데 끔, 유일한 출결 담당·근무표 담당이 빠짐,
 *   자기 관리자 역할을 뺌(다른 관리자가 있을 때).
 */
function userGuard_(before, next, users, ctx) {
  var c = ctx || {}, counts = c.counts || {}, errors = [], warnings = [];
  var email = userEmail_(before && before.email), self = !!email && email === userEmail_(c.selfEmail);
  var had = userRoles_(before && before.roles), now = next.active ? userRoles_(next.roles) : [];
  var lost = function (r) { return had.indexOf(r) >= 0 && now.indexOf(r) < 0; };
  var others = function (r) {
    return (users || []).filter(function (u) { return u && userEmail_(u.email) !== email && userActive_(u.active) && userRoles_(u.roles).indexOf(r) >= 0; }).length;
  };
  var wasActive = userActive_(before && before.active);
  if (self && !next.active) errors.push('내 계정은 내가 끌 수 없습니다. 다른 관리자 선생님께 부탁해 주세요.');
  if (wasActive && lost('admin') && !others('admin')) errors.push('관리자가 한 분뿐이라 ' + (next.active ? '뺄' : '끌') + ' 수 없습니다. 다른 선생님을 먼저 관리자로 정해 주세요.');
  if (errors.length) return { errors: errors, warnings: [] };
  if (!wasActive) return { errors: [], warnings: [] };
  if (self && lost('admin')) warnings.push('내 관리자 역할을 빼면 저장한 뒤 이 화면을 다시 열 수 없습니다.');
  var only = { attendance: '사전 특이사항을 확인할 사람이 없습니다.', duty_manager: '근무표를 짤 사람이 없습니다.' };
  ['attendance', 'duty_manager'].forEach(function (r) {
    if (lost(r) && !others(r)) warnings.push(USER_ROLE_KO[r] + '이 이 선생님 한 분뿐입니다. ' + (next.active ? '빼면 ' : '끄면 ') + only[r]);
  });
  if (lost('hall_teacher') && Number(counts.assignedStudents) > 0) warnings.push('담당 학생 ' + Number(counts.assignedStudents) + '명이 이 선생님 이름으로 남아 있습니다. 담당 선생님을 바꿔 주세요. 바꾸기 전까지는 이 학생들의 상담 신청·피드백을 맡을 선생님이 없습니다.');
  if (!next.active && Number(counts.dutyLeft) > 0) warnings.push('앞으로 남은 근무 ' + Number(counts.dutyLeft) + '일이 이 선생님 이름으로 남아 있습니다. 근무표를 바꿔 주세요. 바꾸기 전까지는 그날 근무 칸에 이 선생님 이름이 그대로 나옵니다.');
  return { errors: [], warnings: warnings };
}
