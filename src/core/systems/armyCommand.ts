import type {GameState,Unit,CommandedArmy} from '../types.js';
import {UNIT_TYPES} from '../../data/units.js';
import {hexDistance} from '../hex/coords.js';

export const domain=(u:Unit)=>UNIT_TYPES[u.typeId].unitClass==='naval'?'naval':'land';
export function armyOf(s:GameState,id:string){
  return Object.values(s.armies??{}).find(a=>a.commanderUnitId===id||a.memberUnitIds.includes(id));
}
export function cleanArmies(s:GameState){
  const used=new Set<string>();
  for(const a of Object.values(s.armies??={})){
    const valid=(u:Unit)=>u && u.nationId===a.nationId && !u.isHomelandMilitia && domain(u)===a.domain && !used.has(u.id);
    const c=a.commanderUnitId && s.units[a.commanderUnitId];
    if(!c || !valid(c) || !c.generalId){a.commanderUnitId=null;a.targetCoord=null;a.controlMode='manual';}
    else used.add(c.id);
    a.memberUnitIds=a.memberUnitIds.filter(id=>{
      const u=s.units[id]; if(!valid(u)||u.generalId) return false;
      used.add(id);return true;
    }).slice(0,5);
    if(!a.commanderUnitId&&!a.memberUnitIds.length) delete s.armies![a.id];
  }
}
export function createArmy(s:GameState,id:string,name:string){
  const u=s.units[id];
  if(!u?.generalId||u.isHomelandMilitia||u.nationId!==s.activeNationId||armyOf(s,id)) return;
  const armies=s.armies??={};
  let key='army_'+id;while(armies[key]) key+='_';
  const a:CommandedArmy={id:key,name:name.trim().slice(0,50)||'Yeni Ordu',nationId:u.nationId,domain:domain(u),
    commanderUnitId:id,memberUnitIds:[],formation:'balanced',movementMode:'balanced',controlMode:'follow',
    targetCityId:null,targetCoord:u.autoMarchTarget??null,createdTurn:s.turn,lastProgressTurn:s.turn};
  u.autoMarchTarget=null;armies[key]=a; return a;
}
export function addMember(s:GameState,a:CommandedArmy,id:string){
  const c=a.commanderUnitId&&s.units[a.commanderUnitId],u=s.units[id];
  if(!c||!c.generalId||!u||a.nationId!==s.activeNationId||u.nationId!==a.nationId||u.generalId||
    u.isHomelandMilitia||domain(u)!==a.domain||hexDistance(c.coord,u.coord)>4||a.memberUnitIds.length>=5||armyOf(s,id)) return false;
  a.memberUnitIds.push(id);u.independentOrders=false;return true;
}
export function cohesion(s:GameState,a:CommandedArmy){
  const c=a.commanderUnitId&&s.units[a.commanderUnitId];
  if(!c || !a.memberUnitIds.length) return 0;
  return Math.round(a.memberUnitIds.reduce((n,id)=>n+(s.units[id]?Math.max(0,Math.min(100,150-25*hexDistance(c.coord,s.units[id].coord))):0),0)/a.memberUnitIds.length);
}
export function ready(u:Unit){
  return !u.upgradingTo && !u.routedTurns && u.hp>=u.maxHp*.55 && u.supplyStatus!=='red' && u.morale>=40 && UNIT_TYPES[u.typeId].unitClass!=='depot';
}
