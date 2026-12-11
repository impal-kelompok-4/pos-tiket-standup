/**
 * ============================================================================
 * MODUL          : API Route Unggah Banner Acara (event/banner/route.js)
 * DESKRIPSI      : POST /api/event/banner menerima file gambar (PNG/JPG/WEBP,
 *                  maks. 5 MB) dari Dashboard Admin, menyimpannya ke
 *                  public/uploads/banners/, dan mengembalikan path publiknya.
 *                  Terlindungi RBAC khusus role 'admin' oleh src/proxy.js.
 * ============================================================================
 */

import { NextResponse } from 'next/server';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { put } from '@vercel/blob';

const ALLOWED_MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function sanitizeBaseName(originalName) {
  const withoutExt = String(originalName || 'banner').replace(/\.[^.]+$/, '');
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'banner';
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json(
        { success: false, message: 'File gambar banner wajib dilampirkan.' },
        { status: 400 }
      );
    }

    const mimeType = String(file.type || '').toLowerCase();
    const ext = ALLOWED_MIME_EXT[mimeType];
    if (!ext) {
      return NextResponse.json(
        {
          success: false,
          message: 'Format gambar tidak didukung. Gunakan file PNG, JPG, atau WEBP.',
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length === 0) {
      return NextResponse.json(
        { success: false, message: 'File gambar kosong.' },
        { status: 400 }
      );
    }

    if (buffer.length > MAX_FILE_BYTES) {
      return NextResponse.json(
        { success: false, message: 'Ukuran gambar maksimal 5 MB.' },
        { status: 400 }
      );
    }

    const safeBase = sanitizeBaseName(file.name);
    const uniqueName = `${Date.now()}-${safeBase}.${ext}`;

    let bannerPath;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const blob = await put(`banners/${uniqueName}`, buffer, {
        access: 'public',
        contentType: mimeType,
      });
      bannerPath = blob.url;
    } else {
      const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'banners');
      await mkdir(uploadDir, { recursive: true });
      await writeFile(path.join(uploadDir, uniqueName), buffer);
      bannerPath = `/uploads/banners/${uniqueName}`;
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Banner acara berhasil diunggah.',
        data: {
          bannerName: bannerPath,
          bannerUrl: bannerPath,
          displayName: file.name || uniqueName,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Terjadi galat pada POST /api/event/banner:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengunggah gambar banner acara.',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
