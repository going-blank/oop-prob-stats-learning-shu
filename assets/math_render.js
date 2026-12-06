// assets/math_render.js
const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\.|[^$\\\n])+(?<!\s)\$)/g;

export function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderInlineMd(str) {
  const stash = [];
  const protectedText = String(str ?? '').replace(MATH_TOKEN_RE, (match) => {
    const idx = stash.length;
    stash.push(escHtml(match));
    return `\u0000MATH${idx}\u0000`;
  });

  const mdHtml = escHtml(protectedText)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');

  return mdHtml.replace(/\u0000MATH(\d+)\u0000/g, (_, idx) => stash[Number(idx)] ?? '');
}

const KATEX_OPTS = {
  delimiters: [
    { left: '$$', right: '$$', display: true },
    { left: '\\[', right: '\\]', display: true },
    { left: '$', right: '$', display: false },
    { left: '\\(', right: '\\)', display: false },
  ],
  ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option'],
  throwOnError: false,
  strict: 'ignore',
};

export function renderMathIn(el) {
  if (!el || typeof window === 'undefined' || typeof window.renderMathInElement !== 'function') return;
  try {
    window.renderMathInElement(el, KATEX_OPTS);
  } catch (err) {
    console.warn('[KaTeX] renderMathIn failed:', err);
  }
}
