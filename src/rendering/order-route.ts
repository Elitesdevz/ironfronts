import { wrapX, wrappedDeltaX } from '../game/geometry';

type Point = { x: number; z: number };
type RouteWriter = (ax: number, az: number, bx: number, bz: number, arrow: number, fraction: number) => void;

/** Use the remaining planned polyline, starting at the displayed army position. */
export function orderRoutePoints(
  from: Point, route: readonly Point[] | undefined, width: number,
): Point[] {
  if (!route || route.length < 2) return [];
  const deltaX = (a: Point, b: Point): number => width
    ? wrappedDeltaX(wrapX(a.x, width), wrapX(b.x, width), width) : b.x - a.x;
  let first = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const dx = deltaX(a, b);
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq <= 0.0001) continue;
    const x = deltaX(a, from);
    const z = from.z - a.z;
    const t = (x * dx + z * dz) / lengthSq;
    if (t >= 0 && t <= 1 && Math.hypot(x - dx * t, z - dz * t) <= 0.1) {
      first = i;
      break;
    }
  }
  const points = [from];
  for (let i = first; i < route.length; i++) {
    const point = route[i];
    const last = points[points.length - 1];
    if (Math.hypot(deltaX(last, point), point.z - last.z) > 0.01) points.push(point);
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
