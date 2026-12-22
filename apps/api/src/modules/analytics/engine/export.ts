/**
 * Exports that open in a spreadsheet without adding a dependency: CSV (UTF-8 with a BOM so Excel
 * reads Arabic correctly) and SpreadsheetML 2003 (.xls), which Excel and LibreOffice both open.
 */

export interface Sheet {
  name: string;
  columns: { key: string; title: string; width?: number }[];
  rows: Record<string, any>[];
}

const esc = (v: any): string => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One flat sheet as CSV, with a BOM and CRLF line endings for Excel. */
export function toCsv(sheet: Sheet): string {
  const header = sheet.columns.map((c) => esc(c.title)).join(',');
  const lines = sheet.rows.map((row) => sheet.columns.map((c) => esc(row[c.key])).join(','));
  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}

const xmlEsc = (v: any): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const cell = (value: any): string => {
  if (typeof value === 'number' && Number.isFinite(value)) return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  return `<Cell><Data ss:Type="String">${xmlEsc(value)}</Data></Cell>`;
};

/** SpreadsheetML 2003 workbook: real columns, real number cells, opens as .xls in Excel. */
export function toSpreadsheetXml(sheets: Sheet[]): string {
  const body = sheets
    .map((sheet) => {
      const cols = sheet.columns.map((c) => `<Column ss:Width="${c.width ?? 120}"/>`).join('');
      const header = `<Row>${sheet.columns.map((c) => cell(c.title)).join('')}</Row>`;
      const rows = sheet.rows.map((row) => `<Row>${sheet.columns.map((c) => cell(row[c.key])).join('')}</Row>`).join('');
      return `<Worksheet ss:Name="${xmlEsc(sheet.name.slice(0, 31))}"><Table>${cols}${header}${rows}</Table></Worksheet>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${body}
</Workbook>`;
}
