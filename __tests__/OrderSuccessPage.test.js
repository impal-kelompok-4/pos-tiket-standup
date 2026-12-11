import '@testing-library/jest-dom';
import { act, render, screen, waitFor } from '@testing-library/react';
import OrderSuccessPage from '@/app/order/success/[invoice]/page';

const mockReplace = jest.fn();
const mockRouter = { push: jest.fn(), replace: mockReplace };

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

describe('OrderSuccessPage Component - Langkah 4 Pembayaran', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    sessionStorage.clear();
  });

  it('menampilkan Langkah 4 dari 5, Menunggu Pembayaran, QR pembayaran, dan countdown saat PENDING', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              no_invoice: 'INV-PENDING-001',
              nama_pemesan: 'Budi Pending',
              email_pemesan: 'budi@mail.com',
              no_telp_pemesan: '081234567890',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PENDING',
              total_bayar: 77000,
              tickets: [],
            },
          }),
      })
    );

    await act(async () => {
      render(<OrderSuccessPage params={Promise.resolve({ invoice: 'INV-PENDING-001' })} />);
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/transactions?invoice=INV-PENDING-001&include_tickets=true&include_event=true&include_tier=true&include_details=true&sync_gateway=true'
      );
      expect(screen.getByText('Budi Pending')).toBeInTheDocument();
    });

    expect(screen.getByText(/Langkah 4 dari 5/i)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /Menunggu Pembayaran/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Selesaikan pembayaran dalam:/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /QR Code pembayaran INV-PENDING-001/i })).toBeInTheDocument();
    expect(screen.getByText('77.000')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('otomatis berpindah ke Langkah 5 (/order/receipt/[invoice]) dan tidak menampilkan QR pembayaran saat status PAID', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              no_invoice: 'INV-PAID-001',
              nama_pemesan: 'Andi Lunas',
              email_pemesan: 'andi@mail.com',
              no_telp_pemesan: '081234567899',
              status_transaksi: 'PAID',
              total_bayar: 152000,
              tickets: [
                {
                  kode_tiket: 'TKT-DEMO0001',
                  qr_code_hash: 'QRHASH-DEMO-001',
                  status_kehadiran: 'Belum Hadir',
                },
              ],
            },
          }),
      })
    );

    await act(async () => {
      render(<OrderSuccessPage params={Promise.resolve({ invoice: 'INV-PAID-001' })} />);
    });

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/order/receipt/INV-PAID-001');
    });

    expect(
      screen.queryByRole('img', { name: /QR Code pembayaran/i })
    ).not.toBeInTheDocument();
  });

  it('menampilkan Pembayaran Kedaluwarsa saat status EXPIRED', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              no_invoice: 'INV-EXP-001',
              nama_pemesan: 'Citra Expired',
              email_pemesan: 'citra@mail.com',
              no_telp_pemesan: '081200000000',
              status_transaksi: 'EXPIRED',
              total_bayar: 77000,
              tickets: [],
            },
          }),
      })
    );

    await act(async () => {
      render(<OrderSuccessPage params={Promise.resolve({ invoice: 'INV-EXP-001' })} />);
    });

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Pembayaran Kedaluwarsa/i })
      ).toBeInTheDocument();
    });

    expect(screen.getByText('EXPIRED')).toBeInTheDocument();
    expect(screen.getByText(/Kuota tiket telah dikembalikan/i)).toBeInTheDocument();
  });

  it('menampilkan QRIS tersimpan dari database & helper Mode Sandbox saat gateway_mode sandbox', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              no_invoice: 'INV-SB-001',
              nama_pemesan: 'Dina Sandbox',
              email_pemesan: 'dina@mail.com',
              no_telp_pemesan: '081299990000',
              metode_pembayaran: 'QRIS',
              status_transaksi: 'PENDING',
              total_bayar: 77000,
              gateway_mode: 'sandbox',
              payment_qr_string: '000201010212QRIS-DB-SB-001',
              payment_qr_url: 'https://api.sandbox.midtrans.com/v2/qris/tx-sb/qr-code',
              tickets: [],
            },
          }),
      })
    );

    await act(async () => {
      render(<OrderSuccessPage params={Promise.resolve({ invoice: 'INV-SB-001' })} />);
    });

    await waitFor(() => {
      expect(screen.getByText(/Mode Sandbox Midtrans/i)).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Salin URL QR Sandbox/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cek Status Pembayaran/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /QR Code pembayaran INV-SB-001/i })).toBeInTheDocument();
  });

  it('menampilkan Nomor Virtual Account & tautan Simulator VA Midtrans saat metode VA sandbox', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              no_invoice: 'INV-VA-SB-001',
              nama_pemesan: 'Rudi VA',
              email_pemesan: 'rudi@mail.com',
              no_telp_pemesan: '081277778888',
              metode_pembayaran: 'VA',
              status_transaksi: 'PENDING',
              total_bayar: 152000,
              gateway_mode: 'sandbox',
              payment_va_number: '11223344556677',
              payment_va_bank: 'bca',
              tickets: [],
            },
          }),
      })
    );

    await act(async () => {
      render(<OrderSuccessPage params={Promise.resolve({ invoice: 'INV-VA-SB-001' })} />);
    });

    await waitFor(() => {
      expect(screen.getByText('11223344556677')).toBeInTheDocument();
    });

    expect(screen.getByText(/Virtual Account bca/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Buka Simulator VA/i })).toHaveAttribute(
      'href',
      'https://simulator.sandbox.midtrans.com/bca/va/index'
    );
  });
});
