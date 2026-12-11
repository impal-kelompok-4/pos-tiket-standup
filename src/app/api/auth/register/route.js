/**
 * ============================================================================
 * MODUL          : API Route Registrasi Customer (auth/register/route.js)
 * DESKRIPSI      : POST /api/auth/register membuat akun customer di tabel
 *                  PENGGUNA (password ter-hash) lalu menerbitkan cookie sesi.
 *                  Role selalu 'customer' dan tidak pernah dibaca dari body.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import Pengguna from '@/models/Pengguna';
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  getSessionCookieOptions,
} from '@/lib/auth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  try {
    const body = await request.json();
    const nama = String(body.nama || '').trim();
    const email = String(body.email || '').trim();
    const password = String(body.password || '');

    if (!nama || !email || !password) {
      return NextResponse.json(
        { success: false, message: 'Nama, email, dan password wajib diisi.' },
        { status: 400 }
      );
    }
    if (!EMAIL_REGEX.test(email) || email.length > 100) {
      return NextResponse.json(
        { success: false, message: 'Format email tidak valid.' },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { success: false, message: 'Password minimal 6 karakter.' },
        { status: 400 }
      );
    }

    let user;
    try {
      user = await Pengguna.register({ nama, email, password });
    } catch (err) {
      if (err.code === 'EMAIL_EXISTS') {
        return NextResponse.json(
          { success: false, message: 'Email sudah terdaftar. Silakan login.' },
          { status: 409 }
        );
      }
      throw err;
    }

    const userData = { ...user.toJSON(), nama };
    const token = await createSessionToken(userData);
    const response = NextResponse.json(
      { success: true, message: 'Akun berhasil dibuat.', data: userData },
      { status: 201 }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error('Terjadi galat pada API Register:', error);
    return NextResponse.json(
      { success: false, message: 'Gagal membuat akun. Server bermasalah.' },
      { status: 500 }
    );
  }
}
