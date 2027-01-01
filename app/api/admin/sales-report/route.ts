import { NextRequest } from 'next/server';
import { connectDB, isDatabaseConnectivityError } from '@/lib/db';
import Order from '@/lib/models/Order';
import {
  createErrorResponse,
  createSuccessResponse,
  getTokenFromRequest,
  verifyToken,
} from '@/lib/utils/auth';
import {
  IST_TIMEZONE,
  MONTH_NAMES_FULL,
  MONTH_NAMES_SHORT,
  addDaysToDateKey,
  calcPctChange,
  formatDateKey,
  formatDdMmYyyy,
  formatShortIstDate,
  getDaysInMonth,
  getIstParts,
  getMondayIstDateKey,
  istDayStartUtc,
  parseDateKey,
  roundMoney,
  type SalesPeriod,
  type SalesSeriesRow,
  type SalesStatusFilter,
  type SalesSummaryKpis,
} from '@/lib/utils/salesReport';

export const dynamic = 'force-dynamic';

const VALID_STATUS_FILTERS = new Set<SalesStatusFilter>([
  'paid',
  'all',
  'completed',
  'shipped',
  'accepted',
  'preparing',
  'placed',
  'cancelled',
]);

type RawBucket = {
  _id: string | number | null;
  paidOrdersCount: number;
  paidRevenue: number;
  paidShipping: number;
  paidProductsCount: number;
  cancelledCount: number;
  cancelledRevenue: number;
  cancelledShipping: number;
  cancelledProductsCount: number;
  matchedOrdersCount?: number;
  matchedRevenue?: number;
  matchedShipping?: number;
  matchedProductsCount?: number;
};

const ORDER_ITEMS_QTY_EXPR = {
  $reduce: {
    input: { $ifNull: ['$products', []] },
    initialValue: 0,
    in: { $add: ['$$value', { $ifNull: ['$$this.quantity', 0] }] },
  },
};

function buildSummaryGroupFields() {
  return {
    paidOrdersCount: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, 1] } },
    paidRevenue: {
      $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, { $ifNull: ['$totalAmount', 0] }] },
    },
    paidShipping: {
      $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, { $ifNull: ['$shippingAmount', 0] }] },
    },
    paidProductsCount: {
      $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, ORDER_ITEMS_QTY_EXPR] },
    },
    cancelledCount: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
    cancelledRevenue: {
      $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, { $ifNull: ['$totalAmount', 0] }, 0] },
    },
    cancelledShipping: {
      $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, { $ifNull: ['$shippingAmount', 0] }, 0] },
    },
    cancelledProductsCount: {
      $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, ORDER_ITEMS_QTY_EXPR, 0] },
    },
    matchedOrdersCount: { $sum: 1 },
    matchedRevenue: { $sum: { $ifNull: ['$totalAmount', 0] } },
    matchedShipping: { $sum: { $ifNull: ['$shippingAmount', 0] } },
    matchedProductsCount: { $sum: ORDER_ITEMS_QTY_EXPR },
  };
}

function buildStatusMatch(statusFilter: SalesStatusFilter): Record<string, any> {
  if (statusFilter === 'paid') {
    return { status: { $nin: ['pending', 'cancelled'] } };
  }
  if (statusFilter === 'all') {
    return { status: { $ne: 'pending' } };
  }
  return { status: statusFilter };
}

function buildSummary(
  bucket: RawBucket | undefined,
  includeCancelled: boolean,
  statusFilter: SalesStatusFilter
): SalesSummaryKpis {
  const paidOrdersCount = bucket?.paidOrdersCount ?? 0;
  const paidRevenue = roundMoney(bucket?.paidRevenue ?? 0);
  const paidShipping = roundMoney(bucket?.paidShipping ?? 0);
  const paidProductsCount = bucket?.paidProductsCount ?? 0;
  const cancelledCount = bucket?.cancelledCount ?? 0;
  const cancelledRevenue = roundMoney(bucket?.cancelledRevenue ?? 0);
  const cancelledShipping = roundMoney(bucket?.cancelledShipping ?? 0);
  const cancelledProductsCount = bucket?.cancelledProductsCount ?? 0;

  if (statusFilter === 'cancelled') {
    const averageOrderValue = cancelledCount > 0 ? roundMoney(cancelledRevenue / cancelledCount) : 0;
    return {
      netRevenue: cancelledRevenue,
      paidRevenue: 0,
      totalShipping: cancelledShipping,
      paidShipping: 0,
      ordersCount: cancelledCount,
      paidOrdersCount: 0,
      productsCount: cancelledProductsCount,
      averageOrderValue,
      cancelledCount,
      cancelledRevenue,
      cancelledShipping,
    };
  }

  const useAllMatched = includeCancelled || statusFilter === 'all';
  const ordersCount = useAllMatched ? paidOrdersCount + cancelledCount : paidOrdersCount;
  const netRevenue = useAllMatched ? roundMoney(paidRevenue + cancelledRevenue) : paidRevenue;
  const totalShipping = useAllMatched
    ? roundMoney(paidShipping + cancelledShipping)
    : paidShipping;
  const productsCount = useAllMatched
    ? paidProductsCount + cancelledProductsCount
    : paidProductsCount;
  const averageOrderValue = ordersCount > 0 ? roundMoney(netRevenue / ordersCount) : 0;

  return {
    netRevenue,
    paidRevenue,
    totalShipping,
    paidShipping,
    ordersCount,
    paidOrdersCount,
    productsCount,
    averageOrderValue,
    cancelledCount,
    cancelledRevenue,
    cancelledShipping,
  };
}

function buildBucketRow(
  key: string,
  label: string,
  shortLabel: string,
  dateStartKey: string,
  dateEndKey: string,
  bucket: RawBucket | undefined,
  includeCancelled: boolean,
  statusFilter: SalesStatusFilter,
  dateRange?: string
): SalesSeriesRow {
  const summary = buildSummary(bucket, includeCancelled, statusFilter);
  return {
    key,
    label,
    shortLabel,
    dateStart: formatDdMmYyyy(dateStartKey),
    dateEnd: formatDdMmYyyy(dateEndKey),
    ...(dateRange ? { dateRange } : {}),
    paidOrdersCount: summary.paidOrdersCount,
    cancelledCount: summary.cancelledCount,
    ordersCount: summary.ordersCount,
    productsCount: summary.productsCount,
    shippingTotal: summary.totalShipping,
    netRevenue: summary.netRevenue,
    paidRevenue: summary.paidRevenue,
    cancelledRevenue: summary.cancelledRevenue,
    averageOrderValue: summary.averageOrderValue,
  };
}

async function aggregateSummaryRange(
  startUtc: Date,
  endUtc: Date,
  statusMatch: Record<string, any>,
  dateField: 'createdAt' | 'completedAt' = 'createdAt'
): Promise<RawBucket> {
  const dateFilter =
    dateField === 'completedAt'
      ? {
          $or: [
            { completedAt: { $gte: startUtc, $lt: endUtc } },
            { completedAt: null, createdAt: { $gte: startUtc, $lt: endUtc } },
            { completedAt: { $exists: false }, createdAt: { $gte: startUtc, $lt: endUtc } },
          ],
        }
      : { createdAt: { $gte: startUtc, $lt: endUtc } };

  const rows = await Order.aggregate([
    {
      $match: {
        ...statusMatch,
        ...dateFilter,
      },
    },
    {
      $group: {
        _id: null,
        ...buildSummaryGroupFields(),
      },
    },
  ]);
  return (
    rows[0] ?? {
      _id: null,
      paidOrdersCount: 0,
      paidRevenue: 0,
      paidShipping: 0,
      paidProductsCount: 0,
      cancelledCount: 0,
      cancelledRevenue: 0,
      cancelledShipping: 0,
      cancelledProductsCount: 0,
    }
  );
}

export async function GET(request: NextRequest) {
  try {
    const token = getTokenFromRequest(request);
    if (!token) {
      return createErrorResponse('Unauthorized', 401);
    }

    const payload = verifyToken(token);
    if (!payload || payload.role !== 'admin') {
      return createErrorResponse('Forbidden', 403);
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const rawPeriod = (searchParams.get('period') || 'monthly').toLowerCase();
    const period: SalesPeriod =
      rawPeriod === 'daily' ||
      rawPeriod === 'weekly' ||
      rawPeriod === 'monthly' ||
      rawPeriod === 'yearly'
        ? rawPeriod
        : 'monthly';

    const rawStatus = (searchParams.get('status') || '').toLowerCase() as SalesStatusFilter;
    const includeCancelledParam = searchParams.get('includeCancelled') === 'true';

    const statusFilter: SalesStatusFilter = VALID_STATUS_FILTERS.has(rawStatus)
      ? rawStatus
      : includeCancelledParam
        ? 'all'
        : 'paid';

    const includeCancelled = statusFilter === 'all' || statusFilter === 'cancelled' || includeCancelledParam;
    const statusMatch = buildStatusMatch(statusFilter);

    const dateFieldParam = searchParams.get('dateField') === 'completedAt' && statusFilter === 'completed'
      ? 'completedAt'
      : 'createdAt';
    const dateExpr: any =
      dateFieldParam === 'completedAt'
        ? { $ifNull: ['$completedAt', '$createdAt'] }
        : '$createdAt';

    const istNow = getIstParts();

    const parsedYear = Number(searchParams.get('year'));
    const year =
      Number.isInteger(parsedYear) && parsedYear >= 2020 && parsedYear <= istNow.year + 2
        ? parsedYear
        : istNow.year;

    const parsedMonth = Number(searchParams.get('month'));
    const month =
      Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
        ? parsedMonth
        : istNow.month;

    const rawWeekMode = searchParams.get('weekMode');
    const weekMode: 'last12' | 'year' =
      rawWeekMode === 'year' || (rawWeekMode !== 'last12' && searchParams.has('year'))
        ? 'year'
        : 'last12';

    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');
    const customFrom = fromParam ? parseDateKey(fromParam) : null;
    const customTo = toParam ? parseDateKey(toParam) : null;
    const hasCustomRange = Boolean(
      customFrom &&
        customTo &&
        formatDateKey(customFrom.year, customFrom.month, customFrom.day) <=
          formatDateKey(customTo.year, customTo.month, customTo.day)
    );

    const summaryFields = buildSummaryGroupFields();

    // Fetch available years & all-time reconciliation in parallel
    const [reconciliationRows, pendingRows, yearsRows] = await Promise.all([
      Order.aggregate([
        { $match: { status: { $ne: 'pending' } } },
        { $group: { _id: null, ...summaryFields } },
      ]),
      Order.aggregate([
        { $match: { status: 'pending' } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            revenue: { $sum: { $ifNull: ['$totalAmount', 0] } },
          },
        },
      ]),
      Order.aggregate([
        { $match: { status: { $ne: 'pending' } } },
        {
          $group: {
            _id: { $year: { date: '$createdAt', timezone: IST_TIMEZONE } },
          },
        },
        { $sort: { _id: -1 } },
      ]),
    ]);

    const reconBucket: RawBucket | undefined = reconciliationRows[0];
    const pendingBucket = pendingRows[0];
    const availableYearsSet = new Set<number>([istNow.year]);
    for (const y of yearsRows) {
      if (typeof y?._id === 'number' && Number.isInteger(y._id)) {
        availableYearsSet.add(y._id);
      }
    }
    const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);
    const minYear = availableYears[availableYears.length - 1] ?? istNow.year;
    const maxYear = Math.max(availableYears[0] ?? istNow.year, istNow.year);

    // Determine exact IST date window
    let fromDateKey = '';
    let toDateKey = '';
    let prevFromDateKey = '';
    let prevToDateKey = '';
    let rangeLabel = '';
    let previousLabel = '';
    let isAllTimeYearly = false;

    if (hasCustomRange && customFrom && customTo) {
      fromDateKey = formatDateKey(customFrom.year, customFrom.month, customFrom.day);
      toDateKey = formatDateKey(customTo.year, customTo.month, customTo.day);
      const daySpan =
        Math.round(
          (istDayStartUtc(customTo.year, customTo.month, customTo.day).getTime() -
            istDayStartUtc(customFrom.year, customFrom.month, customFrom.day).getTime()) /
            86400000
        ) + 1;
      prevToDateKey = addDaysToDateKey(fromDateKey, -1);
      prevFromDateKey = addDaysToDateKey(prevToDateKey, -(daySpan - 1));
      rangeLabel = `${formatDdMmYyyy(fromDateKey)} – ${formatDdMmYyyy(toDateKey)}`;
      previousLabel = `Prev ${daySpan} days`;
    } else if (period === 'daily') {
      const days = getDaysInMonth(year, month);
      fromDateKey = formatDateKey(year, month, 1);
      toDateKey = formatDateKey(year, month, days);
      const prevYear = month === 1 ? year - 1 : year;
      const prevMonth = month === 1 ? 12 : month - 1;
      prevFromDateKey = formatDateKey(prevYear, prevMonth, 1);
      prevToDateKey = formatDateKey(prevYear, prevMonth, getDaysInMonth(prevYear, prevMonth));
      rangeLabel = `${MONTH_NAMES_FULL[month - 1]} ${year}`;
      previousLabel = `${MONTH_NAMES_SHORT[prevMonth - 1]} ${prevYear}`;
    } else if (period === 'weekly') {
      if (weekMode === 'year') {
        fromDateKey = getMondayIstDateKey(formatDateKey(year, 1, 1));
        toDateKey = addDaysToDateKey(getMondayIstDateKey(formatDateKey(year, 12, 31)), 6);
        prevFromDateKey = getMondayIstDateKey(formatDateKey(year - 1, 1, 1));
        prevToDateKey = addDaysToDateKey(getMondayIstDateKey(formatDateKey(year - 1, 12, 31)), 6);
        rangeLabel = `${year} Weekly`;
        previousLabel = `${year - 1}`;
      } else {
        const thisMondayKey = getMondayIstDateKey(istNow.dateKey);
        fromDateKey = addDaysToDateKey(thisMondayKey, -11 * 7);
        toDateKey = addDaysToDateKey(thisMondayKey, 6);
        prevToDateKey = addDaysToDateKey(fromDateKey, -1);
        prevFromDateKey = addDaysToDateKey(fromDateKey, -12 * 7);
        rangeLabel = 'Last 12 Weeks';
        previousLabel = 'Prior 12 weeks';
      }
    } else if (period === 'monthly') {
      fromDateKey = formatDateKey(year, 1, 1);
      toDateKey = formatDateKey(year, 12, 31);
      prevFromDateKey = formatDateKey(year - 1, 1, 1);
      prevToDateKey = formatDateKey(year - 1, 12, 31);
      rangeLabel = `${year} Monthly`;
      previousLabel = `${year - 1}`;
    } else {
      isAllTimeYearly = true;
      fromDateKey = formatDateKey(minYear, 1, 1);
      toDateKey = formatDateKey(maxYear, 12, 31);
      prevFromDateKey = formatDateKey(istNow.year - 1, 1, 1);
      prevToDateKey = formatDateKey(istNow.year - 1, 12, 31);
      rangeLabel = `All Years (${minYear}–${maxYear})`;
      previousLabel = `${istNow.year - 1}`;
    }

    const fromParsed = parseDateKey(fromDateKey)!;
    const toParsed = parseDateKey(toDateKey)!;
    const startUtc = istDayStartUtc(fromParsed.year, fromParsed.month, fromParsed.day);
    const endExclParsed = parseDateKey(addDaysToDateKey(toDateKey, 1))!;
    const endUtc = istDayStartUtc(endExclParsed.year, endExclParsed.month, endExclParsed.day);

    const prevFromParsed = parseDateKey(prevFromDateKey)!;
    const prevToExclParsed = parseDateKey(addDaysToDateKey(prevToDateKey, 1))!;
    const prevStartUtc = istDayStartUtc(prevFromParsed.year, prevFromParsed.month, prevFromParsed.day);
    const prevEndUtc = istDayStartUtc(prevToExclParsed.year, prevToExclParsed.month, prevToExclParsed.day);

    // Current IST month vs last IST month (Dashboard snapshot always shows paid net sales)
    const curMonthStartUtc = istDayStartUtc(istNow.year, istNow.month, 1);
    const nextMonthYear = istNow.month === 12 ? istNow.year + 1 : istNow.year;
    const nextMonthNum = istNow.month === 12 ? 1 : istNow.month + 1;
    const curMonthEndUtc = istDayStartUtc(nextMonthYear, nextMonthNum, 1);
    const lastMonthYear = istNow.month === 1 ? istNow.year - 1 : istNow.year;
    const lastMonthNum = istNow.month === 1 ? 12 : istNow.month - 1;
    const lastMonthStartUtc = istDayStartUtc(lastMonthYear, lastMonthNum, 1);

    const groupIdExpr: any =
      period === 'daily'
        ? { $dateToString: { format: '%Y-%m-%d', date: dateExpr, timezone: IST_TIMEZONE } }
        : period === 'weekly'
          ? {
              $dateToString: {
                format: '%Y-%m-%d',
                date: {
                  $dateTrunc: {
                    date: dateExpr,
                    unit: 'week',
                    startOfWeek: 'monday',
                    timezone: IST_TIMEZONE,
                  },
                },
                timezone: IST_TIMEZONE,
              },
            }
          : period === 'monthly'
            ? { $dateToString: { format: '%Y-%m', date: dateExpr, timezone: IST_TIMEZONE } }
            : { $year: { date: dateExpr, timezone: IST_TIMEZONE } };

    const rangeDateMatch =
      dateFieldParam === 'completedAt'
        ? {
            $or: [
              { completedAt: { $gte: startUtc, $lt: endUtc } },
              { completedAt: null, createdAt: { $gte: startUtc, $lt: endUtc } },
              { completedAt: { $exists: false }, createdAt: { $gte: startUtc, $lt: endUtc } },
            ],
          }
        : { createdAt: { $gte: startUtc, $lt: endUtc } };

    const [
      currentBucket,
      prevBucket,
      seriesRaw,
      topProductsRaw,
      vendorsRaw,
      thisMonthBucket,
      lastMonthBucket,
    ] = await Promise.all([
      aggregateSummaryRange(startUtc, endUtc, statusMatch, dateFieldParam),
      aggregateSummaryRange(prevStartUtc, prevEndUtc, statusMatch, dateFieldParam),
      Order.aggregate([
        {
          $match: {
            ...statusMatch,
            ...rangeDateMatch,
          },
        },
        {
          $group: {
            _id: groupIdExpr,
            ...summaryFields,
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Order.aggregate([
        {
          $match: {
            ...statusMatch,
            ...rangeDateMatch,
          },
        },
        { $unwind: '$products' },
        {
          $group: {
            _id: '$products.productId',
            unitsSold: { $sum: { $ifNull: ['$products.quantity', 0] } },
            orderIds: { $addToSet: '$_id' },
            revenue: {
              $sum: {
                $multiply: [
                  { $ifNull: ['$products.price', 0] },
                  { $ifNull: ['$products.quantity', 0] },
                ],
              },
            },
          },
        },
        { $sort: { revenue: -1, unitsSold: -1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: 'products',
            localField: '_id',
            foreignField: '_id',
            as: 'product',
          },
        },
        { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            productId: { $toString: '$_id' },
            title: { $ifNull: ['$product.title', 'Deleted / Unknown Product'] },
            slug: { $ifNull: ['$product.slug', ''] },
            category: { $ifNull: ['$product.category', 'Uncategorized'] },
            unitsSold: 1,
            ordersCount: { $size: '$orderIds' },
            revenue: 1,
          },
        },
      ]),
      Order.aggregate([
        {
          $match: {
            ...statusMatch,
            ...rangeDateMatch,
          },
        },
        {
          $group: {
            _id: '$vendorId',
            ...summaryFields,
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'vendor',
          },
        },
        { $unwind: { path: '$vendor', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            vendorId: { $toString: '$_id' },
            shopName: { $ifNull: ['$vendor.shopName', ''] },
            userName: { $ifNull: ['$vendor.name', ''] },
            email: { $ifNull: ['$vendor.email', ''] },
            paidOrdersCount: 1,
            cancelledCount: 1,
            paidRevenue: 1,
            cancelledRevenue: 1,
            paidShipping: 1,
            cancelledShipping: 1,
          },
        },
      ]),
      aggregateSummaryRange(curMonthStartUtc, curMonthEndUtc, { status: { $ne: 'pending' } }),
      aggregateSummaryRange(lastMonthStartUtc, curMonthStartUtc, { status: { $ne: 'pending' } }),
    ]);

    // Build zero-filled series respecting the requested `period` across custom or preset range!
    const bucketMap = new Map<string, RawBucket>();
    for (const row of seriesRaw as RawBucket[]) {
      if (row?._id !== null && row?._id !== undefined) {
        bucketMap.set(String(row._id), row);
      }
    }

    const series: SalesSeriesRow[] = [];
    if (period === 'daily') {
      let cursor = fromDateKey;
      let guard = 0;
      while (cursor <= toDateKey && guard < 400) {
        const parsed = parseDateKey(cursor)!;
        const label = `${formatShortIstDate(cursor)}, ${parsed.year}`;
        const shortLabel = hasCustomRange ? formatShortIstDate(cursor) : String(parsed.day);
        series.push(
          buildBucketRow(
            cursor,
            label,
            shortLabel,
            cursor,
            cursor,
            bucketMap.get(cursor),
            includeCancelled,
            statusFilter
          )
        );
        cursor = addDaysToDateKey(cursor, 1);
        guard++;
      }
    } else if (period === 'weekly') {
      let cursorMon = getMondayIstDateKey(fromDateKey);
      let guard = 0;
      while (cursorMon <= toDateKey && guard < 105) {
        const sunKey = addDaysToDateKey(cursorMon, 6);
        const rangeStr = `${formatDdMmYyyy(cursorMon)} – ${formatDdMmYyyy(sunKey)}`;
        series.push(
          buildBucketRow(
            cursorMon,
            rangeStr,
            formatShortIstDate(cursorMon),
            cursorMon,
            sunKey,
            bucketMap.get(cursorMon),
            includeCancelled,
            statusFilter,
            rangeStr
          )
        );
        cursorMon = addDaysToDateKey(cursorMon, 7);
        guard++;
      }
    } else if (period === 'monthly') {
      let curY = fromParsed.year;
      let curM = fromParsed.month;
      let guard = 0;
      while (
        (curY < toParsed.year || (curY === toParsed.year && curM <= toParsed.month)) &&
        guard < 60
      ) {
        const key = `${curY}-${String(curM).padStart(2, '0')}`;
        const mDays = getDaysInMonth(curY, curM);
        const mStart = formatDateKey(curY, curM, 1);
        const mEnd = formatDateKey(curY, curM, mDays);
        const label = `${MONTH_NAMES_FULL[curM - 1]} ${curY}`;
        const shortLabel = `${MONTH_NAMES_SHORT[curM - 1]}${fromParsed.year !== toParsed.year ? ` '${String(curY).slice(-2)}` : ''}`;
        series.push(
          buildBucketRow(
            key,
            label,
            shortLabel,
            mStart,
            mEnd,
            bucketMap.get(key),
            includeCancelled,
            statusFilter
          )
        );
        curM++;
        if (curM > 12) {
          curM = 1;
          curY++;
        }
        guard++;
      }
    } else {
      for (let y = fromParsed.year; y <= toParsed.year; y++) {
        series.push(
          buildBucketRow(
            String(y),
            String(y),
            String(y),
            formatDateKey(y, 1, 1),
            formatDateKey(y, 12, 31),
            bucketMap.get(String(y)),
            includeCancelled,
            statusFilter
          )
        );
      }
    }

    const summary = buildSummary(currentBucket, includeCancelled, statusFilter);
    let previousSummary = buildSummary(prevBucket, includeCancelled, statusFilter);
    let deltaSourceCurrent = summary;
    if (isAllTimeYearly && !hasCustomRange) {
      deltaSourceCurrent = buildSummary(bucketMap.get(String(istNow.year)), includeCancelled, statusFilter);
      previousSummary = buildSummary(bucketMap.get(String(istNow.year - 1)), includeCancelled, statusFilter);
      previousLabel = `${istNow.year} vs ${istNow.year - 1}`;
    }

    const thisMonthCur = buildSummary(thisMonthBucket, false, 'paid');
    const thisMonthPrev = buildSummary(lastMonthBucket, false, 'paid');

    const comparison = {
      revenueChangePct: calcPctChange(deltaSourceCurrent.netRevenue, previousSummary.netRevenue),
      ordersChangePct: calcPctChange(deltaSourceCurrent.ordersCount, previousSummary.ordersCount),
      aovChangePct: calcPctChange(
        deltaSourceCurrent.averageOrderValue,
        previousSummary.averageOrderValue
      ),
      shippingChangePct: calcPctChange(
        deltaSourceCurrent.totalShipping,
        previousSummary.totalShipping
      ),
      previousLabel,
      previous: previousSummary,
    };

    const vendors = vendorsRaw
      .map((v: any) => {
        const s = buildSummary(v, includeCancelled, statusFilter);
        return {
          vendorId: v.vendorId || '',
          name:
            String(v.shopName || '').trim() ||
            String(v.userName || '').trim() ||
            String(v.email || '').trim() ||
            'Unknown Vendor',
          email: v.email || '',
          paidOrdersCount: s.ordersCount,
          cancelledCount: s.cancelledCount,
          shippingTotal: s.totalShipping,
          netRevenue: s.netRevenue,
          cancelledRevenue: s.cancelledRevenue,
        };
      })
      .sort((a: any, b: any) => b.netRevenue - a.netRevenue);

    const topProducts = topProductsRaw.map((p: any) => ({
      productId: p.productId || '',
      title: p.title || 'Unknown Product',
      slug: p.slug || '',
      category: p.category || 'Uncategorized',
      unitsSold: p.unitsSold || 0,
      ordersCount: p.ordersCount || 0,
      revenue: roundMoney(p.revenue || 0),
    }));

    const reconPaid = roundMoney(reconBucket?.paidRevenue ?? 0);
    const reconCancelled = roundMoney(reconBucket?.cancelledRevenue ?? 0);
    const reconPaidCount = reconBucket?.paidOrdersCount ?? 0;
    const reconCancelledCount = reconBucket?.cancelledCount ?? 0;

    return createSuccessResponse({
      period,
      statusFilter,
      dateField: dateFieldParam,
      timezone: IST_TIMEZONE,
      year,
      month,
      weekMode,
      includeCancelled,
      rangeLabel,
      fromDate: fromDateKey,
      toDate: toDateKey,
      availableYears,
      summary,
      comparison,
      thisMonthSummary: {
        monthLabel: `${MONTH_NAMES_FULL[istNow.month - 1]} ${istNow.year}`,
        year: istNow.year,
        month: istNow.month,
        current: thisMonthCur,
        previous: thisMonthPrev,
        previousLabel: `${MONTH_NAMES_SHORT[lastMonthNum - 1]} ${lastMonthYear}`,
        revenueChangePct: calcPctChange(thisMonthCur.netRevenue, thisMonthPrev.netRevenue),
        ordersChangePct: calcPctChange(thisMonthCur.ordersCount, thisMonthPrev.ordersCount),
        aovChangePct: calcPctChange(
          thisMonthCur.averageOrderValue,
          thisMonthPrev.averageOrderValue
        ),
      },
      series,
      topProducts,
      vendors,
      reconciliation: {
        allOrdersNonPendingCount: reconPaidCount + reconCancelledCount,
        allOrdersNonPendingRevenue: roundMoney(reconPaid + reconCancelled),
        paidOrdersCount: reconPaidCount,
        paidOrdersRevenue: reconPaid,
        paidOrdersShipping: roundMoney(reconBucket?.paidShipping ?? 0),
        cancelledOrdersCount: reconCancelledCount,
        cancelledOrdersRevenue: reconCancelled,
        cancelledOrdersShipping: roundMoney(reconBucket?.cancelledShipping ?? 0),
        pendingExcludedCount: pendingBucket?.count ?? 0,
        pendingExcludedRevenue: roundMoney(pendingBucket?.revenue ?? 0),
      },
    });
  } catch (error: any) {
    console.error('Sales report API error:', error);
    const isConn =
      error?.code === 'DB_CONNECTIVITY_UNAVAILABLE' ||
      error?.code === 'DB_CONNECTIVITY_TIMEOUT' ||
      isDatabaseConnectivityError(error);
    return createErrorResponse(error?.message || 'Failed to generate sales report', isConn ? 503 : 500);
  }
}
