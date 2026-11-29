/**
 * C53 F17 학생 타임라인(교사용, 전역 이름 접두어 tlf). 시안 docs/design/stage6/screens.md 6절 t-timeline, 결정 96·97·104·105.
 * 줄을 만들고 기간별로 묶고 보는 사람에 맞게 거르는 것은 규칙 s6TimelineView_(R24, Stage6Rules.gs)가 한다 — 이 파일은 시트에서 읽어 규칙에 넘기고(기능 계산: 출결 요약),
 * 보는 사람 머리 정보(지금 담당·전 담당·담임·관리자)를 더한다.
 * - 보기(timeline.view, pastAssigned): 지금 담당·전 담당·담임(자기 반)·관리자. 학생·학부모·출결 담당·근무표 담당·다른 교사는 열리지 않는다.
 *   어느 기간이 보이는지는 규칙이 기간마다 판정한다(전 담당 = 자기 담당 기간만, 담임 = 이번 기간만, 지금 담당·관리자 = 전부). 상담 내용·신청 메모·원본 파일 id는 줄에 없다.
 * - 쓰기는 이 화면에 없다(줄을 누르면 각 기록 화면으로 간다 — 거기서 지금 담당만 쓴다).
 * - 학생 고르기(timeline.list, 역할만): 지금 담당 학생(최근 기록 날짜)과 전에 담당한 학생(읽기 전용). 관리자·담임은 보이는 학생 전체.
 */

/** 탭이 아직 없으면([]) — setup 전 */
function tlfRead_(sheet, kind) {
  try { return readAll_(sheet, kind); } catch (e) { if (String(e.message).indexOf('탭이 없습니다') < 0) throw e; return []; }
}

function tlfNames_() {
  var names = {};
  readAll_('users').forEach(function (u) { names[normalizeEmail_(u.email)] = String(u.name || ''); });
  return names;
}

/** 이 접속자가 이 학생 타임라인을 볼 때의 base(s6RoleForRow_의 base). 관리자이면서 학사 교사면 adminToo(담당 기간은 담당, 그 밖은 관리자) */
function tlfBase_(user, student, nowTermId) {
  var admin = hasRole_(user, 'admin'), hall = hasRole_(user, 'hall_teacher');
  var hr = hasRole_(user, 'homeroom') && sameClass_(user.homeroomClass, student.grade, student.class_no);
  return { role: admin && !hall ? 'admin' : hr ? 'homeroom' : 'none', hallTeacher: hall, adminToo: admin && hall, nowTermId: nowTermId || '' };
}

/**
 * 출결 요약 원료: 이 학생이 등록된 기간마다 → 이번 기간은 달마다, 지난 기간은 기간 전체 한 묶음 [{termId, month|'', totals}].
 * 칸 계산은 출결 결과 정리(Results.gs)와 같다(resLoad_·resCell_·attResultTotals_). 입실 중인 운영한 날만 센다. 실패하면 그 기간은 건너뛴다(출결 줄만 빠진다).
 */
function tlfAttendance_(user, student, termsOf, enrollments, nowTermId, today, visibleIds) {
  var out = [];
  termsOf.forEach(function (t) {
    try {
      if (visibleIds && visibleIds.indexOf(t.id) < 0) return;   // 보는 사람에게 안 보이는 기간은 계산하지 않는다(기간마다 출석 시트를 읽으므로)
      if (!t.start_date || t.start_date > today) return;
      var to = t.end_date < today ? t.end_date : today;
      var ctx = resLoad_(user, t.start_date, to, { maxDays: 400 });
      if (ctx.error) return;
      var enr = enrollments.filter(function (e) { return e.term_id === t.id && e.student_id === student.id; })[0];
      if (!enr) return;
      var s = { raw: student, enr: enr };
      var exRows = (resRowsByStudent_(ctx.rows)[student.id] || []), fixed = resRowsByStudent_(ctx.fixed || [])[student.id] || [];
      var byMonth = {}, order = [];
      ctx.dates.forEach(function (d) {
        if (!ctx.plans[d].operating || statusOn_(ctx.changes, student.id, '학사', d) !== '입실') return;
        var m = t.id === nowTermId ? d.slice(0, 7) : '';
        if (!byMonth[m]) { byMonth[m] = []; order.push(m); }
        byMonth[m].push(resCell_(ctx, s, exRows.filter(function (r) { return String(r.date) === d; }), fixed, d));
      });
      order.forEach(function (m) { out.push({ termId: t.id, month: m, totals: attResultTotals_(byMonth[m]) }); });
    } catch (e) { console.warn('타임라인 출결 요약 생략(' + t.id + '): ' + e.message); }
  });
  return out;
}

/** 그 기간이 이 접속자에게 보이는가(규칙과 같은 판정: 기간마다 s6RoleForRow_ → s6Visible_ 'timeline', 담임은 이번 기간만). 출결 계산을 보이는 기간으로 줄이는 데만 쓴다 */
function tlfTermVisible_(enrollments, email, sid, termId, base) {
  var v = s6RoleForRow_(enrollments, email, sid, termId, base);
  if (v.role !== 'assigned' && base.adminToo) v = { role: 'admin', isSelf: false, isChild: false };
  if (v.role === 'homeroom' && termId !== base.nowTermId) return false;
  return s6Visible_(v, 'timeline', {}).length > 0;
}

/**
 * 한 학생의 타임라인(timeline.view — 지금 담당·전 담당·담임·관리자). 응답은 보는 사람에 맞게 규칙이 거른 것.
 * → {ok, student:{id,name,grade,classNo,number}, active(지금 학사 입실), viewer:{kind:'assigned'|'former'|'homeroom'|'admin', nowTeacher, nowTermName, firstTermName, formerTerms:[이름]},
 *    summary:{out, profileVersion, inquiry}, groups, chips, empty}
 */
function getStudentTimeline(studentId) {
  var user = requirePermission_('timeline.view', { studentId: studentId });
  var sid = String(studentId || '');
  var student = findById_('students', sid);
  if (!student) throw new Error('학생을 찾을 수 없습니다.');
  ['terms', 'enrollments', 'status_changes', 'students', 'users'].forEach(function (n) { invalidate_('db', n); });
  var terms = readAll_('terms'), enr = readAll_('enrollments'), changes = readAll_('status_changes'), today = today_();
  var now = getCurrentTerm_(), nowId = now ? now.id : '', names = tlfNames_();
  var base = tlfBase_(user, student, nowId);
  var mine = function (rows) { return rows.filter(function (r) { return ruleStr_(r.student_id) === sid; }); };
  var violations = [];
  terms.forEach(function (t) { violations = violations.concat(mine(vioViolations_(t))); });
  var enrolledTerms = terms.filter(function (t) { return enr.some(function (e) { return e.term_id === t.id && e.student_id === sid; }); });
  var profiles = mine(tlfRead_('career_profiles')), inquiries = mine(tlfRead_('inquiry_records'));
  var visibleIds = enrolledTerms.filter(function (t) { return tlfTermVisible_(enr, user.email, sid, t.id, base); }).map(function (t) { return t.id; });
  var sources = {
    profiles: profiles, plans: mine(tlfRead_('course_plans')), inquiries: inquiries, feedback: mine(tlfRead_('feedback')),
    requests: mine(tlfRead_('counsel_requests', 'counsel')), notes: mine(tlfRead_('counsel_notes', 'counsel')), violations: violations,
    attendance: tlfAttendance_(user, student, enrolledTerms, enr, nowId, today, visibleIds)
  };
  var view = s6TimelineView_(sources, sid, { terms: terms, enrollments: enr, base: base, email: user.email, names: names, today: today });   // today = 학교 시간 오늘: 시작하지 않은 기간은 규칙이 뺀다(R31)
  var nowGroup = view.groups.filter(function (g) { return g.now; })[0];
  var kind = nowGroup ? (nowGroup.role === 'assigned' ? 'assigned' : nowGroup.role === 'admin' ? 'admin' : 'homeroom') : 'former';
  var nowEnr = enr.filter(function (e) { return e.term_id === nowId && e.student_id === sid; })[0];
  var firstTerm = enrolledTerms.slice().sort(function (a, b) { return a.start_date < b.start_date ? -1 : 1; })[0];
  // 머리 요약은 보이는 기간의 기록만으로 센다(전 담당·담임이 못 보는 기간의 숫자가 새지 않게). 전 담당에게는 요약 자체를 주지 않는다(시안: '읽기 전용'만)
  var live = function (r) { return ruleStr_(r.status) !== '취소'; };
  var shownIds = view.groups.map(function (g) { return g.termId; });
  var outOpts = typeof vioOutOpts_ === 'function' ? vioOutOpts_() : null;
  var outN = 0;
  violations.forEach(function (v) { if (ruleRowLive_(v) && v.term_id === nowId && shownIds.indexOf(nowId) >= 0) outN += outOpts ? outWeight_(v, outOpts) : 1; });
  var versions = profiles.filter(function (r) { return live(r) && shownIds.indexOf(ruleStr_(r.term_id)) >= 0; }).map(function (r) { return Number(r.version) || 0; });
  var inqN = inquiries.filter(function (r) { return live(r) && shownIds.indexOf(ruleStr_(r.term_id)) >= 0; }).length;
  var shown = view.groups.map(function (g) { return g.termName; });
  return { ok: true, student: { id: student.id, name: student.name, grade: +student.grade, classNo: student.class_no, number: student.number },
    active: statusOn_(changes, sid, '학사', today) === '입실',
    viewer: { kind: kind, nowTeacher: nowEnr ? names[normalizeEmail_(nowEnr.teacher_email)] || '' : '', nowTermName: now ? now.name : '', firstTermName: firstTerm ? firstTerm.name : '',
      formerTerms: kind === 'former' ? shown : [] },
    summary: kind === 'former' ? null : { out: outN, profileVersion: versions.length ? Math.max.apply(null, versions) : 0, inquiry: inqN },
    groups: view.groups, chips: view.chips, empty: view.empty };
}

/**
 * 학생 고르기(timeline.list — 역할만). 지금 담당 교사 = {now:[지금 담당 학생], former:[전에 담당한 학생(지금 담당이 아님)]}, 관리자·담임 = {all:[보이는 학생 전체]}.
 * 한 줄 = {id, name, grade, classNo, number, last('' = 기록 없음, 최근 기록 날짜), termName(former: 담당했던 가장 최근 기간), nowTeacher(former), left(학사를 나갔는가)}.
 * 최근 기록 날짜는 상담·진로 프로필·상담 신청·탐구 기록 가운데 가장 늦은 날(줄 계산을 하지 않는 가벼운 값). 관리자이면서 학사 교사면 지금 담당 구역 + 나머지 전체.
 */
function getTimelineRoster() {
  var user = requirePermission_('timeline.list');
  ['terms', 'enrollments', 'status_changes', 'students', 'users'].forEach(function (n) { invalidate_('db', n); });
  var terms = readAll_('terms'), enr = readAll_('enrollments'), students = readAll_('students'), changes = readAll_('status_changes'), today = today_();
  var now = getCurrentTerm_(), nowId = now ? now.id : '', names = tlfNames_();
  var byId = {};
  students.forEach(function (s) { byId[s.id] = s; });
  var last = {};
  var bump = function (sid, at) { var d = ruleStr_(at).slice(0, 10); if (d && d > (last[sid] || '')) last[sid] = d; };
  tlfRead_('counsel_notes', 'counsel').forEach(function (r) { if (ruleRowLive_(r)) bump(ruleStr_(r.student_id), r.date); });
  tlfRead_('career_profiles').forEach(function (r) { if (ruleRowLive_(r)) bump(ruleStr_(r.student_id), r.submitted_at); });
  tlfRead_('counsel_requests', 'counsel').forEach(function (r) { if (ruleStr_(r.status) !== '취소') bump(ruleStr_(r.student_id), r.created_at); });
  tlfRead_('inquiry_records').forEach(function (r) { if (ruleRowLive_(r)) bump(ruleStr_(r.student_id), r.updated_at || r.created_at); });
  var termById = {};
  terms.forEach(function (t) { termById[t.id] = t; });
  var line = function (s, extra) {
    return Object.assign({ id: s.id, name: s.name, grade: +s.grade, classNo: s.class_no, number: s.number, last: last[s.id] || '', left: statusOn_(changes, s.id, '학사', today) !== '입실' }, extra || {});
  };
  // 전에 담당한 학생 줄에는 최근 기록 날짜(last)를 넣지 않는다 — 전 기간 기록의 날짜라 전 담당이 볼 수 없는 이번 기간 날짜가 샌다
  var lineFormer = function (s, extra) { var l = line(s, extra); delete l.last; return l; };
  var sortFn = function (a, b) { return (a.grade - b.grade) || (+a.classNo - +b.classNo) || (+a.number - +b.number); };
  var res = { ok: true, now: [], former: [], all: [] };
  var seen = {};
  if (hasRole_(user, 'hall_teacher')) {
    var mineNow = {}, pastBy = {};
    enr.forEach(function (e) {
      if (normalizeEmail_(e.teacher_email) !== user.email || !byId[e.student_id]) return;
      if (e.term_id === nowId) mineNow[e.student_id] = true;
      else { var t = termById[e.term_id]; if (t && (!pastBy[e.student_id] || t.start_date > pastBy[e.student_id].start_date)) pastBy[e.student_id] = t; }
    });
    Object.keys(mineNow).forEach(function (id) { seen[id] = true; res.now.push(line(byId[id])); });
    Object.keys(pastBy).forEach(function (id) {
      if (mineNow[id]) return;
      seen[id] = true;
      var cur = enr.filter(function (e) { return e.term_id === nowId && e.student_id === id; })[0];
      res.former.push(lineFormer(byId[id], { termName: pastBy[id].name, nowTeacher: cur ? names[normalizeEmail_(cur.teacher_email)] || '' : '' }));
    });
  }
  if (hasRole_(user, 'admin') || hasRole_(user, 'homeroom')) {
    enr.forEach(function (e) {
      var s = byId[e.student_id];
      if (e.term_id !== nowId || !s || seen[s.id]) return;
      if (hasRole_(user, 'admin') || sameClass_(user.homeroomClass, s.grade, s.class_no)) {
        seen[s.id] = true;
        var l = line(s);
        if (!hasRole_(user, 'admin')) delete l.last;   // 담임은 이번 기간만 본다 — 전 기간 기록 날짜(last)를 주지 않는다
        res.all.push(l);
      }
    });
  }
  ['now', 'former', 'all'].forEach(function (k) { res[k].sort(sortFn); });
  res.nowTermName = now ? now.name : '';
  return res;
}
