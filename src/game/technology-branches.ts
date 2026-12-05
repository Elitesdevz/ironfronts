export const TECHNOLOGY_BRANCHES = ['infantry', 'training', 'hybrid', 'armored', 'navy', 'battleship', 'destroyer'] as const;
export type TechnologyBranch = (typeof TECHNOLOGY_BRANCHES)[number];
export type TechnologyLevels = Record<TechnologyBranch, number>;

export function initialTechnologyLevels(): TechnologyLevels {
  return { infantry: 1, training: 1, hybrid: 1, armored: 1, navy: 1, battleship: 1, destroyer: 1 };
}
