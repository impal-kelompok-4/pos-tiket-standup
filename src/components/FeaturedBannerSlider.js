/**
 * ============================================================================
 * MODUL          : Slider Banner Horizontal Featured (FeaturedBannerSlider.js)
 * DESKRIPSI      : Menampilkan seluruh banner acara aktif pada section Featured
 *                  dengan infinite loop mulus ke arah kiri (otomatis tiap 5
 *                  detik dan pause saat hover/fokus), dukungan live drag saat
 *                  swipe horizontal, tombol panah, dan indikator titik.
 * ============================================================================
 */

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { resolveBannerUrl } from '@/lib/banner';

const AUTO_SLIDE_MS = 5000;
const TRANSITION_MS = 650;
const SWIPE_THRESHOLD_PX = 45;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

export default function FeaturedBannerSlider({ events = [], formatTanggal }) {
  const slides = useMemo(
    () => (Array.isArray(events) && events.length > 0 ? events : []),
    [events]
  );
  const count = slides.length;
  const isLooping = count > 1;

  // Slide kloning di kedua ujung [lastClone, ...slides, firstClone] agar loop
  // dari banner terakhir tetap bergerak mulus dari kanan ke kiri ke banner awal
  const extendedSlides = useMemo(() => {
    if (!isLooping) return slides;
    return [slides[count - 1], ...slides, slides[0]];
  }, [slides, count, isLooping]);

  const [trackIndex, setTrackIndex] = useState(1);
  const [transitionEnabled, setTransitionEnabled] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startXRef = useRef(null);
  const pointerIdRef = useRef(null);
  const snapTimeoutRef = useRef(null);

  const displayIndex = isLooping
    ? Math.max(0, Math.min(trackIndex, count + 1))
    : 0;
  const realIndex = isLooping
    ? (((displayIndex - 1) % count) + count) % count
    : 0;
  const currentEvent = slides[realIndex] || null;

  const clearSnapTimer = useCallback(() => {
    if (snapTimeoutRef.current) {
      clearTimeout(snapTimeoutRef.current);
      snapTimeoutRef.current = null;
    }
  }, []);

  const snapIfOnClone = useCallback(
    (idx) => {
      if (!isLooping) return;
      if (idx >= count + 1) {
        clearSnapTimer();
        setTransitionEnabled(false);
        setTrackIndex(1);
      } else if (idx <= 0) {
        clearSnapTimer();
        setTransitionEnabled(false);
        setTrackIndex(count);
      }
    },
    [isLooping, count, clearSnapTimer]
  );

  const scheduleSnapCheck = useCallback(
    (targetIdx) => {
      clearSnapTimer();
      if (!isLooping) return;
      if (targetIdx >= count + 1 || targetIdx <= 0) {
        snapTimeoutRef.current = setTimeout(() => {
          snapIfOnClone(targetIdx);
        }, TRANSITION_MS + 50);
      }
    },
    [isLooping, count, clearSnapTimer, snapIfOnClone]
  );

  const goNext = useCallback(() => {
    if (!isLooping) return;
    setTransitionEnabled(true);
    setTrackIndex((prev) => {
      const normalized = prev >= count + 1 ? 1 : prev <= 0 ? count : prev;
      const next = normalized + 1;
      scheduleSnapCheck(next);
      return next;
    });
  }, [isLooping, count, scheduleSnapCheck]);

  const goPrev = useCallback(() => {
    if (!isLooping) return;
    setTransitionEnabled(true);
    setTrackIndex((prev) => {
      const normalized = prev <= 0 ? count : prev >= count + 1 ? 1 : prev;
      const next = normalized - 1;
      scheduleSnapCheck(next);
      return next;
    });
  }, [isLooping, count, scheduleSnapCheck]);

  const goToRealIndex = (idx) => {
    if (!isLooping) return;
    clearSnapTimer();
    setTransitionEnabled(true);
    setTrackIndex(idx + 1);
  };

  // Auto-slide terus-menerus ke arah kiri (infinite loop)
  useEffect(() => {
    if (!isLooping || isPaused || isDragging) return undefined;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const timer = setInterval(() => {
      goNext();
    }, AUTO_SLIDE_MS);

    return () => clearInterval(timer);
  }, [isLooping, isPaused, isDragging, goNext]);

  useEffect(() => clearSnapTimer, [clearSnapTimer]);

  if (!currentEvent) return null;

  const handlePointerDown = (e) => {
    if (!isLooping) return;
    if (e.target.closest('button, a')) return;
    clearSnapTimer();
    startXRef.current = e.clientX;
    pointerIdRef.current = e.pointerId;
    setIsDragging(true);
    setTransitionEnabled(false);
    setDragX(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Abaikan bila pointer capture tidak tersedia
    }
  };

  const handlePointerMove = (e) => {
    if (!isDragging || startXRef.current === null) return;
    const deltaX = e.clientX - startXRef.current;
    setDragX(Math.max(-280, Math.min(280, deltaX)));
  };

  const handlePointerEnd = (e) => {
    if (!isDragging) return;
    const deltaX = dragX;
    setIsDragging(false);
    setDragX(0);
    startXRef.current = null;
    if (pointerIdRef.current !== null) {
      try {
        e.currentTarget.releasePointerCapture(pointerIdRef.current);
      } catch {
        // Abaikan
      }
      pointerIdRef.current = null;
    }

    if (deltaX <= -SWIPE_THRESHOLD_PX) {
      goNext();
    } else if (deltaX >= SWIPE_THRESHOLD_PX) {
      goPrev();
    } else {
      setTransitionEnabled(true);
    }
  };

  const trackTransform =
    isDragging && dragX !== 0
      ? `translateX(calc(-${displayIndex * 100}% + ${dragX}px))`
      : `translateX(-${displayIndex * 100}%)`;

  return (
    <div
      data-testid="featured-banner-slider"
      aria-roledescription="carousel"
      aria-label="Slider banner acara Featured"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className="space-y-5"
    >
      {/* Track Slider Horizontal (infinite loop halus dari kanan ke kiri) */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={`relative w-full rounded-[16px] overflow-hidden bg-[#18181b] border border-[#e4e4e7] shadow-sm select-none ${
          isLooping ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <div
          data-testid="featured-slider-track"
          onTransitionEnd={() => snapIfOnClone(displayIndex)}
          className="flex will-change-transform"
          style={{
            transform: trackTransform,
            transition:
              transitionEnabled && !isDragging
                ? `transform ${TRANSITION_MS}ms ${SLIDE_EASING}`
                : 'none',
          }}
        >
          {extendedSlides.map((ev, idx) => {
            const imgSrc = resolveBannerUrl(ev.bannerUrl || ev.bannerName);
            const isClone = isLooping && (idx === 0 || idx === extendedSlides.length - 1);
            const isActiveSlide = idx === displayIndex;
            return (
              <div
                key={`${ev.id}-${idx}`}
                aria-hidden={isClone || undefined}
                className="w-full shrink-0 relative aspect-[16/9] sm:aspect-[21/9] lg:aspect-[1376/458] overflow-hidden"
              >
                <img
                  src={imgSrc}
                  alt={isClone ? '' : `Banner Featured ${ev.namaAcara}`}
                  draggable={false}
                  style={{
                    transform: isActiveSlide ? 'scale(1)' : 'scale(1.03)',
                    transition: `transform 750ms ${SLIDE_EASING}`,
                  }}
                  className="w-full h-full object-cover pointer-events-none"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-5 sm:px-8 pt-10 pb-4 flex flex-wrap items-end justify-between gap-2">
                  <div
                    style={{
                      opacity: isActiveSlide ? 1 : 0.7,
                      transform: isActiveSlide ? 'translateY(0)' : 'translateY(6px)',
                      transition: `opacity 500ms ease, transform 500ms ${SLIDE_EASING}`,
                    }}
                    className="min-w-0"
                  >
                    <p className="text-base sm:text-xl font-bold text-white truncate">
                      {ev.namaAcara}
                    </p>
                    <p className="text-xs sm:text-sm text-zinc-200">
                      {[
                        formatTanggal ? formatTanggal(ev.tanggalAcara) : ev.tanggalAcara,
                        ev.jamMulai ? `${ev.jamMulai} WIB` : null,
                        ev.lokasi,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tombol Slide Manual Kiri & Kanan */}
        {isLooping && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Banner sebelumnya"
              className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 size-11 rounded-full bg-white/90 hover:bg-white border border-[#e4e4e7] text-[#09090b] shadow-sm flex items-center justify-center text-lg font-bold transition-all duration-200 hover:scale-105 cursor-pointer"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Banner berikutnya"
              className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 size-11 rounded-full bg-white/90 hover:bg-white border border-[#e4e4e7] text-[#09090b] shadow-sm flex items-center justify-center text-lg font-bold transition-all duration-200 hover:scale-105 cursor-pointer"
            >
              ›
            </button>
          </>
        )}
      </div>

      {/* Indikator Slide Manual */}
      {isLooping && (
        <div
          role="tablist"
          aria-label="Pilih slide banner Featured"
          className="flex items-center justify-center gap-2"
        >
          {slides.map((ev, idx) => {
            const isActive = idx === realIndex;
            return (
              <button
                key={ev.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Slide ${idx + 1}: ${ev.namaAcara}`}
                onClick={() => goToRealIndex(idx)}
                className={`h-2.5 rounded-full transition-all duration-300 cursor-pointer ${
                  isActive
                    ? 'w-8 bg-[#9810fa]'
                    : 'w-2.5 bg-[#d4d4d8] hover:bg-[#a1a1aa]'
                }`}
              />
            );
          })}
        </div>
      )}

      {/* Primary Pesan Tiket CTA mengikuti slide aktif */}
      <div className="flex justify-center pt-1">
        <Link
          href={`/order?eventId=${currentEvent.id}`}
          className="min-w-[151px] min-h-[48px] px-6 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-bold text-black inline-flex items-center justify-center transition-colors"
        >
          Pesan Tiket
        </Link>
      </div>
    </div>
  );
}
