/**
 * ============================================================================
 * MODUL          : Utilitas URL & Nama Tampilan Banner Acara (src/lib/banner.js)
 * DESKRIPSI      : Memetakan nilai banner_name dari EVENT_CONFIG menjadi URL
 *                  gambar yang valid untuk ditampilkan di Landing Page & Admin,
 *                  serta memformat nama file yang ramah dibaca.
 * ============================================================================
 */

export const DEFAULT_CERITANE_BANNER_NAME = 'ceritane_ruwet-banner1376x458.png';
export const DEFAULT_CERITANE_BANNER_URL = '/figma/8bad8.png';

/**
 * Mengubah nilai banner_name (path unggahan atau nama bawaan) menjadi URL gambar.
 * @param {string|null|undefined} bannerName
 * @returns {string}
 */
export function resolveBannerUrl(bannerName) {
  const raw = String(bannerName || '').trim();
  if (!raw) return '';
  if (
    raw.startsWith('/') ||
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('data:image/')
  ) {
    return raw;
  }
  return DEFAULT_CERITANE_BANNER_URL;
}

/**
 * Mengubah path /uploads/banners/1796907500000-poster.png menjadi poster.png.
 * @param {string|null|undefined} bannerName
 * @returns {string}
 */
export function formatBannerDisplayName(bannerName) {
  const raw = String(bannerName || '').trim();
  if (!raw) return 'Belum ada banner diunggah';
  const lastSegment = raw.split('/').pop() || raw;
  return lastSegment.replace(/^\d{10,}-/, '');
}
