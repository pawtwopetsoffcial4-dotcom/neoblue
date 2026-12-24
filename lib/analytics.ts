/**
 * Reusable GA4 Ecommerce Tracking Helper (gtag.js / dataLayer)
 *
 * Ensures all ecommerce events send:
 * - currency: "INR"
 * - numeric value, shipping, price, and quantity (never strings or paise)
 * - complete items array (item_id, item_name, item_category, price, quantity)
 * - sessionStorage deduplication on purchase events keyed by transaction_id
 */

declare global {
  interface Window {
    dataLayer?: any[];
    gtag?: (...args: any[]) => void;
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
 * backed by window.dataLayer so early events queued before gtag.js loads are
 * delivered once without being dropped or double-counted.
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
  const gtag = getGtag();
  if (!gtag) return;

  const [normalized] = normalizeGA4Items([{ ...item, quantity: 1 }]);
  if (!normalized) return;

  gtag('event', 'view_item', {
    currency: currency || 'INR',
    value: normalized.price,
    items: [normalized],
  });
}

export function trackAddToCart(item: GA4ItemInput, currency: string = 'INR'): void {
  const gtag = getGtag();
  if (!gtag) return;

  const [normalized] = normalizeGA4Items([item]);
  if (!normalized) return;

  gtag('event', 'add_to_cart', {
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
  const gtag = getGtag();
  if (!gtag) return;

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

  gtag('event', 'begin_checkout', payload);
}

/**
 * Fires the standard GA4 `purchase` event exactly once per transaction_id.
 * Guarded with sessionStorage so refreshes/retries never double-count revenue.
 */
export function trackPurchase(order: GA4PurchaseOrder): boolean {
  const gtag = getGtag();
  if (!gtag) return false;

  const transactionId = String(order.transaction_id || '').trim();
  if (!transactionId) return false;

  const guardKey = `${PURCHASE_GUARD_PREFIX}${transactionId}`;
  try {
    if (window.sessionStorage.getItem(guardKey) === '1') {
      return false;
    }
  } catch {
    // Ignore storage access errors (e.g. strict privacy modes)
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
  };

  gtag('event', 'purchase', payload);

  try {
    window.sessionStorage.setItem(guardKey, '1');
  } catch {
    // Ignore storage access errors
  }

  return true;
}

export function trackSearch(searchTerm: string): void {
  const gtag = getGtag();
  if (!gtag || !searchTerm) return;

  gtag('event', 'search', {
    search_term: searchTerm,
  });
}
