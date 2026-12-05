import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchCheckPage } from './browser.mjs';
import { writeJsonReport, writeTextReport } from './reports.mjs';
import { rankScenarios, estimateLayerCosts, eligibleForRanking, MIN_PROFILING_FRAMES } from './performance-ranking.mjs';

const outputDirectory = fileURLToPath(new URL('../../artifacts/', import.meta.url));
const scenarioDuration = Number(process.env.IRONFRONTS_BENCHMARK_MS ?? 2_200);
const warmupDuration = Number(process.env.IRONFRONTS_BENCHMARK_WARMUP_MS ?? 600);
const quick = process.env.IRONFRONTS_BENCHMARK_QUICK === 'true';
const minimumFrameSamples = Number(process.env.IRONFRONTS_MIN_FRAME_SAMPLES ?? 2);
const frameSampleTimeoutMs = Number(process.env.IRONFRONTS_FRAME_SAMPLE_TIMEOUT_MS ?? 15_000);
const quickScenes = new Set([
  'world overview idle', 'dense urban close idle', 'dense urban rain idle',
  'Europe regional idle', 'continuous pan', 'zoom in and out',
  'layer baseline', 'without trees', 'without country labels', 'without terrain surface',
  'overview layer baseline', 'overview without country labels',
]);
const targetUrl = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');

await mkdir(outputDirectory, { recursive: true });
const { browser, page, errors, headless } = await launchCheckPage();
await page.addInitScript(() => {
  window.__ironfrontsLongTasks = [];
  if ('PerformanceObserver' in window) {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__ironfrontsLongTasks.push(entry.duration);
      });
      observer.observe({ type: 'longtask', buffered: true });
    } catch { /* Long-task timing is optional. */ }
  }
});

await page.goto(targetUrl.href, { waitUntil: 'networkidle' });
await page.waitForFunction(() => document.querySelector('#loading')?.hasAttribute('hidden')
  || document.querySelector('#loading-error:not([hidden])') !== null, null, { timeout: 30_000 });
const launchFailed = await page.locator('#loading-error').isVisible();
if (launchFailed) {
  errors.push(`Renderer launch failed: ${await page.locator('#loading-error-message').textContent()}`);
} else {
  await page.waitForFunction(() => Boolean(window.__ironfrontsRenderer?.getPerformanceSnapshot));
}

const system = await page.evaluate(() => {
  const memory = performance.memory;
  const canvas = document.querySelector('#world');
  return {
    userAgent: navigator.userAgent,
    backend: window.__ironfrontsRenderer?.backend ?? 'unknown',
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    deviceMemoryGB: navigator.deviceMemory ?? null,
    devicePixelRatio: window.devicePixelRatio,
    viewport: [window.innerWidth, window.innerHeight],
    renderResolution: canvas ? [canvas.width, canvas.height] : null,
    jsHeapLimitBytes: memory?.jsHeapSizeLimit ?? null,
  };
});

const manifest = launchFailed ? null : await page.evaluate(() => fetch('/world/world.json').then((response) => response.json()));
const scenarios = [];

async function setAllLayers(overrides = {}) {
  await page.evaluate((options) => {
    const renderer = window.__ironfrontsRenderer;
    renderer.setPropsVisible(options.props ?? true);
    renderer.setRoadsVisible(options.roads ?? true);
    renderer.setHiddenConnectionsVisible(options.hiddenLinks ?? true);
    renderer.setWaterwaysVisible(options.waterways ?? true);
    renderer.setBordersVisible(options.borders ?? true);
    renderer.setCountryOverlayVisible(options.countries ?? true);
    renderer.setPerformanceLayerVisibility({
      terrain: options.terrain ?? true,
      ocean: options.ocean ?? true,
      trees: options.trees ?? true,
      buildings: options.buildings ?? true,
      roadFurniture: options.roadFurniture ?? true,
      countryTint: options.countryTint ?? true,
      countryBorders: options.countryBorders ?? true,
      countryLabels: options.countryLabels ?? true,
    });
  }, overrides);
}

async function focus(point, distance, yaw = -0.48, pitch = 0.82) {
  await page.evaluate(({ point, distance, yaw, pitch }) => {
    window.__ironfrontsRenderer.focus(point[0], point[1], distance, yaw, pitch);
  }, { point, distance, yaw, pitch });
}

async function measure(name, prepare, exercise, duration = scenarioDuration) {
  if (quick && !quickScenes.has(name)) return;
  // Emit each scenario before running it: a very slow software renderer must
  // be diagnosable even if a single scene exhausts the browser job timeout.
  console.log(`[performance] starting ${name}`);
  await prepare();
  await page.waitForTimeout(warmupDuration);
  await page.evaluate(() => {
    window.__ironfrontsLongTasks.length = 0;
    window.__ironfrontsRenderer.resetPerformanceSamples();
  });
  const heapBefore = await readHeap();
  const started = Date.now();
  await exercise(duration);
  const remaining = duration - (Date.now() - started);
  if (remaining > 0) await page.waitForTimeout(remaining);
  // A headless software renderer can deliver frames seconds apart. A 850ms
  // measurement window then collects ZERO samples and falsely reports 0ms
  // frame time. Never interpret an empty or single-frame window as performance.
  try {
    await page.waitForFunction(
      (minimum) => window.__ironfrontsRenderer.getPerformanceSnapshot().sampleCount >= minimum,
      minimumFrameSamples, { polling: 150, timeout: frameSampleTimeoutMs },
    );
  } catch {
    // Record a real diagnostic in the report below, rather than fabricating FPS.
  }
  const result = await page.evaluate(() => ({
    timing: window.__ironfrontsRenderer.getPerformanceSnapshot(),
    longTasks: [...window.__ironfrontsLongTasks],
  }));
  const heapAfter = await readHeap();
  if (result.timing.sampleCount < minimumFrameSamples) {
    errors.push(`Insufficient rendered samples for ${name}: ${result.timing.sampleCount} / ${minimumFrameSamples}`);
  }
  console.log(`[performance] completed ${name}: ${result.timing.sampleCount} samples, frame p95 ${result.timing.frame.p95.toFixed(2)} ms, CPU p95 ${result.timing.mainThread.p95.toFixed(2)} ms`);
  scenarios.push({
    name,
    ...result.timing,
    longTasks: {
      count: result.longTasks.length,
      totalMs: sum(result.longTasks),
      maximumMs: Math.max(0, ...result.longTasks),
    },
    heap: heapBefore == null || heapAfter == null ? null : {
      beforeBytes: heapBefore,
      afterBytes: heapAfter,
      deltaBytes: heapAfter - heapBefore,
    },
  });
}

async function readHeap() {
  return page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
}

const idle = async (duration) => page.waitForTimeout(duration);

if (!launchFailed && manifest) {
  await measure('world overview idle', async () => {
    await setAllLayers();
    await focus([manifest.world.width * 0.5, manifest.world.height * 0.5], manifest.world.width * 0.66, 0, 0.78);
  }, idle);

  await measure('dense urban close idle', async () => {
    await setAllLayers();
    await page.evaluate(() => window.__ironfrontsRenderer.setRainEnabled(false));
    await focus(manifest.showcases.urban, 360);
  }, idle);

  await measure('dense urban rain idle', async () => {
    await setAllLayers();
    await page.evaluate(() => window.__ironfrontsRenderer.setRainEnabled(true));
    await focus(manifest.showcases.urban, 360);
    await page.waitForTimeout(1_600);
  }, idle);
  await page.evaluate(() => window.__ironfrontsRenderer.setRainEnabled(false));

  await measure('Europe regional idle', async () => {
    await setAllLayers();
    await focus(manifest.showcases.europe, 620);
  }, idle);

  await measure('continuous pan', async () => {
    await setAllLayers();
    await focus(manifest.showcases.europe, 760);
  }, async (duration) => {
    const startX = 960;
    const startY = 560;
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'left' });
    const steps = quick ? 12 : 90;
    for (let step = 0; step <= steps; step += 1) {
      const progress = step / steps;
      await page.mouse.move(startX - 520 * progress, startY + Math.sin(progress * Math.PI * 4) * 90);
      await page.waitForTimeout(duration / steps);
    }
    await page.mouse.up({ button: 'left' });
  });

  await measure('continuous orbit', async () => {
    await setAllLayers();
    await focus(manifest.showcases.mountain, 520);
  }, async (duration) => {
    const startX = 820;
    const startY = 520;
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'right' });
    const steps = quick ? 12 : 90;
    for (let step = 0; step <= steps; step += 1) {
      const progress = step / steps;
      await page.mouse.move(startX + 620 * progress, startY + Math.sin(progress * Math.PI * 2) * 130);
      await page.waitForTimeout(duration / steps);
    }
    await page.mouse.up({ button: 'right' });
  });

  await measure('zoom in and out', async () => {
    await setAllLayers();
    await focus(manifest.showcases.europe, 3_200);
    await page.mouse.move(800, 520);
  }, async (duration) => {
    const steps = quick ? 8 : 32;
    for (let step = 0; step < steps; step += 1) {
      await page.mouse.wheel(0, step < steps / 2 ? -260 : 260);
      await page.waitForTimeout(duration / steps);
    }
  });

  const ablations = [
    ['layer baseline', {}],
    ['without props', { props: false }],
    ['without trees', { trees: false }],
    ['without buildings', { buildings: false }],
    ['without road furniture', { roadFurniture: false }],
    ['without roads', { roads: false, hiddenLinks: false }],
    ['without waterways', { waterways: false }],
    ['without country labels', { countryLabels: false }],
    ['without country borders', { countryBorders: false }],
    ['without country tint', { countryTint: false }],
    ['without politics', { countries: false }],
    ['without terrain surface', { terrain: false }],
    ['without ocean surface', { ocean: false }],
  ];
  for (const [name, layers] of ablations) {
    await measure(name, async () => {
      await setAllLayers(layers);
      await focus(manifest.showcases.europe, 620);
      await page.dispatchEvent('#world', 'pointerleave');
    }, idle);
  }
  for (const [name, layers] of [
    ['overview layer baseline', {}],
    ['overview without country labels', { countryLabels: false }],
    ['overview without country borders', { countryBorders: false }],
    ['overview without country tint', { countryTint: false }],
    ['overview without politics', { countries: false }],
  ]) {
    await measure(name, async () => {
      await setAllLayers(layers);
      await focus([manifest.world.width * 0.5, manifest.world.height * 0.5], manifest.world.width * 0.66, 0, 0.78);
      await page.dispatchEvent('#world', 'pointerleave');
    }, idle);
  }
  await setAllLayers();
}

const rankingOptions = { quick, minimumFrames: MIN_PROFILING_FRAMES };
const worstScenarios = rankScenarios(scenarios, rankingOptions);
const cpuHotspots = scenarios
  .filter((scenario) => eligibleForRanking(scenario, rankingOptions))
  .flatMap((scenario) => Object.entries(scenario.phases).map(([phase, timing]) => ({
    scenario: scenario.name, phase, averageMs: timing.average, p95Ms: timing.p95,
  }))).sort((a, b) => b.p95Ms - a.p95Ms).slice(0, 8);
const layerCosts = estimateLayerCosts(scenarios, 'layer baseline', 'without ', rankingOptions);
const overviewLayerCosts = estimateLayerCosts(scenarios, 'overview layer baseline', 'overview without ', rankingOptions);
const insufficientScenarios = scenarios.filter((scenario) => !eligibleForRanking(scenario, rankingOptions))
  .map(({ name, sampleCount }) => ({ name, sampleCount, needed: MIN_PROFILING_FRAMES }));
const report = {
  generatedAt: new Date().toISOString(),
  url: targetUrl.href,
  headless,
  scenarioDuration,
  warmupDuration,
  quick,
  minimumFrameSamples,
  system,
  summary: { worstScenarios, cpuHotspots, layerCosts, overviewLayerCosts, insufficientScenarios },
  scenarios,
  errors,
};
await writeJsonReport(outputDirectory, 'performance-report.json', report);
await writeTextReport(outputDirectory, 'performance-report.md', renderMarkdown(report));
console.log(renderConsoleSummary(report));
await browser.close();
if (launchFailed || errors.length) process.exitCode = 1;

function renderConsoleSummary(report) {
  const lines = ['Ironfronts performance check', '',
    report.quick ? 'Smoke test only: no performance rankings from short CI sample windows.' :
      `Rankings require at least ${MIN_PROFILING_FRAMES} frames per scene.`];
  for (const scenario of report.summary.worstScenarios) {
    lines.push(`${scenario.name.padEnd(26)} avg ${scenario.averageFrameMs.toFixed(2)} ms  p95 ${scenario.p95FrameMs.toFixed(2)} ms${scenario.averageGpuMs == null ? '' : `  GPU ${scenario.averageGpuMs.toFixed(2)} ms`}`);
  }
  if (report.summary.insufficientScenarios.length) lines.push('',
    `Not ranked: ${report.summary.insufficientScenarios.map((s) => `${s.name} (${s.sampleCount} frames)`).join(', ')}`);
  lines.push('', 'Main-thread hotspots:');
  for (const hotspot of report.summary.cpuHotspots.slice(0, 5)) {
    lines.push(`${hotspot.phase.padEnd(10)} p95 ${hotspot.p95Ms.toFixed(2)} ms  ${hotspot.scenario}`);
  }
  lines.push('', 'Estimated layer cost:');
  for (const layer of report.summary.layerCosts) lines.push(`${layer.layer.padEnd(12)} ${layer.estimatedCostMs.toFixed(2)} ms (${layer.metric})`);
  lines.push('', 'Overview country-layer cost:');
  for (const layer of report.summary.overviewLayerCosts) lines.push(`${layer.layer.padEnd(15)} ${layer.estimatedCostMs.toFixed(2)} ms (${layer.metric})`);
  if (report.errors.length) lines.push('', ...report.errors);
  return lines.join('\n');
}

function renderMarkdown(report) {
  const lines = [
    '# Ironfronts performance report',
    '',
    `Generated: ${report.generatedAt}`,
    '',
    `Viewport: ${report.system.viewport?.join('x')} CSS pixels; render target: ${report.system.renderResolution?.join('x')}.`,
    '',
    `Renderer backend: ${report.system.backend}. This run uses the CI/browser GPU; power measurements are not available.`,
    '',
    `CI quick scenarios: ${report.quick}; required complete frames per scene: ${report.minimumFrameSamples}.`,
    '',
    '## Most demanding scenarios',
    '',
    report.quick ? 'CI smoke mode: ranking disabled; these runs verify behavior, not comparative performance.' :
      `A ranking needs at least ${MIN_PROFILING_FRAMES} completed frames per scenario.`,
    '',
    '| Scenario | Average frame | P95 frame | Average GPU |',
    '| --- | ---: | ---: | ---: |',
    ...report.summary.worstScenarios.map((item) => `| ${item.name} | ${item.averageFrameMs.toFixed(2)} ms | ${item.p95FrameMs.toFixed(2)} ms | ${item.averageGpuMs == null ? 'unavailable' : `${item.averageGpuMs.toFixed(2)} ms`} |`),
    '',
    '## Excluded from rankings',
    '',
    ...report.summary.insufficientScenarios.map((item) => `- ${item.name}: ${item.sampleCount} frames (${item.needed} needed for profiling)`),
    '',
    '## Main-thread hotspots',
    '',
    '| Scenario | Phase | Average | P95 |',
    '| --- | --- | ---: | ---: |',
    ...report.summary.cpuHotspots.map((item) => `| ${item.scenario} | ${item.phase} | ${item.averageMs.toFixed(2)} ms | ${item.p95Ms.toFixed(2)} ms |`),
    '',
    '## Estimated layer cost',
    '',
    'A positive value is the measured time saved when that layer was disabled. Small negative values are normal measurement noise.',
    '',
    '| Layer | Estimated cost | Metric |',
    '| --- | ---: | --- |',
    ...report.summary.layerCosts.map((item) => `| ${item.layer} | ${item.estimatedCostMs.toFixed(2)} ms | ${item.metric} |`),
    '',
    '## Overview country-layer cost',
    '',
    '| Layer | Estimated cost | Metric |',
    '| --- | ---: | --- |',
    ...report.summary.overviewLayerCosts.map((item) => `| ${item.layer} | ${item.estimatedCostMs.toFixed(2)} ms | ${item.metric} |`),
    '',
    '## All scenarios',
    '',
    '| Scenario | Samples | Average | P95 | P99 | CPU | GPU | Draws | Triangles | Long tasks |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...report.scenarios.map((item) => `| ${item.name} | ${item.sampleCount} | ${item.sampleCount ? item.frame.average.toFixed(2) : 'insufficient'} | ${item.sampleCount ? item.frame.p95.toFixed(2) : 'insufficient'} | ${item.sampleCount ? item.frame.p99.toFixed(2) : 'insufficient'} | ${item.sampleCount ? item.mainThread.average.toFixed(2) : 'insufficient'} | ${item.gpu ? item.gpu.average.toFixed(2) : '—'} | ${item.workload.drawCalls} | ${item.workload.triangles.toLocaleString('en')} | ${item.longTasks.count} |`),
    '',
    report.errors.length ? `Errors: ${report.errors.join('; ')}` : 'No browser or renderer errors were captured.',
    '',
  ];
  return lines.join('\n');
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
