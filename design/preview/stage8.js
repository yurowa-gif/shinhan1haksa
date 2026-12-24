/**
 * D28 정적 시안: 8단계(운영 준비) 관리자 화면 — 설정, 교사 계정. 결정 88 안.
 * 실행: [PRETENDARD_DIR=<npm 패키지 pretendard 폴더>] node design/preview/stage8.js [id…]. stage2.js와 같은 틀(360px·1280px PNG, 가로 스크롤·48px·오류 점검).
 * 결과: design/preview/out/stage8/<id>-360.png·-1280.png. 쓸 사진은 docs/design/stage8/photos/ 로 복사한다. 설명서: docs/design/stage8/screens.md
 */
const fs = require('fs');
const path = require('path');
const { main } = require('./stage2.js');

const helpers = fs.readFileSync(path.join(__dirname, 'stage2-screens.js'), 'utf8');
const cut = helpers.indexOf('/* ═════════ 역할별 홈');
if (cut < 0) throw new Error('stage2-screens.js 에서 도우미 끝(역할별 홈 표시)을 못 찾음');
const tail = helpers.slice(helpers.indexOf('function renderScreen('));   // 화면 고르기(renderScreen)는 그대로 쓴다
const screens = helpers.slice(0, cut) + '\n' + fs.readFileSync(path.join(__dirname, 'stage8-screens.js'), 'utf8') + '\n' + tail;

if (require.main === module) main(path.join(__dirname, 'out', 'stage8'), screens).catch((e) => { console.error(e); process.exit(1); });
module.exports = { screens };
