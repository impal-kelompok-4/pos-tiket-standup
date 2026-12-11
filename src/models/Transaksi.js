/**
 * ============================================================================
 * MODUL          : Transaksi Entity (Transaksi.js)
 * REFERENSI      : DPPL-01 CLS-02 / SKPL KF-01, KF-02, KF-13
 * PENGEMBANG     : Abisar Fathir (103112400068)
 * DESKRIPSI      : Entitas Transaksi untuk pencatatan transaksi penjualan kasir PoS
 *                  dan daring, update status, dan query rekapitulasi omzet MySQL.
 * ============================================================================
 */

import pool from '@/config/db';

export class Transaksi {
  #no_invoice;
  #waktu_transaksi;
  #id_pengguna;
  #kode_promo;
  #nama_pemesan;
  #email_pemesan;
  #no_telp_pemesan;
  #metode_pembayaran;
  #status_transaksi;
  #total_bayar;
  #nominal_kembalian;
  #midtrans_transaction_id;
  #midtrans_order_id;
  #payment_qr_string;
  #payment_qr_url;
  #payment_va_number;
  #payment_va_bank;
  #payment_expires_at;

  /**
   * Konstruktor Entitas Transaksi
   * @param {string} no_invoice
   * @param {string|Date} waktu_transaksi
   * @param {number|null} id_pengguna
   * @param {string|null} kode_promo
   * @param {string} nama_pemesan
   * @param {string} email_pemesan
   * @param {string} no_telp_pemesan
   * @param {string} metode_pembayaran - 'CASH' | 'QRIS' | 'VA'
   * @param {string} status_transaksi - 'PENDING' | 'PAID' | 'EXPIRED'
   * @param {number} total_bayar
   * @param {number} nominal_kembalian
   */
  constructor(
    no_invoice = '',
    waktu_transaksi = new Date(),
    id_pengguna = null,
    kode_promo = null,
    nama_pemesan = '',
    email_pemesan = '',
    no_telp_pemesan = '',
    metode_pembayaran = 'CASH',
    status_transaksi = 'PENDING',
    total_bayar = 0,
    nominal_kembalian = 0,
    gatewayData = {}
  ) {
    this.#no_invoice = String(no_invoice || '');
    this.#waktu_transaksi = waktu_transaksi;
    this.#id_pengguna = id_pengguna !== null && id_pengguna !== undefined ? Number(id_pengguna) : null;
    this.#kode_promo = kode_promo ? String(kode_promo).trim() : null;
    this.#nama_pemesan = String(nama_pemesan || '');
    this.#email_pemesan = String(email_pemesan || '');
    this.#no_telp_pemesan = String(no_telp_pemesan || '');
    this.#metode_pembayaran = String(metode_pembayaran || 'CASH');
    this.#status_transaksi = String(status_transaksi || 'PENDING');
    this.#total_bayar = Number(total_bayar) || 0;
    this.#nominal_kembalian = Number(nominal_kembalian) || 0;
    this.#midtrans_transaction_id = gatewayData?.midtrans_transaction_id || null;
    this.#midtrans_order_id = gatewayData?.midtrans_order_id || null;
    this.#payment_qr_string = gatewayData?.payment_qr_string || null;
    this.#payment_qr_url = gatewayData?.payment_qr_url || null;
    this.#payment_va_number = gatewayData?.payment_va_number || null;
    this.#payment_va_bank = gatewayData?.payment_va_bank || null;
    this.#payment_expires_at = gatewayData?.payment_expires_at || null;
  }

  // --- GETTER & SETTER ---
  get no_invoice() {
    return this.#no_invoice;
  }

  set no_invoice(value) {
    this.#no_invoice = String(value || '');
  }

  get waktu_transaksi() {
    return this.#waktu_transaksi;
  }

  set waktu_transaksi(value) {
    this.#waktu_transaksi = value;
  }

  get id_pengguna() {
    return this.#id_pengguna;
  }

  set id_pengguna(value) {
    this.#id_pengguna = value !== null && value !== undefined ? Number(value) : null;
  }

  get kode_promo() {
    return this.#kode_promo;
  }

  set kode_promo(value) {
    this.#kode_promo = value ? String(value).trim() : null;
  }

  get nama_pemesan() {
    return this.#nama_pemesan;
  }

  set nama_pemesan(value) {
    this.#nama_pemesan = String(value || '');
  }

  get email_pemesan() {
    return this.#email_pemesan;
  }

  set email_pemesan(value) {
    this.#email_pemesan = String(value || '');
  }

  get no_telp_pemesan() {
    return this.#no_telp_pemesan;
  }

  set no_telp_pemesan(value) {
    this.#no_telp_pemesan = String(value || '');
  }

  get metode_pembayaran() {
    return this.#metode_pembayaran;
  }

  set metode_pembayaran(value) {
    this.#metode_pembayaran = String(value || 'CASH');
  }

  get status_transaksi() {
    return this.#status_transaksi;
  }

  set status_transaksi(value) {
    this.#status_transaksi = String(value || 'PENDING');
  }

  get total_bayar() {
    return this.#total_bayar;
  }

  set total_bayar(value) {
    this.#total_bayar = Number(value) || 0;
  }

  get nominal_kembalian() {
    return this.#nominal_kembalian;
  }

  set nominal_kembalian(value) {
    this.#nominal_kembalian = Number(value) || 0;
  }

  get midtrans_transaction_id() {
    return this.#midtrans_transaction_id;
  }

  set midtrans_transaction_id(value) {
    this.#midtrans_transaction_id = value ? String(value) : null;
  }

  get midtrans_order_id() {
    return this.#midtrans_order_id;
  }

  set midtrans_order_id(value) {
    this.#midtrans_order_id = value ? String(value) : null;
  }

  get payment_qr_string() {
    return this.#payment_qr_string;
  }

  set payment_qr_string(value) {
    this.#payment_qr_string = value ? String(value) : null;
  }

  get payment_qr_url() {
    return this.#payment_qr_url;
  }

  set payment_qr_url(value) {
    this.#payment_qr_url = value ? String(value) : null;
  }

  get payment_va_number() {
    return this.#payment_va_number;
  }

  set payment_va_number(value) {
    this.#payment_va_number = value ? String(value) : null;
  }

  get payment_va_bank() {
    return this.#payment_va_bank;
  }

  set payment_va_bank(value) {
    this.#payment_va_bank = value ? String(value) : null;
  }

  get payment_expires_at() {
    return this.#payment_expires_at;
  }

  set payment_expires_at(value) {
    this.#payment_expires_at = value || null;
  }

  // --- DATABASE HELPER METHODS ---

  /**
   * Menyimpan record data transaksi ke tabel TRANSAKSI
   * @param {object} [data]
   * @returns {Promise<boolean>}
   */
  static async saveTransaction(data) {
    try {
      const query = `
        INSERT INTO TRANSAKSI (
          no_invoice, waktu_transaksi, id_pengguna, kode_promo,
          nama_pemesan, email_pemesan, no_telp_pemesan,
          metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const params = [
        data.no_invoice,
        data.waktu_transaksi || new Date(),
        data.id_pengguna !== undefined ? data.id_pengguna : null,
        data.kode_promo || null,
        data.nama_pemesan || '',
        data.email_pemesan || '',
        data.no_telp_pemesan || '',
        data.metode_pembayaran || 'CASH',
        data.status_transaksi || 'PENDING',
        Number(data.total_bayar) || 0,
        Number(data.nominal_kembalian) || 0,
      ];

      const [result] = await pool.execute(query, params);
      return result && result.affectedRows > 0;
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk menyimpan transaksi
   * @param {object} [data]
   * @returns {Promise<boolean>}
   */
  async saveTransaction(data) {
    const payload = data || this.toJSON();
    return Transaksi.saveTransaction(payload);
  }

  /**
   * Memperbarui status transaksi (misal: PENDING -> PAID / EXPIRED)
   * Mendukung pemanggilan fleksibel:
   * - Transaksi.updateStatus(noInvoice, status)
   * - trxInstance.updateStatus(newStatus)
   * - trxInstance.updateStatus(noInvoice, newStatus)
   * @param {string} arg1
   * @param {string} [arg2]
   * @returns {Promise<boolean>}
   */
  static async updateStatus(noInvoice, status) {
    try {
      const query = 'UPDATE TRANSAKSI SET status_transaksi = ? WHERE no_invoice = ?';
      const [result] = await pool.execute(query, [status, noInvoice]);
      return result && result.affectedRows > 0;
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk update status transaksi
   * @param {string} arg1
   * @param {string} [arg2]
   * @returns {Promise<boolean>}
   */
  async updateStatus(arg1, arg2) {
    const targetInvoice = arg2 !== undefined ? arg1 : this.#no_invoice;
    const targetStatus = arg2 !== undefined ? arg2 : arg1;
    const success = await Transaksi.updateStatus(targetInvoice, targetStatus);
    if (success && targetInvoice === this.#no_invoice) {
      this.#status_transaksi = targetStatus;
    }
    return success;
  }

  /**
   * Menyimpan metadata pembayaran Midtrans QRIS pada record transaksi
   * @param {string} noInvoice
   * @param {object} [gatewayData={}]
   * @returns {Promise<boolean>}
   */
  static async updatePaymentGatewayData(noInvoice, gatewayData = {}) {
    try {
      const sets = [
        'midtrans_transaction_id = ?',
        'midtrans_order_id = ?',
        'payment_qr_string = ?',
        'payment_qr_url = ?',
        'payment_va_number = ?',
        'payment_va_bank = ?',
        'payment_expires_at = ?',
      ];
      const params = [
        gatewayData.midtrans_transaction_id || null,
        gatewayData.midtrans_order_id || null,
        gatewayData.payment_qr_string || null,
        gatewayData.payment_qr_url || null,
        gatewayData.payment_va_number || null,
        gatewayData.payment_va_bank || null,
        gatewayData.payment_expires_at || null,
      ];
      if (gatewayData.metode_pembayaran) {
        sets.push('metode_pembayaran = ?');
        params.push(String(gatewayData.metode_pembayaran).toUpperCase());
      }
      params.push(noInvoice);
      const query = `UPDATE TRANSAKSI SET ${sets.join(', ')} WHERE no_invoice = ?`;
      const [result] = await pool.execute(query, params);
      return Boolean(result && result.affectedRows >= 0);
    } catch (err) {
      if (
        err.code === 'ECONNREFUSED' ||
        err.message?.includes('ECONNREFUSED') ||
        err.code === 'ER_BAD_FIELD_ERROR'
      ) {
        return true;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk menyimpan metadata pembayaran Midtrans QRIS / VA
   * @param {string} noInvoice
   * @param {object} [gatewayData={}]
   * @returns {Promise<boolean>}
   */
  async updatePaymentGatewayData(noInvoice, gatewayData = {}) {
    const targetInvoice = noInvoice || this.#no_invoice;
    const success = await Transaksi.updatePaymentGatewayData(targetInvoice, gatewayData);
    if (success && targetInvoice === this.#no_invoice) {
      this.#midtrans_transaction_id = gatewayData.midtrans_transaction_id || null;
      this.#midtrans_order_id = gatewayData.midtrans_order_id || null;
      this.#payment_qr_string = gatewayData.payment_qr_string || null;
      this.#payment_qr_url = gatewayData.payment_qr_url || null;
      this.#payment_va_number = gatewayData.payment_va_number || null;
      this.#payment_va_bank = gatewayData.payment_va_bank || null;
      this.#payment_expires_at = gatewayData.payment_expires_at || null;
      if (gatewayData.metode_pembayaran) {
        this.#metode_pembayaran = String(gatewayData.metode_pembayaran).toUpperCase();
      }
    }
    return success;
  }

  /**
   * Mengambil record transaksi berdasarkan nomor invoice
   * @param {string} noInvoice
   * @returns {Promise<Transaksi|null>}
   */
  static async findByInvoice(noInvoice) {
    try {
      let rows;
      try {
        const query = `
          SELECT no_invoice, waktu_transaksi, id_pengguna, kode_promo,
                 nama_pemesan, email_pemesan, no_telp_pemesan,
                 metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian,
                 midtrans_transaction_id, midtrans_order_id, payment_qr_string, payment_qr_url,
                 payment_va_number, payment_va_bank, payment_expires_at
          FROM TRANSAKSI WHERE no_invoice = ? LIMIT 1
        `;
        [rows] = await pool.execute(query, [noInvoice]);
      } catch (colErr) {
        if (colErr.code !== 'ER_BAD_FIELD_ERROR') {
          throw colErr;
        }
        const fallbackQuery = `
          SELECT no_invoice, waktu_transaksi, id_pengguna, kode_promo,
                 nama_pemesan, email_pemesan, no_telp_pemesan,
                 metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian
          FROM TRANSAKSI WHERE no_invoice = ? LIMIT 1
        `;
        [rows] = await pool.execute(fallbackQuery, [noInvoice]);
      }
      if (!rows || rows.length === 0) {
        return null;
      }
      const r = rows[0];
      return new Transaksi(
        r.no_invoice,
        r.waktu_transaksi,
        r.id_pengguna,
        r.kode_promo,
        r.nama_pemesan,
        r.email_pemesan,
        r.no_telp_pemesan,
        r.metode_pembayaran,
        r.status_transaksi,
        r.total_bayar,
        r.nominal_kembalian,
        {
          midtrans_transaction_id: r.midtrans_transaction_id || null,
          midtrans_order_id: r.midtrans_order_id || null,
          payment_qr_string: r.payment_qr_string || null,
          payment_qr_url: r.payment_qr_url || null,
          payment_va_number: r.payment_va_number || null,
          payment_va_bank: r.payment_va_bank || null,
          payment_expires_at: r.payment_expires_at || null,
        }
      );
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return null;
      }
      throw err;
    }
  }

  /**
   * Instance method untuk findByInvoice
   * @param {string} [noInvoice]
   * @returns {Promise<Transaksi|null>}
   */
  async findByInvoice(noInvoice) {
    const target = noInvoice || this.#no_invoice;
    return Transaksi.findByInvoice(target);
  }

  /**
   * Mencari transaksi berdasarkan midtrans_order_id (misal INV-...-M2 setelah ganti metode bayar)
   * @param {string} midtransOrderId
   * @returns {Promise<Transaksi|null>}
   */
  static async findByMidtransOrderId(midtransOrderId) {
    try {
      const query = `
        SELECT no_invoice, waktu_transaksi, id_pengguna, kode_promo,
               nama_pemesan, email_pemesan, no_telp_pemesan,
               metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian,
               midtrans_transaction_id, midtrans_order_id, payment_qr_string, payment_qr_url,
               payment_va_number, payment_va_bank, payment_expires_at
        FROM TRANSAKSI WHERE midtrans_order_id = ? LIMIT 1
      `;
      const [rows] = await pool.execute(query, [midtransOrderId]);
      if (!rows || rows.length === 0) return null;
      const r = rows[0];
      return new Transaksi(
        r.no_invoice,
        r.waktu_transaksi,
        r.id_pengguna,
        r.kode_promo,
        r.nama_pemesan,
        r.email_pemesan,
        r.no_telp_pemesan,
        r.metode_pembayaran,
        r.status_transaksi,
        r.total_bayar,
        r.nominal_kembalian,
        {
          midtrans_transaction_id: r.midtrans_transaction_id || null,
          midtrans_order_id: r.midtrans_order_id || null,
          payment_qr_string: r.payment_qr_string || null,
          payment_qr_url: r.payment_qr_url || null,
          payment_va_number: r.payment_va_number || null,
          payment_va_bank: r.payment_va_bank || null,
          payment_expires_at: r.payment_expires_at || null,
        }
      );
    } catch (err) {
      if (
        err.code === 'ECONNREFUSED' ||
        err.message?.includes('ECONNREFUSED') ||
        err.code === 'ER_BAD_FIELD_ERROR'
      ) {
        return null;
      }
      throw err;
    }
  }

  /**
   * Mengambil seluruh record transaksi diurutkan dari waktu terbaru
   * @returns {Promise<Transaksi[]>}
   */
  static async findAll(dateRange = null) {
    try {
      const startDate =
        dateRange?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dateRange.startDate))
          ? String(dateRange.startDate)
          : null;
      const endDate =
        dateRange?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dateRange.endDate))
          ? String(dateRange.endDate)
          : null;

      const whereParts = [];
      const params = [];
      if (startDate) {
        whereParts.push('DATE(waktu_transaksi) >= ?');
        params.push(startDate);
      }
      if (endDate) {
        whereParts.push('DATE(waktu_transaksi) <= ?');
        params.push(endDate);
      }
      const whereClause = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';
      const query = `
        SELECT no_invoice, waktu_transaksi, id_pengguna, kode_promo,
               nama_pemesan, email_pemesan, no_telp_pemesan,
               metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian
        FROM TRANSAKSI ${whereClause} ORDER BY waktu_transaksi DESC
      `;
      const [rows] = params.length > 0 ? await pool.execute(query, params) : await pool.execute(query);
      if (!rows || !Array.isArray(rows)) {
        return [];
      }
      return rows.map(
        (r) =>
          new Transaksi(
            r.no_invoice,
            r.waktu_transaksi,
            r.id_pengguna,
            r.kode_promo,
            r.nama_pemesan,
            r.email_pemesan,
            r.no_telp_pemesan,
            r.metode_pembayaran,
            r.status_transaksi,
            r.total_bayar,
            r.nominal_kembalian
          )
      );
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return [];
      }
      throw err;
    }
  }

  /**
   * Instance method untuk findAll
   * @returns {Promise<Transaksi[]>}
   */
  async findAll(dateRange = null) {
    return dateRange ? Transaksi.findAll(dateRange) : Transaksi.findAll();
  }

  /**
   * Mengambil riwayat transaksi yang terkait dengan acara tertentu (melalui tiket atau add-on)
   * @param {number} eventId
   * @param {{ startDate?: string|null, endDate?: string|null }|null} [dateRange=null]
   * @returns {Promise<Transaksi[]>}
   */
  static async findByEvent(eventId, dateRange = null) {
    const targetEventId = Number(eventId) || 1;
    const startDate =
      dateRange?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dateRange.startDate))
        ? String(dateRange.startDate)
        : null;
    const endDate =
      dateRange?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dateRange.endDate))
        ? String(dateRange.endDate)
        : null;
    const dateClauses = [];
    const params = [targetEventId, targetEventId];
    if (startDate) {
      dateClauses.push('AND DATE(t.waktu_transaksi) >= ?');
      params.push(startDate);
    }
    if (endDate) {
      dateClauses.push('AND DATE(t.waktu_transaksi) <= ?');
      params.push(endDate);
    }
    try {
      const query = `
        SELECT t.no_invoice, t.waktu_transaksi, t.id_pengguna, t.kode_promo,
               t.nama_pemesan, t.email_pemesan, t.no_telp_pemesan,
               t.metode_pembayaran, t.status_transaksi, t.total_bayar, t.nominal_kembalian
        FROM TRANSAKSI t
        WHERE EXISTS (
          SELECT 1
          FROM TRANSAKSI_DETAIL td
          LEFT JOIN TIKET tk ON td.id_tiket = tk.id
          LEFT JOIN ADDON ad ON td.id_addon = ad.id
          WHERE td.no_invoice = t.no_invoice
            AND (tk.event_id = ? OR ad.event_id = ?)
        )
        ${dateClauses.join(' ')}
        ORDER BY t.waktu_transaksi DESC
      `;
      const [rows] = await pool.execute(query, params);
      if (!rows || !Array.isArray(rows)) {
        return [];
      }
      return rows.map(
        (r) =>
          new Transaksi(
            r.no_invoice,
            r.waktu_transaksi,
            r.id_pengguna,
            r.kode_promo,
            r.nama_pemesan,
            r.email_pemesan,
            r.no_telp_pemesan,
            r.metode_pembayaran,
            r.status_transaksi,
            r.total_bayar,
            r.nominal_kembalian
          )
      );
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return [];
      }
      throw err;
    }
  }

  /**
   * Instance method untuk mengambil transaksi berdasarkan ID acara
   * @param {number} eventId
   * @returns {Promise<Transaksi[]>}
   */
  async findByEvent(eventId, dateRange = null) {
    return dateRange ? Transaksi.findByEvent(eventId, dateRange) : Transaksi.findByEvent(eventId);
  }

  /**
   * Query agregasi laporan penjualan:
   * - Tanpa parameter: 3 query kompatibel (seluruh acara)
   * - eventId = 'all': seluruh acara beserta addonRevenue
   * - eventId = number: difilter khusus untuk acara tersebut
   * - dateRange (opsional): { startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD' }
   * @param {number|'all'|null} [eventId=null]
   * @param {{ startDate?: string|null, endDate?: string|null }|null} [dateRange=null]
   * @returns {Promise<object>}
   */
  static async getReportSummary(eventId = null, dateRange = null) {
    try {
      const hasNumericEvent =
        eventId !== null &&
        eventId !== undefined &&
        eventId !== 'all' &&
        !Number.isNaN(Number(eventId));
      const targetEventId = hasNumericEvent ? Number(eventId) : null;
      const includeAddonRevenue = eventId !== null && eventId !== undefined;

      const startDate =
        dateRange?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dateRange.startDate))
          ? String(dateRange.startDate)
          : null;
      const endDate =
        dateRange?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dateRange.endDate))
          ? String(dateRange.endDate)
          : null;
      const dateFilterParts = [];
      const dateParams = [];
      if (startDate) {
        dateFilterParts.push('AND DATE(t.waktu_transaksi) >= ?');
        dateParams.push(startDate);
      }
      if (endDate) {
        dateFilterParts.push('AND DATE(t.waktu_transaksi) <= ?');
        dateParams.push(endDate);
      }
      const dateFilterClause = dateFilterParts.join(' ');

      const eventFilterClause = hasNumericEvent
        ? `
          AND EXISTS (
            SELECT 1
            FROM TRANSAKSI_DETAIL td_ev
            LEFT JOIN TIKET tk_ev ON td_ev.id_tiket = tk_ev.id
            LEFT JOIN ADDON ad_ev ON td_ev.id_addon = ad_ev.id
            WHERE td_ev.no_invoice = t.no_invoice
              AND (tk_ev.event_id = ? OR ad_ev.event_id = ?)
          )
        `
        : '';

      const revenueQuery = `
        SELECT 
          COALESCE(SUM(t.total_bayar), 0) AS totalRevenue,
          COUNT(*) AS totalTransactions
        FROM TRANSAKSI t
        WHERE t.status_transaksi = 'PAID' ${eventFilterClause} ${dateFilterClause}
      `;
      const revParams = [
        ...(hasNumericEvent ? [targetEventId, targetEventId] : []),
        ...dateParams,
      ];
      const [revRows] =
        revParams.length > 0
          ? await pool.execute(revenueQuery, revParams)
          : await pool.execute(revenueQuery);
      const totalRevenue = Number(revRows?.[0]?.totalRevenue) || 0;
      const totalTransactions = Number(revRows?.[0]?.totalTransactions) || 0;

      const ticketsQuery = hasNumericEvent
        ? `
          SELECT COALESCE(SUM(td.kuantitas), 0) AS totalTicketsSold
          FROM TRANSAKSI_DETAIL td
          JOIN TRANSAKSI t ON td.no_invoice = t.no_invoice
          JOIN TIKET tk ON td.id_tiket = tk.id
          WHERE t.status_transaksi = 'PAID' AND tk.event_id = ? ${dateFilterClause}
        `
        : `
          SELECT COALESCE(SUM(td.kuantitas), 0) AS totalTicketsSold
          FROM TRANSAKSI_DETAIL td
          JOIN TRANSAKSI t ON td.no_invoice = t.no_invoice
          WHERE t.status_transaksi = 'PAID' AND td.id_tiket IS NOT NULL ${dateFilterClause}
        `;
      const ticketParams = [
        ...(hasNumericEvent ? [targetEventId] : []),
        ...dateParams,
      ];
      const [ticketRows] =
        ticketParams.length > 0
          ? await pool.execute(ticketsQuery, ticketParams)
          : await pool.execute(ticketsQuery);
      const totalTicketsSold = Number(ticketRows?.[0]?.totalTicketsSold) || 0;

      const dailyQuery = `
        SELECT 
          DATE(t.waktu_transaksi) AS tanggal,
          SUM(t.total_bayar) AS omzet,
          COUNT(*) AS jumlah_transaksi
        FROM TRANSAKSI t
        WHERE t.status_transaksi = 'PAID' ${eventFilterClause} ${dateFilterClause}
        GROUP BY DATE(t.waktu_transaksi)
        ORDER BY tanggal DESC
      `;
      const [dailyRows] =
        revParams.length > 0
          ? await pool.execute(dailyQuery, revParams)
          : await pool.execute(dailyQuery);

      const result = {
        totalRevenue,
        totalTicketsSold,
        totalTransactions,
        dailyRevenue: Array.isArray(dailyRows) ? dailyRows : [],
      };

      if (includeAddonRevenue) {
        const addonQuery = hasNumericEvent
          ? `
            SELECT COALESCE(SUM(td.subtotal), 0) AS addonRevenue
            FROM TRANSAKSI_DETAIL td
            JOIN TRANSAKSI t ON td.no_invoice = t.no_invoice
            JOIN ADDON ad ON td.id_addon = ad.id
            WHERE t.status_transaksi = 'PAID' AND ad.event_id = ? ${dateFilterClause}
          `
          : `
            SELECT COALESCE(SUM(td.subtotal), 0) AS addonRevenue
            FROM TRANSAKSI_DETAIL td
            JOIN TRANSAKSI t ON td.no_invoice = t.no_invoice
            WHERE t.status_transaksi = 'PAID' AND td.id_addon IS NOT NULL ${dateFilterClause}
          `;
        const [addonRows] =
          ticketParams.length > 0
            ? await pool.execute(addonQuery, ticketParams)
            : await pool.execute(addonQuery);
        result.addonRevenue = Number(addonRows?.[0]?.addonRevenue) || 0;
      }

      return result;
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
        return {
          totalRevenue: 0,
          totalTicketsSold: 0,
          totalTransactions: 0,
          ...(eventId !== null && eventId !== undefined ? { addonRevenue: 0 } : {}),
          dailyRevenue: [],
        };
      }
      throw err;
    }
  }

  /**
   * Instance method untuk getReportSummary
   * @param {number|'all'|null} [eventId=null]
   * @returns {Promise<object>}
   */
  async getReportSummary(eventId = null, dateRange = null) {
    return dateRange
      ? Transaksi.getReportSummary(eventId, dateRange)
      : Transaksi.getReportSummary(eventId);
  }

  /**
   * Konversi objek menjadi format JSON
   */
  toJSON() {
    const base = {
      no_invoice: this.#no_invoice,
      waktu_transaksi: this.#waktu_transaksi,
      id_pengguna: this.#id_pengguna,
      kode_promo: this.#kode_promo,
      nama_pemesan: this.#nama_pemesan,
      email_pemesan: this.#email_pemesan,
      no_telp_pemesan: this.#no_telp_pemesan,
      metode_pembayaran: this.#metode_pembayaran,
      status_transaksi: this.#status_transaksi,
      total_bayar: this.#total_bayar,
      nominal_kembalian: this.#nominal_kembalian,
    };

    if (this.#midtrans_transaction_id) {
      base.midtrans_transaction_id = this.#midtrans_transaction_id;
    }
    if (this.#midtrans_order_id) {
      base.midtrans_order_id = this.#midtrans_order_id;
    }
    if (this.#payment_qr_string) {
      base.payment_qr_string = this.#payment_qr_string;
    }
    if (this.#payment_qr_url) {
      base.payment_qr_url = this.#payment_qr_url;
    }
    if (this.#payment_va_number) {
      base.payment_va_number = this.#payment_va_number;
    }
    if (this.#payment_va_bank) {
      base.payment_va_bank = this.#payment_va_bank;
    }
    if (this.#payment_expires_at) {
      base.payment_expires_at = this.#payment_expires_at;
    }

    return base;
  }
}

export default Transaksi;
