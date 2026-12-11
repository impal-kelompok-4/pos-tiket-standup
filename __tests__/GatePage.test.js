import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import GatePage from '@/app/gate/page';

const EVENTS = [
  { id: 1, namaAcara: 'Ceritane Ruwet', isEventActive: true },
  { id: 2, namaAcara: 'DPR MERAKYAT', isEventActive: true },
];

const HISTORY_ROWS = [
  { id: 3, waktu: '2026-12-10T08:30:00', kodeTiket: 'TKT-C', kategori: 'VIP', hasil: 'USED' },
  { id: 2, waktu: '2026-12-10T08:20:00', kodeTiket: 'TKT-A', kategori: 'Regular', hasil: 'VALID' },
  { id: 1, waktu: '2026-12-10T08:10:00', kodeTiket: 'TKT-B', kategori: 'Regular', hasil: 'NOT_FOUND' },
];

function jsonResponse(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
}

function mockGateFetch({ verify, history = [], summary } = {}) {
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.startsWith('/api/event')) return jsonResponse({ success: true, events: EVENTS });
    if (u.startsWith('/api/auth/me'))
      return jsonResponse({ success: true, data: { username: 'petugas_gate1' } });
    if (u.startsWith('/api/gate/history')) {
      return jsonResponse({
        success: true,
        data: history,
        summary: summary || {
          totalTiket: 370,
          checkedIn: 148,
          totalScan: history.length,
          berhasil: history.filter((r) => r.hasil === 'VALID').length,
          ditolak: history.filter((r) => r.hasil !== 'VALID').length,
        },
      });
    }
    if (u === '/api/gate/verify') return verify ? verify() : jsonResponse({ success: true });
    return jsonResponse({ success: true });
  });
}

async function selectEvent(id = '1') {
  const select = await screen.findByLabelText(/Acara yang berlangsung/i);
  await waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
  fireEvent.change(select, { target: { value: id } });
}

describe('GatePage Component - Gate Scanner Check-in', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('mengunci input, kamera, dan demo sampai petugas memilih acara', async () => {
    mockGateFetch();
    render(<GatePage />);

    expect(screen.getByRole('heading', { level: 1, name: /Scanner Tiket/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Masukkan Kode Tiket/i })).toBeInTheDocument();
    expect(screen.getByText(/Pindai QR Code Tiket/i)).toBeInTheDocument();
    expect(screen.getByText(/Hasil Validasi Tiket/i)).toBeInTheDocument();
    expect(screen.getByText(/Pengunjung Masuk/i)).toBeInTheDocument();

    expect(screen.getByPlaceholderText(/STUP-042-01/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: /Nyalakan Kamera/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Validasi$/i })).toBeDisabled();

    await waitFor(() =>
      expect(screen.getByText(/Pilih acara terlebih dahulu/i)).toBeInTheDocument()
    );

    await selectEvent('1');
    expect(screen.getByPlaceholderText(/STUP-042-01/i)).toBeEnabled();
    expect(screen.getByRole('button', { name: /Nyalakan Kamera/i })).toBeEnabled();
  });

  it('menampilkan jumlah pengunjung nyata dan nama petugas dari server', async () => {
    mockGateFetch();
    render(<GatePage />);
    await selectEvent('1');

    await waitFor(() =>
      expect(screen.getByLabelText(/Jumlah pengunjung masuk/i)).toHaveTextContent('148')
    );
    expect(screen.getByText(/dari 370 tiket terbit/i)).toBeInTheDocument();
    expect(await screen.findByText('petugas_gate1')).toBeInTheDocument();
  });

  it('mengirim eventId dan sumber saat memvalidasi tiket sah (200)', async () => {
    mockGateFetch({
      verify: () =>
        jsonResponse({
          success: true,
          message: 'Check-in berhasil! Selamat menikmati pertunjukan',
          data: { isValid: true, status: 'VALID', ticketCode: 'TKT-BATCH1-003', tierName: 'VIP' },
        }),
    });

    render(<GatePage />);
    await selectEvent('2');
    fireEvent.change(screen.getByPlaceholderText(/STUP-042-01/i), {
      target: { value: 'QRHASH-3c4e5f6a-003' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Validasi$/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/gate/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrPayload: 'QRHASH-3c4e5f6a-003', eventId: 2, source: 'manual' }),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: /Tiket valid/i })).toBeInTheDocument();
    });
    // riwayat dimuat ulang setelah scan
    await waitFor(() => {
      const historyCalls = global.fetch.mock.calls.filter(([u]) =>
        String(u).startsWith('/api/gate/history?eventId=2')
      );
      expect(historyCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('menampilkan hasil tiket sudah dipakai (409)', async () => {
    mockGateFetch({
      verify: () =>
        jsonResponse(
          {
            success: false,
            message: 'Tiket ini sudah pernah digunakan untuk check-in sebelumnya!',
            data: { status: 'USED', ticketCode: 'TKT-BATCH1-001' },
          },
          409
        ),
    });

    render(<GatePage />);
    await selectEvent('1');
    fireEvent.change(screen.getByPlaceholderText(/STUP-042-01/i), {
      target: { value: 'QRHASH-8f9d2a1b-001' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Validasi$/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: /Tiket sudah digunakan/i })).toBeInTheDocument();
      expect(screen.getByText(/Proteksi Anti-Double Check-in Aktif!/i)).toBeInTheDocument();
    });
  });

  it('menolak tiket acara lain (422) dengan pesan yang jelas', async () => {
    mockGateFetch({
      verify: () =>
        jsonResponse(
          {
            success: false,
            message: 'Tiket ini untuk acara "DPR MERAKYAT", bukan acara yang dipilih.',
            data: { status: 'WRONG_EVENT', ticketCode: 'TKT-X-001', eventName: 'DPR MERAKYAT' },
          },
          422
        ),
    });

    render(<GatePage />);
    await selectEvent('1');
    fireEvent.change(screen.getByPlaceholderText(/STUP-042-01/i), {
      target: { value: 'QRHASH-3c4e5f6a-003' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Validasi$/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: /Tiket untuk acara lain/i })).toBeInTheDocument();
      expect(screen.getByText(/bukan acara yang dipilih/i)).toBeInTheDocument();
    });
  });

  it('menampilkan tiket palsu (404)', async () => {
    mockGateFetch({
      verify: () =>
        jsonResponse({ success: false, message: 'Tiket palsu atau tidak terdaftar', data: { status: 'NOT_FOUND' } }, 404),
    });

    render(<GatePage />);
    await selectEvent('1');
    fireEvent.change(screen.getByPlaceholderText(/STUP-042-01/i), {
      target: { value: 'QRHASH-INVALID-000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Validasi$/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: /Tiket tidak terdaftar/i })).toBeInTheDocument();
    });
  });

  describe('Riwayat', () => {
    async function openRiwayat() {
      render(<GatePage />);
      await selectEvent('1');
      fireEvent.click(screen.getAllByRole('button', { name: /^Riwayat$/i })[0]);
      await screen.findByLabelText(/^Acara$/i);
    }

    function bodyCodes() {
      const rows = screen.getAllByRole('row').slice(1);
      return rows.map((r) => within(r).getAllByRole('cell')[2].textContent);
    }

    it('menyinkronkan dropdown acara secara dua arah antara Scanner Tiket dan Riwayat', async () => {
      mockGateFetch({ history: HISTORY_ROWS });
      await openRiwayat();

      const select = screen.getByLabelText(/^Acara$/i);
      expect(select).toHaveValue('1');

      fireEvent.change(select, { target: { value: '2' } });
      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith('/api/gate/history?eventId=2');
      });
      // Pilihan acara di Scanner Tiket otomatis ikut berubah ke acara 2
      fireEvent.click(screen.getAllByRole('button', { name: /^Scanner Tiket$/i })[0]);
      expect(await screen.findByLabelText(/Acara yang berlangsung/i)).toHaveValue('2');
    });

    it('mengurutkan berdasarkan waktu terbaru dan terlama', async () => {
      mockGateFetch({ history: HISTORY_ROWS });
      await openRiwayat();

      await waitFor(() => expect(bodyCodes()).toEqual(['TKT-C', 'TKT-A', 'TKT-B']));
      fireEvent.click(screen.getByRole('button', { name: /Waktu: Terbaru/i }));
      expect(bodyCodes()).toEqual(['TKT-B', 'TKT-A', 'TKT-C']);
      expect(screen.getByRole('button', { name: /Waktu: Terlama/i })).toBeInTheDocument();
    });

    it('sort A-Z terpisah dari sort waktu', async () => {
      mockGateFetch({ history: HISTORY_ROWS });
      await openRiwayat();

      await waitFor(() => expect(bodyCodes()).toHaveLength(3));
      fireEvent.click(screen.getByRole('button', { name: /Sort A-Z/i }));
      expect(bodyCodes()).toEqual(['TKT-A', 'TKT-B', 'TKT-C']);
      fireEvent.click(screen.getByRole('button', { name: /Sort A-Z/i }));
      expect(bodyCodes()).toEqual(['TKT-C', 'TKT-B', 'TKT-A']);
      expect(screen.getByRole('button', { name: /Sort Z-A/i })).toBeInTheDocument();
    });

    it('memfilter hasil berhasil atau ditolak dengan dropdown terpisah', async () => {
      mockGateFetch({ history: HISTORY_ROWS });
      await openRiwayat();

      await waitFor(() => expect(bodyCodes()).toHaveLength(3));
      const filter = screen.getByLabelText(/^Hasil$/i);
      fireEvent.change(filter, { target: { value: 'ok' } });
      expect(bodyCodes()).toEqual(['TKT-A']);
      fireEvent.change(filter, { target: { value: 'rejected' } });
      expect(bodyCodes()).toEqual(['TKT-C', 'TKT-B']);
      fireEvent.change(filter, { target: { value: 'all' } });
      expect(bodyCodes()).toHaveLength(3);
    });
  });
});
