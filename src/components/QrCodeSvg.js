/**
 * ============================================================================
 * MODUL          : Komponen QR Code SVG Sinkron (src/components/QrCodeSvg.js)
 * DESKRIPSI      : Menghasilkan QR Code vektor SVG asli secara sinkron
 *                  menggunakan qrcode.create agar langsung tajam di layar
 *                  maupun saat dicetak via window.print(), serta dapat dipindai
 *                  langsung oleh kamera Gate Scanner (/gate).
 * ============================================================================
 */

'use client';

import { useMemo } from 'react';
import QRCode from 'qrcode';

export default function QrCodeSvg({
  value,
  size = 176,
  margin = 2,
  label = 'QR Code',
  className = '',
}) {
  const qr = useMemo(() => {
    const text = String(value || '').trim();
    if (!text) return null;
    try {
      const created = QRCode.create(text, { errorCorrectionLevel: 'M' });
      const count = created.modules.size;
      const parts = [];
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (created.modules.get(r, c)) {
            parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
          }
        }
      }
      return {
        viewBoxSize: count + margin * 2,
        pathData: parts.join(''),
      };
    } catch {
      return null;
    }
  }, [value, margin]);

  if (!qr) {
    return null;
  }

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={qr.viewBoxSize} height={qr.viewBoxSize} fill="#ffffff" />
      <path d={qr.pathData} fill="#09090b" />
    </svg>
  );
}
