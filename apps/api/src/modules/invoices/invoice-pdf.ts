/** Printable A4 invoice: real HTML rendered by headless Chrome, so Arabic shaping and RTL are correct. */

const esc = (v: any) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (n: any, currency = 'EGP') =>
  `${Number(n || 0).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

const statusText: Record<string, string> = {
  draft: 'مسودة',
  posted: 'مرحلة',
  partially_paid: 'مدفوعة جزئياً',
  paid: 'مدفوعة',
  cancelled: 'ملغاة',
  returned: 'مرتجعة',
};

export function invoiceHtml(invoice: any, company: any): string {
  const currency = company?.currency || 'EGP';
  const remaining = Number(invoice.total || 0) - Number(invoice.paidAmount || 0) - Number(invoice.returnedAmount || 0);
  const rows = (invoice.items || [])
    .map((item: any, index: number) => {
      const gross = Number(item.quantity) * Number(item.unitPrice);
      const net = gross - Number(item.discountAmount || 0) - Number(item.allocatedDiscount || 0);
      return `<tr>
        <td class="c">${index + 1}</td>
        <td>${esc(item.description)}</td>
        <td class="c">${Number(item.quantity)}</td>
        <td class="ltr">${money(item.unitPrice, '')}</td>
        <td class="ltr">${money(Number(item.discountAmount || 0) + Number(item.allocatedDiscount || 0), '')}</td>
        <td class="ltr">${money(net, '')}</td>
        <td class="c">${Number(item.taxRate)}%</td>
        <td class="ltr">${money(item.taxAmount, '')}</td>
        <td class="ltr">${money(item.lineTotal, '')}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Noto Sans Arabic', 'Noto Kufi Arabic', Tahoma, Arial, sans-serif; color: #0f172a; font-size: 12px; margin: 0; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1d4ed8; padding-bottom: 12px; }
  .brand { font-size: 20px; font-weight: 700; color: #1d4ed8; }
  .muted { color: #64748b; font-size: 11px; line-height: 1.7; }
  .title { font-size: 16px; font-weight: 700; }
  .badge { display: inline-block; border: 1px solid #1d4ed8; color: #1d4ed8; border-radius: 999px; padding: 2px 10px; font-size: 11px; }
  .grid { display: flex; gap: 14px; margin-top: 14px; }
  .box { flex: 1; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
  .box h4 { margin: 0 0 6px; font-size: 11px; color: #64748b; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th { background: #eff6ff; color: #1e3a8a; font-size: 11px; padding: 7px 6px; border-bottom: 1px solid #bfdbfe; }
  td { padding: 6px; border-bottom: 1px solid #eef2f7; font-size: 11.5px; }
  .c { text-align: center; }
  .ltr { direction: ltr; text-align: left; font-variant-numeric: tabular-nums; }
  .totals { margin-top: 14px; margin-right: auto; width: 46%; }
  .totals div { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px dashed #e2e8f0; }
  .totals .grand { font-weight: 700; font-size: 14px; border-bottom: none; border-top: 2px solid #1d4ed8; margin-top: 4px; padding-top: 8px; }
  .foot { margin-top: 22px; border-top: 1px solid #e2e8f0; padding-top: 10px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <div class="brand">${esc(company?.name || 'الشركة')}</div>
      <div class="muted">
        ${company?.legalName ? esc(company.legalName) + '<br/>' : ''}
        ${company?.address ? esc(company.address) + '<br/>' : ''}
        ${company?.phone ? 'هاتف: ' + esc(company.phone) + '<br/>' : ''}
        ${company?.taxNumber ? 'الرقم الضريبي: ' + esc(company.taxNumber) : ''}
      </div>
    </div>
    <div style="text-align:left">
      <div class="title">فاتورة مبيعات</div>
      <div class="muted">
        رقم الفاتورة: <strong>${esc(invoice.number)}</strong><br/>
        التاريخ: ${esc(invoice.date)}<br/>
        ${invoice.dueDate ? 'تاريخ الاستحقاق: ' + esc(invoice.dueDate) + '<br/>' : ''}
      </div>
      <div class="badge">${esc(statusText[invoice.status] || invoice.status)}</div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h4>العميل</h4>
      <div><strong>${esc(invoice.customer?.name || '-')}</strong></div>
      <div class="muted">
        ${invoice.customer?.code ? 'كود: ' + esc(invoice.customer.code) + '<br/>' : ''}
        ${invoice.customer?.phone ? 'هاتف: ' + esc(invoice.customer.phone) + '<br/>' : ''}
        ${invoice.customer?.taxNumber ? 'الرقم الضريبي: ' + esc(invoice.customer.taxNumber) + '<br/>' : ''}
        ${invoice.customer?.address ? esc(invoice.customer.address) : ''}
      </div>
    </div>
    <div class="box">
      <h4>ملخص السداد</h4>
      <div class="muted">
        الإجمالي: ${money(invoice.total, currency)}<br/>
        المدفوع: ${money(invoice.paidAmount, currency)}<br/>
        ${Number(invoice.returnedAmount || 0) > 0 ? 'المرتجع: ' + money(invoice.returnedAmount, currency) + '<br/>' : ''}
        المتبقي: <strong>${money(remaining, currency)}</strong>
      </div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:28px">#</th>
        <th>الصنف / الوصف</th>
        <th style="width:52px">الكمية</th>
        <th style="width:74px">السعر</th>
        <th style="width:66px">الخصم</th>
        <th style="width:78px">الصافي</th>
        <th style="width:46px">ضريبة</th>
        <th style="width:66px">قيمة الضريبة</th>
        <th style="width:84px">الإجمالي</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="totals">
    <div><span>الإجمالي قبل الخصم</span><span class="ltr">${money(invoice.subtotal, currency)}</span></div>
    ${Number(invoice.discount || 0) > 0 ? `<div><span>خصم الفاتورة</span><span class="ltr">- ${money(invoice.discount, currency)}</span></div>` : ''}
    <div><span>ضريبة القيمة المضافة</span><span class="ltr">${money(invoice.taxTotal, currency)}</span></div>
    <div class="grand"><span>الإجمالي المستحق</span><span class="ltr">${money(invoice.total, currency)}</span></div>
  </div>

  ${invoice.notes ? `<div class="box" style="margin-top:14px"><h4>ملاحظات</h4><div>${esc(invoice.notes)}</div></div>` : ''}

  <div class="foot muted">
    <div>فاتورة صادرة من نظام ERP نظام المبيعات والمشتريات والمحاسبة</div>
    <div>${esc(invoice.number)}</div>
  </div>
</body>
</html>`;
}
