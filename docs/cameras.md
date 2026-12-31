# Cameras

BoothStack captures photos through the browser’s `getUserMedia` API. Any camera the device/browser exposes as a webcam can be used.

## Compatible cameras

- **Tablet or laptop camera** — the built-in front/back camera on an iPad, Android tablet, or laptop.
- **USB webcams** — standard UVC webcams connected over USB-C (iPadOS 17+ and Android expose them to `getUserMedia`).
- **Sony A7C II** — native UVC/UAC USB streaming up to 4K30 with firmware ≥ 2.0; appears as a plain webcam, no drivers.
- **Sony ZV-1 / ZV-1 II** — USB Streaming (UVC) since firmware 2.00; the ZV-1 II is explicitly sold as a USB webcam device.
- **Sony A7R III** — **not supported directly.** It has no UVC mode. It can only be used through Sony’s Imaging Edge Webcam software on a host computer, or a PTP/gphoto2 bridge (deferred). For a direct tablet setup, the A7C II is a better fit.

## Connecting a USB camera

Connect the camera over USB-C and select it in **Admin → Camera**. The Booth Web App enumerates available devices; the host chooses the camera source and guests never pick devices.

USB camera support is **best-effort in a web app**. The browser, OS, USB-C adapter, camera firmware, and power delivery all affect whether a camera appears and stays connected. This is not a hardware integration layer — robust camera control would require native iOS/Android clients, which are out of scope for V1.

## Requirements and limits

- Camera access requires a **secure context**: `https://` or `http://localhost`. On a tablet over the LAN, use a TLS reverse proxy — see [Deployment](deployment.md).
- In the headless GitHub Pages demo, the app tries the real browser camera first (after permission) and falls back to a synthetic demo camera when camera access is denied or unavailable; `?demo=1` / `?demo=green` force the synthetic camera.
- Capture is a single video frame drawn to canvas (with optional mirroring). Resolution is whatever the stream offers; BoothStack does not upscale.
- The Booth Web App never assumes a live preview exists; the guest flow is countdown → capture → review.
- Native iOS/Android apps and PTP camera bridges are out of scope for V1 (see the [Wishlist](wishlist.md)).

See [ADR 0002 — Camera sources](adr/0002-camera-sources.md) for the full research and decision.
