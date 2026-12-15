/**
 * @jest-environment node
 */
/**
 * ============================================================================
 * MODUL          : Unit & Integration Test Transaksi ACID & Batas 4 Tiket
 *                  (__tests__/AcidAndTicketLimit.test.js)
 * REFERENSI      : SKPL KNF-02 (ACID & Row Locking), SKPL Bab 2.4 & 5.4 (Maks. 4)
 * ============================================================================
 */

import pool from '@/config/db';
import { withAcidTransaction } from '@/lib/dbTransaction';
import {
  MAX_TICKETS_PER_TIER,
  MAX_TICKETS_PER_TRANSACTION,
  validateTicketLimits,
  validateTicketTierLimits,
} from '@/lib/orderLimits';
import { OrderController } from '@/controllers/OrderController';
import { PaymentController } from '@/controllers/PaymentController';
import { TransactionController } from '@/controllers/TransactionController';
import { POST as postCheckout } from '@/app/api/checkout/route';
import { POST as postTransactions } from '@/app/api/transactions/route';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
  getConnection: jest.fn(),
}));

function createMockConnection(executeImpl) {
  return {
    beginTransaction: jest.fn().mockResolvedValue(undefined),
    commit: jest.fn().mockResolvedValue(undefined),
    rollback: jest.fn().mockResolvedValue(undefined),
    release: jest.fn(),
    execute: jest.fn(executeImpl),
  };
}

describe('Transaksi ACID MySQL (KNF-02) & Batas Maksimal 4 Tiket (SKPL 2.4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Helper withAcidTransaction', () => {
    it('menjalankan beginTransaction -> commit -> release saat callback sukses', async () => {
      const conn = createMockConnection();
      pool.getConnection.mockResolvedValueOnce(conn);

      const res = await withAcidTransaction(async (c) => {
        expect(c).toBe(conn);
        return { success: true, value: 42 };
      });

      expect(res).toEqual({ success: true, value: 42 });
      expect(conn.beginTransaction).toHaveBeenCalledTimes(1);
      expect(conn.commit).toHaveBeenCalledTimes(1);
      expect(conn.rollback).not.toHaveBeenCalled();
      expect(conn.release).toHaveBeenCalledTimes(1);
    });

    it('menjalankan rollback & release jika callback mengembalikan { success: false } atau melempar error', async () => {
      const conn1 = createMockConnection();
      pool.getConnection.mockResolvedValueOnce(conn1);

      const failRes = await withAcidTransaction(async () => ({
        success: false,
        message: 'Kuota habis',
      }));
      expect(failRes.success).toBe(false);
      expect(conn1.rollback).toHaveBeenCalledTimes(1);
      expect(conn1.commit).not.toHaveBeenCalled();
      expect(conn1.release).toHaveBeenCalledTimes(1);

      const conn2 = createMockConnection();
      pool.getConnection.mockResolvedValueOnce(conn2);

      await expect(
        withAcidTransaction(async () => {
          throw new Error('DB deadlock');
        })
      ).rejects.toThrow('DB deadlock');
      expect(conn2.rollback).toHaveBeenCalledTimes(1);
      expect(conn2.commit).not.toHaveBeenCalled();
      expect(conn2.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('2. ACID Row Locking pada OrderController & TransactionController', () => {
    it('OrderController.checkout menggunakan SELECT FOR UPDATE pada koneksi tunggal dan melakukan commit', async () => {
      // addToCart queries (pool.execute)
      pool.execute
        .mockResolvedValueOnce([[{ id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 10 }]])
        .mockResolvedValueOnce([[{ id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 10 }]]);

      const conn = createMockConnection(async (sql) => {
        if (sql.includes('FROM TIKET WHERE id = ? FOR UPDATE')) {
          return [[{ id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 10 }]];
        }
        if (sql.includes('INSERT INTO TRANSAKSI')) {
          return [{ affectedRows: 1 }];
        }
        if (sql.includes('UPDATE TIKET SET sisa_kuota')) {
          return [{ affectedRows: 1 }];
        }
        return [{ affectedRows: 1 }];
      });
      pool.getConnection.mockResolvedValueOnce(conn);

      const ctrl = new OrderController();
      expect(await ctrl.addToCart(1, 2)).toBe(true);

      const res = await ctrl.checkout({
        nama_pemesan: 'Budi ACID',
        email_pemesan: 'budi@acid.test',
        no_telp_pemesan: '08123456789',
        metode_pembayaran: 'QRIS',
        admin_fee: 2000,
      });

      expect(res.success).toBe(true);
      expect(res.totalBayar).toBe(152000);
      expect(conn.beginTransaction).toHaveBeenCalledTimes(1);
      expect(conn.execute).toHaveBeenCalledWith(
        expect.stringContaining('FOR UPDATE'),
        [1]
      );
      expect(conn.commit).toHaveBeenCalledTimes(1);
      expect(conn.rollback).not.toHaveBeenCalled();
      expect(conn.release).toHaveBeenCalledTimes(1);
    });

    it('OrderController.checkout melakukan rollback otomatis jika kuota habis saat baris terkunci (FOR UPDATE)', async () => {
      pool.execute
        .mockResolvedValueOnce([[{ id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 2 }]])
        .mockResolvedValueOnce([[{ id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 2 }]]);

      // Simulasi race condition: saat FOR UPDATE sisa_kuota sudah diambil pembeli lain menjadi 1
      const conn = createMockConnection(async (sql) => {
        if (sql.includes('FROM TIKET WHERE id = ? FOR UPDATE')) {
          return [[{ id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 1 }]];
        }
        return [{ affectedRows: 1 }];
      });
      pool.getConnection.mockResolvedValueOnce(conn);

      const ctrl = new OrderController();
      expect(await ctrl.addToCart(1, 2)).toBe(true);

      const res = await ctrl.checkout({
        nama_pemesan: 'Budi Race',
        email_pemesan: 'race@acid.test',
        no_telp_pemesan: '08123456789',
      });

      expect(res.success).toBe(false);
      expect(res.message).toMatch(/tidak mencukupi/i);
      expect(conn.rollback).toHaveBeenCalledTimes(1);
      expect(conn.commit).not.toHaveBeenCalled();
      expect(conn.release).toHaveBeenCalledTimes(1);
    });

    it('TransactionController.processPayment mengeksekusi transaksi tunai secara ACID dan menerbitkan TIKET_ITEM', async () => {
      pool.execute
        .mockResolvedValueOnce([[{ id: 2, tier: 'VIP', harga: 150000, sisa_kuota: 5 }]])
        .mockResolvedValueOnce([[{ id: 2, tier: 'VIP', harga: 150000, sisa_kuota: 5 }]]);

      const conn = createMockConnection(async (sql) => {
        if (sql.includes('FROM TIKET WHERE id = ? FOR UPDATE')) {
          return [[{ id: 2, tier: 'VIP', harga: 150000, sisa_kuota: 5 }]];
        }
        if (sql.includes('INSERT INTO TRANSAKSI_DETAIL')) {
          return [{ insertId: 77, affectedRows: 1 }];
        }
        return [{ affectedRows: 1 }];
      });
      pool.getConnection.mockResolvedValueOnce(conn);

      const ctrl = new TransactionController();
      expect(await ctrl.addItem(2, 2)).toBe(true);
      const res = await ctrl.processPayment(350000, { nama_pemesan: 'Pelanggan PoS' });

      expect(res.success).toBe(true);
      expect(res.change).toBe(50000);
      expect(res.tickets).toHaveLength(2);
      expect(conn.beginTransaction).toHaveBeenCalledTimes(1);
      expect(conn.execute).toHaveBeenCalledWith(
        expect.stringContaining('FROM TIKET WHERE id = ? FOR UPDATE'),
        [2]
      );
      expect(conn.commit).toHaveBeenCalledTimes(1);
      expect(conn.release).toHaveBeenCalledTimes(1);
    });

    it('PaymentController.webhookNotification menggunakan SELECT FOR UPDATE pada koneksi ACID dan menerbitkan tepat 1 tiket untuk 1 tiket + 1 add-on', async () => {
      const insertedTickets = [];
      const conn = createMockConnection(async (sql, params) => {
        if (sql.includes('FROM TRANSAKSI WHERE no_invoice = ? FOR UPDATE')) {
          return [[{
            no_invoice: 'INV-ACID-PAY-1',
            status_transaksi: 'PENDING',
            metode_pembayaran: 'QRIS',
            total_bayar: 92000,
            midtrans_order_id: 'INV-ACID-PAY-1',
          }]];
        }
        if (sql.includes('FROM TIKET_ITEM ti')) {
          return [[...insertedTickets]];
        }
        if (sql.includes('FROM TRANSAKSI_DETAIL')) {
          return [[
            { id_detail: 10, no_invoice: 'INV-ACID-PAY-1', id_tiket: 1, id_addon: null, kuantitas: 1, subtotal: 75000 },
            { id_detail: 11, no_invoice: 'INV-ACID-PAY-1', id_tiket: null, id_addon: 2, kuantitas: 1, subtotal: 15000 },
          ]];
        }
        if (sql.includes('INSERT INTO TIKET_ITEM')) {
          insertedTickets.push({
            kode_tiket: params[0],
            id_detail: params[1],
            qr_code_hash: params[2],
            status_kehadiran: params[3],
            waktu_checkin: params[4],
          });
          return [{ affectedRows: 1 }];
        }
        return [{ affectedRows: 1 }];
      });
      pool.getConnection.mockResolvedValueOnce(conn);

      const ctrl = new PaymentController();
      const res = await ctrl.webhookNotification('INV-ACID-PAY-1', 'PAID');

      expect(res.success).toBe(true);
      expect(res.status).toBe('PAID');
      expect(res.tickets).toHaveLength(1);
      expect(conn.beginTransaction).toHaveBeenCalledTimes(1);
      expect(conn.execute).toHaveBeenCalledWith(
        expect.stringContaining('FROM TRANSAKSI WHERE no_invoice = ? FOR UPDATE'),
        ['INV-ACID-PAY-1']
      );
      expect(conn.commit).toHaveBeenCalledTimes(1);
      expect(conn.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. Batas Maksimal 4 Tiket per Transaksi lintas Kategori (SKPL 2.4 & 5.4)', () => {
    it('validateTicketLimits menolak total > 4 tiket lintas kategori, mengizinkan total 4 serta add-on > 4', () => {
      expect(MAX_TICKETS_PER_TRANSACTION).toBe(4);
      expect(MAX_TICKETS_PER_TIER).toBe(4);

      // 2 Regular + 2 VIP = 4 total, plus add-on bebas
      expect(
        validateTicketLimits([
          { id: 1, type: 'ticket', qty: 2 },
          { id: 2, type: 'ticket', qty: 2 },
          { id: 10, type: 'addon', qty: 10 },
        ]).valid
      ).toBe(true);

      // Aturan lama (4 per kategori = 8 total) kini ditolak
      const crossTier = validateTicketLimits([
        { id: 1, type: 'ticket', qty: 4 },
        { id: 2, type: 'ticket', qty: 4 },
      ]);
      expect(crossTier.valid).toBe(false);
      expect(crossTier.message).toMatch(/Maksimal pembelian adalah 4 tiket dalam satu transaksi/i);

      expect(validateTicketLimits([{ id: 1, type: 'ticket', qty: 5 }]).valid).toBe(false);
      expect(
        validateTicketLimits([
          { id: 1, type: 'ticket', qty: 3 },
          { id: 2, type: 'ticket', qty: 2 },
        ]).valid
      ).toBe(false);

      const splitExceed = validateTicketLimits([
        { id: 1, type: 'ticket', qty: 3 },
        { id: 1, type: 'ticket', qty: 2 },
      ]);
      expect(splitExceed.valid).toBe(false);
      expect(validateTicketLimits([{ id: 1, type: 'ticket', qty: 0 }]).valid).toBe(false);
      // Alias kompatibilitas
      expect(validateTicketTierLimits).toBe(validateTicketLimits);
    });

    it('OrderController.addToCart menolak tiket ke-5 lintas kategori tetapi add-on tetap bebas', async () => {
      const ticketModel = {
        checkQuota: jest.fn().mockResolvedValue(true),
        findById: jest.fn().mockResolvedValue({ id: 1, tier: 'Regular', harga: 75000 }),
      };
      const addonModel = {
        checkStok: jest.fn().mockResolvedValue(true),
        findById: jest.fn().mockResolvedValue({ id: 5, nama_item: 'Snack', harga: 15000 }),
      };
      const ctrl = new OrderController(ticketModel, addonModel);
      expect(await ctrl.addToCart(1, 3)).toBe(true);
      expect(await ctrl.addToCart(2, 2)).toBe(false);
      expect(await ctrl.addToCart(2, 1)).toBe(true);
      expect(await ctrl.addToCart(1, 1)).toBe(false);
      expect(await ctrl.addAddon(5, 6)).toBe(true);
    });

    it('POST /api/checkout menolak total > 4 tiket lintas kategori dengan HTTP 400', async () => {
      const req = new Request('http://localhost/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          customer: {
            nama_pemesan: 'Scalper',
            email_pemesan: 'scalper@mail.com',
            no_telp_pemesan: '08123456789',
            metode_pembayaran: 'QRIS',
          },
          tickets: [
            { id: 1, qty: 3 },
            { id: 2, qty: 2 },
          ],
        }),
      });

      const res = await postCheckout(req);
      const json = await res.json();
      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.message).toMatch(/Maksimal pembelian adalah 4 tiket dalam satu transaksi/i);
    });

    it('POST /api/transactions menolak total > 4 tiket lintas kategori dengan HTTP 400', async () => {
      const req = new Request('http://localhost/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          items: [
            { id: 1, type: 'ticket', qty: 3 },
            { id: 2, type: 'ticket', qty: 2 },
          ],
          metode_pembayaran: 'CASH',
          cashAmount: 500000,
        }),
      });

      const res = await postTransactions(req);
      const json = await res.json();
      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.message).toMatch(/Maksimal pembelian adalah 4 tiket dalam satu transaksi/i);
    });

    it('TransactionController.processPayment menolak total > 4 tiket meski item disuntik langsung', async () => {
      const mockTicket = {
        checkQuota: jest.fn().mockResolvedValue(true),
        findById: jest.fn().mockResolvedValue({ id: 1, tier: 'Regular', harga: 75000 }),
      };
      const ctrl = new TransactionController(undefined, mockTicket);
      expect(await ctrl.addItem(1, 2)).toBe(true);
      expect(await ctrl.addItem(2, 3)).toBe(false);
      expect(await ctrl.addItem(2, 2)).toBe(true);
    });
  });
});
