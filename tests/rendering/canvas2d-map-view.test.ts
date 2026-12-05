import { describe, expect, it } from 'vitest';
import { StrategyCamera } from '../../src/rendering/camera';
import { MapView, unwrapMapX } from '../../src/rendering/canvas2d/map-view';

describe('Canvas 2D map projection', () => {
  it('projects the same world point that the camera picks when rotated and tilted', () => {
    const camera = new StrategyCamera();
    camera.configureWorld(1200, 800);
    camera.useOrthographicMap();
    camera.resize(1000, 600);
    camera.distance = 500;
    camera.yaw = 0.83;
    camera.pitch = 1.1;
    camera.update(0);
    const view = new MapView(camera, 1000, 600, { width: 1200, height: 800, overlapX: 0, wrapX: true });
    const [x, y] = view.point(470, 560);
    const picked = camera.groundPoint(x, y);
    expect(picked?.[0]).toBeCloseTo(470, 2);
    expect(picked?.[2]).toBeCloseTo(560, 2);
    expect(view.visible(470, 560)).toBe(true);
    expect(view.visible(470, 900)).toBe(false);
  });

  it('includes the visible map copies at the world seam and keeps regional maps bounded', () => {
    const camera = new StrategyCamera();
    camera.configureWorld(1200, 800);
    camera.useOrthographicMap();
    camera.resize(1200, 600);
    camera.target[0] = 8;
    camera.distance = 500;
    camera.update(0);
    const world = { width: 1200, height: 800, overlapX: 0, wrapX: true };
    expect(new MapView(camera, 1200, 600, world).copies).toEqual([-1200, 0]);
    expect(new MapView(camera, 1200, 600, { ...world, wrapX: false }).copies).toEqual([0]);
    expect(unwrapMapX(1195, 8, 1200, true)).toBe(-5);
    expect(unwrapMapX(1195, 8, 1200, false)).toBe(1195);
  });
});
