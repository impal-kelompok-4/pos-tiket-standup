import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LoginPage from '@/app/login/page';

const mockPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    prefetch: jest.fn(),
    back: jest.fn(),
  }),
}));

describe('LoginPage Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it('harus merender judul, tab Login/Sign up, field input, dan shortcut role saat development tanpa teks kredensial terbuka', () => {
    render(<LoginPage />);

    expect(
      screen.getByRole('heading', { name: /Login\/Sign up untuk Menggunakan Tiket\./i })
    ).toBeInTheDocument();

    expect(screen.getByLabelText(/Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Login$/i })).toBeInTheDocument();

    // Shortcut role tampil di mode development tanpa mengekspos teks username/password
    expect(screen.getByRole('button', { name: /^User$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Gate$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Kasir$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Admin$/i })).toBeInTheDocument();
    expect(screen.queryByText(/admin_utama|admin123|kasir_pos01|kasir123|petugas_gate1|gate123/i)).not.toBeInTheDocument();

    // Klik shortcut Admin mengisi field input tanpa menampilkan password terbuka
    fireEvent.click(screen.getByRole('button', { name: /^Admin$/i }));
    expect(screen.getByLabelText(/Email/i)).toHaveValue('admin_utama');
    expect(screen.getByLabelText(/^Password$/i)).toHaveValue('admin123');
    expect(screen.getByLabelText(/^Password$/i)).toHaveAttribute('type', 'password');

    // Switch to Sign up tab
    fireEvent.click(screen.getByRole('tab', { name: /Sign up/i }));
    expect(screen.getByLabelText(/First Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Last Name/i)).toBeInTheDocument();
  });

  it('harus mengarahkan pengguna ke halaman sesuai role setelah login berhasil', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          success: true,
          data: { id: 2, username: 'kasir_test', role: 'kasir' },
        }),
    });

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'kasir_test' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'secret123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Login$/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/pos');
    });
  });
});
