/**
 * ============================================================================
 * MODUL          : API Route Manajemen Tiket (tickets/route.js)
 * REFERENSI      : DPPL-01 CLS-12 / SKPL KF-08
 * PENGEMBANG     : Abisar Fathir (103112400068)
 * DESKRIPSI      : Endpoint API untuk mengambil daftar tier tiket (global atau
 *                  per acara), menambahkan kategori baru, memperbarui detail
 *                  kategori & kuota inline, serta menghapus kategori tiket.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import pool from '@/config/db';
import { EventController } from '@/controllers/EventController';

async function resolveActiveEventId() {
  try {
    const [rows] = await pool.execute(
      'SELECT id FROM EVENT_CONFIG WHERE is_event_active = 1 ORDER BY id ASC LIMIT 1'
    );
    if (rows && rows.length > 0 && rows[0].id) {
      return Number(rows[0].id);
    }
    return 1;
  } catch {
    return 1;
  }
}

export async function GET(request) {
  try {
    const searchParams = request?.url ? new URL(request.url).searchParams : null;
    const eventIdParam = searchParams?.get('eventId') || searchParams?.get('event_id');
    const activeEventOnly = searchParams?.get('activeEvent') === 'true';

    const eventController = new EventController();
    let tickets;

    if (eventIdParam === 'all') {
      tickets = await eventController.getAllTicketsWithQuota();
    } else if (eventIdParam) {
      tickets = await eventController.getTicketsByEvent(Number(eventIdParam));
    } else if (activeEventOnly) {
      const activeId = await resolveActiveEventId();
      tickets = await eventController.getTicketsByEvent(activeId);
    } else {
      tickets = await eventController.getTickets();
    }

    const data = tickets.map((t) => (typeof t.toJSON === 'function' ? t.toJSON() : t));

    return NextResponse.json(
      {
        success: true,
        message: 'Daftar tier tiket berhasil diambil.',
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada GET /api/tickets:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil data tier tiket.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const tierId = body.tierId || body.id || body.ticketId;

    // Mode Tambah Kategori Tiket Baru (tanpa tierId, dengan nama tier)
    if (tierId === undefined && body.tier !== undefined) {
      const tierName = String(body.tier || '').trim();
      const harga = Number(body.harga ?? 0);
      const totalKuota = Number(
        body.total_kuota !== undefined
          ? body.total_kuota
          : body.kuota !== undefined
          ? body.kuota
          : body.sisa_kuota ?? 0
      );
      const sisaKuota = Number(
        body.sisa_kuota !== undefined ? body.sisa_kuota : totalKuota
      );
      const eventId = Number(body.eventId ?? body.event_id) || 1;

      if (!tierName) {
        return NextResponse.json(
          {
            success: false,
            message: 'Nama kategori tiket wajib diisi.',
          },
          { status: 400 }
        );
      }

      if (Number.isNaN(harga) || harga < 0) {
        return NextResponse.json(
          {
            success: false,
            message: 'Harga tiket tidak boleh bernilai negatif.',
          },
          { status: 400 }
        );
      }

      if (Number.isNaN(totalKuota) || totalKuota < 0 || Number.isNaN(sisaKuota) || sisaKuota < 0) {
        return NextResponse.json(
          {
            success: false,
            message: 'Kuota tiket tidak boleh bernilai negatif.',
          },
          { status: 400 }
        );
      }

      const eventController = new EventController();
      const created = await eventController.createTier({
        eventId,
        tier: tierName,
        harga,
        total_kuota: totalKuota,
        sisa_kuota: sisaKuota,
      });

      return NextResponse.json(
        {
          success: true,
          message: 'Kategori tiket baru berhasil ditambahkan.',
          data: typeof created.toJSON === 'function' ? created.toJSON() : created,
        },
        { status: 201 }
      );
    }

    // Mode Pembaruan Kuota / Harga Eksisting (kompatibel penuh)
    const quota =
      body.sisa_kuota !== undefined
        ? body.sisa_kuota
        : body.quota !== undefined
        ? body.quota
        : body.qty;

    if (tierId === undefined || quota === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: 'Parameter tierId dan sisa_kuota wajib disertakan.',
        },
        { status: 400 }
      );
    }

    if (Number.isNaN(Number(quota)) || Number(quota) < 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Sisa kuota tiket tidak boleh bernilai negatif.',
        },
        { status: 400 }
      );
    }

    const hasHarga =
      body.harga !== undefined && body.harga !== null && body.harga !== '';
    const parsedHarga = hasHarga ? Number(body.harga) : undefined;

    if (hasHarga && (Number.isNaN(parsedHarga) || parsedHarga < 0)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Harga tiket tidak boleh bernilai negatif.',
        },
        { status: 400 }
      );
    }

    const eventController = new EventController();
    const updated = hasHarga
      ? await eventController.updateTier(Number(tierId), Number(quota), parsedHarga)
      : await eventController.updateQuota(Number(tierId), Number(quota));

    if (!updated) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tier tiket tidak ditemukan atau pembaruan kuota gagal.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Kuota tiket berhasil diperbarui.',
        data: {
          tierId: Number(tierId),
          sisa_kuota: Number(quota),
          ...(hasHarga ? { harga: parsedHarga } : {}),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada POST /api/tickets:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat memperbarui kuota tiket.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const tierId = body.tierId || body.id || body.ticketId;

    if (!tierId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Parameter tierId wajib disertakan.',
        },
        { status: 400 }
      );
    }

    // Jika payload menyertakan tier & total_kuota (inline edit penuh dari tabel Admin)
    if (body.tier !== undefined && (body.total_kuota !== undefined || body.kuota !== undefined)) {
      const tierName = String(body.tier || '').trim();
      const harga = Number(body.harga);
      const totalKuota = Number(
        body.total_kuota !== undefined ? body.total_kuota : body.kuota
      );
      const sisaKuota = Number(
        body.sisa_kuota !== undefined ? body.sisa_kuota : totalKuota
      );

      if (!tierName) {
        return NextResponse.json(
          { success: false, message: 'Nama kategori tiket wajib diisi.' },
          { status: 400 }
        );
      }

      if (Number.isNaN(harga) || harga < 0) {
        return NextResponse.json(
          { success: false, message: 'Harga tiket tidak boleh bernilai negatif.' },
          { status: 400 }
        );
      }

      if (Number.isNaN(totalKuota) || totalKuota < 0 || Number.isNaN(sisaKuota) || sisaKuota < 0) {
        return NextResponse.json(
          { success: false, message: 'Kuota tiket tidak boleh bernilai negatif.' },
          { status: 400 }
        );
      }

      if (sisaKuota > totalKuota) {
        return NextResponse.json(
          { success: false, message: 'Sisa kuota tidak boleh melebihi total kuota.' },
          { status: 400 }
        );
      }

      const eventController = new EventController();
      const updated = await eventController.updateTierDetails(Number(tierId), {
        tier: tierName,
        harga,
        total_kuota: totalKuota,
        sisa_kuota: sisaKuota,
      });

      if (!updated) {
        return NextResponse.json(
          { success: false, message: 'Kategori tiket tidak ditemukan.' },
          { status: 404 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: 'Kategori tiket berhasil diperbarui.',
          data: {
            id: Number(tierId),
            tierId: Number(tierId),
            tier: tierName,
            harga,
            total_kuota: totalKuota,
            sisa_kuota: sisaKuota,
          },
        },
        { status: 200 }
      );
    }

    // Fallback kompatibilitas ke update kuota/harga
    const quota =
      body.sisa_kuota !== undefined
        ? body.sisa_kuota
        : body.quota !== undefined
        ? body.quota
        : body.qty;
    const hasHarga =
      body.harga !== undefined && body.harga !== null && body.harga !== '';
    const parsedHarga = hasHarga ? Number(body.harga) : undefined;

    if (quota === undefined || Number.isNaN(Number(quota)) || Number(quota) < 0) {
      return NextResponse.json(
        { success: false, message: 'Sisa kuota tiket wajib berupa angka >= 0.' },
        { status: 400 }
      );
    }

    const eventController = new EventController();
    const updated = hasHarga
      ? await eventController.updateTier(Number(tierId), Number(quota), parsedHarga)
      : await eventController.updateQuota(Number(tierId), Number(quota));

    if (!updated) {
      return NextResponse.json(
        { success: false, message: 'Tier tiket tidak ditemukan.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Kuota tiket berhasil diperbarui.',
        data: {
          tierId: Number(tierId),
          sisa_kuota: Number(quota),
          ...(hasHarga ? { harga: parsedHarga } : {}),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada PUT /api/tickets:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat memperbarui kategori tiket.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const searchParams = request?.url ? new URL(request.url).searchParams : null;
    let id = searchParams?.get('id') || searchParams?.get('tierId');

    if (!id) {
      try {
        const body = await request.json();
        id = body?.id || body?.tierId || body?.ticketId;
      } catch {
        // Ignore empty body
      }
    }

    if (!id) {
      return NextResponse.json(
        { success: false, message: 'ID kategori tiket wajib disertakan untuk penghapusan.' },
        { status: 400 }
      );
    }

    const eventController = new EventController();
    const deleted = await eventController.deleteTier(Number(id));

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: 'Kategori tiket tidak ditemukan.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Kategori tiket berhasil dihapus.',
        data: { id: Number(id) },
      },
      { status: 200 }
    );
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.errno === 1451) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Kategori tiket sudah tercatat pada riwayat transaksi dan tidak dapat dihapus. Ubah kuota menjadi sama dengan jumlah terjual untuk menandainya Sold Out.',
        },
        { status: 409 }
      );
    }
    console.error('Terjadi galat pada DELETE /api/tickets:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat menghapus kategori tiket.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
