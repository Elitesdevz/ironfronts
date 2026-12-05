import type { SimContext } from '../sim-context';

/** Province spatially containing an authoritative world-space contact point. */
export function provinceAtPoint(session: SimContext, x: number, z: number): number | null {
  const provinceId = session.world.provinceAt(x, z);
  return provinceId >= 0 ? provinceId : null;
}
