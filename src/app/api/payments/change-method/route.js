/**
 * ============================================================================
 * MODUL          : API Route Ubah Metode Pembayaran (payments/change-method/route.js)
 * DESKRIPSI      : Mengubah metode pembayaran (QRIS <-> VA BCA/BNI/BRI) pada
 *                  invoice PENDING yang sama tanpa membuat pesanan baru dan
 *                  tanpa mengurangi kuota tiket atau stok add-on lagi.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import { PaymentController } from '@/controllers/PaymentController';

export async function POST(request) {
  try {
    const body = await request.json();
    const noInvoice =
      body.no_invoice || body.noInvoice || body.invoice || body.order_id;
    const metode =
      body.metode_pembayaran || body.method || body.payment_method;
    const vaBank = body.va_bank || body.vaBank || body.bank || 'bca';

    if (!noInvoice || !metode) {
      return NextResponse.json(
        {
          success: false,
          message: 'Nomor invoice dan metode pembayaran baru wajib disertakan.',
        },
        { status: 400 }
      );
    }

    const controller = new PaymentController();
    const result = await controller.changePaymentMethod(noInvoice, metode, {
      vaBank,
    });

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
    console.error('Terjadi galat pada POST /api/payments/change-method:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengubah metode pembayaran. Silakan coba lagi.',
        error: error.message,
      },
      { status: 502 }
    );
  }
}
