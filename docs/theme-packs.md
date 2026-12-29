# Theme Packs and Photo Collage Templates

This document defines the asset schema for photobooth theme packs and the
photo-collage templates that drive the guest capture flow. It is written for
human artists and for image-generating AI agents that produce theme assets.

## 1. What a theme pack contains

A theme pack is a self-contained folder under `themes/` that supplies:

- **Backgrounds** — base images guests pose in front of.
- **Photo frames (foreground assets)** — transparent PNG overlays drawn on top
  of the composed photos.
- **Stickers** — transparent images guests can place after capture.
- **Photo collage templates** — JSON files that describe how many photos to
  take and where each one goes on the background.

Initial packs:

| Pack id | Name |
|---------|------|
| `wedding` | Wedding |
| `party` | Party |
| `christmas` | Christmas |
| `halloween` | Halloween |
| `easter` | Easter |
| `birthday` | Birthday |
| `graduation` | Graduation |

## 2. Directory layout

```text
themes/
  <pack-id>/
    theme.json                 # pack manifest (required)
    backgrounds/               # base images
      <name>.png
    frames/                    # foreground photo frames (transparent PNG)
      <name>.png
    stickers/                  # sticker images (transparent PNG/SVG)
      <name>.png
      <pack-name>/             # optional grouping subfolder
        <name>.png
    collages/                  # photo collage templates (JSON)
      <template-id>.json
```

Pack ids and file names should be lowercase kebab-case. Image formats accepted
are `.png`, `.jpg`, `.jpeg`, `.webp`, and `.svg`; frames and stickers should be
transparent `.png` or `.svg`.

## 3. `theme.json` manifest

Every pack has a `theme.json` at its root. It lists the pack's assets and which
collage templates it provides.

```json
{
  "id": "wedding",
  "name": "Wedding",
  "description": "Soft florals, lace, and warm neutrals.",
  "version": "1.0.0",
  "backgrounds": [
    { "id": "garden", "name": "Garden", "file": "backgrounds/garden.png" },
    { "id": "chapel", "name": "Chapel", "file": "backgrounds/chapel.png" }
  ],
  "frames": [
    { "id": "floral-frame", "name": "Floral Frame", "file": "frames/floral-frame.png" },
    { "id": "lace-border", "name": "Lace Border", "file": "frames/lace-border.png" }
  ],
  "stickers": [
    { "id": "rings", "name": "Rings", "file": "stickers/rings.png" },
    { "id": "rose", "name": "Rose", "file": "stickers/roses/rose.png" }
  ],
  "collages": [
    "collages/classic-3.json",
    "collages/portrait-1.json"
  ]
}
```

### Manifest fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Pack id; must match the folder name. |
| `name` | string | yes | Human-readable pack name. |
| `description` | string | no | Short description of the theme. |
| `version` | string | no | Semver-style version of the pack. |
| `backgrounds` | array | yes | Background asset entries. |
| `frames` | array | no | Foreground frame asset entries. |
| `stickers` | array | no | Sticker asset entries. |
| `collages` | array | yes | Paths to collage template JSON files, relative to the pack root. |

Each asset entry (`backgrounds`, `frames`, `stickers`) has:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Stable asset id, unique within its list. |
| `name` | string | yes | Display name shown in the booth UI. |
| `file` | string | yes | Path relative to the pack root, e.g. `backgrounds/garden.png`. |

Stickers may be grouped in subfolders (e.g. `stickers/roses/rose.png`) for UI
organization; the manifest still lists each sticker individually.

## 4. Collage template JSON

A collage template is a JSON file in `collages/`. It defines:

- the background base image and its pixel dimensions,
- **1–5 photo slots** (`x1,y1,x2,y2`) in the background's coordinate space,
- optional **foreground elements** (`x1,y1,x2,y2`) drawn on top of the photos.

```json
{
  "id": "classic-3",
  "name": "Classic 3-Photo",
  "description": "Three portraits with a floral frame.",
  "background": {
    "id": "garden",
    "file": "backgrounds/garden.png",
    "width": 1200,
    "height": 1800
  },
  "photos": [
    { "x1": 120, "y1": 180, "x2": 540, "y2": 720, "fit": "cover" },
    { "x1": 660, "y1": 180, "x2": 1080, "y2": 720, "fit": "cover" },
    { "x1": 120, "y1": 840, "x2": 1080, "y2": 1620, "fit": "cover" }
  ],
  "foregrounds": [
    {
      "id": "floral-frame",
      "file": "frames/floral-frame.png",
      "x1": 0,
      "y1": 0,
      "x2": 1200,
      "y2": 1800
    }
  ]
}
```

### Template fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Template id, unique within the pack. |
| `name` | string | yes | Display name shown in the template picker. |
| `description` | string | no | Short description shown to guests. |
| `background` | object | yes | Background reference and dimensions (see below). |
| `photos` | array | yes | 1–5 photo slots, captured in array order. |
| `foregrounds` | array | no | Foreground elements drawn in array order. |

### `background` object

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Must match a `backgrounds` entry in `theme.json`. |
| `file` | string | yes | Path relative to the pack root. |
| `width` | integer | yes | Background image width in pixels. |
| `height` | integer | yes | Background image height in pixels. |

The declared `width`/`height` must match the actual image dimensions. All
template coordinates are interpreted in this pixel space.

### `photos` slot fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `x1` | integer | yes | Left edge, in background pixels. |
| `y1` | integer | yes | Top edge, in background pixels. |
| `x2` | integer | yes | Right edge, in background pixels. |
| `y2` | integer | yes | Bottom edge, in background pixels. |
| `fit` | string | no | `"cover"` (default) or `"contain"`. |

- `x1 < x2` and `y1 < y2`; all coordinates must be within
  `0..width` / `0..height`.
- A slot is a rectangle; width is `x2 - x1`, height is `y2 - y1`.
- Capture order is the array order. A template with three slots means the guest
  takes three photos in sequence.
- `cover` fills the slot and crops overflow; `contain` letterboxes the photo.
- Slots may overlap; later slots are drawn on top of earlier ones.

### `foregrounds` element fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | no | Optional asset id for debugging. |
| `file` | string | yes | Path relative to the pack root. |
| `x1` | integer | yes | Left edge, in background pixels. |
| `y1` | integer | yes | Top edge, in background pixels. |
| `x2` | integer | yes | Right edge, in background pixels. |
| `y2` | integer | yes | Bottom edge, in background pixels. |

Foregrounds are drawn **after** all photos, in array order. Use transparent PNG
or SVG frames so the photo slots show through the transparent areas. A full
canvas frame typically uses `x1: 0, y1: 0, x2: width, y2: height`.

## 5. Coordinate system and scaling

- Origin `(0,0)` is the **top-left** of the background image.
- `x1,y1` is the top-left corner of a rectangle; `x2,y2` is the bottom-right.
- Coordinates are in **background image pixels** at the declared
  `background.width` × `background.height`.
- The booth scales the entire composed canvas uniformly to fit the screen,
  preserving aspect ratio. The template's pixel coordinates remain valid at any
  display size.

## 6. Guest flow

1. Guest presses **Start**.
2. Guest selects a **photo collage template** from the active templates.
3. The booth takes **1–5 photos** according to the template's `photos` array.
4. Each photo is placed into its slot; foreground frames are drawn on top.
5. Guest applies **stickers and effects** (stickers come from the active theme
   pack).
6. Guest **shares** the result or moves to the **Next guest**.

Guests do **not** choose a background directly. The selected collage template
determines the background and theme.

## 7. Active templates

A template is **active** when it is enabled in the event's admin configuration.
The guest template picker shows only active templates. The asset pack itself
contains the available templates; activation is runtime configuration, not part
of the pack schema.

## 8. Validation rules (for tooling and reviewers)

- `theme.json` exists and has valid `id`, `name`, `backgrounds`, and `collages`.
- Every `file` path in the manifest and templates exists in the pack folder.
- Every template has 1–5 `photos` entries.
- Every photo slot and foreground has `x1 < x2`, `y1 < y2`, and coordinates
  within the background's `width` × `height`.
- `background.id` matches a `backgrounds` entry in `theme.json`, and the
  background file is listed there.
- Foreground files are listed in the manifest's `frames` array.
- Sticker files are listed in the manifest's `stickers` array.

## 9. Authoring checklist for artists and AI agents

1. Pick a pack id (e.g. `wedding`) and create `themes/<pack-id>/`.
2. Write `theme.json` with the pack metadata and asset lists.
3. Create background images at the resolution you want the templates to use.
   Keep the aspect ratio consistent across the pack (e.g. 1200×1800 portrait).
4. Create frames as transparent PNGs. The frame art should sit around the
   edges; leave the photo areas transparent so the photos show through.
5. Create stickers as transparent PNGs/SVGs with clean silhouettes.
6. Create 1–5 photo collage templates as JSON. Use pixel coordinates in the
   background's coordinate space.
7. Validate coordinates and paths. Avoid placing photo slots outside the
   background bounds.
8. Keep the pack self-contained: all referenced files live inside the pack
   folder.

## 10. Example: 1-photo portrait template

```json
{
  "id": "portrait-1",
  "name": "Single Portrait",
  "description": "One large portrait with a lace border.",
  "background": {
    "id": "chapel",
    "file": "backgrounds/chapel.png",
    "width": 1200,
    "height": 1800
  },
  "photos": [
    { "x1": 200, "y1": 300, "x2": 1000, "y2": 1500, "fit": "cover" }
  ],
  "foregrounds": [
    {
      "id": "lace-border",
      "file": "frames/lace-border.png",
      "x1": 0,
      "y1": 0,
      "x2": 1200,
      "y2": 1800
    }
  ]
}
```
