/**
 * ============================================================================
 * MODUL          : API Route Katalog & Penambahan Addon (addons/route.js)
 * REFERENSI      : DPPL-01 CLS-13 / SKPL KF-09
 * PENGEMBANG     : Abisar Fathir (103112400068)
 * DESKRIPSI      : Endpoint API untuk mengambil katalog menu snack, minuman,
 *                  dan merchandise serta menambahkan produk baru oleh Administrator.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import pool from '@/config/db';
import { AddonController } from '@/controllers/AddonController';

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

    const addonController = new AddonController();
    let addons;
    if (eventIdParam) {
      addons = await addonController.getAddonsByEvent(Number(eventIdParam));
    } else if (activeEventOnly) {
      const activeId = await resolveActiveEventId();
      addons = await addonController.getAddonsByEvent(activeId);
    } else {
      addons = await addonController.getAddons();
    }

    const data = addons.map((a) => (typeof a.toJSON === 'function' ? a.toJSON() : a));

    return NextResponse.json(
      {
        success: true,
        message: 'Katalog add-on berhasil diambil.',
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada GET /api/addons:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil katalog add-on.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { nama_item, harga, stok } = body;

    if (!nama_item || typeof nama_item !== 'string' || nama_item.trim() === '') {
      return NextResponse.json(
        {
          success: false,
          message: 'Nama item produk add-on wajib diisi.',
        },
        { status: 400 }
      );
    }

    if (harga === undefined || Number(harga) < 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Harga produk tidak boleh kosong atau bernilai negatif.',
        },
        { status: 400 }
      );
    }

    if (stok === undefined || Number(stok) < 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Stok produk tidak boleh kosong atau bernilai negatif.',
        },
        { status: 400 }
      );
    }

    const addonController = new AddonController();
    const eventIdRaw = body.eventId !== undefined ? body.eventId : body.event_id;
    const createPayload = {
      nama_item: nama_item.trim(),
      harga: Number(harga),
      stok: Number(stok),
    };
    if (eventIdRaw !== undefined && eventIdRaw !== null && eventIdRaw !== '') {
      createPayload.event_id = Number(eventIdRaw) || 1;
    }

    const result = await addonController.saveAddon(createPayload);

    const data = typeof result?.toJSON === 'function' ? result.toJSON() : result;

    return NextResponse.json(
      {
        success: true,
        message: 'Produk add-on berhasil ditambahkan.',
        data,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Terjadi galat pada POST /api/addons:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat menyimpan produk add-on.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const id = body.id || body.addonId;
    const { nama_item, harga, stok } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, message: 'ID produk add-on wajib disertakan.' },
        { status: 400 }
      );
    }

    if (!nama_item || typeof nama_item !== 'string' || nama_item.trim() === '') {
      return NextResponse.json(
        { success: false, message: 'Nama item produk add-on wajib diisi.' },
        { status: 400 }
      );
    }

    if (harga === undefined || Number.isNaN(Number(harga)) || Number(harga) < 0) {
      return NextResponse.json(
        { success: false, message: 'Harga produk tidak boleh kosong atau bernilai negatif.' },
        { status: 400 }
      );
    }

    if (stok === undefined || Number.isNaN(Number(stok)) || Number(stok) < 0) {
      return NextResponse.json(
        { success: false, message: 'Stok produk tidak boleh kosong atau bernilai negatif.' },
        { status: 400 }
      );
    }

    const addonController = new AddonController();
    const updated = await addonController.updateAddon(Number(id), {
      nama_item: nama_item.trim(),
      harga: Number(harga),
      stok: Number(stok),
    });

    if (!updated) {
      return NextResponse.json(
        { success: false, message: 'Produk add-on tidak ditemukan.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Produk add-on berhasil diperbarui.',
        data: typeof updated.toJSON === 'function' ? updated.toJSON() : updated,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada PUT /api/addons:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat memperbarui produk add-on.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');

    if (!id) {
      try {
        const body = await request.json();
        id = body?.id || body?.addonId;
      } catch {
        // Ignore empty body
      }
    }

    if (!id) {
      return NextResponse.json(
        { success: false, message: 'ID produk add-on wajib disertakan untuk penghapusan.' },
        { status: 400 }
      );
    }

    const addonController = new AddonController();
    const deleted = await addonController.deleteAddon(Number(id));

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: 'Produk add-on tidak ditemukan.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Produk add-on berhasil dihapus.',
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
            'Produk add-on sudah tercatat pada transaksi dan tidak dapat dihapus. Ubah stok menjadi 0 untuk menonaktifkannya.',
        },
        { status: 409 }
      );
    }

    console.error('Terjadi galat pada DELETE /api/addons:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan internal server saat menghapus produk add-on.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
