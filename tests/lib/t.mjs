const registry = [];

const show = v => {
  const seen = new Set();
  try {
    return JSON.stringify(v, (k, x) => {
      if (typeof x === 'bigint') return x + 'n';
      if (typeof x === 'number' && !Number.isFinite(x)) return String(x);
      if (typeof x === 'function') return '[function]';
      if (x instanceof Map) return { Map: [...x] };
      if (x instanceof Set) return { Set: [...x] };
      if (ArrayBuffer.isView(x) && !(x instanceof DataView)) return { [x.constructor.name]: [...x] };
      if (x && typeof x === 'object') { if (seen.has(x)) return '[circular]'; seen.add(x); }
      return x;
    });
  } catch (e) {
    return String(v);
  }
};

const same = (a, b) => {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && same(v, b.get(k)));
  if (a instanceof Set) return a.size === b.size && [...a].every(v => b.has(v));
  if (ArrayBuffer.isView(a)) return a.length === b.length && Array.prototype.every.call(a, (v, i) => Object.is(v, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
};

const fail = (what, msg) => { throw new Error(msg ? msg + ': ' + what : what); };

export function test(name, fn) {
  if (typeof name !== 'string' || typeof fn !== 'function') throw new TypeError('test(name, fn)');
  registry.push({ name, fn });
}

export function count() {
  return registry.length;
}

export function eq(a, b, msg) {
  if (!same(a, b)) fail('expected ' + show(b) + ' but got ' + show(a), msg);
}

export function near(a, b, tol, msg) {
  if (Object.is(a, b)) return;
  const d = Math.abs(a - b);
  if (!(d <= tol * Math.max(1, Math.abs(b)))) fail('expected ' + show(b) + ' within ' + tol + ' but got ' + show(a), msg);
}

export function ok(cond, msg) {
  if (!cond) fail('condition is false', msg);
}

export function throws(fn, pattern, msg) {
  let caught;
  try { fn(); } catch (e) { caught = e; }
  if (caught === undefined) fail('expected a throw', msg);
  const text = caught && caught.message !== undefined ? caught.message : String(caught);
  if (pattern instanceof RegExp ? !pattern.test(text) : typeof pattern === 'string' && !text.includes(pattern)) fail('threw "' + text + '", expected ' + String(pattern), msg);
  return caught;
}

export function bits(a, b, msg) {
  if (a.length !== b.length) fail('lengths differ: ' + a.length + ' and ' + b.length, msg);
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) fail('element ' + i + ' differs: ' + show(a[i]) + ' and ' + show(b[i]), msg);
}

export async function run() {
  let pass = 0, failed = 0;
  const failures = [];
  const batch = registry.splice(0, registry.length);
  for (const { name, fn } of batch) {
    try {
      await fn();
      pass++;
      process.stdout.write(name + ' ... ok\n');
    } catch (e) {
      failed++;
      failures.push({ name, message: e && e.message !== undefined ? e.message : String(e) });
      process.stdout.write(name + ' ... FAIL\n  ' + failures[failures.length - 1].message.split('\n').join('\n  ') + '\n');
    }
  }
  return { pass, fail: failed, failures };
}
