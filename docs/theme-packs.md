# Theme Packs and Photo Templates

This document defines the asset schema for BoothStack theme packs, sticker
packs, and the Photo templates that drive the guest capture flow. It is
written for human artists and for image-generating AI agents that produce theme
assets.

## 1. What a theme pack contains

A theme pack is a self-contained folder under `themes/` that supplies:

- **Backdrops** — base images guests pose in front of.
- **Photo frames (foreground assets)** — transparent PNG overlays drawn on top
  of the composed photos.
- **Photo templates** — JSON files that describe how many photos to
  take and where each one goes on the Backdrop. A single photo or a multi-photo
  collage is a feature of the Photo template.

Stickers are **not** part of a theme pack. They live in separate, top-level
**sticker packs** under `stickers/<pack-id>/` so a sticker pack can be enabled
or disabled independently of the active theme.

Initial theme packs:

| Pack id | Name |
|---------|------|
| `wedding` | Wedding |
| `party` | Party |
| `christmas` | Christmas |
| `halloween` | Halloween |
| `easter` | Easter |
| `birthday` | Birthday |
| `graduation` | Graduation |

Initial sticker packs live under `stickers/` and use the same pack ids, plus a
shared `classic` pack: `birthday`, `christmas`, `classic`, `easter`,
`graduation`, `halloween`, `party`, `wedding`.

## 2. Directory layout

```text
themes/
  <pack-id>/
    theme.json                 # pack manifest (required)
    backdrops/                 # base images
      <name>.png
    frames/                    # foreground photo frames (transparent PNG)
      <name>.png
    photo-templates/           # Photo templates (JSON)
      <template-id>.json

stickers/
  <pack-id>/                   # independent sticker pack
    <name>.png
    <name>.svg
```

Pack ids and file names should be lowercase kebab-case. Image formats accepted
are `.png`, `.jpg`, `.jpeg`, `.webp`, and `.svg`; frames and stickers should be
transparent `.png` or `.svg`.

## 3. `theme.json` manifest

Every pack has a `theme.json` at its root. It lists the pack's Backdrops and
frames and which Photo templates it provides.

```json
{
  "id": "wedding",
  "name": "Wedding",
  "description": "Soft florals, lace, and warm neutrals.",
  "version": "1.0.0",
  "backdrops": [
    { "id": "garden", "name": "Garden", "file": "backdrops/garden.png" },
    { "id": "chapel", "name": "Chapel", "file": "backdrops/chapel.png" }
  ],
  "frames": [
    { "id": "floral-frame", "name": "Floral Frame", "file": "frames/floral-frame.png" },
    { "id": "lace-border", "name": "Lace Border", "file": "frames/lace-border.png" }
  ],
  "photoTemplates": [
    "photo-templates/classic-3.json",
    "photo-templates/portrait-1.json"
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
| `backdrops` | array | yes | Backdrop asset entries. |
| `frames` | array | no | Foreground frame asset entries. |
| `photoTemplates` | array | yes | Paths to Photo template JSON files, relative to the pack root. Legacy manifests using `collages` are still read. |

Each asset entry (`backdrops`, `frames`) has:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Stable asset id, unique within its list. |
| `name` | string | yes | Display name shown in the booth UI. |
| `file` | string | yes | Path relative to the pack root, e.g. `backdrops/garden.png`. |

## 4. Sticker packs

A sticker pack is a folder under `stickers/` whose folder name is the pack id.
Every image file directly inside it is a sticker; no manifest is required. The
server exposes sticker packs through `/api/stickers`, and each Event can enable
or disable whole packs in Admin → Guest Features.

```text
stickers/
  party/
    balloons.png
    confetti.png
    ...
```

- Supported formats are `.png`, `.jpg`, `.jpeg`, `.webp`, and `.svg`.
- Stickers should be transparent images with clean silhouettes.
- Keep sticker filenames lowercase kebab-case; the display name is derived from
  the filename.
- Do not add a `stickers` list to `theme.json`; sticker packs are decoupled
  from theme packs.

## 5. Photo template JSON

A Photo template is a JSON file in `photo-templates/`. It defines:

- the Backdrop base image and its pixel dimensions,
- **1–5 photo slots** (`x1,y1,x2,y2`) in the Backdrop's coordinate space,
- optional **foreground elements** (`x1,y1,x2,y2`) drawn on top of the photos.

```json
{
  "id": "classic-3",
  "name": "Classic 3-Photo",
  "description": "Three portraits with a floral frame.",
  "backdrop": {
    "id": "garden",
    "file": "backdrops/garden.png",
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
| `backdrop` | object | yes | Backdrop reference and dimensions (see below). |
| `photos` | array | yes | 1–5 photo slots, captured in array order. |
| `foregrounds` | array | no | Foreground elements drawn in array order. |

### `backdrop` object

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Must match a `backdrops` entry in `theme.json`. |
| `file` | string | yes | Path relative to the pack root. |
| `width` | integer | yes | Backdrop image width in pixels. |
| `height` | integer | yes | Backdrop image height in pixels. |

The declared `width`/`height` must match the actual image dimensions. All
template coordinates are interpreted in this pixel space.

### `photos` slot fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `x1` | integer | yes | Left edge, in Backdrop pixels. |
| `y1` | integer | yes | Top edge, in Backdrop pixels. |
| `x2` | integer | yes | Right edge, in Backdrop pixels. |
| `y2` | integer | yes | Bottom edge, in Backdrop pixels. |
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
| `x1` | integer | yes | Left edge, in Backdrop pixels. |
| `y1` | integer | yes | Top edge, in Backdrop pixels. |
| `x2` | integer | yes | Right edge, in Backdrop pixels. |
| `y2` | integer | yes | Bottom edge, in Backdrop pixels. |

Foregrounds are drawn **after** all photos, in array order. Use transparent PNG
or SVG frames so the photo slots show through the transparent areas. A full
canvas frame typically uses `x1: 0, y1: 0, x2: width, y2: height`.

## 6. Coordinate system and scaling

- Origin `(0,0)` is the **top-left** of the Backdrop image.
- `x1,y1` is the top-left corner of a rectangle; `x2,y2` is the bottom-right.
- Coordinates are in **Backdrop image pixels** at the declared
  `backdrop.width` × `backdrop.height`.
- The booth scales the entire composed canvas uniformly to fit the screen,
  preserving aspect ratio. The template's pixel coordinates remain valid at any
  display size.

## 7. Guest flow

1. Guest presses **Start**.
2. Guest selects a **Photo template** from the active templates.
3. The booth takes **1–5 photos** according to the template's `photos` array.
4. Each photo is placed into its slot; foreground frames are drawn on top.
5. Guest applies **stickers and effects** (stickers come from the active sticker
   packs).
6. Guest **shares** the result or moves to the **Next guest**.

Guests do **not** choose a Backdrop directly. The selected Photo template
determines the Backdrop and theme.

## 8. Active templates and sticker packs

A template is **active** when it is enabled in the event's admin configuration.
The guest template picker shows only active templates. The asset pack itself
contains the available templates; activation is runtime configuration, not part
of the pack schema.

Sticker packs are enabled per Event in Admin → Guest Features. The admin UI
lists every pack found under `stickers/`, and guests see only stickers from the
enabled packs.

## 9. Validation rules (for tooling and reviewers)

- `theme.json` exists and has valid `id`, `name`, `backdrops`, and `photoTemplates`.
- Every `file` path in the manifest and templates exists in the pack folder.
- Every template has 1–5 `photos` entries.
- Every photo slot and foreground has `x1 < x2`, `y1 < y2`, and coordinates
  within the Backdrop's `width` × `height`.
- `backdrop.id` matches a `backdrops` entry in `theme.json`, and the Backdrop
  file is listed there.
- Foreground files are listed in the manifest's `frames` array.
- Sticker files live under `stickers/<pack-id>/`; no sticker assets are listed
  in `theme.json`.

## 10. Authoring checklist for artists and AI agents

1. Pick a pack id (e.g. `wedding`) and create `themes/<pack-id>/`.
2. Write `theme.json` with the pack metadata, `backdrops`, `frames`, and
   `photoTemplates` lists.
3. Create Backdrop images at the resolution you want the templates to use.
   Keep the aspect ratio consistent across the pack (e.g. 1200×1800 portrait).
4. Create frames as transparent PNGs. The frame art should sit around the
   edges; leave the photo areas transparent so the photos show through.
5. Create stickers as transparent PNGs/SVGs in `stickers/<pack-id>/` with clean
   silhouettes.
6. Create 1–5 Photo template JSON files. Use pixel coordinates in the
   Backdrop's coordinate space.
7. Validate coordinates and paths. Avoid placing photo slots outside the
   Backdrop bounds.
8. Keep each pack self-contained: all referenced files live inside the pack
   folder. Sticker packs are separate from theme packs.

## 11. Example: 1-photo portrait template

```json
{
  "id": "portrait-1",
  "name": "Single Portrait",
  "description": "One large portrait with a lace border.",
  "backdrop": {
    "id": "chapel",
    "file": "backdrops/chapel.png",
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
