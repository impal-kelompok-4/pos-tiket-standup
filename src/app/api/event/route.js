/**
 * ============================================================================
 * MODUL          : API Route Manajemen Acara (event/route.js)
 * REFERENSI      : DPPL-01 CLS-12 / SKPL KF-08
 * DESKRIPSI      : Endpoint API untuk membaca daftar acara, menambahkan acara
 *                  baru beserta 3 kategori tiket default (Regular, VIP, VVIP
 *                  bernilai awal 0), dan memperbarui detail metadata acara
 *                  secara persisten di MySQL (tabel EVENT_CONFIG).
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import pool from '@/config/db';
import { Tiket } from '@/models/Tiket';
import { Addon } from '@/models/Addon';
import { Promo } from '@/models/Promo';
import { resolveBannerUrl } from '@/lib/banner';
import { deleteStoredBanner, isManagedBannerAsset } from '@/lib/bannerStorage';
import { withAcidTransaction } from '@/lib/dbTransaction';

const DEFAULT_EVENT_CONFIG = {
  id: 1,
  namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
  tanggalAcara: '05/04/2027',
  jamMulai: '19.00',
  lokasi: 'Purwokerto',
  bannerName: 'ceritane_ruwet-banner1376x458.png',
  bannerUrl: '/figma/8bad8.png',
  isEventActive: true,
};

const DEFAULT_EVENT_TIERS = ['Regular', 'VIP', 'VVIP'];

const DEFAULT_EVENT_ADDONS = [
  'Paket Snack (Popcorn + Cola)',
  'Popcorn Caramel Large',
  'Es Kopi Susu Komika',
  'Air Mineral 600ml',
  'Official Stiker Pack Stand-Up',
];

const DEFAULT_EVENT_PROMO_PREFIXES = ['KETAWA', 'ROAST', 'KOMIKA', 'MAHASISWA'];

function eventDateToIso(tanggalAcara) {
  const trimmed = String(tanggalAcara || '').trim();
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    return `${dmyMatch[3]}-${mm}-${dd}`;
  }
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdMatch) {
    return `${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}`;
  }
  return '2027-04-05';
}

async function ensureEventTable() {
  const createSql = `
    CREATE TABLE IF NOT EXISTS EVENT_CONFIG (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nama_acara VARCHAR(150) NOT NULL,
      tanggal_acara VARCHAR(30) NOT NULL,
      jam_mulai VARCHAR(20) NOT NULL,
      lokasi VARCHAR(120) NOT NULL,
      banner_name VARCHAR(255) NOT NULL,
      is_event_active TINYINT(1) NOT NULL DEFAULT 1,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB
  `;
  await pool.execute(createSql);
}

function mapEventRow(row) {
  return {
    id: Number(row.id),
    namaAcara: row.nama_acara,
    tanggalAcara: row.tanggal_acara,
    jamMulai: row.jam_mulai,
    lokasi: row.lokasi,
    bannerName: row.banner_name,
    bannerUrl: resolveBannerUrl(row.banner_name),
    isEventActive: Boolean(row.is_event_active),
  };
}

export async function GET(request) {
  const searchParams = request?.url ? new URL(request.url).searchParams : null;
  const requestedId = searchParams?.get('id') ? Number(searchParams.get('id')) : null;
  const activeOnly = searchParams?.get('activeOnly') === 'true';

  try {
    await ensureEventTable();
    const [rows] = await pool.execute(
      'SELECT id, nama_acara, tanggal_acara, jam_mulai, lokasi, banner_name, is_event_active FROM EVENT_CONFIG ORDER BY id ASC'
    );

    if (!rows || rows.length === 0) {
      try {
        await pool.execute(
          `INSERT IGNORE INTO EVENT_CONFIG (id, nama_acara, tanggal_acara, jam_mulai, lokasi, banner_name, is_event_active)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            DEFAULT_EVENT_CONFIG.id,
            DEFAULT_EVENT_CONFIG.namaAcara,
            DEFAULT_EVENT_CONFIG.tanggalAcara,
            DEFAULT_EVENT_CONFIG.jamMulai,
            DEFAULT_EVENT_CONFIG.lokasi,
            DEFAULT_EVENT_CONFIG.bannerName,
            DEFAULT_EVENT_CONFIG.isEventActive ? 1 : 0,
          ]
        );
      } catch {
        // Abaikan jika gagal seed otomatis (mis. mode read-only)
      }
      const fallbackEvents = [
        {
          ...DEFAULT_EVENT_CONFIG,
          ...(activeOnly ? { minPrice: 75000, totalRemainingQuota: 155, tierCount: 3 } : {}),
        },
      ];
      return NextResponse.json(
        {
          success: true,
          message: 'Detail acara default berhasil diambil.',
          data: fallbackEvents[0],
          events: fallbackEvents,
        },
        { status: 200 }
      );
    }

    let events = rows.map(mapEventRow);
    if (activeOnly) {
      events = events.filter((e) => e.isEventActive);
      // Lengkapi ringkasan harga mulai & sisa kuota untuk katalog pembeli online
      try {
        const [ticketStatsRows] = await pool.execute(`
          SELECT
            event_id,
            MIN(CASE WHEN sisa_kuota > 0 AND harga > 0 THEN harga ELSE NULL END) AS min_available_price,
            MIN(CASE WHEN harga > 0 THEN harga ELSE NULL END) AS min_price,
            COALESCE(SUM(sisa_kuota), 0) AS total_remaining_quota,
            COUNT(*) AS tier_count
          FROM TIKET
          GROUP BY event_id
        `);
        const statsMap = new Map();
        (ticketStatsRows || []).forEach((st) => {
          statsMap.set(Number(st.event_id), {
            minPrice:
              st.min_available_price !== null && st.min_available_price !== undefined
                ? Number(st.min_available_price)
                : st.min_price !== null && st.min_price !== undefined
                ? Number(st.min_price)
                : null,
            totalRemainingQuota: Number(st.total_remaining_quota) || 0,
            tierCount: Number(st.tier_count) || 0,
          });
        });
        events = events.map((ev) => {
          const stats = statsMap.get(ev.id);
          return {
            ...ev,
            minPrice: stats ? stats.minPrice : null,
            totalRemainingQuota: stats ? stats.totalRemainingQuota : 0,
            tierCount: stats ? stats.tierCount : 0,
          };
        });
      } catch {
        // Biarkan tanpa statistik ringkas jika kolom belum tersedia atau mode mock parsial
      }
    }

    const primaryEvent =
      (requestedId ? events.find((e) => e.id === requestedId) : null) ||
      events.find((e) => e.isEventActive) ||
      events[0] ||
      null;

    return NextResponse.json(
      {
        success: true,
        message: 'Daftar acara berhasil diambil.',
        data: primaryEvent,
        events,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error.code === 'ECONNREFUSED' || error.message?.includes('ECONNREFUSED')) {
      return NextResponse.json(
        {
          success: true,
          message: 'Detail acara default berhasil diambil (mode offline).',
          data: DEFAULT_EVENT_CONFIG,
          events: [DEFAULT_EVENT_CONFIG],
        },
        { status: 200 }
      );
    }
    console.error('Terjadi galat pada GET /api/event:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil detail acara.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const namaAcara = String(body.namaAcara || body.nama_acara || '').trim();
    const tanggalAcara = String(body.tanggalAcara || body.tanggal_acara || '').trim();
    const jamMulai = String(body.jamMulai || body.jam_mulai || '').trim();
    const lokasi = String(body.lokasi || '').trim();
    const bannerName = String(body.bannerName ?? body.banner_name ?? '').trim();
    const isEventActive =
      body.isEventActive !== undefined
        ? Boolean(body.isEventActive)
        : body.is_event_active !== undefined
        ? Boolean(body.is_event_active)
        : true;

    if (!namaAcara || !tanggalAcara || !jamMulai || !lokasi) {
      return NextResponse.json(
        {
          success: false,
          message: 'Nama acara, tanggal, jam mulai, dan lokasi wajib diisi.',
        },
        { status: 400 }
      );
    }

    if (!bannerName) {
      return NextResponse.json(
        {
          success: false,
          message: 'Banner acara wajib diunggah terlebih dahulu.',
        },
        { status: 400 }
      );
    }

    let newEventId = Date.now();
    let createdTickets = [];
    let createdAddons = [];
    let createdPromos = [];
    const defaultPromoExpiry = eventDateToIso(tanggalAcara);

    try {
      await ensureEventTable();
      const insertSql = `
        INSERT INTO EVENT_CONFIG (nama_acara, tanggal_acara, jam_mulai, lokasi, banner_name, is_event_active)
        VALUES (?, ?, ?, ?, ?, ?)
      `;
      const params = [
        namaAcara,
        tanggalAcara,
        jamMulai,
        lokasi,
        bannerName,
        isEventActive ? 1 : 0,
      ];

      let insertResult;
      try {
        [insertResult] = await pool.execute(insertSql, params);
      } catch (insertErr) {
        // Migrasi otomatis apabila tabel EVENT_CONFIG lama belum memiliki AUTO_INCREMENT
        if (insertErr.code === 'ER_NO_DEFAULT_FOR_FIELD' || insertErr.errno === 1364) {
          await pool.execute('ALTER TABLE EVENT_CONFIG MODIFY COLUMN id INT AUTO_INCREMENT');
          [insertResult] = await pool.execute(insertSql, params);
        } else {
          throw insertErr;
        }
      }

      newEventId = insertResult?.insertId ? Number(insertResult.insertId) : newEventId;

      // Seed 3 jenis tiket default (Regular, VIP, VVIP) dengan harga & kuota awal 0
      for (const tierName of DEFAULT_EVENT_TIERS) {
        const createdTier = await Tiket.create({
          event_id: newEventId,
          tier: tierName,
          harga: 0,
          total_kuota: 0,
          sisa_kuota: 0,
        });
        createdTickets.push(
          typeof createdTier.toJSON === 'function' ? createdTier.toJSON() : createdTier
        );
      }

      // Seed produk add-on default dengan harga & stok awal 0 agar admin tinggal mengedit inline
      for (const addonName of DEFAULT_EVENT_ADDONS) {
        const createdAddon = await Addon.create({
          event_id: newEventId,
          nama_item: addonName,
          harga: 0,
          stok: 0,
        });
        createdAddons.push(
          typeof createdAddon.toJSON === 'function' ? createdAddon.toJSON() : createdAddon
        );
      }

      // Seed kode promo default unik per acara dengan potongan & kuota awal 0
      for (const prefix of DEFAULT_EVENT_PROMO_PREFIXES) {
        const defaultCode = `${prefix}-E${newEventId}`;
        const createdPromo = await Promo.create({
          event_id: newEventId,
          kode_promo: defaultCode,
          nominal_potongan: 0,
          kuota_promo: 0,
          tanggal_kadaluarsa: defaultPromoExpiry,
        });
        createdPromos.push(
          typeof createdPromo.toJSON === 'function' ? createdPromo.toJSON() : createdPromo
        );
      }
    } catch (dbErr) {
      if (dbErr.code === 'ECONNREFUSED' || dbErr.message?.includes('ECONNREFUSED')) {
        createdTickets = DEFAULT_EVENT_TIERS.map((tierName, idx) => ({
          id: newEventId + idx + 1,
          event_id: newEventId,
          tier: tierName,
          harga: 0,
          total_kuota: 0,
          sisa_kuota: 0,
        }));
        createdAddons = DEFAULT_EVENT_ADDONS.map((addonName, idx) => ({
          id: newEventId + 100 + idx + 1,
          event_id: newEventId,
          nama_item: addonName,
          harga: 0,
          stok: 0,
        }));
        createdPromos = DEFAULT_EVENT_PROMO_PREFIXES.map((prefix) => ({
          kode_promo: `${prefix}-E${newEventId}`,
          event_id: newEventId,
          nominal_potongan: 0,
          kuota_promo: 0,
          tanggal_kadaluarsa: defaultPromoExpiry,
        }));
      } else {
        throw dbErr;
      }
    }

    const createdEvent = {
      id: newEventId,
      namaAcara,
      tanggalAcara,
      jamMulai,
      lokasi,
      bannerName,
      bannerUrl: resolveBannerUrl(bannerName),
      isEventActive,
    };

    return NextResponse.json(
      {
        success: true,
        message: 'Acara baru beserta kategori tiket, produk add-on, dan kode promo default berhasil ditambahkan.',
        data: createdEvent,
        tickets: createdTickets,
        addons: createdAddons,
        promos: createdPromos,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Terjadi galat pada POST /api/event:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menambahkan acara baru.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const id = Number(body.id) || 1;
    const namaAcara = String(body.namaAcara || body.nama_acara || '').trim();
    const tanggalAcara = String(body.tanggalAcara || body.tanggal_acara || '').trim();
    const jamMulai = String(body.jamMulai || body.jam_mulai || '').trim();
    const lokasi = String(body.lokasi || '').trim();
    const bannerName = String(body.bannerName ?? body.banner_name ?? '').trim();
    const isEventActive =
      body.isEventActive !== undefined
        ? Boolean(body.isEventActive)
        : body.is_event_active !== undefined
        ? Boolean(body.is_event_active)
        : true;

    if (!namaAcara || !tanggalAcara || !jamMulai || !lokasi) {
      return NextResponse.json(
        {
          success: false,
          message: 'Nama acara, tanggal, jam mulai, dan lokasi wajib diisi.',
        },
        { status: 400 }
      );
    }

    if (!bannerName) {
      return NextResponse.json(
        {
          success: false,
          message: 'Banner acara wajib diunggah terlebih dahulu.',
        },
        { status: 400 }
      );
    }

    const savedPayload = {
      id,
      namaAcara,
      tanggalAcara,
      jamMulai,
      lokasi,
      bannerName,
      bannerUrl: resolveBannerUrl(bannerName),
      isEventActive,
    };

    let previousBannerName = '';
    try {
      await ensureEventTable();
      try {
        const [prevRows] = await pool.execute(
          'SELECT banner_name FROM EVENT_CONFIG WHERE id = ? LIMIT 1',
          [id]
        );
        if (Array.isArray(prevRows) && prevRows.length > 0) {
          previousBannerName = String(prevRows[0]?.banner_name || '').trim();
        }
      } catch {
        previousBannerName = '';
      }

      const upsertSql = `
        INSERT INTO EVENT_CONFIG (id, nama_acara, tanggal_acara, jam_mulai, lokasi, banner_name, is_event_active)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          nama_acara = VALUES(nama_acara),
          tanggal_acara = VALUES(tanggal_acara),
          jam_mulai = VALUES(jam_mulai),
          lokasi = VALUES(lokasi),
          banner_name = VALUES(banner_name),
          is_event_active = VALUES(is_event_active)
      `;
      await pool.execute(upsertSql, [
        id,
        namaAcara,
        tanggalAcara,
        jamMulai,
        lokasi,
        bannerName,
        isEventActive ? 1 : 0,
      ]);

      // Jika banner acara diganti, otomatis hapus file banner lama agar hanya 1 gambar per acara
      if (
        previousBannerName &&
        previousBannerName !== bannerName &&
        isManagedBannerAsset(previousBannerName)
      ) {
        let stillUsedElsewhere = false;
        try {
          const [refRows] = await pool.execute(
            'SELECT COUNT(*) AS total FROM EVENT_CONFIG WHERE banner_name = ? AND id <> ?',
            [previousBannerName, id]
          );
          stillUsedElsewhere = Number(refRows?.[0]?.total || 0) > 0;
        } catch {
          stillUsedElsewhere = false;
        }
        if (!stillUsedElsewhere) {
          await deleteStoredBanner(previousBannerName);
        }
      }
    } catch (dbErr) {
      if (!(dbErr.code === 'ECONNREFUSED' || dbErr.message?.includes('ECONNREFUSED'))) {
        throw dbErr;
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Detail acara berhasil disimpan.',
        data: savedPayload,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada PUT /api/event:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menyimpan detail acara.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const searchParams = request?.url ? new URL(request.url).searchParams : null;
    const rawId = body?.id ?? searchParams?.get('id');
    const targetId = Number(rawId);
    const confirmText = String(body?.confirmText ?? body?.confirm_text ?? '').trim();

    if (!Number.isInteger(targetId) || targetId <= 0) {
      return NextResponse.json(
        { success: false, message: 'ID acara yang akan dihapus tidak valid.' },
        { status: 400 }
      );
    }

    await ensureEventTable();

    const txResult = await withAcidTransaction(async (conn) => {
      const db = conn || pool;
      const [eventRows] = await db.execute(
        'SELECT id, nama_acara, tanggal_acara, jam_mulai, lokasi, banner_name, is_event_active FROM EVENT_CONFIG ORDER BY id ASC'
      );

      const allEvents = Array.isArray(eventRows) ? eventRows : [];
      const targetEvent = allEvents.find((ev) => Number(ev.id) === targetId);
      if (!targetEvent) {
        return {
          success: false,
          status: 404,
          message: 'Acara yang ingin dihapus tidak ditemukan.',
        };
      }

      if (allEvents.length <= 1) {
        return {
          success: false,
          status: 400,
          message:
            'Minimal harus ada 1 acara tersimpan. Buat acara pengganti terlebih dahulu atau nonaktifkan status Acara aktif.',
        };
      }

      const expectedConfirm = `HAPUS ${String(targetEvent.nama_acara || '').trim()}`;
      if (confirmText !== expectedConfirm) {
        return {
          success: false,
          status: 400,
          message: `Konfirmasi tidak sesuai. Ketik "${expectedConfirm}" untuk menghapus acara ini.`,
        };
      }

      // 1. Kumpulkan seluruh nomor invoice yang terhubung ke acara ini
      const [invoiceRows] = await db.execute(
        `
          SELECT DISTINCT t.no_invoice
          FROM TRANSAKSI t
          LEFT JOIN TRANSAKSI_DETAIL td ON td.no_invoice = t.no_invoice
          LEFT JOIN TIKET tk ON td.id_tiket = tk.id
          LEFT JOIN ADDON ad ON td.id_addon = ad.id
          LEFT JOIN PROMO pr ON t.kode_promo = pr.kode_promo
          WHERE tk.event_id = ? OR ad.event_id = ? OR pr.event_id = ?
        `,
        [targetId, targetId, targetId]
      );
      const invoices = (Array.isArray(invoiceRows) ? invoiceRows : [])
        .map((r) => r.no_invoice)
        .filter(Boolean);

      // 2. Hapus riwayat pemindaian gate milik acara ini
      try {
        await db.execute('DELETE FROM GATE_SCAN_LOG WHERE event_id = ?', [targetId]);
      } catch (gateErr) {
        if (gateErr?.code !== 'ER_NO_SUCH_TABLE') {
          throw gateErr;
        }
      }

      // 3. Hapus e-tiket, detail transaksi, dan header transaksi terkait acara ini
      if (invoices.length > 0) {
        const placeholders = invoices.map(() => '?').join(', ');
        await db.execute(
          `DELETE FROM TIKET_ITEM WHERE id_detail IN (SELECT id_detail FROM TRANSAKSI_DETAIL WHERE no_invoice IN (${placeholders}))`,
          invoices
        );
        await db.execute(
          `DELETE FROM TRANSAKSI_DETAIL WHERE no_invoice IN (${placeholders})`,
          invoices
        );
        await db.execute(
          `DELETE FROM TRANSAKSI WHERE no_invoice IN (${placeholders})`,
          invoices
        );
      }

      // 4. Hapus master tiket, add-on, promo, lalu konfigurasi acara
      await db.execute('DELETE FROM TIKET WHERE event_id = ?', [targetId]);
      await db.execute('DELETE FROM ADDON WHERE event_id = ?', [targetId]);
      await db.execute('DELETE FROM PROMO WHERE event_id = ?', [targetId]);
      await db.execute('DELETE FROM EVENT_CONFIG WHERE id = ?', [targetId]);

      const remainingEvents = allEvents
        .filter((ev) => Number(ev.id) !== targetId)
        .map(mapEventRow);

      const bannerStillReferenced = remainingEvents.some(
        (ev) => String(ev.bannerName || '').trim() === String(targetEvent.banner_name || '').trim()
      );

      return {
        success: true,
        status: 200,
        targetEvent,
        remainingEvents,
        deletedTransactions: invoices.length,
        shouldDeleteBanner: !bannerStillReferenced,
      };
    });

    if (!txResult.success) {
      return NextResponse.json(
        { success: false, message: txResult.message },
        { status: txResult.status || 400 }
      );
    }

    let bannerDeleted = false;
    if (txResult.shouldDeleteBanner && txResult.targetEvent?.banner_name) {
      bannerDeleted = await deleteStoredBanner(txResult.targetEvent.banner_name);
    }

    return NextResponse.json(
      {
        success: true,
        message: `Acara "${txResult.targetEvent.nama_acara}" beserta seluruh data terkait berhasil dihapus permanen.`,
        data: {
          id: targetId,
          namaAcara: txResult.targetEvent.nama_acara,
          deletedTransactions: txResult.deletedTransactions,
          bannerDeleted,
        },
        events: txResult.remainingEvents,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Terjadi galat pada DELETE /api/event:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menghapus acara.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
