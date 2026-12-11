/**
 * ============================================================================
 * MODUL          : Pemesanan Mandiri Daring - Langkah 5 Struk & E-Tiket
 *                  (src/app/order/receipt/[invoice]/page.js)
 * DESKRIPSI      : Langkah 5 dari 5 alur pemesanan tiket mandiri daring:
 *                  Struk detail pemesanan resmi setelah pembayaran lunas (PAID)
 *                  tanpa QR pembayaran lagi, menampilkan rincian item, daftar
 *                  kode E-Tiket (TKT-...) dengan QR Check-in Gate, tombol Unduh
 *                  PDF langsung (tanpa header/footer browser) dan Cetak bersih.
 * ============================================================================
 */

'use client';

import { useState, useEffect, useRef, use, Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QrCodeSvg from '@/components/QrCodeSvg';
import PosPrintDocument from '@/components/PosPrintDocument';
import { downloadOrderTicketPdf } from '@/lib/ticketPdf';

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

function formatWaktuTransaksi(raw) {
  if (!raw) return '-';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function OrderReceiptContent({ params }) {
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
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [checkoutData] = useState(() => {
    if (typeof window === 'undefined' || !invoice) return null;
    try {
      const cached = sessionStorage.getItem(`impal_checkout_${invoice}`);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });

  const hasCachedCheckout = Boolean(checkoutData);

  useEffect(() => {
    if (!invoice) return undefined;
    let ignore = false;

    async function loadReceipt() {
      try {
        const res = await fetch(
          `/api/transactions?invoice=${encodeURIComponent(
            invoice
          )}&include_tickets=true&include_event=true&include_tier=true&include_details=true`
        );
        const json = await res.json();
        if (ignore) return;
        if (res.ok && json.success && json.data) {
          const status = String(json.data.status_transaksi || '').toUpperCase();
          if (status !== 'PAID') {
            routerRef.current.replace(`/order/success/${encodeURIComponent(invoice)}`);
            return;
          }
          setTransaction(json.data);
          setFetchError('');
        } else if (!hasCachedCheckout) {
          setFetchError(json.message || 'Data struk pemesanan tidak ditemukan.');
        }
      } catch {
        if (!ignore && !hasCachedCheckout) {
          setFetchError('Gagal memuat struk pemesanan. Periksa koneksi Anda.');
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadReceipt();
    return () => {
      ignore = true;
    };
  }, [invoice, hasCachedCheckout]);

  const eventInfo = transaction?.event || checkoutData?.event || null;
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
  const paymentMethod = String(
    transaction?.metode_pembayaran ||
      checkoutData?.customer?.metode_pembayaran ||
      'QRIS'
  ).toUpperCase();
  const totalBayar =
    Number(transaction?.total_bayar ?? checkoutData?.totalBayar ?? 0);
  const items =
    Array.isArray(transaction?.items) && transaction.items.length > 0
      ? transaction.items
      : Array.isArray(checkoutData?.items)
      ? checkoutData.items
      : [];
  const rawSubtotal = items.reduce(
    (sum, item) =>
      sum + (Number(item.subtotal) || (Number(item.price) || 0) * (Number(item.qty) || 1)),
    0
  );
  const promoCode = transaction?.kode_promo || checkoutData?.promoCode || null;
  const discount = Number(
    transaction?.promo_discount ?? checkoutData?.discount ?? 0
  );
  const computedAdminFee =
    checkoutData?.adminFee !== undefined
      ? Number(checkoutData.adminFee)
      : rawSubtotal > 0
      ? Math.max(0, totalBayar - Math.max(0, rawSubtotal - discount))
      : 0;
  const waktuLabel = formatWaktuTransaksi(transaction?.waktu_transaksi);

  const issuedTickets = (
    Array.isArray(transaction?.tickets)
      ? transaction.tickets
      : Array.isArray(checkoutData?.tickets)
      ? checkoutData.tickets
      : []
  ).map((t) => ({
    kode_tiket: t.kode_tiket || t.ticketCode || '',
    qr_code_hash: t.qr_code_hash || t.kode_tiket || '',
    tierName: t.tierName || t.tier_name || 'Tiket',
  }));

  const receiptPayload = {
    noInvoice: invoice,
    waktu: waktuLabel,
    operatorName: 'Pemesanan Online',
    method: paymentMethod,
    event: eventInfo || {},
    customerName,
    customerEmail,
    customerPhone,
    items,
    subtotal: rawSubtotal > 0 ? rawSubtotal : totalBayar,
    discount,
    promoCode,
    adminFee: computedAdminFee,
    totalBayar,
    change: 0,
    tickets: issuedTickets,
  };

  const handleCopyTicketCode = async (code) => {
    if (!code) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
      setCopiedCode(code);
      setTimeout(() => {
        setCopiedCode((current) => (current === code ? '' : current));
      }, 2000);
    } catch {
      setCopiedCode('');
    }
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadOrderTicketPdf(receiptPayload);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <>
      <div className="min-h-screen bg-[#f4f4f5] text-[#18181b] flex flex-col items-center justify-center px-4 py-8 sm:py-12 print:hidden">
        <div className="w-full max-w-[420px] flex flex-col gap-4">
          {/* Top Row */}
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
            <h1 className="text-[20px] font-bold text-[#18181b]">Struk &amp; E-Tiket</h1>
          </div>

          {/* Main Receipt Card: Langkah 5 dari 5 */}
          <main className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_1.5px_rgba(0,0,0,0.1)] flex flex-col gap-5">
            {/* Progress Bar: Langkah 5 dari 5 */}
            <div className="flex flex-col gap-2 w-full">
              <span className="text-xs font-bold text-[#18181b]">Langkah 5 dari 5</span>
              <div className="w-full h-2 bg-[#e4e4e7] rounded-full overflow-hidden">
                <div className="h-full w-full bg-[#ad46ff] rounded-full" />
              </div>
            </div>

            {loading && !checkoutData ? (
              <div className="py-10 text-center text-sm text-[#52525c]">
                Memuat struk pemesanan...
              </div>
            ) : fetchError ? (
              <div
                role="alert"
                className="p-4 rounded-[10px] bg-red-50 border border-red-200 text-red-700 text-sm space-y-2"
              >
                <p>{fetchError}</p>
                <Link href="/" className="underline font-medium inline-block">
                  Kembali ke Beranda
                </Link>
              </div>
            ) : (
              <>
                {/* Header Struk Berhasil (Tanpa QR Pembayaran) */}
                <section className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[#18181b]">
                      Pembayaran Berhasil
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-[6px] bg-[#dcfce7] text-[#15803d] text-xs font-semibold">
                      PAID
                    </span>
                  </div>
                  <p className="text-xs text-[#52525c]">
                    Simpan struk ini atau unduh E-Tiket PDF untuk ditunjukkan di pintu masuk
                    (Gate).
                  </p>
                </section>

                {/* Struk Detail Pemesanan */}
                <section
                  aria-label="Struk Detail Pemesanan"
                  className="bg-white border border-[#e4e4e7] rounded-[10px] p-4 flex flex-col gap-3 text-sm"
                >
                  {/* Detail Acara */}
                  {eventInfo?.namaAcara && (
                    <div className="pb-2.5 border-b border-dashed border-[#d4d4d8] space-y-0.5">
                      <p className="text-[11px] font-semibold text-[#6b21a8]">Detail Acara</p>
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

                  {/* Metadata Invoice & Identitas */}
                  <dl className="space-y-1.5 text-xs pb-2.5 border-b border-dashed border-[#d4d4d8]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#52525c]">No. Invoice</dt>
                      <dd className="font-mono font-semibold text-[#18181b]">{invoice}</dd>
                    </div>
                    {waktuLabel !== '-' && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#52525c]">Waktu</dt>
                        <dd className="text-[#18181b]">{waktuLabel}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#52525c]">Metode Pembayaran</dt>
                      <dd className="font-medium text-[#18181b]">{paymentMethod}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#52525c]">Nama Pemesan</dt>
                      <dd className="font-medium text-[#18181b] truncate max-w-[200px]">
                        {customerName}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#52525c]">Email</dt>
                      <dd className="text-[#18181b] truncate max-w-[200px]">
                        {customerEmail}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#52525c]">No. Whatsapp</dt>
                      <dd className="text-[#18181b]">{customerPhone}</dd>
                    </div>
                  </dl>

                  {/* Rincian Item Pesanan */}
                  {items.length > 0 && (
                    <div className="space-y-1.5 pb-2.5 border-b border-dashed border-[#d4d4d8]">
                      <p className="text-xs font-semibold text-[#18181b]">Rincian Pesanan</p>
                      <ul className="space-y-1.5 text-xs">
                        {items.map((item, idx) => {
                          const qty = Number(item.qty) || 1;
                          const unitPrice = Number(item.price) || 0;
                          const lineTotal = Number(item.subtotal) || unitPrice * qty;
                          return (
                            <li
                              key={`${item.type || 'item'}-${item.id || idx}`}
                              className="flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-[#18181b]">{item.name}</p>
                                <p className="text-[11px] text-[#52525c]">
                                  {qty} x Rp {formatAngka(unitPrice)}
                                </p>
                              </div>
                              <span className="font-medium text-[#18181b] shrink-0">
                                Rp {formatAngka(lineTotal)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {/* Total Biaya */}
                  <dl className="space-y-1 text-xs">
                    {rawSubtotal > 0 && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#52525c]">Subtotal</dt>
                        <dd className="text-[#18181b]">Rp {formatAngka(rawSubtotal)}</dd>
                      </div>
                    )}
                    {discount > 0 && (
                      <div className="flex justify-between gap-2 text-[#15803d]">
                        <dt>
                          Potongan Promo {promoCode ? `(${promoCode})` : ''}
                        </dt>
                        <dd>- Rp {formatAngka(discount)}</dd>
                      </div>
                    )}
                    {computedAdminFee > 0 && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#52525c]">Biaya aplikasi &amp; admin</dt>
                        <dd className="text-[#18181b]">
                          Rp {formatAngka(computedAdminFee)}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2 text-sm font-bold text-[#18181b] pt-1.5 border-t border-[#f4f4f5]">
                      <dt>Total Pembayaran</dt>
                      <dd>Rp {formatAngka(totalBayar)}</dd>
                    </div>
                  </dl>
                </section>

                {/* Daftar E-Tiket Masuk (TIKET_ITEM) */}
                {issuedTickets.length > 0 && (
                  <section
                    aria-label="Daftar Kode E-Tiket"
                    className="bg-white border border-[#e4e4e7] rounded-[10px] p-4 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-[#18181b]">
                        E-Tiket Masuk ({issuedTickets.length})
                      </h3>
                      <span className="text-[11px] text-[#52525c]">Untuk check-in Gate</span>
                    </div>
                    <ul className="flex flex-col gap-2">
                      {issuedTickets.map((ticket, idx) => {
                        const isCopied = copiedCode === ticket.kode_tiket;
                        return (
                          <li
                            key={ticket.kode_tiket || idx}
                            className="bg-[#f4f4f5] rounded-[8px] px-3 py-2 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <span className="font-mono font-bold text-[#18181b] block truncate">
                                  {ticket.kode_tiket}
                                </span>
                                <span className="text-[11px] text-[#52525c]">
                                  Tiket {idx + 1} · {ticket.tierName}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyTicketCode(ticket.kode_tiket)}
                                aria-label={`Salin kode tiket ${ticket.kode_tiket}`}
                                className="shrink-0 min-h-[36px] px-2.5 py-1 rounded-[6px] bg-white border border-[#d4d4d8] text-[#18181b] hover:bg-zinc-50 font-medium cursor-pointer"
                              >
                                {isCopied ? 'Tersalin' : 'Salin'}
                              </button>
                            </div>
                            <details className="text-xs">
                              <summary className="text-[#6b21a8] font-medium cursor-pointer select-none">
                                Tampilkan QR Check-in Gate
                              </summary>
                              <div className="mt-2 pt-2 border-t border-[#e4e4e7] flex flex-col items-center gap-1 bg-white rounded-[6px] p-3">
                                <QrCodeSvg
                                  value={ticket.kode_tiket}
                                  size={144}
                                  label={`QR Check-in tiket ${ticket.kode_tiket}`}
                                />
                                <span className="text-[11px] font-mono text-[#52525c]">
                                  {ticket.kode_tiket}
                                </span>
                              </div>
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {/* Tombol Unduh PDF & Cetak Bersih (Tanpa Header/Footer Browser) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={handleDownloadPdf}
                    className="min-h-[48px] px-4 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-sm font-semibold text-[#09090b] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {downloadingPdf ? 'Menyiapkan PDF...' : 'Unduh E-Tiket (PDF)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[48px] px-4 py-3 bg-white hover:bg-zinc-50 border border-[#d4d4d8] rounded-[8px] text-sm font-medium text-[#18181b] transition-colors cursor-pointer"
                  >
                    Cetak Struk &amp; Tiket
                  </button>
                </div>

                <Link
                  href="/"
                  className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-[#52525c] hover:text-[#18181b] text-center transition-colors"
                >
                  Kembali ke Halaman Utama
                </Link>
              </>
            )}
          </main>
        </div>
      </div>

      {/* Dokumen Cetak Multi-Halaman Bersih (@page margin: 0 tanpa tanggal/URL browser) */}
      <PosPrintDocument receipt={receiptPayload} />
    </>
  );
}

export default function OrderReceiptPage({ params }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f4f4f5] flex items-center justify-center p-4">
          <div className="size-8 border-2 border-[#ad46ff] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <OrderReceiptContent params={params} />
    </Suspense>
  );
}
