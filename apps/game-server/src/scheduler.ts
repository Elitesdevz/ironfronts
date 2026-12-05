import { MAX_SIMULATION_STEP_SECONDS } from '@ironfronts/game-core';
import type { MovementWallInterval } from '../../../src/game/movement/delay';

/** Retains elapsed simulation debt while limiting each callback's work.
 * At 1x it dispatches the live wall-clock delta. Extreme fast-forward is
 * chunked into bounded game-time slices instead of millions of 100ms steps. */
export class SimulationScheduler {
  private previousMs: number;
  private debtSeconds = 0;
  private wallDebtMs = 0;
  private debtStartMs = 0;
  constructor(
    private readonly step: (hours: number, wallInterval: MovementWallInterval) => void,
    private readonly now: () => number = () => performance.timeOrigin + performance.now(),
    // One bounded integration slice per timer turn keeps the HTTP/WebSocket
    // event loop responsive under extreme fast-forward. Any remainder stays
    // as debt and is processed by later turns instead of monopolising Node.
    private readonly maxStepsPerPump = 1,
  ) { this.previousMs = now(); }

  pump(speed: number): number {
    const now = this.now();
    const elapsed = Math.max(0, now - this.previousMs);
    if (speed > 0) {
      if (this.debtSeconds <= 1e-9) {
        this.debtStartMs = this.previousMs;
        this.wallDebtMs = 0;
      }
      this.debtSeconds += elapsed / 1_000 * speed;
      this.wallDebtMs += elapsed;
    }
    this.previousMs = now;
    let steps = 0;
    while (this.debtSeconds > 1e-9 && steps < this.maxStepsPerPump) {
      const seconds = Math.min(this.debtSeconds, MAX_SIMULATION_STEP_SECONDS);
      const startEpochMs = this.debtStartMs;
      const wallStepMs = this.wallDebtMs * (seconds / this.debtSeconds);
      this.debtStartMs += wallStepMs;
      this.wallDebtMs -= wallStepMs;
      this.step(seconds / 3_600, { startEpochMs, endEpochMs: this.debtStartMs });
      this.debtSeconds = Math.max(0, this.debtSeconds - seconds);
      steps++;
    }
    return steps;
  }

  get pendingSeconds(): number { return this.debtSeconds; }
  rescaleDebt(speedRatio: number): void { this.debtSeconds *= speedRatio; }
}
