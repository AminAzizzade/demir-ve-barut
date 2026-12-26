import type {GameState, HexTile, Unit} from '../types.js';
import {hexDistance, hexKey} from '../hex/coords.js';
import {UNIT_TYPES} from '../../data/units.js';
import {NATIONS} from '../../data/nations.js';
import {areAtWar, isSupplyPartner} from './diplomacy.js';

export const allianceLimit=(id:string)=>id==='austria'?3:2;
export const embarkCost=(id:string)=>id==='britain'?15:30;
export const imperial=(s:GameState,id:string)=>id==='france' && !s.nations.france?.generalStates?.napoleon?.fallen;
export function foodDiscount(id:string,s?:GameState){
  return id==='france' && s && !imperial(s,id) ? .10 : NATIONS[id]?.armyFoodConsumptionDiscount ?? 0;
}
export function imperialMarch(s:GameState,u:Unit){
  return imperial(s,u.nationId) && Object.values(s.armies??{}).some(a=>a.nationId===u.nationId &&
    a.commanderUnitId && s.units[a.commanderUnitId]?.generalId==='napoleon' &&
    (a.commanderUnitId===u.id || a.memberUnitIds.includes(u.id)));
}
export function moraleLoss(s:GameState,u:Unit,loss:number){
  if(!imperial(s,u.nationId))return loss;
  const leader=Object.values(s.units).find(v=>v.generalId==='napoleon' && v.nationId==='france');
  return leader && hexDistance(leader.coord,u.coord)<=2 ? Math.round(loss*.7) : loss;
}
const core=(s:GameState,t:HexTile)=>s.cities[t.cityId??t.provinceCityId??'']?.coreNationId??t.ownerNationId;
export function nationalCombat(s:GameState,u:Unit,t:HexTile,attack:boolean){
  const id=u.nationId,era=s.nations[id]?.era;
  if(id==='prussia' && UNIT_TYPES[u.typeId].unitClass!=='naval' && !u.embarked)
    return era===4 ? (attack ? .14 : .10) : era===3 ? (attack ? .08 : .06) : 0;
  if(!attack && ((id==='austria' && t.terrain==='hill')||(id==='sweden' && t.terrain==='forest')||(id==='serbia' && t.ownerNationId==='serbia')))return .15;
  if(attack && id==='italy' && core(s,t)==='italy' && t.ownerNationId!=='italy')return .12;
  return 0;
}
export function applyTerrainEffects(s:GameState,u:Unit){
  const t=s.tiles[hexKey(u.coord)];
  u.homeMp=false;
  if(!t || u.embarked || UNIT_TYPES[u.typeId].unitClass==='naval')return;
  if(t.ownerNationId && isSupplyPartner(s, u.nationId, t.ownerNationId) && !u.upgradingTo && u.stance!=='square'){
    u.homeMp=true;
    u.mpLeft++;
  }
  // Moving into an enemy tile immediately paints it in the invader's colour.
  const russianFront=t.ownerNationId==='russia' || (t.ownerNationId===u.nationId &&
    t.provinceCityId && s.cities[t.provinceCityId]?.nationId==='russia');
  if(s.season==='winter' && russianFront && !['russia','sweden'].includes(u.nationId) && areAtWar(s,u.nationId,'russia')){
    u.hp-=6;
    u.mpLeft=Math.max(0,u.mpLeft-1);
  }
  if(u.nationId!=='spain' && core(s,t)==='spain' && t.ownerNationId!=='spain' && areAtWar(s,u.nationId,'spain')){
    u.hp-=5;
    u.morale=Math.max(0,u.morale-moraleLoss(s,u,8));
  }
}
