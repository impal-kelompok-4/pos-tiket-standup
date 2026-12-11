/**
 * ============================================================================
 * MODUL          : Utilitas Penyimpanan & Pembersihan Banner (bannerStorage.js)
 * DESKRIPSI      : Mengelola penghapusan aman file banner hasil unggahan di
 *                  Vercel Blob maupun direktori lokal public/uploads/banners/,
 *                  sambil melindungi aset statis bawaan repositori (/figma/).
 * ============================================================================
 */

import { unlink } from 'fs/promises';
import path from 'path';
import { del } from '@vercel/blob';
import {
  DEFAULT_CERITANE_BANNER_NAME,
  DEFAULT_CERITANE_BANNER_URL,
} from '@/lib/banner';

/**
 * Memeriksa apakah bannerName adalah file hasil unggahan yang aman untuk dihapus
 * (bukan aset statis bawaan /figma/ atau nama default bawaan).
 * @param {string|null|undefined} bannerName
 * @returns {boolean}
 */
export function isManagedBannerAsset(bannerName) {
  const raw = String(bannerName || '').trim();
  if (!raw) return false;
  if (raw === DEFAULT_CERITANE_BANNER_NAME || raw === DEFAULT_CERITANE_BANNER_URL) {
    return false;
  }
  if (raw.startsWith('/figma/')) return false;
  return (
    raw.startsWith('/uploads/banners/') ||
    /^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\//i.test(raw)
  );
}

/**
 * Menghapus file banner dari Vercel Blob atau filesystem lokal secara aman.
 * Mengembalikan true jika file berhasil dihapus, false jika dilewati/tidak ada.
 * @param {string|null|undefined} bannerName
 * @returns {Promise<boolean>}
 */
export async function deleteStoredBanner(bannerName) {
  const raw = String(bannerName || '').trim();
  if (!isManagedBannerAsset(raw)) return false;

  try {
    if (raw.startsWith('https://')) {
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        await del(raw);
        return true;
      }
      return false;
    }

    if (raw.startsWith('/uploads/banners/')) {
      const fileName = path.basename(raw);
      if (!fileName || fileName === '.' || fileName === '..') return false;
      const bannersDir = path.resolve(process.cwd(), 'public', 'uploads', 'banners');
      const targetPath = path.resolve(bannersDir, fileName);
      if (!targetPath.startsWith(bannersDir)) return false;
      await unlink(targetPath);
      return true;
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      console.warn('Gagal menghapus file banner lama:', err?.message || err);
    }
  }
  return false;
}
