export interface PerformanceScenario {
  name: string;
  sampleCount: number;
  frame: { average: number; median: number; p95: number; p99?: number; maximum?: number };
  mainThread?: { average: number; p95: number };
  gpu?: { average: number; median: number } | null;
  gpuSampleCount?: number;
}
export interface RankingOptions { quick?: boolean; minimumFrames?: number }
export interface RankedScenario {
  name: string; averageFrameMs: number; p95FrameMs: number; averageGpuMs: number | null;
}
export interface LayerCost {
  layer: string; metric: string; estimatedCostMs: number;
}
export const MIN_PROFILING_FRAMES: number;
export function eligibleForRanking(scenario: PerformanceScenario | undefined, options?: RankingOptions): boolean;
export function rankScenarios(scenarios: PerformanceScenario[], options?: RankingOptions): RankedScenario[];
export function estimateLayerCosts(
  scenarios: PerformanceScenario[], baselineName: string, prefix: string, options?: RankingOptions,
): LayerCost[];
