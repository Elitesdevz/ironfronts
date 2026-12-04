import { describe, expect, it } from 'vitest';
import { buildHarborRoadMesh, collectMapNavigation } from '../../src/graphics/map-navigation';

const world = { width: 100, height: 100, wrapX: true };

describe('map reference geometry', () => {
  it('follows existing land edges from a province center to the sea network', () => {
    const connections = Float32Array.from([
      10, 10, 20, 10, 1, 0, 0, 0,
      20, 10, 20, 20, 1, 0, 0, 0,
      20, 20, 30, 20, 0, 0, 0, 0,
      30, 20, 40, 20, 0, 0, 0, 0,
      10, 10, 5, 5, 1, 0, 0, 0,
    ]);
    const { seaPoints, harborRoads } = collectMapNavigation(connections, [[10, 10], [5, 5]], world);
    const coords = ({ x, z }: { x: number; z: number }) => [x, z];
    expect(seaPoints.map(coords)).toEqual([[30, 20], [40, 20]]);
    expect(harborRoads.map((edge) => edge.map(coords))).toEqual([
      [[10, 10], [20, 10]], [[20, 10], [20, 20]],
    ]);
  });

  it('drapes approach roads over terrain and follows the short side of the map seam', () => {
    const sampleHeight = (_x: number, z: number) => z / 2;
    const { vertices, indices, ranges } = buildHarborRoadMesh([[{ x: 98, z: 20 }, { x: 2, z: 20 }]],
      world, 4, 1, sampleHeight);
    expect(indices).toHaveLength(12);
    expect(ranges.map(({ indexCount }) => indexCount)).toEqual([6, 0, 0, 6]);
    for (let i = 0; i < vertices.length; i += 9) {
      expect(vertices[i] < 3 || vertices[i] > 97).toBe(true);
      expect(vertices[i + 1]).toBeCloseTo(sampleHeight(vertices[i], vertices[i + 2]) + 0.22);
    }
  });

  it('reuses terrain-draped vertices between consecutive road sections', () => {
    const { vertices, indices } = buildHarborRoadMesh([[{ x: 10, z: 20 }, { x: 16, z: 20 }]],
      world, 4, 1, () => 10);
    expect(vertices.length / 9).toBe(8);
    expect(indices).toEqual(Uint32Array.from([0, 2, 3, 0, 3, 1, 2, 4, 5, 2, 5, 3, 4, 6, 7, 4, 7, 5]));
  });
});
