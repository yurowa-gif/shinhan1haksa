/**
 * T12 탐구 기록 줄(C52 #345, src/features/Inquiry.gs · 포털 ptlInquiry_). 가짜 데이터만(tests/fixtures/discovery/fake-export.json). 도구는 tests/helpers/stage6-world.js.
 *  1) 표: 보는 사람 12명 × getInquiryStudent — 기록 칸 = S6_TABLE.inquiry 허용 ∩ 내보내는 칸. file_id는 관리자 응답에만, name_mismatch는 교사에게만.
 *     학부모는 학생이 켠 기록만, 칸은 S6_PARENT_SHOW.inquiry(표와 따로 박아 둠). 못 보는 사람은 denied:inquiry.view.
 *  2) 신원·누출: 파일 속 이름이 달라도 올린 학생(로그인 계정) 것으로 저장되고 '이름 다름'은 교사만 본다. 학부모 응답(탐구·포털)에 켜지 않은 기록·원본 파일 id·이름 다름 표시가 없다.
 *  3) 남의 기록 진행·공개는 락 안에서 거부 + denied. 교사·학부모는 첫 줄 거부.
 *  4) 정리는 관리자만, 대상이 아닌 학생(지금 학사생)은 건드리지 않는다.
 *  5) 결정 105: 퇴실 뒤 미리 보기·올리기·진행·공개 거부(시트 그대로), 보기는 계속.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { test } = require('../helpers/harness');
const { textOf } = require('../helpers/leak-scan');
const { A_EMAIL, PA, T, AD, B_EMAIL, VIEWERS, world, leave, allowed, colsOf, expectCols } = require('../helpers/stage6-world');

const FILE = fs.readFileSync(path.join(__dirname, '../fixtures/discovery/fake-export.json'), 'utf8');
const MEMO = { shared: 'ZZ12탐구공개메모', hidden: 'ZZ12탐구비공개메모' };
const INQ_COLS = ['id', 'term_id', 'student_id', 'source_id', 'recorded_at', 'source', 'standards', 'subject', 'title', 'question', 'liked',
  'progress', 'result_link', 'memo', 'file_id', 'name_mismatch', 'show_to_parent', 'status', 'cancel_reason'];
const INQ_MAP = Object.assign(Object.fromEntries(INQ_COLS.map((c) => [c, c])), { standardsList: 'standards', recordedKo: 'recorded_at' });
const PARENT_COLS = ['memo', 'progress', 'question', 'recorded_at', 'result_link', 'source', 'standards', 'subject', 'title'];   // S6_PARENT_SHOW.inquiry

/** world() + 학생 A가 파일을 올리고(이름 다름 확인), 한 기록은 진행·메모를 적고 공개, 다른 하나는 메모만 적고 비공개 */
function inqWorld() {
  const w = world(), sid = w.A.id;
  w.ok(w.call(A_EMAIL, 'uploadInquiryFile', FILE, true), '올리기');
  const mine = w.env.rows('inquiry_records').filter((r) => r.student_id === sid && /^rec-/.test(r.source_id)).sort((a, b) => (a.source_id < b.source_id ? -1 : 1));
  assert.ok(mine.length >= 2, '올린 기록 ' + mine.length);
  const [pub, priv] = mine;
  w.ok(w.call(A_EMAIL, 'saveInquiryProgress', pub.id, { progress: '진행 중', resultLink: 'https://example.com/fake-zz12', memo: MEMO.shared }), '진행');
  w.ok(w.call(A_EMAIL, 'saveInquiryProgress', priv.id, { memo: MEMO.hidden }), '메모');
  w.ok(w.call(A_EMAIL, 'setInquiryShare', pub.id, true), '공개');
  const row = (id) => w.env.rows('inquiry_records').find((r) => r.id === id);
  return Object.assign(w, { pub: row(pub.id), priv: row(priv.id), mine: mine.map((r) => r.id), row });
}

test('T12 탐구 표: 보는 사람 12명 × getInquiryStudent — 칸 = 표(inquiry) 허용 ∩ 내보내는 칸, file_id는 관리자만·name_mismatch는 교사만, 학부모는 켠 기록의 공개 칸만, 못 보는 사람은 denied', () => {
  const w = inqWorld(), sid = w.A.id, bad = [];
  const same = (who, what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(who + ' ' + what + ': 응답 ' + JSON.stringify(got) + ' / 표 ' + JSON.stringify(want)); };
  for (const v of VIEWERS) {
    if (!v.role) { try { w.env.expectDenied(v.email, 'inquiry.view', 'getInquiryStudent', sid); } catch (e) { bad.push(v.k + ' 거부 기대: ' + e.message.slice(0, 140)); } continue; }
    const res = w.call(v.email, 'getInquiryStudent', sid), mine = res.rows.filter((r) => w.mine.includes(r.id) || r.title === w.pub.title);
    if (v.role === 'parent') {
      same(v.k, '보이는 기록', mine.map((r) => r.title), [w.pub.title]);
      for (const r of mine) same(v.k, '기록 칸', colsOf(r, INQ_MAP), PARENT_COLS);
      continue;
    }
    same(v.k, '보이는 기록 수', mine.length, w.mine.length);
    for (const r of mine) same(v.k, '기록 칸 ' + r.title, colsOf(r, INQ_MAP), expectCols(allowed(w, 'inquiry', v.role), INQ_MAP));
    same(v.k, 'file_id 있음', mine.some((r) => 'file_id' in r), v.role === 'admin');
    same(v.k, 'name_mismatch 있음', mine.some((r) => 'name_mismatch' in r), v.role !== 'student');
  }
  // 학부모 포털 탐구 칸
  const titles = w.mine.map((id) => w.row(id).title), pt = w.call(PA, 'getPortalStudent', sid).inquiry.filter((r) => titles.includes(r.title));   // 가짜 데이터의 공개 기록은 빼고 올린 것만
  same('학부모', '포털 기록', pt.map((r) => r.title), [w.pub.title]);
  for (const r of pt) same('학부모', '포털 칸', colsOf(r, INQ_MAP), PARENT_COLS);
  assert.deepStrictEqual(bad, []);
});

test('T12 탐구 신원·누출: 파일 속 이름이 달라도 올린 학생 것(이름 다름 TRUE, 교사만 봄) — 학부모 응답에 켜지 않은 기록·비공개 메모·원본 파일 id·이름 다름이 없다', () => {
  const w = inqWorld(), sid = w.A.id;
  const rows = w.mine.map(w.row);
  assert.ok(rows.every((r) => r.student_id === sid && r.name_mismatch === 'TRUE' && r.file_id), '로그인 계정으로 저장, 이름 다름 표시, 원본 파일 id');
  const fileId = rows[0].file_id;
  const pres = [w.call(PA, 'getInquiryStudent', sid), w.call(PA, 'getPortalStudent', sid), w.call(PA, 'getPortalHome')];
  const p = textOf(pres), pj = JSON.stringify([pres[0].rows, pres[1].inquiry]);   // 값은 textOf, 칸 이름은 탐구 응답의 JSON
  const hidden = [w.priv.title, MEMO.hidden, fileId].filter((m) => p.includes(m)).concat(['"name_mismatch":', '"file_id":', '"show_to_parent":', '"liked":'].filter((k) => pj.includes(k)));
  assert.deepStrictEqual(hidden, [], '학부모 응답에 없어야 할 것');
  assert.ok(p.includes(w.pub.title) && p.includes(MEMO.shared), '켠 기록은 보인다(감시가 헛돌지 않게)');
  const s = JSON.stringify(w.call(A_EMAIL, 'getInquiryStudent', sid));
  assert.ok(!s.includes(fileId) && !s.includes('"name_mismatch":') && s.includes(MEMO.hidden), '학생: 자기 메모는 보고 원본 id·이름 다름은 없음');
  const t = JSON.stringify(w.call(T, 'getInquiryStudent', sid));
  assert.ok(!t.includes(fileId) && t.includes('"name_mismatch":"TRUE"'), '담당: 이름 다름은 보고 원본 id는 없음');
  assert.ok(textOf(w.call(AD, 'getInquiryStudent', sid)).includes(fileId), '관리자: 원본 id');
  // 끄면 바로 사라짐(결정 92)
  w.ok(w.call(A_EMAIL, 'setInquiryShare', w.pub.id, false), '끄기');
  assert.ok(!textOf([w.call(PA, 'getInquiryStudent', sid), w.call(PA, 'getPortalStudent', sid)]).includes(w.pub.title));
});

test('T12 탐구 쓰기: 남의 기록 진행·공개는 락 안에서 거부 + denied, 교사·학부모는 첫 줄 거부 — 시트는 그대로', () => {
  const w = inqWorld(), sid = w.A.id;
  const before = JSON.stringify(w.env.rows('inquiry_records'));
  w.env.expectDenied(B_EMAIL, 'inquiry.progress', 'saveInquiryProgress', w.pub.id, { memo: '가짜 남의 메모' });
  w.env.expectDenied(B_EMAIL, 'inquiry.publish', 'setInquiryShare', w.priv.id, true);
  for (const who of [T, PA, AD]) {
    w.env.expectDenied(who, 'inquiry.progress', 'saveInquiryProgress', w.pub.id, { memo: '가짜' });
    w.env.expectDenied(who, 'inquiry.publish', 'setInquiryShare', w.priv.id, true);
    w.env.expectDenied(who, 'inquiry.upload', 'uploadInquiryFile', FILE, true);
  }
  assert.strictEqual(JSON.stringify(w.env.rows('inquiry_records')), before);
  assert.strictEqual(w.call(A_EMAIL, 'getInquiryStudent', sid).canWrite, true);
  assert.strictEqual(w.call(T, 'getInquiryStudent', sid).canWrite, false);
});

test('T12 탐구 정리(결정 100): 관리자만 — 다른 사람은 denied, 대상이 아닌 학생(지금 학사생)을 골라도 아무것도 지우지 않는다', () => {
  const w = inqWorld(), sid = w.A.id;
  for (const who of [A_EMAIL, T, PA, 'test.homeroom@example.com', 'test.attendance@example.com']) {
    w.env.expectDenied(who, 'inquiry.cleanup', 'getInquiryCleanup');
    w.env.expectDenied(who, 'inquiry.cleanup', 'cleanupInquiryFiles', [sid]);
  }
  const list = w.call(AD, 'getInquiryCleanup');
  assert.ok(!list.students.some((s) => s.studentId === sid), '지금 학사생은 정리 대상이 아니다');
  const before = JSON.stringify(w.env.rows('inquiry_records'));
  const r = w.ok(w.call(AD, 'cleanupInquiryFiles', [sid]), '대상 아닌 학생 정리');
  assert.deepStrictEqual([r.deleted, r.total], [0, 0]);
  assert.strictEqual(JSON.stringify(w.env.rows('inquiry_records')), before, '행이 그대로');
  assert.ok(w.mine.every((id) => !w.env.drive.files[w.row(id).file_id] || !w.env.drive.files[w.row(id).file_id].trashed), '원본 파일도 그대로');
});

test('결정 105: 퇴실 뒤 탐구 기록 쓰기(미리 보기·올리기·진행·공개)는 모두 퇴실 문구로 거부되고 시트는 그대로다 — 보기는 계속', () => {
  const w = inqWorld(), sid = w.A.id;
  leave(w);
  const before = JSON.stringify(w.env.rows('inquiry_records'));
  const tries = [[A_EMAIL, 'previewInquiryFile', FILE], [A_EMAIL, 'uploadInquiryFile', FILE, true],
    [A_EMAIL, 'saveInquiryProgress', w.pub.id, { progress: '완료', memo: '가짜 퇴실 뒤 메모' }], [A_EMAIL, 'setInquiryShare', w.priv.id, true]];
  const got = tries.map(([who, fn, ...a]) => { const r = w.call(who, fn, ...a); return fn + ' ' + (r.ok === false && /학사생이 아닌 학생/.test(JSON.stringify(r.errors)) ? '거부' : JSON.stringify(r).slice(0, 120)); });
  assert.deepStrictEqual(got, tries.map(([, fn]) => fn + ' 거부'));
  assert.strictEqual(JSON.stringify(w.env.rows('inquiry_records')), before);
  assert.strictEqual(w.call(A_EMAIL, 'getInquiryStudent', sid).canWrite, false, '단추도 꺼짐');
  assert.ok(textOf(w.call(PA, 'getInquiryStudent', sid)).includes(w.pub.title) && textOf(w.call(T, 'getInquiryStudent', sid)).includes(MEMO.hidden), '본인·학부모·담당은 계속 본다');
});
