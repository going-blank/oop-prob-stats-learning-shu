import { COURSE_CONFIG } from './course_config.js';

const STORAGE_ASK_AI_KEY = COURSE_CONFIG.storageKeys.askAiPrefs;
const LEGACY_ASK_AI_KEY = COURSE_CONFIG.storageKeys.askAiPrefs;

const GEMINI_WEB_URL = 'https://gemini.google.com/app';
const GEMINI_TAB_NAME = COURSE_CONFIG.geminiTabName;
// Open standard HTTPS URL in a reusable tab across all platforms (including Android).
// Avoid `intent://...package=com.google.android.apps.bard`: `apps.bard` is a thin launcher
// shell without a BROWSABLE ACTION_VIEW filter for `https://gemini.google.com/app`, causing
// Chromium's ExternalNavigationHandler to redirect to Google Play Store (`market://`).
// Standard HTTPS lets Android App Links hand off to Gemini when enabled, and cleanly opens
// Gemini Web otherwise without ever hitting Play Store or unloading the current study page.

const MIN_CHARS = 2;
const MAX_CHARS = 1500;
const DEBOUNCE_MS = 220;
const POINTER_SETTLE_MS = 450;
const POINTER_UP_DELAY_MS = 120;

const VALID_ACTIONS = new Set(['copy', 'jump']);
const VALID_POSITIONS = new Set(['top', 'bottom']);

let runtime = {
  initialized: false,
  getContext: () => '',
  getDeviceId: () => '',
  showToast: () => {},
  dockEl: null,
  countEl: null,
  primaryBtn: null,
  secondaryBtn: null,
  closeBtn: null,
  cachedSelection: null,
  evalTimer: null,
  isPointerDown: false,
};

export function isTouchStudyDevice(deviceId = '') {
  if (window.matchMedia?.('(pointer: coarse)')?.matches) return true;
  const ua = navigator.userAgent || '';
  if ((navigator.maxTouchPoints || 0) > 0 && /Android|iPad|iPhone|Mobile|Tablet|HarmonyOS/i.test(ua)) {
    return true;
  }
  const dev = String(deviceId || '').trim();
  if (dev === 'pad7' || dev === 'phone17' || /pad|phone|tablet|mobile/i.test(dev)) {
    return true;
  }
  return false;
}

export function isAndroidDevice() {
  return /Android/i.test(navigator.userAgent || '');
}

function getSmartDefaults(deviceId = '') {
  const touch = isTouchStudyDevice(deviceId);
  return {
    enabled: null, // null = follow current device default (ON for tablet/phone, OFF for PC)
    action: touch ? 'copy' : 'jump',
    position: 'top',
    withContext: true,
  };
}

function sanitizePrefs(raw, deviceId = '') {
  const defs = getSmartDefaults(deviceId);
  const src = raw && typeof raw === 'object' ? raw : {};

  let enabled = defs.enabled;
  if (typeof src.enabled === 'boolean') {
    enabled = src.enabled;
  } else if (typeof src.scope === 'string') {
    // Seamless migration from v1 scope ('touch' | 'all' | 'off')
    if (src.scope === 'off') enabled = false;
    else if (src.scope === 'all') enabled = true;
    else enabled = null;
  }

  let action = defs.action;
  if (VALID_ACTIONS.has(src.action)) {
    action = src.action;
  } else if (src.action === 'app' || src.action === 'web' || src.action === 'share') {
    action = 'jump';
  }

  return {
    enabled,
    action,
    position: VALID_POSITIONS.has(src.position) ? src.position : defs.position,
    withContext: typeof src.withContext === 'boolean' ? src.withContext : defs.withContext,
  };
}

export function getAskAiPrefs(deviceId = '') {
  const dev = deviceId || (typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '');
  try {
    const rawV2 = localStorage.getItem(STORAGE_ASK_AI_KEY);
    if (rawV2) return sanitizePrefs(JSON.parse(rawV2), dev);
    const rawV1 = localStorage.getItem(LEGACY_ASK_AI_KEY);
    if (rawV1) return sanitizePrefs(JSON.parse(rawV1), dev);
  } catch {
    // ignore corrupted storage
  }
  return getSmartDefaults(dev);
}

export function isAskAiActiveOnDevice(prefs = null, deviceId = '') {
  const dev = deviceId || (typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '');
  const p = sanitizePrefs(prefs || getAskAiPrefs(dev), dev);
  if (typeof p.enabled === 'boolean') return p.enabled;
  return isTouchStudyDevice(dev);
}

function getElementFromNode(node) {
  if (!node) return null;
  return node.nodeType === 1 ? node : node.parentElement;
}

function isEditableOrDockNode(node) {
  const el = getElementFromNode(node);
  if (el?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], #askAiDock')) {
    return true;
  }
  const active = document.activeElement;
  if (active && active.matches?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) {
    return true;
  }
  return false;
}

function normalizeSelectedText(raw) {
  let text = String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (text.length < MIN_CHARS) return '';
  if (text.length > MAX_CHARS) {
    text = `${text.slice(0, MAX_CHARS).trimEnd()}\n…（已截断过长选区）`;
  }
  return text;
}

function hideDock({ clearCache = false } = {}) {
  if (runtime.dockEl) {
    runtime.dockEl.classList.add('hidden');
  }
  if (clearCache) {
    runtime.cachedSelection = null;
  }
}

function refreshAskAiUI() {
  if (!runtime.dockEl) return;
  const deviceId = typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '';
  const prefs = getAskAiPrefs(deviceId);

  runtime.dockEl.dataset.pos = prefs.position;

  if (runtime.primaryBtn) {
    runtime.primaryBtn.textContent = prefs.action === 'copy' ? '复制问 Gemini' : '问 Gemini';
  }
  if (runtime.secondaryBtn) {
    runtime.secondaryBtn.textContent = prefs.action === 'copy' ? '前往 ↗' : '仅复制';
    runtime.secondaryBtn.title = prefs.action === 'copy'
      ? '复制提问并前往 Gemini'
      : '仅复制提问，不切换页面（适合分屏）';
  }

  if (!isAskAiActiveOnDevice(prefs, deviceId)) {
    hideDock({ clearCache: true });
  }
}

export function refreshAskAi() {
  refreshAskAiUI();
}

export function setAskAiPrefs(patch) {
  const deviceId = typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '';
  const merged = sanitizePrefs({ ...getAskAiPrefs(deviceId), ...(patch || {}) }, deviceId);
  try {
    localStorage.setItem(STORAGE_ASK_AI_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage quota errors
  }
  refreshAskAiUI();
  return merged;
}

function extractSelectionWithLatex(sel) {
  if (!sel || sel.rangeCount === 0) return '';
  const origRange = sel.getRangeAt(0);
  const startEl = getElementFromNode(origRange.startContainer);
  const endEl = getElementFromNode(origRange.endContainer);
  const ancEl = getElementFromNode(origRange.commonAncestorContainer);

  const insideKatex = ancEl?.closest?.('.katex');
  if (insideKatex) {
    const tex = insideKatex.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
    if (tex) {
      return insideKatex.closest('.katex-display') ? `$$${tex}$$` : `$${tex}$`;
    }
  }

  const startKatex = startEl?.closest?.('.katex');
  const endKatex = endEl?.closest?.('.katex');
  if (!startKatex && !endKatex && !ancEl?.querySelector?.('.katex')) {
    return sel.toString();
  }

  const expanded = origRange.cloneRange();
  if (startKatex) expanded.setStartBefore(startKatex);
  if (endKatex) expanded.setEndAfter(endKatex);

  const frag = expanded.cloneContents();
  frag.querySelectorAll('.katex').forEach((kEl) => {
    const tex = kEl.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
    if (tex) {
      const isDisplay = Boolean(kEl.closest('.katex-display')) || kEl.classList.contains('katex-display');
      kEl.replaceWith(document.createTextNode(isDisplay ? `\n$$${tex}$$\n` : `$${tex}$`));
    } else {
      kEl.querySelector('.katex-mathml')?.remove();
    }
  });
  frag.querySelectorAll('.katex-mathml').forEach((n) => n.remove());

  return frag.textContent || sel.toString();
}

function readValidSelection() {
  const deviceId = typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '';
  const prefs = getAskAiPrefs(deviceId);
  if (!isAskAiActiveOnDevice(prefs, deviceId)) return null;

  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  if (isEditableOrDockNode(sel.anchorNode) || isEditableOrDockNode(sel.focusNode)) return null;

  const text = normalizeSelectedText(extractSelectionWithLatex(sel));
  if (!text) return null;

  const anchorEl = getElementFromNode(sel.anchorNode);
  let context = '';
  try {
    context = typeof runtime.getContext === 'function' ? String(runtime.getContext(anchorEl) || '').trim() : '';
  } catch {
    context = '';
  }
  return {
    text,
    charCount: text.length,
    context,
  };
}

function evaluateSelectionNow() {
  const valid = readValidSelection();
  if (!valid) {
    hideDock({ clearCache: true });
    return;
  }
  runtime.cachedSelection = valid;
  if (runtime.countEl) {
    runtime.countEl.textContent = `已选 ${valid.charCount} 字`;
  }
  refreshAskAiUI();
  runtime.dockEl?.classList.remove('hidden');
}

function scheduleEvaluation(delayMs = DEBOUNCE_MS) {
  clearTimeout(runtime.evalTimer);
  runtime.evalTimer = setTimeout(() => {
    evaluateSelectionNow();
  }, delayMs);
}

function buildPrompt(selection, withContext) {
  const text = selection?.text || '';
  const convention = '请按浙大《概率论与数理统计》第五版的符号和参数解释，题设记号不同时先说明对应关系。';
  const context = selection?.context || '';
  if (withContext && context) {
    return `${convention}我在复习${COURSE_CONFIG.askAiCourseName}（当前位置：${context}）。请用简洁通俗的中文解释下面这段内容或推导公式，并指出常见易错点：\n\n「${text}」`;
  }
  return `${convention}请用简洁通俗的中文解释下面这段${COURSE_CONFIG.askAiCourseName}内容，并指出常见易错点：\n\n「${text}」`;
}

function fallbackCopyText(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  ta.style.left = '-9999px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

async function writeClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return fallbackCopyText(text);
    }
  }
  return fallbackCopyText(text);
}

function openGeminiReusableTab() {
  let win = null;
  try {
    win = window.open(GEMINI_WEB_URL, GEMINI_TAB_NAME);
  } catch {
    win = null;
  }
  if (win) {
    try {
      win.opener = null;
      win.focus();
    } catch {
      // ignore cross-origin restrictions
    }
    return true;
  }

  try {
    const link = document.createElement('a');
    link.href = GEMINI_WEB_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}

function clearBrowserSelection() {
  try {
    window.getSelection()?.removeAllRanges();
  } catch {
    // ignore
  }
}

async function executeAction(mode) {
  const snap = runtime.cachedSelection || readValidSelection();
  if (!snap || !snap.text) {
    hideDock({ clearCache: true });
    return;
  }
  const deviceId = typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '';
  const prefs = getAskAiPrefs(deviceId);
  const prompt = buildPrompt(snap, prefs.withContext);

  hideDock({ clearCache: true });

  const copied = await writeClipboard(prompt);
  clearBrowserSelection();

  if (mode === 'copy') {
    runtime.showToast(copied ? '已复制提问，直接粘贴到 Gemini 即可' : '复制失败，请手动复制');
    return;
  }

  const opened = openGeminiReusableTab();
  if (opened) {
    runtime.showToast(
      copied
        ? (isAndroidDevice() ? '已复制提问，正在打开 Gemini…' : '已复制提问，已打开 Gemini 标签页')
        : (isAndroidDevice() ? '正在打开 Gemini…' : '已打开 Gemini 标签页')
    );
  } else {
    runtime.showToast(copied ? '已复制提问，请手动切至 Gemini 粘贴' : '未能打开 Gemini，请手动前往粘贴');
  }
}

function updateViewportOffset() {
  if (!window.visualViewport) return;
  const vv = window.visualViewport;
  const topOffset = Math.max(0, Math.round(vv.offsetTop));
  const bottomOffset = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
  document.documentElement.style.setProperty('--ask-ai-vv-top', `${topOffset}px`);
  document.documentElement.style.setProperty('--ask-ai-vv-offset', `${bottomOffset}px`);
}

function mountDock() {
  if (document.getElementById('askAiDock')) return;

  const dock = document.createElement('div');
  dock.id = 'askAiDock';
  dock.className = 'ask-ai-dock hidden';
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', '划词问 Gemini');

  const countEl = document.createElement('span');
  countEl.id = 'askAiCount';
  countEl.className = 'ask-ai-count tabular';
  countEl.textContent = '已选 0 字';

  const primaryBtn = document.createElement('button');
  primaryBtn.type = 'button';
  primaryBtn.id = 'askAiPrimaryBtn';
  primaryBtn.className = 'btn btn-sm btn-accent ask-ai-primary';
  primaryBtn.textContent = '复制问 Gemini';

  const secondaryBtn = document.createElement('button');
  secondaryBtn.type = 'button';
  secondaryBtn.id = 'askAiSecondaryBtn';
  secondaryBtn.className = 'btn btn-sm ask-ai-secondary';
  secondaryBtn.textContent = '前往 ↗';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.id = 'askAiCloseBtn';
  closeBtn.className = 'btn btn-sm ask-ai-close';
  closeBtn.setAttribute('aria-label', '关闭划词浮条');
  closeBtn.textContent = '×';

  dock.append(countEl, primaryBtn, secondaryBtn, closeBtn);
  document.body.appendChild(dock);

  runtime.dockEl = dock;
  runtime.countEl = countEl;
  runtime.primaryBtn = primaryBtn;
  runtime.secondaryBtn = secondaryBtn;
  runtime.closeBtn = closeBtn;

  dock.addEventListener('touchstart', (e) => {
    e.stopPropagation();
  }, { passive: true });
  dock.addEventListener('touchend', (e) => {
    e.stopPropagation();
  }, { passive: true });
  dock.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  dock.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') {
      e.preventDefault();
    }
    e.stopPropagation();
  });

  primaryBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const deviceId = typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '';
    const prefs = getAskAiPrefs(deviceId);
    executeAction(prefs.action);
  });

  secondaryBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const deviceId = typeof runtime.getDeviceId === 'function' ? runtime.getDeviceId() : '';
    const prefs = getAskAiPrefs(deviceId);
    executeAction(prefs.action === 'copy' ? 'jump' : 'copy');
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideDock({ clearCache: true });
  });

  refreshAskAiUI();
}

export function initAskAi({ getContext, getDeviceId, showToast } = {}) {
  if (typeof getContext === 'function') runtime.getContext = getContext;
  if (typeof getDeviceId === 'function') runtime.getDeviceId = getDeviceId;
  if (typeof showToast === 'function') runtime.showToast = showToast;

  if (runtime.initialized) {
    refreshAskAiUI();
    return;
  }
  runtime.initialized = true;

  mountDock();

  const onPointerStart = (e) => {
    if (runtime.dockEl && runtime.dockEl.contains(e.target)) return;
    runtime.isPointerDown = true;
  };
  const onPointerEnd = (e) => {
    if (runtime.dockEl && runtime.dockEl.contains(e.target)) return;
    runtime.isPointerDown = false;
    scheduleEvaluation(POINTER_UP_DELAY_MS);
  };

  document.addEventListener('pointerdown', onPointerStart, true);
  document.addEventListener('pointerup', onPointerEnd, true);
  document.addEventListener('pointercancel', onPointerEnd, true);
  document.addEventListener('touchstart', onPointerStart, { capture: true, passive: true });
  document.addEventListener('touchend', onPointerEnd, { capture: true, passive: true });
  document.addEventListener('touchcancel', onPointerEnd, { capture: true, passive: true });

  document.addEventListener('selectionchange', () => {
    scheduleEvaluation(runtime.isPointerDown ? POINTER_SETTLE_MS : DEBOUNCE_MS);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && runtime.dockEl && !runtime.dockEl.classList.contains('hidden')) {
      hideDock({ clearCache: true });
    }
  });

  if (window.visualViewport) {
    updateViewportOffset();
    window.visualViewport.addEventListener('resize', updateViewportOffset);
    window.visualViewport.addEventListener('scroll', updateViewportOffset);
  }
}
