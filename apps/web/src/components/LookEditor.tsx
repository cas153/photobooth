import { useEffect, useRef, useState } from 'react';
import type { BackgroundItem, BehaviorConfig, CameraConfig } from '@photobooth/shared';
import { composePhoto, computeMask, loadImageCached } from '../lib/process';
import { openCamera, type CameraSession } from '../lib/camera';

/**
 * Visual editor for the booth's global "look": foreground brightness and
 * chroma-key tuning, previewed against the **live camera feed** (the same
 * device and mirroring the booth uses). If no camera is available it falls
 * back to a sample green-screen portrait so tuning still works.
 *
 * The preview runs the exact guest pipeline (computeMask → composePhoto) on
 * every frame, so what the admin sees here is what every photo gets. Changes
 * apply to every photo — guests no longer configure these (filters stay theirs).
 */

interface LookDraft {
  brightness: number;
  chromaKeyColor: string;
  chromaTolerance: number;
  chromaSoftness: number;
  aiEdgeSharpness: number;
  aiEdgeStrength: number;
}

interface Props {
  behavior: BehaviorConfig;
  /** Camera source + mirror — the preview matches what guests will get. */
  camera: CameraConfig;
  backgrounds: BackgroundItem[];
  /** Commit a draft patch to the server config (parent debounces/saves). */
  onCommit: (patch: Partial<LookDraft>) => void;
}

const PREVIEW_MAX = 640; // long-edge cap for the live preview (keeps tablets fast)
const FRAME_INTERVAL_MS = 33; // ~30fps cap; rendering is serialized anyway
const AI_FRAME_INTERVAL_MS = 500; // segmentation is heavy — ~2fps while tuning AI edges
const DEFAULTS: LookDraft = {
  brightness: 0,
  chromaKeyColor: '#00b140',
  chromaTolerance: 0.35,
  chromaSoftness: 0.15,
  aiEdgeSharpness: 50,
  aiEdgeStrength: 70,
};

/** Sample subject: a person on a chroma-green backdrop, drawn at runtime. */
let sampleCanvas: HTMLCanvasElement | null = null;
function getSampleCanvas(): HTMLCanvasElement {
  if (sampleCanvas) return sampleCanvas;
  const c = document.createElement('canvas');
  c.width = PREVIEW_MAX;
  c.height = 480;
  const ctx = c.getContext('2d')!;
  // Chroma backdrop (matches the default key color).
  ctx.fillStyle = '#00b140';
  ctx.fillRect(0, 0, c.width, c.height);

  const cx = c.width / 2;
  // Torso / shirt with a vertical gradient so brightness changes read clearly.
  const shirt = ctx.createLinearGradient(0, c.height * 0.6, 0, c.height);
  shirt.addColorStop(0, '#0ea5e9');
  shirt.addColorStop(1, '#075985');
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.ellipse(cx, c.height * 1.06, c.width * 0.3, c.height * 0.42, 0, Math.PI, 0);
  ctx.fill();
  // Neck + head.
  ctx.fillStyle = '#e8b98a';
  ctx.fillRect(cx - c.width * 0.045, c.height * 0.5, c.width * 0.09, c.height * 0.16);
  ctx.beginPath();
  ctx.ellipse(cx, c.height * 0.38, c.width * 0.115, c.height * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Hair.
  ctx.fillStyle = '#3f2a1e';
  ctx.beginPath();
  ctx.ellipse(cx, c.height * 0.3, c.width * 0.12, c.height * 0.11, 0, Math.PI, 0);
  ctx.fill();
  // Face.
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(cx - c.width * 0.045, c.height * 0.37, 5, 0, Math.PI * 2);
  ctx.arc(cx + c.width * 0.045, c.height * 0.37, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, c.height * 0.42, c.width * 0.045, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Yellow star badge on the shirt — a non-green prop that must survive keying.
  drawStar(ctx, cx + c.width * 0.16, c.height * 0.8, 26, 11, 5, '#facc15', '#a16207');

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

type CamState = 'paused' | 'opening' | 'live' | 'error';

export function LookEditor({ behavior, camera, backgrounds, onCommit }: Props) {
  const [draft, setDraft] = useState<LookDraft>({
    brightness: behavior.brightness ?? DEFAULTS.brightness,
    chromaKeyColor: behavior.chromaKeyColor ?? DEFAULTS.chromaKeyColor,
    chromaTolerance: behavior.chromaTolerance ?? DEFAULTS.chromaTolerance,
    chromaSoftness: behavior.chromaSoftness ?? DEFAULTS.chromaSoftness,
    aiEdgeSharpness: behavior.aiEdgeSharpness ?? DEFAULTS.aiEdgeSharpness,
    aiEdgeStrength: behavior.aiEdgeStrength ?? DEFAULTS.aiEdgeStrength,
  });
  const [previewBgId, setPreviewBgId] = useState('none');
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [cameraRequested, setCameraRequested] = useState(false);
  const [camState, setCamState] = useState<CamState>('paused');
  const [camError, setCamError] = useState<string | null>(null);
  const [camLabel, setCamLabel] = useState('');
  const [attempt, setAttempt] = useState(0);
  // Which mask tier the preview (and its sliders) target. Preview-only —
  // guests' mode still comes from the session defaults / their chip.
  const [previewMode, setPreviewMode] = useState<'chroma' | 'ai'>('chroma');
  // Set when the AI segmenter fails once: stop retrying every frame (each
  // attempt re-downloads the model) and show the raw feed + a Retry button.
  const [aiFailed, setAiFailed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);
  const sessionRef = useRef<CameraSession | null>(null);
  const renderToken = useRef(0);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const firstCommit = useRef(true);
  const bgInit = useRef(false);

  // Latest values for the render loop (the rAF closure must not go stale).
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const bgImageRef = useRef(bgImage);
  bgImageRef.current = bgImage;
  const mirrorRef = useRef(camera.mirror);
  mirrorRef.current = camera.mirror;
  const previewModeRef = useRef(previewMode);
  previewModeRef.current = previewMode;
  const aiFailedRef = useRef(aiFailed);
  aiFailedRef.current = aiFailed;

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

  // ---- Camera lifecycle: open only after the admin clicks the preview ----
  useEffect(() => {
    if (!cameraRequested) return;
    let cancelled = false;
    let session: CameraSession | null = null;
    setCamState('opening');
    setCamError(null);
    openCamera(camera.deviceId || undefined)
      .then((s) => {
        if (cancelled) {
          s.stop();
          return;
        }
        session = s;
        sessionRef.current = s;
        setCamLabel(s.device.label);
        const video = videoRef.current;
        if (video) {
          video.srcObject = s.stream;
          void video.play().catch(() => undefined);
        }
        setCamState('live');
      })
      .catch((err) => {
        if (cancelled) return;
        setCamError(err instanceof Error ? err.message : 'Camera unavailable');
        setCamState('error');
      });
    return () => {
      cancelled = true;
      session?.stop();
      sessionRef.current = null;
    };
  }, [cameraRequested, camera.deviceId, attempt]);

  // ---- Live render loop (~30fps, serialized so frames never overlap) ----
  // Uses a setTimeout chain instead of requestAnimationFrame: browsers
  // throttle rAF to zero in hidden/background tabs, which would freeze the
  // preview entirely; setTimeout still ticks (~1fps) there, so the preview
  // keeps trickling and resumes smoothly when the tab is visible again.
  useEffect(() => {
    if (camState !== 'live') return;
    let timer = 0;
    let rendering = false;
    // AI segmentation is ~50-100× slower than chroma keying; throttle the
    // loop while previewing it so the UI stays responsive.
    const interval = previewMode === 'ai' ? AI_FRAME_INTERVAL_MS : FRAME_INTERVAL_MS;
    const tick = () => {
      timer = window.setTimeout(() => {
        if (!rendering) {
          rendering = true;
          void renderLiveFrame().finally(() => {
            rendering = false;
          });
        }
        tick();
      }, interval);
    };
    tick();
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camState, previewMode]);

  // ---- Sample fallback: re-render on control changes when no live camera ----
  // NOTE: deliberately not rAF-gated — the loop above handles live mode; this
  // path must also work in hidden tabs (control changes still redraw once).
  // aiFailed is a dep so "Retry AI" (and the failure itself) redraw the sample.
  useEffect(() => {
    if (camState === 'live' || camState === 'paused') return;
    void renderSource(getSampleCanvas());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camState, draft, bgImage, previewMode, aiFailed]);

  /** Grab the current camera frame (mirror-aware, downscaled) into scratch. */
  async function renderLiveFrame(): Promise<void> {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    const vw = video.videoWidth || PREVIEW_MAX;
    const vh = video.videoHeight || 480;
    const scale = Math.min(1, PREVIEW_MAX / Math.max(vw, vh));
    const pw = Math.max(2, Math.round(vw * scale));
    const ph = Math.max(2, Math.round(vh * scale));
    if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
    const scratch = scratchRef.current;
    if (scratch.width !== pw || scratch.height !== ph) {
      scratch.width = pw;
      scratch.height = ph;
    }
    const sctx = scratch.getContext('2d')!;
    sctx.save();
    if (mirrorRef.current) {
      sctx.translate(pw, 0);
      sctx.scale(-1, 1);
    }
    sctx.drawImage(video, 0, 0, pw, ph);
    sctx.restore();
    await renderSource(scratch);
  }

  /** Run the guest pipeline over `source` and blit the result to the canvas. */
  async function renderSource(source: HTMLCanvasElement): Promise<void> {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const token = ++renderToken.current;
    const ctx = canvas.getContext('2d')!;
    if (canvas.width !== source.width || canvas.height !== source.height) {
      canvas.width = source.width;
      canvas.height = source.height;
    }
    // Show the raw frame first so the backdrop is visible even mid-render.
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0);
    try {
      const d = draftRef.current;
      // AI mode: once the segmenter has failed, stop retrying every frame
      // (each attempt re-downloads the model) — show the raw feed instead;
      // the admin can retry via the note's button or by re-picking the mode.
      const mode = aiFailedRef.current ? ('none' as const) : previewModeRef.current;
      const opts = {
        mode,
        background: bgImageRef.current,
        keyColor: d.chromaKeyColor,
        tolerance: d.chromaTolerance,
        softness: d.chromaSoftness,
        aiSharpness: d.aiEdgeSharpness,
        aiStrength: d.aiEdgeStrength,
        filter: 'none' as const,
        brightness: d.brightness,
      };
      const mask = await computeMask(source, opts);
      if (token !== renderToken.current) return; // superseded by a newer frame
      if (mode === 'ai' && !mask) {
        if (!aiFailedRef.current) setAiFailed(true);
        const raw = composePhoto(source, null, { ...opts, mode: 'none' });
        if (token !== renderToken.current) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(raw, 0, 0);
        return;
      }
      const out = composePhoto(source, mask, opts);
      if (token !== renderToken.current) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(out, 0, 0);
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
        aiEdgeSharpness: draft.aiEdgeSharpness,
        aiEdgeStrength: draft.aiEdgeStrength,
      });
    }, 350);
    return () => window.clearTimeout(t);
  }, [draft]);

  const set = (patch: Partial<LookDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const reset = () => setDraft({ ...DEFAULTS });
  const switchMode = (m: 'chroma' | 'ai') => {
    setPreviewMode(m);
    setAiFailed(false); // give the segmenter another chance on switch
  };
  const isDirty =
    draft.brightness !== DEFAULTS.brightness ||
    draft.chromaKeyColor.toLowerCase() !== DEFAULTS.chromaKeyColor ||
    draft.chromaTolerance !== DEFAULTS.chromaTolerance ||
    draft.chromaSoftness !== DEFAULTS.chromaSoftness ||
    draft.aiEdgeSharpness !== DEFAULTS.aiEdgeSharpness ||
    draft.aiEdgeStrength !== DEFAULTS.aiEdgeStrength;

  return (
    <div className="look-editor">
      {/* Hidden playback element for the camera stream. Clipped rather than
          display:none — some browsers pause playback of fully hidden videos. */}
      <video
        ref={videoRef}
        className="look-video-hidden"
        autoPlay
        playsInline
        muted
        aria-hidden="true"
      />

      <div className="look-preview">
        <div className="look-canvas-wrap">
          <canvas ref={canvasRef} width={PREVIEW_MAX} height={480} aria-label="Look preview" />
          {camState === 'paused' && (
            <button
              className="look-preview-paused"
              type="button"
              onClick={() => setCameraRequested(true)}
              aria-label="Open camera preview"
            >
              <svg
                className="look-preview-eyeoff"
                viewBox="0 0 24 24"
                width="56"
                height="56"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8s4-8 11-8c1.31 0 2.57.27 3.74.74" />
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </svg>
              <span>Camera preview paused</span>
              <span className="small">Click to open the camera</span>
            </button>
          )}
        </div>
        {camState !== 'paused' && (
          <p className="small look-caption">
            {camState === 'live' && (
              <>
                ● <b>Live camera</b>
                {camLabel ? ` — ${camLabel}` : ''} · mirrored: {camera.mirror ? 'on' : 'off'} ·
                processed with the exact guest pipeline. These settings apply to <b>every</b> photo.
              </>
            )}
            {camState === 'opening' && <>Starting camera…</>}
            {camState === 'error' && (
              <>
                Sample subject on a chroma backdrop — no camera available, so tuning uses the
                sample. These settings apply to <b>every</b> photo.
              </>
            )}
          </p>
        )}
        {camState === 'error' && (
          <div className="look-cam-error">
            <span className="small">{camError}</span>
            <button className="btn btn-ghost" onClick={() => setAttempt((a) => a + 1)}>
              Retry camera
            </button>
          </div>
        )}
        {previewMode === 'ai' && aiFailed && (
          <div className="look-cam-error">
            <span className="small">
              AI model couldn't load here — preview shows the raw feed. Settings still
              save and apply to photos once the model is available.
            </span>
            <button className="btn btn-ghost" onClick={() => setAiFailed(false)}>
              Retry AI
            </button>
          </div>
        )}
      </div>

      <div className="look-controls">
        <div className="admin-field">
          <label>Preview mask</label>
          <div className="chip-row">
            <button
              className={`chip${previewMode === 'chroma' ? ' active' : ''}`}
              onClick={() => switchMode('chroma')}
            >
              Chroma key
            </button>
            <button
              className={`chip${previewMode === 'ai' ? ' active' : ''}`}
              onClick={() => switchMode('ai')}
            >
              AI cutout
            </button>
          </div>
          <p className="small">
            {previewMode === 'ai'
              ? 'Tuning the MediaPipe person segmentation behind AI-cutout photos.'
              : 'Tuning the color keying behind green-screen photos.'}
          </p>
        </div>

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

        {previewMode === 'chroma' ? (
          <>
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
          </>
        ) : (
          <>
            <div className="admin-field">
              <label htmlFor="look-aisharp">
                Border sharpness: {draft.aiEdgeSharpness}
              </label>
              <input
                id="look-aisharp"
                type="range"
                min={0}
                max={100}
                step={5}
                value={draft.aiEdgeSharpness}
                onChange={(e) => set({ aiEdgeSharpness: Number(e.target.value) })}
              />
            </div>

            <div className="admin-field">
              <label htmlFor="look-aistrength">
                Cutout strength: {draft.aiEdgeStrength}
              </label>
              <input
                id="look-aistrength"
                type="range"
                min={0}
                max={100}
                step={5}
                value={draft.aiEdgeStrength}
                onChange={(e) => set({ aiEdgeStrength: Number(e.target.value) })}
              />
            </div>
          </>
        )}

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