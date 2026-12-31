import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Stage, Layer, Image as KonvaImage, Group, Circle, Rect, Text, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { BackgroundItem, CutoutMode, PublicConfig, StickerPack } from '@boothstack/shared';
import type { BoothState } from '../App';
import { api } from '../lib/api';
import { selectBackdrop } from '../lib/backdrop';
import { CAMERA_EFFECTS } from '../lib/pipeline';
import { composePhoto, computeMask, loadImage } from '../lib/process';

interface Props {
  config: PublicConfig;
  booth: BoothState;
  patchBooth: (patch: Partial<BoothState>) => void;
  onRetake: () => void;
  /** Called with the final flattened canvas (photo + stickers baked in). */
  onDone: (finalCanvas: HTMLCanvasElement) => void;
}

interface StickerItem {
  id: string;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/** Caches: Backdrop images by URL, Cutout masks by (canvas, method, key params). */
const backdropCache = new Map<string, HTMLImageElement>();
const maskCache = new WeakMap<HTMLCanvasElement, Map<string, Uint8ClampedArray | null>>();

async function getBackdrop(url: string): Promise<HTMLImageElement | null> {
  const cached = backdropCache.get(url);
  if (cached) return cached;
  try {
    const img = await loadImage(url);
    backdropCache.set(url, img);
    return img;
  } catch {
    return null;
  }
}

async function getMask(
  raw: HTMLCanvasElement,
  cutoutMode: CutoutMode,
  keyColor: string,
  tolerance: number,
  softness: number,
  aiSharpness: number,
  aiStrength: number,
): Promise<Uint8ClampedArray | null> {
  if (cutoutMode === 'none') return null;
  let perCanvas = maskCache.get(raw);
  if (!perCanvas) {
    perCanvas = new Map();
    maskCache.set(raw, perCanvas);
  }
  const cacheKey = `${cutoutMode}|${keyColor}|${tolerance}|${softness}|${aiSharpness}|${aiStrength}`;
  if (perCanvas.has(cacheKey)) return perCanvas.get(cacheKey) ?? null;
  const mask = await computeMask(raw, {
    cutoutMode,
    backdrop: null,
    keyColor,
    tolerance,
    softness,
    aiSharpness,
    aiStrength,
    cameraEffect: 'none',
    brightness: 0,
  });
  perCanvas.set(cacheKey, mask);
  return mask;
}

/**
 * Post-capture editor: processed photo on a Konva stage with draggable,
 * pinch-scalable stickers. The selection shows a visible border (scaled to
 * the display) plus tap-target controls that follow the sticker's bounding
 * box: a red ✕ (delete) at the top-right and a drag-to-rotate knob at the
 * bottom-right (grab and orbit around the sticker). Camera Effect chips and
 * Backdrop re-pick are in the toolbar; brightness/chroma are global admin
 * settings.
 */
export function EditorScreen({ config, booth, patchBooth, onRetake, onDone }: Props): ReactElement {
  const raw = booth.rawCanvas;
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(booth.processedCanvas);
  const [processing, setProcessing] = useState(false);
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [packs, setPacks] = useState<StickerPack[]>([]);
  const [activePack, setActivePack] = useState<string>('');
  const [backdrops, setBackdrops] = useState<BackgroundItem[]>([]);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [stickerImages, setStickerImages] = useState<Map<string, HTMLImageElement>>(new Map());

  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const controlsRef = useRef<Konva.Group>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const behavior = config.behavior;

  // ---- Data loading ---------------------------------------------------------
  useEffect(() => {
    const activeIds = config.stickerPacks?.activePackIds;
    api.getStickerPacks().then((all) => {
      const enabled = activeIds === undefined ? all : all.filter((pack) => activeIds.includes(pack.id));
      setPacks(enabled);
      setActivePack((cur) => (cur && enabled.some((pack) => pack.id === cur) ? cur : enabled[0]?.id ?? ''));
    }).catch(() => undefined);
    api.getBackdrops().then(setBackdrops).catch(() => undefined);
  }, [config.stickerPacks?.activePackIds]);

  // ---- Photo processing (Cutout mask cached; Camera Effect/brightness cheap) --
  // Brightness & chroma key are global admin settings (config.behavior) —
  // guests only pick Camera Effects, a Backdrop, and stickers here.
  useEffect(() => {
    if (!raw) return;
    let cancelled = false;
    const run = async () => {
      setProcessing(true);
      try {
        const backdropUrl =
          booth.backdropId !== 'none'
            ? backdrops.find((b) => b.id === booth.backdropId)?.url
            : undefined;
        const backdrop = backdropUrl ? await getBackdrop(backdropUrl) : null;
        const mask = await getMask(
          raw,
          booth.cutoutMode,
          behavior.chromaKeyColor ?? '#00b140',
          behavior.chromaTolerance ?? 0.35,
          behavior.chromaSoftness ?? 0.15,
          behavior.aiEdgeSharpness ?? 50,
          behavior.aiEdgeStrength ?? 70,
        );
        if (cancelled) return;
        setAiUnavailable(booth.cutoutMode === 'ai' && mask === null);
        const out = composePhoto(raw, mask, {
          cutoutMode: mask ? booth.cutoutMode : 'none',
          backdrop,
          keyColor: behavior.chromaKeyColor ?? '#00b140',
          tolerance: behavior.chromaTolerance ?? 0.35,
          softness: behavior.chromaSoftness ?? 0.15,
          // Photo templates are already tinted per camera snapshot by App; only
          // the legacy single-photo path applies Camera Effects here.
          cameraEffect: booth.template ? 'none' : booth.cameraEffect,
          brightness: behavior.brightness ?? 0,
        });
        if (!cancelled) setPhoto(out);
      } catch (err) {
        console.error('[editor] processing failed:', err);
      } finally {
        if (!cancelled) setProcessing(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    raw,
    booth.backdropId,
    booth.cutoutMode,
    booth.cameraEffect,
    booth.template,
    backdrops,
    behavior.chromaKeyColor,
    behavior.chromaTolerance,
    behavior.chromaSoftness,
    behavior.aiEdgeSharpness,
    behavior.aiEdgeStrength,
    behavior.brightness,
  ]);

  // ---- Stage sizing (fit photo into available area, native-res rendering) ---
  useEffect(() => {
    if (!photo) return;
    const el = containerRef.current;
    if (!el) return;
    const fit = () => {
      const cs = getComputedStyle(el);
      const availW = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const availH = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const scale = Math.min(availW / photo.width, availH / photo.height, 1);
      setStageSize({ w: Math.max(1, photo.width * scale), h: Math.max(1, photo.height * scale) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [photo]);

  const fitScale = photo && stageSize.w > 0 ? stageSize.w / photo.width : 1;
  // Inverse display scale: control sizes divided by this render at a constant
  // on-screen size (borders, ✕, rotate knob) on any screen.
  const ui = 1 / Math.max(fitScale, 0.0001);

  // ---- Sticker images -------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const missing = [...new Set(stickers.map((s) => s.url))].filter((u) => !stickerImages.has(u));
    if (missing.length === 0) return;
    void (async () => {
      const loaded = new Map(stickerImages);
      await Promise.all(
        missing.map(async (url) => {
          try {
            loaded.set(url, await loadImage(url));
          } catch (err) {
            console.warn('[editor] sticker failed to load:', url, err);
          }
        }),
      );
      if (!cancelled) setStickerImages(loaded);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stickers]);

  // ---- Transformer binding ---------------------------------------------------
  const selected = stickers.find((s) => s.id === selectedId) ?? null;
  // Re-attach only when the selection (or photo) changes — NOT on every
  // sticker-state update. Depending on the `selected` object re-ran this on
  // every drag frame (onTransform → updateSticker → fresh object identity),
  // re-attaching the Transformer mid-drag. selectedId is a primitive, so
  // dragging doesn't re-trigger it.
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (selectedId) {
      // Konva selectors: '#' matches node.id(), '.' matches node.name().
      // The sticker Group sets name={s.id}, so select by name (dot) — and
      // search the STAGE, not the Transformer (findOne only searches the
      // receiver's descendants; the Transformer has none, which silently
      // detached the border/handles).
      const node = stageRef.current?.findOne(`.${selectedId}`);
      tr.nodes(node ? [node] : []);
    } else {
      tr.nodes([]);
    }
    tr.getLayer()?.batchDraw();
  }, [selectedId, photo]);

  const addSticker = (url: string) => {
    if (!photo) return;
    const img = stickerImages.get(url);
    const aspect = img && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
    const width = photo.width * 0.22;
    const height = width / aspect;
    const id = `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setStickers((prev) => [
      ...prev,
      { id, url, x: photo.width / 2, y: photo.height / 2, width, height, rotation: 0 },
    ]);
    setSelectedId(id);
  };

  const updateSticker = useCallback((id: string, patch: Partial<StickerItem>) => {
    setStickers((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const removeSticker = useCallback((id: string) => {
    setStickers((prev) => prev.filter((s) => s.id !== id));
    setSelectedId((cur) => (cur === id ? null : cur));
  }, []);

  // ---- Rotate knob: drag-to-rotate gesture ---------------------------------
  // Window-level pointer tracking (no Konva drag) so the knob's React-driven
  // corner position never fights the gesture. Incremental angle deltas make
  // multi-turn orbits safe (atan2 wrapping can't snap the rotation back).
  // The gesture starts from Konva's stage-coords pointer position (set on
  // mousedown/touchstart); later moves convert client → stage manually.
  const gestureCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => gestureCleanup.current?.(), []);

  const startRotateGesture = useCallback((startX: number, startY: number, sticker: StickerItem) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.container().getBoundingClientRect();
    const sw = stage.width();
    const sh = stage.height();
    const toStage = (cx: number, cy: number) => ({
      x: ((cx - rect.left) / rect.width) * sw,
      y: ((cy - rect.top) / rect.height) * sh,
    });
    const centerX = sticker.x;
    const centerY = sticker.y;
    let lastA = Math.atan2(startY - centerY, startX - centerX);
    let acc = 0;
    const rot0 = sticker.rotation;
    const onMove = (ev: PointerEvent) => {
      const p = toStage(ev.clientX, ev.clientY);
      const a = Math.atan2(p.y - centerY, p.x - centerX);
      let d = a - lastA;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      acc += d;
      lastA = a;
      const rot = (((rot0 + (acc * 180) / Math.PI) % 360) + 360) % 360;
      setStickers((prev) => prev.map((s) => (s.id === sticker.id ? { ...s, rotation: rot } : s)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      gestureCleanup.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    gestureCleanup.current = onUp;
  }, []);

  // ---- Finish: flatten stage → canvas ---------------------------------------
  const finish = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !photo) return;
    // Detach transformer handles directly (React state update is async, so we
    // can't rely on setSelectedId(null) having re-rendered before export), and
    // hide the selection controls so the ✕/rotate buttons are never baked in.
    transformerRef.current?.nodes([]);
    controlsRef.current?.hide();
    stage.draw();
    const flattened = stage.toCanvas({ pixelRatio: 1 });
    controlsRef.current?.show();
    onDone(flattened);
  }, [photo, onDone]);

  const activePackData = useMemo(
    () => packs.find((p) => p.id === activePack) ?? null,
    [packs, activePack],
  );

  if (!raw || !photo) {
    return (
      <div className="screen loading-screen">
        <div className="spinner" /> Processing…
      </div>
    );
  }

  return (
    <div className="screen editor-screen">
      <div className="editor-main" ref={containerRef}>
        <div
          className="editor-stage-wrap"
          style={{
            width: stageSize.w || undefined,
            height: stageSize.h || undefined,
            position: 'relative',
          }}
        >
          <div style={{ transform: `scale(${fitScale})`, transformOrigin: 'top left', width: photo.width, height: photo.height }}>
            <Stage
              ref={stageRef}
              width={photo.width}
              height={photo.height}
              onMouseDown={(e) => {
                // Tap on empty stage deselects.
                if (e.target === e.target.getStage()) setSelectedId(null);
              }}
              onTouchStart={(e) => {
                if (e.target === e.target.getStage()) setSelectedId(null);
              }}
            >
              <Layer>
                <KonvaImage image={photo} width={photo.width} height={photo.height} listening={false} />
                {stickers.map((s) => {
                  const img = stickerImages.get(s.url);
                  return (
                    <Group
                      key={s.id}
                      name={s.id}
                      x={s.x}
                      y={s.y}
                      rotation={s.rotation}
                      draggable
                      onClick={() => setSelectedId(s.id)}
                      onTap={() => setSelectedId(s.id)}
                      onDragMove={(e) => updateSticker(s.id, { x: e.target.x(), y: e.target.y() })}
                      onDragEnd={(e) => updateSticker(s.id, { x: e.target.x(), y: e.target.y() })}
                    >
                      {img && (
                        <KonvaImage
                          image={img}
                          width={s.width}
                          height={s.height}
                          offsetX={s.width / 2}
                          offsetY={s.height / 2}
                        />
                      )}
                      {/* Transparent hit area so clicks anywhere in the sticker's
                          bounding box select/drag it, even where the PNG is transparent
                          (Konva's Image hit-test follows the alpha channel and would
                          otherwise fall through to the photo/Backdrop beneath). */}
                      <Rect
                        width={s.width}
                        height={s.height}
                        offsetX={s.width / 2}
                        offsetY={s.height / 2}
                        fill="transparent"
                      />
                    </Group>
                  );
                })}
                {selected && (
                  <>
                    <Transformer
                      ref={transformerRef}
                      rotateEnabled={false}
                      borderStroke={config.theme.accent}
                      borderStrokeWidth={3 * ui}
                      anchorSize={16 * ui}
                      anchorStroke={config.theme.accent}
                      anchorStrokeWidth={2 * ui}
                      anchorFill="#ffffff"
                      anchorCornerRadius={3 * ui}
                      keepRatio
                      boundBoxFunc={(_old, newBox) => {
                        // Minimum size guard.
                        if (Math.abs(newBox.width) < 24 || Math.abs(newBox.height) < 24) return _old;
                        return newBox;
                      }}
                      onTransform={(e) => {
                        // Keep the selection controls glued to the sticker
                        // while it transforms (scale is baked in on end).
                        const node = e.target as Konva.Node;
                        updateSticker(selected.id, { x: node.x(), y: node.y(), rotation: node.rotation() });
                      }}
                      onTransformEnd={(e) => {
                        const node = e.target as Konva.Node;
                        const scaleX = node.scaleX();
                        const scaleY = node.scaleY();
                        node.scaleX(1);
                        node.scaleY(1);
                        updateSticker(selected.id, {
                          x: node.x(),
                          y: node.y(),
                          rotation: node.rotation(),
                          // A Konva Group has no width/height of its own —
                          // node.width() is 0 (size comes from children) and
                          // the Transformer resizes via scaleX/Y. Bake the
                          // scale into the sticker's base size from state
                          // instead, or every resize collapses to the minimum.
                          width: Math.max(24, selected.width * scaleX),
                          height: Math.max(24, selected.height * scaleY),
                        });
                      }}
                    />
                    {/* Selection controls follow the sticker's rotation-aware
                        bounding box (AABB of the rotated rect). Sizes are
                        divided by the display fit-scale so on-screen tap
                        targets stay ~constant on any screen; finish() hides
                        this group before export. */}
                    {(() => {
                      const rad = (selected.rotation * Math.PI) / 180;
                      const ac = Math.abs(Math.cos(rad));
                      const as = Math.abs(Math.sin(rad));
                      const halfW = (selected.width * ac + selected.height * as) / 2;
                      const halfH = (selected.width * as + selected.height * ac) / 2;
                      const closeR = 20 * ui;
                      const knobR = 19 * ui;
                      const out = 16 * ui; // gap from the bounding-box corner
                      const clampX = (v: number, r: number) => Math.max(r + 2, Math.min(photo.width - r - 2, v));
                      const clampY = (v: number, r: number) => Math.max(r + 2, Math.min(photo.height - r - 2, v));
                      const closeX = clampX(selected.x + halfW + out, closeR);
                      const closeY = clampY(selected.y - halfH - out, closeR);
                      const knobX = clampX(selected.x + halfW + out, knobR);
                      const knobY = clampY(selected.y + halfH + out, knobR);
                      return (
                        <Group ref={controlsRef}>
                          {/* Drag-to-rotate knob — bottom-right corner. Grab it
                              and orbit around the sticker; rotation follows
                              the pointer angle (window-level tracking, so the
                              React-positioned knob never fights the gesture). */}
                          <Group
                            x={knobX}
                            y={knobY}
                            onMouseDown={() => {
                              const pp = stageRef.current?.getPointerPosition();
                              if (pp) startRotateGesture(pp.x, pp.y, selected);
                            }}
                            onTouchStart={() => {
                              const pp = stageRef.current?.getPointerPosition();
                              if (pp) startRotateGesture(pp.x, pp.y, selected);
                            }}
                            onMouseEnter={(e) => {
                              const c = (e.target as Konva.Node).getStage()?.container();
                              if (c) c.style.cursor = 'grab';
                            }}
                            onMouseLeave={(e) => {
                              const c = (e.target as Konva.Node).getStage()?.container();
                              if (c) c.style.cursor = '';
                            }}
                          >
                            <Circle
                              radius={knobR}
                              fill={config.theme.accent}
                              stroke="#ffffff"
                              strokeWidth={3 * ui}
                              hitStrokeWidth={14 * ui}
                            />
                            <Text
                              text="↻"
                              fontSize={22 * ui}
                              fill="#ffffff"
                              align="center"
                              width={knobR * 2}
                              height={knobR * 2}
                              offsetX={knobR}
                              offsetY={knobR}
                              listening={false}
                            />
                          </Group>
                          <Group
                            x={closeX}
                            y={closeY}
                            onClick={() => removeSticker(selected.id)}
                            onTap={() => removeSticker(selected.id)}
                          >
                            <Circle
                              radius={closeR}
                              fill="#ef4444"
                              stroke="#ffffff"
                              strokeWidth={3 * ui}
                              hitStrokeWidth={14 * ui}
                            />
                            <Text
                              text="✕"
                              fontSize={24 * ui}
                              fontStyle="bold"
                              fill="#ffffff"
                              align="center"
                              width={closeR * 2}
                              height={closeR * 2}
                              offsetX={closeR}
                              offsetY={closeR}
                              listening={false}
                            />
                          </Group>
                        </Group>
                      );
                    })()}
                  </>
                )}
              </Layer>
            </Stage>
          </div>
          {processing && (
            <div className="processing-overlay">
              <div className="spinner" /> Processing…
            </div>
          )}
        </div>
      </div>

      {aiUnavailable && (
        <div className="save-status err" style={{ padding: '0 1rem' }}>
          AI Cutout unavailable (offline?) — showing the original photo.
        </div>
      )}

      <div className="editor-toolbar">
        <div className="toolbar-scroll">
        {behavior.cameraEffectsEnabled && (
          <div className="toolbar-row" role="group" aria-label="Camera Effects">
            <span className="row-label">Camera Effects</span>
            {CAMERA_EFFECTS.map((effect) => (
              <button
                key={effect.id}
                className={`chip${booth.cameraEffect === effect.id ? ' active' : ''}`}
                onClick={() => patchBooth({ cameraEffect: effect.id })}
              >
                {effect.label}
              </button>
            ))}
          </div>
        )}

        {!booth.template && behavior.backdropChangeAllowed && backdrops.length > 0 && (
          <div className="toolbar-row" role="group" aria-label="Backdrop">
            <span className="row-label">Backdrop</span>
            <button
              className={`chip${booth.backdropId === 'none' ? ' active' : ''}`}
              onClick={() => patchBooth({ backdropId: 'none', cutoutMode: 'none' })}
            >
              None
            </button>
            {backdrops.map((bg) => (
              <button
                key={bg.id}
                className={`chip${booth.backdropId === bg.id ? ' active' : ''}`}
                onClick={() => patchBooth(selectBackdrop(behavior, bg.id))}
              >
                <img src={bg.url} alt="" />
                {bg.name}
              </button>
            ))}
          </div>
        )}

        {behavior.stickersEnabled && packs.length > 0 && (
          <div className="sticker-tray">
            <div className="toolbar-row" role="tablist" aria-label="Sticker packs">
              {packs.map((p) => (
                <button
                  key={p.id}
                  role="tab"
                  aria-selected={activePack === p.id}
                  className={`chip${activePack === p.id ? ' active' : ''}`}
                  onClick={() => setActivePack(p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            {activePackData && (
              <div className="sticker-grid">
                {activePackData.stickers.map((s) => (
                  <button
                    key={s.id}
                    className="sticker-thumb"
                    onClick={() => addSticker(s.url)}
                    aria-label={`Add sticker ${s.name}`}
                  >
                    <img src={s.url} alt={s.name} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        </div>{/* /toolbar-scroll */}

        <div className="editor-actions">
          <button className="btn btn-ghost" onClick={onRetake}>
            ← Retake
          </button>
          <button className="btn btn-primary" onClick={finish} disabled={processing}>
            Continue →
          </button>
        </div>
      </div>
    </div>
  );
}