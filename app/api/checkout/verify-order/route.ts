import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createErrorResponse, getTokenFromRequest, verifyToken } from '@/lib/utils/auth';
import { connectDB } from '@/lib/db';
import Order from '@/lib/models/Order';
import Cart from '@/lib/models/Cart';
import StoreConfig from '@/lib/models/StoreConfig';
import { decrementStockForOrder } from '@/lib/utils/stock';
import { createNotification } from '@/lib/utils/notifications';
import { sendServerGA4Purchase } from '@/lib/ga4-server';

const appId = process.env.CASHFREE_APP_ID;
const secretKey = process.env.CASHFREE_SECRET_KEY;
const cashfreeEnv = process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';

const getCashfreeBaseUrl = () => (cashfreeEnv === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com');

const buildOrderSummary = async (query: Record<string, string>, transactionId: string) => {
  const populatedOrders = (await Order.find(query)
    .populate('products.productId', 'title category')
    .lean()) as any[];

  let totalValue = 0;
  let totalShipping = 0;
  const items: Array<{
    item_id: string;
    item_name: string;
    item_category: string;
    price: number;
    quantity: number;
  }> = [];

  for (const ord of populatedOrders) {
    totalValue += Number(ord.totalAmount) || 0;
    totalShipping += Number(ord.shippingAmount) || 0;
    for (const line of ord.products || []) {
      const prod = line.productId && typeof line.productId === 'object' ? line.productId : null;
      items.push({
        item_id: String(prod?._id || line.productId || ''),
        item_name: String(prod?.title || 'Product'),
        item_category: String(prod?.category || 'Aquatic'),
        price: Math.round((Number(line.price) || 0) * 100) / 100,
        quantity: Math.max(1, Math.floor(Number(line.quantity) || 1)),
      });
    }
  }

  return {
    transaction_id: transactionId,
    currency: 'INR',
    value: Math.round(totalValue * 100) / 100,
    shipping: Math.round(totalShipping * 100) / 100,
    items,
  };
};

export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const token = getTokenFromRequest(request);
    if (!token) {
      return createErrorResponse('Unauthorized', 401);
    }

    const payload = verifyToken(token);
    if (!payload || payload.role !== 'user') {
      return createErrorResponse('Only users can verify checkout orders', 403);
    }

    const body = await request.json();
    const { gateway, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;

    if (gateway === 'razorpay' || razorpayOrderId) {
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return createErrorResponse('Missing Razorpay verification parameters', 400);
      }

      const storeConfig = await StoreConfig.findOne({}).lean();
      const rzpKeySecret = (storeConfig as any)?.razorpayKeySecret || process.env.RAZORPAY_KEY_SECRET || '';

      if (!rzpKeySecret) {
        return createErrorResponse('Razorpay secret key is not configured. Please add it in Admin Settings.', 500);
      }

      const text = `${razorpayOrderId}|${razorpayPaymentId}`;
      const generatedSignature = crypto
        .createHmac('sha256', rzpKeySecret)
        .update(text)
        .digest('hex');

      if (generatedSignature !== razorpaySignature) {
        return createErrorResponse('Invalid Razorpay payment signature', 400);
      }

      const ordersToUpdate = await Order.find({ razorpayOrderId });
      if (!ordersToUpdate || ordersToUpdate.length === 0) {
        return createErrorResponse('No orders found for this Razorpay order ID', 404);
      }

      for (const order of ordersToUpdate) {
        if (order.status !== 'placed') {
          order.status = 'placed';
          order.paymentId = razorpayPaymentId;
          await order.save();
          await decrementStockForOrder(order);

          // Trigger notification for the buyer
          await createNotification(
            order.userId,
            'Order Confirmed! 🎉',
            `Your order #${order._id.toString().toUpperCase().slice(-6)} of ₹${order.totalAmount.toFixed(2)} has been placed successfully. Expected delivery is within 8–10 days.`,
            'order_status',
            '/orders'
          ).catch((e) => console.error('Notification buyer error:', e));

          // Trigger notification for the vendor
          await createNotification(
            order.vendorId,
            'New Order Received! 📦',
            `You have received a new order #${order._id.toString().toUpperCase().slice(-6)} for ₹${order.totalAmount.toFixed(2)}.`,
            'new_order',
            '/vendor/orders'
          ).catch((e) => console.error('Notification vendor error:', e));

          // Delete customer's cart in DB completely since order is placed
          await Cart.deleteOne({ userId: order.userId }).catch((e) =>
            console.error('Delete cart error in Razorpay verification:', e)
          );
        }
      }

      const orderSummary = await buildOrderSummary({ razorpayOrderId }, razorpayOrderId);
      await sendServerGA4Purchase({ razorpayOrderId }, razorpayOrderId).catch(() => {});

      return NextResponse.json({
        isPaid: true,
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        orderSummary,
        message: 'Payment verified and orders placed successfully',
      });
    }

    return createErrorResponse('Unsupported payment verification request', 400);
  } catch (error: any) {
    return createErrorResponse(error.message || 'Failed to verify payment', 500);
  }
}

export async function GET(request: NextRequest) {
  try {
    await connectDB();

    if (!appId || !secretKey) {
      return createErrorResponse('Cashfree keys are not configured', 500);
    }

    const token = getTokenFromRequest(request);
    if (!token) {
      return createErrorResponse('Unauthorized', 401);
    }

    const payload = verifyToken(token);
    if (!payload || payload.role !== 'user') {
      return createErrorResponse('Only users can verify checkout orders', 403);
    }

    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get('orderId');

    if (!orderId) {
      return createErrorResponse('Please provide orderId', 400);
    }

    const orderRes = await fetch(`${getCashfreeBaseUrl()}/pg/orders/${orderId}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': '2023-08-01',
      },
    });

    const orderData = await orderRes.json();
    if (!orderRes.ok) {
      return createErrorResponse(orderData?.message || 'Failed to verify Cashfree order', orderRes.status);
    }

    let cfPaymentId: string | null = null;
    const paymentsRes = await fetch(`${getCashfreeBaseUrl()}/pg/orders/${orderId}/payments`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': '2023-08-01',
      },
    });

    if (paymentsRes.ok) {
      const payments = await paymentsRes.json();
      const successPayment = Array.isArray(payments)
        ? payments.find((payment: any) => payment?.payment_status === 'SUCCESS')
        : null;
      cfPaymentId = successPayment?.cf_payment_id || null;
    }

    const isPaid = orderData.order_status === 'PAID';
    if (isPaid) {
      const ordersToUpdate = await Order.find({ cashfreeOrderId: orderId });
      for (const order of ordersToUpdate) {
        if (order.status !== 'placed') {
          order.status = 'placed';
          order.paymentId = cfPaymentId || orderId;
          await order.save();
          await decrementStockForOrder(order);

          // Trigger notification for the buyer
          await createNotification(
            order.userId,
            'Order Confirmed! 🎉',
            `Your order #${order._id.toString().toUpperCase().slice(-6)} of ₹${order.totalAmount.toFixed(2)} has been placed successfully. Expected delivery is within 8–10 days.`,
            'order_status',
            '/orders'
          ).catch((e) => console.error('Notification buyer error:', e));

          // Trigger notification for the vendor
          await createNotification(
            order.vendorId,
            'New Order Received! 📦',
            `You have received a new order #${order._id.toString().toUpperCase().slice(-6)} for ₹${order.totalAmount.toFixed(2)}.`,
            'new_order',
            '/vendor/orders'
          ).catch((e) => console.error('Notification vendor error:', e));

          // Delete customer's cart in DB completely since order is placed
          await Cart.deleteOne({ userId: order.userId }).catch((e) =>
            console.error('Delete cart error in Cashfree verification:', e)
          );
        }
      }
    }

    const orderSummary = isPaid
      ? await buildOrderSummary({ cashfreeOrderId: orderId }, orderId)
      : null;

    if (isPaid) {
      await sendServerGA4Purchase({ cashfreeOrderId: orderId }, orderId).catch(() => {});
    }

    return NextResponse.json({
      orderId,
      orderStatus: orderData.order_status,
      paymentStatus: orderData.order_status,
      cfPaymentId,
      isPaid,
      ...(orderSummary ? { orderSummary } : {}),
    });
  } catch (error: any) {
    return createErrorResponse(error.message || 'Failed to verify Cashfree order', 500);
  }
}
