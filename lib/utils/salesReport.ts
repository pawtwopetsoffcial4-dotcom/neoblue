export const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export type SalesPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type SalesStatusFilter =
  | 'paid'
  | 'all'
  | 'completed'
  | 'shipped'
  | 'accepted'
  | 'preparing'
  | 'placed'
  | 'cancelled';

export type SalesSummaryKpis = {
  netRevenue: number;
  paidRevenue: number;
  totalShipping: number;
  paidShipping: number;
  ordersCount: number;
  paidOrdersCount: number;
  productsCount: number;
  averageOrderValue: number;
  cancelledCount: number;
  cancelledRevenue: number;
  cancelledShipping: number;
};

export type SalesDelta = {
  revenueChangePct: number | null;
  ordersChangePct: number | null;
  aovChangePct: number | null;
  shippingChangePct: number | null;
  previousLabel: string;
  previous: SalesSummaryKpis;
};

export type SalesSeriesRow = {
  key: string;
  label: string;
  shortLabel: string;
  dateStart: string;
  dateEnd: string;
  dateRange?: string;
  paidOrdersCount: number;
  cancelledCount: number;
  ordersCount: number;
  productsCount: number;
  shippingTotal: number;
  netRevenue: number;
  paidRevenue: number;
  cancelledRevenue: number;
  averageOrderValue: number;
};

export type TopProductRow = {
  productId: string;
  title: string;
  slug: string;
  category: string;
  unitsSold: number;
  ordersCount: number;
  revenue: number;
};

export type VendorBreakdownRow = {
  vendorId: string;
  name: string;
  email: string;
  paidOrdersCount: number;
  cancelledCount: number;
  shippingTotal: number;
  netRevenue: number;
  cancelledRevenue: number;
};

export type SalesReconciliation = {
  allOrdersNonPendingCount: number;
  allOrdersNonPendingRevenue: number;
  paidOrdersCount: number;
  paidOrdersRevenue: number;
  paidOrdersShipping: number;
  cancelledOrdersCount: number;
  cancelledOrdersRevenue: number;
  cancelledOrdersShipping: number;
  pendingExcludedCount: number;
  pendingExcludedRevenue: number;
};

export type SalesReportResponse = {
  period: SalesPeriod;
  statusFilter: SalesStatusFilter;
  timezone: string;
  year: number;
  month: number;
  weekMode: 'last12' | 'year';
  includeCancelled: boolean;
  rangeLabel: string;
  fromDate: string;
  toDate: string;
  availableYears: number[];
  summary: SalesSummaryKpis;
  comparison: SalesDelta;
  thisMonthSummary: {
    monthLabel: string;
    year: number;
    month: number;
    current: SalesSummaryKpis;
    previous: SalesSummaryKpis;
    previousLabel: string;
    revenueChangePct: number | null;
    ordersChangePct: number | null;
    aovChangePct: number | null;
  };
  series: SalesSeriesRow[];
  topProducts: TopProductRow[];
  vendors: VendorBreakdownRow[];
  reconciliation: SalesReconciliation;
  midnightSpotCheck?: {
    orderId: string;
    status: string;
    totalAmount: number;
    utcDate: string;
    istDate: string;
  } | null;
};

export const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

export const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

/**
 * Returns the current date parts in Asia/Kolkata (IST) regardless of server timezone.
 */
export function getIstParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  dateKey: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? date.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? date.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? date.getUTCDate());
  return {
    year,
    month,
    day,
    dateKey: formatDateKey(year, month, day),
  };
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const m = String(dateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Converts an IST calendar date (YYYY-MM-DD 00:00:00.000+05:30) to a UTC Date instance.
 */
export function istDayStartUtc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Returns the Monday dateKey (YYYY-MM-DD) for the Monday-Sunday IST week containing dateKey.
 */
export function getMondayIstDateKey(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  const dayOfWeek = d.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  d.setUTCDate(d.getUTCDate() + offset);
  return formatDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function formatShortIstDate(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  return `${MONTH_NAMES_SHORT[parsed.month - 1]} ${parsed.day}`;
}

export function formatFullIstDate(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  return `${String(parsed.day).padStart(2, '0')} ${MONTH_NAMES_SHORT[parsed.month - 1]} ${parsed.year}`;
}

export function formatDdMmYyyy(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  return `${String(parsed.day).padStart(2, '0')}/${String(parsed.month).padStart(2, '0')}/${parsed.year}`;
}

export function calcPctChange(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

export function roundMoney(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function formatInr(value: number): string {
  const rounded = roundMoney(value);
  const hasDecimals = Math.abs(rounded % 1) > 0.001;
  return `₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`;
}

/**
 * Neutralizes CSV formula injection and escapes commas, quotes, and newlines.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedStart = raw.replace(/^[\s]+/, '');
  const neutralized =
    trimmedStart.length > 0 && /^[=+\-@\t\r]/.test(trimmedStart) && typeof value !== 'number'
      ? `'${raw}`
      : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}
