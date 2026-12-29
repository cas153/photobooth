## Recommended shape: contract-first, 6 active builders, up to 4 ephemeral agents

Agent count isn't the multiplier here; **exclusive file ownership, a frozen contract, and mock-first tests** are. Without those, adding agents past 6 just creates merge conflicts and integration stalls.

One thing to settle before writing code: "Immich shared folder" can mean two different things:

1. **API upload into a per-event Immich album** — recommended. Upload via `POST /api/assets` (multipart `assetData`) and add to an album via Immich's album endpoints; recent versions expose bulk adds such as `PUT /api/albums/assets`. Share each event's album with users or a public link/QR.
2. **Write files into an external-library folder mounted into Immich** — Immich scans it and shows the assets in the library, but they aren't automatically a shared album; guest access still needs an album or API step.

That decision belongs in an ADR before the Immich agent starts.

## Roster

| # | Agent | Owns (exclusive write scope) | Delivers |
|---|---|---|---|
| 1 | **Integrator / Architect** | `packages/contracts`, `apps/web` composition, ADRs, CI | Contract v0, repo skeleton, acceptance tests, merges, integration gates |
| 2 | **Webcam Capture** | `packages/capture-web` | UVC enumeration, permission UX, device switching, `ImageCapture`/canvas quality, orientation/mirroring, Chromium fake-stream tests |
| 3 | **Booth UX** | `packages/booth-ui` | Attract screen, camera picker, countdown, review/retake, strip layouts, offline banner, PWA/kiosk-mode/a11y |
| 4 | **Sony Bridge** | `services/sony-bridge` | Local HTTP/WS provider: device discovery, PTP capture/download via gphoto2, UVC detection, hotplug/recovery, per-OS support matrix |
| 5 | **Export / Immich** | `packages/export-core`, `packages/immich-adapter` | Durable offline queue, hash/idempotent retries, staging cleanup, EXIF/timestamps, album or external-library sinks, pinned contract tests |
| 6 | **QA & Hardware Harness** | `tests/e2e`, `fixtures/` | Fake webcam stream, fake Sony provider, mock/pinned Immich, Playwright suite, real-hardware smoke checklist, release gate |
| 7 | **Ops / Docs** | install scripts, config wizard, docs | TLS for LAN kiosk, startup/run scripts, Immich config wizard, troubleshooting, licensing/privacy docs |
| 8 | **Security / Privacy Reviewer** | reviews + ADRs only | Localhost bridge exposure, API-key storage, LAN auth, consent/retention, dependency audit |
| 9 | **Research Scout** | `docs/research/` only | Day-0 feasibility: Sony USB modes per model, gphoto2 per OS, Immich API version/shared-folder semantics, recorded fixtures |
| 10 | **Hardware Lab Runner** | no product code | Drives real cameras over SSH, runs smoke scripts, captures logs/fixtures |

**Default active set: agents 1–6.** Add 7–8 near hardening, and use 9–10 episodically. Keep write-active agents ≤ 7 on the same repo.

## Contracts before code

The single most valuable artifact is a small `packages/contracts` owned by agent 1:

```ts
type CameraKind = 'webcam' | 'sony-uvc' | 'sony-ptp';

interface CameraInfo {
  id: string; kind: CameraKind; label: string;
  capabilities: { preview: boolean; stills: boolean; maxStill?: { w: number; h: number } };
}

interface Photo {
  id: string; sessionId: string; seq: number;
  file: File | string; mime: 'image/jpeg' | 'image/png';
  capturedAt: string; camera: CameraInfo; sha256?: string;
}

interface CaptureSource {
  listDevices(): Promise<CameraInfo[]>;
  open(id: string): Promise<{ previewUrl?: string }>; // preview optional
  capture(): Promise<Photo>;
  close(): Promise<void>;
}

interface ExportSink {
  enqueue(photo: Photo): Promise<void>;
  flush(): Promise<Array<{ photoId: string; remoteId?: string; duplicate?: boolean }>>;
}
```

**Preview must be an optional capability.** Sony cameras split into two paths:

- **USB streaming/UVC mode**: the browser sees a normal video input, but resolution is limited and the mode can conflict with tethering.
- **PTP tethering**: gphoto2 gives full-resolution capture/download; live view is model-dependent (some models support `--capture-preview`, often only 720p). If no preview exists, the booth must still work as **countdown → capture → review**.

Also budget for OS differences: gphoto2 is strongest on Linux/macOS; on Windows the adapter may need digiCamControl or Sony's Camera Remote SDK, with license terms checked. That matrix is agent 4's responsibility, not an assumption.

## Coordination rules

- **Single-writer contracts**: only agent 1 edits `packages/contracts`; others send change requests. This stops interface drift.
- **One package per agent, one branch/worktree each**; only agent 1 merges into main. Lockfile/config changes route through agent 1 or Ops to avoid races.
- **Mock-first**: every slice must be testable without a camera or Immich. Agent 6 builds the fake webcam (Chromium `--use-file-for-fake-video-capture`), fake Sony provider, and mock Immich immediately after contract freeze.
- **Handoff artifact**: PR + tests + fixture + short runbook + open questions. "Done" means unit/integration tests pass and the relevant real-hardware checklist line is signed off.
- **Agent briefs**: give each AI agent its package, contract, acceptance tests, and fixtures—not the whole repo. Use stronger models for agents 1 and 4 (interface and hardware-recovery reasoning).
- **Decision rights**: Integrator resolves architecture and integration disputes; humans own hardware validation and product decisions (OS/model matrix, Immich album vs external folder, album granularity, LAN exposure, retention).

## Sequence

1. **Day-0 spike (agent 9 + 1):** disposable Immich instance, one real Sony camera, gphoto2 dry run on each target OS. Freeze ADRs, contract v0, fixtures, CI skeleton.
2. **Webcam vertical slice (2 + 3 + 5):** UI → capture → export → real Immich album, plus offline/retry test.
3. **Sony slice (4):** fake provider first, then real hardware; UI consumes capability flags and supports blind-capture review.
4. **Hardening (all):** hotplug, device busy, permission denied, reconnects, duplicates, disk full, TLS/secure-context on LAN, long kiosk sessions.
5. **Release gate (6 + 7 + 8):** hardware checklist per model/OS, pinned Immich version tests, config/troubleshooting docs, privacy/licensing review.

## Scaling the team

| Agents | Structure |
|---|---|
| **1** | One agent builds sequential vertical slices: webcam → capture → Immich album first; Sony UVC mode only, leaving PTP bridge behind the contract for later. Best when requirements are still moving. |
| **2–3** | Integrator + Web (capture+UI) + Export/Immich. Workable only after contract freeze; Sony is deferred or squeezed into one agent. |
| **6** | Recommended default: roster 1–6. |
| **7–8** | Split Export and Immich into separate agents; add Ops/Docs and Security review during hardening. |
| **9–10** | Add Research Scout and Hardware Lab Runner (or Security reviewer)—ephemeral, read-only or non-product-code roles. Don't add two agents writing the same package. |

My pick: **run agent 1 alone for the Day-0 spike and contract freeze, then run agents 1–6 for the build, add 7–8 late, and use 9–10 only as scouts/lab runners.** The real bottleneck is hardware validation—agents can't plug in a Sony camera—so make the hardware smoke script and mock harness first-class deliverables, not an afterthought.