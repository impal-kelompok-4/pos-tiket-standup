/**
 * ============================================================================
 * MODUL          : Pemesanan Mandiri Daring - Langkah 1 Pilih Tiket (src/app/order/page.js)
 * REFERENSI      : Figma Web - Order (207:1611) & SKPL KF-03, KF-04
 * DESKRIPSI      : Langkah 1 dari 4 alur pemesanan tiket mandiri daring:
 *                  Ringkasan & pemilih acara aktif, kartu kategori tiket per
 *                  acara dengan stepper kuantitas (maks. 4 tiket per transaksi lintas kategori),
 *                  ringkasan subtotal, dan navigasi ke langkah Add-on.
 * ============================================================================
 */

'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MAX_TICKETS_PER_TRANSACTION } from '@/lib/orderLimits';

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

function clearOrderCartStorage() {
  try {
    sessionStorage.removeItem('impal_order_tickets');
    sessionStorage.removeItem('impal_order_tickets_data');
    sessionStorage.removeItem('impal_order_addons');
    sessionStorage.removeItem('impal_order_addons_data');
  } catch {
    // Ignore storage error
  }
}

export default function OrderPage() {
  const router = useRouter();
  const [activeEvents, setActiveEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedTickets, setSelectedTickets] = useState(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = sessionStorage.getItem('impal_order_tickets');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed === 'object' && parsed !== null) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage error
    }
    return {};
  });

  useEffect(() => {
    let ignore = false;

    async function loadEventAndTickets() {
      setLoading(true);
      setError(null);
      try {
        let urlEventId = null;
        let storedEvent = null;
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const rawId = params.get('eventId') || params.get('event_id');
          if (rawId && !Number.isNaN(Number(rawId))) {
            urlEventId = Number(rawId);
          }
          try {
            const savedEv = sessionStorage.getItem('impal_order_event');
            if (savedEv) {
              storedEvent = JSON.parse(savedEv);
            }
          } catch {
            // Ignore storage error
          }
        }

        let resolvedEvents = [];
        let chosenEvent = null;

        try {
          const resEv = await fetch('/api/event?activeOnly=true');
          if (resEv?.ok) {
            const jsonEv = await resEv.json();
            if (jsonEv.success && Array.isArray(jsonEv.events)) {
              resolvedEvents = jsonEv.events;
            }
          }
        } catch {
          // Lanjutkan pemuatan tiket meski endpoint event gagal/tidak di-mock
        }

        if (resolvedEvents.length > 0) {
          chosenEvent =
            (urlEventId
              ? resolvedEvents.find((ev) => Number(ev.id) === urlEventId)
              : null) ||
            (storedEvent?.id
              ? resolvedEvents.find((ev) => Number(ev.id) === Number(storedEvent.id))
              : null) ||
            resolvedEvents[0];
        } else if (urlEventId) {
          chosenEvent =
            storedEvent && Number(storedEvent.id) === urlEventId
              ? storedEvent
              : { id: urlEventId, namaAcara: '' };
        } else if (storedEvent?.id) {
          chosenEvent = storedEvent;
        }

        // Reset keranjang lama bila pembeli berpindah ke acara lain
        if (
          chosenEvent?.id &&
          storedEvent?.id &&
          Number(storedEvent.id) !== Number(chosenEvent.id)
        ) {
          clearOrderCartStorage();
          if (!ignore) {
            setSelectedTickets({});
          }
        }

        if (chosenEvent?.id && typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('impal_order_event', JSON.stringify(chosenEvent));
          } catch {
            // Ignore storage error
          }
        }

        if (!ignore) {
          setActiveEvents(resolvedEvents);
          setSelectedEvent(chosenEvent);
        }

        const ticketsUrl = chosenEvent?.id
          ? `/api/tickets?eventId=${encodeURIComponent(chosenEvent.id)}`
          : '/api/tickets?activeEvent=true';
        const res = await fetch(ticketsUrl);
        const json = await res.json();

        if (!ignore) {
          if (json.success && Array.isArray(json.data)) {
            setTickets(json.data);
          } else {
            setError(json.message || 'Gagal memuat daftar tiket.');
          }
          setLoading(false);
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message || 'Gagal terhubung ke server tiket.');
          setLoading(false);
        }
      }
    }

    loadEventAndTickets();
    return () => {
      ignore = true;
    };
  }, []);

  const handleSwitchEvent = async (nextEventIdValue) => {
    const nextId = Number(nextEventIdValue);
    if (!nextId || Number(selectedEvent?.id) === nextId) return;

    const nextEvent = activeEvents.find((ev) => Number(ev.id) === nextId);
    if (!nextEvent) return;

    clearOrderCartStorage();
    setSelectedTickets({});
    setSelectedEvent(nextEvent);
    setLoading(true);
    setError(null);

    try {
      sessionStorage.setItem('impal_order_event', JSON.stringify(nextEvent));
    } catch {
      // Ignore storage error
    }

    router.replace(`/order?eventId=${nextId}`);

    try {
      const res = await fetch(`/api/tickets?eventId=${encodeURIComponent(nextId)}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setTickets(json.data);
      } else {
        setError(json.message || 'Gagal memuat daftar tiket.');
      }
    } catch (err) {
      setError(err.message || 'Gagal terhubung ke server tiket.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateQty = (ticketId, delta, maxAvailable) => {
    setSelectedTickets((prev) => {
      const current = prev[ticketId] || 0;
      const next = current + delta;

      if (next <= 0) {
        const copy = { ...prev };
        delete copy[ticketId];
        return copy;
      }

      const limit = Math.min(MAX_TICKETS_PER_TRANSACTION, Number(maxAvailable) || 0);
      if (next > limit) return prev;

      // Batas total lintas kategori dalam satu transaksi
      const totalOthers = Object.entries(prev).reduce(
        (sum, [id, q]) => (String(id) === String(ticketId) ? sum : sum + (Number(q) || 0)),
        0
      );
      if (totalOthers + next > MAX_TICKETS_PER_TRANSACTION) return prev;

      return {
        ...prev,
        [ticketId]: next,
      };
    });
  };

  const { totalQty, subtotal, selectedList } = useMemo(() => {
    let qty = 0;
    let sum = 0;
    const list = [];

    tickets.forEach((t) => {
      const count = selectedTickets[t.id] || 0;
      if (count > 0) {
        qty += count;
        sum += Number(t.harga) * count;
        list.push({
          id: t.id,
          event_id: t.event_id ?? selectedEvent?.id ?? 1,
          tier: t.tier,
          harga: Number(t.harga),
          qty: count,
        });
      }
    });

    return { totalQty: qty, subtotal: sum, selectedList: list };
  }, [tickets, selectedTickets, selectedEvent?.id]);

  const limitReached = totalQty >= MAX_TICKETS_PER_TRANSACTION;

  const handleContinue = () => {
    if (totalQty === 0) return;
    try {
      if (selectedEvent) {
        sessionStorage.setItem('impal_order_event', JSON.stringify(selectedEvent));
      }
      sessionStorage.setItem('impal_order_tickets', JSON.stringify(selectedTickets));
      sessionStorage.setItem('impal_order_tickets_data', JSON.stringify(selectedList));
    } catch {
      // Ignore
    }
    const targetUrl = selectedEvent?.id
      ? `/order/addons?eventId=${encodeURIComponent(selectedEvent.id)}`
      : '/order/addons';
    router.push(targetUrl);
  };

  return (
    <div className="min-h-screen bg-[#f4f4f5] text-[#18181b] flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[378px] flex flex-col gap-4">
        {/* Top Row: < Back | Order */}
        <div className="flex items-center justify-between w-full">
          <Link
            href="/"
            className="inline-flex items-center gap-1 min-h-[44px] pr-2 text-base font-medium text-[#52525c] hover:text-[#18181b] transition-colors"
          >
            <img
              src="/figma/d9294.svg"
              alt=""
              aria-hidden="true"
              className="size-6 shrink-0"
            />
            <span>Back</span>
          </Link>
          <h1 className="text-[20px] font-bold text-[#18181b]">Order</h1>
        </div>

        {/* Main Order Card (Figma 238:2017) */}
        <main className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_1.5px_rgba(0,0,0,0.1)] flex flex-col gap-6">
          {/* Progress Bar: Langkah 1 dari 5 */}
          <div className="flex flex-col gap-2 w-full">
            <span className="text-xs font-bold text-[#18181b]">Langkah 1 dari 5</span>
            <div className="w-full h-2 bg-[#e4e4e7] rounded-full overflow-hidden">
              <div className="h-full w-1/5 bg-[#ad46ff] rounded-full transition-all" />
            </div>
          </div>

          {/* Info Acara Terpilih & Switcher Ringkas */}
          {selectedEvent?.namaAcara && (
            <div className="bg-[#f3e8ff] border border-[#d8b4fe] rounded-[10px] p-3.5 space-y-2">
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[#6b21a8]">Acara Terpilih</p>
                <p className="text-sm font-bold text-[#18181b] leading-snug">
                  {selectedEvent.namaAcara}
                </p>
                {(selectedEvent.tanggalAcara || selectedEvent.lokasi) && (
                  <p className="text-xs text-[#52525c]">
                    {[
                      selectedEvent.tanggalAcara,
                      selectedEvent.jamMulai ? `${selectedEvent.jamMulai} WIB` : null,
                      selectedEvent.lokasi,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>

              {activeEvents.length > 1 && (
                <div className="pt-1.5 border-t border-[#d8b4fe]/70">
                  <label
                    htmlFor="order-event-switcher"
                    className="block text-[11px] font-medium text-[#52525c] mb-1"
                  >
                    Ganti Acara
                  </label>
                  <select
                    id="order-event-switcher"
                    aria-label="Ganti acara"
                    value={String(selectedEvent.id)}
                    onChange={(e) => handleSwitchEvent(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-[6px] bg-white border border-[#d4d4d8] text-xs font-medium text-[#18181b] cursor-pointer"
                  >
                    {activeEvents.map((ev) => (
                      <option key={ev.id} value={String(ev.id)}>
                        {ev.namaAcara}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Pilih Tiket Section */}
          <section className="flex flex-col gap-3 w-full">
            <h2 className="text-base font-bold text-[#18181b]">Pilih Tiket</h2>
            <p
              role="status"
              className={`text-xs ${limitReached ? 'text-[#92400e] font-medium' : 'text-[#52525c]'}`}
            >
              {limitReached
                ? `Batas ${MAX_TICKETS_PER_TRANSACTION} tiket per transaksi tercapai (${totalQty}/${MAX_TICKETS_PER_TRANSACTION}).`
                : `Maksimal ${MAX_TICKETS_PER_TRANSACTION} tiket per transaksi, semua kategori digabung (${totalQty}/${MAX_TICKETS_PER_TRANSACTION}).`}
            </p>

            {/* Ticket Cards */}
            {loading ? (
              <div className="py-10 text-center text-sm text-[#52525c]">
                <div className="inline-block size-5 border-2 border-[#ad46ff] border-t-transparent rounded-full animate-spin mb-2" />
                <p>Memuat kategori tiket...</p>
              </div>
            ) : error ? (
              <div
                role="alert"
                className="p-4 rounded-[12px] bg-red-50 border border-red-200 text-red-700 text-xs space-y-1"
              >
                <p className="font-semibold">Gagal memuat tiket</p>
                <p>{error}</p>
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-6 text-center rounded-[12px] bg-white border border-[#e4e4e7] text-sm text-[#52525c]">
                Belum ada kategori tiket yang tersedia untuk acara ini.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {tickets.map((t) => {
                  const totalKuota =
                    t.total_kuota !== undefined && t.total_kuota !== null
                      ? Number(t.total_kuota)
                      : Number(t.sisa_kuota);
                  const sisaKuota = Number(t.sisa_kuota) || 0;
                  const harga = Number(t.harga) || 0;
                  const isUnconfigured = harga <= 0 && totalKuota <= 0 && sisaKuota <= 0;
                  const isSoldOut = !isUnconfigured && sisaKuota <= 0;
                  const isUnavailable = isUnconfigured || isSoldOut;

                  const qty = selectedTickets[t.id] || 0;
                  const isSelected = qty > 0;
                  const isMax =
                    qty >= sisaKuota || totalQty >= MAX_TICKETS_PER_TRANSACTION;

                  const statusLabel = isUnconfigured
                    ? 'Belum Tersedia'
                    : isSoldOut
                    ? 'Sold Out'
                    : 'Available';
                  const statusBadgeClass = isUnconfigured
                    ? 'bg-[#f4f4f5] text-[#52525c]'
                    : isSoldOut
                    ? 'bg-[#e4e4e7] text-[#3f3f47]'
                    : 'bg-[#dcfce7] text-[#15803d]';

                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        if (!isUnavailable && qty === 0 && !limitReached) {
                          handleUpdateQty(t.id, 1, sisaKuota);
                        }
                      }}
                      className={`rounded-[12px] px-[18px] py-4 border transition-all ${
                        isUnavailable
                          ? 'bg-[#fafafa] border-[#e4e4e7]'
                          : isSelected
                          ? 'bg-white border-[#c27aff] shadow-[0_4px_4px_rgba(130,0,219,0.1)]'
                          : 'bg-white border-[#e4e4e7] shadow-[0_1px_3px_rgba(0,0,0,0.1)] hover:border-[#c27aff] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex flex-col gap-2 min-w-0">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span
                              className={`text-sm font-semibold ${
                                isUnavailable ? 'text-[#71717b]' : 'text-[#9810fa]'
                              }`}
                            >
                              {t.tier}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-[4px] text-xs font-medium ${statusBadgeClass}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <p
                            className={`text-[20px] font-bold leading-tight ${
                              isUnavailable ? 'text-[#71717b]' : 'text-[#3f3f47]'
                            }`}
                          >
                            Rp {formatAngka(harga)}
                          </p>
                        </div>

                        {!isUnavailable && (
                          <span className="text-xs text-[#52525c] shrink-0">
                            Sisa {sisaKuota}
                          </span>
                        )}
                      </div>

                      {/* Expanded Quantity Stepper Row when available */}
                      {!isUnavailable && (
                        <div
                          className="mt-3 pt-2.5 border-t border-[#f4f4f5] flex items-center justify-between"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="text-sm font-medium text-[#52525c]">
                            Jumlah
                          </span>
                          {isSelected ? (
                            <div className="inline-flex items-center">
                              <button
                                type="button"
                                onClick={() => handleUpdateQty(t.id, -1, sisaKuota)}
                                aria-label={`Kurangi 1 ${t.tier}`}
                                className="size-8 bg-[#f4f4f5] hover:bg-[#e4e4e7] border border-[#e4e4e7] rounded-l-[4px] flex items-center justify-center cursor-pointer"
                              >
                                <img
                                  src="/figma/d6192.svg"
                                  alt=""
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </button>
                              <span className="h-8 min-w-[32px] px-2 bg-[#e4e4e7] border-y border-[#e4e4e7] flex items-center justify-center text-sm font-medium text-[#3f3f47]">
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={isMax}
                                onClick={() => handleUpdateQty(t.id, 1, sisaKuota)}
                                aria-label={`Tambah 1 ${t.tier}`}
                                className="size-8 bg-[#f4f4f5] hover:bg-[#e4e4e7] border border-[#e4e4e7] rounded-r-[4px] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <img
                                  src="/figma/cdc39.svg"
                                  alt=""
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={limitReached}
                              onClick={() => handleUpdateQty(t.id, 1, sisaKuota)}
                              className="px-3 py-1 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[6px] text-xs font-medium text-[#09090b] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              + Pilih
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Summary & Subtotal (Figma 246:2621) */}
          <div className="flex flex-col gap-2 w-full pt-1">
            {selectedList.length > 0 && (
              <div className="flex flex-col gap-1 items-end text-sm text-[#52525c]">
                {selectedList.map((item) => (
                  <div key={item.id} className="flex items-center gap-1.5">
                    <span>{item.tier}</span>
                    <span className="font-semibold text-[#18181b]">{item.qty}</span>
                    <span>{formatAngka(item.harga)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between text-base">
              <span className="text-[#52525c]">Subtotal:</span>
              <span className="font-medium text-[#18181b]">
                <span className="text-[#52525c] font-normal mr-1">Rp</span>
                {formatAngka(subtotal)}
              </span>
            </div>
          </div>

          {/* Next Button (Figma 238:2031) */}
          <div className="flex justify-end w-full">
            <button
              type="button"
              disabled={totalQty === 0}
              onClick={handleContinue}
              className="min-w-[135px] min-h-[48px] px-6 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Next
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
