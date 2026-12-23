import { blobToBase64, documentOf, printBlob, printHtml, printPage, saveBlob } from './output';
import { parseCsv, rowsToCsv } from './export';

describe('output helpers (browser)', () => {
  it('turns a blob into base64 for the app bridge', async () => {
    expect(await blobToBase64(new Blob(['hello']))).toBe('aGVsbG8=');
  });

  it('refuses to save or print an empty file, with a message to show', async () => {
    await expect(saveBlob(new Blob([]), 'x.csv')).rejects.toThrow('empty');
    await expect(printBlob(new Blob([]), 'x')).rejects.toThrow('empty');
    await expect(printHtml('', 'x')).rejects.toThrow('nothing to print');
  });

  it('printPage without an element in the app has nothing to print, in a browser it just calls window.print', async () => {
    const spy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    await printPage(null, 'x');
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('documentOf makes a standalone page of one part: no buttons marked no-print, with the page styles', () => {
    const root = document.createElement('div');
    root.className = 'printable';
    root.innerHTML = '<h1>Invoice 1</h1><button class="no-print">Close</button>';
    const html = documentOf(root, 'Invoice <1>');
    expect(html).toContain('Invoice 1');
    expect(html).not.toContain('Close');
    expect(html).toContain('<title>Invoice 1</title>');
    expect(html).toContain('print-root');
  });

  it('csv round trip keeps quotes, commas and line breaks', () => {
    const rows = [['a', 'b,c', 'say "hi"'], ['1', 'line\nbreak', '']];
    expect(parseCsv(rowsToCsv(rows))).toEqual(rows);
  });
});
