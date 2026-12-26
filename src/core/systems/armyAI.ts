import type {GameState} from '../types.js';
import {hexDistance,hexKey} from '../hex/coords.js';
import {addMember,armyOf,cleanArmies,createArmy,ready} from './armyCommand.js';
import {assignFronts} from './frontManager.js';
export function organizeArmies(s:GameState,nation:string){
  cleanArmies(s);
  const own=Object.values(s.units).filter(u=>u.nationId===nation);
  for(const c of own.filter(u=>u.generalId&&!u.isHomelandMilitia)){
    const a=armyOf(s,c.id)??createArmy(s,c.id,'Sefer Ordusu');
    if(!a)continue;
    const priority=(v:typeof c)=>hexDistance(c.coord,v.coord)+(ready(v)?0:3);
    for(const u of own.slice().sort((x,y)=>priority(x)-priority(y))){
      if(!s.tiles[hexKey(u.coord)]?.cityId)addMember(s,a,u.id);
      if(a.memberUnitIds.length>=5)break;
    }
  }
  assignFronts(s,nation,Object.values(s.armies??{}).filter(a=>a.nationId===nation&&a.commanderUnitId));
}
