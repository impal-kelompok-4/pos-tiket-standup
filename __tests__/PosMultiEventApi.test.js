/**
 * @jest-environment node
 */
/**
 * Unit test API Transaksi PoS multi-acara & QRIS (/api/transactions).
 */

import pool from '@/config/db';
import { GET as getTransactions, POST as postTransactions } from '@/app/api/transactions/route';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
}));

const postReq = (body) =>
  new Request('http://localhost:3000/api/transactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

afterEach(() => {
  jest.resetAllMocks();
});

describe('POST /api/transactions multi-acara & QRIS Kasir PoS', () => {
  it('menolak transaksi jika acara tidak aktif', async () => {
    pool.execute.mockResolvedValueOnce([
      [{ id: 2, nama_acara: 'DPR MERAKYAT', is_event_active: 0 }],
    ]);

    const res = await postTransactions(
      postReq({
        eventId: 2,
        items: [{ id: 1, type: 'ticket', qty: 1 }],
        metode_pembayaran: 'CASH',
        cashAmount: 100000,
      })
    );
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.message).toMatch(/tidak aktif/i);
  });

  it('menolak transaksi jika tiket bukan milik acara yang dipilih', async () => {
    pool.execute
      .mockResolvedValueOnce([[{ id: 1, nama_acara: 'Ceritane Ruwet', is_event_active: 1 }]])
      .mockResolvedValueOnce([[{ id: 9, event_id: 2 }]]);

    const res = await postTransactions(
      postReq({
        eventId: 1,
        items: [{ id: 9, type: 'ticket', qty: 1 }],
        metode_pembayaran: 'CASH',
        cashAmount: 100000,
      })
    );
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.message).toMatch(/tiket yang tidak sesuai dengan acara/i);
  });

  it('membuat tagihan QRIS PENDING lengkap dengan qrString dan mengurangi kuota promo', async () => {
    pool.execute.mockImplementation((sql) => {
      if (/FROM EVENT_CONFIG WHERE id/.test(sql)) {
        return Promise.resolve([
          [{ id: 1, nama_acara: 'Ceritane Ruwet', tanggal_acara: '05/04/2027', jam_mulai: '19.00', lokasi: 'Purwokerto', is_event_active: 1 }],
        ]);
      }
      if (/SELECT id, event_id FROM TIKET/.test(sql)) {
        return Promise.resolve([[{ id: 1, event_id: 1 }]]);
      }
      if (/FROM TIKET WHERE id/.test(sql)) {
        return Promise.resolve([[{ id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 10 }]]);
      }
      if (/FROM PROMO/.test(sql)) {
        return Promise.resolve([
          [{ kode_promo: 'KETAWA10', nominal_potongan: 10000, kuota_promo: 5, tanggal_kadaluarsa: '2099-12-31', event_id: 1 }],
        ]);
      }
      if (/INSERT INTO TRANSAKSI_DETAIL/.test(sql)) {
        return Promise.resolve([{ insertId: 55 }]);
      }
      return Promise.resolve([{ affectedRows: 1 }]);
    });

    const res = await postTransactions(
      postReq({
        eventId: 1,
        items: [{ id: 1, type: 'ticket', qty: 2, price: 75000 }],
        promoCode: 'KETAWA10',
        metode_pembayaran: 'QRIS',
      })
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.data.status).toBe('PENDING');
    expect(json.data.totalBayar).toBe(140000);
    expect(json.data.payment?.qrString).toBeTruthy();
    expect(json.data.event?.namaAcara).toBe('Ceritane Ruwet');

    const promoDecCall = pool.execute.mock.calls.find(([sql]) =>
      /UPDATE PROMO SET kuota_promo = kuota_promo - 1/i.test(sql)
    );
    expect(promoDecCall).toBeDefined();
  });

  it('GET /api/transactions?invoice=...&include_tickets=true&include_tier=true melampirkan tierName tiap tiket', async () => {
    pool.execute
      .mockResolvedValueOnce([
        [{
          no_invoice: 'TRX-QRIS-1',
          waktu_transaksi: '2026-12-10 19:00:00',
          id_pengguna: 2,
          kode_promo: null,
          nama_pemesan: 'Customer Kasir',
          email_pemesan: 'kasir@standupcomedy.id',
          no_telp_pemesan: '08123',
          metode_pembayaran: 'QRIS',
          status_transaksi: 'PAID',
          total_bayar: 150000,
          nominal_kembalian: 0,
        }],
      ])
      .mockResolvedValueOnce([
        [{ kode_tiket: 'TKT-111', id_detail: 1, qr_code_hash: 'QR-1', status_kehadiran: 'Belum Hadir', waktu_checkin: null }],
      ])
      .mockResolvedValueOnce([
        [{ kode_tiket: 'TKT-111', tier_id: 2, tier_name: 'VIP' }],
      ]);

    const res = await getTransactions(
      new Request('http://localhost:3000/api/transactions?invoice=TRX-QRIS-1&include_tickets=true&include_tier=true')
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.tickets[0].kode_tiket).toBe('TKT-111');
    expect(json.data.tickets[0].tierName).toBe('VIP');
  });
});
