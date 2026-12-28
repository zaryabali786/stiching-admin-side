import { Age, AgeSortComponent } from '../../../shared/components/age-sort.component';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { IonSpinner } from '@ionic/angular';
import { ChatSocketService } from '../../../core/services/chat-socket.service';
import { ApiService } from '../../../core/services/api.service';
import { BadgeService } from '../../../core/services/badge.service';
import { UiService } from '../../../core/services/ui.service';
import { TimeAgoPipe } from '../../../shared/pipes';
import { VoicePlayerComponent } from '../../../shared/components/chat-panel/voice-player.component';

interface Conversation {
  customer_id: string;
  customer_name: string | null;
  email: string | null;
  customer_code: string | null;
  unread: number;
  last_body: string;
  last_role: 'customer' | 'admin';
  last_at: string;
}

interface SupportMsg {
  id: string;
  customer_id: string;
  sender_role: 'customer' | 'admin';
  /** 'voice' = a recording (see `audio`), no text. */
  kind?: 'text' | 'voice';
  body: string | null;
  audio?: { url: string; duration: number | null; mime: string } | null;
  client_msg_id?: string | null;
  read_at: string | null;
  created_at: string;
}

interface Customer {
  id: string;
  full_name: string | null;
  email: string | null;
  customer_code: string | null;
}

const dayLabel = (d: Date): string => {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

/** General chat with customers (not about any order): conversations on the left, the open thread on the right; on a phone each takes the whole screen. */
@Component({
  selector: 'app-admin-support',
  standalone: true,
  imports: [AgeSortComponent, FormsModule, DatePipe, IonSpinner, TimeAgoPipe, VoicePlayerComponent],
  template: `
    <div class="page" [class.has-thread]="!!currentId()">
      <header class="page-header head">
        <div>
          <span class="eyebrow">Customers</span>
          <h1>Support chat</h1>
          <p class="subtitle">General messages from customers, not about a particular order.</p>
        </div>
      </header>

      <div class="layout" [class.open]="!!currentId()">
        <section class="card list-col" aria-label="Conversations">
          <label class="search">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4"/></svg>
            <input type="search" placeholder="Search name, email or code…" aria-label="Search conversations" [ngModel]="search()" (ngModelChange)="onSearch($event)" />
          </label>
          <app-age-sort class="age" [value]="age()" (changed)="age.set($event); loadList(true)" />
          @if (loading() && !conversations().length) {
            <ul class="convs" aria-hidden="true">
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <li class="conv skel"><span class="avatar sk"></span><span class="txt"><span class="sk line w60"></span><span class="sk line w90"></span></span></li>
              }
            </ul>
          } @else if (!conversations().length) {
            <p class="muted none">{{ search() ? 'No conversation matches your search.' : 'No customer has written yet.' }}</p>
          } @else {
            <ul class="convs">
              @for (c of conversations(); track c.customer_id) {
                <li>
                  <button type="button" class="conv" [class.active]="c.customer_id === currentId()" [class.unread-row]="c.unread > 0" (click)="select(c.customer_id)">
                    <span class="avatar" aria-hidden="true" [style.background]="tint(c.customer_name || c.email)">{{ initial(c.customer_name, c.email) }}</span>
                    <span class="txt">
                      <span class="top"><strong>{{ c.customer_name || c.email }}</strong><time>{{ c.last_at | timeAgo }}</time></span>
                      <span class="prev">{{ c.last_role === 'admin' ? 'You: ' : '' }}{{ c.last_body }}</span>
                    </span>
                    @if (c.unread > 0) { <span class="unread" [attr.aria-label]="c.unread + ' unread'">{{ c.unread }}</span> }
                  </button>
                </li>
              }
            </ul>
          }
        </section>

        <section class="card thread-col" aria-label="Conversation">
          @if (currentId()) {
            <div class="thread-head">
              <button type="button" class="back" (click)="select(null)" aria-label="Back to conversations">
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="m15 5-7 7 7 7"/></svg>
              </button>
              <span class="avatar sm" aria-hidden="true" [style.background]="tint(headName())">{{ initial(headName(), null) }}</span>
              <div class="who">
                <strong>{{ headName() }}</strong>
                <span class="muted small">{{ headSub() }}</span>
              </div>
            </div>
            <div class="msgs" #msgsEl role="log" aria-live="polite">
              @if (hasMore()) {
                <button type="button" class="earlier" (click)="loadEarlier()" [disabled]="earlierLoading()">
                  @if (earlierLoading()) { <ion-spinner name="crescent" /> } Load earlier messages
                </button>
              }
              @if (threadLoading() && !messages().length) {
                <div class="sk-thread" aria-hidden="true">
                  <span class="sk bub l"></span><span class="sk bub r"></span><span class="sk bub l short"></span><span class="sk bub r short"></span>
                </div>
              } @else if (!messages().length) {
                <p class="center muted">No messages yet.</p>
              }
              @for (it of items(); track it.m.id) {
                @if (it.day) { <div class="day"><span>{{ it.day }}</span></div> }
                <div class="row" [class.mine]="it.m.sender_role === 'admin'">
                  <div class="bubble">
                    @if (it.m.kind === 'voice' && it.m.audio) {
                      <app-voice-player [url]="it.m.audio.url" [duration]="it.m.audio.duration ?? 0" [mime]="it.m.audio.mime" [mine]="it.m.sender_role === 'admin'" />
                    } @else {
                      <span class="body">{{ it.m.body }}</span>
                    }
                    <span class="meta">{{ it.m.created_at | date: 'h:mm a' }}@if (it.m.sender_role === 'admin' && it.m.read_at) { · seen }</span>
                  </div>
                </div>
              }
            </div>
            <form class="composer" (ngSubmit)="send()">
              <textarea #box class="textarea" rows="1" maxlength="4000" placeholder="Write a reply…" aria-label="Reply" name="reply" [ngModel]="text()" (ngModelChange)="text.set($event); grow(box)" (keydown.enter)="onEnter($any($event))"></textarea>
              <button type="submit" class="send" [disabled]="!text().trim() || sending()" aria-label="Send reply">
                @if (sending()) { <ion-spinner name="crescent" /> } @else {
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z"/></svg>
                }
              </button>
            </form>
          } @else {
            <div class="center muted">Choose a conversation to read and reply.</div>
          }
        </section>
      </div>
    </div>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 16px; min-height: 60vh; min-width: 0; }
    .list-col, .thread-col { display: flex; flex-direction: column; gap: 10px; min-height: 0; min-width: 0; }
    :host { display: block; min-width: 0; max-width: 100%; }
    .thread-col { height: 70vh; }
    .search { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 12px; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-surface); color: var(--c-muted); }
    .search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font: inherit; font-size: 16px; color: var(--c-ink); }
    .age { display: flex; margin-top: 10px; }
    .search:focus-within { border-color: var(--c-dark-2); }
    .convs { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; min-width: 0; }
    .convs li { min-width: 0; }
    .conv { width: 100%; min-height: 64px; display: flex; align-items: center; gap: 12px; padding: 10px 12px; text-align: left; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-surface); cursor: pointer; font: inherit; color: inherit; }
    .conv.active, .conv:hover { border-color: var(--c-dark-2); }
    .conv.unread-row .prev { color: var(--c-ink); font-weight: 600; }
    .conv.skel { cursor: default; border-color: transparent; }
    .avatar { flex: none; width: 42px; height: 42px; border-radius: 50%; background: var(--c-dark-2); color: var(--portal-on-primary, #fff); display: flex; align-items: center; justify-content: center; font-weight: 700; }
    .avatar.sm { width: 36px; height: 36px; font-size: 14px; }
    .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; min-width: 0; time { font-size: 11px; color: var(--c-muted); flex: none; } strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
    .prev { font-size: 13px; color: var(--c-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .unread { flex: none; align-self: center; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px; background: var(--c-danger, #c63d2a); color: #fff; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
    .sk { display: block; background: linear-gradient(90deg, var(--c-hover, #eee) 25%, rgba(255,255,255,.7) 50%, var(--c-hover, #eee) 75%); background-size: 200% 100%; animation: sk 1.2s linear infinite; border-radius: 8px; }
    .avatar.sk { background-color: var(--c-hover, #eee); }
    .sk.line { height: 11px; } .w60 { width: 60%; } .w90 { width: 90%; }
    @keyframes sk { to { background-position: -200% 0; } }
    .sk-thread { display: flex; flex-direction: column; gap: 10px; padding: 6px 0; }
    .sk.bub { height: 44px; width: 62%; border-radius: 16px; } .sk.bub.r { align-self: flex-end; } .sk.bub.short { width: 38%; height: 36px; }
    .thread-head { display: flex; align-items: center; gap: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--c-line); }
    .who { display: flex; flex-direction: column; min-width: 0; strong, span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
    .back { display: none; flex: none; width: 40px; height: 40px; margin-left: -6px; border: 0; border-radius: 50%; background: transparent; color: var(--c-ink); cursor: pointer; align-items: center; justify-content: center; }
    .back:active { background: var(--c-hover); }
    .msgs { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; padding: 6px 4px; }
    .earlier { align-self: center; border: 1px solid var(--c-line); background: var(--c-surface); border-radius: 999px; padding: 7px 14px; font: inherit; font-size: 13px; color: var(--c-ink); cursor: pointer; display: inline-flex; gap: 6px; align-items: center; }
    .day { align-self: center; margin: 8px 0 2px; span { font-size: 11.5px; font-weight: 600; color: var(--c-muted); background: var(--c-hover, #f1f1f1); border-radius: 999px; padding: 3px 10px; } }
    .row { display: flex; }
    .row.mine { justify-content: flex-end; }
    .bubble { max-width: min(78%, 520px); padding: 9px 12px 6px; border-radius: 16px 16px 16px 4px; background: var(--c-surface-3, #eee); color: var(--c-ink); display: flex; flex-direction: column; gap: 3px; }
    .mine .bubble { background: var(--c-dark-2); color: var(--portal-on-primary, #fff); border-radius: 16px 16px 4px 16px; }
    .body { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.4; font-size: 15px; }
    .meta { font-size: 11px; opacity: 0.7; align-self: flex-end; }
    .composer { display: flex; gap: 8px; align-items: flex-end; border-top: 1px solid var(--c-line); padding-top: 10px; }
    .composer textarea { flex: 1; min-width: 0; resize: none; max-height: 140px; min-height: 44px; border-radius: 22px; padding: 11px 16px; font-size: 16px; line-height: 1.35; }
    .send { flex: none; width: 46px; height: 46px; border: 0; border-radius: 50%; background: var(--c-dark-2); color: var(--portal-on-primary, #fff); display: flex; align-items: center; justify-content: center; cursor: pointer; }
    .send:disabled { opacity: .4; cursor: default; }
    .center { margin: auto; padding: 24px; text-align: center; }
    .none { padding: 12px; }

    /* Phone / tablet: one screen at a time. The conversation list, then the open chat fills the whole screen like a messaging app. */
    @media (max-width: 800px) {
      .layout { grid-template-columns: minmax(0, 1fr); gap: 0; }
      .layout.open .list-col { display: none; }
      .layout:not(.open) .thread-col { display: none; }
      .page.has-thread .head { display: none; }
      .thread-col { position: fixed; inset: 0; z-index: 950; height: auto; border-radius: 0; border: 0; gap: 0; padding: 0; background: var(--c-bg, #fff); box-shadow: none; }
      .thread-head { padding: calc(10px + env(safe-area-inset-top, 0px)) 12px 10px; background: var(--c-surface); }
      .msgs { padding: 10px 12px; background: var(--c-bg, #f7f7f7); }
      .composer { padding: 8px 10px calc(8px + env(safe-area-inset-bottom, 0px)); background: var(--c-surface); }
      .back { display: flex; }
      .bubble { max-width: 84%; }
      .list-col { padding: 0; gap: 0; border: 0; background: transparent; box-shadow: none; }
      .age { margin: 0 0 10px; }
      .search { margin: 2px 0 10px; height: 46px; border-radius: 14px; background: var(--c-surface); }
      .convs { gap: 0; background: var(--c-surface); border: 1px solid var(--c-line); border-radius: 16px; overflow: hidden; }
      .conv { border: 0; border-radius: 0; border-bottom: 1px solid var(--c-line); min-height: 72px; padding: 12px 14px; }
      .convs li:last-child .conv { border-bottom: 0; }
      .conv.active, .conv:hover { border-color: var(--c-line); background: var(--c-hover, #f6f6f6); }
      .conv.unread-row { background: color-mix(in srgb, var(--c-dark-2) 6%, var(--c-surface)); }
      .conv.unread-row .top strong { font-weight: 800; }
      .conv.unread-row .top time { color: var(--c-dark-2); font-weight: 700; }
      .avatar { width: 46px; height: 46px; font-size: 17px; }
      .top strong { font-size: 15px; }
      .prev { font-size: 13.5px; }
    }
    @media (prefers-reduced-motion: reduce) { .sk { animation: none; } }
  `,
})
export class AdminSupportPage implements OnInit {
  private api = inject(ApiService);
  private socket = inject(ChatSocketService);
  private badges = inject(BadgeService);
  private ui = inject(UiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  readonly conversations = signal<Conversation[]>([]);
  readonly loading = signal(true);
  readonly search = signal('');
  readonly age = signal<Age | null>(null);
  readonly currentId = signal<string | null>(null);
  readonly current = signal<Customer | null>(null);
  readonly messages = signal<SupportMsg[]>([]);
  readonly threadLoading = signal(false);
  readonly text = signal('');
  readonly sending = signal(false);
  readonly hasMore = signal(false);
  readonly earlierLoading = signal(false);
  /** Threads already opened this session: opening one again shows it at once, then refreshes quietly. */
  private cache = new Map<string, { customer: Customer; messages: SupportMsg[]; hasMore: boolean }>();
  private static readonly PAGE = 30;

  /** Messages with a day label before the first message of each day. */
  readonly items = computed(() => {
    let last = '';
    return this.messages().map((m) => {
      const d = new Date(m.created_at);
      const key = d.toDateString();
      const day = key === last ? null : dayLabel(d);
      last = key;
      return { m, day };
    });
  });

  initial(name: string | null | undefined, email: string | null | undefined): string {
    return (name || email || '?').trim().charAt(0).toUpperCase() || '?';
  }
  /** A steady colour per person so the list is easy to scan. */
  tint(seed: string | null | undefined): string {
    let h = 0;
    for (const ch of seed || '?') h = (h * 31 + ch.charCodeAt(0)) % 360;
    return `hsl(${h} 45% 38%)`;
  }
  headName(): string {
    const c = this.current();
    const row = this.conversations().find((x) => x.customer_id === this.currentId());
    return c?.full_name || c?.email || row?.customer_name || row?.email || 'Customer';
  }
  headSub(): string {
    const c = this.current();
    const row = this.conversations().find((x) => x.customer_id === this.currentId());
    const code = c?.customer_code ?? row?.customer_code;
    const email = c?.email ?? row?.email;
    return [code, email].filter(Boolean).join(' · ');
  }
  grow(el: HTMLTextAreaElement): void {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 140) + 'px';
  }
  private msgsEl = viewChild<ElementRef<HTMLElement>>('msgsEl');
  private searchTimer?: ReturnType<typeof setTimeout>;
  private keepScroll = false;

  constructor() {
    effect(() => {
      this.messages();
      untracked(() => setTimeout(() => {
        if (this.keepScroll) return;
        const el = this.msgsEl()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      }));
    });
  }

  ngOnInit(): void {
    this.loadList();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      const id = q.get('customer');
      if (id !== this.currentId()) this.open(id);
    });
    this.socket.on('support:new' as never).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((m: unknown) => this.onLive(m as SupportMsg));
    this.socket.on('support:read' as never).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e: unknown) => {
      const ev = e as { customerId: string; readerRole: string; readAt: string };
      if (ev.customerId === this.currentId() && ev.readerRole === 'customer') {
        this.messages.update((l) => l.map((m) => (m.sender_role === 'admin' && !m.read_at ? { ...m, read_at: ev.readAt } : m)));
      }
    });
    this.socket.reconnected$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadList(true);
      const id = this.currentId();
      if (id) this.open(id, true);
    });
  }

  loadList(silent = false): void {
    if (!silent) this.loading.set(true);
    this.api.get<{ conversations: Conversation[] }>('/admin/support/conversations', { search: this.search() || undefined, age: this.age() ?? undefined }).subscribe({
      next: (r) => {
        this.conversations.set(r.conversations);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.ui.error(e);
      },
    });
  }

  onSearch(text: string): void {
    this.search.set(text);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.loadList(true), 300);
  }

  select(id: string | null): void {
    void this.router.navigate([], { queryParams: { customer: id }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private open(id: string | null, silent = false): void {
    this.currentId.set(id);
    if (!id) {
      this.current.set(null);
      this.messages.set([]);
      this.hasMore.set(false);
      return;
    }
    const cached = this.cache.get(id);
    if (cached) {
      // seen before: show it at once, refresh in the background
      this.current.set(cached.customer);
      this.messages.set(cached.messages);
      this.hasMore.set(cached.hasMore);
      this.threadLoading.set(false);
    } else {
      this.current.set(null);
      this.messages.set([]);
      this.hasMore.set(false);
      if (!silent) this.threadLoading.set(true);
    }
    this.api.get<{ customer: Customer; messages: SupportMsg[]; hasMore?: boolean }>(`/admin/support/${id}/messages`, { limit: AdminSupportPage.PAGE }).subscribe({
      next: (r) => {
        const more = !!r.hasMore;
        this.cache.set(id, { customer: r.customer, messages: r.messages, hasMore: more });
        if (this.currentId() !== id) return;
        this.current.set(r.customer);
        // keep what was loaded earlier by "Load earlier" when the fresh page overlaps it
        const known = this.messages();
        const firstFresh = r.messages[0]?.created_at;
        const older = firstFresh ? known.filter((m) => m.created_at < firstFresh) : [];
        this.messages.set([...older, ...r.messages]);
        this.hasMore.set(older.length ? this.hasMore() : more);
        this.threadLoading.set(false);
        this.markRead(id);
      },
      error: (e) => {
        this.threadLoading.set(false);
        this.ui.error(e);
      },
    });
  }

  loadEarlier(): void {
    const id = this.currentId();
    const oldest = this.messages()[0]?.created_at;
    if (!id || !oldest || this.earlierLoading()) return;
    this.earlierLoading.set(true);
    this.api.get<{ messages: SupportMsg[]; hasMore?: boolean }>(`/admin/support/${id}/messages`, { limit: AdminSupportPage.PAGE, before: oldest }).subscribe({
      next: (r) => {
        this.earlierLoading.set(false);
        if (this.currentId() !== id) return;
        const el = this.msgsEl()?.nativeElement;
        const keep = el ? el.scrollHeight - el.scrollTop : 0;
        this.keepScroll = true;
        this.messages.update((l) => [...r.messages.filter((m) => !l.some((x) => x.id === m.id)), ...l]);
        this.hasMore.set(!!r.hasMore);
        // stay where the reader was, not at the newest message
        setTimeout(() => { if (el) el.scrollTop = el.scrollHeight - keep; this.keepScroll = false; });
      },
      error: (e) => {
        this.earlierLoading.set(false);
        this.ui.error(e);
      },
    });
  }

  private markRead(id: string): void {
    this.api.post(`/admin/support/${id}/read`).subscribe({
      next: () => {
        this.conversations.update((l) => l.map((c) => (c.customer_id === id ? { ...c, unread: 0 } : c)));
        this.badges.refresh();
      },
      error: () => undefined,
    });
  }

  private onLive(m: SupportMsg): void {
    if (m.customer_id === this.currentId()) {
      this.messages.update((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
      if (m.sender_role === 'customer') this.markRead(m.customer_id);
    }
    this.loadList(true);
  }

  onEnter(e: KeyboardEvent): void {
    if (e.shiftKey) return;
    e.preventDefault();
    this.send();
  }

  send(): void {
    const id = this.currentId();
    const body = this.text().trim();
    if (!id || !body || this.sending()) return;
    this.sending.set(true);
    this.api.post<{ message: SupportMsg }>(`/admin/support/${id}/messages`, { body, client_msg_id: crypto.randomUUID() }).subscribe({
      next: ({ message }) => {
        this.sending.set(false);
        this.text.set('');
        const ta = document.querySelector<HTMLTextAreaElement>('.composer textarea');
        if (ta) ta.style.height = 'auto';
        this.messages.update((l) => (l.some((x) => x.id === message.id) ? l : [...l, message]));
        this.loadList(true);
      },
      error: (e) => {
        this.sending.set(false);
        this.ui.error(e);
      },
    });
  }
}
