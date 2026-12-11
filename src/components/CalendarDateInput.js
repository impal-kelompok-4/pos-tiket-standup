/**
 * ============================================================================
 * MODUL          : Komponen Input Tanggal Kalender (src/components/CalendarDateInput.js)
 * REFERENSI      : DPPL & SKPL Admin Event / Promo / Laporan
 * PENGEMBANG     : Tim ImPal Kelompok 4
 * DESKRIPSI      : Komponen pemilih tanggal (date picker) kustom berbahasa
 *                  Indonesia dengan dukungan format dd/mm/yyyy, portal popup
 *                  kalender, serta helper parsing dan formatting tanggal.
 * ============================================================================
 */

'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';

export const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export const WEEKDAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function parseDateFlexible(dateStr) {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const year = Number(dmyMatch[3]);
    const parsed = new Date(year, month, day);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month &&
      parsed.getDate() === day
    ) {
      return { year, month, day };
    }
  }
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    const parsed = new Date(year, month, day);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month &&
      parsed.getDate() === day
    ) {
      return { year, month, day };
    }
  }
  return null;
}

export function formatDateDMY(year, monthIndex, day) {
  return `${String(day).padStart(2, '0')}/${String(monthIndex + 1).padStart(2, '0')}/${year}`;
}

export function toDisplayDateDMY(dateStr) {
  const parsed = parseDateFlexible(dateStr);
  if (!parsed) return String(dateStr || '');
  return formatDateDMY(parsed.year, parsed.month, parsed.day);
}

export function toIsoDateString(dateStr, fallback = '2027-04-05') {
  const parsed = parseDateFlexible(dateStr);
  if (!parsed) return fallback;
  return `${parsed.year}-${String(parsed.month + 1).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
}

export default function CalendarDateInput({
  id,
  ariaLabel,
  buttonAriaLabel = 'Buka kalender',
  popoverAriaLabel = 'Pemilih kalender',
  value = '',
  onChange,
  onBeforeOpen,
  disabled = false,
  placeholder = 'DD/MM/YYYY',
  compact = false,
  inputClassName,
  onKeyDown,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [calendarView, setCalendarView] = useState({ year: 2027, month: 3 });
  const [todayDate, setTodayDate] = useState(null);
  const [popoverStyle, setPopoverStyle] = useState(null);

  const containerRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    const now = new Date();
    setTodayDate({
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
    });
  }, []);

  const computePopoverPosition = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
    const width = Math.max(268, Math.min(rect.width || 276, 304));
    const estimatedHeight = 310;
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;

    const rawLeft = rect.right > 0 ? rect.right - width : rect.left;
    const left = Math.max(12, Math.min(rawLeft, vw - width - 12));

    let top = rect.bottom + 6;
    if (rect.bottom + estimatedHeight > vh && rect.top > estimatedHeight) {
      top = Math.max(12, rect.top - estimatedHeight - 6);
    }

    setPopoverStyle({
      position: 'fixed',
      top,
      left,
      width,
      zIndex: 60,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    computePopoverPosition();

    const handlePointerDown = (event) => {
      const inContainer = containerRef.current?.contains(event.target);
      const inPopover = popoverRef.current?.contains(event.target);
      if (!inContainer && !inPopover) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
      }
    };
    const handleReposition = () => {
      computePopoverPosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, computePopoverPosition]);

  const selectedDate = useMemo(() => parseDateFlexible(value), [value]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(calendarView.year, calendarView.month, 1).getDay();
    const daysInMonth = new Date(calendarView.year, calendarView.month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(day);
    }
    return cells;
  }, [calendarView.year, calendarView.month]);

  const calendarYearOptions = useMemo(() => {
    const baseYear = todayDate?.year || 2026;
    const minYear = Math.min(2024, baseYear - 2, calendarView.year - 2);
    const maxYear = Math.max(2035, baseYear + 5, calendarView.year + 5);
    const years = [];
    for (let y = minYear; y <= maxYear; y += 1) {
      years.push(y);
    }
    return years;
  }, [calendarView.year, todayDate?.year]);

  const handleToggle = () => {
    if (disabled && onBeforeOpen) {
      onBeforeOpen();
    } else if (disabled) {
      return;
    }

    setIsOpen((prev) => {
      if (!prev) {
        const parsed = parseDateFlexible(value);
        if (parsed) {
          setCalendarView({ year: parsed.year, month: parsed.month });
        } else {
          const now = new Date();
          setCalendarView({ year: now.getFullYear(), month: now.getMonth() });
        }
      }
      return !prev;
    });
  };

  const handleStepMonth = (delta) => {
    setCalendarView((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const handleSelectDay = (day) => {
    onChange?.(formatDateDMY(calendarView.year, calendarView.month, day));
    setIsOpen(false);
  };

  const handlePickToday = () => {
    const now = new Date();
    onChange?.(formatDateDMY(now.getFullYear(), now.getMonth(), now.getDate()));
    setCalendarView({ year: now.getFullYear(), month: now.getMonth() });
    setIsOpen(false);
  };

  const defaultInputClass = compact
    ? 'w-36 pl-2.5 pr-9 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#a1a1aa]'
    : 'w-full px-3.5 py-2.5 pr-11 rounded-[8px] border border-[#d4d4d8] bg-[#e4e4e7]/60 enabled:bg-white text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#a1a1aa]';

  const popoverNode =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="group"
            aria-label={popoverAriaLabel}
            style={
              popoverStyle || {
                position: 'fixed',
                top: 0,
                left: 12,
                width: 276,
                zIndex: 60,
              }
            }
            className="bg-white border border-[#e4e4e7] rounded-[10px] shadow-lg p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                aria-label="Bulan sebelumnya"
                className="size-7 rounded-[6px] inline-flex items-center justify-center text-[#18181b] hover:bg-zinc-100 cursor-pointer"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="size-4"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12.5 15L7.5 10L12.5 5"
                  />
                </svg>
              </button>

              <div className="flex items-center gap-1">
                <select
                  aria-label="Pilih bulan"
                  value={calendarView.month}
                  onChange={(e) =>
                    setCalendarView((prev) => ({
                      ...prev,
                      month: Number(e.target.value),
                    }))
                  }
                  className="px-2 py-1 rounded-[6px] bg-[#f4f4f5] text-xs font-semibold text-[#09090b] cursor-pointer"
                >
                  {MONTH_NAMES_ID.map((monthLabel, idx) => (
                    <option key={monthLabel} value={idx}>
                      {monthLabel}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Pilih tahun"
                  value={calendarView.year}
                  onChange={(e) =>
                    setCalendarView((prev) => ({
                      ...prev,
                      year: Number(e.target.value),
                    }))
                  }
                  className="px-2 py-1 rounded-[6px] bg-[#f4f4f5] text-xs font-semibold text-[#09090b] cursor-pointer"
                >
                  {calendarYearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                aria-label="Bulan berikutnya"
                className="size-7 rounded-[6px] inline-flex items-center justify-center text-[#18181b] hover:bg-zinc-100 cursor-pointer"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="size-4"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M7.5 5L12.5 10L7.5 15"
                  />
                </svg>
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#71717b]">
              {WEEKDAY_NAMES_ID.map((dayName) => (
                <span key={dayName} className="py-1">
                  {dayName}
                </span>
              ))}
            </div>

            <div role="grid" className="grid grid-cols-7 gap-1">
              {calendarCells.map((day, idx) => {
                if (!day) {
                  return <span key={`empty-${idx}`} className="h-8" />;
                }
                const isToday =
                  Boolean(todayDate) &&
                  todayDate.year === calendarView.year &&
                  todayDate.month === calendarView.month &&
                  todayDate.day === day;
                const isSelected =
                  selectedDate &&
                  selectedDate.year === calendarView.year &&
                  selectedDate.month === calendarView.month &&
                  selectedDate.day === day;

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleSelectDay(day)}
                    aria-label={`Pilih tanggal ${day} ${MONTH_NAMES_ID[calendarView.month]} ${calendarView.year}`}
                    aria-pressed={Boolean(isSelected)}
                    className={`h-8 w-full rounded-[6px] text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#9810fa] text-white font-semibold'
                        : isToday
                        ? 'border border-[#9810fa] text-[#9810fa] font-semibold hover:bg-[#f3e8ff]'
                        : 'text-[#18181b] hover:bg-[#f3e8ff] hover:text-[#9810fa]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-[#f4f4f5] pt-2">
              <button
                type="button"
                onClick={handlePickToday}
                className="text-xs font-medium text-[#9810fa] hover:underline cursor-pointer"
              >
                Hari ini
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-xs font-medium text-[#52525c] hover:text-[#09090b] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className="relative">
      <input
        id={id}
        type="text"
        aria-label={ariaLabel}
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        onKeyDown={(e) => {
          if (isOpen && e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setIsOpen(false);
            return;
          }
          onKeyDown?.(e);
        }}
        className={inputClassName || defaultInputClass}
      />
      <button
        type="button"
        onClick={handleToggle}
        aria-label={buttonAriaLabel}
        aria-expanded={isOpen}
        aria-haspopup="grid"
        title={buttonAriaLabel}
        className={`absolute right-1 top-1/2 -translate-y-1/2 rounded-[6px] inline-flex items-center justify-center hover:bg-zinc-200/70 transition-colors cursor-pointer ${
          compact ? 'size-7' : 'size-8 right-1.5'
        }`}
      >
        <img
          src="/figma/4563a.svg"
          alt=""
          aria-hidden="true"
          className="size-4"
        />
      </button>
      {popoverNode}
    </div>
  );
}
