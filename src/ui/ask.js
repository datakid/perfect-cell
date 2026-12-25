import { esc } from './dom.js';

export function ask({ title, text = '', value = null, action, danger = false }) {
  const box = document.createElement('dialog');
  box.className = 'ask';
  box.setAttribute('aria-labelledby', 'askTitle');
  const body = value === null ? '<p>' + esc(text) + '</p>' : '<input type="text" maxlength="60" autocomplete="off" spellcheck="false" aria-labelledby="askTitle">';
  box.innerHTML = '<form method="dialog"><h3 id="askTitle">' + esc(title) + '</h3>' + body + '<div><button type="button" class="btn no">Cancel</button><button class="btn go' + (danger ? ' danger' : '') + '" value="ok">' + esc(action) + '</button></div></form>';
  document.body.append(box);
  const input = box.querySelector('input');
  if (input) input.value = value;
  box.querySelector('.no').addEventListener('click', () => box.close());
  box.addEventListener('click', e => e.target === box && box.close());
  return new Promise(resolve => {
    box.addEventListener('close', () => {
      box.remove();
      resolve(box.returnValue === 'ok' ? (input ? input.value : true) : null);
    });
    box.showModal();
    if (input) input.select();
    else box.querySelector('.no').focus();
  });
}
