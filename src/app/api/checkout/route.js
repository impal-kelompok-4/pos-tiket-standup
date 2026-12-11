/**
 * ============================================================================
 * MODUL          : API Route Checkout Pemesanan Mandiri Daring (checkout/route.js)
 * REFERENSI      : DPPL-01 CLS-10 / SKPL KF-04, KF-11
 * PENGEMBANG     : Ariel Ahnaf Kusuma (103112400050)
 * DESKRIPSI      : Endpoint API untuk memproses checkout mandiri daring oleh
 *                  penonton (pemilihan tiket, add-on, dan inisiasi pembayaran).
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import pool from '@/config/db';
import { OrderController } from '@/controllers/OrderController';
import { PaymentController } from '@/controllers/PaymentController';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth';
import { validateTicketTierLimits } from '@/lib/orderLimits';

export async function POST(request) {
  try {
    const body = await request.json();
    const customer = body.customer || body;

    const nama_pemesan = customer.nama_pemesan || customer.nama;
    const email_pemesan = customer.email_pemesan || customer.email;
    const no_telp_pemesan =
      customer.no_telp_pemesan || customer.phone || customer.no_telp;
    const metode_pembayaran = customer.metode_pembayaran || 'QRIS';

    if (!nama_pemesan || !email_pemesan || !no_telp_pemesan) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data pemesan wajib lengkap (nama, email, nomor telepon).',
        },
        { status: 400 }
      );
    }

    const tickets =
      body.tickets ||
      body.cart?.tickets ||
      (Array.isArray(body.items)
        ? body.items.filter((i) => i.type !== 'addon')
        : []);

    const addons =
      body.addons ||
      body.cart?.addons ||
      (Array.isArray(body.items)
        ? body.items.filter((i) => i.type === 'addon')
        : []);

    if (tickets.length === 0 && addons.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Keranjang belanja tidak boleh kosong.',
        },
        { status: 400 }
      );
    }

    // Validasi batas maksimal 4 tiket per kategori dalam satu transaksi (SKPL 2.4 & 5.4)
    const ticketLimitCheck = validateTicketTierLimits(tickets);
    if (!ticketLimitCheck.valid) {
      return NextResponse.json(
        {
          success: false,
          message: ticketLimitCheck.message,
        },
        { status: 400 }
      );
    }

    const rawEventId = body.eventId !== undefined ? body.eventId : body.event_id;
    const requestedEventId =
      rawEventId !== undefined && rawEventId !== null && rawEventId !== '' && !Number.isNaN(Number(rawEventId))
        ? Number(rawEventId)
        : null;
    let resolvedEventInfo = null;

    // Validasi status aktif acara & kesesuaian event_id item saat eventId disertakan
    if (requestedEventId !== null) {
      try {
        const [eventRows] = await pool.execute(
          'SELECT id, nama_acara, tanggal_acara, jam_mulai, lokasi, is_event_active FROM EVENT_CONFIG WHERE id = ? LIMIT 1',
          [requestedEventId]
        );
        if (eventRows && eventRows.length > 0) {
          const ev = eventRows[0];
          if (!ev.is_event_active) {
            return NextResponse.json(
              {
                success: false,
                message: 'Acara yang dipilih sedang tidak aktif atau sudah ditutup.',
              },
              { status: 400 }
            );
          }
          resolvedEventInfo = {
            id: Number(ev.id),
            namaAcara: ev.nama_acara,
            tanggalAcara: ev.tanggal_acara,
            jamMulai: ev.jam_mulai,
            lokasi: ev.lokasi,
          };
        }

        if (tickets.length > 0) {
          const ticketIds = tickets.map((t) => Number(t.id || t.ticketId || t.tierId)).filter(Boolean);
          if (ticketIds.length > 0) {
            const placeholders = ticketIds.map(() => '?').join(',');
            const [tRows] = await pool.execute(
              `SELECT id, event_id FROM TIKET WHERE id IN (${placeholders})`,
              ticketIds
            );
            const mismatched = (tRows || []).find(
              (r) => r.event_id !== undefined && r.event_id !== null && Number(r.event_id) !== requestedEventId
            );
            if (mismatched) {
              return NextResponse.json(
                {
                  success: false,
                  message: 'Terdapat tiket yang tidak sesuai dengan acara yang dipilih.',
                },
                { status: 400 }
              );
            }
          }
        }

        if (addons.length > 0) {
          const addonIds = addons.map((a) => Number(a.id || a.addonId)).filter(Boolean);
          if (addonIds.length > 0) {
            const placeholders = addonIds.map(() => '?').join(',');
            const [aRows] = await pool.execute(
              `SELECT id, event_id FROM ADDON WHERE id IN (${placeholders})`,
              addonIds
            );
            const mismatched = (aRows || []).find(
              (r) => r.event_id !== undefined && r.event_id !== null && Number(r.event_id) !== requestedEventId
            );
            if (mismatched) {
              return NextResponse.json(
                {
                  success: false,
                  message: 'Terdapat produk add-on yang tidak sesuai dengan acara yang dipilih.',
                },
                { status: 400 }
              );
            }
          }
        }
      } catch (validationErr) {
        if (
          validationErr.code !== 'ECONNREFUSED' &&
          !validationErr.message?.includes('ECONNREFUSED') &&
          validationErr.code !== 'ER_BAD_FIELD_ERROR'
        ) {
          throw validationErr;
        }
      }
    }

    const orderController = new OrderController();

    // Tambahkan tiket ke keranjang
    for (const t of tickets) {
      const ticketId = t.id || t.ticketId || t.tierId;
      const qty = Number(t.qty || t.quantity) || 1;
      const added = await orderController.addToCart(ticketId, qty);
      if (!added) {
        return NextResponse.json(
          {
            success: false,
            message: `Sisa kuota tiket ID ${ticketId} tidak mencukupi permintaan ${qty}.`,
          },
          { status: 400 }
        );
      }
    }

    // Tambahkan add-on ke keranjang
    for (const a of addons) {
      const addonId = a.id || a.addonId;
      const qty = Number(a.qty || a.quantity) || 1;
      const added = await orderController.addAddon(addonId, qty);
      if (!added) {
        return NextResponse.json(
          {
            success: false,
            message: `Stok produk add-on ID ${addonId} tidak mencukupi permintaan ${qty}.`,
          },
          { status: 400 }
        );
      }
    }

    const rawAdminFee =
      body.admin_fee !== undefined
        ? body.admin_fee
        : body.adminFee !== undefined
        ? body.adminFee
        : 0;
    const admin_fee = Number(rawAdminFee);

    if (Number.isNaN(admin_fee) || admin_fee < 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Biaya layanan (admin_fee) tidak valid.',
        },
        { status: 400 }
      );
    }

    const session = await verifySessionToken(
      request.cookies?.get?.(SESSION_COOKIE_NAME)?.value
    );

    // Proses checkout mandiri
    const checkoutResult = await orderController.checkout({
      nama_pemesan,
      email_pemesan,
      no_telp_pemesan,
      metode_pembayaran,
      id_pengguna: customer.id_pengguna ?? body.id_pengguna ?? session?.id ?? null,
      kode_promo: body.kode_promo || body.promoCode || null,
      admin_fee,
      ...(requestedEventId !== null ? { eventId: requestedEventId } : {}),
    });

    if (!checkoutResult.success) {
      return NextResponse.json(
        {
          success: false,
          message: checkoutResult.message,
        },
        { status: 400 }
      );
    }

    // Inisiasi pembayaran (Midtrans QRIS/VA Sandbox/Production atau simulasi fallback)
    const vaBank = customer.va_bank || body.va_bank || body.vaBank || 'bca';
    const paymentController = new PaymentController();
    let paymentInfo;
    try {
      paymentInfo = await paymentController.initiatePayment(
        checkoutResult.noInvoice,
        metode_pembayaran,
        {
          grossAmount: checkoutResult.totalBayar,
          vaBank,
          customer: {
            nama_pemesan,
            email_pemesan,
            no_telp_pemesan,
          },
          expiryDurationMinutes: 15,
        }
      );
    } catch (paymentErr) {
      // Rollback kuota tiket, stok add-on, dan promo agar tidak terpakai jika Midtrans gagal
      try {
        await paymentController.webhookNotification(
          checkoutResult.noInvoice,
          'EXPIRED'
        );
      } catch {
        // Abaikan galat sekunder saat rollback
      }
      return NextResponse.json(
        {
          success: false,
          message:
            'Gagal membuat tagihan pembayaran ke Midtrans. Kuota telah dikembalikan, silakan coba lagi.',
          error: paymentErr.message,
        },
        { status: 502 }
      );
    }

    checkoutResult.payment = paymentInfo;
    if (resolvedEventInfo) {
      checkoutResult.event = resolvedEventInfo;
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Checkout pemesanan mandiri berhasil dibuat.',
        data: checkoutResult,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Terjadi galat pada POST /api/checkout:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat memproses checkout.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
