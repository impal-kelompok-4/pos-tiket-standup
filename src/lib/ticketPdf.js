/**
 * ============================================================================
 * MODUL          : Generator PDF Struk & E-Tiket Bersih (src/lib/ticketPdf.js)
 * DESKRIPSI      : Menghasilkan file PDF multi-halaman secara langsung di
 *                  browser menggunakan jspdf + qrcode tanpa header/footer
 *                  bawaan browser (tanpa tanggal atau link website):
 *                  - Halaman 1: Struk Detail Pemesanan Resmi
 *                  - Halaman 2..N+1: 1 Lembar E-Tiket Masuk per halaman lengkap
 *                    dengan QR Code tajam yang dapat dipindai di /gate.
 * ============================================================================
 */

function formatRupiah(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

/**
 * Mengunduh dokumen PDF berisi Struk Pemesanan (hal. 1) + E-Tiket per halaman.
 * @param {object} receipt
 */
export async function downloadOrderTicketPdf(receipt) {
  if (!receipt) return;

  const [{ jsPDF }, QRCodeMod] = await Promise.all([
    import('jspdf'),
    import('qrcode'),
  ]);
  const QRCode = QRCodeMod.default || QRCodeMod;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 20;
  const contentWidth = pageWidth - marginX * 2;
  const items = Array.isArray(receipt.items) ? receipt.items : [];
  const tickets = Array.isArray(receipt.tickets) ? receipt.tickets : [];
  const eventInfo = receipt.event || {};
  const scheduleLine = [
    eventInfo.tanggalAcara,
    eventInfo.jamMulai ? `${eventInfo.jamMulai} WIB` : null,
    eventInfo.lokasi,
  ]
    .filter(Boolean)
    .join(' | ');

  // ==========================================================================
  // HALAMAN 1: STRUK DETAIL PEMESANAN RESMI
  // ==========================================================================
  let y = 22;
  doc.setTextColor(9, 9, 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('Tiket.', marginX, y);

  doc.setFillColor(220, 252, 231);
  doc.roundedRect(pageWidth - marginX - 28, y - 6, 28, 8, 2, 2, 'F');
  doc.setTextColor(21, 128, 61);
  doc.setFontSize(9);
  doc.text('LUNAS (PAID)', pageWidth - marginX - 14, y - 0.8, { align: 'center' });

  y += 7;
  doc.setTextColor(82, 82, 92);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('STRUK DETAIL PEMESANAN RESMI', marginX, y);

  y += 6;
  doc.setDrawColor(212, 212, 216);
  doc.line(marginX, y, pageWidth - marginX, y);

  // Detail Acara
  y += 9;
  doc.setTextColor(107, 33, 168);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DETAIL ACARA', marginX, y);

  y += 6;
  doc.setTextColor(9, 9, 11);
  doc.setFontSize(13);
  doc.text(String(eventInfo.namaAcara || 'Stand-Up Comedy Show'), marginX, y);

  if (scheduleLine) {
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(82, 82, 92);
    doc.text(scheduleLine, marginX, y);
  }

  // Metadata Transaksi & Pemesan
  y += 10;
  doc.setDrawColor(228, 228, 231);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 8;

  const metaRows = [
    ['No. Invoice', String(receipt.noInvoice || '-')],
    ['Waktu Transaksi', String(receipt.waktu || '-')],
    ['Metode Pembayaran', String(receipt.method || 'QRIS')],
    ['Nama Pemesan', String(receipt.customerName || '-')],
    ['Email', String(receipt.customerEmail || '-')],
    ['No. Whatsapp', String(receipt.customerPhone || '-')],
  ];

  doc.setFontSize(10);
  metaRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(82, 82, 92);
    doc.text(label, marginX, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(9, 9, 11);
    doc.text(val, pageWidth - marginX, y, { align: 'right' });
    y += 6.5;
  });

  // Rincian Item Pesanan
  y += 4;
  doc.setDrawColor(228, 228, 231);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(9, 9, 11);
  doc.text('RINCIAN PESANAN', marginX, y);
  y += 7;

  if (items.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(82, 82, 92);
    doc.text('Pemesanan Tiket / Add-on', marginX, y);
    y += 7;
  } else {
    items.forEach((item) => {
      const qty = Number(item.qty) || 1;
      const unitPrice = Number(item.price) || 0;
      const lineTotal = Number(item.subtotal) || unitPrice * qty;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(9, 9, 11);
      doc.text(`${item.name} (x${qty})`, marginX, y);
      doc.text(`Rp ${formatRupiah(lineTotal)}`, pageWidth - marginX, y, { align: 'right' });
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(113, 113, 122);
      doc.text(`@ Rp ${formatRupiah(unitPrice)}`, marginX, y);
      y += 6;
    });
  }

  // Ringkasan Biaya
  y += 2;
  doc.setDrawColor(228, 228, 231);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  doc.setFontSize(10);
  if (receipt.subtotal !== undefined && receipt.subtotal !== null) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(82, 82, 92);
    doc.text('Subtotal Pesanan', marginX, y);
    doc.setTextColor(9, 9, 11);
    doc.text(`Rp ${formatRupiah(receipt.subtotal)}`, pageWidth - marginX, y, { align: 'right' });
    y += 6.5;
  }

  if (Number(receipt.discount) > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(21, 128, 61);
    doc.text(
      `Potongan Promo${receipt.promoCode ? ` (${receipt.promoCode})` : ''}`,
      marginX,
      y
    );
    doc.text(`- Rp ${formatRupiah(receipt.discount)}`, pageWidth - marginX, y, { align: 'right' });
    y += 6.5;
  }

  if (Number(receipt.adminFee) > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(82, 82, 92);
    doc.text('Biaya Aplikasi & Admin', marginX, y);
    doc.setTextColor(9, 9, 11);
    doc.text(`Rp ${formatRupiah(receipt.adminFee)}`, pageWidth - marginX, y, { align: 'right' });
    y += 6.5;
  }

  y += 2;
  doc.setFillColor(244, 244, 245);
  doc.roundedRect(marginX, y - 5, contentWidth, 12, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(9, 9, 11);
  doc.text('Total Pembayaran', marginX + 4, y + 2.5);
  doc.text(`Rp ${formatRupiah(receipt.totalBayar)}`, pageWidth - marginX - 4, y + 2.5, {
    align: 'right',
  });

  if (tickets.length > 0) {
    y += 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(9, 9, 11);
    doc.text(
      `${tickets.length} lembar E-Tiket Masuk tersedia pada halaman berikutnya.`,
      marginX,
      y
    );
    y += 6;
    doc.setFont('courier', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(82, 82, 92);
    const codeText = tickets.map((t) => t.kode_tiket).join(', ');
    const wrappedCodes = doc.splitTextToSize(`Kode: ${codeText}`, contentWidth);
    doc.text(wrappedCodes, marginX, y);
  }

  // ==========================================================================
  // HALAMAN 2..N+1: LEMBAR E-TIKET INDIVIDUAL (1 TIKET = 1 HALAMAN)
  // ==========================================================================
  for (let i = 0; i < tickets.length; i += 1) {
    const ticket = tickets[i];
    const code = String(ticket.kode_tiket || ticket.ticketCode || '');
    const tierName = String(ticket.tierName || ticket.tier_name || 'Tiket');

    doc.addPage();

    // Bingkai kartu tiket rapi di tengah halaman A4
    const cardX = 25;
    const cardY = 24;
    const cardW = pageWidth - 50;
    const cardH = 195;

    doc.setDrawColor(24, 24, 27);
    doc.setLineWidth(0.7);
    doc.roundedRect(cardX, cardY, cardW, cardH, 4, 4, 'S');

    // Header tiket
    doc.setTextColor(9, 9, 11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('Tiket.', cardX + 10, cardY + 15);

    doc.setFontSize(9);
    doc.setTextColor(82, 82, 92);
    doc.text('E-TIKET MASUK ACARA', cardX + 10, cardY + 21);

    doc.setDrawColor(24, 24, 27);
    doc.setLineWidth(0.4);
    doc.roundedRect(cardX + cardW - 44, cardY + 9, 34, 9, 2, 2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(9, 9, 11);
    doc.text(`Tiket ${i + 1} dari ${tickets.length}`, cardX + cardW - 27, cardY + 15, {
      align: 'center',
    });

    doc.setDrawColor(212, 212, 216);
    doc.line(cardX + 10, cardY + 27, cardX + cardW - 10, cardY + 27);

    // Detail Acara & Kategori
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(9, 9, 11);
    doc.text(String(eventInfo.namaAcara || 'Stand-Up Comedy Show'), cardX + 10, cardY + 38);

    if (scheduleLine) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(82, 82, 92);
      doc.text(scheduleLine, cardX + 10, cardY + 45);
    }

    doc.setFillColor(243, 232, 255);
    doc.roundedRect(cardX + 10, cardY + 51, 56, 8, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(107, 33, 168);
    doc.text(`Kategori: ${tierName}`, cardX + 14, cardY + 56.5);

    // QR Code Asli untuk Gate Scanner (/gate)
    const qrDataUrl = await QRCode.toDataURL(code || String(receipt.noInvoice || 'TIKET'), {
      width: 420,
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    const qrSize = 66;
    const qrX = pageWidth / 2 - qrSize / 2;
    const qrY = cardY + 68;
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    // Kode Tiket & Pemesan
    doc.setFont('courier', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(9, 9, 11);
    doc.text(code, pageWidth / 2, qrY + qrSize + 10, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(82, 82, 92);
    doc.text(
      `Pemesan: ${receipt.customerName || '-'}  |  Invoice: ${receipt.noInvoice || '-'}`,
      pageWidth / 2,
      qrY + qrSize + 18,
      { align: 'center' }
    );

    doc.setDrawColor(212, 212, 216);
    doc.line(cardX + 10, cardY + cardH - 22, cardX + cardW - 10, cardY + cardH - 22);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(9, 9, 11);
    doc.text(
      'Berlaku untuk 1 pengunjung (1x check-in Gate).',
      pageWidth / 2,
      cardY + cardH - 13,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(82, 82, 92);
    doc.text(
      'Tunjukkan QR Code ini kepada petugas pintu masuk acara.',
      pageWidth / 2,
      cardY + cardH - 7,
      { align: 'center' }
    );
  }

  const safeInvoice = String(receipt.noInvoice || 'Tiket').replace(/[^a-zA-Z0-9-_]+/g, '');
  doc.save(`E-Tiket-${safeInvoice}.pdf`);
}
