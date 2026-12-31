import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import type { CutoutMode, PhotoTemplate, PublicConfig, StoredPhoto } from '@boothstack/shared';
import { api } from './lib/api';
import { defaultBackdropSelection, selectBackdrop } from './lib/backdrop';
import { composePhotoTemplate, photoTemplateProgress } from './lib/photo-template';
import { isCameraEffectId, type CameraEffectId } from './lib/pipeline';
import { AttractScreen } from './components/AttractScreen';
import { TemplateScreen } from './components/TemplateScreen';
import { CameraScreen } from './components/CameraScreen';
import { EditorScreen } from './components/EditorScreen';
import { SaveScreen } from './components/SaveScreen';
import { AdminScreen } from './components/AdminScreen';

/** Guest-flow stages in capture order: Attract → Photo template → Camera → Editor → Save. */
export type GuestStage = 'attract' | 'template' | 'camera' | 'editor' | 'save';

/** Mutable booth session state for the current guest session. */
export interface BoothState {
  guestStage: GuestStage;
  sessionId: string;
  seq: number;
  /** Raw captured frame (source for re-processing). */
  rawCanvas: HTMLCanvasElement | null;
  /** Processed photo (Backdrop/Camera Effects applied; brightness & chroma are global config). */
  processedCanvas: HTMLCanvasElement | null;
  /** Server-stored photo (set once uploaded on the save screen). */
  photo: StoredPhoto | null;
  backdropId: string; // 'none' | Backdrop id
  cutoutMode: CutoutMode;
  cameraEffect: CameraEffectId;
  cameraLabel: string;
  cameraId: string;
  /** Selected Photo template (null = legacy single-photo flow). */
  template: PhotoTemplate | null;
  /** Raw frames captured while filling a Photo template. */
  rawPhotos: HTMLCanvasElement[];
}

const initialBooth: BoothState = {
  guestStage: 'attract',
  sessionId: crypto.randomUUID(),
  seq: 0,
  rawCanvas: null,
  processedCanvas: null,
  photo: null,
  backdropId: 'none',
  cutoutMode: 'none',
  cameraEffect: 'none',
  cameraLabel: '',
  cameraId: '',
  template: null,
  rawPhotos: [],
};

const IDLE_TIMEOUT_MS = 120_000;

/** Admin-configured default Camera Effect, narrowed to a known effect id. */
function defaultCameraEffect(config: PublicConfig): CameraEffectId {
  return isCameraEffectId(config.camera.defaultCameraEffect)
    ? config.camera.defaultCameraEffect
    : 'none';
}

/** Root Booth Web App component: loads config, routes admin/hash views, and runs the guest flow. */
export function App(): ReactElement | null {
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
    document.title = config.title || 'BoothStack';
  }, [config]);

  // Hash routing for the admin page (no server-side routing needed).
  useEffect(() => {
    const onHash = () => setAdminRoute(location.hash === '#/admin');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Idle → back to Attract screen (kiosk hygiene).
  const resetIdle = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      setBooth((b) =>
        b.guestStage === 'attract' ? b : { ...initialBooth, sessionId: crypto.randomUUID() },
      );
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
    const selection = defaultBackdropSelection(config.behavior);
    setBooth({
      ...initialBooth,
      sessionId: crypto.randomUUID(),
      ...selection,
      cameraEffect: defaultCameraEffect(config),
      guestStage: 'camera',
    });
  }, [config]);

  const startSession = useCallback(() => {
    if (!config) return;
    const hasPhotoTemplates =
      config.photoTemplates.activeTemplateIds.length > 0 ||
      config.photoTemplates.activeThemePackId !== '';
    if (hasPhotoTemplates) {
      setBooth({ ...initialBooth, sessionId: crypto.randomUUID(), guestStage: 'template' });
    } else {
      startLegacyCamera();
    }
  }, [config, startLegacyCamera]);

  const selectTemplate = useCallback(
    (template: PhotoTemplate) => {
      if (!config) return;
      const selection = selectBackdrop(config.behavior, template.backdrop.id);
      setBooth((prev) => ({
        ...initialBooth,
        sessionId: prev.sessionId,
        guestStage: 'camera',
        template,
        ...selection,
        cameraEffect: defaultCameraEffect(config),
      }));
    },
    [config],
  );

  const handleCaptured = useCallback(
    (raw: HTMLCanvasElement, cameraLabel: string, cameraId: string) => {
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
          guestStage: 'editor',
          rawCanvas: raw,
          seq: prev.seq + 1,
          cameraLabel,
          cameraId,
        };
      });
    },
    [],
  );

  // Once every slot in the Photo template is filled, compose the final canvas
  // and hand it to the editor as the base image.
  useEffect(() => {
    if (!booth.template || booth.guestStage !== 'camera' || !config) return;
    const progress = photoTemplateProgress(booth.template, booth.rawPhotos.length);
    if (!progress.complete) return;
    let cancelled = false;
    setComposing(true);
    const behavior = config.behavior;
    void composePhotoTemplate(booth.template, booth.rawPhotos, {
      cutoutMode: booth.cutoutMode === 'none' ? 'chroma' : booth.cutoutMode,
      keyColor: behavior.chromaKeyColor ?? '#00b140',
      tolerance: behavior.chromaTolerance ?? 0.35,
      softness: behavior.chromaSoftness ?? 0.15,
      aiSharpness: behavior.aiEdgeSharpness ?? 50,
      aiStrength: behavior.aiEdgeStrength ?? 70,
      cameraEffect: booth.cameraEffect,
    })
      .then((composed) => {
        if (cancelled) return;
        setBooth((prev) => ({
          ...prev,
          guestStage: 'editor',
          rawCanvas: composed,
          // Keep the raw frames so the editor can re-compose with a new Camera Effect.
          processedCanvas: null,
          backdropId: 'none',
          cutoutMode: 'none',
        }));
      })
      .catch((err) => {
        console.error('[app] Photo template composition failed:', err);
        if (!cancelled) setBooth((prev) => ({ ...prev, guestStage: 'attract', rawPhotos: [] }));
      })
      .finally(() => {
        setComposing(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booth.guestStage, booth.template, booth.rawPhotos.length, booth.cutoutMode, booth.cameraEffect, config?.behavior]);

  const retakeSession = useCallback(() => {
    if (booth.template && config) {
      const template = booth.template;
      const selection = selectBackdrop(config.behavior, template.backdrop.id);
      setBooth((prev) => ({
        ...initialBooth,
        sessionId: prev.sessionId,
        guestStage: 'camera',
        template,
        ...selection,
        cameraEffect: defaultCameraEffect(config),
      }));
    } else {
      setBooth((prev) => ({
        ...initialBooth,
        sessionId: prev.sessionId,
        guestStage: 'camera',
        cameraEffect: config ? defaultCameraEffect(config) : 'none',
      }));
    }
  }, [booth.template, config]);

  // Re-compose a Photo template when the guest changes the Camera Effect: only
  // the camera snapshots inside the slots are tinted; the template Backdrop
  // and foreground frames stay untouched.
  useEffect(() => {
    if (!booth.template || booth.guestStage !== 'editor' || booth.rawPhotos.length === 0 || !config)
      return;
    let cancelled = false;
    const behavior = config.behavior;
    void composePhotoTemplate(booth.template, booth.rawPhotos, {
      cutoutMode: booth.cutoutMode === 'none' ? 'chroma' : booth.cutoutMode,
      keyColor: behavior.chromaKeyColor ?? '#00b140',
      tolerance: behavior.chromaTolerance ?? 0.35,
      softness: behavior.chromaSoftness ?? 0.15,
      aiSharpness: behavior.aiEdgeSharpness ?? 50,
      aiStrength: behavior.aiEdgeStrength ?? 70,
      cameraEffect: booth.cameraEffect,
    })
      .then((composed) => {
        if (!cancelled) setBooth((prev) => ({ ...prev, rawCanvas: composed }));
      })
      .catch((err) => {
        console.error('[app] Photo template re-compose failed:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [booth.template, booth.guestStage, booth.cameraEffect, booth.rawPhotos, booth.cutoutMode, config]);

  if (configError) {
    return (
      <div className="screen error-screen">
        <h1>Can’t reach the Booth Server</h1>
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
        <div className="spinner" /> Building photo template…
      </div>
    );
  }

  switch (booth.guestStage) {
    case 'attract':
      return (
        <AttractScreen
          config={config}
          onStart={startSession}
          onAdmin={() => (location.hash = '#/admin')}
        />
      );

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
          onBack={() => patchBooth({ guestStage: 'attract' })}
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
            setBooth((b) => ({ ...b, guestStage: 'save', processedCanvas: finalCanvas }))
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

    default:
      return null;
  }
}
