/**
 * Small, dependency-free numeric helpers shared by every analytics metric.
 * Everything here is pure: same input, same output, no clock, no database.
 */

export const round = (n: number, digits = 2): number => {
  if (!Number.isFinite(n)) return 0;
  const f = Math.pow(10, digits);
  return Math.round((n + Number.EPSILON) * f) / f;
};

export const sum = (xs: number[]): number => xs.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0);

export const mean = (xs: number[]): number => (xs.length ? sum(xs) / xs.length : 0);

export function stdDev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}

/** Sorted copy, ascending. */
export const sorted = (xs: number[]): number[] => [...xs].sort((a, b) => a - b);

/** Linear-interpolated quantile, p in [0,1]. */
export function quantile(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const a = sorted(xs);
  const pos = (a.length - 1) * Math.min(Math.max(p, 0), 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return a[lo];
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

export const median = (xs: number[]): number => quantile(xs, 0.5);

/** Percent change from prev to cur, as a percentage. null when there is no base to compare with. */
export function pctChange(cur: number, prev: number): number | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
  return round(((cur - prev) / Math.abs(prev)) * 100, 2);
}

export function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  return map;
}

export function sumBy<T>(rows: T[], value: (row: T) => number): number {
  return sum(rows.map((r) => Number(value(r)) || 0));
}

/** 'YYYY-MM-DD' from a Date or an ISO string, always in the value's own calendar day. */
export function dayKey(value: string | Date): string {
  if (typeof value === 'string') return value.slice(0, 10);
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, '0');
  const d = String(value.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return dayKey(d);
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${dayKey(from)}T00:00:00Z`);
  const b = Date.parse(`${dayKey(to)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

/** Monday-based ISO week key, e.g. 2026-W51. */
export function weekKey(day: string): string {
  const d = new Date(`${dayKey(day)}T00:00:00Z`);
  const target = new Date(d.valueOf());
  const dayNr = (d.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((target.valueOf() - firstThursday.valueOf()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export const monthKey = (day: string): string => dayKey(day).slice(0, 7);

/** Every calendar day from `from` to `to` inclusive, so a chart has no holes on quiet days. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = dayKey(from);
  const end = dayKey(to);
  let guard = 0;
  while (cur <= end && guard++ < 4000) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** Cumulative distribution function of the standard normal distribution. */
export function normalCdf(z: number): number {
  // Abramowitz & Stegun 26.2.17, error < 7.5e-8
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const cdf = 1 - (Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)) * poly;
  return z >= 0 ? cdf : 1 - cdf;
}

export interface LineFit {
  slope: number;
  intercept: number;
  r2: number;
  predict: (x: number) => number;
}

/** Ordinary least squares on one predictor, so a trend line can be explained in one sentence. */
export function linearFit(xs: number[], ys: number[]): LineFit {
  const n = Math.min(xs.length, ys.length);
  if (n === 0) return { slope: 0, intercept: 0, r2: 0, predict: () => 0 };
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slope * xs[i];
    ssTot += (ys[i] - my) ** 2;
    ssRes += (ys[i] - pred) ** 2;
  }
  return { slope, intercept, r2: ssTot === 0 ? 0 : 1 - ssRes / ssTot, predict: (x: number) => intercept + slope * x };
}

/** Pearson correlation, used to keep collinear model drivers out of the explanation. */
export function correlation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
}

/** Modified z-score (median based), robust to the outliers it is meant to find. */
export function robustZ(value: number, xs: number[]): number {
  const med = median(xs);
  const deviations = xs.map((x) => Math.abs(x - med));
  const mad = median(deviations);
  if (mad === 0) {
    const sd = stdDev(xs);
    return sd === 0 ? 0 : (value - med) / sd;
  }
  return (0.6745 * (value - med)) / mad;
}

export const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), hi);
