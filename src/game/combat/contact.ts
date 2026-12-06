import { combatDomain } from '../naval/transport';
import type { ArmyStack } from '../units/army';
import { wrappedDistance } from '../geometry';
import { LAND_CONTACT_RADIUS } from './constants';

/** Numerical allowance for swept contact on curved roads. */
export const CONTACT_EPSILON = 1e-6;
export function canEnterCloseCombat(army: ArmyStack): boolean {
  return combatDomain(army) === 'land' && !army.retreat?.protected && army.status !== 'embarking'
    && army.status !== 'atSea' && army.status !== 'disembarking';
}
export function armiesInContact(a: ArmyStack, b: ArmyStack, width: number): boolean {
  return wrappedDistance(a.x, a.z, b.x, b.z, width) <= LAND_CONTACT_RADIUS + CONTACT_EPSILON;
}
export function contactPairKey(a: string, b: string): string {
  return JSON.stringify(a < b ? [a,b] : [b,a]);
}
