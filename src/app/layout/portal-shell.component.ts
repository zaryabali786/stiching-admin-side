import { ScanReceiveComponent } from '../shared/components/scan-receive/scan-receive.component';
import { PopoverDirective } from '../shared/directives/popover.directive';
import { Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  gridOutline, cubeOutline, documentTextOutline, fileTrayStackedOutline, peopleOutline, cutOutline, pricetagsOutline,
  airplaneOutline, barChartOutline, settingsOutline, downloadOutline, layersOutline, shieldCheckmarkOutline, walletOutline,
  searchOutline, menuOutline, chevronBackOutline, chevronForwardOutline, swapHorizontalOutline, logOutOutline, personCircleOutline,
  notificationsOutline, chatbubblesOutline, helpBuoyOutline, businessOutline, bicycleOutline, shirtOutline, idCardOutline, imagesOutline, colorPaletteOutline, constructOutline, colorFillOutline, chevronDownOutline, checkmarkOutline, albumsOutline, bagHandleOutline, storefrontOutline, cashOutline, starOutline,
  home, homeOutline, cube, fileTrayStacked, documentText, settings, download, layers,
  people, barChart, helpBuoy, wallet, cut, shirt, flame, bagCheck, bagCheckOutline, flameOutline, shieldCheckmark, qrCodeOutline,
} from 'ionicons/icons';
import { filter } from 'rxjs';
import { AuthService } from '../core/services/auth.service';
import { BadgeService } from '../core/services/badge.service';
import { ChatSocketService } from '../core/services/chat-socket.service';
import { LanguageService } from '../core/services/language.service';
import { ApiService } from '../core/services/api.service';
import { ActivePartnerService } from '../core/services/active-partner.service';
import { NotificationBellComponent } from '../shared/components/notification-bell.component';
import { UiHostComponent } from '../shared/components/ui-host.component';

type Portal = 'admin' | 'partner';

interface NavItem {
  path: string;
  label: string;
  urdu?: string;
  icon: string;
  badge?: number;
  /** Partner portal: the permission needed to see this entry (admins always see everything). */
  permission?: string;
  /** Admin portal: the admin module needed to see this entry (a full admin sees all). */
  module?: string;
  /** Admin portal: only a full admin sees this entry (user and role management). */
  fullAdmin?: boolean;
  /** badge tone: amber = needs action, red = problem */
  tone?: 'amber' | 'red';
}

/** One tab of the footer bar (phone / app view of the admin portal). */
interface TabItem {
  path: string;
  label: string;
  urdu?: string;
  icon: string;
  iconActive: string;
  badge?: number;
  tone?: 'amber' | 'red';
  /** Admin module needed to see the tab (the Settings tab is for everybody: it also holds the account and log out). */
  module?: string;
  /** Partner portal: the permission needed to see the tab. */
  permission?: string;
  /** The kind of work this tab is for (partner portal): used to keep a single-purpose role's footer to its own work. */
  area?: 'receiving' | 'production' | 'quality' | 'warehouse' | 'teams' | 'catalogue';
  /** Opens the page already on this view (e.g. a floor worker's own production stage). */
  query?: Record<string, string>;
  /** The tab stays lit on these pages too. */
  also: string[];
}

interface NavGroup {
  label: string;
  urdu?: string;
  items: NavItem[];
}

/** Floor workers see their own production stage in the footer (the staff type decides it, like the scan rules on the server). */
const FLOOR_STAGE = {
  master: { stage: 'cutting', en: 'Cutting', ur: 'کٹنگ', icon: 'cut-outline', iconActive: 'cut' },
  tailor: { stage: 'stitching', en: 'Stitching', ur: 'سلائی', icon: 'shirt-outline', iconActive: 'shirt' },
  pressing: { stage: 'pressing', en: 'Pressing', ur: 'پریسنگ', icon: 'flame-outline', iconActive: 'flame' },
  packing: { stage: 'packed', en: 'Packing', ur: 'پیکنگ', icon: 'bag-check-outline', iconActive: 'bag-check' },
} as const;

const COLLAPSE_KEY = 'v360_sidebar_collapsed';
/** Same width as the drawer sidebar: below this the admin portal gets the footer bar. */
const COMPACT_QUERY = '(max-width: 1024px)';

/**
 * Persistent layout for both portals: sidebar + top bar stay mounted across navigation,
 * only the routed page inside <router-outlet> changes (with a short enter animation).
 */
@Component({
  selector: 'app-portal-shell',
  standalone: true,
  imports: [PopoverDirective, RouterOutlet, RouterLink, RouterLinkActive, IonIcon, NotificationBellComponent, UiHostComponent, ScanReceiveComponent],
  templateUrl: './portal-shell.component.html',
  styleUrls: ['./portal-shell.component.scss'],
})
export class PortalShellComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  readonly badges = inject(BadgeService);
  readonly lang = inject(LanguageService);
  private api = inject(ApiService);
  readonly activePartner = inject(ActivePartnerService);
  /** Creating it here connects the live channel as soon as a portal opens. */
  private chat = inject(ChatSocketService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  readonly portal: Portal = this.route.snapshot.data['portal'] === 'partner' ? 'partner' : 'admin';
  readonly navOpen = signal(false);

  /** Floor staff (cutting, tailoring, QC, pressing, packing) scan articles all day: Scan QR is one tap away on every page of a phone. */
  readonly scanOpen = signal(false);
  readonly canScan = computed(() => this.portal === 'partner' && this.auth.canAny('production.scan', 'quality.scan'));
  readonly collapsed = signal(readCollapsed());
  readonly userMenuOpen = signal(false);
  readonly partnerMenuOpen = signal(false);
  readonly pageTitle = signal('');
  /** Phone / tablet / app width: the footer bar shows and the sidebar keeps only People and Ecommerce. */
  private readonly compactQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(COMPACT_QUERY) : null;
  readonly compact = signal(this.compactQuery?.matches ?? false);
  private readonly onCompactChange = (e: MediaQueryListEvent): void => this.compact.set(e.matches);
  /** Fallback label (platform config) when the signed-in person has no partner, e.g. an admin looking at the partner portal. */
  private readonly configPartnerName = signal('Partner');
  readonly partnerName = computed(() => this.auth.partner()?.name || this.configPartnerName());
  readonly quickSearch = signal('');
  /** Current path (no query), used to hide the floating Messages button on the messages pages. */
  private readonly currentPath = signal(this.router.url.split('?')[0]);
  readonly messagesPath = this.portal === 'partner' ? '/partner/messages' : '/admin/messages';
  readonly showMessagesFab = computed(() => this.auth.can('messages.view') && !this.currentPath().startsWith(this.messagesPath));
  /** Conversations with unread customer messages (from the sidebar badge poll). */
  readonly unreadMessages = computed(() => (this.portal === 'partner' ? this.badges.partner()?.messages : this.badges.admin()?.messages) ?? 0);
  readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');
  readonly isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  private lastPath = '';

  constructor() {
    addIcons({
      gridOutline, cubeOutline, documentTextOutline, fileTrayStackedOutline, peopleOutline, cutOutline, pricetagsOutline,
      airplaneOutline, barChartOutline, settingsOutline, downloadOutline, layersOutline, shieldCheckmarkOutline, walletOutline,
      searchOutline, menuOutline, chevronBackOutline, chevronForwardOutline, swapHorizontalOutline, logOutOutline, personCircleOutline,
      chatbubblesOutline, helpBuoyOutline, businessOutline, bicycleOutline, shirtOutline, idCardOutline, imagesOutline, colorPaletteOutline, constructOutline, colorFillOutline, bagHandleOutline, storefrontOutline, cashOutline, notificationsOutline, starOutline,
      home, homeOutline, cube, fileTrayStacked, documentText, settings, download, layers,
      people, barChart, helpBuoy, wallet, cut, shirt, flame, bagCheck, bagCheckOutline, flameOutline, shieldCheckmark, qrCodeOutline,
    });
    this.compactQuery?.addEventListener('change', this.onCompactChange);
  }

  /**
   * Footer bar on a phone / in the app, built from what THIS person may open (their role's permissions):
   *   - the first four destinations they are allowed, in the order of their daily work, then Settings (account, language, log out);
   *   - a floor worker's own stage comes first: Cutting (master), Stitching (tailor), Quality check (QA), Pressing, Packing;
   *   - everything that does not fit in the footer moves into the sidebar by itself (see compactGroups).
   * Notifications and Messages live in the top bar.
   */
  readonly tabs = computed<TabItem[]>(() => {
    const SLOTS = 4;
    let ordered: TabItem[];
    let settings: TabItem;
    const lead: TabItem[] = [];
    if (this.portal === 'admin') {
      const b = this.badges.admin();
      ordered = [
        { path: '/admin/overview', label: 'Home', icon: 'home-outline', iconActive: 'home', module: 'overview', also: [] },
        { path: '/admin/orders', label: 'Orders', icon: 'cube-outline', iconActive: 'cube', badge: b?.newOrders || b?.orders, tone: 'red', module: 'orders', also: [] },
        { path: '/admin/warehouse', label: 'Warehouse', icon: 'file-tray-stacked-outline', iconActive: 'file-tray-stacked', badge: b?.warehouse, tone: 'amber', module: 'warehouse', also: [] },
        { path: '/admin/invoices', label: 'Invoices', icon: 'document-text-outline', iconActive: 'document-text', badge: b?.invoices, tone: 'amber', module: 'invoices', also: [] },
        { path: '/admin/customers', label: 'Customers', icon: 'people-outline', iconActive: 'people', module: 'customers', also: [] },
        { path: '/admin/reports', label: 'Reports', icon: 'bar-chart-outline', iconActive: 'bar-chart', module: 'reports', also: [] },
        { path: '/admin/support', label: 'Support', icon: 'help-buoy-outline', iconActive: 'help-buoy', module: 'support', also: [] },
      ];
      settings = {
        path: '/admin/menu', label: 'Settings', icon: 'settings-outline', iconActive: 'settings',
        also: ['/admin/settings', '/admin/price-list', '/admin/shipping', '/admin/shopify', '/admin/home-layout', '/admin/theme', '/admin/appearance', '/admin/portal-theme'],
      };
    } else {
      const p = this.badges.partner();
      const staff = this.auth.user()?.staff_type || null;
      const own = staff && staff in FLOOR_STAGE ? FLOOR_STAGE[staff as keyof typeof FLOOR_STAGE] : null;
      if (own) lead.push({ path: '/partner/production', query: { stage: own.stage }, label: own.en, urdu: own.ur, icon: own.icon, iconActive: own.iconActive, permission: 'production.view', also: [] });
      if (staff === 'qa') lead.push({ path: '/partner/quality-check', label: 'Quality', urdu: 'کوالٹی', icon: 'shield-checkmark-outline', iconActive: 'shield-checkmark', badge: p?.qualityCheck, tone: 'amber', permission: 'quality.view', also: [] });
      ordered = [
        ...lead,
        { path: '/partner/overview', label: 'Home', urdu: 'ہوم', icon: 'home-outline', iconActive: 'home', permission: 'overview.view', also: [] },
        { path: '/partner/orders', label: 'Orders', urdu: 'آرڈرز', icon: 'cube-outline', iconActive: 'cube', badge: p?.newOrders, tone: 'red', permission: 'overview.view', also: [] },
        { path: '/partner/receiving', label: 'Receiving', urdu: 'وصولی', icon: 'download-outline', iconActive: 'download', badge: p?.receiving, tone: 'amber', permission: 'receiving.view', area: 'receiving', also: [] },
        { path: '/partner/production', label: 'Production', urdu: 'پیداوار', icon: 'layers-outline', iconActive: 'layers', badge: p?.production, tone: 'amber', permission: 'production.view', area: 'production', also: [] },
        { path: '/partner/quality-check', label: 'Quality', urdu: 'کوالٹی', icon: 'shield-checkmark-outline', iconActive: 'shield-checkmark', badge: p?.qualityCheck, tone: 'amber', permission: 'quality.view', area: 'quality', also: [] },
        { path: '/partner/warehouse', label: 'Warehouse', urdu: 'گودام', icon: 'file-tray-stacked-outline', iconActive: 'file-tray-stacked', badge: p?.warehouse, tone: 'amber', permission: 'warehouse.view', area: 'warehouse', also: [] },
        { path: '/partner/teams', label: 'Teams', urdu: 'ٹیمیں', icon: 'people-outline', iconActive: 'people', permission: 'teams.view', area: 'teams', also: [] },
        { path: '/partner/earnings', label: 'Earnings', urdu: 'کمائی', icon: 'wallet-outline', iconActive: 'wallet', permission: 'earnings.view', also: [] },
        { path: '/partner/articles', label: 'Catalogue', urdu: 'کیٹلاگ', icon: 'shirt-outline', iconActive: 'shirt', permission: 'catalogue.view', area: 'catalogue', also: ['/partner/brands', '/partner/couriers'] },
      ];
      settings = {
        path: '/partner/menu', label: 'Settings', urdu: 'ترتیبات', icon: 'settings-outline', iconActive: 'settings',
        also: ['/partner/notification-center', '/partner/users', '/partner/roles', '/partner/account', '/partner/settings'],
      };
    }
    // A floor worker (cutter, tailor, QC, pressing, packing) sees only their own stage in the footer: no Warehouse or other general pages.
    // Anything else they are allowed to open is still reachable from the sidebar.
    const floor = this.portal === 'partner' && !!this.auth.user()?.staff_type && ['master', 'tailor', 'qa', 'pressing', 'packing'].includes(this.auth.user()!.staff_type as string);
    if (floor) ordered = ordered.slice(0, lead.length);
    // A single-purpose role sees only its own work in the footer: someone who works in Warehouse gets Warehouse, a receiver gets Receiving.
    // "Works in" = holds an action there (receive, book, pass, update...), not just the right to look. Pages they may only look at, and
    // Home / Orders, stay in the sidebar. A manager (works in three or more areas) or a view-only role gets the general footer.
    if (this.portal === 'partner' && !floor) {
      const works = new Set(ordered.filter((t) => t.area && this.worksIn(t.area)).map((t) => t.area));
      if (works.size >= 1 && works.size <= 2) ordered = ordered.filter((t) => t.area && works.has(t.area));
    }
    const seen = new Set<string>();
    const allowed = ordered
      .filter((t) => (!t.module || this.auth.canAdminModule(t.module)) && (!t.permission || this.auth.can(t.permission)))
      // the same page twice (e.g. a tailor's Stitching and the general Production) shows once
      .filter((t) => (seen.has(t.path) ? false : (seen.add(t.path), true)));
    return [...allowed.slice(0, SLOTS), settings];
  });

  /** Does this person do actual work in the area (hold something other than view), as opposed to only looking? */
  private worksIn(area: string): boolean {
    if (this.auth.isAdmin()) return true;
    return [...this.auth.permissions()].some((p) => p.startsWith(area + '.') && p !== `${area}.view`);
  }

  /**
   * The slide-out sidebar on a phone exists only when it has something to show: pages left over from the footer, or the portal
   * switch for an admin. Otherwise there is no menu button and no drawer (language and account are in Settings).
   */
  readonly hasDrawer = computed(() => !this.compact() || this.navGroups().length > 0 || (this.auth.isAdmin() && (this.portal === 'partner' || this.auth.canAdminModule('partners'))));

  /** A footer with Settings alone would be an empty bar: then the sidebar carries everything, Settings included. */
  readonly showFooter = computed(() => this.tabs().length >= 2);

  tabLabel(tab: TabItem): string {
    return this.portal === 'partner' && tab.urdu ? this.lang.t(tab.label, tab.urdu) : tab.label;
  }

  /** Messages sit in the top bar on a phone (the footer has no room for them); the floating button is for wide screens only. */
  readonly showMessagesTop = computed(() => this.auth.can('messages.view'));

  isTabActive(tab: TabItem): boolean {
    const path = this.currentPath();
    return [tab.path, ...tab.also].some((p) => path === p || path.startsWith(p + '/'));
  }

  /** Navigation grouped by job-to-be-done, in the order work flows through the business. */
  readonly navGroups = computed<NavGroup[]>(() => {
    if (this.portal === 'admin') {
      const b = this.badges.admin();
      const adminGroups: NavGroup[] = [
        { label: '', items: [{ path: '/admin/overview', label: 'Overview', icon: 'grid-outline', module: 'overview' }] },
        {
          label: 'Operations',
          items: [
            { path: '/admin/orders', label: 'Orders', icon: 'cube-outline', badge: b?.newOrders || b?.orders, tone: 'red', module: 'orders' },
            { path: '/admin/messages', label: 'Messages', icon: 'chatbubbles-outline', badge: b?.messages, tone: 'amber', module: 'messages' },
            { path: '/admin/support', label: 'Support chat', icon: 'help-buoy-outline', module: 'support' },
            { path: '/admin/warehouse', label: 'Warehouse', icon: 'file-tray-stacked-outline', badge: b?.warehouse, tone: 'amber', module: 'warehouse' },
          ],
        },
        {
          label: 'Finance',
          items: [
            { path: '/admin/invoices', label: 'Invoices', icon: 'document-text-outline', badge: b?.invoices, tone: 'amber', module: 'invoices' },
            { path: '/admin/reports', label: 'Reports', icon: 'bar-chart-outline', module: 'reports' },
          ],
        },
        {
          label: 'Ecommerce',
          items: [
            { path: '/admin/shop-orders', label: 'Shop orders', icon: 'bag-handle-outline', fullAdmin: true },
            { path: '/admin/shop-products', label: 'Shop products', icon: 'storefront-outline', fullAdmin: true },
            { path: '/admin/shop-brands', label: 'Brands', icon: 'business-outline', fullAdmin: true },
            { path: '/admin/shop-commission', label: 'Commission', icon: 'cash-outline', fullAdmin: true },
          ],
        },
        {
          label: 'People',
          items: [
            { path: '/admin/customers', label: 'Customers', icon: 'people-outline', module: 'customers' },
            { path: '/admin/reviews', label: 'Customer Reviews', icon: 'star-outline', module: 'reviews' },
            { path: '/admin/notification-center', label: 'Notification Center', icon: 'notifications-outline', module: 'notification_center' },
            { path: '/admin/partners', label: 'Partners & teams', icon: 'cut-outline', module: 'partners' },
            { path: '/admin/users', label: 'Users', icon: 'id-card-outline', fullAdmin: true },
            { path: '/admin/roles', label: 'Roles & permissions', icon: 'shield-checkmark-outline', fullAdmin: true },
          ],
        },
        {
          label: 'Setup',
          items: [
            { path: '/admin/price-list', label: 'Price list', icon: 'pricetags-outline', module: 'price_list' },
            { path: '/admin/shipping', label: 'Shipping rates', icon: 'airplane-outline', module: 'shipping' },
            { path: '/admin/settings', label: 'Settings', icon: 'settings-outline', module: 'settings' },
            { path: '/admin/shopify', label: 'Shopify stores', icon: 'layers-outline', module: 'settings' },
          ],
        },
        {
          label: 'Build & theming',
          items: [
            { path: '/admin/home-layout', label: 'App build & theme', icon: 'construct-outline', module: 'app_builder' },
            { path: '/admin/portal-theme', label: 'Portal theme', icon: 'color-fill-outline', module: 'portal_theme' },
          ],
        },
      ];
      return this.finish(adminGroups);
    }
    const p = this.badges.partner();
    const partnerGroups: NavGroup[] = [
      { label: '', items: [
        { path: '/partner/overview', label: 'Overview', urdu: 'جائزہ', icon: 'grid-outline', permission: 'overview.view' },
        { path: '/partner/orders', label: 'All orders', urdu: 'تمام آرڈرز', icon: 'cube-outline', badge: p?.newOrders, tone: 'red', permission: 'overview.view' },
      ] },
      {
        label: 'Daily work',
        urdu: 'روزانہ کام',
        items: [
          { path: '/partner/receiving', label: 'Receiving', urdu: 'وصولی', icon: 'download-outline', badge: p?.receiving, tone: 'amber', permission: 'receiving.view' },
          { path: '/partner/production', label: 'Production', urdu: 'پیداوار', icon: 'layers-outline', badge: p?.production, tone: 'amber', permission: 'production.view' },
          { path: '/partner/master-tracking', label: 'Master tracking', urdu: 'ماسٹر ٹریکنگ', icon: 'people-outline', permission: 'production.view' },
          { path: '/partner/quality-check', label: 'Quality check', urdu: 'کوالٹی چیک', icon: 'shield-checkmark-outline', badge: p?.qualityCheck, tone: 'amber', permission: 'quality.view' },
          { path: '/partner/warehouse', label: 'Warehouse', urdu: 'گودام', icon: 'file-tray-stacked-outline', badge: p?.warehouse, tone: 'amber', permission: 'warehouse.view' },
          { path: '/partner/messages', label: 'Messages', urdu: 'پیغامات', icon: 'chatbubbles-outline', badge: p?.messages, tone: 'amber', permission: 'messages.view' },
        ],
      },
      {
        label: 'Catalogue',
        urdu: 'کیٹلاگ',
        items: [
          { path: '/partner/brands', label: 'Brands', urdu: 'برانڈز', icon: 'business-outline', permission: 'catalogue.view' },
          { path: '/partner/couriers', label: 'Couriers', urdu: 'کوریئرز', icon: 'bicycle-outline', permission: 'catalogue.view' },
          { path: '/partner/articles', label: 'Articles', urdu: 'آرٹیکلز', icon: 'shirt-outline', permission: 'catalogue.view' },
        ],
      },
      {
        label: 'Team & money',
        urdu: 'ٹیم اور کمائی',
        items: [
          { path: '/partner/teams', label: 'Teams', urdu: 'ٹیمیں', icon: 'people-outline', permission: 'teams.view' },
          { path: '/partner/earnings', label: 'Earnings', urdu: 'کمائی', icon: 'wallet-outline', permission: 'earnings.view' },
        ],
      },
      {
        label: 'Settings',
        urdu: 'ترتیبات',
        items: [
          { path: '/partner/notification-center', label: 'Notification Center', urdu: 'نوٹیفکیشن سینٹر', icon: 'notifications-outline', permission: 'notifications.view' },
          { path: '/partner/users', label: 'Users', urdu: 'صارفین', icon: 'id-card-outline', permission: 'users.view' },
          { path: '/partner/roles', label: 'Roles & permissions', urdu: 'رولز اور اجازتیں', icon: 'shield-checkmark-outline', permission: 'users.view' },
          { path: '/partner/account', label: 'My account', urdu: 'میرا اکاؤنٹ', icon: 'person-circle-outline' },
        ],
      },
    ];
    return this.finish(partnerGroups);
  });

  /** What this person may open (the server re-checks every request); on a phone the sidebar keeps only what the footer and the top bar do not show. */
  private finish(groups: NavGroup[]): NavGroup[] {
    const allowed = groups
      .map((g) => ({ ...g, items: g.items.filter((i) => (!i.permission || this.auth.can(i.permission)) && (!i.module || this.auth.canAdminModule(i.module)) && (!i.fullAdmin || this.auth.isFullAdmin())) }))
      .filter((g) => g.items.length > 0);
    return this.compact() ? this.compactGroups(allowed) : allowed;
  }

  /**
   * Phone sidebar: the footer already shows its tabs, Settings holds the setup / account pages, and Messages is in the top bar,
   * so the sidebar is whatever is left of this person's pages (admin: People and Ecommerce first, the rest under "More").
   * With no footer (a person who may only open Settings) the setup / account pages stay in the sidebar.
   */
  private compactGroups(groups: NavGroup[]): NavGroup[] {
    const footer = this.showFooter();
    const hubLabels = this.portal === 'admin' ? ['Setup', 'Build & theming'] : ['Settings'];
    const hide = new Set<string>(footer ? this.tabs().map((t) => t.path) : []);
    if (this.showMessagesTop()) hide.add(this.messagesPath);
    const left = groups
      .filter((g) => !footer || !hubLabels.includes(g.label))
      .map((g) => ({ ...g, items: g.items.filter((i) => !hide.has(i.path)) }))
      .filter((g) => g.items.length > 0);
    if (this.portal !== 'admin') return left.map((g) => (g.label === '' ? { ...g, label: 'More' } : g));
    const first = ['People', 'Ecommerce'].flatMap((l) => left.filter((g) => g.label === l));
    const hub = left.filter((g) => hubLabels.includes(g.label));
    const more = left.filter((g) => !['People', 'Ecommerce'].includes(g.label) && !hubLabels.includes(g.label)).flatMap((g) => g.items);
    return [...first, ...(more.length ? [{ label: 'More', items: more }] : []), ...hub];
  }

  readonly searchPlaceholder = computed(() =>
    this.portal === 'admin' ? 'Find order, customer code…' : this.lang.t('Find job card, order or code…', 'آرڈر یا کوڈ تلاش کریں…')
  );

  ngOnInit(): void {
    this.badges.start(this.portal);
    if (this.auth.isAdmin() && this.auth.canAdminModule('partners')) this.activePartner.load();
    this.updateTitle();
    this.lastPath = this.router.url.split('?')[0];

    if (this.portal === 'partner') {
      this.api.get<{ partnerName: string }>('/config').subscribe({
        next: (c) => this.configPartnerName.set(c.partnerName || 'Partner'),
        error: () => undefined,
      });
    }

    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => {
        this.navOpen.set(false);
        this.userMenuOpen.set(false);
        this.updateTitle();
        const path = e.urlAfterRedirects.split('?')[0];
        this.currentPath.set(path);
        if (path === `/${this.portal}/orders`) this.badges.markOrdersSeen();
        if (path !== this.lastPath) this.scroller()?.nativeElement.scrollTo({ top: 0 });
        this.lastPath = path;
      });
  }

  ngOnDestroy(): void {
    this.compactQuery?.removeEventListener('change', this.onCompactChange);
    this.badges.stop();
  }

  label(item: { label: string; urdu?: string }): string {
    return this.portal === 'partner' && item.urdu ? this.lang.t(item.label, item.urdu) : item.label;
  }

  choosePartner(id: string | null): void {
    this.partnerMenuOpen.set(false);
    this.activePartner.select(id);
  }

  toggleCollapsed(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  /** Jump straight to an order / job card: SA-1042 opens it, anything else filters the list. */
  runQuickSearch(): void {
    const q = this.quickSearch().trim();
    if (!q) return;
    if (this.portal === 'admin') {
      const isRef = /^SA-\d+$/i.test(q);
      this.router.navigate(['/admin/orders'], { queryParams: isRef ? { ref: q.toUpperCase() } : { search: q } });
    } else {
      this.router.navigate(['/partner/production'], { queryParams: { search: q } });
    }
    this.quickSearch.set('');
    this.searchBox()?.nativeElement.blur();
  }

  logout(): void {
    this.auth.logout();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.searchBox()?.nativeElement.focus();
    }
    if (e.key === 'Escape') {
      this.userMenuOpen.set(false);
      this.partnerMenuOpen.set(false);
      this.navOpen.set(false);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (this.userMenuOpen() && !target.closest('.user-menu')) this.userMenuOpen.set(false);
    if (this.partnerMenuOpen() && !target.closest('.pm')) this.partnerMenuOpen.set(false);
  }

  private updateTitle(): void {
    let r = this.route;
    while (r.firstChild) r = r.firstChild;
    this.pageTitle.set(r.snapshot.data['title'] || '');
  }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}
