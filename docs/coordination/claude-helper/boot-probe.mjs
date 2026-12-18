import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = path.resolve(process.argv[2]);
const rate = Number(process.argv[3] ?? 1);
const pw = createRequire('/opt/npm-tools/x.js')('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
const srv = http.createServer((q, s) => { const f = path.join(root, q.url.split('?')[0] === '/' ? '/index.html' : decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { s.statusCode = 404; s.end(); } else { s.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); s.end(d); } }); }).listen(0);
await new Promise(r => srv.on('listening', r));
const port = srv.address().port;
const browser = await pw.chromium.launch();
const runs = [];
for (let i = 0; i < 3; i++) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const t0 = Date.now();
  await page.goto('http://127.0.0.1:' + port + '/index.html');
  const seen = [];
  for (let k = 0; k < 40; k++) {
    const txt = await page.evaluate(() => { const n = document.getElementById('notice'); return n && !n.hidden ? n.textContent : ''; });
    seen.push([Date.now() - t0, txt]);
    await page.waitForTimeout(50);
  }
  const first = seen.find(s => s[1].startsWith('Still solving'));
  const clear = first ? seen.find(s => s[0] > first[0] && !s[1].startsWith('Still solving')) : null;
  runs.push(first ? 'banner at ' + first[0] + ' ms, gone at ' + (clear ? clear[0] : 'never(2s)') : 'no banner');
  await ctx.close();
}
console.log('rate', rate, runs.join(' | '));
await browser.close(); srv.close();
