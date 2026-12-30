// 화면에 보여줄 일정을 들고 있으면서 네이버와 맞춘다.
// 받아 둔 일정을 먼저 보여주고, 그 뒤에 새로 받아 바꿔 끼운다. 그래서 인터넷이 없어도 마지막 일정이 보인다.
import { connectNaver, createEvent, deleteEvent, listCalendars, listEvents, updateEvent } from '../core/naver.js';
import { monthGrid } from '../shared/month.js';

export class CalendarService {
  #client = null;
  #running = null;
  #runAgain = false;
  #sync = { status: 'idle', message: '' };

  constructor({ credentials, serverUrl, cache, saveCache, onChange }) {
    this.credentials = credentials; // { load(), save(value) }
    this.serverUrl = serverUrl;
    this.cache = reviveDates(cache);
    this.saveCache = saveCache;
    this.onChange = onChange;
    const now = new Date();
    this.view = { year: now.getFullYear(), month: now.getMonth() };
  }

  state() {
    const saved = this.cache.months[this.#monthKey()];
    return {
      view: this.view,
      calendars: this.cache.calendars,
      events: saved?.events ?? [],
      sync: { ...this.#sync, syncedAt: saved?.syncedAt ?? null },
    };
  }

  showMonth(year, month) {
    const date = new Date(year, month, 1);
    this.view = { year: date.getFullYear(), month: date.getMonth() };
    this.onChange();
    this.sync();
  }

  // 동기화가 겹치지 않게 한 번에 하나만 돌린다. 도는 중에 또 부르면 끝난 뒤 한 번 더 돈다.
  sync() {
    this.#runAgain = true;
    this.#running ??= (async () => {
      while (this.#runAgain) {
        this.#runAgain = false;
        await this.#syncOnce();
      }
      this.#running = null;
    })();
    return this.#running;
  }

  async login(id, password) {
    const account = { id, password };
    try {
      this.#client = await connectNaver(account, { serverUrl: this.serverUrl });
    } catch (error) {
      const { status, message } = explain(error);
      throw new Error(status === 'login' ? '아이디나 애플리케이션 비밀번호가 맞지 않아요.' : message);
    }
    if (this.credentials.load()?.id !== id) this.cache = emptyCache();
    this.credentials.save(account);
    await this.sync();
  }

  // target: 고칠 일정 { id, etag }, 새 일정이면 null
  saveEvent(target, calendarUrl, fields, scope) {
    return this.#write((client) =>
      target ? updateEvent(client, this.#find(target), fields, scope) : createEvent(client, calendarUrl, fields),
    );
  }

  deleteEvent(target, scope) {
    return this.#write((client) => deleteEvent(client, this.#find(target), scope));
  }

  async #write(action) {
    try {
      await action(await this.#connect());
    } catch (error) {
      const { status, message } = explain(error);
      throw new Error(status === 'offline' ? '인터넷에 연결되지 않아 저장하지 못했어요.' : message);
    } finally {
      // 저장에 성공했든 충돌이 났든, 네이버에 있는 내용을 다시 받아 화면을 맞춘다.
      await this.sync();
    }
  }

  // 화면을 연 뒤에 동기화로 내용이 바뀌었을 수 있으므로, 화면이 보고 있던 버전(etag)인지도 확인한다.
  #find({ id, etag }) {
    const event = this.state().events.find((candidate) => candidate.id === id);
    if (!event) throw new Error('이미 삭제되었거나 옮겨진 일정이에요.');
    if (event.etag !== etag) throw new Error('그사이 다른 곳에서 바뀐 일정이에요. 창을 닫고 새 내용을 확인해 주세요.');
    return event;
  }

  async #connect() {
    if (this.#client) return this.#client;
    const account = this.credentials.load();
    if (!account) throw new Error('401 저장된 네이버 계정이 없음');
    this.#client = await connectNaver(account, { serverUrl: this.serverUrl });
    return this.#client;
  }

  async #syncOnce() {
    const key = this.#monthKey();
    const { start, end } = monthGrid(this.view.year, this.view.month);
    this.#setSync('syncing');
    try {
      const client = await this.#connect();
      const calendars = await listCalendars(client);
      const events = [];
      for (const calendar of calendars) events.push(...(await listEvents(client, calendar, start, end)));

      this.cache.calendars = calendars;
      this.cache.months[key] = { events, syncedAt: new Date() };
      await this.saveCache(this.cache);
      this.#setSync('idle');
    } catch (error) {
      this.#client = null; // 다음에는 처음부터 다시 접속한다.
      const { status, message } = explain(error);
      if (status === 'error') console.error('동기화 실패:', error);
      this.#setSync(status, message);
    }
  }

  #setSync(status, message = '') {
    this.#sync = { status, message };
    this.onChange();
  }

  #monthKey() {
    return `${this.view.year}-${String(this.view.month + 1).padStart(2, '0')}`;
  }
}

export function emptyCache() {
  return { calendars: [], months: {} };
}

function explain(error) {
  const text = `${error.message} ${error.cause?.code ?? ''}`;
  if (/\b401\b/.test(text)) return { status: 'login', message: '네이버에 다시 로그인해 주세요.' };
  if (error.name === 'TimeoutError' || /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT/.test(text)) {
    return { status: 'offline', message: '인터넷에 연결되지 않았어요.' };
  }
  return { status: 'error', message: error.message };
}

// JSON에는 날짜 형식이 없어서 문자열로 저장된다. 읽을 때 Date로 되돌린다.
function reviveDates(cache) {
  for (const month of Object.values(cache.months)) {
    month.syncedAt = new Date(month.syncedAt);
    for (const event of month.events) {
      event.start = new Date(event.start);
      event.end = new Date(event.end);
    }
  }
  return cache;
}
