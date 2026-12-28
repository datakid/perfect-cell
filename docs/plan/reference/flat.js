const FLAT = /^[\w\s.+\-*<>=]+$/;
const WORDS = /\b(?:tolerance|budget|by|changing|varying|adjusting|vary|change|adjust|find|solve|what|unknowns?|integers?|whole|between|is|are|equals?|equal|maximi[sz]e|minimi[sz]e|max|min|make|possible|greater|at|no|not|less|up|more|above|below|under|plus|minus|times|multiplied|divided|squared|cubed|percent|if|to)\b/i;
const DATED = /\d{4}-\d\d-\d\d|\.\./;
const PIECE = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([A-Za-z_]\w*)|(<=|>=|=<|=>|==|[^\s]))/iy;

export function flatStatement(line) {
  if (!FLAT.test(line) || !/\S/.test(line) || WORDS.test(line) || DATED.test(line)) return null;
  const tokens = [];
  const end = line.trimEnd().length;
  PIECE.lastIndex = 0;
  while (PIECE.lastIndex < end) {
    const m = PIECE.exec(line);
    const to = PIECE.lastIndex;
    const s = m[1] || m[2] || m[3];
    tokens.push({ t: m[1] ? 'num' : m[2] ? 'name' : 'op', v: m[1] ? +s : s, text: s, raw: s, from: to - s.length, to });
  }
  return { k: 'rel', tokens, vary: [], varySpans: [], comment: null, currency: [] };
}
