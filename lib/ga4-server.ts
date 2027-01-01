import crypto from 'crypto';
import Order from '@/lib/models/Order';
import StoreConfig from '@/lib/models/StoreConfig';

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

const buildFallbackClientId = (seed: string): string => {
  const hash = crypto.createHash('sha256').update(seed).digest();
  const part1 = hash.readUInt32BE(0) % 2147483647;
  const part2 = Math.floor(Date.now() / 1000);
  return `${Math.max(1, part1)}.${part2}`;
};

export interface ServerGA4Result {
  sent: boolean;
  reason?: string;
}

/**
 * Sends a server-side GA4 `purchase` event via Measurement Protocol.
 *
 * - Only runs when `GA4_API_SECRET` (or `GA_API_SECRET`) is configured in env.
 * - Uses an atomic `ga4PurchaseSent` flag on the Order docs so it fires at most once.
 * - Reuses the exact same `transaction_id` as client `gtag.js` so GA4 automatically
 *   deduplicates revenue/transactions while still capturing UPI app-switch, closed-tab,
 *   self-healed, and ad-blocker purchases.
 */
export async function sendServerGA4Purchase(
  query: Record<string, string>,
  transactionId: string
): Promise<ServerGA4Result> {
  const cleanTxId = String(transactionId || '').trim();
  if (!cleanTxId) return { sent: false, reason: 'missing_transaction_id' };

  const apiSecret = (process.env.GA4_API_SECRET || process.env.GA_API_SECRET || '').trim();
  if (!apiSecret) {
    return { sent: false, reason: 'missing_api_secret' };
  }

  let markedIds: any[] = [];
  try {
    const storeConfig = (await StoreConfig.findOne({}).select('googleAnalyticsId').lean()) as any;
    const measurementId = String(
      storeConfig?.googleAnalyticsId ||
        process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ||
        process.env.GA_MEASUREMENT_ID ||
        process.env.NEXT_PUBLIC_GA_ID ||
        ''
    ).trim();

    if (!measurementId) {
      return { sent: false, reason: 'missing_measurement_id' };
    }

    const candidateOrders = (await Order.find({
      ...query,
      status: { $in: ['placed', 'accepted', 'preparing', 'shipped', 'completed'] },
      ga4PurchaseSent: { $ne: true },
    })
      .populate('products.productId', 'title category')
      .lean()) as any[];

    if (candidateOrders.length === 0) {
      return { sent: false, reason: 'already_sent_or_no_paid_orders' };
    }

    markedIds = candidateOrders.map((o) => o._id);

    // Atomic claim so concurrent verify-order + self-heal calls never double-send
    const claim = await Order.updateMany(
      { _id: { $in: markedIds }, ga4PurchaseSent: { $ne: true } },
      { $set: { ga4PurchaseSent: true } }
    );
    if (!claim.modifiedCount) {
      return { sent: false, reason: 'already_claimed' };
    }

    let totalValue = 0;
    let totalShipping = 0;
    const items: Array<{
      item_id: string;
      item_name: string;
      item_category: string;
      price: number;
      quantity: number;
    }> = [];

    let gaClientId: string | undefined;
    let userId: string | undefined;

    for (const ord of candidateOrders) {
      totalValue += Number(ord.totalAmount) || 0;
      totalShipping += Number(ord.shippingAmount) || 0;
      if (!gaClientId && typeof ord.gaClientId === 'string' && /^\d+\.\d+$/.test(ord.gaClientId)) {
        gaClientId = ord.gaClientId;
      }
      if (!userId && ord.userId) {
        userId = String(ord.userId);
      }

      for (const line of ord.products || []) {
        const prod = line.productId && typeof line.productId === 'object' ? line.productId : null;
        items.push({
          item_id: String(prod?._id || line.productId || ''),
          item_name: String(prod?.title || 'Product'),
          item_category: String(prod?.category || 'Aquatic'),
          price: toMoney(line.price),
          quantity: toQuantity(line.quantity),
        });
      }
    }

    const clientId = gaClientId || buildFallbackClientId(userId || cleanTxId);
    const itemsTotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const value = totalValue > 0 ? toMoney(totalValue) : toMoney(itemsTotal + totalShipping);

    const mpPayload: Record<string, any> = {
      client_id: clientId,
      non_personalized_ads: false,
      events: [
        {
          name: 'purchase',
          params: {
            transaction_id: cleanTxId,
            currency: 'INR',
            value,
            shipping: toMoney(totalShipping),
            engagement_time_msec: 100,
            items,
          },
        },
      ],
    };

    const endpoint = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
      measurementId
    )}&api_secret=${encodeURIComponent(apiSecret)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mpPayload),
    });

    if (!res.ok) {
      await Order.updateMany({ _id: { $in: markedIds } }, { $set: { ga4PurchaseSent: false } }).catch(() => {});
      console.error(`GA4 MP purchase failed for ${cleanTxId}: HTTP ${res.status}`);
      return { sent: false, reason: `http_${res.status}` };
    }

    return { sent: true };
  } catch (err) {
    if (markedIds.length > 0) {
      await Order.updateMany({ _id: { $in: markedIds } }, { $set: { ga4PurchaseSent: false } }).catch(() => {});
    }
    console.error(`GA4 MP purchase error for ${cleanTxId}:`, err);
    return { sent: false, reason: 'exception' };
  }
}
