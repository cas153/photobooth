import { useEffect, useRef, useState } from 'react';
import type { BackgroundItem, BehaviorConfig } from '@photobooth/shared';
import { composePhoto, computeMask, loadImageCached } from '../lib/process';

/**
 * Visual editor for the booth's global "look": foreground brightness and
 * chroma-key tuning, previewed live against a sample green-screen portrait.
 *
 * The preview runs the exact guest pipeline (computeMask → composePhoto),
 * so what the admin sees here is what every photo gets. Changes are applied
 * to every photo — guests no longer configure these (filters stay theirs).
 */

interface LookDraft {
  brightness: number;
  chromaKeyColor: string;
  chromaTolerance: number;
  chromaSoftness: number;
}

interface Props {
  behavior: BehaviorConfig;
  backgrounds: BackgroundItem[];
  /** Commit a draft patch to the server config (parent debounces/saves). */
  onCommit: (patch: Partial<LookDraft>) => void;
}

const PREVIEW_W = 640;
const PREVIEW_H = 480;
const DEFAULTS: LookDraft = {
  brightness: 0,
  chromaKeyColor: '#00b140',
  chromaTolerance: 0.35,
  chromaSoftness: 0.15,
};

/** Sample subject: a person on a chroma-green backdrop, drawn at runtime. */
let sampleCanvas: HTMLCanvasElement | null = null;
function getSampleCanvas(): HTMLCanvasElement {
  if (sampleCanvas) return sampleCanvas;
  const c = document.createElement('canvas');
  c.width = PREVIEW_W;
  c.height = PREVIEW_H;
  const ctx = c.getContext('2d')!;
  // Chroma backdrop (matches the default key color).
  ctx.fillStyle = '#00b140';
  ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);

  const cx = PREVIEW_W / 2;
  // Torso / shirt with a vertical gradient so brightness changes read clearly.
  const shirt = ctx.createLinearGradient(0, PREVIEW_H * 0.6, 0, PREVIEW_H);
  shirt.addColorStop(0, '#0ea5e9');
  shirt.addColorStop(1, '#075985');
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.ellipse(cx, PREVIEW_H * 1.06, PREVIEW_W * 0.3, PREVIEW_H * 0.42, 0, Math.PI, 0);
  ctx.fill();
  // Neck + head.
  ctx.fillStyle = '#e8b98a';
  ctx.fillRect(cx - PREVIEW_W * 0.045, PREVIEW_H * 0.5, PREVIEW_W * 0.09, PREVIEW_H * 0.16);
  ctx.beginPath();
  ctx.ellipse(cx, PREVIEW_H * 0.38, PREVIEW_W * 0.115, PREVIEW_H * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Hair.
  ctx.fillStyle = '#3f2a1e';
  ctx.beginPath();
  ctx.ellipse(cx, PREVIEW_H * 0.3, PREVIEW_W * 0.12, PREVIEW_H * 0.11, 0, Math.PI, 0);
  ctx.fill();
  // Face.
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(cx - PREVIEW_W * 0.045, PREVIEW_H * 0.37, 5, 0, Math.PI * 2);
  ctx.arc(cx + PREVIEW_W * 0.045, PREVIEW_H * 0.37, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, PREVIEW_H * 0.42, PREVIEW_W * 0.045, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Yellow star badge on the shirt — a non-green prop that must survive keying.
  drawStar(ctx, cx + PREVIEW_W * 0.16, PREVIEW_H * 0.8, 26, 11, 5, '#facc15', '#a16207');

  sampleCanvas = c;
  return c;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r1: number,
  r2: number,
  points: number,
  fill: string,
  stroke: string,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = (Math.PI / points) * i - Math.PI / 2;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.stroke();
}

export function LookEditor({ behavior, backgrounds, onCommit }: Props) {
  const [draft, setDraft] = useState<LookDraft>({
    brightness: behavior.brightness ?? DEFAULTS.brightness,
    chromaKeyColor: behavior.chromaKeyColor ?? DEFAULTS.chromaKeyColor,
    chromaTolerance: behavior.chromaTolerance ?? DEFAULTS.chromaTolerance,
    chromaSoftness: behavior.chromaSoftness ?? DEFAULTS.chromaSoftness,
  });
  const [previewBgId, setPreviewBgId] = useState('none');
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderToken = useRef(0);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const firstCommit = useRef(true);
  const bgInit = useRef(false);

  // Pick a sensible default preview background once the catalog arrives.
  useEffect(() => {
    if (bgInit.current || backgrounds.length === 0) return;
    bgInit.current = true;
    const def = behavior.defaultBackgroundId;
    setPreviewBgId(
      def && def !== 'none' && backgrounds.some((b) => b.id === def) ? def : backgrounds[0]!.id,
    );
  }, [backgrounds, behavior.defaultBackgroundId]);

  // Load the selected preview background.
  useEffect(() => {
    let cancelled = false;
    const bg = backgrounds.find((b) => b.id === previewBgId);
    if (!bg) {
      setBgImage(null);
      return;
    }
    loadImageCached(bg.url)
      .then((img) => {
        if (!cancelled) setBgImage(img);
      })
      .catch(() => {
        if (!cancelled) setBgImage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [previewBgId, backgrounds]);

  // Render the preview whenever the draft or background changes.
  // NOTE: deliberately NOT gated behind requestAnimationFrame — browsers
  // throttle rAF to zero in hidden/background tabs (screen dim, lost focus),
  // which would freeze the preview exactly when nobody is looking at it.
  // renderPreview is async + token-guarded, so concurrent renders are safe.
  useEffect(() => {
    void renderPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, bgImage]);

  async function renderPreview(): Promise<void> {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const token = ++renderToken.current;
    const ctx = canvas.getContext('2d')!;
    if (canvas.width !== PREVIEW_W || canvas.height !== PREVIEW_H) {
      canvas.width = PREVIEW_W;
      canvas.height = PREVIEW_H;
    }
    // Start from the raw sample so the backdrop is visible even before keying.
    ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    ctx.drawImage(getSampleCanvas(), 0, 0);
    try {
      const sample = getSampleCanvas();
      const opts = {
        mode: 'chroma' as const,
        background: bgImage,
        keyColor: draft.chromaKeyColor,
        tolerance: draft.chromaTolerance,
        softness: draft.chromaSoftness,
        filter: 'none' as const,
        brightness: draft.brightness,
      };
      const mask = await computeMask(sample, opts);
      if (token !== renderToken.current) return; // a newer render superseded this one
      const out = composePhoto(sample, mask, opts);
      if (token !== renderToken.current) return;
      ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
      ctx.drawImage(out, 0, 0, PREVIEW_W, PREVIEW_H);
    } catch (err) {
      console.warn('[look-editor] preview render failed:', err);
    }
  }

  // Debounced auto-save of the draft (skip the initial mount).
  useEffect(() => {
    if (firstCommit.current) {
      firstCommit.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      commitRef.current({
        brightness: draft.brightness,
        chromaKeyColor: draft.chromaKeyColor,
        chromaTolerance: draft.chromaTolerance,
        chromaSoftness: draft.chromaSoftness,
      });
    }, 350);
    return () => window.clearTimeout(t);
  }, [draft]);

  const set = (patch: Partial<LookDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const reset = () => setDraft({ ...DEFAULTS });
  const isDirty =
    draft.brightness !== DEFAULTS.brightness ||
    draft.chromaKeyColor.toLowerCase() !== DEFAULTS.chromaKeyColor ||
    draft.chromaTolerance !== DEFAULTS.chromaTolerance ||
    draft.chromaSoftness !== DEFAULTS.chromaSoftness;

  return (
    <div className="look-editor">
      <div className="look-preview">
        <canvas ref={canvasRef} width={PREVIEW_W} height={PREVIEW_H} aria-label="Look preview" />
        <p className="small">
          Live preview — sample subject on a chroma backdrop, processed with the exact guest
          pipeline. These settings apply to <b>every</b> photo.
        </p>
      </div>

      <div className="look-controls">
        <div className="admin-field">
          <label htmlFor="look-brightness">
            Foreground brightness: {draft.brightness > 0 ? `+${draft.brightness}` : draft.brightness}
          </label>
          <input
            id="look-brightness"
            type="range"
            min={-100}
            max={100}
            step={5}
            value={draft.brightness}
            onChange={(e) => set({ brightness: Number(e.target.value) })}
          />
        </div>

        <div className="admin-field">
          <label htmlFor="look-keycolor">Chroma key color</label>
          <input
            id="look-keycolor"
            type="color"
            value={draft.chromaKeyColor}
            onChange={(e) => set({ chromaKeyColor: e.target.value })}
          />
        </div>

        <div className="admin-field">
          <label htmlFor="look-tolerance">
            Key tolerance: {draft.chromaTolerance.toFixed(2)}
          </label>
          <input
            id="look-tolerance"
            type="range"
            min={0.05}
            max={0.9}
            step={0.05}
            value={draft.chromaTolerance}
            onChange={(e) => set({ chromaTolerance: Number(e.target.value) })}
          />
        </div>

        <div className="admin-field">
          <label htmlFor="look-softness">
            Edge softness: {draft.chromaSoftness.toFixed(2)}
          </label>
          <input
            id="look-softness"
            type="range"
            min={0}
            max={0.5}
            step={0.05}
            value={draft.chromaSoftness}
            onChange={(e) => set({ chromaSoftness: Number(e.target.value) })}
          />
        </div>

        <div className="admin-field">
          <label htmlFor="look-bg">Preview over</label>
          <select
            id="look-bg"
            value={previewBgId}
            onChange={(e) => setPreviewBgId(e.target.value)}
          >
            <option value="none">None (dark backdrop)</option>
            {backgrounds.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        <button className="btn btn-ghost" onClick={reset} disabled={!isDirty}>
          Reset to defaults
        </button>
      </div>
    </div>
  );
}