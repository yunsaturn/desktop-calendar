// 창을 다른 모든 창 뒤, 바탕화면 바로 위에 붙여 둔다. Electron에는 이 기능이 없어서 Windows 함수를 직접 부른다.
import koffi from 'koffi';

const user32 = koffi.load('user32.dll');
const FindWindowW = user32.func('intptr_t __stdcall FindWindowW(str16 className, str16 title)');
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)');
const RegisterWindowMessageW = user32.func('uint32_t __stdcall RegisterWindowMessageW(str16 name)');

const WM_ACTIVATE = 0x0006;
const WM_WINDOWPOSCHANGING = 0x0046;
const GWLP_HWNDPARENT = -8;
const HWND_BOTTOM = 1;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;

// WM_WINDOWPOSCHANGING이 넘겨주는 WINDOWPOS 구조체에서 각 값이 있는 위치(64비트 기준 바이트)
const OFFSET_INSERT_AFTER = 8;
const OFFSET_FLAGS = 32;

export function pinToDesktop(win) {
  const hwnd = win.getNativeWindowHandle().readBigInt64LE();
  let raised = false; // 트레이 아이콘을 눌러 앞으로 꺼낸 상태
  let active = false; // 사용자가 달력을 쓰고 있는 상태

  // 1) 바탕화면(Progman)을 이 창의 "주인"으로 정한다.
  //    주인 있는 창은 항상 주인보다 위에 있으므로, Win+D로 바탕화면이 맨 앞에 와도 달력이 가려지지 않는다.
  const attachToDesktop = () => SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, FindWindowW('Progman', null));
  const detachFromDesktop = () => SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, 0);

  const sendToBottom = () =>
    SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);

  // 2) 창을 클릭하면 Windows가 맨 앞으로 올리려 한다. 순서가 바뀌기 직전에 오는 이 메시지를 가로채
  //    "맨 뒤로"라고 고쳐 쓰면, 클릭과 입력은 되면서 다른 창을 가리지 않는다.
  win.hookWindowMessage(WM_WINDOWPOSCHANGING, (wParam, lParam) => {
    if (raised) return;
    const windowPos = lParam.readBigUInt64LE();
    const flags = koffi.decode(windowPos, OFFSET_FLAGS, 'uint32_t');
    if (active) {
      // 쓰는 동안에는 주인이 없다(3번). 이때 "맨 뒤로" 보내면 바탕화면보다도 뒤로 들어가 사라지므로, 순서를 그대로 둔다.
      koffi.encode(windowPos, OFFSET_FLAGS, 'uint32_t', flags | SWP_NOZORDER);
      return;
    }
    koffi.encode(windowPos, OFFSET_INSERT_AFTER, 'intptr_t', HWND_BOTTOM);
    koffi.encode(windowPos, OFFSET_FLAGS, 'uint32_t', flags & ~SWP_NOZORDER);
  });

  // 3) 주인이 다른 프로그램(탐색기)의 창이면, Windows가 두 프로그램의 키보드 입력 처리를 하나로 묶는다.
  //    그러면 한글처럼 조합 중인 글자가 입력 칸이 아니라 화면 왼쪽 위에 따로 뜬다.
  //    그래서 달력을 쓰는 동안(활성 상태)에는 주인을 떼고, 다른 곳으로 옮겨 가면 다시 붙인다.
  win.hookWindowMessage(WM_ACTIVATE, (wParam) => {
    active = wParam.readUInt16LE(0) !== 0;
    if (active) detachFromDesktop();
    else attachToDesktop();
  });

  // 4) 탐색기(explorer.exe)가 재시작되면 바탕화면 창도 새로 생기므로 다시 붙인다.
  win.hookWindowMessage(RegisterWindowMessageW('TaskbarCreated'), () => {
    if (!active) attachToDesktop();
    sendToBottom();
  });

  attachToDesktop();
  sendToBottom();

  return {
    // 다른 창에 가려져 있을 때 잠깐 맨 앞으로 꺼낸다. 다른 곳을 클릭하면 다시 바탕화면으로 돌아간다.
    raise() {
      raised = true;
      win.moveTop();
      win.focus();
    },
    lower() {
      if (!raised) return;
      raised = false;
      sendToBottom();
    },
  };
}
