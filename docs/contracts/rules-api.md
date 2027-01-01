# 규칙 함수 계약(rules-api)

> **소유: RULES 세션.** S0(총괄)이 `docs/plan/stage1.md` 2절의 공통 규칙과 함수 시그니처를 그대로 옮겨 초안을 만들었다. 이후에는 RULES 세션이 고치고, CODING은 여기 적힌 이름과 모양으로 부른다. 시그니처를 바꾸는 PR은 설명에 "계약 변경"이라고 적고 CODING이 확인한다.
>
> R7 완료 기준: 이 문서에 적힌 함수 이름이 `src/rules/`에 모두 있다(테스트로 확인).

## 공통 규칙

- `src/rules/*.gs`에서는 다음을 쓰지 않는다: Apps Script 서비스, 인자 없는 `new Date()`, 다른 파일의 전역 값.
- 입출력 형식:
  - 날짜: 'yyyy-MM-dd'
  - 시각: 'HH:mm'('24:00' 허용)
  - 일시: 'yyyy-MM-ddTHH:mm:ss'(KST, `nowIso_`와 같은 형식)
- 내부 계산은 `Date.UTC`로만 한다. 함수 이름은 모두 `_`로 끝낸다.
- 테스트는 표 형식(table-driven)으로 쓰고, `TZ=UTC`와 `TZ=Asia/Seoul`에서 각각 한 번씩 실행해 모두 통과해야 한다.
- 아직 확정되지 않은 규칙은 기본값으로 구현하고 `// ASSUMPTION:`을 달며, 테스트 이름에 "(가정)"을 붙인다.

`npm test`가 자동으로 검사하는 것(`tests/core/security.test.js`):
- `src/rules/**`에서 Apps Script 서비스 사용(`SpreadsheetApp.`·`Utilities.`·`Session.`처럼 이름 뒤에 `.`·`(`·`[`)과 현재 시각 읽기(인자 없는 `new Date()`, `Date.now()`)를 찾으면 실패한다. 주석도 같이 검사하므로 주석에서는 "Session 서비스"처럼 점 없이 쓴다.
- `src/` 전체에서 최상위 이름(function·var·let·const·class)이 겹치면 실패한다. 규칙 파일은 모듈 접두어(`ymd…`·`hm…`·`meal…` 등)를 쓴다.
- `npm test`는 TZ=Asia/Seoul과 TZ=UTC에서 한 번씩 돈다. 지금 시간대로 한 번만 돌리려면 `node tests/run.js --once`, 일부 파일만 돌리려면 `node tests/run.js rules`.

## 함수 시그니처

```js
// src/rules/DateRules.gs
function ymdIsValid_(s)                     // boolean
function ymdAddDays_(ymd, n)                // 'yyyy-MM-dd'
function ymdWeekday_(ymd)                   // 0=일 … 6=토
function ymdWeekdayKo_(ymd)                 // '월'…'일'
function ymdMondayOf_(ymd)                  // 월~일 주의 월요일
function ymdRange_(from, to, maxDays)       // 양 끝 포함 배열, 기본 최대 366
function ymdDiffDays_(a, b)                  // b - a 날 수(R1 추가)
function ymdDaysInMonth_(year, month)       // 그 달의 날 수, month 1~12(R1 추가)
function hmIsValid_(hm)                     // 'HH:mm'(00:00~23:59, '24:00') 인지(R1 추가)
function hmToMin_(hm)                       // 'HH:mm' → 분, '24:00' = 1440
function minToHm_(min)
function isoLocalSplit_(iso)                // → {date:'yyyy-MM-dd', min:Number, sec:Number}(sec는 R1 추가)
function ymdKo_(ymd, base)                  // (R25) 화면 문구용 '3월 26일(금)', base와 해가 다르면 'yyyy년 '. 날짜가 아니면 그대로
function ymKo_(ym, base)                    // (R25) 화면 문구용 '4월'('2028년 1월')
// 모든 규칙 파일이 함께 쓰는 헬퍼(R7 추가 — 파일마다 따로 있던 같은 함수를 합침)
function ruleStr_(v)       // 셀 값 → trim한 문자열(undefined·null은 '')
function ruleIso_(v)       // 일시 비교용: 'yyyy-MM-dd HH:mm:ss' → 'T' 형식
function ruleRowLive_(r)   // status 빈칸·'유효'
function ruleNowText_(v)   // (R25) 문구용 '(지금 값)', 빈 값은 '(빈칸)'
function hmNorm_(v)        // 'H:mm'·'HH:mm:00' → 'HH:mm', 빈칸 '', 시각 아님 null(ScheduleRules.schedNormHm_은 features/Schedule.gs가 부르는 같은 함수)

// src/rules/DutyRules.gs (R8)
function dutySlotsFor_(plan)
        // resolveDayPlan_ 결과 → 운영 안 함 [] | 월~목 [{slot:'21:30조',end},{slot:'23:00조',end}] | 금·토·일 [{slot:'단독',end},{slot:'예비',end:''}]
function dutyOn_(rows, ymd, dayType)          // → {duty:[{slot, email, end, swappedFrom}], standby:[{email, swappedFrom}], warnings}
function dutyPick_(rows, ymd, dayType)        // → {bySlot:{slot: 그날 쓸 행}, warnings}(취소 제외, updated_at 최신, 같으면 아래 행 — dutyOn_·dutyRecord_가 쓴다)
function dutyEmail_(v)                        // → 소문자·앞뒤 공백 없는 이메일
function dutyIsOn_(rows, email, ymd, today, windowDays)   // → boolean(그날 실제 근무자 && ymd ≤ today ≤ ymd + windowDays, 기본 0)
function dutyRecord_(rows, month, opts)
        // opts = {operatingByDate:{}} → {teachers:[{email, total, bySlot, dates:[{date,slot,end,swappedFrom}]}],
        //    standby:[{email, count, dates:[yyyy-MM-dd]}], swaps:[{date, slot, from, to, at, by, kind:'교대'|'대신 근무'}], warnings}

// src/rules/ScheduleRules.gs
function baseDayType_(ymd)                  // 'mon_thu'|'fri'|'sat'|'sun'
function schedOperatingValue_(v)            // day_schedules.operating 값 → boolean(R1 추가)
function pickDaySchedule_(rows, ymd)        // 취소 제외, updated_at 최신 1행 또는 null
function validateBlocks_(blocks)            // [{index, message}]
/** src = {termType:'학기'|'방학', termId:그 날짜의 운영 기간 id(결정 113, 부르는 쪽은 calTermOn_으로 둘을 함께 만든다), daySchedule:row|null, blocks:rows[], defaults:{mon_thu:{start,end}, fri, sat, sun}}
 *  → {date, operating, dayType, start, end, blocks:[{seq,start,end,label,key:'HH:mm-HH:mm'}], memo, warnings:[]} */
function resolveDayPlan_(ymd, src)
function vacationBlockGaps_(terms, blocks, ymd)   // (R36, 결정 112) → [{termId, name, start_date, end_date, missing:[{dayType, label}]}]

// src/rules/AttendanceRules.gs
function parseBlockSpec_(spec)              // 'ALL' | 'HH:mm-HH:mm;…' → {all, ranges:[{start,end}], errors:[]}(errors는 R3 추가)
function formatBlockSpec_(parsed)
function blockSpecCovers_(spec, block)      // 겹치면 true
function effectiveFixedRows_(rows, studentId, ymd)
function attFixedStart_(r)                 // (R24, 결정 84) 고정 일정 행이 출석부에 쓰이기 시작하는 날 'yyyy-MM-dd'
/** c = {block:{seq,start,end}, isLastBlock, dayType, weekdayKo, exceptions:rows[], fixedRows:rows[], endType:'23:00'|'23:50'|'', dayEnd:'HH:mm'(R3 추가, 선택),
 *        opts:{endTypeDayTypes:['mon_thu'], endTime:'23:00', typeShort:{유형:약어}, endLabel:'정상 종료'}}
 *  → {code:'EXC'|'FIXED'|'END'|'NONE', text, exceptionId, more} */
function resolveCell_(c)
function resolveStudentDay_(plan, s, opts)  // s = {exceptions, fixedRows, endType} → 블록 순서대로 [{seq, code, text, exceptionId, more}]
function attResultTable_()                    // (R22, F11) 결과 유형 대응표(상수) → {이름: {kind, mark, recognized}}
function attResultKind_(type)                 // (R22) → {kind:'결석'|'지각'|'조퇴', mark, recognized} 또는 null(결과 유형 아님)
function attResultChoices_(types)             // (R22) 설정 유형 중 결과 선택지 → [{type, kind, mark, recognized}]
function attResultByBlocks_(spec, blocks)     // (R22, 결정 81) 결과 유형이 아닌 빠짐의 종류(덮은 블록) → '결석'|'지각'|'조퇴'|''
function attGridCell_(plan, s, opts)          // (R22) 격자 칸 → {date, operating, marks:[{seq,code,text}], results:[{kind, mark, recognized, exceptionIds, types}], study:{…}, warnings}
function attResultTotals_(cells)              // (R22) → {결석:{인정, 미인정}, 지각:{…}, 조퇴:{…}, 학습량:{days, blocks, studiedBlocks, minutes, studiedMinutes, missedMinutes, missedDays}}
function attResultGroupId_(studentId, ymd)    // (R22) 격자 결과 group_id = 같은 학생·같은 날 한 묶음
function attResultReplaces_(exceptions, studentId, ymd, blocks, keepIds)   // (R22) 결과가 대체할 사전 특이사항 id
function attGridWritable_(term, ymd, today, graceDays)   // (R22) 그 칸에 결과를 쓸 수 있나 → {ok, reason}

// src/rules/StatusRules.gs
function statusOn_(changes, studentId, item, ymd)   // item '학사'|'기숙사'|'조식'|'중식'|'석식' → 값 또는 ''
function statusRowOn_(changes, studentId, item, ymd)   // (R18) statusOn_이 고른 행 자체 또는 null
function statusIndex_(changes)                          // (R33) status_changes → {'학생 id\u0001항목': [행…]} 묶음, 같은 배열·같은 길이면 다시 쓴다(배열에 보이지 않는 속성)
function isTempLeaveRow_(row)                          // (R18, 결정 70·77) 학사 퇴실 + reason '임시 퇴실' + memo '[임시] …'
function tempLeaveReturnDate_(row)                     // (R18) memo '[임시] return:yyyy-MM-dd'의 날짜 또는 ''
function tempLeaveOn_(changes, studentId, ymd)          // (R18) ymd 학사 상태를 만든 행이 임시 퇴실이면 {id, leaveDate, returnDate}, 아니면 null
function isActiveOn_(changes, enrollment, ymd)      // 등록 + 학사 '입실'
function assignmentOn_(assignments, seatId, termId, ymd)
function seatMapOn_(seats, assignments, enrollments, changes, termId, ymd)
        // → {bySeat:{seatId:{studentId|null, vacant, reason:''|'퇴실'|'미입실'|'미배정'}}, unseated:[studentId], warnings:[]}
        //   ('미입실'·warnings는 R2 추가)
function carryOverEnrollments_(terms, enrollments, changes, newTerm)  // 직전 '학기'의 재학생 → 새 등록 초안

// src/rules/RosterRules.gs
function parseRosterTable_(rows)            // 2차원 배열(10.2 열 순서) → {records, errors:[{line,column,message}]}
function parseGuardianTable_(rows)
function rosterColumns_()                   // 학생 명단 머리글 16열(PRD 10.2, R2 추가)
function rosterGuardianColumns_()           // 학부모 연결 머리글 3열(R2 추가)
function diffRoster_(records, existing, termId, ymd)
        // existing = {students, enrollments, changes, users}
        // → {createStudents, updateStudents:[{id,patch}], createEnrollments, updateEnrollments,
        //    createChanges, leavingCandidates, ambiguous, warnings}

// src/rules/MoveRules.gs (R11a)
function movePlan_(changes, studentId, move, opts)
        // move = {type:'학사 입실'|'학사 퇴실'|'기숙사 입실'|'기숙사 퇴실'|'학사 및 기숙사 퇴실', effectiveDate, requestedAt,
        //         dinner:'중단'|'일반 석식', breakfastWithDorm, breakfastStopWithDorm}, opts = {today(필수), cutoff}
        // → {errors, warnings, rows:[{item, value, effective_date, effective_date_auto, requested_at, reason, source, head}],
        //    toCancel:[{id, cancel_reason}], toRestore:[{id}], summary:{date, breakfast:{value,from}|null, dinner:{value,from}|null}}
        //   move.meals:{조식, 석식}(학사 입실 때 시작할 급식, R11b)
function moveUndoPlan_(changes, headId, opts)   // (R11b) opts = {today} → {toCancel:[{id, cancel_reason?}], toRestore:[{id}], warnings}
function moveReentryBan_(changes, studentId, terms, ymd)   // (R18, 결정 63·70·77) → {banned, until, leaveDate, kind:'2OUT'|'자진'|''}
function move2OutBan_(changes, studentId, terms, ymd)   // (R13) 옛 이름 = moveReentryBan_(명단 업로드가 부른다)
function moveBatchTargets_(students, enrollments, changes, termId, grade, ymd)   // (R20, 결정 74①) → [studentId]
function moveBatchPlan_(changes, studentIds, move, opts)   // (R20) move = {effectiveDate, requestedAt, dinner}, opts = movePlan_ opts + batchId(필수)
        //   → {plans:[{studentId, type, rows, toCancel, toRestore, warnings, summary}], skipped:[{studentId, reason}]}
function moveBatchUndoPlan_(changes, batchId, opts)   // (R20) → {plans:[{studentId, headId, toCancel, toRestore, warnings}]}

// src/rules/SeatRules.gs (R14, stage3.md 1절)
function seatDraft_(spaces, seats, students, prev, fixed, avoids, seed)   // → {assignments:[{seat_id, student_id}], unplaced:[studentId], violations, warnings}
function seatViolations_(spaces, seats, students, assignments, avoids)    // → [{seatId, kind:'같은 학년'|'떨어뜨릴 짝'|'성별', with}]
function seatBoard_(spaces, seats)                                         // → {seats:{id:{id, space, sa}}, order:[id](공간 이름·공간 id·행·열·칸 id 순), nb:{id:[이웃 id](위·아래·왼·오른쪽)}}
function seatIsSa_(space)                                                  // → 이름이 'SA<숫자>'로 시작하면 true
function seatGenderOk_(space, student)                                     // → 남·여 공간은 같은 성별만, 혼성·빈칸은 누구나
function seatAvoidMap_(avoids, scopes)                                     // → {학생id:{상대id:true}}(살아 있는 짝, scope가 scopes 안)
function seatRng_(seed)                                                    // → 0~1 난수 함수(같은 seed = 같은 수열)

// src/rules/RoomRules.gs (R15, stage3.md 1절) — StatusRules·SeatRules(seatAvoidMap_·seatRng_)를 부른다
function roomDraft_(rooms, students, changes, avoids, ymd, seed)           // → {assignments:[{room_id, student_id}], unplaced:[studentId], violations, warnings}
function roomViolations_(rooms, students, assignments, avoids)            // → [{roomId, kind:'정원 초과'|'성별'|'같은 학년'|'떨어뜨릴 짝', studentId}]
function roomBoard_(rooms, students, assignments)                         // → {rooms:[{roomId, floor, room_no, gender, capacity, count, vacant}], floors:[{floor, gender, capacity, count, vacant, byGrade}], total:{성별:{…}}}
function roomList_(rooms)                                                 // → 살아 있는 방 [{id, floor, room_no, gender, capacity(정수), sort}] sort_order·층·호 순
function roomGenderOk_(room, student)                                     // → 방 성별 = 학생 성별(성별 빈 방은 false)

// src/rules/OutRules.gs
function reconcileAutoOuts_(exceptions, violations, opts)
        // exceptions·violations는 그 기간의 모든 행(일부만 넘기면 다른 학생의 자동 OUT이 취소된다), violations는 created_at 필수
        // opts = {autoTypes, ruleName:'무단 지각·결석·이탈', ruleId, per:'group'|'row', dutyByDate:{}, studentIds:[](선택),
        //         autoTypeSince:{유형:'yyyy-MM-ddTHH:mm:ss' 또는 [넓힌 시각…]}(선택, 설정을 넓혀 새로 자동 대상이 된 유형과 넓힌 시각 — 배열이면 넓힘 이력)}
        // → {toCreate, toCancel:[{violationId, reason}], toUpdate:[{violationId, patch}]}
function outLevel_(violations, studentId, termId, opts)   // {count, level:0|1|2, label:''|'1OUT'|'퇴실 대상'}, opts = {instantRuleIds:[]}(결정 69) 또는 {instantPeriods:{}}(결정 78), 선택
function outInstantNext_(snapshot, currentIds, nowIso)   // (R17 보충, 결정 78) → {snapshot:{ids, periods}, periods:{ruleId:[{from, to}]}, changed}
function outAutoSinceNext_(snapshot, currentTypes, nowIso, defaultTypes)   // (R9) → {snapshot:{types, since, widened}, since, widened, changed}
function outDismissalGate_(violations, notes, changes, studentId, termId, ymd, opts)   // opts = outLevel_과 같음
        // (R9) → {count, level, triggerOutId, meetingNote:{id,date,teacher_email}|null, alreadyLeft, ok, reason:''|'퇴실 대상 아님'|'면담 기록 필요'|'이미 퇴실'}
function outTermsNow_(terms, ymd)   // (R35, 결정 109) → {cur, prev} — cur = getCurrentTerm_과 같은 규칙, prev = cur 안의 날일 때 바로 앞 기간 하나
function outCarryOver_(terms, violationsByTerm, notes, changes, studentId, ymd, opts)
        // (R35) → {termId, carried, curTermId, prevTermId, gate, gates:{cur, prev}, dismissUntil}
function outMeetingTeacher_(enrollments, studentId, curTermId, prevTermId)   // (R35, 결정 108·109) → {email, termId}

// src/rules/MealRules.gs
function mealEffectiveDate_(kind, requestedAt, opts)
        // kind 'start'|'to_general'|'stop'|'with_dorm_entry'|'on_leave'|'initial'(R6 추가)
        // opts = {cutoff:'11:30', entryDate, leaveDate} → {date, rule}
function mealChangeKind_(item, fromValue, toValue)
        // → 'none'|'initial'|'start'|'to_general'|'stop'. fromValue = 새 행 적용일에 실제로 적용되는 값(R6)
function mealPlanChange_(changes, studentId, item, toValue, requestedAt, opts)   // F7 신청 하나의 계획(R6 추가)
        // opts = {cutoff, leaveDate, today(필수), effectiveDate, effectiveRule:'manual'|'entry_date'(R10), entry(재입실일 경계, Y),
        //         vacation(item '중식'이면 필수: 그 방학 terms 행, R19)}
        //   → {kind, date, rule, autoDate(R10), from, blocked, superseded, supersededBy:[id], toCancel:[…], followUps:[…], warnings:[]}
function mealPendingToCancel_(changes, studentId, item, effectiveDate, opts)     // 새 행이 덮어야 할 행(R6 추가)
        // opts = {source:'F7'|'F6', requestedAt, newValue} → [{id, effective_date, value}]
function lunchOn_(changes, studentId, ymd, opts)   // (결정 79 후속) 그날 중식 값 '실시'|'미실시'|'', opts = {vacation, cutoff}
function mealCountsOn_(students, enrollments, changes, termId, ymd, prevTermId, vacation, opts)
        // (R12, vacation·lunch R19) → {groups:{'여1':{hall, dorm, nonDorm, breakfast, lunch, hallDinner, generalDinner}, …, '여 합계','남 합계','1학년'…'전체'},
        //    afterLeaveHallDinner, unknownGroup:[studentId], warnings}

// src/rules/TimetableRules.gs (R23, F9) — DateRules·AttendanceRules(parseBlockSpec_·formatBlockSpec_)를 부른다
function ttSubmitWindow_(today, cfg)            // cfg = {startDay, endDay}(settings timetable.submit_*) → {open, month(적용월), start, end, reason}
function ttValidateEntries_(entries)            // [{weekday, blocks, code}] → {ok, errors:[], rows:[{weekday, blocks(정규 표기), code}]}
function ttMonthState_(rows, studentId, month)  // → {status:''|'제출'|'동의'|'확정'|'반려'|'혼합', rows(살아 있는 행), returnedBy:''|'학부모'|'담당교사', enteredBy:''|'학생'|'담당교사'}
function ttTransition_(rows, studentId, month, action, ctx)
        // action 'submit'|'withdraw'|'agree'|'unagree'|'confirm'|'unconfirm'|'parentReturn'|'teacherReturn'|'teacherEnter'(R24), ctx = {now, entries, window, reason}
        // → {ok, reason, add:[fixed_schedules 행(id 없음)], update:[{id, set}], cancel:[id], warnings, returned:{by, reason}|null}
function ttCopyPrevious_(rows, studentId, month) // [지난달 시간표 그대로 가져오기] → {entries(제출 초안), fromMonth:'yyyy-MM'|''}
function ttMonthSlots_(month, ctx)            // (R34) ctx = {terms, blocks, defaults, fallbackType} → {slots:{요일:[{seq, start, end}]}, mixed, changeDate, notice}
function ttMissing_(rows, studentIds, month)    // → 그 달 살아 있는 행이 없거나 반려인 학생 id

// src/rules/Stage6Rules.gs (R24, 6단계 공개 판정표 — 결정 89~97) — DateRules·AttendanceRules(attTypeBase_)를 부른다
function s6Visible_(viewer, kind, row, opts)   // viewer = {role:'admin'|'assigned'|'homeroom'|'student'|'parent'|'none', isSelf, isChild}, opts = {isLatest} → 보여 줄 칸 이름 배열
function s6ParentFields_(row, kind)            // → 학부모 공개 칸 배열(기본 [])
function s6Pick_(row, fields, opts)            // → 그 칸만 담은 객체(가상 칸 teacher_name = opts.teacherName) 또는 null
function s6CanWrite_(viewer, action, ctx)      // ctx = {active} → {ok, reason}
function s6RoleForRow_(enrollments, email, studentId, termId, base)   // base = {role, isSelf, isChild, hallTeacher, nowTermId} → 기록 한 건의 viewer(결정 97·104)
function s6TimelineView_(sources, studentId, ctx)   // ctx = {terms, enrollments, base, email, names, today} → {groups:[{termId, termName, teacherEmail, teacherName, now, role, items:[{at, kind, title, detail, tags, ref}]}], chips, empty}
function s6TermOf_(terms, ymd)                 // 날짜가 속한 운영 기간 id 또는 ''
function s6AttendanceText_(totals)            // attResultTotals_ 결과 → '출석 n일 · 지각 n · 조퇴 n · 결석 n'(+ 학원·가정 일수)

// src/rules/CounselRules.gs (R24, F17 상담 신청·상담일지 6단계 칸) — Stage6Rules를 부른다
function counselRequestCheck_(input, today, existing)   // input = {studentId, dates, topic, memo} → {row, errors}
function counselRequestNext_(request, action, actor, input, today)   // action 'confirm'|'reject'|'complete'|'cancel' → {patch, errors}
function counselNoteCheck_(input, opts)        // 6단계 칸만 → {patch:{agreement, agreement_to_parent, profile_version, request_id}, errors, warnings}
function counselView_(note, viewer, opts)      // → 판정표 칸만 담은 객체 또는 null
function counselRequestsToClose_(requests, changes, today)   // 퇴실로 닫을 열린 신청 → [{id, studentId, patch:{status:'취소', cancel_reason:'퇴실'}}](결정 105)

// src/rules/CareerRules.gs (R25, F15 — 결정 89·92·98·99) — Stage6Rules·StatusRules를 부른다
function careerProfileCheck_(input)            // → {row:{hopes(JSON), targets(JSON), interests, strengths, concerns}, errors}
function careerNextVersion_(profiles, studentId)   // 취소 행까지 센 max + 1
function careerLatest_(profiles, studentId, opts)  // opts = {termId, asOf} → 살아 있는 가장 큰 버전 행 또는 null
function careerNextParentFields_(profiles, studentId)   // 새 버전 공개 항목 초기값(이어받기)
function careerPublishPlan_(current, request)  // request = {fields:{항목:bool}} → {patch:{parent_fields}, added, removed, notice, errors}
function careerMissing_(enrollments, changes, profiles, term, today, opts)   // term = {id, career_due}, opts = {graceDays} → [{studentId, since, lastSubmittedAt}]
function coursePlanCheck_(curriculum, entryYear, selections, existing)       // → {rows, errors, warnings}
function coursePlanDiff_(existing, studentId, rows, termId)   // → {toAdd, toCancel:[id], same}
function coursePlanConfirm_(existing, studentId, ids, teacherEmail, now)     // → {patches:[{id, patch}], errors}
function careerCourseName_(name, nameMap)      // 과목 이름 맞추기(course_name_map.csv)
function courseRecsFor_(recs, targets, opts)   // opts = {baseYear, nameMap} → [{university, unit, target, match, core, recommended, baseYear, sourceTitle, sourceUrl, note}]
function careerDroppedPicks_(plans, curriculum)   // 편제에서 빠진 과목을 고른 이수 계획 줄 → [{studentId, planId, entryYear, grade, semester, choiceGroup, course}]
function coursePlanPendingCount_(plans, studentIds)   // → {count, studentIds} 확인을 기다리는(state 계획) 담당 학생
function curriculumSavePlan_(kind, existing, newRows)   // kind 'curriculum'|'recommendations' → {ok, errors, warnings, keys, add, changed:[{before, after}], removed, same, toAppend, toCancel:[{id, why}], counts}
function careerDropWarnings_(removedRows, plans)   // 빠지는 편제 줄 → [{entryYear, grade, semester, choiceGroup, course, students}]

// src/rules/InquiryRules.gs (R26, F16 — 결정 93·100) — Stage6Rules·StatusRules를 부른다
function inquiryParse_(text, opts)             // opts = {accountName, maxBytes, maxRecords} → {meta, records:[요약], nameMismatch, errors, warnings}
function inquiryRecordOf_(r)                   // 파일 속 기록 한 건 → 요약(파일 모양 가정은 이 한 곳)
function inquiryMergePlan_(existing, parsed, studentId, fileId, termId)   // → {toAppend, toUpdate:[{id, patch:{liked}}], same, conflicts:[{sourceId, why}]}
function inquiryProgressCheck_(input)          // {progress, resultLink, memo} → {patch, errors}
function inquiryCleanupTargets_(records, changes, today, opts)    // opts = {years} → [{id, studentId, fileId, leaveDate, since}]

// src/rules/SettingRules.gs (R32, 8단계 C54 관리자 설정 화면) — DateRules(hmNorm_·ruleNowText_)·AttendanceRules(attTypeBase_)를 부른다
function settingSpec_(key)                     // → {key, group, label, kind, def, from?, pair?, editable?, help} 또는 null
function settingChoices_(key, ctx)             // subset·pairs 키의 고를 수 있는 값 → [{value, label}], 그 밖 []
function settingList_(current)                 // current = {키: 지금 값} → [{group, items:[{key, label, help, kind, editable, def, value, isDefault}]}] 묶음 순서
function settingCheck_(key, value, ctx)        // ctx = {settings:{키: 지금 값}, used:{이름: 건수}, dayTypes} → {ok, value(다듬은 값), errors, warnings}

// src/rules/UserRules.gs (R32, 8단계 C55 교사 계정 화면)
function userCheck_(input, existing, ctx)      // input = {id?, email, name, roles, homeroomClass}, ctx = {selfEmail, counts} → {ok, row:{email, name, roles, homeroom_class}, errors, warnings}
function userActiveCheck_(userId, active, existing, ctx)   // 끄기·켜기 → {ok, patch:{active}, errors, warnings}
function userGuard_(before, next, users, ctx)  // next = {roles, active}, ctx.counts = {assignedStudents, dutyLeft} → {errors, warnings}
function userActive_(v)                        // Auth.gs isTruthy_와 같은 값
function userClass_(v)                         // 담임 반 '1 - 03' → '1-3', 틀리면 ''
```

## 동작 메모(R1, 2026-11-06)

**DateRules**
- `ymd…`·`hm…`·`isoLocalSplit_`은 잘못된 날짜·시각을 받거나 결과가 `yyyy-MM-dd` 범위를 벗어나면 조용히 넘기지 않고 `Error`를 던진다(공통 헬퍼 `ruleStr_`·`ruleIso_`·`ruleRowLive_`·`hmNorm_`은 던지지 않는다). 화면 입력 검사는 `ymdIsValid_`·`hmIsValid_`로 먼저 한다.
- `ymdRange_(from, to, maxDays)`: from이 to보다 늦으면 빈 배열, 날 수가 `maxDays`(기본 366)를 넘으면 Error. `maxDays`는 1 이상의 정수만(NaN·문자열이면 Error — 설정값이 비어 검사가 꺼지지 않게).
- `isoLocalSplit_`: `'yyyy-MM-ddTHH:mm:ss'`, `'yyyy-MM-ddTHH:mm'`, `'yyyy-MM-dd HH:mm:ss'`를 받는다. `Z`·`+09:00`이 붙은 값은 거부한다(KST 벽시계 값만). `min`은 초를 버린 분이라 11:29:59 → 689, 11:30:00 → 690. 마감 비교는 `min >= hmToMin_('11:30')`.
- `hmIsValid_`·`hmToMin_`은 엄격한 `'HH:mm'`만 받는다. 시트 값을 읽을 때의 너그러운 해석은 `hmNorm_`(DateRules, R7)이 한다: `'9:00'`·`'21:30:00'` → `'HH:mm'`, 빈칸 `''`, 시각이 아니면 `null`(던지지 않음).
- `ruleRowLive_`: status 빈칸·`'유효'`인 행(status_changes·violations처럼 유효·취소를 쓰는 탭).

**ScheduleRules**
- 시트 행은 `readAll_`이 돌려주는 문자열 그대로 받는다. `status`가 `'취소'`(앞뒤 공백 무시)인 행은 모두 무시한다.
- **CODING(C2) 주의:** `blocks.start/end`, `day_schedules.start/end/date` 열은 시트에서 **일반 텍스트(@) 서식**이어야 한다. 시각 서식이면 `getValues()`가 Date를 주고 `cellToString_`이 `'1899-12-30'`으로 바꿔 시각을 잃는다(규칙 함수는 그 행을 건너뛰고 경고한다).
- 시각 열은 `'HH:mm'`과 함께 `'H:mm'`(`9:00`), 초가 00인 `'HH:mm:ss'`(`21:30:00`)도 읽는다. 결과는 늘 `'HH:mm'`.
- `pickDaySchedule_`: 같은 날짜가 여럿이면 `updated_at`이 가장 늦은 행, 같으면 시트에서 더 아래 행.
- `resolveDayPlan_(ymd, src)`:
  - `daySchedule`이 취소 행이면 무시, 다른 날짜 행이면 무시하고 경고.
  - `dayType` = 날짜별 일정의 `day_type` → 없으면 `baseDayType_`.
  - `start`·`end` = 날짜별 일정 값 → `defaults[dayType]` → 블록의 처음 시작·가장 늦은 끝. 기본 유형(mon_thu·fri·sat·sun)인데 `defaults`가 없어 블록 시각을 쓰면 경고. **C7은 `defaults`에 네 유형을 모두 넣는다**(금요일은 `study.fri.*`, 결정 23 ⑦ 18:30).
  - 시작 `'24:00'`은 잘못된 값(블록 시작과 같은 규칙), 종료 `'24:00'`은 허용.
  - 블록 = `term_type`·`day_type`이 맞고 취소되지 않은 행을 **시작 시각 순**으로. 같은 `seq`가 둘 이상이면 `updated_at` 최신 1행(경고). `seq`는 1부터 다시 매긴다. 남은 블록끼리 시간이 겹치면 그대로 내보내되 경고.
  - **종료 시각 이후에 시작하는 블록(시작 ≥ 종료)은 뺀다**(stage1 4절 d). 22–24 블록은 종료 22:00이면 빠지고, 22:01·23:00이면 남는다. 블록 시각 자체는 자르지 않는다(`key`는 원래 `'HH:mm-HH:mm'`).
  - 시작 시각 변경은 블록에 영향이 없다.
  - ASSUMPTION: `termType === '방학'`인데 그 요일 유형의 방학 블록(취소 제외)이 없으면 같은 요일 유형의 학기 블록을 쓴다. 방학 행이 있었는데 모두 잘못된 행이라 학기 블록을 쓴 경우에만 경고한다.
  - 운영 안 하는 날: `operating:false`, `blocks:[]`, `memo`는 그대로, 시작·종료 경고는 내지 않는다.
  - **결정 112(R36):** `termType === '방학'`이고 그 요일 유형(휴일·특별 유형 포함)의 쓸 수 있는 방학 블록이 있으면 `defaults`(학기 값)를 건너뛴다 — `start`·`end` = 날짜별 일정 값 → 방학 블록의 처음 시작·가장 늦은 끝, `'기본 자습 시각이 없어…'` 경고 없음. 날짜별 일정의 시각은 지금처럼 가장 앞선다(종료를 당기면 그 뒤 블록이 빠짐). 방학 블록이 없어 학기 블록을 빌려 쓰는 날은 지금 그대로 `defaults`. 학기 날짜와 방학 블록이 없는 방학 날짜의 결과는 바뀌지 않는다(`tests/rules/fixtures/day_plan_golden.txt` 810가지 고정).
  - **방학 블록은 방학마다 따로(결정 113):** `termType '방학'`이면 `blocks.term_id`가 `src.termId`와 같은 행만 쓴다. 다른 방학의 블록은 없는 것으로 보고 학기 블록을 빌린다. 학기 블록은 `term_id`를 보지 않는다
  - `vacationBlockGaps_(terms, blocks, ymd)`: ymd에 진행 중이거나 60일 안에 시작하는 방학(`type '방학'`)마다 쓸 수 있는 방학 블록이 없는 요일 유형(그 날은 학기 블록·학기 시각을 빌려 씀). 살펴보는 유형 = 그 방학 날짜에 실제로 있는 기본 유형 + 학기 블록(취소 제외)에 있는 다른 유형(`holiday`·`exam` 등). ASSUMPTION: 다른 유형은 학기 블록이 있을 때만 알린다. 빠진 유형이 있는 방학만, 시작 순. 코딩B 관리자 안내용.
  - 잘못된 블록 행·시각은 건너뛰고 `warnings`에 적는다(출석부 생성이 멈추지 않게). 잘못된 날짜(`ymd`)만 Error. 운영하는 날인데 `blocks`가 비면 `'블록이 없습니다'` 경고가 있다 — C7은 이때 렌더러를 부르지 말고 경고를 보여 준다.
  - `label` = 블록 행의 `label`, 비어 있으면 정각은 분을 뺀 두 자리 표기(`'18–20'`, `'09–12'`, `'14–15:30'`, 줄표 `–`).
- `schedOperatingValue_`: 운영 = 빈칸·`TRUE`·`Y`·`YES`·`O`·`1`·`예`·`운영`. 운영 안 함 = `FALSE`·`N`·`NO`·`X`·`×`·`0`·`OFF`·`아니오`·`아니요`·`미운영`·`운영 안 함`·`운영X`·`휴무`·`휴일`(대소문자·공백 무시). ASSUMPTION: 둘 다 아닌 값(오타)은 **운영 안 함**으로 보고 `resolveDayPlan_`이 경고한다(잘못된 출석부가 조용히 인쇄되는 것보다 눈에 띄게). C4 화면은 `FALSE`/빈칸으로 쓰면 된다.
- `validateBlocks_`: 취소 행은 건너뛴다. 행마다 `term_type`(학기·방학)·`day_type`(빈칸 불가)·순서(1 이상 정수)·시각 형식(시작은 24:00 불가, 끝은 24:00 허용)·시작<끝. `(term_type, day_type)` 묶음 안에서 같은 순서 중복·시간 겹침(맞닿음은 허용)·순서 번호와 시각 순서 불일치. 순서가 잘못된 행도 시각이 맞으면 겹침 검사에 넣는다.
- 규칙 파일끼리는 함수만 부른다(ScheduleRules → DateRules). 전역 값은 공유하지 않는다. 테스트는 `loadGs(['src/rules/DateRules.gs', 'src/rules/ScheduleRules.gs'])`처럼 함께 올린다.

## 동작 메모(R2, 2026-11-06)

값 글자는 `docs/contracts/vocabulary.md`를 따른다.

**StatusRules**
- `statusOn_`: 같은 학생·item에서 status `유효`(빈칸도 유효로 봄)인 행만, `effective_date <= ymd` 중 가장 늦은 적용일. 같은 적용일이면 `requested_at`이 늦은 행 → `created_at`이 늦은 행 → 시트에서 아래 행. 일시는 `'yyyy-MM-dd HH:mm:ss'`(공백)도 `T` 형식과 같은 순서로 비교한다. `취소`·`요청` 등 다른 status와 날짜 형식이 아닌 적용일은 무시.
- `isActiveOn_`: 등록 행이 있고 학사 `입실`. 기간 날짜 범위 확인은 부르는 쪽이 한다. ASSUMPTION(결정 23 ①): 퇴실 적용일 당일부터 학사생이 아니다.
- `assignmentOn_`: 기간·좌석이 같고 status가 `취소`가 아니며 `valid_from <= ymd <= valid_to`(빈칸 = 기간 전체). 여럿이면 날짜를 좁힌 배정(방학 날짜별 자리표) → `valid_from`이 늦은 것 → `updated_at`이 늦은 것.
- `seatMapOn_`: `bySeat`에는 kind `좌석`이고 취소되지 않은 좌석만. 사유: 배정 없음 `미배정`, 그날 학사 `퇴실` `퇴실`, 이 기간 등록이 없거나 아직 입실 전 `미입실`. 셋 다 공석(`vacant:true`)이고 출석부에는 "공석"으로만 쓴다(sheet-model). 한 학생이 그날 두 자리면 위 우선순위로 하나만 쓰고 경고. `unseated`는 등록 행 순서(정렬은 C7이 학년 → 이름으로).
- `carryOverEnrollments_`: 새 기간이 `학기`일 때만. 직전 학기 = 시작일이 새 기간보다 앞인 `학기` 중 가장 늦은 것(방학은 건너뜀). 새 기간 시작일에 학사 `입실`인 학생만, 이미 새 기간에 등록된 학생은 뺀다(두 번 눌러도 중복 없음). 결과에는 id가 없고 `from_enrollment_id`가 있다. ASSUMPTION: 학년도가 바뀌어도 학년으로 거르지 않는다(졸업생은 명단 업로드의 퇴실 후보로).

**RosterRules**
- 표 나누기(TSV·CSV, 따옴표)는 C3가 한다. 규칙 함수는 2차원 배열을 받는다. 첫 줄은 머리글(`rosterColumns_()` 순서 그대로, BOM·앞뒤 공백·끝 빈칸 허용). 빈 줄은 건너뛰고 `line`은 원래 줄 번호(머리글 = 1).
- O/X: `O ○ 〇 ◯ Ｏ Y YES TRUE` / `X × Ｘ ✕ N NO FALSE`(대소문자 무시). **숫자 0·1은 오류**(글자 O 대신 숫자 0을 친 것을 X로 읽지 않게). 석식: `학사`·`학사 석식` / `일반`·`일반 석식` / `미실시`·`X`.
- 오류(저장 안 함): 형식, 학번·학생 계정 중복(두 줄 모두). 경고: 학번과 학년·반·번호 불일치, 학생 계정·담당교사 빈칸. 통학구분 빈칸은 `일반`, end_type은 `23:50`(ASSUMPTION 4절 h).
- `diffRoster_`:
  - 새 학생은 `ref: 'new:학번'`. `createEnrollments`·`createChanges`의 `student_id`에도 같은 ref가 들어가므로 C3가 새 id로 바꿔 넣는다.
  - 학생 찾기: ① 학생 계정 ② 학번(다른 줄이 계정으로 잡은 학생은 뺌). 학번은 학년도마다 다시 쓰이므로 **학번이 같아도 계정이 서로 다르거나 이름이 다르면 새 학생**(경고). ambiguous(아무것도 만들지 않음)는 학번·이름이 같은데 학년이 다를 때, 같은 학번·이름이 여럿일 때, 명단 두 줄이 같은 학생을 가리킬 때.
  - ASSUMPTION: **상태는 그 항목 기록이 아직 없을 때만 만든다(초기값).** 이미 기록이 있고 명단과 다르면 바꾸지 않고 경고 — 학기 중 변경은 F6·F7(급식 적용일 규칙)로 한다. 그래서 같은 파일을 언제 다시 올려도 상태 변경 0건이다. `ymd`는 보통 기간 시작일, 학기 중 신규 학생을 올리면 그날.
  - 기존 등록의 `end_type`은 바꾸지 않는다. 학생 계정이 비어 있는 명단 줄은 있는 계정을 지우지 않는다.
  - 경고: 담당교사가 users에 없거나 비활성, 학번 재사용으로 새 학생을 만듦, 바뀐 학번이 다른 학생 기록과 겹침, 계정 없는 기존 학생과 이름·성별이 같은 새 학생(학년이 올라간 학생을 잇지 못했을 수 있음).
  - `leavingCandidates`: 이 기간 등록이 있고 ymd에 학사생인데 명단에 없는 학생(ambiguous 후보는 뺌). 표시만 한다.

## 동작 메모(R3, 2026-11-06)

**AttendanceRules**
- 블록 표기: `'ALL'`(대소문자·공백 무시) 또는 `'HH:mm-HH:mm;…'`. "15:00부터 귀가" = `'15:00-24:00'`. 한 자리 시(`9:00`)·`–`·`~`도 읽는다. `parseBlockSpec_`은 범위를 시작 순으로 정렬하고 겹치거나 맞닿은 범위를 합친다. 잘못된 조각은 `errors`에 적고 뺀다(C5 입력 화면은 `errors`가 있으면 저장을 막는다). 저장은 `formatBlockSpec_(parseBlockSpec_(입력))`으로 정규 표기를 쓴다.
- `blockSpecCovers_`: 겹치면 true, 맞닿기만 하면(18:00-20:00 / 20:00-22:00) false. 잘못된 표기는 false.
- `effectiveFixedRows_`(결정 31·84): 적용월 ≤ 그날의 달 중 **그날 살아 있던 확정 행이 있고 `제출`·`동의` 행이 남아 있지 않은 가장 최근 달**의 그 행 중 `학`·`가`. 그날 살아 있던 확정 행(R24) = `attFixedStart_(행) ≤ 그날`이고, `확정`이거나 `취소`인데 확정된 적이 있고(`teacher_confirmed_at`) 취소한 날(`updated_at`의 날짜) > 그날. `attFixedStart_` = 적용월 1일, 단 담당교사 대신 입력 행(`parent_agreed_at` 빈칸·`teacher_confirmed_at` 있음)은 1일과 입력한 날 중 늦은 날. 그 달이 `없음` 행뿐이면 `[]`(앞 달 시간표가 이어지지 않는다). 확정 행이 있는 달이 없으면 `[]`. 한 달의 일부만 확정된 동안은 앞 달을 유지한다(ASSUMPTION, R3). 요일은 `resolveCell_`이 고른다.
- `resolveCell_` 우선순위: 확정 특이사항(EXC) > 확정 고정 일정 `학`·`가`(FIXED) > 23:00 종료(END) > 빈칸(NONE). 특이사항 `요청`·`취소`, 고정 일정 `제출`·`동의`·`반려`·`취소`는 무시.
  - EXC가 여럿이면 가장 최근 확정(`confirmed_at` → `updated_at` → 나중 행) 1건의 약어 + `' 외 N'`, `more = N`, `exceptionId` = 그 건(가정 c).
  - 약어: `opts.typeShort`(설정 `exception.type_short`, 없으면 sheet-model 기본표). 행의 유형 그대로 찾고, 없으면 **양쪽(행의 유형과 약어표 키) 모두 끝의 괄호 설명을 뗀 이름끼리** 비교하고(관리자가 괄호 설명을 고쳐도 옛 행이 약어로 나오게), 그래도 없으면 괄호를 뗀 이름을 그대로 쓴다.
  - FIXED가 여럿이면 `teacher_confirmed_at` → `updated_at` 최신.
  - END: `endType`(`'23:00:00'`도 읽음) `=== opts.endTime`(기본 `'23:00'`), `dayType`이 `opts.endTypeDayTypes`(기본 `['mon_thu']`, 항목 앞뒤 공백 무시)에 있음, 마지막 블록, **그 블록과 그날 종료(`dayEnd`)가 모두 종료 시각보다 늦게 끝남**. ASSUMPTION: 날짜별 종료를 23:00 이하로 당긴 날(22:00·22:30·23:00)은 모두 그 시각에 귀가하므로 표시하지 않는다. ASSUMPTION: 특별 요일 유형(`exam` 등)으로 바꾼 날은 실제 달력 요일의 기본 유형으로 판정한다(목요일 exam → 표시, 금요일 exam → 표시 안 함). 휴일(`holiday`, 결정 72 보충 R21)은 특별 유형이 아니라 그 자체가 기본 유형이다: 목요일 휴일도 `mon_thu`로 보지 않으므로 `endTypeDayTypes`에 `holiday`가 없으면 END가 없다. 휴일 칸은 `blocks`의 `day_type 'holiday'` 블록(오전 토요일 칸·오후·저녁 일요일 칸, C24가 기본값을 채움)을 `resolveDayPlan_`이 그대로 쓴다.
- `resolveStudentDay_`: 운영 안 하는 날은 `[]`. `exceptions`는 `date === plan.date`인 행만 쓴다(**날짜가 빈 행은 쓰지 않는다** — 빈 날짜 하나가 모든 날에 찍히지 않게). `plan.end`를 `dayEnd`로 넘긴다. `fixedRows`는 `effectiveFixedRows_` 결과를 넘긴다. 고정 일정 요일은 요일 유형이 아니라 **실제 달력 요일**(`ymdWeekdayKo_`). C7은 결과에서 `seq·code·text`만 sheet-model `marks`로 옮긴다.
- **R22 F11 출결 결과 정리 격자(학생 × 날짜):** 결과는 새 탭 없이 **확정 사전 특이사항 행**으로 저장한다(총괄 전제 — 출결 담당이 종이 출석부의 ×·△·조를 보고 유형을 골라 확정으로 넣는다. 미인정 유형은 지금처럼 자동 1OUT이 붙는다).
  - `attResultTable_()`·`attResultKind_(type)`: 결과 유형은 **상수 대응표**(총괄 답 ④, 유형 이름 = 괄호 설명을 뗀 `attTypeBase_` 기준): `병결`·`미인정결석` → 결석 `×`, `병지각`·`미인정지각` → 지각 `△`, `병조퇴`·`미인정조퇴` → 조퇴 `조`, `미인정…`은 미인정. 그 밖(가정사유·학원·학사 외/내 프로그램·기타·모르는 유형)은 `null` — 격자 결과 선택지에는 없다(총괄 답 ④). **결정 81: 그래도 빠진 일은 누적에 인정으로 센다**(OUT은 생기지 않음). 고정 일정 '학'·'가'는 특이사항이 아니라 결석·지각·조퇴로 세지 않고 학습량의 빠진 시간에만 든다. 종류는 `attResultByBlocks_`(그날 블록 모두 → 결석, 첫 블록은 덮고 마지막은 아님 → 지각, 마지막은 덮고 첫 블록은 아님 → 조퇴, 가운데만·처음과 끝만 → `''` — 종류로는 세지 않고 학습량에 빠진 블록으로 남는다, 블록이 없는 날은 `ALL`만 결석). settings `exception.types`에서 이 여섯 이름을 바꾸면 결과로 읽히지 않는다(시험이 DEFAULT_SETTINGS 11개 유형을 대조한다).
  - `attResultChoices_(types)`: 설정 유형 목록 중 결과 유형만, 설정 순서대로 — 격자 결과 선택지.
  - `attGridCell_(plan, s, opts)`: `marks` = `resolveStudentDay_`(출석부 칸과 **같은 판정·우선순위**: 사전 특이사항 → 고정 일정 '학'·'가' → 23:00 종료)에서 `seq·code·text`. `results` = 그날 확정 특이사항(결과 유형은 그 종류·인정 여부, 그 밖은 인정 + 덮은 블록의 종류)을 **종류마다 하루 1번**(ASSUMPTION — 여러 블록·여러 행의 미인정지각도 지각 1회). 결석이 있으면 그날은 결석 하나만, 지각과 조퇴는 같은 날 둘 다 셀 수 있다. 한 종류에 인정·미인정이 섞이면 미인정(ASSUMPTION — 엄한 쪽). 기호 결석 `×`·지각 `△`·조퇴 `조`. 운영 안 하는 날은 `marks`·`results`가 비고 그날 확정 특이사항이 있으면 경고(세지 않는다, ASSUMPTION).
  - `study`(학습량, 선생님 지시): 그날 블록마다 `marks` 판정으로 — 사전 특이사항(EXC)·고정 일정 '학'·'가'(FIXED) 블록은 빠진 블록(ASSUMPTION: 블록 일부만 덮어도 그 블록 전체), 빈칸·23:00 종료(END)는 공부. `{blocks, studiedBlocks, minutes, studiedMinutes, missed:[{seq, code, text(칸 글자), minutes}]}`. **`minutes`(전체) = 그 학생이 있어야 하는 시간**(총괄 결정): 23:00 종료 학생의 마지막 블록(특이사항·고정 일정을 뺀 칸 판정이 END인 블록)은 `opts.endTime`(기본 23:00)까지만(그 뒤에 시작하면 0분) — 빠진 블록이어도 같다. 그래서 늘 `studiedMinutes` + `missed` 분 합 = `minutes`(시험이 불변식으로 지킨다). 운영 안 하는 날은 모두 0.
  - `attResultTotals_(cells)`: 한 학생의 칸 목록(날짜 범위·기간은 부르는 쪽이 고른다)의 누적, 결석·지각·조퇴는 칸마다 종류당 1. `학습량` = 운영한 날 수(`days`)와 블록·분 합, `missedMinutes` = 빠진 까닭(칸 글자 — '가정'·'학원'·'학'·'가'·'무지' 등)별 분. `missedDays`(R28) = 그 까닭으로 빠진 블록이 하루에 한 번이라도 든 날 수(타임라인 출결 요약의 학원·가정 일수, 총괄 확정 — 기존 칸은 그대로).
  - `attResultGroupId_(sid, ymd)` = `'F11:<sid>:<ymd>'`: 격자로 쓴 결과 행의 `group_id`. 같은 학생·같은 날 = 한 묶음(하루 1OUT, 총괄 답 ①, 결정 22), 날짜가 다르면 다른 묶음. 빈 학생·잘못된 날짜는 Error.
  - `attResultReplaces_(exceptions, sid, ymd, blocks, keepIds)`: 결과를 저장할 때 대체(취소)할 행 id — 같은 학생·같은 날의 살아 있는(`요청`·`확정`) 행 중 블록이 결과 블록과 **겹치는** 것(총괄 답 ⑤). 겹치지 않는 부분 특이사항은 둘 다 둔다. `ALL`은 무엇과도 겹치고, 맞닿기만 하면 겹치지 않는다(`blockSpecCovers_`와 같음). `keepIds`는 빼고 본다. 결과 블록 표기가 틀리면 Error.
  - `attGridWritable_(term, ymd, today, graceDays)` → `{ok, reason}`: 칸 날짜가 그 기간 안이고 오늘 이전(아직 오지 않은 날은 거부)이며, 오늘 ≤ 기간 종료일 + `graceDays`(기본 14, 총괄 답 — 끝난 기간은 종료 후 14일까지 격자 저장 허용). 음수·소수 `graceDays`는 Error.
  - 저장 쪽(C33): 날짜마다 `resolveDayPlan_` 한 번, 학생마다 `effectiveFixedRows_` → `attGridCell_`. 출석(○)은 따로 저장하지 않는다(결과가 없는 운영일 = 출석). 결과 입력은 지금 F1 저장(`saveException`·`confirmException`)을 그대로 쓴다.

## 동작 메모(R5, 2026-11-07, 총괄 검토 3차 반영)

**OutRules** — violations 탭(`violations_<기간>`)은 2단계 F4에서 만든다. 이 함수는 아무것도 쓰지 않는다. 값 글자는 vocabulary.md violations 절. `tests/rules/out_oracle.test.js`가 단순한 오라클 모델과 무작위 시험(시드 고정 300가지)으로 비교한다.
- **입력 범위:** `exceptions`·`violations`는 **그 기간의 모든 행**. 일부만 넘기면 넘기지 않은 특이사항에 연결된 자동 OUT이 `'[자동] 연결된 특이사항이 없습니다'`로 취소된다. 한 학생만 맞추려면 기간 전체 행을 넘기고 `opts.studentIds`로 좁힌다. `opts.studentIds`는 F1 확정 시 한 학생만 맞출 때 사용한다(2단계).
- **전제:** 특이사항 행의 `student_id`·`term_id`·`date`는 저장 뒤 바뀌지 않는다(vocabulary.md). 바뀌어도 견디지만, `term_id`가 바뀌면 두 기간의 실행이 서로 취소·생성을 되풀이할 수 있다.
- **단위:** `per:'group'`(기본, 결정 22 "입력 1건 = 1OUT")이면 (학생, group_id) 묶음, group_id가 비면 행 하나. `per:'row'`면 행마다.
- **자격 행:** `확정` + 날짜가 달력에 있음(`ymdIsValid_`) + 유형이 `autoTypes`(괄호 설명을 떼고 비교, 비거나 빈 항목뿐이면 기본 3종) + 그 유형이 `opts.autoTypeSince`에 있으면 `confirmed_at >=` 그 시각.
- **설정 변경은 앞으로만(총괄 결정):** 설정 `exception.auto_out_types`를 넓혀 새로 자동 대상이 된 유형은 `autoTypeSince[유형]` = 그 유형을 마지막으로 넓힌 시각으로 넘긴다 — **`outAutoSinceNext_`(R9)의 결과 `since`**(설정 행 `updated_at`은 다른 칸을 고쳐도 바뀌므로 쓰지 않는다, followups R5-2) — 그 전에 확정된 특이사항에는 소급해 OUT을 만들지 않는다. **처음부터 자동 대상이던 유형은 넣지 않는다**(그래서 `[자동]` 취소됐다가 다시 확정된 특이사항의 OUT은 돌아온다). 좁힐 때는 아래 "만들 때 유형"으로 이미 있는 OUT이 유지된다. 2단계 F4 처음 연결 때 쌓인 특이사항을 한꺼번에 만들 때는 넘기지 않는다.
- **새로 만들기:** 살아 있는 자동 OUT이 없는 단위에 자격 행이 있으면. 대표 = 자격 행 중 날짜가 가장 이른 행(같으면 id 순). 초안: `source:'F1자동'`, `status:'유효'`, `source_exception_id` = 대표, `occurred_at` = 대표 날짜 + 첫 블록 시작(`parseBlockSpec_` 기준, `ALL`·잘못된 표기는 `00:00`) + `:00`, `entered_by` = 확정자(없으면 요청자), `detected_by` = `dutyByDate[날짜]`(배열은 쉼표, 없으면 빈칸), **`rule_name` = `ruleName + '(만들 때 유형)'`**, `memo` = `'사전 특이사항 자동: 유형'`(자격 행이 여러 날이면 `' 외 N일'`).
- **유지 행**(이미 있는 OUT 하나에 대해): 자격 행, 또는 확정·날짜 맞음이고 유형이 그 OUT의 `rule_name` 괄호 유형(만들 때 유형)과 같은 행(그 OUT의 `created_at` 이하에서 가장 늦은 넓힘 시각이 있으면 그 시각 이후 확정만 — OUT이 생긴 뒤 다시 넓힌 since로는 거르지 않는다, `created_at`이 비면 거르지 않는다). 유지 행이 있으면 OUT을 유지하고 두 번 실행해도 0건. **설정을 좁혔다가 다시 넓혀도 기존 OUT은 죽지 않는다(결정 40).** 그래서 `violations` 행은 `created_at`까지 넘긴다(필수). `autoTypeSince[유형]`에 넓힘 이력(배열, `outAutoSinceNext_`의 `widened`)을 주면 다시 넓힌 뒤에도 처음 넓히기 전에 확정된 행은 유지 행이 아니다. 한 시각(옛 모양)만 주면 지름길: 다시 넓히면 처음 넓히기 전에 확정된 같은 유형 행도 유지 행이 되어, 대표가 그쪽으로 옮겨질 수 있다(덜 죽일 뿐 거짓 취소는 없음). 새로 만들기(자격 행)는 늘 가장 최근 넓힘 기준.
  - `rule_name`은 vocabulary 형식일 때만 읽는다: 정확히 `ruleName + '(' + 유형 + ')'` — `ruleName` 바로 뒤의 `(`와 짝이 맞는 `)`가 마지막 글자(유형 안의 짝 맞는 괄호 허용). `'… (학부모 통화)'`처럼 덧붙였거나, 유형이 비었거나(`'( )'`), 통째로 괄호에 싸였으면(`'((x))'`) '알 수 없음'. 알 수 없으면 유지 행 = 자격 행만이고, 자격 행이 없어도 확정·날짜 맞는 행이 남아 있으면 **그대로 둔다**(유형으로 취소하지 않고, 대표를 비자동 행으로 옮기지도, 고치지도 않는다).
  - **대표 유지:** 지금 `source_exception_id` 행이 유지 행이면 대표를 옮기지 않는다. 아니면 유지 행 중 가장 이른 행.
- **취소**(`toCancel`, 사유는 `'[자동] '`으로 시작): 특이사항이 모두 취소됨, 확정 행이 없어짐(요청으로 돌아감), 유형이 자동 대상 밖으로 바뀜(만들 때 유형도 아님), 연결된 특이사항 행이 없음, 특이사항의 학생·기간이 바뀜(**바른 쪽에 다시 만든다 — 이때는 지금 설정·`autoTypeSince`와 상관없이**, 그렇게 다시 만든 OUT은 유지 판정에서도 since로 거르지 않는다 — 같은 단위에, 또는 이 사유로 취소된 자동 OUT이 가리키던 행의 묶음(학생 + group_id) 행이 든 단위에 — per를 group→row로 바꿔 대표가 옮겨 간 행의 단위에도 남게), 같은 단위의 두 번째 살아 있는 OUT.
- **고침**(`toUpdate`, 부르는 쪽은 `updateRecord_`로 저장 → audit_log에 전후 값). 사람이 고친 값은 덮지 않는다:
  - 대표가 바뀌거나 대표 날짜와 OUT 날짜가 다르면 `source_exception_id`·`occurred_at`. **특이사항 날짜가 원본** — 사람이 OUT 날짜를 고치면 날짜·시각 모두 생성값으로 되돌린다. 날짜가 같으면 사람이 고친 시각은 둔다(같은 대표·같은 날짜에서 블록만 바뀐 것도 고치지 않는다).
  - `detected_by`: 빈칸인데 그날 근무교사를 알게 되면 채운다. 날짜가 바뀌었고 지금 값이 옛 날짜의 근무교사(생성값)와 같으면 새 날짜 근무교사로, 모르면 빈칸으로. 그래서 `dutyByDate`에는 특이사항 날짜와 OUT들의 지금 `occurred_at` 날짜를 모두 넣는다.
  - `rule_name`: 생성값이고 대표 유형이 다른 자동 유형으로 바뀌었으면 새 유형으로(묶음 안 유형이 하나인 앱에서는 일어나지 않는다). `memo`는 사람 칸이라 고치지 않는다.
- 교사가 직접 입력한 OUT(`source`가 `F1자동`이 아님)은 건드리지 않는다.
- ASSUMPTION: 관리자가 직접 취소한 자동 OUT(`cancel_reason`이 `'[자동] '`으로 시작하지 않음)이 가리키던 특이사항 행, 또는 같은 묶음(**취소된 OUT의 학생** + group_id)의 행이 들어 있는 단위는, 그 OUT과 **학생·기간이 같으면** 다시 만들지 않는다(`per`를 바꿔도 같음).
- ASSUMPTION(결정 22 적용): 같은 학생·같은 날·겹치는 블록에 다른 묶음의 자동 유형 특이사항 두 건이 확정되면 OUT도 두 건(→ 퇴실 대상이 될 수 있다). C5는 저장·확정 때 겹침 경고 후 확인을 받는다(막지는 않음).
- `outLevel_`: 같은 학생·같은 `term_id`(학기마다 초기화)에서 status 빈칸·`유효`인 OUT 수(직접·자동 모두). 2 이상이면 `level:2`, `'퇴실 대상'`.
- **즉시 퇴실 항목(결정 69):** `opts.instantRuleIds`(violation_rules `id` 목록)에 `rule_id`가 있는 OUT 한 건은 **2로 센다** — `count`는 OUT 수의 합이라 그 한 건만으로 `level:2`. 취소된 OUT은 세지 않는다(다른 OUT과 같음). `outDismissalGate_`의 `triggerOutId`는 시간순으로 합이 처음 2가 되는 OUT(즉시 항목이면 그 한 건), 면담 날짜도 그 OUT 발생일 이후. opts를 주지 않으면 지금과 같다.
  - **설정 계약(코딩B):** `settings` 탭(시트 구조 변경 없음) 키 `out.instant_rule_ids`, 값 = 즉시 퇴실 항목의 violation_rules `id`를 쉼표로(빈칸·없음 = 즉시 항목 없음). 관리자 설정 화면에서 violation_rules 이름을 골라 id로 저장한다. OUT 단계를 보이는 곳(`Outs.gs` getOutContext·listOuts·saveOut 결과, `AutoOuts.gs` 단계 알림, `Counsel.gs`·`Outs.gs`의 `outDismissalGate_`)은 모두 이 값을 읽어 `{instantRuleIds}`로 넘긴다 — 한 곳만 넘기면 화면마다 단계가 달라진다. `rule_id`가 빈 OUT은 1로 센다. 자동 OUT(rule_id = R-AUTO 행)은 즉시 퇴실 항목으로 지정할 수 없어(`setOutInstantRule`이 거부) 늘 1이다.
  - **결정 78(R17 보충) — 지정한 뒤에 기록된 위반부터 2:** `opts.instantPeriods = {ruleId:[{from, to}]}`를 주면 `instantRuleIds`는 보지 않고, OUT 행 `created_at`이 그 항목의 지정 구간(`from ≤ created_at < to`, `to ''`면 지금까지) 안일 때만 2로 센다. 지정 전에 기록된 위반은 1 그대로, 지정을 풀면 그 뒤 기록은 1. ASSUMPTION: '기록된 시각' = `created_at`(발생 일시가 지정 전이어도 지정 뒤에 기록했으면 2), `created_at`이 비면 1.
  - `outInstantNext_(snapshot, currentIds, nowIso)`: `outAutoSinceNext_`와 같은 방식의 지정 이력. 새로 지정된 id는 `{from: now, to: ''}`, 풀린 id는 열린 구간의 `to = now`, 다시 지정하면 새 구간. 스냅숏이 없으면(처음·분실) 지금 지정된 id는 지금부터(소급하지 않음). 손으로 고친 모양은 틀린 구간을 버리고, 지정됐는데 열린 구간이 없으면 지금부터 열고, 풀렸는데 열린 구간은 닫는다(`changed:true` — 저장). 잘못된 nowIso는 Error.
  - **저장 쪽 계약(코딩B, #171 소급 연결을 바꿈):** 스크립트 속성 **`OUT_INSTANT_SINCE`**(JSON = `snapshot`, `AUTO_OUT_SINCE`처럼 백업 대상 `BAK_STATE_VALUES`에 넣는다)를 둔다. ① `setOutInstantRule`은 settings 값을 바꾼 **같은 락 안에서** `outInstantNext_(스냅숏, 새 id 목록, 지금)`을 부르고 `changed`면 속성에 쓴다. ② OUT 수를 세는 모든 곳(`vioOutOpts_`)은 `{instantPeriods: periods}`를 넘긴다 — 읽을 때도 `outInstantNext_(스냅숏, settings 값, 지금)`으로 맞춰(settings를 손으로 고친 경우) `changed`면 속성을 고친다(락 안에서). 모양이 틀린 속성(JSON 아님 등)은 없는 것(null)으로 본다. ③ `setOutInstantRule`의 `affected`는 지정 순간에는 늘 0이다(이미 기록된 OUT은 바뀌지 않음) — 확인 시트 문구를 '이번부터 기록되는 OUT부터 2OUT'으로 바꾼다.
  - ASSUMPTION(선생님 질문 후보): 설정은 **지금 값**으로 센다 — 이번 기간에 이미 있는 그 항목 OUT도 설정에 넣는 순간 2로 센다(소급). 자동 OUT 설정처럼 '넣은 뒤부터만'으로 하려면 저장 때 무게를 남길 칸이 필요하다(시트 구조 변경).
- 이 파일은 DateRules(`ymdIsValid_`·`ruleStr_`·`ruleIso_`·`ruleRowLive_`)·AttendanceRules(`attTypeBase_`·`parseBlockSpec_`)를 부른다. 테스트는 세 파일을 함께 올린다.

## 동작 메모(R6, 2026-11-07, 총괄 검토 3차 반영)

**MealRules** — 값 글자는 `docs/contracts/vocabulary.md`. StatusRules의 `statusOn_`을 부른다. `tests/rules/meal_oracle.test.js`가 단순한 오라클 모델과 무작위 시험(시드 고정 400가지, 사건마다 표본 날짜 + 끝에 3/1~4/30 매일, `ORACLE_FULL=1`이면 매 사건 매일)으로 비교한다.

**기준(오라클과 같은 뜻):** 어떤 날의 값 = 적용일이 그날 이전인 신청 중 **신청 일시가 가장 늦은** 신청의 값. 학사생만 받는 값(조식 `실시`·석식 `학사 석식`)은 학사 퇴실 뒤에는 새로 신청할 수 없고, 학사 퇴실 뒤 끝나는 날(조식은 퇴실일, 석식은 결정 35의 중단일)부터는 세지 않는다. status_changes는 "적용일이 가장 늦은 행"으로 읽으므로(`statusOn_`) 저장할 때 `toCancel`·`followUps`로 이 기준과 같게 맞춘다.

- `mealEffectiveDate_(kind, requestedAt, opts)` → `{date, rule}`. `rule`: `same_day`·`next_day`·`next_monday`·`monday_after_next`·`entry_date`·`leave_date`·`initial`.
  - `start`·`to_general`: 신청 일시(KST)가 마감(`opts.cutoff`, 기본 `'11:30'`, `9:30`·`11:30:00` 표기도 읽음) **전**이면 당일, 마감 **정각부터** 다음 날(결정 23 ④).
  - `stop`(결정 71): 신청 일시가 **수요일 마감(`opts.cutoff`, 기본 11:30) 전**(월·화 포함)이면 다음 주 월요일, 수요일 마감 **정각부터** 일요일까지면 다다음 주 월요일. 마감 경계는 `start`와 같다(11:29:59는 앞, 11:30:00은 뒤). 일반 석식 → 미실시도 이 규칙(결정 23 ⑤), 학사 퇴실의 석식 중단일(결정 35)도 이 규칙.
  - `with_dorm_entry`: `opts.entryDate`, `on_leave`: `opts.leaveDate`. `initial`: 신청일.
  - `start`·`to_general`·`stop`에 `opts.leaveDate`를 주면 적용일이 퇴실일보다 이르면 퇴실일로 미룬다(ASSUMPTION: 퇴실 전에는 학사 석식이 이어진다). 늦은 적용일은 그대로 — **결정 35**.
  - 잘못된 kind(`none` 포함)·일시·마감은 Error.
- `mealChangeKind_(item, from, to)`: 값만 보는 매핑(`none`·`initial`·`start`·`to_general`·`stop`). F7은 `mealPlanChange_`를 쓴다.
- **`mealPlanChange_(changes, studentId, item, toValue, requestedAt, opts)`** — F7 신청 하나의 계획(아무것도 쓰지 않음). `changes` = 그 학생의 status_changes 행(학사·조식·석식, 취소 포함 그대로). `opts.today`(입력하는 날)는 **필수**(없거나 날짜가 아니면 Error).
  - `kind`: 후보 적용일(미실시면 미실시 규칙의 날, 그 밖에는 11:30 규칙의 날)에 실제로 적용되는 값과 비교. 같으면 `none`(상태는 그대로). 미실시인데 그날 먹는 급식이 없으면 `initial`(신청일).
  - **저장:** `blocked`·`superseded`가 아니면 `kind`가 `none`이어도 신청 행(`date`, 값, `requested_at` = 신청서 일시, `source:'F7'`)을 쓴다 — 신청서 기록이고, 나중에 늦게 입력되는 이전 신청서가 이 신청을 덮지 못하게 한다.
  - `blocked`(쓰지 않음 — 신청 행도 없다): 후보 적용일에 학사 상태가 `퇴실`이면 조식 `실시`는 늘, 석식 `학사 석식`은 그 퇴실 기록(`requested_at`)보다 **뒤에 신청했으면** 켜지 못한다(일반 석식은 된다). 입력 순서가 아니라 신청 일시 순서다: 퇴실 기록보다 먼저 신청한 학사 석식은 늦게 입력해도 결정 35 중단일까지 유지(followUps가 끝낸다). 퇴실 기록의 `requested_at`이 비었거나 형식이 틀리면 이 신청 일시로 본다(지름길).
  - `superseded`(`date`·`rule`은 `''`, 아래대로 `취소` 행으로 쓴다): 이 신청보다 신청 일시가 늦은 **다른 값** 신청 행(퇴실 정리 F6 행은 세지 않음 — 같은 값이면 살아 있는 행으로 저장한다: 재입실이 그 신청을 덮어도 이 대기 신청은 남는다)이 이미 있고 그 적용일이 이 신청의 적용일 이하이면 이 신청은 영영 적용되지 않는다(늦게 입력한 이전 신청서). 경고를 함께 준다. `supersededBy` = 덮은 행 id(적용일이 늦은 순, 같으면 신청 일시가 늦은 순). **저장(결정 58):** 신청서를 status `취소`, `cancel_reason` `[자동] <supersededBy[0]> 더 새 신청`, `effective_date` = `opts.effectiveDate`(고친 날)가 있으면 그것, 없으면 `autoDate`, `effective_date_auto` = `autoDate`로 쓴다(`result.date`는 `''`이므로 그것을 쓰면 되살려도 효과가 없다 — 종이 신청서 기록이 남고, 덮은 행이 나중에 퇴실 정리로 취소되면 `movePlan_`이 되살린다 — 입력 순서와 무관).
  - `toCancel`(같은 락 안에서 status `'취소'`, audit_log): ① `mealPendingToCancel_(…, date, {source:'F7', requestedAt, newValue})` — 신청 일시가 이 신청 이전(같으면 먼저 저장된 행이 이전)이고 적용일이 더 늦고 값이 다른 F6 아닌 행(오늘 이전에 이미 적용된 행이어도). ② 뜻이 없어진 퇴실 정리(F6) 행 — 이 신청을 저장한 뒤 그 행이 없어도 그날 값이 학사생 값이 아니고 그 행 값과 다르면(예: 퇴실 뒤 일반 석식 신청).
  - `followUps`(함께 쓰기, 행마다 `source` — 미실시 중단 행 `F6`, 재입실일 값 행 `F7`(R11b, 아래). 저장 쪽은 `source`를 그대로 쓴다): 학사생 값 신청이 닿는 학사 퇴실(적용일에 퇴실 상태면 그 퇴실, 아니면 그 뒤 가장 이른 퇴실 — 같은 날 다시 입실한 퇴실은 빼고)이 있고, 중단일에 아직 퇴실 상태(그 전에 다시 입실하지 않음)이며, 저장 뒤 중단일(조식은 퇴실일, 석식은 F6 정리와 같은 `mealEffectiveDate_('stop', 퇴실 행의 requested_at, {leaveDate})` — 입력 순서와 무관, 결정 35)의 값이 학사생 값이면 그날 `미실시` 행. 퇴실 전에 켠 학사 급식이 퇴실 뒤에도 이어지지 않게 한다(`none`이어도 — 이전 미실시 대기 행을 취소한 경우).
  - `warnings`: 남아서 이 신청을 나중에 덮는 행(더 새 신청·퇴실 정리)이 있으면 "X일부터 Y로 바뀌는 행이 있어 이 신청을 덮습니다". ASSUMPTION: 이 신청보다 먼저 적용되는(적용일이 오늘 이후·이 신청 전) 다른 값의 대기 행은 취소하지 않고 경고만 한다(예: 내일부터 `실시` 대기 중에 오늘 `미실시` 신청 → 미실시는 다다음 주 월요일. 미실시 규칙의 준비 기간을 지키려고).
- **`mealPendingToCancel_(changes, studentId, item, effectiveDate, opts)`** → `[{id, effective_date, value}]`(적용일 순). 공통: 같은 학생·같은 항목, status 유효, 적용일이 달력 날짜(`statusOn_`과 같은 검사). 오늘과는 상관없다.
  - `source:'F7'`: 위 ①.
  - `source:'F6'`(퇴실 정리): 적용일이 `effectiveDate`(조식은 퇴실일, 석식은 결정 35 중단일) **이상**인 F6 아닌 행 중 학사생 값 행 전부(신청 일시·오늘과 상관없이 — PRD F6 "퇴실일부터 바로 중단"). 미실시·일반 석식 신청은 남긴다.
- **F6 학사 퇴실 정리 순서**(R11a부터 `movePlan_`이 이 순서로 계획한다): ① 학사 `퇴실` 행(`source:'F6'`) ② 조식(중단일 = 퇴실일)·석식(중단일 = `mealEffectiveDate_('stop', 퇴실 입력 일시, {leaveDate})`)마다 `mealPendingToCancel_(…, 중단일, {source:'F6'})`를 취소 ③ 그 뒤에도 중단일의 값(`statusOn_`)이 학사생 값이면 그날 `미실시` 행을 `source:'F6'`으로 쓴다. 늦게 입력한 퇴실(퇴실일이 오늘 이전)도 같다. 서류 미제출이어도 적용한다(결정 3).
- **고친 적용일(R10):** `opts.effectiveDate`(yyyy-MM-dd)를 주면 그 날을 적용일로 계산한다 — `kind`·`blocked`·`superseded`·`toCancel`·`followUps`·경고 모두 고친 날 기준. `rule` = `opts.effectiveRule`(`'manual'` 기본, 기숙사 입실 조식은 `'entry_date'`). 결과 `autoDate` = 규칙 계산값(고치지 않았으면 `date`와 같다, blocked·superseded여도 들어 있다). F7은 `autoDate`를 `effective_date_auto`에, 쓴 날짜를 `effective_date`에 저장한다(stage2.md 5절). 고친 날짜는 자동보다 이르거나 늦거나 오늘 이전이어도 되지만 신청일보다 이르면 Error(`entry_date`는 예외 — 입퇴실 늦은 입력), 날짜가 아니거나 모르는 `effectiveRule`, 날짜 없이 `effectiveRule`만 있어도 Error. **결정 52:** 교사가 고친 날(`manual`)이 미실시 규칙의 날보다 이르거나 오늘보다 이르면 경고(허용). `entry_date`에는 이 경고가 없다(늦은 입력 경고는 `movePlan_`이 한다). 뜻이 없어진 퇴실 정리(F6) 행은 고친 날과 **같은 날**인 것도 취소한다(동점이면 신청 일시가 늦은 F6가 이기므로).
- 퇴실 기록보다 먼저 신청한 학사 석식도 고친 적용일이 결정 35 중단일 이후면 `blocked`(F6 정리가 중단일 이후 학사생 값 행을 취소하는 것과 같다).
- StatusRules: `statusOn_`의 적용일 검사는 이제 달력 검사(`2027-02-30` 행 무시)로 `ymdIsValid_`와 같다(R6에서 고침).

## 동작 메모(R8, 2026-11-07)

**DutyRules** — duty_slots 행(결정 41로 승인된 탭, stage2.md 5절 1번)을 그대로 받는다. DateRules·ScheduleRules(`baseDayType_`)를 부른다.

- `dutySlotsFor_`: 끝 시각 = min(조 시각, 그날 종료), 단독 = 그날 종료, 예비 `''`. 방학도 같은 틀(4-2). **휴일(`plan.dayType === 'holiday'`, 결정 72 보충 R21)은 달력 요일과 상관없이 단독 + 예비**(목요일 휴일도). ASSUMPTION: 그 밖의 특별 요일 유형(exam 등)은 실제 달력 요일의 틀(R3 END와 같은 방식).
- `dutyOn_`·`dutyPick_`의 `dayType`(선택, R21) = 그날 `resolveDayPlan_`의 `dayType`. 틀 밖 칸 경고만 바꾼다(휴일이면 단독·예비가 틀). 주지 않으면 달력 요일(지금과 같음). `dutyRecord_`는 `opts.dayTypeByDate:{날짜: dayType}`로 받는다. 근무자 판정(`dutyIsOn_` 포함)은 틀과 상관없다.
- `dutyOn_`: 취소 제외, (date, slot)마다 `updated_at` 최신 1행(같으면 아래 행) + 경고. 근무자 = `actual_email`(빈칸이면 `original_email` — ASSUMPTION: 교대 전에는 빈칸일 수 있다). 이메일은 소문자·공백 없이. 모르는 칸 이름·근무자 없는 칸은 빼고 경고. 그 요일 틀 밖의 칸(토요일 21:30조, 화요일 단독·예비 등)은 쓰되 경고. 예비 칸은 `standby`로만(`{email, swappedFrom}`).
- `dutyIsOn_`(근무교사 시간 범위 권한): 그날 실제 근무자만 참. 예비 지정만·교대로 넘긴 원래 근무자는 거짓. `windowDays` 기본 0. 호출 쪽은 OUT 입력(`out.save`)에만 1을 쓰고 보기 권한에는 쓰지 않는다(#79 근무 창 정리). 잘못된 날짜·음수·소수 `windowDays`는 거짓(넓히지 않는다).
- `dutyRecord_`(월말 근무 기록): 교사별 합계 = 실제 근무자(원래 근무자에게는 세지 않음). `swaps` = 칸마다 마지막 교대(원래 → 실제, **예비 칸 포함**, `at`·`by`는 그날 쓴 행의 `swapped_at`·`swapped_by`, `kind`는 실제 근무자(to)가 그날 예비였으면 `'대신 근무'`, 아니면 `'교대'` — 예비 칸 자체의 교대는 `'교대'`). 예비만 있는 교사도 `teachers`에 넣는다(total 0). 예비 지정은 `standby`로 근무 합계와 따로 센다(결정 46). `standby[].dates` = 예비로 센 날(날짜 순, 예비 칸 교대 뒤의 실제 예비 기준, 출력 표의 날짜별 칸용). 그날 대신 근무한 예비는 근무로만 세고 `standby`에서는 뺀다(두 번 세지 않음). `teachers[].dates[].slot`은 저장값(`'21:30조'` 등) 그대로다. ASSUMPTION: 운영 안 하는 날(`operatingByDate[date] === false`)의 행도 세고 경고. 금액은 계산하지 않는다(결정 47 — 두 조의 수당이 같아 합계를 크게, 조별은 참고). 잘못된 달은 Error.

## 동작 메모(R9, 2026-11-07)

- `outAutoSinceNext_(snapshot, currentTypes, nowIso, defaultTypes)`: 유형별 마지막 넓힘 시각을 스냅숏 `{types, since}`로 들고 다닌다(저장은 F4 몫). `snapshot`이 null(처음·분실)이면 기준 = `defaultTypes`(설정 기본값 `exception.auto_out_types`): 기본 그대로면 `since {}`(처음 연결 때 일괄 생성), 기본에 없는 유형은 `since = nowIso`(스냅숏을 잃어도 넓혔던 유형은 소급하지 않는다). 새로 나타난 유형은 `since = nowIso`(다시 넓혀도 덮어씀), 빠진 유형의 since는 남긴다. `widened` = 유형별 넓힌 시각 이력(오름차순, 다시 넓힐 때마다 더함, 옛 스냅숏은 since 값 하나로 시작, 마지막은 늘 `since[유형]` — since보다 늦은 값·형식이 틀린 값은 버리고 마지막이 since가 아니면 붙인다) — `reconcileAutoOuts_`의 `autoTypeSince`로 `since` 대신 넘기면 다시 넓힘 지름길이 없어진다(F4 `vioAutoSince_`가 `widened`를 넘긴다, C12 후속 #128). 괄호 설명은 떼고 비교. `changed` = 스냅숏을 새로 써야 하는지(null이면 참, 유형 집합이 같으면 거짓). 잘못된 `nowIso`는 Error.
- `outDismissalGate_`(2OUT 퇴실 확정 관문): 이번 기간 살아 있는 OUT을 `occurred_at` → `created_at` → id 순으로 놓은 둘째가 `triggerOutId`. 면담 = status 빈칸·유효, 같은 학생, type `2OUT 학부모 면담`, **이번 기간 살아 있는 OUT에 연결**, 날짜 ≥ triggerOut 발생일. `alreadyLeft` = ymd에 학사 퇴실이거나 앞으로 **2OUT 퇴실**(살아 있는 학사 퇴실, 적용일 > ymd, memo가 `[2OUT]`로 시작하거나 reason `2OUT 퇴실`)이 잡혀 있음(2OUT 퇴실을 두 번 만들지 않게). 보통 미래 퇴실은 막지 않는다(총괄 결정 — 그 뒤 `movePlan_`이 '이후 날짜에 입퇴실 기록'으로 그 퇴실을 가리킨다). 판정 순서: `이미 퇴실` → `퇴실 대상 아님`(2건 미만) → `면담 기록 필요` → ok. `notes`에는 내용(content)을 넘기지 않는다. 결정 51: 연결한 OUT이 나중에 취소되면 그 면담은 세지 않는다(다른 2건이 남아도 다시 면담), 둘째 OUT보다 앞선 날짜의 면담도 세지 않는다. StatusRules(`statusOn_`)를 부른다.
- **R35 결정 109 — 기간 끝에 마무리 못 한 2OUT(점검 13 ㉠, `docs/plan/out-term-end.md`):**
  - `outTermsNow_(terms, ymd)`: `cur` = ymd가 들어 있는 기간 중 늦게 시작한 것, 없으면 이미 시작한 기간 중 가장 늦게 시작한 것(`getCurrentTerm_`과 같다 — 기간 사이 빈 날에는 막 끝난 기간). `prev` = ymd가 `cur` 안일 때만, `cur`보다 먼저 시작한 기간 중 가장 늦게 시작한 것 하나(두 칸 전은 아님). ASSUMPTION: 겹치는 기간도 먼저 시작한 것을 앞 기간으로 본다.
  - `outCarryOver_`: `cur`·`prev` 각각 `outDismissalGate_`(그 기간 OUT만 — 기간끼리 더하지 않음)를 부르고, `prev` 관문이 `count ≥ 2`이고 `alreadyLeft`가 아니면 `carried`(지난 기간 퇴실 대상) → `termId`·`gate`는 지난 기간 것. 아니면 지금 기간 것. 두 기간 모두 퇴실 대상이면 **지난 기간이 먼저**. 면담은 `linked_violation_id`의 기간 관문만 푼다(한 면담이 두 관문을 풀지 않음). 퇴실이 잡히면 두 관문 모두 '이미 퇴실'이라 `carried`도 끝난다. 임시 퇴실 중이면 `carried` + 관문 `임시 퇴실 중`(결정 77③). 지난 OUT이 취소되어 1OUT이면 `carried` 아님. `dismissUntil` = max(지금 기간 끝 다음 날, ymd 다음 날) — ASSUMPTION: 기간 사이 빈 날에는 내일까지(지금 코드의 '이번 기간 끝 다음 날'은 빈 날에 이미 지나 확정할 수 없었다). `violationsByTerm` = `{termId: 그 기간 violations 행 전부}`(`cur`·`prev` 것만).
  - `outMeetingTeacher_`: 면담 저장·취소·화면의 '지금 담당교사'(결정 108). 지금 기간 명단에 담당(빈칸 아님)이 있으면 그 교사, 없으면 `prevTermId` 명단의 담당. `prevTermId`는 `carried`일 때만 넘긴다. 이메일은 소문자.
  - **연결 계약(코딩A):** `cnsGateFor_`는 `outTermsNow_`로 `cur`·`prev`를 고르고 두 기간의 `violations_<기간>`을 읽어 `outCarryOver_`를 부른다 → 면담 저장(`linked_violation_id` = `gate.triggerOutId`, 지난 기간 OUT일 수 있다)·퇴실 확정·`inoutDismissGate_`(적용일 한도 = `dismissUntil`)가 같은 결과를 쓴다. `vioMeetingInfo_`·`vioHomeInfo_`는 `carried` 학생을 '지난 기간 퇴실 대상'으로 따로 보이고, 새 기간 OUT 수(`gates.cur.count`)는 그대로 센다. 담당 판정(`studentFacts_` 대신)은 `outMeetingTeacher_`.
- O43 회귀 테스트: 같은 묶음의 앞선 자동 OUT이 중복·유형 변경으로 `[자동]` 취소돼 있어도 since 거르기는 그대로다(`moved`는 '학생 또는 기간이 바뀌었습니다' 취소만).

## 동작 메모(R11a, 2026-11-07)

**MoveRules** — `movePlan_`은 F6 입퇴실 하나의 계획(아무것도 쓰지 않음). DateRules·StatusRules·MealRules를 부른다.

- `errors`가 있으면 `rows`·`toCancel`은 비어 있다. 검사: 유형, 적용일, **신청 일시는 날짜+시각 전체**(`yyyy-MM-ddTHH:mm(:ss)`, 날짜뿐이면 석식 중단일이 입력 순서를 따르므로 — followups R6-3), 신청 일시가 오늘보다 미래, 상태(적용일 기준: 이미 같은 상태, 학사 입실이 아닌 학생의 퇴실·기숙사 입실, 기숙사생의 `학사 퇴실` → `학사 및 기숙사 퇴실`로 안내, 기숙사 입실이 아닌 학생의 기숙사 퇴실). `today` 없으면 Error. 적용일 < 오늘이면 경고.
- `rows[0]`이 대표 행(`head:true`, source `F6`, 적용일 = `effectiveDate`). `학사 및 기숙사 퇴실`은 학사 퇴실(대표) + 기숙사 퇴실(연결). 저장하는 쪽이 연결 행의 `linked_change_id` = 대표 행 id, `toCancel`의 `cancel_reason` 앞에 `[자동] <대표 행 id> `를 붙인다 — 단 규칙이 이미 `[자동] `으로 시작하는 사유를 준 항목(되살린 신청이 다시 취소하는 행, `[자동] <되살린 행 id> 되살린 신청으로 대체`)은 그대로 쓴다.
- 학사 퇴실 정리: 위 순서 그대로(조식 퇴실일, 석식 결정 35 중단일, 중단일 이상 학사생 값 취소, 그래도 학사생 값이면 그날 `미실시` F6). 석식은 **퇴실 기록 이후에 신청한**(`requested_at` ≥ 퇴실 신청 일시) 퇴실일 이상의 학사 석식도 취소한다(`mealPlanChange_`의 blocked 거울 — 늦게 입력한 퇴실이 먼저 입력된 그런 신청을 살려 두지 않게). 정리 전 중단일 값이 학사생 값이었는데 정리 뒤 값이 없으면(첫 급식 기록일에 퇴실) 그날 `미실시`. 학사생 값이 아니면(일반 석식·조식 미실시) 정리 행이 없다. 석식 `일반 석식`을 고르면 `mealPlanChange_`로 일반 석식 신청(source `F7`, 11:30 규칙, 퇴실일보다 이르지 않게, **값이 같아도 쓴다** — 고른 값은 그날부터의 의도)을 쓰고, **학사 석식 정리는 늘 한다**(일반 석식 날, 쓰지 못했으면 결정 35 중단일부터 — 일반 석식 신청이 막혀도 학사 석식으로 남지 않게). 일반 석식 신청의 "X일부터 … 덮습니다" 경고 중 이 계획이 취소하는 행을 가리키는 것은 뺀다. 급식 신청을 쓰지 않으면 그 경고도 내지 않는다.
- **되살림(결정 55·58):** 정리가 취소한 학사생 값 행 X가 `[자동] <X id> …`(cancel_reason, id 전체로 맞춤)로 취소했던 행 중 더 새 신청에 덮이지 않는 것은 `toRestore`로 되살린다(되살려도 이 정리가 다시 취소할 중단일 이후 학사생 값 행은 뺀다). 덮임은 살아 있는 행과 **함께 되살아나는 행** 모두에서 본다(신청 일시가 늦은 것부터). 퇴실 기록 이후에 신청한 퇴실일 이상 학사 석식(이 정리가 취소하는 행)과 중단일 이후 학사생 값은 되살림 후보에서 처음부터 뺀다(덮임 검사에도 넣지 않는다 — 더 이른 행을 막지 않게). 되살린 신청은 처음 저장될 때처럼 그보다 먼저 신청했는데 더 늦게 적용되는 다른 값의 행을 취소한다(사유 `[자동] <되살린 행 id> 되살린 신청으로 대체`). 퇴실과 함께 고른 급식 신청(일반 석식으로)은 이 정리가 곧 취소할 퇴실 뒤 학사 석식에 superseded되지 않는다. 입력 순서와 무관한 결과가 나온다(시험: 사건 2~5개의 모든 순서, 오라클 `ORACLE_SEEDS=6000`). 저장 쪽(C17a)은 F7 신청의 toCancel에 `[자동] <신청 행 id> 새 신청으로 대체`를, superseded 신청서에 `[자동] <supersededBy[0]> 더 새 신청`을 붙인다. memo에서는 찾지 않는다(cancel_reason 열은 결정 41로 있다).
- `toCancel`과 `toRestore`는 겹치지 않고 `toCancel`은 시트에 있는 id만이다: 되살린 신청의 자기 취소가 같은 계획에서 되살리는 행을 겨누면 그 행을 되살리지 않고(취소 그대로), 이 계획이 쓸 행(퇴실과 함께 고른 급식)을 겨누면 그 행을 쓰지 않는다(경고 '… 신청은 쓰지 않습니다: 더 새 신청이 있습니다', summary도 비움).
- `summary`: 그 항목의 급식 행을 이 계획이 썼을 때만 `{value, from}`, 아니면 `null`(정리 행이 필요 없던 일반 석식 학생·미실시 대기 학생 등 — 확인창에 틀린 날짜를 보이지 않게).
- 적용일 뒤에 살아 있는 학사·기숙사 행(source `명단업로드`인 행은 모두 제외 — 결정 62: 다음 기간 명단을 미리 올린 학사 입실 등은 [퇴실 취소]로 지울 수 없어 이번 기간 입퇴실을 모두 막게 되므로 보지 않는다)이 있으면 `errors`("이후 날짜에 입퇴실 기록이 있습니다 — 먼저 취소해 주세요"): 상태 검사는 적용일 하루만 보므로.
- 급식 신청(`mealPlanChange_`)의 `followUps`도 연결 행으로 쓴다(`source`는 그대로). `entry_date`(기숙사 입실 조식)는 입퇴실을 늦게 입력하면 신청일보다 이를 수 있다.
- 기숙사 입실 + 조식: `mealPlanChange_(…, {effectiveDate: 입실일, effectiveRule:'entry_date'})` → 조식 실시@입실일(F7, `effective_date_auto` = 입실일, PRD F7 표 2줄). 기숙사 퇴실 + 조식 미실시: 미실시 규칙(기숙사 퇴실일보다 이르지 않게, F7). ASSUMPTION(4-2): 두 조식 선택은 기본으로 켠다(`false`를 넘기면 끔). 기숙사 퇴실 조식 미실시는 이미 그 값이고 취소할 대기 행도 없으면 급식 행을 쓰지 않는다(기숙사 입실 조식 실시는 늘 쓴다 — R11b 결정 W).
- 학사 입실(재입실 포함)의 급식은 아래 R11b 메모.
- 테스트의 F6 퇴실 흉내(`meal.test.js` saveLeave, `meal_oracle.test.js`)는 이 함수를 쓴다(규칙은 한 곳에).

## 동작 메모(R11b, 2026-11-07)

- **재입실**(`movePlan_` 학사 입실): 직전 학사 퇴실 이후의 F6 급식 `미실시` 행 중 입실일 이상인 것(아직 오지 않은 석식 중단 등)을 취소하고, 급식은 `move.meals`(없으면 직전 퇴실 전날의 값 — ASSUMPTION 4-2)를 입실일부터 시작한다(`entry_date`, F7, **값이 같아도 쓴다** — 그날부터의 의도라 늦게 입력된 옛 신청서가 덮지 못하게). 재입실일 값만 정한다: 퇴실 기록 전에 학생이 낸 대기 신청(F7, 퇴실 `requested_at`보다 이른 신청)은 취소하지 않는다(총괄 결정). 같은 날 재입실(입실일 = 퇴실일)도 같다. 직전 퇴실과 함께 고른 급식 신청(연결 F7, 예: 일반 석식으로) 중 재입실일 이후 것은 뜻이 없어 취소하고, 그것이 `[자동] <퇴실 대표>`로 취소했던 학생 신청 중 학사생 값이 아닌 것(학사생 값은 퇴실 정리가 끊은 것)은 되살린다. 재입실일 뒤에 기록된 퇴실이 있으면 R11a의 "이후 날짜에 입퇴실 기록" 오류로 막힌다(오류에 그 기록의 날짜·유형을 밝히고 '퇴실 기록이면 [퇴실 취소]로 먼저 취소(뒤 재입실도 함께 취소됩니다)'). **같은 날 기록보다 신청 일시가 이르면** 저장해도 상태가 바뀌지 않으므로 '같은 날(날짜) 기록보다 신청 일시가 이릅니다 — 신청 일시를 확인해 주세요' 오류(모든 입퇴실 유형, 정리 전에 돌아감). 직전 퇴실이 없고(학기 중 신규) `meals`도 없으면 대표 행만.
- **`mealPlanChange_` followUps 추가(R11b):** 학사생 값 신청이 닿는 퇴실의 중단일 뒤에 재입실이 있으면 재입실일에 이 신청 값 행(`source:'F7'`, 이 신청의 일부)을 더한다 — 재입실일에 이미 더 새 신청(F6 제외)이 적용되면 빼고, 이 신청의 같은 행이 이미 있으면(다시 계획) 빼고. 그 뒤의 다음 학사 퇴실에도 같은 일을 되풀이한다(그 중단일에 학사생 값이면 `미실시` F6, 다시 재입실하면 그날 이 신청 값 — 결정 35가 두 번째 퇴실에서도 끝내게). 다른 신청의 행이 같은 값을 주고 있어도 쓴다(그 행은 그 신청과 함께 취소될 수 있으므로). 저장 쪽은 followUps마다 `source`를 그대로 쓴다.
- **`moveUndoPlan_(changes, headId, opts)`**(퇴실 취소 — **대표 값이 `퇴실`일 때만** 계획, 입실 대표는 경고와 빈 계획: 잘못 넣은 입실은 새 퇴실로 바로잡는다): toCancel = 대표 + 연결 행(`linked_change_id`), 그 퇴실의 중단일(조식 퇴실일·석식 결정 35)에 있는 F6 `미실시` 행(급식 신청 followUps로 쓴 것 포함 — 남은 다른 학사 퇴실이 같은 날을 중단일로 쓰면 둠). **결정 59:** 그 뒤 살아 있는 재입실(다음 학사 퇴실 전의 학사 입실 대표 — source `F6`이고 그 퇴실보다 뒤에 기록된 것만, 명단 행·이전 입실은 아니다. 같은 날 재입실 포함)과 그 연결 행도 함께 취소하고 warnings에 `재입실 기록(날짜)도 함께 취소됩니다`(C18b 확인 시트). **결정 59 보충(기숙사생):** 취소하는 퇴실에 기숙사 퇴실 연결 행이 있으면 같은 조건의 기숙사 입실 대표도 함께 취소하고 `기숙사 입실 기록(날짜)도 함께 취소됩니다`. toRestore = cancel_reason이 `[자동] <id> `로 시작하고 그 id가 이 취소로 없애는 행(두 대표·연결 행·정리 행 — 예: 연결 일반 석식이 가린 신청서, 결정 58)인 취소 행 중, 이 취소로 없앨 행이 아니고 더 새 다른 값 신청(신청 일시가 늦고 적용일이 그 행 이하, F6 제외 — 살아 있는 행과 함께 되살아나는 행 모두에서, 신청 일시가 늦은 것부터)에 덮이지 않는 것(덮이면 경고). memo는 보지 않는다(결정 41). 되살린 신청 행은 처음 저장될 때처럼 그보다 먼저 신청했는데 더 늦게 적용되는 다른 값의 행(그동안 늦게 입력된 옛 신청서)을 toCancel에 더하고, 그 항목에는 `cancel_reason: '[자동] <되살린 행 id> 되살린 신청으로 대체'`를 준다(저장 쪽은 그대로 쓴다 — 그 신청이 나중에 다시 퇴실 정리로 끊기면 돌아오게). 다른 항목의 사유는 저장 쪽이 `[자동] <headId> …`로 쓴다. 대표가 없거나 이미 취소면 경고만, 지난 적용일은 경고. ASSUMPTION: 누가 언제 취소할 수 있는지(4-2)는 저장 쪽이 판정한다.
- superseded 판정에서 재입실 급식 행(학사 입실 대표에 연결)은 그 재입실 직전 퇴실의 기록보다 먼저 낸, 재입실일보다 늦게 적용되는 신청을 가리지 않는다(재입실은 그런 대기 신청을 취소하지 않으므로 — 늦게 입력돼도 같게). 재입실일 당일 신청은 재입실이 정한다.
- 되살림의 덮임(`moveRestorable_`·`moveUndoPlan_`)에서도 재입실 급식 행은 그 퇴실 기록 전에 낸, 재입실일 뒤에 적용되는 신청을 덮지 않는다(superseded 예외와 같은 `mealReentryKeeps_`).
- 되살림의 덮임·순서는 신청 일시가 같으면 나중에 저장된 행(`created_at`)을 더 새 신청으로 본다(`moveNewer_`, `statusOn_` 동점 규칙과 같다).
- **알려진 지름길(총괄, followups):** 퇴실 기록과 재입실 기록 사이에 신청한 신청이 퇴실 전 대기 신청을 취소·가린 효과는 입력 순서에 따라 남거나 사라질 수 있다(재입실 화면에서 대기 신청을 확인). 최소 재현은 `move.test.js` '(알려진 지름길)' 시험(지금 다름을 단언 — 고치면 같다로 바꾼다). 오라클 seed 1..6000 중 9개(884·1560·1698·3383·3459·3537·4583·4850·5246 — 결정 71 뒤에는 5246이 지름길 꼴을 만들지 않아 8개)가 이 경우다(기본 400은 통과).
- **재입실일 경계(지름길 Y 고침, 결정 56 보충, 총괄 (A)):** (재)입실 급식 행 = F6 학사·기숙사 입실 대표에 연결된 조식·석식 행(`mealEntryRow_`). 재입실일 E보다 **먼저 적용되는** 신청은 신청 일시·입력 순서와 상관없이 이 행을 ① 가리지 않고(`movePlan_` 학사 입실 급식·기숙사 입실 조식이 `mealPlanChange_`에 `opts.entry: true` — 적용일 < E인 더 새 신청은 superseded 판정에서 뺀다) ② 취소하지 않고(`mealPendingToCancel_`이 이 행은 대기 신청으로 보지 않는다) ③ E 뒤로 이어 쓰지 않는다(`followUps`의 재입실일 이어 쓰기는 그 날 살아 있는 (재)입실 급식 행이 있으면 멈춘다 — 명단 업로드 입실처럼 급식 행이 없는 입실에는 지금처럼 이어 쓴다). 적용일 ≥ E인 신청은 지금 그대로(신청 일시가 늦으면 이긴다). 퇴실 기간 중 적용 신청도 같다(Q2). 기본값·명시값을 구분하지 않는다 — **전제: C18b가 재입실 저장 때 늘 `move.meals`를 명시한다**(Q4). 퇴실 취소(결정 59)는 재입실 행을 함께 취소하므로 걸치는 신청이 그대로 끝없이 적용된다.
- **알려진 지름길 Y2(총괄 (A), followups):** 걸치는 신청(적용일 < E)도 학생 자신의 더 옛 대기 신청(적용일 ≥ E)은 지금처럼 '새 신청으로 대체'로 취소하거나 가린다(재입실 급식 행만 보호). 그래서 재입실 기록 뒤에 학생 신청 셋 이상이 대체·가림으로 얽히면 재입실 뒤 값이 입력 순서를 따를 수 있다 — 대체한 신청이 늦게 입력돼 superseded면 옛 신청이 살아남고(seed 2339), 먼저 입력돼 옛 신청을 취소한 뒤 그 자신이 취소되면 옛 신청은 돌아오지 않는다(seed 353 꼴). 오라클 seed 1..6000 실패 13개 = 지름길 Q 9개(884·1560·1698·3383·3459·3537·4583·4850·5246) + Y2 4개(2339·2588·4161·5374), 두 시간대 같음. **결정 71(미실시 수요일 마감) 뒤 12개** — 5246은 바뀐 적용일 때문에 Q 꼴이 생기지 않는다(고친 것이 아님).
- **알려진 한계:** 따로 입력한 '기숙사 퇴실'과 같은 날 따로 입력한 학사 퇴실이 있을 때 기숙사 퇴실만 취소하면, 학사 퇴실은 남고 기숙사는 입실로 돌아온다(경고 없음 — 학사 퇴실도 취소하거나 고쳐 입력한다). '학사 및 기숙사 퇴실'을 취소했는데 그 뒤에 따로 입력한 학사 퇴실이 있으면(재입실 없이) 기숙사만 입실로 돌아오는 구간(학사 퇴실·기숙사 입실)이 생길 수 있다 — 그 학사 퇴실도 취소하거나 고쳐 입력한다.
- 재입실 기본 급식(`move.meals` 없음)은 직전 퇴실 전날 값 — 입력된 신청서만 반영한다(종이로만 있는 신청은 모른다). C18b는 늘 `meals`를 명시해 보낸다.
- `mealReentryKeeps_`(superseded·되살림 덮임 예외)는 학사 재입실 급식 행과 기숙사 입실 조식 행 모두에 쓴다 — 그 입실 직전 **같은 항목** 퇴실의 기록 전에 낸 신청을 가리지 않는다(결정 W 보충).
- 재입실은 퇴실 대표와, 재입실이 취소하는 연결 급식 신청(일반 석식으로 등) 어느 꼬리표로 취소된 학생 신청이든(결정 58 superseded 포함) 학사생 값이 아니고 재입실일 이후면 되살리고, 되살린 신청은 자기 취소를 한다(`[자동] <되살린 행 id> 되살린 신청으로 대체`, stopHall·moveUndoPlan_과 같다).
- **기숙사 입실 조식(총괄 결정 W):** 조식 실시 행은 이미 그 값이어도 늘 쓴다(늦게 입력된 옛 신청서가 덮지 못하게). 그 학생에게 앞선 기숙사 퇴실(연결이든 따로든)이 있으면 그 마지막 기숙사 퇴실 기록보다 먼저 낸 F7 대기 신청은 취소하지 않는다(결정 56).
- 퇴실 취소의 순서 무관성은 완전하지 않다: 퇴실 중에 막힌(blocked) 신청서는 행이 없어 퇴실을 취소해도 돌아오지 않는다 — 취소 뒤 다시 입력한다(C18b 확인 시트에 안내).
- 결정 56 경계(총괄 승인): (1) 퇴실 정리가 끊은 학사생 값 대기 행은 재입실이 되살리지 않는다 — 재입실 뒤 급식은 재입실 신청서의 값이 정한다, (2) 기준은 퇴실 **기록 시각**(requested_at).
- superseded는 **다른 값**의 더 새 신청에만 가려질 때다(같은 값의 더 새 신청만 있으면 살아 있는 행으로 저장 — 재입실이 그 더 새 신청을 덮어도 이 대기 신청은 남아야 한다, 결정 56).
- 되살림의 "덮임"은 **다른 값**의 더 새 신청만 센다(같은 값이면 되살려도 해가 없고, 뒤의 재입실에서 적용일 정보가 필요하다) — `moveRestorable_`·`moveUndoPlan_` 같음.
- 오라클(`meal_oracle.test.js`)에 퇴실 취소(퇴실이 없었던 것처럼)·재입실(재입실일부터 퇴실 전날 값을 새 의도로) 사건이 들어 있다. 재입실 의도는 재입실일 값만 정한다(R 뒤 신청이 없으면, 퇴실 기록 전 신청 중 살아 있는 것의 그날 값이 재입실일보다 늦게 적용된 것이면 그 값). superseded로 판정한 신청은 오라클에서도 정말 뜻이 없어야 한다(같은 값에만 가린 신청은 살아 있는 행으로 저장되고 날마다 값 비교로 확인). 재입실일부터는 퇴실 규칙(조식 즉시 중단·석식 중단일)을 적용하지 않는다(재입실 입력 뒤에 넣은 재입실일 이후 학사생 값 신청은 끊기지 않는다). 퇴실 취소는 재입실 뒤에도 일어나고(결정 59), 퇴실 기록 일시는 넷에 하나 입력보다 이르다.

## 동작 메모(R12, 2026-11-07)

- `mealCountsOn_`: termId 기간에 등록된 학생을 그날 상태 그대로 센다(결석·외박은 빼지 않는다, 같은 학생 두 번 등록은 한 번). 학사 = 학사 `입실`, 기숙 = 학사 입실이면서 기숙사 `입실`, 비기숙 = 학사 입실이면서 기숙 아님. **조식·석식은 학사 상태로 거르지 않는다**(결정 35 — 퇴실 학생도 석식 중단일 전까지 학사 석식, `afterLeaveHallDinner`로 따로 센다). 줄은 '여1'…'남3'(학년 3 밖도 있으면 줄을 만든다), '여 합계'·'남 합계', 'N학년', '전체'이고 합계 줄 = 부분 합. ASSUMPTION: 성별(남·여)·학년(숫자)이 비었거나 다른 학생, 학생 행이 없는 등록은 어느 줄에도 넣지 않고 `unknownGroup` + 경고. 잘못된 날짜는 Error.
- **방학 중식(R19, 결정 73):** item `중식`, 값 `실시`·`미실시`(조식과 같은 값·같은 적용일 규칙 — 실시 11:30, 미실시 수 11:30). 학사생 값은 `실시`.
  - `mealPlanChange_(…, '중식', …, {vacation})`: `vacation`(그 방학 terms 행, `start_date`·`end_date`)이 없거나 날짜가 아니면 Error. 방학 시작일 **전** 중식 행은 보지 않는다(지난 방학 값이 이어지지 않게 — 방학마다 새로 신청). 계산한 적용일이 시작일보다 이르면 시작일(rule `vacation_start`, 방학 전에 미리 낸 신청), 고친 날(manual)이 시작일보다 이르면 Error, 적용일이 끝날 뒤면 경고. 막힘은 석식과 같다(결정 79). **퇴실 정리 followUps를 쓰지 않는다.**
  - `mealCountsOn_(…, prevTermId, vacation)`: `vacation`을 주고 그날이 방학 안이면 `lunch` = 시작일 이후 중식 행으로 본 값이 `실시`이고, 학사 `입실`이거나 학사 퇴실 뒤 중단일 전(결정 79, 아래). 주지 않으면 `lunch`는 0. 저장 쪽은 termId 기간이 방학이면 그 terms 행을 넘긴다.
  - `movePlan_`·퇴실 취소는 중식을 건드리지 않는다(퇴실 정리 행 없음). **결정 79:** 학사 퇴실 뒤 중식은 석식처럼 미실시 규칙의 중단일(`mealEffectiveDate_('stop', 퇴실 대표 행 requested_at, {leaveDate})`) 전날까지 집계에 센다 — 그날 학사 상태를 만든 행(`statusRowOn_`)이 퇴실이면 그 행으로 계산, 신청 일시가 틀리면 퇴실일에 끝난 것으로 본다. 재입실하면 퇴실 전 값으로 이어진다. **중식 값은 `lunchOn_(changes, sid, ymd, {vacation, cutoff})`로만 본다**(`statusOn_(…,'중식')`은 퇴실 뒤에도 `실시`로 남는다): 방학(type `방학`) 밖이면 `''`, 이번 방학 행 값이 `실시`가 아니면 그 값, `실시`인데 학사 입실이 아니면 퇴실 행의 중단일 전 `실시`·그날부터 `미실시`. `mealCountsOn_` lunch(8번째 인자 `opts.cutoff`)와 학생 상태 표시(Meals.gs 학생 목록·기록 '오늘', Moves.gs `getMoveContext` now·onDate)가 모두 이것을 쓴다. `mealPlanChange_` 막힘도 석식과 같다(퇴실 기록 뒤 신청했거나 중단일 이후 적용이면 실시 불가, 먼저 신청한 것은 중단일 전까지 둔다).
  - 저장 쪽(코딩): F7 신청 화면의 중식 버튼은 방학 기간에만, 식수 집계·xlsx·PDF에 `lunch` 열(방학일 때만), 명단 업로드의 중식 열은 이번 범위 밖.

## 동작 메모(R13, 2026-11-12)

**결정 63(2OUT 퇴실 뒤 다시 들어오기)** — MoveRules.

- `move2OutBan_(changes, studentId, terms, ymd)` → `{banned, until, leaveDate}`. 기준 퇴실 = 살아 있는 학사 퇴실 중 reason `2OUT 퇴실` 또는 memo가 `[2OUT]`로 시작하고 적용일 ≤ ymd인 것 가운데 가장 늦은 것(없으면 `{banned:false, until:'', leaveDate:''}`). 퇴실 취소(결정 59)로 그 행이 취소되면 막힘도 풀린다. 막는 기간(결정 63 보충) = 퇴실일부터 '다음 학기 뒤 처음 오는 학기'의 시작 전날까지(그 학기 남은 날·다음 학기·사이의 방학 포함). 다음 학기 = 퇴실일 뒤에 시작하는 첫 `type '학기'`. 그 뒤 학기가 terms에 없으면 다음 학기 끝날 뒤 처음 시작하는 `방학`의 끝날(ASSUMPTION: 사이에 빈 날이 있어도), 그것도 없으면 다음 학기 끝날. 다음 학기가 terms에 아직 없으면 `until ''`이고 막는다(다음 학기 등록 전까지). terms 순서는 상관없다. `banned` = ymd ≤ until(또는 until이 없음). 잘못된 ymd는 Error. ASSUMPTION(결정 63): '학기'는 terms.type `학기`, 방학은 사이에 끼면 함께 막는다. 방학 중 퇴실이면 그 뒤 첫 학기를 '다음 학기'로 본다.
- **R18(결정 70·77) 재입실 막힘·임시 퇴실:**
  - `moveReentryBan_`: 기준 퇴실 = 살아 있는 **기록된** 학사 퇴실(source `명단업로드` 제외, 77①) 중 적용일 ≤ ymd이고 `statusOn_` 순서로 가장 늦은 것. 그것이 **임시 퇴실이면 막지 않는다**(그 전 퇴실의 막힘은 이미 지나고 다시 들어온 것). 2OUT 퇴실(reason `2OUT 퇴실` 또는 memo `[2OUT]…`) → `kind '2OUT'`, 그 밖(일괄 퇴실·전학 포함) → `'자진'`. 막는 기간은 위 `move2OutBan_`과 같다. 기숙사 퇴실은 보지 않는다(총괄 가정 — 기숙사 재입실은 막지 않음). `move2OutBan_`은 같은 함수(옛 이름)라 명단 업로드도 자진 퇴실 학생을 뺀다. 메시지: `movePlan_` 학사 입실 = `'2OUT 퇴실로 …까지'` / `'퇴실(M월 D일)로 …까지 다시 들어올 수 없습니다'`.
  - `movePlan_` `move.type` `'학사 임시 퇴실'`·`'학사 및 기숙사 임시 퇴실'` + `move.returnDate`(필수, 퇴실일 뒤 — 없거나 틀리거나 퇴실일 이하면 오류): 쓰는 행·급식 정리·상태 검사·경고·summary는 일반 퇴실과 **같다**(77② — 급식을 끊고, 자리·침대도 일반 퇴실처럼 빈다). 다른 것은 대표 행(학사 퇴실)·연결 기숙사 퇴실 행의 `reason`이 `'임시 퇴실'`, **대표 행에만** `memo` = `'[임시] return:<복귀 예정일>'`인 것뿐이다.
  - 저장 쪽(코딩): ① 대표 행 `reason`은 계획 값(`'임시 퇴실'`)을 쓰고, 사람이 쓴 사유는 `memo`에 `'[임시] return:… '` 뒤 공백으로 잇는다. ② `'임시 퇴실'` 사유·`[임시]`로 시작하는 memo는 `2OUT 퇴실`처럼 **예약어**(일반 입력 거부). ③ 사유는 건강상만(77⑤ — 화면 안내). ④ 복귀는 지금의 학사 입실(재입실) 그대로. ⑤ 복귀 예정일이 지나면 담당교사 홈에 '복귀 예정일 지남'(`tempLeaveOn_(…, 오늘)`의 `returnDate < 오늘`). ⑥ **일반 퇴실로 바꾸기(77④)** = `moveUndoPlan_`(임시 퇴실 대표) 저장 + 같은 적용일·**같은 신청 일시**(원래 행의 `requested_at` — 석식 중단일이 같게)로 `movePlan_` 일반 퇴실 저장을 한 락 안에서. 그러면 막힘이 처음 임시 퇴실한 날부터 센다(적용일이 오늘보다 이르다는 경고는 그대로 보인다).
  - `outDismissalGate_` 결과에 `tempLeave`(= `tempLeaveOn_(changes, sid, ymd)`)를 더한다. 임시 퇴실 중이면 `alreadyLeft`가 **아니고**(면담은 할 수 있다) `reason '임시 퇴실 중'`, `ok:false`(77③ — 복귀 뒤 확정). 순서: 이미 퇴실 → 퇴실 대상 아님 → 임시 퇴실 중 → 면담 기록 필요 → ok.
- **R20(결정 74①) 학년 일괄 퇴실:**
  - `moveBatchTargets_`: termId에 등록되고 `grade`(문자·숫자 같게)이며 ymd에 학사 `입실`인 학생 id(students 순서, 중복 없음). 잘못된 ymd는 Error.
  - `moveBatchPlan_`: 학생마다 `movePlan_` 한 번 — 유형은 퇴실일에 기숙사 `입실`이면 `학사 및 기숙사 퇴실`, 아니면 `학사 퇴실`(자동). 적용일·신청 일시·석식 선택(`dinner`)은 모두에게 같다. 계획(rows·toCancel·toRestore·warnings·summary)은 그 학생 `movePlan_`과 **같고**, 대표 행에만 `memo = '[일괄] <batchId>'`. 오류 학생은 `skipped`에 첫 오류와 함께 빼고 나머지를 계획한다(같은 id는 한 번). `batchId`가 없거나 공백이 있으면 Error. 급식은 일반 퇴실 정리 그대로(조식 퇴실일, 석식 결정 35, 중식은 집계 — 결정 79), 좌석·방은 일반 퇴실처럼 퇴실 학생 자리를 빈자리로 보는 지금 동작(따로 쓰는 행 없음). 일괄 퇴실은 자진 퇴실이라 재입실이 막힌다(결정 77①).
  - `moveBatchUndoPlan_`: memo가 `[일괄] <batchId>`(또는 그 뒤 공백 + 글)인 살아 있는 학사 퇴실 대표마다 `moveUndoPlan_`(결정 59). 없으면 `plans []`.
  - 저장 쪽(C26): ① `batchId` = 저장 때 만든 UUID(미리보기에서 만들어 expect에 넣고 저장 때 그대로). ② 미리보기와 저장은 같은 함수·같은 입력(대상 학생 id 목록 포함)으로 부르고, 저장은 한 락 안에서 모든 학생의 rows를 쓰고 toCancel·toRestore를 반영한다(학생마다 대표 행 id를 연결 행 linked_change_id에). expect 서명에 대상 목록·계획을 넣어 그사이 바뀌면 다시 미리보기. ③ 되돌리기는 `moveBatchUndoPlan_` 결과를 한 락 안에서. 권한·사유·서류 표시는 지금 입퇴실과 같게(관리자 — ASSUMPTION, 저장 쪽 판정). ④ 180명 이내라 한 번 실행 6분 안 — 시트 쓰기는 모아서 한 번에.
- `movePlan_` 학사 입실: `opts.terms`가 있고 막혀 있으면 errors `2OUT 퇴실로 M월 D일까지 다시 들어올 수 없습니다`(해가 다르면 `yyyy년 M월 D일`, until이 없으면 `…다음 학기 끝날까지 다시 들어올 수 없습니다(다음 학기가 아직 등록되지 않았습니다)`). `opts.terms`가 없거나 빈 배열이면 검사하지 않는다(호환 — 빈 terms로 무기한 막지 않게). 명단 업로드의 등록 막힘(결정 63 두 번째)은 R4 명단 쪽이 이 함수를 불러 정한다.
- **결정 35 보충(mealCountsOn_):** 선택 인자 `prevTermId`(직전 운영 기간 id)를 주면 이번 기간에 등록이 없는 그 기간 등록생 가운데 그날 학사가 `입실`이 아니면서 석식이 `학사 석식`인 학생도 센다(학기 막바지 퇴실 뒤 석식이 다음 기간까지 이어지는 학생 — 학사 0). 이번 기간에 신청하지 않고 상태만 이어진 학생(학사 입실 그대로)·더 옛 기간·term_id 빈 등록은 세지 않는다. 주지 않으면 지금처럼 이번 기간 등록생만. C19(Meals.gs)는 직전 기간 id를 넘긴다(후속).

## 동작 메모(R14, 2026-11-12)

**SeatRules** — 좌석 초안(F5 [초안 만들기], C22)과 빨간 칸. DateRules(`ruleStr_`·`ruleRowLive_`)만 부른다. 입력은 시트 행 그대로(spaces·seats·이번 기간 등록생 `{id, gender, grade, veritas}`·지난 기간 배정·고정 자리·avoid_pairs·seed).

- 좌석 = 살아 있는 공간의 살아 있는 `kind '좌석'` 칸. **이웃** = 같은 공간에서 행 또는 열이 1 차이(다른 하나는 같음)인 좌석 칸 — 기둥·창문·비상문·통로를 사이에 두면 2칸 떨어져 이웃이 아니다. 1층 짝줄(붙은 두 열)은 좌우 이웃이다.
- **SA실** = 공간 이름이 `SA<숫자>`로 시작(Seats.gs `seatLabelStyle_`과 같은 기준). 공간 성별 `남`·`여`는 같은 성별만, `혼성`·빈칸은 누구나.
- `seatDraft_` 순서: ① 고정 자리 그대로(좌석이 없거나 겹치면 경고하고 새로) ② 3학년은 지난 기간 자리가 좌석으로 있고 비어 있고 성별이 맞으면 유지 — ASSUMPTION: 베리타스 여부가 바뀌어 구역(SA/1층)이 달라졌으면 유지하지 않는다 ③ 베리타스는 같은 성별 SA실, 자리가 모자라면 1층으로 넘기고 경고 `… SA실 자리가 모자라 1층에 배정했습니다` ④ 나머지는 SA 아닌 공간 — 1층이 모자라면 같은 성별 SA실의 남은 자리에 앉히고 경고 `1층 자리가 모자라 N명을 SA실에 앉혔습니다`(한 줄, 그래도 남으면 unplaced). 비용(이웃 같은 학년 1, 떨어뜨릴 짝 10)이 가장 싼 빈자리를 seed로 섞은 차례로 고른 뒤, 같은 구역 안 맞바꾸기·빈자리 옮기기로 비용을 줄인다(고정·3학년 유지 자리는 움직이지 않음, 최대 30회). ⑤ 못 앉힌 학생은 `unplaced` + 경고. 다 못 지키면 그 결과(가장 덜 어긴 배치 — 탐색은 지역 최적)와 `violations`.
- 같은 입력 + 같은 seed = 같은 결과(입력 행 순서와 무관: id 순으로 정렬한 뒤 seed로 섞는다. 지난 자리·고정에 같은 좌석이 둘이면 학생 id 순, 같은 이름 공간은 공간 id 순).
- 알려진 한계: 혼성 공간과 성별 공간이 함께 있으면, 혼성 자리를 먼저 온 다른 성별 학생이 차지해 빈 성별 공간 자리가 있는데도 unplaced가 생길 수 있다(실제 배치 — 1층 혼성·SA 성별 — 에서는 없음). 떨어뜨릴 짝은 scope `좌석`·`둘 다`, 살아 있는 행만.
- `seatViolations_`: 이웃 같은 학년·떨어뜨릴 짝은 **두 칸 모두에 한 줄씩**(`with` = 상대 칸 id), 성별은 `with ''`. 순서 = 칸은 `seatBoard_` 순(공간 이름 → 행·열), 한 칸 안에서는 성별 먼저, 그다음 이웃 위·아래·왼·오른쪽 순으로 같은 학년·짝. 짝 위반은 kind만 뜻이 있다 — 상대 이름·사유는 서버가 보는 사람 권한에 따라 거른다(결정 64). 좌석 아닌 칸·명단에 없는 학생의 배정은 건너뛴다.
- 성능: 가짜 1층 146석 + SA 51석(src/dev/FakeSeats.gs)에 180명 — 수십 ms(시험은 3초 기준).

## 동작 메모(R15, 2026-11-12)

**RoomRules** — 기숙사 방 초안(F8 [초안 만들기])·빨간 표시·정원 현황판. 입력은 시트 행 그대로(rooms·이번 기간 등록생 `{id, gender, grade}`·status_changes·avoid_pairs·기준일·seed). 학기마다 전체 재배정이라 지난 배정은 보지 않는다.

- 대상 = 등록생 중 기준일 `statusOn_(…, '기숙사', ymd) === '입실'`. 잘못된 날짜는 Error.
- 방 성별(층마다 고정, 결정 64 ②)과 같은 학생만. ASSUMPTION: 성별이 빈 방은 아무도 받지 않는다. 정원(capacity, 정수로 내림)을 넘기지 않고, 자리가 없으면 `unplaced` + 경고 `… 학생: 들어갈 방이 없습니다(정원)`.
- 점수: 같은 학년만 있는 방 1(두 명 이상일 때 — ASSUMPTION: 한 명 방은 위반 아님), 같은 방 떨어뜨릴 짝(scope `방`·`둘 다`, 살아 있는 행) 10. id 순 정렬 뒤 seed로 섞은 차례로 점수가 가장 적게 느는 방(같으면 사람이 적은 방, 그래도 같으면 방 순)에 넣고, 같은 성별 방 사이 맞바꾸기·빈자리 옮기기로 점수를 줄인다(최대 30회, 지역 최적). 피할 수 없으면 `violations`에 남긴다. 같은 입력 + 같은 seed = 같은 결과(행 순서 무관).
- `roomViolations_`: 정원 초과·같은 학년은 방마다 한 줄, 떨어뜨릴 짝은 짝마다 한 줄(모두 `studentId ''`), 성별은 학생마다(`studentId` = 그 학생). 짝 상대는 서버가 권한에 따라 거른다(결정 64). 없는 방(취소 포함)·명단 밖 학생·겹친 배정 행은 건너뛰거나 한 번만 센다.
- 정원이 남으면 '같으면 사람이 적은 방' 규칙 때문에 1~2명 방이 많이 생긴다(허용되는 동작 — 방을 가득 채우는 쪽을 원하면 규칙을 바꿔야 한다).
- `roomBoard_`: 공석 = 방마다 max(0, 정원 − 인원)을 더한 값(정원 초과 방이 있어도 층·성별 합계 공석은 음수가 되지 않는다), 정원 초과는 인원 그대로. 층 줄은 (층, 성별)마다 방 순서대로, `byGrade` = {학년: 인원}. 가득 찬 경우(남 48·여 92, 4인실 35방) 시험 통과.

## 동작 메모(R23, 2026-11-19)

**TimetableRules** — F9 시간표 제출(학생 제출 → 학부모 동의 → 담당교사 확인). 열은 `fixed_schedules` 그대로(새 열 없음). 권한(누가 어떤 행동을 하는지)은 서버 `requirePermission_`이 정하고, 규칙은 상태와 기간만 본다.

- 제출 기간 `ttSubmitWindow_`: 매월 `timetable.submit_start_day`(기본 25)일 ~ `timetable.submit_end_day`(기본 `last` = 말일)에 **다음 달** 시간표를 낸다. 설정이 1~31 정수·`last`가 아니면 기본값, 그 달 말일보다 크면 말일(시작 30 → 2월은 28·29일). 시작 > 끝이면 늘 닫힘(이유 '설정이 잘못'). 닫혀 있으면 `start·end·month`는 **다음** 기간과 그 적용월.
- 입력 `ttValidateEntries_`: 요일 `월`~`일`, 구분 `학`·`가`만(`없음`은 학생이 고르지 않는다 — 빈 목록이 `없음` 행 1개가 된다, 결정 31), 블록은 `parseBlockSpec_`(ALL 또는 HH:mm-HH:mm;…)로 오류 없이 읽혀야 하고 저장은 정규 표기. 같은 요일 행끼리 겹치면 오류(ALL은 그 요일의 어떤 행과도 겹침, 맞닿기만 하면 괜찮음). 다른 요일은 상관없다.
- 상태 기계 `ttTransition_`(한 학생·한 달의 살아 있는 행이 **함께** 움직인다, `enteredBy`는 R24):

  | 지금 상태 | submit(학생) | withdraw(학생) | agree(학부모) | unagree(학부모) | parentReturn(학부모) | confirm(교사) | unconfirm(교사) | teacherReturn(교사) | teacherEnter(교사·관리자, R24) |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | 없음 | 제출 | × | × | × | × | × | × | × | 확정(대신 입력) |
  | 제출 | 다시 제출 | 취소 | 동의 | × | 돌려보냄(학부모, 사유 선택) | × | × | × | 대체 → 확정(경고) |
  | 동의 | 다시 제출 | 취소 | × | 제출 | × | 확정 | × | 돌려보냄(담당교사, **사유 필수**) | 대체 → 확정(경고) |
  | 확정(학생) | 다시 제출(경고) | × | × | × | × | × | 동의 | × | 대체 → 확정(경고) |
  | 확정(대신 입력) | 다시 제출(경고) | × | × | × | × | × | × (다시 대신 입력) | × | 대체 → 확정(경고) |
  | 돌려보냄(`반려`) | 다시 제출 | 취소 | × | × | × | × | × | × | 대체 → 확정(경고) |

  - **대신 입력 `teacherEnter`**(결정 84, R24): 선생님 답 "마감 놓치면 지난달 그대로가 원칙, 필요하면 담당교사가 대신 입력". 학생 제출(`submit`)은 그대로 기간 안에만. 담당교사·관리자는 **기간과 상관없이 이번 달·다음 달** 시간표를 넣는다(ASSUMPTION: 지난달·다다음 달은 거부). 살아 있는 행을 모두 `cancel`, 새 행을 바로 `확정`(`submitted_at`·`parent_agreed_at` 빈칸, `teacher_confirmed_at` = now — 학부모 동의 단계 없음). 빈 목록은 `없음` 행. 대체하면 경고, 이번 달 2일 이후면 "그날부터 반영" 경고.
  - **새 열 없음.** 누가 입력했는지(`ttMonthState_.enteredBy`)는 `확정` + `parent_agreed_at` 빈칸 = '담당교사'(보통 흐름 확정은 늘 학부모 동의 시각이 있다). 적용 시작일은 `teacher_confirmed_at`, 바뀌기 전 시간표의 마지막 날은 취소 행의 `updated_at`(Db가 적는 취소 시각)으로 정한다 — 그래서 달 중간에 바꿔도 **지난 날의 출석부·격자가 바뀌지 않는다**. 누가 넣었는지(이메일)는 공통 열 `created_by`와 audit_log.
  - 대신 입력한 달은 `unconfirm` 불가(동의 없는 '동의' 상태가 생기므로) — 다시 대신 입력해 고친다. 학생은 제출 기간 안이면 그 달도 다시 낼 수 있다(그러면 동의·확인을 다시).
  - 보통 흐름에서 늦게 확인한 달(예: 4/3 확인)은 지금처럼 적용월 1일부터 쓴다(학부모 동의 시각이 있으므로).

  - **돌려보냄**(총괄 보충): 저장 값은 기존 어휘 `반려`, 화면 이름은 '돌려보냄'. 학부모 [동의하지 않습니다]는 제출 단계에서, 담당교사는 확인(동의) 단계에서 돌려보낸다. 담당교사가 돌려보내도 `parent_agreed_at`은 남긴다 — `ttMonthState_.returnedBy`는 이것으로 누가 돌려보냈는지 가린다(비어 있으면 학부모). 사유는 `returned.reason`(공백·줄바꿈은 한 칸으로). 학생이 고쳐 다시 내면 동의·확인은 처음부터. 돌려보낸 달은 앞 달 시간표 유지, 미제출 목록(`ttMissing_`)에 든다.
  - ASSUMPTION(열린 질문): `fixed_schedules`에 사유 열이 없다. 지금은 저장 쪽(C37)이 `returned`를 audit_log 등에 남긴다. 학생 화면에 사유를 보이려면 열(예: `return_reason`)을 더할지 총괄이 정한다(시트 구조 변경).

  - `submit`: 오늘(`ctx.now`의 날짜)이 제출 기간이고 `month`가 그 기간의 적용월이어야 한다. 살아 있는 행은 모두 `cancel`(취소, 삭제 없음), 새 행을 `add`(status `제출`, `submitted_at` = now, 동의·확인 빈칸) — **다시 내면 동의·확인은 처음부터**. 상태가 섞인 달(`혼합`, 옛 행·손으로 고친 시트)은 거부.
  - `agree`·`confirm`은 `parent_agreed_at`·`teacher_confirmed_at` = now, `unagree`·`unconfirm`은 그 칸을 비운다. 동의·확인은 제출 기간 밖에도 된다(늦은 확인). `unconfirm`은 이미 시작한 달이면 경고(다시 확인할 때까지 출석부는 앞 달 확정 시간표).
  - `ok:false`면 `reason`만 있고 바꿀 행은 없다. 잘못된 `month`·`now`·빈 학생·모르는 `action`은 Error.
- "확정 전에는 기존 시간표 유지": 출석부는 지금처럼 `effectiveFixedRows_`를 쓴다(확정 행이 있고 제출·동의가 없는 가장 최근 달). 그래서 제출·동의·반려 중인 달(확정 행이 없음), 확인을 거둔 달, 확정 뒤 다시 낸 달은 앞 달 확정 시간표가 이어진다. 확정한 `없음` 달은 앞 달이 이어지지 않는다(결정 31).
- R23은 `effectiveFixedRows_`의 달 고르기를 바꾸지 않았다(확정·반려가 섞인 달을 만들지 않음, R3의 행 단위 반려 동작은 그대로). R24에서 그날 살아 있던 행·적용 시작일만 더했다.
- `ttCopyPrevious_`: 적용월의 **앞 달에 출석부가 쓰던** 확정 시간표(`effectiveFixedRows_(…, 앞 달 말일)` — R24: 달 중간 대신 입력도 반영 — 앞 달을 새로 확정하지 않았으면 그보다 앞 달에서 이어진 것)를 제출 초안 `entries`로(정규화·정렬). 저장하지 않는다. 확정 시간표가 없거나 `없음` 달이면 빈 초안·`fromMonth ''`. 옛 행이 지금 입력 검사에 걸리면 빈 초안.
- `ttMissing_`: 마감 뒤 담당교사에게 보일 미제출 학생 = 그 달 살아 있는 행이 없거나 `반려`인 학생.
- ASSUMPTION(열린 질문): ① 기간을 놓치면 그 달에는 낼 수 없고 앞 달 확정 시간표가 그대로 이어진다(교사 대신 입력·기간 연장 없음). ② 학부모 동의 없이 교사가 바로 확정하지 않는다(0단계 진단 뒤 학부모 접속이 어려우면 다시 정한다). ③ PRD F9의 '평일 종료 유형(23:00/23:50)' 선택은 `fixed_schedules`에 열이 없어 이번 규칙에 넣지 않았다(지금은 `enrollments.end_type`).

## 동작 메모(R25, 2026-11-20) — 규칙 문구 정리

`docs/design/writing.md`를 기준으로 규칙 함수가 화면에 내보내는 글(`errors`·`warnings`·`reason`·`blocked`·`note`)만 고쳤다. **반환 모양·키·저장 값은 그대로다.**
- 그대로 둔 것: 시트에 저장하는 값(`cancel_reason`의 `[자동] …`, OUT 자동 취소 사유, status_changes의 `reason`·`memo`, `[일괄]`·`[임시]` 머리말), 코드로 비교하는 판정 값(`outDismissalGate_.reason`, 좌석 `vacant.reason`, 위반 `kind`, ambiguous `reason`), 개발자 오류(`throw new Error` — 부르는 쪽 버그).
- 틀: "무엇이 → 어떻게 고치나" 두 문장, 마침표로 끝냄, 합니다체, 사과·탓·시스템 말 없음, 기계 조사(`을(를)` 등) 없음(시험 `tests/rules/wording.test.js`가 지킨다), '이 기간' → '운영 기간', 학생 화면 상태 이름은 '돌려보냄'·'학부모 동의'(`ttStatusKo_`), 출처 코드는 '입퇴실'·'급식 변경'·'명단 업로드'(`mealSourceKo_`), 요일 유형은 '월~목'·'금요일'…(`schedDayTypeKo_`).
- 날짜는 `ymdKo_`(예: 3월 26일(금)), 달은 `ymKo_`(예: 4월). 기준일(today 등)을 아는 곳은 해가 다르면 연도를 붙인다.
- **예외: 근무(DutyRules) 경고는 앞머리에 'yyyy-MM-dd'를 그대로 둔다** — `Duty.gs`가 앞 10글자로 날짜를 읽고 `dtyWarnText_`로 바꿔 보인다.
- 글자로 맞추는 곳: MoveRules는 MealRules의 '덮는 기록' 경고를 `mealCoverWarnHead_`(한 곳)로 찾는다. 기능 쪽 `Duty.gs`(운영 안 하는 날 근무 경고)·`Roster.gs`(기록과 명단이 다른 경고)·`Meals.gs`(' 학생의 ')·`Rooms.gs`·`SeatDraft.gs`(학생·좌석 id를 이름으로 바꿈)가 문구 조각을 쓴다 — 이 PR에서 Duty.gs·Roster.gs의 찾는 글자를 새 문구에 맞췄다.
- ScheduleRules의 "방학 블록이 모두 잘못돼 학기 블록을 씀" 경고는 경고 글자 대신 경고 수로 판정한다(같은 동작).

## 동작 메모(R24, 2026-11-27) — 6단계 공개 판정표·상담

근거: `docs/plan/stage6-rules-draft.md` 2절(판정표)·3.3·3.4, 결정 89~97·101. 학생·학부모 신원은 `portalWho_()`(결정 82)가 정하고, 서버가 `viewer`를 만들어 넘긴다.

- **열 이름** = S6-0 Schema(`docs/plan/s6-0-design.md` 2절, 시트 열이 기준). `Stage6Rules.gs` 머리말에 옮겼다. 이수 계획·탐구의 학부모 공개는 줄마다 `show_to_parent`, 진로 프로필은 `parent_fields`, 합의 사항은 `agreement_to_parent`. 이수 계획은 `state`(계획·확정)와 `status`(유효·취소)가 따로다. 상담 신청은 `wish_dates`·`linked_note_id`, 반려·취소 사유는 `cancel_reason` 한 칸.
- **`s6Visible_`**: 판정표를 상수 `S6_TABLE`로 둔다. 서버는 돌려받은 칸만 응답에 담는다(`s6Pick_`). 확정한 칸:
  - 피드백은 학부모 —(결정 91), 학생 상담은 날짜·교사·합의 사항만(유형·내용 없음, 결정 94), 담임의 상담 신청은 날짜·주제·상태만(메모 없음, 결정 96), 반려 사유는 학생에게 보임(결정 95).
  - 학부모 진로 프로필은 `opts.isLatest`(가장 최근 제출 버전)일 때 공개 항목만(결정 89). 이수 계획·탐구는 그 줄의 `show_to_parent`가 TRUE일 때 정해진 칸만. 상담은 `show_to_parent`가 TRUE일 때 날짜·교사 + `agreement_to_parent`가 TRUE인 합의 사항(결정 90).
  - 탐구 원본 파일 id(`file_id`)는 관리자만(결정 100), '이름 다름'(`name_mismatch`)은 교사만(결정 93).
  - 학생·학부모는 취소된 기록을 보지 않는다(학생 본인 상담 신청만 예외 — 취소·반려 사유 확인). 공개를 거두면 다음 응답부터 바로 사라진다(결정 92, 흔적 없음 — 켜고 끈 기록은 서버가 audit_log에).
  - `role`은 서버가 정한다: `assigned` = **그 기록의 `term_id` 운영 기간**에 그 학생의 담당교사였던 사람(결정 97 — 권한 키는 '지금' 담당을 보므로, 지난 기록은 기능 함수가 기록의 `term_id`로 다시 판정해 넘긴다), `homeroom` = 자기 반 담임, 그 밖의 교사는 `none`. 학생 `isSelf`·학부모 `isChild`가 아니면 [].
  - 가상 칸 `teacher_name`: 학생에게는 `teacher_email` 대신 이 칸을 준다(서버가 이름으로 채움).
  - 학부모 진로 프로필: 공개 항목이 하나라도 있으면 그 항목 + `submitted_at`(낸 날, R24b·C50 — 시안 p-career). `version`은 내보내지 않는다. 공개 항목이 없으면 [](냈는지조차 모른다).
  - 학생 상담 결과에 `agreement_to_parent`(학생 본인이 켠 '부모님께 보이기' 상태, 결정 90 — '내 상담 기록' 토글). 학부모에게는 이 칸을 내보내지 않는다(공개된 합의 사항 글만).
  - `created_at`(공통 열): 상담 신청(신청한 날)과 피드백(쓴 날)에만 판정표에 넣었다(R24b, C49-A). 관리자·담당교사·담임·학생 본인은 보고 학부모는 —. 다른 기록은 날짜 칸이 따로 있다(`submitted_at`·`recorded_at`·`date`·`confirmed_at`).
  - `show_to_parent`가 FALSE인 상담은 합의 사항을 공개했어도 학부모에게 그 상담 자체가 보이지 않는다(총괄 승인).
- **`s6RoleForRow_`**(R27, 결정 97·104): 기록 한 건을 보는 자격. 학생·학부모·관리자(`base.role`)는 그대로, 학사 교사(`base.hallTeacher`)는 **그 기록의 기간(`termId`)에 그 학생의 담당이었거나 지금(`base.nowTermId`) 담당이면** `assigned`, 아니면 `base.role`이 담임이면 담임, 그 밖은 `none`(→ `s6Visible_` = []). 이메일은 대소문자·앞뒤 공백을 무시한다. 상담일지는 `term_id` 열이 없으니 부르는 쪽이 `date`가 속한 기간(`termOnDate_`)을 넘긴다. 짝인 권한 키 표시 `pastAssigned`(Auth.gs, 6단계 보기 키 6개 — `career`·`plan`·`inquiry`·`feedback`·`counsel.request`·`timeline`의 `.view`)는 지난 기간 담당이었던 교사(`facts.wasAssigned`)도 첫 줄을 통과시키므로, **이 키를 쓰는 기능은 반드시 기록마다 이 함수 + `s6Visible_`로 거른다.** 쓰기 자격이 아니다(쓰기 키는 지금 담당만, `s6CanWrite_`가 학사 입실을 따로 본다). 관리자이면서 학사 교사인 사람은 기능이 `base.role`에 관리자를 넣지 않고 먼저 이 함수로 담당을 본 뒤, 담당이 아니면 관리자로 정한다(`crqViewer_`·`carViewer_`: 본인 > 담당 > 관리자 > 담임 — 담당 학생의 신청 처리·피드백을 위해). 규칙은 `base.role`이 관리자면 그대로 돌려주므로 탐구의 `file_id`(관리자만) 판정은 바뀌지 않는다.
- **`s6CanWrite_`**: 학생 본인(진로 제출·공개 `profile.*`, 이수 계획 `plan.edit`·공개 `plan.publish`, 탐구 올리기·진행·공개, 상담 신청·취소, 합의 사항 공개 `note.publish`)·담당교사(이수 계획 확정, 피드백 쓰기·취소 `feedback.write`·`feedback.cancel`, 상담일지 쓰기·고치기·취소 `note.write`·`note.revise`·`note.cancel`)·담당교사와 관리자(상담 신청 처리). 담임은 쓰지 않는다. `ctx.active`(**오늘** 학사 입실 — 기록의 날짜가 아님, 임시 퇴실도 false)가 아니면 누구도 새로 쓰거나 고치거나 취소하지 못하고, 학생의 공개 켜기·끄기도 막힌다(결정 97·105 — 보기는 그대로). 대상이 아닌 것: 2OUT 학부모 면담 기록(`Counsel.gs` saveOutMeeting·cancelOutMeeting — 퇴실 확정 전에 쓰며 이 함수를 타지 않는다), 관리자의 탐구 원본 정리(결정 100).
- **`counselRequestsToClose_`**(R30, 결정 105): 오늘 학사 입실이 아닌 학생(일반·임시 퇴실, 학사 기록 없음)의 '신청'·'확정' 신청을 `status` 취소·`cancel_reason` '퇴실'로 닫을 목록. 기능이 퇴실 저장 때와 밤 작업에서 부른다(앞날 퇴실은 그날부터 — 총괄 가정 ②). 반려·완료·취소된 신청은 건드리지 않는다.
- **`s6TimelineView_`**(R28, 시안 t-timeline — `s6Timeline_`를 대신함, 쓰던 기능 없음): 운영 기간 묶음(시작일이 늦은 기간이 위). 묶음 = 그 학생이 등록된 기간 + 줄이 있는 기간. 기간마다 `s6RoleForRow_`(그 기간) → `s6Visible_(viewer, 'timeline')`이 비면 묶음째 뺀다: 지금 담당·관리자 = 전부, 전 담당 = 자기 기간만, 담임 = 이번 기간만(결정 104 총괄 가정), 그 밖·학생·학부모 = 없음. 관리자이면서 학사 교사는 `base.adminToo`(담당 기간은 assigned, 그 밖은 admin). 줄 없는 기간도 묶음은 남는다 — 묶음마다 `emptyText`·`emptyHelp`(이번 기간 '아직 기록이 없습니다.' + 도움말, 지난 기간 '이 기간에는 기록이 없습니다.' + 빈칸, R31). **앞날 기간(R31):** `ctx.today`보다 늦게 시작하는 기간(다음 기간 명단을 미리 올린 것)은 묶음에서 뺀다. 그래서 이번 기간이 아닌 묶음은 모두 지난 기간이다. 그 기간에 줄이 있으면(날짜 오입력) 숨기지 않고 이번 기간 묶음에 넣고, 이번 기간이 없으면(퇴실) 뺀다. `today`가 비면 거르지 않는다(부르는 쪽이 넘긴다). 줄 글:
  - 진로 프로필 'n번째 기록을 냄'(아래 줄 없음). 이수 계획은 같은 시각에 저장한 줄을 묶어 'g학년 s학기 · n과목을 고름', 같은 시각에 확정한 줄을 묶어 '… n과목 확정'(아래 줄 = 과목 이름).
  - 상담 신청 '주제 상담 신청'(희망 날짜 · 상태 — 메모는 넣지 않음, 결정 96; 학생이 취소한 신청은 뺌). 상담 '교사 이름 · 유형 상담'('합의: …' — 내용은 넣지 않음. 유형은 판정표에서 교사 셋 모두 ALL이라 넣는다). 상담일지는 `term_id`가 없어 `date`로 기간(`s6TermOf_`).
  - 탐구: 같은 `file_id`를 묶어 '기록 파일 올림 · 새 기록 n건'(시각 = 묶음의 가장 늦은 `created_at`, `name_mismatch`가 하나라도 있으면 꼬리표 '이름 다름'), 진행이 '관심'이 아닌 기록은 제목 줄(진행 · 피드백 n건, 시각 = `updated_at` — ASSUMPTION: 진행을 바꾼 시각 칸이 없음).
  - OUT '1OUT · 항목'. 출결은 기능이 `attResultTotals_`로 낸 묶음을 받아(`attendance: [{termId, month, totals}]`, 이번 기간은 달마다·지난 기간은 month '') 'n월 출결 요약'·'기간 이름 출결 요약' + `s6AttendanceText_`. 학원·가정 일수는 `totals.학습량.missedDays`의 '학'·'가'(없는 옛 묶음이면 싣지 않음). 출석 일수 = `days` − 결석. 탐구 올림 줄의 `ref.id`는 묶음의 첫 기록 id다(`file_id` 값은 관리자만 보는 칸이라 싣지 않는다).
  - 보기 칩 `chips`(전체·진로·탐구·상담·OUT·출결 → kind 묶음)와 빈 상태 글 `empty`도 돌려준다.
- **`counselRequestCheck_`**: 희망 날짜 1~3개(오늘 포함 이후·중복 없음, 결정 95), 주제는 생활·학습·진로·진학·기타 다섯 가지로 고정(결정 103, PRD F17 — 상담일지 유형 `counsel.types`와 묶지 않는다), 메모 500자, 처리되지 않은(신청·확정) 신청이 있으면 거부.
- **`counselRequestNext_`**: 신청 → 확정(`decided_date` = 희망 날짜 중 하나, 결정 103: 다른 날이면 반려 + 사유) / 신청·확정 → 반려(`cancel_reason` 필수 200자, 학생에게 보임. 확정 뒤 상담을 못 한 경우도 반려 — 화면 버튼만 '상담 못 함') / 확정 → 완료(`linked_note_id`) / 신청·확정 → 취소(학생 본인, `cancel_reason` 선택). 완료·반려·취소는 끝.
- **`counselNoteCheck_`**: 6단계 칸만(기본 칸은 `CounselLog.gs` `cnlValidate_`). 합의 사항 1000자. 합의 사항 학부모 공개는 학생만 켠다(`opts.byStudent`, 총괄 승인) — 교사 저장은 늘 FALSE. 참고 버전은 그 학생의 살아 있는 버전, 진로·진학 상담인데 비면 경고. 신청 연결은 '확정' 신청만.

## 동작 메모(R25, 2026-11-27) — 진로 프로필·이수 계획

근거: stage6-rules-draft 3.1, 결정 14·15·89·92·98·99·101. 열 이름은 `Stage6Rules.gs` 머리말. 편제표·권장 과목은 **행 배열을 인자로** 받는다(시트 읽기는 기능 쪽): 편제 행 = 설정 시트 `curriculum_courses`(결정 102) `entry_year, grade, semester, choice_group, pick_n, course, status`, 권장 과목 행 = `course_recommendations`(결정 102) `base_year, university, unit, core_courses, recommended_courses, source_url, source_title, note, status`(과목 여럿은 `;`). 두 탭 모두 `status` 취소 행은 쓰지 않는다.

- `careerProfileCheck_`: 희망 1~3순위(1순위 필수, 중복 없음, 순위 순 저장), 목표 진학 0~6개(대학·학과 필수), 글 칸 1000자. 희망·목표는 JSON 글자 한 칸씩(초안 4절).
- 버전(F15 덮어쓰지 않음): `careerNextVersion_`은 취소 행까지 세어 번호를 다시 쓰지 않는다. `careerLatest_`는 살아 있는 가장 큰 버전. 새 버전의 공개 항목은 `careerNextParentFields_`로 이어받는다(결정 89). 학부모에게는 최근 버전만 — `s6Visible_(…, {isLatest})`.
- `careerPublishPlan_`: 적지 않은 항목은 그대로, 모르는 항목은 오류, 거둔 항목이 있으면 학생 안내 '학부모님이 이미 보신 내용은 되돌릴 수 없습니다.'(결정 92). 켜고 끈 기록은 서버가 audit_log.
- `careerMissing_`(결정 98): 마감일(`term.career_due`)이 없거나 오늘이 마감 전이면 []. 대상 = 그 기간 등록생 중 오늘 학사 입실인 학생: 마감일에 입실이었으면 마감일부터, 마감 뒤 입실했으면 **입실일 + 14일**부터 센다. 제출 = 그 기간(`term_id`)의 살아 있는 버전. 마감일에 입실이었다가 퇴실 뒤 다시 들어온 학생은 유예 없이 센다(총괄 승인).
- 이수 계획(결정 99): `coursePlanCheck_` — 편제에 없는 과목·택N 초과(F15)·같은 학년·학기 같은 과목 두 번은 오류. 택N이 비거나 0인 묶음(공통·필수 — S6-0 제안: 필수는 `choice_group` 빈칸·`pick_n` 0)은 개수를 보지 않는다(총괄 승인). 확정 줄을 빼면 경고. `course_plans`는 `state`(계획·확정)와 `status`(유효·취소)가 따로다(S6-0). `coursePlanDiff_` — 과목 줄마다: 같은 줄은 그대로(확정 유지), 새 과목은 새 줄(`state` 계획, `status` 유효, `term_id` = 쓴 때의 기간), 빠진 과목은 `status` 취소. 같은 계획을 다시 저장하면 0건. 새 줄의 `show_to_parent`는 늘 FALSE(R29 총괄 확정 — 학생이 과목마다 고른다, 기본 비공개). 그대로 둔 줄은 건드리지 않아 켠 상태가 남고, 과목을 바꿔 생긴 줄은 꺼진 채 시작한다. **결정 89의 '이어받기'는 진로 프로필 버전 사이의 항목 공개에만 해당한다**(이수 계획에는 이어받기가 없다). `coursePlanConfirm_` — 담당교사 확인 = `state` 계획 → 확정 + `confirmed_by`·`confirmed_at`(이미 확정은 0건, 취소·다른 학생 줄은 오류).
- `courseRecsFor_`: 대학 이름 정확히, 모집단위 정확히 → 없으면 서로 포함하는 것 모두(match 'partial', 판정하지 않고 후보로). 그 대학의 최신 기준 연도만(`opts.baseYear`로 고정). 과목 이름은 `course_name_map.csv`(`opts.nameMap`)로 맞춘다.
- `careerDroppedPicks_`(디자인2 제안, 총괄 승인): 살아 있는 이수 계획 줄 중, 넘긴 편제에 같은 입학년도·학년·학기·선택군·과목의 살아 있는 줄이 없는 것. 넘긴 편제에 나오는 입학년도만 본다(올리기 미리 보기에서 그 해 표만 넘겨도 된다). 쓰는 곳: 올리기 미리 보기 "이 과목을 고른 학생 n명", 학생 화면 '교육과정에서 빠진 과목'.
- `coursePlanPendingCount_`: 담당 학생 중 살아 있는 `state` 계획 줄이 하나라도 있는 학생 수(담당교사 홈 '이수 계획 확인 n명').
- `curriculumSavePlan_`(결정 102, 코딩A S6-1 `Curriculum.gs` `curPlan_`과 같은 결과 — 코딩A가 바꿔 끼움): 올린 표에 나오는 입학년도(편제)·기준 연도(권장 과목)의 기존 살아 있는 줄과 견준다(다른 해는 그대로). 맞추는 순서: ① 내용이 모두 같은 줄 = 같은 줄 ② 같은 자리(편제 학년·학기·선택군·과목 / 권장 과목 대학·모집단위)의 기존 줄 = 바뀌는 줄(`changed`, 옛 줄 취소 `why:'changed'` + 새 줄) ③ 남은 새 줄 = 추가 ④ 짝 없는 기존 줄 = 빠지는 줄(`removed`, 취소 `why:'removed'`). 같은 표를 두 번 올리면 0건. 같은 내용 기존 줄이 둘이면 뒤의 줄을 남긴다(curPlan_과 같음). 권장 과목에서 대학·모집단위가 겹치면 뒤의 줄만 쓰고 경고. 검사 오류가 하나라도 있으면 `ok` false, 바꿀 것 없음: 편제 입학년도 4자리·학년 1~3·학기 1~2·과목·택N 정수·같은 자리 두 번 / 권장 과목 기준 연도 4자리·대학·모집단위·출처 주소(http(s)). 열 이름 줄·표준 과목 이름·택N 맞춤 같은 붙여넣기 검사는 기능 쪽(`curParse_`).
- `careerDropWarnings_`: 빠지는 편제 줄(`removed`) 중 살아 있는 이수 계획 줄로 고른 학생이 있는 과목과 서로 다른 학생 수(미리 보기 "이 과목을 고른 학생 n명"). 택N만 바뀐 줄은 과목이 남으므로 세지 않는다.

## 동작 메모(R26, 2026-11-27) — 탐구 기록(신한고 탐구발견)

근거: PRD F16, stage6-rules-draft 3.2, 결정 17·93·100. 시험 파일은 가짜 학생으로 만든 `tests/fixtures/discovery/fake-export.json`.

- **파일 모양은 ASSUMPTION**: 탐구발견 앱의 내보내기 명세가 이 저장소에 없다. `InquiryRules.gs` 머리말의 모양(`records[]`의 `id·createdAt·source·standards·subject·title·question·events`)으로 읽고, 명세를 받으면 `inquiryRecordOf_` 한 곳만 맞춘다. `topic.title`·`topic.question`, `standards`의 `{code}`, `liked:true`도 읽는다.
- `inquiryParse_`: 12MB·1,000건 초과(F16, 탐구발견과 같은 기준), JSON 아님, `app !== 'shinhan-discovery'`·`schema !== 1`, id 없는 기록, 시각을 읽을 수 없는 기록은 오류(그때 records []). 시각은 KST 'yyyy-MM-ddTHH:mm:ss'(Z·+09:00 표시가 있으면 바꾸고, 없으면 KST로 본다). 같은 id가 파일 안에 여럿이면 본문(시각·출처·성취기준·과목·제목·질문)이 같을 때 반응 이벤트만 합치고(관심 표시 = 시각 순 마지막 like/unlike, 없으면 `liked`), 다르면 오류. 출처 `chatgpt`·`example`·`default` → 'ChatGPT'·'연결 예시'·'기본 추천', 모르는 출처는 '기본 추천' + 경고(ASSUMPTION). 성취기준은 2개까지.
- 신원은 로그인 계정(부르는 쪽이 `studentId`를 넘김). 파일 속 이름이 `opts.accountName`과 다르면(띄어쓰기 무시) 받되 경고 '파일 속 이름이 다릅니다. 내 기록이 맞나요? 맞으면 그대로 올려 주세요.' + `nameMismatch`(결정 93) → 새 행 `name_mismatch` TRUE(교사 화면 표시).
- `inquiryMergePlan_`: 그 학생의 살아 있는 행과 `source_id`로 맞춘다. 본문 같음 → 관심 표시가 다를 때만 `liked` 한 칸(**같은 파일 두 번 = 0건**), 본문 다름 → `conflicts`(덮어쓰지 않음). 학생이 덧붙인 진행·링크·메모·공개는 건드리지 않는다. 새 행은 진행 '관심'·`show_to_parent` FALSE·`file_id`·`term_id`(올린 때의 기간). 취소된 행은 없는 것으로 본다.
- `inquiryProgressCheck_`: 진행 관심·진행 중·완료, 결과물 링크 http(s)만·500자, 메모 500자. 적지 않은 칸은 patch에 넣지 않는다.
- `inquiryCleanupTargets_`(결정 100): 살아 있고 `file_id`가 있는 행 중, 그 학생이 오늘 학사 퇴실(임시 퇴실 제외 — 돌아올 학생)이고 퇴실일 + 1년 ≤ 오늘인 것. 졸업은 학년 일괄 퇴실(R20)이라 퇴실과 같다. 2월 29일 퇴실은 다음 해 3월 1일부터. 정리(Drive 원본 삭제, 행 '취소', audit_log)는 관리자가 확인해 서버(C52)가 한다 — 자동 삭제 없음.

## 동작 메모(R32, 2026-12-24) — 관리자 설정·교사 계정(8단계)

근거: `docs/plan/stage8.md` R32, `docs/design/stage8/screens.md`(D28), `docs/contracts/vocabulary.md` '설정 키' 표, `docs/design/writing.md`.

**SettingRules**(D28 시안 `docs/design/stage8/screens.md`에 맞춤)
- 키 = `Schema.gs DEFAULT_SETTINGS` 22개(시험이 키·기본값을 맞춘다). 키를 만들거나 없애지 않는다. 이 화면 밖: `study.holiday.start`·`end`(설정 행이 없고 기본값 `CAL_HOLIDAY_DEFAULT`), `out.instant_rule_ids`(OUT 항목 화면 `setOutInstantRule`) — `settingSpec_`이 null.
- 묶음(이 순서, 시안과 같음): 자습 시간 8 · 급식 1 · 특이사항 3 · 출석부·인쇄 5 · 시간표 제출 2 · 고르는 목록 3. 화면 이름도 시안과 같다.
- 종류 6가지와 고를 수 있는 값(`from`, `settingChoices_`):
  - 시각(`time`), 숫자(`number`), 목록(`list`), 한 줄 글(`text`)
  - 정해진 것 중 고르기(`subset`): `exception.auto_out_types` ← 지금 `exception.types` / `attendance.end_type_day_types` ← 월~목·금·토·일·휴일(`CAL_BASE_DAY_TYPES`) + `ctx.dayTypes`(특별 요일 유형). 휴일은 결정 72로 코드가 받는 값이라 넣었다(시안에는 없음).
  - 짝 목록(`pairs`): `exception.type_short` — 왼쪽 ← 지금 `exception.types`(읽기만), 오른쪽 짧은 이름 2글자까지.
- 고치지 않는 키: `attendance.legend` — 출석부가 이 값을 읽지 않는다(범례는 `AttendanceSheet.gs SHEET_LEGEND` 고정 글). 검사하면 오류.
- 종류별 검사·다듬기:
  - 시각 `9:00` → `09:00`. 같은 요일 짝은 시작 < 종료(짝의 지금 값, 없으면 기본값).
  - 숫자: 1~28, 마감만 `last`도(29~31일은 없는 달이 있다 — 시안). 시작 > 마감은 오류(`ttSubmitWindow_`가 늘 닫힘이 된다).
  - 목록·고르기·짝: 빈 항목은 빼고 경고, 같은 이름 두 번·빈 목록은 오류(빈 값이면 읽는 쪽이 조용히 기본값으로 돌아가므로 막는다). 고르기는 고를 수 있는 값만.
  - 한 줄 글 20자. 빈 값은 오류(처음 값을 알려 준다 — 화면은 [기본값으로 되돌리기]로 `def`를 넣는다).
- **막기와 경고의 구분(시안 `a-set-list-blocked`·`a-set-list-warn`을 규칙으로 정함):**
  - 막기(errors): 기능이 그 이름을 쓰는 값 — `exception.types`의 병결·병지각·병조퇴·미인정지각·미인정조퇴·미인정결석(`attResultTable_`)·학사 내 프로그램(`PRG_TYPE_BASE`, 괄호 설명은 바꿔도 됨), 그리고 **다른 설정이 쓰는 값**(`exception.auto_out_types`에 든 이름은 유형 목록에서 뺄 수 없음 — 먼저 거기서 뺀다).
  - 경고만(warnings): **이미 기록된 값**을 뺄 때(`ctx.used` 건수, 0건이면 없음), 자동 1OUT에 새로 넣은 유형(지금부터 확정하는 것만, 결정 40), 짧은 이름이 없는 새 유형, 상담 유형의 '2OUT 학부모 면담'(빼고 저장 — ASSUMPTION, 읽는 쪽 `cnlTypes_`도 뺀다).
  - `exception.type_short`에서 유형 목록에 없어진 짝은 남아도 해가 없다(읽는 쪽이 쓰지 않음). 화면은 왼쪽을 지금 유형 목록으로 그리므로 저장할 때 빠진다.
- **짧은 이름이 비면 무엇이 찍히나(읽는 쪽 `attTypeShort_` 기준):** "앞 두 글자"가 아니라 **괄호 설명을 뗀 유형 이름 그대로**다(예: '대회 참가(교외)' → "대회 참가"). 괄호만 다른 이름의 짧은 이름이 있으면 그것을 쓴다.
- **목록 순서는 화면에 그대로 쓰인다**: `exception.types`(특이사항 유형 칩·고르기 순서), `counsel.types`·`event.kinds`·`facility.names`(고르는 순서) 모두 저장한 순서대로 보인다. 그래서 순서 바꾸기([위로][아래로])가 필요하다. 규칙은 어떤 순서든 받는다.
- **쓰이고 있는 값을 뺄 때:** 기능이 뺄 이름마다 건수를 세어 `ctx.used = {이름: 건수}`로 넘긴다.

| 키 | 세는 곳(탭 · 열, 취소 행 제외) | 경고 |
| --- | --- | --- |
| `exception.types` | `exceptions_<기간>` · `type` | 이미 적은 특이사항 n건은 그대로 남고 새로 고를 수만 없음 |
| `counsel.types` | 상담 파일 `counsel_notes` · `type` | 이미 적은 상담일지 n건 … |
| `event.kinds` | `events` · `kind` | 이미 적은 일정 n건 … |
| `facility.names` | `facility_logs_<기간>` · `facility` | 이미 적은 시설 사용 기록 n건 … |

- 읽는 쪽과 맞음: 검사를 통과한 값은 `excSettings_`·`calDefaults_`·`foodCutoff_`·`evtKinds_`·`facNames_`·`sheetSettings_`·`cnlTypes_`·`ttSubmitWindow_`·`prgTypeOf_`가 기본값으로 떨어지지 않고 그 값으로 읽는다(시험 `tests/rules/settings.test.js`가 실제 기능 파일을 불러 견준다).

**UserRules**
- 이 화면에서 주는 역할은 `admin`·`duty_manager`·`attendance`·`hall_teacher`·`homeroom`(이 순서로 저장). `student`·`parent`는 오류이고, 학생·학부모 계정은 고치거나 끄지 않는다(명단 올리기 몫).
- 추가: 이메일은 소문자·앞뒤 공백 없이 저장하고 모양을 검사한다. 대소문자를 무시하고 같은 이메일이 있으면 오류(꺼진 계정이면 '켜 주세요'). 이름은 1~20자, 역할은 하나 이상. 담임이면 반 '학년-반'(`1 - 03` → `1-3`, `sameClass_`가 읽는 모양), 담임이 아니면 반을 비우고 경고. 같은 반 담임이 이미 켜져 있으면 경고.
- 고치기: 이메일은 바꾸지 않는다(로그인 계정이 바뀌므로 — 새로 만들고 옛 계정은 끈다). 역할을 빼면 끄기와 같은 판정(`userGuard_`).
- 막음(오류): 자기 계정 끄기. 켜진 관리자가 하나뿐일 때 그 관리자의 `admin` 빼기·끄기(꺼진 관리자는 세지 않는다).
- 알림(경고만 — D28 시안과 같음): 학사 교사를 끄거나 역할을 뺄 때 지금 운영 기간 담당 학생 수(`ctx.counts.assignedStudents` — `enrollments` 지금 기간 · `teacher_email`), 끌 때 오늘 이후 근무표에 이 교사 이름이 있는 날 수(`ctx.counts.dutyLeft`), 유일한 출결 담당·근무표 담당이 빠질 때, 자기 관리자 역할을 뺄 때(다른 관리자가 있을 때). 막지 않는 까닭: 담당 학생·근무는 다른 화면에서 옮길 수 있고, 퇴직·휴직처럼 끄는 일이 먼저 필요할 때가 있다. 꺼진 교사의 이름은 기록에 그대로 남는다.
- 문구는 D28 시안 4절과 같게 맞췄다(규칙이 한 곳).
- `userActive_`·`userEmail_`·`userClass_`는 Auth.gs `isTruthy_`·`normalizeEmail_`·`sameClass_`와 같게 읽는다(시험).

## 동작 메모(R33, 2026-12-24) — statusRowOn_ 속도(T13 점검 4번)

- `statusRowOn_`(→ `statusOn_`·`isActiveOn_`·`tempLeaveOn_` 등 51곳)은 이제 `statusIndex_`로 그 학생·항목의 행만 본다. 묶음은 배열마다 한 번 만들어 보이지 않는 속성 `__statusIdx`(열거·JSON에 나오지 않음)로 붙이고, **배열 길이가 바뀌면 다시 만든다**(push로 행 추가). `readAll_`은 쓰기마다 새 배열을 돌려주므로(`invalidate_`) 시트에서 읽은 배열은 늘 맞다. 묶음 안의 행은 부를 때마다 상태·적용일·학생·항목을 다시 보므로, 행의 칸을 그 자리에서 바꿔도 결과가 맞다. 얼린 배열은 묶음을 붙이지 않고 그때 만든다.
- ASSUMPTION: 같은 길이로 원소를 바꿔 끼우거나 다른 학생·항목의 행을 그 자리에서 이 학생·항목으로 바꾸는 코드는 없다(src 전체 확인 — 바꾸려면 새 배열을 넘긴다).
- 결과는 옛 구현과 같다: `tests/rules/status_index.test.js`가 무작위 입력 600개 × 6질의(빈칸·공백·숫자 id·틀린 날짜·공백 일시·취소·요청 행)와 push·칸 바꿈·새 배열 뒤를 옛 구현과 같은 행 객체인지 견준다.

## 동작 메모(R34, 2026-12-24) — 시간표에서 고를 블록(T13 점검 1번)

- 시간표 행(`fixed_schedules.blocks`)은 블록 번호가 아니라 **시각**을 저장하고, 출석부는 그날 블록과 시각이 겹치면 학·가로 찍는다(`blockSpecCovers_`). 그 달 내내 요일마다 적용된다.
- `ttMonthSlots_`: 화면에서 고를 요일별 블록 = 그 달의 첫 그 요일 날짜의 **출석부 블록**(`resolveDayPlan_` 그대로 — 방학 블록이 없으면 학기 블록, 종료 시각 뒤 블록 빼기). 규칙을 두 곳에 적지 않는다. 전에는 `Timetable.gs ttcSlots_`가 '1일의 기간 종류' 블록만 골라, 방학 블록을 따로 두지 않는 기본 자료에서 8·1·2월(1일이 방학)이 0개였다.
- 달 가운데서 기간 종류가 바뀌고(학기 ↔ 방학) 바뀐 뒤 어느 요일의 블록이 달라지면 `mixed` true, `changeDate` = 종류가 바뀌는 첫 날, `notice` = '이 달은 8월 17일부터 자습 시간이 바뀝니다. 담당 선생님께 알려 주세요.'(화면 한 줄, 연결은 C 세션). 블록이 같으면 안내하지 않는다. 그런 달의 뒤쪽 날짜는 담당교사 대신 입력(결정 84, 입력한 날부터 적용)으로 맞추는 것을 권장안으로 두었다(선생님 확인 중).
- 기간 밖의 날짜는 `fallbackType`(부르는 쪽: 지금 기간 종류)으로 본다.
