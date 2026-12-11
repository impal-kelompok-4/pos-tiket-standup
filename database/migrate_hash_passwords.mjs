/**
 * Migrasi idempoten KNF-01: mengenkripsi seluruh password teks biasa di tabel
 * PENGGUNA menggunakan bcrypt (salt factor 10) agar tidak ada lagi kata sandi
 * plaintext di basis data.
 * Jalankan: node database/migrate_hash_passwords.mjs
 */
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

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

const BCRYPT_REGEX = /^\$2[aby]\$\d{2}\$/;
const SCRYPT_PREFIX = 'scrypt$';
const SALT_ROUNDS = 10;

const conn = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'db_tiket_pos',
});

const [users] = await conn.query('SELECT id, username, password_hash, role FROM PENGGUNA');

let migratedCount = 0;
let skippedCount = 0;

for (const u of users) {
  const stored = String(u.password_hash || '');
  if (BCRYPT_REGEX.test(stored) || stored.startsWith(SCRYPT_PREFIX)) {
    skippedCount += 1;
    console.log(`[SKIP] ${u.username} (${u.role}) sudah terenkripsi`);
    continue;
  }

  const hashed = bcrypt.hashSync(stored, SALT_ROUNDS);
  await conn.execute('UPDATE PENGGUNA SET password_hash = ? WHERE id = ?', [hashed, u.id]);
  migratedCount += 1;
  console.log(`[HASH] ${u.username} (${u.role}) berhasil dienkripsi dengan bcrypt (cost ${SALT_ROUNDS})`);
}

console.log(`Selesai: ${migratedCount} akun di-hash, ${skippedCount} akun sudah terenkripsi.`);
await conn.end();
