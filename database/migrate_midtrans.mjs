/**
 * Migrasi idempoten: menambahkan kolom metadata pembayaran Midtrans QRIS
 * pada tabel TRANSAKSI agar QRIS dinamis dan batas waktu tetap tersimpan di MySQL.
 * Jalankan: node database/migrate_midtrans.mjs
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

const columnsToAdd = [
  {
    name: 'midtrans_transaction_id',
    ddl: "ALTER TABLE TRANSAKSI ADD COLUMN midtrans_transaction_id VARCHAR(100) NULL COMMENT 'ID transaksi dari Midtrans Core API'",
  },
  {
    name: 'midtrans_order_id',
    ddl: "ALTER TABLE TRANSAKSI ADD COLUMN midtrans_order_id VARCHAR(60) NULL COMMENT 'Order ID aktif di Midtrans (berubah saat ganti metode)'",
  },
  {
    name: 'payment_qr_string',
    ddl: "ALTER TABLE TRANSAKSI ADD COLUMN payment_qr_string TEXT NULL COMMENT 'Payload EMVCo QRIS dinamis dari Midtrans'",
  },
  {
    name: 'payment_qr_url',
    ddl: "ALTER TABLE TRANSAKSI ADD COLUMN payment_qr_url VARCHAR(500) NULL COMMENT 'URL gambar QRIS Midtrans (generate-qr-code)'",
  },
  {
    name: 'payment_va_number',
    ddl: "ALTER TABLE TRANSAKSI ADD COLUMN payment_va_number VARCHAR(64) NULL COMMENT 'Nomor Virtual Account Midtrans'",
  },
  {
    name: 'payment_va_bank',
    ddl: "ALTER TABLE TRANSAKSI ADD COLUMN payment_va_bank VARCHAR(20) NULL COMMENT 'Bank Virtual Account (bca, bni, bri)'",
  },
  {
    name: 'payment_expires_at',
    ddl: "ALTER TABLE TRANSAKSI ADD COLUMN payment_expires_at DATETIME NULL COMMENT 'Waktu kedaluwarsa tagihan Midtrans'",
  },
];

for (const col of columnsToAdd) {
  const [existing] = await conn.query('SHOW COLUMNS FROM TRANSAKSI LIKE ?', [col.name]);
  if (existing.length === 0) {
    await conn.query(col.ddl);
    console.log(`[MIGRATE] Menambahkan kolom TRANSAKSI.${col.name}`);
  } else {
    console.log(`[SKIP] Kolom TRANSAKSI.${col.name} sudah ada`);
  }
}

const [cols] = await conn.query('SHOW COLUMNS FROM TRANSAKSI');
console.log(
  'Kolom TRANSAKSI:',
  cols.map((c) => c.Field).join(', ')
);
await conn.end();
