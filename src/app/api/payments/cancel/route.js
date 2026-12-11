/**
 * ============================================================================
 * MODUL          : API Route Pembatalan Tagihan QRIS (payments/cancel/route.js)
 * DESKRIPSI      : Endpoint terproteksi (Kasir/Admin) untuk membatalkan tagihan
 *                  QRIS PENDING sekaligus mengirim permintaan cancel ke Midtrans
 *                  Core API dan memulihkan kuota tiket, stok add-on, dan promo.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import { PaymentController } from '@/controllers/PaymentController';

export async function POST(request) {
  try {
    const body = await request.json();
    const noInvoice =
      body.no_invoice || body.noInvoice || body.invoice || body.order_id;

    if (!noInvoice || !String(noInvoice).trim()) {
      return NextResponse.json(
        {
          success: false,
          message: 'Nomor invoice wajib disertakan untuk membatalkan tagihan.',
        },
        { status: 400 }
      );
    }

    const controller = new PaymentController();
    const result = await controller.cancelMidtransTransaction(noInvoice);

    if (!result.success) {
      const httpStatus = result.notFound
        ? 404
        : result.conflict
        ? 409
        : 400;

      return NextResponse.json(
        {
          success: false,
          message: result.message,
          data: result,
        },
        { status: httpStatus }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: result.message,
        data: result,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada POST /api/payments/cancel:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membatalkan tagihan pembayaran.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
