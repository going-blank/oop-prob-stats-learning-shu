export const COURSE_CONFIG = {
  id: 'discrete',
  brandName: '离散数学',
  pageTitle: '离散数学 · 课程与笔记',
  askAiCourseName: '大学离散数学（屈婉玲第四版）',
  exportFilenamePrefix: 'shu_discrete_progress',
  historyKey: '__discrete',
  geminiTabName: 'discrete_gemini_tab',
  storageKeys: {
    state: 'discrete_sprint_state_v1',
    deviceId: 'discrete_sprint_device_id',
    sidebarCollapsed: 'discrete_sidebar_collapsed',
    quizStudyMode: 'discrete_quiz_study_mode',
    quizAutoNext: 'discrete_quiz_auto_next',
    pdfReadingMode: 'discrete_pdf_reading_mode',
    askAiPrefs: 'discrete_ask_ai_prefs_v1',
  },
  textbook: {
    file: 'pdfs/textbook/离散数学_屈婉玲第四版_考纲版.pdf',
    shortName: '屈婉玲第四版',
    tocTitle: '屈婉玲第四版教材目录',
    fullTitle: '《离散数学》（屈婉玲第四版 · 考纲版 Ch1–7 & Ch14）',
    pagesLabel: '237P',
    pageZones: [
      { pdfStart: 20, pdfEnd: 204, delta: -19 },
      { pdfStart: 205, pdfEnd: 236, delta: 102 },
    ],
  },
  guide: {
    file: 'pdfs/guides/离散数学习题解答与学习指导_考纲版.pdf',
    shortName: '习题指导第四版',
    fullTitle: '《离散数学习题解答与学习指导》（第4版 · 考纲版）',
    pagesLabel: '167P',
    pageZones: [
      { pdfStart: 14, pdfEnd: 145, delta: -13 },
      { pdfStart: 146, pdfEnd: 166, delta: 79 },
    ],
  },
  stageShortNames: {
    '01': '集合基础',
    '02': '命题逻辑',
    '03': '一阶逻辑',
    '04': '关系函数',
    '05': '图论矩阵',
    '06': '特图与树',
    '07': '运算代数',
    '08': '群论核心',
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
    { value: 'recent', label: '近现代核心卷 (2012–2021)' },
    { value: 'early', label: '早期历年卷 (旧卷 & 2006–2008)' },
    { value: 'supplement', label: '作业·拓展与补漏题' },
  ],
  recentChipLabel: '近现代核心卷',
  examsRangeLabel: '2006–2021，含旧卷，已去重纠偏',
  quickTool: {
    vizId: 'v_truth_nf',
    label: '离散交互实验室',
    title: '打开离散数学交互实验室验证逻辑、矩阵、图论与群论结论',
  },
  digestLabels: {
    formulaSection: '核心公式与定理',
    deepToggleClosed: '展开定理推导与易混对比',
    deepToggleOpen: '收起定理推导与易混对比',
    deepSection: '定理推导与适用前提',
    compareSection: '易混概念正误对比',
    goodTag: '✓ 正确结论 / 适用条件',
    badTag: '✗ 常见误区 / 反例',
  },
  libraryLabels: {
    slidesTab: '21 份课件全文检索',
    tocTab: '屈婉玲第四版教材目录',
    examsTab: '历年真题原卷',
  },
  flashcardDecks: [
    { key: 'concepts', label: '概念与定理辨析' },
    { key: 'formulas', label: '核心公式与判别法' },
  ],
  templateCategories: [
    { key: 'universal', label: '万能证明与计算套路' },
    { key: 'exam_solution', label: '真题大题满分范例' },
  ],
  defaultRubrics: {
    '01': [
      { step: '准确写出集合运算定义或元素法包含关系（任取 $x \\in A$）', points: 3 },
      { step: '正确运用德摩根律、分配律、幂集定义或数学归纳法递推', points: 4 },
      { step: '完成双向包含证明或等价化简并清晰给出最终结论', points: 3 },
    ],
    '02': [
      { step: '正确命题符号化并写出前提/主范式或真值表分析', points: 3 },
      { step: '在自然推理系统 $P$ 中规范标注每步依据（前提/CP/归谬/等价置换）', points: 4 },
      { step: '得出目标结论并复核极小项/极大项或反例赋值无误', points: 3 },
    ],
    '03': [
      { step: '正确设定个体域、谓词符号化并清晰界定量词辖域', points: 3 },
      { step: '按换名规则、量词否定与量词辖域收缩扩张律完成等值演算', points: 4 },
      { step: '整理为标准前束范式或在有限域解释下精确求值', points: 3 },
    ],
    '04': [
      { step: '正确构造关系矩阵/合成幂次或给出关系性质的严格形式化验证', points: 3 },
      { step: '准确执行 Warshall 迭代 $M_0\\to M_n$、划分等价类或绘制偏序哈斯图', points: 4 },
      { step: '无遗漏列出 8 类特定元素或严格证明函数单/满/双射（注意复合方向）', points: 3 },
    ],
    '05': [
      { step: '正确列出握手定理、度数序列、邻接矩阵 $A$ 或可达矩阵 $P$', points: 3 },
      { step: '准确计算 $A^k$ 通路回路数、验证连通度或应用 Hall / 欧拉图判别条件', points: 4 },
      { step: '给出完整通路/欧拉回路构造或连通分类结论并复核边界', points: 3 },
    ],
    '06': [
      { step: '正确选取点割集 $S$ 验证 $p(G-S)>|S|$ 或套用平面图欧拉公式 $n-m+r=2$', points: 3 },
      { step: '规范完成 Kuratowski 判定、对偶图绘制、非同构树枚举或 Kruskal 避圈选边', points: 4 },
      { step: '核对边权总和/顶点数/面次和并写出严谨结论', points: 3 },
    ],
    '07': [
      { step: '验证封闭性及结合律、交换律、分配律、幂等律、吸收律与消去律', points: 3 },
      { step: '准确求出单位元、零元及各元素逆元（区分左右特异元）', points: 4 },
      { step: '正确构造同态/同构映射并验证保运算性与单满性', points: 3 },
    ],
    '08': [
      { step: '验证半群/独异点/群公理或使用子群一步判定法验证子群', points: 3 },
      { step: '准确计算元素阶、陪集分解、循环群 $\\varphi(n)$ 生成元或 $S_n$ 轮换乘积', points: 4 },
      { step: '规范画出循环群子群格哈斯图或完成拉格朗日定理推论证明', points: 3 },
    ],
    default: [
      { step: '正确列出核心定义、符号约定与定理前提条件', points: 3 },
      { step: '中间逻辑推导、矩阵/代数演算或构造步骤严密无误', points: 4 },
      { step: '最终结果化简精确且结论表述完整', points: 3 },
    ],
  },
  defaultHints: {
    hint1: '先明确题目所属板块（集合/逻辑/关系函数/图论/代数），再写出对应核心定义或判别定理。',
    hint2: '注意核查函数复合方向（屈婉玲版从左到右 vs 旧卷从右到左）、量词辖域、边界空集与子群阶整除条件。',
  },
  searchPlaceholders: {
    quiz: '搜索题干 / 知识点 / 年份（如：Warshall、主范式、哈斯图、循环群）...',
    slides: '输入关键词秒搜 21 份官方课件（如：自然推理、前束范式、Warshall、哈密顿、Kruskal、循环群）...',
    slidesEmpty: '未搜到匹配的课件内容，试试更换关键词（如 主范式 / Warshall / 哈斯图 / 平面图 / 循环群 / 置换群）。',
    toc: '搜索章节、页码或关卡（如：第4章、偏序、欧拉图、循环群、S08）...',
  },
  sprintChecklist: [
    { id: 'chk_01', phase: 'Day 1 // 集合论基础与命题逻辑 (Ch1–Ch2)', text: '通关 Stage 01–02：拿下幂集运算证明、主析取/主合取范式、选派建模与自然推理系统 P（直接/CP/归谬）' },
    { id: 'chk_02', phase: 'Day 2 // 一阶逻辑与二元关系函数 (Ch3–Ch5)', text: '通关 Stage 03–04：熟练前束范式换名、Warshall 矩阵迭代、偏序哈斯图 8 类特定元素与左右复合方向区分' },
    { id: 'chk_03', phase: 'Day 3–4 // 图论矩阵、特殊图与无向树 (Ch6–Ch7)', text: '通关 Stage 05–06：掌握邻接矩阵幂通路计数、非哈密顿割集证明、平面图欧拉公式与对偶图、非同构树与 Kruskal MST' },
    { id: 'chk_04', phase: 'Day 5 // 代数系统与群论核心 (Ch14)', text: '通关 Stage 07–08：拿下特异元与消去律、同态同构、子群一步判定、循环群生成元与子群格哈斯图、置换群 S_n 轮换分解' },
    { id: 'chk_05', phase: 'Day 6–7 // 8 套历年真题与补漏冲刺', text: '限时刷完近现代 3 套核心卷与 5 套早期真题，重点复盘 20-21 冬多选题、课后作业与 120 张核心闪卡' },
  ],
};

/**
 * Pure page mapping helper shared by pdf_drawer.js and app.js.
 * 1) Checks tocEntries for an exact pdf_page match with printed_page property;
 * 2) Checks piecewise additive pageZones ({ pdfStart, pdfEnd, delta });
 * 3) Outside all zones strictly returns null (never falls back to linear offset).
 */
export function getMappedPrintedPage(pdfPage, tocEntries = [], zones = COURSE_CONFIG.textbook.pageZones) {
  const p = Number(pdfPage);
  if (!Number.isFinite(p) || p <= 0) return null;

  if (Array.isArray(tocEntries) && tocEntries.length) {
    const exact = tocEntries.find(
      (e) => e && Number(e.pdf_page) === p && Object.prototype.hasOwnProperty.call(e, 'printed_page')
    );
    if (exact) {
      if (exact.printed_page === null) return null;
      if (typeof exact.printed_page === 'number' && Number.isFinite(exact.printed_page)) {
        return exact.printed_page;
      }
      const parsed = Number(exact.printed_page);
      if (exact.printed_page !== '' && Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }

  if (Array.isArray(zones)) {
    for (const z of zones) {
      if (!z) continue;
      const start = Number(z.pdfStart);
      const end = Number(z.pdfEnd);
      const delta = Number(z.delta);
      if (Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(delta)) {
        if (p >= start && p <= end) {
          return p + delta;
        }
      }
    }
  }

  return null;
}
