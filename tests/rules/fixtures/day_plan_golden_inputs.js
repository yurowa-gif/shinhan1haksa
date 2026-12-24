// 고정 시험 입력(학기 날짜 + 방학 블록이 없는 방학 날짜): 바꾸기 전 결과를 그대로 저장한다
module.exports = function inputs() {
  const blk = (term_type, day_type, seq, start, end, extra) => Object.assign({ term_type, day_type, seq: String(seq), start, end, label: '', status: '', updated_at: '2026-11-01T09:00:00' }, extra || {});
  const BLOCKS = [
    blk('학기', 'mon_thu', 1, '18:00', '20:00'), blk('학기', 'mon_thu', 2, '20:00', '22:00'), blk('학기', 'mon_thu', 3, '22:00', '24:00'),
    blk('학기', 'fri', 1, '18:00', '19:30'), blk('학기', 'fri', 2, '19:30', '22:00'), blk('학기', 'fri', 3, '22:00', '23:00'),
    blk('학기', 'sat', 1, '09:00', '12:00'), blk('학기', 'sat', 2, '14:00', '15:30'), blk('학기', 'sat', 3, '15:30', '17:00'),
    blk('학기', 'sun', 1, '14:00', '15:30'), blk('학기', 'sun', 2, '15:30', '17:00'), blk('학기', 'sun', 3, '19:00', '20:30'), blk('학기', 'sun', 4, '20:30', '22:00'),
    blk('학기', 'holiday', 1, '10:00', '12:00'), blk('학기', 'holiday', 2, '13:00', '17:00'), blk('학기', 'exam', 1, '19:00', '21:00'),
  ];
  // 학기 블록과 함께 '방학' 블록이 있는 자료도 학기 날짜에는 영향이 없어야 한다
  const WITH_VAC = BLOCKS.concat([blk('방학', 'mon_thu', 1, '09:00', '12:00'), blk('방학', 'sat', 1, '19:00', '21:00'), blk('방학', 'holiday', 1, '09:00', '11:00')]);
  const DEF = { mon_thu: { start: '18:30', end: '23:50' }, fri: { start: '18:30', end: '23:00' }, sat: { start: '09:00', end: '17:00' }, sun: { start: '14:00', end: '22:00' }, holiday: { start: '09:00', end: '18:00' } };
  const PART = { mon_thu: { start: '18:30', end: '' }, sat: { start: '', end: '16:00' } };
  const dates = ['2027-03-01', '2027-03-05', '2027-03-06', '2027-03-07', '2027-07-26', '2027-07-31'];
  const dsv = [null, { start: '19:00' }, { end: '21:00' }, { start: '08:00', end: '23:59' }, { operating: 'N', memo: '휴관' }, { day_type: 'holiday' }, { day_type: 'exam' }, { day_type: 'holiday', start: '11:00' }, { start: '25:00' }];
  const out = [];
  for (const d of dates) for (const termType of ['학기', '방학']) for (const [bn, blocks] of [['B', BLOCKS], ['V', WITH_VAC], ['0', []]]) for (const [dn, defaults] of [['D', DEF], ['P', PART], ['0', undefined]]) dsv.forEach((x, i) => {
    if (termType === '방학' && bn === 'V') return;   // 방학 블록이 있는 방학 날 = 이번에 바뀌는 경우(고정 대상 아님)
    const daySchedule = x ? Object.assign({ date: d, operating: '', start: '', end: '', day_type: '', memo: '', status: '', updated_at: '2026-11-02T10:00:00' }, x) : null;
    out.push({ name: [d, termType, bn, dn, i].join('/'), ymd: d, src: { termType, daySchedule, blocks, defaults } });
  });
  return out;
};
