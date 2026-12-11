import { run } from '/home/claude/work/perfect-cell/tests/lib/t.mjs';
const t0 = Date.now();
await import('/home/claude/work/perfect-cell/tests/props/' + process.argv[2]);
const r = await run();
console.log(JSON.stringify({ pass: r.pass, fail: r.fail, seconds: (Date.now() - t0) / 1000 }));
