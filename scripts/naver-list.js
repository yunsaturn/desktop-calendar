// 네이버 캘린더 목록과 이번 달 일정을 콘솔에 출력한다.
import { loadCredentials } from '../src/core/credentials.js';
import { connectNaver, listCalendars, listEvents } from '../src/core/naver.js';

const credentials = loadCredentials('naver');
if (!credentials) {
  console.error('저장된 네이버 계정이 없습니다. 먼저 실행해 주세요: npm run naver:login');
  process.exit(1);
}

const client = await connectNaver(credentials, { trace: process.argv.includes('--trace') });

const calendars = await listCalendars(client);
console.log(`\n■ 캘린더 ${calendars.length}개`);
calendars.forEach(({ name }, i) => console.log(`  ${i + 1}. ${name}`));

const now = new Date();
const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);

const events = [];
for (const calendar of calendars) {
  for (const event of await listEvents(client, calendar, monthStart, nextMonthStart)) {
    events.push({ ...event, calendarName: calendar.name });
  }
}
events.sort((a, b) => a.start - b.start);

console.log(`\n■ ${now.getFullYear()}년 ${now.getMonth() + 1}월 일정 ${events.length}개`);
for (const event of events) {
  console.log(`  ${formatWhen(event)}  ${event.title || '(제목 없음)'}  [${event.calendarName}]`);
}

function formatWhen({ start, end, allDay }) {
  // 종일 일정의 end는 다음 날 0시라서, 1ms를 빼야 실제 마지막 날이 나온다.
  const last = allDay && end > start ? new Date(end - 1) : end;
  const sameDay = start.toDateString() === last.toDateString();

  if (allDay) return sameDay ? `${day(start)} 종일` : `${day(start)} ~ ${day(last)} 종일`;
  return `${day(start)} ${time(start)} ~ ${sameDay ? '' : `${day(last)} `}${time(last)}`;
}

function day(date) {
  const weekday = date.toLocaleDateString('ko-KR', { weekday: 'short' });
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())}(${weekday})`;
}

function time(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function pad(number) {
  return String(number).padStart(2, '0');
}
