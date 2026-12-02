export function attachLineAnnouncements({ editor, region, resultForLine, delay = 180 }) {
  let pending, last;
  const announce = () => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      if (editor.ownerDocument.activeElement !== editor) return;
      const line = editor.value.slice(0, editor.selectionStart).split('\n').length - 1;
      const result = resultForLine(line);
      if (result == null) return;
      const message = 'Line ' + (line + 1) + ': ' + result;
      if (message !== last) {
        last = message;
        region.textContent = message;
      }
    }, delay);
  };
  const onSelection = () => {
    if (editor.ownerDocument.activeElement === editor) announce();
  };
  const onBlur = () => {
    clearTimeout(pending);
    last = undefined;
    region.textContent = '';
  };
  editor.ownerDocument.addEventListener('selectionchange', onSelection);
  const events = ['focus', 'input', 'keyup', 'click', 'select'];
  for (const name of events) editor.addEventListener(name, announce);
  editor.addEventListener('blur', onBlur);
  return {
    refresh: announce,
    destroy() {
      onBlur();
      for (const name of events) editor.removeEventListener(name, announce);
      editor.removeEventListener('blur', onBlur);
      editor.ownerDocument.removeEventListener('selectionchange', onSelection);
    }
  };
}

export function copyValueButton(document, { label, value, onCopy }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy-value';
  button.textContent = label;
  button.setAttribute('aria-label', 'Copy ' + label);
  button.addEventListener('click', () => onCopy(value));
  return button;
}
