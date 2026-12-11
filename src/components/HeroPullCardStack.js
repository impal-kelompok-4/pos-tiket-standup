/**
 * ============================================================================
 * MODUL          : Kartu Banner Tumpuk Tarik ke Bawah (HeroPullCardStack.js)
 * DESKRIPSI      : Menampilkan banner seluruh acara aktif di samping Hero
 *                  "Nge-Stand Up Yuk" dengan animasi menyelipkan kartu ke
 *                  belakang barisan:
 *                  1) Saat ditarik ke bawah, kartu depan bergerak turun dan
 *                     kartu belakang bergerak naik bersamaan hingga batas
 *                     bawah kartu belakang melewati batas atas kartu depan.
 *                  2) Z-index bertukar: kartu belakang meluncur maju ke depan
 *                     dan kartu depan meluncur naik menyelip ke paling belakang.
 * ============================================================================
 */

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveBannerUrl } from '@/lib/banner';

const PULL_THRESHOLD_PX = 45;
const MAX_PULL_PX = 110;
const SPLIT_DURATION_MS = 210;
const TUCK_DURATION_MS = 360;
const EASE_SPLIT = 'cubic-bezier(0.32, 0.72, 0, 1)';
const EASE_TUCK = 'cubic-bezier(0.22, 1, 0.36, 1)';

export default function HeroPullCardStack({ events = [] }) {
  // Urutkan acara terbaru (id terbesar) di paling depan tumpukan
  const orderedEvents = useMemo(() => {
    const valid = (Array.isArray(events) ? events : []).filter(Boolean);
    return [...valid].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  }, [events]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  // null | { fromIdx: number, toIdx: number, phase: 'split' | 'tuck' }
  const [shuffle, setShuffle] = useState(null);

  const startYRef = useRef(null);
  const pointerIdRef = useRef(null);
  const splitTimerRef = useRef(null);
  const doneTimerRef = useRef(null);

  const count = orderedEvents.length;

  useEffect(() => {
    return () => {
      if (splitTimerRef.current) clearTimeout(splitTimerRef.current);
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  if (count === 0) return null;

  const safeIndex = activeIndex % count;
  const logicalFrontIndex = shuffle ? shuffle.toIdx : safeIndex;
  const frontEvent = orderedEvents[logicalFrontIndex];
  const pullProgress = Math.min(1, Math.max(0, dragY / PULL_THRESHOLD_PX));

  const startShuffleTo = (targetIdx) => {
    if (count <= 1 || shuffle || targetIdx === safeIndex) return;
    if (splitTimerRef.current) clearTimeout(splitTimerRef.current);
    if (doneTimerRef.current) clearTimeout(doneTimerRef.current);

    setDragY(0);
    setShuffle({ fromIdx: safeIndex, toIdx: targetIdx, phase: 'split' });

    // Setelah batas bawah kartu belakang melewati batas atas kartu depan,
    // tukar z-index dan selipkan kartu depan ke paling belakang barisan
    splitTimerRef.current = setTimeout(() => {
      setShuffle((curr) => (curr ? { ...curr, phase: 'tuck' } : null));
    }, SPLIT_DURATION_MS);

    doneTimerRef.current = setTimeout(() => {
      setActiveIndex(targetIdx);
      setShuffle(null);
    }, SPLIT_DURATION_MS + TUCK_DURATION_MS + 15);
  };

  const rotateNext = () => {
    startShuffleTo((safeIndex + 1) % count);
  };

  const rotatePrev = () => {
    startShuffleTo((safeIndex - 1 + count) % count);
  };

  const handlePointerDown = (e) => {
    if (count <= 1 || shuffle) return;
    if (e.target.closest('button, a')) return;
    startYRef.current = e.clientY;
    pointerIdRef.current = e.pointerId;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Abaikan bila pointer capture tidak didukung
    }
  };

  const handlePointerMove = (e) => {
    if (!isDragging || startYRef.current === null) return;
    const delta = e.clientY - startYRef.current;
    const clamped =
      delta > 0 ? Math.min(MAX_PULL_PX, delta) : Math.max(-18, delta * 0.2);
    setDragY(clamped);
  };

  const handlePointerEnd = (e) => {
    if (!isDragging) return;
    const pulled = dragY;
    setIsDragging(false);
    startYRef.current = null;
    if (pointerIdRef.current !== null) {
      try {
        e.currentTarget.releasePointerCapture(pointerIdRef.current);
      } catch {
        // Abaikan
      }
      pointerIdRef.current = null;
    }

    if (pulled >= PULL_THRESHOLD_PX) {
      rotateNext();
    } else {
      setDragY(0);
    }
  };

  const handleKeyDown = (e) => {
    if (count <= 1 || shuffle) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      rotateNext();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      rotatePrev();
    }
  };

  const visibleLayers = Math.min(count, 3);
  const backRestY = count >= 3 ? -32 : -18;
  const backRestScale = count >= 3 ? 0.88 : 0.94;
  const backRestBrightness = count >= 3 ? 0.72 : 0.84;

  return (
    <div
      data-testid="hero-card-stack"
      aria-roledescription="carousel"
      aria-label="Tumpukan banner acara unggulan"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`relative w-full max-w-[640px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9810fa] rounded-[20px] ${
        count > 2 ? 'pt-9 pb-2' : count > 1 ? 'pt-5 pb-2' : 'py-1'
      }`}
    >
      {/* Container Dek 16:9 */}
      <div className="relative w-full aspect-[16/9]">
        {orderedEvents.map((ev, idx) => {
          const offset = (idx - safeIndex + count) % count;
          const isShuffleFrom = shuffle && idx === shuffle.fromIdx;
          const isShuffleTo = shuffle && idx === shuffle.toIdx;

          if (!isShuffleFrom && !isShuffleTo && offset >= visibleLayers) {
            return null;
          }

          const isLogicalFront = idx === logicalFrontIndex;
          const isRestingFront = !shuffle && offset === 0;
          const isRestingSecond = !shuffle && offset === 1;
          const imgUrl = resolveBannerUrl(ev.bannerUrl || ev.bannerName);

          let transformValue = 'translate3d(0, 0px, 0) scale(1)';
          let brightness = 1;
          let zIndex = 30;
          let transitionValue = isDragging
            ? 'none'
            : `transform 360ms ${EASE_TUCK}, filter 360ms ${EASE_TUCK}`;

          if (shuffle) {
            if (isShuffleFrom) {
              if (shuffle.phase === 'split') {
                // Fase 1: kartu depan meluncur turun rapat tepat melewati garis batas
                transformValue = 'translate3d(0, 49.5%, 0) scale(0.98)';
                brightness = 1;
                zIndex = 35;
                transitionValue = `transform ${SPLIT_DURATION_MS}ms ${EASE_SPLIT}, filter ${SPLIT_DURATION_MS}ms ease`;
              } else {
                // Fase 2: z-index turun ke belakang, kartu depan menyelip naik ke belakang barisan
                transformValue = `translate3d(0, ${backRestY}px, 0) scale(${backRestScale})`;
                brightness = backRestBrightness;
                zIndex = 12;
                transitionValue = `transform ${TUCK_DURATION_MS}ms ${EASE_TUCK}, filter ${TUCK_DURATION_MS}ms ease`;
              }
            } else if (isShuffleTo) {
              if (shuffle.phase === 'split') {
                // Fase 1: kartu belakang naik rapat tepat hingga batas bawahnya di garis atas kartu depan
                transformValue = 'translate3d(0, -49.5%, 0) scale(0.98)';
                brightness = 0.96;
                zIndex = 25;
                transitionValue = `transform ${SPLIT_DURATION_MS}ms ${EASE_SPLIT}, filter ${SPLIT_DURATION_MS}ms ease`;
              } else {
                // Fase 2: z-index naik ke paling depan, kartu belakang meluncur maju ke posisi depan
                transformValue = 'translate3d(0, 0%, 0) scale(1)';
                brightness = 1;
                zIndex = 35;
                transitionValue = `transform ${TUCK_DURATION_MS}ms ${EASE_TUCK}, filter ${TUCK_DURATION_MS}ms ease`;
              }
            } else {
              // Kartu lain (mis. urutan ke-3) bergerak naik 1 tingkat dengan tenang
              const nextOffset = (idx - shuffle.toIdx + count) % count;
              const ty = nextOffset === 1 ? -18 : -32;
              const sc = nextOffset === 1 ? 0.94 : 0.88;
              transformValue = `translate3d(0, ${ty}px, 0) scale(${sc})`;
              brightness = nextOffset === 1 ? 0.84 : 0.72;
              zIndex = nextOffset === 1 ? 20 : 10;
              transitionValue = `transform ${TUCK_DURATION_MS}ms ${EASE_TUCK}, filter ${TUCK_DURATION_MS}ms ease`;
            }
          } else if (isRestingFront) {
            // Saat user menarik ke bawah: kartu depan turun mengikuti tarikan
            const frontScale = 1 - pullProgress * 0.025;
            transformValue = `translate3d(0, ${dragY}px, 0) scale(${frontScale})`;
            brightness = 1;
            zIndex = 30;
          } else if (isRestingSecond) {
            // Saat user menarik kartu depan ke bawah: kartu belakang ikut naik rapat
            const secondY = -18 - dragY * 0.55;
            const secondScale = 0.94 + pullProgress * 0.03;
            transformValue = `translate3d(0, ${secondY}px, 0) scale(${secondScale})`;
            brightness = 0.84 + pullProgress * 0.12;
            zIndex = 20;
          } else {
            // Kartu lapisan ke-3
            const thirdY = -32 - dragY * 0.25;
            transformValue = `translate3d(0, ${thirdY}px, 0) scale(0.88)`;
            brightness = 0.72;
            zIndex = 10;
          }

          return (
            <div
              key={ev.id}
              data-testid={
                isLogicalFront
                  ? 'hero-front-card'
                  : isRestingSecond
                  ? 'hero-back-card'
                  : undefined
              }
              aria-hidden={!isLogicalFront || undefined}
              onPointerDown={isRestingFront ? handlePointerDown : undefined}
              onPointerMove={isRestingFront ? handlePointerMove : undefined}
              onPointerUp={isRestingFront ? handlePointerEnd : undefined}
              onPointerCancel={isRestingFront ? handlePointerEnd : undefined}
              style={{
                zIndex,
                transform: transformValue,
                filter: brightness < 1 ? `brightness(${brightness})` : 'none',
                transition: transitionValue,
                touchAction: isRestingFront && count > 1 ? 'none' : 'auto',
              }}
              className={`absolute inset-0 bg-[#18181b] rounded-[16px] overflow-hidden select-none will-change-transform ${
                isLogicalFront
                  ? `shadow-[0_14px_30px_rgba(9,9,11,0.18)] ${
                      count > 1 && !shuffle
                        ? isDragging
                          ? 'cursor-grabbing'
                          : 'cursor-grab'
                        : ''
                    }`
                  : 'shadow-[0_8px_18px_rgba(9,9,11,0.12)] pointer-events-none'
              }`}
            >
              <img
                src={imgUrl}
                alt={isLogicalFront ? `Banner acara ${ev.namaAcara}` : ''}
                draggable={false}
                className="w-full h-full object-cover pointer-events-none"
              />

              {/* Bar Info Bawah & Kontrol (tampil pada kartu aktif) */}
              {(isLogicalFront || isShuffleFrom) && (
                <>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 sm:px-5 pt-8 pb-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-bold text-white truncate">
                        {ev.namaAcara}
                      </p>
                      {(ev.tanggalAcara || ev.lokasi) && (
                        <p className="text-xs text-zinc-200 truncate">
                          {[ev.tanggalAcara, ev.lokasi].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>

                    {isLogicalFront && count > 1 && (
                      <button
                        type="button"
                        onClick={rotateNext}
                        aria-label="Tarik ke bawah untuk melihat banner berikutnya"
                        className="shrink-0 min-h-[36px] px-3 py-1.5 rounded-full bg-black/75 hover:bg-black text-white border border-white/25 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>Tarik ke bawah</span>
                        <span aria-hidden="true">↓</span>
                      </button>
                    )}
                  </div>

                  {isLogicalFront && count > 1 && (
                    <div
                      role="tablist"
                      aria-label="Pilih kartu banner acara"
                      className="absolute right-3.5 sm:right-5 top-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5 bg-black/35 px-1.5 py-2 rounded-full"
                    >
                      {orderedEvents.map((item, tabIdx) => {
                        const isActive = tabIdx === logicalFrontIndex;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-label={`Tampilkan banner ${item.namaAcara}`}
                            onClick={() => startShuffleTo(tabIdx)}
                            className={`w-1.5 rounded-full bg-white transition-all duration-300 cursor-pointer ${
                              isActive ? 'h-9 opacity-100' : 'h-2 opacity-70 hover:opacity-100'
                            }`}
                          />
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      <span className="sr-only" aria-live="polite">
        Menampilkan banner {frontEvent.namaAcara}
      </span>
    </div>
  );
}
