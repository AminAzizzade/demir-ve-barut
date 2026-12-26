import type { GameState } from '../types.js';
import { getGeneralDef, getGeneralRuntime } from '../../data/generals.js';
import { NATIONS } from '../../data/nations.js';

export function removeUnit(state: GameState, id: string, killer?: string): void {
  const unit = state.units[id];
  if (!unit) return;
  delete state.units[id];
  if (!unit.generalId) return;
  const rt = getGeneralRuntime(state, unit.nationId, unit.generalId);
  if (rt.fallen) return;
  rt.fallen = true;
  if (unit.generalId==='napoleon' && unit.nationId==='france') {
    for(const ally of Object.values(state.units))if(ally.nationId==='france'){
      ally.maxMorale=Math.max(1,ally.maxMorale-10);
      ally.morale=Math.min(ally.maxMorale,ally.morale);
    }
    state.logs.unshift('Napolyon şehit düştü! İmparatorun Gölgesi sona erdi. Erzak indirimi %10’a düştü.');
  }
  rt.fallenTurn = state.turn;
  rt.fallenByNationId = killer;
  delete rt.availableTurn;
  const nation = state.nations[unit.nationId];
  nation.warSupport = Math.max(0, nation.warSupport - 4);
  state.logs.unshift('☠ GENERAL ŞEHİT DÜŞTÜ: ' + NATIONS[unit.nationId].name + ' komutanı ' + getGeneralDef(state, unit.generalId)!.name + ' hayatını kaybetti!');
  state.logs.length = Math.min(30, state.logs.length);
}
