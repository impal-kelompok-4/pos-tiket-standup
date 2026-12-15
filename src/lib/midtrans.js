/**
 * ============================================================================
 * MODUL          : Midtrans Core API Client (src/lib/midtrans.js)
 * DESKRIPSI      : Client ringan berbasis native fetch untuk Midtrans Core API
 *                  (Sandbox & Production): charge QRIS dinamis, cek status
 *                  transaksi, pembatalan tagihan, serta verifikasi signature
 *                  webhook SHA-512.
 * ============================================================================
 */

import crypto from 'crypto';

const SANDBOX_BASE_URL = 'https://api.sandbox.midtrans.com';
const PRODUCTION_BASE_URL = 'https://api.midtrans.com';
export const MIDTRANS_QRIS_SIMULATOR_URL =
  'https://simulator.sandbox.midtrans.com/qris/index';
export const SUPPORTED_VA_BANKS = ['bca', 'bni', 'bri'];

export function normalizeVaBank(bank) {
  const clean = String(bank || 'bca').trim().toLowerCase();
  return SUPPORTED_VA_BANKS.includes(clean) ? clean : 'bca';
}

export function getMidtransVaSimulatorUrl(bank = 'bca') {
  const b = normalizeVaBank(bank);
  return `https://simulator.sandbox.midtrans.com/${b}/va/index`;
}

export function getMidtransServerKey() {
  return String(process.env.MIDTRANS_SERVER_KEY || '').trim();
}

export function isMidtransConfigured() {
  return getMidtransServerKey().length > 0;
}

export function isMidtransProduction() {
  return String(process.env.MIDTRANS_IS_PRODUCTION || '').trim().toLowerCase() === 'true';
}

export function getMidtransMode() {
  if (!isMidtransConfigured()) return 'simulation';
  return isMidtransProduction() ? 'production' : 'sandbox';
}

export function getMidtransBaseUrl() {
  return isMidtransProduction() ? PRODUCTION_BASE_URL : SANDBOX_BASE_URL;
}

export function getQrisAcquirer() {
  return String(process.env.MIDTRANS_QRIS_ACQUIRER || 'gopay').trim() || 'gopay';
}

function buildAuthHeader() {
  const serverKey = getMidtransServerKey();
  const encoded = Buffer.from(`${serverKey}:`, 'utf8').toString('base64');
  return `Basic ${encoded}`;
}

/**
 * Mengonversi format expiry_time Midtrans ("YYYY-MM-DD HH:mm:ss" WIB / UTC+7)
 * ke format ISO-8601 dengan offset +07:00 agar countdown di browser akurat.
 * @param {string|Date|null} expiryTime
 * @returns {string|null}
 */
export function parseMidtransExpiryToIso(expiryTime) {
  if (!expiryTime) return null;
  if (expiryTime instanceof Date) {
    if (Number.isNaN(expiryTime.getTime())) return null;
    // Kolom MySQL DATETIME menyimpan waktu lokal WIB dari Midtrans tanpa offset;
    // mysql2 membentuk Date memakai komponen wall-clock di TZ server (UTC di Vercel).
    // Format ulang komponen wall-clock dengan offset eksplisit +07:00 agar tidak +7 jam.
    const pad = (n) => String(n).padStart(2, '0');
    const y = expiryTime.getFullYear();
    const m = pad(expiryTime.getMonth() + 1);
    const d = pad(expiryTime.getDate());
    const hh = pad(expiryTime.getHours());
    const mm = pad(expiryTime.getMinutes());
    const ss = pad(expiryTime.getSeconds());
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
  }
  const raw = String(expiryTime).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)) {
    return `${raw.replace(' ', 'T')}+07:00`;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Menormalkan expiry_time ke format MySQL DATETIME ("YYYY-MM-DD HH:mm:ss").
 * @param {string|Date|null} expiryTime
 * @returns {string|null}
 */
export function formatMidtransExpiryForMysql(expiryTime) {
  if (!expiryTime) return null;
  if (typeof expiryTime === 'string') {
    const raw = expiryTime.trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)) {
      return raw;
    }
  }
  const date = expiryTime instanceof Date ? expiryTime : new Date(expiryTime);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Memetakan status Midtrans (transaction_status & fraud_status) ke status DB internal.
 * @param {string} transactionStatus
 * @param {string|null} [fraudStatus=null]
 * @returns {'PAID'|'EXPIRED'|'PENDING'|null}
 */
export function mapMidtransStatus(transactionStatus, fraudStatus = null) {
  const status = String(transactionStatus || '').trim().toLowerCase();
  const fraud = String(fraudStatus || '').trim().toLowerCase();

  if (!status) return null;

  if (status === 'settlement' || status === 'paid' || status === 'success') {
    return 'PAID';
  }

  if (status === 'capture') {
    if (fraud === 'deny') return 'EXPIRED';
    if (fraud === 'challenge') return 'PENDING';
    return 'PAID';
  }

  if (
    status === 'expire' ||
    status === 'expired' ||
    status === 'cancel' ||
    status === 'cancelled' ||
    status === 'deny' ||
    status === 'failure' ||
    status === 'failed'
  ) {
    return 'EXPIRED';
  }

  if (status === 'pending') {
    return 'PENDING';
  }

  return null;
}

/**
 * Verifikasi signature_key webhook resmi Midtrans menggunakan SHA-512 constant-time.
 * Formula: SHA512(order_id + status_code + gross_amount + ServerKey)
 * @param {object} params
 * @returns {boolean}
 */
export function getMidtransSignatureKey() {
  return String(
    process.env.MIDTRANS_SIGNATURE_KEY || process.env.MIDTRANS_SERVER_KEY || ''
  ).trim();
}

export function verifySignatureKey({ orderId, statusCode, grossAmount, signatureKey }) {
  const candidateKeys = [
    String(process.env.MIDTRANS_SIGNATURE_KEY || '').trim(),
    getMidtransServerKey(),
  ].filter(Boolean);

  if (
    candidateKeys.length === 0 ||
    !orderId ||
    !statusCode ||
    grossAmount === undefined ||
    !signatureKey
  ) {
    return false;
  }

  const providedHex = String(signatureKey).trim().toLowerCase();
  const payloadPrefix = `${String(orderId)}${String(statusCode)}${String(grossAmount)}`;

  for (const key of candidateKeys) {
    const expectedHex = crypto
      .createHash('sha512')
      .update(`${payloadPrefix}${key}`)
      .digest('hex')
      .toLowerCase();

    if (expectedHex.length !== providedHex.length) {
      continue;
    }

    try {
      if (
        crypto.timingSafeEqual(
          Buffer.from(expectedHex, 'utf8'),
          Buffer.from(providedHex, 'utf8')
        )
      ) {
        return true;
      }
    } catch {
      // Lanjut cek kandidat key berikutnya
    }
  }

  return false;
}

/**
 * Membuat tagihan QRIS dinamis melalui Midtrans Core API POST /v2/charge.
 * @param {object} params
 * @param {string} params.orderId
 * @param {number} params.grossAmount
 * @param {object} [params.customer]
 * @param {number} [params.expiryDurationMinutes=15]
 * @returns {Promise<object>}
 */
export async function chargeQris({
  orderId,
  grossAmount,
  customer = {},
  expiryDurationMinutes = 15,
}) {
  if (!isMidtransConfigured()) {
    throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi pada server.');
  }

  const amount = Math.round(Number(grossAmount) || 0);
  if (amount < 1) {
    throw new Error('Nominal tagihan QRIS Midtrans harus minimal Rp 1.');
  }

  const payload = {
    payment_type: 'qris',
    transaction_details: {
      order_id: String(orderId).trim(),
      gross_amount: amount,
    },
    qris: {
      acquirer: getQrisAcquirer(),
    },
    custom_expiry: {
      expiry_duration: Math.max(1, Math.round(Number(expiryDurationMinutes) || 15)),
      unit: 'minute',
    },
  };

  if (customer && (customer.nama_pemesan || customer.email_pemesan || customer.no_telp_pemesan)) {
    payload.customer_details = {
      first_name: String(customer.nama_pemesan || 'Pelanggan').trim().slice(0, 50),
      email: String(customer.email_pemesan || 'customer@standupcomedy.id').trim().slice(0, 100),
      phone: String(customer.no_telp_pemesan || '08123456789').trim().slice(0, 20),
    };
  }

  const response = await fetch(`${getMidtransBaseUrl()}/v2/charge`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: buildAuthHeader(),
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  const data = await response.json().catch(() => ({}));
  const statusCode = String(data.status_code || response.status || '');

  if (!response.ok || (statusCode !== '201' && statusCode !== '200')) {
    const detailMsg =
      data.status_message ||
      (Array.isArray(data.validation_messages) ? data.validation_messages.join('; ') : '') ||
      `HTTP ${response.status}`;
    const err = new Error(`Midtrans charge QRIS gagal (${statusCode || 'ERR'}): ${detailMsg}`);
    err.statusCode = statusCode;
    err.midtransResponse = data;
    throw err;
  }

  const actions = Array.isArray(data.actions) ? data.actions : [];
  const qrAction =
    actions.find((a) => a.name === 'generate-qr-code') ||
    actions.find((a) => a.name === 'generate-qr-code-v2') ||
    null;

  const qrString = data.qr_string || '';
  const qrImageUrl = qrAction?.url || null;
  const expiryTime = data.expiry_time || null;

  return {
    transactionId: data.transaction_id || null,
    orderId: data.order_id || String(orderId).trim(),
    grossAmount: Number(data.gross_amount) || amount,
    statusCode,
    transactionStatus: data.transaction_status || 'pending',
    qrString,
    qrImageUrl,
    expiryTime,
    expiryTimeIso: parseMidtransExpiryToIso(expiryTime),
    gatewayMode: getMidtransMode(),
    raw: data,
  };
}

/**
 * Membuat tagihan Virtual Account (bank_transfer: BCA / BNI / BRI) melalui
 * Midtrans Core API POST /v2/charge.
 * @param {object} params
 * @param {string} params.orderId
 * @param {number} params.grossAmount
 * @param {string} [params.bank='bca']
 * @param {object} [params.customer]
 * @param {number} [params.expiryDurationMinutes=15]
 * @returns {Promise<object>}
 */
export async function chargeVirtualAccount({
  orderId,
  grossAmount,
  bank = 'bca',
  customer = {},
  expiryDurationMinutes = 15,
}) {
  if (!isMidtransConfigured()) {
    throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi pada server.');
  }

  const amount = Math.round(Number(grossAmount) || 0);
  if (amount < 1) {
    throw new Error('Nominal tagihan Virtual Account Midtrans harus minimal Rp 1.');
  }

  const targetBank = normalizeVaBank(bank);
  const payload = {
    payment_type: 'bank_transfer',
    transaction_details: {
      order_id: String(orderId).trim(),
      gross_amount: amount,
    },
    bank_transfer: {
      bank: targetBank,
    },
    custom_expiry: {
      expiry_duration: Math.max(1, Math.round(Number(expiryDurationMinutes) || 15)),
      unit: 'minute',
    },
  };

  if (customer && (customer.nama_pemesan || customer.email_pemesan || customer.no_telp_pemesan)) {
    payload.customer_details = {
      first_name: String(customer.nama_pemesan || 'Pelanggan').trim().slice(0, 50),
      email: String(customer.email_pemesan || 'customer@standupcomedy.id').trim().slice(0, 100),
      phone: String(customer.no_telp_pemesan || '08123456789').trim().slice(0, 20),
    };
  }

  const response = await fetch(`${getMidtransBaseUrl()}/v2/charge`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: buildAuthHeader(),
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  const data = await response.json().catch(() => ({}));
  const statusCode = String(data.status_code || response.status || '');

  if (!response.ok || (statusCode !== '201' && statusCode !== '200')) {
    const detailMsg =
      data.status_message ||
      (Array.isArray(data.validation_messages) ? data.validation_messages.join('; ') : '') ||
      `HTTP ${response.status}`;
    const err = new Error(
      `Midtrans charge Virtual Account gagal (${statusCode || 'ERR'}): ${detailMsg}`
    );
    err.statusCode = statusCode;
    err.midtransResponse = data;
    throw err;
  }

  const vaList = Array.isArray(data.va_numbers) ? data.va_numbers : [];
  const firstVa = vaList[0] || null;
  const vaNumber = firstVa?.va_number || data.permata_va_number || '';
  const vaBank = normalizeVaBank(firstVa?.bank || targetBank);
  const expiryTime = data.expiry_time || null;

  return {
    transactionId: data.transaction_id || null,
    orderId: data.order_id || String(orderId).trim(),
    grossAmount: Number(data.gross_amount) || amount,
    statusCode,
    transactionStatus: data.transaction_status || 'pending',
    vaNumber,
    vaBank,
    expiryTime,
    expiryTimeIso: parseMidtransExpiryToIso(expiryTime),
    gatewayMode: getMidtransMode(),
    raw: data,
  };
}

/**
 * Mengambil status transaksi terbaru dari Midtrans Core API GET /v2/{order_id}/status.
 * @param {string} orderId
 * @returns {Promise<object>}
 */
export async function getTransactionStatus(orderId) {
  if (!isMidtransConfigured()) {
    throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi pada server.');
  }

  const cleanOrderId = String(orderId || '').trim();
  const response = await fetch(
    `${getMidtransBaseUrl()}/v2/${encodeURIComponent(cleanOrderId)}/status`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: buildAuthHeader(),
      },
      cache: 'no-store',
    }
  );

  const data = await response.json().catch(() => ({}));
  const statusCode = String(data.status_code || response.status || '');

  if (statusCode === '404' || response.status === 404) {
    return {
      found: false,
      statusCode: '404',
      orderId: cleanOrderId,
      transactionStatus: null,
      fraudStatus: null,
      raw: data,
    };
  }

  if (!response.ok && statusCode !== '200' && statusCode !== '201') {
    const err = new Error(
      `Gagal mengecek status transaksi Midtrans (${statusCode}): ${data.status_message || response.statusText}`
    );
    err.statusCode = statusCode;
    err.midtransResponse = data;
    throw err;
  }

  return {
    found: true,
    statusCode,
    transactionId: data.transaction_id || null,
    orderId: data.order_id || cleanOrderId,
    grossAmount: data.gross_amount || null,
    transactionStatus: data.transaction_status || null,
    fraudStatus: data.fraud_status || null,
    paymentType: data.payment_type || null,
    expiryTime: data.expiry_time || null,
    expiryTimeIso: parseMidtransExpiryToIso(data.expiry_time),
    raw: data,
  };
}

/**
 * Membatalkan transaksi aktif di Midtrans Core API POST /v2/{order_id}/cancel.
 * @param {string} orderId
 * @returns {Promise<object>}
 */
export async function cancelTransaction(orderId) {
  if (!isMidtransConfigured()) {
    throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi pada server.');
  }

  const cleanOrderId = String(orderId || '').trim();
  const response = await fetch(
    `${getMidtransBaseUrl()}/v2/${encodeURIComponent(cleanOrderId)}/cancel`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: buildAuthHeader(),
      },
      cache: 'no-store',
    }
  );

  const data = await response.json().catch(() => ({}));
  const statusCode = String(data.status_code || response.status || '');

  return {
    ok: response.ok && (statusCode === '200' || statusCode === '201'),
    statusCode,
    orderId: data.order_id || cleanOrderId,
    transactionStatus: data.transaction_status || null,
    statusMessage: data.status_message || '',
    raw: data,
  };
}
