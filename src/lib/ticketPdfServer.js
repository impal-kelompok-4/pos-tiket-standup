/**
 * ============================================================================
 * MODUL          : Generator PDF E-Tiket Sisi Server (src/lib/ticketPdfServer.js)
 * REFERENSI      : SKPL KF-06, KF-12 (Lampiran E-Tiket PDF ber-QR Code via Email)
 * DESKRIPSI      : Menghasilkan Buffer PDF multi-halaman (Halaman 1 Struk
 *                  Pembayaran + Halaman 2..N+1 Lembar E-Tiket individual ber-QR
 *                  Code PNG asli) di runtime Node.js untuk dikirim lewat SMTP.
 * ============================================================================
 */

import QRCode from 'qrcode';

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

/**
 * Menghasilkan Buffer PDF Struk + E-Tiket individual ber-QR Code.
 * @param {object} payload
 * @param {string} payload.noInvoice
 * @param {string} [payload.customerName]
 * @param {string} [payload.customerEmail]
 * @param {string} [payload.paymentMethod]
 * @param {number} [payload.totalBayar]
 * @param {object|null} [payload.eventInfo]
 * @param {Array<object>} [payload.tickets]
 * @param {Array<object>} [payload.items]
 * @returns {Promise<Buffer>}
 */
export async function generateOrderTicketPdfBuffer({
  noInvoice,
  customerName = 'Penonton Stand-Up',
  customerEmail = '-',
  paymentMethod = 'QRIS',
  totalBayar = 0,
  eventInfo = null,
  tickets = [],
  items = [],
}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 145],
  });

  const pageWidth = 80;
  let y = 10;

  // --- HALAMAN 1: STRUK PEMBAYARAN ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Tiket.', pageWidth / 2, y, { align: 'center' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('STRUK PEMESANAN & E-TIKET RESMI', pageWidth / 2, y, { align: 'center' });
  y += 4;

  if (eventInfo?.namaAcara) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const titleLines = doc.splitTextToSize(String(eventInfo.namaAcara), 68);
    doc.text(titleLines, pageWidth / 2, y, { align: 'center' });
    y += titleLines.length * 4 + 1;
  }

  doc.setDrawColor(200);
  doc.line(6, y, pageWidth - 6, y);
  y += 5;

  const drawRow = (label, value, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(8);
    doc.text(String(label), 6, y);
    const valLines = doc.splitTextToSize(String(value || '-'), 42);
    doc.text(valLines, pageWidth - 6, y, { align: 'right' });
    y += Math.max(4.5, valLines.length * 3.8);
  };

  drawRow('No. Invoice', noInvoice, true);
  drawRow('Pemesan', customerName);
  drawRow('Email', customerEmail);
  drawRow('Metode', String(paymentMethod || 'QRIS').toUpperCase());
  drawRow('Status', 'LUNAS (PAID)', true);

  y += 2;
  doc.line(6, y, pageWidth - 6, y);
  y += 5;

  if (Array.isArray(items) && items.length > 0) {
    for (const item of items) {
      const qty = Number(item.qty || item.kuantitas) || 1;
      const lineTotal =
        item.subtotal !== undefined
          ? Number(item.subtotal)
          : (Number(item.price) || 0) * qty;
      drawRow(`${item.name || 'Item'} x${qty}`, `Rp ${formatAngka(lineTotal)}`);
    }
    y += 1;
    doc.line(6, y, pageWidth - 6, y);
    y += 5;
  }

  drawRow('Total Pembayaran', `Rp ${formatAngka(totalBayar)}`, true);

  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(
    'Simpan dokumen ini dan tunjukkan QR Code tiket pada halaman berikutnya di Gate.',
    pageWidth / 2,
    y,
    { align: 'center', maxWidth: 68 }
  );

  // --- HALAMAN 2..N+1: LEMBAR E-TIKET INDIVIDUAL BER-QR CODE ---
  const ticketList = Array.isArray(tickets) ? tickets : [];
  for (let i = 0; i < ticketList.length; i += 1) {
    const t = ticketList[i];
    const kodeTiket = String(t.kode_tiket || t.ticketCode || '').trim();
    if (!kodeTiket) continue;

    doc.addPage([80, 145], 'portrait');
    let ty = 12;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('E-TIKET MASUK ACARA', pageWidth / 2, ty, { align: 'center' });
    ty += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Tiket ${i + 1} dari ${ticketList.length}`, pageWidth / 2, ty, {
      align: 'center',
    });
    ty += 5;

    if (eventInfo?.namaAcara) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      const evLines = doc.splitTextToSize(String(eventInfo.namaAcara), 68);
      doc.text(evLines, pageWidth / 2, ty, { align: 'center' });
      ty += evLines.length * 4 + 1;
    }

    if (eventInfo?.tanggalAcara || eventInfo?.lokasi) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const metaText = [
        eventInfo.tanggalAcara,
        eventInfo.jamMulai ? `${eventInfo.jamMulai} WIB` : null,
        eventInfo.lokasi,
      ]
        .filter(Boolean)
        .join(' | ');
      doc.text(metaText, pageWidth / 2, ty, { align: 'center', maxWidth: 68 });
      ty += 5;
    }

    const qrDataUrl = await QRCode.toDataURL(kodeTiket, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    const qrSize = 46;
    doc.addImage(qrDataUrl, 'PNG', (pageWidth - qrSize) / 2, ty, qrSize, qrSize);
    ty += qrSize + 6;

    doc.setFont('courier', 'bold');
    doc.setFontSize(11);
    doc.text(kodeTiket, pageWidth / 2, ty, { align: 'center' });
    ty += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const tierLabel = t.tierName || t.tier_name || 'Tiket Acara';
    doc.text(`Kategori: ${tierLabel}`, pageWidth / 2, ty, { align: 'center' });
    ty += 4.5;
    doc.text(`Pemegang: ${customerName}`, pageWidth / 2, ty, { align: 'center' });
    ty += 4.5;
    doc.text(`Invoice: ${noInvoice}`, pageWidth / 2, ty, { align: 'center' });
    ty += 6;

    doc.setFontSize(7);
    doc.text(
      'Berlaku untuk 1 kali masuk (Check-In Gate).',
      pageWidth / 2,
      ty,
      { align: 'center' }
    );
  }

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
