import { describe, expect, it, vi } from 'vitest';
import { WorldRenderer } from '../../src/rendering/renderer';

describe('renderer canvas reuse', () => {
  it('configures the new device on a canvas that already has the desired size', () => {
    const canvas = {
      clientWidth: 800, clientHeight: 600, width: 800, height: 600,
    } as HTMLCanvasElement;
    const renderer = new WorldRenderer(canvas, undefined, 'medium');
    const configure = vi.fn();
    const createTexture = vi.fn(() => ({ destroy: vi.fn() }));
    const device = { createTexture };
    Reflect.set(renderer, 'context', { configure });
    Reflect.set(renderer, 'device', device);
    Reflect.set(renderer, 'format', 'bgra8unorm');
    vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 16 });
    try {
      const resize = Reflect.get(renderer, 'resize');
      resize.call(renderer);
      resize.call(renderer);
      expect(configure).toHaveBeenCalledExactlyOnceWith({ device, format: 'bgra8unorm', alphaMode: 'opaque' });
      expect(createTexture).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ size: [800, 600] }));
    } finally { vi.unstubAllGlobals(); }
  });
});
