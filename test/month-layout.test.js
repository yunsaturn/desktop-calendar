import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutWeek } from '../src/renderer/month-layout.js';
import { monthGrid } from '../src/shared/month.js';

const sunday = new Date(2026, 11, 13);
const allDay = (title, from, to) => ({ title, allDay: true, start: new Date(2026, 11, from), end: new Date(2026, 11, to + 1) });
const timed = (title, day, hour, hours = 1) => ({
  title, allDay: false, start: new Date(2026, 11, day, hour), end: new Date(2026, 11, day, hour + hours),
});
const shape = ({ segments }) => segments.map((s) => [s.event.title, s.column, s.span, s.lane]);

test('달력 한 장의 기간: 일요일에 시작해 그 달이 다 들어간다', () => {
  assert.deepEqual(monthGrid(2026, 11), { start: new Date(2026, 10, 29), end: new Date(2027, 0, 3), weeks: 5 });
  assert.equal(monthGrid(2026, 1).weeks, 4);
  assert.equal(monthGrid(2026, 7).weeks, 6);
});

test('막대는 위, 시간 일정은 남는 줄에 시간순으로 놓는다', () => {
  const week = layoutWeek(sunday, [timed('저녁', 15, 18), timed('아침', 15, 8), allDay('여행', 14, 16)], 5);
  assert.deepEqual(shape(week), [['여행', 1, 3, 0], ['아침', 2, 1, 1], ['저녁', 2, 1, 2]]);
  assert.deepEqual(week.hidden, [0, 0, 0, 0, 0, 0, 0]);
});

test('주를 넘는 일정은 잘라서 이어짐 표시를 한다', () => {
  const { segments } = layoutWeek(sunday, [allDay('방학', 10, 25)], 3);
  assert.deepEqual({ ...segments[0], event: null }, { event: null, column: 0, span: 7, lane: 0, startsBefore: true, endsAfter: true });
});

test('자정만 넘긴 일정은 시작한 날에만 나온다', () => {
  assert.deepEqual(shape(layoutWeek(sunday, [timed('밤샘', 15, 22, 4)], 3)), [['밤샘', 2, 1, 0]]);
});

test('자리가 모자라면 마지막 줄을 비우고 숨긴 개수를 센다', () => {
  const events = [8, 9, 10, 11].map((hour) => timed(`${hour}시`, 15, hour));
  const week = layoutWeek(sunday, [...events, timed('다른 날', 16, 8)], 3);
  assert.deepEqual(shape(week), [['8시', 2, 1, 0], ['9시', 2, 1, 1], ['다른 날', 3, 1, 0]]);
  assert.deepEqual(week.hidden, [0, 0, 2, 0, 0, 0, 0]);
});
