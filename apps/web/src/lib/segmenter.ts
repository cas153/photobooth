/**
 * Lazy MediaPipe Selfie Segmenter wrapper (ADR 0003, tier 2).
 *
 * Loads the WASM runtime + selfie segmenter model on first use and caches
 * the instance. Every failure path resolves to `null` so callers can fall
 * back to chroma key or "no replacement" without crashing the booth.
 */

import type { ImageSegmenter } from '@mediapipe/tasks-vision';

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

let segmenterPromise: Promise<ImageSegmenter | null> | null = null;

type Delegate = 'GPU' | 'CPU';

/**
 * Firefox cannot read back GPU-generated masks: its WebGL implementation
 * rejects the RED/FLOAT readPixels combination MediaPipe uses for R32F
 * attachments (upstream bug google-ai-edge/mediapipe#5879, still open — the
 * mask comes back empty or errors). The maintainer-recommended workaround is
 * the CPU delegate, which skips the WebGL readback entirely. Firefox desktop
 * and iOS (FxiOS) go straight to CPU; every other browser keeps the GPU.
 */
function isFirefox(): boolean {
  return /firefox|fxios/i.test(navigator.userAgent);
}

async function createSegmenter(delegate: Delegate): Promise<ImageSegmenter> {
  const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
  return ImageSegmenter.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'IMAGE',
    outputCategoryMask: true,
    outputConfidenceMasks: true,
  });
}

export function getSegmenter(): Promise<ImageSegmenter | null> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        // Debug override: ?ai=cpu / ?ai=gpu forces a delegate (used to verify
        // the CPU path on machines where the GPU backend misbehaves).
        const forced = new URLSearchParams(location.search).get('ai');
        if (forced === 'cpu' || (!forced && isFirefox())) {
          console.info('[segmenter] using CPU delegate', forced ? '(forced via ?ai=cpu)' : '(Firefox — upstream GPU mask readback bug #5879)');
          return await createSegmenter('CPU');
        }
        try {
          return await createSegmenter('GPU');
        } catch (gpuErr) {
          // GPU delegate unavailable/broken on this device (headless, odd GPU
          // blocklists, …) — CPU always works, just slower. The booth must
          // never dead-end on a rendering-backend quirk.
          console.warn('[segmenter] GPU delegate failed; retrying with CPU:', gpuErr);
          return await createSegmenter('CPU');
        }
      } catch (err) {
        console.error('[segmenter] failed to load MediaPipe model; AI backgrounds disabled:', err);
        segmenterPromise = null; // allow retry next time
        return null;
      }
    })();
  }
  return segmenterPromise;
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
    const result = segmenter.segment(canvas);
    // confidenceMasks[0] holds per-pixel person confidence as a single channel.
    const mask = result.confidenceMasks?.[0] ?? result.categoryMask;
    if (!mask) return null;
    const w = mask.width;
    const h = mask.height;

    // Build an RGBA buffer whose alpha channel carries the confidence.
    const out = new Uint8ClampedArray(w * h * 4);
    if (mask.hasFloat32Array()) {
      const f = mask.getAsFloat32Array(); // single channel, ~0..1
      for (let i = 0; i < w * h; i++) {
        const conf = Math.max(0, Math.min(1, f[i] ?? 0));
        const o = i * 4;
        out[o] = 255;
        out[o + 1] = 255;
        out[o + 2] = 255;
        out[o + 3] = Math.round(conf * 255);
      }
    } else if (mask.hasUint8Array()) {
      const u = mask.getAsUint8Array(); // single channel, 0..255
      for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        out[o] = 255;
        out[o + 1] = 255;
        out[o + 2] = 255;
        out[o + 3] = u[i] ?? 0;
      }
    } else {
      // Texture-only mask: this browser's GPU backend can't hand us CPU
      // readable pixels (same failure class as the Firefox readPixels bug).
      // Log it — a silent null here is indistinguishable from "no person".
      console.warn('[segmenter] segmentation mask not CPU-readable in this browser (texture-only) — AI cutout unavailable here; try the CPU delegate');
      return null;
    }
    return { data: out, width: w, height: h };
  } catch (err) {
    console.warn('[segmenter] segmentation failed:', err);
    return null;
  }
}