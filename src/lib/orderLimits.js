/**
 * ============================================================================
 * MODUL          : Validasi Batas Pembelian Tiket (src/lib/orderLimits.js)
 * REFERENSI      : SKPL Bab 2.4 & Bab 5.4 (Maksimal 4 tiket per kategori)
 * DESKRIPSI      : Menegakkan aturan bisnis batas maksimal 4 tiket per kategori
 *                  dalam satu transaksi di sisi backend maupun antarmuka.
 * ============================================================================
 */

export const MAX_TICKETS_PER_TIER = 4;

/**
 * Memvalidasi agregasi kuantitas per kategori tiket pada daftar item pesanan.
 * Item add-on tidak dibatasi oleh aturan 4 tiket ini.
 *
 * @param {Array<object>} ticketItems
 * @returns {{ valid: boolean, exceededTierId?: number, totalQty?: number, message?: string }}
 */
export function validateTicketTierLimits(ticketItems = []) {
  const qtyByTier = new Map();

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

    const key = Number.isNaN(tierId) ? String(rawId || 'unknown') : tierId;
    const nextTotal = (qtyByTier.get(key) || 0) + qty;
    if (nextTotal > MAX_TICKETS_PER_TIER) {
      return {
        valid: false,
        exceededTierId: Number.isNaN(tierId) ? undefined : tierId,
        totalQty: nextTotal,
        message: `Maksimal pembelian adalah ${MAX_TICKETS_PER_TIER} tiket per kategori dalam satu transaksi.`,
      };
    }
    qtyByTier.set(key, nextTotal);
  }

  return { valid: true };
}
