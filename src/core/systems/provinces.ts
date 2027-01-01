import { allTiles } from '../hex/tileList.js';
import {UNIT_TYPES} from '../../data/units.js';
import type { GameState } from '../types.js';
import { HEX_DIRECTIONS, hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { gridToLonLat } from '../../data/scenarios/europeGeo.js';

/** 1806 Avrupa haritasında Hibrit Tarihsel Eyalet Sınırları (tüm ana bölgeler kilitli, ortak ovalar nehir/dağ Dijkstra ile) */
function historicalProvinceForTile(
  state: GameState,
  col: number,
  row: number,
  coreNationId: string | null | undefined,
  provinces: Map<string, string[]>
): string | null {
  if (state.cols !== 80 || state.rows !== 52 || !coreNationId) return null;
  const [lon, lat] = gridToLonLat(col, row, state.cols, state.rows);
  const pick = (id: string) => (provinces.has(id) && state.cities[id]?.coreNationId === coreNationId ? id : null);

  if (coreNationId === 'britain') {
    // İrlanda (ada bütünü)
    if (lon < -5.4 && lat < 55.45) return pick('dublin');
    // İskoçya (Hadrian / Solway-Tweed kuzeyi)
    if (lat >= 55.05 && lon >= -5.4) return pick('edinburgh');
    return null; // İngiltere şehirleri (Londra, Portsmouth, Bristol, Manchester, York) coğrafi Dijkstra ile bölünür
  }

  if (coreNationId === 'spain') {
    // Portekiz (Minho güneyi, tarihi Portekiz sınırı)
    if (lon < -6.4 && lat < 42.05) return pick('lisbon');
    // Endülüs & Granada (Guadalquivir havzası)
    if (lat < 38.95 && lon >= -7.45 && lon < -1.8) return pick('seville');
    // Katalonya & Aragon (Ebro havzası -> Pireneler'e kadar)
    if (lat >= 40.55 && lon >= -1.05) return pick('barcelona');
    // Valensiya & Mursiya
    if (lat < 40.55 && lat >= 37.4 && lon >= -2.3) return pick('valencia');
    // Kastilya, Leon, Galiçya, Bask & Navarra
    return pick('madrid');
  }

  if (coreNationId === 'france') {
    // Korsika + Provence
    if ((lon >= 8.1 && lat < 43.3) || (lon >= 3.85 && lat < 44.55)) return pick('marseille');
    // Piedmont & Liguria (Alpler doğusu)
    if (lon >= 6.75 && lat >= 43.75 && lat < 46.2) return pick('turin');
    // Belçika / Valonya
    if (lat >= 49.65 && lon >= 2.65) return pick('brussels');
    // Flandre / Pikardiya / Artois
    if (lat >= 49.65 && lon < 2.65) return pick('calais');
    // Alsas & Loren (Ren sol yakası)
    if (lon >= 5.15 && lat >= 47.35 && lat < 49.65) return pick('strasbourg');
    // Bretanya & Batı Normandiya
    if (lon < -0.55 && lat >= 46.75) return pick('brest');
    // Akitanya / Gaskonya / Poitou (Biskay kıyısı -> Batı Pireneler)
    if (lon < 0.85 && lat < 46.75) return pick('bordeaux');
    // Languedoc & Roussillon (Orta ve Doğu Pireneler)
    if (lon >= 0.85 && lon < 3.85 && lat < 45.15) return pick('toulouse');
    // Burgonya / Rhône-Alpes / Auvergne
    if (lon >= 3.25 && lat >= 44.55 && lat < 47.35) return pick('lyon');
    // Île-de-France / Şampanya / Loire
    return pick('paris');
  }

  if (coreNationId === 'ottoman') {
    // Boğdan (Moldova)
    if (lat >= 45.45 && lon >= 26.0) return pick('iasi');
    // Eflak (Tuna kuzeyi - Karpatlar güneyi)
    if (lat >= 43.85 && lat < 45.45 && lon >= 23.2 && lon < 28.9) return pick('bucharest');
    // Bosna & Hersek
    if (lon < 20.1 && lat >= 42.1) return pick('sarajevo');
    // Mora, Attika & Girit
    if (lat < 39.35 && lon < 26.1) return pick('athens');
    // Makedonya, Epir & Teselya
    if (lat >= 39.35 && lat < 41.75 && lon < 25.5) return pick('selanik');
    // İç & Doğu Anadolu + Kıbrıs
    if (lon >= 30.15) return pick('ankara');
    // Batı Anadolu / Ege
    if (lon >= 26.1 && lon < 30.15 && lat < 39.95) return pick('izmir');
    // Trakya & Boğazlar
    if (lon >= 25.5 && lon < 30.15 && lat >= 39.95 && lat < 42.45) return pick('istanbul');
    // Bulgaristan / Rumeli
    if (lat >= 41.75 && lat < 43.85 && lon >= 20.1 && lon < 28.9) return pick('sofia');
    return null;
  }

  if (coreNationId === 'austria') {
    // Tirol & Vorarlberg
    if (lon < 13.45 && lat < 47.95) return pick('innsbruck');
    // Hırvatistan & Slavonya
    if (lat < 46.55 && lon >= 13.45 && lon < 19.2) return pick('zagreb');
    // Transilvanya (Erdel)
    if (lon >= 21.8 && lat < 48.2) return pick('kolozsvar');
    // Doğu Galiçya
    if (lon >= 21.6 && lat >= 48.2) return pick('lemberg');
    // Batı Galiçya / Küçük Polonya
    if (lon >= 18.6 && lon < 21.6 && lat >= 49.15) return pick('krakow');
    // Bohemya
    if (lon < 15.65 && lat >= 48.75) return pick('prague');
    // Moravya
    if (lon >= 15.65 && lon < 18.6 && lat >= 48.75) return pick('brno');
    return null; // Viyana & Budapeşte (Avusturya + Macaristan ovası) coğrafi Dijkstra ile bölünür
  }

  if (coreNationId === 'prussia') {
    // Doğu Prusya
    if (lon >= 19.65 && lat >= 53.3) return pick('konigsberg');
    // Batı Prusya / Danzig
    if (lon >= 17.5 && lon < 19.65 && lat >= 53.2) return pick('danzig');
    // Silezya
    if (lat < 51.75 && lon >= 14.8) return pick('breslau');
    // Pomeranya
    if (lat >= 53.05 && lon < 17.5) return pick('stettin');
    return null; // Berlin, Magdeburg, Posen nehir/coğrafi Dijkstra ile bölünür
  }

  if (coreNationId === 'italy') {
    // Napoli Krallığı & Sicilya
    if (lat < 41.35 && lon >= 12.8) return pick('naples');
    // Lombardiya & Sardinya
    if ((lat >= 44.6 && lon < 11.15) || (lon < 10.2 && lat < 41.5)) return pick('milano');
    // Venedik
    if (lat >= 44.85 && lon >= 11.15) return pick('venice');
    return null; // Floransa & Roma coğrafi Dijkstra ile bölünür
  }

  if (coreNationId === 'rhine') {
    // Hollanda Krallığı
    if (lon < 7.2 && lat >= 51.2) return pick('amsterdam');
    // Bavyera
    if (lat < 49.45 && lon >= 9.7) return pick('munich');
    // Saksonya
    if (lon >= 11.9 && lat >= 50.1) return pick('dresden');
    return null; // Hannover & Frankfurt coğrafi Dijkstra ile bölünür
  }

  if (coreNationId === 'sweden') {
    // Finlandiya
    if (lon >= 20.5) return pick('helsinki');
    // Danimarka (Jutland + adalar)
    if (lat < 57.8 && lon < 13.0) return pick('copenhagen');
    // Norveç
    if (lat >= 57.8 && lon < 12.8) return pick('oslo');
    // İsveç
    return pick('stockholm');
  }

  if (coreNationId === 'russia') {
    // Kırım
    if (lon >= 32.3 && lat < 46.2) return pick('sevastopol');
    // Livonya / Baltık
    if (lat >= 55.8 && lon < 27.6) return pick('riga');
    // İngriya / St. Petersburg kuzeyi
    if (lat >= 57.8 && lon >= 27.6) return pick('stpetersburg');
    return null; // Moskova, Smolensk, Minsk, Vilnius, Kiev, Odesa, Harkov Dinyeper/Volga Dijkstra ile bölünür
  }

  return null;
}

// The tile is authoritative across saves. The reverse index is rebuilt once per state.
const maps = new WeakMap<GameState, Map<string,string[]>>();
export function initializeProvinces(state:GameState){
  const existing=maps.get(state);
  if(existing)return existing;
  const cities=Object.values(state.cities).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const byCore=new Map<string,typeof cities>();
  const provinces=new Map<string,string[]>();
  for(const city of cities){
    const list=byCore.get(city.coreNationId)??[];
    list.push(city);
    byCore.set(city.coreNationId,list);
    provinces.set(city.id,[]);
  }

  // Coğrafi çok-kaynaklı Dijkstra: şehir eyaletleri deniz atlamaz, nehir ve dağ sınırlarına doğal oturur!
  const needsAssign: string[] = [];
  for (const [key, tile] of Object.entries(state.tiles)) {
    if (tile.terrain === 'water' || !cities.length) continue;
    if (!tile.provinceCityId || !provinces.has(tile.provinceCityId)) {
      needsAssign.push(key);
    }
  }

  if (needsAssign.length > 0 && cities.length > 0) {
    const needsSet = new Set(needsAssign);
    const bestCost = new Map<string, number>();
    const bestCity = new Map<string, string>();
    const queue: Array<{ key: string; cost: number; cityId: string; coreNationId: string }> = [];

    // 1) Her şehrin kendi karesinden başlat (başkent/büyük şehirler hafif çekim avantajlı)
    for (const city of cities) {
      const ck = hexKey(city.coord);
      const t = state.tiles[ck];
      if (!t || t.terrain === 'water') continue;
      const startCost = city.isCapital ? -0.18 : -(city.level - 1) * 0.05;
      bestCost.set(ck, startCost);
      bestCity.set(ck, city.id);
      if (needsSet.has(ck)) t.provinceCityId = city.id;
      queue.push({ key: ck, cost: startCost, cityId: city.id, coreNationId: city.coreNationId });
    }

    // 2) Kara bağlantılı, nehir ve dağ ağırlıklı yayılım (aynı çekirdek devlet içinde)
    while (queue.length > 0) {
      let minIdx = 0;
      for (let i = 1; i < queue.length; i++) {
        if (queue[i].cost < queue[minIdx].cost) minIdx = i;
      }
      const cur = queue[minIdx];
      queue[minIdx] = queue[queue.length - 1];
      queue.pop();

      if (cur.cost > (bestCost.get(cur.key) ?? Infinity)) continue;
      const curTile = state.tiles[cur.key];
      if (!curTile) continue;

      for (let dir = 0; dir < HEX_DIRECTIONS.length; dir++) {
        const d = HEX_DIRECTIONS[dir];
        const nc = { q: curTile.coord.q + d.q, r: curTile.coord.r + d.r };
        const nk = hexKey(nc);
        const nt = state.tiles[nk];
        if (!nt || nt.terrain === 'water') continue;
        // Başka bir şehrin doğrudan kendi karesine taşma
        if (nt.cityId && nt.cityId !== cur.cityId) continue;
        // Aynı devletin çekirdek toprağı dışına taşma (tarafsız/boş kareler hariç)
        const tileCore = nt.cityId ? state.cities[nt.cityId]?.coreNationId : nt.ownerNationId;
        if (tileCore && tileCore !== cur.coreNationId) continue;

        let step = 1.0;
        if (curTile.riverEdges && curTile.riverEdges.includes(dir)) step += 0.95;
        if (nt.terrain === 'mountain') step += 1.35;
        else if (nt.terrain === 'hill') step += 0.25;
        else if (nt.terrain === 'forest') step += 0.12;

        const nextCost = cur.cost + step;
        if (nextCost < (bestCost.get(nk) ?? Infinity)) {
          bestCost.set(nk, nextCost);
          bestCity.set(nk, cur.cityId);
          queue.push({ key: nk, cost: nextCost, cityId: cur.cityId, coreNationId: cur.coreNationId });
        }
      }
    }

    // 3) Önce tarihsel eyalet sınırları (Fransa & İberya), kalanı coğrafi Dijkstra + adalar için liman yedeği
    for (const key of needsAssign) {
      const tile = state.tiles[key];
      if (tile.cityId && provinces.has(tile.cityId)) {
        tile.provinceCityId = tile.cityId;
        continue;
      }
      const core = tile.cityId ? state.cities[tile.cityId]?.coreNationId : tile.ownerNationId;
      const col = tile.coord.q + ((tile.coord.r - (tile.coord.r & 1)) >> 1);
      const hist = historicalProvinceForTile(state, col, tile.coord.r, core, provinces);
      if (hist) {
        tile.provinceCityId = hist;
        continue;
      }
      const assigned = bestCity.get(key);
      if (assigned) {
        tile.provinceCityId = assigned;
        continue;
      }
      const candidates = (core && byCore.get(core)) || cities;
      let bestScore = Infinity;
      for (const city of candidates) {
        const d = hexDistance(tile.coord, city.coord) - (city.isPort ? 0.6 : 0);
        if (d < bestScore) {
          bestScore = d;
          tile.provinceCityId = city.id;
        }
      }
    }
  }

  for (const [key, tile] of Object.entries(state.tiles)) {
    if (tile.terrain === 'water' || !cities.length) continue;
    if (tile.provinceCityId && provinces.has(tile.provinceCityId)) {
      provinces.get(tile.provinceCityId)!.push(key);
    }
  }
  maps.set(state,provinces);
  return provinces;
}

export function getCityProvinceTileKeys(state: GameState, cityId: string): readonly string[] {
  return initializeProvinces(state).get(cityId)??[];
}

export function bordersProvince(state: GameState, cityId:string, nationId:string) {
  return getCityProvinceTileKeys(state,cityId).some(key=>{
    const tile=state.tiles[key];
    return hexNeighbors(tile.coord).some(coord=>{
      const t=state.tiles[hexKey(coord)];
      const other=t?.provinceCityId;
      return t && t.terrain!=='water' && other && state.cities[other].nationId===nationId;
    });
  });
}

export function transferCityWithRegion(state:GameState, id:string, owner:string, conquest=false) {
  const city=state.cities[id];
  if (!city || !state.nations[owner]) return;
  const previous=city.nationId;
  if (!city.legalOwnerId) city.legalOwnerId = previous;
  const region=new Set(getCityProvinceTileKeys(state,id));
  city.nationId=owner;
  const eliminated = previous !== owner && !Object.values(state.cities).some(c=>c.nationId===previous);
  if (eliminated) {
    city.legalOwnerId = owner;
    for (const c of Object.values(state.cities)) {
      if (c.legalOwnerId === previous) c.legalOwnerId = c.nationId;
    }
    clearEliminatedLinks(state, previous, owner);
  }
  if (!conquest) city.legalOwnerId = owner;
  city.occupationTurns=0;
  for (const key of region) {
    const t=state.tiles[key];
    if (t.ownerNationId===previous || t.cityId===id){
      t.ownerNationId=owner;
      if(t.redoubt?.nationId===previous) t.redoubt.nationId=owner;
    }
  }
  for(const f of Object.values(state.facilities??{})){
    if(f.nationId===previous && region.has(hexKey(f.coord)) && previous!==owner){
      f.nationId=owner;f.homeCityId=id;f.queue=[];f.readyUnitTypeId=null;f.construction=null;
    }
  }
  if (previous===owner || conquest) return;
  relocateLandUnits(state,u=>u.nationId===previous && region.has(hexKey(u.coord)));
}

function relocateLandUnits(state:GameState,eligible:(u:GameState['units'][string])=>boolean){
  const units=Object.values(state.units);
  const leaving=units.filter(u=>UNIT_TYPES[u.typeId].unitClass!=='naval' && eligible(u));
  if(!leaving.length)return 0;
  const occupied=new Set(units.map(u=>hexKey(u.coord)));
  const land=allTiles(state).filter(t=>t.terrain!=='water');
  let count=0;
  for(const u of leaving){
    const old=hexKey(u.coord);
    occupied.delete(old);
    const candidates=land.filter(t=>t.ownerNationId===u.nationId && !occupied.has(hexKey(t.coord)) &&
      (!u.isHomelandMilitia || !u.homeCityId || !state.cities[u.homeCityId] ||
       hexDistance(t.coord,state.cities[u.homeCityId].coord)<=3));
    candidates.sort((a,b)=>hexDistance(a.coord,u.coord)-hexDistance(b.coord,u.coord) ||
      Number(a.terrain==='mountain')-Number(b.terrain==='mountain') ||
      Number(!!b.cityId)-Number(!!a.cityId));
    if(candidates.length){
      u.coord={...candidates[0].coord};
      u.autoMarchTarget=null;
      for(const army of Object.values(state.armies??{}))if(army.commanderUnitId===u.id)army.targetCoord=null;
      u.supplyPath=[];
      count++;
    }
    occupied.add(hexKey(u.coord));
  }
  return count;
}

export function evacuateForeignUnitsAfterPeace(state:GameState,a:string,b:string){
  return relocateLandUnits(state,u=>{
    const owner=state.tiles[hexKey(u.coord)]?.ownerNationId;
    return (u.nationId===a && owner===b)||(u.nationId===b && owner===a);
  });
}

export function settlePeaceBorders(state:GameState,a:string,b:string,access:boolean){
  initializeProvinces(state);
  const atWarPair = (x: string, y: string) => {
    const k = x < y ? `${x}_${y}` : `${y}_${x}`;
    return Boolean(state.relations[k]?.atWar);
  };
  for(const tile of allTiles(state)){
    if(tile.terrain==='water'||!tile.provinceCityId)continue;
    const owner=state.cities[tile.provinceCityId]?.nationId;
    if(owner!==a && owner!==b)continue;
    const other=owner===a?b:a;
    if(tile.ownerNationId===other)tile.ownerNationId=owner;
    else if(tile.ownerNationId && tile.ownerNationId!==owner && !atWarPair(owner, tile.ownerNationId)){
      // Barış sonrası savaşta olunmayan 3. tarafın elinde kalmış kalıntı kareleri eyalet sahibine iade et
      tile.ownerNationId=owner;
    }
    if(tile.ownerNationId===owner && tile.redoubt?.nationId===other)tile.redoubt.nationId=owner;
  }
  return access?0:evacuateForeignUnitsAfterPeace(state,a,b);
}

export function clearEliminatedLinks(state: GameState, id: string, conquerorId?: string) {
  for (const rel of Object.values(state.relations)) {
    if (rel.nationA === id || rel.nationB === id) {
      rel.tradePact = false;
      rel.atWar = false;
      rel.allied = false;
      rel.militaryAccess = false;
      rel.warScore = 0;
      rel.warTurns = 0;
      rel.warInitiatorId = null;
      rel.warJoinKind = null;
    }
  }
  for (const [key,n] of Object.entries(state.nations)) {
    if (key !== id && n.overlordId !== id) continue;
    n.overlordId = null;
    delete n.vassalizedTurn;
    n.vassalMissedTributeTurns = 0;
    n.vassalBreachAgainst = null;
  }
  // Yıkılan devletin kalan tüm birlikleri, yedekleri ve orduları dağılır
  for (const [uId, u] of Object.entries(state.units)) {
    if (u.nationId === id) delete state.units[uId];
  }
  if (state.armies) {
    for (const [aId, a] of Object.entries(state.armies)) {
      if (a.nationId === id) delete state.armies[aId];
    }
  }
  const dead = state.nations[id];
  if (dead) {
    dead.reserves = [];
    dead.gold = 0;
    dead.reparationsPayingTurns = 0;
    dead.reparationsTargetId = null;
    dead.activeProject = null;
    dead.completedProjects = [];
  }
  if (conquerorId) {
    for (const t of allTiles(state)) {
      if (t.ownerNationId === id) {
        t.ownerNationId = conquerorId;
        if (t.redoubt?.nationId === id) t.redoubt.nationId = conquerorId;
      }
    }
    for (const f of Object.values(state.facilities ?? {})) {
      if (f.nationId === id) {
        f.nationId = conquerorId;
        f.queue = [];
        f.readyUnitTypeId = null;
        f.construction = null;
      }
    }
  }
}
