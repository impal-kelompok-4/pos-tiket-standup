/**
 * @jest-environment node
 */
/**
 * ============================================================================
 * MODUL          : Unit Test Bcrypt (KNF-01) & SMTP E-Tiket PDF (KF-12)
 *                  (__tests__/BcryptAndEmailEticket.test.js)
 * ============================================================================
 */

import nodemailer from 'nodemailer';
import {
  hashPassword,
  verifyPassword,
  isPasswordHashed,
  BCRYPT_SALT_ROUNDS,
} from '@/models/Pengguna';
import { generateOrderTicketPdfBuffer } from '@/lib/ticketPdfServer';
import {
  isSmtpConfigured,
  isDeliverableCustomerEmail,
  sendOrderETicketEmail,
} from '@/lib/mailer';
import { PaymentController } from '@/controllers/PaymentController';
import { Transaksi } from '@/models/Transaksi';
import { TransaksiDetail } from '@/models/TransaksiDetail';
import { TiketItem } from '@/models/TiketItem';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

jest.mock('@/config/db', () => ({
  execute: jest.fn().mockResolvedValue([[]]),
}));

describe('Keamanan Bcrypt (KNF-01) & Pengiriman E-Tiket PDF via SMTP (KF-12)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('1. Enkripsi Kata Sandi Bcrypt (KNF-01)', () => {
    it('hashPassword menghasilkan hash bcrypt dengan salt factor >= 10 dan verifyPassword memvalidasinya', () => {
      expect(BCRYPT_SALT_ROUNDS).toBeGreaterThanOrEqual(10);
      const hashed = hashPassword('rahasiaKu123!');

      expect(hashed).toMatch(/^\$2[aby]\$10\$/);
      expect(isPasswordHashed(hashed)).toBe(true);
      expect(verifyPassword('rahasiaKu123!', hashed)).toBe(true);
      expect(verifyPassword('salahPassword', hashed)).toBe(false);
    });

    it('isPasswordHashed mengenali plaintext sebagai belum terenkripsi', () => {
      expect(isPasswordHashed('admin123')).toBe(false);
    });
  });

  describe('2. Generator PDF E-Tiket Server & Layanan SMTP Mailer (KF-12)', () => {
    it('generateOrderTicketPdfBuffer menghasilkan berkas PDF valid berisikan struk & tiket QR', async () => {
      const buf = await generateOrderTicketPdfBuffer({
        noInvoice: 'INV-PDF-001',
        customerName: 'Budi PDF',
        customerEmail: 'budi@gmail.com',
        paymentMethod: 'QRIS',
        totalBayar: 152000,
        eventInfo: {
          namaAcara: 'Ceritane Ruwet',
          tanggalAcara: '05/04/2027',
          jamMulai: '19.00',
          lokasi: 'Purwokerto',
        },
        tickets: [
          { kode_tiket: 'TKT-PDF00001', tierName: 'Regular' },
          { kode_tiket: 'TKT-PDF00002', tierName: 'VIP' },
        ],
      });

      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.length).toBeGreaterThan(1000);
      expect(buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('sendOrderETicketEmail melewati pengiriman dengan aman saat SMTP belum dikonfigurasi atau email placeholder', async () => {
      expect(isSmtpConfigured()).toBe(false);
      expect(isDeliverableCustomerEmail('kasir@standupcomedy.id')).toBe(false);
      expect(isDeliverableCustomerEmail('user_demo@tiket.local')).toBe(false);
      expect(isDeliverableCustomerEmail('pembeli@gmail.com')).toBe(true);

      const skipped = await sendOrderETicketEmail({
        noInvoice: 'INV-SKIP-1',
        toEmail: 'pembeli@gmail.com',
        tickets: [{ kode_tiket: 'TKT-11111111' }],
      });
      expect(skipped.sent).toBe(false);
      expect(skipped.skipped).toBe(true);
    });

    it('sendOrderETicketEmail mengirim email dengan lampiran PDF E-Tiket via nodemailer saat SMTP aktif', async () => {
      process.env.SMTP_HOST = 'smtp.test.local';
      process.env.SMTP_PORT = '587';
      process.env.SMTP_USER = 'sender@test.local';
      process.env.SMTP_PASS = 'secret-app-pass';

      const mockSendMail = jest.fn().mockResolvedValueOnce({ messageId: '<msg-123@test>' });
      nodemailer.createTransport.mockReturnValueOnce({ sendMail: mockSendMail });

      const res = await sendOrderETicketEmail({
        noInvoice: 'INV-MAIL-001',
        toEmail: 'penonton@gmail.com',
        customerName: 'Andi Mail',
        totalBayar: 77000,
        paymentMethod: 'QRIS',
        tickets: [{ kode_tiket: 'TKT-MAIL0001', tierName: 'Regular' }],
      });

      expect(res.sent).toBe(true);
      expect(res.messageId).toBe('<msg-123@test>');
      expect(mockSendMail).toHaveBeenCalledTimes(1);
      const sentPayload = mockSendMail.mock.calls[0][0];
      expect(sentPayload.to).toBe('penonton@gmail.com');
      expect(sentPayload.subject).toContain('INV-MAIL-001');
      expect(sentPayload.attachments).toHaveLength(1);
      expect(sentPayload.attachments[0].filename).toBe('E-Tiket-INV-MAIL-001.pdf');
      expect(Buffer.isBuffer(sentPayload.attachments[0].content)).toBe(true);
    });

    it('PaymentController.webhookNotification mengirim email E-Tiket otomatis 1 kali saat PENDING -> PAID dan bersifat fail-safe', async () => {
      process.env.SMTP_HOST = 'smtp.test.local';
      process.env.SMTP_PORT = '587';
      process.env.SMTP_USER = 'sender@test.local';
      process.env.SMTP_PASS = 'secret-app-pass';

      const mockSendMail = jest.fn().mockResolvedValue({ messageId: '<msg-hook-1@test>' });
      nodemailer.createTransport.mockReturnValue({ sendMail: mockSendMail });

      const mockTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-AUTO-MAIL', new Date(), null, null, 'Siti', 'siti@gmail.com', '0812', 'QRIS', 'PENDING', 77000, 0)
        ),
        updateStatus: jest.fn().mockResolvedValue(true),
      };
      const mockDetail = {
        findByInvoice: jest.fn().mockResolvedValue([
          new TransaksiDetail(101, 'INV-AUTO-MAIL', 1, null, 1, 75000),
        ]),
      };
      const mockTiketItem = {
        findByInvoice: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(async (d) => new TiketItem(d.kode_tiket, d.id_detail, d.qr_code_hash, d.status_kehadiran, null)),
      };

      const ctrl = new PaymentController(mockTrx, mockDetail, mockTiketItem);
      const res = await ctrl.webhookNotification('INV-AUTO-MAIL', 'PAID');

      expect(res.success).toBe(true);
      expect(res.status).toBe('PAID');
      expect(res.emailSent).toBe(true);
      expect(mockSendMail).toHaveBeenCalledTimes(1);
    });
  });
});
