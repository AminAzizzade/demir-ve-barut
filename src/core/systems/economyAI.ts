import { allTiles } from '../hex/tileList.js';
import {
  countNationForts,
  FortKind,
  getFortBuildCost,
  getFortUpgradeCost,
  improveFort,
  isCoastalLandTile,
} from './redoubts.js';
import type { OfficerBranch } from '../../data/generals.js';
import { militaryPriority } from './militaryTech.js';
import { buildingProject } from './buildingLevels.js';
import {
  BuildingId,
  City,
  CitySpecializationId,
  GameState,
  GreatProjectId,
  HexCoord,
  TaxLevel,
  TechBranch,
  Unit,
} from '../types.js';
import { BUILDINGS } from '../../data/buildings.js';
import { TECHNOLOGIES } from '../../data/technologies.js';
import { UNIT_TYPES } from '../../data/units.js';
import { NATIONS } from '../../data/nations.js';
import { FOOD_V5, GREAT_PROJECTS_V5, NATIONAL_DOCTRINE_OPTIONS } from '../../data/balanceV5.js';
import { getGeneralBranchRating, getNationGenerals } from '../../data/generals.js';
import { hexDistance, hexNeighbors, hexKey } from '../hex/coords.js';
import { getUnitAt } from '../hex/pathfinding.js';
import {
  canConstructBuilding,
  canUpgradeCityLevel,
  computeCityFortMaxHp,
  countCityRegularBuildings,
  getCityUpgradeCost,
  getUnitGoldUpkeep,
  previewNationEconomy,
} from './economy.js';
import { activeUnitFood, computeNationFoodReport, getFoodMarketPrices } from './food.js';
import { canStartGreatProject } from './projects.js';
import {
  canResearchTech,
  getActiveResearches,
  getAvailableTechsForNation,
  getEffectiveTechGoldCost,
  getEraProgressInfo,
  getMissingPrereqs,
  getResearchSlotCapacity,
} from './tech.js';
import {
  canBuildArtilleryFacilityAt,
  canQueueArtilleryAtFacility,
  canQueueNavalAtCity,
  canRecruitLandUnitAtCity,
  canUpgradeArtilleryFacility,
  canUpgradeShipyard,
  getEffectiveUnitCost,
  getUnitUpgradeInfo,
} from './production.js';
import { areAtWar, damagedWalls, canActivateHomelandDefense } from './diplomacy.js';
import { getOrComputeStrategicDirective } from './strategicBrain.js';
import type { StrategicMode } from '../types.js';

export interface EconomyAICallbacks {
  setCityTax: (cityId: string, tax: TaxLevel) => boolean;
  startConstruction: (cityId: string, buildingId: BuildingId) => boolean;
  upgradeCity: (cityId: string) => boolean;
  setCitySpecialization: (cityId: string, specId: CitySpecializationId) => boolean;
  recruitUnit: (cityId: string, typeId: string) => boolean;
  researchTech: (techId: string) => boolean;
  buildArtilleryFacility: (coord: HexCoord) => boolean;
  upgradeArtilleryFacility: (facilityId: string) => boolean;
  queueArtillery: (facilityId: string, typeId: string) => boolean;
  upgradeShipyard: (cityId: string) => boolean;
  queueNavalUnit: (cityId: string, typeId: string) => boolean;
  startUnitUpgrade: (unitId: string) => boolean;
  recruitOfficer?: (branch:OfficerBranch)=>string|null;
  assignGeneral: (unitId: string, generalId: string | null) => boolean;
  repairFort: (cityId: string) => boolean;
  buyFood?: (amount: number) => boolean;
  sellFood?: (amount: number) => boolean;
  disbandUnit?: (unitId: string) => boolean;
  moveUnitToReserve?: (unitId: string) => boolean;
  recallReserveUnit?: (reserveId: string, cityId: string) => boolean;
  startGreatProject?: (projectId: GreatProjectId) => boolean;
  selectDoctrine?: (doctrineId: string) => boolean;
  triggerHomelandDefense?: () => boolean;
  buildRedoubt?: (coord: HexCoord, kind?: FortKind) => boolean;
}

/** Devlet karakterine göre teknoloji dalı ağırlıkları (V5 Tarım dalı eklendi) */
const NATION_TECH_PREFS: Record<string, Partial<Record<TechBranch, number>>> = {
  ottoman: { artillery: 22, national: 24, infantry: 18, industry: 14, economy: 12, naval: 12, agriculture: 15 },
  france: { command: 20, artillery: 20, infantry: 18, national: 24, cavalry: 14, industry: 12, agriculture: 14 },
  britain: { naval: 28, economy: 20, infantry: 16, national: 24, industry: 16, science: 12, agriculture: 14 },
  prussia: { infantry: 24, command: 20, industry: 18, national: 24, artillery: 14, science: 12, agriculture: 14 },
  russia: { infantry: 20, logistics: 18, cavalry: 18, national: 24, artillery: 14, economy: 10, agriculture: 17 },
  austria: { cavalry: 20, infantry: 18, command: 16, national: 24, artillery: 14, economy: 14, agriculture: 16 },
  spain: { infantry: 18, naval: 16, economy: 16, national: 20, artillery: 12, agriculture: 14 },
  sweden: { infantry: 18, naval: 16, science: 16, national: 20, industry: 14, agriculture: 14 },
  rhine: { infantry: 18, industry: 18, economy: 16, national: 20, artillery: 14, agriculture: 14 },
  italy: { infantry: 18, naval: 14, economy: 16, national: 20, cavalry: 14, agriculture: 14 },
};

const MARITIME_NATIONS = new Set(['britain', 'ottoman', 'france', 'spain', 'sweden', 'russia', 'italy']);

/**
 * Katman 1 — V4 Devlet, Ekonomi, Teknoloji, Tesis, Tersane ve Modernizasyon AI:
 * 1) Ulusal doktrine göre 4 çağlı araştırma planlar (aktif araştırma sürerken değiştirmez).
 * 2) İflas riskinde vergi & takviye politikasını ayarlayarak ekonomik kurtarma uygular.
 * 3) Şehir seviyesi, Lv3+ uzmanlık, kale onarımı ve 13 çeşitli bina inşa eder.
 * 4) General kiralar ve sınıf yıldızına uygun birimlere atar.
 * 5) Bağımsız Topçu Tesisi kurar/yükseltir ve topçu kuyruğu yönetir.
 * 6) Kıyı şehirlerinde Tersane geliştirir ve savaş gemisi kuyruğu yönetir.
 * 7) Üst seviye teknolojisi açılan deneyimli birlikleri modernize eder.
 * 8) Karma ordu dengesiyle (piyade, avcı, süvari, ikmal, ulusal elit) asker basar.
 */
export function emergencyLandLimit(regularLimit:number, threatened:number) {
  return Math.min(46,regularLimit+Math.min(3,threatened));
}

/**
 * Birikmiş hazinesi ve güçlü net altını olan devletin piyasadan erzak satın alarak
 * sürdürülebilir biçimde besleyebileceği ek erzak/tur kapasitesi.
 */
export function computeMarketFoodCapacity(
  state: GameState,
  nationId: string,
  summary: ReturnType<typeof previewNationEconomy>,
  foodRep: ReturnType<typeof computeNationFoodReport>,
  atWar: boolean
): number {
  const nation = state.nations[nationId];
  if (!nation || !atWar) return 0;
  if ((nation.bankruptcyTurns ?? 0) > 0 || (nation.hunger ?? 0) >= 8) return 0;
  if (foodRep.exportAmount > 0) return 0;
  if (nation.gold < 600 || summary.netGold < 40) return 0;
  const boughtNow = (nation.foodBoughtThisTurn ?? 0) > 0;
  if (!boughtNow) return 0;

  const { buyPrice } = getFoodMarketPrices(state, nationId);
  const price = Math.max(3, buyPrice);
  const fromNet = (Math.max(0, summary.netGold - 40) * 0.45) / price;
  const fromTreasury = Math.max(0, nation.gold - 500) / (20 * price);
  return Math.min(40, Math.floor(fromNet + fromTreasury));
}

export function runEconomyAI(state: GameState, nationId: string, cb: EconomyAICallbacks): void {
  const nation = state.nations[nationId];
  if (!nation) return;

  const myCities: City[] = [];
  const enemyCities: City[] = [];
  let hasPort = false;
  for (const c of Object.values(state.cities)) {
    if (c.nationId === nationId) {
      myCities.push(c);
      if (c.isPort) hasPort = true;
    } else if (areAtWar(state, nationId, c.nationId)) {
      enemyCities.push(c);
    }
  }
  if (myCities.length === 0) return;

  const atWar = enemyCities.length > 0 || state.turnOrder.some((o) => o !== nationId && areAtWar(state, nationId, o));
  const bankruptcy = nation.bankruptcyTurns ?? 0;

  // Hiyerarşik Üst Akıl: Mod ('offense' | 'defense' | 'economy'), Hazine Fazlası ve Bütçe Dağıtımı
  const directive = getOrComputeStrategicDirective(state, nationId);
  const mode: StrategicMode = directive.mode;
  const surplusTreasury = Boolean(directive.surplusTreasury);
  const budget = directive.budget;
  const ledger = {
    economyLimit: budget.economyGold,
    researchLimit: budget.researchGold,
    militaryLimit: budget.militaryGold,
    economySpent: 0,
    researchSpent: 0,
    militarySpent: 0,
  };
  const trackSpend = <T extends (...args: any[]) => boolean>(
    bucket: 'economy' | 'research' | 'military',
    fn: T,
    allowBypass?: (...args: Parameters<T>) => boolean
  ): T =>
    ((...args: Parameters<T>): boolean => {
      const bypass = allowBypass ? allowBypass(...args) : false;
      const limit =
        bucket === 'economy'
          ? ledger.economyLimit
          : bucket === 'research'
            ? ledger.researchLimit
            : ledger.militaryLimit;
      const spent =
        bucket === 'economy'
          ? ledger.economySpent
          : bucket === 'research'
            ? ledger.researchSpent
            : ledger.militarySpent;
      // Küçük hazinelerde ilk temel harcama kilitlenmesin, bütçe doluysa yeni harcama kesilsin
      if (!bypass && spent > 0 && spent >= limit) return false;
      const before = nation.gold;
      const ok = fn(...args);
      if (ok) {
        const delta = Math.max(0, before - nation.gold);
        if (bucket === 'economy') ledger.economySpent += delta;
        else if (bucket === 'research') ledger.researchSpent += delta;
        else ledger.militarySpent += delta;
      }
      return ok;
    }) as T;

  const researchCb: EconomyAICallbacks = Object.assign(Object.create(cb), {
    researchTech: trackSpend('research', cb.researchTech, (tid) => getEffectiveTechGoldCost(state, nationId, tid) <= 0),
  });
  const civilCb: EconomyAICallbacks = Object.assign(Object.create(cb), {
    startConstruction: trackSpend('economy', cb.startConstruction, (_cid, bid) => bid === 'farm' || bid === 'granary' || bid === 'academy'),
    upgradeCity: trackSpend('economy', cb.upgradeCity),
    startGreatProject: cb.startGreatProject ? trackSpend('economy', cb.startGreatProject) : undefined,
  });

  // 0a) V5 MİLLÎ DOKTRİN SEÇİMİ (Büyük güçler ilk turlarda kendi doktrinini seçer)
  if (!nation.selectedDoctrineId && cb.selectDoctrine && NATIONAL_DOCTRINE_OPTIONS[nationId]) {
    const opts = NATIONAL_DOCTRINE_OPTIONS[nationId];
    if (opts.length > 0) {
      // Varsayılan olarak ilk ana doktrin (simülasyon çeşitliliği için turOrder / era değil ilk sabit veya indeks)
      const pickIdx = (state.turn + myCities.length) % opts.length;
      cb.selectDoctrine(opts[pickIdx].id);
    }
  }

  // 0b) V5 VATAN SAVUNMASI: İstila altındaysa ücretsiz Halk Milislerini derhâl seferber et!
  if (atWar && cb.triggerHomelandDefense && canActivateHomelandDefense(state, nationId).can) {
    cb.triggerHomelandDefense();
  }

  // 0c) AKILLI ARAŞTIRMA SEÇİMİ (Erzak durumuna duyarlı, aktif araştırma yoksa yeni başlat)
  let foodRep = computeNationFoodReport(state, nationId);
  // 1) Çoklu araştırma slotlarını doldur (1 → 2 → 3 slot, Üniversite/Akademi ile açılır)
  const slotCap = getResearchSlotCapacity(state, nationId);
  for (let sIdx = 0; sIdx < slotCap; sIdx++) {
    if (getActiveResearches(nation).length >= slotCap) break;
    const before = getActiveResearches(nation).length;
    pickAndStartResearch(state, nationId, hasPort, atWar, foodRep.netFood < 6, researchCb, mode);
    if (getActiveResearches(nation).length <= before) break;
  }

  // 0d) V5/V14 ERZAK TİCARETİ (Kıtlık önleme + birikmiş hazineyle daha büyük ordu için proaktif erzak alımı!)
  const winterFoodSurplus = Math.min(foodRep.production, foodRep.winterProduction) - foodRep.exportAmount - foodRep.consumption;
  if (cb.buyFood && ((nation.hunger ?? 0) >= 5 || (foodRep.runwayTurns !== null && foodRep.runwayTurns <= 6 && foodRep.netFood < 0))) {
    if (nation.gold >= 140) {
      const want = Math.min(FOOD_V5.maxSingleTradeAmount, Math.max(15, Math.ceil(-foodRep.netFood * 3)));
      cb.buyFood(want);
      foodRep = computeNationFoodReport(state, nationId);
    }
  } else if (
    cb.buyFood &&
    atWar &&
    bankruptcy === 0 &&
    nation.gold >= 600 &&
    foodRep.exportAmount === 0 &&
    (
      (winterFoodSurplus < 6 && (nation.food ?? 0) < Math.max(foodRep.storageCapacity * 1.25, foodRep.consumption * 8)) ||
      (nation.gold >= 1500 && (winterFoodSurplus < 15 || atWar) && (nation.food ?? 0) < Math.max(foodRep.storageCapacity * 2.2, foodRep.consumption * 12))
    )
  ) {
    // Zengin hazineyle piyasadan erzak alıp daha büyük orduyu besleyebilme
    const baseNeed = Math.max(4, (nation.gold >= 1500 ? 14 : 8) - winterFoodSurplus);
    const wealthExtra = nation.gold >= 3000 ? 60 : nation.gold >= 1500 ? 30 : 0;
    const want = Math.min(
      FOOD_V5.maxSingleTradeAmount,
      Math.max(20, Math.ceil(baseNeed * 3) + wealthExtra)
    );
    if (cb.buyFood(want)) {
      foodRep = computeNationFoodReport(state, nationId);
    }
  } else if (
    cb.sellFood &&
    !atWar &&
    (nation.hunger ?? 0) === 0 &&
    (nation.food ?? 0) >= foodRep.storageCapacity * 0.9 &&
    foodRep.netFood >= 10 &&
    nation.gold < 450
  ) {
    cb.sellFood(25);
    foodRep = computeNationFoodReport(state, nationId);
  }

  // 1) VERGİ VE OTOMATİK TAKVİYE POLİTİKASI (Barışta nüfus büyütmek için Düşük Vergi + İflas koruması!)
  let summary = previewNationEconomy(state, nationId);
  const fiscalStress = bankruptcy >= 1 || summary.netGold < -20 || nation.gold < 85;
  nation.autoReinforceMode = bankruptcy >= 2 || (nation.hunger ?? 0) >= 50 ? 'priority' : 'all';

  for (const city of myCities) {
    if (city.satisfaction < 42) {
      cb.setCityTax(city.id, 'low');
    } else if (fiscalStress && city.satisfaction >= 56) {
      cb.setCityTax(city.id, 'war');
    } else if (atWar && nation.gold < 190 && city.satisfaction >= 66) {
      cb.setCityTax(city.id, 'war');
    } else if (!atWar && nation.gold >= 520 && summary.netGold >= 35 && city.level < 7) {
      // V5 §6.1: Barışta zengin devlet düşük vergiyle şehir nüfusunu hızla büyütür!
      cb.setCityTax(city.id, 'low');
    } else {
      cb.setCityTax(city.id, 'balanced');
    }
  }
  summary = previewNationEconomy(state, nationId);

  const borderRefCities = enemyCities.length
    ? enemyCities
    : Object.values(state.cities).filter((c) => {
        if (c.nationId === nationId) return false;
        const doc = NATIONS[nationId]?.doctrine;
        return (
          doc?.permanentRivals?.includes(c.nationId) ||
          doc?.historicRivals?.includes(c.nationId) ||
          nation.currentPlan?.targetId === c.nationId
        );
      });
  const frontierRefCities = borderRefCities.length
    ? borderRefCities
    : Object.values(state.cities).filter((c) => c.nationId !== nationId);

  // 2) ŞEHİR UZMANLIĞI SEÇİMİ (Lv3+, Sınır = Askerî/Kale, İç Bölge = Ekonomi/Bilim/Tarım!)
  chooseCitySpecializations(state, nationId, myCities, frontierRefCities, foodRep.netFood < 12, cb);

  // 3) KALE ONARIMI VE KIYI SAVUNMASI (Düşman donanması kıyıda veya savunma modundaysa Kıyı Bataryası öncelikli!)
  if (bankruptcy === 0 && nation.gold >= 110 && nation.industry >= 15) {
    for (const city of myCities) {
      if (city.fortHp===undefined) continue;
      const maxF = computeCityFortMaxHp(state, city);
      if ((city.fortHp ?? maxF) < maxF - 10) {
        cb.repairFort(city.id);
      }
    }
  }
  if (atWar && bankruptcy === 0 && cb.buildRedoubt && state.activeNationId === nationId && hasPort) {
    const enemySeaThreat = Object.values(state.units).filter(
      (u) =>
        areAtWar(state, nationId, u.nationId) &&
        (UNIT_TYPES[u.typeId]?.unitClass === 'naval' || Boolean(u.embarked))
    );
    const portCities = myCities.filter((c) => c.isPort);
    const threatenedPorts = portCities.filter((p) =>
      enemySeaThreat.some((s) => hexDistance(s.coord, p.coord) <= 6)
    );
    const batCount = countNationForts(state, nationId, 'coastal_battery');
    const maxDefenseBats = Math.min(3, Math.max(1, Math.ceil(portCities.length / 2)));
    if (batCount < maxDefenseBats && (threatenedPorts.length > 0 || (mode === 'defense' && enemySeaThreat.length >= 2))) {
      const batCost = getFortBuildCost(state, nationId, 'coastal_battery');
      if (nation.gold >= batCost.gold + 60 && nation.industry >= batCost.industry) {
        const refPorts = threatenedPorts.length > 0 ? threatenedPorts : portCities;
        const coastalSpot = allTiles(state).find(
          (t) =>
            t.ownerNationId === nationId &&
            !t.cityId &&
            !t.redoubt &&
            isCoastalLandTile(state, t.coord) &&
            !getUnitAt(state, t.coord) &&
            refPorts.some((p) => hexDistance(t.coord, p.coord) <= 2)
        );
        if (coastalSpot && cb.buildRedoubt(coastalSpot.coord, 'coastal_battery')) {
          ledger.militarySpent += batCost.gold;
        }
      }
    }
  }

  // Hiyerarşik Mod: 'offense' veya 'defense' modunda önce askerî seferberlik, 'economy' modunda önce sivil kalkınma!
  const mobilizing = mode === 'offense' || mode === 'defense';
  const invest = () => {
    // 3.5) V5 8 BÜYÜK DEVLET PROJESİ (Çağ III+ güçlü devletler biriktirip proje başlatır!)
    if (bankruptcy === 0 && !nation.activeProject && civilCb.startGreatProject && nation.gold >= 1400) {
      const projectOrder: GreatProjectId[] =
        nationId === 'britain'
          ? ['imperial_shipyard', 'grand_university', 'capital_beautification', 'national_industry_program', 'imperial_railways', 'grand_modernization', 'national_agriculture_reform', 'grand_war_academy']
          : ['capital_beautification', 'grand_university', 'national_agriculture_reform', 'national_industry_program', 'grand_war_academy', 'imperial_railways', 'grand_modernization', 'imperial_shipyard'];
      for (const pid of projectOrder) {
        const def = GREAT_PROJECTS_V5[pid];
        if (!def) continue;
        if (canStartGreatProject(state, nationId, pid).ok && nation.gold >= def.goldCost + 50) {
          if (civilCb.startGreatProject(pid)) break;
        }
      }
    }

    // 4) 7 SEVİYELİ ŞEHİR YÜKSELTME (Lv1→7, nüfus + Çağ şartlarıyla, çok turlu!)
    const isShort = state.scenarioScale === 'short';
    if (bankruptcy === 0 && projectSavings === 0) {
      const upgradeCandidates = [...myCities]
        .filter((c) => c.level < 7 && !c.levelUpgrade)
        .sort((a, b) => {
          const aPri = (a.level === 2 ? 35 : 0) + (countCityRegularBuildings(a,state) >= a.maxSlots ? 20 : 0) + (a.isCapital ? 15 : 0) + a.level * 4;
          const bPri = (b.level === 2 ? 35 : 0) + (countCityRegularBuildings(b,state) >= b.maxSlots ? 20 : 0) + (b.isCapital ? 15 : 0) + b.level * 4;
          return bPri - aPri;
        });
      let upgradesDone = 0;
      const maxUpgrades = surplusTreasury ? 2 : 1;
      for (const city of upgradeCandidates) {
        if (!canUpgradeCityLevel(state, city.id).ok) continue;
        const cost = getCityUpgradeCost(city);
        const cityReserve = isShort ? 40 : city.level <= 2 ? 40 : city.level <= 4 ? 80 : 140;
        if (cost && nation.gold >= cost.gold + cityReserve && nation.industry >= cost.industry) {
          if (civilCb.upgradeCity(city.id)) {
            upgradesDone++;
            if (upgradesDone >= maxUpgrades) break;
          }
        }
      }
    }

    // 5) ŞEHİR BİNALARI + TARIM ALANLARI İNŞASI (Hazine fazlasında tur başına 4 binaya kadar hızlan!)
    const academyCount = myCities.filter((c) => c.buildings.includes('academy') || c.buildings.includes('university')).length;
    const minAcademies = myCities.length >= 6 ? 2 : 1;
    if (bankruptcy < 2 && (academyCount < minAcademies || nation.gold > strategicSavings + 120)) {
      constructSmartBuildings(state, nationId, myCities, frontierRefCities, foodRep, civilCb, mode, surplusTreasury ? 4 : 2);
    }
  };
  // Şehir yükseltme, üst kademe Tersane (Sv.2-4) veya Büyük Proje için akıllı altın biriktirme!
  let cityUpgradeSavings = 0;
  let shipyardUpgradeSavings = 0;
  let projectSavings = 0;
  if (bankruptcy === 0) {
    const readyCity = myCities
      .filter((c) => !c.levelUpgrade && c.level < 5)
      .sort((a, b) => (b.isCapital ? 1 : 0) - (a.isCapital ? 1 : 0) || a.level - b.level)
      .find((c) => {
        const cost = getCityUpgradeCost(c);
        return Boolean(
          cost &&
            nation.era >= cost.requiredEra &&
            (c.population ?? 0) >= cost.requiredPop &&
            nation.industry >= cost.industry &&
            nation.gold < cost.gold + 80
        );
      });
    if (readyCity) {
      const cost = getCityUpgradeCost(readyCity);
      if (cost) cityUpgradeSavings = cost.gold;
    }

    // Denizci devletlerde (özellikle Britanya) teknolojiyle açılmış Sv.2-4 tersane yükseltmesi için biriktir!
    if (MARITIME_NATIONS.has(nationId)) {
      const readyYard = myCities
        .filter((c) => c.isPort && (c.shipyardLevel ?? 0) >= 1 && !c.shipyardConstruction)
        .sort((a, b) => (b.shipyardLevel ?? 0) - (a.shipyardLevel ?? 0) || b.level - a.level)
        .find((p) => {
          const upg = canUpgradeShipyard(state, p);
          return upg.ok && nation.industry >= (upg.industryCost ?? 0) + 10 && nation.gold < (upg.goldCost ?? 0) + 90;
        });
      if (readyYard) {
        const upg = canUpgradeShipyard(state, readyYard);
        if (upg.ok && upg.goldCost) shipyardUpgradeSavings = upg.goldCost + 80;
      }
    }

    // Çağ III+ barışta güçlü ekonomi Büyük Proje için hedef bütçe biriktirsin!
    // (Not: canStartGreatProject altın/sanayi kontrolü yaptığı için burada yalnızca çağ+teknoloji+limit kontrol edilir!)
    if (
      !atWar &&
      nation.era >= 3 &&
      !nation.activeProject &&
      (nation.completedProjects?.length ?? 0) < 2 &&
      summary.netGold >= 110
    ) {
      const completed = nation.completedProjects ?? [];
      const affordableProj = Object.values(GREAT_PROJECTS_V5)
        .filter(
          (p) =>
            !completed.includes(p.id) &&
            nation.era >= p.requiredEra &&
            p.goldCost <= 2400
        )
        .sort((a, b) => a.goldCost - b.goldCost)[0];
      if (affordableProj && nation.gold < affordableProj.goldCost + 50) {
        projectSavings = affordableProj.goldCost + 50;
      }
    }
  }
  const strategicSavings = Math.max(cityUpgradeSavings, shipyardUpgradeSavings, projectSavings);
  if (!mobilizing) {
    invest();
    const unusedEco = Math.max(0, ledger.economyLimit - ledger.economySpent);
    ledger.militaryLimit += Math.floor(unusedEco * 0.5);
  }

  // Mevcut birlik dökümü
  const myUnits: Unit[] = [];
  let infCount = 0;
  let skirCount = 0;
  let cavCount = 0;
  let artCount = 0;
  let navCount = 0;
  let depotCount = 0;
  const assignedGeneralIds = new Set<string>();
  for (const u of Object.values(state.units)) {
    if (u.nationId !== nationId) continue;
    myUnits.push(u);
    if (u.generalId) assignedGeneralIds.add(u.generalId);
    const cls = UNIT_TYPES[u.typeId]?.unitClass;
    if (cls === 'infantry') infCount++;
    else if (cls === 'skirmisher') skirCount++;
    else if (cls === 'cavalry') cavCount++;
    else if (cls === 'artillery') artCount++;
    else if (cls === 'naval') navCount++;
    else if (cls === 'depot') depotCount++;
  }

  // 5.5) V5 BARIŞTA YEDEK ORDU / TERHİS VE SAVAŞTA YEDEKLERİ ÇAĞIRMA (§4 & §15)
  foodRep = computeNationFoodReport(state, nationId);
  const wealthBonusUnits =
    atWar && (nation.foodBoughtThisTurn ?? 0) > 0
      ? Math.min(14, Math.floor(Math.max(0, nation.gold - 800) / 500))
      : 0;
  const adminCap = Math.max(6, Math.round(myCities.length * 2.2) + (nation.era - 1) * 3) + wealthBonusUnits;
  const perfCeiling = 46;
  const pending = [
    ...myCities.flatMap(c => c.navalQueue ?? []),
    ...Object.values(state.facilities ?? {}).filter(f => f.nationId === nationId).flatMap(f => f.queue),
  ];
  // Reserve the actual ration cost once for all branches, including unfinished orders.
  const ration = (id: string) => activeUnitFood(UNIT_TYPES[id], nationId,state);
  // Seasonal surpluses and temporary imports cannot sustain a permanent army,
  // EXCEPT wealthy nations can sustainably buy grain from the market to feed larger armies!
  const sustainableFood = Math.min(foodRep.production, foodRep.winterProduction)
    - foodRep.exportAmount - foodRep.consumption;
  const preSummary = previewNationEconomy(state, nationId);
  const marketFoodAllowance = computeMarketFoodCapacity(state, nationId, preSummary, foodRep, atWar);
  let freeFood = sustainableFood + marketFoodAllowance - pending.reduce((sum, order) => sum + ration(order.unitTypeId), 0);
  let committed = myUnits.length + pending.length;
  const extraRations = (current: string, next: string) => Math.max(0, ration(next) - ration(current));
  for (const u of myUnits) {
    if (u.upgradingTo) freeFood -= extraRations(u.typeId, u.upgradingTo.targetTypeId);
  }
  // Recalled reserves need a full ration and a place in the field army.
  for (const reserve of nation.reserves ?? []) {
    if (reserve.recallingTurns > 0) {
      freeFood -= ration(reserve.typeId);
      committed++;
    }
  }
  const maxReserves = reserveLimit(myCities.length);
  const regulars = myUnits.filter(u=>!u.embarked && !u.isHomelandMilitia && !['depot','naval'].includes(UNIT_TYPES[u.typeId].unitClass)).length;
  summary = previewNationEconomy(state,nationId);
  const peaceDeficit = !atWar && summary.netGold<0;
  const shortage = regulars < Math.max(3, myCities.length);
  if (!peaceDeficit && bankruptcy===0 && summary.netGold>=0 && (atWar || shortage) && cb.recallReserveUnit && (nation.reserves?.length ?? 0) > 0) {
    const idleReserves = (nation.reserves ?? []).filter((r) => r.recallingTurns === 0);
    const recallCity = myCities.find((c) => c.isCapital) ?? myCities[0];
    let recalled = 0;
    for (const r of idleReserves) {
      if (recalled >= 3 || (!atWar && regulars + recalled >= Math.max(3,myCities.length))) break;
      if (committed >= Math.min(adminCap, perfCeiling) || (nation.hunger ?? 0) >= 8) break;
      if (freeFood < ration(r.typeId)) continue;
      if (cb.recallReserveUnit(r.id, recallCity.id)) {
        freeFood -= ration(r.typeId);
        committed++;
        recalled++;
      }
    }
  } else if (!atWar || (nation.hunger ?? 0) >= 45) {
    // Barışta (veya savaşta kritik açlık >= 45 vurduğunda!) deneyimli birlikleri Yedeğe al, düşük XP fazlayı terhis et!
    const canAffordGrain =
      nation.gold >= 700 && summary.netGold >= 60 && (nation.food ?? 0) >= foodRep.consumption * 4;
    const needTrim = peaceDeficit ||
      (nation.hunger ?? 0) >= 20 ||
      (!atWar && !canAffordGrain && foodRep.netFood < -4 && foodRep.runwayTurns !== null && foodRep.runwayTurns < 8) ||
      (!atWar && summary.upkeep > summary.goldIncome * 0.65);
    if ((peaceDeficit && regulars>Math.max(1,myCities.length)) || (!shortage && needTrim && !peaceDeficit && myUnits.length > Math.max(4, Math.ceil(myCities.length * 0.7)))) {
      const candidates = myUnits
        .filter((u) => !u.isHomelandMilitia && !u.embarked && !u.generalId && !['naval','depot'].includes(UNIT_TYPES[u.typeId]?.unitClass))
        .sort((a, b) => a.xp - b.xp);
      let trimmed = 0;
      for (const u of candidates) {
        if (peaceDeficit) {
          if (regulars-trimmed<=myCities.length || previewNationEconomy(state,nationId).netGold>=0) break;
          if (((nation.reserves?.length ?? 0)<maxReserves && cb.moveUnitToReserve?.(u.id)) || cb.disbandUnit?.(u.id)) trimmed++;
          continue;
        }
        if (trimmed >= 2) break;
        if (u.xp >= 30 && (nation.reserves?.length ?? 0) < maxReserves && cb.moveUnitToReserve && cb.moveUnitToReserve(u.id)) {
          trimmed++;
        } else if ((nation.hunger ?? 0) >= 25 && cb.disbandUnit && cb.disbandUnit(u.id)) {
          trimmed++;
        } else if ((nation.reserves?.length ?? 0) < maxReserves && cb.moveUnitToReserve && cb.moveUnitToReserve(u.id)) {
          trimmed++;
        }
      }
    }
  }

  const foodSustainableUnits = committed + Math.floor(Math.max(0, freeFood) / ration('militia'));
  const maxUnits = Math.min(perfCeiling, adminCap, foodSustainableUnits);

  // 10) KARMA KARA ORDUSU ÜRETİMİ (Erzak kontrolü + tesis şartları!)
  summary = previewNationEconomy(state, nationId);
  const landCount = myUnits.length - navCount;
  // A threatened empty city needs a fighting garrison before more support units.
  const attackers=atWar?Object.values(state.units).filter(u=>areAtWar(state,nationId,u.nationId) &&
    !u.routedTurns&&!u.upgradingTo && UNIT_TYPES[u.typeId].attack>0 && UNIT_TYPES[u.typeId].unitClass!=='naval'):[];
  const crisis = bankruptcy>=1 || summary.netGold < -15;
  const threatened=new Set(myCities.filter(city=>!getUnitAt(state,city.coord) &&
    ((atWar && damagedWalls(city)) || attackers.some(u=>hexDistance(u.coord,city.coord)<=(crisis ? 3 : Math.max(4,u.maxMp+1))))).map(c=>c.id));
  const emergency=threatened.size>0 && (nation.hunger??0)<40 && bankruptcy<4;
  const regularLimit=Math.max(4,maxUnits-Math.min(5,navCount));
  const maxLand = emergencyLandLimit(regularLimit, emergency ? threatened.size : 0);
  const budgeted = (order: EconomyAICallbacks['recruitUnit'], land = false) =>
    (site: string, type: string) => {
      const urgent = land && emergency && threatened.has(site);
      if (committed >= (urgent ? emergencyLandLimit(maxUnits, threatened.size) : maxUnits) ||
          ration(type) > freeFood || (!urgent && (nation.hunger ?? 0) >= 8)) return false;
      // Hiyerarşik Askerî Bütçe kontrolü (acil şehir savunması bütçe sınırını aşabilir)
      if (!urgent && ledger.militarySpent > 0 && ledger.militarySpent >= ledger.militaryLimit) return false;
      const before = nation.gold;
      if (!order(site, type)) return false;
      ledger.militarySpent += Math.max(0, before - nation.gold);
      committed++;
      freeFood -= ration(type);
      return true;
    };
  const orders: EconomyAICallbacks = Object.assign(Object.create(cb), {
    recruitUnit: budgeted(cb.recruitUnit, true),
    queueArtillery: budgeted(cb.queueArtillery),
    queueNavalUnit: budgeted(cb.queueNavalUnit),
    buildArtilleryFacility: trackSpend('military', cb.buildArtilleryFacility),
    upgradeArtilleryFacility: trackSpend('military', cb.upgradeArtilleryFacility),
    upgradeShipyard: trackSpend('military', cb.upgradeShipyard),
    startUnitUpgrade: trackSpend('military', cb.startUnitUpgrade),
  });
  const upkeepHealthy = summary.upkeep < summary.goldIncome * 0.65 && summary.netGold > -15;
  const foodSafeToRecruit = (nation.hunger ?? 0) < 8 && freeFood > 0;
  const desperateDefense = atWar && landCount < 4 && nation.gold >= 90;
  const regularRecruitment = !crisis && !peaceDeficit && ((upkeepHealthy && foodSafeToRecruit) || desperateDefense);

  const distToFrontier = (city: City) =>
    frontierRefCities.length ? Math.min(...frontierRefCities.map((e) => hexDistance(e.coord, city.coord))) : 99;

  // Leave the last positions for siege guns once the front line is established.
  const frontlineCount = infCount + skirCount + cavCount;
  const landFirst = threatened.size > 0 || (atWar && (frontlineCount < 4 || maxUnits - committed > 2));
  const recruitLand=()=>{
    if (bankruptcy < 4 && landCount < maxLand && (regularRecruitment || emergency)) {
      recruitBalancedLandForces(
        state,
        nationId,
        [...myCities].sort((a, b) => Number(threatened.has(b.id)) - Number(threatened.has(a.id)) || distToFrontier(a) - distToFrontier(b)),
        { infCount, skirCount, cavCount, depotCount, landCount, maxLand, threatened, crisis, netGold:summary.netGold, regularLimit:regularRecruitment?regularLimit:0, atWar, cityUpgradeSavings: strategicSavings },
        orders
      );
    }
  };
  if (landFirst) recruitLand();
  // 6) GENERAL KİRALAMA VE SINIFA UYGUN ATAMA (§7 & §16)
  if (bankruptcy === 0 && myUnits.length > 0) {
    assignBestAvailableGeneral(state, nationId, myUnits, assignedGeneralIds, cb);
  }

  if (!crisis && !peaceDeficit && !threatened.size && frontlineCount>=Math.max(4,artCount*2)) {
    manageArtilleryFacilities(state,nationId,myCities,artCount,maxUnits,bankruptcy,summary,orders,
      frontlineCount,atWar ? [...enemyCities,...attackers] : null);
  }
  if (!landFirst && atWar) recruitLand();
  // 8) TERSANELER VE DONANMA ÜRETİMİ (Denizci devletlerde Sv.3-4 tersane önceliği!)
  if (!crisis && !peaceDeficit) manageShipyardsAndNavy(state, nationId, myCities, navCount, bankruptcy, summary, orders);

  // 9) BİRLİK MODERNİZASYONU (§5 — üst seviyesi açılan kara & gemi birliklerini yükselt)
  if (bankruptcy === 0 && projectSavings === 0 && nation.gold >= 150) {
    const sortedForUpgrade = [...myUnits]
      .filter((u) => !u.upgradingTo && !u.isHomelandMilitia && u.routedTurns === 0)
      .sort((a, b) => {
        const aNav = UNIT_TYPES[a.typeId]?.unitClass === 'naval' ? 40 : 0;
        const bNav = UNIT_TYPES[b.typeId]?.unitClass === 'naval' ? 40 : 0;
        return (b.generalId ? 60 : 0) + bNav + b.xp - ((a.generalId ? 60 : 0) + aNav + a.xp);
      });
    let upgraded = 0;
    for (const u of sortedForUpgrade) {
      if (upgraded >= 2) break;
      if(atWar && enemyCities.some(c=>hexDistance(u.coord,c.coord)<=6)) continue;
      const info = getUnitUpgradeInfo(state, u);
      const extra = info.targetTypeId ? extraRations(u.typeId, info.targetTypeId) : 0;
      if (extra > 0 && extra > freeFood) continue;
      if (info.canUpgrade && nation.gold >= info.goldCost + 85 && nation.industry >= info.industryCost + 10) {
        if (cb.startUnitUpgrade(u.id)) {
          freeFood -= extra;
          upgraded++;
        }
      }
    }
  }

  if (!landFirst && !atWar) recruitLand();
  // Kullanılmayan bütçe fazlasının yarısını ikinci önceliğe aktar ki hazine boşuna çürümesin
  if (mobilizing) {
    const unusedMil = Math.max(0, ledger.militaryLimit - ledger.militarySpent);
    ledger.economyLimit += Math.floor(unusedMil * 0.5);
    invest();
  }
  if(!crisis && (!threatened.size || nation.gold >= 600) && nation.era>1 && state.activeNationId===nationId){
    const candidates=allTiles(state).filter(t=>t.redoubt?.nationId===nationId &&
      t.redoubt.level<nation.era && (t.redoubt.name || t.redoubt.kind==='coastal_battery' || hexNeighbors(t.coord).some(c=>{
        const owner=state.tiles[hexKey(c)]?.ownerNationId;
        return owner && owner!==nationId;
      }))).sort((a,b)=>a.redoubt!.level-b.redoubt!.level);
    for(const t of candidates){
      const cost=getFortUpgradeCost(state,nationId,t.redoubt!);
      if(cost && nation.gold>=cost.gold+90 && nation.industry>=cost.industry+10 && improveFort(state,t.coord)) break;
    }
  }
  // Hazine fazlası veya savunma modunda stratejik Kıyı Bataryası / Sınır Tabyası inşası (artan maliyetle sınırlı)
  if (!crisis && cb.buildRedoubt && state.activeNationId === nationId && nation.gold >= 600 && nation.industry >= 45) {
    const portCities = myCities.filter((c) => c.isPort);
    const batCount = countNationForts(state, nationId, 'coastal_battery');
    const maxBatteries = Math.min(3, Math.ceil(portCities.length / 2));
    if (portCities.length > 0 && batCount < maxBatteries && (surplusTreasury || mode === 'defense')) {
      const batCost = getFortBuildCost(state, nationId, 'coastal_battery');
      if (nation.gold >= batCost.gold + 260 && nation.industry >= batCost.industry + 15) {
        const coastalSpot = allTiles(state).find(
          (t) =>
            t.ownerNationId === nationId &&
            !t.cityId &&
            !t.redoubt &&
            isCoastalLandTile(state, t.coord) &&
            !getUnitAt(state, t.coord) &&
            portCities.some((p) => hexDistance(t.coord, p.coord) <= 2)
        );
        if (coastalSpot) cb.buildRedoubt(coastalSpot.coord, 'coastal_battery');
      }
    }
    const fortCount = countNationForts(state, nationId, 'fort');
    if (surplusTreasury && fortCount < 2) {
      const fortCost = getFortBuildCost(state, nationId, 'fort');
      if (nation.gold >= fortCost.gold + 400 && nation.industry >= fortCost.industry + 20) {
        const borderSpot = allTiles(state).find(
          (t) =>
            t.ownerNationId === nationId &&
            t.terrain !== 'water' &&
            t.terrain !== 'mountain' &&
            !t.cityId &&
            !t.redoubt &&
            !getUnitAt(state, t.coord) &&
            frontierRefCities.some((ec) => hexDistance(t.coord, ec.coord) <= 5) &&
            myCities.some((mc) => hexDistance(t.coord, mc.coord) <= 2)
        );
        if (borderSpot) cb.buildRedoubt(borderSpot.coord, 'fort');
      }
    }
  }
}

export function pickAndStartResearch(
  state: GameState,
  nationId: string,
  hasPort: boolean,
  atWar: boolean,
  foodTight: boolean,
  cb: EconomyAICallbacks,
  mode: StrategicMode = atWar ? 'offense' : 'economy'
): void {
  const nation = state.nations[nationId];
  const prefs = NATION_TECH_PREFS[nationId] ?? {};
  const fieldArmy = Object.values(state.units).filter(u=>u.nationId===nationId);
  const available = getAvailableTechsForNation(nationId).filter((t) => canResearchTech(state, nationId, t.id));
  if (available.length === 0) return;

  // Sonraki çağ kilidi için eksik dal var mı?
  let advancing = false;
  let needSecondBranchEra = 0;
  const nextEra = (nation.era + 1) as 2 | 3 | 4;
  if (nextEra <= 4) {
    const info = getEraProgressInfo(state, nationId, nextEra);
    advancing = !info.unlocked;
    if (info.branches < info.minBranches) needSecondBranchEra = nation.era;
  }
  const unlockedBranchesInCurEra = new Set<TechBranch>();
  for (const tid of nation.unlockedTechs) {
    const t = TECHNOLOGIES[tid];
    if (t && t.era === nation.era) unlockedBranchesInCurEra.add(t.branch);
  }

  // Mevcut çağdaki teknolojilerin doğrudan ön koşulu olan alt-çağ teknolojilerini tespit et
  const currentAvailable = available.some(t => {
    if (t.era !== nation.era || (!hasPort && t.branch === 'naval')) return false;
    const gold = getEffectiveTechGoldCost(state, nationId, t.id);
    return gold <= 0 || nation.gold >= gold + (gold > 150 ? 40 : 0);
  });
  const neededPrereqsForCurrentEra = new Set<string>();
  for (const t of getAvailableTechsForNation(nationId)) {
    if (t.era === nation.era && !nation.unlockedTechs.includes(t.id)) {
      const missing = getMissingPrereqs(state, nationId, t.id);
      if (!currentAvailable || missing.length === 1) {
        for (const req of missing) if (req.era < nation.era) neededPrereqsForCurrentEra.add(req.id);
      }
    }
  }

  let bestId: string | null = null;
  let bestScore = -Infinity;

  for (const t of available) {
    if (!hasPort && t.branch === 'naval') continue;
    const goldCost = getEffectiveTechGoldCost(state, nationId, t.id);
    if (goldCost > 0 && nation.gold < goldCost + (goldCost > 150 ? 40 : 0)) continue;

    // Çağ III → Çağ IV geçişini hızlandırmak için mevcut çağ teknolojileri belirgin biçimde öncelikli olsun!
    let score = t.era === nation.era ? 265 : t.era < nation.era ? 55 : 170;
    if (advancing && t.era === nation.era) score += 120;
    if (neededPrereqsForCurrentEra.has(t.id)) score += 90;
    score += prefs[t.branch] ?? 10;
    score += militaryPriority(t,fieldArmy,foodTight);
    if (t.nationId === nationId) score += 12;
    if (t.unlocksUnitIds && t.unlocksUnitIds.length > 0) score += 24;
    if (mode === 'offense' && (t.branch === 'skirmisher' || t.branch === 'infantry' || t.branch === 'artillery' || t.branch === 'cavalry' || t.branch === 'command')) {
      score += 14;
    } else if (mode === 'defense' && (t.branch === 'infantry' || t.branch === 'skirmisher' || t.branch === 'artillery' || t.branch === 'agriculture')) {
      score += 12;
    } else if (mode === 'economy' && (t.branch === 'economy' || t.branch === 'industry' || t.branch === 'science' || t.branch === 'agriculture')) {
      score += 16;
    }
    if (foodTight && t.branch === 'agriculture') {
      score += 18;
    }
    if (needSecondBranchEra === t.era && !unlockedBranchesInCurEra.has(t.branch)) {
      score += 150;
    }
    // Kısmen başlanmış teknolojiye ve Avrupa'da henüz keşfedilmemiş bilim yarışı hedeflerine öncelik ver
    if ((nation.techProgress?.[t.id] ?? 0) > 0) score += 35;
    if (!t.nationId && !(state.firstTechDiscoverers?.[t.id])) score += 15;

    if (score > bestScore) {
      bestScore = score;
      bestId = t.id;
    }
  }

  if (bestId) {
    cb.researchTech(bestId);
  }
}

function chooseCitySpecializations(
  _state: GameState,
  nationId: string,
  myCities: City[],
  enemyCities: City[],
  needFoodHub: boolean,
  cb: EconomyAICallbacks
): void {
  const counts: Record<CitySpecializationId, number> = {
    trade_hub: 0,
    industry_hub: 0,
    military_hub: 0,
    science_hub: 0,
    fortress_city: 0,
    naval_base: 0,
    agriculture_hub: 0,
  };
  for (const c of myCities) {
    if (c.specialization) counts[c.specialization]++;
  }

  for (const city of myCities) {
    if (city.level < 3 || city.specialization) continue;

    const isFrontier = enemyCities.some((ec) => hexDistance(city.coord, ec.coord) <= 7);
    let pick: CitySpecializationId = 'trade_hub';

    if (city.isPort && MARITIME_NATIONS.has(nationId) && counts.naval_base === 0) {
      pick = 'naval_base';
    } else if (city.isCapital && counts.science_hub === 0) {
      pick = 'science_hub';
    } else if (isFrontier && counts.military_hub === 0) {
      pick = 'military_hub';
    } else if (isFrontier && counts.fortress_city === 0) {
      pick = 'fortress_city';
    } else if (!isFrontier && !city.isCapital && counts.agriculture_hub === 0 && (needFoodHub || myCities.length >= 4)) {
      pick = 'agriculture_hub';
    } else if (!isFrontier && (counts.industry_hub === 0 || (city.buildings.includes('foundry') && counts.industry_hub <= counts.trade_hub))) {
      pick = 'industry_hub';
    } else if (isFrontier && counts.military_hub <= counts.fortress_city) {
      pick = 'military_hub';
    } else if (counts.trade_hub <= counts.science_hub) {
      pick = 'trade_hub';
    } else {
      pick = 'science_hub';
    }

    if (cb.setCitySpecialization(city.id, pick)) {
      counts[pick]++;
    }
  }
}

function constructSmartBuildings(
  state: GameState,
  nationId: string,
  myCities: City[],
  enemyCities: City[],
  foodRep: ReturnType<typeof computeNationFoodReport>,
  cb: EconomyAICallbacks,
  mode: StrategicMode = 'economy',
  maxBuilds = 2
): void {
  const nation = state.nations[nationId];
  let totalCavAcad = 0;
  let totalLogistics = 0;
  let totalWarAcad = 0;
  let totalBarracks = 0;
  let totalAcademy = 0;
  let totalFarms = 0;
  let totalGranaries = 0;
  for (const c of myCities) {
    if (c.buildings.includes('cavalry_academy') || c.construction?.buildingId==='cavalry_academy') totalCavAcad++;
    if (c.buildings.includes('logistics_center')) totalLogistics++;
    if (c.buildings.includes('war_academy')) totalWarAcad++;
    if (c.buildings.includes('barracks')) totalBarracks++;
    if (c.buildings.includes('academy')) totalAcademy++;
    if (c.buildings.includes('farm') || c.buildings.includes('advanced_farm')) totalFarms++;
    if (c.buildings.includes('granary') || c.buildings.includes('central_warehouse')) totalGranaries++;
  }

  const foodUrgent =
    foodRep.netFood < 6 || (foodRep.runwayTurns !== null && foodRep.runwayTurns < 12) || (nation.hunger ?? 0) > 0;
  const storageUrgent =
    totalGranaries < Math.max(1, Math.floor(myCities.length / 4)) ||
    foodRep.storageCapacity < foodRep.consumption * 6;

  const hasAnyFrontier = myCities.some((c) => enemyCities.some((ec) => hexDistance(c.coord, ec.coord) <= 7));

  const academyTarget=myCities.length>=7?2:1;
  const danger=(c:City)=>enemyCities.some(e=>hexDistance(c.coord,e.coord)<=7) ||
    Object.values(state.units).some(u=>areAtWar(state,nationId,u.nationId)&&hexDistance(c.coord,u.coord)<=5);
  const borders=new Set(myCities.filter(danger));
  const priority=(c:City)=>{
    const front=borders.has(c);
    if(front && !c.buildings.includes('barracks') && canConstructBuilding(state,c,'barracks').ok)return 4;
    if(myCities.length>=4 && totalCavAcad<academyTarget && !c.buildings.includes('cavalry_academy') &&
      canConstructBuilding(state,c,'cavalry_academy').ok)return front?3:2;
    return Number(front);
  };
  const priorities=new Map(myCities.map(c=>[c,priority(c)]));
  let started = 0;
  for (const city of [...myCities].sort((a,b)=>priorities.get(b)!-priorities.get(a)!)) {
    if (started >= maxBuilds) break;
    if (city.construction) continue;

    const isFrontier = enemyCities.some((ec) => hexDistance(city.coord, ec.coord) <= 7);
    const desired: BuildingId[] = [];
    if (borders.has(city)) {
      if (mode === 'defense') desired.push('star_fort', 'barracks');
      else desired.push('barracks');
    }
    if (mode === 'economy' && !isFrontier) {
      desired.push('market', 'foundry', 'academy', 'farm');
    }
    if (myCities.length>=4 && totalCavAcad<academyTarget) desired.push('cavalry_academy');

    // V5 §15: Erzak veya ambar sıkıntısında iç şehirlerde tarım binalarına öncelik ver!
    if (foodUrgent && (!isFrontier || !hasAnyFrontier)) {
      desired.push('advanced_farm', 'farm', 'irrigation', 'food_processing');
    }
    if (storageUrgent) {
      desired.push('central_warehouse', 'granary');
    }
    if (city.specialization === 'agriculture_hub') {
      desired.push('advanced_farm', 'farm', 'irrigation', 'central_warehouse', 'granary', 'food_processing');
    }

    // Sınır şehirlerini önceden orduya hazırla; iç şehirleri ekonomi ve bilime ayır!
    if ((isFrontier || !hasAnyFrontier) && totalBarracks < Math.max(1, Math.ceil(myCities.length / 3))) {
      desired.push('barracks');
    }
    if ((isFrontier || !hasAnyFrontier) && totalCavAcad === 0) {
      desired.push('cavalry_academy');
    }
    if ((!isFrontier || city.isCapital || !hasAnyFrontier) && totalAcademy < Math.max(1, Math.floor(myCities.length / 3))) {
      desired.push('academy');
    }

    if (city.specialization === 'industry_hub') {
      desired.push('foundry', 'factory', 'rail_station', 'market');
    } else if (city.specialization === 'science_hub') {
      desired.push('academy', 'university', 'market', 'bank');
    } else if (city.specialization === 'military_hub' || city.specialization === 'fortress_city') {
      desired.push('barracks', 'cavalry_academy', 'hospital', 'war_academy', 'logistics_center');
    } else if (city.specialization === 'trade_hub') {
      desired.push('market', 'bank', 'rail_station', 'foundry');
    } else if (isFrontier) {
      // Sınır hattındaki Sv.1-2 şehirler: önce askerî hazırlık ve lojistik
      desired.push('barracks', 'cavalry_academy', 'hospital', 'logistics_center', 'foundry', 'market');
    } else {
      // İç bölgedeki güvenli şehirler: ekonomi, sanayi, bilim ve tarım
      desired.push('market', 'foundry', 'academy', 'farm', 'bank', 'factory', 'university', 'rail_station');
    }

    if ((!isFrontier || foodUrgent) && totalFarms < Math.ceil(myCities.length * 0.5)) {
      desired.push('advanced_farm', 'farm');
    }
    if (totalLogistics === 0 && myCities.length >= 3) desired.push('logistics_center');
    if (totalWarAcad === 0 && city.isCapital) desired.push('war_academy');
    if (isFrontier || city.isCapital) desired.push('hospital');



    const seen = new Set<BuildingId>();
    // Prioritize missing buildings, then improve existing ones without using another slot.
    const upgrades = city.buildings.slice().sort((a,b) =>
      Number(desired.includes(b)) - Number(desired.includes(a)));
    for (const bid of [...desired.filter(id => !city.buildings.includes(id)), ...upgrades]) {
      if (seen.has(bid)) continue;
      seen.add(bid);
      const def = BUILDINGS[bid];
      if (!def) continue;
      const project = buildingProject(city, bid, state.scenarioScale);

      if (!canConstructBuilding(state, city, bid).ok) continue;
      const bReserve = (borders.has(city) && bid==='barracks') || (bid==='cavalry_academy' && totalCavAcad<academyTarget) ? 100 :
        state.scenarioScale === 'short'
          ? 100
          : foodUrgent && def.isAgricultural
            ? 140
            : totalAcademy === 0 && bid === 'academy'
              ? 120
              : 320;
      if (nation.gold >= project.gold + bReserve && nation.industry >= project.industry) {
        if (cb.startConstruction(city.id, bid)) {
          started++;
          if (city.buildings.includes(bid)) break;
          if (bid === 'cavalry_academy') totalCavAcad++;
          if (bid === 'logistics_center') totalLogistics++;
          if (bid === 'war_academy') totalWarAcad++;
          if (bid === 'barracks') totalBarracks++;
          if (bid === 'academy') totalAcademy++;
          if (bid === 'farm' || bid === 'advanced_farm') totalFarms++;
          if (bid === 'granary' || bid === 'central_warehouse') totalGranaries++;
          break;
        }
      }
    }
  }
}

function assignBestAvailableGeneral(
  state: GameState,
  nationId: string,
  myUnits: Unit[],
  assignedGeneralIds: Set<string>,
  cb: EconomyAICallbacks
): void {
  const nation = state.nations[nationId];
  const gens = getNationGenerals(nationId,state);


  const freeUnits = myUnits.filter(
    (u) => state.units[u.id] && !u.generalId && !u.isHomelandMilitia && u.routedTurns === 0 && UNIT_TYPES[u.typeId]?.unitClass !== 'depot'
  );
  if (freeUnits.length === 0) return;

  const free=gens.filter(g=>{
    const rt=nation.generalStates?.[g.id];
    return !assignedGeneralIds.has(g.id) && !rt?.fallen && (rt?.availableTurn??0)<=state.turn &&
      (rt?.unassignedTurn??-2)+2<=state.turn && rt?.lastAssignedTurn!==state.turn;
  });
  if (free.filter(g=>!g.isGenerated).length<=1 && !free.some(g=>g.isGenerated) && nation.gold>=240 && cb.recruitOfficer) {
    const strong=freeUnits.filter(u=>state.units[u.id] && !u.upgradingTo && !u.embarked && u.hp>=u.maxHp*.75 && u.supplyStatus!=='red')
      .sort((a,b)=>UNIT_TYPES[b.typeId].attack*b.hp-UNIT_TYPES[a.typeId].attack*a.hp)[0];
    if(strong){
      const cls=UNIT_TYPES[strong.typeId].unitClass;
      const gid=cb.recruitOfficer(cls==='skirmisher'||cls==='depot'?'infantry':cls);
      if(gid && cb.assignGeneral(strong.id,gid))return;
    }
  }
  for (const gen of free) {

    const alreadyHired = (nation.hiredGenerals ?? []).includes(gen.id);
    const genReserve = state.scenarioScale === 'short' ? 60 : 180;
    if (!alreadyHired && nation.gold < gen.goldCost + genReserve) continue;

    // Generalin yıldızlarına en uygun birliği bul
    let bestUnit: Unit | null = null;
    let bestScore = -1;
    for (const u of freeUnits) {
      const def = UNIT_TYPES[u.typeId];
      if (!def) continue;
      const rating = getGeneralBranchRating(gen, def.unitClass);
      const score = rating * 25 + def.tier * 12 + (u.hp / Math.max(1, u.maxHp)) * 15 + u.xp * 0.1;
      if (score > bestScore) {
        bestScore = score;
        bestUnit = u;
      }
    }

    if (bestUnit && bestScore >= 40) {
      if (cb.assignGeneral(bestUnit.id, gen.id)) return; // Tur başına en fazla 1 atama
    }
  }
}

function manageArtilleryFacilities(
  state: GameState,
  nationId: string,
  myCities: City[],
  artCount: number,
  maxUnits: number,
  bankruptcy: number,
  summary: ReturnType<typeof previewNationEconomy>,
  cb: EconomyAICallbacks,
  frontlineCount:number, front: Array<{coord:HexCoord}> | null
): void {
  const nation = state.nations[nationId];
  const myFacilities = Object.values(state.facilities ?? {}).filter((f) => f.nationId === nationId);

  // 1) Hiç Topçu Tesisi yoksa (veya büyük imparatorlukta < 2 ise) yeni kur
  const desiredFacilities = myCities.length >= 9 ? 2 : 1;
  if (bankruptcy === 0 && myFacilities.length < desiredFacilities && nation.gold >= 270 && nation.industry >= 40) {
    const foreignCities = Object.values(state.cities).filter((c) => c.nationId !== nationId);
    const frontDist = (city: City) =>
      foreignCities.length ? Math.min(...foreignCities.map((f) => hexDistance(f.coord, city.coord))) : 0;
    // Başkenti uzak ülkelerde (ör. Rusya) tophaneyi sınır şehirlerinin yakınına kur!
    const anchors = [...myCities].sort((a, b) => frontDist(a) - frontDist(b) || b.level - a.level);
    outer: for (const city of anchors) {
      for (const n of hexNeighbors(city.coord)) {
        if (canBuildArtilleryFacilityAt(state, nationId, n).ok) {
          if (cb.buildArtilleryFacility(n)) break outer;
        }
      }
    }
  }

  // 2) Mevcut tesisleri teknoloji açıldıkça yükselt (Sv.1 -> Sv.4 — yüksek öncelik!)
  if (bankruptcy === 0) {
    for (const fac of myFacilities) {
      const upg = canUpgradeArtilleryFacility(state, fac);
      if (upg.ok && nation.gold >= (upg.goldCost ?? 0) + 90 && nation.industry >= (upg.industryCost ?? 0) + 10) {
        if (cb.upgradeArtilleryFacility(fac.id)) break;
      }
    }
  }

  // 3) Kuyruğa topçu ekle
  const desiredArt = Math.min(Math.floor(frontlineCount/2),Math.max(2,Math.floor(maxUnits*.22)));
  artCount+=myFacilities.reduce((total,f)=>total+f.queue.length,0);
  if (bankruptcy < 2 && artCount < desiredArt && summary.upkeep < summary.goldIncome * 0.66) {
    const artPriority = ['ot_imperial_artillery', 'steel_artillery', 'rifled_artillery', 'field_artillery', 'light_artillery'];
    for (const fac of myFacilities) {
      if (artCount>=desiredArt || frontlineCount<Math.max(4,artCount*2)) break;
      if (front && !front.some(t=>hexDistance(fac.coord,t.coord)<=18)) continue;
      if (fac.construction || fac.queue.length > 0 || fac.hp <= 0) continue;
      for (const tid of artPriority) {
        if (!UNIT_TYPES[tid]) continue;
        if (!canQueueArtilleryAtFacility(state, fac, tid).ok) continue;
        const cost = getEffectiveUnitCost(state, nationId, tid, null);
        if (nation.gold >= cost.gold + 70 && nation.industry >= cost.industry) {
          if (cb.queueArtillery(fac.id, tid)) { artCount++; break; }
        }
      }
    }
  }
}

function manageShipyardsAndNavy(
  state: GameState,
  nationId: string,
  myCities: City[],
  navCount: number,
  bankruptcy: number,
  summary: ReturnType<typeof previewNationEconomy>,
  cb: EconomyAICallbacks
): void {
  const ports = myCities.filter((c) => c.isPort);
  if (ports.length === 0) return;

  const nation = state.nations[nationId];
  const isMaritime = MARITIME_NATIONS.has(nationId);
  const richMaritime = isMaritime && nation.gold >= 1500;
  const desiredNavy =
    nationId === 'britain'
      ? (nation.gold >= 3000 ? 11 : 9)
      : isMaritime
        ? (nation.gold >= 3000 ? 6 : nation.gold >= 1500 ? 5 : 3)
        : 1;

  // 1) Tersane kur / mevcut tersaneleri Sv.2-4'e yükselt (Denizci devletlerde yüksek öncelik!)
  let savingForShipyardUpgrade = false;
  if (bankruptcy === 0) {
    const maxShipyards = nationId === 'britain' ? 4 : isMaritime ? 2 : 1;
    const currentShipyards = ports.filter((p) => (p.shipyardLevel ?? 0) > 0 || p.shipyardConstruction).length;
    const sortedPorts = [...ports].sort((a, b) => (b.shipyardLevel ?? 0) * 10 - (a.shipyardLevel ?? 0) * 10 + (b.level - a.level));
    for (const port of sortedPorts) {
      if ((port.shipyardLevel ?? 0) === 0 && currentShipyards >= maxShipyards) continue;
      const upg = canUpgradeShipyard(state, port);
      if (!upg.ok) continue;
      const reserve = nationId === 'britain' ? 40 : isMaritime ? 90 : 160;
      if (nation.gold >= (upg.goldCost ?? 0) + reserve && nation.industry >= (upg.industryCost ?? 0) + 10) {
        if (cb.upgradeShipyard(port.id)) break;
      } else if ((port.shipyardLevel ?? 0) >= 1 && isMaritime && nation.industry >= (upg.industryCost ?? 0) + 10) {
        // Üst kademe tersane teknolojisi açıldıysa, yeni Sv.1 gemi basmak yerine önce tersaneyi yükselt!
        savingForShipyardUpgrade = true;
      }
    }
  }

  // 2) Gemi kuyruğu (Denizci devletler ve Britanya filo kurabilmeli; zengin denizci devletler hızla donanma basar!)
  if (
    bankruptcy < 2 &&
    navCount < desiredNavy &&
    summary.netGold > 10 &&
    summary.upkeep < summary.goldIncome * 0.72 &&
    (!savingForShipyardUpgrade || navCount < 3 || richMaritime)
  ) {
    const shipPriority = [
      'uk_royal_ironclad',
      'ironclad',
      'armored_cruiser',
      'steam_battleship',
      'steam_frigate',
      'grand_ship_of_line',
      'frigate',
      'ship_of_the_line',
      'corvette',
    ];
    const goldReserve = nationId === 'britain' ? 20 : isMaritime ? 35 : 70;
    let queued = 0;
    const maxQueuePerTurn = richMaritime ? 2 : 1;
    for (const port of ports) {
      if (queued >= maxQueuePerTurn || navCount + queued >= desiredNavy) break;
      if ((port.shipyardLevel ?? 0) < 1 || (port.navalQueue?.length ?? 0) > 0) continue;
      for (const tid of shipPriority) {
        if (!UNIT_TYPES[tid]) continue;
        if (!canQueueNavalAtCity(state, port, tid).ok) continue;
        const cost = getEffectiveUnitCost(state, nationId, tid, port);
        if (nation.gold >= cost.gold + goldReserve && nation.industry >= cost.industry) {
          if (cb.queueNavalUnit(port.id, tid)) {
            queued++;
            break;
          }
        }
      }
    }
  }
}

function recruitBalancedLandForces(
  state: GameState,
  nationId: string,
  myCities: City[],
  counts: { crisis:boolean; netGold:number; atWar:boolean; infCount: number; skirCount: number; cavCount: number; depotCount: number; landCount: number; maxLand: number; threatened:Set<string>; regularLimit:number; cityUpgradeSavings?: number },
  cb: EconomyAICallbacks
): number {
  const nation = state.nations[nationId];
  const nationalElites = Object.values(UNIT_TYPES)
    .filter((u) => u.nationId === nationId && u.unitClass !== 'artillery' && u.unitClass !== 'naval')
    .sort((a, b) => b.tier - a.tier)
    .map((u) => u.id);

  const infPool = [...nationalElites.filter((id) => UNIT_TYPES[id].unitClass === 'infantry'), 'guard_infantry', 'rifled_infantry', 'trained_infantry', 'line_infantry'];
  const skirPool = [...nationalElites.filter((id) => UNIT_TYPES[id].unitClass === 'skirmisher'), 'elite_jaeger', 'sharpshooter', 'trained_marksman', 'skirmisher'];
  const cavPool = [
    ...nationalElites.filter((id) => UNIT_TYPES[id].unitClass === 'cavalry'),
    'imperial_cavalry',
    'cuirassier',
    'armored_cavalry',
    'heavy_cavalry',
    'elite_cavalry',
    'lancer',
    'hussar',
    'light_cavalry',
  ];
  const supplyPool = ['advanced_logistics', 'supply_depot', 'supply_wagon'];
  const militiaPool = ['national_guard', 'trained_militia', 'militia'];

  // Tercih sırası: eksik sınıfları tamamla (V14: savaşta da cephe ikmal birliği üretilebilir)
  const order: string[] = [];
  const cavTarget=Math.max(2,Math.floor(counts.landCount*.28));
  const depotTarget = counts.landCount >= 14 ? 2 : counts.landCount >= 6 && myCities.length >= 3 ? 1 : 0;
  if (!counts.crisis && counts.infCount >= 4 && counts.depotCount < depotTarget) order.push(...supplyPool);
  if (counts.skirCount < Math.max(1, Math.floor(counts.landCount * 0.15))) order.push(...skirPool);
  order.push(...infPool, ...cavPool, ...skirPool, ...militiaPool);

  let recruited = 0;
  let ordinary = 0;

  const scarce = counts.threatened.size >= 2 && nation.gold < counts.threatened.size * 125;
  const urgent = myCities.filter(c=>counts.threatened.has(c.id));
  const normal = myCities.filter(c=>!counts.threatened.has(c.id));
  // myCities zaten (tehdit altındaki şehirler → cepheye/sınıra en yakın şehirler) sırasında gelir; bu sırayı koru!
  // Academies get first choice only after threatened cities.
  const academies=normal.filter(c=>c.buildings.includes('cavalry_academy'));
  const bought=new Set<string>();
  const maxOrdinaryPerTurn = counts.atWar ? (nation.gold >= 3000 ? 4 : nation.gold >= 1500 ? 3 : 2) : 2;
  for (const [city,cavalryOnly] of [...urgent.map(c=>[c,false] as const),...academies.map(c=>[c,true] as const),...normal.map(c=>[c,false] as const)]) {
    if (bought.has(city.id) || (cavalryOnly && counts.cavCount>=cavTarget))continue;
    if (ordinary >= maxOrdinaryPerTurn || counts.landCount + recruited >= counts.maxLand) break;
    if (getUnitAt(state, city.coord)) continue;

    const defending=counts.threatened.has(city.id);
    if(!defending && counts.landCount+recruited>=counts.regularLimit)continue;
    const choices=counts.crisis ? ['militia'] : cavalryOnly?cavPool:defending?[...infPool,...skirPool,...militiaPool]:order;
    if (defending && scarce) {
      choices.sort((a,b)=>getEffectiveUnitCost(state,nationId,a,city).gold-getEffectiveUnitCost(state,nationId,b,city).gold);
    }
    for (const tid of choices) {
      if (!UNIT_TYPES[tid]) continue;
      if (!canRecruitLandUnitAtCity(state, city, tid).ok) continue;
      const cost = getEffectiveUnitCost(state, nationId, tid, city);
      const nextNet = counts.netGold - getUnitGoldUpkeep(state, nationId, tid);
      if (!defending && nextNet<0) continue;
      // A city under siege may spend its buffer, but must cover next turn's shortfall.
      if (defending && nextNet<0 && (tid!=='militia' || nation.gold-cost.gold < -nextNet)) continue;
      const baseBuf = defending ? 0 : counts.atWar ? 50 : counts.landCount>=6 ? 180 : 40;
      const minBuf = defending ? 0 : !counts.atWar && counts.landCount >= 7 && (counts.cityUpgradeSavings ?? 0) > 0
        ? Math.max(baseBuf, counts.cityUpgradeSavings!)
        : baseBuf;
      if (nation.gold >= cost.gold + minBuf) {
        if (cb.recruitUnit(city.id, tid)) {
          recruited++;
          if (!defending) ordinary++;
          bought.add(city.id);
          if (cavPool.includes(tid)) counts.cavCount++;
          // Fill a missing support role once, then buy a combat unit.
          if (supplyPool.includes(tid)) order.splice(0,supplyPool.length);
          break;
        }
      }
    }
  }
  return recruited;
}

export function reserveLimit(cities: number) { return Math.min(8, Math.max(3, cities)); }
