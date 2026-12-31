import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import {
  validatePhotoTemplate,
  type BackgroundItem,
  type PhotoTemplateSlot,
  type PhotoTemplate,
  type StickerPack,
  type ThemeAsset,
  type ThemePack,
} from '@boothstack/shared';

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

function isImage(file: string): boolean {
  return IMAGE_EXT.has(file.slice(file.lastIndexOf('.')).toLowerCase());
}

function humanize(id: string): string {
  return id
    .replace(/[-_]+/g, ' ')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/** Build a static URL for a file inside a theme pack. */
function themeUrl(packId: string, file: string): string {
  const segments = file.split('/').map((s) => encodeURIComponent(s));
  return `/themes/${encodeURIComponent(packId)}/${segments.join('/')}`;
}

/** Raw asset entry from theme.json (file paths are relative to the pack). */
interface ManifestAsset {
  id: string;
  name: string;
  file: string;
}

interface Manifest {
  id?: string;
  name?: string;
  description?: string;
  version?: string;
  backdrops?: ManifestAsset[];
  frames?: ManifestAsset[];
  photoTemplates?: string[];
  /** Legacy manifest key accepted for theme packs written before the rename. */
  collages?: string[];
}

interface RawPhotoTemplateBackdrop {
  id: string;
  file: string;
  width: number;
  height: number;
}

interface RawPhotoTemplateForeground {
  id?: string;
  file: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface RawPhotoTemplate {
  id: string;
  name: string;
  description?: string;
  backdrop: RawPhotoTemplateBackdrop;
  photos: PhotoTemplateSlot[];
  foregrounds?: RawPhotoTemplateForeground[];
}

function readManifest(packDir: string): Manifest | null {
  const file = join(packDir, 'theme.json');
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Manifest;
  } catch (err) {
    console.warn(`[catalog] invalid theme.json in ${packDir}:`, err);
    return null;
  }
}

function resolveAssets(packId: string, assets: ManifestAsset[] | undefined): ThemeAsset[] {
  if (!assets) return [];
  return assets
    .filter((a) => typeof a.id === 'string' && typeof a.name === 'string' && typeof a.file === 'string')
    .map((a) => ({ id: a.id, name: a.name, url: themeUrl(packId, a.file) }));
}

function resolvePhotoTemplate(packId: string, raw: RawPhotoTemplate): PhotoTemplate | null {
  if (!raw.backdrop || typeof raw.backdrop.file !== 'string') {
    console.warn(`[catalog] photo template "${raw.id}" in ${packId} is missing a backdrop file`);
    return null;
  }
  const backdrop = {
    id: raw.backdrop.id,
    file: raw.backdrop.file,
    url: themeUrl(packId, raw.backdrop.file),
    width: raw.backdrop.width,
    height: raw.backdrop.height,
  };
  const photos = (raw.photos ?? []).map((p) => ({
    x1: p.x1,
    y1: p.y1,
    x2: p.x2,
    y2: p.y2,
    ...(p.fit ? { fit: p.fit } : {}),
    ...(p.label ? { label: p.label } : {}),
  }));
  const foregrounds = (raw.foregrounds ?? []).map((f) => ({
    ...(f.id ? { id: f.id } : {}),
    file: f.file,
    url: themeUrl(packId, f.file),
    x1: f.x1,
    y1: f.y1,
    x2: f.x2,
    y2: f.y2,
  }));
  const template: PhotoTemplate = {
    id: raw.id,
    name: raw.name,
    ...(raw.description ? { description: raw.description } : {}),
    packId,
    backdrop,
    photos,
    foregrounds,
  };
  const errors = validatePhotoTemplate(template);
  if (errors.length > 0) {
    console.warn(`[catalog] invalid photo template "${raw.id}" in ${packId}:`, errors.join('; '));
    return null;
  }
  return template;
}

/** Input/output contract for the on-disk content catalog module. */
export interface ContentCatalogReader {
  backdrops(): BackgroundItem[];
  stickerPacks(): StickerPack[];
  themes(): ThemePack[];
  photoTemplates(): PhotoTemplate[];
}

/**
 * Reads the on-disk content catalog:
 *   themes/<pack>/theme.json + backdrops/, frames/, photo-templates/
 *   stickers/<pack>/<file>.{png,svg,...}      sticker packs
 *   backgrounds/<file>.{png,jpg,...}          (legacy flat fallback)
 *
 * Theme packs supply Backdrops, frames, and Photo templates. Sticker packs
 * live in their own top-level stickers/ directory and are independent of
 * themes. If no themes are present the legacy flat backgrounds directory is
 * still served.
 */
export class ContentCatalog implements ContentCatalogReader {
  constructor(
    private readonly backgroundsDir: string,
    private readonly stickersDir: string,
    private readonly themesDir?: string,
  ) {}

  themes(): ThemePack[] {
    if (!this.themesDir || !existsSync(this.themesDir)) return [];
    return readdirSync(this.themesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
      .map((packId) => this.readPack(packId))
      .filter((p): p is ThemePack => p !== null);
  }

  private readPack(packId: string): ThemePack | null {
    const packDir = join(this.themesDir!, packId);
    const manifest = readManifest(packDir);
    if (!manifest) return null;

    const backdrops = resolveAssets(packId, manifest.backdrops);
    const frames = resolveAssets(packId, manifest.frames);

    const photoTemplates: PhotoTemplate[] = [];
    for (const rel of manifest.photoTemplates ?? manifest.collages ?? []) {
      const file = join(packDir, rel);
      if (!existsSync(file)) {
        console.warn(`[catalog] photo template file missing: ${file}`);
        continue;
      }
      try {
        const raw = JSON.parse(readFileSync(file, 'utf8')) as RawPhotoTemplate;
        const resolved = resolvePhotoTemplate(packId, raw);
        if (resolved) photoTemplates.push(resolved);
      } catch (err) {
        console.warn(`[catalog] failed to read photo template ${file}:`, err);
      }
    }

    return {
      id: packId,
      name: manifest.name ?? humanize(packId),
      description: manifest.description ?? '',
      version: manifest.version ?? '1.0.0',
      backdrops,
      frames,
      photoTemplates,
    };
  }

  backdrops(): BackgroundItem[] {
    const themed: BackgroundItem[] = [];
    for (const pack of this.themes()) {
      for (const bg of pack.backdrops) {
        themed.push({
          id: `${pack.id}/${bg.id}`,
          name: `${pack.name} — ${bg.name}`,
          url: bg.url,
        });
      }
    }
    if (themed.length > 0) return themed;
    return this.legacyBackgrounds();
  }

  private legacyBackgrounds(): BackgroundItem[] {
    if (!existsSync(this.backgroundsDir)) return [];
    return readdirSync(this.backgroundsDir)
      .filter((f) => isImage(f) && statSync(join(this.backgroundsDir, f)).isFile())
      .sort()
      .map((f) => ({
        id: f.slice(0, f.lastIndexOf('.')),
        name: humanize(f),
        url: `/backgrounds/${encodeURIComponent(f)}`,
      }));
  }

  stickerPacks(): StickerPack[] {
    if (!existsSync(this.stickersDir)) return [];
    return readdirSync(this.stickersDir)
      .filter((d) => statSync(join(this.stickersDir, d)).isDirectory())
      .sort()
      .map((pack) => ({
        id: pack,
        name: humanize(pack),
        stickers: readdirSync(join(this.stickersDir, pack))
          .filter((f) => isImage(f))
          .sort()
          .map((f) => ({
            id: `${pack}/${f}`,
            name: humanize(basename(f, f.slice(f.lastIndexOf('.')))),
            url: `/stickers/${encodeURIComponent(pack)}/${encodeURIComponent(f)}`,
          })),
      }))
      .filter((pack) => pack.stickers.length > 0);
  }

  photoTemplates(): PhotoTemplate[] {
    return this.themes().flatMap((pack) => pack.photoTemplates);
  }
}
