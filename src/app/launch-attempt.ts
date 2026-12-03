import type { WorldRenderer } from '../renderer';

/** Owns resources for one attempt, including anything that arrives after cancellation. */
export class CampaignLaunch {
  private readonly controller = new AbortController();
  private readonly disposers: Array<() => void> = [];
  renderer?: WorldRenderer;

  get signal(): AbortSignal { return this.controller.signal; }

  onDispose(dispose: () => void): void {
    if (this.signal.aborted) this.release(dispose);
    else this.disposers.push(dispose);
  }

  dispose(): void {
    if (this.signal.aborted) return;
    this.controller.abort();
    for (const dispose of this.disposers.splice(0).reverse()) this.release(dispose);
    this.renderer = undefined;
  }

  async waitFor<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort: (() => void) | undefined;
    try {
      const result = await Promise.race([work, new Promise<never>((_, reject) => {
        abort = () => reject(this.signal.reason);
        if (this.signal.aborted) { abort(); return; }
        this.signal.addEventListener('abort', abort, { once: true });
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1_000)}s.`)), ms);
      })]);
      this.signal.throwIfAborted();
      return result;
    } finally {
      clearTimeout(timer);
      if (abort) this.signal.removeEventListener('abort', abort);
    }
  }

  private release(dispose: () => void): void {
    try { dispose(); } catch (error) { console.warn('[launch] disposer failed', error); }
  }
}
