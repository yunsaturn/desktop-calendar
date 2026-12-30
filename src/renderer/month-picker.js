// 위쪽의 월·연도를 누르면 펼쳐지는 선택 창. 연도는 위아래로 굴려서, 월은 한눈에 보고 고른다.
import { $, element } from './dom.js';

const YEARS_AROUND = 20; // 올해와 보고 있는 해의 앞뒤로 보여줄 햇수
const picker = $('#picker');
const years = $('#picker-years');
const months = $('#picker-months');

let view; // 보고 있는 달 { year, month }
let go; // (year, month) => 그 달로 이동
let clicked = months; // 연도를 눌러 열었으면 연도부터, 월을 눌러 열었으면 월부터 고르게 한다.

export function initMonthPicker(onChoose) {
  go = onChoose;
}

// 달력이 다른 달로 넘어갈 때마다 불린다.
export function refreshMonthPicker(next) {
  const yearChanged = next.year !== view?.year;
  view = next;
  if (!picker.matches(':popover-open')) return;
  mark();
  if (yearChanged) centerYear('smooth');
}

$('#open-picker').addEventListener('click', ({ target }) => (clicked = target.id === 'year' ? years : months));

picker.addEventListener('beforetoggle', ({ newState }) => {
  if (newState !== 'open') return;
  build();
  // 창이 나타난 뒤, 화면에 그려지기 직전에 위치를 맞춘다. 그래야 목록이 튀어 보이지 않는다.
  requestAnimationFrame(() => {
    centerYear('instant');
    clicked.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  });
});

function build() {
  const thisYear = new Date().getFullYear();
  const first = Math.min(view.year, thisYear) - YEARS_AROUND;
  const count = Math.max(view.year, thisYear) + YEARS_AROUND - first + 1;
  years.replaceChildren(
    ...Array.from({ length: count }, (_, i) => {
      const year = first + i;
      // 화면에 보이는 일곱 해만 차례로 내려오게 한다.
      const order = Math.min(Math.max(year - view.year + 3, 0), 6);
      return option(year, '', order, () => go(year, view.month));
    }),
  );
  months.replaceChildren(
    ...Array.from({ length: 12 }, (_, month) =>
      option(month + 1, '월', month, () => {
        picker.hidePopover();
        go(view.year, month);
      }),
    ),
  );
  mark();
}

function option(number, unit, order, onclick) {
  const button = element('button', { type: 'button', onclick }, [String(number), ...(unit ? [element('small', { text: unit })] : [])]);
  button.value = number;
  button.style.setProperty('--order', order);
  return button;
}

// 보고 있는 달과 이번 달을 표시한다.
function mark() {
  const now = new Date();
  const update = (list, chosen, current) => {
    for (const button of list.children) {
      const number = Number(button.value);
      button.ariaPressed = String(number === chosen);
      button.tabIndex = number === chosen ? 0 : -1;
      button.ariaCurrent = number === current ? 'date' : null;
    }
  };
  update(years, view.year, now.getFullYear());
  update(months, view.month + 1, view.year === now.getFullYear() ? now.getMonth() + 1 : null);
}

function centerYear(behavior) {
  const chosen = years.querySelector('[aria-pressed="true"]');
  years.scrollTo({ top: chosen.offsetTop - (years.clientHeight - chosen.offsetHeight) / 2, behavior });
}

// 화살표 키로 옮겨 다닌다. 월은 한 줄에 세 개씩이라 위아래로는 세 칸씩 움직인다.
const STEPS = new Map([
  [years, { ArrowUp: -1, ArrowDown: 1 }],
  [months, { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }],
]);
picker.addEventListener('keydown', (event) => {
  const list = event.target.parentElement;
  const step = STEPS.get(list)?.[event.key];
  if (!step) return;
  event.preventDefault();
  list.children[[...list.children].indexOf(event.target) + step]?.focus();
});

// 다른 프로그램으로 옮겨 가면 닫는다.
window.addEventListener('blur', () => {
  if (picker.matches(':popover-open')) picker.hidePopover();
});
