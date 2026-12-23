import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Printing and saving files, on the website and in the mobile app.
 *
 * A browser can print (window.print) and download (<a download>). The Android app's WebView can do neither, so there each call goes to
 * the NativeOutput plugin: the Android print dialog (print or "Save as PDF") and the "Open with / Share" chooser for files.
 * Every function rejects with an Error whose message is fit to show the person.
 */

interface NativeOutputPlugin {
  printHtml(o: { html: string; title: string }): Promise<void>;
  printPdf(o: { data: string; title: string }): Promise<void>;
  saveFile(o: { data: string; name: string; mime: string }): Promise<{ name: string }>;
}

const NativeOutput = registerPlugin<NativeOutputPlugin>('NativeOutput');

/** True inside the Android / iOS app. */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

const isAndroidApp = (): boolean => Capacitor.getPlatform() === 'android';

const message = (e: unknown, fallback: string): Error => {
  const m = (e as { message?: string } | null)?.message;
  return new Error(m && !/not implemented|unavailable/i.test(m) ? m : fallback);
};

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(blob);
  });
}

/** Save a file: a download in a browser, the Open with / Share chooser in the app. */
export async function saveBlob(blob: Blob, name: string): Promise<void> {
  if (!blob || !blob.size) throw new Error('The file is empty.');
  if (isAndroidApp()) {
    try {
      await NativeOutput.saveFile({ data: await blobToBase64(blob), name, mime: blob.type || 'application/octet-stream' });
    } catch (e) {
      throw message(e, 'Could not save the file on this phone. Update the app and try again.');
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Print an HTML document (its own styles, no app UI). */
export async function printHtml(html: string, title = 'Document'): Promise<void> {
  if (!html) throw new Error('There is nothing to print.');
  if (isAndroidApp()) {
    try {
      await NativeOutput.printHtml({ html, title });
    } catch (e) {
      throw message(e, 'Printing is not available in this version of the app. Update the app and try again.');
    }
    return;
  }
  await printInFrame(html, title);
}

/** A hidden frame, printed on its own, so no menu or button of the page is on the paper. */
function printInFrame(html: string, title: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.title = title;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    let done = false;
    const cleanup = (): void => {
      if (done) return;
      done = true;
      setTimeout(() => frame.remove(), 500);
    };
    frame.onload = () => {
      try {
        const win = frame.contentWindow;
        if (!win) throw new Error('no window');
        win.addEventListener('afterprint', cleanup);
        win.focus();
        win.print();
        resolve();
        setTimeout(cleanup, 120_000);
      } catch {
        cleanup();
        reject(new Error('This browser blocked printing. Use the browser menu > Print, or try another browser.'));
      }
    };
    document.body.appendChild(frame);
    frame.srcdoc = html;
  });
}

/** Print what the page itself shows (an invoice, a job card): the page's own print layout in a browser, a copy of that part in the app. */
export async function printPage(root: Element | null, title = 'Document'): Promise<void> {
  if (!isAndroidApp()) {
    window.print();
    return;
  }
  if (!root) throw new Error('There is nothing to print.');
  await printHtml(documentOf(root, title), title);
}

/** The part of the page as its own document, with the same styles, ready for the print dialog. */
export function documentOf(root: Element, title: string): string {
  const css = Array.from(document.querySelectorAll('style')).map((s) => s.textContent || '').join('\n');
  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => `<link rel="stylesheet" href="${(l as HTMLLinkElement).href}">`).join('');
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print, script').forEach((n) => n.remove());
  // the on-screen hiding of a print-only block must not apply on paper
  clone.classList.add('print-root');
  const esc = title.replace(/[<&>]/g, '');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${location.origin}/"><title>${esc}</title>${links}<style>${css}</style>
<style>html,body{background:#fff!important;margin:0;height:auto!important;overflow:visible!important}@media print{.print-root.printable{position:static!important;inset:auto!important;visibility:visible!important}.print-root.print-sheet{display:block!important}}.print-root.print-sheet{display:block!important}</style></head><body>${clone.outerHTML}</body></html>`;
}

/** Print a file the server made: a PDF (CN slips) or an HTML page. */
export async function printBlob(blob: Blob, name = 'document'): Promise<void> {
  if (!blob || !blob.size) throw new Error('The file is empty.');
  const isPdf = blob.type.includes('pdf');
  if (isAndroidApp()) {
    try {
      if (isPdf) await NativeOutput.printPdf({ data: await blobToBase64(blob), title: name });
      else await NativeOutput.printHtml({ html: await blob.text(), title: name });
    } catch (e) {
      throw message(e, 'Printing is not available in this version of the app. Update the app and try again.');
    }
    return;
  }
  if (!isPdf) {
    await printHtml(await blob.text(), name);
    return;
  }
  // a PDF opens in the browser's own viewer, which has its Print button
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
  if (!win) {
    await saveBlob(blob, `${name}.pdf`);
    throw new Error('Your browser blocked the new tab, so the PDF was saved instead. Open it to print.');
  }
}
