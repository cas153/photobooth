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
 * Live camera screen: preview, background picker, countdown with two beeps
 * then shutter, capture → editor. The camera source itself is configured by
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
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const previewRun = useRef(0);
  const aiFails = useRef(0);
  const [aiUnavailable, setAiUnavailable] = useState(false);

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
  useEffect(() => {
    let cancelled = false;
    const bg = backgrounds.find((b) => b.id === booth.backgroundId);
    if (!bg) {
      bgImageRef.current = null;
      return;
    }
    loadImageCached(bg.url)
      .then((img) => {
        if (!cancelled) bgImageRef.current = img;
      })
      .catch(() => {
        if (!cancelled) bgImageRef.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [booth.backgroundId, backgrounds]);

  // Guest re-enabled AI cutout after a failure — reset the retry budget.
  useEffect(() => {
    if (booth.mode === 'ai') {
      aiFails.current = 0;
      setAiUnavailable(false);
    }
  }, [booth.mode]);

  // ---- Live processed preview ------------------------------------------------
  // While a replacement mode is active, run the guest pipeline over the camera
  // feed so guests see the composite live (including during the countdown)
  // instead of only after capture. Chroma key runs at ~30fps; AI segmentation
  // is much heavier, so it is throttled to ~4fps and stops after three failed
  // attempts (otherwise the segmenter would re-download the model every frame).
  useEffect(() => {
    if (booth.mode === 'none' || aiUnavailable) return;
    const run = ++previewRun.current;
    const isAi = booth.mode === 'ai';
    const interval = isAi ? 250 : 33;
    const maxDim = isAi ? 480 : 854;
    const behavior = config.behavior;
    let timer = 0;
    let rendering = false;

    const frame = async (): Promise<void> => {
      const video = videoRef.current;
      const canvas = previewCanvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      const pw = Math.max(2, Math.round(vw * scale));
      const ph = Math.max(2, Math.round(vh * scale));
      if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
      const scratch = scratchRef.current;
      if (scratch.width !== pw || scratch.height !== ph) {
        scratch.width = pw;
        scratch.height = ph;
      }
      scratch.getContext('2d')!.drawImage(video, 0, 0, pw, ph);

      const opts = {
        mode: booth.mode,
        background: bgImageRef.current,
        keyColor: behavior.chromaKeyColor ?? '#00b140',
        tolerance: behavior.chromaTolerance ?? 0.35,
        softness: behavior.chromaSoftness ?? 0.15,
        filter: 'none' as const,
        brightness: behavior.brightness ?? 0,
      };
      const mask = await computeMask(scratch, opts);
      if (run !== previewRun.current) return; // superseded by a newer setting
      if (isAi && !mask) {
        if (++aiFails.current >= 3) setAiUnavailable(true);
        return;
      }
      aiFails.current = 0;
      const out = composePhoto(scratch, mask, mask ? opts : { ...opts, mode: 'none' as const });
      if (run !== previewRun.current) return;
      if (canvas.width !== out.width || canvas.height !== out.height) {
        canvas.width = out.width;
        canvas.height = out.height;
      }
      canvas.getContext('2d')!.drawImage(out, 0, 0);
    };

    const tick = (): void => {
      timer = window.setTimeout(() => {
        if (!rendering) {
          rendering = true;
          void frame().finally(() => {
            rendering = false;
          });
        }
        tick();
      }, interval);
    };
    tick();
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booth.mode, booth.backgroundId, aiUnavailable, config.behavior]);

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

    // Requirements: 3s countdown with two beeps, then the shutter sound at
    // capture. Beep #1 fires showing N, beep #2 firing showing N-1.
    setCountdown(countdownSeconds);
    playBeep(3); // beep #1

    for (let i = 1; i < countdownSeconds; i++) {
      countdownTimers.current.push(
        window.setTimeout(() => {
          setCountdown(countdownSeconds - i);
          if (i === 1 && countdownSeconds >= 2) playBeep(2); // beep #2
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

  const busy = countdown !== null || opening;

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
        {config.behavior.backgroundChangeAllowed && backgrounds.length > 0 && (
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