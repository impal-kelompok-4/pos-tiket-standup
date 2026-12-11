/**
 * @jest-environment node
 */
/**
 * ============================================================================
 * MODUL          : Unit Test Autentikasi Sesi & Proteksi RBAC (AuthRbac.test.js)
 * REFERENSI      : DPPL-01 CLS-01 / SKPL KF-01, KF-07, KF-08
 * DESKRIPSI      : Menguji penandatanganan & verifikasi cookie sesi HMAC-SHA256,
 *                  endpoint /api/auth/login, /api/auth/logout, /api/auth/me,
 *                  serta proteksi role pada src/proxy.js (halaman & API).
 * ============================================================================
 */

import pool from '@/config/db';
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  verifySessionToken,
} from '@/lib/auth';
import { proxy } from '@/proxy';
import { POST as postLogin } from '@/app/api/auth/login/route';
import { POST as postLogout } from '@/app/api/auth/logout/route';
import { GET as getAuthMe } from '@/app/api/auth/me/route';

jest.mock('@/config/db', () => ({
  execute: jest.fn(),
}));

describe('Autentikasi Sesi HttpOnly & Proteksi RBAC', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Penandatanganan & Verifikasi Token Sesi (src/lib/auth.js)', () => {
    it('membuat dan memverifikasi token sesi valid', async () => {
      const token = await createSessionToken({
        id: 1,
        username: 'admin_utama',
        role: 'ADMIN',
      });
      const verified = await verifySessionToken(token);
      expect(verified).not.toBeNull();
      expect(verified.id).toBe(1);
      expect(verified.username).toBe('admin_utama');
      expect(verified.role).toBe('admin');
    });

    it('menolak token yang dimodifikasi, rusak, atau kadaluarsa', async () => {
      const token = await createSessionToken({
        id: 2,
        username: 'kasir_pos01',
        role: 'kasir',
      });
      const tampered = `${token.slice(0, -4)}AAAA`;
      expect(await verifySessionToken(tampered)).toBeNull();
      expect(await verifySessionToken('not-a-valid-token')).toBeNull();
      expect(await verifySessionToken('')).toBeNull();

      const expiredToken = await createSessionToken(
        { id: 2, username: 'kasir_pos01', role: 'kasir' },
        -10
      );
      expect(await verifySessionToken(expiredToken)).toBeNull();
    });
  });

  describe('2. Endpoint Auth (/api/auth/login, /api/auth/logout, /api/auth/me)', () => {
    it('POST /api/auth/login menetapkan cookie HttpOnly tiket_session saat kredensial valid', async () => {
      pool.execute.mockResolvedValueOnce([
        [{ id: 1, username: 'admin_utama', password_hash: 'admin123', role: 'admin' }],
      ]);

      const req = new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin_utama', password: 'admin123' }),
      });

      const res = await postLogin(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data).toEqual({ id: 1, username: 'admin_utama', role: 'admin' });

      const cookie = res.cookies.get(SESSION_COOKIE_NAME);
      expect(cookie).toBeDefined();
      const verified = await verifySessionToken(cookie.value);
      expect(verified.role).toBe('admin');
    });

    it('POST /api/auth/logout menghapus cookie sesi', async () => {
      const res = await postLogout();
      expect(res.status).toBe(200);
      const cookie = res.cookies.get(SESSION_COOKIE_NAME);
      expect(cookie).toBeDefined();
      expect(cookie.value).toBe('');
    });

    it('GET /api/auth/me membaca sesi aktif dari cookie', async () => {
      const token = await createSessionToken({
        id: 4,
        username: 'petugas_gate1',
        role: 'gate',
      });

      const authedReq = {
        cookies: {
          get: (name) => (name === SESSION_COOKIE_NAME ? { value: token } : undefined),
        },
      };
      const resAuthed = await getAuthMe(authedReq);
      const jsonAuthed = await resAuthed.json();
      expect(jsonAuthed.authenticated).toBe(true);
      expect(jsonAuthed.data.role).toBe('gate');

      const guestReq = { cookies: { get: () => undefined } };
      const resGuest = await getAuthMe(guestReq);
      const jsonGuest = await resGuest.json();
      expect(jsonGuest.authenticated).toBe(false);
      expect(jsonGuest.data).toBeNull();
    });
  });

  describe('3. Proteksi RBAC Halaman & API (src/proxy.js)', () => {
    const makeRequest = (path, { method = 'GET', token } = {}) => {
      const headers = new Headers();
      if (token) {
        headers.set('cookie', `${SESSION_COOKIE_NAME}=${token}`);
      }
      return new Request(`http://localhost:3000${path}`, { method, headers });
    };

    it('mengarahkan pengguna tanpa login ke /login saat membuka /admin, /pos, atau /gate', async () => {
      for (const path of ['/admin', '/pos', '/gate']) {
        const res = await proxy(makeRequest(path));
        expect(res.status).toBe(307);
        const location = res.headers.get('location');
        expect(location).toContain('/login');
        expect(location).toContain('reason=auth_required');
        expect(location).toContain(`next=${encodeURIComponent(path)}`);
      }
    });

    it('menegakkan batas role untuk halaman /admin, /pos, dan /gate', async () => {
      const adminToken = await createSessionToken({ id: 1, username: 'admin_utama', role: 'admin' });
      const kasirToken = await createSessionToken({ id: 2, username: 'kasir_pos01', role: 'kasir' });
      const gateToken = await createSessionToken({ id: 4, username: 'petugas_gate1', role: 'gate' });

      // Admin boleh ke semua halaman operasional
      expect((await proxy(makeRequest('/admin', { token: adminToken }))).status).toBe(200);
      expect((await proxy(makeRequest('/pos', { token: adminToken }))).status).toBe(200);
      expect((await proxy(makeRequest('/gate', { token: adminToken }))).status).toBe(200);

      // Kasir hanya boleh /pos
      expect((await proxy(makeRequest('/pos', { token: kasirToken }))).status).toBe(200);
      const kasirToAdmin = await proxy(makeRequest('/admin', { token: kasirToken }));
      expect(kasirToAdmin.status).toBe(307);
      expect(kasirToAdmin.headers.get('location')).toContain('reason=forbidden');
      const kasirToGate = await proxy(makeRequest('/gate', { token: kasirToken }));
      expect(kasirToGate.status).toBe(307);
      expect(kasirToGate.headers.get('location')).toContain('reason=forbidden');

      // Gate hanya boleh /gate
      expect((await proxy(makeRequest('/gate', { token: gateToken }))).status).toBe(200);
      const gateToPos = await proxy(makeRequest('/pos', { token: gateToken }));
      expect(gateToPos.status).toBe(307);
      expect(gateToPos.headers.get('location')).toContain('reason=forbidden');
      const gateToAdmin = await proxy(makeRequest('/admin', { token: gateToken }));
      expect(gateToAdmin.status).toBe(307);
      expect(gateToAdmin.headers.get('location')).toContain('reason=forbidden');
    });

    it('membiarkan API publik tetap dapat diakses tanpa login dan memblokir API sensitif', async () => {
      // Publik
      expect((await proxy(makeRequest('/api/tickets', { method: 'GET' }))).status).toBe(200);
      expect((await proxy(makeRequest('/api/addons', { method: 'GET' }))).status).toBe(200);
      expect((await proxy(makeRequest('/api/promos/validate', { method: 'POST' }))).status).toBe(200);
      expect(
        (await proxy(makeRequest('/api/transactions?invoice=INV-123', { method: 'GET' }))).status
      ).toBe(200);

      // Sensitif tanpa cookie -> 401
      expect((await proxy(makeRequest('/api/tickets', { method: 'POST' }))).status).toBe(401);
      expect((await proxy(makeRequest('/api/addons', { method: 'POST' }))).status).toBe(401);
      expect((await proxy(makeRequest('/api/promos', { method: 'POST' }))).status).toBe(401);
      expect((await proxy(makeRequest('/api/reports/summary', { method: 'GET' }))).status).toBe(401);
      expect((await proxy(makeRequest('/api/transactions', { method: 'POST' }))).status).toBe(401);
      expect((await proxy(makeRequest('/api/transactions', { method: 'GET' }))).status).toBe(401);
      expect((await proxy(makeRequest('/api/gate/verify', { method: 'POST' }))).status).toBe(401);

      // Role enforcement API -> 403 / 200
      const adminToken = await createSessionToken({ id: 1, username: 'admin_utama', role: 'admin' });
      const kasirToken = await createSessionToken({ id: 2, username: 'kasir_pos01', role: 'kasir' });
      const gateToken = await createSessionToken({ id: 4, username: 'petugas_gate1', role: 'gate' });

      expect((await proxy(makeRequest('/api/tickets', { method: 'POST', token: kasirToken }))).status).toBe(403);
      expect((await proxy(makeRequest('/api/tickets', { method: 'POST', token: adminToken }))).status).toBe(200);

      expect((await proxy(makeRequest('/api/transactions', { method: 'POST', token: gateToken }))).status).toBe(403);
      expect((await proxy(makeRequest('/api/transactions', { method: 'POST', token: kasirToken }))).status).toBe(200);

      expect((await proxy(makeRequest('/api/gate/verify', { method: 'POST', token: kasirToken }))).status).toBe(403);
      expect((await proxy(makeRequest('/api/gate/verify', { method: 'POST', token: gateToken }))).status).toBe(200);
    });
  });
});
