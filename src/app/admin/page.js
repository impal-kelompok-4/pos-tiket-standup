/**
 * ============================================================================
 * MODUL          : AdminDashboardView (src/app/admin/page.js)
 * REFERENSI      : Figma Web - Admin/Events (264:5273), Add-on (266:6484),
 *                  Kode Promo (266:6966), Laporan Penjualan (266:7282)
 * DESKRIPSI      : Dasbor Admin terpadu 4 tab (Events, Katalog Add-on,
 *                  Kode Promo, Laporan Penjualan) terhubung ke REST API
 *                  /api/tickets, /api/addons, /api/promos, /api/reports/summary,
 *                  dan /api/transactions.
 * ============================================================================
 */

'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import CalendarDateInput, {
  parseDateFlexible,
  toDisplayDateDMY,
  toIsoDateString,
} from '@/components/CalendarDateInput';
import {
  formatBannerDisplayName,
  resolveBannerUrl,
} from '@/lib/banner';

const CURRENT_EVENT_DATE = '2027-04-05';

const DEFAULT_EVENT = {
  id: 1,
  namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
  tanggalAcara: '05/04/2027',
  jamMulai: '19.00',
  lokasi: 'Purwokerto',
  bannerName: 'ceritane_ruwet-banner1376x458.png',
  isEventActive: true,
};

const DEFAULT_TICKETS_FALLBACK = [
  { id: 2, event_id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 120, total_kuota: 150 },
  { id: 4, event_id: 1, tier: 'VIP', harga: 150000, sisa_kuota: 25, total_kuota: 50 },
  { id: 5, event_id: 1, tier: 'VVIP', harga: 250000, sisa_kuota: 10, total_kuota: 20 },
];

const METRIC_BAR_COLORS = ['bg-[#3b82f6]', 'bg-[#facc15]', 'bg-[#16a34a]', 'bg-[#a855f7]'];

function formatAngka(angka) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(angka) || 0);
}

function formatTanggal(strTanggal) {
  if (!strTanggal) return '-';
  try {
    const parts = String(strTanggal).split('T')[0].split('-');
    if (parts.length === 3) {
      const year = parts[0];
      const monthNames = [
        'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
        'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
      ];
      const mIdx = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      if (mIdx >= 0 && mIdx < 12 && !isNaN(day)) {
        return `${day} ${monthNames[mIdx]} ${year}`;
      }
    }
    return String(strTanggal);
  } catch {
    return String(strTanggal);
  }
}

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState('events'); // 'events' | 'addons' | 'promos' | 'reports'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Event selector & multi-event state
  const [events, setEvents] = useState([DEFAULT_EVENT]);
  const [selectedEventId, setSelectedEventId] = useState(1);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);

  // Tab 1: Tickets & Event
  const [tickets, setTickets] = useState(DEFAULT_TICKETS_FALLBACK);
  const [editingTicketId, setEditingTicketId] = useState(null);
  const [editTicketDraft, setEditTicketDraft] = useState({
    tier: '',
    harga: '',
    total_kuota: '',
    sisa_kuota: 0,
    terjual: 0,
  });
  const [isSavingTicketRow, setIsSavingTicketRow] = useState(false);

  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryDraft, setNewCategoryDraft] = useState({
    tier: '',
    harga: '',
    kuota: '',
  });
  const [isSavingNewCategory, setIsSavingNewCategory] = useState(false);

  const [isEditingEvent, setIsEditingEvent] = useState(false);
  const [isSubmittingEvent, setIsSubmittingEvent] = useState(false);
  const [todayDate, setTodayDate] = useState(null);

  const [eventDetails, setEventDetails] = useState(DEFAULT_EVENT);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [deletingBanner, setDeletingBanner] = useState(false);
  const [draftBannerName, setDraftBannerName] = useState('');

  // Menu titik tiga Detail Acara & Modal konfirmasi Hapus Acara
  const [eventMenuOpen, setEventMenuOpen] = useState(false);
  const [deleteEventModalOpen, setDeleteEventModalOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);

  const eventNameInputRef = useRef(null);
  const newCategoryInputRef = useRef(null);
  const bannerFileInputRef = useRef(null);
  const eventMenuRef = useRef(null);
  const deleteConfirmInputRef = useRef(null);

  // Tab 2: Add-ons
  const [addons, setAddons] = useState([
    { id: 1, event_id: 1, nama_item: 'Paket Snack (Popcorn + Cola)', harga: 15000, stok: 100 },
    { id: 2, event_id: 1, nama_item: 'Popcorn Caramel Large', harga: 20000, stok: 100 },
    { id: 3, event_id: 1, nama_item: 'Air Mineral 600ml', harga: 5000, stok: 100 },
    { id: 4, event_id: 1, nama_item: 'Official Sticker Pack Stand-Up', harga: 12000, stok: 100 },
  ]);
  const [addonSearch, setAddonSearch] = useState('');
  const [newAddon, setNewAddon] = useState({ nama_item: '', harga: '', stok: '' });
  const [editingAddonId, setEditingAddonId] = useState(null);
  const [editAddonDraft, setEditAddonDraft] = useState({
    nama_item: '',
    harga: '',
    stok: '',
  });
  const [isSavingAddonRow, setIsSavingAddonRow] = useState(false);
  const [isSubmittingAddon, setIsSubmittingAddon] = useState(false);

  // Tab 3: Promos
  const [promos, setPromos] = useState([
    { kode_promo: 'KETAWA10', event_id: 1, nominal_potongan: 15000, kuota_promo: 100, total_kuota: 100, tanggal_kadaluarsa: '2027-03-04' },
    { kode_promo: 'ROAST20', event_id: 1, nominal_potongan: 20000, kuota_promo: 100, total_kuota: 100, tanggal_kadaluarsa: '2027-03-04' },
    { kode_promo: 'KOMIKA51', event_id: 1, nominal_potongan: 5000, kuota_promo: 0, total_kuota: 50, tanggal_kadaluarsa: '2027-01-01' },
    { kode_promo: 'NGAPAK92', event_id: 1, nominal_potongan: 12000, kuota_promo: 100, total_kuota: 100, tanggal_kadaluarsa: '2027-03-04' },
  ]);
  const [newPromo, setNewPromo] = useState({
    kode_promo: '',
    nominal_potongan: '',
    min_transaksi: '',
    kuota_promo: '',
    tanggal_kadaluarsa: toDisplayDateDMY(CURRENT_EVENT_DATE),
  });
  const [editingPromoCode, setEditingPromoCode] = useState(null);
  const [editPromoDraft, setEditPromoDraft] = useState({
    kode_promo: '',
    nominal_potongan: '',
    min_transaksi: '',
    kuota_promo: '',
    tanggal_kadaluarsa: toDisplayDateDMY(CURRENT_EVENT_DATE),
  });
  const [isSavingPromoRow, setIsSavingPromoRow] = useState(false);
  const [isSubmittingPromo, setIsSubmittingPromo] = useState(false);

  // Tab 4: Sales Report
  const [reportStartDate, setReportStartDate] = useState('');
  const [reportEndDate, setReportEndDate] = useState('');
  const [reportSummary, setReportSummary] = useState({
    totalRevenue: 7080000,
    totalTicketsSold: 70,
    totalTransactions: 42,
    addonRevenue: 450000,
    dailyRevenue: [
      { label: 'Mon', omzet: 900000 },
      { label: 'Tue', omzet: 700000 },
      { label: 'Wed', omzet: 1000000 },
      { label: 'Thu', omzet: 400000 },
      { label: 'Fri', omzet: 1120000 },
      { label: 'Sat', omzet: 880000 },
      { label: 'Sun', omzet: 600000 },
    ],
  });
  const [recentTransactions, setRecentTransactions] = useState([
    {
      no_invoice: 'TRX-20261024-042',
      waktu_transaksi: '2026-10-24 19:20:00',
      nama_pemesan: 'Budi Santoso',
      metode_pembayaran: 'QRIS',
      status_transaksi: 'PAID',
      total_bayar: 170000,
    },
    {
      no_invoice: 'TRX-20261024-041',
      waktu_transaksi: '2026-10-24 18:45:00',
      nama_pemesan: 'Siti Nurhaliza',
      metode_pembayaran: 'CASH',
      status_transaksi: 'PAID',
      total_bayar: 150000,
    },
  ]);
  const [chartRange, setChartRange] = useState('Weekly');
  const [reportEventFilter, setReportEventFilter] = useState('all'); // 'all' | String(eventId)
  const [reportTickets, setReportTickets] = useState(DEFAULT_TICKETS_FALLBACK);

  useEffect(() => {
    if (feedback.message) {
      const timer = setTimeout(() => setFeedback({ type: '', message: '' }), 4000);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

  useEffect(() => {
    if (!eventMenuOpen) return undefined;
    const handleOutsideClick = (event) => {
      if (eventMenuRef.current && !eventMenuRef.current.contains(event.target)) {
        setEventMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setEventMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [eventMenuOpen]);

  useEffect(() => {
    if (!deleteEventModalOpen) return undefined;
    const timer = setTimeout(() => {
      deleteConfirmInputRef.current?.focus();
    }, 0);
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isDeletingEvent) {
        setDeleteEventModalOpen(false);
        setDeleteConfirmInput('');
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [deleteEventModalOpen, isDeletingEvent]);

  useEffect(() => {
    const now = new Date();
    setTodayDate({
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
    });
  }, []);

  useEffect(() => {
    let ignore = false;
    async function loadInitialData() {
      try {
        const [resTickets, resAddons, resPromos, resSummary, resTrx, resEvent, resAllTickets] =
          await Promise.all([
            fetch('/api/tickets?eventId=1'),
            fetch('/api/addons?eventId=1'),
            fetch('/api/promos?eventId=1'),
            fetch('/api/reports/summary?eventId=all'),
            fetch('/api/transactions'),
            fetch('/api/event'),
            fetch('/api/tickets?eventId=all'),
          ]);

        let activeEventId = 1;
        if (!ignore && resEvent?.ok) {
          const json = await resEvent.json();
          if (json.success) {
            if (Array.isArray(json.events) && json.events.length > 0) {
              setEvents(json.events);
            }
            if (json.data && !Array.isArray(json.data) && json.data.namaAcara) {
              activeEventId = Number(json.data.id) || 1;
              setSelectedEventId(activeEventId);
              setEventDetails((prev) => ({
                ...prev,
                ...json.data,
              }));
              if (!Array.isArray(json.events) || json.events.length === 0) {
                setEvents([{ ...DEFAULT_EVENT, ...json.data }]);
              }
            }
          }
        }

        if (!ignore && resTickets.ok) {
          const json = await resTickets.json();
          if (json.success && Array.isArray(json.data) && json.data.length > 0) {
            setTickets(
              json.data.map((item) => ({
                ...item,
                total_kuota:
                  item.total_kuota !== undefined && item.total_kuota !== null
                    ? Number(item.total_kuota)
                    : Number(item.sisa_kuota),
              }))
            );
          }
        }

        if (!ignore && activeEventId !== 1) {
          try {
            const [resEventTickets, resEventAddons, resEventPromos] = await Promise.all([
              fetch(`/api/tickets?eventId=${activeEventId}`),
              fetch(`/api/addons?eventId=${activeEventId}`),
              fetch(`/api/promos?eventId=${activeEventId}`),
            ]);
            if (resEventTickets.ok) {
              const jsonEvTix = await resEventTickets.json();
              if (!ignore && jsonEvTix.success && Array.isArray(jsonEvTix.data)) {
                setTickets(
                  jsonEvTix.data.map((item) => ({
                    ...item,
                    total_kuota:
                      item.total_kuota !== undefined && item.total_kuota !== null
                        ? Number(item.total_kuota)
                        : Number(item.sisa_kuota),
                  }))
                );
              }
            }
            if (resEventAddons.ok) {
              const jsonEvAddons = await resEventAddons.json();
              if (!ignore && jsonEvAddons.success && Array.isArray(jsonEvAddons.data)) {
                setAddons(jsonEvAddons.data);
              }
            }
            if (resEventPromos.ok) {
              const jsonEvPromos = await resEventPromos.json();
              if (!ignore && jsonEvPromos.success && Array.isArray(jsonEvPromos.data)) {
                setPromos(jsonEvPromos.data);
              }
            }
          } catch {
            // Keep loaded event data
          }
        } else {
          if (!ignore && resAddons.ok) {
            const json = await resAddons.json();
            if (json.success && Array.isArray(json.data)) {
              setAddons(json.data);
            }
          }
          if (!ignore && resPromos.ok) {
            const json = await resPromos.json();
            if (json.success && Array.isArray(json.data)) {
              setPromos(json.data);
            }
          }
        }

        if (!ignore && resSummary.ok) {
          const json = await resSummary.json();
          if (json.success && json.data) {
            const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
            setReportSummary({
              totalRevenue: Number(json.data.totalRevenue) || 0,
              totalTicketsSold: Number(json.data.totalTicketsSold) || 0,
              totalTransactions: Number(json.data.totalTransactions) || 0,
              addonRevenue: Number(json.data.addonRevenue) || 0,
              dailyRevenue: Array.isArray(json.data.dailyRevenue)
                ? json.data.dailyRevenue.map((d, idx) => ({
                    label:
                      d.label ||
                      (d.tanggal ? formatTanggal(d.tanggal) : days[idx % 7]),
                    omzet: Number(d.omzet) || 0,
                  }))
                : [],
            });
          }
        }

        if (!ignore && resTrx.ok) {
          const json = await resTrx.json();
          if (json.success && Array.isArray(json.data)) {
            setRecentTransactions(json.data);
          }
        }

        if (!ignore && resAllTickets?.ok) {
          const json = await resAllTickets.json();
          if (json.success && Array.isArray(json.data)) {
            setReportTickets(
              json.data.map((item) => ({
                ...item,
                total_kuota:
                  item.total_kuota !== undefined && item.total_kuota !== null
                    ? Number(item.total_kuota)
                    : Number(item.sisa_kuota),
              }))
            );
          }
        }
      } catch {
        // Keep seeded fallback data when DB is offline
      }
    }
    loadInitialData();
    return () => {
      ignore = true;
    };
  }, []);

  // Computed metrics for Events tab (real breakdown per ticket tier)
  const ticketStats = useMemo(() => {
    const normalized = tickets.map((t) => {
      const total =
        t.total_kuota !== undefined && t.total_kuota !== null
          ? Number(t.total_kuota)
          : Number(t.sisa_kuota);
      const sisa = Number(t.sisa_kuota) || 0;
      const terjual = Math.max(0, total - sisa);
      return { tier: t.tier, total, sisa, terjual };
    });

    const totalKuota = normalized.reduce((sum, item) => sum + item.total, 0);
    const sisaKuota = normalized.reduce((sum, item) => sum + item.sisa, 0);
    const terjual = normalized.reduce((sum, item) => sum + item.terjual, 0);

    const buildRows = (field, grandTotal) => {
      const top = normalized.slice(0, 3);
      const restSum = normalized
        .slice(3)
        .reduce((sum, item) => sum + item[field], 0);
      const entries = top.map((item, idx) => ({
        label: item.tier,
        value: item[field],
        pctNum: grandTotal > 0 ? Math.round((item[field] / grandTotal) * 100) : 0,
        color: METRIC_BAR_COLORS[idx % METRIC_BAR_COLORS.length],
      }));
      if (normalized.length > 3) {
        entries.push({
          label: 'Lainnya',
          value: restSum,
          pctNum: grandTotal > 0 ? Math.round((restSum / grandTotal) * 100) : 0,
          color: METRIC_BAR_COLORS[3],
        });
      }
      return entries.map((e) => ({
        ...e,
        pct: `${e.pctNum}%`,
      }));
    };

    return {
      totalKuota,
      sisaKuota,
      terjual,
      totalRows: buildRows('total', totalKuota),
      sisaRows: buildRows('sisa', sisaKuota),
      terjualRows: buildRows('terjual', terjual),
    };
  }, [tickets]);

  const filteredAddons = useMemo(() => {
    if (!addonSearch.trim()) return addons;
    const q = addonSearch.toLowerCase();
    return addons.filter((a) => a.nama_item.toLowerCase().includes(q));
  }, [addons, addonSearch]);

  const selectedEventName = useMemo(() => {
    const found = events.find((ev) => Number(ev.id) === Number(selectedEventId));
    return found?.namaAcara || eventDetails.namaAcara || DEFAULT_EVENT.namaAcara;
  }, [events, selectedEventId, eventDetails.namaAcara]);

  // Event & Ticket Handlers
  const loadTicketsForEvent = async (eventId) => {
    try {
      const res = await fetch(`/api/tickets?eventId=${encodeURIComponent(eventId)}`);
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setTickets(
          json.data.map((item) => ({
            ...item,
            total_kuota:
              item.total_kuota !== undefined && item.total_kuota !== null
                ? Number(item.total_kuota)
                : Number(item.sisa_kuota),
          }))
        );
      }
    } catch {
      // Keep current list on network error
    }
  };

  const loadAddonsForEvent = async (eventId) => {
    try {
      const res = await fetch(`/api/addons?eventId=${encodeURIComponent(eventId)}`);
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setAddons(json.data);
      }
    } catch {
      // Keep current list on network error
    }
  };

  const loadPromosForEvent = async (eventId) => {
    try {
      const res = await fetch(`/api/promos?eventId=${encodeURIComponent(eventId)}`);
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setPromos(json.data);
      }
    } catch {
      // Keep current list on network error
    }
  };

  const loadReportData = async (
    filterValue,
    startDateOverride = reportStartDate,
    endDateOverride = reportEndDate
  ) => {
    const isAll = !filterValue || filterValue === 'all';
    const summaryParams = new URLSearchParams();
    summaryParams.set('eventId', isAll ? 'all' : String(filterValue));
    const trxParams = new URLSearchParams();
    if (!isAll) {
      trxParams.set('eventId', String(filterValue));
    }
    if (startDateOverride) {
      summaryParams.set('startDate', startDateOverride);
      trxParams.set('startDate', startDateOverride);
    }
    if (endDateOverride) {
      summaryParams.set('endDate', endDateOverride);
      trxParams.set('endDate', endDateOverride);
    }

    const summaryUrl = `/api/reports/summary?${summaryParams.toString()}`;
    const trxQuery = trxParams.toString();
    const trxUrl = trxQuery ? `/api/transactions?${trxQuery}` : '/api/transactions';
    const ticketsUrl = isAll
      ? '/api/tickets?eventId=all'
      : `/api/tickets?eventId=${encodeURIComponent(filterValue)}`;

    try {
      const [resSummary, resTrx, resRepTickets] = await Promise.all([
        fetch(summaryUrl),
        fetch(trxUrl),
        fetch(ticketsUrl),
      ]);

      if (resSummary.ok) {
        const json = await resSummary.json();
        if (json.success && json.data) {
          const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
          setReportSummary({
            totalRevenue: Number(json.data.totalRevenue) || 0,
            totalTicketsSold: Number(json.data.totalTicketsSold) || 0,
            totalTransactions: Number(json.data.totalTransactions) || 0,
            addonRevenue: Number(json.data.addonRevenue) || 0,
            dailyRevenue: Array.isArray(json.data.dailyRevenue)
              ? json.data.dailyRevenue.map((d, idx) => ({
                  label:
                    d.label ||
                    (d.tanggal ? formatTanggal(d.tanggal) : days[idx % 7]),
                  omzet: Number(d.omzet) || 0,
                }))
              : [],
          });
        }
      }

      if (resTrx.ok) {
        const json = await resTrx.json();
        if (json.success && Array.isArray(json.data)) {
          setRecentTransactions(json.data);
        }
      }

      if (resRepTickets.ok) {
        const json = await resRepTickets.json();
        if (json.success && Array.isArray(json.data)) {
          setReportTickets(
            json.data.map((item) => ({
              ...item,
              total_kuota:
                item.total_kuota !== undefined && item.total_kuota !== null
                  ? Number(item.total_kuota)
                  : Number(item.sisa_kuota),
            }))
          );
        }
      }
    } catch {
      // Keep current report state on network error
    }
  };

  const handleReportEventFilterChange = async (filterValue) => {
    setReportEventFilter(filterValue);
    await loadReportData(filterValue, reportStartDate, reportEndDate);
  };

  const handleReportDateRangeChange = async (nextStart, nextEnd) => {
    setReportStartDate(nextStart);
    setReportEndDate(nextEnd);
    await loadReportData(reportEventFilter, nextStart, nextEnd);
  };

  const cleanupDraftBanner = async (bannerToDelete) => {
    const clean = String(bannerToDelete || '').trim();
    if (!clean) return;
    try {
      await fetch('/api/event/banner', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bannerName: clean }),
      });
    } catch {
      // Abaikan galat pembersihan latar belakang
    }
  };

  const handleSelectEventChange = async (eventIdValue) => {
    if (draftBannerName) {
      cleanupDraftBanner(draftBannerName);
      setDraftBannerName('');
    }
    const nextId = Number(eventIdValue);
    setSelectedEventId(nextId);
    setIsCreatingEvent(false);
    setIsEditingEvent(false);
    setEventMenuOpen(false);
    setEditingTicketId(null);
    setIsAddingCategory(false);
    setEditingAddonId(null);
    setAddonSearch('');
    setEditingPromoCode(null);

    const found = events.find((ev) => Number(ev.id) === nextId);
    if (found) {
      setEventDetails(found);
    }
    await Promise.all([
      loadTicketsForEvent(nextId),
      loadAddonsForEvent(nextId),
      loadPromosForEvent(nextId),
    ]);
  };

  const handleStartCreateEvent = () => {
    if (draftBannerName) {
      cleanupDraftBanner(draftBannerName);
      setDraftBannerName('');
    }
    setActiveTab('events');
    setIsCreatingEvent(true);
    setIsEditingEvent(true);
    setEventMenuOpen(false);
    setEditingTicketId(null);
    setIsAddingCategory(false);
    setEventDetails({
      id: null,
      namaAcara: '',
      tanggalAcara: '',
      jamMulai: '19.00',
      lokasi: '',
      bannerName: '',
      bannerUrl: '',
      isEventActive: true,
    });
    setTimeout(() => {
      eventNameInputRef.current?.focus();
    }, 0);
  };

  const handleCancelEventEdit = () => {
    if (draftBannerName) {
      cleanupDraftBanner(draftBannerName);
      setDraftBannerName('');
    }
    setIsCreatingEvent(false);
    setIsEditingEvent(false);
    const current = events.find((ev) => Number(ev.id) === Number(selectedEventId));
    if (current) {
      setEventDetails(current);
    }
  };

  const handleBannerFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (file.type && !allowedTypes.includes(file.type.toLowerCase())) {
      setFeedback({
        type: 'error',
        message: 'Format gambar tidak didukung. Gunakan file PNG, JPG, atau WEBP.',
      });
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        message: 'Ukuran gambar banner maksimal 5 MB.',
      });
      e.target.value = '';
      return;
    }

    setUploadingBanner(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (draftBannerName) {
        formData.append('replaceDraftBanner', draftBannerName);
      }
      const res = await fetch('/api/event/banner', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (res.ok && json.success && json.data?.bannerName) {
        if (!isCreatingEvent) setIsEditingEvent(true);
        setDraftBannerName(json.data.bannerName);
        setEventDetails((prev) => ({
          ...prev,
          bannerName: json.data.bannerName,
          bannerUrl: json.data.bannerUrl || json.data.bannerName,
        }));
        setFeedback({
          type: 'success',
          message: `Banner "${json.data.displayName || file.name}" berhasil diunggah.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal mengunggah gambar banner.',
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal terhubung ke server saat mengunggah banner.',
      });
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
    }
  };

  const handleRemoveBanner = async () => {
    const currentBanner = String(eventDetails.bannerName || '').trim();
    if (!currentBanner) return;

    const isUnsavedDraft = Boolean(draftBannerName && currentBanner === draftBannerName);
    if (isUnsavedDraft) {
      setDeletingBanner(true);
      try {
        await fetch('/api/event/banner', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bannerName: currentBanner }),
        });
        setDraftBannerName('');
      } catch {
        // Tetap kosongkan di UI agar admin dapat mengunggah ulang
      } finally {
        setDeletingBanner(false);
      }
    }

    if (!isCreatingEvent) {
      setIsEditingEvent(true);
    }
    setEventDetails((prev) => ({
      ...prev,
      bannerName: '',
      bannerUrl: '',
    }));
    setFeedback({
      type: 'success',
      message: isUnsavedDraft
        ? 'Gambar banner berhasil dihapus dari penyimpanan.'
        : 'Gambar banner dikosongkan. Unggah gambar pengganti lalu klik Simpan untuk mengganti banner lama.',
    });
  };

  const handleOpenDeleteEventModal = () => {
    setEventMenuOpen(false);
    if (events.length <= 1) {
      setFeedback({
        type: 'error',
        message:
          'Minimal harus ada 1 acara tersimpan. Buat acara pengganti terlebih dahulu atau nonaktifkan status Acara aktif.',
      });
      return;
    }
    setDeleteConfirmInput('');
    setDeleteEventModalOpen(true);
  };

  const handleConfirmDeleteEvent = async (e) => {
    e.preventDefault();
    const expectedConfirm = `HAPUS ${String(selectedEventName || '').trim()}`;
    if (deleteConfirmInput.trim() !== expectedConfirm) {
      setFeedback({
        type: 'error',
        message: `Konfirmasi tidak sesuai. Ketik "${expectedConfirm}" untuk melanjutkan.`,
      });
      return;
    }

    setIsDeletingEvent(true);
    try {
      const res = await fetch('/api/event', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedEventId,
          confirmText: deleteConfirmInput.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        if (draftBannerName) {
          cleanupDraftBanner(draftBannerName);
          setDraftBannerName('');
        }
        const remaining = Array.isArray(json.events)
          ? json.events
          : events.filter((ev) => Number(ev.id) !== Number(selectedEventId));
        setEvents(remaining);
        setDeleteEventModalOpen(false);
        setDeleteConfirmInput('');
        setIsCreatingEvent(false);
        setIsEditingEvent(false);
        setEditingTicketId(null);
        setIsAddingCategory(false);
        setEditingAddonId(null);
        setEditingPromoCode(null);

        const nextEvent = remaining[0];
        if (nextEvent) {
          setSelectedEventId(nextEvent.id);
          setEventDetails(nextEvent);
          const nextReportFilter =
            reportEventFilter === String(selectedEventId) ? 'all' : reportEventFilter;
          setReportEventFilter(nextReportFilter);
          await Promise.all([
            loadTicketsForEvent(nextEvent.id),
            loadAddonsForEvent(nextEvent.id),
            loadPromosForEvent(nextEvent.id),
            loadReportData(nextReportFilter, reportStartDate, reportEndDate),
          ]);
        }

        setFeedback({
          type: 'success',
          message:
            json.message ||
            `Acara "${selectedEventName}" beserta seluruh data terkait berhasil dihapus.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal menghapus acara.',
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal terhubung ke server saat menghapus acara.',
      });
    } finally {
      setIsDeletingEvent(false);
    }
  };

  const handleSaveEventDetails = async (e) => {
    e.preventDefault();
    if (
      !eventDetails.namaAcara.trim() ||
      !eventDetails.tanggalAcara.trim() ||
      !eventDetails.jamMulai.trim() ||
      !eventDetails.lokasi.trim()
    ) {
      setFeedback({
        type: 'error',
        message: 'Nama acara, tanggal, jam mulai, dan lokasi wajib diisi.',
      });
      return;
    }

    if (!String(eventDetails.bannerName || '').trim()) {
      setFeedback({
        type: 'error',
        message: 'Banner acara wajib diunggah terlebih dahulu.',
      });
      return;
    }

    setIsSubmittingEvent(true);
    try {
      if (isCreatingEvent) {
        const res = await fetch('/api/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(eventDetails),
        });
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          const createdEvent = json.data;
          setEvents((prev) => [...prev, createdEvent]);
          setSelectedEventId(createdEvent.id);
          setEventDetails(createdEvent);
          if (Array.isArray(json.tickets)) {
            setTickets(
              json.tickets.map((item) => ({
                ...item,
                total_kuota:
                  item.total_kuota !== undefined && item.total_kuota !== null
                    ? Number(item.total_kuota)
                    : Number(item.sisa_kuota),
              }))
            );
          } else {
            await loadTicketsForEvent(createdEvent.id);
          }
          if (Array.isArray(json.addons)) {
            setAddons(json.addons);
          } else {
            await loadAddonsForEvent(createdEvent.id);
          }
          if (Array.isArray(json.promos)) {
            setPromos(json.promos);
          } else {
            await loadPromosForEvent(createdEvent.id);
          }
          setEditingAddonId(null);
          setEditingPromoCode(null);
          setDraftBannerName('');
          setIsCreatingEvent(false);
          setIsEditingEvent(false);
          setFeedback({
            type: 'success',
            message:
              'Acara baru berhasil dibuat beserta kategori tiket, produk add-on, dan kode promo default. Silakan atur detailnya secara inline.',
          });
        } else {
          setFeedback({
            type: 'error',
            message: json.message || 'Gagal menambahkan acara baru.',
          });
        }
      } else {
        const res = await fetch('/api/event', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...eventDetails,
            id: selectedEventId,
          }),
        });
        const json = await res.json();
        if (res.ok && json.success) {
          const updatedEvent = json.data || { ...eventDetails, id: selectedEventId };
          setEvents((prev) =>
            prev.map((ev) =>
              Number(ev.id) === Number(selectedEventId) ? updatedEvent : ev
            )
          );
          setEventDetails(updatedEvent);
          setDraftBannerName('');
          setIsEditingEvent(false);
          setFeedback({
            type: 'success',
            message: 'Detail acara berhasil diperbarui.',
          });
        } else {
          setFeedback({
            type: 'error',
            message: json.message || 'Gagal menyimpan detail acara.',
          });
        }
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal terhubung ke server acara.' });
    } finally {
      setIsSubmittingEvent(false);
    }
  };

  const handleStartInlineTicketEdit = (ticket) => {
    const total =
      ticket.total_kuota !== undefined && ticket.total_kuota !== null
        ? Number(ticket.total_kuota)
        : Number(ticket.sisa_kuota);
    const sisa = Number(ticket.sisa_kuota) || 0;
    const terjual = Math.max(0, total - sisa);

    setIsAddingCategory(false);
    setEditingTicketId(ticket.id);
    setEditTicketDraft({
      tier: ticket.tier,
      harga: String(ticket.harga),
      total_kuota: String(total),
      sisa_kuota: sisa,
      terjual,
    });
  };

  const handleCancelInlineTicketEdit = () => {
    setEditingTicketId(null);
  };

  const handleSaveInlineTicketEdit = async (ticketId) => {
    const cleanTier = String(editTicketDraft.tier || '').trim();
    const parsedHarga = Number(editTicketDraft.harga);
    const parsedTotal = Number(editTicketDraft.total_kuota);
    const terjual = Number(editTicketDraft.terjual) || 0;

    if (!cleanTier) {
      setFeedback({ type: 'error', message: 'Nama kategori tiket wajib diisi.' });
      return;
    }
    if (Number.isNaN(parsedHarga) || parsedHarga < 0) {
      setFeedback({ type: 'error', message: 'Harga tiket tidak boleh bernilai negatif.' });
      return;
    }
    if (Number.isNaN(parsedTotal) || parsedTotal < terjual) {
      setFeedback({
        type: 'error',
        message: `Total kuota tidak boleh lebih kecil dari tiket terjual (${terjual}).`,
      });
      return;
    }

    const nextSisa = Math.max(0, parsedTotal - terjual);
    setIsSavingTicketRow(true);
    try {
      const res = await fetch('/api/tickets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tierId: ticketId,
          tier: cleanTier,
          harga: parsedHarga,
          total_kuota: parsedTotal,
          sisa_kuota: nextSisa,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setTickets((prev) =>
          prev.map((t) =>
            t.id === ticketId
              ? {
                  ...t,
                  tier: cleanTier,
                  harga: parsedHarga,
                  total_kuota: parsedTotal,
                  sisa_kuota: nextSisa,
                }
              : t
          )
        );
        setEditingTicketId(null);
        setFeedback({
          type: 'success',
          message: `Kategori tiket ${cleanTier} berhasil diperbarui.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal memperbarui kategori tiket.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal terhubung ke server tiket.' });
    } finally {
      setIsSavingTicketRow(false);
    }
  };

  const handleDeleteTicketCategory = async (ticket) => {
    try {
      const res = await fetch(`/api/tickets?id=${encodeURIComponent(ticket.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setTickets((prev) => prev.filter((item) => item.id !== ticket.id));
        if (editingTicketId === ticket.id) {
          setEditingTicketId(null);
        }
        setFeedback({
          type: 'success',
          message: `Kategori tiket ${ticket.tier} berhasil dihapus.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal menghapus kategori tiket.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal menghubungi server tiket.' });
    }
  };

  const handleStartAddCategory = () => {
    setEditingTicketId(null);
    setIsAddingCategory(true);
    setNewCategoryDraft({ tier: '', harga: '', kuota: '' });
    setTimeout(() => {
      newCategoryInputRef.current?.focus();
    }, 0);
  };

  const handleCancelAddCategory = () => {
    setIsAddingCategory(false);
    setNewCategoryDraft({ tier: '', harga: '', kuota: '' });
  };

  const handleSaveNewCategory = async () => {
    const cleanTier = String(newCategoryDraft.tier || '').trim();
    const parsedHarga =
      newCategoryDraft.harga === '' ? 0 : Number(newCategoryDraft.harga);
    const parsedKuota =
      newCategoryDraft.kuota === '' ? 0 : Number(newCategoryDraft.kuota);

    if (!cleanTier) {
      setFeedback({ type: 'error', message: 'Nama kategori tiket wajib diisi.' });
      return;
    }
    if (Number.isNaN(parsedHarga) || parsedHarga < 0) {
      setFeedback({ type: 'error', message: 'Harga tiket tidak boleh bernilai negatif.' });
      return;
    }
    if (Number.isNaN(parsedKuota) || parsedKuota < 0) {
      setFeedback({ type: 'error', message: 'Kuota tiket tidak boleh bernilai negatif.' });
      return;
    }

    setIsSavingNewCategory(true);
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEventId,
          tier: cleanTier,
          harga: parsedHarga,
          total_kuota: parsedKuota,
          sisa_kuota: parsedKuota,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const createdTier = json.data || {
          id: Date.now(),
          event_id: selectedEventId,
          tier: cleanTier,
          harga: parsedHarga,
          total_kuota: parsedKuota,
          sisa_kuota: parsedKuota,
        };
        setTickets((prev) => [
          ...prev,
          {
            ...createdTier,
            total_kuota:
              createdTier.total_kuota !== undefined
                ? Number(createdTier.total_kuota)
                : parsedKuota,
          },
        ]);
        setIsAddingCategory(false);
        setNewCategoryDraft({ tier: '', harga: '', kuota: '' });
        setFeedback({
          type: 'success',
          message: `Kategori tiket ${cleanTier} berhasil ditambahkan.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal menambahkan kategori tiket.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal terhubung ke server tiket.' });
    } finally {
      setIsSavingNewCategory(false);
    }
  };

  const handleCreateAddon = async (e) => {
    e.preventDefault();
    const cleanName = String(newAddon.nama_item || '').trim();
    const parsedHarga = Number(newAddon.harga);
    const parsedStok = Number(newAddon.stok);

    if (!cleanName || newAddon.harga === '' || newAddon.stok === '') {
      setFeedback({ type: 'error', message: 'Lengkapi nama produk, harga, dan stok awal.' });
      return;
    }
    if (Number.isNaN(parsedHarga) || parsedHarga < 0) {
      setFeedback({ type: 'error', message: 'Harga produk tidak boleh bernilai negatif.' });
      return;
    }
    if (Number.isNaN(parsedStok) || parsedStok < 0) {
      setFeedback({ type: 'error', message: 'Stok produk tidak boleh bernilai negatif.' });
      return;
    }

    setIsSubmittingAddon(true);
    try {
      const res = await fetch('/api/addons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEventId,
          nama_item: cleanName,
          harga: parsedHarga,
          stok: parsedStok,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setAddons((prev) => [
          ...prev,
          json.data || {
            id: Date.now(),
            event_id: selectedEventId,
            nama_item: cleanName,
            harga: parsedHarga,
            stok: parsedStok,
          },
        ]);
        setNewAddon({ nama_item: '', harga: '', stok: '' });
        setFeedback({
          type: 'success',
          message: `Produk add-on baru berhasil ditambahkan ke ${selectedEventName}.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal menambah produk add-on.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal menghubungi server add-on.' });
    } finally {
      setIsSubmittingAddon(false);
    }
  };

  const handleStartInlineAddonEdit = (addon) => {
    setEditingAddonId(addon.id);
    setEditAddonDraft({
      nama_item: addon.nama_item,
      harga: String(addon.harga),
      stok: String(addon.stok),
    });
  };

  const handleCancelInlineAddonEdit = () => {
    setEditingAddonId(null);
  };

  const handleSaveInlineAddonEdit = async (addonId) => {
    const cleanName = String(editAddonDraft.nama_item || '').trim();
    const parsedHarga = Number(editAddonDraft.harga);
    const parsedStok = Number(editAddonDraft.stok);

    if (!cleanName) {
      setFeedback({ type: 'error', message: 'Nama produk add-on wajib diisi.' });
      return;
    }
    if (Number.isNaN(parsedHarga) || parsedHarga < 0) {
      setFeedback({ type: 'error', message: 'Harga produk tidak boleh bernilai negatif.' });
      return;
    }
    if (Number.isNaN(parsedStok) || parsedStok < 0) {
      setFeedback({ type: 'error', message: 'Stok produk tidak boleh bernilai negatif.' });
      return;
    }

    setIsSavingAddonRow(true);
    try {
      const res = await fetch('/api/addons', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: addonId,
          nama_item: cleanName,
          harga: parsedHarga,
          stok: parsedStok,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const updatedItem = json.data || {
          id: addonId,
          nama_item: cleanName,
          harga: parsedHarga,
          stok: parsedStok,
        };
        setAddons((prev) =>
          prev.map((item) =>
            item.id === addonId ? { ...item, ...updatedItem } : item
          )
        );
        setEditingAddonId(null);
        setFeedback({
          type: 'success',
          message: `Produk ${cleanName} berhasil diperbarui.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal memperbarui produk add-on.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal menghubungi server add-on.' });
    } finally {
      setIsSavingAddonRow(false);
    }
  };

  const handleDeleteAddon = async (addon) => {
    try {
      const res = await fetch(`/api/addons?id=${encodeURIComponent(addon.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setAddons((prev) => prev.filter((item) => item.id !== addon.id));
        if (editingAddonId === addon.id) {
          setEditingAddonId(null);
        }
        setFeedback({ type: 'success', message: `Produk ${addon.nama_item} berhasil dihapus.` });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal menghapus produk add-on.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal menghubungi server add-on.' });
    }
  };

  const handleCreatePromo = async (e) => {
    e.preventDefault();
    const targetCode = String(newPromo.kode_promo || '').trim().toUpperCase();
    const parsedPotongan = Number(newPromo.nominal_potongan);
    const parsedMinTransaksi =
      newPromo.min_transaksi === '' ? 0 : Number(newPromo.min_transaksi);
    const parsedKuota = Number(newPromo.kuota_promo);
    const parsedExpiry = parseDateFlexible(newPromo.tanggal_kadaluarsa);

    if (
      !targetCode ||
      newPromo.nominal_potongan === '' ||
      newPromo.kuota_promo === ''
    ) {
      setFeedback({ type: 'error', message: 'Lengkapi kode promo, nominal potongan, dan kuota.' });
      return;
    }
    if (Number.isNaN(parsedPotongan) || parsedPotongan < 0) {
      setFeedback({ type: 'error', message: 'Nominal potongan promo tidak boleh negatif.' });
      return;
    }
    if (Number.isNaN(parsedMinTransaksi) || parsedMinTransaksi < 0) {
      setFeedback({ type: 'error', message: 'Minimal transaksi promo tidak boleh negatif.' });
      return;
    }
    if (Number.isNaN(parsedKuota) || parsedKuota <= 0) {
      setFeedback({ type: 'error', message: 'Kuota promo baru harus lebih dari 0.' });
      return;
    }
    if (!parsedExpiry) {
      setFeedback({ type: 'error', message: 'Format tanggal berakhir harus valid (DD/MM/YYYY).' });
      return;
    }

    const expiryIso = toIsoDateString(newPromo.tanggal_kadaluarsa);
    setIsSubmittingPromo(true);
    try {
      const res = await fetch('/api/promos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEventId,
          kode_promo: targetCode,
          nominal_potongan: parsedPotongan,
          min_transaksi: parsedMinTransaksi,
          kuota_promo: parsedKuota,
          tanggal_kadaluarsa: expiryIso,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setPromos((prev) => [
          ...prev,
          json.data || {
            kode_promo: targetCode,
            event_id: selectedEventId,
            nominal_potongan: parsedPotongan,
            min_transaksi: parsedMinTransaksi,
            kuota_promo: parsedKuota,
            tanggal_kadaluarsa: expiryIso,
          },
        ]);
        setNewPromo({
          kode_promo: '',
          nominal_potongan: '',
          min_transaksi: '',
          kuota_promo: '',
          tanggal_kadaluarsa: toDisplayDateDMY(CURRENT_EVENT_DATE),
        });
        setFeedback({
          type: 'success',
          message: `Kode promo ${targetCode} berhasil ditambahkan ke ${selectedEventName}.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal menyimpan kode promo.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal menghubungi server promo.' });
    } finally {
      setIsSubmittingPromo(false);
    }
  };

  const handleStartInlinePromoEdit = (promo) => {
    setEditingPromoCode(promo.kode_promo);
    setEditPromoDraft({
      kode_promo: promo.kode_promo,
      nominal_potongan: String(promo.nominal_potongan),
      min_transaksi: String(Number(promo.min_transaksi) || 0),
      kuota_promo: String(promo.kuota_promo),
      tanggal_kadaluarsa: toDisplayDateDMY(promo.tanggal_kadaluarsa || CURRENT_EVENT_DATE),
    });
  };

  const handleCancelInlinePromoEdit = () => {
    setEditingPromoCode(null);
  };

  const handleSaveInlinePromoEdit = async (originalCode) => {
    const nextCode = String(editPromoDraft.kode_promo || '').trim().toUpperCase();
    const parsedPotongan = Number(editPromoDraft.nominal_potongan);
    const parsedMinTransaksi =
      editPromoDraft.min_transaksi === '' ? 0 : Number(editPromoDraft.min_transaksi);
    const parsedKuota = Number(editPromoDraft.kuota_promo);
    const parsedExpiry = parseDateFlexible(editPromoDraft.tanggal_kadaluarsa);

    if (!nextCode) {
      setFeedback({ type: 'error', message: 'Kode promo wajib diisi.' });
      return;
    }
    if (Number.isNaN(parsedPotongan) || parsedPotongan < 0) {
      setFeedback({ type: 'error', message: 'Nominal potongan promo tidak boleh negatif.' });
      return;
    }
    if (Number.isNaN(parsedMinTransaksi) || parsedMinTransaksi < 0) {
      setFeedback({ type: 'error', message: 'Minimal transaksi promo tidak boleh negatif.' });
      return;
    }
    if (Number.isNaN(parsedKuota) || parsedKuota < 0) {
      setFeedback({ type: 'error', message: 'Kuota promo tidak boleh negatif.' });
      return;
    }
    if (!parsedExpiry) {
      setFeedback({ type: 'error', message: 'Format tanggal berakhir harus valid (DD/MM/YYYY).' });
      return;
    }

    const expiryIso = toIsoDateString(editPromoDraft.tanggal_kadaluarsa);
    setIsSavingPromoRow(true);
    try {
      const payload = {
        kode_promo: originalCode,
        ...(nextCode !== originalCode ? { new_kode_promo: nextCode } : {}),
        nominal_potongan: parsedPotongan,
        min_transaksi: parsedMinTransaksi,
        kuota_promo: parsedKuota,
        tanggal_kadaluarsa: expiryIso,
      };
      const res = await fetch('/api/promos', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const updatedPromo = json.data || {
          kode_promo: nextCode,
          nominal_potongan: parsedPotongan,
          min_transaksi: parsedMinTransaksi,
          kuota_promo: parsedKuota,
          tanggal_kadaluarsa: expiryIso,
        };
        setPromos((prev) =>
          prev.map((item) =>
            item.kode_promo === originalCode
              ? { ...item, ...updatedPromo, kode_promo: updatedPromo.kode_promo || nextCode }
              : item
          )
        );
        setEditingPromoCode(null);
        setFeedback({
          type: 'success',
          message: `Kode promo ${updatedPromo.kode_promo || nextCode} berhasil diperbarui.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal memperbarui kode promo.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal menghubungi server promo.' });
    } finally {
      setIsSavingPromoRow(false);
    }
  };

  const handleDeletePromo = async (promo) => {
    try {
      const res = await fetch(
        `/api/promos?kode=${encodeURIComponent(promo.kode_promo)}`,
        { method: 'DELETE' }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setPromos((prev) =>
          prev.filter((item) => item.kode_promo !== promo.kode_promo)
        );
        if (editingPromoCode === promo.kode_promo) {
          setEditingPromoCode(null);
        }
        setFeedback({ type: 'success', message: `Kode promo ${promo.kode_promo} berhasil dihapus.` });
      } else {
        setFeedback({
          type: 'error',
          message: json.message || 'Gagal menghapus kode promo.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal menghubungi server promo.' });
    }
  };

  const handleExportCsv = () => {
    const headers = ['No Invoice', 'Waktu', 'Pembeli', 'Metode', 'Total Bersih', 'Status'];
    const rows = recentTransactions.map((t) => [
      t.no_invoice,
      t.waktu_transaksi,
      t.nama_pemesan || '-',
      t.metode_pembayaran,
      t.total_bayar,
      t.status_transaksi,
    ]);
    const csvContent = [headers, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'laporan-penjualan-tiket.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxDailyRevenue = useMemo(() => {
    return Math.max(
      1250000,
      ...reportSummary.dailyRevenue.map((d) => Number(d.omzet) || 0)
    );
  }, [reportSummary.dailyRevenue]);

  const reportCategoryBreakdown = useMemo(() => {
    if (reportEventFilter !== 'all') {
      return reportTickets.map((t) => {
        const total =
          t.total_kuota !== undefined && t.total_kuota !== null
            ? Number(t.total_kuota)
            : Number(t.sisa_kuota);
        const sisa = Number(t.sisa_kuota) || 0;
        const sold = Math.max(0, total - sisa);
        const pct = total > 0 ? Math.min(100, Math.round((sold / total) * 100)) : 0;
        return {
          key: String(t.id),
          tier: t.tier,
          total,
          sold,
          pct,
        };
      });
    }

    const grouped = new Map();
    reportTickets.forEach((t) => {
      const key = String(t.tier || '').trim() || 'Lainnya';
      const total =
        t.total_kuota !== undefined && t.total_kuota !== null
          ? Number(t.total_kuota)
          : Number(t.sisa_kuota);
      const sisa = Number(t.sisa_kuota) || 0;
      const sold = Math.max(0, total - sisa);
      const existing = grouped.get(key) || { key, tier: key, total: 0, sold: 0 };
      existing.total += total;
      existing.sold += sold;
      grouped.set(key, existing);
    });

    return Array.from(grouped.values()).map((item) => ({
      ...item,
      pct: item.total > 0 ? Math.min(100, Math.round((item.sold / item.total) * 100)) : 0,
    }));
  }, [reportTickets, reportEventFilter]);

  const tabMeta = {
    events: { breadcrumb: 'Events' },
    addons: { breadcrumb: 'Katalog Add-on' },
    promos: { breadcrumb: 'Kode Promo' },
    reports: { breadcrumb: 'Laporan Penjualan' },
  };

  const navItems = [
    {
      key: 'events',
      label: 'Events',
      activeIcon: '/figma/a849a.svg',
      inactiveIcon: '/figma/27f3d.svg',
    },
    {
      key: 'addons',
      label: 'Katalog Add-on',
      activeIcon: '/figma/e609e.svg',
      inactiveIcon: '/figma/adbfb.svg',
    },
    {
      key: 'promos',
      label: 'Kode Promo',
      activeIcon: '/figma/ec4da.svg',
      inactiveIcon: '/figma/aeefb.svg',
    },
    {
      key: 'reports',
      label: 'Laporan Penjualan',
      activeIcon: '/figma/b6215.svg',
      inactiveIcon: '/figma/d4bf5.svg',
    },
  ];

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#09090b] flex flex-col md:flex-row">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden md:flex md:sticky md:top-0 md:h-screen w-[240px] shrink-0 bg-[#f8fafc] border-r border-[#d4d4d4] flex-col justify-between px-6 py-10 overflow-y-auto">
        <div className="space-y-10">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-[28px] font-bold text-black leading-none">
              Tiket.
            </Link>
            <span className="px-2.5 py-0.5 rounded-[4px] bg-[#f3e8ff] text-[#9810fa] text-xs font-semibold">
              Admin
            </span>
          </div>

          <nav aria-label="Navigasi Admin" className="space-y-4">
            {navItems.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.key);
                    if (item.key === 'reports') {
                      loadReportData(reportEventFilter);
                    }
                  }}
                  className={`w-full flex items-center gap-3 py-2 text-left text-base transition-colors cursor-pointer ${
                    isActive
                      ? 'font-semibold text-[#09090b]'
                      : 'font-normal text-[#71717b] hover:text-[#09090b]'
                  }`}
                >
                  <img
                    src={isActive ? item.activeIcon : item.inactiveIcon}
                    alt=""
                    aria-hidden="true"
                    className="size-6 shrink-0"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <Link
          href="/login"
          onClick={() => {
            fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
          }}
          className="inline-flex items-center gap-3 py-2 text-base text-[#71717b] hover:text-[#09090b] transition-colors"
        >
          <img
            src="/figma/66286.svg"
            alt=""
            aria-hidden="true"
            className="size-6 shrink-0"
          />
          <span>Log out</span>
        </Link>
      </aside>

      {/* Right Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 sm:h-[80px] bg-[#f8fafc] border-b border-[#d4d4d4] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden min-h-[44px] px-3 rounded-[8px] border border-[#d4d4d8] text-sm font-medium bg-white cursor-pointer"
            >
              {mobileMenuOpen ? 'Tutup' : 'Menu'}
            </button>
            <div className="flex items-center gap-2 text-sm sm:text-base">
              <span className="font-medium text-[#71717b]">Admin</span>
              <span className="text-[#71717b]">/</span>
              <h1 className="font-semibold text-[#09090b]">
                {tabMeta[activeTab].breadcrumb}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <img
              src="/figma/33b80.svg"
              alt="Notifikasi"
              className="size-6 shrink-0"
            />
            <div className="hidden sm:flex items-center gap-2 text-base">
              <span className="text-[#71717b]">Logged in as</span>
              <span className="font-medium text-black">ADMIN 1</span>
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-[#d4d4d4] p-4 flex flex-col gap-2">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setMobileMenuOpen(false);
                  if (item.key === 'reports') {
                    loadReportData(reportEventFilter);
                  }
                }}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] rounded-[8px] text-sm font-medium ${
                  activeTab === item.key
                    ? 'bg-[#faf5ff] text-[#09090b]'
                    : 'text-[#52525c]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <Link
              href="/login"
              className="w-full text-left px-3 py-2.5 min-h-[44px] rounded-[8px] text-sm font-medium text-red-600"
            >
              Log out
            </Link>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 sm:p-8 space-y-5 max-w-[1200px] w-full mx-auto">
          {/* Feedback Toast */}
          {feedback.message && (
            <div
              role="status"
              className={`px-4 py-3 rounded-[8px] text-sm font-medium border ${
                feedback.type === 'success'
                  ? 'bg-[#dcfce7] border-emerald-300 text-[#15803d]'
                  : 'bg-[#ffe2e2] border-red-300 text-[#b91c1c]'
              }`}
            >
              {feedback.message}
            </div>
          )}

          {/* Event Selector Row */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2 bg-white border border-[#e4e4e7] rounded-[8px] px-3.5 py-2.5 shadow-2xs">
              <img
                src="/figma/5e72a.svg"
                alt=""
                aria-hidden="true"
                className="size-5 shrink-0"
              />
              <label htmlFor="event-selector" className="sr-only">
                Pilih Acara
              </label>
              <select
                id="event-selector"
                value={activeTab === 'reports' ? reportEventFilter : String(selectedEventId)}
                onChange={(e) => {
                  if (activeTab === 'reports') {
                    handleReportEventFilterChange(e.target.value);
                  } else {
                    handleSelectEventChange(e.target.value);
                  }
                }}
                className="text-sm font-medium text-[#18181b] bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9810fa] rounded cursor-pointer pr-2"
              >
                {activeTab === 'reports' && (
                  <option value="all">Semua acara</option>
                )}
                {events.map((ev) => (
                  <option key={ev.id} value={String(ev.id)}>
                    {ev.namaAcara}
                  </option>
                ))}
              </select>
            </div>

            {(activeTab === 'events' || activeTab === 'reports') && (
              <button
                type="button"
                onClick={handleStartCreateEvent}
                className="min-h-[42px] px-4 py-2 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] inline-flex items-center gap-1.5 text-sm font-medium text-[#18181b] cursor-pointer"
              >
                <img
                  src="/figma/cdc39.svg"
                  alt=""
                  aria-hidden="true"
                  className="size-4"
                />
                <span>Tambah Acara</span>
              </button>
            )}
          </div>

          {/* ================================================================ */}
          {/* TAB 1: EVENTS (Figma 264:5273) */}
          {/* ================================================================ */}
          {activeTab === 'events' && (
            <div className="space-y-5">
              {/* 3 Metric Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    title: 'Total Kuota',
                    value: ticketStats.totalKuota,
                    icon: '/figma/f2484.svg',
                    rows: ticketStats.totalRows,
                  },
                  {
                    title: 'Sisa Kuota',
                    value: ticketStats.sisaKuota,
                    icon: '/figma/6740f.svg',
                    rows: ticketStats.sisaRows,
                  },
                  {
                    title: 'Tiket Terjual',
                    value: ticketStats.terjual,
                    icon: '/figma/f28e1.svg',
                    rows: ticketStats.terjualRows,
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <img
                        src={card.icon}
                        alt=""
                        aria-hidden="true"
                        className="size-5 shrink-0"
                      />
                      <span className="text-base font-semibold text-[#09090b]">
                        {card.title}
                      </span>
                    </div>
                    <p className="text-[28px] font-bold text-[#09090b] tabular-nums">
                      {card.value}
                    </p>
                    <div className="flex gap-1 h-1.5 w-full overflow-hidden rounded-full bg-[#f4f4f5]">
                      {card.rows.map((r) =>
                        r.pctNum > 0 ? (
                          <div
                            key={r.label}
                            style={{ width: `${r.pctNum}%` }}
                            className={`${r.color} rounded-full`}
                          />
                        ) : null
                      )}
                    </div>
                    <div className="space-y-1.5 text-xs">
                      {card.rows.map((r) => (
                        <div
                          key={r.label}
                          className="flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2 text-[#52525c]">
                            <span className={`size-2.5 rounded-[2px] ${r.color}`} />
                            <span>{r.label}</span>
                          </div>
                          <span className="font-semibold text-[#09090b]">{r.pct}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Split: Kategori Tiket & Kuota (left) + Detail Acara (right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Table Card */}
                <section className="lg:col-span-8 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <img
                        src="/figma/99871.svg"
                        alt=""
                        aria-hidden="true"
                        className="size-5 shrink-0"
                      />
                      <h2 className="text-lg font-semibold text-[#09090b]">
                        Kategori Tiket &amp; Kuota
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={handleStartAddCategory}
                      disabled={isCreatingEvent}
                      className="px-3.5 py-2 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] inline-flex items-center gap-1 text-xs font-medium text-[#18181b] disabled:opacity-50 cursor-pointer"
                    >
                      <img
                        src="/figma/cdc39.svg"
                        alt=""
                        aria-hidden="true"
                        className="size-3.5"
                      />
                      <span>Tambah Kategori</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto -mx-2 px-2 py-1">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="text-xs text-[#52525c] border-b border-[#f4f4f5]">
                          <th className="py-2 pr-3 font-medium">Kategori</th>
                          <th className="py-2 pr-3 font-medium">Harga</th>
                          <th className="py-2 pr-3 font-medium">Kuota</th>
                          <th className="py-2 pr-3 font-medium">Terjual</th>
                          <th className="py-2 pr-3 font-medium">Sisa</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 font-medium text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f4f4f5]">
                        {tickets.map((t) => {
                          const total =
                            t.total_kuota !== undefined && t.total_kuota !== null
                              ? Number(t.total_kuota)
                              : Number(t.sisa_kuota);
                          const sisa = Number(t.sisa_kuota) || 0;
                          const terjual = Math.max(0, total - sisa);
                          const isSoldOut = sisa <= 0;
                          const isRowEditing = editingTicketId === t.id;

                          if (isRowEditing) {
                            const draftSisa = Math.max(
                              0,
                              (Number(editTicketDraft.total_kuota) || 0) - editTicketDraft.terjual
                            );
                            const handleInlineKeyDown = (e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveInlineTicketEdit(t.id);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                handleCancelInlineTicketEdit();
                              }
                            };

                            return (
                              <tr key={t.id} className="bg-[#faf5ff]/70">
                                <td className="py-2.5 pl-1.5 pr-2.5">
                                  <input
                                    type="text"
                                    aria-label="Edit nama kategori"
                                    value={editTicketDraft.tier}
                                    onChange={(e) =>
                                      setEditTicketDraft((prev) => ({
                                        ...prev,
                                        tier: e.target.value,
                                      }))
                                    }
                                    onKeyDown={handleInlineKeyDown}
                                    className="w-full min-w-[100px] px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                  />
                                </td>
                                <td className="py-2.5 pr-2.5">
                                  <input
                                    type="number"
                                    min="0"
                                    aria-label="Edit harga tiket"
                                    value={editTicketDraft.harga}
                                    onChange={(e) =>
                                      setEditTicketDraft((prev) => ({
                                        ...prev,
                                        harga: e.target.value,
                                      }))
                                    }
                                    onKeyDown={handleInlineKeyDown}
                                    className="w-28 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                  />
                                </td>
                                <td className="py-2.5 pr-2.5">
                                  <input
                                    type="number"
                                    min={editTicketDraft.terjual}
                                    aria-label="Edit kuota tiket"
                                    value={editTicketDraft.total_kuota}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const num = Number(val) || 0;
                                      setEditTicketDraft((prev) => ({
                                        ...prev,
                                        total_kuota: val,
                                        sisa_kuota: Math.max(0, num - prev.terjual),
                                      }));
                                    }}
                                    onKeyDown={handleInlineKeyDown}
                                    className="w-20 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                  />
                                </td>
                                <td className="py-2.5 pr-3 text-[#52525c]">
                                  {editTicketDraft.terjual}
                                </td>
                                <td className="py-2.5 pr-3 text-[#52525c]">{draftSisa}</td>
                                <td className="py-2.5 pr-3">
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium ${
                                      draftSisa <= 0
                                        ? 'bg-[#e4e4e7] text-[#3f3f47]'
                                        : 'bg-[#dcfce7] text-[#15803d]'
                                    }`}
                                  >
                                    {draftSisa <= 0 ? 'Sold Out' : 'Aktif'}
                                  </span>
                                </td>
                                <td className="py-2.5 pr-1.5 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isSavingTicketRow}
                                      onClick={() => handleSaveInlineTicketEdit(t.id)}
                                      aria-label={`Simpan ${t.tier}`}
                                      className="px-2.5 py-1 rounded-[6px] bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] text-xs font-medium text-[#09090b] disabled:opacity-50 cursor-pointer"
                                    >
                                      {isSavingTicketRow ? '...' : 'Simpan'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={handleCancelInlineTicketEdit}
                                      aria-label={`Batal ubah ${t.tier}`}
                                      className="px-2 py-1 rounded-[6px] bg-white hover:bg-zinc-50 border border-[#d4d4d8] text-xs font-medium text-[#52525c] cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <tr key={t.id} className="hover:bg-zinc-50">
                              <td className="py-3 pr-3 font-medium text-[#09090b]">
                                {t.tier}
                              </td>
                              <td className="py-3 pr-3 font-medium text-[#18181b]">
                                Rp {formatAngka(t.harga)}
                              </td>
                              <td className="py-3 pr-3 text-[#52525c]">{total}</td>
                              <td className="py-3 pr-3 text-[#52525c]">{terjual}</td>
                              <td className="py-3 pr-3 text-[#52525c]">{sisa}</td>
                              <td className="py-3 pr-3">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium ${
                                    isSoldOut
                                      ? 'bg-[#e4e4e7] text-[#3f3f47]'
                                      : 'bg-[#dcfce7] text-[#15803d]'
                                  }`}
                                >
                                  {isSoldOut ? 'Sold Out' : 'Aktif'}
                                </span>
                              </td>
                              <td className="py-3 text-right">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleStartInlineTicketEdit(t)}
                                    aria-label={`Ubah ${t.tier}`}
                                    className="p-1 rounded hover:bg-purple-50 cursor-pointer"
                                  >
                                    <img
                                      src="/figma/f5f0e.svg"
                                      alt=""
                                      aria-hidden="true"
                                      className="size-4"
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTicketCategory(t)}
                                    aria-label={`Hapus ${t.tier}`}
                                    className="p-1 rounded hover:bg-red-50 cursor-pointer"
                                  >
                                    <img
                                      src="/figma/0267e.svg"
                                      alt=""
                                      aria-hidden="true"
                                      className="size-4"
                                    />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        {/* Baris kotak input kosong untuk + Tambah Kategori tepat di bawah jenis tiket paling bawah */}
                        {isAddingCategory && (
                          <tr className="bg-[#faf5ff]/50">
                            <td className="py-2.5 pl-1.5 pr-2.5">
                              <input
                                ref={newCategoryInputRef}
                                id="new-category-tier"
                                type="text"
                                aria-label="Nama kategori baru"
                                placeholder="Nama kategori..."
                                value={newCategoryDraft.tier}
                                onChange={(e) =>
                                  setNewCategoryDraft((prev) => ({
                                    ...prev,
                                    tier: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveNewCategory();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancelAddCategory();
                                  }
                                }}
                                className="w-full min-w-[110px] px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#a1a1aa]"
                              />
                            </td>
                            <td className="py-2.5 pr-2.5">
                              <input
                                type="number"
                                min="0"
                                aria-label="Harga kategori baru"
                                placeholder="Harga (Rp)"
                                value={newCategoryDraft.harga}
                                onChange={(e) =>
                                  setNewCategoryDraft((prev) => ({
                                    ...prev,
                                    harga: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveNewCategory();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancelAddCategory();
                                  }
                                }}
                                className="w-28 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#a1a1aa]"
                              />
                            </td>
                            <td className="py-2.5 pr-2.5">
                              <input
                                type="number"
                                min="0"
                                aria-label="Kuota kategori baru"
                                placeholder="Kuota"
                                value={newCategoryDraft.kuota}
                                onChange={(e) =>
                                  setNewCategoryDraft((prev) => ({
                                    ...prev,
                                    kuota: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveNewCategory();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancelAddCategory();
                                  }
                                }}
                                className="w-20 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#a1a1aa]"
                              />
                            </td>
                            <td className="py-2.5 pr-3 text-[#52525c]">0</td>
                            <td className="py-2.5 pr-3 text-[#52525c]">
                              {Math.max(0, Number(newCategoryDraft.kuota) || 0)}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium bg-[#f3e8ff] text-[#9810fa]">
                                Baru
                              </span>
                            </td>
                            <td className="py-2.5 pr-1.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isSavingNewCategory}
                                  onClick={handleSaveNewCategory}
                                  aria-label="Simpan kategori baru"
                                  className="px-2.5 py-1 rounded-[6px] bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] text-xs font-medium text-[#09090b] disabled:opacity-50 cursor-pointer"
                                >
                                  {isSavingNewCategory ? '...' : 'Simpan'}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCancelAddCategory}
                                  aria-label="Batal tambah kategori"
                                  className="px-2 py-1 rounded-[6px] bg-white hover:bg-zinc-50 border border-[#d4d4d8] text-xs font-medium text-[#52525c] cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Right Detail Acara Form (Khusus Metadata Acara, tanpa Harga/Kuota Tiket) */}
                <form
                  onSubmit={handleSaveEventDetails}
                  className="lg:col-span-4 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <img
                        src="/figma/60326.svg"
                        alt=""
                        aria-hidden="true"
                        className="size-5"
                      />
                      <h2 className="text-lg font-semibold text-[#09090b]">
                        {isCreatingEvent ? 'Tambah Acara Baru' : 'Detail Acara'}
                      </h2>
                    </div>

                    {!isCreatingEvent && (
                      <div ref={eventMenuRef} className="relative">
                        <button
                          type="button"
                          aria-label="Opsi acara"
                          aria-haspopup="menu"
                          aria-expanded={eventMenuOpen}
                          onClick={() => setEventMenuOpen((prev) => !prev)}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-[8px] border border-transparent hover:border-[#e4e4e7] hover:bg-[#f4f4f5] text-[#52525c] hover:text-[#09090b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] cursor-pointer"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                            className="size-5"
                          >
                            <path d="M10 3a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM10 8.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM11.5 15.5a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0Z" />
                          </svg>
                        </button>

                        {eventMenuOpen && (
                          <div
                            role="menu"
                            aria-label="Menu opsi acara"
                            className="absolute right-0 mt-1.5 w-48 rounded-[8px] bg-white border border-[#e4e4e7] shadow-md py-1 z-20"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              disabled={events.length <= 1}
                              onClick={handleOpenDeleteEventModal}
                              className="w-full px-3.5 py-2.5 min-h-[40px] text-left text-sm font-medium text-[#b91c1c] hover:bg-[#fef2f2] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-between gap-2"
                            >
                              <span>Hapus Acara</span>
                            </button>
                            {events.length <= 1 && (
                              <p className="px-3.5 pb-2 pt-0.5 text-[11px] text-[#71717b]">
                                Minimal 1 acara harus tersimpan.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 text-sm">
                    <div>
                      <label htmlFor="nama-acara" className="block text-xs text-[#52525c] mb-1">
                        Nama Acara
                      </label>
                      <input
                        ref={eventNameInputRef}
                        id="nama-acara"
                        type="text"
                        disabled={!isEditingEvent}
                        placeholder="Contoh: Stand-Up Night Purwokerto Vol. 2"
                        value={eventDetails.namaAcara}
                        onChange={(e) =>
                          setEventDetails((prev) => ({
                            ...prev,
                            namaAcara: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#d4d4d8] bg-[#e4e4e7]/60 disabled:text-[#52525c] enabled:bg-white text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:ring-1 focus:ring-[#9810fa] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="tanggal-acara" className="block text-xs text-[#52525c] mb-1">
                        Tanggal acara
                      </label>
                      <CalendarDateInput
                        id="tanggal-acara"
                        disabled={!isEditingEvent}
                        onBeforeOpen={() => setIsEditingEvent(true)}
                        value={eventDetails.tanggalAcara}
                        onChange={(val) =>
                          setEventDetails((prev) => ({
                            ...prev,
                            tanggalAcara: val,
                          }))
                        }
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="jam-mulai" className="block text-xs text-[#52525c] mb-1">
                          Jam Mulai
                        </label>
                        <input
                          id="jam-mulai"
                          type="text"
                          disabled={!isEditingEvent}
                          placeholder="19.00"
                          value={eventDetails.jamMulai}
                          onChange={(e) =>
                            setEventDetails((prev) => ({
                              ...prev,
                              jamMulai: e.target.value,
                            }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#d4d4d8] bg-[#e4e4e7]/60 enabled:bg-white text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:ring-1 focus:ring-[#9810fa] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="lokasi-acara" className="block text-xs text-[#52525c] mb-1">
                          Lokasi
                        </label>
                        <input
                          id="lokasi-acara"
                          type="text"
                          disabled={!isEditingEvent}
                          placeholder="Contoh: Purwokerto"
                          value={eventDetails.lokasi}
                          onChange={(e) =>
                            setEventDetails((prev) => ({
                              ...prev,
                              lokasi: e.target.value,
                            }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#d4d4d8] bg-[#e4e4e7]/60 enabled:bg-white text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:ring-1 focus:ring-[#9810fa] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs text-[#52525c] mb-1">
                        Banner <span className="text-red-600">*</span>
                      </span>
                      <input
                        ref={bannerFileInputRef}
                        id="event-banner-upload"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        aria-label="Unggah banner acara"
                        onChange={handleBannerFileChange}
                        className="sr-only"
                      />
                      <div
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border ${
                          !String(eventDetails.bannerName || '').trim()
                            ? 'border-amber-300 bg-[#fffbeb]'
                            : 'border-[#d4d4d8] bg-[#e4e4e7]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src="/figma/d6b55.svg"
                            alt=""
                            aria-hidden="true"
                            className="size-4 shrink-0"
                          />
                          <span className="text-xs text-[#52525c] truncate">
                            {formatBannerDisplayName(eventDetails.bannerName)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={uploadingBanner || deletingBanner}
                            onClick={() => {
                              if (!isCreatingEvent && !isEditingEvent) {
                                setIsEditingEvent(true);
                              }
                              bannerFileInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded-[6px] bg-white hover:bg-zinc-50 border border-[#d4d4d8] text-xs font-medium text-[#18181b] shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <img
                              src="/figma/698f2.svg"
                              alt=""
                              aria-hidden="true"
                              className="size-3.5"
                            />
                            <span>
                              {uploadingBanner
                                ? 'Mengunggah...'
                                : String(eventDetails.bannerName || '').trim()
                                ? 'Ganti'
                                : 'Upload'}
                            </span>
                          </button>
                          {String(eventDetails.bannerName || '').trim() && (
                            <button
                              type="button"
                              aria-label="Hapus gambar banner"
                              disabled={uploadingBanner || deletingBanner}
                              onClick={handleRemoveBanner}
                              className="inline-flex items-center justify-center min-h-[32px] px-2.5 py-1 rounded-[6px] bg-[#fef2f2] hover:bg-[#fee2e2] border border-[#fca5a5] text-xs font-medium text-[#b91c1c] shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              {deletingBanner ? '...' : 'Hapus'}
                            </button>
                          )}
                        </div>
                      </div>
                      {resolveBannerUrl(eventDetails.bannerName) && (
                        <div className="mt-2 rounded-[8px] overflow-hidden border border-[#e4e4e7] bg-[#f4f4f5] aspect-[16/6]">
                          <img
                            src={resolveBannerUrl(eventDetails.bannerName)}
                            alt={`Pratinjau banner ${eventDetails.namaAcara || 'acara'}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs font-medium text-[#18181b]">
                        Acara aktif
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={eventDetails.isEventActive}
                        onClick={() =>
                          setEventDetails((prev) => ({
                            ...prev,
                            isEventActive: !prev.isEventActive,
                          }))
                        }
                        className={`w-12 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                          eventDetails.isEventActive
                            ? 'bg-[#3b82f6] flex justify-end'
                            : 'bg-[#d4d4d8] flex justify-start'
                        }`}
                      >
                        <span className="size-5 rounded-full bg-white shadow-xs block" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingEvent || isCreatingEvent) {
                          handleCancelEventEdit();
                        } else {
                          setIsEditingEvent(true);
                        }
                      }}
                      className="min-h-[44px] px-4 py-2 bg-white hover:bg-zinc-50 border border-[#e4e4e7] rounded-[8px] inline-flex items-center justify-center gap-1.5 text-sm font-medium text-[#18181b] cursor-pointer"
                    >
                      <img
                        src="/figma/1531b.svg"
                        alt=""
                        aria-hidden="true"
                        className="size-4"
                      />
                      <span>{isEditingEvent || isCreatingEvent ? 'Batal' : 'Edit'}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingEvent}
                      className="min-h-[44px] px-4 py-2 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] inline-flex items-center justify-center gap-1.5 text-sm font-medium text-[#09090b] disabled:opacity-50 cursor-pointer"
                    >
                      <img
                        src="/figma/264f8.svg"
                        alt=""
                        aria-hidden="true"
                        className="size-4"
                      />
                      <span>{isSubmittingEvent ? 'Menyimpan...' : 'Simpan'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 2: KATALOG ADD-ON (Figma 266:6484) */}
          {/* ================================================================ */}
          {activeTab === 'addons' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Table */}
              <section className="lg:col-span-8 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/figma/99871.svg"
                      alt=""
                      aria-hidden="true"
                      className="size-5 shrink-0"
                    />
                    <h2 className="text-lg font-semibold text-[#09090b]">
                      Katalog Produk Add-on
                    </h2>
                  </div>
                  <input
                    type="text"
                    value={addonSearch}
                    onChange={(e) => setAddonSearch(e.target.value)}
                    placeholder="Cari nama produk add-on..."
                    className="px-3 py-1.5 bg-[#f4f4f5] border border-[#e4e4e7] rounded-[8px] text-xs text-[#09090b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                  />
                </div>

                <div className="overflow-x-auto -mx-2 px-2 py-1">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-xs text-[#52525c] border-b border-[#f4f4f5]">
                        <th className="py-2 pr-3 font-medium">Nama Produk</th>
                        <th className="py-2 pr-3 font-medium">Harga</th>
                        <th className="py-2 pr-3 font-medium">Stok</th>
                        <th className="py-2 pr-3 font-medium">Terjual</th>
                        <th className="py-2 pr-3 font-medium">Sisa</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 font-medium text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f4f4f5]">
                      {filteredAddons.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-xs text-[#71717b]">
                            {addons.length === 0
                              ? 'Belum ada produk add-on untuk acara ini.'
                              : 'Tidak ada produk yang cocok dengan pencarian.'}
                          </td>
                        </tr>
                      ) : filteredAddons.map((a) => {
                        const stok = Number(a.stok);
                        const isAvailable = stok > 0;
                        const isRowEditing = editingAddonId === a.id;

                        if (isRowEditing) {
                          const draftStok = Math.max(0, Number(editAddonDraft.stok) || 0);
                          const handleInlineAddonKeyDown = (e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveInlineAddonEdit(a.id);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              handleCancelInlineAddonEdit();
                            }
                          };

                          return (
                            <tr key={a.id} className="bg-[#faf5ff]/70">
                              <td className="py-2.5 pl-1.5 pr-2.5">
                                <input
                                  type="text"
                                  aria-label="Edit nama produk add-on"
                                  value={editAddonDraft.nama_item}
                                  onChange={(e) =>
                                    setEditAddonDraft((prev) => ({
                                      ...prev,
                                      nama_item: e.target.value,
                                    }))
                                  }
                                  onKeyDown={handleInlineAddonKeyDown}
                                  className="w-full min-w-[140px] px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                />
                              </td>
                              <td className="py-2.5 pr-2.5">
                                <input
                                  type="number"
                                  min="0"
                                  aria-label="Edit harga produk add-on"
                                  value={editAddonDraft.harga}
                                  onChange={(e) =>
                                    setEditAddonDraft((prev) => ({
                                      ...prev,
                                      harga: e.target.value,
                                    }))
                                  }
                                  onKeyDown={handleInlineAddonKeyDown}
                                  className="w-24 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                />
                              </td>
                              <td className="py-2.5 pr-2.5">
                                <input
                                  type="number"
                                  min="0"
                                  aria-label="Edit stok produk add-on"
                                  value={editAddonDraft.stok}
                                  onChange={(e) =>
                                    setEditAddonDraft((prev) => ({
                                      ...prev,
                                      stok: e.target.value,
                                    }))
                                  }
                                  onKeyDown={handleInlineAddonKeyDown}
                                  className="w-20 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                />
                              </td>
                              <td className="py-2.5 pr-3 text-[#52525c]">0</td>
                              <td className="py-2.5 pr-3 text-[#52525c]">{draftStok}</td>
                              <td className="py-2.5 pr-3">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium ${
                                    draftStok > 0
                                      ? 'bg-[#dcfce7] text-[#15803d]'
                                      : 'bg-[#e4e4e7] text-[#3f3f47]'
                                  }`}
                                >
                                  {draftStok > 0 ? 'Available' : 'Habis'}
                                </span>
                              </td>
                              <td className="py-2.5 pr-1.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isSavingAddonRow}
                                    onClick={() => handleSaveInlineAddonEdit(a.id)}
                                    aria-label={`Simpan ${a.nama_item}`}
                                    className="px-2.5 py-1 rounded-[6px] bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] text-xs font-medium text-[#09090b] disabled:opacity-50 cursor-pointer"
                                  >
                                    {isSavingAddonRow ? '...' : 'Simpan'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleCancelInlineAddonEdit}
                                    aria-label={`Batal ubah ${a.nama_item}`}
                                    className="px-2 py-1 rounded-[6px] bg-white hover:bg-zinc-50 border border-[#d4d4d8] text-xs font-medium text-[#52525c] cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={a.id} className="hover:bg-zinc-50">
                            <td className="py-3 pr-3 font-medium text-[#09090b]">
                              {a.nama_item}
                            </td>
                            <td className="py-3 pr-3 font-medium text-[#18181b]">
                              Rp {formatAngka(a.harga)}
                            </td>
                            <td className="py-3 pr-3 text-[#52525c]">{stok}</td>
                            <td className="py-3 pr-3 text-[#52525c]">0</td>
                            <td className="py-3 pr-3 text-[#52525c]">{stok}</td>
                            <td className="py-3 pr-3">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium ${
                                  isAvailable
                                    ? 'bg-[#dcfce7] text-[#15803d]'
                                    : 'bg-[#e4e4e7] text-[#3f3f47]'
                                }`}
                              >
                                {isAvailable ? 'Available' : 'Habis'}
                              </span>
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleStartInlineAddonEdit(a)}
                                  aria-label={`Edit ${a.nama_item}`}
                                  className="p-1 rounded hover:bg-purple-50 cursor-pointer"
                                >
                                  <img
                                    src="/figma/f5f0e.svg"
                                    alt=""
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAddon(a)}
                                  aria-label={`Hapus ${a.nama_item}`}
                                  className="p-1 rounded hover:bg-red-50 cursor-pointer"
                                >
                                  <img
                                    src="/figma/0267e.svg"
                                    alt=""
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Right Form: Tambah Produk Add-on (Khusus Tambah Produk Baru ke Acara Terpilih) */}
              <form
                onSubmit={handleCreateAddon}
                className="lg:col-span-4 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <img
                      src="/figma/60326.svg"
                      alt=""
                      aria-hidden="true"
                      className="size-5"
                    />
                    <h2 className="text-lg font-semibold text-[#09090b]">
                      Tambah Produk Add-on
                    </h2>
                  </div>
                  <p className="text-xs text-[#71717b] mt-0.5">
                    Daftarkan makanan, minuman, atau merch untuk{' '}
                    <span className="font-medium text-[#18181b]">{selectedEventName}</span>
                  </p>
                </div>

                <div className="space-y-3 text-sm">
                  <div>
                    <label htmlFor="addon-name" className="block text-xs text-[#52525c] mb-1">
                      Nama Produk
                    </label>
                    <input
                      id="addon-name"
                      type="text"
                      value={newAddon.nama_item}
                      onChange={(e) =>
                        setNewAddon((prev) => ({ ...prev, nama_item: e.target.value }))
                      }
                      placeholder="Contoh: Popcorn Caramel"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="addon-price" className="block text-xs text-[#52525c] mb-1">
                      Harga (Rp)
                    </label>
                    <input
                      id="addon-price"
                      type="number"
                      min="0"
                      value={newAddon.harga}
                      onChange={(e) =>
                        setNewAddon((prev) => ({ ...prev, harga: e.target.value }))
                      }
                      placeholder="Contoh: 15000"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="addon-stock" className="block text-xs text-[#52525c] mb-1">
                      Stok Awal
                    </label>
                    <input
                      id="addon-stock"
                      type="number"
                      min="0"
                      value={newAddon.stok}
                      onChange={(e) =>
                        setNewAddon((prev) => ({ ...prev, stok: e.target.value }))
                      }
                      placeholder="Contoh: 50"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingAddon}
                  className="w-full min-h-[46px] px-4 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-sm font-medium text-[#09090b] disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingAddon ? 'Menyimpan...' : 'Simpan Produk Baru'}
                </button>
              </form>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 3: KODE PROMO (Figma 266:6966) */}
          {/* ================================================================ */}
          {activeTab === 'promos' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Table */}
              <section className="lg:col-span-8 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-4">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/figma/99871.svg"
                    alt=""
                    aria-hidden="true"
                    className="size-5 shrink-0"
                  />
                  <h2 className="text-lg font-semibold text-[#09090b]">
                    Daftar Voucher Promo
                  </h2>
                </div>

                <div className="overflow-x-auto -mx-2 px-2 py-1">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-xs text-[#52525c] border-b border-[#f4f4f5]">
                        <th className="py-2 pr-3 font-medium">Kode Promo</th>
                        <th className="py-2 pr-3 font-medium">Potongan</th>
                        <th className="py-2 pr-3 font-medium whitespace-nowrap">Min. Transaksi</th>
                        <th className="py-2 pr-3 font-medium">Berakhir</th>
                        <th className="py-2 pr-3 font-medium">Sisa Kuota</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 font-medium text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f4f4f5]">
                      {promos.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-xs text-[#71717b]">
                            Belum ada voucher promo untuk acara ini.
                          </td>
                        </tr>
                      ) : promos.map((p) => {
                        const todayIso = todayDate
                          ? `${todayDate.year}-${String(todayDate.month + 1).padStart(2, '0')}-${String(todayDate.day).padStart(2, '0')}`
                          : '';
                        const expiryIso = p.tanggal_kadaluarsa
                          ? String(p.tanggal_kadaluarsa).slice(0, 10)
                          : '';
                        const isExpired =
                          Number(p.kuota_promo) <= 0 ||
                          (todayIso && expiryIso && expiryIso < todayIso);
                        const isRowEditing = editingPromoCode === p.kode_promo;

                        if (isRowEditing) {
                          const draftExpiry = toIsoDateString(editPromoDraft.tanggal_kadaluarsa, '');
                          const draftIsExpired =
                            Number(editPromoDraft.kuota_promo) <= 0 ||
                            (todayIso && draftExpiry && draftExpiry < todayIso);
                          const handleInlinePromoKeyDown = (e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveInlinePromoEdit(p.kode_promo);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              handleCancelInlinePromoEdit();
                            }
                          };

                          return (
                            <tr key={p.kode_promo} className="bg-[#faf5ff]/70">
                              <td className="py-2.5 pl-1.5 pr-2.5">
                                <input
                                  type="text"
                                  aria-label="Edit kode promo"
                                  value={editPromoDraft.kode_promo}
                                  onChange={(e) =>
                                    setEditPromoDraft((prev) => ({
                                      ...prev,
                                      kode_promo: e.target.value.toUpperCase(),
                                    }))
                                  }
                                  onKeyDown={handleInlinePromoKeyDown}
                                  className="w-full min-w-[110px] px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm uppercase font-semibold text-[#18181b] focus:border-[#a1a1aa]"
                                />
                              </td>
                              <td className="py-2.5 pr-2.5">
                                <input
                                  type="number"
                                  min="0"
                                  aria-label="Edit nominal potongan promo"
                                  value={editPromoDraft.nominal_potongan}
                                  onChange={(e) =>
                                    setEditPromoDraft((prev) => ({
                                      ...prev,
                                      nominal_potongan: e.target.value,
                                    }))
                                  }
                                  onKeyDown={handleInlinePromoKeyDown}
                                  className="w-24 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                />
                              </td>
                              <td className="py-2.5 pr-2.5">
                                <input
                                  type="number"
                                  min="0"
                                  aria-label="Edit minimal transaksi promo"
                                  placeholder="0"
                                  value={editPromoDraft.min_transaksi}
                                  onChange={(e) =>
                                    setEditPromoDraft((prev) => ({
                                      ...prev,
                                      min_transaksi: e.target.value,
                                    }))
                                  }
                                  onKeyDown={handleInlinePromoKeyDown}
                                  className="w-24 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                />
                              </td>
                              <td className="py-2.5 pr-2.5">
                                <CalendarDateInput
                                  compact
                                  ariaLabel="Edit tanggal berakhir promo"
                                  buttonAriaLabel="Buka kalender edit promo"
                                  value={editPromoDraft.tanggal_kadaluarsa}
                                  onChange={(val) =>
                                    setEditPromoDraft((prev) => ({
                                      ...prev,
                                      tanggal_kadaluarsa: val,
                                    }))
                                  }
                                  onKeyDown={handleInlinePromoKeyDown}
                                />
                              </td>
                              <td className="py-2.5 pr-2.5">
                                <input
                                  type="number"
                                  min="0"
                                  aria-label="Edit kuota promo"
                                  value={editPromoDraft.kuota_promo}
                                  onChange={(e) =>
                                    setEditPromoDraft((prev) => ({
                                      ...prev,
                                      kuota_promo: e.target.value,
                                    }))
                                  }
                                  onKeyDown={handleInlinePromoKeyDown}
                                  className="w-20 px-2.5 py-1.5 rounded-[6px] border border-[#d4d4d8] bg-white text-sm text-[#18181b] focus:border-[#a1a1aa]"
                                />
                              </td>
                              <td className="py-2.5 pr-3">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium ${
                                    draftIsExpired
                                      ? 'bg-[#ffe2e2] text-[#b91c1c]'
                                      : 'bg-[#dcfce7] text-[#15803d]'
                                  }`}
                                >
                                  {draftIsExpired ? 'Expired' : 'Available'}
                                </span>
                              </td>
                              <td className="py-2.5 pr-1.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isSavingPromoRow}
                                    onClick={() => handleSaveInlinePromoEdit(p.kode_promo)}
                                    aria-label={`Simpan ${p.kode_promo}`}
                                    className="px-2.5 py-1 rounded-[6px] bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] text-xs font-medium text-[#09090b] disabled:opacity-50 cursor-pointer"
                                  >
                                    {isSavingPromoRow ? '...' : 'Simpan'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleCancelInlinePromoEdit}
                                    aria-label={`Batal ubah ${p.kode_promo}`}
                                    className="px-2 py-1 rounded-[6px] bg-white hover:bg-zinc-50 border border-[#d4d4d8] text-xs font-medium text-[#52525c] cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={p.kode_promo} className="hover:bg-zinc-50">
                            <td className="py-3 pr-3 font-semibold text-[#09090b]">
                              {p.kode_promo}
                            </td>
                            <td className="py-3 pr-3 font-medium text-[#18181b] whitespace-nowrap">
                              Rp {formatAngka(p.nominal_potongan)}
                            </td>
                            <td className="py-3 pr-3 text-[#52525c] whitespace-nowrap">
                              {Number(p.min_transaksi) > 0
                                ? `Rp ${formatAngka(p.min_transaksi)}`
                                : '-'}
                            </td>
                            <td className="py-3 pr-3 text-[#52525c]">
                              {formatTanggal(p.tanggal_kadaluarsa)}
                            </td>
                            <td className="py-3 pr-3 text-[#52525c]">
                              {p.kuota_promo}
                            </td>
                            <td className="py-3 pr-3">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium ${
                                  isExpired
                                    ? 'bg-[#ffe2e2] text-[#b91c1c]'
                                    : 'bg-[#dcfce7] text-[#15803d]'
                                }`}
                              >
                                {isExpired ? 'Expired' : 'Available'}
                              </span>
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleStartInlinePromoEdit(p)}
                                  aria-label={`Edit ${p.kode_promo}`}
                                  className="p-1 rounded hover:bg-purple-50 cursor-pointer"
                                >
                                  <img
                                    src="/figma/f5f0e.svg"
                                    alt=""
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePromo(p)}
                                  aria-label={`Hapus ${p.kode_promo}`}
                                  className="p-1 rounded hover:bg-red-50 cursor-pointer"
                                >
                                  <img
                                    src="/figma/0267e.svg"
                                    alt=""
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Right Form: Tambah Voucher Promo (Khusus Tambah Voucher Baru ke Acara Terpilih) */}
              <form
                onSubmit={handleCreatePromo}
                className="lg:col-span-4 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <img
                      src="/figma/60326.svg"
                      alt=""
                      aria-hidden="true"
                      className="size-5"
                    />
                    <h2 className="text-lg font-semibold text-[#09090b]">
                      Tambah Voucher Promo
                    </h2>
                  </div>
                  <p className="text-xs text-[#71717b] mt-0.5">
                    Buat kode diskon untuk{' '}
                    <span className="font-medium text-[#18181b]">{selectedEventName}</span>
                  </p>
                </div>

                <div className="space-y-3 text-sm">
                  <div>
                    <label htmlFor="promo-code" className="block text-xs text-[#52525c] mb-1">
                      Kode Promo
                    </label>
                    <input
                      id="promo-code"
                      type="text"
                      value={newPromo.kode_promo}
                      onChange={(e) =>
                        setNewPromo((prev) => ({
                          ...prev,
                          kode_promo: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="Contoh: KETAWA10"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm uppercase text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="promo-discount" className="block text-xs text-[#52525c] mb-1">
                      Nominal Potongan (Rp)
                    </label>
                    <input
                      id="promo-discount"
                      type="number"
                      min="0"
                      value={newPromo.nominal_potongan}
                      onChange={(e) =>
                        setNewPromo((prev) => ({
                          ...prev,
                          nominal_potongan: e.target.value,
                        }))
                      }
                      placeholder="Contoh: 15000"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="promo-min-trx" className="block text-xs text-[#52525c] mb-1">
                      Minimal Transaksi (Rp) <span className="text-[#71717b]">(opsional)</span>
                    </label>
                    <input
                      id="promo-min-trx"
                      type="number"
                      min="0"
                      value={newPromo.min_transaksi}
                      onChange={(e) =>
                        setNewPromo((prev) => ({
                          ...prev,
                          min_transaksi: e.target.value,
                        }))
                      }
                      placeholder="0 (tanpa minimal)"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="promo-quota" className="block text-xs text-[#52525c] mb-1">
                      Kuota Pemakaian
                    </label>
                    <input
                      id="promo-quota"
                      type="number"
                      min="1"
                      value={newPromo.kuota_promo}
                      onChange={(e) =>
                        setNewPromo((prev) => ({
                          ...prev,
                          kuota_promo: e.target.value,
                        }))
                      }
                      placeholder="Contoh: 50"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="promo-expiry" className="block text-xs text-[#52525c] mb-1">
                      Tanggal Berakhir
                    </label>
                    <CalendarDateInput
                      id="promo-expiry"
                      buttonAriaLabel="Buka kalender promo"
                      value={newPromo.tanggal_kadaluarsa}
                      onChange={(val) =>
                        setNewPromo((prev) => ({
                          ...prev,
                          tanggal_kadaluarsa: val,
                        }))
                      }
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingPromo}
                  className="w-full min-h-[46px] px-4 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-sm font-medium text-[#09090b] disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingPromo ? 'Menyimpan...' : 'Simpan Kode Promo'}
                </button>
              </form>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 4: LAPORAN PENJUALAN (Figma 266:7282) */}
          {/* ================================================================ */}
          {activeTab === 'reports' && (
            <div className="space-y-5">
              {/* Filter Rentang Tanggal Laporan (DPPL ADM-04 / UC #12) */}
              <div className="bg-white border border-[#e4e4e7] rounded-[8px] px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="report-start-date"
                    className="text-xs font-medium text-[#52525c]"
                  >
                    Dari Tanggal
                  </label>
                  <input
                    id="report-start-date"
                    type="date"
                    value={reportStartDate}
                    onChange={(e) =>
                      handleReportDateRangeChange(e.target.value, reportEndDate)
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-[8px] border border-[#d4d4d8] bg-white text-xs text-[#18181b] focus:border-[#9810fa] focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="report-end-date"
                    className="text-xs font-medium text-[#52525c]"
                  >
                    Sampai Tanggal
                  </label>
                  <input
                    id="report-end-date"
                    type="date"
                    value={reportEndDate}
                    min={reportStartDate || undefined}
                    onChange={(e) =>
                      handleReportDateRangeChange(reportStartDate, e.target.value)
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-[8px] border border-[#d4d4d8] bg-white text-xs text-[#18181b] focus:border-[#9810fa] focus:outline-none"
                  />
                </div>
                {(reportStartDate || reportEndDate) && (
                  <button
                    type="button"
                    onClick={() => handleReportDateRangeChange('', '')}
                    className="min-h-[38px] px-3 py-1.5 rounded-[8px] bg-[#f4f4f5] hover:bg-[#e4e4e7] border border-[#d4d4d8] text-xs font-medium text-[#18181b] cursor-pointer"
                  >
                    Reset Tanggal
                  </button>
                )}
              </div>

              {/* 4 Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    title: 'Penjualan Bersih',
                    value: `Rp ${formatAngka(reportSummary.totalRevenue)}`,
                    sub: 'Akumulasi transaksi',
                    icon: '/figma/f2484.svg',
                  },
                  {
                    title: 'Transaksi Dibayar',
                    value: reportSummary.totalTransactions,
                    sub: 'Faktur sukses selesai',
                    icon: '/figma/f2484.svg',
                  },
                  {
                    title: 'Tiket Terjual',
                    value: reportSummary.totalTicketsSold,
                    sub: 'Total kursi terkonfirmasi',
                    icon: '/figma/f28e1.svg',
                  },
                  {
                    title: 'Penjualan Add-On',
                    value: `Rp ${formatAngka(reportSummary.addonRevenue)}`,
                    sub: 'Akumulasi transaksi add-on',
                    icon: '/figma/e609e.svg',
                  },
                ].map((m) => (
                  <div
                    key={m.title}
                    className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <img
                        src={m.icon}
                        alt=""
                        aria-hidden="true"
                        className="size-5 shrink-0"
                      />
                      <span className="text-sm font-semibold text-[#09090b]">
                        {m.title}
                      </span>
                    </div>
                    <p className="text-2xl font-bold text-[#09090b] tabular-nums">
                      {m.value}
                    </p>
                    <p className="text-xs text-[#71717b]">{m.sub}</p>
                  </div>
                ))}
              </div>

              {/* Middle Split: Daily Sales Chart + Category Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* Bar Chart */}
                <section className="lg:col-span-8 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <img
                        src="/figma/44eef.svg"
                        alt=""
                        aria-hidden="true"
                        className="size-5 shrink-0"
                      />
                      <h2 className="text-lg font-semibold text-[#09090b]">
                        Grafik Penjualan Harian
                      </h2>
                    </div>

                    <select
                      aria-label="Rentang grafik"
                      value={chartRange}
                      onChange={(e) => setChartRange(e.target.value)}
                      className="border border-[#e4e4e7] rounded-[8px] px-2.5 py-1 text-xs font-medium text-[#09090b] bg-white cursor-pointer"
                    >
                      <option value="Weekly">Weekly</option>
                      <option value="Monthly">Monthly</option>
                    </select>
                  </div>

                  {/* Bar Visualization */}
                  <div className="flex items-end gap-3 sm:gap-5 h-48 pt-4 px-2 border-b border-[#f4f4f5]">
                    {reportSummary.dailyRevenue.length === 0 ? (
                      <div className="w-full h-full flex items-center justify-center text-xs text-[#71717b]">
                        Belum ada data penjualan harian.
                      </div>
                    ) : (
                      reportSummary.dailyRevenue.map((bar, idx) => {
                        const heightPct = Math.max(
                          12,
                          Math.round(((Number(bar.omzet) || 0) / maxDailyRevenue) * 100)
                        );
                        return (
                          <div
                            key={`${bar.label}-${idx}`}
                            className="flex-1 flex flex-col items-center gap-2 h-full justify-end"
                          >
                            <div
                              title={`Rp ${formatAngka(bar.omzet)}`}
                              className="w-full max-w-[44px] bg-[#c27aff] hover:bg-[#ad46ff] rounded-t-[6px] transition-all"
                              style={{ height: `${heightPct}%` }}
                            />
                            <span className="text-xs text-[#52525c]">{bar.label}</span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Export Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="px-3 py-1.5 bg-white hover:bg-zinc-50 border border-[#e4e4e7] rounded-[8px] inline-flex items-center gap-1.5 text-xs font-medium text-[#09090b] cursor-pointer"
                      >
                        <span>CSV</span>
                        <img
                          src="/figma/c19d2.svg"
                          alt=""
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="px-3 py-1.5 bg-white hover:bg-zinc-50 border border-[#e4e4e7] rounded-[8px] inline-flex items-center gap-1.5 text-xs font-medium text-[#09090b] cursor-pointer"
                      >
                        <span>PDF</span>
                        <img
                          src="/figma/c19d2.svg"
                          alt=""
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      </button>
                    </div>
                  </div>
                </section>

                {/* Category Sales Progress */}
                <section className="lg:col-span-4 bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-4">
                  <div className="flex items-center gap-2">
                    <img
                      src="/figma/9c215.svg"
                      alt=""
                      aria-hidden="true"
                      className="size-5 shrink-0"
                    />
                    <h2 className="text-lg font-semibold text-[#09090b]">
                      Penjualan per Kategori
                    </h2>
                  </div>

                  <div className="space-y-4">
                    {reportCategoryBreakdown.length === 0 ? (
                      <p className="text-xs text-[#71717b]">
                        Belum ada kategori tiket untuk ditampilkan.
                      </p>
                    ) : (
                      reportCategoryBreakdown.map((item) => (
                        <div key={item.key} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#18181b]">
                              {item.tier}
                            </span>
                            <span className="text-[#52525c]">
                              {item.sold}/{item.total} ({item.pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 bg-[#e4e4e7] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                item.pct >= 80 ? 'bg-[#16a34a]' : 'bg-[#facc15]'
                              }`}
                              style={{ width: item.pct > 0 ? `${Math.max(4, item.pct)}%` : '0%' }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Recent Transactions Table */}
              <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.06)] space-y-3">
                <div className="flex items-center gap-2">
                  <img
                    src="/figma/99871.svg"
                    alt=""
                    aria-hidden="true"
                    className="size-5 shrink-0"
                  />
                  <h2 className="text-lg font-semibold text-[#09090b]">
                    Transaksi Penjualan Terbaru
                  </h2>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-xs text-[#52525c] border-b border-[#f4f4f5]">
                        <th className="py-2 pr-4 font-medium">No. Invoice / Waktu</th>
                        <th className="py-2 pr-4 font-medium">Pembeli</th>
                        <th className="py-2 pr-4 font-medium">Metode</th>
                        <th className="py-2 pr-4 font-medium">Total Bersih</th>
                        <th className="py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f4f4f5]">
                      {recentTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-xs text-[#71717b]">
                            Belum ada transaksi penjualan untuk acara ini.
                          </td>
                        </tr>
                      ) : (
                        recentTransactions.map((trx) => (
                          <tr key={trx.no_invoice} className="hover:bg-zinc-50">
                            <td className="py-3 pr-4">
                              <p className="font-semibold text-[#09090b]">
                                {trx.no_invoice}
                              </p>
                              <p className="text-xs text-[#71717b]">
                                {trx.waktu_transaksi}
                              </p>
                            </td>
                            <td className="py-3 pr-4 text-[#52525c]">
                              {trx.nama_pemesan || '-'}
                            </td>
                            <td className="py-3 pr-4 text-[#52525c]">
                              {trx.metode_pembayaran}
                            </td>
                            <td className="py-3 pr-4 font-semibold text-[#09090b]">
                              Rp {formatAngka(trx.total_bayar)}
                            </td>
                            <td className="py-3">
                              <span className="inline-flex px-2.5 py-0.5 rounded-[4px] bg-[#dcfce7] text-[#15803d] text-xs font-medium">
                                {trx.status_transaksi || 'PAID'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Modal Konfirmasi Hapus Acara Permanen */}
      {deleteEventModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeletingEvent) {
              setDeleteEventModalOpen(false);
              setDeleteConfirmInput('');
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-event-modal-title"
            className="w-full max-w-md bg-white rounded-[12px] border border-[#e4e4e7] shadow-lg p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <h2
                id="delete-event-modal-title"
                className="text-lg font-bold text-[#09090b]"
              >
                Hapus Acara Permanen
              </h2>
              <p className="text-sm text-[#52525c]">
                Tindakan ini tidak dapat dibatalkan. Menghapus acara{' '}
                <strong className="text-[#09090b]">{selectedEventName}</strong> akan
                menghapus seluruh data terkait secara permanen:
              </p>
            </div>

            <ul className="text-xs text-[#52525c] bg-[#f8fafc] border border-[#e4e4e7] rounded-[8px] p-3.5 space-y-1 list-disc list-inside">
              <li>Gambar banner acara dari penyimpanan</li>
              <li>Seluruh kategori tiket, harga, dan kuota</li>
              <li>Katalog produk add-on dan kode promo acara</li>
              <li>Riwayat transaksi, e-tiket, dan log pemindaian gate</li>
            </ul>

            <form onSubmit={handleConfirmDeleteEvent} className="space-y-4">
              <div className="space-y-2">
                <label
                  htmlFor="delete-event-confirm-input"
                  className="block text-xs font-medium text-[#18181b]"
                >
                  Ketik pernyataan berikut untuk konfirmasi:
                </label>
                <div className="px-3 py-2 rounded-[8px] bg-[#fef2f2] border border-[#fecaca] text-xs font-semibold text-[#b91c1c] select-all">
                  {`HAPUS ${String(selectedEventName || '').trim()}`}
                </div>
                <input
                  ref={deleteConfirmInputRef}
                  id="delete-event-confirm-input"
                  type="text"
                  aria-label="Ketik pernyataan konfirmasi hapus acara"
                  placeholder={`HAPUS ${String(selectedEventName || '').trim()}`}
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  disabled={isDeletingEvent}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-[8px] border border-[#d4d4d8] bg-white text-sm text-[#09090b] placeholder:text-[#71717b] focus:border-[#dc2626] focus:ring-2 focus:ring-[#dc2626]/20 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isDeletingEvent}
                  onClick={() => {
                    setDeleteEventModalOpen(false);
                    setDeleteConfirmInput('');
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-[8px] border border-[#d4d4d8] bg-white hover:bg-zinc-50 text-sm font-medium text-[#18181b] disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    isDeletingEvent ||
                    deleteConfirmInput.trim() !==
                      `HAPUS ${String(selectedEventName || '').trim()}`
                  }
                  className="min-h-[44px] px-4 py-2 rounded-[8px] bg-[#dc2626] hover:bg-[#b91c1c] text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isDeletingEvent ? 'Menghapus...' : 'Hapus Permanen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
