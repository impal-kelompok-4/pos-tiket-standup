/**
 * ============================================================================
 * MODUL          : Pengguna Entity (Pengguna.js)
 * REFERENSI      : DPPL-01 CLS-01 & SKPL KF-01 (Autentikasi Pengguna)
 * PENGEMBANG     : 1. Ariel Ahnaf Kusuma (103112400050) - Logika Autentikasi
 *                  2. Abisar Fathir (103112400068) - Query Entitas PENGGUNA
 * DESKRIPSI      : Skeleton class OOP entitas Pengguna dengan private attributes (#),
 *                  getter/setter, method login() untuk validasi kredensial ke MySQL,
 *                  dan signature method logout().
 * ============================================================================
 */

import pool from '@/config/db';
import { scryptSync, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';

const SCRYPT_PREFIX = 'scrypt$';
const BCRYPT_REGEX = /^\$2[aby]\$\d{2}\$/;
export const BCRYPT_SALT_ROUNDS = 10;

export function isPasswordHashed(stored) {
  const value = String(stored || '');
  return BCRYPT_REGEX.test(value) || value.startsWith(SCRYPT_PREFIX);
}

/**
 * Mengenkripsi kata sandi menggunakan bcrypt (salt factor 10, sesuai SKPL KNF-01).
 * @param {string} password
 * @returns {string}
 */
export function hashPassword(password) {
  return bcrypt.hashSync(String(password), BCRYPT_SALT_ROUNDS);
}

/**
 * Memverifikasi kata sandi terhadap hash bcrypt ($2a$/$2b$/$2y$),
 * hash scrypt lama (scrypt$), atau fallback teks biasa (khusus mock unit test).
 * @param {string} password
 * @param {string} stored
 * @returns {boolean}
 */
export function verifyPassword(password, stored) {
  const value = String(stored || '');
  if (BCRYPT_REGEX.test(value)) {
    return bcrypt.compareSync(String(password), value);
  }
  if (value.startsWith(SCRYPT_PREFIX)) {
    const [, salt, hash] = value.split('$');
    if (!salt || !hash) return false;
    const expected = Buffer.from(hash, 'hex');
    const actual = scryptSync(String(password), salt, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  // Fallback kompatibilitas mock unit test
  return value === String(password);
}

export function normalizeIdentifier(identifier) {
  const trimmed = String(identifier || '').trim();
  return trimmed.includes('@') ? trimmed.toLowerCase() : trimmed;
}

export class Pengguna {
  #id;
  #username;
  #password_hash;
  #role;
  #nama_lengkap;

  /**
   * Konstruktor Entitas Pengguna
   * @param {number|null} id
   * @param {string} username
   * @param {string} password_hash
   * @param {string} role - 'admin' | 'kasir' | 'gate' | 'customer'
   * @param {string|null} [nama_lengkap=null]
   */
  constructor(id = null, username = '', password_hash = '', role = '', nama_lengkap = null) {
    this.#id = id;
    this.#username = username;
    this.#password_hash = password_hash;
    this.#role = role;
    this.#nama_lengkap = nama_lengkap ? String(nama_lengkap).trim() : null;
  }

  // --- GETTER & SETTER ---
  get id() {
    return this.#id;
  }

  set id(value) {
    this.#id = value;
  }

  get username() {
    return this.#username;
  }

  set username(value) {
    this.#username = value;
  }

  get password_hash() {
    return this.#password_hash;
  }

  set password_hash(value) {
    this.#password_hash = value;
  }

  get role() {
    return this.#role;
  }

  set role(value) {
    this.#role = value;
  }

  get nama_lengkap() {
    return this.#nama_lengkap;
  }

  set nama_lengkap(value) {
    this.#nama_lengkap = value ? String(value).trim() : null;
  }

  // --- METHODS ---

  /**
   * Memvalidasi kredensial username & password terhadap tabel PENGGUNA di basis data
   * @param {string} username
   * @param {string} password
   * @returns {Promise<Pengguna|null>} Objek Pengguna jika valid, null jika gagal
   */
  static async login(username, password) {
    const cleanId = normalizeIdentifier(username);
    let rows;
    try {
      const query =
        'SELECT id, username, password_hash, role, nama_lengkap FROM PENGGUNA WHERE username = ? LIMIT 1';
      [rows] = await pool.execute(query, [cleanId]);
    } catch (err) {
      if (err.code === 'ER_BAD_FIELD_ERROR') {
        const fallbackQuery =
          'SELECT id, username, password_hash, role FROM PENGGUNA WHERE username = ? LIMIT 1';
        [rows] = await pool.execute(fallbackQuery, [cleanId]);
      } else {
        throw err;
      }
    }

    if (!rows || rows.length === 0) {
      return null;
    }

    const userData = rows[0];

    // Password hash scrypt (akun baru) atau teks biasa (akun seed lama)
    if (!verifyPassword(password, userData.password_hash)) {
      return null;
    }

    return new Pengguna(
      userData.id,
      userData.username,
      userData.password_hash,
      userData.role,
      userData.nama_lengkap ?? null
    );
  }

  /**
   * Mendaftarkan akun customer baru. Role selalu 'customer'.
   * @param {{ nama: string, email: string, password: string }} data
   * @returns {Promise<Pengguna>}
   * @throws {Error} code 'EMAIL_EXISTS' bila email sudah terdaftar
   */
  static async register({ nama, email, password }) {
    const username = normalizeIdentifier(email);
    const [result] = await pool
      .execute(
        "INSERT INTO PENGGUNA (username, password_hash, role, nama_lengkap) VALUES (?, ?, 'customer', ?)",
        [username, hashPassword(password), String(nama).trim()]
      )
      .catch((err) => {
        if (err.code === 'ER_DUP_ENTRY') {
          const dup = new Error('Email sudah terdaftar.');
          dup.code = 'EMAIL_EXISTS';
          throw dup;
        }
        throw err;
      });
    return new Pengguna(result.insertId, username, '', 'customer', String(nama).trim());
  }

  /**
   * Method signature instance login
   * @param {string} username
   * @param {string} password
   * @returns {Promise<Pengguna|null>}
   */
  async login(username, password) {
    return Pengguna.login(username, password);
  }

  /**
   * Method signature logout
   */
  logout() {
    // Signature kosong untuk implementasi sesi logout
  }

  /**
   * Konversi objek menjadi format JSON aman (tanpa password_hash)
   */
  toJSON() {
    return {
      id: this.#id,
      username: this.#username,
      role: this.#role,
      ...(this.#nama_lengkap ? { nama: this.#nama_lengkap } : {}),
    };
  }
}

export default Pengguna;
