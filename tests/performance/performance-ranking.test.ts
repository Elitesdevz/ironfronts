import { describe, expect, it } from 'vitest';
import { eligibleForRanking, rankScenarios, estimateLayerCosts } from '../../scripts/qa/performance-ranking.mjs';

const scenario = (name: string, samples: number, ms: number, gpuSamples = 0) => ({
  name, sampleCount: samples,
  frame: { average: ms, median: ms, p95: ms, p99: ms, maximum: ms },
  mainThread: { average: ms / 4, median: ms / 4, p95: ms / 4 },
  gpu: gpuSamples ? { average: ms / 2, median: ms / 2 } : null,
  gpuSampleCount: gpuSamples,
  phases: { render: { average: ms / 4, p95: ms / 4 } },
});

describe('browser performance report confidence', () => {
  it('does not rank the two-frame CI smoke data as if it were a performance measurement', () => {
    const baseline = scenario('layer baseline', 2, 16.7);
    const reduced = scenario('without trees', 0, 0);
    expect(eligibleForRanking(baseline)).toBe(false);
    expect(rankScenarios([baseline, reduced])).toEqual([]);
    expect(estimateLayerCosts([baseline, reduced], 'layer baseline', 'without ')).toEqual([]);
  });

  it('never ranks quick mode, even if a quick run happened to collect many frames', () => {
    const normal = scenario('world overview idle', 120, 16.7);
    expect(rankScenarios([normal], { quick: true })).toEqual([]);
    expect(rankScenarios([normal])).toHaveLength(1);
  });

  it('excludes sparse or empty ablations instead of reporting fake zero-frame wins', () => {
    const set = [
      scenario('layer baseline', 80, 16.7),
      scenario('without trees', 0, 0),
      scenario('without buildings', 50, 16.7),
    ];
    expect(estimateLayerCosts(set, 'layer baseline', 'without ')).toEqual([
      { layer: 'buildings', metric: 'frame interval median (vsync-capped, not GPU cost)', estimatedCostMs: 0 },
    ]);
  });

  it('uses GPU median for adequately sampled GPU timings and labels it explicitly', () => {
    const costs = estimateLayerCosts([
      scenario('layer baseline', 80, 16, 20),
      scenario('without buildings', 80, 12, 20),
    ], 'layer baseline', 'without ');
    expect(costs[0].metric).toBe('GPU median');
    expect(costs[0].estimatedCostMs).toBe(2);
  });
});
