const ui = ['a11y.js', 'ask.js', 'bench.css', 'dom.js', 'dom-copy.js', 'editor.js', 'export.js', 'format.js', 'history.js', 'icon.js', 'keywords.js', 'menus.js', 'phase7.js', 'plot.js', 'rows.js', 'selftest.js', 'share.js', 'sheets.js', 'solver-client.js', 'spec-dialog.js', 'styles.css', 'verdict.js'].map(f => 'src/ui/' + f);
const rest = ['src/main.js', 'src/worker.js', 'src/engine/index.js', 'src/engine/protocol.js', 'src/engine/view.js', 'src/data/examples.js', 'src/data/spec.js', 'src/data/keywords.js', 'sw.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/maskable.svg', 'tests/corpus/lp.json', 'tests/corpus/milp.json', '_ref/served/styles.css', '_ref/corpus/lp.json'];
const lines = [];
for (const path of [...ui, ...rest]) {
  const r = await fetch(new URL('../' + path, import.meta.url), { cache: 'no-store' });
  const body = await r.text();
  lines.push(r.status + ' ' + path + (r.ok ? '' : ' ' + body.slice(0, 120)));
}
console.log('served ' + lines.filter(l => l.startsWith('200')).length + ' of ' + lines.length);
lines.filter(l => !l.startsWith('200')).forEach(l => console.log(l));
document.getElementById('state').textContent = 'Done';
