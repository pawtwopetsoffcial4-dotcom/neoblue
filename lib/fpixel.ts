import {
  trackAddToCart as trackGA4AddToCart,
  trackBeginCheckout as trackGA4BeginCheckout,
  trackPurchase as trackGA4Purchase,
  trackSearch as trackGA4Search,
  trackViewItem as trackGA4ViewItem,
  type GA4ItemInput,
} from '@/lib/analytics';

export const FB_PIXEL_ID = process.env.FACEBOOK_PIXEL_ID || process.env.NEXT_PUBLIC_FACEBOOK_PIXEL_ID || '1689531238818724';

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
    _fbq?: (...args: any[]) => void;
  }
}

export const pageview = () => {
  if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
    window.fbq('track', 'PageView');
  }
};

export const event = (name: string, options: Record<string, any> = {}) => {
  if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
    window.fbq('track', name, options);
  }
};

// Standard Meta Pixel & Google Analytics E-Commerce Events
export const trackViewContent = ({
  id,
  name,
  category,
  price,
  currency = 'INR',
}: {
  id: string;
  name: string;
  category?: string;
  price: number;
  currency?: string;
}) => {
  event('ViewContent', {
    content_ids: [id],
    content_name: name,
    content_category: category || 'Aquatic',
    content_type: 'product',
    value: Number(price) || 0,
    currency,
  });

  trackGA4ViewItem(
    {
      item_id: id,
      item_name: name,
      item_category: category || 'Aquatic',
      price: Number(price) || 0,
      quantity: 1,
    },
    currency
  );
};

export const trackAddToCart = ({
  id,
  name,
  category,
  price,
  quantity = 1,
  currency = 'INR',
}: {
  id: string;
  name: string;
  category?: string;
  price: number;
  quantity?: number;
  currency?: string;
}) => {
  event('AddToCart', {
    content_ids: [id],
    content_name: name,
    content_category: category || 'Aquatic',
    content_type: 'product',
    value: (Number(price) || 0) * (Number(quantity) || 1),
    currency,
    num_items: quantity,
  });

  trackGA4AddToCart(
    {
      item_id: id,
      item_name: name,
      item_category: category || 'Aquatic',
      price: Number(price) || 0,
      quantity: Number(quantity) || 1,
    },
    currency
  );
};

export const trackInitiateCheckout = ({
  value,
  shipping,
  currency = 'INR',
  num_items,
  content_ids,
  items,
}: {
  value: number;
  shipping?: number;
  currency?: string;
  num_items?: number;
  content_ids?: string[];
  items?: GA4ItemInput[];
}) => {
  const safeValue = Number(value) || 0;
  const resolvedItems: GA4ItemInput[] =
    items && items.length > 0
      ? items
      : (content_ids || []).map((id) => ({ item_id: id }));

  event('InitiateCheckout', {
    value: safeValue,
    currency,
    num_items: num_items || resolvedItems.reduce((s, i) => s + (Number(i.quantity) || 1), 0) || 1,
    content_ids: content_ids || resolvedItems.map((i) => i.item_id),
    content_type: 'product',
  });

  trackGA4BeginCheckout({
    currency,
    value: safeValue,
    shipping,
    items: resolvedItems,
  });
};

export const trackPurchase = ({
  orderId,
  value,
  shipping = 0,
  currency = 'INR',
  content_ids,
  num_items,
  items,
}: {
  orderId: string;
  value: number;
  shipping?: number;
  currency?: string;
  content_ids?: string[];
  num_items?: number;
  items?: GA4ItemInput[];
}) => {
  const safeValue = Number(value) || 0;
  const resolvedItems: GA4ItemInput[] =
    items && items.length > 0
      ? items
      : (content_ids || []).map((id) => ({ item_id: id }));

  event('Purchase', {
    content_type: 'product',
    content_ids: content_ids || resolvedItems.map((i) => i.item_id),
    value: safeValue,
    currency,
    num_items: num_items || resolvedItems.reduce((s, i) => s + (Number(i.quantity) || 1), 0) || 1,
    order_id: orderId,
  });

  trackGA4Purchase({
    transaction_id: orderId,
    currency,
    value: safeValue,
    shipping: Number(shipping) || 0,
    items: resolvedItems,
  });
};

export const trackSearch = ({ search_string }: { search_string: string }) => {
  if (!search_string) return;
  event('Search', {
    search_string,
  });

  trackGA4Search(search_string);
};
