// 설정과 일정 사본을 내 PC의 파일로 저장한다. 일정 사본은 사적인 내용이라 암호화한다.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// 파일이 없거나 깨졌으면 fallback을 쓴다. 일정은 네이버에서 다시 받으면 되므로 잃는 것이 없다.
export function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(path, value) {
  writeFile(path, JSON.stringify(value));
}

// cipher는 Electron의 safeStorage다. 암호를 푸는 열쇠를 Windows가 내 로그인 계정에 묶어 보관하므로,
// 다른 계정이 파일을 읽거나 파일만 복사해 가면 내용을 볼 수 없다.
// (내 계정으로 실행된 악성 프로그램까지 막아 주지는 못한다.)
export async function readSecret(path, cipher, fallback) {
  try {
    const { result } = await cipher.decryptStringAsync(readFileSync(path));
    return JSON.parse(result);
  } catch {
    return fallback;
  }
}

// 암호화할 수 없으면 평문으로 남기지 않고 저장을 건너뛴다. 다음에 켤 때 네이버에서 다시 받으면 된다.
export async function writeSecret(path, cipher, value) {
  if (!(await cipher.isAsyncEncryptionAvailable())) return;
  writeFile(path, await cipher.encryptStringAsync(JSON.stringify(value)));
}

// 예전 버전이 평문으로 저장한 파일이 있으면 암호화한 파일로 옮기고 지운다.
export async function moveToSecret(plainPath, path, cipher) {
  const value = readJson(plainPath, null);
  if (value) await writeSecret(path, cipher, value);
  rmSync(plainPath, { force: true });
}

// 다른 이름으로 다 쓴 뒤 이름을 바꾼다. 쓰는 도중 PC가 꺼져도 반쯤 적힌 파일이 남지 않는다.
function writeFile(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, content);
  renameSync(`${path}.tmp`, path);
}
