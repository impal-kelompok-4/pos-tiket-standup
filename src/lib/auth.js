/**
 * ============================================================================
 * MODUL          : Utilitas Sesi & RBAC (src/lib/auth.js)
 * REFERENSI      : DPPL-01 CLS-01 / SKPL KF-01, KF-07, KF-08
 * DESKRIPSI      : Penandatanganan & verifikasi cookie sesi HttpOnly berbasis
 *                  HMAC-SHA256 (Web Crypto API) serta matriks kontrol akses
 *                  berbasis peran (admin, kasir, gate, customer) untuk halaman
 *                  dan API Route.
 * ============================================================================
 */

export const SESSION_COOKIE_NAME = 'tiket_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8 jam

const DEFAULT_DEV_SECRET = 'impal-ticketing-comedy-local-session-secret-v1';

function getSessionSecret() {
  return process.env.SESSION_SECRET || process.env.AUTH_SECRET || DEFAULT_DEV_SECRET;
}

export function normalizeRole(role) {
  return String(role || '')
    .trim()
    .toLowerCase();
}

function bytesToBase64Url(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);

  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function signHmac(message) {
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(getSessionSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(message)
  );
  return bytesToBase64Url(new Uint8Array(signature));
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Membuat token sesi bertanda tangan HMAC-SHA256
 * @param {{ id: number|null, username: string, role: string }} user
 * @param {number} [maxAgeSeconds=SESSION_MAX_AGE_SECONDS]
 * @returns {Promise<string>}
 */
export async function createSessionToken(user, maxAgeSeconds = SESSION_MAX_AGE_SECONDS) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const nama = user.nama || user.nama_lengkap || '';
  const payload = {
    id: user.id ?? null,
    username: String(user.username || '').trim(),
    role: normalizeRole(user.role),
    ...(String(nama).trim() ? { nama: String(nama).trim() } : {}),
    iat: nowSeconds,
    exp: nowSeconds + maxAgeSeconds,
  };
  const encodedPayload = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );
  const signature = await signHmac(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

/**
 * Memverifikasi tanda tangan dan masa berlaku token sesi
 * @param {string|undefined|null} token
 * @returns {Promise<{ id: number|null, username: string, role: string, iat: number, exp: number }|null>}
 */
export async function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSignature] = parts;
  if (!encodedPayload || !providedSignature) return null;

  try {
    const expectedSignature = await signHmac(encodedPayload);
    if (!timingSafeStringEqual(providedSignature, expectedSignature)) {
      return null;
    }

    const decodedStr = new TextDecoder().decode(base64UrlToBytes(encodedPayload));
    const payload = JSON.parse(decodedStr);

    if (!payload || !payload.username || !payload.role) {
      return null;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp <= nowSeconds) {
      return null;
    }

    return {
      id: payload.id ?? null,
      username: String(payload.username),
      role: normalizeRole(payload.role),
      ...(payload.nama ? { nama: String(payload.nama) } : {}),
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge,
  };
}

/**
 * Menentukan daftar role yang diizinkan untuk halaman UI tertentu.
 * Mengembalikan null jika halaman bersifat publik.
 * @param {string} pathname
 * @returns {string[]|null}
 */
export function getAllowedRolesForPage(pathname) {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return ['admin'];
  }
  if (pathname === '/pos' || pathname.startsWith('/pos/')) {
    return ['admin', 'kasir'];
  }
  if (pathname === '/gate' || pathname.startsWith('/gate/')) {
    return ['admin', 'gate'];
  }
  return null;
}

/**
 * Menentukan daftar role yang diizinkan untuk endpoint API tertentu.
 * Mengembalikan null jika endpoint bersifat publik.
 * @param {string} pathname
 * @param {string} method
 * @param {URLSearchParams} [searchParams]
 * @returns {string[]|null}
 */
export function getAllowedRolesForApi(pathname, method, searchParams) {
  const upperMethod = String(method || 'GET').toUpperCase();

  // Endpoint publik eksplisit
  if (pathname === '/api/promos/validate' || pathname.startsWith('/api/promos/validate/')) {
    return null;
  }

  // Manajemen tiket: GET publik (/order), mutasi khusus admin
  if (pathname === '/api/tickets' || pathname.startsWith('/api/tickets/')) {
    return upperMethod === 'GET' ? null : ['admin'];
  }

  // Konfigurasi detail acara: GET publik, mutasi khusus admin
  if (pathname === '/api/event' || pathname.startsWith('/api/event/')) {
    return upperMethod === 'GET' ? null : ['admin'];
  }

  // Manajemen add-on: GET publik (/order/addons), mutasi khusus admin
  if (pathname === '/api/addons' || pathname.startsWith('/api/addons/')) {
    return upperMethod === 'GET' ? null : ['admin'];
  }

  // Manajemen daftar & pembuatan promo: khusus admin
  if (pathname === '/api/promos' || pathname.startsWith('/api/promos/')) {
    return ['admin'];
  }

  // Laporan penjualan: khusus admin
  if (pathname === '/api/reports' || pathname.startsWith('/api/reports/')) {
    return ['admin'];
  }

  // Gate verification: khusus admin & petugas gate
  if (pathname === '/api/gate' || pathname.startsWith('/api/gate/')) {
    return ['admin', 'gate'];
  }

  // Pembatalan tagihan pembayaran kasir: khusus admin & kasir
  if (pathname === '/api/payments/cancel' || pathname.startsWith('/api/payments/cancel/')) {
    return ['admin', 'kasir'];
  }

  // Transaksi: GET single invoice publik (untuk halaman /order/success/[invoice]),
  // daftar seluruh transaksi & POST kasir PoS khusus admin & kasir
  if (pathname === '/api/transactions' || pathname.startsWith('/api/transactions/')) {
    if (upperMethod === 'GET') {
      const hasInvoice = Boolean(
        searchParams?.get('invoice') || searchParams?.get('no_invoice')
      );
      return hasInvoice ? null : ['admin', 'kasir'];
    }
    return ['admin', 'kasir'];
  }

  return null;
}

export function isRoleAllowed(role, allowedRoles) {
  if (!Array.isArray(allowedRoles)) return true;
  const normalized = normalizeRole(role);
  return allowedRoles.includes(normalized);
}

export function getDefaultRouteForRole(role) {
  const normalized = normalizeRole(role);
  if (normalized === 'admin') return '/admin';
  if (normalized === 'kasir') return '/pos';
  if (normalized === 'gate') return '/gate';
  return '/order';
}
