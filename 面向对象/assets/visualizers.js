/* ==========================================================================
   SHU OOP — 6 Interactive Step-by-Step Swiss SVG Visualizers
   IDs: v_ptr_mem, v_lifecycle, v_deepcopy, v_overload, v_vtable, v_linklist
   Optimized for 360px-412px mobile portrait readability & zero overflow
   ========================================================================== */

let mountSeq = 0;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function svgBox(x, y, w, h, title, value, opts = {}) {
  const stroke = opts.active ? 'var(--accent)' : 'var(--border-strong)';
  const sw = opts.active ? 2 : 1.3;
  const fill = opts.bg || (opts.active ? 'var(--accent-soft)' : 'var(--surface)');
  const valColor = opts.valColor || (opts.active ? 'var(--accent-ink)' : 'var(--ink)');
  const sub = opts.addr
    ? `<text x="${x + w - 6}" y="${y + 15}" text-anchor="end" font-size="10.5" fill="var(--muted)">${esc(opts.addr)}</text>`
    : '';
  const dashed = opts.dashed ? 'stroke-dasharray="4 3"' : '';
  const valFs = opts.valFs || 12.5;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dashed}/>
      <text x="${x + 7}" y="${y + 15}" font-size="11" font-weight="700" fill="var(--ink)">${esc(title)}</text>
      ${sub}
      <line x1="${x}" y1="${y + 21}" x2="${x + w}" y2="${y + 21}" stroke="var(--border)" stroke-width="1"/>
      <text x="${x + w / 2}" y="${y + 21 + (h - 21) / 2 + 4.5}" text-anchor="middle" font-size="${valFs}" font-weight="700" fill="${valColor}">${esc(value)}</text>
    </g>
  `;
}

function svgArrow(x1, y1, x2, y2, opts = {}, mid = '') {
  const color = opts.active ? 'var(--accent)' : 'var(--border-strong)';
  const sw = opts.active ? 2 : 1.5;
  const dash = opts.dashed ? 'stroke-dasharray="4 3"' : '';
  const marker = opts.active ? `url(#arrowRed_${mid})` : `url(#arrowInk_${mid})`;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${sw}" ${dash} marker-end="${marker}"/>`;
}

function svgWrap(height, inner, mid) {
  return `<svg viewBox="0 0 520 ${height}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" role="img">
    <defs>
      <marker id="arrowInk_${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--border-strong)"/>
      </marker>
      <marker id="arrowRed_${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"/>
      </marker>
    </defs>
    ${inner}
  </svg>`;
}

const LABS = {
  v_ptr_mem: {
    id: 'v_ptr_mem',
    tag: 'STAGE 00 // 内存地基',
    title: '栈与堆内存 · 指针、引用与悬空指针',
    summary: '看懂“引用=别名同址”“指针=存地址的变量”“delete 只释放堆块、不清空指针本身”。',
    code: [
      'int a = 5;',
      'int &r = a;           // 引用绑定',
      'int *p = new int(10); // 堆分配',
      '*p = 20;              // 间接修改',
      'delete p;             // 释放堆块',
      'p = nullptr;          // 安全置空',
    ],
    steps: [
      {
        line: 0,
        text: 'Step 1：在栈区分配整型变量 a，地址 0x7FF0，写入初值 5。堆区尚无动态内存。',
        svg: (m) => svgWrap(210, `
          <text x="16" y="22" font-size="12" font-weight="800" fill="var(--muted)">STACK 栈区 (自动管理)</text>
          <text x="276" y="22" font-size="12" font-weight="800" fill="var(--muted)">HEAP 堆区 (new / delete)</text>
          <line x1="255" y1="10" x2="255" y2="198" stroke="var(--border)" stroke-dasharray="3 3"/>
          ${svgBox(16, 38, 210, 52, 'int a', '5', { addr: '0x7FF0', active: true })}
          <text x="276" y="100" font-size="12" fill="var(--muted)">(暂无动态分配块)</text>
        `, m),
      },
      {
        line: 1,
        text: 'Step 2：int &r = a; 声明引用 r。引用不是新开变量，而是 a 的“别名”，与 a 共享同一地址 0x7FF0（必须初始化且不能改绑）。',
        svg: (m) => svgWrap(210, `
          <text x="16" y="22" font-size="12" font-weight="800" fill="var(--muted)">STACK 栈区</text>
          <text x="276" y="22" font-size="12" font-weight="800" fill="var(--muted)">HEAP 堆区</text>
          <line x1="255" y1="10" x2="255" y2="198" stroke="var(--border)" stroke-dasharray="3 3"/>
          ${svgBox(16, 38, 214, 54, 'int a / int &r', '5', { addr: '0x7FF0', active: true })}
          <text x="16" y="118" font-size="12" font-weight="700" fill="var(--accent-ink)">&amp;r == &amp;a == 0x7FF0</text>
        `, m),
      },
      {
        line: 2,
        text: 'Step 3：new int(10) 在堆区 0x2000 申请 4 字节并初始化为 10；栈区指针变量 p (0x7FE8) 保存地址 0x2000，指向堆块。',
        svg: (m) => svgWrap(210, `
          <text x="16" y="22" font-size="12" font-weight="800" fill="var(--muted)">STACK 栈区</text>
          <text x="276" y="22" font-size="12" font-weight="800" fill="var(--muted)">HEAP 堆区</text>
          <line x1="255" y1="10" x2="255" y2="198" stroke="var(--border)" stroke-dasharray="3 3"/>
          ${svgBox(16, 36, 206, 50, 'int a / int &r', '5', { addr: '0x7FF0' })}
          ${svgBox(16, 104, 206, 52, 'int *p', '0x2000', { addr: '0x7FE8', active: true })}
          ${svgBox(288, 104, 212, 52, 'heap int', '10', { addr: '0x2000', active: true })}
          ${svgArrow(222, 130, 286, 130, { active: true }, m)}
        `, m),
      },
      {
        line: 3,
        text: 'Step 4：*p = 20; 通过 p 存储的地址解引用，把堆区 0x2000 处的值改写为 20。p 自身的地址 0x7FE8 与值 0x2000 不变。',
        svg: (m) => svgWrap(210, `
          <text x="16" y="22" font-size="12" font-weight="800" fill="var(--muted)">STACK 栈区</text>
          <text x="276" y="22" font-size="12" font-weight="800" fill="var(--muted)">HEAP 堆区</text>
          <line x1="255" y1="10" x2="255" y2="198" stroke="var(--border)" stroke-dasharray="3 3"/>
          ${svgBox(16, 36, 206, 50, 'int a / int &r', '5', { addr: '0x7FF0' })}
          ${svgBox(16, 104, 206, 52, 'int *p', '0x2000', { addr: '0x7FE8' })}
          ${svgBox(288, 104, 212, 52, 'heap int', '20', { addr: '0x2000', active: true })}
          ${svgArrow(222, 130, 286, 130, { active: true }, m)}
        `, m),
      },
      {
        line: 4,
        text: 'Step 5：delete p; 归还堆区 0x2000 给系统，但 p 里面仍然残留着旧地址 0x2000！此时 p 成为“悬空指针 (Dangling Pointer)”，再解引用或二次 delete 会崩溃。',
        svg: (m) => svgWrap(210, `
          <text x="16" y="22" font-size="12" font-weight="800" fill="var(--muted)">STACK 栈区</text>
          <text x="276" y="22" font-size="12" font-weight="800" fill="var(--muted)">HEAP 堆区</text>
          <line x1="255" y1="10" x2="255" y2="198" stroke="var(--border)" stroke-dasharray="3 3"/>
          ${svgBox(16, 36, 206, 50, 'int a / int &r', '5', { addr: '0x7FF0' })}
          ${svgBox(16, 104, 206, 52, 'int *p (悬空!)', '0x2000', { addr: '0x7FE8', active: true })}
          ${svgBox(288, 104, 212, 52, '已释放 (禁止访问)', 'FREED', { addr: '0x2000', dashed: true, valColor: 'var(--bad)' })}
          ${svgArrow(222, 130, 286, 130, { active: true, dashed: true }, m)}
        `, m),
      },
      {
        line: 5,
        text: 'Step 6：p = nullptr; 立即将指针置空。此后即使误调用 delete p 也是安全的（delete 空指针无操作），彻底规避悬空风险。',
        svg: (m) => svgWrap(210, `
          <text x="16" y="22" font-size="12" font-weight="800" fill="var(--muted)">STACK 栈区</text>
          <text x="276" y="22" font-size="12" font-weight="800" fill="var(--muted)">HEAP 堆区</text>
          <line x1="255" y1="10" x2="255" y2="198" stroke="var(--border)" stroke-dasharray="3 3"/>
          ${svgBox(16, 36, 206, 50, 'int a / int &r', '5', { addr: '0x7FF0' })}
          ${svgBox(16, 104, 206, 52, 'int *p (安全)', 'nullptr (0x0)', { addr: '0x7FE8', active: true })}
          <text x="280" y="122" font-size="12" fill="var(--ok)" font-weight="700">安全状态：p 已置空</text>
          <text x="280" y="144" font-size="11.5" fill="var(--muted)">不再指向已释放堆块</text>
        `, m),
      },
    ],
  },

  v_lifecycle: {
    id: 'v_lifecycle',
    tag: 'STAGE 02/05 // 构造与析构轨迹',
    title: '基类 → 组合对象成员 → 派生类：构造与逆序析构',
    summary: '真题必考大题轨迹：构造由内向外（先父、再成员、后己），析构严格镜像逆序（先己、再成员、后父）。',
    code: [
      'class Base { public: Base(){...} ~Base(){...} };',
      'class Member { public: Member(){...} ~Member(){...} };',
      'class Derived : public Base {',
      '    Member m;',
      'public:',
      '    Derived() : Base(), m() { ... }',
      '    ~Derived() { ... }',
      '};',
      'int main() { Derived d; return 0; }',
    ],
    steps: [
      {
        line: 8,
        text: 'Step 1：进入 main()，执行 Derived d; 准备构造派生类对象 d。内存先划分出 Base 子对象、Member m 成员和 Derived 自身部分。',
        svg: (m) => svgWrap(232, `
          <rect x="16" y="14" width="228" height="204" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5"/>
          <text x="28" y="34" font-size="12" font-weight="800" fill="var(--ink)">对象 d 内存布局</text>
          ${svgBox(30, 46, 200, 46, '1. Base 子对象', '未构造', { dashed: true })}
          ${svgBox(30, 102, 200, 46, '2. Member m 成员', '未构造', { dashed: true })}
          ${svgBox(30, 158, 200, 46, '3. Derived 本体', '未构造', { dashed: true })}
          <text x="268" y="38" font-size="12" font-weight="800" fill="var(--muted)">调用栈与输出轨迹</text>
          <text x="268" y="68" font-size="12" fill="var(--muted)">(等待开始构造...)</text>
        `, m),
      },
      {
        line: 0,
        text: 'Step 2：构造第 1 步——优先调用基类构造函数 Base()！（无论初始化列表怎么写，基类总是第一顺位）。',
        svg: (m) => svgWrap(232, `
          <rect x="16" y="14" width="228" height="204" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5"/>
          <text x="28" y="34" font-size="12" font-weight="800" fill="var(--ink)">对象 d 内存布局</text>
          ${svgBox(30, 46, 200, 46, '1. Base 子对象', 'Base() 完成', { active: true })}
          ${svgBox(30, 102, 200, 46, '2. Member m 成员', '等待...', { dashed: true })}
          ${svgBox(30, 158, 200, 46, '3. Derived 本体', '等待...', { dashed: true })}
          <text x="268" y="38" font-size="12" font-weight="800" fill="var(--ink)">输出序列：</text>
          <text x="268" y="70" font-size="13" font-weight="800" fill="var(--accent)">[1] Base()</text>
        `, m),
      },
      {
        line: 3,
        text: 'Step 3：构造第 2 步——按类体中成员对象的声明顺序，构造组合对象成员 Member m()（不是按初始化列表先后！）。',
        svg: (m) => svgWrap(232, `
          <rect x="16" y="14" width="228" height="204" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5"/>
          <text x="28" y="34" font-size="12" font-weight="800" fill="var(--ink)">对象 d 内存布局</text>
          ${svgBox(30, 46, 200, 46, '1. Base 子对象', '已就绪')}
          ${svgBox(30, 102, 200, 46, '2. Member m 成员', 'Member() 完成', { active: true })}
          ${svgBox(30, 158, 200, 46, '3. Derived 本体', '等待...', { dashed: true })}
          <text x="268" y="38" font-size="12" font-weight="800" fill="var(--ink)">输出序列：</text>
          <text x="268" y="70" font-size="13" fill="var(--ink)">[1] Base()</text>
          <text x="268" y="96" font-size="13" font-weight="800" fill="var(--accent)">[2] Member()</text>
        `, m),
      },
      {
        line: 5,
        text: 'Step 4：构造第 3 步——最后执行 Derived() 自己的构造函数体。至此 d 完整诞生！',
        svg: (m) => svgWrap(232, `
          <rect x="16" y="14" width="228" height="204" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5"/>
          <text x="28" y="34" font-size="12" font-weight="800" fill="var(--ink)">对象 d 内存布局</text>
          ${svgBox(30, 46, 200, 46, '1. Base 子对象', '已就绪')}
          ${svgBox(30, 102, 200, 46, '2. Member m 成员', '已就绪')}
          ${svgBox(30, 158, 200, 46, '3. Derived 本体', 'Derived() 完成', { active: true })}
          <text x="268" y="38" font-size="12" font-weight="800" fill="var(--ink)">输出序列：</text>
          <text x="268" y="70" font-size="13" fill="var(--ink)">[1] Base()</text>
          <text x="268" y="96" font-size="13" fill="var(--ink)">[2] Member()</text>
          <text x="268" y="122" font-size="13" font-weight="800" fill="var(--accent)">[3] Derived()</text>
        `, m),
      },
      {
        line: 6,
        text: 'Step 5：离开 main() 作用域，开始按严格逆序析构！第 1 个析构的是派生类自己 ~Derived()（防止它还用到基类或成员）。',
        svg: (m) => svgWrap(232, `
          <rect x="16" y="14" width="228" height="204" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5"/>
          <text x="28" y="34" font-size="12" font-weight="800" fill="var(--ink)">析构中（逆序拆解）</text>
          ${svgBox(30, 46, 200, 46, '1. Base 子对象', '存活')}
          ${svgBox(30, 102, 200, 46, '2. Member m 成员', '存活')}
          ${svgBox(30, 158, 200, 46, '3. Derived 本体', '~Derived() 析构', { active: true })}
          <text x="268" y="38" font-size="12" font-weight="800" fill="var(--ink)">析构输出：</text>
          <text x="268" y="70" font-size="13" font-weight="800" fill="var(--accent)">[4] ~Derived()</text>
        `, m),
      },
      {
        line: 1,
        text: 'Step 6：紧接着逆序析构组合对象成员 ~Member()，最后才析构基类 ~Base()。口诀：构造“父→子→己”，析构“己→子→父”。',
        svg: (m) => svgWrap(232, `
          <rect x="16" y="14" width="228" height="204" fill="var(--surface)" stroke="var(--border)" stroke-dasharray="4 3"/>
          <text x="28" y="34" font-size="12" font-weight="800" fill="var(--muted)">对象 d 已全部销毁</text>
          ${svgBox(30, 46, 200, 46, '1. Base 子对象', '~Base() 完成', { active: true, dashed: true })}
          ${svgBox(30, 102, 200, 46, '2. Member m 成员', '~Member() 完成', { dashed: true })}
          ${svgBox(30, 158, 200, 46, '3. Derived 本体', '已释放', { dashed: true })}
          <text x="266" y="38" font-size="12" font-weight="800" fill="var(--ink)">完整轨迹 (镜像对称)：</text>
          <text x="266" y="66" font-size="12" fill="var(--ink)">构造顺序：</text>
          <text x="266" y="88" font-size="12" fill="var(--ink)">1.Base → 2.Member → 3.Derived</text>
          <text x="266" y="122" font-size="12" font-weight="800" fill="var(--accent)">析构顺序：</text>
          <text x="266" y="144" font-size="12" font-weight="800" fill="var(--accent)">4.~Derived → 5.~Member</text>
          <text x="266" y="166" font-size="12" font-weight="800" fill="var(--accent)">→ 6.~Base</text>
        `, m),
      },
    ],
  },

  v_deepcopy: {
    id: 'v_deepcopy',
    tag: 'STAGE 02 // 内存危机与自救',
    title: '浅拷贝 Double Free 崩溃 vs 深拷贝 & operator= 四步法',
    summary: '类里一旦有 char* / int* 动态成员，编译器默认拷贝会“两人共用一块堆内存”，析构两次必崩溃！',
    code: [
      'MyStr s1("OOP");        // 申请堆块 0x3000',
      'MyStr s2 = s1;          // [对比] 浅拷贝 vs 深拷贝',
      '// --- 若是浅拷贝，s2 析构释放 0x3000 ---',
      '// --- s1 再析构 -> Double Free 崩溃! ---',
      'MyStr& operator=(const MyStr& rhs) {',
      '  if (this == &rhs) return *this; // 1.自赋值',
      '  delete[] p;                     // 2.放旧区',
      '  p = new char[strlen(rhs.p)+1];  // 3.申新区',
      '  strcpy(p, rhs.p); return *this; // 4.返*this',
      '}',
    ],
    steps: [
      {
        line: 0,
        text: 'Step 1：MyStr s1("OOP"); 在堆区 0x3000 分配 4 字节存放 "OOP\\0"，s1.p 指向 0x3000。',
        svg: (m) => svgWrap(215, `
          ${svgBox(18, 28, 172, 52, '栈: s1.p', '0x3000', { active: true })}
          ${svgBox(278, 28, 222, 52, '堆区 0x3000', '"OOP\\0"', { addr: '0x3000', active: true })}
          ${svgArrow(190, 54, 276, 54, { active: true }, m)}
        `, m),
      },
      {
        line: 1,
        text: 'Step 2（危险对比 · 默认浅拷贝）：若没写拷贝构造函数，MyStr s2 = s1; 只按字节把 s1.p 的地址 0x3000 复制给 s2.p！两个对象指向同一块堆内存。',
        svg: (m) => svgWrap(215, `
          ${svgBox(18, 24, 172, 52, '栈: s1.p', '0x3000')}
          ${svgBox(18, 100, 172, 52, '栈: s2.p (浅拷贝)', '0x3000', { active: true })}
          ${svgBox(278, 60, 222, 56, '堆区同一块内存!', '"OOP\\0"', { addr: '0x3000', active: true })}
          ${svgArrow(190, 50, 276, 78, {}, m)}
          ${svgArrow(190, 126, 276, 98, { active: true }, m)}
        `, m),
      },
      {
        line: 3,
        text: 'Step 3（Double Free 崩溃）：作用域结束，s2 先析构 delete[] 0x3000；随后 s1 再析构对同一地址 0x3000 二次 delete[]，程序当场崩溃！',
        svg: (m) => svgWrap(215, `
          ${svgBox(18, 24, 172, 52, '栈: s1.p', '0x3000 (悬空)', { active: true })}
          ${svgBox(18, 100, 172, 52, '栈: s2 (已析构)', '已销毁', { dashed: true })}
          ${svgBox(278, 60, 222, 56, 'HEAP 0x3000', 'DOUBLE FREE!', { addr: '0x3000', active: true, dashed: true, valColor: 'var(--bad)' })}
          ${svgArrow(190, 50, 276, 82, { active: true, dashed: true }, m)}
        `, m),
      },
      {
        line: 4,
        text: 'Step 4（正确方案 · 深拷贝构造）：手写拷贝构造为 s2 在堆区另开新址 0x3080 并 strcpy 内容，从此 s1 与 s2 各自独立析构互不干扰。',
        svg: (m) => svgWrap(215, `
          ${svgBox(18, 24, 172, 52, '栈: s1.p', '0x3000')}
          ${svgBox(18, 106, 172, 52, '栈: s2.p (深拷贝)', '0x3080', { active: true })}
          ${svgBox(278, 24, 222, 52, '堆区 0x3000', '"OOP\\0"', { addr: '0x3000' })}
          ${svgBox(278, 106, 222, 52, '堆区 0x3080 (独立)', '"OOP\\0"', { addr: '0x3080', active: true })}
          ${svgArrow(190, 50, 276, 50, {}, m)}
          ${svgArrow(190, 132, 276, 132, { active: true }, m)}
        `, m),
      },
      {
        line: 6,
        text: 'Step 5（operator= 四步法第1-2步）：执行 s2 = s1; ① 先查 if (this == &rhs) 防止自赋值把自己删了；② 再 delete[] p; 释放 s2 原来指向的旧堆区，防内存泄漏。',
        svg: (m) => svgWrap(215, `
          ${svgBox(18, 24, 172, 52, 'rhs (s1.p)', '0x3000')}
          ${svgBox(18, 106, 172, 52, 'this (s2.p)', '准备重置', { active: true })}
          ${svgBox(278, 24, 222, 52, '堆区 0x3000', '"OOP\\0"', { addr: '0x3000' })}
          ${svgBox(278, 106, 222, 52, '原堆区 0x3080', '已被 delete[] 释放', { addr: '0x3080', dashed: true, valColor: 'var(--bad)' })}
          ${svgArrow(190, 50, 276, 50, {}, m)}
        `, m),
      },
      {
        line: 8,
        text: 'Step 6（operator= 四步法第3-4步）：③ 为 s2.p 申请新堆区 0x3120 并 strcpy(p, rhs.p)；④ return *this; 支持连等 (s3 = s2 = s1)。',
        svg: (m) => svgWrap(220, `
          ${svgBox(18, 22, 172, 52, 'rhs (s1.p)', '0x3000')}
          ${svgBox(18, 102, 172, 52, 'this (s2.p)', '0x3120', { active: true })}
          ${svgBox(278, 22, 222, 52, '堆区 0x3000', '"OOP\\0"', { addr: '0x3000' })}
          ${svgBox(278, 102, 222, 52, '新堆区 0x3120', '"OOP\\0"', { addr: '0x3120', active: true })}
          ${svgArrow(190, 48, 276, 48, {}, m)}
          ${svgArrow(190, 128, 276, 128, { active: true }, m)}
          <text x="18" y="192" font-size="12" font-weight="800" fill="var(--ok)">return *this; -> 允许链式赋值 (s3 = s2 = s1)</text>
        `, m),
      },
    ],
  },

  v_overload: {
    id: 'v_overload',
    tag: 'STAGE 01/04 // this 与运算符重载',
    title: 'this 指针隐式绑定 · 前++(引用) vs 后++(临时值) · 友元<<',
    summary: '搞清“为什么前++能写 ++(++c) 而后++不能”以及“为什么 operator<< 必须写成友元”。',
    code: [
      'class Counter { int n; public:',
      '  Counter& operator++() { // 前置++',
      '    ++this->n; return *this; }',
      '  Counter operator++(int) { // 后置++',
      '    Counter old(*this); ++n; return old; }',
      '  friend ostream& operator<<(ostream& os, const Counter& c);',
      '};',
      '++c;        // 等价 c.operator++() 返回左值引用',
      'c++;        // 等价 c.operator++(0) 返回临时副本',
      'cout << c;  // 等价 operator<<(cout, c)',
    ],
    steps: [
      {
        line: 2,
        text: 'Step 1（隐式 this 绑定）：成员函数看似无参，编译器实际悄悄传入 Counter* const this 指向调用对象 c（地址固定不可改）。',
        svg: (m) => svgWrap(210, `
          ${svgBox(18, 32, 182, 54, 'Counter* const this', '0x7FA0', { active: true })}
          ${svgBox(274, 32, 224, 54, '对象 c (0x7FA0)', 'n = 5', { addr: '0x7FA0', active: true })}
          ${svgArrow(200, 59, 272, 59, { active: true }, m)}
          <text x="18" y="128" font-size="12" fill="var(--muted)">this 指针本身不可修改 (this++ 报错)</text>
          <text x="18" y="152" font-size="12" fill="var(--muted)">非 const 成员函数可通过 *this 修改对象数据</text>
        `, m),
      },
      {
        line: 7,
        text: 'Step 2（前置 ++c）：调用 c.operator++()，先把 c.n 变成 6，再 return *this;（返回 c 自身的引用 Counter&）。因为是左值，所以 ++(++c) 合法！',
        svg: (m) => svgWrap(210, `
          ${svgBox(18, 28, 212, 56, '对象 c (0x7FA0)', 'n: 5 → 6', { addr: '0x7FA0', active: true })}
          ${svgBox(278, 28, 224, 56, '返回值 Counter&', '别名引用 c (左值)', { active: true })}
          ${svgArrow(276, 56, 232, 56, { active: true }, m)}
          <text x="18" y="128" font-size="12" font-weight="700" fill="var(--ok)">前++：无临时拷贝，效率高</text>
          <text x="18" y="152" font-size="12" font-weight="700" fill="var(--ok)">返回左值引用，合法支持 ++(++c)</text>
        `, m),
      },
      {
        line: 8,
        text: 'Step 3（后置 c++）：编译器传哑元 int(0) 区分重载。先拷贝 Counter old(*this) 保存旧值 6，再将 c.n 加成 7，最后按值返回临时副本 old。',
        svg: (m) => svgWrap(210, `
          ${svgBox(18, 28, 200, 56, '对象 c (已自增)', 'n = 7', { addr: '0x7FA0' })}
          ${svgBox(262, 28, 240, 56, '临时对象 old (右值!)', 'n = 6 (旧值副本)', { active: true })}
          <text x="18" y="128" font-size="12" font-weight="700" fill="var(--accent-ink)">后++ 按值返回临时副本 (不可返回局部引用)</text>
          <text x="18" y="152" font-size="12" font-weight="700" fill="var(--accent-ink)">故 (c++)++ 编译报错！</text>
        `, m),
      },
      {
        line: 9,
        text: 'Step 4（友元 operator<<）：若写成成员函数，左操作数必须是 *this，调用只能变成 c << cout。所以必须用友元非成员函数，让左参为 ostream& os！',
        svg: (m) => svgWrap(210, `
          ${svgBox(18, 30, 206, 56, '第1形参 ostream& os', '绑定 cout (左操作数)', { active: true, valFs: 11.5 })}
          ${svgBox(256, 30, 246, 56, '第2形参 const Counter&', 'const 接住 c++ 临时值', { active: true, valFs: 11.5 })}
          <text x="18" y="130" font-size="12" font-weight="700" fill="var(--ink)">cout &lt;&lt; c++ &lt;&lt; endl;</text>
          <text x="18" y="154" font-size="12" fill="var(--muted)">必须加 const 引用形参才能接住后++临时右值！</text>
        `, m),
      },
    ],
  },

  v_vtable: {
    id: 'v_vtable',
    tag: 'STAGE 05 // 多态核心机制',
    title: '虚函数表 vptr / vtable 动态联编 vs 非虚函数静态联编',
    summary: '理解“基类指针指向派生类对象”时，普通函数看指针类型，虚函数看对象真正带的 vptr！',
    code: [
      'class Shape { public:',
      '  void tag() { cout << "Shape"; }     // 非虚',
      '  virtual double area() { return 0; } // 虚函数',
      '  virtual ~Shape() {}                 // 虚析构',
      '};',
      'class Triangle : public Shape { public:',
      '  void tag() { cout << "Tri"; }',
      '  double area() override { return 6.0; }',
      '};',
      'Shape *p = new Triangle();',
      'p->tag();   // 静态联编 -> 输出 Shape',
      'p->area();  // 动态联编 -> 查 vtable 返回 6.0',
    ],
    steps: [
      {
        line: 9,
        text: 'Step 1：Shape *p = new Triangle(); 堆上诞生一个 Triangle 对象。因为基类有虚函数，对象最开头多出一个隐藏指针 vptr，指向 Triangle 专属虚函数表。',
        svg: (m) => svgWrap(218, `
          ${svgBox(12, 34, 122, 52, '栈: Shape *p', '0x4000', { active: true })}
          <rect x="166" y="22" width="160" height="96" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5"/>
          <text x="174" y="40" font-size="11" font-weight="800" fill="var(--ink)">堆: Triangle</text>
          ${svgBox(176, 48, 140, 44, '隐藏 vptr', '&Tri_vtable', { active: true, valFs: 11.5 })}
          <rect x="358" y="22" width="150" height="96" fill="var(--surface-2)" stroke="var(--border-strong)"/>
          <text x="366" y="40" font-size="11" font-weight="800" fill="var(--ink)">Triangle vtable</text>
          <text x="366" y="66" font-size="11" fill="var(--ink)">[0] &amp;Tri::area</text>
          <text x="366" y="88" font-size="11" fill="var(--ink)">[1] &amp;Tri::~Tri</text>
          ${svgArrow(134, 60, 164, 60, { active: true }, m)}
          ${svgArrow(316, 70, 356, 70, { active: true }, m)}
          <text x="14" y="156" font-size="12" fill="var(--muted)">有虚函数的类对象头部自带 vptr，sizeof 增加 1 个指针大小</text>
        `, m),
      },
      {
        line: 10,
        text: 'Step 2（非虚函数 · 静态联编）：p->tag(); 由于 tag() 没有 virtual，编译器在编译期直接按指针声明类型 Shape* 写死调用 Shape::tag()，输出 "Shape"！',
        svg: (m) => svgWrap(210, `
          ${svgBox(16, 32, 140, 54, '指针静态类型', 'Shape *p', { active: true })}
          ${svgBox(198, 32, 304, 54, '编译期写死 (不查 vptr)', 'call Shape::tag() → "Shape"', { active: true, valFs: 12 })}
          ${svgArrow(156, 59, 196, 59, { active: true }, m)}
          <text x="16" y="130" font-size="12" font-weight="700" fill="var(--muted)">普通非虚函数屏蔽了派生类同名版本</text>
          <text x="16" y="154" font-size="12" fill="var(--muted)">编译期只看指针/引用的表面声明类型</text>
        `, m),
      },
      {
        line: 11,
        text: 'Step 3（虚函数 · 动态联编）：p->area(); 运行期顺着 p → 找到对象头部 vptr → 查 Triangle vtable[0] → 命中 Triangle::area()，返回 6.0！',
        svg: (m) => svgWrap(210, `
          ${svgBox(12, 32, 118, 54, 'Shape *p', '0x4000')}
          ${svgBox(158, 32, 152, 54, 'Triangle.vptr', '查虚表 [0]', { active: true })}
          ${svgBox(338, 32, 170, 54, 'Triangle::area()', '返回 6.0 (多态!)', { active: true, valFs: 12 })}
          ${svgArrow(130, 59, 156, 59, { active: true }, m)}
          ${svgArrow(310, 59, 336, 59, { active: true }, m)}
          <text x="16" y="130" font-size="12" font-weight="700" fill="var(--ok)">多态三要素：1.公有继承  2.virtual 重写</text>
          <text x="16" y="154" font-size="12" font-weight="700" fill="var(--ok)">3.通过基类指针或基类引用调用</text>
        `, m),
      },
      {
        line: 3,
        text: 'Step 4（虚析构的重要性）：执行 delete p; 时，因为 ~Shape() 是 virtual，也会走 vtable 先调用 ~Triangle() 释放子类资源，再自动调用 ~Shape()！',
        svg: (m) => svgWrap(210, `
          ${svgBox(16, 32, 186, 54, 'delete p; (虚析构)', '查 vptr → ~Triangle()', { active: true, valFs: 11.5 })}
          ${svgBox(246, 32, 256, 54, '完整析构链', '~Triangle() → ~Shape()', { active: true, valFs: 12 })}
          ${svgArrow(202, 59, 244, 59, { active: true }, m)}
          <text x="16" y="130" font-size="12" font-weight="700" fill="var(--accent-ink)">若基类析构不加 virtual：</text>
          <text x="16" y="154" font-size="12" fill="var(--accent-ink)">delete p 只调 ~Shape()，导致子类堆内存泄漏！</text>
        `, m),
      },
    ],
  },

  v_linklist: {
    id: 'v_linklist',
    tag: 'STAGE 00/03 // 链表指针断链重连',
    title: '单向链表：头插、尾插与删除节点指针重连轨迹',
    summary: '链表编程大题零失误秘诀：永远“先连后断”，删节点前先用 del 抓住待删节点再 delete del！',
    code: [
      'Node *head = nullptr;       // 初始空表',
      'Node *q = new Node(10);     // 头插 10',
      'q->next = head; head = q;   // 10 -> NULL',
      '// 设当前链表 10 -> 20 -> 30, p 指向 10',
      'Node *ins = new Node(15);   // p 后插入 15',
      'ins->next = p->next; p->next = ins;',
      '// 删除 p 后继节点 (值为 15)',
      'Node *del = p->next;        // 先抓住',
      'p->next = del->next; delete del;',
    ],
    steps: [
      {
        line: 2,
        text: 'Step 1（头插建表）：新建节点 q(10)，先让 q->next = head;（接住原表头），再 head = q; 更新头指针。顺序绝对不能反！',
        svg: (m) => svgWrap(195, `
          ${svgBox(20, 42, 100, 48, 'head', '0x100', { active: true })}
          ${svgBox(172, 42, 178, 48, 'Node (0x100)', 'data=10 | next=NULL', { active: true, valFs: 11.5 })}
          ${svgArrow(120, 66, 170, 66, { active: true }, m)}
          <text x="20" y="138" font-size="12" fill="var(--muted)">口诀：先连新节点 next，再移动 head</text>
        `, m),
      },
      {
        line: 3,
        text: 'Step 2（稳定状态）：经过连续建表，现有链表 10 → 20 → 30 → NULL，工作指针 p 正指向节点 10（要在此后插入 15）。',
        svg: (m) => svgWrap(195, `
          <text x="16" y="28" font-size="12" font-weight="800" fill="var(--accent)">head / p ↓</text>
          ${svgBox(16, 40, 132, 48, 'Node 10', 'next → 0x200', { active: true, valFs: 11.5 })}
          ${svgBox(190, 40, 132, 48, 'Node 20', 'next → 0x300', { valFs: 11.5 })}
          ${svgBox(364, 40, 138, 48, 'Node 30', 'next → NULL', { valFs: 11.5 })}
          ${svgArrow(148, 64, 188, 64, {}, m)}
          ${svgArrow(322, 64, 362, 64, {}, m)}
        `, m),
      },
      {
        line: 5,
        text: 'Step 3（中间插入 · 先连后断）：① ins->next = p->next; 让新节点 15 先接住 20（防止 20 之后的链条丢失）；② 再把 p->next 改指向 ins！',
        svg: (m) => svgWrap(200, `
          ${svgBox(16, 24, 128, 48, 'p: Node 10', 'next 改→ ins', { active: true, valFs: 11.5 })}
          ${svgBox(182, 112, 146, 48, 'ins: Node 15', 'next 先→ 20', { active: true, valFs: 11.5 })}
          ${svgBox(362, 24, 140, 48, 'Node 20 → 30', '保持完整', { valFs: 11.5 })}
          ${svgArrow(144, 58, 182, 130, { active: true }, m)}
          ${svgArrow(328, 130, 362, 58, { active: true }, m)}
          ${svgArrow(144, 42, 360, 42, { dashed: true }, m)}
        `, m),
      },
      {
        line: 7,
        text: 'Step 4（安全删除第1步）：想删掉 p 后面的 15，先用临时指针 del = p->next; 抓住待删节点地址，避免待会儿断链后找不到它导致内存泄漏。',
        svg: (m) => svgWrap(195, `
          ${svgBox(16, 42, 130, 48, 'p: Node 10', 'next → del', { valFs: 11.5 })}
          ${svgBox(190, 42, 138, 48, 'del: Node 15', '被 del 锁定', { active: true, valFs: 11.5 })}
          ${svgBox(370, 42, 132, 48, 'Node 20 → 30', '后续节点', { valFs: 11.5 })}
          ${svgArrow(146, 66, 188, 66, {}, m)}
          ${svgArrow(328, 66, 368, 66, {}, m)}
        `, m),
      },
      {
        line: 8,
        text: 'Step 5（安全删除第2步）：p->next = del->next; 跳过 del 接通 20，最后 delete del; 释放节点 15！链表恢复 10 → 20 → 30。',
        svg: (m) => svgWrap(200, `
          ${svgBox(16, 26, 130, 48, 'p: Node 10', 'next → 20', { active: true, valFs: 11.5 })}
          ${svgBox(190, 118, 140, 46, 'del: Node 15', '已 delete 释放', { dashed: true, valColor: 'var(--bad)', valFs: 11.5 })}
          ${svgBox(370, 26, 132, 48, 'Node 20 → 30', '重连成功', { active: true, valFs: 11.5 })}
          ${svgArrow(146, 50, 368, 50, { active: true }, m)}
        `, m),
      },
    ],
  },
};

export const VISUALIZERS = Object.values(LABS).map(({ id, tag, title, summary }) => ({
  id,
  tag,
  title,
  summary,
}));

export function mountVisualizer(container, vizId) {
  if (!container) return;
  const lab = LABS[vizId];
  if (!lab) {
    container.innerHTML = `<div class="card">未找到图解实验：${esc(vizId)}</div>`;
    return;
  }

  const mid = `m${++mountSeq}`;
  let stepIdx = 0;

  function render() {
    const step = lab.steps[stepIdx];
    const total = lab.steps.length;
    const codeHtml = lab.code
      .map((line, idx) => {
        const cls = idx === step.line ? 'viz-code-line active' : 'viz-code-line';
        return `<div class="${cls}"><span class="viz-ln">${idx + 1}</span><span class="viz-code-txt">${esc(line)}</span></div>`;
      })
      .join('');

    const dotsHtml = lab.steps
      .map((_, i) => `<button type="button" class="viz-dot ${i === stepIdx ? 'active' : ''}" data-viz-step="${i}" aria-label="第 ${i + 1} 步">${i + 1}</button>`)
      .join('');

    container.innerHTML = `
      <div class="viz-box">
        <div class="viz-header">
          <div style="min-width:0;">
            <div class="tag tag-accent tabular" style="margin-bottom:4px;">${esc(lab.tag)}</div>
            <div class="viz-title">${esc(lab.title)}</div>
            <div class="muted" style="font-size:0.84em;">${esc(lab.summary)}</div>
          </div>
          <span class="tag tag-dark tabular">STEP 0${stepIdx + 1} / 0${total}</span>
        </div>

        <div class="viz-grid">
          <div class="viz-svg-wrap">${step.svg(mid)}</div>
          <div class="viz-code">${codeHtml}</div>
        </div>

        <div class="viz-explain">${esc(step.text)}</div>

        <div class="viz-controls">
          <div class="viz-btn-row">
            <button type="button" class="btn btn-sm viz-nav-btn" data-viz-act="prev" ${stepIdx === 0 ? 'disabled' : ''}>← 上一步</button>
            <button type="button" class="btn btn-sm btn-primary viz-nav-btn" data-viz-act="next" ${stepIdx === total - 1 ? 'disabled' : ''}>下一步 →</button>
            <button type="button" class="btn btn-sm" data-viz-act="reset">重置</button>
          </div>
          <div class="viz-step-dots">${dotsHtml}</div>
        </div>
      </div>
    `;

    container.querySelector('[data-viz-act="prev"]')?.addEventListener('click', () => {
      if (stepIdx > 0) {
        stepIdx -= 1;
        render();
      }
    });
    container.querySelector('[data-viz-act="next"]')?.addEventListener('click', () => {
      if (stepIdx < total - 1) {
        stepIdx += 1;
        render();
      }
    });
    container.querySelector('[data-viz-act="reset"]')?.addEventListener('click', () => {
      stepIdx = 0;
      render();
    });
    container.querySelectorAll('[data-viz-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stepIdx = Number(btn.dataset.vizStep) || 0;
        render();
      });
    });
  }

  render();
}
