/**
 * ============================================================================
 * MODUL          : Helper Transaksi ACID MySQL (src/lib/dbTransaction.js)
 * REFERENSI      : SKPL KNF-02 & Bab 5.4 (Transaksi ACID & Row Locking MySQL)
 * DESKRIPSI      : Pembungkus koneksi tunggal MySQL (BEGIN -> SELECT FOR UPDATE
 *                  -> COMMIT / ROLLBACK -> RELEASE) untuk menjamin atomisitas
 *                  transaksi dan mencegah overselling pada kondisi konkurensi.
 * ============================================================================
 */

import pool from '@/config/db';

/**
 * Menjalankan callback di dalam satu transaksi ACID MySQL jika pool.getConnection
 * tersedia dan basis data aktif.
 * - Jika callback melempar error atau mengembalikan { success: false }, transaksi
 *   otomatis di-ROLLBACK.
 * - Jika berhasil, transaksi di-COMMIT dan koneksi selalu dilepas pada finally.
 * - Jika pool tidak menyediakan getConnection (mode mock unit test) atau MySQL
 *   offline (ECONNREFUSED), callback dipanggil dengan conn = null agar fallback
 *   eksisting tetap berjalan.
 *
 * @template T
 * @param {(conn: import('mysql2/promise').PoolConnection | null) => Promise<T>} work
 * @returns {Promise<T>}
 */
export async function withAcidTransaction(work) {
  if (typeof pool?.getConnection !== 'function') {
    return work(null);
  }

  let conn = null;
  try {
    conn = await pool.getConnection();
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
      return work(null);
    }
    throw err;
  }

  try {
    await conn.beginTransaction();
    const result = await work(conn);
    if (result && typeof result === 'object' && result.success === false) {
      await conn.rollback();
      return result;
    }
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Abaikan galat rollback sekunder jika koneksi sudah terputus
    }
    throw err;
  } finally {
    if (typeof conn.release === 'function') {
      conn.release();
    }
  }
}
