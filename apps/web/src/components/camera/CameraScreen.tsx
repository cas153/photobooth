import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BackgroundItem, PublicConfig } from '@boothstack/shared';
import type { BoothState } from '../../lib/booth';
import { api } from '../../lib/api';
import { selectBackground } from '../../lib/background';
import { captureFrame } from '../../lib/camera';
import { lookFromBehavior } from '../../lib/look';
import { playShutter } from '../../lib/sound';
import { useCameraSession } from '../../hooks/useCameraSession';
import { useBackgroundImage } from '../../hooks/useBackgroundImage';
import { useCountdown } from '../../hooks/useCountdown';
import { BackgroundChips } from '../shared/BackgroundChips';
import { CameraPreview } from './CameraPreview';
import { CountdownOverlay } from './CountdownOverlay';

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
 */
export function CameraScreen({ config, booth, patchBooth, onBack, onCaptured }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [backgrounds, setBackgrounds] = useState<BackgroundItem[]>([]);
  const [flash, setFlash] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [aiUnavailable, setAiUnavailable] = useState(false);

  const mirror = config.camera.mirror;
  const countdownSeconds = Math.max(1, config.behavior.countdownSeconds);
  const look = useMemo(() => lookFromBehavior(config.behavior), [config.behavior]);

  const { session, status, error: cameraError, retry } = useCameraSession({
    videoRef,
    deviceId: config.camera.deviceId,
  });
  const bgImage = useBackgroundImage({ backgrounds, id: booth.backgroundId });

  useEffect(() => {
    api.getBackgrounds().then(setBackgrounds).catch(() => undefined);
  }, []);

  // Guest re-enabled AI cutout after a failure — reset the retry budget.
  useEffect(() => {
    if (booth.mode === 'ai') setAiUnavailable(false);
  }, [booth.mode]);

  const onAiUnavailable = useCallback(() => setAiUnavailable(true), []);

  // ---- Countdown + capture --------------------------------------------------
  const finishCapture = useCallback(() => {
    const video = videoRef.current;
    if (!session || !video || video.readyState < 2) {
      setCaptureError('Camera not ready — try again');
      return;
    }
    playShutter();
    setFlash(true);
    window.setTimeout(() => setFlash(false), 400);
    const raw = captureFrame(video, mirror);
    onCaptured(raw, session.device.label, session.device.id);
  }, [session, videoRef, mirror, onCaptured]);

  const countdown = useCountdown({ seconds: countdownSeconds, onComplete: finishCapture });

  const takePhoto = useCallback(() => {
    setCaptureError(null);
    countdown.start();
  }, [countdown.start]);

  // ---- Background selection -------------------------------------------------
  // Picking a background implies masking is on: chroma key by default, or AI
  // segmentation when the admin default says so and the feature is enabled.
  // Clicking the active background toggles it off (back to no background).
  const chooseBackground = (id: string) => {
    const nextId = id === 'none' || id === booth.backgroundId ? 'none' : id;
    patchBooth(selectBackground(config.behavior, nextId));
  };

  const busy = countdown.running || status === 'opening';
  const error = cameraError ?? captureError;

  return (
    <div className="screen camera-screen">
      <CameraPreview
        videoRef={videoRef}
        canvasRef={previewCanvasRef}
        mode={booth.mode}
        background={bgImage}
        look={look}
        mirror={mirror}
        aiUnavailable={aiUnavailable}
        onAiUnavailable={onAiUnavailable}
      />

      {aiUnavailable && booth.mode === 'ai' && (
        <div className="camera-ai-note" role="status">
          AI cutout model couldn’t load — showing the original feed. Chroma key
          still works.
        </div>
      )}

      {flash && <div className="flash" />}

      {countdown.remaining !== null && <CountdownOverlay remaining={countdown.remaining} />}

      <div className="camera-topbar">
        <button className="btn btn-icon btn-ghost" onClick={onBack} aria-label="Back">
          ←
        </button>
      </div>

      <div className="camera-bottombar">
        {config.behavior.backgroundChangeAllowed && backgrounds.length > 0 && (
          <div className="chip-row" role="group" aria-label="Background">
            <BackgroundChips
              backgrounds={backgrounds}
              selectedId={booth.backgroundId}
              noneLabel="No background"
              onSelect={chooseBackground}
            >
              {config.behavior.aiSegmentationEnabled && booth.backgroundId !== 'none' && (
                <button
                  className={`chip${booth.mode === 'ai' ? ' active' : ''}`}
                  onClick={() => patchBooth({ mode: booth.mode === 'ai' ? 'chroma' : 'ai' })}
                  title="AI person segmentation (MediaPipe)"
                >
                  ✨ AI cutout
                </button>
              )}
            </BackgroundChips>
          </div>
        )}
        <button className="shutter" onClick={takePhoto} disabled={busy} aria-label="Take a photo" />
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
            <button className="btn btn-primary" onClick={() => void retry()}>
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
