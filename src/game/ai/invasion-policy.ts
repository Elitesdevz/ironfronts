import { relationKey, relationOf } from '../game-state';
import type { SimContext } from '../sim-context';
import type { MoveOrder } from '../units/army';

const NAVAL_INVASION_DELAY_MS = 24 * 60 * 60 * 1_000;

export function canAiEnterProvince(
  { state, world }: SimContext, countryId: number, provinceId: number,
): boolean {
  const ownerId = state.provinceOwners[provinceId] ?? 0;
  if (state.countries[countryId]?.controller !== 'ai'
    || state.countries[ownerId]?.controller !== 'player'
    || relationOf(state, countryId, ownerId) === 'allied'
    || world.provinceOwner(provinceId) !== ownerId) return true;

  return world.landNeighbors?.get(provinceId)?.some((neighbor) => (
    world.provinceOwner(neighbor) === countryId && state.provinceOwners[neighbor] === countryId
  )) ?? false;
}

export function canAiUseSeaAgainst(
  { state, wallTimeMs }: SimContext, countryId: number, opponentId: number,
): boolean {
  if (state.countries[countryId]?.controller !== 'ai'
    || state.countries[opponentId]?.controller !== 'player') return true;
  const relation = relationOf(state, countryId, opponentId);
  if (relation === 'allied') return true;
  if (relation !== 'war') return false;
  const start = state.warStartedAtEpochMs?.[relationKey(countryId, opponentId)];
  return start !== undefined && (wallTimeMs ?? Date.now()) - start >= NAVAL_INVASION_DELAY_MS;
}

export function canAiTakeSeaRoute(
  session: SimContext, countryId: number, provinceId: number, target?: MoveOrder['target'],
): boolean {
  const { state } = session;
  const ownerId = state.provinceOwners[provinceId] ?? 0;
  const targetOwner = target?.kind === 'army' ? state.armies[target.armyId]?.ownerCountryId : undefined;
  return canAiUseSeaAgainst(session, countryId, ownerId)
    && (targetOwner === undefined || canAiUseSeaAgainst(session, countryId, targetOwner));
}
