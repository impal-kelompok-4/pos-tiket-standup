/**
 * ============================================================================
 * MODUL          : API Route Manajemen Promo (promos/route.js)
 * REFERENSI      : DPPL-01 CLS-14 / SKPL KF-10
 * PENGEMBANG     : Abisar Fathir - 103112400068 (Admin Dashboard UI)
 * DESKRIPSI      : Endpoint API untuk mengambil daftar seluruh voucher promo
 *                  dan membuat kode promo baru untuk sistem Stand-Up Comedy.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import pool from '@/config/db';
import { PromoController } from '@/controllers/PromoController';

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

    const promoController = new PromoController();
    let promos;
    if (eventIdParam) {
      promos = await promoController.getPromosByEvent(Number(eventIdParam));
    } else if (activeEventOnly) {
      const activeId = await resolveActiveEventId();
      promos = await promoController.getPromosByEvent(activeId);
    } else {
      promos = await promoController.getAllPromos();
    }

    const data = (promos || []).map((p) =>
      typeof p.toJSON === 'function' ? p.toJSON() : p
    );

    return NextResponse.json(
      {
        success: true,
        message: 'Daftar kode voucher promo berhasil diambil.',
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada GET /api/promos:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil data voucher promo.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();

    const kode_promo = body.kode_promo || body.kode;
    const nominal_potongan =
      body.nominal_potongan !== undefined
        ? body.nominal_potongan
        : body.potongan !== undefined
        ? body.potongan
        : body.discount;
    const kuota_promo =
      body.kuota_promo !== undefined
        ? body.kuota_promo
        : body.kuota !== undefined
        ? body.kuota
        : body.quota;
    const tanggal_kadaluarsa =
      body.tanggal_kadaluarsa || body.expiry_date || body.berakhir || null;

    if (!kode_promo || typeof kode_promo !== 'string' || kode_promo.trim() === '') {
      return NextResponse.json(
        {
          success: false,
          message: 'Kode promo wajib diisi.',
        },
        { status: 400 }
      );
    }

    if (kuota_promo !== undefined && Number(kuota_promo) <= 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kuota promo harus lebih dari 0.',
        },
        { status: 400 }
      );
    }

    if (nominal_potongan !== undefined && Number(nominal_potongan) < 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Nominal potongan promo tidak boleh negatif.',
        },
        { status: 400 }
      );
    }

    const promoController = new PromoController();
    const eventIdRaw = body.eventId !== undefined ? body.eventId : body.event_id;
    const minTransaksiRaw =
      body.min_transaksi !== undefined ? body.min_transaksi : body.minTransaksi;
    if (minTransaksiRaw !== undefined && Number(minTransaksiRaw) < 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Minimal transaksi promo tidak boleh negatif.',
        },
        { status: 400 }
      );
    }
    const createPayload = {
      kode_promo: String(kode_promo).trim().toUpperCase(),
      nominal_potongan: Number(nominal_potongan) || 0,
      kuota_promo: Number(kuota_promo) || 0,
      tanggal_kadaluarsa,
    };
    if (minTransaksiRaw !== undefined && minTransaksiRaw !== '') {
      createPayload.min_transaksi = Math.max(0, Number(minTransaksiRaw) || 0);
    }
    if (eventIdRaw !== undefined && eventIdRaw !== null && eventIdRaw !== '') {
      createPayload.event_id = Number(eventIdRaw) || 1;
    }

    const created = await promoController.createPromo(createPayload);

    const responseData =
      created && typeof created.toJSON === 'function'
        ? created.toJSON()
        : {
            kode_promo: String(kode_promo).trim().toUpperCase(),
            ...(createPayload.event_id !== undefined
              ? { event_id: createPayload.event_id }
              : {}),
            nominal_potongan: Number(nominal_potongan) || 0,
            kuota_promo: Number(kuota_promo) || 0,
            tanggal_kadaluarsa,
          };

    return NextResponse.json(
      {
        success: true,
        message: 'Kode voucher promo berhasil ditambahkan.',
        data: responseData,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY' || error.errno === 1062) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kode promo sudah terdaftar. Gunakan tombol Edit untuk memperbaruinya.',
        },
        { status: 409 }
      );
    }

    console.error('Terjadi galat pada POST /api/promos:', error);
    const isValidationErr =
      error.message?.includes('wajib diisi') ||
      error.message?.includes('harus lebih dari') ||
      error.message?.includes('tidak boleh negatif');

    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Gagal menambahkan voucher promo baru.',
        error: error.message,
      },
      { status: isValidationErr ? 400 : 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const kode_promo = body.kode_promo || body.kode;
    const nominal_potongan =
      body.nominal_potongan !== undefined
        ? body.nominal_potongan
        : body.potongan !== undefined
        ? body.potongan
        : body.discount;
    const kuota_promo =
      body.kuota_promo !== undefined
        ? body.kuota_promo
        : body.kuota !== undefined
        ? body.kuota
        : body.quota;
    const tanggal_kadaluarsa =
      body.tanggal_kadaluarsa || body.expiry_date || body.berakhir || null;

    if (!kode_promo || typeof kode_promo !== 'string' || kode_promo.trim() === '') {
      return NextResponse.json(
        { success: false, message: 'Kode promo wajib diisi.' },
        { status: 400 }
      );
    }

    if (
      nominal_potongan === undefined ||
      Number.isNaN(Number(nominal_potongan)) ||
      Number(nominal_potongan) < 0
    ) {
      return NextResponse.json(
        { success: false, message: 'Nominal potongan promo tidak boleh negatif.' },
        { status: 400 }
      );
    }

    if (
      kuota_promo === undefined ||
      Number.isNaN(Number(kuota_promo)) ||
      Number(kuota_promo) < 0
    ) {
      return NextResponse.json(
        { success: false, message: 'Kuota promo tidak boleh negatif.' },
        { status: 400 }
      );
    }

    const promoController = new PromoController();
    const newKode = body.new_kode_promo || body.newKode || null;
    const minTransaksiRaw =
      body.min_transaksi !== undefined ? body.min_transaksi : body.minTransaksi;
    if (
      minTransaksiRaw !== undefined &&
      minTransaksiRaw !== '' &&
      (Number.isNaN(Number(minTransaksiRaw)) || Number(minTransaksiRaw) < 0)
    ) {
      return NextResponse.json(
        { success: false, message: 'Minimal transaksi promo tidak boleh negatif.' },
        { status: 400 }
      );
    }
    const updated = await promoController.updatePromo(kode_promo, {
      ...(newKode ? { new_kode_promo: String(newKode).trim().toUpperCase() } : {}),
      nominal_potongan: Number(nominal_potongan),
      ...(minTransaksiRaw !== undefined && minTransaksiRaw !== ''
        ? { min_transaksi: Math.max(0, Number(minTransaksiRaw) || 0) }
        : {}),
      kuota_promo: Number(kuota_promo),
      tanggal_kadaluarsa,
    });

    if (!updated) {
      return NextResponse.json(
        { success: false, message: `Kode promo "${kode_promo}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Kode voucher promo berhasil diperbarui.',
        data: typeof updated.toJSON === 'function' ? updated.toJSON() : updated,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY' || error.errno === 1062) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kode promo baru sudah terdaftar. Gunakan kode lain.',
        },
        { status: 409 }
      );
    }

    console.error('Terjadi galat pada PUT /api/promos:', error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Gagal memperbarui voucher promo.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    let kode = searchParams.get('kode') || searchParams.get('kode_promo');

    if (!kode) {
      try {
        const body = await request.json();
        kode = body?.kode_promo || body?.kode;
      } catch {
        // Ignore empty body
      }
    }

    if (!kode || String(kode).trim() === '') {
      return NextResponse.json(
        { success: false, message: 'Kode promo wajib disertakan untuk penghapusan.' },
        { status: 400 }
      );
    }

    const promoController = new PromoController();
    const deleted = await promoController.deletePromo(kode);

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: `Kode promo "${kode}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Kode voucher promo berhasil dihapus.',
        data: { kode_promo: String(kode).trim().toUpperCase() },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada DELETE /api/promos:', error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Gagal menghapus voucher promo.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
