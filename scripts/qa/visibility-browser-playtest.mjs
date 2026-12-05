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
    await page.evaluate(() => {
      window.__benchmarkHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(300);
    const resumed = await page.evaluate(() => ({
      frames: window.__ironfrontsRenderer.getPerformanceSnapshot().sampleCount,
      elapsed: window.__ironfrontsRenderer.unitAnimationTime,
    }));
    if (resumed.frames < 1) throw new Error('Renderer did not resume after showing the tab');
    if (resumed.elapsed <= hiddenAfter.elapsed) throw new Error('Renderer animation clock stopped on resume');
    if (resumed.elapsed - hiddenAfter.elapsed > 0.6) {
      throw new Error('Renderer animation jumped forward when a hidden tab resumed');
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
