import { allTiles } from '../hex/tileList.js';
import type { GameState, HexCoord, HexTile } from '../types.js';
import { hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { UNIT_TYPES } from '../../data/units.js';
import { NATIONS } from '../../data/nations.js';
import { areAtWar, addWarScore } from './diplomacy.js';

export type FortKind = 'fort' | 'coastal_battery';

export const forts = [
  { name: 'Tabya', hp: 100, def: 40, gold: 110, industry: 20 },
  { name: 'Yıldız Kale', hp: 150, def: 55, gold: 140, industry: 30 },
  { name: 'Topçu Tabyası', hp: 210, def: 70, gold: 180, industry: 45 },
  { name: 'Çelik İstihkâm', hp: 280, def: 85, gold: 240, industry: 65 },
];

export const coastalBatteries = [
  { name: 'Kıyı Bataryası', hp: 90, def: 15, navalDmg: 22, range: 2, gold: 135, industry: 28 },
  { name: 'Ağır Kıyı Bataryası', hp: 130, def: 20, navalDmg: 30, range: 2, gold: 170, industry: 40 },
  { name: 'Kıyı Tabyası', hp: 175, def: 25, navalDmg: 38, range: 3, gold: 220, industry: 55 },
  { name: 'Zırhlı Kıyı Bataryası', hp: 230, def: 30, navalDmg: 48, range: 3, gold: 290, industry: 75 },
];

export function isCoastalLandTile(s: GameState, c: HexCoord): boolean {
  const t = s.tiles[hexKey(c)];
  if (!t || t.terrain === 'water' || t.terrain === 'mountain') return false;
  return hexNeighbors(c).some((n) => s.tiles[hexKey(n)]?.terrain === 'water');
}

export function countNationForts(s: GameState, nationId: string, kind: FortKind): number {
  let count = 0;
  for (const t of allTiles(s)) {
    const f = t.redoubt;
    // Yalnızca ayakta olan (hp > 0) kale/bataryalar sayılır; yıkılanlar düştüğü için aynı fiyattan tekrar kurulabilir!
    if (!f || f.nationId !== nationId || f.hp <= 0) continue;
    if ((f.kind ?? 'fort') === kind) count++;
  }
  return count;
}

/**
 * Her yeni kale veya kıyı bataryası bir sonrakine göre kademeli olarak daha pahalıdır (+%45/adet).
 * İlk kale/batarya taban maliyettedir; sonsuz sayıda kale/batarya basımı ekonomik olarak engellenir.
 */
export function getFortBuildCost(
  s: GameState,
  nationId: string,
  kind: FortKind = 'fort'
): { gold: number; industry: number; count: number } {
  const count = countNationForts(s, nationId, kind);
  const base = kind === 'coastal_battery' ? coastalBatteries[0] : forts[0];
  const mult = 1 + count * 0.45;
  return {
    gold: Math.round(base.gold * mult),
    industry: Math.round(base.industry * mult),
    count,
  };
}

export function getFortUpgradeCost(
  _s: GameState,
  _nationId: string,
  f: NonNullable<HexTile['redoubt']>
): { gold: number; industry: number; name: string; hp: number } | null {
  const kind: FortKind = f.kind ?? 'fort';
  const table = kind === 'coastal_battery' ? coastalBatteries : forts;
  const next = table[f.level];
  if (!next) return null;
  return {
    name: next.name,
    hp: next.hp,
    gold: next.gold,
    industry: next.industry,
  };
}

export const redoubtDefense = (f: NonNullable<HexTile['redoubt']>): number => {
  if (f.hp <= 0) return 0;
  const table = f.kind === 'coastal_battery' ? coastalBatteries : forts;
  return table[(f.level ?? 1) - 1].def;
};

export function improveFort(s: GameState, c: HexCoord): boolean {
  const f = s.tiles[hexKey(c)]?.redoubt;
  const n = s.nations[s.activeNationId];
  if (!f || f.nationId !== s.activeNationId || f.level >= n.era || f.level >= 4) return false;
  const next = getFortUpgradeCost(s, s.activeNationId, f);
  if (!next) return false;
  if (n.gold < next.gold || n.industry < next.industry) return false;
  n.gold -= next.gold;
  n.industry -= next.industry;
  f.level++;
  f.hp += next.hp - f.maxHp;
  f.maxHp = next.hp;
  return true;
}

export function recoverForts(s: GameState, id: string): void {
  for (const t of allTiles(s)) {
    const f = t.redoubt;
    if (f?.nationId !== id || f.hp >= f.maxHp) continue;
    if (
      !Object.values(s.units).some(
        (u) => u.nationId !== id && hexDistance(u.coord, t.coord) <= 1 && areAtWar(s, id, u.nationId)
      )
    ) {
      f.hp = Math.min(f.maxHp, f.hp + 8);
    }
  }
}

/**
 * Kıyı Topçu Bataryaları: Tur başında menzilindeki düşman GEMİLERİNE ve DENİZDEKİ nakliye birliklerine ateş açar.
 * Karadaki askerlere ASLA ateş etmez (yalnızca deniz hedeflerine karşı etkilidir!).
 */
export function fireCoastalBatteries(s: GameState, nationId: string): string[] {
  const logs: string[] = [];
  const enemySeaUnits = Object.values(s.units).filter((u) => {
    if (!areAtWar(s, nationId, u.nationId)) return false;
    const isShip = UNIT_TYPES[u.typeId]?.unitClass === 'naval';
    const isEmbarkedOnWater = Boolean(u.embarked && s.tiles[hexKey(u.coord)]?.terrain === 'water');
    return isShip || isEmbarkedOnWater;
  });
  if (enemySeaUnits.length === 0) return logs;

  for (const tile of allTiles(s)) {
    const f = tile.redoubt;
    if (!f || f.nationId !== nationId || f.kind !== 'coastal_battery' || f.hp <= 0) continue;
    const spec = coastalBatteries[(f.level ?? 1) - 1];
    // Menzildeki en yakın (veya en zayıf) düşman gemisini/nakliyesini seç
    const targets = enemySeaUnits
      .filter((u) => Boolean(s.units[u.id]) && hexDistance(tile.coord, u.coord) <= spec.range)
      .sort((a, b) => hexDistance(tile.coord, a.coord) - hexDistance(tile.coord, b.coord) || a.hp - b.hp);
    const target = targets[0];
    if (!target) continue;

    const hpFactor = Math.max(0.35, f.hp / Math.max(1, f.maxHp));
    const embarkedBonus = target.embarked ? 1.25 : 1.0;
    const dmg = Math.max(6, Math.round(spec.navalDmg * hpFactor * embarkedBonus));
    target.hp = Math.max(0, target.hp - dmg);
    target.morale = Math.max(10, target.morale - 10);

    const defName = UNIT_TYPES[target.typeId]?.name ?? target.typeId;
    const enemyName = NATIONS[target.nationId]?.name ?? target.nationId;
    const myName = NATIONS[nationId]?.name ?? nationId;
    if (target.hp <= 0) {
      delete s.units[target.id];
      addWarScore(s, nationId, target.nationId, target.embarked ? 4 : 5);
      logs.push(`💥 KIYI BATARYASI: ${myName} ${spec.name}, ${enemyName} ${defName} birliğini batırdı (-${dmg} HP)!`);
    } else {
      logs.push(`💥 KIYI BATARYASI: ${myName} ${spec.name}, ${enemyName} ${defName} birliğini vurdu (-${dmg} HP).`);
    }
  }
  return logs;
}
