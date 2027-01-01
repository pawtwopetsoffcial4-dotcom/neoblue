"use client";

import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { formatInr, type SalesSeriesRow } from '@/lib/utils/salesReport';

interface SalesBarChartProps {
  rows: SalesSeriesRow[];
  title: string;
  subtitle?: string;
  includeCancelled: boolean;
}

export default function SalesBarChart({
  rows,
  title,
  subtitle,
  includeCancelled,
}: SalesBarChartProps) {
  const [metric, setMetric] = useState<'revenue' | 'orders'>('revenue');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxValue = useMemo(() => {
    const vals = rows.map((r) => (metric === 'revenue' ? r.netRevenue : r.ordersCount));
    return Math.max(...vals, 1);
  }, [rows, metric]);

  const totalNonZero = useMemo(
    () => rows.filter((r) => (metric === 'revenue' ? r.netRevenue : r.ordersCount) > 0).length,
    [rows, metric]
  );

  const hoveredRow = hoveredIdx !== null ? rows[hoveredIdx] : null;
  const minBarWidthClass = rows.length > 20 ? 'min-w-[640px]' : rows.length > 10 ? 'min-w-[520px]' : 'w-full';

  return (
    <section className="rounded-3xl bg-white border border-blue-100/80 p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-blue-600" />
            {title}
          </h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 w-fit">
          <button
            type="button"
            onClick={() => setMetric('revenue')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              metric === 'revenue'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Revenue (₹)
          </button>
          <button
            type="button"
            onClick={() => setMetric('orders')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              metric === 'orders'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Orders
          </button>
        </div>
      </div>

      {/* Interactive readout bar (works nicely on both desktop hover & mobile tap) */}
      <div className="rounded-2xl border border-blue-100 bg-blue-50/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs min-h-[40px]">
        {hoveredRow ? (
          <>
            <span className="font-black text-slate-900">{hoveredRow.label}</span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold text-slate-700">
              <span className="text-blue-700 font-black">
                {includeCancelled ? 'Total Rev' : 'Net Rev'}: {formatInr(hoveredRow.netRevenue)}
              </span>
              <span>Paid: {hoveredRow.paidOrdersCount}</span>
              <span>Cancelled: {hoveredRow.cancelledCount}</span>
              <span>Shipping: {formatInr(hoveredRow.shippingTotal)}</span>
              <span>AOV: {formatInr(hoveredRow.averageOrderValue)}</span>
            </div>
          </>
        ) : (
          <span className="text-slate-500 font-medium">
            {totalNonZero > 0
              ? 'Hover or tap any bar to inspect exact revenue, orders, shipping, cancelled count, and AOV.'
              : 'No non-pending orders found in this period yet.'}
          </span>
        )}
      </div>

      {/* Responsive Chart Canvas */}
      <div className="overflow-x-auto pb-2 -mx-1 px-1">
        <div className={`${minBarWidthClass}`}>
          {/* Y-axis max hint */}
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 mb-1.5 px-1">
            <span>
              Peak: {metric === 'revenue' ? formatInr(maxValue) : `${maxValue} orders`}
            </span>
            <span>{includeCancelled ? 'Includes cancelled' : 'Excludes cancelled & pending'}</span>
          </div>

          <div className="relative h-56 sm:h-64 flex items-end gap-1 sm:gap-2 px-2 pt-4 pb-1 border-b border-l border-slate-200 bg-gradient-to-b from-slate-50/50 to-white rounded-bl-xl">
            {/* Horizontal grid lines */}
            <div className="pointer-events-none absolute inset-x-0 top-1/4 border-t border-dashed border-slate-100" />
            <div className="pointer-events-none absolute inset-x-0 top-2/4 border-t border-dashed border-slate-100" />
            <div className="pointer-events-none absolute inset-x-0 top-3/4 border-t border-dashed border-slate-100" />

            {rows.map((row, idx) => {
              const value = metric === 'revenue' ? row.netRevenue : row.ordersCount;
              const pct = value > 0 ? Math.max((value / maxValue) * 100, 4) : 0;
              const isHovered = hoveredIdx === idx;
              const hasCancelled = row.cancelledCount > 0;

              return (
                <button
                  key={row.key}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  onClick={() => setHoveredIdx(idx)}
                  className="relative z-10 flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
                  aria-label={`${row.label}: ${metric === 'revenue' ? formatInr(row.netRevenue) : `${row.ordersCount} orders`}`}
                >
                  {/* Value label above bar when compact */}
                  {rows.length <= 12 && value > 0 && (
                    <span className="hidden sm:block text-[10px] font-bold text-slate-600 mb-1 whitespace-nowrap">
                      {metric === 'revenue'
                        ? value >= 1000
                          ? `₹${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`
                          : `₹${Math.round(value)}`
                        : value}
                    </span>
                  )}

                  <div
                    className={`w-full max-w-[44px] rounded-t-lg transition-all duration-200 ${
                      value === 0
                        ? 'bg-slate-200/60 h-[2px]'
                        : isHovered
                          ? 'bg-indigo-600 shadow-md shadow-indigo-500/20'
                          : metric === 'revenue'
                            ? 'bg-blue-600 group-hover:bg-indigo-600'
                            : 'bg-emerald-600 group-hover:bg-emerald-700'
                    }`}
                    style={value > 0 ? { height: `${pct}%` } : undefined}
                  />
                  {hasCancelled && value > 0 && (
                    <span
                      className="sr-only"
                    >
                      {row.cancelledCount} cancelled
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* X-axis labels */}
          <div className="flex items-start gap-1 sm:gap-2 px-2 mt-2">
            {rows.map((row, idx) => (
              <div
                key={row.key}
                className={`flex-1 text-center text-[10px] font-bold truncate ${
                  hoveredIdx === idx ? 'text-blue-700' : 'text-slate-500'
                }`}
                title={row.label}
              >
                {row.shortLabel}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
