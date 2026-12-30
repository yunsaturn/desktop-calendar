// 한 주에 일정을 어떻게 쌓을지 계산한다. 화면(DOM)을 모르는 순수 함수라서 테스트하기 쉽다.
import { addDays, startOfDay } from '../shared/month.js';

const DAY = 24 * 60 * 60 * 1000;

// 종일 일정과 하루가 넘는 일정은 막대로 그린다.
// 밤 10시~새벽 2시처럼 자정만 넘긴 일정은 시작한 날에만 표시한다.
export function isBar(event) {
  return event.allDay || event.end - event.start >= DAY;
}

export function firstDay(event) {
  return startOfDay(event.start);
}

export function lastDay(event) {
  if (!isBar(event) || event.end <= event.start) return firstDay(event);
  return startOfDay(new Date(event.end - 1)); // 끝은 다음 날 0시이므로 1ms를 빼야 마지막 날이 나온다.
}

export function occursOn(event, day) {
  return firstDay(event) <= day && day <= lastDay(event);
}

// 막대를 먼저, 긴 일정을 먼저, 그다음 시작 시각 순으로 놓는다.
export function compareEvents(a, b) {
  return (
    isBar(b) - isBar(a) ||
    (isBar(a) ? firstDay(a) - firstDay(b) || lastDay(b) - lastDay(a) : 0) ||
    a.start - b.start ||
    a.title.localeCompare(b.title, 'ko')
  );
}

/**
 * 돌려주는 모양
 *   segments: [{ event, column, span, lane, startsBefore, endsAfter }]  보여줄 조각
 *   hidden:   요일별로 자리가 없어 숨긴 개수 7개. 숨긴 게 있는 날은 마지막 줄을 "+N"이 쓴다.
 */
export function layoutWeek(weekStart, events, maxLanes) {
  const weekEnd = addDays(weekStart, 6);
  const used = Array.from({ length: 7 }, () => []); // used[요일][줄] = 자리가 찼는지
  const placed = [];

  const thisWeek = events.filter((event) => firstDay(event) <= weekEnd && lastDay(event) >= weekStart);
  for (const event of thisWeek.sort(compareEvents)) {
    const column = Math.max(0, dayDifference(firstDay(event), weekStart));
    const last = Math.min(6, dayDifference(lastDay(event), weekStart));
    const days = used.slice(column, last + 1);
    let lane = 0;
    while (days.some((lanes) => lanes[lane])) lane += 1;
    days.forEach((lanes) => (lanes[lane] = true));
    placed.push({
      event,
      column,
      span: last - column + 1,
      lane,
      startsBefore: firstDay(event) < weekStart,
      endsAfter: lastDay(event) > weekEnd,
    });
  }

  const limits = used.map((lanes) => (lanes.length > maxLanes ? maxLanes - 1 : maxLanes));
  const fits = ({ column, span, lane }) => limits.slice(column, column + span).every((limit) => lane < limit);

  const hidden = Array(7).fill(0);
  for (const { column, span } of placed.filter((segment) => !fits(segment))) {
    for (let day = column; day < column + span; day += 1) hidden[day] += 1;
  }
  return { segments: placed.filter(fits), hidden };
}

function dayDifference(a, b) {
  return Math.round((a - b) / DAY);
}
