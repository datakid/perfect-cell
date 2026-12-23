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

export function attachResultKeys(res) {
  const doc = res.ownerDocument;
  const list = () => [...res.querySelectorAll('[data-c]')];
  let current = 0;
  let inside = false;
  const rest = () => {
    if (inside) res.tabIndex = -1;
    else if (list().length) res.tabIndex = 0;
    else res.removeAttribute('tabindex');
  };
  const dress = () => {
    const targets = list();
    current = Math.max(0, Math.min(current, targets.length - 1));
    targets.forEach((el, i) => {
      const line = [...res.children].indexOf(el.closest('div')) + 1;
      el.tabIndex = i === current ? 0 : -1;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', 'Copy ' + el.textContent.replace(/^[→≈▲▼]\s*/, '') + ', line ' + line);
    });
    return targets[current];
  };
  const leave = () => {
    inside = false;
    for (const el of list()) for (const name of ['tabindex', 'role', 'aria-label']) el.removeAttribute(name);
    rest();
  };
  res.setAttribute('role', 'group');
  res.setAttribute('aria-label', 'Results. Arrow keys move, Enter copies.');
  res.addEventListener('focus', () => {
    if (!res.matches(':focus-visible') || !list().length) return;
    inside = true;
    rest();
    dress().focus();
  });
  res.addEventListener('focusout', () => {
    doc.defaultView.setTimeout(() => {
      if (inside && !res.contains(doc.activeElement)) leave();
    });
  });
  res.addEventListener('keydown', e => {
    const targets = list();
    const at = targets.indexOf(e.target);
    if (at < 0) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.target.click();
      return;
    }
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: targets.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    current = Math.max(0, Math.min(to, targets.length - 1));
    dress().focus();
  });
  new (doc.defaultView.MutationObserver)(() => {
    rest();
    if (inside && list().length) {
      const next = dress();
      if (doc.activeElement === doc.body) next.focus();
    }
  }).observe(res, { childList: true, subtree: true });
  rest();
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

const STATUS_WORDS = {
  empty: 'Empty sheet',
  calc: 'Arithmetic only',
  false: 'A rule fails',
  ask: 'No free input',
  free: 'Unconstrained',
  solved: 'Solved',
  optimal: 'Optimal',
  infeasible: 'No solution',
  unbounded: 'Unbounded'
};

const TRUST_WORDS = { exact: 'proven exact', enclosed: 'proven enclosed', verified: 'verified', unproven: 'unproven' };

export function verdictSummary(result, { names = [], goal = null, format = String, limit = 3 } = {}) {
  const status = result.status;
  const head = STATUS_WORDS[status] || 'Unknown result';
  const trust = TRUST_WORDS[result.trust] || null;
  const answers = [];
  if (status !== 'ask' && status !== 'empty') {
    for (let i = 0; i < result.x.length; i++) answers.push({ name: names[i] || 'x' + (i + 1), value: result.xq && result.xq[i] != null ? result.xq[i] : format(result.x[i]) });
  }
  const goalValue = status === 'optimal' && result.f != null ? { label: goal || 'goal', value: result.fq != null ? result.fq : format(result.f) } : null;
  const notes = result.notes.map(n => n.text);
  const parts = [head + (trust ? ', ' + trust : '') + '.'];
  if (goalValue) parts.push(goalValue.label + ' ' + goalValue.value + '.');
  if (answers.length) {
    const shown = answers.slice(0, limit).map(a => a.name + ' ' + a.value);
    const more = answers.length - shown.length;
    parts.push(shown.join(', ') + (more > 0 ? ', and ' + more + ' more' : '') + '.');
  }
  if (notes.length) parts.push(notes.length + (notes.length === 1 ? ' note.' : ' notes.'));
  return { status, head, trust, goal: goalValue, answers, notes, text: parts.join(' ') };
}

export function createVerdictAnnouncer({ region, delay = 400 }) {
  let pending, last = null;
  return {
    update(text) {
      clearTimeout(pending);
      pending = setTimeout(() => {
        if (!text || text === last) return;
        last = text;
        region.textContent = text;
      }, delay);
    },
    reset() {
      clearTimeout(pending);
      last = null;
      region.textContent = '';
    },
    destroy() {
      clearTimeout(pending);
    }
  };
}

export function makeActivatable(element, onActivate) {
  if (element.getAttribute('tabindex') == null) element.setAttribute('tabindex', '0');
  if (element.getAttribute('role') == null) element.setAttribute('role', 'button');
  const onKey = event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onActivate(event);
    }
  };
  const onClick = event => onActivate(event);
  element.addEventListener('keydown', onKey);
  element.addEventListener('click', onClick);
  return () => {
    element.removeEventListener('keydown', onKey);
    element.removeEventListener('click', onClick);
  };
}

export function plotDescription(plot, { format = String } = {}) {
  if (!plot || !Array.isArray(plot.points) || !plot.points.length) return '';
  const name = plot.name || 'x';
  const what = plot.label || plot.what || 'the result';
  const good = plot.points.filter(p => p.ok && Number.isFinite(p.y));
  const parts = ['Plot of ' + what + ' against ' + name + ', from ' + format(plot.domain[0]) + ' to ' + format(plot.domain[1]) + '.'];
  if (good.length) {
    let lo = good[0], hi = good[0];
    for (const p of good) {
      if (p.y < lo.y) lo = p;
      if (p.y > hi.y) hi = p;
    }
    parts.push('Lowest ' + format(lo.y) + ' at ' + name + ' ' + format(lo.x) + ', highest ' + format(hi.y) + ' at ' + name + ' ' + format(hi.x) + '.');
  } else parts.push('No point in this range satisfies every rule.');
  if (Number.isFinite(plot.x0) && Number.isFinite(plot.y0)) parts.push('Current ' + name + ' ' + format(plot.x0) + ' gives ' + format(plot.y0) + '.');
  const alts = Array.isArray(plot.alts) ? plot.alts.length : 0;
  if (alts) parts.push(alts + (alts === 1 ? ' other solution is marked.' : ' other solutions are marked.'));
  return parts.join(' ');
}
