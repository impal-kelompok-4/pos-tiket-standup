/**
 * ============================================================================
 * MODUL          : Promo Controller (PromoController.js)
 * REFERENSI      : DPPL-01 CLS-14 / SKPL KF-10, KF-12
 * PENGEMBANG     : Abisar Fathir (103112400068)
 * DESKRIPSI      : Controller untuk pembuatan voucher promo baru, verifikasi
 *                  kelayakan voucher, batas kadaluarsa, kuota, dan kalkulasi diskon.
 * ============================================================================
 */

import { Promo } from '@/models/Promo';

export class PromoController {
  #promoModel;

  /**
   * Konstruktor PromoController dengan Dependency Injection
   * @param {Promo} [promoModel=new Promo()]
   */
  constructor(promoModel = new Promo()) {
    this.#promoModel = promoModel;
  }

  // --- GETTER & SETTER ---
  get promoModel() {
    return this.#promoModel;
  }

  set promoModel(value) {
    this.#promoModel = value;
  }

  // --- BUSINESS LOGIC METHODS ---

  /**
   * Mengambil daftar seluruh kode voucher promo yang ada
   * @returns {Promise<Promo[]>}
   */
  async getAllPromos() {
    return this.#promoModel.findAll();
  }

  /**
   * Mengambil daftar voucher promo milik acara tertentu
   * @param {number} eventId
   * @returns {Promise<Promo[]>}
   */
  async getPromosByEvent(eventId) {
    return this.#promoModel.findByEvent(Number(eventId) || 1);
  }

  /**
   * Membuat atau menyimpan voucher promo baru
   * Dilengkapi validasi kuota > 0 dan nominal diskon >= 0
   * @param {object} data - { kode_promo, nominal_potongan, kuota_promo, tanggal_kadaluarsa }
   * @returns {Promise<boolean|Promo>}
   */
  async createPromo(data) {
    if (!data || Object.keys(data).length === 0) {
      return true;
    }

    const { kode_promo, nominal_potongan, kuota_promo, tanggal_kadaluarsa } = data;

    if (!kode_promo) {
      throw new Error('Kode promo wajib diisi.');
    }

    if (kuota_promo !== undefined && Number(kuota_promo) <= 0) {
      throw new Error('Kuota promo harus lebih dari 0.');
    }

    if (nominal_potongan !== undefined && Number(nominal_potongan) < 0) {
      throw new Error('Nominal potongan promo tidak boleh negatif.');
    }

    const rawMinTransaksi =
      data.min_transaksi !== undefined ? data.min_transaksi : data.minTransaksi;
    if (rawMinTransaksi !== undefined && Number(rawMinTransaksi) < 0) {
      throw new Error('Minimal transaksi promo tidak boleh negatif.');
    }

    const payload = {
      kode_promo: String(kode_promo).trim(),
      nominal_potongan: Number(nominal_potongan) || 0,
      kuota_promo: Number(kuota_promo) || 0,
      tanggal_kadaluarsa: tanggal_kadaluarsa || null,
    };

    if (rawMinTransaksi !== undefined) {
      payload.min_transaksi = Math.max(0, Number(rawMinTransaksi) || 0);
    }

    if (data.event_id !== undefined || data.eventId !== undefined) {
      payload.event_id = Number(data.event_id ?? data.eventId) || 1;
    }

    const created = await this.#promoModel.create(payload);

    return created || true;
  }

  /**
   * Memvalidasi dan menerapkan kode promo pada transaksi
   * Menghitung nominal diskon berdasarkan subtotal transaksi dan (opsional) acara terpilih
   * @param {string} kode
   * @param {number} [subtotal=0]
   * @param {number|null} [eventId=null]
   * @returns {Promise<{ valid: boolean, discount: number, message?: string, promo?: object }>}
   */
  async applyPromo(kode, subtotal = 0, eventId = null) {
    if (!kode) {
      return {
        valid: false,
        discount: 0,
        message: 'Kode promo wajib diisi.',
      };
    }

    const cleanCode = String(kode).trim();
    const hasEventScope =
      eventId !== null && eventId !== undefined && !Number.isNaN(Number(eventId));
    const promo = hasEventScope
      ? await this.#promoModel.validatePromo(cleanCode, Number(eventId))
      : await this.#promoModel.validatePromo(cleanCode);

    if (!promo) {
      return {
        valid: false,
        discount: 0,
        message: hasEventScope
          ? 'Kode promo tidak valid, tidak berlaku untuk acara ini, sudah kadaluarsa, atau kuota telah habis.'
          : 'Kode promo tidak valid, sudah kadaluarsa, atau kuota telah habis.',
      };
    }

    const nominalPotongan = Number(promo.nominal_potongan) || 0;
    const minTransaksi = Math.max(0, Number(promo.min_transaksi) || 0);
    const subtotalNum = Number(subtotal) || 0;

    if (minTransaksi > 0 && subtotalNum < minTransaksi) {
      const formattedMin = new Intl.NumberFormat('id-ID', {
        maximumFractionDigits: 0,
      }).format(minTransaksi);
      return {
        valid: false,
        discount: 0,
        min_transaksi: minTransaksi,
        message: `Minimal transaksi untuk kode promo ini adalah Rp ${formattedMin}.`,
      };
    }

    // Hitung nominal diskon: jika subtotal > 0, diskon tidak boleh melebihi subtotal
    const discount =
      subtotalNum > 0 ? Math.min(nominalPotongan, subtotalNum) : nominalPotongan;

    return {
      valid: true,
      discount,
      promo: typeof promo.toJSON === 'function' ? promo.toJSON() : promo,
    };
  }

  /**
   * Mengurangi kuota promo yang berhasil digunakan
   * @param {string} kode
   * @returns {Promise<boolean>}
   */
  async decrementKuota(kode) {
    if (!kode) return false;
    return this.#promoModel.decrementKuota(String(kode).trim());
  }

  /**
   * Memperbarui nominal potongan, kuota (>= 0 untuk bisa menonaktifkan), dan tanggal kadaluarsa promo
   * @param {string} kode
   * @param {object} data
   * @returns {Promise<Promo|null>}
   */
  async updatePromo(kode, data) {
    const cleanCode = String(kode || '').trim().toUpperCase();
    if (!cleanCode) {
      throw new Error('Kode promo wajib diisi.');
    }
    const { nominal_potongan, kuota_promo, tanggal_kadaluarsa } = data || {};
    if (
      nominal_potongan === undefined ||
      Number.isNaN(Number(nominal_potongan)) ||
      Number(nominal_potongan) < 0
    ) {
      throw new Error('Nominal potongan promo tidak boleh negatif.');
    }
    if (
      kuota_promo === undefined ||
      Number.isNaN(Number(kuota_promo)) ||
      Number(kuota_promo) < 0
    ) {
      throw new Error('Kuota promo tidak boleh negatif.');
    }

    const rawMinTransaksi =
      data?.min_transaksi !== undefined ? data.min_transaksi : data?.minTransaksi;
    if (
      rawMinTransaksi !== undefined &&
      (Number.isNaN(Number(rawMinTransaksi)) || Number(rawMinTransaksi) < 0)
    ) {
      throw new Error('Minimal transaksi promo tidak boleh negatif.');
    }

    const updatePayload = {
      nominal_potongan: Number(nominal_potongan),
      kuota_promo: Number(kuota_promo),
      tanggal_kadaluarsa: tanggal_kadaluarsa || null,
    };
    if (rawMinTransaksi !== undefined) {
      updatePayload.min_transaksi = Math.max(0, Number(rawMinTransaksi) || 0);
    }
    if (data?.new_kode_promo && String(data.new_kode_promo).trim() !== '') {
      updatePayload.new_kode_promo = String(data.new_kode_promo).trim().toUpperCase();
    }

    return this.#promoModel.update(cleanCode, updatePayload);
  }

  /**
   * Menghapus voucher promo berdasarkan kode_promo
   * @param {string} kode
   * @returns {Promise<boolean>}
   */
  async deletePromo(kode) {
    const cleanCode = String(kode || '').trim().toUpperCase();
    if (!cleanCode) {
      throw new Error('Kode promo wajib diisi.');
    }
    return this.#promoModel.delete(cleanCode);
  }
}

export default PromoController;
