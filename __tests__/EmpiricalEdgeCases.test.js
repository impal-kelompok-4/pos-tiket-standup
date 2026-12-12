import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PosPage from '@/app/pos/page';
import OrderPage from '@/app/order/page';
import OrderAddonsPage from '@/app/order/addons/page';
import OrderCheckoutPage from '@/app/order/checkout/page';
import GatePage from '@/app/gate/page';

function gateFetch(verify, summary = {}) {
  const ok = (body, status = 200) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.startsWith('/api/event'))
      return ok({ success: true, events: [{ id: 1, namaAcara: 'Ceritane Ruwet', isEventActive: true }] });
    if (u.startsWith('/api/auth/me')) return ok({ success: true, data: { username: 'petugas_gate1' } });
    if (u.startsWith('/api/gate/history'))
      return ok({
        success: true,
        data: [],
        summary: { totalTiket: 10, checkedIn: 0, totalScan: 0, berhasil: 0, ditolak: 0, ...summary },
      });
    if (u === '/api/gate/verify') return verify();
    return ok({ success: true });
  });
}

async function chooseGateEvent() {
  const select = await screen.findByLabelText(/Acara yang berlangsung/i);
  await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1));
  fireEvent.change(select, { target: { value: '1' } });
}

import AdminDashboardPage from '@/app/admin/page';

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

describe('Empirical Challenger - Edge Case Verification Suite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    sessionStorage.clear();
  });

async function choosePosEvent() {
  const select = await screen.findByLabelText(/Acara yang berlangsung/i);
  await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1));
  fireEvent.change(select, { target: { value: '1' } });
}

  describe('1. Empty Cart Checkout Prevention', () => {
    it('[PoS] Tombol Bayar Transaksi wajib disabled saat keranjang kosong dan tidak mengirim fetch', async () => {
      global.fetch = jest.fn((url) => {
        const urlStr = String(url);
        if (urlStr.includes('/api/event')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                events: [{ id: 1, namaAcara: 'Ceritane Ruwet', isEventActive: true }],
              }),
          });
        }
        if (urlStr.includes('/api/tickets')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                data: [{ id: 1, tier: 'Batch 1', harga: 75000, sisa_kuota: 10 }],
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: [] }),
        });
      });

      render(<PosPage />);
      await choosePosEvent();
      await waitFor(() => {
        expect(screen.getByText('Tiket Batch 1')).toBeInTheDocument();
      });

      const payButton = screen.getByRole('button', { name: /Bayar Transaksi/i });
      expect(payButton).toBeDisabled();
      fireEvent.click(payButton);

      expect(global.fetch).not.toHaveBeenCalledWith(
        expect.stringContaining('/api/transactions'),
        expect.anything()
      );
    });

    it('[Online Order Checkout] Form submit diblokir dan tombol submit disabled jika keranjang kosong', () => {
      sessionStorage.setItem('impal_order_tickets_data', JSON.stringify([]));
      sessionStorage.setItem('impal_order_addons_data', JSON.stringify([]));
      global.fetch = jest.fn();

      render(<OrderCheckoutPage />);

      expect(screen.getByText(/Belum ada item dipilih/i)).toBeInTheDocument();

      const submitBtn = screen.getByRole('button', { name: /^Bayar$/i });
      expect(submitBtn).toBeDisabled();
      fireEvent.click(submitBtn);

      expect(global.fetch).not.toHaveBeenCalledWith(
        expect.stringContaining('/api/checkout'),
        expect.anything()
      );
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('[Online Order Page] Tombol Next disabled saat belum ada tiket dipilih', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: [
                { id: 1, tier: 'Batch 1', harga: 75000, sisa_kuota: 10 },
                { id: 2, tier: 'VIP', harga: 150000, sisa_kuota: 5 },
              ],
            }),
        })
      );

      render(<OrderPage />);
      await waitFor(() => {
        expect(screen.getByText('VIP')).toBeInTheDocument();
      });

      const continueBtn = screen.getByRole('button', { name: /^Next$/i });
      expect(continueBtn).toBeDisabled();
      fireEvent.click(continueBtn);
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe('2. Cash Amount Lower Than Total (PoS Cashier)', () => {
    it('[PoS] Menampilkan banner "Uang Kurang" dan tombol bayar tetap disabled jika uang tunai < total', async () => {
      global.fetch = jest.fn((url) => {
        const urlStr = String(url);
        if (urlStr.includes('/api/event')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                events: [{ id: 1, namaAcara: 'Ceritane Ruwet', isEventActive: true }],
              }),
          });
        }
        if (urlStr.includes('/api/tickets')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                data: [{ id: 1, tier: 'Batch 1', harga: 100000, sisa_kuota: 10 }],
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: [] }),
        });
      });

      render(<PosPage />);
      await choosePosEvent();
      await waitFor(() => {
        expect(screen.getByText('Tiket Batch 1')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Add/i }));
      expect(screen.getByText(/1 item terpilih/i)).toBeInTheDocument();

      const cashInput = screen.getByPlaceholderText(/Contoh: 100000/i);
      const payButton = screen.getByRole('button', { name: /Bayar Transaksi/i });

      fireEvent.change(cashInput, { target: { value: '50000' } });
      expect(screen.getByText(/Uang Kurang:/i)).toBeInTheDocument();
      expect(payButton).toBeDisabled();

      fireEvent.change(cashInput, { target: { value: '100000' } });
      expect(screen.getByText(/Uang Kembalian:/i)).toBeInTheDocument();
      expect(payButton).not.toBeDisabled();
    });

    it('[PoS] Menolak input tunai bernilai negatif atau karakter non-numerik', async () => {
      global.fetch = jest.fn((url) => {
        const urlStr = String(url);
        if (urlStr.includes('/api/event')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                events: [{ id: 1, namaAcara: 'Ceritane Ruwet', isEventActive: true }],
              }),
          });
        }
        if (urlStr.includes('/api/tickets')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                data: [{ id: 1, tier: 'Batch 1', harga: 50000, sisa_kuota: 10 }],
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: [] }),
        });
      });

      render(<PosPage />);
      await choosePosEvent();
      await waitFor(() => {
        expect(screen.getByText('Tiket Batch 1')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Add/i }));

      const cashInput = screen.getByPlaceholderText(/Contoh: 100000/i);
      const payButton = screen.getByRole('button', { name: /Bayar Transaksi/i });

      fireEvent.change(cashInput, { target: { value: '-20000' } });
      expect(payButton).toBeDisabled();

      fireEvent.change(cashInput, { target: { value: 'abcxyz' } });
      expect(payButton).toBeDisabled();
    });
  });

  describe('3. Boundary Conditions on Ticket Quantities (Max 4 & Stock Limits)', () => {
    it('[Online Order] Stepper tiket dibatasi maksimal 4 lembar meskipun sisa kuota melimpah', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: [{ id: 10, tier: 'VIP', harga: 150000, sisa_kuota: 50 }],
            }),
        })
      );

      render(<OrderPage />);
      await waitFor(() => {
        expect(screen.getByText('VIP')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /\+ Pilih/i }));
      const plusBtn = screen.getByRole('button', { name: /Tambah 1 VIP/i });

      fireEvent.click(plusBtn);
      fireEvent.click(plusBtn);
      fireEvent.click(plusBtn);
      expect(plusBtn).toBeDisabled();
    });

    it('[Online Order] Stepper tiket dibatasi oleh sisa kuota jika kuota < 4', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: [{ id: 11, tier: 'VVIP Langka', harga: 250000, sisa_kuota: 2 }],
            }),
        })
      );

      render(<OrderPage />);
      await waitFor(() => {
        expect(screen.getByText('VVIP Langka')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /\+ Pilih/i }));
      const plusBtn = screen.getByRole('button', { name: /Tambah 1 VVIP Langka/i });

      fireEvent.click(plusBtn);
      expect(plusBtn).toBeDisabled();
    });

    it('[Online Order] Pengurangan kuantitas hingga 0 menghapus tiket dari keranjang', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: [{ id: 12, tier: 'VIP', harga: 100000, sisa_kuota: 20 }],
            }),
        })
      );

      render(<OrderPage />);
      await waitFor(() => {
        expect(screen.getByText('VIP')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /\+ Pilih/i }));
      fireEvent.click(screen.getByRole('button', { name: /Kurangi 1 VIP/i }));
      expect(screen.getByRole('button', { name: /\+ Pilih/i })).toBeInTheDocument();
    });
  });

  describe('4. Invalid & Expired Promo Codes Handling', () => {
    it('[PoS] Menolak kode promo kadaluarsa/habis (OPENING10) tanpa crash', async () => {
      global.fetch = jest.fn((url) => {
        const urlStr = String(url);
        if (urlStr.includes('/api/event')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                events: [{ id: 1, namaAcara: 'Ceritane Ruwet', isEventActive: true }],
              }),
          });
        }
        if (urlStr.includes('/api/tickets')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                data: [{ id: 1, tier: 'Batch 1', harga: 100000, sisa_kuota: 10 }],
              }),
          });
        }
        if (urlStr.includes('/api/promos/validate')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: false,
                valid: false,
                discount: 0,
                message: 'Voucher promo "OPENING10" telah kadaluarsa atau kuota habis.',
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: [] }),
        });
      });

      render(<PosPage />);
      await choosePosEvent();
      await waitFor(() => {
        expect(screen.getByText('Tiket Batch 1')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Add/i }));
      fireEvent.change(screen.getByPlaceholderText(/Contoh: KETAWA10/i), {
        target: { value: 'OPENING10' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Terapkan/i }));

      await waitFor(() => {
        expect(
          screen.getByText(/telah kadaluarsa atau kuota habis/i)
        ).toBeInTheDocument();
      });
    });

    it('[Online Checkout] Validasi kode promo tidak ditemukan menampilkan pesan kesalahan ramah', async () => {
      sessionStorage.setItem(
        'impal_order_tickets_data',
        JSON.stringify([{ id: 1, tier: 'Batch 1', harga: 75000, qty: 1 }])
      );

      global.fetch = jest.fn((url) => {
        if (String(url).includes('/api/promos/validate')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: false,
                valid: false,
                discount: 0,
                message: 'Kode voucher promo "PALSU99" tidak ditemukan.',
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

      fireEvent.change(screen.getByPlaceholderText(/KODE PROMO/i), {
        target: { value: 'PALSU99' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Cek$/i }));

      await waitFor(() => {
        expect(screen.getByText(/tidak ditemukan/i)).toBeInTheDocument();
      });
    });
  });

  describe('5. Double Check-in Prevention (409 Conflict)', () => {
    it('[Gate Scanner] Menampilkan kartu merah "Tiket sudah digunakan" dan riwayat tercatat', async () => {
      gateFetch(
        () =>
          Promise.resolve({
            ok: false,
            status: 409,
            json: () =>
              Promise.resolve({
                success: false,
                message: 'Tiket ini sudah pernah digunakan untuk check-in sebelumnya!',
                data: { isValid: false, status: 'USED', ticketCode: 'TKT-BATCH1-001' },
              }),
          }),
        { totalScan: 1, berhasil: 0, ditolak: 1 }
      );

      render(<GatePage />);
      await chooseGateEvent();
      fireEvent.change(screen.getByPlaceholderText(/STUP-042-01/i), {
        target: { value: 'QRHASH-8f9d2a1b-001' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Validasi$/i }));

      await waitFor(() => {
        expect(screen.getByRole('status')).toBeInTheDocument();
        expect(
          screen.getByRole('heading', { level: 3, name: /Tiket sudah digunakan/i })
        ).toBeInTheDocument();
        expect(screen.getByText(/Proteksi Anti-Double Check-in Aktif!/i)).toBeInTheDocument();
      });

      await waitFor(() => {
        const ditolakCard = screen.getAllByText(/^Ditolak$/i).at(-1).closest('div');
        expect(ditolakCard).toHaveTextContent('1');
      });
    });
  });

  describe('6. Unknown Ticket Hash (404 Not Found)', () => {
    it('[Gate Scanner] Menampilkan kartu merah gelap "Tiket tidak terdaftar"', async () => {
      gateFetch(
        () =>
          Promise.resolve({
            ok: false,
            status: 404,
            json: () =>
              Promise.resolve({
                success: false,
                message: 'Tiket palsu atau tidak terdaftar dalam sistem.',
                data: { isValid: false, status: 'NOT_FOUND' },
              }),
          }),
        { totalScan: 1, berhasil: 0, ditolak: 1 }
      );

      render(<GatePage />);
      await chooseGateEvent();
      fireEvent.change(screen.getByPlaceholderText(/STUP-042-01/i), {
        target: { value: 'QRHASH-INVALID-000' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Validasi$/i }));

      await waitFor(() => {
        expect(screen.getByRole('status')).toBeInTheDocument();
        expect(
          screen.getByRole('heading', { level: 3, name: /Tiket tidak terdaftar/i })
        ).toBeInTheDocument();
        expect(screen.getByText(/Meja Bantuan/i)).toBeInTheDocument();
      });

      await waitFor(() => {
        const ditolakCard = screen.getAllByText(/^Ditolak$/i).at(-1).closest('div');
        expect(ditolakCard).toHaveTextContent('1');
      });
    });
  });

  describe('7. Network Failure & Malformed Data Resilience (No Page Crashes)', () => {
    it('[Gate Scanner] Tidak mengalami crash saat jaringan server terputus', async () => {
      gateFetch(() => Promise.reject(new Error('Network Connection Refused')));

      render(<GatePage />);
      await chooseGateEvent();
      fireEvent.change(screen.getByPlaceholderText(/STUP-042-01/i), {
        target: { value: 'QRHASH-INVALID-000' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Validasi$/i }));

      await waitFor(() => {
        expect(screen.getByText(/Koneksi terputus/i)).toBeInTheDocument();
        expect(
          screen.getByText(/Gagal menghubungi server verifikasi gate/i)
        ).toBeInTheDocument();
      });
    });

    it('[PoS] Menangani kegagalan load API tanpa fatal crash dan menampilkan tombol Coba Lagi', async () => {
      global.fetch = jest.fn(() => Promise.reject(new Error('Database Down 500')));

      render(<PosPage />);
      await waitFor(() => {
        expect(screen.getByText(/Gagal memuat daftar acara:/i)).toBeInTheDocument();
        expect(
          screen.getByRole('button', { name: /Coba Lagi/i })
        ).toBeInTheDocument();
      });
    });

    it('[Admin Dashboard] Merender seluruh tab tanpa error dan menangani pencarian add-on kosong', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: [] }),
        })
      );

      render(<AdminDashboardPage />);

      const tabEvents = screen.getByRole('button', { name: /^Events$/i });
      const tabAddons = screen.getByRole('button', { name: /Katalog Add-on/i });
      const tabPromos = screen.getByRole('button', { name: /Kode Promo/i });
      const tabReports = screen.getByRole('button', { name: /Laporan Penjualan/i });

      expect(tabEvents).toBeInTheDocument();
      expect(tabAddons).toBeInTheDocument();
      expect(tabPromos).toBeInTheDocument();
      expect(tabReports).toBeInTheDocument();

      fireEvent.click(tabAddons);
      fireEvent.change(screen.getByPlaceholderText(/Cari nama produk add-on\.\.\./i), {
        target: { value: 'BarangNonExistent999' },
      });
      expect(
        screen.getByText(/Tidak ada produk yang cocok dengan pencarian/i)
      ).toBeInTheDocument();

      fireEvent.click(tabPromos);
      expect(screen.getByText('KETAWA10')).toBeInTheDocument();

      fireEvent.click(tabReports);
      expect(screen.getByText(/Penjualan Bersih/i)).toBeInTheDocument();
      expect(screen.getByText(/Transaksi Dibayar/i)).toBeInTheDocument();
    });

    it('[Order Addons Page] Menampilkan ringkasan add-on yang dipilih dan navigasi ke checkout', async () => {
      sessionStorage.setItem(
        'impal_order_tickets_data',
        JSON.stringify([{ id: 1, tier: 'Batch 1', harga: 75000, qty: 2 }])
      );

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: [
                { id: 1, nama_item: 'Popcorn Jumbo', harga: 20000, stok: 50 },
                { id: 2, nama_item: 'Air Mineral', harga: 5000, stok: 100 },
              ],
            }),
        })
      );

      render(<OrderAddonsPage />);
      await waitFor(() => {
        expect(screen.getByText('Popcorn Jumbo')).toBeInTheDocument();
      });

      const addButtons = screen.getAllByRole('button', { name: /Add/i });
      fireEvent.click(addButtons[0]);

      fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
      expect(mockPush).toHaveBeenCalledWith('/order/checkout');
    });

    it('[Online Order Checkout] Mengirim admin_fee Rp 2.000 ke POST /api/checkout agar sinkron dengan backend', async () => {
      sessionStorage.setItem(
        'impal_order_tickets_data',
        JSON.stringify([{ id: 2, tier: 'Batch 1', harga: 75000, qty: 1 }])
      );
      sessionStorage.setItem('impal_order_addons_data', JSON.stringify([]));

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          status: 201,
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                noInvoice: 'INV-SYNC-2000',
                subtotal: 75000,
                discount: 0,
                adminFee: 2000,
                totalBayar: 77000,
                status: 'PENDING',
              },
            }),
        })
      );

      render(<OrderCheckoutPage />);

      fireEvent.change(screen.getByPlaceholderText(/Nama lengkap Anda/i), {
        target: { value: 'Andi Sinkron' },
      });
      fireEvent.change(screen.getByPlaceholderText(/Personal or work email/i), {
        target: { value: 'andi@sinkron.id' },
      });
      fireEvent.change(screen.getByPlaceholderText(/08xx-xxxx-xxxx/i), {
        target: { value: '081234567890' },
      });

      fireEvent.click(screen.getByRole('button', { name: /^Bayar$/i }));

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          '/api/checkout',
          expect.objectContaining({ method: 'POST' })
        );
      });

      const checkoutCall = global.fetch.mock.calls.find(([url]) =>
        String(url).includes('/api/checkout')
      );
      const sentBody = JSON.parse(checkoutCall[1].body);
      expect(sentBody.admin_fee).toBe(2000);

      const cached = JSON.parse(sessionStorage.getItem('impal_checkout_INV-SYNC-2000'));
      expect(cached.totalBayar).toBe(77000);
      expect(cached.adminFee).toBe(2000);
      expect(mockReplace).toHaveBeenCalledWith('/order/success/INV-SYNC-2000');
    });
  });
});
