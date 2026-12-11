/**
 * ============================================================================
 * MODUL          : GateScanLog Entity (GateScanLog.js)
 * DESKRIPSI      : Riwayat pemindaian gate permanen per acara (tabel GATE_SCAN_LOG)
 *                  beserta ringkasan jumlah pengunjung masuk.
 * ============================================================================
 */

import pool from '@/config/db';

export class GateScanLog {
  /**
   * @param {{ eventId:number, kodeInput:string, kodeTiket?:string|null, kategori?:string|null,
   *           hasil:'VALID'|'USED'|'NOT_FOUND'|'WRONG_EVENT', idPetugas?:number|null, sumber?:string|null }} log
   */
  static async create(log) {
    await pool.execute(
      `INSERT INTO GATE_SCAN_LOG (event_id, kode_input, kode_tiket, kategori, hasil, id_petugas, sumber)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(log.eventId),
        String(log.kodeInput || '').slice(0, 255),
        log.kodeTiket ?? null,
        log.kategori ?? null,
        log.hasil,
        log.idPetugas ?? null,
        log.sumber ?? null,
      ]
    );
  }

  static async listByEvent(eventId, limit = 1000) {
    const [rows] = await pool.execute(
      `SELECT id, event_id, kode_input, kode_tiket, kategori, hasil, sumber,
              DATE_FORMAT(waktu_scan, '%Y-%m-%dT%H:%i:%s') AS waktu
       FROM GATE_SCAN_LOG
       WHERE event_id = ?
       ORDER BY waktu_scan DESC, id DESC
       LIMIT ${Number(limit) || 1000}`,
      [Number(eventId)]
    );
    return rows || [];
  }

  /** Total tiket terbit dan jumlah Checked-In untuk satu acara. */
  static async attendanceSummary(eventId) {
    const [rows] = await pool.execute(
      `SELECT COUNT(*) AS totalTiket,
              COALESCE(SUM(ti.status_kehadiran = 'Checked-In'), 0) AS checkedIn
       FROM TIKET_ITEM ti
       JOIN TRANSAKSI_DETAIL td ON td.id_detail = ti.id_detail
       JOIN TIKET t ON t.id = td.id_tiket
       WHERE t.event_id = ?`,
      [Number(eventId)]
    );
    const r = rows?.[0] || {};
    return { totalTiket: Number(r.totalTiket) || 0, checkedIn: Number(r.checkedIn) || 0 };
  }
}

export default GateScanLog;
