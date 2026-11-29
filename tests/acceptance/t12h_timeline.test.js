/**
 * T12 학생 타임라인 줄(C53 #362, 전 담당 열람 #367 — src/features/Timeline.gs getStudentTimeline·getTimelineRoster). 가짜 데이터만. 도구는 tests/helpers/stage6-world.js.
 *  1) 열 수 있는 사람: 지금 담당·전 담당·담임(자기 반)·관리자·owner. 학생·학부모·출결 담당·근무표 담당·담당 아닌 교사·남의 반 담임은 첫 줄 거부(denied:timeline.view / timeline.list).
 *  2) 전 담당: 응답 전체에 이번 기간 정보(묶음·줄·기록 id·표시 글·OUT 수·프로필 버전 요약)가 없다. viewer.kind 'former', summary 없음, 자기 기간 묶음만.
 *     getCareerStudent·getCoursePlanStudent의 viewer는 {role, former, formerTerms}뿐.
 *  3) 담임: 이번 기간 묶음만. 상담 내용·신청 메모·원본 파일 id는 누구의 응답에도 없다.
 *  4) 시작하지 않은 기간은 묶음으로 나오지 않는다.
 *  5) getTimelineRoster: former·담임 줄에는 최근 기록 날짜(last)가 없고 관리자 줄에만 있다.
 *  6) 타임라인 파일에는 쓰는 공개 함수가 없다(공개 함수 = getStudentTimeline·getTimelineRoster, 둘 다 보기 키).
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { test } = require('../helpers/harness');
const { OWNER, A_EMAIL, PA, T, HR, HR2, AD, ATT, DUTY, T_OTHER, B_EMAIL, PB, M, NOW, world } = require('../helpers/stage6-world');

const PREV = 'test.prev@example.com';
const OLD = { note: 'ZZ12T옛상담내용', agreement: 'ZZ12T옛합의', request: 'ZZ12T옛신청메모' };

/** world() + 지난 기간(2026 2학기) A의 담당을 PREV로 바꾸고 그 기간 기록(프로필 1번째·상담·신청)을 심는다 */
function tlWorld() {
  const w = world(), sid = w.A.id, env = w.env;
  const old = env.rows('terms').find((t) => t.id !== w.term.id && t.end_date < w.term.start_date);
  const oe = env.rows('enrollments').find((e) => e.term_id === old.id && e.student_id === sid);
  const oldProfile = env.rows('career_profiles').filter((r) => r.student_id === sid && r.status === '유효').sort((a, b) => Number(a.version) - Number(b.version))[0];
  env.setNow('2027-02-05T10:00:00');   // 지난 기간 기록은 그 기간 시각에 심는다(created_at = 신청한 날)
  env.asOwner((c) => {
    c.addUser(PREV, '시험 전 담당', 'hall_teacher');
    c.updateRecord_('enrollments', oe.id, { teacher_email: PREV }, OWNER);
    c.updateRecord_('career_profiles', oldProfile.id, { term_id: old.id, submitted_at: '2027-01-20T10:00:00' }, OWNER);   // 그 기간에 낸 것처럼
    c.appendRecord_('counsel_notes', { student_id: sid, date: '2027-02-10', teacher_email: PREV, type: '생활', target: '학생', linked_violation_id: '', content: OLD.note, agreement: OLD.agreement,
      agreement_to_parent: 'FALSE', profile_version: '', request_id: '', show_to_parent: 'TRUE', status: '유효', cancel_reason: '' }, OWNER, 'counsel');
    c.appendRecord_('counsel_requests', { term_id: old.id, student_id: sid, requester_email: A_EMAIL, wish_dates: '2027-02-10', topic: '생활', memo: OLD.request, status: '완료',
      decided_date: '2027-02-10', linked_note_id: '', cancel_reason: '' }, OWNER, 'counsel');
  });
  env.setNow(NOW);
  // 이번 기간 기록의 id(전 담당 응답에 나오면 안 되는 것)
  const nowIds = [w.profile.id, w.feedback.id, w.request.id, w.note.id].concat(env.rows('inquiry_records').filter((r) => r.student_id === sid && r.term_id === w.term.id).map((r) => r.id))
    .concat(env.rows('course_plans').filter((r) => r.student_id === sid && r.term_id === w.term.id).map((r) => r.id));
  return Object.assign(w, { old, oldProfile, nowIds });
}
const tl = (w, who) => w.call(who, 'getStudentTimeline', w.A.id);
const fileIds = (w) => w.env.rows('inquiry_records').filter((r) => r.student_id === w.A.id && r.file_id).map((r) => r.file_id);

test('T12 타임라인 열기: 지금 담당·전 담당·담임·관리자·owner만 — 학생·학부모·출결·근무표·담당 아닌 교사·남의 반 담임은 denied(timeline.view·timeline.list)', () => {
  const w = tlWorld(), sid = w.A.id;
  for (const who of [T, PREV, HR, AD, OWNER]) w.env.expectAllowed(who, 'getStudentTimeline', sid);
  for (const who of [A_EMAIL, B_EMAIL, PA, PB, ATT, DUTY, T_OTHER, HR2]) w.env.expectDenied(who, 'timeline.view', 'getStudentTimeline', sid);
  for (const who of [A_EMAIL, PA, ATT, DUTY]) w.env.expectDenied(who, 'timeline.list', 'getTimelineRoster');
  for (const who of [T, PREV, HR, AD]) w.env.expectAllowed(who, 'getTimelineRoster');
});

test('T12 타임라인 전 담당: 자기 기간 묶음만, 응답 전체에 이번 기간 정보(묶음·줄·기록 id·표시 글·요약)가 없다 — 진로·이수 계획 viewer는 former·formerTerms만', () => {
  const w = tlWorld(), sid = w.A.id;
  const r = tl(w, PREV), json = JSON.stringify(r);
  assert.strictEqual(r.viewer.kind, 'former');
  assert.deepStrictEqual(r.viewer.formerTerms, [w.old.name]);
  assert.strictEqual(r.summary, null, '전 담당에게는 OUT 수·프로필 버전 요약이 없다');
  assert.deepStrictEqual(r.groups.map((g) => g.termId), [w.old.id], '자기 기간 묶음만');
  assert.ok(r.groups[0].items.length >= 2, '자기 기간 줄은 보인다(프로필·상담) ' + r.groups[0].items.length);
  const leaked = w.nowIds.filter((id) => json.includes(id)).concat(Object.values(M).filter((m) => json.includes(m)), [w.term.id].filter((id) => json.includes(id)));
  assert.deepStrictEqual(leaked, [], '이번 기간 정보');
  assert.ok(!/"at":"2027-0[3-7]/.test(json), '이번 기간 날짜의 줄 없음');
  for (const fn of ['getCareerStudent', 'getCoursePlanStudent']) {
    const v = w.call(PREV, fn, sid).viewer;
    assert.deepStrictEqual(Object.keys(v).sort(), ['former', 'formerTerms', 'role'], fn + ' viewer 칸 ' + JSON.stringify(v));
    assert.deepStrictEqual([v.former, v.formerTerms], [true, [w.old.name]]);
  }
  // 지금 담당은 두 묶음 모두, 요약 있음
  const t = tl(w, T);
  assert.deepStrictEqual(t.groups.map((g) => g.termId).sort(), [w.old.id, w.term.id].sort());
  assert.ok(t.summary && t.summary.profileVersion >= 1);
});

test('T12 타임라인 담임·누구나: 담임은 이번 기간만 — 상담 내용·신청 메모·원본 파일 id는 누구의 응답에도 없다(지난 기간 것 포함)', () => {
  const w = tlWorld();
  const h = tl(w, HR);
  assert.deepStrictEqual(h.groups.map((g) => g.termId), [w.term.id], '담임은 이번 기간만');
  assert.ok(!JSON.stringify(h).includes(w.old.id) && !JSON.stringify(h).includes(OLD.agreement), '담임: 지난 기간 줄 없음');
  const never = [M['note.content'], M['request.memo'], OLD.note, OLD.request].concat(fileIds(w));
  for (const who of [T, PREV, HR, AD, OWNER]) {
    const json = JSON.stringify(tl(w, who));
    assert.deepStrictEqual(never.filter((m) => json.includes(m)), [], who + ' 응답에 상담 내용·신청 메모·원본 id');
  }
  assert.ok(JSON.stringify(tl(w, T)).includes(M['note.agreement']), '합의 사항은 교사 줄에 보인다(감시가 헛돌지 않게)');
});

test('T12 타임라인: 시작하지 않은 기간은 묶음으로 나오지 않는다(등록이 있어도)', () => {
  const w = tlWorld(), sid = w.A.id;
  w.env.asOwner((c) => {
    const t = c.appendRecord_('terms', { name: '2027 여름방학(시험)', kind: '여름방학', start_date: '2027-07-18', end_date: '2027-08-15', status: '예정' }, OWNER);
    c.appendRecord_('enrollments', { term_id: t.id, student_id: sid, teacher_email: T }, OWNER);
  });
  const future = w.env.rows('terms').find((t) => t.name === '2027 여름방학(시험)');
  for (const who of [T, AD]) assert.ok(!tl(w, who).groups.some((g) => g.termId === future.id), who + ': 시작 전 기간 묶음 없음');
});

test('T12 타임라인 학생 고르기: 전에 담당한 학생·담임 줄에는 최근 기록 날짜(last)가 없고 관리자 줄에만 있다', () => {
  const w = tlWorld(), sid = w.A.id;
  const prev = w.call(PREV, 'getTimelineRoster'), mine = prev.former.find((s) => s.id === sid);
  assert.ok(mine && !('last' in mine) && prev.now.length === 0, '전 담당 former 줄 ' + JSON.stringify(mine));
  const hr = w.call(HR, 'getTimelineRoster').all.find((s) => s.id === sid);
  assert.ok(hr && !('last' in hr), '담임 줄 ' + JSON.stringify(hr));
  const ad = w.call(AD, 'getTimelineRoster').all.find((s) => s.id === sid);
  assert.ok(ad && /^\d{4}-\d{2}-\d{2}$/.test(ad.last), '관리자 줄 ' + JSON.stringify(ad));
});

test('T12 타임라인에는 쓰는 함수가 없다: Timeline.gs의 공개 함수는 getStudentTimeline·getTimelineRoster뿐이고 둘 다 보기 키(timeline.view·timeline.list)를 첫 줄에서 부른다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../src/features/Timeline.gs'), 'utf8');
  const pub = [...src.matchAll(/^function ([A-Za-z0-9]+)\(/gm)].map((m) => m[1]).filter((n) => !n.endsWith('_'));
  assert.deepStrictEqual(pub.sort(), ['getStudentTimeline', 'getTimelineRoster']);
  const keys = pub.map((n) => (src.split('function ' + n + '(')[1].match(/requirePermission_\('([^']+)'/) || [])[1]);
  assert.deepStrictEqual(keys.sort(), ['timeline.list', 'timeline.view']);
  assert.ok(!/appendRecord_|updateRecord_|bulkAppend_|bulkUpdateRecords_|withLock_/.test(src), '타임라인 파일에 쓰기·락이 없다');
});
