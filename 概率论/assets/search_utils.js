const SAFE_HTML_TAG_RE = /<\/?(?:b|i|em|strong|span|div|p|br|code|pre|sub|sup|ul|ol|li|table|thead|tbody|tr|td|th|mark|a|small|hr)\b[^>]*>/gi;

const DIGIT_TO_ZH = {
  '1': '一', '2': '二', '3': '三', '4': '四',
  '5': '五', '6': '六', '7': '七', '8': '八', '9': '九',
};

const SYNONYM_GROUPS = [
  ['卡方分布', 'χ2分布', 'chi2分布', '卡方'],
  ['卡方检验', 'χ2检验', '拟合检验', '拟合优度检验'],
  ['卡方', 'χ2', 'chi2'],
  ['极大似然估计', '最大似然估计', 'mle'],
  ['极大似然', '最大似然', 'mle'],
  ['t分布', '学生氏分布'],
  ['01分布', '两点分布', '伯努利分布'],
  ['u检验', 'z检验'],
  ['泊松分布', 'poisson分布'],
  ['正态分布', '高斯分布'],
  ['数学期望', '期望'],
  ['无偏估计', '无偏性'],
  ['大数定律', '大数定理'],
];

const RELATED_EXPANSIONS = {
  't分布': ['t(n)', 't(n1)', 't(3)', 't检验', '单侧t检验', '双侧t检验', '附表4'],
  'f分布': ['f(m,n)', 'f检验', '附表6'],
  '卡方分布': ['卡方检验', 'χ2(n)', '附表5', '方差置信区间'],
  '卡方': ['附表5', '方差置信区间', '拟合检验'],
  '正态分布': ['标准正态', 'n(0,1)', '附表2'],
  '泊松分布': ['附表3'],
};

export function stripSafeHtml(raw) {
  return String(raw ?? '')
    .replace(SAFE_HTML_TAG_RE, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

export function toHalfWidth(raw) {
  return String(raw ?? '').replace(/[\uFF01-\uFF5E\u3000]/g, (ch) => {
    const code = ch.charCodeAt(0);
    if (code === 0x3000) return ' ';
    return String.fromCharCode(code - 0xFEE0);
  });
}

export function normalizeSearchCore(raw) {
  let s = toHalfWidth(stripSafeHtml(raw)).toLowerCase();
  // Unwrap common LaTeX wrappers
  s = s.replace(/\\(?:mathrm|text|mathbf|boldsymbol|operatorname|mathcal|mathbb)\{([^{}]*)\}/g, '$1');
  // Normalize chi-square / Greek symbols
  s = s
    .replace(/\\chi\s*\^\s*\{?\s*2\s*\}?/g, '卡方')
    .replace(/χ\s*[²2]/g, '卡方')
    .replace(/chi\s*\^?\s*2/g, '卡方')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\theta/g, 'θ')
    .replace(/\\rho/g, 'ρ')
    .replace(/\\phi|\\varphi/g, 'φ')
    .replace(/\\bar\{x\}/g, 'xbar')
    .replace(/\\sim/g, '~');
  // Normalize Chinese chapter numbers: 第1章 -> 第一章
  s = s.replace(/第([1-9])章/g, (_, d) => `第${DIGIT_TO_ZH[d] || d}章`);
  // Normalize (0-1)分布 -> 01分布
  s = s.replace(/\(0\s*[-—–]\s*1\)/g, '01');
  // Strip $, spaces, dashes, underscores, middle dots
  s = s.replace(/[\$\s\-—–_·•,，。、；;：:]/g, '');
  return s;
}

export function buildSearchPlan(rawQuery) {
  const cleaned = toHalfWidth(String(rawQuery ?? '')).trim();
  if (!cleaned) return null;
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const directGroups = [];
  const relatedTerms = new Set();

  for (const tk of rawTokens) {
    const norm = normalizeSearchCore(tk);
    if (!norm) continue;
    const alts = new Set([norm]);
    for (const grp of SYNONYM_GROUPS) {
      const normGrp = grp.map((g) => normalizeSearchCore(g));
      if (normGrp.includes(norm)) {
        normGrp.forEach((g) => alts.add(g));
      }
    }
    directGroups.push(Array.from(alts));
    // Collect related expansions for single-token queries
    if (rawTokens.length === 1) {
      for (const alt of alts) {
        const rels = RELATED_EXPANSIONS[alt];
        if (rels) rels.forEach((r) => relatedTerms.add(normalizeSearchCore(r)));
      }
    }
  }

  if (!directGroups.length) return null;
  return {
    raw: cleaned,
    rawTokens,
    directGroups,
    relatedTerms: Array.from(relatedTerms),
  };
}

export function matchNormalizedText(normText, plan, { allowRelated = true } = {}) {
  if (!plan || !normText) return 0;
  const directOk = plan.directGroups.every((alts) => alts.some((a) => normText.includes(a)));
  if (directOk) return 1;
  if (allowRelated && plan.relatedTerms.length > 0) {
    if (plan.relatedTerms.some((r) => normText.includes(r))) return 2;
  }
  return 0;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFlexibleTokenPatterns(rawTokens) {
  const patterns = [];
  for (const rawTk of rawTokens) {
    const tk = toHalfWidth(rawTk).trim();
    if (!tk) continue;
    const norm = normalizeSearchCore(tk);
    // Special math-friendly patterns for high-frequency symbols
    if (norm === 't分布' || norm === '学生氏分布') {
      patterns.push('[\\$＄]?\\s*t\\s*[\\$＄]?\\s*[-—–]?\\s*分布', 't\\s*\\([^)]{1,12}\\)', 't\\s*检验');
      continue;
    }
    if (norm === 'f分布') {
      patterns.push('[\\$＄]?\\s*F\\s*[\\$＄]?\\s*[-—–]?\\s*分布', 'F\\s*\\([^)]{1,12}\\)', 'F\\s*检验');
      continue;
    }
    if (norm === '卡方' || norm === '卡方分布' || norm === 'χ2' || norm === 'χ2分布') {
      patterns.push('\\\\chi\\s*\\^\\s*\\{?\\s*2\\s*\\}?', 'χ\\s*[²2]', '卡方(?:分布|检验)?');
      continue;
    }
    if (norm === '极大似然' || norm === '最大似然' || norm === 'mle') {
      patterns.push('[极最]大似然(?:估计)?', 'MLE');
      continue;
    }
    // Generic flexible char-by-char pattern allowing $, full-width ＄, space, hyphen between chars
    const chars = Array.from(tk.replace(/[\$\s\-—–]+/g, ''));
    if (chars.length >= 2 && chars.length <= 16) {
      patterns.push(chars.map((c) => escapeRegExp(c)).join('[\\$＄\\s\\-—–]*'));
    } else if (chars.length === 1) {
      patterns.push(escapeRegExp(chars[0]));
    }
  }
  return patterns;
}

export function highlightSearchSnippet(text, rawQuery, escHtmlFn, maxLen = 180) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!rawQuery || !rawQuery.trim()) return escHtmlFn(clean.slice(0, maxLen));

  const plan = buildSearchPlan(rawQuery);
  const patterns = plan ? buildFlexibleTokenPatterns(plan.rawTokens) : [escapeRegExp(rawQuery.trim())];
  let idx = -1;
  let re = null;
  if (patterns.length) {
    try {
      re = new RegExp(`(${patterns.join('|')})`, 'gi');
      const m = re.exec(clean);
      if (m) idx = m.index;
      re.lastIndex = 0;
    } catch {
      re = null;
    }
  }
  if (idx < 0) {
    idx = clean.toLowerCase().indexOf(rawQuery.trim().toLowerCase());
  }
  const start = idx > 0 ? Math.max(0, idx - 45) : 0;
  const slice = clean.slice(start, start + maxLen);
  let escaped = escHtmlFn(slice);
  if (re) {
    try {
      const safeEscRe = new RegExp(`(${patterns.join('|')})`, 'gi');
      escaped = escaped.replace(safeEscRe, '<mark>$1</mark>');
    } catch {
      // keep escaped plain text
    }
  }
  return (start > 0 ? '...' : '') + escaped + (start + maxLen < clean.length ? '...' : '');
}
