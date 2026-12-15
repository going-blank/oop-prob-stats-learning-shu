// assets/visualizers.js
// 6 大离散数学专属交互图解器（严格遵循 VISUALIZERS + mountVisualizer 契约，全量 5 主题 CSS 变量）
import * as DM from './discrete_math.js';
import { escHtml, renderMathIn } from './math_render.js';

export const VISUALIZERS = [
  {
    id: 'v_truth_nf',
    tag: 'CH 02/03 // 命题与范式',
    title: '命题真值表与主范式生成器',
    summary: '交互生成真值表、极小项/极大项高亮、主析取/主合取范式与公式分类（含五人看电视/出差选派真题）。',
  },
  {
    id: 'v_relation_warshall',
    tag: 'CH 04 // 关系与闭包',
    title: '关系性质判定与 Warshall 闭包步进器',
    summary: '点击编辑关系矩阵与有向图双视图，诊断五大性质反例并逐轮步进 Warshall 传递闭包。',
  },
  {
    id: 'v_hasse_poset',
    tag: 'CH 04/05 // 偏序与划分',
    title: '偏序集哈斯图与等价划分分析器',
    summary: '点选哈斯图子集 B 实时计算 8 类特定元素，附等价关系商集划分与单/满/双射映射检验。',
  },
  {
    id: 'v_graph_special',
    tag: 'CH 06 // 特殊图实验',
    title: '特殊图判定实验室（二部/欧拉/哈密顿/平面与对偶）',
    summary: '点选割集检验 p(G-S)>|S|，内置二染色、Hierholzer 欧拉迹、欧拉公式与平面图虚线对偶叠层。',
  },
  {
    id: 'v_matrix_kruskal',
    tag: 'CH 06/07 // 矩阵与树',
    title: '有向图邻接矩阵通路计数与 Kruskal 步进器',
    summary: '步进查看邻接矩阵幂 A^k 与可达矩阵 P，以及 7 城赋权图 Kruskal 避圈法最小生成树。',
  },
  {
    id: 'v_algebra_group',
    tag: 'CH 14 // 群论与代数',
    title: '运算表分类、循环群子群格与置换群计算器',
    summary: '诊断凯莱表代数结构、一键生成 Z_42 生成元与子群格哈斯图，并按第 4 版左到右计算 S_n 置换。',
  },
];

/* ==================== 1. v_truth_nf: 命题真值表与主范式生成器 ==================== */

const TRUTH_PRESETS = [
  {
    id: 'abc_trip',
    label: '20-21 冬 Q18 · A,B,C 出差选派',
    expr: '(A -> (B | C)) & !(B & C) & (C -> !A)',
    vars: ['A', 'B', 'C'],
    note: '条件：① $A \\to (B \\vee C)$；② $\\neg(B \\wedge C)$；③ $C \\to \\neg A$。成真赋值 $\\Sigma(0,1,2,6)$ 对应 4 种方案。',
  },
  {
    id: 'five_tv',
    label: '12-13 秋 Q11 · 五人看电视',
    expr: '(A -> B) & (D | E) & (B ^ C) & (C <-> D) & (E -> (A & D))',
    vars: ['A', 'B', 'C', 'D', 'E'],
    note: '唯一成真极小项 $m_6$（二进制 $00110_2$），故仅 $C$ 和 $D$ 看了电视。',
  },
  {
    id: 'p_iff_qr',
    label: '经典范式 · P ↔ (Q ∧ R)',
    expr: 'P <-> (Q & R)',
    vars: ['P', 'Q', 'R'],
    note: '演示双条件与合取复合公式的主析取范式 $\\Sigma(0,1,2,7)$ 与主合取范式 $\\Pi(3,4,5,6)$。',
  },
  {
    id: 'tautology',
    label: '重言式 · (P → Q) ↔ (¬P ∨ Q)',
    expr: '(P -> Q) <-> (!P | Q)',
    vars: ['P', 'Q'],
    note: '蕴涵等值式在所有赋值下恒为 1，属于重言式（永真式）。',
  },
];

function mountTruthNF(container) {
  const st = {
    preset: 'abc_trip',
    expr: TRUTH_PRESETS[0].expr,
    vars: TRUTH_PRESETS[0].vars,
    note: TRUTH_PRESETS[0].note,
    filter: 'all', // all | true | false
  };

  function render() {
    let res = null;
    let err = '';
    try {
      res = DM.buildTruthTable(st.expr, st.vars);
    } catch (e) {
      err = e.message || String(e);
    }

    const presetBtns = TRUTH_PRESETS.map((p) =>
      `<button type="button" class="dmv-chip ${st.preset === p.id ? 'active' : ''}" data-tp="${p.id}">${escHtml(p.label)}</button>`
    ).join('');

    let bodyHtml = '';
    if (err) {
      bodyHtml = `<div class="dmv-callout bad">公式解析错误：${escHtml(err)}</div>`;
    } else if (res) {
      const clsTone = res.classification === 'tautology' ? 'ok' : (res.classification === 'contradiction' ? 'bad' : 'accent');
      const filteredRows = res.rows.filter((r) =>
        st.filter === 'all' ? true : (st.filter === 'true' ? r.result === 1 : r.result === 0)
      );
      const thead = `<tr><th>行号</th>${res.vars.map((v) => `<th>$${escHtml(v)}$</th>`).join('')}<th>真值</th><th>对应极小项 / 极大项</th></tr>`;
      const tbody = filteredRows.map((r) => `
        <tr class="${r.result ? 'dmv-row-true' : 'dmv-row-false'}">
          <td class="dmv-mono">${r.index}</td>
          ${r.vals.map((b) => `<td class="dmv-mono">${b}</td>`).join('')}
          <td><span class="dmv-badge ${r.result ? 'ok' : 'bad'}">${r.result}</span></td>
          <td>${r.result ? `$m_{${r.index}} = ${r.mintermTerm}$` : `$M_{${r.index}} = ${r.maxtermTerm}$`}</td>
        </tr>
      `).join('');

      bodyHtml = `
        ${st.note ? `<div class="dmv-callout">${st.note}</div>` : ''}
        <div class="dmv-kv-grid">
          <div class="dmv-kv">
            <div class="dmv-kv-label">公式分类</div>
            <div class="dmv-kv-val"><span class="dmv-badge ${clsTone}">${escHtml(res.classificationZh)}</span></div>
          </div>
          <div class="dmv-kv">
            <div class="dmv-kv-label">成真 / 成假赋值数</div>
            <div class="dmv-kv-val">真 ${res.minterms.length} 行 · 假 ${res.maxterms.length} 行（共 ${res.rows.length} 行）</div>
          </div>
        </div>
        <div class="dmv-card">
          <div class="dmv-card-title">主析取范式 (PDNF) 与主合取范式 (PCNF)</div>
          <div><strong>主析取范式：</strong>$${res.pdnfLatex}$</div>
          <div style="margin-top:6px;"><strong>主合取范式：</strong>$${res.pcnfLatex}$</div>
        </div>
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">真值表筛选：</span>
          <button type="button" class="dmv-chip ${st.filter === 'all' ? 'active' : ''}" data-tf="all">全部 (${res.rows.length})</button>
          <button type="button" class="dmv-chip ${st.filter === 'true' ? 'active' : ''}" data-tf="true">仅成真极小项 (${res.minterms.length})</button>
          <button type="button" class="dmv-chip ${st.filter === 'false' ? 'active' : ''}" data-tf="false">仅成假极大项 (${res.maxterms.length})</button>
        </div>
        <div class="dmv-table-wrap">
          <table class="dmv-table"><thead>${thead}</thead><tbody>${tbody}</tbody></table>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="dmv-wrap">
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">真题预置：</span>
          ${presetBtns}
        </div>
        <div class="dmv-input-row">
          <input type="text" class="dmv-input" data-texpr value="${escHtml(st.expr)}" placeholder="输入命题公式，支持 ! ~ ¬, & ∧, | ∨, ^ ⊕, -> →, <-> ↔">
          <button type="button" class="dmv-btn active" data-trun>生成真值表</button>
        </div>
        <div class="dmv-note">支持符号：否定 <code>!</code>/<code>¬</code>、合取 <code>&amp;</code>/<code>∧</code>、析取 <code>|</code>/<code>∨</code>、异或 <code>^</code>/<code>⊕</code>、蕴涵 <code>-&gt;</code>、双条件 <code>&lt;-&gt;</code>（最多 6 变元）。</div>
        ${bodyHtml}
      </div>
    `;

    container.querySelectorAll('[data-tp]').forEach((b) => b.addEventListener('click', () => {
      const p = TRUTH_PRESETS.find((x) => x.id === b.dataset.tp);
      if (!p) return;
      st.preset = p.id; st.expr = p.expr; st.vars = p.vars; st.note = p.note; st.filter = 'all';
      render();
    }));
    container.querySelectorAll('[data-tf]').forEach((b) => b.addEventListener('click', () => {
      st.filter = b.dataset.tf; render();
    }));
    const inp = container.querySelector('[data-texpr]');
    const runBtn = container.querySelector('[data-trun]');
    const applyCustom = () => {
      st.preset = 'custom'; st.expr = inp.value; st.vars = null; st.note = '';
      render();
    };
    runBtn?.addEventListener('click', applyCustom);
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyCustom(); });
    renderMathIn(container);
  }
  render();
}

/* ==================== 2. v_relation_warshall: 关系性质判定与 Warshall 闭包步进器 ==================== */

const REL_PRESETS = [
  {
    id: '2021_q21',
    label: '20-21 冬 Q21 (4×4)',
    labels: ['a', 'b', 'c', 'd'],
    matrix: [[0,1,0,0],[0,0,1,1],[0,0,0,1],[0,0,0,0]],
    note: '$R=\\{\\langle a,b\\rangle,\\langle b,c\\rangle,\\langle b,d\\rangle,\\langle c,d\\rangle\\}$：观察 Warshall 第 2 轮（经由 $b$）新增 $\\langle a,c\\rangle,\\langle a,d\\rangle$。',
  },
  {
    id: '1213_q12',
    label: '12-13 秋 Q12 (4×4)',
    labels: ['a', 'b', 'c', 'd'],
    matrix: [[1,0,0,0],[0,0,1,1],[1,0,0,0],[1,0,0,0]],
    note: '$R=\\{\\langle a,a\\rangle,\\langle b,c\\rangle,\\langle b,d\\rangle,\\langle c,a\\rangle,\\langle d,a\\rangle\\}$：Warshall 第 3 轮经由 $c$ 新增 $\\langle b,a\\rangle$。',
  },
  {
    id: 'legacy2_q10',
    label: '旧卷2 十 · 4×4 关系',
    labels: ['1','2','3','4'],
    matrix: [[0,1,0,0],[1,1,0,0],[1,0,0,0],[0,0,1,0]],
    note: '观察顶点 2 的自环，以及顶点 4 通过 3 到达 1 的过程。',
  },
];

function renderRelationSvg(labels, baseM, displayM, mode) {
  const n = labels.length;
  const cx = 145, cy = 125, rad = 82;
  const pos = labels.map((_, i) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
  });

  let edgesSvg = '';
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (!displayM[i][j]) continue;
      const isNew = !baseM[i][j];
      const stroke = isNew ? 'var(--ok)' : 'var(--accent)';
      const dash = isNew ? ' stroke-dasharray="4 3"' : '';
      const marker = isNew ? 'url(#dmv-arr-ok)' : 'url(#dmv-arr-acc)';
      if (i === j) {
        const [x, y] = pos[i];
        const dx = (x - cx) * 0.36, dy = (y - cy) * 0.36;
        edgesSvg += `<circle cx="${(x + dx).toFixed(1)}" cy="${(y + dy).toFixed(1)}" r="15" fill="none" stroke="${stroke}" stroke-width="1.8"${dash}/>`;
      } else {
        const [x1, y1] = pos[i], [x2, y2] = pos[j];
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const sx = x1 + ux * 17, sy = y1 + uy * 17;
        const ex = x2 - ux * 19, ey = y2 - uy * 19;
        const bi = displayM[j][i];
        if (bi) {
          const mx = (sx + ex) / 2 - uy * 14, my = (sy + ey) / 2 + ux * 14;
          edgesSvg += `<path d="M${sx.toFixed(1)},${sy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="1.8"${dash} marker-end="${marker}"/>`;
        } else {
          edgesSvg += `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${stroke}" stroke-width="1.8"${dash} marker-end="${marker}"/>`;
        }
      }
    }
  }

  const nodesSvg = labels.map((lb, i) => {
    const [x, y] = pos[i];
    return `
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="var(--surface)" stroke="var(--ink)" stroke-width="1.8"/>
      <text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ink)">${escHtml(lb)}</text>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 290 250" role="img" aria-label="二元关系有向图">
      <defs>
        <marker id="dmv-arr-acc" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"/>
        </marker>
        <marker id="dmv-arr-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ok)"/>
        </marker>
      </defs>
      ${edgesSvg}
      ${nodesSvg}
      <text x="8" y="242" font-size="10.5" fill="var(--muted)">实线：原关系 R · 虚线：${escHtml(mode)}新增边</text>
    </svg>
  `;
}

function mountRelationWarshall(container) {
  const p0 = REL_PRESETS[0];
  const st = {
    preset: p0.id,
    labels: p0.labels.slice(),
    matrix: p0.matrix.map((r) => r.slice()),
    note: p0.note,
    view: 'warshall', // base | r | s | warshall
    step: p0.labels.length,
  };

  function render() {
    const n = st.labels.length;
    const diag = DM.analyzeRelation(st.matrix, st.labels);
    const w = DM.warshallSteps(st.matrix);
    if (st.step > n) st.step = n;

    let displayM = st.matrix;
    let modeTitle = '原关系 R';
    if (st.view === 'r') { displayM = DM.reflexiveClosure(st.matrix); modeTitle = '自反闭包 r(R)'; }
    else if (st.view === 's') { displayM = DM.symmetricClosure(st.matrix); modeTitle = '对称闭包 s(R)'; }
    else if (st.view === 'warshall') { displayM = w.steps[st.step]; modeTitle = `Warshall M_${st.step}`; }

    const fmtPair = ([i, j]) => `⟨${st.labels[i]},${st.labels[j]}⟩`;
    const props = [
      { name: '自反', info: diag.reflexive, ce: (c) => `缺 ${fmtPair(c)}` },
      { name: '反自反', info: diag.irreflexive, ce: (c) => `含 ${fmtPair(c)}` },
      { name: '对称', info: diag.symmetric, ce: (c) => `${fmtPair(c)}无逆` },
      { name: '反对称', info: diag.antisymmetric, ce: (c) => `${fmtPair(c)}互含` },
      { name: '传递', info: diag.transitive, ce: ([i, j, k]) => `${fmtPair([i, j])},${fmtPair([j, k])}缺${fmtPair([i, k])}` },
    ];

    const propHtml = props.map((p) => {
      const tip = p.info.ok ? '成立' : `反例: ${p.ce(p.info.counterexamples[0])}`;
      return `<span class="dmv-badge ${p.info.ok ? 'ok' : 'bad'}">${p.name}：${escHtml(tip)}</span>`;
    }).join('');

    const matRows = st.labels.map((rowL, i) => `
      <tr>
        <th>${escHtml(rowL)}</th>
        ${st.labels.map((_, j) => {
          const baseOn = st.matrix[i][j] === 1;
          const dispOn = displayM[i][j] === 1;
          const cls = baseOn ? 'on' : (dispOn ? 'added' : '');
          return `<td><button type="button" class="dmv-cell-btn ${cls}" data-rc="${i},${j}" title="点击切换原关系 R(${st.labels[i]},${st.labels[j]})">${dispOn ? 1 : 0}</button></td>`;
        }).join('')}
      </tr>
    `).join('');

    const stepAdded = st.view === 'warshall' && st.step > 0 ? w.addedByStep[st.step] : [];
    const stepHint = st.view === 'warshall'
      ? (st.step === 0
        ? '初始矩阵 $M_0 = M_R$，尚未引入中间顶点。'
        : `第 ${st.step} 轮（允许经由顶点 $${st.labels[st.step - 1]}$ 中转）：` +
          (stepAdded.length ? `新增 ${stepAdded.map(fmtPair).join('、')}` : '本轮无新增序偶。'))
      : `当前高亮显示 ${modeTitle}（绿色为相比原关系 $R$ 的新增项）。`;

    container.innerHTML = `
      <div class="dmv-wrap">
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">真题预置：</span>
          ${REL_PRESETS.map((p) => `<button type="button" class="dmv-chip ${st.preset === p.id ? 'active' : ''}" data-rp="${p.id}">${escHtml(p.label)}</button>`).join('')}
        </div>
        ${st.note ? `<div class="dmv-callout">${st.note}</div>` : ''}
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">闭包视图：</span>
          <button type="button" class="dmv-chip ${st.view === 'base' ? 'active' : ''}" data-rv="base">原关系 R</button>
          <button type="button" class="dmv-chip ${st.view === 'r' ? 'active' : ''}" data-rv="r">自反闭包 r(R)</button>
          <button type="button" class="dmv-chip ${st.view === 's' ? 'active' : ''}" data-rv="s">对称闭包 s(R)</button>
          <button type="button" class="dmv-chip ${st.view === 'warshall' ? 'active' : ''}" data-rv="warshall">Warshall 传递闭包 t(R)</button>
        </div>
        ${st.view === 'warshall' ? `
          <div class="dmv-stepper">
            <button type="button" class="dmv-btn" data-ws="${Math.max(0, st.step - 1)}" ${st.step === 0 ? 'disabled' : ''}>← 上一轮</button>
            <input type="range" min="0" max="${n}" value="${st.step}" data-wrange>
            <button type="button" class="dmv-btn" data-ws="${Math.min(n, st.step + 1)}" ${st.step === n ? 'disabled' : ''}>下一轮 →</button>
            <span class="dmv-badge accent">$M_{${st.step}}$ / $M_{${n}}$</span>
          </div>
        ` : ''}
        <div class="dmv-callout ok">${stepHint}</div>
        <div class="dmv-split">
          <div class="dmv-card">
            <div class="dmv-card-title"><span>点击矩阵单元格编辑原关系 $R$</span><span class="dmv-note">当前：${escHtml(modeTitle)}</span></div>
            <div class="dmv-table-wrap">
              <table class="dmv-table">
                <thead><tr><th>$R$</th>${st.labels.map((l) => `<th>${escHtml(l)}</th>`).join('')}</tr></thead>
                <tbody>${matRows}</tbody>
              </table>
            </div>
            <div class="dmv-badge-row" style="margin-top:10px;">${propHtml}</div>
          </div>
          <div class="dmv-svg-stage">${renderRelationSvg(st.labels, st.matrix, displayM, modeTitle)}</div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-rp]').forEach((b) => b.addEventListener('click', () => {
      const p = REL_PRESETS.find((x) => x.id === b.dataset.rp);
      if (!p) return;
      st.preset = p.id; st.labels = p.labels.slice(); st.matrix = p.matrix.map((r) => r.slice());
      st.note = p.note; st.view = 'warshall'; st.step = p.labels.length;
      render();
    }));
    container.querySelectorAll('[data-rv]').forEach((b) => b.addEventListener('click', () => { st.view = b.dataset.rv; render(); }));
    container.querySelectorAll('[data-ws]').forEach((b) => b.addEventListener('click', () => { st.step = Number(b.dataset.ws); render(); }));
    container.querySelector('[data-wrange]')?.addEventListener('input', (e) => { st.step = Number(e.target.value); render(); });
    container.querySelectorAll('[data-rc]').forEach((b) => b.addEventListener('click', () => {
      const [i, j] = b.dataset.rc.split(',').map(Number);
      st.matrix[i][j] = st.matrix[i][j] ? 0 : 1;
      st.preset = 'custom'; st.note = '';
      render();
    }));
    renderMathIn(container);
  }
  render();
}

/* ==================== 3. v_hasse_poset: 偏序集哈斯图与等价划分分析器 ==================== */

function makeDivPoset(n) {
  const divs = [];
  for (let d = 1; d <= n; d++) if (n % d === 0) divs.push(d);
  return {
    elements: divs.map((d) => ({ key: String(d), val: d })),
    leq: (a, b) => b.val % a.val === 0,
  };
}

const POSET_PRESETS = [
  {
    id: '2021_q17',
    label: '20-21 冬 Q17 (9 点整除格)',
    elements: [1, 2, 4].flatMap((x) => [1, 2, 4].map((y) => ({ key: `⟨${x},${y}⟩`, x, y }))),
    leq: (a, b) => b.x % a.x === 0 && b.y % a.y === 0,
    defaultSub: [1, 4, 2, 7], // ⟨1,2⟩, ⟨2,2⟩, ⟨1,4⟩, ⟨4,2⟩
    note: '原卷第 5 题：$A=\\{1,2,4\\}$，$A\\times A$ 上按分量整除。默认子集 $B=\\{\\langle 1,2\\rangle,\\langle 2,2\\rangle,\\langle 1,4\\rangle,\\langle 4,2\\rangle\\}$。',
  },
  {
    id: '1213_q14',
    label: '12-13 秋 Q14 (4 点菱形)',
    elements: [[0,0],[0,1],[1,0],[1,1]].map(([x,y]) => ({ key: `⟨${x},${y}⟩`, x, y })),
    leq: (a, b) => a.x <= b.x && a.y <= b.y,
    defaultSub: [1, 2, 3],
    note: '原卷三.4：默认 $B=\\{\\langle 0,1\\rangle,\\langle 1,0\\rangle,\\langle 1,1\\rangle\\}$，最大元 $\\langle 1,1\\rangle$，无最小元，下确界 $\\langle 0,0\\rangle$。',
  },
  { id: 'd12', label: 'D₁₂ 整除偏序', ...makeDivPoset(12), defaultSub: [1, 2, 3], note: '12 的正因子集合 $D_{12}=\\{1,2,3,4,6,12\\}$ 上的整除偏序。' },
  { id: 'd24', label: 'D₂₄ 整除偏序', ...makeDivPoset(24), defaultSub: [2, 3, 5], note: '24 的正因子集合 $D_{24}$ 共 8 个元素，点击节点自由增删子集 $B$。' },
  {
    id: 'p_abc',
    label: 'P({a,b,c}) 幂集格',
    elements: [[], ['a'], ['b'], ['c'], ['a','b'], ['a','c'], ['b','c'], ['a','b','c']].map((arr) => ({
      key: arr.length ? `{${arr.join(',')}}` : '∅',
      set: new Set(arr),
    })),
    leq: (a, b) => Array.from(a.set).every((x) => b.set.has(x)),
    defaultSub: [1, 2, 4],
    note: '布尔幂集格 $\\langle P(\\{a,b,c\\}), \\subseteq \\rangle$：任意子集的上/下确界分别是并集与交集。',
  },
];

function renderHasseSvg(elements, hasse, subSet, analysis) {
  const { coverEdges, layers, maxLayer } = hasse;
  const byLayer = Array.from({ length: maxLayer + 1 }, () => []);
  elements.forEach((_, i) => byLayer[layers[i]].push(i));

  const W = 380, H = Math.max(220, (maxLayer + 1) * 58 + 30);
  const pos = new Array(elements.length);
  byLayer.forEach((idxs, lv) => {
    const y = H - 30 - lv * ((H - 60) / Math.max(1, maxLayer));
    idxs.forEach((nodeIdx, k) => {
      const x = ((k + 1) * W) / (idxs.length + 1);
      pos[nodeIdx] = [x, y];
    });
  });

  const edgesSvg = coverEdges.map(([u, v]) => {
    const [x1, y1] = pos[u], [x2, y2] = pos[v];
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--border-strong)" stroke-width="1.6"/>`;
  }).join('');

  const nodesSvg = elements.map((el, i) => {
    const [x, y] = pos[i];
    const inB = subSet.has(i);
    const isLub = analysis.lub === i;
    const isGlb = analysis.glb === i;
    const fill = inB ? 'var(--accent-soft)' : (isLub || isGlb ? 'var(--ok-soft)' : 'var(--surface)');
    const stroke = inB ? 'var(--accent)' : (isLub || isGlb ? 'var(--ok)' : 'var(--ink)');
    const sw = inB || isLub || isGlb ? 2.4 : 1.5;
    const tag = isLub && isGlb ? 'sup=inf' : (isLub ? 'sup' : (isGlb ? 'inf' : ''));
    return `
      <g class="dmv-svg-clickable" data-hnode="${i}">
        <rect x="${(x - 28).toFixed(1)}" y="${(y - 13).toFixed(1)}" width="56" height="26" rx="13" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
        <text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${escHtml(el.key)}</text>
        ${tag ? `<text x="${(x + 32).toFixed(1)}" y="${(y + 3).toFixed(1)}" font-size="9.5" font-weight="700" fill="var(--ok)">${tag}</text>` : ''}
      </g>
    `;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="偏序集哈斯图">${edgesSvg}${nodesSvg}</svg>`;
}

function mountHassePoset(container) {
  const p0 = POSET_PRESETS[0];
  const st = {
    tab: 'hasse', // hasse | eq_map
    preset: p0.id,
    subset: new Set(p0.defaultSub),
    // Tab 2 state: mod-3 equivalence + interactive mapping
    eqMod: 3,
    mapDom: ['1', '2', '3'],
    mapCod: ['a', 'b', 'c'],
    mapVals: { '1': 'a', '2': 'b', '3': 'c' },
  };

  function render() {
    let bodyHtml = '';
    if (st.tab === 'hasse') {
      const preset = POSET_PRESETS.find((x) => x.id === st.preset) || POSET_PRESETS[0];
      const hasse = DM.computeHasse(preset.elements, preset.leq);
      const ans = DM.analyzePosetSubset(preset.elements, hasse.leq, Array.from(st.subset));
      const fmtList = (arr) => arr.length ? arr.map((i) => preset.elements[i].key).join('，') : '无';
      const fmtOne = (i) => (i === null ? '无' : preset.elements[i].key);

      bodyHtml = `
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">偏序集：</span>
          ${POSET_PRESETS.map((p) => `<button type="button" class="dmv-chip ${st.preset === p.id ? 'active' : ''}" data-hp="${p.id}">${escHtml(p.label)}</button>`).join('')}
        </div>
        <div class="dmv-callout">${preset.note} <span class="dmv-note">（点击哈斯图任意节点可加入/移出子集 $B$）</span></div>
        <div class="dmv-split">
          <div class="dmv-svg-stage">${renderHasseSvg(preset.elements, hasse, st.subset, ans)}</div>
          <div class="dmv-card">
            <div class="dmv-card-title">
              <span>子集 $B$ 的 8 类特定元素</span>
              <button type="button" class="dmv-btn" data-hclear>清空 B</button>
            </div>
            <div class="dmv-note" style="margin-bottom:8px;">当前 $B = \\{${escHtml(fmtList(ans.subset))}\\}$</div>
            <div class="dmv-kv-grid">
              <div class="dmv-kv"><div class="dmv-kv-label">最大元</div><div class="dmv-kv-val">${escHtml(fmtOne(ans.greatest))}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">最小元</div><div class="dmv-kv-val">${escHtml(fmtOne(ans.least))}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">极大元</div><div class="dmv-kv-val">${escHtml(fmtList(ans.maximal))}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">极小元</div><div class="dmv-kv-val">${escHtml(fmtList(ans.minimal))}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">上界集合</div><div class="dmv-kv-val">${escHtml(fmtList(ans.upperBounds))}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">下界集合</div><div class="dmv-kv-val">${escHtml(fmtList(ans.lowerBounds))}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">上确界 (LUB)</div><div class="dmv-kv-val">${escHtml(fmtOne(ans.lub))}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">下确界 (GLB)</div><div class="dmv-kv-val">${escHtml(fmtOne(ans.glb))}</div></div>
            </div>
          </div>
        </div>
      `;
    } else {
      const nums = [0, 1, 2, 3, 4, 5, 6, 7];
      const eqMat = nums.map((x) => nums.map((y) => ((x - y) % st.eqMod === 0 ? 1 : 0)));
      const part = DM.equivalencePartition(eqMat, nums.map(String));
      const mapRes = DM.analyzeMapping(st.mapDom, st.mapCod, st.mapVals);
      bodyHtml = `
        <div class="dmv-split">
          <div class="dmv-card">
            <div class="dmv-card-title">等价关系与商集划分：$A=\\{0..7\\}$ 上模 $m$ 同余</div>
            <div class="dmv-toolbar">
              <span class="dmv-toolbar-label">模数 $m$：</span>
              ${[2, 3, 4].map((m) => `<button type="button" class="dmv-chip ${st.eqMod === m ? 'active' : ''}" data-eqm="${m}">mod ${m}</button>`).join('')}
            </div>
            <div class="dmv-callout ok" style="margin-top:8px;">
              商集 $A/R$（共 ${part.blocks.length} 个等价类）：<br>
              ${part.blocks.map((b, idx) => `$[${idx}]_R = \\{${b.join(', ')}\\}$`).join(' ； ')}
            </div>
          </div>
          <div class="dmv-card">
            <div class="dmv-card-title">函数单射 / 满射 / 双射交互检验</div>
            <div class="dmv-input-row">
              ${st.mapDom.map((x) => `
                <label class="dmv-note">$f(${x})=$
                  <select class="dmv-select" data-mapx="${x}">
                    ${st.mapCod.map((y) => `<option value="${y}" ${st.mapVals[x] === y ? 'selected' : ''}>${y}</option>`).join('')}
                  </select>
                </label>
              `).join('')}
            </div>
            <div class="dmv-badge-row" style="margin-top:10px;">
              <span class="dmv-badge ${mapRes.injective ? 'ok' : 'bad'}">单射：${mapRes.injective ? '是' : '否'}</span>
              <span class="dmv-badge ${mapRes.surjective ? 'ok' : 'bad'}">满射：${mapRes.surjective ? '是' : '否'}</span>
              <span class="dmv-badge ${mapRes.bijective ? 'ok' : 'bad'}">双射：${mapRes.bijective ? '是' : '否'}</span>
            </div>
            <div class="dmv-note" style="margin-top:8px;">
              ${mapRes.collisions.length ? `单射反例：${mapRes.collisions.map(([y, xs]) => `f(${xs.join(')=f(')})=${y}`).join('；')}` : '无碰撞（不同原像映到不同像）。'}
              ${mapRes.uncovered.length ? ` 满射反例：像集缺 ${mapRes.uncovered.join(',')}` : ' 陪域已全覆盖。'}
            </div>
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="dmv-wrap">
        <div class="dmv-tabs">
          <button type="button" class="dmv-tab-btn ${st.tab === 'hasse' ? 'active' : ''}" data-htab="hasse">偏序集哈斯图与 8 类特定元素</button>
          <button type="button" class="dmv-tab-btn ${st.tab === 'eq_map' ? 'active' : ''}" data-htab="eq_map">等价划分与单/满/双射检验</button>
        </div>
        ${bodyHtml}
      </div>
    `;

    container.querySelectorAll('[data-htab]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.htab; render(); }));
    container.querySelectorAll('[data-hp]').forEach((b) => b.addEventListener('click', () => {
      const p = POSET_PRESETS.find((x) => x.id === b.dataset.hp);
      if (!p) return;
      st.preset = p.id; st.subset = new Set(p.defaultSub); render();
    }));
    container.querySelectorAll('[data-hnode]').forEach((g) => g.addEventListener('click', () => {
      const idx = Number(g.dataset.hnode);
      if (st.subset.has(idx)) st.subset.delete(idx); else st.subset.add(idx);
      render();
    }));
    container.querySelector('[data-hclear]')?.addEventListener('click', () => { st.subset.clear(); render(); });
    container.querySelectorAll('[data-eqm]').forEach((b) => b.addEventListener('click', () => { st.eqMod = Number(b.dataset.eqm); render(); }));
    container.querySelectorAll('[data-mapx]').forEach((sel) => sel.addEventListener('change', () => {
      st.mapVals[sel.dataset.mapx] = sel.value; render();
    }));
    renderMathIn(container);
  }
  render();
}

/* ==================== 4. v_graph_special: 特殊图判定实验室 ==================== */

const GRAPH_PRESETS = [
  {
    id: '1314_q12',
    label: '13-14 春 Q12 (13点非哈密顿)',
    labels: ['A','B','C','D','E','F','G','H','I','J','K','L','M'],
    pos: [
      [150,25],[85,55],[40,125],[85,195],[150,225],[215,195],[260,125],[215,55],
      [150,75],[95,125],[150,175],[205,125],[150,125]
    ],
    edges: [[0,7],[7,6],[6,5],[5,4],[4,3],[3,2],[2,1],[1,0],[0,8],[8,12],[12,10],[10,4],[2,9],[9,12],[12,11],[11,6]],
    defaultCut: [0, 2, 4, 6, 12], // A,C,E,G,M
    planar: true,
    note: '默认割集 $S=\\{A,C,E,G,M\\}$：$|S|=5$，删去 $S$ 后剩 8 个孤立点，$p(G-S)=8>5$，证非哈密顿图！',
  },
  {
    id: '0607b_q9',
    label: '06-07 秋 B Q9 (12点欧拉加边)',
    labels: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'],
    pos: [[150,20],[240,72],[240,178],[150,230],[60,178],[60,72],[150,55],[206,88],[206,162],[150,195],[94,162],[94,88]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 6], [6, 8], [8, 10], [10, 6], [11, 9], [9, 3], [3, 7], [7, 1], [5, 11]],
    defaultCut: [],
    planar: true,
    note: '原图共 20 条边，仅 b、f 为奇度点。添加边 (b,f) 后可沿 21 条边走完欧拉回路。',
  },
  {
    id: '0708_q4_dual',
    label: '07-08 秋 Q4 (平面图与对偶)',
    labels: ['v1','v2','v3','v4'],
    pos: [[150,35],[55,195],[245,195],[150,140]],
    edges: [[0,1],[1,2],[2,0],[0,3],[1,3],[2,3]],
    defaultCut: [],
    planar: true,
    dualNodes: [[150,235,'f0(外)'],[115,120,'f1'],[185,120,'f2'],[150,175,'f3']],
    dualEdges: [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]],
    note: '平面嵌入 $K_4$（$n=4,m=6,r=4$），满足 $n-m+r=2$；开启「显示对偶图叠层」可见其自对偶虚线图 $G^*$！',
  },
  {
    id: 'k5',
    label: 'K₅ (非平面)',
    labels: ['1','2','3','4','5'],
    pos: [0,1,2,3,4].map((i) => [150 + 95*Math.cos(-Math.PI/2 + 2*Math.PI*i/5), 130 + 95*Math.sin(-Math.PI/2 + 2*Math.PI*i/5)]),
    edges: [[0,1],[0,2],[0,3],[0,4],[1,2],[1,3],[1,4],[2,3],[2,4],[3,4]],
    defaultCut: [],
    planar: false,
    note: 'Kuratowski 极小非平面图：$n=5,m=10 > 3n-6=9$；所有顶点度为 4，是欧拉图。',
  },
  {
    id: 'k33',
    label: 'K₃,₃ (二部非平面)',
    labels: ['a1','a2','a3','b1','b2','b3'],
    pos: [[70,45],[150,45],[230,45],[70,205],[150,205],[230,205]],
    edges: [[0,3],[0,4],[0,5],[1,3],[1,4],[1,5],[2,3],[2,4],[2,5]],
    defaultCut: [],
    planar: false,
    note: '完全二部图 $K_{3,3}$：无奇圈（二染色成功），但无三角形却有 $m=9 > 2n-4=8$，故非平面！',
  },
  {
    id: 'petersen',
    label: 'Petersen 图',
    labels: ['0','1','2','3','4','5','6','7','8','9'],
    pos: [
      ...[0,1,2,3,4].map((i) => [150 + 98*Math.cos(-Math.PI/2 + 2*Math.PI*i/5), 130 + 98*Math.sin(-Math.PI/2 + 2*Math.PI*i/5)]),
      ...[0,1,2,3,4].map((i) => [150 + 48*Math.cos(-Math.PI/2 + 2*Math.PI*i/5), 130 + 48*Math.sin(-Math.PI/2 + 2*Math.PI*i/5)]),
    ],
    edges: [[0,1],[1,2],[2,3],[3,4],[4,0],[0,5],[1,6],[2,7],[3,8],[4,9],[5,7],[7,9],[9,6],[6,8],[8,5]],
    defaultCut: [],
    planar: false,
    note: '3-正则 10 顶点 15 边图：非二部、非欧拉、非平面、非哈密顿（但存在哈密顿通路）。',
  },
];

function mountGraphSpecial(container) {
  const st = {
    preset: '1314_q12',
    cutset: new Set(GRAPH_PRESETS[0].defaultCut),
    showBipartite: false,
    showDual: false,
  };

  function render() {
    const g = GRAPH_PRESETS.find((x) => x.id === st.preset) || GRAPH_PRESETS[0];
    const n = g.labels.length;
    const m = g.edges.length;
    const cutRes = DM.checkHamiltonCutset(n, g.edges, Array.from(st.cutset));
    const bip = DM.checkBipartite(n, g.edges);
    const eul = DM.checkEuler(n, g.edges);
    const pl = DM.eulerPlanarInfo(n, m, 1);

    const edgesSvg = g.edges.map(([u, v]) => {
      const removed = st.cutset.has(u) || st.cutset.has(v);
      const [x1, y1] = g.pos[u], [x2, y2] = g.pos[v];
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${removed ? 'var(--border)' : 'var(--border-strong)'}" stroke-width="${removed ? 1 : 1.8}" ${removed ? 'stroke-dasharray="3 3" opacity="0.45"' : ''}/>`;
    }).join('');

    let dualSvg = '';
    if (st.showDual && g.dualNodes && g.dualEdges) {
      dualSvg += g.dualEdges.map(([u, v]) => {
        const [x1, y1] = g.dualNodes[u], [x2, y2] = g.dualNodes[v];
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--warn)" stroke-width="1.8" stroke-dasharray="5 3"/>`;
      }).join('');
      dualSvg += g.dualNodes.map(([x, y, lb]) => `
        <rect x="${x - 18}" y="${y - 9}" width="36" height="18" rx="4" fill="var(--warn-soft)" stroke="var(--warn)" stroke-width="1.4"/>
        <text x="${x}" y="${y + 3}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--warn)">${escHtml(lb)}</text>
      `).join('');
    }

    const nodesSvg = g.labels.map((lb, i) => {
      const [x, y] = g.pos[i];
      const inS = st.cutset.has(i);
      let fill = 'var(--surface)', stroke = 'var(--ink)';
      if (inS) { fill = 'var(--bad-soft)'; stroke = 'var(--bad)'; }
      else if (st.showBipartite && bip.isBipartite) {
        fill = bip.colors[i] === 0 ? 'var(--accent-soft)' : 'var(--ok-soft)';
        stroke = bip.colors[i] === 0 ? 'var(--accent)' : 'var(--ok)';
      }
      return `
        <g class="dmv-svg-clickable" data-gnode="${i}">
          <circle cx="${x}" cy="${y}" r="13" fill="${fill}" stroke="${stroke}" stroke-width="${inS ? 2.4 : 1.7}"/>
          <text x="${x}" y="${y + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink)">${escHtml(lb)}</text>
        </g>
      `;
    }).join('');

    const eulerStatusZh = eul.status === 'eulerian'
      ? '欧拉图（0 奇度点，存在欧拉回路）'
      : (eul.status === 'semi-eulerian' ? '半欧拉图（2 奇度点，存在欧拉通路）' : !eul.connected ? '非连通，奇度点公式不适用' : `非欧拉图（${eul.oddVertices.length} 个奇度点，最少加 ${eul.minEdgesToEuler} 边）`);

    container.innerHTML = `
      <div class="dmv-wrap">
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">预设图：</span>
          ${GRAPH_PRESETS.map((p) => `<button type="button" class="dmv-chip ${st.preset === p.id ? 'active' : ''}" data-gp="${p.id}">${escHtml(p.label)}</button>`).join('')}
        </div>
        <div class="dmv-callout">${g.note} <span class="dmv-note">（点击图中顶点可将其加入/移出点割集 $S$）</span></div>
        <div class="dmv-toolbar">
          <button type="button" class="dmv-chip ${st.showBipartite ? 'active' : ''}" data-gbip>二部图二染色着色</button>
          ${g.dualNodes ? `<button type="button" class="dmv-chip ${st.showDual ? 'active' : ''}" data-gdual>显示对偶图 $G^*$ 虚线叠层</button>` : ''}
          <button type="button" class="dmv-btn" data-gclear>清空割集 S</button>
        </div>
        <div class="dmv-split">
          <div class="dmv-svg-stage">
            <svg viewBox="0 0 300 255" role="img" aria-label="特殊图实验画布">${edgesSvg}${dualSvg}${nodesSvg}</svg>
          </div>
          <div class="dmv-card">
            <div class="dmv-card-title">四大特殊图实时诊断（$n=${n}, m=${m}$）</div>
            <div class="dmv-kv-grid">
              <div class="dmv-kv">
                <div class="dmv-kv-label">哈密顿割集检验 $p(G-S) \\le |S|$</div>
                <div class="dmv-kv-val">
                  $|S|=${cutRes.cutSize},\\ p(G-S)=${cutRes.componentCount}$
                  <span class="dmv-badge ${cutRes.violatesNecessary ? 'bad' : 'ok'}">${cutRes.violatesNecessary ? '违背必要条件 → 非哈密顿' : '未违背'}</span>
                </div>
              </div>
              <div class="dmv-kv">
                <div class="dmv-kv-label">二部图判定</div>
                <div class="dmv-kv-val"><span class="dmv-badge ${bip.isBipartite ? 'ok' : 'bad'}">${bip.isBipartite ? `是二部图 (${bip.partA.length}+${bip.partB.length})` : '非二部图（含奇圈）'}</span></div>
              </div>
              <div class="dmv-kv">
                <div class="dmv-kv-label">欧拉图判定与加边</div>
                <div class="dmv-kv-val">${escHtml(eulerStatusZh)}</div>
              </div>
              <div class="dmv-kv">
                <div class="dmv-kv-label">平面图与欧拉公式</div>
                <div class="dmv-kv-val">${g.planar ? `平面图：$r = m - n + 2 = ${pl.faces}$ 面` : `非平面图（$3n-6=${pl.boundSimple},\\ 2n-4=${pl.boundTriangleFree}$）`}</div>
              </div>
            </div>
            ${eul.trail ? `<div class="dmv-callout ok" style="margin-top:8px;"><strong>Hierholzer 欧拉迹：</strong>${escHtml(eul.trail.map((i) => g.labels[i]).join(' → '))}</div>` : ''}
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-gp]').forEach((b) => b.addEventListener('click', () => {
      const p = GRAPH_PRESETS.find((x) => x.id === b.dataset.gp);
      if (!p) return;
      st.preset = p.id; st.cutset = new Set(p.defaultCut); st.showDual = Boolean(p.dualNodes);
      render();
    }));
    container.querySelectorAll('[data-gnode]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.gnode);
      if (st.cutset.has(i)) st.cutset.delete(i); else st.cutset.add(i);
      render();
    }));
    container.querySelector('[data-gbip]')?.addEventListener('click', () => { st.showBipartite = !st.showBipartite; render(); });
    container.querySelector('[data-gdual]')?.addEventListener('click', () => { st.showDual = !st.showDual; render(); });
    container.querySelector('[data-gclear]')?.addEventListener('click', () => { st.cutset.clear(); render(); });
    renderMathIn(container);
  }
  render();
}

/* ==================== 5. v_matrix_kruskal: 邻接矩阵通路计数与 Kruskal 步进器 ==================== */

const DIGRAPH_PRESETS = [
  {
    id: '1314_q16',
    label: '13-14 春 Q16 (4点含环重边)',
    labels: ['v1', 'v2', 'v3', 'v4'],
    pos: [[75, 65], [225, 65], [225, 185], [75, 185]],
    A: [[1, 2, 1, 0], [0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 1, 0]],
    note: '原卷第 8 题（$A_{1,2}=2$ 平行边，$A_{1,1}=1$ 自环）：$v_1\\to v_4$ 长 3 通路数 $(A^3)_{1,4}=3$，长 $\\le 4$ 回路总数 $=8$，非强连通。',
  },
  {
    id: '0607a_q3',
    label: '06-07 秋 A Q3 (5点有向图)',
    labels: ['v1', 'v2', 'v3', 'v4', 'v5'],
    pos: [[150, 32], [250, 100], [215, 205], [85, 205], [50, 100]],
    A: [[0,1,0,0,0],[0,0,1,1,0],[0,0,0,0,1],[1,0,0,0,1],[0,1,0,0,0]],
    note: '原卷 Q3：$(A^4)_{4,5}=4$（$v_4\\to v_5$ 长 4 通路 4 条）；$\\operatorname{tr}(A^3)=9$（对应 3 条互异 3-回路）。',
  },
  {
    id: '0708_q8',
    label: '07-08 秋 A Q8 (5点有向图)',
    labels: ['v1','v2','v3','v4','v5'],
    pos: [[150,25],[250,100],[210,210],[60,165],[105,105]],
    A: [[0,1,0,0,1],[0,0,1,0,0],[0,0,0,0,1],[1,1,0,0,0],[0,0,0,1,0]],
    note: '长度 3 的通路有 12 条，含 3 条区分起点的回路。合并循环起点后共 10 条路，含 1 条回路。',
  },
];

const KRUSKAL_7CITY = {
  labels: ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7'],
  pos: [
    [150, 28], [248, 78], [248, 178], [150, 228], [52, 178], [52, 78], [150, 128],
  ],
  edges: [
    [0,1,20],[1,2,15],[2,3,3],[3,4,17],[4,5,28],[5,0,23],
    [0,6,1],[1,6,4],[2,6,9],[3,6,16],[4,6,25],[5,6,36],
  ],
};

function renderDigraphSvg(dg, walk = []) {
  let edgesSvg = '';
  const n = dg.labels.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const cnt = dg.A[i][j];
      if (!cnt) continue;
      const active = walk.some((v, t) => v === i && walk[t + 1] === j);
      if (i === j) {
        const [x, y] = dg.pos[i];
        edgesSvg += `<circle cx="${x - 16}" cy="${y - 16}" r="14" fill="none" stroke="${active ? 'var(--warn)' : 'var(--accent)'}" stroke-width="${active ? 4 : 1.8}"/>`;
      } else {
        const [x1, y1] = dg.pos[i], [x2, y2] = dg.pos[j];
        const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const sx = x1 + ux * 16, sy = y1 + uy * 16, ex = x2 - ux * 18, ey = y2 - uy * 18;
        const bi = dg.A[j][i] > 0;
        if (bi || cnt > 1) {
          const mx = (sx + ex) / 2 - uy * 15, my = (sy + ey) / 2 + ux * 15;
          edgesSvg += `<path d="M${sx.toFixed(1)},${sy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}" fill="none" stroke="${active ? 'var(--warn)' : 'var(--accent)'}" stroke-width="${active ? 4 : 1.8}" marker-end="url(#dmv-da)"/>`;
          if (cnt > 1) {
            edgesSvg += `<text x="${mx.toFixed(1)}" y="${(my - 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--warn)">×${cnt}</text>`;
          }
        } else {
          edgesSvg += `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${active ? 'var(--warn)' : 'var(--accent)'}" stroke-width="${active ? 4 : 1.8}" marker-end="url(#dmv-da)"/>`;
        }
      }
    }
  }
  const nodesSvg = dg.labels.map((lb, i) => `
    <circle cx="${dg.pos[i][0]}" cy="${dg.pos[i][1]}" r="15" fill="var(--surface)" stroke="var(--ink)" stroke-width="1.8"/>
    <text x="${dg.pos[i][0]}" y="${dg.pos[i][1] + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink)">${escHtml(lb)}</text>
  `).join('');
  return `
    <svg viewBox="0 0 300 245" role="img" aria-label="有向图与邻接矩阵">
      <defs>
        <marker id="dmv-da" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"/>
        </marker>
      </defs>
      ${edgesSvg}${nodesSvg}
    </svg>
  `;
}

function mountMatrixKruskal(container) {
  const kr = DM.kruskalSteps(KRUSKAL_7CITY.labels.length, KRUSKAL_7CITY.edges);
  const st = {
    tab: 'digraph', // digraph | kruskal
    dgPreset: '1314_q16',
    kPow: 3,
    kStep: kr.steps.length,
  };

  function render() {
    let bodyHtml = '';
    if (st.tab === 'digraph') {
      const dg = DIGRAPH_PRESETS.find((x) => x.id === st.dgPreset) || DIGRAPH_PRESETS[0];
      const wk = DM.countWalks(dg.A, st.kPow);
      const reach = DM.reachabilityMatrix(dg.A);
      const connMap = { strong: '强连通', unilateral: '单向连通', weak: '弱连通', disconnected: '非连通' };
      let sumCircuits = 0;
      for (let p = 1; p <= st.kPow; p++) sumCircuits += DM.countWalks(dg.A, p).trace;

      const paths = [];
      const [from, to] = st.pair || [0, 0];
      function enumerate(path) {
        const last = path[path.length - 1];
        if (path.length === st.kPow + 1) {
          if (last === to) paths.push(path);
          return;
        }
        dg.A[last].forEach((count, v) => {
          for (let edge = 0; edge < count; edge++) enumerate([...path, v]);
        });
      }
      enumerate([from]);
      const renderMat = (M) => `
        <table class="dmv-table">
          <thead><tr><th></th>${dg.labels.map((l) => `<th>${escHtml(l)}</th>`).join('')}</tr></thead>
          <tbody>${M.map((row, i) => `<tr><th>${escHtml(dg.labels[i])}</th>${row.map((v, j) => `<td class="dmv-mono ${i === j && v > 0 ? 'dmv-row-true' : ''}">${M === wk.matrix ? `<button type="button" class="dmv-chip ${i === from && j === to ? 'active' : ''}" data-pair="${i},${j}" aria-label="${dg.labels[i]} 到 ${dg.labels[j]} 共 ${v} 条">${v}</button>` : v}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      `;

      bodyHtml = `
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">真题有向图：</span>
          ${DIGRAPH_PRESETS.map((p) => `<button type="button" class="dmv-chip ${st.dgPreset === p.id ? 'active' : ''}" data-dgp="${p.id}">${escHtml(p.label)}</button>`).join('')}
        </div>
        <div class="dmv-callout">${dg.note}</div>
        <div class="dmv-stepper">
          <span class="dmv-toolbar-label">通路长度 $k$：</span>
          ${[1, 2, 3, 4].map((k) => `<button type="button" class="dmv-chip ${st.kPow === k ? 'active' : ''}" data-dgk="${k}">$A^{${k}}$</button>`).join('')}
          <span class="dmv-badge accent">连通性：${connMap[reach.connectivity]}</span>
        </div>
        <div class="dmv-split">
          <div class="dmv-svg-stage">${renderDigraphSvg(dg, paths[st.route || 0])}
            <div>选矩阵格查看通路 · ${dg.labels[from]} → ${dg.labels[to]}</div>
            ${paths.map((path, n) => `<button type="button" class="dmv-chip ${(st.route || 0) === n ? 'active' : ''}" data-route="${n}">${path.map(v => dg.labels[v]).join(' → ')}</button>`).join('') || '无此长度的通路'}</div>
          <div class="dmv-card">
            <div class="dmv-card-title"><span>邻接矩阵幂 $A^{${st.kPow}}$</span><span class="dmv-note">对角线高亮=回路</span></div>
            <div class="dmv-table-wrap">${renderMat(wk.matrix)}</div>
            <div class="dmv-kv-grid" style="margin-top:8px;">
              <div class="dmv-kv"><div class="dmv-kv-label">长 ${st.kPow} 通路总数</div><div class="dmv-kv-val">${wk.totalWalks}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">长 ${st.kPow} 回路 $\\operatorname{tr}(A^{${st.kPow}})$</div><div class="dmv-kv-val">${wk.trace}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">长 $\\le ${st.kPow}$ 回路总数</div><div class="dmv-kv-val">${sumCircuits}</div></div>
            </div>
            <div class="dmv-card-title" style="margin-top:10px;">可达矩阵 $P$</div>
            <div class="dmv-table-wrap">${renderMat(reach.P)}</div>
          </div>
        </div>
      `;
    } else {
      const doneSteps = kr.steps.slice(0, st.kStep);
      const curStep = st.kStep > 0 ? kr.steps[st.kStep - 1] : null;
      const acceptedKeys = new Set(doneSteps.filter((s) => s.accepted).map((s) => `${s.edge[0]}-${s.edge[1]}`));
      const rejectedKeys = new Set(doneSteps.filter((s) => !s.accepted).map((s) => `${s.edge[0]}-${s.edge[1]}`));
      const curKey = curStep ? `${curStep.edge[0]}-${curStep.edge[1]}` : '';

      const edgesSvg = KRUSKAL_7CITY.edges.map(([u, v, w]) => {
        const key = `${u}-${v}`;
        const [x1, y1] = KRUSKAL_7CITY.pos[u], [x2, y2] = KRUSKAL_7CITY.pos[v];
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        const isAcc = acceptedKeys.has(key);
        const isRej = rejectedKeys.has(key);
        const isCur = key === curKey;
        const stroke = isAcc ? 'var(--ok)' : (isRej ? 'var(--bad)' : 'var(--border)');
        const sw = isCur ? 3.4 : (isAcc ? 2.6 : 1.4);
        const dash = isRej ? ' stroke-dasharray="4 3" opacity="0.5"' : '';
        return `
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"${dash}/>
          <rect x="${mx - 11}" y="${my - 8}" width="22" height="16" rx="3" fill="var(--surface)" stroke="${isAcc ? 'var(--ok)' : 'var(--border)'}" stroke-width="1"/>
          <text x="${mx}" y="${my + 3.5}" text-anchor="middle" font-size="10" font-weight="700" fill="${isAcc ? 'var(--ok)' : 'var(--ink)'}">${w}</text>
        `;
      }).join('');
      const nodesSvg = KRUSKAL_7CITY.labels.map((lb, i) => `
        <circle cx="${KRUSKAL_7CITY.pos[i][0]}" cy="${KRUSKAL_7CITY.pos[i][1]}" r="14" fill="var(--surface)" stroke="var(--ink)" stroke-width="1.8"/>
        <text x="${KRUSKAL_7CITY.pos[i][0]}" y="${KRUSKAL_7CITY.pos[i][1] + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${lb}</text>
      `).join('');

      bodyHtml = `
        <div class="dmv-callout">真题 13-14 春 Q11（7 城市通信线路最小生成树）：按边权升序逐边避圈，最终 6 条树边总权 $W(T) = 1+3+4+9+17+23 = \\mathbf{57}$。</div>
        <div class="dmv-stepper">
          <button type="button" class="dmv-btn" data-ks="${Math.max(0, st.kStep - 1)}" ${st.kStep === 0 ? 'disabled' : ''}>← 上一步</button>
          <input type="range" min="0" max="${kr.steps.length}" value="${st.kStep}" data-krange>
          <button type="button" class="dmv-btn" data-ks="${Math.min(kr.steps.length, st.kStep + 1)}" ${st.kStep === kr.steps.length ? 'disabled' : ''}>下一步 →</button>
          <span class="dmv-badge ok">当前已选 ${curStep ? curStep.mstCount : 0}/6 边 · 总权 $W=${curStep ? curStep.totalWeight : 0}$</span>
        </div>
        <div class="dmv-split">
          <div class="dmv-svg-stage"><svg viewBox="0 0 300 255" role="img" aria-label="Kruskal 最小生成树">${edgesSvg}${nodesSvg}</svg></div>
          <div class="dmv-card">
            <div class="dmv-card-title">按权升序避圈执行记录</div>
            <div class="dmv-table-wrap">
              <table class="dmv-table">
                <thead><tr><th>#</th><th>边</th><th>权</th><th>判定</th></tr></thead>
                <tbody>
                  ${kr.steps.map((s, idx) => {
                    const vis = idx < st.kStep;
                    const eTxt = `(${KRUSKAL_7CITY.labels[s.edge[0]]},${KRUSKAL_7CITY.labels[s.edge[1]]})`;
                    return `<tr class="${vis && s.accepted ? 'dmv-row-true' : ''}">
                      <td class="dmv-mono">${idx + 1}</td><td class="dmv-mono">${eTxt}</td><td class="dmv-mono">${s.edge[2]}</td>
                      <td>${vis ? `<span class="dmv-badge ${s.accepted ? 'ok' : 'bad'}">${s.accepted ? '选入' : '成圈舍去'}</span>` : '<span class="dmv-note">待检查</span>'}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="dmv-wrap">
        <div class="dmv-tabs">
          <button type="button" class="dmv-tab-btn ${st.tab === 'digraph' ? 'active' : ''}" data-mktab="digraph">有向图邻接矩阵 $A^k$ 与可达矩阵 $P$</button>
          <button type="button" class="dmv-tab-btn ${st.tab === 'kruskal' ? 'active' : ''}" data-mktab="kruskal">Kruskal 避圈法最小生成树 (7城 W=57)</button>
        </div>
        ${bodyHtml}
      </div>
    `;

    container.querySelectorAll('[data-mktab]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.mktab; render(); }));
    container.querySelectorAll('[data-pair]').forEach(b => b.onclick = () => { st.pair = b.dataset.pair.split(',').map(Number); st.route = 0; render(); });
    container.querySelectorAll('[data-route]').forEach(b => b.onclick = () => { st.route = Number(b.dataset.route); render(); });
    container.querySelectorAll('[data-dgp]').forEach((b) => b.addEventListener('click', () => { st.pair = null; st.route = 0; st.dgPreset = b.dataset.dgp; render(); }));
    container.querySelectorAll('[data-dgk]').forEach((b) => b.addEventListener('click', () => { st.route = 0; st.kPow = Number(b.dataset.dgk); render(); }));
    container.querySelectorAll('[data-ks]').forEach((b) => b.addEventListener('click', () => { st.kStep = Number(b.dataset.ks); render(); }));
    container.querySelector('[data-krange]')?.addEventListener('input', (e) => { st.kStep = Number(e.target.value); render(); });
    renderMathIn(container);
  }
  render();
}

/* ==================== 6. v_algebra_group: 凯莱表、循环群子群格与置换群 ==================== */

const CAYLEY_PRESETS = [
  {
    id: 'i4',
    label: '{1,-1,i,-i} (×)',
    elements: ['1', '-1', 'i', '-i'],
    table: [['1','-1','i','-i'],['-1','1','-i','i'],['i','-i','-1','1'],['-i','i','1','-1']],
    note: '真题 06-07 秋 A Q4：4 阶循环阿贝尔群，生成元为 $i$ 与 $-i$。',
  },
  {
    id: 'v4',
    label: 'Klein 四元群 V₄',
    elements: ['e', 'a', 'b', 'c'],
    table: [['e','a','b','c'],['a','e','c','b'],['b','c','e','a'],['c','b','a','e']],
    note: '最小非循环阿贝尔群：所有非单位元阶均为 2（每个元素自逆）。',
  },
  {
    id: 'z4_mul',
    label: '⟨Z₄, ⊗⟩ (含零元独异点)',
    elements: ['0', '1', '2', '3'],
    table: [['0','0','0','0'],['0','1','2','3'],['0','2','0','2'],['0','3','2','1']],
    note: '单位元 1，零元 0；仅 1 和 3 可逆，2 无逆元，故为独异点而非群。',
  },
  {
    id: 's3',
    label: '3 次对称群 S₃ (非交换)',
    elements: ['e', '(12)', '(13)', '(23)', '(123)', '(132)'],
    table: [
      ['e','(12)','(13)','(23)','(123)','(132)'],
      ['(12)','e','(123)','(132)','(13)','(23)'],
      ['(13)','(132)','e','(123)','(23)','(12)'],
      ['(23)','(123)','(132)','e','(12)','(13)'],
      ['(123)','(23)','(12)','(13)','(132)','e'],
      ['(132)','(13)','(23)','(12)','e','(123)'],
    ],
    note: '最小非阿贝尔群（6 阶），按第 4 版左到右复合：$(12)(13)=(123)\\neq(132)=(13)(12)$。',
  },
  {
    id: 'c6',
    label: '6 阶旋转群 C₆',
    elements: ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'],
    table: [0,1,2,3,4,5].map((i) => [0,1,2,3,4,5].map((j) => `r${(i + j) % 6}`)),
    note: '正六边形旋转群，同构于 $\\langle Z_6, \\oplus \\rangle$，交换循环群。',
  },
];

function renderSubgroupLatticeSvg(cyc, selectedIdx) {
  const { subgroups, lattice } = cyc;
  const byLayer = Array.from({ length: lattice.maxLayer + 1 }, () => []);
  subgroups.forEach((_, i) => byLayer[lattice.layers[i]].push(i));

  const W = 380, H = Math.max(210, (lattice.maxLayer + 1) * 58 + 30);
  const pos = new Array(subgroups.length);
  byLayer.forEach((idxs, lv) => {
    const y = H - 28 - lv * ((H - 56) / Math.max(1, lattice.maxLayer));
    idxs.forEach((idx, k) => { pos[idx] = [((k + 1) * W) / (idxs.length + 1), y]; });
  });

  const edgesSvg = lattice.coverEdges.map(([u, v]) =>
    `<line x1="${pos[u][0].toFixed(1)}" y1="${pos[u][1].toFixed(1)}" x2="${pos[v][0].toFixed(1)}" y2="${pos[v][1].toFixed(1)}" stroke="var(--border-strong)" stroke-width="1.6"/>`
  ).join('');

  const nodesSvg = subgroups.map((sg, i) => {
    const [x, y] = pos[i];
    const sel = i === selectedIdx;
    return `
      <g class="dmv-svg-clickable" data-sg="${i}">
        <rect x="${(x - 30).toFixed(1)}" y="${(y - 14).toFixed(1)}" width="60" height="28" rx="14" fill="${sel ? 'var(--accent-soft)' : 'var(--surface)'}" stroke="${sel ? 'var(--accent)' : 'var(--ink)'}" stroke-width="${sel ? 2.4 : 1.5}"/>
        <text x="${x.toFixed(1)}" y="${(y + 1).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${escHtml(sg.label)}</text>
        <text x="${x.toFixed(1)}" y="${(y + 11).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="var(--muted)">|H|=${sg.order}</text>
      </g>
    `;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="循环群子群格哈斯图">${edgesSvg}${nodesSvg}</svg>`;
}

function mountAlgebraGroup(container) {
  const st = {
    tab: 'cyclic', // cayley | cyclic | perm
    cayleyId: 'i4',
    n: 42,
    sgIdx: 0,
    permN: 5,
    permS: '(1 2 4 5)',
    permT: '(1 2 5 3)',
  };

  function render() {
    let bodyHtml = '';
    if (st.tab === 'cayley') {
      const p = CAYLEY_PRESETS.find((x) => x.id === st.cayleyId) || CAYLEY_PRESETS[0];
      const res = DM.analyzeCayleyTable(p.elements, p.table);
      const invTxt = res.identity === null
        ? '无单位元，无逆元'
        : p.elements.map((e) => `${e}⁻¹=${res.inverses[e] ?? '无'}`).join('，');
      bodyHtml = `
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">运算表预置：</span>
          ${CAYLEY_PRESETS.map((c) => `<button type="button" class="dmv-chip ${st.cayleyId === c.id ? 'active' : ''}" data-cp="${c.id}">${escHtml(c.label)}</button>`).join('')}
        </div>
        <div class="dmv-callout">${p.note}</div>
        <div class="dmv-split">
          <div class="dmv-table-wrap">
            <table class="dmv-table">
              <thead><tr><th>$*$</th>${p.elements.map((e) => `<th>${escHtml(e)}</th>`).join('')}</tr></thead>
              <tbody>${p.table.map((row, i) => `<tr><th>${escHtml(p.elements[i])}</th>${row.map((v) => `<td class="dmv-mono ${v === res.identity ? 'dmv-row-true' : ''}">${escHtml(v)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
          <div class="dmv-card">
            <div class="dmv-card-title"><span>代数结构诊断</span><span class="dmv-badge accent">${escHtml(res.classification)}</span></div>
            <div class="dmv-badge-row">
              <span class="dmv-badge ${res.closed ? 'ok' : 'bad'}">封闭性：${res.closed ? '是' : '否'}</span>
              <span class="dmv-badge ${res.associative ? 'ok' : 'bad'}">结合律：${res.associative ? '是' : '否'}</span>
              <span class="dmv-badge ${res.commutative ? 'ok' : 'warn'}">交换律：${res.commutative ? '是' : '否'}</span>
              <span class="dmv-badge ${res.cancellative ? 'ok' : 'bad'}">消去律：${res.cancellative ? '是' : '否'}</span>
            </div>
            <div class="dmv-kv-grid" style="margin-top:8px;">
              <div class="dmv-kv"><div class="dmv-kv-label">单位元 $e$</div><div class="dmv-kv-val">${escHtml(res.identity ?? '无')}</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">零元 $\\theta$</div><div class="dmv-kv-val">${escHtml(res.zero ?? '无')}</div></div>
            </div>
            <div class="dmv-note" style="margin-top:8px;"><strong>逆元表：</strong>${escHtml(invTxt)}</div>
          </div>
        </div>
      `;
    } else if (st.tab === 'cyclic') {
      const cyc = DM.analyzeCyclicGroup(st.n);
      if (st.sgIdx >= cyc.subgroups.length) st.sgIdx = 0;
      const sg = cyc.subgroups[st.sgIdx];
      bodyHtml = `
        <div class="dmv-toolbar">
          <span class="dmv-toolbar-label">循环群 $\\langle Z_n, \\oplus \\rangle$ 阶数 $n$：</span>
          ${[6, 12, 18, 24, 30, 42].map((v) => `<button type="button" class="dmv-chip ${st.n === v ? 'active' : ''}" data-cn="${v}">$Z_{${v}}$${v === 42 ? ' (13-14 Q17)' : ''}</button>`).join('')}
        </div>
        <div class="dmv-callout">真题 13-14 春 Q17 &amp; W16 #3：$\\langle Z_{${cyc.n}}, \\oplus \\rangle$ 共有 $\\varphi(${cyc.n})=${cyc.phi}$ 个生成元与 ${cyc.subgroups.length} 个子群（点击右侧子群格节点查看元素明细）。</div>
        <div class="dmv-split">
          <div class="dmv-card">
            <div class="dmv-card-title">生成元与选中子群详情</div>
            <div class="dmv-kv-grid">
              <div class="dmv-kv"><div class="dmv-kv-label">欧拉函数 $\\varphi(${cyc.n})$</div><div class="dmv-kv-val">${cyc.phi} 个生成元</div></div>
              <div class="dmv-kv"><div class="dmv-kv-label">子群总数 $\\tau(${cyc.n})$</div><div class="dmv-kv-val">${cyc.subgroups.length} 个</div></div>
            </div>
            <div class="dmv-note" style="margin-top:8px;"><strong>全部生成元：</strong><span class="dmv-mono">${cyc.generators.join(', ')}</span></div>
            <div class="dmv-callout ok" style="margin-top:8px;">
              <strong>当前子群 ${escHtml(sg.label)}</strong>（阶 $|H|=${sg.order}$，生成元 ${sg.generator}）：<br>
              <span class="dmv-mono">{ ${sg.elements.join(', ')} }</span>
            </div>
          </div>
          <div class="dmv-svg-stage">${renderSubgroupLatticeSvg(cyc, st.sgIdx)}</div>
        </div>
      `;
    } else {
      let permHtml = '';
      try {
        const S = DM.parsePermutation(st.permS, st.permN);
        const T = DM.parsePermutation(st.permT, st.permN);
        const items = [
          { name: '$S$', p: S },
          { name: '$T$', p: T },
          { name: '$S^2$', p: DM.permPow(S, 2) },
          { name: '$ST$（左到右）', p: DM.composePermLeftToRight(S, T) },
          { name: '$TS$（左到右）', p: DM.composePermLeftToRight(T, S) },
          { name: '$S^{-1}$', p: DM.invertPerm(S) },
          { name: '$T^{-1}$', p: DM.invertPerm(T) },
        ];
        permHtml = `
          <div class="dmv-table-wrap">
            <table class="dmv-table">
              <thead><tr><th>运算</th><th>不相交轮换分解</th><th>阶 (Order)</th><th>奇偶性</th></tr></thead>
              <tbody>
                ${items.map((it) => {
                  const par = DM.permParity(it.p);
                  return `<tr>
                    <td>${it.name}</td>
                    <td class="dmv-mono"><strong>${escHtml(DM.permFormat(it.p))}</strong></td>
                    <td class="dmv-mono">${DM.permOrder(it.p)}</td>
                    <td><span class="dmv-badge ${par.parity === 'even' ? 'ok' : 'warn'}">${par.parityZh}</span></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      } catch (e) {
        permHtml = `<div class="dmv-callout bad">置换解析错误：${escHtml(e.message || String(e))}</div>`;
      }
      bodyHtml = `
        <div class="dmv-callout warn">严格遵循屈婉玲第 4 版<strong>从左到右</strong>复合约定 $(ST)(x) = T(S(x))$！默认预置 13-14 春 Q14：$S=(1\\ 2\\ 4\\ 5),\\ T=(1\\ 2\\ 5\\ 3)$。</div>
        <div class="dmv-input-row">
          <label class="dmv-note">$n$：<select class="dmv-select" data-pn>${[3,4,5,6].map((v) => `<option value="${v}" ${st.permN === v ? 'selected' : ''}>S_${v}</option>`).join('')}</select></label>
          <input type="text" class="dmv-input" data-ps value="${escHtml(st.permS)}" placeholder="置换 S，如 (1 2 4 5)">
          <input type="text" class="dmv-input" data-pt value="${escHtml(st.permT)}" placeholder="置换 T，如 (1 2 5 3)">
          <button type="button" class="dmv-btn active" data-prun>计算</button>
        </div>
        ${permHtml}
      `;
    }

    container.innerHTML = `
      <div class="dmv-wrap">
        <div class="dmv-tabs">
          <button type="button" class="dmv-tab-btn ${st.tab === 'cayley' ? 'active' : ''}" data-atab="cayley">① 运算表 (Cayley) 诊断</button>
          <button type="button" class="dmv-tab-btn ${st.tab === 'cyclic' ? 'active' : ''}" data-atab="cyclic">② 循环群与子群格 ($Z_{42}$)</button>
          <button type="button" class="dmv-tab-btn ${st.tab === 'perm' ? 'active' : ''}" data-atab="perm">③ 置换群 $S_n$ 计算器</button>
        </div>
        ${bodyHtml}
      </div>
    `;

    container.querySelectorAll('[data-atab]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.atab; render(); }));
    container.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => { st.cayleyId = b.dataset.cp; render(); }));
    container.querySelectorAll('[data-cn]').forEach((b) => b.addEventListener('click', () => { st.n = Number(b.dataset.cn); st.sgIdx = 0; render(); }));
    container.querySelectorAll('[data-sg]').forEach((g) => g.addEventListener('click', () => { st.sgIdx = Number(g.dataset.sg); render(); }));
    const applyPerm = () => {
      st.permN = Number(container.querySelector('[data-pn]')?.value || 5);
      st.permS = container.querySelector('[data-ps]')?.value || 'e';
      st.permT = container.querySelector('[data-pt]')?.value || 'e';
      render();
    };
    container.querySelector('[data-prun]')?.addEventListener('click', applyPerm);
    container.querySelector('[data-pn]')?.addEventListener('change', applyPerm);
    renderMathIn(container);
  }
  render();
}

/* ==================== Mount Dispatcher ==================== */

export function mountVisualizer(container, vizId) {
  if (!container) return;
  const meta = VISUALIZERS.find((v) => v.id === vizId);
  if (!meta) {
    container.innerHTML = `<div class="dmv-callout bad">未找到图解模块：${escHtml(vizId)}</div>`;
    return;
  }
  if (vizId === 'v_truth_nf') mountTruthNF(container);
  else if (vizId === 'v_relation_warshall') mountRelationWarshall(container);
  else if (vizId === 'v_hasse_poset') mountHassePoset(container);
  else if (vizId === 'v_graph_special') mountGraphSpecial(container);
  else if (vizId === 'v_matrix_kruskal') mountMatrixKruskal(container);
  else if (vizId === 'v_algebra_group') mountAlgebraGroup(container);
}
