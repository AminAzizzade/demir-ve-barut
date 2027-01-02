import {foodDiscount,moraleLoss} from './nationalPowers.js';
import { provisions } from './militaryTech.js';
import { buildingLevel, buildingYield } from './buildingLevels.js';
import { City, GameState, UnitTypeDef } from '../types.js';
import { UNIT_TYPES } from '../../data/units.js';
import { NATIONS } from '../../data/nations.js';
import { FOOD_V5, getNationalDoctrineDef } from '../../data/balanceV5.js';
import { hexKey } from '../hex/coords.js';
import { hasAnyTech } from './tech.js';
import { areAtWar, getRelation } from './diplomacy.js';
import { isPortBlockaded, getSatisfactionEfficiency } from './economy.js';

export interface HungerModifiers {
  hunger: number;
  stageLabel: string;
  stageKey: 'normal' | 'mild' | 'moderate' | 'severe' | 'critical';
  attackFactor: number;
  defenseFactor: number;
  reinforcementFactor: number;
}

export interface NationFoodReport {
  production: number;
  winterProduction: number;
  consumption: number;
  importAmount: number;
  exportAmount: number;
  netFood: number;
  stock: number;
  storageCapacity: number;
  runwayTurns: number | null; // null = sürdürülebilir (net >= 0)
  breakdown: Record<string, number>;
  hunger: HungerModifiers;
}

/** Birlik türüne göre tur başı erzak tüketimini döndürür (§1.2) */
export function activeUnitFood(def: UnitTypeDef, nationId: string, state?: GameState): number {
  return getUnitFoodUpkeep(def) * (1 - foodDiscount(nationId,state));
}

export function getUnitFoodUpkeep(def: UnitTypeDef | undefined): number {
  if (!def) return 0;
  if (def.isHomelandMilitia) return 0;
  if (def.foodUpkeep !== undefined) return def.foodUpkeep;
  if (def.unitClass === 'depot') return 1;
  if (def.unitClass === 'naval') {
    if (def.tier >= 4 && (def.id.includes('ironclad') || def.id.includes('battleship'))) return 5;
    if (def.id.includes('ship_of') || def.id.includes('battleship') || def.id.includes('ironclad')) return 4;
    return 2;
  }
  if (def.unitClass === 'artillery') return def.tier >= 4 ? 4 : 3;
  if (def.unitClass === 'cavalry') return def.isHeavy ? 4 : 3;
  if (def.unitClass === 'skirmisher') return 2;
  if (def.id.includes('militia')) return 1;
  return def.tier >= 4 ? 3 : 2;
}

/** Yeni birlik üretilirken alınan 2 turluk başlangıç erzak eğitim bedeli (§1.2) */
export function getUnitRecruitFoodCost(def: UnitTypeDef | undefined): number {
  return getUnitFoodUpkeep(def) * FOOD_V5.recruitFoodCostMultiplier;
}

/** Açlık (0..100) değerinden kademeli muharebe ve takviye çarpanlarını hesaplar (§2.1) */
export function getHungerModifiers(hungerRaw = 0): HungerModifiers {
  const hunger = Math.max(0, Math.min(100, Math.round(hungerRaw)));
  let stageKey: HungerModifiers['stageKey'] = 'normal';
  let stageLabel = 'Normal';
  if (hunger >= 75) {
    stageKey = 'critical';
    stageLabel = 'Kritik Açlık';
  } else if (hunger >= 50) {
    stageKey = 'severe';
    stageLabel = 'Ağır Açlık';
  } else if (hunger >= 25) {
    stageKey = 'moderate';
    stageLabel = 'Açlık';
  } else if (hunger >= 5) {
    stageKey = 'mild';
    stageLabel = 'Hafif Açlık';
  }
  return {
    hunger,
    stageLabel,
    stageKey,
    attackFactor: Number((1 - hunger * 0.004).toFixed(3)),
    defenseFactor: Number((1 - hunger * 0.002).toFixed(3)),
    reinforcementFactor: Number(Math.max(0, 1 - hunger * 0.01).toFixed(3)),
  };
}

/** Şehrin net tarımsal erzak üretimini hesaplar (§1.1) */
export function calculateCityFoodOutput(state: GameState, city: City): number {
  let base = FOOD_V5.perCityProduction + city.level * FOOD_V5.perCityLevelProduction;

  // Gelişmiş Çiftlik, normal Çiftliğin yerini alır — çift sayım asla oluşmaz! (§3)
  if (city.buildings.includes('advanced_farm')) {
    base += buildingYield('advanced_farm', buildingLevel(city, 'advanced_farm')).food;
  } else if (city.buildings.includes('farm')) {
    base += buildingYield('farm', buildingLevel(city, 'farm')).food;
  }

  // Verimli ova bonusu
  const tile = state.tiles[hexKey(city.coord)];
  if (tile?.terrain === 'plains') {
    base += 0.5;
  }

  // Şehir bazlı tarımsal çarpanlar
  let cityMult = 1.0;
  if (city.buildings.includes('irrigation')) cityMult += buildingYield('irrigation', buildingLevel(city, 'irrigation')).foodPercent / 100;
  if (city.buildings.includes('food_processing')) cityMult += buildingYield('food_processing', buildingLevel(city, 'food_processing')).foodPercent / 100;
  if (city.specialization === 'agriculture_hub') cityMult += FOOD_V5.agricultureHubFoodMult;

  // Nüfus katkısı (azalan getirili hafif artış — enflasyon yapmaz)
  const pop = city.population ?? 40000;
  const popMult = 0.85 + Math.min(0.45, Math.pow(pop / 50000, 0.3) * 0.18);

  // İşgal, abluka ve memnuniyet
  const occMult = city.occupationTurns > 0 ? 0.55 : 1.0;
  const blockadeMult = isPortBlockaded(state, city) ? 0.85 : 1.0;
  const satMult = getSatisfactionEfficiency(city.satisfaction);

  return Math.max(0, base * cityMult * popMult * occMult * blockadeMult * satMult);
}

/** Ülkenin toplam erzak depolama kapasitesini hesaplar (§2.3) */
export function computeFoodStorageCapacity(state: GameState, nationId: string): number {
  const myCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  if (myCities.length === 0) return 0;

  let cap = FOOD_V5.storageBase + myCities.length * FOOD_V5.storagePerCity;
  for (const c of myCities) {
    // Merkezî Erzak Deposu, Tahıl Ambarının yerini alır (çift sayım yok)
    let cityCap = 0;
    if (c.buildings.includes('central_warehouse')) cityCap += buildingYield('central_warehouse', buildingLevel(c, 'central_warehouse')).storage;
    else if (c.buildings.includes('granary')) cityCap += buildingYield('granary', buildingLevel(c, 'granary')).storage;
    if (c.specialization === 'agriculture_hub') {
      cityCap = Math.round((cityCap + FOOD_V5.storagePerCity) * (1 + FOOD_V5.agricultureHubStorageMult)) - FOOD_V5.storagePerCity;
    }
    cap += Math.max(0, cityCap);
  }

  if (hasAnyTech(state, nationId, ['agri_grain_storage'])) cap = Math.round(cap * 1.2);
  if (hasAnyTech(state, nationId, ['agri_food_preservation'])) cap = Math.round(cap * 1.2);
  if (state.nations[nationId]?.completedProjects?.includes('national_agriculture_reform')) {
    cap += 150;
  }
  return Math.max(40, cap) + provisions(state,nationId).storage;
}

/** Bir devletin eksiksiz erzak üretim, tüketim, ithalat/ihracat ve açlık özetini hesaplar (§1–§2) */
export function computeNationFoodReport(state: GameState, nationId: string): NationFoodReport {
  const nation = state.nations[nationId];
  const myCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  const alive = myCities.length > 0;

  let rawProd = alive ? FOOD_V5.stateBaseProduction : 0;
  for (const c of myCities) {
    rawProd += calculateCityFoodOutput(state, c);
  }
  // Britanya Deniz İmparatorluğu İkmali: Ablukada olmayan limanlar üzerinden Atlantik/sömürge erzak desteği!
  if (alive && nationId === 'britain') {
    const openPorts = myCities.filter((c) => c.isPort && !isPortBlockaded(state, c)).length;
    if (openPorts >= 2) {
      rawProd += Math.min(4, openPorts) * 4; // En fazla +16 erzak/tur (limanlar ablukaya alınırsa kesilir)
    }
  }

  // Ulusal tarım teknolojileri, doktrin ve büyük projeler
  let natFoodMult = 1.0;
  if (hasAnyTech(state, nationId, ['agri_modern_farming'])) natFoodMult += 0.12;
  if (hasAnyTech(state, nationId, ['agri_irrigation'])) natFoodMult += 0.1;
  if (hasAnyTech(state, nationId, ['agri_machinery'])) natFoodMult += 0.18;
  if (hasAnyTech(state, nationId, ['agri_industrial_food'])) natFoodMult += 0.25;
  if (nation?.completedProjects?.includes('national_agriculture_reform')) natFoodMult += 0.25;
  const doc = getNationalDoctrineDef(nation?.selectedDoctrineId);
  if (doc?.effects.foodMult) natFoodMult += doc.effects.foodMult;

  const seasonMult = FOOD_V5.seasonMultiplier[state.season] ?? 1.0;
  const production = alive ? Math.max(1, Math.round(rawProd * natFoodMult * seasonMult)) : 0;

  // Tüketim (aktif birlikler + %20 tüketimli yedek ordu; Vatan Savunması milisleri 0!)
  const breakdown: Record<string, number> = {
    Piyade: 0,
    Avcı: 0,
    Süvari: 0,
    Topçu: 0,
    Donanma: 0,
    İkmal: 0,
    Yedek: 0,
  };
  let consumption = 0;
  for (const u of Object.values(state.units)) {
    if (u.nationId !== nationId) continue;
    if (u.isHomelandMilitia) continue;
    const def = UNIT_TYPES[u.typeId];
    const cost = activeUnitFood(def, nationId,state);
    consumption += cost;
    const cls = def?.unitClass;
    if (cls === 'infantry') breakdown.Piyade += cost;
    else if (cls === 'skirmisher') breakdown.Avcı += cost;
    else if (cls === 'cavalry') breakdown.Süvari += cost;
    else if (cls === 'artillery') breakdown.Topçu += cost;
    else if (cls === 'naval') breakdown.Donanma += cost;
    else if (cls === 'depot') breakdown.İkmal += cost;
  }

  let reserveFood = 0;
  for (const r of nation?.reserves ?? []) {
    const def = UNIT_TYPES[r.typeId];
    reserveFood += getUnitFoodUpkeep(def) * FOOD_V5.reserveFoodUpkeepRatio;
  }
  const reserveFoodRounded = Math.round(reserveFood);
  breakdown.Yedek = reserveFoodRounded;
  consumption += reserveFoodRounded;
  const saved = Math.min(consumption, provisions(state,nationId).saving);
  if(saved) breakdown['Tayın tasarrufu'] = -saved;
  consumption -= saved;

  // Aktif erzak anlaşmaları (ithalat / ihracat)
  let importAmount = 0;
  let exportAmount = 0;
  for (const pact of nation?.foodPacts ?? []) {
    if (pact.turnsRemaining <= 0) continue;
    if (areAtWar(state, nationId, pact.partnerId)) continue;
    if (pact.direction === 'import') importAmount += pact.amountPerTurn;
    else exportAmount += pact.amountPerTurn;
  }

  const netFood = production + importAmount - exportAmount - consumption;
  const stock = Math.max(0, Math.round(nation?.food ?? 0));
  const storageCapacity = computeFoodStorageCapacity(state, nationId);
  const runwayTurns = netFood >= 0 ? null : stock > 0 ? Math.ceil(stock / Math.abs(netFood)) : 0;

  return {
    production,
    winterProduction: alive ? Math.max(1, Math.round(rawProd * natFoodMult * FOOD_V5.seasonMultiplier.winter)) : 0,
    consumption,
    importAmount,
    exportAmount,
    netFood,
    stock,
    storageCapacity,
    runwayTurns,
    breakdown,
    hunger: getHungerModifiers(nation?.hunger ?? 0),
  };
}

/**
 * Tur başı Erzak ve Kademeli Açlık güncellemesi (§2.1–§2.3):
 * - Pozitif net erzakta stok kapasiteye kadar birikir (kapasite fazlası asla aniden silinmez!).
 * - Negatif net erzakta ÖNCE ambardaki stok tüketilir; stok son tayını tam karşılıyorsa ceza YOKTUR!
 * - Stok tükendikten sonra karşılanamayan orana göre yumuşak açlık (0..100) başlar.
 * - Uzun süreli kritik açlıkta kademeli moral/savaş desteği kaybı ve sınırlı yıpranma uygulanır.
 */
export function processTurnStartFood(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  const nation = state.nations[nationId];
  if (!nation) return logs;

  // Tur içi ticaret arbitraj sayaçlarını sıfırla
  nation.foodBoughtThisTurn = 0;
  nation.foodSoldThisTurn = 0;

  const hasCity = Object.values(state.cities).some((c) => c.nationId === nationId);
  if (!hasCity) {
    nation.hunger = 0;
    return logs;
  }

  // Aktif erzak ticaret paktlarını işle (savaş çıkınca iptal)
  if (nation.foodPacts && nation.foodPacts.length > 0) {
    const remaining = [];
    for (const pact of nation.foodPacts) {
      if (areAtWar(state, nationId, pact.partnerId)) continue;
      if (pact.direction === 'import') {
        const pay = Math.min(nation.gold, pact.goldPerTurn);
        nation.gold -= pay;
        if (state.nations[pact.partnerId]) state.nations[pact.partnerId].gold += pay;
      }
      pact.turnsRemaining -= 1;
      if (pact.turnsRemaining > 0) remaining.push(pact);
    }
    nation.foodPacts = remaining;
  }

  const report = computeNationFoodReport(state, nationId);
  const stockBefore = Math.max(0, nation.food ?? 0);
  const effectiveProduction = Math.max(0, report.production + report.importAmount - report.exportAmount);
  const consumption = report.consumption;

  // §2.1 Kesin açlık denklemi:
  const availableFood = stockBefore + effectiveProduction;
  const shortage = Math.max(0, consumption - availableFood);
  const deficitRatio = consumption > 0 ? shortage / consumption : 0;
  const targetHunger = Math.min(100, deficitRatio * 200);

  // Stok güncellemesi (§2.3: kapasite düşmüşse mevcut stok asla aniden silinmez; sadece fazlası yeni birikim almaz!)
  const rawNextStock = Math.max(0, availableFood - consumption);
  if (rawNextStock <= stockBefore) {
    nation.food = rawNextStock;
  } else {
    nation.food = Math.min(Math.max(stockBefore, report.storageCapacity), rawNextStock);
  }

  const prevHunger = nation.hunger ?? 0;
  let nextHunger: number;
  if (targetHunger > prevHunger) {
    nextHunger = Math.min(targetHunger, prevHunger + Math.max(6, targetHunger / 4));
  } else {
    nextHunger = Math.max(targetHunger, prevHunger - 25);
  }
  nation.hunger = Math.max(0, Math.min(100, Math.round(nextHunger)));

  if (!nation.v5Stats) {
    nation.v5Stats = {
      demobilizedCount: 0,
      reserveUsedCount: 0,
      homelandTriggeredCount: 0,
      militiaSpawnedCount: 0,
      foodCrisesCount: 0,
      foodRecoveredCount: 0,
      ambitionsCompleted: 0,
      crisesStarted: 0,
    };
  }
  if (prevHunger < 25 && nation.hunger >= 25) {
    nation.v5Stats.foodCrisesCount += 1;
    logs.push(`🌾 AÇLIK UYARISI (${NATIONS[nationId].name}): Erzak tükendi! Açlık seviyesi %${nation.hunger}.`);
  } else if (prevHunger >= 25 && nation.hunger < 10) {
    nation.v5Stats.foodRecoveredCount += 1;
    logs.push(`🌾 ${NATIONS[nationId].name} erzak krizinden toparlandı!`);
  }

  // §2.2 Kritik açlık (uzun süreliyse kademeli moral/savaş desteği düşüşü ve sınırlı yıpranma; anında imha YOK!)
  if (nation.hunger >= FOOD_V5.criticalHungerThreshold) {
    nation.criticalHungerTurns = (nation.criticalHungerTurns ?? 0) + 1;
    nation.warSupport = Math.max(10, nation.warSupport - FOOD_V5.criticalHungerWarSupportLoss);
    for (const u of Object.values(state.units)) {
      if (u.nationId !== nationId || u.isHomelandMilitia) continue;
      // Check #10: Kırmızı ikmaldeki birliğe çift yıkıcı yıpranma yığma — yalnızca daha ağır ceza öncelikli!
      if (u.supplyStatus !== 'red') {
        u.morale = Math.max(10, u.morale - moraleLoss(state,u,FOOD_V5.criticalHungerMoraleLoss));
        if (nation.criticalHungerTurns >= 3) {
          // Ordular asla açlıktan bir anda yok olmaz (en az %20 HP kalır)
          const minFloor = Math.max(10, Math.round(u.maxHp * 0.2));
          if (u.hp > minFloor) {
            u.hp = Math.max(minFloor, u.hp - FOOD_V5.criticalHungerAttritionHp);
          }
        }
      }
    }
    if (nation.criticalHungerTurns === 1 || nation.criticalHungerTurns % 3 === 0) {
      logs.push(`⚠ KRİTİK AÇLIK (${NATIONS[nationId].name}): Düzenli ordu erzak bekliyor (${nation.criticalHungerTurns}. tur)!`);
    }
  } else {
    nation.criticalHungerTurns = 0;
  }

  return logs;
}

/** Dinamik erzak piyasa fiyatı (kıtlığa göre 3..6.5 altın alım; satım fiyatı %72 makaslı — arbitraj engelli! §3.1 & Check #8) */
export function getFoodMarketPrices(state: GameState, nationId: string, partnerId?: string): { buyPrice: number; sellPrice: number } {
  const buyer = computeNationFoodReport(state, nationId);
  let scarcity = 0;
  if (buyer.stock < 30 || buyer.netFood < -15) scarcity += 1.1;
  else if (buyer.netFood < 0) scarcity += 0.5;
  if (state.season === 'winter') scarcity += 0.4;
  if (partnerId) {
    const partner = computeNationFoodReport(state, partnerId);
    if (partner.stock < 50 || partner.netFood < 0) scarcity += 0.9;
    else if (partner.stock > partner.storageCapacity * 0.7) scarcity -= 0.6;
  }
  const buyPrice = Number(
    Math.min(FOOD_V5.maxBuyPrice, Math.max(FOOD_V5.minBuyPrice, FOOD_V5.baseBuyPrice + scarcity)).toFixed(1)
  );
  const sellPrice = Math.max(2, Math.floor(buyPrice * FOOD_V5.sellSpreadRatio));
  return { buyPrice, sellPrice };
}

/** Tek seferlik erzak satın alma (aynı turda satım yapan alım-satım arbitrajı yapamaz — Check #8) */
export function buyFoodFromMarket(
  state: GameState,
  buyerId: string,
  amountRaw: number,
  partnerId?: string
): { ok: boolean; log?: string; totalGold?: number } {
  const buyer = state.nations[buyerId];
  if (!buyer) return { ok: false };
  if ((buyer.foodSoldThisTurn ?? 0) > 0) return { ok: false }; // Aynı turda satıp geri alma engeli!
  const amount = Math.max(10, Math.min(FOOD_V5.maxSingleTradeAmount, Math.round(amountRaw)));

  if (partnerId) {
    const rel = getRelation(state, buyerId, partnerId);
    if (!rel || rel.atWar) return { ok: false };
    if (state.nations[partnerId]?.embargoedNations?.includes(buyerId)) return { ok: false };
    const seller = state.nations[partnerId];
    if (!seller || (seller.food ?? 0) < amount + 20) return { ok: false };
  }

  const { buyPrice } = getFoodMarketPrices(state, buyerId, partnerId);
  const totalGold = Math.ceil(amount * buyPrice);
  if (buyer.gold < totalGold) return { ok: false };

  buyer.gold -= totalGold;
  buyer.food = Math.round((buyer.food ?? 0) + amount);
  buyer.foodBoughtThisTurn = (buyer.foodBoughtThisTurn ?? 0) + amount;

  if (partnerId && state.nations[partnerId]) {
    state.nations[partnerId].food = Math.max(0, Math.round((state.nations[partnerId].food ?? 0) - amount));
    state.nations[partnerId].gold += totalGold;
    return {
      ok: true,
      totalGold,
      log: `🌾 ${NATIONS[buyerId].name}, ${NATIONS[partnerId].name} ülkesinden ${amount} Erzak satın aldı (-${totalGold} altın).`,
    };
  }

  return {
    ok: true,
    totalGold,
    log: `🌾 ${NATIONS[buyerId].name}, uluslararası piyasadan ${amount} Erzak satın aldı (-${totalGold} altın).`,
  };
}

/** Fazla erzak satışı (düşük satım makası + aynı turda alım yaptıysa kilitli — Check #8) */
export function sellFoodToMarket(
  state: GameState,
  sellerId: string,
  amountRaw: number
): { ok: boolean; log?: string; totalGold?: number } {
  const seller = state.nations[sellerId];
  if (!seller) return { ok: false };
  if ((seller.foodBoughtThisTurn ?? 0) > 0) return { ok: false }; // Aynı turda alıp satma arbitrajı ENGELLİ!
  const amount = Math.max(10, Math.min(FOOD_V5.maxSingleTradeAmount, Math.round(amountRaw)));
  if ((seller.food ?? 0) < amount) return { ok: false };

  const { sellPrice } = getFoodMarketPrices(state, sellerId);
  const totalGold = Math.floor(amount * sellPrice);
  seller.food = Math.round((seller.food ?? 0) - amount);
  seller.gold += totalGold;
  seller.foodSoldThisTurn = (seller.foodSoldThisTurn ?? 0) + amount;
  return {
    ok: true,
    totalGold,
    log: `🌾 ${NATIONS[sellerId].name}, ${amount} Erzak ihraç etti (+${totalGold} altın).`,
  };
}

/** Müttefike / dosta ücretsiz gıda yardımı gönderir (§3.1) */
export function sendFoodAidBetween(
  state: GameState,
  senderId: string,
  targetId: string,
  amount = 30
): { ok: boolean; log?: string } {
  const sender = state.nations[senderId];
  const target = state.nations[targetId];
  const rel = getRelation(state, senderId, targetId);
  if (!sender || !target || !rel || rel.atWar) return { ok: false };
  if ((sender.food ?? 0) < amount) return { ok: false };

  sender.food = Math.round((sender.food ?? 0) - amount);
  target.food = Math.round((target.food ?? 0) + amount);
  rel.score = Math.min(100, rel.score + 8);
  rel.trust = Math.min(100, (rel.trust ?? 50) + 6);
  return {
    ok: true,
    log: `🌾 ${NATIONS[senderId].name}, ${NATIONS[targetId].name} ülkesine ${amount} Erzak yardımı gönderdi (+8 İlişki, +6 Güven)!`,
  };
}

/** Süreli Erzak Anlaşması (8 tur boyunca tur başı düzenli erzak akışı — §3.1) */
export function signFoodTradePact(
  state: GameState,
  buyerId: string,
  sellerId: string,
  amountPerTurn = 12,
  durationTurns = 8
): { ok: boolean; log?: string } {
  const buyer = state.nations[buyerId];
  const seller = state.nations[sellerId];
  const rel = getRelation(state, buyerId, sellerId);
  if (!buyer || !seller || !rel || rel.atWar) return { ok: false };
  if (seller.embargoedNations?.includes(buyerId) || buyer.embargoedNations?.includes(sellerId)) return { ok: false };

  const sellerRep = computeNationFoodReport(state, sellerId);
  if (sellerRep.netFood < amountPerTurn * 0.5 && sellerRep.stock < 80) return { ok: false };

  if (!buyer.foodPacts) buyer.foodPacts = [];
  if (!seller.foodPacts) seller.foodPacts = [];
  if (buyer.foodPacts.some((p) => p.partnerId === sellerId)) return { ok: false };

  const { buyPrice } = getFoodMarketPrices(state, buyerId, sellerId);
  const goldPerTurn = Math.ceil(amountPerTurn * buyPrice * 0.9);
  const id = `fp_${buyerId}_${sellerId}_${state.turn}`;
  buyer.foodPacts.push({ id, partnerId: sellerId, direction: 'import', amountPerTurn, goldPerTurn, turnsRemaining: durationTurns });
  seller.foodPacts.push({ id, partnerId: buyerId, direction: 'export', amountPerTurn, goldPerTurn, turnsRemaining: durationTurns });
  return {
    ok: true,
    log: `🌾 ERZAK ANLAŞMASI: ${NATIONS[buyerId].name} ← ${NATIONS[sellerId].name} (${amountPerTurn} Erzak / ${goldPerTurn} altın, ${durationTurns} tur).`,
  };
}
