import {initializeProvinces} from '../../core/systems/provinces.js';
import { allocateStartingSlots } from '../../core/systems/citySlots.js';
import type { GameState } from '../../core/types.js';
import { isEraUnlocked } from '../../core/systems/tech.js';
import type { EuropeNationId } from '../nations.js';

// Explicit order keeps the 1806 opening independent of the technology menu's sort order.
const branches = [
  ['inf_standard_muskets', 'inf_bayonet_training'],
  ['cav_stud_farms', 'cav_advanced_horsemanship'],
  ['art_engineering', 'art_improved_gunpowder'],
  ['nav_improved_shipyards', 'nav_naval_gunnery'],
  ['cmd_corps_system'],
  ['log_supply_convoys'],
] as const;

type Count = 0 | 1 | 2;
type StartingLevels = [
  infantry: Count, cavalry: Count, artillery: Count, naval: Count, command: 0 | 1, logistics: 0 | 1,
];

const levels: Record<EuropeNationId, StartingLevels> = {
  france:  [2, 2, 2, 1, 1, 1],
  britain: [2, 1, 2, 2, 1, 1],
  prussia: [2, 2, 1, 0, 0, 1],
  austria: [2, 2, 2, 0, 1, 1],
  russia:  [1, 2, 2, 1, 0, 0],
  ottoman: [0, 1, 1, 1, 0, 0],
  spain:   [1, 1, 1, 1, 0, 0],
  rhine:   [1, 1, 1, 0, 0, 0],
  italy:   [1, 0, 1, 1, 0, 0],
  sweden:  [1, 1, 1, 2, 0, 1],
  serbia:  [1, 0, 1, 0, 0, 0],
};

// Only scenario factories call this. Loading a save keeps its own research history.
export function initialize1806Tech(state: GameState): GameState {
  initializeProvinces(state);
  allocateStartingSlots(state);
  if (state.year !== 1806) return state;
  for (const id of Object.keys(levels) as EuropeNationId[]) {
    const nation = state.nations[id];
    if (!nation) continue;
    nation.unlockedTechs = branches.flatMap((ids, i) => ids.slice(0, levels[id][i]));
    nation.era = isEraUnlocked(state, id, 2) ? 2 : 1;
  }
  return state;
}
