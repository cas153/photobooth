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

export function getSegmenter(): Promise<ImageSegmenter | null> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
        const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
        return await ImageSegmenter.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: true,
        });
      } catch (err) {
        console.warn('[segmenter] failed to load MediaPipe model; AI backgrounds disabled:', err);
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
      return null; // WebGLTexture-only path not needed for a still capture
    }
    return { data: out, width: w, height: h };
  } catch (err) {
    console.warn('[segmenter] segmentation failed:', err);
    return null;
  }
}