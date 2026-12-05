export const FACILITY_IDS = ['barracks', 'tankPlant', 'ordnance', 'shipyard'] as const;
export const BUILDING_IDS = [...FACILITY_IDS, 'missileSite', 'industry'] as const;

export type FacilityId = (typeof FACILITY_IDS)[number];
export type BuildingId = (typeof BUILDING_IDS)[number];
export type MilitaryBuildingId = Exclude<BuildingId, 'industry'>;
