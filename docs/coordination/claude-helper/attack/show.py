import json, sys
R = json.load(open(sys.argv[1]))
S = {s['id']: s for s in json.load(open(sys.argv[2]))}
by = {}
for r in R: by.setdefault(r['id'], {})[r['side']] = r
for i, d in by.items():
    print(i, repr(S[i]['sheet'])[:70], '| expect:', S[i].get('expect', ''))
    for side in ('original', 'build'):
        r = d[side]
        a = r.get('afterFix')
        print('  %-8s big=%r notice=%r fixes=%r notes=%r%s' % (side, r['big'][:50], r['notice'][:70], r['fixes'], [n[:60] for n in r['notes']][:3], (' AFTER=' + repr(a['text'][:40]) + ' ' + repr(a['notice'][:50]) + ' ' + repr(a['big'][:30])) if a else ''))
