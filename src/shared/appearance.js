// 달력의 색. 메인 프로세스(저장하기 전에 검사)와 화면(적용)이 같이 쓴다.

// 한 번에 고르는 색 조합
export const PRESETS = [
  { name: '밤하늘', boardColor: '#0f131c', accentColor: '#ffd166' },
  { name: '은하', boardColor: '#14143c', accentColor: '#b7a8ff' },
  { name: '숲', boardColor: '#10231c', accentColor: '#7fe3b0' },
  { name: '자두', boardColor: '#2a1430', accentColor: '#ff9fc8' },
  { name: '종이', boardColor: '#fbfaf7', accentColor: '#d3372c' },
  { name: '하늘', boardColor: '#e6f0fc', accentColor: '#1f5fd6' },
  { name: '라벤더', boardColor: '#eeeafd', accentColor: '#6b47d9' },
  { name: '복숭아', boardColor: '#fdebe3', accentColor: '#cc4116' },
];

// 색을 하나씩 바꿀 때 먼저 보여주는 색. 여기 없는 색은 "직접 고르기"로 정한다.
export const PALETTE = [
  '#ff6b6b', '#ff922b', '#ffd166', '#94d82d', '#38d39f', '#22b8cf',
  '#4c8dff', '#7c6cff', '#c77dff', '#ff8fc7', '#b08968', '#adb5bd',
];

export const DEFAULT_APPEARANCE = {
  opacity: 0.6,
  boardColor: PRESETS[0].boardColor,
  accentColor: PRESETS[0].accentColor,
  textTone: 'auto', // 'auto' | 'light'(밝은 글자) | 'dark'(어두운 글자)
  calendarColors: {}, // { 캘린더 주소: 색 }. 없으면 네이버에서 정한 색을 쓴다.
  hiddenCalendars: [], // 꺼 둔 캘린더의 주소. 이 달력에서만 안 보이고 네이버에는 그대로 있다.
};

export const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

// 저장된 값에서 색 설정만 꺼낸다. 잘못된 값은 기본값으로 바꿔서 화면이 깨지지 않게 한다.
export function readAppearance(saved) {
  // 예전 버전의 theme: 'light'는 지금의 "종이"와 같다.
  const base = saved.theme === 'light' ? { ...DEFAULT_APPEARANCE, ...pickColors(PRESETS[4]) } : DEFAULT_APPEARANCE;
  return {
    opacity: Number.isFinite(saved.opacity) ? Math.min(Math.max(saved.opacity, 0), 1) : base.opacity,
    boardColor: isColor(saved.boardColor) ? saved.boardColor : base.boardColor,
    accentColor: isColor(saved.accentColor) ? saved.accentColor : base.accentColor,
    textTone: ['auto', 'light', 'dark'].includes(saved.textTone) ? saved.textTone : base.textTone,
    calendarColors: Object.fromEntries(Object.entries(saved.calendarColors ?? {}).filter(([, color]) => isColor(color))),
    hiddenCalendars: Array.isArray(saved.hiddenCalendars) ? saved.hiddenCalendars.filter((url) => typeof url === 'string') : [],
  };
}

const pickColors = ({ boardColor, accentColor }) => ({ boardColor, accentColor });

// 색 위에 올릴 글자색. 검은 글자와 흰 글자 중 더 잘 보이는 쪽을 고른다.
export function textColorOn(color) {
  return contrast(color, '#ffffff') >= contrast(color, '#10131a') ? '#ffffff' : '#10131a';
}

// 글자를 밝게 할지 어둡게 할지
export function textToneOf({ textTone, boardColor }) {
  if (textTone !== 'auto') return textTone;
  return textColorOn(boardColor) === '#ffffff' ? 'light' : 'dark';
}

// 두 색의 대비. 1(같은 색)부터 21(흑백)까지이고, 작은 글자는 4.5 이상이어야 읽기 편하다.
export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function luminance(color) {
  const [red, green, blue] = [1, 3, 5].map((i) => {
    const value = parseInt(color.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
