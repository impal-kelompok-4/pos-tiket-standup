/**
 * @jest-environment node
 */
/**
 * ============================================================================
 * MODUL          : Unit Test Payment Webhook & Penerbitan E-Tiket (PaymentWebhook.test.js)
 * REFERENSI      : DPPL-01 CLS-11 / Use Case #4 / SKPL KF-05, KF-06
 * DESKRIPSI      : Pengujian komprehensif untuk PaymentController webhook
 *                  (PENDING -> PAID menerbitkan TIKET_ITEM idempoten,
 *                   PENDING -> EXPIRED/FAILED mengembalikan kuota & stok),
 *                  model helpers, dan route handler /api/payments/webhook.
 * ============================================================================
 */

import pool from '@/config/db';
import { PaymentController } from '@/controllers/PaymentController';
import { Transaksi } from '@/models/Transaksi';
import { TransaksiDetail } from '@/models/TransaksiDetail';
import { TiketItem } from '@/models/TiketItem';
import { Tiket } from '@/models/Tiket';
import { Addon } from '@/models/Addon';
import { Promo } from '@/models/Promo';
import {
  GET as getPaymentWebhook,
  POST as postPaymentWebhook,
} from '@/app/api/payments/webhook/route';
import { GET as getTransactions } from '@/app/api/transactions/route';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
}));

describe('Payment Webhook & Penerbitan E-Tiket Online (KF-05, KF-06)', () => {
  const originalWebhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;

  afterEach(() => {
    jest.clearAllMocks();
    if (originalWebhookSecret === undefined) {
      delete process.env.PAYMENT_WEBHOOK_SECRET;
    } else {
      process.env.PAYMENT_WEBHOOK_SECRET = originalWebhookSecret;
    }
  });

  describe('1. Model Helpers (findByInvoice & Restore Kuota/Stok)', () => {
    it('TiketItem.findByInvoice mengambil e-tiket berdasarkan nomor invoice', async () => {
      pool.execute.mockResolvedValueOnce([
        [
          {
            kode_tiket: 'TKT-AAA11111',
            id_detail: 10,
            qr_code_hash: 'QRHASH-111',
            status_kehadiran: 'Belum Hadir',
            waktu_checkin: null,
          },
        ],
      ]);

      const items = await TiketItem.findByInvoice('INV-100');
      expect(items).toHaveLength(1);
      expect(items[0]).toBeInstanceOf(TiketItem);
      expect(items[0].kode_tiket).toBe('TKT-AAA11111');
      expect(pool.execute).toHaveBeenCalledWith(
        expect.stringContaining('JOIN TRANSAKSI_DETAIL td ON ti.id_detail = td.id_detail'),
        ['INV-100']
      );
    });

    it('Tiket.incrementQuota, Addon.incrementStok, dan Promo.incrementKuota mengembalikan kuota', async () => {
      pool.execute
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);

      expect(await Tiket.incrementQuota(2, 3)).toBe(true);
      expect(pool.execute).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('sisa_kuota = sisa_kuota + ?'),
        [3, 2]
      );

      expect(await Addon.incrementStok(1, 2)).toBe(true);
      expect(pool.execute).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('stok = stok + ?'),
        [2, 1]
      );

      expect(await Promo.incrementKuota('KETAWA10')).toBe(true);
      expect(pool.execute).toHaveBeenNthCalledWith(
        3,
        expect.stringContaining('kuota_promo = kuota_promo + 1'),
        ['KETAWA10']
      );
    });
  });

  describe('2. PaymentController Webhook Business Logic', () => {
    it('PENDING -> PAID memperbarui status dan menerbitkan TIKET_ITEM sesuai kuantitas tiket (mengabaikan add-on)', async () => {
      const mockTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-2026-001', new Date(), null, null, 'Andi', 'andi@mail.com', '0812', 'QRIS', 'PENDING', 167000, 0)
        ),
        updateStatus: jest.fn().mockResolvedValue(true),
      };
      const mockDetail = {
        findByInvoice: jest.fn().mockResolvedValue([
          new TransaksiDetail(11, 'INV-2026-001', 2, null, 2, 150000),
          new TransaksiDetail(12, 'INV-2026-001', null, 1, 1, 15000),
        ]),
      };
      const mockTiketItem = {
        findByInvoice: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(async (data) => new TiketItem(data.kode_tiket, data.id_detail, data.qr_code_hash, data.status_kehadiran, data.waktu_checkin)),
      };

      const ctrl = new PaymentController(mockTrx, mockDetail, mockTiketItem);
      const res = await ctrl.webhookNotification('INV-2026-001', 'PAID');

      expect(res.success).toBe(true);
      expect(res.status).toBe('PAID');
      expect(res.alreadyProcessed).toBe(false);
      expect(res.tickets).toHaveLength(2);
      expect(res.tickets[0].kode_tiket).toMatch(/^TKT-[A-Z0-9]{8}$/);
      expect(res.tickets[0].qr_code_hash).toMatch(/^QRHASH-[a-f0-9]{24}$/);
      expect(res.tickets[0].id_detail).toBe(11);
      expect(mockTrx.updateStatus).toHaveBeenCalledWith('INV-2026-001', 'PAID');
      expect(mockTiketItem.create).toHaveBeenCalledTimes(2);
    });

    it('PAID webhook bersifat idempoten: panggilan ulang tidak menduplikasi TIKET_ITEM', async () => {
      const existingTicket = new TiketItem('TKT-EXISTING1', 11, 'QRHASH-EXISTING-001', 'Belum Hadir', null);
      const mockTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-2026-002', new Date(), null, null, 'Budi', 'budi@mail.com', '0812', 'QRIS', 'PAID', 77000, 0)
        ),
        updateStatus: jest.fn().mockResolvedValue(true),
      };
      const mockDetail = { findByInvoice: jest.fn() };
      const mockTiketItem = {
        findByInvoice: jest.fn().mockResolvedValue([existingTicket]),
        create: jest.fn(),
      };

      const ctrl = new PaymentController(mockTrx, mockDetail, mockTiketItem);
      const res = await ctrl.webhookNotification('INV-2026-002', 'settlement');

      expect(res.success).toBe(true);
      expect(res.status).toBe('PAID');
      expect(res.alreadyProcessed).toBe(true);
      expect(res.tickets).toHaveLength(1);
      expect(res.tickets[0].kode_tiket).toBe('TKT-EXISTING1');
      expect(mockTrx.updateStatus).not.toHaveBeenCalled();
      expect(mockTiketItem.create).not.toHaveBeenCalled();
    });

    it('PENDING -> EXPIRED/FAILED memperbarui status menjadi EXPIRED dan mengembalikan kuota tiket, stok add-on, dan promo', async () => {
      const mockTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-2026-003', new Date(), null, 'KETAWA10', 'Citra', 'citra@mail.com', '0812', 'VA', 'PENDING', 157000, 0)
        ),
        updateStatus: jest.fn().mockResolvedValue(true),
      };
      const mockDetail = {
        findByInvoice: jest.fn().mockResolvedValue([
          new TransaksiDetail(21, 'INV-2026-003', 2, null, 2, 150000),
          new TransaksiDetail(22, 'INV-2026-003', null, 1, 1, 15000),
        ]),
      };
      const mockTicket = { incrementQuota: jest.fn().mockResolvedValue(true) };
      const mockAddon = { incrementStok: jest.fn().mockResolvedValue(true) };
      const mockPromo = { incrementKuota: jest.fn().mockResolvedValue(true) };

      const ctrl = new PaymentController(
        mockTrx,
        mockDetail,
        undefined,
        mockTicket,
        mockAddon,
        mockPromo
      );
      const res = await ctrl.webhookNotification('INV-2026-003', 'FAILED');

      expect(res.success).toBe(true);
      expect(res.status).toBe('EXPIRED');
      expect(res.restored).toBe(true);
      expect(mockTrx.updateStatus).toHaveBeenCalledWith('INV-2026-003', 'EXPIRED');
      expect(mockTicket.incrementQuota).toHaveBeenCalledWith(2, 2);
      expect(mockAddon.incrementStok).toHaveBeenCalledWith(1, 1);
      expect(mockPromo.incrementKuota).toHaveBeenCalledWith('KETAWA10');
    });

    it('menolak transisi konflik PAID -> EXPIRED dan EXPIRED -> PAID', async () => {
      const mockPaidTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-PAID', new Date(), null, null, 'Dewi', 'dewi@mail.com', '0812', 'QRIS', 'PAID', 77000, 0)
        ),
        updateStatus: jest.fn(),
      };
      const ctrl1 = new PaymentController(mockPaidTrx);
      const conflict1 = await ctrl1.webhookNotification('INV-PAID', 'EXPIRED');
      expect(conflict1.success).toBe(false);
      expect(conflict1.conflict).toBe(true);
      expect(mockPaidTrx.updateStatus).not.toHaveBeenCalled();

      const mockExpiredTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-EXP', new Date(), null, null, 'Eka', 'eka@mail.com', '0812', 'QRIS', 'EXPIRED', 77000, 0)
        ),
        updateStatus: jest.fn(),
      };
      const ctrl2 = new PaymentController(mockExpiredTrx);
      const conflict2 = await ctrl2.webhookNotification('INV-EXP', 'PAID');
      expect(conflict2.success).toBe(false);
      expect(conflict2.conflict).toBe(true);
      expect(mockExpiredTrx.updateStatus).not.toHaveBeenCalled();
    });
  });

  describe('3. API Route Handlers (/api/payments/webhook & /api/transactions?include_tickets=true)', () => {
    it('POST /api/payments/webhook menolak payload kosong (400), status invalid (400), dan invoice tidak ditemukan (404)', async () => {
      const reqMissing = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      expect((await postPaymentWebhook(reqMissing)).status).toBe(400);

      const reqInvalidStatus = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({ no_invoice: 'INV-1', status: 'UNKNOWN_STATUS' }),
      });
      expect((await postPaymentWebhook(reqInvalidStatus)).status).toBe(400);

      pool.execute.mockResolvedValueOnce([[]]); // findByInvoice -> not found
      const reqNotFound = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({ no_invoice: 'INV-MISSING', status: 'PAID' }),
      });
      expect((await postPaymentWebhook(reqNotFound)).status).toBe(404);
    });

    it('POST /api/payments/webhook memvalidasi x-webhook-secret jika PAYMENT_WEBHOOK_SECRET dikonfigurasi', async () => {
      process.env.PAYMENT_WEBHOOK_SECRET = 'rahasia-gateway-123';

      const reqUnauthorized = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        headers: { 'x-webhook-secret': 'salah' },
        body: JSON.stringify({ no_invoice: 'INV-SEC', status: 'PAID' }),
      });
      expect((await postPaymentWebhook(reqUnauthorized)).status).toBe(401);
    });

    it('POST /api/payments/webhook memproses callback settlement/PAID dan mengembalikan tiket terbit (200)', async () => {
      pool.execute
        .mockResolvedValueOnce([
          [
            {
              no_invoice: 'INV-WEB-001',
              waktu_transaksi: '2026-12-09 14:00:00',
              id_pengguna: null,
              kode_promo: null,
              nama_pemesan: 'Fajar',
              email_pemesan: 'fajar@mail.com',
              no_telp_pemesan: '08123',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PENDING',
              total_bayar: 77000,
              nominal_kembalian: 0,
            },
          ],
        ]) // Transaksi.findByInvoice
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // Transaksi.updateStatus
        .mockResolvedValueOnce([[]]) // TiketItem.findByInvoice (belum ada tiket)
        .mockResolvedValueOnce([
          [
            {
              id_detail: 55,
              no_invoice: 'INV-WEB-001',
              id_tiket: 2,
              id_addon: null,
              kuantitas: 1,
              subtotal: 75000,
            },
          ],
        ]) // TransaksiDetail.findByInvoice
        .mockResolvedValueOnce([{ affectedRows: 1 }]); // TiketItem.create

      const req = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({
          order_id: 'INV-WEB-001',
          transaction_status: 'settlement',
        }),
      });

      const res = await postPaymentWebhook(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.status).toBe('PAID');
      expect(json.data.tickets).toHaveLength(1);
      expect(json.data.tickets[0].qr_code_hash).toMatch(/^QRHASH-/);
    });

    it('GET /api/payments/webhook?invoice=... dan GET /api/transactions?invoice=...&include_tickets=true mengembalikan daftar e-tiket', async () => {
      const trxRow = [
        {
          no_invoice: 'INV-WEB-001',
          waktu_transaksi: '2026-12-09 14:00:00',
          status_transaksi: 'PAID',
          total_bayar: 77000,
        },
      ];
      const ticketRow = [
        {
          kode_tiket: 'TKT-WEB00001',
          id_detail: 55,
          qr_code_hash: 'QRHASH-WEB-001',
          status_kehadiran: 'Belum Hadir',
          waktu_checkin: null,
        },
      ];

      pool.execute
        .mockResolvedValueOnce([trxRow])
        .mockResolvedValueOnce([ticketRow]);

      const resWebhookGet = await getPaymentWebhook(
        new Request('http://localhost/api/payments/webhook?invoice=INV-WEB-001')
      );
      const jsonWebhookGet = await resWebhookGet.json();
      expect(resWebhookGet.status).toBe(200);
      expect(jsonWebhookGet.data.status_transaksi).toBe('PAID');
      expect(jsonWebhookGet.data.tickets).toHaveLength(1);
      expect(jsonWebhookGet.data.tickets[0].kode_tiket).toBe('TKT-WEB00001');

      pool.execute
        .mockResolvedValueOnce([trxRow])
        .mockResolvedValueOnce([ticketRow]);

      const resTrxGet = await getTransactions(
        new Request('http://localhost/api/transactions?invoice=INV-WEB-001&include_tickets=true')
      );
      const jsonTrxGet = await resTrxGet.json();
      expect(resTrxGet.status).toBe(200);
      expect(jsonTrxGet.data.tickets).toHaveLength(1);
      expect(jsonTrxGet.data.tickets[0].qr_code_hash).toBe('QRHASH-WEB-001');
    });

    it('Bug #1 Regression: panggilan konkuren PAID (webhook + sync_gateway) untuk 1 tiket + 1 add-on hanya menerbitkan 1 TIKET_ITEM', async () => {
      const storedTickets = [];
      let status = 'PENDING';
      const mockTrx = {
        findByInvoice: jest.fn(async () =>
          new Transaksi('INV-RACE-001', new Date(), null, null, 'Dimas', 'dimas@mail.com', '0812', 'QRIS', status, 92000, 0)
        ),
        updateStatus: jest.fn(async (_inv, next) => {
          status = next;
          return true;
        }),
      };
      const mockDetail = {
        findByInvoice: jest.fn(async () => [
          new TransaksiDetail(61, 'INV-RACE-001', 1, null, 1, 75000),
          new TransaksiDetail(62, 'INV-RACE-001', null, 1, 1, 15000),
        ]),
      };
      const mockTiketItem = {
        findByInvoice: jest.fn(async () => [...storedTickets]),
        create: jest.fn(async (data) => {
          await new Promise((r) => setTimeout(r, 15));
          const item = new TiketItem(data.kode_tiket, data.id_detail, data.qr_code_hash, data.status_kehadiran, data.waktu_checkin);
          storedTickets.push(item);
          return item;
        }),
      };

      const ctrlA = new PaymentController(mockTrx, mockDetail, mockTiketItem);
      const ctrlB = new PaymentController(mockTrx, mockDetail, mockTiketItem);

      const [resA, resB] = await Promise.all([
        ctrlA.webhookNotification('INV-RACE-001', 'settlement'),
        ctrlB.webhookNotification('INV-RACE-001', 'PAID'),
      ]);

      expect(resA.success).toBe(true);
      expect(resB.success).toBe(true);
      expect(mockTiketItem.create).toHaveBeenCalledTimes(1);
      expect(storedTickets).toHaveLength(1);
      expect(resA.tickets).toHaveLength(1);
      expect(resB.tickets).toHaveLength(1);
      expect(resA.tickets[0].kode_tiket).toBe(resB.tickets[0].kode_tiket);
    });

    it('Bug #1 Regression: ER_DUP_ENTRY lintas instance serverless ditangani idempoten tanpa duplikasi tiket', async () => {
      const existing = new TiketItem('TKT-ALREADY1', 71, 'QRHASH-ALREADY1', 'Belum Hadir', null);
      const mockTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-DUP-001', new Date(), null, null, 'Dimas', 'dimas@mail.com', '0812', 'QRIS', 'PENDING', 77000, 0)
        ),
        updateStatus: jest.fn().mockResolvedValue(true),
      };
      const mockDetail = {
        findByInvoice: jest.fn().mockResolvedValue([
          new TransaksiDetail(71, 'INV-DUP-001', 1, null, 1, 75000),
        ]),
      };
      const mockTiketItem = {
        findByInvoice: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([existing]),
        create: jest.fn().mockRejectedValueOnce(
          Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY', errno: 1062 })
        ),
      };

      const ctrl = new PaymentController(mockTrx, mockDetail, mockTiketItem);
      const res = await ctrl.webhookNotification('INV-DUP-001', 'PAID');
      expect(res.success).toBe(true);
      expect(res.tickets).toHaveLength(1);
      expect(res.tickets[0].kode_tiket).toBe('TKT-ALREADY1');
    });

    it('Bug #2 Regression: webhook cancel dari order_id lama diabaikan 200 OK dan webhook pending -M2 sukses 200 OK (bukan 409 Conflict)', async () => {
      const activeTrxRow = {
        no_invoice: 'INV-1797312387779-453',
        waktu_transaksi: '2026-12-15 12:00:00',
        id_pengguna: null,
        kode_promo: null,
        nama_pemesan: 'Dimas',
        email_pemesan: 'dimas@mail.com',
        no_telp_pemesan: '08123456789',
        metode_pembayaran: 'VA',
        status_transaksi: 'PENDING',
        total_bayar: 102000,
        nominal_kembalian: 0,
        midtrans_order_id: 'INV-1797312387779-453-M2',
      };

      // 1. Webhook cancel datang dari order lama (tanpa -M2)
      pool.execute.mockResolvedValueOnce([[activeTrxRow]]);
      const staleCancelReq = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({
          order_id: 'INV-1797312387779-453',
          transaction_status: 'cancel',
          status_code: '200',
          gross_amount: '102000.00',
        }),
      });
      const resCancel = await postPaymentWebhook(staleCancelReq);
      const jsonCancel = await resCancel.json();

      expect(resCancel.status).toBe(200);
      expect(jsonCancel.success).toBe(true);
      expect(jsonCancel.data.ignored).toBe(true);
      expect(jsonCancel.data.staleOrder).toBe(true);
      expect(jsonCancel.data.status).toBe('PENDING');
      expect(jsonCancel.data.restored).toBe(false);
      // Pastikan hanya 1 query SELECT, tidak ada UPDATE EXPIRED maupun restore kuota
      expect(pool.execute).toHaveBeenCalledTimes(1);

      // 2. Webhook pending datang untuk order pengganti (-M2) -> 200 OK, bukan 409 Conflict
      pool.execute
        .mockResolvedValueOnce([[activeTrxRow]]) // findByMidtransOrderId
        .mockResolvedValueOnce([[activeTrxRow]]) // findByInvoice
        .mockResolvedValueOnce([{ affectedRows: 1 }]); // updateStatus PENDING

      const pendingM2Req = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({
          order_id: 'INV-1797312387779-453-M2',
          transaction_status: 'pending',
          payment_type: 'bank_transfer',
          status_code: '201',
          gross_amount: '102000.00',
        }),
      });
      const resPending = await postPaymentWebhook(pendingM2Req);
      const jsonPending = await resPending.json();

      expect(resPending.status).toBe(200);
      expect(jsonPending.success).toBe(true);
      expect(jsonPending.data.status).toBe('PENDING');
    });
  });
});
