/**
 * @jest-environment node
 */
/**
 * ============================================================================
 * MODUL          : Unit Test CRUD Lengkap Admin (AdminCrud.test.js)
 * REFERENSI      : DPPL-01 CLS-12, CLS-13, CLS-14 / SKPL KF-08, KF-09, KF-12
 * DESKRIPSI      : Menguji PUT & DELETE /api/addons, PUT & DELETE /api/promos,
 *                  serta GET & PUT /api/event beserta RBAC proxy untuk /api/event.
 * ============================================================================
 */

import pool from '@/config/db';
import {
  GET as getAddons,
  POST as postAddon,
  PUT as putAddon,
  DELETE as deleteAddon,
} from '@/app/api/addons/route';
import {
  GET as getPromos,
  POST as postPromo,
  PUT as putPromo,
  DELETE as deletePromo,
} from '@/app/api/promos/route';
import { GET as getEvent, POST as postEvent, PUT as putEvent } from '@/app/api/event/route';
import {
  POST as postTicket,
  PUT as putTicket,
  DELETE as deleteTicket,
} from '@/app/api/tickets/route';
import {
  POST as validatePromoRoute,
} from '@/app/api/promos/validate/route';
import {
  GET as getReportsSummary,
} from '@/app/api/reports/summary/route';
import {
  GET as getTransactions,
} from '@/app/api/transactions/route';
import { proxy } from '@/proxy';
import { SESSION_COOKIE_NAME, createSessionToken } from '@/lib/auth';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
}));

describe('Admin CRUD API Routes (Event, Add-on, Promo)', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('1. PUT & DELETE /api/addons', () => {
    it('GET /api/addons?eventId=2 dan POST /api/addons menyimpan add-on sesuai acara yang dipilih', async () => {
      pool.execute.mockResolvedValueOnce([{ insertId: 15 }]);
      const resPost = await postAddon(
        new Request('http://localhost/api/addons', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: 2,
            nama_item: 'Kopi Susu DPR',
            harga: 22000,
            stok: 40,
          }),
        })
      );
      const jsonPost = await resPost.json();
      expect(resPost.status).toBe(201);
      expect(jsonPost.data).toEqual({
        id: 15,
        event_id: 2,
        nama_item: 'Kopi Susu DPR',
        harga: 22000,
        stok: 40,
      });
      expect(pool.execute).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO ADDON (event_id, nama_item, harga, stok)'),
        [2, 'Kopi Susu DPR', 22000, 40]
      );

      pool.execute.mockResolvedValueOnce([
        [{ id: 15, event_id: 2, nama_item: 'Kopi Susu DPR', harga: 22000, stok: 40 }],
      ]);
      const resGet = await getAddons(new Request('http://localhost/api/addons?eventId=2'));
      const jsonGet = await resGet.json();
      expect(resGet.status).toBe(200);
      expect(jsonGet.data).toHaveLength(1);
      expect(jsonGet.data[0].event_id).toBe(2);
    });

    it('PUT /api/addons memperbarui nama, harga, dan stok add-on', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const req = new Request('http://localhost/api/addons', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 2,
          nama_item: 'Popcorn Caramel Jumbo',
          harga: 25000,
          stok: 60,
        }),
      });

      const res = await putAddon(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data).toEqual({
        id: 2,
        nama_item: 'Popcorn Caramel Jumbo',
        harga: 25000,
        stok: 60,
      });
      expect(pool.execute).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE ADDON SET nama_item = ?, harga = ?, stok = ? WHERE id = ?'),
        ['Popcorn Caramel Jumbo', 25000, 60, 2]
      );
    });

    it('DELETE /api/addons menghapus item dan mengembalikan 409 jika sudah terpakai di transaksi', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const resOk = await deleteAddon(
        new Request('http://localhost/api/addons?id=6', { method: 'DELETE' })
      );
      expect(resOk.status).toBe(200);

      const fkErr = Object.assign(new Error('FK constraint'), {
        code: 'ER_ROW_IS_REFERENCED_2',
        errno: 1451,
      });
      pool.execute.mockRejectedValueOnce(fkErr);
      const resConflict = await deleteAddon(
        new Request('http://localhost/api/addons?id=1', { method: 'DELETE' })
      );
      expect(resConflict.status).toBe(409);
    });
  });

  describe('2. GET, POST, PUT & DELETE /api/promos', () => {
    it('GET /api/promos?eventId=2 dan POST /api/promos menyimpan promo sesuai acara terpilih', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const resPost = await postPromo(
        new Request('http://localhost/api/promos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: 2,
            kode_promo: 'DPR20',
            nominal_potongan: 20000,
            kuota_promo: 30,
            tanggal_kadaluarsa: '2027-04-05',
          }),
        })
      );
      const jsonPost = await resPost.json();
      expect(resPost.status).toBe(201);
      expect(jsonPost.data).toEqual({
        kode_promo: 'DPR20',
        event_id: 2,
        nominal_potongan: 20000,
        kuota_promo: 30,
        tanggal_kadaluarsa: '2027-04-05',
      });

      pool.execute.mockResolvedValueOnce([
        [
          {
            kode_promo: 'DPR20',
            event_id: 2,
            nominal_potongan: 20000,
            kuota_promo: 30,
            tanggal_kadaluarsa: '2027-04-05',
          },
        ],
      ]);
      const resGet = await getPromos(new Request('http://localhost/api/promos?eventId=2'));
      const jsonGet = await resGet.json();
      expect(resGet.status).toBe(200);
      expect(jsonGet.data).toHaveLength(1);
      expect(jsonGet.data[0].event_id).toBe(2);

      // Validasi promo lintas acara: kode promo milik acara 1 ditolak untuk acara 2
      pool.execute.mockResolvedValueOnce([
        [
          {
            kode_promo: 'KETAWA10',
            event_id: 1,
            nominal_potongan: 10000,
            kuota_promo: 25,
            tanggal_kadaluarsa: '2027-12-31',
          },
        ],
      ]);
      const resMismatch = await validatePromoRoute(
        new Request('http://localhost/api/promos/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kode: 'KETAWA10', subtotal: 100000, eventId: 2 }),
        })
      );
      const jsonMismatch = await resMismatch.json();
      expect(jsonMismatch.valid).toBe(false);

      // Validasi promo cocok dengan acara 2
      pool.execute.mockResolvedValueOnce([
        [
          {
            kode_promo: 'DPR20',
            event_id: 2,
            nominal_potongan: 20000,
            kuota_promo: 30,
            tanggal_kadaluarsa: '2027-12-31',
          },
        ],
      ]);
      const resMatch = await validatePromoRoute(
        new Request('http://localhost/api/promos/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kode: 'DPR20', subtotal: 100000, eventId: 2 }),
        })
      );
      const jsonMatch = await resMatch.json();
      expect(jsonMatch.valid).toBe(true);
      expect(jsonMatch.discount).toBe(20000);
    });

    it('PUT /api/promos memperbarui potongan, kuota (termasuk 0 untuk nonaktifkan), dan tanggal kadaluarsa', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const req = new Request('http://localhost/api/promos', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kode_promo: 'KETAWA10',
          nominal_potongan: 15000,
          kuota_promo: 0,
          tanggal_kadaluarsa: '2027-04-05',
        }),
      });

      const res = await putPromo(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.kuota_promo).toBe(0);
      expect(json.data.nominal_potongan).toBe(15000);
    });

    it('DELETE /api/promos menghapus voucher promo dari database', async () => {
      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const res = await deletePromo(
        new Request('http://localhost/api/promos?kode=KETAWA10', { method: 'DELETE' })
      );
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.kode_promo).toBe('KETAWA10');
    });
  });

  describe('3. GET & PUT /api/event + RBAC Proxy', () => {
    it('GET /api/event mengambil konfigurasi acara tersimpan dan PUT /api/event menyimpannya', async () => {
      pool.execute
        .mockResolvedValueOnce([{}]) // CREATE TABLE IF NOT EXISTS
        .mockResolvedValueOnce([
          [
            {
              id: 1,
              nama_acara: 'Stand-Up Purwokerto Vol. 2',
              tanggal_acara: '10/05/2027',
              jam_mulai: '20.00',
              lokasi: 'GOR Satria Purwokerto',
              banner_name: 'banner.png',
              is_event_active: 1,
            },
          ],
        ]);

      const resGet = await getEvent();
      const jsonGet = await resGet.json();
      expect(resGet.status).toBe(200);
      expect(jsonGet.data.namaAcara).toBe('Stand-Up Purwokerto Vol. 2');
      expect(jsonGet.data.isEventActive).toBe(true);

      pool.execute
        .mockResolvedValueOnce([{}]) // CREATE TABLE IF NOT EXISTS
        .mockResolvedValueOnce([{ affectedRows: 1 }]); // UPSERT

      const resPut = await putEvent(
        new Request('http://localhost/api/event', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            namaAcara: 'Stand-Up Purwokerto Vol. 2',
            tanggalAcara: '10/05/2027',
            jamMulai: '20.00',
            lokasi: 'GOR Satria Purwokerto',
            bannerName: 'banner.png',
            isEventActive: false,
          }),
        })
      );
      const jsonPut = await resPut.json();
      expect(resPut.status).toBe(200);
      expect(jsonPut.data.isEventActive).toBe(false);
    });

    it('proxy mengizinkan GET /api/event secara publik dan membatasi PUT /api/event khusus admin', async () => {
      expect(
        (await proxy(new Request('http://localhost:3000/api/event', { method: 'GET' }))).status
      ).toBe(200);
      expect(
        (await proxy(new Request('http://localhost:3000/api/event', { method: 'PUT' }))).status
      ).toBe(401);

      const kasirToken = await createSessionToken({ id: 2, username: 'kasir_pos01', role: 'kasir' });
      const adminToken = await createSessionToken({ id: 1, username: 'admin_utama', role: 'admin' });

      expect(
        (
          await proxy(
            new Request('http://localhost:3000/api/event', {
              method: 'PUT',
              headers: { cookie: `${SESSION_COOKIE_NAME}=${kasirToken}` },
            })
          )
        ).status
      ).toBe(403);

      expect(
        (
          await proxy(
            new Request('http://localhost:3000/api/event', {
              method: 'PUT',
              headers: { cookie: `${SESSION_COOKIE_NAME}=${adminToken}` },
            })
          )
        ).status
      ).toBe(200);
    });

    it('POST /api/event membuat acara baru dan otomatis membuat 3 kategori tiket, 5 add-on, & 4 kode promo default bernilai awal 0', async () => {
      pool.execute
        .mockResolvedValueOnce([{}]) // CREATE TABLE IF NOT EXISTS EVENT_CONFIG
        .mockResolvedValueOnce([{ insertId: 2 }]) // INSERT EVENT_CONFIG
        .mockResolvedValueOnce([{ insertId: 11 }]) // INSERT Regular
        .mockResolvedValueOnce([{ insertId: 12 }]) // INSERT VIP
        .mockResolvedValueOnce([{ insertId: 13 }]) // INSERT VVIP
        .mockResolvedValueOnce([{ insertId: 101 }]) // INSERT Addon 1
        .mockResolvedValueOnce([{ insertId: 102 }]) // INSERT Addon 2
        .mockResolvedValueOnce([{ insertId: 103 }]) // INSERT Addon 3
        .mockResolvedValueOnce([{ insertId: 104 }]) // INSERT Addon 4
        .mockResolvedValueOnce([{ insertId: 105 }]) // INSERT Addon 5
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // INSERT Promo 1
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // INSERT Promo 2
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // INSERT Promo 3
        .mockResolvedValueOnce([{ affectedRows: 1 }]); // INSERT Promo 4

      const res = await postEvent(
        new Request('http://localhost/api/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            namaAcara: 'Komedi Malam Minggu',
            tanggalAcara: '20/07/2027',
            jamMulai: '19.30',
            lokasi: 'Purwokerto',
            bannerName: '/uploads/banners/komedi-malam.png',
          }),
        })
      );
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.data.id).toBe(2);
      expect(json.tickets).toHaveLength(3);
      expect(json.tickets.map((t) => t.tier)).toEqual(['Regular', 'VIP', 'VVIP']);
      json.tickets.forEach((t) => {
        expect(t.harga).toBe(0);
        expect(t.total_kuota).toBe(0);
        expect(t.sisa_kuota).toBe(0);
      });
      expect(json.addons).toHaveLength(5);
      expect(json.addons.map((a) => a.nama_item)).toEqual([
        'Paket Snack (Popcorn + Cola)',
        'Popcorn Caramel Large',
        'Es Kopi Susu Komika',
        'Air Mineral 600ml',
        'Official Stiker Pack Stand-Up',
      ]);
      json.addons.forEach((a) => {
        expect(a.event_id).toBe(2);
        expect(a.harga).toBe(0);
        expect(a.stok).toBe(0);
      });
      expect(json.promos).toHaveLength(4);
      expect(json.promos.map((p) => p.kode_promo)).toEqual([
        'KETAWA-E2',
        'ROAST-E2',
        'KOMIKA-E2',
        'MAHASISWA-E2',
      ]);
      json.promos.forEach((p) => {
        expect(p.event_id).toBe(2);
        expect(p.nominal_potongan).toBe(0);
        expect(p.kuota_promo).toBe(0);
        expect(p.tanggal_kadaluarsa).toBe('2027-07-20');
      });
    });

    it('POST /api/event menolak pembuatan acara jika banner belum diunggah', async () => {
      const res = await postEvent(
        new Request('http://localhost/api/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            namaAcara: 'Acara Tanpa Banner',
            tanggalAcara: '20/07/2027',
            jamMulai: '19.30',
            lokasi: 'Purwokerto',
            bannerName: '',
          }),
        })
      );
      const json = await res.json();
      expect(res.status).toBe(400);
      expect(json.message).toMatch(/Banner acara wajib diunggah/i);
    });
  });

  describe('4. POST, PUT & DELETE /api/tickets (Kategori Tiket Inline)', () => {
    it('POST /api/tickets menambah kategori baru, PUT memperbarui detail inline, dan DELETE menangani FK 409', async () => {
      pool.execute.mockResolvedValueOnce([{ insertId: 30 }]);
      const resCreate = await postTicket(
        new Request('http://localhost/api/tickets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: 1,
            tier: 'Presale',
            harga: 60000,
            total_kuota: 40,
            sisa_kuota: 40,
          }),
        })
      );
      const jsonCreate = await resCreate.json();
      expect(resCreate.status).toBe(201);
      expect(jsonCreate.data.tier).toBe('Presale');

      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const resUpdate = await putTicket(
        new Request('http://localhost/api/tickets', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tierId: 30,
            tier: 'Presale Special',
            harga: 65000,
            total_kuota: 50,
            sisa_kuota: 50,
          }),
        })
      );
      const jsonUpdate = await resUpdate.json();
      expect(resUpdate.status).toBe(200);
      expect(jsonUpdate.data.tier).toBe('Presale Special');

      pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      const resDelete = await deleteTicket(
        new Request('http://localhost/api/tickets?id=30', { method: 'DELETE' })
      );
      expect(resDelete.status).toBe(200);

      pool.execute.mockRejectedValueOnce(
        Object.assign(new Error('FK constraint'), {
          code: 'ER_ROW_IS_REFERENCED_2',
          errno: 1451,
        })
      );
      const resConflict = await deleteTicket(
        new Request('http://localhost/api/tickets?id=2', { method: 'DELETE' })
      );
      expect(resConflict.status).toBe(409);
    });
  });

  describe('5. GET /api/reports/summary & /api/transactions (Filter Semua acara & Per Acara)', () => {
    it('mendukung filter eventId=all (Semua acara) maupun eventId spesifik pada laporan dan riwayat transaksi', async () => {
      pool.execute
        .mockResolvedValueOnce([[{ totalRevenue: 550000, totalTransactions: 4 }]])
        .mockResolvedValueOnce([[{ totalTicketsSold: 6 }]])
        .mockResolvedValueOnce([[{ tanggal: '2026-10-24', omzet: 550000, jumlah_transaksi: 4 }]])
        .mockResolvedValueOnce([[{ addonRevenue: 75000 }]]);

      const resAll = await getReportsSummary(
        new Request('http://localhost/api/reports/summary?eventId=all')
      );
      const jsonAll = await resAll.json();
      expect(resAll.status).toBe(200);
      expect(jsonAll.data.totalRevenue).toBe(550000);
      expect(jsonAll.data.addonRevenue).toBe(75000);

      pool.execute
        .mockResolvedValueOnce([[{ totalRevenue: 150000, totalTransactions: 1 }]])
        .mockResolvedValueOnce([[{ totalTicketsSold: 2 }]])
        .mockResolvedValueOnce([[{ tanggal: '2026-10-25', omzet: 150000, jumlah_transaksi: 1 }]])
        .mockResolvedValueOnce([[{ addonRevenue: 20000 }]]);

      const resEv2 = await getReportsSummary(
        new Request('http://localhost/api/reports/summary?eventId=2')
      );
      const jsonEv2 = await resEv2.json();
      expect(resEv2.status).toBe(200);
      expect(jsonEv2.data.totalRevenue).toBe(150000);
      expect(jsonEv2.data.addonRevenue).toBe(20000);

      pool.execute.mockResolvedValueOnce([
        [
          {
            no_invoice: 'INV-EV2-001',
            waktu_transaksi: '2026-10-25 19:00:00',
            id_pengguna: null,
            kode_promo: null,
            nama_pemesan: 'Dimas',
            email_pemesan: 'dimas@test.com',
            no_telp_pemesan: '08123',
            metode_pembayaran: 'QRIS',
            status_transaksi: 'PAID',
            total_bayar: 150000,
            nominal_kembalian: 0,
          },
        ],
      ]);
      const resTrxEv2 = await getTransactions(
        new Request('http://localhost/api/transactions?eventId=2')
      );
      const jsonTrxEv2 = await resTrxEv2.json();
      expect(resTrxEv2.status).toBe(200);
      expect(jsonTrxEv2.data).toHaveLength(1);
      expect(jsonTrxEv2.data[0].no_invoice).toBe('INV-EV2-001');
    });
  });
});
