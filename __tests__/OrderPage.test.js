import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import OrderPage from '@/app/order/page';

const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    prefetch: jest.fn(),
    back: jest.fn(),
  }),
}));

describe('OrderPage Component - Pemesanan Mandiri Online', () => {
  const mockEvents = [
    {
      id: 1,
      namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
      tanggalAcara: '05/04/2027',
      jamMulai: '19.00',
      lokasi: 'Purwokerto',
      isEventActive: true,
    },
    {
      id: 2,
      namaAcara: 'DPR MERAKYAT',
      tanggalAcara: '12/06/2027',
      jamMulai: '20.00',
      lokasi: 'Banyumas',
      isEventActive: true,
    },
  ];

  const mockTicketsEvent1 = [
    { id: 2, event_id: 1, tier: 'Regular', harga: 75000, total_kuota: 150, sisa_kuota: 120 },
    { id: 4, event_id: 1, tier: 'VIP', harga: 150000, total_kuota: 50, sisa_kuota: 25 },
    { id: 5, event_id: 1, tier: 'VVIP', harga: 250000, total_kuota: 20, sisa_kuota: 0 },
  ];

  const mockTicketsEvent2 = [
    { id: 10, event_id: 2, tier: 'Regular', harga: 50000, total_kuota: 100, sisa_kuota: 100 },
    { id: 11, event_id: 2, tier: 'VIP', harga: 0, total_kuota: 0, sisa_kuota: 0 },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();

    global.fetch = jest.fn((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/event')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: mockEvents[0],
              events: mockEvents,
            }),
        });
      }
      if (urlStr.includes('/api/tickets?eventId=2')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockTicketsEvent2 }),
        });
      }
      if (urlStr.includes('/api/tickets')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockTicketsEvent1 }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, data: [] }),
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    sessionStorage.clear();
  });

  it('harus merender header Order, info acara terpilih, dan tanpa tab Early Bird / Batch 1 / Batch 2', async () => {
    render(<OrderPage />);

    await waitFor(() => {
      expect(screen.getByText('Regular')).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { level: 1, name: /Order/i })).toBeInTheDocument();
    expect(screen.getByText(/Langkah 1 dari 5/i)).toBeInTheDocument();
    expect(screen.getByText(/Pilih Tiket/i)).toBeInTheDocument();
    expect(screen.getByText(/Acara Terpilih/i)).toBeInTheDocument();

    // Tab Early Bird / Batch 1 / Batch 2 sudah dihapus
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Early Bird$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Batch 1$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Batch 2$/i)).not.toBeInTheDocument();

    // Nama jenis tiket tampil 1 kali pada kartu (tidak terduplikasi di sisi kanan)
    expect(screen.getAllByText('Regular')).toHaveLength(1);
    expect(screen.getAllByText('VIP')).toHaveLength(1);
    expect(screen.getAllByText('VVIP')).toHaveLength(1);
  });

  it('harus memuat dan menampilkan tier tiket dengan status Available dan Sold Out', async () => {
    render(<OrderPage />);

    await waitFor(() => {
      expect(screen.getByText('VIP')).toBeInTheDocument();
    });

    expect(screen.getByText(/Sisa 120/i)).toBeInTheDocument();
    expect(screen.getByText(/Sisa 25/i)).toBeInTheDocument();
    expect(screen.getByText(/Sold Out/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Available/i).length).toBe(2);
  });

  it('harus mengoperasikan stepper kuantitas tiket dan membatasi maksimal 4 tiket total per transaksi lintas kategori', async () => {
    render(<OrderPage />);

    await waitFor(() => {
      expect(screen.getByText('VIP')).toBeInTheDocument();
    });

    const continueBtn = screen.getByRole('button', { name: /^Next$/i });
    expect(continueBtn).toBeDisabled();

    // Pilih 2 Regular + 2 VIP = 4 tiket total -> tombol + kedua kategori harus disabled
    const selectButtons = screen.getAllByRole('button', { name: /\+ Pilih/i });
    fireEvent.click(selectButtons[0]); // Regular = 1
    const incRegularBtn = screen.getByRole('button', { name: /Tambah 1 Regular/i });
    fireEvent.click(incRegularBtn); // Regular = 2

    fireEvent.click(screen.getByRole('button', { name: /\+ Pilih/i })); // VIP = 1
    const incVipBtn = screen.getByRole('button', { name: /Tambah 1 VIP/i });
    fireEvent.click(incVipBtn); // VIP = 2 (total = 4)

    expect(incRegularBtn).toBeDisabled();
    expect(incVipBtn).toBeDisabled();
    expect(screen.getByText(/Batas 4 tiket per transaksi tercapai/i)).toBeInTheDocument();
    expect(screen.getByText(/450\.000/)).toBeInTheDocument();

    // Kurangi 2 VIP, lalu tambah Regular sampai 4 -> tombol + Pilih pada VIP harus disabled
    const decVipBtn = screen.getByRole('button', { name: /Kurangi 1 VIP/i });
    fireEvent.click(decVipBtn);
    fireEvent.click(decVipBtn);

    fireEvent.click(incRegularBtn); // Regular = 3
    fireEvent.click(incRegularBtn); // Regular = 4
    expect(incRegularBtn).toBeDisabled();
    expect(screen.getByRole('button', { name: /\+ Pilih/i })).toBeDisabled();
    expect(screen.getByText(/300\.000/)).toBeInTheDocument();

    const decRegularBtn = screen.getByRole('button', { name: /Kurangi 1 Regular/i });
    fireEvent.click(decRegularBtn);
    expect(screen.getByText(/225\.000/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ Pilih/i })).not.toBeDisabled();
  });

  it('harus menyimpan acara & tiket ke sessionStorage, mendukung ganti acara, dan menandai tiket Rp 0/kuota 0 sebagai Belum Tersedia', async () => {
    render(<OrderPage />);

    await waitFor(() => {
      expect(screen.getByText('VIP')).toBeInTheDocument();
    });

    // Pilih tiket VIP pada Acara 1
    const selectButtons = screen.getAllByRole('button', { name: /\+ Pilih/i });
    fireEvent.click(selectButtons[1]);
    expect(screen.getByRole('button', { name: /^Next$/i })).not.toBeDisabled();

    // Ganti acara ke Acara 2 (DPR MERAKYAT) -> keranjang lama di-reset & memuat tiket Acara 2
    fireEvent.change(screen.getByLabelText(/Ganti acara/i), { target: { value: '2' } });

    await waitFor(() => {
      expect(screen.getByText(/Belum Tersedia/i)).toBeInTheDocument();
    });

    expect(mockReplace).toHaveBeenCalledWith('/order?eventId=2');
    expect(screen.getByRole('button', { name: /^Next$/i })).toBeDisabled();
    expect(screen.getByText(/Sisa 100/i)).toBeInTheDocument();

    // Pilih tiket Regular Acara 2 dan lanjut ke /order/addons?eventId=2
    fireEvent.click(screen.getByRole('button', { name: /\+ Pilih/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));

    expect(mockPush).toHaveBeenCalledWith('/order/addons?eventId=2');
    const savedTickets = JSON.parse(sessionStorage.getItem('impal_order_tickets'));
    expect(savedTickets).toEqual({ 10: 1 });
    const savedEvent = JSON.parse(sessionStorage.getItem('impal_order_event'));
    expect(savedEvent.id).toBe(2);
  });
});
