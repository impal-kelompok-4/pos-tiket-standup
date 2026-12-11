/**
 * Migrasi idempoten: auth email + Gate Scanner per acara.
 * Jalankan: node database/migrate_auth_gate.mjs
 */
import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'db_tiket_pos',
});

await conn.query('ALTER TABLE PENGGUNA MODIFY username VARCHAR(100) NOT NULL');

const [cols] = await conn.query("SHOW COLUMNS FROM PENGGUNA LIKE 'nama_lengkap'");
if (cols.length === 0) {
  await conn.query('ALTER TABLE PENGGUNA ADD COLUMN nama_lengkap VARCHAR(100) NULL');
}

await conn.query(`
  CREATE TABLE IF NOT EXISTS GATE_SCAN_LOG (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    event_id INT NOT NULL,
    kode_input VARCHAR(255) NOT NULL,
    kode_tiket VARCHAR(40) NULL,
    kategori VARCHAR(50) NULL,
    hasil VARCHAR(20) NOT NULL COMMENT 'VALID, USED, NOT_FOUND, WRONG_EVENT',
    id_petugas INT NULL,
    sumber VARCHAR(10) NULL COMMENT 'manual, kamera1, kamera2',
    waktu_scan DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_gate_event_waktu (event_id, waktu_scan)
  ) ENGINE=InnoDB
`);

await conn.query(
  `INSERT IGNORE INTO PENGGUNA (username, password_hash, role, nama_lengkap)
   VALUES ('user_demo@tiket.local', 'user123', 'customer', 'Akun Demo')`
);

const [u] = await conn.query('SELECT id, username, role FROM PENGGUNA');
console.log(u);
const [ev] = await conn.query('SELECT id, nama_acara, is_event_active FROM EVENT_CONFIG');
console.log(ev);
await conn.end();
