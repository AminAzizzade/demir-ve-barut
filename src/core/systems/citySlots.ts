import type { BuildingId, City, GameState, HexCoord } from '../types.js';
import { hexDistance } from '../hex/coords.js';

const branches: Partial<Record<BuildingId,BuildingId>> = {
  bank:'market', factory:'foundry', university:'academy', war_academy:'barracks',
  advanced_farm:'farm', irrigation:'farm', food_processing:'farm',
};
export const infrastructure: BuildingId[]=['rail_station','granary','central_warehouse','logistics_center','star_fort'];
export function facilityCity(state:GameState, nation:string, coord:HexCoord, free=false) {
  return Object.values(state.cities).filter(c=>c.nationId===nation && (!free ||
    (hexDistance(coord,c.coord)<=5 && usedSlots(c,state,true)<c.maxSlots)))
    .sort((a,b)=>hexDistance(a.coord,coord)-hexDistance(b.coord,coord))[0];
}

// Only new campaigns redistribute starting structures. Loading a save never relocates buildings.
export function allocateStartingSlots(s:GameState){
  const cities=Object.values(s.cities);
  for(const f of Object.values(s.facilities??{})) f.homeCityId=facilityCity(s,f.nationId,f.coord)?.id;
  for(const city of cities){
    city.buildings=city.buildings.filter(id=>id!=='star_fort');
    for(const id of ['farm','foundry','barracks','market','cavalry_academy'] as BuildingId[]){
      if(usedSlots(city,s)<=city.maxSlots) break;
      if(!city.buildings.includes(id))continue;
      const recipient=cities.filter(t=>t!==city && t.nationId===city.nationId && !t.buildings.includes(id) &&
        usedSlots(t,s,true,id)<=t.maxSlots).sort((a,b)=>usedSlots(a,s)-usedSlots(b,s))[0];
      if(recipient){
        city.buildings.splice(city.buildings.indexOf(id),1);
        recipient.buildings.push(id);
      }
    }
  }
}
export function usedSlots(city:City,state?:GameState,pending=false,extra?:BuildingId) {
  const ids=city.buildings.slice();
  if (pending && city.construction) ids.push(city.construction.buildingId);
  if(extra) ids.push(extra);
  const slots=new Set(ids.filter(id=>!infrastructure.includes(id)).map(id=>branches[id]??id));
  return slots.size+Number(Boolean(city.shipyardLevel || (pending && city.shipyardConstruction)))+facilitySlots(city,state);
}

export function facilitySlots(city:City,state?:GameState){
  let total=0;
  if(state) for(const f of Object.values(state.facilities??{})){
    if(f.nationId!==city.nationId) continue;
    const home=f.homeCityId && state.cities[f.homeCityId]?.nationId===f.nationId ? f.homeCityId :
      facilityCity(state,f.nationId,f.coord)?.id;
    if(home===city.id) total++;
  }
  return total;
}
