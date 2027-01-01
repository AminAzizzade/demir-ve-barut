import { GameState, HexCoord, TerrainType, Unit } from '../types.js';
import { UNIT_TYPES } from '../../data/units.js';
import { hexDistance, hexKey, hexNeighbors } from './coords.js';
import { areAtWar, canEnterTerritory, isSupplyPartner } from '../systems/diplomacy.js';
import { inContact, pinnedThisTurn } from '../systems/contact.js';

export function legalStep(state:GameState,unit:Unit,coord:HexCoord):boolean {
  const tile=state.tiles[hexKey(coord)];
  if(!tile || !Number.isFinite(getTerrainMoveCost(tile.terrain,unit))) return false;
  const city=tile.cityId && state.cities[tile.cityId];
  if(city && city.nationId!==unit.nationId){
    if(!areAtWar(state,unit.nationId,city.nationId)) return false;
    // Şehir boş olsa bile sur/savunma dayanıklılığı (fortHp) sıfırlanmadan içine girilip işgal edilemez!
    const wallHp = city.fortHp ?? (20 + 10 * city.level);
    if (wallHp > 0) return false;
  }
  if(unit.isHomelandMilitia){
    const home=unit.homeCityId && state.cities[unit.homeCityId];
    if((home && hexDistance(home.coord,coord)>3) || (tile.ownerNationId && tile.ownerNationId!==unit.nationId)) return false;
  }
  if (unit.embarked && tile.terrain === 'water') return true;
  return UNIT_TYPES[unit.typeId].unitClass==='naval' || !tile.ownerNationId || canEnterTerritory(state,unit.nationId,tile.ownerNationId);
}

export function getTerrainMoveCost(terrain: TerrainType, unit: Unit): number {
  const def = UNIT_TYPES[unit.typeId];
  if (def.unitClass === 'naval') {
    return terrain === 'water' ? 1 : Infinity;
  }
  if (unit.embarked) {
    if (terrain === 'water') return 1;
    if (terrain === 'mountain') return 2.5;
    return 1.5;
  }
  switch (terrain) {
    case 'plains':
      return 1;
    case 'forest':
      return def.unitClass === 'skirmisher' ? 1 : 2;
    case 'hill':
      return def.unitClass === 'artillery' ? 2 : 1.5;
    case 'mountain':
      if (def.unitClass === 'skirmisher') return 2;
      if (def.unitClass === 'cavalry' || def.unitClass === 'artillery') return 3;
      return 2.5;
    case 'water':
      return Infinity;
  }
}

export function getUnitAt(state: GameState, coord: HexCoord): Unit | undefined {
  for (const unit of Object.values(state.units)) {
    if (unit.coord.q === coord.q && unit.coord.r === coord.r) return unit;
  }
  return undefined;
}

export interface ReachableNode {
  cost: number;
  path: HexCoord[];
}

/** Costed long route, independent of this turn's remaining movement points. */
export function findLongPath(state:GameState,unit:Unit,goal:HexCoord):HexCoord[] {
  const start=hexKey(unit.coord),end=hexKey(goal);
  if(start===end)return [unit.coord];
  const occupied=new Map(Object.values(state.units).map(u=>[hexKey(u.coord),u]));
  if(!legalStep(state,unit,goal)||occupied.has(end))return [];
  const naval=UNIT_TYPES[unit.typeId].unitClass==='naval' || Boolean(unit.embarked);
  const best=new Map([[start,0]]);
  const parent=new Map<string,string>();
  const open=[{key:start,cost:0,priority:0}];
  while(open.length){
    open.sort((a,b)=>b.priority-a.priority);
    const {key,cost}=open.pop()!;
    if(best.get(key)!==cost)continue;
    if(key===end){
      const path=[state.tiles[key].coord];
      for(let k=key;k!==start;){
        k=parent.get(k)!;
        path.push(state.tiles[k].coord);
      }
      return path.reverse();
    }
    const tile=state.tiles[key];
    const next=hexNeighbors(tile.coord);
    // Strait links can be shorter than hex distance, so use Dijkstra at sea.
    if(naval)for(const link of tile.navalStraitLinks??[]){
      if(state.tiles[link])next.push(state.tiles[link].coord);
    }
    for(const coord of next){
      const k=hexKey(coord),other=occupied.get(k);
      if((other&&other.nationId!==unit.nationId)||!legalStep(state,unit,coord))continue;
      const total=cost+getTerrainMoveCost(state.tiles[k].terrain,unit);
      if(total>=(best.get(k)??Infinity))continue;
      best.set(k,total);parent.set(k,key);
      open.push({key:k,cost:total,priority:total+(naval?0:hexDistance(coord,goal))});
    }
  }
  return [];
}

/** Dijkstra reachable hexes with both cost and exact hex-by-hex path */
export function getReachablePaths(state: GameState, unit: Unit): Map<string, ReachableNode> {
  const reachable = new Map<string, ReachableNode>();
  if (unit.mpLeft <= 0 || unit.routedTurns > 0 || unit.stance === 'square' || unit.upgradingTo || pinnedThisTurn(state, unit)) {
    return reachable;
  }

  // O(1) birlik konum haritası (her komşuda Object.values taramasını önler!)
  const unitByHex = new Map<string, Unit>();
  for (const u of Object.values(state.units)) {
    unitByHex.set(hexKey(u.coord), u);
  }

  const startKey = hexKey(unit.coord);
  // Canlı modda temastaki birlik yalnızca 1 kare yürüyebilir
  const oneStep = inContact(state, unit, unitByHex);
  const bestCost = new Map<string, number>([[startKey, 0]]);
  const parent = new Map<string, HexCoord>();
  const queue = [{ coord: unit.coord, cost: 0, home: !!unit.homeMp }];

  const buildPath = (end: HexCoord): HexCoord[] => {
    const pts: HexCoord[] = [];
    let cur: HexCoord | undefined = end;
    while (cur) {
      pts.push({ ...cur });
      cur = parent.get(hexKey(cur));
    }
    pts.reverse();
    return pts;
  };

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const current = queue.shift()!;
    const currentKey = hexKey(current.coord);
    if (current.cost > (bestCost.get(currentKey) ?? Infinity)) continue;

    const curTile = state.tiles[currentKey];
    const isNaval = UNIT_TYPES[unit.typeId].unitClass === 'naval' || Boolean(unit.embarked);
    const nextCoords: HexCoord[] = [...hexNeighbors(current.coord)];
    if (isNaval && curTile?.navalStraitLinks) {
      for (const linkKey of curTile.navalStraitLinks) {
        const linked = state.tiles[linkKey];
        if (linked) nextCoords.push(linked.coord);
      }
    }

    for (const next of nextCoords) {
      const nextKey = hexKey(next);
      const tile = state.tiles[nextKey];
      if (!tile) continue;

      if(!legalStep(state,unit,tile.coord)) continue;
      const stepCost = getTerrainMoveCost(tile.terrain, unit);
      if (!Number.isFinite(stepCost)) continue;

      // Kara birliği barıştaki yabancı toprağa ancak Askerî Geçiş, İttifak veya Himaye varsa girebilir!
      if (!isNaval && tile.ownerNationId && !canEnterTerritory(state, unit.nationId, tile.ownerNationId)) {
        continue;
      }
      // V5 §5.2: Vatan Savunması Milisi düşman toprağına girip fetih yapamaz ve kendi şehrinden >3 hex uzaklaşamaz!
      if (unit.isHomelandMilitia) {
        if (tile.ownerNationId && tile.ownerNationId !== unit.nationId) continue;
        const homeCity = unit.homeCityId ? state.cities[unit.homeCityId] : null;
        if (homeCity && hexDistance(homeCity.coord, next) > 3) continue;
      }

      const occupant = unitByHex.get(nextKey);
      if (occupant && occupant.nationId !== unit.nationId) {
        continue;
      }

      // Bug #10 fix: İlk adım garantisi yalnızca birim tur başındaki MP'sinin en az yarısına sahipse geçerlidir
      const home = current.home && Boolean(tile.ownerNationId && isSupplyPartner(state, unit.nationId, tile.ownerNationId));
      const lost = current.home && !home ? 1 : 0;
      const budget = unit.mpLeft - lost;
      const guaranteed = current.cost === 0 && stepCost > budget && budget >= unit.maxMp * 0.5;
      const effectiveStep = lost + (guaranteed ? budget : stepCost);
      const nextCost = current.cost + effectiveStep;

      if (nextCost <= unit.mpLeft + 0.001 && nextCost < (bestCost.get(nextKey) ?? Infinity)) {
        bestCost.set(nextKey, nextCost);
        parent.set(nextKey, current.coord);
        if (!occupant) {
          reachable.set(nextKey, { cost: nextCost, path: buildPath(next) });
        }
        // Yalnızca SAVAŞTA olunan düşmanlar Kontrol Bölgesi (ZoC) uygular
        const adjEnemy = hexNeighbors(next).some((n) => {
          const u = unitByHex.get(hexKey(n));
          return u && areAtWar(state, unit.nationId, u.nationId);
        });
        if (!adjEnemy && !oneStep) {
          queue.push({ coord: next, cost: nextCost, home });
        }
      }
    }
  }

  return reachable;
}

/** Fast Dijkstra reachable hexes (without path array allocation) for AI & range queries */
export function getReachableHexes(
  state: GameState,
  unit: Unit,
  precomputedUnitByHex?: Map<string, Unit>
): Map<string, number> {
  const reachable = new Map<string, number>();
  if (unit.mpLeft <= 0 || unit.routedTurns > 0 || unit.stance === 'square' || unit.upgradingTo || pinnedThisTurn(state, unit)) {
    return reachable;
  }

  let unitByHex = precomputedUnitByHex;
  if (!unitByHex) {
    unitByHex = new Map<string, Unit>();
    for (const u of Object.values(state.units)) {
      unitByHex.set(hexKey(u.coord), u);
    }
  }

  const startKey = hexKey(unit.coord);
  // Canlı modda temastaki birlik yalnızca 1 kare yürüyebilir
  const oneStep = inContact(state, unit, unitByHex);
  const bestCost = new Map<string, number>([[startKey, 0]]);
  const queue = [{ coord: unit.coord, cost: 0, home: !!unit.homeMp }];
  const isNaval = UNIT_TYPES[unit.typeId].unitClass === 'naval' || Boolean(unit.embarked);

  while (queue.length > 0) {
    // Min-extract (faster than full sort on small frontier)
    let minIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].cost < queue[minIdx].cost) minIdx = i;
    }
    const current = queue[minIdx];
    queue[minIdx] = queue[queue.length - 1];
    queue.pop();

    const currentKey = hexKey(current.coord);
    if (current.cost > (bestCost.get(currentKey) ?? Infinity)) continue;

    const curTile = state.tiles[currentKey];
    const nextCoords: HexCoord[] = hexNeighbors(current.coord);
    if (isNaval && curTile?.navalStraitLinks) {
      for (const linkKey of curTile.navalStraitLinks) {
        const linked = state.tiles[linkKey];
        if (linked) nextCoords.push(linked.coord);
      }
    }

    for (let i = 0; i < nextCoords.length; i++) {
      const next = nextCoords[i];
      const nextKey = hexKey(next);
      const tile = state.tiles[nextKey];
      if (!tile) continue;

      if(!legalStep(state,unit,tile.coord)) continue;
      const stepCost = getTerrainMoveCost(tile.terrain, unit);
      if (!Number.isFinite(stepCost)) continue;

      if (!isNaval && tile.ownerNationId && !canEnterTerritory(state, unit.nationId, tile.ownerNationId)) {
        continue;
      }
      // V5 §5.2: Vatan Savunması Milisi düşman toprağına girip fetih yapamaz ve kendi şehrinden >3 hex uzaklaşamaz!
      if (unit.isHomelandMilitia) {
        if (tile.ownerNationId && tile.ownerNationId !== unit.nationId) continue;
        const homeCity = unit.homeCityId ? state.cities[unit.homeCityId] : null;
        if (homeCity && hexDistance(homeCity.coord, next) > 3) continue;
      }

      const occupant = unitByHex.get(nextKey);
      if (occupant && occupant.nationId !== unit.nationId) {
        continue;
      }

      const home = current.home && Boolean(tile.ownerNationId && isSupplyPartner(state, unit.nationId, tile.ownerNationId));
      const lost = current.home && !home ? 1 : 0;
      const budget = unit.mpLeft - lost;
      const guaranteed = current.cost === 0 && stepCost > budget && budget >= unit.maxMp * 0.5;
      const effectiveStep = lost + (guaranteed ? budget : stepCost);
      const nextCost = current.cost + effectiveStep;

      if (nextCost <= unit.mpLeft + 0.001 && nextCost < (bestCost.get(nextKey) ?? Infinity)) {
        bestCost.set(nextKey, nextCost);
        if (!occupant) {
          reachable.set(nextKey, nextCost);
        }
        const nbrs = hexNeighbors(next);
        let adjEnemy = false;
        for (let j = 0; j < nbrs.length; j++) {
          const u = unitByHex.get(hexKey(nbrs[j]));
          if (u && areAtWar(state, unit.nationId, u.nationId)) {
            adjEnemy = true;
            break;
          }
        }
        if (!adjEnemy && !oneStep) {
          queue.push({ coord: next, cost: nextCost, home });
        }
      }
    }
  }

  return reachable;
}

/** BFS shortest land supply path from unit to any valid supply hub */
export function findSupplyPath(
  state: GameState,
  nationId: string,
  from: HexCoord,
  hubMap: Map<string, { maxRange: number; restricted: boolean }>,
  precomputedEnemyHexes?: Set<string>
): { path: HexCoord[]; restricted: boolean; withinRange: boolean } | null {
  const startKey = hexKey(from);
  if (hubMap.has(startKey)) {
    const hub = hubMap.get(startKey)!;
    return { path: [from], restricted: hub.restricted, withinRange: true };
  }

  const visited = new Set<string>([startKey]);
  const parent = new Map<string, HexCoord>();
  const dist = new Map<string, number>([[startKey, 0]]);
  const queue: HexCoord[] = [from];
  const HARD_SEARCH_LIMIT = 10;

  // Bug #4 fix: Yalnızca SAVAŞTA olunan düşman birlikleri ikmal yolunu keser (müttefik/tarafsız kesmez!)
  let enemyHexes = precomputedEnemyHexes;
  if (!enemyHexes) {
    enemyHexes = new Set<string>();
    for (const u of Object.values(state.units)) {
      if (areAtWar(state, nationId, u.nationId)) {
        enemyHexes.add(hexKey(u.coord));
      }
    }
  }

  let qHead = 0;
  while (qHead < queue.length) {
    const curr = queue[qHead++];
    const currKey = hexKey(curr);
    const currDist = dist.get(currKey)!;
    if (currDist >= HARD_SEARCH_LIMIT) continue;

    for (const next of hexNeighbors(curr)) {
      const nextKey = hexKey(next);
      if (visited.has(nextKey)) continue;

      const tile = state.tiles[nextKey];
      if (!tile || tile.terrain === 'water') continue;

      // Enemy unit directly blocks the supply corridor
      if (enemyHexes.has(nextKey)) continue;

      visited.add(nextKey);
      parent.set(nextKey, curr);
      const nextDist = currDist + 1;
      dist.set(nextKey, nextDist);

      if (hubMap.has(nextKey)) {
        const hub = hubMap.get(nextKey)!;
        // Reconstruct path from unit -> hub
        const path: HexCoord[] = [];
        let trace: HexCoord | undefined = next;
        while (trace) {
          path.push(trace);
          trace = parent.get(hexKey(trace));
        }
        path.reverse();

        if (nextDist <= hub.maxRange) {
          return { path, restricted: hub.restricted, withinRange: true };
        }
        if (nextDist <= hub.maxRange + 2) {
          // Slightly overextended -> Yellow supply
          return { path, restricted: true, withinRange: false };
        }
      }

      // Enemy-owned or non-partner city blocks corridor
      if (tile.cityId) {
        const city = state.cities[tile.cityId];
        if (city && !isSupplyPartner(state, nationId, city.nationId)) continue;
      }

      queue.push(next);
    }
  }

  return null;
}
