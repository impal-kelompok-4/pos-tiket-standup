/**
 * ============================================================================
 * MODUL          : Antarmuka Kasir PoS Desktop 3 Kolom (src/app/pos/page.js)
 * REFERENSI      : Figma Web - PoS Kasir (257:3651) & SKPL KF-01, KF-02, KF-10, KF-11
 * DESKRIPSI      : Layar terminal kasir PoS 3 kolom multi-acara:
 *                  - Pemilihan acara aktif wajib sebelum transaksi
 *                  - Kolom 1 Katalog Produk (Semua / Tiket / Add-on) per acara
 *                  - Kolom 2 Keranjang Belanja & Promo per acara + Total Tagihan
 *                  - Kolom 3 Metode Pembayaran (Tunai / QRIS dinamis PENDING -> PAID)
 *                  - Pop-up Pembayaran Berhasil ringkas + Cetak Struk multi-halaman
 * ============================================================================
 */

'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import QrCodeSvg from '@/components/QrCodeSvg';
import PosPrintDocument from '@/components/PosPrintDocument';
import { MAX_TICKETS_PER_TRANSACTION } from '@/lib/orderLimits';

const POS_EVENT_STORAGE_KEY = 'impal_pos_event';
const QRIS_TIMEOUT_SECONDS = 15 * 60;
const MIDTRANS_QRIS_SIMULATOR_URL = 'https://simulator.sandbox.midtrans.com/qris/index';
const EMPTY_LIST = [];

function computeRemainingSeconds(expiryIso, fallbackSeconds) {
  if (!expiryIso) return fallbackSeconds;
  const targetMs = new Date(expiryIso).getTime();
  if (Number.isNaN(targetMs)) return fallbackSeconds;
  return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
}

function formatAngka(number) {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Number(number) || 0);
}

function formatDateTimeId() {
  return new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function enrichTicketsWithTier(rawTickets, cartItems) {
  const list = Array.isArray(rawTickets) ? rawTickets : [];
  const tierNameById = new Map();
  const orderedTicketNames = [];

  (cartItems || []).forEach((item) => {
    if (item.type === 'ticket') {
      const cleanTier = String(item.tierName || item.name || 'Tiket').replace(/^Tiket\s+/i, '');
      tierNameById.set(Number(item.id), cleanTier);
      for (let i = 0; i < (Number(item.qty) || 1); i += 1) {
        orderedTicketNames.push(cleanTier);
      }
    }
  });

  return list.map((t, idx) => {
    const code = t.kode_tiket || t.ticketCode || '';
    const tierId = t.tierId ?? t.id_tiket ?? null;
    const resolvedTier =
      t.tierName ||
      t.tier_name ||
      (tierId !== null && tierNameById.has(Number(tierId))
        ? tierNameById.get(Number(tierId))
        : orderedTicketNames[idx] || 'Tiket');

    return {
      kode_tiket: code,
      qr_code_hash: t.qr_code_hash || code,
      tierId,
      tierName: resolvedTier,
    };
  });
}

export default function PosPage() {
  const [operatorName, setOperatorName] = useState('Kasir PoS');
  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(null);
  const [selectedEventId, setSelectedEventId] = useState('');

  const [ticketsState, setTickets] = useState(EMPTY_LIST);
  const [addonsState, setAddons] = useState(EMPTY_LIST);
  const [loadedCatalogKey, setLoadedCatalogKey] = useState('');
  const [loadErrorState, setLoadError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' | 'TICKET' | 'ADDON'
  const [cart, setCart] = useState([]);

  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [activePromo, setActivePromo] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState('CASH'); // 'CASH' | 'QRIS'
  const [cashReceived, setCashReceived] = useState('');
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');

  // Modal tagihan QRIS (PENDING -> PAID / EXPIRED)
  const [pendingQris, setPendingQris] = useState(null);
  const [qrisRemainingSeconds, setQrisRemainingSeconds] = useState(QRIS_TIMEOUT_SECONDS);
  const [qrisActionLoading, setQrisActionLoading] = useState(false);
  const [qrisError, setQrisError] = useState('');
  const [qrisStatusNote, setQrisStatusNote] = useState('');
  const [copiedSandboxUrl, setCopiedSandboxUrl] = useState(false);

  // Modal Pembayaran Berhasil (Tunai & QRIS yang sudah PAID)
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successReceipt, setSuccessReceipt] = useState(null);
  const [copiedCode, setCopiedCode] = useState('');

  const searchInputRef = useRef(null);
  const promoInputRef = useRef(null);
  const cashInputRef = useRef(null);
  const payButtonRef = useRef(null);

  const eventLocked = !selectedEventId;
  const catalogKey = selectedEventId ? `${selectedEventId}:${reloadTick}` : '';
  const tickets = selectedEventId ? ticketsState : EMPTY_LIST;
  const addons = selectedEventId ? addonsState : EMPTY_LIST;
  const loadingData = Boolean(selectedEventId) && loadedCatalogKey !== catalogKey;
  const loadError = selectedEventId ? loadErrorState : null;

  const selectedEvent = useMemo(
    () => events.find((e) => String(e.id) === String(selectedEventId)) || null,
    [events, selectedEventId]
  );

  // Muat daftar acara aktif & identitas kasir
  useEffect(() => {
    let ignore = false;

    async function initMeta() {
      try {
        const res = await fetch('/api/event?activeOnly=true');
        const json = await res.json();
        if (ignore) return;
        const list = Array.isArray(json?.events)
          ? json.events
          : json?.data
          ? [json.data]
          : [];
        setEvents(list);
        setEventsError(null);
        try {
          const saved = sessionStorage.getItem(POS_EVENT_STORAGE_KEY);
          if (saved && list.some((e) => String(e.id) === saved)) {
            setSelectedEventId(saved);
          }
        } catch {
          // Abaikan kesalahan sessionStorage
        }
      } catch (err) {
        if (!ignore) {
          setEvents([]);
          setEventsError(err.message || 'Gagal terhubung ke server.');
        }
      } finally {
        if (!ignore) setEventsLoading(false);
      }
    }

    async function initOperator() {
      try {
        const res = await fetch('/api/auth/me');
        const json = await res.json();
        if (!ignore && json?.data?.username) {
          setOperatorName(json.data.username);
        }
      } catch {
        // Pertahankan label default
      }
    }

    initMeta();
    initOperator();

    return () => {
      ignore = true;
    };
  }, [reloadTick]);

  // Muat katalog tiket & add-on untuk acara yang dipilih
  useEffect(() => {
    if (!selectedEventId) return undefined;
    let ignore = false;
    const currentKey = `${selectedEventId}:${reloadTick}`;

    async function initCatalog() {
      try {
        const [ticketsRes, addonsRes] = await Promise.all([
          fetch(`/api/tickets?eventId=${encodeURIComponent(selectedEventId)}`),
          fetch(`/api/addons?eventId=${encodeURIComponent(selectedEventId)}`),
        ]);
        const ticketsJson = await ticketsRes.json();
        const addonsJson = await addonsRes.json();

        if (!ignore) {
          setTickets(
            ticketsJson.success && Array.isArray(ticketsJson.data)
              ? ticketsJson.data
              : []
          );
          setAddons(
            addonsJson.success && Array.isArray(addonsJson.data)
              ? addonsJson.data
              : []
          );
          setLoadError(null);
          setLoadedCatalogKey(currentKey);
        }
      } catch (err) {
        if (!ignore) {
          setTickets([]);
          setAddons([]);
          setLoadError(err.message || 'Gagal terhubung ke server.');
          setLoadedCatalogKey(currentKey);
        }
      }
    }

    initCatalog();
    return () => {
      ignore = true;
    };
  }, [selectedEventId, reloadTick]);

  // Pintasan keyboard-first Kasir PoS (SKPL KNF-04): F2, F4, F8, F9, Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F2' && !eventLocked) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F4' && !eventLocked) {
        e.preventDefault();
        setPaymentMethod('CASH');
        setTimeout(() => cashInputRef.current?.focus(), 0);
      } else if (e.key === 'F8' && !eventLocked && !pendingQris && !showSuccessModal) {
        e.preventDefault();
        if (payButtonRef.current && !payButtonRef.current.disabled) {
          payButtonRef.current.click();
        }
      } else if (e.key === 'F9' && !eventLocked) {
        e.preventDefault();
        promoInputRef.current?.focus();
      } else if (e.key === 'Escape' && showSuccessModal) {
        setShowSuccessModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showSuccessModal, eventLocked, pendingQris]);

  const applyLocalInventoryDelta = useCallback((items, sign) => {
    const ticketDelta = new Map();
    const addonDelta = new Map();

    (items || []).forEach((item) => {
      const qty = Number(item.qty) || 0;
      if (item.type === 'ticket') {
        ticketDelta.set(item.id, (ticketDelta.get(item.id) || 0) + qty * sign);
      } else if (item.type === 'addon') {
        addonDelta.set(item.id, (addonDelta.get(item.id) || 0) + qty * sign);
      }
    });

    if (ticketDelta.size > 0) {
      setTickets((prev) =>
        prev.map((t) =>
          ticketDelta.has(t.id)
            ? { ...t, sisa_kuota: Math.max(0, Number(t.sisa_kuota) + ticketDelta.get(t.id)) }
            : t
        )
      );
    }
    if (addonDelta.size > 0) {
      setAddons((prev) =>
        prev.map((a) =>
          addonDelta.has(a.id)
            ? { ...a, stok: Math.max(0, Number(a.stok) + addonDelta.get(a.id)) }
            : a
        )
      );
    }
  }, []);

  const handleClearCart = useCallback(() => {
    setCart([]);
    setActivePromo(null);
    setPromoCodeInput('');
    setPromoError('');
    setCashReceived('');
    setPaymentError('');
  }, []);

  const finalizeQrisAsPaid = useCallback(
    (qrisOrder, rawTickets) => {
      const issued = enrichTicketsWithTier(rawTickets, qrisOrder.items);
      setSuccessReceipt({
        noInvoice: qrisOrder.noInvoice,
        waktu: formatDateTimeId(),
        operatorName: qrisOrder.operatorName,
        event: qrisOrder.event,
        items: qrisOrder.items,
        subtotal: qrisOrder.subtotal,
        discount: qrisOrder.discount,
        promoCode: qrisOrder.promoCode,
        totalBayar: qrisOrder.totalBayar,
        cashReceived: qrisOrder.totalBayar,
        change: 0,
        method: 'QRIS',
        tickets: issued,
      });
      setPendingQris(null);
      setQrisError('');
      setQrisStatusNote('');
      setCopiedSandboxUrl(false);
      setPaymentNotice('');
      setShowSuccessModal(true);
      handleClearCart();
    },
    [handleClearCart]
  );

  // Hitung mundur batas waktu tagihan QRIS
  useEffect(() => {
    if (!pendingQris) return undefined;
    const interval = setInterval(() => {
      setQrisRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [pendingQris]);

  // Auto-polling status pembayaran QRIS setiap 3 detik (dengan sinkronisasi Midtrans)
  useEffect(() => {
    if (!pendingQris?.noInvoice) return undefined;
    let ignore = false;

    const pollStatus = async () => {
      try {
        const res = await fetch(
          `/api/transactions?invoice=${encodeURIComponent(
            pendingQris.noInvoice
          )}&include_tickets=true&include_tier=true&sync_gateway=true`
        );
        const json = await res.json();
        if (ignore || !json?.success || !json?.data) return;

        const nextStatus = String(json.data.status_transaksi || '').toUpperCase();
        if (nextStatus === 'PAID') {
          finalizeQrisAsPaid(pendingQris, json.data.tickets || []);
        } else if (nextStatus === 'EXPIRED') {
          applyLocalInventoryDelta(pendingQris.items, +1);
          setPendingQris(null);
          setQrisError('');
          setQrisStatusNote('');
          setPaymentError('Tagihan QRIS kedaluwarsa. Kuota telah dikembalikan.');
        }
      } catch {
        // Biarkan polling berikutnya mencoba ulang
      }
    };

    const timer = setInterval(pollStatus, 3000);
    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [pendingQris, finalizeQrisAsPaid, applyLocalInventoryDelta]);

  const filteredCatalog = useMemo(() => {
    const list = [];
    if (activeTab === 'ALL' || activeTab === 'TICKET') {
      tickets.forEach((t) => {
        const price = Number(t.harga) || 0;
        const stock = Number(t.sisa_kuota) || 0;
        const totalQuota =
          t.total_kuota !== undefined && t.total_kuota !== null
            ? Number(t.total_kuota)
            : stock;
        const isUnconfigured = price <= 0 && totalQuota <= 0 && stock <= 0;

        list.push({
          id: t.id,
          type: 'ticket',
          tierName: t.tier,
          name: `Tiket ${t.tier}`,
          badge: 'Tiket',
          price,
          stock,
          isUnconfigured,
        });
      });
    }
    if (activeTab === 'ALL' || activeTab === 'ADDON') {
      addons.forEach((a) => {
        const price = Number(a.harga) || 0;
        const stock = Number(a.stok) || 0;
        // Sembunyikan add-on default bernilai 0 yang belum diisi admin
        if (price <= 0 && stock <= 0) return;

        list.push({
          id: a.id,
          type: 'addon',
          name: a.nama_item,
          badge: 'Add-on',
          price,
          stock,
          isUnconfigured: false,
        });
      });
    }
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q)
    );
  }, [tickets, addons, activeTab, searchQuery]);

  const totalItemsInCart = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  );

  // Batas 4 tiket per transaksi dihitung lintas kategori; add-on tidak dihitung
  const totalTicketsInCart = useMemo(
    () => cart.filter((i) => i.type === 'ticket').reduce((sum, i) => sum + i.qty, 0),
    [cart]
  );
  const ticketLimitReached = totalTicketsInCart >= MAX_TICKETS_PER_TRANSACTION;

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cart]
  );

  const discountAmount = useMemo(() => {
    if (!activePromo) return 0;
    return Math.min(subtotal, Number(activePromo.nominal_potongan) || 0);
  }, [subtotal, activePromo]);

  const totalBayar = useMemo(
    () => Math.max(0, subtotal - discountAmount),
    [subtotal, discountAmount]
  );

  const numericCash = Number(cashReceived) || 0;
  const changeAmount = numericCash - totalBayar;
  const isCashSufficient = numericCash >= totalBayar && totalBayar > 0;

  const getCartQty = (id, type) => {
    const found = cart.find((i) => i.id === id && i.type === type);
    return found ? found.qty : 0;
  };

  const handleSelectEvent = (nextEventId) => {
    setSelectedEventId(nextEventId);
    setSearchQuery('');
    setActiveTab('ALL');
    handleClearCart();
    setPaymentNotice('');
    try {
      if (nextEventId) sessionStorage.setItem(POS_EVENT_STORAGE_KEY, nextEventId);
      else sessionStorage.removeItem(POS_EVENT_STORAGE_KEY);
    } catch {
      // Abaikan kesalahan sessionStorage
    }
  };

  const handleAddToCart = (catalogItem) => {
    if (eventLocked || catalogItem.isUnconfigured || catalogItem.stock <= 0) return;
    const maxAllowed = catalogItem.stock;
    if (catalogItem.type === 'ticket' && ticketLimitReached) {
      setPaymentNotice(
        `Maksimal ${MAX_TICKETS_PER_TRANSACTION} tiket per transaksi (semua kategori digabung).`
      );
      return;
    }
    setPaymentNotice('');
    setCart((prev) => {
      const existing = prev.find(
        (i) => i.id === catalogItem.id && i.type === catalogItem.type
      );
      if (existing) {
        if (existing.qty >= maxAllowed) return prev;
        return prev.map((i) =>
          i.id === catalogItem.id && i.type === catalogItem.type
            ? { ...i, qty: i.qty + 1, maxStock: maxAllowed }
            : i
        );
      }
      return [
        ...prev,
        {
          id: catalogItem.id,
          type: catalogItem.type,
          tierName: catalogItem.tierName,
          name: catalogItem.name,
          price: catalogItem.price,
          qty: 1,
          maxStock: maxAllowed,
        },
      ];
    });
  };

  const handleUpdateQty = (item, delta) => {
    if (delta > 0 && item.type === 'ticket' && ticketLimitReached) {
      setPaymentNotice(
        `Maksimal ${MAX_TICKETS_PER_TRANSACTION} tiket per transaksi (semua kategori digabung).`
      );
      return;
    }
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.id === item.id && i.type === item.type) {
            const nextQty = i.qty + delta;
            if (nextQty <= 0) return null;
            if (nextQty > i.maxStock) return i;
            return { ...i, qty: nextQty };
          }
          return i;
        })
        .filter(Boolean)
    );
  };

  const handleRemoveItem = (item) => {
    setCart((prev) =>
      prev.filter((i) => !(i.id === item.id && i.type === item.type))
    );
  };

  const handleValidatePromo = async (e) => {
    e?.preventDefault();
    if (eventLocked) {
      setPromoError('Pilih acara terlebih dahulu.');
      return;
    }
    if (!promoCodeInput.trim()) {
      setPromoError('Masukkan kode promo terlebih dahulu.');
      return;
    }
    if (subtotal <= 0) {
      setPromoError('Keranjang belanja masih kosong.');
      return;
    }

    setValidatingPromo(true);
    setPromoError('');
    try {
      const res = await fetch('/api/promos/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kode: promoCodeInput.trim(),
          subtotal,
          eventId: Number(selectedEventId),
        }),
      });
      const data = await res.json();
      if (data.valid && data.promo) {
        setActivePromo(data.promo);
        setPromoError('');
      } else {
        setActivePromo(null);
        setPromoError(data.message || 'Kode promo tidak valid.');
      }
    } catch {
      setPromoError('Gagal memvalidasi kode promo.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleProcessPayment = async () => {
    if (eventLocked || cart.length === 0) return;
    if (paymentMethod === 'CASH' && !isCashSufficient) {
      setPaymentError('Nominal uang tunai kurang dari total tagihan.');
      return;
    }

    setProcessingPayment(true);
    setPaymentError('');
    setPaymentNotice('');

    const cartSnapshot = cart.map((i) => ({ ...i }));
    const eventSnapshot = selectedEvent ? { ...selectedEvent } : null;
    const subtotalSnapshot = subtotal;
    const discountSnapshot = discountAmount;
    const promoSnapshot = activePromo ? activePromo.kode_promo : null;
    const totalSnapshot = totalBayar;
    const cashSnapshot = paymentMethod === 'CASH' ? numericCash : totalBayar;

    try {
      const payload = {
        eventId: Number(selectedEventId),
        items: cartSnapshot.map((i) => ({
          id: i.id,
          type: i.type,
          qty: i.qty,
          price: i.price,
        })),
        promoCode: promoSnapshot || undefined,
        metode_pembayaran: paymentMethod,
        ...(paymentMethod === 'CASH' ? { cashAmount: cashSnapshot } : {}),
      };

      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (res.ok && json.success) {
        applyLocalInventoryDelta(cartSnapshot, -1);

        if (paymentMethod === 'QRIS') {
          const noInvoice = json.data?.noInvoice || `TRX-QRIS-${Date.now()}`;
          const qrString =
            json.data?.payment?.qrString ||
            `QRIS-${noInvoice}-${json.data?.totalBayar ?? totalSnapshot}`;
          const qrImageUrl = json.data?.payment?.qrImageUrl || null;
          const gatewayMode = json.data?.payment?.gatewayMode || 'simulation';
          const expiryTimeIso = json.data?.payment?.expiryTimeIso || null;

          setQrisRemainingSeconds(
            computeRemainingSeconds(expiryTimeIso, QRIS_TIMEOUT_SECONDS)
          );
          setQrisError('');
          setQrisStatusNote('');
          setCopiedSandboxUrl(false);
          setPendingQris({
            noInvoice,
            qrString,
            qrImageUrl,
            gatewayMode,
            expiryTimeIso,
            operatorName,
            event: json.data?.event || eventSnapshot,
            items: cartSnapshot,
            subtotal: subtotalSnapshot,
            discount: discountSnapshot,
            promoCode: promoSnapshot,
            totalBayar: json.data?.totalBayar ?? totalSnapshot,
          });
        } else {
          const issuedTickets = enrichTicketsWithTier(json.data?.tickets, cartSnapshot);
          setSuccessReceipt({
            noInvoice: json.data?.noInvoice || 'TRX-POS',
            waktu: formatDateTimeId(),
            operatorName,
            event: json.data?.event || eventSnapshot,
            items: cartSnapshot,
            subtotal: json.data?.subtotal ?? subtotalSnapshot,
            discount: json.data?.discount ?? discountSnapshot,
            promoCode: json.data?.promoCode ?? promoSnapshot,
            totalBayar: json.data?.totalBayar ?? totalSnapshot,
            cashReceived: json.data?.cashAmount ?? cashSnapshot,
            change: json.data?.change ?? Math.max(0, changeAmount),
            method: 'CASH',
            tickets: issuedTickets,
          });
          setShowSuccessModal(true);
          handleClearCart();
        }
      } else {
        setPaymentError(json.message || 'Transaksi gagal diproses.');
      }
    } catch {
      setPaymentError('Gagal menghubungi server transaksi PoS.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleCheckQrisStatus = async () => {
    if (!pendingQris || qrisActionLoading) return;
    setQrisActionLoading(true);
    setQrisError('');
    setQrisStatusNote('');
    try {
      const res = await fetch(
        `/api/transactions?invoice=${encodeURIComponent(
          pendingQris.noInvoice
        )}&include_tickets=true&include_tier=true&sync_gateway=true`
      );
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        const nextStatus = String(json.data.status_transaksi || '').toUpperCase();
        if (nextStatus === 'PAID') {
          finalizeQrisAsPaid(pendingQris, json.data.tickets || []);
        } else if (nextStatus === 'EXPIRED') {
          applyLocalInventoryDelta(pendingQris.items, +1);
          setPendingQris(null);
          setQrisError('');
          setQrisStatusNote('');
          setPaymentError('Tagihan QRIS kedaluwarsa. Kuota telah dikembalikan.');
        } else {
          setQrisStatusNote(
            'Pembayaran belum diterima oleh Midtrans. Selesaikan pemindaian lalu coba lagi.'
          );
        }
      } else {
        setQrisError(json.message || 'Gagal memeriksa status pembayaran QRIS.');
      }
    } catch {
      setQrisError('Gagal menghubungi server pembayaran. Coba lagi.');
    } finally {
      setQrisActionLoading(false);
    }
  };

  const handleConfirmQrisPaid = async () => {
    if (!pendingQris || qrisActionLoading) return;
    setQrisActionLoading(true);
    setQrisError('');
    setQrisStatusNote('');
    try {
      const res = await fetch('/api/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          no_invoice: pendingQris.noInvoice,
          status: 'PAID',
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        finalizeQrisAsPaid(pendingQris, json.data?.tickets || []);
      } else {
        setQrisError(json.message || 'Gagal mengonfirmasi pembayaran QRIS.');
      }
    } catch {
      setQrisError('Gagal menghubungi server pembayaran. Coba lagi.');
    } finally {
      setQrisActionLoading(false);
    }
  };

  const handleCancelQris = async () => {
    if (!pendingQris || qrisActionLoading) return;
    setQrisActionLoading(true);
    setQrisError('');
    setQrisStatusNote('');
    try {
      const res = await fetch('/api/payments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          no_invoice: pendingQris.noInvoice,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        applyLocalInventoryDelta(pendingQris.items, +1);
        setPendingQris(null);
        setQrisError('');
        setQrisStatusNote('');
        setCopiedSandboxUrl(false);
        setPaymentNotice('Tagihan QRIS dibatalkan. Kuota tiket dan stok telah dikembalikan.');
      } else if (json?.data?.alreadyPaid) {
        finalizeQrisAsPaid(pendingQris, json.data.tickets || []);
      } else {
        setQrisError(json.message || 'Gagal membatalkan tagihan QRIS.');
      }
    } catch {
      setQrisError('Gagal menghubungi server untuk membatalkan tagihan.');
    } finally {
      setQrisActionLoading(false);
    }
  };

  const handleCopySandboxQrUrl = async () => {
    if (!pendingQris?.qrImageUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pendingQris.qrImageUrl);
      }
      setCopiedSandboxUrl(true);
      setTimeout(() => setCopiedSandboxUrl(false), 2000);
    } catch {
      setCopiedSandboxUrl(false);
    }
  };

  const handleCopyCode = async (code) => {
    if (!code) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
      setCopiedCode(code);
      setTimeout(() => {
        setCopiedCode((current) => (current === code ? '' : current));
      }, 2000);
    } catch {
      setCopiedCode('');
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Tetap arahkan ke halaman login
    }
    try {
      localStorage.removeItem('tiket_user_session');
      sessionStorage.removeItem(POS_EVENT_STORAGE_KEY);
    } catch {
      // Abaikan kesalahan storage
    }
    window.location.assign('/login');
  };

  const qrisMinutes = String(Math.floor(qrisRemainingSeconds / 60)).padStart(2, '0');
  const qrisSeconds = String(qrisRemainingSeconds % 60).padStart(2, '0');
  const issuedCount = successReceipt?.tickets?.length || 0;
  const totalPrintPages = 1 + issuedCount;

  return (
    <>
      <div className="min-h-screen bg-[#f4f4f5] text-[#18181b] flex flex-col px-4 sm:px-8 lg:px-16 py-6 sm:py-10 print:hidden">
        <div className="w-full max-w-[1312px] mx-auto flex flex-col gap-5 flex-1">
          {/* Top Row: < Back | Transaksi Kasir + Identitas Kasir & Log out */}
          <header className="flex flex-wrap items-center justify-between gap-3 w-full">
            <Link
              href="/"
              className="inline-flex items-center gap-1 min-h-[44px] pr-2 text-base font-medium text-[#52525c] hover:text-[#18181b] transition-colors"
            >
              <img
                src="/figma/d9294.svg"
                alt=""
                aria-hidden="true"
                className="size-6 shrink-0"
              />
              <span>Back</span>
            </Link>

            <div className="flex flex-wrap items-center gap-3 sm:gap-5">
              <h1 className="text-[20px] font-bold text-[#18181b]">Transaksi Kasir</h1>
              <div className="hidden sm:flex items-center gap-1.5 text-sm text-[#52525c]">
                <span>Kasir:</span>
                <span className="font-semibold text-[#18181b]">{operatorName}</span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-[8px] border border-[#d4d4d8] bg-white hover:bg-zinc-50 text-sm font-medium text-[#18181b] transition-colors cursor-pointer"
              >
                <img
                  src="/figma/66286.svg"
                  alt=""
                  aria-hidden="true"
                  className="size-4 shrink-0"
                />
                <span>Log out</span>
              </button>
            </div>
          </header>

          {/* Bar Pilih Acara Wajib */}
          <section
            aria-label="Pemilihan Acara Kasir"
            className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] px-5 py-4 shadow-[0_1px_3px_rgba(0,0,0,0.08)] flex flex-col gap-3"
          >
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                <label
                  htmlFor="pos-event-select"
                  className="text-sm font-bold text-[#18181b] shrink-0"
                >
                  Acara yang berlangsung
                </label>
                <select
                  id="pos-event-select"
                  value={selectedEventId}
                  onChange={(e) => handleSelectEvent(e.target.value)}
                  disabled={eventsLoading || events.length === 0}
                  className="min-h-[44px] w-full sm:w-auto sm:min-w-[280px] px-3.5 py-2 bg-white border border-[#d4d4d8] rounded-[8px] text-sm font-medium text-[#18181b] focus:border-[#9810fa] focus:outline-none cursor-pointer disabled:opacity-60"
                >
                  <option value="">Pilih acara...</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={String(ev.id)}>
                      {ev.namaAcara}
                    </option>
                  ))}
                </select>
              </div>

              {selectedEvent && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52525c]">
                  {selectedEvent.tanggalAcara && (
                    <span>
                      Jadwal:{' '}
                      <strong className="text-[#18181b]">
                        {selectedEvent.tanggalAcara}
                        {selectedEvent.jamMulai ? `, ${selectedEvent.jamMulai}` : ''}
                      </strong>
                    </span>
                  )}
                  {selectedEvent.lokasi && (
                    <span>
                      Lokasi:{' '}
                      <strong className="text-[#18181b]">{selectedEvent.lokasi}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>

            {eventsError ? (
              <div
                role="alert"
                className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-red-700 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <span>Gagal memuat daftar acara: {eventsError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setEventsLoading(true);
                    setReloadTick((t) => t + 1);
                  }}
                  className="min-h-[36px] px-3 py-1 rounded-[6px] bg-white border border-red-300 text-red-700 font-medium hover:bg-red-100 cursor-pointer"
                >
                  Coba Lagi
                </button>
              </div>
            ) : eventLocked ? (
              <p
                role="note"
                className="text-xs sm:text-sm text-[#92400e] bg-[#fffbeb] border border-amber-200 rounded-[8px] px-3.5 py-2"
              >
                {eventsLoading
                  ? 'Memuat daftar acara aktif...'
                  : events.length === 0
                  ? 'Belum ada acara yang aktif. Minta admin mengaktifkan acara terlebih dahulu.'
                  : 'Pilih acara terlebih dahulu untuk menampilkan tiket dan add-on yang tersedia.'}
              </p>
            ) : null}
          </section>

          {/* 3-Column Cashier Workspace (Figma 269:3037) */}
          <main className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1 items-stretch">
            {/* COLUMN 1: KATALOG PRODUK */}
            <section
              aria-label="Katalog Produk"
              className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_3px_rgba(0,0,0,0.1)] flex flex-col gap-4 max-h-[780px]"
            >
              <h2 className="text-base font-bold text-[#18181b]">Katalog Produk</h2>

              {/* Segmented Filter: Semua | Tiket | Add-on */}
              <div
                role="tablist"
                aria-label="Filter kategori produk"
                className="bg-[#e4e4e7] p-1 rounded-[12px] grid grid-cols-3 gap-1"
              >
                {[
                  { key: 'ALL', label: 'Semua' },
                  { key: 'TICKET', label: 'Tiket' },
                  { key: 'ADDON', label: 'Add-on' },
                ].map((tab) => {
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      disabled={eventLocked}
                      onClick={() => setActiveTab(tab.key)}
                      className={`min-h-[36px] py-1 px-2 rounded-[8px] text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        isActive
                          ? 'bg-[#fdc700] text-[#3c0366] font-medium'
                          : 'bg-[#f4f4f5] text-[#52525c] hover:bg-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick Search [F2] */}
              <input
                ref={searchInputRef}
                type="text"
                disabled={eventLocked}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari tiket atau add-on... [F2]"
                className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#e4e4e7] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none disabled:bg-[#f4f4f5] disabled:cursor-not-allowed"
              />

              {/* Catalog List */}
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {eventLocked ? (
                  <div className="py-12 px-4 text-center text-sm text-[#52525c] border border-dashed border-[#d4d4d8] rounded-[12px]">
                    Katalog produk akan tampil setelah Anda memilih acara di atas.
                  </div>
                ) : loadingData ? (
                  <div className="py-12 text-center text-sm text-[#52525c]">
                    Memuat katalog produk...
                  </div>
                ) : loadError ? (
                  <div
                    role="alert"
                    className="p-4 rounded-[12px] bg-red-50 border border-red-200 text-red-700 text-xs space-y-2"
                  >
                    <p className="font-semibold">Gagal memuat katalog:</p>
                    <p>{loadError}</p>
                    <button
                      type="button"
                      onClick={() => setReloadTick((t) => t + 1)}
                      className="min-h-[36px] px-3 py-1.5 rounded-[6px] bg-white border border-red-300 text-red-700 font-medium hover:bg-red-100 cursor-pointer"
                    >
                      Coba Lagi
                    </button>
                  </div>
                ) : filteredCatalog.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#52525c]">
                    Produk tidak ditemukan untuk acara ini.
                  </div>
                ) : (
                  filteredCatalog.map((item) => {
                    const isUnavailable = item.isUnconfigured;
                    const isSoldOut = !isUnavailable && item.stock <= 0;
                    const isDisabledItem = isUnavailable || isSoldOut;
                    const inCartQty = getCartQty(item.id, item.type);
                    const isSelected = inCartQty > 0;
                    const isTicket = item.type === 'ticket';

                    return (
                      <div
                        key={`${item.type}-${item.id}`}
                        className={`rounded-[12px] px-[18px] py-4 border flex items-center justify-between gap-3 transition-all ${
                          isDisabledItem
                            ? 'bg-[#fafafa] border-[#e4e4e7]'
                            : isSelected
                            ? 'bg-white border-[#a855f7] shadow-[0_4px_4px_rgba(130,0,219,0.1)]'
                            : 'bg-white border-[#e4e4e7] shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
                        }`}
                      >
                        <div className="flex flex-col gap-1.5 min-w-0">
                          <span
                            className={`inline-flex items-center justify-center px-2 py-0.5 rounded-[4px] text-xs font-medium w-fit ${
                              isTicket
                                ? 'bg-[#f3e8ff] text-[#6b21a8]'
                                : 'bg-[#fef9c3] text-[#854d0e]'
                            }`}
                          >
                            {item.badge}
                          </span>
                          <p
                            className={`text-sm font-medium truncate ${
                              isDisabledItem ? 'text-[#52525c]' : 'text-[#7e22ce]'
                            }`}
                          >
                            {item.name}
                          </p>
                          <p
                            className={`text-[18px] font-bold leading-tight ${
                              isDisabledItem ? 'text-[#52525c]' : 'text-[#3f3f47]'
                            }`}
                          >
                            {isUnavailable ? 'Belum diatur' : `Rp ${formatAngka(item.price)}`}
                          </p>
                          {!isDisabledItem && (
                            <p className="text-[11px] text-[#52525c]">
                              Sisa: {item.stock}
                              {isTicket ? ` · Maks. ${MAX_TICKETS_PER_TRANSACTION} tiket/transaksi` : ''}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0">
                          {isUnavailable ? (
                            <span className="px-2.5 py-1 rounded-[4px] bg-[#e4e4e7] text-xs font-medium text-[#3f3f47]">
                              Belum Tersedia
                            </span>
                          ) : isSoldOut ? (
                            <span className="px-2.5 py-1 rounded-[4px] bg-[#e4e4e7] text-xs font-medium text-[#3f3f47]">
                              Sold Out
                            </span>
                          ) : isSelected ? (
                            <div className="inline-flex items-center bg-[#f4f4f5] border border-[#e4e4e7] rounded-[6px] overflow-hidden">
                              <button
                                type="button"
                                onClick={() => handleUpdateQty(item, -1)}
                                aria-label={`Kurangi 1 ${item.name}`}
                                className="size-9 flex items-center justify-center hover:bg-[#e4e4e7] cursor-pointer"
                              >
                                <img
                                  src="/figma/d6192.svg"
                                  alt=""
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </button>
                              <span className="min-w-[28px] text-center text-sm font-medium text-[#18181b]">
                                {inCartQty}
                              </span>
                              <button
                                type="button"
                                disabled={
                                  inCartQty >= item.stock || (isTicket && ticketLimitReached)
                                }
                                onClick={() => handleUpdateQty(item, 1)}
                                aria-label={`Tambah 1 ${item.name}`}
                                className="size-9 flex items-center justify-center hover:bg-[#e4e4e7] disabled:opacity-40 cursor-pointer"
                              >
                                <img
                                  src="/figma/cdc39.svg"
                                  alt=""
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAddToCart(item)}
                              disabled={isTicket && ticketLimitReached}
                              className="min-h-[40px] px-3 py-1.5 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] inline-flex items-center gap-1 text-sm font-medium text-[#18181b] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <img
                                src="/figma/cdc39.svg"
                                alt=""
                                aria-hidden="true"
                                className="size-4"
                              />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* COLUMN 2: KERANJANG BELANJA */}
            <section
              aria-label="Keranjang Belanja"
              className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_3px_rgba(0,0,0,0.1)] flex flex-col justify-between gap-4 max-h-[780px]"
            >
              <div className="flex flex-col gap-4 min-h-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#18181b]">
                      Keranjang Belanja
                    </h2>
                    <p className="text-sm text-[#52525c] mt-0.5">
                      {totalItemsInCart} item terpilih
                    </p>
                    <p className="text-xs text-[#52525c] mt-0.5">
                      Tiket: {totalTicketsInCart}/{MAX_TICKETS_PER_TRANSACTION} per transaksi
                    </p>
                  </div>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCart}
                      className="text-xs font-medium text-[#b91c1c] hover:underline py-1 cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>

                {/* Cart Items */}
                <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                  {cart.length === 0 ? (
                    <div className="py-12 px-4 text-center text-sm text-[#52525c] border border-dashed border-[#d4d4d8] rounded-[12px]">
                      {eventLocked
                        ? 'Pilih acara terlebih dahulu untuk mulai menambahkan item.'
                        : 'Keranjang masih kosong. Pilih produk dari katalog di sebelah kiri.'}
                    </div>
                  ) : (
                    cart.map((item) => (
                      <div
                        key={`cart-${item.type}-${item.id}`}
                        className="bg-white border border-[#e4e4e7] rounded-[12px] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.05)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#18181b] truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-[#52525c] mt-0.5">
                            Rp {formatAngka(item.price)} / item
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center bg-[#f4f4f5] border border-[#e4e4e7] rounded-[6px] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(item, -1)}
                              aria-label={`Kurangi 1 ${item.name}`}
                              className="size-8 flex items-center justify-center hover:bg-[#e4e4e7] cursor-pointer"
                            >
                              <img
                                src="/figma/d6192.svg"
                                alt=""
                                aria-hidden="true"
                                className="size-3.5"
                              />
                            </button>
                            <span className="min-w-[24px] text-center text-xs font-medium text-[#18181b]">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              disabled={
                                item.qty >= item.maxStock ||
                                (item.type === 'ticket' && ticketLimitReached)
                              }
                              onClick={() => handleUpdateQty(item, 1)}
                              aria-label={`Tambah 1 ${item.name}`}
                              className="size-8 flex items-center justify-center hover:bg-[#e4e4e7] disabled:opacity-40 cursor-pointer"
                            >
                              <img
                                src="/figma/cdc39.svg"
                                alt=""
                                aria-hidden="true"
                                className="size-3.5"
                              />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item)}
                            aria-label={`Hapus ${item.name}`}
                            className="p-2 rounded-lg hover:bg-red-50 cursor-pointer"
                          >
                            <img
                              src="/figma/e9eaa.svg"
                              alt=""
                              aria-hidden="true"
                              className="size-5"
                            />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Promo + Total Tagihan Footer */}
              <div className="space-y-3 pt-2 border-t border-[#e4e4e7]">
                <form onSubmit={handleValidatePromo} className="flex gap-2">
                  <input
                    ref={promoInputRef}
                    type="text"
                    disabled={eventLocked}
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                    placeholder="Contoh: KETAWA10 [F9]"
                    className="flex-1 min-h-[40px] px-3 py-2 bg-white border border-[#e4e4e7] rounded-[8px] text-xs uppercase text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none disabled:bg-[#f4f4f5] disabled:cursor-not-allowed"
                  />
                  <button
                    type="submit"
                    disabled={eventLocked || validatingPromo || !promoCodeInput.trim()}
                    className="min-h-[40px] px-3.5 py-2 bg-[#e4e4e7] hover:bg-[#d4d4d8] text-[#18181b] text-xs font-medium rounded-[8px] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {validatingPromo ? '...' : 'Terapkan'}
                  </button>
                </form>

                {activePromo && (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-[#dcfce7] text-xs text-[#15803d]">
                    <span>
                      Potongan Rp {formatAngka(discountAmount)} ({activePromo.kode_promo})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePromo(null);
                        setPromoCodeInput('');
                      }}
                      className="font-semibold underline cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                )}
                {promoError && <p className="text-xs text-[#b91c1c]">{promoError}</p>}

                <div className="bg-white border border-[#e4e4e7] rounded-[12px] px-4 py-3.5 flex items-center justify-between">
                  <span className="text-sm font-medium text-[#18181b]">
                    Total Tagihan
                  </span>
                  <span className="text-base font-bold text-[#18181b]">
                    <span className="text-sm font-normal text-[#52525c] mr-1">Rp</span>
                    {formatAngka(totalBayar)}
                  </span>
                </div>
              </div>
            </section>

            {/* COLUMN 3: METODE PEMBAYARAN */}
            <section
              aria-label="Panel Pembayaran"
              className="bg-[#fafafa] border border-[#e4e4e7] rounded-[16px] p-6 shadow-[0_1px_3px_rgba(0,0,0,0.1)] flex flex-col justify-between gap-6 max-h-[780px]"
            >
              <div className="flex flex-col gap-5">
                <div>
                  <h2 className="text-base font-bold text-[#18181b]">
                    Metode Pembayaran
                  </h2>
                  <p className="text-sm text-[#52525c] mt-0.5">
                    Pilih metode pembayaran
                  </p>
                </div>

                {/* Segmented Payment Toggle: Tunai | QRIS */}
                <div className="bg-[#e4e4e7] p-1 rounded-[12px] grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={eventLocked}
                    onClick={() => {
                      setPaymentMethod('CASH');
                      setPaymentError('');
                    }}
                    className={`min-h-[44px] py-2 rounded-[8px] text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      paymentMethod === 'CASH'
                        ? 'bg-[#fdc700] text-[#3c0366] font-medium'
                        : 'bg-[#f4f4f5] text-[#52525c] hover:bg-white'
                    }`}
                  >
                    Tunai
                  </button>
                  <button
                    type="button"
                    disabled={eventLocked}
                    onClick={() => {
                      setPaymentMethod('QRIS');
                      setPaymentError('');
                    }}
                    className={`min-h-[44px] py-2 rounded-[8px] text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      paymentMethod === 'QRIS'
                        ? 'bg-[#fdc700] text-[#3c0366] font-medium'
                        : 'bg-[#f4f4f5] text-[#52525c] hover:bg-white'
                    }`}
                  >
                    QRIS
                  </button>
                </div>

                {paymentMethod === 'CASH' ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="cash-received"
                        className="text-sm font-medium text-[#18181b]"
                      >
                        Uang Diterima (Rp)
                      </label>
                      <input
                        ref={cashInputRef}
                        id="cash-received"
                        type="number"
                        min="0"
                        disabled={eventLocked}
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        placeholder="Contoh: 100000 [F4]"
                        className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-[#d4d4d8] rounded-[8px] text-sm text-[#18181b] placeholder:text-[#71717b] focus:border-[#9810fa] focus:outline-none disabled:bg-[#f4f4f5] disabled:cursor-not-allowed"
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <span className="text-sm font-medium text-[#18181b]">
                        Nominal Cepat
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { label: 'Uang Pas', value: totalBayar },
                          { label: '50.000', value: 50000 },
                          { label: '100.000', value: 100000 },
                          { label: '200.000', value: 200000 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={eventLocked}
                            onClick={() => setCashReceived(String(preset.value))}
                            className="min-h-[44px] px-3 py-2 bg-white hover:bg-zinc-50 border border-[#d4d4d8] rounded-[8px] text-xs font-medium text-[#18181b] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {totalBayar > 0 && cashReceived !== '' && (
                      <div
                        className={`p-3.5 rounded-[10px] border flex items-center justify-between text-sm ${
                          changeAmount < 0
                            ? 'bg-red-50 border-red-200 text-[#b91c1c]'
                            : 'bg-[#dcfce7] border-emerald-200 text-[#15803d]'
                        }`}
                      >
                        <span className="font-medium">
                          {changeAmount < 0 ? 'Uang Kurang:' : 'Uang Kembalian:'}
                        </span>
                        <span className="font-bold">
                          Rp {formatAngka(Math.abs(changeAmount))}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-white border border-[#e4e4e7] rounded-[12px] p-5 flex flex-col gap-3">
                    <p className="text-sm font-semibold text-[#18181b]">
                      QRIS Kasir Dinamis
                    </p>
                    <p className="text-xs text-[#52525c] leading-relaxed">
                      Tekan tombol <strong className="text-[#18181b]">Buat Tagihan QRIS</strong>{' '}
                      untuk membuat QR Code pembayaran sesuai total tagihan. Status pembayaran
                      akan dicek otomatis dan tiket terbit setelah pembayaran dikonfirmasi lunas.
                    </p>
                    <div className="bg-[#f4f4f5] rounded-[8px] px-3.5 py-2.5 flex items-center justify-between text-sm">
                      <span className="text-[#52525c]">Nominal QRIS</span>
                      <span className="font-bold text-[#18181b]">
                        Rp {formatAngka(totalBayar)}
                      </span>
                    </div>
                  </div>
                )}

                {paymentNotice && (
                  <div
                    role="status"
                    className="p-3 rounded-[8px] bg-[#fffbeb] border border-amber-200 text-[#92400e] text-xs"
                  >
                    {paymentNotice}
                  </div>
                )}

                {paymentError && (
                  <div
                    role="alert"
                    className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-[#b91c1c] text-xs"
                  >
                    {paymentError}
                  </div>
                )}
              </div>

              {/* Pay Button + Keyboard Shortcut Hint (SKPL KNF-04) */}
              <div className="space-y-2">
                <button
                  ref={payButtonRef}
                  type="button"
                  disabled={
                    eventLocked ||
                    processingPayment ||
                    cart.length === 0 ||
                    (paymentMethod === 'CASH' && !isCashSufficient)
                  }
                  onClick={handleProcessPayment}
                  className="w-full min-h-[48px] px-4 py-3 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-base font-medium text-[#09090b] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {processingPayment
                    ? 'Memproses...'
                    : paymentMethod === 'QRIS'
                    ? 'Buat Tagihan QRIS'
                    : 'Bayar Transaksi'}
                </button>
                <p className="text-[11px] text-[#52525c] text-center">
                  Pintasan: <kbd className="font-mono font-semibold">F2</kbd> Cari ·{' '}
                  <kbd className="font-mono font-semibold">F4</kbd> Tunai ·{' '}
                  <kbd className="font-mono font-semibold">F8</kbd> Bayar ·{' '}
                  <kbd className="font-mono font-semibold">F9</kbd> Promo
                </p>
              </div>
            </section>
          </main>
        </div>

        {/* Modal Menunggu Pembayaran QRIS (PENDING) */}
        {pendingQris && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pos-qris-title"
            className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          >
            <div className="bg-white rounded-[16px] border border-[#e4e4e7] max-w-md w-full p-6 space-y-4 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 id="pos-qris-title" className="text-lg font-bold text-[#18181b]">
                    Menunggu Pembayaran QRIS
                  </h2>
                  <p className="text-xs text-[#52525c] mt-0.5">
                    {pendingQris.event?.namaAcara || 'Transaksi Kasir'}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-[6px] bg-[#fffbeb] border border-amber-200 text-[#92400e] text-xs font-semibold shrink-0">
                  PENDING
                </span>
              </div>

              <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-[12px] p-4 flex flex-col items-center gap-3 text-center">
                {pendingQris.qrString ? (
                  <QrCodeSvg
                    value={pendingQris.qrString}
                    size={196}
                    label={`QRIS pembayaran ${pendingQris.noInvoice}`}
                    className="border border-[#e4e4e7] rounded-[8px] p-1.5 bg-white"
                  />
                ) : pendingQris.qrImageUrl ? (
                  <img
                    src={pendingQris.qrImageUrl}
                    alt={`QRIS pembayaran ${pendingQris.noInvoice}`}
                    className="w-[196px] h-[196px] object-contain border border-[#e4e4e7] rounded-[8px] p-1.5 bg-white"
                  />
                ) : null}
                <div className="space-y-1">
                  <p className="text-xs font-mono text-[#52525c]">{pendingQris.noInvoice}</p>
                  <p className="text-xl font-bold text-[#18181b]">
                    Rp {formatAngka(pendingQris.totalBayar)}
                  </p>
                  <p className="text-xs text-[#52525c]">
                    Batas waktu:{' '}
                    <span className="font-mono font-semibold text-[#18181b]">
                      {qrisMinutes}:{qrisSeconds}
                    </span>
                  </p>
                </div>
                <p className="text-xs text-[#52525c]">
                  Arahkan pembeli memindai QRIS di atas. Sistem memeriksa status otomatis setiap
                  3 detik.
                </p>
              </div>

              {pendingQris.gatewayMode === 'sandbox' && pendingQris.qrImageUrl && (
                <div className="bg-[#f3e8ff] border border-[#d8b4fe] rounded-[10px] p-3 space-y-2 text-xs">
                  <p className="font-semibold text-[#581c87]">Mode Sandbox Midtrans</p>
                  <p className="text-[#52525c]">
                    Salin URL gambar QR lalu tempel di Midtrans QRIS Simulator untuk menguji
                    pembayaran.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopySandboxQrUrl}
                      className="flex-1 min-h-[40px] px-3 py-1.5 bg-white hover:bg-[#fafafa] border border-[#c084fc] rounded-[6px] font-medium text-[#581c87] cursor-pointer"
                    >
                      {copiedSandboxUrl ? 'URL QR Tersalin' : 'Salin URL QR Sandbox'}
                    </button>
                    <a
                      href={MIDTRANS_QRIS_SIMULATOR_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[40px] px-3 py-1.5 bg-[#6b21a8] hover:bg-[#581c87] rounded-[6px] font-medium text-white inline-flex items-center justify-center text-center"
                    >
                      Buka Simulator
                    </a>
                  </div>
                </div>
              )}

              {qrisStatusNote && (
                <div
                  role="status"
                  className="p-3 rounded-[8px] bg-[#fffbeb] border border-amber-200 text-[#92400e] text-xs"
                >
                  {qrisStatusNote}
                </div>
              )}

              {qrisError && (
                <div
                  role="alert"
                  className="p-3 rounded-[8px] bg-red-50 border border-red-200 text-[#b91c1c] text-xs"
                >
                  {qrisError}
                </div>
              )}

              <div className="flex flex-col gap-2">
                {pendingQris.gatewayMode === 'simulation' ? (
                  <button
                    type="button"
                    disabled={qrisActionLoading}
                    onClick={handleConfirmQrisPaid}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-sm font-semibold text-[#09090b] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {qrisActionLoading ? 'Memproses...' : 'Konfirmasi Pembayaran Diterima'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={qrisActionLoading}
                    onClick={handleCheckQrisStatus}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-sm font-semibold text-[#09090b] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {qrisActionLoading ? 'Memeriksa...' : 'Cek Status Pembayaran'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={qrisActionLoading}
                  onClick={handleCancelQris}
                  className="w-full min-h-[44px] px-4 py-2.5 bg-white hover:bg-red-50 border border-red-200 rounded-[8px] text-sm font-medium text-[#b91c1c] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Batalkan Tagihan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Pembayaran Berhasil (Ringkas + Lipatan Opsional Kode Tiket) */}
        {showSuccessModal && successReceipt && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pos-success-title"
            className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
            onClick={() => setShowSuccessModal(false)}
          >
            <div
              className="bg-white rounded-[16px] border border-[#e4e4e7] max-w-md w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 id="pos-success-title" className="text-lg font-bold text-[#18181b]">
                    Pembayaran Berhasil
                  </h2>
                  {successReceipt.event?.namaAcara && (
                    <p className="text-xs text-[#52525c] mt-0.5">
                      {successReceipt.event.namaAcara}
                    </p>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-[6px] bg-[#dcfce7] text-[#15803d] text-xs font-semibold shrink-0">
                  LUNAS
                </span>
              </div>

              <div className="bg-[#fafafa] border border-[#e4e4e7] rounded-[12px] p-4 space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-[#52525c]">No. Invoice</span>
                  <span className="font-mono font-semibold text-[#18181b]">
                    {successReceipt.noInvoice}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#52525c]">Metode</span>
                  <span className="font-medium text-[#18181b]">
                    {successReceipt.method === 'CASH' ? 'Tunai' : 'QRIS'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#52525c]">Total Bayar</span>
                  <span className="font-bold text-[#18181b]">
                    Rp {formatAngka(successReceipt.totalBayar)}
                  </span>
                </div>
                {successReceipt.method === 'CASH' && (
                  <>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#52525c]">Tunai Diterima</span>
                      <span className="font-medium text-[#18181b]">
                        Rp {formatAngka(successReceipt.cashReceived)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 pt-1.5 border-t border-[#e4e4e7] text-[#15803d] text-base">
                      <span className="font-semibold">Kembalian</span>
                      <span className="font-bold">
                        Rp {formatAngka(successReceipt.change)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between gap-2 pt-1.5 border-t border-[#e4e4e7] text-xs">
                  <span className="text-[#52525c]">Siap Cetak</span>
                  <span className="font-semibold text-[#18181b]">
                    {issuedCount > 0
                      ? `1 Struk + ${issuedCount} Tiket (${totalPrintPages} halaman)`
                      : '1 Struk Pembelian'}
                  </span>
                </div>
              </div>

              {/* Lipatan opsional agar pop-up tetap ringkas saat pembelian tiket banyak */}
              <details className="bg-white border border-[#e4e4e7] rounded-[10px] px-3.5 py-2.5 text-xs">
                <summary className="font-medium text-[#18181b] cursor-pointer select-none py-1">
                  {issuedCount > 0
                    ? `Lihat rincian & kode tiket (${issuedCount})`
                    : 'Lihat rincian pembelian'}
                </summary>
                <div className="mt-3 pt-2.5 border-t border-[#f4f4f5] space-y-3">
                  <ul className="space-y-1 text-[#52525c]">
                    {(successReceipt.items || []).map((item, idx) => (
                      <li
                        key={`summary-${item.type}-${item.id || idx}`}
                        className="flex justify-between gap-2"
                      >
                        <span className="truncate">
                          {item.name} x{item.qty}
                        </span>
                        <span className="font-medium text-[#18181b] shrink-0">
                          Rp {formatAngka((Number(item.price) || 0) * (Number(item.qty) || 1))}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {issuedCount > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[#f4f4f5]">
                      <p className="font-semibold text-[#18181b]">Kode Tiket Terbit</p>
                      <ul className="space-y-1.5">
                        {successReceipt.tickets.map((t, idx) => (
                          <li
                            key={t.kode_tiket || idx}
                            className="flex items-center justify-between gap-2 bg-[#f4f4f5] rounded-[6px] px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-semibold text-[#18181b]">
                                {t.kode_tiket}
                              </span>
                              <span className="ml-2 text-[#52525c]">({t.tierName})</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyCode(t.kode_tiket)}
                              className="shrink-0 px-2 py-1 rounded bg-white border border-[#d4d4d8] text-[#18181b] hover:bg-zinc-50 font-medium cursor-pointer"
                            >
                              {copiedCode === t.kode_tiket ? 'Tersalin' : 'Salin'}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </details>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 min-h-[44px] px-4 py-2 bg-white border border-[#d4d4d8] rounded-[8px] text-sm font-medium text-[#18181b] hover:bg-zinc-50 cursor-pointer"
                >
                  Cetak Struk
                </button>
                <button
                  type="button"
                  onClick={() => setShowSuccessModal(false)}
                  className="flex-1 min-h-[44px] px-4 py-2 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-sm font-medium text-[#09090b] cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dokumen Cetak Multi-Halaman (Halaman 1 Struk + Halaman 2..N+1 Lembar Tiket) */}
      <PosPrintDocument receipt={successReceipt} />
    </>
  );
}
