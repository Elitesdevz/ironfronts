export const TREATY_KINDS = ['alliance', 'defensivePact', 'rightOfWay', 'ceasefire', 'intelligence', 'tradeAccord', 'peace'] as const;
export type TreatyKind = typeof TREATY_KINDS[number];
export const TREATY_STATUSES = ['pending', 'active', 'rejected', 'withdrawn', 'amended', 'cancelled', 'breached'] as const;
export type TreatyStatus = typeof TREATY_STATUSES[number];
export const REAL_DAY_MS = 86_400_000;
export const MAX_TREATY_DAYS = 30;
export const AI_TREATY_ACCEPTANCE = 65;

export interface TreatyTerms { kind: TreatyKind; durationDays: number }
export interface Treaty extends TreatyTerms {
  id: string;
  fromCountryId: number;
  toCountryId: number;
  status: TreatyStatus;
  createdAtEpochMs: number;
  createdAtTick: number;
  acceptedAtEpochMs?: number;
  endedAtEpochMs?: number;
  amendedFromId?: string;
  endedByCountryId?: number;
}

export interface TreatyAssessment {
  base: number;
  penaltyPerDay: number;
  unavailable?: string;
}

export const TREATY_DETAILS: Record<TreatyKind, { label: string; description: string; color: string }> = {
  alliance: { label: 'Alliance', description: 'Share map intelligence and allow each other’s armies to cross your territory.', color: '#365785' },
  defensivePact: { label: 'Defensive Pact', description: 'Join each other’s defensive wars directly. Calls to defend do not trigger further pacts.', color: '#8bbdd5' },
  rightOfWay: { label: 'Right of Way', description: 'Allow each other’s armies to cross your territory.', color: '#406948' },
  ceasefire: { label: 'Ceasefire', description: 'Suspend hostilities while remaining at war. Crossing into the other party’s territory breaks the ceasefire.', color: '#ca823d' },
  intelligence: { label: 'Intelligence Sharing', description: 'Share map visibility and spotted forces with each other.', color: '#8f80b2' },
  tradeAccord: { label: 'Trade Accord', description: 'Exchange direct resource offers outside the public Market Exchange.', color: '#b5a05d' },
  peace: { label: 'Peace Treaty', description: 'End the war and bar new declarations between both parties while the treaty remains active.', color: '#b8bbae' },
};

export function treatyCancelableAt(treaty: Treaty): number {
  return (treaty.acceptedAtEpochMs ?? Infinity) + treaty.durationDays * REAL_DAY_MS;
}

export function treatyAcceptance(assessment: TreatyAssessment, durationDays: number): number {
  return assessment.unavailable ? 0 : Math.round(Math.max(0, Math.min(100,
    assessment.base - Math.max(0, durationDays - 1) * assessment.penaltyPerDay)));
}
