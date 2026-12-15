import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, Subject, Subscription, catchError, interval, of, startWith, switchMap, tap } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

interface NewOrderStats {
  /** orders created since this person last looked at the Orders page */
  newOrders?: number;
  /** when the newest order was created */
  latestOrderAt?: string | null;
}

export interface AdminBadges extends NewOrderStats {
  invoices: number;
  warehouse: number;
  orders: number;
  /** conversations with unread customer messages */
  messages?: number;
}

export interface PartnerBadges extends NewOrderStats {
  receiving: number;
  /** articles waiting in Production's "To assign" tab */
  production?: number;
  qualityCheck: number;
  warehouse: number;
  /** conversations with unread customer messages */
  messages?: number;
}

/**
 * Sidebar counters. Each layout starts/stops polling for its own portal;
 * pages call `refresh()` after an action that changes a count.
 */
@Injectable({ providedIn: 'root' })
export class BadgeService {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);

  private arrived = new Subject<void>();
  /** Emits when an order newer than any seen so far appears, so an open Orders list can reload itself. */
  readonly orderArrived$ = this.arrived.asObservable();
  private latestOrderAt: string | null | undefined;

  readonly admin = signal<AdminBadges | null>(null);
  readonly partner = signal<PartnerBadges | null>(null);

  private sub?: Subscription;
  private portal: 'admin' | 'partner' | null = null;

  start(portal: 'admin' | 'partner'): void {
    this.stop();
    this.portal = portal;
    this.latestOrderAt = undefined;
    // new orders are pushed over the socket; this poll covers a dropped connection
    this.sub = interval(30_000)
      .pipe(
        startWith(0),
        switchMap(() => this.fetch())
      )
      .subscribe();
  }

  stop(): void {
    this.sub?.unsubscribe();
    this.sub = undefined;
    this.portal = null;
  }

  refresh(): void {
    this.fetch().subscribe();
  }

  /** The Orders page was opened: everything up to the newest order counts as seen. */
  markOrdersSeen(): void {
    if (!this.portal) return;
    if (this.latestOrderAt) this.writeSeen(this.portal, this.latestOrderAt);
    this.admin.update((b) => b && { ...b, newOrders: 0 });
    this.partner.update((b) => b && { ...b, newOrders: 0 });
  }

  private fetch(): Observable<unknown> {
    const portal = this.portal;
    if (!portal) return of(null);
    const since = this.readSeen(portal);
    return this.api.get<AdminBadges & PartnerBadges>(`/${portal}/badges`, since ? { orders_since: since } : undefined).pipe(
      tap((b) => {
        const badges = this.trackOrders(portal, b);
        if (portal === 'admin') this.admin.set(badges);
        else this.partner.set(badges);
      }),
      catchError(() => of(null))
    );
  }

  private trackOrders<T extends NewOrderStats>(portal: 'admin' | 'partner', badges: T): T {
    const latest = badges.latestOrderAt;
    if (latest === undefined) return badges;
    const previous = this.latestOrderAt;
    this.latestOrderAt = latest;
    const viewing = this.router.url.split('?')[0] === `/${portal}/orders`;
    // the first visit starts from zero instead of counting the whole history
    const first = !this.readSeen(portal);
    if (first || viewing) this.writeSeen(portal, latest ?? '1970-01-01T00:00:00Z');
    if (previous !== undefined && latest && (!previous || Date.parse(latest) > Date.parse(previous))) this.arrived.next();
    return viewing ? { ...badges, newOrders: 0 } : badges;
  }

  private seenKey(portal: string): string {
    return `stx_orders_seen:${portal}:${this.auth.user()?.id ?? ''}`;
  }

  private readSeen(portal: string): string | null {
    try {
      return localStorage.getItem(this.seenKey(portal));
    } catch {
      return null;
    }
  }

  private writeSeen(portal: string, value: string): void {
    try {
      localStorage.setItem(this.seenKey(portal), value);
    } catch {
      /* storage unavailable: the count simply starts again next time */
    }
  }
}
