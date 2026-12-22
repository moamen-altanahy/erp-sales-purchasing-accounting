import { toCsv, toSpreadsheetXml } from '../../src/modules/analytics/engine/export';

describe('analytics export', () => {
  const sheet = {
    name: 'ملخص',
    columns: [{ key: 'name', title: 'الاسم' }, { key: 'value', title: 'القيمة' }],
    rows: [{ name: 'شاشة, 24 بوصة', value: 1200.5 }, { name: 'ماوس "لاسلكي"', value: 300 }],
  };

  it('writes CSV with a BOM so Excel reads Arabic, and escapes commas and quotes', () => {
    const csv = toCsv(sheet);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"شاشة, 24 بوصة"');
    expect(csv).toContain('"ماوس ""لاسلكي"""');
    expect(csv.split('\r\n')[0]).toContain('الاسم');
  });

  it('writes a SpreadsheetML workbook with real number cells', () => {
    const xml = toSpreadsheetXml([sheet]);
    expect(xml).toContain('ss:Type="Number">1200.5<');
    expect(xml).toContain('ss:Type="String">الاسم<');
    expect(xml).toContain('<Worksheet ss:Name="ملخص">');
    expect(xml).toContain('mso-application');
  });

  it('escapes XML metacharacters so a name cannot break the file', () => {
    const xml = toSpreadsheetXml([{ name: 'x', columns: [{ key: 'n', title: 'n' }], rows: [{ n: '<a & b>' }] }]);
    expect(xml).toContain('&lt;a &amp; b&gt;');
  });
});
