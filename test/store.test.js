// 일정 사본이 평문으로 남지 않는지 확인한다. 진짜 암호화 대신 글자를 뒤집는 가짜 cipher를 쓴다.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { moveToSecret, readSecret, writeSecret } from '../src/main/store.js';

const folder = mkdtempSync(join(tmpdir(), 'calendar-store-'));
after(() => rmSync(folder, { recursive: true }));

const flip = (text) => [...text].reverse().join('');
const cipher = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (text) => Buffer.from(flip(text)),
  decryptStringAsync: async (buffer) => ({ result: flip(buffer.toString()), shouldReEncrypt: false }),
};
const cache = { calendars: [], months: { '2026-12': { events: [{ title: '병원' }] } } };

test('암호화해서 저장하고 그대로 읽는다', async () => {
  const path = join(folder, 'a.dat');
  await writeSecret(path, cipher, cache);
  assert.ok(!readFileSync(path, 'utf8').includes('병원'));
  assert.deepEqual(await readSecret(path, cipher, null), cache);
});

test('풀 수 없는 파일이면 빈 값으로 시작한다', async () => {
  const path = join(folder, 'b.dat');
  writeFileSync(path, '깨진 내용');
  assert.equal(await readSecret(path, cipher, null), null);
  assert.equal(await readSecret(join(folder, '없는 파일'), cipher, null), null);
});

test('암호화할 수 없으면 평문으로 저장하지 않는다', async () => {
  const path = join(folder, 'c.dat');
  await writeSecret(path, { ...cipher, isAsyncEncryptionAvailable: async () => false }, cache);
  assert.ok(!existsSync(path));
});

test('예전 평문 파일은 암호화해서 옮기고 지운다', async () => {
  const [plain, path] = [join(folder, 'events.json'), join(folder, 'events.dat')];
  writeFileSync(plain, JSON.stringify(cache));
  await moveToSecret(plain, path, cipher);
  assert.ok(!existsSync(plain));
  assert.deepEqual(await readSecret(path, cipher, null), cache);

  await moveToSecret(plain, path, cipher); // 옮긴 뒤에 다시 켜도 그대로다.
  assert.deepEqual(await readSecret(path, cipher, null), cache);
});
