"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  BarChart3,
  Download,
  Filter,
  Loader2,
  Package,
  Store,
  AlertCircle,
  ShoppingBag,
  IndianRupee,
  Truck,
  Boxes,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import SalesBarChart from './SalesBarChart';
import IstDatePicker from './IstDatePicker';
import {
  addDaysToDateKey,
  buildCsvContent,
  formatDateKey,
  formatInr,
  getIstParts,
  roundMoney,
  type SalesPeriod,
  type SalesReportResponse,
  type SalesStatusFilter,
} from '@/lib/utils/salesReport';

const STATUS_OPTIONS: Array<{ value: SalesStatusFilter; label: string }> = [
  { value: 'paid', label: 'Paid Orders (Excl. Cancelled)' },
  { value: 'all', label: 'All Statuses (Incl. Cancelled)' },
  { value: 'completed', label: 'Completed' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'placed', label: 'Placed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const GROUP_OPTIONS: Array<{ value: SalesPeriod; label: string }> = [
  { value: 'daily', label: 'Days' },
  { value: 'weekly', label: 'Weeks' },
  { value: 'monthly', label: 'Months' },
  { value: 'yearly', label: 'Years' },
];

function getDefaultDateRange(period: SalesPeriod, istNow: ReturnType<typeof getIstParts>) {
  if (period === 'daily') {
    // Current month so far (or full month)
    return {
      from: formatDateKey(istNow.year, istNow.month, 1),
      to: istNow.dateKey,
    };
  }
  if (period === 'weekly') {
    return {
      from: addDaysToDateKey(istNow.dateKey, -83),
      to: istNow.dateKey,
    };
  }
  if (period === 'yearly') {
    return {
      from: '2026-01-01',
      to: istNow.dateKey,
    };
  }
  // Default Months view: last 6 months up to today (crisp like screenshot)
  let y = istNow.year;
  let m = istNow.month - 5;
  if (m <= 0) {
    m += 12;
    y -= 1;
  }
  return {
    from: formatDateKey(y, m, 1),
    to: istNow.dateKey,
  };
}

export default function SalesReportsClient() {
  const searchParams = useSearchParams();
  const istNow = useMemo(() => getIstParts(), []);
  const requestIdRef = useRef(0);

  const initialPeriodParam = (searchParams.get('period') || 'monthly').toLowerCase();
  const initialPeriod: SalesPeriod =
    initialPeriodParam === 'daily' ||
    initialPeriodParam === 'weekly' ||
    initialPeriodParam === 'monthly' ||
    initialPeriodParam === 'yearly'
      ? initialPeriodParam
      : 'monthly';

  const initialRange = useMemo(
    () => getDefaultDateRange(initialPeriod, istNow),
    [initialPeriod, istNow]
  );

  // Draft filter inputs (applied on clicking "Filter" button or quick preset)
  const [draftFrom, setDraftFrom] = useState(initialRange.from);
  const [draftTo, setDraftTo] = useState(initialRange.to);
  const [draftPeriod, setDraftPeriod] = useState<SalesPeriod>(initialPeriod);
  const [draftStatus, setDraftStatus] = useState<SalesStatusFilter>('paid');
  const [draftDateField, setDraftDateField] = useState<'createdAt' | 'completedAt'>('completedAt');

  // Active applied filters
  const [applied, setApplied] = useState<{
    from: string;
    to: string;
    period: SalesPeriod;
    status: SalesStatusFilter;
    dateField: 'createdAt' | 'completedAt';
  }>({
    from: initialRange.from,
    to: initialRange.to,
    period: initialPeriod,
    status: 'paid',
    dateField: 'createdAt',
  });

  const [hideEmpty, setHideEmpty] = useState(true);
  const [showInsights, setShowInsights] = useState(false);

  const [data, setData] = useState<SalesReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const syncUrlPeriod = (nextPeriod: SalesPeriod) => {
    if (typeof window !== 'undefined') {
      const nextUrl = `/admin/sales-reports?period=${nextPeriod}`;
      window.history.replaceState(null, '', nextUrl);
    }
  };

  // Only sync when URL ?period changes via external navigation (Dashboard links)
  const urlPeriod = (searchParams.get('period') || '').toLowerCase();
  const prevUrlPeriodRef = useRef<string>(urlPeriod);
  useEffect(() => {
    if (urlPeriod === prevUrlPeriodRef.current) return;
    prevUrlPeriodRef.current = urlPeriod;
    if (urlPeriod === 'daily' || urlPeriod === 'weekly' || urlPeriod === 'monthly' || urlPeriod === 'yearly') {
      const nextRange = getDefaultDateRange(urlPeriod, istNow);
      setDraftPeriod(urlPeriod);
      setDraftFrom(nextRange.from);
      setDraftTo(nextRange.to);
      setApplied((prev) => ({
        ...prev,
        period: urlPeriod,
        from: nextRange.from,
        to: nextRange.to,
      }));
    }
  }, [urlPeriod, istNow]);

  const fetchReport = useCallback(async (filters: typeof applied) => {
    const reqId = ++requestIdRef.current;
    try {
      setLoading(true);
      setError(null);

      const response = (await apiClient.getSalesReport({
        period: filters.period,
        status: filters.status,
        from: filters.from,
        to: filters.to,
        ...(filters.status === 'completed' ? { dateField: filters.dateField } : {}),
      })) as any;

      if (reqId !== requestIdRef.current) return;
      const report: SalesReportResponse = response?.data ?? response;
      setData(report);
    } catch (err: any) {
      if (reqId !== requestIdRef.current) return;
      setError(err?.message || 'Failed to load sales report');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchReport(applied);
  }, [applied, fetchReport]);

  const applyFilters = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (draftFrom && draftTo && draftFrom > draftTo) {
      setError('Date Start cannot be after Date End.');
      return;
    }
    const effectiveDateField = draftStatus === 'completed' ? draftDateField : 'createdAt';
    setApplied({
      from: draftFrom,
      to: draftTo,
      period: draftPeriod,
      status: draftStatus,
      dateField: effectiveDateField,
    });
    syncUrlPeriod(draftPeriod);
  };

  const applyPreset = (preset: 'thisMonth' | 'lastMonth' | 'last6Months' | 'lastYear' | 'allTime') => {
    let from = istNow.dateKey;
    let to = istNow.dateKey;
    let period: SalesPeriod = draftPeriod;

    if (preset === 'thisMonth') {
      from = formatDateKey(istNow.year, istNow.month, 1);
      to = istNow.dateKey;
      period = 'daily';
    } else if (preset === 'lastMonth') {
      const py = istNow.month === 1 ? istNow.year - 1 : istNow.year;
      const pm = istNow.month === 1 ? 12 : istNow.month - 1;
      const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
      from = formatDateKey(py, pm, 1);
      to = formatDateKey(py, pm, lastDay);
      period = 'daily';
    } else if (preset === 'last6Months') {
      let y = istNow.year;
      let m = istNow.month - 5;
      if (m <= 0) {
        m += 12;
        y -= 1;
      }
      from = formatDateKey(y, m, 1);
      to = istNow.dateKey;
      period = 'monthly';
    } else if (preset === 'lastYear') {
      from = formatDateKey(istNow.year - 1, 1, 1);
      to = formatDateKey(istNow.year - 1, 12, 31);
      period = 'monthly';
    } else {
      from = '2026-01-01';
      to = istNow.dateKey;
      period = 'yearly';
    }

    const effectiveDateField = draftStatus === 'completed' ? draftDateField : 'createdAt';
    setDraftFrom(from);
    setDraftTo(to);
    setDraftPeriod(period);
    setApplied({ from, to, period, status: draftStatus, dateField: effectiveDateField });
    syncUrlPeriod(period);
  };

  // Newest row first (matching reference screenshot)
  const visibleRows = useMemo(() => {
    if (!data) return [];
    const base = hideEmpty ? data.series.filter((r) => r.ordersCount > 0) : data.series;
    return [...base].reverse();
  }, [data, hideEmpty]);

  const handleExportCsv = () => {
    if (!data) return;
    const headers = [
      'Date Start',
      'Date End',
      'No. Orders',
      'No. Products',
      'Shipping (INR)',
      'Total (INR)',
      'Avg Order Value (INR)',
    ];

    const rows = visibleRows.map((r) => [
      r.dateStart,
      r.dateEnd,
      r.ordersCount,
      r.productsCount,
      roundMoney(r.shippingTotal),
      roundMoney(r.netRevenue),
      roundMoney(r.averageOrderValue),
    ]);

    rows.push([
      'TOTAL',
      `${applied.from} to ${applied.to}`,
      data.summary.ordersCount,
      data.summary.productsCount,
      roundMoney(data.summary.totalShipping),
      roundMoney(data.summary.netRevenue),
      roundMoney(data.summary.averageOrderValue),
    ]);

    const csv = buildCsvContent(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neoblue-sales-${applied.period}-${applied.from}-to-${applied.to}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const activeStatusLabel =
    STATUS_OPTIONS.find((opt) => opt.value === applied.status)?.label || 'Paid Orders';

  return (
    <div className="space-y-5 pb-10">
      {/* Compact Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-blue-600 mb-0.5">
            Operations &amp; Sales • IST (UTC+05:30)
          </p>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
            Sales Report
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data || loading}
            className="h-10 px-4 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <Link
            href="/admin/orders"
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center shadow-2xs"
          >
            View All Orders
          </Link>
        </div>
      </div>

      {/* Quick 4-Card Summary Strip (clean, scannable) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-center justify-between gap-2 shadow-2xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Sales</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5">
              {data ? formatInr(data.summary.netRevenue) : '—'}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <IndianRupee className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-center justify-between gap-2 shadow-2xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">No. Orders</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5">
              {data ? data.summary.ordersCount.toLocaleString('en-IN') : '—'}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShoppingBag className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-center justify-between gap-2 shadow-2xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">No. Products</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5">
              {data ? data.summary.productsCount.toLocaleString('en-IN') : '—'}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Boxes className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-center justify-between gap-2 shadow-2xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Shipping</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5">
              {data ? formatInr(data.summary.totalShipping) : '—'}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Truck className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Main 2-Column Layout (Table Left + Filter Panel Right — mobile stacks Filter first) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Clean Sales Report Table */}
        <section className="lg:col-span-9 order-2 lg:order-1 rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-black text-slate-800 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-blue-600" />
              Sales Report
              <span className="text-xs font-semibold text-slate-500">
                • {activeStatusLabel}
                {applied.status === 'completed' && (
                  <> ({applied.dateField === 'completedAt' ? 'by Completed Date' : 'by Order Placed Date'})</>
                )}
              </span>
            </h2>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideEmpty}
                onChange={(e) => setHideEmpty(e.target.checked)}
                className="h-3.5 w-3.5 accent-blue-600 rounded"
              />
              Hide empty rows
            </label>
          </div>

          {error && (
            <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              <p className="text-xs font-semibold">Loading report...</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 text-xs font-black border-b border-slate-200">
                      <th className="py-3 px-4 text-left border-r border-slate-200/80">Date Start</th>
                      <th className="py-3 px-4 text-left border-r border-slate-200/80">Date End</th>
                      <th className="py-3 px-4 text-right border-r border-slate-200/80">No. Orders</th>
                      <th className="py-3 px-4 text-right border-r border-slate-200/80">No. Products</th>
                      <th className="py-3 px-4 text-right border-r border-slate-200/80">Shipping</th>
                      <th className="py-3 px-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 px-4 text-center text-sm text-slate-400">
                          No orders found for the selected dates and status. Try widening Date Start / Date End or click a quick preset.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((row) => (
                        <tr
                          key={row.key}
                          className={`border-b border-slate-200/80 hover:bg-blue-50/40 transition-colors ${
                            row.ordersCount === 0 ? 'text-slate-400' : 'text-slate-800'
                          }`}
                        >
                          <td className="py-3 px-4 text-left font-medium tabular-nums border-r border-slate-200/60 whitespace-nowrap">
                            {row.dateStart}
                          </td>
                          <td className="py-3 px-4 text-left font-medium tabular-nums border-r border-slate-200/60 whitespace-nowrap">
                            {row.dateEnd}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold tabular-nums border-r border-slate-200/60">
                            {row.ordersCount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold tabular-nums border-r border-slate-200/60">
                            {row.productsCount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-right font-medium tabular-nums border-r border-slate-200/60">
                            {formatInr(row.shippingTotal)}
                          </td>
                          <td className="py-3 px-4 text-right font-black text-slate-900 tabular-nums">
                            {formatInr(row.netRevenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {data && visibleRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-blue-50/60 border-t-2 border-blue-200 text-slate-900 font-black">
                        <td colSpan={2} className="py-3 px-4 text-left border-r border-blue-100">
                          Total
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums border-r border-blue-100">
                          {data.summary.ordersCount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums border-r border-blue-100">
                          {data.summary.productsCount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums border-r border-blue-100">
                          {formatInr(data.summary.totalShipping)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-blue-700">
                          {formatInr(data.summary.netRevenue)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Clean Footer Caption matching reference */}
              <div className="px-4 sm:px-5 py-3 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {data && data.reconciliation.pendingExcludedCount > 0 && (
                    <>
                      All-time paid: <strong className="text-slate-700">{data.reconciliation.paidOrdersCount}</strong> orders ({formatInr(data.reconciliation.paidOrdersRevenue)}) • Cancelled: <strong className="text-rose-600">{data.reconciliation.cancelledOrdersCount}</strong> ({formatInr(data.reconciliation.cancelledOrdersRevenue)})
                    </>
                  )}
                </span>
                <span className="font-semibold text-slate-600">
                  {visibleRows.length > 0
                    ? `Showing 1 to ${visibleRows.length} of ${visibleRows.length} (1 Page)`
                    : 'Showing 0 results'}
                </span>
              </div>
            </>
          )}
        </section>

        {/* RIGHT: Clean Sticky Filter Panel */}
        <aside className="lg:col-span-3 order-1 lg:order-2 lg:sticky lg:top-20 rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-visible">
          <div className="px-4 py-3.5 bg-slate-50/80 border-b border-slate-200 rounded-t-2xl">
            <h2 className="text-sm font-black text-slate-800 flex items-center gap-2">
              <Filter className="h-4 w-4 text-blue-600" />
              Filter
            </h2>
          </div>

          <form onSubmit={applyFilters} className="p-4 space-y-4">
            <IstDatePicker
              label="Date Start"
              value={draftFrom}
              onChange={(next) => {
                setDraftFrom(next);
                setError(null);
              }}
            />

            <IstDatePicker
              label="Date End"
              value={draftTo}
              onChange={(next) => {
                setDraftTo(next);
                setError(null);
              }}
            />

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Group By</label>
              <select
                value={draftPeriod}
                onChange={(e) => setDraftPeriod(e.target.value as SalesPeriod)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                {GROUP_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Status</label>
              <select
                value={draftStatus}
                onChange={(e) => {
                  const nextStatus = e.target.value as SalesStatusFilter;
                  setDraftStatus(nextStatus);
                  // Apply status immediately so changing dropdown feels instant and responsive
                  const effectiveDateField = nextStatus === 'completed' ? draftDateField : 'createdAt';
                  setApplied({
                    from: draftFrom,
                    to: draftTo,
                    period: draftPeriod,
                    status: nextStatus,
                    dateField: effectiveDateField,
                  });
                }}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {draftStatus === 'completed' && (
              <div className="space-y-1.5 rounded-xl border border-blue-100 bg-blue-50/50 p-3">
                <label className="block text-[11px] font-bold text-blue-800">
                  Group Completed Orders By
                </label>
                <select
                  value={draftDateField}
                  onChange={(e) => {
                    const nextField = e.target.value as 'createdAt' | 'completedAt';
                    setDraftDateField(nextField);
                    setApplied({
                      from: draftFrom,
                      to: draftTo,
                      period: draftPeriod,
                      status: 'completed',
                      dateField: nextField,
                    });
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-blue-200 bg-white text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="completedAt">Completed Date (Delivered)</option>
                  <option value="createdAt">Order Placed Date</option>
                </select>
                <p className="text-[10px] text-blue-700 leading-snug">
                  Orders placed earlier but delivered in Dec count under Dec when using Completed Date.
                </p>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={loading}
                className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Filter className="h-3.5 w-3.5" />
                Filter
              </button>
            </div>
          </form>

          {/* Quick Date Shortcuts */}
          <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Quick Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'thisMonth', label: 'This Month' },
                { id: 'lastMonth', label: 'Last Month' },
                { id: 'last6Months', label: 'Last 6 Months' },
                { id: 'lastYear', label: 'Last Year' },
                { id: 'allTime', label: 'All Years' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id as any)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 text-[11px] font-bold text-slate-600 transition-colors cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Expandable Extra Analytics (keeps main view super clean!) */}
      {data && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setShowInsights((v) => !v)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
          >
            <BarChart3 className="h-4 w-4 text-blue-600" />
            {showInsights ? 'Hide Chart, Top Products & Vendors' : 'Show Chart, Top Products & Vendors'}
            {showInsights ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showInsights && (
            <div className="space-y-5">
              <SalesBarChart
                rows={data.series.filter((r) => !hideEmpty || r.ordersCount > 0)}
                title={`${data.rangeLabel} Chart`}
                subtitle={`Showing ${activeStatusLabel} • ${data.timezone}`}
                includeCancelled={applied.status === 'all' || applied.status === 'cancelled'}
              />

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Top Selling Products */}
                <section className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-3">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Package className="h-4 w-4 text-blue-600" />
                    Top Selling Products
                  </h3>
                  {data.topProducts.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No product sales in this range.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.topProducts.map((item, idx) => (
                        <div key={item.productId || idx} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            {item.slug ? (
                              <Link
                                href={`/products/${item.slug}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs sm:text-sm font-bold text-slate-900 hover:text-blue-600 truncate block"
                              >
                                {idx + 1}. {item.title}
                              </Link>
                            ) : (
                              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                {idx + 1}. {item.title}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-500">
                              {item.unitsSold} units • {item.ordersCount} orders
                            </p>
                          </div>
                          <span className="text-xs sm:text-sm font-black text-slate-900 tabular-nums shrink-0">
                            {formatInr(item.revenue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Vendor-wise Breakdown */}
                <section className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-3">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Store className="h-4 w-4 text-blue-600" />
                    Vendor Breakdown
                  </h3>
                  {data.vendors.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No vendor orders in this range.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[340px] text-xs sm:text-sm">
                        <thead className="text-[11px] uppercase font-black text-slate-400 border-b border-slate-100">
                          <tr>
                            <th className="py-2 pr-2 text-left">Vendor</th>
                            <th className="py-2 px-2 text-right">Orders</th>
                            <th className="py-2 pl-2 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.vendors.map((v) => (
                            <tr key={v.vendorId}>
                              <td className="py-2 pr-2 font-bold text-slate-800 truncate max-w-[180px]">
                                {v.name}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums text-slate-600 font-semibold">
                                {v.paidOrdersCount}
                              </td>
                              <td className="py-2 pl-2 text-right tabular-nums font-black text-slate-900">
                                {formatInr(v.netRevenue)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
