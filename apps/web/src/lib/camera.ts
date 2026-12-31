/**
 * Camera handling: device enumeration, stream lifecycle, frame capture.
 *
 * Works with tablet-integrated cameras and external UVC webcams (including
 * Sony A7C II / ZV-1 II in USB Streaming mode — see ADR 0002). The headless
 * demo tries a real browser camera first (when allowed) and falls back to a
 * synthetic demo stream; `?demo=1` / `?demo=green` force the synthetic source
 * so the whole app remains testable without hardware.
 *
 * NOTE: getUserMedia requires a secure context (https or localhost). For LAN
 * kiosk deployments see the README ("Serving over the LAN") — this is the #1
 * deployment gotcha on iPadOS/Android.
 */

import type { CameraInfo } from '@boothstack/shared';
import { isHeadlessDemo } from './demo-mode';

/** Active camera stream plus its device metadata and stop handle. */
export interface CameraSession {
  stream: MediaStream;
  device: CameraInfo;
  stop(): void;
}

/** Input/output contract for a camera source (webcam or synthetic demo). */
export interface CameraSource {
  listDevices(): Promise<CameraInfo[]>;
  open(preferredDeviceId?: string, facingMode?: 'user' | 'environment'): Promise<CameraSession>;
}

const DEMO_CAMERA: CameraInfo = {
  id: 'demo',
  kind: 'uvc',
  label: 'Demo camera (synthetic)',
  capabilities: { preview: true, stills: true, maxStill: { w: 1280, h: 720 } },
};

/** Raw `demo` query value, or null when the parameter is absent. */
function demoQueryValue(): string | null {
  if (typeof location === 'undefined') return null;
  const params = new URLSearchParams(location.search);
  return params.has('demo') ? params.get('demo') : null;
}

/** Explicit `?demo=1` / `?demo=green` (and any non-event value) force synthetic. */
export function isSyntheticDemoForced(): boolean {
  const value = demoQueryValue();
  return value !== null && value !== 'event';
}

/** True when the demo/headless mode is active (?demo=* or headless demo). */
export function isDemoMode(): boolean {
  return isHeadlessDemo() || demoQueryValue() !== null;
}

/** Auto mode: the headless demo tries a real camera and falls back to synthetic. */
export function usesAutoCamera(): boolean {
  return isHeadlessDemo() && !isSyntheticDemoForced();
}

/** List available camera devices, or the synthetic demo camera when forced. */
export async function listCameras(): Promise<CameraInfo[]> {
  if (isSyntheticDemoForced()) return [DEMO_CAMERA];
  const fallback = isHeadlessDemo() ? [DEMO_CAMERA] : [];
  if (!navigator.mediaDevices?.enumerateDevices) return fallback;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, i) => ({
        id: d.deviceId || `camera-${i}`,
        kind: 'uvc' as const,
        label: d.label || `Camera ${i + 1}`,
        capabilities: { preview: true, stills: true },
      }));
    return cameras.length > 0 ? cameras : fallback;
  } catch {
    return fallback;
  }
}

/** Chroma-green synthetic scene: ?demo=green, or the headless demo default. */
function isDemoGreen(): boolean {
  if (isHeadlessDemo()) return true;
  if (typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).get('demo') === 'green';
}

/** `demo` is a synthetic placeholder device id, never a real browser device. */
function realPreferredDeviceId(preferredDeviceId?: string): string | undefined {
  return preferredDeviceId && preferredDeviceId !== 'demo' ? preferredDeviceId : undefined;
}

/** Open the camera for the current mode (real camera or synthetic demo). */
export async function openCamera(
  preferredDeviceId?: string,
  facingMode: 'user' | 'environment' = 'user',
): Promise<CameraSession> {
  if (isSyntheticDemoForced()) return demoSource.open();

  const deviceId = realPreferredDeviceId(preferredDeviceId);
  if (usesAutoCamera()) {
    try {
      return await webcamSource.open(deviceId, facingMode);
    } catch (err) {
      // GitHub Pages / headless demo: permission denied, no camera, or an
      // insecure context falls back to the synthetic demo feed so the guest
      // flow still works.
      console.warn('[camera] real camera unavailable; using synthetic demo camera:', err);
      return demoSource.open();
    }
  }
  return webcamSource.open(deviceId, facingMode);
}

/**
 * Synthetic camera: an animated canvas stream (gradient + moving silhouette +
 * clock) so countdown→capture→editor flows work with zero hardware.
 */
export async function openDemoStream(): Promise<CameraSession> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d')!;

  let raf = 0;
  const t0 = performance.now();
  const green = isDemoGreen();
  const draw = () => {
    const t = (performance.now() - t0) / 1000;
    if (green) {
      // Solid chroma green (#00b140) so the keying path is testable.
      ctx.fillStyle = '#00b140';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, `hsl(${(t * 20) % 360}, 60%, 25%)`);
      grad.addColorStop(1, `hsl(${(t * 20 + 120) % 360}, 60%, 15%)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // "person" silhouette so segmentation/chroma paths have something to chew on
    const cx = canvas.width / 2 + Math.sin(t) * 30;
    ctx.fillStyle = '#e8b98a';
    ctx.beginPath();
    ctx.arc(cx, canvas.height * 0.42, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.ellipse(cx, canvas.height * 1.05, 170, 240, 0, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px monospace';
    ctx.fillText(`DEMO ${new Date().toLocaleTimeString()}`, 40, 80);
    raf = requestAnimationFrame(draw);
  };
  draw();

  const stream = canvas.captureStream(30);
  const device: CameraInfo = { ...DEMO_CAMERA };

  return {
    stream,
    device,
    stop() {
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** Grab the current frame of a playing <video> into a canvas at native resolution. */
export function captureFrame(video: HTMLVideoElement, mirror: boolean): HTMLCanvasElement {
  const w = video.videoWidth || 1280;
  const h = video.videoHeight || 720;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, w, h);
  return canvas;
}

/** Real getUserMedia source (ADR 0002: UVC webcams + tablet cameras). */
export const webcamSource: CameraSource = {
  listDevices: listCameras,
  open: (preferredDeviceId, facingMode = 'user') => openWebcam(preferredDeviceId, facingMode),
};

/** Synthetic camera source used by ?demo=1 / headless fallback. */
export const demoSource: CameraSource = {
  listDevices: async () => [],
  open: () => openDemoStream(),
};

async function openWebcam(
  preferredDeviceId?: string,
  facingMode: 'user' | 'environment' = 'user',
): Promise<CameraSession> {
  const constraints: MediaStreamConstraints = {
    video: preferredDeviceId
      ? { deviceId: { exact: preferredDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      : { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  };

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err) {
    // iPad Safari can reject exact-device constraints; retry loosely once.
    if (!preferredDeviceId) throw err;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    } catch {
      throw err;
    }
  }

  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings();
  const device: CameraInfo = {
    id: settings?.deviceId ?? preferredDeviceId ?? 'default',
    kind: 'uvc',
    label: track?.label || 'Camera',
    capabilities: {
      preview: true,
      stills: true,
      maxStill: settings?.width && settings?.height ? { w: settings.width, h: settings.height } : undefined,
    },
  };

  return {
    stream,
    device,
    stop() {
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}