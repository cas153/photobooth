import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollageTemplate, PublicConfig, StoredPhoto } from '@photobooth/shared';
import { api } from './lib/api';
import { resolveBackgroundMode } from './lib/background';
import { collageProgress, composeCollage } from './lib/collage';
import { isFilterId, type FilterId } from './lib/pipeline';
import { AttractScreen } from './components/AttractScreen';
import { TemplateScreen } from './components/TemplateScreen';
import { CameraScreen } from './components/CameraScreen';
import { EditorScreen } from './components/EditorScreen';
import { SaveScreen } from './components/SaveScreen';
import { AdminScreen } from './components/AdminScreen';

export type BoothStage = 'attract' | 'template' | 'camera' | 'editor' | 'save';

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
  /** Selected collage template (null = legacy single-photo flow). */
  template: CollageTemplate | null;
  /** Raw frames captured while filling a collage template. */
  rawPhotos: HTMLCanvasElement[];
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
  template: null,
  rawPhotos: [],
};

const IDLE_TIMEOUT_MS = 120_000;

/** Admin-configured default filter, narrowed to a known preset. */
function defaultFilter(config: PublicConfig): FilterId {
  return isFilterId(config.camera.colorFilter) ? config.camera.colorFilter : 'none';
}

export function App() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [booth, setBooth] = useState<BoothState>(initialBooth);
  const [adminRoute, setAdminRoute] = useState(() => location.hash === '#/admin');
  const [composing, setComposing] = useState(false);
  const idleTimer = useRef<number | null>(null);

  // Load config.
  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => setConfig(cfg))
      .catch((err: Error) => setConfigError(err.message));
  }, []);

  // Apply theme CSS variables and document title whenever config changes.
  useEffect(() => {
    if (!config) return;
    const root = document.documentElement;
    root.style.setProperty('--primary', config.theme.primary);
    root.style.setProperty('--accent', config.theme.accent);
    root.style.setProperty('--theme-text', config.theme.text);
    document.title = config.title || 'Photobooth';
  }, [config]);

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

  const startLegacyCamera = useCallback(() => {
    if (!config) return;
    const defaultBgId = config.behavior.defaultBackgroundId ?? 'none';
    const defaultMode: BoothState['mode'] = resolveBackgroundMode(config.behavior, defaultBgId);
    setBooth({
      ...initialBooth,
      sessionId: crypto.randomUUID(),
      backgroundId: defaultBgId,
      mode: defaultMode,
      filter: defaultFilter(config),
      stage: 'camera',
    });
  }, [config]);

  const startSession = useCallback(() => {
    if (!config) return;
    const hasCollage =
      config.collage.activeTemplateIds.length > 0 || config.collage.activeThemePackId !== '';
    if (hasCollage) {
      setBooth({ ...initialBooth, sessionId: crypto.randomUUID(), stage: 'template' });
    } else {
      startLegacyCamera();
    }
  }, [config, startLegacyCamera]);

  const selectTemplate = useCallback(
    (template: CollageTemplate) => {
      if (!config) return;
      const mode = resolveBackgroundMode(config.behavior, template.background.id);
      setBooth((prev) => ({
        ...initialBooth,
        sessionId: prev.sessionId,
        stage: 'camera',
        template,
        backgroundId: template.background.id,
        mode,
        filter: defaultFilter(config),
      }));
    },
    [config],
  );

  const handleCaptured = useCallback((raw: HTMLCanvasElement, cameraLabel: string, cameraId: string) => {
    setBooth((prev) => {
      if (prev.template) {
        return {
          ...prev,
          rawPhotos: [...prev.rawPhotos, raw],
          seq: prev.seq + 1,
          cameraLabel,
          cameraId,
        };
      }
      return {
        ...prev,
        stage: 'editor',
        rawCanvas: raw,
        seq: prev.seq + 1,
        cameraLabel,
        cameraId,
      };
    });
  }, []);

  // Once every slot in the collage template is filled, compose the final
  // canvas and hand it to the editor as the base image.
  useEffect(() => {
    if (!booth.template || booth.stage !== 'camera' || !config) return;
    const progress = collageProgress(booth.template, booth.rawPhotos.length);
    if (!progress.complete) return;
    let cancelled = false;
    setComposing(true);
    const behavior = config.behavior;
    void composeCollage(booth.template, booth.rawPhotos, {
      mode: booth.mode === 'none' ? 'chroma' : booth.mode,
      keyColor: behavior.chromaKeyColor ?? '#00b140',
      tolerance: behavior.chromaTolerance ?? 0.35,
      softness: behavior.chromaSoftness ?? 0.15,
      aiSharpness: behavior.aiEdgeSharpness ?? 50,
      aiStrength: behavior.aiEdgeStrength ?? 70,
      filter: booth.filter,
    })
      .then((collage) => {
        if (cancelled) return;
        setBooth((prev) => ({
          ...prev,
          stage: 'editor',
          rawCanvas: collage,
          // Keep the raw frames so the editor can re-compose with a new filter.
          processedCanvas: null,
          backgroundId: 'none',
          mode: 'none',
        }));
      })
      .catch((err) => {
        console.error('[app] collage composition failed:', err);
        if (!cancelled) setBooth((prev) => ({ ...prev, stage: 'attract', rawPhotos: [] }));
      })
      .finally(() => {
        setComposing(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booth.stage, booth.template, booth.rawPhotos.length, booth.mode, config?.behavior]);

  const retakeSession = useCallback(() => {
    if (booth.template && config) {
      const template = booth.template;
      const mode = resolveBackgroundMode(config.behavior, template.background.id);
      setBooth((prev) => ({
        ...initialBooth,
        sessionId: prev.sessionId,
        stage: 'camera',
        template,
        backgroundId: template.background.id,
        mode,
        filter: defaultFilter(config),
      }));
    } else {
      setBooth((prev) => ({
        ...initialBooth,
        sessionId: prev.sessionId,
        stage: 'camera',
        filter: config ? defaultFilter(config) : 'none',
      }));
    }
  }, [booth.template, config]);

  // Re-compose a collage when the guest changes the color filter: only the
  // camera snapshots inside the slots are filtered; the template background
  // and foreground frames stay untouched.
  useEffect(() => {
    if (!booth.template || booth.stage !== 'editor' || booth.rawPhotos.length === 0 || !config) return;
    let cancelled = false;
    const behavior = config.behavior;
    void composeCollage(booth.template, booth.rawPhotos, {
      mode: booth.mode === 'none' ? 'chroma' : booth.mode,
      keyColor: behavior.chromaKeyColor ?? '#00b140',
      tolerance: behavior.chromaTolerance ?? 0.35,
      softness: behavior.chromaSoftness ?? 0.15,
      aiSharpness: behavior.aiEdgeSharpness ?? 50,
      aiStrength: behavior.aiEdgeStrength ?? 70,
      filter: booth.filter,
    })
      .then((collage) => {
        if (!cancelled) setBooth((prev) => ({ ...prev, rawCanvas: collage }));
      })
      .catch((err) => {
        console.error('[app] collage re-compose failed:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [booth.template, booth.stage, booth.filter, booth.rawPhotos, booth.mode, config]);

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

  if (composing) {
    return (
      <div className="screen loading-screen">
        <div className="spinner" /> Building collage…
      </div>
    );
  }

  switch (booth.stage) {
    case 'attract':
      return <AttractScreen config={config} onStart={startSession} onAdmin={() => (location.hash = '#/admin')} />;

    case 'template':
      return (
        <TemplateScreen
          config={config}
          onSelect={selectTemplate}
          onBack={() => setBooth({ ...initialBooth, sessionId: crypto.randomUUID() })}
          onFallback={startLegacyCamera}
        />
      );

    case 'camera':
      return (
        <CameraScreen
          config={config}
          booth={booth}
          patchBooth={patchBooth}
          onBack={() => patchBooth({ stage: 'attract' })}
          onCaptured={handleCaptured}
        />
      );

    case 'editor':
      return (
        <EditorScreen
          config={config}
          booth={booth}
          patchBooth={patchBooth}
          onRetake={retakeSession}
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
          onRetake={retakeSession}
        />
      );
  }
}
