/**
 * ============================================================================
 * MODUL          : Next.js 16 Route & API RBAC Proxy (src/proxy.js)
 * REFERENSI      : DPPL-01 CLS-01 / SKPL KF-01, KF-07, KF-08
 * DESKRIPSI      : Menegakkan proteksi akses berbasis role (admin, kasir, gate)
 *                  pada halaman (/admin, /pos, /gate) dan endpoint API sensitif
 *                  menggunakan cookie sesi HttpOnly bertanda tangan HMAC-SHA256.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  getAllowedRolesForApi,
  getAllowedRolesForPage,
  isRoleAllowed,
  verifySessionToken,
} from '@/lib/auth';

function extractCookieToken(request) {
  const fromCookies = request.cookies?.get?.(SESSION_COOKIE_NAME)?.value;
  if (fromCookies) return fromCookies;

  const cookieHeader = request.headers?.get?.('cookie');
  if (!cookieHeader) return null;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function proxy(request) {
  const url = request.nextUrl || new URL(request.url);
  const { pathname, searchParams } = url;
  const token = extractCookieToken(request);

  if (pathname.startsWith('/api/')) {
    const allowedRoles = getAllowedRolesForApi(pathname, request.method, searchParams);
    if (allowedRoles === null) {
      return NextResponse.next();
    }

    const session = await verifySessionToken(token);
    if (!session) {
      return NextResponse.json(
        {
          success: false,
          message: 'Autentikasi diperlukan. Silakan login terlebih dahulu.',
        },
        { status: 401 }
      );
    }

    if (!isRoleAllowed(session.role, allowedRoles)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akses ditolak. Role Anda tidak diizinkan mengakses endpoint ini.',
        },
        { status: 403 }
      );
    }

    return NextResponse.next();
  }

  const allowedRoles = getAllowedRolesForPage(pathname);
  if (allowedRoles === null) {
    return NextResponse.next();
  }

  const session = await verifySessionToken(token);
  if (!session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    loginUrl.searchParams.set('reason', 'auth_required');
    return NextResponse.redirect(loginUrl);
  }

  if (!isRoleAllowed(session.role, allowedRoles)) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    loginUrl.searchParams.set('reason', 'forbidden');
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/pos/:path*',
    '/gate/:path*',
    '/api/event/:path*',
    '/api/tickets/:path*',
    '/api/addons/:path*',
    '/api/promos/:path*',
    '/api/reports/:path*',
    '/api/transactions/:path*',
    '/api/payments/cancel/:path*',
    '/api/gate/:path*',
  ],
};
