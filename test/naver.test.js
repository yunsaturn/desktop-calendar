// 가짜 네이버 서버에 실제로 접속해서 조회·추가·수정·삭제를 확인한다.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { connectNaver, createEvent, deleteEvent, listCalendars, listEvents, updateEvent } from '../src/core/naver.js';
import { DEMO_ACCOUNT, startFakeNaver } from '../src/demo/fake-naver.js';

const range = [new Date('2026-12-01T00:00:00+09:00'), new Date('2027-01-01T00:00:00+09:00')];
const at = (text) => new Date(`${text}+09:00`);
const meeting = { title: '회의', location: '', memo: '', allDay: false, start: at('2026-12-03T10:00:00'), end: at('2026-12-03T11:00:00') };

let server;
let client;
let calendars;
const read = (index = 1) => listEvents(client, calendars[index], ...range);

before(async () => {
  server = await startFakeNaver();
  client = await connectNaver(DEMO_ACCOUNT, { serverUrl: server.serverUrl });
  calendars = await listCalendars(client);
});
after(() => server.close());

test('캘린더 목록: 할 일 목록은 빼고, 쓰기 권한을 구분한다', () => {
  assert.deepEqual(calendars.map((c) => [c.name, c.writable]), [['가족 (연습용)', true], ['내 캘린더 (연습용)', true], ['네이버 예약 (연습용)', false]]);
  assert.deepEqual(calendars.map((c) => c.color), ['#3BA776', '#4C7DF0', '#E08A3C']);
});

test('비밀번호가 틀리면 401 에러가 난다', async () => {
  await assert.rejects(connectNaver({ ...DEMO_ACCOUNT, password: 'x' }, { serverUrl: server.serverUrl }), /401/);
});

test('추가 → 수정 → 삭제', async () => {
  await createEvent(client, calendars[1].url, meeting);
  const [created] = await read();
  assert.equal(created.title, '회의');

  await updateEvent(client, created, { ...created, title: '팀 회의' }, 'one');
  const [updated] = await read();
  assert.equal(updated.title, '팀 회의');
  assert.equal(updated.url, created.url);

  await deleteEvent(client, updated, 'one');
  assert.deepEqual(await read(), []);
});

test('다른 곳에서 먼저 바뀐 일정은 덮어쓰거나 지우지 않는다', async () => {
  await createEvent(client, calendars[1].url, meeting);
  const [mine] = await read();
  await updateEvent(client, mine, { ...mine, title: '가족이 고친 제목' }, 'one');

  await assert.rejects(updateEvent(client, mine, { ...mine, title: '내가 고친 제목' }, 'one'), /다른 곳에서 바뀐/);
  await assert.rejects(deleteEvent(client, mine, 'one'), /다른 곳에서 바뀐/);
  const [current] = await read();
  assert.equal(current.title, '가족이 고친 제목');

  await deleteEvent(client, current, 'one');
  await assert.rejects(deleteEvent(client, current, 'one'), /이미 삭제된/);
});

test('반복 일정: 하나만 삭제한 뒤 전체 삭제', async () => {
  await createEvent(client, calendars[1].url, { ...meeting, repeat: 'WEEKLY' });
  const events = await read();
  assert.equal(events.length, 5);

  await deleteEvent(client, events[0], 'one');
  const rest = await read();
  assert.equal(rest.length, 4);

  await deleteEvent(client, rest[0], 'all');
  assert.deepEqual(await read(), []);
});

test('읽기 전용 캘린더에는 추가할 수 없다', async () => {
  await assert.rejects(createEvent(client, calendars[2].url, meeting), /권한이 없어요/);
});

// 네이버가 아닌 서버. 받은 요청의 비밀번호 머리글을 모아 둔다.
async function startStranger(respond) {
  const seen = [];
  const stranger = createServer((request, response) => {
    seen.push(request.headers.authorization ?? null);
    respond(response);
  });
  await new Promise((done) => stranger.listen(0, '127.0.0.1', done));
  return { seen, url: `http://127.0.0.1:${stranger.address().port}`, close: () => stranger.close() };
}

test('네이버가 아닌 주소로는 요청을 보내지 않는다', async () => {
  const stranger = await startStranger((response) => response.writeHead(201).end());
  await assert.rejects(createEvent(client, `${stranger.url}/calendar/`, meeting), /네이버가 아닌 주소/);
  assert.deepEqual(stranger.seen, []);
  stranger.close();
});

test('다른 주소로 넘기는 답을 받아도 비밀번호는 따라가지 않는다', async () => {
  const stranger = await startStranger((response) => response.writeHead(404).end());
  const redirecting = await startStranger((response) => response.writeHead(307, { Location: `${stranger.url}/` }).end());
  await assert.rejects(connectNaver(DEMO_ACCOUNT, { serverUrl: redirecting.url }));
  assert.ok(redirecting.seen.some(Boolean));
  assert.ok(stranger.seen.every((password) => password === null));
  stranger.close();
  redirecting.close();
});
