/**
 * ============================================================================
 * MODUL          : Event Controller (EventController.js)
 * REFERENSI      : DPPL-01 CLS-12 / SKPL KF-08
 * PENGEMBANG     : Abisar Fathir (103112400068)
 * DESKRIPSI      : Controller untuk manajemen master tier tiket, kuota acara,
 *                  dan verifikasi ketersediaan kuota tiket stand-up comedy.
 * ============================================================================
 */

import { Tiket } from '@/models/Tiket';

export class EventController {
  #ticketModel;

  /**
   * Konstruktor EventController dengan Dependency Injection
   * @param {Tiket} [ticketModel=new Tiket()]
   */
  constructor(ticketModel = new Tiket()) {
    this.#ticketModel = ticketModel;
  }

  // --- GETTER & SETTER ---
  get ticketModel() {
    return this.#ticketModel;
  }

  set ticketModel(value) {
    this.#ticketModel = value;
  }

  // --- BUSINESS LOGIC METHODS ---

  /**
   * Mengambil seluruh daftar kategori/tier tiket
   * @returns {Promise<Tiket[]>}
   */
  async getAllTiers() {
    return this.#ticketModel.findAll();
  }

  /**
   * Alias getTickets sesuai spesifikasi antarmuka
   * @returns {Promise<Tiket[]>}
   */
  async getTickets() {
    return this.getAllTiers();
  }

  /**
   * Memeriksa ketersediaan kuota untuk tier tiket tertentu
   * @param {number} tierId
   * @param {number} [qty=1]
   * @returns {Promise<boolean>}
   */
  async checkAvailability(tierId, qty = 1) {
    if (!tierId) return false;
    return this.#ticketModel.checkQuota(Number(tierId), Number(qty) || 1);
  }

  /**
   * Menyimpan atau memperbarui alokasi kuota tier tiket acara
   * Mendukung input objek data konfigurasi maupun object kosong
   * @param {object} data - { tierId, sisa_kuota } atau { tierId, quota }
   * @returns {Promise<boolean>}
   */
  async saveEventData(data) {
    if (!data || Object.keys(data).length === 0) {
      return true;
    }

    const tierId = data.tierId || data.id || data.ticketId;
    const newQuota =
      data.sisa_kuota !== undefined
        ? data.sisa_kuota
        : data.quota !== undefined
        ? data.quota
        : data.qty;

    if (tierId !== undefined && newQuota !== undefined) {
      if (Number(newQuota) < 0) {
        throw new Error('Alokasi kuota tiket tidak boleh bernilai negatif.');
      }
      if (data.harga !== undefined && data.harga !== null && data.harga !== '') {
        if (Number.isNaN(Number(data.harga)) || Number(data.harga) < 0) {
          throw new Error('Harga tiket tidak boleh bernilai negatif.');
        }
        return this.#ticketModel.updateTier(
          Number(tierId),
          Number(newQuota),
          Number(data.harga)
        );
      }
      return this.#ticketModel.updateQuota(Number(tierId), Number(newQuota));
    }

    return true;
  }

  /**
   * Memperbarui kuota tiket berdasarkan tierId dan nilai kuota baru
   * @param {number} tierId
   * @param {number} qty
   * @returns {Promise<boolean>}
   */
  async updateQuota(tierId, qty) {
    if (tierId === undefined || qty === undefined) {
      throw new Error('Parameter tierId dan kuota wajib diisi.');
    }
    if (Number(qty) < 0) {
      throw new Error('Alokasi kuota tiket tidak boleh bernilai negatif.');
    }
    return this.#ticketModel.updateQuota(Number(tierId), Number(qty));
  }

  /**
   * Memperbarui kuota dan harga tier tiket secara bersamaan
   * @param {number} tierId
   * @param {number} qty
   * @param {number} [harga]
   * @returns {Promise<boolean>}
   */
  async updateTier(tierId, qty, harga) {
    if (tierId === undefined || qty === undefined) {
      throw new Error('Parameter tierId dan kuota wajib diisi.');
    }
    if (Number(qty) < 0) {
      throw new Error('Alokasi kuota tiket tidak boleh bernilai negatif.');
    }
    if (harga === undefined || harga === null || harga === '') {
      return this.#ticketModel.updateQuota(Number(tierId), Number(qty));
    }
    if (Number.isNaN(Number(harga)) || Number(harga) < 0) {
      throw new Error('Harga tiket tidak boleh bernilai negatif.');
    }
    return this.#ticketModel.updateTier(Number(tierId), Number(qty), Number(harga));
  }

  /**
   * Mengambil seluruh tier tiket milik acara tertentu
   * @param {number} eventId
   * @returns {Promise<Tiket[]>}
   */
  async getTicketsByEvent(eventId) {
    return this.#ticketModel.findByEvent(Number(eventId) || 1);
  }

  /**
   * Mengambil seluruh kategori tiket lintas acara beserta total kuota untuk laporan
   * @returns {Promise<Tiket[]>}
   */
  async getAllTicketsWithQuota() {
    return this.#ticketModel.findAllWithQuota();
  }

  /**
   * Menambahkan kategori tiket baru pada acara tertentu
   * @param {{ eventId?: number, tier: string, harga?: number, total_kuota?: number, sisa_kuota?: number }} data
   * @returns {Promise<Tiket>}
   */
  async createTier(data) {
    const tier = String(data?.tier || '').trim();
    if (!tier) {
      throw new Error('Nama kategori tiket wajib diisi.');
    }
    const harga = Number(data?.harga ?? 0);
    const totalKuota = Number(
      data?.total_kuota !== undefined
        ? data.total_kuota
        : data?.kuota !== undefined
        ? data.kuota
        : data?.sisa_kuota ?? 0
    );
    const sisaKuota = Number(
      data?.sisa_kuota !== undefined ? data.sisa_kuota : totalKuota
    );

    if (Number.isNaN(harga) || harga < 0) {
      throw new Error('Harga tiket tidak boleh bernilai negatif.');
    }
    if (Number.isNaN(totalKuota) || totalKuota < 0 || Number.isNaN(sisaKuota) || sisaKuota < 0) {
      throw new Error('Kuota tiket tidak boleh bernilai negatif.');
    }

    return this.#ticketModel.create({
      event_id: Number(data?.eventId ?? data?.event_id) || 1,
      tier,
      harga,
      total_kuota: totalKuota,
      sisa_kuota: sisaKuota,
    });
  }

  /**
   * Memperbarui nama kategori, harga, total kuota, dan sisa kuota tiket secara inline
   * @param {number} tierId
   * @param {{ tier: string, harga: number, total_kuota: number, sisa_kuota: number }} data
   * @returns {Promise<boolean>}
   */
  async updateTierDetails(tierId, data) {
    if (!tierId) {
      throw new Error('Parameter tierId wajib diisi.');
    }
    const tier = String(data?.tier || '').trim();
    if (!tier) {
      throw new Error('Nama kategori tiket wajib diisi.');
    }
    const harga = Number(data?.harga);
    const totalKuota = Number(data?.total_kuota);
    const sisaKuota = Number(data?.sisa_kuota);

    if (Number.isNaN(harga) || harga < 0) {
      throw new Error('Harga tiket tidak boleh bernilai negatif.');
    }
    if (Number.isNaN(totalKuota) || totalKuota < 0 || Number.isNaN(sisaKuota) || sisaKuota < 0) {
      throw new Error('Kuota tiket tidak boleh bernilai negatif.');
    }
    if (sisaKuota > totalKuota) {
      throw new Error('Sisa kuota tidak boleh melebihi total kuota.');
    }

    return this.#ticketModel.updateFull(Number(tierId), {
      tier,
      harga,
      total_kuota: totalKuota,
      sisa_kuota: sisaKuota,
    });
  }

  /**
   * Menghapus kategori tiket berdasarkan ID
   * @param {number} tierId
   * @returns {Promise<boolean>}
   */
  async deleteTier(tierId) {
    if (!tierId) {
      throw new Error('Parameter tierId wajib diisi.');
    }
    return this.#ticketModel.delete(Number(tierId));
  }
}

export default EventController;
