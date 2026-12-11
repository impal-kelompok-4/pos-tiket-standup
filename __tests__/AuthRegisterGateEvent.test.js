/**
 * @jest-environment node
 */
/**
 * Tes Sign Up nyata (register, hash, login ulang) dan Gate Scanner per acara.
 */

import pool from '@/config/db';
import Pengguna, { hashPassword, verifyPassword } from '@/models/Pengguna';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth';
import { POST as postRegister } from '@/app/api/auth/register/route';
import { POST as postLogin } from '@/app/api/auth/login/route';
import { POST as postGateVerify } from '@/app/api/gate/verify/route';
import { GET as getGateHistory } from '@/app/api/gate/history/route';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
}));

const jsonReq = (url, body) =>
  new Request(`http://localhost:3000${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

afterEach(() => {
  jest.resetAllMocks();
});

describe('Hash password (scrypt)', () => {
  it('hash tidak sama dengan teks asli dan dapat diverifikasi', () => {
    const hash = hashPassword('rahasia123');
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(hash).not.toContain('rahasia123');
    expect(verifyPassword('rahasia123', hash)).toBe(true);
    expect(verifyPassword('salah', hash)).toBe(false);
  });

  it('tetap kompatibel dengan akun seed teks biasa', () => {
    expect(verifyPassword('admin123', 'admin123')).toBe(true);
    expect(verifyPassword('x', 'admin123')).toBe(false);
  });
});

describe('POST /api/auth/register', () => {
  it('membuat akun customer, menyimpan hash, dan menerbitkan cookie sesi', async () => {
    pool.execute.mockResolvedValueOnce([{ insertId: 42 }]);

    const res = await postRegister(
      jsonReq('/api/auth/register', {
        nama: 'Budi Santoso',
        email: 'Budi@Example.com',
        password: 'rahasia123',
        role: 'admin', // harus diabaikan
      })
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.role).toBe('customer');
    expect(json.data.username).toBe('budi@example.com');

    const [sql, params] = pool.execute.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO PENGGUNA/);
    expect(params[0]).toBe('budi@example.com');
    expect(params[1]).toMatch(/^\$2[aby]\$10\$/);
    expect(params[1]).not.toContain('rahasia123');

    const cookie = res.cookies.get(SESSION_COOKIE_NAME);
    const session = await verifySessionToken(cookie.value);
    expect(session.role).toBe('customer');
  });

  it('menolak email duplikat dengan 409', async () => {
    pool.execute.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' }));
    const res = await postRegister(
      jsonReq('/api/auth/register', { nama: 'A B', email: 'a@b.com', password: 'abcdef' })
    );
    expect(res.status).toBe(409);
    expect((await res.json()).message).toMatch(/Email sudah terdaftar/);
  });

  it('memvalidasi input', async () => {
    expect(
      (await postRegister(jsonReq('/api/auth/register', { nama: '', email: '', password: '' }))).status
    ).toBe(400);
    expect(
      (await postRegister(jsonReq('/api/auth/register', { nama: 'A', email: 'bukan-email', password: 'abcdef' })))
        .status
    ).toBe(400);
    expect(
      (await postRegister(jsonReq('/api/auth/register', { nama: 'A', email: 'a@b.com', password: '123' })))
        .status
    ).toBe(400);
    expect(pool.execute).not.toHaveBeenCalled();
  });
});

describe('Sign up lalu login ulang dengan email yang sama', () => {
  it('login berhasil memakai hash yang tersimpan saat register, tidak peka huruf besar email', async () => {
    let stored;
    pool.execute.mockImplementation((sql, params) => {
      if (/INSERT INTO PENGGUNA/.test(sql)) {
        stored = { id: 7, username: params[0], password_hash: params[1], role: 'customer' };
        return Promise.resolve([{ insertId: 7 }]);
      }
      if (/FROM PENGGUNA WHERE username/.test(sql)) {
        return Promise.resolve([stored && stored.username === params[0] ? [stored] : []]);
      }
      return Promise.resolve([[]]);
    });

    await postRegister(
      jsonReq('/api/auth/register', { nama: 'Siti Aminah', email: 'siti@mail.com', password: 'sandi-rahasia' })
    );

    const ok = await postLogin(jsonReq('/api/auth/login', { username: 'SITI@mail.com', password: 'sandi-rahasia' }));
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.role).toBe('customer');

    const bad = await postLogin(jsonReq('/api/auth/login', { username: 'siti@mail.com', password: 'salah' }));
    expect(bad.status).toBe(401);
    expect((await bad.json()).message).toBe('Email atau password tidak sesuai.');
  });

  it('pesan wajib diisi memakai kata Email', async () => {
    const res = await postLogin(jsonReq('/api/auth/login', { username: '', password: '' }));
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Email dan password wajib diisi.');
  });

  it('Pengguna.login tetap menerima akun staf seed', async () => {
    pool.execute.mockResolvedValueOnce([
      [{ id: 4, username: 'petugas_gate1', password_hash: 'gate123', role: 'gate' }],
    ]);
    const user = await Pengguna.login('petugas_gate1', 'gate123');
    expect(user.role).toBe('gate');
  });
});

describe('POST /api/gate/verify per acara', () => {
  const ticketRow = (over = {}) => ({
    kode_tiket: 'TKT-001',
    status_kehadiran: 'Belum Hadir',
    waktu_checkin: null,
    kategori: 'VIP',
    event_id: 1,
    nama_acara: 'Ceritane Ruwet',
    ...over,
  });

  const verifyBody = (over = {}) => ({ qrPayload: 'QR-1', eventId: 1, source: 'kamera2', ...over });

  const queries = () => pool.execute.mock.calls.map(([sql]) => sql);

  it('200: check-in berhasil untuk tiket acara yang sama dan dicatat ke log', async () => {
    pool.execute.mockImplementation((sql) => {
      if (/JOIN EVENT_CONFIG/.test(sql)) return Promise.resolve([[ticketRow()]]);
      if (/FROM TIKET_ITEM\s+WHERE/.test(sql))
        return Promise.resolve([
          [{ kode_tiket: 'TKT-001', id_detail: 1, qr_code_hash: 'QR-1', status_kehadiran: 'Belum Hadir', waktu_checkin: null }],
        ]);
      if (/UPDATE TIKET_ITEM/.test(sql)) return Promise.resolve([{ affectedRows: 1 }]);
      return Promise.resolve([{ insertId: 1 }]);
    });

    const res = await postGateVerify(jsonReq('/api/gate/verify', verifyBody()));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.status).toBe('VALID');
    expect(json.data.tierName).toBe('VIP');
    const logCall = pool.execute.mock.calls.find(([sql]) => /INSERT INTO GATE_SCAN_LOG/.test(sql));
    expect(logCall[1]).toEqual([1, 'QR-1', 'TKT-001', 'VIP', 'VALID', null, 'kamera2']);
  });

  it('422: tiket acara lain ditolak, TIDAK di-check-in, tetap dicatat', async () => {
    pool.execute.mockImplementation((sql) => {
      if (/JOIN EVENT_CONFIG/.test(sql))
        return Promise.resolve([[ticketRow({ event_id: 2, nama_acara: 'DPR MERAKYAT' })]]);
      return Promise.resolve([{ insertId: 1 }]);
    });

    const res = await postGateVerify(jsonReq('/api/gate/verify', verifyBody()));
    const json = await res.json();

    expect(res.status).toBe(422);
    expect(json.data.status).toBe('WRONG_EVENT');
    expect(json.message).toMatch(/DPR MERAKYAT/);
    expect(queries().some((q) => /UPDATE TIKET_ITEM/.test(q))).toBe(false);
    const logCall = pool.execute.mock.calls.find(([sql]) => /INSERT INTO GATE_SCAN_LOG/.test(sql));
    expect(logCall[1][0]).toBe(1);
    expect(logCall[1][4]).toBe('WRONG_EVENT');
  });

  it('409: tiket sudah dipakai', async () => {
    pool.execute.mockImplementation((sql) => {
      if (/JOIN EVENT_CONFIG/.test(sql))
        return Promise.resolve([[ticketRow({ status_kehadiran: 'Checked-In' })]]);
      return Promise.resolve([{ insertId: 1 }]);
    });
    const res = await postGateVerify(jsonReq('/api/gate/verify', verifyBody()));
    expect(res.status).toBe(409);
    expect((await res.json()).data.status).toBe('USED');
  });

  it('404: tiket tidak terdaftar tetap dicatat dengan event terpilih', async () => {
    pool.execute.mockImplementation((sql) => {
      if (/JOIN EVENT_CONFIG/.test(sql)) return Promise.resolve([[]]);
      return Promise.resolve([{ insertId: 1 }]);
    });
    const res = await postGateVerify(jsonReq('/api/gate/verify', verifyBody({ qrPayload: 'PALSU' })));
    expect(res.status).toBe(404);
    const logCall = pool.execute.mock.calls.find(([sql]) => /INSERT INTO GATE_SCAN_LOG/.test(sql));
    expect(logCall[1][4]).toBe('NOT_FOUND');
  });

  it('400: eventId tidak valid', async () => {
    const res = await postGateVerify(jsonReq('/api/gate/verify', verifyBody({ eventId: 'abc' })));
    expect(res.status).toBe(400);
    expect(pool.execute).not.toHaveBeenCalled();
  });
});

describe('GET /api/gate/history', () => {
  it('mengembalikan riwayat dan ringkasan per acara', async () => {
    pool.execute
      .mockResolvedValueOnce([
        [
          { id: 2, kode_input: 'X', kode_tiket: 'TKT-2', kategori: 'VIP', hasil: 'USED', sumber: 'manual', waktu: '2026-12-10T08:30:00' },
          { id: 1, kode_input: 'Y', kode_tiket: 'TKT-1', kategori: 'Regular', hasil: 'VALID', sumber: 'kamera2', waktu: '2026-12-10T08:10:00' },
        ],
      ])
      .mockResolvedValueOnce([[{ totalTiket: '370', checkedIn: '148' }]]);

    const res = await getGateHistory(new Request('http://localhost:3000/api/gate/history?eventId=2'));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toHaveLength(2);
    expect(json.summary).toEqual({
      totalTiket: 370,
      checkedIn: 148,
      totalScan: 2,
      berhasil: 1,
      ditolak: 1,
    });
    expect(pool.execute.mock.calls[0][1]).toEqual([2]);
  });

  it('400 tanpa eventId', async () => {
    const res = await getGateHistory(new Request('http://localhost:3000/api/gate/history'));
    expect(res.status).toBe(400);
  });
});
