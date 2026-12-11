/**
 * Script migrasi & seeding ke Cloud MySQL (TiDB Cloud / Aiven / MySQL SSL).
 *
 * Cara pakai:
 * 1. Buat file `.env.cloud` di root proyek berisi kredensial cloud:
 *    DB_HOST=gateway01.ap-southeast-1.prod.aws.tidbcloud.com
 *    DB_PORT=4000
 *    DB_USER=xxxx.root
 *    DB_PASSWORD=xxxx
 *    DB_NAME=db_tiket_pos
 *    DB_SSL=true
 * 2. Jalankan: node database/seed_cloud.mjs
 */
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

function loadEnvFile(filename) {
  const envPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(envPath)) return false;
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
  return true;
}

const loadedCloud = loadEnvFile('.env.cloud');
if (!loadedCloud) {
  loadEnvFile('.env.local');
}

const host = process.env.DB_HOST;
const port = Number(process.env.DB_PORT) || 4000;
const user = process.env.DB_USER;
const password = process.env.DB_PASSWORD || '';
const dbName = process.env.DB_NAME || 'db_tiket_pos';
const useSsl =
  process.env.DB_SSL === 'true' ||
  process.env.DB_SSL === '1' ||
  (host || '').includes('tidbcloud.com');

if (!host || !user) {
  console.error('Error: DB_HOST dan DB_USER wajib diisi (di .env.cloud atau environment variables).');
  process.exit(1);
}

console.log(`Menghubungkan ke ${host}:${port} (SSL: ${useSsl ? 'ON' : 'OFF'})...`);

const conn = await mysql.createConnection({
  host,
  port,
  user,
  password,
  multipleStatements: true,
  ...(useSsl
    ? {
        ssl: {
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true,
        },
      }
    : {}),
});

try {
  // 1. Import schema & seed utama (otomatis CREATE DATABASE IF NOT EXISTS db_tiket_pos)
  const sqlPath = path.resolve(process.cwd(), 'database/db_ticket_comedy.sql');
  const sqlContent = fs.readFileSync(sqlPath, 'utf8');
  console.log('Menjalankan database/db_ticket_comedy.sql...');
  await conn.query(sqlContent);
  await conn.query(`USE \`${dbName}\``);
  console.log(`Schema & seed berhasil di-import ke database "${dbName}".`);

  // 1b. Pastikan tabel EVENT_CONFIG ada & acara default id=1 (Ceritane Ruwet.) ter-seed
  //     sehingga acara baru yang dibuat Admin selalu mendapat id >= 2 dan tidak mewarisi tiket seed id=1.
  await conn.query(`
    DROP TABLE IF EXISTS EVENT_CONFIG;
    CREATE TABLE EVENT_CONFIG (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nama_acara VARCHAR(150) NOT NULL,
      tanggal_acara VARCHAR(30) NOT NULL,
      jam_mulai VARCHAR(20) NOT NULL,
      lokasi VARCHAR(120) NOT NULL,
      banner_name VARCHAR(255) NOT NULL,
      is_event_active TINYINT(1) NOT NULL DEFAULT 1,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB;
  `);
  await conn.execute(
    `INSERT INTO EVENT_CONFIG (id, nama_acara, tanggal_acara, jam_mulai, lokasi, banner_name, is_event_active)
     VALUES (1, 'Ceritane Ruwet. - Purwokerto Tour', '05/04/2027', '19.00', 'Purwokerto', 'ceritane_ruwet-banner1376x458.png', 1)`
  );

  // Pastikan kolom multi-event (event_id & total_kuota) siap di TIKET, ADDON, PROMO
  const migrations = [
    ['TIKET', 'event_id', 'ALTER TABLE TIKET ADD COLUMN event_id INT NOT NULL DEFAULT 1'],
    ['TIKET', 'total_kuota', 'ALTER TABLE TIKET ADD COLUMN total_kuota INT NOT NULL DEFAULT 0'],
    ['ADDON', 'event_id', 'ALTER TABLE ADDON ADD COLUMN event_id INT NOT NULL DEFAULT 1'],
    ['PROMO', 'event_id', 'ALTER TABLE PROMO ADD COLUMN event_id INT NOT NULL DEFAULT 1'],
  ];
  for (const [table, col, ddl] of migrations) {
    const [existing] = await conn.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [col]);
    if (existing.length === 0) {
      await conn.query(ddl);
    }
  }
  await conn.query('UPDATE TIKET SET total_kuota = sisa_kuota WHERE total_kuota = 0');

  // 1c. Bersihkan transaksi dummy agar Laporan Penjualan & Tiket Terjual mulai dari 0 (konsisten),
  //     dan samakan kategori tiket Ceritane Ruwet. (id=1) dengan 3 tier default: Regular, VIP, VVIP.
  await conn.query(`
    SET FOREIGN_KEY_CHECKS = 0;
    TRUNCATE TABLE GATE_SCAN_LOG;
    TRUNCATE TABLE TIKET_ITEM;
    TRUNCATE TABLE TRANSAKSI_DETAIL;
    TRUNCATE TABLE TRANSAKSI;
    TRUNCATE TABLE TIKET;
    SET FOREIGN_KEY_CHECKS = 1;
  `);
  await conn.query(`
    INSERT INTO TIKET (id, event_id, tier, harga, total_kuota, sisa_kuota) VALUES
      (1, 1, 'Regular', 75000, 120, 120),
      (2, 1, 'VIP', 150000, 25, 25),
      (3, 1, 'VVIP', 250000, 10, 10)
  `);
  console.log('EVENT_CONFIG (id=1: Ceritane Ruwet.), 3 tier default (Regular/VIP/VVIP), & transaksi bersih siap.');

  // 2. Pastikan seluruh password di PENGGUNA terenkripsi bcrypt (cost 10)
  const BCRYPT_REGEX = /^\$2[aby]\$\d{2}\$/;
  const [users] = await conn.query('SELECT id, username, password_hash, role FROM PENGGUNA');
  let hashedCount = 0;
  for (const u of users) {
    const stored = String(u.password_hash || '');
    if (!BCRYPT_REGEX.test(stored)) {
      const hashed = bcrypt.hashSync(stored, 10);
      await conn.execute('UPDATE PENGGUNA SET password_hash = ? WHERE id = ?', [hashed, u.id]);
      hashedCount += 1;
      console.log(`[HASH] ${u.username} (${u.role}) dienkripsi dengan bcrypt`);
    }
  }
  console.log(`Enkripsi password selesai (${hashedCount} akun di-hash).`);

  // 3. Verifikasi tabel & jumlah data
  const [tables] = await conn.query('SHOW TABLES');
  console.log('\nDaftar tabel di', dbName + ':');
  for (const row of tables) {
    const tableName = Object.values(row)[0];
    const [[{ total }]] = await conn.query(`SELECT COUNT(*) AS total FROM \`${tableName}\``);
    console.log(`  - ${tableName}: ${total} baris`);
  }
  console.log('\nMigrasi & seeding Cloud MySQL BERHASIL!');
} finally {
  await conn.end();
}
