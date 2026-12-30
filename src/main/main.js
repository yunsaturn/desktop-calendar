// 앱의 시작점. 창, 트레이 아이콘, 동기화, 저장을 서로 연결한다.
import { app, ipcMain, Menu, powerMonitor, safeStorage, screen, Tray } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCredentials, saveCredentials } from '../core/credentials.js';
import { readAppearance } from '../shared/appearance.js';
import { CalendarService, emptyCache } from './calendar-service.js';
import { moveToSecret, readJson, readSecret, writeJson, writeSecret } from './store.js';
import { createCalendarWindow, defaultBounds, fitToScreen, MIN_SIZE } from './window.js';

const ICON = fileURLToPath(new URL('../../assets/icon.png', import.meta.url));
const MINUTE = 60 * 1000;
const SYNC_EVERY = 10 * MINUTE;
const RETRY_OFFLINE = 1 * MINUTE;
const DEFAULT_SETTINGS = { lastCalendarUrl: null, bounds: null };

// 연습 모드: 네이버 대신 가짜 서버에 접속하고, 설정도 따로 저장한다. 진짜 계정은 전혀 쓰지 않는다.
const demo = process.argv.includes('--demo');
if (demo) app.setPath('userData', join(app.getPath('temp'), 'desktop-calendar-demo'));
app.setAppUserModelId('desktop-calendar');

let calendarWindow; // { win, pin }
let tray;
let service;
let settings;
let syncTimer;
let quitting = false;

const settingsPath = () => join(app.getPath('userData'), 'settings.json');
const cachePath = () => join(app.getPath('userData'), 'events.dat');
const oldCachePath = () => join(app.getPath('userData'), 'events.json'); // 암호화하기 전의 파일

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => calendarWindow?.pin.raise());
  app.whenReady().then(start);
} else {
  app.quit();
}

async function start() {
  const { theme, ...saved } = readJson(settingsPath(), {}); // theme은 예전 버전의 색 설정
  settings = { ...DEFAULT_SETTINGS, ...saved, ...readAppearance({ theme, ...saved }) };
  // 옮기지 못해도 달력은 켜져야 한다. 다음에 켤 때 다시 옮긴다.
  await moveToSecret(oldCachePath(), cachePath(), safeStorage).catch((error) => console.error('예전 일정 파일을 옮기지 못함:', error));
  service = new CalendarService({
    cache: demo ? emptyCache() : await readSecret(cachePath(), safeStorage, emptyCache()),
    saveCache: (cache) => writeSecret(cachePath(), safeStorage, cache),
    onChange: handleServiceChange,
    ...(demo ? await demoAccount() : naverAccount()),
  });

  // 처음 실행할 때 한 번만 자동 실행을 켠다. 이후에는 사용자가 정한 대로 둔다.
  if (!demo && !settings.autoStartAsked) {
    setAutoStart(true);
    saveSettings({ autoStartAsked: true });
  }

  registerIpc();
  openWindow();
  createTray();

  for (const event of ['display-metrics-changed', 'display-removed']) {
    screen.on(event, () => calendarWindow.win.setBounds(fitToScreen(settings.bounds)));
  }
  // 노트북을 열면 Wi-Fi가 붙을 시간을 잠깐 준 뒤 동기화한다.
  for (const event of ['resume', 'unlock-screen']) powerMonitor.on(event, () => scheduleSync(5 * 1000));
  service.sync();
}

function naverAccount() {
  return {
    credentials: { load: () => loadCredentials('naver'), save: (value) => saveCredentials('naver', value) },
  };
}

async function demoAccount() {
  const { startDemo } = await import('../demo/demo.js');
  const { serverUrl, account } = await startDemo();
  return { serverUrl, credentials: { load: () => account, save: () => {} } };
}

function openWindow() {
  calendarWindow = createCalendarWindow(settings.bounds);
  // 탐색기가 재시작되면서 창까지 닫히는 경우가 있어, 직접 종료한 게 아니면 다시 연다.
  calendarWindow.win.on('closed', () => {
    if (!quitting) openWindow();
  });
}
app.on('before-quit', () => {
  quitting = true;
});
app.on('window-all-closed', () => {}); // 창이 닫혀도 앱은 트레이에 남는다.

function handleServiceChange() {
  pushState();
  const { status } = service.state().sync;
  if (status !== 'syncing') scheduleSync(status === 'offline' ? RETRY_OFFLINE : SYNC_EVERY);
}

function scheduleSync(delay) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => service.sync(), delay);
}

function fullState() {
  return { ...service.state(), settings, autoStart: autoStartEnabled(), demo };
}

function pushState() {
  if (calendarWindow && !calendarWindow.win.isDestroyed()) {
    calendarWindow.win.webContents.send('state', fullState());
  }
}

function saveSettings(patch) {
  settings = { ...settings, ...patch };
  writeJson(settingsPath(), settings);
  pushState();
}

// 화면이 부를 수 있는 기능 목록. Express 라우터처럼 "이름 → 처리 함수"로 연결한다.
function registerIpc() {
  handle('state', fullState);
  handle('show-month', (year, month) => service.showMonth(year, month));
  handle('sync', () => {
    service.sync();
  });
  handle('login', (id, password) => service.login(id, password));
  handle('save-event', async (target, calendarUrl, fields, scope) => {
    await service.saveEvent(target, calendarUrl, fields, scope);
    if (target) return;
    // 꺼 둔 캘린더에 일정을 추가했으면 다시 켠다. 그대로 두면 저장한 일정이 안 보여서 실패한 줄 알게 된다.
    const hiddenCalendars = settings.hiddenCalendars.filter((url) => url !== calendarUrl);
    saveSettings({ lastCalendarUrl: calendarUrl, hiddenCalendars });
  });
  handle('delete-event', (target, scope) => service.deleteEvent(target, scope));
  handle('set-appearance', (patch) => saveSettings(readAppearance({ ...settings, ...patch })));
  handle('set-auto-start', (enabled) => {
    setAutoStart(enabled);
    pushState();
  });
  handle('quit', () => app.quit());

  // 위치·크기 조절: 드래그를 시작할 때의 크기에서 마우스가 움직인 만큼만 바꾼다.
  let startBounds;
  handle('layout-begin', () => {
    startBounds = calendarWindow.win.getBounds();
  });
  handle('layout-drag', (edges, dx, dy) => calendarWindow.win.setBounds(dragBounds(startBounds, edges, dx, dy)));
  handle('layout-end', () => saveSettings({ bounds: calendarWindow.win.getBounds() }));
  handle('layout-reset', () => {
    calendarWindow.win.setBounds(defaultBounds());
    saveSettings({ bounds: null });
  });
}

function handle(channel, action) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return { ok: true, value: await action(...args) };
    } catch (error) {
      return { ok: false, message: error.message };
    }
  });
}

// edges: 'move' 또는 잡은 모서리 이름('left', 'top-right' 등)
function dragBounds({ x, y, width, height }, edges, dx, dy) {
  if (edges === 'move') return { x: x + dx, y: y + dy, width, height };
  if (edges.includes('left')) dx = Math.min(dx, width - MIN_SIZE.width);
  if (edges.includes('top')) dy = Math.min(dy, height - MIN_SIZE.height);
  return {
    x: edges.includes('left') ? x + dx : x,
    y: edges.includes('top') ? y + dy : y,
    width: Math.max(MIN_SIZE.width, width + (edges.includes('right') ? dx : edges.includes('left') ? -dx : 0)),
    height: Math.max(MIN_SIZE.height, height + (edges.includes('bottom') ? dy : edges.includes('top') ? -dy : 0)),
  };
}

function createTray() {
  tray = new Tray(ICON);
  tray.setToolTip(demo ? '바탕화면 캘린더 (연습 모드)' : '바탕화면 캘린더');
  tray.on('click', () => calendarWindow.pin.raise());
  // 오른쪽 클릭할 때마다 새로 만들어서 자동 실행 체크 표시를 항상 맞춘다.
  tray.on('right-click', () => {
    tray.popUpContextMenu(
      Menu.buildFromTemplate([
        { label: '달력 앞으로 꺼내기', click: () => calendarWindow.pin.raise() },
        { label: '지금 동기화', click: () => service.sync() },
        { type: 'separator' },
        {
          label: '윈도우 시작할 때 자동 실행',
          type: 'checkbox',
          checked: autoStartEnabled(),
          enabled: !demo,
          click: ({ checked }) => {
            setAutoStart(checked);
            pushState();
          },
        },
        { type: 'separator' },
        { label: '종료', click: () => app.quit() },
      ]),
    );
  });
}

// 개발 중에는 electron.exe에 프로젝트 폴더를 알려줘야 이 앱이 켜진다.
// 띄어쓰기가 있는 경로는 Electron이 따옴표로 감싸 준다. 여기서 또 감싸면 경로가 깨진다.
function loginItem() {
  return { path: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] };
}

function autoStartEnabled() {
  return !demo && app.getLoginItemSettings(loginItem()).openAtLogin;
}

function setAutoStart(enabled) {
  if (!demo) app.setLoginItemSettings({ ...loginItem(), openAtLogin: enabled });
}
