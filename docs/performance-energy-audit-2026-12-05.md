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

## Deeper findings: root causes, not just GPU quality

### 1. GPU adapter selection on laptops

`src/rendering/gpu-device.ts` previously forced `powerPreference: 'high-performance'`
on **every** quality level. For dual-GPU laptops, this may activate a discrete GPU
unnecessarily. The WebGPU specification warns that requesting high performance can
significantly decrease battery life on portable devices.

- Low/Medium now request `'low-power'`.
- High uses the browser/operating system default, with no explicit high-power hint.
- Ultra retains `'high-performance'` for users actively selecting maximum detail.
- This is an adapter selection **hint**, not a guarantee or an FPS measurement.
- The adapter is chosen at campaign launch; changing quality without reloading does
  not migrate an already-created WebGPU device.

Sources:
- [MDN GPU.requestAdapter powerPreference](https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter)
- [WebGPU Candidate Recommendation, adapter selection](https://www.w3.org/TR/2026/CRD-webgpu-20261116/)

### 2. Frame limiter timing: reproducible dropped frames

Previously the cap skipped a frame when `currentRafTimestamp - lastRenderedTimestamp
< 1000 / fpsCap`. On non-divisor refresh rates, that prevents fractional cadence
accumulation; at 144 Hz, a 60 FPS cap becomes 48 FPS. With floating-point timestamp
jitter, an exact 60 Hz frame can miss the 16.666…ms threshold and be skipped.

The new `FramePacer` advances an absolute deadline and correctly alternates
display intervals. Deterministic simulated 4-second results at a requested
60 FPS: old 144 Hz = 48 FPS, old 120 Hz ≈ 41 FPS, new = 60 FPS;
60/75/90/120/144/165/240 Hz and 30 FPS battery cap have regression coverage.

Source: [MDN requestAnimationFrame timing and display refresh rates](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)

### 3. Client network updates cloned the entire world

`src/client/replica-store.ts` called `structuredClone(state)` for every delta.
A single army moved, clock update or trade could repeatedly copy full province,
economy, building and army maps. Structural sharing now copies only the root and
changed dictionaries; immutable input snapshots remain intact. Unchanged
ownership tables retain their identity, allowing `session-presentation.ts` to
skip full province scans on unrelated deltas.

**Synthetic GitHub CI benchmark**, using 3,303 provinces and 200 armies
(`tests/performance/replica-benchmark.mjs`, 120 repetitions):

| Implementation | Median CPU time per delta |
| --- | ---: |
| Former whole-state clone | 7.522272 ms |
| Incremental structural sharing | 0.000949 ms |

These numbers are for a deliberately narrow in-memory operation, not a
whole-game speedup and not battery watts. The improvement is useful when
multiplayer deltas are frequent and the world snapshot is large.

### 4. Server per-player projection comparison

`apps/game-server/src/projection-delta.ts` originally JSON-serialized every
primitive comparison twice, including thousands of unchanged numeric province
owners for each connected player. A constant-time identity check now skips
serialization for equal primitive values; non-identical objects still use the
prior JSON fallback. Regression coverage verifies a 3,303-province projection
does not serialize identical numeric fields, and changed ownership still
produces a valid delta.

### 5. Genuine browser playtest

The Playwright harness at `perf-harness.html` loads the real renderer and
generated world assets without any production credentials. It drives overview,
urban, rain, continuous pan/orbit, zoom and layer ablations in headless Chromium;
records frame median/p95/p99, CPU timing, GPU timestamp queries when supported,
draw calls, long tasks and JS heap where exposed. A companion script tests
five hidden/visible transitions.

CI browser timings reflect the Linux runner and possibly software graphics.
They cannot establish laptop power savings; repeat the same scenes on Windows
with fixed screen brightness, graphics preference, browser/driver and session.
The original menu photo and transform-based scroll transition remain intact.

Sources:
- [Web.dev rendering performance](https://web.dev/articles/rendering-performance/)
- [Chrome high-performance animations](https://web.dev/articles/animations-guide)
- [MDN Page Visibility background policies](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)

## Repeatable Windows 11 laptop battery test (actual energy, not CI proxies)

1. Use the same browser, graphics driver, window size, display brightness,
   battery power mode, Wi-Fi and campaign scene for each run. Keep the laptop
   **unplugged**, begin each session at a comparable battery level, and close
   unrelated programs/background downloads.
2. Run the same view for **15 minutes** in each setting: High/60 FPS, High/30 FPS,
   Medium/60 FPS, and Ultra/60 FPS. Repeat on the same scenario with idle camera,
   dense urban close-up, and continuous camera movement. Note GPU 0 / GPU 1
   activity in Windows Task Manager (Performance tab) to detect a dedicated GPU.
3. Windows 11 Settings → System → Power & battery → Battery usage gives
   an app-level view where available; for broader battery history and capacity,
   run `powercfg /batteryreport` in Command Prompt and open the generated HTML.
   This report is **not** an instantaneous per-app watt meter, so interpret it
   alongside the controlled test and browser performance trace.
4. In Chrome open DevTools → Performance. Record the same 30–60-second segment
   of each scene, and compare CPU main-thread flamecharts, dropped FPS frames,
   long tasks and GPU activity. DevTools → Performance monitor provides live
   CPU usage, JS heap, DOM node count and layouts/second.
5. For measured battery comparisons use consistent `%/hour` or remaining
   energy `Wh` when available. Derive a power estimate only if battery-energy
   changes are actually recorded (`W = ΔWh / Δhours`). Do not infer watts
   from headless runner FPS or a device's nominal battery capacity.

Reference documentation:
- [Microsoft: Caring for your battery in Windows (powercfg battery report)](https://support.microsoft.com/en-us/windows/experience/power-battery/caring-for-your-battery-in-windows)
- [Chrome DevTools: Analyze runtime performance](https://developer.chrome.com/docs/devtools/performance)
- [Chrome DevTools: Performance monitor](https://developer.chrome.com/docs/devtools/performance-monitor)

## Benchmark validity: prevent false GPU bottleneck rankings

An earlier GitHub Actions artifact (`performance-report.json`, December 5, run 47560759979) ran headless Chromium with a software/virtual GPU. It recorded **zero frame samples** for several scenes, 2–3 frames for others and no GPU timestamp samples. Some p95 values exceeded two seconds while main-thread work was typically much smaller. That result cannot identify which rendering layer consumes the most laptop power; it primarily exposes slow scheduling/graphics virtualization in CI.

The browser benchmark is therefore divided into two distinct uses:

- **CI smoke / playtest:** short scenes and a minimum of two completed render frames verify that the map loads, responds to pan/zoom and preserves the visibility lifecycle; the report explicitly **does not rank** GPU or per-layer costs.
- **Performance profiling:** normal-length scenes with **at least 30 completed frames each** can produce tentative frame-time rankings. GPU layer cost is identified as a GPU median only when both baseline and variant have at least 10 GPU timestamp readings; otherwise comparisons are labeled as vsync-limited frame intervals, not GPU compute cost.
- Scenes with zero/insufficient frames are shown as **insufficient**, never falsely interpreted as 0 ms / infinitely fast.
- For trustworthy GPU/battery comparisons, repeat each baseline/ablation several times on the **same real laptop** and examine the actual GPU Activity track in Chrome DevTools. Thermal state, battery mode, GPU adapter and FPS cap must match.

Chrome's performance guidance recommends reading the CPU main-thread flamechart, FPS and GPU tracks together rather than inferring the cause of lag from a single frame-time statistic. [Chrome Performance panel](https://developer.chrome.com/docs/devtools/performance), [Chrome GPU performance reference](https://developer.chrome.com/docs/devtools/performance/reference).

### Browser scheduling caveat

The [MDN Page Visibility API documentation](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) confirms that browsers often throttle background timers and pause requestAnimationFrame, but pages using WebSockets or playing audio can be exempt from some throttling. Explicitly avoiding HUD/renderer work therefore remains useful even when the browser already throttles it. The game intentionally keeps its networking and background soundtrack active.

### Menu scroll design kept

[web.dev's high-performance CSS animation guide](https://web.dev/articles/animations-guide) supports animating `transform` and `opacity` instead of properties that trigger layout/paint, and warns against holding large layers with unnecessary permanent `will-change`. The current 420 ms desk-pan is already transform-based. Keep the visual animation and investigate its frame trace only if it actually produces long paint/raster events; the 2.98 MB compressed JPEG size alone is not proof of continuous GPU drain.
