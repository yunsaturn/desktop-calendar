import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, DEFAULT_APPEARANCE, PALETTE, PRESETS, readAppearance, textColorOn, textToneOf } from '../src/shared/appearance.js';

test('저장된 색이 없거나 잘못됐으면 기본값을 쓴다', () => {
  assert.deepEqual(readAppearance({}), DEFAULT_APPEARANCE);
  assert.deepEqual(
    readAppearance({ opacity: '진하게', boardColor: 'red; }', accentColor: '#12', textTone: 'x', calendarColors: { a: 'blue', b: '#112233' } }),
    { ...DEFAULT_APPEARANCE, calendarColors: { b: '#112233' } },
  );
});

test('진하기 0%는 그대로 두고, 범위를 벗어난 값만 자른다', () => {
  assert.equal(readAppearance({ opacity: 0 }).opacity, 0);
  assert.equal(readAppearance({ opacity: 3 }).opacity, 1);
});

test('예전 버전의 밝은 배경화면용 설정을 이어받는다', () => {
  const appearance = readAppearance({ theme: 'light', opacity: 0.4 });
  assert.equal(appearance.boardColor, PRESETS[4].boardColor);
  assert.equal(textToneOf(appearance), 'dark');
  assert.equal(textToneOf(readAppearance({ theme: 'dark' })), 'light');
});

test('준비된 색은 모두 글자가 잘 보인다', () => {
  const colors = [...PALETTE, ...PRESETS.flatMap((preset) => [preset.boardColor, preset.accentColor])];
  for (const color of colors) assert.ok(contrast(color, textColorOn(color)) >= 4.5, color);
});

test('꺼 둔 캘린더 목록은 주소만 남긴다', () => {
  assert.deepEqual(readAppearance({ hiddenCalendars: ['/a/', 3, null] }).hiddenCalendars, ['/a/']);
  assert.deepEqual(readAppearance({ hiddenCalendars: '/a/' }).hiddenCalendars, []);
});
