/**
 * F12 최소(2단계, CODING-A): 2OUT 학부모 면담 기록과 퇴실 확정 관문. 전역 이름 접두어 cns. docs/plan/stage2.md C13.
 * 면담 행은 상담일지 파일(kind 'counsel')에만 쓴다. 내용(content)은 운영 DB audit_log에는 글자 수만 남고(Db.gs), 이 파일의 어떤 응답에도 나가지 않는다.
 */

var CNS_TYPE_OUT2 = '2OUT 학부모 면담';
var CNS_CONTENT_MAX = 2000;

/** 그 학생의 마지막 2OUT 퇴실 적용일('yyyy-MM-dd', 없으면 ''). 유효한 학사 퇴실 중 메모가 [2OUT]로 시작하거나 사유가 '2OUT 퇴실'인 것 */
function cnsLastOut2Exit_(changes, studentId) {
  var sid = ruleStr_(studentId), last = '';
  (changes || []).forEach(function (c) {
    if (!c || !ruleRowLive_(c) || ruleStr_(c.student_id) !== sid || ruleStr_(c.item) !== '학사' || ruleStr_(c.value) !== '퇴실') return;
    if (ruleStr_(c.memo).indexOf('[2OUT]') !== 0 && ruleStr_(c.reason) !== '2OUT 퇴실') return;
    if (ruleStr_(c.effective_date) > last) last = ruleStr_(c.effective_date);
  });
  return last;
}

/**
 * 퇴실 관문이 읽는 면담 목록(내용 없이).
 * ASSUMPTION: 같은 기간에 2OUT 퇴실 뒤 다시 입실한 학생은 그 퇴실 적용일 **이후** 날짜의 면담만 인정한다(옛 면담으로 관문이 다시 열리지 않게).
 * 선생님 답이 오면 R9 규칙(outDismissalGate_)으로 옮긴다(followups R9 질문).
 * 결정 63: 2OUT으로 퇴실한 학생은 그 학기·다음 학기에 다시 들어올 수 없다(재입실은 규칙·입퇴실 저장 쪽에서 막는다). 그래도 퇴실 취소(결정 59)로 되돌린 경우에는 이 가정이 맞는 동작이다.
 */
function cnsNotesForGate_(changes) {
  changes = changes || readAll_('status_changes');
  var exitOf = {};
  return readAll_('counsel_notes', 'counsel').filter(function (n) {
    var sid = ruleStr_(n.student_id);
    if (!(sid in exitOf)) exitOf[sid] = cnsLastOut2Exit_(changes, sid);
    return !exitOf[sid] || ruleStr_(n.date) > exitOf[sid];
  }).map(function (n) {
    return { id: n.id, student_id: n.student_id, date: n.date, teacher_email: n.teacher_email, type: n.type, linked_violation_id: n.linked_violation_id, status: n.status };
  });
}

/**
 * 한 학생의 이번 기간 퇴실 확정 관문(R9 outDismissalGate_ 그대로) + 연결될 둘째 OUT 행. 읽기만 한다.
 * 저장·확정이 같은 락 안에서 다시 부른다(C20 saveMove도).
 * → {gate, term, trigger(둘째 OUT 행|null)}
 */
function cnsGateFor_(studentId) {
  var ctx = vioCarryCtx_();
  if (!ctx.tn.cur) throw new Error('운영 기간이 없습니다.');
  return cnsGateOf_(ctx, String(studentId || ''));
}

/**
 * (결정 109) 한 학생의 관문 — 지난 기간에 2OUT이 되어 마무리 못 한 학생(carried)이면 지난 기간 관문, 아니면 지금 기간 관문.
 * ctx = vioCarryCtx_()(시트는 ctx를 만들 때 한 번만 읽는다 — 학생 수만큼 읽지 않는다).
 * → {gate, term(관문의 기간 행), trigger(둘째 OUT 행|null), carried, curTerm, prevTerm(carried일 때만), dismissUntil}
 */
function cnsGateOf_(ctx, studentId) {
  var co = vioCarryOf_(ctx, studentId);
  var term = co.carried ? ctx.tn.prev : ctx.tn.cur;
  var rows = ctx.vbt[String(term.id)] || [];
  var trigger = co.gate.triggerOutId ? rows.filter(function (v) { return String(v.id) === co.gate.triggerOutId; })[0] || null : null;
  return { gate: co.gate, term: term, trigger: trigger, carried: co.carried, curTerm: ctx.tn.cur, prevTerm: co.carried ? ctx.tn.prev : null, dismissUntil: co.dismissUntil };
}

/** 락 안에서 다시 읽기 전에 비울 캐시(지금·바로 앞 기간 violations 포함) */
function cnsInvalidate_() {
  ['terms', 'enrollments', 'status_changes', 'students'].forEach(function (t) { invalidate_('db', t); });
  var tn = outTermsNow_(readAll_('terms'), today_());
  [tn.cur, tn.prev].forEach(function (t) { if (t) invalidate_('db', termSheetName_('violations', t.id)); });
  invalidate_('counsel', 'counsel_notes');
}

/** 이 학생 면담의 '지금 담당교사'(결정 108·109) — 새 기간 명단의 담당, 없으면 지난 기간 퇴실 대상일 때 지난 기간 담당 → {email, termId} */
function cnsMeetingTeacher_(g, studentId) {
  return outMeetingTeacher_(readAll_('enrollments'), studentId, g.curTerm ? g.curTerm.id : '', g.carried && g.prevTerm ? g.prevTerm.id : '');
}

/** 그 학생 면담의 '지금 담당교사'가 아니면 거부(거부 기록 denied:action). 근무교사라는 이유로는 통과하지 않는다 */
function cnsRequireMeetingTeacher_(user, g, studentId, action) {
  var mt = cnsMeetingTeacher_(g, studentId);
  if (!mt.email || mt.email !== user.email) {
    logDenied_(user.email, action, '그 학생의 지금 담당교사 아님');
    throw new Error(DENIED_MESSAGE);
  }
}

/**
 * 2OUT 학부모 면담 기록(그 학생의 지금 담당교사 — 결정 108·109). input = {studentId, date, content}.
 * 첫 줄은 역할만(counsel.out2.save), 담당 판정은 락 안에서 outMeetingTeacher_(새 기간 명단의 담당, 없으면 지난 기간 퇴실 대상일 때 지난 기간 담당).
 * 락 안에서 2OUT 이상인지·면담 날짜(둘째 OUT 발생일 이상, 오늘 이하)를 확인하고 연결 OUT(linked_violation_id)은 서버가 정한다. 이미 면담이 있으면 취소 뒤에 다시.
 * → {ok:true, meeting:{date, teacher}} | {ok:false, errors:[{field,message}]}
 */
function saveOutMeeting(input) {
  var user = requirePermission_('counsel.out2.save');
  input = input || {};
  var err = function (field, message) { return { ok: false, errors: [{ field: field, message: message }] }; };
  var date = String(input.date || '').trim();
  if (!ymdIsValid_(date)) return err('date', '면담 날짜를 골라 주세요.');
  var content = String(input.content === undefined || input.content === null ? '' : input.content).trim();
  if (!content) return err('content', '면담 내용을 적어 주세요.');
  if (content.length > CNS_CONTENT_MAX) return err('content', '면담 내용은 ' + CNS_CONTENT_MAX + '자 안으로 적어 주세요.');
  return withLock_(function () {
    cnsInvalidate_();
    var student = findById_('students', String(input.studentId || ''));
    if (!student) return err('studentId', '학생을 찾을 수 없습니다.');
    var g = cnsGateFor_(student.id);
    cnsRequireMeetingTeacher_(user, g, student.id, 'counsel.out2.save');   // 그 학생의 지금 담당교사만(일반 상담일지 counsel.save와 별개)
    if (g.gate.alreadyLeft) return err('studentId', '이미 퇴실했거나 퇴실이 잡혀 있는 학생입니다.');
    if (g.gate.count < 2) return err('studentId', '2OUT이 된 학생만 학부모 면담을 기록합니다.');
    // ASSUMPTION: 인정되는 면담은 학생당 하나(고치려면 취소 뒤 다시 기록)
    if (g.gate.meetingNote) return err('date', '인정되는 면담이 이미 기록되어 있습니다. 고치려면 먼저 그 면담을 취소해 주세요.');
    var exitOn = cnsLastOut2Exit_(readAll_('status_changes'), student.id);
    if (exitOn && date <= exitOn) return err('date', '이전 2OUT 퇴실(' + (+exitOn.slice(5, 7)) + '월 ' + (+exitOn.slice(8, 10)) + '일) 이후 날짜여야 합니다.');
    var from = String(g.trigger.occurred_at).slice(0, 10);
    if (date < from) return err('date', '면담 날짜는 2OUT이 된 날(' + (+from.slice(5, 7)) + '월 ' + (+from.slice(8, 10)) + '일) 이후여야 합니다.');
    if (date > today_()) return err('date', '앞으로의 날짜는 기록할 수 없습니다.');
    appendRecord_('counsel_notes', {
      student_id: student.id, date: date, teacher_email: user.email, type: CNS_TYPE_OUT2, target: '학부모', linked_violation_id: g.gate.triggerOutId,
      content: content, show_to_parent: 'TRUE', status: '유효', cancel_reason: ''
    }, user.email, 'counsel');
    return { ok: true, meeting: { date: date, teacher: String(user.name || '') } };
  });
}

/**
 * 면담 취소(결정 108: 그 학생의 지금 담당교사 또는 관리자 — 쓴 사람이 누구든, 쓴 사람의 계정이 꺼졌어도). 첫 줄은 역할만 보고(counsel.out2.cancel),
 * 락 안에서 다시 읽어 관리자가 아니면 그 학생의 지금 담당교사인지 counsel.save로 다시 판정한다(근무교사라는 이유로는 통과하지 않는다 — noDuty). 담당이 바뀐 옛 작성자는 관리자가 아니면 거부.
 * ASSUMPTION: 이미 퇴실이 잡힌 학생의 면담, 그리고 유효한 [2OUT] 퇴실 메모가 가리키는 면담은 취소할 수 없다(퇴실 확정의 근거를 없애지 않는다).
 * → {ok:true} | {ok:false, errors}
 */
function cancelOutMeeting(noteId, reason) {
  var user = requirePermission_('counsel.out2.cancel');
  var err = function (field, message) { return { ok: false, errors: [{ field: field, message: message }] }; };
  var why = String(reason === undefined || reason === null ? '' : reason).trim();
  if (why.length < 2 || why.length > 200) return err('reason', '취소 사유를 2자 이상 200자 안으로 적어 주세요.');
  return withLock_(function () {
    cnsInvalidate_();
    var note = findById_('counsel_notes', String(noteId || ''), 'counsel');
    if (!note || String(note.type).trim() !== CNS_TYPE_OUT2) return err('noteId', '면담 기록을 찾을 수 없습니다. 새로 불러온 뒤 다시 해 주세요.');
    var g = cnsGateFor_(note.student_id);
    if (!hasRole_(user, 'admin')) cnsRequireMeetingTeacher_(user, g, note.student_id, 'counsel.out2.cancel');   // 관리자가 아니면 지금 그 학생의 담당교사여야 한다(작성자 조건은 없다)
    if (!ruleRowLive_(note)) return err('noteId', '이미 취소된 면담입니다.');
    var used = readAll_('status_changes').some(function (c) { return ruleRowLive_(c) && ruleStr_(c.memo).indexOf('[2OUT]') === 0 && ruleStr_(c.memo).indexOf('note:' + ruleStr_(note.id)) >= 0; });
    if (used) return err('noteId', '퇴실 확정에 쓰인 면담은 취소할 수 없습니다.');   // 학생 상태와 상관없이(재입실 뒤에도)
    if (g.gate.alreadyLeft) return err('noteId', '이미 퇴실이 잡힌 학생의 면담은 취소할 수 없습니다.');
    updateRecord_('counsel_notes', note.id, { status: '취소', cancel_reason: why }, user.email, 'counsel');
    return { ok: true };
  });
}
