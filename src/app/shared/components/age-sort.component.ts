import { Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { LanguageService } from '../../core/services/language.service';

export type Age = 'newest' | 'oldest';

/** The Newest / Oldest choice in the page address (?age=), sent to the API as it is; null = the list's own order. */
export function ageParam(p: ParamMap): Age | null {
  const v = p.get('age');
  return v === 'newest' || v === 'oldest' ? v : null;
}

/**
 * "Newest | Oldest" switch of a list. The server sorts, so it is right across all pages, not only the rows on the screen.
 * It keeps the choice in the page address and goes back to page 1; the page reads it with `ageParam`.
 *
 * <app-age-sort />                          the list is newest first by itself
 * <app-age-sort initial="oldest" />         a work queue: oldest first by itself
 * <app-age-sort initial="" />               the list has another order (name, board position): nothing is on until chosen, a second press turns it off
 * <app-age-sort by="sort" />                a table with sortable headings: uses its ?sort=created_at&dir= instead of ?age=
 * <app-age-sort [value]="x" (changed)=".." />  a page without address parameters keeps the choice itself
 */
@Component({
  selector: 'app-age-sort',
  standalone: true,
  template: `
    <div class="seg" role="group" [attr.aria-label]="lang.t('Sort by date', 'تاریخ کے حساب سے ترتیب')">
      <button type="button" [class.on]="current() === 'newest'" [attr.aria-pressed]="current() === 'newest'" (click)="pick('newest')">
        <span aria-hidden="true">↓</span> <span [class.urdu]="lang.isUrdu()">{{ lang.t('Newest', 'نئے پہلے') }}</span>
      </button>
      <button type="button" [class.on]="current() === 'oldest'" [attr.aria-pressed]="current() === 'oldest'" (click)="pick('oldest')">
        <span aria-hidden="true">↑</span> <span [class.urdu]="lang.isUrdu()">{{ lang.t('Oldest', 'پرانے پہلے') }}</span>
      </button>
    </div>
  `,
  styles: [`
    :host { display: inline-flex; flex: none; }
    .seg { display: inline-flex; width: 100%; padding: 3px; gap: 2px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-surface); }
    button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 34px; padding: 0 14px; border: 0; border-radius: 999px; background: none; color: var(--c-muted); font: inherit; font-size: 13px; font-weight: 600; white-space: nowrap; cursor: pointer; }
    button:hover:not(.on) { color: var(--c-ink); }
    button.on { background: var(--c-dark-2); color: var(--portal-on-primary, #fff); }
    button:focus-visible { outline: 2px solid var(--c-dark-2); outline-offset: 2px; }
    @media (max-width: 700px) { :host { display: flex; } button { min-height: 38px; } }
  `],
})
export class AgeSortComponent {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  readonly lang = inject(LanguageService);

  readonly initial = input<Age | ''>('newest');
  readonly by = input<'age' | 'sort'>('age');
  /** Set (null included) when the page keeps the choice itself. */
  readonly value = input<Age | null | undefined>(undefined);
  readonly changed = output<Age | null>();

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  readonly current = computed<Age | ''>(() => {
    const own = this.value();
    if (own !== undefined) return own ?? this.initial();
    const p = this.params();
    if (this.by() === 'sort') {
      if ((p.get('sort') || 'created_at') !== 'created_at') return '';
      return p.get('dir') === 'asc' ? 'oldest' : 'newest';
    }
    return ageParam(p) ?? this.initial();
  });

  pick(age: Age): void {
    let next: Age | null = age;
    if (this.current() === age) {
      if (this.initial() !== '') return; // already in this order
      next = null;
    }
    if (this.value() !== undefined) {
      this.changed.emit(next);
      return;
    }
    const queryParams = this.by() === 'sort'
      ? { sort: next === 'oldest' ? 'created_at' : null, dir: next === 'oldest' ? 'asc' : null, page: null }
      : { age: next, page: null };
    this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
