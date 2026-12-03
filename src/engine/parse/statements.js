import { NAMES } from '../constants.js';

export function prep(raw) {
  let t = raw.replace(/(#|\/\/).*$/, '').trim(), m, vary = [];
  if (!t) return { k: 'none' };
  if ((m = t.match(/^tolerance\s+(\S+)$/i))) return { k: 'tol', v: m[1] };
  t = t.replace(/[≤⩽]/g, '<=').replace(/[≥⩾]/g, '>=').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/[$€£]/g, '')
    .replace(/\b(?:is |are )?(?:greater than or equal to|at least|no less than|not less than)\b/gi, '>=')
    .replace(/\b(?:is |are )?(?:less than or equal to|at most|no more than|not more than|up to)\b/gi, '<=')
    .replace(/\b(?:is |are )?(?:greater than|more than|above)\b/gi, '>')
    .replace(/\b(?:is |are )?(?:less than|below|under)\b/gi, '<')
    .replace(/\bplus\b/gi, '+').replace(/\bminus\b/gi, '-').replace(/\b(?:times|multiplied by)\b/gi, '*').replace(/\bdivided by\b/gi, '/')
    .replace(/\s*\bsquared\b/gi, '^2').replace(/\s*\bcubed\b/gi, '^3').replace(/\s*percent\b/gi, '%').replace(/%\s*of\b/gi, '% *');
  if ((m = t.match(/^(.*?\S)\s+(?:by changing|by varying|by adjusting|by|changing|varying|adjusting)\s+([a-z_][\w\s,]*)$/i))) { t = m[1]; vary = NAMES(m[2]); }
  if ((m = t.match(/^(?:vary|change|adjust|find|solve for|solve|what is|what are|unknowns?)\s+([a-z_][\w\s,]*?)\s*\??$/i))) return { k: 'vary', vary: NAMES(m[1]) };
  if ((m = t.match(/^(?:integers?|whole)\s+([a-z_][\w\s,]*)$/i) || t.match(/^([a-z_][\w\s,]*?)\s+(?:is|are)\s+(?:an?\s+)?(?:integers?|whole(?:\s+numbers?)?)$/i))) return { k: 'int', names: NAMES(m[1]), vary };
  t = t.replace(/^(.+?)\s+(?:is\s+|are\s+)?between\s+(.+?)\s+and\s+(.+)$/i, '$2 <= $1 <= $3').replace(/\b(?:is equal to|equal to|equals|is|are)\b/gi, '=');
  if ((m = t.match(/^(maximi[sz]e|minimi[sz]e|max|min)\s+(?!\()(.+)$/i))) return { k: 'obj', dir: /^ma/i.test(m[1]) ? -1 : 1, t: m[2], vary };
  if ((m = t.match(/^(?:make\s+)?(.+?)\s+as\s+(large|big|high|great|small|low|little)\s+as\s+possible$/i))) return { k: 'obj', dir: /^(l[ao]|b|h|g)/i.test(m[2]) && !/^(low|little)/i.test(m[2]) ? -1 : 1, t: m[1], vary };
  if ((m = t.match(/^([a-z_]\w*)\s*(?:=\s*)?\?\s*(.*)$/i) || t.match(/^([a-z_]\w*)\s*=\s*(.+?)\s*\?$/i))) return { k: 'ask', name: m[1].toLowerCase(), g: m[2], vary };
  return { k: 'rel', t, vary };
}

