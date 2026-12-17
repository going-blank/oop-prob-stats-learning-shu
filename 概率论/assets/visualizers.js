// assets/visualizers.js
// 6 大概率论与数理统计专属交互模块（严格兼容 OOP 的 VISUALIZERS + mountVisualizer 契约）
import * as S from './stat_math.js';
import { escHtml, renderMathIn } from './math_render.js';

export const VISUALIZERS = [
  {
    id: 'v_bayes_tree',
    tag: 'CH 01 // 逆概建模',
    title: '全概率与贝叶斯：概率树与面积分割',
    summary: '交互调节先验概率与条件似然，直观对比“由因推果（全概率）”与“执果索因（贝叶斯）”。',
  },
  {
    id: 'v_distributions',
    tag: 'CH 02/04 // 分布族',
    title: '七大常见分布 PDF/CDF 与区间概率',
    summary: '实时绘制二项/泊松/指数/正态/卡方/t/F 分布曲线、阴影积分区间与期望方差。',
  },
  {
    id: 'v_joint_2d',
    tag: 'CH 03 // 积分上下限',
    title: '二维联合分布与卷积积分域动态扫描',
    summary: '拖动 z 滑块扫描矩形/三角/圆域/max-min 支撑域，同步高亮分段积分上下限公式。',
  },
  {
    id: 'v_clt_lln',
    tag: 'CH 05 // 极限定理',
    title: '大数定律与中心极限定理抽样收敛',
    summary: '从均匀/指数/偏态两点母体重复抽样 500 组，观察样本均值分布向正态包络收敛。',
  },
  {
    id: 'v_ci_hypo',
    tag: 'CH 07/08 // 统计推断',
    title: '置信区间覆盖率与假设检验两类错误',
    summary: '直观演示 α（弃真）与 β（取伪）的权衡关系，以及 20 次抽样置信区间的随机覆盖率。',
  },
  {
    id: 'v_stat_tables',
    tag: 'CH 06–08 // 离线工具',
    title: '离线统计分布查表与分位数计算器',
    summary: '支持标准正态 Z、t(n)、χ²(n)、F(n₁,n₂) 双向精确计算与教材风格常用附表一键复制。',
  },
];

function fmt(x, d = 4) {
  if (!Number.isFinite(x)) return '∞';
  return Number(x).toFixed(d);
}

/* ==================== 1. 全概率与贝叶斯 ==================== */
function mountBayesTree(container) {
  const st = {
    n: 3,
    priors: [0.5, 0.3, 0.2],
    liks: [0.02, 0.03, 0.05],
    target: 2, // 0-based (B3)
  };

  function render() {
    const k = st.n;
    const rawP = st.priors.slice(0, k);
    const sumP = rawP.reduce((a, b) => a + b, 0) || 1;
    const P = rawP.map((v) => v / sumP);
    const L = st.liks.slice(0, k);
    const joints = P.map((p, i) => p * L[i]);
    const pA = joints.reduce((a, b) => a + b, 0);
    if (st.target >= k) st.target = k - 1;
    const post = pA > 0 ? joints[st.target] / pA : 0;

    // SVG: left tree (0..310), right unit-square area mosaic (340..580)
    const ys = k === 2 ? [70, 170] : [45, 120, 195];
    const colors = ['#2563eb', '#0d9488', '#d97706'];
    let treeSvg = `<circle cx="30" cy="120" r="6" fill="var(--accent)"/>
      <text x="20" y="106" font-size="11" fill="var(--ink)">Ω</text>`;
    for (let i = 0; i < k; i++) {
      const y = ys[i];
      const hi = i === st.target;
      const stroke = hi ? 'var(--accent)' : 'var(--muted)';
      const sw = hi ? 2.6 : 1.3;
      const lblX = y === 120 ? 88 : 80;
      const lblY = y < 120 ? (120 + y) / 2 - 9 : (y > 120 ? (120 + y) / 2 + 17 : 113);
      treeSvg += `
        <line x1="36" y1="120" x2="145" y2="${y}" stroke="${stroke}" stroke-width="${sw}"/>
        <text x="${lblX}" y="${lblY}" font-size="10.5" fill="var(--ink)" text-anchor="middle" paint-order="stroke" stroke="var(--surface)" stroke-width="3" stroke-linejoin="round">P(B${i + 1})=${fmt(P[i], 2)}</text>
        <rect x="145" y="${y - 13}" width="34" height="26" rx="5" fill="${hi ? 'var(--accent-soft)' : 'var(--surface-2)'}" stroke="${stroke}" stroke-width="${sw}"/>
        <text x="162" y="${y + 4}" font-size="11.5" font-weight="600" fill="var(--ink)" text-anchor="middle">B${i + 1}</text>
        <line x1="179" y1="${y}" x2="275" y2="${y}" stroke="${stroke}" stroke-width="${sw}"/>
        <text x="227" y="${y - 6}" font-size="10.5" fill="var(--ink)" text-anchor="middle">${fmt(L[i], 3)}</text>
        <circle cx="280" cy="${y}" r="5" fill="${hi ? 'var(--accent)' : colors[i]}"/>
        <text x="290" y="${y + 4}" font-size="10.5" fill="${hi ? 'var(--accent)' : 'var(--ink)'}" font-weight="${hi ? '700' : '400'}">${fmt(joints[i], 4)}</text>
      `;
    }

    // Area mosaic on right (x: 365..565, y: 30..210)
    let mosaicSvg = `<text x="465" y="18" font-size="11.5" font-weight="600" fill="var(--ink)" text-anchor="middle">单位面积分割图（高亮 = B${st.target + 1}A / A）</text>`;
    let curX = 365;
    const totalW = 200;
    const totalH = 180;
    for (let i = 0; i < k; i++) {
      const w = Math.max(2, P[i] * totalW);
      const hA = Math.min(totalH, L[i] * totalH * (Math.max(...L) < 0.25 ? 3 : 1));
      const hi = i === st.target;
      mosaicSvg += `
        <rect x="${curX}" y="30" width="${w}" height="${totalH}" fill="var(--surface-2)" stroke="var(--border)" stroke-width="1"/>
        <rect x="${curX}" y="${30 + totalH - hA}" width="${w}" height="${hA}" fill="${hi ? 'var(--accent)' : colors[i]}" fill-opacity="${hi ? '0.82' : '0.35'}" stroke="${hi ? 'var(--accent)' : colors[i]}" stroke-width="1.2"/>
        <text x="${curX + w / 2}" y="226" font-size="10.5" fill="var(--ink)" text-anchor="middle">B${i + 1}</text>
      `;
      curX += w;
    }

    container.innerHTML = `
      <div class="chip-rail" style="margin-bottom:10px;">
        <button type="button" class="chip-btn ${k === 2 ? 'active' : ''}" data-bn="2">2 组划分 (B1, B2)</button>
        <button type="button" class="chip-btn ${k === 3 ? 'active' : ''}" data-bn="3">3 组划分 (B1, B2, B3)</button>
        <span style="margin-left:8px;font-size:12px;color:var(--muted);">反推目标：</span>
        ${Array.from({ length: k }, (_, i) => `
          <button type="button" class="chip-btn ${st.target === i ? 'active' : ''}" data-bt="${i}">B${i + 1}</button>
        `).join('')}
      </div>
      <div class="viz-controls-grid">
        ${Array.from({ length: k }, (_, i) => `
          <div class="viz-slider-row">
            <label><span>先验权重 $P(B_${i + 1})$</span><span>${fmt(P[i], 3)}</span></label>
            <input type="range" min="0.05" max="1" step="0.05" value="${st.priors[i]}" data-bp="${i}">
            <label><span>条件似然 $P(A\\mid B_${i + 1})$</span><span>${fmt(L[i], 3)}</span></label>
            <input type="range" min="0.01" max="0.95" step="0.01" value="${st.liks[i]}" data-bl="${i}">
          </div>
        `).join('')}
      </div>
      <div class="viz-svg-box">
        <svg viewBox="0 0 600 240" aria-label="全概率与贝叶斯概率树">${treeSvg}${mosaicSvg}</svg>
      </div>
      <div class="viz-readout">
        <div><strong>全概率（由因推果）：</strong>$P(A) = \\sum_{i=1}^{${k}} P(B_i)P(A\\mid B_i) = ${joints.map((v) => fmt(v, 4)).join(' + ')} = \\mathbf{${fmt(pA, 5)}}$</div>
        <div style="margin-top:4px;"><strong>贝叶斯后验（执果索因）：</strong>$P(B_${st.target + 1}\\mid A) = \\dfrac{${fmt(joints[st.target], 5)}}{${fmt(pA, 5)}} = \\mathbf{${fmt(post, 4)}}$ （占事件 $A$ 总面积的 <strong>${fmt(post * 100, 2)}%</strong>）</div>
      </div>
    `;

    container.querySelectorAll('[data-bn]').forEach((b) => {
      b.addEventListener('click', () => { st.n = Number(b.dataset.bn); render(); });
    });
    container.querySelectorAll('[data-bt]').forEach((b) => {
      b.addEventListener('click', () => { st.target = Number(b.dataset.bt); render(); });
    });
    container.querySelectorAll('[data-bp]').forEach((inp) => {
      inp.addEventListener('input', () => { st.priors[Number(inp.dataset.bp)] = Number(inp.value); render(); });
    });
    container.querySelectorAll('[data-bl]').forEach((inp) => {
      inp.addEventListener('input', () => { st.liks[Number(inp.dataset.bl)] = Number(inp.value); render(); });
    });
    renderMathIn(container);
  }
  render();
}

/* ==================== 2. 七大常见分布 ==================== */
function mountDistributions(container) {
  const st = {
    dist: 'norm',
    mode: 'pdf',
    // params
    n: 20, p: 0.3,
    lam: 4,
    expTheta: 1,
    mu: 0, sigma: 1,
    df: 5,
    d1: 5, d2: 10,
    a: -1, b: 1,
  };

  function resetInterval(d) {
    if (d === 'binom') { st.a = 3; st.b = 9; }
    else if (d === 'pois') { st.a = 2; st.b = 6; }
    else if (d === 'exp') { st.a = 0.5; st.b = 2.0; }
    else if (d === 'norm') { st.a = -1; st.b = 1; }
    else if (d === 'chi2') { st.a = 2; st.b = 10; }
    else if (d === 't') { st.a = -2; st.b = 2; }
    else if (d === 'f') { st.a = 0.5; st.b = 3.0; }
  }

  function render() {
    const d = st.dist;
    const isDiscrete = d === 'binom' || d === 'pois';
    let xMin = -4, xMax = 4, prob = 0, exStr = '', dxStr = '', formulaStr = '';
    const W = 560, H = 220, padL = 44, padR = 16, padT = 18, padB = 30;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    let svgBody = '';

    if (d === 'binom') {
      xMin = 0; xMax = st.n;
      const ia = Math.ceil(Math.min(st.a, st.b));
      const ib = Math.floor(Math.max(st.a, st.b));
      prob = Math.max(0, S.binomCdf(ib, st.n, st.p) - S.binomCdf(ia - 1, st.n, st.p));
      exStr = `np = ${fmt(st.n * st.p, 3)}`;
      dxStr = `np(1-p) = ${fmt(st.n * st.p * (1 - st.p), 3)}`;
      formulaStr = `P(X=k)=\\binom{${st.n}}{k} (${fmt(st.p, 2)})^k (${fmt(1 - st.p, 2)})^{${st.n}-k}`;
      const vals = Array.from({ length: st.n + 1 }, (_, k) =>
        st.mode === 'cdf' ? S.binomCdf(k, st.n, st.p) : S.binomPmf(k, st.n, st.p)
      );
      const yMax = Math.max(0.05, ...vals) * 1.15;
      const bw = Math.max(4, (plotW / (st.n + 1)) * 0.65);
      vals.forEach((v, k) => {
        const cx = padL + ((k + 0.5) / (st.n + 1)) * plotW;
        const bh = (v / yMax) * plotH;
        const inRange = k >= ia && k <= ib;
        svgBody += `<rect x="${cx - bw / 2}" y="${padT + plotH - bh}" width="${bw}" height="${bh}" fill="${inRange ? 'var(--accent)' : 'var(--muted)'}" fill-opacity="${inRange ? '0.8' : '0.32'}" rx="2"/>`;
      });
    } else if (d === 'pois') {
      xMin = 0; xMax = Math.max(15, Math.ceil(st.lam + 4 * Math.sqrt(st.lam)));
      const ia = Math.ceil(Math.min(st.a, st.b));
      const ib = Math.floor(Math.max(st.a, st.b));
      prob = Math.max(0, S.poissonCdf(ib, st.lam) - S.poissonCdf(ia - 1, st.lam));
      exStr = `\\lambda = ${fmt(st.lam, 2)}`;
      dxStr = `\\lambda = ${fmt(st.lam, 2)}`;
      formulaStr = `P(X=k)=\\frac{${fmt(st.lam, 1)}^k}{k!}e^{-${fmt(st.lam, 1)}}`;
      const vals = Array.from({ length: xMax + 1 }, (_, k) =>
        st.mode === 'cdf' ? S.poissonCdf(k, st.lam) : S.poissonPmf(k, st.lam)
      );
      const yMax = Math.max(0.05, ...vals) * 1.15;
      const bw = Math.max(4, (plotW / (xMax + 1)) * 0.65);
      vals.forEach((v, k) => {
        const cx = padL + ((k + 0.5) / (xMax + 1)) * plotW;
        const bh = (v / yMax) * plotH;
        const inRange = k >= ia && k <= ib;
        svgBody += `<rect x="${cx - bw / 2}" y="${padT + plotH - bh}" width="${bw}" height="${bh}" fill="${inRange ? 'var(--accent)' : 'var(--muted)'}" fill-opacity="${inRange ? '0.8' : '0.32'}" rx="2"/>`;
      });
    } else {
      let pdfFn, cdfFn;
      if (d === 'exp') {
        xMin = 0; xMax = Math.max(5, 6 * st.expTheta);
        pdfFn = (x) => S.expPdf(x, 1 / st.expTheta);
        cdfFn = (x) => S.expCdf(x, 1 / st.expTheta);
        exStr = `\\theta = ${fmt(st.expTheta, 3)}`;
        dxStr = `\\theta^2 = ${fmt(st.expTheta * st.expTheta, 3)}`;
        formulaStr = `f(x)=\\frac{1}{\\theta}e^{-x/\\theta}\\ (x>0)`;
      } else if (d === 'norm') {
        xMin = st.mu - 4 * st.sigma; xMax = st.mu + 4 * st.sigma;
        pdfFn = (x) => S.normPdf((x - st.mu) / st.sigma) / st.sigma;
        cdfFn = (x) => S.normCdf((x - st.mu) / st.sigma);
        exStr = `\\mu = ${fmt(st.mu, 2)}`;
        dxStr = `\\sigma^2 = ${fmt(st.sigma * st.sigma, 2)}`;
        formulaStr = `X \\sim N(${fmt(st.mu, 1)}, ${fmt(st.sigma, 1)}^2)`;
      } else if (d === 'chi2') {
        xMin = 0; xMax = Math.max(15, st.df + 4 * Math.sqrt(2 * st.df));
        pdfFn = (x) => S.chi2Pdf(x, st.df);
        cdfFn = (x) => S.chi2Cdf(x, st.df);
        exStr = `n = ${st.df}`;
        dxStr = `2n = ${2 * st.df}`;
        formulaStr = `X \\sim \\chi^2(${st.df})`;
      } else if (d === 't') {
        xMin = -5; xMax = 5;
        pdfFn = (x) => S.tPdf(x, st.df);
        cdfFn = (x) => S.tCdf(x, st.df);
        exStr = st.df > 1 ? '0' : '\\text{不存在}';
        dxStr = st.df > 2 ? `\\frac{n}{n-2}=${fmt(st.df / (st.df - 2), 3)}` : '\\text{不存在}';
        formulaStr = `t=\\frac{X}{\\sqrt{Y/n}}\\sim t(${st.df})`;
      } else {
        xMin = 0; xMax = 6;
        pdfFn = (x) => S.fPdf(x, st.d1, st.d2);
        cdfFn = (x) => S.fCdf(x, st.d1, st.d2);
        exStr = st.d2 > 2 ? `\\frac{n_2}{n_2-2}=${fmt(st.d2 / (st.d2 - 2), 3)}` : '\\text{不存在}';
        dxStr = st.d2 > 4 ? fmt((2 * st.d2 * st.d2 * (st.d1 + st.d2 - 2)) / (st.d1 * (st.d2 - 2) ** 2 * (st.d2 - 4)), 3) : '\\text{不存在}';
        formulaStr = `F=\\frac{U/n_1}{V/n_2}\\sim F(${st.d1}, ${st.d2})`;
      }

      const lo = Math.min(st.a, st.b);
      const hi = Math.max(st.a, st.b);
      prob = Math.max(0, cdfFn(hi) - cdfFn(lo));

      const N = 160;
      const pts = [];
      let yMax = 0.05;
      for (let i = 0; i <= N; i++) {
        const x = xMin + (i / N) * (xMax - xMin);
        const y = st.mode === 'cdf' ? cdfFn(x) : pdfFn(x);
        const cy = Number.isFinite(y) ? Math.min(y, 2.5) : 0;
        if (cy > yMax) yMax = cy;
        pts.push([x, cy]);
      }
      yMax *= 1.12;
      const mapX = (x) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
      const mapY = (y) => padT + plotH - (y / yMax) * plotH;

      if (st.mode === 'pdf') {
        const areaPts = pts.filter(([x]) => x >= lo && x <= hi);
        if (areaPts.length >= 2) {
          const dArea = `M ${mapX(areaPts[0][0]).toFixed(1)} ${(padT + plotH).toFixed(1)} ` +
            areaPts.map(([x, y]) => `L ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`).join(' ') +
            ` L ${mapX(areaPts[areaPts.length - 1][0]).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
          svgBody += `<path d="${dArea}" fill="var(--accent)" fill-opacity="0.28"/>`;
        }
      }
      const dLine = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`).join(' ');
      svgBody += `<path d="${dLine}" fill="none" stroke="var(--accent)" stroke-width="2.2"/>`;
    }

    // Axes
    svgBody += `
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="var(--muted)" stroke-width="1"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--muted)" stroke-width="1"/>
      <text x="${padL}" y="${H - 8}" font-size="10.5" fill="var(--muted)">${fmt(xMin, 1)}</text>
      <text x="${W - padR}" y="${H - 8}" font-size="10.5" fill="var(--muted)" text-anchor="end">${fmt(xMax, 1)}</text>
      <text x="${padL + plotW / 2}" y="${H - 8}" font-size="10.5" fill="var(--muted)" text-anchor="middle">${fmt((xMin + xMax) / 2, 1)}</text>
    `;

    const paramControls = (() => {
      if (d === 'binom') return `
        <div class="viz-slider-row"><label><span>试验次数 $n$</span><span>${st.n}</span></label><input type="range" min="2" max="40" step="1" value="${st.n}" data-p="n"></div>
        <div class="viz-slider-row"><label><span>成功概率 $p$</span><span>${fmt(st.p, 2)}</span></label><input type="range" min="0.05" max="0.95" step="0.05" value="${st.p}" data-p="p"></div>`;
      if (d === 'pois') return `<div class="viz-slider-row"><label><span>强度参数 $\\lambda$</span><span>${fmt(st.lam, 1)}</span></label><input type="range" min="0.5" max="15" step="0.5" value="${st.lam}" data-p="lam"></div>`;
      if (d === 'exp') return `<div class="viz-slider-row"><label><span>尺度参数 $\\theta$</span><span>${fmt(st.expTheta, 2)}</span></label><input type="range" min="0.2" max="3" step="0.1" value="${st.expTheta}" data-p="expTheta"></div>`;
      if (d === 'norm') return `
        <div class="viz-slider-row"><label><span>均值 $\\mu$</span><span>${fmt(st.mu, 1)}</span></label><input type="range" min="-3" max="3" step="0.5" value="${st.mu}" data-p="mu"></div>
        <div class="viz-slider-row"><label><span>标准差 $\\sigma$</span><span>${fmt(st.sigma, 1)}</span></label><input type="range" min="0.5" max="3" step="0.1" value="${st.sigma}" data-p="sigma"></div>`;
      if (d === 'chi2' || d === 't') return `<div class="viz-slider-row"><label><span>自由度 $n$</span><span>${st.df}</span></label><input type="range" min="1" max="30" step="1" value="${st.df}" data-p="df"></div>`;
      return `
        <div class="viz-slider-row"><label><span>分子自由度 $n_1$</span><span>${st.d1}</span></label><input type="range" min="1" max="30" step="1" value="${st.d1}" data-p="d1"></div>
        <div class="viz-slider-row"><label><span>分母自由度 $n_2$</span><span>${st.d2}</span></label><input type="range" min="1" max="40" step="1" value="${st.d2}" data-p="d2"></div>`;
    })();

    const distTabs = [
      ['binom', 'b(n,p)'], ['pois', 'π(λ)'], ['exp', '指数(θ)'], ['norm', 'N(μ,σ²)'],
      ['chi2', 'χ²(n)'], ['t', 't(n)'], ['f', 'F(n₁,n₂)'],
    ];
    container.innerHTML = `
      <div class="chip-rail" style="margin-bottom:10px;">
        ${distTabs.map(([k, lbl]) => `<button type="button" class="chip-btn ${d === k ? 'active' : ''}" data-dist="${k}">${lbl}</button>`).join('')}
        <button type="button" class="chip-btn ${st.mode === 'pdf' ? 'active' : ''}" style="margin-left:auto;" data-dmode="pdf">${isDiscrete ? 'PMF 分布律' : 'PDF 密度'}</button>
        <button type="button" class="chip-btn ${st.mode === 'cdf' ? 'active' : ''}" data-dmode="cdf">CDF 分布函数</button>
      </div>
      <div class="viz-controls-grid">
        ${paramControls}
        <div class="viz-slider-row"><label><span>区间左端 $a$</span><span>${fmt(st.a, 2)}</span></label><input type="range" min="${xMin}" max="${xMax}" step="${isDiscrete ? 1 : 0.1}" value="${st.a}" data-p="a"></div>
        <div class="viz-slider-row"><label><span>区间右端 $b$</span><span>${fmt(st.b, 2)}</span></label><input type="range" min="${xMin}" max="${xMax}" step="${isDiscrete ? 1 : 0.1}" value="${st.b}" data-p="b"></div>
      </div>
      <div class="viz-svg-box">
        <svg viewBox="0 0 ${W} ${H}" aria-label="概率分布图">${svgBody}</svg>
      </div>
      <div class="viz-readout">
        <div><strong>分布模型：</strong>$${formulaStr}$ &nbsp;|&nbsp; $E(X)=${exStr}$ &nbsp;|&nbsp; $D(X)=${dxStr}$</div>
        <div style="margin-top:4px;"><strong>区间概率：</strong>$P(${fmt(Math.min(st.a, st.b), isDiscrete ? 0 : 2)} \\le X \\le ${fmt(Math.max(st.a, st.b), isDiscrete ? 0 : 2)}) = \\mathbf{${fmt(prob, 5)}}$</div>
      </div>
    `;

    container.querySelectorAll('[data-dist]').forEach((b) => {
      b.addEventListener('click', () => { st.dist = b.dataset.dist; resetInterval(st.dist); render(); });
    });
    container.querySelectorAll('[data-dmode]').forEach((b) => {
      b.addEventListener('click', () => { st.mode = b.dataset.dmode; render(); });
    });
    container.querySelectorAll('[data-p]').forEach((inp) => {
      inp.addEventListener('input', () => { st[inp.dataset.p] = Number(inp.value); render(); });
    });
    renderMathIn(container);
  }
  render();
}

/* ==================== 3. 二维联合分布与积分域 ==================== */
function mountJoint2D(container) {
  const st = { preset: 'rect_sum', z: 1.2 };

  function render() {
    const p = st.preset;
    const z = st.z;
    const ox = 60, oy = 210, sc = 160; // (0,0) -> (60,210), (1,1) -> (220,50)
    const sx = (x) => ox + x * sc;
    const sy = (y) => oy - y * sc;
    let svg = `
      <line x1="35" y1="${oy}" x2="265" y2="${oy}" stroke="var(--muted)" stroke-width="1.2"/>
      <line x1="${ox}" y1="230" x2="${ox}" y2="25" stroke="var(--muted)" stroke-width="1.2"/>
      <text x="260" y="${oy + 14}" font-size="11" fill="var(--ink)">x</text>
      <text x="${ox - 12}" y="32" font-size="11" fill="var(--ink)">y</text>
    `;
    let formula = '', valText = '', zMin = 0, zMax = 2;

    if (p === 'rect_sum') {
      zMin = 0; zMax = 2;
      svg += `<rect x="${sx(0)}" y="${sy(1)}" width="${sc}" height="${sc}" fill="var(--surface-2)" stroke="var(--ink)" stroke-width="1.4"/>`;
      let poly = [];
      if (z <= 1) {
        poly = [[0, 0], [z, 0], [0, z]];
        formula = `0 < z \\le 1:\\quad f_Z(z)=\\int_0^z 1\\,dx = z,\\quad F_Z(z)=\\frac{z^2}{2}`;
        valText = `当前 $z=${fmt(z, 2)}$：三角形积分域，$F_Z(z)=${fmt(0.5 * z * z, 4)}$，$f_Z(z)=${fmt(z, 3)}$`;
      } else {
        poly = [[0, 0], [1, 0], [1, z - 1], [z - 1, 1], [0, 1]];
        formula = `1 < z < 2:\\quad f_Z(z)=\\int_{z-1}^1 1\\,dx = 2-z,\\quad F_Z(z)=1-\\frac{(2-z)^2}{2}`;
        valText = `当前 $z=${fmt(z, 2)}$：五边形积分域，$F_Z(z)=${fmt(1 - 0.5 * (2 - z) ** 2, 4)}$，$f_Z(z)=${fmt(2 - z, 3)}$`;
      }
      svg += `<polygon points="${poly.map(([x, y]) => `${sx(x)},${sy(y)}`).join(' ')}" fill="var(--accent)" fill-opacity="0.32" stroke="var(--accent)" stroke-width="2"/>`;
      svg += `<line x1="${sx(Math.max(0, z - 1))}" y1="${sy(Math.min(1, z))}" x2="${sx(Math.min(1, z))}" y2="${sy(Math.max(0, z - 1))}" stroke="var(--accent)" stroke-width="2.4" stroke-dasharray="4 3"/>`;
    } else if (p === 'tri_marg') {
      zMin = 0.05; zMax = 0.95;
      const x0 = Math.min(0.95, Math.max(0.05, z));
      svg += `<polygon points="${sx(0)},${sy(0)} ${sx(0)},${sy(1)} ${sx(1)},${sy(1)}" fill="var(--surface-2)" stroke="var(--ink)" stroke-width="1.4"/>`;
      svg += `<line x1="${sx(x0)}" y1="${sy(x0)}" x2="${sx(x0)}" y2="${sy(1)}" stroke="var(--accent)" stroke-width="3"/>`;
      svg += `<circle cx="${sx(x0)}" cy="${sy(x0)}" r="4" fill="var(--accent)"/><circle cx="${sx(x0)}" cy="${sy(1)}" r="4" fill="var(--accent)"/>`;
      formula = `D=\\{0<x<y<1\\},\\ f(x,y)=2:\\quad f_X(x)=\\int_x^1 2\\,dy = 2(1-x),\\quad f_{Y\\mid X}(y\\mid x)=\\frac{1}{1-x}\\ (x<y<1)`;
      valText = `固定 $x=${fmt(x0, 2)}$，竖直线穿入 $y=x$、穿出 $y=1$：$f_X(${fmt(x0, 2)})=${fmt(2 * (1 - x0), 3)}$`;
    } else if (p === 'disk') {
      zMin = 0.1; zMax = 1.0;
      const r = Math.min(1, Math.max(0.1, z));
      const cx = 145, cy = 130, R = 85;
      svg = `
        <line x1="35" y1="${cy}" x2="255" y2="${cy}" stroke="var(--muted)" stroke-width="1"/>
        <line x1="${cx}" y1="230" x2="${cx}" y2="30" stroke="var(--muted)" stroke-width="1"/>
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="var(--surface-2)" stroke="var(--ink)" stroke-width="1.4"/>
        <circle cx="${cx}" cy="${cy}" r="${(r * R).toFixed(1)}" fill="var(--accent)" fill-opacity="0.32" stroke="var(--accent)" stroke-width="2"/>
      `;
      formula = `D=\\{x^2+y^2\\le 1\\},\\ f(x,y)=\\frac{1}{\\pi}:\\quad P(X^2+Y^2\\le r^2)=r^2,\\quad f_X(x)=\\frac{2}{\\pi}\\sqrt{1-x^2}\\ (|x|\\le 1)`;
      valText = `当前半径 $r=${fmt(r, 2)}$：圆域概率 $P(R\\le ${fmt(r, 2)}) = r^2 = \\mathbf{${fmt(r * r, 4)}}$`;
    } else {
      zMin = 0; zMax = 1;
      const zm = Math.min(1, Math.max(0, z));
      svg += `<rect x="${sx(0)}" y="${sy(1)}" width="${sc}" height="${sc}" fill="var(--surface-2)" stroke="var(--ink)" stroke-width="1.4"/>`;
      svg += `<rect x="${sx(0)}" y="${sy(zm)}" width="${zm * sc}" height="${zm * sc}" fill="var(--accent)" fill-opacity="0.35" stroke="var(--accent)" stroke-width="2"/>`;
      formula = `X,Y\\overset{\\text{i.i.d.}}{\\sim}U(0,1):\\quad F_{\\max}(z)=z^2,\\ f_{\\max}(z)=2z;\\quad F_{\\min}(z)=1-(1-z)^2,\\ f_{\\min}(z)=2(1-z)`;
      valText = `当前 $z=${fmt(zm, 2)}$：$P(\\max\\le z)=${fmt(zm * zm, 4)}$，$P(\\min\\le z)=${fmt(1 - (1 - zm) ** 2, 4)}$`;
    }

    container.innerHTML = `
      <div class="chip-rail" style="margin-bottom:10px;">
        <button type="button" class="chip-btn ${p === 'rect_sum' ? 'active' : ''}" data-jp="rect_sum">矩形域 Z=X+Y 卷积</button>
        <button type="button" class="chip-btn ${p === 'tri_marg' ? 'active' : ''}" data-jp="tri_marg">三角域 0&lt;x&lt;y&lt;1 边缘</button>
        <button type="button" class="chip-btn ${p === 'disk' ? 'active' : ''}" data-jp="disk">单位圆域 x²+y²≤1</button>
        <button type="button" class="chip-btn ${p === 'minmax' ? 'active' : ''}" data-jp="minmax">独立均匀 max/min</button>
      </div>
      <div class="viz-slider-row" style="margin-bottom:10px;">
        <label><span>扫描参数 $z$（或 $x/r$）</span><span>${fmt(Math.min(zMax, Math.max(zMin, z)), 2)}</span></label>
        <input type="range" min="${zMin}" max="${zMax}" step="0.02" value="${Math.min(zMax, Math.max(zMin, z))}" data-jz>
      </div>
      <div class="viz-svg-box">
        <svg viewBox="0 0 300 245" style="max-width:340px;margin:0 auto;" aria-label="二维积分域">${svg}</svg>
      </div>
      <div class="viz-readout">
        <div class="prob-formula-box">$$${formula}$$</div>
        <div>${valText}</div>
      </div>
    `;

    container.querySelectorAll('[data-jp]').forEach((b) => {
      b.addEventListener('click', () => {
        st.preset = b.dataset.jp;
        st.z = st.preset === 'rect_sum' ? 1.2 : 0.6;
        render();
      });
    });
    container.querySelector('[data-jz]')?.addEventListener('input', (e) => {
      st.z = Number(e.target.value);
      render();
    });
    renderMathIn(container);
  }
  render();
}

/* ==================== 4. 大数定律与中心极限定理 ==================== */
function mountCltLln(container) {
  const st = { parent: 'exp', n: 30, samples: [] };

  function drawOne(parent) {
    const u = Math.random();
    if (parent === 'unif') return u;
    if (parent === 'exp') return -Math.log(Math.max(1e-12, 1 - u));
    return u < 0.2 ? 1 : 0; // b(1, 0.2)
  }
  function parentStats(parent) {
    if (parent === 'unif') return { mu: 0.5, sigma: Math.sqrt(1 / 12), name: 'U(0,1)' };
    if (parent === 'exp') return { mu: 1.0, sigma: 1.0, name: '指数 θ=1' };
    return { mu: 0.2, sigma: 0.4, name: 'b(1, 0.2)' };
  }
  function resample(count = 500) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      let s = 0;
      for (let j = 0; j < st.n; j++) s += drawOne(st.parent);
      arr.push(s / st.n);
    }
    st.samples = arr;
  }
  resample(500);

  function render() {
    const { mu, sigma, name } = parentStats(st.parent);
    const se = sigma / Math.sqrt(st.n);
    const xMin = mu - 4 * se;
    const xMax = mu + 4 * se;
    const bins = 24;
    const counts = new Array(bins).fill(0);
    const bwVal = (xMax - xMin) / bins;
    st.samples.forEach((v) => {
      const idx = Math.floor((v - xMin) / bwVal);
      if (idx >= 0 && idx < bins) counts[idx]++;
    });
    const densities = counts.map((c) => c / (st.samples.length * bwVal));
    const normPeak = S.normPdf(0) / se;
    const yMax = Math.max(normPeak, ...densities, 0.1) * 1.15;

    const W = 560, H = 230, padL = 46, padR = 18, padT = 20, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const mapX = (x) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
    const mapY = (y) => padT + plotH - (y / yMax) * plotH;

    let svg = '';
    densities.forEach((d, i) => {
      const bx = padL + (i / bins) * plotW;
      const bw = (plotW / bins) - 1;
      const bh = (d / yMax) * plotH;
      svg += `<rect x="${bx}" y="${padT + plotH - bh}" width="${Math.max(1, bw)}" height="${bh}" fill="var(--muted)" fill-opacity="0.35" stroke="var(--border)" stroke-width="0.6"/>`;
    });
    const pts = [];
    for (let i = 0; i <= 120; i++) {
      const x = xMin + (i / 120) * (xMax - xMin);
      const y = S.normPdf((x - mu) / se) / se;
      pts.push(`${i === 0 ? 'M' : 'L'} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`);
    }
    svg += `<path d="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.4"/>`;
    // Axes, mean reference line, and ticks
    const tickVals = [xMin, mu - 2 * se, mu, mu + 2 * se, xMax];
    const xTicksSvg = tickVals.map((tv, idx) => {
      const tx = mapX(tv);
      const anchor = idx === 0 ? 'start' : (idx === tickVals.length - 1 ? 'end' : 'middle');
      const lbl = idx === 2 ? `μ=${fmt(tv, 2)}` : fmt(tv, 2);
      return `<line x1="${tx.toFixed(1)}" y1="${padT + plotH}" x2="${tx.toFixed(1)}" y2="${padT + plotH + 4}" stroke="var(--muted)" stroke-width="1"/>
        <text x="${tx.toFixed(1)}" y="${padT + plotH + 16}" font-size="10" fill="${idx === 2 ? 'var(--ink)' : 'var(--muted)'}" font-weight="${idx === 2 ? '600' : '400'}" text-anchor="${anchor}">${lbl}</text>`;
    }).join('');
    svg += `
      <line x1="${mapX(mu).toFixed(1)}" y1="${padT}" x2="${mapX(mu).toFixed(1)}" y2="${padT + plotH}" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 3" opacity="0.6"/>
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="var(--muted)" stroke-width="1"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--muted)" stroke-width="1"/>
      <text x="${padL - 6}" y="${padT + 8}" font-size="9.5" fill="var(--muted)" text-anchor="end">${fmt(yMax, 1)}</text>
      <text x="${padL - 6}" y="${padT + plotH}" font-size="9.5" fill="var(--muted)" text-anchor="end">0</text>
      <text x="${padL + 6}" y="${padT + 10}" font-size="10" fill="var(--muted)">密度</text>
      <text x="${W - padR}" y="${padT + 10}" font-size="10" fill="var(--accent)" text-anchor="end">红线 = 正态包络 N(μ, σ²/n)</text>
      ${xTicksSvg}
      <text x="${padL + plotW / 2}" y="${H - 3}" font-size="10" fill="var(--muted)" text-anchor="middle">样本均值 X̄_n</text>
    `;

    const empMean = st.samples.reduce((a, b) => a + b, 0) / st.samples.length;
    const empSd = Math.sqrt(st.samples.reduce((a, b) => a + (b - empMean) ** 2, 0) / st.samples.length);
    const chebBound = 1 - 1 / 4; // |Xbar - mu| < 2*se => >= 1 - 1/4 = 0.75
    const cltProb = 2 * S.normCdf(2) - 1; // 0.9545

    container.innerHTML = `
      <div class="chip-rail" style="margin-bottom:10px;">
        <button type="button" class="chip-btn ${st.parent === 'unif' ? 'active' : ''}" data-cp="unif">均匀 U(0,1)</button>
        <button type="button" class="chip-btn ${st.parent === 'exp' ? 'active' : ''}" data-cp="exp">指数 θ=1（右偏）</button>
        <button type="button" class="chip-btn ${st.parent === 'bern' ? 'active' : ''}" data-cp="bern">两点 b(1,0.2)（强偏）</button>
        <button type="button" class="btn btn-primary" style="margin-left:auto;" data-credraw>重新抽样 500 组</button>
      </div>
      <div class="chip-rail" style="margin-bottom:10px;">
        <span style="font-size:12px;color:var(--muted);">样本量 $n$：</span>
        ${[1, 2, 5, 10, 30, 50, 100].map((nv) => `<button type="button" class="chip-btn ${st.n === nv ? 'active' : ''}" data-cn="${nv}">n=${nv}</button>`).join('')}
      </div>
      <div class="viz-svg-box">
        <svg viewBox="0 0 ${W} ${H}" aria-label="中心极限定理抽样分布">${svg}</svg>
      </div>
      <div class="viz-readout">
        <div><strong>母体 ${name}：</strong>理论 $\\mu=${fmt(mu, 3)},\\ \\sigma/\\sqrt{n}=${fmt(se, 4)}$ &nbsp;|&nbsp; 500 组样本均值经验值：均值 <strong>${fmt(empMean, 4)}</strong>、标准差 <strong>${fmt(empSd, 4)}</strong></div>
        <div style="margin-top:4px;"><strong>切比雪夫 vs CLT 精度对比：</strong>对 $P(|\\bar{X}_n-\\mu|<2\\sigma/\\sqrt{n})$，切比雪夫仅保证 $\\ge ${fmt(chebBound, 2)}$，而 CLT 精确近似为 <strong>${fmt(cltProb, 4)}</strong>。</div>
      </div>
    `;
    container.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => { st.parent = b.dataset.cp; resample(500); render(); }));
    container.querySelectorAll('[data-cn]').forEach((b) => b.addEventListener('click', () => { st.n = Number(b.dataset.cn); resample(500); render(); }));
    container.querySelector('[data-credraw]')?.addEventListener('click', () => { resample(500); render(); });
    renderMathIn(container);
  }
  render();
}

/* ==================== 5. 置信区间与假设检验两类错误 ==================== */
function mountCiHypo(container) {
  const st = { mode: 'hypo', alpha: 0.05, n: 16, delta: 0.6, twoSided: false, ciSeed: 1 };

  function render() {
    const W = 560, H = 225, padL = 36, padR = 16, padT = 20, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;

    if (st.mode === 'hypo') {
      const shift = st.delta * Math.sqrt(st.n); // non-centrality in Z units
      const zCrit = st.twoSided ? S.zUpper(st.alpha / 2) : S.zUpper(st.alpha);
      const beta = st.twoSided
        ? Math.max(0, S.normCdf(zCrit - shift) - S.normCdf(-zCrit - shift))
        : S.normCdf(zCrit - shift);
      const power = 1 - beta;

      const xMin = -3.8, xMax = Math.max(4.5, shift + 3.8);
      const yMax = 0.46;
      const mapX = (x) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
      const mapY = (y) => padT + plotH - (y / yMax) * plotH;

      const N = 160;
      const h0Pts = [], h1Pts = [];
      for (let i = 0; i <= N; i++) {
        const x = xMin + (i / N) * (xMax - xMin);
        h0Pts.push([x, S.normPdf(x)]);
        h1Pts.push([x, S.normPdf(x - shift)]);
      }

      const areaPath = (pts, pred) => {
        const sub = pts.filter(([x]) => pred(x));
        if (sub.length < 2) return '';
        return `M ${mapX(sub[0][0]).toFixed(1)} ${(padT + plotH).toFixed(1)} ` +
          sub.map(([x, y]) => `L ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`).join(' ') +
          ` L ${mapX(sub[sub.length - 1][0]).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
      };

      const alphaRight = areaPath(h0Pts, (x) => x >= zCrit);
      const alphaLeft = st.twoSided ? areaPath(h0Pts, (x) => x <= -zCrit) : '';
      const betaArea = areaPath(h1Pts, (x) => (st.twoSided ? (x >= -zCrit && x <= zCrit) : x <= zCrit));

      const line0 = h0Pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`).join(' ');
      const line1 = h1Pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`).join(' ');

      const svg = `
        <path d="${betaArea}" fill="#f59e0b" fill-opacity="0.28"/>
        <path d="${alphaRight}" fill="var(--accent)" fill-opacity="0.45"/>
        ${alphaLeft ? `<path d="${alphaLeft}" fill="var(--accent)" fill-opacity="0.45"/>` : ''}
        <path d="${line0}" fill="none" stroke="var(--ink)" stroke-width="2"/>
        <path d="${line1}" fill="none" stroke="#d97706" stroke-width="2" stroke-dasharray="5 3"/>
        <line x1="${mapX(zCrit).toFixed(1)}" y1="${padT}" x2="${mapX(zCrit).toFixed(1)}" y2="${padT + plotH}" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="3 2"/>
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="var(--muted)"/>
        <text x="${mapX(0)}" y="${padT + 10}" font-size="11" fill="var(--ink)" text-anchor="middle">H₀</text>
        <text x="${mapX(shift)}" y="${padT + 10}" font-size="11" fill="#d97706" text-anchor="middle">H₁</text>
        <text x="${mapX(zCrit)}" y="${H - 8}" font-size="10.5" fill="var(--accent)" text-anchor="middle">z=${fmt(zCrit, 2)}</text>
      `;

      container.innerHTML = `
        <div class="chip-rail" style="margin-bottom:10px;">
          <button type="button" class="chip-btn active" data-cmode="hypo">假设检验两类错误 (α vs β)</button>
          <button type="button" class="chip-btn" data-cmode="ci">20 次抽样置信区间覆盖率</button>
          <button type="button" class="chip-btn ${!st.twoSided ? 'active' : ''}" style="margin-left:auto;" data-csided="0">单侧检验</button>
          <button type="button" class="chip-btn ${st.twoSided ? 'active' : ''}" data-csided="1">双侧检验</button>
        </div>
        <div class="viz-controls-grid">
          <div class="viz-slider-row"><label><span>显著性水平 $\\alpha$</span><span>${st.alpha}</span></label>
            <div class="chip-rail">${[0.10, 0.05, 0.01].map((a) => `<button type="button" class="chip-btn ${st.alpha === a ? 'active' : ''}" data-calpha="${a}">${a}</button>`).join('')}</div>
          </div>
          <div class="viz-slider-row"><label><span>样本量 $n$</span><span>${st.n}</span></label><input type="range" min="4" max="64" step="4" value="${st.n}" data-cn></div>
          <div class="viz-slider-row"><label><span>效应偏移 $\\delta=(\\mu_1-\\mu_0)/\\sigma$</span><span>${fmt(st.delta, 2)}</span></label><input type="range" min="0.1" max="1.5" step="0.05" value="${st.delta}" data-cdelta></div>
        </div>
        <div class="viz-svg-box"><svg viewBox="0 0 ${W} ${H}" aria-label="假设检验两类错误">${svg}</svg></div>
        <div class="viz-readout">
          <div><strong>第一类错误（弃真，红阴影）：</strong>$\\alpha = \\mathbf{${fmt(st.alpha, 3)}}$ &nbsp;|&nbsp; <strong>第二类错误（取伪，橙阴影）：</strong>$\\beta = \\mathbf{${fmt(beta, 4)}}$ &nbsp;|&nbsp; <strong>检验功效：</strong>$1-\\beta = \\mathbf{${fmt(power, 4)}}$</div>
          <div style="margin-top:4px;">规律：固定 $n$ 时减小 $\\alpha$ 会使 $\\beta$ 增大；<strong>同时减小 $\\alpha$ 和 $\\beta$ 的唯一办法是增大样本量 $n$</strong>。</div>
        </div>
      `;
    } else {
      const zCrit = S.zUpper(st.alpha / 2);
      const half = zCrit / Math.sqrt(st.n);
      let covered = 0;
      const mapX = (x) => padL + ((x + 1.5) / 3.0) * plotW;
      let svg = `<line x1="${mapX(0)}" y1="${padT}" x2="${mapX(0)}" y2="${padT + plotH}" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="4 3"/>
        <text x="${mapX(0)}" y="14" font-size="11" fill="var(--ink)" text-anchor="middle">真值 μ=0</text>`;
      for (let i = 0; i < 20; i++) {
        // Box-Muller
        const u1 = Math.max(1e-12, Math.random()), u2 = Math.random();
        const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        const xbar = z0 / Math.sqrt(st.n);
        const lo = xbar - half, hi = xbar + half;
        const ok = lo <= 0 && hi >= 0;
        if (ok) covered++;
        const y = padT + 6 + i * ((plotH - 12) / 19);
        const col = ok ? '#16a34a' : 'var(--accent)';
        svg += `<line x1="${mapX(lo).toFixed(1)}" y1="${y.toFixed(1)}" x2="${mapX(hi).toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="2.2"/>
          <circle cx="${mapX(xbar).toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" fill="${col}"/>`;
      }
      container.innerHTML = `
        <div class="chip-rail" style="margin-bottom:10px;">
          <button type="button" class="chip-btn" data-cmode="hypo">假设检验两类错误 (α vs β)</button>
          <button type="button" class="chip-btn active" data-cmode="ci">20 次抽样置信区间覆盖率</button>
          <button type="button" class="btn btn-primary" style="margin-left:auto;" data-credraw>重新抽样 20 组</button>
        </div>
        <div class="viz-controls-grid">
          <div class="viz-slider-row"><label><span>置信水平 $1-\\alpha$</span><span>${Math.round((1 - st.alpha) * 100)}%</span></label>
            <div class="chip-rail">${[0.10, 0.05, 0.01].map((a) => `<button type="button" class="chip-btn ${st.alpha === a ? 'active' : ''}" data-calpha="${a}">${Math.round((1 - a) * 100)}%</button>`).join('')}</div>
          </div>
          <div class="viz-slider-row"><label><span>样本量 $n$</span><span>${st.n}</span></label><input type="range" min="4" max="64" step="4" value="${st.n}" data-cn></div>
        </div>
        <div class="viz-svg-box"><svg viewBox="0 0 ${W} ${H}" aria-label="置信区间覆盖率">${svg}</svg></div>
        <div class="viz-readout">
          <div>本次 20 条随机区间中，<strong>${covered} / 20（${covered * 5}%）</strong> 覆盖真值 $\\mu$（理论置信水平 ${Math.round((1 - st.alpha) * 100)}%）。区间是随机的，参数 $\\mu$ 是固定常数！</div>
        </div>
      `;
    }

    container.querySelectorAll('[data-cmode]').forEach((b) => b.addEventListener('click', () => { st.mode = b.dataset.cmode; render(); }));
    container.querySelectorAll('[data-csided]').forEach((b) => b.addEventListener('click', () => { st.twoSided = b.dataset.csided === '1'; render(); }));
    container.querySelectorAll('[data-calpha]').forEach((b) => b.addEventListener('click', () => { st.alpha = Number(b.dataset.calpha); render(); }));
    container.querySelector('[data-cn]')?.addEventListener('input', (e) => { st.n = Number(e.target.value); render(); });
    container.querySelector('[data-cdelta]')?.addEventListener('input', (e) => { st.delta = Number(e.target.value); render(); });
    container.querySelector('[data-credraw]')?.addEventListener('click', () => { st.ciSeed++; render(); });
    renderMathIn(container);
  }
  render();
}

/* ==================== 6. 离线统计分布查表与分位数计算器 ==================== */
function mountStatTables(container) {
  const st = {
    dist: 'norm', // norm | t | chi2 | f
    view: 'calc', // calc | grid
    xVal: 1.96,
    alpha: 0.025,
    df: 15,
    d1: 6,
    d2: 15,
  };

  function render() {
    const d = st.dist;
    let cdfVal = 0, upperProb = 0, upperQuant = 0, quantLabel = '';
    if (d === 'norm') {
      cdfVal = S.normCdf(st.xVal);
      upperProb = 1 - cdfVal;
      upperQuant = S.zUpper(st.alpha);
      quantLabel = `z_{${st.alpha}}`;
    } else if (d === 't') {
      cdfVal = S.tCdf(st.xVal, st.df);
      upperProb = 1 - cdfVal;
      upperQuant = S.tUpper(st.alpha, st.df);
      quantLabel = `t_{${st.alpha}}(${st.df})`;
    } else if (d === 'chi2') {
      cdfVal = S.chi2Cdf(st.xVal, st.df);
      upperProb = 1 - cdfVal;
      upperQuant = S.chi2Upper(st.alpha, st.df);
      quantLabel = `\\chi^2_{${st.alpha}}(${st.df})`;
    } else {
      cdfVal = S.fCdf(st.xVal, st.d1, st.d2);
      upperProb = 1 - cdfVal;
      upperQuant = S.fUpper(st.alpha, st.d1, st.d2);
      quantLabel = `F_{${st.alpha}}(${st.d1}, ${st.d2})`;
    }

    let bodyHtml = '';
    if (st.view === 'calc') {
      const dfInputs = d === 'norm' ? '' : (d === 'f' ? `
        <div class="viz-slider-row"><label><span>分子自由度 $n_1$</span><input type="number" min="1" max="500" value="${st.d1}" data-st="d1" style="width:70px;padding:3px 6px;"></label></div>
        <div class="viz-slider-row"><label><span>分母自由度 $n_2$</span><input type="number" min="1" max="500" value="${st.d2}" data-st="d2" style="width:70px;padding:3px 6px;"></label></div>
      ` : `
        <div class="viz-slider-row"><label><span>自由度 $n$</span><input type="number" min="1" max="500" value="${st.df}" data-st="df" style="width:70px;padding:3px 6px;"></label></div>
      `);

      bodyHtml = `
        <div class="viz-controls-grid">
          ${dfInputs}
          <div class="viz-slider-row">
            <label><span>输入临界值 $x$（求概率）</span><input type="number" step="0.01" value="${st.xVal}" data-st="xVal" style="width:86px;padding:3px 6px;"></label>
          </div>
          <div class="viz-slider-row">
            <label><span>输入上侧概率 $\\alpha$（求分位数）</span><input type="number" step="0.005" min="0.0001" max="0.9999" value="${st.alpha}" data-st="alpha" style="width:86px;padding:3px 6px;"></label>
          </div>
        </div>
        <div class="chip-rail" style="margin-bottom:10px;">
          <span style="font-size:12px;color:var(--muted);">常用上侧 $\\alpha$：</span>
          ${[0.10, 0.05, 0.025, 0.01, 0.005, 0.95, 0.975].map((a) => `
            <button type="button" class="chip-btn ${Math.abs(st.alpha - a) < 1e-6 ? 'active' : ''}" data-qa="${a}">${a}</button>
          `).join('')}
        </div>
        <div class="viz-readout">
          <div><strong>查分布函数（给定 $x=${st.xVal}$）：</strong>左侧 $F(x)=P(X\\le ${st.xVal}) = \\mathbf{${fmt(cdfVal, 6)}}$ &nbsp;|&nbsp; 右侧 $P(X > ${st.xVal}) = \\mathbf{${fmt(upperProb, 6)}}$</div>
          <div style="margin-top:6px;"><strong>查中文教材上侧分位点（$P(X > ${quantLabel}) = ${st.alpha}$）：</strong>
            <span style="font-size:1.15em;color:var(--accent);font-weight:700;">$${quantLabel} = ${fmt(upperQuant, 4)}$</span>
            <span style="font-size:12px;color:var(--muted);">（精确值 ${fmt(upperQuant, 6)}）</span>
          </div>
        </div>
      `;
    } else {
      // Textbook-style quick grid (click cell to copy)
      let tableHtml = '';
      if (d === 'norm') {
        const zs = [0, 0.5, 1.0, 1.28, 1.5, 1.64, 1.645, 1.96, 2.0, 2.326, 2.5, 2.576, 3.0];
        tableHtml = `<table class="stat-table"><thead><tr><th>$z$</th><th>$\\Phi(z)=P(Z\\le z)$</th><th>上侧 $P(Z>z)$</th><th>双侧 $P(|Z|>z)$</th></tr></thead><tbody>` +
          zs.map((z) => {
            const p = S.normCdf(z);
            return `<tr><td><strong>${z}</strong></td><td class="clickable-cell" data-copy="${fmt(p, 4)}">${fmt(p, 4)}</td><td class="clickable-cell" data-copy="${fmt(1 - p, 4)}">${fmt(1 - p, 4)}</td><td class="clickable-cell" data-copy="${fmt(2 * (1 - p), 4)}">${fmt(2 * (1 - p), 4)}</td></tr>`;
          }).join('') + `</tbody></table>`;
      } else if (d === 't') {
        const alphas = [0.10, 0.05, 0.025, 0.01, 0.005];
        const dfs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 16, 20, 24, 25, 30, 40, 60, 120];
        tableHtml = `<table class="stat-table"><thead><tr><th>$n \\backslash \\alpha$</th>${alphas.map((a) => `<th>${a}</th>`).join('')}</tr></thead><tbody>` +
          dfs.map((n) => `<tr><th>${n}</th>${alphas.map((a) => {
            const v = fmt(S.tUpper(a, n), 4);
            return `<td class="clickable-cell" data-copy="${v}">${v}</td>`;
          }).join('')}</tr>`).join('') + `</tbody></table>`;
      } else if (d === 'chi2') {
        const alphas = [0.995, 0.99, 0.975, 0.95, 0.10, 0.05, 0.025, 0.01, 0.005];
        const dfs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 20, 24, 25, 30, 40];
        tableHtml = `<table class="stat-table"><thead><tr><th>$n \\backslash \\alpha$</th>${alphas.map((a) => `<th>${a}</th>`).join('')}</tr></thead><tbody>` +
          dfs.map((n) => `<tr><th>${n}</th>${alphas.map((a) => {
            const v = fmt(S.chi2Upper(a, n), 3);
            return `<td class="clickable-cell" data-copy="${v}">${v}</td>`;
          }).join('')}</tr>`).join('') + `</tbody></table>`;
      } else {
        const d1s = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24];
        const d2s = [2, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30, 60];
        tableHtml = `<div style="font-size:12px;color:var(--muted);margin-bottom:6px;">当前附表 $\\alpha=${st.alpha}$（点击上方 α 芯片切换 0.05 / 0.025 / 0.01；点击单元格复制数值）</div>
          <div class="chip-rail" style="margin-bottom:8px;">${[0.10, 0.05, 0.025, 0.01].map((a) => `<button type="button" class="chip-btn ${Math.abs(st.alpha - a) < 1e-6 ? 'active' : ''}" data-qa="${a}">α=${a}</button>`).join('')}</div>` +
          `<table class="stat-table"><thead><tr><th>$n_2 \\backslash n_1$</th>${d1s.map((n1) => `<th>${n1}</th>`).join('')}</tr></thead><tbody>` +
          d2s.map((n2) => `<tr><th>${n2}</th>${d1s.map((n1) => {
            const v = fmt(S.fUpper(st.alpha, n1, n2), 2);
            return `<td class="clickable-cell" data-copy="${v}">${v}</td>`;
          }).join('')}</tr>`).join('') + `</tbody></table>`;
      }
      bodyHtml = `<div class="stat-table-wrap">${tableHtml}</div>`;
    }

    container.innerHTML = `
      <div class="chip-rail" style="margin-bottom:10px;">
        <button type="button" class="chip-btn ${d === 'norm' ? 'active' : ''}" data-sd="norm">标准正态 Z</button>
        <button type="button" class="chip-btn ${d === 't' ? 'active' : ''}" data-sd="t">t(n) 分布</button>
        <button type="button" class="chip-btn ${d === 'chi2' ? 'active' : ''}" data-sd="chi2">χ²(n) 分布</button>
        <button type="button" class="chip-btn ${d === 'f' ? 'active' : ''}" data-sd="f">F(n₁, n₂) 分布</button>
        <button type="button" class="chip-btn ${st.view === 'calc' ? 'active' : ''}" style="margin-left:auto;" data-sv="calc">双向精确计算器</button>
        <button type="button" class="chip-btn ${st.view === 'grid' ? 'active' : ''}" data-sv="grid">常用附表网格</button>
      </div>
      ${bodyHtml}
    `;

    container.querySelectorAll('[data-sd]').forEach((b) => b.addEventListener('click', () => {
      st.dist = b.dataset.sd;
      if (st.dist === 'norm') st.xVal = 1.96;
      else if (st.dist === 't') st.xVal = 2.1315;
      else if (st.dist === 'chi2') st.xVal = 18.307;
      else st.xVal = 3.4147;
      render();
    }));
    container.querySelectorAll('[data-sv]').forEach((b) => b.addEventListener('click', () => { st.view = b.dataset.sv; render(); }));
    container.querySelectorAll('[data-qa]').forEach((b) => b.addEventListener('click', () => { st.alpha = Number(b.dataset.qa); render(); }));
    container.querySelectorAll('[data-st]').forEach((inp) => inp.addEventListener('change', () => {
      const val = Number(inp.value);
      if (Number.isFinite(val)) { st[inp.dataset.st] = val; render(); }
    }));
    container.querySelectorAll('[data-copy]').forEach((td) => td.addEventListener('click', () => {
      const val = td.dataset.copy;
      navigator.clipboard?.writeText?.(val).catch(() => {});
      td.textContent = `${val} ✓`;
      setTimeout(() => { td.textContent = val; }, 700);
    }));
    renderMathIn(container);
  }
  render();
}

export function mountVisualizer(container, vizId) {
  if (!container) return;
  const meta = VISUALIZERS.find((v) => v.id === vizId);
  if (!meta) {
    container.innerHTML = `<div class="muted" style="padding:12px;">未找到图解模块：${escHtml(vizId)}</div>`;
    return;
  }
  if (vizId === 'v_bayes_tree') mountBayesTree(container);
  else if (vizId === 'v_distributions') mountDistributions(container);
  else if (vizId === 'v_joint_2d') mountJoint2D(container);
  else if (vizId === 'v_clt_lln') mountCltLln(container);
  else if (vizId === 'v_ci_hypo') mountCiHypo(container);
  else if (vizId === 'v_stat_tables') mountStatTables(container);
}
