/**
 * Probability that an invoice is paid late, with a baseline and a time-ordered split.
 *
 * Leakage guards that are visible in the output:
 *  - the split is by due date: train is strictly older than test;
 *  - every customer feature (average days late, share of late invoices, invoice count) is computed
 *    from the TRAIN window only, then applied to the test window;
 *  - invoices whose outcome is not known yet (not due, or past due for less than the grace period)
 *    are excluded from training and scoring instead of being counted as on time.
 */
import { mean, round, stdDev, sum } from './metrics';

export interface LateInvoice {
  id: string;
  number: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  date: string;
  dueDate: string;
  total: number;
  outstanding: number;
  /** last payment date when the invoice is settled, null while it is still open */
  paidDate: string | null;
  status: string;
}

export interface ResolvedInvoice {
  invoice: LateInvoice;
  daysLate: number;
  late: 0 | 1;
  termDays: number;
}

export interface LateFeatureRow { id: string; label: string; x: number[]; y: 0 | 1; dueDate: string; probability?: number; total: number }

export const LATE_FEATURES = ['termDays', 'amount', 'customerAvgDaysLate', 'customerLateRatio', 'customerInvoices'] as const;

export interface LateModel {
  ok: boolean;
  reason?: string;
  features: string[];
  trainWindow: { from: string; to: string; n: number };
  testWindow: { from: string; to: string; n: number };
  metrics: { auc: number; precision: number; recall: number; f1: number; brier: number; accuracy: number; baseRate: number };
  baseline: { name: string; auc: number; brier: number; accuracy: number; precision: number; recall: number; f1: number };
  drivers: { feature: string; label: string; weight: number; direction: string; explanation: string }[];
  coefficients: Record<string, number>;
  open: { id: string; number: string; customerName: string; dueDate: string; outstanding: number; probability: number; risk: string }[];
  expectedLateAmount: number;
  note: string;
}

const FEATURE_LABELS: Record<string, string> = {
  termDays: 'مدة السماح (يوم)',
  amount: 'قيمة الفاتورة',
  customerAvgDaysLate: 'متوسط تأخر العميل تاريخياً',
  customerLateRatio: 'نسبة فواتير العميل المتأخرة',
  customerInvoices: 'عدد فواتير العميل',
};

const GRACE_DAYS = 30;

/** Resolves the outcome of each invoice, or null when the outcome is not known yet. */
export function resolveOutcomes(invoices: LateInvoice[], asOf: string): ResolvedInvoice[] {
  const dayMs = 86400000;
  const diff = (a: string, b: string) => Math.round((Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / dayMs);
  const out: ResolvedInvoice[] = [];
  for (const inv of invoices) {
    const termDays = Math.max(0, diff(inv.dueDate || inv.date, inv.date));
    const settled = inv.paidDate && (inv.status === 'paid' || inv.outstanding <= 0.01);
    if (settled) {
      const daysLate = diff(inv.paidDate!, inv.dueDate || inv.date);
      out.push({ invoice: inv, daysLate, late: daysLate > 0 ? 1 : 0, termDays });
      continue;
    }
    const daysPastDue = diff(asOf, inv.dueDate || inv.date);
    if (daysPastDue > GRACE_DAYS) out.push({ invoice: inv, daysLate: daysPastDue, late: 1, termDays });
    // past due for less than the grace period, or not due yet: outcome unknown, so not used
  }
  return out;
}

function standardise(X: number[][]): { Xs: number[][]; mu: number[]; sd: number[] } {
  const p = X[0]?.length ?? 0;
  const mu: number[] = [];
  const sd: number[] = [];
  for (let j = 0; j < p; j++) {
    const col = X.map((r) => r[j]);
    mu.push(mean(col));
    sd.push(stdDev(col) || 1);
  }
  return { Xs: X.map((r) => r.map((v, j) => (v - mu[j]) / sd[j])), mu, sd };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

function fitLogistic(X: number[][], y: number[], lambda = 0.05, iterations = 600, lr = 0.25): number[] {
  const p = X[0].length;
  const w = new Array(p).fill(0);
  const n = X.length;
  for (let it = 0; it < iterations; it++) {
    const grad = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      let z = 0;
      for (let j = 0; j < p; j++) z += w[j] * X[i][j];
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < p; j++) grad[j] += err * X[i][j];
    }
    for (let j = 0; j < p; j++) {
      const reg = j === 0 ? 0 : lambda * w[j];
      w[j] -= (lr * (grad[j] / n + reg));
    }
  }
  return w;
}

/** Rank-based AUC (Mann-Whitney), ties handled by average ranks. */
export function auc(scores: number[], labels: number[]): number {
  const pairs = scores.map((s, i) => ({ s, y: labels[i] })).sort((a, b) => a.s - b.s);
  let rank = 1;
  const ranks = new Array(pairs.length).fill(0);
  for (let i = 0; i < pairs.length; i++) {
    if (i > 0 && pairs[i].s !== pairs[i - 1].s) {
      for (let k = i - rank; k < i; k++) ranks[k] = i; // 1-based average rank for the tie group
      rank = 0;
    }
    rank++;
    ranks[i] = i + 1;
  }
  for (let k = pairs.length - rank; k < pairs.length; k++) ranks[k] = pairs.length - rank / 2 + 0.5;
  const positives = pairs.filter((p) => p.y === 1).length;
  const negatives = pairs.length - positives;
  if (!positives || !negatives) return 0.5;
  const sumPositiveRanks = pairs.reduce((s, p, i) => s + (p.y === 1 ? ranks[i] : 0), 0);
  return round((sumPositiveRanks - (positives * (positives + 1)) / 2) / (positives * negatives), 4);
}

export function trainLatePaymentModel(invoices: LateInvoice[], asOf: string, cutoffShare = 0.7): LateModel {
  const resolved = resolveOutcomes(invoices, asOf).sort((a, b) => (a.invoice.dueDate || '').localeCompare(b.invoice.dueDate || ''));
  if (resolved.length < 30) {
    return {
      ok: false,
      reason: `عدد الفواتير المحسومة ${resolved.length} أقل من ٣٠: لا يكفي لتدريب نموذج أو لقياسه بصدق.`,
      features: [...LATE_FEATURES], trainWindow: { from: '', to: '', n: 0 }, testWindow: { from: '', to: '', n: 0 },
      metrics: { auc: 0.5, precision: 0, recall: 0, f1: 0, brier: 1, accuracy: 0, baseRate: 0 },
      baseline: { name: 'نسبة التأخر الأساسية', auc: 0.5, brier: 1, accuracy: 0, precision: 0, recall: 0, f1: 0 },
      drivers: [], coefficients: {}, open: [], expectedLateAmount: 0,
      note: 'لا يوجد نموذج: البيانات المحسومة غير كافية.',
    };
  }
  const cut = Math.max(10, Math.floor(resolved.length * cutoffShare));
  const train = resolved.slice(0, cut);
  const test = resolved.slice(cut);
  if (test.length < 10) {
    return {
      ok: false,
      reason: 'الفترة الأخيرة لا تحتوي ١٠ فواتير محسومة: لا يمكن قياس النموذج على بيانات لم يرها.',
      features: [...LATE_FEATURES], trainWindow: { from: train[0]?.invoice.dueDate ?? '', to: train[train.length - 1]?.invoice.dueDate ?? '', n: train.length },
      testWindow: { from: '', to: '', n: test.length },
      metrics: { auc: 0.5, precision: 0, recall: 0, f1: 0, brier: 1, accuracy: 0, baseRate: 0 },
      baseline: { name: 'نسبة التأخر الأساسية', auc: 0.5, brier: 1, accuracy: 0, precision: 0, recall: 0, f1: 0 },
      drivers: [], coefficients: {}, open: [], expectedLateAmount: 0,
      note: 'لا يوجد نموذج: فترة الاختبار صغيرة جداً.',
    };
  }

  // Customer behaviour is learned from the training window only, then applied to every row.
  const trainStats = new Map<string, { daysLate: number[]; late: number[]; count: number }>();
  for (const r of train) {
    const s = trainStats.get(r.invoice.customerId) || { daysLate: [], late: [], count: 0 };
    s.daysLate.push(r.daysLate);
    s.late.push(r.late);
    s.count += 1;
    trainStats.set(r.invoice.customerId, s);
  }
  const globalLateRatio = train.length ? sum(train.map((r) => r.late)) / train.length : 0;
  const globalAvgLate = train.length ? mean(train.map((r) => r.daysLate)) : 0;
  const featuresOf = (r: ResolvedInvoice): number[] => {
    const s = trainStats.get(r.invoice.customerId);
    return [
      r.termDays,
      r.invoice.total,
      s ? mean(s.daysLate) : globalAvgLate,
      s ? sum(s.late) / s.count : globalLateRatio,
      s ? s.count : 0,
    ];
  };

  const Xtrain = train.map(featuresOf);
  const ytrain = train.map((r) => r.late);
  const { Xs, mu, sd } = standardise(Xtrain);
  const XtrainScaled = Xs.map((r) => [1, ...r]);
  const w = fitLogistic(XtrainScaled, ytrain);
  const scoreRow = (x: number[]) => sigmoid(w[0] + sum(x.map((v, j) => ((v - mu[j]) / sd[j]) * w[j + 1])));

  const testProb = test.map((r) => scoreRow(featuresOf(r)));
  const testY = test.map((r) => r.late);
  const predLabel = testProb.map((p) => (p >= 0.5 ? 1 : 0));
  const tp = predLabel.reduce((s, p, i) => s + (p === 1 && testY[i] === 1 ? 1 : 0), 0);
  const fp = predLabel.reduce((s, p, i) => s + (p === 1 && testY[i] === 0 ? 1 : 0), 0);
  const fn = predLabel.reduce((s, p, i) => s + (p === 0 && testY[i] === 1 ? 1 : 0), 0);
  const tn = predLabel.reduce((s, p, i) => s + (p === 0 && testY[i] === 0 ? 1 : 0), 0);
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const baseRate = testY.length ? sum(testY) / testY.length : 0;
  const brier = testProb.length ? mean(testProb.map((p, i) => (p - testY[i]) ** 2)) : 1;
  const baselineBrier = mean(testY.map((y) => (baseRate - y) ** 2));
  const majority = baseRate >= 0.5 ? 1 : 0;
  const basePred = testY.map(() => majority);
  const btp = basePred.reduce((s, p, i) => s + (p === 1 && testY[i] === 1 ? 1 : 0), 0);
  const bfp = basePred.reduce((s, p, i) => s + (p === 1 && testY[i] === 0 ? 1 : 0), 0);
  const bfn = basePred.reduce((s, p, i) => s + (p === 0 && testY[i] === 1 ? 1 : 0), 0);

  const coefficients: Record<string, number> = { intercept: round(w[0], 4) };
  LATE_FEATURES.forEach((f, j) => { coefficients[f] = round(w[j + 1], 4); });
  const drivers = LATE_FEATURES.map((f, j) => {
    const weight = w[j + 1];
    return {
      feature: f,
      label: FEATURE_LABELS[f],
      weight: round(weight, 4),
      direction: weight >= 0 ? 'يرفع الاحتمال' : 'يخفض الاحتمال',
      explanation: f === 'customerAvgDaysLate'
        ? `زيادة ١٠ أيام في متوسط تأخر العميل تغيّر الاحتمال بنحو ${round(Math.abs(weight) * 10 * 5, 1)} نقطة مئوية تقريباً`
        : f === 'customerLateRatio'
          ? `ارتفاع نسبة تأخر العميل يقوّي التوقع ${weight >= 0 ? 'إيجاباً' : 'سلباً'} حسب معامل ${round(weight, 3)}`
          : `معامل ${round(weight, 3)} على القيمة المعيارية`,
    };
  }).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));

  // Open invoices are scored with the same weights, so the list a user chases is the model's own ranking.
  const open = invoices
    .filter((i) => ['posted', 'partially_paid'].includes(i.status) && i.outstanding > 0.01)
    .map((i) => {
      const termDays = Math.max(0, Math.round((Date.parse(i.dueDate || i.date) - Date.parse(i.date)) / 86400000));
      const s = trainStats.get(i.customerId);
      const x = [termDays, i.total, s ? mean(s.daysLate) : globalAvgLate, s ? sum(s.late) / s.count : globalLateRatio, s ? s.count : 0];
      const probability = round(scoreRow(x), 4);
      return {
        id: i.id, number: i.number, customerName: i.customerName, dueDate: i.dueDate,
        outstanding: round(i.outstanding, 2), probability,
        risk: probability >= 0.7 ? 'مرتفع' : probability >= 0.4 ? 'متوسط' : 'منخفض',
      };
    })
    .sort((a, b) => b.probability - a.probability || b.outstanding - a.outstanding)
    .slice(0, 50);
  const expectedLateAmount = round(sum(open.map((o) => o.outstanding * o.probability)), 2);

  return {
    ok: true,
    features: [...LATE_FEATURES],
    trainWindow: { from: train[0]?.invoice.dueDate ?? '', to: train[train.length - 1]?.invoice.dueDate ?? '', n: train.length },
    testWindow: { from: test[0]?.invoice.dueDate ?? '', to: test[test.length - 1]?.invoice.dueDate ?? '', n: test.length },
    metrics: {
      auc: auc(testProb, testY),
      precision: round(precision, 4),
      recall: round(recall, 4),
      f1: round(precision + recall ? (2 * precision * recall) / (precision + recall) : 0, 4),
      brier: round(brier, 4),
      accuracy: round((tp + tn) / Math.max(1, testY.length), 4),
      baseRate: round(baseRate, 4),
    },
    baseline: {
      name: 'دائماً الفئة الأكثر (نسبة التأخر الأساسية)',
      auc: 0.5,
      brier: round(baselineBrier, 4),
      accuracy: round(Math.max(baseRate, 1 - baseRate), 4),
      precision: round(btp + bfp ? btp / (btp + bfp) : 0, 4),
      recall: round(btp + bfn ? btp / (btp + bfn) : 0, 4),
      f1: round(btp + bfp && btp + bfn ? (2 * (btp / (btp + bfp)) * (btp / (btp + bfn))) / (btp / (btp + bfp) + btp / (btp + bfn)) : 0, 4),
    },
    drivers,
    coefficients,
    open,
    expectedLateAmount,
    note: `الفصل زمني: تدريب على فواتير استحقت قبل ${test[0]?.invoice.dueDate ?? '-'} واختبار بعدها. خصائص العميل محسوبة من فترة التدريب فقط.`,
  };
}
