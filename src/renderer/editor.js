// 일정을 추가·수정·삭제하는 창
import { addDays } from '../shared/month.js';
import { $, element, runInDialog } from './dom.js';
import { dayText, fromInputs, timeText, titleOf, toDateInput } from './format.js';
import { lastDay } from './month-layout.js';

const dialog = $('#editor');
const form = dialog.querySelector('form');
const input = form.elements;
const confirmBox = $('#delete-confirm');

let editing = null; // 고치는 중인 일정. 새 일정이면 null
let readOnly = false;
let colors = new Map(); // 캘린더 주소 → 색
let previousStart; // 시작을 옮기면 끝도 같은 만큼 옮기기 위해 기억해 둔다.

export function openNewEvent(day, calendars, lastCalendarUrl) {
  const now = new Date();
  const isToday = day.toDateString() === now.toDateString();
  const hour = isToday ? Math.min(now.getHours() + 1, 22) : 9;
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
  const writable = calendars.filter((calendar) => calendar.writable);
  open({
    event: null,
    calendars: writable,
    values: {
      title: '', location: '', memo: '', allDay: false, start, end: new Date(start.getTime() + 60 * 60 * 1000),
      calendarUrl: writable.some(({ url }) => url === lastCalendarUrl) ? lastCalendarUrl : writable[0]?.url,
    },
  });
}

export function openEvent(event, calendars) {
  const calendar = calendars.find(({ url }) => url === event.calendarUrl);
  open({ event, calendars: calendar ? [calendar] : [], values: event, canEdit: calendar?.writable ?? false });
}

function open({ event, calendars, values, canEdit = true }) {
  editing = event;
  readOnly = !canEdit;
  form.reset();
  dialog.querySelector('.error').textContent = '';
  confirmBox.hidden = true;

  $('#editor-title').textContent = !event ? '새 일정' : readOnly ? '일정 (읽기 전용 캘린더)' : '일정 수정';
  $('#scope').hidden = !event?.recurring || readOnly;
  $('#repeat-field').hidden = Boolean(event);
  $('#delete').hidden = !event || readOnly;
  form.querySelector('[type="submit"]').hidden = readOnly;

  input.calendar.replaceChildren(...calendars.map(({ url, name }) => element('option', { value: url, text: name })));
  input.calendar.value = values.calendarUrl;
  colors = new Map(calendars.map(({ url, color }) => [url, color]));
  input.title.value = values.title;
  input.location.value = values.location;
  input.memo.value = values.memo;
  input.allDay.checked = values.allDay;
  input.startDate.value = toDateInput(values.start);
  // 종일 일정의 끝은 "다음 날 0시"로 저장되므로, 사람이 읽는 마지막 날로 바꿔서 보여준다.
  input.endDate.value = toDateInput(values.allDay ? lastDay(values) : values.end);
  input.startTime.value = values.allDay ? '09:00' : timeText(values.start);
  input.endTime.value = values.allDay ? '10:00' : timeText(values.end);
  previousStart = readStart();

  updateControls();
  dialog.showModal();
  if (!event) input.title.focus();
}

function updateControls() {
  const wholeSeries = Boolean(editing?.recurring) && input.scope.value === 'all';
  for (const field of ['title', 'location', 'memo']) input[field].readOnly = readOnly;
  for (const field of ['allDay', 'startDate', 'endDate', 'startTime', 'endTime']) input[field].disabled = readOnly || wholeSeries;
  $('#calendar-dot').style.setProperty('--color', colors.get(input.calendar.value) ?? 'transparent');
  input.calendar.disabled = Boolean(editing); // 다른 캘린더로 옮기기는 지원하지 않는다.
  $('#scope-hint').hidden = !wholeSeries;
  for (const field of form.querySelectorAll('.time')) field.hidden = input.allDay.checked;
}

form.addEventListener('change', (event) => {
  if (event.target === input.startDate || event.target === input.startTime) moveEndWithStart();
  confirmBox.hidden = true;
  updateControls();
});

function readStart() {
  return fromInputs(input.startDate.value, input.allDay.checked ? '00:00' : input.startTime.value);
}

function moveEndWithStart() {
  if (!input.startDate.value || !input.startTime.value) return;
  const start = fromInputs(input.startDate.value, input.startTime.value);
  const before = previousStart;
  previousStart = start;
  if (!input.endDate.value || !input.endTime.value) return;
  const end = new Date(fromInputs(input.endDate.value, input.endTime.value).getTime() + (start - before));
  input.endDate.value = toDateInput(end);
  input.endTime.value = timeText(end);
}

function readFields() {
  // 반복 전체를 바꿀 때는 날짜 칸이 잠겨 있으므로 원래 값을 그대로 쓴다.
  const allDay = input.allDay.checked;
  const start = readStart();
  const end = allDay
    ? addDays(fromInputs(input.endDate.value), 1)
    : fromInputs(input.endDate.value, input.endTime.value);
  if (end < start || (allDay && end <= start)) throw new Error('끝이 시작보다 빨라요.');
  return {
    title: input.title.value.trim(),
    location: input.location.value.trim(),
    memo: input.memo.value.replace(/\r\n/g, '\n'),
    allDay,
    start,
    end,
    repeat: editing ? null : input.repeat.value || null,
  };
}

const target = () => editing && { id: editing.id, etag: editing.etag };
const scope = () => (editing?.recurring ? input.scope.value : 'one');

form.addEventListener('submit', (event) => {
  event.preventDefault(); // 저장이 끝난 뒤에 닫는다.
  if (readOnly) return;
  runInDialog(dialog, form.querySelector('[type="submit"]'), '저장 중…', async () => {
    if (!input.calendar.value) throw new Error('쓸 수 있는 캘린더가 없어요. 먼저 네이버에 로그인해 주세요.');
    await window.calendar.saveEvent(target(), input.calendar.value, readFields(), scope());
  });
});

$('#delete').addEventListener('click', () => {
  const what = !editing.recurring ? '일정을 ' : scope() === 'all' ? '반복 일정 전체를 ' : `${dayText(editing.start)} 하루만 `;
  confirmBox.querySelector('p').textContent = `‘${titleOf(editing)}’ ${what}네이버 캘린더에서도 삭제할까요? 되돌릴 수 없어요.`;
  confirmBox.hidden = false;
  confirmBox.scrollIntoView({ block: 'nearest' });
});
$('#delete-cancel').addEventListener('click', () => (confirmBox.hidden = true));
$('#delete-now').addEventListener('click', (event) => {
  runInDialog(dialog, event.target, '삭제 중…', () => window.calendar.deleteEvent(target(), scope()));
});
