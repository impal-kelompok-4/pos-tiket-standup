/**
 * ============================================================================
 * MODUL          : API Route Payment Gateway Webhook (payments/webhook/route.js)
 * REFERENSI      : DPPL-01 CLS-11 / Use Case #4 / SKPL KF-05, KF-06
 * DESKRIPSI      : Endpoint callback webhook pembayaran daring untuk memperbarui
 *                  status transaksi (PENDING -> PAID / EXPIRED), menerbitkan
 *                  e-tiket unik (TIKET_ITEM) secara idempoten saat PAID, dan
 *                  mengembalikan kuota tiket/add-on/promo saat EXPIRED/FAILED.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import { PaymentController } from '@/controllers/PaymentController';
import { Transaksi } from '@/models/Transaksi';
import {
  getMidtransMode,
  isMidtransConfigured,
  mapMidtransStatus,
  verifySignatureKey,
} from '@/lib/midtrans';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const invoice =
    searchParams.get('invoice') ||
    searchParams.get('no_invoice') ||
    searchParams.get('order_id');
  const syncGateway = searchParams.get('sync_gateway') === 'true';

  try {
    if (!invoice || !String(invoice).trim()) {
      return NextResponse.json(
        {
          success: false,
          message: 'Parameter query invoice wajib disertakan.',
        },
        { status: 400 }
      );
    }

    const controller = new PaymentController();
    if (syncGateway && isMidtransConfigured()) {
      await controller.syncStatusWithMidtrans(invoice);
    }
    const statusData = await controller.getPaymentStatus(invoice);

    if (!statusData) {
      return NextResponse.json(
        {
          success: false,
          message: `Transaksi dengan nomor invoice "${invoice}" tidak ditemukan.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Status pembayaran transaksi berhasil diambil.',
        data: {
          ...statusData,
          gateway_mode: getMidtransMode(),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada GET /api/payments/webhook:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memeriksa status pembayaran transaksi.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const configuredSecret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (configuredSecret) {
      const providedSecret =
        request.headers.get('x-webhook-secret') ||
        request.headers.get('x-callback-token');
      if (providedSecret !== configuredSecret) {
        return NextResponse.json(
          {
            success: false,
            message: 'Token otentikasi webhook tidak valid.',
          },
          { status: 401 }
        );
      }
    }

    const body = await request.json();
    const noInvoice =
      body.no_invoice || body.noInvoice || body.invoice || body.order_id;
    const rawStatus =
      body.status || body.status_transaksi || body.transaction_status;

    if (!noInvoice || !rawStatus) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Parameter no_invoice (atau order_id) dan status pembayaran wajib disertakan.',
        },
        { status: 400 }
      );
    }

    // Verifikasi signature_key SHA-512 resmi Midtrans saat MIDTRANS_SERVER_KEY aktif
    const midtransConfigured = isMidtransConfigured();
    const hasMidtransSignature = Boolean(body.signature_key);
    if (midtransConfigured && (hasMidtransSignature || !configuredSecret)) {
      const isSignatureValid = verifySignatureKey({
        orderId: body.order_id || noInvoice,
        statusCode: body.status_code,
        grossAmount: body.gross_amount,
        signatureKey: body.signature_key,
      });

      if (!isSignatureValid) {
        return NextResponse.json(
          {
            success: false,
            message: 'Signature webhook Midtrans tidak valid.',
          },
          { status: 401 }
        );
      }
    }

    const effectiveStatus = body.fraud_status
      ? mapMidtransStatus(rawStatus, body.fraud_status) || rawStatus
      : rawStatus;

    // Petakan midtrans_order_id (misal INV-...-M2 setelah ubah metode bayar) kembali ke no_invoice
    let resolvedInvoice = String(noInvoice).trim();

    // Balas 200 OK untuk uji coba "Test notification URL" resmi dari Midtrans Dashboard
    if (resolvedInvoice.startsWith('payment_notif_test_')) {
      return NextResponse.json(
        {
          success: true,
          message: 'Test notification webhook Midtrans berhasil diterima.',
          data: { order_id: resolvedInvoice, status: rawStatus },
        },
        { status: 200 }
      );
    }
    if (/-M\d+$/.test(resolvedInvoice)) {
      const matchedTrx = await Transaksi.findByMidtransOrderId(resolvedInvoice);
      if (matchedTrx?.no_invoice) {
        resolvedInvoice = matchedTrx.no_invoice;
      } else {
        resolvedInvoice = resolvedInvoice.replace(/-M\d+$/, '');
      }
    }

    const controller = new PaymentController();
    const incomingGatewayOrderId = body.order_id ? String(body.order_id).trim() : '';
    const result = await controller.webhookNotification(resolvedInvoice, effectiveStatus, {
      gatewayOrderId: incomingGatewayOrderId,
    });

    if (!result.success) {
      const httpStatus = result.invalidStatus
        ? 400
        : result.notFound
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
    console.error('Terjadi galat pada POST /api/payments/webhook:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat memproses webhook pembayaran.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
