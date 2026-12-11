/**
 * ============================================================================
 * MODUL          : Beranda Landing Page (src/app/page.js)
 * REFERENSI      : Figma Web - Landing Page (169:1174) & Logged in (255:3464)
 * DESKRIPSI      : Halaman beranda utama Tiket. dengan floating pill navbar,
 *                  hero carousel acara, dan banner Featured Show "Ceritane Ruwet."
 *                  serta dukungan status login pengguna (Akun Nyong / role).
 * ============================================================================
 */

'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import HeroPullCardStack from '@/components/HeroPullCardStack';
import FeaturedBannerSlider from '@/components/FeaturedBannerSlider';

const DEFAULT_FEATURED_EVENT = {
  id: 1,
  namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
  tanggalAcara: '05/04/2027',
  jamMulai: '19.00',
  lokasi: 'Purwokerto',
  bannerName: 'ceritane_ruwet-banner1376x458.png',
  bannerUrl: '/figma/8bad8.png',
  isEventActive: true,
  minPrice: 75000,
  totalRemainingQuota: 155,
  tierCount: 3,
};

const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

function formatTanggalAcara(str) {
  if (!str) return '-';
  const trimmed = String(str).trim();
  const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const mIdx = Number(dmy[2]) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${day} ${MONTH_NAMES_ID[mIdx]} ${dmy[3]}`;
    }
  }
  const ymd = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    const day = Number(ymd[3]);
    const mIdx = Number(ymd[2]) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${day} ${MONTH_NAMES_ID[mIdx]} ${ymd[1]}`;
    }
  }
  return trimmed;
}

export default function Home() {
  const [activeNav, setActiveNav] = useState('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [activeEvents, setActiveEvents] = useState([DEFAULT_FEATURED_EVENT]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [eventsError, setEventsError] = useState('');
  const [eventSearch, setEventSearch] = useState('');

  useEffect(() => {
    let ignore = false;

    async function syncServerSession() {
      try {
        const saved = localStorage.getItem('tiket_user_session');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (!ignore && parsed && parsed.name) {
            setUser(parsed);
          }
        }
      } catch {
        // Ignore storage errors
      }
      if (typeof fetch !== 'function') return;
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) return;
        const json = await res.json();
        if (ignore) return;
        if (json.authenticated && json.data) {
          const sessionUser = {
            id: json.data.id ?? null,
            name: json.data.nama || json.data.username,
            nama: json.data.nama || null,
            username: json.data.username,
            role: json.data.role,
          };
          setUser(sessionUser);
          try {
            localStorage.setItem('tiket_user_session', JSON.stringify(sessionUser));
          } catch {
            // Ignore storage errors
          }
        } else {
          try {
            const saved = localStorage.getItem('tiket_user_session');
            if (saved) {
              const parsed = JSON.parse(saved);
              const savedRole = String(parsed?.role || '').toLowerCase();
              if (['admin', 'kasir', 'gate'].includes(savedRole)) {
                localStorage.removeItem('tiket_user_session');
                setUser(null);
              }
            }
          } catch {
            // Ignore storage errors
          }
        }
      } catch {
        // Ignore network errors during initial check
      }
    }

    syncServerSession();

    async function loadActiveEvents() {
      if (typeof fetch !== 'function') return;
      setLoadingEvents(true);
      try {
        const res = await fetch('/api/event?activeOnly=true');
        if (!res.ok) {
          throw new Error('Gagal memuat daftar acara aktif.');
        }
        const json = await res.json();
        if (!ignore && json.success && Array.isArray(json.events)) {
          setActiveEvents(json.events);
          setEventsError('');
        }
      } catch {
        if (!ignore) {
          setEventsError('Tidak dapat memuat jadwal terbaru. Menampilkan acara unggulan.');
        }
      } finally {
        if (!ignore) {
          setLoadingEvents(false);
        }
      }
    }

    loadActiveEvents();
    return () => {
      ignore = true;
    };
  }, []);

  const featuredEvent = activeEvents[0] || DEFAULT_FEATURED_EVENT;
  const primaryOrderHref =
    activeEvents.length > 1 ? '#kalender' : `/order?eventId=${featuredEvent.id}`;

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    if (!q) return activeEvents;
    return activeEvents.filter(
      (ev) =>
        String(ev.namaAcara || '').toLowerCase().includes(q) ||
        String(ev.lokasi || '').toLowerCase().includes(q) ||
        String(ev.tanggalAcara || '').toLowerCase().includes(q)
    );
  }, [activeEvents, eventSearch]);

  const handleLogout = async () => {
    try {
      if (typeof fetch === 'function') {
        await fetch('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // Ignore network errors
    }
    try {
      localStorage.removeItem('tiket_user_session');
    } catch {
      // Ignore
    }
    setUser(null);
    setProfileMenuOpen(false);
    setMobileMenuOpen(false);
  };

  const normalizedRole = String(user?.role || '').trim().toLowerCase();
  const canAccessPos = normalizedRole === 'admin' || normalizedRole === 'kasir';
  const canAccessGate = normalizedRole === 'admin' || normalizedRole === 'gate';
  const canAccessAdmin = normalizedRole === 'admin';

  const scrollToSection = (sectionId, navKey) => {
    setActiveNav(navKey);
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#faf5ff] text-[#09090b] flex flex-col">
      {/* Floating Pill Navbar (Figma 207:1341 / 255:3466) */}
      <header className="sticky top-0 z-40 w-full px-4 sm:px-8 lg:px-12 py-3.5">
        <div className="max-w-[1344px] mx-auto bg-white rounded-full p-2 shadow-[0px_1px_2px_-1px_rgba(9,9,11,0.1),0px_1px_3px_0px_rgba(9,9,11,0.1)] flex items-center justify-between gap-4">
          {/* Logo */}
          <Link
            href="/"
            className="px-4 sm:px-6 py-2 text-2xl font-bold text-black tracking-tight shrink-0"
          >
            Tiket.
          </Link>

          {/* Center Nav Links (Desktop) */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-3 px-1.5 py-1 rounded-full"
          >
            <button
              type="button"
              onClick={() => scrollToSection('hero', 'home')}
              className={`px-4 py-2.5 rounded-full text-base transition-colors cursor-pointer ${
                activeNav === 'home'
                  ? 'font-bold text-[#030712]'
                  : 'font-medium text-[#5f5f5f] hover:text-[#030712]'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('featured', 'featured')}
              className={`px-4 py-2.5 rounded-full text-base transition-colors cursor-pointer ${
                activeNav === 'featured'
                  ? 'font-bold text-[#030712]'
                  : 'font-medium text-[#5f5f5f] hover:text-[#030712]'
              }`}
            >
              {user ? 'Acara' : 'Featured'}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('kalender', 'kalender')}
              className={`px-4 py-2.5 rounded-full text-base transition-colors cursor-pointer ${
                activeNav === 'kalender'
                  ? 'font-bold text-[#030712]'
                  : 'font-medium text-[#5f5f5f] hover:text-[#030712]'
              }`}
            >
              Kalender Stand Up
            </button>
          </nav>

          {/* Right CTA / Profile */}
          <div className="hidden md:flex items-center pr-1.5 relative">
            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="flex items-center gap-2.5 px-3 py-1.5 rounded-full hover:bg-zinc-50 transition-colors cursor-pointer"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                >
                  <div className="relative size-10 rounded-full overflow-hidden bg-[#d9d9d9] shrink-0">
                    <img
                      src="/figma/0b694.png"
                      alt={`Foto profil ${user.name}`}
                      className="size-full object-cover"
                    />
                  </div>
                  <span className="font-medium text-base text-black whitespace-nowrap">
                    {user.name}
                  </span>
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-52 bg-white border border-[#e4e4e7] rounded-2xl shadow-lg py-2 z-50"
                  >
                    <div className="px-4 py-2 border-b border-[#e4e4e7]">
                      <p className="text-xs font-semibold text-[#09090b] truncate">
                        {user.name}
                      </p>
                      <p className="text-[11px] text-[#52525c] uppercase">
                        Role: {user.role || 'User'}
                      </p>
                    </div>
                    <Link
                      href="/order"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="block px-4 py-2.5 text-sm text-[#09090b] hover:bg-[#faf5ff]"
                    >
                      Pesan Tiket
                    </Link>
                    {canAccessPos && (
                      <Link
                        href="/pos"
                        role="menuitem"
                        onClick={() => setProfileMenuOpen(false)}
                        className="block px-4 py-2.5 text-sm text-[#09090b] hover:bg-[#faf5ff]"
                      >
                        Kasir PoS
                      </Link>
                    )}
                    {canAccessGate && (
                      <Link
                        href="/gate"
                        role="menuitem"
                        onClick={() => setProfileMenuOpen(false)}
                        className="block px-4 py-2.5 text-sm text-[#09090b] hover:bg-[#faf5ff]"
                      >
                        Gate Scanner
                      </Link>
                    )}
                    {canAccessAdmin && (
                      <Link
                        href="/admin"
                        role="menuitem"
                        onClick={() => setProfileMenuOpen(false)}
                        className="block px-4 py-2.5 text-sm text-[#09090b] hover:bg-[#faf5ff]"
                      >
                        Admin Dashboard
                      </Link>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 border-t border-[#e4e4e7] mt-1 cursor-pointer"
                    >
                      Log out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/login"
                className="px-6 py-3 rounded-full font-bold text-base text-[#020618] hover:bg-zinc-100 transition-colors"
              >
                Login
              </Link>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden px-4 py-2.5 min-h-[44px] rounded-full text-sm font-semibold text-[#030712] border border-[#e4e4e7] hover:bg-zinc-50 cursor-pointer"
            aria-expanded={mobileMenuOpen}
            aria-label="Buka menu navigasi"
          >
            {mobileMenuOpen ? 'Tutup' : 'Menu'}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden mt-2 bg-white rounded-2xl border border-[#e4e4e7] shadow-lg p-4 space-y-2 max-w-[1344px] mx-auto">
            <button
              type="button"
              onClick={() => scrollToSection('hero', 'home')}
              className="w-full text-left px-4 py-3 min-h-[44px] rounded-xl font-bold text-[#030712] hover:bg-[#faf5ff]"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('featured', 'featured')}
              className="w-full text-left px-4 py-3 min-h-[44px] rounded-xl font-medium text-[#52525c] hover:bg-[#faf5ff]"
            >
              {user ? 'Acara' : 'Featured'}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('kalender', 'kalender')}
              className="w-full text-left px-4 py-3 min-h-[44px] rounded-xl font-medium text-[#52525c] hover:bg-[#faf5ff]"
            >
              Kalender Stand Up
            </button>
            <div className="pt-2 border-t border-[#e4e4e7] flex flex-col gap-2">
              {user ? (
                <>
                  <div className="flex items-center gap-3 px-4 py-2">
                    <img
                      src="/figma/0b694.png"
                      alt={`Foto profil ${user.name}`}
                      className="size-9 rounded-full object-cover"
                    />
                    <div>
                      <p className="text-sm font-semibold text-[#09090b]">{user.name}</p>
                      <p className="text-xs text-[#52525c]">{user.role || 'User'}</p>
                    </div>
                  </div>
                  <Link
                    href="/order"
                    className="w-full text-center px-4 py-3 min-h-[44px] rounded-xl bg-[#ffdf20] border border-[#fdc700] font-semibold text-[#09090b]"
                  >
                    Cari Tiket
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full text-center px-4 py-3 min-h-[44px] rounded-xl border border-red-200 text-red-600 font-medium"
                  >
                    Log out
                  </button>
                </>
              ) : (
                <Link
                  href="/login"
                  className="w-full text-center px-4 py-3 min-h-[44px] rounded-xl bg-[#ffdf20] border border-[#fdc700] font-semibold text-[#09090b]"
                >
                  Login
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-8 pb-16 space-y-10 sm:space-y-12">
        {/* Hero Card (Figma 204:1225 / 255:3467) */}
        <section
          id="hero"
          className="bg-white rounded-[24px] px-6 py-10 sm:px-12 lg:px-16 lg:py-20 min-h-[540px] lg:min-h-[724px] flex items-center"
        >
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Hero Left Copy */}
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-4">
                <h1 className="text-3xl sm:text-4xl lg:text-[48px] font-extrabold text-black uppercase leading-[1.15] tracking-tight">
                  Nge-Stand Up YUK
                </h1>
                <p className="text-sm sm:text-base text-[#52525c] leading-relaxed max-w-[488px]">
                  Platform terintegrasi kasir PoS offline, storefront pemesanan mandiri daring,
                  katalog add-on snack &amp; merchandise, serta validasi e-tiket QR code pintu
                  masuk (Gate).
                </p>
              </div>

              <div className="pt-4 space-y-4">
                <p className="text-sm sm:text-base font-medium text-[#52525c]">
                  {user
                    ? 'Cari tiket sekarang!'
                    : 'Lihat Tiket Stand Up atau Log In untuk Pesan'}
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  {user ? (
                    <Link
                      href={primaryOrderHref}
                      onClick={(e) => {
                        if (activeEvents.length > 1) {
                          e.preventDefault();
                          scrollToSection('kalender', 'kalender');
                        }
                      }}
                      className="min-w-[135px] min-h-[48px] px-6 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] inline-flex items-center justify-center transition-colors"
                    >
                      Cari Tiket
                    </Link>
                  ) : (
                    <>
                      <Link
                        href={primaryOrderHref}
                        onClick={(e) => {
                          if (activeEvents.length > 1) {
                            e.preventDefault();
                            scrollToSection('kalender', 'kalender');
                          }
                        }}
                        className="min-h-[48px] px-8 py-3 bg-white hover:bg-zinc-50 border border-[#d4d4d8] rounded-[12px] text-base font-medium text-[#52525c] inline-flex items-center justify-center transition-colors"
                      >
                        Cari Tiket
                      </Link>
                      <Link
                        href="/login"
                        className="min-w-[135px] min-h-[48px] px-6 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] inline-flex items-center justify-center transition-colors"
                      >
                        Login
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Hero Right Stacked Featured Cards (Tarik ke bawah) */}
            <div className="lg:col-span-7 flex items-center justify-center">
              <HeroPullCardStack events={activeEvents} />
            </div>
          </div>
        </section>

        {/* Featured Section (Banner Slider Horizontal Manual & Otomatis ke Kiri) */}
        <section id="featured" className="space-y-8 pt-4">
          <h2 className="text-2xl sm:text-[32px] font-bold text-black text-center">
            Featured
          </h2>

          <FeaturedBannerSlider
            events={activeEvents}
            formatTanggal={formatTanggalAcara}
          />
        </section>

        {/* Kalender Stand Up / Katalog Seluruh Acara Aktif (Opsi A) */}
        <section
          id="kalender"
          aria-labelledby="kalender-heading"
          className="bg-white border border-[#e4e4e7] rounded-[24px] p-6 sm:p-8 lg:p-10 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2
                id="kalender-heading"
                className="text-2xl sm:text-[28px] font-bold text-[#09090b]"
              >
                Kalender Stand Up
              </h2>
              <p className="text-sm text-[#52525c]">
                Pilih jadwal pertunjukan stand-up comedy yang tersedia untuk memesan tiket.
              </p>
            </div>

            {activeEvents.length > 1 && (
              <div className="w-full sm:w-72">
                <label htmlFor="cari-acara-beranda" className="sr-only">
                  Cari nama acara atau lokasi
                </label>
                <input
                  id="cari-acara-beranda"
                  type="text"
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                  placeholder="Cari acara atau lokasi..."
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-[10px] bg-[#f4f4f5] border border-[#d4d4d8] text-sm text-[#09090b] placeholder:text-[#52525c] focus:border-[#9810fa] focus:bg-white focus:outline-none"
                />
              </div>
            )}
          </div>

          {eventsError && (
            <div
              role="status"
              className="px-4 py-3 rounded-[10px] bg-[#faf5ff] border border-[#d8b4fe] text-xs text-[#6b21a8]"
            >
              {eventsError}
            </div>
          )}

          {loadingEvents ? (
            <div className="py-12 text-center text-sm text-[#52525c]">
              <div className="inline-block size-5 border-2 border-[#9810fa] border-t-transparent rounded-full animate-spin mb-2" />
              <p>Memuat jadwal acara stand-up...</p>
            </div>
          ) : activeEvents.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-[16px] bg-[#fafafa] border border-[#e4e4e7] space-y-1">
              <p className="text-base font-semibold text-[#09090b]">
                Belum ada acara aktif saat ini
              </p>
              <p className="text-sm text-[#52525c]">
                Nantikan pengumuman jadwal pertunjukan stand-up berikutnya.
              </p>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-[16px] bg-[#fafafa] border border-[#e4e4e7] space-y-2">
              <p className="text-sm font-medium text-[#18181b]">
                Tidak ada acara yang cocok dengan &ldquo;{eventSearch}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setEventSearch('')}
                className="min-h-[44px] px-4 py-2 rounded-[8px] border border-[#d4d4d8] bg-white text-sm font-medium text-[#09090b] hover:bg-zinc-50 cursor-pointer"
              >
                Tampilkan semua acara
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredEvents.map((ev) => {
                const hasAvailableQuota = Number(ev.totalRemainingQuota) > 0;
                const hasPriceConfigured = ev.minPrice !== null && Number(ev.minPrice) > 0;
                const statusBadge = hasAvailableQuota
                  ? { label: 'Tersedia', cls: 'bg-[#dcfce7] text-[#15803d]' }
                  : !hasPriceConfigured
                  ? { label: 'Segera Hadir', cls: 'bg-[#f3e8ff] text-[#7e22ce]' }
                  : { label: 'Sold Out', cls: 'bg-[#e4e4e7] text-[#3f3f47]' };

                return (
                  <article
                    key={ev.id}
                    className="rounded-[16px] border border-[#e4e4e7] bg-[#fafafa] hover:border-[#c27aff] transition-colors p-5 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-[#7e22ce]">
                          {formatTanggalAcara(ev.tanggalAcara)}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-[6px] text-xs font-medium shrink-0 ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-[#09090b] leading-snug">
                        {ev.namaAcara}
                      </h3>

                      <dl className="space-y-1.5 text-sm text-[#52525c]">
                        <div className="flex items-center gap-2">
                          <img
                            src="/figma/4563a.svg"
                            alt=""
                            aria-hidden="true"
                            className="size-4 shrink-0"
                          />
                          <dd>
                            {ev.jamMulai ? `Pukul ${ev.jamMulai} WIB` : 'Jadwal menyusul'}
                          </dd>
                        </div>
                        <div className="flex items-center gap-2">
                          <svg
                            className="size-4 text-[#52525c] shrink-0"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden="true"
                          >
                            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
                          </svg>
                          <dd>{ev.lokasi}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="pt-4 border-t border-[#e4e4e7] flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#52525c]">
                          {hasPriceConfigured ? 'Mulai dari' : 'Status tiket'}
                        </p>
                        <p className="text-base font-bold text-[#09090b] tabular-nums">
                          {hasPriceConfigured
                            ? `Rp ${formatAngka(ev.minPrice)}`
                            : 'Belum dibuka'}
                        </p>
                      </div>

                      <Link
                        href={`/order?eventId=${ev.id}`}
                        className="min-h-[44px] px-4 py-2.5 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-sm font-semibold text-[#09090b] inline-flex items-center justify-center transition-colors shrink-0"
                      >
                        Pilih Tiket
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
