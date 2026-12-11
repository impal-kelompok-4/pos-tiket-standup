/**
 * ============================================================================
 * MODUL          : Pemesanan Mandiri Daring - Langkah 2 Add-on (src/app/order/addons/page.js)
 * REFERENSI      : Figma Web - Order/2 (238:2066) & SKPL KF-03, KF-04
 * DESKRIPSI      : Langkah 2 dari 4 alur pemesanan tiket mandiri daring:
 *                  Katalog produk Add-on dengan tombol + Add dan stepper,
 *                  ringkasan tiket terpilih, subtotal, serta navigasi Prev/Next.
 * ============================================================================
 */

'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

export default function OrderAddonsPage() {
  const router = useRouter();
  const [addons, setAddons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedAddons, setSelectedAddons] = useState(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = sessionStorage.getItem('impal_order_addons');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed === 'object' && parsed !== null) return parsed;
      }
    } catch {
      // Ignore
    }
    return {};
  });

  const [selectedTicketList, setSelectedTicketList] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = sessionStorage.getItem('impal_order_tickets_data');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [selectedEvent, setSelectedEvent] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      const saved = sessionStorage.getItem('impal_order_event');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Sinkronkan ulang tiket & add-on terpilih dari sessionStorage saat user kembali dari Langkah 1 atau 3
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedTickets = sessionStorage.getItem('impal_order_tickets_data');
      const parsedTickets = savedTickets ? JSON.parse(savedTickets) : [];
      setSelectedTicketList(Array.isArray(parsedTickets) ? parsedTickets : []);

      const savedEvent = sessionStorage.getItem('impal_order_event');
      setSelectedEvent(savedEvent ? JSON.parse(savedEvent) : null);

      const savedAddons = sessionStorage.getItem('impal_order_addons');
      if (savedAddons) {
        const parsedAddons = JSON.parse(savedAddons);
        if (typeof parsedAddons === 'object' && parsedAddons !== null) {
          setSelectedAddons(parsedAddons);
        }
      } else {
        setSelectedAddons({});
      }
    } catch {
      // Abaikan galat pembacaan sessionStorage
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function loadAddons() {
      try {
        let targetEventId =
          selectedEvent?.id || selectedTicketList[0]?.event_id || null;
        if (!targetEventId && typeof window !== 'undefined') {
          const rawId = new URLSearchParams(window.location.search).get('eventId');
          if (rawId && !Number.isNaN(Number(rawId))) {
            targetEventId = Number(rawId);
          }
        }
        const addonsUrl = targetEventId
          ? `/api/addons?eventId=${encodeURIComponent(targetEventId)}`
          : '/api/addons?activeEvent=true';
        const res = await fetch(addonsUrl);
        const json = await res.json();
        if (!ignore) {
          if (json.success && Array.isArray(json.data)) {
            // Sembunyikan add-on template default yang belum diatur Admin (harga 0 & stok 0)
            const visibleAddons = json.data.filter(
              (item) => !(Number(item.harga) <= 0 && Number(item.stok) <= 0)
            );
            setAddons(visibleAddons);
          } else {
            setError(json.message || 'Gagal memuat katalog add-on.');
          }
          setLoading(false);
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message || 'Gagal terhubung ke server add-on.');
          setLoading(false);
        }
      }
    }
    loadAddons();
    return () => {
      ignore = true;
    };
  }, [selectedEvent?.id, selectedTicketList]);

  const handleUpdateQty = (addonId, delta, maxStock) => {
    setSelectedAddons((prev) => {
      const current = prev[addonId] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[addonId];
        return copy;
      }
      if (next > Number(maxStock)) return prev;
      return { ...prev, [addonId]: next };
    });
  };

  const ticketSubtotal = useMemo(
    () =>
      selectedTicketList.reduce(
        (sum, t) => sum + Number(t.harga) * Number(t.qty),
        0
      ),
    [selectedTicketList]
  );

  const { addonSubtotal, selectedAddonList } = useMemo(() => {
    let sum = 0;
    const list = [];
    addons.forEach((a) => {
      const count = selectedAddons[a.id] || 0;
      if (count > 0) {
        sum += Number(a.harga) * count;
        list.push({
          id: a.id,
          nama_item: a.nama_item,
          harga: Number(a.harga),
          qty: count,
        });
      }
    });
    return { addonSubtotal: sum, selectedAddonList: list };
  }, [addons, selectedAddons]);

  const grandSubtotal = ticketSubtotal + addonSubtotal;

  const backToOrderHref = selectedEvent?.id
    ? `/order?eventId=${encodeURIComponent(selectedEvent.id)}`
    : '/order';

  const handleProceedToCheckout = () => {
    try {
      sessionStorage.setItem('impal_order_addons', JSON.stringify(selectedAddons));
      sessionStorage.setItem(
        'impal_order_addons_data',
        JSON.stringify(selectedAddonList)
      );
    } catch {
      // Ignore
    }
    const checkoutUrl = selectedEvent?.id
      ? `/order/checkout?eventId=${encodeURIComponent(selectedEvent.id)}`
      : '/order/checkout';
    router.push(checkoutUrl);
  };

  return (
    <div className="min-h-screen bg-[#f4f4f5] text-[#18181b] flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[378px] flex flex-col gap-4">
        {/* Top Row: < Back | Order */}
        <div className="flex items-center justify-between w-full">
          <Link
            href={backToOrderHref}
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

        {/* Main Card (Figma 238:2075) */}
        <main className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_1.5px_rgba(0,0,0,0.1)] flex flex-col gap-6">
          {/* Progress Bar: Langkah 2 dari 5 */}
          <div className="flex flex-col gap-2 w-full">
            <span className="text-xs font-bold text-[#18181b]">Langkah 2 dari 5</span>
            <div className="w-full h-2 bg-[#e4e4e7] rounded-full overflow-hidden">
              <div className="h-full w-2/5 bg-[#ad46ff] rounded-full transition-all" />
            </div>
          </div>

          {/* Add-on Section */}
          <section className="flex flex-col gap-3 w-full">
            <h2 className="text-base font-bold text-[#18181b]">Add-on</h2>

            {loading ? (
              <div className="py-10 text-center text-sm text-[#52525c]">
                <div className="inline-block size-5 border-2 border-[#ad46ff] border-t-transparent rounded-full animate-spin mb-2" />
                <p>Memuat katalog add-on...</p>
              </div>
            ) : error ? (
              <div
                role="alert"
                className="p-4 rounded-[12px] bg-red-50 border border-red-200 text-red-700 text-xs"
              >
                {error}
              </div>
            ) : addons.length === 0 ? (
              <div className="p-6 text-center rounded-[12px] bg-white border border-[#e4e4e7] text-sm text-[#52525c]">
                Katalog add-on sedang kosong. Anda dapat langsung melanjutkan ke checkout.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {addons.map((a) => {
                  const isSoldOut = Number(a.stok) <= 0;
                  const qty = selectedAddons[a.id] || 0;
                  const isSelected = qty > 0;
                  const isMax = qty >= Number(a.stok);

                  return (
                    <div
                      key={a.id}
                      className={`rounded-[12px] px-[18px] py-4 border flex items-center justify-between gap-3 transition-all ${
                        isSoldOut
                          ? 'bg-[#fafafa] border-[#e4e4e7] opacity-60'
                          : isSelected
                          ? 'bg-white border-[#c27aff] shadow-[0_4px_4px_rgba(130,0,219,0.1)]'
                          : 'bg-white border-[#e4e4e7] shadow-[0_1px_3px_rgba(0,0,0,0.1)]'
                      }`}
                    >
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <p className="text-base font-medium text-[#9810fa] truncate">
                          {a.nama_item}
                        </p>
                        <p className="text-base font-bold text-[#3f3f47]">
                          Rp {formatAngka(a.harga)}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {isSoldOut ? (
                          <span className="px-2.5 py-1 rounded-[4px] bg-[#e4e4e7] text-xs font-medium text-[#52525c]">
                            Habis
                          </span>
                        ) : isSelected ? (
                          <div className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(a.id, -1, a.stok)}
                              aria-label={`Kurangi 1 ${a.nama_item}`}
                              className="size-8 bg-[#f4f4f5] hover:bg-[#e4e4e7] border border-[#e4e4e7] rounded-l-[4px] flex items-center justify-center cursor-pointer"
                            >
                              <img
                                src="/figma/d6192.svg"
                                alt=""
                                aria-hidden="true"
                                className="size-4"
                              />
                            </button>
                            <span className="h-8 min-w-[30px] px-2 bg-[#e4e4e7] border-y border-[#e4e4e7] flex items-center justify-center text-sm font-medium text-[#3f3f47]">
                              {qty}
                            </span>
                            <button
                              type="button"
                              disabled={isMax}
                              onClick={() => handleUpdateQty(a.id, 1, a.stok)}
                              aria-label={`Tambah 1 ${a.nama_item}`}
                              className="size-8 bg-[#f4f4f5] hover:bg-[#e4e4e7] border border-[#e4e4e7] rounded-r-[4px] flex items-center justify-center disabled:opacity-40 cursor-pointer"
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
                            onClick={() => handleUpdateQty(a.id, 1, a.stok)}
                            className="min-h-[36px] px-3 py-1.5 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] inline-flex items-center gap-1 text-sm font-medium text-[#3f3f47] cursor-pointer"
                          >
                            <img
                              src="/figma/cdc39.svg"
                              alt=""
                              aria-hidden="true"
                              className="size-4"
                            />
                            <span>Add</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Tiket Terpilih Box (Figma 238:2082) */}
          <div className="bg-[#f3e8ff] border border-dashed border-[#d8b4fe] rounded-[8px] px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              {selectedEvent?.namaAcara && (
                <p className="text-[11px] font-semibold text-[#6b21a8] truncate">
                  {selectedEvent.namaAcara}
                </p>
              )}
              <p className="text-xs text-[#52525c]">Tiket terpilih:</p>
              <p className="text-xs font-bold text-[#18181b]">
                {selectedTicketList.length > 0
                  ? selectedTicketList.map((t) => `${t.tier} (${t.qty})`).join(', ')
                  : 'Belum ada tiket terpilih'}
              </p>
            </div>
            <Link
              href={backToOrderHref}
              className="text-xs font-medium text-[#7f22fe] hover:underline shrink-0"
            >
              Ubah
            </Link>
          </div>

          {/* Line Items & Subtotal */}
          <div className="flex flex-col gap-2 w-full">
            <div className="flex flex-col gap-1 items-end text-sm text-[#52525c]">
              {selectedTicketList.map((t) => (
                <div key={`t-${t.id}`} className="flex items-center gap-1.5">
                  <span>{t.tier}</span>
                  <span className="font-semibold text-[#18181b]">{t.qty}</span>
                  <span>{formatAngka(t.harga)}</span>
                </div>
              ))}
              {selectedAddonList.map((a) => (
                <div key={`a-${a.id}`} className="flex items-center gap-1.5">
                  <span className="truncate max-w-[180px]">{a.nama_item}</span>
                  <span className="font-semibold text-[#18181b]">{a.qty}</span>
                  <span>{formatAngka(a.harga)}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-base pt-1">
              <span className="text-[#52525c]">Subtotal:</span>
              <span className="font-medium text-[#18181b]">
                <span className="text-[#52525c] font-normal mr-1">Rp</span>
                {formatAngka(grandSubtotal)}
              </span>
            </div>
          </div>

          {/* Prev & Next Buttons (Figma 238:2179) */}
          <div className="flex items-center justify-between gap-3 w-full">
            <Link
              href={backToOrderHref}
              className="min-w-[125px] min-h-[48px] px-4 py-3 bg-white hover:bg-zinc-50 border border-[#e4e4e7] rounded-[8px] inline-flex items-center justify-center gap-2 text-base font-medium text-[#18181b] transition-colors"
            >
              <img
                src="/figma/52db2.svg"
                alt=""
                aria-hidden="true"
                className="size-4 rotate-180"
              />
              <span>Prev</span>
            </Link>
            <button
              type="button"
              onClick={handleProceedToCheckout}
              className="min-w-[135px] min-h-[48px] px-5 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] inline-flex items-center justify-center gap-2 text-base font-medium text-[#09090b] transition-colors cursor-pointer"
            >
              <span>Next</span>
              <img
                src="/figma/e96bb.svg"
                alt=""
                aria-hidden="true"
                className="size-4"
              />
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
