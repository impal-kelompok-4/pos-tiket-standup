/**
 * @jest-environment node
 */
/**
 * ============================================================================
 * MODUL          : Unit & Integration Test Midtrans QRIS Sandbox
 *                  (__tests__/MidtransQris.test.js)
 * DESKRIPSI      : Menguji integrasi Midtrans Core API QRIS dinamis:
 *                  - src/lib/midtrans.js (chargeQris, getTransactionStatus,
 *                    cancelTransaction, verifySignatureKey SHA-512, mapMidtransStatus)
 *                  - PaymentController (initiatePayment Midtrans & fallback,
 *                    syncStatusWithMidtrans, cancelMidtransTransaction)
 *                  - API Routes (/api/payments/webhook SHA-512, /api/payments/cancel,
 *                    rollback otomatis saat Midtrans charge gagal pada /api/checkout
 *                    dan /api/transactions, serta sync_gateway=true)
 * ============================================================================
 */

import crypto from 'crypto';
import pool from '@/config/db';
import {
  chargeQris,
  chargeVirtualAccount,
  getTransactionStatus,
  cancelTransaction,
  verifySignatureKey,
  mapMidtransStatus,
  getMidtransMode,
  getMidtransVaSimulatorUrl,
  parseMidtransExpiryToIso,
} from '@/lib/midtrans';
import { PaymentController } from '@/controllers/PaymentController';
import { Transaksi } from '@/models/Transaksi';
import { TransaksiDetail } from '@/models/TransaksiDetail';
import { TiketItem } from '@/models/TiketItem';
import { POST as postPaymentWebhook } from '@/app/api/payments/webhook/route';
import { POST as postPaymentCancel } from '@/app/api/payments/cancel/route';
import { POST as postChangeMethod } from '@/app/api/payments/change-method/route';
import { GET as getTransactions } from '@/app/api/transactions/route';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
}));

describe('Integrasi Midtrans Core API QRIS Dinamis (Sandbox)', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-TESTKEY123';
    process.env.MIDTRANS_IS_PRODUCTION = 'false';
    process.env.MIDTRANS_QRIS_ACQUIRER = 'gopay';
    delete process.env.PAYMENT_WEBHOOK_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
  });

  describe('1. Library src/lib/midtrans.js', () => {
    it('chargeQris mengirim Basic Auth & payload QRIS ke Midtrans Sandbox dan mem-parsing qr_string + qrImageUrl', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          status_code: '201',
          status_message: 'QRIS transaction is created',
          transaction_id: 'mt-tx-999',
          order_id: 'INV-MT-001',
          gross_amount: '77000.00',
          transaction_status: 'pending',
          expiry_time: '2026-12-10 22:30:00',
          qr_string: '00020101021226620014ID.CO.GOPAY.WWW0118936009143123456',
          actions: [
            {
              name: 'generate-qr-code',
              method: 'GET',
              url: 'https://api.sandbox.midtrans.com/v2/qris/mt-tx-999/qr-code',
            },
          ],
        }),
      });

      const res = await chargeQris({
        orderId: 'INV-MT-001',
        grossAmount: 77000,
        customer: {
          nama_pemesan: 'Budi',
          email_pemesan: 'budi@mail.com',
          no_telp_pemesan: '08123456789',
        },
        expiryDurationMinutes: 30,
      });

      expect(getMidtransMode()).toBe('sandbox');
      expect(res.transactionId).toBe('mt-tx-999');
      expect(res.qrString).toContain('ID.CO.GOPAY');
      expect(res.qrImageUrl).toBe(
        'https://api.sandbox.midtrans.com/v2/qris/mt-tx-999/qr-code'
      );
      expect(res.expiryTimeIso).toBe('2026-12-10T22:30:00+07:00');
      expect(res.gatewayMode).toBe('sandbox');

      const [calledUrl, calledInit] = global.fetch.mock.calls[0];
      expect(calledUrl).toBe('https://api.sandbox.midtrans.com/v2/charge');
      expect(calledInit.method).toBe('POST');
      const expectedAuth = `Basic ${Buffer.from('SB-Mid-server-TESTKEY123:').toString('base64')}`;
      expect(calledInit.headers.Authorization).toBe(expectedAuth);
      const sentBody = JSON.parse(calledInit.body);
      expect(sentBody.payment_type).toBe('qris');
      expect(sentBody.transaction_details).toEqual({
        order_id: 'INV-MT-001',
        gross_amount: 77000,
      });
      expect(sentBody.qris).toEqual({ acquirer: 'gopay' });
      expect(sentBody.custom_expiry).toEqual({ expiry_duration: 30, unit: 'minute' });
    });

    it('chargeQris melempar error jelas jika Midtrans menolak dengan status_code 401/406', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status_code: '401',
          status_message: 'Access denied due to unauthorized transaction',
        }),
      });

      await expect(
        chargeQris({ orderId: 'INV-ERR-1', grossAmount: 50000 })
      ).rejects.toThrow(/Midtrans charge QRIS gagal \(401\)/);
    });

    it('verifySignatureKey memvalidasi SHA-512 resmi Midtrans dan menolak signature palsu', () => {
      const validSig = crypto
        .createHash('sha512')
        .update('INV-SIG-120077000.00SB-Mid-server-TESTKEY123')
        .digest('hex');

      expect(
        verifySignatureKey({
          orderId: 'INV-SIG-1',
          statusCode: '200',
          grossAmount: '77000.00',
          signatureKey: validSig,
        })
      ).toBe(true);

      expect(
        verifySignatureKey({
          orderId: 'INV-SIG-1',
          statusCode: '200',
          grossAmount: '99999.00',
          signatureKey: validSig,
        })
      ).toBe(false);
    });

    it('mapMidtransStatus menangani settlement, capture + fraud_status, expire, cancel, dan pending', () => {
      expect(mapMidtransStatus('settlement')).toBe('PAID');
      expect(mapMidtransStatus('capture', 'accept')).toBe('PAID');
      expect(mapMidtransStatus('capture', 'challenge')).toBe('PENDING');
      expect(mapMidtransStatus('capture', 'deny')).toBe('EXPIRED');
      expect(mapMidtransStatus('expire')).toBe('EXPIRED');
      expect(mapMidtransStatus('cancel')).toBe('EXPIRED');
      expect(mapMidtransStatus('pending')).toBe('PENDING');
    });

    it('parseMidtransExpiryToIso mempertahankan waktu WIB (+07:00) untuk string maupun Date dari MySQL DATETIME', () => {
      expect(parseMidtransExpiryToIso('2026-12-15 14:02:00')).toBe('2026-12-15T14:02:00+07:00');
      const mysqlDatetimeAsDate = new Date(2026, 11, 15, 14, 2, 0);
      expect(parseMidtransExpiryToIso(mysqlDatetimeAsDate)).toBe('2026-12-15T14:02:00+07:00');
    });

    it('getTransactionStatus dan cancelTransaction berkomunikasi dengan endpoint v2 Midtrans', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            status_code: '200',
            order_id: 'TRX-1',
            transaction_status: 'settlement',
            fraud_status: 'accept',
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            status_code: '200',
            order_id: 'TRX-2',
            transaction_status: 'cancel',
          }),
        });

      const statusRes = await getTransactionStatus('TRX-1');
      expect(statusRes.found).toBe(true);
      expect(statusRes.transactionStatus).toBe('settlement');

      const cancelRes = await cancelTransaction('TRX-2');
      expect(cancelRes.ok).toBe(true);
      expect(cancelRes.transactionStatus).toBe('cancel');
    });

    it('chargeVirtualAccount mengirim payload bank_transfer (BCA/BNI/BRI) dan mem-parsing va_number', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          status_code: '201',
          transaction_id: 'mt-va-001',
          order_id: 'INV-VA-001',
          gross_amount: '77000.00',
          transaction_status: 'pending',
          expiry_time: '2026-12-11 09:30:00',
          va_numbers: [{ bank: 'bni', va_number: '9881234567890123' }],
        }),
      });

      const res = await chargeVirtualAccount({
        orderId: 'INV-VA-001',
        grossAmount: 77000,
        bank: 'bni',
        expiryDurationMinutes: 15,
      });

      expect(res.transactionId).toBe('mt-va-001');
      expect(res.vaBank).toBe('bni');
      expect(res.vaNumber).toBe('9881234567890123');
      expect(res.gatewayMode).toBe('sandbox');
      expect(getMidtransVaSimulatorUrl('bni')).toBe(
        'https://simulator.sandbox.midtrans.com/bni/va/index'
      );

      const [, calledInit] = global.fetch.mock.calls[0];
      const sentBody = JSON.parse(calledInit.body);
      expect(sentBody.payment_type).toBe('bank_transfer');
      expect(sentBody.bank_transfer).toEqual({ bank: 'bni' });
      expect(sentBody.custom_expiry).toEqual({ expiry_duration: 15, unit: 'minute' });
    });
  });

  describe('2. PaymentController dengan Midtrans Sandbox', () => {
    it('initiatePayment memanggil Midtrans dan menyimpan metadata QR ke model Transaksi', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          status_code: '201',
          transaction_id: 'tx-ctrl-1',
          order_id: 'TRX-POS-1',
          gross_amount: '75000.00',
          transaction_status: 'pending',
          expiry_time: '2026-12-10 22:15:00',
          qr_string: '000201010212QRIS-CTRL-1',
          actions: [
            {
              name: 'generate-qr-code',
              url: 'https://api.sandbox.midtrans.com/v2/qris/tx-ctrl-1/qr-code',
            },
          ],
        }),
      });

      const mockTrx = {
        updatePaymentGatewayData: jest.fn().mockResolvedValue(true),
      };
      const ctrl = new PaymentController(mockTrx);
      const res = await ctrl.initiatePayment('TRX-POS-1', 'QRIS', {
        grossAmount: 75000,
        expiryDurationMinutes: 15,
      });

      expect(res.gatewayMode).toBe('sandbox');
      expect(res.qrString).toBe('000201010212QRIS-CTRL-1');
      expect(res.qrImageUrl).toBe(
        'https://api.sandbox.midtrans.com/v2/qris/tx-ctrl-1/qr-code'
      );
      expect(mockTrx.updatePaymentGatewayData).toHaveBeenCalledWith(
        'TRX-POS-1',
        expect.objectContaining({
          midtrans_transaction_id: 'tx-ctrl-1',
          payment_qr_string: '000201010212QRIS-CTRL-1',
          payment_expires_at: '2026-12-10 22:15:00',
        })
      );
    });

    it('initiatePayment untuk metode VA memanggil Midtrans bank_transfer dan menyimpan va_number ke Transaksi', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          status_code: '201',
          transaction_id: 'tx-va-1',
          order_id: 'INV-VA-CTRL-1',
          gross_amount: '77000.00',
          transaction_status: 'pending',
          expiry_time: '2026-12-11 09:30:00',
          va_numbers: [{ bank: 'bca', va_number: '11223344556677' }],
        }),
      });

      const mockTrx = {
        updatePaymentGatewayData: jest.fn().mockResolvedValue(true),
      };
      const ctrl = new PaymentController(mockTrx);
      const res = await ctrl.initiatePayment('INV-VA-CTRL-1', 'VA', {
        grossAmount: 77000,
        vaBank: 'bca',
        expiryDurationMinutes: 15,
      });

      expect(res.gatewayMode).toBe('sandbox');
      expect(res.method).toBe('VA');
      expect(res.vaBank).toBe('bca');
      expect(res.vaNumber).toBe('11223344556677');
      expect(mockTrx.updatePaymentGatewayData).toHaveBeenCalledWith(
        'INV-VA-CTRL-1',
        expect.objectContaining({
          midtrans_transaction_id: 'tx-va-1',
          payment_va_number: '11223344556677',
          payment_va_bank: 'bca',
        })
      );
    });

    it('syncStatusWithMidtrans otomatis menerbitkan TIKET_ITEM saat Midtrans melaporkan settlement', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status_code: '200',
          order_id: 'INV-SYNC-1',
          transaction_status: 'settlement',
        }),
      });

      const mockTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('INV-SYNC-1', new Date(), null, null, 'Siti', 'siti@mail.com', '0812', 'QRIS', 'PENDING', 77000, 0)
        ),
        updateStatus: jest.fn().mockResolvedValue(true),
      };
      const mockDetail = {
        findByInvoice: jest.fn().mockResolvedValue([
          new TransaksiDetail(31, 'INV-SYNC-1', 1, null, 1, 75000),
        ]),
      };
      const mockTiketItem = {
        findByInvoice: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(async (d) => new TiketItem(d.kode_tiket, d.id_detail, d.qr_code_hash, d.status_kehadiran, null)),
      };

      const ctrl = new PaymentController(mockTrx, mockDetail, mockTiketItem);
      const syncRes = await ctrl.syncStatusWithMidtrans('INV-SYNC-1');

      expect(syncRes.synced).toBe(true);
      expect(syncRes.transitioned).toBe(true);
      expect(syncRes.status).toBe('PAID');
      expect(mockTrx.updateStatus).toHaveBeenCalledWith('INV-SYNC-1', 'PAID');
      expect(mockTiketItem.create).toHaveBeenCalledTimes(1);
    });

    it('cancelMidtransTransaction mencegah pembatalan jika pembeli ternyata sudah settlement di Midtrans', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 412,
          json: async () => ({
            status_code: '412',
            status_message: 'Merchant cannot modify the status of the transaction',
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            status_code: '200',
            order_id: 'TRX-RACE-1',
            transaction_status: 'settlement',
          }),
        });

      const mockTrx = {
        findByInvoice: jest.fn().mockResolvedValue(
          new Transaksi('TRX-RACE-1', new Date(), null, null, 'Kasir', 'k@mail.com', '0812', 'QRIS', 'PENDING', 75000, 0)
        ),
        updateStatus: jest.fn().mockResolvedValue(true),
      };
      const mockDetail = {
        findByInvoice: jest.fn().mockResolvedValue([
          new TransaksiDetail(41, 'TRX-RACE-1', 1, null, 1, 75000),
        ]),
      };
      const mockTiketItem = {
        findByInvoice: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue(true),
      };

      const ctrl = new PaymentController(mockTrx, mockDetail, mockTiketItem);
      const res = await ctrl.cancelMidtransTransaction('TRX-RACE-1');

      expect(res.success).toBe(false);
      expect(res.alreadyPaid).toBe(true);
      expect(res.status).toBe('PAID');
      expect(res.tickets).toHaveLength(1);
      expect(mockTrx.updateStatus).toHaveBeenCalledWith('TRX-RACE-1', 'PAID');
    });
  });

  describe('3. API Routes (Webhook SHA-512, Cancel, & Active Sync)', () => {
    it('POST /api/payments/webhook menolak signature Midtrans palsu (401) dan menerima signature valid (200)', async () => {
      const badReq = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({
          order_id: 'INV-WH-1',
          status_code: '200',
          gross_amount: '77000.00',
          transaction_status: 'settlement',
          signature_key: 'deadbeef',
        }),
      });
      expect((await postPaymentWebhook(badReq)).status).toBe(401);

      const validSig = crypto
        .createHash('sha512')
        .update('INV-WH-120077000.00SB-Mid-server-TESTKEY123')
        .digest('hex');

      pool.execute
        .mockResolvedValueOnce([
          [
            {
              no_invoice: 'INV-WH-1',
              waktu_transaksi: '2026-12-10 21:00:00',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PENDING',
              total_bayar: 77000,
              nominal_kembalian: 0,
            },
          ],
        ])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([
          [
            {
              id_detail: 71,
              no_invoice: 'INV-WH-1',
              id_tiket: 1,
              id_addon: null,
              kuantitas: 1,
              subtotal: 75000,
            },
          ],
        ])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);

      const goodReq = new Request('http://localhost/api/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({
          order_id: 'INV-WH-1',
          status_code: '200',
          gross_amount: '77000.00',
          transaction_status: 'settlement',
          signature_key: validSig,
        }),
      });

      const res = await postPaymentWebhook(goodReq);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.status).toBe('PAID');
      expect(json.data.tickets).toHaveLength(1);
    });

    it('POST /api/payments/cancel membatalkan transaksi PENDING ke Midtrans dan mengembalikan kuota', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status_code: '200',
          order_id: 'TRX-CAN-1',
          transaction_status: 'cancel',
        }),
      });

      pool.execute
        .mockResolvedValueOnce([
          [
            {
              no_invoice: 'TRX-CAN-1',
              waktu_transaksi: '2026-12-10 21:00:00',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PENDING',
              total_bayar: 75000,
              nominal_kembalian: 0,
            },
          ],
        ]) // cancelMidtransTransaction -> findByInvoice
        .mockResolvedValueOnce([
          [
            {
              no_invoice: 'TRX-CAN-1',
              waktu_transaksi: '2026-12-10 21:00:00',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PENDING',
              total_bayar: 75000,
              nominal_kembalian: 0,
            },
          ],
        ]) // webhookNotification -> findByInvoice
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // updateStatus EXPIRED
        .mockResolvedValueOnce([
          [
            {
              id_detail: 81,
              no_invoice: 'TRX-CAN-1',
              id_tiket: 1,
              id_addon: null,
              kuantitas: 2,
              subtotal: 150000,
            },
          ],
        ]) // findByInvoice details
        .mockResolvedValueOnce([{ affectedRows: 1 }]); // Tiket.incrementQuota

      const req = new Request('http://localhost/api/payments/cancel', {
        method: 'POST',
        body: JSON.stringify({ no_invoice: 'TRX-CAN-1' }),
      });

      const res = await postPaymentCancel(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.status).toBe('EXPIRED');
      expect(json.data.restored).toBe(true);
    });

    it('GET /api/transactions?invoice=...&sync_gateway=true menyinkronkan status Midtrans sebelum mengembalikan data', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status_code: '200',
          order_id: 'INV-POLL-1',
          transaction_status: 'settlement',
        }),
      });

      const pendingRow = {
        no_invoice: 'INV-POLL-1',
        waktu_transaksi: '2026-12-10 21:00:00',
        metode_pembayaran: 'QRIS',
        status_transaksi: 'PENDING',
        total_bayar: 77000,
        nominal_kembalian: 0,
      };
      const paidRow = {
        ...pendingRow,
        status_transaksi: 'PAID',
        payment_qr_string: '000201010212QRIS-POLL',
        payment_qr_url: 'https://api.sandbox.midtrans.com/v2/qris/tx/qr-code',
      };

      pool.execute
        .mockResolvedValueOnce([[pendingRow]]) // syncStatusWithMidtrans -> findByInvoice
        .mockResolvedValueOnce([[pendingRow]]) // webhookNotification -> findByInvoice
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // updateStatus PAID
        .mockResolvedValueOnce([[]]) // TiketItem.findByInvoice
        .mockResolvedValueOnce([
          [
            {
              id_detail: 91,
              no_invoice: 'INV-POLL-1',
              id_tiket: 1,
              id_addon: null,
              kuantitas: 1,
              subtotal: 75000,
            },
          ],
        ]) // details
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // TiketItem.create
        .mockResolvedValueOnce([[paidRow]]) // GET controller.getTransaction
        .mockResolvedValueOnce([
          [
            {
              kode_tiket: 'TKT-SYNC0001',
              id_detail: 91,
              qr_code_hash: 'QRHASH-SYNC-1',
              status_kehadiran: 'Belum Hadir',
              waktu_checkin: null,
            },
          ],
        ]); // include_tickets

      const res = await getTransactions(
        new Request(
          'http://localhost/api/transactions?invoice=INV-POLL-1&include_tickets=true&sync_gateway=true'
        )
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.status_transaksi).toBe('PAID');
      expect(json.data.gateway_mode).toBe('sandbox');
      expect(json.data.tickets).toHaveLength(1);
      expect(json.data.tickets[0].kode_tiket).toBe('TKT-SYNC0001');
    });

    it('POST /api/payments/change-method membatalkan tagihan lama di Midtrans dan membuat tagihan VA baru pada invoice yang sama (-M2) tanpa mengurangi kuota', async () => {
      const callOrder = [];
      global.fetch = jest.fn(async (url) => {
        const u = String(url);
        if (u.endsWith('/v2/charge')) {
          callOrder.push('charge');
          return {
            ok: true,
            status: 201,
            json: async () => ({
              status_code: '201',
              transaction_id: 'tx-va-m2',
              order_id: 'INV-CHG-1-M2',
              gross_amount: '77000.00',
              transaction_status: 'pending',
              expiry_time: '2026-12-11 09:45:00',
              va_numbers: [{ bank: 'bni', va_number: '9880011223344' }],
            }),
          };
        }
        callOrder.push('cancel');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status_code: '200',
            order_id: 'INV-CHG-1',
            transaction_status: 'cancel',
          }),
        };
      });

      pool.execute
        .mockResolvedValueOnce([
          [
            {
              no_invoice: 'INV-CHG-1',
              waktu_transaksi: '2026-12-11 09:15:00',
              nama_pemesan: 'Budi',
              email_pemesan: 'budi@mail.com',
              no_telp_pemesan: '08123456789',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PENDING',
              total_bayar: 77000,
              nominal_kembalian: 0,
              midtrans_order_id: 'INV-CHG-1',
            },
          ],
        ]) // findByInvoice
        .mockResolvedValueOnce([{ affectedRows: 1 }]); // updatePaymentGatewayData

      const req = new Request('http://localhost/api/payments/change-method', {
        method: 'POST',
        body: JSON.stringify({
          no_invoice: 'INV-CHG-1',
          metode_pembayaran: 'VA',
          va_bank: 'bni',
        }),
      });

      const res = await postChangeMethod(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.noInvoice).toBe('INV-CHG-1');
      expect(json.data.method).toBe('VA');
      expect(json.data.payment.gatewayOrderId).toBe('INV-CHG-1-M2');
      expect(json.data.payment.vaNumber).toBe('9880011223344');
      expect(json.data.payment.vaBank).toBe('bni');
      // Tagihan baru (-M2) dibuat & disimpan lebih dulu, baru tagihan lama dibatalkan
      expect(callOrder).toEqual(['charge', 'cancel']);
      // Pastikan tidak ada query pengurangan kuota TIKET/ADDON
      const executedSqls = pool.execute.mock.calls.map(([sql]) => String(sql));
      expect(executedSqls.some((s) => s.includes('UPDATE TIKET'))).toBe(false);
    });

    it('syncStatusWithMidtrans mengabaikan status cancel dari order_id lama jika midtrans_order_id di DB sudah berubah ke -M2', async () => {
      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status_code: '200',
          order_id: 'INV-SYNC-CHG',
          transaction_status: 'cancel',
        }),
      });

      const oldTrx = new Transaksi(
        'INV-SYNC-CHG',
        new Date(),
        null,
        null,
        'Budi',
        'budi@mail.com',
        '0812',
        'QRIS',
        'PENDING',
        102000,
        0,
        { midtrans_order_id: 'INV-SYNC-CHG' }
      );
      const switchedTrx = new Transaksi(
        'INV-SYNC-CHG',
        new Date(),
        null,
        null,
        'Budi',
        'budi@mail.com',
        '0812',
        'VA',
        'PENDING',
        102000,
        0,
        { midtrans_order_id: 'INV-SYNC-CHG-M2' }
      );

      const mockTrx = {
        findByInvoice: jest
          .fn()
          .mockResolvedValueOnce(oldTrx) // dibaca saat sync dimulai
          .mockResolvedValueOnce(switchedTrx), // saat webhookNotification jalan, DB sudah -M2
        updateStatus: jest.fn().mockResolvedValue(true),
      };

      const ctrl = new PaymentController(mockTrx);
      const res = await ctrl.syncStatusWithMidtrans('INV-SYNC-CHG');

      expect(res.synced).toBe(true);
      expect(res.status).toBe('PENDING');
      expect(res.webhookResult.ignored).toBe(true);
      expect(mockTrx.updateStatus).not.toHaveBeenCalled();
    });
  });
});
