// 위치·크기 조절 모드. 평소에는 잠가 두어 달력이 실수로 움직이지 않게 한다.
import { $, element } from './dom.js';

const overlay = $('#layout');
const EDGES = ['top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-right', 'bottom-left'];

for (const edges of EDGES) {
  const handle = element('div', { className: 'handle' });
  handle.dataset.edges = edges;
  overlay.append(handle);
}

export function openLayoutMode() {
  overlay.hidden = false;
}

$('#layout-done').addEventListener('click', () => (overlay.hidden = true));
$('#layout-reset').addEventListener('click', () => window.calendar.layoutReset());

overlay.addEventListener('pointerdown', (down) => {
  if (down.target.closest('.layout-panel')) return;
  const edges = down.target.dataset.edges ?? 'move';
  overlay.setPointerCapture(down.pointerId);

  // 창이 움직이면 clientX는 흔들리므로, 화면 전체 기준인 screenX를 쓴다.
  let latest = down;
  let frame = 0;
  const drag = () => {
    frame = 0;
    window.calendar.layoutDrag(edges, latest.screenX - down.screenX, latest.screenY - down.screenY);
  };
  const onMove = (move) => {
    latest = move;
    frame ||= requestAnimationFrame(drag);
  };
  const onEnd = () => {
    overlay.removeEventListener('pointermove', onMove);
    overlay.removeEventListener('lostpointercapture', onEnd);
    cancelAnimationFrame(frame);
    drag();
    window.calendar.layoutEnd();
  };

  window.calendar.layoutBegin();
  overlay.addEventListener('pointermove', onMove);
  overlay.addEventListener('lostpointercapture', onEnd);
});
