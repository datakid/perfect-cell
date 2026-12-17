import random,json
random.seed(20261216)
def num(dec):
    v=random.randint(-9,9)
    return round(v+random.choice([0,0,0.5,0.25]) if dec else v,2)
def term(c,n):
    if c==0: return None
    return f"{abs(c):g} {n}" if abs(c)!=1 else n
def expr(cs,names):
    parts=[]
    for c,n in zip(cs,names):
        t=term(c,n)
        if t is None: continue
        parts.append(('- ' if c<0 else '+ ')+t)
    if not parts: return None
    s=' '.join(parts)
    return s[2:] if s.startswith('+ ') else '-'+s[2:] if s.startswith('- ') else s
sheets=[]
for i in range(400):
    n=random.choice([2,2,3,3,4]); names=['x','y','z','w'][:n]
    dec=random.random()<0.5
    rows=[];
    for _ in range(random.randint(2,5)):
        cs=[random.randint(-6,9) for _ in names]
        e=expr(cs,names)
        if e is None: continue
        op=random.choice(['<=','<=','>=','<','>','<=' ]) if random.random()<0.45 else random.choice(['<=','>='])
        rhs=num(dec)+random.choice([0,0,1,5,10])
        rows.append((cs,op,rhs,e))
    bounds={}
    for nme in names:
        if random.random()<0.6:
            lo=random.choice([0,0,-5,-3]); hi=lo+random.choice([5,8,12,20]); bounds[nme]=(lo,hi)
    ints=[nme for nme in names if random.random()<0.35]
    goal=random.choice(['maximize','minimize',None,'maximize','minimize'])
    ocs=[random.randint(-5,7) for _ in names]
    oe=expr(ocs,names)
    lines=[]
    if goal and oe: lines.append(f"{goal} {oe}")
    for cs,op,rhs,e in rows: lines.append(f"{e} {op} {rhs:g}")
    for nme,(lo,hi) in bounds.items(): lines.append(f"{nme} between {lo} and {hi}")
    if ints: lines.append((', '.join(ints)+(' are whole' if len(ints)>1 else ' is whole')))
    sheets.append({'id':i,'sheet':'\n'.join(lines),'names':names,'rows':[(cs,op,rhs) for cs,op,rhs,e in rows],'bounds':bounds,'ints':ints,'goal':goal if oe else None,'ocs':ocs})
json.dump(sheets,open('/tmp/fz/sheets.json','w'))
print(len(sheets))
