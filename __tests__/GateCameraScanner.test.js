import '@testing-library/jest-dom';
import { classifyCameras } from '@/components/GateCameraScanner';

describe('classifyCameras (Kamera 1 ponsel, Kamera 2 laptop)', () => {
  const laptop = { deviceId: 'a', label: 'Integrated Camera (04f2:b6d0)' };
  const iriun = { deviceId: 'b', label: 'Iriun Webcam' };
  const droid = { deviceId: 'c', label: 'DroidCam Source 3' };

  it('memetakan Iriun/DroidCam ke Kamera 1 dan kamera bawaan ke Kamera 2', () => {
    expect(classifyCameras([laptop, iriun])).toEqual({ cam1: iriun, cam2: laptop });
    expect(classifyCameras([droid, laptop]).cam1).toBe(droid);
  });

  it('hanya kamera laptop: Kamera 1 kosong', () => {
    expect(classifyCameras([laptop])).toEqual({ cam1: null, cam2: laptop });
  });

  it('tanpa perangkat', () => {
    expect(classifyCameras([])).toEqual({ cam1: null, cam2: null });
    expect(classifyCameras(undefined)).toEqual({ cam1: null, cam2: null });
  });
});
