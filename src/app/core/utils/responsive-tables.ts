/**
 * Lists as cards on a phone.
 *
 * Every `table.data-table` of the admin portal is a normal table on a computer. On a phone the stylesheet (global.scss, ".cards") turns each row
 * into a card, and this file gives every cell its column's heading (data-label) so the card can say what each value is.
 * It watches the page, so tables that load later, change tabs or re-render are labelled too. Nothing is touched on a computer.
 * A table opts out with class="no-cards" (small summary tables, editable lines); tables inside a drawer, dialog or printout are skipped.
 */

const SKIP = '.drawer, .modal, .modal-backdrop, .printable, .print-sheet';

function headingOf(th: Element): string {
  const clone = th.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.sort, .sr-only').forEach((n) => n.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim();
}

function label(table: HTMLTableElement): void {
  const headRows = table.tHead?.rows;
  const labels: string[] = [];
  if (headRows?.length) {
    for (const th of Array.from(headRows[headRows.length - 1].cells)) {
      const text = headingOf(th);
      for (let i = 0; i < Math.max(1, th.colSpan); i++) labels.push(text);
    }
  }
  table.classList.add('cards');
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let col = 0;
      for (const cell of Array.from(row.cells)) {
        if (cell.colSpan > 1) cell.classList.add('span-all');
        else if (!cell.hasAttribute('data-label') && labels[col]) cell.setAttribute('data-label', labels[col]);
        col += Math.max(1, cell.colSpan);
      }
    }
  }
}

function scan(): void {
  document.querySelectorAll<HTMLTableElement>('.shell[data-portal="admin"] table.data-table:not(.no-cards):not(.stack)').forEach((t) => {
    if (!t.closest(SKIP)) label(t);
  });
}

export function startResponsiveTables(): void {
  let frame = 0;
  const schedule = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      scan();
    });
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
}
