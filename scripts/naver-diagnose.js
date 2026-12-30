// 네이버 서버의 응답 원문을 그대로 보여주는 진단 도구. 아무것도 고치거나 저장하지 않는다.
// 라이브러리(tsdav)를 거치지 않고 직접 물어봐서, 서버가 실제로 뭐라고 답하는지 확인한다.
import { loadCredentials } from '../src/core/credentials.js';

const SERVER_URL = 'https://caldav.calendar.naver.com/';

const credentials = loadCredentials('naver');
if (!credentials) {
  console.error('저장된 네이버 계정이 없습니다. 먼저 실행해 주세요: npm run naver:login');
  process.exit(1);
}
const { id, password } = credentials;

await ask('질문 1: 나는 누구? (tsdav가 보낸 것과 같은 질문)', '<d:current-user-principal/>');
await ask('질문 2: 내 캘린더 보관함은 어디?', '<c:calendar-home-set/>');

async function ask(title, property) {
  const response = await fetch(SERVER_URL, {
    method: 'PROPFIND',
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${password}`).toString('base64')}`,
      'Content-Type': 'text/xml; charset=utf-8',
      Depth: '0', // 0 = 이 주소 자체에 대해서만, 1 = 바로 아래 항목까지
    },
    body: `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${property}</d:prop></d:propfind>`,
  });
  const xml = await response.text();

  console.log(`\n■ ${title}`);
  console.log(`  상태: ${response.status} ${response.statusText}`);
  console.log(`  Content-Type: ${response.headers.get('content-type') ?? '없음'}`);
  // 채팅에 붙여넣어도 되도록 아이디를 가리고, 태그마다 줄을 바꿔 읽기 쉽게 한다.
  console.log(xml.replaceAll(id, '<내아이디>').replace(/></g, '>\n<') || '  (내용 없음)');
}
