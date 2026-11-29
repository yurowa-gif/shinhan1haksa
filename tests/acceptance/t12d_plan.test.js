/**
 * T12 이수 계획 줄(C51 #341, src/features/CoursePlan.gs). 가짜 데이터만. 도구는 tests/helpers/stage6-world.js(T12와 같은 보는 사람 12명).
 *  1) 표: getCoursePlanStudent의 과목 줄 칸 = S6_TABLE.plan 허용 ∩ 내보내는 칸. 학부모는 학생이 켠 과목 줄만, 칸은 S6_PARENT_SHOW.plan.
 *     학부모 응답에는 권장 과목·피드백·고르기 옵션·단추가 없다. 못 보는 사람은 첫 줄 거부(denied:plan.view).
 *  2) 누출: 끈 과목 이름·피드백 글·확정한 교사 이메일이 학부모 응답 어디에도 없다.
 *  3) 결정 106: 새로 고른 줄은 늘 꺼짐(켜 둔 줄이 있어도 이어받지 않음), 그대로 둔 줄은 켠 상태 유지.
 *  4) 확정은 지금 담당만(owner가 담당이면 owner도). 담임·관리자·담당 아닌 owner는 보기만(canConfirm false, confirmCoursePlan 거부).
 *  5) 전 담당(결정 97·104): 자기 기간 줄만 보고 확정·피드백은 거부.
 */
const assert = require('assert');
const { test } = require('../helpers/harness');
const { textOf } = require('../helpers/leak-scan');
const { OWNER, A_EMAIL, PA, T, HR, AD, VIEWERS, world, allowed, colsOf, expectCols } = require('../helpers/stage6-world');

const C = { pub: 'ZZ12공개과목', priv: 'ZZ12비공개과목', sem2: 'ZZ12둘째학기과목', fresh: 'ZZ12새과목', feedback: 'ZZ12이수피드백' };
const PREV = 'test.prev@example.com';
const PLAN_COLS = ['id', 'term_id', 'student_id', 'entry_year', 'grade', 'semester', 'choice_group', 'course', 'state', 'confirmed_by', 'confirmed_at', 'show_to_parent', 'status', 'cancel_reason'];
const PLAN_MAP = Object.assign(Object.fromEntries(PLAN_COLS.map((c) => [c, c])), { dropped: 'course', pickN: 'choice_group' });
const PFB_MAP = (role) => ({ id: 'id', content: 'content', teacherName: role === 'student' ? 'teacher_name' : 'teacher_email', at: 'created_at', mine: 'teacher_email' });
const sel = (s, grp, c) => ({ grade: '1', semester: s, choice_group: grp, course: c });

/** world() + 이 학생의 학년 교육과정을 올리고(관리자), 가짜 이수 계획 줄은 치운 뒤 학생이 화면과 같은 함수로 고르고 켠다 */
function planWorld() {
  const w = world(), sid = w.A.id, e = String(2027 - Number(w.A.grade) + 1);
  const text = ['entry_year,grade,semester,choice_group,pick_n,course', `${e},1,1,,,공통국어1`, `${e},1,1,선택군 A,2,${C.pub}`, `${e},1,1,선택군 A,2,${C.priv}`,
    `${e},1,1,선택군 A,2,가짜 셋째 과목`, `${e},1,2,B,1,${C.sem2}`, `${e},1,2,B,1,${C.fresh}`].join('\n');
  const p = w.call(AD, 'previewCurriculum', 'curriculum', text);
  w.ok(w.call(AD, 'saveCurriculum', 'curriculum', text, { kind: 'curriculum', counts: p.counts }), '교육과정');
  w.env.rows('course_plans').filter((r) => r.student_id === sid && r.status !== '취소')
    .forEach((r) => w.env.asOwner((c) => c.updateRecord_('course_plans', r.id, { status: '취소', cancel_reason: '시험' }, OWNER)));
  w.ok(w.call(A_EMAIL, 'saveCoursePlan', [sel('1', '선택군 A', C.pub), sel('1', '선택군 A', C.priv), sel('2', 'B', C.sem2)]), '고르기');
  const row = (course) => w.env.rows('course_plans').find((r) => r.student_id === sid && r.course === course && r.status !== '취소');
  w.ok(w.call(A_EMAIL, 'setCoursePlanPublish', row(C.pub).id, true), '켜기');
  w.ok(w.call(T, 'addPlanFeedback', sid, C.feedback), '피드백');
  return Object.assign(w, { row });
}
const rowsOf = (res) => [].concat(...(res.semesters || []).map((s) => s.rows));

test('T12 이수 계획 표: 보는 사람 12명 × getCoursePlanStudent — 과목 줄 칸 = 표(plan) 허용 ∩ 내보내는 칸, 학부모는 켠 줄만·권장 과목·피드백·옵션 없음, 못 보는 사람은 denied', () => {
  const w = planWorld(), sid = w.A.id, bad = [];
  const same = (who, what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(who + ' ' + what + ': 응답 ' + JSON.stringify(got) + ' / 표 ' + JSON.stringify(want)); };
  for (const v of VIEWERS) {
    if (!v.role) { try { w.env.expectDenied(v.email, 'plan.view', 'getCoursePlanStudent', sid); } catch (e) { bad.push(v.k + ' 거부 기대: ' + e.message.slice(0, 140)); } continue; }
    const res = w.call(v.email, 'getCoursePlanStudent', sid), rows = rowsOf(res);
    if (v.role === 'parent') {
      same(v.k, '보이는 과목', rows.map((r) => r.course).sort(), [C.pub]);
      for (const r of rows) same(v.k, '과목 줄', colsOf(r, PLAN_MAP), ['choice_group', 'course', 'grade', 'semester', 'state']);   // S6_PARENT_SHOW.plan(표와 따로 박아 둠)
      same(v.k, '응답 머리 칸', ['recs', 'feedback', 'options', 'canWrite', 'canConfirm', 'ready'].filter((k) => k in res), []);
      continue;
    }
    same(v.k, '보이는 과목', rows.map((r) => r.course).sort(), [C.priv, C.pub, C.sem2].sort());
    for (const r of rows) same(v.k, '과목 줄 ' + r.course, colsOf(r, PLAN_MAP), expectCols(allowed(w, 'plan', v.role), PLAN_MAP));
    const fb = (res.feedback || []).find((f) => f.content === C.feedback);
    if (!fb) bad.push(v.k + ' 피드백이 응답에 없음');
    else same(v.k, '피드백', colsOf(fb, PFB_MAP(v.role)), expectCols(allowed(w, 'feedback', v.role), PFB_MAP(v.role)));
    if (!('recs' in res)) bad.push(v.k + ' 권장 과목 칸 없음');
  }
  assert.deepStrictEqual(bad, []);
});

test('T12 이수 계획 누출·결정 106: 학부모 응답에 끈 과목·피드백·교사 이메일이 없고, 새로 고른 줄은 늘 꺼짐(켜 둔 줄은 그대로)', () => {
  const w = planWorld(), sid = w.A.id;
  const all = w.env.rows('course_plans').filter((r) => r.student_id === sid && r.status !== '취소');
  assert.deepStrictEqual(all.map((r) => [r.course, r.show_to_parent]).sort(), [[C.priv, 'FALSE'], [C.pub, 'TRUE'], [C.sem2, 'FALSE']].sort(), '처음 고른 줄은 모두 꺼짐, 켠 줄만 TRUE');
  w.ok(w.call(T, 'confirmCoursePlan', sid, []), '확정');   // confirmed_by(교사 이메일)가 생긴다
  const t = textOf(w.call(PA, 'getCoursePlanStudent', sid)) + textOf(w.call(PA, 'getCareerStudent', sid)) + textOf(w.call(PA, 'getPortalStudent', sid));
  assert.deepStrictEqual([C.priv, C.sem2, C.feedback, T, '가짜 셋째 과목', '공통국어1'].filter((m) => t.includes(m)), [], '학부모 응답에 없어야 할 것');
  assert.ok(t.includes(C.pub), '켠 과목은 보인다(감시가 헛돌지 않게)');
  // 결정 106: 2학기 과목을 바꾸면 새 줄은 꺼짐, 켜 둔 1학기 줄은 그대로
  w.ok(w.call(A_EMAIL, 'saveCoursePlan', [sel('1', '선택군 A', C.pub), sel('1', '선택군 A', C.priv), sel('2', 'B', C.fresh)]), '바꾸기');
  assert.deepStrictEqual([w.row(C.fresh).show_to_parent, w.row(C.pub).show_to_parent], ['FALSE', 'TRUE']);
  assert.ok(!textOf(w.call(PA, 'getCoursePlanStudent', sid)).includes(C.fresh), '새 줄은 학부모에게 안 보인다');
  // 끄면 바로 사라짐(결정 92)
  const off = w.ok(w.call(A_EMAIL, 'setCoursePlanPublish', w.row(C.pub).id, false), '끄기');
  assert.ok(/되돌릴 수 없/.test(off.notice));
  assert.deepStrictEqual(rowsOf(w.call(PA, 'getCoursePlanStudent', sid)), []);
});

test('T12 이수 계획 확정: 지금 담당만(owner가 담당이면 owner도) — 담임·관리자·담당 아닌 owner는 보기만(canConfirm false, confirmCoursePlan 거부)', () => {
  const w = planWorld(), sid = w.A.id;
  for (const who of [HR, AD, OWNER]) assert.strictEqual(w.call(who, 'getCoursePlanStudent', sid).canConfirm, false, who + ' 확정 단추');
  w.env.expectDenied(HR, 'plan.confirm', 'confirmCoursePlan', sid, []);
  w.env.expectDenied(AD, 'plan.confirm', 'confirmCoursePlan', sid, []);
  w.env.expectDenied(OWNER, 'plan.confirm', 'confirmCoursePlan', sid, []);
  assert.strictEqual(w.call(T, 'getCoursePlanStudent', sid).canConfirm, true);
  // owner가 지금 담당이 되면 owner가 확정한다
  const enr = w.env.rows('enrollments').find((e) => e.term_id === w.term.id && e.student_id === sid);
  w.env.asOwner((c) => c.updateRecord_('enrollments', enr.id, { teacher_email: OWNER }, OWNER));
  assert.strictEqual(w.call(OWNER, 'getCoursePlanStudent', sid).canConfirm, true, 'owner가 담당이면 확정 단추');
  const r = w.ok(w.call(OWNER, 'confirmCoursePlan', sid, []), 'owner 확정');
  assert.strictEqual(r.count, 3);
  assert.ok(w.env.rows('course_plans').filter((p) => p.student_id === sid && p.status !== '취소').every((p) => p.state === '확정' && p.confirmed_by === OWNER));
  w.env.expectDenied(T, 'plan.confirm', 'confirmCoursePlan', sid, []);
});

test('T12 이수 계획 전 담당(결정 97·104): 자기 기간 줄만 보고 확정·피드백은 거부, 지금 담당은 지난 기간 줄도 본다', () => {
  const w = planWorld(), sid = w.A.id;
  const old = w.env.rows('terms').find((t) => t.id !== w.term.id && t.end_date < w.term.start_date);
  const oldEnr = w.env.rows('enrollments').find((e) => e.term_id === old.id && e.student_id === sid);
  w.env.asOwner((c) => {
    c.addUser(PREV, '시험 전 담당', 'hall_teacher');
    c.updateRecord_('enrollments', oldEnr.id, { teacher_email: PREV }, OWNER);
    c.updateRecord_('course_plans', w.row(C.sem2).id, { term_id: old.id }, OWNER);
  });
  const p = w.call(PREV, 'getCoursePlanStudent', sid);
  assert.deepStrictEqual(rowsOf(p).map((r) => r.course), [C.sem2], '자기 기간 줄만');
  assert.deepStrictEqual(colsOf(rowsOf(p)[0], PLAN_MAP), expectCols(allowed(w, 'plan', 'assigned'), PLAN_MAP));
  assert.strictEqual(p.canConfirm, false);
  assert.ok(!textOf(p).includes(C.pub) && !textOf(p).includes(C.priv), '이번 기간 줄 없음');
  w.env.expectDenied(PREV, 'plan.confirm', 'confirmCoursePlan', sid, []);
  w.env.expectDenied(PREV, 'feedback.write', 'addPlanFeedback', sid, '가짜');
  assert.deepStrictEqual(rowsOf(w.call(T, 'getCoursePlanStudent', sid)).map((r) => r.course).sort(), [C.priv, C.pub, C.sem2].sort(), '지금 담당은 지난 기간 줄도');
});
