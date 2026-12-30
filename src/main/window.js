// 바탕화면에 붙는 투명한 달력 창을 만든다.
import { BrowserWindow, screen } from 'electron';
import { fileURLToPath } from 'node:url';
import { pinToDesktop } from './desktop-pin.js';

const PRELOAD = fileURLToPath(new URL('../preload/preload.cjs', import.meta.url));
const PAGE = fileURLToPath(new URL('../renderer/index.html', import.meta.url));
export const MIN_SIZE = { width: 520, height: 420 };

export function createCalendarWindow(bounds) {
  const win = new BrowserWindow({
    ...fitToScreen(bounds),
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    type: 'toolbar', // Alt+Tab 목록에 나오지 않게 한다.
    skipTaskbar: true,
    resizable: false, // 투명한 창은 Windows 기본 크기 조절이 불안정해서, 화면 쪽에서 직접 조절한다.
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: '바탕화면 캘린더',
    webPreferences: { preload: PRELOAD, spellcheck: false },
  });

  // 달력 화면 말고 다른 주소로는 이동하지 못하게 막는다.
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const pin = pinToDesktop(win);
  win.on('blur', () => pin.lower());
  win.once('ready-to-show', () => win.showInactive());
  win.loadFile(PAGE);
  return { win, pin };
}

// 왼쪽은 바탕화면 아이콘 한 줄이 보이도록 비워 둔다.
export function defaultBounds() {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { x: x + 112, y: y + 20, width: width - 132, height: height - 40 };
}

// 모니터를 뽑거나 화면을 돌려도 창이 화면 밖으로 사라지지 않게 한다.
export function fitToScreen(bounds) {
  if (!bounds) return defaultBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const width = Math.min(Math.max(bounds.width, MIN_SIZE.width), area.width);
  const height = Math.min(Math.max(bounds.height, MIN_SIZE.height), area.height);
  return {
    x: Math.min(Math.max(bounds.x, area.x), area.x + area.width - width),
    y: Math.min(Math.max(bounds.y, area.y), area.y + area.height - height),
    width,
    height,
  };
}
