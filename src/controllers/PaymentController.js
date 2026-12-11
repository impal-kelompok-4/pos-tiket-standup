/**
 * ============================================================================
 * MODUL          : Payment Controller (PaymentController.js)
 * REFERENSI      : DPPL-01 CLS-11 / SKPL KF-02, KF-05
 * PENGEMBANG     : Ariel Ahnaf Kusuma (103112400050)
 * DESKRIPSI      : Controller untuk validasi pembayaran tunai kasir, kalkulasi
 *                  uang kembalian, inisiasi gateway pembayaran online (QRIS/VA),
 *                  serta penanganan callback webhook status pembayaran.
 * ============================================================================
 */

import crypto from 'crypto';
import { Transaksi } from '@/models/Transaksi';
import { TransaksiDetail } from '@/models/TransaksiDetail';
import { TiketItem } from '@/models/TiketItem';
import { Tiket } from '@/models/Tiket';
import { Addon } from '@/models/Addon';
import { Promo } from '@/models/Promo';
import pool from '@/config/db';
import {
  isSmtpConfigured,
  isDeliverableCustomerEmail,
  sendOrderETicketEmail,
} from '@/lib/mailer';
import {
  chargeQris,
  chargeVirtualAccount,
  getTransactionStatus,
  cancelTransaction,
  isMidtransConfigured,
  getMidtransMode,
  mapMidtransStatus,
  formatMidtransExpiryForMysql,
  parseMidtransExpiryToIso,
  normalizeVaBank,
} from '@/lib/midtrans';

const PAID_STATUS_ALIASES = new Set(['PAID', 'SETTLEMENT', 'CAPTURE', 'SUCCESS']);
const EXPIRED_STATUS_ALIASES = new Set([
  'EXPIRED',
  'EXPIRE',
  'FAILED',
  'FAILURE',
  'CANCEL',
  'CANCELLED',
  'DENY',
]);

export class PaymentController {
  #transactionModel;
  #detailModel;
  #tiketItemModel;
  #ticketModel;
  #addonModel;
  #promoModel;

  /**
   * Konstruktor PaymentController dengan Dependency Injection
   * @param {Transaksi} [transactionModel=new Transaksi()]
   * @param {TransaksiDetail} [detailModel=new TransaksiDetail()]
   * @param {TiketItem} [tiketItemModel=new TiketItem()]
   * @param {Tiket} [ticketModel=new Tiket()]
   * @param {Addon} [addonModel=new Addon()]
   * @param {Promo} [promoModel=new Promo()]
   */
  constructor(
    transactionModel = new Transaksi(),
    detailModel = new TransaksiDetail(),
    tiketItemModel = new TiketItem(),
    ticketModel = new Tiket(),
    addonModel = new Addon(),
    promoModel = new Promo()
  ) {
    this.#transactionModel = transactionModel;
    this.#detailModel = detailModel;
    this.#tiketItemModel = tiketItemModel;
    this.#ticketModel = ticketModel;
    this.#addonModel = addonModel;
    this.#promoModel = promoModel;
  }

  // --- GETTER & SETTER ---
  get transactionModel() {
    return this.#transactionModel;
  }

  set transactionModel(value) {
    this.#transactionModel = value;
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

  // --- BUSINESS LOGIC METHODS ---

  /**
   * Memvalidasi pembayaran tunai dan menghitung kembalian transaksi
   * @param {number} totalBayar
   * @param {number} cashAmount
   * @returns {object}
   */
  validateCashPayment(totalBayar, cashAmount) {
    const total = Number(totalBayar) || 0;
    const cash = Number(cashAmount) || 0;

    if (cash < total) {
      return {
        isValid: false,
        change: 0,
        shortfall: total - cash,
        message: 'Nominal pembayaran tunai kurang.',
      };
    }

    return {
      isValid: true,
      change: cash - total,
      shortfall: 0,
      message: 'Pembayaran tunai mencukupi.',
    };
  }

  /**
   * Menginisiasi pembayaran online (Midtrans Core API QRIS saat MIDTRANS_SERVER_KEY
   * dikonfigurasi, atau fallback simulasi lokal untuk pengujian offline/VA)
   * @param {string} [noInvoice='TRX-TEMP']
   * @param {string} [method='QRIS'] - 'QRIS' | 'VA'
   * @param {object} [options={}] - { grossAmount, customer, expiryDurationMinutes }
   * @returns {Promise<object>}
   */
  async initiatePayment(noInvoice = 'TRX-TEMP', method = 'QRIS', options = {}) {
    const invoice = String(noInvoice || 'TRX-TEMP');
    const gatewayOrderId = String(options.gatewayOrderId || invoice);
    const paymentMethod = String(method || 'QRIS').toUpperCase();

    if (paymentMethod === 'QRIS' && isMidtransConfigured()) {
      const charge = await chargeQris({
        orderId: gatewayOrderId,
        grossAmount: options.grossAmount,
        customer: options.customer || {},
        expiryDurationMinutes: options.expiryDurationMinutes || 15,
      });

      if (typeof this.#transactionModel.updatePaymentGatewayData === 'function') {
        await this.#transactionModel.updatePaymentGatewayData(invoice, {
          metode_pembayaran: 'QRIS',
          midtrans_transaction_id: charge.transactionId,
          midtrans_order_id: gatewayOrderId,
          payment_qr_string: charge.qrString,
          payment_qr_url: charge.qrImageUrl,
          payment_va_number: null,
          payment_va_bank: null,
          payment_expires_at: formatMidtransExpiryForMysql(charge.expiryTime),
        });
      }

      return {
        paymentUrl: charge.qrImageUrl || `https://api.sandbox.midtrans.com/v2/qris/${charge.transactionId}/qr-code`,
        status: 'PENDING',
        noInvoice: invoice,
        gatewayOrderId,
        method: 'QRIS',
        qrString: charge.qrString,
        qrImageUrl: charge.qrImageUrl,
        transactionId: charge.transactionId,
        expiryTime: charge.expiryTime,
        expiryTimeIso: charge.expiryTimeIso,
        gatewayMode: charge.gatewayMode,
      };
    }

    if (paymentMethod === 'VA' && isMidtransConfigured()) {
      const charge = await chargeVirtualAccount({
        orderId: gatewayOrderId,
        grossAmount: options.grossAmount,
        bank: options.vaBank || 'bca',
        customer: options.customer || {},
        expiryDurationMinutes: options.expiryDurationMinutes || 15,
      });

      if (typeof this.#transactionModel.updatePaymentGatewayData === 'function') {
        await this.#transactionModel.updatePaymentGatewayData(invoice, {
          metode_pembayaran: 'VA',
          midtrans_transaction_id: charge.transactionId,
          midtrans_order_id: gatewayOrderId,
          payment_qr_string: null,
          payment_qr_url: null,
          payment_va_number: charge.vaNumber,
          payment_va_bank: charge.vaBank,
          payment_expires_at: formatMidtransExpiryForMysql(charge.expiryTime),
        });
      }

      return {
        paymentUrl: `https://simulator.sandbox.midtrans.com/${charge.vaBank}/va/index`,
        status: 'PENDING',
        noInvoice: invoice,
        gatewayOrderId,
        method: 'VA',
        vaNumber: charge.vaNumber,
        vaBank: charge.vaBank,
        transactionId: charge.transactionId,
        expiryTime: charge.expiryTime,
        expiryTimeIso: charge.expiryTimeIso,
        gatewayMode: charge.gatewayMode,
      };
    }

    const result = {
      paymentUrl: `https://payment-simulator.local/pay/${invoice}`,
      status: 'PENDING',
      noInvoice: invoice,
      method: paymentMethod,
      gatewayMode: 'simulation',
    };

    if (paymentMethod === 'VA') {
      result.vaNumber = `8801${Date.now()}`;
      result.vaBank = normalizeVaBank(options.vaBank || 'bca');
    } else {
      result.qrString = `00020101021226540014ID.LINKAJA.WWW01189360099900000000010215${Date.now()}`;
    }

    if (options.persistSimulation && typeof this.#transactionModel.updatePaymentGatewayData === 'function') {
      await this.#transactionModel.updatePaymentGatewayData(invoice, {
        metode_pembayaran: paymentMethod,
        midtrans_order_id: gatewayOrderId,
        payment_qr_string: paymentMethod === 'QRIS' ? result.qrString : null,
        payment_qr_url: null,
        payment_va_number: paymentMethod === 'VA' ? result.vaNumber : null,
        payment_va_bank: paymentMethod === 'VA' ? result.vaBank : null,
        payment_expires_at: null,
      });
    }

    return result;
  }

  /**
   * Menyelaraskan status transaksi PENDING dengan Midtrans Core API
   * (GET /v2/{order_id}/status). Memungkinkan deteksi otomatis lunas/kedaluwarsa
   * di localhost tanpa perlu ngrok webhook.
   * @param {string} noInvoice
   * @returns {Promise<object>}
   */
  async syncStatusWithMidtrans(noInvoice) {
    const invoice = String(noInvoice || '').trim();
    const gatewayMode = getMidtransMode();

    if (!invoice || !isMidtransConfigured()) {
      return {
        synced: false,
        transitioned: false,
        gatewayMode,
      };
    }

    if (typeof this.#transactionModel.findByInvoice !== 'function') {
      return {
        synced: false,
        transitioned: false,
        gatewayMode,
      };
    }

    const existingTrx = await this.#transactionModel.findByInvoice(invoice);
    if (!existingTrx) {
      return {
        synced: false,
        notFound: true,
        transitioned: false,
        gatewayMode,
      };
    }

    const currentStatus = String(existingTrx.status_transaksi || '').toUpperCase();
    const method = String(existingTrx.metode_pembayaran || '').toUpperCase();

    if (currentStatus !== 'PENDING' || method === 'CASH') {
      return {
        synced: false,
        transitioned: false,
        status: currentStatus,
        gatewayMode,
      };
    }

    try {
      const gatewayOrderId = existingTrx.midtrans_order_id || invoice;
      const mtStatus = await getTransactionStatus(gatewayOrderId);
      if (!mtStatus.found) {
        return {
          synced: true,
          transitioned: false,
          status: 'PENDING',
          gatewayMode,
        };
      }

      const mapped = mapMidtransStatus(
        mtStatus.transactionStatus,
        mtStatus.fraudStatus
      );

      if (mapped === 'PAID' || mapped === 'EXPIRED') {
        const webhookResult = await this.webhookNotification(invoice, mapped);
        return {
          synced: true,
          transitioned: true,
          status: webhookResult.status || mapped,
          midtransStatus: mtStatus.transactionStatus,
          gatewayMode,
          webhookResult,
        };
      }

      return {
        synced: true,
        transitioned: false,
        status: 'PENDING',
        midtransStatus: mtStatus.transactionStatus,
        expiryTimeIso: parseMidtransExpiryToIso(mtStatus.expiryTime),
        gatewayMode,
      };
    } catch (err) {
      return {
        synced: false,
        transitioned: false,
        status: currentStatus,
        gatewayMode,
        error: err.message,
      };
    }
  }

  /**
   * Membatalkan tagihan QRIS PENDING di Midtrans sekaligus memulihkan kuota & stok lokal.
   * Jika ternyata pembeli sudah menyelesaikan pembayaran di Midtrans, otomatis menyelaraskan
   * status menjadi PAID alih-alih membatalkannya.
   * @param {string} noInvoice
   * @returns {Promise<object>}
   */
  async cancelMidtransTransaction(noInvoice) {
    const invoice = String(noInvoice || '').trim();
    if (!invoice) {
      return {
        success: false,
        invalidStatus: true,
        message: 'Nomor invoice wajib disertakan.',
      };
    }

    const existingTrx =
      typeof this.#transactionModel.findByInvoice === 'function'
        ? await this.#transactionModel.findByInvoice(invoice)
        : null;

    if (!existingTrx) {
      return {
        success: false,
        notFound: true,
        noInvoice: invoice,
        message: `Transaksi dengan nomor invoice "${invoice}" tidak ditemukan.`,
      };
    }

    const prevStatus = String(existingTrx.status_transaksi || '').toUpperCase();
    const method = String(existingTrx.metode_pembayaran || '').toUpperCase();

    if (prevStatus === 'PAID') {
      const { tickets } = await this.issueTicketsForInvoice(invoice);
      return {
        success: false,
        conflict: true,
        alreadyPaid: true,
        status: 'PAID',
        noInvoice: invoice,
        tickets,
        message: `Transaksi ${invoice} sudah berstatus PAID dan tidak dapat dibatalkan.`,
      };
    }

    if (prevStatus === 'EXPIRED') {
      return {
        success: true,
        status: 'EXPIRED',
        noInvoice: invoice,
        alreadyProcessed: true,
        restored: false,
        tickets: [],
        message: `Transaksi ${invoice} sudah dibatalkan/kedaluwarsa.`,
      };
    }

    if (isMidtransConfigured() && method !== 'CASH') {
      const gatewayOrderId = existingTrx.midtrans_order_id || invoice;
      const cancelRes = await cancelTransaction(gatewayOrderId);
      if (!cancelRes.ok) {
        // Cek apakah transaksi sebenarnya sudah settlement/paid di Midtrans
        try {
          const mtStatus = await getTransactionStatus(gatewayOrderId);
          const mapped = mtStatus.found
            ? mapMidtransStatus(mtStatus.transactionStatus, mtStatus.fraudStatus)
            : null;
          if (mapped === 'PAID') {
            const paidRes = await this.webhookNotification(invoice, 'PAID');
            return {
              success: false,
              conflict: true,
              alreadyPaid: true,
              status: 'PAID',
              noInvoice: invoice,
              tickets: paidRes.tickets || [],
              message:
                'Pembayaran ternyata sudah diterima oleh Midtrans. Tagihan tidak dibatalkan.',
            };
          }
        } catch {
          // Lanjutkan pembatalan lokal jika transaksi belum tercatat atau sudah expire
        }
      }
    }

    return this.webhookNotification(invoice, 'EXPIRED');
  }

  /**
   * Mengubah metode pembayaran pada invoice PENDING yang sama (QRIS <-> VA BCA/BNI/BRI)
   * tanpa membuat invoice baru dan tanpa mengurangi kuota tiket / stok lagi.
   * Tagihan lama di Midtrans dibatalkan lalu dibuatkan charge baru dengan order_id ber-sufiks (-M2, -M3, ...).
   * @param {string} noInvoice
   * @param {string} newMethod - 'QRIS' | 'VA'
   * @param {object} [options={}] - { vaBank }
   * @returns {Promise<object>}
   */
  async changePaymentMethod(noInvoice, newMethod, options = {}) {
    const invoice = String(noInvoice || '').trim();
    const targetMethod = String(newMethod || '').trim().toUpperCase();

    if (!invoice) {
      return {
        success: false,
        invalidStatus: true,
        message: 'Nomor invoice wajib disertakan.',
      };
    }

    if (targetMethod !== 'QRIS' && targetMethod !== 'VA') {
      return {
        success: false,
        invalidStatus: true,
        message: 'Metode pembayaran hanya mendukung QRIS atau VA.',
      };
    }

    const existingTrx =
      typeof this.#transactionModel.findByInvoice === 'function'
        ? await this.#transactionModel.findByInvoice(invoice)
        : null;

    if (!existingTrx) {
      return {
        success: false,
        notFound: true,
        noInvoice: invoice,
        message: `Transaksi dengan nomor invoice "${invoice}" tidak ditemukan.`,
      };
    }

    const prevStatus = String(existingTrx.status_transaksi || '').toUpperCase();
    if (prevStatus === 'PAID') {
      const { tickets } = await this.issueTicketsForInvoice(invoice);
      return {
        success: false,
        conflict: true,
        alreadyPaid: true,
        status: 'PAID',
        noInvoice: invoice,
        tickets,
        message: 'Transaksi ini sudah lunas (PAID) sehingga metode pembayaran tidak dapat diubah.',
      };
    }

    if (prevStatus === 'EXPIRED') {
      return {
        success: false,
        conflict: true,
        status: 'EXPIRED',
        noInvoice: invoice,
        message: 'Transaksi ini sudah kedaluwarsa. Silakan buat pesanan baru.',
      };
    }

    const currentGatewayOrderId = existingTrx.midtrans_order_id || invoice;

    if (isMidtransConfigured()) {
      const cancelRes = await cancelTransaction(currentGatewayOrderId);
      if (!cancelRes.ok) {
        try {
          const mtStatus = await getTransactionStatus(currentGatewayOrderId);
          const mapped = mtStatus.found
            ? mapMidtransStatus(mtStatus.transactionStatus, mtStatus.fraudStatus)
            : null;
          if (mapped === 'PAID') {
            const paidRes = await this.webhookNotification(invoice, 'PAID');
            return {
              success: false,
              conflict: true,
              alreadyPaid: true,
              status: 'PAID',
              noInvoice: invoice,
              tickets: paidRes.tickets || [],
              message:
                'Pembayaran ternyata sudah diterima oleh Midtrans. Mengarahkan ke Struk & E-Tiket.',
            };
          }
        } catch {
          // Lanjutkan membuat tagihan baru bila tagihan lama sudah expire/belum ada
        }
      }
    }

    const suffixMatch = String(currentGatewayOrderId).match(/-M(\d+)$/);
    const nextAttempt = suffixMatch ? Number(suffixMatch[1]) + 1 : 2;
    const nextGatewayOrderId = `${invoice}-M${nextAttempt}`;

    const payment = await this.initiatePayment(invoice, targetMethod, {
      gatewayOrderId: nextGatewayOrderId,
      grossAmount: Number(existingTrx.total_bayar) || 0,
      vaBank: normalizeVaBank(options.vaBank || 'bca'),
      customer: {
        nama_pemesan: existingTrx.nama_pemesan,
        email_pemesan: existingTrx.email_pemesan,
        no_telp_pemesan: existingTrx.no_telp_pemesan,
      },
      expiryDurationMinutes: 15,
      persistSimulation: true,
    });

    return {
      success: true,
      noInvoice: invoice,
      method: targetMethod,
      vaBank: targetMethod === 'VA' ? payment.vaBank : null,
      payment,
      message: `Metode pembayaran berhasil diubah ke ${
        targetMethod === 'VA' ? `Virtual Account ${String(payment.vaBank || 'BCA').toUpperCase()}` : 'QRIS'
      } tanpa mengurangi kuota lagi.`,
    };
  }

  /**
   * Menormalisasi status callback dari payment gateway ke enum DB ('PAID' | 'EXPIRED' | 'PENDING')
   * @param {string} rawStatus
   * @returns {'PAID'|'EXPIRED'|'PENDING'|null}
   */
  normalizeStatus(rawStatus) {
    if (!rawStatus) return null;
    const upper = String(rawStatus).trim().toUpperCase();
    if (PAID_STATUS_ALIASES.has(upper)) return 'PAID';
    if (EXPIRED_STATUS_ALIASES.has(upper)) return 'EXPIRED';
    if (upper === 'PENDING') return 'PENDING';
    return null;
  }

  /**
   * Menerbitkan record TIKET_ITEM unik secara idempoten untuk invoice yang sudah PAID
   * @param {string} noInvoice
   * @returns {Promise<{ tickets: object[], newlyIssued: boolean }>}
   */
  async issueTicketsForInvoice(noInvoice) {
    if (typeof this.#tiketItemModel.findByInvoice === 'function') {
      const existingTickets = await this.#tiketItemModel.findByInvoice(noInvoice);
      if (Array.isArray(existingTickets) && existingTickets.length > 0) {
        return {
          tickets: existingTickets.map((t) =>
            typeof t.toJSON === 'function' ? t.toJSON() : t
          ),
          newlyIssued: false,
        };
      }
    }

    if (typeof this.#detailModel.findByInvoice !== 'function') {
      return { tickets: [], newlyIssued: false };
    }

    const details = await this.#detailModel.findByInvoice(noInvoice);
    if (!Array.isArray(details) || details.length === 0) {
      return { tickets: [], newlyIssued: false };
    }

    const ticketsIssued = [];

    for (const detail of details) {
      const idTiket = detail.id_tiket;
      const idDetail = detail.id_detail;
      const qty = Math.max(0, Number(detail.kuantitas) || 0);

      if (idTiket === null || idTiket === undefined || qty <= 0) {
        continue;
      }

      for (let i = 0; i < qty; i++) {
        const kodeTiket = `TKT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        const qrHash = `QRHASH-${crypto
          .createHash('sha256')
          .update(`${noInvoice}-${idDetail}-${kodeTiket}-${i}`)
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
          id_detail: idDetail,
          qr_code_hash: qrHash,
          status_kehadiran: 'Belum Hadir',
          waktu_checkin: null,
          tierId: idTiket,
        });
      }
    }

    return {
      tickets: ticketsIssued,
      newlyIssued: ticketsIssued.length > 0,
    };
  }

  /**
   * Mengembalikan kuota tiket, stok add-on, dan kuota promo saat transaksi kadaluarsa/dibatalkan
   * @param {string} noInvoice
   * @param {string|null} [promoCode=null]
   * @returns {Promise<void>}
   */
  async restoreInventoryForInvoice(noInvoice, promoCode = null) {
    if (typeof this.#detailModel.findByInvoice === 'function') {
      const details = await this.#detailModel.findByInvoice(noInvoice);
      if (Array.isArray(details)) {
        for (const detail of details) {
          const qty = Math.max(0, Number(detail.kuantitas) || 0);
          if (qty <= 0) continue;

          if (
            detail.id_tiket !== null &&
            detail.id_tiket !== undefined &&
            typeof this.#ticketModel.incrementQuota === 'function'
          ) {
            await this.#ticketModel.incrementQuota(detail.id_tiket, qty);
          } else if (
            detail.id_addon !== null &&
            detail.id_addon !== undefined &&
            typeof this.#addonModel.incrementStok === 'function'
          ) {
            await this.#addonModel.incrementStok(detail.id_addon, qty);
          }
        }
      }
    }

    if (promoCode && typeof this.#promoModel.incrementKuota === 'function') {
      await this.#promoModel.incrementKuota(promoCode);
    }
  }

  /**
   * Mengambil status pembayaran transaksi beserta daftar e-tiket yang telah diterbitkan
   * @param {string} noInvoice
   * @returns {Promise<object|null>}
   */
  async getPaymentStatus(noInvoice) {
    if (!noInvoice || typeof this.#transactionModel.findByInvoice !== 'function') {
      return null;
    }
    const trx = await this.#transactionModel.findByInvoice(String(noInvoice).trim());
    if (!trx) {
      return null;
    }
    const trxJson = typeof trx.toJSON === 'function' ? trx.toJSON() : trx;
    const tickets =
      typeof this.#tiketItemModel.findByInvoice === 'function'
        ? await this.#tiketItemModel.findByInvoice(trxJson.no_invoice)
        : [];

    return {
      ...trxJson,
      tickets: Array.isArray(tickets)
        ? tickets.map((t) => (typeof t.toJSON === 'function' ? t.toJSON() : t))
        : [],
    };
  }

  /**
   * Menangani notifikasi webhook callback status transaksi dari gateway
   * @param {string} arg1 - noInvoice atau status (pada pemanggilan single parameter)
   * @param {string} [arg2] - status ('PAID' | 'EXPIRED' | 'FAILED' | 'PENDING') jika 2 parameter disertakan
   * @returns {Promise<boolean|object>}
   */
  async webhookNotification(arg1, arg2) {
    if (arg2 === undefined) {
      // Menangani kompatibilitas pemanggilan signature awal webhookNotification(status)
      const legacyStatus = String(arg1 || 'PAID').toUpperCase();
      await this.#transactionModel.updateStatus('TRX-TEMP', legacyStatus);
      return true;
    }

    const noInvoice = String(arg1 || '').trim();
    const normalizedStatus = this.normalizeStatus(arg2);

    if (!noInvoice) {
      return {
        success: false,
        invalidStatus: true,
        message: 'Nomor invoice wajib disertakan pada webhook pembayaran.',
      };
    }

    if (!normalizedStatus) {
      return {
        success: false,
        invalidStatus: true,
        noInvoice,
        message: `Status pembayaran "${arg2}" tidak valid. Gunakan PAID, EXPIRED, FAILED, atau PENDING.`,
      };
    }

    const hasLookup = typeof this.#transactionModel.findByInvoice === 'function';
    const existingTrx = hasLookup
      ? await this.#transactionModel.findByInvoice(noInvoice)
      : null;

    if (hasLookup && !existingTrx) {
      return {
        success: false,
        notFound: true,
        noInvoice,
        message: `Transaksi dengan nomor invoice "${noInvoice}" tidak ditemukan.`,
      };
    }

    const prevStatus = existingTrx
      ? String(existingTrx.status_transaksi || '').toUpperCase()
      : null;

    if (normalizedStatus === 'PAID') {
      if (prevStatus === 'EXPIRED') {
        return {
          success: false,
          conflict: true,
          status: 'EXPIRED',
          noInvoice,
          message: `Transaksi ${noInvoice} sudah berstatus EXPIRED dan tidak dapat ditandai PAID.`,
        };
      }

      if (prevStatus !== 'PAID') {
        await this.#transactionModel.updateStatus(noInvoice, 'PAID');
      }

      const { tickets, newlyIssued } = await this.issueTicketsForInvoice(noInvoice);
      const alreadyProcessed = prevStatus === 'PAID' && !newlyIssued;

      let emailResult = null;
      if (
        !alreadyProcessed &&
        isSmtpConfigured() &&
        existingTrx &&
        isDeliverableCustomerEmail(existingTrx.email_pemesan)
      ) {
        let eventInfo = null;
        let enrichedTickets = tickets;
        try {
          const [evRows] = await pool.execute(
            `SELECT e.id, e.nama_acara, e.tanggal_acara, e.jam_mulai, e.lokasi
             FROM TRANSAKSI_DETAIL td
             LEFT JOIN TIKET tk ON td.id_tiket = tk.id
             LEFT JOIN ADDON ad ON td.id_addon = ad.id
             JOIN EVENT_CONFIG e ON e.id = COALESCE(tk.event_id, ad.event_id)
             WHERE td.no_invoice = ?
             LIMIT 1`,
            [noInvoice]
          );
          if (evRows && evRows.length > 0) {
            eventInfo = {
              id: Number(evRows[0].id),
              namaAcara: evRows[0].nama_acara,
              tanggalAcara: evRows[0].tanggal_acara,
              jamMulai: evRows[0].jam_mulai,
              lokasi: evRows[0].lokasi,
            };
          }
          if (tickets.length > 0) {
            const [tierRows] = await pool.execute(
              `SELECT ti.kode_tiket, tk.tier AS tier_name
               FROM TIKET_ITEM ti
               JOIN TRANSAKSI_DETAIL td ON ti.id_detail = td.id_detail
               LEFT JOIN TIKET tk ON td.id_tiket = tk.id
               WHERE td.no_invoice = ?`,
              [noInvoice]
            );
            const tierMap = new Map(
              (tierRows || []).map((r) => [r.kode_tiket, r.tier_name])
            );
            enrichedTickets = tickets.map((t) => ({
              ...t,
              tierName: t.tierName || tierMap.get(t.kode_tiket) || 'Tiket Acara',
            }));
          }
        } catch {
          // Tetap kirim email meski metadata acara/tier tidak tersedia
        }

        emailResult = await sendOrderETicketEmail({
          noInvoice,
          toEmail: existingTrx.email_pemesan,
          customerName: existingTrx.nama_pemesan || 'Penonton Stand-Up',
          eventInfo,
          totalBayar: existingTrx.total_bayar || 0,
          paymentMethod: existingTrx.metode_pembayaran || 'QRIS',
          tickets: enrichedTickets,
        });
      }

      return {
        success: true,
        status: 'PAID',
        noInvoice,
        alreadyProcessed,
        tickets,
        ...(emailResult ? { emailSent: Boolean(emailResult.sent) } : {}),
        message: alreadyProcessed
          ? `Transaksi ${noInvoice} sudah berstatus PAID.`
          : `Status transaksi ${noInvoice} berhasil diperbarui menjadi PAID.`,
      };
    }

    if (normalizedStatus === 'EXPIRED') {
      if (prevStatus === 'PAID') {
        return {
          success: false,
          conflict: true,
          status: 'PAID',
          noInvoice,
          message: `Transaksi ${noInvoice} sudah berstatus PAID dan tidak dapat dibatalkan.`,
        };
      }

      if (prevStatus === 'EXPIRED') {
        return {
          success: true,
          status: 'EXPIRED',
          noInvoice,
          alreadyProcessed: true,
          restored: false,
          tickets: [],
          message: `Transaksi ${noInvoice} sudah berstatus EXPIRED.`,
        };
      }

      await this.#transactionModel.updateStatus(noInvoice, 'EXPIRED');
      await this.restoreInventoryForInvoice(
        noInvoice,
        existingTrx?.kode_promo || null
      );

      return {
        success: true,
        status: 'EXPIRED',
        noInvoice,
        alreadyProcessed: false,
        restored: true,
        tickets: [],
        message: `Status transaksi ${noInvoice} berhasil diperbarui menjadi EXPIRED dan kuota telah dikembalikan.`,
      };
    }

    // Status PENDING
    if (prevStatus === 'PAID' || prevStatus === 'EXPIRED') {
      return {
        success: false,
        conflict: true,
        status: prevStatus,
        noInvoice,
        message: `Transaksi ${noInvoice} sudah berstatus ${prevStatus} dan tidak dapat dikembalikan ke PENDING.`,
      };
    }

    await this.#transactionModel.updateStatus(noInvoice, 'PENDING');
    return {
      success: true,
      status: 'PENDING',
      noInvoice,
      tickets: [],
      message: `Status transaksi ${noInvoice} berhasil diperbarui menjadi PENDING.`,
    };
  }
}

export default PaymentController;
