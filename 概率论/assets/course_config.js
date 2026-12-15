export const COURSE_CONFIG = {
  id: 'prob',
  brandName: '概率论与数理统计',
  pageTitle: '概率论与数理统计 · 课程与笔记',
  askAiCourseName: '大学概率论与数理统计',
  exportFilenamePrefix: 'shu_prob_progress',
  historyKey: '__prob',
  geminiTabName: 'prob_gemini_tab',
  storageKeys: {
    state: 'prob_sprint_state_v1',
    deviceId: 'prob_sprint_device_id',
    sidebarCollapsed: 'prob_sidebar_collapsed',
    quizStudyMode: 'prob_quiz_study_mode',
    quizAutoNext: 'prob_quiz_auto_next',
    pdfReadingMode: 'prob_pdf_reading_mode',
    askAiPrefs: 'prob_ask_ai_prefs_v1',
  },
  textbook: {
    file: 'pdfs/textbook/概率论与数理统计_浙大五版_前8章及附表.pdf',
    shortName: '浙大五版',
    tocTitle: '浙大五版教材目录',
    fullTitle: '《概率论与数理统计》（浙大第五版 · 前8章及附表）',
    pagesLabel: '246P',
    pageOffset: 15,
    bodyFirstPdfPage: 16,
    tocPdfPage: 11,
    pageZones: [
      { pdfStart: 16, pdfEnd: 235, delta: -15 },
      { pdfStart: 236, pdfEnd: 246, delta: 158 },
    ],
  },
  guide: {
    file: 'pdfs/guides/概率论与数理统计习题全解_前8章.pdf',
    shortName: '习题全解',
    pageOffset: 5,
    bodyFirstPdfPage: 6,
    pageZones: [
      { pdfStart: 6, pdfEnd: 191, delta: -5 },
    ],
  },
  searchPlaceholders: {
    quiz: '搜索题干、解析、考点或题号（如：t分布、贝叶斯、卡方、极大似然、2022）...',
    slides: '全库秒搜：提纲/全解/讲义/精摘/手册/闪卡/目录/真题（如：t分布、卡方、贝叶斯、极大似然）...',
    slidesEmpty: '未搜到匹配内容，试试更换关键词（如：t分布 / 卡方 / 贝叶斯 / 最大似然 / 正态分布 / 假设检验）。',
    toc: '搜索章节、附表或页码（如：第3章、t分布、附表4、卡方、S07）...',
  },
  stageShortNames: {
    '01': '随机事件',
    '02': '一维分布',
    '03': '二维分布',
    '04': '数字特征',
    '05': '大数CLT',
    '06': '抽样分布',
    '07': '参数估计',
    '08': '假设检验',
  },
  typeLabels: {
    choice: '选择题',
    fill_blank: '填空题',
    true_false: '是非题',
    calc: '计算题',
    proof: '证明题',
    comprehensive: '综合题',
  },
  eraOptions: [
    { value: 'recent', label: '近5年核心卷 (2018-2023)' },
    { value: 'early', label: '早期历年卷 (2010-2017)' },
    { value: 'supplement', label: '提纲与全解补漏题' },
  ],
  digestLabels: {
    formulaSection: '核心公式与定义',
    deepToggleClosed: '展开定理推导与易混对比',
    deepToggleOpen: '收起定理推导与易混对比',
    deepSection: '定理推导与适用前提',
    compareSection: '易混概念正误对比',
    goodTag: '✓ 正确结论 / 适用条件',
    badTag: '✗ 常见误区 / 反例',
  },
  libraryLabels: {
    slidesTab: '全库检索与提纲',
    tocTab: '浙大五版教材目录',
    examsTab: '历年真题原卷',
  },
  flashcardDecks: [
    { key: 'concepts', label: '概念与定理辨析' },
    { key: 'formulas', label: '分布参数与必背公式' },
  ],
  templateCategories: [
    { key: 'universal', label: '万能解题套路' },
    { key: 'exam_solution', label: '压轴大题满分范例' },
  ],
};

export function getMappedPrintedPage(pdfPage, tocEntries = [], zones = COURSE_CONFIG.textbook.pageZones) {
  const p = Number(pdfPage);
  if (!Number.isFinite(p) || p < 1) return null;
  if (Array.isArray(tocEntries) && tocEntries.length) {
    const exact = tocEntries.find((it) => Number(it.pdf_page ?? it.page) === p && it.printed_page !== undefined);
    if (exact) {
      if (exact.printed_page === null) return null;
      const pr = Number(exact.printed_page);
      if (Number.isFinite(pr) && pr > 0) return pr;
    }
  }
  if (Array.isArray(zones)) {
    for (const z of zones) {
      const start = Number(z.pdfStart);
      const end = Number(z.pdfEnd);
      const delta = Number(z.delta);
      if (Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(delta) && p >= start && p <= end) {
        const mapped = p + delta;
        return mapped > 0 ? mapped : null;
      }
    }
  }
  return null;
}

export function getMappedPdfPage(printedPage, zones = COURSE_CONFIG.textbook.pageZones) {
  const pr = Number(printedPage);
  if (!Number.isFinite(pr) || pr < 1 || !Array.isArray(zones)) return null;
  for (const z of zones) {
    const start = Number(z.pdfStart);
    const end = Number(z.pdfEnd);
    const delta = Number(z.delta);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(delta)) continue;
    const prStart = start + delta;
    const prEnd = end + delta;
    if (pr >= prStart && pr <= prEnd) {
      return pr - delta;
    }
  }
  return null;
}
