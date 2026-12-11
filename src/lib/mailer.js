/**
 * ============================================================================
 * MODUL          : Layanan Email SMTP E-Tiket (src/lib/mailer.js)
 * REFERENSI      : SKPL KF-12 (Pengiriman E-Tiket PDF ber-QR Code ke Email)
 * DESKRIPSI      : Mengirimkan email konfirmasi pembayaran beserta lampiran
 *                  PDF E-Tiket ber-QR Code secara otomatis via SMTP (nodemailer)
 *                  setelah pembayaran daring terverifikasi PAID. Bersifat
 *                  fail-safe agar galat SMTP tidak menggagalkan penerbitan tiket.
 * ============================================================================
 */

import nodemailer from 'nodemailer';
import { generateOrderTicketPdfBuffer } from '@/lib/ticketPdfServer';

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

export function isSmtpConfigured() {
  return Boolean(
    String(process.env.SMTP_HOST || '').trim() &&
      String(process.env.SMTP_USER || '').trim() &&
      String(process.env.SMTP_PASS || '').trim()
  );
}

export function isDeliverableCustomerEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@') || !clean.includes('.')) {
    return false;
  }
  // Lewati email placeholder internal kasir PoS / akun demo lokal
  if (
    clean.endsWith('@standupcomedy.id') ||
    clean.endsWith('.local') ||
    clean.endsWith('@example.com')
  ) {
    return false;
  }
  return true;
}

/**
 * Mengirimkan email E-Tiket PDF ber-QR Code ke alamat email pembeli.
 * @param {object} params
 * @returns {Promise<{ sent: boolean, skipped?: boolean, messageId?: string, reason?: string, error?: string }>}
 */
export async function sendOrderETicketEmail({
  noInvoice,
  toEmail,
  customerName = 'Penonton Stand-Up',
  eventInfo = null,
  totalBayar = 0,
  paymentMethod = 'QRIS',
  tickets = [],
  items = [],
}) {
  if (!isSmtpConfigured()) {
    return {
      sent: false,
      skipped: true,
      reason: 'SMTP belum dikonfigurasi pada environment server.',
    };
  }

  if (!isDeliverableCustomerEmail(toEmail)) {
    return {
      sent: false,
      skipped: true,
      reason: 'Alamat email bukan alamat penerima pelanggan yang valid.',
    };
  }

  try {
    const pdfBuffer = await generateOrderTicketPdfBuffer({
      noInvoice,
      customerName,
      customerEmail: toEmail,
      paymentMethod,
      totalBayar,
      eventInfo,
      tickets,
      items,
    });

    const host = String(process.env.SMTP_HOST).trim();
    const port = Number(process.env.SMTP_PORT) || 587;
    const secure =
      String(process.env.SMTP_SECURE || '').trim().toLowerCase() === 'true' ||
      port === 465;
    const user = String(process.env.SMTP_USER).trim();
    const pass = String(process.env.SMTP_PASS).trim();
    const from =
      String(process.env.SMTP_FROM || '').trim() ||
      `Tiket. Stand-Up Comedy <${user}>`;

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });

    const eventTitle = eventInfo?.namaAcara || 'Stand-Up Comedy Show';
    const ticketCodesHtml = (tickets || [])
      .map(
        (t) =>
          `<li style="margin:4px 0;font-family:monospace;font-size:14px;"><strong>${t.kode_tiket}</strong>${
            t.tierName ? ` (${t.tierName})` : ''
          }</li>`
      )
      .join('');
    const ticketCodesText = (tickets || [])
      .map((t) => `- ${t.kode_tiket}${t.tierName ? ` (${t.tierName})` : ''}`)
      .join('\n');

    const info = await transporter.sendMail({
      from,
      to: String(toEmail).trim(),
      subject: `E-Tiket Anda untuk ${eventTitle} (${noInvoice})`,
      text: [
        `Halo ${customerName},`,
        '',
        `Pembayaran Anda untuk ${eventTitle} telah berhasil diverifikasi (PAID).`,
        `No. Invoice: ${noInvoice}`,
        `Metode: ${String(paymentMethod || 'QRIS').toUpperCase()}`,
        `Total Pembayaran: Rp ${formatAngka(totalBayar)}`,
        '',
        'Kode E-Tiket Anda:',
        ticketCodesText || '(Tidak ada item tiket)',
        '',
        'E-Tiket lengkap beserta QR Code terlampir dalam berkas PDF pada email ini.',
        'Tunjukkan QR Code tersebut kepada Petugas Gate saat memasuki lokasi acara.',
      ].join('\n'),
      html: `
        <div style="font-family:Arial,sans-serif;max-width:540px;margin:0 auto;color:#18181b;line-height:1.5;">
          <h2 style="margin:0 0 8px;color:#18181b;">Pembayaran Berhasil (LUNAS)</h2>
          <p style="margin:0 0 16px;color:#52525c;">Halo <strong>${customerName}</strong>, terima kasih telah memesan tiket <strong>${eventTitle}</strong>.</p>
          <div style="background:#fafafa;border:1px solid #e4e4e7;border-radius:10px;padding:14px;margin-bottom:16px;">
            <p style="margin:4px 0;"><strong>No. Invoice:</strong> ${noInvoice}</p>
            <p style="margin:4px 0;"><strong>Metode Pembayaran:</strong> ${String(paymentMethod || 'QRIS').toUpperCase()}</p>
            <p style="margin:4px 0;"><strong>Total Bayar:</strong> Rp ${formatAngka(totalBayar)}</p>
          </div>
          ${
            ticketCodesHtml
              ? `<p style="margin:0 0 6px;"><strong>Kode E-Tiket Anda:</strong></p><ul style="padding-left:18px;margin:0 0 16px;">${ticketCodesHtml}</ul>`
              : ''
          }
          <p style="margin:0;color:#52525c;font-size:13px;">
            Struk resmi dan E-Tiket ber-QR Code terlampir pada berkas PDF di email ini.
            Tunjukkan QR Code kepada Petugas Gate saat tiba di lokasi acara.
          </p>
        </div>
      `,
      attachments: [
        {
          filename: `E-Tiket-${noInvoice}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return {
      sent: true,
      messageId: info?.messageId || null,
    };
  } catch (err) {
    console.warn(`[MAILER] Gagal mengirim email e-tiket untuk ${noInvoice}:`, err.message);
    return {
      sent: false,
      error: err.message,
    };
  }
}
