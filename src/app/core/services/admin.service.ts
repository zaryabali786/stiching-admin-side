import type { CodSummary } from './partner.service';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiService, toParams } from './api.service';
import { VoiceNote } from '../models/chat.models';
import { ApprovalStatus } from '../utils/approval';
import { ApiEnvelope, ListParams, OrderStatus, Paged, Profile } from '../models/api.models';

/* ═══════════════════════════════════════════════════════════════════════════
   Shapes returned by the /admin API (see backend/API.md)
   ═══════════════════════════════════════════════════════════════════════════ */

/** Result of a write that should show the API's own success message. */
export interface ApiResult<T> {
  data: T;
  message: string;
}

// ── Overview ──
export type OverviewPeriod = 'this_week' | 'this_month' | '6_months';

export interface NeedsActionItem {
  id: string;
  code: string;
  title: string;
  subtext: string;
  actionType: 'INVOICE' | 'RECEIVE' | 'OPEN';
  link: string;
  queryParams: Record<string, string> | null;
}

export interface AdminOverview {
  period: OverviewPeriod;
  ordersInPeriod: number;
  internationalOrders: number;
  inProduction: number;
  waitingForInvoice: number;
  awaitingPayment: number;
  awaitingPaymentPkr: number;
  delayedOrders: number;
  ordersPerMonth: { month: string; key: string; international: number; pakistan: number; intlPct: number; pkPct: number }[];
  whereOrdersShip: { country: string; count: number; pct: number }[];
  ordersByStatus: { key: string; status: string; count: number; pct: number }[];
  needsAction: NeedsActionItem[];
}

// ── Customizable dashboard ──
export interface DashPoint { label: string; value: number }
export interface DashboardData {
  days: number;
  custom?: boolean;
  from?: string | null;
  to?: string | null;
  kpis: Record<string, number | null> & { ordersChangePct: number | null; revenueChangePct: number | null };
  ordersTrend: DashPoint[];
  revenueTrend: DashPoint[];
  ordersPerMonth: { month: string; international: number; pakistan: number }[];
  signupsPerMonth: DashPoint[];
  ordersByStatus: { key: string; label: string; value: number }[];
  partnerLoad: { name: string; value: number }[];
  topBrands: DashPoint[];
  topCountries: DashPoint[];
  chargeTypes: DashPoint[];
  statusMix: DashPoint[];
  recentOrders: { id: string; reference: string; brand: string | null; customer_name: string | null; status: string; created_at: string; destination_country: string | null }[];
  needsAction: { id: string; tag: string; tone: string; code: string; title: string; subtext: string; link: string; queryParams: Record<string, string> }[];
}
export type DashSize = 's' | 'm' | 'l' | 'xl';
export interface DashWidget { id: string; type: string; size: DashSize }

// ── Orders ──
export type OrderGroup = 'all' | 'draft' | 'awaiting_parcel' | 'production' | 'invoice' | 'payment' | 'warehouse' | 'shipped' | 'issues' | 'cancelled';
export type OrderCounts = Partial<Record<OrderGroup, number>>;

/** The partner an order is made by. */
export interface PartnerChip {
  id: string;
  name: string;
}

export interface AdminOrderRow {
  id: string;
  /** COD orders: type and payment status. */
  cod?: CodSummary | null;
  /** 'shopify' when the order came from a brand's Shopify store. */
  external_source?: string | null;
  reference: string;
  partner?: PartnerChip | null;
  brand: string | null;
  status: OrderStatus;
  status_label: string;
  has_issue: boolean;
  priority: 'normal' | 'rush';
  customer_name: string | null;
  customer_code: string | null;
  destination_city: string | null;
  destination_country: string | null;
  due_date: string | null;
  created_at: string;
  units_count: number;
}

/** Priority stitching: can customers ask for it, how many days it takes, and its price (decided by the admin). */
export interface ExpressStitchingSetting {
  enabled: boolean;
  days: number;
  /** What the customer pays on top when they choose it (PKR). */
  price_pkr: number;
}

/** "Client approval required after QC": on = the customer approves the QC photos before Pressing; off = QC goes straight to Pressing. */
export interface QcApprovalSetting {
  required: boolean;
}

/** Customer reviews: when the review email goes out after delivery, separately for Pakistan (national) and other countries. */
export interface ReviewSettings {
  nationalEnabled: boolean;
  nationalReviewDays: number;
  internationalEnabled: boolean;
  internationalReviewDays: number;
  maxDays?: number;
}

export type ReviewType = 'national' | 'international';

export interface AdminReview {
  id: string;
  order_id: string;
  rating: number;
  comment: string | null;
  customer_type: ReviewType;
  source: 'email' | 'app';
  created_at: string;
  delivered_at: string | null;
  order: { id: string; reference: string; brand: string | null; status: string; destination_country: string | null; destination_city: string | null; delivered_at: string | null } | null;
  customer: { id: string; full_name: string | null; email: string | null; customer_code: string | null } | null;
}

export interface ReviewSummary {
  total: number;
  average: number;
  five_star: number;
  one_star: number;
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}

export interface ReviewQuery {
  search?: string;
  type?: ReviewType | '';
  rating?: number | '';
  from?: string;
  to?: string;
  dir?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

/** Fast shipping: can customers ask for it, and how many days the delivery takes (decided by the admin). It has no price. */
export type ExpressShippingSetting = Omit<ExpressStitchingSetting, 'price_pkr'>;

/** The PostEx connection as the admin sees it: the token itself is never returned, only its last 4 characters. */
export interface PostexSettings {
  configured: boolean;
  source: 'settings' | 'env' | null;
  tokenHint: string | null;
  baseUrl: string;
  pickupAddressCode: string;
  storeAddressCode: string;
  orderType: string;
  pollMinutes: number;
}

export interface ShipToAddress {
  name: string;
  /** Optional company line of the checkout address. */
  company: string;
  address: string;
  /** Apartment, suite, unit or other details: goes to the second address line of the Shopify checkout address. */
  address2: string;
  city: string;
  phone: string;
  /** Chosen from the country → state → city lists; the codes are what Shopify needs for the checkout address. */
  country: string;
  country_code: string;
  state: string;
  province_code: string;
  zip: string;
}

export type OrderAssignmentMode = 'default' | 'auto' | 'manual';

export interface OrderAssignment {
  mode: OrderAssignmentMode;
  /** Open orders that no partner has been given yet. */
  unassigned_orders: number;
}

export interface PartnerOption {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  is_default?: boolean;
}

export interface MediaRef {
  url: string;
  type?: string;
  name?: string;
}

/** The order's own copy of the customer's size chart (inches). */
export interface UnitSizeChart {
  id: string;
  name: string | null;
  person_name: string | null;
  variation: string | null;
  nearest_size: 'XS' | 'S' | 'M' | 'L' | 'XL' | null;
  measurements: Record<string, number | null> | null;
  notes: string | null;
  notes_audio?: VoiceNote | null;
  fit_feedback?: string | null;
}

/** One chosen article on a piece (type + article are admin-managed data). `customer_price` / `partner_cost` are internal, admins only. */
export interface SelectedArticle {
  article_type_id: string;
  type_name: string;
  article_id: string;
  name: string;
  image_url: string | null;
  customer_price?: number | null;
  partner_cost?: number | null;
}

export interface OrderUnit {
  id: string;
  order_id: string;
  line_no: number;
  unit_title: string;
  stitching_type: string | null;
  size_chart_id: string | null;
  size_chart?: UnitSizeChart | null;
  product_link: string | null;
  unit_price?: number | null;
  currency?: string | null;
  product_image_url?: string | null;
  notes: string | null;
  notes_audio?: VoiceNote | null;
  quantity: number;
  design: Record<string, string | null> | null;
  selected_articles?: SelectedArticle[] | null;
  approval?: UnitApproval | null;
  reference_images: MediaRef[] | null;
  status: 'pending' | 'received' | 'issue';
  issue_type: string | null;
  issue_note: string | null;
  issue_audio?: VoiceNote | null;
  issue_media: MediaRef[] | null;
  received_at: string | null;
}

export interface OrderEvent {
  id: string;
  status: string;
  note: string | null;
  created_at: string;
}

export type InvoiceLineKind = 'stitching' | 'accessory' | 'accessory_stitching' | 'shipping' | 'duties' | 'discount' | 'other' | 'express_stitching' | 'express_shipping';

export interface InvoiceLine {
  id?: string;
  kind: InvoiceLineKind;
  label: string;
  description: string | null;
  quantity: number;
  customer_amount: number;
  partner_amount: number;
  sort_order?: number;
  price_item_id?: string | null;
  unit_id?: string | null;
  /** Set when the line is a partner's extra item. */
  extra_cost_id?: string | null;
}

/** A material the partner bought while cutting or stitching, with the supplier's bill. */
export interface OrderExtraCost {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  total_pkr: number;
  notes: string | null;
  stage: 'cutting' | 'stitching';
  status: 'pending' | 'approved' | 'rejected';
  decision_note: string | null;
  added_by_name: string | null;
  created_at: string;
  bill: { name: string; type: string; url?: string | null } | null;
  /** Already a line of the invoice being built. */
  in_invoice: boolean;
}

export interface Invoice {
  id: string;
  order_id?: string;
  number: string | null;
  status: 'draft' | 'issued' | 'paid' | 'void';
  currency: string;
  fx_rate: number;
  subtotal_pkr: number;
  discount_pkr: number;
  total_pkr: number;
  total_foreign: number;
  partner_total_pkr: number;
  /** The shipping item picked from the shipping price list (its price is copied onto the shipping line). */
  shipping_rate_id?: string | null;
  notes: string | null;
  issued_at: string | null;
  paid_at: string | null;
  created_at?: string;
  lines?: InvoiceLine[];
  /** Where the exchange rate came from: the day of the live rate it was taken on, or typed by hand. Saved with the invoice. */
  fx?: { rate_date: string | null; source: 'live' | 'manual' } | null;
}

/** The latest available rate of a currency against PKR (PKR per 1 unit). */
export interface FxRate {
  currency: string;
  base: string;
  rate: number;
  /** The day the rate is for (YYYY-MM-DD). */
  rate_date: string;
  is_today: boolean;
  /** The live service could not be reached, so this is the newest rate saved earlier. */
  stale: boolean;
  source: string;
  fetched_at: string;
}

export type ShipmentStatus = 'needs_label' | 'labelled' | 'handed_to_courier' | 'delivered';

export interface Shipment {
  id: string;
  order_id: string;
  shipped_from: 'admin_warehouse' | 'partner';
  status: ShipmentStatus;
  shipping_rate_id?: string | null;
  courier: string | null;
  service: string | null;
  tracking_number: string | null;
  rate_pkr: number | null;
  weight_kg: number | null;
  dimensions: string | null;
  label_printed_at: string | null;
  handed_at: string | null;
  delivered_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Payment {
  id: string;
  invoice_id: string;
  amount_pkr: number;
  amount_foreign: number | null;
  currency: string;
  method: 'card' | 'bank_transfer' | 'manual';
  provider_ref: string | null;
  status: string;
  created_at: string;
}

/** A piece's own customer approval. */
export interface UnitApproval {
  status: ApprovalStatus;
  photos?: MediaRef[] | null;
  requested_at?: string | null;
  decided_at?: string | null;
  change_request?: string | null;
  change_request_audio?: VoiceNote | null;
}

export interface OrderCard {
  id: string;
  unit_id?: string;
  approval_status?: ApprovalStatus;
  approval_photos?: MediaRef[] | null;
  change_request?: string | null;
  change_request_audio?: VoiceNote | null;
  /** Raw production stage. Stays 'packed' once the article has left production: do not show it as the article's status. */
  stage: string;
  /** What to show for this article: the production stage while it is being made, then the order's own progress (shipped, delivered...). */
  display_status?: string | null;
  display_label?: string | null;
  unit_title: string | null;
  qc_passed: boolean | null;
  due_date: string | null;
  master: { name: string } | null;
  tailor: { name: string } | null;
}

export interface AdminOrderDetail {
  id: string;
  reference: string;
  customer_id: string;
  partner?: PartnerChip | null;
  customer_name: string | null;
  customer_code: string | null;
  brand: string | null;
  brand_order_number: string | null;
  /** Read from the brand's order confirmation email; empty when the email did not say. */
  brand_payment_method?: string | null;
  brand_payment_status?: 'paid' | 'pending' | null;
  import_source?: 'manual' | 'invoice' | 'link' | 'email';
  brand_order_total?: number | null;
  brand_order_currency?: string | null;
  /** Brand invoice the customer uploaded/forwarded (private; url is short-lived). */
  brand_invoice?: { name: string; type: string; url: string | null } | null;
  tracking_number: string | null;
  brand_id?: string | null;
  brand_ref?: { id: string; name: string } | null;
  courier_id?: string | null;
  courier?: { id: string; name: string; requires_tracking: boolean } | null;
  /** Courier name an email gave that is not in the courier list. */
  courier_name?: string | null;
  international_shipping?: boolean | null;
  status: OrderStatus;
  status_label: string;
  has_issue: boolean;
  customer_notes: string | null;
  admin_notes: string | null;
  destination_country: string | null;
  destination_city: string | null;
  destination_address: string | null;
  destination_phone?: string | null;
  express_stitching?: boolean;
  express_days?: number | null;
  express_shipping?: boolean;
  express_shipping_days?: number | null;
  shipping_service: string | null;
  priority: 'normal' | 'rush';
  due_date: string | null;
  weight_kg: number | null;
  partner_route: string | null;
  change_request: string | null;
  change_request_audio?: VoiceNote | null;
  approval_photos: MediaRef[] | null;
  received_at: string | null;
  packed_at: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
  customer: { id: string; full_name: string | null; email: string | null; phone: string | null; customer_code: string | null; country: string | null; city: string | null; address: string | null } | null;
  units: OrderUnit[];
  events: OrderEvent[];
  invoice: Invoice | null;
  shipment: Shipment | null;
  payments: Payment[];
  cards: OrderCard[];
  transfer: { id: string; code: string; status: string } | null;
}

export interface OrderUpdate {
  status?: OrderStatus;
  note?: string;
  notifyCustomer?: boolean;
  admin_notes?: string;
  due_date?: string | null;
  priority?: 'normal' | 'rush';
  has_issue?: boolean;
  /** Priority stitching and the days the admin decided for it (the due date follows). */
  express_stitching?: boolean;
  express_days?: number | null;
}

// ── Customers & users ──
export interface AdminCustomerRow {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  customer_code: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  created_at: string;
  is_active: boolean;
  total_orders: number;
  active_orders: number;
  total_spent_pkr: number;
  last_order_at: string | null;
}

export interface AdminCustomerDetail extends Profile {
  orders: { id: string; reference: string; brand: string | null; status: OrderStatus; status_label: string; created_at: string; units_count: number }[];
  size_charts: { id: string; name: string; person_name?: string | null; variation?: string | null; nearest_size?: string | null; updated_at: string | null }[];
}

export type UserRoleFilter = 'staff' | 'admin' | 'partner_staff' | 'customer';
export type AdminUser = Pick<Profile, 'id' | 'full_name' | 'email' | 'phone' | 'role' | 'customer_code' | 'is_active' | 'created_at' | 'partner_role' | 'job_title'> & {
  /** Set for partner users (managed under Partners, not here). */
  partner?: PartnerChip | null;
  /** Admins only: 'full' or 'restricted' (then `admin_modules` lists the modules they may open). */
  admin_access?: 'full' | 'restricted';
  admin_modules?: string[] | null;
  /** The roles this admin user holds (their modules and actions come from these). */
  role_ids?: string[];
};

export interface AdminModule {
  id: string;
  label: string;
  description: string;
}

export interface NewAdminUser {
  full_name: string;
  email: string;
  password?: string;
  phone?: string;
  job_title?: string;
  full_access?: boolean;
  modules?: string[];
  /** The roles to give: the user may do exactly what they allow. */
  role_ids?: string[];
  must_change_password?: boolean;
}

// ── Partners ──
export interface TeamMember {
  id: string;
  name: string;
  role: 'master' | 'tailor';
  master_id: string | null;
  daily_capacity: number;
  is_active: boolean;
  assigned: number;
  load_pct: number;
  load_status: 'free' | 'busy' | 'full';
}

export interface MasterTeam extends TeamMember {
  tailors: TeamMember[];
  team_assigned: number;
  team_capacity: number;
  team_load_pct: number;
}

export interface AdminPartners {
  partner: {
    name: string;
    city: string;
    activeMasters: number;
    activeTailors: number;
    dailyCapacity: number;
    currentLoadPct: number;
    inProduction: number;
    payoutThisMonthPkr: number;
    payoutPaidThisMonthPkr: number;
  };
  masters: MasterTeam[];
  unassignedTailors: TeamMember[];
  staff: { id: string; full_name: string | null; email: string; phone: string | null; is_active: boolean; created_at: string }[];
}

// ── Reports ──
export interface AdminReports {
  months: number;
  totals: {
    revenuePkr: number;
    partnerPayoutPkr: number;
    marginPkr: number;
    marginPct: number;
    discountsPkr: number;
    paidInvoices: number;
    orders: number;
    cancelled: number;
    avgTurnaroundDays: number | null;
  };
  monthly: { key: string; month: string; revenue: number; payout: number; margin: number; orders: number; pct: number }[];
  byChargeType: { kind: string; customer: number; partner: number; margin: number }[];
  topBrands: { name: string; count: number }[];
  topCountries: { name: string; count: number }[];
}

// ── Price list ──
export type PriceCategory = 'stitching' | 'accessory' | 'accessory_stitching' | 'finishing' | 'other';

export interface PriceItem {
  id: string;
  category: PriceCategory;
  name: string;
  unit: string;
  partner_cost: number;
  customer_price: number;
  margin?: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export type PriceItemInput = Partial<Pick<PriceItem, 'category' | 'name' | 'unit' | 'partner_cost' | 'customer_price' | 'is_active'>>;

// ── Shipping ──
export interface ShippingRate {
  id: string;
  courier: string;
  zone: string;
  countries: string[];
  service: 'express' | 'standard';
  transit_time: string | null;
  max_weight_kg: number;
  base_rate: number;
  per_extra_kg: number;
  ddp_available: boolean;
  ddp_fee: number;
  is_active: boolean;
  created_at?: string;
}

export interface ShippingOption extends ShippingRate {
  price_pkr: number;
  recommended: boolean;
}

export type ShippingRateInput = Partial<Omit<ShippingRate, 'id' | 'created_at' | 'countries'>> & { countries?: string[] | string };

// ── Customer app home layout (sections) ──
export type HomeSectionType = 'announcement' | 'marquee' | 'banners' | 'hero' | 'image_text' | 'articles' | 'collection' | 'steps' | 'custom';

/** One card of a "How it works" section. */
export interface HomeStepItem {
  title: string;
  text: string;
  icon_url: string;
  emoji: string;
  bg: string;
  bg2: string;
  color: string;
  link: string;
}

export interface HomeLayoutSection {
  id: string;
  type: HomeSectionType;
  settings: Record<string, any>;
  hidden: boolean;
}

export interface HomeLayoutArticle {
  id: string;
  name: string;
  image_url: string | null;
  type_id: string;
  type_name: string;
}

export interface HomeLayoutData {
  layout: { sections: HomeLayoutSection[] };
  articles: HomeLayoutArticle[];
  types: { id: string; name: string }[];
}

// ── Customer app appearance ──
export interface ClientTheme {
  primary: string;
  primary_2: string;
  primary_text: string;
  accent?: string;
  badge_bg: string;
  badge_bg_2: string;
  badge_text: string;
  notification_bg: string;
  notification_bg_2: string;
  notification_text: string;
  body_font: string;
  heading_font: string;
  font_size: number;
  heading_size?: number;
  button_style?: 'solid' | 'outline' | 'fade';
}

export interface ClientThemePreset {
  id: string;
  name: string;
  theme: ClientTheme;
}

export interface ClientThemeData {
  theme: ClientTheme;
  defaults: ClientTheme;
  fonts: { sans: string[]; serif: string[] };
  presets: ClientThemePreset[];
}

// ── Home-page banners ──
export interface Banner {
  id: string;
  title: string | null;
  image_url: string;
  link_url: string | null;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  /** Text and a button printed on the banner. */
  heading?: string | null;
  subheading?: string | null;
  button_label?: string | null;
  button_link?: string | null;
  text_color?: string;
  button_bg?: string;
  button_color?: string;
  overlay?: number;
  text_align?: 'left' | 'center';
  focus_x?: number;
  focus_y?: number;
}

export interface BannerInput {
  sort_order?: number;
  title?: string;
  link_url?: string;
  is_active?: boolean;
  image_upload?: { name: string; dataUrl: string };
  heading?: string;
  subheading?: string;
  button_label?: string;
  button_link?: string;
  text_color?: string;
  button_bg?: string;
  button_color?: string;
  overlay?: number;
  text_align?: 'left' | 'center';
  focus_x?: number;
  focus_y?: number;
}

// ── Invoices ──
export type InvoiceTab = 'to_invoice' | 'issued' | 'paid';

export interface InvoiceOrderSummary {
  id: string;
  reference: string;
  brand: string | null;
  status: OrderStatus;
  customer_name: string | null;
  customer_code: string | null;
  destination_city: string | null;
  destination_country: string | null;
  weight_kg: number | null;
  packed_at: string | null;
  units_count: number;
}

export interface InvoiceListRow {
  order: InvoiceOrderSummary | null;
  invoice: Invoice | null;
}

export interface InvoiceListMeta {
  counts?: Record<InvoiceTab, number>;
  outstandingPkr?: number;
}

export interface InvoiceBuilderData {
  order: AdminOrderDetail & { units: (OrderUnit & { created_at?: string })[] };
  invoice: Invoice | null;
  suggestedLines: InvoiceLine[] | null;
  priceItems: PriceItem[];
  shippingOptions: ShippingOption[];
  /** The partner's extra items for this order (name, quantity, price, bill). */
  extraCosts?: OrderExtraCost[];
  /** Shipment weight = total of the article weights entered in Receiving. `missing` lists articles that still need one. */
  weight?: {
    total_kg: number | null;
    source: 'articles' | 'order' | 'none';
    missing: { id: string; title: string; code: string | null }[];
    articles: { id: string; title: string; code: string | null; weight_kg: number | null }[];
  };
  currency: string;
  suggestedFxRate: number | null;
}

export interface InvoiceDraft {
  currency: string;
  fx_rate: number;
  /** The day of the live rate that was used (omitted for a rate typed by hand). */
  fx_rate_date?: string | null;
  fx_source?: 'live' | 'manual';
  notes: string | null;
  /** Shipping item from the price list; the server prices it. null clears a previous choice, undefined leaves it. */
  shipping_rate_id?: string | null;
  lines: InvoiceLine[];
}

// ── Warehouse ──
export interface WarehouseSummary {
  transfersInTransit: number;
  parcelsInTransit: number;
  needsLabel: number;
  readyForCourier: number;
  shippedToday: number;
}

export interface Transfer {
  id: string;
  code: string;
  status: 'open' | 'in_transit' | 'received';
  notes: string | null;
  dispatched_at: string | null;
  received_at: string | null;
  created_at: string;
  orders: { id: string; reference: string; customer_name: string | null; customer_code: string | null; destination_city: string | null; destination_country: string | null; weight_kg: number | null; status: OrderStatus }[];
}

export interface Parcel extends Shipment {
  order: {
    id: string;
    reference: string;
    customer_id: string;
    customer_name: string | null;
    customer_code: string | null;
    destination_city: string | null;
    destination_country: string | null;
    destination_address: string | null;
    shipping_service: string | null;
    weight_kg: number | null;
    paid_at: string | null;
    status: OrderStatus;
  } | null;
}

export interface LabelInput {
  /** A shipping rate (its own courier is used), or a courier from the managed list. */
  shipping_rate_id?: string | null;
  courier_id?: string;
  tracking_number: string;
  rate_pkr?: number | null;
  dimensions?: string | null;
  weight_kg?: number | null;
}

export interface PlatformConfig {
  name: string;
  shipToName?: string;
  shipToAddress?: string;
  shipToCity?: string;
  shipToPhone?: string;
  partnerName?: string;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Labels (UI vocabulary, not data)
   ═══════════════════════════════════════════════════════════════════════════ */

export const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'submitted', label: 'Submitted · awaiting parcel' },
  { value: 'received', label: 'Parcel received' },
  { value: 'assigned', label: 'Assigned to a team' },
  { value: 'cutting', label: 'Cutting' },
  { value: 'stitching', label: 'Stitching' },
  { value: 'qc_passed', label: 'Quality check passed' },
  { value: 'customer_approval', label: 'Customer approval' },
  { value: 'packed', label: 'Packed' },
  { value: 'invoice_issued', label: 'Invoice issued' },
  { value: 'awaiting_payment', label: 'Awaiting payment' },
  { value: 'paid', label: 'Paid' },
  { value: 'at_admin_warehouse', label: 'At dispatch warehouse' },
  { value: 'partner_dispatch', label: 'Dispatching from partner' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

/**
 * Forward-only order of the statuses. From 'paid' onwards the API refuses to move an order back (409);
 * the order drawer greys those options out. Dispatch from the warehouse or the partner is the same step.
 */
export const ORDER_STATUS_RANK: Record<OrderStatus, number> = {
  submitted: 0, received: 1, assigned: 2, cutting: 3, stitching: 4, qc_passed: 5, customer_approval: 6, packed: 7,
  invoice_issued: 8, awaiting_payment: 9, paid: 10, at_admin_warehouse: 11, partner_dispatch: 11, shipped: 12, delivered: 13,
  cancelled: 99,
};

/** May the admin pick `target` while the order is `current`? Mirrors the server rule so the UI does not offer what it will refuse. */
export function canMoveOrderStatus(current: OrderStatus, target: OrderStatus): boolean {
  if (target === current) return true;
  const paidRank = ORDER_STATUS_RANK.paid;
  if (current === 'cancelled') return false;
  if (target === 'cancelled') return ORDER_STATUS_RANK[current] < ORDER_STATUS_RANK.shipped;
  if (ORDER_STATUS_RANK[current] >= paidRank) return ORDER_STATUS_RANK[target] >= ORDER_STATUS_RANK[current];
  return true;
}

export const LINE_KIND_OPTIONS: { value: InvoiceLineKind; label: string }[] = [
  { value: 'stitching', label: 'Stitching' },
  { value: 'accessory', label: 'Accessory' },
  { value: 'accessory_stitching', label: 'Accessory stitching' },
  { value: 'shipping', label: 'Shipping' },
  { value: 'duties', label: 'Duties' },
  { value: 'discount', label: 'Discount' },
  { value: 'other', label: 'Other' },
  { value: 'express_stitching', label: 'Priority stitching' },
  { value: 'express_shipping', label: 'Fast shipping (older invoices only)' },
];

export const PRICE_CATEGORY_OPTIONS: { value: PriceCategory; label: string }[] = [
  { value: 'stitching', label: 'Stitching' },
  { value: 'accessory', label: 'Accessories' },
  { value: 'accessory_stitching', label: 'Accessory stitching' },
  { value: 'finishing', label: 'Finishing' },
  { value: 'other', label: 'Other' },
];

export const INVOICE_CURRENCIES = ['PKR', 'GBP', 'USD', 'CAD', 'AED', 'SAR', 'AUD', 'EUR'] as const;

/* ═══════════════════════════════════════════════════════════════════════════
   Service
   ═══════════════════════════════════════════════════════════════════════════ */

@Injectable({ providedIn: 'root' })
export class AdminService {
  private api = inject(ApiService);
  private http = inject(HttpClient);

  // ── Overview ──
  getOverview(period: OverviewPeriod): Observable<AdminOverview> {
    return this.api.get<AdminOverview>('/admin/overview', { period });
  }

  /** A preset number of days ending now, or an exact range (both days included). */
  getDashboard(range: number | { from: string; to: string }): Observable<DashboardData> {
    return this.api.get<DashboardData>('/admin/dashboard', typeof range === 'number' ? { days: range } : { from: range.from, to: range.to });
  }

  getDashboardLayout(): Observable<{ widgets: DashWidget[] | null }> {
    return this.api.get<{ widgets: DashWidget[] | null }>('/admin/dashboard/layout');
  }

  saveDashboardLayout(widgets: DashWidget[]): Observable<{ widgets: DashWidget[] }> {
    return this.api.put<{ widgets: DashWidget[] }>('/admin/dashboard/layout', { widgets });
  }

  resetDashboardLayout(): Observable<{ widgets: null }> {
    return this.api.delete<{ widgets: null }>('/admin/dashboard/layout');
  }

  getConfig(): Observable<PlatformConfig> {
    return this.api.get<PlatformConfig>('/config');
  }

  // ── Orders ──
  listOrders(params: { group?: OrderGroup; status?: string; partner_id?: string; from?: string; to?: string; search?: string; page?: number; limit?: number; sort?: string; dir?: 'asc' | 'desc' }): Observable<Paged<AdminOrderRow, { counts?: OrderCounts }>> {
    return this.api.list<AdminOrderRow, { counts?: OrderCounts }>('/admin/orders', params as ListParams);
  }

  getOrder(id: string): Observable<AdminOrderDetail> {
    return this.api.get<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(id)}`);
  }

  getOrderByRef(reference: string): Observable<AdminOrderDetail> {
    return this.api.get<AdminOrderDetail>(`/admin/orders/by-ref/${encodeURIComponent(reference)}`);
  }

  updateOrder(id: string, patch: OrderUpdate): Observable<ApiResult<AdminOrderDetail>> {
    return this.send<AdminOrderDetail>('PATCH', `/admin/orders/${id}`, patch);
  }

  /** Move an order that has not started production to another partner. */
  assignOrderPartner(id: string, partnerId: string): Observable<ApiResult<unknown>> {
    return this.send<unknown>('POST', `/admin/orders/${id}/partner`, { partner_id: partnerId });
  }

  /** The central address customers ship parcels to (shown in the customer app). */
  getPostex(): Observable<PostexSettings> {
    return this.api.get<PostexSettings>('/admin/settings/postex');
  }

  setPostex(body: Partial<PostexSettings> & { token?: string; clearToken?: boolean }): Observable<ApiResult<PostexSettings>> {
    return this.send<PostexSettings>('PUT', '/admin/settings/postex', body);
  }

  /** The pickup / return addresses of the PostEx account and the codes PostEx accepts. */
  postexAddresses(): Observable<{ addressCode: string; type: string; city: string; address: string; contact: string; phone: string }[]> {
    return this.api.get('/admin/settings/postex/addresses');
  }

  testPostex(): Observable<ApiResult<{ ok: boolean }>> {
    return this.send<{ ok: boolean }>('POST', '/admin/settings/postex/test', {});
  }

  decideExtraCost(id: string, decision: 'approve' | 'reject', note?: string): Observable<ApiResult<OrderExtraCost>> {
    return this.send<OrderExtraCost>('POST', `/admin/extra-costs/${id}/decision`, { decision, note });
  }

  /** Must the customer approve the QC photos before an article goes to Pressing? (the server decides and keeps it) */
  getQcApproval(): Observable<QcApprovalSetting> {
    return this.api.get<QcApprovalSetting>('/admin/settings/qc-approval');
  }

  setQcApproval(required: boolean): Observable<ApiResult<QcApprovalSetting>> {
    return this.send<QcApprovalSetting>('PUT', '/admin/settings/qc-approval', { required });
  }

  getReviewSettings(): Observable<ReviewSettings> {
    return this.api.get<ReviewSettings>('/admin/settings/reviews');
  }

  setReviewSettings(s: ReviewSettings): Observable<ApiResult<ReviewSettings>> {
    const { nationalEnabled, nationalReviewDays, internationalEnabled, internationalReviewDays } = s;
    return this.send<ReviewSettings>('PUT', '/admin/settings/reviews', { nationalEnabled, nationalReviewDays, internationalEnabled, internationalReviewDays });
  }

  listReviews(params: ReviewQuery): Observable<Paged<AdminReview>> {
    return this.api.list<AdminReview>('/admin/reviews', params as ListParams);
  }

  getReviewSummary(params: { type?: string; from?: string; to?: string }): Observable<ReviewSummary> {
    return this.api.get<ReviewSummary>('/admin/reviews/summary', params as ListParams);
  }

  getReview(id: string): Observable<AdminReview> {
    return this.api.get<AdminReview>(`/admin/reviews/${id}`);
  }

  getExpressShipping(): Observable<ExpressShippingSetting> {
    return this.api.get<ExpressShippingSetting>('/admin/settings/express-shipping');
  }

  setExpressShipping(value: ExpressShippingSetting): Observable<ApiResult<ExpressShippingSetting>> {
    return this.send<ExpressShippingSetting>('PUT', '/admin/settings/express-shipping', value);
  }

  getExpressStitching(): Observable<ExpressStitchingSetting> {
    return this.api.get<ExpressStitchingSetting>('/admin/settings/express-stitching');
  }

  setExpressStitching(value: ExpressStitchingSetting): Observable<ApiResult<ExpressStitchingSetting>> {
    return this.send<ExpressStitchingSetting>('PUT', '/admin/settings/express-stitching', value);
  }

  getShipTo(): Observable<ShipToAddress> {
    return this.api.get<ShipToAddress>('/admin/settings/ship-to');
  }

  setShipTo(address: ShipToAddress): Observable<ApiResult<ShipToAddress>> {
    return this.send<ShipToAddress>('PUT', '/admin/settings/ship-to', address);
  }

  /** How new orders get their partner: 'auto' (least busy partner) or 'manual' (unassigned until the admin chooses). */
  getOrderAssignment(): Observable<OrderAssignment> {
    return this.api.get<OrderAssignment>('/admin/settings/order-assignment');
  }

  setOrderAssignment(mode: OrderAssignmentMode): Observable<ApiResult<OrderAssignment>> {
    return this.send<OrderAssignment>('PUT', '/admin/settings/order-assignment', { mode });
  }

  /** Partners for the order filter and the "assign to partner" picker. */
  listPartnerOptions(): Observable<PartnerOption[]> {
    return this.api.list<PartnerOption>('/admin/partners', { limit: 100 }).pipe(map((r) => r.items));
  }

  resolveUnitIssue(orderId: string, unitId: string, note?: string): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/orders/${orderId}/units/${unitId}/resolve`, note ? { note } : {});
  }

  // ── Customers ──
  listCustomers(params: { search?: string; page?: number; limit?: number; sort?: string; dir?: 'asc' | 'desc' }): Observable<Paged<AdminCustomerRow>> {
    return this.api.list<AdminCustomerRow>('/admin/customers', params as ListParams);
  }

  getCustomer(id: string): Observable<AdminCustomerDetail> {
    return this.api.get<AdminCustomerDetail>(`/admin/customers/${id}`);
  }

  // ── Users & roles ──
  listUsers(params: { age?: 'newest' | 'oldest' | null; role?: UserRoleFilter; search?: string; page?: number; limit?: number }): Observable<Paged<AdminUser>> {
    return this.api.list<AdminUser>('/admin/users', params as ListParams);
  }

  /** Partner users are managed under Partners: only customer / admin can be set here. */
  setUserRole(id: string, role: 'customer' | 'admin'): Observable<ApiResult<Profile>> {
    return this.send<Profile>('PATCH', `/admin/users/${id}/role`, { role });
  }

  setUserActive(id: string, isActive: boolean): Observable<ApiResult<Profile>> {
    return this.send<Profile>('PATCH', `/admin/users/${id}/active`, { is_active: isActive });
  }

  // ── Admin-side users and their modules (full admins only) ──
  adminModules(): Observable<AdminModule[]> {
    return this.api.get<AdminModule[]>('/admin/admin-modules');
  }

  createAdminUser(body: NewAdminUser): Observable<ApiResult<{ user: AdminUser; temporaryPassword: string }>> {
    return this.send<{ user: AdminUser; temporaryPassword: string }>('POST', '/admin/users', body);
  }

  setAdminUserAccess(id: string, body: { modules?: string[]; role_ids?: string[]; full_access?: boolean; job_title?: string }): Observable<ApiResult<AdminUser>> {
    return this.send<AdminUser>('PATCH', `/admin/users/${id}/access`, body);
  }

  resetAdminUserPassword(id: string): Observable<ApiResult<{ temporaryPassword: string }>> {
    return this.send<{ temporaryPassword: string }>('POST', `/admin/users/${id}/reset-password`, {});
  }

  // ── Partners & reports ──
  getPartners(): Observable<AdminPartners> {
    return this.api.get<AdminPartners>('/admin/partners');
  }

  getReports(months: number): Observable<AdminReports> {
    return this.api.get<AdminReports>('/admin/reports', { months });
  }

  // ── Price list ──
  listPriceItems(params: { age?: 'newest' | 'oldest' | null; category?: PriceCategory | ''; active?: boolean; search?: string; page?: number; limit?: number; sort?: string; dir?: 'asc' | 'desc' }): Observable<Paged<PriceItem>> {
    return this.api.list<PriceItem>('/admin/price-items', params as ListParams);
  }

  createPriceItem(body: PriceItemInput): Observable<ApiResult<PriceItem>> {
    return this.send<PriceItem>('POST', '/admin/price-items', body);
  }

  updatePriceItem(id: string, body: PriceItemInput): Observable<ApiResult<PriceItem>> {
    return this.send<PriceItem>('PATCH', `/admin/price-items/${id}`, body);
  }

  deletePriceItem(id: string): Observable<ApiResult<null>> {
    return this.send<null>('DELETE', `/admin/price-items/${id}`);
  }

  // ── Shipping rates ──
  listShippingRates(params: { age?: 'newest' | 'oldest' | null; search?: string; page?: number; limit?: number; active?: boolean; sort?: string; dir?: 'asc' | 'desc' }): Observable<Paged<ShippingRate>> {
    return this.api.list<ShippingRate>('/admin/shipping-rates', params as ListParams);
  }

  createShippingRate(body: ShippingRateInput): Observable<ApiResult<ShippingRate>> {
    return this.send<ShippingRate>('POST', '/admin/shipping-rates', body);
  }

  updateShippingRate(id: string, body: ShippingRateInput): Observable<ApiResult<ShippingRate>> {
    return this.send<ShippingRate>('PATCH', `/admin/shipping-rates/${id}`, body);
  }

  deleteShippingRate(id: string): Observable<ApiResult<null>> {
    return this.send<null>('DELETE', `/admin/shipping-rates/${id}`);
  }

  // ── Home layout ──
  getHomeLayout(): Observable<HomeLayoutData> {
    return this.api.get<HomeLayoutData>('/admin/home-layout');
  }

  /** The article picker: the catalogue one page at a time, searched in the database. */
  listHomeArticles(params: { page?: number; limit?: number; search?: string; type_id?: string }): Observable<Paged<HomeLayoutArticle>> {
    return this.api.list<HomeLayoutArticle>('/admin/home-layout/articles', params as ListParams);
  }

  saveHomeLayout(sections: HomeLayoutSection[]): Observable<ApiResult<{ layout: { sections: HomeLayoutSection[] } }>> {
    return this.send<{ layout: { sections: HomeLayoutSection[] } }>('PUT', '/admin/home-layout', { sections });
  }

  uploadHomeImage(image_upload: { name: string; dataUrl: string }): Observable<ApiResult<{ url: string }>> {
    return this.send<{ url: string }>('POST', '/admin/home-layout/image', { image_upload });
  }

  /** An icon / illustration for a card: keeps transparency, accepts SVG. */
  uploadHomeIcon(image_upload: { name: string; dataUrl: string }): Observable<ApiResult<{ url: string }>> {
    return this.send<{ url: string }>('POST', '/admin/home-layout/icon', { image_upload });
  }

  // ── Customer app appearance ──
  getClientTheme(): Observable<ClientThemeData> {
    return this.api.get<ClientThemeData>('/admin/settings/client-theme');
  }

  createClientThemePreset(name: string, theme: ClientTheme): Observable<ApiResult<ClientThemeData>> {
    return this.send<ClientThemeData>('POST', '/admin/settings/client-theme/presets', { name, theme });
  }

  deleteClientThemePreset(id: string): Observable<ApiResult<ClientThemeData>> {
    return this.send<ClientThemeData>('DELETE', `/admin/settings/client-theme/presets/${id}`);
  }

  saveClientTheme(theme: ClientTheme): Observable<ApiResult<ClientThemeData>> {
    return this.send<ClientThemeData>('PUT', '/admin/settings/client-theme', theme);
  }

  // ── Banners ──
  listBanners(): Observable<Banner[]> {
    return this.api.get<Banner[]>('/admin/banners');
  }

  createBanner(body: BannerInput): Observable<ApiResult<Banner>> {
    return this.send<Banner>('POST', '/admin/banners', body);
  }

  updateBanner(id: string, body: BannerInput): Observable<ApiResult<Banner>> {
    return this.send<Banner>('PATCH', `/admin/banners/${id}`, body);
  }

  deleteBanner(id: string): Observable<ApiResult<null>> {
    return this.send<null>('DELETE', `/admin/banners/${id}`);
  }

  // ── Invoices ──
  listInvoices(params: { age?: 'newest' | 'oldest' | null; tab?: InvoiceTab; search?: string; page?: number; limit?: number }): Observable<Paged<InvoiceListRow, InvoiceListMeta>> {
    return this.api.list<InvoiceListRow, InvoiceListMeta>('/admin/invoices', params as ListParams);
  }

  getInvoiceBuilder(orderId: string): Observable<InvoiceBuilderData> {
    return this.api.get<InvoiceBuilderData>(`/admin/invoices/builder/${orderId}`);
  }

  /** The latest available exchange rate of a currency (the server caches it; `refresh` skips the cache). */
  getFxRate(currency: string, refresh = false): Observable<FxRate> {
    return this.api.get<FxRate>('/admin/invoices/fx-rate', { currency, ...(refresh ? { refresh: '1' } : {}) });
  }

  saveInvoiceDraft(orderId: string, draft: InvoiceDraft): Observable<ApiResult<Invoice>> {
    return this.send<Invoice>('PUT', `/admin/invoices/builder/${orderId}`, draft);
  }

  issueInvoice(invoiceId: string): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/invoices/${invoiceId}/issue`);
  }

  reopenInvoice(invoiceId: string): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/invoices/${invoiceId}/reopen`);
  }

  markInvoicePaid(invoiceId: string, method: 'bank_transfer' | 'manual', reference: string): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/invoices/${invoiceId}/mark-paid`, { method, reference });
  }

  // ── Warehouse ──
  getWarehouseSummary(): Observable<WarehouseSummary> {
    return this.api.get<WarehouseSummary>('/admin/warehouse/summary');
  }

  listTransfers(params: { age?: 'newest' | 'oldest' | null; status?: 'in_transit' | 'received'; search?: string; page?: number; limit?: number }): Observable<Paged<Transfer>> {
    return this.api.list<Transfer>('/admin/warehouse/transfers', params as ListParams);
  }

  receiveTransfer(id: string): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/warehouse/transfers/${id}/receive`);
  }

  listParcels(params: { age?: 'newest' | 'oldest' | null; status?: ShipmentStatus; search?: string; page?: number; limit?: number }): Observable<Paged<Parcel>> {
    return this.api.list<Parcel>('/admin/warehouse/parcels', params as ListParams);
  }

  getCourierOptions(parcelId: string): Observable<ShippingOption[]> {
    return this.api.get<ShippingOption[]>(`/admin/warehouse/parcels/${parcelId}/courier-options`);
  }

  labelParcel(parcelId: string, body: LabelInput): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/warehouse/parcels/${parcelId}/label`, body);
  }

  markParcelHanded(parcelId: string): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/warehouse/parcels/${parcelId}/handed`);
  }

  markParcelDelivered(parcelId: string): Observable<ApiResult<null>> {
    return this.send<null>('POST', `/admin/warehouse/parcels/${parcelId}/delivered`);
  }

  /** Write request that keeps the envelope's `message` so pages can show it in a toast. */
  private send<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, params?: ListParams): Observable<ApiResult<T>> {
    return this.http
      .request<ApiEnvelope<T>>(method, `${this.api.baseUrl}${path}`, { body: method === 'DELETE' ? undefined : body ?? {}, params: toParams(params) })
      .pipe(map((r) => ({ data: r.data, message: r.message })));
  }
}
