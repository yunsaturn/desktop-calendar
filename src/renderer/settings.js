// 설정 창. 색은 고르는 동안 바로 달력에 보여주고(preview), 정해지면 저장한다(save).
import { PALETTE, PRESETS } from '../shared/appearance.js';
import { $, element } from './dom.js';
import { isListed } from './format.js';

const dialog = $('#settings');
const BOARD_COLORS = ['#000000', '#1c1f26', ...PRESETS.map((preset) => preset.boardColor), '#ffffff', '#d9dde5'];

let context; // { state(), appearance(), calendars(), preview(patch), save(patch) }
let rows = [];

export function initSettings(given) {
  context = given;
  $('#presets').append(
    ...PRESETS.map(({ name, boardColor, accentColor }) => {
      const sample = element('span');
      sample.style.setProperty('--board', boardColor);
      sample.style.setProperty('--accent', accentColor);
      return element(
        'button',
        { type: 'button', className: 'preset', onclick: () => context.save({ boardColor, accentColor, textTone: 'auto' }) },
        [sample, name],
      );
    }),
  );
}

export function openSettings() {
  const row = (key, label, colors) =>
    colorRow({
      label,
      colors,
      value: () => context.appearance()[key],
      onPreview: (color) => context.preview({ [key]: color }),
      onPick: (color) => context.save({ [key]: color }),
    });
  const boardRows = [row('boardColor', '배경색', BOARD_COLORS), row('accentColor', '강조색 (오늘, 버튼)', PALETTE)];
  const calendarRows = context.calendars().filter(isListed).map(({ url, name }) => {
    const withColor = (color) => {
      const { [url]: _old, ...others } = context.appearance().calendarColors;
      return { calendarColors: color ? { ...others, [url]: color } : others };
    };
    return colorRow({
      label: name,
      colors: PALETTE,
      value: () => context.calendars().find((calendar) => calendar.url === url)?.color,
      onPreview: (color) => context.preview(withColor(color)),
      onPick: (color) => context.save(withColor(color)),
      onReset: () => context.save(withColor(null)),
    });
  });
  $('#board-colors').replaceChildren(...boardRows.map(({ node }) => node));
  $('#calendar-colors').replaceChildren(...calendarRows.map(({ node }) => node));
  $('#calendar-color-group').hidden = calendarRows.length === 0;
  rows = [...boardRows, ...calendarRows];

  refreshSettings();
  dialog.showModal();
}

// 달력 상태가 바뀔 때마다 불린다. 펼쳐 둔 색 목록이 닫히지 않도록 값만 바꾼다.
export function refreshSettings() {
  const { opacity, boardColor, accentColor, textTone } = context.appearance();
  const { autoStart, demo } = context.state();
  $('#opacity').value = Math.round(opacity * 100);
  $('#opacity-value').textContent = `${$('#opacity').value}%`;
  $('#opacity-hint').hidden = opacity > 0.1;
  $('#text-tone').value = textTone;
  $('#auto-start').checked = autoStart;
  $('#auto-start').disabled = demo;
  $('#open-login').hidden = demo;
  [...$('#presets').children].forEach((button, i) => {
    button.ariaPressed = String(PRESETS[i].boardColor === boardColor && PRESETS[i].accentColor === accentColor);
  });
  rows.forEach(({ refresh }) => refresh());
}

$('#opacity').addEventListener('input', () => context.preview({ opacity: $('#opacity').value / 100 }));
$('#opacity').addEventListener('change', () => context.save({ opacity: $('#opacity').value / 100 }));
$('#text-tone').addEventListener('change', () => context.save({ textTone: $('#text-tone').value }));

// 색 한 줄. 누르면 아래에 고를 수 있는 색이 펼쳐진다.
function colorRow({ label, colors, value, onPreview, onPick, onReset }) {
  const toggle = element('button', { type: 'button', className: 'color-row', ariaExpanded: 'false' }, [
    element('span', { text: label }),
    element('span', { className: 'dot' }),
  ]);
  toggle.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5" /></svg>');

  const swatches = colors.map((color) => {
    const button = element('button', { type: 'button', className: 'swatch', ariaLabel: `${label} ${color}`, onclick: () => onPick(color) });
    button.style.setProperty('--color', color);
    return button;
  });
  const custom = element('input', { type: 'color' });
  custom.addEventListener('input', () => onPreview(custom.value));
  custom.addEventListener('change', () => onPick(custom.value));
  const more = element('div', { className: 'palette-more' }, [element('label', { className: 'custom' }, [custom, '직접 고르기'])]);
  if (onReset) more.append(element('button', { type: 'button', className: 'quiet', text: '네이버 색으로', onclick: onReset }));
  const palette = element('div', { className: 'palette', hidden: true }, [...swatches, more]);

  toggle.addEventListener('click', () => {
    palette.hidden = !palette.hidden;
    toggle.ariaExpanded = String(!palette.hidden);
    if (!palette.hidden) palette.scrollIntoView({ block: 'nearest' });
  });

  return {
    node: element('div', {}, [toggle, palette]),
    refresh() {
      const color = value()?.toLowerCase() ?? '#888888';
      toggle.style.setProperty('--color', color);
      if (document.activeElement !== custom) custom.value = color;
      swatches.forEach((button, i) => (button.ariaPressed = String(colors[i] === color)));
    },
  };
}
