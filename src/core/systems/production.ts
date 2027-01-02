import {imperial} from './nationalPowers.js';
import { removeUnit } from './unitLoss.js';
import { training } from './militaryTech.js';
import { facilityCity, usedSlots } from './citySlots.js';
import { mainYardClosed } from './projects.js';
import { ArtilleryFacility, BuildingId, City, GameState, HexCoord, ReserveUnit, Unit } from '../types.js';
import { UNIT_TYPES } from '../../data/units.js';
import { TECHNOLOGIES } from '../../data/technologies.js';
import { ARTILLERY_FACILITY_TIERS, SHIPYARD_TIERS } from '../../data/balanceV4.js';
import { FOOD_V5, getEliteUnitCap, getNationalDoctrineDef } from '../../data/balanceV5.js';
import { NATIONS } from '../../data/nations.js';
import { getGeneralDef, getGeneralRuntime } from '../../data/generals.js';
import { hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { getUnitAt } from '../hex/pathfinding.js';
import { hasAnyTech } from './tech.js';
import { areAtWar } from './diplomacy.js';
import { findAdjacentFriendlyShipyard } from './supply.js';
import { getUnitRecruitFoodCost } from './food.js';

/** V5 §13 Elit Birlik Kapasitesi Kontrolü (Landwehr ve normal milis kapsam dışıdır!) */
export function getEliteCapacityStatus(
  state: GameState,
  nationId: string
): { current: number; cap: number; activeArmySize: number } {
  let activeArmySize = 0;
  let current = 0;
  for (const u of Object.values(state.units)) {
    if (u.nationId !== nationId || u.isHomelandMilitia) continue;
    activeArmySize++;
    if (UNIT_TYPES[u.typeId]?.isElite) current++;
  }
  const bonus = state.nations[nationId]?.selectedDoctrineId === 'fr_doc_imperial_guard' ? 2 : 0;
  return { current, cap: getEliteUnitCap(activeArmySize) + bonus, activeArmySize };
}

/** Teknoloji gereksinimi (V4 + eski kısa isim uyumu) */
export function hasUnitTech(state: GameState, nationId: string, techId?: string): boolean {
  if (!techId) return true;
  const compat: Record<string, string[]> = {
    inf_rifled_muskets: ['inf_rifled_muskets', 'rifled_muskets'],
    art_steel_guns: ['art_steel_guns', 'steel_rifled_guns'],
  };
  return hasAnyTech(state, nationId, compat[techId] ?? [techId]);
}

/** Birlik üretim maliyetini teknoloji/uzmanlık indirimleriyle birlikte hesaplar */
export function getEffectiveUnitCost(
  state: GameState,
  nationId: string,
  typeId: string,
  city?: City | null
): { gold: number; manpower: number; industry: number; food: number; buildTurns: number } {
  const def = UNIT_TYPES[typeId];
  let gold = state.nations[nationId].activeProject?.projectId==='grand_war_academy'?Math.round(def.goldCost*1.15):def.goldCost;
  let industry = def.industryCost;
  const manpower = def.manpowerCost;
  const food = getUnitRecruitFoodCost(def);

  if (def.unitClass === 'infantry') {
    if (hasAnyTech(state, nationId, ['inf_standard_muskets', 'flintlock_mass'])) gold = Math.round(gold * 0.9);
    if (hasAnyTech(state, nationId, ['fr_revolutionary_armies'])) gold = Math.round(gold * 0.9);
    if (typeId === 'militia' && state.nations[nationId]?.homelandDefenseTurns > 0) gold = Math.round(gold * 0.65);
  }
  if (def.unitClass === 'cavalry' && hasAnyTech(state, nationId, ['cav_stud_farms'])) {
    gold = Math.round(gold * 0.9);
  }
  if (def.unitClass === 'artillery' && hasAnyTech(state, nationId, ['ot_tophane_amire'])) {
    gold = Math.round(gold * 0.85);
  }
  if (def.unitClass === 'naval') {
    const navDisc = NATIONS[nationId]?.navalCostDiscount ?? 0;
    if (navDisc > 0) {
      gold = Math.round(gold * (1 - navDisc));
      industry = Math.round(industry * (1 - navDisc * 0.85));
    }
    if (hasAnyTech(state, nationId, ['nav_improved_shipyards'])) gold = Math.round(gold * 0.9);
    if (hasAnyTech(state, nationId, ['uk_royal_shipyards'])) gold = Math.round(gold * 0.85);
    if (city?.specialization === 'naval_base') gold = Math.round(gold * 0.85);
    if (state.nations[nationId]?.completedProjects?.includes('imperial_shipyard')) gold = Math.round(gold * 0.85);
  }
  if (hasAnyTech(state, nationId, ['ind_bessemer_steel', 'bessemer_steel'])) {
    industry = Math.round(industry * 0.85);
  }
  if (hasAnyTech(state, nationId, ['ru_tsarist_arms_factories'])) {
    industry = Math.round(industry * 0.85);
  }

  let buildTurns = def.buildTurns ?? 1;
  if (def.unitClass === 'artillery' && state.nations[nationId]?.selectedDoctrineId === 'ot_doc_tophane' && buildTurns > 1) {
    buildTurns = Math.max(1, buildTurns - 1);
  }
  if (state.scenarioScale === 'short' && buildTurns > 1) {
    buildTurns = Math.max(1, Math.ceil(buildTurns * 0.5));
  }
  const discount = training(state,nationId,def);
  return { gold:Math.max(0,gold-discount.gold), manpower:Math.max(0,manpower-discount.manpower),
    industry:Math.max(0,industry-discount.industry), food, buildTurns };
}

/** Yeni basılan birliğin başlangıç XP'si (Kışla, Süvari Akademisi, Harp Akademisi, Uzmanlık, Ulusal Tekler, Doktrin & Proje) */
export function computeStartingXp(state: GameState, nationId: string, typeId: string, city?: City | null): number {
  const def = UNIT_TYPES[typeId];
  let xp = 0;
  if (city) {
    if (city.buildings.includes('barracks') && (def.unitClass === 'infantry' || def.unitClass === 'skirmisher')) xp += 15;
    if (city.buildings.includes('cavalry_academy') && def.unitClass === 'cavalry') xp += 10;
    if (city.buildings.includes('war_academy')) xp += 10;
    if (city.specialization === 'military_hub' && def.unitClass !== 'naval') xp += 15;
  }
  if (hasAnyTech(state, nationId, ['fr_imperial_drill'])) xp += 20;
  if (def.unitClass === 'naval' && hasAnyTech(state, nationId, ['uk_royal_naval_academy'])) xp += 20;
  if (def.unitClass === 'infantry' && hasAnyTech(state, nationId, ['pr_kriegsakademie'])) xp += 20;
  if (state.nations[nationId]?.completedProjects?.includes('grand_war_academy')) xp += 20;
  const doc = getNationalDoctrineDef(state.nations[nationId]?.selectedDoctrineId);
  if (doc?.effects.startXp) xp += doc.effects.startXp;
  return xp + training(state,nationId,def).xp;
}

/** Yeni basılan birliğin başlangıç maksimum morali (Teknoloji, Proje ve Ulusal bonuslarla) */
export function computeUnitMaxMorale(state: GameState, nationId: string, typeId: string): number {
  const def = UNIT_TYPES[typeId];
  let mor = def.maxMorale + (imperial(state,nationId)?10:0);
  if ((def.unitClass === 'infantry' || def.unitClass === 'skirmisher') && hasAnyTech(state, nationId, ['inf_advanced_drill'])) {
    mor += 10;
  }
  if (def.unitClass === 'cavalry' && hasAnyTech(state, nationId, ['cav_advanced_horsemanship'])) {
    mor += 10;
  }
  if (def.unitClass === 'infantry' && hasAnyTech(state, nationId, ['ot_asakir_mansure'])) {
    mor += 15;
  }
  if (hasAnyTech(state, nationId, ['pr_discipline'])) {
    mor += 10;
  }
  if (state.nations[nationId]?.completedProjects?.includes('grand_war_academy')) {
    mor += 6;
  }
  return mor;
}

/** Asker alınamamasının nedeni. Ekran, birlikleri buna göre gruplar. */
export type RecruitBlock = 'kare-dolu' | 'teknoloji' | 'bina' | 'kaynak' | 'elit' | 'iflas' | 'yasak';

/** Bu birlik için eksik kalan kaynaklar, örneğin "40 altın, 10 sanayi". Hepsi yetiyorsa boş metin. */
export function recruitShortage(state: GameState, city: City, typeId: string): string {
  const nation = state.nations[city.nationId];
  const cost = getEffectiveUnitCost(state, city.nationId, typeId, city);
  return ([
    [cost.gold - nation.gold, 'altın'],
    [cost.manpower - nation.manpower, 'insan gücü'],
    [cost.industry - nation.industry, 'sanayi'],
    [cost.food - (nation.food ?? 120), 'erzak'],
  ] as const)
    .filter(([missing]) => missing > 0)
    .map(([missing, name]) => `${Math.ceil(missing)} ${name}`)
    .join(', ');
}

/** Bir şehirden belirli bir kara biriminin üretilip üretilemeyeceğini doğrular (Topçu, Gemi ve Halk Milisi KESİNLİKLE ayrı!) */
export function canRecruitLandUnitAtCity(
  state: GameState,
  city: City,
  typeId: string
): { ok: boolean; reason: string; code?: RecruitBlock } {
  const no = (code: RecruitBlock, reason: string) => ({ ok: false, reason, code });
  const def = UNIT_TYPES[typeId];
  if (!def) return no('yasak', 'Geçersiz birlik');
  if (def.isHomelandMilitia) return no('yasak', 'Vatan Savunması milisleri yalnızca seferberlikle çağrılır');
  const nation = state.nations[city.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) return no('iflas', 'Ağır iflas: yeni asker basımı kilitli');
  if (def.nationId && def.nationId !== city.nationId) return no('yasak', 'Başka ülkenin özel birliği');
  if (def.isElite) {
    const ec = getEliteCapacityStatus(state, city.nationId);
    if (ec.current >= ec.cap) return no('elit', `Elit birlik sınırı dolu (${ec.current}/${ec.cap})`);
  }
  if (def.productionFacility === 'artillery_foundry' || def.unitClass === 'artillery') {
    return no('yasak', 'Topçu yalnızca haritadaki Topçu Tesisinden üretilebilir!');
  }
  if (def.productionFacility === 'shipyard' || def.unitClass === 'naval') {
    return no('yasak', 'Gemiler Tersane üretim kuyruğundan üretilir!');
  }
  if (!hasUnitTech(state, city.nationId, def.requiredTechId)) {
    return no('teknoloji', `Teknoloji: ${TECHNOLOGIES[def.requiredTechId!]?.name ?? 'bilinmiyor'}`);
  }
  if (def.productionFacility === 'barracks' && !city.buildings.includes('barracks')) {
    return no('bina', 'Bu şehirde Kışla gerekiyor');
  }
  if (def.productionFacility === 'cavalry_academy' && !city.buildings.includes('cavalry_academy')) {
    return no('bina', 'Bu şehirde Süvari Akademisi gerekiyor');
  }
  if (def.productionFacility === 'logistics_center' && !city.buildings.includes('logistics_center')) {
    return no('bina', 'Bu şehirde Lojistik Merkezi gerekiyor');
  }
  if (getUnitAt(state, city.coord)) return no('kare-dolu', 'Şehirde ordu var');
  const shortage = recruitShortage(state, city, typeId);
  if (shortage) return no('kaynak', `Eksik: ${shortage}`);
  return { ok: true, reason: 'Üretilebilir' };
}

// ===== 1. BAĞIMSIZ HARİTA TOPÇU TESİSLERİ (§2.1) =====

export function getFacilityAt(state: GameState, coord: HexCoord): ArtilleryFacility | undefined {
  const k = hexKey(coord);
  for (const f of Object.values(state.facilities ?? {})) {
    if (hexKey(f.coord) === k) return f;
  }
  return undefined;
}

export function canBuildArtilleryFacilityAt(
  state: GameState,
  nationId: string,
  coord: HexCoord
): { ok: boolean; reason: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, reason: 'Geçersiz devlet' };
  if ((nation.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas nedeniyle tesis kurulamaz' };

  const tile = state.tiles[hexKey(coord)];
  if (!tile) return { ok: false, reason: 'Geçersiz kare' };
  if (tile.ownerNationId !== nationId) return { ok: false, reason: 'Yalnızca kendi toprağınıza kurulabilir' };
  if (tile.terrain === 'water' || tile.terrain === 'mountain') return { ok: false, reason: 'Uygun arazi değil' };
  if (tile.cityId) return { ok: false, reason: 'Şehir üzerine değil, bağımsız araziye kurulur' };
  if (getFacilityAt(state, coord)) return { ok: false, reason: 'Bu karede zaten tesis var' };

  if (tile.redoubt) return {ok:false,reason:'Arazide tabya var.'};
  if (!facilityCity(state,nationId,coord,true)) return {ok:false,reason:'5 kare içinde boş şehir alanı gerekir.'};
  const nearFriendlyCity = Object.values(state.cities).some(
    (c) => c.nationId === nationId && hexDistance(c.coord, coord) <= 5
  );
  if (!nearFriendlyCity) return { ok: false, reason: 'Dost bir şehre en fazla 5 kare mesafede olmalı' };

  const tier1 = ARTILLERY_FACILITY_TIERS[1];
  const discount = hasAnyTech(state, nationId, ['art_engineering']) ? 0.85 : 1.0;
  const gCost = Math.round(tier1.goldCost * discount);
  const iCost = Math.round(tier1.industryCost * discount);
  if (nation.gold < gCost || nation.industry < iCost) {
    return { ok: false, reason: `Kaynak yetersiz (${gCost} altın / ${iCost} sanayi)` };
  }
  return { ok: true, reason: `${tier1.name} kurulabilir (${gCost} altın / ${iCost} sanayi, ${tier1.buildTurns} tur)` };
}

export function buildArtilleryFacility(
  state: GameState,
  nationId: string,
  coord: HexCoord
): { ok: boolean; facility?: ArtilleryFacility; log?: string } {
  const check = canBuildArtilleryFacilityAt(state, nationId, coord);
  if (!check.ok) return { ok: false };

  const tier1 = ARTILLERY_FACILITY_TIERS[1];
  const discount = hasAnyTech(state, nationId, ['art_engineering']) ? 0.85 : 1.0;
  const gCost = Math.round(tier1.goldCost * discount);
  const iCost = Math.round(tier1.industryCost * discount);
  const nation = state.nations[nationId];
  nation.gold -= gCost;
  nation.industry -= iCost;

  if (!state.facilities) state.facilities = {};
  const id = `fac_${nationId}_${coord.q}_${coord.r}_${state.turn}`;
  const turns = state.scenarioScale === 'short' ? 1 : tier1.buildTurns;
  const fac: ArtilleryFacility = {
    homeCityId:facilityCity(state,nationId,coord,true)?.id,
    id,
    name: tier1.name,
    nationId,
    coord: { ...coord },
    level: 1,
    hp: tier1.maxHp,
    maxHp: tier1.maxHp,
    construction: { targetLevel: 1, turnsRemaining: turns },
    queue: [],
    readyUnitTypeId: null,
  };
  state.facilities[id] = fac;
  return {
    ok: true,
    facility: fac,
    log: `🏭 ${NATIONS[nationId].name}, ${tier1.name} inşaatına başladı (${turns} tur).`,
  };
}

export function canUpgradeArtilleryFacility(
  state: GameState,
  facility: ArtilleryFacility
): { ok: boolean; reason: string; nextLevel?: 2 | 3 | 4; goldCost?: number; industryCost?: number } {
  if (facility.construction) return { ok: false, reason: 'Tesis zaten inşa/yükseltme hâlinde' };
  if (facility.level >= 4) return { ok: false, reason: 'Maksimum seviye (Sv.4 İmparatorluk Arsenali)' };
  const nextLvl = (facility.level + 1) as 2 | 3 | 4;
  const def = ARTILLERY_FACILITY_TIERS[nextLvl];
  if (!hasUnitTech(state, facility.nationId, def.requiredTechId)) {
    return { ok: false, reason: `Gerekli topçu teknolojisi açılmadı` };
  }
  const nation = state.nations[facility.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas nedeniyle yükseltilemez' };
  const discount = hasAnyTech(state, facility.nationId, ['art_engineering']) ? 0.85 : 1.0;
  const gCost = Math.round(def.goldCost * discount);
  const iCost = Math.round(def.industryCost * discount);
  if (nation.gold < gCost || nation.industry < iCost) {
    return { ok: false, reason: `Kaynak yetersiz (${gCost} altın / ${iCost} sanayi)`, nextLevel: nextLvl, goldCost: gCost, industryCost: iCost };
  }
  return { ok: true, reason: `${def.name} (Sv.${nextLvl}) yükseltilebilir`, nextLevel: nextLvl, goldCost: gCost, industryCost: iCost };
}

export function upgradeArtilleryFacility(state: GameState, facilityId: string): { ok: boolean; log?: string } {
  const fac = state.facilities?.[facilityId];
  if (!fac || fac.nationId !== state.activeNationId) return { ok: false };
  const check = canUpgradeArtilleryFacility(state, fac);
  if (!check.ok || !check.nextLevel) return { ok: false };
  const def = ARTILLERY_FACILITY_TIERS[check.nextLevel];
  const nation = state.nations[fac.nationId];
  nation.gold -= check.goldCost!;
  nation.industry -= check.industryCost!;
  const turns = state.scenarioScale === 'short' ? Math.max(1, Math.ceil(def.buildTurns * 0.5)) : def.buildTurns;
  fac.construction = { targetLevel: check.nextLevel, turnsRemaining: turns };
  return {
    ok: true,
    log: `🏭 ${fac.name} → ${def.name} (Sv.${check.nextLevel}) yükseltmesi başladı (${turns} tur).`,
  };
}

export function repairArtilleryFacility(state: GameState, facilityId: string): { ok: boolean; log?: string } {
  const fac = state.facilities?.[facilityId];
  if (!fac || fac.nationId !== state.activeNationId || fac.hp >= fac.maxHp) return { ok: false };
  const missing = Math.min(30, fac.maxHp - fac.hp);
  const gCost = Math.ceil(missing * 1.2);
  const iCost = Math.ceil(missing * 0.4);
  const nation = state.nations[fac.nationId];
  if (nation.gold < gCost || nation.industry < iCost) return { ok: false };
  nation.gold -= gCost;
  nation.industry -= iCost;
  fac.hp = Math.min(fac.maxHp, fac.hp + missing);
  return { ok: true, log: `🔧 ${fac.name} onarıldı (${fac.hp}/${fac.maxHp} HP).` };
}

export function canQueueArtilleryAtFacility(
  state: GameState,
  fac: ArtilleryFacility,
  typeId: string
): { ok: boolean; reason: string } {
  const def = UNIT_TYPES[typeId];
  if (!def || def.productionFacility !== 'artillery_foundry') return { ok: false, reason: 'Topçu birimi değil' };
  if (def.nationId && def.nationId !== fac.nationId) return { ok: false, reason: 'Başka ulusun özel topçusu' };
  if (fac.construction) return { ok: false, reason: 'Tesis inşaat hâlinde' };
  if (fac.hp <= 0) return { ok: false, reason: 'Tesis ağır hasarlı — önce onarın' };
  if (fac.queue.length >= 3) return { ok: false, reason: 'Üretim kuyruğu dolu (3/3)' };
  if (fac.level < (def.minFacilityLevel ?? 1)) {
    return { ok: false, reason: `Seviye ${def.minFacilityLevel} Topçu Tesisi gerekir` };
  }
  if (!hasUnitTech(state, fac.nationId, def.requiredTechId)) {
    return { ok: false, reason: 'Gerekli topçu teknolojisi açılmadı' };
  }
  const nation = state.nations[fac.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas: üretim kilitli' };
  if (def.isElite) {
    const ec = getEliteCapacityStatus(state, fac.nationId);
    if (ec.current >= ec.cap) return { ok: false, reason: `Elit kapasitesi dolu (${ec.current}/${ec.cap})` };
  }
  const cost = getEffectiveUnitCost(state, fac.nationId, typeId, null);
  const availFood = nation.food ?? 120;
  if (nation.gold < cost.gold || nation.manpower < cost.manpower || nation.industry < cost.industry || availFood < cost.food) {
    return { ok: false, reason: `Kaynak yetersiz (${cost.gold} altın / ${cost.manpower} insan gücü / ${cost.industry} sanayi / ${cost.food} erzak)` };
  }
  return { ok: true, reason: `Kuyruğa alınabilir (${cost.buildTurns} tur)` };
}

export function queueArtilleryProduction(
  state: GameState,
  facilityId: string,
  typeId: string
): { ok: boolean; log?: string } {
  const fac = state.facilities?.[facilityId];
  if (!fac || fac.nationId !== state.activeNationId) return { ok: false };
  const check = canQueueArtilleryAtFacility(state, fac, typeId);
  if (!check.ok) return { ok: false };
  const nation = state.nations[fac.nationId];
  const cost = getEffectiveUnitCost(state, fac.nationId, typeId, null);
  nation.gold -= cost.gold;
  nation.manpower -= cost.manpower;
  nation.industry -= cost.industry;
  if (nation.food !== undefined) nation.food = Math.max(0, nation.food - cost.food);
  fac.queue.push({ unitTypeId: typeId, turnsRemaining: cost.buildTurns, totalTurns: cost.buildTurns });
  return {
    ok: true,
    log: `💣 ${fac.name}: ${UNIT_TYPES[typeId].name} üretimi başladı (${cost.buildTurns} tur).`,
  };
}

function findSpawnHexNearFacility(state: GameState, fac: ArtilleryFacility): HexCoord | null {
  if (!getUnitAt(state, fac.coord)) return { ...fac.coord };
  for (const n of hexNeighbors(fac.coord)) {
    const t = state.tiles[hexKey(n)];
    if (t && t.terrain !== 'water' && t.terrain !== 'mountain' && !getUnitAt(state, n)) {
      if (!t.ownerNationId || t.ownerNationId === fac.nationId) return { ...n };
    }
  }
  return null;
}

export function spawnCompletedUnit(
  state: GameState,
  nationId: string,
  typeId: string,
  coord: HexCoord,
  city?: City | null
): Unit {
  const def = UNIT_TYPES[typeId];
  const maxMorale = computeUnitMaxMorale(state, nationId, typeId);
  const startXp = computeStartingXp(state, nationId, typeId, city);
  const navMpBonus = def.unitClass === 'naval' && hasAnyTech(state, nationId, ['uk_naval_supremacy']) ? 1 : 0;
  const maxMp = def.maxMp + navMpBonus;
  const id = `${nationId}_${typeId}_${state.turn}_${Math.floor(Math.random() * 100000)}`;
  const unit: Unit = {
    id,
    typeId,
    nationId,
    coord: { ...coord },
    hp: def.maxHp,
    maxHp: def.maxHp,
    morale: maxMorale,
    maxMorale,
    mpLeft: 0,
    maxMp,
    hasAttacked: true,
    stance: 'line',
    supplyStock: 3,
    supplyStatus: 'green',
    supplyPath: [],
    routedTurns: 0,
    xp: startXp,
  };
  state.units[id] = unit;
  return unit;
}

export function processTurnStartFacilities(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  for (const fac of Object.values(state.facilities ?? {})) {
    if (fac.nationId !== nationId) continue;

    // 1) Tesis kurulum/yükseltme
    if (fac.construction) {
      fac.construction.turnsRemaining -= 1;
      if (fac.construction.turnsRemaining <= 0) {
        const lvl = fac.construction.targetLevel;
        const def = ARTILLERY_FACILITY_TIERS[lvl];
        fac.level = lvl;
        fac.name = def.name;
        fac.maxHp = def.maxHp;
        fac.hp = def.maxHp;
        fac.construction = null;
        logs.push(`🏭 ${def.name} (Sv.${lvl}) tamamlandı ve üretime hazır!`);
      }
      continue;
    }

    // 2) Önceki turdan bekleyen hazır topçu varsa yerleştir
    if (fac.readyUnitTypeId) {
      const spot = findSpawnHexNearFacility(state, fac);
      if (spot) {
        const tId = fac.readyUnitTypeId;
        fac.readyUnitTypeId = null;
        spawnCompletedUnit(state, nationId, tId, spot, null);
        logs.push(`💣 ${fac.name}: Bekleyen ${UNIT_TYPES[tId].name} sahaya sevk edildi!`);
      }
      continue;
    }

    // 3) Kuyruktaki topçu üretimini 1 tur ilerlet
    if (fac.queue.length > 0 && fac.hp > 0) {
      const order = fac.queue[0];
      order.turnsRemaining -= 1;
      if (order.turnsRemaining <= 0) {
        fac.queue.shift();
        const spot = findSpawnHexNearFacility(state, fac);
        if (spot) {
          spawnCompletedUnit(state, nationId, order.unitTypeId, spot, null);
          logs.push(`💣 ${fac.name}: ${UNIT_TYPES[order.unitTypeId].name} üretimi tamamlandı!`);
        } else {
          // §2.1: Boş kare yoksa tamamlanan üretim güvenle korunur!
          fac.readyUnitTypeId = order.unitTypeId;
          logs.push(`💣 ${fac.name}: ${UNIT_TYPES[order.unitTypeId].name} hazır (boş kare bekleniyor).`);
        }
      }
    }
  }
  return logs;
}

/** Düşman topçu tesisini ele geçirince yarım üretimi iptal eder ve hasar verir */
export function handleFacilityCapture(_state: GameState, fac: ArtilleryFacility, newOwnerId: string): string {
  const oldName = NATIONS[fac.nationId]?.name ?? fac.nationId;
  fac.nationId = newOwnerId;
  fac.queue = [];
  fac.readyUnitTypeId = null;
  fac.construction = null;
  fac.hp = Math.max(15, Math.round(fac.hp * 0.65));
  return `🏭 ${NATIONS[newOwnerId].name}, ${oldName} devleti ${fac.name} tesisini ele geçirdi!`;
}

// ===== 2. TERSANELER VE GEMİ ÜRETİM KUYRUĞU (§2.2 & §4) =====

export function canUpgradeShipyard(
  state: GameState,
  city: City
): { ok: boolean; reason: string; nextLevel?: 1 | 2 | 3 | 4; goldCost?: number; industryCost?: number } {
  if (!city.isPort) return { ok: false, reason: 'Tersane için liman/kıyı bağlantısı gerekir' };
  if (city.shipyardConstruction) return { ok: false, reason: 'Tersane inşaatı sürüyor' };
  const cur = city.shipyardLevel ?? 0;
  if (!cur && usedSlots(city,state,true)>=city.maxSlots) return {ok:false,reason:'Tersane için boş şehir alanı gerekli.'};
  if (cur >= 4) return { ok: false, reason: 'Maksimum tersane seviyesi (Sv.4)' };
  const next = (cur + 1) as 1 | 2 | 3 | 4;
  const def = SHIPYARD_TIERS[next];
  if (!hasUnitTech(state, city.nationId, def.requiredTechId)) {
    return { ok: false, reason: 'Gerekli denizcilik teknolojisi açılmadı' };
  }
  const nation = state.nations[city.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas: tersane geliştirilemez' };
  const disc = hasAnyTech(state, city.nationId, ['nav_improved_shipyards']) ? 0.85 : 1.0;
  const gCost = Math.round(def.goldCost * disc);
  const iCost = Math.round(def.industryCost * disc);
  if (nation.gold < gCost || nation.industry < iCost) {
    return { ok: false, reason: `Kaynak yetersiz (${gCost} altın / ${iCost} sanayi)`, nextLevel: next, goldCost: gCost, industryCost: iCost };
  }
  return { ok: true, reason: `${def.name} (Sv.${next}) kurulabilir`, nextLevel: next, goldCost: gCost, industryCost: iCost };
}

export function startShipyardUpgrade(state: GameState, cityId: string): { ok: boolean; log?: string } {
  const city = state.cities[cityId];
  if (!city || city.nationId !== state.activeNationId) return { ok: false };
  const check = canUpgradeShipyard(state, city);
  if (!check.ok || !check.nextLevel) return { ok: false };
  const def = SHIPYARD_TIERS[check.nextLevel];
  const nation = state.nations[city.nationId];
  nation.gold -= check.goldCost!;
  nation.industry -= check.industryCost!;
  const turns = state.scenarioScale === 'short' ? Math.max(1, Math.ceil(def.buildTurns * 0.5)) : def.buildTurns;
  city.shipyardConstruction = { targetLevel: check.nextLevel, turnsRemaining: turns };
  return {
    ok: true,
    log: `⚓ ${city.name}: ${def.name} (Sv.${check.nextLevel}) inşaatı başladı (${turns} tur).`,
  };
}

export function canQueueNavalAtCity(
  state: GameState,
  city: City,
  typeId: string
): { ok: boolean; reason: string } {
  const def = UNIT_TYPES[typeId];
  if (!def || def.productionFacility !== 'shipyard') return { ok: false, reason: 'Savaş gemisi değil' };
  if (def.nationId && def.nationId !== city.nationId) return { ok: false, reason: 'Başka ulusun özel gemisi' };
  if (!city.isPort) return { ok: false, reason: 'Liman şehri değil' };
  if(mainYardClosed(state,city)) return {ok:false,reason:'İmparatorluk Tersanesi inşaatı sürüyor.'};
  const yardLvl = city.shipyardLevel ?? 0;
  if (yardLvl < (def.minFacilityLevel ?? 1)) {
    return { ok: false, reason: `Seviye ${def.minFacilityLevel ?? 1} Tersane gerekir` };
  }
  if (!hasUnitTech(state, city.nationId, def.requiredTechId)) {
    return { ok: false, reason: 'Gerekli denizcilik teknolojisi açılmadı' };
  }
  if ((city.navalQueue?.length ?? 0) >= 3) return { ok: false, reason: 'Tersane kuyruğu dolu (3/3)' };
  const nation = state.nations[city.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas: gemi üretimi kilitli' };
  if (def.isElite) {
    const ec = getEliteCapacityStatus(state, city.nationId);
    if (ec.current >= ec.cap) return { ok: false, reason: `Elit kapasitesi dolu (${ec.current}/${ec.cap})` };
  }
  const cost = getEffectiveUnitCost(state, city.nationId, typeId, city);
  const availFood = nation.food ?? 120;
  if (nation.gold < cost.gold || nation.manpower < cost.manpower || nation.industry < cost.industry || availFood < cost.food) {
    return { ok: false, reason: `Kaynak yetersiz (${cost.gold} altın / ${cost.manpower} insan gücü / ${cost.industry} sanayi / ${cost.food} erzak)` };
  }
  return { ok: true, reason: `Kızağa konabilir (${cost.buildTurns} tur)` };
}

export function queueNavalProduction(
  state: GameState,
  cityId: string,
  typeId: string
): { ok: boolean; log?: string } {
  const city = state.cities[cityId];
  if (!city || city.nationId !== state.activeNationId) return { ok: false };
  const check = canQueueNavalAtCity(state, city, typeId);
  if (!check.ok) return { ok: false };
  const nation = state.nations[city.nationId];
  const cost = getEffectiveUnitCost(state, city.nationId, typeId, city);
  nation.gold -= cost.gold;
  nation.manpower -= cost.manpower;
  nation.industry -= cost.industry;
  if (nation.food !== undefined) nation.food = Math.max(0, nation.food - cost.food);
  if (!city.navalQueue) city.navalQueue = [];
  city.navalQueue.push({ unitTypeId: typeId, turnsRemaining: cost.buildTurns, totalTurns: cost.buildTurns });
  return {
    ok: true,
    log: `⚓ ${city.name} Tersanesi: ${UNIT_TYPES[typeId].name} kızağa kondu (${cost.buildTurns} tur).`,
  };
}

function findWaterSpawnNearPort(state: GameState, city: City): HexCoord | null {
  for (const n of hexNeighbors(city.coord)) {
    const t = state.tiles[hexKey(n)];
    if (t && t.terrain === 'water' && !getUnitAt(state, n)) return { ...n };
  }
  return null;
}

export function processTurnStartShipyards(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  for (const city of Object.values(state.cities)) {
    if (city.nationId !== nationId || !city.isPort) continue;

    if(mainYardClosed(state,city)) continue;
    if (city.readyNavalUnitTypeId) {
      const spot = findWaterSpawnNearPort(state, city);
      if (spot) {
        const tId = city.readyNavalUnitTypeId;
        city.readyNavalUnitTypeId = null;
        spawnCompletedUnit(state, nationId, tId, spot, city);
        logs.push(`⚓ ${city.name}: Bekleyen ${UNIT_TYPES[tId].name} denize indirildi!`);
      }
      continue;
    }

    if (city.navalQueue && city.navalQueue.length > 0) {
      const order = city.navalQueue[0];
      order.turnsRemaining -= 1;
      if (order.turnsRemaining <= 0) {
        city.navalQueue.shift();
        const spot = findWaterSpawnNearPort(state, city);
        if (spot) {
          spawnCompletedUnit(state, nationId, order.unitTypeId, spot, city);
          logs.push(`⚓ ${city.name} Tersanesi: ${UNIT_TYPES[order.unitTypeId].name} denize indirildi!`);
        } else {
          city.readyNavalUnitTypeId = order.unitTypeId;
          logs.push(`⚓ ${city.name}: ${UNIT_TYPES[order.unitTypeId].name} hazır (boş deniz karesi bekleniyor).`);
        }
      }
    }
  }
  return logs;
}

// ===== 3. BİRLİK MODERNİZASYONU (§5 — 1 TUR, XP/GENERAL/HP ORANI KORUNUR!) =====

export interface UnitUpgradeInfo {
  canUpgrade: boolean;
  reason: string;
  targetTypeId: string | null;
  goldCost: number;
  industryCost: number;
  turns: number;
  shipyardCityId?: string;
}

export function getUnitUpgradeInfo(state: GameState, unit: Unit): UnitUpgradeInfo {
  const oldDef = UNIT_TYPES[unit.typeId];
  if (unit.isHomelandMilitia || oldDef?.isHomelandMilitia) {
    return { canUpgrade: false, reason: 'Vatan Savunması milisi normal askere dönüştürülemez', targetTypeId: null, goldCost: 0, industryCost: 0, turns: 0 };
  }
  if (!oldDef?.upgradesTo) {
    return { canUpgrade: false, reason: 'En üst teknolojik seviyede', targetTypeId: null, goldCost: 0, industryCost: 0, turns: 0 };
  }
  const newDef = UNIT_TYPES[oldDef.upgradesTo];
  if (!newDef) {
    return { canUpgrade: false, reason: 'Hedef sınıf bulunamadı', targetTypeId: null, goldCost: 0, industryCost: 0, turns: 0 };
  }

  const prDiscount = hasAnyTech(state, unit.nationId, ['pr_military_industrialization']) ? 0.8 : 1.0;
  const projDiscount = state.nations[unit.nationId]?.completedProjects?.includes('grand_modernization') ? 0.7 : 1.0;
  const baseGold = Math.max(15, Math.ceil((newDef.goldCost - oldDef.goldCost) * 1.2 * prDiscount * projDiscount));
  const baseIndustry = Math.max(5, Math.ceil(Math.max(5, newDef.industryCost - oldDef.industryCost) * 1.15 * prDiscount * projDiscount));

  const factor = unit.nationId==='prussia' ? 0.7 : 1;
  const goldCost = Math.round(baseGold * factor);
  const industryCost = Math.max(0,Math.round(baseIndustry*factor)-training(state,unit.nationId,newDef).upgradeDiscount);
  // V5 §14 & Check #3: Ağır gemi modernizasyonu 2–3 tur sürer ve tersane kapasitesi tüketir!
  const isHeavyShip =
    newDef.unitClass === 'naval' &&
    (newDef.id.includes('ship_of') || newDef.id.includes('battleship') || newDef.id.includes('ironclad'));
  const turns = newDef.unitClass === 'naval' && isHeavyShip ? (newDef.tier >= 4 ? 3 : 2) : 1;

  if (unit.upgradingTo) {
    return { canUpgrade: false, reason: `Modernizasyon sürüyor (${unit.upgradingTo.turnsRemaining} tur)`, targetTypeId: newDef.id, goldCost, industryCost, turns };
  }
  if (unit.routedTurns > 0) {
    return { canUpgrade: false, reason: 'Bozgundaki birlik modernize edilemez', targetTypeId: newDef.id, goldCost, industryCost, turns };
  }
  if (!hasUnitTech(state, unit.nationId, newDef.requiredTechId)) {
    return { canUpgrade: false, reason: 'Üst seviye teknolojisi açılmadı', targetTypeId: newDef.id, goldCost, industryCost, turns };
  }

  // Aktif muharebede / düşmanla bitişik olmamalı
  const adjWarEnemy = hexNeighbors(unit.coord).some((n) => {
    const u = getUnitAt(state, n);
    return u && areAtWar(state, unit.nationId, u.nationId);
  });
  if (adjWarEnemy) {
    return { canUpgrade: false, reason: 'Düşmanla temas hâlindeyken modernize edilemez', targetTypeId: newDef.id, goldCost, industryCost, turns };
  }

  // Uygun üretim merkezine erişim kontrolü
  let hasFacilityAccess = false;
  let shipyardCityId: string | undefined;
  if (newDef.productionFacility === 'shipyard' || newDef.unitClass === 'naval') {
    const yard = findAdjacentFriendlyShipyard(state, unit);
    if (yard && (yard.shipyardLevel ?? 0) >= (newDef.minFacilityLevel ?? 1)) {
      // Check #3: Aynı tersane çevresinde eş zamanlı en fazla 1 gemi modernize edilebilir!
      const dockBusy = Object.values(state.units).some(
        (other) => other.id !== unit.id && other.upgradingTo && other.modernizingShipyardCityId === yard.id
      );
      if (dockBusy) {
        return {
          canUpgrade: false,
          reason: `${yard.name} Tersanesi havuzu başka bir geminin modernizasyonuyla dolu`,
          targetTypeId: newDef.id,
          goldCost,
          industryCost,
          turns,
        };
      }
      hasFacilityAccess = true;
      shipyardCityId = yard.id;
    }
  } else if (newDef.productionFacility === 'artillery_foundry') {
    hasFacilityAccess = Object.values(state.facilities ?? {}).some(
      (f) =>
        f.nationId === unit.nationId &&
        !f.construction &&
        f.level >= (newDef.minFacilityLevel ?? 1) &&
        hexDistance(f.coord, unit.coord) <= 3
    );
  } else {
    hasFacilityAccess = Object.values(state.cities).some((c) => {
      if (c.nationId !== unit.nationId || hexDistance(c.coord, unit.coord) > 3) return false;
      if (newDef.productionFacility === 'city') return true;
      return c.buildings.includes(newDef.productionFacility as BuildingId);
    });
  }

  if (!hasFacilityAccess) {
    const facNames: Record<string, string> = {
      city: 'dost şehre',
      barracks: 'Kışlalı şehre',
      cavalry_academy: 'Süvari Akademili şehre',
      artillery_foundry: `Sv.${newDef.minFacilityLevel ?? 1} Topçu Tesisine`,
      shipyard: `Sv.${newDef.minFacilityLevel ?? 1} Tersaneye`,
      logistics_center: 'Lojistik Merkezine',
    };
    return {
      canUpgrade: false,
      reason: `Yakında ${facNames[newDef.productionFacility] ?? 'üretim tesisine'} erişim gerekir (≤3 kare)`,
      targetTypeId: newDef.id,
      goldCost,
      industryCost,
      turns,
    };
  }

  const nation = state.nations[unit.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) {
    return { canUpgrade: false, reason: 'Ağır iflas nedeniyle modernizasyon kilitli', targetTypeId: newDef.id, goldCost, industryCost, turns };
  }
  if (nation.gold < goldCost || nation.industry < industryCost) {
    return {
      canUpgrade: false,
      reason: `Kaynak yetersiz (${goldCost} altın / ${industryCost} sanayi)`,
      targetTypeId: newDef.id,
      goldCost,
      industryCost,
      turns,
    };
  }

  return {
    canUpgrade: true,
    reason: `${oldDef.name} → ${newDef.name} (${turns} tur, XP/General/HP oranı korunur)`,
    targetTypeId: newDef.id,
    goldCost,
    industryCost,
    turns,
    shipyardCityId,
  };
}

export function startUnitUpgrade(state: GameState, unitId: string): { ok: boolean; log?: string } {
  const unit = state.units[unitId];
  if (!unit || unit.nationId !== state.activeNationId) return { ok: false };
  const info = getUnitUpgradeInfo(state, unit);
  if (!info.canUpgrade || !info.targetTypeId) return { ok: false };

  const nation = state.nations[unit.nationId];
  nation.gold -= info.goldCost;
  nation.industry -= info.industryCost;
  unit.upgradingTo = { targetTypeId: info.targetTypeId, turnsRemaining: info.turns };
  unit.modernizingShipyardCityId = info.shipyardCityId;
  unit.mpLeft = 0;
  unit.hasAttacked = true;
  return {
    ok: true,
    log: `⬆ ${UNIT_TYPES[unit.typeId].name} modernizasyona alındı → ${UNIT_TYPES[info.targetTypeId].name} (${info.turns} tur, -${info.goldCost} altın/-${info.industryCost} sanayi).`,
  };
}

export function processTurnStartUnitUpgrades(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  for (const unit of Object.values(state.units)) {
    if (unit.nationId !== nationId || !unit.upgradingTo) continue;
    unit.upgradingTo.turnsRemaining -= 1;
    if (unit.upgradingTo.turnsRemaining <= 0) {
      const oldDef = UNIT_TYPES[unit.typeId];
      const newDef = UNIT_TYPES[unit.upgradingTo.targetTypeId];
      unit.upgradingTo = null;
      unit.modernizingShipyardCityId = undefined;
      if (!newDef) continue;

      const hpRatio = unit.hp / Math.max(1, unit.maxHp);
      const genHpBonus = unit.generalId ? getGeneralDef(state, unit.generalId)!.hpBonus : 0;
      const genMpBonus = Math.max(0, unit.maxMp - oldDef.maxMp - (unit.researchMp ?? 0));
      unit.researchMp = 0;

      unit.typeId = newDef.id;
      unit.maxHp = newDef.maxHp + genHpBonus;
      unit.hp = Math.max(1, Math.min(unit.maxHp, Math.round(unit.maxHp * hpRatio)));
      unit.maxMorale = computeUnitMaxMorale(state, nationId, newDef.id);
      unit.morale = Math.min(unit.maxMorale, unit.morale);
      const navExtra = newDef.unitClass === 'naval' && hasAnyTech(state, nationId, ['uk_naval_supremacy']) ? 1 : 0;
      unit.maxMp = newDef.maxMp + genMpBonus + navExtra;
      unit.mpLeft = 0;
      unit.hasAttacked = true;
      logs.push(`🎖 MODERNİZASYON TAMAMLANDI: ${oldDef.name} → ${newDef.name} (XP ${unit.xp} korundu)!`);
    }
  }
  return logs;
}

// ===== 4. TERHİS VE YEDEK ORDU SİSTEMİ (V5 §4.1 & §4.2 — Check #6 & #7 Korumalı!) =====

/** Bir birliği terhis eder: kalan HP oranıyla %50 İG + %25 Sanayi iadesi, 0 Altın; Halk Milisinde 0 iade! */
export function disbandUnit(
  state: GameState,
  unitId: string
): { ok: boolean; log?: string; manpowerRefund: number; industryRefund: number } {
  const unit = state.units[unitId];
  if (!unit || unit.nationId !== state.activeNationId) {
    return { ok: false, manpowerRefund: 0, industryRefund: 0 };
  }
  const nation = state.nations[unit.nationId];
  const def = UNIT_TYPES[unit.typeId];
  const hpRatio = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));

  // Check #6 & #7: Ücretsiz halk milisinden kaynak üretilemez; altın iadesi 0 olduğu için al-terhis sömürüsü yok!
  const manpowerRefund =
    unit.isHomelandMilitia || def?.isHomelandMilitia
      ? 0
      : Math.floor((def?.manpowerCost ?? 0) * hpRatio * FOOD_V5.disbandManpowerRefundRatio);
  const industryRefund =
    unit.isHomelandMilitia || def?.isHomelandMilitia
      ? 0
      : Math.floor((def?.industryCost ?? 0) * hpRatio * FOOD_V5.disbandIndustryRefundRatio);

  if (unit.generalId) {
    const rt = getGeneralRuntime(state, unit.nationId, unit.generalId);
    rt.unassignedTurn = state.turn;
  }

  nation.manpower += manpowerRefund;
  nation.industry += industryRefund;
  if (nation.v5Stats) nation.v5Stats.demobilizedCount += 1;
  removeUnit(state, unitId);

  return {
    ok: true,
    manpowerRefund,
    industryRefund,
    log: `📤 ${unit.customName || def?.name || unitId} terhis edildi (+${manpowerRefund} insan gücü, +${industryRefund} Sanayi).`,
  };
}

/** Tecrübeli birliği Yedek Orduya çeker (%20 erzak tüketimi; XP korunur; 2 turda çağrılır — §4.2) */
export function moveUnitToReserve(state: GameState, unitId: string): { ok: boolean; log?: string } {
  const unit = state.units[unitId];
  if (!unit || unit.nationId !== state.activeNationId) return { ok: false };
  const def = UNIT_TYPES[unit.typeId];
  if (!def || unit.isHomelandMilitia || def.isHomelandMilitia || def.unitClass === 'naval') return { ok: false };
  if (unit.routedTurns > 0 || unit.upgradingTo) return { ok: false };

  const adjEnemy = hexNeighbors(unit.coord).some((n) => {
    const u = getUnitAt(state, n);
    return u && areAtWar(state, unit.nationId, u.nationId);
  });
  if (adjEnemy) return { ok: false };

  const nearFriendlyCity = Object.values(state.cities).some(
    (c) => c.nationId === unit.nationId && hexDistance(c.coord, unit.coord) <= 4
  );
  if (!nearFriendlyCity) return { ok: false };

  const nation = state.nations[unit.nationId];
  if (!nation.reserves) nation.reserves = [];
  if (unit.generalId) {
    const rt = getGeneralRuntime(state, unit.nationId, unit.generalId);
    rt.unassignedTurn = state.turn;
  }

  const reserveEntry: ReserveUnit = {
    id: `res_${unit.id}`,
    typeId: unit.typeId,
    nationId: unit.nationId,
    customName: unit.customName,
    hpRatio: Math.max(0.1, Math.min(1, unit.hp / Math.max(1, unit.maxHp))),
    xp: unit.xp,
    generalId: null,
    storedTurn: state.turn,
    recallingTurns: 0,
    recallCityId: null,
  };
  nation.reserves.push(reserveEntry);
  if (nation.v5Stats) nation.v5Stats.reserveUsedCount += 1;
  removeUnit(state, unitId);

  return {
    ok: true,
    log: `🏕 ${reserveEntry.customName || def.name} (XP ${reserveEntry.xp}) Yedek Orduya alındı (%20 erzak tüketimi).`,
  };
}

/** Yedek Ordu birliğini 2 turluk göreve çağrı sürecine alır (§4.2) */
export function startReserveRecall(
  state: GameState,
  nationId: string,
  reserveId: string,
  cityId?: string
): { ok: boolean; log?: string } {
  const nation = state.nations[nationId];
  if (!nation?.reserves) return { ok: false };
  const entry = nation.reserves.find((r) => r.id === reserveId);
  if (!entry || entry.recallingTurns > 0) return { ok: false };

  const targetCity =
    (cityId && state.cities[cityId]?.nationId === nationId ? state.cities[cityId] : null) ??
    Object.values(state.cities).find((c) => c.nationId === nationId && c.isCapital) ??
    Object.values(state.cities).find((c) => c.nationId === nationId);
  if (!targetCity) return { ok: false };

  entry.recallingTurns = state.scenarioScale === 'short' ? 1 : FOOD_V5.reserveRecallTurns;
  entry.recallCityId = targetCity.id;
  return {
    ok: true,
    log: `📯 Yedek birlik ${entry.customName || UNIT_TYPES[entry.typeId]?.name} göreve çağrıldı (${entry.recallingTurns} tur → ${targetCity.name}).`,
  };
}

/** Tur başında çağrılan yedek birlikleri haritaya konuşlandırır */
export function processTurnStartReserves(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  const nation = state.nations[nationId];
  if (!nation?.reserves || nation.reserves.length === 0) return logs;

  const remaining: ReserveUnit[] = [];
  for (const r of nation.reserves) {
    if (r.recallingTurns <= 0) {
      remaining.push(r);
      continue;
    }
    r.recallingTurns -= 1;
    if (r.recallingTurns > 0) {
      remaining.push(r);
      continue;
    }

    const city =
      (r.recallCityId && state.cities[r.recallCityId]?.nationId === nationId ? state.cities[r.recallCityId] : null) ??
      Object.values(state.cities).find((c) => c.nationId === nationId && !getUnitAt(state, c.coord)) ??
      Object.values(state.cities).find((c) => c.nationId === nationId);
    if (!city) {
      r.recallingTurns = 1;
      remaining.push(r);
      continue;
    }

    let spawnCoord: HexCoord | null = !getUnitAt(state, city.coord) ? city.coord : null;
    if (!spawnCoord) {
      for (const n of hexNeighbors(city.coord)) {
        const t = state.tiles[hexKey(n)];
        if (t && t.terrain !== 'water' && t.terrain !== 'mountain' && !getUnitAt(state, n)) {
          spawnCoord = n;
          break;
        }
      }
    }
    if (!spawnCoord) {
      r.recallingTurns = 1;
      remaining.push(r);
      continue;
    }

    const spawned = spawnCompletedUnit(state, nationId, r.typeId, spawnCoord, city);
    spawned.xp = r.xp;
    spawned.customName = r.customName;
    spawned.hp = Math.max(1, Math.round(spawned.maxHp * r.hpRatio));
    logs.push(`⚔ YEDEK BİRLİK GÖREVDE: ${spawned.customName || UNIT_TYPES[spawned.typeId]?.name} (${city.name}, XP ${spawned.xp})!`);
  }
  nation.reserves = remaining;
  return logs;
}
