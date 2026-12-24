/** R35 결정 109 — 기간 끝에 마무리 못 한 2OUT을 다음 기간 끝까지(outTermsNow_·outCarryOver_·outMeetingTeacher_). 가짜 학생만. */
const assert = require('assert');
const { test, loadGs, plain } = require('../helpers/harness');

const ctx = loadGs(['src/rules/DateRules.gs', 'src/rules/AttendanceRules.gs', 'src/rules/StatusRules.gs', 'src/rules/OutRules.gs']);

const TERMS = [
  { id: 'S1', type: '학기', start_date: '2027-03-02', end_date: '2027-07-16' },
  { id: 'V1', type: '방학', start_date: '2027-07-17', end_date: '2027-08-15' },
  { id: 'S2', type: '학기', start_date: '2027-08-16', end_date: '2027-12-24' },
];
const OUT = (id, term, at, extra) => Object.assign({ id, term_id: term, student_id: 's1', occurred_at: at, created_at: at, status: '유효', source: '직접' }, extra || {});
const NOTE = (id, vid, date) => ({ id, student_id: 's1', type: '2OUT 학부모 면담', linked_violation_id: vid, status: '유효', date, teacher_email: 'hr@example.com' });
const CH = (value, eff, extra) => Object.assign({ id: 'c-' + value + eff, student_id: 's1', item: '학사', value, effective_date: eff, status: '유효', requested_at: '2027-03-01T09:00:00' }, extra || {});
const ENTRY = [CH('입실', '2027-03-02')];
// 1학기 마지막 날 둘째 OUT → 2OUT
const S1_2OUT = [OUT('a1', 'S1', '2027-07-01T21:00:00'), OUT('a2', 'S1', '2027-07-16T22:30:00')];
const carry = (vbt, ymd, o) => plain(ctx.outCarryOver_((o && o.terms) || TERMS, vbt, (o && o.notes) || [], (o && o.changes) || ENTRY, 's1', ymd, o && o.opts));
const pick = (r) => [r.termId, r.carried, r.gate && r.gate.reason];

test('outTermsNow_: 기간 안이면 바로 앞 기간 하나, 두 칸 전은 아님, 첫 기간은 앞 없음, 끝날·다음 날', () => {
  const tn = (d, t) => { const r = ctx.outTermsNow_(t || TERMS, d); return [r.cur && r.cur.id, r.prev && r.prev.id]; };
  assert.deepStrictEqual(tn('2027-07-17'), ['V1', 'S1']);
  assert.deepStrictEqual(tn('2027-08-15'), ['V1', 'S1'], 'V1 끝날');
  assert.deepStrictEqual(tn('2027-08-16'), ['S2', 'V1'], '두 칸 전 S1은 아님');
  assert.deepStrictEqual(tn('2027-04-01'), ['S1', null]);
  assert.deepStrictEqual(tn('2027-02-01'), [null, null], '시작 전');
  assert.deepStrictEqual(tn('2028-01-05'), ['S2', null], '마지막 기간이 끝난 뒤 = 막 끝난 기간, 앞 없음');
  const GAP = [TERMS[0], { id: 'V1', type: '방학', start_date: '2027-07-24', end_date: '2027-08-15' }];
  assert.deepStrictEqual(tn('2027-07-20', GAP), ['S1', null], '빈 날 = 막 끝난 기간(getCurrentTerm_과 같음)');
  assert.deepStrictEqual(tn('2027-07-24', GAP), ['V1', 'S1']);
  assert.deepStrictEqual(tn('2027-07-17', [TERMS[1], TERMS[0], { id: 'X', start_date: '', end_date: '' }]), ['V1', 'S1'], '순서·날짜 없는 행 상관없음');
  const NEST = [{ id: 'A', start_date: '2027-03-01', end_date: '2027-12-31' }, { id: 'B', start_date: '2027-07-01', end_date: '2027-07-10' }];
  assert.deepStrictEqual(tn('2027-07-20', NEST), ['A', null], '늦게 시작한 B가 끝났으면 날짜가 들어 있는 A(getCurrentTerm_과 같음)');
});

test('outCarryOver_: 1학기 마지막 날 2OUT → 방학 첫날부터 끝날까지 지난 기간 관문(면담 기록 필요), 2학기 첫날 사라짐', () => {
  const vbt = { S1: S1_2OUT, V1: [], S2: [] };
  assert.deepStrictEqual(pick(carry(vbt, '2027-07-16')), ['S1', false, '면담 기록 필요'], '마지막 날은 이번 기간 관문 그대로');
  const r = carry(vbt, '2027-07-17');
  assert.deepStrictEqual(pick(r), ['S1', true, '면담 기록 필요']);
  assert.deepStrictEqual([r.curTermId, r.prevTermId, r.gate.triggerOutId, r.gates.cur.count, r.dismissUntil], ['V1', 'S1', 'a2', 0, '2027-08-16']);
  assert.deepStrictEqual(pick(carry(vbt, '2027-08-15')), ['S1', true, '면담 기록 필요'], '새 기간 끝날');
  assert.deepStrictEqual(pick(carry(vbt, '2027-08-16')), ['S2', false, '퇴실 대상 아님'], '그 다음 날(두 칸 전)');
});

test('outCarryOver_: 끝난 다음 날 입력한 마지막 밤 OUT(결정 61)도 지난 기간 퇴실 대상, 면담은 둘째 OUT 발생일부터', () => {
  const outs = [S1_2OUT[0], OUT('a2', 'S1', '2027-07-16T22:30:00', { created_at: '2027-07-17T08:10:00' })];
  const r = carry({ S1: outs, V1: [] }, '2027-07-17');
  assert.deepStrictEqual(pick(r), ['S1', true, '면담 기록 필요']);
  const ok = carry({ S1: outs, V1: [] }, '2027-07-20', { notes: [NOTE('n1', 'a2', '2027-07-19')] });
  assert.deepStrictEqual([pick(ok), ok.gate.ok, ok.gate.meetingNote.id], [['S1', true, ''], true, 'n1']);
});

test('outCarryOver_: 이어지지 않은 기간 — 빈 날에는 막 끝난 기간 관문 그대로(적용일 한도 내일), 새 기간이 시작하면 지난 기간으로', () => {
  const GAP = [TERMS[0], { id: 'V1', type: '방학', start_date: '2027-07-24', end_date: '2027-08-15' }];
  const vbt = { S1: S1_2OUT, V1: [] };
  const g = carry(vbt, '2027-07-20', { terms: GAP });
  assert.deepStrictEqual([pick(g), g.dismissUntil], [['S1', false, '면담 기록 필요'], '2027-07-21']);
  const n = carry(vbt, '2027-07-24', { terms: GAP });
  assert.deepStrictEqual([pick(n), n.dismissUntil], [['S1', true, '면담 기록 필요'], '2027-08-16']);
});

test('outCarryOver_: 두 칸 전 기간의 미확정 2OUT은 넘어오지 않는다', () => {
  assert.deepStrictEqual(pick(carry({ S1: S1_2OUT, V1: [], S2: [] }, '2027-09-01')), ['S2', false, '퇴실 대상 아님']);
});

test('outCarryOver_: 임시 퇴실 중(결정 77③)은 이어지고 관문이 "임시 퇴실 중", 다른 까닭으로 이미 퇴실·2OUT 퇴실이 잡힌 학생은 이어지지 않음', () => {
  const temp = ENTRY.concat([CH('퇴실', '2027-07-10', { id: 'tl', reason: '임시 퇴실', memo: '[임시] return:2027-08-20' })]);
  const t = carry({ S1: S1_2OUT, V1: [] }, '2027-07-20', { changes: temp });
  assert.deepStrictEqual([pick(t), t.gate.tempLeave], [['S1', true, '임시 퇴실 중'], { id: 'tl', leaveDate: '2027-07-10', returnDate: '2027-08-20' }]);
  const left = carry({ S1: S1_2OUT, V1: [] }, '2027-07-20', { changes: ENTRY.concat([CH('퇴실', '2027-07-18', { reason: '전학' })]) });
  assert.deepStrictEqual([left.carried, left.termId, left.gates.prev.alreadyLeft], [false, 'V1', true]);
  const planned = carry({ S1: S1_2OUT, V1: [] }, '2027-07-20', { changes: ENTRY.concat([CH('퇴실', '2027-07-21', { reason: '2OUT 퇴실', memo: '[2OUT] out:a2 note:n1' })]) });
  assert.deepStrictEqual([planned.carried, planned.termId, planned.gate.reason], [false, 'V1', '이미 퇴실']);
});

test('outCarryOver_: 지난 OUT 하나가 취소되어 1OUT이면 이어지지 않음, 즉시 퇴실 항목 한 건(결정 69)은 이어짐', () => {
  const cancelled = [S1_2OUT[0], Object.assign({}, S1_2OUT[1], { status: '취소' })];
  assert.deepStrictEqual(pick(carry({ S1: cancelled, V1: [] }, '2027-07-20')), ['V1', false, '퇴실 대상 아님']);
  const inst = [OUT('i1', 'S1', '2027-07-16T21:00:00', { rule_id: 'R-X' })];
  assert.deepStrictEqual(pick(carry({ S1: inst, V1: [] }, '2027-07-20', { opts: { instantRuleIds: ['R-X'] } })), ['S1', true, '면담 기록 필요']);
  assert.deepStrictEqual(pick(carry({ S1: inst, V1: [] }, '2027-07-20')), ['V1', false, '퇴실 대상 아님'], 'opts가 없으면 1');
});

test('outCarryOver_: 두 기간이 겹침 — OUT 수는 더하지 않고 지난 기간 관문이 먼저, 면담 한 건은 제 기간 관문만 푼다', () => {
  // 새 기간 1OUT: 지난 기간 관문, 새 기간 count 1(1 + 2 = 3으로 더하지 않음)
  const one = carry({ S1: S1_2OUT, V1: [OUT('b1', 'V1', '2027-07-20T21:00:00')] }, '2027-07-21');
  assert.deepStrictEqual([pick(one), one.gate.count, one.gates.cur.count, one.gates.cur.level], [['S1', true, '면담 기록 필요'], 2, 1, 1]);
  // 새 기간도 2OUT: 지난 기간 관문이 먼저
  const V2 = [OUT('b1', 'V1', '2027-07-20T21:00:00'), OUT('b2', 'V1', '2027-07-22T21:00:00')];
  const both = carry({ S1: S1_2OUT, V1: V2 }, '2027-07-23');
  assert.deepStrictEqual([pick(both), both.gates.cur.reason], [['S1', true, '면담 기록 필요'], '면담 기록 필요']);
  // 지난 기간 OUT에 연결한 면담 → 지난 관문만 풀림
  const m1 = carry({ S1: S1_2OUT, V1: V2 }, '2027-07-23', { notes: [NOTE('n1', 'a2', '2027-07-23')] });
  assert.deepStrictEqual([pick(m1), m1.gates.cur.reason, m1.gates.cur.meetingNote], [['S1', true, ''], '면담 기록 필요', null]);
  // 새 기간 OUT에 연결한 면담 → 지난 관문은 그대로 '면담 기록 필요'(지난 관문이 먼저라 그대로 막힘)
  const m2 = carry({ S1: S1_2OUT, V1: V2 }, '2027-07-23', { notes: [NOTE('n2', 'b2', '2027-07-23')] });
  assert.deepStrictEqual([pick(m2), m2.gates.cur.reason], [['S1', true, '면담 기록 필요'], '']);
  // 지난 기간 관문으로 퇴실이 잡히면 두 관문 모두 '이미 퇴실', carried 끝
  const done = carry({ S1: S1_2OUT, V1: V2 }, '2027-07-23', { notes: [NOTE('n1', 'a2', '2027-07-23')],
    changes: ENTRY.concat([CH('퇴실', '2027-07-24', { reason: '2OUT 퇴실', memo: '[2OUT] out:a2 note:n1' })]) });
  assert.deepStrictEqual([pick(done), done.gates.prev.reason], [['V1', false, '이미 퇴실'], '이미 퇴실']);
});

test('outCarryOver_: 기간이 없거나 OUT 행이 빠져도 견딤', () => {
  const none = carry({}, '2027-02-01');
  assert.deepStrictEqual([none.termId, none.carried, none.gate, none.dismissUntil], ['', false, null, '']);
  assert.deepStrictEqual(pick(carry({}, '2027-07-20')), ['V1', false, '퇴실 대상 아님']);
});

test('outMeetingTeacher_: 지금 기간 명단의 담당 → 없으면(방학에 남지 않음) 지난 기간 담당, 지난 기간을 안 주면 찾지 않음', () => {
  const EN = (term, email, extra) => Object.assign({ term_id: term, student_id: 's1', teacher_email: email }, extra || {});
  const t = (en, cur, prev) => plain(ctx.outMeetingTeacher_(en, 's1', cur, prev));
  assert.deepStrictEqual(t([EN('S1', 'Old@Example.com '), EN('V1', 'new@example.com')], 'V1', 'S1'), { email: 'new@example.com', termId: 'V1' });
  assert.deepStrictEqual(t([EN('S1', 'Old@Example.com ')], 'V1', 'S1'), { email: 'old@example.com', termId: 'S1' });
  assert.deepStrictEqual(t([EN('S1', 'old@example.com'), EN('V1', '')], 'V1', 'S1'), { email: 'old@example.com', termId: 'S1' }, '새 명단에 있지만 담당 빈칸');
  assert.deepStrictEqual(t([EN('S1', 'old@example.com')], 'V1', ''), { email: '', termId: '' }, 'carried 아님');
  assert.deepStrictEqual(t([EN('V1', 'x@example.com', { student_id: 's2' }), EN('V1', 'y@example.com', { status: '취소' })], 'V1', 'S1'), { email: '', termId: '' });
});
