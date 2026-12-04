import { wrapX, wrappedDeltaX } from '../game/geometry';

type Point = { x: number; z: number };
type RouteWriter = (ax: number, az: number, bx: number, bz: number, arrow: number, fraction: number) => void;

/** The destination is authoritative even when compact road geometry cannot be decoded. */
export function orderRoutePoints(
  from: Point, destination: Point, route: readonly Point[] | undefined, width: number,
): Point[] {
  const points = [from];
  for (const point of [...(route?.slice(1) ?? []), destination]) {
    const last = points[points.length - 1];
    const dx = width ? wrappedDeltaX(wrapX(last.x, width), wrapX(point.x, width), width) : point.x - last.x;
    if (Math.hypot(dx, point.z - last.z) > 0.01) points.push(point);
  }
  return points;
}

/** Write the path and its chevrons using short segments and the nearest wrapped copy. */
export function drawOrderRoute(points: readonly Point[], width: number, selected: boolean, write: RouteWriter): void {
  const wings = (x: number, z: number, dx: number, dz: number, size: number, fraction: number): void => {
    const back = Math.cos(2.5) * size;
    const spread = Math.sin(2.5) * size;
    write(x + dx * back - dz * spread, z + dz * back + dx * spread, x, z, 1, fraction);
    write(x + dx * back + dz * spread, z + dz * back - dx * spread, x, z, 1, fraction);
  };
  const spacing = 46;
  const maxSegmentLength = 140;
  let untilChevron = spacing * 0.5;
  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1];
    const to = points[i];
    const startX = width ? wrapX(from.x, width) : from.x;
    const dx = width ? wrappedDeltaX(startX, wrapX(to.x, width), width) : to.x - startX;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz);
    if (length <= 0.01) continue;
    const parts = Math.ceil(length / maxSegmentLength);
    const fraction = (i - 0.5) / (points.length - 1);
    for (let part = 0; part < parts; part += 1) {
      const a = part / parts;
      const b = (part + 1) / parts;
      const ax = startX + dx * a;
      const wrapped = width ? wrapX(ax, width) : ax;
      write(wrapped, from.z + dz * a, wrapped + dx * (b - a), from.z + dz * b, 0, fraction);
    }
    if (selected) {
      for (let offset = untilChevron; offset < length; offset += spacing) {
        const ratio = offset / length;
        const x = startX + dx * ratio;
        wings(width ? wrapX(x, width) : x, from.z + dz * ratio, dx / length, dz / length, 6, fraction);
      }
      untilChevron = ((untilChevron - length) % spacing + spacing) % spacing;
    }
    if (i === points.length - 1) {
      wings(width ? wrapX(to.x, width) : to.x, to.z, dx / length, dz / length, 10, 1);
    }
  }
}
