let embeddedUrl = null;

export function makeWorker() {
  if (typeof PERFECT_CELL_SOURCE === 'string') {
    if (embeddedUrl === null) embeddedUrl = URL.createObjectURL(new Blob([PERFECT_CELL_SOURCE], { type: 'text/javascript' }));
    return new Worker(embeddedUrl);
  }
  return new Worker('src/worker.js', { type: 'module' });
}
