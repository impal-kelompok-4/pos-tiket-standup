/**
 * ============================================================================
 * MODUL          : Pemesanan Mandiri Daring - Langkah 3 Checkout (src/app/order/checkout/page.js)
 * REFERENSI      : Figma Web - Order/3 (246:2643) & SKPL KF-04, KF-11
 * DESKRIPSI      : Langkah 3 dari 4 alur pemesanan tiket mandiri daring:
 *                  Rincian pesanan, formulir identitas pemesan, validasi kode
 *                  promo, pilihan metode pembayaran QRIS / Virtual Account,
 *                  dan submit checkout ke POST /api/checkout.
 * ============================================================================
 */

'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { validateTicketLimits } from '@/lib/orderLimits';

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

const ADMIN_FEE = 2000;

function readInitialUserIdentity() {
  if (typeof window === 'undefined') {
    return { nama_pemesan: '', email_pemesan: '', autoFilled: false };
  }
  try {
    const saved = localStorage.getItem('tiket_user_session');
    if (!saved) return { nama_pemesan: '', email_pemesan: '', autoFilled: false };
    const parsed = JSON.parse(saved);
    const username = String(parsed?.username || '').trim();
    const rawName = String(parsed?.nama || parsed?.name || '').trim();
    const email = username.includes('@') ? username : '';
    const nama = rawName && !rawName.includes('@') ? rawName : '';
    return {
      nama_pemesan: nama,
      email_pemesan: email,
      autoFilled: Boolean(nama || email),
    };
  } catch {
    return { nama_pemesan: '', email_pemesan: '', autoFilled: false };
  }
}

export default function OrderCheckoutPage() {
  const router = useRouter();

  const [tickets, setTickets] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = sessionStorage.getItem('impal_order_tickets_data');
      return saved ? JSON.parse(saved) || [] : [];
    } catch {
      return [];
    }
  });

  const [addons, setAddons] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = sessionStorage.getItem('impal_order_addons_data');
      return saved ? JSON.parse(saved) || [] : [];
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

  const resolvedEventId =
    selectedEvent?.id || tickets[0]?.event_id || null;

  const [initialIdentity] = useState(() => readInitialUserIdentity());

  const [formData, setFormData] = useState(() => ({
    nama_pemesan: initialIdentity.nama_pemesan,
    email_pemesan: initialIdentity.email_pemesan,
    no_telp_pemesan: '',
  }));
  const [autoFilledFromAccount, setAutoFilledFromAccount] = useState(
    initialIdentity.autoFilled
  );
  const [formErrors, setFormErrors] = useState({});

  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [activePromo, setActivePromo] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);

  const [activePendingInvoice, setActivePendingInvoice] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      return sessionStorage.getItem('impal_active_pending_invoice') || '';
    } catch {
      return '';
    }
  });

  // Sinkronkan ulang keranjang dari sessionStorage setiap kali halaman menjadi aktif
  // (penting di Next.js 16 / React Activity saat user klik Prev -> ubah jumlah -> kembali ke Checkout)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedTickets = sessionStorage.getItem('impal_order_tickets_data');
      const parsedTickets = savedTickets ? JSON.parse(savedTickets) : [];
      setTickets(Array.isArray(parsedTickets) ? parsedTickets : []);

      const savedAddons = sessionStorage.getItem('impal_order_addons_data');
      const parsedAddons = savedAddons ? JSON.parse(savedAddons) : [];
      setAddons(Array.isArray(parsedAddons) ? parsedAddons : []);

      const savedEvent = sessionStorage.getItem('impal_order_event');
      setSelectedEvent(savedEvent ? JSON.parse(savedEvent) : null);

      setActivePendingInvoice(
        sessionStorage.getItem('impal_active_pending_invoice') || ''
      );
      setPromoError('');
    } catch {
      // Abaikan galat pembacaan sessionStorage
    }
  }, []);

  // Sinkronisasi nama & email akun login aktif dari server (/api/auth/me)
  useEffect(() => {
    let ignore = false;
    async function syncLoggedUser() {
      if (typeof fetch !== 'function') return;
      try {
        const res = await fetch('/api/auth/me');
        if (!res?.ok) return;
        const json = await res.json();
        if (ignore || !json?.authenticated || !json?.data) return;

        const username = String(json.data.username || '').trim();
        const serverNama = String(json.data.nama || '').trim();
        const email = username.includes('@') ? username : '';
        const nama = serverNama || (!username.includes('@') ? username : '');

        if (!nama && !email) return;
        setFormData((prev) => ({
          ...prev,
          nama_pemesan: prev.nama_pemesan.trim() ? prev.nama_pemesan : nama,
          email_pemesan: prev.email_pemesan.trim() ? prev.email_pemesan : email,
        }));
        setAutoFilledFromAccount(true);
      } catch {
        // Biarkan form tetap berfungsi bila /api/auth/me tidak tersedia
      }
    }
    syncLoggedUser();
    return () => {
      ignore = true;
    };
  }, []);

  const [paymentMethod, setPaymentMethod] = useState('QRIS'); // 'QRIS' | 'VA'
  const [vaBank, setVaBank] = useState('bca'); // 'bca' | 'bni' | 'bri'
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const subtotalTickets = useMemo(
    () => tickets.reduce((sum, t) => sum + Number(t.harga) * Number(t.qty), 0),
    [tickets]
  );

  const subtotalAddons = useMemo(
    () => addons.reduce((sum, a) => sum + Number(a.harga) * Number(a.qty), 0),
    [addons]
  );

  const rawSubtotal = subtotalTickets + subtotalAddons;

  const discountAmount = useMemo(() => {
    if (!activePromo) return 0;
    return Math.min(rawSubtotal, Number(activePromo.nominal_potongan) || 0);
  }, [rawSubtotal, activePromo]);

  const adminFee = rawSubtotal > 0 ? ADMIN_FEE : 0;
  const grandTotal = Math.max(0, rawSubtotal - discountAmount + adminFee);

  const handleChangeInput = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleValidatePromo = async () => {
    if (!promoCodeInput.trim()) {
      setPromoError('Masukkan kode promo terlebih dahulu.');
      return;
    }
    if (rawSubtotal <= 0) {
      setPromoError('Keranjang pesanan masih kosong.');
      return;
    }

    setValidatingPromo(true);
    setPromoError('');
    try {
      const res = await fetch('/api/promos/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kode: promoCodeInput.trim(),
          subtotal: rawSubtotal,
          ...(resolvedEventId ? { eventId: Number(resolvedEventId) } : {}),
        }),
      });
      const data = await res.json();
      if (data.valid && data.promo) {
        setActivePromo(data.promo);
        setPromoError('');
      } else {
        setActivePromo(null);
        setPromoError(data.message || 'Kode promo tidak valid atau kuota habis.');
      }
    } catch {
      setPromoError('Gagal memvalidasi kode promo.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.nama_pemesan.trim()) {
      errors.nama_pemesan = 'Nama lengkap wajib diisi.';
    }
    if (!formData.email_pemesan.trim()) {
      errors.email_pemesan = 'Email wajib diisi.';
    } else if (!formData.email_pemesan.includes('@')) {
      errors.email_pemesan = 'Format email tidak valid.';
    }
    if (tickets.length === 0 && addons.length === 0) {
      errors.cart = 'Belum ada tiket atau add-on yang dipilih.';
    }
    const limitCheck = validateTicketLimits(tickets);
    if (!limitCheck.valid) {
      errors.cart = limitCheck.message;
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmitCheckout = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    setSubmitError('');

    try {
      const payload = {
        customer: {
          nama_pemesan: formData.nama_pemesan.trim(),
          email_pemesan: formData.email_pemesan.trim(),
          no_telp_pemesan: formData.no_telp_pemesan.trim() || '080000000000',
          metode_pembayaran: paymentMethod,
          ...(paymentMethod === 'VA' ? { va_bank: vaBank } : {}),
        },
        tickets: tickets.map((t) => ({ id: t.id, qty: t.qty })),
        addons: addons.map((a) => ({ id: a.id, qty: a.qty })),
        kode_promo: activePromo ? activePromo.kode_promo : undefined,
        admin_fee: adminFee,
        ...(resolvedEventId ? { eventId: Number(resolvedEventId) } : {}),
      };

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        const noInvoice = json.data.noInvoice;
        const orderItemsSnapshot = [
          ...tickets.map((t) => ({
            type: 'ticket',
            id: t.id,
            name: `Tiket ${t.tier}`,
            tierName: t.tier,
            price: Number(t.harga) || 0,
            qty: Number(t.qty) || 1,
          })),
          ...addons.map((a) => ({
            type: 'addon',
            id: a.id,
            name: a.nama_item,
            price: Number(a.harga) || 0,
            qty: Number(a.qty) || 1,
          })),
        ];
        try {
          sessionStorage.setItem(
            `impal_checkout_${noInvoice}`,
            JSON.stringify({
              ...json.data,
              subtotal: json.data.subtotal ?? rawSubtotal,
              discount: json.data.discount ?? discountAmount,
              promoCode: activePromo ? activePromo.kode_promo : null,
              totalBayar: json.data.totalBayar ?? grandTotal,
              adminFee: json.data.adminFee ?? adminFee,
              items: orderItemsSnapshot,
              event: json.data.event || selectedEvent || null,
              customer: {
                nama_pemesan: formData.nama_pemesan.trim(),
                email_pemesan: formData.email_pemesan.trim(),
                no_telp_pemesan: formData.no_telp_pemesan.trim() || '-',
                metode_pembayaran: paymentMethod,
              },
            })
          );
          sessionStorage.setItem('impal_active_pending_invoice', noInvoice);
          sessionStorage.removeItem('impal_order_tickets');
          sessionStorage.removeItem('impal_order_tickets_data');
          sessionStorage.removeItem('impal_order_addons');
          sessionStorage.removeItem('impal_order_addons_data');
        } catch {
          // Ignore
        }
        router.replace(`/order/success/${noInvoice}`);
      } else {
        setSubmitError(json.message || 'Gagal memproses pesanan.');
      }
    } catch {
      setSubmitError('Terjadi kesalahan jaringan saat checkout.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f4f5] text-[#18181b] flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[378px] flex flex-col gap-4">
        {/* Top Row: < Back | Order */}
        <div className="flex items-center justify-between w-full">
          <Link
            href={
              resolvedEventId
                ? `/order/addons?eventId=${encodeURIComponent(resolvedEventId)}`
                : '/order/addons'
            }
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

        {/* Main Card (Figma 246:2652) */}
        <form
          onSubmit={handleSubmitCheckout}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.target?.tagName === 'INPUT') {
              e.preventDefault();
            }
          }}
          className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_1.5px_rgba(0,0,0,0.1)] flex flex-col gap-6"
        >
          {/* Progress Bar: Langkah 3 dari 5 */}
          <div className="flex flex-col gap-2 w-full">
            <span className="text-xs font-bold text-[#18181b]">Langkah 3 dari 5</span>
            <div className="w-full h-2 bg-[#e4e4e7] rounded-full overflow-hidden">
              <div className="h-full w-3/5 bg-[#ad46ff] rounded-full transition-all" />
            </div>
          </div>

          {activePendingInvoice && tickets.length === 0 && addons.length === 0 && (
            <div className="bg-[#fffbeb] border border-amber-200 rounded-[10px] p-3.5 space-y-2 text-xs text-[#92400e]">
              <p className="font-semibold">
                Anda masih memiliki tagihan aktif ({activePendingInvoice}).
              </p>
              <p>
                Lanjutkan pembayaran atau ubah metode bayar di halaman tagihan agar kuota tidak
                terpotong dua kali.
              </p>
              <Link
                href={`/order/success/${encodeURIComponent(activePendingInvoice)}`}
                className="inline-flex items-center justify-center w-full min-h-[40px] px-3 py-1.5 rounded-[6px] bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] font-semibold text-[#09090b]"
              >
                Lanjutkan Pembayaran
              </Link>
            </div>
          )}

          {/* Rincian Pesanan */}
          <section className="flex flex-col gap-2 w-full">
            <h2 className="text-base font-bold text-[#18181b]">Rincian Pesanan</h2>
            {selectedEvent?.namaAcara && (
              <div className="px-3 py-2 rounded-[8px] bg-[#f3e8ff] border border-[#d8b4fe] space-y-0.5">
                <p className="text-xs font-bold text-[#18181b]">{selectedEvent.namaAcara}</p>
                {(selectedEvent.tanggalAcara || selectedEvent.lokasi) && (
                  <p className="text-[11px] text-[#52525c]">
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
            )}
            {tickets.length === 0 && addons.length === 0 ? (
              <div className="p-3 rounded-[8px] bg-white border border-[#e4e4e7] text-xs text-[#52525c] text-center">
                Belum ada item dipilih.{' '}
                <Link href="/order" className="text-[#7f22fe] font-medium underline">
                  Pilih Tiket
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-1 items-end text-sm text-[#52525c]">
                {tickets.map((t) => (
                  <div key={`t-${t.id}`} className="flex items-center gap-1.5">
                    <span>{t.tier}</span>
                    <span className="font-semibold text-[#18181b]">{t.qty}</span>
                    <span>{formatAngka(t.harga)}</span>
                  </div>
                ))}
                {addons.map((a) => (
                  <div key={`a-${a.id}`} className="flex items-center gap-1.5">
                    <span className="truncate max-w-[180px]">{a.nama_item}</span>
                    <span className="font-semibold text-[#18181b]">{a.qty}</span>
                    <span>{formatAngka(a.harga)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Identitas Pemesan */}
          <section className="flex flex-col gap-3 w-full">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#18181b]">Identitas Pemesan</h2>
              {autoFilledFromAccount && (
                <span className="text-[11px] font-medium text-[#6b21a8] bg-[#f3e8ff] px-2 py-0.5 rounded-[4px]">
                  Dari akun Anda
                </span>
              )}
            </div>

            {/* Nama Lengkap */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="nama_pemesan" className="text-xs font-medium text-[#3f3f47]">
                Nama Lengkap (sesuai KTP) <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-2.5 bg-[#f4f4f5] border border-[#d4d4d8] focus-within:border-[#9810fa] focus-within:ring-1 focus-within:ring-[#9810fa] rounded-[8px] px-4 py-3">
                <img
                  src="/figma/7d102.svg"
                  alt=""
                  aria-hidden="true"
                  className="size-6 shrink-0"
                />
                <input
                  id="nama_pemesan"
                  name="nama_pemesan"
                  type="text"
                  value={formData.nama_pemesan}
                  onChange={handleChangeInput}
                  placeholder="Nama lengkap Anda"
                  className="w-full text-sm text-[#18181b] placeholder:text-[#71717b] bg-transparent focus:outline-none focus-visible:outline-none"
                />
              </div>
              {formErrors.nama_pemesan && (
                <p className="text-xs text-red-600">{formErrors.nama_pemesan}</p>
              )}
            </div>

            {/* Email */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email_pemesan" className="text-xs font-medium text-[#3f3f47]">
                Email (untuk pengiriman detail pesanan) <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-2.5 bg-[#f4f4f5] border border-[#d4d4d8] focus-within:border-[#9810fa] focus-within:ring-1 focus-within:ring-[#9810fa] rounded-[8px] px-4 py-3">
                <img
                  src="/figma/95a05.svg"
                  alt=""
                  aria-hidden="true"
                  className="size-6 shrink-0"
                />
                <input
                  id="email_pemesan"
                  name="email_pemesan"
                  type="email"
                  value={formData.email_pemesan}
                  onChange={handleChangeInput}
                  placeholder="Personal or work email"
                  className="w-full text-sm text-[#18181b] placeholder:text-[#71717b] bg-transparent focus:outline-none focus-visible:outline-none"
                />
              </div>
              {formErrors.email_pemesan && (
                <p className="text-xs text-red-600">{formErrors.email_pemesan}</p>
              )}
            </div>

            {/* No. Whatsapp (opsional) */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="no_telp_pemesan" className="text-xs font-medium text-[#3f3f47]">
                No. Whatsapp (opsional)
              </label>
              <div className="flex items-center gap-2.5 bg-[#f4f4f5] border border-[#d4d4d8] focus-within:border-[#9810fa] focus-within:ring-1 focus-within:ring-[#9810fa] rounded-[8px] px-4 py-3">
                <img
                  src="/figma/1b174.svg"
                  alt=""
                  aria-hidden="true"
                  className="size-6 shrink-0"
                />
                <input
                  id="no_telp_pemesan"
                  name="no_telp_pemesan"
                  type="tel"
                  value={formData.no_telp_pemesan}
                  onChange={handleChangeInput}
                  placeholder="08xx-xxxx-xxxx"
                  className="w-full text-sm text-[#18181b] placeholder:text-[#71717b] bg-transparent focus:outline-none focus-visible:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Kode Voucher/Promo */}
          <section className="flex flex-col gap-2 w-full">
            <h2 className="text-base font-bold text-[#18181b]">Kode Voucher/Promo</h2>
            <label htmlFor="promo_code" className="text-xs font-medium text-[#3f3f47]">
              Kode Voucher/Promo (jika ada)
            </label>
            <div className="flex items-center gap-2 bg-[#f4f4f5] border border-[#d4d4d8] focus-within:border-[#9810fa] focus-within:ring-1 focus-within:ring-[#9810fa] rounded-[8px] px-3 py-2">
              <img
                src="/figma/08b5e.svg"
                alt=""
                aria-hidden="true"
                className="size-6 shrink-0"
              />
              <input
                id="promo_code"
                type="text"
                value={promoCodeInput}
                onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                placeholder="KODE PROMO (Misal: KETAWA10)"
                className="w-full text-sm text-[#18181b] placeholder:text-[#71717b] bg-transparent uppercase focus:outline-none focus-visible:outline-none"
              />
              <button
                type="button"
                disabled={validatingPromo || !promoCodeInput.trim()}
                onClick={handleValidatePromo}
                className="px-2.5 py-1.5 rounded-[6px] bg-[#ffdf20] border border-[#fdc700] text-xs font-medium text-[#09090b] shrink-0 disabled:opacity-40 cursor-pointer"
              >
                {validatingPromo ? '...' : 'Cek'}
              </button>
            </div>
            {activePromo && (
              <div className="flex items-center justify-between px-3 py-2 rounded-[8px] bg-[#dcfce7] text-xs text-[#15803d]">
                <span>
                  Promo <strong>{activePromo.kode_promo}</strong> (-Rp{' '}
                  {formatAngka(discountAmount)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActivePromo(null);
                    setPromoCodeInput('');
                  }}
                  className="font-semibold underline cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            )}
            {promoError && <p className="text-xs text-red-600">{promoError}</p>}
          </section>

          {/* Metode Pembayaran (Figma 269:7343) */}
          <section className="flex flex-col gap-2 w-full">
            <h2 className="text-base font-bold text-[#18181b]">Metode Pembayaran</h2>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('QRIS')}
                className={`w-full rounded-[8px] px-4 py-3 bg-[#f4f4f5] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  paymentMethod === 'QRIS'
                    ? 'border-[1.5px] border-[#a855f7]'
                    : 'border border-[#d4d4d9]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/figma/90224.svg"
                    alt=""
                    aria-hidden="true"
                    className="size-6 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#3f3f47]">QRIS</p>
                    <p className="text-xs text-[#52525c]">
                      Scan E-Wallet, Mobile Banking, dll.
                    </p>
                  </div>
                </div>
                <img
                  src={paymentMethod === 'QRIS' ? '/figma/df9c4.svg' : '/figma/f25d8.svg'}
                  alt=""
                  aria-hidden="true"
                  className={paymentMethod === 'QRIS' ? 'size-3.5 shrink-0' : 'size-4 shrink-0'}
                />
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('VA')}
                className={`w-full rounded-[8px] px-4 py-3 bg-[#f4f4f5] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  paymentMethod === 'VA'
                    ? 'border-[1.5px] border-[#a855f7]'
                    : 'border border-[#d4d4d9]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/figma/8388b.svg"
                    alt=""
                    aria-hidden="true"
                    className="size-6 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#3f3f47]">
                      Virtual Account (VA Bank Transfer)
                    </p>
                    <p className="text-xs text-[#52525c]">
                      BCA, BNI, BRI Virtual Account
                    </p>
                  </div>
                </div>
                <img
                  src={paymentMethod === 'VA' ? '/figma/df9c4.svg' : '/figma/f25d8.svg'}
                  alt=""
                  aria-hidden="true"
                  className={paymentMethod === 'VA' ? 'size-3.5 shrink-0' : 'size-4 shrink-0'}
                />
              </button>

              {paymentMethod === 'VA' && (
                <div className="bg-white border border-[#e4e4e7] rounded-[8px] p-3 space-y-2">
                  <p className="text-xs font-medium text-[#3f3f47]">
                    Pilih Bank Virtual Account
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'bca', label: 'BCA' },
                      { id: 'bni', label: 'BNI' },
                      { id: 'bri', label: 'BRI' },
                    ].map((bank) => {
                      const active = vaBank === bank.id;
                      return (
                        <button
                          key={bank.id}
                          type="button"
                          onClick={() => setVaBank(bank.id)}
                          className={`min-h-[40px] rounded-[6px] text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#f3e8ff] border-[1.5px] border-[#a855f7] text-[#581c87]'
                              : 'bg-[#f4f4f5] border border-[#d4d4d8] text-[#3f3f47] hover:bg-[#e4e4e7]'
                          }`}
                        >
                          {bank.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Cost Breakdown */}
          <div className="flex flex-col gap-1.5 w-full text-sm text-[#52525c]">
            <div className="flex justify-end gap-2">
              <span>Pesanan</span>
              <span className="font-medium text-[#18181b]">{formatAngka(rawSubtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-end gap-2 text-[#15803d]">
                <span>Potongan Promo</span>
                <span className="font-medium">-Rp {formatAngka(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <span>Biaya aplikasi &amp; admin</span>
              <span className="font-medium text-[#18181b]">Rp {formatAngka(adminFee)}</span>
            </div>
            <div className="flex items-center justify-between text-base pt-1.5">
              <span>Subtotal:</span>
              <span className="font-medium text-[#18181b]">
                <span className="text-[#52525c] font-normal mr-1">Rp</span>
                {formatAngka(grandTotal)}
              </span>
            </div>
          </div>

          {(submitError || formErrors.cart) && (
            <div
              role="alert"
              className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-red-700 text-xs"
            >
              {submitError || formErrors.cart}
            </div>
          )}

          {/* Prev & Bayar Buttons */}
          <div className="flex items-center justify-between gap-3 w-full">
            <Link
              href="/order/addons"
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
              type="submit"
              disabled={submitting || (tickets.length === 0 && addons.length === 0)}
              className="min-w-[135px] min-h-[48px] px-6 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] transition-colors disabled:opacity-40 cursor-pointer"
            >
              {submitting ? 'Memproses...' : 'Bayar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
