import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackgroundItem, PublicConfig } from '@photobooth/shared';
import type { BoothState } from '../App';
import { api } from '../lib/api';
import { captureFrame, listCameras, openCamera, type CameraSession } from '../lib/camera';
import { playBeep, playShutter, unlockAudio } from '../lib/sound';

interface Props {
  config: PublicConfig;
  booth: BoothState;
  patchBooth: (patch: Partial<BoothState>) => void;
  onBack: () => void;
  onCaptured: (raw: HTMLCanvasElement, cameraLabel: string, cameraId: string) => void;
}

/**
 * Live camera screen: preview, camera + background pickers, countdown with
 * two beeps then shutter, capture → editor.
 */
export function CameraScreen({ config, booth, patchBooth, onBack, onCaptured }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const sessionRef = useRef<CameraSession | null>(null);
  const [devices, setDevices] = useState<{ id: string; label: string }[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string>('');
  const [backgrounds, setBackgrounds] = useState<BackgroundItem[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(true);
  const countdownTimers = useRef<number[]>([]);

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
        setActiveDeviceId(session.device.id);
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
    listCameras()
      .then((cams) => setDevices(cams.map((c) => ({ id: c.id, label: c.label }))))
      .catch(() => undefined);
    api.getBackgrounds().then(setBackgrounds).catch(() => undefined);
  }, []);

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
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          {devices.length > 1 && (
            <select
              className="chip"
              value={activeDeviceId}
              onChange={(e) => {
                void openSession(e.target.value);
              }}
              aria-label="Camera"
              style={{ maxWidth: '46vw' }}
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          )}
        </div>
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
            <button className="btn btn-primary" onClick={() => void openSession(activeDeviceId)}>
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