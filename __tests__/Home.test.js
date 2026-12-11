import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import Home from '@/app/page';

describe('Home Page - Beranda, Hero Pull Card Stack, Featured Slider & Kalender Stand Up', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/event')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                id: 1,
                namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
                tanggalAcara: '05/04/2027',
                jamMulai: '19.00',
                lokasi: 'Purwokerto',
                bannerName: 'ceritane_ruwet-banner1376x458.png',
                bannerUrl: '/figma/8bad8.png',
                isEventActive: true,
                minPrice: 75000,
                totalRemainingQuota: 155,
              },
              events: [
                {
                  id: 1,
                  namaAcara: 'Ceritane Ruwet. - Purwokerto Tour',
                  tanggalAcara: '05/04/2027',
                  jamMulai: '19.00',
                  lokasi: 'Purwokerto',
                  bannerName: 'ceritane_ruwet-banner1376x458.png',
                  bannerUrl: '/figma/8bad8.png',
                  isEventActive: true,
                  minPrice: 75000,
                  totalRemainingQuota: 155,
                },
                {
                  id: 2,
                  namaAcara: 'DPR MERAKYAT',
                  tanggalAcara: '12/06/2027',
                  jamMulai: '20.00',
                  lokasi: 'Banyumas',
                  bannerName: '/uploads/banners/dpr-merakyat.png',
                  bannerUrl: '/uploads/banners/dpr-merakyat.png',
                  isEventActive: true,
                  minPrice: 50000,
                  totalRemainingQuota: 100,
                },
              ],
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ authenticated: false }),
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('merender Hero kartu tumpuk (acara baru di depan, Ceritane Ruwet di belakang), Featured slider, dan Kalender Stand Up', async () => {
    render(<Home />);

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();

    const kalender = screen.getByRole('heading', { name: /Kalender Stand Up/i }).closest('section');
    await waitFor(() => {
      expect(within(kalender).getByText('DPR MERAKYAT')).toBeInTheDocument();
    });

    // Hero Pull Card Stack: acara terbaru (id: 2 DPR MERAKYAT) ada di kartu depan
    const heroFront = screen.getByTestId('hero-front-card');
    expect(within(heroFront).getByText('DPR MERAKYAT')).toBeInTheDocument();
    expect(
      within(heroFront).getByAltText(/Banner acara DPR MERAKYAT/i)
    ).toHaveAttribute('src', '/uploads/banners/dpr-merakyat.png');

    // Klik indikator / tarik ke bawah memunculkan Ceritane Ruwet dari belakang menjadi kartu depan baru
    fireEvent.click(
      within(heroFront).getByRole('tab', {
        name: /Tampilkan banner Ceritane Ruwet/i,
      })
    );
    expect(
      within(screen.getByTestId('hero-front-card')).getByText(
        'Ceritane Ruwet. - Purwokerto Tour'
      )
    ).toBeInTheDocument();

    // Featured Banner Slider: infinite loop tetap menggeser ke kiri (translateX negatif lebih lanjut) saat melewati banner terakhir
    const featuredSlider = screen.getByTestId('featured-banner-slider');
    const track = screen.getByTestId('featured-slider-track');
    expect(track).toHaveStyle('transform: translateX(-100%)');
    expect(within(featuredSlider).getByRole('link', { name: /Pesan Tiket/i })).toHaveAttribute(
      'href',
      '/order?eventId=1'
    );
    fireEvent.click(within(featuredSlider).getByRole('button', { name: /Banner berikutnya/i }));
    expect(track).toHaveStyle('transform: translateX(-200%)');
    expect(within(featuredSlider).getByRole('link', { name: /Pesan Tiket/i })).toHaveAttribute(
      'href',
      '/order?eventId=2'
    );
    // Klik berikutnya dari banner terakhir tetap bergerak ke kiri (-300%, kloning slide 1) dengan target eventId=1
    fireEvent.click(within(featuredSlider).getByRole('button', { name: /Banner berikutnya/i }));
    expect(track).toHaveStyle('transform: translateX(-300%)');
    expect(within(featuredSlider).getByRole('link', { name: /Pesan Tiket/i })).toHaveAttribute(
      'href',
      '/order?eventId=1'
    );
    // Setelah transisi selesai, track snap diam-diam kembali ke slide asli pertama (-100%)
    fireEvent.transitionEnd(track);
    expect(track).toHaveStyle('transform: translateX(-100%)');

    // Pencarian acara di Kalender Stand Up
    expect(within(kalender).getByText('Ceritane Ruwet. - Purwokerto Tour')).toBeInTheDocument();
    expect(within(kalender).getByText('Rp 75.000')).toBeInTheDocument();
    expect(within(kalender).getByText('Rp 50.000')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Cari nama acara atau lokasi/i), {
      target: { value: 'DPR' },
    });
    expect(within(kalender).getByText('DPR MERAKYAT')).toBeInTheDocument();
    expect(
      within(kalender).queryByText('Ceritane Ruwet. - Purwokerto Tour')
    ).not.toBeInTheDocument();
  });
});
