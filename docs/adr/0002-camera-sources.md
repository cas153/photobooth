# ADR 0002 — Camera sources: UVC-first, PTP bridge deferred

Date: 2026-12-27
Status: Accepted

## Context

Requirements list the hero cameras as Sony A7C II, A7R III, and ZV-1, plus
tablet-integrated cameras and arbitrary USB webcams. The booth device is a
tablet (iPadOS or Android) running the Booth Web App.

## Findings (researched 2026-12)

- **Sony A7C II** (ILCE-7CM2): native UVC/UAC USB streaming up to 4K30 with
  firmware ≥ 2.0; appears as a plain webcam, no drivers. ✓
- **Sony ZV-1 / ZV-1 II**: USB Streaming (UVC) since firmware 2.00; the ZV-1 II
  is explicitly sold as a USB webcam device. ✓
- **Sony A7R III**: **no UVC mode.** It can only be used via Sony's Imaging Edge
  Webcam software (host-computer virtual camera) or PTP/tether control
  (gphoto2). ✗ for direct tablet connection.
- iPadOS 17+ and Android both accept UVC cameras over USB-C; `getUserMedia` +
  `enumerateDevices()` exposes them like any webcam.

## Decision

1. **MVP uses `getUserMedia` exclusively.** Any UVC device — tablet front/back
   camera, USB webcam, or a Sony in USB Streaming mode (A7C II, ZV-1/II) — is
   enumerated and selectable at runtime. Camera choice is admin-configurable
   (`camera.deviceId`) and user-switchable when multiple devices exist.
2. **Capture is a single video frame** drawn to canvas (with mirroring for
   front cameras), not a per-model stills API. This keeps one capture path for
   all devices.
3. **The A7R III gap is documented, not faked.** Options for later, in order of
   effort: (a) run Imaging Edge Webcam on a nearby host and treat it as a UVC
   device via network camera bridge; (b) implement the deferred
   `services/sony-bridge` (gphoto2 PTP capture → local HTTP) from
   `agent-design.md` behind the same `CaptureSource` contract; (c) swap
   hardware — the A7C II is a strict superset for this use case (4K30 UVC vs
   none).
4. Preview is treated as an optional capability from day one (per
   `agent-design.md`): the UI flow is countdown → capture → review and never
   assumes a live preview exists, so a future no-preview PTP source drops in
   without UX changes.

## Consequences

- The `CameraInfo`/`CaptureSource` contract in `packages/shared` includes a
  `kind` field (`webcam | uvc | ptp`) so the bridge can be added without
  breaking the frontend.
- Resolution is whatever the UVC stream offers (typically 1080p–4K); the booth
  captures at stream resolution and never upscales.