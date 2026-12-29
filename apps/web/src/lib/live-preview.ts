/**
 * Live preview engine — runs the guest processing pipeline over a live video
 * (or a static sample canvas) and blits the result to an output canvas.
 *
 * Used by the camera screen (chroma at full rate, AI with decoupled mask and
 * display loops) and the admin look editor (serialized serial loop, sample
 * fallback). The engine takes explicit input options and exposes
 * start/update/stop, so preview behavior is independent of React components.
 */

import type { BackgroundMode } from '@photobooth/shared';
import { composePhoto, computeMask } from './process';
import { processOptions, type LookSettings } from './look';

export type PreviewSource = HTMLVideoElement | HTMLCanvasElement;

export interface LivePreviewOptions {
  /** Output canvas that receives composited frames. */
  canvas: HTMLCanvasElement;
  /** Live video element or a static canvas (sample subject). */
  source: PreviewSource;
  mode: BackgroundMode;
  background: HTMLImageElement | null;
  look: LookSettings;
  /** Long-edge cap for composited frames. */
  maxDim: number;
  /** Mirror the source horizontally while drawing into the scratch canvas. */
  mirror?: boolean;
  /** Serial frame interval in ms (default 33). */
  frameIntervalMs?: number;
  /** AI strategy: serial (one throttled loop) or decoupled (mask + display). */
  aiStrategy?: 'serial' | 'decoupled';
  /** Long-edge cap for AI mask input (default 480). */
  maskMaxDim?: number;
  /** Show the raw frame before the mask lands (serial AI / look editor). */
  showRawFirst?: boolean;
  /** Render one frame and do not loop (static sample). */
  singleFrame?: boolean;
  /** Consecutive AI mask failures before reporting unavailable (default 3). */
  aiFailureLimit?: number;
  /** Called once when the AI mask cannot be produced. */
  onAiUnavailable?: () => void;
}

export class LivePreview {
  private opts: LivePreviewOptions;
  private stopped = false;
  private run = 0;
  private timer: number | null = null;
  private maskTimer: number | null = null;
  private displayTimer: number | null = null;
  private rendering = false;
  private displayBusy = false;
  private scratch: HTMLCanvasElement | null = null;
  private maskScratch: HTMLCanvasElement | null = null;
  private latestMask: Uint8ClampedArray | null = null;
  private aiFails = 0;
  private aiReported = false;

  constructor(opts: LivePreviewOptions) {
    this.opts = opts;
    this.restart();
  }

  /** Stop all loops and invalidate in-flight renders. */
  stop(): void {
    this.stopped = true;
    this.run += 1;
    this.clearTimers();
  }

  /**
   * Update options. Structural changes (mode/source) restart the loops; a
   * static sample re-renders once on any change; live loops pick up look or
   * background changes on their next tick.
   */
  update(patch: Partial<LivePreviewOptions>): void {
    const modeChanged = patch.mode !== undefined && patch.mode !== this.opts.mode;
    const sourceChanged = patch.source !== undefined && patch.source !== this.opts.source;
    this.opts = { ...this.opts, ...patch };
    if (modeChanged || sourceChanged || this.opts.singleFrame) this.restart();
  }

  private clearTimers(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    if (this.maskTimer !== null) window.clearTimeout(this.maskTimer);
    if (this.displayTimer !== null) window.clearTimeout(this.displayTimer);
    this.timer = null;
    this.maskTimer = null;
    this.displayTimer = null;
  }

  private restart(): void {
    this.clearTimers();
    this.stopped = false;
    this.rendering = false;
    this.displayBusy = false;
    this.latestMask = null;
    this.aiFails = 0;
    this.aiReported = false;
    const run = ++this.run;
    if (this.opts.mode === 'ai' && this.opts.aiStrategy === 'decoupled' && !this.opts.singleFrame) {
      this.startDecoupled(run);
    } else {
      this.startSerial(run);
    }
  }

  private reportAiUnavailable(): void {
    if (this.aiReported) return;
    this.aiReported = true;
    this.opts.onAiUnavailable?.();
  }

  // ---- Frame helpers ------------------------------------------------------

  /** Draw the current source frame into a scratch canvas capped at maxDim. */
  private grab(source: PreviewSource, maxDim: number, mirror: boolean, isMask: boolean): HTMLCanvasElement | null {
    let scratch = isMask ? this.maskScratch : this.scratch;
    if (!scratch) {
      scratch = document.createElement('canvas');
      if (isMask) this.maskScratch = scratch;
      else this.scratch = scratch;
    }

    if (source instanceof HTMLVideoElement) {
      if (source.readyState < 2) return null;
      const vw = source.videoWidth || 1280;
      const vh = source.videoHeight || 720;
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      const w = Math.max(2, Math.round(vw * scale));
      const h = Math.max(2, Math.round(vh * scale));
      if (scratch.width !== w || scratch.height !== h) {
        scratch.width = w;
        scratch.height = h;
      }
      const ctx = scratch.getContext('2d')!;
      ctx.save();
      if (mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(source, 0, 0, w, h);
      ctx.restore();
      return scratch;
    }

    // Static canvas source (sample subject): keep its native dimensions.
    const w = source.width;
    const h = source.height;
    if (scratch.width !== w || scratch.height !== h) {
      scratch.width = w;
      scratch.height = h;
    }
    const ctx = scratch.getContext('2d')!;
    ctx.save();
    if (mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, 0, 0);
    ctx.restore();
    return scratch;
  }

  private blit(out: HTMLCanvasElement, run: number): void {
    if (this.stopped || run !== this.run) return;
    const canvas = this.opts.canvas;
    if (canvas.width !== out.width || canvas.height !== out.height) {
      canvas.width = out.width;
      canvas.height = out.height;
    }
    canvas.getContext('2d')!.drawImage(out, 0, 0);
  }

  // ---- Serial loop --------------------------------------------------------

  private startSerial(run: number): void {
    if (this.opts.singleFrame) {
      this.rendering = true;
      void this.renderSerial(run).finally(() => {
        this.rendering = false;
      });
      return;
    }
    const tick = (): void => {
      if (this.stopped || run !== this.run) return;
      this.timer = window.setTimeout(() => {
        if (!this.rendering && !this.stopped && run === this.run) {
          this.rendering = true;
          void this.renderSerial(run).finally(() => {
            this.rendering = false;
          });
        }
        tick();
      }, this.opts.frameIntervalMs ?? 33);
    };
    tick();
  }

  private async renderSerial(run: number): Promise<void> {
    if (this.stopped || run !== this.run) return;
    const opts = this.opts;
    const frame = this.grab(opts.source, opts.maxDim, opts.mirror ?? false, false);
    if (!frame) return;

    const effectiveMode: BackgroundMode = opts.mode === 'ai' && this.aiReported ? 'none' : opts.mode;
    if (opts.showRawFirst || effectiveMode === 'none') this.blit(frame, run);
    if (effectiveMode === 'none') return;

    const options = processOptions({ mode: effectiveMode, background: opts.background, look: opts.look });
    const mask = await computeMask(frame, options);
    if (this.stopped || run !== this.run) return;

    if (effectiveMode === 'ai' && !mask) {
      this.aiFails += 1;
      if (this.aiFails >= (opts.aiFailureLimit ?? 3)) this.reportAiUnavailable();
      const raw = composePhoto(frame, null, { ...options, mode: 'none' });
      this.blit(raw, run);
      return;
    }

    const out = composePhoto(frame, mask, mask ? options : { ...options, mode: 'none' });
    this.blit(out, run);
  }

  // ---- Decoupled AI loops (camera screen) ---------------------------------

  private startDecoupled(run: number): void {
    const maskLoop = async (): Promise<void> => {
      if (this.stopped || run !== this.run) return;
      const opts = this.opts;
      const frame = this.grab(opts.source, opts.maskMaxDim ?? 480, opts.mirror ?? false, true);
      if (!frame) {
        this.maskTimer = window.setTimeout(() => void maskLoop(), 16);
        return;
      }
      const t0 = performance.now();
      const mask = await computeMask(frame, processOptions({ mode: 'ai', background: null, look: opts.look }));
      const took = performance.now() - t0;
      if (this.stopped || run !== this.run) return;
      if (mask) {
        this.latestMask = mask;
        this.aiFails = 0;
      } else if (++this.aiFails >= (opts.aiFailureLimit ?? 3)) {
        this.reportAiUnavailable();
        return;
      }
      this.maskTimer = window.setTimeout(() => void maskLoop(), Math.max(16, took));
    };

    const displayLoop = (): void => {
      if (this.stopped || run !== this.run) return;
      this.displayTimer = window.setTimeout(() => {
        if (!this.displayBusy && !this.stopped && run === this.run) {
          this.displayBusy = true;
          void this.renderDisplay(run).finally(() => {
            this.displayBusy = false;
          });
        }
        displayLoop();
      }, 16);
    };

    void maskLoop();
    displayLoop();
  }

  private async renderDisplay(run: number): Promise<void> {
    const opts = this.opts;
    const frame = this.grab(opts.source, opts.maxDim, opts.mirror ?? false, false);
    if (!frame) return;
    if (!this.latestMask) {
      this.blit(frame, run);
      return;
    }
    const out = composePhoto(
      frame,
      this.latestMask,
      processOptions({ mode: 'ai', background: opts.background, look: opts.look }),
    );
    this.blit(out, run);
  }
}
