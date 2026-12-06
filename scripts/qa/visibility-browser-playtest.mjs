import { mkdir, writeFile } from 'node:fs/promises';
import { launchCheckPage } from './browser.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/perf-harness.html?renderer=canvas2d';
const { browser, page, errors } = await launchCheckPage({ width: 1280, height: 800 });
const cycles = [];
try {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#loading')?.hasAttribute('hidden'), null, { timeout: 60_000 });
  const result = await page.evaluate(() => ({
    failed: !document.querySelector('#loading-error')?.hasAttribute('hidden'),
    message: document.querySelector('#loading-error-message')?.textContent,
  }));
  if (result.failed) throw new Error('Renderer initialization failed: ' + result.message);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    window.__benchmarkHidden = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true, get: () => window.__benchmarkHidden,
    });
  });
  for (let cycle = 0; cycle < 5; cycle++) {
    await page.evaluate(() => {
      window.__ironfrontsRenderer.resetPerformanceSamples();
      window.__benchmarkHidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const hiddenBefore = await page.evaluate(() => ({
      frames: window.__ironfrontsRenderer.getPerformanceSnapshot().sampleCount,
      elapsed: window.__ironfrontsRenderer.unitAnimationTime,
    }));
    await page.waitForTimeout(350);
    const hiddenAfter = await page.evaluate(() => ({
      frames: window.__ironfrontsRenderer.getPerformanceSnapshot().sampleCount,
      elapsed: window.__ironfrontsRenderer.unitAnimationTime,
    }));
    if (hiddenAfter.frames !== hiddenBefore.frames) {
      throw new Error(`Hidden renderer submitted ${hiddenAfter.frames - hiddenBefore.frames} frames`);
    }
    if (hiddenAfter.elapsed !== hiddenBefore.elapsed) {
      throw new Error('Hidden renderer animation time advanced');
    }
    const resumeStartedAt = await page.evaluate(() => {
      window.__benchmarkHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      return performance.now();
    });
    // Software-rendered CI can take more than 300ms to paint the first
    // 3,303-province frame. Wait for a *completed* frame instead of treating
    // slow rendering as a broken visibility listener.
    const resumeStarted = Date.now();
    try {
      // The first requestAnimationFrame timestamp after a visibility change can
      // precede the performance.now() value used to reset previousTime.
      // That produces a legitimate zero-delta frame, especially in software CI.
      // Require a subsequent completed frame with a genuinely advancing clock.
      await page.waitForFunction(
        (priorElapsed) => {
          const renderer = window.__ironfrontsRenderer;
          return renderer.getPerformanceSnapshot().sampleCount >= 2
            && renderer.unitAnimationTime > priorElapsed;
        },
        hiddenAfter.elapsed, { polling: 100, timeout: 20_000 },
      );
    } catch (error) {
      const diagnostic = await page.evaluate(() => ({
        hidden: document.hidden,
        backend: window.__ironfrontsRenderer.backend,
        frames: window.__ironfrontsRenderer.getPerformanceSnapshot().sampleCount,
        elapsed: window.__ironfrontsRenderer.unitAnimationTime,
      }));
      throw new Error('Renderer failed to advance its animation clock after resuming: '
        + JSON.stringify(diagnostic), { cause: error });
    }
    const resumed = await page.evaluate(() => ({
      frames: window.__ironfrontsRenderer.getPerformanceSnapshot().sampleCount,
      elapsed: window.__ironfrontsRenderer.unitAnimationTime,
      observedAt: performance.now(),
    }));
    resumed.resumeLatencyMs = Date.now() - resumeStarted;
    if (resumed.elapsed <= hiddenAfter.elapsed) throw new Error('Renderer animation clock stopped on resume');
    // Software rendering can take several seconds *after* visibility resumes.
    // Animation is supposed to advance during those visible seconds; only the
    // hidden interval must be excluded from the renderer's elapsed clock.
    const visibleSeconds = (resumed.observedAt - resumeStartedAt) / 1_000;
    if (resumed.elapsed - hiddenAfter.elapsed > visibleSeconds + 0.25) {
      throw new Error('Renderer included hidden-tab time in its animation clock: '
        + JSON.stringify({ visibleSeconds, advancedSeconds: resumed.elapsed - hiddenAfter.elapsed }));
    }
    cycles.push({ cycle, hiddenBefore, hiddenAfter, resumed });
  }
  await mkdir('artifacts', { recursive: true });
  await writeFile('artifacts/visibility-browser-playtest.json', JSON.stringify({
    url, backend: await page.evaluate(() => window.__ironfrontsRenderer.backend),
    cycles, errors,
  }, null, 2));
  if (errors.length) throw new Error('Browser errors: ' + errors.join('; '));
  console.log(`Five real-browser hide/resume cycles passed, with 0 hidden renderer frames.`);
} finally {
  await browser.close();
}
