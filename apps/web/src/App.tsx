import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicConfig, StoredPhoto } from '@photobooth/shared';
import { api } from './lib/api';
import type { FilterId } from './lib/pipeline';
import { AttractScreen } from './components/AttractScreen';
import { CameraScreen } from './components/CameraScreen';
import { EditorScreen } from './components/EditorScreen';
import { SaveScreen } from './components/SaveScreen';
import { AdminScreen } from './components/AdminScreen';

export type BoothStage = 'attract' | 'camera' | 'editor' | 'save';

export interface BoothState {
  stage: BoothStage;
  sessionId: string;
  seq: number;
  /** Raw captured frame (source for re-processing). */
  rawCanvas: HTMLCanvasElement | null;
  /** Processed photo (background/filter applied; brightness & chroma are global config). */
  processedCanvas: HTMLCanvasElement | null;
  /** Server-stored photo (set once uploaded on the save screen). */
  photo: StoredPhoto | null;
  backgroundId: string; // 'none' | background id
  mode: 'none' | 'chroma' | 'ai';
  filter: FilterId;
  cameraLabel: string;
  cameraId: string;
}

const initialBooth: BoothState = {
  stage: 'attract',
  sessionId: crypto.randomUUID(),
  seq: 0,
  rawCanvas: null,
  processedCanvas: null,
  photo: null,
  backgroundId: 'none',
  mode: 'none',
  filter: 'none',
  cameraLabel: '',
  cameraId: '',
};

const IDLE_TIMEOUT_MS = 120_000;

export function App() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [booth, setBooth] = useState<BoothState>(initialBooth);
  const [adminRoute, setAdminRoute] = useState(() => location.hash === '#/admin');
  const idleTimer = useRef<number | null>(null);

  // Load config + apply theme CSS variables.
  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        setConfig(cfg);
        const root = document.documentElement;
        root.style.setProperty('--primary', cfg.theme.primary);
        root.style.setProperty('--accent', cfg.theme.accent);
        document.title = cfg.title || 'Photobooth';
      })
      .catch((err: Error) => setConfigError(err.message));
  }, []);

  // Hash routing for the admin page (no server-side routing needed).
  useEffect(() => {
    const onHash = () => setAdminRoute(location.hash === '#/admin');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Idle → back to attract screen (kiosk hygiene).
  const resetIdle = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      setBooth((b) => (b.stage === 'attract' ? b : { ...initialBooth, sessionId: crypto.randomUUID() }));
    }, IDLE_TIMEOUT_MS);
  }, []);

  useEffect(() => {
    const handler = () => resetIdle();
    window.addEventListener('pointerdown', handler);
    window.addEventListener('keydown', handler);
    resetIdle();
    return () => {
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
  }, [resetIdle]);

  const patchBooth = useCallback((patch: Partial<BoothState>) => {
    setBooth((b) => ({ ...b, ...patch }));
  }, []);

  const startSession = useCallback(() => {
    // Keep the default background and cutout mode consistent — the same rule
    // the in-session background picker (selectBackground) applies: a background
    // implies a cutout method, and no background means no masking. Reading the
    // two config fields independently would let a configured background sit
    // "selected" while mode stayed 'none' (the default cutout method), so the
    // preview never composited it.
    const defaultBgId = config?.behavior.defaultBackgroundId ?? 'none';
    const defaultMode: BoothState['mode'] =
      defaultBgId === 'none'
        ? 'none'
        : config?.behavior.aiSegmentationEnabled &&
            config?.behavior.defaultBackgroundMode === 'ai'
          ? 'ai'
          : 'chroma';
    setBooth({
      ...initialBooth,
      sessionId: crypto.randomUUID(),
      backgroundId: defaultBgId,
      mode: defaultMode,
    });
    setBooth((b) => ({ ...b, stage: 'camera' }));
  }, [config]);

  if (configError) {
    return (
      <div className="screen error-screen">
        <h1>Can’t reach the photobooth server</h1>
        <p>{configError}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  if (!config) {
    return <div className="screen loading-screen">Loading…</div>;
  }

  if (adminRoute) {
    return (
      <AdminScreen
        config={config}
        onConfigChanged={setConfig}
        onExit={() => {
          location.hash = '';
          setAdminRoute(false);
        }}
      />
    );
  }

  switch (booth.stage) {
    case 'attract':
      return <AttractScreen config={config} onStart={startSession} onAdmin={() => (location.hash = '#/admin')} />;

    case 'camera':
      return (
        <CameraScreen
          config={config}
          booth={booth}
          patchBooth={patchBooth}
          onBack={() => patchBooth({ stage: 'attract' })}
          onCaptured={(raw, cameraLabel, cameraId) =>
            setBooth((b) => ({ ...b, stage: 'editor', rawCanvas: raw, seq: b.seq + 1, cameraLabel, cameraId }))
          }
        />
      );

    case 'editor':
      return (
        <EditorScreen
          config={config}
          booth={booth}
          patchBooth={patchBooth}
          onRetake={() => setBooth((b) => ({ ...initialBooth, sessionId: b.sessionId, stage: 'camera' }))}
          onDone={(finalCanvas) =>
            setBooth((b) => ({ ...b, stage: 'save', processedCanvas: finalCanvas }))
          }
        />
      );

    case 'save':
      return (
        <SaveScreen
          config={config}
          booth={booth}
          patchBooth={patchBooth}
          onRestart={() => setBooth({ ...initialBooth, sessionId: crypto.randomUUID() })}
          onRetake={() => setBooth((b) => ({ ...initialBooth, sessionId: b.sessionId, stage: 'camera' }))}
        />
      );
  }
}