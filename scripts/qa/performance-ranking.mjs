/** A two-frame CI smoke test cannot establish meaningful FPS/layer rankings. */
export const MIN_PROFILING_FRAMES = 30;
const MIN_GPU_SAMPLES = 10;

export function eligibleForRanking(scenario, { quick = false, minimumFrames = MIN_PROFILING_FRAMES } = {}) {
  return !quick && Boolean(scenario) && scenario.sampleCount >= Math.max(MIN_PROFILING_FRAMES, minimumFrames);
}

export function rankScenarios(scenarios, options = {}) {
  return scenarios.filter((s) => eligibleForRanking(s, options))
    .filter((s) => !s.name.includes('without ') && !s.name.includes('layer baseline'))
    .sort((a, b) => b.frame.p95 - a.frame.p95)
    .map((s) => ({ name: s.name, averageFrameMs: s.frame.average,
      p95FrameMs: s.frame.p95, averageGpuMs: s.gpu?.average ?? null }));
}

export function estimateLayerCosts(scenarios, baselineName, prefix, options = {}) {
  const baseline = scenarios.find((s) => s.name === baselineName);
  if (!eligibleForRanking(baseline, options)) return [];
  return scenarios.filter((s) => s.name.startsWith(prefix) && eligibleForRanking(s, options))
    .map((scenario) => {
      const useGpu = baseline.gpu && scenario.gpu
        && baseline.gpuSampleCount >= MIN_GPU_SAMPLES && scenario.gpuSampleCount >= MIN_GPU_SAMPLES;
      const metric = useGpu ? 'GPU median' : 'frame interval median (vsync-capped, not GPU cost)';
      const before = useGpu ? baseline.gpu.median : baseline.frame.median;
      const after = useGpu ? scenario.gpu.median : scenario.frame.median;
      return { layer: scenario.name.replace(prefix, ''), metric, estimatedCostMs: before - after };
    }).sort((a, b) => b.estimatedCostMs - a.estimatedCostMs);
}
