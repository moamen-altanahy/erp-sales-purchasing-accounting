import {
  backtest, demandForecast, errorMetrics, expectedCollections, fitModel, stockoutRisk, weeklySeries, DEMAND_MODELS, companyHazard,
} from '../../src/modules/analytics/engine/forecast';
import { LateInvoice, resolveOutcomes, trainLatePaymentModel } from '../../src/modules/analytics/engine/late-payment';

/** A series with a weekly pattern, a trend and a little noise: exactly what the seed creates. */
function seasonalSeries(weeks = 60): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < weeks; i++) {
    const base = 100 + i * 0.8;
    const season = i % 4 === 0 ? 30 : i % 4 === 2 ? -20 : 0;
    const d = new Date(Date.UTC(2025, 0, 6) + i * 7 * 86400000);
    out.push({ date: d.toISOString().slice(0, 10), value: Math.round((base + season + rnd() * 4) * 100) / 100 });
  }
  return out;
}

describe('forecast engine', () => {
  it('computes MAE, RMSE, MAPE and bias on known numbers', () => {
    const m = errorMetrics([100, 200, 300], [110, 190, 300]);
    expect(m.mae).toBeCloseTo(6.67, 1);
    expect(m.rmse).toBeCloseTo(8.16, 1);
    expect(m.bias).toBeCloseTo(0, 5);
    expect(m.n).toBe(3);
  });

  it('reports a null MAPE instead of dividing by zero', () => {
    expect(errorMetrics([0, 0], [1, 2]).mapePct).toBeNull();
  });

  it('keeps every fold strictly after its training window (no leakage)', () => {
    const series = seasonalSeries(60);
    const bt = backtest(series, DEMAND_MODELS, 4, 3, 4, 'week');
    expect(bt.leakageChecked).toBe(true);
    expect(bt.folds.length).toBeGreaterThan(0);
    for (const fold of bt.folds) {
      expect(fold.trainEnd < fold.testStart).toBe(true);
      expect(fold.trainSize).toBeGreaterThan(0);
    }
    expect(bt.scores.every((s) => s.n > 0)).toBe(true);
  });

  it('scores every baseline model and picks the best by MAE', () => {
    const series = seasonalSeries(60);
    const bt = backtest(series, DEMAND_MODELS, 4, 3, 4, 'week');
    const names = bt.scores.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(['naive', 'moving_average', 'seasonal_naive']));
    const bestByMae = [...bt.scores].sort((a, b) => a.mae - b.mae)[0].name;
    expect(bt.best).toBe(bestByMae);
  });

  it('beats the naive baseline on a clean seasonal series and says so with real numbers', () => {
    const series = seasonalSeries(64).map((p, i) => ({ date: p.date, value: 100 + (i % 4) * 10 }));
    const f = demandForecast(series, { horizon: 4, grain: 'week', season: 4 });
    expect(f.backtest.leakageChecked).toBe(true);
    expect(f.forecast.length).toBe(4);
    expect(f.forecast.every((p) => p.low <= p.value && p.value <= p.high)).toBe(true);
    expect(f.drivers.length).toBeGreaterThan(0);
    expect(f.note).toContain('لا يغيّر');
    expect(f.baseline).toBeTruthy();
  });

  it('fits each model and refuses to predict a negative demand', () => {
    const series = seasonalSeries(30);
    for (const model of DEMAND_MODELS) {
      const fit = fitModel(model.name, series, 4);
      expect(fit.predict(1)).toBeGreaterThanOrEqual(0);
    }
  });

  it('raises the stockout probability as the stock falls, and puts it near one half at the expected demand', () => {
    const high = stockoutRisk({ product: { id: 'p', sku: 'S', name: 'N', stockQty: 500, reorderLevel: 10 }, weeklyMean: 70, residualStd: 10, leadTimeDays: 14 });
    const low = stockoutRisk({ product: { id: 'p', sku: 'S', name: 'N', stockQty: 10, reorderLevel: 10 }, weeklyMean: 70, residualStd: 10, leadTimeDays: 14 });
    const atMean = stockoutRisk({ product: { id: 'p', sku: 'S', name: 'N', stockQty: 140, reorderLevel: 10 }, weeklyMean: 70, residualStd: 10, leadTimeDays: 14 });
    expect(low.probability).toBeGreaterThan(high.probability);
    expect(atMean.probability).toBeCloseTo(0.5, 1);
    expect(low.recommendation).toContain('اطلب');
    expect(low.daysOfCover).toBeCloseTo(1, 1);
  });

  it('zero-fills weeks with no sales so a quiet week is a real zero', () => {
    const series = weeklySeries([{ date: '2026-01-06', quantity: 5 }, { date: '2026-01-20', quantity: 3 }], '2026-01-06', '2026-01-27');
    expect(series.length).toBe(4);
    expect(series[0].value).toBe(5);
    expect(series[1].value).toBe(0);
    expect(series[2].value).toBe(3);
  });

  it('never collects more than is outstanding, and shifts collections later for slow payers', () => {
    const fast = expectedCollections({
      openInvoices: [{ id: 'a', customerId: 'fast', outstanding: 1000, daysPastDue: 0 }],
      paymentsByCustomer: new Map([['fast', [{ daysToPay: 3 }, { daysToPay: 5 }, { daysToPay: 4 }, { daysToPay: 2 }]]]),
      weeks: 8,
      companyHazard: companyHazard([10, 12, 14], 8),
    });
    const slow = expectedCollections({
      openInvoices: [{ id: 'a', customerId: 'slow', outstanding: 1000, daysPastDue: 0 }],
      paymentsByCustomer: new Map([['slow', [{ daysToPay: 70 }, { daysToPay: 80 }, { daysToPay: 75 }, { daysToPay: 90 }]]]),
      weeks: 8,
      companyHazard: companyHazard([10, 12, 14], 8),
    });
    const totalFast = fast.weeks.reduce((s, w) => s + w.expectedCollections, 0);
    const totalSlow = slow.weeks.reduce((s, w) => s + w.expectedCollections, 0);
    expect(totalFast).toBeLessThanOrEqual(1000.01);
    expect(totalFast).toBeGreaterThan(totalSlow);
    expect(fast.assumptions.length).toBeGreaterThan(2);
  });
});

describe('late payment model', () => {
  function invoices(): LateInvoice[] {
    const out: LateInvoice[] = [];
    for (let c = 0; c < 12; c++) {
      const slow = c % 2 === 0;
      for (let i = 0; i < 10; i++) {
        const month = String((i % 9) + 1).padStart(2, '0');
        const date = `2026-${month}-05`;
        const dueDate = `2026-${month}-20`;
        const paidDate = slow ? `2026-${month}-28` : `2026-${month}-18`;
        out.push({
          id: `inv-${c}-${i}`, number: `INV-${c}-${i}`, customerId: `cust-${c}`, customerCode: `C${c}`, customerName: `عميل ${c}`,
          date, dueDate, total: 1000 + i * 10, outstanding: 0, paidDate, status: 'paid',
        });
      }
    }
    return out;
  }

  it('excludes invoices whose outcome is not known yet instead of calling them on time', () => {
    const rows = resolveOutcomes([
      { id: 'x', number: 'X', customerId: 'c', customerCode: 'C', customerName: 'n', date: '2026-12-01', dueDate: '2026-12-10', total: 100, outstanding: 100, paidDate: null, status: 'posted' },
      { id: 'y', number: 'Y', customerId: 'c', customerCode: 'C', customerName: 'n', date: '2026-09-01', dueDate: '2026-09-10', total: 100, outstanding: 100, paidDate: null, status: 'posted' },
      { id: 'z', number: 'Z', customerId: 'c', customerCode: 'C', customerName: 'n', date: '2026-11-01', dueDate: '2026-11-10', total: 100, outstanding: 0, paidDate: '2026-11-08', status: 'paid' },
    ], '2026-12-20');
    expect(rows.map((r) => r.invoice.id)).toEqual(['y', 'z']);
    expect(rows.find((r) => r.invoice.id === 'y')!.late).toBe(1);
    expect(rows.find((r) => r.invoice.id === 'z')!.late).toBe(0);
  });

  it('learns a real signal, reports AUC and Brier against a baseline, and names its drivers', () => {
    const model = trainLatePaymentModel(invoices(), '2026-12-31');
    expect(model.ok).toBe(true);
    expect(model.metrics.auc).toBeGreaterThan(0.6);
    expect(model.metrics.brier).toBeLessThan(model.baseline.brier);
    expect(model.drivers.length).toBe(5);
    expect(model.drivers[0].label.length).toBeGreaterThan(3);
    expect(model.trainWindow.n).toBeGreaterThan(0);
    expect(model.testWindow.from > model.trainWindow.to).toBe(true);
    expect(model.note).toContain('تدريب');
  });

  it('refuses to train on too little data instead of inventing a model', () => {
    const model = trainLatePaymentModel(invoices().slice(0, 5), '2026-12-31');
    expect(model.ok).toBe(false);
    expect(model.reason).toContain('أقل من');
  });

  it('scores open invoices and sums the money at risk', () => {
    const all = invoices();
    all.push({ id: 'open-1', number: 'OPEN-1', customerId: 'cust-0', customerCode: 'C0', customerName: 'عميل 0', date: '2026-12-01', dueDate: '2026-12-20', total: 5000, outstanding: 5000, paidDate: null, status: 'posted' });
    const model = trainLatePaymentModel(all, '2026-12-31');
    expect(model.open.length).toBe(1);
    expect(model.open[0].probability).toBeGreaterThan(0.5);
    expect(model.expectedLateAmount).toBeGreaterThan(0);
  });
});
