import { BuildingId, EraNumber, GreatProjectId, Season } from '../core/types.js';

/**
 * Demir ve Barut V5 — İmparatorluklar, Erzak ve Millî Çıkarlar
 * Merkezi V5 denge yapılandırması (§18).
 */
export const FOOD_V5 = {
  stateBaseProduction: 4,
  perCityProduction: 1,
  perCityLevelProduction: 0.25,
  farmBonus: 3,
  advancedFarmBonus: 5,
  irrigationMult: 0.25,
  foodProcessingMult: 0.35,
  agricultureHubFoodMult: 0.35,
  agricultureHubStorageMult: 0.2,
  agricultureHubCostMult: 0.85,

  // Mevsimsel erzak üretim çarpanları (§1.1)
  seasonMultiplier: {
    spring: 1.0,
    summer: 1.15,
    autumn: 1.3,
    winter: 0.75,
  } as Record<Season, number>,

  // Depolama kapasitesi (§2.3)
  storageBase: 40,
  storagePerCity: 10,
  granaryCapacity: 30,
  centralWarehouseCapacity: 80,

  // Yedek ordu & terhis (§4)
  reserveGoldUpkeepRatio: 0.25,
  reserveFoodUpkeepRatio: 0.2,
  reserveRecallTurns: 2,
  disbandManpowerRefundRatio: 0.5,
  disbandIndustryRefundRatio: 0.25,

  // Erzak ticareti (§3.1 — alım/satım makası arbitrajı engeller!)
  baseBuyPrice: 4.5,
  minBuyPrice: 3,
  maxBuyPrice: 6.5,
  sellSpreadRatio: 0.72,
  maxSingleTradeAmount: 200,

  // Birlik başlangıç erzak eğitim bedeli çarpanı (§1.2)
  recruitFoodCostMultiplier: 2,

  // Kritik açlık eşiği ve etkileri (§2.2)
  criticalHungerThreshold: 75,
  criticalHungerMoraleLoss: 6,
  criticalHungerAttritionHp: 4,
  criticalHungerWarSupportLoss: 2,

  // Şehir başına ayrı tarım binası slot sayısı (§3)
  maxAgriBuildingsPerCity: 3,
};

export interface CityLevelConfigV5 {
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  title: string;
  requiredPopulation: number;
  maxSlots: number;
  upgradeGold: number;
  upgradeIndustry: number;
  upgradeTurns: number;
  requiredEra: EraNumber;
  adminUpkeep: number;
  defaultStartPop: number;
  carryingCapacity: number;
}

/** 7 Seviyeli Şehir Sistemi (§7) */
export const CITY_LEVELS_V5: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, CityLevelConfigV5> = {
  1: {
    level: 1,
    title: 'Kasaba',
    requiredPopulation: 0,
    maxSlots: 2,
    upgradeGold: 0,
    upgradeIndustry: 0,
    upgradeTurns: 0,
    requiredEra: 1,
    adminUpkeep: 0,
    defaultStartPop: 28000,
    carryingCapacity: 65000,
  },
  2: {
    level: 2,
    title: 'Şehir',
    requiredPopulation: 40000,
    maxSlots: 3,
    upgradeGold: 180,
    upgradeIndustry: 35,
    upgradeTurns: 2,
    requiredEra: 1,
    adminUpkeep: 0,
    defaultStartPop: 52000,
    carryingCapacity: 105000,
  },
  3: {
    level: 3,
    title: 'Gelişmiş Şehir',
    requiredPopulation: 60000,
    maxSlots: 3,
    upgradeGold: 350,
    upgradeIndustry: 75,
    upgradeTurns: 3,
    requiredEra: 1,
    adminUpkeep: 4,
    defaultStartPop: 82000,
    carryingCapacity: 155000,
  },
  4: {
    level: 4,
    title: 'Büyük Şehir',
    requiredPopulation: 90000,
    maxSlots: 4,
    upgradeGold: 650,
    upgradeIndustry: 140,
    upgradeTurns: 4,
    requiredEra: 1,
    adminUpkeep: 12,
    defaultStartPop: 118000,
    carryingCapacity: 220000,
  },
  5: {
    level: 5,
    title: 'Sanayi Şehri',
    requiredPopulation: 130000,
    maxSlots: 4,
    upgradeGold: 1200,
    upgradeIndustry: 250,
    upgradeTurns: 5,
    requiredEra: 2,
    adminUpkeep: 24,
    defaultStartPop: 155000,
    carryingCapacity: 300000,
  },
  6: {
    level: 6,
    title: 'Metropol',
    requiredPopulation: 180000,
    maxSlots: 5,
    upgradeGold: 2500,
    upgradeIndustry: 500,
    upgradeTurns: 7,
    requiredEra: 3,
    adminUpkeep: 48,
    defaultStartPop: 210000,
    carryingCapacity: 380000,
  },
  7: {
    level: 7,
    title: 'İmparatorluk Merkezi',
    requiredPopulation: 250000,
    maxSlots: 5,
    upgradeGold: 5000,
    upgradeIndustry: 900,
    upgradeTurns: 10,
    requiredEra: 4,
    adminUpkeep: 85,
    defaultStartPop: 265000,
    carryingCapacity: 460000,
  },
};

export const POPULATION_V5 = {
  /** Vergi politikasına göre temel tur başı nüfus büyüme oranı (§6.1) */
  taxGrowthRate: {
    low: 0.016,
    balanced: 0.009,
    war: 0.002,
    emergency: -0.005,
  },
  minCityPop: 10000,
  maxImperialCentersPerNation: 2,
  hospitalGrowthBonus: 0.004,
  siegePopLossRate: -0.015,
  occupationPopLossRate: -0.008,
  faminePopLossRate: -0.012,
};

/** Vatan Savunması Halk Milisi sabitleri (§5) */
export const HOMELAND_DEFENSE_V5 = {
  durationTurns: 5,
  maxMilitiaPerNation: 4,
  goldPenaltyMult: 0.75,
  industryPenaltyMult: 0.75,
  coreOccupiedThreshold: 0.25,
  armyLossThreshold: 0.5,
  capitalThreatRadius: 2,
  cityDefenseBonus: 0.25,
};

/** Elit Birlik Kapasitesi (§13) */
export function getEliteUnitCap(activeArmyCount: number): number {
  if (activeArmyCount <= 10) return 2;
  if (activeArmyCount <= 20) return 4;
  if (activeArmyCount <= 30) return 6;
  if (activeArmyCount <= 40) return 8;
  return 10;
}

export interface GreatProjectDef {
  id: GreatProjectId;
  name: string;
  icon: string;
  goldCost: number;
  industryCost: number;
  buildTurns: number;
  upkeep: number;
  requiredEra: EraNumber;
  summary: string;
}

/** 8 Büyük Devlet Projesi (§11 — geç oyun stratejik yatırımları ve hazine emicileri) */
export const GREAT_PROJECTS_V5: Record<GreatProjectId, GreatProjectDef> = {
  imperial_railways: {
    id: 'imperial_railways',
    name: 'İmparatorluk Demiryolları',
    icon: '🚂',
    goldCost: 2200,
    industryCost: 260,
    buildTurns: 8,
    upkeep: 45,
    requiredEra: 3,
    summary: 'Tüm şehir ikmal menzili +2 kare, sanayi +%15, ticaret geliri +%10.',
  },
  grand_war_academy: {
    id: 'grand_war_academy',
    name: 'Büyük Harp Akademisi',
    icon: '🎖',
    goldCost: 1600,
    industryCost: 180,
    buildTurns: 6,
    upkeep: 40,
    requiredEra: 2,
    summary: 'General XP +%35, yeni birliklere +20 XP, tüm birliklere +6 maksimum moral.',
  },
  imperial_shipyard: {
    id: 'imperial_shipyard',
    name: 'İmparatorluk Tersanesi',
    icon: '⚓',
    goldCost: 2700,
    industryCost: 320,
    buildTurns: 10,
    upkeep: 55,
    requiredEra: 3,
    summary: 'Gemi maliyeti -%15, donanma saldırı/savunma +%10, tersane tamiri +%40.',
  },
  national_industry_program: {
    id: 'national_industry_program',
    name: 'Ulusal Sanayi Programı',
    icon: '🏭',
    goldCost: 3200,
    industryCost: 300,
    buildTurns: 12,
    upkeep: 60,
    requiredEra: 3,
    summary: 'Tüm şehir sanayi üretimi +%25, şehir nüfus taşıma kapasitesi +%15.',
  },
  grand_modernization: {
    id: 'grand_modernization',
    name: 'Büyük Modernizasyon',
    icon: '⚙',
    goldCost: 2400,
    industryCost: 280,
    buildTurns: 8,
    upkeep: 45,
    requiredEra: 3,
    summary: 'Birlik modernizasyon maliyeti -%30, tüm ordunun saldırısı +%6.',
  },
  capital_beautification: {
    id: 'capital_beautification',
    name: 'Başkent Geliştirme',
    icon: '👑',
    goldCost: 1400,
    industryCost: 180,
    buildTurns: 6,
    upkeep: 30,
    requiredEra: 2,
    summary: 'Başkent +25.000 nüfus, tüm şehirlerde +3 memnuniyet ve +10 diplomatik itibar.',
  },
  national_agriculture_reform: {
    id: 'national_agriculture_reform',
    name: 'Ulusal Tarım Reformu',
    icon: '🌾',
    goldCost: 1600,
    industryCost: 200,
    buildTurns: 7,
    upkeep: 35,
    requiredEra: 2,
    summary: 'Ülke geneli erzak üretimi +%25, depolama kapasitesi +150, nüfus büyümesi +%0.4.',
  },
  grand_university: {
    id: 'grand_university',
    name: 'Büyük Üniversite',
    icon: '🎓',
    goldCost: 2700,
    industryCost: 220,
    buildTurns: 10,
    upkeep: 55,
    requiredEra: 3,
    summary: 'Tüm şehirlerin bilim üretimi +%30, araştırma hızı tavanı +4 ek destek.',
  },
};

export interface NationalDoctrineOptionDef {
  id: string;
  nationId: string;
  name: string;
  icon: string;
  requiredEra: EraNumber;
  summary: string;
  effects: {
    infantryAtk?: number;
    infantryDef?: number;
    cavalryAtk?: number;
    artilleryAtk?: number;
    navalAtk?: number;
    goldMult?: number;
    industryMult?: number;
    foodMult?: number;
    upkeepMult?: number;
    startXp?: number;
    researchRateBonus?: number;
    manpowerMult?: number;
  };
}

/** 6 Büyük Devlet için 3'er Nihai Ulusal Doktrin Seçeneği (§12.3) */
export const NATIONAL_DOCTRINE_OPTIONS: Record<string, NationalDoctrineOptionDef[]> = {
  ottoman: [
    {
      id: 'ot_doc_tophane',
      nationId: 'ottoman',
      name: 'Tophane Üstünlüğü',
      icon: '💣',
      requiredEra: 2,
      summary: 'Topçu saldırısı +%14, kale yıkımı +%20, topçu tesisinde hızlı üretim.',
      effects: { artilleryAtk: 0.14 },
    },
    {
      id: 'ot_doc_nizam',
      nationId: 'ottoman',
      name: 'Nizam-ı Cedid Reformu',
      icon: '⚔',
      requiredEra: 2,
      summary: 'Piyade +%10 saldırı/savunma, yeni birliklere +15 XP, bakım -%8.',
      effects: { infantryAtk: 0.1, infantryDef: 0.1, startXp: 15, upkeepMult: -0.08 },
    },
    {
      id: 'ot_doc_maritime',
      nationId: 'ottoman',
      name: 'Deniz İmparatorluğu',
      icon: '⚓',
      requiredEra: 2,
      summary: 'Donanma saldırısı +%15, liman ticareti/altın +%12, erzak +%10.',
      effects: { navalAtk: 0.15, goldMult: 0.12, foodMult: 0.1 },
    },
  ],
  france: [
    {
      id: 'fr_doc_grande_armee',
      nationId: 'france',
      name: 'Grande Armée',
      icon: '🦅',
      requiredEra: 2,
      summary: 'Piyade +%10, topçu +%10 saldırı, süvari +%8 hücum.',
      effects: { infantryAtk: 0.1, artilleryAtk: 0.1, cavalryAtk: 0.08 },
    },
    {
      id: 'fr_doc_imperial_guard',
      nationId: 'france',
      name: 'İmparatorluk Muhafızları',
      icon: '👑',
      requiredEra: 2,
      summary: 'Yeni birliklere +25 XP, piyade savunması +%12, elit kapasite +2.',
      effects: { infantryDef: 0.12, startXp: 25 },
    },
    {
      id: 'fr_doc_industry',
      nationId: 'france',
      name: 'Sanayi Üstünlüğü',
      icon: '🏭',
      requiredEra: 2,
      summary: 'Sanayi +%20, altın +%10, araştırma hızı +3.',
      effects: { industryMult: 0.2, goldMult: 0.1, researchRateBonus: 3 },
    },
  ],
  britain: [
    {
      id: 'uk_doc_royal_navy',
      nationId: 'britain',
      name: 'Kraliyet Donanması',
      icon: '⚓',
      requiredEra: 2,
      summary: 'Donanma saldırısı +%18, deniz ablukası ve kıyı bombardımanı güçlenir.',
      effects: { navalAtk: 0.18 },
    },
    {
      id: 'uk_doc_trade_empire',
      nationId: 'britain',
      name: 'Ticaret İmparatorluğu',
      icon: '💰',
      requiredEra: 2,
      summary: 'Altın geliri +%16, sanayi +%12, erzak üretimi +%15.',
      effects: { goldMult: 0.16, industryMult: 0.12, foodMult: 0.15 },
    },
    {
      id: 'uk_doc_professional_army',
      nationId: 'britain',
      name: 'Profesyonel Ordu',
      icon: '🛡',
      requiredEra: 2,
      summary: 'Piyade +%12 savunma, +%8 saldırı, yeni birliklere +20 XP.',
      effects: { infantryDef: 0.12, infantryAtk: 0.08, startXp: 20 },
    },
  ],
  prussia: [
    {
      id: 'pr_doc_blood_iron',
      nationId: 'prussia',
      name: 'Demir ve Kan',
      icon: '⚔',
      requiredEra: 2,
      summary: 'Piyade +%12 saldırı, topçu +%10 saldırı, sanayi +%12.',
      effects: { infantryAtk: 0.12, artilleryAtk: 0.1, industryMult: 0.12 },
    },
    {
      id: 'pr_doc_military_reform',
      nationId: 'prussia',
      name: 'Askerî Reform',
      icon: '🎖',
      requiredEra: 2,
      summary: 'Yeni birliklere +25 XP, piyade savunması +%10, bakım -%10.',
      effects: { infantryDef: 0.1, startXp: 25, upkeepMult: -0.1 },
    },
    {
      id: 'pr_doc_german_union',
      nationId: 'prussia',
      name: 'Alman Birliği',
      icon: '🦅',
      requiredEra: 2,
      summary: 'Altın +%12, insan gücü +%15, araştırma hızı +3.',
      effects: { goldMult: 0.12, manpowerMult: 0.15, researchRateBonus: 3 },
    },
  ],
  russia: [
    {
      id: 'ru_doc_grand_army',
      nationId: 'russia',
      name: 'Büyük Ordu',
      icon: '👥',
      requiredEra: 2,
      summary: 'İnsan gücü +%25, erzak üretimi +%20, ordu bakımı -%12.',
      effects: { manpowerMult: 0.25, foodMult: 0.2, upkeepMult: -0.12 },
    },
    {
      id: 'ru_doc_tsar_guards',
      nationId: 'russia',
      name: 'Çarlık Muhafızları',
      icon: '🛡',
      requiredEra: 2,
      summary: 'Piyade +%12 savunma, süvari +%12 saldırı, +15 başlangıç XP.',
      effects: { infantryDef: 0.12, cavalryAtk: 0.12, startXp: 15 },
    },
    {
      id: 'ru_doc_industry_reform',
      nationId: 'russia',
      name: 'Sanayi Reformu',
      icon: '⚙',
      requiredEra: 2,
      summary: 'Sanayi +%22, altın +%10, araştırma hızı +3.',
      effects: { industryMult: 0.22, goldMult: 0.1, researchRateBonus: 3 },
    },
  ],
  austria: [
    {
      id: 'au_doc_habsburg_order',
      nationId: 'austria',
      name: 'Habsburg Düzeni',
      icon: '👑',
      requiredEra: 2,
      summary: 'Piyade +%10 savunma, altın +%12, şehir memnuniyeti istikrarı.',
      effects: { infantryDef: 0.1, goldMult: 0.12 },
    },
    {
      id: 'au_doc_cavalry_supremacy',
      nationId: 'austria',
      name: 'Süvari Üstünlüğü',
      icon: '🐎',
      requiredEra: 2,
      summary: 'Süvari +%16 saldırı, piyade +%6 saldırı, +15 başlangıç XP.',
      effects: { cavalryAtk: 0.16, infantryAtk: 0.06, startXp: 15 },
    },
    {
      id: 'au_doc_danube_empire',
      nationId: 'austria',
      name: 'Tuna İmparatorluğu',
      icon: '🌾',
      requiredEra: 2,
      summary: 'Erzak üretimi +%20, sanayi +%15, insan gücü +%12.',
      effects: { foodMult: 0.2, industryMult: 0.15, manpowerMult: 0.12 },
    },
  ],
};

export function getNationalDoctrineDef(doctrineId: string | null | undefined): NationalDoctrineOptionDef | null {
  if (!doctrineId) return null;
  for (const list of Object.values(NATIONAL_DOCTRINE_OPTIONS)) {
    const found = list.find((d) => d.id === doctrineId);
    if (found) return found;
  }
  return null;
}

export const AGRICULTURAL_BUILDING_IDS: ReadonlySet<BuildingId> = new Set<BuildingId>([
  'farm',
  'advanced_farm',
  'granary',
  'central_warehouse',
  'irrigation',
  'food_processing',
]);

/** Dinamik savaş fayda ağırlıkları — Millî Hedefler & Erzak (§9.1) */
export const AMBITION_WAR_WEIGHTS_V5 = {
  primaryTargetBonus: 20,
  secondaryTargetBonus: 10,
  coreCityBonus: 25,
  contestedExpansionBonus: 15,
  unresolvedCrisisBonus: 12,
  economicAdvantageBonus: 8,
  lowFoodReservePenalty: -30,
  criticalEcoCrisisPenalty: -40,
  seriousHungerPenalty: -45,
};
