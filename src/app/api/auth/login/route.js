/**
 * ============================================================================
 * MODUL          : API Route Autentikasi Login (route.js)
 * REFERENSI      : DPPL-01 Bab 2.4 & SKPL KF-01 (Autentikasi Pengguna)
 * PENGEMBANG     : 1. Ariel Ahnaf Kusuma (103112400050) - Endpoint Handler
 *                  2. Abisar Fathir (103112400068) - Integrasi Database
 * DESKRIPSI      : Endpoint POST /api/auth/login untuk memproses autentikasi pengguna
 *                  dengan memanggil method login() pada entitas Pengguna.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import Pengguna from '@/models/Pengguna';
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  getSessionCookieOptions,
} from '@/lib/auth';

export async function POST(request) {
  try {
    const body = await request.json();
    const username = body.username ?? body.email;
    const { password } = body;

    // Validasi input kelengkapan parameter
    if (!username || !password) {
      return NextResponse.json(
        {
          success: false,
          message: 'Email dan password wajib diisi.',
        },
        { status: 400 }
      );
    }

    // Eksekusi method login pada class Pengguna
    const user = await Pengguna.login(String(username).trim(), password);

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: 'Email atau password tidak sesuai.',
        },
        { status: 401 }
      );
    }

    const userData = user.toJSON();
    const sessionToken = await createSessionToken(userData);

    // Berhasil autentikasi + set cookie sesi HttpOnly bertanda tangan
    const response = NextResponse.json(
      {
        success: true,
        message: 'Autentikasi berhasil.',
        data: userData,
      },
      { status: 200 }
    );

    response.cookies.set(
      SESSION_COOKIE_NAME,
      sessionToken,
      getSessionCookieOptions()
    );

    return response;
  } catch (error) {
    console.error('Terjadi galat pada API Login:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal terhubung ke basis data atau server internal bermasalah.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
