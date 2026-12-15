// assets/discrete_math.js
// Pure ESM discrete mathematics algorithm core (zero DOM dependencies; importable by Node & browser)

/* ==================== 1. Propositional Logic & Normal Forms ==================== */

function tokenizeProp(expr) {
  const s = String(expr || '').trim();
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '(' || ch === '（') { tokens.push({ t: 'LP' }); i++; continue; }
    if (ch === ')' || ch === '）') { tokens.push({ t: 'RP' }); i++; continue; }
    if (s.startsWith('<->', i) || s.startsWith('<=>', i)) { tokens.push({ t: 'IFF' }); i += 3; continue; }
    if (ch === '↔' || ch === '⇔') { tokens.push({ t: 'IFF' }); i++; continue; }
    if (s.startsWith('->', i) || s.startsWith('=>', i)) { tokens.push({ t: 'IMP' }); i += 2; continue; }
    if (ch === '→' || ch === '⇒') { tokens.push({ t: 'IMP' }); i++; continue; }
    if (s.startsWith('&&', i) || s.startsWith('/\\', i)) { tokens.push({ t: 'AND' }); i += 2; continue; }
    if (ch === '&' || ch === '∧' || ch === '*' || ch === '·') { tokens.push({ t: 'AND' }); i++; continue; }
    if (s.startsWith('||', i) || s.startsWith('\\/', i)) { tokens.push({ t: 'OR' }); i += 2; continue; }
    if (ch === '|' || ch === '∨' || ch === '+') { tokens.push({ t: 'OR' }); i++; continue; }
    if (ch === '⊕' || ch === '^') { tokens.push({ t: 'XOR' }); i++; continue; }
    if (ch === '!' || ch === '~' || ch === '¬') { tokens.push({ t: 'NOT' }); i++; continue; }
    if (ch === '0' || ch === '1') { tokens.push({ t: 'CONST', v: ch === '1' ? 1 : 0 }); i++; continue; }
    if (/[A-Za-z]/.test(ch)) {
      let j = i + 1;
      while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
      const name = s.slice(i, j);
      if (name === 'TRUE' || name === 'true') tokens.push({ t: 'CONST', v: 1 });
      else if (name === 'FALSE' || name === 'false') tokens.push({ t: 'CONST', v: 0 });
      else tokens.push({ t: 'VAR', v: name });
      i = j;
      continue;
    }
    throw new Error(`无法识别的符号: "${ch}" (位置 ${i + 1})`);
  }
  return tokens;
}

export function parsePropFormula(expr) {
  const tokens = tokenizeProp(expr);
  if (!tokens.length) throw new Error('请输入非空命题公式');
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseIff() {
    let left = parseImp();
    while (peek()?.t === 'IFF') {
      consume();
      left = { op: 'IFF', left, right: parseImp() };
    }
    return left;
  }
  function parseImp() {
    let left = parseXor();
    if (peek()?.t === 'IMP') {
      consume();
      return { op: 'IMP', left, right: parseImp() }; // right-associative
    }
    return left;
  }
  function parseXor() {
    let left = parseOr();
    while (peek()?.t === 'XOR') {
      consume();
      left = { op: 'XOR', left, right: parseOr() };
    }
    return left;
  }
  function parseOr() {
    let left = parseAnd();
    while (peek()?.t === 'OR') {
      consume();
      left = { op: 'OR', left, right: parseAnd() };
    }
    return left;
  }
  function parseAnd() {
    let left = parseNot();
    while (peek()?.t === 'AND') {
      consume();
      left = { op: 'AND', left, right: parseNot() };
    }
    return left;
  }
  function parseNot() {
    if (peek()?.t === 'NOT') {
      consume();
      return { op: 'NOT', arg: parseNot() };
    }
    return parseAtom();
  }
  function parseAtom() {
    const tok = peek();
    if (!tok) throw new Error('公式不完整，缺少操作数');
    if (tok.t === 'LP') {
      consume();
      const node = parseIff();
      if (peek()?.t !== 'RP') throw new Error('括号未闭合');
      consume();
      return node;
    }
    if (tok.t === 'VAR') { consume(); return { op: 'VAR', name: tok.v }; }
    if (tok.t === 'CONST') { consume(); return { op: 'CONST', value: tok.v }; }
    throw new Error(`意外的记号: ${tok.t}`);
  }

  const ast = parseIff();
  if (pos !== tokens.length) throw new Error('公式末尾存在多余符号');
  return ast;
}

export function collectPropVars(ast, out = new Set()) {
  if (!ast) return out;
  if (ast.op === 'VAR') out.add(ast.name);
  else if (ast.op === 'NOT') collectPropVars(ast.arg, out);
  else if (ast.left || ast.right) {
    collectPropVars(ast.left, out);
    collectPropVars(ast.right, out);
  }
  return out;
}

export function evalPropAst(ast, env) {
  switch (ast.op) {
    case 'CONST': return ast.value ? 1 : 0;
    case 'VAR': return env[ast.name] ? 1 : 0;
    case 'NOT': return evalPropAst(ast.arg, env) ? 0 : 1;
    case 'AND': return (evalPropAst(ast.left, env) && evalPropAst(ast.right, env)) ? 1 : 0;
    case 'OR': return (evalPropAst(ast.left, env) || evalPropAst(ast.right, env)) ? 1 : 0;
    case 'XOR': return (evalPropAst(ast.left, env) ^ evalPropAst(ast.right, env)) ? 1 : 0;
    case 'IMP': return (!evalPropAst(ast.left, env) || evalPropAst(ast.right, env)) ? 1 : 0;
    case 'IFF': return (evalPropAst(ast.left, env) === evalPropAst(ast.right, env)) ? 1 : 0;
    default: throw new Error(`未知节点: ${ast.op}`);
  }
}

export function buildTruthTable(expr, customVars = null) {
  const ast = parsePropFormula(expr);
  const found = Array.from(collectPropVars(ast)).sort();
  const vars = Array.isArray(customVars) && customVars.length ? customVars : found;
  if (vars.length > 6) throw new Error('变元数超过 6 个（最多支持 64 行真值表）');
  const total = 1 << vars.length;
  const rows = [];
  const minterms = [];
  const maxterms = [];

  for (let idx = 0; idx < total; idx++) {
    const env = {};
    const vals = [];
    for (let b = 0; b < vars.length; b++) {
      const bit = (idx >> (vars.length - 1 - b)) & 1;
      env[vars[b]] = bit;
      vals.push(bit);
    }
    const result = evalPropAst(ast, env);
    const mintermTerm = vars.length
      ? '(' + vars.map((v, b) => (vals[b] ? v : `\\neg ${v}`)).join(' \\wedge ') + ')'
      : (result ? '1' : '0');
    const maxtermTerm = vars.length
      ? '(' + vars.map((v, b) => (vals[b] ? `\\neg ${v}` : v)).join(' \\vee ') + ')'
      : (result ? '1' : '0');
    if (result === 1) minterms.push(idx);
    else maxterms.push(idx);
    rows.push({ index: idx, vals, result, mintermTerm, maxtermTerm });
  }

  const classification = minterms.length === total
    ? 'tautology'
    : (minterms.length === 0 ? 'contradiction' : 'satisfiable');
  const classificationZh = classification === 'tautology'
    ? '重言式（永真式）'
    : (classification === 'contradiction' ? '矛盾式（永假式）' : '可满足式（非重言）');

  const pdnfLatex = minterms.length
    ? minterms.map((i) => `m_{${i}}`).join(' \\vee ') + ` = \\Sigma(${minterms.join(', ')})`
    : '0 \\text{（无极小项，矛盾式）}';
  const pcnfLatex = maxterms.length
    ? maxterms.map((i) => `M_{${i}}`).join(' \\wedge ') + ` = \\Pi(${maxterms.join(', ')})`
    : '1 \\text{（无极大项，重言式）}';

  return {
    vars, rows, minterms, maxterms,
    classification, classificationZh,
    pdnfLatex, pcnfLatex,
  };
}

/* ==================== 2. Binary Relations, Closures & Posets ==================== */

export function analyzeRelation(matrix, labels = null) {
  const n = matrix.length;
  const lbl = labels || Array.from({ length: n }, (_, i) => String(i + 1));
  const refBad = [];
  const irrefBad = [];
  const symBad = [];
  const antisymBad = [];
  const transBad = [];

  for (let i = 0; i < n; i++) {
    if (!matrix[i][i]) refBad.push([i, i]);
    if (matrix[i][i]) irrefBad.push([i, i]);
    for (let j = 0; j < n; j++) {
      if (matrix[i][j] && !matrix[j][i]) symBad.push([i, j]);
      if (i !== j && matrix[i][j] && matrix[j][i] && i < j) antisymBad.push([i, j]);
      if (matrix[i][j]) {
        for (let k = 0; k < n; k++) {
          if (matrix[j][k] && !matrix[i][k]) transBad.push([i, j, k]);
        }
      }
    }
  }

  const reflexive = { ok: refBad.length === 0, counterexamples: refBad };
  const irreflexive = { ok: irrefBad.length === 0, counterexamples: irrefBad };
  const symmetric = { ok: symBad.length === 0, counterexamples: symBad };
  const antisymmetric = { ok: antisymBad.length === 0, counterexamples: antisymBad };
  const transitive = { ok: transBad.length === 0, counterexamples: transBad };

  return {
    labels: lbl,
    reflexive, irreflexive, symmetric, antisymmetric, transitive,
    isEquivalence: reflexive.ok && symmetric.ok && transitive.ok,
    isPartialOrder: reflexive.ok && antisymmetric.ok && transitive.ok,
  };
}

export function reflexiveClosure(matrix) {
  return matrix.map((row, i) => row.map((v, j) => (i === j || v ? 1 : 0)));
}

export function symmetricClosure(matrix) {
  const n = matrix.length;
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (matrix[i][j] || matrix[j][i] ? 1 : 0))
  );
}

export function warshallSteps(matrix) {
  const n = matrix.length;
  let cur = matrix.map((row) => row.map((v) => (v ? 1 : 0)));
  const steps = [cur.map((r) => r.slice())];
  const addedByStep = [[]];

  for (let k = 0; k < n; k++) {
    const next = cur.map((r) => r.slice());
    const added = [];
    for (let i = 0; i < n; i++) {
      if (!cur[i][k]) continue;
      for (let j = 0; j < n; j++) {
        if (cur[k][j] && !cur[i][j]) {
          next[i][j] = 1;
          added.push([i, j]);
        }
      }
    }
    cur = next;
    steps.push(cur.map((r) => r.slice()));
    addedByStep.push(added);
  }
  return { steps, closure: cur, addedByStep };
}

export function computeHasse(elements, leqFn) {
  const n = elements.length;
  const leq = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (leqFn(elements[i], elements[j]) ? 1 : 0))
  );
  const coverEdges = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j || !leq[i][j]) continue;
      let hasMid = false;
      for (let k = 0; k < n; k++) {
        if (k !== i && k !== j && leq[i][k] && leq[k][j]) {
          hasMid = true;
          break;
        }
      }
      if (!hasMid) coverEdges.push([i, j]); // i covered by j (i -> j upward)
    }
  }
  // Compute longest-path layer from minimal elements (bottom = 0)
  const layers = new Array(n).fill(0);
  let changed = true;
  let guard = 0;
  while (changed && guard++ < n + 2) {
    changed = false;
    for (const [u, v] of coverEdges) {
      if (layers[v] < layers[u] + 1) {
        layers[v] = layers[u] + 1;
        changed = true;
      }
    }
  }
  const maxLayer = layers.reduce((a, b) => Math.max(a, b), 0);
  return { leq, coverEdges, layers, maxLayer };
}

export function analyzePosetSubset(elements, leq, subsetIndices) {
  const sub = Array.from(new Set(subsetIndices)).sort((a, b) => a - b);
  const n = elements.length;
  const maximal = sub.filter((x) => !sub.some((y) => y !== x && leq[x][y]));
  const minimal = sub.filter((x) => !sub.some((y) => y !== x && leq[y][x]));
  const greatest = sub.filter((x) => sub.every((y) => leq[y][x]));
  const least = sub.filter((x) => sub.every((y) => leq[x][y]));

  const upperBounds = [];
  const lowerBounds = [];
  for (let a = 0; a < n; a++) {
    if (sub.every((x) => leq[x][a])) upperBounds.push(a);
    if (sub.every((x) => leq[a][x])) lowerBounds.push(a);
  }
  const lub = upperBounds.filter((u) => upperBounds.every((v) => leq[u][v]));
  const glb = lowerBounds.filter((l) => lowerBounds.every((v) => leq[v][l]));

  return {
    subset: sub,
    maximal, minimal,
    greatest: greatest.length === 1 ? greatest[0] : null,
    least: least.length === 1 ? least[0] : null,
    upperBounds, lowerBounds,
    lub: lub.length === 1 ? lub[0] : null,
    glb: glb.length === 1 ? glb[0] : null,
  };
}

export function equivalencePartition(matrix, labels) {
  const diag = analyzeRelation(matrix, labels);
  if (!diag.isEquivalence) return { isEquivalence: false, blocks: [], diag };
  const n = matrix.length;
  const seen = new Array(n).fill(false);
  const blocks = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const cls = [];
    for (let j = 0; j < n; j++) {
      if (matrix[i][j]) { seen[j] = true; cls.push(labels[j]); }
    }
    blocks.push(cls);
  }
  return { isEquivalence: true, blocks, diag };
}

export function analyzeMapping(domain, codomain, mappingObj) {
  const domSet = new Set(domain);
  const codSet = new Set(codomain);
  const missing = domain.filter((x) => !(x in mappingObj) || !codSet.has(mappingObj[x]));
  const isFunction = missing.length === 0;
  const preimages = {};
  for (const y of codomain) preimages[y] = [];
  if (isFunction) {
    for (const x of domain) {
      if (domSet.has(x)) preimages[mappingObj[x]].push(x);
    }
  }
  const collisions = Object.entries(preimages).filter(([, xs]) => xs.length > 1);
  const uncovered = Object.entries(preimages).filter(([, xs]) => xs.length === 0).map(([y]) => y);
  const injective = isFunction && collisions.length === 0;
  const surjective = isFunction && uncovered.length === 0;
  return { isFunction, missing, injective, surjective, bijective: injective && surjective, collisions, uncovered };
}

/* ==================== 3. Graph Theory, Matrices & Kruskal MST ==================== */

export function connectedComponents(n, edges, removedSet = new Set()) {
  const removed = removedSet instanceof Set ? removedSet : new Set(removedSet);
  const adj = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    if (removed.has(u) || removed.has(v)) continue;
    adj[u].push(v);
    adj[v].push(u);
  }
  const visited = new Array(n).fill(false);
  const comps = [];
  for (let i = 0; i < n; i++) {
    if (removed.has(i) || visited[i]) continue;
    const comp = [];
    const q = [i];
    visited[i] = true;
    while (q.length) {
      const cur = q.shift();
      comp.push(cur);
      for (const nxt of adj[cur]) {
        if (!visited[nxt]) { visited[nxt] = true; q.push(nxt); }
      }
    }
    comp.sort((a, b) => a - b);
    comps.push(comp);
  }
  return comps;
}

export function checkHamiltonCutset(n, edges, cutset) {
  const S = Array.from(new Set(cutset)).sort((a, b) => a - b);
  const comps = connectedComponents(n, edges, new Set(S));
  return {
    cutset: S,
    cutSize: S.length,
    components: comps,
    componentCount: comps.length,
    violatesNecessary: S.length > 0 && comps.length > S.length,
  };
}

export function checkBipartite(n, edges) {
  const adj = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    adj[u].push(v);
    if (u !== v) adj[v].push(u);
  }
  const color = new Array(n).fill(-1);
  let ok = true;
  let conflictEdge = null;
  for (let s = 0; s < n && ok; s++) {
    if (color[s] !== -1) continue;
    color[s] = 0;
    const q = [s];
    while (q.length && ok) {
      const u = q.shift();
      for (const v of adj[u]) {
        if (color[v] === -1) { color[v] = 1 - color[u]; q.push(v); }
        else if (color[v] === color[u]) { ok = false; conflictEdge = [u, v]; break; }
      }
    }
  }
  const partA = [];
  const partB = [];
  if (ok) {
    for (let i = 0; i < n; i++) (color[i] === 0 ? partA : partB).push(i);
  }
  return { isBipartite: ok, colors: color, partA, partB, conflictEdge };
}

export function checkEuler(n, edges) {
  const deg = new Array(n).fill(0);
  for (const [u, v] of edges) {
    deg[u]++;
    deg[v]++;
  }
  const nonIsolated = [];
  for (let i = 0; i < n; i++) if (deg[i] > 0) nonIsolated.push(i);
  const comps = connectedComponents(n, edges).filter((c) => c.some((v) => deg[v] > 0));
  const connected = comps.length <= 1;
  const oddVertices = [];
  for (let i = 0; i < n; i++) if (deg[i] % 2 === 1) oddVertices.push(i);

  let status = 'none';
  if (connected && oddVertices.length === 0) status = 'eulerian';
  else if (connected && oddVertices.length === 2) status = 'semi-eulerian';

  const minEdgesToEuler = connected ? oddVertices.length / 2 : null;
  let trail = null;
  if (status !== 'none' && edges.length > 0) {
    // Hierholzer/Fleury Euler trail
    const used = new Array(edges.length).fill(false);
    const adj = Array.from({ length: n }, () => []);
    edges.forEach(([u, v], idx) => {
      adj[u].push({ to: v, idx });
      adj[v].push({ to: u, idx });
    });
    const start = oddVertices.length === 2 ? oddVertices[0] : nonIsolated[0];
    const stack = [start];
    const path = [];
    while (stack.length) {
      const u = stack[stack.length - 1];
      let moved = false;
      while (adj[u].length) {
        const e = adj[u].pop();
        if (!used[e.idx]) {
          used[e.idx] = true;
          stack.push(e.to);
          moved = true;
          break;
        }
      }
      if (!moved) path.push(stack.pop());
    }
    trail = path.reverse();
  }
  return { degrees: deg, connected, oddVertices, status, minEdgesToEuler, trail };
}

export function eulerPlanarInfo(n, m, components = 1) {
  const faces = m - n + 1 + components;
  const boundSimple = n >= 3 ? 3 * n - 6 : m;
  const boundTriangleFree = n >= 3 ? 2 * n - 4 : m;
  return {
    n, m, components, faces,
    eulerCheck: n - m + faces === 1 + components,
    satisfiesSimpleBound: n < 3 || m <= boundSimple,
    satisfiesTriangleFreeBound: n < 3 || m <= boundTriangleFree,
    boundSimple, boundTriangleFree,
  };
}

export function matMul(A, B) {
  const n = A.length;
  const C = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      const aik = A[i][k];
      if (!aik) continue;
      for (let j = 0; j < n; j++) C[i][j] += aik * B[k][j];
    }
  }
  return C;
}

export function matPow(A, k) {
  const n = A.length;
  if (k === 0) return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  let res = A.map((r) => r.slice());
  for (let p = 1; p < k; p++) res = matMul(res, A);
  return res;
}

export function reachabilityMatrix(A) {
  const n = A.length;
  const boolM = A.map((row, i) => row.map((v, j) => (i === j || v > 0 ? 1 : 0)));
  const P = warshallSteps(boolM).closure;
  let strong = true;
  let unilateral = true;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (!P[i][j]) strong = false;
      if (!P[i][j] && !P[j][i]) unilateral = false;
    }
  }
  const undirEdges = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) if (A[i][j] > 0) undirEdges.push([i, j]);
  }
  const weak = connectedComponents(n, undirEdges).length <= 1;
  const connectivity = strong ? 'strong' : (unilateral ? 'unilateral' : (weak ? 'weak' : 'disconnected'));
  return { P, strong, unilateral, weak, connectivity };
}

export function countWalks(A, k) {
  const M = matPow(A, k);
  let totalWalks = 0;
  let trace = 0;
  for (let i = 0; i < M.length; i++) {
    trace += M[i][i];
    for (let j = 0; j < M.length; j++) totalWalks += M[i][j];
  }
  return { k, matrix: M, totalWalks, trace };
}

export function kruskalSteps(n, weightedEdges) {
  const sorted = weightedEdges
    .map((e, idx) => ({ u: e[0], v: e[1], w: e[2], origIdx: idx }))
    .sort((a, b) => a.w - b.w || a.u - b.u || a.v - b.v);
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const steps = [];
  const mstEdges = [];
  let totalWeight = 0;

  for (const edge of sorted) {
    const ru = find(edge.u);
    const rv = find(edge.v);
    if (ru !== rv) {
      parent[ru] = rv;
      mstEdges.push([edge.u, edge.v, edge.w]);
      totalWeight += edge.w;
      steps.push({
        edge: [edge.u, edge.v, edge.w],
        accepted: true,
        reason: '不构成回路，选入生成树',
        totalWeight,
        mstCount: mstEdges.length,
      });
    } else {
      steps.push({
        edge: [edge.u, edge.v, edge.w],
        accepted: false,
        reason: '两端点已连通，选入会成圈，舍去',
        totalWeight,
        mstCount: mstEdges.length,
      });
    }
  }
  return { steps, mstEdges, totalWeight, isSpanning: mstEdges.length === Math.max(0, n - 1) };
}

/* ==================== 4. Algebraic Systems, Cyclic Groups & Permutations ==================== */

export function gcd(a, b) {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) { const t = x % y; x = y; y = t; }
  return x;
}

export function lcm(a, b) {
  if (a === 0 || b === 0) return 0;
  return Math.abs(Math.trunc(a) * Math.trunc(b)) / gcd(a, b);
}

export function eulerPhi(n) {
  let res = n;
  let m = n;
  for (let p = 2; p * p <= m; p++) {
    if (m % p === 0) {
      while (m % p === 0) m = Math.trunc(m / p);
      res -= Math.trunc(res / p);
    }
  }
  if (m > 1) res -= Math.trunc(res / m);
  return res;
}

export function analyzeCayleyTable(elements, table) {
  const n = elements.length;
  const idxMap = new Map(elements.map((e, i) => [e, i]));
  let closed = true;
  const op = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      const idx = idxMap.get(table[i]?.[j]);
      if (idx === undefined) closed = false;
      return idx;
    })
  );

  let associative = closed;
  let assocCounter = null;
  if (closed) {
    outer: for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        for (let c = 0; c < n; c++) {
          if (op[op[a][b]][c] !== op[a][op[b][c]]) {
            associative = false;
            assocCounter = [elements[a], elements[b], elements[c]];
            break outer;
          }
        }
      }
    }
  }

  let commutative = closed;
  let commCounter = null;
  if (closed) {
    outer2: for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        if (op[a][b] !== op[b][a]) {
          commutative = false;
          commCounter = [elements[a], elements[b]];
          break outer2;
        }
      }
    }
  }

  const idempotent = closed && elements.every((_, i) => op[i][i] === i);

  let identityIdx = -1;
  let zeroIdx = -1;
  if (closed) {
    for (let e = 0; e < n; e++) {
      if (elements.every((_, x) => op[e][x] === x && op[x][e] === x)) { identityIdx = e; break; }
    }
    for (let z = 0; z < n; z++) {
      if (elements.every((_, x) => op[z][x] === z && op[x][z] === z)) { zeroIdx = z; break; }
    }
  }

  const inverses = {};
  let allInvertible = false;
  if (closed && identityIdx !== -1) {
    allInvertible = true;
    for (let a = 0; a < n; a++) {
      let inv = null;
      for (let b = 0; b < n; b++) {
        if (op[a][b] === identityIdx && op[b][a] === identityIdx) { inv = elements[b]; break; }
      }
      inverses[elements[a]] = inv;
      if (inv === null) allInvertible = false;
    }
  }

  let cancellative = closed;
  if (closed) {
    for (let a = 0; a < n && cancellative; a++) {
      if (a === zeroIdx) continue;
      const rowSet = new Set(op[a]);
      const colSet = new Set(op.map((r) => r[a]));
      if (rowSet.size !== n || colSet.size !== n) cancellative = false;
    }
  }

  let classification = '非封闭运算';
  if (closed) {
    if (associative && identityIdx !== -1 && allInvertible) {
      classification = commutative ? '阿贝尔群（交换群）' : '非交换群';
    } else if (associative && identityIdx !== -1) classification = '独异点（含幺半群）';
    else if (associative) classification = '半群';
    else classification = '广群（封闭二元运算）';
  }

  return {
    closed, associative, assocCounter, commutative, commCounter, idempotent,
    identity: identityIdx === -1 ? null : elements[identityIdx],
    zero: zeroIdx === -1 ? null : elements[zeroIdx],
    inverses, allInvertible, cancellative, classification,
  };
}

export function analyzeCyclicGroup(n) {
  const N = Math.max(1, Math.min(120, Math.trunc(n)));
  const generators = [];
  const elementOrders = [];
  for (let k = 0; k < N; k++) {
    const g = gcd(k, N);
    const ord = Math.trunc(N / g);
    elementOrders.push({ elem: k, order: ord });
    if (g === 1) generators.push(k);
  }
  const divisors = [];
  for (let d = 1; d <= N; d++) if (N % d === 0) divisors.push(d);
  const subgroups = divisors.map((d) => {
    const gen = d === 1 ? 0 : Math.trunc(N / d);
    const elems = [];
    for (let i = 0; i < d; i++) elems.push((i * gen) % N);
    elems.sort((a, b) => a - b);
    return { order: d, generator: gen, label: `⟨${gen}⟩`, elements: elems };
  });
  const lattice = computeHasse(subgroups, (a, b) => b.order % a.order === 0);
  return { n: N, phi: eulerPhi(N), generators, elementOrders, subgroups, lattice };
}

export function parsePermutation(str, n) {
  const N = Math.max(1, Math.trunc(n));
  const s = String(str || '').trim();
  const id = Array.from({ length: N + 1 }, (_, i) => i);
  if (!s || s === 'e' || s === 'I' || s === '()') return id;

  if (!/^(?:\(\s*\d+(?:(?:\s*,\s*|\s+)\d+)*\s*\)\s*)+$/.test(s)) throw Error('请仅输入完整轮换，不支持指数');
  const cycleRe = /\(([^()]+)\)/g;
  const cycles = [];
  let match;
  while ((match = cycleRe.exec(s)) !== null) {
    const nums = match[1].trim().split(/[\s,]+/).filter(Boolean).map((x) => Number(x));
    if (nums.some((v) => !Number.isInteger(v) || v < 1 || v > N)) {
      throw new Error(`轮换元素越界 (需在 1..${N} 内): (${match[1]})`);
    }
    if (new Set(nums).size !== nums.length) throw Error('同一轮换内元素不能重复');
    cycles.push(nums);
  }
  if (!cycles.length) throw new Error('请使用轮换记号，例如 (1 2 4 5) 或 (1 3)(2 4)');

  // Compose cycles left-to-right: (c1)(c2) applies c1 then c2 (4th edition convention)
  let acc = id;
  for (const cyc of cycles) {
    const step = id.slice();
    for (let i = 0; i < cyc.length; i++) {
      step[cyc[i]] = cyc[(i + 1) % cyc.length];
    }
    acc = composePermLeftToRight(acc, step);
  }
  return acc;
}

export function composePermLeftToRight(p, q) {
  // 4th edition textbook convention: (p o q)(x) = q(p(x))
  const n = p.length - 1;
  const out = new Array(n + 1).fill(0);
  for (let x = 1; x <= n; x++) out[x] = q[p[x]];
  return out;
}

export function invertPerm(p) {
  const n = p.length - 1;
  const inv = new Array(n + 1).fill(0);
  for (let x = 1; x <= n; x++) inv[p[x]] = x;
  return inv;
}

export function permPow(p, k) {
  const n = p.length - 1;
  let res = Array.from({ length: n + 1 }, (_, i) => i);
  if (k === 0) return res;
  const base = k < 0 ? invertPerm(p) : p;
  const exp = Math.abs(Math.trunc(k));
  for (let i = 0; i < exp; i++) res = composePermLeftToRight(res, base);
  return res;
}

export function permToCycles(p) {
  const n = p.length - 1;
  const seen = new Array(n + 1).fill(false);
  const cycles = [];
  for (let i = 1; i <= n; i++) {
    if (seen[i]) continue;
    const cyc = [];
    let cur = i;
    while (!seen[cur]) {
      seen[cur] = true;
      cyc.push(cur);
      cur = p[cur];
    }
    if (cyc.length > 1) cycles.push(cyc);
  }
  return cycles;
}

export function permFormat(p) {
  const cycles = permToCycles(p);
  if (!cycles.length) return 'e';
  return cycles.map((c) => `(${c.join(' ')})`).join('');
}

export function permOrder(p) {
  const cycles = permToCycles(p);
  return cycles.reduce((acc, c) => lcm(acc, c.length), 1);
}

export function permParity(p) {
  const cycles = permToCycles(p);
  const transpositionsCount = cycles.reduce((acc, c) => acc + (c.length - 1), 0);
  const even = transpositionsCount % 2 === 0;
  return {
    transpositionsCount,
    parity: even ? 'even' : 'odd',
    parityZh: even ? '偶置换' : '奇置换',
    sign: even ? 1 : -1,
  };
}
