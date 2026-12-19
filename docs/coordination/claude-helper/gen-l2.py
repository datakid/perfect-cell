import random, json, sys
seed = int(sys.argv[1]) if len(sys.argv) > 1 else 1219
nbig = int(sys.argv[2]) if len(sys.argv) > 2 else 40
nint = int(sys.argv[3]) if len(sys.argv) > 3 else 160
random.seed(seed)

def term(c, n):
    return n if abs(c) == 1 else f"{abs(c):g} {n}"

def expr(cs, names):
    parts = []
    for c, n in zip(cs, names):
        if c == 0:
            continue
        parts.append(('- ' if c < 0 else '+ ') + term(c, n))
    if not parts:
        return None
    s = ' '.join(parts)
    return ('-' + s[2:]) if s.startswith('- ') else s[2:]

sheets = []

def add(names, rows, bounds, ints, goal, ocs, tag):
    lines = []
    oe = expr(ocs, names)
    if goal and oe:
        lines.append(f"{goal} {oe}")
    for cs, op, rhs in rows:
        e = expr(cs, names)
        lines.append(f"{e} {op} {rhs:g}")
    for nm, (lo, hi) in bounds.items():
        lines.append(f"{nm} between {lo} and {hi}")
    if ints:
        lines.append(', '.join(ints) + (' are whole' if len(ints) > 1 else ' is whole'))
    sheets.append({'id': len(sheets), 'tag': tag, 'sheet': '\n'.join(lines), 'names': names, 'rows': rows, 'bounds': bounds, 'ints': ints, 'goal': goal if oe else None, 'ocs': ocs})

for _ in range(nbig):
    n = random.choice([8, 12, 20, 30, 40, 45])
    m = random.choice([10, 25, 50, 90, 100])
    names = [f"x{i+1}" for i in range(n)]
    x0 = [random.randint(0, 10) for _ in names]
    dens = random.choice([0.15, 0.3, 0.6])
    rows = []
    for _ in range(m):
        cs = [random.randint(-9, 9) if random.random() < dens else 0 for _ in names]
        if not any(cs):
            cs[random.randrange(n)] = random.choice([-3, 2, 5])
        v = sum(c * x for c, x in zip(cs, x0))
        if random.random() < 0.5:
            rows.append((cs, '<=', v + random.randint(0, 6)))
        else:
            rows.append((cs, '>=', v - random.randint(0, 6)))
    if random.random() < 0.15:
        k = random.randrange(m)
        cs, op, rhs = rows[k]
        rows[k] = (cs, '>=' if op == '<=' else '<=', rhs + (40 if op == '<=' else -40))
    bounds = {nm: (0, 20) for nm in names}
    goal = random.choice(['maximize', 'minimize'])
    ocs = [random.randint(-5, 7) for _ in names]
    add(names, rows, bounds, [], goal, ocs, 'big')

for _ in range(nint):
    n = random.choice([2, 2, 3, 4])
    names = ['x', 'y', 'z', 'w'][:n]
    rows = []
    for _ in range(random.randint(1, 4)):
        cs = [random.randint(1, 6) for _ in names]
        for j in range(n):
            if random.random() < 0.2:
                cs[j] = 0
        if not any(cs):
            cs[0] = 1
        rows.append((cs, random.choice(['<=', '<=', '<']), random.randint(3, 30) + random.choice([0, 0.5, 0.25])))
    for j in names:
        if random.random() < 0.5:
            cs = [1 if nm == j else 0 for nm in names]
            rows.append((cs, '<=', random.randint(1, 9) + random.choice([0, 0.5])))
    ints = [nm for nm in names if random.random() < 0.8] or [names[0]]
    ocs = [random.randint(1, 6) for _ in names]
    add(names, rows, {}, ints, 'maximize', ocs, 'nolower')

json.dump(sheets, open('/tmp/fz/sheets.json', 'w'))
print(len(sheets), 'sheets; big', nbig, 'nolower', nint)
