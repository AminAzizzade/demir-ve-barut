import type {GameState, TechDef, Unit, UnitTypeDef} from '../types.js';
import {UNIT_TYPES} from '../../data/units.js';
import {hexDistance, hexKey} from '../hex/coords.js';
import {areAtWar} from './diplomacy.js';

const militia = (d:UnitTypeDef) => ['militia','trained_militia','national_guard'].includes(d.id);
const regular = (d:UnitTypeDef) => d.unitClass==='infantry' && !militia(d) && !d.isHomelandMilitia;
const rifle = (d:UnitTypeDef) => d.id==='rifled_infantry'||d.id==='guard_infantry';
const marksman = (d:UnitTypeDef) => d.id==='sharpshooter'||d.id==='elite_jaeger';
const lightHorse = (d:UnitTypeDef) => d.unitClass==='cavalry' && !d.isHeavy;
const excluded = (u:Unit) => u.isHomelandMilitia || UNIT_TYPES[u.typeId]?.isHomelandMilitia;
const knows = (s:GameState,n:string) => (id:string) => s.nations[n]?.unlockedTechs.includes(id) ?? false;

function neighbors(s:GameState,u:Unit,center=u.coord){
  return Object.values(s.units).filter(v=>v.id!==u.id && v.hp>0 && !excluded(v) &&
    v.nationId===u.nationId && hexDistance(center,v.coord)===1);
}

// The general occupies the centre of the same one-hex aura used by combat.
function context(s:GameState,u:Unit){
  const friends=neighbors(s,u);
  const adjacentGeneral=friends.some(v=>v.generalId);
  return {
    adjacentGeneral, commanded:!!u.generalId||adjacentGeneral,
    alone:friends.length===0,
    beside:(match:(d:UnitTypeDef)=>boolean)=>friends.some(v=>match(UNIT_TYPES[v.typeId])),
    tile:s.tiles[hexKey(u.coord)]
  };
}

export function militaryCombat(s:GameState,u:Unit,target:Unit,counter=false){
  let attack=0,defense=0;
  if(excluded(u))return {attack,defense};
  const d=UNIT_TYPES[u.typeId], other=UNIT_TYPES[target.typeId];
  const has=knows(s,u.nationId);
  const {beside,alone,tile,commanded}=context(s,u);
  const stationary=!u.mpSpentThisTurn;
  const infantry=other.unitClass==='infantry' && !excluded(target);
  const artillery=other.unitClass==='artillery';
  if(regular(d)){
    if(has('inf_line_drill')&&beside(regular))defense+=2;
    if(has('inf_volley')&&!counter&&stationary)attack+=2;
    if(has('inf_percussion')&&counter)attack+=2;
    if(has('inf_minie')&&rifle(d)&&infantry)attack+=2;
    if(has('inf_open_order')&&artillery)defense+=3;
    if(has('inf_breech_loading')&&counter&&rifle(d))attack+=3;
    if(has('inf_field_tactics')&&beside(v=>v.unitClass==='skirmisher'))defense+=3;
    if(has('cmd_combined')&&beside(v=>v.unitClass==='artillery')&&beside(v=>v.unitClass==='cavalry'))attack+=2;
    if(has('cmd_delegation')&&!commanded)defense+=2;
  }
  if(d.unitClass==='skirmisher'){
    if(has('sk_terrain')&&tile.terrain==='forest')defense+=2;
    if(has('sk_aim')&&!counter&&stationary)attack+=2;
    if(has('sk_scouts')&&beside(lightHorse))defense+=2;
    if(has('sk_select_fire')&&artillery)attack+=2;
    if(has('sk_cover')&&(tile.terrain==='hill'||tile.terrain==='mountain'))defense+=2;
    if(has('sk_company')&&alone)defense+=2;
    if(has('sk_precision')&&marksman(d)&&infantry)attack+=2;
    if(has('sk_sights')&&counter)attack+=2;
    if(has('sk_mountain')&&(tile.terrain==='hill'||tile.terrain==='mountain'))attack+=2;
    if(has('sk_moving_fire')&&!counter&&!stationary)attack+=2;
    if(has('sk_modern_rifles')&&marksman(d))attack+=2;
    if(has('sk_raids')&&other.unitClass==='depot')attack+=4;
  }
  if(d.unitClass==='cavalry'){
    if(has('cav_blades')&&other.unitClass==='cavalry')attack+=2;
    if(has('cav_charge')&&d.isHeavy&&s.tiles[hexKey(target.coord)].terrain==='plains')attack+=2;
    if(has('cav_flanking')&&neighbors(s,u,target.coord).length)attack+=2;
    if(has('cav_breastplates')&&d.isHeavy&&regular(other)&&!excluded(target))defense+=2;
    if(has('cav_carbines')&&!d.isHeavy&&other.unitClass==='skirmisher')attack+=2;
    if(has('cav_deep_recon')&&!d.isHeavy&&other.unitClass==='depot')attack+=3;
    if(has('cav_modern_carbines')&&!d.isHeavy&&infantry)attack+=2;
  }
  if(d.unitClass==='artillery'){
    const dist=hexDistance(u.coord,target.coord);
    if(has('art_math')&&dist===d.range)attack+=2;
    if(has('art_battery')&&beside(v=>v.unitClass==='artillery'))attack+=2;
    if(has('art_sights')&&!counter&&stationary)attack+=2;
    if(has('art_counter_battery')&&artillery)attack+=3;
    if(has('art_breech')&&d.id==='steel_artillery')attack+=3;
    if(has('art_ballistics')&&dist===3)attack+=2;
    if(has('cmd_intelligence')&&neighbors(s,u,target.coord).some(v=>UNIT_TYPES[v.typeId].unitClass==='skirmisher'))attack+=2;
    if(has('cmd_operations')&&commanded)attack+=2;
  }
  if(d.unitClass==='naval'){
    if(has('nav_line_battle')&&d.isHeavy&&beside(v=>v.unitClass==='naval'&&!!v.isHeavy))defense+=2;
    if(has('nav_shells')&&other.unitClass==='naval'&&other.tier<=2)attack+=3;
    if(has('nav_steam_line')&&d.id==='steam_battleship'&&other.unitClass==='naval'&&!other.isHeavy)attack+=3;
    if(has('nav_steel_guns')&&d.tier===4)attack+=3;
    if(has('nav_turrets')&&d.tier===4&&counter)attack+=3;
  }
  if(has('cmd_front')&&d.unitClass!=='naval'&&d.unitClass!=='depot'&&beside(v=>v.unitClass==='depot'))defense+=2;
  return {attack,defense};
}

export function shellShock(s:GameState,u:Unit,v:Unit){
  return !excluded(u)&&!excluded(v)&&UNIT_TYPES[u.typeId].unitClass==='artillery'&&
    UNIT_TYPES[v.typeId].unitClass==='infantry'&&knows(s,u.nationId)('art_shells') ? 2 : 0;
}

export function siegeBonus(s:GameState,u:Unit){
  return !excluded(u)&&UNIT_TYPES[u.typeId].unitClass==='artillery'&&knows(s,u.nationId)('art_bombardment') ? 4 : 0;
}

export function training(s:GameState,n:string,d:UnitTypeDef){
  let xp=0,gold=0,industry=0,manpower=0,upgradeDiscount=0;
  if(d.isHomelandMilitia)return {xp,gold,industry,manpower,upgradeDiscount};
  const has=knows(s,n);
  if(has('inf_battalion')&&regular(d))xp+=5;
  if(has('inf_metal_cartridges')&&rifle(d))upgradeDiscount=3;
  if(has('sk_light_training')&&d.unitClass==='skirmisher')xp+=5;
  if(has('sk_marksman_school')&&d.id==='trained_marksman')xp+=8;
  if(has('sk_elite_school')&&d.id==='elite_jaeger')xp+=12;
  if(has('cav_breeding')&&d.unitClass==='cavalry')gold=10;
  if(has('cav_elite_training')&&d.unitClass==='cavalry'&&d.tier===4)xp+=12;
  if(has('nav_frigate_design')&&d.id==='frigate')xp+=10;
  if(has('nav_heavy_build')&&d.unitClass==='naval'&&d.isHeavy&&d.tier===4)industry=10;
  if(has('cmd_officer_drill')&&regular(d))xp+=4;
  if(has('cmd_reserve')&&militia(d))xp+=6;
  if(has('cmd_mobilization')&&(d.id==='trained_militia'||d.id==='national_guard'))manpower=5;
  if(has('cmd_general_mobilization')&&d.id==='national_guard')xp+=10;
  return {xp,gold,industry,manpower,upgradeDiscount};
}

const movement = ['sk_recon','art_horse_transport','nav_sails','nav_screw','log_pack_animals','log_roads','log_shipping','log_rail_mob','cmd_maps'];

export function militaryTurn(s:GameState,u:Unit){
  let hp=0,morale=0;
  if(excluded(u))return {hp,morale,mp:0};
  const d=UNIT_TYPES[u.typeId],has=knows(s,u.nationId);
  const {tile,beside,adjacentGeneral,commanded,alone}=context(s,u);
  const city=tile.cityId?s.cities[tile.cityId]:undefined;
  const ownCity=city?.nationId===u.nationId;
  const land=d.unitClass!=='naval';
  const moves =
    (d.unitClass==='skirmisher' && ((has('sk_recon')&&tile.ownerNationId!==u.nationId)||(has('cmd_maps')&&adjacentGeneral))) ||
    (d.unitClass==='artillery' && ((has('art_horse_transport')&&['light_artillery','field_artillery'].includes(d.id)&&beside(lightHorse))||
      (has('log_rail_mob')&&ownCity&&city.buildings.includes('rail_station')))) ||
    (!land && ((has('nav_sails')&&d.tier<=2)||(has('nav_screw')&&d.tier===3))) ||
    (has('log_pack_animals')&&d.id==='supply_wagon'&&tile.ownerNationId===u.nationId) ||
    (has('log_roads')&&regular(d)&&ownCity) ||
    (has('log_shipping')&&d.unitClass==='depot'&&Object.values(s.cities).some(c=>c.isPort&&c.nationId===u.nationId&&hexDistance(c.coord,u.coord)===1));
  if(has('cav_detached')&&lightHorse(d)&&alone)morale+=4;
  if(has('log_hospitals')&&regular(d)&&beside(v=>v.unitClass==='depot'))hp+=2;
  if(has('log_telegraph')&&land&&adjacentGeneral)morale+=3;
  if(has('cmd_staff_training')&&land&&commanded)morale+=3;
  if(has('log_medical')&&land&&u.supplyStatus==='green'&&!Object.values(s.units).some(v=>
    v.hp>0&&v.nationId!==u.nationId&&hexDistance(v.coord,u.coord)===1&&areAtWar(s,u.nationId,v.nationId)))hp+=2;
  return {hp,morale,mp:moves?1:0};
}

export function attrition(s:GameState,u:Unit,hp:number,morale:number){
  const has=knows(s,u.nationId);
  if(excluded(u))return {hpLoss:hp,morLoss:morale};
  const away=s.tiles[hexKey(u.coord)].ownerNationId!==u.nationId;
  return {hpLoss:Math.max(0,hp-(has('log_organization')?1:0)),
    morLoss:Math.max(0,morale-(away&&has('log_remote')?2:0))};
}

export function provisions(s:GameState,n:string){
  const has=knows(s,n);
  return {storage:(has('log_stores')?10:0)+(has('log_central_depots')?20:0),saving:has('log_rations')?1:0};
}

// Prioritize techniques relevant to the field army without replacing era/unlock priorities.
export function militaryPriority(t:TechDef,army:Unit[],foodTight:boolean){
  if(t.nationId)return 0;
  if(foodTight && t.id==='log_rations')return 20;
  if(t.branch==='command')return army.some(u=>u.generalId&&!excluded(u))?5:0;
  const cls=t.branch==='logistics'?'depot':t.branch;
  const count=army.filter(u=>!excluded(u)&&UNIT_TYPES[u.typeId].unitClass===cls).length;
  return Math.min(12,count*3);
}

export function militaryPreview(id:string){
  if(movement.includes(id))return 'Hareket araştırmaları birlikte tur başına en fazla +1 hareket verir.';
  if(id==='nav_ironclad_fleet')return 'Üretim ve modernizasyon için Sv. 4 tersane gerekir.';
  if(id==='ind_bessemer_steel')return 'Zırhlı gemiler için Zırhlı Donanma araştırması gerekir.';
  if(['cmd_operations','cmd_staff_training','cmd_delegation'].includes(id))return 'Komuta alanı generalin karesini ve bitişik altı kareyi kapsar.';
  return '';
}
