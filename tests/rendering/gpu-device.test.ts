import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestWebGpuDevice } from '../../src/rendering/gpu-device';

afterEach(() => vi.useRealTimers());

describe('WebGPU device negotiation', () => {
  it('uses the default adapter when a high-performance adapter is unavailable', async () => {
    const device = {};
    const requestDevice = vi.fn().mockResolvedValue(device);
    const requestAdapter = vi.fn().mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ features: new Set(), requestDevice });
    await expect(requestWebGpuDevice({ requestAdapter } as unknown as GPU)).resolves.toBe(device);
    expect(requestAdapter).toHaveBeenNthCalledWith(1, { powerPreference: 'high-performance' });
    expect(requestAdapter).toHaveBeenNthCalledWith(2);
  });

  it('retries without optional timing support when the timing device request fails', async () => {
    const device = {};
    const requestDevice = vi.fn().mockRejectedValueOnce(new Error('unsupported feature')).mockResolvedValueOnce(device);
    const gpu = {
      requestAdapter: async () => ({ features: new Set(['timestamp-query']), requestDevice }),
    } as unknown as GPU;
    await expect(requestWebGpuDevice(gpu)).resolves.toBe(device);
    expect(requestDevice).toHaveBeenNthCalledWith(1, { requiredFeatures: ['timestamp-query'] });
    expect(requestDevice).toHaveBeenNthCalledWith(2);
  });

  it('bounds startup time and destroys a device that arrives after the timeout', async () => {
    vi.useFakeTimers();
    const device = { destroy: vi.fn() };
    let finish!: (value: typeof device) => void;
    const gpu = {
      requestAdapter: async () => ({
        features: new Set(),
        requestDevice: () => new Promise<typeof device>((resolve) => { finish = resolve; }),
      }),
    } as unknown as GPU;
    const failed = expect(requestWebGpuDevice(gpu)).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(4_000);
    await failed;
    finish(device);
    await Promise.resolve();
    expect(device.destroy).toHaveBeenCalledOnce();
  });
});
