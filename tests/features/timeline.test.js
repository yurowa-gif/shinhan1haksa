/** C53 F17 학생 타임라인(교사용): R4 gas-fakes. 가짜 데이터만. 보는 사람별 기간(지금 담당·전 담당·담임·관리자·owner), 누출 없음(상담 내용·신청 메모·원본 파일 id), 학생 고르기. */
const assert = require('assert');
const { test, plain } = require('../helpers/harness');
const { createGasEnv } = require('../helpers/gas-fakes');
const { textOf } = require('../helpers/leak-scan');

const ADMIN = 'test.admin@example.com', HOMEROOM = 'test.homeroom@example.com', STUDENT = 'test.student@example.com', PARENT = 'test.parent@example.com',
  ATT = 'test.attendance@example.com', DUTY = 'test.duty@example.com', T2 = 'fake.t2@example.com', T3 = 'fake.t3@example.com';
const TODAY = '2027-03-10', OLD = '2026-12-01', NEW = '2027-03-09';
const MARK = { oldNote: 'ZZ-지난상담-내용', newNote: 'ZZ-이번상담-내용', oldMemo: 'ZZ-지난신청-메모', newMemo: 'ZZ-이번신청-메모' };

function makeEnv() {
  const env = createGasEnv({ now: TODAY + 'T20:00:00' });
  env.seedFake({ stage1: true });
  env.asOwner((c) => { c.addUser(T2, '가짜교사2', 'hall_teacher'); c.addUser(T3, '가짜교사3', 'hall_teacher'); });
  const terms = env.rows('terms');
  const cur = terms.find((t) => t.name === '2027 1학기'), past = terms.find((t) => t.start_date === '2026-08-17');
  const students = env.rows('students');
  const me = students.find((s) => s.email === STUDENT);
  const enr = (sid) => env.rows('enrollments').find((e) => e.term_id === cur.id && e.student_id === sid);
  const teacher = enr(me.id).teacher_email;
  env.asOwner((c) => {
    c.appendRecord_('enrollments', { term_id: past.id, student_id: me.id, teacher_email: T2 }, ADMIN);   // 지난 기간 담당 = T2
    const note = (date, who, mark) => ({ student_id: me.id, date: date, teacher_email: who, type: '생활', target: '학생', linked_violation_id: '', content: mark, agreement: '합의-' + date, agreement_to_parent: 'FALSE', profile_version: '', request_id: '', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' });
    c.appendRecord_('counsel_notes', note(OLD, T2, MARK.oldNote), ADMIN, 'counsel');
    c.appendRecord_('counsel_notes', note(NEW, teacher, MARK.newNote), ADMIN, 'counsel');
    const req = (termId, memo, status) => ({ term_id: termId, student_id: me.id, requester_email: STUDENT, wish_dates: '2027-03-12', topic: '진로', memo: memo, status: status, decided_date: '', linked_note_id: '', cancel_reason: '' });
    c.appendRecord_('counsel_requests', req(past.id, MARK.oldMemo, '완료'), ADMIN, 'counsel');
    c.appendRecord_('counsel_requests', req(cur.id, MARK.newMemo, '신청'), ADMIN, 'counsel');
    const prof = (termId, v, at) => ({ term_id: termId, student_id: me.id, version: v, hopes: '[]', targets: '[]', interests: '', strengths: '', concerns: '', parent_fields: '', submitted_at: at, status: '유효', cancel_reason: '' });
    c.appendRecord_('career_profiles', prof(past.id, 1, '2026-09-05T10:00:00'), ADMIN);
    c.appendRecord_('career_profiles', prof(cur.id, 2, '2027-03-04T10:00:00'), ADMIN);
  });
  const stranger = students.find((s) => s.id !== me.id && enr(s.id) && ![teacher, T2, T3].includes(enr(s.id).teacher_email));
  return { env, cur, past, me, teacher, stranger, enr };
}
const call = (x, who, fn, ...a) => plain(x.env.call(who, fn, ...a));
const names = (r) => r.groups.map((g) => g.termName);

test('권한표: 타임라인 보기는 지금 담당·전 담당·담임·관리자, 학생·학부모·출결 담당·근무표 담당·남의 담당 교사는 denied · 학생 고르기는 교사·담임·관리자만', () => {
  const x = makeEnv();
  for (const who of [x.teacher, T2, ADMIN, HOMEROOM]) x.env.expectAllowed(who, 'getStudentTimeline', x.me.id);
  for (const who of [STUDENT, PARENT, ATT, DUTY]) x.env.expectDenied(who, 'timeline.view', 'getStudentTimeline', x.me.id);
  x.env.expectDenied(T3, 'timeline.view', 'getStudentTimeline', x.me.id);   // 한 번도 담당이 아닌 교사
  for (const who of [x.teacher, T2, ADMIN, HOMEROOM]) x.env.expectAllowed(who, 'getTimelineRoster');
  for (const who of [STUDENT, PARENT, ATT, DUTY]) x.env.expectDenied(who, 'timeline.list', 'getTimelineRoster');
});

test('지금 담당: 이번 기간 + 지난 기간 모두(최근 기간이 위, 줄은 최근이 위) — 상담은 교사·유형·합의만, 내용·신청 메모는 줄에 없다', () => {
  const x = makeEnv();
  const r = call(x, x.teacher, 'getStudentTimeline', x.me.id);
  assert.deepStrictEqual([r.ok, r.viewer.kind, r.active], [true, 'assigned', true]);
  assert.deepStrictEqual(names(r), ['2027 1학기', '2026 2학기(테스트)']);
  assert.deepStrictEqual(r.groups.map((g) => [g.now, g.role]), [[true, 'assigned'], [false, 'assigned']]);
  const kinds = (g) => g.items.map((i) => i.kind);
  assert.ok(kinds(r.groups[0]).includes('note') && kinds(r.groups[0]).includes('request') && kinds(r.groups[0]).includes('profile'), kinds(r.groups[0]).join());
  assert.ok(kinds(r.groups[1]).includes('note') && kinds(r.groups[1]).includes('profile'));
  const ats = r.groups[0].items.map((i) => i.at);
  assert.deepStrictEqual(ats, ats.slice().sort().reverse(), '최근 줄이 위');
  const noteLine = r.groups[0].items.find((i) => i.kind === 'note');
  assert.ok(/상담/.test(noteLine.title) && noteLine.detail === '합의: 합의-' + NEW, JSON.stringify(noteLine));
  const t = textOf(r);
  for (const m of Object.values(MARK)) assert.ok(!t.includes(m), '응답에 ' + m + ' 없음');
  assert.ok(!/file_id|"memo"|"content"/.test(JSON.stringify(r)), '내용·메모 칸 없음');
  assert.deepStrictEqual([r.viewer.nowTermName, typeof r.viewer.nowTeacher], ['2027 1학기', 'string']);
  assert.deepStrictEqual(r.chips.map((c) => c.key), ['all', 'career', 'inquiry', 'counsel', 'out', 'attendance']);
});

test('전 담당(T2): 자기가 담당했던 기간만, 읽기 전용(viewer.kind former) — 이번 기간 줄·글은 없다', () => {
  const x = makeEnv();
  const r = call(x, T2, 'getStudentTimeline', x.me.id);
  assert.deepStrictEqual([r.viewer.kind, names(r)], ['former', ['2026 2학기(테스트)']]);
  assert.deepStrictEqual(r.viewer.formerTerms, ['2026 2학기(테스트)']);
  assert.ok(r.groups.every((g) => !g.now && g.role === 'assigned'));
  const t = textOf(r);
  assert.ok(!t.includes(NEW) && !t.includes('합의-' + NEW), '이번 기간 상담 줄 없음');
  assert.ok(r.groups[0].items.some((i) => i.kind === 'note' && i.detail === '합의: 합의-' + OLD));
});

test('담임: 이번 기간만(viewer.kind homeroom), 상담 신청 줄에 학생 메모가 없다 · 관리자: 전부(admin) · owner(관리자+학사 교사)가 담당이면 담당', () => {
  const x = makeEnv();
  const h = call(x, HOMEROOM, 'getStudentTimeline', x.me.id);
  assert.deepStrictEqual([h.viewer.kind, names(h)], ['homeroom', ['2027 1학기']]);
  assert.ok(h.groups[0].items.some((i) => i.kind === 'request'));
  for (const m of Object.values(MARK)) assert.ok(!textOf(h).includes(m), '담임 응답에 ' + m + ' 없음');
  const a = call(x, ADMIN, 'getStudentTimeline', x.me.id);
  assert.deepStrictEqual([a.viewer.kind, names(a), a.groups.map((g) => g.role)], ['admin', ['2027 1학기', '2026 2학기(테스트)'], ['admin', 'admin']]);
  const owner = x.env.owner;
  const e = x.enr(x.me.id);
  x.env.asOwner((c) => c.updateRecord_('enrollments', e.id, { teacher_email: owner }, ADMIN));
  const o = call(x, owner, 'getStudentTimeline', x.me.id);
  assert.deepStrictEqual([o.viewer.kind, o.groups.map((g) => g.role)], ['assigned', ['assigned', 'assigned']], '지금 담당이면 지난 기간도 담당으로 본다(결정 104)');
  const other = call(x, owner, 'getStudentTimeline', x.stranger.id);   // 담당이 아닌 학생은 관리자 모습
  assert.deepStrictEqual([other.viewer.kind, other.groups.every((g) => g.role === 'admin')], ['admin', true]);
});

test('탐구 파일 올림 줄: 새 기록 n건, 이름 다름 꼬리표 · 원본 파일 id는 줄에 없다 · 진행이 관심이 아닌 기록만 따로 줄', () => {
  const x = makeEnv();
  const row = (src, prog, at) => ({ term_id: x.cur.id, student_id: x.me.id, source_id: src, recorded_at: at, source: 'ChatGPT', standards: '', subject: '수학', title: '가짜 주제 ' + src, question: '질문', liked: 'FALSE', progress: prog,
    result_link: '', memo: 'ZZ-탐구메모', file_id: 'FID-SECRET', name_mismatch: 'TRUE', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' });
  x.env.asOwner((c) => { c.appendRecord_('inquiry_records', row('a', '관심', '2027-03-08T10:00:00+09:00'), ADMIN); c.appendRecord_('inquiry_records', row('b', '진행 중', '2027-03-08T10:00:00+09:00'), ADMIN); });
  const r = call(x, x.teacher, 'getStudentTimeline', x.me.id);
  const upload = r.groups[0].items.find((i) => i.kind === 'upload');
  assert.ok(/새 기록 2건/.test(upload.title) && upload.tags.includes('이름 다름'), JSON.stringify(upload));
  const inq = r.groups[0].items.filter((i) => i.kind === 'inquiry');
  assert.deepStrictEqual(inq.map((i) => i.title), ['가짜 주제 b'], '관심이 아닌 기록만');
  const t = JSON.stringify(r);
  assert.ok(!t.includes('FID-SECRET') && !t.includes('ZZ-탐구메모'), '원본 파일 id·메모 없음');
  assert.strictEqual(r.summary.inquiry, 2);
});

test('학생 고르기: 지금 담당 구역·전에 담당한 구역(읽기 전용), 관리자는 전체, 담임은 자기 반 — 최근 기록 날짜', () => {
  const x = makeEnv();
  const t = call(x, x.teacher, 'getTimelineRoster');
  assert.ok(t.now.some((s) => s.id === x.me.id) && !t.former.some((s) => s.id === x.me.id), '지금 담당 구역에 이 학생');
  assert.strictEqual(t.now.find((s) => s.id === x.me.id).last, '2027-03-10', '최근 기록 날짜(오늘 올린 상담 신청)');
  const p = call(x, T2, 'getTimelineRoster');
  assert.deepStrictEqual(p.now, [], 'T2는 지금 담당 학생 없음');
  const f = p.former.find((s) => s.id === x.me.id);
  assert.ok(f && f.termName === '2026 2학기(테스트)' && f.nowTeacher !== undefined, JSON.stringify(p.former));
  const a = call(x, ADMIN, 'getTimelineRoster');
  assert.ok(a.all.length >= t.now.length && a.all.some((s) => s.id === x.me.id));
  const hr = call(x, HOMEROOM, 'getTimelineRoster');
  assert.ok(hr.all.length > 0 && hr.all.length <= a.all.length && hr.all.some((s) => s.id === x.me.id));
});

test('학사를 나간 학생: 담당했던 기간의 교사·관리자만 보고(전 담당 모습), 지금 담당 정보는 active false', () => {
  const x = makeEnv();
  x.env.asOwner((c) => c.appendRecord_('status_changes', { student_id: x.me.id, item: '학사', value: '퇴실', effective_date: TODAY, effective_date_auto: TODAY, requested_at: TODAY + 'T09:00:00',
    reason: '', doc_submitted: '', linked_change_id: '', source: 'F6', status: '유효', memo: '', cancel_reason: '' }, ADMIN));
  const r = call(x, x.teacher, 'getStudentTimeline', x.me.id);
  assert.strictEqual(r.active, false);
  assert.ok(r.groups.length >= 1);
  const rost = call(x, x.teacher, 'getTimelineRoster');
  assert.strictEqual(rost.now.find((s) => s.id === x.me.id).left, true);
});

test('누출 없음(전 담당·담임): 이번 기간에만 있는 OUT 수·프로필 버전·탐구 수·기록 날짜가 응답 전체에 없다 · 전 담당에게는 요약 자체가 없다 · former 줄에는 last가 없다', () => {
  const x = makeEnv();
  const rules = x.env.rows('violation_rules');
  const vtab = 'violations_' + x.cur.id.slice(0, 8);
  x.env.asOwner((c) => {
    [1, 2].forEach((i) => c.appendRecord_(vtab, { term_id: x.cur.id, student_id: x.me.id, occurred_at: '2027-03-0' + (5 + i) + 'T20:00:00', rule_id: rules[i - 1].id, rule_name: 'ZZ규칙' + i, memo: '가짜', detected_by: x.teacher, entered_by: x.teacher,
      status: '유효', source: '직접', source_exception_id: '', cancel_reason: '' }, ADMIN));
    c.appendRecord_('career_profiles', { term_id: x.cur.id, student_id: x.me.id, version: 7, hopes: '[]', targets: '[]', interests: '', strengths: '', concerns: '', parent_fields: '', submitted_at: '2027-03-06T10:00:00', status: '유효', cancel_reason: '' }, ADMIN);
    c.appendRecord_('inquiry_records', { term_id: x.cur.id, student_id: x.me.id, source_id: 'q', recorded_at: '2027-03-06T10:00:00+09:00', source: 'ChatGPT', standards: '', subject: '수학', title: 'ZZ이번기간탐구', question: '질문', liked: 'FALSE', progress: '진행 중',
      result_link: '', memo: '', file_id: '', name_mismatch: 'FALSE', show_to_parent: 'FALSE', status: '유효', cancel_reason: '' }, ADMIN);
  });
  const f = call(x, T2, 'getStudentTimeline', x.me.id);
  assert.strictEqual(f.summary, null, '전 담당에게는 요약이 없다');
  const t = JSON.stringify(f);
  for (const bad of ['ZZ규칙', '"profileVersion"', '"out":', 'ZZ이번기간탐구', '7번째', '2027-03-0']) assert.ok(!t.includes(bad), '전 담당 응답에 ' + bad + ' 없음');
  const now = call(x, x.teacher, 'getStudentTimeline', x.me.id);
  assert.deepStrictEqual([now.summary.out, now.summary.profileVersion, now.summary.inquiry], [2, 7, 1], '지금 담당에게는 요약이 있다');
  const hr = call(x, HOMEROOM, 'getStudentTimeline', x.me.id);
  assert.deepStrictEqual([hr.summary.out, hr.summary.profileVersion], [2, 7], '담임은 이번 기간만(이번 기간 값)');
  const p = call(x, T2, 'getTimelineRoster');
  assert.ok(p.former.length && p.former.every((s) => !('last' in s)), 'former 줄에 last 없음');
  assert.ok(call(x, HOMEROOM, 'getTimelineRoster').all.every((s) => !('last' in s)), '담임 줄에도 last 없음(전 기간 날짜)');
  assert.ok(call(x, ADMIN, 'getTimelineRoster').all.some((s) => 'last' in s), '관리자 줄에는 last');
});

test('시작하지 않은 다음 기간은 묶음에 없다(ctx.today), 지난 기간의 빈 문구는 규칙이 준 emptyText', () => {
  const x = makeEnv();
  x.env.asOwner((c) => {
    const next = c.appendRecord_('terms', { name: '2027 여름방학(시험)', type: '방학', start_date: '2027-07-20', end_date: '2027-08-20', career_due: '', memo: '가짜' }, ADMIN);
    c.appendRecord_('enrollments', { term_id: next.id, student_id: x.me.id, teacher_email: x.teacher }, ADMIN);
  });
  const r = call(x, x.teacher, 'getStudentTimeline', x.me.id);
  assert.ok(!names(r).includes('2027 여름방학(시험)'), '아직 시작하지 않은 기간은 묶음에 없다 ' + names(r));
  assert.ok(r.groups.every((g) => typeof g.emptyText === 'string'), '묶음마다 emptyText');
});
