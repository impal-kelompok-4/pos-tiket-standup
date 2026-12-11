/**
 * ============================================================================
 * MODUL          : API Route Pemeriksaan Sesi Aktif (auth/me/route.js)
 * REFERENSI      : DPPL-01 CLS-01 / SKPL KF-01
 * DESKRIPSI      : Memverifikasi cookie sesi HttpOnly dan mengembalikan
 *                  identitas serta role pengguna yang sedang masuk.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import pool from '@/config/db';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth';

export async function GET(request) {
  try {
    const token = request.cookies?.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionToken(token);

    if (!session) {
      return NextResponse.json(
        {
          success: true,
          authenticated: false,
          data: null,
        },
        { status: 200 }
      );
    }

    let nama = session.nama || null;
    if (!nama && session.role === 'customer' && session.id) {
      try {
        const [rows] = await pool.execute(
          'SELECT nama_lengkap FROM PENGGUNA WHERE id = ? LIMIT 1',
          [session.id]
        );
        if (rows && rows.length > 0 && rows[0].nama_lengkap) {
          nama = String(rows[0].nama_lengkap).trim();
        }
      } catch {
        // Biarkan tanpa nama bila DB tidak tersedia
      }
    }

    return NextResponse.json(
      {
        success: true,
        authenticated: true,
        data: {
          id: session.id,
          username: session.username,
          role: session.role,
          ...(nama ? { nama } : {}),
        },
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      {
        success: true,
        authenticated: false,
        data: null,
      },
      { status: 200 }
    );
  }
}
