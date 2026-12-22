/** Helpers for the "Export" menu: save a table as CSV or as a PDF (the PDF library is only loaded when used). */

export type Cell = string | number | null | undefined;

export function saveBlobAs(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function rowsToCsv(rows: Cell[][]): string {
  return '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/** Read a CSV text (as made by the server or rowsToCsv) back into rows. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

/** First row is the header. Wide tables go landscape and shrink the font. */
export async function saveRowsAsPdf(title: string, rows: Cell[][], filename: string, subtitle = ''): Promise<void> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableMod.default;
  const cols = rows[0]?.length ?? 0;
  const doc = new jsPDF({ orientation: cols > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.text(title, 40, 42);
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(subtitle ? `${subtitle}  ·  ${new Date().toLocaleString()}` : new Date().toLocaleString(), 40, 58);
  autoTable(doc, {
    startY: 70,
    head: rows.length ? [rows[0].map((v) => String(v ?? ''))] : [],
    body: rows.slice(1).map((r) => r.map((v) => String(v ?? ''))),
    styles: { fontSize: cols > 9 ? 6.5 : cols > 6 ? 8 : 9, cellPadding: 4 },
    headStyles: { fillColor: [31, 41, 55] },
    margin: { left: 40, right: 40 },
  });
  doc.save(filename);
}
