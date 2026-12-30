// 월간 달력을 그린다.
import { textColorOn } from '../shared/appearance.js';
import { addDays, monthGrid, startOfDay } from '../shared/month.js';
import { element } from './dom.js';
import { colorOf, dayText, timeText, titleOf, whenText } from './format.js';
import { isBar, layoutWeek } from './month-layout.js';

const NUMBER_HEIGHT = 34; // 날짜 숫자가 차지하는 높이
const LANE_HEIGHT = 24; // 일정 한 줄의 높이

export function renderMonth(container, { view, events, calendars, selectedDay }, actions) {
  const { start, weeks } = monthGrid(view.year, view.month);
  const maxLanes = Math.max(1, Math.floor((container.clientHeight / weeks - NUMBER_HEIGHT) / LANE_HEIGHT));
  const rows = Array.from({ length: weeks }, (_, week) => {
    const weekStart = addDays(start, week * 7);
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const { segments, hidden } = layoutWeek(weekStart, events, maxLanes);

    return element('div', { className: 'week' }, [
      ...days.map((day) => dayCell(day, view.month, selectedDay, actions)),
      ...segments.map((segment) => place(eventButton(segment, days, view.month, calendars, actions), segment)),
      ...hidden.flatMap((count, column) =>
        count ? [place(moreButton(count, days[column], actions), { column, span: 1, lane: maxLanes - 1 })] : [],
      ),
    ]);
  });
  container.replaceChildren(...rows);
}

function dayCell(day, month, selectedDay, actions) {
  const classes = ['day'];
  if (day.getDay() === 0) classes.push('sunday');
  if (day.getDay() === 6) classes.push('saturday');
  if (day.getMonth() !== month) classes.push('outside');
  if (day.getTime() === startOfDay(new Date()).getTime()) classes.push('today');
  if (day.getTime() === selectedDay?.getTime()) classes.push('selected');

  const add = element('button', { className: 'icon day-add', ariaLabel: `${dayText(day)}에 일정 추가`, onclick: () => actions.add(day) });
  add.innerHTML = '<svg viewBox="0 0 20 20"><path d="M10 4v12M4 10h12" /></svg>';

  const cell = element('div', { className: classes.join(' ') }, [
    element('span', { className: 'number', text: String(day.getDate()) }),
    add,
  ]);
  cell.addEventListener('click', () => actions.select(day));
  cell.addEventListener('dblclick', () => actions.add(day));
  return cell;
}

function eventButton({ event, column, startsBefore, endsAfter, span }, days, month, calendars, actions) {
  const button = eventChip(event, calendars, actions);
  button.classList.toggle('starts-before', startsBefore);
  button.classList.toggle('ends-after', endsAfter);
  const covered = days.slice(column, column + span);
  button.classList.toggle('outside', covered.every((day) => day.getMonth() !== month));
  return button;
}

// 달력 칸과 "하루 일정 보기" 창에서 같이 쓰는 일정 한 줄
export function eventChip(event, calendars, actions) {
  const calendar = calendars.find(({ url }) => url === event.calendarUrl);
  const color = colorOf(calendars, event.calendarUrl);
  const button = element(
    'button',
    {
      className: isBar(event) ? 'event bar' : 'event',
      title: [titleOf(event), whenText(event), event.location, calendar?.name].filter(Boolean).join('\n'),
      onclick: () => actions.open(event),
    },
    isBar(event) ? [titleOf(event)] : [element('time', { text: timeText(event.start) }), titleOf(event)],
  );
  button.style.setProperty('--color', color);
  button.style.setProperty('--on-color', textColorOn(color));
  button.classList.toggle('dark-ink', textColorOn(color) !== '#ffffff');
  return button;
}

function moreButton(count, day, actions) {
  return element('button', {
    className: 'more',
    text: `+${count}개 더`,
    ariaLabel: `${dayText(day)} 일정 모두 보기`,
    onclick: () => actions.showDay(day),
  });
}

function place(node, { column, span, lane }) {
  node.style.left = `calc(${(column * 100) / 7}% + 3px)`;
  node.style.width = `calc(${(span * 100) / 7}% - 6px)`;
  node.style.top = `${NUMBER_HEIGHT + lane * LANE_HEIGHT}px`;
  return node;
}
