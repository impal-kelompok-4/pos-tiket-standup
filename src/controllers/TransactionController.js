/**
 * ============================================================================
 * MODUL          : Transaction Controller (TransactionController.js)
 * REFERENSI      : DPPL-01 CLS-09 / SKPL KF-01, KF-02
 * PENGEMBANG     : Ariel Ahnaf Kusuma (103112400050)
 * DESKRIPSI      : Controller untuk manajemen transaksi kasir PoS dan pemesanan
 *                  tiket, kalkulasi subtotal, diskon promo, proses pembayaran
 *                  tunai, penerbitan e-tiket QR, serta riwayat transaksi.
 * ============================================================================
 */

import crypto from 'crypto';
import { Transaksi } from '@/models/Transaksi';
import { Tiket } from '@/models/Tiket';
import { Addon } from '@/models/Addon';
import { Promo } from '@/models/Promo';
import { TransaksiDetail } from '@/models/TransaksiDetail';
import { TiketItem } from '@/models/TiketItem';
import { withAcidTransaction } from '@/lib/dbTransaction';
import {
  MAX_TICKETS_PER_TRANSACTION,
  TICKET_LIMIT_MESSAGE,
  validateTicketLimits,
} from '@/lib/orderLimits';

export class TransactionController {
  #transactionModel;
  #ticketModel;
  #addonModel;
  #promoModel;
  #detailModel;
  #tiketItemModel;
  #items;
  #activePromo;

  /**
   * Konstruktor TransactionController dengan Dependency Injection
   * @param {Transaksi} [transactionModel=new Transaksi()]
   * @param {Tiket} [ticketModel=new Tiket()]
   * @param {Addon} [addonModel=new Addon()]
   * @param {Promo} [promoModel=new Promo()]
   * @param {TransaksiDetail} [detailModel=new TransaksiDetail()]
   * @param {TiketItem} [tiketItemModel=new TiketItem()]
   */
  constructor(
    transactionModel = new Transaksi(),
    ticketModel = new Tiket(),
    addonModel = new Addon(),
    promoModel = new Promo(),
    detailModel = new TransaksiDetail(),
    tiketItemModel = new TiketItem()
  ) {
    this.#transactionModel = transactionModel;
    this.#ticketModel = ticketModel;
    this.#addonModel = addonModel;
    this.#promoModel = promoModel;
    this.#detailModel = detailModel;
    this.#tiketItemModel = tiketItemModel;
    this.#items = [];
    this.#activePromo = null;
  }

  // --- GETTER & SETTER ---
  get transactionModel() {
    return this.#transactionModel;
  }

  set transactionModel(value) {
    this.#transactionModel = value;
  }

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

  get tiketItemModel() {
    return this.#tiketItemModel;
  }

  set tiketItemModel(value) {
    this.#tiketItemModel = value;
  }

  get items() {
    return [...this.#items];
  }

  getItems() {
    return [...this.#items];
  }

  get activePromo() {
    return this.#activePromo;
  }

  // --- BUSINESS LOGIC METHODS ---

  /**
   * Menambahkan item tiket ke dalam daftar transaksi kasir (maksimal 4 tiket per transaksi lintas kategori)
   * @param {number} ticketId
   * @param {number} [qty=1]
   * @returns {Promise<boolean>}
   */
  async addItem(ticketId, qty = 1) {
    const quantity = Number(qty);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return false;
    }

    const existing = this.#items.find(
      (item) => item.type === 'ticket' && Number(item.id) === Number(ticketId)
    );
    const nextQty = (existing ? existing.qty : 0) + quantity;
    const totalTicketsInCart = this.#items
      .filter((item) => item.type === 'ticket')
      .reduce((sum, item) => sum + Number(item.qty), 0);
    if (totalTicketsInCart + quantity > MAX_TICKETS_PER_TRANSACTION) {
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
      this.#items.push({
        type: 'ticket',
        id: Number(ticketId),
        name: tier,
        price,
        qty: quantity,
      });
    }

    return true;
  }

  /**
   * Menambahkan katalog add-on ke dalam transaksi kasir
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
    const name = addon ? addon.nama_item : 'Addon Item';

    const existing = this.#items.find(
      (item) => item.type === 'addon' && Number(item.id) === Number(addonId)
    );

    if (existing) {
      existing.qty += quantity;
    } else {
      this.#items.push({
        type: 'addon',
        id: Number(addonId),
        name,
        price,
        qty: quantity,
      });
    }

    return true;
  }

  /**
   * Menghitung subtotal dari seluruh tiket dan add-on yang dipilih
   * @returns {number}
   */
  calculateSubtotal() {
    return this.#items.reduce(
      (sum, item) => sum + Number(item.price) * Number(item.qty),
      0
    );
  }

  /**
   * Mengintegrasikan validasi promo dan kalkulasi potongan harga
   * @param {string} promoCode
   * @param {number|null} [eventId=null]
   * @returns {Promise<object>}
   */
  async applyPromo(promoCode, eventId = null) {
    if (!promoCode || String(promoCode).trim() === '') {
      return {
        valid: false,
        discount: 0,
        message: 'Kode promo tidak boleh kosong.',
      };
    }

    const hasEventScope =
      eventId !== undefined && eventId !== null && eventId !== '' && !Number.isNaN(Number(eventId));
    const promo = hasEventScope
      ? await this.#promoModel.validatePromo(promoCode, Number(eventId))
      : await this.#promoModel.validatePromo(promoCode);
    if (!promo) {
      return {
        valid: false,
        discount: 0,
        message: hasEventScope
          ? 'Kode promo tidak valid untuk acara ini atau kuota promo telah habis.'
          : 'Kode promo tidak valid atau kuota promo telah habis.',
      };
    }

    const subtotal = this.calculateSubtotal();
    const minTransaksi = Math.max(0, Number(promo.min_transaksi) || 0);
    if (minTransaksi > 0 && subtotal < minTransaksi) {
      const formattedMin = new Intl.NumberFormat('id-ID', {
        maximumFractionDigits: 0,
      }).format(minTransaksi);
      return {
        valid: false,
        discount: 0,
        message: `Minimal transaksi untuk kode promo ini adalah Rp ${formattedMin}.`,
      };
    }
    const discount = Math.min(subtotal, Number(promo.nominal_potongan));
    this.#activePromo = promo;

    return {
      valid: true,
      discount,
      promoCode: promo.kode_promo,
      nominal_potongan: Number(promo.nominal_potongan),
    };
  }

  /**
   * Memproses pembayaran tunai dan menyelesaikan transaksi penjualan kasir
   * @param {number} cashAmount
   * @param {object} [customerData={}]
   * @returns {Promise<object>}
   */
  async processPayment(cashAmount, customerData = {}) {
    if (this.getItems().length === 0) {
      return {
        success: false,
        message: 'Keranjang transaksi kosong',
      };
    }

    if (!validateTicketLimits(this.#items).valid) {
      return {
        success: false,
        message: TICKET_LIMIT_MESSAGE,
      };
    }

    const subtotal = this.calculateSubtotal();
    const discount = this.#activePromo
      ? Math.min(subtotal, Number(this.#activePromo.nominal_potongan))
      : 0;
    const totalBayar = Math.max(0, subtotal - discount);
    const cash = Number(cashAmount) || 0;

    if (cash < totalBayar) {
      return {
        success: false,
        message: 'Nominal pembayaran tunai kurang.',
        totalBayar,
        cashAmount: cash,
        shortfall: totalBayar - cash,
      };
    }

    const kembalian = cash - totalBayar;
    const invoiceNo =
      customerData.no_invoice ||
      `TRX-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    const nama_pemesan = customerData.nama_pemesan || 'Customer Kasir';
    const email_pemesan = customerData.email_pemesan || 'kasir@standupcomedy.id';
    const no_telp_pemesan = customerData.no_telp_pemesan || '08123456789';
    const id_pengguna =
      customerData.id_pengguna !== undefined ? customerData.id_pengguna : null;
    const kode_promo = this.#activePromo ? this.#activePromo.kode_promo : null;

    const usesDefaultDbModels =
      this.#transactionModel instanceof Transaksi &&
      this.#ticketModel instanceof Tiket &&
      this.#addonModel instanceof Addon &&
      this.#promoModel instanceof Promo &&
      this.#detailModel instanceof TransaksiDetail &&
      this.#tiketItemModel instanceof TiketItem;

    if (usesDefaultDbModels) {
      const acidResult = await withAcidTransaction(async (conn) => {
        if (!conn) return null;

        const ticketItems = this.#items
          .filter((i) => i.type === 'ticket')
          .sort((a, b) => Number(a.id) - Number(b.id));
        const addonItems = this.#items
          .filter((i) => i.type === 'addon')
          .sort((a, b) => Number(a.id) - Number(b.id));

        for (const item of ticketItems) {
          const [rows] = await conn.execute(
            'SELECT id, tier, harga, sisa_kuota FROM TIKET WHERE id = ? FOR UPDATE',
            [item.id]
          );
          if (!rows || rows.length === 0 || Number(rows[0].sisa_kuota) < Number(item.qty)) {
            return {
              success: false,
              message: `Kuota tiket "${item.name}" tidak mencukupi kuantitas ${item.qty}.`,
            };
          }
        }

        for (const item of addonItems) {
          const [rows] = await conn.execute(
            'SELECT id, nama_item, harga, stok FROM ADDON WHERE id = ? FOR UPDATE',
            [item.id]
          );
          if (!rows || rows.length === 0 || Number(rows[0].stok) < Number(item.qty)) {
            return {
              success: false,
              message: `Stok produk add-on "${item.name}" tidak mencukupi kuantitas ${item.qty}.`,
            };
          }
        }

        if (kode_promo) {
          const [promoRows] = await conn.execute(
            `SELECT kode_promo, kuota_promo FROM PROMO
             WHERE UPPER(kode_promo) = UPPER(?)
               AND kuota_promo > 0
               AND tanggal_kadaluarsa >= CURDATE()
             FOR UPDATE`,
            [kode_promo]
          );
          if (!promoRows || promoRows.length === 0) {
            return {
              success: false,
              message: 'Kode promo sudah habis atau kadaluarsa saat transaksi diproses.',
            };
          }
        }

        await conn.execute(
          `INSERT INTO TRANSAKSI (
            no_invoice, waktu_transaksi, id_pengguna, kode_promo,
            nama_pemesan, email_pemesan, no_telp_pemesan,
            metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            invoiceNo,
            new Date(),
            id_pengguna,
            kode_promo,
            nama_pemesan,
            email_pemesan,
            no_telp_pemesan,
            'CASH',
            'PAID',
            totalBayar,
            kembalian,
          ]
        );

        const ticketsIssued = [];

        for (const item of this.#items) {
          const itemSubtotal = Number(item.price) * Number(item.qty);
          const [detailRes] = await conn.execute(
            `INSERT INTO TRANSAKSI_DETAIL (no_invoice, id_tiket, id_addon, kuantitas, subtotal)
             VALUES (?, ?, ?, ?, ?)`,
            [
              invoiceNo,
              item.type === 'ticket' ? item.id : null,
              item.type === 'addon' ? item.id : null,
              item.qty,
              itemSubtotal,
            ]
          );
          const idDetail = detailRes?.insertId || 1;

          if (item.type === 'ticket') {
            const [decRes] = await conn.execute(
              'UPDATE TIKET SET sisa_kuota = sisa_kuota - ? WHERE id = ? AND sisa_kuota >= ?',
              [item.qty, item.id, item.qty]
            );
            if (!decRes || decRes.affectedRows === 0) {
              throw new Error(`Kuota tiket "${item.name}" habis saat transaksi berlangsung.`);
            }

            for (let i = 0; i < item.qty; i++) {
              const kodeTiket = `TKT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
              const qrHash = `QRHASH-${crypto
                .createHash('sha256')
                .update(`${invoiceNo}-${kodeTiket}-${i}`)
                .digest('hex')
                .slice(0, 24)}`;

              await conn.execute(
                `INSERT INTO TIKET_ITEM (kode_tiket, id_detail, qr_code_hash, status_kehadiran, waktu_checkin)
                 VALUES (?, ?, ?, ?, ?)`,
                [kodeTiket, idDetail, qrHash, 'Belum Hadir', null]
              );

              ticketsIssued.push({
                kode_tiket: kodeTiket,
                qr_code_hash: qrHash,
                tierId: item.id,
                tierName: item.name,
              });
            }
          } else if (item.type === 'addon') {
            const [decRes] = await conn.execute(
              'UPDATE ADDON SET stok = stok - ? WHERE id = ? AND stok >= ?',
              [item.qty, item.id, item.qty]
            );
            if (!decRes || decRes.affectedRows === 0) {
              throw new Error(`Stok add-on "${item.name}" habis saat transaksi berlangsung.`);
            }
          }
        }

        if (kode_promo) {
          await conn.execute(
            'UPDATE PROMO SET kuota_promo = kuota_promo - 1 WHERE kode_promo = ? AND kuota_promo > 0',
            [kode_promo]
          );
        }

        const processedItems = [...this.#items];
        this.#items = [];
        this.#activePromo = null;

        return {
          success: true,
          noInvoice: invoiceNo,
          subtotal,
          discount,
          promoCode: kode_promo,
          cashAmount: cash,
          totalBayar,
          change: kembalian,
          tickets: ticketsIssued,
          items: processedItems,
        };
      });

      if (acidResult !== null) {
        return acidResult;
      }
    }

    // Fallback mode mock / offline (unit test)
    // Simpan ke tabel TRANSAKSI
    await this.#transactionModel.saveTransaction({
      no_invoice: invoiceNo,
      waktu_transaksi: new Date(),
      id_pengguna,
      kode_promo,
      nama_pemesan,
      email_pemesan,
      no_telp_pemesan,
      metode_pembayaran: 'CASH',
      status_transaksi: 'PAID',
      total_bayar: totalBayar,
      nominal_kembalian: kembalian,
    });

    const ticketsIssued = [];

    // Simpan ke tabel TRANSAKSI_DETAIL dan terbitkan TIKET_ITEM
    for (const item of this.#items) {
      const itemSubtotal = Number(item.price) * Number(item.qty);
      const detailPayload = {
        no_invoice: invoiceNo,
        id_tiket: item.type === 'ticket' ? item.id : null,
        id_addon: item.type === 'addon' ? item.id : null,
        kuantitas: item.qty,
        subtotal: itemSubtotal,
      };

      const savedDetail = await this.#detailModel.saveDetail(detailPayload);
      const idDetail = savedDetail?.id_detail || 1;

      if (item.type === 'ticket') {
        await this.#ticketModel.decrementQuota(item.id, item.qty);

        for (let i = 0; i < item.qty; i++) {
          const kodeTiket = `TKT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          const qrHash = `QRHASH-${crypto
            .createHash('sha256')
            .update(`${invoiceNo}-${kodeTiket}-${i}`)
            .digest('hex')
            .slice(0, 24)}`;

          await this.#tiketItemModel.create({
            kode_tiket: kodeTiket,
            id_detail: idDetail,
            qr_code_hash: qrHash,
            status_kehadiran: 'Belum Hadir',
            waktu_checkin: null,
          });

          ticketsIssued.push({
            kode_tiket: kodeTiket,
            qr_code_hash: qrHash,
            tierId: item.id,
            tierName: item.name,
          });
        }
      } else if (item.type === 'addon') {
        await this.#addonModel.decrementStok(item.id, item.qty);
      }
    }

    // Kurangi kuota promo jika digunakan
    if (this.#activePromo) {
      await this.#promoModel.decrementKuota(this.#activePromo.kode_promo);
    }

    const processedItems = [...this.#items];
    this.#items = [];
    this.#activePromo = null;

    return {
      success: true,
      noInvoice: invoiceNo,
      subtotal,
      discount,
      promoCode: kode_promo,
      cashAmount: cash,
      totalBayar,
      change: kembalian,
      tickets: ticketsIssued,
      items: processedItems,
    };
  }

  /**
   * Alias eksplisit untuk proses pembayaran tunai kasir
   * @param {number} cashAmount
   * @param {object} [customerData={}]
   * @returns {Promise<object>}
   */
  async processCashPayment(cashAmount, customerData = {}) {
    return this.processPayment(cashAmount, customerData);
  }

  /**
   * Membuat transaksi daring baru dengan status PENDING
   * @param {object} orderData
   * @returns {Promise<object>}
   */
  async createPendingTransaction(orderData) {
    const invoiceNo =
      orderData.no_invoice ||
      `TRX-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    const items = orderData.items || [];
    const limitCheck = validateTicketLimits(items);
    if (!limitCheck.valid) {
      return {
        success: false,
        message: limitCheck.message,
      };
    }

    const usesDefaultDbModels =
      this.#transactionModel instanceof Transaksi &&
      this.#ticketModel instanceof Tiket &&
      this.#addonModel instanceof Addon &&
      this.#promoModel instanceof Promo &&
      this.#detailModel instanceof TransaksiDetail;

    if (usesDefaultDbModels) {
      const acidResult = await withAcidTransaction(async (conn) => {
        if (!conn) return null;

        const ticketItems = items
          .filter((i) => i.type !== 'addon')
          .sort((a, b) => Number(a.id) - Number(b.id));
        const addonItems = items
          .filter((i) => i.type === 'addon')
          .sort((a, b) => Number(a.id) - Number(b.id));

        const lockedTickets = new Map();
        for (const item of ticketItems) {
          const qty = Number(item.qty) || 1;
          const [rows] = await conn.execute(
            'SELECT id, tier, harga, sisa_kuota FROM TIKET WHERE id = ? FOR UPDATE',
            [item.id]
          );
          if (!rows || rows.length === 0 || Number(rows[0].sisa_kuota) < qty) {
            return {
              success: false,
              message: `Kuota tiket ID ${item.id} tidak mencukupi kuantitas ${qty}.`,
            };
          }
          lockedTickets.set(Number(item.id), rows[0]);
        }

        const lockedAddons = new Map();
        for (const item of addonItems) {
          const qty = Number(item.qty) || 1;
          const [rows] = await conn.execute(
            'SELECT id, nama_item, harga, stok FROM ADDON WHERE id = ? FOR UPDATE',
            [item.id]
          );
          if (!rows || rows.length === 0 || Number(rows[0].stok) < qty) {
            return {
              success: false,
              message: `Stok produk add-on ID ${item.id} tidak mencukupi kuantitas ${qty}.`,
            };
          }
          lockedAddons.set(Number(item.id), rows[0]);
        }

        let subtotal = 0;
        for (const item of items) {
          const qty = Number(item.qty) || 1;
          const unitPrice =
            item.type === 'addon'
              ? Number(lockedAddons.get(Number(item.id))?.harga ?? item.price) || 15000
              : Number(lockedTickets.get(Number(item.id))?.harga ?? item.price) || 50000;
          subtotal += unitPrice * qty;
        }

        let discount = 0;
        let promoCodeUsed = null;
        if (orderData.promoCode) {
          const hasEventScope =
            orderData.eventId !== undefined &&
            orderData.eventId !== null &&
            orderData.eventId !== '' &&
            !Number.isNaN(Number(orderData.eventId));
          let promoRows;
          try {
            if (hasEventScope) {
              [promoRows] = await conn.execute(
                `SELECT kode_promo, nominal_potongan, min_transaksi, kuota_promo
                 FROM PROMO
                 WHERE UPPER(kode_promo) = UPPER(?)
                   AND event_id = ?
                   AND kuota_promo > 0
                   AND tanggal_kadaluarsa >= CURDATE()
                 FOR UPDATE`,
                [orderData.promoCode, Number(orderData.eventId)]
              );
            } else {
              [promoRows] = await conn.execute(
                `SELECT kode_promo, nominal_potongan, min_transaksi, kuota_promo
                 FROM PROMO
                 WHERE UPPER(kode_promo) = UPPER(?)
                   AND kuota_promo > 0
                   AND tanggal_kadaluarsa >= CURDATE()
                 FOR UPDATE`,
                [orderData.promoCode]
              );
            }
          } catch (promoErr) {
            if (promoErr.code === 'ER_BAD_FIELD_ERROR') {
              [promoRows] = await conn.execute(
                `SELECT kode_promo, nominal_potongan, kuota_promo
                 FROM PROMO
                 WHERE UPPER(kode_promo) = UPPER(?)
                   AND kuota_promo > 0
                   AND tanggal_kadaluarsa >= CURDATE()
                 FOR UPDATE`,
                [orderData.promoCode]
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

        const totalBayar = Math.max(0, subtotal - discount);

        await conn.execute(
          `INSERT INTO TRANSAKSI (
            no_invoice, waktu_transaksi, id_pengguna, kode_promo,
            nama_pemesan, email_pemesan, no_telp_pemesan,
            metode_pembayaran, status_transaksi, total_bayar, nominal_kembalian
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            invoiceNo,
            new Date(),
            orderData.id_pengguna || null,
            promoCodeUsed,
            orderData.nama_pemesan || 'Pelanggan Online',
            orderData.email_pemesan || 'online@standupcomedy.id',
            orderData.no_telp_pemesan || '081234567890',
            orderData.metode_pembayaran || 'QRIS',
            'PENDING',
            totalBayar,
            0,
          ]
        );

        for (const item of items) {
          const qty = Number(item.qty) || 1;
          const unitPrice =
            item.type === 'addon'
              ? Number(lockedAddons.get(Number(item.id))?.harga ?? item.price) || 15000
              : Number(lockedTickets.get(Number(item.id))?.harga ?? item.price) || 50000;

          await conn.execute(
            `INSERT INTO TRANSAKSI_DETAIL (no_invoice, id_tiket, id_addon, kuantitas, subtotal)
             VALUES (?, ?, ?, ?, ?)`,
            [
              invoiceNo,
              item.type === 'addon' ? null : item.id,
              item.type === 'addon' ? item.id : null,
              qty,
              unitPrice * qty,
            ]
          );

          if (item.type === 'addon') {
            const [decRes] = await conn.execute(
              'UPDATE ADDON SET stok = stok - ? WHERE id = ? AND stok >= ?',
              [qty, item.id, qty]
            );
            if (!decRes || decRes.affectedRows === 0) {
              throw new Error(`Stok add-on ID ${item.id} habis saat transaksi berlangsung.`);
            }
          } else {
            const [decRes] = await conn.execute(
              'UPDATE TIKET SET sisa_kuota = sisa_kuota - ? WHERE id = ? AND sisa_kuota >= ?',
              [qty, item.id, qty]
            );
            if (!decRes || decRes.affectedRows === 0) {
              throw new Error(`Kuota tiket ID ${item.id} habis saat transaksi berlangsung.`);
            }
          }
        }

        if (promoCodeUsed) {
          await conn.execute(
            'UPDATE PROMO SET kuota_promo = kuota_promo - 1 WHERE kode_promo = ? AND kuota_promo > 0',
            [promoCodeUsed]
          );
        }

        return {
          success: true,
          noInvoice: invoiceNo,
          totalBayar,
          status: 'PENDING',
        };
      });

      if (acidResult !== null) {
        return acidResult;
      }
    }

    let subtotal = 0;

    for (const item of items) {
      let unitPrice = Number(item.price) || 0;
      if (!unitPrice) {
        if (item.type === 'ticket') {
          const t = await this.#ticketModel.findById(item.id);
          unitPrice = t ? Number(t.harga) : 50000;
        } else {
          const a = await this.#addonModel.findById(item.id);
          unitPrice = a ? Number(a.harga) : 15000;
        }
      }
      subtotal += unitPrice * (Number(item.qty) || 1);
    }

    let discount = 0;
    let promoCodeUsed = null;
    if (orderData.promoCode) {
      const hasEventScope =
        orderData.eventId !== undefined &&
        orderData.eventId !== null &&
        orderData.eventId !== '' &&
        !Number.isNaN(Number(orderData.eventId));
      const promo = hasEventScope
        ? await this.#promoModel.validatePromo(orderData.promoCode, Number(orderData.eventId))
        : await this.#promoModel.validatePromo(orderData.promoCode);
      if (promo) {
        const minTrx = Math.max(0, Number(promo.min_transaksi) || 0);
        if (subtotal >= minTrx) {
          discount = Math.min(subtotal, Number(promo.nominal_potongan));
          promoCodeUsed = promo.kode_promo;
        }
      }
    }

    const totalBayar = Math.max(0, subtotal - discount);

    await this.#transactionModel.saveTransaction({
      no_invoice: invoiceNo,
      waktu_transaksi: new Date(),
      id_pengguna: orderData.id_pengguna || null,
      kode_promo: promoCodeUsed,
      nama_pemesan: orderData.nama_pemesan || 'Pelanggan Online',
      email_pemesan: orderData.email_pemesan || 'online@standupcomedy.id',
      no_telp_pemesan: orderData.no_telp_pemesan || '081234567890',
      metode_pembayaran: orderData.metode_pembayaran || 'QRIS',
      status_transaksi: 'PENDING',
      total_bayar: totalBayar,
      nominal_kembalian: 0,
    });

    for (const item of items) {
      let unitPrice = Number(item.price) || 0;
      const qty = Number(item.qty) || 1;
      if (!unitPrice) {
        if (item.type === 'ticket') {
          const t = await this.#ticketModel.findById(item.id);
          unitPrice = t ? Number(t.harga) : 50000;
        } else {
          const a = await this.#addonModel.findById(item.id);
          unitPrice = a ? Number(a.harga) : 15000;
        }
      }

      await this.#detailModel.saveDetail({
        no_invoice: invoiceNo,
        id_tiket: item.type === 'ticket' ? item.id : null,
        id_addon: item.type === 'addon' ? item.id : null,
        kuantitas: qty,
        subtotal: unitPrice * qty,
      });

      if (item.type === 'ticket') {
        await this.#ticketModel.decrementQuota(item.id, qty);
      } else if (item.type === 'addon') {
        await this.#addonModel.decrementStok(item.id, qty);
      }
    }

    if (promoCodeUsed && typeof this.#promoModel.decrementKuota === 'function') {
      try {
        await this.#promoModel.decrementKuota(promoCodeUsed);
      } catch {
        // Mode toleran saat pengujian mock parsial
      }
    }

    return {
      success: true,
      noInvoice: invoiceNo,
      totalBayar,
      status: 'PENDING',
    };
  }

  /**
   * Mengambil riwayat seluruh transaksi
   * @returns {Promise<Transaksi[]>}
   */
  async getAllTransactions(dateRange = null) {
    return dateRange
      ? this.#transactionModel.findAll(dateRange)
      : this.#transactionModel.findAll();
  }

  /**
   * Mengambil riwayat transaksi milik acara tertentu
   * @param {number} eventId
   * @param {{ startDate?: string|null, endDate?: string|null }|null} [dateRange=null]
   * @returns {Promise<Transaksi[]>}
   */
  async getTransactionsByEvent(eventId, dateRange = null) {
    return dateRange
      ? this.#transactionModel.findByEvent(Number(eventId) || 1, dateRange)
      : this.#transactionModel.findByEvent(Number(eventId) || 1);
  }

  /**
   * Mengambil detail transaksi berdasarkan nomor invoice
   * @param {string} invoiceNo
   * @returns {Promise<Transaksi|null>}
   */
  async getTransaction(invoiceNo) {
    return this.#transactionModel.findByInvoice(invoiceNo);
  }

  /**
   * Mengosongkan keranjang item transaksi saat ini
   */
  clearItems() {
    this.#items = [];
    this.#activePromo = null;
  }
}

export default TransactionController;
