import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Image as KonvaImage, Group, Circle, Text, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { BackgroundItem, PublicConfig, StickerPack } from '@photobooth/shared';
import type { BoothState } from '../App';
import { api } from '../lib/api';
import { FILTERS, type FilterId } from '../lib/pipeline';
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

/** Caches: background images by URL, masks by (canvas, mode, key params). */
const bgCache = new Map<string, HTMLImageElement>();
const maskCache = new WeakMap<HTMLCanvasElement, Map<string, Uint8ClampedArray | null>>();

async function getBackground(url: string): Promise<HTMLImageElement | null> {
  const cached = bgCache.get(url);
  if (cached) return cached;
  try {
    const img = await loadImage(url);
    bgCache.set(url, img);
    return img;
  } catch {
    return null;
  }
}

async function getMask(
  raw: HTMLCanvasElement,
  mode: 'none' | 'chroma' | 'ai',
  keyColor: string,
  tolerance: number,
): Promise<Uint8ClampedArray | null> {
  if (mode === 'none') return null;
  let perCanvas = maskCache.get(raw);
  if (!perCanvas) {
    perCanvas = new Map();
    maskCache.set(raw, perCanvas);
  }
  const cacheKey = `${mode}|${keyColor}|${tolerance}`;
  if (perCanvas.has(cacheKey)) return perCanvas.get(cacheKey) ?? null;
  const mask = await computeMask(raw, {
    mode,
    background: null,
    keyColor,
    tolerance,
    filter: 'none',
    brightness: 0,
  });
  perCanvas.set(cacheKey, mask);
  return mask;
}

/**
 * Post-capture editor: processed photo on a Konva stage with draggable,
 * pinch-scalable, rotatable stickers (red ✕ deletes the selected one),
 * filter chips, foreground-lightness slider, and background re-pick.
 */
export function EditorScreen({ config, booth, patchBooth, onRetake, onDone }: Props) {
  const raw = booth.rawCanvas;
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(booth.processedCanvas);
  const [processing, setProcessing] = useState(false);
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [packs, setPacks] = useState<StickerPack[]>([]);
  const [activePack, setActivePack] = useState<string>('');
  const [backgrounds, setBackgrounds] = useState<BackgroundItem[]>([]);
  const [brightness, setBrightness] = useState(booth.brightness);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [stickerImages, setStickerImages] = useState<Map<string, HTMLImageElement>>(new Map());

  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const brightnessTimer = useRef<number | null>(null);

  const behavior = config.behavior;

  // ---- Data loading ---------------------------------------------------------
  useEffect(() => {
    api.getStickerPacks().then((p) => {
      setPacks(p);
      if (p.length > 0) setActivePack((cur) => cur || p[0]!.id);
    }).catch(() => undefined);
    api.getBackgrounds().then(setBackgrounds).catch(() => undefined);
  }, []);

  // ---- Photo processing (mask cached; filter/brightness cheap) --------------
  useEffect(() => {
    if (!raw) return;
    let cancelled = false;
    const run = async () => {
      setProcessing(true);
      try {
        const bgUrl =
          booth.backgroundId !== 'none'
            ? backgrounds.find((b) => b.id === booth.backgroundId)?.url
            : undefined;
        const background = bgUrl ? await getBackground(bgUrl) : null;
        const mask = await getMask(raw, booth.mode, behavior.chromaKeyColor, behavior.chromaTolerance);
        if (cancelled) return;
        setAiUnavailable(booth.mode === 'ai' && mask === null);
        const out = composePhoto(raw, mask, {
          mode: mask ? booth.mode : 'none',
          background,
          keyColor: behavior.chromaKeyColor,
          tolerance: behavior.chromaTolerance,
          filter: booth.filter,
          brightness,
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
  }, [raw, booth.backgroundId, booth.mode, booth.filter, brightness, backgrounds, behavior.chromaKeyColor, behavior.chromaTolerance]);

  // Sync brightness slider → booth state (debounced commit).
  useEffect(() => {
    if (brightnessTimer.current) window.clearTimeout(brightnessTimer.current);
    brightnessTimer.current = window.setTimeout(() => patchBooth({ brightness }), 150);
    return () => {
      if (brightnessTimer.current) window.clearTimeout(brightnessTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brightness]);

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
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (selected) {
      // Konva's findOne('#x') matches by node *name*.
      const node = tr.findOne(`#${selected.id}`);
      tr.nodes(node ? [node] : []);
    } else {
      tr.nodes([]);
    }
    tr.getLayer()?.batchDraw();
  }, [selected, photo]);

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

  // ---- Finish: flatten stage → canvas ---------------------------------------
  const finish = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !photo) return;
    // Detach transformer handles directly (React state update is async, so we
    // can't rely on setSelectedId(null) having re-rendered before export).
    transformerRef.current?.nodes([]);
    stage.draw();
    const flattened = stage.toCanvas({ pixelRatio: 1 });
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
                <KonvaImage image={photo} width={photo.width} height={photo.height} />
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
                    </Group>
                  );
                })}
                {selected && (
                  <>
                    <Transformer
                      ref={transformerRef}
                      rotateEnabled
                      anchorSize={18}
                      borderStroke={config.theme.accent}
                      anchorStroke={config.theme.accent}
                      anchorFill="#ffffff"
                      keepRatio
                      boundBoxFunc={(_old, newBox) => {
                        // Minimum size guard.
                        if (Math.abs(newBox.width) < 24 || Math.abs(newBox.height) < 24) return _old;
                        return newBox;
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
                          width: Math.max(24, (node.width() as number) * scaleX),
                          height: Math.max(24, (node.height() as number) * scaleY),
                        });
                      }}
                    />
                    {/* Red ✕ delete button above the selected sticker. */}
                    <Group
                      x={selected.x}
                      y={selected.y - selected.height / 2 - 30}
                      onClick={() => removeSticker(selected.id)}
                      onTap={() => removeSticker(selected.id)}
                      listening
                    >
                      <Circle radius={24} fill="#ef4444" stroke="#ffffff" strokeWidth={3} />
                      <Text
                        text="✕"
                        fontSize={28}
                        fontStyle="bold"
                        fill="#ffffff"
                        width={48}
                        height={48}
                        offsetX={24}
                        offsetY={24}
                        listening={false}
                      />
                    </Group>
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
          AI segmentation unavailable (offline?) — showing the original photo.
        </div>
      )}

      <div className="editor-toolbar">
        <div className="toolbar-scroll">
        {behavior.filtersEnabled && (
          <div className="toolbar-row" role="group" aria-label="Filters">
            <span className="row-label">Filter</span>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                className={`chip${booth.filter === f.id ? ' active' : ''}`}
                onClick={() => patchBooth({ filter: f.id as FilterId })}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {behavior.filtersEnabled && (
          <div className="toolbar-row brightness-row" role="group" aria-label="Foreground lightness">
            <span className="row-label">Light</span>
            <input
              type="range"
              min={-100}
              max={100}
              step={5}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              aria-label="Foreground lightness"
            />
            <span className="brightness-value">{brightness > 0 ? `+${brightness}` : brightness}</span>
          </div>
        )}

        {behavior.backgroundChangeAllowed && backgrounds.length > 0 && (
          <div className="toolbar-row" role="group" aria-label="Background">
            <span className="row-label">BG</span>
            <button
              className={`chip${booth.backgroundId === 'none' ? ' active' : ''}`}
              onClick={() => patchBooth({ backgroundId: 'none', mode: 'none' })}
            >
              None
            </button>
            {backgrounds.map((bg) => (
              <button
                key={bg.id}
                className={`chip${booth.backgroundId === bg.id ? ' active' : ''}`}
                onClick={() =>
                  patchBooth({
                    backgroundId: bg.id,
                    mode: behavior.aiSegmentationEnabled && behavior.defaultBackgroundMode === 'ai' ? 'ai' : 'chroma',
                  })
                }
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
            Skip / Save →
          </button>
        </div>
      </div>
    </div>
  );
}