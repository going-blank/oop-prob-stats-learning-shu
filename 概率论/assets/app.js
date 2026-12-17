import { COURSE_CONFIG, getMappedPrintedPage } from './course_config.js';
import { escHtml as mathEscHtml, renderInlineMd as mathRenderInlineMd, renderMathIn } from './math_render.js';
import {
  buildSearchPlan,
  normalizeSearchCore,
  matchNormalizedText,
  highlightSearchSnippet,
} from './search_utils.js';
import {
  initPdfDrawer,
  openPdf,
  closePdf,
  isPdfOpen,
  isTocOpen,
  closeToc,
  isFullscreen,
  setFullscreen,
  toggleLastPdf,
} from './pdf_drawer.js';
import { VISUALIZERS, mountVisualizer } from './visualizers.js';
import {
  initAskAi,
  getAskAiPrefs,
  setAskAiPrefs,
  refreshAskAi,
  isAskAiActiveOnDevice,
  isAndroidDevice,
} from './ask_ai.js';

const STORAGE_STATE_KEY = COURSE_CONFIG.storageKeys.state;
const STORAGE_DEVICE_KEY = COURSE_CONFIG.storageKeys.deviceId;
const STORAGE_SIDEBAR_KEY = COURSE_CONFIG.storageKeys.sidebarCollapsed;
const SIDEBAR_DOCK_MIN_WIDTH = 1180;
const VALID_THEMES = new Set(['paper', 'word', 'sage', 'warm', 'dark']);
const PROGRESS_BUCKETS = ['questions', 'flashcards', 'lessons', 'checklist', 'notes', 'chatSessions'];

function getInitialSidebarCollapsed() {
  try {
    const saved = localStorage.getItem(STORAGE_SIDEBAR_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch {
    // ignore storage errors
  }
  return window.innerWidth >= 900 && window.innerWidth < SIDEBAR_DOCK_MIN_WIDTH;
}

const TAB_META = {
  curriculum: { num: '01', name: '课程讲义' },
  visualizers: { num: '02', name: '交互图解' },
  quiz: { num: '03', name: '习题练习' },
  library: { num: '04', name: '教材原卷' },
  flashcards: { num: '05', name: '速记卡片' },
  sync: { num: '06', name: '同步设置' },
};

const STAGE_SHORT_NAMES = COURSE_CONFIG.stageShortNames;

const SPRINT_CHECKLIST = [
  { id: 'chk_01', phase: 'Day 1-2 // 概率论基石 (Ch1–Ch2)', text: '通关 Stage 01–02：分清互斥与独立、拿下全概率与贝叶斯逆概、熟记六大常见分布与函数分布' },
  { id: 'chk_02', phase: 'Day 3-4 // 二维分布与数字特征 (Ch3–Ch4)', text: '通关 Stage 03–04：用交互图解练熟二维积分上下限、二维正态独立性、Cov/ρ 与正态可加性' },
  { id: 'chk_03', phase: 'Day 5 // 极限定理与抽样分布 (Ch5–Ch6)', text: '通关 Stage 05–06：掌握切比雪夫不等式、CLT 标准化近似与正态总体 8 大抽样分布' },
  { id: 'chk_04', phase: 'Day 6 // 参数估计与假设检验 (Ch7–Ch8)', text: '通关 Stage 07–08：拿下矩估计+边界型 MLE、置信区间枢轴量法、假设检验 5 步法与 Pearson χ² 拟合检验' },
  { id: 'chk_05', phase: 'Day 7 // 近 5 年核心卷模考冲刺', text: '限时刷完 2018–2023 近 5 年核心真题与补漏专练，清零错题本并过一遍 120 张必背闪卡' },
];

const TYPE_LABELS = COURSE_CONFIG.typeLabels;

const app = {
  tab: 'curriculum',
  deviceId: localStorage.getItem(STORAGE_DEVICE_KEY) || '',
  serverMode: false,
  syncStatus: 'checking', // 'checking' | 'online' | 'syncing' | 'offline'
  syncError: '',
  devices: [],
  syncTimer: null,
  state: createEmptyState(),

  data: {
    toc: null,
    slides: null,
    curriculum: null,
    exams: [],
    questions: [],
    questionById: new Map(),
    digests: new Map(),
    questionDigestMap: {},
    manuals: [],
    flashcards: [],
    templates: [],
    loadedFlags: {},
  },

  ui: {
    appearanceOpen: false,
    sidebarCollapsed: getInitialSidebarCollapsed(),
    sidebarAutoCollapsedForPdf: false,
    activeStageIdx: 0,
    activeVizId: 'v_bayes_tree',
    quizFilter: {
      topic: 'all',
      era: 'all',
      qtype: 'all',
      exam: 'all',
      status: 'all',
      search: '',
      qids: null,
      stageLabel: '',
    },
    quizAdvOpen: false,
    quizJumpOpen: false,
    quizFocusControlsOpen: false,
    quizMode: 'list', // 'list' | 'focus'
    quizStudyMode: localStorage.getItem(COURSE_CONFIG.storageKeys.quizStudyMode) || 'practice', // 'practice' | 'recite'
    quizAutoNext: localStorage.getItem(COURSE_CONFIG.storageKeys.quizAutoNext) === '1',
    quizSheetFilter: 'all', // 'all' | 'todo' | 'wrong' | 'starred'
    quizShortcutsOpen: false,
    quizSessionStreak: 0,
    quizAutoNextTimer: null,
    quizPage: 1,
    quizFocusIdx: 0,
    quizDisclosure: {}, // { [qid]: { h1, h2, ans } }
    quizVizOpen: {},    // { [qid]: boolean }
    quizNoteOpen: {},   // { [qid]: boolean }
    quizSubjChecked: {}, // { [qid]: boolean }
    quizRubricChecks: {}, // { [qid]: { [idx]: boolean } }
    lessonOpen: {},     // { [lid]: { example, stepIdx } }
    libSubTab: 'slides',
    slideSearch: '',
    tocSearch: '',
    tocStageFilter: 'all', // 'all' | 'core' | '00'..'07'
    fcSubTab: 'cards',
    fcDeck: 'all',      // 'all' | 'concepts' | 'templates'
    fcFilter: 'all',    // 'all' | 'new' | 'review' | 'good'
    fcIdx: 0,
    fcFlipped: false,
    manualIdx: 0,
    tplCategory: 'all',
  },
};

/* ---------------- History API Navigation Stack & Anti-Exit Guard ---------------- */
const nav = {
  seq: 1,
  viewStack: [], // previous views: { tab, libSubTab, fcSubTab, quizMode, qids, stageLabel, activeStageIdx, scrollY }
  lastExitAttemptAt: 0,
  suppressNextPop: false,
};

function getCurrentSubTab(tab = app.tab) {
  if (tab === 'library') return app.ui.libSubTab;
  if (tab === 'flashcards') return app.ui.fcSubTab;
  if (tab === 'visualizers') return app.ui.activeVizId;
  return null;
}

function buildNavState(layer = 'view') {
  nav.seq += 1;
  return {
    __prob: 'app',
    seq: nav.seq,
    layer,
    tab: app.tab,
    sub: getCurrentSubTab(),
    pdfOpen: isPdfOpen(),
  };
}

function pushNavState(layer = 'view') {
  try {
    window.history.pushState(buildNavState(layer), '');
  } catch {
    // ignore SecurityError under file:// edge cases
  }
}

function captureCurrentViewSnapshot() {
  return {
    tab: app.tab,
    libSubTab: app.ui.libSubTab,
    fcSubTab: app.ui.fcSubTab,
    activeStageIdx: app.ui.activeStageIdx,
    activeVizId: app.ui.activeVizId,
    quizMode: app.ui.quizMode,
    qids: Array.isArray(app.ui.quizFilter.qids) ? app.ui.quizFilter.qids.slice() : null,
    stageLabel: app.ui.quizFilter.stageLabel || '',
    scrollY: window.scrollY || 0,
  };
}

function pushViewHistory(snapshot) {
  nav.viewStack.push(snapshot);
  if (nav.viewStack.length > 30) nav.viewStack.shift();
  pushNavState('view');
}

function isAtRootView() {
  if (isTocOpen() || isPdfOpen() || app.ui.appearanceOpen || app.ui.quizAdvOpen) return false;
  if (app.tab !== 'curriculum') return false;
  return true;
}

function updateTopbarChrome() {
  const meta = TAB_META[app.tab] || { num: '01', name: '课程讲义' };
  const numEl = document.getElementById('topbarNum');
  const nameEl = document.getElementById('topbarName');
  const backBtn = document.getElementById('topbarBackBtn');

  if (numEl) numEl.textContent = meta.num;
  if (nameEl) {
    if (app.tab === 'quiz' && app.ui.quizMode === 'focus') {
      nameEl.textContent = '单题聚焦';
    } else if (app.tab === 'quiz' && Array.isArray(app.ui.quizFilter.qids) && app.ui.quizFilter.qids.length) {
      nameEl.textContent = app.ui.quizFilter.stageLabel || '本关真题';
    } else {
      nameEl.textContent = meta.name;
    }
  }
  if (backBtn) {
    const showBack =
      app.tab !== 'curriculum' ||
      nav.viewStack.length > 0 ||
      app.ui.quizMode === 'focus' ||
      (Array.isArray(app.ui.quizFilter.qids) && app.ui.quizFilter.qids.length > 0);
    backBtn.classList.toggle('hidden', !showBack);
  }
}

function restoreViewSnapshot(snap) {
  if (!snap) return;
  app.tab = snap.tab || 'curriculum';
  if (snap.libSubTab) app.ui.libSubTab = snap.libSubTab;
  if (snap.fcSubTab) app.ui.fcSubTab = snap.fcSubTab;
  if (Number.isFinite(snap.activeStageIdx)) app.ui.activeStageIdx = snap.activeStageIdx;
  if (snap.activeVizId) app.ui.activeVizId = snap.activeVizId;
  app.ui.quizMode = snap.quizMode || 'list';
  app.ui.quizFilter.qids = Array.isArray(snap.qids) ? snap.qids : null;
  app.ui.quizFilter.stageLabel = snap.stageLabel || '';

  syncTabActiveClasses(app.tab);
  renderCurrentTab();
  updateTopbarChrome();
  const targetY = Number(snap.scrollY) || 0;
  requestAnimationFrame(() => window.scrollTo({ top: targetY, behavior: 'instant' }));
}

function performLayeredBack({ fromPopstate = false, popEventState = null } = {}) {
  // Priority 1: PDF TOC overlay
  if (isTocOpen()) {
    closeToc({ fromPopstate: true });
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('pdf');
    return true;
  }

  // Priority 2: PDF drawer / fullscreen
  if (isPdfOpen()) {
    closePdf({ fromPopstate: true });
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('view');
    return true;
  }

  // Priority 3: Appearance popover or Quiz Advanced Filter drawer
  if (app.ui.appearanceOpen) {
    setAppearanceOpen(false, { fromPopstate: true });
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('view');
    return true;
  }
  if (app.ui.quizAdvOpen) {
    setQuizAdvOpen(false, { fromPopstate: true });
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('view');
    return true;
  }

  // Priority 4: Pop previous view snapshot (quiz focus / stage quiz / sub-tab / non-root tab)
  if (nav.viewStack.length > 0) {
    const prev = nav.viewStack.pop();
    restoreViewSnapshot(prev);
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('view');
    return true;
  }

  // Fallback deep-state unwind if user arrived without viewStack
  if (app.tab === 'quiz' && app.ui.quizMode === 'focus') {
    app.ui.quizMode = 'list';
    renderQuiz();
    updateTopbarChrome();
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('view');
    return true;
  }
  if (app.tab === 'quiz' && Array.isArray(app.ui.quizFilter.qids) && app.ui.quizFilter.qids.length) {
    app.ui.quizFilter.qids = null;
    app.ui.quizFilter.stageLabel = '';
    switchTab('curriculum', { recordHistory: false });
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('view');
    return true;
  }
  if (app.tab !== 'curriculum') {
    switchTab('curriculum', { recordHistory: false });
    if (fromPopstate && popEventState?.__prob === 'guard') pushNavState('view');
    return true;
  }

  // Priority 5: At root page -> Double-back exit guard
  if (fromPopstate && popEventState?.__prob === 'guard') {
    const now = Date.now();
    if (now - nav.lastExitAttemptAt < 2000) {
      // Allow browser to actually exit
      nav.suppressNextPop = true;
      window.history.back();
      return false;
    }
    nav.lastExitAttemptAt = now;
    pushNavState('root');
    showToast('再按一次返回退出应用');
    return true;
  }

  return false;
}

function triggerInAppBack() {
  if (window.history.state && window.history.state.__prob === 'app' && !isAtRootView()) {
    window.history.back();
  } else {
    performLayeredBack({ fromPopstate: false });
  }
}

function initHistoryGuard() {
  try {
    window.history.replaceState({ __prob: 'guard' }, '');
    window.history.pushState({ __prob: 'app', seq: 1, layer: 'root', tab: 'curriculum', sub: null, pdfOpen: false }, '');
  } catch {
    // ignore under restricted file://
  }

  window.addEventListener('popstate', (e) => {
    if (nav.suppressNextPop) {
      nav.suppressNextPop = false;
      return;
    }
    performLayeredBack({ fromPopstate: true, popEventState: e.state });
  });
}

/* ---------------- First-Level Push-Layout Collapsible Sidebar ---------------- */
function syncSidebarUI() {
  document.body.classList.toggle('sidebar-collapsed', app.ui.sidebarCollapsed);

  const openBtn = document.getElementById('btnOpenSidebar');
  if (openBtn) {
    openBtn.setAttribute('aria-expanded', app.ui.sidebarCollapsed ? 'false' : 'true');
  }
}

function setSidebarCollapsed(collapsed, { persist = true } = {}) {
  app.ui.sidebarCollapsed = Boolean(collapsed);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_SIDEBAR_KEY, app.ui.sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }
  syncSidebarUI();
}

function toggleSidebar() {
  if (window.innerWidth < 900) return;
  app.ui.sidebarAutoCollapsedForPdf = false;
  setSidebarCollapsed(!app.ui.sidebarCollapsed, { persist: true });
}

function collapseSidebar() {
  if (window.innerWidth < 900) return;
  app.ui.sidebarAutoCollapsedForPdf = false;
  setSidebarCollapsed(true, { persist: true });
}

/* ---------------- Appearance Popover ---------------- */
function setAppearanceOpen(open, { fromPopstate = false } = {}) {
  const next = Boolean(open);
  if (app.ui.appearanceOpen === next) return;
  app.ui.appearanceOpen = next;
  const pop = document.getElementById('appearancePopover');
  const bd = document.getElementById('appearanceBackdrop');
  const btn = document.getElementById('btnAppearance');
  if (pop) pop.classList.toggle('hidden', !next);
  if (bd) bd.classList.toggle('hidden', !next);
  if (btn) {
    btn.setAttribute('aria-expanded', next ? 'true' : 'false');
    btn.classList.toggle('btn-primary', next);
  }
  if (next) {
    pushNavState('popover');
  } else if (!fromPopstate && window.history.state?.layer === 'popover') {
    nav.suppressNextPop = true;
    window.history.back();
  }
}

function setQuizAdvOpen(open, { fromPopstate = false } = {}) {
  const next = Boolean(open);
  if (app.ui.quizAdvOpen === next) return;
  app.ui.quizAdvOpen = next;
  const drawer = document.getElementById('qfAdvancedDrawer');
  const btn = document.getElementById('btnToggleQuizAdv');
  if (drawer) drawer.classList.toggle('hidden', !next);
  if (btn) btn.classList.toggle('btn-primary', next);
  if (next) {
    pushNavState('quiz_adv');
  } else if (!fromPopstate && window.history.state?.layer === 'quiz_adv') {
    nav.suppressNextPop = true;
    window.history.back();
  }
}

/* ---------------- Core Utilities & State ---------------- */
function createEmptyState() {
  return {
    updatedAt: 0,
    theme: 'paper',
    font: 'md',
    questions: {},
    flashcards: {},
    lessons: {},
    checklist: {},
    notes: {},
    chatSessions: {},
    prefsUpdatedAt: 0,
  };
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const renderInlineMd = mathRenderInlineMd;

function scrollWorkspaceTop() {
  const mw = document.getElementById('mainWrap');
  if (mw) mw.scrollTo({ top: 0, behavior: 'instant' });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function scrollElementIntoReadingView(el, { offset = 12, onlyIfOutOfView = false, behavior = 'smooth' } = {}) {
  if (!el) return;
  const topbarH = document.querySelector('.topbar')?.getBoundingClientRect().height || 48;
  const useMainWrap = document.body.classList.contains('pdf-open') && window.innerWidth >= 900;
  const mw = useMainWrap ? document.getElementById('mainWrap') : null;
  const rect = el.getBoundingClientRect();

  if (mw) {
    const cRect = mw.getBoundingClientRect();
    const relTop = rect.top - cRect.top;
    if (onlyIfOutOfView && relTop >= topbarH && relTop <= cRect.height * 0.45) return;
    const targetTop = Math.max(0, mw.scrollTop + relTop - topbarH - offset);
    mw.scrollTo({ top: targetTop, behavior });
    return;
  }

  if (onlyIfOutOfView && rect.top >= topbarH && rect.top <= window.innerHeight * 0.45) return;
  const targetTop = Math.max(0, window.scrollY + rect.top - topbarH - offset);
  window.scrollTo({ top: targetTop, behavior });
}

function scrollToFocusQuestion() {
  const topBar = document.getElementById('focusTopBar');
  if (topBar && app.ui.quizFocusControlsOpen) {
    topBar.scrollIntoView({ behavior: 'instant', block: 'start' });
    return;
  }
  scrollWorkspaceTop();
}

function buildQuestionDigestPayload(qid, clickedRef = null) {
  const q = app.data.questionById.get(qid);
  if (!q) return null;
  const did = app.data.questionDigestMap[qid];
  const digest = did ? app.data.digests.get(did) : null;
  if (!digest) return null;

  const refs = normalizePdfRefs(q.refs);
  const defaultPdfRef = clickedRef ||
    refs.find((r) => String(r.file || '').includes('/textbook/')) ||
    refs.find((r) => String(r.file || '').includes('/guides/') || String(r.file || '').includes('/slides/')) ||
    refs[0] || null;

  // Build crisp 1-sentence applyTip connecting this digest directly to this question
  const applyTip = q.hint2 || q.hint1 || '';

  return {
    qid: q.id,
    digest,
    applyTip,
    visualizerId: q.visualizer_id || digest.visualizer_id || null,
    pdfRefs: refs,
    defaultPdfRef,
  };
}

function getCurrentAskAiContext(anchorEl) {
  const digestEl = anchorEl?.closest?.('#pdfDigestView');
  if (digestEl) {
    const title = digestEl.querySelector('.digest-title')?.textContent?.trim()
      || document.getElementById('pdfInfoLabel')?.textContent?.trim();
    return title ? `考点精摘 · ${title}` : '考点精摘';
  }

  const qCard = anchorEl?.closest?.('.q-card[data-qid]');
  let qid = qCard?.dataset?.qid || '';
  if (!qid && app.tab === 'quiz' && app.ui.quizMode === 'focus') {
    const filtered = getFilteredQuestions();
    qid = filtered[app.ui.quizFocusIdx]?.id || '';
  }
  if (qid) {
    const q = app.data.questionById.get(qid);
    const typeLbl = q ? (TYPE_LABELS[q.question_type] || q.question_type || '') : '';
    return typeLbl ? `真题 ${qid} · ${typeLbl}` : `真题 ${qid}`;
  }

  if (app.tab === 'curriculum') {
    const stages = app.data.curriculum?.stages || [];
    const st = stages[app.ui.activeStageIdx];
    if (st) {
      const sn = STAGE_SHORT_NAMES[st.code] || st.title || '';
      const lesCard = anchorEl?.closest?.('.lesson-card, [data-lesson-id]');
      const lesTitle = lesCard?.querySelector?.('.lesson-title-line strong, .lesson-title, .card-title')?.textContent?.trim() || '';
      return lesTitle
        ? `Stage ${st.code} ${sn} / ${lesTitle}`
        : `Stage ${st.code} ${sn}`;
    }
  }

  if (app.tab === 'flashcards') {
    if (app.ui.fcSubTab === 'manuals') {
      const m = (app.data.manuals || [])[app.ui.manualIdx];
      return m?.title ? `速查手册 · ${m.title}` : '速查手册';
    }
    if (app.ui.fcSubTab === 'templates') {
      const tplCard = anchorEl?.closest?.('.card');
      const tplTitle = tplCard?.querySelector?.('.card-title')?.textContent?.trim() || '';
      return tplTitle ? `解题套路 · ${tplTitle}` : '解题套路';
    }
    return '速记卡片';
  }

  return TAB_META[app.tab]?.name || COURSE_CONFIG.brandName;
}
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function formatTs(ts) {
  const n = Number(ts);
  if (!n || Number.isNaN(n)) return '暂无记录';
  try {
    const d = new Date(n);
    const pad = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return String(ts);
  }
}

function stripSpoilerMarkers(html) {
  return String(html || '').replace(/[（(]\s*[√×TF✓✗]\s*[)）]/g, '(　)');
}

function normalizeState(raw) {
  const base = createEmptyState();
  if (!raw || typeof raw !== 'object') return base;
  base.updatedAt = Number(raw.updatedAt) || 0;
  base.prefsUpdatedAt = Number(raw.prefsUpdatedAt ?? base.updatedAt) || 0;
  if (VALID_THEMES.has(raw.theme)) base.theme = raw.theme;
  if (['sm', 'md', 'lg'].includes(raw.font)) base.font = raw.font;
  for (const bucket of PROGRESS_BUCKETS) {
    if (raw[bucket] && typeof raw[bucket] === 'object' && !Array.isArray(raw[bucket])) {
      base[bucket] = { ...raw[bucket] };
    }
  }
  return base;
}

function mergeStates(localRaw, remoteRaw) {
  const a = normalizeState(localRaw);
  const b = normalizeState(remoteRaw);
  const out = createEmptyState();

  out.updatedAt = Math.max(a.updatedAt, b.updatedAt);
  const newer = b.prefsUpdatedAt > a.prefsUpdatedAt;
  const hasTheme = VALID_THEMES.has(remoteRaw?.theme);
  const hasFont = ['sm', 'md', 'lg'].includes(remoteRaw?.font);
  out.theme = newer && hasTheme ? b.theme : a.theme;
  out.font = newer && hasFont ? b.font : a.font;
  out.prefsUpdatedAt = newer && (hasTheme || hasFont) ? b.prefsUpdatedAt : a.prefsUpdatedAt;

  for (const bucket of PROGRESS_BUCKETS) {
    const keys = new Set([...Object.keys(a[bucket]), ...Object.keys(b[bucket])]);
    for (const k of keys) {
      const va = a[bucket][k];
      const vb = b[bucket][k];
      if (va === undefined) {
        out[bucket][k] = vb;
      } else if (vb === undefined) {
        out[bucket][k] = va;
      } else {
        const ta = (va && typeof va === 'object' ? Number(va.updatedAt) : 0) || a.updatedAt || 0;
        const tb = (vb && typeof vb === 'object' ? Number(vb.updatedAt) : 0) || b.updatedAt || 0;
        const winner = tb >= ta ? vb : va;
        const other = tb >= ta ? va : vb;
        out[bucket][k] = bucket === 'questions' && winner && winner.userDraft === undefined
          && other?.userDraft !== undefined ? {...winner, userDraft:other.userDraft} : winner;
      }
    }
  }
  return out;
}

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) app.state = normalizeState(JSON.parse(raw));
  } catch {
    app.state = createEmptyState();
  }
}

function saveLocalState() {
  try {
    localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(app.state));
  } catch {
    // ignore quota errors
  }
}

function applyThemeAndFont() {
  const html = document.documentElement;
  const theme = VALID_THEMES.has(app.state.theme) ? app.state.theme : 'paper';
  app.state.theme = theme;
  html.setAttribute('data-theme', theme);
  html.setAttribute('data-font', app.state.font || 'md');
  document.querySelectorAll('[data-theme-set]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeSet === theme);
  });
  document.querySelectorAll('[data-font-set]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.fontSet === app.state.font);
  });
}

function updateSyncUI() {
  const dot = document.getElementById('syncDot');
  const txt = document.getElementById('syncText');
  const nb = document.getElementById('nbSync');
  const devLbl = document.getElementById('sidebarDeviceLabel');

  if (devLbl) devLbl.textContent = app.deviceId || 'local';

  if (dot) {
    dot.className = 'sync-dot';
    if (app.syncStatus === 'online') dot.classList.add('online');
    else if (app.syncStatus === 'syncing') dot.classList.add('syncing');
    else if (app.syncStatus === 'offline') dot.classList.add('offline');
  }
  if (txt) {
    if (app.syncStatus === 'online') txt.textContent = `已同步 · ${app.devices.length || 1} 端`;
    else if (app.syncStatus === 'syncing') txt.textContent = '同步中...';
    else if (app.syncStatus === 'offline') txt.textContent = '离线本地';
    else txt.textContent = '检测服务...';
  }
  if (nb) nb.textContent = app.syncStatus === 'online' ? 'ON' : 'LOC';
}

function updateTopStats() {
  const qs = app.data.questions || [];
  const totalQ = qs.length || 345;
  let doneCount = 0;
  let gradedCount = 0;
  let rightCount = 0;
  let wrongCount = 0;

  for (const q of qs) {
    const rec = app.state.questions[q.id];
    if (!rec) continue;
    if (rec.done) doneCount += 1;
    if (rec.isRight === true || rec.isRight === false) {
      gradedCount += 1;
      if (rec.isRight) rightCount += 1;
    }
    if (rec.wrong) wrongCount += 1;
  }

  const acc = gradedCount ? `${Math.round((rightCount / gradedCount) * 100)}%` : '--';

  const fcs = app.data.flashcards || [];
  const totalFc = fcs.length || 111;
  let masteredFc = 0;
  for (const fc of fcs) {
    if (app.state.flashcards[fc.id]?.status === 'good') masteredFc += 1;
  }

  const stages = app.data.curriculum?.stages || [];
  let totalLessons = 0;
  let doneLessons = 0;
  let doneStages = 0;
  for (const st of stages) {
    const ls = st.lessons || [];
    totalLessons += ls.length;
    const stDone = ls.filter((l) => getLessonMastery(l).isMastered).length;
    doneLessons += stDone;
    if (ls.length > 0 && stDone === ls.length) doneStages += 1;
  }

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('statDone', `${doneCount}/${totalQ}`);
  setText('statAcc', acc);
  setText('statAccDesk', acc);
  setText('statWrong', String(wrongCount));
  setText('statWrongDesk', String(wrongCount));
  setText('statFc', `${masteredFc}/${totalFc}`);
  setText('statFcDesk', `${masteredFc}/${totalFc}`);
  setText('statLessons', `${doneLessons}/${totalLessons || 16}`);
  setText('nbCurriculum', `${doneStages}/${stages.length || 8}`);
  setText('nbQuiz', String(totalQ));
  const examCnt = (app.data.exams || []).filter((e) => e.era !== 'supplement').length;
  const guideCnt = (app.data.slides?.files || []).length;
  setText('nbLibrary', String(1 + guideCnt + examCnt));
  setText('nbFc', String(totalFc));

  // Global 2px Swiss Vermilion progress hairline
  const fill = document.getElementById('globalProgressFill');
  if (fill) {
    const qRatio = totalQ ? doneCount / totalQ : 0;
    const fcRatio = totalFc ? masteredFc / totalFc : 0;
    const lRatio = totalLessons ? doneLessons / totalLessons : 0;
    const weighted = (qRatio * 0.55 + lRatio * 0.25 + fcRatio * 0.2) * 100;
    fill.style.width = `${Math.max(2, Math.min(100, weighted)).toFixed(1)}%`;
  }
}

function markStateChanged(triggerSync = true) {
  app.state.updatedAt = Date.now();
  saveLocalState();
  updateTopStats();
  if (triggerSync && app.serverMode) {
    clearTimeout(app.syncTimer);
    app.syncTimer = setTimeout(() => {
      pushProgressToServer(false);
    }, 600);
  }
}

async function probeAndSyncInitial() {
  if (window.location.protocol === 'file:') {
    app.serverMode = false;
    app.syncStatus = 'offline';
    app.syncError = 'file:// 协议下仅使用本地浏览器存储';
    if (!app.deviceId) app.deviceId = 'local';
    updateSyncUI();
    return;
  }

  try {
    const infoResp = await fetch('./api/info', { cache: 'no-store' });
    if (!infoResp.ok) throw new Error(`HTTP ${infoResp.status}`);
    const info = await infoResp.json();
    if (!info || !info.ok) throw new Error('Invalid /api/info');

    app.serverMode = true;
    app.devices = Array.isArray(info.devices) ? info.devices : [];
    if (!app.deviceId) {
      app.deviceId = info.defaultDeviceId || 'pc';
      localStorage.setItem(STORAGE_DEVICE_KEY, app.deviceId);
    }

    const progResp = await fetch('./api/progress', { cache: 'no-store' });
    if (progResp.ok) {
      const prog = await progResp.json();
      if (prog && prog.ok && prog.merged) {
        app.state = mergeStates(app.state, prog.merged);
        saveLocalState();
        applyThemeAndFont();
        if (Array.isArray(prog.devices)) app.devices = prog.devices;
      }
    }

    app.syncStatus = 'online';
    app.syncError = '';
    updateTopStats();
    updateSyncUI();
  } catch (err) {
    app.serverMode = false;
    app.syncStatus = 'offline';
    app.syncError = err?.message || '未检测到本地 Python 同步服务';
    if (!app.deviceId) app.deviceId = 'local';
    updateSyncUI();
  }
}

async function pushProgressToServer(manual = false) {
  if (window.location.protocol === 'file:') {
    if (manual) showToast('file:// 协议不支持网络同步，请用 start_pc.bat 打开');
    return;
  }
  app.syncStatus = 'syncing';
  updateSyncUI();

  try {
    const deviceId = (app.deviceId || 'pc').replace(/[^A-Za-z0-9_-]/g, '') || 'pc';
    const resp = await fetch('./api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        updatedAt: app.state.updatedAt || Date.now(),
        state: app.state,
      }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data && data.ok) {
      app.serverMode = true;
      app.syncStatus = 'online';
      app.syncError = '';
      if (data.merged) {
        app.state = mergeStates(app.state, data.merged);
        saveLocalState();
        applyThemeAndFont();
      }
      if (Array.isArray(data.devices)) app.devices = data.devices;
      updateTopStats();
      updateSyncUI();
      if (app.tab === 'sync') renderSync();
      if (manual) showToast(`同步完成 (${deviceId})`);
    }
  } catch (err) {
    app.syncStatus = 'offline';
    app.syncError = err?.message || '同步失败';
    updateSyncUI();
    if (manual) showToast('同步失败：未连接本地服务');
  }
}

/* ---------------- Data Fetching & Normalization ---------------- */
async function fetchJsonSafe(path) {
  const resp = await fetch(path, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`${path} -> HTTP ${resp.status}`);
  return resp.json();
}

function normalizeSinglePdfRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const file = raw.file || raw.pdf_file || (raw.type === 'textbook' || raw.kind === 'textbook' ? COURSE_CONFIG.textbook.file : '');
  if (!file) return null;
  const page = Number(raw.page ?? raw.pdf_page ?? 1) || 1;
  let printed = raw.printed_page ?? null;
  if (printed == null) {
    if (String(file).includes('/textbook/')) {
      printed = getMappedPrintedPage(page, app.data.toc?.entries || [], COURSE_CONFIG.textbook.pageZones);
    } else if (COURSE_CONFIG.guide?.file && file === COURSE_CONFIG.guide.file) {
      printed = getMappedPrintedPage(page, [], COURSE_CONFIG.guide.pageZones);
    }
  }
  return { ...raw, file, page, printed_page: printed };
}

function normalizePdfRefs(rawRefs) {
  if (!rawRefs) return [];
  if (Array.isArray(rawRefs)) {
    return rawRefs.map(normalizeSinglePdfRef).filter(Boolean);
  }
  if (typeof rawRefs === 'object') {
    const list = [];
    for (const key of Object.keys(rawRefs)) {
      const val = rawRefs[key];
      if (Array.isArray(val)) {
        val.forEach((item) => {
          const n = normalizeSinglePdfRef(item);
          if (n) list.push(n);
        });
      } else if (val && typeof val === 'object') {
        const n = normalizeSinglePdfRef(val);
        if (n) list.push(n);
      }
    }
    return list;
  }
  return [];
}

function renderPdfChip(ref, fallbackLabel = '') {
  if (!ref || !ref.file) return '';
  const page = Number(ref.page ?? ref.pdf_page ?? 1) || 1;
  const printed = ref.printed_page ?? '';
  const label = ref.label || fallbackLabel || `${ref.file.split('/').pop()} P.${page}`;
  return `<button type="button" class="pdf-chip"
    data-pdf-file="${escHtml(ref.file)}"
    data-pdf-page="${page}"
    data-pdf-printed-page="${escHtml(printed)}"
    data-pdf-label="${escHtml(label)}">${escHtml(label)}</button>`;
}

async function loadAllDatasets() {
  const banner = document.getElementById('bootBanner');
  const targets = [
    ['toc', './data/textbook_toc.json'],
    ['slides', './data/slides_index.json'],
    ['curriculum', './data/curriculum.json'],
    ['questions', './data/questions.json'],
    ['digests', './data/digests.json'],
    ['manuals', './data/manuals.json'],
    ['flashcards', './data/flashcards.json'],
    ['templates', './data/templates.json'],
  ];

  const results = await Promise.allSettled(targets.map(([, url]) => fetchJsonSafe(url)));
  const missing = [];

  results.forEach((res, idx) => {
    const [key, url] = targets[idx];
    if (res.status === 'fulfilled') {
      const val = res.value;
      app.data.loadedFlags[key] = true;
      if (key === 'toc') {
        app.data.toc = val;
      } else if (key === 'slides') {
        app.data.slides = val;
      } else if (key === 'curriculum') {
        app.data.curriculum = val;
      } else if (key === 'questions') {
        app.data.exams = Array.isArray(val?.exams) ? val.exams : [];
        app.data.questions = Array.isArray(val) ? val : (val.questions || val.items || []);
        app.data.questionById = new Map(app.data.questions.map((q) => [q.id, q]));
      } else if (key === 'digests') {
        const list = Array.isArray(val?.digests) ? val.digests : [];
        app.data.digests = new Map(list.map((d) => [d.id, d]));
        app.data.questionDigestMap = val?.question_map || {};
      } else if (key === 'manuals') {
        app.data.manuals = Array.isArray(val) ? val : (val.manuals || val.items || []);
      } else if (key === 'flashcards') {
        app.data.flashcards = Array.isArray(val) ? val : (val.flashcards || val.items || val.cards || []);
      } else if (key === 'templates') {
        app.data.templates = Array.isArray(val) ? val : (val.items || val.templates || []);
      }
    } else {
      app.data.loadedFlags[key] = false;
      missing.push(`${url} (${res.reason?.message || '加载失败'})`);
    }
  });

  if (banner) {
    if (missing.length === 0) {
      banner.classList.add('hidden');
    } else if (window.location.protocol === 'file:') {
      banner.innerHTML = `<div class="boot-title">FILE:// PROTOCOL BLOCKED</div>
        <div class="boot-sub">当前通过 <code>file://</code> 直接打开，浏览器阻止读取 <code>data/*.json</code>。请双击 <code>start_pc.bat</code> 或 Termux 运行 <code>bash start_termux.sh</code> 打开。</div>`;
    } else {
      banner.innerHTML = `<div class="boot-title">部分数据文件尚未就绪 (${missing.length}/${targets.length})</div>
        <div class="boot-sub">${missing.map(escHtml).join('<br>')}</div>`;
    }
  }

  buildSearchCaches();
  updateTopStats();
  renderCurrentTab();
}

function buildSearchCaches() {
  const qCache = new Map();
  for (const q of app.data.questions || []) {
    const optText = Array.isArray(q.options)
      ? q.options.map((o) => (typeof o === 'string' ? o : `${o.key || ''} ${o.text || o.html || ''}`)).join(' ')
      : '';
    const rubricText = Array.isArray(q.rubric_steps)
      ? q.rubric_steps.map((r) => (typeof r === 'string' ? r : r.step || '')).join(' ')
      : '';
    const coreRaw = `${q.id || ''} ${q.exam_id || ''} ${q.cluster_label || ''} ${(q.topics || []).join(' ')} ${(q.subtopics || []).join(' ')} ${q.stem_html || ''} ${optText}`;
    const solRaw = `${q.hint1 || ''} ${q.hint2 || ''} ${q.answer || ''} ${q.answer_html || ''} ${q.explanation_html || ''} ${rubricText}`;
    qCache.set(q.id, {
      core: normalizeSearchCore(coreRaw),
      sol: normalizeSearchCore(solRaw),
    });
  }
  app.data.searchCache = {
    questions: qCache,
    slides: (app.data.slides?.pages || []).map((p) => ({
      item: p,
      norm: normalizeSearchCore(`${p.name || ''} ${p.title || ''} ${(p.keywords || []).join(' ')} ${p.text || ''}`),
      titleKwNorm: normalizeSearchCore(`${p.name || ''} ${p.title || ''} ${(p.keywords || []).join(' ')}`),
    })),
    toc: (app.data.toc?.entries || app.data.toc?.toc || []).map((it) => {
      const pdfP = Number(it.pdf_page ?? it.page ?? 1);
      const prP = getMappedPrintedPage(pdfP, app.data.toc?.entries || [], COURSE_CONFIG.textbook.pageZones);
      return {
        item: it,
        norm: normalizeSearchCore(`${it.title || ''} P.${prP ?? ''} ${prP ?? ''} PDF${pdfP} ${pdfP} s${it.stage || ''}`),
      };
    }),
    lessons: (app.data.curriculum?.stages || []).flatMap((st, sIdx) =>
      (st.lessons || []).map((les) => {
        const topicText = (les.topics || []).map((t) => `${t.title || ''} ${t.intro || ''} ${t.body || ''} ${(t.hooks || []).map((h) => `${h.q || ''} ${h.a || ''}`).join(' ')}`).join(' ');
        return {
          stageCode: st.code,
          stageIdx: sIdx,
          lesson: les,
          norm: normalizeSearchCore(`${st.title || ''} ${les.id || ''} ${les.title || ''} ${les.summary || ''} ${topicText} ${(les.textbook_formulas || []).map(f => f.terms.join(' ')).join(' ')}`),
        };
      })
    ),
    digests: Array.from(app.data.digests?.values?.() || []).map((d) => ({
      digest: d,
      norm: normalizeSearchCore(`${d.id || ''} ${d.title || ''} ${d.one_liner || ''} ${(d.rules || []).join(' ')} ${d.core_formula || ''} ${d.deep_principle || ''}`),
    })),
    manuals: (app.data.manuals || []).map((m, idx) => ({
      idx,
      manual: m,
      norm: normalizeSearchCore(`${m.title || ''} ${m.subtitle || ''} ${m.html || ''}`),
    })),
    flashcards: (app.data.flashcards || []).map((c, idx) => ({
      idx,
      card: c,
      norm: normalizeSearchCore(`${c.deck_label || ''} ${c.front_html || c.front || ''} ${c.back_html || c.back || ''}`),
    })),
    templates: (app.data.templates || []).map((t, idx) => ({
      idx,
      tpl: t,
      norm: normalizeSearchCore(`${t.title || ''} ${t.category_label || ''} ${t.summary || ''} ${t.content_html || t.code_raw || ''}`),
    })),
  };
}

/* ---------------- Tab Routing ---------------- */
function syncTabActiveClasses(tabName) {
  document.querySelectorAll('.nav-btn[data-tab], .bnav-btn[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.id === `pane-${tabName}`);
  });
}

function switchTab(tabName, { recordHistory = true } = {}) {
  if (app.ui.appearanceOpen) setAppearanceOpen(false, { fromPopstate: true });
  if (app.ui.quizAdvOpen) setQuizAdvOpen(false, { fromPopstate: true });

  if (recordHistory && tabName !== app.tab) {
    pushViewHistory(captureCurrentViewSnapshot());
  }
  app.tab = tabName;
  syncTabActiveClasses(tabName);
  renderCurrentTab();
  updateTopbarChrome();
  scrollWorkspaceTop();
}

function renderCurrentTab() {
  if (app.tab === 'curriculum') renderCurriculum();
  else if (app.tab === 'visualizers') renderVisualizers();
  else if (app.tab === 'quiz') renderQuiz();
  else if (app.tab === 'library') renderLibrary();
  else if (app.tab === 'flashcards') renderFlashcards();
  else if (app.tab === 'sync') renderSync();
}

/* ---------------- 01 Curriculum (Interactive Textbook Replacement + Evidence-Based Mastery) ---------------- */
function getLessonChecks(les) {
  if (Array.isArray(les?.checks) && les.checks.length) return les.checks;
  if (les?.mini_check) return [les.mini_check];
  return [];
}

function getLessonCheckAnswers(les) {
  const rec = app.state.lessons[les.id] || {};
  const map = { ...(rec.checks || {}) };
  if (map[0] === undefined && rec.miniChoice !== undefined && rec.miniChoice !== null) {
    map[0] = rec.miniChoice;
  }
  return map;
}

function getLessonMastery(les) {
  const rec = app.state.lessons[les.id] || {};
  const checks = getLessonChecks(les);
  const ansMap = getLessonCheckAnswers(les);
  let answeredCount = 0;
  let passedCount = 0;
  checks.forEach((ck, i) => {
    const chosen = ansMap[i];
    if (chosen !== undefined && chosen !== null) {
      answeredCount += 1;
      if (Number(chosen) === Number(ck.correct)) passedCount += 1;
    }
  });
  const allPassed = checks.length > 0 && passedCount === checks.length;
  const manualMastered = Boolean(rec.manualMastered);
  const isMastered = allPassed || manualMastered;
  const status = isMastered ? 'mastered' : (answeredCount > 0 ? 'learning' : 'todo');
  return { total: checks.length, answeredCount, passedCount, allPassed, manualMastered, isMastered, status, ansMap };
}

function shortenRefLabel(ref) {
  const raw = String(ref?.label || '').trim();
  if (!raw) return '打开文档';
  return raw
    .replace(/^浙大五版\s+/, '')
    .replace(/\s*·\s*/, ' ')
    .replace(/（[^）]{14,}）/g, '');
}

function renderTopicBlockHtml(les, topic, tidx, totalTopics, showAll) {
  const tbFile = app.data.toc?.pdf_file || 'pdfs/textbook/概率论与数理统计_浙大五版_前8章及附表.pdf';
  const introHtml = topic.intro
    ? `<div class="topic-intro">${renderInlineMd(topic.intro)}</div>`
    : '';

  let bodyHtml = '';
  if (Array.isArray(topic.steps) && topic.steps.length) {
    bodyHtml = `<div class="code-steps-list">
      ${topic.steps.map((st, si) => {
        const tblHtml = st.table && Array.isArray(st.table.headers) && Array.isArray(st.table.rows)
          ? `<div class="table-wrap" style="margin:8px 0;">
              <table class="topic-mini-table">
                <thead><tr>${st.table.headers.map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>
                <tbody>${st.table.rows.map((row) => `<tr>${row.map((c) => `<td>${renderInlineMd(c)}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </div>`
          : '';
        const resKind = st.result_type === 'error' ? 'is-error' : (st.result_type === 'warn' ? 'is-warn' : 'is-ok');
        const resIcon = st.result_type === 'error' ? '✗' : (st.result_type === 'warn' ? '!' : '▸');
        const resHtml = st.result
          ? `<div class="code-step-result ${resKind}"><span class="tabular" style="font-weight:800;margin-right:4px;">${resIcon}</span>${renderInlineMd(st.result)}</div>`
          : '';
        const codeBlockHtml = st.formula
          ? `<div class="prob-formula-box">
              ${st.formula_title ? `<div class="prob-formula-title">${escHtml(st.formula_title)}</div>` : ''}
              <div>${renderInlineMd(st.formula)}</div>
              ${resHtml}
            </div>`
          : (st.code
            ? `<div class="topic-code-wrap" style="margin:8px 0 0;">
                <div class="topic-code-head">
                  <span class="tabular muted">${escHtml(st.code_title || '核心公式 / 步骤')}</span>
                </div>
                <pre><code>${escHtml(st.code)}</code></pre>
                ${resHtml}
              </div>`
            : resHtml);
        return `<div class="code-step-card">
          <div class="code-step-head">
            <span class="code-step-badge tabular">STEP ${si + 1}</span>
            <strong>${escHtml(st.title || '')}</strong>
          </div>
          ${st.text ? `<div class="code-step-desc">${renderInlineMd(st.text)}</div>` : ''}
          ${tblHtml}
          ${codeBlockHtml}
        </div>`;
      }).join('')}
    </div>`;
  } else {
    const pointsHtml = Array.isArray(topic.points) && topic.points.length
      ? `<ul class="topic-points">${topic.points.map((p) => `<li>${renderInlineMd(p)}</li>`).join('')}</ul>`
      : '';
    const codeHtml = topic.code
      ? `<div class="topic-code-wrap">
          <div class="topic-code-head">
            <span class="tabular muted">${escHtml(topic.code_title || '核心公式')}</span>
            <button type="button" class="btn-link-inline" data-copy-topic-code="${escHtml(les.id)}" data-topic-idx="${tidx}">复制公式</button>
          </div>
          <pre><code>${escHtml(topic.code)}</code></pre>
        </div>`
      : '';
    bodyHtml = `${topic.summary ? `<p class="topic-summary">${renderInlineMd(topic.summary)}</p>` : ''}${pointsHtml}${codeHtml}`;
  }

  const hooksHtml = Array.isArray(topic.hooks) && topic.hooks.length
    ? `<div class="lesson-hooks">
        <div class="lesson-hooks-lbl">常见疑问（点击展开）</div>
        ${topic.hooks.map((h) => `<details class="lesson-hook">
          <summary class="lesson-hook-q">${renderInlineMd(h.q || '')}</summary>
          <div class="lesson-hook-a">${renderInlineMd(h.a || '')}</div>
        </details>`).join('')}
      </div>`
    : '';

  const bg = topic.book_guide || null;
  const bgPdfPg = bg ? (Number(bg.pdf_page ?? bg.page) || 1) : 1;
  const bgDispPg = bg
    ? (bg.printed_page != null
      ? Number(bg.printed_page)
      : getMappedPrintedPage(bgPdfPg, app.data.toc?.entries || [], COURSE_CONFIG.textbook.pageZones))
    : null;
  const bgBtnText = bgDispPg != null ? `打开原书 P.${bgDispPg}` : `打开原书 PDF P.${bgPdfPg}`;
  const bookGuideHtml = bg
    ? `<div class="topic-book-fallback">
        <div class="topic-book-txt">
          <strong>还没完全看懂？</strong>翻原书 ${escHtml(bg.section || '')}：${escHtml(bg.tip || '')}
        </div>
        <button type="button" class="btn btn-sm pdf-chip" style="flex-shrink:0;"
          data-pdf-file="${escHtml(tbFile)}"
          data-pdf-page="${bgPdfPg}"
          data-pdf-printed-page="${bgDispPg != null ? bgDispPg : ''}"
          data-pdf-label="${escHtml(bg.label || `${COURSE_CONFIG.textbook.shortName} P.${bgDispPg ?? bgPdfPg} · ${bg.section || ''}`)}">
          ${escHtml(bgBtnText)}
        </button>
      </div>`
    : '';

  const navFoot = !showAll
    ? `<div class="topic-step-foot">
        <button type="button" class="btn btn-sm" data-lesson-topic="${escHtml(les.id)}" data-topic-idx="${tidx - 1}" ${tidx <= 0 ? 'disabled' : ''}>← 上一要点</button>
        ${tidx < totalTopics - 1
          ? `<button type="button" class="btn btn-sm btn-primary" data-lesson-topic="${escHtml(les.id)}" data-topic-idx="${tidx + 1}">下一要点：${escHtml(les.topics[tidx + 1]?.short_title || les.topics[tidx + 1]?.title || '')} →</button>`
          : `<button type="button" class="btn btn-sm btn-primary" data-scroll-checks="${escHtml(les.id)}">进入随堂检验 ↓</button>`}
      </div>`
    : '';

  return `<div class="topic-panel">
    ${showAll ? `<div class="topic-all-head"><span class="tabular">${tidx + 1}.</span> ${escHtml(topic.title || '')}</div>` : ''}
    ${introHtml}
    ${bodyHtml}
    ${hooksHtml}
    ${bookGuideHtml}
    ${navFoot}
  </div>`;
}

function renderLessonCardHtml(stage, les, lidx) {
  const mastery = getLessonMastery(les);
  const lUi = app.ui.lessonOpen[les.id] || { topicIdx: 0, showAllTopics: false, example: false, stepIdx: 0 };
  const topics = Array.isArray(les.topics) ? les.topics : [];
  const topicIdx = Math.min(Math.max(0, lUi.topicIdx || 0), Math.max(0, topics.length - 1));
  const we = les.worked_example || null;
  const steps = Array.isArray(we?.walkthrough_steps) ? we.walkthrough_steps : [];
  const stepIdx = Math.min(Math.max(0, lUi.stepIdx || 0), Math.max(0, steps.length - 1));
  const checks = getLessonChecks(les);
  const tbFile = app.data.toc?.pdf_file || 'pdfs/textbook/概率论与数理统计_浙大五版_前8章及附表.pdf';
  const lessonQids = Array.isArray(les.linked_question_ids) && les.linked_question_ids.length
    ? les.linked_question_ids
    : (stage.linked_question_ids || []);

  // Status badge on header (evidence-based, never arbitrary)
  let statusBadgeHtml = '';
  if (mastery.isMastered) {
    statusBadgeHtml = `<span class="lesson-status-pill is-mastered" title="已通过本节随堂检验或手动标为掌握">✓ 已掌握</span>`;
  } else if (mastery.status === 'learning') {
    statusBadgeHtml = `<button type="button" class="lesson-status-pill is-learning" data-scroll-checks="${escHtml(les.id)}" title="前往完成剩余随堂检验">学习中 · ${mastery.passedCount}/${mastery.total}</button>`;
  } else {
    statusBadgeHtml = `<button type="button" class="lesson-status-pill is-todo" data-scroll-checks="${escHtml(les.id)}" title="完成底部随堂检验即可自动掌握">待自测 0/${mastery.total}</button>`;
  }

  // Layer 1: Structured knowledge topics (with segmented tabs + "expand all" option)
  let knowledgeHtml = '';
  if (topics.length) {
    const tabBtns = topics.map((t, ti) => `<button type="button" class="topic-tab ${!lUi.showAllTopics && ti === topicIdx ? 'active' : ''}" data-lesson-topic="${escHtml(les.id)}" data-topic-idx="${ti}">
      <span class="tabular">${ti + 1}.</span> ${escHtml(t.short_title || t.title || '')}
    </button>`).join('');
    const panelsHtml = lUi.showAllTopics
      ? topics.map((t, ti) => renderTopicBlockHtml(les, t, ti, topics.length, true)).join('')
      : renderTopicBlockHtml(les, topics[topicIdx], topicIdx, topics.length, false);
    knowledgeHtml = `<div class="lesson-step-block">
      <div class="topic-bar-row">
        <div class="topic-tabs" role="tablist" aria-label="本节核心知识点">${tabBtns}</div>
        <button type="button" class="btn-link-inline topic-mode-toggle" data-toggle-all-topics="${escHtml(les.id)}">
          ${lUi.showAllTopics ? '分步阅读' : '展开全部'}
        </button>
      </div>
      ${panelsHtml}
    </div>`;
  } else if (les.core_idea) {
    knowledgeHtml = `<div class="lesson-step-block"><p style="margin:4px 0;">${renderInlineMd(les.core_idea)}</p></div>`;
  }

  // Layer 2: Worked example (collapsible math walkthrough)
  const exHtml = we
    ? `<div class="lesson-step-block">
        <div class="lesson-subhead">
          <button type="button" class="btn btn-sm ${lUi.example ? 'btn-primary' : ''}" data-toggle-example="${escHtml(les.id)}">
            ${lUi.example ? '收起经典例题推演' : `经典例题推演：${escHtml(we.title || '完整示例')}`}
          </button>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${we.source_ref ? renderPdfChip({ ...we.source_ref, label: shortenRefLabel(we.source_ref) }) : ''}
          </div>
        </div>
        ${
          lUi.example
            ? `<div class="walkthrough-box">
                <div class="topic-code-head" style="margin-bottom:6px;">
                  <strong>${escHtml(we.title || '')}</strong>
                </div>
                ${we.problem_html ? `<div class="q-stem" style="margin-bottom:8px;">${we.problem_html}</div>` : ''}
                ${we.solution_formula ? `<div class="prob-formula-box">${renderInlineMd(we.solution_formula)}</div>` : ''}
                ${
                  steps.length
                    ? `<div class="walk-step-text">
                        <div class="tabular muted" style="font-size:0.78em;font-weight:700;margin-bottom:4px;">推演步骤 ${stepIdx + 1} / ${steps.length}</div>
                        <div>${renderInlineMd(steps[stepIdx])}</div>
                      </div>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button type="button" class="btn btn-sm" data-walk-lesson="${escHtml(les.id)}" data-walk-dir="-1" ${stepIdx === 0 ? 'disabled' : ''}>← 上一步</button>
                        <button type="button" class="btn btn-sm btn-primary" data-walk-lesson="${escHtml(les.id)}" data-walk-dir="1" ${stepIdx >= steps.length - 1 ? 'disabled' : ''}>下一步 →</button>
                      </div>`
                    : ''
                }
              </div>`
            : ''
        }
      </div>`
    : '';

  // Layer 3: Pitfalls
  const pitfallsHtml = Array.isArray(les.pitfalls) && les.pitfalls.length
    ? `<div class="lesson-step-block">
        <div class="lesson-sec-title">易错边界与反例</div>
        <ul class="pitfall-list">${les.pitfalls.map((p) => `<li>${renderInlineMd(p)}</li>`).join('')}</ul>
      </div>`
    : '';

  // Layer 4: Multi-question checks + evidence-based mastery completion bridge
  const nextLesson = (stage.lessons || [])[lidx + 1] || null;
  const checksHtml = checks.length
    ? `<div class="lesson-step-block" id="checks-${escHtml(les.id)}">
        <div class="lesson-subhead" style="margin-bottom:8px;">
          <span class="lesson-sec-title" style="margin:0;">随堂检验 <span class="muted tabular" style="font-weight:400;">（全部答对自动标记掌握 · 当前 ${mastery.passedCount}/${checks.length}）</span></span>
          <div style="display:flex;gap:10px;align-items:center;">
            ${!mastery.isMastered
              ? `<button type="button" class="btn-link-inline muted" data-manual-master="${escHtml(les.id)}">已熟知？直接标为掌握</button>`
              : ''}
            ${mastery.answeredCount > 0 || mastery.manualMastered
              ? `<button type="button" class="btn-link-inline muted" data-reset-lesson="${escHtml(les.id)}">重置自测</button>`
              : ''}
          </div>
        </div>
        <div class="lesson-checks-list">
          ${checks.map((ck, qi) => {
            const chosen = mastery.ansMap[qi];
            const hasAns = chosen !== undefined && chosen !== null;
            return `<div class="lesson-check-item">
              <div class="lesson-check-q"><span class="tabular muted">${qi + 1}.</span> ${renderInlineMd(ck.q || '')}</div>
              <div class="opt-list">
                ${(ck.choices || []).map((c, ci) => {
                  let cls = 'opt-btn';
                  if (hasAns) {
                    if (ci === ck.correct) cls += Number(chosen) === ci ? ' selected-ok' : ' reveal-ok';
                    else if (ci === Number(chosen)) cls += ' selected-bad';
                  }
                  const letter = String.fromCharCode(65 + ci);
                  return `<button type="button" class="${cls}" data-mc-lesson="${escHtml(les.id)}" data-mc-qidx="${qi}" data-mc-choice="${ci}">
                    <span class="opt-key">${letter}</span>
                    <span>${renderInlineMd(c)}</span>
                  </button>`;
                }).join('')}
              </div>
              ${hasAns
                ? `<div class="disc-panel"><strong>${Number(chosen) === ck.correct ? '正确' : '解析'}：</strong>${renderInlineMd(ck.explain || '')}</div>`
                : ''}
            </div>`;
          }).join('')}
        </div>
        ${mastery.isMastered
          ? `<div class="lesson-mastered-bar">
              <span><strong>✓ 本节已掌握</strong>${mastery.allPassed ? '（随堂检验全部通过）' : '（已手动标记掌握）'}</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${lessonQids.length ? `<button type="button" class="btn btn-sm btn-accent" data-goto-lesson-quiz="${escHtml(les.id)}">练本节关联真题 (${lessonQids.length}题) →</button>` : ''}
                ${nextLesson ? `<button type="button" class="btn btn-sm" data-scroll-lesson="${escHtml(nextLesson.id)}">下一节 →</button>` : ''}
              </div>
            </div>`
          : ''}
      </div>`
    : '';

  return `<article class="lesson-card ${mastery.isMastered ? 'is-mastered' : ''}" id="lesson-${escHtml(les.id)}" data-lesson-idx="${lidx}">
    <div class="lesson-head">
      <div style="min-width:0;flex:1;">
        <div class="lesson-title-line">
          <span class="tag tag-dark tabular">L${escHtml(stage.code)}.${lidx + 1}</span>
          <strong>${escHtml(les.title || '')}</strong>
        </div>
      </div>
      <div style="flex-shrink:0;">${statusBadgeHtml}</div>
    </div>
    <div class="lesson-body">
      ${les.textbook_formulas?.length ? `<details class="lesson-step-block">
        <summary>浙大第五版 · 公式与原书页码（${les.textbook_formulas.length}）</summary>
        ${les.textbook_formulas.map(f => `<p>${renderPdfChip({
          file: app.data.toc?.pdf_file, page: f.printed_page + app.data.toc.page_offset,
          printed_page: f.printed_page, label: f.terms[0] + ' · P.' + f.printed_page
        })} ${renderInlineMd(f.text)}</p>`).join('')}
      </details>` : ''}
      ${knowledgeHtml}
      ${exHtml}
      ${pitfallsHtml}
      ${checksHtml}
    </div>
  </article>`;
}

function updateSingleLessonCard(lid) {
  const stages = app.data.curriculum?.stages || [];
  const activeIdx = Math.min(stages.length - 1, Math.max(0, app.ui.activeStageIdx));
  const stage = stages[activeIdx];
  if (!stage) return;
  const lessons = stage.lessons || [];
  const lidx = lessons.findIndex((l) => l.id === lid);
  if (lidx < 0) return;

  const existing = document.getElementById(`lesson-${lid}`);
  if (existing) {
    existing.outerHTML = renderLessonCardHtml(stage, lessons[lidx], lidx);
    const updated = document.getElementById(`lesson-${lid}`);
    if (updated) renderMathIn(updated);
  }
  const done = lessons.filter((l) => getLessonMastery(l).isMastered).length;
  const pill = document.querySelector(`.stage-pill[data-stage-idx="${activeIdx}"] .stage-pill-prog`);
  if (pill) {
    pill.textContent = `${done}/${lessons.length}`;
    pill.classList.toggle('done', lessons.length > 0 && done === lessons.length);
  }
  const progEl = document.getElementById('stageSummaryProg');
  if (progEl) {
    const linkedIds = stage.linked_question_ids || [];
    const qOk = linkedIds.filter((qid) => app.state.questions[qid]?.isRight === true).length;
    progEl.textContent = `课时掌握 ${done}/${lessons.length} · 关联真题 ${qOk}/${linkedIds.length}`;
  }
}

function renderCurriculum() {
  const pane = document.getElementById('pane-curriculum');
  if (!pane) return;

  const stages = app.data.curriculum?.stages || [];
  if (!stages.length) {
    pane.innerHTML = `<div class="card">课程数据 <code>data/curriculum.json</code> 暂未加载或为空。</div>`;
    return;
  }

  const activeIdx = Math.min(stages.length - 1, Math.max(0, app.ui.activeStageIdx));
  const stage = stages[activeIdx];
  const lessons = stage.lessons || [];

  const railHtml = stages
    .map((st, idx) => {
      const code = st.code || String(idx).padStart(2, '0');
      const shortName = STAGE_SHORT_NAMES[code] || String(st.title || '').split(/[：:]/)[0].slice(0, 5);
      const ls = st.lessons || [];
      const done = ls.filter((l) => getLessonMastery(l).isMastered).length;
      const allDone = ls.length > 0 && done === ls.length;
      return `<button type="button" class="stage-pill ${idx === activeIdx ? 'active' : ''}" data-stage-idx="${idx}" title="${escHtml(st.chapter_range || st.title || '')}">
        <span class="stage-pill-code tabular">${escHtml(code)}</span>
        <span class="stage-pill-name">${escHtml(shortName)}</span>
        ${st.chapter_short ? `<span class="stage-pill-ch tabular">${escHtml(st.chapter_short)}</span>` : ''}
        <span class="stage-pill-prog tabular ${allDone ? 'done' : ''}">${done}/${ls.length}</span>
      </button>`;
    })
    .join('');

  const tbChips = (stage.textbook_refs || []).map((r) => renderPdfChip({ ...r, label: shortenRefLabel(r) })).join('');
  const slideChips = (stage.slide_refs || []).map((r) => renderPdfChip({ ...r, label: shortenRefLabel(r) })).join('');
  const vizBtns = (stage.visualizer_ids || [])
    .map((vid) => {
      const meta = VISUALIZERS.find((v) => v.id === vid);
      return `<button type="button" class="btn btn-sm" data-open-viz="${escHtml(vid)}">${escHtml(meta ? meta.title.split('：')[0].slice(0, 14) : vid)}</button>`;
    })
    .join('');
  const refTotal = (stage.textbook_refs?.length || 0) + (stage.slide_refs?.length || 0) + (stage.visualizer_ids?.length || 0);

  const linkedIds = stage.linked_question_ids || [];
  const stLessonsDone = lessons.filter((l) => getLessonMastery(l).isMastered).length;
  const stQRight = linkedIds.filter((qid) => app.state.questions[qid]?.isRight === true).length;
  const lessonsHtml = lessons.map((les, lidx) => renderLessonCardHtml(stage, les, lidx)).join('');

  pane.innerHTML = `
    <div class="stage-rail" id="stageRail" role="tablist" aria-label="8关课程导航">${railHtml}</div>

    <div class="stage-summary-strip card card-strict">
      <div class="stage-summary-head">
        <div style="min-width:0;">
          <div class="tag-row" style="margin-bottom:4px;">
            <span class="tag tag-accent tabular">Stage ${escHtml(stage.code)}</span>
            ${stage.chapter_range ? `<span class="tag tag-chapter">${escHtml(stage.chapter_range)}</span>` : ''}
            <span class="tag tabular" id="stageSummaryProg">课时掌握 ${stLessonsDone}/${lessons.length} · 关联真题 ${stQRight}/${linkedIds.length}</span>
          </div>
          <h2 class="card-title">${escHtml(stage.title || '')}</h2>
        </div>
        <button type="button" class="btn btn-accent btn-sm" data-goto-stage-quiz="${activeIdx}" ${linkedIds.length ? '' : 'disabled'}>
          刷本关真题 (${linkedIds.length}题) →
        </button>
      </div>
      <p class="stage-goal">${renderInlineMd(stage.goal || '')}</p>
      <details class="stage-refs-details">
        <summary class="stage-refs-summary">查阅本关原书 · 课件 · 交互图解（共 ${refTotal} 项，按需展开）</summary>
        <div class="stage-refs-body">
          ${tbChips ? `<div class="ref-line"><span class="ref-lbl">原书</span><div class="ref-chips-wrap">${tbChips}</div></div>` : ''}
          ${slideChips ? `<div class="ref-line"><span class="ref-lbl">课件</span><div class="ref-chips-wrap">${slideChips}</div></div>` : ''}
          ${vizBtns ? `<div class="ref-line"><span class="ref-lbl">图解</span><div class="ref-chips-wrap">${vizBtns}</div></div>` : ''}
          <div style="margin-top:2px;">
            <button type="button" class="btn-link-inline" style="margin-left:0;" data-open-toc-stage="${escHtml(stage.code)}">在原书目录中定位本关全部章节 →</button>
          </div>
        </div>
      </details>
    </div>

    <div id="curriculumLessonsHost">${lessonsHtml}</div>

    <div class="card">
      <div class="card-hdr">
        <h3 class="card-title">本关关联真题（共 ${linkedIds.length} 题 · 已掌握 ${stQRight} 题）</h3>
        <button type="button" class="btn btn-primary btn-sm" data-goto-stage-quiz="${activeIdx}" ${linkedIds.length ? '' : 'disabled'}>
          集中刷本关真题 →
        </button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${linkedIds.map((qid) => {
          const rec = app.state.questions[qid];
          let cls = 'btn btn-sm tabular';
          if (rec?.isRight === true) cls += ' btn-ok';
          else if (rec?.wrong) cls += ' btn-bad';
          return `<button type="button" class="${cls}" data-jump-qid="${escHtml(qid)}">${escHtml(qid)}</button>`;
        }).join('')}
      </div>
    </div>
  `;

  const activePill = pane.querySelector('.stage-pill.active');
  if (activePill && typeof activePill.scrollIntoView === 'function') {
    activePill.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'center' });
  }
  renderMathIn(pane);
}


function bindCurriculumDelegation() {
  const pane = document.getElementById('pane-curriculum');
  if (!pane) return;

  pane.addEventListener('click', (e) => {
    const stageBtn = e.target.closest('[data-stage-idx]');
    if (stageBtn) {
      app.ui.activeStageIdx = Number(stageBtn.dataset.stageIdx) || 0;
      renderCurriculum();
      return;
    }

    const topicBtn = e.target.closest('[data-lesson-topic]');
    if (topicBtn) {
      const lid = topicBtn.dataset.lessonTopic;
      const tidx = Math.max(0, Number(topicBtn.dataset.topicIdx) || 0);
      const fromStepFoot = Boolean(topicBtn.closest('.topic-step-foot'));
      const cur = app.ui.lessonOpen[lid] || { topicIdx: 0, showAllTopics: false, example: false, stepIdx: 0 };
      app.ui.lessonOpen[lid] = { ...cur, topicIdx: tidx, showAllTopics: false };
      updateSingleLessonCard(lid);
      requestAnimationFrame(() => {
        const card = document.getElementById(`lesson-${lid}`);
        const target = card?.querySelector('.lesson-step-block') || card;
        if (target) {
          scrollElementIntoReadingView(fromStepFoot ? card : target, {
            offset: 12,
            onlyIfOutOfView: !fromStepFoot,
          });
        }
      });
      return;
    }

    const allTopicsBtn = e.target.closest('[data-toggle-all-topics]');
    if (allTopicsBtn) {
      const lid = allTopicsBtn.dataset.toggleAllTopics;
      const cur = app.ui.lessonOpen[lid] || { topicIdx: 0, showAllTopics: false, example: false, stepIdx: 0 };
      app.ui.lessonOpen[lid] = { ...cur, showAllTopics: !cur.showAllTopics };
      updateSingleLessonCard(lid);
      return;
    }

    const copyStepBtn = e.target.closest('[data-copy-step-code]');
    if (copyStepBtn) {
      const lid = copyStepBtn.dataset.copyStepCode;
      const tidx = Number(copyStepBtn.dataset.topicIdx) || 0;
      const sidx = Number(copyStepBtn.dataset.stepIdx) || 0;
      const stages = app.data.curriculum?.stages || [];
      for (const st of stages) {
        const les = (st.lessons || []).find((l) => l.id === lid);
        const code = les?.topics?.[tidx]?.steps?.[sidx]?.code;
        if (code) { copyText(code); break; }
      }
      return;
    }

    const copyTopicBtn = e.target.closest('[data-copy-topic-code]');
    if (copyTopicBtn) {
      const lid = copyTopicBtn.dataset.copyTopicCode;
      const tidx = Number(copyTopicBtn.dataset.topicIdx) || 0;
      const stages = app.data.curriculum?.stages || [];
      for (const st of stages) {
        const les = (st.lessons || []).find((l) => l.id === lid);
        if (les?.topics?.[tidx]?.code) { copyText(les.topics[tidx].code); break; }
      }
      return;
    }

    const copyWeBtn = e.target.closest('[data-copy-lesson-we]');
    if (copyWeBtn) {
      const lid = copyWeBtn.dataset.copyLessonWe;
      const stages = app.data.curriculum?.stages || [];
      for (const st of stages) {
        const les = (st.lessons || []).find((l) => l.id === lid);
        if (les?.worked_example?.code_raw) { copyText(les.worked_example.code_raw); break; }
      }
      return;
    }

    const scrollChecksBtn = e.target.closest('[data-scroll-checks]');
    if (scrollChecksBtn) {
      const target = document.getElementById(`checks-${scrollChecksBtn.dataset.scrollChecks}`);
      if (target) scrollElementIntoReadingView(target, { offset: 12 });
      return;
    }

    const scrollLessonBtn = e.target.closest('[data-scroll-lesson]');
    if (scrollLessonBtn) {
      const target = document.getElementById(`lesson-${scrollLessonBtn.dataset.scrollLesson}`);
      if (target) scrollElementIntoReadingView(target, { offset: 12 });
      return;
    }

    const exBtn = e.target.closest('[data-toggle-example]');
    if (exBtn) {
      const lid = exBtn.dataset.toggleExample;
      const cur = app.ui.lessonOpen[lid] || { topicIdx: 0, showAllTopics: false, example: false, stepIdx: 0 };
      app.ui.lessonOpen[lid] = { ...cur, example: !cur.example };
      updateSingleLessonCard(lid);
      return;
    }

    const walkBtn = e.target.closest('[data-walk-lesson]');
    if (walkBtn) {
      const lid = walkBtn.dataset.walkLesson;
      const dir = Number(walkBtn.dataset.walkDir) || 0;
      const cur = app.ui.lessonOpen[lid] || { topicIdx: 0, showAllTopics: false, example: true, stepIdx: 0 };
      app.ui.lessonOpen[lid] = { ...cur, example: true, stepIdx: Math.max(0, (cur.stepIdx || 0) + dir) };
      updateSingleLessonCard(lid);
      return;
    }

    const mcBtn = e.target.closest('[data-mc-lesson]');
    if (mcBtn) {
      const lid = mcBtn.dataset.mcLesson;
      const qi = Number(mcBtn.dataset.mcQidx) || 0;
      const ci = Number(mcBtn.dataset.mcChoice);
      const prev = app.state.lessons[lid] || {};
      const nextChecks = { ...(prev.checks || {}) };
      if (nextChecks[0] === undefined && prev.miniChoice !== undefined && prev.miniChoice !== null) {
        nextChecks[0] = prev.miniChoice;
      }
      nextChecks[qi] = ci;
      const stages = app.data.curriculum?.stages || [];
      let lesObj = null;
      for (const st of stages) {
        const f = (st.lessons || []).find((l) => l.id === lid);
        if (f) { lesObj = f; break; }
      }
      const allChecks = getLessonChecks(lesObj);
      const allPassed = allChecks.length > 0 && allChecks.every((ck, i) => Number(nextChecks[i]) === Number(ck.correct));
      app.state.lessons[lid] = {
        ...prev,
        checks: nextChecks,
        miniChoice: nextChecks[0],
        completed: allPassed || Boolean(prev.manualMastered),
        updatedAt: Date.now(),
      };
      markStateChanged(true);
      updateSingleLessonCard(lid);
      if (allPassed) showToast('随堂检验全部通过，本节已自动标记为「已掌握」');
      return;
    }

    const manualMasterBtn = e.target.closest('[data-manual-master]');
    if (manualMasterBtn) {
      const lid = manualMasterBtn.dataset.manualMaster;
      const prev = app.state.lessons[lid] || {};
      app.state.lessons[lid] = { ...prev, manualMastered: true, completed: true, updatedAt: Date.now() };
      markStateChanged(true);
      updateSingleLessonCard(lid);
      showToast('已标记为掌握');
      return;
    }

    const resetLesBtn = e.target.closest('[data-reset-lesson]');
    if (resetLesBtn) {
      const lid = resetLesBtn.dataset.resetLesson;
      app.state.lessons[lid] = { checks: {}, miniChoice: null, manualMastered: false, completed: false, updatedAt: Date.now() };
      markStateChanged(true);
      updateSingleLessonCard(lid);
      showToast('已重置本节自测状态');
      return;
    }

    const tocStageBtn = e.target.closest('[data-open-toc-stage]');
    if (tocStageBtn) {
      pushViewHistory(captureCurrentViewSnapshot());
      app.ui.libSubTab = 'toc';
      app.ui.tocStageFilter = tocStageBtn.dataset.openTocStage || 'all';
      app.ui.tocSearch = '';
      switchTab('library', { recordHistory: false });
      return;
    }

    const vizBtn = e.target.closest('[data-open-viz]');
    if (vizBtn) {
      app.ui.activeVizId = vizBtn.dataset.openViz;
      switchTab('visualizers');
      return;
    }

    const stages = app.data.curriculum?.stages || [];
    const activeIdx = Math.min(stages.length - 1, Math.max(0, app.ui.activeStageIdx));
    const stage = stages[activeIdx];
    const linkedIds = stage?.linked_question_ids || [];

    const lesQuizBtn = e.target.closest('[data-goto-lesson-quiz]');
    if (lesQuizBtn) {
      const lid = lesQuizBtn.dataset.gotoLessonQuiz;
      const les = (stage?.lessons || []).find((l) => l.id === lid);
      const qids = Array.isArray(les?.linked_question_ids) && les.linked_question_ids.length ? les.linked_question_ids : linkedIds;
      if (qids.length) {
        pushViewHistory(captureCurrentViewSnapshot());
        app.ui.quizFilter = {
          topic: 'all',
          era: 'all',
          qtype: 'all',
          exam: 'all',
          status: 'all',
          search: '',
          qids: qids.slice(),
          stageLabel: `${les ? les.title.split(' ')[0] : `Stage ${stage.code}`} 关联真题`,
        };
        app.ui.quizMode = 'focus';
        app.ui.quizPage = 1;
        app.ui.quizFocusIdx = 0;
        switchTab('quiz', { recordHistory: false });
      }
      return;
    }

    const stageQuizBtn = e.target.closest('[data-goto-stage-quiz]');
    if (stageQuizBtn && linkedIds.length) {
      pushViewHistory(captureCurrentViewSnapshot());
      app.ui.quizFilter = {
        topic: 'all',
        era: 'all',
        qtype: 'all',
        exam: 'all',
        status: 'all',
        search: '',
        qids: linkedIds.slice(),
        stageLabel: `Stage ${stage.code} 关联真题`,
      };
      app.ui.quizMode = 'list';
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      switchTab('quiz', { recordHistory: false });
      return;
    }

    const jumpBtn = e.target.closest('[data-jump-qid]');
    if (jumpBtn && linkedIds.length) {
      const qid = jumpBtn.dataset.jumpQid;
      pushViewHistory(captureCurrentViewSnapshot());
      app.ui.quizFilter = {
        topic: 'all',
        era: 'all',
        qtype: 'all',
        exam: 'all',
        status: 'all',
        search: '',
        qids: linkedIds.slice(),
        stageLabel: `Stage ${stage.code} 关联真题`,
      };
      const idx = linkedIds.indexOf(qid);
      app.ui.quizMode = 'focus';
      app.ui.quizFocusIdx = idx >= 0 ? idx : 0;
      switchTab('quiz', { recordHistory: false });
    }
  });
}

/* ---------------- 02 Visualizers ---------------- */
function renderVisualizers() {
  const pane = document.getElementById('pane-visualizers');
  if (!pane) return;

  const tabsHtml = VISUALIZERS
    .map((v, i) => `<button type="button" class="chip-btn ${v.id === app.ui.activeVizId ? 'active' : ''}" data-viz-select="${v.id}">
      <span class="tabular chip-num">0${i + 1}</span>${escHtml(v.title.split('：')[0])}
    </button>`)
    .join('');

  pane.innerHTML = `
    <div class="chip-rail" style="margin-bottom:12px;">${tabsHtml}</div>
    <div id="vizStageHost"></div>
  `;

  pane.querySelectorAll('[data-viz-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.ui.activeVizId = btn.dataset.vizSelect;
      renderVisualizers();
    });
  });

  mountVisualizer(document.getElementById('vizStageHost'), app.ui.activeVizId);
}

/* ---------------- 03 Quiz (Quick Chips + Stable Search + In-Place Card Update + Focus Thumb Bar) ---------------- */
function getFilteredQuestions() {
  const all = app.data.questions || [];
  const f = app.ui.quizFilter;
  const plan = buildSearchPlan(f.search || '');
  const qCache = app.data.searchCache?.questions;

  const matched = [];
  for (const q of all) {
    if (Array.isArray(f.qids) && f.qids.length > 0 && !f.qids.includes(q.id)) continue;
    if (f.topic !== 'all' && !(q.topics || []).includes(f.topic)) continue;
    if (f.era !== 'all' && q.era !== f.era) continue;
    if (f.qtype !== 'all' && q.question_type !== f.qtype) continue;
    if (f.exam !== 'all' && q.exam_id !== f.exam) continue;

    const rec = app.state.questions[q.id];
    if (f.status === 'todo' && rec?.done) continue;
    if (f.status === 'wrong' && !rec?.wrong) continue;
    if (f.status === 'starred' && !rec?.starred) continue;
    if (f.status === 'high_freq' && q.importance !== 'high' && (q.frequency_count?.total || 0) < 2) continue;
    if (f.status === 'official' && !q.has_official_answer) continue;

    if (plan) {
      const entry = qCache?.get(q.id);
      const coreNorm = entry ? entry.core : normalizeSearchCore(`${q.id} ${q.exam_id || ''} ${q.cluster_label || ''} ${(q.topics || []).join(' ')} ${(q.subtopics || []).join(' ')} ${q.stem_html || ''}`);
      const solNorm = entry ? entry.sol : normalizeSearchCore(`${q.hint1 || ''} ${q.hint2 || ''} ${q.answer || ''} ${q.answer_html || ''} ${q.explanation_html || ''}`);
      const coreTier = matchNormalizedText(coreNorm, plan, { allowRelated: false });
      const solTier = coreTier ? 0 : matchNormalizedText(solNorm, plan, { allowRelated: false });
      const relTier = (coreTier || solTier) ? 0 : matchNormalizedText(`${coreNorm} ${solNorm}`, plan, { allowRelated: true });
      let rank = 0;
      if (coreTier === 1) rank = 1;
      else if (solTier === 1) rank = 2;
      else if (relTier === 2) rank = 3;
      if (!rank) continue;
      matched.push({ q, rank });
    } else {
      matched.push({ q, rank: 0 });
    }
  }

  if (plan) {
    matched.sort((a, b) => a.rank - b.rank);
  }
  return matched.map((m) => m.q);
}

function isQuickChipActive(kind) {
  const f = app.ui.quizFilter;
  if (kind === 'all') {
    return (
      !(Array.isArray(f.qids) && f.qids.length) &&
      f.era === 'all' &&
      f.status === 'all' &&
      f.topic === 'all' &&
      f.qtype === 'all' &&
      f.exam === 'all'
    );
  }
  if (kind === 'recent') return f.era === 'recent';
  if (['high_freq', 'official', 'wrong', 'todo', 'starred'].includes(kind)) return f.status === kind;
  return false;
}

function countAdvancedFilters() {
  const f = app.ui.quizFilter;
  let c = 0;
  if (f.topic !== 'all') c += 1;
  if (f.qtype !== 'all') c += 1;
  if (f.exam !== 'all') c += 1;
  if (f.era === 'early' || f.era === 'supplement') c += 1;
  return c;
}

function renderActiveFilterPills() {
  const host = document.getElementById('qfActiveFilters');
  if (!host) return;
  const f = app.ui.quizFilter;
  const pills = [];
  if (Array.isArray(f.qids) && f.qids.length) {
    pills.push({ key: 'qids', label: `范围: ${f.stageLabel || '课程关联真题'}` });
  }
  if (f.qtype !== 'all') {
    pills.push({ key: 'qtype', label: `题型: ${TYPE_LABELS[f.qtype] || f.qtype}` });
  }
  if (f.exam !== 'all') {
    pills.push({ key: 'exam', label: `试卷: ${f.exam}` });
  }
  if (f.topic !== 'all') {
    pills.push({ key: 'topic', label: `专题: ${f.topic}` });
  }
  if (f.era !== 'all') {
    const eraLbl = COURSE_CONFIG.eraOptions.find((o) => o.value === f.era)?.label || f.era;
    pills.push({ key: 'era', label: `试卷范围: ${eraLbl}` });
  }
  if (f.status !== 'all') {
    const statusMap = { todo: '仅未做', wrong: '仅错题本', starred: '仅收藏', high_freq: '高频必考', official: '仅官方答案卷' };
    pills.push({ key: 'status', label: `状态: ${statusMap[f.status] || f.status}` });
  }
  if ((f.search || '').trim()) {
    pills.push({ key: 'search', label: `关键词: ${(f.search || '').trim().slice(0, 16)}` });
  }

  if (!pills.length) {
    host.innerHTML = '';
    host.classList.add('hidden');
    return;
  }
  host.classList.remove('hidden');
  host.innerHTML = `
    <span class="active-filter-lbl">已叠加：</span>
    ${pills.map((p) => `<button type="button" class="active-filter-pill" data-clear-filter="${escHtml(p.key)}" title="点击移除此筛选">${escHtml(p.label)} <span aria-hidden="true">×</span></button>`).join('')}
    ${pills.length >= 2 ? `<button type="button" class="active-filter-clear" id="btnClearAllFiltersInline">清空全部</button>` : ''}
  `;
}

// ==================== Chapter 7: 概率论数学判题与踩分点自检 ====================
function normalizeMathExprInput(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // 全角转半角
  s = s.replace(/[（]/g, '(').replace(/[）]/g, ')')
       .replace(/[＋]/g, '+').replace(/[－—–]/g, '-')
       .replace(/[×·]/g, '*').replace(/[÷／]/g, '/')
       .replace(/[．。]/g, '.').replace(/[，]/g, ',');
  s = s.replace(/^\$+|\$+$/g, '').trim();
  // 常见 LaTeX 简写转算术表达
  s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '(($1)/($2))');
  s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, 'sqrt($1)');
  s = s.replace(/\\pi\b|π/gi, 'pi');
  s = s.replace(/\\ln\b/gi, 'ln').replace(/\\log\b/gi, 'log').replace(/\\exp\b/gi, 'exp');
  s = s.replace(/\\left|\\right|\\,|\\;/g, '');
  s = s.replace(/\s+/g, '');
  // 隐式乘法: 2pi -> 2*pi, 2(1+3) -> 2*(1+3), )2 -> )*2, )( -> )*(
  s = s.replace(/(\d)(pi|e|sqrt|exp|ln|log|abs|\()/gi, '$1*$2');
  s = s.replace(/(\))(\d|pi|e|sqrt|exp|ln|log|abs|\()/gi, '$1*$2');
  return s;
}

function evalSafeMathExpr(raw) {
  const s = normalizeMathExprInput(raw);
  if (!s) return NaN;
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ t: ch });
      i++;
    } else if ((ch >= '0' && ch <= '9') || ch === '.') {
      let j = i;
      while (j < s.length && ((s[j] >= '0' && s[j] <= '9') || s[j] === '.')) j++;
      if (j < s.length && (s[j] === 'e' || s[j] === 'E') && j + 1 < s.length && (s[j + 1] === '+' || s[j + 1] === '-' || (s[j + 1] >= '0' && s[j + 1] <= '9'))) {
        // scientific notation like 1e-3
        let k = j + 1;
        if (s[k] === '+' || s[k] === '-') k++;
        const dStart = k;
        while (k < s.length && s[k] >= '0' && s[k] <= '9') k++;
        if (k > dStart) j = k;
      }
      const num = Number(s.slice(i, j));
      if (!Number.isFinite(num)) return NaN;
      tokens.push({ t: 'NUM', v: num });
      i = j;
    } else if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      let j = i;
      while (j < s.length && ((s[j] >= 'a' && s[j] <= 'z') || (s[j] >= 'A' && s[j] <= 'Z'))) j++;
      tokens.push({ t: 'ID', v: s.slice(i, j).toLowerCase() });
      i = j;
    } else {
      return NaN;
    }
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpr() {
    let val = parseTerm();
    while (peek() && (peek().t === '+' || peek().t === '-')) {
      const op = consume().t;
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm() {
    let val = parsePower();
    while (peek() && (peek().t === '*' || peek().t === '/')) {
      const op = consume().t;
      const rhs = parsePower();
      val = op === '*' ? val * rhs : val / rhs;
    }
    return val;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek() && peek().t === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    if (peek() && (peek().t === '+' || peek().t === '-')) {
      const op = consume().t;
      const v = parseUnary();
      return op === '-' ? -v : v;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tk = peek();
    if (!tk) return NaN;
    if (tk.t === 'NUM') { consume(); return tk.v; }
    if (tk.t === 'ID') {
      consume();
      if (tk.v === 'pi') return Math.PI;
      if (tk.v === 'e') return Math.E;
      if (peek() && peek().t === '(') {
        consume();
        const arg = parseExpr();
        if (!peek() || peek().t !== ')') return NaN;
        consume();
        if (tk.v === 'sqrt') return Math.sqrt(arg);
        if (tk.v === 'exp') return Math.exp(arg);
        if (tk.v === 'ln' || tk.v === 'log') return Math.log(arg);
        if (tk.v === 'abs') return Math.abs(arg);
        return NaN;
      }
      return NaN;
    }
    if (tk.t === '(') {
      consume();
      const v = parseExpr();
      if (!peek() || peek().t !== ')') return NaN;
      consume();
      return v;
    }
    return NaN;
  }

  const out = parseExpr();
  if (pos !== tokens.length || !Number.isFinite(out)) return NaN;
  return out;
}

function normalizeSymbolicAnswer(str) {
  return String(str || '')
    .replace(/[（]/g, '(').replace(/[）]/g, ')')
    .replace(/[，]/g, ',').replace(/[－—–]/g, '-')
    .replace(/^\$+|\$+$/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function parseProbBlanks(q) {
  if (!q || q.question_type !== 'fill_blank') return [];
  if (Array.isArray(q.blanks) && q.blanks.length > 0) {
    return q.blanks.map((b, i) => {
      const acceptExprs = Array.isArray(b.accept_exprs)
        ? b.accept_exprs
        : (Array.isArray(b.accept) ? b.accept : []);
      const display = b.display || b.answer_html || b.answer || String(acceptExprs[0] || '');
      let numeric = (typeof b.numeric === 'number' && Number.isFinite(b.numeric)) ? b.numeric : null;
      if (numeric === null && acceptExprs.length > 0) {
        const fallbackNum = evalSafeMathExpr(acceptExprs[0]);
        if (Number.isFinite(fallbackNum)) numeric = fallbackNum;
      }
      return {
        label: b.label || `①②③④⑤⑥⑦⑧⑨⑩`[i] || `#${i + 1}`,
        display,
        numeric,
        tol: typeof b.tol === 'number' && b.tol > 0 ? b.tol : 0.001,
        accept_exprs: acceptExprs,
        symbolic_aliases: Array.isArray(b.symbolic_aliases) ? b.symbolic_aliases : [],
      };
    });
  }
  const raw = String(q.answer || '');
  const matches = [...raw.matchAll(/([①②③④⑤⑥⑦⑧⑨⑩])\s*([^\n①②③④⑤⑥⑦⑧⑨⑩]+)/g)];
  if (matches.length) {
    return matches.map((m) => {
      const txt = m[2].trim();
      const numVal = evalSafeMathExpr(txt.split(/[（(或]/)[0]);
      return {
        label: m[1],
        display: txt,
        numeric: Number.isFinite(numVal) ? numVal : null,
        tol: 0.001,
        accept_exprs: [txt.split(/[（(或]/)[0].trim()],
        symbolic_aliases: [],
      };
    });
  }
  if (raw.trim()) {
    const numVal = evalSafeMathExpr(raw.split(/[（(或]/)[0]);
    return [{
      label: '①',
      display: raw.trim(),
      numeric: Number.isFinite(numVal) ? numVal : null,
      tol: 0.001,
      accept_exprs: [raw.trim()],
      symbolic_aliases: [],
    }];
  }
  return [];
}

function checkProbBlankMatch(userVal, spec) {
  const raw = String(userVal || '').trim();
  if (!raw) return { status: 'empty', evaluated: NaN };
  const normU = normalizeSymbolicAnswer(raw);
  const allAccept = [...(spec.accept_exprs || []), ...(spec.symbolic_aliases || [])].map(normalizeSymbolicAnswer).filter(Boolean);
  if (allAccept.includes(normU)) {
    return { status: 'ok', evaluated: evalSafeMathExpr(raw) };
  }
  const uNum = evalSafeMathExpr(raw);
  if (spec.numeric !== null && Number.isFinite(spec.numeric) && Number.isFinite(uNum)) {
    const tol = Math.max(spec.tol || 0.001, Math.abs(spec.numeric) * 0.001);
    if (Math.abs(uNum - spec.numeric) <= tol) {
      return { status: 'ok', evaluated: uNum };
    }
  }
  return { status: 'bad', evaluated: uNum };
}

function getProbRubric(q) {
  if (Array.isArray(q.rubric_steps) && q.rubric_steps.length > 0) {
    return q.rubric_steps.map((s) => {
      if (typeof s === 'string') {
        return { step: s, points: 2 };
      }
      const titlePart = s && s.title ? String(s.title) : '';
      const detailPart = s && s.detail_html ? String(s.detail_html) : '';
      const combined = titlePart && detailPart ? `${titlePart}：${detailPart}` : (titlePart || detailPart);
      return {
        step: (s && (s.step || s.desc || combined)) || String(s || ''),
        points: Number(s && s.points) || 2,
      };
    });
  }
  const st = String(q.stage || '01');
  const defaults = {
    '01': [
      { step: '正确定义事件与完备事件组（划分）并验证互斥归一', points: 2 },
      { step: '正确写出条件概率 / 全概率公式并代入数值', points: 3 },
      { step: '正确套用贝叶斯公式（分子为目标分枝，分母为全概率）', points: 3 },
      { step: '化简最终分数/小数结论并检查概率在 [0, 1] 区间内', points: 2 },
    ],
    '03': [
      { step: '正确画出支撑域 D 并由归一化确定待定常数', points: 2 },
      { step: '正确定出边缘密度积分上下限并写出分段区间', points: 3 },
      { step: '准确写出条件分布或判定独立性（含定义域核查）', points: 3 },
      { step: '完成协方差/相关系数或卷积/区域概率计算并化简', points: 2 },
    ],
    '07': [
      { step: '正确建立总体矩方程并解出矩估计量', points: 3 },
      { step: '正确写出似然函数 L(θ) 与对数似然函数 ln L(θ)（或边界约束）', points: 3 },
      { step: '求导令零解驻点（或由单调性直接取次序统计量）得 MLE', points: 2 },
      { step: '检验无偏性 / 有效性或正确构造枢轴量写出置信区间', points: 2 },
    ],
    '08': [
      { step: '正确提出原假设 H₀ 与备择假设 H₁（等号必须含于 H₀）', points: 2 },
      { step: '正确选用检验统计量（Z / t / χ² / F）并代入样本值计算', points: 4 },
      { step: '准确查表写出给定显著性水平 α 下的拒绝域 W', points: 2 },
      { step: '比较统计量观测值与临界值并给出明确统计决策结论', points: 2 },
    ],
  };
  return defaults[st] || [
    { step: '正确列出核心定义、分布模型或定理前提', points: 3 },
    { step: '中间公式推导、积分上下限或统计量构造无误', points: 4 },
    { step: '最终数值化简精确且结论表述完整', points: 3 },
  ];
}

function renderSubjectiveWorkspace(q, rec, showAns) {
  const qid = q.id;
  const qtype = q.question_type;
  const checked = Boolean(app.ui.quizSubjChecked[qid]) || showAns || Boolean(rec.done);
  const draft = rec.userDraft ?? '';
  const needsTable = Boolean(q.needs_table) || ['05', '06', '07', '08'].includes(String(q.stage || ''));
  const tableBtn = needsTable
    ? `<button type="button" class="btn btn-sm" data-open-stat-table="1" title="一键打开离线统计分布查表器">📊 统计查表器</button>`
    : '';

  if (qtype === 'fill_blank') {
    const blanks = parseProbBlanks(q);
    if (blanks.length > 0) {
      const draftMap = (draft && typeof draft === 'object' && !Array.isArray(draft)) ? draft : {};
      let okCount = 0;
      const itemsHtml = blanks.map((b, idx) => {
        const val = String(draftMap[idx] || '');
        const res = checked ? checkProbBlankMatch(val, b) : { status: '', evaluated: NaN };
        if (res.status === 'ok') okCount += 1;
        const cls = res.status === 'ok' ? 'blank-item is-ok' : (res.status === 'bad' || res.status === 'empty' ? 'blank-item is-bad' : 'blank-item');
        const evalHint = (checked && res.status === 'bad' && Number.isFinite(res.evaluated))
          ? `<div class="blank-eval-hint">你的输入 ≈ ${Number(res.evaluated).toFixed(4)}</div>`
          : '';
        return `<div class="${cls}">
          <div class="blank-item-row">
            <span class="blank-num">${escHtml(b.label)}</span>
            <input type="text" class="blank-input" data-blank-qid="${escHtml(qid)}" data-blank-idx="${idx}"
              value="${escHtml(val)}" placeholder="如 3/8、0.375 或 1-e^(-2)" autocomplete="off" spellcheck="false">
          </div>
          ${checked ? `<div class="blank-ref">${res.status === 'ok' ? '✓ 数值/表达式匹配' : `标答：${renderInlineMd(b.display)}`}</div>${evalHint}` : ''}
        </div>`;
      }).join('');

      const ratingBar = checked
        ? `<div class="rate-bar">
            <span class="rate-label">自评掌握度：</span>
            <button type="button" class="btn btn-sm ${rec.mastery === 'good' || (rec.done && !rec.wrong && !rec.partial) ? 'btn-ok' : (okCount === blanks.length ? 'btn-pulse-rec' : '')}" data-self-qid="${escHtml(qid)}" data-self-grade="good">✓ 完全掌握</button>
            <button type="button" class="btn btn-sm ${rec.mastery === 'partial' || rec.partial ? 'btn-warn' : ''}" data-self-qid="${escHtml(qid)}" data-self-grade="partial">△ 有小错 · 待复习</button>
            <button type="button" class="btn btn-sm ${rec.mastery === 'bad' || (rec.wrong && !rec.partial) ? 'btn-bad' : ''}" data-self-qid="${escHtml(qid)}" data-self-grade="bad">✗ 不会 · 记入错题</button>
          </div>`
        : '';

      return `<div class="subj-box">
        <div class="subj-head">
          <span class="subj-title tabular">数学填空作答 (${blanks.length} 空)</span>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            ${checked ? `<span class="tag ${okCount === blanks.length ? 'tag-ok' : 'tag-warn'} tabular">智能判题 ${okCount}/${blanks.length} 空正确</span>` : '<span class="subj-hint-inline">支持分数、小数容差、pi/e/sqrt/exp</span>'}
            ${tableBtn}
          </div>
        </div>
        <div class="blank-grid">${itemsHtml}</div>
        <div class="subj-actions">
          <div class="subj-btn-group">
            <button type="button" class="btn btn-sm btn-primary" data-subj-submit="${escHtml(qid)}">${checked ? '重新核对填空' : '核对填空答案'}</button>
            ${!checked ? `<button type="button" class="btn btn-sm" data-subj-skip="${escHtml(qid)}">直接对照标答</button>` : ''}
            <button type="button" class="btn btn-sm" data-subj-clear="${escHtml(qid)}">清空填空</button>
          </div>
        </div>
        ${ratingBar}
      </div>`;
    }
  }

  // calc / proof / comprehensive 大题分步踩分点自检工作台
  const textDraft = typeof draft === 'string' ? draft : '';
  const rubric = getProbRubric(q);
  const checks = app.ui.quizRubricChecks[qid] || {};
  const totalPts = rubric.reduce((s, r) => s + (Number(r.points) || 0), 0);
  const earnedPts = rubric.reduce((s, r, i) => s + (checks[i] ? (Number(r.points) || 0) : 0), 0);
  const ratio = totalPts > 0 ? earnedPts / totalPts : 0;
  const hasAnyCheck = Object.values(checks).some(Boolean);
  const recGrade = !hasAnyCheck ? '' : (ratio >= 0.999 ? 'good' : (ratio >= 0.5 ? 'partial' : 'bad'));

  const rubricHtml = checked
    ? `<div class="rubric-step-list" aria-label="考场分步踩分点自检">
        ${rubric.map((item, idx) => {
          const isChk = Boolean(checks[idx]);
          return `<label class="rubric-step-card ${isChk ? 'checked' : ''}">
            <input type="checkbox" data-rubric-qid="${escHtml(qid)}" data-rubric-idx="${idx}" ${isChk ? 'checked' : ''}>
            <span>${renderInlineMd(item.step)}</span>
            <span class="rubric-pts-badge">+${item.points} 分</span>
          </label>`;
        }).join('')}
      </div>
      <div class="rubric-score-bar tabular">
        <span>踩分点自评得分：<strong>${earnedPts} / ${totalPts} 分</strong>（${Math.round(ratio * 100)}%）</span>
        ${recGrade ? `<span class="tag ${recGrade === 'good' ? 'tag-ok' : (recGrade === 'partial' ? 'tag-warn' : 'tag-bad')}">推荐标记：${recGrade === 'good' ? '完全掌握' : (recGrade === 'partial' ? '有小错·待复习' : '不会·记入错题')}</span>` : '<span class="muted">勾选已答对的踩分点自动算分</span>'}
      </div>`
    : '';

  const ratingBar = checked
    ? `<div class="rate-bar">
        <span class="rate-label">自评掌握度：</span>
        <button type="button" class="btn btn-sm ${rec.mastery === 'good' || (rec.done && !rec.wrong && !rec.partial) ? 'btn-ok' : ''} ${recGrade === 'good' ? 'btn-pulse-rec' : ''}" data-self-qid="${escHtml(qid)}" data-self-grade="good">✓ 完全掌握</button>
        <button type="button" class="btn btn-sm ${rec.mastery === 'partial' || rec.partial ? 'btn-warn' : ''} ${recGrade === 'partial' ? 'btn-pulse-rec' : ''}" data-self-qid="${escHtml(qid)}" data-self-grade="partial">△ 有小错 · 待复习</button>
        <button type="button" class="btn btn-sm ${rec.mastery === 'bad' || (rec.wrong && !rec.partial) ? 'btn-bad' : ''} ${recGrade === 'bad' ? 'btn-pulse-rec' : ''}" data-self-qid="${escHtml(qid)}" data-self-grade="bad">✗ 不会 · 记入错题</button>
      </div>`
    : '';

  return `<div class="subj-box">
    <div class="subj-head">
      <span class="subj-title">演算草稿与踩分点自检</span>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <span class="subj-hint-inline">可记录中间数值与结论，提交后逐条勾选踩分点算分</span>
        ${tableBtn}
      </div>
    </div>
    <textarea class="subj-textarea" data-draft-qid="${escHtml(qid)}" placeholder="在此记录中间步骤、统计量计算值或证明要点（支持离线三端同步）...">${escHtml(textDraft)}</textarea>
    <div class="subj-actions">
      <div class="subj-btn-group">
        <button type="button" class="btn btn-sm btn-primary" data-subj-submit="${escHtml(qid)}">提交并对照踩分点</button>
        ${!checked ? `<button type="button" class="btn btn-sm" data-subj-skip="${escHtml(qid)}">纸上已算完 · 看标答</button>` : ''}
        ${textDraft ? `<button type="button" class="btn btn-sm" data-subj-clear="${escHtml(qid)}">清空草稿</button>` : ''}
      </div>
    </div>
    ${rubricHtml}
    ${ratingBar}
  </div>`;
}

function renderQuestionCard(q, indexNum) {
  const rec = app.state.questions[q.id] || {};
  const disc = app.ui.quizDisclosure[q.id] || {};
  const showAns = Boolean(disc.ans) || app.ui.quizStudyMode === 'recite';
  const vizOpen = Boolean(app.ui.quizVizOpen[q.id]);
  const noteOpen = Boolean(app.ui.quizNoteOpen[q.id]);
  const userNote = app.state.notes[q.id]?.text || '';
  const typeLbl = TYPE_LABELS[q.question_type] || q.question_type;
  const rawStem = q.stem_html || `<p>${escHtml(q.stem || '')}</p>`;
  const cleanStem = (q.question_type === 'true_false' || q.question_type === 'choice')
    ? stripSpoilerMarkers(rawStem)
    : rawStem;

  let interactiveHtml = '';
  if (q.question_type === 'true_false') {
    const ans = String(q.answer_key || q.answer || '').trim();
    const correctIsTrue = ans === '√' || ans === 'T' || ans === '对' || ans === '正确' || ans.toLowerCase() === 'true';
    const picked = rec.userAns;
    const tCls = picked === 'T' ? (correctIsTrue ? 'opt-btn selected-ok' : 'opt-btn selected-bad') : (picked || showAns ? (correctIsTrue ? 'opt-btn reveal-ok' : 'opt-btn') : 'opt-btn');
    const fCls = picked === 'F' ? (!correctIsTrue ? 'opt-btn selected-ok' : 'opt-btn selected-bad') : (picked || showAns ? (!correctIsTrue ? 'opt-btn reveal-ok' : 'opt-btn') : 'opt-btn');

    interactiveHtml = `<div class="tf-row">
      <button type="button" class="${tCls}" data-tf-qid="${escHtml(q.id)}" data-tf-val="T">
        <span class="opt-key">√</span><span>正确 (True)</span>
      </button>
      <button type="button" class="${fCls}" data-tf-qid="${escHtml(q.id)}" data-tf-val="F">
        <span class="opt-key">×</span><span>错误 (False)</span>
      </button>
    </div>`;
  } else if (q.question_type === 'choice' && Array.isArray(q.options) && q.options.length) {
    const correctKey = String(q.answer_key || q.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
    const picked = rec.userAns;
    interactiveHtml = `<div class="opt-list">
      ${q.options
        .map((opt, idx) => {
          const key = typeof opt === 'object' ? String(opt.key || String.fromCharCode(65 + idx)).toUpperCase() : String.fromCharCode(65 + idx);
          const textHtml = typeof opt === 'object' ? (opt.html || escHtml(opt.text || opt.label || '')) : escHtml(String(opt));
          let cls = 'opt-btn';
          if (picked) {
            if (key === picked) cls += key === correctKey ? ' selected-ok' : ' selected-bad';
            else if (key === correctKey) cls += ' reveal-ok';
          } else if (showAns && key === correctKey) {
            cls += ' reveal-ok';
          }
          return `<button type="button" class="${cls}" data-ch-qid="${escHtml(q.id)}" data-ch-key="${escHtml(key)}">
            <span class="opt-key">${escHtml(key)}</span>
            <span>${textHtml}</span>
          </button>`;
        })
        .join('')}
    </div>`;
  } else {
    interactiveHtml = renderSubjectiveWorkspace(q, rec, showAns);
  }

  const refs = normalizePdfRefs(q.refs);
  const refsHtml = refs.map((r) => renderPdfChip(r)).join('');

  const vizBtn = q.visualizer_id
    ? `<button type="button" class="btn btn-sm ${vizOpen ? 'btn-primary' : ''}" data-q-viz="${escHtml(q.id)}">${vizOpen ? '收起图解' : '呼出图解'}</button>`
    : '';

  const freqTotal = q.frequency_count?.total || 1;
  const statusTag = rec.partial
    ? '<span class="tag tag-warn">部分掌握</span>'
    : (rec.isRight === true
      ? '<span class="tag tag-ok">已掌握</span>'
      : (rec.wrong ? '<span class="tag tag-bad">错题本</span>' : ''));
  const wrongCntTag = (rec.wrongCount || 0) >= 2
    ? `<span class="tag tag-bad tabular">错 ×${rec.wrongCount}</span>`
    : '';

  const answerHtml = q.answer_html || (q.answer ? `<pre><code>${escHtml(q.answer)}</code></pre>` : '');
  const explHtml = q.explanation_html || (q.explanation ? `<p>${escHtml(q.explanation)}</p>` : '');

  return `<article class="q-card" id="qcard-${escHtml(q.id)}" data-qid="${escHtml(q.id)}" data-qindex="${indexNum}">
    <div class="q-head">
      <div class="tag-row">
        <span class="tag tag-dark tabular">#${indexNum} · ${escHtml(q.id)}</span>
        <span class="tag tabular">${escHtml(q.exam_id || '')}</span>
        <span class="tag tag-accent">${escHtml(typeLbl)}</span>
        <span class="tag tabular">${q.points || 0} 分</span>
        ${freqTotal >= 2 ? `<span class="tag tag-accent tabular">高频 ×${freqTotal}</span>` : ''}
        ${q.has_official_answer ? '<span class="official-badge">官方答案</span>' : ''}
        ${statusTag}
        ${wrongCntTag}
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;">
        ${app.ui.quizMode === 'list' ? `<button type="button" class="btn btn-sm" data-focus-jump-qid="${escHtml(q.id)}" title="在单题专注模式下打开此题">专注</button>` : ''}
        ${rec.done ? `<button type="button" class="btn btn-sm" data-reset-qid="${escHtml(q.id)}" title="清除本次作答重新练习">重做</button>` : ''}
        <button type="button" class="btn btn-sm btn-star ${rec.starred ? 'active' : ''}" data-star-qid="${escHtml(q.id)}">
          ${rec.starred ? '★ 已收藏' : '☆ 收藏'}
        </button>
      </div>
    </div>

    ${q.cluster_label ? `<div class="muted" style="font-size:0.8em;margin-bottom:8px;">考向聚类：${escHtml(q.cluster_label)}</div>` : ''}

    <div class="q-stem">${cleanStem}</div>
    ${interactiveHtml}

    <div class="disc-bar">
      <button type="button" class="btn btn-sm disc-btn ${disc.h1 ? 'active' : ''}" data-disc-qid="${escHtml(q.id)}" data-disc-layer="h1">提示</button>
      <button type="button" class="btn btn-sm disc-btn ${disc.h2 ? 'active' : ''}" data-disc-qid="${escHtml(q.id)}" data-disc-layer="h2">易错点</button>
      <button type="button" class="btn btn-sm disc-btn ${showAns ? 'active' : ''}" data-disc-qid="${escHtml(q.id)}" data-disc-layer="ans">答案与解析</button>
    </div>

    ${disc.h1 ? `<div class="disc-panel disc-hint">
      <div class="disc-panel-head"><span>解题提示</span></div>
      <div>${renderInlineMd(q.hint1 || (q.topics || []).join(' / ') || '先明确随机变量类型与分布模型，再套用对应性质或公式。')}</div>
    </div>` : ''}

    ${disc.h2 ? `<div class="disc-panel disc-pitfall">
      <div class="disc-panel-head"><span>易错陷阱</span></div>
      <div>${renderInlineMd(q.hint2 || '仔细核查定义域、积分上下限、独立性前提与单双侧检验方向。')}</div>
    </div>` : ''}

    ${showAns ? `<div class="disc-panel disc-ans">
      <div class="disc-panel-head">
        <span>参考答案与解析</span>
        ${app.ui.quizStudyMode === 'recite' ? '<span class="tag">背题模式自动展开</span>' : ''}
      </div>
      <div class="disc-sec">
        <div class="disc-sec-title"><span>参考答案</span></div>
        ${answerHtml}
      </div>
      ${explHtml ? `<div class="disc-sec">
        <div class="disc-sec-title"><span>详细解析</span></div>
        <div class="disc-expl-body">${explHtml}</div>
      </div>` : ''}
    </div>` : ''}

    <div class="q-footer">
      <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">
        ${app.data.questionDigestMap[q.id] ? `<button type="button" class="btn btn-sm btn-digest-cta" data-open-digest="${escHtml(q.id)}" title="右侧分屏查看本题考点速查">考点速查</button>` : ''}
        ${refsHtml || '<span class="muted" style="font-size:0.8em;">暂无原书/原卷页码索引</span>'}
      </div>
      <div>${vizBtn}</div>
    </div>

    ${vizOpen && q.visualizer_id ? `<div class="q-inline-viz" data-viz-mount="${escHtml(q.id)}" data-viz-id="${escHtml(q.visualizer_id)}"></div>` : ''}
  </article>`;
}

function updateFocusThumbBarState(q) {
  const bar = document.getElementById('quizFocusThumbBar');
  if (!bar || !q) return;
  const disc = app.ui.quizDisclosure[q.id] || {};
  bar.querySelectorAll('[data-thumb-disc]').forEach((btn) => {
    const layer = btn.dataset.thumbDisc;
    const isOn = layer === 'ans'
      ? (Boolean(disc.ans) || app.ui.quizStudyMode === 'recite')
      : Boolean(disc[layer]);
    btn.classList.toggle('active', isOn);
  });
}

function updateSingleQuestionCard(qid) {
  const q = app.data.questionById.get(qid);
  const existing = document.getElementById(`qcard-${qid}`);
  if (!q || !existing) return;

  const indexNum = Number(existing.dataset.qindex) || 1;
  const tpl = document.createElement('template');
  tpl.innerHTML = renderQuestionCard(q, indexNum).trim();
  const nextCard = tpl.content.firstElementChild;
  existing.replaceWith(nextCard);
  renderMathIn(nextCard);

  if (app.ui.quizVizOpen[qid] && q.visualizer_id) {
    const host = nextCard.querySelector('[data-viz-mount]');
    if (host) mountVisualizer(host, q.visualizer_id);
  }

  if (app.ui.quizMode === 'focus') {
    updateFocusThumbBarState(q);
    const dot = document.querySelector(`.jump-dot[data-focus-qid="${CSS.escape(qid)}"]`);
    if (dot) {
      const rec = app.state.questions[qid];
      dot.classList.toggle('ok', rec?.isRight === true && !rec?.partial);
      dot.classList.toggle('partial', Boolean(rec?.partial));
      dot.classList.toggle('bad', Boolean(rec?.wrong) && !rec?.partial);
    }
    const streakEl = document.getElementById('focusStreakPill');
    if (streakEl) {
      streakEl.textContent = `连对 ×${app.ui.quizSessionStreak}`;
      streakEl.classList.toggle('hidden', app.ui.quizSessionStreak < 2);
    }
  }
}

function renderQuizListOnly() {
  const host = document.getElementById('quizListHost');
  if (!host) return;
  const pane = document.getElementById('pane-quiz');
  if (pane) {
    pane.classList.toggle('pane-quiz-focus-compact', app.ui.quizMode === 'focus');
    pane.classList.toggle('show-focus-controls', app.ui.quizMode === 'focus' && Boolean(app.ui.quizFocusControlsOpen));
  }

  const all = app.data.questions || [];
  const filtered = getFilteredQuestions();
  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  app.ui.quizPage = Math.min(totalPages, Math.max(1, app.ui.quizPage));
  app.ui.quizFocusIdx = Math.min(Math.max(0, filtered.length - 1), Math.max(0, app.ui.quizFocusIdx));

  const hitBadge = document.getElementById('qfHitCount');
  if (hitBadge) hitBadge.textContent = `${filtered.length}/${all.length} 题`;

  if (!filtered.length) {
    host.innerHTML = '<div class="card">当前筛选条件下没有匹配题目，请点击“重置筛选”或切换上方芯片。</div>';
    return;
  }

  if (app.ui.quizMode === 'focus') {
    const q = filtered[app.ui.quizFocusIdx];
    const disc = app.ui.quizDisclosure[q.id] || {};
    const showAns = Boolean(disc.ans) || app.ui.quizStudyMode === 'recite';
    const pct = Math.round(((app.ui.quizFocusIdx + 1) / filtered.length) * 100);

    let sheetHtml = '';
    if (app.ui.quizJumpOpen) {
      let okCnt = 0; let partialCnt = 0; let badCnt = 0; let todoCnt = 0; let starCnt = 0;
      filtered.forEach((item) => {
        const r = app.state.questions[item.id];
        if (r?.starred) starCnt += 1;
        if (r?.partial) partialCnt += 1;
        else if (r?.isRight === true) okCnt += 1;
        else if (r?.wrong) badCnt += 1;
        else todoCnt += 1;
      });
      const sf = app.ui.quizSheetFilter || 'all';
      const dots = filtered.map((item, idx) => {
        const r = app.state.questions[item.id];
        if (sf === 'todo' && r?.done) return '';
        if (sf === 'wrong' && !r?.wrong) return '';
        if (sf === 'starred' && !r?.starred) return '';
        let cls = 'jump-dot';
        if (idx === app.ui.quizFocusIdx) cls += ' cur';
        else if (r?.partial) cls += ' partial';
        else if (r?.isRight === true) cls += ' ok';
        else if (r?.wrong) cls += ' bad';
        const starMark = r?.starred ? '<span class="dot-star">★</span>' : '';
        return `<button type="button" class="${cls}" data-focus-idx="${idx}" data-focus-qid="${escHtml(item.id)}" title="${escHtml(item.id)} (${TYPE_LABELS[item.question_type] || ''})">${idx + 1}${starMark}</button>`;
      }).join('');

      sheetHtml = `<div class="sheet-panel">
        <div class="sheet-head">
          <div class="sheet-legend tabular">
            <span>已掌握 <b style="color:var(--ok);">${okCnt}</b></span>
            <span>部分会 <b style="color:var(--warn);">${partialCnt}</b></span>
            <span>错题 <b style="color:var(--bad);">${badCnt}</b></span>
            <span>未做 <b>${todoCnt}</b></span>
            <span>收藏 <b>${starCnt}</b></span>
          </div>
          <div class="seg-group">
            <button type="button" class="seg-btn ${sf === 'all' ? 'active' : ''}" data-sheet-filter="all">全部</button>
            <button type="button" class="seg-btn ${sf === 'todo' ? 'active' : ''}" data-sheet-filter="todo">未做</button>
            <button type="button" class="seg-btn ${sf === 'wrong' ? 'active' : ''}" data-sheet-filter="wrong">错题</button>
            <button type="button" class="seg-btn ${sf === 'starred' ? 'active' : ''}" data-sheet-filter="starred">收藏</button>
          </div>
        </div>
        <div class="jump-grid" style="border:none;padding:0;margin:0;background:transparent;">
          ${dots || '<span class="muted" style="font-size:0.84em;">当前分类下暂无题目</span>'}
        </div>
      </div>`;
    }

    const shortcutsHtml = app.ui.quizShortcutsOpen
      ? `<div class="shortcut-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>单题专注快捷键（非输入状态下生效）</strong>
            <button type="button" class="btn btn-sm" id="btnCloseShortcuts">关闭</button>
          </div>
          <div class="shortcut-grid">
            <div class="shortcut-item"><span>上一题 / 下一题</span><span><span class="kbd">←</span> <span class="kbd">→</span></span></div>
            <div class="shortcut-item"><span>判断题 正确 / 错误</span><span><span class="kbd">T</span>/<span class="kbd">1</span> <span class="kbd">F</span>/<span class="kbd">2</span></span></div>
            <div class="shortcut-item"><span>选择题选项</span><span><span class="kbd">A</span>-<span class="kbd">D</span></span></div>
            <div class="shortcut-item"><span>提示 / 易错点</span><span><span class="kbd">H</span> <span class="kbd">P</span></span></div>
            <div class="shortcut-item"><span>答案与解析</span><span><span class="kbd">Space</span></span></div>
            <div class="shortcut-item"><span>收藏 / 答题卡 / 重做</span><span><span class="kbd">S</span> <span class="kbd">G</span> <span class="kbd">R</span></span></div>
          </div>
        </div>`
      : '';

    host.innerHTML = `
      <div class="focus-progress-track" id="focusTopBar" aria-hidden="true">
        <div class="focus-progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="focus-top-bar">
        <div class="focus-meta-cluster">
          <button type="button" class="btn btn-sm" id="btnFocusBackList">← 列表</button>
          <span class="tabular" style="font-weight:800;font-size:0.9em;">第 ${app.ui.quizFocusIdx + 1} / ${filtered.length} 题</span>
          <span class="streak-pill ${app.ui.quizSessionStreak < 2 ? 'hidden' : ''}" id="focusStreakPill">连对 ×${app.ui.quizSessionStreak}</span>
        </div>
        <div class="focus-meta-cluster">
          <button type="button" class="btn btn-sm ${app.ui.quizFocusControlsOpen ? 'btn-primary' : ''}" id="btnToggleFocusControls" title="展开/收起顶部筛选条">筛选</button>
          <label class="pref-toggle" title="客观题答对后 0.65 秒自动跳下一题">
            <input type="checkbox" id="chkAutoNext" ${app.ui.quizAutoNext ? 'checked' : ''}>
            <span>答对自动下题</span>
          </label>
          <button type="button" class="btn btn-sm ${app.ui.quizShortcutsOpen ? 'btn-primary' : ''}" id="btnToggleShortcuts" title="键盘快捷键 (?)">?</button>
          <button type="button" class="btn btn-sm ${app.ui.quizJumpOpen ? 'btn-primary' : ''}" id="btnToggleJumpGrid">
            ${app.ui.quizJumpOpen ? '收起答题卡' : '答题卡'}
          </button>
        </div>
      </div>
      ${shortcutsHtml}
      ${sheetHtml}
      <div class="focus-card-swipe-wrap" id="focusSwipeWrap">
        ${renderQuestionCard(q, app.ui.quizFocusIdx + 1)}
      </div>
      <div class="focus-thumb-spacer"></div>
      <div class="focus-thumb-bar" id="quizFocusThumbBar" data-focus-qid="${escHtml(q.id)}">
        <button type="button" class="btn btn-sm focus-nav-btn" id="qFocusPrev" ${app.ui.quizFocusIdx <= 0 ? 'disabled' : ''}>← 上题</button>
        <div class="focus-disc-cluster">
          <button type="button" class="btn btn-sm disc-btn ${disc.h1 ? 'active' : ''}" data-thumb-disc="h1">提示</button>
          <button type="button" class="btn btn-sm disc-btn ${disc.h2 ? 'active' : ''}" data-thumb-disc="h2">易错点</button>
          <button type="button" class="btn btn-sm disc-btn ${showAns ? 'active' : ''}" data-thumb-disc="ans">解析</button>
        </div>
        <button type="button" class="btn btn-sm btn-primary focus-nav-btn" id="qFocusNext" ${app.ui.quizFocusIdx >= filtered.length - 1 ? 'disabled' : ''}>下题 →</button>
      </div>
    `;
  } else {
    const start = (app.ui.quizPage - 1) * pageSize;
    const slice = filtered.slice(start, start + pageSize);
    host.innerHTML = `
      ${slice.map((q, idx) => renderQuestionCard(q, start + idx + 1)).join('')}
      <div class="pager">
        <button type="button" class="btn btn-sm" id="qPagePrev" ${app.ui.quizPage <= 1 ? 'disabled' : ''}>← 上一页</button>
        <span class="tabular" style="font-weight:700;">第 ${app.ui.quizPage} / ${totalPages} 页 (共 ${filtered.length} 题)</span>
        <button type="button" class="btn btn-sm btn-primary" id="qPageNext" ${app.ui.quizPage >= totalPages ? 'disabled' : ''}>下一页 →</button>
      </div>
    `;
  }

  host.querySelectorAll('[data-viz-mount]').forEach((el) => {
    mountVisualizer(el, el.dataset.vizId);
  });
  renderMathIn(host);
}

function syncQuizFilterControls() {
  const f = app.ui.quizFilter;
  document.querySelectorAll('[data-qchip]').forEach((btn) => {
    btn.classList.toggle('active', isQuickChipActive(btn.dataset.qchip));
  });
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('qfTopic', f.topic);
  setVal('qfEra', f.era);
  setVal('qfType', f.qtype);
  setVal('qfExam', f.exam);
  setVal('qfStatus', f.status);

  const advBtn = document.getElementById('btnToggleQuizAdv');
  if (advBtn) {
    const cnt = countAdvancedFilters();
    advBtn.textContent = cnt > 0 ? `筛选 (${cnt})` : '筛选';
  }
  document.querySelectorAll('[data-qmode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.qmode === app.ui.quizMode);
  });
  document.querySelectorAll('[data-study-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.studyMode === app.ui.quizStudyMode);
  });
  renderActiveFilterPills();
}

function renderQuiz() {
  const pane = document.getElementById('pane-quiz');
  if (!pane) return;

  const all = app.data.questions || [];
  if (!all.length) {
    pane.innerHTML = `<div class="card">题库数据 <code>data/questions.json</code> 暂未加载或为空。</div>`;
    return;
  }

  const topicsSet = new Set();
  const examsSet = new Set();
  all.forEach((q) => {
    (q.topics || []).forEach((t) => topicsSet.add(t));
    if (q.exam_id) examsSet.add(q.exam_id);
  });
  const topics = Array.from(topicsSet).sort();
  const exams = Array.from(examsSet).sort().reverse();
  const f = app.ui.quizFilter;
  const advCnt = countAdvancedFilters();

  const stageBannerHtml = Array.isArray(f.qids) && f.qids.length
    ? `<div class="stage-quiz-banner">
        <button type="button" class="btn btn-sm" id="btnBackToCurriculum">← 返回课程</button>
        <span class="tabular" style="font-weight:800;font-size:0.86em;">${escHtml(f.stageLabel || '课程关联真题')} (${f.qids.length}题)</span>
        <button type="button" class="btn btn-sm" id="btnClearStageQids">查看全部题库</button>
      </div>`
    : '';

  pane.innerHTML = `
    ${stageBannerHtml}

    <div class="quiz-controls-shell">
      <div class="chip-rail" role="tablist" aria-label="快捷筛选（支持叠加）">
        <button type="button" class="chip-btn ${isQuickChipActive('all') ? 'active' : ''}" data-qchip="all">全部 (${all.length})</button>
        <button type="button" class="chip-btn ${isQuickChipActive('recent') ? 'active' : ''}" data-qchip="recent">近5年核心卷</button>
        <button type="button" class="chip-btn ${isQuickChipActive('high_freq') ? 'active' : ''}" data-qchip="high_freq">高频必考</button>
        <button type="button" class="chip-btn ${isQuickChipActive('official') ? 'active' : ''}" data-qchip="official">官方答案</button>
        <button type="button" class="chip-btn ${isQuickChipActive('wrong') ? 'active' : ''}" data-qchip="wrong">错题本</button>
        <button type="button" class="chip-btn ${isQuickChipActive('todo') ? 'active' : ''}" data-qchip="todo">未做</button>
        <button type="button" class="chip-btn ${isQuickChipActive('starred') ? 'active' : ''}" data-qchip="starred">收藏</button>
      </div>

      <div class="quiz-search-row">
        <input id="qfSearch" type="search" class="f-input quiz-search-input" placeholder="${escHtml(COURSE_CONFIG.searchPlaceholders.quiz)}" value="${escHtml(f.search)}">
        <button type="button" class="btn btn-sm ${app.ui.quizAdvOpen ? 'btn-primary' : ''}" id="btnToggleQuizAdv">
          ${advCnt > 0 ? `筛选 (${advCnt})` : '筛选'}
        </button>
        <div class="seg-group" title="刷题模式隐藏答案；背题模式自动展开解析">
          <button type="button" class="seg-btn ${app.ui.quizStudyMode === 'practice' ? 'active' : ''}" data-study-mode="practice">刷题</button>
          <button type="button" class="seg-btn ${app.ui.quizStudyMode === 'recite' ? 'active' : ''}" data-study-mode="recite">背题</button>
        </div>
        <div class="seg-group" title="列表浏览或单题专注模式">
          <button type="button" class="seg-btn ${app.ui.quizMode === 'list' ? 'active' : ''}" data-qmode="list">列表</button>
          <button type="button" class="seg-btn ${app.ui.quizMode === 'focus' ? 'active' : ''}" data-qmode="focus">单题</button>
        </div>
        <span class="tag tag-dark tabular" id="qfHitCount">--</span>
      </div>

      <div class="active-filter-bar hidden" id="qfActiveFilters"></div>

      <div class="quiz-adv-drawer ${app.ui.quizAdvOpen ? '' : 'hidden'}" id="qfAdvancedDrawer">
        <div class="filter-grid">
          <div>
            <label class="f-label" for="qfTopic">专题过滤</label>
            <select id="qfTopic" class="f-select">
              <option value="all">全部专题</option>
              ${topics.map((t) => `<option value="${escHtml(t)}" ${f.topic === t ? 'selected' : ''}>${escHtml(t)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="f-label" for="qfEra">试卷时代</label>
            <select id="qfEra" class="f-select">
              <option value="all" ${f.era === 'all' ? 'selected' : ''}>全部题源</option>
              ${COURSE_CONFIG.eraOptions.map((o) => `<option value="${o.value}" ${f.era === o.value ? 'selected' : ''}>${escHtml(o.label)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="f-label" for="qfType">题型</label>
            <select id="qfType" class="f-select">
              <option value="all">全部题型</option>
              ${Object.entries(TYPE_LABELS).map(([k, lbl]) => `<option value="${k}" ${f.qtype === k ? 'selected' : ''}>${lbl}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="f-label" for="qfExam">年份试卷</label>
            <select id="qfExam" class="f-select">
              <option value="all">全部年份</option>
              ${exams.map((ex) => `<option value="${escHtml(ex)}" ${f.exam === ex ? 'selected' : ''}>${escHtml(ex)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="f-label" for="qfStatus">做题状态</label>
            <select id="qfStatus" class="f-select">
              <option value="all" ${f.status === 'all' ? 'selected' : ''}>全部题目</option>
              <option value="todo" ${f.status === 'todo' ? 'selected' : ''}>仅未做</option>
              <option value="wrong" ${f.status === 'wrong' ? 'selected' : ''}>仅错题本</option>
              <option value="starred" ${f.status === 'starred' ? 'selected' : ''}>仅收藏</option>
              <option value="high_freq" ${f.status === 'high_freq' ? 'selected' : ''}>高频必考</option>
              <option value="official" ${f.status === 'official' ? 'selected' : ''}>仅官方答案卷</option>
            </select>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
          <button type="button" class="btn btn-sm" id="qfReset">重置全部筛选</button>
          <button type="button" class="btn btn-sm btn-primary" id="qfCloseAdv">完成</button>
        </div>
      </div>
    </div>

    <div id="quizListHost"></div>
  `;

  const searchEl = document.getElementById('qfSearch');
  if (searchEl) {
    let debounceTimer = null;
    searchEl.addEventListener('input', (e) => {
      clearTimeout(debounceTimer);
      const val = e.target.value;
      debounceTimer = setTimeout(() => {
        app.ui.quizFilter.search = val;
        app.ui.quizPage = 1;
        app.ui.quizFocusIdx = 0;
        renderActiveFilterPills();
        renderQuizListOnly();
      }, 180);
    });
  }

  const bindSel = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', (e) => {
      app.ui.quizFilter[key] = e.target.value;
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      syncQuizFilterControls();
      renderQuizListOnly();
    });
  };
  bindSel('qfTopic', 'topic');
  bindSel('qfEra', 'era');
  bindSel('qfType', 'qtype');
  bindSel('qfExam', 'exam');
  bindSel('qfStatus', 'status');

  renderActiveFilterPills();
  renderQuizListOnly();
  updateTopbarChrome();
}


function scheduleAutoNextIfNeeded() {
  clearTimeout(app.ui.quizAutoNextTimer);
  if (app.ui.quizMode !== 'focus' || !app.ui.quizAutoNext) return;
  const len = getFilteredQuestions().length;
  if (app.ui.quizFocusIdx >= len - 1) return;
  app.ui.quizAutoNextTimer = setTimeout(() => {
    if (app.tab !== 'quiz' || app.ui.quizMode !== 'focus') return;
    const curLen = getFilteredQuestions().length;
    if (app.ui.quizFocusIdx < curLen - 1) {
      app.ui.quizFocusIdx += 1;
      renderQuizListOnly();
      scrollToFocusQuestion();
    }
  }, 650);
}

function recordObjectiveAnswer(qid, userAns, isRight) {
  const prev = app.state.questions[qid] || {};
  const wasWrong = Boolean(prev.wrong);
  const nextWrongCount = (Number(prev.wrongCount) || 0) + (isRight ? 0 : 1);
  app.state.questions[qid] = {
    ...prev,
    done: true,
    userAns,
    isRight,
    wrong: !isRight,
    partial: false,
    mastery: isRight ? 'good' : 'bad',
    attempts: (Number(prev.attempts) || 0) + 1,
    wrongCount: nextWrongCount,
    updatedAt: Date.now(),
  };
  if (isRight) {
    app.ui.quizSessionStreak += 1;
    if (wasWrong) showToast('✓ 错题已消灭！');
    scheduleAutoNextIfNeeded();
  } else {
    app.ui.quizSessionStreak = 0;
    app.ui.quizDisclosure[qid] = { ...(app.ui.quizDisclosure[qid] || {}), ans: true };
  }
  markStateChanged(true);
  updateSingleQuestionCard(qid);
}

function bindQuizDelegation() {
  const pane = document.getElementById('pane-quiz');
  if (!pane) return;

  let draftSaveTimer = null;
  const persistDraftSoon = () => {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => markStateChanged(false), 450);
  };

  // Input & textarea draft auto-save (ZERO re-render while typing!)
  pane.addEventListener('input', (e) => {
    const blankEl = e.target.closest('[data-blank-qid]');
    if (blankEl) {
      const qid = blankEl.dataset.blankQid;
      const idx = Number(blankEl.dataset.blankIdx);
      const prev = app.state.questions[qid] || {};
      const prevMap = (prev.userDraft && typeof prev.userDraft === 'object' && !Array.isArray(prev.userDraft))
        ? { ...prev.userDraft }
        : {};
      prevMap[idx] = blankEl.value;
      app.state.questions[qid] = { ...prev, userDraft: prevMap, updatedAt: Date.now() };
      persistDraftSoon();
      return;
    }

    const draftEl = e.target.closest('[data-draft-qid]');
    if (draftEl) {
      const qid = draftEl.dataset.draftQid;
      const prev = app.state.questions[qid] || {};
      app.state.questions[qid] = { ...prev, userDraft: draftEl.value, updatedAt: Date.now() };
      persistDraftSoon();
      return;
    }

    const noteEl = e.target.closest('[data-note-input]');
    if (noteEl) {
      const qid = noteEl.dataset.noteInput;
      app.state.notes[qid] = { text: noteEl.value, updatedAt: Date.now() };
      persistDraftSoon();
    }
  });

  // Checkbox changes (rubric & auto-next toggle)
  pane.addEventListener('change', (e) => {
    const rubricChk = e.target.closest('[data-rubric-qid]');
    if (rubricChk) {
      const qid = rubricChk.dataset.rubricQid;
      const idx = rubricChk.dataset.rubricIdx;
      const cur = app.ui.quizRubricChecks[qid] || {};
      app.ui.quizRubricChecks[qid] = { ...cur, [idx]: rubricChk.checked };
      rubricChk.closest('.rubric-chip')?.classList.toggle('checked', rubricChk.checked);
      return;
    }

    if (e.target.id === 'chkAutoNext') {
      app.ui.quizAutoNext = Boolean(e.target.checked);
      localStorage.setItem(COURSE_CONFIG.storageKeys.quizAutoNext, app.ui.quizAutoNext ? '1' : '0');
      showToast(app.ui.quizAutoNext ? '已开启：答对自动下一题' : '已关闭：答对自动下一题');
    }
  });

  // Tab indentation in programming code editor & Enter submit in fill_blank inputs
  pane.addEventListener('keydown', (e) => {
    const codeEd = e.target.closest('[data-code-editor="1"]');
    if (codeEd && e.key === 'Tab') {
      e.preventDefault();
      const start = codeEd.selectionStart;
      const end = codeEd.selectionEnd;
      const val = codeEd.value;
      codeEd.value = `${val.slice(0, start)}  ${val.slice(end)}`;
      codeEd.selectionStart = codeEd.selectionEnd = start + 2;
      codeEd.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    const blankEl = e.target.closest('[data-blank-qid]');
    if (blankEl && e.key === 'Enter') {
      e.preventDefault();
      const qid = blankEl.dataset.blankQid;
      const card = document.getElementById(`qcard-${qid}`);
      const allBlanks = card ? Array.from(card.querySelectorAll('[data-blank-qid]')) : [];
      const pos = allBlanks.indexOf(blankEl);
      if (pos >= 0 && pos < allBlanks.length - 1) {
        allBlanks[pos + 1].focus();
      } else {
        app.ui.quizSubjChecked[qid] = true;
        app.ui.quizDisclosure[qid] = { ...(app.ui.quizDisclosure[qid] || {}), ans: true };
        updateSingleQuestionCard(qid);
      }
    }
  });

  pane.addEventListener('click', (e) => {
    if (e.target.closest('#btnBackToCurriculum')) {
      triggerInAppBack();
      return;
    }
    if (e.target.closest('#btnClearStageQids')) {
      app.ui.quizFilter.qids = null;
      app.ui.quizFilter.stageLabel = '';
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      renderQuiz();
      return;
    }

    const qchip = e.target.closest('[data-qchip]');
    if (qchip) {
      const kind = qchip.dataset.qchip;
      const f = app.ui.quizFilter;
      if (kind === 'all') {
        app.ui.quizFilter = {
          topic: 'all',
          era: 'all',
          qtype: 'all',
          exam: 'all',
          status: 'all',
          search: f.search || '',
          qids: null,
          stageLabel: '',
        };
        pane.querySelector('.stage-quiz-banner')?.remove();
      } else if (kind === 'recent') {
        f.era = f.era === 'recent' ? 'all' : 'recent';
      } else if (['high_freq', 'official', 'wrong', 'todo', 'starred'].includes(kind)) {
        f.status = f.status === kind ? 'all' : kind;
      }
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      syncQuizFilterControls();
      renderQuizListOnly();
      updateTopbarChrome();
      return;
    }

    const clearOne = e.target.closest('[data-clear-filter]');
    if (clearOne) {
      const key = clearOne.dataset.clearFilter;
      const f = app.ui.quizFilter;
      if (key === 'qids') {
        f.qids = null;
        f.stageLabel = '';
        pane.querySelector('.stage-quiz-banner')?.remove();
      } else if (key === 'search') {
        f.search = '';
        const sEl = document.getElementById('qfSearch');
        if (sEl) sEl.value = '';
      } else if (key in f) {
        f[key] = 'all';
      }
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      syncQuizFilterControls();
      renderQuizListOnly();
      updateTopbarChrome();
      return;
    }

    if (e.target.closest('#btnClearAllFiltersInline')) {
      app.ui.quizFilter = { topic: 'all', era: 'all', qtype: 'all', exam: 'all', status: 'all', search: '', qids: null, stageLabel: '' };
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      const sEl = document.getElementById('qfSearch');
      if (sEl) sEl.value = '';
      pane.querySelector('.stage-quiz-banner')?.remove();
      syncQuizFilterControls();
      renderQuizListOnly();
      updateTopbarChrome();
      return;
    }

    if (e.target.closest('#btnToggleQuizAdv')) {
      setQuizAdvOpen(!app.ui.quizAdvOpen);
      return;
    }
    if (e.target.closest('#qfCloseAdv')) {
      setQuizAdvOpen(false);
      return;
    }
    if (e.target.closest('#qfReset')) {
      app.ui.quizFilter = { topic: 'all', era: 'all', qtype: 'all', exam: 'all', status: 'all', search: '', qids: null, stageLabel: '' };
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      const sEl = document.getElementById('qfSearch');
      if (sEl) sEl.value = '';
      syncQuizFilterControls();
      renderQuizListOnly();
      return;
    }

    // Study mode toggle (practice <-> recite)
    const studyBtn = e.target.closest('[data-study-mode]');
    if (studyBtn) {
      const next = studyBtn.dataset.studyMode;
      if (next !== app.ui.quizStudyMode) {
        app.ui.quizStudyMode = next;
        localStorage.setItem(COURSE_CONFIG.storageKeys.quizStudyMode, next);
        syncQuizFilterControls();
        renderQuizListOnly();
        showToast(next === 'recite' ? '已切换至背题模式（自动展开答案解析）' : '已切换至刷题模式');
      }
      return;
    }

    // View mode toggle (list <-> focus)
    const modeBtn = e.target.closest('[data-qmode]');
    if (modeBtn) {
      const nextMode = modeBtn.dataset.qmode;
      if (nextMode !== app.ui.quizMode) {
        if (nextMode === 'focus') pushViewHistory(captureCurrentViewSnapshot());
        app.ui.quizMode = nextMode;
        syncQuizFilterControls();
        renderQuizListOnly();
        updateTopbarChrome();
      }
      return;
    }

    // Jump from List card directly into Focus mode on that exact question
    const focusJumpBtn = e.target.closest('[data-focus-jump-qid]');
    if (focusJumpBtn) {
      const qid = focusJumpBtn.dataset.focusJumpQid;
      const filtered = getFilteredQuestions();
      const idx = filtered.findIndex((item) => item.id === qid);
      if (idx >= 0) {
        pushViewHistory(captureCurrentViewSnapshot());
        app.ui.quizFocusIdx = idx;
        app.ui.quizMode = 'focus';
        syncQuizFilterControls();
        renderQuizListOnly();
        updateTopbarChrome();
        scrollWorkspaceTop();
      }
      return;
    }

    if (e.target.closest('#btnToggleFocusControls')) {
      app.ui.quizFocusControlsOpen = !app.ui.quizFocusControlsOpen;
      renderQuizListOnly();
      if (app.ui.quizFocusControlsOpen) scrollWorkspaceTop();
      return;
    }
    if (e.target.closest('#btnFocusBackList')) {
      app.ui.quizFocusControlsOpen = false;
      triggerInAppBack();
      return;
    }
    if (e.target.closest('#btnToggleJumpGrid')) {
      app.ui.quizJumpOpen = !app.ui.quizJumpOpen;
      renderQuizListOnly();
      return;
    }
    if (e.target.closest('#btnToggleShortcuts') || e.target.closest('#btnCloseShortcuts')) {
      app.ui.quizShortcutsOpen = !app.ui.quizShortcutsOpen;
      renderQuizListOnly();
      return;
    }

    const sheetFilterBtn = e.target.closest('[data-sheet-filter]');
    if (sheetFilterBtn) {
      app.ui.quizSheetFilter = sheetFilterBtn.dataset.sheetFilter;
      renderQuizListOnly();
      return;
    }

    const jumpDot = e.target.closest('[data-focus-idx]');
    if (jumpDot) {
      clearTimeout(app.ui.quizAutoNextTimer);
      app.ui.quizFocusIdx = Number(jumpDot.dataset.focusIdx) || 0;
      renderQuizListOnly();
      scrollToFocusQuestion();
      return;
    }

    if (e.target.closest('#qFocusPrev')) {
      clearTimeout(app.ui.quizAutoNextTimer);
      if (app.ui.quizFocusIdx > 0) {
        app.ui.quizFocusIdx -= 1;
        renderQuizListOnly();
        scrollToFocusQuestion();
      }
      return;
    }
    if (e.target.closest('#qFocusNext')) {
      clearTimeout(app.ui.quizAutoNextTimer);
      const len = getFilteredQuestions().length;
      if (app.ui.quizFocusIdx < len - 1) {
        app.ui.quizFocusIdx += 1;
        renderQuizListOnly();
        scrollToFocusQuestion();
      }
      return;
    }

    const thumbDisc = e.target.closest('[data-thumb-disc]');
    if (thumbDisc) {
      const bar = document.getElementById('quizFocusThumbBar');
      const qid = bar?.dataset.focusQid;
      const layer = thumbDisc.dataset.thumbDisc;
      if (qid && layer) {
        const cur = app.ui.quizDisclosure[qid] || {};
        app.ui.quizDisclosure[qid] = { ...cur, [layer]: !cur[layer] };
        updateSingleQuestionCard(qid);
      }
      return;
    }

    if (e.target.closest('#qPagePrev')) {
      if (app.ui.quizPage > 1) {
        app.ui.quizPage -= 1;
        renderQuizListOnly();
        scrollWorkspaceTop();
      }
      return;
    }
    if (e.target.closest('#qPageNext')) {
      const totalPages = Math.max(1, Math.ceil(getFilteredQuestions().length / 12));
      if (app.ui.quizPage < totalPages) {
        app.ui.quizPage += 1;
        renderQuizListOnly();
        scrollWorkspaceTop();
      }
      return;
    }

    // Objective: True/False
    const tfBtn = e.target.closest('[data-tf-qid]');
    if (tfBtn) {
      const qid = tfBtn.dataset.tfQid;
      const val = tfBtn.dataset.tfVal;
      const q = app.data.questionById.get(qid);
      if (!q) return;
      const ans = String(q.answer_key || q.answer || '').trim();
      const correctIsTrue = ans === '√' || ans === 'T' || ans === '对' || ans === '正确' || ans.toLowerCase() === 'true';
      recordObjectiveAnswer(qid, val, (val === 'T') === correctIsTrue);
      return;
    }

    // Objective: Choice
    const chBtn = e.target.closest('[data-ch-qid]');
    if (chBtn) {
      const qid = chBtn.dataset.chQid;
      const key = chBtn.dataset.chKey;
      const q = app.data.questionById.get(qid);
      if (!q) return;
      const correctKey = String(q.answer_key || q.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
      recordObjectiveAnswer(qid, key, key === correctKey);
      return;
    }

    // Subjective: Submit / Skip / Clear
    const subjSubmit = e.target.closest('[data-subj-submit]');
    if (subjSubmit) {
      const qid = subjSubmit.dataset.subjSubmit;
      app.ui.quizSubjChecked[qid] = true;
      app.ui.quizDisclosure[qid] = { ...(app.ui.quizDisclosure[qid] || {}), ans: true };
      markStateChanged(false);
      updateSingleQuestionCard(qid);
      return;
    }

    const subjSkip = e.target.closest('[data-subj-skip]');
    if (subjSkip) {
      const qid = subjSkip.dataset.subjSkip;
      app.ui.quizSubjChecked[qid] = true;
      app.ui.quizDisclosure[qid] = { ...(app.ui.quizDisclosure[qid] || {}), ans: true };
      updateSingleQuestionCard(qid);
      return;
    }

    const subjClear = e.target.closest('[data-subj-clear]');
    if (subjClear) {
      const qid = subjClear.dataset.subjClear;
      const prev = app.state.questions[qid] || {};
      app.state.questions[qid] = { ...prev, userDraft: '', updatedAt: Date.now() };
      delete app.ui.quizSubjChecked[qid];
      markStateChanged(false);
      updateSingleQuestionCard(qid);
      return;
    }

    // Subjective 3-tier Mastery Rating (good / partial / bad)
    const selfBtn = e.target.closest('[data-self-qid]');
    if (selfBtn) {
      const qid = selfBtn.dataset.selfQid;
      const grade = selfBtn.dataset.selfGrade || (selfBtn.dataset.selfOk === '1' ? 'good' : 'bad');
      const prev = app.state.questions[qid] || {};
      const wasWrong = Boolean(prev.wrong);
      const isGood = grade === 'good';
      const isPartial = grade === 'partial';
      app.state.questions[qid] = {
        ...prev,
        done: true,
        isRight: isGood,
        wrong: !isGood,
        partial: isPartial,
        mastery: grade,
        attempts: (Number(prev.attempts) || 0) + 1,
        wrongCount: (Number(prev.wrongCount) || 0) + (isGood ? 0 : 1),
        updatedAt: Date.now(),
      };
      if (isGood) {
        app.ui.quizSessionStreak += 1;
        if (wasWrong) showToast('✓ 错题已消灭！');
        else showToast('✓ 已标记为完全掌握');
      } else if (isPartial) {
        app.ui.quizSessionStreak = 0;
        showToast('△ 已标记部分掌握（纳入错题本复习）');
      } else {
        app.ui.quizSessionStreak = 0;
        showToast('✗ 已记入错题本');
      }
      markStateChanged(true);
      updateSingleQuestionCard(qid);
      return;
    }

    // Reset / Retry question
    const resetBtn = e.target.closest('[data-reset-qid]');
    if (resetBtn) {
      const qid = resetBtn.dataset.resetQid;
      const prev = app.state.questions[qid] || {};
      app.state.questions[qid] = {
        ...prev,
        done: false,
        userAns: undefined,
        isRight: undefined,
        partial: false,
        mastery: undefined,
        updatedAt: Date.now(),
      };
      delete app.ui.quizSubjChecked[qid];
      if (app.ui.quizDisclosure[qid]) app.ui.quizDisclosure[qid].ans = false;
      markStateChanged(true);
      updateSingleQuestionCard(qid);
      showToast('已重置本题，可重新作答');
      return;
    }

    // Star / Unstar
    const starBtn = e.target.closest('[data-star-qid]');
    if (starBtn) {
      const qid = starBtn.dataset.starQid;
      const prev = app.state.questions[qid] || {};
      app.state.questions[qid] = { ...prev, starred: !prev.starred, updatedAt: Date.now() };
      markStateChanged(true);
      updateSingleQuestionCard(qid);
      return;
    }

    // Progressive Disclosure toggles
    const discBtn = e.target.closest('[data-disc-qid]');
    if (discBtn) {
      const qid = discBtn.dataset.discQid;
      const layer = discBtn.dataset.discLayer;
      const cur = app.ui.quizDisclosure[qid] || {};
      app.ui.quizDisclosure[qid] = { ...cur, [layer]: !cur[layer] };
      updateSingleQuestionCard(qid);
      return;
    }

    // Personal Note toggle & save
    const noteToggle = e.target.closest('[data-note-toggle]');
    if (noteToggle) {
      const qid = noteToggle.dataset.noteToggle;
      app.ui.quizNoteOpen[qid] = !app.ui.quizNoteOpen[qid];
      updateSingleQuestionCard(qid);
      return;
    }
    const noteSave = e.target.closest('[data-note-save]');
    if (noteSave) {
      const qid = noteSave.dataset.noteSave;
      markStateChanged(true);
      showToast('笔记已保存并同步');
      updateSingleQuestionCard(qid);
      return;
    }

    // Open offline stat table calculator
    const statTblBtn = e.target.closest('[data-open-stat-table]');
    if (statTblBtn) {
      app.ui.activeVizId = 'v_stat_tables';
      switchTab('visualizers');
      return;
    }

    // Inline Visualizer toggle
    const vizBtn = e.target.closest('[data-q-viz]');
    if (vizBtn) {
      const qid = vizBtn.dataset.qViz;
      app.ui.quizVizOpen[qid] = !app.ui.quizVizOpen[qid];
      updateSingleQuestionCard(qid);
    }
  });

  // Touch Swipe Left/Right in Focus Mode to switch Prev/Next question
  let sx = 0;
  let sy = 0;
  let st = 0;
  let ignoreSwipe = false;

  pane.addEventListener('touchstart', (e) => {
    if (app.ui.quizMode !== 'focus' || e.touches.length !== 1) return;
    ignoreSwipe = Boolean(e.target.closest('pre, code, .viz-svg-wrap, .chip-rail, input, select, textarea'));
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    st = Date.now();
  }, { passive: true });

  pane.addEventListener('touchend', (e) => {
    if (app.ui.quizMode !== 'focus' || ignoreSwipe || !e.changedTouches.length) return;
    if (!e.target.closest('#focusSwipeWrap')) return;
    const dt = Date.now() - st;
    if (dt > 600) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      const len = getFilteredQuestions().length;
      if (dx < 0 && app.ui.quizFocusIdx < len - 1) {
        app.ui.quizFocusIdx += 1;
        renderQuizListOnly();
        scrollToFocusQuestion();
      } else if (dx > 0 && app.ui.quizFocusIdx > 0) {
        app.ui.quizFocusIdx -= 1;
        renderQuizListOnly();
        scrollToFocusQuestion();
      }
    }
  }, { passive: true });
}

function bindQuizKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (app.tab !== 'quiz' || app.ui.quizMode !== 'focus') return;
    if (isPdfOpen() || app.ui.appearanceOpen || app.ui.quizAdvOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

    const filtered = getFilteredQuestions();
    if (!filtered.length) return;
    const q = filtered[app.ui.quizFocusIdx];
    if (!q) return;

    const k = e.key;
    const kl = k.toLowerCase();

    if (k === 'ArrowLeft' || kl === 'j') {
      if (app.ui.quizFocusIdx > 0) {
        e.preventDefault();
        clearTimeout(app.ui.quizAutoNextTimer);
        app.ui.quizFocusIdx -= 1;
        renderQuizListOnly();
        scrollToFocusQuestion();
      }
      return;
    }
    if (k === 'ArrowRight' || kl === 'k') {
      if (app.ui.quizFocusIdx < filtered.length - 1) {
        e.preventDefault();
        clearTimeout(app.ui.quizAutoNextTimer);
        app.ui.quizFocusIdx += 1;
        renderQuizListOnly();
        scrollToFocusQuestion();
      }
      return;
    }
    if (kl === 'h') {
      e.preventDefault();
      const cur = app.ui.quizDisclosure[q.id] || {};
      app.ui.quizDisclosure[q.id] = { ...cur, h1: !cur.h1 };
      updateSingleQuestionCard(q.id);
      return;
    }
    if (kl === 'p') {
      e.preventDefault();
      const cur = app.ui.quizDisclosure[q.id] || {};
      app.ui.quizDisclosure[q.id] = { ...cur, h2: !cur.h2 };
      updateSingleQuestionCard(q.id);
      return;
    }
    if (k === ' ') {
      e.preventDefault();
      const cur = app.ui.quizDisclosure[q.id] || {};
      app.ui.quizDisclosure[q.id] = { ...cur, ans: !cur.ans };
      updateSingleQuestionCard(q.id);
      return;
    }
    if (kl === 's') {
      e.preventDefault();
      const prev = app.state.questions[q.id] || {};
      app.state.questions[q.id] = { ...prev, starred: !prev.starred, updatedAt: Date.now() };
      markStateChanged(true);
      updateSingleQuestionCard(q.id);
      return;
    }
    if (kl === 'g') {
      e.preventDefault();
      app.ui.quizJumpOpen = !app.ui.quizJumpOpen;
      renderQuizListOnly();
      return;
    }
    if (kl === 'r') {
      e.preventDefault();
      const prev = app.state.questions[q.id] || {};
      app.state.questions[q.id] = { ...prev, done: false, userAns: undefined, isRight: undefined, partial: false, mastery: undefined, updatedAt: Date.now() };
      delete app.ui.quizSubjChecked[q.id];
      if (app.ui.quizDisclosure[q.id]) app.ui.quizDisclosure[q.id].ans = false;
      markStateChanged(true);
      updateSingleQuestionCard(q.id);
      showToast('已重置本题');
      return;
    }
    if (k === '?') {
      e.preventDefault();
      app.ui.quizShortcutsOpen = !app.ui.quizShortcutsOpen;
      renderQuizListOnly();
      return;
    }

    if (q.question_type === 'true_false' && ['t', 'f', '1', '2'].includes(kl)) {
      e.preventDefault();
      const val = (kl === 't' || kl === '1') ? 'T' : 'F';
      const ans = String(q.answer_key || q.answer || '').trim();
      const correctIsTrue = ans === '√' || ans === 'T' || ans === '对' || ans === '正确' || ans.toLowerCase() === 'true';
      recordObjectiveAnswer(q.id, val, (val === 'T') === correctIsTrue);
      return;
    }

    if (q.question_type === 'choice' && ['a', 'b', 'c', 'd'].includes(kl)) {
      const key = kl.toUpperCase();
      const opts = q.options || [];
      if (opts.length >= key.charCodeAt(0) - 64) {
        e.preventDefault();
        const correctKey = String(q.answer_key || q.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
        recordObjectiveAnswer(q.id, key, key === correctKey);
      }
    }
  });
}

/* ---------------- 04 Library (Unified Multi-Source Search + Normalized TOC) ---------------- */
function highlightSnippet(text, kw) {
  return highlightSearchSnippet(text, kw, escHtml, 180);
}

function getGuidePrintedPage(slidePage) {
  if (!slidePage) return null;
  if (slidePage.printed_page !== undefined) return slidePage.printed_page;
  const isGuide = COURSE_CONFIG.guide?.file && slidePage.file === COURSE_CONFIG.guide.file;
  if (isGuide) {
    return getMappedPrintedPage(slidePage.page, [], COURSE_CONFIG.guide.pageZones);
  }
  return null;
}

function renderSlideSearchResultsOnly() {
  const host = document.getElementById('libSlideResultsHost');
  if (!host) return;
  const kw = (app.ui.slideSearch || '').trim();
  if (!kw) {
    host.innerHTML = '';
    return;
  }
  const plan = buildSearchPlan(kw);
  if (!plan) {
    host.innerHTML = '';
    return;
  }

  const cache = app.data.searchCache || {};
  const tbFile = app.data.toc?.pdf_file || COURSE_CONFIG.textbook.file;
  const tocEntries = app.data.toc?.entries || app.data.toc?.toc || [];

  // 1. Slides & Guides PDF pages (direct hits first, then related hits)
  const slideHits = [];
  for (const entry of cache.slides || []) {
    const tTitle = matchNormalizedText(entry.titleKwNorm, plan, { allowRelated: false });
    const tBody = tTitle ? 1 : matchNormalizedText(entry.norm, plan, { allowRelated: true });
    if (tBody > 0) {
      const score = tTitle === 1 ? 0 : (tBody === 1 ? 1 : 2);
      slideHits.push({ page: entry.item, score, isRelated: tBody === 2 });
    }
  }
  slideHits.sort((a, b) => a.score - b.score || (a.page.file === b.page.file ? a.page.page - b.page.page : a.page.file.localeCompare(b.page.file)));

  // 2. Textbook TOC & Appendix Tables
  const tocHits = [];
  for (const entry of cache.toc || []) {
    const tier = matchNormalizedText(entry.norm, plan, { allowRelated: true });
    if (tier > 0) tocHits.push({ item: entry.item, tier });
  }
  tocHits.sort((a, b) => a.tier - b.tier);

  // 3. Questions (direct core -> direct solution -> related)
  const qHits = [];
  for (const q of app.data.questions || []) {
    const qEntry = cache.questions?.get(q.id);
    if (!qEntry) continue;
    const cTier = matchNormalizedText(qEntry.core, plan, { allowRelated: false });
    const sTier = cTier ? 0 : matchNormalizedText(qEntry.sol, plan, { allowRelated: false });
    const rTier = (cTier || sTier) ? 0 : matchNormalizedText(`${qEntry.core} ${qEntry.sol}`, plan, { allowRelated: true });
    const rank = cTier ? 1 : (sTier ? 2 : (rTier ? 3 : 0));
    if (rank) qHits.push({ q, rank });
  }
  qHits.sort((a, b) => a.rank - b.rank);

  // 4. Curriculum Lessons & Digests (direct first, then related)
  const lessonHits = (cache.lessons || [])
    .map((e) => ({ ...e, tier: matchNormalizedText(e.norm, plan, { allowRelated: true }) }))
    .filter((e) => e.tier > 0)
    .sort((a, b) => a.tier - b.tier);
  const digestHits = (cache.digests || [])
    .map((e) => ({ ...e, tier: matchNormalizedText(e.norm, plan, { allowRelated: true }) }))
    .filter((e) => e.tier > 0)
    .sort((a, b) => a.tier - b.tier);

  // 5. Manuals, Flashcards, Templates (direct first, then related)
  const manualHits = (cache.manuals || [])
    .map((e) => ({ ...e, tier: matchNormalizedText(e.norm, plan, { allowRelated: true }) }))
    .filter((e) => e.tier > 0)
    .sort((a, b) => a.tier - b.tier);
  const fcHits = (cache.flashcards || [])
    .map((e) => ({ ...e, tier: matchNormalizedText(e.norm, plan, { allowRelated: true }) }))
    .filter((e) => e.tier > 0)
    .sort((a, b) => a.tier - b.tier);
  const tplHits = (cache.templates || [])
    .map((e) => ({ ...e, tier: matchNormalizedText(e.norm, plan, { allowRelated: true }) }))
    .filter((e) => e.tier > 0)
    .sort((a, b) => a.tier - b.tier);

  const totalCount = slideHits.length + tocHits.length + qHits.length + lessonHits.length + digestHits.length + manualHits.length + fcHits.length + tplHits.length;

  if (totalCount === 0) {
    host.innerHTML = `<div class="card" style="margin-top:10px;">${escHtml(COURSE_CONFIG.searchPlaceholders.slidesEmpty)}</div>`;
    return;
  }

  const summaryParts = [];
  if (slideHits.length) summaryParts.push(`提纲与全解 ${slideHits.length} 页`);
  if (tocHits.length) summaryParts.push(`教材目录 ${tocHits.length} 条`);
  if (qHits.length) summaryParts.push(`真题 ${qHits.length} 题`);
  if (lessonHits.length + digestHits.length) summaryParts.push(`讲义/精摘 ${lessonHits.length + digestHits.length} 处`);
  if (manualHits.length + fcHits.length + tplHits.length) summaryParts.push(`手册/闪卡/套路 ${manualHits.length + fcHits.length + tplHits.length} 处`);

  const slidesHtml = slideHits.length ? `
    <details open style="margin-top:10px;">
      <summary style="cursor:pointer;font-weight:800;padding:4px 0;">提纲与习题全解 PDF（${slideHits.length} 页 · 点击直跳）</summary>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
        ${slideHits.slice(0, 40).map(({ page: h, isRelated }) => {
          const pdfP = Number(h.page) || 1;
          const prP = getGuidePrintedPage(h);
          const isGuide = COURSE_CONFIG.guide?.file && h.file === COURSE_CONFIG.guide.file;
          const badge = isGuide && prP ? `书 P.${prP} (PDF ${pdfP})` : `P.${pdfP}`;
          const lbl = isGuide && prP
            ? `${h.name.replace('.pdf', '')} · 书P.${prP}`
            : `${h.name.replace('.pdf', '')} · P.${pdfP}`;
          return `
            <div class="search-result-item pdf-chip-wrap"
              data-pdf-file="${escHtml(h.file)}"
              data-pdf-page="${pdfP}"
              data-pdf-printed-page="${prP ?? ''}"
              data-pdf-label="${escHtml(lbl)}">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <strong style="font-size:0.9em;">${escHtml(h.name.replace('.pdf', ''))}${isRelated ? ' <span class="tag" style="font-weight:600;">关联</span>' : ''}</strong>
                <span class="tag tag-accent tabular">${escHtml(badge)}</span>
              </div>
              ${h.title ? `<div style="font-size:0.86em;font-weight:700;">${escHtml(h.title)}</div>` : ''}
              <div class="muted" style="font-size:0.83em;">${highlightSnippet(h.text, kw)}</div>
            </div>`;
        }).join('')}
      </div>
    </details>` : '';

  const tocHtml = tocHits.length ? `
    <details open style="margin-top:10px;">
      <summary style="cursor:pointer;font-weight:800;padding:4px 0;">浙大五版教材目录与附表（${tocHits.length} 条）</summary>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
        ${tocHits.slice(0, 12).map(({ item: it }) => {
          const pdfP = Number(it.pdf_page ?? it.page ?? 1);
          const prP = getMappedPrintedPage(pdfP, tocEntries, COURSE_CONFIG.textbook.pageZones);
          const pageTxt = prP ? `P.${prP}` : `PDF ${pdfP}`;
          return `
            <div class="search-result-item pdf-chip-wrap"
              data-pdf-file="${escHtml(tbFile)}"
              data-pdf-page="${pdfP}"
              data-pdf-printed-page="${prP ?? ''}"
              data-pdf-label="${escHtml(`浙大五版 ${pageTxt} · ${String(it.title || '').trim()}`)}">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <strong style="font-size:0.9em;">${escHtml(it.title || '')}</strong>
                <span class="tag tag-accent tabular">${escHtml(pageTxt)}</span>
              </div>
            </div>`;
        }).join('')}
      </div>
    </details>` : '';

  const quizHtml = qHits.length ? `
    <details open style="margin-top:10px;">
      <summary style="cursor:pointer;font-weight:800;padding:4px 0;">历年真题与补漏题（${qHits.length} 题）</summary>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
        ${qHits.slice(0, 6).map(({ q, rank }) => {
          const plainStem = String(q.stem_html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const rankTag = rank === 1 ? '题干/考点' : (rank === 2 ? '解析命中' : '关联应用');
          return `
            <div class="search-result-item" data-search-open-quiz-id="${escHtml(q.id)}">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <strong style="font-size:0.88em;" class="tabular">${escHtml(q.id)} · ${escHtml(q.cluster_label || (q.topics || [])[0] || '')}</strong>
                <span class="tag tabular">${escHtml(rankTag)}</span>
              </div>
              <div class="muted" style="font-size:0.82em;">${escHtml(plainStem.slice(0, 110))}${plainStem.length > 110 ? '...' : ''}</div>
            </div>`;
        }).join('')}
        <button type="button" class="btn btn-sm btn-primary" data-search-jump-quiz="${escHtml(kw)}" style="align-self:flex-start;margin-top:2px;">
          在习题练习中查看全部 ${qHits.length} 题 →
        </button>
      </div>
    </details>` : '';

  const studyCount = lessonHits.length + digestHits.length + manualHits.length + fcHits.length + tplHits.length;
  const studyHtml = studyCount ? `
    <details ${slideHits.length + tocHits.length < 4 ? 'open' : ''} style="margin-top:10px;">
      <summary style="cursor:pointer;font-weight:800;padding:4px 0;">课程讲义、精摘、手册与闪卡（${studyCount} 处）</summary>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
        ${lessonHits.slice(0, 6).map((e) => `
          <div class="search-result-item" data-search-jump-lesson="${escHtml(e.lesson.id)}" data-search-stage-idx="${e.stageIdx}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
              <strong style="font-size:0.88em;">[讲义 S${escHtml(e.stageCode)}] ${escHtml(e.lesson.title || '')}</strong>
              <span class="tag">去讲义 →</span>
            </div>
            ${e.lesson.summary ? `<div class="muted" style="font-size:0.82em;">${escHtml(String(e.lesson.summary).slice(0, 100))}</div>` : ''}
          </div>
        `).join('')}
        ${manualHits.slice(0, 5).map((e) => `
          <div class="search-result-item" data-search-jump-manual="${e.idx}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
              <strong style="font-size:0.88em;">[救命手册] ${escHtml(e.manual.title || '')}</strong>
              <span class="tag">去手册 →</span>
            </div>
            ${e.manual.subtitle ? `<div class="muted" style="font-size:0.82em;">${escHtml(String(e.manual.subtitle).slice(0, 100))}</div>` : ''}
          </div>
        `).join('')}
        ${tplHits.slice(0, 5).map((e) => `
          <div class="search-result-item" data-search-jump-tpl="${escHtml(e.tpl.category || 'all')}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
              <strong style="font-size:0.88em;">[解题套路] ${escHtml(e.tpl.title || '')}</strong>
              <span class="tag">去套路 →</span>
            </div>
          </div>
        `).join('')}
        ${fcHits.slice(0, 6).map((e) => {
          const frontTxt = String(e.card.front_html || e.card.front || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          return `
            <div class="search-result-item" data-search-jump-fc="${e.idx}">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <strong style="font-size:0.88em;">[记忆闪卡] ${escHtml(frontTxt.slice(0, 60))}${frontTxt.length > 60 ? '...' : ''}</strong>
                <span class="tag">去闪卡 →</span>
              </div>
            </div>`;
        }).join('')}
        ${digestHits.slice(0, 6).map((e) => `
          <div class="search-result-item" data-search-jump-stage="${escHtml(e.digest.stage || '01')}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
              <strong style="font-size:0.88em;">[考点精摘 S${escHtml(e.digest.stage || '--')}] ${escHtml(e.digest.title || '')}</strong>
              <span class="tag">去对应关 →</span>
            </div>
            <div class="muted" style="font-size:0.82em;">${escHtml(String(e.digest.one_liner || '').slice(0, 100))}</div>
          </div>
        `).join('')}
      </div>
    </details>` : '';

  host.innerHTML = `
    <div style="margin:10px 0 6px;font-weight:800;font-size:0.9em;" class="tabular">全库命中：${escHtml(summaryParts.join(' · '))}</div>
    ${slidesHtml}
    ${tocHtml}
    ${quizHtml}
    ${studyHtml}
  `;
}

function renderTocListOnly() {
  const host = document.getElementById('libTocListHost');
  if (!host) return;
  const tocEntries = app.data.toc?.entries || app.data.toc?.toc || [];
  const tbFile = app.data.toc?.pdf_file || COURSE_CONFIG.textbook.file;
  const plan = buildSearchPlan(app.ui.tocSearch || '');
  const stFilter = app.ui.tocStageFilter || 'all';
  const tocCache = app.data.searchCache?.toc;

  const filteredToc = tocEntries.filter((it, idx) => {
    if (stFilter === 'core') {
      if (!it.core) return false;
    } else if (stFilter !== 'all') {
      const matchPrimary = it.stage === stFilter;
      const matchExtra = Array.isArray(it.extra_stages) && it.extra_stages.includes(stFilter);
      if (!matchPrimary && !matchExtra) return false;
    }
    if (!plan) return true;
    const norm = tocCache?.[idx]?.norm
      || normalizeSearchCore(`${it.title || ''} P.${it.printed_page ?? ''} ${it.printed_page ?? ''} PDF${it.pdf_page ?? ''} ${it.pdf_page ?? ''} s${it.stage || ''}`);
    return matchNormalizedText(norm, plan, { allowRelated: true }) > 0;
  });

  host.innerHTML = filteredToc.length
    ? filteredToc.map((it) => {
        const lvl = Math.min(3, Math.max(1, Number(it.level) || 1));
        const pdfP = Number(it.pdf_page ?? it.page ?? 1);
        const prP = getMappedPrintedPage(pdfP, tocEntries, COURSE_CONFIG.textbook.pageZones);
        const pageTxt = prP != null ? `P.${prP}` : `PDF ${pdfP}`;
        const stBadges = [];
        if (it.core && it.stage) {
          const sn = STAGE_SHORT_NAMES[it.stage] || '';
          stBadges.push(`<button type="button" class="toc-jump-stage tabular" data-jump-stage="${escHtml(it.stage)}" data-jump-lesson="${escHtml(it.lesson_id || '')}" title="前往 Stage ${escHtml(it.stage)} ${escHtml(sn)} 对应课程">S${escHtml(it.stage)} ${escHtml(sn)}</button>`);
        }
        if (Array.isArray(it.extra_stages)) {
          it.extra_stages.forEach((es, idx) => {
            const sn = STAGE_SHORT_NAMES[es] || '';
            const elid = Array.isArray(it.extra_lesson_ids) ? (it.extra_lesson_ids[idx] || '') : '';
            stBadges.push(`<button type="button" class="toc-jump-stage tabular" data-jump-stage="${escHtml(es)}" data-jump-lesson="${escHtml(elid)}" title="前往 Stage ${escHtml(es)} ${escHtml(sn)} 对应课程">S${escHtml(es)} ${escHtml(sn)}</button>`);
          });
        }
        return `<div class="toc-row toc-row-split lvl-${lvl}">
          <button type="button" class="toc-main-btn"
            data-pdf-file="${escHtml(tbFile)}"
            data-pdf-page="${pdfP}"
            data-pdf-printed-page="${prP ?? ''}"
            data-pdf-label="${escHtml(`浙大五版 ${pageTxt} · ${String(it.title || '').trim()}`)}">
            <span class="toc-title-txt">${escHtml(it.title || '')}</span>
            <span class="toc-page tabular">${escHtml(pageTxt)}</span>
          </button>
          ${stBadges.length ? `<span class="toc-stage-actions">${stBadges.join('')}</span>` : ''}
        </div>`;
      }).join('')
    : '<div style="padding:14px;" class="muted">无匹配目录条目</div>';
}

function renderLibrary() {
  const pane = document.getElementById('pane-library');
  if (!pane) return;

  const sub = app.ui.libSubTab;
  const slidesData = app.data.slides || { files: [], pages: [] };
  const tocEntries = app.data.toc?.entries || app.data.toc?.toc || [];
  const tocCount = tocEntries.length;
  const pageOffset = Number(app.data.toc?.page_offset || COURSE_CONFIG.textbook.pageOffset || 15);
  const bodyFirstPdf = COURSE_CONFIG.textbook.bodyFirstPdfPage || (pageOffset + 1);

  let contentHtml = '';
  if (sub === 'slides') {
    const decksHtml = (slidesData.files || []).map((f) => {
      const fOffset = Number(f.page_offset || 0);
      const openPg = fOffset > 0 ? fOffset + 1 : 1;
      const openPrinted = fOffset > 0 ? 1 : '';
      const btnLbl = fOffset > 0 ? '打开正文 P.1' : '打开文档 P.1';
      return `
      <div class="card" style="margin-bottom:0;padding:12px;">
        <div class="tag-row" style="margin-bottom:6px;">
          <span class="tag tag-dark tabular">STAGE ${escHtml(f.stage || '--')}</span>
          <span class="tag tabular">${f.pages || 0} 页${fOffset > 0 ? ` · 正文偏移+${fOffset}` : ''}</span>
        </div>
        <div style="font-weight:700;font-size:0.9em;margin-bottom:8px;">${escHtml(f.name.replace('.pdf', ''))}</div>
        <button type="button" class="btn btn-sm pdf-chip"
          data-pdf-file="${escHtml(f.file)}"
          data-pdf-page="${openPg}"
          data-pdf-printed-page="${openPrinted}"
          data-pdf-label="${escHtml(`${f.name.replace('.pdf', '')} · P.1`)}">
          ${escHtml(btnLbl)}
        </button>
      </div>
    `;
    }).join('');

    contentHtml = `
      <div class="card">
        <label class="f-label" for="libSlideSearch">全库聚合检索 · 提纲/习题全解 (${slidesData.total_pages || 202}页) + 教材目录 + 讲义/精摘/手册/闪卡 + 历年真题</label>
        <input id="libSlideSearch" type="search" class="f-input" placeholder="${escHtml(COURSE_CONFIG.searchPlaceholders.slides)}" value="${escHtml(app.ui.slideSearch)}">
        <div id="libSlideResultsHost"></div>
      </div>
      <div class="doc-grid">${decksHtml}</div>
    `;
  } else if (sub === 'toc') {
    const tbFile = app.data.toc?.pdf_file || COURSE_CONFIG.textbook.file;
    const stFilter = app.ui.tocStageFilter || 'all';
    const stageFilters = [
      { key: 'all', label: '全部章节' },
      { key: 'core', label: '仅考纲核心' },
      ...Object.entries(STAGE_SHORT_NAMES).map(([k, v]) => ({ key: k, label: `S${k} ${v}` })),
    ];
    contentHtml = `
      <div class="card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
          <div>
            <strong>《概率论与数理统计》（浙大第五版 · 前8章及附表）· ${tocCount} 条精确目录</strong>
            <div class="muted" style="font-size:0.82em;">已与原书印刷页 1:1 校准（正文偏移 +${pageOffset} / 附表 +158）；点章节直达原书对应页，阅读器支持直接输入书页码跳转</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-primary pdf-chip" data-pdf-file="${escHtml(tbFile)}" data-pdf-page="${bodyFirstPdf}" data-pdf-printed-page="1" data-pdf-label="浙大五版教材 · P.1 正文首页">打开正文 P.1</button>
            <button type="button" class="btn btn-sm pdf-chip" data-pdf-file="${escHtml(tbFile)}" data-pdf-page="${COURSE_CONFIG.textbook.tocPdfPage || 11}" data-pdf-label="浙大五版教材 · 原书目录">原书目录</button>
          </div>
        </div>
        <input id="libTocSearch" type="search" class="f-input" placeholder="${escHtml(COURSE_CONFIG.searchPlaceholders.toc)}" value="${escHtml(app.ui.tocSearch)}">
        <div class="chip-rail" style="margin-top:8px;" id="libTocStageRail" aria-label="按课程阶段筛选教材目录">
          ${stageFilters.map((f) => `<button type="button" class="chip-btn ${stFilter === f.key ? 'active' : ''}" data-toc-stage-filter="${escHtml(f.key)}">${escHtml(f.label)}</button>`).join('')}
        </div>
      </div>
      <div class="card" style="padding:0;max-height:620px;overflow-y:auto;" id="libTocListHost"></div>
    `;
  } else {
    const examList = (app.data.exams || []).filter((e) => e.era !== 'supplement' && e.pdf_file);
    contentHtml = `
      <div class="card">
        <h3 class="card-title" style="margin-bottom:10px;">${examList.length} 套历年真题原卷 PDF（2010–2023，已去重纠偏）</h3>
        <div class="doc-grid">
          ${examList.slice().reverse().map((ex) => `
            <button type="button" class="btn pdf-chip" style="justify-content:flex-start;"
              data-pdf-file="${escHtml(ex.pdf_file)}"
              data-pdf-page="1"
              data-pdf-label="原卷 ${escHtml(ex.exam_id)}">
              ${escHtml(ex.exam_id)}${ex.has_official_answer ? ' · 含官方答案' : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  const realExamCount = (app.data.exams || []).filter((e) => e.era !== 'supplement' && e.pdf_file).length;
  const hasSlides = (slidesData.files || []).length > 0;
  pane.innerHTML = `
    <div class="chip-rail" style="margin-bottom:12px;">
      ${hasSlides ? `<button type="button" class="chip-btn ${sub === 'slides' ? 'active' : ''}" data-lib-sub="slides">${escHtml(COURSE_CONFIG.libraryLabels.slidesTab)} (${slidesData.total_pages || 0}页)</button>` : ''}
      <button type="button" class="chip-btn ${sub === 'toc' ? 'active' : ''}" data-lib-sub="toc">${escHtml(COURSE_CONFIG.libraryLabels.tocTab)} (${tocCount}条)</button>
      <button type="button" class="chip-btn ${sub === 'exams' ? 'active' : ''}" data-lib-sub="exams">${escHtml(COURSE_CONFIG.libraryLabels.examsTab)} (${realExamCount}份)</button>
    </div>
    ${contentHtml}
  `;

  pane.querySelectorAll('[data-lib-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.libSub !== app.ui.libSubTab) {
        pushViewHistory(captureCurrentViewSnapshot());
        app.ui.libSubTab = btn.dataset.libSub;
        renderLibrary();
      }
    });
  });

  if (sub === 'slides') {
    renderSlideSearchResultsOnly();
    const slideInput = document.getElementById('libSlideSearch');
    if (slideInput) {
      let t = null;
      slideInput.addEventListener('input', (e) => {
        clearTimeout(t);
        const val = e.target.value;
        t = setTimeout(() => {
          app.ui.slideSearch = val;
          renderSlideSearchResultsOnly();
        }, 180);
      });
    }
    const resHost = document.getElementById('libSlideResultsHost');
    if (resHost) {
      resHost.addEventListener('click', (e) => {
        const qAll = e.target.closest('[data-search-jump-quiz]');
        if (qAll) {
          pushViewHistory(captureCurrentViewSnapshot());
          app.ui.quizFilter = {
            topic: 'all', era: 'all', qtype: 'all', status: 'all', exam: 'all',
            search: qAll.dataset.searchJumpQuiz || '', qids: null, stageLabel: '',
          };
          app.ui.quizFocusIdx = 0;
          switchTab('quiz', { recordHistory: false });
          return;
        }
        const qOne = e.target.closest('[data-search-open-quiz-id]');
        if (qOne) {
          pushViewHistory(captureCurrentViewSnapshot());
          app.ui.quizFilter = {
            topic: 'all', era: 'all', qtype: 'all', status: 'all', exam: 'all',
            search: qOne.dataset.searchOpenQuizId || '', qids: null, stageLabel: '',
          };
          app.ui.quizFocusIdx = 0;
          switchTab('quiz', { recordHistory: false });
          return;
        }
        const lesEl = e.target.closest('[data-search-jump-lesson]');
        if (lesEl) {
          const sIdx = Number(lesEl.dataset.searchStageIdx);
          const lid = lesEl.dataset.searchJumpLesson;
          if (Number.isFinite(sIdx) && sIdx >= 0) {
            pushViewHistory(captureCurrentViewSnapshot());
            app.ui.activeStageIdx = sIdx;
            switchTab('curriculum', { recordHistory: false });
            requestAnimationFrame(() => {
              const card = document.getElementById(`lesson-${lid}`);
              if (card) {
                card.scrollIntoView({ behavior: 'smooth', block: 'start' });
                card.classList.add('lesson-flash');
                setTimeout(() => card.classList.remove('lesson-flash'), 1200);
              }
            });
          }
          return;
        }
        const stEl = e.target.closest('[data-search-jump-stage]');
        if (stEl) {
          const code = stEl.dataset.searchJumpStage;
          const sIdx = (app.data.curriculum?.stages || []).findIndex((s) => s.code === code);
          if (sIdx >= 0) {
            pushViewHistory(captureCurrentViewSnapshot());
            app.ui.activeStageIdx = sIdx;
            switchTab('curriculum', { recordHistory: false });
          }
          return;
        }
        const manEl = e.target.closest('[data-search-jump-manual]');
        if (manEl) {
          pushViewHistory(captureCurrentViewSnapshot());
          app.ui.fcSubTab = 'manuals';
          app.ui.manualIdx = Number(manEl.dataset.searchJumpManual) || 0;
          switchTab('flashcards', { recordHistory: false });
          return;
        }
        const fcEl = e.target.closest('[data-search-jump-fc]');
        if (fcEl) {
          pushViewHistory(captureCurrentViewSnapshot());
          app.ui.fcSubTab = 'cards';
          app.ui.fcDeck = 'all';
          app.ui.fcFilter = 'all';
          app.ui.fcIdx = Number(fcEl.dataset.searchJumpFc) || 0;
          app.ui.fcFlipped = false;
          switchTab('flashcards', { recordHistory: false });
          return;
        }
        const tplEl = e.target.closest('[data-search-jump-tpl]');
        if (tplEl) {
          pushViewHistory(captureCurrentViewSnapshot());
          app.ui.fcSubTab = 'templates';
          app.ui.tplCategory = tplEl.dataset.searchJumpTpl || 'all';
          switchTab('flashcards', { recordHistory: false });
        }
      });
    }
  } else if (sub === 'toc') {
    renderTocListOnly();
    const tocInput = document.getElementById('libTocSearch');
    if (tocInput) {
      tocInput.addEventListener('input', (e) => {
        app.ui.tocSearch = e.target.value;
        renderTocListOnly();
      });
    }
    const stageRail = document.getElementById('libTocStageRail');
    if (stageRail) {
      stageRail.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-toc-stage-filter]');
        if (!btn) return;
        app.ui.tocStageFilter = btn.dataset.tocStageFilter || 'all';
        stageRail.querySelectorAll('[data-toc-stage-filter]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderTocListOnly();
      });
    }
    const tocHost = document.getElementById('libTocListHost');
    if (tocHost) {
      tocHost.addEventListener('click', (e) => {
        const jmp = e.target.closest('[data-jump-stage]');
        if (!jmp) return;
        const stCode = jmp.dataset.jumpStage;
        const lid = jmp.dataset.jumpLesson;
        const stages = app.data.curriculum?.stages || [];
        const sIdx = stages.findIndex((s) => s.code === stCode);
        if (sIdx >= 0) {
          pushViewHistory(captureCurrentViewSnapshot());
          app.ui.activeStageIdx = sIdx;
          switchTab('curriculum', { recordHistory: false });
          if (lid) {
            requestAnimationFrame(() => {
              const card = document.getElementById(`lesson-${lid}`);
              if (card) {
                card.scrollIntoView({ behavior: 'smooth', block: 'start' });
                card.classList.add('lesson-flash');
                setTimeout(() => card.classList.remove('lesson-flash'), 1200);
              }
            });
          }
        }
      });
    }
  }
}

/* ---------------- 05 Flashcards (Deck Chips + Swipe) & Manuals Rail & Templates ---------------- */
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => showToast('源码已复制到剪贴板')).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast('源码已复制到剪贴板');
  } catch {
    showToast('复制失败，请手动全选复制');
  }
  document.body.removeChild(ta);
}

function getFilteredFlashcards() {
  const fcs = app.data.flashcards || [];
  return fcs.filter((c) => {
    if (app.ui.fcDeck !== 'all' && c.deck !== app.ui.fcDeck) return false;
    const st = app.state.flashcards[c.id]?.status || 'new';
    if (app.ui.fcFilter === 'new') return st === 'new';
    if (app.ui.fcFilter === 'review') return st === 'hard' || st === 'fuzzy';
    if (app.ui.fcFilter === 'good') return st === 'good';
    return true;
  });
}

function renderFlashcards() {
  const pane = document.getElementById('pane-flashcards');
  if (!pane) return;

  const sub = app.ui.fcSubTab;
  const fcs = app.data.flashcards || [];
  const manuals = app.data.manuals || [];
  const tpls = app.data.templates || [];

  const conceptCount = fcs.filter((c) => c.deck === 'concepts').length;
  const tplCardCount = fcs.filter((c) => c.deck === 'formulas').length;
  const uniTplCount = tpls.filter((t) => t.category === 'universal').length;
  const examTplCount = tpls.filter((t) => t.category === 'exam_solution').length;

  let bodyHtml = '';
  if (sub === 'cards') {
    if (!fcs.length) {
      bodyHtml = '<div class="card">闪卡数据 <code>data/flashcards.json</code> 暂未加载或为空。</div>';
    } else {
      const filtered = getFilteredFlashcards();
      app.ui.fcIdx = Math.min(Math.max(0, filtered.length - 1), Math.max(0, app.ui.fcIdx));
      const card = filtered[app.ui.fcIdx];
      const rec = card ? app.state.flashcards[card.id] : null;
      const stLabel = rec?.status === 'good' ? '已掌握' : (rec?.status === 'fuzzy' ? '模糊' : (rec?.status === 'hard' ? '不会' : '未学'));

      bodyHtml = `
        <div class="chip-rail" style="margin-bottom:8px;" aria-label="卡组筛选">
          <button type="button" class="chip-btn ${app.ui.fcDeck === 'all' ? 'active' : ''}" data-fc-deck="all">全部 (${fcs.length})</button>
          <button type="button" class="chip-btn ${app.ui.fcDeck === 'concepts' ? 'active' : ''}" data-fc-deck="concepts">概念与定理辨析 (${conceptCount})</button>
          <button type="button" class="chip-btn ${app.ui.fcDeck === 'formulas' ? 'active' : ''}" data-fc-deck="formulas">分布参数与必背公式 (${tplCardCount})</button>
        </div>

        <div class="chip-rail chip-rail-subtle" style="margin-bottom:12px;" aria-label="掌握状态筛选">
          <button type="button" class="btn btn-sm ${app.ui.fcFilter === 'all' ? 'btn-primary' : ''}" data-fc-flt="all">全部状态</button>
          <button type="button" class="btn btn-sm ${app.ui.fcFilter === 'new' ? 'btn-primary' : ''}" data-fc-flt="new">未学</button>
          <button type="button" class="btn btn-sm ${app.ui.fcFilter === 'review' ? 'btn-primary' : ''}" data-fc-flt="review">不会/模糊</button>
          <button type="button" class="btn btn-sm ${app.ui.fcFilter === 'good' ? 'btn-primary' : ''}" data-fc-flt="good">已掌握</button>
        </div>

        ${card ? `
          <div class="fc-stage">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span class="tag tag-dark tabular">${app.ui.fcIdx + 1} / ${filtered.length}</span>
              <div class="tag-row">
                ${(card.deck_label || card.deck) ? `<span class="tag">${escHtml(card.deck_label || card.deck)}</span>` : ''}
                <span class="tag tag-accent">${stLabel}</span>
              </div>
            </div>

            <div class="fc-card ${app.ui.fcFlipped ? 'flipped' : ''}" id="fcFlipArea" tabindex="0">
              <div class="fc-face-tag">${app.ui.fcFlipped ? '答案与解析' : '问题面 · 点击翻面'}</div>
              <div class="fc-body">
                ${app.ui.fcFlipped
                  ? (card.back_html || card.back || '')
                  : (card.front_html || card.front || '')}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="muted" style="font-size:0.8em;">点击翻面 · 左/右划切卡</span>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">
                  ${card.ref ? renderPdfChip(card.ref) : ''}
                  ${card.slide_ref ? renderPdfChip(card.slide_ref) : ''}
                </div>
              </div>
            </div>

            <div class="fc-rate-row">
              <button type="button" class="btn btn-bad" data-fc-rate="hard">不会 (重看)</button>
              <button type="button" class="btn btn-warn" data-fc-rate="fuzzy">模糊 (巩固)</button>
              <button type="button" class="btn btn-ok" data-fc-rate="good">掌握 (下张)</button>
            </div>

            <div class="pager">
              <button type="button" class="btn btn-sm" id="fcPrev" ${app.ui.fcIdx <= 0 ? 'disabled' : ''}>← 上一张</button>
              <button type="button" class="btn btn-sm" id="fcNext" ${app.ui.fcIdx >= filtered.length - 1 ? 'disabled' : ''}>下一张 →</button>
            </div>
          </div>
        ` : '<div class="card">当前筛选条件下暂无闪卡。</div>'}
      `;
    }
  } else if (sub === 'manuals') {
    if (!manuals.length) {
      bodyHtml = '<div class="card">救命手册数据 <code>data/manuals.json</code> 暂未加载或为空。</div>';
    } else {
      const idx = Math.min(manuals.length - 1, Math.max(0, app.ui.manualIdx));
      const m = manuals[idx];
      const mRefs = [...(m.textbook_refs || []), ...(m.slide_refs || [])].map((r) => renderPdfChip(r)).join('');
      bodyHtml = `
        <div class="chip-rail manual-rail" style="margin-bottom:12px;">
          ${manuals.map((item, i) => `<button type="button" class="chip-btn ${i === idx ? 'active' : ''}" data-manual-idx="${i}">${escHtml(item.title || `手册 ${i + 1}`)}</button>`).join('')}
        </div>
        <article class="card md-body">
          ${(m.subtitle || mRefs) ? `<div style="padding-bottom:10px;margin-bottom:12px;border-bottom:1px solid var(--border);">
            ${m.subtitle ? `<div class="muted" style="font-size:0.88em;margin-bottom:6px;">${escHtml(m.subtitle)}</div>` : ''}
            ${mRefs ? `<div style="display:flex;flex-wrap:wrap;gap:4px;">${mRefs}</div>` : ''}
          </div>` : ''}
          ${m.html || '<p>暂无内容</p>'}
        </article>
      `;
    }
  } else {
    if (!tpls.length) {
      bodyHtml = '<div class="card">解题套路数据 <code>data/templates.json</code> 暂未加载或为空。</div>';
    } else {
      const filteredTpls = tpls.filter((t) => app.ui.tplCategory === 'all' || t.category === app.ui.tplCategory);
      bodyHtml = `
        <div class="chip-rail" style="margin-bottom:12px;">
          <button type="button" class="chip-btn ${app.ui.tplCategory === 'all' ? 'active' : ''}" data-tpl-cat="all">全部 (${tpls.length})</button>
          <button type="button" class="chip-btn ${app.ui.tplCategory === 'universal' ? 'active' : ''}" data-tpl-cat="universal">万能解题套路 (${uniTplCount || 8})</button>
          <button type="button" class="chip-btn ${app.ui.tplCategory === 'exam_solution' ? 'active' : ''}" data-tpl-cat="exam_solution">压轴大题满分范例 (${examTplCount || 12})</button>
        </div>
        ${filteredTpls.map((t) => `
          <article class="card">
            <div class="card-hdr">
              <div>
                <span class="tag tag-accent">${escHtml(t.category_label || t.category || '')}</span>
                ${t.filename ? `<span class="tag tabular">${escHtml(t.filename)}</span>` : ''}
                <h3 class="card-title" style="margin-top:6px;">${escHtml(t.title || '')}</h3>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                ${t.ref ? renderPdfChip(t.ref) : ''}
                <button type="button" class="btn btn-sm btn-primary" data-copy-tpl="${escHtml(t.id)}">复制步骤/LaTeX</button>
              </div>
            </div>
            ${t.summary ? `<div class="muted" style="font-size:0.86em;margin-bottom:8px;">${escHtml(t.summary)}</div>` : ''}
            ${t.content_html || t.code_html || `<pre><code>${escHtml(t.code_raw || '')}</code></pre>`}
          </article>
        `).join('')}
      `;
    }
  }

  pane.innerHTML = `
    <div class="chip-rail" style="margin-bottom:10px;">
      <button type="button" class="chip-btn ${sub === 'cards' ? 'active' : ''}" data-fc-sub="cards">记忆闪卡 (${fcs.length || 0})</button>
      <button type="button" class="chip-btn ${sub === 'manuals' ? 'active' : ''}" data-fc-sub="manuals">救命手册 (${manuals.length || 0})</button>
      <button type="button" class="chip-btn ${sub === 'templates' ? 'active' : ''}" data-fc-sub="templates">解题套路与压轴题 (${tpls.length || 0})</button>
    </div>
    ${bodyHtml}
  `;

  renderMathIn(pane);
  // Auto-scroll active manual pill into view
  const activeManualBtn = pane.querySelector('.manual-rail .chip-btn.active');
  if (activeManualBtn && typeof activeManualBtn.scrollIntoView === 'function') {
    activeManualBtn.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'center' });
  }
}

function bindFlashcardDelegation() {
  const pane = document.getElementById('pane-flashcards');
  if (!pane) return;

  pane.addEventListener('click', (e) => {
    const subBtn = e.target.closest('[data-fc-sub]');
    if (subBtn) {
      if (subBtn.dataset.fcSub !== app.ui.fcSubTab) {
        pushViewHistory(captureCurrentViewSnapshot());
        app.ui.fcSubTab = subBtn.dataset.fcSub;
        renderFlashcards();
      }
      return;
    }

    const deckBtn = e.target.closest('[data-fc-deck]');
    if (deckBtn) {
      app.ui.fcDeck = deckBtn.dataset.fcDeck;
      app.ui.fcIdx = 0;
      app.ui.fcFlipped = false;
      renderFlashcards();
      return;
    }

    const fltBtn = e.target.closest('[data-fc-flt]');
    if (fltBtn) {
      app.ui.fcFilter = fltBtn.dataset.fcFlt;
      app.ui.fcIdx = 0;
      app.ui.fcFlipped = false;
      renderFlashcards();
      return;
    }

    const flipArea = e.target.closest('#fcFlipArea');
    if (flipArea && !e.target.closest('.pdf-chip')) {
      app.ui.fcFlipped = !app.ui.fcFlipped;
      renderFlashcards();
      return;
    }

    const rateBtn = e.target.closest('[data-fc-rate]');
    if (rateBtn) {
      const filtered = getFilteredFlashcards();
      const card = filtered[app.ui.fcIdx];
      if (!card) return;
      const prev = app.state.flashcards[card.id] || { count: 0 };
      app.state.flashcards[card.id] = {
        status: rateBtn.dataset.fcRate,
        count: (prev.count || 0) + 1,
        updatedAt: Date.now(),
      };
      app.ui.fcFlipped = false;
      if (app.ui.fcIdx < filtered.length - 1) app.ui.fcIdx += 1;
      markStateChanged(true);
      renderFlashcards();
      return;
    }

    if (e.target.closest('#fcPrev')) {
      if (app.ui.fcIdx > 0) {
        app.ui.fcIdx -= 1;
        app.ui.fcFlipped = false;
        renderFlashcards();
      }
      return;
    }
    if (e.target.closest('#fcNext')) {
      const len = getFilteredFlashcards().length;
      if (app.ui.fcIdx < len - 1) {
        app.ui.fcIdx += 1;
        app.ui.fcFlipped = false;
        renderFlashcards();
      }
      return;
    }

    const manBtn = e.target.closest('[data-manual-idx]');
    if (manBtn) {
      app.ui.manualIdx = Number(manBtn.dataset.manualIdx) || 0;
      renderFlashcards();
      return;
    }

    const tplCatBtn = e.target.closest('[data-tpl-cat]');
    if (tplCatBtn) {
      app.ui.tplCategory = tplCatBtn.dataset.tplCat;
      renderFlashcards();
      return;
    }

    const copyBtn = e.target.closest('[data-copy-tpl]');
    if (copyBtn) {
      const item = (app.data.templates || []).find((t) => t.id === copyBtn.dataset.copyTpl);
      if (item) copyText(item.code_raw || '');
    }
  });

  // Touch Swipe Left/Right on Flashcard to switch Prev/Next card
  let sx = 0;
  let sy = 0;
  let st = 0;
  let ignoreSwipe = false;

  pane.addEventListener('touchstart', (e) => {
    if (app.ui.fcSubTab !== 'cards' || e.touches.length !== 1) return;
    if (!e.target.closest('#fcFlipArea')) return;
    ignoreSwipe = Boolean(e.target.closest('pre, code'));
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    st = Date.now();
  }, { passive: true });

  pane.addEventListener('touchend', (e) => {
    if (app.ui.fcSubTab !== 'cards' || ignoreSwipe || !e.changedTouches.length) return;
    if (!e.target.closest('#fcFlipArea')) return;
    const dt = Date.now() - st;
    if (dt > 600) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      const len = getFilteredFlashcards().length;
      if (dx < 0 && app.ui.fcIdx < len - 1) {
        app.ui.fcIdx += 1;
        app.ui.fcFlipped = false;
        renderFlashcards();
      } else if (dx > 0 && app.ui.fcIdx > 0) {
        app.ui.fcIdx -= 1;
        app.ui.fcFlipped = false;
        renderFlashcards();
      }
    }
  }, { passive: true });
}

/* ---------------- 06 Sync & Settings ---------------- */
function chatHistoryHtml() {
  const records = Object.values(app.state.chatSessions).filter(Boolean).sort((a,b) => b.updatedAt - a.updatedAt);
  function entry(r) {
    const tags = (items, label) => Array.isArray(items) ? items.map(x =>
      `<span class="tag">${label} · ${escHtml(x)}</span>`).join(' ') : '';
    const links = (items, attr) => Array.isArray(items) ? items.map(id =>
      `<button type="button" class="btn btn-sm" data-chat-${attr}="${escHtml(id)}">${escHtml(id)} ↗</button>`).join(' ') : '';
    return `<article class="chat-entry">
      <strong>${escHtml(r.title)}</strong> <small class="muted">${escHtml(formatTs(r.updatedAt))}</small>
      <p>${escHtml(r.summary)}</p>
      ${tags(r.masteredPoints, '掌握')} ${tags(r.weakPoints, '待巩固')}
      ${r.nextRecommendation ? `<p>下次建议 · ${escHtml(r.nextRecommendation)}</p>` : ''}
      <div>${links(r.linkedLessons, 'lesson')} ${links(r.linkedQuestions, 'question')}</div>
    </article>`;
  }
  return `<div class="card chat-history">
    <h3 class="card-title">ChatGPT 自由学习记录</h3>
    ${records.slice(0,3).map(entry).join('') || '<p class="muted">同步后，这里会显示学习摘要和待巩固的知识点。</p>'}
    ${records.length > 3 ? `<details><summary>查看更早的 ${records.length-3} 条记录</summary>${records.slice(3).map(entry).join('')}</details>` : ''}
    <details><summary>离线 / 手动同步</summary>
      <p>请先完成云盘同步，并暂停 ChatGPT 云端写入。导入仅更新本机同步目录中的 chatgpt.json。</p>
      <button class="btn btn-sm" id="chatCopy">复制当前进度摘要给 ChatGPT</button>
      <textarea class="f-input" id="chatDelta" rows="5" aria-label="ChatGPT 同步 JSON" placeholder="在此粘贴 ChatGPT 返回的 JSON 增量"></textarea>
      <button class="btn btn-accent" id="chatImport">导入 ChatGPT 同步 JSON</button>
      <span role="status" id="chatMessage"></span>
    </details>
  </div>`;
}

function bindChatHistory(pane, stages) {
  const input = pane.querySelector('#chatDelta');
  const message = pane.querySelector('#chatMessage');
  pane.querySelector('#chatCopy').onclick = async () => {
    try {
      const text = JSON.stringify(await fetchJsonSafe('./api/chatgpt/summary'));
      try { await navigator.clipboard.writeText(text); message.textContent = '已复制进度摘要'; }
      catch { window.prompt('请手动复制进度摘要', text); }
    } catch { message.textContent = '请先启动本地同步服务'; }
  };
  pane.querySelector('#chatImport').onclick = async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const delta = JSON.parse(input.value);
      const res = await fetch('./api/chatgpt/merge_delta', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(delta)
      });
      const data = await res.json();
      if (!data.ok) throw Error(data.error);
      app.state = mergeStates(app.state, data.merged);
      app.devices = data.devices;
      saveLocalState();
      applyThemeAndFont();
      updateTopStats();
      updateSyncUI();
      renderSync();
      showToast('已导入本地同步目录');
    } catch (err) {
      message.textContent = err instanceof SyntaxError ? '请粘贴纯 JSON，并检查格式' : err.message;
    } finally { btn.disabled = false; }
  };
  pane.querySelectorAll('[data-chat-lesson]').forEach(btn => btn.onclick = () => {
    const id = btn.dataset.chatLesson;
    const idx = stages.findIndex(s => s.lessons.some(l => l.id === id));
    if (idx < 0) return;
    pushViewHistory(captureCurrentViewSnapshot());
    app.ui.activeStageIdx = idx;
    switchTab('curriculum', {recordHistory:false});
    requestAnimationFrame(() => document.getElementById('lesson-' + id)?.scrollIntoView());
  });
  pane.querySelectorAll('[data-chat-question]').forEach(btn => btn.onclick = () => {
    pushViewHistory(captureCurrentViewSnapshot());
    app.ui.quizFilter = {topic:'all', era:'all', qtype:'all', exam:'all', status:'all',
      search:'', qids:[btn.dataset.chatQuestion], stageLabel:'ChatGPT 关联真题'};
    Object.assign(app.ui, {quizMode:'focus', quizPage:1, quizFocusIdx:0});
    switchTab('quiz', {recordHistory:false});
  });
}

function renderSync() {
  const pane = document.getElementById('pane-sync');
  if (!pane) return;

  const qs = app.data.questions || [];
  const totalQ = qs.length || 345;
  const doneQ = qs.filter((q) => app.state.questions[q.id]?.done).length;
  const wrongQ = qs.filter((q) => app.state.questions[q.id]?.wrong).length;
  const starQ = qs.filter((q) => app.state.questions[q.id]?.starred).length;
  const fcs = app.data.flashcards || [];
  const goodFc = fcs.filter((c) => app.state.flashcards[c.id]?.status === 'good').length;

  const stages = app.data.curriculum?.stages || [];
  let totalLes = 0;
  let masteredLes = 0;
  const stageDiagRows = stages.map((st, idx) => {
    const ls = st.lessons || [];
    totalLes += ls.length;
    const lesOk = ls.filter((l) => getLessonMastery(l).isMastered).length;
    masteredLes += lesOk;
    const qids = st.linked_question_ids || [];
    const qDone = qids.filter((id) => app.state.questions[id]?.done).length;
    const qRight = qids.filter((id) => app.state.questions[id]?.isRight === true).length;
    const qWrong = qids.filter((id) => app.state.questions[id]?.wrong).length;
    const sn = STAGE_SHORT_NAMES[st.code] || st.code;
    let actionBtn = '';
    if (qWrong > 0) {
      actionBtn = `<button type="button" class="btn btn-sm btn-bad" data-diag-wrong="${idx}">消灭错题 (${qWrong})</button>`;
    } else if (lesOk < ls.length) {
      actionBtn = `<button type="button" class="btn btn-sm" data-diag-study="${idx}">继续学讲义</button>`;
    } else if (qDone < qids.length) {
      actionBtn = `<button type="button" class="btn btn-sm btn-primary" data-diag-todo="${idx}">刷未做 (${qids.length - qDone})</button>`;
    } else {
      actionBtn = `<span class="tag tag-ok">已达标</span>`;
    }
    return `<tr>
      <td><strong>S${escHtml(st.code)} ${escHtml(sn)}</strong> <span class="muted tabular" style="font-size:0.84em;">${escHtml(st.chapter_short || '')}</span></td>
      <td class="tabular">${lesOk}/${ls.length} 节</td>
      <td class="tabular">${qRight}/${qids.length} 题${qWrong > 0 ? ` <span style="color:var(--bad);font-weight:700;">(错${qWrong})</span>` : ''}</td>
      <td style="text-align:right;">${actionBtn}</td>
    </tr>`;
  }).join('');

  const devRows = app.devices.length
    ? app.devices.map((d) => `
      <tr>
        <td class="tabular"><strong>${escHtml(d.id)}</strong>${d.id === 'chatgpt' ? ' <span class="tag">ChatGPT 端</span>' : ''}${d.id === app.deviceId ? ' <span class="tag tag-accent">本机</span>' : ''}</td>
        <td class="tabular">${escHtml(formatTs(d.updatedAt))}</td>
      </tr>`).join('')
    : '<tr><td colspan="2" class="muted">暂无服务端设备记录（本地修改会自动同步到 sync/devices/&lt;deviceId&gt;.json）</td></tr>';

  const askPrefs = getAskAiPrefs(app.deviceId);
  const askActive = isAskAiActiveOnDevice(askPrefs, app.deviceId);
  const askJumpHint = isAndroidDevice()
    ? '复制后在独立标签页打开 Gemini（如系统开启「打开支持的链接」将自动切入 Gemini App，不再误跳 Play 商店）；分屏使用建议选「仅复制」。'
    : '复制后复用单个 Gemini 网页标签页，避免重复弹出空白页。';
  const askModeHint = askPrefs.action === 'copy'
    ? '点击后立即复制带上下文的提问，不跳转不白屏，适合平板分屏直接粘贴到右侧 Gemini。'
    : askJumpHint;

  pane.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">真题进度</div>
        <div class="kpi-val">${doneQ}/${totalQ}</div>
        <div class="kpi-sub">错题 ${wrongQ} · 收藏 ${starQ}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">课程掌握</div>
        <div class="kpi-val">${masteredLes}/${totalLes || 16}</div>
        <div class="kpi-sub">随堂检验自动记录</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">闪卡掌握</div>
        <div class="kpi-val">${goodFc}/${fcs.length || 111}</div>
        <div class="kpi-sub">核心概念与公式卡</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">同步状态</div>
        <div class="kpi-val" style="font-size:1.15em;padding-top:6px;">${app.syncStatus === 'online' ? 'ONLINE' : 'LOCAL'}</div>
        <div class="kpi-sub tabular">${formatTs(app.state.updatedAt)}</div>
      </div>
    </div>

    <div class="card card-strict">
      <div class="card-hdr">
        <h3 class="card-title">各关掌握度与薄弱项概览</h3>
        <span class="muted" style="font-size:0.82em;">根据课程自测与真题记录自动汇总</span>
      </div>
      <div class="table-wrap">
        <table class="stage-diag-table">
          <thead><tr><th>模块</th><th>讲义掌握</th><th>关联真题</th><th style="text-align:right;">建议动作</th></tr></thead>
          <tbody>${stageDiagRows}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-hdr">
        <h3 class="card-title">设备标识与服务端双向同步</h3>
        <button type="button" class="btn btn-sm btn-accent" id="btnSyncNow">立即双向同步</button>
      </div>
      <p class="muted" style="font-size:0.86em;margin:0 0 10px;">
        状态：<strong>${app.serverMode ? '已连接本地同步服务 (/api/progress)' : '离线浏览器本地存储'}</strong>
        ${app.syncError ? `（${escHtml(app.syncError)}）` : ''}
      </p>

      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px;">
        <span style="font-weight:700;font-size:0.88em;">当前设备 ID：</span>
        <button type="button" class="btn btn-sm ${app.deviceId === 'pc' ? 'btn-primary' : ''}" data-preset-dev="pc">pc</button>
        <button type="button" class="btn btn-sm ${app.deviceId === 'pad7' ? 'btn-primary' : ''}" data-preset-dev="pad7">pad7</button>
        <button type="button" class="btn btn-sm ${app.deviceId === 'phone17' ? 'btn-primary' : ''}" data-preset-dev="phone17">phone17</button>
        <input id="customDevInput" type="text" class="f-input" style="width:140px;" value="${escHtml(app.deviceId)}" placeholder="自定义 deviceId">
        <button type="button" class="btn btn-sm" id="btnSaveDev">应用</button>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>设备 ID</th><th>最近同步时间</th></tr></thead>
          <tbody>${devRows}</tbody>
        </table>
      </div>
    </div>

    ${chatHistoryHtml()}

    <div class="card">
      <div class="ask-ai-card-head">
        <div>
          <h3 class="card-title">划词问 Gemini</h3>
          <p class="ask-ai-card-sub">
            仅作用于当前设备（<span class="tabular">${escHtml(app.deviceId)}</span>），选中讲义或题目文字即弹出快捷浮条。
          </p>
        </div>
        <label class="switch-toggle" aria-label="本机开启划词问 Gemini">
          <input type="checkbox" id="chkAskAiEnabled" ${askActive ? 'checked' : ''}>
          <span class="switch-track"></span>
          <span class="switch-state">${askActive ? '已开启' : '已关闭'}</span>
        </label>
      </div>
      ${askActive ? `
      <div class="ask-ai-body">
        <div class="ask-ai-row">
          <span class="ask-ai-row-label">点击行为</span>
          <div class="seg-group" role="group" aria-label="划词点击行为">
            <button type="button" class="seg-btn ${askPrefs.action === 'copy' ? 'active' : ''}" data-askai-action="copy">仅复制（分屏推荐）</button>
            <button type="button" class="seg-btn ${askPrefs.action === 'jump' ? 'active' : ''}" data-askai-action="jump">复制并前往 Gemini</button>
          </div>
        </div>
        <p class="ask-ai-hint">${askModeHint}</p>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.84em;cursor:pointer;">
          <input type="checkbox" id="chkAskAiContext" ${askPrefs.withContext ? 'checked' : ''}>
          <span>自动附带当前课程章节 / 题号上下文</span>
        </label>
        <details class="ask-ai-adv">
          <summary>更多选项（浮条位置：${askPrefs.position === 'bottom' ? '底部' : '顶部'}） ▾</summary>
          <div class="ask-ai-adv-inner">
            <div class="ask-ai-row">
              <span class="ask-ai-row-label">浮条位置</span>
              <div class="seg-group" role="group" aria-label="划词浮条位置">
                <button type="button" class="seg-btn ${askPrefs.position === 'top' ? 'active' : ''}" data-askai-pos="top">顶部（默认防遮挡）</button>
                <button type="button" class="seg-btn ${askPrefs.position === 'bottom' ? 'active' : ''}" data-askai-pos="bottom">底部（抬高）</button>
              </div>
            </div>
          </div>
        </details>
      </div>` : ''}
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:10px;">离线 JSON 备份与恢复</h3>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn btn-sm" id="btnExportJson">导出进度 JSON</button>
        <label class="btn btn-sm" style="cursor:pointer;">
          导入进度 JSON
          <input id="importJsonFile" type="file" accept=".json,application/json" style="display:none;">
        </label>
        <button type="button" class="btn btn-sm btn-danger" id="btnResetState">清空本机进度</button>
      </div>
    </div>
  `;

  renderMathIn(pane.querySelector('.chat-history'));
  bindChatHistory(pane, stages);
  pane.querySelectorAll('[data-diag-study]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushViewHistory(captureCurrentViewSnapshot());
      app.ui.activeStageIdx = Number(btn.dataset.diagStudy) || 0;
      switchTab('curriculum', { recordHistory: false });
    });
  });

  pane.querySelectorAll('[data-diag-wrong], [data-diag-todo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const isWrong = btn.hasAttribute('data-diag-wrong');
      const idx = Number(isWrong ? btn.dataset.diagWrong : btn.dataset.diagTodo) || 0;
      const st = stages[idx];
      if (!st?.linked_question_ids?.length) return;
      pushViewHistory(captureCurrentViewSnapshot());
      app.ui.quizFilter = {
        topic: 'all',
        era: 'all',
        qtype: 'all',
        exam: 'all',
        status: isWrong ? 'wrong' : 'todo',
        search: '',
        qids: st.linked_question_ids.slice(),
        stageLabel: `Stage ${st.code} ${isWrong ? '错题' : '未做题'}`,
      };
      app.ui.quizMode = 'focus';
      app.ui.quizPage = 1;
      app.ui.quizFocusIdx = 0;
      switchTab('quiz', { recordHistory: false });
    });
  });

  document.getElementById('btnSyncNow')?.addEventListener('click', () => pushProgressToServer(true));

  pane.querySelectorAll('[data-preset-dev]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.deviceId = btn.dataset.presetDev;
      localStorage.setItem(STORAGE_DEVICE_KEY, app.deviceId);
      refreshAskAi();
      updateSyncUI();
      pushProgressToServer(true);
      renderSync();
    });
  });

  document.getElementById('btnSaveDev')?.addEventListener('click', () => {
    const val = (document.getElementById('customDevInput')?.value || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!val) { showToast('设备名仅允许字母、数字、下划线或连字符'); return; }
    if (val.toLowerCase() === 'chatgpt') return showToast('ChatGPT 为保留设备名');
    app.deviceId = val;
    localStorage.setItem(STORAGE_DEVICE_KEY, val);
    refreshAskAi();
    updateSyncUI();
    pushProgressToServer(true);
    renderSync();
  });

  document.getElementById('chkAskAiEnabled')?.addEventListener('change', (e) => {
    const on = Boolean(e.target.checked);
    setAskAiPrefs({ enabled: on });
    renderSync();
    showToast(on ? '本机已开启划词问 Gemini' : '本机已关闭划词问 Gemini');
  });

  pane.querySelectorAll('[data-askai-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setAskAiPrefs({ action: btn.dataset.askaiAction });
      renderSync();
      showToast(btn.dataset.askaiAction === 'copy'
        ? '已切换为「仅复制」（分屏零跳转）'
        : '已切换为「复制并前往 Gemini」');
    });
  });

  pane.querySelectorAll('[data-askai-pos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setAskAiPrefs({ position: btn.dataset.askaiPos });
      renderSync();
      showToast(btn.dataset.askaiPos === 'top' ? '划词浮条已设在顶部' : '划词浮条已设在底部');
    });
  });

  document.getElementById('chkAskAiContext')?.addEventListener('change', (e) => {
    setAskAiPrefs({ withContext: Boolean(e.target.checked) });
    showToast(e.target.checked ? '已开启自动附带课程/题号上下文' : '已关闭上下文附带');
  });

  document.getElementById('btnExportJson')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ deviceId: app.deviceId, state: app.state }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${COURSE_CONFIG.exportFilenamePrefix}_${app.deviceId || 'backup'}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.getElementById('importJsonFile')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const incoming = parsed.state || parsed;
        app.state = mergeStates(app.state, incoming);
        markStateChanged(true);
        applyThemeAndFont();
        renderSync();
        showToast('进度 JSON 导入合并成功');
      } catch {
        showToast('JSON 格式无效，导入失败');
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('btnResetState')?.addEventListener('click', () => {
    if (!window.confirm('确定清空本机刷题、课程和闪卡进度吗？（建议先导出 JSON 备份）')) return;
    app.state = createEmptyState();
    markStateChanged(true);
    applyThemeAndFont();
    renderSync();
    showToast('已重置本机进度');
  });
}

/* ---------------- Shell Events & Boot ---------------- */
function bindShellEvents() {
  document.querySelectorAll('.nav-btn[data-tab], .bnav-btn[data-tab], .sidebar-status-row[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('btnOpenSidebar')?.addEventListener('click', () => {
    toggleSidebar();
  });
  document.getElementById('btnCollapseSidebar')?.addEventListener('click', () => {
    collapseSidebar();
  });

  window.addEventListener('resize', () => {
    syncSidebarUI();
  });

  document.getElementById('topbarBackBtn')?.addEventListener('click', () => {
    triggerInAppBack();
  });

  document.getElementById('btnAppearance')?.addEventListener('click', () => {
    setAppearanceOpen(!app.ui.appearanceOpen);
  });
  document.getElementById('btnCloseAppearance')?.addEventListener('click', () => {
    setAppearanceOpen(false);
  });
  document.getElementById('appearanceBackdrop')?.addEventListener('click', () => {
    setAppearanceOpen(false);
  });

  document.querySelectorAll('[data-theme-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.state.theme = btn.dataset.themeSet;
      app.state.prefsUpdatedAt = Date.now();
      applyThemeAndFont();
      markStateChanged(true);
    });
  });

  document.querySelectorAll('[data-font-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.state.font = btn.dataset.fontSet;
      app.state.prefsUpdatedAt = Date.now();
      applyThemeAndFont();
      markStateChanged(true);
    });
  });

  document.getElementById('btnToggleLastPdf')?.addEventListener('click', () => {
    toggleLastPdf();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (app.ui.appearanceOpen) setAppearanceOpen(false);
      else if (app.ui.quizAdvOpen) setQuizAdvOpen(false);
      return;
    }
    if (e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = (e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (window.innerWidth >= 900) {
        e.preventDefault();
        toggleSidebar();
      }
    }
  });
}

// DriveSync delivers files independently of browser activity. Never POST on a timer.
function watchChatUpdates() {
  if (location.protocol === 'file:') return;
  let pending = false;
  async function check() {
    if (document.hidden || pending || app.syncStatus === 'syncing') return;
    pending = true;
    try {
      const response = await fetch('./api/progress', {cache: 'no-store'});
      if (!response.ok) return;
      const data = await response.json();
      const chatTime = devices => devices?.find(d => d.id === 'chatgpt')?.updatedAt;
      const stamp = chatTime(data.devices);
      if (!data.ok || !data.merged || !stamp || stamp <= (chatTime(app.devices) || 0)
          || app.syncStatus === 'syncing') return;
      app.state = mergeStates(app.state, data.merged);
      app.devices = data.devices;
      saveLocalState();
      applyThemeAndFont();
      updateTopStats();
      updateSyncUI();
      // Preserve any draft in the manual import panel.
      if (app.tab === 'sync' && !document.querySelector('#chatDelta')?.value
          && !document.querySelector('#chatImport')?.disabled) renderSync();
      showToast('已同步 ChatGPT 学习进度，可在同步设置中查看');
    } catch (error) {
      console.debug('ChatGPT 同步检查稍后重试', error);
    } finally {
      pending = false;
    }
  }
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  setInterval(check, 20000);
}

async function boot() {
  loadLocalState();
  applyThemeAndFont();
  syncSidebarUI();
  initHistoryGuard();
  bindShellEvents();
  bindCurriculumDelegation();
  bindQuizDelegation();
  bindQuizKeyboardShortcuts();
  bindFlashcardDelegation();
  initAskAi({
    getContext: getCurrentAskAiContext,
    getDeviceId: () => app.deviceId,
    showToast,
  });

  initPdfDrawer({
    getTextbookToc: () => app.data.toc,
    getQuestionDigest: buildQuestionDigestPayload,
    mountVisualizer,
    onOpenChange: (isOpen, meta = {}) => {
      const btn = document.getElementById('btnToggleLastPdf');
      if (btn) btn.classList.toggle('btn-primary', isOpen);
      if (isOpen) {
        if (window.innerWidth >= 900 && window.innerWidth < 1400 && !app.ui.sidebarCollapsed) {
          app.ui.sidebarAutoCollapsedForPdf = true;
          setSidebarCollapsed(true, { persist: false });
        }
        pushNavState('pdf');
      } else {
        if (app.ui.sidebarAutoCollapsedForPdf) {
          app.ui.sidebarAutoCollapsedForPdf = false;
          setSidebarCollapsed(false, { persist: false });
        }
        if (!meta.fromPopstate && window.history.state?.layer === 'pdf') {
          nav.suppressNextPop = true;
          window.history.back();
        }
      }
    },
    onTocChange: (tocOpen) => {
      if (tocOpen) {
        pushNavState('pdf_toc');
      } else if (window.history.state?.layer === 'pdf_toc') {
        nav.suppressNextPop = true;
        window.history.back();
      }
    },
    onBackRequest: () => {
      triggerInAppBack();
    },
  });

  updateTopbarChrome();
  await Promise.all([loadAllDatasets(), probeAndSyncInitial()]);
  watchChatUpdates();
  renderCurrentTab();
  updateTopbarChrome();
}

boot();
