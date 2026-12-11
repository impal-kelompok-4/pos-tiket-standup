/**
 * ============================================================================
 * MODUL          : Halaman Antarmuka Auth Login & Sign Up (src/app/login/page.js)
 * REFERENSI      : Figma Web - Wireframe - Auth/Login (237:1575) & Sign up (237:1686)
 * DESKRIPSI      : Halaman autentikasi terpadu dengan tab Login & Sign up,
 *                  underline input fields, toggle visibilitas password, serta
 *                  integrasi POST /api/auth/login dengan sesi cookie HttpOnly.
 * ============================================================================
 */

'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

const SHOW_DEV_SHORTCUTS =
  process.env.NODE_ENV !== 'production' ||
  process.env.NEXT_PUBLIC_SHOW_DEV_SHORTCUTS === 'true';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState('login'); // 'login' | 'signup'

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Sign up state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreeTos, setAgreeTos] = useState(false);

  // Feedback & modal state
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [successUser, setSuccessUser] = useState(null);
  const [successOrigin, setSuccessOrigin] = useState('login');
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [nextPath, setNextPath] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const reason = params.get('reason');
    const next = params.get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) {
      setNextPath(next);
    }
    if (reason === 'auth_required') {
      setErrorMessage('Silakan login terlebih dahulu untuk mengakses halaman tersebut.');
    } else if (reason === 'forbidden') {
      setErrorMessage('Akses ditolak. Akun Anda tidak memiliki izin untuk membuka halaman tersebut.');
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && showTermsModal) {
        setShowTermsModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showTermsModal]);

  const saveSessionAndNotify = (userObj, origin = 'login') => {
    try {
      localStorage.setItem('tiket_user_session', JSON.stringify(userObj));
    } catch {
      // Ignore storage errors
    }
    setSuccessOrigin(origin);
    setSuccessUser(userObj);
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setInfoMessage('');
    setSuccessUser(null);

    if (!identifier.trim() || !password) {
      setErrorMessage('Email dan password tidak boleh kosong.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: identifier.trim(),
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        setErrorMessage(result.message || 'Gagal masuk. Periksa kembali akun Anda.');
      } else {
        const loggedUser = {
          id: result.data?.id ?? null,
          name: result.data?.nama || result.data?.username || identifier.trim(),
          nama: result.data?.nama || null,
          username: result.data?.username || identifier.trim(),
          role: result.data?.role || 'USER',
        };
        saveSessionAndNotify(loggedUser);
        const target = resolvePostLoginPath(loggedUser.role, nextPath);
        router.push(target);
      }
    } catch {
      setErrorMessage('Koneksi server terganggu. Pastikan basis data MySQL aktif.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setInfoMessage('');
    setSuccessUser(null);

    if (!firstName.trim() || !lastName.trim() || !identifier.trim() || !password) {
      setErrorMessage('Mohon lengkapi nama, email, dan password.');
      return;
    }
    if (!identifier.includes('@')) {
      setErrorMessage('Format email tidak valid.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password minimal 6 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi password tidak cocok.');
      return;
    }
    if (!agreeTos) {
      setErrorMessage('Anda harus menyetujui syarat dan ketentuan terlebih dahulu.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: `${firstName.trim()} ${lastName.trim()}`,
          email: identifier.trim(),
          password,
        }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        setErrorMessage(result.message || 'Gagal membuat akun. Coba lagi.');
        return;
      }

      const newUser = {
        id: result.data?.id ?? null,
        name: result.data?.nama || `${firstName.trim()} ${lastName.trim()}`,
        nama: result.data?.nama || `${firstName.trim()} ${lastName.trim()}`,
        username: result.data?.username || identifier.trim().toLowerCase(),
        role: result.data?.role || 'customer',
      };
      saveSessionAndNotify(newUser, 'signup');
    } catch {
      setErrorMessage('Koneksi server terganggu. Pastikan basis data MySQL aktif.');
    } finally {
      setLoading(false);
    }
  };

  // Shortcut pengisian akun sesuai role khusus tahap development (Figma 256:3647)
  const handleDevShortcut = (roleKey) => {
    if (!SHOW_DEV_SHORTCUTS) return;
    setMode('login');
    setErrorMessage('');
    setInfoMessage('');
    setSuccessUser(null);

    if (roleKey === 'user') {
      setIdentifier('user_demo@tiket.local');
      setPassword('user123');
      setInfoMessage('Akun User terisi. Klik Login untuk masuk.');
      return;
    }

    if (roleKey === 'gate') {
      setIdentifier('petugas_gate1');
      setPassword('gate123');
      setInfoMessage('Akun Petugas Gate terisi. Klik Login untuk masuk.');
      return;
    }

    if (roleKey === 'kasir') {
      setIdentifier('kasir_pos01');
      setPassword('kasir123');
      setInfoMessage('Akun Kasir PoS terisi. Klik Login untuk masuk.');
      return;
    }

    if (roleKey === 'admin') {
      setIdentifier('admin_utama');
      setPassword('admin123');
      setInfoMessage('Akun Admin terisi. Klik Login untuk masuk.');
    }
  };

  const getRoleDestination = (role) => {
    const r = String(role || '').toUpperCase();
    if (r.includes('ADMIN')) return { href: '/admin', label: 'Buka Dashboard Admin' };
    if (r.includes('KASIR')) return { href: '/pos', label: 'Buka Kasir PoS' };
    if (r.includes('GATE')) return { href: '/gate', label: 'Buka Gate Scanner' };
    return { href: '/order', label: 'Mulai Pesan Tiket' };
  };

  const resolvePostLoginPath = (role, requestedNext) => {
    const r = String(role || '').trim().toLowerCase();
    if (requestedNext && requestedNext.startsWith('/') && !requestedNext.startsWith('//')) {
      const canAccessRequested =
        (requestedNext.startsWith('/admin') && r === 'admin') ||
        (requestedNext.startsWith('/pos') && (r === 'admin' || r === 'kasir')) ||
        (requestedNext.startsWith('/gate') && (r === 'admin' || r === 'gate')) ||
        (!requestedNext.startsWith('/admin') &&
          !requestedNext.startsWith('/pos') &&
          !requestedNext.startsWith('/gate'));
      if (canAccessRequested) {
        return requestedNext;
      }
    }
    return getRoleDestination(role).href;
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[1440px] min-h-[calc(100vh-2rem)] sm:min-h-[820px] bg-white rounded-[8px] flex flex-col items-center justify-center px-5 py-10 sm:px-8">
        {/* Heading (Figma 237:1578) */}
        <h1 className="flex flex-wrap items-center justify-center gap-2 text-xl sm:text-[24px] leading-normal text-center mb-12 sm:mb-16">
          <span className="font-medium text-[#09090b]">Login/Sign up</span>
          <span className="font-normal text-[#52525c]">untuk Menggunakan</span>
          <Link href="/" className="font-medium text-[#09090b] hover:underline">
            Tiket.
          </Link>
        </h1>

        {/* Auth Form Container (400px wide on desktop per Figma 237:1582) */}
        <div className="w-full max-w-[400px] flex flex-col gap-8">
          {/* Tabs: Login | Sign up */}
          <div
            role="tablist"
            aria-label="Mode autentikasi"
            className="flex items-center justify-center gap-8 text-base"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setErrorMessage('');
                setInfoMessage('');
              }}
              className={`min-h-[44px] px-2 cursor-pointer transition-colors ${
                mode === 'login'
                  ? 'font-medium text-[#27272a] underline underline-offset-4'
                  : 'font-normal text-[#71717a] hover:text-[#27272a]'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setErrorMessage('');
                setInfoMessage('');
              }}
              className={`min-h-[44px] px-2 cursor-pointer transition-colors ${
                mode === 'signup'
                  ? 'font-medium text-[#27272a] underline underline-offset-4'
                  : 'font-normal text-[#71717a] hover:text-[#27272a]'
              }`}
            >
              Sign up
            </button>
          </div>

          {/* Alerts */}
          {successUser && (
            <div
              role="status"
              className="p-4 rounded-xl bg-[#dcfce7] border border-emerald-200 text-emerald-900 text-sm space-y-2"
            >
              <p className="font-semibold">
                {successOrigin === 'signup' ? 'Akun berhasil dibuat' : 'Login berhasil'} sebagai {successUser.username} ({successUser.role}).
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={getRoleDestination(successUser.role).href}
                  className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#09090b] text-white text-xs font-medium hover:bg-zinc-800"
                >
                  {getRoleDestination(successUser.role).label}
                </Link>
                <Link
                  href="/"
                  className="inline-flex items-center px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 text-xs font-medium hover:bg-emerald-50"
                >
                  Ke Beranda
                </Link>
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm"
            >
              {errorMessage}
            </div>
          )}

          {infoMessage && !errorMessage && !successUser && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-[#faf5ff] border border-purple-200 text-[#52525c] text-xs"
            >
              {infoMessage}
            </div>
          )}

          {/* Form */}
          <form
            onSubmit={mode === 'login' ? handleLoginSubmit : handleSignUpSubmit}
            className="flex flex-col gap-8"
          >
            <div className="flex flex-col gap-4">
              {/* Sign Up First & Last Name */}
              {mode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor="first-name"
                      className="text-xs text-[#71717a] tracking-[-0.02em]"
                    >
                      First Name
                    </label>
                    <input
                      id="first-name"
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Nama depan"
                      className="w-full pb-3 border-b border-black/40 text-base text-[#09090b] placeholder:text-[#a1a1aa] focus:border-[#9810fa] focus:outline-none bg-transparent"
                      disabled={loading}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor="last-name"
                      className="text-xs text-[#71717a] tracking-[-0.02em]"
                    >
                      Last Name
                    </label>
                    <input
                      id="last-name"
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Nama belakang"
                      className="w-full pb-3 border-b border-black/40 text-base text-[#09090b] placeholder:text-[#a1a1aa] focus:border-[#9810fa] focus:outline-none bg-transparent"
                      disabled={loading}
                    />
                  </div>
                </div>
              )}

              {/* Email / Username */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="email"
                  className="text-xs text-[#71717a] tracking-[-0.02em]"
                >
                  Email
                </label>
                <div className="flex items-center gap-6 pb-3 border-b border-black/40 focus-within:border-[#9810fa]">
                  <img
                    src="/figma/3065a.svg"
                    alt=""
                    aria-hidden="true"
                    className="w-5 h-4 shrink-0"
                  />
                  <input
                    id="email"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="email@example.com"
                    className="w-full text-base text-[#09090b] placeholder:text-[#a1a1aa] focus:outline-none bg-transparent"
                    disabled={loading}
                  />
                </div>
              </div>

              {/* Password */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="password"
                  className="text-xs text-[#71717a] tracking-[-0.02em]"
                >
                  Password
                </label>
                <div className="flex items-center gap-6 pb-3 border-b border-black/40 focus-within:border-[#9810fa]">
                  <img
                    src="/figma/7a776.svg"
                    alt=""
                    aria-hidden="true"
                    className="w-4 h-[21px] shrink-0"
                  />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="********"
                    className="w-full text-base text-[#09090b] placeholder:text-[#a1a1aa] focus:outline-none bg-transparent"
                    disabled={loading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="shrink-0 p-1 rounded hover:bg-zinc-100 cursor-pointer"
                  >
                    <img
                      src="/figma/4f898.svg"
                      alt=""
                      aria-hidden="true"
                      className={`size-6 ${showPassword ? 'opacity-100' : 'opacity-70'}`}
                    />
                  </button>
                </div>

                {mode === 'login' && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setInfoMessage(
                          'Hubungi admin panitia untuk reset kata sandi akun staf.'
                        )
                      }
                      className="text-sm sm:text-base text-[#09090b] underline underline-offset-2 hover:text-[#52525c] cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                )}
              </div>

              {/* Confirm Password (Sign Up) */}
              {mode === 'signup' && (
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="confirm-password"
                    className="text-xs text-[#71717a] tracking-[-0.02em]"
                  >
                    Confirm Password
                  </label>
                  <div className="flex items-center gap-6 pb-3 border-b border-black/40 focus-within:border-[#9810fa]">
                    <img
                      src="/figma/7a776.svg"
                      alt=""
                      aria-hidden="true"
                      className="w-4 h-[21px] shrink-0"
                    />
                    <input
                      id="confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="********"
                      className="w-full text-base text-[#09090b] placeholder:text-[#a1a1aa] focus:outline-none bg-transparent"
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={
                        showConfirmPassword
                          ? 'Sembunyikan konfirmasi password'
                          : 'Tampilkan konfirmasi password'
                      }
                      className="shrink-0 p-1 rounded hover:bg-zinc-100 cursor-pointer"
                    >
                      <img
                        src="/figma/4f898.svg"
                        alt=""
                        aria-hidden="true"
                        className={`size-6 ${showConfirmPassword ? 'opacity-100' : 'opacity-70'}`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Section: TOS + Submit + Switch + Demo */}
            <div className="flex flex-col gap-6">
              {mode === 'signup' && (
                <label className="flex items-center gap-2.5 cursor-pointer text-sm text-[#52525c]">
                  <input
                    type="checkbox"
                    checked={agreeTos}
                    onChange={(e) => setAgreeTos(e.target.checked)}
                    className="size-5 rounded border-[#d4d4d8] accent-[#9810fa] cursor-pointer"
                  />
                  <span>By checking this box you agree to the terms and policies</span>
                </label>
              )}

              <p className="text-sm text-[#09090b] leading-5">
                This page is protected by reCAPTCHA. By signing up you agreed to our{' '}
                <button
                  type="button"
                  onClick={() => setShowTermsModal(true)}
                  className="underline underline-offset-2 hover:text-[#52525c] cursor-pointer"
                >
                  Terms and Policies
                </button>
                .
              </p>

              <div className="flex flex-col gap-4 items-center">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[52px] px-4 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading
                    ? 'Memvalidasi...'
                    : mode === 'login'
                    ? 'Login'
                    : 'Sign up'}
                </button>

                <div className="flex items-center gap-1 text-sm sm:text-base">
                  <span className="text-[#71717a]">
                    {mode === 'login'
                      ? "Don't have an account?"
                      : 'Already have an account?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode(mode === 'login' ? 'signup' : 'login');
                      setErrorMessage('');
                      setInfoMessage('');
                    }}
                    className="font-medium text-[#09090b] underline underline-offset-2 cursor-pointer"
                  >
                    {mode === 'login' ? 'Sign up' : 'Login'}
                  </button>
                </div>

                {/* Dev Role Shortcuts (Figma 256:3647 - hanya tampil saat development) */}
                {SHOW_DEV_SHORTCUTS && mode === 'login' && (
                  <div className="w-full pt-2 flex flex-col items-center gap-2.5">
                    <p className="text-base font-medium text-black">Demo</p>
                    <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleDevShortcut('user')}
                        className="min-h-[50px] px-4 py-3 bg-[#e4e4e7] hover:bg-[#d4d4d8] rounded-[10px] text-base font-medium text-[#52525c] transition-colors cursor-pointer"
                      >
                        User
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDevShortcut('gate')}
                        className="min-h-[50px] px-4 py-3 bg-[#e4e4e7] hover:bg-[#d4d4d8] rounded-[10px] text-base font-medium text-[#52525c] transition-colors cursor-pointer"
                      >
                        Gate
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDevShortcut('kasir')}
                        className="min-h-[50px] px-4 py-3 bg-[#e4e4e7] hover:bg-[#d4d4d8] rounded-[10px] text-base font-medium text-[#52525c] transition-colors cursor-pointer"
                      >
                        Kasir
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDevShortcut('admin')}
                        className="min-h-[50px] px-4 py-3 bg-[#e4e4e7] hover:bg-[#d4d4d8] rounded-[10px] text-base font-medium text-[#52525c] transition-colors cursor-pointer"
                      >
                        Admin
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Terms & Policies Modal */}
      {showTermsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowTermsModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-[#e4e4e7] max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="terms-modal-title" className="text-lg font-bold text-[#09090b]">
              Terms and Policies
            </h2>
            <p className="text-sm text-[#52525c] leading-relaxed">
              Tiket yang sudah dibeli berlaku untuk satu kali check-in pada gerbang acara
              Stand-Up Comedy Night. Data pemesan digunakan hanya untuk penerbitan
              e-tiket QR dan verifikasi pintu masuk.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="min-h-[44px] px-5 py-2 bg-[#ffdf20] border border-[#fdc700] rounded-[8px] text-sm font-medium text-[#09090b] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
