// iCalendar(ICS) 텍스트를 앱에서 쓰는 일정 객체로 바꾼다.
// 네트워크를 전혀 모르는 순수 함수라서 가짜 데이터로 테스트하기 쉽다.
import ICAL from 'ical.js';

/**
 * rangeStart 이상 rangeEnd 미만인 기간에 걸치는 일정만 돌려준다.
 * 반복 일정은 그 기간에 실제로 일어나는 날짜마다 하나씩 펼친다.
 *
 * 돌려주는 모양: { uid, title, location, memo, start: Date, end: Date, allDay, recurring, occurrence }
 * end는 "그 시각 직전까지"라는 뜻이다. 12월 25일 하루짜리 종일 일정의 end는 12월 26일 0시다.
 * occurrence는 반복 일정에서 "몇 번째 회차인지"를 가리키는 원래 시작 시각이다. 한 번만 고치거나 지울 때 쓴다.
 */
export function parseEvents(icsText, rangeStart, rangeEnd) {
  const calendar = new ICAL.Component(ICAL.parse(icsText));
  const vevents = calendar
    .getAllSubcomponents('vevent')
    // exceptions: [] → 예외 처리는 라이브러리에 맡기지 않고 아래에서 직접 한다.
    .map((component) => new ICAL.Event(component, { exceptions: [] }));

  const results = [];
  const addIfInRange = (event, startTime, endTime, occurrenceTime = null) => {
    const start = startTime.toJSDate();
    const end = endTime.toJSDate();
    const overlaps = start < rangeEnd && (end > rangeStart || start >= rangeStart);
    const cancelled = event.component.getFirstPropertyValue('status') === 'CANCELLED';
    if (!overlaps || cancelled) return;
    results.push({
      uid: event.uid,
      title: event.summary ?? '',
      location: event.location ?? '',
      memo: readMemo(event.component),
      start,
      end,
      allDay: startTime.isDate,
      recurring: occurrenceTime !== null,
      occurrence: occurrenceTime?.toString() ?? null,
    });
  };

  // 1) 반복 중 "이번 한 번만" 바꾼 일정. RECURRENCE-ID에 원래 날짜가 적혀 있다.
  //    네이버의 음력 생일도 이 방식이라, 해마다 옮겨진 양력 날짜가 여기에 들어 있다.
  const replacedOccurrences = new Set();
  for (const event of vevents.filter((e) => e.isRecurrenceException())) {
    occurrenceKeys(event.recurrenceId).forEach((key) => replacedOccurrences.add(key));
    addIfInRange(event, event.startDate, event.endDate, event.recurrenceId);
  }

  // 2) 원본 일정. 반복이면 기간이 끝날 때까지 하나씩 펼친다.
  for (const event of vevents.filter((e) => !e.isRecurrenceException())) {
    if (!event.isRecurring()) {
      addIfInRange(event, event.startDate, event.endDate);
      continue;
    }

    const occurrences = event.iterator();
    let start;
    while ((start = occurrences.next()) && start.toJSDate() < rangeEnd) {
      // 1)에서 이미 바뀐 날짜로 넣었으므로 원래 날짜는 건너뛴다.
      if (occurrenceKeys(start).some((key) => replacedOccurrences.has(key))) continue;
      const end = start.clone();
      end.addDuration(event.duration);
      addIfInRange(event, start, end, start);
    }
  }

  return results;
}

// 다른 캘린더에서 넘어온 메모에는 <br>이 섞여 있어서 줄바꿈으로 바꾼다.
export function readMemo(vevent) {
  return (vevent.getFirstPropertyValue('description') ?? '').replace(/<br\s*\/?>/gi, '\n');
}

// 같은 회차라도 한쪽은 한국 시각, 한쪽은 UTC로 적혀 있을 수 있다.
// 적힌 시각과 절대 시각 중 하나라도 같으면 같은 회차로 본다.
function occurrenceKeys(time) {
  const written = time.toString().replace(/Z$/, '');
  return [`written:${written}`, `absolute:${time.toJSDate().getTime()}`];
}
