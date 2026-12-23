import { Component, computed, input, output, signal } from '@angular/core';
import { PopoverDirective } from '../directives/popover.directive';

const pad = (n: number): string => String(n).padStart(2, '0');
const iso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysBack = (n: number): Date => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};
const nice = (v: string): string => new Date(`${v}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const QUICK: { label: string; range: () => { from: string; to: string } }[] = [
  { label: 'Today', range: () => ({ from: iso(new Date()), to: iso(new Date()) }) },
  { label: 'Yesterday', range: () => ({ from: iso(daysBack(1)), to: iso(daysBack(1)) }) },
  { label: 'Last 7 days', range: () => ({ from: iso(daysBack(6)), to: iso(new Date()) }) },
  { label: 'Last 30 days', range: () => ({ from: iso(daysBack(29)), to: iso(new Date()) }) },
  { label: 'This month', range: () => { const d = new Date(); return { from: iso(new Date(d.getFullYear(), d.getMonth(), 1)), to: iso(d) }; } },
  { label: 'Last month', range: () => { const d = new Date(); return { from: iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: iso(new Date(d.getFullYear(), d.getMonth(), 0)) }; } },
];

export interface DateRange {
  from: string;
  to: string;
}

/**
 * A date-range filter for a list: a button that shows the chosen days, and a panel with quick choices (Today, Last 7 days …) and exact
 * From / To dates. On a computer the panel hangs under the button; on a phone it comes up as a bottom sheet.
 * <app-date-range-filter label="Created" [from]="q.from" [to]="q.to" (changed)="setRange($event)" />
 * `changed` gives { from, to } (YYYY-MM-DD) or null when the filter is cleared.
 */
@Component({
  selector: 'app-date-range-filter',
  standalone: true,
  imports: [PopoverDirective],
  template: `
    <div class="wrap">
      <button type="button" class="trigger" [class.active]="active()" [attr.aria-expanded]="open()" aria-haspopup="dialog" (click)="toggle()">
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/></svg>
        <span class="txt">{{ summary() }}</span>
        @if (active()) {
          <span class="x" role="button" tabindex="0" aria-label="Clear the dates" (click)="clear($event)" (keydown.enter)="clear($event)">×</span>
        } @else {
          <svg class="chev" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        }
      </button>
      @if (open()) {
        <div class="pop-panel" role="dialog" [attr.aria-label]="label() + ' dates'" appPopover (popoverDismiss)="open.set(false)">
          <strong class="title">{{ label() }} date</strong>
          <div class="quick">
            @for (q of quick; track q.label) {
              <button type="button" class="qchip" (click)="pickQuick(q)">{{ q.label }}</button>
            }
          </div>
          <div class="dates">
            <label><span>From</span><input type="date" class="input" [value]="draftFrom()" [max]="draftTo() || today" (input)="draftFrom.set($any($event.target).value)" /></label>
            <label><span>To</span><input type="date" class="input" [value]="draftTo()" [min]="draftFrom()" [max]="today" (input)="draftTo.set($any($event.target).value)" /></label>
          </div>
          <p class="sum" [class.bad]="!valid()">
            @if (valid()) { {{ days() }} day{{ days() === 1 ? '' : 's' }} selected } @else { Pick a start date and an end date (not in the future). }
          </p>
          <div class="foot">
            @if (active()) { <button type="button" class="btn btn-ghost btn-sm" (click)="clear($event)">Clear</button> }
            <span class="grow"></span>
            <button type="button" class="btn btn-ghost btn-sm" (click)="open.set(false)">Cancel</button>
            <button type="button" class="btn btn-primary btn-sm" [disabled]="!valid()" (click)="apply()">Apply</button>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: inline-block; min-width: 0; }
    .wrap { position: relative; }
    .trigger { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; max-width: 100%; padding: 0 14px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-surface); color: var(--c-ink); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
    .trigger svg { flex: none; color: var(--c-muted); }
    .trigger .txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .trigger.active { border-color: var(--c-dark-2); background: color-mix(in srgb, var(--c-dark-2) 8%, var(--c-surface)); }
    .trigger.active svg { color: var(--c-dark-2); }
    .x { flex: none; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; font-size: 17px; line-height: 1; color: var(--c-muted); }
    .x:hover { background: rgba(0,0,0,.08); color: var(--c-ink); }
    .pop-panel { position: absolute; top: calc(100% + 8px); right: 0; z-index: 900; width: 340px; max-width: calc(100vw - 16px); padding: 16px; display: grid; gap: 14px; background: var(--c-surface); border: 1px solid var(--c-line); border-radius: 16px; box-shadow: var(--shadow-lg, 0 16px 40px rgba(0,0,0,.18)); }
    .title { font-size: 14px; }
    .quick { display: flex; flex-wrap: wrap; gap: 6px; }
    .qchip { padding: 8px 13px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg-soft); color: var(--c-ink-2); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
    .qchip:hover { background: var(--c-dark-2); border-color: var(--c-dark-2); color: var(--portal-on-primary, #fff); }
    .dates { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .dates label { display: grid; gap: 5px; font-size: 11.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--c-muted); }
    .dates .input { font-size: 14px; min-height: 44px; text-transform: none; letter-spacing: 0; }
    .sum { margin: 0; font-size: 12.5px; color: var(--c-muted); }
    .sum.bad { color: var(--c-amber); }
    .foot { display: flex; align-items: center; gap: 8px; }
    .grow { flex: 1; }
  `],
})
export class DateRangeFilterComponent {
  readonly label = input('Date');
  readonly from = input('');
  readonly to = input('');
  readonly changed = output<DateRange | null>();

  readonly open = signal(false);
  readonly draftFrom = signal('');
  readonly draftTo = signal('');
  readonly today = iso(new Date());
  readonly quick = QUICK;

  readonly active = computed(() => !!this.from() && !!this.to());
  readonly summary = computed(() => {
    const f = this.from();
    const t = this.to();
    if (!f || !t) return this.label();
    return f === t ? nice(f) : `${nice(f)} – ${nice(t)}`;
  });
  readonly days = computed(() => {
    const f = this.draftFrom();
    const t = this.draftTo();
    return f && t && t >= f ? Math.round((Date.parse(t) - Date.parse(f)) / 86_400_000) + 1 : 0;
  });
  readonly valid = computed(() => this.days() > 0 && this.draftTo() <= this.today);

  toggle(): void {
    if (!this.open()) {
      this.draftFrom.set(this.from() || '');
      this.draftTo.set(this.to() || '');
    }
    this.open.update((v) => !v);
  }

  pickQuick(q: { range: () => DateRange }): void {
    const r = q.range();
    this.draftFrom.set(r.from);
    this.draftTo.set(r.to);
  }

  apply(): void {
    if (!this.valid()) return;
    this.open.set(false);
    this.changed.emit({ from: this.draftFrom(), to: this.draftTo() });
  }

  clear(e?: Event): void {
    e?.stopPropagation();
    this.open.set(false);
    this.changed.emit(null);
  }
}
