/** C56 후속: 퇴실 대상 카드의 '지난 기간' 안내 문구 — 지금 기간 이름을 쓰고 받침에 따라 달라지는 조사를 쓰지 않는다. 화면 파일에서 함수만 꺼내 돌린다. */
const assert = require('assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { test } = require('../helpers/harness');

const html = fs.readFileSync(path.join(__dirname, '../../src/ui/screen_outs.html'), 'utf8');
const src = (html.match(/function outsCarriedNote\([^)]*\) \{[\s\S]*?\n  \}\n/) || [''])[0];
const note = (() => { const ctx = vm.createContext({}); vm.runInContext(src + '\nthis.f = outsCarriedNote;', ctx); return ctx.f; })();

test('카드 안내: 지난 기간 이름 + 지금 기간 이름("마지막 날까지"), "이 기간" 같은 모호한 말이 없다', () => {
  assert.ok(src, '함수를 찾았다');
  const t = note('2027 1학기', '2027 여름방학', 0);
  assert.strictEqual(t, '2027 1학기에 2OUT이 되었습니다. 2027 여름방학 마지막 날까지 면담·퇴실 확정을 이어서 합니다.');
  assert.ok(!/이 기간/.test(t));
  assert.strictEqual(note('2027 여름방학', '2027 2학기', 2), '2027 여름방학에 2OUT이 되었습니다. 2027 2학기 마지막 날까지 면담·퇴실 확정을 이어서 합니다. 이번 기간 OUT 2건은 따로 셉니다.');
  assert.ok(!/이\/가|은\/는|을\/를|\(으\)로/.test(t));
  assert.match(note('', '', 0), /^지난 기간에 2OUT이 되었습니다\. 지금 기간 마지막 날까지/, '이름이 없어도 문장이 깨지지 않는다');
});

test('화면은 이 함수로 문구를 만들고 지금 기간 이름(r.term.name)을 넘긴다', () => {
  assert.ok(/outsCarriedNote\(x\.carriedTerm \? x\.carriedTerm\.name : '', r\.term \? r\.term\.name : '', x\.curCount\)/.test(html));
  assert.ok(!html.includes('이 기간이 끝날 때까지'));
});
