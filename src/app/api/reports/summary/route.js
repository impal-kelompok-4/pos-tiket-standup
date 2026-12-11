/**
 * ============================================================================
 * MODUL          : API Route Ringkasan Laporan Penjualan (reports/summary/route.js)
 * REFERENSI      : DPPL-01 CLS-15 / SKPL KF-13
 * PENGEMBANG     : Abisar Fathir (103112400068)
 * DESKRIPSI      : Endpoint API GET untuk menyajikan agregasi omzet total,
 *                  total tiket terjual, total transaksi, dan omzet harian.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import { ReportController } from '@/controllers/ReportController';

export async function GET(request) {
  const searchParams = request?.url ? new URL(request.url).searchParams : null;
  const eventIdParam = searchParams?.get('eventId') || searchParams?.get('event_id');
  const startDate = searchParams?.get('startDate') || searchParams?.get('start_date') || null;
  const endDate = searchParams?.get('endDate') || searchParams?.get('end_date') || null;
  const dateRange = startDate || endDate ? { startDate, endDate } : null;

  try {
    const reportController = new ReportController();
    let summary;
    if (eventIdParam === 'all') {
      summary = dateRange
        ? await reportController.fetchReportData('all', dateRange)
        : await reportController.fetchReportData('all');
    } else if (eventIdParam && !Number.isNaN(Number(eventIdParam))) {
      summary = dateRange
        ? await reportController.fetchReportData(Number(eventIdParam), dateRange)
        : await reportController.fetchReportData(Number(eventIdParam));
    } else {
      summary = dateRange
        ? await reportController.fetchReportData(null, dateRange)
        : await reportController.fetchReportData();
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Ringkasan laporan penjualan berhasil diambil.',
        data: summary,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada GET /api/reports/summary:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil data ringkasan laporan penjualan.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
