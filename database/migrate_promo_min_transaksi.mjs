/**
 * Migrasi idempoten KF-04: menambahkan kolom min_transaksi pada tabel PROMO
 * untuk mendukung syarat minimum nominal transaksi per kode promo.
 * Jalankan: node database/migrate_promo_min_transaksi.mjs
 */
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const conn = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'db_tiket_pos',
});

const [existing] = await conn.query("SHOW COLUMNS FROM PROMO LIKE 'min_transaksi'");
if (existing.length === 0) {
  await conn.query(
    "ALTER TABLE PROMO ADD COLUMN min_transaksi INT NOT NULL DEFAULT 0 COMMENT 'Minimal nominal transaksi (Rp) agar promo berlaku'"
  );
  console.log('[MIGRATE] Menambahkan kolom PROMO.min_transaksi');
} else {
  console.log('[SKIP] Kolom PROMO.min_transaksi sudah ada');
}

const [cols] = await conn.query('SHOW COLUMNS FROM PROMO');
console.log('Kolom PROMO:', cols.map((c) => c.Field).join(', '));
await conn.end();
