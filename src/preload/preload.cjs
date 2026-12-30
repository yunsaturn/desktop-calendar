// 화면(웹 페이지)과 메인 프로세스 사이의 유일한 통로.
// 화면에는 Node.js 권한을 주지 않고, 여기 적힌 기능만 쓸 수 있게 한다.
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result.ok) throw new Error(result.message);
  return result.value;
}

contextBridge.exposeInMainWorld('calendar', {
  onState: (listener) => ipcRenderer.on('state', (_event, state) => listener(state)),
  getState: () => call('state'),
  showMonth: (year, month) => call('show-month', year, month),
  sync: () => call('sync'),
  login: (id, password) => call('login', id, password),
  saveEvent: (target, calendarUrl, fields, scope) => call('save-event', target, calendarUrl, fields, scope),
  deleteEvent: (target, scope) => call('delete-event', target, scope),
  setAppearance: (appearance) => call('set-appearance', appearance),
  setAutoStart: (enabled) => call('set-auto-start', enabled),
  layoutBegin: () => call('layout-begin'),
  layoutDrag: (edges, dx, dy) => call('layout-drag', edges, dx, dy),
  layoutEnd: () => call('layout-end'),
  layoutReset: () => call('layout-reset'),
  quit: () => call('quit'),
});
