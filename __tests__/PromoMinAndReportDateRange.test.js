/**
 * @jest-environment node
 */
/**
 * ============================================================================
 * MODUL          : Unit Test Minimal Transaksi Promo (KF-04) & Date Range
 *                  Laporan Penjualan (ADM-04 / UC #12)
 *                  (__tests__/PromoMinAndReportDateRange.test.js)
 * ============================================================================
 */

import pool from '@/config/db';
import { Promo } from '@/models/Promo';
import { PromoController } from '@/controllers/PromoController';
import { TransactionController } from '@/controllers/TransactionController';
import { GET as getReportSummary } from '@/app/api/reports/summary/route';
import { GET as getTransactions } from '@/app/api/transactions/route';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
}));

describe('Minimal Transaksi Kode Promo (KF-04) & Date Range Laporan (ADM-04)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Validasi Minimal Transaksi Kode Promo (KF-04)', () => {
    it('PromoController.applyPromo menolak jika subtotal < min_transaksi dan menerima jika subtotal >= min_transaksi', async () => {
      const mockPromoModel = {
        validatePromo: jest.fn().mockResolvedValue(
          new Promo('HEMAT25', 25000, 10, '2027-12-31', 1, 150000)
        ),
      };
      const ctrl = new PromoController(mockPromoModel);

      const rejected = await ctrl.applyPromo('HEMAT25', 75000, 1);
      expect(rejected.valid).toBe(false);
      expect(rejected.discount).toBe(0);
      expect(rejected.message).toMatch(/Minimal transaksi.*150\.000/i);

      const accepted = await ctrl.applyPromo('HEMAT25', 150000, 1);
      expect(accepted.valid).toBe(true);
      expect(accepted.discount).toBe(25000);
      expect(accepted.promo.min_transaksi).toBe(150000);
    });

    it('TransactionController.applyPromo menolak voucher jika subtotal keranjang belum memenuhi min_transaksi', async () => {
      const mockTicket = {
        checkQuota: jest.fn().mockResolvedValue(true),
        findById: jest.fn().mockResolvedValue({ id: 1, tier: 'Regular', harga: 75000 }),
      };
      const mockPromo = {
        validatePromo: jest.fn().mockResolvedValue(
          new Promo('BIGDEAL', 30000, 5, '2027-12-31', 1, 200000)
        ),
      };

      const ctrl = new TransactionController(undefined, mockTicket, undefined, mockPromo);
      await ctrl.addItem(1, 2); // subtotal = 150.000 < 200.000

      const res = await ctrl.applyPromo('BIGDEAL', 1);
      expect(res.valid).toBe(false);
      expect(res.message).toMatch(/Minimal transaksi.*200\.000/i);
    });
  });

  describe('2. Filter Rentang Tanggal (Date Range) Laporan & Transaksi (ADM-04)', () => {
    it('GET /api/reports/summary meneruskan startDate & endDate ke query agregasi MySQL', async () => {
      pool.execute
        .mockResolvedValueOnce([[{ totalRevenue: 300000, totalTransactions: 2 }]])
        .mockResolvedValueOnce([[{ totalTicketsSold: 4 }]])
        .mockResolvedValueOnce([[{ tanggal: '2026-12-10', omzet: 300000, jumlah_transaksi: 2 }]])
        .mockResolvedValueOnce([[{ addonRevenue: 30000 }]]);

      const res = await getReportSummary(
        new Request(
          'http://localhost/api/reports/summary?eventId=1&startDate=2026-12-01&endDate=2026-12-31'
        )
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.totalRevenue).toBe(300000);
      expect(pool.execute).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('DATE(t.waktu_transaksi) >= ?'),
        [1, 1, '2026-12-01', '2026-12-31']
      );
    });

    it('GET /api/transactions meneruskan startDate & endDate ke query riwayat transaksi', async () => {
      pool.execute.mockResolvedValueOnce([
        [
          {
            no_invoice: 'INV-RANGE-1',
            waktu_transaksi: '2026-12-10 10:00:00',
            status_transaksi: 'PAID',
            total_bayar: 77000,
          },
        ],
      ]);

      const res = await getTransactions(
        new Request(
          'http://localhost/api/transactions?startDate=2026-12-01&endDate=2026-12-15'
        )
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data).toHaveLength(1);
      expect(pool.execute).toHaveBeenCalledWith(
        expect.stringContaining('DATE(waktu_transaksi) >= ?'),
        ['2026-12-01', '2026-12-15']
      );
    });
  });
});
