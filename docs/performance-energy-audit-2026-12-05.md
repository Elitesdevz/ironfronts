# Ironfronts rendering, lag and energy audit (2026-12-05)

## Scope and evidence

This is a **source-level hotspot analysis** of the game client plus focused regression coverage, not an on-device power-meter result. No wattage, battery-life percentage, or frame-time ranking can be asserted without profiling the target hardware under repeatable scenarios. The repository already contains `scripts/qa/performance-check.mjs`, which measures CPU phases, GPU timings when supported, p95/p99 frame times, draw calls, long tasks and selective layer disabling.

## Priority suspects, ordered by expected impact (not measured watts)

| Priority | Candidate | Evidence in source | Action / status |
| --- | --- | --- | --- |
| 1 | Continuous world rendering while visible | `WorldRenderer.frame` submits the WebGPU/Canvas 2D world every displayed frame, including static-camera intervals. Terrain, ocean, country shading, props and weather are composited. | Keep smooth animation. Existing 60 FPS default cap and quality presets remain untouched; use the built-in layer-ablation benchmark before making visual tradeoffs. |
| 2 | Dense scene raster/instance work | The High preset has budgets of 40,000 tree and 26,000 building instances; Ultra has 120,000 and 90,000, plus a 1.35x linear render scale (**~1.82x as many pixels** as High). Crowded cities and rain plausibly have higher GPU cost. | Leave quality and GPU settings unchanged. Existing performance check measures urban, rain, orbit, overview and per-layer cost. |
| 3 | Background-tab wakeups and stale UI work | Hidden tab originally still scheduled `requestAnimationFrame`; the clock timer refreshed every 250ms and HUD/markers every 400ms, plus network-change presentation work. | **Fixed:** no queued frame callbacks while hidden; presentation timers skip hidden work; catch up immediately on return. Network replica and live game session remain active. |
| 4 | GPU buffer writes with zero combat effects | `ArmyOverlays.setCombatEffects` previously wrote a fresh `Uint32Array` and GPU param buffer **each render frame**, even when `count === 0`. | **Fixed:** do nothing for repeated zero-count frames; send the zero count once after effects expire. |
| 5 | Forced layout reads each frame | `WorldRenderer.frame` called `resize()` per frame, which read `canvas.clientWidth/clientHeight`. | **Fixed:** rely on the already-attached `ResizeObserver` and explicit initial / graphics-setting / device-switch resize paths. |
| 6 | Background soundtrack stays active | `AudioManager.installLifecycle` deliberately keeps the Web Audio context running when the page is hidden, so soundtrack playback continues. A live WebSocket heartbeat also continues to preserve multiplayer connectivity. | **Unchanged intentionally**: stopping background music would be a behavior change. Muting/pausing audio is an opt-in energy tradeoff, not a graphics fix. |
| 7 | Menu background zoom/pan | `public/menu/login/command-desk.jpg` is approximately 2.98 MB on disk; the CSS uses a 420ms transform only when switching screens, without a permanent `will-change` or perpetual animation. | No quality reduction or image replacement. The image is **not** a continuous render loop; existing menu pan is preserved. |

## Safety and verification

- The performance changes only affect presentation scheduling and redundant work; **simulation, server ticks, saved data, game balance, render quality and frame rate cap settings are unchanged**.
- Regression tests cover hidden-tab cancellation and exactly-once resume, on-show presentation refresh, zero-count combat GPU uploads and canvas resizing on actual size/settings changes.
- The combined release PR includes the prior multiplayer, Settings and dependency-security fixes.
- Browser/GPU benchmark numbers should be collected with `npm run performance-check` against a running local campaign, and compared on the **same machine** and scenario. For actual battery measurements, use Windows Battery usage / Task Manager power usage or a hardware power meter; headless CI FPS does not equal battery draw.
- A reduced frequency of rendering callbacks/writes is a **resource-work reduction**, not proof of a specific energy saving on a particular GPU.
