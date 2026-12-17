import random,json
random.seed(4242)
def poly1(c):
    parts=[]
    for k,a in enumerate(c):
        if a==0: continue
        t=f"{a:g}" if k==0 else (f"{a:g} * x" if k==1 else f"{a:g} * x^{k}")
        parts.append(t)
    return ' + '.join(parts).replace('+ -','- ') or '0'
sheets=[]
for i in range(120):
    deg=random.choice([2,3,4,4,6])
    c=[random.choice([-5,-3,-2,-1,0,1,2,3,5,8]) for _ in range(deg+1)]
    if c[deg]==0: c[deg]=random.choice([1,2,-1,-2])
    lo=random.choice([-5,-3,-2,-1,0]); hi=lo+random.choice([2,4,6,8])
    goal=random.choice(['minimize','maximize'])
    sheets.append({'id':i,'dim':1,'c':c,'lo':lo,'hi':hi,'goal':goal,'sheet':f"{goal} {poly1(c)}\nx between {lo} and {hi}"})
for i in range(120,170):
    ca=[random.choice([-3,-2,-1,0,1,2,3,5]) for _ in range(5)]; cb=[random.choice([-3,-2,-1,0,1,2,3,5]) for _ in range(5)]
    ca[4]=random.choice([1,2]); cb[4]=random.choice([1,2])
    ex=lambda cs,v:' + '.join((f"{a:g} * {v}^{k}" if k>1 else (f"{a:g} * {v}" if k==1 else f"{a:g}")) for k,a in enumerate(cs) if a!=0).replace('+ -','- ') or '0'
    mix=random.choice(['','x * y * 0.5','- x * y'])
    goal='minimize'
    sheets.append({'id':i,'dim':2,'ca':ca,'cb':cb,'mix':mix,'goal':goal,'sheet':f"{goal} {ex(ca,'x')} + {ex(cb,'y')} {('+ '+mix) if mix and not mix.startswith('-') else mix}\nx between -2 and 2\ny between -2 and 2".replace('+ -','- ')})
json.dump(sheets,open('/tmp/fz/sheets3.json','w')); print(len(sheets))
