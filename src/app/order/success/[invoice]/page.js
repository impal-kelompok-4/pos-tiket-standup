/**
 * ============================================================================
 * MODUL          : Pemesanan Mandiri Daring - Langkah 4 Pembayaran
 *                  (src/app/order/success/[invoice]/page.js)
 * REFERENSI      : Figma Web - Order/4 (250:3215) & SKPL KF-04, KF-05
 * DESKRIPSI      : Langkah 4 dari 5 alur pemesanan tiket mandiri daring:
 *                  Fokus pada penyelesaian pembayaran (QRIS dinamis atau
 *                  Virtual Account) beserta hitung mundur 30 menit dan polling
 *                  otomatis. Saat status menjadi PAID, langsung otomatis
 *                  berpindah ke Langkah 5 (/order/receipt/[invoice]) sehingga
 *                  QR pembayaran tidak lagi tampil.
 * ============================================================================
 */

'use client';

import { useState, useEffect, useRef, use, Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QrCodeSvg from '@/components/QrCodeSvg';

const MIDTRANS_QRIS_SIMULATOR_URL =
  'https://simulator.sandbox.midtrans.com/qris/index';
const DEFAULT_ORDER_TIMEOUT_SECONDS = 15 * 60;

function getMidtransVaSimulatorUrl(bank) {
  const clean = ['bca', 'bni', 'bri'].includes(String(bank || '').toLowerCase())
    ? String(bank).toLowerCase()
    : 'bca';
  return `https://simulator.sandbox.midtrans.com/${clean}/va/index`;
}

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

function computeRemainingSeconds(expiryIso, fallbackSeconds) {
  if (!expiryIso) return fallbackSeconds;
  const targetMs = new Date(expiryIso).getTime();
  if (Number.isNaN(targetMs)) return fallbackSeconds;
  return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
}

function OrderPaymentContent({ params }) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  const resolvedParams = use(params);
  const invoice = resolvedParams?.invoice
    ? decodeURIComponent(resolvedParams.invoice)
    : '';

  const [transaction, setTransaction] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(DEFAULT_ORDER_TIMEOUT_SECONDS);
  const [copiedVa, setCopiedVa] = useState(false);
  const [copiedSandboxUrl, setCopiedSandboxUrl] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState('');
  const [showChangeMethod, setShowChangeMethod] = useState(false);
  const [nextMethod, setNextMethod] = useState('QRIS');
  const [nextVaBank, setNextVaBank] = useState('bca');
  const [changingMethod, setChangingMethod] = useState(false);
  const [changeMethodError, setChangeMethodError] = useState('');

  const [checkoutData] = useState(() => {
    if (typeof window === 'undefined' || !invoice) return null;
    try {
      const cached = sessionStorage.getItem(`impal_checkout_${invoice}`);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });

  const paymentStatus = String(
    transaction?.status_transaksi || checkoutData?.status || 'PENDING'
  ).toUpperCase();
  const isPaid = paymentStatus === 'PAID';
  const isExpired = paymentStatus === 'EXPIRED';

  const paymentMethod = String(
    transaction?.metode_pembayaran ||
      checkoutData?.customer?.metode_pembayaran ||
      checkoutData?.payment?.method ||
      'QRIS'
  ).toUpperCase();

  const qrString =
    transaction?.payment_qr_string ||
    checkoutData?.payment?.qrString ||
    `QRIS-${invoice}-${transaction?.total_bayar ?? checkoutData?.totalBayar ?? 0}`;
  const qrImageUrl =
    transaction?.payment_qr_url || checkoutData?.payment?.qrImageUrl || null;
  const gatewayMode =
    transaction?.gateway_mode || checkoutData?.payment?.gatewayMode || 'simulation';
  const vaNumber =
    transaction?.payment_va_number || checkoutData?.payment?.vaNumber || '';
  const vaBank = String(
    transaction?.payment_va_bank || checkoutData?.payment?.vaBank || 'bca'
  ).toLowerCase();

  useEffect(() => {
    if (!invoice) return undefined;
    let ignore = false;
    let pollTimer = null;

    async function fetchTransaction() {
      try {
        const res = await fetch(
          `/api/transactions?invoice=${encodeURIComponent(
            invoice
          )}&include_tickets=true&include_event=true&include_tier=true&include_details=true&sync_gateway=true`
        );
        const json = await res.json();
        if (!ignore && json.success && json.data) {
          setTransaction(json.data);
          const expiryIso =
            json.data.payment_expires_at_iso ||
            checkoutData?.payment?.expiryTimeIso ||
            null;
          if (expiryIso) {
            setRemainingSeconds(
              computeRemainingSeconds(expiryIso, DEFAULT_ORDER_TIMEOUT_SECONDS)
            );
          }
          const nextStatus = String(json.data.status_transaksi || '').toUpperCase();
          if (nextStatus === 'PAID') {
            if (pollTimer) {
              clearInterval(pollTimer);
              pollTimer = null;
            }
            try {
              sessionStorage.removeItem('impal_active_pending_invoice');
            } catch {
              // Ignore
            }
            routerRef.current.replace(`/order/receipt/${encodeURIComponent(invoice)}`);
          } else if (nextStatus === 'EXPIRED' && pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
            try {
              sessionStorage.removeItem('impal_active_pending_invoice');
            } catch {
              // Ignore
            }
          }
        }
      } catch {
        // Fallback ke checkoutData tersimpan
      }
    }

    fetchTransaction();
    pollTimer = setInterval(fetchTransaction, 4000);

    return () => {
      ignore = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [invoice, checkoutData]);

  useEffect(() => {
    if (isPaid || isExpired) return undefined;
    const interval = setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [isPaid, isExpired]);

  const handleCopyVa = async () => {
    if (!vaNumber) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(vaNumber);
      }
      setCopiedVa(true);
      setTimeout(() => setCopiedVa(false), 2000);
    } catch {
      setCopiedVa(false);
    }
  };

  const handleCopySandboxUrl = async () => {
    if (!qrImageUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(qrImageUrl);
      }
      setCopiedSandboxUrl(true);
      setTimeout(() => setCopiedSandboxUrl(false), 2000);
    } catch {
      setCopiedSandboxUrl(false);
    }
  };

  const handleCheckStatusNow = async () => {
    if (!invoice || checkingStatus) return;
    setCheckingStatus(true);
    setStatusFeedback('');
    try {
      const res = await fetch(
        `/api/transactions?invoice=${encodeURIComponent(
          invoice
        )}&include_tickets=true&include_event=true&include_tier=true&include_details=true&sync_gateway=true`
      );
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setTransaction(json.data);
        const nextStatus = String(json.data.status_transaksi || '').toUpperCase();
        if (nextStatus === 'PAID') {
          routerRef.current.replace(`/order/receipt/${encodeURIComponent(invoice)}`);
        } else if (nextStatus === 'EXPIRED') {
          setStatusFeedback('Tagihan kedaluwarsa. Kuota tiket telah dikembalikan.');
        } else {
          setStatusFeedback(
            'Pembayaran belum terdeteksi. Silakan selesaikan pembayaran lalu coba lagi.'
          );
        }
      } else {
        setStatusFeedback(json.message || 'Gagal memeriksa status pembayaran.');
      }
    } catch {
      setStatusFeedback('Gagal menghubungi server pembayaran. Coba lagi.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleOpenChangeMethod = () => {
    setNextMethod(paymentMethod === 'VA' ? 'QRIS' : 'VA');
    setNextVaBank(vaBank || 'bca');
    setChangeMethodError('');
    setShowChangeMethod((prev) => !prev);
  };

  const handleSubmitChangeMethod = async () => {
    if (!invoice || changingMethod) return;
    setChangingMethod(true);
    setChangeMethodError('');
    setStatusFeedback('');
    try {
      const res = await fetch('/api/payments/change-method', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          no_invoice: invoice,
          metode_pembayaran: nextMethod,
          va_bank: nextMethod === 'VA' ? nextVaBank : undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data?.payment) {
        const p = json.data.payment;
        setTransaction((prev) => ({
          ...(prev || {}),
          no_invoice: invoice,
          metode_pembayaran: nextMethod,
          status_transaksi: 'PENDING',
          gateway_mode: p.gatewayMode || prev?.gateway_mode || gatewayMode,
          payment_qr_string: nextMethod === 'QRIS' ? p.qrString || null : null,
          payment_qr_url: nextMethod === 'QRIS' ? p.qrImageUrl || null : null,
          payment_va_number: nextMethod === 'VA' ? p.vaNumber || null : null,
          payment_va_bank: nextMethod === 'VA' ? p.vaBank || nextVaBank : null,
          payment_expires_at_iso: p.expiryTimeIso || null,
        }));
        setRemainingSeconds(
          computeRemainingSeconds(p.expiryTimeIso, DEFAULT_ORDER_TIMEOUT_SECONDS)
        );
        try {
          const cachedRaw = sessionStorage.getItem(`impal_checkout_${invoice}`);
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw);
            sessionStorage.setItem(
              `impal_checkout_${invoice}`,
              JSON.stringify({
                ...parsed,
                payment: p,
                customer: {
                  ...(parsed.customer || {}),
                  metode_pembayaran: nextMethod,
                },
              })
            );
          }
        } catch {
          // Ignore storage error
        }
        setShowChangeMethod(false);
        setStatusFeedback(
          json.message || 'Metode pembayaran berhasil diubah tanpa mengurangi kuota lagi.'
        );
      } else if (json?.data?.alreadyPaid) {
        routerRef.current.replace(`/order/receipt/${encodeURIComponent(invoice)}`);
      } else {
        setChangeMethodError(json.message || 'Gagal mengubah metode pembayaran.');
      }
    } catch {
      setChangeMethodError('Gagal menghubungi server untuk mengubah metode pembayaran.');
    } finally {
      setChangingMethod(false);
    }
  };

  const hours = String(Math.floor(remainingSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((remainingSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(remainingSeconds % 60).padStart(2, '0');

  const customerName =
    transaction?.nama_pemesan ||
    checkoutData?.customer?.nama_pemesan ||
    'Penonton Stand-Up';
  const customerEmail =
    transaction?.email_pemesan ||
    checkoutData?.customer?.email_pemesan ||
    '-';
  const customerPhone =
    transaction?.no_telp_pemesan ||
    checkoutData?.customer?.no_telp_pemesan ||
    '-';
  const totalBayar =
    transaction?.total_bayar ?? checkoutData?.totalBayar ?? 0;
  const eventInfo = transaction?.event || checkoutData?.event || null;

  return (
    <div className="min-h-screen bg-[#f4f4f5] text-[#18181b] flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[378px] flex flex-col gap-4">
        {/* Top Row: < Beranda | Order */}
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
            <span>Beranda</span>
          </Link>
          <h1 className="text-[20px] font-bold text-[#18181b]">Order</h1>
        </div>

        {/* Main Card: Langkah 4 dari 5 */}
        <main className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_1.5px_rgba(0,0,0,0.1)] flex flex-col gap-6">
          {/* Progress Bar: Langkah 4 dari 5 */}
          <div className="flex flex-col gap-2 w-full">
            <span className="text-xs font-bold text-[#18181b]">Langkah 4 dari 5</span>
            <div className="w-full h-2 bg-[#e4e4e7] rounded-full overflow-hidden">
              <div className="h-full w-4/5 bg-[#ad46ff] rounded-full transition-all" />
            </div>
          </div>

          {/* Status Pembayaran + Countdown + QR Pembayaran / Virtual Account */}
          <section className="flex flex-col items-center gap-4 w-full">
            <div className="w-full flex items-center justify-between gap-2 text-left">
              <h2 className="text-base font-bold text-[#18181b]">
                {isPaid
                  ? 'Pembayaran Berhasil'
                  : isExpired
                  ? 'Pembayaran Kedaluwarsa'
                  : 'Menunggu Pembayaran'}
              </h2>
              {isPaid && (
                <span className="px-2 py-0.5 rounded-[6px] bg-[#dcfce7] text-[#15803d] text-xs font-medium">
                  PAID
                </span>
              )}
              {isExpired && (
                <span className="px-2 py-0.5 rounded-[6px] bg-[#fee2e2] text-[#b91c1c] text-xs font-medium">
                  EXPIRED
                </span>
              )}
            </div>

            {isPaid ? (
              <div className="w-full py-4 flex flex-col items-center gap-3 text-center">
                <p className="text-sm text-[#52525c]">
                  Pembayaran diterima. Mengarahkan Anda ke halaman Struk &amp; E-Tiket...
                </p>
                <Link
                  href={`/order/receipt/${encodeURIComponent(invoice)}`}
                  className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-[8px] bg-[#ffdf20] border border-[#fdc700] text-sm font-medium text-[#09090b]"
                >
                  Lihat Struk &amp; E-Tiket
                </Link>
              </div>
            ) : isExpired ? (
              <p className="text-sm text-[#52525c] text-center">
                Batas waktu pembayaran berakhir. Kuota tiket telah dikembalikan.
              </p>
            ) : (
              <>
                <div className="flex flex-col items-center gap-2 text-[#52525c]">
                  <p className="text-sm">Selesaikan pembayaran dalam:</p>
                  <div
                    aria-live="polite"
                    className="flex items-center gap-2 text-[20px] font-medium tabular-nums text-[#52525c]"
                  >
                    <span>{hours}</span>
                    <span className="font-normal">:</span>
                    <span>{minutes}</span>
                    <span className="font-normal">:</span>
                    <span>{seconds}</span>
                  </div>
                </div>

                {paymentMethod === 'VA' && vaNumber ? (
                  <div className="w-full flex flex-col items-center gap-3">
                    <div className="w-full bg-white border border-[#e4e4e7] rounded-[10px] p-4 flex flex-col items-center gap-2 text-center">
                      <span className="px-2.5 py-0.5 rounded-[4px] bg-[#f3e8ff] text-[#581c87] text-xs font-semibold uppercase">
                        Virtual Account {vaBank}
                      </span>
                      <span className="text-xs text-[#52525c]">Nomor Virtual Account</span>
                      <p className="text-lg font-mono font-bold tracking-wider text-[#18181b] break-all">
                        {vaNumber}
                      </p>
                      <button
                        type="button"
                        onClick={handleCopyVa}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-[6px] bg-[#f4f4f5] hover:bg-[#e4e4e7] border border-[#d4d4d8] text-xs font-medium text-[#18181b] cursor-pointer"
                      >
                        {copiedVa ? 'Tersalin' : 'Salin Nomor VA'}
                      </button>
                      {invoice && (
                        <p className="text-xs font-mono text-[#52525c] pt-1">{invoice}</p>
                      )}
                    </div>

                    <p className="text-xs text-[#52525c] text-center">
                      Transfer sesuai nominal ke nomor Virtual Account di atas. Status diperiksa
                      otomatis setiap 4 detik.
                    </p>

                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={handleCheckStatusNow}
                      className="w-full min-h-[44px] px-4 py-2 rounded-[8px] bg-white hover:bg-[#f4f4f5] border border-[#d4d4d8] text-sm font-medium text-[#18181b] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {checkingStatus ? 'Memeriksa Status...' : 'Cek Status Pembayaran'}
                    </button>

                    {statusFeedback && (
                      <p
                        role="status"
                        className="w-full p-2.5 rounded-[8px] bg-[#fffbeb] border border-amber-200 text-[#92400e] text-xs text-center"
                      >
                        {statusFeedback}
                      </p>
                    )}

                    {gatewayMode === 'sandbox' && (
                      <div className="w-full bg-[#f3e8ff] border border-[#d8b4fe] rounded-[10px] p-3 space-y-2 text-xs text-left">
                        <p className="font-semibold text-[#581c87]">Mode Sandbox Midtrans</p>
                        <p className="text-[#52525c]">
                          Salin nomor VA di atas lalu tempel di Midtrans VA Simulator ({vaBank.toUpperCase()})
                          untuk menguji pembayaran.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={handleCopyVa}
                            className="flex-1 min-h-[40px] px-3 py-1.5 bg-white hover:bg-[#fafafa] border border-[#c084fc] rounded-[6px] font-medium text-[#581c87] cursor-pointer"
                          >
                            {copiedVa ? 'Nomor VA Tersalin' : 'Salin Nomor VA'}
                          </button>
                          <a
                            href={getMidtransVaSimulatorUrl(vaBank)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-h-[40px] px-3 py-1.5 bg-[#6b21a8] hover:bg-[#581c87] rounded-[6px] font-medium text-white inline-flex items-center justify-center text-center"
                          >
                            Buka Simulator VA
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-2 w-full flex flex-col items-center gap-3">
                    {qrString ? (
                      <QrCodeSvg
                        value={qrString}
                        size={196}
                        label={`QR Code pembayaran ${invoice}`}
                        className="border border-[#e4e4e7] rounded-[10px] p-2 bg-white"
                      />
                    ) : qrImageUrl ? (
                      <img
                        src={qrImageUrl}
                        alt={`QR Code pembayaran ${invoice}`}
                        className="w-[196px] h-[196px] object-contain border border-[#e4e4e7] rounded-[10px] p-2 bg-white"
                      />
                    ) : null}
                    {invoice && (
                      <p className="text-xs font-mono text-[#52525c]">{invoice}</p>
                    )}
                    <p className="text-xs text-[#52525c] text-center">
                      Pindai QRIS di atas melalui aplikasi e-wallet atau mobile banking Anda.
                      Status diperiksa otomatis setiap 4 detik.
                    </p>

                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={handleCheckStatusNow}
                      className="w-full min-h-[44px] px-4 py-2 rounded-[8px] bg-white hover:bg-[#f4f4f5] border border-[#d4d4d8] text-sm font-medium text-[#18181b] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {checkingStatus ? 'Memeriksa Status...' : 'Cek Status Pembayaran'}
                    </button>

                    {statusFeedback && (
                      <p
                        role="status"
                        className="w-full p-2.5 rounded-[8px] bg-[#fffbeb] border border-amber-200 text-[#92400e] text-xs text-center"
                      >
                        {statusFeedback}
                      </p>
                    )}

                    {gatewayMode === 'sandbox' && qrImageUrl && (
                      <div className="w-full bg-[#f3e8ff] border border-[#d8b4fe] rounded-[10px] p-3 space-y-2 text-xs text-left">
                        <p className="font-semibold text-[#581c87]">Mode Sandbox Midtrans</p>
                        <p className="text-[#52525c]">
                          Salin URL gambar QR lalu tempel di Midtrans QRIS Simulator untuk
                          menguji pembayaran.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={handleCopySandboxUrl}
                            className="flex-1 min-h-[40px] px-3 py-1.5 bg-white hover:bg-[#fafafa] border border-[#c084fc] rounded-[6px] font-medium text-[#581c87] cursor-pointer"
                          >
                            {copiedSandboxUrl ? 'URL QR Tersalin' : 'Salin URL QR Sandbox'}
                          </button>
                          <a
                            href={MIDTRANS_QRIS_SIMULATOR_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-h-[40px] px-3 py-1.5 bg-[#6b21a8] hover:bg-[#581c87] rounded-[6px] font-medium text-white inline-flex items-center justify-center text-center"
                          >
                            Buka Simulator
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Ubah Metode Pembayaran di invoice yang sama tanpa mengurangi kuota lagi */}
                <div className="w-full pt-1 border-t border-[#e4e4e7] space-y-2.5">
                  <button
                    type="button"
                    onClick={handleOpenChangeMethod}
                    className="w-full min-h-[40px] px-3 py-2 rounded-[8px] bg-[#f4f4f5] hover:bg-[#e4e4e7] border border-[#d4d4d8] text-xs font-medium text-[#18181b] transition-colors cursor-pointer"
                  >
                    {showChangeMethod ? 'Tutup Ubah Metode' : 'Ubah Metode Pembayaran'}
                  </button>

                  {showChangeMethod && (
                    <div className="bg-white border border-[#e4e4e7] rounded-[10px] p-3 space-y-3 text-left">
                      <p className="text-xs font-semibold text-[#18181b]">
                        Pilih Metode Pembayaran Baru
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setNextMethod('QRIS')}
                          className={`min-h-[40px] px-3 py-1.5 rounded-[6px] text-xs font-semibold cursor-pointer ${
                            nextMethod === 'QRIS'
                              ? 'bg-[#f3e8ff] border-[1.5px] border-[#a855f7] text-[#581c87]'
                              : 'bg-[#f4f4f5] border border-[#d4d4d8] text-[#3f3f47]'
                          }`}
                        >
                          QRIS
                        </button>
                        <button
                          type="button"
                          onClick={() => setNextMethod('VA')}
                          className={`min-h-[40px] px-3 py-1.5 rounded-[6px] text-xs font-semibold cursor-pointer ${
                            nextMethod === 'VA'
                              ? 'bg-[#f3e8ff] border-[1.5px] border-[#a855f7] text-[#581c87]'
                              : 'bg-[#f4f4f5] border border-[#d4d4d8] text-[#3f3f47]'
                          }`}
                        >
                          Virtual Account
                        </button>
                      </div>

                      {nextMethod === 'VA' && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-[#52525c]">Pilih Bank VA</p>
                          <div className="grid grid-cols-3 gap-2">
                            {['bca', 'bni', 'bri'].map((bank) => (
                              <button
                                key={bank}
                                type="button"
                                onClick={() => setNextVaBank(bank)}
                                className={`min-h-[36px] rounded-[6px] text-xs font-semibold uppercase cursor-pointer ${
                                  nextVaBank === bank
                                    ? 'bg-[#f3e8ff] border-[1.5px] border-[#a855f7] text-[#581c87]'
                                    : 'bg-[#f4f4f5] border border-[#d4d4d8] text-[#3f3f47]'
                                }`}
                              >
                                {bank}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {changeMethodError && (
                        <p role="alert" className="text-xs text-[#b91c1c]">
                          {changeMethodError}
                        </p>
                      )}

                      <button
                        type="button"
                        disabled={changingMethod}
                        onClick={handleSubmitChangeMethod}
                        className="w-full min-h-[40px] px-3 py-2 rounded-[8px] bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] text-xs font-semibold text-[#09090b] disabled:opacity-50 cursor-pointer"
                      >
                        {changingMethod ? 'Mengubah Metode...' : 'Terapkan Metode Baru'}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>

          {/* Summary Box */}
          <div className="bg-white border border-[#e4e4e7] rounded-[8px] px-3 py-3 flex flex-col gap-2 w-full">
            {eventInfo?.namaAcara && (
              <div className="pb-2 mb-0.5 border-b border-[#f4f4f5] space-y-0.5">
                <p className="text-[11px] font-medium text-[#6b21a8]">Detail Acara</p>
                <p className="text-sm font-bold text-[#18181b]">{eventInfo.namaAcara}</p>
                {(eventInfo.tanggalAcara || eventInfo.lokasi) && (
                  <p className="text-xs text-[#52525c]">
                    {[
                      eventInfo.tanggalAcara,
                      eventInfo.jamMulai ? `${eventInfo.jamMulai} WIB` : null,
                      eventInfo.lokasi,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-col gap-1 text-sm text-[#52525c]">
              <div className="flex items-center justify-between gap-2">
                <span>Nama Pemesan</span>
                <span className="font-medium text-[#18181b] truncate max-w-[190px]">
                  {customerName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Email</span>
                <span className="truncate max-w-[190px]">{customerEmail}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>No. Whatsapp</span>
                <span className="font-medium text-[#18181b]">{customerPhone}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-base pt-1.5 border-t border-[#f4f4f5]">
              <span className="font-medium text-[#18181b]">Total Pembayaran</span>
              <span className="font-medium text-[#18181b]">
                <span className="text-[#52525c] font-normal mr-1">Rp</span>
                {formatAngka(totalBayar)}
              </span>
            </div>
          </div>

          {/* Kembali ke Halaman Utama */}
          <Link
            href="/"
            className="w-full min-h-[48px] px-4 py-3.5 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] text-center transition-colors"
          >
            Kembali ke Halaman Utama
          </Link>
        </main>
      </div>
    </div>
  );
}

export default function OrderSuccessPage({ params }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f4f4f5] flex items-center justify-center p-4">
          <div className="size-8 border-2 border-[#ad46ff] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <OrderPaymentContent params={params} />
    </Suspense>
  );
}
