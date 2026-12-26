import type { BuildingId, City, GameState } from '../types.js';
import { BUILDINGS } from '../../data/buildings.js';

const BUILDING_COST_STEP = 0.25;
export const cityDefense = [0,20,28,36,44,52,60,70];
export function cityDefensePercent(city: City, fortified: boolean): number {
  return cityDefense[city.level] + (fortified && city.buildings.includes('star_fort') ? 25 : 0)
    + (city.specialization==='fortress_city'?10:0);
}

// Existing saves store only IDs. A missing entry means a completed level-one building.
export function buildingLevel(city: City, id: BuildingId): number {
  if (!city.buildings.includes(id)) return 0;
  return Math.max(1, Math.min(city.level, city.buildingLevels?.[id] ?? 1));
}

export function buildingProject(city: City, id: BuildingId, scale: GameState['scenarioScale']) {
  const def = BUILDINGS[id];
  const level = buildingLevel(city, id);
  const previous = def.replacesBuildingId;
  const target = level ? level + 1 : (previous && buildingLevel(city, previous)) || 1;
  const factor = (1 + level * BUILDING_COST_STEP) *
    (def.isAgricultural && city.specialization === 'agriculture_hub' ? 0.85 : 1);
  const turns = Math.max(1, def.buildTurns - (level ? 1 : 0) - (scale === 'short' ? 1 : 0));
  const gold = def.upgradeGoldCosts?.[level - 1] ?? Math.round(def.goldCost * factor);
  return { level, target, turns, gold:city.nationId==='rhine'?Math.round(gold*.85):gold, industry: Math.round(def.industryCost * factor) };
}

export function buildingYield(id: BuildingId, level: number) {
  const def = BUILDINGS[id];
  const steps = level - 1;
  const output = (base: number) => base ? base + Math.round(steps * Math.max(1, base / 4)) : 0;
  return {
    gold: output(def.goldBonus),
    manpower: output(def.manpowerBonus),
    industry: output(def.industryBonus),
    science: output(def.scienceBonus),
    food: output(def.foodBonus ?? 0),
    storage: output(def.foodStorageBonus ?? 0),
    foodPercent: def.foodMultiplier ? Math.round(def.foodMultiplier * 100) + 5 * steps : 0,
    fortHp: id === 'star_fort' ? 10 * steps : 0,
  };
}
