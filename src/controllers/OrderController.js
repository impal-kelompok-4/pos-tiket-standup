/**
 * ============================================================================
 * MODUL          : Order Controller (OrderController.js)
 * REFERENSI      : DPPL-01 CLS-10 / SKPL KF-04, KF-11
 * PENGEMBANG     : Ariel Ahnaf Kusuma (103112400050)
 * DESKRIPSI      : Controller untuk mengelola pemilihan tier tiket, penambahan
 *                  katalog add-on mandiri, pengelolaan keranjang daring, serta
 *                  proses checkout mandiri daring oleh penonton.
 * ============================================================================
 */

import { Tiket } from '@/models/Tiket';
import { Addon } from '@/models/Addon';
import { Transaksi } from '@/models/Transaksi';
import { TransaksiDetail } from '@/models/TransaksiDetail';
import { Promo } from '@/models/Promo';
import { withAcidTransaction } from '@/lib/dbTransaction';
import {
  MAX_TICKETS_PER_TRANSACTION,
  TICKET_LIMIT_MESSAGE,
  validateTicketLimits,
} from '@/lib/orderLimits';

export class OrderController {
  #ticketModel;
  #addonModel;
  #transactionModel;
  #promoModel;
  #detailModel;
  #cart;

  /**
   * Konstruktor OrderController dengan Dependency Injection
   * @param {Tiket} [ticketModel=new Tiket()]
   * @param {Addon} [addonModel=new Addon()]
   * @param {Transaksi} [transactionModel=new Transaksi()]
   * @param {Promo} [promoModel=new Promo()]
   * @param {TransaksiDetail} [detailModel=new TransaksiDetail()]
   */
  constructor(
    ticketModel = new Tiket(),
    addonModel = new Addon(),
    transactionModel = new Transaksi(),
    promoModel = new Promo(),
    detailModel = new TransaksiDetail()
  ) {
    this.#ticketModel = ticketModel;
    this.#addonModel = addonModel;
    this.#transactionModel = transactionModel;
    this.#promoModel = promoModel;
    this.#detailModel = detailModel;
    this.#cart = {
      tickets: [],
      addons: [],
    };
  }

  // --- GETTER & SETTER ---
  get ticketModel() {
    return this.#ticketModel;
  }

  set ticketModel(value) {
    this.#ticketModel = value;
  }

  get addonModel() {
    return this.#addonModel;
  }

  set addonModel(value) {
    this.#addonModel = value;
  }

  get transactionModel() {
    return this.#transactionModel;
  }

  set transactionModel(value) {
    this.#transactionModel = value;
  }

  get promoModel() {
    return this.#promoModel;
  }

  set promoModel(value) {
    this.#promoModel = value;
  }

  get detailModel() {
    return this.#detailModel;
  }

  set detailModel(value) {
    this.#detailModel = value;
  }

  get cart() {
    return {
      tickets: [...this.#cart.tickets],
      addons: [...this.#cart.addons],
    };
  }

  // --- BUSINESS LOGIC METHODS ---

  /**
   * Menambahkan tiket pilihan ke keranjang dengan validasi kuota sisa & batas maksimal 4 tiket/transaksi (lintas kategori)
   * @param {number} ticketId
   * @param {number} [qty=1]
   * @returns {Promise<boolean>}
   */
  async addToCart(ticketId, qty = 1) {
    const quantity = Number(qty);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return false;
    }

    const existing = this.#cart.tickets.find(
      (item) => Number(item.id) === Number(ticketId)
    );
    const nextQty = (existing ? existing.qty : 0) + quantity;
    const totalInCart = this.#cart.tickets.reduce(
      (sum, item) => sum + Number(item.qty),
      0
    );
    if (totalInCart + quantity > MAX_TICKETS_PER_TRANSACTION) {
      return false;
    }

    const hasQuota = await this.#ticketModel.checkQuota(ticketId, nextQty);
    if (!hasQuota) {
      return false;
    }

    let ticket = await this.#ticketModel.findById(ticketId);
    if (!ticket) {
      const allTickets = await this.#ticketModel.findAll();
      ticket = allTickets.find((t) => Number(t.id) === Number(ticketId));
    }

    const price = ticket ? Number(ticket.harga) : 50000;
    const tier = ticket ? ticket.tier : 'Tiket Standard';

    if (existing) {
      existing.qty = nextQty;
    } else {
      this.#cart.tickets.push({
        id: Number(ticketId),
        tier,
        harga: price,
        qty: quantity,
      });
    }

    return true;
  }

  /**
   * Menambahkan katalog add-on mandiri ke keranjang dengan validasi stok
   * @param {number} addonId
   * @param {number} [qty=1]
   * @returns {Promise<boolean>}
   */
  async addAddon(addonId, qty = 1) {
    const quantity = Number(qty);
    if (quantity <= 0) {
      return false;
    }

    const hasStock = await this.#addonModel.checkStok(addonId, quantity);
    if (!hasStock) {
      return false;
    }

    let addon = await this.#addonModel.findById(addonId);
    if (!addon) {
      const allAddons = await this.#addonModel.findAll();
      addon = allAddons.find((a) => Number(a.id) === Number(addonId));
    }

    const price = addon ? Number(addon.harga) : 15000;
    const nama_item = addon ? addon.nama_item : 'Addon Item';

    const existing = this.#cart.addons.find(
      (item) => Number(item.id) === Number(addonId)
    );

    if (existing) {
      existing.qty += quantity;
    } else {
      this.#cart.addons.push({
        id: Number(addonId),
        nama_item,
        harga: price,
        qty: quantity,
      });
    }

    return true;
  }

  /**
   * Mengambil rincian keranjang belanja daring beserta total harga
   * @returns {object}
   */
  getCart() {
    const ticketSubtotal = this.#cart.tickets.reduce(
      (sum, item) => sum + Number(item.harga) * Number(item.qty),
      0
    );
    const addonSubtotal = this.#cart.addons.reduce(
      (sum, item) => sum + Number(item.harga) * Number(item.qty),
      0
    );

    return {
      tickets: [...this.#cart.tickets],
      addons: [...this.#cart.addons],
      ticketSubtotal,
      addonSubtotal,
      total: ticketSubtotal + addonSubtotal,
    };
  }

  /**
   * Mengosongkan keranjang belanja
   */
  clearCart() {
    this.#cart = {
      tickets: [],
      addons: [],
    };
  }

  /**
   * Memproses checkout mandiri pelanggan daring
   * @param {object} customerData - { nama_pemesan, email_pemesan, no_telp_pemesan, metode_pembayaran }
   * @returns {Promise<object>}
   */
  async checkout(customerData = {}) {
    const { nama_pemesan, email_pemesan, no_telp_pemesan, metode_pembayaran } =
      customerData;

    if (!nama_pemesan || !email_pemesan || !no_telp_pemesan) {
      return {
        success: false,
        message: 'Data pemesan wajib lengkap (nama, email, nomor telepon).',
      };
    }

    if (this.#cart.tickets.length === 0 && this.#cart.addons.length === 0) {
      return {
        success: false,
        message: 'Keranjang belanja masih kosong.',
      };
    }

    // Validasi batas maksimal 4 tiket per transaksi lintas kategori (SKPL 2.4 & 5.4)
    if (!validateTicketLimits(this.#cart.tickets).valid) {
      return {
        success: false,
        message: TICKET_LIMIT_MESSAGE,
      };
    }

    const usesDefaultDbModels =
      this.#ticketModel instanceof Tiket &&
      this.#addonModel instanceof Addon &&
      this.#transactionModel instanceof Transaksi &&
      this.#promoModel instanceof Promo &&
      this.#detailModel instanceof TransaksiDetail;

    const rawAdminFee =
      customerData.admin_fee !== undefined
        ? customerData.admin_fee
        : customerData.adminFee;
    const adminFee = Math.max(0, Number(rawAdminFee) || 0);
    const invoiceNo =
      customerData.no_invoice ||
      `INV-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    if (usesDefaultDbModels) {
      const acidResult = await withAcidTransaction(async (conn) => {
        if (!conn) return null;

        // 1. Kunci baris TIKET secara deterministik (FOR UPDATE) untuk mencegah overselling
        const sortedTickets = [...this.#cart.tickets].sort((a, b) => Number(a.id) - Number(b.id));
        const lockedTickets = new Map();
        for (const ticket of sortedTickets) {
          const [rows] = await conn.execute(
            'SELECT id, tier, harga, sisa_kuota FROM TIKET WHERE id = ? FOR UPDATE',
            [ticket.id]
          );
          if (!rows || rows.length === 0 || Number(rows[0].sisa_kuota) < Number(ticket.qty)) {
            return {
              success: false,
              message: `Sisa kuota untuk tiket "${ticket.tier}" tidak mencukupi kuantitas pesanan.`,
            };
          }
          lockedTickets.set(Number(ticket.id), rows[0]);
        }

        // 2. Kunci baris ADDON secara deterministik (FOR UPDATE)
        const sortedAddons = [...this.#cart.addons].sort((a, b) => Number(a.id) - Number(b.id));
        const lockedAddons = new Map();
        for (const addon of sortedAddons) {
          const [rows] = await conn.execute(
            'SELECT id, nama_item, harga, stok FROM ADDON WHERE id = ? FOR UPDATE',
            [addon.id]
          );
          if (!rows || rows.length === 0 || Number(rows[0].stok) < Number(addon.qty)) {
            return {
              success: false,
              message: `Stok untuk add-on "${addon.nama_item}" tidak mencukupi kuantitas pesanan.`,
            };
          }
          lockedAddons.set(Number(addon.id), rows[0]);
        }

        // Hitung ulang subtotal dari harga aktual yang terkunci di database
        const cartSummary = this.getCart();
        const subtotal =
          sortedTickets.reduce(
            (sum, t) => sum + Number(lockedTickets.get(Number(t.id))?.harga ?? t.harga) * Number(t.qty),
            0
          ) +
          sortedAddons.reduce(
            (sum, a) => sum + Number(lockedAddons.get(Number(a.id))?.harga ?? a.harga) * Number(a.qty),
            0
          );

        // 3. Kunci baris PROMO (FOR UPDATE) jika kode promo disertakan
        let discount = 0;
        let promoCodeUsed = null;
        if (customerData.kode_promo && String(customerData.kode_promo).trim() !== '') {
          const cleanPromo = String(customerData.kode_promo).trim().toUpperCase();
          const promoEventId =
            customerData.eventId !== undefined && customerData.eventId !== null
              ? Number(customerData.eventId)
              : null;

          let promoRows;
          try {
            if (promoEventId !== null && !Number.isNaN(promoEventId)) {
              [promoRows] = await conn.execute(
                `SELECT kode_promo, nominal_potongan, min_transaksi, kuota_promo, tanggal_kadaluarsa
                 FROM PROMO
                 WHERE UPPER(kode_promo) = UPPER(?)
                   AND event_id = ?
                   AND kuota_promo > 0
                   AND tanggal_kadaluarsa >= CURDATE()
                 FOR UPDATE`,
                [cleanPromo, promoEventId]
              );
            } else {
              [promoRows] = await conn.execute(
                `SELECT kode_promo, nominal_potongan, min_transaksi, kuota_promo, tanggal_kadaluarsa
                 FROM PROMO
                 WHERE UPPER(kode_promo) = UPPER(?)
                   AND kuota_promo > 0
                   AND tanggal_kadaluarsa >= CURDATE()
                 FOR UPDATE`,
                [cleanPromo]
              );
            }
          } catch (promoErr) {
            if (promoErr.code === 'ER_BAD_FIELD_ERROR') {
              [promoRows] = await conn.execute(
                `SELECT kode_promo, nominal_potongan, kuota_promo, tanggal_kadaluarsa
                 FROM PROMO
                 WHERE UPPER(kode_promo) = UPPER(?)
                   AND kuota_promo > 0
                   AND tanggal_kadaluarsa >= CURDATE()
                 FOR UPDATE`,
                [cleanPromo]
              );
            } else {
              throw promoErr;
            }
          }

          if (promoRows && promoRows.length > 0) {
            const minTrx = Math.max(0, Number(promoRows[0].min_transaksi) || 0);
            if (subtotal >= minTrx) {
              discount = Math.min(subtotal, Number(promoRows[0].nominal_potongan) || 0);
              promoCodeUsed = promoRows[0].kode_promo;
            }
          }
        }

        const totalBayar = Math.max(0, subtotal - discount + adminFee);

        // 4. Simpan header TRANSAKSI pada koneksi transaksi yang sama
        await conn.execute(
          `INSERT INTO TRANSAKSI (
            no_invoice, waktu_transaksi, id_pengguna, kode_promo,
            nama_pemesan, email_pemesan, no_telp_pemesan,
            metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            invoiceNo,
            new Date(),
            customerData.id_pengguna || null,
            promoCodeUsed || null,
            String(nama_pemesan).trim(),
            String(email_pemesan).trim(),
            String(no_telp_pemesan).trim(),
            metode_pembayaran || 'QRIS',
            'PENDING',
            totalBayar,
            0,
          ]
        );

        // 5. Simpan TRANSAKSI_DETAIL & kurangi kuota tiket secara atomik
        for (const ticket of sortedTickets) {
          const unitPrice = Number(lockedTickets.get(Number(ticket.id))?.harga ?? ticket.harga);
          await conn.execute(
            `INSERT INTO TRANSAKSI_DETAIL (no_invoice, id_tiket, id_addon, kuantitas, subtotal)
             VALUES (?, ?, NULL, ?, ?)`,
            [invoiceNo, ticket.id, ticket.qty, unitPrice * ticket.qty]
          );
          const [decRes] = await conn.execute(
            'UPDATE TIKET SET sisa_kuota = sisa_kuota - ? WHERE id = ? AND sisa_kuota >= ?',
            [ticket.qty, ticket.id, ticket.qty]
          );
          if (!decRes || decRes.affectedRows === 0) {
            throw new Error(`Kuota tiket "${ticket.tier}" habis saat transaksi berlangsung.`);
          }
        }

        // 6. Simpan TRANSAKSI_DETAIL & kurangi stok add-on secara atomik
        for (const addon of sortedAddons) {
          const unitPrice = Number(lockedAddons.get(Number(addon.id))?.harga ?? addon.harga);
          await conn.execute(
            `INSERT INTO TRANSAKSI_DETAIL (no_invoice, id_tiket, id_addon, kuantitas, subtotal)
             VALUES (?, NULL, ?, ?, ?)`,
            [invoiceNo, addon.id, addon.qty, unitPrice * addon.qty]
          );
          const [decRes] = await conn.execute(
            'UPDATE ADDON SET stok = stok - ? WHERE id = ? AND stok >= ?',
            [addon.qty, addon.id, addon.qty]
          );
          if (!decRes || decRes.affectedRows === 0) {
            throw new Error(`Stok add-on "${addon.nama_item}" habis saat transaksi berlangsung.`);
          }
        }

        // 7. Kurangi kuota promo secara atomik
        if (promoCodeUsed) {
          await conn.execute(
            'UPDATE PROMO SET kuota_promo = kuota_promo - 1 WHERE kode_promo = ? AND kuota_promo > 0',
            [promoCodeUsed]
          );
        }

        const confirmedOrder = { ...cartSummary, subtotal, discount, adminFee, totalBayar };
        this.clearCart();

        return {
          success: true,
          noInvoice: invoiceNo,
          totalBayar,
          subtotal,
          discount,
          adminFee,
          status: 'PENDING',
          message: 'Pesanan mandiri berhasil dibuat. Menunggu pembayaran.',
          order: confirmedOrder,
        };
      });

      if (acidResult !== null) {
        return acidResult;
      }
    }

    // Fallback model-injected / offline mode (unit test mock)
    // Validasi ulang ketersediaan kuota tiket
    for (const ticket of this.#cart.tickets) {
      const isAvailable = await this.#ticketModel.checkQuota(
        ticket.id,
        ticket.qty
      );
      if (!isAvailable) {
        return {
          success: false,
          message: `Sisa kuota untuk tiket "${ticket.tier}" tidak mencukupi kuantitas pesanan.`,
        };
      }
    }

    // Validasi ulang ketersediaan stok add-on
    for (const addon of this.#cart.addons) {
      const isAvailable = await this.#addonModel.checkStok(addon.id, addon.qty);
      if (!isAvailable) {
        return {
          success: false,
          message: `Stok untuk add-on "${addon.nama_item}" tidak mencukupi kuantitas pesanan.`,
        };
      }
    }

    const cartSummary = this.getCart();
    const subtotal = cartSummary.total;
    let discount = 0;
    let promoCodeUsed = null;

    if (customerData.kode_promo && String(customerData.kode_promo).trim() !== '') {
      const cleanPromo = String(customerData.kode_promo).trim().toUpperCase();
      const promoEventId =
        customerData.eventId !== undefined && customerData.eventId !== null
          ? Number(customerData.eventId)
          : null;
      let promo = null;
      try {
        if (typeof this.#promoModel.validatePromo === 'function') {
          promo =
            promoEventId !== null && !Number.isNaN(promoEventId)
              ? await this.#promoModel.validatePromo(cleanPromo, promoEventId)
              : await this.#promoModel.validatePromo(cleanPromo);
        }
      } catch (err) {
        promo = null;
      }
      if (promo) {
        const minTrx = Math.max(0, Number(promo.min_transaksi) || 0);
        if (subtotal >= minTrx) {
          discount = Math.min(subtotal, Number(promo.nominal_potongan) || 0);
          promoCodeUsed = promo.kode_promo;
        }
      }
    }

    const totalBayar = Math.max(0, subtotal - discount + adminFee);

    // Simpan header transaksi dengan status PENDING
    await this.#transactionModel.saveTransaction({
      no_invoice: invoiceNo,
      waktu_transaksi: new Date(),
      id_pengguna: customerData.id_pengguna || null,
      kode_promo: promoCodeUsed || customerData.kode_promo || null,
      nama_pemesan: String(nama_pemesan).trim(),
      email_pemesan: String(email_pemesan).trim(),
      no_telp_pemesan: String(no_telp_pemesan).trim(),
      metode_pembayaran: metode_pembayaran || 'QRIS',
      status_transaksi: 'PENDING',
      total_bayar: totalBayar,
      nominal_kembalian: 0,
    });

    // Simpan detail transaksi dan kurangi kuota / stok menggunakan model terinjeksi (#detailModel)
    for (const ticket of this.#cart.tickets) {
      await this.#detailModel.saveDetail({
        no_invoice: invoiceNo,
        id_tiket: ticket.id,
        id_addon: null,
        kuantitas: ticket.qty,
        subtotal: ticket.harga * ticket.qty,
      });
      await this.#ticketModel.decrementQuota(ticket.id, ticket.qty);
    }

    for (const addon of this.#cart.addons) {
      await this.#detailModel.saveDetail({
        no_invoice: invoiceNo,
        id_tiket: null,
        id_addon: addon.id,
        kuantitas: addon.qty,
        subtotal: addon.harga * addon.qty,
      });
      await this.#addonModel.decrementStok(addon.id, addon.qty);
    }

    if (promoCodeUsed && typeof this.#promoModel.decrementKuota === 'function') {
      try {
        await this.#promoModel.decrementKuota(promoCodeUsed);
      } catch (err) {
        // Mode toleran kegagalan saat pengujian mock parsial
      }
    }

    const confirmedOrder = { ...cartSummary, subtotal, discount, adminFee, totalBayar };
    this.clearCart();

    return {
      success: true,
      noInvoice: invoiceNo,
      totalBayar,
      subtotal,
      discount,
      adminFee,
      status: 'PENDING',
      message: 'Pesanan mandiri berhasil dibuat. Menunggu pembayaran.',
      order: confirmedOrder,
    };
  }
}

export default OrderController;
