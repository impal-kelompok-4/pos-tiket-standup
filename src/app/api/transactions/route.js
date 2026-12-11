/**
 * ============================================================================
 * MODUL          : API Route Transaksi Kasir PoS & Online (transactions/route.js)
 * REFERENSI      : DPPL-01 CLS-09 / SKPL KF-01, KF-02
 * PENGEMBANG     : Ariel Ahnaf Kusuma (103112400050)
 * DESKRIPSI      : Endpoint API untuk memproses transaksi penjualan kasir PoS
 *                  (pembayaran tunai dan kembalian), inisiasi transaksi pending,
 *                  serta mengambil daftar riwayat transaksi.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import pool from '@/config/db';
import { TransactionController } from '@/controllers/TransactionController';
import { PaymentController } from '@/controllers/PaymentController';
import { TiketItem } from '@/models/TiketItem';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth';
import {
  getMidtransMode,
  isMidtransConfigured,
  parseMidtransExpiryToIso,
} from '@/lib/midtrans';
import { validateTicketTierLimits } from '@/lib/orderLimits';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const invoice = searchParams.get('invoice') || searchParams.get('no_invoice');
  const includeTickets = searchParams.get('include_tickets') === 'true';
  const includeEvent = searchParams.get('include_event') === 'true';
  const includeTier = searchParams.get('include_tier') === 'true';
  const includeDetails = searchParams.get('include_details') === 'true';
  const syncGateway = searchParams.get('sync_gateway') === 'true';
  const eventIdParam = searchParams.get('eventId') || searchParams.get('event_id');
  const startDate = searchParams.get('startDate') || searchParams.get('start_date') || null;
  const endDate = searchParams.get('endDate') || searchParams.get('end_date') || null;
  const dateRange = startDate || endDate ? { startDate, endDate } : null;

  try {
    const controller = new TransactionController();

    if (invoice) {
      if (syncGateway && isMidtransConfigured()) {
        const paymentController = new PaymentController();
        await paymentController.syncStatusWithMidtrans(invoice);
      }

      const trx = await controller.getTransaction(invoice);
      if (!trx) {
        return NextResponse.json(
          {
            success: false,
            message: `Transaksi dengan nomor invoice "${invoice}" tidak ditemukan.`,
          },
          { status: 404 }
        );
      }

      const trxData = typeof trx.toJSON === 'function' ? trx.toJSON() : trx;
      trxData.gateway_mode = getMidtransMode();
      if (trxData.payment_expires_at) {
        trxData.payment_expires_at_iso = parseMidtransExpiryToIso(
          trxData.payment_expires_at
        );
      }
      if (includeTickets) {
        const issuedTickets = await TiketItem.findByInvoice(invoice);
        let tierByCode = null;
        if (includeTier && issuedTickets.length > 0) {
          try {
            const [tierRows] = await pool.execute(
              `
                SELECT ti.kode_tiket, tk.id AS tier_id, tk.tier AS tier_name
                FROM TIKET_ITEM ti
                JOIN TRANSAKSI_DETAIL td ON ti.id_detail = td.id_detail
                LEFT JOIN TIKET tk ON td.id_tiket = tk.id
                WHERE td.no_invoice = ?
              `,
              [invoice]
            );
            tierByCode = new Map(
              (tierRows || []).map((r) => [
                r.kode_tiket,
                { tierId: r.tier_id ? Number(r.tier_id) : null, tierName: r.tier_name || null },
              ])
            );
          } catch {
            tierByCode = null;
          }
        }
        trxData.tickets = issuedTickets.map((t) => {
          const base = typeof t.toJSON === 'function' ? t.toJSON() : t;
          const meta = tierByCode?.get(base.kode_tiket);
          return meta ? { ...base, ...meta } : base;
        });
      }

      if (includeEvent) {
        try {
          const [evRows] = await pool.execute(
            `
              SELECT e.id, e.nama_acara, e.tanggal_acara, e.jam_mulai, e.lokasi
              FROM TRANSAKSI_DETAIL td
              LEFT JOIN TIKET tk ON td.id_tiket = tk.id
              LEFT JOIN ADDON ad ON td.id_addon = ad.id
              JOIN EVENT_CONFIG e ON e.id = COALESCE(tk.event_id, ad.event_id)
              WHERE td.no_invoice = ?
              LIMIT 1
            `,
            [invoice]
          );
          if (evRows && evRows.length > 0) {
            trxData.event = {
              id: Number(evRows[0].id),
              namaAcara: evRows[0].nama_acara,
              tanggalAcara: evRows[0].tanggal_acara,
              jamMulai: evRows[0].jam_mulai,
              lokasi: evRows[0].lokasi,
            };
          }
        } catch {
          // Abaikan jika tabel/kolom belum tersedia pada mode offline
        }
      }

      if (includeDetails) {
        try {
          const [detailRows] = await pool.execute(
            `
              SELECT td.id_detail, td.id_tiket, td.id_addon, td.kuantitas, td.subtotal,
                     tk.tier AS ticket_tier, tk.harga AS ticket_price,
                     ad.nama_item AS addon_name, ad.harga AS addon_price
              FROM TRANSAKSI_DETAIL td
              LEFT JOIN TIKET tk ON td.id_tiket = tk.id
              LEFT JOIN ADDON ad ON td.id_addon = ad.id
              WHERE td.no_invoice = ?
              ORDER BY td.id_detail ASC
            `,
            [invoice]
          );
          trxData.items = (detailRows || []).map((r) => {
            const isAddon = r.id_addon !== null && r.id_addon !== undefined;
            const qty = Number(r.kuantitas) || 1;
            const lineSubtotal = Number(r.subtotal) || 0;
            const unitPrice = isAddon
              ? Number(r.addon_price) || Math.round(lineSubtotal / qty)
              : Number(r.ticket_price) || Math.round(lineSubtotal / qty);
            return {
              id: isAddon ? Number(r.id_addon) : Number(r.id_tiket),
              type: isAddon ? 'addon' : 'ticket',
              name: isAddon
                ? r.addon_name || 'Produk Add-on'
                : `Tiket ${r.ticket_tier || 'Stand-Up'}`,
              tierName: isAddon ? null : r.ticket_tier || 'Tiket',
              price: unitPrice,
              qty,
              subtotal: lineSubtotal,
            };
          });
          if (trxData.kode_promo) {
            const [promoRows] = await pool.execute(
              'SELECT nominal_potongan FROM PROMO WHERE kode_promo = ? LIMIT 1',
              [trxData.kode_promo]
            );
            if (promoRows && promoRows.length > 0) {
              trxData.promo_discount = Number(promoRows[0].nominal_potongan) || 0;
            }
          }
        } catch {
          // Abaikan bila tabel/kolom tidak tersedia pada mode mock parsial
        }
      }

      return NextResponse.json(
        {
          success: true,
          message: 'Data transaksi berhasil diambil.',
          data: trxData,
        },
        { status: 200 }
      );
    }

    const transactions =
      eventIdParam && eventIdParam !== 'all' && !Number.isNaN(Number(eventIdParam))
        ? dateRange
          ? await controller.getTransactionsByEvent(Number(eventIdParam), dateRange)
          : await controller.getTransactionsByEvent(Number(eventIdParam))
        : dateRange
        ? await controller.getAllTransactions(dateRange)
        : await controller.getAllTransactions();
    const data = transactions.map((t) =>
      typeof t.toJSON === 'function' ? t.toJSON() : t
    );

    return NextResponse.json(
      {
        success: true,
        message: 'Daftar riwayat transaksi berhasil diambil.',
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada GET /api/transactions:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil riwayat transaksi.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    let items = body.items;

    if (!Array.isArray(items) && (Array.isArray(body.tickets) || Array.isArray(body.addons))) {
      const ticketItems = Array.isArray(body.tickets)
        ? body.tickets.map((t) => ({ ...t, type: 'ticket' }))
        : [];
      const addonItems = Array.isArray(body.addons)
        ? body.addons.map((a) => ({ ...a, type: 'addon' }))
        : [];
      items = [...ticketItems, ...addonItems];
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Daftar item belanja (items) wajib disertakan.',
        },
        { status: 400 }
      );
    }

    // Validasi batas maksimal 4 tiket per kategori dalam satu transaksi (SKPL 2.4 & 5.4)
    const ticketLimitCheck = validateTicketTierLimits(items);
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
      rawEventId !== undefined &&
      rawEventId !== null &&
      rawEventId !== '' &&
      !Number.isNaN(Number(rawEventId))
        ? Number(rawEventId)
        : null;
    let resolvedEventInfo = null;

    if (requestedEventId !== null) {
      if (!Number.isInteger(requestedEventId) || requestedEventId <= 0) {
        return NextResponse.json(
          { success: false, message: 'Acara yang dipilih tidak valid.' },
          { status: 400 }
        );
      }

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

        const ticketIds = items
          .filter((i) => i.type !== 'addon')
          .map((i) => Number(i.id || i.ticketId || i.tierId))
          .filter(Boolean);
        if (ticketIds.length > 0) {
          const placeholders = ticketIds.map(() => '?').join(',');
          const [tRows] = await pool.execute(
            `SELECT id, event_id FROM TIKET WHERE id IN (${placeholders})`,
            ticketIds
          );
          const mismatched = (tRows || []).find(
            (r) =>
              r.event_id !== undefined &&
              r.event_id !== null &&
              Number(r.event_id) !== requestedEventId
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

        const addonIds = items
          .filter((i) => i.type === 'addon')
          .map((i) => Number(i.id || i.addonId))
          .filter(Boolean);
        if (addonIds.length > 0) {
          const placeholders = addonIds.map(() => '?').join(',');
          const [aRows] = await pool.execute(
            `SELECT id, event_id FROM ADDON WHERE id IN (${placeholders})`,
            addonIds
          );
          const mismatched = (aRows || []).find(
            (r) =>
              r.event_id !== undefined &&
              r.event_id !== null &&
              Number(r.event_id) !== requestedEventId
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

    const session = await verifySessionToken(
      request.cookies?.get?.(SESSION_COOKIE_NAME)?.value
    );

    const controller = new TransactionController();

    // Tambahkan setiap item ke dalam transaksi
    for (const item of items) {
      const qty = Number(item.qty || item.kuantitas) || 1;
      const itemId = item.id || item.ticketId || item.addonId;

      if (!itemId) {
        return NextResponse.json(
          {
            success: false,
            message: 'Setiap item wajib memiliki ID tiket atau add-on yang valid.',
          },
          { status: 400 }
        );
      }

      if (item.type === 'addon') {
        const added = await controller.addAddon(itemId, qty);
        if (!added) {
          return NextResponse.json(
            {
              success: false,
              message: `Stok untuk produk add-on ID ${itemId} tidak mencukupi kuantitas ${qty}.`,
            },
            { status: 400 }
          );
        }
      } else {
        const added = await controller.addItem(itemId, qty);
        if (!added) {
          return NextResponse.json(
            {
              success: false,
              message: `Kuota tiket untuk tier ID ${itemId} tidak mencukupi kuantitas ${qty}.`,
            },
            { status: 400 }
          );
        }
      }
    }

    // Terapkan promo jika kode voucher diberikan
    const promoCode = body.promoCode || body.kode_promo;
    if (promoCode) {
      const promoResult =
        requestedEventId !== null
          ? await controller.applyPromo(promoCode, requestedEventId)
          : await controller.applyPromo(promoCode);
      if (!promoResult.valid) {
        return NextResponse.json(
          {
            success: false,
            message: promoResult.message,
          },
          { status: 400 }
        );
      }
    }

    // Pemrosesan berdasarkan metode pembayaran
    const metode = String(body.metode_pembayaran || 'CASH').toUpperCase();

    if (metode !== 'CASH' || body.status === 'PENDING') {
      const pendingResult = await controller.createPendingTransaction({
        ...body,
        items,
        promoCode,
        id_pengguna: body.id_pengguna ?? session?.id ?? null,
        nama_pemesan: body.nama_pemesan || 'Customer Kasir',
        email_pemesan: body.email_pemesan || 'kasir@standupcomedy.id',
        no_telp_pemesan: body.no_telp_pemesan || '08123456789',
        ...(requestedEventId !== null ? { eventId: requestedEventId } : {}),
      });

      if (!pendingResult.success) {
        return NextResponse.json(
          {
            success: false,
            message: pendingResult.message || 'Gagal membuat tagihan transaksi.',
          },
          { status: 400 }
        );
      }

      const paymentController = new PaymentController();

      if (
        metode === 'QRIS' &&
        isMidtransConfigured() &&
        Number(pendingResult.totalBayar) < 1
      ) {
        try {
          await paymentController.webhookNotification(
            pendingResult.noInvoice,
            'EXPIRED'
          );
        } catch {
          // Abaikan galat sekunder saat rollback
        }
        return NextResponse.json(
          {
            success: false,
            message:
              'Tagihan bernilai Rp 0 tidak dapat menggunakan QRIS Midtrans. Gunakan metode pembayaran Tunai.',
          },
          { status: 400 }
        );
      }

      let paymentInfo;
      try {
        paymentInfo = await paymentController.initiatePayment(
          pendingResult.noInvoice,
          metode,
          {
            grossAmount: pendingResult.totalBayar,
            customer: {
              nama_pemesan: body.nama_pemesan || 'Customer Kasir',
              email_pemesan: body.email_pemesan || 'kasir@standupcomedy.id',
              no_telp_pemesan: body.no_telp_pemesan || '08123456789',
            },
            expiryDurationMinutes: 15,
          }
        );
      } catch (paymentErr) {
        try {
          await paymentController.webhookNotification(
            pendingResult.noInvoice,
            'EXPIRED'
          );
        } catch {
          // Abaikan galat sekunder saat rollback
        }
        return NextResponse.json(
          {
            success: false,
            message:
              'Gagal membuat tagihan QRIS ke Midtrans. Kuota dan stok telah dikembalikan, silakan coba lagi.',
            error: paymentErr.message,
          },
          { status: 502 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: 'Tagihan pembayaran berhasil dibuat. Menunggu pembayaran.',
          data: {
            ...pendingResult,
            payment: paymentInfo,
            ...(resolvedEventInfo ? { event: resolvedEventInfo } : {}),
          },
        },
        { status: 201 }
      );
    }

    // Transaksi Tunai Kasir PoS
    const cashAmount =
      body.cashAmount !== undefined
        ? body.cashAmount
        : body.cash !== undefined
        ? body.cash
        : body.uang_tunai !== undefined
        ? body.uang_tunai
        : body.uang_diterima;

    if (cashAmount === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: 'Nominal pembayaran tunai (cashAmount) wajib disertakan.',
        },
        { status: 400 }
      );
    }

    const customerData = body.customerData || {
      nama_pemesan: body.nama_pemesan,
      email_pemesan: body.email_pemesan,
      no_telp_pemesan: body.no_telp_pemesan,
      id_pengguna: body.id_pengguna ?? session?.id ?? null,
    };

    const paymentResult = await controller.processPayment(
      Number(cashAmount),
      customerData
    );

    if (!paymentResult.success) {
      return NextResponse.json(
        {
          success: false,
          message: paymentResult.message,
          data: paymentResult,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Transaksi kasir PoS berhasil diselesaikan.',
        data: {
          ...paymentResult,
          ...(resolvedEventInfo ? { event: resolvedEventInfo } : {}),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Terjadi galat pada POST /api/transactions:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat memproses transaksi.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
