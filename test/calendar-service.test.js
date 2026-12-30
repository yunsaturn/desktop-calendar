// 인터넷 끊김, 로그인 풀림, 충돌이 생겼을 때 화면에 보여줄 상태를 확인한다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEMO_ACCOUNT, startFakeNaver } from '../src/demo/fake-naver.js';
import { CalendarService, emptyCache } from '../src/main/calendar-service.js';

const event = { title: '회의', location: '', memo: '', allDay: false, start: new Date(2026, 11, 3, 10), end: new Date(2026, 11, 3, 11) };

function createService(serverUrl, { account = DEMO_ACCOUNT, cache = emptyCache() } = {}) {
  const saved = { account, cache: null };
  const service = new CalendarService({
    serverUrl,
    cache,
    credentials: { load: () => saved.account, save: (value) => (saved.account = value) },
    saveCache: (value) => (saved.cache = JSON.stringify(value)),
    onChange: () => {},
  });
  service.view = { year: 2026, month: 11 };
  return { service, saved };
}

test('저장한 일정은 앱을 다시 켜고 인터넷이 없어도 보인다', async () => {
  const server = await startFakeNaver();
  const first = createService(server.serverUrl);
  await first.service.sync();
  const mine = first.service.state().calendars[1].url;
  await first.service.saveEvent(null, mine, event);
  assert.equal(first.service.state().events.length, 1);
  await server.close();

  const second = createService(server.serverUrl, { cache: JSON.parse(first.saved.cache) });
  await second.service.sync();
  const { events, sync } = second.service.state();
  assert.equal(sync.status, 'offline');
  assert.equal(events[0].start.getTime(), event.start.getTime());
  await assert.rejects(second.service.saveEvent(null, mine, event), /인터넷/);
});

test('로그인이 안 되어 있거나 비밀번호가 바뀌면 로그인을 요청한다', async () => {
  const server = await startFakeNaver();
  for (const account of [null, { ...DEMO_ACCOUNT, password: 'old' }]) {
    const { service, saved } = createService(server.serverUrl, { account });
    await service.sync();
    assert.equal(service.state().sync.status, 'login');

    await assert.rejects(service.login(DEMO_ACCOUNT.id, 'wrong'), /맞지 않아요/);
    assert.deepEqual(saved.account, account); // 틀린 비밀번호는 저장하지 않는다.
    await service.login(DEMO_ACCOUNT.id, DEMO_ACCOUNT.password);
    assert.equal(service.state().sync.status, 'idle');
    assert.deepEqual(saved.account, DEMO_ACCOUNT);
  }
  await server.close();
});

test('편집 창을 연 사이에 바뀐 일정은, 동기화가 끝난 뒤에도 옛 내용으로 덮어쓰지 않는다', async () => {
  const server = await startFakeNaver();
  const [me, family] = [createService(server.serverUrl).service, createService(server.serverUrl).service];
  await me.sync();
  await me.saveEvent(null, me.state().calendars[0].url, event);
  await family.sync();

  const [opened] = me.state().events;
  await family.saveEvent(family.state().events[0], null, { ...event, title: '가족이 고침' }, 'one');
  await me.sync();
  await assert.rejects(me.saveEvent(opened, null, { ...event, title: '내가 고침' }, 'one'), /다른 곳에서 바뀐/);
  await assert.rejects(me.saveEvent(opened, null, { ...event, title: '내가 고침' }, 'one'), /다른 곳에서 바뀐/);
  assert.equal(me.state().events[0].title, '가족이 고침');
  await server.close();
});

test('동기화 중에 달을 넘기면 마지막에 본 달까지 받는다', async () => {
  const server = await startFakeNaver();
  const { service } = createService(server.serverUrl);
  const syncing = service.sync();
  service.showMonth(2027, 0);
  await syncing;
  assert.deepEqual(service.state().view, { year: 2027, month: 0 });
  assert.ok(service.state().sync.syncedAt);
  await server.close();
});
