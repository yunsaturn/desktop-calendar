import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvents } from '../src/core/ics.js';

const SEOUL = `BEGIN:VTIMEZONE
TZID:Asia/Seoul
BEGIN:STANDARD
DTSTART:19700101T000000
TZOFFSETFROM:+0900
TZOFFSETTO:+0900
TZNAME:KST
END:STANDARD
END:VTIMEZONE`;

const december = [new Date('2026-12-01T00:00:00+09:00'), new Date('2027-01-01T00:00:00+09:00')];

function parse(vevents, [start, end] = december) {
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', SEOUL, vevents, 'END:VCALENDAR'].join('\n');
  return parseEvents(ics.replace(/\n/g, '\r\n'), start, end);
}

const starts = (events) => events.map((e) => e.start.toISOString()).sort();
const kst = (text) => new Date(`${text}+09:00`).toISOString();

test('시간이 있는 일정', () => {
  const [event] = parse(`BEGIN:VEVENT
UID:a
SUMMARY:치과
DTSTART;TZID=Asia/Seoul:20261203T100000
DTEND;TZID=Asia/Seoul:20261203T110000
END:VEVENT`);
  assert.equal(event.title, '치과');
  assert.equal(event.allDay, false);
  assert.equal(event.start.toISOString(), kst('2026-12-03T10:00:00'));
  assert.equal(event.end.toISOString(), kst('2026-12-03T11:00:00'));
});

test('종일 일정은 끝 날짜가 다음 날 0시다', () => {
  const [event] = parse(`BEGIN:VEVENT
UID:a
SUMMARY:성탄절
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
END:VEVENT`);
  assert.equal(event.allDay, true);
  assert.equal(event.start.toISOString(), kst('2026-12-25T00:00:00'));
  assert.equal(event.end.toISOString(), kst('2026-12-26T00:00:00'));
});

test('다른 달 일정은 빼고, 달에 걸친 일정은 넣는다', () => {
  const events = parse(`BEGIN:VEVENT
UID:november
SUMMARY:11월 30일 종일
DTSTART;VALUE=DATE:20261130
DTEND;VALUE=DATE:20261201
END:VEVENT
BEGIN:VEVENT
UID:crossing
SUMMARY:연말 여행
DTSTART;VALUE=DATE:20261230
DTEND;VALUE=DATE:20270103
END:VEVENT`);
  assert.deepEqual(events.map((e) => e.uid), ['crossing']);
});

test('매주 반복은 날짜마다 펼치고, 제외한 날과 옮긴 날을 반영한다', () => {
  const events = parse(`BEGIN:VEVENT
UID:weekly
SUMMARY:운동
DTSTART;TZID=Asia/Seoul:20261103T190000
DTEND;TZID=Asia/Seoul:20261103T200000
RRULE:FREQ=WEEKLY;BYDAY=TU
EXDATE;TZID=Asia/Seoul:20261208T190000
END:VEVENT
BEGIN:VEVENT
UID:weekly
SUMMARY:운동(수요일로 옮김)
RECURRENCE-ID:20261215T100000Z
DTSTART;TZID=Asia/Seoul:20261216T190000
DTEND;TZID=Asia/Seoul:20261216T200000
END:VEVENT`);
  assert.deepEqual(starts(events), [
    kst('2026-12-01T19:00:00'),
    kst('2026-12-16T19:00:00'),
    kst('2026-12-22T19:00:00'),
    kst('2026-12-29T19:00:00'),
  ]);
});

test('음력 생일처럼 날짜가 다른 달로 옮겨진 반복도 옮긴 날에만 나온다', () => {
  const lunarBirthday = `BEGIN:VEVENT
UID:lunar
SUMMARY:할머니 생신
DTSTART;VALUE=DATE:20251212
DTEND;VALUE=DATE:20251213
RRULE:FREQ=YEARLY
END:VEVENT
BEGIN:VEVENT
UID:lunar
SUMMARY:할머니 생신
RECURRENCE-ID;VALUE=DATE:20261212
DTSTART;VALUE=DATE:20270108
DTEND;VALUE=DATE:20270109
END:VEVENT`;
  const january = [new Date('2027-01-01T00:00:00+09:00'), new Date('2027-02-01T00:00:00+09:00')];
  assert.deepEqual(parse(lunarBirthday), []);
  assert.deepEqual(starts(parse(lunarBirthday, january)), [kst('2027-01-08T00:00:00')]);
});

test('취소된 일정은 보여주지 않는다', () => {
  const events = parse(`BEGIN:VEVENT
UID:a
SUMMARY:취소된 회의
STATUS:CANCELLED
DTSTART;TZID=Asia/Seoul:20261203T100000
DTEND;TZID=Asia/Seoul:20261203T110000
END:VEVENT`);
  assert.deepEqual(events, []);
});
