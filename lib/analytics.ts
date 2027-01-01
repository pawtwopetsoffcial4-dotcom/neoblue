/**
 * Reusable GA4 Ecommerce Tracking Helper (gtag.js / dataLayer)
 *
 * Ensures all ecommerce events send:
 * - currency: "INR"
 * - numeric value, shipping, price, and quantity (never strings or paise)
 * - complete items array (item_id, item_name, item_category, price, quantity)
 * - localStorage + sessionStorage deduplication on purchase events keyed by transaction_id
 * - ordering queue so early events fired before gtag('config', gaId) are NEVER dropped
 * - transport_type: 'beacon' on purchase events so redirects/tab closes do not abort them
 */

declare global {
  interface Window {
    dataLayer?: any[];
    gtag?: (...args: any[]) => void;
    __ga4Configured?: boolean;
    __ga4PendingEvents?: Array<[string, Record<string, any>]>;
  }
}

export interface GA4ItemInput {
  item_id: string;
  item_name?: string;
  item_category?: string;
  price?: number | string;
  quantity?: number | string;
}

export interface GA4Item {
  item_id: string;
  item_name: string;
  item_category: string;
  price: number;
  quantity: number;
}

export interface GA4PurchaseOrder {
  transaction_id: string;
  currency?: string;
  value?: number | string;
  shipping?: number | string;
  items: GA4ItemInput[];
}

export interface GA4BeginCheckoutInput {
  value?: number | string;
  shipping?: number | string;
  currency?: string;
  items: GA4ItemInput[];
}

const PURCHASE_GUARD_PREFIX = 'ga4_purchase_';

const toMoney = (raw: unknown): number => {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
};

const toQuantity = (raw: unknown): number => {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 1;
  return n;
};

/**
 * Returns window.gtag if ready, otherwise initializes the standard gtag shim
 * backed by window.dataLayer.
 */
function getGtag(): ((...args: any[]) => void) | null {
  if (typeof window === 'undefined') return null;
  if (typeof window.gtag === 'function') return window.gtag;

  window.dataLayer = window.dataLayer || [];
  const shim = function (..._args: any[]) {
    // Must push Arguments object (not Array) so gtag.js processes it
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag = shim;
  return shim;
}

/**
 * Sends a GA4 event immediately if gtag('config', gaId) has already executed,
 * otherwise buffers it in memory so it fires immediately after configuration
 * instead of entering dataLayer before gtag('js') / gtag('config').
 */
function dispatchGA4Event(eventName: string, payload: Record<string, any>): void {
  if (typeof window === 'undefined') return;
  if (window.__ga4Configured && typeof window.gtag === 'function') {
    window.gtag('event', eventName, payload);
    return;
  }

  window.__ga4PendingEvents = window.__ga4PendingEvents || [];
  window.__ga4PendingEvents.push([eventName, payload]);
}

/**
 * Called by GoogleAnalytics once gtag('js') and gtag('config', gaId) have run.
 * Flushes all buffered ecommerce events in FIFO order.
 */
export function flushGA4PendingEvents(): void {
  if (typeof window === 'undefined') return;
  window.__ga4Configured = true;
  const gtag = getGtag();
  if (!gtag) return;

  const pending = window.__ga4PendingEvents;
  if (!pending || pending.length === 0) return;

  window.__ga4PendingEvents = [];
  for (const [eventName, payload] of pending) {
    gtag('event', eventName, payload);
  }
}

/**
 * Extracts the GA4 client_id from the `_ga` cookie (e.g. GA1.1.123456.789012 -> 123456.789012)
 * so server-side Measurement Protocol purchases stitch to the user's web session.
 */
export function getGAClientId(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const match = document.cookie.match(/(?:^|;\s*)_ga=([^;]+)/);
    if (!match) return undefined;
    const raw = decodeURIComponent(match[1]);
    const parts = raw.split('.');
    if (parts.length >= 4) {
      const cid = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
      if (/^\d+\.\d+$/.test(cid)) return cid;
    }
  } catch {
    // Ignore cookie read errors
  }
  return undefined;
}

function hasPurchaseBeenTracked(guardKey: string): boolean {
  try {
    if (window.sessionStorage.getItem(guardKey) === '1') return true;
  } catch {
    // Ignore storage access errors
  }
  try {
    if (window.localStorage.getItem(guardKey) === '1') return true;
  } catch {
    // Ignore storage access errors
  }
  return false;
}

function markPurchaseAsTracked(guardKey: string): void {
  try {
    window.sessionStorage.setItem(guardKey, '1');
  } catch {
    // Ignore storage access errors
  }
  try {
    window.localStorage.setItem(guardKey, '1');
  } catch {
    // Ignore storage access errors
  }
}

export function normalizeGA4Items(rawItems: GA4ItemInput[] = []): GA4Item[] {
  return rawItems
    .filter((item) => item && item.item_id)
    .map((item) => ({
      item_id: String(item.item_id),
      item_name: String(item.item_name || 'Product'),
      item_category: String(item.item_category || 'Aquatic'),
      price: toMoney(item.price),
      quantity: toQuantity(item.quantity),
    }));
}

export function trackViewItem(item: GA4ItemInput, currency: string = 'INR'): void {
  if (typeof window === 'undefined') return;

  const [normalized] = normalizeGA4Items([{ ...item, quantity: 1 }]);
  if (!normalized) return;

  dispatchGA4Event('view_item', {
    currency: currency || 'INR',
    value: normalized.price,
    items: [normalized],
  });
}

export function trackAddToCart(item: GA4ItemInput, currency: string = 'INR'): void {
  if (typeof window === 'undefined') return;

  const [normalized] = normalizeGA4Items([item]);
  if (!normalized) return;

  dispatchGA4Event('add_to_cart', {
    currency: currency || 'INR',
    value: toMoney(normalized.price * normalized.quantity),
    items: [normalized],
  });
}

export function trackBeginCheckout({
  value,
  shipping,
  currency = 'INR',
  items,
}: GA4BeginCheckoutInput): void {
  if (typeof window === 'undefined') return;

  const normalizedItems = normalizeGA4Items(items);
  const itemsTotal = normalizedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const computedValue = value != null && Number(value) > 0 ? toMoney(value) : toMoney(itemsTotal);

  const payload: Record<string, any> = {
    currency: currency || 'INR',
    value: computedValue,
    items: normalizedItems,
  };

  if (shipping != null) {
    payload.shipping = toMoney(shipping);
  }

  dispatchGA4Event('begin_checkout', payload);
}

/**
 * Fires the standard GA4 `purchase` event exactly once per transaction_id.
 * Guarded with both sessionStorage and localStorage so refreshes, retries,
 * and /orders recovery never double-count revenue.
 */
export function trackPurchase(order: GA4PurchaseOrder): boolean {
  if (typeof window === 'undefined') return false;

  const transactionId = String(order.transaction_id || '').trim();
  if (!transactionId) return false;

  const guardKey = `${PURCHASE_GUARD_PREFIX}${transactionId}`;
  if (hasPurchaseBeenTracked(guardKey)) {
    return false;
  }

  const normalizedItems = normalizeGA4Items(order.items);
  const shipping = toMoney(order.shipping);
  const itemsTotal = normalizedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const value = order.value != null && Number(order.value) > 0
    ? toMoney(order.value)
    : toMoney(itemsTotal + shipping);

  const payload = {
    transaction_id: transactionId,
    currency: order.currency || 'INR',
    value,
    shipping,
    items: normalizedItems,
    transport_type: 'beacon',
  };

  dispatchGA4Event('purchase', payload);
  markPurchaseAsTracked(guardKey);

  return true;
}

export function trackSearch(searchTerm: string): void {
  if (typeof window === 'undefined' || !searchTerm) return;

  dispatchGA4Event('search', {
    search_term: searchTerm,
  });
}
