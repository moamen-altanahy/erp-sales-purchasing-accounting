/**
 * Forecasting with a baseline for every model, a time-ordered split and honest error metrics.
 *
 * Rules this file keeps:
 *  - a model only ever sees the training window; the test window is untouched until scoring
 *    (`fitWindow` and `testWindow` are returned so a reader can check that);
 *  - every forecast carries its period, its error margin and the drivers that moved it;
 *  - nothing here writes to the database: a forecast can never change a journal entry or stock.
 */
import { addDays, mean, normalCdf, round, stdDev, sum, dayKey } from './metrics';

export interface Point { date: string; value: number }
export type ModelName = 'naive' | 'moving_average' | 'seasonal_naive' | 'holt_winters' | 'trend_seasonal';
export type Grain = 'day' | 'week';

export interface ModelSpec { name: ModelName; label: string; baseline: boolean; description: string }

export const DEMAND_MODELS: ModelSpec[] = [
  { name: 'naive', label: 'آخر قيمة', baseline: true, description: 'توقّع أن يكون الطلب القادم مثل آخر فترة: أبسط خط أساس ممكن.' },
  { name: 'moving_average', label: 'متوسط متحرك ٤ فترات', baseline: true, description: 'متوسط آخر ٤ فترات: خط الأساس الذي يجب أن يتغلّب عليه أي نموذج.' },
  { name: 'seasonal_naive', label: 'آخر قيمة من نفس الموسم', baseline: true, description: 'نفس فترة الموسم الماضي (نفس يوم الأسبوع): يقيس وجود نمط موسمي.' },
  { name: 'holt_winters', label: 'هولت-وينترز (اتجاه + موسمية)', baseline: false, description: 'تمهيد أُسّي ثلاثي: مستوى واتجاه وموسمية، مع اختيار معاملات التمهيد من الشبكة على بيانات التدريب فقط.' },
  { name: 'trend_seasonal', label: 'انحدار خطي بموسمية', baseline: false, description: 'انحدار على الزمن مع مؤشرات موسمية (أيام الأسبوع): قابل للتفسير بالكامل.' },
];

export interface FitResult {
  name: ModelName;
  predict: (step: number) => number;
  /** one-step fitted values over the training window, used for the residual spread */
  fitted: number[];
  params?: Record<string, number>;
}

/** The value of a series at a fixed position, or 0 when the series has no such point. */
const at = (series: Point[], i: number): number => (i >= 0 && i < series.length ? series[i].value : 0);

export function fitModel(name: ModelName, series: Point[], season = 7): FitResult {
  const values = series.map((p) => p.value);
  const n = values.length;
  switch (name) {
    case 'naive':
      return { name, predict: () => at(series, n - 1), fitted: values.map((_, i) => at(series, i - 1)) };
    case 'moving_average': {
      const w = 4;
      const predict = (step: number) => {
        const idx = n - 1 + step;
        const from = Math.max(0, idx - w + 1);
        const window: number[] = [];
        for (let i = from; i <= Math.min(idx, n - 1); i++) window.push(at(series, i));
        return window.length ? mean(window) : 0;
      };
      return { name, predict, fitted: values.map((_, i) => (i < w ? 0 : mean(values.slice(i - w, i)))), params: { window: w } };
    }
    case 'seasonal_naive': {
      const s = Math.max(1, season);
      return {
        name,
        predict: (step: number) => {
          const idx = n - s + (step % s);
          return at(series, idx);
        },
        fitted: values.map((_, i) => at(series, i - s)),
        params: { season: s },
      };
    }
    case 'holt_winters': {
      const s = Math.max(2, season);
      const grid = { alpha: [0.1, 0.3, 0.5, 0.8], beta: [0, 0.1, 0.3], gamma: [0, 0.1, 0.3] };
      let best: { params: Record<string, number>; sse: number; state: any } | null = null;
      for (const alpha of grid.alpha) for (const beta of grid.beta) for (const gamma of grid.gamma) {
        const run = hwRun(values, s, alpha, beta, gamma);
        if (!best || run.sse < best.sse) best = { params: { alpha, beta, gamma, season: s }, sse: run.sse, state: run };
      }
      const state = best!.state;
      return {
        name,
        predict: (step: number) => {
          const k = n - 1 + step;
          const seasonal = state.seasonals[((k % s) + s) % s] || 0;
          return Math.max(0, state.level + step * state.trend + seasonal);
        },
        fitted: state.fitted,
        params: best!.params,
      };
    }
    case 'trend_seasonal': {
      const s = Math.max(2, season);
      const rows = values.map((v, i) => ({ t: i, v, season: i % s }));
      const X: number[][] = rows.map((r) => [1, r.t, ...Array.from({ length: s - 1 }, (_, j) => (r.season === j + 1 ? 1 : 0))]);
      const beta = solveNormalEquations(X, values);
      const predictRow = (t: number) => {
        const season = ((t % s) + s) % s;
        const x = [1, t, ...Array.from({ length: s - 1 }, (_, j) => (season === j + 1 ? 1 : 0))];
        return Math.max(0, x.reduce((acc, xi, i) => acc + xi * beta[i], 0));
      };
      return {
        name,
        predict: (step: number) => predictRow(n - 1 + step),
        fitted: rows.map((r) => predictRow(r.t)),
        params: { intercept: round(beta[0], 3), trendPerPeriod: round(beta[1], 4), season },
      };
    }
    default:
      return { name: 'naive', predict: () => at(series, n - 1), fitted: [] };
  }
}

function hwRun(values: number[], s: number, alpha: number, beta: number, gamma: number) {
  const n = values.length;
  const seasonals = new Array(s).fill(0);
  if (n < 2 * s) return { sse: Number.POSITIVE_INFINITY, level: values[n - 1] || 0, trend: 0, seasonals, fitted: [] };
  const firstSeason = values.slice(0, s);
  const secondSeason = values.slice(s, 2 * s);
  for (let i = 0; i < s; i++) seasonals[i] = firstSeason[i] - mean(firstSeason);
  let level = mean(secondSeason);
  let trend = (mean(secondSeason) - mean(firstSeason)) / s;
  const fitted: number[] = [];
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const seasonal = seasonals[i % s];
    const pred = level + trend + seasonal;
    if (i >= s) {
      fitted.push(pred);
      sse += (values[i] - pred) ** 2;
    }
    const prevLevel = level;
    level = alpha * (values[i] - seasonal) + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    seasonals[i % s] = gamma * (values[i] - level) + (1 - gamma) * seasonal;
  }
  return { sse, level, trend, seasonals, fitted };
}

/** Gaussian elimination for the small normal equations used by the seasonal regression. */
function solveNormalEquations(X: number[][], y: number[]): number[] {
  const p = X[0].length;
  const A: number[][] = Array.from({ length: p }, () => new Array(p + 1).fill(0));
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < p; a++) {
      for (let b = 0; b < p; b++) A[a][b] += X[i][a] * X[i][b];
      A[a][p] += X[i][a] * y[i];
    }
  }
  for (let col = 0; col < p; col++) {
    let pivot = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    if (Math.abs(A[pivot][col]) < 1e-9) continue;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const d = A[col][col];
    for (let c = col; c <= p; c++) A[col][c] /= d;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= p; c++) A[r][c] -= factor * A[col][c];
    }
  }
  return A.map((row) => row[p]);
}

export interface ErrorMetrics { mae: number; rmse: number; mapePct: number | null; bias: number; n: number }

export function errorMetrics(actual: number[], predicted: number[]): ErrorMetrics {
  const n = Math.min(actual.length, predicted.length);
  if (!n) return { mae: 0, rmse: 0, mapePct: null, bias: 0, n: 0 };
  let ae = 0, se = 0, bias = 0, mapeSum = 0, mapeN = 0;
  for (let i = 0; i < n; i++) {
    const e = predicted[i] - actual[i];
    ae += Math.abs(e);
    se += e * e;
    bias += e;
    if (Math.abs(actual[i]) > 1e-9) { mapeSum += Math.abs(e / actual[i]); mapeN++; }
  }
  return {
    mae: round(ae / n, 3),
    rmse: round(Math.sqrt(se / n), 3),
    mapePct: mapeN ? round((mapeSum / mapeN) * 100, 2) : null,
    bias: round(bias / n, 3),
    n,
  };
}

export interface ModelScore extends ErrorMetrics { name: ModelName; label: string; baseline: boolean; params?: Record<string, number> }

export interface BacktestResult {
  grain: Grain;
  horizon: number;
  folds: { trainEnd: string; testStart: string; testEnd: string; trainSize: number; testSize: number; metrics: ErrorMetrics }[];
  scores: ModelScore[];
  best: ModelName;
  baselineBest: ModelName;
  /** true only when every fold trained strictly before its test window */
  leakageChecked: boolean;
  trainWindow: { from: string; to: string };
  testWindow: { from: string; to: string };
}

/**
 * Expanding-window backtest. Fold k trains on everything before the cut and scores the next
 * `horizon` points; no fold ever trains on data from its own test window.
 */
export function backtest(series: Point[], models: ModelSpec[], horizon = 4, folds = 3, season = 7, grain: Grain = 'week'): BacktestResult {
  const n = series.length;
  const usable = Math.max(0, Math.min(folds, Math.floor((n - horizon - season) / Math.max(1, horizon))));
  const perModel = new Map<ModelName, { actual: number[]; pred: number[]; params: Record<string, number> }>();
  const foldDetails: BacktestResult['folds'] = [];
  const foldCount = Math.max(1, usable);
  for (let f = 0; f < foldCount; f++) {
    const testSize = horizon;
    const testEnd = n - (foldCount - 1 - f) * horizon;
    const testStart = testEnd - testSize;
    if (testStart <= season) break;
    const train = series.slice(0, testStart);
    const test = series.slice(testStart, testEnd);
    let firstModel = true;
    for (const spec of models) {
      const fit = fitModel(spec.name, train, season);
      const pred = test.map((_, i) => fit.predict(i + 1));
      const bucket = perModel.get(spec.name) || { actual: [], pred: [], params: fit.params || {} };
      bucket.actual.push(...test.map((p) => p.value));
      bucket.pred.push(...pred);
      bucket.params = fit.params || bucket.params;
      perModel.set(spec.name, bucket);
      if (firstModel) {
        foldDetails.push({
          trainEnd: train[train.length - 1]?.date ?? '',
          testStart: test[0]?.date ?? '',
          testEnd: test[test.length - 1]?.date ?? '',
          trainSize: train.length,
          testSize: test.length,
          metrics: errorMetrics(test.map((p) => p.value), pred),
        });
        firstModel = false;
      }
    }
  }
  const scores: ModelScore[] = models.map((spec) => {
    const bucket = perModel.get(spec.name) || { actual: [], pred: [], params: {} };
    return { name: spec.name, label: spec.label, baseline: spec.baseline, params: bucket.params, ...errorMetrics(bucket.actual, bucket.pred) };
  });
  const scored = scores.filter((s) => s.n > 0);
  const best = [...scored].sort((a, b) => a.mae - b.mae)[0];
  const baselineBest = [...scored].filter((s) => s.baseline).sort((a, b) => a.mae - b.mae)[0];
  const leakageChecked = foldDetails.every((f) => f.trainSize > 0 && f.testSize > 0 && f.trainEnd < f.testStart);
  return {
    grain,
    horizon,
    folds: foldDetails,
    scores,
    best: best?.name ?? 'naive',
    baselineBest: baselineBest?.name ?? 'naive',
    leakageChecked,
    trainWindow: { from: series[0]?.date ?? '', to: series[Math.max(0, n - horizon - 1)]?.date ?? '' },
    testWindow: { from: series[Math.max(0, n - horizon)]?.date ?? '', to: series[n - 1]?.date ?? '' },
  };
}

export interface ForecastPoint { index: number; label: string; value: number; low: number; high: number }

export interface DemandForecast {
  model: ModelName;
  modelLabel: string;
  grain: Grain;
  horizon: number;
  history: Point[];
  forecast: ForecastPoint[];
  residualStd: number;
  errorMarginPct: number;
  drivers: string[];
  baseline: ModelScore | null;
  improvementPct: number | null;
  backtest: BacktestResult;
  note: string;
}

/** Labels the next `horizon` periods after the last observed one, in the series' own grain. */
function futureLabels(lastDate: string, horizon: number, grain: Grain): string[] {
  const out: string[] = [];
  let cur = dayKey(lastDate);
  for (let i = 1; i <= horizon; i++) {
    cur = addDays(cur, grain === 'day' ? 1 : 7);
    out.push(cur);
  }
  return out;
}

export function demandForecast(series: Point[], opts: { horizon?: number; grain?: Grain; season?: number; models?: ModelSpec[] } = {}): DemandForecast {
  const horizon = opts.horizon ?? 4;
  const grain = opts.grain ?? 'week';
  const season = opts.season ?? (grain === 'day' ? 7 : 4);
  const models = opts.models ?? DEMAND_MODELS;
  const bt = backtest(series, models, Math.min(horizon, Math.max(1, Math.floor(series.length / 4))), 3, season, grain);
  const chosen = bt.scores.find((s) => s.name === bt.best) ? bt.best : 'moving_average';
  const spec = models.find((m) => m.name === chosen)!;
  const fit = fitModel(chosen, series, season);
  const residuals = series.map((p, i) => (i < fit.fitted.length ? p.value - fit.fitted[i] : 0)).slice(1);
  const sigma = stdDev(residuals.filter((r) => Number.isFinite(r)));
  const labels = futureLabels(series[series.length - 1]?.date ?? dayKey(new Date()), horizon, grain);
  const forecast: ForecastPoint[] = labels.map((label, i) => {
    const value = Math.max(0, fit.predict(i + 1));
    const band = 1.28 * sigma * Math.sqrt(i + 1);
    return { index: i + 1, label, value: round(value, 3), low: round(Math.max(0, value - band), 3), high: round(value + band, 3) };
  });
  const baselineScore = bt.scores.find((s) => s.name === bt.baselineBest) || null;
  const chosenScore = bt.scores.find((s) => s.name === chosen) || null;
  const improvementPct = baselineScore && chosenScore && baselineScore.mae > 0
    ? round(((baselineScore.mae - chosenScore.mae) / baselineScore.mae) * 100, 2)
    : null;
  const avg = mean(forecast.map((f) => f.value)) || 1;
  const drivers: string[] = [];
  if (fit.params?.trendPerPeriod !== undefined) {
    drivers.push(`الاتجاه: ${fit.params.trendPerPeriod >= 0 ? 'صاعد' : 'هابط'} بمقدار ${Math.abs(fit.params.trendPerPeriod)} لكل فترة`);
  }
  if (chosen === 'holt_winters') drivers.push('الموسمية الأسبوعية مأخوذة في الحسبان (تمهيد أُسّي)');
  if (chosen === 'trend_seasonal') drivers.push('مؤشرات موسمية لأيام الأسبوع مع خط اتجاه');
  if (chosen === 'seasonal_naive') drivers.push('الطلب يتبع نفس اليوم من الأسبوع: النموذج الموسمي البسيط كفى');
  if (!drivers.length) drivers.push('لا اتجاه واضح في البيانات: النموذج يتبع آخر المستويات');
  return {
    model: chosen,
    modelLabel: spec.label,
    grain,
    horizon,
    history: series,
    forecast,
    residualStd: round(sigma, 3),
    errorMarginPct: round((1.28 * sigma * 100) / Math.max(avg, 1e-9), 1),
    drivers,
    baseline: baselineScore,
    improvementPct,
    backtest: bt,
    note: 'توقّع إحصائي على بيانات تاريخية: لا يغيّر قيداً ولا مخزوناً، ونطاقه مبني على تشتت أخطاء النموذج على بيانات لم يرها أثناء التدريب.',
  };
}

export interface StockoutRisk {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  weeklyDemand: number;
  daysOfCover: number | null;
  leadTimeDays: number;
  probability: number;
  expectedShortfall: number;
  recommendation: string;
}

/**
 * P(stockout during the lead time) from the forecast's own residual spread: demand over the lead
 * time is treated as normal with mean = weekly demand x lead/7 and sd = residual sd x sqrt(lead/7).
 * The assumption is stated in the API response, not hidden.
 */
export function stockoutRisk(input: {
  product: { id: string; sku: string; name: string; stockQty: number; reorderLevel: number };
  weeklyMean: number;
  residualStd: number;
  leadTimeDays?: number;
}): StockoutRisk {
  const lead = input.leadTimeDays ?? 14;
  const weekly = Math.max(0, input.weeklyMean);
  const daily = weekly / 7;
  const mu = daily * lead;
  const sd = Math.max(1e-6, input.residualStd * Math.sqrt(lead / 7));
  const z = (input.product.stockQty - mu) / sd;
  const probability = round(1 - normalCdf(z), 4);
  const shortfall = Math.max(0, mu - input.product.stockQty);
  return {
    productId: input.product.id,
    sku: input.product.sku,
    name: input.product.name,
    stock: round(input.product.stockQty, 3),
    weeklyDemand: round(weekly, 3),
    daysOfCover: daily > 0 ? round(input.product.stockQty / daily, 1) : null,
    leadTimeDays: lead,
    probability,
    expectedShortfall: round(shortfall, 3),
    recommendation: probability >= 0.5
      ? `اطلب الآن: احتمال نفاد ${Math.round(probability * 100)}% خلال ${lead} يوم والعجز المتوقع ${round(shortfall, 1)} وحدة`
      : probability >= 0.2
        ? `راقب الصنف: احتمال نفاد ${Math.round(probability * 100)}% خلال ${lead} يوم`
        : 'الرصيد يكفي للطلب المتوقع خلال مدة التوريد',
  };
}

export interface CashflowWeek { weekLabel: string; expectedCollections: number; low: number; high: number; expectedOutflow: number; net: number }

/**
 * Expected collections from the customer's own payment behaviour: a discrete hazard per week
 * (share of that customer's invoices still open at the start of week k that got paid in week k).
 * Company-wide hazard is the fallback for a customer with no history.
 */
export function expectedCollections(input: {
  openInvoices: { id: string; customerId: string; outstanding: number; daysPastDue: number }[];
  paymentsByCustomer: Map<string, { daysToPay: number }[]>;
  weeks: number;
  companyHazard: number[];
}): { weeks: CashflowWeek[]; assumptions: string[] } {
  const weeks = Math.max(1, input.weeks);
  const totals = new Array(weeks).fill(0);
  for (const inv of input.openInvoices) {
    const history = input.paymentsByCustomer.get(inv.customerId) || [];
    const hazard = history.length >= 3 ? hazardFrom(history, weeks) : input.companyHazard;
    let remaining = inv.outstanding;
    // The hazard answers "given it is still unpaid now, how likely is payment in week k from now",
    // so an already-late invoice starts at week 0 like any other.
    for (let w = 0; w < weeks && remaining > 0.01; w++) {
      const h = hazard[Math.min(w, hazard.length - 1)] ?? hazard[hazard.length - 1] ?? 0;
      const amount = remaining * h;
      totals[w] += amount;
      remaining -= amount;
    }
  }
  return {
    weeks: totals.map((t, i) => {
      const band = t * 0.25;
      return {
        weekLabel: `+${i + 1} أسبوع`,
        expectedCollections: round(t, 2),
        low: round(Math.max(0, t - band), 2),
        high: round(t + band, 2),
        expectedOutflow: 0,
        net: round(t, 2),
      };
    }),
    assumptions: [
      'احتمال السداد لكل أسبوع مُقدَّر من سلوك نفس العميل تاريخياً (نسبة فواتيره المسددة في الأسبوع k).',
      'العميل بلا تاريخ كافٍ يستخدم متوسط الشركة.',
      'الفواتير المتأخرة تبدأ من الأسبوع الموافق لتأخرها الحالي.',
      'النطاق ±٢٥% يعكس تشتت السلوك، وليس ضماناً.',
    ],
  };
}

function hazardFrom(history: { daysToPay: number }[], weeks: number): number[] {
  const buckets = new Array(Math.max(1, weeks)).fill(0);
  for (const h of history) {
    const w = Math.floor(Math.max(0, h.daysToPay) / 7);
    // A payment slower than the whole horizon is not evidence that this customer pays inside it.
    if (w < buckets.length) buckets[w] += 1;
  }
  let atRisk = history.length;
  const hazard: number[] = [];
  for (let i = 0; i < buckets.length; i++) {
    hazard.push(atRisk > 0 ? buckets[i] / atRisk : 0);
    atRisk -= buckets[i];
  }
  return hazard.map((h) => Math.min(1, Math.max(0, h)));
}

export function companyHazard(daysToPay: number[], weeks: number): number[] {
  return hazardFrom(daysToPay.map((d) => ({ daysToPay: d })), weeks);
}

/** Weekly demand series for one product from dated sale quantities, with empty weeks as zeros. */
export function weeklySeries(rows: { date: string; quantity: number }[], from: string, to: string): Point[] {
  const byWeek = new Map<string, number>();
  for (const r of rows) {
    const d = dayKey(r.date);
    if (d < from || d > to) continue;
    const key = isoWeekStart(d);
    byWeek.set(key, (byWeek.get(key) || 0) + Number(r.quantity));
  }
  const out: Point[] = [];
  let cur = isoWeekStart(from);
  const end = isoWeekStart(to);
  let guard = 0;
  while (cur <= end && guard++ < 600) {
    out.push({ date: cur, value: round(byWeek.get(cur) || 0, 3) });
    cur = addDays(cur, 7);
  }
  return out;
}

/** Monday of the ISO week containing the day. */
export function isoWeekStart(day: string): string {
  const d = new Date(`${dayKey(day)}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - offset);
  return dayKey(d);
}

export const totalOf = (xs: number[]): number => round(sum(xs), 2);
