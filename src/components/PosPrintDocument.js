/**
 * ============================================================================
 * MODUL          : Dokumen Cetak Multi-Halaman Kasir PoS (PosPrintDocument.js)
 * DESKRIPSI      : Merender dokumen khusus @media print saat kasir menekan
 *                  "Cetak Struk":
 *                  - Halaman 1: Struk Pembelian (rincian item, promo, pembayaran)
 *                  - Halaman 2..N+1: Lembar Tiket Masuk individual (1 tiket per
 *                    halaman lengkap dengan QR Code SVG asli yang dapat dipindai
 *                    langsung oleh kamera Gate Scanner).
 * ============================================================================
 */

'use client';

import QrCodeSvg from '@/components/QrCodeSvg';

function formatRupiah(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

export default function PosPrintDocument({ receipt }) {
  if (!receipt) return null;

  const items = Array.isArray(receipt.items) ? receipt.items : [];
  const tickets = Array.isArray(receipt.tickets) ? receipt.tickets : [];
  const eventInfo = receipt.event || {};
  const methodLabel = receipt.method === 'CASH' ? 'Tunai' : 'QRIS';
  const scheduleParts = [eventInfo.tanggalAcara, eventInfo.jamMulai]
    .filter(Boolean)
    .join(', ');

  return (
    <div
      aria-label="Dokumen Cetak Struk dan Tiket"
      className="hidden print:block text-[#09090b] bg-white"
    >
      {/* HALAMAN 1: STRUK PEMBELIAN RESMI */}
      <article
        data-testid="pos-print-receipt-page"
        className={`pos-print-page max-w-[360px] mx-auto p-6 border border-[#d4d4d8] rounded-[12px] space-y-4 ${
          tickets.length > 0 ? 'pos-print-break' : ''
        }`}
      >
        <header className="text-center border-b border-dashed border-[#a1a1aa] pb-3 space-y-1">
          <p className="text-xl font-bold tracking-tight text-[#09090b]">Tiket.</p>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#52525c]">
            Struk Pembelian Resmi
          </p>
          {eventInfo.namaAcara && (
            <p className="text-sm font-bold text-[#09090b] pt-1">
              {eventInfo.namaAcara}
            </p>
          )}
          {(scheduleParts || eventInfo.lokasi) && (
            <p className="text-xs text-[#52525c]">
              {[scheduleParts, eventInfo.lokasi].filter(Boolean).join(' | ')}
            </p>
          )}
        </header>

        <dl className="text-xs space-y-1 border-b border-dashed border-[#a1a1aa] pb-3">
          <div className="flex justify-between gap-2">
            <dt className="text-[#52525c]">No. Invoice</dt>
            <dd className="font-mono font-semibold text-[#09090b]">
              {receipt.noInvoice}
            </dd>
          </div>
          {receipt.waktu && (
            <div className="flex justify-between gap-2">
              <dt className="text-[#52525c]">Waktu</dt>
              <dd className="text-[#09090b]">{receipt.waktu}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="text-[#52525c]">Kasir</dt>
            <dd className="text-[#09090b]">{receipt.operatorName || 'Kasir PoS'}</dd>
          </div>
          {receipt.customerName && (
            <div className="flex justify-between gap-2">
              <dt className="text-[#52525c]">Pemesan</dt>
              <dd className="text-[#09090b]">{receipt.customerName}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="text-[#52525c]">Metode</dt>
            <dd className="font-medium text-[#09090b]">{methodLabel}</dd>
          </div>
        </dl>

        {/* Rincian Pembelian */}
        <div className="space-y-2 border-b border-dashed border-[#a1a1aa] pb-3">
          <p className="text-xs font-semibold text-[#18181b]">Rincian Pembelian</p>
          <ul className="space-y-1.5 text-xs">
            {items.map((item, idx) => {
              const lineTotal = (Number(item.price) || 0) * (Number(item.qty) || 1);
              return (
                <li
                  key={`${item.type || 'item'}-${item.id || idx}`}
                  className="flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#09090b]">{item.name}</p>
                    <p className="text-[11px] text-[#52525c]">
                      {item.qty} x Rp {formatRupiah(item.price)}
                    </p>
                  </div>
                  <span className="font-medium text-[#09090b] shrink-0">
                    Rp {formatRupiah(lineTotal)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Ringkasan Pembayaran */}
        <dl className="text-xs space-y-1.5">
          <div className="flex justify-between gap-2">
            <dt className="text-[#52525c]">Subtotal</dt>
            <dd className="text-[#09090b]">
              Rp {formatRupiah(receipt.subtotal ?? receipt.totalBayar)}
            </dd>
          </div>
          {Number(receipt.discount) > 0 && (
            <div className="flex justify-between gap-2 text-[#15803d]">
              <dt>
                Diskon {receipt.promoCode ? `(${receipt.promoCode})` : ''}
              </dt>
              <dd>- Rp {formatRupiah(receipt.discount)}</dd>
            </div>
          )}
          {Number(receipt.adminFee) > 0 && (
            <div className="flex justify-between gap-2">
              <dt className="text-[#52525c]">Biaya aplikasi &amp; admin</dt>
              <dd className="text-[#09090b]">Rp {formatRupiah(receipt.adminFee)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2 text-sm font-bold pt-1 border-t border-[#e4e4e7]">
            <dt>Total Bayar</dt>
            <dd>Rp {formatRupiah(receipt.totalBayar)}</dd>
          </div>
          {receipt.method === 'CASH' && (
            <>
              <div className="flex justify-between gap-2">
                <dt className="text-[#52525c]">Tunai Diterima</dt>
                <dd>
                  Rp{' '}
                  {formatRupiah(
                    receipt.cashReceived ??
                      (Number(receipt.totalBayar) || 0) + (Number(receipt.change) || 0)
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-2 font-semibold text-[#15803d]">
                <dt>Kembalian</dt>
                <dd>Rp {formatRupiah(receipt.change)}</dd>
              </div>
            </>
          )}
        </dl>

        {/* Catatan Tiket / Add-on */}
        <footer className="border-t border-dashed border-[#a1a1aa] pt-3 text-center space-y-1.5">
          {tickets.length > 0 ? (
            <>
              <p className="text-xs font-semibold text-[#09090b]">
                {tickets.length} lembar tiket masuk dicetak pada halaman berikutnya.
              </p>
              <p className="text-[11px] font-mono text-[#52525c] break-all">
                Kode: {tickets.map((t) => t.kode_tiket).join(', ')}
              </p>
            </>
          ) : (
            <p className="text-xs text-[#52525c]">
              Struk ini berlaku sebagai bukti pengambilan produk add-on.
            </p>
          )}
          <p className="text-[11px] text-[#52525c]">
            Terima kasih telah membeli di loket resmi Tiket.
          </p>
        </footer>
      </article>

      {/* HALAMAN 2..N+1: LEMBAR TIKET INDIVIDUAL (1 TIKET = 1 HALAMAN) */}
      {tickets.map((ticket, idx) => {
        const ticketCode = ticket.kode_tiket || ticket.ticketCode || '';
        const isLastPage = idx === tickets.length - 1;
        return (
          <article
            key={ticketCode || idx}
            data-testid="pos-print-ticket-page"
            className={`pos-print-page max-w-[360px] mx-auto p-6 border-2 border-[#18181b] rounded-[12px] space-y-4 ${
              isLastPage ? '' : 'pos-print-break'
            }`}
          >
            <header className="flex items-start justify-between gap-2 border-b border-dashed border-[#a1a1aa] pb-3">
              <div>
                <p className="text-lg font-bold leading-none text-[#09090b]">Tiket.</p>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#52525c] mt-1">
                  Tiket Masuk Acara
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-[6px] border border-[#18181b] text-xs font-bold text-[#09090b]">
                Tiket {idx + 1} dari {tickets.length}
              </span>
            </header>

            <div className="space-y-1">
              <p className="text-base font-bold text-[#09090b]">
                {eventInfo.namaAcara || 'Stand-Up Comedy Show'}
              </p>
              {(scheduleParts || eventInfo.lokasi) && (
                <p className="text-xs text-[#52525c]">
                  {[scheduleParts, eventInfo.lokasi].filter(Boolean).join(' | ')}
                </p>
              )}
              <div className="pt-1">
                <span className="inline-block px-2.5 py-0.5 rounded-[4px] bg-[#f3e8ff] text-[#6b21a8] text-xs font-semibold">
                  Kategori: {ticket.tierName || 'Tiket'}
                </span>
              </div>
            </div>

            <div className="py-3 flex flex-col items-center gap-2 border-y border-dashed border-[#a1a1aa]">
              <QrCodeSvg
                value={ticketCode}
                size={184}
                label={`QR Code tiket ${ticketCode}`}
                className="border border-[#e4e4e7] rounded-[8px] p-1 bg-white"
              />
              <p className="text-base font-mono font-bold tracking-wider text-[#09090b]">
                {ticketCode}
              </p>
              <p className="text-[11px] font-mono text-[#52525c]">
                Invoice: {receipt.noInvoice}
              </p>
            </div>

            <footer className="text-center space-y-1 text-[11px] text-[#52525c]">
              <p className="font-medium text-[#18181b]">
                Berlaku untuk 1 pengunjung (1x check-in Gate).
              </p>
              <p>Tunjukkan QR Code ini kepada petugas pintu masuk.</p>
            </footer>
          </article>
        );
      })}
    </div>
  );
}
