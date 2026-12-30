// 네이버 아이디와 "애플리케이션 비밀번호"를 입력받아 Windows 자격 증명 관리자에 저장한다.
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { saveCredentials } from '../src/core/credentials.js';

let hideTyping = false;

// readline은 입력한 글자를 output으로 다시 보여준다.
// 비밀번호를 받는 동안에는 그 출력을 버려서 화면에 남지 않게 한다.
const output = new Writable({
  write(chunk, encoding, done) {
    if (!hideTyping) process.stdout.write(chunk, encoding);
    done();
  },
});

const rl = createInterface({ input: process.stdin, output, terminal: true });

const typedId = await rl.question('네이버 아이디: ');
const id = typedId.trim().replace(/@naver\.com$/i, '');

process.stdout.write('애플리케이션 비밀번호 (입력해도 화면에 안 보여요): ');
hideTyping = true;
const password = (await rl.question('')).trim();
hideTyping = false;
rl.close();
process.stdout.write('\n');

if (!id || !password) {
  console.error('아이디와 비밀번호를 모두 입력해 주세요. 저장하지 않았습니다.');
  process.exit(1);
}

saveCredentials('naver', { id, password });
console.log(`저장했습니다: ${id} (비밀번호 ${password.length}글자)`);
console.log('맞는 비밀번호인지는 다음 명령에서 확인합니다: npm run naver:list');
