import { getCityProvinceTileKeys } from './provinces.js';
import { findLongPath, legalStep } from '../hex/pathfinding.js';
import {ready} from './armyCommand.js';
import {supportScorer} from './frontManager.js';
import {organizeArmies} from './armyAI.js';
import { ArtilleryFacility, City, GameState, HexCoord, Unit } from '../types.js';
import { UNIT_TYPES } from '../../data/units.js';
import { getGeneralActiveSkill, getGeneralRuntime } from '../../data/generals.js';
import { hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { getReachableHexes } from '../hex/pathfinding.js';
import { canUnitAttack, canUnitAttackCity, previewCombat } from './combat.js';
import { areAtWar, getRelation, damagedWalls, sharesLandBorder } from './diplomacy.js';

export interface AIActionCallbacks {
  moveUnit: (unitId: string, target: HexCoord) => boolean;
  attackUnit: (attackerId: string, defenderId: string) => boolean;
  attackCity?: (unitId: string, cityId: string) => boolean;
  setStance: (unitId: string, stance: 'line' | 'square' | 'march') => boolean;
  useGeneralSkill: (unitId: string) => boolean;
  useArtilleryBarrage: (unitId: string, targetCoord: HexCoord) => boolean;
  embarkUnit?: (unitId: string) => boolean;
}

interface TacticalCache {
  unitByHex: Map<string, Unit>;
  enemies: Unit[];
  enemyShips: Unit[];
  enemyCities: City[];
  enemyPorts: City[];
  landingGroup?: { city: string; count: number };
  enemyFacilities: ArtilleryFacility[];
  myCities: City[];
  myShipyards: City[];
  homeThreats: number;
  threatenedMyCities: Array<{ city: City; threatDist: number }>;
}

/**
 * Katman 2 — V5 Taktik AI (Şehir Savunması + Garnizon Koruması + Barış Zamanı Sınır Yığınağı + Donanma):
 * 1) Savaş yokken `prepare_war` / `restore_core` planı varsa orduları gerçekten hedef sınıra yığar.
 * 2) Düşman tehdidi altındaki boş dost şehirleri (özellikle başkenti) öncelikle korur.
 * 3) Şehir savunan garnizon birliği canı azaldı diye şehri boş bırakıp kaçmaz!
 * 4) General aktif yetenekleri, Ağır Bombardıman ve donanma ablukası/tamiri yönetir.
 */
function needsRecovery(u:Unit) {
  return !!u.generalId && u.hp/u.maxHp < (u.supplyStatus==='red' ? .65 : .45);
}

function chargeScore(state:GameState,unit:Unit,target:Unit,cache:TacticalCache) {
  if(UNIT_TYPES[unit.typeId].unitClass!=='cavalry'||target.stance==='square')return 0;
  const t=state.tiles[hexKey(target.coord)];
  if(t?.terrain!=='plains'||t.cityId||target.embarked)return 0;
  const cls=UNIT_TYPES[target.typeId].unitClass;
  if(cls==='artillery')return cache.enemies.some(e=>e!==target && hexDistance(e.coord,target.coord)<=1)?32:70;
  return cls==='infantry'?25+35*(1-target.hp/target.maxHp):0;
}

function withdraw(state:GameState,u:Unit,cache:TacticalCache,actions:AIActionCallbacks,screen?:Unit[]) {
  const naval=UNIT_TYPES[u.typeId].unitClass==='naval';
  const bases=naval?cache.myShipyards:cache.myCities;
  const start=hexKey(u.coord);
  const home=state.tiles[start]?.cityId;
  if (home && state.cities[home]?.nationId===u.nationId) return;
  const safety=(c:HexCoord)=>{
    const t=state.tiles[hexKey(c)];
    const distance=getMinEnemyDist(c,cache.enemies);
    const support=screen?.length?getMinEnemyDist(c,screen):0;
    const exposure=cache.enemies.filter(e=>hexDistance(c,e.coord)<=UNIT_TYPES[e.typeId].range).length;
    return Math.min(5,distance)*10 - exposure*45 - getMinCityDist(c,bases)*7 - support*5 +
      (t.ownerNationId===u.nationId?14:0) + (t.cityId && state.cities[t.cityId].nationId===u.nationId?50:0);
  };
  let best=u.coord;
  for(const k of getReachableHexes(state,u,cache.unitByHex).keys()){
    const t=state.tiles[k];
    if(t.cityId && state.cities[t.cityId].nationId!==u.nationId)continue;
    if(u.embarked && t.terrain!=='water' && t.ownerNationId!==u.nationId)continue;
    if(screen && getMinEnemyDist(t.coord,cache.enemies)<getMinEnemyDist(u.coord,cache.enemies))continue;
    if(safety(t.coord)>safety(best))best=t.coord;
  }
  if(best!==u.coord && actions.moveUnit(u.id,best)){
    cache.unitByHex.delete(start);
    cache.unitByHex.set(hexKey(best),u);
  }
}

export function runTacticalAI(state: GameState, nationId: string, actions: AIActionCallbacks): void {
  organizeArmies(state,nationId);
  const hasAnyWar = state.turnOrder.some((other) => other !== nationId && areAtWar(state, nationId, other));
  if (!hasAnyWar) {
    const cache = buildTacticalCache(state,nationId);
    for (const u of Object.values(state.units)) {
      if (u.nationId !== nationId || !u.embarked || u.mpLeft <= 0) continue;
      const move = pickBestEmbarkedMoveHex(state,u,getReachableHexes(state,u,cache.unitByHex),cache,{alternative:null,score:0});
      const old = hexKey(u.coord);
      if (move && actions.moveUnit(u.id,move)) {
        cache.unitByHex.delete(old);
        cache.unitByHex.set(hexKey(u.coord),u);
      }
    }
    runPeacetimeBorderStaging(state, nationId, actions);
    return;
  }

  const cache = buildTacticalCache(state, nationId);
  const strategicMode = state.nations[nationId]?.strategicDirective?.mode ?? 'offense';
  const record = (u:Unit,goal:HexCoord,success:boolean,alternative:HexCoord|null,reason:string|null)=>{
    if(!state.decisionLog) return;
    const army=Object.values(state.armies??{}).find(a=>a.commanderUnitId===u.id||a.memberUnitIds.includes(u.id));
    const target=army?.targetCityId && state.cities[army.targetCityId];
    const distance=target?hexDistance(u.coord,target.coord):null;
    state.decisionLog.push({turn:state.turn,nationId,unit:u.id,army:army?.id??null,target:army?.targetCityId??null,
      front:army?.frontId??null,alternative,reason,action:reason==='hold'?'hold':'move',
      eta:distance===null?null:Math.ceil(distance/Math.max(1,u.maxMp)),goal,success,
      risk:cache.enemies.filter(e=>hexDistance(goal,e.coord)<=e.maxMp+UNIT_TYPES[e.typeId].range).length,
      ready:myUnits.filter(v=>v.hp>=v.maxHp*.55&&!v.routedTurns&&!v.upgradingTo&&v.supplyStatus!=='red').length});
    if(state.decisionLog.length>1000)state.decisionLog.shift();
  };
  const myUnits: Unit[] = [];
  for (const u of Object.values(state.units)) {
    if (u.nationId === nationId) myUnits.push(u);
  }
  if (myUnits.length === 0) return;

  const priorityOrder: Record<string, number> = {
    artillery: 0,
    naval: 1,
    skirmisher: 2,
    infantry: 3,
    cavalry: 4,
    depot: 5,
  };
  myUnits.sort(
    (a, b) =>
      (priorityOrder[UNIT_TYPES[a.typeId]?.unitClass ?? 'infantry'] ?? 3) -
      (priorityOrder[UNIT_TYPES[b.typeId]?.unitClass ?? 'infantry'] ?? 3)
  );

  const orders = planReinforcements(state,nationId,cache);
  for (const unitRef of myUnits) {
    const unit = state.units[unitRef.id];
    if (!unit || unit.routedTurns > 0 || unit.upgradingTo) continue;
    const def = UNIT_TYPES[unit.typeId];
    if (!def) continue;

    // 0) Kare düzenindeyse ve çevrede savaşta olunan düşman süvarisi yoksa Hat düzenine dön
    if (unit.stance === 'square') {
      const nearWarCav = hexNeighbors(unit.coord).some((n) => {
        const e = cache.unitByHex.get(hexKey(n));
        return Boolean(e && areAtWar(state, nationId, e.nationId) && UNIT_TYPES[e.typeId]?.unitClass === 'cavalry');
      });
      if (!nearWarCav) {
        actions.setStance(unit.id, 'line');
      }
    }

    const order = orders.get(unit.id);
    if (order) {
      const reachable=getReachableHexes(state,unit,cache.unitByHex);
      const old=hexKey(unit.coord);
      const goal=order.path.slice(1).reverse().find(p=>reachable.has(hexKey(p)));
      if (goal) {
        const moved=actions.moveUnit(unit.id,goal);
        record(unit,goal,moved,null,'defend '+order.city.id);
        if (moved) {
          cache.unitByHex.delete(old);
          cache.unitByHex.set(hexKey(unit.coord),unit);
        }
      }
      const target=pickBestAttackTarget(state,unit,cache);
      if (target && actions.attackUnit(unit.id,target.id)) refreshEnemyListAfterCombat(state,nationId,cache);
      continue;
    }
    if(needsRecovery(unit)){
      withdraw(state,unit,cache,actions);
      continue;
    }
    if(def.unitClass==='artillery' && !unit.embarked && getMinEnemyDist(unit.coord,cache.enemies)<=3){
      const screen=[...cache.unitByHex.values()].filter(v=>v.nationId===nationId&&!v.embarked&&!v.routedTurns &&
        ['infantry','skirmisher','cavalry'].includes(UNIT_TYPES[v.typeId].unitClass));
      if(getMinEnemyDist(unit.coord,screen)>2){
        const shot=pickBestAttackTarget(state,unit,cache);
        if(shot && !previewCombat(state,unit,shot).canCounter && actions.attackUnit(unit.id,shot.id)){
          refreshEnemyListAfterCombat(state,nationId,cache);
        }else withdraw(state,unit,cache,actions,screen);
        continue;
      }
    }
    // 0.5) Savunma / iyileştirme / yürüyüş amaçlı General aktif yeteneği
    maybeTriggerPreMoveGeneralSkill(state, unit, cache, actions);

    // 1) Seviye IV Topçu: Ağır Bombardıman fırsatı (Kale veya kalabalık hedef)
    if (!unit.embarked && def.specialAbility === 'heavy_bombardment' && (unit.specialAbilityCooldown ?? 0) === 0 && !unit.hasAttacked) {
      const barrageCoord = pickHeavyBarrageTarget(state, unit, cache);
      if (barrageCoord) {
        if (actions.useArtilleryBarrage(unit.id, barrageCoord)) {
          refreshEnemyListAfterCombat(state, nationId, cache);
          continue;
        }
      }
    }

    // 2) Mevcut pozisyondan iyi saldırı (Topçu & Donanma öncelikli; Savunma modunda temkinli)
    const immediateTarget = unit.embarked ? null : pickBestAttackTarget(state, unit, cache);
    const minAttackHpRatio = strategicMode === 'defense' ? 0.6 : 0.5;
    if (immediateTarget && (def.unitClass==='artillery'||def.unitClass==='naval'||
      previewCombat(state,unit,immediateTarget).expectedDamage>=immediateTarget.hp || unit.hp>=unit.maxHp*minAttackHpRatio)) {
      maybeTriggerAttackGeneralSkill(state, unit, actions);
      if (actions.attackUnit(unit.id, immediateTarget.id)) {
        refreshEnemyListAfterCombat(state, nationId, cache);
        continue;
      }
    }
    // 2b) Boş düşman şehrinin surları ayaktaysa mevcut konumdan kuşatma saldırısı yap
    if (!unit.embarked && !immediateTarget && actions.attackCity) {
      const siegeCity = pickBestSiegeCityTarget(state, unit, cache);
      if (siegeCity && (def.unitClass === 'artillery' || def.unitClass === 'naval' || unit.hp >= unit.maxHp * 0.45)) {
        if (actions.attackCity(unit.id, siegeCity.id)) continue;
      }
    }

    // 2.5) Amfibi Çıkarma: Savunma modunda deniz aşırı riske girme; Taarruz modunda düşman kıyılarına çık!
    if (
      strategicMode !== 'defense' &&
      !unit.embarked &&
      def.unitClass !== 'naval' &&
      actions.embarkUnit &&
      shouldEmbarkForOverseasAssault(state, unit, cache)
    ) {
      const oldKey = hexKey(unit.coord);
      if (actions.embarkUnit(unit.id)) {
        cache.unitByHex.delete(oldKey);
        const embarked = state.units[unit.id];
        if (embarked) cache.unitByHex.set(hexKey(embarked.coord), embarked);
      }
    }

    // 3) Hareket hedefi seçimi (önceden hesaplanmış unitByHex ile hızlı Dijkstra!)
    const activeUnit = state.units[unit.id];
    if (!activeUnit) continue;
    const reachable = getReachableHexes(state, activeUnit, cache.unitByHex);
    if (reachable.size > 0) {
      const ranking:{alternative:HexCoord|null;score:number}={alternative:null,score:-Infinity};
      const bestMove =
        def.unitClass === 'naval'
          ? pickBestNavalMoveHex(state, activeUnit, reachable, cache, ranking)
          : activeUnit.embarked
            ? pickBestEmbarkedMoveHex(state, activeUnit, reachable, cache, ranking)
            : pickBestLandMoveHex(state, activeUnit, reachable, cache, ranking);
      if(!bestMove) record(activeUnit,activeUnit.coord,true,ranking.alternative,'hold');
      if (bestMove) {
        const oldKey = hexKey(activeUnit.coord);
        const movedOk=actions.moveUnit(activeUnit.id,bestMove);
        record(activeUnit,bestMove,movedOk,ranking.alternative,movedOk?null:'move rejected');
        if (movedOk) {
          cache.unitByHex.delete(oldKey);
          const moved = state.units[activeUnit.id];
          if (moved) cache.unitByHex.set(hexKey(moved.coord), moved);
        }
      }
    }

    // 4) Hareket sonrası Ağır Bombardıman veya normal saldırı
    const freshUnit = state.units[unit.id];
    if (!freshUnit) continue;

    if (
      def.specialAbility === 'heavy_bombardment' &&
      (freshUnit.specialAbilityCooldown ?? 0) === 0 &&
      !freshUnit.hasAttacked
    ) {
      const barrageCoord = pickHeavyBarrageTarget(state, freshUnit, cache);
      if (barrageCoord && actions.useArtilleryBarrage(freshUnit.id, barrageCoord)) {
        refreshEnemyListAfterCombat(state, nationId, cache);
        continue;
      }
    }

    if (freshUnit.embarked) continue;
    const postMoveTarget = pickBestAttackTarget(state, freshUnit, cache);
    if (postMoveTarget) {
      maybeTriggerAttackGeneralSkill(state, freshUnit, actions);
      if (actions.attackUnit(freshUnit.id, postMoveTarget.id)) {
        refreshEnemyListAfterCombat(state, nationId, cache);
      }
    } else if (actions.attackCity) {
      const postSiegeCity = pickBestSiegeCityTarget(state, freshUnit, cache);
      if (postSiegeCity) {
        actions.attackCity(freshUnit.id, postSiegeCity.id);
      }
    }

    // 5) Tur sonu Kare Düzeni kontrolü (yalnızca SAVAŞTA olunan düşman süvarisine karşı!)
    const endUnit = state.units[unit.id];
    if (endUnit && def.canSquare && !endUnit.hasAttacked) {
      const threatCav = hexNeighbors(endUnit.coord).some((n) => {
        const e = cache.unitByHex.get(hexKey(n));
        return Boolean(e && areAtWar(state, nationId, e.nationId) && UNIT_TYPES[e.typeId]?.unitClass === 'cavalry');
      });
      if (threatCav) {
        actions.setStance(endUnit.id, 'square');
      }
    }
  }
}

export function planReinforcements(state:GameState,id:string,cache=buildTacticalCache(state,id)) {
  const orders = new Map<string,{city:City;path:HexCoord[]}>();
  const land = [...cache.unitByHex.values()].filter(u=>u.nationId===id && !u.embarked &&
    !u.routedTurns && !u.upgradingTo && !['naval','depot'].includes(UNIT_TYPES[u.typeId].unitClass));
  const isDefenseMode = state.nations[id]?.strategicDirective?.mode === 'defense';
  const home = cache.threatenedMyCities.filter(({city,threatDist}) =>
    city.nationId===id && (damagedWalls(city) || threatDist <= (city.isCapital ? (isDefenseMode ? 8 : 7) : (isDefenseMode ? 6 : 5))));
  const available = land.filter(u=>u.mpLeft>0 && !u.isHomelandMilitia && !needsRecovery(u) &&
    !home.some(t=>hexDistance(t.city.coord,u.coord)<=1) &&
    !cache.enemyCities.some(c=>hexDistance(c.coord,u.coord)<=1 || canUnitAttackCity(state,u,c)));
  for (const {city} of home) {
    if (land.some(u=>hexDistance(u.coord,city.coord)<=1)) continue;
    const close=cache.enemies.filter(e=>hexDistance(e.coord,city.coord)<=8);
    const needed=city.isCapital || close.length>=2 ? 2 : 1;
    let assigned=0;
    const distance=(u:Unit)=>hexDistance(u.coord,city.coord);
    for (const u of available.sort((a,b)=>distance(a)-distance(b))) {
      if (orders.has(u.id)) continue;
      const goals=hexNeighbors(city.coord).sort((a,b)=>hexDistance(a,u.coord)-hexDistance(b,u.coord));
      if (!assigned) goals.unshift(city.coord);
      for (const goal of goals) {
        const path=findLongPath(state,u,goal);
        if (!path.length) continue;
        orders.set(u.id,{city,path});
        assigned++;
        break;
      }
      if (assigned>=needed) break;
    }
  }
  return orders;
}

export function mayEmbark(state:GameState,id:string,threats:number) {
  if (id==='britain') return true;
  if (threats>0) return false;
  if (!state.turnOrder.some(n=>n!==id && areAtWar(state,id,n) && sharesLandBorder(state,id,n))) return true;
  const land=Object.values(state.units).filter(u=>u.nationId===id && UNIT_TYPES[u.typeId].unitClass!=='naval');
  return land.filter(u=>u.embarked).length < Math.min(2,Math.floor(land.length/5));
}

function buildTacticalCache(state: GameState, nationId: string): TacticalCache {
  const unitByHex = new Map<string, Unit>();
  const enemies: Unit[] = [];
  const enemyShips: Unit[] = [];
  for (const u of Object.values(state.units)) {
    unitByHex.set(hexKey(u.coord), u);
    if (areAtWar(state, nationId, u.nationId)) {
      enemies.push(u);
      if (UNIT_TYPES[u.typeId]?.unitClass === 'naval') enemyShips.push(u);
    }
  }

  const enemyCities: City[] = [];
  const enemyPorts: City[] = [];
  const myCities: City[] = [];
  const myShipyards: City[] = [];
  for (const c of Object.values(state.cities)) {
    if (c.nationId === nationId) {
      myCities.push(c);
      if (c.isPort && (c.shipyardLevel ?? 0) >= 1) myShipyards.push(c);
    } else if (areAtWar(state, nationId, c.nationId)) {
      enemyCities.push(c);
      if (c.isPort) enemyPorts.push(c);
    }
  }

  const enemyFacilities: ArtilleryFacility[] = [];
  for (const f of Object.values(state.facilities ?? {})) {
    if (areAtWar(state, nationId, f.nationId)) enemyFacilities.push(f);
  }

  const threatenedMyCities: Array<{ city: City; threatDist: number }> = [];
  for (const c of myCities) {
    const d = getMinEnemyDist(c.coord, enemies);
    if (d <= 8 || damagedWalls(c)) {
      threatenedMyCities.push({ city: c, threatDist: d });
    }
  }
  const homeThreats = threatenedMyCities.length;
  // Hamî devlet (ör. Fransa), saldırı altındaki vasalının (ör. Ren / İtalya) şehirlerini de savunmaya birlik gönderir!
  if (enemies.length > 0) {
    for (const c of Object.values(state.cities)) {
      if (c.nationId === nationId || state.nations[c.nationId]?.overlordId !== nationId) continue;
      const vRel = getRelation(state, nationId, c.nationId);
      if (vRel) vRel.militaryAccess = true;
      const d = getMinEnemyDist(c.coord, enemies);
      if (d <= 8 || damagedWalls(c)) {
        threatenedMyCities.push({ city: c, threatDist: d + 1 });
      }
    }
  }
  const border = new Set<string>();
  for (const {city} of threatenedMyCities) {
    if (city.isPort) continue;
    const touchesForeignLand = getCityProvinceTileKeys(state,city.id).some(key =>
      hexNeighbors(state.tiles[key].coord).some(p=>{
        const n=state.tiles[hexKey(p)];
        return n && n.terrain!=='water' && n.ownerNationId && n.ownerNationId!==city.nationId;
      }));
    if (touchesForeignLand) border.add(city.id);
  }
  const priority = (c:City)=>Number(c.isCapital)*4 + Number(damagedWalls(c))*2 + Number(c.isPort || border.has(c.id));
  threatenedMyCities.sort((a,b)=>priority(b.city)-priority(a.city) || a.threatDist-b.threatDist);

  return {
    unitByHex,
    enemies,
    enemyShips,
    enemyCities,
    enemyPorts,
    enemyFacilities,
    myCities,
    myShipyards,
    threatenedMyCities, homeThreats,
  };
}

/**
 * Barış Zamanı Gerçek Sınır Yığınağı:
 * Sefer planına veya millî hedefe göre dost topraklarda ve sahipsiz arazide toplanır.
 */
function runPeacetimeBorderStaging(state: GameState, nationId: string, actions: AIActionCallbacks): void {
  const nation = state.nations[nationId];
  // V14: Barış zamanı önleyici sınır garnizonu — ittifak olmayan komşu şehrin <=4 karesine >=2 birlik yığarsa şehri boş bırakma!
  {
    const unitByHex = new Map<string, Unit>();
    const myUnits: Unit[] = [];
    const foreignThreatUnits: Unit[] = [];
    for (const u of Object.values(state.units)) {
      unitByHex.set(hexKey(u.coord), u);
      const cls = UNIT_TYPES[u.typeId]?.unitClass;
      if (!cls || cls === 'naval' || cls === 'depot') continue;
      if (u.nationId === nationId) {
        if (!needsRecovery(u) && !u.embarked && !u.upgradingTo && u.routedTurns === 0 && u.mpLeft > 0) {
          myUnits.push(u);
        }
      } else {
        const rel = getRelation(state, nationId, u.nationId);
        const isPartner = Boolean(
          rel?.allied ||
            (rel?.truceTurns ?? 0) > 0 ||
            (rel?.nonAggressionTurns ?? 0) > 0 ||
            state.nations[u.nationId]?.overlordId === nationId ||
            state.nations[nationId]?.overlordId === u.nationId
        );
        if (!isPartner && !u.embarked && u.routedTurns === 0) {
          foreignThreatUnits.push(u);
        }
      }
    }
    if (foreignThreatUnits.length >= 2 && myUnits.length > 0) {
      const myCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
      const alertRange = nation?.strategicDirective?.mode === 'defense' ? 6 : 4;
      const guardedSet = new Set<string>();
      for (const city of myCities) {
        const buildup = foreignThreatUnits.filter((f) => hexDistance(f.coord, city.coord) <= alertRange).length;
        if (buildup < 2) continue;
        const hasGuard = [...unitByHex.values()].some(
          (u) => u.nationId === nationId && hexDistance(u.coord, city.coord) <= 1 && UNIT_TYPES[u.typeId]?.unitClass !== 'naval'
        );
        if (hasGuard) {
          guardedSet.add(city.id);
          continue;
        }
        const candidate = myUnits
          .filter((u) => {
            const cur = state.tiles[hexKey(u.coord)];
            return !(cur?.cityId && guardedSet.has(cur.cityId));
          })
          .sort((a, b) => hexDistance(a.coord, city.coord) - hexDistance(b.coord, city.coord))[0];
        if (!candidate) continue;
        const reachable = getReachableHexes(state, candidate, unitByHex);
        if (reachable.size === 0) continue;
        let bestCoord: HexCoord | null = null;
        let bestDist = hexDistance(candidate.coord, city.coord);
        for (const key of reachable.keys()) {
          const tile = state.tiles[key];
          if (!tile || (tile.ownerNationId && tile.ownerNationId !== nationId)) continue;
          const d = hexDistance(tile.coord, city.coord);
          if (d < bestDist) {
            bestDist = d;
            bestCoord = tile.coord;
          }
        }
        if (bestCoord) {
          const oldKey = hexKey(candidate.coord);
          if (actions.moveUnit(candidate.id, bestCoord)) {
            unitByHex.delete(oldKey);
            const moved = state.units[candidate.id];
            if (moved) unitByHex.set(hexKey(moved.coord), moved);
            guardedSet.add(city.id);
          }
        }
      }
    }
  }

  const plan = nation?.currentPlan;
  if (plan?.type==='recover_economy' || (nation.hunger??0)>=25) return;
  const ambition=nation.ambitions?.find(a=>a.tier==='primary'&&!a.completed);
  const planned=plan?.type==='prepare_war'||plan?.type==='restore_core';
  const targetId = planned ? plan.targetId : ambition?.targetNationId;
  if (!targetId || targetId === nationId) return;

  const rel=getRelation(state,nationId,targetId);
  if(!rel || rel.allied || rel.truceTurns>0 || rel.nonAggressionTurns) return;
  const claim=ambition?.targetCityIds.map(id=>state.cities[id]).find(c=>c?.nationId===targetId&&!c.isCapital);
  if(!planned && !claim) return;
  const targetCities = claim?[claim]:Object.values(state.cities).filter((c) => c.nationId === targetId);
  if (targetCities.length === 0) return;

  const unitByHex = new Map<string, Unit>();
  const myLandUnits: Unit[] = [];
  for (const u of Object.values(state.units)) {
    unitByHex.set(hexKey(u.coord), u);
    if (
      u.nationId === nationId &&
      !needsRecovery(u) && !u.embarked && !u.upgradingTo &&
      u.routedTurns === 0 &&
      UNIT_TYPES[u.typeId]?.unitClass !== 'naval' &&
      UNIT_TYPES[u.typeId]?.unitClass !== 'depot'
    ) {
      myLandUnits.push(u);
    }
  }
  if (myLandUnits.length < 2) return;
  myLandUnits.sort((a,b)=>getMinCityDist(a.coord,targetCities)-getMinCityDist(b.coord,targetCities));

  // En fazla 5 birliği hedef sınıra kaydır (diğer şehirlerde savunma bırak!)
  let movedCount = 0;
  for (const unit of myLandUnits) {
    if (movedCount >= Math.min(5,myLandUnits.length-1)) break;
    const curDist = getMinCityDist(unit.coord, targetCities);
    if (curDist <= 4) continue; // Zaten sınırda hazır!

    const curTile = state.tiles[hexKey(unit.coord)];
    const onCapital = Boolean(curTile?.cityId && state.cities[curTile.cityId]?.isCapital);
    if (onCapital && myLandUnits.length <= 4) continue;

    const reachable = getReachableHexes(state, unit, unitByHex);
    if (reachable.size === 0) continue;

    let bestCoord: HexCoord | null = null;
    let bestDist = curDist;
    for (const key of reachable.keys()) {
      const tile = state.tiles[key];
      if (!tile || (tile.ownerNationId && tile.ownerNationId !== nationId)) continue;
      const d = getMinCityDist(tile.coord, targetCities);
      if (d < bestDist) {
        bestDist = d;
        bestCoord = tile.coord;
      }
    }
    if (bestCoord) {
      const oldKey = hexKey(unit.coord);
      if (actions.moveUnit(unit.id, bestCoord)) {
        unitByHex.delete(oldKey);
        const moved = state.units[unit.id];
        if (moved) unitByHex.set(hexKey(moved.coord), moved);
        movedCount++;
      }
    }
  }
}

function refreshEnemyListAfterCombat(state: GameState, nationId: string, cache: TacticalCache): void {
  cache.unitByHex.clear();
  cache.enemies.length = 0;
  cache.enemyShips.length = 0;
  for (const u of Object.values(state.units)) {
    cache.unitByHex.set(hexKey(u.coord), u);
    if (areAtWar(state, nationId, u.nationId)) {
      cache.enemies.push(u);
      if (UNIT_TYPES[u.typeId]?.unitClass === 'naval') cache.enemyShips.push(u);
    }
  }
}

function maybeTriggerPreMoveGeneralSkill(
  state: GameState,
  unit: Unit,
  cache: TacticalCache,
  actions: AIActionCallbacks
): void {
  if (!unit.generalId) return;
  const rt = getGeneralRuntime(state, unit.nationId, unit.generalId);
  if (rt.activeSkillCooldown > 0) return;
  const skill = getGeneralActiveSkill(unit.generalId);

  if (skill.id === 'field_hospital') {
    if (unit.hp < unit.maxHp * 0.72) {
      actions.useGeneralSkill(unit.id);
    }
  } else if (skill.id === 'rally_banner') {
    if (unit.morale < 65) {
      actions.useGeneralSkill(unit.id);
    }
  } else if (skill.id === 'last_stand') {
    const nearEnemy = hexNeighbors(unit.coord).some((n) => {
      const e = cache.unitByHex.get(hexKey(n));
      return Boolean(e && areAtWar(state, unit.nationId, e.nationId));
    });
    if (nearEnemy && unit.hp < unit.maxHp * 0.58) {
      actions.useGeneralSkill(unit.id);
    }
  } else if (skill.id === 'forced_march') {
    const minDist = getMinEnemyDist(unit.coord, cache.enemies);
    if (minDist >= 4 && minDist <= 8) {
      actions.useGeneralSkill(unit.id);
    }
  }
}

function maybeTriggerAttackGeneralSkill(state: GameState, unit: Unit, actions: AIActionCallbacks): void {
  if (!unit.generalId) return;
  const rt = getGeneralRuntime(state, unit.nationId, unit.generalId);
  if (rt.activeSkillCooldown > 0) return;
  const skill = getGeneralActiveSkill(unit.generalId);
  const cls = UNIT_TYPES[unit.typeId]?.unitClass;

  if (skill.id === 'grand_barrage' && (cls === 'artillery' || cls === 'naval')) {
    actions.useGeneralSkill(unit.id);
  } else if (skill.id === 'cavalry_charge' && cls === 'cavalry') {
    actions.useGeneralSkill(unit.id);
  }
}

function pickHeavyBarrageTarget(state: GameState, unit: Unit, cache: TacticalCache): HexCoord | null {
  const def = UNIT_TYPES[unit.typeId];
  let best: HexCoord | null = null;
  let bestScore = 0;

  for (const e of cache.enemies) {
    const d = hexDistance(unit.coord, e.coord);
    if (d < 1 || d > def.range) continue;
    let score = 20;
    const tile = state.tiles[hexKey(e.coord)];
    const city = tile?.cityId ? state.cities[tile.cityId] : null;
    if(tile?.redoubt?.nationId===e.nationId && tile.redoubt.hp>0)score+=10*tile.redoubt.level;
    if (city && city.buildings.includes('star_fort') && (city.fortHp ?? 0) > 0) score += 45;
    for (const n of hexNeighbors(e.coord)) {
      const adj = cache.unitByHex.get(hexKey(n));
      if (adj && areAtWar(state, unit.nationId, adj.nationId)) score += 18;
    }
    if (score > bestScore) {
      bestScore = score;
      best = e.coord;
    }
  }
  return bestScore >= 36 ? best : null;
}

/** V14: Bir düşman şehrine koordineli taarruz pozisyonundaki dost/müttefik muharip birlik sayısını hesaplar */
export function countFriendlyCityAttackers(
  state: GameState,
  nationId: string,
  cityCoord: HexCoord,
  cache: TacticalCache
): number {
  const cityTile = state.tiles[hexKey(cityCoord)];
  const city = cityTile?.cityId ? state.cities[cityTile.cityId] : null;
  let count = 0;
  for (const u of cache.unitByHex.values()) {
    if (u.routedTurns > 0 || u.upgradingTo || u.embarked) continue;
    if (u.nationId !== nationId && (!city || !areAtWar(state, u.nationId, city.nationId))) continue;
    const uDef = UNIT_TYPES[u.typeId];
    if (!uDef || uDef.attack <= 0 || uDef.unitClass === 'depot') continue;
    const d = hexDistance(u.coord, cityCoord);
    const effectiveRange =
      uDef.unitClass === 'artillery'
        ? Math.max(2, uDef.range + 1)
        : uDef.unitClass === 'naval'
          ? Math.max(1, uDef.range)
          : 2;
    if (d >= 1 && d <= effectiveRange) count++;
  }
  return count;
}

/** V14: Yapay zekâ garnizonlu/surlu şehre tek yakın mesafe birlikle intihar saldırısı yapmaz */
export function canAssaultCityTarget(
  state: GameState,
  unit: Unit,
  city: City,
  cache: TacticalCache,
  targetUnit?: Unit | null
): boolean {
  const def = UNIT_TYPES[unit.typeId];
  if (!def || def.attack <= 0) return false;
  if (def.unitClass === 'artillery' || def.unitClass === 'naval') return true;
  if (!targetUnit && (city.fortHp ?? 0) <= 0) return true;
  if (targetUnit && previewCombat(state, unit, targetUnit).expectedDamage >= targetUnit.hp) return true;
  return countFriendlyCityAttackers(state, unit.nationId, city.coord, cache) >= 2;
}

function pickBestAttackTarget(state: GameState, unit: Unit, cache: TacticalCache): Unit | null {
  const def = UNIT_TYPES[unit.typeId];
  if (!def || def.attack <= 0 || unit.hasAttacked) return null;

  let best: Unit | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < cache.enemies.length; i++) {
    const enemy = cache.enemies[i];
    if (hexDistance(unit.coord, enemy.coord) > def.range) continue;
    if (!canUnitAttack(state, unit, enemy)) continue;

    const enemyTile = state.tiles[hexKey(enemy.coord)];
    const enemyCity = enemyTile?.cityId ? state.cities[enemyTile.cityId] : null;
    let coordinatedCityBonus = 0;
    if (enemyCity && areAtWar(state, unit.nationId, enemyCity.nationId)) {
      if (!canAssaultCityTarget(state, unit, enemyCity, cache, enemy)) continue;
      if (countFriendlyCityAttackers(state, unit.nationId, enemyCity.coord, cache) >= 2) {
        coordinatedCityBonus = 18;
      }
    }

    const preview = previewCombat(state, unit, enemy);
    const killBonus = preview.expectedDamage >= enemy.hp ? 60 : 0;
    const score =
      preview.expectedDamage * 1.5 +
      preview.expectedMoraleDamage * 0.6 +
      chargeScore(state,unit,enemy,cache) + killBonus + coordinatedCityBonus + (1-enemy.hp/enemy.maxHp)*25 -
      preview.expectedCounterDamage;
    if (score > bestScore) {
      bestScore = score;
      best = enemy;
    }
  }
  return bestScore > -5 ? best : null;
}

function getMinEnemyDist(coord: HexCoord, enemies: Unit[]): number {
  let minD = 99;
  for (let i = 0; i < enemies.length; i++) {
    const d = hexDistance(coord, enemies[i].coord);
    if (d < minD) minD = d;
  }
  return minD;
}

function getMinCityDist(coord: HexCoord, cities: City[]): number {
  let minD = 99;
  for (let i = 0; i < cities.length; i++) {
    const d = hexDistance(coord, cities[i].coord);
    if (d < minD) minD = d;
  }
  return minD;
}

export function homeDefenseBias(from:HexCoord,to:HexCoord,threats:City[]) {
  if (threats.length<2) return 0;
  const delta=getMinCityDist(to,threats)-getMinCityDist(from,threats);
  return delta>0 ? -180 : delta<0 ? 35 : 0;
}

function pickBestLandMoveHex(
  state: GameState,
  unit: Unit,
  reachable: Map<string, number>,
  cache: TacticalCache,
  ranking:{alternative:HexCoord|null;score:number}
): HexCoord | null {
  const def = UNIT_TYPES[unit.typeId];
  const curTile = state.tiles[hexKey(unit.coord)];
  const curCity = curTile?.cityId ? state.cities[curTile.cityId] : null;
  const defendingOwnCity = Boolean(curCity && curCity.nationId === unit.nationId);
  const enemyNearCurCity = defendingOwnCity ? getMinEnemyDist(unit.coord, cache.enemies) : 99;

  const enemyCanStrikeCurCity =
    defendingOwnCity &&
    cache.enemies.some(
      (e) => !e.routedTurns && !e.upgradingTo && hexDistance(e.coord, unit.coord) <= Math.max(4, e.maxMp + 1)
    );

  // Kuşatma veya süvari akını menzilindeki garnizon şehri boş bırakıp çıkamaz!
  const guarding = defendingOwnCity && (enemyNearCurCity <= 4 || enemyCanStrikeCurCity) && def.unitClass !== 'depot';
  const screened=guarding && [...cache.unitByHex.values()].some(v=>v.id!==unit.id &&
    v.nationId===unit.nationId && ready(v) && UNIT_TYPES[v.typeId].unitClass!=='naval' &&
    hexDistance(unit.coord,v.coord)<=2);
  const sortie=guarding && !curCity?.isCapital && ready(unit) && unit.hp>=unit.maxHp*.7 &&
    enemyNearCurCity>1 && !unit.hasAttacked;
  if(guarding && curCity?.isCapital) return null;

  // Tehdit altındaki BOŞ dost şehirleri bul (bir atlı gelip 3 şehri süpürmesin!)
  const pressured = cache.homeThreats>=2 && !guarding
    ? cache.threatenedMyCities.filter(t=>t.city.nationId===unit.nationId).map(t=>t.city) : [];
  const unguardedThreatenedCities = cache.threatenedMyCities.filter(
    (entry) => !cache.unitByHex.has(hexKey(entry.city.coord))
  );

  // Şehir savunmayan birlikler çok yıprandıysa en yakın dost şehre çekilebilir
  const retreating =
    !defendingOwnCity &&
    (unit.supplyStatus === 'red' || unit.hp / Math.max(1, unit.maxHp) < 0.28);

  // Bütün hedef kareler için aynı olan bilgiler yalnızca bir kez hesaplanır
  const attackersNear = new Map<string, number>();
  const attackersNearCity = (ec: City): number => {
    let n = attackersNear.get(ec.id);
    if (n === undefined) attackersNear.set(ec.id, (n = countFriendlyCityAttackers(state, unit.nationId, ec.coord, cache)));
    return n;
  };
  const marching = !retreating && !unit.isHomelandMilitia && def.unitClass !== 'depot';
  const raiders = marching ? cache.enemies.filter((e) => getMinCityDist(e.coord, cache.myCities) <= 3) : [];
  // V14: Kara sınırı olan düşman şehirleri varsa kara ordusu deniz aşırı hedef için kıyıda yığılmasın
  const landNeighbors = new Set(
    (marching ? [...new Set(cache.enemyCities.map((ec) => ec.nationId))] : []).filter((id) => sharesLandBorder(state, unit.nationId, id))
  );
  const landBorderCities = cache.enemyCities.filter((ec) => landNeighbors.has(ec.nationId));
  const navTargets = landBorderCities.length > 0 ? landBorderCities : cache.enemyCities;
  const lostCoreTargets = navTargets.filter((ec) => ec.coreNationId === unit.nationId);
  const seeksCoast =
    unit.nationId === 'britain' && cache.enemyCities.length > 0 && getMinEnemyDist(unit.coord, cache.enemies) > 6;

  const support = supportScorer(state, unit, cache.enemies);

  let bestCoord: HexCoord | null = null;
  let bestScore = defendingOwnCity && enemyNearCurCity <= 6 ? 35 : -Infinity;

  for (const key of reachable.keys()) {
    const tile = state.tiles[key];
    if (!tile) continue;
    const c = tile.coord;
    let score = 0;
    if(def.unitClass==='cavalry'){
      score+=Math.max(0,...cache.enemies.filter(e=>hexDistance(c,e.coord)===1).map(e=>chargeScore(state,unit,e,cache)));
    }
    if(guarding){
      const captures=tile.cityId && areAtWar(state,unit.nationId,state.cities[tile.cityId]?.nationId);
      if(!captures){
        if(!sortie)continue;
        const mover={...unit,coord:c};
        const viable=cache.enemies.some(e=>{
          if(!canUnitAttack(state,mover,e))return false;
          const shot=previewCombat(state,mover,e);
          if(shot.expectedCounterDamage>=unit.hp*.5)return false;
          if(screened && hexDistance(c,unit.coord)<=2)return true;
          // Without relief, leave only to remove the sole immediate threat.
          return shot.expectedDamage>=e.hp && !cache.enemies.some(v=>v.id!==e.id &&
            !v.upgradingTo && !v.routedTurns && hexDistance(v.coord,unit.coord)<=v.maxMp);
        });
        if(!viable)continue;
      }
    }

    if (retreating) {
      const minHomeDist = getMinCityDist(c, cache.myCities);
      score += (12 - minHomeDist) * 15;
      // Boş dost şehrin tam üstüne girerse hem iyileşir hem garnizon olur!
      if (tile.cityId && state.cities[tile.cityId]?.nationId === unit.nationId) {
        score += 45;
      }
    } else if (unit.isHomelandMilitia) {
      // V5 Vatan Savunması Milisi: anavatan şehirlerini korur ve işgalciye karşı koyar!
      const homeCity = unit.homeCityId ? state.cities[unit.homeCityId] : null;
      if (homeCity) {
        const dHome = hexDistance(c, homeCity.coord);
        score += (4 - dHome) * 14;
        if (dHome === 0 && !cache.unitByHex.has(hexKey(homeCity.coord))) score += 60;
      }
      if (cache.enemies.length > 0) {
        const minEnemyDist = getMinEnemyDist(c, cache.enemies);
        score += (8 - minEnemyDist) * 6;
      }
    } else if (def.unitClass === 'depot') {
      // V14: İkmal birliği cephede ilerleyen veya ikmali zayıflayan dost muharip birlikleri 1-2 kare geriden takip eder
      const minEnemyDist = getMinEnemyDist(c, cache.enemies);
      score += minEnemyDist <= 1 ? -65 : minEnemyDist === 2 ? 18 : minEnemyDist <= 4 ? 28 : (10 - minEnemyDist) * 2;
      const alliesToSupport = [...cache.unitByHex.values()].filter(
        (v) =>
          v.id !== unit.id &&
          v.nationId === unit.nationId &&
          !v.embarked &&
          !['depot', 'naval'].includes(UNIT_TYPES[v.typeId]?.unitClass) &&
          (v.supplyStatus !== 'green' ||
            (cache.enemyCities.length > 0 && getMinCityDist(v.coord, cache.enemyCities) <= 5) ||
            (cache.enemies.length > 0 && getMinEnemyDist(v.coord, cache.enemies) <= 4))
      );
      if (alliesToSupport.length > 0) {
        let bestSupport = -Infinity;
        for (const ally of alliesToSupport) {
          const dAlly = hexDistance(c, ally.coord);
          const urgency = ally.supplyStatus === 'red' ? 35 : ally.supplyStatus === 'yellow' ? 22 : 12;
          const s = (dAlly >= 1 && dAlly <= 2 ? 42 : Math.max(0, 28 - dAlly * 4)) + urgency;
          if (s > bestSupport) bestSupport = s;
        }
        score += bestSupport;
      }
    } else {
      // 1) TEHDİT ALTINDAKİ BOŞ DOST ŞEHRİ KORUMA (Başkent +175, normal şehir +140!)
      for (const entry of unguardedThreatenedCities) {
        const dToCity = hexDistance(c, entry.city.coord);
        if (dToCity === 0) {
          score += entry.city.isCapital ? 175 : 140;
          break;
        } else if (dToCity <= 2 && entry.threatDist <= 5) {
          // Şehre yetişemiyorsa bile araya girip düşman süvarisini kes!
          score += entry.city.isCapital ? 75 : 55;
        }
      }

      // 2) Boş düşman şehri ele geçirme (kendi kaybettiği anavatan şehri en yüksek öncelik!)
      if (tile.cityId && areAtWar(state, unit.nationId, state.cities[tile.cityId]?.nationId ?? '')) {
        const isLostCore = state.cities[tile.cityId]?.coreNationId === unit.nationId;
        score += isLostCore ? 175 : 125;
      } else if (cache.enemyCities.length > 0) {
        for (const ec of cache.enemyCities) {
          const wallHp = ec.fortHp ?? (20 + 10 * ec.level);
          const hasGarrison = cache.unitByHex.has(hexKey(ec.coord));
          if (wallHp <= 0 && !hasGarrison) continue;
          const d = hexDistance(c, ec.coord);
          if (d > 3) continue;
          if (def.unitClass === 'artillery' && d >= 2 && d <= 3) {
            score += 95;
            break;
          } else if (def.unitClass !== 'artillery') {
            if (d === 1 && attackersNearCity(ec) >= 2) {
              score += def.unitClass === 'cavalry' ? 54 : hasGarrison ? 72 : 90;
              break;
            } else if (d === 2 && attackersNearCity(ec) < 2) {
              // Tek başına şehre intihar dalışı yapmak yerine 2 karede toplanma pozisyonu al
              score += 76;
              break;
            }
          }
        }
      }

      // 2.5) Ada/denizaşırı güçler (Britanya) kara düşmanı yakınında yoksa denize çıkabilmek için düşmana bakan kıyıya yürür
      if (
        seeksCoast &&
        hexNeighbors(c).some((n) => state.tiles[hexKey(n)]?.terrain === 'water')
      ) {
        score += 36;
      }

      // 3) Boş düşman topçu tesisini ele geçirme
      for (let i = 0; i < cache.enemyFacilities.length; i++) {
        const f = cache.enemyFacilities[i];
        if (f.coord.q === c.q && f.coord.r === c.r) {
          score += 75;
          break;
        }
      }

      // 4) Kendi şehirlerimize sızmış düşman süvarisini/birliğini önleme (Intercept)
      for (const e of raiders) {
        if (hexDistance(c, e.coord) === 1) {
          score += 42;
          break;
        }
      }

      if (cache.enemyCities.length > 0) {
        const minCityDist = getMinCityDist(c, navTargets);
        score += (15 - minCityDist) * 6;
        // Kaybedilmiş kendi anavatan şehirlerini geri almaya ek öncelik!
        if (lostCoreTargets.length > 0) {
          score += (15 - getMinCityDist(c, lostCoreTargets)) * 5;
        }
      }

      if (cache.enemies.length > 0) {
        const minEnemyDist = getMinEnemyDist(c, cache.enemies);
        if (def.unitClass === 'artillery') {
          const idealRange = Math.min(3, def.range);
          score += minEnemyDist === idealRange ? 38 : minEnemyDist === 1 ? -35 : (10 - minEnemyDist) * 3;
        } else {
          score += (12 - minEnemyDist) * 5;
          if (minEnemyDist === 1) score += 15;
        }
      }
    }

    if(!retreating) {
      score+=support(c);
      if(!unit.hasAttacked && def.attack>0){
        const candidate={...unit,coord:c};
        let gain=0;
        for(const enemy of cache.enemies){
          if(hexDistance(c,enemy.coord)>def.range || !canUnitAttack(state,candidate,enemy)) continue;
          const p=previewCombat(state,candidate,enemy);
          gain=Math.max(gain,32+p.expectedDamage-p.expectedCounterDamage+(p.expectedDamage>=enemy.hp?60:0));
        }
        score+=gain;
      }
    }
    if (pressured.length) score += homeDefenseBias(unit.coord,c,pressured);
    if (tile.terrain === 'hill') score += 10;
    if (tile.terrain === 'forest' && def.unitClass === 'skirmisher') score += 12;
    if (tile.riverEdges.length > 0) score += 2;

    if (score > bestScore) {
      ranking.score=bestScore;
      ranking.alternative=bestCoord??unit.coord;
      bestScore = score;
      bestCoord = c;
    } else if(score>ranking.score){
      ranking.score=score;
      ranking.alternative=c;
    }
  }

  return bestScore < -50 ? null : bestCoord;
}

function pickBestNavalMoveHex(
  state: GameState,
  unit: Unit,
  reachable: Map<string, number>,
  cache: TacticalCache,
  ranking:{alternative:HexCoord|null;score:number}
): HexCoord | null {
  const wounded = unit.hp / Math.max(1, unit.maxHp) < 0.5 && cache.myShipyards.length > 0;
  let bestCoord: HexCoord | null = null;
  let bestScore = -Infinity;

  for (const key of reachable.keys()) {
    const tile = state.tiles[key];
    if (!tile || tile.terrain !== 'water') continue;
    const c = tile.coord;
    let score = 0;

    if (wounded) {
      const distYard = getMinCityDist(c, cache.myShipyards);
      score += (12 - distYard) * 18;
      if (distYard === 1) score += 45; // Tersaneye bitişik tamir konumu!
    } else {
      // 1) Düşman limanına bitişik = Deniz Ablukası (-40% altın!)
      if (cache.enemyPorts.length > 0) {
        const minPortDist = getMinCityDist(c, cache.enemyPorts);
        score += (16 - minPortDist) * 6;
        if (minPortDist === 1) score += 48;
      }
      // 2) Düşman savaş gemilerini avla (özellikle kendi limanımızı ablukaya alanları!)
      if (cache.enemyShips.length > 0) {
        const minShipDist = getMinEnemyDist(c, cache.enemyShips);
        score += (14 - minShipDist) * 8;
        if (minShipDist <= 2) score += 36;
      }
      // 3) Kıyıdaki düşman kara birliklerine bombardıman menziline gir
      if (cache.enemies.length > 0) {
        const minEnemyDist = getMinEnemyDist(c, cache.enemies);
        if (minEnemyDist <= 2) score += 22;
      }
    }

    if (score > bestScore) {
      ranking.score=bestScore;
      ranking.alternative=bestCoord??unit.coord;
      bestScore = score;
      bestCoord = c;
    } else if(score>ranking.score){
      ranking.score=score;
      ranking.alternative=c;
    }
  }

  return bestCoord;
}

/** Ada/kıyı devletlerinin (özellikle Britanya) kara birliklerini denize çıkarıp kıtaya çıkarma yapması */
function shouldEmbarkForOverseasAssault(state: GameState, unit: Unit, cache: TacticalCache): boolean {
  const def = UNIT_TYPES[unit.typeId];
  if (!def || def.unitClass === 'naval' || def.unitClass === 'depot' || unit.isHomelandMilitia) return false;
  if (unit.embarked || unit.mpLeft <= 0 || unit.hp < unit.maxHp * 0.6) return false;
  if (cache.enemyCities.length === 0 || !mayEmbark(state,unit.nationId,cache.homeThreats)) return false;
  if ((state.nations[unit.nationId]?.gold ?? 0) < 60) return false;

  // Yakında düşman kara birliği varsa önce karada savaş, denize kaçma!
  const nearLandEnemy = cache.enemies.some(
    (e) => UNIT_TYPES[e.typeId]?.unitClass !== 'naval' && hexDistance(unit.coord, e.coord) <= 6
  );
  if (nearLandEnemy) return false;

  // Başkenti koruyan tek garnizonu denize çıkarma
  const curTile = state.tiles[hexKey(unit.coord)];
  if (curTile?.cityId && state.cities[curTile.cityId]?.isCapital && cache.threatenedMyCities.length > 0) return false;

  // Sadece ada gücü (Britanya), kara sınırı olmayan deniz aşırı hedef (ör. Baltık/Stockholm) veya uzak kıyı birliği denize açılsın
  const minEnemyCityDist = getMinCityDist(unit.coord, cache.enemyCities);
  const isIslandPower = unit.nationId === 'britain';
  const hasSeaOnlyEnemy = cache.enemyCities.some((ec) => !sharesLandBorder(state, unit.nationId, ec.nationId));
  if (!isIslandPower && !hasSeaOnlyEnemy && (minEnemyCityDist < 9 || cache.enemyPorts.length === 0)) return false;
  if (!isIslandPower && cache.enemyPorts.length === 0) return false;

  // Bitişikte güvenli (yakınında düşman savaş gemisi olmayan) boş deniz karesi var mı?
  const safeWater = hexNeighbors(unit.coord).some((n) => {
    const t = state.tiles[hexKey(n)];
    if (!t || t.terrain !== 'water' || cache.unitByHex.has(hexKey(n))) return false;
    return !cache.enemyShips.some((s) => hexDistance(s.coord, n) <= 2);
  });
  if (!safeWater) return false;
  // Do not launch into a sea with no reachable hostile coast.
  const water = hexNeighbors(unit.coord).find(c=>state.tiles[hexKey(c)]?.terrain==='water' && !cache.unitByHex.has(hexKey(c)));
  return !!water && !!planLanding(state,{...unit,coord:water,embarked:true},cache.enemyCities,cache.unitByHex)?.city;
}

/** Denizdeki (nakliye) kara birliğini en yakın düşman kıyı şehrine sürüp karaya çıkarır */
function pickBestEmbarkedMoveHex(
  state: GameState,
  unit: Unit,
  reachable: Map<string, number>,
  cache: TacticalCache,
  ranking: { alternative: HexCoord | null; score: number }
): HexCoord | null {
  const target = unit.landingTargetId;
  const lostTarget = target && !cache.enemyCities.some(c=>c.id===target);
  if (lostTarget || !cache.enemyCities.length) unit.returningToCoast = true;
  const route = planLanding(state,unit,unit.returningToCoast ? [] : cache.enemyCities,
    cache.unitByHex, target ?? cache.landingGroup?.city);
  if (!route) return null;
  if (!route.city) unit.returningToCoast = true;
  else {
    unit.landingTargetId = route.city;
    const count = cache.landingGroup?.city === route.city ? cache.landingGroup.count + 1 : 1;
    cache.landingGroup = count >= 3 ? undefined : {city:route.city,count};
  }
  // Follow the sea route up to the last legal step within this turn's budget.
  for (const key of route.path.reverse()) {
    if (!reachable.has(key)) continue;
    ranking.score = -route.path.length;
    return state.tiles[key].coord;
  }
  return null;
}

/** Breadth-first sea distances include strait links, never shortcuts across land. */
export function planLanding(state: GameState, unit: Unit, enemies: City[], occupied: Map<string,Unit>, group?: string) {
  const start = hexKey(unit.coord);
  const queue = [start];
  const parent = new Map<string,string>([[start,'']]);
  const distance = new Map([[start,0]]);
  const coast = new Map<string,number>();
  for (const key of queue) {
    const tile = state.tiles[key];
    const d = distance.get(key)! + 1;
    for (const k of [...hexNeighbors(tile.coord).map(hexKey), ...tile.navalStraitLinks ?? []]) {
      const next = state.tiles[k];
      if (!next || parent.has(k) || occupied.has(k)) continue;
      if (next.terrain === 'water') queue.push(k);
      else if (legalStep(state,unit,next.coord)) coast.set(k,d);
      else continue;
      parent.set(k,key);
      distance.set(k,d);
    }
  }
  let goal = '', city = '', best = Infinity;
  for (const c of enemies) {
    const guard = occupied.get(hexKey(c.coord));
    const nearby = [...occupied.values()].filter(u=>u.nationId===c.nationId && hexDistance(u.coord,c.coord)<=3);
    const defense = (guard?.hp ?? 0)*.3 + (c.fortHp ?? 20+10*c.level)*.45 + nearby.length*6;
    for (const [key,d] of coast) {
      const t = state.tiles[key];
      const gap = hexDistance(t.coord,c.coord);
      if (gap > 2 || t.ownerNationId !== c.nationId) continue;
      const score = defense + d + gap*5 - (group===c.id ? 25 : 0);
      if (score < best) { best=score; goal=key; city=c.id; }
    }
  }
  if (!goal) {
    for (const [k] of coast) if (state.tiles[k].ownerNationId===unit.nationId) { goal=k; break; }
  }
  if (!goal) return null;
  const path = [];
  for (let k=goal; k!==start; k=parent.get(k)!) path.push(k);
  return {city,path:path.reverse()};
}

/** Menzil içinde surları ayakta olan en uygun boş düşman şehrini seçer */
function pickBestSiegeCityTarget(state: GameState, unit: Unit, cache: TacticalCache): City | null {
  let best: City | null = null;
  let bestScore = -Infinity;
  for (const city of cache.enemyCities) {
    if (!canUnitAttackCity(state, unit, city)) continue;
    if (!canAssaultCityTarget(state, unit, city, cache, null)) continue;
    const wallHp = city.fortHp ?? (20 + 10 * city.level);
    const score = (city.isCapital ? 120 : city.isPort ? 70 : 50) + (100 - wallHp);
    if (score > bestScore) {
      bestScore = score;
      best = city;
    }
  }
  return best;
}
