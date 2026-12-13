import { tokenize, parseExpression } from './expression.mjs';

const raw = t => t?.raw.toLowerCase();
const relations = new Map([['=', '='], ['==', '='], ['<=', '<='], ['=<', '<='], ['>=', '>='], ['=>', '>='], ['<', '<'], ['>', '>']]);
const phrases = [
  ['is greater than or equal to', '>='], ['is less than or equal to', '<='], ['greater than or equal to', '>='], ['less than or equal to', '<='],
  ['is not greater than', '<='], ['is not less than', '>='], ['is no more than', '<='], ['is no less than', '>='],
  ['is greater than', '>'], ['is less than', '<'], ['is more than', '>'], ['is at least', '>='], ['is at most', '<='], ['is under', '<'], ['is above', '>'], ['is below', '<'],
  ['not greater than', '<='], ['not less than', '>='], ['no more than', '<='], ['no less than', '>='], ['at least', '>='], ['at most', '<='], ['up to', '<='],
  ['greater than', '>'], ['less than', '<'], ['more than', '>'], ['above', '>'], ['below', '<'], ['under', '<'],
  ['is equal to', '='], ['equal to', '='], ['equals', '='], ['is', '='], ['are', '='],
  ['multiplied by', '*'], ['divided by', '/'], ['times', '*'], ['plus', '+'], ['minus', '-'], ['percent', '%']
].map(([words, op]) => [words.split(' '), op]);
const ask = /^(?:vary|change|adjust|find|solve(?:\s+for)?|what\s+(?:is|are)|unknowns?)\s+([A-Za-z_][\w\s,]*?)\s*\??\s*$/i;
const whole = /^(?:(?:whole|integers?)\s+([A-Za-z_][\w\s,]*)|([A-Za-z_][\w\s,]*?)\s+(?:is|are)\s+(?:an?\s+)?(?:integers?|whole(?:\s+numbers?)?))\s*$/i;
const varying = /\s+(?:by\s+)?(?:changing|varying|adjusting)\s+([A-Za-z_][\w\s,]*)\s*$/i;
const namesOf = s => s.toLowerCase().split(/[\s,]+/).filter(s => s && s !== 'and');
const mark = (kind, from, to = from) => ({ kind, raw: kind, start: from.start, end: to.end });
function normalize(tokens, reserved) {
  let expect = true;
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], word = raw(t);
    if (!expect && word === 'of' && out.at(-1)?.kind === '%') { out.push(mark('*', t)); expect = true; continue; }
    if (!expect && !reserved.has(word) && (word === 'squared' || word === 'cubed')) {
      out.push(mark('^', t), { ...mark('number', t), raw: word === 'squared' ? '2' : '3' });
      continue;
    }
    if (!expect && t.kind === 'name' && !reserved.has(word)) {
      const match = phrases.find(([words, op]) => words.every((w, j) => raw(tokens[i + j]) === w) && (op === '%' || i + words.length < tokens.length));
      if (match) {
        const [words, op] = match;
        out.push(mark(op, t, tokens[i + words.length - 1]));
        i += words.length - 1;
        expect = op !== '%';
        continue;
      }
    }
    out.push(t);
    expect = !['name', 'number', ')', '%'].includes(t.kind);
  }
  return out;
}
function splitRelations(tokens) {
  const parts = [[]], ops = [];
  let depth = 0;
  for (const token of tokens) {
    if (token.kind === '(') depth++;
    if (token.kind === ')') depth--;
    if (!depth && relations.has(token.kind)) { ops.push(relations.get(token.kind)); parts.push([]); }
    else parts.at(-1).push(token);
  }
  return { parts, ops };
}
function references(node, visit) {
  if (!node) return;
  if (node.kind === 'name') visit(node);
  else if (node.arg) references(node.arg, visit);
  else if (node.args) node.args.forEach(arg => references(arg, visit));
  else if (node.left) { references(node.left, visit); references(node.right, visit); }
}

export function parseSheet(text) {
  const lines = text.split('\n'), diagnostics = [], rows = [], free = new Set(), integers = new Set(), claimed = new Set();
  const guesses = new Map(), candidates = new Map(), rules = [], displays = [];
  let objective = null, tolerance = null, budget = null, offset = 0;
  function add(line, token, message, severity = 'error') {
    const start = Math.max(0,(token?.start ?? line.offset+line.leading)-line.offset);
    const end = Math.max(start,(token?.end ?? line.offset+line.source.length)-line.offset);
    const suggestion = message === 'Expected )' ? 'Close the open parenthesis.' : message.includes('expression') ? 'Provide a number, name or parenthesized expression.' : message.includes('function') ? 'Check the function name or insert * before ( for multiplication.' : message.includes('once') ? 'Check the spelling or declare this name explicitly.' : message.includes('Cyclic') ? 'Declare the dependent names as unknowns.' : message.includes('Tolerance') ? 'Use a single line such as tolerance 1e-8.' : 'Check the marked expression and its operators.';
    diagnostics.push({line:line.line,start,end,message,severity,suggestion});
  }
  for (let line = 0; line < lines.length; line++) {
    const source = lines[line], leading = /^\s*/.exec(source)[0].length;
    let code = source.replace(/(?:#|\/\/).*$/, '').trim(), match;
    const row = { line, source, offset, leading, code, kind: 'expression' };
    offset += source.length + 1;
    rows.push(row);
    if (!code) { row.kind = 'blank'; continue; }
    if (/^budget\s+(?:[+-]?\d|\.\d|[a-z_]\w*$)/i.test(code)) {
      row.kind = 'budget';
      const amount = Number(/^budget\s+(\d+)$/i.exec(code)?.[1]);
      if (budget !== null || !Number.isSafeInteger(amount) || amount < 1) add(row,null,'Use one positive whole work limit, for example budget 50000.');
      else budget = amount;
      continue;
    }
    if ((match = /^([A-Za-z_]\w*)\s+in\s*\{([^{}]*)\}$/i.exec(code))) {
      row.kind = 'domain';
      row.name = match[1].toLowerCase();
      row.values = [...new Set(match[2].split(',').map(v => v.trim()))];
      if (row.values.length > 64 || !row.values.every(v => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v) && Number.isFinite(Number(v)))) {
        add(row,null,'Use 1 to 64 finite numeric choices, for example x in {1,2,5}');
        continue;
      }
      claimed.add(row.name);
      const span = {start:row.offset+leading,end:row.offset+leading+code.length};
      const number = raw => ({...span,kind:'number',raw,value:Number(raw)});
      const name = name => ({...span,kind:'name',name});
      const binary = (op,left,right) => ({...span,kind:'binary',op,left,right});
      const sum = nodes => nodes.reduce((a,b) => binary('+',a,b));
      const selectors = row.values.map((_,i) => name(`$choice:${line}:${i}`));
      for (const node of selectors) {
        integers.add(node.name);
        claimed.add(node.name);
        rules.push({line,left:node,op:'>=',right:number('0')});
      }
      rules.push({line,left:sum(selectors),op:'=',right:number('1')});
      rules.push({line,left:name(row.name),op:'=',right:sum(selectors.map((v,i) => binary('*',v,number(row.values[i]))))});
      continue;
    }
    if ((match = whole.exec(code))) {
      row.kind = 'integer';
      namesOf(match[1] ?? match[2]).forEach(n => { integers.add(n); claimed.add(n); });
      continue;
    }
    if ((match = ask.exec(code))) {
      row.kind = 'free';
      namesOf(match[1]).forEach(n => { free.add(n); claimed.add(n); });
      continue;
    }
    if ((match = varying.exec(code)) && !/^[A-Za-z_][\w]*$/.test(code.slice(0, match.index))) {
      namesOf(match[1]).forEach(n => { free.add(n); claimed.add(n); });
      code = code.slice(0, match.index);
    }
    if ((match = /^([A-Za-z_]\w*)\s*=\s*\?\s*(.*)$/.exec(code)) || (match = /^([A-Za-z_]\w*)\s*\?\s*(.*)$/.exec(code))) {
      row.kind = 'guess'; row.name = match[1].toLowerCase(); row.code = match[2]; row.leading += code.length - match[2].length;
      free.add(row.name); claimed.add(row.name); continue;
    }
    if ((match = /^tolerance\s+(?![=<>])(\S+)$/i.exec(code))) {
      row.kind = 'tolerance';
      const value = Number(match[1]);
      if (tolerance !== null) add(row, null, 'Tolerance was already set');
      else if (!(value >= 1e-12 && value <= 1e-3)) add(row, null, 'Tolerance must be between 1e-12 and 1e-3');
      else tolerance = value;
      continue;
    }
    if ((match = /^(?!m(?:ax|in)\s+\()(maximi[sz]e|minimi[sz]e|max|min)\s+(?![=<>])(.+)$/i.exec(code))) {
      row.kind = 'objective'; row.direction = /^max/i.test(match[1]) ? 'max' : 'min'; row.leading += match[0].length - match[2].length; code = match[2];
    } else if ((match = /^(make\s+)?(.+?)\s+as\s+(large|big|high|great|small|low|little)\s+as\s+possible$/i.exec(code))) {
      row.kind = 'objective'; row.direction = /^(small|low|little)$/i.test(match[3]) ? 'min' : 'max'; row.leading += match[1]?.length ?? 0; code = match[2];
    }
    row.code = code;
    const def = /^([A-Za-z_]\w*)\s*(?:=(?!=|[<>])|==|(?:is|equals)\s+)/i.exec(code);
    if (def && row.kind !== 'objective') claimed.add(def[1].toLowerCase());
  }
  for (const row of rows) {
    if (!['guess', 'expression', 'objective'].includes(row.kind) || !row.code) continue;
    const parse = tokens => parseExpression(tokens, { claimed, eof: row.offset + row.leading + row.code.length });
    try {
      const initial = tokenize(row.code, row.offset + row.leading);
      const tokens = normalize(initial, claimed);
      if (row.kind === 'guess') { guesses.set(row.name, parse(tokens)); continue; }
      const between = initial.findIndex((token, i) => i > 0 && raw(token) === 'between');
      const and = between < 0 ? -1 : initial.findIndex((token, i) => i > between && raw(token) === 'and');
      if (between > 0 && and > between && row.kind === 'expression') {
        const end = ['is', 'are'].includes(raw(initial[between - 1])) ? between - 1 : between;
        const center = parse(normalize(initial.slice(0, end), claimed));
        const lower = parse(normalize(initial.slice(between + 1, and), claimed));
        const upper = parse(normalize(initial.slice(and + 1), claimed));
        rules.push({ line: row.line, left: lower, right: center, op: '<=' }, { line: row.line, left: center, right: upper, op: '<=' });
        continue;
      }
      const { parts, ops } = splitRelations(tokens);
      const exprs = parts.map(parse);
      if (row.kind === 'objective') {
        if (objective) add(row, null, 'This goal supersedes an earlier goal', 'warning');
        objective = { line: row.line, direction: row.direction, expression: exprs[0] };
      } else if (ops.length === 1 && ops[0] === '=' && exprs[0].kind === 'name') {
        const { name } = exprs[0];
        if (!candidates.has(name) && !free.has(name)) { candidates.set(name, { name, line: row.line, expression: exprs[1], left: exprs[0] }); continue; }
        if (free.has(name) && !guesses.has(name)) {
          let n = 0;
          references(exprs[1], () => n++);
          if (!n) { guesses.set(name, exprs[1]); continue; }
        }
      } else if (!ops.length && row.kind !== 'objective') {
        displays.push({ line: row.line, expression: exprs[0] });
      }
      ops.forEach((op, i) => rules.push({ line: row.line, left: exprs[i], right: exprs[i + 1], op }));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      add(row, Number.isInteger(error.start) ? error : null, error.message);
    }
  }
  const state = new Map(), cycles = new Set(), path = [], definitions = [];
  function visit(name) {
    if (!candidates.has(name) || state.get(name) === 2) return;
    if (state.get(name) === 1) { path.slice(path.lastIndexOf(name)).forEach(n => cycles.add(n)); return; }
    state.set(name, 1); path.push(name);
    const def = candidates.get(name);
    references(def.expression, n => visit(n.name));
    path.pop(); state.set(name, 2);
    if (cycles.has(name)) {
      rules.push({ line: def.line, left: def.left, right: def.expression, op: '=' });
      add(rows[def.line], def.left, 'Cyclic definition treated as a rule', 'warning');
    } else definitions.push(def);
  }
  candidates.forEach((_, name) => visit(name));
  const defined = new Set(definitions.map(d => d.name)), seen = new Map();
  const track = (expression, line) => references(expression, n => {
    const entry = seen.get(n.name);
    if (entry) entry.count++;
    else seen.set(n.name, { count: 1, token: n, line });
  });
  definitions.forEach(d => track(d.expression, d.line));
  rules.forEach(r => { track(r.left, r.line); track(r.right, r.line); });
  displays.forEach(d => track(d.expression, d.line));
  if (objective) track(objective.expression, objective.line);
  for (const [name, entry] of seen) if (entry.count === 1 && !claimed.has(name)) add(rows[entry.line], entry.token, `Name ${name} is used once`, 'warning');
  for (const [name, expression] of guesses) {
    let hasNames = false;
    references(expression, () => { hasNames = true; });
    if (hasNames) {
      const row = rows.find(r => r.name === name);
      if (row) add(row, expression, 'Starting guess must be constant');
    }
  }
  return { lines, budget, diagnostics, definitions, rules, displays, objective, guesses, integers: [...integers], unknowns: [...new Set([...free, ...integers, ...seen.keys()])].filter(n => !defined.has(n)), tolerance };
}
