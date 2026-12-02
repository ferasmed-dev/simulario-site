// Safe arithmetic expressions for generated simulations: no eval, no property access, only numbers,
// variables, + - * / ^ %, comparisons, && || !, ternary ?:, and a fixed list of math functions.

const FN = {
  min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log: Math.log10, log10: Math.log10,
  round: (x, d = 0) => { const k = 10 ** d; return Math.round(x * k) / k; }, floor: Math.floor, ceil: Math.ceil,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)), pow: Math.pow, sign: Math.sign,
  sigmoid: (x, mid = 0, k = 1) => 1 / (1 + Math.exp(-k * (x - mid))),
  hill: (x, k, n = 1) => (x ** n) / (k ** n + x ** n),
};
const CONST = { pi: Math.PI, e: Math.E, true: 1, false: 0 };

function tokenize(src) {
  const out = []; let i = 0;
  const s = String(src);
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)/i.exec(s.slice(i));
    if (num) { out.push({ t: 'num', v: parseFloat(num[1]) }); i += num[1].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
    const op = /^(<=|>=|==|!=|&&|\|\||[-+*/^%(),<>!?:])/.exec(s.slice(i));
    if (op) { out.push({ t: 'op', v: op[1] }); i += op[1].length; continue; }
    throw new Error(`Carácter no válido «${c}» en la expresión`);
  }
  out.push({ t: 'end' });
  return out;
}

const BIN = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 8 };

export function parse(src) {
  const tk = tokenize(src); let p = 0;
  const peek = () => tk[p], next = () => tk[p++];
  const expect = (v) => { const t = next(); if (t.v !== v) throw new Error(`Se esperaba «${v}»`); };
  function primary() {
    const t = next();
    if (t.t === 'num') return { k: 'n', v: t.v };
    if (t.t === 'id') {
      if (peek().v === '(') {
        next();
        if (!FN[t.v]) throw new Error(`Función desconocida: ${t.v}`);
        const args = [];
        if (peek().v !== ')') { do { args.push(expr(0)); } while (peek().v === ',' && next()); }
        expect(')');
        return { k: 'f', f: t.v, args };
      }
      return { k: 'v', v: t.v };
    }
    if (t.v === '(') { const e = expr(0); expect(')'); return e; }
    if (t.v === '-' || t.v === '+' || t.v === '!') return { k: 'u', op: t.v, a: expr(7) };
    throw new Error('Expresión incompleta');
  }
  function expr(minPrec) {
    let left = primary();
    for (;;) {
      const t = peek();
      if (t.v === '?' && minPrec <= 0) { next(); const a = expr(0); expect(':'); const b = expr(0); left = { k: 't', c: left, a, b }; continue; }
      const prec = BIN[t.v];
      if (t.t !== 'op' || !prec || prec < minPrec) break;
      next();
      const right = expr(t.v === '^' ? prec : prec + 1);
      left = { k: 'b', op: t.v, a: left, b: right };
    }
    return left;
  }
  const ast = expr(0);
  if (peek().t !== 'end') throw new Error('Sobra texto al final de la expresión');
  return ast;
}

export function evaluate(ast, vars) {
  switch (ast.k) {
    case 'n': return ast.v;
    case 'v': {
      if (Object.prototype.hasOwnProperty.call(vars, ast.v)) return Number(vars[ast.v]);
      if (ast.v in CONST) return CONST[ast.v];
      throw new Error(`Variable desconocida: ${ast.v}`);
    }
    case 'f': return FN[ast.f](...ast.args.map((a) => evaluate(a, vars)));
    case 'u': { const x = evaluate(ast.a, vars); return ast.op === '-' ? -x : ast.op === '!' ? (x ? 0 : 1) : x; }
    case 't': return evaluate(ast.c, vars) ? evaluate(ast.a, vars) : evaluate(ast.b, vars);
    case 'b': {
      if (ast.op === '&&') return evaluate(ast.a, vars) && evaluate(ast.b, vars) ? 1 : 0;
      if (ast.op === '||') return evaluate(ast.a, vars) || evaluate(ast.b, vars) ? 1 : 0;
      const a = evaluate(ast.a, vars), b = evaluate(ast.b, vars);
      switch (ast.op) {
        case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return a % b;
        case '^': return a ** b;
        case '<': return +(a < b); case '>': return +(a > b); case '<=': return +(a <= b); case '>=': return +(a >= b);
        case '==': return +(Math.abs(a - b) < 1e-9); case '!=': return +(Math.abs(a - b) >= 1e-9);
      }
    }
  }
  throw new Error('Expresión no válida');
}

/** Variables an expression reads. */
export function variables(ast, out = new Set()) {
  if (ast.k === 'v' && !(ast.v in CONST)) out.add(ast.v);
  for (const k of ['a', 'b', 'c']) if (ast[k]) variables(ast[k], out);
  for (const a of ast.args || []) variables(a, out);
  return out;
}

export const compile = (src) => { const ast = parse(src); return (vars) => evaluate(ast, vars); };
