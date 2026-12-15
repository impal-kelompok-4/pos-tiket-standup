import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import PosPage from '@/app/pos/page';

const MOCK_EVENTS = [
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
    tanggalAcara: '12/04/2027',
    jamMulai: '20.00',
    lokasi: 'Jakarta',
    isEventActive: true,
  },
];

const MOCK_TICKETS_E1 = [
  { id: 1, tier: 'Regular', harga: 75000, total_kuota: 120, sisa_kuota: 120 },
  { id: 2, tier: 'VIP', harga: 150000, total_kuota: 25, sisa_kuota: 25 },
  { id: 3, tier: 'VVIP', harga: 250000, total_kuota: 10, sisa_kuota: 0 },
  { id: 4, tier: 'Early Access', harga: 0, total_kuota: 0, sisa_kuota: 0 },
];

const MOCK_ADDONS_E1 = [
  { id: 1, nama_item: 'Paket Snack (Popcorn + Cola)', harga: 15000, stok: 100 },
  { id: 2, nama_item: 'Official Stiker Pack Stand-Up', harga: 12000, stok: 50 },
  { id: 3, nama_item: 'Produk Template Kosong', harga: 0, stok: 0 },
];

function jsonRes(body, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

function mockPosFetch({
  onPostTransaction,
  onGetTransaction,
  onPostWebhook,
  onPostCancel,
} = {}) {
  global.fetch = jest.fn((url, opts) => {
    const urlStr = String(url);
    const method = String(opts?.method || 'GET').toUpperCase();

    if (urlStr.startsWith('/api/event')) {
      return jsonRes({ success: true, events: MOCK_EVENTS, data: MOCK_EVENTS[0] });
    }
    if (urlStr.startsWith('/api/auth/me')) {
      return jsonRes({ success: true, data: { id: 2, username: 'kasir_pos01', role: 'kasir' } });
    }
    if (urlStr.startsWith('/api/tickets')) {
      return jsonRes({ success: true, data: MOCK_TICKETS_E1 });
    }
    if (urlStr.startsWith('/api/addons')) {
      return jsonRes({ success: true, data: MOCK_ADDONS_E1 });
    }
    if (urlStr.includes('/api/promos/validate')) {
      return jsonRes({
        success: true,
        valid: true,
        discount: 10000,
        promo: { kode_promo: 'KETAWA10', nominal_potongan: 10000 },
      });
    }
    if (urlStr.startsWith('/api/transactions') && method === 'GET') {
      if (onGetTransaction) return onGetTransaction(urlStr);
      return jsonRes({ success: true, data: null });
    }
    if (urlStr.startsWith('/api/transactions') && method === 'POST') {
      if (onPostTransaction) return onPostTransaction(JSON.parse(opts.body));
      return jsonRes(
        {
          success: true,
          data: {
            noInvoice: 'TRX-POS-20261210-001',
            subtotal: 75000,
            discount: 10000,
            promoCode: 'KETAWA10',
            cashAmount: 100000,
            totalBayar: 65000,
            change: 35000,
            tickets: [
              { kode_tiket: 'TKT-AAA11111', qr_code_hash: 'QRHASH-1', tierId: 1, tierName: 'Regular' },
            ],
          },
        },
        201
      );
    }
    if (urlStr.startsWith('/api/payments/cancel') && method === 'POST') {
      if (onPostCancel) return onPostCancel(JSON.parse(opts.body));
      if (onPostWebhook) return onPostWebhook({ ...JSON.parse(opts.body), status: 'EXPIRED' });
      return jsonRes({ success: true, data: { status: 'EXPIRED', restored: true } });
    }
    if (urlStr.startsWith('/api/payments/webhook') && method === 'POST') {
      if (onPostWebhook) return onPostWebhook(JSON.parse(opts.body));
      return jsonRes({ success: true, data: { status: 'PAID', tickets: [] } });
    }
    return jsonRes({ success: true, data: [] });
  });
}

async function selectPosEvent(id = '1') {
  const select = await screen.findByLabelText(/Acara yang berlangsung/i);
  await waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
  fireEvent.change(select, { target: { value: id } });
}

describe('PosPage Component - Kasir PoS Multi-Acara, Cetak Multi-Halaman & QRIS', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('mewajibkan kasir memilih acara terlebih dahulu dan menampilkan identitas kasir serta Log out', async () => {
    mockPosFetch();
    render(<PosPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: /Transaksi Kasir/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Log out/i })).toBeInTheDocument();
    expect(await screen.findByText('kasir_pos01')).toBeInTheDocument();

    expect(
      screen.getByText(/Pilih acara terlebih dahulu untuk menampilkan tiket dan add-on/i)
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Cari tiket atau add-on/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: /Bayar Transaksi/i })).toBeDisabled();

    await selectPosEvent('1');

    await waitFor(() => {
      expect(screen.getByText('Tiket Regular')).toBeInTheDocument();
      expect(screen.getByText('Tiket VIP')).toBeInTheDocument();
      expect(screen.getByText('Paket Snack (Popcorn + Cola)')).toBeInTheDocument();
    });

    // Tiket habis tampil Sold Out, tiket default 0 tampil Belum Tersedia, add-on default 0 disembunyikan
    expect(screen.getByText('Tiket VVIP')).toBeInTheDocument();
    expect(screen.getByText(/^Sold Out$/i)).toBeInTheDocument();
    expect(screen.getByText('Tiket Early Access')).toBeInTheDocument();
    expect(screen.getByText(/^Belum Tersedia$/i)).toBeInTheDocument();
    expect(screen.queryByText('Produk Template Kosong')).not.toBeInTheDocument();
  });

  it('mendukung filter katalog (Semua, Tiket, Add-on), pencarian, dan reset keranjang saat ganti acara', async () => {
    mockPosFetch();
    render(<PosPage />);
    await selectPosEvent('1');

    await waitFor(() => {
      expect(screen.getByText('Tiket Regular')).toBeInTheDocument();
    });

    const catalogSection = screen.getByRole('region', { name: /Katalog Produk/i });
    const addButtons = within(catalogSection).getAllByRole('button', { name: /Add/i });
    fireEvent.click(addButtons[0]);
    expect(screen.getByText('1 item terpilih')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /^Tiket$/i }));
    expect(within(catalogSection).queryByText('Paket Snack (Popcorn + Cola)')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /^Add-on$/i }));
    expect(within(catalogSection).queryByText('Tiket Regular')).not.toBeInTheDocument();
    expect(within(catalogSection).getByText('Paket Snack (Popcorn + Cola)')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Cari tiket atau add-on\.\.\. \[F2\]/i);
    fireEvent.change(searchInput, { target: { value: 'Stiker' } });
    expect(screen.getByText('Official Stiker Pack Stand-Up')).toBeInTheDocument();

    // Ganti acara harus mereset keranjang
    await selectPosEvent('2');
    expect(screen.getByText('0 item terpilih')).toBeInTheDocument();
  });

  it('mengirim eventId saat validasi promo & checkout tunai, serta mencetak multi-halaman untuk > 1 tiket', async () => {
    const printSpy = jest.spyOn(window, 'print').mockImplementation(() => {});
    mockPosFetch({
      onPostTransaction: () =>
        jsonRes(
          {
            success: true,
            data: {
              noInvoice: 'TRX-POS-MULTI-01',
              subtotal: 315000,
              discount: 10000,
              promoCode: 'KETAWA10',
              cashAmount: 350000,
              totalBayar: 305000,
              change: 45000,
              tickets: [
                { kode_tiket: 'TKT-REG-0001', qr_code_hash: 'QR-1', tierId: 1, tierName: 'Regular' },
                { kode_tiket: 'TKT-REG-0002', qr_code_hash: 'QR-2', tierId: 1, tierName: 'Regular' },
                { kode_tiket: 'TKT-VIP-0003', qr_code_hash: 'QR-3', tierId: 2, tierName: 'VIP' },
              ],
            },
          },
          201
        ),
    });

    render(<PosPage />);
    await selectPosEvent('1');
    await waitFor(() => expect(screen.getByText('Tiket Regular')).toBeInTheDocument());

    // Tambah 2 Regular, 1 VIP, 1 Paket Snack
    const addButtons = screen.getAllByRole('button', { name: /Add/i });
    fireEvent.click(addButtons[0]); // Regular (1)
    fireEvent.click(screen.getAllByRole('button', { name: /Tambah 1 Tiket Regular/i })[0]); // Regular (2)
    fireEvent.click(screen.getAllByRole('button', { name: /Add/i })[0]); // VIP (1)
    fireEvent.click(screen.getAllByRole('button', { name: /Add/i })[0]); // Paket Snack (1)

    fireEvent.change(screen.getByPlaceholderText(/Contoh: KETAWA10/i), {
      target: { value: 'KETAWA10' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Terapkan/i }));

    await waitFor(() => {
      expect(screen.getByText(/Potongan Rp 10\.000/i)).toBeInTheDocument();
    });

    const promoCall = global.fetch.mock.calls.find(([u]) =>
      String(u).includes('/api/promos/validate')
    );
    expect(JSON.parse(promoCall[1].body)).toEqual({
      kode: 'KETAWA10',
      subtotal: 315000,
      eventId: 1,
    });

    fireEvent.change(screen.getByPlaceholderText(/Contoh: 100000/i), {
      target: { value: '350000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Bayar Transaksi/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Pembayaran Berhasil/i })
      ).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('TRX-POS-MULTI-01')).toBeInTheDocument();
    expect(within(dialog).getByText(/1 Struk \+ 3 Tiket \(4 halaman\)/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Rp 45\.000/i)).toBeInTheDocument();

    // Verifikasi dokumen cetak multi-halaman (1 halaman struk + 3 halaman tiket terpisah)
    expect(screen.getByTestId('pos-print-receipt-page')).toBeInTheDocument();
    const ticketPages = screen.getAllByTestId('pos-print-ticket-page');
    expect(ticketPages).toHaveLength(3);
    expect(within(ticketPages[0]).getByText('Tiket 1 dari 3')).toBeInTheDocument();
    expect(within(ticketPages[0]).getByText('TKT-REG-0001')).toBeInTheDocument();
    expect(within(ticketPages[0]).getByRole('img', { name: /QR Code tiket TKT-REG-0001/i })).toBeInTheDocument();
    expect(within(ticketPages[2]).getByText('Tiket 3 dari 3')).toBeInTheDocument();
    expect(within(ticketPages[2]).getByText('TKT-VIP-0003')).toBeInTheDocument();
    expect(within(ticketPages[2]).getByText(/Kategori: VIP/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Cetak Struk/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('menjalankan alur QRIS PENDING -> Konfirmasi Pembayaran Diterima -> Pembayaran Berhasil & Cetak Tiket', async () => {
    mockPosFetch({
      onPostTransaction: () =>
        jsonRes(
          {
            success: true,
            data: {
              noInvoice: 'TRX-QRIS-999',
              totalBayar: 150000,
              status: 'PENDING',
              payment: {
                qrString: '000201010212QRIS-TEST-999',
                status: 'PENDING',
              },
            },
          },
          201
        ),
      onPostWebhook: (body) => {
        if (body.status === 'PAID') {
          return jsonRes({
            success: true,
            data: {
              status: 'PAID',
              noInvoice: 'TRX-QRIS-999',
              tickets: [
                { kode_tiket: 'TKT-QRIS-01', qr_code_hash: 'QRH-1', tierId: 1 },
                { kode_tiket: 'TKT-QRIS-02', qr_code_hash: 'QRH-2', tierId: 1 },
              ],
            },
          });
        }
        return jsonRes({ success: true, data: { status: 'EXPIRED' } });
      },
    });

    render(<PosPage />);
    await selectPosEvent('1');
    await waitFor(() => expect(screen.getByText('Tiket Regular')).toBeInTheDocument());

    // Tambah 2 Tiket Regular
    fireEvent.click(screen.getAllByRole('button', { name: /Add/i })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /Tambah 1 Tiket Regular/i })[0]);

    // Pindah ke QRIS
    fireEvent.click(screen.getByRole('button', { name: /^QRIS$/i }));
    expect(screen.getByText(/QRIS Kasir Dinamis/i)).toBeInTheDocument();

    const createQrisBtn = screen.getByRole('button', { name: /Buat Tagihan QRIS/i });
    fireEvent.click(createQrisBtn);

    // Muncul modal Menunggu Pembayaran QRIS (bukan langsung sukses!)
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Menunggu Pembayaran QRIS/i })
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('img', { name: /QRIS pembayaran TRX-QRIS-999/i })).toBeInTheDocument();

    // Konfirmasi pembayaran diterima
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi Pembayaran Diterima/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Pembayaran Berhasil/i })
      ).toBeInTheDocument();
    });

    const ticketPages = screen.getAllByTestId('pos-print-ticket-page');
    expect(ticketPages).toHaveLength(2);
    expect(within(ticketPages[0]).getByText('TKT-QRIS-01')).toBeInTheDocument();
    expect(within(ticketPages[0]).getByText(/Kategori: Regular/i)).toBeInTheDocument();
  });

  it('dapat membatalkan tagihan QRIS (EXPIRED) dan mengembalikan stok lokal', async () => {
    mockPosFetch({
      onPostTransaction: () =>
        jsonRes(
          {
            success: true,
            data: {
              noInvoice: 'TRX-QRIS-CANCEL',
              totalBayar: 75000,
              status: 'PENDING',
              payment: { qrString: '000201010212QRIS-CANCEL', status: 'PENDING' },
            },
          },
          201
        ),
      onPostWebhook: () => jsonRes({ success: true, data: { status: 'EXPIRED', restored: true } }),
    });

    render(<PosPage />);
    await selectPosEvent('1');
    await waitFor(() => expect(screen.getByText('Tiket Regular')).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: /Add/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /^QRIS$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Buat Tagihan QRIS/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Menunggu Pembayaran QRIS/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Batalkan Tagihan/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Tagihan QRIS dibatalkan\. Kuota tiket dan stok telah dikembalikan/i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole('heading', { name: /Menunggu Pembayaran QRIS/i })).not.toBeInTheDocument();
  });

  it('menampilkan panel Mode Sandbox & tombol Cek Status Pembayaran saat Midtrans Sandbox aktif', async () => {
    mockPosFetch({
      onPostTransaction: () =>
        jsonRes(
          {
            success: true,
            data: {
              noInvoice: 'TRX-QRIS-SB-001',
              totalBayar: 75000,
              status: 'PENDING',
              payment: {
                qrString: '000201010212QRIS-SANDBOX-001',
                qrImageUrl: 'https://api.sandbox.midtrans.com/v2/qris/tx-1/qr-code',
                gatewayMode: 'sandbox',
                status: 'PENDING',
              },
            },
          },
          201
        ),
      onGetTransaction: () =>
        jsonRes({
          success: true,
          data: {
            no_invoice: 'TRX-QRIS-SB-001',
            status_transaksi: 'PAID',
            total_bayar: 75000,
            tickets: [
              { kode_tiket: 'TKT-SB-0001', qr_code_hash: 'QRH-SB-1', tierId: 1, tierName: 'Regular' },
            ],
          },
        }),
    });

    render(<PosPage />);
    await selectPosEvent('1');
    await waitFor(() => expect(screen.getByText('Tiket Regular')).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: /Add/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /^QRIS$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Buat Tagihan QRIS/i }));

    await waitFor(() => {
      expect(screen.getByText(/Mode Sandbox Midtrans/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Salin URL QR Sandbox/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Konfirmasi Pembayaran Diterima/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cek Status Pembayaran/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /Pembayaran Berhasil/i })
      ).toBeInTheDocument();
    });
  });

  it('membatasi maksimal 4 tiket total lintas kategori dalam 1 transaksi namun add-on tetap bebas ditambah', async () => {
    mockPosFetch();
    render(<PosPage />);
    await selectPosEvent('1');
    await waitFor(() => expect(screen.getByText('Tiket Regular')).toBeInTheDocument());

    const catalog = screen.getByRole('region', { name: /Katalog Produk/i });

    // Tambah 2 Tiket Regular + 2 Tiket VIP = 4 tiket total
    fireEvent.click(within(catalog).getAllByRole('button', { name: /Add/i })[0]); // Regular (1)
    fireEvent.click(within(catalog).getByRole('button', { name: /Tambah 1 Tiket Regular/i })); // Regular (2)
    fireEvent.click(within(catalog).getAllByRole('button', { name: /Add/i })[0]); // VIP (1)
    fireEvent.click(within(catalog).getByRole('button', { name: /Tambah 1 Tiket VIP/i })); // VIP (2)

    expect(screen.getByText(/Tiket: 4\/4 per transaksi/i)).toBeInTheDocument();
    expect(within(catalog).getByRole('button', { name: /Tambah 1 Tiket Regular/i })).toBeDisabled();
    expect(within(catalog).getByRole('button', { name: /Tambah 1 Tiket VIP/i })).toBeDisabled();

    // Add-on (Paket Snack) tetap boleh ditambah meski kuota 4 tiket sudah penuh
    const addAddonBtn = within(catalog).getAllByRole('button', { name: /Add/i })[0];
    expect(addAddonBtn).not.toBeDisabled();
    fireEvent.click(addAddonBtn);
    expect(screen.getByText('5 item terpilih')).toBeInTheDocument();
  });
});
