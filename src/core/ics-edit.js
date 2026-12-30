// 일정 텍스트(ICS)를 새로 만들거나 고친다.
// 고칠 때는 원본을 그대로 두고 바뀐 항목만 바꾼다. 알림이나 참석자처럼 이 앱이 모르는 정보를 지우지 않기 위해서다.
//
// fields 모양: { title, location, memo, allDay, start: Date, end: Date, repeat }
// 종일 일정의 end는 마지막 날의 다음 날 0시다.
import ICAL from 'ical.js';
import { readMemo } from './ics.js';

const SEOUL = 'Asia/Seoul';
const SEOUL_OFFSET = 9 * 60 * 60 * 1000;
const SEOUL_VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${SEOUL}`,
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:+0900',
  'TZOFFSETTO:+0900',
  'TZNAME:KST',
  'END:STANDARD',
  'END:VTIMEZONE',
].join('\r\n');

export function createIcs(fields) {
  const uid = crypto.randomUUID();
  const calendar = new ICAL.Component('vcalendar');
  calendar.addPropertyWithValue('version', '2.0');
  calendar.addPropertyWithValue('prodid', '-//desktop-calendar//KO');
  ensureSeoulTimezone(calendar);

  const vevent = new ICAL.Component('vevent');
  calendar.addSubcomponent(vevent);
  vevent.addPropertyWithValue('uid', uid);
  vevent.addPropertyWithValue('created', ICAL.Time.now().convertToZone(ICAL.Timezone.utcTimezone));
  setTexts(vevent, fields);
  setTimes(vevent, fields);
  if (fields.repeat) vevent.addPropertyWithValue('rrule', ICAL.Recur.fromData({ freq: fields.repeat }));
  markChanged(vevent);

  return { uid, ics: calendar.toString() };
}

// occurrence: 반복 일정이면 어느 회차인지, 아니면 null
// scope: 'one' = 이 일정만, 'all' = 반복 전체
export function editIcs(ics, fields, { occurrence = null, scope = 'one' } = {}) {
  const { calendar, master, overrides } = open(ics);
  ensureSeoulTimezone(calendar);

  if (occurrence === null) {
    setTexts(master, fields);
    setTimesIfChanged(master, fields);
    markChanged(master);
    return calendar.toString();
  }

  if (scope === 'all') {
    // 음력 생일처럼 회차마다 따로 적힌 일정도 함께 바꾼다.
    // 단, 다른 회차에만 다르게 적어 둔 내용은 건드리지 않는다.
    const edited = findOverride(overrides, occurrence) ?? master;
    const editedBefore = readTexts(edited);
    const common = readTexts(master ?? edited);
    const changedKeys = Object.keys(common).filter((key) => (fields[key] ?? '') !== editedBefore[key]);

    for (const vevent of [master, ...overrides].filter(Boolean)) {
      const texts = readTexts(vevent);
      for (const key of changedKeys) {
        if (vevent === master || vevent === edited || texts[key] === common[key]) texts[key] = fields[key];
      }
      setTexts(vevent, texts);
      markChanged(vevent);
    }
    return calendar.toString();
  }

  let target = findOverride(overrides, occurrence);
  if (target) {
    setTimesIfChanged(target, fields);
  } else {
    // 원본을 복사해 "이 회차는 이렇게 바뀌었다"는 예외 일정을 만든다.
    target = new ICAL.Component(structuredClone(master.toJSON()));
    for (const name of ['rrule', 'rdate', 'exdate', 'exrule']) target.removeAllProperties(name);
    target.addProperty(occurrenceProperty('recurrence-id', master, occurrence));
    calendar.addSubcomponent(target);
    setTimes(target, fields);
  }
  setTexts(target, fields);
  markChanged(target);
  return calendar.toString();
}

// 반복 일정에서 한 회차만 뺀다. 남는 일정이 없으면 null을 돌려준다(통째로 지우면 된다는 뜻).
export function removeOccurrence(ics, occurrence) {
  const { calendar, master, overrides } = open(ics);
  const override = findOverride(overrides, occurrence);
  if (override) calendar.removeSubcomponent(override);

  if (!master) return overrides.length > 1 ? calendar.toString() : null;

  master.addProperty(occurrenceProperty('exdate', master, occurrence));
  markChanged(master);
  return calendar.toString();
}

function open(ics) {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  const vevents = calendar.getAllSubcomponents('vevent');
  return {
    calendar,
    master: vevents.find((v) => !v.hasProperty('recurrence-id')),
    overrides: vevents.filter((v) => v.hasProperty('recurrence-id')),
  };
}

function findOverride(overrides, occurrence) {
  return overrides.find((v) => v.getFirstPropertyValue('recurrence-id').toString() === occurrence);
}

// 회차를 가리키는 값은 원본 DTSTART와 같은 형식(종일/시간대)으로 적어야 서버와 다른 앱이 짝을 찾는다.
function occurrenceProperty(name, master, occurrence) {
  const startProperty = master.getFirstProperty('dtstart');
  const masterStart = startProperty.getFirstValue();
  let time = ICAL.Time.fromString(occurrence, startProperty);
  if (!time.isDate && time.zone !== masterStart.zone) time = time.convertToZone(masterStart.zone);

  const property = new ICAL.Property(name);
  property.setValue(time);
  const tzid = startProperty.getFirstParameter('tzid');
  if (tzid) property.setParameter('tzid', tzid);
  return property;
}

function readTexts(vevent) {
  return {
    title: vevent.getFirstPropertyValue('summary') ?? '',
    location: vevent.getFirstPropertyValue('location') ?? '',
    memo: readMemo(vevent),
  };
}

function setTexts(vevent, fields) {
  const current = readTexts(vevent);
  const names = { title: 'summary', location: 'location', memo: 'description' };
  for (const [key, name] of Object.entries(names)) {
    const value = fields[key] ?? '';
    if (value === current[key]) continue;
    if (value) vevent.updatePropertyWithValue(name, value);
    else vevent.removeAllProperties(name);
  }
}

function setTimesIfChanged(vevent, fields) {
  const { startDate, endDate } = new ICAL.Event(vevent, { exceptions: [] });
  const same =
    startDate.isDate === fields.allDay &&
    startDate.toJSDate().getTime() === fields.start.getTime() &&
    endDate.toJSDate().getTime() === fields.end.getTime();
  if (!same) setTimes(vevent, fields);
}

function setTimes(vevent, { allDay, start, end }) {
  vevent.removeAllProperties('duration');
  setTime(vevent, 'dtstart', start, allDay);
  setTime(vevent, 'dtend', end, allDay);
}

function setTime(vevent, name, date, allDay) {
  const property = new ICAL.Property(name);
  if (allDay) {
    property.setValue(
      new ICAL.Time({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), isDate: true }),
    );
  } else {
    // 한국은 서머타임이 없으므로, 9시간을 더한 뒤 UTC 값을 읽으면 언제나 서울 시각이 된다.
    const seoul = new Date(date.getTime() + SEOUL_OFFSET);
    property.setValue(
      new ICAL.Time({
        year: seoul.getUTCFullYear(),
        month: seoul.getUTCMonth() + 1,
        day: seoul.getUTCDate(),
        hour: seoul.getUTCHours(),
        minute: seoul.getUTCMinutes(),
        second: seoul.getUTCSeconds(),
      }),
    );
    property.setParameter('tzid', SEOUL);
  }
  vevent.removeAllProperties(name);
  vevent.addProperty(property);
}

function markChanged(vevent) {
  const now = ICAL.Time.now().convertToZone(ICAL.Timezone.utcTimezone);
  vevent.updatePropertyWithValue('dtstamp', now);
  vevent.updatePropertyWithValue('last-modified', now);
  vevent.updatePropertyWithValue('sequence', Number(vevent.getFirstPropertyValue('sequence') ?? -1) + 1);
}

function ensureSeoulTimezone(calendar) {
  if (calendar.getTimeZoneByID(SEOUL)) return;
  calendar.addSubcomponent(new ICAL.Component(ICAL.parse(SEOUL_VTIMEZONE)));
}
