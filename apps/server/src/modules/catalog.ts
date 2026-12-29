import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import type { BackgroundItem, StickerPack } from '@photobooth/shared';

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

/** Input/output contract for the on-disk content catalog module. */
export interface ContentCatalogReader {
  backgrounds(): BackgroundItem[];
  stickerPacks(): StickerPack[];
}

/**
 * Scans the content directories on every request (they're small and may be
 * hot-edited at the event):
 *   backgrounds/<file>.{png,jpg,...}          → flat list
 *   stickers/<pack>/<file>.{png,svg,...}      → packs by subfolder
 */
export class ContentCatalog implements ContentCatalogReader {
  constructor(
    private readonly backgroundsDir: string,
    private readonly stickersDir: string,
  ) {}

  backgrounds(): BackgroundItem[] {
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
}
