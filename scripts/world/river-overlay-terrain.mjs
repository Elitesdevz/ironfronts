import { distanceToValue, smoothstep, wrap } from './raster.mjs';

export const RIVER_CARVE_DEPTH = 0.35;
export const RIVER_CARVE_FADE = 14;
const RIVER_BED_DEPTH = 0.85;
const RIVER_BANK_FADE = 13;
const MAXIMUM_RIVER_CUT = 3;

const SEARCH_DIRECTIONS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

function channelOverlapsCell(movementMask, visualMask, maskWidth, maskHeight, x, y, width, height) {
  const minX = Math.floor(x / width * maskWidth);
  const maxX = Math.min(maskWidth - 1, Math.ceil((x + 1) / width * maskWidth) - 1);
  const minY = Math.floor(y / height * maskHeight);
  const maxY = Math.min(maskHeight - 1, Math.ceil((y + 1) / height * maskHeight) - 1);
  for (let maskY = minY; maskY <= maxY; maskY += 1) {
    for (let maskX = minX; maskX <= maxX; maskX += 1) {
      const index = maskY * maskWidth + maskX;
      if (movementMask[index] > 127 || visualMask[index] > 127) return true;
    }
  }
  return false;
}

function nearestLandIndex(landField, width, height, x, y, maximumRadius = 32) {
  for (let radius = 1; radius <= maximumRadius; radius += 1) {
    for (const [dx, dy] of SEARCH_DIRECTIONS) {
      const sampleY = y + dy * radius;
      if (sampleY < 0 || sampleY >= height) continue;
      const sampleX = wrap(x + dx * radius, width);
      const index = sampleY * width + sampleX;
      if (landField[index]) return index;
    }
  }
  return -1;
}

export function promoteRiverChannelsToTerrain({
  landField, terrainField, biomeField, provinceField, reliefField,
  width, height, movementMask, visualMask, maskWidth, maskHeight,
}) {
  const terrainLandField = landField.slice();
  let restoredCells = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (landField[index]) continue;
      if (!channelOverlapsCell(movementMask, visualMask, maskWidth, maskHeight, x, y, width, height)) continue;
      const source = nearestLandIndex(landField, width, height, x, y);
      if (source < 0) continue;
      terrainLandField[index] = 1;
      terrainField[index] = terrainField[source];
      biomeField[index] = biomeField[source];
      provinceField[index] = provinceField[source];
      reliefField[index] = reliefField[source];
      restoredCells += 1;
    }
  }
  return { terrainLandField, restoredCells };
}

export function buildTerrainTopology(provinceIds, movementMask, visualMask) {
  const topology = new Uint8Array(provinceIds.length);
  for (let index = 0; index < topology.length; index += 1) {
    topology[index] = provinceIds[index] !== 0 || movementMask[index] > 127 || visualMask[index] > 127 ? 1 : 0;
  }
  return topology;
}

export function carveProfileBeds({
  heights, width, height, worldWidth, worldHeight, profiles, wrapX, terrainTopology, riverMask, maskWidth, maskHeight,
}) {
  const stepX = worldWidth / width;
  const stepZ = worldHeight / height;
  // Give the bed support on either side of the centerline, including where
  // a narrow river falls between two terrain samples.
  const bedRadius = Math.hypot(stepX, stepZ) * 0.72;
  const radius = bedRadius + RIVER_BANK_FADE;
  const original = heights.slice();
  for (const sample of profiles.samples) {
    const minX = Math.ceil((sample.worldX - radius) / stepX - 0.5);
    const maxX = Math.floor((sample.worldX + radius) / stepX - 0.5);
    const minZ = Math.max(0, Math.ceil((sample.worldZ - radius) / stepZ - 0.5));
    const maxZ = Math.min(height - 1, Math.floor((sample.worldZ + radius) / stepZ - 0.5));
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (!wrapX && (x < 0 || x >= width)) continue;
        const index = z * width + wrap(x, width);
        if (original[index] === 0) continue;
        const distance = Math.hypot((x + 0.5) * stepX - sample.worldX, (z + 0.5) * stepZ - sample.worldZ);
        const weight = 1 - smoothstep(bedRadius, radius, distance);
        const bed = Math.max(0, sample.level - RIVER_BED_DEPTH);
        const cut = Math.min(MAXIMUM_RIVER_CUT, Math.max(0, original[index] - bed)) * weight;
        heights[index] = Math.min(heights[index], original[index] - cut);
      }
    }
  }
  let adjustedCells = 0;
  let totalCut = 0;
  let maximumCut = 0;
  for (let index = 0; index < heights.length; index += 1) {
    const x = Math.floor((index % width + 0.5) / width * maskWidth);
    const z = Math.floor((Math.floor(index / width) + 0.5) / height * maskHeight);
    const maskIndex = z * maskWidth + x;
    if (terrainTopology[maskIndex] && !riverMask[maskIndex]) {
      heights[index] = Math.max(Math.min(original[index], profiles.report.seaLevel + 0.45), heights[index]);
    }
    const applied = original[index] - heights[index];
    if (applied <= 0.0001) continue;
    adjustedCells += 1;
    totalCut += applied;
    maximumCut = Math.max(maximumCut, applied);
  }
  return {
    method: 'lower-only beds graded from the solved water surface with blended banks',
    depth: RIVER_BED_DEPTH,
    fadeDistance: RIVER_BANK_FADE,
    cutLimit: MAXIMUM_RIVER_CUT,
    adjustedCells,
    meanCut: totalCut / Math.max(1, adjustedCells),
    maximumCut,
  };
}

export function carveRiverTerrain({
  heights, landField, width, height, worldWidth, worldHeight,
  movementMask, visualMask, maskWidth, maskHeight,
}) {
  const channel = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (landField[index] && channelOverlapsCell(
        movementMask, visualMask, maskWidth, maskHeight, x, y, width, height,
      )) channel[index] = 1;
    }
  }

  const distance = distanceToValue(channel, width, height, 1);
  const texelSize = (worldWidth / width + worldHeight / height) * 0.5;
  let adjustedCells = 0;
  let totalCut = 0;
  for (let index = 0; index < heights.length; index += 1) {
    if (!landField[index]) continue;
    const distanceWorld = distance[index] * texelSize;
    if (distanceWorld >= RIVER_CARVE_FADE) continue;
    const cut = RIVER_CARVE_DEPTH * (1 - smoothstep(0, RIVER_CARVE_FADE, distanceWorld));
    const next = Math.max(1.2, heights[index] - cut);
    const applied = heights[index] - next;
    if (applied <= 0.0001) continue;
    heights[index] = next;
    adjustedCells += 1;
    totalCut += applied;
  }
  return {
    method: 'shallow lower-only river channel with a short bank fade',
    depth: RIVER_CARVE_DEPTH,
    fadeDistance: RIVER_CARVE_FADE,
    adjustedCells,
    meanCut: totalCut / Math.max(1, adjustedCells),
  };
}
