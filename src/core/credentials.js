// 비밀번호·토큰을 Windows 자격 증명 관리자에 넣고 꺼낸다.
// 저장된 항목은 "제어판 > 자격 증명 관리자 > Windows 자격 증명"에서 볼 수 있고, 거기서 지울 수도 있다.
import { Entry } from '@napi-rs/keyring';

const SERVICE = 'desktop-calendar';

// name은 'naver'처럼 어떤 계정인지 구분하는 이름이다.
export function saveCredentials(name, credentials) {
  new Entry(SERVICE, name).setPassword(JSON.stringify(credentials));
}

// 저장된 값이 없으면 null을 돌려준다.
export function loadCredentials(name) {
  const saved = new Entry(SERVICE, name).getPassword();
  return saved ? JSON.parse(saved) : null;
}
