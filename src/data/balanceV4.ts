import { CitySpecializationId, EraNumber } from '../core/types.js';
import { CITY_LEVELS_V5 } from './balanceV5.js';

/**
 * Demir ve Barut V4 — Merkezi Denge Katsayıları
 * Ekonomi, muharebe, araştırma, tesis ve diplomasi ölçeklemesi tek merkezden yönetilir.
 */
export const ECONOMY_V4 = {
  // Devlet taban gelirleri (en az 1 şehir sahibi aktif devletlere verilir)
  stateBaseGold: 60,
  stateBaseManpower: 20,
  stateBaseIndustry: 12,

  // Şehir seviyesi ve temel kaynak katsayıları
  cityBaseGold: 9,
  goldPerCityLevel: 4,
  portBaseGold: 8,
  manpowerPerCityLevel: 2.2,
  industryPerCityLevel: 1,
  capitalScience: 8,

  // Şehir seviye yükseltme maliyeti (Lv1..4 -> +1)
  upgradeGoldBase: 110,
  upgradeGoldPerLevel: 65,
  upgradeIndustryBase: 18,
  upgradeIndustryPerLevel: 14,

  // Otomatik ücretli takviye oranları
  reinforceGoldRatio: 0.5,
  reinforceManpowerRatio: 1.0,
  healGreenCity: 12,
  healGreenField: 6,
  healYellow: 2,
  attritionRedHp: 8,
  attritionRedMorale: 12,

  // Donanma tersane tamir maliyet katsayıları
  navalRepairGoldRatio: 0.45,
  navalRepairIndustryRatio: 0.35,
  navalRepairHpPerTurn: 35,
  navalBlockadeGoldPenalty: 0.4,

  // Diplomasi ekonomik uyumu
  tradeTiers: [22, 17, 13, 9] as const,
  envoyCost: 35,
  subsidyCost: 80,
  peaceLootGold: 120,
  peaceHeavyLootGold: 200,
  ultimatumTributeGold: 110,
  reparationsIncomeShare: 0.14,
  reparationsMaxPerTurn: 28,
  vassalTributeShare: 0.25,
  vassalTributeMaxPerTurn: 180,
  vassalOverlordBaseGold: 10,
  vassalOverlordGoldPerCity: 3,
};

export const COMBAT_V4 = {
  // HP saldırı ölçeği: 0.20 + 0.80 * hpRatio
  hpFloor: 0.2,
  hpScale: 0.8,

  // Kare düzeni süvariye karşı doğrudan hasar çarpanı (35 hasar -> ~19 hasar)
  squareVsCavalryDamageMult: 0.56,
  squareVsArtilleryDamageMult: 1.35,

  // Donanma kıyı bombardımanı (kara hedefine denge çarpanı)
  navalVsLandDamageMult: 0.62,

  // Kalıcı bonus tavanları (§8.6)
  maxTechAttackBonus: 0.3,
  maxTechDefenseBonus: 0.3,
  maxGeneralBonus: 0.5,
  maxXpBonus: 0.2,
  maxTotalPermanentAttackBonus: 0.85,

  // Kale dayanıklılığı
  normalFortMaxHp: 60,
  advancedFortMaxHp: 100,
  fortDamageAbsorbShare: 0.38,
  fortRepairIndustryPer20Hp: 8,
  fortRepairGoldPer20Hp: 25,

  // Moral olayları (§8.4)
  moraleLossAdjAllyDeath: 12,
  moraleLossGeneralDeath: 20,
  moraleLossEncircled: 15,
  moraleGainKillEnemy: 8,
  moraleGainCaptureCity: 12,
  lowMoraleRoutThreshold: 20,

  // XP rütbe eşikleri (§6)
  xpRanks: [
    { minXp: 0, label: 'Acemi', short: '', atkBonus: 0, defBonus: 0, moraleBonus: 0 },
    { minXp: 30, label: 'Eğitimli', short: 'I', atkBonus: 0.05, defBonus: 0.05, moraleBonus: 5 },
    { minXp: 70, label: 'Tecrübeli', short: 'II', atkBonus: 0.1, defBonus: 0.1, moraleBonus: 10 },
    { minXp: 120, label: 'Veteran', short: 'III', atkBonus: 0.15, defBonus: 0.15, moraleBonus: 15 },
    { minXp: 200, label: 'Muhafız', short: '★', atkBonus: 0.2, defBonus: 0.2, moraleBonus: 20 },
  ] as const,
  maxXpFromSameTarget: 30,
};

export const RESEARCH_V4 = {
  baseRate: 30,
  refScienceIncome: 60,
  minRateFactor: 0.8,
  maxRateFactor: 1.3,
  exponent: 0.25,

  firstTechScienceCost: 60,
  eraScienceCosts: { 1: 125, 2: 200, 3: 300, 4: 420 } as Record<EraNumber, number>,
  eraUnlockCountsGrand: { 2: 6, 3: 7, 4: 8 } as Record<2 | 3 | 4, number>,
  eraUnlockCountsShort: { 2: 3, 3: 3, 4: 3 } as Record<2 | 3 | 4, number>,
  shortScenarioCostScale: 0.22,
  maxMilestoneSpeedup: 0.3,
};

export interface FacilityTierDef {
  level: 1 | 2 | 3 | 4;
  name: string;
  goldCost: number;
  industryCost: number;
  buildTurns: number;
  requiredTechId?: string;
  maxHp: number;
}

export const ARTILLERY_FACILITY_TIERS: Record<1 | 2 | 3 | 4, FacilityTierDef> = {
  1: {
    level: 1,
    name: 'Topçu Atölyesi',
    goldCost: 200,
    industryCost: 35,
    buildTurns: 2,
    maxHp: 60,
  },
  2: {
    level: 2,
    name: 'Topçu Dökümhanesi',
    goldCost: 350,
    industryCost: 65,
    buildTurns: 3,
    requiredTechId: 'art_standard_calibers',
    maxHp: 85,
  },
  3: {
    level: 3,
    name: 'Ağır Silah Fabrikası',
    goldCost: 550,
    industryCost: 110,
    buildTurns: 4,
    requiredTechId: 'art_rifled_barrels',
    maxHp: 110,
  },
  4: {
    level: 4,
    name: 'İmparatorluk Arsenali',
    goldCost: 800,
    industryCost: 180,
    buildTurns: 5,
    requiredTechId: 'art_steel_guns',
    maxHp: 140,
  },
};

export const SHIPYARD_TIERS: Record<1 | 2 | 3 | 4, FacilityTierDef> = {
  1: {
    level: 1,
    name: 'Kıyı Tersanesi',
    goldCost: 180,
    industryCost: 30,
    buildTurns: 2,
    maxHp: 60,
  },
  2: {
    level: 2,
    name: 'Kraliyet Tersanesi',
    goldCost: 320,
    industryCost: 60,
    buildTurns: 3,
    requiredTechId: 'nav_grand_warships',
    maxHp: 85,
  },
  3: {
    level: 3,
    name: 'Buharlı Tersane',
    goldCost: 520,
    industryCost: 100,
    buildTurns: 4,
    requiredTechId: 'nav_steam_engine',
    maxHp: 110,
  },
  4: {
    level: 4,
    name: 'Zırhlı Donanma Tersanesi',
    goldCost: 760,
    industryCost: 160,
    buildTurns: 5,
    requiredTechId: 'nav_ironclad_fleet',
    maxHp: 140,
  },
};

export interface CitySpecializationDef {
  id: CitySpecializationId;
  name: string;
  icon: string;
  summary: string;
  requiresPort?: boolean;
}

export const CITY_SPECIALIZATIONS: Record<CitySpecializationId, CitySpecializationDef> = {
  trade_hub: {
    id: 'trade_hub',
    name: 'Ticaret Merkezi',
    icon: '💰',
    summary: 'Şehir altın üretimi +%25',
  },
  industry_hub: {
    id: 'industry_hub',
    name: 'Sanayi Merkezi',
    icon: '⚙',
    summary: 'Şehir sanayi üretimi +%30',
  },
  military_hub: {
    id: 'military_hub',
    name: 'Askerî Merkez',
    icon: '⚔',
    summary: 'Yeni kara birliklerine +15 başlangıç XP',
  },
  science_hub: {
    id: 'science_hub',
    name: 'Bilim Merkezi',
    icon: '📘',
    summary: 'Şehir bilim üretimi +%30',
  },
  fortress_city: {
    id: 'fortress_city',
    name: 'Kale Şehri',
    icon: '🏰',
    summary: 'Kale dayanıklılığı +%30, garnizon moral direnci',
  },
  naval_base: {
    id: 'naval_base',
    name: 'Deniz Üssü',
    icon: '⚓',
    summary: 'Gemi üretiminde -%15 altın & hızlı tersane tamiri',
    requiresPort: true,
  },
  agriculture_hub: {
    id: 'agriculture_hub',
    name: 'Tarım Merkezi',
    icon: '🌾',
    summary: '+%35 erzak üretimi, +%20 depolama kapasitesi, tarım binaları -%15',
  },
};

export function getCityMaxSlotsForLevel(level: number, capital=false): number {
  const key = Math.max(1, Math.min(7, Math.trunc(level))) as keyof typeof CITY_LEVELS_V5;
  return Math.min(5,CITY_LEVELS_V5[key].maxSlots+(capital?1:0));
}
