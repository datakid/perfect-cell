import json,sys,collections
import numpy as np
from scipy.optimize import milp, LinearConstraint, Bounds
sheets=json.load(open('/tmp/fz/sheets.json')); out={o['id']:o for o in json.load(open(sys.argv[1]))}
EPS=1e-7
def truth(s):
    names=s['names']; n=len(names)
    A=[];lo=[];hi=[]
    for cs,op,rhs in s['rows']:
        a=np.array(cs,float)
        if op=='<=': A.append(a);lo.append(-np.inf);hi.append(rhs)
        elif op=='>=': A.append(a);lo.append(rhs);hi.append(np.inf)
        elif op=='<': A.append(a);lo.append(-np.inf);hi.append(rhs-EPS)
        else: A.append(a);lo.append(rhs+EPS);hi.append(np.inf)
    lb=[s['bounds'].get(v,(-np.inf,np.inf))[0] for v in names];ub=[s['bounds'].get(v,(-np.inf,np.inf))[1] for v in names]
    integ=[1 if v in s['ints'] else 0 for v in names]
    sign=-1 if s['goal']=='maximize' else 1
    c=np.array(s['ocs'],float)*sign if s['goal'] else np.zeros(n)
    res=milp(c,constraints=LinearConstraint(np.array(A),lo,hi) if A else None,bounds=Bounds(lb,ub),integrality=integ)
    if res.status==4 or (res.status==3 and any(integ)):
        rel=milp(c,constraints=LinearConstraint(np.array(A),lo,hi) if A else None,bounds=Bounds(lb,ub),integrality=[0]*n)
        if rel.status==3: res.status=3
    return res,sign
HIGH=('exact','proven','verified','enclosed')
cat=collections.defaultdict(list); stat=collections.Counter(); n=0
for s in sheets:
    o=out[s['id']]
    if 'threw' in o: cat['THREW'].append((s,o,None)); continue
    res,sign=truth(s); n+=1
    st=o['status']; tr=o['trust'] or ''; stat[(st,tr)]+=1
    feasible=res.status==0
    unb=res.status==3
    high=any(h in tr for h in HIGH)
    if st=='infeasible':
        if feasible: cat['WRONG-INFEASIBLE'+(' (high label)' if high else ' (unproven)')].append((s,o,res))
    elif st=='unbounded':
        if not unb: cat['WRONG-UNBOUNDED'+(' (high label)' if high else '')].append((s,o,res))
    else:
        if res.status==2: cat['FEASIBLE-BUT-TRULY-INFEASIBLE'+(' (high label)' if high else ' (unproven)')].append((s,o,res))
        elif unb and s['goal'] and st=='optimal': cat['OPTIMAL-BUT-TRULY-UNBOUNDED'+(' (high label)' if high else ' (unproven)')].append((s,o,res))
        elif feasible and o.get('x'):
            x=np.array(o['x'],float); names=s['names']; mp={nm:o['names'].index(nm) for nm in names if nm in o['names']}
            if len(mp)==len(names):
                xv=np.array([x[mp[nm]] for nm in names])
                bad=[]
                for cs,op,rhs in s['rows']:
                    v=float(np.dot(cs,xv))
                    if op=='<=' and v>rhs+1e-6*(1+abs(rhs)): bad.append(('row',op,rhs,v))
                    if op=='>=' and v<rhs-1e-6*(1+abs(rhs)): bad.append(('row',op,rhs,v))
                    if op=='<' and v>rhs+1e-6*(1+abs(rhs)): bad.append(('row',op,rhs,v))
                    if op=='>' and v<rhs-1e-6*(1+abs(rhs)): bad.append(('row',op,rhs,v))
                    if o.get('attained') is not False:
                        if op=='<' and v>=rhs-1e-9: bad.append(('strict-broken',op,rhs,v))
                        if op=='>' and v<=rhs+1e-9: bad.append(('strict-broken',op,rhs,v))
                for nm,(lo,hi) in s['bounds'].items():
                    v=xv[names.index(nm)]
                    if v<lo-1e-6 or v>hi+1e-6: bad.append(('bound',nm,lo,hi,v))
                for nm in s['ints']:
                    v=xv[names.index(nm)]
                    if abs(v-round(v))>1e-6: bad.append(('not whole',nm,v))
                if bad: cat['ANSWER-BREAKS-RULES'+(' (high label)' if high else ' (unproven)')].append((s,o,bad[:2]))
                if s['goal'] and st=='optimal' and o.get('f') is not None:
                    tv=sign*res.fun
                    if abs(o['f']-tv)>1e-4*(1+abs(tv)): cat['WRONG-OPTIMUM'+(' (high label)' if high else ' (unproven)')].append((s,o,tv))
print('sheets',n,dict(stat))
for k,v in sorted(cat.items()):
    print(f"\n## {k}: {len(v)}")
    for s,o,extra in v[:3]:
        print('  ',json.dumps(s['sheet']),'\n     engine',o.get('status'),o.get('trust'),'f=',o.get('f'),'x=',o.get('x'),'| truth/extra:',(extra if not hasattr(extra,'fun') else ('status',extra.status,'fun',extra.fun)))
if not cat: print('NO DISAGREEMENTS')
