// 날짜와 색을 화면에 쓸 모양으로 바꾼다.
import { isBar, lastDay } from './month-layout.js';

const FALLBACK_COLORS = ['#4C7DF0', '#3BA776', '#E08A3C', '#B66BD1', '#D9576B'];
const pad = (number) => String(number).padStart(2, '0');

export const titleOf = (event) => event.title || '(제목 없음)';
export const timeText = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
export const dayText = (date) => date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });

export function whenText(event) {
  const last = lastDay(event);
  if (event.allDay) {
    return last > event.start ? `${dayText(event.start)} ~ ${dayText(last)}` : `${dayText(event.start)} 종일`;
  }
  const end = isBar(event) ? `${dayText(event.end)} ${timeText(event.end)}` : timeText(event.end);
  return `${dayText(event.start)} ${timeText(event.start)} ~ ${end}`;
}

// <input type="date">와 <input type="time">이 쓰는 글자 ↔ Date
export const toDateInput = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export function fromInputs(dateText, timeValue = '00:00') {
  const [year, month, day] = dateText.split('-').map(Number);
  const [hour, minute] = timeValue.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

// 고르는 목록에 보여줄 캘린더인지. "네이버 예약"은 목록에서만 빼고, 예약이 생기면 달력에는 그대로 나온다.
export const isListed = ({ name }) => !name.startsWith('네이버 예약');

export function colorOf(calendars, calendarUrl) {
  const index = calendars.findIndex((calendar) => calendar.url === calendarUrl);
  return calendars[index]?.color ?? FALLBACK_COLORS[Math.max(index, 0) % FALLBACK_COLORS.length];
}
