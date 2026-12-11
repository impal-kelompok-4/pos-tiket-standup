/**
 * ============================================================================
 * MODUL          : Scanner Kamera Gate (src/components/GateCameraScanner.js)
 * DESKRIPSI      : Kartu "Pindai QR Code Tiket" dengan kamera nyata (getUserMedia)
 *                  dan decoding QR memakai jsQR.
 *                  Kamera 1 = ponsel yang tersambung sebagai webcam (Iriun,
 *                  DroidCam, Camo, dll). Kamera 2 = kamera bawaan laptop.
 * ============================================================================
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const PHONE_CAMERA_PATTERN =
  /droidcam|iriun|camo|epoccam|ivcam|obs|android|iphone|ipad|phone/i;
const COOLDOWN_MS = 3000;
const SCAN_INTERVAL_MS = 125;
const MAX_FRAME_WIDTH = 640;
const STORAGE_KEY = 'impal_gate_camera';

/**
 * Memetakan daftar kamera ke Kamera 1 (ponsel) dan Kamera 2 (laptop).
 * @param {{ deviceId: string, label: string }[]} devices
 */
export function classifyCameras(devices) {
  const list = (devices || []).filter((d) => d && d.deviceId);
  const phone = list.find((d) => PHONE_CAMERA_PATTERN.test(d.label || ''));
  const laptop = list.find((d) => d !== phone);
  return { cam1: phone || null, cam2: laptop || null };
}

export default function GateCameraScanner({ disabled = false, onScan }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const lastScanRef = useRef({ code: '', at: 0 });
  const onScanRef = useRef(onScan);

  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState('Kamera 1');
  const [cameras, setCameras] = useState({ cam1: null, cam2: null });
  const [error, setError] = useState('');

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === 'Kamera 1' || saved === 'Kamera 2') setSelected(saved);
    } catch {
      // abaikan
    }
  }, []);

  const stopStream = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startScanLoop = useCallback(async (cameraName) => {
    const sourceName = cameraName === 'Kamera 1' ? 'kamera1' : 'kamera2';
    const { default: jsQR } = await import('jsqr');

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || !streamRef.current) return;

      if (video.readyState >= 2 && video.videoWidth > 0) {
        const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth);
        const w = Math.round(video.videoWidth * scale);
        const h = Math.round(video.videoHeight * scale);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, w, h);
        const frame = ctx.getImageData(0, 0, w, h);
        const found = jsQR(frame.data, w, h, { inversionAttempts: 'dontInvert' });
        const code = found?.data?.trim();
        if (code) {
          const now = Date.now();
          const last = lastScanRef.current;
          if (code !== last.code || now - last.at > COOLDOWN_MS) {
            lastScanRef.current = { code, at: now };
            onScanRef.current?.(code, sourceName);
          }
        }
      }
      timerRef.current = setTimeout(tick, SCAN_INTERVAL_MS);
    };
    tick();
  }, []);

  const startCamera = useCallback(
    async (cameraName) => {
      setError('');
      stopStream();

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setActive(false);
        setError(
          'Browser tidak mendukung kamera. Gunakan Chrome atau Edge pada http://localhost:3000 atau HTTPS.'
        );
        return;
      }

      try {
        // Izin dulu agar nama perangkat (label) terbaca
        const probe = await navigator.mediaDevices.getUserMedia({ video: true });
        probe.getTracks().forEach((t) => t.stop());

        const all = await navigator.mediaDevices.enumerateDevices();
        const mapping = classifyCameras(all.filter((d) => d.kind === 'videoinput'));
        setCameras(mapping);

        const target = cameraName === 'Kamera 1' ? mapping.cam1 : mapping.cam2;
        if (!target) {
          setActive(false);
          setError(
            cameraName === 'Kamera 1'
              ? 'Kamera 1 tidak terdeteksi. Sambungkan ponsel dengan kabel dan buka aplikasi Iriun Webcam, lalu nyalakan lagi.'
              : 'Kamera 2 (laptop) tidak terdeteksi.'
          );
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: target.deviceId } },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setActive(true);
        await startScanLoop(cameraName);
      } catch (err) {
        stopStream();
        setActive(false);
        if (err?.name === 'NotAllowedError') {
          setError('Izin kamera ditolak. Izinkan akses kamera pada ikon gembok di address bar.');
        } else if (err?.name === 'NotReadableError') {
          setError('Kamera sedang dipakai aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.');
        } else {
          setError('Gagal mengaktifkan kamera. Periksa koneksi perangkat.');
        }
      }
    },
    [startScanLoop, stopStream]
  );

  // Ganti kamera saat sedang aktif
  const handleSelect = (e) => {
    const next = e.target.value;
    setSelected(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // abaikan
    }
    if (active) startCamera(next);
  };

  const toggleCamera = () => {
    if (active) {
      stopStream();
      setActive(false);
      return;
    }
    startCamera(selected);
  };

  useEffect(() => stopStream, [stopStream]);

  const activeDevice = selected === 'Kamera 1' ? cameras.cam1 : cameras.cam2;

  return (
    <section className="bg-white border border-[#e4e4e7] rounded-[8px] p-4 shadow-[0_2px_1.25px_rgba(0,0,0,0.08)] flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <img src="/figma/1e636.svg" alt="" aria-hidden="true" className="size-6 shrink-0" />
          <h2 className="text-[20px] font-semibold text-[#09090b]">Pindai QR Code Tiket</h2>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-[#27272a]">Status Kamera:</span>
          <span
            className={`px-2 py-0.5 rounded-[4px] font-medium ${
              active ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#ffe2e2] text-[#e7000b]'
            }`}
          >
            {active ? 'Available' : 'Unavailable'}
          </span>
        </div>
      </div>

      <div className="border border-[#e4e4e7] rounded-[4px] p-3 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label className="sr-only" htmlFor="camera-select">
            Pilih Kamera
          </label>
          <select
            id="camera-select"
            value={selected}
            onChange={handleSelect}
            className="self-start border border-[#e4e4e7] rounded-[8px] px-2.5 py-1 text-sm font-medium text-[#09090b] bg-white cursor-pointer"
          >
            <option value="Kamera 1">Kamera 1 (Ponsel)</option>
            <option value="Kamera 2">Kamera 2 (Laptop)</option>
          </select>
          {activeDevice?.label && (
            <p className="text-[11px] text-[#52525c] truncate">Perangkat: {activeDevice.label}</p>
          )}
        </div>

        <div className="py-4 flex flex-col items-center justify-center gap-3">
          <div
            className={`size-48 sm:size-56 rounded-[16px] border flex items-center justify-center overflow-hidden transition-colors ${
              active ? 'bg-[#0f172a] border-[#ad46ff]' : 'bg-white border-[#9f9fa9]'
            }`}
          >
            <video
              ref={videoRef}
              muted
              playsInline
              className={active ? 'size-full object-cover' : 'hidden'}
            />
            {!active && (
              <img src="/figma/70aef.svg" alt="Kamera tidak aktif" className="size-12" />
            )}
          </div>
          <canvas ref={canvasRef} className="hidden" />
          <p className="text-sm font-medium text-[#52525c]">
            {active ? `${selected} aktif memindai...` : 'Arahkan QR Code tiket ke kamera'}
          </p>
        </div>

        {error && (
          <p role="alert" className="text-xs text-[#b91c1c] bg-[#fef2f2] border border-red-200 rounded-[6px] px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2.5">
            <div className="border border-[#d4d4d8] rounded-[4px] p-1">
              <img src="/figma/964dd.svg" alt="" aria-hidden="true" className="size-6" />
            </div>
            <span className="text-xs text-[#52525c]">Pemindaian berjalan otomatis</span>
          </div>

          <button
            type="button"
            onClick={toggleCamera}
            disabled={disabled}
            className="min-h-[36px] px-4 py-2 bg-[#ffdf20] hover:bg-[#facc15] border border-[#fdc700] rounded-[8px] text-xs font-medium text-[#27272a] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {active ? 'Matikan Kamera' : 'Nyalakan Kamera'}
          </button>
        </div>
      </div>
    </section>
  );
}
