// 네이버 캘린더 서버를 흉내 낸다. 테스트와 연습 모드(npm run demo)에서 쓰고, 데이터는 메모리에만 있다.
// 실제 네이버에서 확인한 특이점도 똑같이 흉내 낸다.
//   - /.well-known/caldav 없음
//   - 첫 주소와 /principals/ 응답의 Content-Type이 text/plain
//   - 새 일정은 보낸 주소와 상관없이 UID.ics에 저장
//   - 캘린더 색에 #이 없을 때가 있음
import http from 'node:http';

export const DEMO_ACCOUNT = { id: 'demo', password: 'demo-password' };

const HOME = `/caldav/${DEMO_ACCOUNT.id}/calendar/`;
const CALENDARS = {
  family: { name: '가족 (연습용)', color: '3BA776', components: ['VEVENT'], writable: true },
  mine: { name: '내 캘린더 (연습용)', color: '#4C7DF0', components: ['VEVENT'], writable: true },
  booking: { name: '네이버 예약 (연습용)', color: '#E08A3C', components: ['VEVENT'], writable: false },
  todo: { name: '내 할 일', color: '#999999', components: ['VTODO'], writable: true },
};

export async function startFakeNaver() {
  const objects = new Map(); // 주소 → { ics, etag }
  let version = 0;
  const store = (path, ics) => objects.set(path, { ics, etag: `"${++version}"` });

  const server = http.createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const { pathname } = new URL(request.url, 'http://localhost');
    const reply = (status, text = '', headers = {}) => response.writeHead(status, headers).end(text);
    const multistatus = (parts, type = 'text/xml;charset=UTF-8') =>
      reply(207, wrap(parts.join('')), { 'Content-Type': type });

    if (pathname.startsWith('/.well-known/')) return reply(404);
    const expected = `Basic ${Buffer.from(`${DEMO_ACCOUNT.id}:${DEMO_ACCOUNT.password}`).toString('base64')}`;
    if (request.headers.authorization !== expected) {
      return reply(401, '', { 'WWW-Authenticate': 'basic realm="Naver Calendar"' });
    }

    const calendarKey = pathname.startsWith(HOME) ? pathname.slice(HOME.length).split('/')[0] : '';

    if (request.method === 'PROPFIND') {
      if (pathname === '/') {
        const principal = `<D:href>/principals/users/${DEMO_ACCOUNT.id}/</D:href>`;
        return multistatus([item('/', `<D:current-user-principal>${principal}</D:current-user-principal>`)], 'text/plain;charset=UTF-8');
      }
      if (pathname.startsWith('/principals/')) {
        const home = `<C:calendar-home-set><D:href>${HOME}</D:href></C:calendar-home-set>`;
        return multistatus([item(pathname, home)], 'text/plain;charset=UTF-8');
      }
      if (pathname === HOME) {
        const list = Object.entries(CALENDARS).map(([key, calendar]) => item(`${HOME}${key}/`, calendarProps(calendar)));
        return multistatus([item(HOME, '<D:resourcetype><D:collection/></D:resourcetype>'), ...list]);
      }
      return multistatus([item(pathname, '')]);
    }

    if (request.method === 'REPORT') {
      const withData = body.includes('calendar-multiget');
      const wanted = withData
        ? [...body.matchAll(/<(?:\w+:)?href>([^<]+)</g)].map((match) => match[1])
        : [...objects.keys()].filter((path) => path.startsWith(`${HOME}${calendarKey}/`));
      return multistatus(
        wanted.map((path) => {
          const object = objects.get(path);
          if (!object) return `<D:response><D:href>${path}</D:href><D:status>HTTP/1.1 404 Not Found</D:status></D:response>`;
          const data = withData ? `<C:calendar-data>${escapeXml(object.ics)}</C:calendar-data>` : '';
          return item(path, `<D:getetag>${escapeXml(object.etag)}</D:getetag>${data}`);
        }),
      );
    }

    const existing = objects.get(pathname);
    const ifMatch = request.headers['if-match'];
    if (request.method === 'PUT' || request.method === 'DELETE') {
      if (!CALENDARS[calendarKey]?.writable) return reply(403);
      if (ifMatch && ifMatch !== existing?.etag) return reply(412);
    }
    if (request.method === 'PUT') {
      if (request.headers['if-none-match'] === '*' && existing) return reply(412);
      const uid = body.match(/^UID:(.+)$/m)[1].trim();
      store(`${HOME}${calendarKey}/${uid}.ics`, body);
      return reply(existing ? 204 : 201);
    }
    if (request.method === 'DELETE') {
      return reply(objects.delete(pathname) ? 204 : 404);
    }
    return reply(405);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    serverUrl: `http://127.0.0.1:${server.address().port}`,
    put: (calendarKey, uid, ics) => store(`${HOME}${calendarKey}/${uid}.ics`, ics),
    ics: () => [...objects.values()].map((object) => object.ics),
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

function calendarProps({ name, color, components, writable }) {
  return [
    `<D:displayname>${name}</D:displayname>`,
    `<A:calendar-color>${color}</A:calendar-color>`,
    '<D:resourcetype><D:collection/><C:calendar/></D:resourcetype>',
    `<C:supported-calendar-component-set>${components.map((c) => `<C:comp name="${c}"/>`).join('')}</C:supported-calendar-component-set>`,
    `<D:current-user-privilege-set><D:privilege><D:read/></D:privilege>${writable ? '<D:privilege><D:write/></D:privilege>' : ''}</D:current-user-privilege-set>`,
  ].join('');
}

function wrap(content) {
  return `<?xml version="1.0" encoding="UTF-8"?><D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="http://apple.com/ns/ical/">${content}</D:multistatus>`;
}

function item(path, props) {
  return `<D:response><D:href>${path}</D:href><D:propstat><D:prop>${props}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
}

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
