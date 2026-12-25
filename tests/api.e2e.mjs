// End-to-end API tests. Run against a LIVE API (real Postgres + Redis):  API=http://localhost:3000/api node tests/api.e2e.mjs
const API = process.env.API || 'http://localhost:3000/api';
let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}
async function call(method, path, token, body, headers = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, body: json, data: json?.data };
}
const login = async (email, password = 'Admin@123') => {
  const r = await call('POST', '/auth/login', null, { email, password });
  return { token: r.data?.accessToken, user: r.data?.user, status: r.status };
};
const today = new Date().toISOString().slice(0, 10);
const money = (n) => Math.round(n * 100) / 100;
const tb = async (t) => (await call('GET', '/accounting/trial-balance', t)).data;

async function main() {
  console.log('== 1. Authentication');
  const bad = await login('nile.manager@erp.local', 'wrongpass');
  ok(bad.status === 401, 'wrong password rejected (401)', bad.status);
  ok((await call('GET', '/customers', null)).status === 401, 'no token rejected (401)');
  const nile = await login('nile.manager@erp.local');
  const alex = await login('alex.manager@erp.local');
  const sales = await login('nile.sales@erp.local');
  const acct = await login('nile.accountant@erp.local');
  ok(!!nile.token && !!alex.token && !!sales.token && !!acct.token, 'logins for manager/sales/accountant of both companies');

  console.log('== 2. Permissions (RBAC)');
  ok((await call('GET', '/users', sales.token)).status === 403, 'sales rep cannot list users (403)');
  ok((await call('GET', '/accounting/entries', sales.token)).status === 403, 'sales rep cannot read journal (403)');
  ok((await call('POST', '/payments', sales.token, { invoiceId: '00000000-0000-0000-0000-000000000000', amount: 1, date: today, paymentMethod: 'cash' })).status === 403, 'sales rep cannot collect payments (403)');
  ok((await call('GET', '/customers', sales.token)).status === 200, 'sales rep can read customers (200)');
  ok((await call('GET', '/accounting/trial-balance', acct.token)).status === 200, 'accountant can read trial balance (200)');
  ok((await call('POST', '/users', acct.token, { email: 'x@y.z', password: '123456', fullName: 'x' })).status === 403, 'accountant cannot create users (403)');

  console.log('== 3. Company isolation');
  const nileCo = (await call('GET', '/companies/current', nile.token)).data;
  const alexCo = (await call('GET', '/companies/current', alex.token)).data;
  ok(nileCo.id !== alexCo.id, 'two distinct companies');
  ok((await call('GET', '/companies/' + alexCo.id, nile.token)).status === 403, 'manager cannot read another company (403)');
  ok((await call('PATCH', '/companies/' + alexCo.id, nile.token, { name: 'hacked' })).status === 403, 'manager cannot edit another company (403)');
  ok((await call('POST', '/companies', nile.token, { name: 'New', taxRate: 14 })).status === 403, 'manager cannot create companies (403)');
  const alexInv = (await call('GET', '/invoices?limit=1', alex.token)).data.items[0];
  ok((await call('GET', '/invoices/' + alexInv.id, nile.token)).status === 404, "other company's invoice is invisible (404)");
  ok((await call('POST', `/invoices/${alexInv.id}/post`, nile.token)).status === 404, "cannot post other company's invoice (404)");
  const alexRoles = (await call('GET', '/roles', alex.token)).data;
  const nileRoles = (await call('GET', '/roles', nile.token)).data;
  ok(nileRoles.every((r) => r.companyId === nileCo.id), 'role list contains only own-company roles');
  const nileUsers = (await call('GET', '/users', nile.token)).data;
  const nileSalesUser = nileUsers.find((u) => u.email === 'nile.sales@erp.local');
  const r1 = await call('PATCH', '/users/' + nileSalesUser.id, nile.token, { roleId: alexRoles[0].id });
  ok(r1.status === 400, 'update user with a role from another company is rejected (400)', r1.status);
  const r2 = await call('POST', '/users', nile.token, { email: 'tmp1@erp.local', password: '123456', fullName: 'T', roleId: alexRoles[0].id });
  ok(r2.status === 400, 'create user with a role from another company is rejected (400)', r2.status);
  const r3 = await call('POST', '/users', nile.token, { email: 'tmp2@erp.local', password: '123456', fullName: 'T', companyId: alexCo.id });
  ok(r3.status === 403, 'manager cannot create a user inside another company (403)', r3.status);
  const superRole = (await call('GET', '/roles', (await login('admin@erp.local')).token)).data.find((r) => r.name === 'Super Admin');
  const r4 = await call('PATCH', '/users/' + nileSalesUser.id, nile.token, { roleId: superRole?.id || '00000000-0000-0000-0000-000000000001' });
  ok(r4.status === 400, 'cannot assign the global Super Admin role (400)', r4.status);
  const alexCust = (await call('GET', '/customers', alex.token)).data.items[0];
  const nileProd = (await call('GET', '/products?limit=5', nile.token)).data.items;
  const r5 = await call('POST', '/invoices', nile.token, { customerId: alexCust.id, date: today, items: [{ productId: nileProd[0].id, quantity: 1 }] });
  ok(r5.status === 400, "invoice for another company's customer is rejected (400)", r5.status);
  const r6 = await call('POST', '/payments', nile.token, { invoiceId: alexInv.id, amount: 1, date: today, paymentMethod: 'cash' });
  ok(r6.status === 404, 'payment against another company invoice is rejected (404)', r6.status);
  const nileAccts = (await call('GET', '/accounting/accounts', nile.token)).data;
  const alexAccts = (await call('GET', '/accounting/accounts', alex.token)).data;
  const r7 = await call('POST', '/accounting/entries', nile.token, { date: today, lines: [{ accountId: alexAccts[3].id, debit: 5, credit: 0 }, { accountId: nileAccts[3].id, debit: 0, credit: 5 }] });
  ok(r7.status === 400, "journal entry using another company's account is rejected (400)", r7.status);

  console.log('== 4. Product with opening stock books a journal entry + movement');
  const before = await tb(nile.token);
  const p = (await call('POST', '/products', nile.token, { name: 'Test Opening ' + Date.now(), price: 200, cost: 100, stockQty: 10, taxRate: 14, reorderLevel: 1 })).data;
  ok(p && p.stockQty === 10, 'product created with stock 10', p);
  const mv = (await call('GET', '/inventory/movements?productId=' + p.id, nile.token)).data;
  ok(mv.length === 1 && mv[0].type === 'opening' && mv[0].quantity === 10, 'opening inventory movement recorded', mv);
  const after = await tb(nile.token);
  const invBal = (t) => t.rows.find((r) => r.code === '1300').balance;
  ok(money(invBal(after) - invBal(before)) === 1000, 'inventory account increased by 10 x 100 = 1000 (opening journal entry exists)', [invBal(before), invBal(after)]);
  ok(after.balanced, 'trial balance still balanced');
  const up = await call('PATCH', '/products/' + p.id, nile.token, { stockQty: 9999, name: p.name });
  const pAfter = (await call('GET', '/products/' + p.id, nile.token)).data;
  ok(pAfter.stockQty === 10, 'PATCH cannot change stock directly (stock only moves through documents)', pAfter.stockQty);

  console.log('== 5. Invoice-level discount recalculates per-line tax and totals');
  const cust = (await call('GET', '/customers', nile.token)).data.items[0];
  const p2 = (await call('POST', '/products', nile.token, { name: 'Test B ' + Date.now(), price: 300, cost: 150, stockQty: 50, taxRate: 14 })).data;
  const inv = (await call('POST', '/invoices', nile.token, {
    customerId: cust.id, date: today, discount: 100,
    items: [{ productId: p.id, quantity: 2, unitPrice: 200 }, { productId: p2.id, quantity: 2, unitPrice: 300 }],
  })).data;
  // gross 400 + 600 = 1000; header discount 100 split 40/60 -> bases 360 + 540; tax 14% -> 50.40 + 75.60 = 126.00; total 1026.00
  ok(inv.subtotal === 1000 && inv.discount === 100, 'subtotal 1000 and discount 100', [inv.subtotal, inv.discount]);
  ok(inv.taxTotal === 126 && inv.total === 1026, 'tax = 14% of discounted base (126.00), total 1026.00', [inv.taxTotal, inv.total]);
  const lineSum = money(inv.items.reduce((s, i) => s + i.lineTotal, 0));
  const taxSum = money(inv.items.reduce((s, i) => s + i.taxAmount, 0));
  ok(lineSum === inv.total && taxSum === inv.taxTotal, 'sum of line totals == invoice total and sum of line tax == tax total', { lineSum, taxSum });
  const l1 = inv.items.find((i) => i.productId === p.id);
  ok(l1.taxAmount === 50.4 && l1.lineTotal === 410.4, 'line 1 tax 50.40 / total 410.40 (discount share applied)', l1);
  const upd = (await call('PATCH', '/invoices/' + inv.id, nile.token, { discount: 0 })).data;
  ok(upd.taxTotal === 140 && upd.total === 1140 && upd.items.every((i) => i.allocatedDiscount === 0), 'changing ONLY the discount recalculates lines (tax 140, total 1140)', [upd.taxTotal, upd.total]);
  await call('PATCH', '/invoices/' + inv.id, nile.token, { discount: 100 });

  console.log('== 6. Invoice -> post -> collect -> cancel cycle');
  const tb0 = await tb(nile.token);
  const posted = (await call('POST', `/invoices/${inv.id}/post`, nile.token)).data;
  ok(posted.status === 'posted', 'invoice posted', posted.status);
  const s1 = (await call('GET', '/products/' + p.id, nile.token)).data.stockQty;
  ok(s1 === 8, 'stock deducted (10 -> 8)', s1);
  const mvs = (await call('GET', '/inventory/movements?productId=' + p.id, nile.token)).data;
  ok(mvs.some((m) => m.type === 'sale' && m.quantity === -2), 'sale movement recorded');
  const tb1 = await tb(nile.token);
  const bal = (t, code) => t.rows.find((r) => r.code === code).balance;
  ok(money(bal(tb1, '1200') - bal(tb0, '1200')) === 1026, 'receivables +1026', money(bal(tb1, '1200') - bal(tb0, '1200')));
  ok(money(bal(tb1, '2200') - bal(tb0, '2200')) === -126, 'VAT payable +126 (credit)');
  ok(money(bal(tb1, '4100') - bal(tb0, '4100')) === -1000, 'sales revenue +1000 (credit)');
  ok(money(bal(tb1, '5100') - bal(tb0, '5100')) === 2 * 100 + 2 * 150, 'COGS +500');
  ok(tb1.balanced, 'trial balance balanced after posting');
  const again = await call('POST', `/invoices/${inv.id}/post`, nile.token);
  ok(again.status === 400, 'posting twice is rejected (400)');
  const pay1 = (await call('POST', '/payments', acct.token, { invoiceId: inv.id, amount: 500, date: today, paymentMethod: 'cash' })).data;
  ok(pay1 && pay1.amount === 500, 'collection of 500 recorded', pay1);
  let invNow = (await call('GET', '/invoices/' + inv.id, nile.token)).data;
  ok(invNow.status === 'partially_paid' && invNow.paidAmount === 500, 'invoice partially_paid / paid 500');
  const over = await call('POST', '/payments', acct.token, { invoiceId: inv.id, amount: 600, date: today, paymentMethod: 'bank' });
  ok(over.status === 400, 'over-collection (600 > remaining 526) rejected (400)', over.status);
  ok((await call('POST', `/invoices/${inv.id}/cancel`, nile.token)).status === 400, 'cannot cancel an invoice that has payments (400)');
  const cancelPay = await call('POST', `/payments/${pay1.id}/cancel`, acct.token);
  ok(cancelPay.status === 201 || cancelPay.status === 200, 'payment cancelled', cancelPay.status);
  invNow = (await call('GET', '/invoices/' + inv.id, nile.token)).data;
  ok(invNow.status === 'posted' && invNow.paidAmount === 0, 'invoice back to posted, paid 0');
  const canc = (await call('POST', `/invoices/${inv.id}/cancel`, nile.token)).data;
  ok(canc.status === 'cancelled', 'invoice cancelled');
  ok((await call('GET', '/products/' + p.id, nile.token)).data.stockQty === 10, 'stock restored after cancel (10)');
  const tb2 = await tb(nile.token);
  ok(['1200', '2200', '4100', '5100', '1110'].every((c) => money(bal(tb2, c) - bal(tb0, c)) === 0), 'all ledger accounts net back to their pre-invoice balances');
  ok(tb2.balanced, 'trial balance balanced after cancel');

  console.log('== 7. Atomicity: failure mid-post leaves NOTHING behind');
  const pLow = (await call('POST', '/products', nile.token, { name: 'Low ' + Date.now(), price: 10, cost: 5, stockQty: 1, taxRate: 14 })).data;
  const pBig = (await call('POST', '/products', nile.token, { name: 'Big ' + Date.now(), price: 10, cost: 5, stockQty: 100, taxRate: 14 })).data;
  const tbA = await tb(nile.token);
  const bad2 = (await call('POST', '/invoices', nile.token, { customerId: cust.id, date: today, items: [{ productId: pBig.id, quantity: 5 }, { productId: pLow.id, quantity: 3 }] })).data;
  const fail2 = await call('POST', `/invoices/${bad2.id}/post`, nile.token);
  ok(fail2.status === 400, 'post fails because line 2 lacks stock (400)', fail2.status);
  ok((await call('GET', '/products/' + pBig.id, nile.token)).data.stockQty === 100, 'line 1 stock was NOT deducted (rolled back)');
  ok((await call('GET', '/invoices/' + bad2.id, nile.token)).data.status === 'draft', 'invoice is still draft');
  const tbB = await tb(nile.token);
  ok(JSON.stringify(tbA.rows) === JSON.stringify(tbB.rows), 'no journal entry was created');

  console.log('== 8. Concurrency');
  const mk = () => call('POST', '/invoices', nile.token, { customerId: cust.id, date: today, items: [{ productId: pBig.id, quantity: 1 }] });
  const created = await Promise.all(Array.from({ length: 12 }, mk));
  const nums = created.map((r) => r.data?.number);
  ok(created.every((r) => r.status === 201) && new Set(nums).size === 12, '12 parallel invoice creations -> 12 unique numbers', nums);
  const target = created[0].data;
  const posts = await Promise.all(Array.from({ length: 6 }, () => call('POST', `/invoices/${target.id}/post`, nile.token)));
  ok(posts.filter((r) => r.status === 201 || r.status === 200).length === 1, 'same invoice posted 6x in parallel -> exactly one succeeds', posts.map((r) => r.status));
  ok((await call('GET', '/products/' + pBig.id, nile.token)).data.stockQty === 99, 'stock deducted once only (99)');
  // last unit race
  const pOne = (await call('POST', '/products', nile.token, { name: 'One ' + Date.now(), price: 10, cost: 5, stockQty: 1, taxRate: 14 })).data;
  const two = await Promise.all([0, 1, 2, 3].map(() => call('POST', '/invoices', nile.token, { customerId: cust.id, date: today, items: [{ productId: pOne.id, quantity: 1 }] })));
  const race = await Promise.all(two.map((r) => call('POST', `/invoices/${r.data.id}/post`, nile.token)));
  ok(race.filter((r) => r.status === 201 || r.status === 200).length === 1, '4 invoices racing for the last unit -> exactly one posts', race.map((r) => r.status));
  ok((await call('GET', '/products/' + pOne.id, nile.token)).data.stockQty === 0, 'stock is 0, never negative');
  // parallel payments
  const payInv = created[1].data;
  await call('POST', `/invoices/${payInv.id}/post`, nile.token);
  const total = (await call('GET', '/invoices/' + payInv.id, nile.token)).data.total;
  const pays = await Promise.all(Array.from({ length: 4 }, () => call('POST', '/payments', acct.token, { invoiceId: payInv.id, amount: total, date: today, paymentMethod: 'cash' })));
  ok(pays.filter((r) => r.status === 201 || r.status === 200).length === 1, 'full payment submitted 4x in parallel -> exactly one accepted', pays.map((r) => r.status));
  const payNums = (await call('GET', '/payments', nile.token)).data.map((x) => x.number);
  ok(new Set(payNums).size === payNums.length, 'payment numbers unique');
  const entryNums = (await call('GET', '/accounting/entries', nile.token)).data.map((x) => x.number);
  ok(new Set(entryNums).size === entryNums.length, 'journal numbers unique');
  ok((await tb(nile.token)).balanced, 'trial balance balanced after the concurrency storm');

  console.log('== 9. Unposted entries never reach the reports');
  const nA = await tb(nile.token);
  const cashAcc = nileAccts.find((a) => a.code === '1110'), expAcc = nileAccts.find((a) => a.code === '5200');
  const draft = (await call('POST', '/accounting/entries', acct.token, { date: today, description: 'draft test', lines: [{ accountId: expAcc.id, debit: 777, credit: 0 }, { accountId: cashAcc.id, debit: 0, credit: 777 }] })).data;
  ok(draft.status === 'draft', 'manual entry is created as draft');
  const nB = await tb(nile.token);
  ok(JSON.stringify(nA.rows) === JSON.stringify(nB.rows), 'draft entry does NOT appear in trial balance');
  const m0 = new Date(); m0.setDate(1);
  const pl0 = (await call('GET', `/reports/profit-loss?from=${m0.toISOString().slice(0, 10)}&to=${today}`, acct.token)).data;
  const pl0exp = pl0.expenses;
  const unb = await call('POST', '/accounting/entries', acct.token, { date: today, lines: [{ accountId: expAcc.id, debit: 10, credit: 0 }, { accountId: cashAcc.id, debit: 0, credit: 9 }] });
  ok(unb.status === 400, 'unbalanced entry rejected (400)');
  await call('POST', `/accounting/entries/${draft.id}/post`, acct.token);
  const pl1 = (await call('GET', `/reports/profit-loss?from=${m0.toISOString().slice(0, 10)}&to=${today}`, acct.token)).data;
  ok(money(pl1.expenses - pl0exp) === 777, 'after posting, P&L expenses increase by exactly 777', [pl0exp, pl1.expenses]);
  ok((await tb(nile.token)).balanced, 'trial balance balanced');

  console.log('== 10. Purchases & suppliers');
  const sup = (await call('POST', '/suppliers', acct.token, { name: 'Supplier ' + Date.now() })).data;
  ok(sup && sup.code, 'supplier created with code', sup);
  const pu = (await call('POST', '/purchases', acct.token, { supplierId: sup.id, date: today, items: [{ productId: pBig.id, quantity: 10, unitCost: 8, taxRate: 14 }] })).data;
  ok(pu.total === 91.2 && pu.subtotal === 80 && pu.taxTotal === 11.2, 'purchase totals 80 + 11.20 = 91.20', pu);
  const stBefore = (await call('GET', '/products/' + pBig.id, nile.token)).data;
  const puPosted = (await call('POST', `/purchases/${pu.id}/post`, acct.token)).data;
  const stAfter = (await call('GET', '/products/' + pBig.id, nile.token)).data;
  ok(puPosted.status === 'posted' && stAfter.stockQty === stBefore.stockQty + 10, 'purchase posted -> stock +10', [stBefore.stockQty, stAfter.stockQty]);
  const expectedCost = money((stBefore.stockQty * stBefore.cost + 10 * 8) / (stBefore.stockQty + 10));
  ok(stAfter.cost === expectedCost, 'moving-average cost updated', [stAfter.cost, expectedCost]);
  const sp = await call('POST', '/purchases/payments', acct.token, { purchaseId: pu.id, amount: 50, date: today, paymentMethod: 'bank' });
  ok(sp.status === 201 || sp.status === 200, 'supplier payment recorded');
  ok((await call('POST', `/purchases/${pu.id}/cancel`, acct.token)).status === 400, 'cannot cancel purchase with payments (400)');
  ok((await tb(nile.token)).balanced, 'trial balance balanced after purchases');

  console.log('== 11. Sales return');
  const retInv = (await call('POST', '/invoices', nile.token, { customerId: cust.id, date: today, items: [{ productId: pBig.id, quantity: 4, unitPrice: 100 }] })).data;
  await call('POST', `/invoices/${retInv.id}/post`, nile.token);
  await call('POST', '/payments', acct.token, { invoiceId: retInv.id, amount: 200, date: today, paymentMethod: 'cash' });
  const full = (await call('GET', '/invoices/' + retInv.id, nile.token)).data;
  const stockB = (await call('GET', '/products/' + pBig.id, nile.token)).data.stockQty;
  const over2 = await call('POST', '/returns', acct.token, { invoiceId: retInv.id, date: today, items: [{ invoiceItemId: full.items[0].id, quantity: 5 }] });
  ok(over2.status === 400, 'return of more than sold rejected (400)');
  const rt = await call('POST', '/returns', acct.token, { invoiceId: retInv.id, date: today, reason: 'defect', items: [{ invoiceItemId: full.items[0].id, quantity: 1 }] });
  ok(rt.status === 201 || rt.status === 200, 'return of 1 unit created', rt.body);
  ok(rt.data.total === 114 && rt.data.netTotal === 100 && rt.data.taxTotal === 14, 'credit note 100 + 14 = 114', rt.data);
  ok((await call('GET', '/products/' + pBig.id, nile.token)).data.stockQty === stockB + 1, 'returned unit is back in stock');
  const afterRet = (await call('GET', '/invoices/' + retInv.id, nile.token)).data;
  ok(afterRet.returnedAmount === 114, 'invoice returnedAmount 114');
  ok((await tb(nile.token)).balanced, 'trial balance balanced after return');

  console.log('== 12. Financial statements');
  const bs = (await call('GET', '/accounting/balance-sheet?asOf=' + today, acct.token)).data;
  ok(bs.balanced && bs.totalAssets > 0, 'balance sheet balances: assets = liabilities + equity', [bs.totalAssets, bs.totalLiabilities, bs.totalEquity]);
  const cf = (await call('GET', `/accounting/cash-flow?from=${m0.toISOString().slice(0, 10)}&to=${today}`, acct.token)).data;
  const cashNow = (await tb(nile.token)).rows.filter((r) => ['1110', '1120'].includes(r.code)).reduce((s, r) => s + r.balance, 0);
  ok(money(cf.closingBalance) === money(cashNow), 'cash-flow closing balance equals ledger cash + bank', [cf.closingBalance, cashNow]);
  const val = (await call('GET', '/inventory/valuation', acct.token)).data;
  ok(val.total > 0, 'inventory valuation report works', val.total);

  console.log('== 13. Activity log, backup, reports');
  const logs = (await call('GET', '/activity-logs?limit=50', nile.token)).data;
  ok(logs.length > 10 && logs.some((l) => l.action === 'invoice.post'), 'activity log records actions', logs.length);
  ok((await call('GET', '/activity-logs', sales.token)).status === 403, 'sales rep cannot read the activity log (403)');
  // A 401 rather than a 404 is the proof that the route exists and is guarded, not merely missing.
  ok((await call('GET', '/activity-logs', null)).status === 401, 'anonymous gets 401 on the audit log, not 404');
  ok([404, 405].includes((await call('POST', '/activity-logs', nile.token, { action: 'forged', entityType: 'invoice' })).status), 'the audit log refuses a write through the API');
  // who, what, which record, when, from which ip, with the request id - all on the row itself.
  const audited = logs.find((l) => l.ip && l.requestId);
  ok(!!audited && !!audited.action && !!audited.createdAt, 'an audit row carries the ip and the request id', audited && { ip: audited.ip, requestId: audited.requestId, action: audited.action });
  const bk = await call('GET', '/backup/export', nile.token);
  ok(bk.status === 200 && bk.data?.tables?.invoices?.length > 0 && !JSON.stringify(bk.data).includes('password_hash'), 'backup export works and contains no password hashes');
  const alexBk = JSON.stringify((await call('GET', '/backup/export', alex.token)).data);
  ok(!alexBk.includes(nileCo.id), "other company's backup contains none of this company's id");
  const dash = (await call('GET', '/reports/dashboard', nile.token)).data;
  ok(dash && typeof dash.monthlySales === 'number', 'dashboard works (Redis cache)');
  ok((await call('GET', '/reports/customer-aging', acct.token)).status === 200, 'aging report works');

  console.log('== 14. The guided demo, unauthenticated');
  const demoWrite = await call('POST', '/demo/note', null, { note: 'e2e visitor note' });
  ok(demoWrite.status === 201 || demoWrite.status === 200, 'the demo writes a demo row', demoWrite.status);
  const demoAudit = await call('GET', '/demo/audit', null);
  ok(demoAudit.status === 200 && Array.isArray(demoAudit.data) && demoAudit.data.length > 0, 'the demo reads the audit trail without a login', demoAudit.status);
  const demoActions = (demoAudit.data || []).map((r) => r.action);
  ok(demoActions.every((a) => String(a).startsWith('demo.')), 'the public demo never returns a business row from the audit log', demoActions);
  ok((demoAudit.data || []).some((r) => r.note === 'e2e visitor note'), 'the row the demo just wrote comes back');
  const pings = [];
  for (let i = 0; i < 6; i++) pings.push((await call('POST', '/demo/ping', null, {})).status);
  ok(pings.includes(429), 'the demo ping is rate limited (429)', pings);
  const badQty = [];
  for (const q of [0, -5, 1e9]) badQty.push((await call('POST', '/demo/boundary', null, { sku: 'SKU-0001', quantity: q, unitPrice: 100 })).status);
  ok(badQty.every((s) => s === 400), 'zero, negative and an absurd quantity are refused (400)', badQty);
  const goodLine = await call('POST', '/demo/boundary', null, { sku: 'SKU-0001', quantity: 2, unitPrice: 100 });
  ok(goodLine.status === 200 || goodLine.status === 201, 'a valid line is accepted', goodLine.status);
  const dup = await call('POST', '/demo/duplicate', null, {});
  ok(String(dup.data?.secondInsert || '').startsWith('refused') && dup.data?.rowsLeftBehind === 0, 'a duplicate is refused and the transaction rolls back', dup.data);
  const seedReport = await call('GET', '/demo/seed', null);
  const rc = seedReport.data?.rows || {};
  ok(rc.companies >= 2 && rc.invoices > 10 && rc.products > 50, 'the seed report shows real row counts', rc);
  const afterDemo = await call('GET', '/activity-logs?limit=5', nile.token);
  ok(!JSON.stringify(afterDemo.data || []).includes('forged'), 'no forged audit row was written');

  console.log('== 12. Analytics layer');
  const ov = await call('GET', '/analytics/overview', nile.token);
  ok(ov.status === 200 && typeof ov.data?.totals?.revenue === 'number', 'analytics overview answers with real totals', ov.status);
  ok(ov.data?.meta?.companyId === nileCo.id, 'the overview is scoped to the token company', [ov.data?.meta?.companyId, nileCo.id]);
  const alexOv = await call('GET', '/analytics/overview', alex.token);
  ok(alexOv.status === 200 && alexOv.data?.meta?.companyId !== ov.data?.meta?.companyId, 'another company gets its own overview, never this one', alexOv.data?.meta?.companyId);
  const visitor = await login('demo.viewer@erp.local');
  ok((await call('GET', '/analytics/overview', visitor.token)).status === 200, 'the read-only demo visitor reads the overview');
  // The refusal has to be proved on an account that really lacks the permission: the demo visitor
  // is meant to read analytics now, so it can no longer stand in for "somebody who may not".
  const noReports = await login('start.manager@erp.local');
  ok((await call('GET', '/analytics/overview', noReports.token)).status === 403, 'a user without a reporting permission is refused (403)');
  ok((await call('GET', '/analytics/overview', sales.token)).status === 200, 'a sales rep with reports.sales can read the overview');
  const quality = await call('GET', '/analytics/quality', nile.token);
  ok(quality.status === 200 && typeof quality.data?.summary?.score === 'number', 'the data-quality report answers with a score', quality.status);
  ok(Array.isArray(quality.data?.issues) && String(quality.data?.policy?.statement || '').includes('لا يعدّل'), 'the quality report states that it never edits a posted record');
  const demand = await call('GET', '/analytics/forecast/demand?horizon=3', nile.token);
  ok(demand.status === 200 && Array.isArray(demand.data?.items) && demand.data.items.length > 0, 'the demand forecast answers for the top items', demand.status);
  ok(demand.data?.items?.[0]?.forecast?.backtest?.leakageChecked === true, 'the forecast reports that no fold trained on its own test window');
  const demandScores = demand.data?.items?.[0]?.forecast?.backtest?.scores || [];
  ok(demandScores.length >= 3 && demandScores.some((s) => s.baseline) && demandScores.some((s) => s.name === demand.data.items[0].forecast.model), 'the forecast reports a baseline next to the chosen model', demandScores.map((s) => [s.name, s.baseline, s.mae]));
  const catalog = await call('GET', '/analytics/catalog', nile.token);
  ok(catalog.status === 200 && (catalog.data?.metrics || []).length > 15, 'the metric catalogue lists the definition of every metric', catalog.status);
  const csvRes = await fetch(API + '/analytics/export/abc?format=csv', { headers: { authorization: 'Bearer ' + nile.token } });
  // The BOM has to be checked on the bytes: fetch's .text() decodes UTF-8 and drops a leading BOM,
  // so a text-based check could never see one even when the server sends it.
  const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
  const csvBom = csvBytes[0] === 0xef && csvBytes[1] === 0xbb && csvBytes[2] === 0xbf;
  ok(csvRes.status === 200 && String(csvRes.headers.get('content-type')).includes('text/csv') && csvBom, 'the CSV export arrives with a BOM so Excel reads Arabic', [csvRes.status, Array.from(csvBytes.slice(0, 3))]);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail) { console.log('FAILED:', failures); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(2); });
