import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AdminDashboardPage from '@/app/admin/page';

describe('AdminDashboardPage Component - Dasbor Admin Terpadu 4 Tab', () => {
  const mockEvent = {
    id: 1,
    namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
    tanggalAcara: '05/04/2027',
    jamMulai: '19.00',
    lokasi: 'Purwokerto',
    bannerName: 'ceritane_ruwet-banner1376x458.png',
    isEventActive: true,
  };

  const mockTickets = [
    { id: 2, event_id: 1, tier: 'Regular', harga: 75000, sisa_kuota: 120, total_kuota: 150 },
    { id: 4, event_id: 1, tier: 'VIP', harga: 150000, sisa_kuota: 25, total_kuota: 50 },
    { id: 5, event_id: 1, tier: 'VVIP', harga: 250000, sisa_kuota: 10, total_kuota: 20 },
  ];

  const mockAddons = [
    { id: 1, nama_item: 'Paket Snack (Popcorn + Cola)', harga: 15000, stok: 100 },
    { id: 2, nama_item: 'Popcorn Caramel Large', harga: 20000, stok: 75 },
  ];

  const mockPromos = [
    {
      kode_promo: 'KETAWA10',
      nominal_potongan: 10000,
      kuota_promo: 62,
      total_kuota: 100,
      tanggal_kadaluarsa: '2027-03-04',
    },
    {
      kode_promo: 'ROAST20',
      nominal_potongan: 20000,
      kuota_promo: 38,
      total_kuota: 100,
      tanggal_kadaluarsa: '2027-03-04',
    },
  ];

  const mockReportSummary = {
    totalRevenue: 7080000,
    totalTicketsSold: 70,
    totalTransactions: 42,
    addonRevenue: 450000,
    dailyRevenue: [
      { label: 'Mon', omzet: 1200000 },
      { label: 'Tue', omzet: 1580000 },
    ],
  };

  const mockTransactions = [
    {
      no_invoice: 'TRX-20261024-042',
      waktu_transaksi: '2026-10-24 19:20:00',
      nama_pemesan: 'Budi Santoso',
      metode_pembayaran: 'CASH',
      status_transaksi: 'PAID',
      total_bayar: 170000,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    window.print = jest.fn();

    global.fetch = jest.fn((url, options) => {
      const urlStr = String(url);

      if (urlStr.includes('/api/event/banner') && options?.method === 'DELETE') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: { deleted: true } }),
        });
      }

      if (urlStr.includes('/api/event/banner') && options?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                bannerName: '/uploads/banners/1796907500000-poster-baru.png',
                bannerUrl: '/uploads/banners/1796907500000-poster-baru.png',
                displayName: 'poster-baru.png',
              },
            }),
        });
      }

      if (urlStr.includes('/api/event')) {
        if (options?.method === 'DELETE') {
          const payload = JSON.parse(options.body);
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                success: true,
                message: 'Acara berhasil dihapus permanen.',
                data: { id: payload.id, deletedTransactions: 1, bannerDeleted: true },
                events: [mockEvent],
              }),
          });
        }

        if (options?.method === 'POST') {
          const payload = JSON.parse(options.body);
          const created = { ...payload, id: 2 };
          return Promise.resolve({
            ok: true,
            status: 201,
            json: () =>
              Promise.resolve({
                success: true,
                data: created,
                tickets: [
                  { id: 21, event_id: 2, tier: 'Regular', harga: 0, total_kuota: 0, sisa_kuota: 0 },
                  { id: 22, event_id: 2, tier: 'VIP', harga: 0, total_kuota: 0, sisa_kuota: 0 },
                  { id: 23, event_id: 2, tier: 'VVIP', harga: 0, total_kuota: 0, sisa_kuota: 0 },
                ],
                addons: [
                  { id: 101, event_id: 2, nama_item: 'Paket Snack (Popcorn + Cola)', harga: 0, stok: 0 },
                  { id: 102, event_id: 2, nama_item: 'Popcorn Caramel Large', harga: 0, stok: 0 },
                  { id: 103, event_id: 2, nama_item: 'Es Kopi Susu Komika', harga: 0, stok: 0 },
                  { id: 104, event_id: 2, nama_item: 'Air Mineral 600ml', harga: 0, stok: 0 },
                  { id: 105, event_id: 2, nama_item: 'Official Stiker Pack Stand-Up', harga: 0, stok: 0 },
                ],
                promos: [
                  { kode_promo: 'KETAWA-E2', event_id: 2, nominal_potongan: 0, kuota_promo: 0, tanggal_kadaluarsa: '2027-06-12' },
                  { kode_promo: 'ROAST-E2', event_id: 2, nominal_potongan: 0, kuota_promo: 0, tanggal_kadaluarsa: '2027-06-12' },
                  { kode_promo: 'KOMIKA-E2', event_id: 2, nominal_potongan: 0, kuota_promo: 0, tanggal_kadaluarsa: '2027-06-12' },
                  { kode_promo: 'MAHASISWA-E2', event_id: 2, nominal_potongan: 0, kuota_promo: 0, tanggal_kadaluarsa: '2027-06-12' },
                ],
              }),
          });
        }
        if (options?.method === 'PUT') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ success: true, data: JSON.parse(options.body) }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: mockEvent,
              events: [mockEvent],
            }),
        });
      }

      if (urlStr.includes('/api/tickets')) {
        if (options?.method === 'POST') {
          const payload = JSON.parse(options.body);
          return Promise.resolve({
            ok: true,
            status: 201,
            json: () =>
              Promise.resolve({
                success: true,
                data: { id: 99, ...payload },
              }),
          });
        }
        if (options?.method === 'PUT') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ success: true, data: JSON.parse(options.body) }),
          });
        }
        if (options?.method === 'DELETE') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ success: true }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockTickets }),
        });
      }

      if (urlStr.includes('/api/addons')) {
        if (options?.method === 'POST') {
          const payload = JSON.parse(options.body);
          return Promise.resolve({
            ok: true,
            status: 201,
            json: () => Promise.resolve({ success: true, data: { id: 55, ...payload } }),
          });
        }
        if (options?.method === 'PUT') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ success: true, data: JSON.parse(options.body) }),
          });
        }
        if (options?.method === 'DELETE') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ success: true }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockAddons }),
        });
      }

      if (urlStr.includes('/api/promos')) {
        if (options?.method === 'POST') {
          const payload = JSON.parse(options.body);
          return Promise.resolve({
            ok: true,
            status: 201,
            json: () => Promise.resolve({ success: true, data: payload }),
          });
        }
        if (options?.method === 'PUT') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ success: true, data: JSON.parse(options.body) }),
          });
        }
        if (options?.method === 'DELETE') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ success: true }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockPromos }),
        });
      }

      if (urlStr.includes('/api/reports/summary')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockReportSummary }),
        });
      }

      if (urlStr.includes('/api/transactions')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ success: true, data: mockTransactions }),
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
  });

  it('harus merender sidebar 4 tab dan 3 kategori default (Regular, VIP, VVIP)', async () => {
    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Regular').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getAllByText('VIP').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('VVIP').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /^Events$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Katalog Add-on/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kode Promo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Laporan Penjualan/i })).toBeInTheDocument();
  });

  it('kontainer Detail Acara hanya mengedit acara (PUT /api/event) tanpa field harga/kuota tiket', async () => {
    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Kategori Tiket & Kuota/i)).toBeInTheDocument();
    });

    // Klik Edit pada Detail Acara
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));

    // Pastikan tidak ada input Harga Tiket / Sisa Kuota di dalam Detail Acara
    expect(screen.queryByLabelText(/Harga Tiket \(Rp\)/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Sisa Kuota$/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Lokasi/i), {
      target: { value: 'GOR Satria Purwokerto' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Simpan$/i }));

    await waitFor(() => {
      const putEventCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/event') && opts?.method === 'PUT'
      );
      expect(putEventCall).toBeDefined();
      expect(JSON.parse(putEventCall[1].body)).toEqual(
        expect.objectContaining({
          id: 1,
          lokasi: 'GOR Satria Purwokerto',
        })
      );
    });

    // Tidak boleh memanggil POST /api/tickets dari tombol Simpan Detail Acara
    const ticketPostCall = global.fetch.mock.calls.find(
      ([url, opts]) => String(url).includes('/api/tickets') && opts?.method === 'POST'
    );
    expect(ticketPostCall).toBeUndefined();
  });

  it('tombol + Tambah Acara membuat acara baru (POST /api/event) dengan 3 tiket default bernilai awal 0', async () => {
    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Kategori Tiket & Kuota/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Tambah Acara/i }));
    expect(screen.getByText(/Tambah Acara Baru/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nama Acara/i), {
      target: { value: 'Tawa Purwokerto Vol. 2' },
    });
    fireEvent.change(screen.getByLabelText(/Tanggal acara/i), {
      target: { value: '12/06/2027' },
    });
    fireEvent.change(screen.getByLabelText(/Lokasi/i), {
      target: { value: 'Purwokerto' },
    });

    // Simpan tanpa banner harus ditolak
    fireEvent.click(screen.getByRole('button', { name: /^Simpan$/i }));
    expect(
      await screen.findByText(/Banner acara wajib diunggah terlebih dahulu/i)
    ).toBeInTheDocument();

    // Unggah banner gambar lalu simpan
    const bannerFile = new File(['dummy-image'], 'poster-baru.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Unggah banner acara/i), {
      target: { files: [bannerFile] },
    });
    await waitFor(() => {
      expect(screen.getByText('poster-baru.png')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Simpan$/i }));

    await waitFor(() => {
      const postEventCall = global.fetch.mock.calls.find(
        ([url, opts]) =>
          String(url).includes('/api/event') &&
          !String(url).includes('/api/event/banner') &&
          opts?.method === 'POST'
      );
      expect(postEventCall).toBeDefined();
      expect(JSON.parse(postEventCall[1].body)).toEqual(
        expect.objectContaining({
          namaAcara: 'Tawa Purwokerto Vol. 2',
          tanggalAcara: '12/06/2027',
          bannerName: '/uploads/banners/1796907500000-poster-baru.png',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getAllByText('Rp 0').length).toBe(3);
    });

    // Beralih ke Tab Katalog Add-on: 5 produk default bernilai awal 0 otomatis tersedia
    fireEvent.click(screen.getByRole('button', { name: /Katalog Add-on/i }));
    expect(screen.getByText('Paket Snack (Popcorn + Cola)')).toBeInTheDocument();
    expect(screen.getByText('Es Kopi Susu Komika')).toBeInTheDocument();
    expect(screen.getAllByText('Rp 0').length).toBe(5);

    // Beralih ke Tab Kode Promo: 4 kode promo default bernilai awal 0 otomatis tersedia
    fireEvent.click(screen.getByRole('button', { name: /Kode Promo/i }));
    expect(screen.getByText('KETAWA-E2')).toBeInTheDocument();
    expect(screen.getByText('MAHASISWA-E2')).toBeInTheDocument();
    expect(screen.getAllByText('Rp 0').length).toBe(4);
  });

  it('edit tiket dilakukan langsung secara inline di baris tabel (tanpa popup) dan + Tambah Kategori membuka baris kosong di bawah tabel', async () => {
    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Ubah Regular/i })).toBeInTheDocument();
    });

    // Inline edit baris Regular
    fireEvent.click(screen.getByRole('button', { name: /Ubah Regular/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Edit harga tiket/i), {
      target: { value: '85000' },
    });
    fireEvent.change(screen.getByLabelText(/Edit kuota tiket/i), {
      target: { value: '180' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Regular/i }));

    await waitFor(() => {
      const putTicketCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/tickets') && opts?.method === 'PUT'
      );
      expect(putTicketCall).toBeDefined();
      expect(JSON.parse(putTicketCall[1].body)).toEqual({
        tierId: 2,
        tier: 'Regular',
        harga: 85000,
        total_kuota: 180,
        sisa_kuota: 150,
      });
    });

    // + Tambah Kategori menampilkan kotak input kosong di bawah tabel
    fireEvent.click(screen.getByRole('button', { name: /Tambah Kategori/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nama kategori baru/i), {
      target: { value: 'Presale' },
    });
    fireEvent.change(screen.getByLabelText(/Harga kategori baru/i), {
      target: { value: '60000' },
    });
    fireEvent.change(screen.getByLabelText(/Kuota kategori baru/i), {
      target: { value: '40' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan kategori baru/i }));

    await waitFor(() => {
      const postTicketCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/tickets') && opts?.method === 'POST'
      );
      expect(postTicketCall).toBeDefined();
      expect(JSON.parse(postTicketCall[1].body)).toEqual({
        eventId: 1,
        tier: 'Presale',
        harga: 60000,
        total_kuota: 40,
        sisa_kuota: 40,
      });
    });
  });

  it('kontainer Detail Acara tidak menampilkan ikon titik tiga dan ikon kalender membuka pemilih tanggal', async () => {
    const { container } = render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Detail Acara/i)).toBeInTheDocument();
    });

    // Pastikan ikon titik tiga (/figma/2ea6a.svg) sudah dihilangkan dari Detail Acara
    expect(container.querySelector('img[src="/figma/2ea6a.svg"]')).toBeNull();

    // Klik tombol ikon kalender -> kalender muncul dan memilih tanggal 18 April 2027
    fireEvent.click(screen.getByRole('button', { name: /Buka kalender/i }));
    expect(screen.getByRole('group', { name: /Pemilih kalender/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pilih tanggal 18 April 2027/i }));
    expect(screen.getByLabelText(/Tanggal acara/i)).toHaveValue('18/04/2027');
    expect(screen.queryByRole('group', { name: /Pemilih kalender/i })).not.toBeInTheDocument();
  });

  it('harus dapat berpindah ke Tab Katalog Add-on, Kode Promo, dan Laporan Penjualan', async () => {
    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Kategori Tiket & Kuota/i)).toBeInTheDocument();
    });

    // Tab 2: Add-on
    fireEvent.click(screen.getByRole('button', { name: /Katalog Add-on/i }));
    expect(screen.getByText(/Katalog Produk Add-on/i)).toBeInTheDocument();
    expect(screen.getByText('Paket Snack (Popcorn + Cola)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Simpan Produk Baru/i })).toBeInTheDocument();

    // Tab 3: Kode Promo
    fireEvent.click(screen.getByRole('button', { name: /Kode Promo/i }));
    expect(screen.getByText(/Daftar Voucher Promo/i)).toBeInTheDocument();
    expect(screen.getByText('KETAWA10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Simpan Kode Promo/i })).toBeInTheDocument();

    // Tab 4: Laporan Penjualan + opsi dropdown "Semua acara"
    expect(screen.queryByRole('option', { name: /Semua acara/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Laporan Penjualan/i }));
    expect(screen.getByText(/Penjualan Bersih/i)).toBeInTheDocument();
    expect(screen.getByText(/Transaksi Dibayar/i)).toBeInTheDocument();
    expect(screen.getByText('TRX-20261024-042')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Semua acara/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Pilih Acara/i)).toHaveValue('all');

    // Ganti filter ke acara spesifik (eventId=1) lalu kembali ke "Semua acara"
    fireEvent.change(screen.getByLabelText(/Pilih Acara/i), { target: { value: '1' } });
    await waitFor(() => {
      const eventReportCall = global.fetch.mock.calls.find(([url]) =>
        String(url).includes('/api/reports/summary?eventId=1')
      );
      expect(eventReportCall).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText(/Pilih Acara/i), { target: { value: 'all' } });
    await waitFor(() => {
      const allReportCall = global.fetch.mock.calls.find(([url]) =>
        String(url).includes('/api/reports/summary?eventId=all')
      );
      expect(allReportCall).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /^PDF$/i }));
    expect(window.print).toHaveBeenCalled();
  });

  it('harus mengirim PUT saat edit add-on/promo dan DELETE saat menghapus add-on/promo', async () => {
    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Kategori Tiket & Kuota/i)).toBeInTheDocument();
    });

    // Tab Add-on: Kontainer kanan khusus Tambah Produk Baru, edit dilakukan inline di baris tabel
    fireEvent.click(screen.getByRole('button', { name: /Katalog Add-on/i }));
    fireEvent.click(screen.getByRole('button', { name: /Edit Popcorn Caramel Large/i }));

    // Pastikan kontainer kanan tetap "Tambah Produk Add-on" (tidak berubah menjadi Ubah Produk Add-on)
    expect(screen.getByText(/Tambah Produk Add-on/i)).toBeInTheDocument();
    expect(screen.queryByText(/Ubah Produk Add-on/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Edit stok langsung di baris tabel inline
    fireEvent.change(screen.getByLabelText(/Edit stok produk add-on/i), {
      target: { value: '90' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Popcorn Caramel Large/i }));

    await waitFor(() => {
      const putAddonCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/addons') && opts?.method === 'PUT'
      );
      expect(putAddonCall).toBeDefined();
      expect(JSON.parse(putAddonCall[1].body)).toEqual({
        id: 2,
        nama_item: 'Popcorn Caramel Large',
        harga: 20000,
        stok: 90,
      });
    });

    // Tambah produk baru ke acara terpilih via form kanan
    fireEvent.change(screen.getByLabelText(/Nama Produk/i), {
      target: { value: 'Kaos Tur Komedi' },
    });
    fireEvent.change(screen.getByLabelText(/Harga \(Rp\)/i), {
      target: { value: '120000' },
    });
    fireEvent.change(screen.getByLabelText(/Stok Awal/i), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Produk Baru/i }));

    await waitFor(() => {
      const postAddonCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/addons') && opts?.method === 'POST'
      );
      expect(postAddonCall).toBeDefined();
      expect(JSON.parse(postAddonCall[1].body)).toEqual({
        eventId: 1,
        nama_item: 'Kaos Tur Komedi',
        harga: 120000,
        stok: 30,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Hapus Popcorn Caramel Large/i }));
    await waitFor(() => {
      const delAddonCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/addons?id=2') && opts?.method === 'DELETE'
      );
      expect(delAddonCall).toBeDefined();
    });

    // Tab Promo: Kontainer kanan khusus Tambah Voucher Promo, edit dilakukan inline di baris tabel
    fireEvent.click(screen.getByRole('button', { name: /Kode Promo/i }));
    fireEvent.click(screen.getByRole('button', { name: /Edit KETAWA10/i }));

    // Pastikan kontainer kanan tetap "Tambah Voucher Promo" (tidak berubah menjadi Ubah Voucher Promo)
    expect(screen.getByText(/Tambah Voucher Promo/i)).toBeInTheDocument();
    expect(screen.queryByText(/Ubah Voucher Promo/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Edit kuota dan tanggal berakhir langsung di baris tabel inline memakai kalender kustom
    fireEvent.change(screen.getByLabelText(/Edit kuota promo/i), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Buka kalender edit promo/i }));
    expect(screen.getByRole('group', { name: /Pemilih kalender/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Pilih tanggal 20 Maret 2027/i }));
    expect(screen.getByLabelText(/Edit tanggal berakhir promo/i)).toHaveValue('20/03/2027');
    fireEvent.click(screen.getByRole('button', { name: /Simpan KETAWA10/i }));

    await waitFor(() => {
      const putPromoCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/promos') && opts?.method === 'PUT'
      );
      expect(putPromoCall).toBeDefined();
      expect(JSON.parse(putPromoCall[1].body)).toEqual(
        expect.objectContaining({
          kode_promo: 'KETAWA10',
          kuota_promo: 0,
          tanggal_kadaluarsa: '2027-03-20',
        })
      );
    });

    // Tambah promo baru ke acara terpilih via form kanan + pilih tanggal lewat kalender kustom
    fireEvent.change(screen.getByLabelText(/Kode Promo/i), {
      target: { value: 'NGAKAK50' },
    });
    fireEvent.change(screen.getByLabelText(/Nominal Potongan \(Rp\)/i), {
      target: { value: '25000' },
    });
    fireEvent.change(screen.getByLabelText(/Kuota Pemakaian/i), {
      target: { value: '20' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Buka kalender promo/i }));
    expect(screen.getByRole('group', { name: /Pemilih kalender/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Pilih tanggal 15 April 2027/i }));
    expect(screen.getByLabelText(/Tanggal Berakhir/i)).toHaveValue('15/04/2027');
    fireEvent.click(screen.getByRole('button', { name: /Simpan Kode Promo/i }));

    await waitFor(() => {
      const postPromoCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/promos') && opts?.method === 'POST'
      );
      expect(postPromoCall).toBeDefined();
      expect(JSON.parse(postPromoCall[1].body)).toEqual(
        expect.objectContaining({
          eventId: 1,
          kode_promo: 'NGAKAK50',
          nominal_potongan: 25000,
          kuota_promo: 20,
          tanggal_kadaluarsa: '2027-04-15',
        })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Hapus KETAWA10/i }));
    await waitFor(() => {
      const delPromoCall = global.fetch.mock.calls.find(
        ([url, opts]) =>
          String(url).includes('/api/promos?kode=KETAWA10') && opts?.method === 'DELETE'
      );
      expect(delPromoCall).toBeDefined();
    });
  });

  it('menu titik tiga di Detail Acara membuka opsi Hapus Acara (merah) dengan modal konfirmasi ketik pernyataan', async () => {
    const secondEvent = {
      id: 2,
      namaAcara: 'DPR MERAKYAT',
      tanggalAcara: '12/12/2026',
      jamMulai: '19.00',
      lokasi: 'Cirebon',
      bannerName: '/uploads/banners/1796907500000-dpr.png',
      isEventActive: true,
    };

    const baseFetch = global.fetch;
    global.fetch = jest.fn((url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/event') && !urlStr.includes('/banner') && (!options || options.method === 'GET')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: secondEvent,
              events: [mockEvent, secondEvent],
            }),
        });
      }
      return baseFetch(url, options);
    });

    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Nama Acara/i)).toHaveValue('DPR MERAKYAT');
    });

    // Klik titik tiga pada kontainer Detail Acara
    fireEvent.click(screen.getByRole('button', { name: /Opsi acara/i }));
    const deleteMenuItem = screen.getByRole('menuitem', { name: /Hapus Acara/i });
    expect(deleteMenuItem).toBeInTheDocument();
    expect(deleteMenuItem.className).toMatch(/text-\[#b91c1c\]/);

    // Buka modal konfirmasi hapus acara
    fireEvent.click(deleteMenuItem);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('HAPUS DPR MERAKYAT')).toBeInTheDocument();

    const confirmBtn = screen.getByRole('button', { name: /Hapus Permanen/i });
    expect(confirmBtn).toBeDisabled();

    // Ketik teks salah -> tetap nonaktif
    const confirmInput = screen.getByLabelText(/Ketik pernyataan konfirmasi hapus acara/i);
    fireEvent.change(confirmInput, { target: { value: 'HAPUS SALAH' } });
    expect(confirmBtn).toBeDisabled();

    // Ketik teks benar -> aktif dan kirim DELETE /api/event
    fireEvent.change(confirmInput, { target: { value: 'HAPUS DPR MERAKYAT' } });
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const deleteEventCall = global.fetch.mock.calls.find(
        ([url, opts]) =>
          String(url).includes('/api/event') &&
          !String(url).includes('/banner') &&
          opts?.method === 'DELETE'
      );
      expect(deleteEventCall).toBeDefined();
      expect(JSON.parse(deleteEventCall[1].body)).toEqual({
        id: 2,
        confirmText: 'HAPUS DPR MERAKYAT',
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Nama Acara/i)).toHaveValue('Ceritane Ruwet. - Purwokerto Tour');
    });
  });

  it('hapus gambar banner draft memanggil DELETE /api/event/banner dan unggah ulang mengirimkan replaceDraftBanner', async () => {
    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Kategori Tiket & Kuota/i)).toBeInTheDocument();
    });

    // Masuk mode Tambah Acara
    fireEvent.click(screen.getByRole('button', { name: /Tambah Acara/i }));

    // Unggah gambar pertama
    const file1 = new File(['img-1'], 'banner-1.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Unggah banner acara/i), {
      target: { files: [file1] },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Hapus gambar banner/i })).toBeInTheDocument();
    });

    // Langsung unggah gambar kedua tanpa menghapus pertama -> kirim replaceDraftBanner
    const file2 = new File(['img-2'], 'banner-2.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Unggah banner acara/i), {
      target: { files: [file2] },
    });

    await waitFor(() => {
      const postBannerCalls = global.fetch.mock.calls.filter(
        ([url, opts]) => String(url).includes('/api/event/banner') && opts?.method === 'POST'
      );
      expect(postBannerCalls.length).toBe(2);
      expect(postBannerCalls[1][1].body.get('replaceDraftBanner')).toBe(
        '/uploads/banners/1796907500000-poster-baru.png'
      );
      expect(screen.getByRole('button', { name: /Hapus gambar banner/i })).not.toBeDisabled();
    });

    // Klik tombol Hapus gambar banner -> panggil DELETE /api/event/banner
    fireEvent.click(screen.getByRole('button', { name: /Hapus gambar banner/i }));
    await waitFor(() => {
      const delBannerCall = global.fetch.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/event/banner') && opts?.method === 'DELETE'
      );
      expect(delBannerCall).toBeDefined();
      expect(screen.getByText(/Belum ada banner diunggah/i)).toBeInTheDocument();
    });
  });
});
