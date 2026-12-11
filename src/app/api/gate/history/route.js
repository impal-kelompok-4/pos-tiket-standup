/**
 * ============================================================================
 * MODUL          : API Riwayat Gate (gate/history/route.js)
 * DESKRIPSI      : GET /api/gate/history?eventId=N mengembalikan riwayat
 *                  pemindaian permanen sebuah acara beserta ringkasan.
 *                  Akses dibatasi admin dan gate oleh proxy RBAC (/api/gate/*).
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import { GateScanLog } from '@/models/GateScanLog';

export async function GET(request) {
  const eventId = Number(new URL(request.url).searchParams.get('eventId'));
  if (!Number.isInteger(eventId) || eventId <= 0) {
    return NextResponse.json(
      { success: false, message: 'Parameter eventId wajib diisi.' },
      { status: 400 }
    );
  }

  try {
    const [rows, attendance] = await Promise.all([
      GateScanLog.listByEvent(eventId),
      GateScanLog.attendanceSummary(eventId),
    ]);
    const data = rows.map((r) => ({
      id: r.id,
      waktu: r.waktu,
      kodeTiket: r.kode_tiket || r.kode_input,
      kategori: r.kategori || '-',
      hasil: r.hasil,
      sumber: r.sumber,
    }));
    const berhasil = data.filter((r) => r.hasil === 'VALID').length;
    return NextResponse.json({
      success: true,
      data,
      summary: {
        ...attendance,
        totalScan: data.length,
        berhasil,
        ditolak: data.length - berhasil,
      },
    });
  } catch (error) {
    console.error('Terjadi galat pada GET /api/gate/history:', error);
    return NextResponse.json(
      { success: false, message: 'Gagal memuat riwayat gate.' },
      { status: 500 }
    );
  }
}
