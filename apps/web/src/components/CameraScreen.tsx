import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackgroundItem, PublicConfig } from '@photobooth/shared';
import type { BoothState } from '../App';
import { api } from '../lib/api';
import { captureFrame, openCamera, type CameraSession } from '../lib/camera';
import { computeMask, composePhoto, loadImageCached } from '../lib/process';
import { playBeep, playShutter, unlockAudio } from '../lib/sound';

interface Props {
  config: PublicConfig;
  booth: BoothState;
  patchBooth: (patch: Partial<BoothState>) => void;
  onBack: () => void;
  onCaptured: (raw: HTMLCanvasElement, cameraLabel: string, cameraId: string) => void;
}

/**
 * Live camera screen: preview, background picker, countdown with one beep per
 * displayed number, then shutter, capture → editor. The camera source itself is configured by
 * the host in the admin page (guests never pick devices).
 *
 * While a background-replacement mode is active the preview runs the guest
 * pipeline live, so guests see the composite (and the countdown) over their
 * chosen background instead of only after the photo is taken.
 */
export function CameraScreen({ config, booth, patchBooth, onBack, onCaptured }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const sessionRef = useRef<CameraSession | null>(null);
  const [backgrounds, setBackgrounds] = useState<BackgroundItem[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(true);
  const countdownTimers = useRef<number[]>([]);

  // Live processed preview (background replacement shown before capture).
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);
  const maskSourceRef = useRef<HTMLCanvasElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const previewRun = useRef(0);
  const aiFails = useRef(0);
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const [bgVersion, setBgVersion] = useState(0);

  const mirror = config.camera.mirror;
  const countdownSeconds = Math.max(1, config.behavior.countdownSeconds);

  // ---- Camera lifecycle ---------------------------------------------------
  const openSession = useCallback(
    async (deviceId?: string) => {
      setOpening(true);
      setError(null);
      sessionRef.current?.stop();
      try {
        const session = await openCamera(deviceId || config.camera.deviceId || undefined);
        sessionRef.current = session;
        if (videoRef.current) {
          videoRef.current.srcObject = session.stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Camera unavailable');
      } finally {
        setOpening(false);
      }
    },
    [config.camera.deviceId],
  );

  useEffect(() => {
    void openSession();
    return () => {
      sessionRef.current?.stop();
      sessionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.getBackgrounds().then(setBackgrounds).catch(() => undefined);
  }, []);

  // Load the selected background image so the live preview can composite it.
  // Collage templates supply their own background URL, so guest background
  // selection is bypassed entirely.
  useEffect(() => {
    let cancelled = false;
    const bg = backgrounds.find((b) => b.id === booth.backgroundId);
    const url = booth.template?.background.url ?? bg?.url;
    if (!url) {
      bgImageRef.current = null;
      return;
    }
    loadImageCached(url)
      .then((img) => {
        if (!cancelled) {
          bgImageRef.current = img;
          setBgVersion((v) => v + 1);
        }
      })
      .catch(() => {
        if (!cancelled) bgImageRef.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [booth.backgroundId, backgrounds, booth.template]);

  // Guest re-enabled AI cutout after a failure — reset the retry budget.
  useEffect(() => {
    if (booth.mode === 'ai') {
      aiFails.current = 0;
      setAiUnavailable(false);
    }
  }, [booth.mode]);

  // ---- Live processed preview ------------------------------------------------
  // Chroma key runs end-to-end in one ~30fps loop (it's cheap). AI cutout is
  // decoupled instead: a background mask loop segments the freshest frame as
  // fast as the (slow, often CPU) delegate allows — paced at ~the segment
  // duration so the main thread stays free — while a display loop composites
  // the live frame with the newest finished mask at full rate. Result: smooth
  // camera motion with a cutout that refreshes a few times a second, instead
  // of a preview chopped to the segmenter's framerate. Until the first mask
  // lands (and if segmentation becomes unavailable) the display shows the raw
  // feed. Masking stops after three failed attempts so a broken model load
  // can't retry-download every frame.
  useEffect(() => {
    if (booth.mode === 'none' || aiUnavailable) return;
    const run = ++previewRun.current;
    const isAi = booth.mode === 'ai';
    const behavior = config.behavior;
    let dead = false;
    let chromaTimer = 0;
    let maskTimer = 0;
    let displayTimer = 0;

    const makeOpts = (mode: 'chroma' | 'ai') => ({
      mode,
      background: bgImageRef.current,
      keyColor: behavior.chromaKeyColor ?? '#00b140',
      tolerance: behavior.chromaTolerance ?? 0.35,
      softness: behavior.chromaSoftness ?? 0.15,
      aiSharpness: behavior.aiEdgeSharpness ?? 50,
      aiStrength: behavior.aiEdgeStrength ?? 70,
      filter: 'none' as const,
      brightness: behavior.brightness ?? 0,
    });

    /** Draw the current video frame into `canvas`, downscaled to maxDim. */
    const drawTo = (canvas: HTMLCanvasElement, video: HTMLVideoElement, maxDim: number): HTMLCanvasElement => {
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      const w = Math.max(2, Math.round(vw * scale));
      const h = Math.max(2, Math.round(vh * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      canvas.getContext('2d')!.drawImage(video, 0, 0, w, h);
      return canvas;
    };

    const blit = (out: HTMLCanvasElement): void => {
      const canvas = previewCanvasRef.current;
      if (!canvas || dead || run !== previewRun.current) return;
      if (canvas.width !== out.width || canvas.height !== out.height) {
        canvas.width = out.width;
        canvas.height = out.height;
      }
      canvas.getContext('2d')!.drawImage(out, 0, 0);
    };

    if (!isAi) {
      // ---- Chroma: single ~30fps loop (mask + compose are cheap) ----
      let rendering = false;
      const frame = async (): Promise<void> => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || dead || run !== previewRun.current) return;
        if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
        const scratch = drawTo(scratchRef.current, video, 854);
        const opts = makeOpts('chroma');
        const mask = await computeMask(scratch, opts);
        if (dead || run !== previewRun.current) return;
        const out = composePhoto(scratch, mask, mask ? opts : { ...opts, mode: 'none' as const });
        blit(out);
      };
      const tick = (): void => {
        chromaTimer = window.setTimeout(() => {
          if (!rendering) {
            rendering = true;
            void frame().finally(() => {
              rendering = false;
            });
          }
          tick();
        }, 33);
      };
      tick();
    } else {
      // ---- AI: decoupled mask generation + full-rate display ----
      const MASK_MAX_DIM = 480; // segmentation input size
      const DISPLAY_INTERVAL = 16; // ~60fps display cap
      const MIN_MASK_GAP = 16; // ms floor between mask attempts (matches one display frame)
      let latestMask: Uint8ClampedArray | null = null;
      let displayBusy = false;

      // Mask loop: snapshot the freshest frame, segment it, keep the newest
      // mask. Paced at ~max(16ms, segment duration) after each run so the
      // GPU path refreshes at ~50fps while slow CPU inference naturally
      // backs off. A slow CPU call still blocks the main thread for its
      // duration, so the floor keeps the display loop breathing.
      const maskLoop = async (): Promise<void> => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || dead || run !== previewRun.current) return;
        if (!maskSourceRef.current) maskSourceRef.current = document.createElement('canvas');
        const source = drawTo(maskSourceRef.current, video, MASK_MAX_DIM);
        const t0 = performance.now();
        const mask = await computeMask(source, makeOpts('ai'));
        const took = performance.now() - t0;
        if (dead || run !== previewRun.current) return;
        if (mask) {
          latestMask = mask;
          aiFails.current = 0;
        } else if (++aiFails.current >= 3) {
          setAiUnavailable(true); // model unavailable — display falls back to raw feed
          return;
        }
        maskTimer = window.setTimeout(() => void maskLoop(), Math.max(MIN_MASK_GAP, took));
      };

      // Display loop: composite the live frame with the newest mask, full rate.
      const displayLoop = (): void => {
        displayTimer = window.setTimeout(() => {
          if (!displayBusy && !dead && run === previewRun.current) {
            displayBusy = true;
            void (async () => {
              const video = videoRef.current;
              if (!video || video.readyState < 2) return;
              if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
              const scratch = drawTo(scratchRef.current, video, MASK_MAX_DIM);
              const opts = makeOpts('ai');
              const out = composePhoto(
                scratch,
                latestMask,
                latestMask ? opts : { ...opts, mode: 'none' as const },
              );
              blit(out);
            })().finally(() => {
              displayBusy = false;
            });
          }
          displayLoop();
        }, DISPLAY_INTERVAL);
      };

      void maskLoop();
      displayLoop();
    }

    return () => {
      dead = true;
      window.clearTimeout(chromaTimer);
      window.clearTimeout(maskTimer);
      window.clearTimeout(displayTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booth.mode, booth.backgroundId, aiUnavailable, config.behavior, bgVersion]);

  // ---- Countdown + capture --------------------------------------------------
  const clearTimers = () => {
    countdownTimers.current.forEach((t) => window.clearTimeout(t));
    countdownTimers.current = [];
  };

  const takePhoto = useCallback(() => {
    if (countdown !== null) return;
    unlockAudio();
    clearTimers();
    setError(null);

    // Requirements: one beep per displayed countdown number (3, 2, 1), then
    // the shutter sound at capture. A beep fires showing N, then N-1, … 1.
    setCountdown(countdownSeconds);
    playBeep(countdownSeconds); // beep at N

    for (let i = 1; i < countdownSeconds; i++) {
      countdownTimers.current.push(
        window.setTimeout(() => {
          setCountdown(countdownSeconds - i);
          playBeep(countdownSeconds - i); // beep at N-i (including 1)
        }, i * 1000),
      );
    }

    countdownTimers.current.push(
      window.setTimeout(() => {
        setCountdown(null);
        const session = sessionRef.current;
        const video = videoRef.current;
        if (!session || !video || video.readyState < 2) {
          setError('Camera not ready — try again');
          return;
        }
        playShutter();
        setFlash(true);
        window.setTimeout(() => setFlash(false), 400);
        const raw = captureFrame(video, mirror);
        onCaptured(raw, session.device.label, session.device.id);
      }, countdownSeconds * 1000),
    );
  }, [countdown, countdownSeconds, mirror, onCaptured]);

  useEffect(() => () => clearTimers(), []);

  // ---- Background selection -------------------------------------------------
  // Picking a background implies masking is on: chroma key by default, or AI
  // segmentation when the admin default says so and the feature is enabled.
  const selectBackground = (id: string) => {
    if (id === 'none' || id === booth.backgroundId) {
      patchBooth({ backgroundId: 'none', mode: 'none' });
      return;
    }
    const useAi =
      config.behavior.aiSegmentationEnabled && config.behavior.defaultBackgroundMode === 'ai';
    patchBooth({ backgroundId: id, mode: useAi ? 'ai' : 'chroma' });
  };

  const collageComplete = booth.template ? booth.rawPhotos.length >= booth.template.photos.length : false;

  // Auto-snap: when enabled, start the countdown automatically as soon as the
  // camera is ready and again after each collage capture until every slot is
  // filled. The shutter button stays disabled while auto-snapping.
  useEffect(() => {
    if (!config.behavior.autoSnap) return;
    if (opening || error || countdown !== null || collageComplete) return;
    if (!sessionRef.current) return;
    takePhoto();
  }, [config.behavior.autoSnap, opening, error, countdown, collageComplete, takePhoto]);

  const busy = countdown !== null || opening || collageComplete || config.behavior.autoSnap;

  return (
    <div className="screen camera-screen">
      <video
        ref={videoRef}
        className={`camera-video${mirror ? ' mirrored' : ''}`}
        autoPlay
        playsInline
        muted
      />

      {/* Live processed preview: opaque once the first composited frame lands,
          so it simply covers the raw video underneath (seamless hand-off). */}
      <canvas
        ref={previewCanvasRef}
        className={`camera-preview${mirror ? ' mirrored' : ''}`}
        style={{ display: booth.mode !== 'none' && !aiUnavailable ? undefined : 'none' }}
        aria-hidden="true"
      />

      {aiUnavailable && booth.mode === 'ai' && (
        <div className="camera-ai-note" role="status">
          AI cutout model couldn’t load — showing the original feed. Chroma key
          still works.
        </div>
      )}

      {flash && <div className="flash" />}

      {countdown !== null && (
        <div className="countdown-overlay">
          <div className="countdown-number" key={countdown}>
            {countdown}
          </div>
        </div>
      )}

      <div className="camera-topbar">
        <button className="btn btn-icon btn-ghost" onClick={onBack} aria-label="Back">
          ←
        </button>
      </div>

      <div className="camera-bottombar">
        {booth.template && (
          <div className="camera-collage-status">
            Photo {Math.min(booth.rawPhotos.length + 1, booth.template.photos.length)} of{' '}
            {booth.template.photos.length} · {booth.template.name}
          </div>
        )}
        {!booth.template && config.behavior.backgroundChangeAllowed && backgrounds.length > 0 && (
          <div className="chip-row" role="group" aria-label="Background">
            <button
              className={`chip${booth.backgroundId === 'none' ? ' active' : ''}`}
              onClick={() => selectBackground('none')}
            >
              No background
            </button>
            {backgrounds.map((bg) => (
              <button
                key={bg.id}
                className={`chip${booth.backgroundId === bg.id ? ' active' : ''}`}
                onClick={() => selectBackground(bg.id)}
              >
                <img src={bg.url} alt="" />
                {bg.name}
              </button>
            ))}
            {config.behavior.aiSegmentationEnabled && booth.backgroundId !== 'none' && (
              <button
                className={`chip${booth.mode === 'ai' ? ' active' : ''}`}
                onClick={() => patchBooth({ mode: booth.mode === 'ai' ? 'chroma' : 'ai' })}
                title="AI person segmentation (MediaPipe)"
              >
                ✨ AI cutout
              </button>
            )}
          </div>
        )}
        <button
          className="shutter"
          onClick={takePhoto}
          disabled={busy}
          aria-label="Take a photo"
        />
      </div>

      {error && (
        <div className="camera-error">
          <h2>Camera problem</h2>
          <p className="small">{error}</p>
          <p className="small">
            Tip: cameras need a secure context (https or localhost). On a LAN kiosk see the
            README. You can also append <code>?demo=1</code> to the URL for a synthetic camera.
          </p>
          <div style={{ display: 'flex', gap: '0.8rem' }}>
            <button className="btn btn-primary" onClick={() => void openSession()}>
              Retry
            </button>
            <button className="btn btn-ghost" onClick={onBack}>
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}