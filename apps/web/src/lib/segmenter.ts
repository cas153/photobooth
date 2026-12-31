/**
 * Lazy MediaPipe Selfie Segmenter wrapper (ADR 0003, tier 2).
 *
 * Loads the WASM runtime + selfie segmenter model on first use and caches
 * the instance. Every failure path resolves to `null` so callers can fall
 * back to chroma key or "no replacement" without crashing the booth.
 *
 * Model: the landscape selfie segmenter (256×144) is used because the booth
 * camera is 16:9 and it is roughly 2× faster than the square model. It is
 * still a person-only model; see `process.ts` for chroma-assisted prop
 * preservation.
 *
 * Delegate policy: GPU by default, CPU for Firefox (upstream GPU mask
 * readback bug #5879) or `?ai=cpu`. MediaPipe's GPU masks live in a texture;
 * we read them back with `getAsFloat32Array()` (the `hasFloat32Array()` /
 * `hasUint8Array()` probes return false for texture-only masks even though
 * readback works). Only if readback throws do we switch to CPU and retry.
 */

import type { ImageSegmenter } from '@mediapipe/tasks-vision';

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter_landscape/float16/latest/selfie_segmenter_landscape.tflite';

let segmenterPromise: Promise<ImageSegmenter | null> | null = null;
let activeDelegate: 'GPU' | 'CPU' | null = null;

type Delegate = 'GPU' | 'CPU';

/**
 * Firefox cannot read back GPU-generated masks: its WebGL implementation
 * rejects the RED/FLOAT readPixels combination MediaPipe uses for R32F
 * attachments (upstream bug google-ai-edge/mediapipe#5879, still open — the
 * mask comes back empty or errors). The maintainer-recommended workaround is
 * the CPU delegate, which skips the WebGL readback entirely. Firefox desktop
 * and iOS (FxiOS) go straight to CPU; every other browser keeps the GPU
 * (with a runtime CPU retry if its masks turn out unreadable).
 */
function isFirefox(): boolean {
  return /firefox|fxios/i.test(navigator.userAgent);
}

async function createSegmenter(delegate: Delegate): Promise<ImageSegmenter> {
  const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
  return ImageSegmenter.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  });
}

/** Lazily load and cache the MediaPipe selfie segmenter, or null when unavailable. */
export function getSegmenter(): Promise<ImageSegmenter | null> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        // Debug override: ?ai=cpu / ?ai=gpu forces a delegate (used to verify
        // the CPU path on machines where the GPU backend misbehaves).
        const forced = new URLSearchParams(location.search).get('ai');
        if (forced === 'cpu' || (!forced && isFirefox())) {
          activeDelegate = 'CPU';
          console.info('[segmenter] using CPU delegate', forced ? '(forced via ?ai=cpu)' : '(Firefox — upstream GPU mask readback bug #5879)');
          return await createSegmenter('CPU');
        }
        try {
          activeDelegate = 'GPU';
          return await createSegmenter('GPU');
        } catch (gpuErr) {
          // GPU delegate unavailable/broken on this device (headless, odd GPU
          // blocklists, …) — CPU always works, just slower. The booth must
          // never dead-end on a rendering-backend quirk.
          console.warn('[segmenter] GPU delegate failed; retrying with CPU:', gpuErr);
          activeDelegate = 'CPU';
          return await createSegmenter('CPU');
        }
      } catch (err) {
        console.error('[segmenter] failed to load MediaPipe model; AI Cutout disabled:', err);
        segmenterPromise = null; // allow retry next time
        activeDelegate = null;
        return null;
      }
    })();
  }
  return segmenterPromise;
}

interface MaskLike {
  width: number;
  height: number;
  getAsFloat32Array(): Float32Array;
  getAsUint8Array(): Uint8Array;
}

/**
 * Convert a MediaPipe mask into an RGBA buffer whose alpha channel carries
 * the person confidence (0–255). Returns null if the mask cannot be read
 * back at all — callers treat that as a failure.
 */
function maskToBuffer(
  mask: MaskLike,
): { data: Uint8ClampedArray; width: number; height: number } | null {
  const w = mask.width;
  const h = mask.height;
  const out = new Uint8ClampedArray(w * h * 4);

  try {
    const f = mask.getAsFloat32Array(); // single channel, ~0..1
    for (let i = 0; i < w * h; i++) {
      const conf = Math.max(0, Math.min(1, f[i] ?? 0));
      const o = i * 4;
      out[o] = 255;
      out[o + 1] = 255;
      out[o + 2] = 255;
      out[o + 3] = Math.round(conf * 255);
    }
    return { data: out, width: w, height: h };
  } catch {
    // Some backends only expose a uint8 copy; use it as a fallback.
  }

  try {
    const u = mask.getAsUint8Array(); // single channel, 0..255
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      out[o] = 255;
      out[o + 1] = 255;
      out[o + 2] = 255;
      out[o + 3] = u[i] ?? 0;
    }
    return { data: out, width: w, height: h };
  } catch {
    return null;
  }
}

let lastTimestamp = 0;
function nextTimestamp(): number {
  const now = performance.now();
  lastTimestamp = Math.max(now, lastTimestamp + 1);
  return lastTimestamp;
}

/**
 * Run segmentation on a canvas with the given segmenter; null on any failure.
 * Uses the VIDEO callback API so MediaPipe can hand us the mask without an
 * extra result copy (the callback result is only valid inside the callback).
 */
function segmentWith(
  segmenter: ImageSegmenter,
  canvas: HTMLCanvasElement,
): { data: Uint8ClampedArray; width: number; height: number } | null {
  let buf: { data: Uint8ClampedArray; width: number; height: number } | null = null;
  segmenter.segmentForVideo(canvas, nextTimestamp(), (result) => {
    // confidenceMasks[0] holds per-pixel person confidence as a single channel.
    const mask = result.confidenceMasks?.[0];
    if (mask) buf = maskToBuffer(mask as MaskLike);
  });
  return buf;
}

/**
 * Run person segmentation on a canvas; returns an alpha mask buffer
 * (alpha = person confidence 0–255) at the *mask's* resolution, or null on
 * failure. Caller scales the mask to the photo when compositing.
 */
export async function segmentPerson(
  canvas: HTMLCanvasElement,
): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  try {
    const segmenter = await getSegmenter();
    if (!segmenter) return null;
    let buf = segmentWith(segmenter, canvas);
    if (buf) return buf;

    // Readback failed: switch to the CPU delegate and retry once; the CPU
    // segmenter is cached for later calls.
    if (activeDelegate === 'GPU') {
      console.warn(
        '[segmenter] GPU mask readback failed; switching to CPU delegate and retrying',
      );
      activeDelegate = 'CPU';
      segmenterPromise = createSegmenter('CPU').catch((err) => {
        console.error('[segmenter] CPU fallback failed:', err);
        return null;
      });
      const cpu = await segmenterPromise;
      if (cpu) buf = segmentWith(cpu, canvas);
    }

    if (!buf) {
      // Log it — a silent null here is indistinguishable from "no person".
      console.warn(
        '[segmenter] segmentation mask unreadable in this browser — AI cutout unavailable here',
      );
      return null;
    }
    return buf;
  } catch (err) {
    console.warn('[segmenter] segmentation failed:', err);
    return null;
  }
}
