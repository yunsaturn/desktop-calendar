// 화면 요소를 다루는 작은 도구 모음

export const $ = (selector) => document.querySelector(selector);

// 요소를 만든다. 글자는 항상 textContent로 넣어서, 일정 제목에 HTML이 있어도 글자로만 보인다.
export function element(tag, { className = '', text = '', ...properties } = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, properties);
  if (className) node.className = className;
  if (text) node.textContent = text;
  node.append(...children);
  return node;
}

// 대화상자 안에서 시간이 걸리는 일을 한다. 하는 동안 버튼을 막고, 실패하면 입력은 그대로 둔 채 이유를 보여준다.
export async function runInDialog(dialog, busyButton, busyText, action) {
  const error = dialog.querySelector('.error');
  const buttons = [...dialog.querySelectorAll('button')].filter((button) => !button.disabled);
  const label = busyButton.textContent;
  error.textContent = '';
  buttons.forEach((button) => (button.disabled = true));
  busyButton.textContent = busyText;
  try {
    await action();
    dialog.close();
  } catch (failure) {
    error.textContent = failure.message;
    error.scrollIntoView({ block: 'nearest' });
  } finally {
    buttons.forEach((button) => (button.disabled = false));
    busyButton.textContent = label;
  }
}
