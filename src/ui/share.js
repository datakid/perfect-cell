export const LINK_LIMIT = 8192;

export function sheetLink(url, sheet, maxLength = LINK_LIMIT) {
  if (typeof sheet !== 'string') throw new TypeError('A sheet is text');
  const link = new URL(url);
  link.hash = new URLSearchParams({ pc: '1', sheet: JSON.stringify(sheet) }).toString();
  if (link.href.length > maxLength) return null;
  return link.href;
}

export function readSheetLink(hash, maxLength = LINK_LIMIT) {
  if (typeof hash !== 'string' || hash.length > maxLength) return null;
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  if (params.getAll('pc').length !== 1 || params.get('pc') !== '1' || params.getAll('sheet').length !== 1) return null;
  try {
    const data = JSON.parse(params.get('sheet'));
    return typeof data === 'string' ? data : null;
  } catch {
    return null;
  }
}
