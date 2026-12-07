export function note(code, text, line) {
  return line === undefined ? { code, text } : { code, text, line };
}
