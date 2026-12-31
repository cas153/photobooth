# ADR 0003 — Background replacement: chroma key now, MediaPipe segmentation as the optional model

Date: 2026-12-27
Status: Accepted

## Context

Requirements: "The background needs to be optionally replaced with static
background images — initially with a color chroma key correction but ideally
with a background model. Search for open-source solutions compatible with the
framework/languages this app is written in."

## Options researched

| Option | License | Fit |
|---|---|---|
| **Hand-rolled canvas chroma key** (pixel loop: color distance, tolerance, edge softness, green-spill suppression) | n/a (ours) | Required "initially" path. Zero deps, ~100 LOC, unit-testable in Node, works offline on every target browser. |
| **MediaPipe Selfie Segmenter** (`@mediapipe/tasks-vision` Image Segmenter, selfie model) | Apache-2.0 | The "ideal" background model. Real-time on-device, purpose-built for selfie/person segmentation at <2 m — exactly a photobooth. Browser-native (WASM/WebGL), TypeScript types included. |
| gl-chromakey / @snovakow/greenscreen | MIT | WebGL chroma key libs. Fine, but our key logic is trivial to own and testing it headlessly matters more than GPU speed for a *still* capture. |
| MODNet / U²-Net via onnxruntime-web | MIT etc. | Better masks than MediaPipe legacy models but heavier runtime, more integration risk, no clear benefit over the selfie segmenter for this distance/framing. |
| rembg (Python, u2net) | MIT | Server-side processing would need Python + model weights in the Docker image and a round-trip per photo. Overkill. |

## Decision

Two-tier, both client-side:

1. **Tier 1 (default): chroma key.** A pure-TS function over `ImageData`
   keyed on a configurable color (default chroma green `#00b140`-ish), with
   tolerance, edge softness, and spill suppression. Always available, offline,
   deterministic, unit-tested.
2. **Tier 2 (optional toggle): MediaPipe Selfie Segmenter.** Lazily loaded
   (`@mediapipe/tasks-vision`); produces a person mask that composites the
   subject over any chosen background image — no green screen needed. If the
   model fails to load (offline kiosk, old browser), the UI falls back to Tier 1
   with a visible notice. Foreground lightness ("foreground brightness") is
   applied through the same mask when present, else to the whole frame.

The segmenter's WASM + model are loaded from CDN at runtime in the MVP;
vendoring them into the Booth Web App bundle for fully-offline events is a documented
follow-up (copy `node_modules/@mediapipe/tasks-vision/wasm` into `public/`).

## Consequences

- Background choice UI: `none` (original), chroma-key backgrounds (require a
  keyed backdrop or tolerate imperfection), AI backgrounds (any image).
- Live preview runs the pipeline per frame with a decoupled mask loop; the
  selfie segmenter uses the landscape model (256×144) and reads GPU masks back
  directly, avoiding the CPU fallback. When a chroma backdrop is detected
  (a substantial share of pixels near the configured key colour), the chroma
  mask is unioned with the AI mask so props held by the guest are preserved.
- `BackgroundMode` is part of the shared config contract and admin-toggleable.