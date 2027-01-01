"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  MONTH_NAMES_FULL,
  formatDateKey,
  formatDdMmYyyy,
  getDaysInMonth,
  getIstParts,
  parseDateKey,
} from '@/lib/utils/salesReport';

interface IstDatePickerProps {
  label: string;
  value: string; // YYYY-MM-DD
  onChange: (nextDateKey: string) => void;
  minYear?: number;
  maxYear?: number;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export default function IstDatePicker({
  label,
  value,
  onChange,
  minYear = 2024,
  maxYear,
}: IstDatePickerProps) {
  const istNow = useMemo(() => getIstParts(), []);
  const resolvedMaxYear = maxYear ?? istNow.year + 1;

  const parsedValue = useMemo(() => parseDateKey(value), [value]);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsedValue?.year ?? istNow.year);
  const [viewMonth, setViewMonth] = useState(parsedValue?.month ?? istNow.month);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  // Sync calendar view whenever external value changes (e.g. Quick Presets)
  useEffect(() => {
    if (parsedValue) {
      setViewYear(parsedValue.year);
      setViewMonth(parsedValue.month);
    }
  }, [parsedValue]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const years = useMemo(() => {
    const start = Math.min(minYear, viewYear);
    const end = Math.max(resolvedMaxYear, viewYear);
    const list: number[] = [];
    for (let y = end; y >= start; y--) list.push(y);
    return list;
  }, [minYear, resolvedMaxYear, viewYear]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay(); // 0=Sun
    const daysCount = getDaysInMonth(viewYear, viewMonth);
    const cells: Array<{ day: number | null; key: string; dateKey?: string }> = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, key: `pad-start-${i}` });
    }
    for (let d = 1; d <= daysCount; d++) {
      const dateKey = formatDateKey(viewYear, viewMonth, d);
      cells.push({ day: d, key: dateKey, dateKey });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (dateKey: string) => {
    onChange(dateKey);
    setOpen(false);
  };

  const displayText = parsedValue ? formatDdMmYyyy(value) : 'Select date';

  return (
    <div ref={wrapperRef} className="relative space-y-1.5">
      <label className="block text-xs font-bold text-slate-700">{label}</label>

      {/* Input + Dedicated Calendar Button (matches reference UI) */}
      <div className="flex items-stretch">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`flex-1 h-10 px-3 rounded-l-lg border border-r-0 text-left text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
            open
              ? 'border-blue-500 ring-2 ring-blue-500/20 bg-white text-slate-900'
              : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
          }`}
        >
          {displayText}
        </button>
        <button
          type="button"
          aria-label={`Open ${label} calendar`}
          onClick={() => setOpen((o) => !o)}
          className={`h-10 w-10 rounded-r-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            open
              ? 'border-blue-500 bg-blue-600 text-white'
              : 'border-slate-300 bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
          }`}
        >
          <CalendarIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Popover Calendar */}
      {open && (
        <div
          role="dialog"
          aria-label={`${label} calendar`}
          className="absolute right-0 lg:right-0 left-0 sm:left-auto z-50 mt-1.5 w-[280px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white shadow-xl p-3 space-y-3"
        >
          {/* Month & Year selectors + Prev/Next arrows */}
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1 flex-1 min-w-0">
              <select
                aria-label="Select month"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="flex-1 min-w-0 h-8 px-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {MONTH_NAMES_FULL.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName.slice(0, 3)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Select year"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="w-[70px] h-8 px-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS.map((wd) => (
              <span key={wd} className="text-[10px] font-black uppercase text-slate-400 py-1">
                {wd}
              </span>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {calendarCells.map((cell) => {
              if (!cell.day || !cell.dateKey) {
                return <span key={cell.key} className="h-8" />;
              }
              const isSelected = cell.dateKey === value;
              const isToday = cell.dateKey === istNow.dateKey;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => handleSelectDay(cell.dateKey!)}
                  className={`h-8 w-full rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-xs'
                      : isToday
                        ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-300 hover:bg-blue-100'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => handleSelectDay(istNow.dateKey)}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
            >
              Today (IST)
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
