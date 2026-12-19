import re,sys,json,random
f=sys.argv[1]; prefix=sys.argv[2]; n=int(sys.argv[3]); seed=int(sys.argv[4]) if len(sys.argv)>4 else 1
src=open(f).read(); lines=src.split('\n')
ops=[('===','!=='),('!==','==='),('<=','<'),('>=','>'),(' && ',' || '),(' || ',' && '),('return true;','return false;'),('return false;','return true;'),(' < ',' <= '),(' > ',' >= ')]
cands=[]
for i,l in enumerate(lines):
    t=l.strip()
    if not t or t.startswith('import ') or t.startswith('export {') or t.startswith('//'): continue
    for a,b in ops:
        for m in re.finditer(re.escape(a),l):
            if a in ('<=','>=') and (l[m.start()-1:m.start()] in '<>=!' ): continue
            if a==' < ' or a==' > ':
                pass
            new=l[:m.start()]+b+l[m.end():]
            if src.count(l)!=1: continue
            cands.append((l,new))
random.Random(seed).shuffle(cands)
out=[]
seen=set()
for l,new in cands:
    if l in seen: continue
    seen.add(l)
    out.append({'file':f,'find':l,'replace':new})
    if len(out)>=n: break
for k,m in enumerate(out): m['id']=prefix+'%03d'%(k+1); m['phase']=1
json.dump(out,open('gm-'+prefix+'.json','w'))
print(len(cands),'candidates;',len(out),'chosen')
