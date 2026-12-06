import { sampleHeight } from '../infrastructure/common.mjs';
import { clamp, smoothstep, wrap } from './raster.mjs';

export const VISUAL_WATERWAY_KIND = 0.25;
export const VISUAL_WATERWAY_THRESHOLD = 0.45;
const LEGACY_SURFACE_LIFT = 0.14;
const VISUAL_MESH_SUBDIVISIONS = 2;

function isActive(mask, index) {
  return (mask[index] ?? 0) / 255 > VISUAL_WATERWAY_THRESHOLD;
}

function hasActiveNeighbor(mask, x, y, width, height) {
  for (let oy = -1; oy <= 1; oy += 1) {
    const py = y + oy;
    if (py < 0 || py >= height) continue;
    for (let ox = -1; ox <= 1; ox += 1) {
      if (isActive(mask, py * width + wrap(x + ox, width))) return true;
    }
  }
  return false;
}

function sampleMask(mask, width, height, gridX, gridY) {
  const fx = gridX - 0.5;
  const fy = clamp(gridY - 0.5, 0, height - 1);
  const x0raw = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0raw, ty = fy - y0;
  const x0 = wrap(x0raw, width), x1 = wrap(x0 + 1, width), y1 = Math.min(height - 1, y0 + 1);
  const top = mask[y0 * width + x0] * (1 - tx) + mask[y0 * width + x1] * tx;
  const bottom = mask[y1 * width + x0] * (1 - tx) + mask[y1 * width + x1] * tx;
  return (top * (1 - ty) + bottom * ty) / 255;
}

function worldCenter(x, y, width, height, worldWidth, worldHeight) {
  return [(x + 0.5) / width * worldWidth, (y + 0.5) / height * worldHeight];
}

function maximumNeighborGrade(records, slotByIndex, width, height, pixelWidth, pixelHeight) {
  let maximum = 0;
  for (const record of records) {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const ny = record.y + dy;
      if (ny < 0 || ny >= height) continue;
      const nx = wrap(record.x + dx, width);
      const slot = slotByIndex.get(ny * width + nx);
      if (slot === undefined) continue;
      const run = Math.hypot(dx * pixelWidth, dy * pixelHeight);
      maximum = Math.max(maximum, Math.abs(record.height - records[slot].height) / Math.max(0.001, run));
    }
  }
  return maximum;
}

function collectVisualSamples({ visualMask, width, height, worldWidth, worldHeight, levelAt }) {
  const pixelWidth = worldWidth / width;
  const pixelHeight = worldHeight / height;
  const records = [];
  const slotByIndex = new Map();
  let minimumHeight = Infinity;
  let maximumHeight = -Infinity;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (!isActive(visualMask, index)) continue;
      const [worldX, worldZ] = worldCenter(x, y, width, height, worldWidth, worldHeight);
      const waterHeight = levelAt(worldX, worldZ);
      slotByIndex.set(index, records.length);
      records.push({ index, x, y, height: waterHeight });
      minimumHeight = Math.min(minimumHeight, waterHeight);
      maximumHeight = Math.max(maximumHeight, waterHeight);
    }
  }

  return {
    slotByIndex,
    report: {
      activePixels: records.length,
      heightRange: records.length ? [minimumHeight, maximumHeight] : [0, 0],
      maximumLocalGrade: maximumNeighborGrade(records, slotByIndex, width, height, pixelWidth, pixelHeight),
    },
  };
}

function principalFlow(record, slotByIndex, width, height, pixelWidth, pixelHeight) {
  let xx = 0, xy = 0, yy = 0, weight = 0;
  for (let oy = -2; oy <= 2; oy += 1) {
    const py = record.y + oy;
    if (py < 0 || py >= height) continue;
    for (let ox = -2; ox <= 2; ox += 1) {
      if (!ox && !oy) continue;
      const px = wrap(record.x + ox, width);
      if (slotByIndex.get(py * width + px) === undefined) continue;
      const dx = ox * pixelWidth;
      const dz = oy * pixelHeight;
      const w = 1 / Math.max(1, Math.hypot(dx, dz));
      xx += dx * dx * w;
      xy += dx * dz * w;
      yy += dz * dz * w;
      weight += w;
    }
  }
  if (!weight) return [1, 0];
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  let fx = Math.cos(angle), fz = Math.sin(angle);
  if (fx < -0.0001 || (Math.abs(fx) <= 0.0001 && fz < 0)) { fx = -fx; fz = -fz; }
  return [fx, fz];
}

function sortIndicesByChunk(indices, batches, chunksX, chunksY) {
  const byChunk = Array.from({ length: chunksX * chunksY }, () => []);
  for (const batch of batches) byChunk[batch.chunk].push(batch);
  const sorted = new Uint32Array(indices.length);
  const ranges = [];
  let cursor = 0;
  for (const chunk of byChunk) {
    const firstIndex = cursor;
    for (const batch of chunk) {
      for (let index = batch.firstIndex; index < batch.firstIndex + batch.indexCount; index += 1) sorted[cursor++] = indices[index];
    }
    ranges.push({ firstIndex, indexCount: cursor - firstIndex });
  }
  return { indices: sorted, ranges };
}

export function buildVisualWaterways({
  visualMask, width, height, worldWidth, worldHeight, levelAt, heights, heightWidth, heightHeight, chunksX = 32, chunksY = 16,
}) {
  const started = performance.now();
  const surfaceLevel = levelAt ?? ((x, z) =>
    sampleHeight(heights, heightWidth, heightHeight, worldWidth, worldHeight, x, z) + LEGACY_SURFACE_LIFT);
  const visual = collectVisualSamples({ visualMask, width, height, worldWidth, worldHeight, levelAt: surfaceLevel });
  const { slotByIndex } = visual;
  const pixelWidth = worldWidth / width;
  const pixelHeight = worldHeight / height;
  const vertices = [];
  const indices = [];
  const batches = [];
  const chunkFor = (x, z) => clamp(Math.floor(z / worldHeight * chunksY), 0, chunksY - 1) * chunksX
    + clamp(Math.floor(wrap(x, worldWidth) / worldWidth * chunksX), 0, chunksX - 1);
  const addVertex = (position, uv, edgeFactor, flow, speed) => {
    const vertex = vertices.length / 10;
    vertices.push(...position, ...uv, edgeFactor, VISUAL_WATERWAY_KIND, ...flow, speed);
    return vertex;
  };

  let supportCells = 0;
  for (let cellY = 0; cellY < height; cellY += 1) {
    for (let cellX = 0; cellX < width; cellX += 1) {
      if (!hasActiveNeighbor(visualMask, cellX, cellY, width, height)) continue;
      supportCells += 1;
      const record = { x: cellX, y: cellY, index: cellY * width + cellX };
      const x0 = record.x / width * worldWidth;
      const x1 = (record.x + 1) / width * worldWidth;
      const z0 = record.y / height * worldHeight;
      const z1 = (record.y + 1) / height * worldHeight;
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      const grid = [];
      for (let sy = 0; sy <= VISUAL_MESH_SUBDIVISIONS; sy += 1) {
        const row = [];
        for (let sx = 0; sx <= VISUAL_MESH_SUBDIVISIONS; sx += 1) {
          const u = sx / VISUAL_MESH_SUBDIVISIONS, v = sy / VISUAL_MESH_SUBDIVISIONS;
          const x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * v;
          const signal = sampleMask(visualMask, width, height, record.x + u, record.y + v);
          const edgeFactor = Math.max(0.02, 1 - smoothstep(VISUAL_WATERWAY_THRESHOLD, 0.82, signal));
          // Evaluate attributes at the shared corner, so neighbouring cells
          // have the same normal animation along their common edge.
          const flowOrigin = { x: Math.floor(record.x + u), y: Math.floor(record.y + v) };
          const flow = principalFlow(flowOrigin, slotByIndex, width, height, pixelWidth, pixelHeight);
          if (levelAt && levelAt(x + flow[0] * 2, z + flow[1] * 2) > levelAt(x - flow[0] * 2, z - flow[1] * 2)) {
            flow[0] = -flow[0];
            flow[1] = -flow[1];
          }
          const speed = (0.46 + 0.05 * Math.sin(x * 0.017 + z * 0.013)) * (0.48 + signal * 0.52);
          row.push(addVertex([x, surfaceLevel(x, z), z], [x / 24, z / 24], edgeFactor, flow, speed));
        }
        grid.push(row);
      }
      const firstIndex = indices.length;
      for (let sy = 0; sy < VISUAL_MESH_SUBDIVISIONS; sy += 1) {
        for (let sx = 0; sx < VISUAL_MESH_SUBDIVISIONS; sx += 1) {
          const topLeft = grid[sy][sx], topRight = grid[sy][sx + 1];
          const bottomLeft = grid[sy + 1][sx], bottomRight = grid[sy + 1][sx + 1];
          indices.push(topLeft, bottomLeft, bottomRight, topLeft, bottomRight, topRight);
        }
      }
      batches.push({ chunk: chunkFor(cx, cz), firstIndex, indexCount: indices.length - firstIndex });
    }
  }

  const sorted = sortIndicesByChunk(indices, batches, chunksX, chunksY);
  return {
    vertices: new Float32Array(vertices),
    indices: sorted.indices,
    chunkRanges: sorted.ranges,
    report: {
      ...visual.report,
      surface: levelAt ? 'graded visual-river mesh' : 'terrain-aware explicit visual-river mesh',
      heightMethod: levelAt ? 'shared graded river profile' : 'direct terrain sample plus constant lift',
      kind: VISUAL_WATERWAY_KIND,
      meshSubdivisions: VISUAL_MESH_SUBDIVISIONS,
      maximumSampleSpacing: Math.max(pixelWidth, pixelHeight) / VISUAL_MESH_SUBDIVISIONS,
      ...(!levelAt && { surfaceLift: LEGACY_SURFACE_LIFT }),
      supportCells,
      triangles: sorted.indices.length / 3,
      totalBuildMilliseconds: performance.now() - started,
    },
  };
}
