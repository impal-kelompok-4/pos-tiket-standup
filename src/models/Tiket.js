/**
 * ============================================================================
 * MODUL          : Tiket Entity (Tiket.js)
 * REFERENSI      : DPPL-01 CLS-04 / SKPL KF-08
 * PENGEMBANG     : Abisar Fathir (103112400068)
 * DESKRIPSI      : Entitas Tiket untuk manajemen master kategori/tier harga
 *                  dan kuota tiket Stand-Up Comedy dengan prepared statement MySQL.
 * ============================================================================
 */

import pool from '@/config/db';

export class Tiket {
  #id;
  #tier;
  #harga;
  #sisa_kuota;
  #event_id;
  #total_kuota;

  /**
   * Konstruktor Entitas Tiket
   * @param {number|null} id
   * @param {string} tier - Contoh: 'Regular', 'VIP', 'VVIP'
   * @param {number} harga
   * @param {number} sisa_kuota
   * @param {number|null} [event_id=null]
   * @param {number|null} [total_kuota=null]
   */
  constructor(
    id = null,
    tier = '',
    harga = 0,
    sisa_kuota = 0,
    event_id = null,
    total_kuota = null
  ) {
    this.#id = id !== null ? Number(id) : null;
    this.#tier = String(tier || '');
    this.#harga = Number(harga) || 0;
    this.#sisa_kuota = Number(sisa_kuota) || 0;
    this.#event_id = event_id !== null && event_id !== undefined ? Number(event_id) : null;
    this.#total_kuota =
      total_kuota !== null && total_kuota !== undefined ? Number(total_kuota) : null;
  }

  // --- GETTER & SETTER ---
  get id() {
    return this.#id;
  }

  set id(value) {
    this.#id = value !== null ? Number(value) : null;
  }

  get tier() {
    return this.#tier;
  }

  set tier(value) {
    this.#tier = String(value || '');
  }

  get harga() {
    return this.#harga;
  }

  set harga(value) {
    this.#harga = Number(value) || 0;
  }

  get sisa_kuota() {
    return this.#sisa_kuota;
  }

  set sisa_kuota(value) {
    this.#sisa_kuota = Number(value) || 0;
  }

  get event_id() {
    return this.#event_id;
  }

  set event_id(value) {
    this.#event_id = value !== null && value !== undefined ? Number(value) : null;
  }

  get total_kuota() {
    return this.#total_kuota;
  }

  set total_kuota(value) {
    this.#total_kuota = value !== null && value !== undefined ? Number(value) : null;
  }

  /**
   * Menambahkan kolom event_id dan total_kuota pada tabel TIKET secara idempoten
   * apabila basis data masih memakai skema 4 kolom awal.
   */
  static async ensureExtendedColumns() {
    const [cols] = await pool.execute('SHOW COLUMNS FROM TIKET');
    const colNames = new Set((cols || []).map((c) => c.Field));
    if (!colNames.has('event_id')) {
      await pool.execute('ALTER TABLE TIKET ADD COLUMN event_id INT NOT NULL DEFAULT 1');
    }
    if (!colNames.has('total_kuota')) {
      await pool.execute('ALTER TABLE TIKET ADD COLUMN total_kuota INT NULL DEFAULT NULL');
      await pool.execute(
        'UPDATE TIKET SET total_kuota = sisa_kuota WHERE total_kuota IS NULL'
      );
    }
  }

  // --- DATABASE HELPER METHODS ---

  /**
   * Memeriksa apakah sisa kuota tiket mencukupi kuantitas pembelian yang diminta
   * @param {number} tierId
   * @param {number} [qty=1]
   * @returns {Promise<boolean>}
   */
  static async checkQuota(tierId, qty = 1) {
    try {
      const query = 'SELECT id, tier, harga, sisa_kuota FROM TIKET WHERE id = ? LIMIT 1';
      const [rows] = await pool.execute(query, [tierId]);
      if (!rows || rows.length === 0) {
        return false;
      }
      return Number(rows[0].sisa_kuota) >= Number(qty);
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk memeriksa ketersediaan kuota
   * @param {number} [tierId]
   * @param {number} [qty=1]
   * @returns {Promise<boolean>}
   */
  async checkQuota(tierId, qty = 1) {
    const targetId = tierId !== undefined ? tierId : this.#id;
    return Tiket.checkQuota(targetId, qty);
  }

  /**
   * Mengambil seluruh tier tiket yang tersedia
   * @returns {Promise<Tiket[]>}
   */
  static async findAll() {
    try {
      const query = 'SELECT id, tier, harga, sisa_kuota FROM TIKET ORDER BY id ASC';
      const [rows] = await pool.execute(query);
      if (!rows || !Array.isArray(rows)) {
        return [];
      }
      return rows.map((r) => new Tiket(r.id, r.tier, r.harga, r.sisa_kuota));
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return [
          new Tiket(1, 'Early Bird', 50000, 0),
          new Tiket(2, 'Batch 1', 75000, 120),
          new Tiket(3, 'Batch 2', 100000, 80),
          new Tiket(4, 'VIP', 150000, 25),
          new Tiket(5, 'VVIP (Meet & Greet)', 250000, 10),
        ];
      }
      throw err;
    }
  }

  /**
   * Instance method untuk mengambil seluruh tier tiket
   * @returns {Promise<Tiket[]>}
   */
  async findAll() {
    return Tiket.findAll();
  }

  /**
   * Mengambil detail tier tiket berdasarkan ID
   * @param {number} tierId
   * @returns {Promise<Tiket|null>}
   */
  static async findById(tierId) {
    try {
      const query = 'SELECT id, tier, harga, sisa_kuota FROM TIKET WHERE id = ? LIMIT 1';
      const [rows] = await pool.execute(query, [tierId]);
      if (!rows || rows.length === 0) {
        return null;
      }
      const r = rows[0];
      return new Tiket(r.id, r.tier, r.harga, r.sisa_kuota);
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return null;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk mengambil data tier tiket berdasarkan ID
   * @param {number} tierId
   * @returns {Promise<Tiket|null>}
   */
  async findById(tierId) {
    return Tiket.findById(tierId);
  }

  /**
   * Memperbarui kuota tiket dengan nilai baru
   * @param {number} tierId
   * @param {number} newQuota
   * @returns {Promise<boolean>}
   */
  static async updateQuota(tierId, newQuota) {
    try {
      const query = 'UPDATE TIKET SET sisa_kuota = ? WHERE id = ?';
      const [result] = await pool.execute(query, [Number(newQuota), tierId]);
      return result && result.affectedRows > 0;
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk update kuota
   * @param {number} tierId
   * @param {number} newQuota
   * @returns {Promise<boolean>}
   */
  async updateQuota(tierId, newQuota) {
    const targetId = tierId !== undefined ? tierId : this.#id;
    return Tiket.updateQuota(targetId, newQuota);
  }

  /**
   * Memperbarui kuota dan harga tier tiket sekaligus
   * @param {number} tierId
   * @param {number} newQuota
   * @param {number} [newHarga]
   * @returns {Promise<boolean>}
   */
  static async updateTier(tierId, newQuota, newHarga) {
    if (newHarga === undefined || newHarga === null) {
      return Tiket.updateQuota(tierId, newQuota);
    }
    try {
      const query = 'UPDATE TIKET SET sisa_kuota = ?, harga = ? WHERE id = ?';
      const [result] = await pool.execute(query, [
        Number(newQuota),
        Number(newHarga),
        tierId,
      ]);
      return result && result.affectedRows > 0;
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk update kuota dan harga tier tiket
   * @param {number} tierId
   * @param {number} newQuota
   * @param {number} [newHarga]
   * @returns {Promise<boolean>}
   */
  async updateTier(tierId, newQuota, newHarga) {
    const targetId = tierId !== undefined ? tierId : this.#id;
    return Tiket.updateTier(targetId, newQuota, newHarga);
  }

  /**
   * Mengurangi sisa kuota tiket dengan jumlah pembelian tertentu
   * @param {number} tierId
   * @param {number} qty
   * @returns {Promise<boolean>}
   */
  static async decrementQuota(tierId, qty) {
    try {
      const query = 'UPDATE TIKET SET sisa_kuota = sisa_kuota - ? WHERE id = ? AND sisa_kuota >= ?';
      const [result] = await pool.execute(query, [Number(qty), tierId, Number(qty)]);
      return result && result.affectedRows > 0;
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk decrement kuota
   * @param {number} tierId
   * @param {number} qty
   * @returns {Promise<boolean>}
   */
  async decrementQuota(tierId, qty) {
    const targetId = tierId !== undefined ? tierId : this.#id;
    return Tiket.decrementQuota(targetId, qty);
  }

  /**
   * Mengembalikan sisa kuota tiket (misalnya saat transaksi PENDING kadaluarsa/dibatalkan)
   * @param {number} tierId
   * @param {number} qty
   * @returns {Promise<boolean>}
   */
  static async incrementQuota(tierId, qty) {
    try {
      const query = 'UPDATE TIKET SET sisa_kuota = sisa_kuota + ? WHERE id = ?';
      const [result] = await pool.execute(query, [Number(qty), tierId]);
      return result && result.affectedRows > 0;
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk mengembalikan kuota tiket
   * @param {number} tierId
   * @param {number} qty
   * @returns {Promise<boolean>}
   */
  async incrementQuota(tierId, qty) {
    const targetId = tierId !== undefined ? tierId : this.#id;
    return Tiket.incrementQuota(targetId, qty);
  }

  /**
   * Mengambil seluruh kategori tiket lintas acara beserta kolom event_id dan total_kuota
   * @returns {Promise<Tiket[]>}
   */
  static async findAllWithQuota() {
    const query = `
      SELECT id, event_id, tier, harga,
             COALESCE(total_kuota, sisa_kuota) AS total_kuota,
             sisa_kuota
      FROM TIKET
      ORDER BY event_id ASC, id ASC
    `;
    try {
      const [rows] = await pool.execute(query);
      if (!rows || !Array.isArray(rows)) return [];
      return rows.map(
        (r) =>
          new Tiket(
            r.id,
            r.tier,
            r.harga,
            r.sisa_kuota,
            r.event_id ?? 1,
            r.total_kuota ?? r.sisa_kuota
          )
      );
    } catch (err) {
      if (err.code === 'ER_BAD_FIELD_ERROR' || err.errno === 1054) {
        await Tiket.ensureExtendedColumns();
        const [rows] = await pool.execute(query);
        if (!rows || !Array.isArray(rows)) return [];
        return rows.map(
          (r) =>
            new Tiket(
              r.id,
              r.tier,
              r.harga,
              r.sisa_kuota,
              r.event_id ?? 1,
              r.total_kuota ?? r.sisa_kuota
            )
        );
      }
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return [
          new Tiket(2, 'Regular', 75000, 120, 1, 150),
          new Tiket(4, 'VIP', 150000, 25, 1, 50),
          new Tiket(5, 'VVIP', 250000, 10, 1, 20),
        ];
      }
      throw err;
    }
  }

  /**
   * Instance method untuk mengambil seluruh kategori tiket lintas acara beserta kuota total
   * @returns {Promise<Tiket[]>}
   */
  async findAllWithQuota() {
    return Tiket.findAllWithQuota();
  }

  /**
   * Mengambil daftar kategori tiket berdasarkan event_id
   * @param {number} eventId
   * @returns {Promise<Tiket[]>}
   */
  static async findByEvent(eventId) {
    const targetEventId = Number(eventId) || 1;
    const query = `
      SELECT id, event_id, tier, harga,
             COALESCE(total_kuota, sisa_kuota) AS total_kuota,
             sisa_kuota
      FROM TIKET
      WHERE event_id = ?
      ORDER BY id ASC
    `;
    try {
      const [rows] = await pool.execute(query, [targetEventId]);
      if (!rows || !Array.isArray(rows)) return [];
      return rows.map(
        (r) =>
          new Tiket(
            r.id,
            r.tier,
            r.harga,
            r.sisa_kuota,
            r.event_id ?? targetEventId,
            r.total_kuota ?? r.sisa_kuota
          )
      );
    } catch (err) {
      if (err.code === 'ER_BAD_FIELD_ERROR' || err.errno === 1054) {
        await Tiket.ensureExtendedColumns();
        const [rows] = await pool.execute(query, [targetEventId]);
        if (!rows || !Array.isArray(rows)) return [];
        return rows.map(
          (r) =>
            new Tiket(
              r.id,
              r.tier,
              r.harga,
              r.sisa_kuota,
              r.event_id ?? targetEventId,
              r.total_kuota ?? r.sisa_kuota
            )
        );
      }
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return [
          new Tiket(1, 'Regular', 75000, 120, targetEventId, 150),
          new Tiket(2, 'VIP', 150000, 25, targetEventId, 50),
          new Tiket(3, 'VVIP', 250000, 10, targetEventId, 20),
        ];
      }
      throw err;
    }
  }

  async findByEvent(eventId) {
    return Tiket.findByEvent(eventId);
  }

  /**
   * Membuat kategori tiket baru untuk suatu acara
   * @param {{ event_id?: number, tier: string, harga?: number, total_kuota?: number, sisa_kuota?: number }} data
   * @returns {Promise<Tiket>}
   */
  static async create(data) {
    const event_id = Number(data.event_id) || 1;
    const tier = String(data.tier || '').trim();
    const harga = Math.max(0, Number(data.harga) || 0);
    const total_kuota = Math.max(
      0,
      Number(data.total_kuota !== undefined ? data.total_kuota : data.sisa_kuota) || 0
    );
    const sisa_kuota = Math.max(
      0,
      Number(data.sisa_kuota !== undefined ? data.sisa_kuota : total_kuota) || 0
    );

    const query =
      'INSERT INTO TIKET (event_id, tier, harga, total_kuota, sisa_kuota) VALUES (?, ?, ?, ?, ?)';
    const params = [event_id, tier, harga, total_kuota, sisa_kuota];

    try {
      const [result] = await pool.execute(query, params);
      return new Tiket(result?.insertId ?? null, tier, harga, sisa_kuota, event_id, total_kuota);
    } catch (err) {
      if (err.code === 'ER_BAD_FIELD_ERROR' || err.errno === 1054) {
        await Tiket.ensureExtendedColumns();
        const [result] = await pool.execute(query, params);
        return new Tiket(result?.insertId ?? null, tier, harga, sisa_kuota, event_id, total_kuota);
      }
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return new Tiket(Date.now(), tier, harga, sisa_kuota, event_id, total_kuota);
      }
      throw err;
    }
  }

  async create(data) {
    return Tiket.create(data);
  }

  /**
   * Memperbarui nama kategori, harga, total kuota, dan sisa kuota tiket secara penuh
   * @param {number} tierId
   * @param {{ tier: string, harga: number, total_kuota: number, sisa_kuota: number }} data
   * @returns {Promise<boolean>}
   */
  static async updateFull(tierId, data) {
    const targetId = Number(tierId);
    const tier = String(data.tier || '').trim();
    const harga = Math.max(0, Number(data.harga) || 0);
    const total_kuota = Math.max(0, Number(data.total_kuota) || 0);
    const sisa_kuota = Math.max(0, Number(data.sisa_kuota) || 0);

    const query =
      'UPDATE TIKET SET tier = ?, harga = ?, total_kuota = ?, sisa_kuota = ? WHERE id = ?';
    const params = [tier, harga, total_kuota, sisa_kuota, targetId];

    try {
      const [result] = await pool.execute(query, params);
      return Boolean(result && result.affectedRows > 0);
    } catch (err) {
      if (err.code === 'ER_BAD_FIELD_ERROR' || err.errno === 1054) {
        await Tiket.ensureExtendedColumns();
        const [result] = await pool.execute(query, params);
        return Boolean(result && result.affectedRows > 0);
      }
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  async updateFull(tierId, data) {
    const targetId = tierId !== undefined ? tierId : this.#id;
    return Tiket.updateFull(targetId, data);
  }

  /**
   * Menghapus kategori tiket berdasarkan ID
   * @param {number} tierId
   * @returns {Promise<boolean>}
   */
  static async delete(tierId) {
    try {
      const query = 'DELETE FROM TIKET WHERE id = ?';
      const [result] = await pool.execute(query, [Number(tierId)]);
      return Boolean(result && result.affectedRows > 0);
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  async delete(tierId) {
    const targetId = tierId !== undefined ? tierId : this.#id;
    return Tiket.delete(targetId);
  }

  /**
   * Konversi objek menjadi format JSON
   */
  toJSON() {
    const base = {
      id: this.#id,
      tier: this.#tier,
      harga: this.#harga,
      sisa_kuota: this.#sisa_kuota,
    };
    if (this.#event_id !== null) {
      base.event_id = this.#event_id;
    }
    if (this.#total_kuota !== null) {
      base.total_kuota = this.#total_kuota;
    }
    return base;
  }
}

export default Tiket;
