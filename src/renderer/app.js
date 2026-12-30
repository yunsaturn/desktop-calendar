// 화면의 시작점. 메인 프로세스가 보내주는 상태(state)를 받아 그리고, 버튼을 기능에 연결한다.
import { textColorOn, textToneOf } from '../shared/appearance.js';
import { startOfDay } from '../shared/month.js';
import { $, element, runInDialog } from './dom.js';
import { openEvent, openNewEvent } from './editor.js';
import { colorOf, dayText, isListed, timeText } from './format.js';
import { openLayoutMode } from './layout-mode.js';
import { compareEvents, occursOn } from './month-layout.js';
import { initMonthPicker, refreshMonthPicker } from './month-picker.js';
import { eventChip, renderMonth } from './month-view.js';
import { initSettings, openSettings, refreshSettings } from './settings.js';

const api = window.calendar;
let state;
let selectedDay = null;
let shownDay = null; // "하루 일정 보기" 창이 보여주는 날
let today = startOfDay(new Date());
let previewed = {}; // 설정에서 고르는 중이라 아직 저장하지 않은 색
let shownMonth = null;
let toggles = new Map(); // 캘린더 주소 → 켜기/끄기 버튼

const actions = {
  select(day) {
    selectedDay = day;
    // 다시 그리지 않고 표시만 옮긴다. 다시 그리면 더블클릭의 두 번째 클릭이 새 요소로 가서 인식되지 않는다.
    $('.day.selected')?.classList.remove('selected');
    const index = Math.round((day - monthStart()) / (24 * 60 * 60 * 1000));
    document.querySelectorAll('.day')[index]?.classList.add('selected');
  },
  add(day) {
    // 꺼 둔 캘린더가 새 일정의 기본값이 되지 않게, 켜 둔 것 중에서 고른다.
    const shown = calendars().filter(({ url, writable }) => writable && !isHidden(url));
    const preferred = shown.find(({ url }) => url === state.settings.lastCalendarUrl) ?? shown[0];
    openNewEvent(day, calendars(), preferred?.url);
  },
  open: (event) => openEvent(event, calendars()),
  showDay(day) {
    shownDay = day;
    renderDay();
    $('#day').showModal();
  },
};

function monthStart() {
  const first = new Date(state.view.year, state.view.month, 1);
  return new Date(state.view.year, state.view.month, 1 - first.getDay());
}

const appearance = () => ({ ...state.settings, ...previewed });

// 내가 고른 색이 있으면 네이버에서 정한 색 대신 쓴다.
function calendars() {
  const { calendarColors } = appearance();
  return state.calendars.map((calendar) => ({
    ...calendar,
    color: calendarColors[calendar.url] ?? colorOf(state.calendars, calendar.url),
  }));
}

const isHidden = (url) => state.settings.hiddenCalendars.includes(url);
const shownEvents = () => state.events.filter((event) => !isHidden(event.calendarUrl));

// 캘린더 이름을 누르면 그 캘린더의 일정을 숨기거나 다시 보여준다.
function renderToggles() {
  const listed = calendars().filter(isListed);
  // 누르는 도중에 버튼이 바뀌지 않도록, 캘린더 목록이 달라졌을 때만 새로 만든다.
  if (listed.length !== toggles.size || listed.some(({ url }) => !toggles.has(url))) {
    toggles = new Map(listed.map(({ url }) => [url, calendarToggle(url)]));
    $('#calendars').replaceChildren(...toggles.values());
  }
  for (const { url, name, color } of listed) {
    const button = toggles.get(url);
    button.style.setProperty('--color', color);
    button.ariaPressed = String(!isHidden(url));
    button.ariaLabel = name;
    button.title = `${name} ${isHidden(url) ? '보이기' : '숨기기'}`;
    button.querySelector('.name').textContent = name;
  }
}

function calendarToggle(url) {
  const toggle = () => {
    const { hiddenCalendars } = state.settings;
    api.setAppearance({ hiddenCalendars: isHidden(url) ? hiddenCalendars.filter((other) => other !== url) : [...hiddenCalendars, url] });
  };
  return element('button', { className: 'text calendar-toggle', onclick: toggle }, [
    element('span', { className: 'dot' }),
    element('span', { className: 'name' }),
  ]);
}

function applyColors() {
  const { opacity, boardColor, accentColor } = appearance();
  const root = document.documentElement;
  root.dataset.text = textToneOf(appearance());
  root.style.setProperty('--board', boardColor);
  root.style.setProperty('--board-alpha', opacity);
  root.style.setProperty('--accent', accentColor);
  root.style.setProperty('--on-accent', textColorOn(accentColor));
}

function render() {
  const { view, sync } = state;
  applyColors();
  $('#month').textContent = `${view.month + 1}월`;
  $('#year').textContent = view.year;
  refreshMonthPicker(view);
  $('#demo').hidden = !state.demo;
  $('#sync').textContent = syncText(sync);
  $('#sync').dataset.status = sync.status;
  renderToggles();
  renderMonth($('#weeks'), { ...state, events: shownEvents(), calendars: calendars(), selectedDay }, actions);
  slideToMonth(view.year * 12 + view.month);
  if ($('#day').open) renderDay();
  if ($('#settings').open) refreshSettings();
}

// 다른 달로 넘어갈 때만, 넘어간 방향에서 살짝 밀려 들어오게 한다.
function slideToMonth(month) {
  const from = shownMonth;
  shownMonth = month;
  if (from === null || from === month || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const distance = month > from ? 18 : -18;
  $('#weeks').animate([{ opacity: 0.4, translate: `${distance}px` }, { opacity: 1, translate: '0px' }], {
    duration: 200,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
  });
}

function syncText({ status, message, syncedAt }) {
  if (status === 'syncing') return '동기화 중…';
  if (status === 'login') return '네이버 로그인 필요';
  const last = syncedAt ? `${isToday(syncedAt) ? '' : `${dayText(syncedAt)} `}${timeText(syncedAt)} 동기화됨` : '';
  if (status === 'offline') return ['오프라인', last].filter(Boolean).join(' · ');
  if (status === 'error') return `동기화 실패: ${message}`;
  return last;
}

const isToday = (date) => startOfDay(date).getTime() === startOfDay(new Date()).getTime();

function renderDay() {
  $('#day-title').textContent = dayText(shownDay);
  const events = shownEvents().filter((event) => occursOn(event, shownDay)).sort(compareEvents);
  const openFromList = (event) => {
    $('#day').close();
    actions.open(event);
  };
  $('#day-events').replaceChildren(...events.map((event) => eventChip(event, calendars(), { open: openFromList })));
}

function goToToday() {
  today = startOfDay(new Date());
  selectedDay = null;
  api.showMonth(today.getFullYear(), today.getMonth());
}

// 위쪽 줄
$('#previous').addEventListener('click', () => api.showMonth(state.view.year, state.view.month - 1));
$('#next').addEventListener('click', () => api.showMonth(state.view.year, state.view.month + 1));
$('#today').addEventListener('click', goToToday);
initMonthPicker((year, month) => api.showMonth(year, month));
$('#sync').addEventListener('click', () => (state.sync.status === 'login' ? openLogin() : api.sync()));
$('#add').addEventListener('click', () => actions.add(selectedDay ?? startOfDay(new Date())));
$('#day-add').addEventListener('click', () => {
  $('#day').close();
  actions.add(shownDay);
});

// 설정
initSettings({
  state: () => state,
  appearance,
  calendars,
  preview(patch) {
    previewed = patch;
    render();
  },
  async save(patch) {
    await api.setAppearance(patch);
    previewed = {};
    render();
  },
});
$('#open-settings').addEventListener('click', openSettings);
$('#auto-start').addEventListener('change', (event) => api.setAutoStart(event.target.checked));
$('#quit').addEventListener('click', () => api.quit());
$('#open-layout').addEventListener('click', () => {
  $('#settings').close();
  openLayoutMode();
});
$('#open-login').addEventListener('click', () => {
  $('#settings').close();
  openLogin();
});

// 로그인
function openLogin() {
  $('#login form').reset();
  $('#login .error').textContent = '';
  $('#login').showModal();
}
$('#login form').addEventListener('submit', (event) => {
  event.preventDefault();
  const { id, password } = event.target.elements;
  runInDialog($('#login'), event.submitter, '확인 중…', () =>
    api.login(id.value.trim().replace(/@naver\.com$/i, ''), password.value.trim()),
  );
});

for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}

// 자정이 지나면 "오늘" 표시를 옮긴다. 이번 달을 보고 있었다면 새 달로도 넘어간다.
setInterval(() => {
  if (isToday(today)) return;
  const wasCurrentMonth = state.view.year === today.getFullYear() && state.view.month === today.getMonth();
  today = startOfDay(new Date());
  if (wasCurrentMonth) goToToday();
  else render();
}, 30 * 1000);

window.addEventListener('online', () => api.sync());

api.onState((next) => {
  state = next;
  render();
});
state = await api.getState();
render();
new ResizeObserver(render).observe($('#weeks'));
