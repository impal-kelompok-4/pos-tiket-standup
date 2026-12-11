/**
 * ============================================================================
 * MODUL          : API Route Logout Sesi (auth/logout/route.js)
 * REFERENSI      : DPPL-01 CLS-01 / SKPL KF-01
 * DESKRIPSI      : Menghapus cookie sesi HttpOnly pengguna secara aman.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, getSessionCookieOptions } from '@/lib/auth';

export async function POST() {
  const response = NextResponse.json(
    {
      success: true,
      message: 'Berhasil keluar dari sesi.',
    },
    { status: 200 }
  );

  response.cookies.set(SESSION_COOKIE_NAME, '', getSessionCookieOptions(0));
  return response;
}
