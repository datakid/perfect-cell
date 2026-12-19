import json, itertools, numpy as np, sys
S = {s['id']: s for s in json.load(open('/tmp/fz/sheets.json'))}
O = {o['id']: o for o in json.load(open('/tmp/fz/out.json'))}
R = int(sys.argv[1]) if len(sys.argv) > 1 else 20
def best(s):
    n = len(s['names']); 
    g = np.arange(-R, R + 1)
    grids = np.meshgrid(*([g] * n), indexing='ij')
    pts = np.stack([a.ravel() for a in grids], axis=1).astype(np.int64)
    ok = np.ones(len(pts), bool)
    for cs, op, rhs in s['rows']:
        v = pts @ np.array(cs, dtype=np.int64)
        ok &= (v <= rhs) if op == '<=' else (v >= rhs) if op == '>=' else (v < rhs) if op == '<' else (v > rhs)
    if not ok.any(): return None, False
    f = pts[ok] @ np.array(s['ocs'], dtype=np.int64)
    k = f.argmax(); p = pts[ok][k]
    edge = bool((np.abs(p) == R).any())
    return int(f[k]), edge
bad = tot = 0
for i, o in O.items():
    s = S[i]
    if s['tag'] != 'nolower' or o.get('status') != 'optimal' or len(s['names']) > 4: continue
    if set(s['ints']) != set(s['names']): continue
    b, edge = best(s)
    tot += 1
    if b is None or edge or abs(b - o['f']) > 1e-6:
        bad += 1
        print('DIFF', json.dumps(s['sheet']), 'engine', o['f'], o['trust'], 'box best', b, 'edge' if edge else '')
print('checked', tot, 'all-whole nolower optimal sheets by exact enumeration in [-%d,%d]; differences %d' % (R, R, bad))
