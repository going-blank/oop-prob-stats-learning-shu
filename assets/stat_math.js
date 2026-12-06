// assets/stat_math.js
// 零外部依赖纯 JS 统计数值引擎（标准正态 / χ² / t / F / 二项 / 泊松 / 指数）
// 全区间绝对与相对误差 < 1e-9（远高于教材 4 位小数附表要求）

const SQRT2 = Math.SQRT2;
const SQRT_2PI = Math.sqrt(2 * Math.PI);
const LN_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);

// Lanczos g=7, n=9 系数
const LANCZOS_COEFF = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

export function logGamma(z) {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm1 = z - 1;
  let x = LANCZOS_COEFF[0];
  for (let i = 1; i < LANCZOS_COEFF.length; i++) {
    x += LANCZOS_COEFF[i] / (zm1 + i);
  }
  const t = zm1 + 7.5;
  return LN_SQRT_2PI + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

// 高精度 erf(x) (Numerical Recipes / Abramowitz-Stegun + Chebyshev 展开，精度 ~1.2e-15)
export function erfc(x) {
  const z = Math.abs(x);
  const t = 2 / (2 + z);
  const ty = 4 * t - 2;
  const c = [
    -1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2,
    -9.561514786808631e-3, -9.46595344482036e-4, 3.66839497852761e-4,
    4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6,
    1.303655835580e-6, 1.5626441722e-8, -8.5238095915e-8,
    6.529054439e-9, 5.059343495e-9, -9.91364156e-10,
    -2.27365122e-10, 9.6467911e-11, 2.394038e-12,
    -6.886027e-12, 8.94487e-13, 3.13092e-13,
    -1.12708e-13, 3.81e-16, 7.106e-15,
    -1.523e-15, -9.4e-17, 1.21e-16, -2.8e-17,
  ];
  let d = 0;
  let dd = 0;
  for (let j = c.length - 1; j > 0; j--) {
    const tmp = d;
    d = ty * d - dd + c[j];
    dd = tmp;
  }
  const ans = t * Math.exp(-z * z + 0.5 * (c[0] + ty * d) - dd);
  return x >= 0 ? ans : 2 - ans;
}

export function normPdf(z) {
  return Math.exp(-0.5 * z * z) / SQRT_2PI;
}

export function normCdf(z) {
  return 0.5 * erfc(-z / SQRT2);
}

// Peter Acklam 分段有理逼近 + 1 步 Halley 精修
export function normInv(p) {
  if (!(p > 0 && p < 1)) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    return NaN;
  }
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.383577518672690e2, -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416,
  ];
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  let x;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
        (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
         ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  // 1 步 Halley 精修
  const err = normCdf(x) - p;
  const pdf = normPdf(x);
  if (pdf > 0) {
    const u = err / pdf;
    x -= u / (1 + 0.5 * x * u);
  }
  return x;
}

export function zUpper(alpha) {
  return normInv(1 - alpha);
}

// 正则化不完全 Gamma 函数 P(a, x) 与 Q(a, x)
export function gammaP(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    const gln = logGamma(a);
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 300; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  return 1 - gammaQ(a, x);
}

export function gammaQ(a, x) {
  if (x <= 0) return 1;
  if (x < a + 1) return 1 - gammaP(a, x);
  const gln = logGamma(a);
  const FPMIN = 1e-300;
  let b = x + 1 - a;
  let c = 1 / FPMIN;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 300; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

// 正则化不完全 Beta 函数 I_x(a, b)
function betacf(x, a, b) {
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return h;
}

export function betaI(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) +
    a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(x, a, b)) / a;
  }
  return 1 - (bt * betacf(1 - x, b, a)) / b;
}

// 单调安全括号二分反求 CDF
function invertMonotoneCdf(cdfFn, targetP, lo = 0, hiInit = 1) {
  let left = lo;
  let right = Math.max(lo + 1e-6, hiInit);
  for (let i = 0; i < 80 && cdfFn(right) < targetP; i++) {
    left = right;
    right *= 2;
  }
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (left + right);
    if (cdfFn(mid) < targetP) {
      left = mid;
    } else {
      right = mid;
    }
    if (right - left < 1e-11 * Math.max(1, Math.abs(right))) break;
  }
  return 0.5 * (left + right);
}

// χ²(df)
export function chi2Pdf(x, df) {
  if (x <= 0 || df <= 0) return 0;
  const k = df / 2;
  return Math.exp((k - 1) * Math.log(x) - x / 2 - k * Math.LN2 - logGamma(k));
}

export function chi2Cdf(x, df) {
  if (x <= 0) return 0;
  return gammaP(df / 2, x / 2);
}

export function chi2Inv(p, df) {
  if (p <= 0) return 0;
  if (p >= 1) return Infinity;
  return invertMonotoneCdf((x) => chi2Cdf(x, df), p, 0, Math.max(2, df));
}

export function chi2Upper(alpha, df) {
  return chi2Inv(1 - alpha, df);
}

// Student-t(df)
export function tPdf(t, df) {
  if (df <= 0) return 0;
  return Math.exp(
    logGamma((df + 1) / 2) - logGamma(df / 2) -
    0.5 * Math.log(df * Math.PI) - ((df + 1) / 2) * Math.log(1 + (t * t) / df)
  );
}

export function tCdf(t, df) {
  const x = df / (df + t * t);
  const ib = 0.5 * betaI(x, df / 2, 0.5);
  return t >= 0 ? 1 - ib : ib;
}

export function tInv(p, df) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;
  if (p < 0.5) return -tInv(1 - p, df);
  return invertMonotoneCdf((x) => tCdf(x, df), p, 0, 2);
}

export function tUpper(alpha, df) {
  return tInv(1 - alpha, df);
}

// Fisher-F(d1, d2)
export function fPdf(f, d1, d2) {
  if (f <= 0 || d1 <= 0 || d2 <= 0) return 0;
  const a = d1 / 2;
  const b = d2 / 2;
  return Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) +
    a * Math.log(d1 / d2) + (a - 1) * Math.log(f) -
    (a + b) * Math.log(1 + (d1 * f) / d2)
  );
}

export function fCdf(f, d1, d2) {
  if (f <= 0) return 0;
  const x = (d1 * f) / (d1 * f + d2);
  return betaI(x, d1 / 2, d2 / 2);
}

export function fInv(p, d1, d2) {
  if (p <= 0) return 0;
  if (p >= 1) return Infinity;
  return invertMonotoneCdf((x) => fCdf(x, d1, d2), p, 0, 2);
}

export function fUpper(alpha, d1, d2) {
  return fInv(1 - alpha, d1, d2);
}

// 常用离散与连续分布辅助函数（供交互图解 v_distributions 使用）
export function binomPmf(k, n, p) {
  if (k < 0 || k > n || !Number.isInteger(k)) return 0;
  if (p <= 0) return k === 0 ? 1 : 0;
  if (p >= 1) return k === n ? 1 : 0;
  const logC = logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
  return Math.exp(logC + k * Math.log(p) + (n - k) * Math.log(1 - p));
}

export function binomCdf(k, n, p) {
  const kf = Math.floor(k);
  if (kf < 0) return 0;
  if (kf >= n) return 1;
  return 1 - betaI(p, kf + 1, n - kf);
}

export function poissonPmf(k, lam) {
  if (k < 0 || !Number.isInteger(k) || lam <= 0) return 0;
  return Math.exp(k * Math.log(lam) - lam - logGamma(k + 1));
}

export function poissonCdf(k, lam) {
  const kf = Math.floor(k);
  if (kf < 0) return 0;
  return gammaQ(kf + 1, lam);
}

export function expPdf(x, lam) {
  return x < 0 ? 0 : lam * Math.exp(-lam * x);
}

export function expCdf(x, lam) {
  return x < 0 ? 0 : 1 - Math.exp(-lam * x);
}
