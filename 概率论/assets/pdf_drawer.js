import * as pdfjsLib from './pdfjs/pdf.min.mjs';
import { COURSE_CONFIG, getMappedPrintedPage, getMappedPdfPage } from './course_config.js';
import { renderInlineMd, renderMathIn } from './math_render.js';
import { buildSearchPlan, normalizeSearchCore, matchNormalizedText } from './search_utils.js';

const WORKER_SRC = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const CMAP_URL = new URL('./pdfjs/cmaps/', import.meta.url).href;
const STANDARD_FONT_URL = new URL('./pdfjs/standard_fonts/', import.meta.url).href;

pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_SRC;

const STORAGE_PDF_MODE_KEY = COURSE_CONFIG.storageKeys.pdfReadingMode;
const PING_TIMEOUT_MS = 3000;
const LOAD_WATCHDOG_MS = 15000;
const SCROLL_BUFFER_BEFORE = 2;
const SCROLL_BUFFER_AFTER = 2;
const SCROLL_EVICT_DISTANCE = 6;
const MAX_CONCURRENT_SCROLL_RENDERS = 2;

const state = {
  isOpen: false,
  isFullscreen: false,
  hudHidden: false,
  mode: localStorage.getItem(STORAGE_PDF_MODE_KEY) === 'single' ? 'single' : 'scroll', // default 'scroll'
  file: '',
  label: '',
  page: 1,
  printedPage: null,
  totalPages: 0,
  zoomMode: 'fit', // 'fit' | 'manual'
  scale: 1.0,
  lastFittedWidth: 0,
  basePageWidth: 595,
  basePageHeight: 842,
  pdfDoc: null,
  docCache: new Map(), // url -> PDFDocumentProxy
  renderTask: null,
  loadToken: 0,
  tocVisible: false,
  suppressScrollSyncUntil: 0,

  // Dual-tab state: 'digest' (核心摘录) | 'pdf' (原书PDF)
  drawerTab: 'pdf',
  digestPayload: null, // { qid, digest, applyTip, pdfRefs, defaultPdfRef, deepOpen, vizOpen }

  // Continuous scroll mode tracking
  scrollObserver: null,
  slotElements: new Map(),      // pageNum -> HTMLElement
  slotRenderedScale: new Map(), // pageNum -> number (scale key)
  slotRenderTasks: new Map(),   // pageNum -> RenderTask
  slotQueued: new Set(),        // pageNum waiting/rendering
  scrollQueue: [],
  activeScrollRenders: 0,
  scrollDebounceTimer: null,

  // Single mode offscreen pre-render cache
  prerenderCache: new Map(), // `${url}@${page}@${scaleKey}` -> HTMLCanvasElement
  prerenderTimer: null,
  prerenderTask: null,

  // Callbacks wired by app.js
  getTextbookToc: () => ({ pageOffset: 0, items: [] }),
  getQuestionDigest: null,
  mountVisualizer: null,
  onOpenChange: null,
  onTocChange: null,
  onFullscreenChange: null,
  onBackRequest: null,
};

let els = {};
let resizeTimer = null;

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toPdfUrl(filePath) {
  let clean = String(filePath || '').trim().replace(/\\/g, '/');
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean) || clean.startsWith('./') || clean.startsWith('/')) {
    // keep prefix
  } else {
    clean = './' + clean;
  }
  return clean
    .split('/')
    .map((seg, idx) => {
      if (idx === 0 && (seg === '.' || seg === '')) return seg;
      try {
        return encodeURIComponent(decodeURIComponent(seg));
      } catch {
        return encodeURIComponent(seg);
      }
    })
    .join('/');
}

function toDownloadUrl(filePath) {
  const base = toPdfUrl(filePath);
  if (!base) return '#';
  return base + (base.includes('?') ? '&' : '?') + 'download=1';
}

function getFileName(filePath) {
  const clean = String(filePath || '').replace(/\\/g, '/');
  const part = clean.split('/').pop() || 'document.pdf';
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function isTextbookFile(filePath) {
  const f = String(filePath || '');
  return f.includes(COURSE_CONFIG.textbook.shortName) || f.includes('textbook/');
}

function isGuideFile(filePath) {
  const f = String(filePath || '');
  const gShort = COURSE_CONFIG.guide?.shortName;
  return Boolean(gShort && f.includes(gShort)) || (COURSE_CONFIG.guide?.file && f === COURSE_CONFIG.guide.file);
}

function getActivePageZones(filePath) {
  if (isTextbookFile(filePath)) return COURSE_CONFIG.textbook.pageZones || [];
  if (isGuideFile(filePath)) return COURSE_CONFIG.guide?.pageZones || [];
  return null;
}

function getTocInfo() {
  const raw = typeof state.getTextbookToc === 'function' ? state.getTextbookToc() : null;
  if (!raw) return { pageOffset: COURSE_CONFIG.textbook.pageOffset || 15, items: [] };
  const items = Array.isArray(raw.entries)
    ? raw.entries
    : (Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.toc) ? raw.toc : []));
  const pageOffset = Number.isFinite(Number(raw.pageOffset))
    ? Number(raw.pageOffset)
    : (Number.isFinite(Number(raw.page_offset)) ? Number(raw.page_offset) : (COURSE_CONFIG.textbook.pageOffset || 15));
  return { pageOffset, items };
}

function computePrintedPage(pdfPage) {
  const p = Number(pdfPage);
  if (!Number.isFinite(p) || p < 1) return null;
  if (isTextbookFile(state.file)) {
    const { items } = getTocInfo();
    return getMappedPrintedPage(p, items, COURSE_CONFIG.textbook.pageZones);
  }
  if (isGuideFile(state.file)) {
    return getMappedPrintedPage(p, [], COURSE_CONFIG.guide?.pageZones || []);
  }
  return null;
}

function formatSlotPlaceholder(pdfPage) {
  const pr = computePrintedPage(pdfPage);
  if (pr) return `书 P.${pr} · PDF ${pdfPage}`;
  const zones = getActivePageZones(state.file);
  if (zones && zones.length) return `扉页 · PDF ${pdfPage}`;
  return `P.${pdfPage}`;
}

function getFitScale(baseWidth = state.basePageWidth) {
  const wrapW = els.canvasWrap ? els.canvasWrap.clientWidth : window.innerWidth;
  state.lastFittedWidth = wrapW;
  // Reserve padding + potential vertical scrollbar width so fit mode never triggers horizontal scroll
  const pad = window.innerWidth < 640 ? 28 : 40;
  const availWidth = Math.max(220, wrapW - pad);
  return Math.max(0.35, Math.min(2.8, availWidth / Math.max(100, baseWidth)));
}

const renderInlineMdLight = renderInlineMd;

function syncDrawerTabUI() {
  const hasDigest = Boolean(state.digestPayload && state.digestPayload.digest);
  const isDigest = state.drawerTab === 'digest' && hasDigest;

  if (els.viewTabs) {
    els.viewTabs.classList.toggle('hidden', !hasDigest);
    els.viewTabs.querySelectorAll('[data-drawer-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.drawerTab === (isDigest ? 'digest' : 'pdf'));
    });
  }
  if (els.digestView) els.digestView.classList.toggle('hidden', !isDigest);
  if (els.hdrActions) els.hdrActions.classList.toggle('hidden', isDigest);
  if (els.drawerBody) els.drawerBody.classList.toggle('hidden', isDigest);
  if (els.bottomBar) els.bottomBar.classList.toggle('hidden', isDigest);

  if (isDigest && state.digestPayload) {
    const d = state.digestPayload.digest;
    if (els.infoLabel) els.infoLabel.textContent = d.title || '考点速查';
    if (els.subLabel) els.subLabel.textContent = `Stage ${d.stage || '--'} · 考点速查 · 右上角可切原书PDF`;
  }
}

function renderDigestView() {
  if (!els.digestView) return;
  const payload = state.digestPayload;
  if (!payload || !payload.digest) {
    els.digestView.innerHTML = '';
    return;
  }
  const d = payload.digest;
  const rules = Array.isArray(d.rules) ? d.rules : [];
  const cmp = d.good_vs_bad || null;
  const vizId = payload.visualizerId || d.visualizer_id || null;
  const refs = Array.isArray(payload.pdfRefs) ? payload.pdfRefs : [];

  const refsHtml = refs.map((r, idx) => {
    const f = String(r.file || '');
    const isExam = r.kind === 'exam' || f.includes('/exams/');
    const prefix = isExam
      ? '原卷'
      : (f.includes('/guides/')
        ? (isGuideFile(f) ? '习题解' : '提纲')
        : (f.includes('/slides/') ? '课件' : '原书'));
    return `<button type="button" class="btn btn-sm" data-digest-open-pdf="${idx}">${prefix} · ${escHtml(r.label || getFileName(r.file))}</button>`;
  }).join('');

  els.digestView.innerHTML = `
    <div class="digest-card">
      <div class="digest-kicker tabular">Stage ${escHtml(d.stage || '--')} · 考点速查${payload.qid ? ` · ${escHtml(payload.qid)}` : ''}</div>
      <h3 class="digest-title">${escHtml(d.title)}</h3>

      ${payload.applyTip ? `<div class="digest-apply-box">
        <strong>本题切入点：</strong>${renderInlineMdLight(payload.applyTip)}
      </div>` : ''}

      <div class="digest-sec-lbl">核心定义</div>
      <div class="digest-oneliner">${renderInlineMdLight(d.one_liner || '')}</div>

      ${rules.length ? `<div class="digest-sec-lbl">关键规则</div>
      <ul class="digest-rules">
        ${rules.map((r) => `<li>${renderInlineMdLight(r)}</li>`).join('')}
      </ul>` : ''}

      ${d.core_formula ? `<div class="digest-sec-lbl">${escHtml(COURSE_CONFIG.digestLabels.formulaSection)}</div>
      <div class="prob-formula-box">${renderInlineMdLight(d.core_formula)}</div>` : (d.mini_code ? `<div class="digest-sec-lbl">${escHtml(COURSE_CONFIG.digestLabels.formulaSection)}</div>
      <pre class="digest-code"><code>${escHtml(d.mini_code)}</code></pre>` : '')}

      <button type="button" class="btn btn-sm ${payload.deepOpen ? 'btn-primary' : ''} digest-deep-toggle" data-digest-deep="1">
        ${payload.deepOpen ? escHtml(COURSE_CONFIG.digestLabels.deepToggleOpen) : escHtml(COURSE_CONFIG.digestLabels.deepToggleClosed)}
      </button>

      ${payload.deepOpen ? `<div class="digest-deep-panel">
        ${d.deep_principle ? `<div>
          <div class="digest-sec-lbl" style="margin-top:0;">${escHtml(COURSE_CONFIG.digestLabels.deepSection)}</div>
          <div class="digest-principle">${renderInlineMdLight(d.deep_principle)}</div>
        </div>` : ''}

        ${cmp ? `<div>
          <div class="digest-sec-lbl" style="margin-top:0;">${escHtml(COURSE_CONFIG.digestLabels.compareSection)}</div>
          <div class="digest-compare-grid">
            <div class="digest-cmp-box is-good">
              <div class="digest-cmp-tag">${escHtml(COURSE_CONFIG.digestLabels.goodTag)}</div>
              <div>${renderInlineMdLight(cmp.good || '')}</div>
            </div>
            <div class="digest-cmp-box is-bad">
              <div class="digest-cmp-tag">${escHtml(COURSE_CONFIG.digestLabels.badTag)}</div>
              <div>${renderInlineMdLight(cmp.bad || '')}</div>
            </div>
            ${cmp.why ? `<div class="digest-cmp-why"><strong>原因：</strong>${renderInlineMdLight(cmp.why)}</div>` : ''}
          </div>
        </div>` : ''}

        ${vizId && typeof state.mountVisualizer === 'function' ? `<div>
          <button type="button" class="btn btn-sm ${payload.vizOpen ? 'btn-primary' : ''}" data-digest-viz="1">
            ${payload.vizOpen ? '收起交互图解' : '打开交互图解'}
          </button>
          ${payload.vizOpen ? `<div class="digest-inline-viz" id="digestInlineVizMount"></div>` : ''}
        </div>` : ''}
      </div>` : ''}

      ${refsHtml ? `<div class="digest-foot-refs">
        <span class="muted" style="font-size:0.78em;font-weight:700;width:100%;">原书与课件定位：</span>
        ${refsHtml}
      </div>` : ''}
    </div>
  `;

  if (payload.deepOpen && payload.vizOpen && vizId && typeof state.mountVisualizer === 'function') {
    const mountEl = document.getElementById('digestInlineVizMount');
    if (mountEl) state.mountVisualizer(mountEl, vizId);
  }
  renderMathIn(els.digestView);
}

async function switchDrawerTab(nextTab, specificRef = null) {
  if (nextTab === 'digest') {
    if (!state.digestPayload?.digest) return;
    state.drawerTab = 'digest';
    syncDrawerTabUI();
    renderDigestView();
    return;
  }
  state.drawerTab = 'pdf';
  syncDrawerTabUI();
  const ref = specificRef || state.digestPayload?.defaultPdfRef || state.digestPayload?.pdfRefs?.[0] || null;
  if (ref && ref.file) {
    await openPdf({
      file: ref.file,
      page: Number(ref.page || ref.pdf_page || 1) || 1,
      printedPage: ref.printed_page ?? null,
      label: ref.label || getFileName(ref.file),
      keepDigest: true,
    });
  } else if (state.file) {
    updateHeaderInfo();
  }
}

function updateHeaderInfo() {
  const isTb = isTextbookFile(state.file);
  const isGuide = isGuideFile(state.file);
  const zones = getActivePageZones(state.file);
  const printed = computePrintedPage(state.page);

  let titleText = state.label || getFileName(state.file) || 'PDF 文档';
  if (isTb) {
    titleText = printed && printed > 0
      ? `${COURSE_CONFIG.textbook.shortName}教材 · P.${printed}`
      : `${COURSE_CONFIG.textbook.shortName}教材 · 封面/目录`;
  } else if (isGuide) {
    titleText = printed && printed > 0
      ? `${COURSE_CONFIG.guide.shortName} · P.${printed}`
      : `${COURSE_CONFIG.guide.shortName} · 封面/目录`;
  }
  if (els.infoLabel) els.infoLabel.textContent = titleText;

  const zoomPct = Math.round((state.scale || 1) * 100);
  const totalStr = state.totalPages ? `PDF P.${state.page} / ${state.totalPages}` : `PDF P.${state.page}`;
  const modeStr = state.zoomMode === 'fit' ? `适宽 ${zoomPct}%` : `${zoomPct}%`;
  if (els.subLabel) {
    if (zones && zones.length) {
      els.subLabel.textContent = printed
        ? `${totalStr} (书P.${printed}) · ${modeStr}`
        : `${totalStr} (扉页/目录) · ${modeStr}`;
    } else {
      els.subLabel.textContent = `${totalStr} · ${modeStr}`;
    }
  }

  if (els.pageInput) {
    if (zones && zones.length) {
      els.pageInput.value = printed ? String(printed) : `p${state.page}`;
    } else {
      els.pageInput.value = String(state.page);
    }
  }
  if (els.pageTotal) {
    if (isTb) {
      if (printed && printed >= 394) els.pageTotal.textContent = '附表 / 404';
      else if (printed) els.pageTotal.textContent = '书页 / 220';
      else els.pageTotal.textContent = state.totalPages ? `扉页 / ${state.totalPages}` : '/ --';
    } else if (isGuide) {
      els.pageTotal.textContent = printed ? '书页 / 186' : (state.totalPages ? `扉页 / ${state.totalPages}` : '/ --');
    } else {
      els.pageTotal.textContent = state.totalPages ? `/ ${state.totalPages}` : '/ --';
    }
  }

  if (els.pageSlider) {
    els.pageSlider.min = '1';
    els.pageSlider.max = String(Math.max(1, state.totalPages || 1));
    els.pageSlider.value = String(Math.max(1, Math.min(state.totalPages || 1, state.page)));
    els.pageSlider.disabled = !state.totalPages || state.totalPages <= 1;
  }

  if (els.btnPrev) els.btnPrev.disabled = state.page <= 1;
  if (els.btnNext) els.btnNext.disabled = state.totalPages > 0 && state.page >= state.totalPages;
  if (els.btnToc) {
    els.btnToc.hidden = !isTb;
    els.btnToc.classList.toggle('btn-primary', state.tocVisible);
  }
  if (!isTb && state.tocVisible) {
    setTocVisible(false, { silent: true });
  }

  if (els.btnMode) {
    els.btnMode.textContent = state.mode === 'scroll' ? '连续' : '单页';
    els.btnMode.classList.toggle('btn-primary', state.mode === 'single');
    els.btnMode.title = state.mode === 'scroll'
      ? '当前：连续滚动模式（点击切为单页专注模式）'
      : '当前：单页专注模式（点击切为连续滚动模式）';
  }

  if (els.btnFullscreen) {
    els.btnFullscreen.textContent = state.isFullscreen ? '分屏' : '全屏';
    els.btnFullscreen.classList.toggle('btn-primary', state.isFullscreen);
  }

  const dlUrl = toDownloadUrl(state.file);
  if (els.btnDownload) {
    els.btnDownload.href = dlUrl;
    els.btnDownload.setAttribute('download', getFileName(state.file));
  }
  if (els.protoFallbackLink) {
    els.protoFallbackLink.href = dlUrl;
    els.protoFallbackLink.setAttribute('download', getFileName(state.file));
  }
}

function setLoading(visible, text = '', pct = null) {
  if (!els.loading) return;
  els.loading.classList.toggle('hidden', !visible);
  if (text && els.loadingText) els.loadingText.textContent = text;
  if (els.loadingBar) {
    if (pct === null || pct === undefined || Number.isNaN(pct)) {
      els.loadingBar.classList.add('indeterminate');
      els.loadingBar.style.width = '45%';
    } else {
      els.loadingBar.classList.remove('indeterminate');
      els.loadingBar.style.width = `${Math.max(4, Math.min(100, Math.round(pct)))}%`;
    }
  }
}

function showError(title, detailHtml) {
  if (!els.error) return;
  const dlUrl = toDownloadUrl(state.file);
  const fname = getFileName(state.file);
  els.error.classList.remove('hidden');
  els.error.innerHTML = `
    <div style="font-weight:800;margin-bottom:6px;">${escHtml(title)}</div>
    <div style="margin-bottom:10px;line-height:1.55;">${detailHtml}</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      <button type="button" class="btn btn-sm btn-primary" data-pdf-retry="1">重新加载</button>
      <a class="btn btn-sm" href="${escHtml(dlUrl)}" download="${escHtml(fname)}" data-pdf-dl-err="1">下载原 PDF 用系统/WPS 打开</a>
    </div>
  `;
}

function hideError() {
  if (els.error) {
    els.error.classList.add('hidden');
    els.error.innerHTML = '';
  }
}

function pauseBackgroundWork() {
  clearTimeout(state.prerenderTimer);
  if (state.prerenderTask) {
    try { state.prerenderTask.cancel(); } catch {}
    state.prerenderTask = null;
  }
  state.scrollQueue.length = 0;
  for (const [, task] of state.slotRenderTasks) {
    try { task.cancel(); } catch {}
  }
  state.slotRenderTasks.clear();
  state.slotQueued.clear();
  state.activeScrollRenders = 0;
}

function clearPrerenderCache() {
  for (const [, canvas] of state.prerenderCache) {
    try { canvas.width = 0; canvas.height = 0; } catch {}
  }
  state.prerenderCache.clear();
}

function cleanupScrollMode() {
  pauseBackgroundWork();
  if (state.scrollObserver) {
    try { state.scrollObserver.disconnect(); } catch {}
    state.scrollObserver = null;
  }
  for (const [, slot] of state.slotElements) {
    const c = slot.querySelector('canvas');
    if (c) {
      c.width = 0;
      c.height = 0;
    }
  }
  state.slotElements.clear();
  state.slotRenderedScale.clear();
  if (els.scrollContainer) els.scrollContainer.innerHTML = '';
}

function setHudHidden(hidden) {
  state.hudHidden = Boolean(hidden);
  if (els.drawer) els.drawer.classList.toggle('hud-hidden', state.hudHidden);
}

function setTocVisible(visible, { silent = false } = {}) {
  const next = Boolean(visible);
  if (state.tocVisible === next) return;
  state.tocVisible = next;
  if (els.tocPanel) els.tocPanel.classList.toggle('hidden', !state.tocVisible);
  if (els.btnToc) els.btnToc.classList.toggle('btn-primary', state.tocVisible);
  if (state.tocVisible) renderTocList(els.tocSearch ? els.tocSearch.value : '');
  if (!silent && typeof state.onTocChange === 'function') {
    state.onTocChange(state.tocVisible);
  }
  if (state.isOpen && state.pdfDoc && state.zoomMode === 'fit') {
    requestAnimationFrame(() => {
      if (!state.isOpen || !state.pdfDoc || state.zoomMode !== 'fit') return;
      const curW = els.canvasWrap ? els.canvasWrap.clientWidth : 0;
      if (curW > 0 && Math.abs(curW - state.lastFittedWidth) > 8) {
        state.scale = getFitScale(state.basePageWidth);
        clearPrerenderCache();
        renderActiveView({ rebuildSlots: false, jumpToTarget: true });
      }
    });
  }
}

function renderTocList(filterText = '') {
  if (!els.tocList) return;
  const { items } = getTocInfo();
  const cntEl = document.getElementById('pdfTocCount');
  if (cntEl) cntEl.textContent = `${COURSE_CONFIG.textbook.tocTitle} (${items.length})`;
  const plan = buildSearchPlan(filterText);
  const filtered = plan
    ? items.filter((it) => {
        const pdfp = Number(it.pdf_page ?? it.page ?? 1);
        const pp = getMappedPrintedPage(pdfp, items, COURSE_CONFIG.textbook.pageZones);
        const rawHay = `${it.title || ''} P.${pp ?? ''} ${pp ?? ''} PDF${pdfp} ${pdfp} s${it.stage || ''}`;
        return matchNormalizedText(normalizeSearchCore(rawHay), plan, { allowRelated: true }) > 0;
      })
    : items;

  if (!filtered.length) {
    els.tocList.innerHTML = '<div style="padding:12px;" class="muted">无匹配目录条目</div>';
    return;
  }

  els.tocList.innerHTML = filtered
    .map((it) => {
      const lvl = Math.min(3, Math.max(1, Number(it.level) || 1));
      const pdfPage = Number(it.pdf_page ?? it.page ?? 1);
      const printed = getMappedPrintedPage(pdfPage, items, COURSE_CONFIG.textbook.pageZones);
      const pageLabel = printed ? `P.${printed}` : `PDF ${pdfPage}`;
      const stTag = it.core && it.stage
        ? `<span class="toc-stage-tag tabular">S${escHtml(it.stage)}</span>`
        : '';
      return `<button type="button" class="toc-row lvl-${lvl}" data-toc-page="${pdfPage}" data-toc-printed="${printed ?? ''}">
        <span class="toc-title-txt">${escHtml(it.title || '')}</span>
        <span class="toc-row-right">${stTag}<span class="toc-page tabular">${escHtml(pageLabel)}</span></span>
      </button>`;
    })
    .join('');
}

/* ---------------- Pre-open Server Health Ping ---------------- */
async function pingServerIfHttp() {
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
    return { ok: true };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PING_TIMEOUT_MS);
  try {
    const resp = await fetch('./api/ping', { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(timer);
    if (resp.ok || resp.status === 404) {
      return { ok: true };
    }
    return { ok: false, reason: `HTTP ${resp.status}` };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, reason: err && err.name === 'AbortError' ? '连接超时 (3s)' : (err?.message || '无法连接服务') };
  }
}

/* ---------------- Watchdog Document Loader ---------------- */
function loadPdfWithWatchdog(docOptions, timeoutMs, token, modeLabel) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let loadingTask = null;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { loadingTask?.destroy(); } catch {}
      reject(new Error('LOAD_TIMEOUT'));
    }, timeoutMs);

    try {
      loadingTask = pdfjsLib.getDocument(docOptions);
    } catch (err) {
      clearTimeout(timer);
      reject(err);
      return;
    }

    loadingTask.onProgress = (prog) => {
      if (settled || token !== state.loadToken) return;
      const loaded = Number(prog?.loaded) || 0;
      const total = Number(prog?.total) || 0;
      if (total > 0) {
        const pct = Math.min(99, (loaded / total) * 100);
        const kb = Math.round(loaded / 1024);
        const totalKb = Math.round(total / 1024);
        setLoading(true, `${modeLabel} ${Math.round(pct)}% (${kb} / ${totalKb} KB)`, pct);
      } else if (loaded > 0) {
        const kb = Math.round(loaded / 1024);
        setLoading(true, `${modeLabel} 已接收 ${kb} KB...`, null);
      }
    };

    loadingTask.promise
      .then((doc) => {
        if (settled) {
          try { doc.destroy(); } catch {}
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(doc);
      })
      .catch((err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
  });
}

/* ---------------- Continuous Scroll Mode Engine ---------------- */
function scaleKey() {
  return String(Math.round((state.scale || 1) * 100));
}

function buildScrollSlots() {
  if (!els.scrollContainer || !state.pdfDoc) return;
  cleanupScrollMode();

  const slotW = Math.floor(state.basePageWidth * state.scale);
  const slotH = Math.floor(state.basePageHeight * state.scale);
  const frag = document.createDocumentFragment();

  for (let p = 1; p <= state.totalPages; p += 1) {
    const slot = document.createElement('div');
    slot.className = 'pdf-page-slot';
    slot.dataset.page = String(p);
    slot.style.width = `${slotW}px`;
    slot.style.height = `${slotH}px`;
    slot.innerHTML = `<div class="pdf-slot-placeholder tabular">${escHtml(formatSlotPlaceholder(p))}</div>`;
    state.slotElements.set(p, slot);
    frag.appendChild(slot);
  }
  els.scrollContainer.appendChild(frag);

  if (typeof IntersectionObserver !== 'undefined' && els.canvasWrap) {
    state.scrollObserver = new IntersectionObserver(
      (entries) => {
        if (state.mode !== 'scroll' || !state.pdfDoc) return;
        let touched = false;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const p = Number(entry.target.dataset.page);
            if (p >= 1) {
              enqueueScrollPage(p, false);
              touched = true;
            }
          }
        }
        if (touched) pumpScrollQueue();
      },
      {
        root: els.canvasWrap,
        rootMargin: '600px 0px',
        threshold: 0.01,
      }
    );
    for (const [, slot] of state.slotElements) {
      state.scrollObserver.observe(slot);
    }
  }
}

function updateScrollSlotDimensions() {
  if (!state.slotElements.size) return;
  const slotW = Math.floor(state.basePageWidth * state.scale);
  const slotH = Math.floor(state.basePageHeight * state.scale);
  const targetPage = state.page;

  pauseBackgroundWork();
  state.slotRenderedScale.clear();

  for (const [p, slot] of state.slotElements) {
    slot.style.width = `${slotW}px`;
    slot.style.height = `${slotH}px`;
    const c = slot.querySelector('canvas');
    if (c) {
      c.width = 0;
      c.height = 0;
      c.remove();
    }
    if (!slot.querySelector('.pdf-slot-placeholder')) {
      slot.innerHTML = `<div class="pdf-slot-placeholder tabular">${escHtml(formatSlotPlaceholder(p))}</div>`;
    }
  }

  scrollToPageSlot(targetPage, true);
  scheduleVisibleRange(targetPage);
}

function enqueueScrollPage(pageNum, highPriority = false) {
  if (pageNum < 1 || pageNum > state.totalPages) return;
  const sk = scaleKey();
  if (state.slotRenderedScale.get(pageNum) === sk) return;
  if (state.slotQueued.has(pageNum)) {
    if (highPriority) {
      const idx = state.scrollQueue.indexOf(pageNum);
      if (idx > 0) {
        state.scrollQueue.splice(idx, 1);
        state.scrollQueue.unshift(pageNum);
      }
    }
    return;
  }
  state.slotQueued.add(pageNum);
  if (highPriority) state.scrollQueue.unshift(pageNum);
  else state.scrollQueue.push(pageNum);
}

function evictDistantScrollSlots(centerPage) {
  for (const [p, slot] of state.slotElements) {
    if (Math.abs(p - centerPage) > SCROLL_EVICT_DISTANCE) {
      const task = state.slotRenderTasks.get(p);
      if (task) {
        try { task.cancel(); } catch {}
        state.slotRenderTasks.delete(p);
      }
      state.slotQueued.delete(p);
      const qIdx = state.scrollQueue.indexOf(p);
      if (qIdx >= 0) state.scrollQueue.splice(qIdx, 1);

      if (state.slotRenderedScale.has(p)) {
        const c = slot.querySelector('canvas');
        if (c) {
          c.width = 0;
          c.height = 0;
          c.remove();
        }
        state.slotRenderedScale.delete(p);
        if (!slot.querySelector('.pdf-slot-placeholder')) {
          slot.innerHTML = `<div class="pdf-slot-placeholder tabular">${escHtml(formatSlotPlaceholder(p))}</div>`;
        }
      }
    }
  }
}

function scheduleVisibleRange(centerPage) {
  if (state.mode !== 'scroll' || !state.pdfDoc) return;
  evictDistantScrollSlots(centerPage);

  // Prioritize center page first, then +1, -1, +2, -2
  const order = [centerPage];
  for (let d = 1; d <= Math.max(SCROLL_BUFFER_BEFORE, SCROLL_BUFFER_AFTER); d += 1) {
    if (d <= SCROLL_BUFFER_AFTER && centerPage + d <= state.totalPages) order.push(centerPage + d);
    if (d <= SCROLL_BUFFER_BEFORE && centerPage - d >= 1) order.push(centerPage - d);
  }
  for (let i = order.length - 1; i >= 0; i -= 1) {
    enqueueScrollPage(order[i], true);
  }
  pumpScrollQueue();
}

function pumpScrollQueue() {
  if (state.mode !== 'scroll' || !state.pdfDoc) return;
  while (state.activeScrollRenders < MAX_CONCURRENT_SCROLL_RENDERS && state.scrollQueue.length > 0) {
    const p = state.scrollQueue.shift();
    if (Math.abs(p - state.page) > SCROLL_EVICT_DISTANCE) {
      state.slotQueued.delete(p);
      continue;
    }
    renderScrollSlot(p);
  }
}

async function renderScrollSlot(pageNum) {
  const doc = state.pdfDoc;
  const slot = state.slotElements.get(pageNum);
  const token = state.loadToken;
  const sk = scaleKey();
  if (!doc || !slot || state.mode !== 'scroll') {
    state.slotQueued.delete(pageNum);
    return;
  }

  state.activeScrollRenders += 1;
  try {
    const pageObj = await doc.getPage(pageNum);
    if (token !== state.loadToken || state.mode !== 'scroll' || scaleKey() !== sk) return;

    const baseVp = pageObj.getViewport({ scale: 1 });
    const renderScale = state.zoomMode === 'fit'
      ? Math.min(state.scale, getFitScale(baseVp.width))
      : state.scale;
    const viewport = pageObj.getViewport({ scale: renderScale });
    const dpr = Math.min(window.devicePixelRatio || 1, 2.0);

    // Sync exact aspect ratio if this page differs from page 1
    const wPx = Math.floor(viewport.width);
    const hPx = Math.floor(viewport.height);
    if (Math.abs(slot.offsetWidth - wPx) > 2 || Math.abs(slot.offsetHeight - hPx) > 2) {
      const oldH = slot.offsetHeight;
      slot.style.width = `${wPx}px`;
      slot.style.height = `${hPx}px`;
      if (els.canvasWrap && pageNum < state.page && oldH > 0) {
        els.canvasWrap.scrollTop += (hPx - oldH);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${wPx}px`;
    canvas.style.height = `${hPx}px`;

    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, viewport.width, viewport.height);

    const renderTask = pageObj.render({ canvasContext: ctx, viewport });
    state.slotRenderTasks.set(pageNum, renderTask);
    await renderTask.promise;

    if (token !== state.loadToken || state.mode !== 'scroll' || scaleKey() !== sk) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    slot.innerHTML = '';
    slot.appendChild(canvas);
    state.slotRenderedScale.set(pageNum, sk);

    if (pageNum === state.page) {
      setLoading(false);
    }
  } catch (err) {
    if (err && (err.name === 'RenderingCancelledException' || String(err.message || '').includes('Rendering cancelled'))) {
      return;
    }
    if (token === state.loadToken && pageNum === state.page) {
      setLoading(false);
    }
  } finally {
    state.slotRenderTasks.delete(pageNum);
    state.slotQueued.delete(pageNum);
    state.activeScrollRenders = Math.max(0, state.activeScrollRenders - 1);
    pumpScrollQueue();
  }
}

function scrollToPageSlot(pageNum, instant = true) {
  const slot = state.slotElements.get(pageNum);
  if (!slot || !els.canvasWrap) return;
  state.suppressScrollSyncUntil = Date.now() + 420;
  const top = Math.max(0, slot.offsetTop - 10);
  if (instant) {
    els.canvasWrap.scrollTop = top;
  } else {
    els.canvasWrap.scrollTo({ top, behavior: 'smooth' });
  }
}

function detectCurrentScrollPage() {
  if (state.mode !== 'scroll' || !els.canvasWrap || !state.slotElements.size) return;
  if (Date.now() < state.suppressScrollSyncUntil) return;

  const viewTop = els.canvasWrap.scrollTop;
  const viewMid = viewTop + els.canvasWrap.clientHeight * 0.38;

  // Binary search across ordered 1..totalPages slots
  let lo = 1;
  let hi = state.totalPages;
  let best = state.page;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const slot = state.slotElements.get(mid);
    if (!slot) break;
    const top = slot.offsetTop;
    const bottom = top + slot.offsetHeight;
    if (viewMid < top) {
      hi = mid - 1;
    } else if (viewMid > bottom) {
      lo = mid + 1;
    } else {
      best = mid;
      break;
    }
    best = mid;
  }

  best = Math.max(1, Math.min(state.totalPages, best));
  if (best !== state.page) {
    state.page = best;
    state.printedPage = computePrintedPage(best);
    updateHeaderInfo();
    scheduleVisibleRange(best);
  }
}

/* ---------------- Single Page Focus Mode Engine ---------------- */
async function renderSinglePage() {
  if (!state.pdfDoc || !els.canvas || !els.canvasWrap) return;

  if (state.renderTask) {
    try { state.renderTask.cancel(); } catch {}
    state.renderTask = null;
  }
  clearTimeout(state.prerenderTimer);
  if (state.prerenderTask) {
    try { state.prerenderTask.cancel(); } catch {}
    state.prerenderTask = null;
  }

  const token = state.loadToken;
  const pageNum = state.page;
  hideError();

  try {
    const pageObj = await state.pdfDoc.getPage(pageNum);
    if (token !== state.loadToken || state.mode !== 'single') return;

    const baseViewport = pageObj.getViewport({ scale: 1 });
    state.basePageWidth = baseViewport.width;
    state.basePageHeight = baseViewport.height;
    if (state.zoomMode === 'fit') {
      state.scale = getFitScale(baseViewport.width);
    }

    updateHeaderInfo();

    const cacheKey = `${toPdfUrl(state.file)}@${pageNum}@${scaleKey()}`;
    const cachedCanvas = state.prerenderCache.get(cacheKey);
    const canvas = els.canvas;
    const viewport = pageObj.getViewport({ scale: state.scale });

    if (cachedCanvas && cachedCanvas.width > 0 && cachedCanvas.height > 0) {
      canvas.width = cachedCanvas.width;
      canvas.height = cachedCanvas.height;
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cachedCanvas, 0, 0);
      setLoading(false);
      els.canvasWrap.scrollTop = 0;
      schedulePrerenderNeighbors(pageNum, token);
      return;
    }

    setLoading(true, `正在渲染第 ${pageNum} / ${state.totalPages} 页...`, null);

    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, viewport.width, viewport.height);

    const renderTask = pageObj.render({ canvasContext: ctx, viewport });
    state.renderTask = renderTask;
    await renderTask.promise;

    if (token === state.loadToken && state.mode === 'single') {
      state.renderTask = null;
      setLoading(false);
      els.canvasWrap.scrollTop = 0;
      schedulePrerenderNeighbors(pageNum, token);
    }
  } catch (err) {
    if (err && (err.name === 'RenderingCancelledException' || String(err.message || '').includes('Rendering cancelled'))) {
      return;
    }
    if (token === state.loadToken) {
      setLoading(false);
      showError('页面渲染失败', escHtml(err && err.message ? err.message : String(err)));
    }
  }
}

function schedulePrerenderNeighbors(currentPage, token) {
  clearTimeout(state.prerenderTimer);
  const targets = [];
  if (currentPage + 1 <= state.totalPages) targets.push(currentPage + 1);
  if (currentPage - 1 >= 1) targets.push(currentPage - 1);
  if (!targets.length) return;

  state.prerenderTimer = setTimeout(async () => {
    for (const p of targets) {
      if (token !== state.loadToken || !state.isOpen || state.mode !== 'single' || !state.pdfDoc) return;
      const sk = scaleKey();
      const cacheKey = `${toPdfUrl(state.file)}@${p}@${sk}`;
      if (state.prerenderCache.has(cacheKey)) continue;

      try {
        const pageObj = await state.pdfDoc.getPage(p);
        if (token !== state.loadToken || state.mode !== 'single' || scaleKey() !== sk) return;

        const viewport = pageObj.getViewport({ scale: state.scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
        const off = document.createElement('canvas');
        off.width = Math.floor(viewport.width * dpr);
        off.height = Math.floor(viewport.height * dpr);
        const ctx = off.getContext('2d', { alpha: false });
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        const task = pageObj.render({ canvasContext: ctx, viewport });
        state.prerenderTask = task;
        await task.promise;
        state.prerenderTask = null;

        if (token !== state.loadToken || state.mode !== 'single' || scaleKey() !== sk) {
          off.width = 0;
          off.height = 0;
          return;
        }

        // Keep cache bounded to 4 pages
        if (state.prerenderCache.size >= 4) {
          const oldestKey = state.prerenderCache.keys().next().value;
          const oldC = state.prerenderCache.get(oldestKey);
          state.prerenderCache.delete(oldestKey);
          if (oldC) { oldC.width = 0; oldC.height = 0; }
        }
        state.prerenderCache.set(cacheKey, off);
      } catch {
        state.prerenderTask = null;
      }
    }
  }, 160);
}

/* ---------------- Mode Switching & Unified Render ---------------- */
function syncModeContainers() {
  const isScroll = state.mode === 'scroll';
  if (els.scrollContainer) els.scrollContainer.classList.toggle('hidden', !isScroll);
  if (els.singleContainer) els.singleContainer.classList.toggle('hidden', isScroll);
  updateHeaderInfo();
}

async function renderActiveView({ rebuildSlots = false, jumpToTarget = false } = {}) {
  if (!state.pdfDoc) return;
  syncModeContainers();

  if (state.mode === 'scroll') {
    if (state.zoomMode === 'fit') {
      state.scale = getFitScale(state.basePageWidth);
    }
    updateHeaderInfo();
    if (rebuildSlots || state.slotElements.size !== state.totalPages) {
      buildScrollSlots();
      scrollToPageSlot(state.page, true);
      scheduleVisibleRange(state.page);
    } else {
      const expectedW = Math.floor(state.basePageWidth * state.scale);
      const sampleSlot = state.slotElements.get(1);
      const curW = sampleSlot ? (parseInt(sampleSlot.style.width, 10) || sampleSlot.offsetWidth || 0) : 0;
      if (!jumpToTarget || Math.abs(curW - expectedW) > 2) {
        updateScrollSlotDimensions();
      } else {
        scrollToPageSlot(state.page, true);
        scheduleVisibleRange(state.page);
      }
    }
  } else {
    cleanupScrollMode();
    await renderSinglePage();
  }
}

export function setReadingMode(newMode) {
  const mode = newMode === 'single' ? 'single' : 'scroll';
  if (state.mode === mode) return;
  state.mode = mode;
  try { localStorage.setItem(STORAGE_PDF_MODE_KEY, mode); } catch {}
  clearPrerenderCache();
  renderActiveView({ rebuildSlots: mode === 'scroll', jumpToTarget: true });
}

/* ---------------- Document Loading ---------------- */
async function loadDocument(filePath, targetPage) {
  const url = toPdfUrl(filePath);
  if (!url) return;

  const token = ++state.loadToken;
  pauseBackgroundWork();
  cleanupScrollMode();
  clearPrerenderCache();
  hideError();

  if (window.location.protocol === 'file:' && els.fileProtoNotice) {
    els.fileProtoNotice.classList.remove('hidden');
  } else if (els.fileProtoNotice) {
    els.fileProtoNotice.classList.add('hidden');
  }

  let doc = state.docCache.get(url);

  if (!doc) {
    // 1. Pre-open fast ping under HTTP/HTTPS
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      setLoading(true, '正在检测本地服务状态...', 10);
      const ping = await pingServerIfHttp();
      if (token !== state.loadToken) return;
      if (!ping.ok) {
        setLoading(false);
        showError(
          '本地 Termux 服务被系统暂停或未运行',
          `请切回 Termux 唤醒服务后点击「重新加载」（探测结果：${escHtml(ping.reason)}），或直接下载原 PDF 使用系统/WPS 打开。`
        );
        return;
      }
    }

    // Keep cache bounded to 3 documents
    if (state.docCache.size >= 3) {
      const oldestKey = state.docCache.keys().next().value;
      const oldestDoc = state.docCache.get(oldestKey);
      state.docCache.delete(oldestKey);
      if (oldestDoc && typeof oldestDoc.destroy === 'function') {
        try { oldestDoc.destroy(); } catch {}
      }
    }

    const primaryOpts = {
      url,
      cMapUrl: CMAP_URL,
      cMapPacked: true,
      standardFontDataUrl: STANDARD_FONT_URL,
      disableStream: true,
      disableAutoFetch: true,
      rangeChunkSize: 524288,
    };

    try {
      setLoading(true, '正在按需分片载入 PDF (512KB/片)...', 18);
      doc = await loadPdfWithWatchdog(primaryOpts, LOAD_WATCHDOG_MS, token, '分片加载中');
    } catch (firstErr) {
      if (token !== state.loadToken) return;

      if (window.location.protocol === 'file:') {
        setLoading(false);
        showError(
          'file:// 本地协议无法加载 PDF.js',
          '现代浏览器禁止 file:// 下运行 ES 模块与分片读取。请双击 <code>start_pc.bat</code> 或在 Termux 运行 <code>bash start_termux.sh</code> 启动本地服务。'
        );
        return;
      }

      // Automatic fallback: direct load without Range
      setLoading(true, 'Range 分片超时，正在切换直载模式重试...', 25);
      const fallbackOpts = {
        url,
        cMapUrl: CMAP_URL,
        cMapPacked: true,
        standardFontDataUrl: STANDARD_FONT_URL,
        disableRange: true,
        disableStream: true,
      };
      try {
        doc = await loadPdfWithWatchdog(fallbackOpts, LOAD_WATCHDOG_MS + 10000, token, '直载重试中');
      } catch (secondErr) {
        if (token !== state.loadToken) return;
        setLoading(false);
        const msg = secondErr && secondErr.message === 'LOAD_TIMEOUT'
          ? '加载超过 15 秒未响应（可能是手机后台冻结了 Termux 或网络卡顿）。'
          : escHtml(secondErr?.message || firstErr?.message || String(secondErr));
        showError('无法在内置阅读器中加载此 PDF', msg);
        return;
      }
    }

    if (token !== state.loadToken) {
      try { doc.destroy(); } catch {}
      return;
    }
    state.docCache.set(url, doc);
  }

  state.pdfDoc = doc;
  state.totalPages = doc.numPages || 1;
  state.page = Math.max(1, Math.min(state.totalPages, Number(targetPage) || 1));

  // Probe page 1 dimensions for accurate scroll slot aspect ratio
  try {
    const p1 = await doc.getPage(Math.min(state.page, state.totalPages));
    if (token !== state.loadToken) return;
    const vp = p1.getViewport({ scale: 1 });
    state.basePageWidth = vp.width || 595;
    state.basePageHeight = vp.height || 842;
  } catch {
    state.basePageWidth = 595;
    state.basePageHeight = 842;
  }

  if (state.zoomMode === 'fit') {
    state.scale = getFitScale(state.basePageWidth);
  }

  if (isTextbookFile(filePath)) {
    renderTocList(els.tocSearch ? els.tocSearch.value : '');
  }

  updateHeaderInfo();
  setLoading(true, `正在渲染第 ${state.page} / ${state.totalPages} 页...`, 85);
  await renderActiveView({ rebuildSlots: true, jumpToTarget: true });
}

/* ---------------- Public API ---------------- */
export function openDigest({ qid = '', digest = null, applyTip = '', visualizerId = null, pdfRefs = [], defaultPdfRef = null } = {}) {
  if (!digest) return;
  const wasOpen = state.isOpen;
  state.digestPayload = {
    qid,
    digest,
    applyTip,
    visualizerId,
    pdfRefs: Array.isArray(pdfRefs) ? pdfRefs : [],
    defaultPdfRef: defaultPdfRef || (Array.isArray(pdfRefs) && pdfRefs[0]) || null,
    deepOpen: false,
    vizOpen: false,
  };
  state.drawerTab = 'digest';
  state.isOpen = true;
  setHudHidden(false);
  if (els.drawer) {
    els.drawer.classList.add('open');
    els.drawer.setAttribute('aria-hidden', 'false');
  }
  document.body.classList.add('pdf-open');
  if (!wasOpen && typeof state.onOpenChange === 'function') {
    state.onOpenChange(true, { mode: 'digest', qid });
  }
  syncDrawerTabUI();
  renderDigestView();
  if (els.digestView) els.digestView.scrollTop = 0;
}

export async function openPdf({ file, page = 1, printedPage = null, label = '', keepDigest = false } = {}) {
  if (!file) return;
  const wasOpen = state.isOpen;
  const sameFile = state.file === file && state.pdfDoc;
  state.file = file;
  state.label = label || getFileName(file) || 'PDF';
  state.printedPage = printedPage !== null && printedPage !== undefined && printedPage !== ''
    ? Number(printedPage)
    : null;

  if (!keepDigest) {
    state.digestPayload = null;
  }
  state.drawerTab = 'pdf';

  state.isOpen = true;
  setHudHidden(false);
  if (els.drawer) {
    els.drawer.classList.add('open');
    els.drawer.setAttribute('aria-hidden', 'false');
  }
  document.body.classList.add('pdf-open');
  if (!wasOpen && typeof state.onOpenChange === 'function') {
    state.onOpenChange(true, { file: state.file, page });
  }

  syncDrawerTabUI();

  if (sameFile) {
    state.page = Math.max(1, Math.min(state.totalPages || 1, Number(page) || 1));
    updateHeaderInfo();
    await renderActiveView({ rebuildSlots: false, jumpToTarget: true });
  } else {
    state.page = Math.max(1, Number(page) || 1);
    state.totalPages = 0;
    updateHeaderInfo();
    await loadDocument(file, state.page);
  }
}

export function closePdf({ fromPopstate = false } = {}) {
  if (!state.isOpen) return;
  pauseBackgroundWork();
  if (state.tocVisible) setTocVisible(false, { silent: true });
  if (state.isFullscreen) {
    state.isFullscreen = false;
    els.drawer?.classList.remove('fullscreen');
    document.body.classList.remove('pdf-fullscreen');
  }
  state.isOpen = false;
  setHudHidden(false);
  if (els.drawer) {
    els.drawer.classList.remove('open');
    els.drawer.setAttribute('aria-hidden', 'true');
  }
  document.body.classList.remove('pdf-open');
  if (typeof state.onOpenChange === 'function') {
    state.onOpenChange(false, { file: state.file, page: state.page, fromPopstate });
  }
}

export function isPdfOpen() {
  return state.isOpen;
}

export function isTocOpen() {
  return state.isOpen && state.tocVisible;
}

export function closeToc({ fromPopstate = false } = {}) {
  setTocVisible(false, { silent: fromPopstate });
}

export function isFullscreen() {
  return state.isOpen && state.isFullscreen;
}

export function setFullscreen(enabled, { fromPopstate = false } = {}) {
  const next = Boolean(enabled);
  if (state.isFullscreen === next) return;
  state.isFullscreen = next;
  if (els.drawer) els.drawer.classList.toggle('fullscreen', next);
  document.body.classList.toggle('pdf-fullscreen', next);
  updateHeaderInfo();
  if (!fromPopstate && typeof state.onFullscreenChange === 'function') {
    state.onFullscreenChange(next);
  }
  if (state.isOpen && state.pdfDoc && state.zoomMode === 'fit') {
    setTimeout(() => {
      if (state.isOpen && state.pdfDoc && state.zoomMode === 'fit') {
        state.scale = getFitScale(state.basePageWidth);
        clearPrerenderCache();
        renderActiveView({ rebuildSlots: false, jumpToTarget: false });
      }
    }, 240);
  }
}

export function toggleLastPdf() {
  if (state.isOpen) {
    closePdf();
  } else if (state.file) {
    openPdf({ file: state.file, page: state.page, printedPage: state.printedPage, label: state.label });
  } else {
    openPdf({
      file: COURSE_CONFIG.textbook.file,
      page: COURSE_CONFIG.textbook.bodyFirstPdfPage || 16,
      printedPage: 1,
      label: `${COURSE_CONFIG.textbook.shortName}教材 · P.1 正文首页`,
    });
  }
}

export function jumpPdfPage(targetPage, printedPage = null) {
  if (!state.pdfDoc) return;
  const clamped = Math.max(1, Math.min(state.totalPages, Number(targetPage) || 1));
  state.page = clamped;
  state.printedPage = printedPage !== null ? printedPage : computePrintedPage(clamped);
  updateHeaderInfo();
  renderActiveView({ rebuildSlots: false, jumpToTarget: true });
}

/* ---------------- Initialization & Gestures ---------------- */
export function initPdfDrawer(options = {}) {
  state.getTextbookToc = options.getTextbookToc || state.getTextbookToc;
  state.getQuestionDigest = options.getQuestionDigest || null;
  state.mountVisualizer = options.mountVisualizer || null;
  state.onOpenChange = options.onOpenChange || null;
  state.onTocChange = options.onTocChange || null;
  state.onFullscreenChange = options.onFullscreenChange || null;
  state.onBackRequest = options.onBackRequest || null;

  els = {
    drawer: document.getElementById('pdfDrawer'),
    viewTabs: document.getElementById('pdfViewTabs'),
    hdrActions: document.getElementById('pdfHdrActions'),
    digestView: document.getElementById('pdfDigestView'),
    drawerBody: document.getElementById('pdfDrawerBody'),
    btnBack: document.getElementById('pdfBtnBack'),
    infoLabel: document.getElementById('pdfInfoLabel'),
    subLabel: document.getElementById('pdfSubLabel'),
    btnToc: document.getElementById('pdfBtnToc'),
    btnTocClose: document.getElementById('pdfBtnTocClose'),
    btnMode: document.getElementById('pdfBtnMode'),
    btnFullscreen: document.getElementById('pdfBtnFullscreen'),
    btnDownload: document.getElementById('pdfBtnDownload'),
    btnClose: document.getElementById('pdfBtnClose'),
    pageInput: document.getElementById('pdfPageInput'),
    pageTotal: document.getElementById('pdfPageTotal'),
    btnPrev: document.getElementById('pdfBtnPrev'),
    btnNext: document.getElementById('pdfBtnNext'),
    pageSlider: document.getElementById('pdfPageSlider'),
    scrubBubble: document.getElementById('pdfScrubBubble'),
    btnZoomOut: document.getElementById('pdfBtnZoomOut'),
    btnFit: document.getElementById('pdfBtnFit'),
    btnZoomIn: document.getElementById('pdfBtnZoomIn'),
    fileProtoNotice: document.getElementById('pdfFileProtoNotice'),
    protoFallbackLink: document.getElementById('pdfProtoFallbackLink'),
    tocPanel: document.getElementById('pdfTocPanel'),
    tocSearch: document.getElementById('pdfTocSearch'),
    tocList: document.getElementById('pdfTocList'),
    canvasWrap: document.getElementById('pdfCanvasWrap'),
    loading: document.getElementById('pdfLoading'),
    loadingBar: document.getElementById('pdfLoadingBar'),
    loadingText: document.getElementById('pdfLoadingText'),
    error: document.getElementById('pdfError'),
    scrollContainer: document.getElementById('pdfScrollContainer'),
    singleContainer: document.getElementById('pdfSingleContainer'),
    singleStage: document.getElementById('pdfSingleStage'),
    canvas: document.getElementById('pdfCanvas'),
    tapPrev: document.getElementById('pdfTapPrev'),
    tapCenter: document.getElementById('pdfTapCenter'),
    tapNext: document.getElementById('pdfTapNext'),
    bottomBar: document.getElementById('pdfBottomBar'),
  };

  syncModeContainers();

  if (els.btnBack) {
    els.btnBack.addEventListener('click', () => {
      if (typeof state.onBackRequest === 'function') {
        state.onBackRequest();
      } else if (state.tocVisible) {
        setTocVisible(false);
      } else if (state.isFullscreen) {
        setFullscreen(false);
      } else {
        closePdf();
      }
    });
  }

  if (els.btnClose) els.btnClose.addEventListener('click', () => closePdf());

  if (els.btnMode) {
    els.btnMode.addEventListener('click', () => {
      setReadingMode(state.mode === 'scroll' ? 'single' : 'scroll');
    });
  }

  if (els.btnFullscreen) {
    els.btnFullscreen.addEventListener('click', () => {
      setFullscreen(!state.isFullscreen);
    });
  }

  if (els.btnDownload) {
    els.btnDownload.addEventListener('click', () => {
      // Release active background requests so browser downloads cleanly
      pauseBackgroundWork();
    });
  }

  if (els.error) {
    els.error.addEventListener('click', (e) => {
      if (e.target.closest('[data-pdf-retry]')) {
        if (state.file) loadDocument(state.file, state.page);
      } else if (e.target.closest('[data-pdf-dl-err]')) {
        pauseBackgroundWork();
      }
    });
  }

  if (els.btnPrev) {
    els.btnPrev.addEventListener('click', () => {
      if (state.page > 1) jumpPdfPage(state.page - 1);
    });
  }

  if (els.btnNext) {
    els.btnNext.addEventListener('click', () => {
      if (state.totalPages && state.page < state.totalPages) jumpPdfPage(state.page + 1);
    });
  }

  const doGo = () => {
    if (!els.pageInput) return;
    const raw = String(els.pageInput.value || '').trim();
    if (!raw) return;
    // Explicit raw PDF page prefix: e.g. "p11" or "pdf11"
    const pdfPrefix = raw.match(/^(?:pdf|p)\s*\.?\s*(\d+)$/i);
    if (pdfPrefix) {
      const p = parseInt(pdfPrefix[1], 10);
      if (Number.isFinite(p)) jumpPdfPage(p);
      return;
    }
    const num = parseInt(raw, 10);
    if (!Number.isFinite(num)) return;
    const zones = getActivePageZones(state.file);
    if (zones && zones.length) {
      const mappedPdf = getMappedPdfPage(num, zones);
      if (mappedPdf !== null) {
        jumpPdfPage(mappedPdf, num);
        return;
      }
    }
    jumpPdfPage(num);
  };

  if (els.pageInput) {
    els.pageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        doGo();
        els.pageInput.blur();
      }
    });
    els.pageInput.addEventListener('change', doGo);
  }

  // Scrubber slider with live page bubble
  if (els.pageSlider) {
    const showBubble = (val) => {
      if (!els.scrubBubble) return;
      const p = Number(val) || 1;
      const pr = computePrintedPage(p);
      const zones = getActivePageZones(state.file);
      if (zones && zones.length) {
        els.scrubBubble.textContent = pr
          ? `书 P.${pr} (PDF ${p} / ${state.totalPages})`
          : `扉页 PDF ${p} / ${state.totalPages}`;
      } else {
        els.scrubBubble.textContent = `PDF P.${p} / ${state.totalPages}`;
      }
      els.scrubBubble.classList.remove('hidden');
    };
    els.pageSlider.addEventListener('input', (e) => {
      const p = Number(e.target.value) || 1;
      showBubble(p);
      if (els.pageInput) {
        const zones = getActivePageZones(state.file);
        const pr = computePrintedPage(p);
        els.pageInput.value = zones && zones.length ? (pr ? String(pr) : `p${p}`) : String(p);
      }
    });
    els.pageSlider.addEventListener('change', (e) => {
      if (els.scrubBubble) els.scrubBubble.classList.add('hidden');
      const p = parseInt(e.target.value, 10);
      if (Number.isFinite(p)) jumpPdfPage(p);
    });
    els.pageSlider.addEventListener('pointerup', () => {
      setTimeout(() => els.scrubBubble?.classList.add('hidden'), 120);
    });
  }

  // Zoom buttons
  if (els.btnFit) {
    els.btnFit.addEventListener('click', () => {
      state.zoomMode = 'fit';
      state.scale = getFitScale(state.basePageWidth);
      clearPrerenderCache();
      renderActiveView({ rebuildSlots: false, jumpToTarget: false });
    });
  }

  if (els.btnZoomIn) {
    els.btnZoomIn.addEventListener('click', () => {
      state.zoomMode = 'manual';
      state.scale = Math.min(3.0, Number((state.scale * 1.2).toFixed(2)));
      clearPrerenderCache();
      renderActiveView({ rebuildSlots: false, jumpToTarget: false });
    });
  }

  if (els.btnZoomOut) {
    els.btnZoomOut.addEventListener('click', () => {
      state.zoomMode = 'manual';
      state.scale = Math.max(0.4, Number((state.scale / 1.2).toFixed(2)));
      clearPrerenderCache();
      renderActiveView({ rebuildSlots: false, jumpToTarget: false });
    });
  }

  // TOC toggle & search
  if (els.btnToc) {
    els.btnToc.addEventListener('click', () => {
      setTocVisible(!state.tocVisible);
    });
  }
  if (els.btnTocClose) {
    els.btnTocClose.addEventListener('click', () => setTocVisible(false));
  }
  if (els.tocSearch) {
    els.tocSearch.addEventListener('input', (e) => {
      renderTocList(e.target.value);
    });
  }
  if (els.tocList) {
    els.tocList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-toc-page]');
      if (!btn) return;
      const p = parseInt(btn.dataset.tocPage, 10);
      const pr = btn.dataset.tocPrinted ? parseInt(btn.dataset.tocPrinted, 10) : null;
      if (Number.isFinite(p)) {
        jumpPdfPage(p, Number.isFinite(pr) ? pr : null);
        if (window.innerWidth < 760) setTocVisible(false);
      }
    });
  }

  // Continuous Scroll listener (throttled/debounced)
  if (els.canvasWrap) {
    els.canvasWrap.addEventListener('scroll', () => {
      if (state.mode !== 'scroll' || !state.isOpen) return;
      clearTimeout(state.scrollDebounceTimer);
      state.scrollDebounceTimer = setTimeout(() => {
        detectCurrentScrollPage();
      }, 90);
    }, { passive: true });
  }

  // Scroll mode center tap to toggle HUD
  if (els.scrollContainer) {
    let lastScrollTap = 0;
    els.scrollContainer.addEventListener('click', (e) => {
      if (!e.target.closest('.pdf-page-slot')) return;
      const now = Date.now();
      if (now - lastScrollTap < 300) {
        // Double tap toggles 1.8x zoom vs fit
        lastScrollTap = 0;
        if (state.zoomMode === 'fit') {
          state.zoomMode = 'manual';
          state.scale = Number((getFitScale(state.basePageWidth) * 1.8).toFixed(2));
        } else {
          state.zoomMode = 'fit';
          state.scale = getFitScale(state.basePageWidth);
        }
        clearPrerenderCache();
        renderActiveView({ rebuildSlots: false, jumpToTarget: false });
        return;
      }
      lastScrollTap = now;
      setTimeout(() => {
        if (lastScrollTap === now) {
          setHudHidden(!state.hudHidden);
        }
      }, 280);
    });
  }

  // Single mode: edge tap zones + center HUD toggle + double-tap 1.8x zoom
  if (els.tapPrev) {
    els.tapPrev.addEventListener('click', () => {
      if (state.page > 1) jumpPdfPage(state.page - 1);
    });
  }
  if (els.tapNext) {
    els.tapNext.addEventListener('click', () => {
      if (state.totalPages && state.page < state.totalPages) jumpPdfPage(state.page + 1);
    });
  }
  if (els.tapCenter) {
    let lastTap = 0;
    els.tapCenter.addEventListener('click', () => {
      const now = Date.now();
      if (now - lastTap < 300) {
        lastTap = 0;
        if (state.zoomMode === 'fit') {
          state.zoomMode = 'manual';
          state.scale = Number((getFitScale(state.basePageWidth) * 1.8).toFixed(2));
        } else {
          state.zoomMode = 'fit';
          state.scale = getFitScale(state.basePageWidth);
        }
        clearPrerenderCache();
        renderSinglePage();
        return;
      }
      lastTap = now;
      setTimeout(() => {
        if (lastTap === now) {
          setHudHidden(!state.hudHidden);
        }
      }, 280);
    });
  }

  // Single mode: Touch Swipe Left/Right (threshold 48px, horizontal > vertical)
  if (els.singleContainer) {
    let sx = 0;
    let sy = 0;
    let st = 0;
    els.singleContainer.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      st = Date.now();
    }, { passive: true });

    els.singleContainer.addEventListener('touchend', (e) => {
      if (state.mode !== 'single' || !e.changedTouches.length) return;
      const dt = Date.now() - st;
      if (dt > 650) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        // Only hijack swipe if not horizontally panning zoomed page in middle
        const wrap = els.canvasWrap;
        const canPan = wrap && wrap.scrollWidth > wrap.clientWidth + 8;
        if (canPan) {
          const atLeft = wrap.scrollLeft <= 2;
          const atRight = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 2;
          if (dx > 0 && !atLeft) return;
          if (dx < 0 && !atRight) return;
        }
        if (dx < 0 && state.totalPages && state.page < state.totalPages) {
          jumpPdfPage(state.page + 1);
        } else if (dx > 0 && state.page > 1) {
          jumpPdfPage(state.page - 1);
        }
      }
    }, { passive: true });
  }

  // Dual-tab header switcher: 核心摘录 | 原书PDF
  if (els.viewTabs) {
    els.viewTabs.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-drawer-tab]');
      if (!tabBtn) return;
      switchDrawerTab(tabBtn.dataset.drawerTab);
    });
  }

  // Core Digest view interactions (Layer 2 toggle, inline visualizer, jump to specific PDF ref)
  if (els.digestView) {
    els.digestView.addEventListener('click', (e) => {
      if (!state.digestPayload) return;
      if (e.target.closest('[data-digest-deep]')) {
        state.digestPayload.deepOpen = !state.digestPayload.deepOpen;
        renderDigestView();
        return;
      }
      if (e.target.closest('[data-digest-viz]')) {
        state.digestPayload.vizOpen = !state.digestPayload.vizOpen;
        renderDigestView();
        return;
      }
      const pdfBtn = e.target.closest('[data-digest-open-pdf]');
      if (pdfBtn) {
        const idx = Number(pdfBtn.dataset.digestOpenPdf);
        const ref = state.digestPayload.pdfRefs[idx];
        if (ref && ref.file) {
          switchDrawerTab('pdf', ref);
        }
      }
    });
  }

  // Global delegation for .pdf-chip[data-pdf-file] and [data-open-digest]
  document.addEventListener('click', (e) => {
    const digestTrigger = e.target.closest('[data-open-digest]');
    if (digestTrigger) {
      const qid = digestTrigger.dataset.openDigest;
      if (qid && typeof state.getQuestionDigest === 'function') {
        const payload = state.getQuestionDigest(qid, null);
        if (payload && payload.digest) {
          e.preventDefault();
          openDigest(payload);
          return;
        }
      }
    }

    const chip = e.target.closest('.pdf-chip[data-pdf-file], [data-pdf-file]');
    if (!chip) return;
    const file = chip.dataset.pdfFile;
    if (!file) return;
    e.preventDefault();
    const page = parseInt(chip.dataset.pdfPage || '1', 10) || 1;
    const printedPage = chip.dataset.pdfPrintedPage ? parseInt(chip.dataset.pdfPrintedPage, 10) : null;
    const label = chip.dataset.pdfLabel || chip.textContent.trim();

    // If clicked a textbook/slide chip on a question card, open Core Digest first (with 1-click 原书PDF tab!)
    const qid = chip.dataset.pdfQid || chip.closest('[data-qid]')?.dataset.qid || '';
    const isExamPdf = file.includes('/exams/') || /原卷/.test(label);
    const isTextbookOrSlide = file.includes('/textbook/') || file.includes('/slides/') || file.includes('/guides/');
    if (qid && isTextbookOrSlide && !isExamPdf && typeof state.getQuestionDigest === 'function') {
      const payload = state.getQuestionDigest(qid, { file, page, printed_page: printedPage, label });
      if (payload && payload.digest) {
        openDigest(payload);
        return;
      }
    }

    openPdf({ file, page, printedPage, label, keepDigest: false });
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (!state.isOpen) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Escape') {
      if (state.tocVisible) setTocVisible(false);
      else if (state.isFullscreen) setFullscreen(false);
      else closePdf();
    } else if (e.key === 'ArrowLeft') {
      if (state.page > 1) jumpPdfPage(state.page - 1);
    } else if (e.key === 'ArrowRight') {
      if (state.totalPages && state.page < state.totalPages) jumpPdfPage(state.page + 1);
    }
  });

  window.addEventListener('resize', () => {
    if (!state.isOpen || state.zoomMode !== 'fit' || !state.pdfDoc) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.isOpen || state.zoomMode !== 'fit' || !state.pdfDoc) return;
      const curW = els.canvasWrap ? els.canvasWrap.clientWidth : 0;
      // Ignore height-only resize events (e.g. mobile/tablet browser chrome or left-pane scroll)
      if (curW > 0 && Math.abs(curW - state.lastFittedWidth) <= 4) return;
      state.scale = getFitScale(state.basePageWidth);
      clearPrerenderCache();
      renderActiveView({ rebuildSlots: false, jumpToTarget: false });
    }, 220);
  });
}
