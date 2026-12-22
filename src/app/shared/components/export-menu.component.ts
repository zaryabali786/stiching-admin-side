import { Component, HostListener, input, output, signal } from '@angular/core';

/**
 * "Export" button with a CSV / PDF choice.
 * On a computer the choices drop down under the button; on a phone they come up as a bottom sheet.
 * <app-export-menu [busy]="exporting()" (csv)="exportCsv()" (pdf)="exportPdf()" />
 */
@Component({
  selector: 'app-export-menu',
  standalone: true,
  template: `
    <div class="wrap">
      <button type="button" class="btn trigger" [disabled]="disabled() || busy()" aria-haspopup="menu" [attr.aria-expanded]="open()" (click)="toggle()">
        {{ busy() ? 'Preparing…' : 'Export' }}
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      @if (open()) {
        <div class="scrim" (click)="open.set(false)"></div>
        <div class="menu" role="menu">
          <span class="sheet-title">Export as</span>
          <button type="button" role="menuitem" (click)="pick('csv')"><b>CSV</b><small>Spreadsheet (Excel, Sheets)</small></button>
          <button type="button" role="menuitem" (click)="pick('pdf')"><b>PDF</b><small>Print-ready document</small></button>
          <button type="button" class="cancel" (click)="open.set(false)">Cancel</button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: inline-block; }
    .wrap { position: relative; }
    .trigger { display: inline-flex; align-items: center; gap: 8px; }
    .scrim { position: fixed; inset: 0; z-index: 899; background: transparent; }
    .menu { position: absolute; right: 0; top: calc(100% + 6px); z-index: 900; min-width: 220px; padding: 6px; border-radius: 12px; border: 1px solid var(--c-line); background: var(--c-surface); box-shadow: 0 12px 32px rgba(0,0,0,.16); display: flex; flex-direction: column; }
    .menu button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 10px 12px; border: 0; border-radius: 8px; background: none; font: inherit; color: var(--c-ink); cursor: pointer; }
    .menu button:hover { background: var(--c-bg, rgba(0,0,0,.05)); }
    .menu b { font-size: 13.5px; }
    .menu small { font-size: 12px; color: var(--c-muted); }
    .sheet-title, .menu button.cancel { display: none; }
    @media (max-width: 700px) {
      .scrim { background: rgba(0,0,0,.45); z-index: 1190; }
      .menu { position: fixed; left: 0; right: 0; bottom: 0; top: auto; z-index: 1200; min-width: 0; border-radius: 18px 18px 0 0; border-width: 1px 0 0; padding: 8px 12px calc(14px + env(safe-area-inset-bottom)); gap: 4px; }
      .sheet-title { display: block; padding: 8px 6px 6px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--c-muted); }
      .menu button { padding: 14px 12px; border: 1px solid var(--c-line); }
      .menu b { font-size: 15px; }
      .menu button.cancel { display: block; margin-top: 4px; text-align: center; border: 0; font-weight: 600; color: var(--c-muted); }
    }
  `],
})
export class ExportMenuComponent {
  readonly disabled = input(false);
  readonly busy = input(false);
  readonly csv = output<void>();
  readonly pdf = output<void>();
  readonly open = signal(false);

  toggle(): void {
    this.open.update((v) => !v);
  }

  pick(kind: 'csv' | 'pdf'): void {
    this.open.set(false);
    if (kind === 'csv') this.csv.emit();
    else this.pdf.emit();
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    this.open.set(false);
  }
}
