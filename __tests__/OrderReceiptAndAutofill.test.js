import '@testing-library/jest-dom';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import OrderCheckoutPage from '@/app/order/checkout/page';
import OrderReceiptPage from '@/app/order/receipt/[invoice]/page';
import { downloadOrderTicketPdf } from '@/lib/ticketPdf';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, replace: mockReplace };

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

jest.mock('@/lib/ticketPdf', () => ({
  downloadOrderTicketPdf: jest.fn().mockResolvedValue(undefined),
}));

describe('Auto-Fill Checkout User Login (Langkah 3) & Struk/PDF (Langkah 5)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  it('mengisi otomatis Nama Lengkap dan Email di Langkah 3 saat user sudah login', async () => {
    sessionStorage.setItem(
      'impal_order_tickets_data',
      JSON.stringify([{ id: 1, tier: 'VIP', harga: 150000, qty: 1 }])
    );
    global.fetch = jest.fn((url) => {
      if (String(url).includes('/api/auth/me')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              authenticated: true,
              data: {
                id: 8,
                username: 'dimasramadhani330@gmail.com',
                role: 'customer',
                nama: 'Dimas Ramadhani',
              },
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true }),
      });
    });

    render(<OrderCheckoutPage />);

    expect(screen.getByText(/Langkah 3 dari 5/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByLabelText(/Nama Lengkap/i)).toHaveValue('Dimas Ramadhani');
      expect(screen.getByLabelText(/Email/i)).toHaveValue('dimasramadhani330@gmail.com');
    });
    expect(screen.getByText(/Dari akun Anda/i)).toBeInTheDocument();
  });

  it('merender Langkah 5 Struk Detail Pemesanan tanpa QR pembayaran, daftar E-Tiket + Salin, dan Unduh PDF / Cetak', async () => {
    const writeTextMock = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    const printSpy = jest.spyOn(window, 'print').mockImplementation(() => {});

    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              no_invoice: 'INV-PAID-500',
              waktu_transaksi: '2026-12-10T13:00:00',
              nama_pemesan: 'Dimas Ramadhani',
              email_pemesan: 'dimasramadhani330@gmail.com',
              no_telp_pemesan: '08123456789',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PAID',
              total_bayar: 252000,
              event: {
                id: 1,
                namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
                tanggalAcara: '05/04/2027',
                jamMulai: '19.00',
                lokasi: 'Purwokerto',
              },
              items: [
                { id: 3, type: 'ticket', name: 'Tiket VVIP', tierName: 'VVIP', price: 250000, qty: 1, subtotal: 250000 },
              ],
              tickets: [
                {
                  kode_tiket: 'TKT-1ABE835C',
                  qr_code_hash: 'QRHASH-1',
                  tierName: 'VVIP',
                },
              ],
            },
          }),
      })
    );

    await act(async () => {
      render(<OrderReceiptPage params={Promise.resolve({ invoice: 'INV-PAID-500' })} />);
    });

    await waitFor(() => {
      expect(screen.getByText(/Langkah 5 dari 5/i)).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: /Pembayaran Berhasil/i })).toBeInTheDocument();
    });

    // Pastikan QR pembayaran tidak ada lagi
    expect(screen.queryByRole('img', { name: /QR Code pembayaran/i })).not.toBeInTheDocument();

    const strukSection = screen.getByRole('region', { name: /Struk Detail Pemesanan/i });
    expect(within(strukSection).getByText('INV-PAID-500')).toBeInTheDocument();
    expect(within(strukSection).getByText('Tiket VVIP')).toBeInTheDocument();
    expect(within(strukSection).getByText('Dimas Ramadhani')).toBeInTheDocument();
    expect(within(strukSection).getByText(/Rp 252\.000/i)).toBeInTheDocument();

    const ticketSection = screen.getByRole('region', { name: /Daftar Kode E-Tiket/i });
    expect(within(ticketSection).getAllByText('TKT-1ABE835C').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(within(ticketSection).getByRole('button', { name: /Salin kode tiket TKT-1ABE835C/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('TKT-1ABE835C');
      expect(screen.getByText('Tersalin')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unduh E-Tiket \(PDF\)/i }));
    await waitFor(() => {
      expect(downloadOrderTicketPdf).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /Cetak Struk & Tiket/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('mengarahkan kembali ke Langkah 4 (/order/success/[invoice]) jika status transaksi masih PENDING', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              no_invoice: 'INV-STILL-PENDING',
              status_transaksi: 'PENDING',
              total_bayar: 77000,
            },
          }),
      })
    );

    await act(async () => {
      render(<OrderReceiptPage params={Promise.resolve({ invoice: 'INV-STILL-PENDING' })} />);
    });

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/order/success/INV-STILL-PENDING');
    });
  });
});
