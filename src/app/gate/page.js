/**
 * ============================================================================
 * MODUL          : Antarmuka Gate Scanner & Riwayat Check-in (src/app/gate/page.js)
 * REFERENSI      : Figma Web - Gate/scan (257:3918) & Gate/riwayat (261:5065)
 * DESKRIPSI      : Antarmuka petugas pintu masuk (Gate). Petugas wajib memilih
 *                  acara sebelum memindai. Verifikasi tiket dibatasi pada acara
 *                  terpilih, riwayat tersimpan permanen per acara, dan kamera
 *                  nyata (Kamera 1 ponsel via kabel, Kamera 2 laptop) membaca QR.
 * ============================================================================
 */

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import GateCameraScanner from '@/components/GateCameraScanner';

const EVENT_STORAGE_KEY = 'impal_gate_event';

const EMPTY_SUMMARY = {
  totalTiket: 0,
  checkedIn: 0,
  totalScan: 0,
  berhasil: 0,
  ditolak: 0,
};

const EMPTY_ROWS = [];

function formatTime(waktu) {
  if (!waktu || waktu.length < 19) return waktu || '-';
  return waktu.slice(11, 19).replace(/:/g, '.');
}

function formatDate(waktu) {
  if (!waktu || waktu.length < 10) return '';
  const [y, m, d] = waktu.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function ResultBadge({ hasil }) {
  const ok = hasil === 'VALID';
  return (
    <span
      className={`inline-flex items-center justify-center px-2 py-0.5 rounded-[4px] text-xs font-medium ${
        ok ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#ffe2e2] text-[#b91c1c]'
      }`}
    >
      {ok ? 'Berhasil' : 'Ditolak'}
    </span>
  );
}

function EventSelect({ id, label, events, value, onChange }) {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <label htmlFor={id} className="text-sm font-medium text-[#27272a]">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-[240px] border border-[#e4e4e7] rounded-[8px] px-3 py-2 text-sm font-medium text-[#09090b] bg-white cursor-pointer"
      >
        <option value="">Pilih acara...</option>
        {events.map((ev) => (
          <option key={ev.id} value={String(ev.id)}>
            {ev.namaAcara}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function GatePage() {
  const [activeView, setActiveView] = useState('scan'); // 'scan' | 'riwayat'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [operatorName, setOperatorName] = useState('Petugas Gate');

  const [qrInput, setQrInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  const [historyRowsState, setHistoryRows] = useState(EMPTY_ROWS);
  const [summaryState, setSummary] = useState(EMPTY_SUMMARY);
  const [loadedKey, setLoadedKey] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [historySearch, setHistorySearch] = useState('');
  // 'time-desc' | 'time-asc' | 'az' | 'za'
  const [sortMode, setSortMode] = useState('time-desc');
  const [resultFilter, setResultFilter] = useState('all'); // 'all' | 'ok' | 'rejected'

  const inputRef = useRef(null);
  const verifyingRef = useRef(false);

  const historyRows = selectedEventId ? historyRowsState : EMPTY_ROWS;
  const summary = selectedEventId ? summaryState : EMPTY_SUMMARY;
  const historyLoading =
    Boolean(selectedEventId) && loadedKey !== `${selectedEventId}:${refreshTick}`;
  const selectedEvent = events.find((e) => String(e.id) === String(selectedEventId)) || null;

  // Muat acara aktif dan nama petugas
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/event?activeOnly=true');
        const json = await res.json();
        if (cancelled) return;
        const list = Array.isArray(json?.events) ? json.events : [];
        setEvents(list);
        try {
          const saved = sessionStorage.getItem(EVENT_STORAGE_KEY);
          if (saved && list.some((e) => String(e.id) === saved)) {
            setSelectedEventId(saved);
          }
        } catch {
          // abaikan
        }
      } catch {
        if (!cancelled) setEvents([]);
      } finally {
        if (!cancelled) setEventsLoading(false);
      }
    })();

    (async () => {
      try {
        const res = await fetch('/api/auth/me');
        const json = await res.json();
        if (!cancelled && json?.data?.username) setOperatorName(json.data.username);
      } catch {
        // pertahankan nama default
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Muat riwayat permanen acara yang sedang dipilih
  useEffect(() => {
    if (!selectedEventId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/gate/history?eventId=${encodeURIComponent(selectedEventId)}`
        );
        const json = await res.json();
        if (cancelled) return;
        if (json?.success) {
          setHistoryRows(Array.isArray(json.data) ? json.data : []);
          setSummary({ ...EMPTY_SUMMARY, ...(json.summary || {}) });
        } else {
          setHistoryRows([]);
          setSummary(EMPTY_SUMMARY);
        }
      } catch {
        if (!cancelled) {
          setHistoryRows([]);
          setSummary(EMPTY_SUMMARY);
        }
      } finally {
        if (!cancelled) setLoadedKey(`${selectedEventId}:${refreshTick}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedEventId, refreshTick]);

  const handleSelectEvent = (value) => {
    setSelectedEventId(value);
    setLastResult(null);
    try {
      if (value) sessionStorage.setItem(EVENT_STORAGE_KEY, value);
      else sessionStorage.removeItem(EVENT_STORAGE_KEY);
    } catch {
      // abaikan
    }
  };

  const handleVerify = useCallback(
    async (payloadToVerify, source = 'manual') => {
      const payload = String(payloadToVerify ?? qrInput).trim();
      if (!payload || !selectedEventId || verifyingRef.current) return;

      verifyingRef.current = true;
      setVerifying(true);
      try {
        const res = await fetch('/api/gate/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            qrPayload: payload,
            eventId: Number(selectedEventId),
            source,
          }),
        });

        const json = await res.json();
        const now = new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const data = json.data || {};
        const base = {
          id: `scan-${Date.now()}`,
          ticketCode: data.ticketCode || payload,
          tierName: data.tierName || '-',
          timestamp: now,
        };

        if (res.status === 200 && json.success) {
          setLastResult({
            ...base,
            type: 'VALID',
            heading: 'Tiket valid',
            subtitle: 'Silakan masuk. Check-in berhasil.',
            message: json.message || 'Check-in berhasil! Selamat menikmati pertunjukan',
          });
        } else if (res.status === 409) {
          setLastResult({
            ...base,
            type: 'USED',
            heading: 'Tiket sudah digunakan',
            subtitle: 'Proteksi Anti-Double Check-in Aktif!',
            message:
              json.message ||
              'Tiket ini sudah pernah digunakan untuk check-in sebelumnya!',
          });
        } else if (res.status === 422) {
          setLastResult({
            ...base,
            type: 'WRONG_EVENT',
            heading: 'Tiket untuk acara lain',
            subtitle: 'Tiket ini bukan untuk acara yang dipilih.',
            message: json.message || 'Tiket tidak berlaku untuk acara ini.',
          });
        } else if (res.status === 404) {
          setLastResult({
            ...base,
            type: 'NOT_FOUND',
            heading: 'Tiket tidak terdaftar',
            subtitle: 'Arahkan pengunjung ke Meja Bantuan.',
            message:
              json.message ||
              'Hash e-tiket tidak dikenali dalam basis data sistem. Arahkan pengunjung ke Meja Bantuan.',
            ticketCode: payload,
          });
        } else {
          setLastResult({
            ...base,
            type: 'ERROR',
            heading: 'Gagal memvalidasi',
            subtitle: 'Terjadi kesalahan saat verifikasi.',
            message: json.message || 'Gagal memverifikasi tiket.',
            ticketCode: payload,
          });
        }
        setRefreshTick((n) => n + 1);
      } catch {
        setLastResult({
          id: `scan-${Date.now()}`,
          type: 'ERROR',
          heading: 'Koneksi terputus',
          subtitle: 'Gagal menghubungi server verifikasi gate.',
          message: 'Periksa koneksi jaringan atau status server.',
          ticketCode: payload,
          tierName: '-',
          timestamp: new Date().toLocaleTimeString('id-ID'),
        });
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
        setQrInput('');
        inputRef.current?.focus();
      }
    },
    [qrInput, selectedEventId]
  );

  const handleFormSubmit = (e) => {
    e.preventDefault();
    handleVerify();
  };

  const handlePresetClick = (presetHash) => {
    setQrInput(presetHash);
    handleVerify(presetHash);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // tetap lanjut ke halaman login
    }
    try {
      localStorage.removeItem('tiket_user_session');
      sessionStorage.removeItem(EVENT_STORAGE_KEY);
    } catch {
      // abaikan
    }
    window.location.assign('/login');
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    let list = historyRows.filter((row) => {
      if (resultFilter === 'ok' && row.hasil !== 'VALID') return false;
      if (resultFilter === 'rejected' && row.hasil === 'VALID') return false;
      if (!q) return true;
      return (
        String(row.kodeTiket).toLowerCase().includes(q) ||
        String(row.kategori).toLowerCase().includes(q)
      );
    });

    list = [...list];
    const byTime = (a, b) => String(a.waktu).localeCompare(String(b.waktu)) || a.id - b.id;
    if (sortMode === 'time-asc') list.sort(byTime);
    else if (sortMode === 'time-desc') list.sort((a, b) => byTime(b, a));
    else if (sortMode === 'az')
      list.sort((a, b) => String(a.kodeTiket).localeCompare(String(b.kodeTiket)));
    else list.sort((a, b) => String(b.kodeTiket).localeCompare(String(a.kodeTiket)));
    return list;
  }, [historyRows, historySearch, sortMode, resultFilter]);

  const scanLocked = !selectedEventId;

  const navButtonClass = (view) =>
    `w-full flex items-center gap-3 py-2 text-left text-base transition-colors cursor-pointer ${
      activeView === view
        ? 'font-semibold text-[#09090b]'
        : 'font-normal text-[#71717b] hover:text-[#09090b]'
    }`;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#09090b] flex flex-col md:flex-row">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden md:flex w-[240px] shrink-0 bg-[#f8fafc] border-r border-[#d4d4d4] flex-col justify-between px-6 py-10">
        <div className="space-y-10">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-[28px] font-bold text-black leading-none">
              Tiket.
            </Link>
            <span className="px-2.5 py-0.5 rounded-[4px] bg-[#dbeafe] text-[#2563eb] text-xs font-semibold">
              GATE
            </span>
          </div>

          <nav aria-label="Menu Petugas Gate" className="space-y-4">
            <button type="button" onClick={() => setActiveView('scan')} className={navButtonClass('scan')}>
              <img src="/figma/1e636.svg" alt="" aria-hidden="true" className="size-6 shrink-0" />
              <span>Scanner Tiket</span>
            </button>

            <button type="button" onClick={() => setActiveView('riwayat')} className={navButtonClass('riwayat')}>
              <img src="/figma/99871.svg" alt="" aria-hidden="true" className="size-6 shrink-0" />
              <span>Riwayat</span>
            </button>
          </nav>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-3 py-2 text-base text-[#71717b] hover:text-[#09090b] transition-colors cursor-pointer"
        >
          <img src="/figma/66286.svg" alt="" aria-hidden="true" className="size-6 shrink-0" />
          <span>Log out</span>
        </button>
      </aside>

      {/* Right Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Figma 261:5066) */}
        <header className="h-16 sm:h-[80px] bg-[#f8fafc] border-b border-[#d4d4d4] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden min-h-[44px] px-3 rounded-[8px] border border-[#d4d4d8] text-sm font-medium text-[#09090b] bg-white cursor-pointer"
            >
              {mobileMenuOpen ? 'Tutup' : 'Menu'}
            </button>
            <div className="flex items-center gap-2 text-sm sm:text-base">
              <span className="font-medium text-[#71717b]">Gate</span>
              <span className="text-[#71717b]">/</span>
              <h1 className="font-semibold text-[#09090b]">
                {activeView === 'scan' ? 'Scanner Tiket' : 'Riwayat'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <img src="/figma/33b80.svg" alt="Notifikasi" className="size-6 shrink-0" />
            <div className="hidden sm:flex items-center gap-2 text-base">
              <span className="text-[#71717b]">Logged in as</span>
              <span className="font-medium text-black">{operatorName}</span>
            </div>
          </div>
        </header>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-[#d4d4d4] p-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveView('scan');
                setMobileMenuOpen(false);
              }}
              className={`w-full text-left px-3 py-2.5 min-h-[44px] rounded-[8px] text-sm font-medium ${
                activeView === 'scan' ? 'bg-[#faf5ff] text-[#09090b]' : 'text-[#52525c]'
              }`}
            >
              Scanner Tiket
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('riwayat');
                setMobileMenuOpen(false);
              }}
              className={`w-full text-left px-3 py-2.5 min-h-[44px] rounded-[8px] text-sm font-medium ${
                activeView === 'riwayat' ? 'bg-[#faf5ff] text-[#09090b]' : 'text-[#52525c]'
              }`}
            >
              Riwayat
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full text-left px-3 py-2.5 min-h-[44px] rounded-[8px] text-sm font-medium text-red-600 cursor-pointer"
            >
              Log out
            </button>
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-8">
          {activeView === 'scan' ? (
            <div className="flex flex-col gap-4 max-w-[1160px] mx-auto">
              {/* Pilih Acara (wajib sebelum scan) */}
              <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.08)] flex flex-col gap-2">
                <h2 className="text-[20px] font-semibold text-[#09090b]">Pilih Acara</h2>
                <EventSelect
                  id="gate-event-select"
                  label="Acara yang berlangsung"
                  events={events}
                  value={selectedEventId}
                  onChange={handleSelectEvent}
                />
                {scanLocked && (
                  <p role="note" className="text-sm text-[#b45309] bg-[#fffbeb] border border-amber-200 rounded-[6px] px-3 py-2">
                    {eventsLoading
                      ? 'Memuat daftar acara...'
                      : events.length === 0
                      ? 'Tidak ada acara aktif. Minta admin mengaktifkan acara terlebih dahulu.'
                      : 'Pilih acara terlebih dahulu sebelum mulai memindai tiket.'}
                  </p>
                )}
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                {/* LEFT COLUMN: Input + Result + Recent Scans */}
                <div className="flex flex-col gap-4">
                  {/* Card 1: Masukkan Kode Tiket */}
                  <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.08)] flex flex-col gap-4">
                    <h2 className="text-[20px] font-semibold text-[#09090b]">Masukkan Kode Tiket</h2>

                    <form onSubmit={handleFormSubmit} className="flex flex-col sm:flex-row gap-2.5">
                      <div className="flex-1 flex items-center gap-2.5 bg-[#f4f4f5] border border-[#d4d4d8] focus-within:border-[#9810fa] rounded-[8px] px-4 py-3">
                        <img src="/figma/0ba53.svg" alt="" aria-hidden="true" className="size-6 shrink-0" />
                        <input
                          ref={inputRef}
                          type="text"
                          value={qrInput}
                          onChange={(e) => setQrInput(e.target.value)}
                          placeholder="contoh: STUP-042-01"
                          disabled={scanLocked}
                          className="w-full text-sm text-[#09090b] placeholder:text-[#71717b] bg-transparent focus:outline-none disabled:cursor-not-allowed"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={scanLocked || verifying || !qrInput.trim()}
                        className="min-w-[135px] min-h-[48px] px-6 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {verifying ? 'Cek...' : 'Validasi'}
                      </button>
                    </form>

                    {/* Demo Presets for Evaluation */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={scanLocked}
                        onClick={() => handlePresetClick('QRHASH-3c4e5f6a-003')}
                        className="px-2.5 py-1.5 rounded-[6px] bg-[#dcfce7] text-[#15803d] text-xs font-medium hover:bg-emerald-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        [1] Tiket Sah (200)
                      </button>
                      <button
                        type="button"
                        disabled={scanLocked}
                        onClick={() => handlePresetClick('QRHASH-8f9d2a1b-001')}
                        className="px-2.5 py-1.5 rounded-[6px] bg-[#ffe2e2] text-[#b91c1c] text-xs font-medium hover:bg-red-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        [2] Sudah Dipakai (409)
                      </button>
                      <button
                        type="button"
                        disabled={scanLocked}
                        onClick={() => handlePresetClick('QRHASH-INVALID-000')}
                        className="px-2.5 py-1.5 rounded-[6px] bg-[#e4e4e7] text-[#3f3f47] text-xs font-medium hover:bg-[#d4d4d8] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        [3] Tiket Palsu (404)
                      </button>
                    </div>
                  </section>

                  {/* Card 2: Hasil Validasi Tiket */}
                  <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.08)] flex flex-col gap-3">
                    <h2 className="text-[20px] font-semibold text-[#09090b]">Hasil Validasi Tiket</h2>

                    {!lastResult ? (
                      <div className="py-6 flex flex-col items-center text-center gap-3">
                        <div className="bg-[#faf5ff] p-6 rounded-full">
                          <img src="/figma/261b5.svg" alt="" aria-hidden="true" className="size-16" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-base font-bold text-black">Menunggu input tiket</p>
                          <p className="text-sm text-[#52525c]">
                            Masukkan kode tiket atau arahkan QR Code tiket ke kamera.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div
                        role="status"
                        className={`p-5 rounded-[12px] border space-y-2 ${
                          lastResult.type === 'VALID'
                            ? 'bg-[#dcfce7] border-emerald-300 text-emerald-950'
                            : lastResult.type === 'USED' || lastResult.type === 'WRONG_EVENT'
                            ? 'bg-[#ffe2e2] border-red-300 text-red-950'
                            : 'bg-red-950 border-red-900 text-white'
                        }`}
                      >
                        <h3 className="text-lg font-bold">{lastResult.heading}</h3>
                        <p className="text-sm font-medium">{lastResult.subtitle}</p>
                        <p className="text-xs opacity-90">{lastResult.message}</p>
                        <div className="pt-2 flex flex-wrap gap-3 text-xs font-mono">
                          <span>Kode: {lastResult.ticketCode}</span>
                          <span>Waktu: {lastResult.timestamp}</span>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Card 3: Pemindaian Terakhir */}
                  <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.08)] flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <img src="/figma/99871.svg" alt="" aria-hidden="true" className="size-6 shrink-0" />
                        <h2 className="text-[20px] font-semibold text-[#09090b]">Pemindaian Terakhir</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveView('riwayat')}
                        className="text-xs font-medium text-[#7f22fe] hover:underline cursor-pointer"
                      >
                        Lihat semua
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="text-[#52525c] font-medium border-b border-[#f4f4f5]">
                            <th className="py-2 pr-3 font-medium">No</th>
                            <th className="py-2 pr-3 font-medium">Waktu</th>
                            <th className="py-2 pr-3 font-medium">Kode Tiket</th>
                            <th className="py-2 pr-3 font-medium">Kategori</th>
                            <th className="py-2 font-medium">Hasil</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f4f4f5]">
                          {historyRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-6 text-center text-[#71717b]">
                                {scanLocked
                                  ? 'Pilih acara untuk melihat pemindaian.'
                                  : historyLoading
                                  ? 'Memuat riwayat...'
                                  : 'Belum ada pemindaian untuk acara ini.'}
                              </td>
                            </tr>
                          ) : (
                            historyRows.slice(0, 6).map((row, idx) => (
                              <tr key={row.id}>
                                <td className="py-2.5 pr-3 text-[#52525c]">{idx + 1}</td>
                                <td className="py-2.5 pr-3 text-[#52525c]">{formatTime(row.waktu)}</td>
                                <td className="py-2.5 pr-3 font-medium text-[#09090b]">{row.kodeTiket}</td>
                                <td className="py-2.5 pr-3 text-[#52525c]">{row.kategori}</td>
                                <td className="py-2.5">
                                  <ResultBadge hasil={row.hasil} />
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                {/* RIGHT COLUMN: Camera Scanner + Pengunjung Masuk */}
                <div className="flex flex-col gap-4">
                  <GateCameraScanner key={selectedEventId || 'no-event'} disabled={scanLocked} onScan={handleVerify} />

                  {/* Card 5: Pengunjung Masuk */}
                  <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.08)] flex flex-col gap-3">
                    <h2 className="text-[20px] font-semibold text-[#09090b]">Pengunjung Masuk</h2>

                    <div className="flex items-center justify-between pb-3 border-b border-[#e4e4e7]">
                      <div className="text-sm text-[#52525c] leading-snug">
                        <p>{selectedEvent ? selectedEvent.namaAcara : 'Belum memilih acara'}</p>
                        <p>dari {summary.totalTiket} tiket terbit</p>
                      </div>
                      <p
                        aria-label="Jumlah pengunjung masuk"
                        className="text-[32px] font-bold text-[#09090b] tabular-nums"
                      >
                        {summary.checkedIn}
                      </p>
                    </div>

                    <p className="text-xs text-[#52525c]">
                      Tiket hanya berlaku satu kali. Status diperbarui otomatis setelah validasi.
                    </p>

                    <div className="grid grid-cols-3 gap-2 pt-2 text-center">
                      <div className="bg-[#f8fafc] rounded-[8px] p-2 border border-[#e4e4e7]">
                        <p className="text-[11px] text-[#52525c]">Total Scan</p>
                        <p className="text-sm font-bold text-[#09090b]">{summary.totalScan}</p>
                      </div>
                      <div className="bg-[#dcfce7] rounded-[8px] p-2">
                        <p className="text-[11px] text-[#15803d]">Tiket Sah</p>
                        <p className="text-sm font-bold text-[#15803d]">{summary.berhasil}</p>
                      </div>
                      <div className="bg-[#ffe2e2] rounded-[8px] p-2">
                        <p className="text-[11px] text-[#b91c1c]">Ditolak</p>
                        <p className="text-sm font-bold text-[#b91c1c]">{summary.ditolak}</p>
                      </div>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          ) : (
            /* RIWAYAT FULL VIEW (Figma 261:5065) */
            <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 sm:p-6 shadow-[0_2px_2.5px_rgba(0,0,0,0.08)] flex flex-col gap-4 max-w-[1160px] mx-auto min-h-[600px]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img src="/figma/99871.svg" alt="" aria-hidden="true" className="size-6 shrink-0" />
                  <h2 className="text-[20px] font-semibold text-[#09090b]">Pemindaian Terakhir</h2>
                </div>
                <EventSelect
                  id="riwayat-event-select"
                  label="Acara"
                  events={events}
                  value={selectedEventId}
                  onChange={handleSelectEvent}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 bg-[#f4f4f5] border border-[#e4e4e7] rounded-[8px] px-3 py-1.5 w-full sm:w-[291px]">
                  <img src="/figma/0d25c.svg" alt="" aria-hidden="true" className="size-4 shrink-0" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search Transaction"
                    className="w-full text-sm text-[#09090b] placeholder:text-[#71717b] bg-transparent focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setSortMode((m) => (m === 'az' ? 'za' : 'az'))}
                  aria-pressed={sortMode === 'az' || sortMode === 'za'}
                  className={`inline-flex items-center gap-1.5 border rounded-[8px] px-3 py-1.5 text-sm font-medium text-[#09090b] hover:bg-zinc-50 cursor-pointer ${
                    sortMode === 'az' || sortMode === 'za'
                      ? 'border-[#9810fa] bg-[#faf5ff]'
                      : 'border-[#e4e4e7]'
                  }`}
                >
                  <span>{sortMode === 'za' ? 'Sort Z-A' : 'Sort A-Z'}</span>
                  <img src="/figma/4f2b6.svg" alt="" aria-hidden="true" className="size-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setSortMode((m) => (m === 'time-desc' ? 'time-asc' : 'time-desc'))}
                  aria-pressed={sortMode === 'time-asc' || sortMode === 'time-desc'}
                  className={`inline-flex items-center gap-1.5 border rounded-[8px] px-3 py-1.5 text-sm font-medium text-[#09090b] hover:bg-zinc-50 cursor-pointer ${
                    sortMode === 'time-asc' || sortMode === 'time-desc'
                      ? 'border-[#9810fa] bg-[#faf5ff]'
                      : 'border-[#e4e4e7]'
                  }`}
                >
                  <span>Waktu: {sortMode === 'time-asc' ? 'Terlama' : 'Terbaru'}</span>
                  <img src="/figma/4f2b6.svg" alt="" aria-hidden="true" className="size-4" />
                </button>

                <div className="flex items-center gap-2">
                  <label htmlFor="result-filter" className="text-sm font-medium text-[#27272a]">
                    Hasil
                  </label>
                  <select
                    id="result-filter"
                    value={resultFilter}
                    onChange={(e) => setResultFilter(e.target.value)}
                    className="border border-[#e4e4e7] rounded-[8px] px-3 py-1.5 text-sm font-medium text-[#09090b] bg-white cursor-pointer"
                  >
                    <option value="all">Semua hasil</option>
                    <option value="ok">Berhasil</option>
                    <option value="rejected">Ditolak</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-[#52525c] font-medium border-b border-[#f4f4f5]">
                      <th className="py-2.5 pr-4 font-medium w-12">No</th>
                      <th className="py-2.5 pr-4 font-medium w-36">Waktu</th>
                      <th className="py-2.5 pr-4 font-medium w-44">Kode Tiket</th>
                      <th className="py-2.5 pr-4 font-medium w-28">Kategori</th>
                      <th className="py-2.5 font-medium">Hasil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f4f4f5]">
                    {!selectedEventId ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-[#71717b]">
                          Pilih acara untuk melihat riwayat pemindaian.
                        </td>
                      </tr>
                    ) : filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-[#71717b]">
                          {historyLoading
                            ? 'Memuat riwayat...'
                            : 'Tidak ada riwayat pemindaian yang cocok.'}
                        </td>
                      </tr>
                    ) : (
                      filteredHistory.map((row, idx) => (
                        <tr key={row.id}>
                          <td className="py-3 pr-4 text-[#52525c]">{idx + 1}</td>
                          <td className="py-3 pr-4 text-[#52525c]">
                            <span>{formatTime(row.waktu)}</span>
                            <span className="block text-[11px] text-[#71717b]">{formatDate(row.waktu)}</span>
                          </td>
                          <td className="py-3 pr-4 font-medium text-[#09090b]">{row.kodeTiket}</td>
                          <td className="py-3 pr-4 text-[#52525c]">{row.kategori}</td>
                          <td className="py-3">
                            <ResultBadge hasil={row.hasil} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
