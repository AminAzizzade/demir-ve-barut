import {moraleLoss} from './nationalPowers.js';
import { removeUnit } from './unitLoss.js';
import { attrition } from './militaryTech.js';
import { GameState, Unit } from '../types.js';
import { hexKey, hexNeighbors } from '../hex/coords.js';
import { findSupplyPath, getUnitAt } from '../hex/pathfinding.js';
import { UNIT_TYPES } from '../../data/units.js';
import { getGeneralDef } from '../../data/generals.js';
import { COMBAT_V4, ECONOMY_V4 } from '../../data/balanceV4.js';
import { hasAnyTech } from './tech.js';
import { areAtWar, isSupplyPartner } from './diplomacy.js';
import { getHungerModifiers } from './food.js';

/**
 * Bir ülkenin haritadaki tüm aktif ikmal düğümlerini toplar:
 * - Kendi şehirleri (occupationTurns === 0 -> 5 hex tam; > 0 -> 3 hex kısıtlı)
 * - Limanlar (4–5 hex)
 * - Sahra İkmal Depoları: Bug #12 fix — YALNIZCA kendi şehrine/limanına bağlıysa 3–4 hex mobil üs olur!
 */
export function buildSupplyHubs(
  state: GameState,
  nationId: string
): Map<string, { maxRange: number; restricted: boolean }> {
  const cityHubs = new Map<string, { maxRange: number; restricted: boolean }>();

  const techRangeBonus =
    (hasAnyTech(state, nationId, ['log_supply_convoys', 'supply_convoys']) ? 1 : 0) +
    (hasAnyTech(state, nationId, ['log_railroads', 'early_railroads']) ? 1 : 0) +
    (hasAnyTech(state, nationId, ['log_modern_logistics']) ? 1 : 0) +
    (hasAnyTech(state, nationId, ['fr_corps_logistics', 'ru_winter_logistics', 'au_danube_logistics']) ? 1 : 0) +
    (state.nations[nationId]?.completedProjects?.includes('imperial_railways') ? 2 : 0);

  for (const city of Object.values(state.cities)) {
    if (!isSupplyPartner(state, nationId, city.nationId)) continue;
    const key = hexKey(city.coord);
    const railBonus = city.buildings.includes('rail_station') ? 2 : 0;
    const logCenterBonus = city.buildings.includes('logistics_center') ? 1 : 0;

    if (city.isPort) {
      const restricted = city.occupationTurns > 1;
      const maxRange = (city.occupationTurns === 0 ? 5 : 4) + railBonus + logCenterBonus + techRangeBonus;
      cityHubs.set(key, { maxRange, restricted });
    } else {
      const restricted = city.occupationTurns > 0;
      const maxRange = (restricted ? 3 : 5) + railBonus + logCenterBonus + techRangeBonus;
      cityHubs.set(key, { maxRange, restricted });
    }
  }

  const hubs = new Map(cityHubs);
  const depotExtra = hasAnyTech(state, nationId, ['log_field_depots']) ? 1 : 0;

  // Bug #12 fix: İkmal deposu yalnızca gerçek bir şehir/liman düğümüne bağlıysa ikmal uzatabilir (kendi kendini besleyemez!)
  for (const unit of Object.values(state.units)) {
    if (!isSupplyPartner(state, nationId, unit.nationId)) continue;
    const def = UNIT_TYPES[unit.typeId];
    if (!def || def.unitClass !== 'depot') continue;
    const key = hexKey(unit.coord);
    if (hubs.has(key)) continue;
    const toCity = findSupplyPath(state, nationId, unit.coord, cityHubs);
    if (toCity && toCity.withinRange) {
      const tierRange = def.tier >= 3 ? 4 : def.tier === 2 ? 3 : 2;
      hubs.set(key, { maxRange: tierRange + depotExtra, restricted: toCity.restricted });
    }
  }

  return hubs;
}

/** Geminin dost bir tersane limanında veya bitişiğinde olup olmadığını kontrol eder */
export function findAdjacentFriendlyShipyard(state: GameState, unit: Unit) {
  for (const n of hexNeighbors(unit.coord)) {
    const t = state.tiles[hexKey(n)];
    if (!t?.cityId) continue;
    const city = state.cities[t.cityId];
    if (city && isSupplyPartner(state, unit.nationId, city.nationId) && city.isPort && (city.shipyardLevel ?? 0) > 0) {
      return city;
    }
  }
  return null;
}

/** Sadece görsel önizleme ve durum güncellemesi için ikmal yolunu yeniden hesaplar */
export function refreshSupplyPaths(state: GameState, nationId: string): void {
  const hubs = buildSupplyHubs(state, nationId);
  const enemyHexes = new Set<string>();
  const enemyCavHexes = new Set<string>();
  for (const u of Object.values(state.units)) {
    if (areAtWar(state, nationId, u.nationId)) {
      const k = hexKey(u.coord);
      enemyHexes.add(k);
      if (UNIT_TYPES[u.typeId]?.unitClass === 'cavalry') enemyCavHexes.add(k);
    }
  }

  for (const unit of Object.values(state.units)) {
    if (unit.nationId !== nationId) continue;
    const def = UNIT_TYPES[unit.typeId];
    if (!def) continue;
    if (def.unitClass === 'naval') {
      unit.supplyPath = [];
      const nearYard = findAdjacentFriendlyShipyard(state, unit);
      unit.supplyStock = 3;
      unit.supplyStatus = nearYard ? 'green' : 'yellow';
      continue;
    }
    if (unit.isHomelandMilitia) { unit.supplyPath=[]; unit.supplyStock=3; unit.supplyStatus='green'; continue; }
    const result = findSupplyPath(state, nationId, unit.coord, hubs, enemyHexes);
    unit.supplyPath = result ? result.path : [];

    // Bug #3 fix: Yalnızca SAVAŞTA olunan düşman süvarisi ikmal yolunu taciz eder (O(1) set kontrolü!)
    let harassed = false;
    if (result && enemyCavHexes.size > 0) {
      outer: for (const p of result.path) {
        for (const n of hexNeighbors(p)) {
          if (enemyCavHexes.has(hexKey(n))) {
            harassed = true;
            break outer;
          }
        }
      }
    }

    if (result && result.withinRange && !result.restricted && !harassed && unit.supplyStock >= 2) {
      unit.supplyStatus = 'green';
    } else if (unit.supplyStock > 0) {
      unit.supplyStatus = result && result.withinRange && !result.restricted && !harassed ? 'green' : 'yellow';
    } else {
      unit.supplyStatus = 'red';
    }
  }
}

/**
 * V4 Tur Başı İkmal & Otomatik Ücretli Takviye:
 * - Ücretsiz sınırsız iyileşme kaldırıldı (Altın + İnsan Gücü öder; tam canlı birlikten ücret alınmaz).
 * - Gemiler açık denizde ücretsiz iyileşmez; yalnızca dost Tersanede Altın + Sanayi ile onarılır.
 * - İflas >= 2 turda ücretli takviye otomatik durur.
 */
export function processTurnStartSupply(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  const nation = state.nations[nationId];
  const reinforceMode = nation.autoReinforceMode ?? 'all';
  const hungerMod = getHungerModifiers(nation.hunger ?? 0);
  const reinforceAllowed = reinforceMode !== 'off' && (nation.bankruptcyTurns ?? 0) < 2 && hungerMod.reinforcementFactor > 0;
  const frMoraleBonus = hasAnyTech(state, nationId, ['fr_corps_logistics']) ? 10 : 0;
  const ruWinterAttrMult = hasAnyTech(state, nationId, ['ru_winter_logistics']) ? 0.7 : 1.0;

  // Şehir işgal sayaçlarını azalt
  for (const city of Object.values(state.cities)) {
    if (city.nationId === nationId && city.occupationTurns > 0) {
      const garrison = getUnitAt(state, city.coord);
      const step = garrison && garrison.nationId === nationId ? 2 : 1;
      city.occupationTurns = Math.max(0, city.occupationTurns - step);
      if (city.occupationTurns === 0) {
        logs.push(`${city.name} artık Tam İkmal Üssü olarak çalışıyor!`);
      }
    }
  }

  const hubs = buildSupplyHubs(state,nationId);
  const destroyedIds: string[] = [];
  const enemyHexes = new Set<string>();
  const enemyCavHexes = new Set<string>();
  const unitByHex = new Map<string, Unit>();
  for (const u of Object.values(state.units)) {
    if (!unitByHex.has(hexKey(u.coord))) unitByHex.set(hexKey(u.coord), u);
    if (areAtWar(state, nationId, u.nationId)) {
      const k = hexKey(u.coord);
      enemyHexes.add(k);
      if (UNIT_TYPES[u.typeId]?.unitClass === 'cavalry') enemyCavHexes.add(k);
    }
  }

  for (const unit of Object.values(state.units)) {
    if (unit.nationId !== nationId) continue;
    const def = UNIT_TYPES[unit.typeId];
    if (!def) continue;

    // 1) DONANMA: Açık denizde ücretsiz tamir YOK! Yalnızca dost tersane yanında ücretli onarım
    if (def.unitClass === 'naval') {
      unit.supplyPath = [];
      unit.supplyStock = 3;
      const yardCity = findAdjacentFriendlyShipyard(state, unit);
      unit.supplyStatus = yardCity ? 'green' : 'yellow';
      unit.morale = Math.min(unit.maxMorale, unit.morale + (yardCity ? 14 : 4));

      if (yardCity && reinforceAllowed && unit.hp < unit.maxHp) {
        const projMult = nation.completedProjects?.includes('imperial_shipyard') ? 1.4 : 1.0;
        const baseCap =
          yardCity.specialization === 'naval_base'
            ? Math.round(ECONOMY_V4.navalRepairHpPerTurn * 1.4 * projMult)
            : Math.round(ECONOMY_V4.navalRepairHpPerTurn * projMult);
        const repairCap = Math.max(0, Math.round(baseCap * hungerMod.reinforcementFactor));
        const missing = Math.min(repairCap, unit.maxHp - unit.hp);
        const ratio = missing / unit.maxHp;
        const fullGold = def.goldCost * ratio * ECONOMY_V4.navalRepairGoldRatio;
        const fullInd = def.industryCost * ratio * ECONOMY_V4.navalRepairIndustryRatio;
        const scale = Math.min(
          1,
          fullGold > 0 ? nation.gold / fullGold : 1,
          fullInd > 0 ? nation.industry / fullInd : 1
        );
        const actual = Math.floor(missing * scale);
        if (actual > 0) {
          const effRatio = actual / unit.maxHp;
          nation.gold = Math.max(0, nation.gold - Math.ceil(def.goldCost * effRatio * ECONOMY_V4.navalRepairGoldRatio));
          nation.industry = Math.max(
            0,
            nation.industry - Math.ceil(def.industryCost * effRatio * ECONOMY_V4.navalRepairIndustryRatio)
          );
          unit.hp = Math.min(unit.maxHp, unit.hp + actual);
        }
      }
      continue;
    }

    // V5 §5.2: Vatan Savunması Milisi anavatan savunmasında yerel halk desteğiyle beslenir (erzak/altın takviye yemez)
    if (unit.isHomelandMilitia) {
      unit.supplyStock = 3;
      unit.supplyStatus = 'green';
      unit.morale = Math.min(unit.maxMorale, unit.morale + 15);
      continue;
    }

    // 2) KARA BİRLİĞİ İKMALİ
    const result = findSupplyPath(state, nationId, unit.coord, hubs, enemyHexes);
    unit.supplyPath = result ? result.path : [];

    // Bug #3 fix: Yalnızca savaşta olunan düşman süvarisi taciz eder (O(1) set kontrolü!)
    let harassed = false;
    if (result && enemyCavHexes.size > 0) {
      outer: for (const p of result.path) {
        for (const n of hexNeighbors(p)) {
          if (enemyCavHexes.has(hexKey(n))) {
            harassed = true;
            break outer;
          }
        }
      }
    }

    let potentialHeal = 0;
    const cityOnTile = state.tiles[hexKey(unit.coord)]?.cityId
      ? state.cities[state.tiles[hexKey(unit.coord)].cityId!]
      : null;
    const onFriendlyCity = Boolean(cityOnTile && isSupplyPartner(state, nationId, cityOnTile.nationId));

    if (result && result.withinRange && !result.restricted && !harassed) {
      unit.supplyStock = 3;
      unit.supplyStatus = 'green';
      potentialHeal = onFriendlyCity ? ECONOMY_V4.healGreenCity : ECONOMY_V4.healGreenField;
      const moraleRecover = (onFriendlyCity ? 22 : 14) + frMoraleBonus;
      unit.morale = Math.min(unit.maxMorale, unit.morale + moraleRecover);
    } else if (result && (result.restricted || harassed || !result.withinRange)) {
      unit.supplyStock = Math.max(0, unit.supplyStock - 1);
      unit.supplyStatus = 'yellow';
      potentialHeal = ECONOMY_V4.healYellow;
      unit.morale = Math.min(unit.maxMorale, unit.morale + 5 + Math.round(frMoraleBonus * 0.5));
    } else {
      unit.supplyStock = Math.max(0, unit.supplyStock - 1);
      if (unit.supplyStock > 0) {
        unit.supplyStatus = 'yellow';
        logs.push(`${def.name} ikmal hattı kesik! Kalan stok: ${unit.supplyStock}/3`);
      } else {
        unit.supplyStatus = 'red';
        const hasWinterLog = unit.generalId ? getGeneralDef(state, unit.generalId)?.skills.includes('winter_logistics') : false;
        const baseHpLoss = hasWinterLog ? 4 : ECONOMY_V4.attritionRedHp;
        const {hpLoss,morLoss} = attrition(state,unit,Math.max(1,Math.round(baseHpLoss * ruWinterAttrMult)),
          hasWinterLog ? 6 : ECONOMY_V4.attritionRedMorale);
        unit.hp = Math.max(0, unit.hp - hpLoss);
        unit.morale = Math.max(0, unit.morale - moraleLoss(state,unit,morLoss));
        logs.push(`${def.name} ikmalsiz kaldı! (-${hpLoss} HP, -${morLoss} Moral)`);
        if (unit.hp <= 0) {
          destroyedIds.push(unit.id);
        }
      }
    }

    // V4 §9.3: Otomatik Ücretli Takviye (gerçekleşen iyileşme üzerinden Altın + İnsan Gücü, kısmi destekli!)
    const wantsReinforce =
      reinforceAllowed &&
      potentialHeal > 0 &&
      unit.hp > 0 &&
      unit.hp < unit.maxHp &&
      (reinforceMode === 'all' || Boolean(unit.generalId) || unit.xp >= 70 || unit.hp / unit.maxHp < 0.6);

    if (wantsReinforce) {
      const hungerScaledHeal = Math.floor(potentialHeal * hungerMod.reinforcementFactor);
      const missing = Math.min(hungerScaledHeal, unit.maxHp - unit.hp);

      const hospMult = onFriendlyCity && cityOnTile?.buildings.includes('hospital') ? 0.8 : 1.0;
      const ratio = missing / unit.maxHp;
      const fullGold = def.goldCost * ratio * ECONOMY_V4.reinforceGoldRatio * hospMult;
      const fullMp = def.manpowerCost * ratio * ECONOMY_V4.reinforceManpowerRatio * hospMult;
      const scale = Math.min(
        1,
        fullGold > 0 ? nation.gold / fullGold : 1,
        fullMp > 0 ? nation.manpower / fullMp : 1
      );
      const actual = Math.floor(missing * scale);
      if (actual > 0) {
        const effRatio = actual / unit.maxHp;
        nation.gold = Math.max(0, nation.gold - Math.ceil(def.goldCost * effRatio * ECONOMY_V4.reinforceGoldRatio * hospMult));
        nation.manpower = Math.max(
          0,
          nation.manpower - Math.ceil(def.manpowerCost * effRatio * ECONOMY_V4.reinforceManpowerRatio * hospMult)
        );
        unit.hp = Math.min(unit.maxHp, unit.hp + actual);
      }
    }

    // Bug #1 fix: Çevirme moral kaybı YALNIZCA SAVAŞTA olunan düşmanlardan sayılır!
    const adjEnemies = hexNeighbors(unit.coord).filter((n) => {
      const u = unitByHex.get(hexKey(n));
      return u && areAtWar(state, nationId, u.nationId);
    }).length;
    if (adjEnemies >= 3) {
      unit.morale = Math.max(0, unit.morale - moraleLoss(state,unit,COMBAT_V4.moraleLossEncircled));
    } else if (adjEnemies === 2) {
      unit.morale = Math.max(0, unit.morale - moraleLoss(state,unit,8));
    }
  }

  for (const id of destroyedIds) {
    removeUnit(state, id);
  }

  return logs;
}
