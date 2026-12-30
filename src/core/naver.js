// 네이버 캘린더(CalDAV)와 통신한다.
import { createDAVClient } from 'tsdav';
import { createIcs, editIcs, removeOccurrence } from './ics-edit.js';
import { parseEvents } from './ics.js';

const SERVER_URL = 'https://caldav.calendar.naver.com';
const ONE_DAY = 24 * 60 * 60 * 1000;
const TIMEOUT = 20 * 1000;

// 로그인하면서 "내 캘린더들이 어느 주소에 있는지"까지 찾아낸다.
// trace를 켜면 서버와 주고받은 요청을 한 줄씩 출력한다. 비밀번호는 출력하지 않는다.
export function connectNaver({ id, password }, { trace = false, serverUrl = SERVER_URL } = {}) {
  const { origin } = new URL(serverUrl);
  return createDAVClient({
    serverUrl,
    credentials: { username: id, password },
    authMethod: 'Basic',
    defaultAccountType: 'caldav',
    fetch: async (url, init) => {
      // 요청마다 비밀번호가 함께 나간다. 받은 자료에 낯선 주소가 섞여 있어도 그쪽으로는 보내지 않는다.
      if (new URL(url).origin !== origin) throw new Error('네이버가 아닌 주소라서 연결하지 않았어요.');
      return naverFetch(url, init, trace);
    },
  });
}

export async function listCalendars(client) {
  const calendars = await client.fetchCalendars({
    props: {
      'd:displayname': {},
      'ca:calendar-color': {},
      'd:current-user-privilege-set': {},
    },
    projectedProps: { currentUserPrivilegeSet: true },
  });
  return calendars
    // 할 일(VTODO) 전용 목록은 뺀다. 종류를 안 알려주는 캘린더는 일정용으로 본다.
    .filter(({ components }) => components.length === 0 || components.includes('VEVENT'))
    .map(({ url, displayName, calendarColor, projectedProps }) => ({
      url,
      name: displayName || '(이름 없음)',
      color: normalizeColor(calendarColor),
      writable: canWrite(projectedProps?.currentUserPrivilegeSet),
    }));
}

export async function listEvents(client, calendar, rangeStart, rangeEnd) {
  const objects = await client.fetchCalendarObjects({
    calendar: { url: calendar.url },
    // 종일 일정의 시간대를 서버가 다르게 볼 수 있어서 하루씩 넉넉하게 받고,
    // 정확한 기간은 parseEvents에서 자른다.
    timeRange: {
      start: new Date(rangeStart.getTime() - ONE_DAY).toISOString(),
      end: new Date(rangeEnd.getTime() + ONE_DAY).toISOString(),
    },
    // tsdav는 기본값으로 주소에 .ics가 없는 일정을 말없이 버린다. 전부 받도록 바꾼다.
    urlFilter: () => true,
  });

  return objects.flatMap(({ url, etag, data }) => {
    try {
      return parseEvents(data, rangeStart, rangeEnd).map((event) => ({
        ...event,
        id: `${url}#${event.occurrence ?? ''}`,
        url,
        etag,
        calendarUrl: calendar.url,
      }));
    } catch (error) {
      // 일정 하나가 깨졌다고 달력 전체가 안 나오면 곤란하니, 알리고 넘어간다.
      console.warn(`해석하지 못해 건너뛴 일정: ${url}\n  이유: ${error.message}`);
      return [];
    }
  });
}

export async function createEvent(client, calendarUrl, fields) {
  const { uid, ics } = createIcs(fields);
  // 네이버는 어떤 주소로 보내도 UID.ics에 저장하므로, 처음부터 그 이름으로 보낸다.
  const response = await client.createCalendarObject({
    calendar: { url: calendarUrl },
    filename: `${uid}.ics`,
    iCalString: ics,
  });
  assertSaved(response);
}

export async function updateEvent(client, event, fields, scope) {
  const { etag, data } = await fetchCurrent(client, event);
  await put(client, event.url, etag, editIcs(data, fields, { occurrence: event.occurrence, scope }));
}

export async function deleteEvent(client, event, scope) {
  const { etag, data } = await fetchCurrent(client, event);
  const remaining = event.recurring && scope === 'one' ? removeOccurrence(data, event.occurrence) : null;
  if (remaining) {
    await put(client, event.url, etag, remaining);
  } else {
    assertSaved(await client.deleteCalendarObject({ calendarObject: { url: event.url, etag } }));
  }
}

async function put(client, url, etag, data) {
  assertSaved(await client.updateCalendarObject({ calendarObject: { url, etag, data } }));
}

// 고치기 직전에 서버의 최신 내용을 다시 받는다. ETag는 내용이 바뀔 때마다 달라지는 버전표라서,
// 화면에 보이던 것과 다르면 그사이 다른 사람이 고쳤다는 뜻이다. 그대로 덮어쓰지 않고 멈춘다.
async function fetchCurrent(client, event) {
  const [current] = await client
    .fetchCalendarObjects({
      calendar: { url: event.calendarUrl },
      objectUrls: [event.url],
      urlFilter: () => true,
    })
    .catch((error) => {
      if (/\b404\b|incomplete response/.test(error.message)) return [];
      throw error;
    });
  if (!current) throw new Error('이미 삭제된 일정이에요. 달력을 새로 불러왔어요.');
  if (current.etag !== event.etag) {
    throw new Error('그사이 다른 곳에서 바뀐 일정이에요. 새로 불러온 내용을 확인하고 다시 고쳐 주세요.');
  }
  return current;
}

function assertSaved(response) {
  if (response.ok) return;
  const reasons = {
    401: '네이버 로그인이 풀렸어요. 설정에서 다시 로그인해 주세요.',
    403: '이 캘린더를 고칠 권한이 없어요.',
    404: '이미 삭제된 일정이에요. 달력을 새로 불러왔어요.',
    412: '그사이 다른 곳에서 바뀐 일정이에요. 새로 불러온 내용을 확인하고 다시 고쳐 주세요.',
  };
  throw new Error(reasons[response.status] ?? `네이버가 저장을 거절했어요 (${response.status} ${response.statusText})`);
}

// 네이버는 색을 '#26AA85'로도, '#' 없이 'a7741c'로도 보낸다. '#26AA85'로 맞추고, 색이 아니면 null을 쓴다.
function normalizeColor(color) {
  const hex = /^#?([0-9a-f]{6})/i.exec(color ?? '')?.[1];
  return hex ? `#${hex}` : null;
}

// 서버가 권한을 알려주지 않으면 쓸 수 있다고 보고, 실제 저장할 때의 응답(403)에 맡긴다.
function canWrite(privilegeSet) {
  if (!privilegeSet?.privilege) return true;
  const names = [privilegeSet.privilege].flat().flatMap((privilege) => Object.keys(privilege));
  return ['all', 'write', 'writeContent'].some((name) => names.includes(name));
}

// tsdav는 Content-Type에 xml이라고 적힌 응답만 해석한다. 그런데 네이버는 첫 주소(/)와 /principals/ 응답을
// 본문이 XML인데도 text/plain으로 보내서, tsdav가 "cannot find principalUrl"로 멈춘다. (2026-12-29 확인)
// 207 응답의 본문은 규약상 항상 XML이므로 이름표를 바로잡아 준다.
async function naverFetch(url, init, trace) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), ...init });
  const contentType = response.headers.get('content-type');
  if (trace) {
    const method = init?.method ?? 'GET';
    console.log(`  [통신] ${method} ${url} → ${response.status} (Content-Type: ${contentType ?? '없음'})`);
  }
  if (response.status !== 207 || contentType?.toLowerCase().includes('xml')) return response;

  const headers = new Headers(response.headers);
  headers.set('content-type', 'application/xml; charset=utf-8');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
