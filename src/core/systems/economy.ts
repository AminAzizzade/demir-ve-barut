import { imperial, moraleLoss } from './nationalPowers.js';
import { clearEliminatedLinks } from './provinces.js';
import { usedSlots } from './citySlots.js';
import { buildingProject, buildingYield, buildingLevel } from './buildingLevels.js';
import {
  BuildingId,
  City,
  CitySpecializationId,
  GameState,
  NationEconomySummary,
  TaxLevel,
} from '../types.js';
import { BUILDINGS, TAX_POLICIES } from '../../data/buildings.js';
import { UNIT_TYPES } from '../../data/units.js';
import { NATIONS } from '../../data/nations.js';
import {
  CITY_SPECIALIZATIONS,
  COMBAT_V4,
  ECONOMY_V4,
  getCityMaxSlotsForLevel,
  SHIPYARD_TIERS,
} from '../../data/balanceV4.js';
import {
  CITY_LEVELS_V5,
  getNationalDoctrineDef,
  POPULATION_V5,
} from '../../data/balanceV5.js';
import { hexDistance } from '../hex/coords.js';
import { hasAnyTech } from './tech.js';
import { areAtWar, getRelation, tradeBlockReason } from './diplomacy.js';
import { computeNationFoodReport } from './food.js';
import { getGreatProjectUpkeep, hasGreatProject } from './projects.js';

export interface CityOutput {
  gold: number;
  manpower: number;
  industry: number;
  science: number;
  buildingUpkeep: number;
  satisfactionDelta: number;
  riotRisk: number; // 0..1
  blockaded: boolean;
  populationGrowthRate: number;
}

/** V5 §6: Şehir nüfus alanlarını güvenli biçimde başlatır */
export function ensureCityPopulation(city: City, state?: GameState): { pop: number; cap: number } {
  const lvl = Math.max(1, Math.min(7, city.level)) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  const lvlCfg = CITY_LEVELS_V5[lvl];
  if (city.population === undefined || !Number.isFinite(city.population)) {
    const base = lvlCfg.defaultStartPop;
    city.population = city.isCapital ? Math.round(base * 1.25) : base;
  }
  let cap = lvlCfg.carryingCapacity;
  if (city.isCapital) cap = Math.round(cap * 1.15);
  if (city.buildings.includes('hospital')) cap += 20000;
  if (state && hasGreatProject(state, city.nationId, 'national_industry_program')) {
    cap = Math.round(cap * 1.15);
  }
  if (state && city.isCapital && hasGreatProject(state, city.nationId, 'capital_beautification')) {
    cap += 30000;
  }
  city.maxPopulation = cap;
  return { pop: city.population, cap };
}

/** Azalan verimli nüfus üretim çarpanı (enflasyon oluşturmadan büyümeyi ödüllendirir) */
export function getCityPopulationMultiplier(city: City): number {
  const lvl = Math.max(1, Math.min(7, city.level)) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  const pop = city.population ?? CITY_LEVELS_V5[lvl].defaultStartPop;
  const mult = Math.pow(Math.max(15000, pop) / 42000, 0.2);
  return Math.max(0.85, Math.min(1.5, mult));
}

/** Şehir çevresinde düşman birliği (kuşatma) var mı? */
function isCityUnderSiege(state: GameState, city: City): boolean {
  for (const u of Object.values(state.units)) {
    if (
      u.nationId !== city.nationId &&
      hexDistance(u.coord, city.coord) <= 1 &&
      areAtWar(state, city.nationId, u.nationId)
    ) {
      return true;
    }
  }
  return false;
}

/** V5 §6.1-6.2: Şehir nüfus büyüme oranı (taşıma kapasitesi sönümlemeli, üstel patlama engelli) */
export function computeCityPopulationGrowthRate(state: GameState | undefined, city: City): number {
  const { pop, cap } = ensureCityPopulation(city, state);
  let rate = POPULATION_V5.taxGrowthRate[city.taxLevel] ?? 0.009;

  if (city.buildings.includes('hospital')) rate += POPULATION_V5.hospitalGrowthBonus;
  if (city.satisfaction >= 75) rate += 0.003;
  else if (city.satisfaction < 30) rate -= 0.005;

  if (state) {
    const nation = state.nations[city.nationId];
    if (hasGreatProject(state, city.nationId, 'national_agriculture_reform')) rate += 0.004;
    if (hasAnyTech(state, city.nationId, ['agri_modern_farming'])) rate += 0.002;
    if (city.occupationTurns > 0) rate += POPULATION_V5.occupationPopLossRate;
    if (isCityUnderSiege(state, city)) rate += POPULATION_V5.siegePopLossRate;
    if ((nation?.hunger ?? 0) >= 40) rate += POPULATION_V5.faminePopLossRate;
  }

  // Taşıma kapasitesi lojistik sönümleme (Check #9: üstel büyüme engellenir!)
  if (rate > 0) {
    const fill = Math.min(1.0, pop / Math.max(1, cap));
    const damping = Math.max(0.05, 1 - Math.pow(fill, 1.35));
    rate *= damping;
  }
  return Math.max(-0.03, Math.min(0.025, rate));
}

/** V5 §6: Şehir nüfusunu 1 tur ilerletir (yalnızca mevcut sahip üzerinden — Check #13) */
export function updateCityPopulation(state: GameState, city: City): number {
  const { pop, cap } = ensureCityPopulation(city, state);
  const rate = computeCityPopulationGrowthRate(state, city);
  const delta = Math.round(pop * rate);
  city.population = Math.max(
    POPULATION_V5.minCityPop,
    Math.min(Math.round(cap * 1.1), pop + delta)
  );
  return delta;
}

/** V5 §10.1: Normal ve Tarım binalarını ayrı say */
export const countCityRegularBuildings = usedSlots;

export function countCityAgriBuildings(city: City): number {
  return city.buildings.filter((bid) => Boolean(BUILDINGS[bid]?.isAgricultural)).length;
}

export function getBuildingEffectiveCost(city: City, buildingId: BuildingId): { gold: number; industry: number } {
  if (!BUILDINGS[buildingId]) return { gold: 0, industry: 0 };
  const { gold, industry } = buildingProject(city, buildingId, undefined);
  return { gold, industry };
}

export function countActiveTradePacts(state: GameState, id: string): number {
  const alive = new Set(Object.values(state.cities).map((c) => c.nationId));
  if (!alive.has(id)) return 0;
  let count = 0;
  for (const other of state.turnOrder) {
    if (other === id || !alive.has(other) || !getRelation(state, id, other)?.tradePact || tradeBlockReason(state, id, other)) continue;
    count++;
  }
  return count;
}

export function tradePactIncome(state:GameState,id:string):number {
  const alive=new Set(Object.values(state.cities).map(c=>c.nationId));
  if (!alive.has(id)) return 0;
  let income=0,index=0;
  for (const other of state.turnOrder) {
    if (other===id || !alive.has(other) || !getRelation(state,id,other)?.tradePact || tradeBlockReason(state,id,other)) continue;
    income+=ECONOMY_V4.tradeTiers[index++];
    if (index===ECONOMY_V4.tradeTiers.length) break;
  }
  const atWar=state.turnOrder.some(other=>other!==id && areAtWar(state,id,other));
  return Math.round(income*(atWar ? .8 : 1)*(id==='italy'?1.3:1));
}

export function customsIncome(state:GameState,id:string){
  if(id==='ottoman' && state.cities.istanbul?.nationId===id)return 25;
  if(id==='spain' && Object.values(state.cities).some(c=>c.nationId===id && c.isPort && !isPortBlockaded(state,c)))return 20;
  return 0;
}

export function isEmbargoActive(state: GameState, a: string, b: string): boolean {
  return Boolean(tradeBlockReason(state,a,b));
}

export function getSatisfactionEfficiency(satisfaction: number): number {
  if (satisfaction >= 60) return 1.0;
  if (satisfaction >= 30) return 0.85;
  return 0.6;
}

/** Liman şehrine komşu savaşta olunan düşman savaş gemisi varsa deniz ablukası aktiftir */
export function isPortBlockaded(state: GameState, city: City): boolean {
  if (!city.isPort) return false;
  for (const u of Object.values(state.units)) {
    if (
      hexDistance(u.coord, city.coord) === 1 &&
      UNIT_TYPES[u.typeId]?.unitClass === 'naval' &&
      areAtWar(state, city.nationId, u.nationId)
    ) {
      return true;
    }
  }
  return false;
}

/** Şehrin Kale maksimum dayanıklılığını hesaplar (Yıldız Kale + uzmanlık + ulusal teknolojiler) */
export function computeCityFortMaxHp(state: GameState, city: City): number {
  if (state.nations[city.nationId]?.masked && city.fortMaxHp) return city.fortMaxHp; // Teknolojisi gizli, suru haritada görünür
  const mult = city.nationId === 'ottoman' ? 1.2 : city.nationId === 'serbia' ? 1.15 : 1;
  return Math.round(baseFortHp(state, city) * mult);
}
function baseFortHp(state:GameState,city:City){
  if (!city.buildings.includes('star_fort')) return Math.round((20 + 10*city.level)*(city.specialization==='fortress_city'?1.3:1));
  const advanced = hasAnyTech(state, city.nationId, ['art_siege_engineering', 'ind_bessemer_steel', 'bessemer_steel']);
  let maxHp = advanced ? COMBAT_V4.advancedFortMaxHp : COMBAT_V4.normalFortMaxHp;
  maxHp += buildingYield('star_fort', buildingLevel(city, 'star_fort')).fortHp;
  if (city.specialization === 'fortress_city') maxHp = Math.round(maxHp * 1.3);
  if (city.isPort && hasAnyTech(state, city.nationId, ['ot_straits_defense', 'ot_straits_fort'])) {
    maxHp = Math.round(maxHp * 1.25);
  }
  if (hasAnyTech(state, city.nationId, ['au_imperial_fortresses'])) {
    maxHp = Math.round(maxHp * 1.2);
  }
  return maxHp;
}

export function calculateCityOutput(city: City, state?: GameState): CityOutput {
  const tax = TAX_POLICIES[city.taxLevel];
  const satEff = getSatisfactionEfficiency(city.satisfaction);
  const occMult = city.occupationTurns > 0 ? 0.5 : 1.0;
  const blockaded = state ? isPortBlockaded(state, city) : false;

  let techGoldMult = state ? 1.25 : 1.0;
  let techIndMult = 1.0;
  let techMpMult = 1.0;
  let techSciMult = 1.0;
  let techSatBonus = 0;

  if (state) {
    const nation = state.nations[city.nationId];
    // Ekonomi teknolojileri (V4 + eski uyumluluk)
    if (hasAnyTech(state, city.nationId, ['eco_central_bank', 'central_bank'])) techGoldMult += 0.1;
    if (hasAnyTech(state, city.nationId, ['eco_tax_cadastre', 'tax_cadastre'])) {
      techGoldMult += 0.06;
      techSatBonus += 1;
    }
    if (hasAnyTech(state, city.nationId, ['eco_national_market'])) techGoldMult += 0.12;
    if (hasAnyTech(state, city.nationId, ['eco_modern_finance'])) techGoldMult += 0.12;

    // Sanayi teknolojileri
    if (hasAnyTech(state, city.nationId, ['ind_improved_foundries'])) techIndMult += 0.12;
    if (hasAnyTech(state, city.nationId, ['ind_steam_engine', 'steam_factories'])) techIndMult += 0.2;
    if (hasAnyTech(state, city.nationId, ['ind_industrial_factories'])) techIndMult += 0.18;
    if (hasAnyTech(state, city.nationId, ['ind_mass_production'])) techIndMult += 0.15;
    if (hasAnyTech(state, city.nationId, ['ind_bessemer_steel', 'bessemer_steel'])) techIndMult += 0.2;

    // Bilim teknolojileri
    if (hasAnyTech(state, city.nationId, ['sci_modern_education'])) techSciMult += 0.15;
    if (hasAnyTech(state, city.nationId, ['sci_universities'])) techSciMult += 0.2;
    if (hasAnyTech(state, city.nationId, ['sci_research_institutes'])) techSciMult += 0.25;

    // Ulusal ekonomi/insan gücü/memnuniyet teknolojileri
    if (hasAnyTech(state, city.nationId, ['pr_zollverein'])) {
      techGoldMult += 0.12;
      techIndMult += 0.1;
    }
    if (hasAnyTech(state, city.nationId, ['fr_code_napoleon'])) {
      techGoldMult += 0.1;
      techSatBonus += 1;
    }
    if (hasAnyTech(state, city.nationId, ['uk_royal_navy']) && city.isPort) techGoldMult += 0.15;
    if (hasAnyTech(state, city.nationId, ['uk_steam_textiles'])) techIndMult += 0.2;
    if (hasAnyTech(state, city.nationId, ['uk_gold_standard'])) techGoldMult += 0.15;
    if (hasAnyTech(state, city.nationId, ['ot_tanzimat'])) {
      techGoldMult += 0.12;
      techSatBonus += 2;
    }
    if (hasAnyTech(state, city.nationId, ['au_metternich'])) techGoldMult += 0.1;
    if (hasAnyTech(state, city.nationId, ['au_dual_monarchy'])) techSatBonus += 2;
    if (hasAnyTech(state, city.nationId, ['ru_tsarist_mobilization'])) techMpMult += 0.2;
    if (hasAnyTech(state, city.nationId, ['ru_industrial_reform'])) {
      techIndMult += 0.25;
      techMpMult += 0.15;
    }
    if (hasAnyTech(state, city.nationId, ['rh_rhine_workshops'])) techIndMult += 0.15;

    // Şehir uzmanlığı çarpanları (V4 §10.2)
    if (city.specialization === 'trade_hub') techGoldMult += 0.25;
    if (city.specialization === 'industry_hub') techIndMult += 0.3;
    if (city.specialization === 'science_hub') techSciMult += 0.3;

    // V5 Büyük Devlet Projeleri & Millî Doktrin pasif çarpanları
    if (hasGreatProject(state, city.nationId, 'national_industry_program')) techIndMult += 0.2;
    if (hasGreatProject(state, city.nationId, 'grand_university')) techSciMult += 0.25;
    if (hasGreatProject(state, city.nationId, 'capital_beautification')) {
      techSatBonus += city.isCapital ? 4 : 2;
    }
    const doctrine = getNationalDoctrineDef(nation?.selectedDoctrineId);
    if (doctrine?.effects) {
      if (doctrine.effects.goldMult) techGoldMult += doctrine.effects.goldMult;
      if (doctrine.effects.industryMult) techIndMult += doctrine.effects.industryMult;
      if (doctrine.effects.manpowerMult) techMpMult += doctrine.effects.manpowerMult;
    }

    // İç cephe / savaş ekonomisi (V14: yapay savaş yorgunluğu cezaları kaldırıldı; yalnızca gerçek vatan savunması ve mali iflas işler)
    if (nation?.homelandDefenseTurns > 0) {
      techGoldMult *= 0.75;
      techIndMult *= 0.75;
    }
    if (nation && (nation.bankruptcyTurns ?? 0) >= 5) {
      techSatBonus -= 3;
    }
    if (nation?.revanchismTurns > 0) {
      techSciMult *= 1.15;
    }

    // AI Zorluk çarpanı (Normal = %0 tamamen adil!)
    if (nation?.isAI) {
      if (state.difficulty === 'easy') techGoldMult *= 0.85;
      else if (state.difficulty === 'hard') techGoldMult *= 1.1;
      else if (state.difficulty === 'imperial') {
        techGoldMult *= 1.2;
        techSciMult *= 1.1;
      }
    }
  }

  // V14: Liman şehri gelirleri seviye ile büyür (+1g/seviye) ve ablukasızken aktif ticaret paktlarından deniz ticareti geliri alır (+2g/pakt, max +8g)
  const portTradeBonus =
    city.isPort && state && !blockaded ? Math.min(8, countActiveTradePacts(state, city.nationId) * 2) : 0;
  let bGold = city.isPort ? ECONOMY_V4.portBaseGold + city.level + portTradeBonus : 0;
  let bManpower = 0;
  let bIndustry = 0;
  let bScience = 0;
  let bUpkeep = 0;
  let bSat = 0;

  for (const bid of city.buildings) {
    const def = BUILDINGS[bid];
    if (!def) continue;
    const income = buildingYield(bid, buildingLevel(city, bid));
    bGold += income.gold;
    bManpower += income.manpower;
    bIndustry += income.industry;
    bScience += income.science;
    bUpkeep += def.upkeep;
    bSat += def.satisfactionDelta;
  }
  if ((city.shipyardLevel ?? 0) > 0) {
    bUpkeep += (city.shipyardLevel ?? 0) * 3;
  }
  // V5 §7: Yüksek seviyeli şehirlerin idarî bakım maliyeti (Lv3..7)
  const lvlKey = Math.max(1, Math.min(7, city.level)) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  const lvlDef = CITY_LEVELS_V5[lvlKey];
  if (lvlDef?.adminUpkeep) {
    bUpkeep += lvlDef.adminUpkeep;
  }

  // Initialize the capital bonus before both the first preview and the first collection.
  ensureCityPopulation(city,state);
  const popMult = getCityPopulationMultiplier(city);
  const blockadeMult = blockaded ? 1 - ECONOMY_V4.navalBlockadeGoldPenalty : 1.0;
  const baseGold = ECONOMY_V4.cityBaseGold + ECONOMY_V4.goldPerCityLevel * (city.level - 1) + bGold;
  const government=state?.nations[city.nationId];
  const project=government?.activeProject?.projectId;
  if(project==='grand_modernization') techGoldMult*=0.85;
  if(project==='national_agriculture_reform') techGoldMult*=0.9;
  if(project==='national_industry_program') techSatBonus-=2;
  if(government?.goldenAgeTurns) { techGoldMult*=1.1; techSatBonus+=5; }
  const gold = Math.round(baseGold * popMult * tax.goldMultiplier * satEff * occMult * techGoldMult * blockadeMult);
  if(city.nationId==='russia') techMpMult*=1.25;
  if(city.nationId==='rhine') techIndMult*=1.25;
  const manpower = Math.round((ECONOMY_V4.manpowerPerCityLevel * city.level + bManpower) * popMult * occMult * techMpMult);
  const industry = Math.round(
    (ECONOMY_V4.industryPerCityLevel * city.level + bIndustry) * popMult * tax.industryMultiplier * satEff * occMult * techIndMult
  );
  const science = Math.round(((city.isCapital ? ECONOMY_V4.capitalScience : 0) + bScience) * popMult * satEff * occMult * techSciMult);
  const satisfactionDelta = tax.satisfactionDelta + bSat + techSatBonus - (city.occupationTurns > 0 ? 3 : 0);

  let riotRisk = 0;
  if (city.satisfaction < 15) riotRisk = 0.4;
  else if (city.satisfaction < 30) riotRisk = 0.2;

  return {
    gold,
    manpower,
    industry,
    science,
    buildingUpkeep: bUpkeep,
    satisfactionDelta,
    riotRisk,
    blockaded,
    populationGrowthRate: computeCityPopulationGrowthRate(state, city),
  };
}

/** V14: Dengeli birlik altın bakımı (%45 aktif, %50 yedek, milis 0; Napolyon hayattayken Fransa kara birliklerine %50 indirim) */
export function getUnitGoldUpkeep(
  state: GameState,
  nationId: string,
  typeId: string,
  isReserve = false,
  isHomelandMilitia = false
): number {
  if (isHomelandMilitia || typeId === 'militia') return 0;
  const def = UNIT_TYPES[typeId];
  if (!def || def.upkeep <= 0) return 0;
  let active = Math.max(1, Math.round(def.upkeep * 0.45));
  if (def.unitClass !== 'naval' && imperial(state, nationId)) {
    active = Math.max(1, Math.round(active * 0.5));
  }
  return isReserve ? Math.round(active * 0.5) : active;
}

export function computeNationUnitUpkeep(state: GameState, nationId: string): number {
  let total = 0;
  for (const u of Object.values(state.units)) {
    if (u.nationId !== nationId) continue;
    total += getUnitGoldUpkeep(state, nationId, u.typeId, false, Boolean(u.isHomelandMilitia));
  }
  const reserves = state.nations[nationId]?.reserves ?? [];
  for (const r of reserves) {
    total += getUnitGoldUpkeep(state, nationId, r.typeId, true, false);
  }
  return total;
}

/**
 * Hamî (Overlord) ekstra vasal geliri:
 * Her aktif vasal devletten (savaşta değilse ve en az 1 şehri varsa) ticaret imtiyazı & hami payı
 * olarak taban + şehir başına ekstra altın kazanılır (vasalın %25 doğrudan haracına ek olarak).
 */
export function vassalOverlordIncome(state: GameState, nationId: string): number {
  let total = 0;
  for (const vId of state.turnOrder) {
    if (vId === nationId) continue;
    const vNation = state.nations[vId];
    if (!vNation || vNation.overlordId !== nationId) continue;
    if (areAtWar(state, nationId, vId)) continue;
    let vCities = 0;
    for (const c of Object.values(state.cities)) {
      if (c.nationId === vId) vCities++;
    }
    if (vCities <= 0) continue;
    total += ECONOMY_V4.vassalOverlordBaseGold + vCities * ECONOMY_V4.vassalOverlordGoldPerCity;
  }
  return total;
}

export function previewNationEconomy(state: GameState, nationId: string): NationEconomySummary {
  const ownedCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  const alive = ownedCities.length > 0;

  // V4 §9.1: Devlet taban geliri yalnızca varlığını sürdüren devletlere verilir
  let goldIncome = alive ? ECONOMY_V4.stateBaseGold : 0;
  let buildingUpkeep = 0;
  let manpowerIncome = alive ? ECONOMY_V4.stateBaseManpower : 0;
  let industryIncome = alive ? ECONOMY_V4.stateBaseIndustry : 0;
  let scienceIncome = 0;

  // Britanya Deniz İmparatorluğu Geliri: Açık limanlar üzerinden Atlantik/sömürge ticareti ve insan gücü desteği!
  if (alive && nationId === 'britain') {
    const openPorts = ownedCities.filter((c) => c.isPort && !isPortBlockaded(state, c)).length;
    if (openPorts >= 2) {
      const capPorts = Math.min(4, openPorts);
      goldIncome += capPorts * 10; // En fazla +40 Altın/tur
      manpowerIncome += capPorts * 4; // En fazla +16 İnsan gücü/tur
    }
  }

  for (const city of ownedCities) {
    const out = calculateCityOutput(city, state);
    goldIncome += out.gold;
    buildingUpkeep += out.buildingUpkeep;
    manpowerIncome += out.manpower;
    industryIncome += out.industry;
    scienceIncome += out.science;
  }

  // Haritadaki Topçu tesislerinin + Büyük Projelerin bakımı
  for (const fac of Object.values(state.facilities ?? {})) {
    if (fac.nationId === nationId) {
      buildingUpkeep += fac.level * 4;
    }
  }
  buildingUpkeep += getGreatProjectUpkeep(state, nationId);

  goldIncome += tradePactIncome(state,nationId) + customsIncome(state,nationId) + vassalOverlordIncome(state,nationId);

  const unitUpkeep = computeNationUnitUpkeep(state, nationId);
  const upkeep = buildingUpkeep + unitUpkeep;
  const foodRep = computeNationFoodReport(state, nationId);
  return {
    goldIncome,
    upkeep,
    netGold: goldIncome - upkeep,
    manpowerIncome,
    industryIncome,
    scienceIncome,
    foodProduction: foodRep.production,
    foodConsumption: foodRep.consumption,
    netFood: foodRep.netFood,
    foodStorage: foodRep.storageCapacity,
    foodRunwayTurns: foodRep.runwayTurns,
    foodImport: foodRep.importAmount,
    foodExport: foodRep.exportAmount,
    hunger: state.nations[nationId]?.hunger ?? 0,
    hungerStage: foodRep.hunger.stageLabel,
    foodBreakdown: foodRep.breakdown,
  };
}

export function processTurnStartEconomy(
  state: GameState,
  nationId: string,
  rng: () => number = Math.random
): string[] {
  const logs: string[] = [];
  const nation = state.nations[nationId];
  const ownedCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  const alive = ownedCities.length > 0;

  if (!alive) clearEliminatedLinks(state, nationId);
  let totalGold = alive ? ECONOMY_V4.stateBaseGold : 0;
  let totalBuildingUpkeep = 0;
  let totalManpower = alive ? ECONOMY_V4.stateBaseManpower : 0;
  let totalIndustry = alive ? ECONOMY_V4.stateBaseIndustry : 0;
  let totalScience = 0;

  // Britanya Deniz İmparatorluğu Geliri (tur başı gerçek ekleme)
  if (alive && nationId === 'britain') {
    const openPorts = ownedCities.filter((c) => c.isPort && !isPortBlockaded(state, c)).length;
    if (openPorts >= 2) {
      const capPorts = Math.min(4, openPorts);
      totalGold += capPorts * 10;
      totalManpower += capPorts * 4;
    }
  }

  for (const city of ownedCities) {
    const out = calculateCityOutput(city, state);

    // Vergi isyanı kontrolü (Memnuniyet < 30)
    if (out.riotRisk > 0 && rng() < out.riotRisk) {
      const lostGold = Math.round(out.gold * 0.5);
      totalGold += out.gold - lostGold;
      city.satisfaction = Math.min(100, city.satisfaction + 12);
      if (city.taxLevel === 'emergency' || city.taxLevel === 'war') {
        city.taxLevel = 'balanced';
      }
      logs.push(`🔥 ${city.name} şehrinde VERGİ İSYANI çıktı! (-${lostGold} Altın, vergi Dengeliye çekildi)`);
    } else {
      totalGold += out.gold;
    }

    totalBuildingUpkeep += out.buildingUpkeep;
    totalManpower += out.manpower;
    totalIndustry += out.industry;
    totalScience += out.science;

    // Memnuniyet ve V5 Nüfus değişimi
    city.satisfaction = Math.max(0, Math.min(100, city.satisfaction + out.satisfactionDelta));
    updateCityPopulation(state, city);

    // V5 §7: Çok turlu 7 seviyeli şehir yükseltme ilerlemesi
    if (city.levelUpgrade) {
      city.levelUpgrade.turnsRemaining -= 1;
      if (city.levelUpgrade.turnsRemaining <= 0) {
        const nextLvl = Math.max(1, Math.min(7, city.levelUpgrade.targetLevel)) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
        city.level = nextLvl;
        city.maxSlots = getCityMaxSlotsForLevel(nextLvl,city.isCapital);
        city.levelUpgrade = null;
        city.satisfaction = Math.min(100, city.satisfaction + 5);
        ensureCityPopulation(city, state);
        const lvlInfo = CITY_LEVELS_V5[nextLvl];
        logs.push(
          `🏛 ${city.name}, Sv.${nextLvl} (${lvlInfo?.title ?? ''}) oldu! (${city.maxSlots} slot${nextLvl >= 3 && !city.specialization ? ', Uzmanlık açıldı!' : ''})`
        );
      }
    }

    // Şehir bina inşaat ilerlemesi
    if (city.construction) {
      city.construction.turnsRemaining -= 1;
      if (city.construction.turnsRemaining <= 0) {
        const bid = city.construction.buildingId;
        const bDef = BUILDINGS[bid];
        const target = city.construction.targetLevel ?? 1;
        const oldFort = bid === 'star_fort' ? computeCityFortMaxHp(state, city) : 0;
        // V5 §3: Gelişmiş Çiftlik normal Çiftliğin, Merkezî Erzak Deposu Tahıl Ambarının yerini alır!
        if (bDef?.replacesBuildingId) {
          const oldIdx = city.buildings.indexOf(bDef.replacesBuildingId);
          if (oldIdx >= 0) city.buildings.splice(oldIdx, 1);
          delete city.buildingLevels?.[bDef.replacesBuildingId];
        }
        if (!city.buildings.includes(bid)) {
          city.buildings.push(bid);
        }
        (city.buildingLevels ??= {})[bid] = target;
        city.construction = null;
        if (bid === 'star_fort') {
          const maxHp = computeCityFortMaxHp(state, city);
          city.fortMaxHp = maxHp;
          city.fortHp = oldFort ? Math.min(maxHp, (city.fortHp ?? oldFort) + maxHp - oldFort) : maxHp;
        }
        logs.push(`🏗 ${city.name} şehrinde ${bDef.name} Sv. ${target} tamamlandı!`);
      }
    }

    // Tersane inşaatı ilerlemesi (V4 §2.2)
    if (city.shipyardConstruction) {
      city.shipyardConstruction.turnsRemaining -= 1;
      if (city.shipyardConstruction.turnsRemaining <= 0) {
        const lvl = city.shipyardConstruction.targetLevel;
        city.shipyardLevel = lvl;
        city.shipyardConstruction = null;
        logs.push(`⚓ ${city.name} şehrinde ${SHIPYARD_TIERS[lvl].name} (Sv.${lvl}) hizmete girdi!`);
      }
    }

    // Yıldız Kale maksimum HP senkronizasyonu
    {
      const desiredMax = computeCityFortMaxHp(state, city);
      if ((city.fortMaxHp ?? 0) !== desiredMax) {
        city.fortMaxHp = desiredMax;
        if (city.fortHp === undefined) city.fortHp = desiredMax;
        else city.fortHp = Math.min(desiredMax, city.fortHp);
      }
      // Kuşatma altında olmayan (2 kare içinde düşman yoksa) şehir surları her tur yavaşça onarılır (+6 HP)
      if ((city.fortHp ?? desiredMax) < desiredMax) {
        const underSiege = Object.values(state.units).some(
          (u) => u.nationId !== nationId && areAtWar(state, nationId, u.nationId) && hexDistance(u.coord, city.coord) <= 2
        );
        if (!underSiege) {
          city.fortHp = Math.min(desiredMax, (city.fortHp ?? 0) + (nationId==='ottoman'?9:6));
        }
      }
    }
  }

  for (const fac of Object.values(state.facilities ?? {})) {
    if (fac.nationId === nationId) {
      totalBuildingUpkeep += fac.level * 4;
    }
  }
  totalBuildingUpkeep += getGreatProjectUpkeep(state, nationId);

  totalGold += tradePactIncome(state,nationId) + customsIncome(state,nationId) + vassalOverlordIncome(state,nationId);

  // Savaş tazminatı ödemesi (V4: gelirin %14'ü, tur başı max 28g)
  if (nation.reparationsPayingTurns > 0 && nation.reparationsTargetId) {
    const rep = Math.min(
      ECONOMY_V4.reparationsMaxPerTurn,
      Math.round(totalGold * ECONOMY_V4.reparationsIncomeShare)
    );
    totalGold -= rep;
    if (state.nations[nation.reparationsTargetId]) {
      state.nations[nation.reparationsTargetId].gold += rep;
    }
    nation.reparationsPayingTurns -= 1;
    if (nation.reparationsPayingTurns === 0) {
      nation.reparationsTargetId = null;
    }
  }

  const unitUpkeep = computeNationUnitUpkeep(state, nationId);
  const totalUpkeep = totalBuildingUpkeep + unitUpkeep;
  const netGold = totalGold - totalUpkeep;
  const rawNewGold = nation.gold + netGold;

  // V4 §9.4: İFLAS SİSTEMİ (Bütçe açığı hazine sıfıra sabitlenmeden önce hesaplanır!)
  if (rawNewGold < 0) {
    nation.bankruptcyTurns = (nation.bankruptcyTurns ?? 0) + 1;
  } else if (rawNewGold >= 35 && netGold >= 0) {
    nation.bankruptcyTurns = 0;
  }

  nation.gold = Math.max(0, rawNewGold);
  nation.manpower += totalManpower;
  nation.industry += totalIndustry;
  nation.science += totalScience;
  const foodRep = computeNationFoodReport(state, nationId);
  nation.lastSummary = {
    goldIncome: totalGold,
    upkeep: totalUpkeep,
    netGold,
    manpowerIncome: totalManpower,
    industryIncome: totalIndustry,
    scienceIncome: totalScience,
    foodProduction: foodRep.production,
    foodConsumption: foodRep.consumption,
    netFood: foodRep.netFood,
    foodStorage: foodRep.storageCapacity,
    foodRunwayTurns: foodRep.runwayTurns,
    foodImport: foodRep.importAmount,
    foodExport: foodRep.exportAmount,
    hunger: nation.hunger ?? 0,
    hungerStage: foodRep.hunger.stageLabel,
    foodBreakdown: foodRep.breakdown,
  };

  // Kademeli İflas Etkileri (1t uyarı, 2t takviye durur, 3t -5 moral, 4t üretim kilidi, 5+t destek/memnuniyet düşüşü)
  const bt = nation.bankruptcyTurns ?? 0;
  if (bt === 1) {
    logs.push(`⚠ EKONOMİK UYARI: ${NATIONS[nationId].name} hazinesi açık verdi!`);
  } else if (bt === 2) {
    logs.push(`⚠ MALİ KRİZ (2 tur): ${NATIONS[nationId].name} ücretli birlik takviyesi durduruldu!`);
  } else if (bt === 3) {
    for (const u of Object.values(state.units)) {
      if (u.nationId === nationId) u.morale = Math.max(0, u.morale - moraleLoss(state,u,5));
    }
    logs.push(`🔥 İFLAS BASKISI (3 tur): ${NATIONS[nationId].name} birlikleri maaş alamıyor (-5 Moral)!`);
  } else if (bt === 4) {
    for (const u of Object.values(state.units)) {
      if (u.nationId === nationId) u.morale = Math.max(0, u.morale - moraleLoss(state,u,5));
    }
    logs.push(`🔥 AĞIR İFLAS (4 tur): ${NATIONS[nationId].name} yeni asker basımı ve inşaat kilitlendi!`);
  } else if (bt >= 5) {
    for (const u of Object.values(state.units)) {
      if (u.nationId === nationId) u.morale = Math.max(0, u.morale - moraleLoss(state,u,5));
    }
    nation.warSupport = Math.max(0, nation.warSupport - 3);
    logs.push(`💀 MALİ ÇÖKÜŞ (${bt} tur): ${NATIONS[nationId].name} memnuniyet ve savaş desteği eriyor!`);
  }

  return logs;
}

export function canConstructBuilding(
  state: GameState,
  city: City,
  buildingId: BuildingId
): { ok: boolean; reason: string } {
  const def = BUILDINGS[buildingId];
  if (!def) return { ok: false, reason: 'Geçersiz bina' };
  const nation = state.nations[city.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas nedeniyle inşaat kilitli' };
  if (city.construction) return { ok: false, reason: 'Şehirde aktif şantiye var' };
  const level = buildingLevel(city, buildingId);
  if (level >= city.level) return { ok: false, reason: level >= 7 ? 'En yüksek bina seviyesi' : 'Önce şehir seviyesini yükseltin' };
  // Zaten üst sürümü varsa alt sürümü tekrar kurulamaz
  if (buildingId === 'farm' && city.buildings.includes('advanced_farm')) {
    return { ok: false, reason: 'Gelişmiş Çiftlik zaten mevcut' };
  }
  if (buildingId === 'granary' && city.buildings.includes('central_warehouse')) {
    return { ok: false, reason: 'Merkezî Erzak Deposu zaten mevcut' };
  }
  if (buildingId==='star_fort') return {ok:false,reason:'Şehir surları otomatik gelişir.'};
  if (city.isCapital && nation.activeProject?.projectId==='capital_beautification') return {ok:false,reason:'Başkent imarı sürüyor.'};
  const used = usedSlots(city,state,true);
  if (used >= city.maxSlots && usedSlots(city,state,true,buildingId)>used)
    return {ok:false,reason:'Şehir alanları dolu. Mevcut dalı geliştirebilir veya altyapı kurabilirsiniz.'};
  // Teknoloji kilidi kontrolü
  if (def.requiredTechId) {
    const legacyMap: Record<string, string[]> = {
      log_railroads: ['log_railroads', 'early_railroads'],
      ind_industrial_factories: ['ind_industrial_factories', 'steam_factories'],
      eco_central_bank: ['eco_central_bank', 'central_bank'],
      sci_universities: ['sci_universities'],
      cmd_war_academy: ['cmd_war_academy'],
    };
    const acceptedIds = legacyMap[def.requiredTechId] ?? [def.requiredTechId];
    if (!hasAnyTech(state, city.nationId, acceptedIds)) {
      return { ok: false, reason: `Gerekli teknoloji açılmadı` };
    }
  }
  const effCost = getBuildingEffectiveCost(city, buildingId);
  if (nation.gold < effCost.gold || nation.industry < effCost.industry) {
    return { ok: false, reason: `Kaynak yetersiz (${effCost.gold} altın / ${effCost.industry} sanayi)` };
  }
  return { ok: true, reason: level ? 'Yükseltilebilir' : 'İnşa edilebilir' };
}

export function startBuildingConstruction(state: GameState, cityId: string, buildingId: BuildingId): boolean {
  const city = state.cities[cityId];
  const def = BUILDINGS[buildingId];
  if (!city || !def || city.nationId !== state.activeNationId) return false;
  if (!canConstructBuilding(state, city, buildingId).ok) return false;

  const nation = state.nations[city.nationId];
  const project = buildingProject(city, buildingId, state.scenarioScale);
  nation.gold -= project.gold;
  nation.industry -= project.industry;
  city.construction = { buildingId, targetLevel: project.target, turnsRemaining: project.turns };
  return true;
}

export function setCityTaxLevel(state: GameState, cityId: string, taxLevel: TaxLevel): boolean {
  const city = state.cities[cityId];
  if (!city || city.nationId !== state.activeNationId) return false;
  city.taxLevel = taxLevel;
  return true;
}

export function setAllCitiesTaxLevel(state: GameState, nationId: string, taxLevel: TaxLevel): number {
  let changed = 0;
  for (const city of Object.values(state.cities)) {
    if (city.nationId === nationId) {
      city.taxLevel = taxLevel;
      changed++;
    }
  }
  return changed;
}

export function getCityUpgradeCost(
  city: City
): { gold: number; industry: number; turns: number; requiredPop: number; requiredEra: number; nextLevel: number; title: string } | null {
  if (city.level >= 7) return null;
  const nextLevel = (city.level + 1) as 2 | 3 | 4 | 5 | 6 | 7;
  const def = CITY_LEVELS_V5[nextLevel];
  if (!def) return null;
  return {
    gold: city.nationId==='rhine'?Math.round(def.upgradeGold*.85):def.upgradeGold,
    industry: def.upgradeIndustry,
    turns: def.upgradeTurns,
    requiredPop: def.requiredPopulation,
    requiredEra: def.requiredEra,
    nextLevel,
    title: def.title,
  };
}

export function canUpgradeCityLevel(state: GameState, cityId: string): { ok: boolean; reason: string } {
  const city = state.cities[cityId];
  if (!city || city.nationId !== state.activeNationId) return { ok: false, reason: 'Şehir size ait değil.' };
  const nation = state.nations[city.nationId];
  if ((nation.bankruptcyTurns ?? 0) >= 4) return { ok: false, reason: 'Ağır iflas nedeniyle yükseltme kilitli.' };
  if (city.levelUpgrade) {
    return {
      ok: false,
      reason: `Yükseltme sürüyor (Sv.${city.levelUpgrade.targetLevel}, ${city.levelUpgrade.turnsRemaining} tur kaldı).`,
    };
  }
  const cost = getCityUpgradeCost(city);
  if (!cost) return { ok: false, reason: 'Maksimum şehir seviyesi (Sv.7 İmparatorluk Merkezi).' };
  const { pop } = ensureCityPopulation(city, state);
  if (pop < cost.requiredPop) {
    return {
      ok: false,
      reason: `Yetersiz nüfus (${Math.round(pop / 1000)}k / ${Math.round(cost.requiredPop / 1000)}k gerekli).`,
    };
  }
  if (nation.era < cost.requiredEra) {
    return { ok: false, reason: `Çağ ${cost.requiredEra} gerekli.` };
  }
  if (cost.nextLevel === 7) {
    const existingOrPending = Object.values(state.cities).filter(
      (c) =>
        c.nationId === city.nationId &&
        (c.level >= 7 || c.levelUpgrade?.targetLevel === 7)
    ).length;
    if (existingOrPending >= POPULATION_V5.maxImperialCentersPerNation) {
      return {
        ok: false,
        reason: `Devlet başına en fazla ${POPULATION_V5.maxImperialCentersPerNation} İmparatorluk Merkezi kurulabilir.`,
      };
    }
  }
  if (nation.gold < cost.gold || nation.industry < cost.industry) {
    return { ok: false, reason: `Kaynak yetersiz (${cost.gold} altın / ${cost.industry} sanayi).` };
  }
  return { ok: true, reason: `${cost.turns} turda Sv.${cost.nextLevel} (${cost.title}) olacak.` };
}

export function upgradeCityLevel(state: GameState, cityId: string): { ok: boolean; log?: string; reason?: string } {
  const chk = canUpgradeCityLevel(state, cityId);
  if (!chk.ok) return { ok: false, reason: chk.reason };
  const city = state.cities[cityId];
  const nation = state.nations[city.nationId];
  const cost = getCityUpgradeCost(city)!;

  nation.gold -= cost.gold;
  nation.industry -= cost.industry;
  const turns = state.scenarioScale === 'short' ? Math.max(1, Math.ceil(cost.turns * 0.6)) : cost.turns;
  city.levelUpgrade = {
    targetLevel: cost.nextLevel,
    turnsRemaining: turns,
    totalTurns: turns,
  };
  return {
    ok: true,
    log: `🏛 ${city.name} şehir yükseltmesi başlatıldı → Sv.${cost.nextLevel} (${cost.title}, ${turns} tur, -${cost.gold} altın/-${cost.industry} sanayi).`,
  };
}

export function setCitySpecialization(
  state: GameState,
  cityId: string,
  specId: CitySpecializationId
): { ok: boolean; log?: string } {
  const city = state.cities[cityId];
  const spec = CITY_SPECIALIZATIONS[specId];
  if (!city || !spec || city.nationId !== state.activeNationId) return { ok: false };
  if (city.level < 3) return { ok: false };
  if (spec.requiresPort && !city.isPort) return { ok: false };
  if (city.specialization === specId) return { ok: false };

  city.specialization = specId;
  if (specId === 'fortress_city' && city.buildings.includes('star_fort')) {
    const maxHp = computeCityFortMaxHp(state, city);
    city.fortMaxHp = maxHp;
    city.fortHp = Math.min(maxHp, (city.fortHp ?? maxHp) + 20);
  }
  return {
    ok: true,
    log: `${spec.icon} ${city.name} uzmanlığı "${spec.name}" olarak belirlendi (${spec.summary}).`,
  };
}

export function repairCityFort(state: GameState, cityId: string): { ok: boolean; log?: string } {
  const city = state.cities[cityId];
  if (!city || city.nationId !== state.activeNationId) return { ok: false };
  const maxHp = computeCityFortMaxHp(state, city);
  const curHp = city.fortHp ?? maxHp;
  if (curHp >= maxHp) return { ok: false };

  const missing = Math.min(25, maxHp - curHp);
  const goldCost = Math.ceil((missing / 20) * COMBAT_V4.fortRepairGoldPer20Hp);
  const indCost = Math.ceil((missing / 20) * COMBAT_V4.fortRepairIndustryPer20Hp);
  const nation = state.nations[city.nationId];
  if (nation.gold < goldCost || nation.industry < indCost) return { ok: false };

  nation.gold -= goldCost;
  nation.industry -= indCost;
  city.fortMaxHp = maxHp;
  city.fortHp = Math.min(maxHp, curHp + missing);
  return {
    ok: true,
    log: `🏰 ${city.name} Yıldız Kalesi onarıldı (+${missing} HP → ${city.fortHp}/${maxHp}, -${goldCost} altın/-${indCost} sanayi).`,
  };
}

export function demolishCityBuilding(state: GameState, cityId: string, buildingId: BuildingId): boolean {
  const city = state.cities[cityId];
  if (!city || city.nationId !== state.activeNationId) return false;
  const idx = city.buildings.indexOf(buildingId);
  if (idx < 0) return false;
  const pending = city.construction?.buildingId;
  if (pending && (pending === buildingId || BUILDINGS[pending].replacesBuildingId === buildingId)) return false;
  city.buildings.splice(idx, 1);
  delete city.buildingLevels?.[buildingId];
  if (buildingId === 'star_fort') {
    city.fortHp = 0;
    city.fortMaxHp = 0;
  }
  state.nations[city.nationId].gold += Math.round(BUILDINGS[buildingId].goldCost * 0.25);
  return true;
}
