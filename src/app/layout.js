/**
 * ============================================================================
 * MODUL          : Root Layout (layout.js)
 * REFERENSI      : Figma Design System & DPPL-01 Bab 2.3 (Tiket.)
 * DESKRIPSI      : Root layout pembungkus aplikasi dengan font sistem resmi
 *                  (Plus Jakarta Sans, Inter, Permanent Marker, Ramabhadra)
 *                  dan metadata aplikasi Stand-Up Comedy PoS & E-Ticketing.
 * ============================================================================
 */

import {
  Inter,
  Plus_Jakarta_Sans,
  Permanent_Marker,
  Ramabhadra,
} from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-satoshi",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const permanentMarker = Permanent_Marker({
  variable: "--font-permanent-marker",
  subsets: ["latin"],
  weight: ["400"],
});

const ramabhadra = Ramabhadra({
  variable: "--font-ramabhadra",
  subsets: ["latin"],
  weight: ["400"],
});

export const metadata = {
  title: "Tiket. - Sistem Pemesanan Tiket Stand-Up Comedy",
  description:
    "Platform terintegrasi kasir PoS offline, storefront pemesanan mandiri daring, katalog add-on snack & merchandise, serta validasi e-tiket QR code pintu masuk (Gate).",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="id"
      data-scroll-behavior="smooth"
      className={`${plusJakartaSans.variable} ${inter.variable} ${permanentMarker.variable} ${ramabhadra.variable} h-full antialiased scroll-smooth`}
    >
      <body className="min-h-full flex flex-col bg-[#f8fafc] text-[#09090b] font-sans">
        {children}
      </body>
    </html>
  );
}
