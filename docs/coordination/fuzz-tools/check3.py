import json,sys,collections
import numpy as np
from scipy.optimize import minimize
sheets=json.load(open('/tmp/fz/sheets3.json')); out={o['id']:o for o in json.load(open(sys.argv[1]))}
def f1(c): return lambda x: sum(a*x**k for k,a in enumerate(c))
cat=collections.defaultdict(list); labels=collections.Counter(); times=[]
for s in sheets:
    o=out[s['id']]
    if 'threw' in o: cat['THREW'].append((s,o,None)); continue
    sign=1 if s['goal']=='minimize' else -1
    if s['dim']==1:
        g=f1(s['c']); xs=np.linspace(s['lo'],s['hi'],200001); v=np.array([sign*g(x) for x in xs]); best=v.min()
        i=int(v.argmin()); r=minimize(lambda t:sign*g(t[0]),[xs[i]],bounds=[(s['lo'],s['hi'])]); best=min(best,r.fun)
        truth=sign*best
    else:
        ga=f1(s['ca']); gb=f1(s['cb']); mix=s['mix']
        def h(x,y):
            m=0.5*x*y if mix=='x * y * 0.5' else (-x*y if mix=='- x * y' else 0)
            return ga(x)+gb(y)+m
        X,Y=np.meshgrid(np.linspace(-2,2,801),np.linspace(-2,2,801)); V=h(X,Y)
        idx=np.argsort(V.ravel())[:12]; best=V.ravel()[idx[0]]
        for k in idx:
            r=minimize(lambda t:h(t[0],t[1]),[X.ravel()[k],Y.ravel()[k]],bounds=[(-2,2),(-2,2)]); best=min(best,r.fun)
        truth=best
    tr=o['trust'] or ''; labels[(o['status'],tr)]+=1; times.append(o['ms'])
    if o['status']!='optimal' or o.get('f') is None: cat['NOT-OPTIMAL '+o['status']].append((s,o,truth)); continue
    err=o['f']-truth
    tol=1e-4*(1+abs(truth))
    strong=('proven' in tr and 'unproven' not in tr) or tr in ('exact','enclosed')
    if err>tol: cat['MISSED-BETTER'+(' (PROVEN LABEL)' if strong else ' (unproven)')].append((s,o,truth))
    elif err<-1e-6*(1+abs(truth)): cat['BETTER-THAN-GRID?'+(' (proven)' if strong else '')].append((s,o,truth))
print('sheets',len(sheets),sorted(labels.items(),key=lambda k:-k[1]))
ms=np.array(times); print('solve ms: median %.0f  p90 %.0f  max %.0f'%(np.median(ms),np.percentile(ms,90),ms.max()))
for k,v in sorted(cat.items()):
    print(f"\n## {k}: {len(v)}")
    for s,o,t in v[:3]: print('  ',json.dumps(s['sheet'])[:150],'\n     engine',o.get('status'),o.get('trust'),'f=',o.get('f'),'ms=%.0f'%o['ms'],'| grid best',t)
if not cat: print('NO DISAGREEMENTS')
