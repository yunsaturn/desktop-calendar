import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createIcs, editIcs, removeOccurrence } from '../src/core/ics-edit.js';
import { parseEvents } from '../src/core/ics.js';

const december = [new Date('2026-12-01T00:00:00+09:00'), new Date('2027-01-01T00:00:00+09:00')];
const at = (text) => new Date(`${text}+09:00`);
const read = (ics, range = december) => parseEvents(ics, ...range).sort((a, b) => a.start - b.start);
const summary = (ics, range) => read(ics, range).map((e) => `${e.title} ${e.start.toISOString()}`);
const line = (title, text) => `${title} ${at(text).toISOString()}`;
const fieldsOf = (event, changes = {}) => ({ ...event, ...changes });

const wrap = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n');

const WEEKLY = wrap(
  'BEGIN:VEVENT', 'UID:weekly', 'SUMMARY:운동',
  'DTSTART;TZID=Asia/Seoul:20261201T190000', 'DTEND;TZID=Asia/Seoul:20261201T200000',
  'RRULE:FREQ=WEEKLY;COUNT=4', 'X-NAVER-STICKER;X-NAVER-STICKER-POS=0:001',
  'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', 'DESCRIPTION:알림', 'END:VALARM',
  'END:VEVENT',
);

const LUNAR = wrap(
  'BEGIN:VEVENT', 'UID:lunar', 'SUMMARY:생신', 'DTSTART;VALUE=DATE:20251201', 'DTEND;VALUE=DATE:20251202', 'RRULE:FREQ=YEARLY', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:lunar', 'SUMMARY:생신', 'RECURRENCE-ID;VALUE=DATE:20261201', 'DTSTART;VALUE=DATE:20261220', 'DTEND;VALUE=DATE:20261221', 'END:VEVENT',
);

test('새 일정: 시간, 장소, 여러 줄 메모가 그대로 읽힌다', () => {
  const { ics } = createIcs({
    title: '치과, 3층; 예약', location: '강남', memo: '첫 줄\n둘째 줄', allDay: false,
    start: at('2026-12-03T10:00:00'), end: at('2026-12-03T11:30:00'),
  });
  const [event] = read(ics);
  assert.equal(event.title, '치과, 3층; 예약');
  assert.equal(event.location, '강남');
  assert.equal(event.memo, '첫 줄\n둘째 줄');
  assert.equal(event.start.getTime(), at('2026-12-03T10:00:00').getTime());
  assert.equal(event.end.getTime(), at('2026-12-03T11:30:00').getTime());
  assert.equal(event.recurring, false);
  assert.match(ics, /DTSTART;TZID=Asia\/Seoul:20261203T100000\r\n/);
  assert.match(ics, /BEGIN:VTIMEZONE/);
});

test('새 종일 일정과 매주 반복', () => {
  const { ics } = createIcs({
    title: '분리수거', allDay: true, repeat: 'WEEKLY',
    start: at('2026-12-07T00:00:00'), end: at('2026-12-08T00:00:00'),
  });
  assert.match(ics, /DTSTART;VALUE=DATE:20261207\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20261208\r\n/);
  assert.equal(read(ics).length, 4);
});

test('수정: 제목만 바꾸면 시간 표기와 알림 등 나머지는 원본 그대로 남는다', () => {
  const original = wrap(
    'BEGIN:VEVENT', 'UID:a', 'SUMMARY:회의', 'DTSTART:20261203T010000Z', 'DURATION:PT1H', 'SEQUENCE:2',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT',
  );
  const [event] = read(original);
  const edited = editIcs(original, fieldsOf(event, { title: '팀 회의' }));
  assert.deepEqual(summary(edited), [line('팀 회의', '2026-12-03T10:00:00')]);
  for (const kept of ['DTSTART:20261203T010000Z', 'DURATION:PT1H', 'TRIGGER:-PT10M', 'SEQUENCE:3']) {
    assert.ok(edited.includes(kept), kept);
  }
});

test('수정: 시간 일정을 종일 일정으로 바꾼다', () => {
  const { ics } = createIcs({ title: '휴가', allDay: false, start: at('2026-12-03T10:00:00'), end: at('2026-12-03T11:00:00') });
  const [event] = read(ics);
  const edited = editIcs(ics, fieldsOf(event, { allDay: true, start: at('2026-12-04T00:00:00'), end: at('2026-12-06T00:00:00') }));
  const [result] = read(edited);
  assert.equal(result.allDay, true);
  assert.equal(result.end.getTime(), at('2026-12-06T00:00:00').getTime());
});

test('반복 중 이 일정만 수정한 뒤, 같은 회차를 다시 수정한다', () => {
  const third = read(WEEKLY)[2];
  const once = editIcs(WEEKLY, fieldsOf(third, { title: '수영', start: at('2026-12-16T07:00:00'), end: at('2026-12-16T08:00:00') }), third);
  assert.deepEqual(summary(once), [
    line('운동', '2026-12-01T19:00:00'), line('운동', '2026-12-08T19:00:00'),
    line('수영', '2026-12-16T07:00:00'), line('운동', '2026-12-22T19:00:00'),
  ]);
  assert.match(once, /RECURRENCE-ID;TZID=Asia\/Seoul:20261215T190000/);

  const moved = read(once)[2];
  const twice = editIcs(once, fieldsOf(moved, { title: '수영 대회' }), moved);
  assert.equal(read(twice).length, 4);
  assert.equal(read(twice)[2].title, '수영 대회');
  assert.equal(twice.match(/BEGIN:VEVENT/g).length, 2);
});

test('반복 전체 수정: 따로 적힌 음력 날짜에도 반영되고 날짜는 그대로다', () => {
  const [event] = read(LUNAR);
  const edited = editIcs(LUNAR, fieldsOf(event, { title: '할머니 생신' }), { ...event, scope: 'all' });
  assert.deepEqual(summary(edited), [line('할머니 생신', '2026-12-20T00:00:00')]);
  const next = [new Date('2027-12-01T00:00:00+09:00'), new Date('2028-01-01T00:00:00+09:00')];
  assert.deepEqual(summary(edited, next), [line('할머니 생신', '2027-12-01T00:00:00')]);
});

test('반복 전체 수정: 다른 회차에만 적어 둔 제목은 지키고, 고른 회차와 원본은 바꾼다', () => {
  const second = read(WEEKLY)[1];
  const withNote = editIcs(WEEKLY, fieldsOf(second, { title: '운동(장소 변경)' }), second);
  const titles = (ics) => read(ics).map((e) => e.title);

  const fromNormal = read(withNote)[0];
  assert.deepEqual(
    titles(editIcs(withNote, fieldsOf(fromNormal, { title: '헬스' }), { ...fromNormal, scope: 'all' })),
    ['헬스', '운동(장소 변경)', '헬스', '헬스'],
  );
  const fromNote = read(withNote)[1];
  assert.deepEqual(
    titles(editIcs(withNote, fieldsOf(fromNote, { title: '헬스' }), { ...fromNote, scope: 'all' })),
    ['헬스', '헬스', '헬스', '헬스'],
  );
});

test('반복 중 이 일정만 삭제', () => {
  const second = read(WEEKLY)[1];
  const result = removeOccurrence(WEEKLY, second.occurrence);
  assert.match(result, /EXDATE;TZID=Asia\/Seoul:20261208T190000/);
  assert.equal(read(result).length, 3);
  assert.ok(result.includes('X-NAVER-STICKER') && result.includes('BEGIN:VALARM'));
});

test('옮겨진 음력 생일 한 회차를 지우면 원래 날짜로 되살아나지 않는다', () => {
  const [event] = read(LUNAR);
  assert.deepEqual(read(removeOccurrence(LUNAR, event.occurrence)), []);
});

test('원본 없이 회차 하나만 있는 일정을 지우면 통째로 지우라고 알린다', () => {
  const only = wrap(
    'BEGIN:VEVENT', 'UID:x', 'SUMMARY:초대', 'RECURRENCE-ID;TZID=Asia/Seoul:20261203T100000',
    'DTSTART;TZID=Asia/Seoul:20261203T100000', 'DTEND;TZID=Asia/Seoul:20261203T110000', 'END:VEVENT',
  );
  assert.equal(removeOccurrence(only, read(only)[0].occurrence), null);
});
