/** R32 관리자 설정 화면 규칙(SettingRules): 키 명세·값 검사·쓰임 경고, 그리고 검사를 통과한 값은 읽는 쪽이 기본값으로 떨어지지 않는다. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { test, loadGs, plain, ROOT } = require('../helpers/harness');

const ctx = loadGs(['src/Schema.gs', 'src/rules/DateRules.gs', 'src/rules/ScheduleRules.gs', 'src/rules/AttendanceRules.gs', 'src/rules/TimetableRules.gs',
  'src/rules/SettingRules.gs', 'src/features/Exceptions.gs', 'src/features/Schedule.gs', 'src/features/Meals.gs', 'src/features/Events.gs',
  'src/features/Facility.gs', 'src/features/AttendanceSheet.gs', 'src/features/Counsel.gs', 'src/features/CounselLog.gs', 'src/features/Programs.gs']);
const C = (key, value, c) => plain(ctx.settingCheck_(key, value, c || {}));
const keys = () => plain(ctx.SETTING_SPECS.map((s) => s.key));

test('키 목록 = 설정 키 표(vocabulary.md) 전부, 기본값은 DEFAULT_SETTINGS·CAL_HOLIDAY_DEFAULT와 같다, 묶음은 정해진 것만', () => {
  const voc = fs.readFileSync(path.join(ROOT, 'docs/contracts/vocabulary.md'), 'utf8');
  const sec = voc.slice(voc.indexOf('| 키 | 값 형식 |'), voc.indexOf('### 스크립트 속성'));
  const inDoc = [...new Set((sec.match(/`([a-z_]+\.[a-z_.]+)`/g) || []).map((x) => x.slice(1, -1)))].filter((k) => /^(study|meal|exception|event|facility|attendance|print|timetable|counsel|out)\./.test(k));
  assert.deepStrictEqual(keys().slice().sort(), inDoc.sort());
  assert.strictEqual(new Set(keys()).size, keys().length, '키가 두 번 없다');
  ctx.DEFAULT_SETTINGS.forEach(([k, v]) => assert.strictEqual(ctx.settingSpec_(k).def, v, k));
  assert.deepStrictEqual([ctx.settingSpec_('study.holiday.start').def, ctx.settingSpec_('study.holiday.end').def], [ctx.CAL_HOLIDAY_DEFAULT.start, ctx.CAL_HOLIDAY_DEFAULT.end]);
  ctx.SETTING_SPECS.forEach((s) => {
    assert.ok(ctx.SETTING_GROUPS.includes(s.group), s.key + ' 묶음');
    assert.ok(s.label && s.help && ['time', 'day', 'list', 'pairs', 'text', 'ids'].includes(s.kind), s.key);
  });
  assert.deepStrictEqual(plain(ctx.SETTING_SPECS.filter((s) => s.editable === false).map((s) => s.key)), ['attendance.legend', 'out.instant_rule_ids']);
  assert.strictEqual(ctx.SETTING_RESERVED_COUNSEL, ctx.CNS_TYPE_OUT2);
  assert.deepStrictEqual(plain(ctx.SETTING_DAY_TYPES), plain(ctx.CAL_BASE_DAY_TYPES));
  assert.ok(ctx.SETTING_LOCKED_TYPES.includes(ctx.PRG_TYPE_BASE));
  Object.keys(ctx.attResultTable_()).forEach((t) => assert.ok(ctx.SETTING_LOCKED_TYPES.includes(t), t));
});

test('기본값은 모두 검사를 통과하고 그대로 저장된다(시험 표 = 처음 값)', () => {
  ctx.SETTING_SPECS.filter((s) => s.editable !== false).forEach((s) => {
    const r = C(s.key, s.def);
    assert.deepStrictEqual([r.ok, r.value, r.errors], [true, s.def, []], s.key);
  });
});

test('settingList_: 묶음 순서·지금 값(비면 기본값)·isDefault', () => {
  const l = plain(ctx.settingList_({ 'meal.morning_cutoff': '11:00', 'print.title': '' }));
  assert.deepStrictEqual(l.map((g) => g.group), plain(ctx.SETTING_GROUPS));
  const meal = l.find((g) => g.group === '급식').items[0];
  assert.deepStrictEqual([meal.key, meal.value, meal.isDefault, meal.editable], ['meal.morning_cutoff', '11:00', false, true]);
  const title = l.find((g) => g.group === '출석부·인쇄').items.find((i) => i.key === 'print.title');
  assert.deepStrictEqual([title.value, title.isDefault], ['신한학사 출석부', true]);
  assert.strictEqual(l.reduce((n, g) => n + g.items.length, 0), ctx.SETTING_SPECS.length);
});

test('시각: 9:00 → 09:00, 틀린 모양·25:00은 오류, 같은 요일 시작 < 종료(짝은 지금 값, 없으면 기본값)', () => {
  assert.deepStrictEqual(C('study.sat.start', ' 9:00 '), { ok: true, value: '09:00', errors: [], warnings: [] });
  ['9시', '25:00', '18:3', 'abc'].forEach((v) => assert.strictEqual(C('meal.morning_cutoff', v).ok, false, v));
  assert.match(C('meal.morning_cutoff', '9시').errors[0], /^급식 신청 마감 시각: 18:30처럼 적어 주세요\(지금 9시\)\.$/);
  assert.strictEqual(C('study.weekday.end', '18:00').ok, false, '기본 시작 18:30보다 이른 종료');
  assert.match(C('study.weekday.end', '18:00').errors[0], /시작 18:30, 종료 18:00/);
  assert.strictEqual(C('study.weekday.end', '18:00', { settings: { 'study.weekday.start': '17:00' } }).ok, true, '짝의 지금 값으로 본다');
  assert.strictEqual(C('study.fri.start', '23:00').ok, false, '같은 시각도 안 됨');
  assert.strictEqual(C('study.fri.start', '23:00', { settings: { 'study.weekday.end': '23:30' } }).ok, false, '다른 요일 값은 보지 않는다');
});

test('시간표 날짜: 1~31·last(마감만), 시작 > 마감은 오류, 29일 이상은 짧은 달 경고', () => {
  assert.deepStrictEqual(C('timetable.submit_start_day', '05'), { ok: true, value: '5', errors: [], warnings: [] });
  assert.strictEqual(C('timetable.submit_end_day', 'LAST').value, 'last');
  ['0', '32', 'last', '1.5', '말일'].forEach((v) => assert.strictEqual(C('timetable.submit_start_day', v).ok, false, v));
  assert.strictEqual(C('timetable.submit_end_day', '20').ok, false, '시작 25(기본)보다 이른 마감');
  assert.strictEqual(C('timetable.submit_end_day', '20', { settings: { 'timetable.submit_start_day': '10' } }).ok, true);
  assert.strictEqual(C('timetable.submit_start_day', '28', { settings: { 'timetable.submit_end_day': '20' } }).ok, false);
  assert.match(C('timetable.submit_start_day', '30').warnings[0], /말일로 봅니다/);
});

test('목록: 빈 항목은 빼고(경고), 중복은 오류, 빈 목록은 오류', () => {
  assert.deepStrictEqual(C('event.kinds', '시험, 행사,,특강 ,'), { ok: true, value: '시험,행사,특강', errors: [], warnings: ['빈 항목은 빼고 저장합니다.'] });
  assert.match(C('event.kinds', '시험,행사,시험').errors[0], /같은 이름이 두 번 있습니다: 시험/);
  assert.strictEqual(C('facility.names', ' , ,').ok, false);
  assert.strictEqual(C('facility.names', '   ').ok, false, '빈 값');
});

test('특이사항 유형: 결과·프로그램이 쓰는 7개는 뺄 수 없다(괄호 설명은 바꿔도 됨), 쓰이던 유형을 빼면 건수 경고, 자동 1OUT 유형이 빠지면 경고', () => {
  const def = ctx.settingSpec_('exception.types').def;
  const without = (name) => def.split(',').filter((t) => t !== name).join(',');
  assert.match(C('exception.types', without('병결')).errors[0], /다음 유형은 뺄 수 없습니다: 병결/);
  assert.strictEqual(C('exception.types', without('학사 내 프로그램(파워클래스·면접특강 등)')).ok, false);
  assert.strictEqual(C('exception.types', def.replace('학사 내 프로그램(파워클래스·면접특강 등)', '학사 내 프로그램(특강)')).ok, true, '괄호 설명만 바꿈');
  const r = C('exception.types', without('기타'), { used: { '기타': 4, '병결': 9 } });
  assert.deepStrictEqual([r.ok, r.warnings], [true, ['"기타" — 이미 적은 특이사항 4건은 그대로 남습니다. 새로 고를 수만 없습니다.']]);
  assert.deepStrictEqual(C('exception.types', without('기타'), { used: { '기타': 0 } }).warnings, [], '0건이면 경고 없음');
  const r2 = C('exception.types', def + ',결석(기타)', { settings: { 'exception.auto_out_types': '미인정지각,가정사유(가족여행 포함)' } });
  assert.deepStrictEqual(r2.warnings, []);
  const r3 = C('exception.types', without('기타'), { settings: { 'exception.auto_out_types': '미인정지각,기타' } });
  assert.match(r3.warnings[0], /목록에서 빠지는 기타 — 자동 1OUT 유형에 남아 있습니다/);
});

test('자동 1OUT 유형·약어: 특이사항 유형 안의 이름만, 새로 넣은 자동 유형은 지금부터만 경고, 약어 모양·길이', () => {
  assert.match(C('exception.auto_out_types', '미인정지각,지각').errors[0], /특이사항 유형에 없는 이름입니다: 지각/);
  assert.strictEqual(C('exception.auto_out_types', '미인정지각,지각', { settings: { 'exception.types': '미인정지각,지각' } }).ok, true, '지금 유형 목록으로 본다');
  assert.match(C('exception.auto_out_types', '미인정지각,미인정조퇴,미인정결석,기타').warnings[0], /새로 넣은 기타 — 지금부터 확정하는/);
  assert.deepStrictEqual(C('exception.auto_out_types', '미인정지각').warnings, [], '빼기만 하면 경고 없음');
  assert.deepStrictEqual(C('exception.type_short', ' 병결 : 병 ,기타:기').value, '병결:병,기타:기');
  assert.match(C('exception.type_short', '병결').errors[0], /"병결": "유형:약어"처럼/);
  assert.match(C('exception.type_short', '병결:').errors[0], /"유형:약어"처럼/);
  assert.match(C('exception.type_short', '감기:감').errors[0], /"감기": 특이사항 유형에 없는 이름입니다/);
  assert.match(C('exception.type_short', '병결:병,병결:결').errors[0], /같은 이름이 두 번 있습니다: 병결/);
  assert.match(C('exception.type_short', '병결:병결결석').warnings[0], /두 글자를 권합니다/);
});

test('23시 종료 요일·상담 유형 예약어·글자 칸·고치지 않는 키·모르는 키', () => {
  assert.strictEqual(C('attendance.end_type_day_types', 'mon_thu,holiday').ok, true);
  assert.match(C('attendance.end_type_day_types', 'mon_thu,월요일').errors[0], /모르는 값: 월요일/);
  assert.strictEqual(C('attendance.end_type_day_types', 'mon_thu,exam', { dayTypes: ['exam'] }).ok, true, '특별 요일 유형');
  const r = C('counsel.types', '학습,2OUT 학부모 면담,생활');
  assert.deepStrictEqual([r.ok, r.value, r.warnings], [true, '학습,생활', ['"2OUT 학부모 면담" — OUT 화면에서만 쓰는 이름이라 빼고 저장합니다.']]);
  assert.strictEqual(C('counsel.types', '2OUT 학부모 면담').ok, false, '예약어만이면 빈 목록');
  assert.match(C('counsel.types', '학습,생활', { used: { '진로': 3 } }).warnings[0], /"진로" — 이미 적은 상담일지 3건/);
  assert.strictEqual(C('print.title', ' 출석부 ').value, '출석부');
  assert.match(C('print.title', 'ㄱ'.repeat(41)).errors[0], /40자까지/);
  assert.strictEqual(C('print.vacant_label', '빈\n자리').ok, false);
  assert.match(C('out.instant_rule_ids', 'r1').errors[0], /^즉시 퇴실 항목: 이 화면에서 고치지 않습니다/);
  assert.strictEqual(C('attendance.legend', '○ 출석').ok, false);
  assert.match(C('study.x', '1').errors[0], /모르는 설정입니다\(지금 study\.x\)/);
  assert.match(C('print.title', '').errors[0], /값을 적어 주세요\. 처음 값은 신한학사 출석부입니다/);
});

// 읽는 쪽에 넣어 보는 값: 키마다 기본값이 아닌, 검사를 통과하는 값
const SAMPLES = {
  'study.weekday.start': '17:50', 'study.weekday.end': '22:30', 'study.fri.start': '19:00', 'study.fri.end': '22:00',
  'study.sat.start': '8:30', 'study.sat.end': '16:00', 'study.sun.start': '13:00', 'study.sun.end': '21:00',
  'study.holiday.start': '10:00', 'study.holiday.end': '20:00', 'meal.morning_cutoff': '10:45',
  'exception.types': '병결,병지각,병조퇴,학원,학사 내 프로그램,미인정지각,미인정조퇴,미인정결석,수행평가',
  'exception.auto_out_types': '미인정지각,미인정결석', 'exception.type_short': '병결:병,학원:학,수행평가:수',
  'attendance.end_type_day_types': 'mon_thu, fri', 'attendance.end_label': '귀가', 'print.title': '시험 출석부', 'print.vacant_label': '빈자리',
  'timetable.submit_start_day': '20', 'timetable.submit_end_day': '27', 'counsel.types': '학습,면담,2OUT 학부모 면담',
  'event.kinds': '시험,방학식', 'facility.names': '세미나실, 강당'
};

test('검사를 통과한 값은 읽는 쪽(excSettings_·calDefaults_·foodCutoff_·evtKinds_·facNames_·sheetSettings_·cnlTypes_·ttSubmitWindow_)이 기본값으로 떨어지지 않고 그 값으로 읽는다', () => {
  const editable = plain(ctx.SETTING_SPECS.filter((s) => s.editable !== false).map((s) => s.key));
  assert.deepStrictEqual(Object.keys(SAMPLES).sort(), editable.slice().sort(), '고칠 수 있는 키마다 견본이 있다');
  const rows = [];
  Object.keys(SAMPLES).forEach((k) => {
    const r = C(k, SAMPLES[k], { settings: SAMPLES });
    assert.ok(r.ok, k + ' ' + r.errors.join(' '));
    assert.notStrictEqual(r.value, ctx.settingSpec_(k).def, k + ' 견본은 기본값이 아니다');
    rows.push({ key: k, value: r.value });
  });
  const v = (k) => rows.find((r) => r.key === k).value;
  const list = (k) => v(k).split(',');
  const exc = plain(ctx.excSettings_(rows));
  assert.deepStrictEqual(exc.types, list('exception.types'));
  assert.deepStrictEqual(exc.autoOut, list('exception.auto_out_types'));
  assert.deepStrictEqual(exc.typeShort, { '병결': '병', '학원': '학', '수행평가': '수' });
  assert.ok(ctx.prgTypeOf_(exc), '프로그램 유형을 찾는다');
  const cal = plain(ctx.calDefaults_(rows));
  [['mon_thu', 'study.weekday'], ['fri', 'study.fri'], ['sat', 'study.sat'], ['sun', 'study.sun'], ['holiday', 'study.holiday']].forEach(([d, p]) =>
    assert.deepStrictEqual(cal[d], { start: v(p + '.start'), end: v(p + '.end') }, d));
  assert.strictEqual(ctx.foodCutoff_(rows), v('meal.morning_cutoff'));
  assert.deepStrictEqual(plain(ctx.evtKinds_(rows)), list('event.kinds'));
  assert.deepStrictEqual(plain(ctx.facNames_(rows)), list('facility.names'));
  const sh = plain(ctx.sheetSettings_(rows));
  assert.deepStrictEqual([sh.title, sh.vacantLabel, sh.endLabel, sh.endTypeDayTypes], [v('print.title'), v('print.vacant_label'), v('attendance.end_label'), ['mon_thu', 'fri']]);
  ctx.readAll_ = () => rows;   // cnlTypes_는 시트를 직접 읽는다
  assert.deepStrictEqual(plain(ctx.cnlTypes_()), list('counsel.types'));
  const w = plain(ctx.ttSubmitWindow_('2027-04-22', { startDay: v('timetable.submit_start_day'), endDay: v('timetable.submit_end_day') }));
  assert.deepStrictEqual([w.open, w.start, w.end], [true, '2027-04-20', '2027-04-27']);
});

test('경계: 기본값으로 떨어지는 값(빈칸·틀린 시각·시작 > 마감)은 검사가 막는다', () => {
  assert.strictEqual(C('timetable.submit_start_day', '28', { settings: { 'timetable.submit_end_day': '20' } }).ok, false);
  assert.strictEqual(ctx.ttSubmitWindow_('2027-04-22', { startDay: '28', endDay: '20' }).reason.includes('설정에서'), true, '읽는 쪽은 그 값이면 늘 닫힌다');
  assert.throws(() => ctx.foodCutoff_([{ key: 'meal.morning_cutoff', value: '11시' }]), /시각 모양이 아닙니다/);
  assert.strictEqual(C('meal.morning_cutoff', '11시').ok, false);
});
