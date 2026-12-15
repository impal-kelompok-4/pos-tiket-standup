/**
 * ============================================================================
 * MODUL          : Validasi Batas Pembelian Tiket (src/lib/orderLimits.js)
 * REFERENSI      : SKPL Bab 2.4 & Bab 5.4 (Maksimal 4 tiket per transaksi)
 * DESKRIPSI      : Menegakkan aturan bisnis batas maksimal 4 tiket TOTAL dalam
 *                  satu transaksi (akumulasi seluruh kategori/tier) di sisi
 *                  backend maupun antarmuka. Item add-on tidak dibatasi.
 * ============================================================================
 */

export const MAX_TICKETS_PER_TRANSACTION = 4;
/** Alias kompatibilitas impor lama. */
export const MAX_TICKETS_PER_TIER = MAX_TICKETS_PER_TRANSACTION;

export const TICKET_LIMIT_MESSAGE = `Maksimal pembelian adalah ${MAX_TICKETS_PER_TRANSACTION} tiket dalam satu transaksi.`;

/**
 * Menghitung total kuantitas tiket (non add-on) pada daftar item.
 * @param {Array<object>} items
 * @returns {number}
 */
export function countTicketQty(items = []) {
  let total = 0;
  for (const item of items || []) {
    if (!item || item.type === 'addon') continue;
    total += Number(item.qty ?? item.quantity ?? item.kuantitas) || 0;
  }
  return total;
}

/**
 * Memvalidasi akumulasi kuantitas tiket lintas kategori pada satu transaksi.
 * Item add-on tidak dibatasi oleh aturan 4 tiket ini.
 *
 * @param {Array<object>} ticketItems
 * @returns {{ valid: boolean, exceededTierId?: number, totalQty?: number, message?: string }}
 */
export function validateTicketLimits(ticketItems = []) {
  let totalQty = 0;

  for (const item of ticketItems || []) {
    if (!item || item.type === 'addon') continue;
    const rawId = item.id ?? item.ticketId ?? item.tierId;
    const tierId = Number(rawId);
    const qty = Number(item.qty ?? item.quantity ?? item.kuantitas) || 0;

    if (!Number.isFinite(qty) || qty <= 0) {
      return {
        valid: false,
        exceededTierId: Number.isNaN(tierId) ? undefined : tierId,
        totalQty: qty,
        message: 'Kuantitas tiket harus berupa bilangan bulat positif.',
      };
    }

    totalQty += qty;
    if (totalQty > MAX_TICKETS_PER_TRANSACTION) {
      return {
        valid: false,
        exceededTierId: Number.isNaN(tierId) ? undefined : tierId,
        totalQty,
        message: TICKET_LIMIT_MESSAGE,
      };
    }
  }

  return { valid: true, totalQty };
}

/** Alias kompatibilitas nama fungsi lama. */
export const validateTicketTierLimits = validateTicketLimits;
