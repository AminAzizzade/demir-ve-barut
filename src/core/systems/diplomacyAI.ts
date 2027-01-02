import { frontReadiness } from './frontManager.js';
import { AIPosture, GameState } from '../types.js';
import { NATIONS } from '../../data/nations.js';
import { UNIT_TYPES } from '../../data/units.js';
import { hexDistance, hexKey, hexNeighbors } from '../hex/coords.js';
import { getCityProvinceTileKeys } from './provinces.js';
import {
  areAtWar, damagedWalls, canOpenVoluntaryFront,
  canGuarantee,
  canForceUnoccupiedBorderCity,
  canVassalizeTarget,
  declareWarBetween,
  detectCasusBelli,
  evaluateCallToArms,
  evaluateDiplomaticProposal,
  evaluateUltimatum,
  executeCoalitionPeaceConference,
  getAvailablePeaceDemands,
  getBlocPower,
  getContinentalHegemon,
  getGuaranteesBy,
  getNationPower,
  getPeaceBlockedByOverlord,
  getRelation,
  getThreatToward,
  getWarScoreFor,
  isGuaranteedBy,
  callAllyToWar, enforceTradeEmbargoes,
  previewCoalitionPeaceConference,
  sendDiplomaticEnvoy,
  sendSubsidyGift,
  sendUltimatumBetween,
  sharesLandBorder,
  signNonAggressionPact,
  signPeaceTreaty,
  toggleGuaranteeBetween,
  toggleTradePactBetween,
} from './diplomacy.js';
import { computeNationGrandStrategy } from './grandStrategy.js';
import { refreshNationAIPlan } from './aiPlans.js';
import { canReceiveOffer, deliverOffer, humanIds, isHuman } from './players.js';
import {
  canInitiateCrisis,
  evaluateAmbitionWarModifier,
  initiateDiplomaticCrisis,
  refreshNationalAmbitions,
  toggleEmbargoBetween,
} from './nationalAmbitions.js';

export interface DiplomacyAICallbacks {
  addLog: (msg: string) => void;
}

function countActiveWars(state: GameState, nationId: string): number {
  let count = 0;
  for (const other of state.turnOrder) {
    if (other !== nationId && areAtWar(state, nationId, other)) count++;
  }
  return count;
}

export function getArmyIntegrity(state: GameState, nationId: string): number {
  const myUnits = Object.values(state.units).filter((u) => u.nationId === nationId);
  if (myUnits.length === 0) return 0;
  const sum = myUnits.reduce((acc, u) => acc + u.hp / u.maxHp, 0);
  return sum / myUnits.length;
}

function getAvgSatisfaction(state: GameState, nationId: string): number {
  const cities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  if (cities.length === 0) return 0;
  return cities.reduce((acc, c) => acc + c.satisfaction, 0) / cities.length;
}

/**
 * Gerçek Sınır Yığınağı Kontrolü:
 * Saldırganın hedef ülkenin şehirlerine <= maxDist hex mesafede kaç aktif kara birliği var?
 * Sınırda gerçek ordu yoksa sahte "sınırlarınıza ordu yığdı" ültimatomu gönderilmez!
 */
export function countUnitsNearTargetBorder(
  state: GameState,
  attackerId: string,
  targetId: string,
  maxDist = 6
): number {
  const targetCities = Object.values(state.cities).filter((c) => c.nationId === targetId);
  if (targetCities.length === 0) return 0;
  let near = 0;
  for (const u of Object.values(state.units)) {
    if (u.nationId !== attackerId || u.routedTurns > 0) continue;
    const cls = UNIT_TYPES[u.typeId]?.unitClass;
    if (cls === 'naval' || cls === 'depot') continue;
    if (targetCities.some((tc) => hexDistance(u.coord, tc.coord) <= maxDist)) {
      near++;
    }
  }
  return near;
}

/**
 * Aşama 1 — İç Durum Teşhisi:
 * Devletin hazine, ordu yıpranması, savaş sayısı ve tehdit algısına göre stratejik duruşunu belirler.
 */
export function assessNationPosture(state: GameState, nationId: string): AIPosture {
  const nation = state.nations[nationId];
  const doc = NATIONS[nationId]?.doctrine;
  const activeWars = countActiveWars(state, nationId);
  const integrity = getArmyIntegrity(state, nationId);
  const avgSat = getAvgSatisfaction(state, nationId);

  let maxThreat = 0;
  for (const other of state.turnOrder) {
    if (other === nationId) continue;
    maxThreat = Math.max(maxThreat, getThreatToward(state, nationId, other));
  }

  const hegemon = getContinentalHegemon(state);
  if (maxThreat >= 55 || (doc?.id === 'balance_of_power' && hegemon && hegemon !== nationId)) {
    nation.aiPosture = 'coalition_alert';
    return 'coalition_alert';
  }
  if (activeWars > 0 && (integrity < 0.55 || (nation.bankruptcyTurns ?? 0) >= 2 || activeWars >= 2)) {
    nation.aiPosture = 'peace_seeking';
    return 'peace_seeking';
  }
  if (nation.gold < 110 || nation.manpower < 120 || avgSat < 48 || integrity < 0.65) {
    nation.aiPosture = 'recovery';
    return 'recovery';
  }
  nation.aiPosture = 'opportunistic';
  return 'opportunistic';
}

/**
 * Fayda-Maliyet & Caydırıcılık Tabanlı Savaş Kararı:
 * Hedefin yalnızca kendi ordusuna değil, TÜM müttefik bloğunun gücüne bakar (Caydırıcılık!).
 */
export function evaluateWarUtility(
  state: GameState,
  nationId: string,
  targetId: string
): { utility: number; reasons: string[] } {
  const rel = getRelation(state, nationId, targetId);
  if (!rel || rel.atWar || rel.truceTurns > 0 || (rel.nonAggressionTurns ?? 0) > 0 || rel.allied) {
    return { utility: -999, reasons: ['Diplomatik engel'] };
  }

  const nation = state.nations[nationId];
  const doc = NATIONS[nationId]?.doctrine;
  const targetDoc = NATIONS[targetId]?.doctrine;
  const reasons: string[] = [];
  let utility = 0;

  // 0) Doğal Müttefik Koruması & Ezeli Düşman İştahı
  const isNaturalAlly =
    doc?.naturalAllies?.includes(targetId) || targetDoc?.naturalAllies?.includes(nationId);
  const isPermanentRival =
    doc?.permanentRivals?.includes(targetId) || targetDoc?.permanentRivals?.includes(nationId);
  const holdsMyCoreEarly = Object.values(state.cities).some(
    (c) => c.nationId === targetId && c.coreNationId === nationId
  );
  if (isNaturalAlly && !holdsMyCoreEarly) {
    utility -= 120;
    reasons.push('Doğal tarihsel müttefik (-120)');
  }
  if (isPermanentRival) {
    utility += 22;
    reasons.push('Ezeli düşmanlık (+22)');
  }
  if (state.nations[targetId]?.vassalBreachAgainst === nationId) {
    utility += 45;
    reasons.push('Haraç/vasallık ihlali (+45)');
  }

  // 1) Güç Dengesi & Müttefik Caydırıcılığı
  const myBloc = getBlocPower(state, nationId);
  const targetBloc = getBlocPower(state, targetId);
  const ratio = targetBloc > 0 ? myBloc / targetBloc : 2;
  if (ratio >= 1.35) {
    utility += 34;
    reasons.push('Üstün blok gücü (+34)');
  } else if (ratio >= 1.15) {
    utility += 18;
    reasons.push('Askerî üstünlük (+18)');
  } else if (ratio < 0.95) {
    const deter = -Math.round(Math.min(75, (1.05 - ratio) * 140));
    utility += deter;
    reasons.push(`Müttefik/güç caydırıcılığı (${deter})`);
  }

  // 2) Çekirdek Toprak Geri Alma (Rövanş / Hak İddiası — kaybedilen her şehir iştahı büyütür!)
  const heldCoreCount = Object.values(state.cities).filter(
    (c) => c.nationId === targetId && c.coreNationId === nationId
  ).length;
  const holdsMyCore = heldCoreCount > 0;
  if (holdsMyCore) {
    const coreBonus = Math.min(68, 48 + (heldCoreCount - 1) * 10);
    utility += coreBonus;
    reasons.push(`Çekirdek şehir geri alma (+${coreBonus})`);
  }
  if (nation.revanchismPotential >= 35 && (holdsMyCore || doc?.historicRivals.includes(targetId))) {
    utility += 22;
    reasons.push('Rövanşizm baskısı (+22)');
  }

  // 3) Hedef Başka Cephede Meşgul (Fırsat Penceresi!)
  const targetWars = countActiveWars(state, targetId);
  if (targetWars > 0) {
    const oppBonus = doc?.id === 'opportunist_staff' ? 30 : 20;
    utility += oppBonus;
    reasons.push(`Hedef başka savaşta meşgul (+${oppBonus})`);
  }

  // 4) İlişki, Tehdit & Doktrin
  if (rel.score <= -25) {
    utility += 14;
    reasons.push('Düşmanca ilişkiler (+14)');
  } else if (rel.score >= 10) {
    utility -= 25;
    reasons.push('Barışçıl ilişkiler (-25)');
  }

  const threat = getThreatToward(state, nationId, targetId);
  if (threat >= 55) {
    utility += 28;
    reasons.push(`Yüksek tehdit algısı (+28)`);
  }

  if (doc) {
    const docMod = Math.round((doc.aggressiveness - 0.5) * 30);
    utility += docMod;
    if (doc.historicRivals.includes(targetId)) {
      utility += 8;
    }
  }

  // 5) Çok Cepheli Savaş, Arka Cephe Güvenliği (Saldırmazlık) & İç Durum Cezası
  const myWars = countActiveWars(state, nationId);
  if (myWars > 0) {
    const multiPen = doc?.id === 'straits_balance' ? -65 * myWars : -45 * myWars;
    utility += multiPen;
    reasons.push(`Çok cepheli savaş riski (${multiPen})`);
  }
  if (nation.aiPosture === 'recovery') {
    utility -= 30;
    reasons.push('Toparlanma dönemi (-30)');
  }

  // Güçlü sınır komşularıyla Saldırmazlık Paktı kontrolü: açık arka cephe risk, güvenceli arka cephe bonus!
  const myOwnPower = getNationPower(state, nationId);
  let exposedFlanks = 0;
  let securedFlanks = 0;
  for (const otherId of state.turnOrder) {
    if (otherId === nationId || otherId === targetId) continue;
    if (!sharesLandBorder(state, nationId, otherId)) continue;
    const oRel = getRelation(state, nationId, otherId);
    if (!oRel || oRel.atWar || oRel.allied) continue;
    if (state.nations[otherId]?.overlordId === nationId || nation.overlordId === otherId) continue;
    if (getNationPower(state, otherId) < myOwnPower * 0.55) continue;
    if ((oRel.nonAggressionTurns ?? 0) > 0 || oRel.truceTurns > 0) {
      securedFlanks++;
    } else if (oRel.score < 15) {
      exposedFlanks++;
    }
  }
  if (exposedFlanks > 0) {
    const flankPen = -Math.min(16, exposedFlanks * 8);
    utility += flankPen;
    reasons.push(`Açık arka cephe riski (${flankPen})`);
  }
  if (securedFlanks > 0) {
    utility += 8;
    reasons.push('Saldırmazlık ile güvenli arka cephe (+8)');
  }

  // 6) Savaş Gerekçesi (Casus Belli) maliyeti: haklı gerekçeler tercih edilir, sebepsiz saldırı temkinlidir
  const cb = detectCasusBelli(state, nationId, targetId);
  if (cb === 'unprovoked') {
    utility -= 8;
    reasons.push('Haklı savaş gerekçesi yok (-8)');
  } else if (cb === 'treaty_breach' || cb === 'trade_dispute' || cb === 'sphere_clash') {
    utility += 8;
    reasons.push(`Haklı gerekçe (${cb}) (+8)`);
  }

  // 7) V5 Millî Hedefler & Erzak Hazırlığı (Check #12: çekirdek ve tarihî rakip çifte sayılmaz!)
  const ambMod = evaluateAmbitionWarModifier(
    state,
    nationId,
    targetId,
    holdsMyCore,
    Boolean(doc?.historicRivals.includes(targetId))
  );
  if (ambMod.delta !== 0) {
    utility += ambMod.delta;
    reasons.push(...ambMod.reasons);
  }

  // A staged force reduces mobilization costs, but cannot justify attacking a friendly neighbor.
  if (!myWars && rel.score<10 && (nation.hunger??0)<25 &&
      (holdsMyCore || rel.score<0 || doc?.historicRivals.includes(targetId) || nation.ambitions?.some(a=>!a.completed&&a.targetNationId===targetId))) {
    const front=frontReadiness(state,nationId,targetId);
    if(front.ready){
      const bonus=front.nearby>front.required?18:12;
      utility+=bonus;
      reasons.push('Sınırda hazır ordu (+'+bonus+')');
    }
  }

  // V14: Büyük hazır ordu ve dolu hazineye sahip devletler uzun süre pasif beklemez, sefere yönelir
  if (!myWars && rel.score < 20 && (nation.hunger ?? 0) < 15) {
    const combatLand = Object.values(state.units).filter((u) => {
      if (u.nationId !== nationId || u.isHomelandMilitia || u.routedTurns > 0) return false;
      const cls = UNIT_TYPES[u.typeId]?.unitClass;
      return Boolean(cls && cls !== 'naval' && cls !== 'depot');
    }).length;
    if (combatLand >= 14 && nation.gold >= 1500) {
      const chestBonus = nation.gold >= 3000 ? 18 : 10;
      utility += chestBonus;
      reasons.push(`Hazır ordu & dolu hazine (+${chestBonus})`);
    }
    const idleTurns = state.turn - (nation.lastMajorActionTurn ?? 0);
    if (combatLand >= 12 && idleTurns >= 14) {
      utility += 8;
      reasons.push('Uzun barış sonrası sefer iştahı (+8)');
    }
  }
  return { utility, reasons };
}

/**
 * Savaşta olan AI'ın barışa ne kadar istekli olduğunu hesaplar (0..100).
 * Rusya (peaceReluctance 0.82) kolay pes etmez; bölgesel devletler erken masaya oturur.
 */
export function urgentPeaceFront(state:GameState,id:string) {
  const wars = state.turnOrder.filter(n=>n!==id && areAtWar(state,id,n));
  if (wars.length < 2) return;
  const cities = Object.values(state.cities);
  const lost = cities.filter(c=>(c.legalOwnerId ?? c.coreNationId)===id && wars.includes(c.nationId));
  const home = cities.filter(c=>c.nationId===id);
  const units = Object.values(state.units).filter(u=>wars.includes(u.nationId));
  if (lost.length<2 && !lost.some(c=>c.isCapital) && !home.some(c=>c.isCapital &&
      (damagedWalls(c) || units.some(u=>hexDistance(u.coord,c.coord)<=2)))) return;
  // Rank occupied cities and immediate military pressure above distant enemies.
  const danger = (n:string) => lost.filter(c=>c.nationId===n).length*100 +
    units.filter(u=>u.nationId===n && home.some(c=>hexDistance(c.coord,u.coord)<=4)).length*10
    - getWarScoreFor(state,id,n);
  return wars.sort((a,b)=>danger(b)-danger(a))[1];
}

/** V14: Devletin kara ordusu hâlâ büyük ölçüde sağlam mı? (erime / çöküş yoksa erken barış frenlenir) */
export function hasIntactArmy(state: GameState, nationId: string): boolean {
  const nation = state.nations[nationId];
  if (!nation || (nation.bankruptcyTurns ?? 0) > 0 || (nation.hunger ?? 0) >= 40) return false;
  const ownedCities = Object.values(state.cities).filter((c) => c.nationId === nationId).length;
  const combatLand = Object.values(state.units).filter((u) => {
    if (u.nationId !== nationId || u.isHomelandMilitia || u.routedTurns > 0) return false;
    const cls = UNIT_TYPES[u.typeId]?.unitClass;
    return Boolean(cls && cls !== 'naval' && cls !== 'depot');
  });
  const minHealthyForce = Math.max(3, Math.ceil(ownedCities * 0.5));
  return combatLand.length >= minHealthyForce && getArmyIntegrity(state, nationId) >= 0.72;
}

/** V14: Devletin ordusu düşman şehrinin kapısına dayanmış veya surları yıpratmış mı? */
export function hasActiveSiegeMomentum(state: GameState, nationId: string, enemyId: string): boolean {
  if (countUnitsNearTargetBorder(state, nationId, enemyId, 3) >= 2) return true;
  const enemyCities = Object.values(state.cities).filter((c) => c.nationId === enemyId);
  for (const c of enemyCities) {
    const maxF = c.fortMaxHp ?? (20 + 10 * c.level);
    const curF = c.fortHp ?? maxF;
    if (curF < maxF * 0.85) {
      const hasNearAttacker = Object.values(state.units).some((u) => {
        if (u.nationId !== nationId || u.routedTurns > 0) return false;
        const cls = UNIT_TYPES[u.typeId]?.unitClass;
        return Boolean(cls && cls !== 'depot' && hexDistance(u.coord, c.coord) <= 3);
      });
      if (hasNearAttacker) return true;
    }
  }
  return false;
}

export interface FrontlineFeasibility {
  verdict: 'can_capture' | 'contested' | 'cannot_capture';
  winChance: number; // 0..1
  targetCityId: string | null;
  localRatio: number;
  hasReachableFront: boolean;
}

/**
 * Clausewitz tarzı cephe & kuşatma yapılabilirlik değerlendirmesi:
 * AI "ordumuz düşmanı yenip hedef şehri alabilir mi, denemeye değer mi, yoksa güç yetmiyor mu?" sorusunu somut hesaplar.
 */
export function evaluateFrontlineFeasibility(
  state: GameState,
  nationId: string,
  enemyId: string
): FrontlineFeasibility {
  const nation = state.nations[nationId];
  const enemyCities = Object.values(state.cities).filter((c) => c.nationId === enemyId);
  if (!nation || enemyCities.length === 0) {
    return { verdict: 'cannot_capture', winChance: 0, targetCityId: null, localRatio: 0, hasReachableFront: false };
  }

  // Ekonomik / lojistik çöküşte taarruz sürdürülemez
  if ((nation.bankruptcyTurns ?? 0) >= 2 || (nation.hunger ?? 0) >= 40) {
    return { verdict: 'cannot_capture', winChance: 0.1, targetCityId: null, localRatio: 0.4, hasReachableFront: true };
  }

  const allUnits = Object.values(state.units);
  const myCombatLand = allUnits.filter((u) => {
    if (u.nationId !== nationId || u.isHomelandMilitia || u.routedTurns > 0) return false;
    const def = UNIT_TYPES[u.typeId];
    return Boolean(def && def.unitClass !== 'naval' && def.unitClass !== 'depot' && def.attack > 0);
  });
  const myShips = allUnits.filter((u) => u.nationId === nationId && UNIT_TYPES[u.typeId]?.unitClass === 'naval');
  const enemyShips = allUnits.filter((u) => u.nationId === enemyId && UNIT_TYPES[u.typeId]?.unitClass === 'naval');
  const enemyCombatLand = allUnits.filter((u) => {
    if (u.nationId !== enemyId || u.routedTurns > 0) return false;
    const def = UNIT_TYPES[u.typeId];
    return Boolean(def && def.unitClass !== 'naval' && def.unitClass !== 'depot');
  });

  if (myCombatLand.length < 2) {
    return { verdict: 'cannot_capture', winChance: 0.08, targetCityId: null, localRatio: 0.25, hasReachableFront: false };
  }

  const unitCombatScore = (u: GameState['units'][string]): number => {
    const def = UNIT_TYPES[u.typeId];
    if (!def) return 0;
    const hpRatio = Math.max(0.15, u.hp / Math.max(1, u.maxHp));
    const moraleRatio = Math.max(0.45, Math.min(1.15, u.morale / 90));
    const artBonus = def.unitClass === 'artillery' ? 1.25 : 1.0;
    return (def.attack + def.defense) * hpRatio * moraleRatio * artBonus;
  };

  const totalMyPow = myCombatLand.reduce((s, u) => s + unitCombatScore(u), 0);
  const totalEnPow = Math.max(20, enemyCombatLand.reduce((s, u) => s + unitCombatScore(u), 0));
  const myNavalPow = myShips.reduce((s, u) => s + unitCombatScore(u), 0);
  const enemyNavalPow = enemyShips.reduce((s, u) => s + unitCombatScore(u), 0);
  const landBorder = sharesLandBorder(state, nationId, enemyId);
  const myCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  const navalControl = Math.min(1.15, myNavalPow / Math.max(25, enemyNavalPow));
  // Deniz çıkarması için en az 2 savaş gemisi ve düşman donanmasına karşı makul deniz hakimiyeti gerekir
  const canCrossSea = myShips.length >= 2 && myNavalPow >= enemyNavalPow * 0.75 && enemyCities.some((c) => c.isPort);

  // En ulaşılabilir ve gerçekçi cephe hedef şehrini bul
  let bestTarget: (typeof enemyCities)[number] | null = null;
  let bestScore = -Infinity;
  let bestLocalRatio = 0;
  let bestIsSeaFront = false;

  for (const ec of enemyCities) {
    // Şehre yaklaşabilmiş kendi birliklerimiz (<= 7 hex)
    const nearAttackers = myCombatLand.filter((u) => hexDistance(u.coord, ec.coord) <= 7);
    const minDistFromMe = myCities.length
      ? Math.min(...myCities.map((mc) => hexDistance(mc.coord, ec.coord)))
      : 99;
    const minUnitDist = Math.min(...myCombatLand.map((u) => hexDistance(u.coord, ec.coord)));
    // Kara cephesi: doğrudan kara sınırı varsa veya düşman şehrinin gerçekten karadan dibindeysek (adanın karşısı sayılmaz)
    const isLandFront =
      (landBorder && (nearAttackers.length >= 1 || minDistFromMe <= 10 || minUnitDist <= 10)) ||
      (!ec.isPort && (nearAttackers.length >= 2 || minUnitDist <= 10));
    const isSeaFront = !isLandFront && canCrossSea && ec.isPort;
    if (!isLandFront && !isSeaFront) continue;

    // Yerel taarruz gücü: cephedeki gerçek birlikler; yoksa mesafeye göre kademeli sefer gücü
    let atkForce: number;
    if (nearAttackers.length > 0 && isLandFront) {
      atkForce = nearAttackers.reduce((sum, u) => sum + unitCombatScore(u), 0);
    } else if (isSeaFront) {
      atkForce = Math.min(totalMyPow * 0.25, myShips.length * 24) * Math.min(1, navalControl);
    } else {
      const distFactor = Math.max(0.14, 0.42 - Math.min(minDistFromMe, minUnitDist) * 0.025);
      atkForce = totalMyPow * distFactor;
    }
    const hasArtilleryNear = nearAttackers.some((u) => UNIT_TYPES[u.typeId]?.unitClass === 'artillery');

    // Yerel savunma gücü: 6 kare içindeki düşman birlikleri + şehir sur direnci + düşmanın genel ihtiyat baskısı
    const nearDefenders = enemyCombatLand.filter((u) => hexDistance(u.coord, ec.coord) <= 6);
    const defUnitsPower = nearDefenders.reduce((sum, u) => sum + unitCombatScore(u), 0);
    const maxF = ec.fortMaxHp ?? (20 + 10 * ec.level);
    const curF = ec.fortHp ?? maxF;
    const wallPower = curF * 1.15 + ec.level * 22;
    const reserveThreat = Math.min(totalEnPow * 0.22, 65);
    const totalDefPower = Math.max(45, defUnitsPower + wallPower + reserveThreat);

    const siegeMult = hasArtilleryNear ? 1.2 : 1.0;
    const wallDamagedBonus = curF < maxF * 0.55 ? 1.22 : 1.0;
    const localRatio = (atkForce * siegeMult * wallDamagedBonus) / totalDefPower;
    const proximityBonus = nearAttackers.length >= 2 && isLandFront ? 0.22 : 0;
    const score = localRatio + proximityBonus - (ec.isCapital ? 0.12 : 0);

    if (score > bestScore) {
      bestScore = score;
      bestTarget = ec;
      bestLocalRatio = localRatio;
      bestIsSeaFront = isSeaFront;
    }
  }

  if (!bestTarget) {
    return { verdict: 'cannot_capture', winChance: 0.05, targetCityId: null, localRatio: 0, hasReachableFront: false };
  }

  // Genel güç oranı ile yerel cephe oranını harmanla (deniz cephesinde kara gücü deniz hakimiyetiyle sınırlanır)
  const rawStrategicRatio = Math.min(2.2, totalMyPow / totalEnPow);
  const strategicRatio = bestIsSeaFront ? rawStrategicRatio * Math.min(1, navalControl) : rawStrategicRatio;
  const integrity = getArmyIntegrity(state, nationId);
  const integrityPenalty = integrity < 0.55 ? 0.65 : integrity < 0.68 ? 0.85 : 1.0;
  const blended = (bestLocalRatio * 0.72 + strategicRatio * 0.28) * integrityPenalty;
  const winChance = Math.max(0.05, Math.min(0.95, (blended - 0.35) / 1.15));

  let verdict: FrontlineFeasibility['verdict'];
  if (blended >= 1.12) verdict = 'can_capture';
  else if (blended >= 0.76) verdict = 'contested';
  else verdict = 'cannot_capture';

  return {
    verdict,
    winChance: Number(winChance.toFixed(2)),
    targetCityId: bestTarget.id,
    localRatio: Number(bestLocalRatio.toFixed(2)),
    hasReachableFront: true,
  };
}

export function evaluatePeaceDesire(state: GameState, nationId: string, enemyId: string): number {
  const rel = getRelation(state, nationId, enemyId);
  if (!rel || !rel.atWar) return 0;
  const nation = state.nations[nationId];
  const doc = NATIONS[nationId]?.doctrine;
  const myWarScore = getWarScoreFor(state, nationId, enemyId);
  const enemyWarScore = getWarScoreFor(state, enemyId, nationId);
  const integrity = getArmyIntegrity(state, nationId);

  let desire = 0;
  // Gerçek stratejik barış etkenleri: sırf 5-10 tur savaşmak tek başına barış sebebi OLAMAZ!
  const occupiedEnemyCities = Object.values(state.cities).filter(
    (c) => c.nationId === nationId && (c.legalOwnerId ?? c.coreNationId) === enemyId
  ).length;
  const lostMyCities = Object.values(state.cities).filter(
    (c) => c.nationId === enemyId && (c.legalOwnerId ?? c.coreNationId) === nationId
  ).length;

  // 1) Kaybeden taraf baskısı (gerçek şehir kaybı, yüksek düşman skoru, ordu erimesi, mali çöküş)
  if (lostMyCities > 0) desire += Math.min(48, lostMyCities * 22);
  if (enemyWarScore >= 20) desire += enemyWarScore * 1.15;
  if (integrity < 0.55) desire += 38;
  else if (integrity < 0.7) desire += 16;
  if ((nation.bankruptcyTurns ?? 0) >= 2 || (nation.hunger ?? 0) >= 40) desire += 28;
  if (countActiveWars(state, nationId) >= 2) desire += 25;

  // 2) Kazanan taraf hedefi: fiilen şehir fethedildiyse ve ilhak kredisi yetiyorsa fethi kalıcılaştırmak ister!
  if (occupiedEnemyCities > 0 && myWarScore >= 28) {
    desire += 48 + Math.min(24, occupiedEnemyCities * 14);
  } else if (myWarScore >= 55 && rel.warTurns >= 6) {
    desire += 32;
  }

  // 3) Cephe yapılabilirlik değerlendirmesi: "Ordumuz yenip şehir alabilir mi, denemeye değer mi?"
  const feasibility = evaluateFrontlineFeasibility(state, nationId, enemyId);
  if (occupiedEnemyCities === 0 && lostMyCities === 0 && countActiveWars(state, nationId) <= 1) {
    if (feasibility.verdict === 'can_capture' && integrity >= 0.6 && enemyWarScore < 30) {
      // Şehir düşürme şansı yüksek -> erken ganimet barışına yanaşma, şehri al!
      desire -= 36;
    } else if (feasibility.verdict === 'contested' && rel.warTurns < 14 && integrity >= 0.6 && enemyWarScore < 30) {
      // Dengeli cephe: şansını denemeye değer, hemen pes etme
      desire -= 16;
    } else if (feasibility.verdict === 'cannot_capture') {
      // Bu cephede düşmanı yenip şehir alma şansı yok -> boşuna ordu eritme, barışa yönel
      desire += feasibility.hasReachableFront ? 22 : 34;
    }
  }

  // Uzun süren gerçek yıpranmada / sonuçsuz cephede kademeli yorgunluk (sonsuz kilitli savaşları önler)
  if (rel.warTurns >= 16 && (enemyWarScore > 0 || (Math.abs(myWarScore) < 30 && occupiedEnemyCities === 0))) {
    desire += Math.min(36, (rel.warTurns - 15) * 4);
  }

  // V14: Zayıf devletler büyük güçlere karşı barışa daha istekli olur (Osmanlı-Sırbistan bağımsızlık savaşı hariç!)
  const isSerbiaIndependence = nationId === 'serbia' && enemyId === 'ottoman';
  const myCitiesCount = Object.values(state.cities).filter((c) => c.nationId === nationId).length;
  const enemyCitiesCount = Object.values(state.cities).filter((c) => c.nationId === enemyId).length;
  const myPow = getNationPower(state, nationId);
  const enemyPow = getNationPower(state, enemyId);
  const weakSide = !isSerbiaIndependence && (myPow < enemyPow * 0.45 || (myCitiesCount <= 2 && enemyCitiesCount >= 6));
  if (weakSide && myWarScore < 20) {
    desire += 28;
  }

  // V14: Ordusu hâlâ sağlam olan veya düşman şehrinin kapısına dayanmış taraf erken barışa yanaşmaz (şehir zaten fethedildiyse hariç!)
  if (
    !weakSide &&
    occupiedEnemyCities === 0 &&
    hasIntactArmy(state, nationId) &&
    enemyWarScore < 35 &&
    myWarScore < 50 &&
    countActiveWars(state, nationId) <= 1
  ) {
    desire -= 25;
  }
  if (
    !weakSide &&
    occupiedEnemyCities === 0 &&
    hasActiveSiegeMomentum(state, nationId, enemyId) &&
    enemyWarScore < 30 &&
    myWarScore < 50
  ) {
    desire -= 30;
  }

  const reluctance = doc?.peaceReluctance ?? 0.55;
  desire *= 1.25 - reluctance * 0.6;
  if (urgentPeaceFront(state,nationId)===enemyId) desire += 60;
  return Math.max(0, Math.min(100, Math.round(desire)));
}

/**
 * Katman 2 — Realpolitik Otonom Diplomasi AI:
 * 1) İç durum teşhisi (aiPosture)
 * 2) AI ↔ AI barış antlaşmaları (doktrin + savaş yorgunluğu + kredi hesabı)
 * 3) AI → Oyuncu elçi teklifleri (barış, ticaret, ittifak)
 * 4) Britanya Denge Siyaseti (hegemon düşmanlarına altın sübvansiyonu)
 * 5) Koalisyon / Ortak tehdit yakınlaşması ve İttifak Çağrısı
 * 6) Fayda-maliyet & caydırıcılık tabanlı fırsat savaşı
 */
function pickContiguousCityDemands<T extends { id: string; cost: number; cityId?: string }>(
  state: GameState,
  winnerId: string,
  cityDemands: T[],
  credit: number,
  maxCount = Infinity
): { picked: T[]; remainingCredit: number } {
  const originalLegal = new Set(
    Object.values(state.cities)
      .filter((c) => (c.legalOwnerId ?? c.coreNationId) === winnerId)
      .map((c) => c.id)
  );
  // Vasalların şehirleri de hami için bitişik cephe köprüsü sayılır (ör. Fransa'nın Ren üzerinden Magdeburg/Innsbruck ilhakı)
  const vassalLegal = Object.values(state.cities)
    .filter((c) => {
      const legal = c.legalOwnerId ?? c.coreNationId;
      return Boolean(legal && state.nations[legal]?.overlordId === winnerId);
    })
    .map((c) => c.id);
  const connected = new Set([...originalLegal, ...vassalLegal]);

  const countSharedEdges = (cityId: string, group: Set<string>): number => {
    let edges = 0;
    for (const k of getCityProvinceTileKeys(state, cityId)) {
      const t = state.tiles[k];
      if (!t) continue;
      for (const n of hexNeighbors(t.coord)) {
        const nt = state.tiles[hexKey(n)];
        if (nt && nt.terrain !== 'water' && nt.provinceCityId && group.has(nt.provinceCityId)) {
          edges++;
        }
      }
    }
    return edges;
  };

  const pool = cityDemands.filter((d) => Boolean(d.cityId));
  const picked: T[] = [];
  let left = credit;

  while (picked.length < maxCount) {
    const affordable = pool.filter((d) => d.cost <= left);
    if (!affordable.length) break;

    // Katman 1: Önce mevcut (savaş öncesi) sınıra doğrudan değen şehirleri temizce tamamla (cep/koridor bırakma)
    const frontLine = affordable.filter((d) => countSharedEdges(d.cityId!, originalLegal) > 0);
    // Katman 2: Mevcut sınır bittiyse (veya kredi yetmiyorsa) yeni bağlanan sınırdan ileriye bak
    const expandedLine = frontLine.length
      ? frontLine
      : affordable.filter((d) => countSharedEdges(d.cityId!, connected) > 0);
    // Katman 3: Kara bağlantısı hiç yoksa (Britanya gibi deniz aşırı fetihler) liman şehirlerine izin ver
    const candidates = expandedLine.length
      ? expandedLine
      : affordable.filter((d) => state.cities[d.cityId!]?.isPort);

    if (!candidates.length) break;
    candidates.sort((a, b) => {
      const ca = state.cities[a.cityId!];
      const cb = state.cities[b.cityId!];
      // Kaybedilmiş kendi anavatan şehirlerini barış masasında daima ilk sırada geri al!
      const coreA = ca?.coreNationId === winnerId ? 1 : 0;
      const coreB = cb?.coreNationId === winnerId ? 1 : 0;
      if (coreB !== coreA) return coreB - coreA;
      const ea = countSharedEdges(a.cityId!, connected);
      const eb = countSharedEdges(b.cityId!, connected);
      if (eb !== ea) return eb - ea;
      return (cb?.level ?? 1) - (ca?.level ?? 1) || a.cost - b.cost;
    });

    const best = candidates[0];
    picked.push(best);
    connected.add(best.cityId!);
    left -= best.cost;
    pool.splice(pool.indexOf(best), 1);
  }
  return { picked, remainingCredit: left };
}

export function playerPeaceOffer(state:GameState,ai:string,player=state.playerNationId):GameState['pendingOffer'] {
  const rel=getRelation(state,ai,player);
  if(!rel?.atWar)return null;
  const score=getWarScoreFor(state,ai,player);
  const playerScore=getWarScoreFor(state,player,ai);
  const victory=score>=18;
  const winner=victory?ai:player, loser=victory?player:ai;
  let credit=victory?score:playerScore;
  const demands=getAvailablePeaceDemands(state,winner,loser);
  const occupied=demands.filter(d=>d.cityId && state.cities[d.cityId].nationId===winner);
  const money=demands.filter(d=>d.kind==='loot'||d.kind==='reparations');
  if(victory)money.reverse();
  const cityPick=pickContiguousCityDemands(state,winner,occupied,credit,victory?Infinity:2);
  const chosen:typeof demands=[...cityPick.picked];
  credit=cityPick.remainingCredit;
  for(const d of money){
    if(!victory && chosen.length>=2)break;
    if(d.cost>credit)continue;
    chosen.push(d);
    credit-=d.cost;
  }
  // Do not trade an unaffordable conquest for a small payment.
  if(victory && occupied.length && !chosen.some(d=>d.cityId))return null;
  const stalemate = rel.warScore === 0 && rel.warTurns >= 20;
  if(!chosen.length && !stalemate && (victory || playerScore>=18 ||
    evaluatePeaceDesire(state,ai,player)<52 || evaluatePeaceDesire(state,player,ai)<52))return null;
  const terms=chosen.map(d=>d.cityId?state.cities[d.cityId].name+' ve eyaletinin devri':d.label.replace('(+','(')).join(', ');
  const name=NATIONS[ai].name;
  return {
    id:'offer_peace_'+ai+'_'+state.turn,fromNationId:ai,kind:'peace',peaceWinnerId:winner,
    title:'🕊 '+name+(victory?' · Zafer Barışı Teklifi':' · Barış Teklifi'),
    message: victory ? name+' şu şartları dayatıyor. '+terms+'. Kabul ederseniz bu tavizleri siz verirsiniz.'
      : terms ? name+' size şu tavizleri öneriyor. '+terms+'.'
      : 'Beyaz Barış ile işgal edilen bölgeler karşılıklı iade edilir.',
    demandIds:chosen.map(d=>d.id)
  };
}

export function selectAllyCall(state:GameState,caller:string) {
  const fronts = countActiveWars(state, caller);
  let best:{ally:string;enemy:string;priority:number}|undefined;
  for (const enemy of state.turnOrder) {
    if (enemy===caller) continue;
    const war=getRelation(state,caller,enemy);
    if (!war?.atWar || (war.warJoinKind && !['primary','ultimatum'].includes(war.warJoinKind))) continue;
    if (fronts === 1) {
      const ownPower = getNationPower(state, caller);
      const enemyPower = getNationPower(state, enemy);
      if (ownPower > 1.30 * enemyPower) continue;
      const reinforced = state.turnOrder.some(id => id !== caller && id !== enemy &&
        getRelation(state, enemy, id)?.allied && areAtWar(state, caller, id));
      if (enemyPower < 0.78 * ownPower && !reinforced) continue;
    }
    if (war.warTurns>6 && getWarScoreFor(state,caller,enemy)>=15) continue;
    for (const ally of state.turnOrder) {
      if (ally===caller || ally===enemy || !getRelation(state,caller,ally)?.allied) continue;
      const ev=evaluateCallToArms(state,caller,ally,enemy);
      if (!ev.accepted) continue;
      const priority=ev.score + (ev.isDefensive?30:0) - getWarScoreFor(state,caller,enemy);
      if (!best || priority>best.priority) best={ally,enemy,priority};
    }
  }
  return best;
}

export function runDiplomacyAI(
  state: GameState,
  nationId: string,
  cb: DiplomacyAICallbacks,
  rng: () => number = Math.random
): void {
  const nation = state.nations[nationId];
  if (!nation || !nation.isAI) return;

  const myCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  if (myCities.length === 0) return;

  const posture = assessNationPosture(state, nationId);
  computeNationGrandStrategy(state, nationId);
  const ambitions = refreshNationalAmbitions(state, nationId);
  const { plan } = refreshNationAIPlan(state, nationId, posture, evaluateWarUtility);
  const doc = NATIONS[nationId]?.doctrine;

  // 0) 1813 SAF DEĞİŞTİRME: Hamî devlet zayıflarsa himayedeki devlet bağımsızlık ilan edip kopabilir (ilk 10 tur kilitli!)
  const vassalLocked = nation.vassalizedTurn !== undefined && state.turn < nation.vassalizedTurn + 10;
  if (nation.overlordId && state.nations[nation.overlordId] && !vassalLocked) {
    const ovId = nation.overlordId;
    const ov = state.nations[ovId];
    const ovPower = getNationPower(state, ovId);
    const myPower = getNationPower(state, nationId);
    const ovLostCore = Object.values(state.cities).filter(
      (c) => c.coreNationId === ovId && c.nationId !== ovId
    ).length;

    if (ov.warSupport < 44 || ovLostCore >= 2 || ovPower < myPower * 1.45) {
      nation.overlordId = null;
      nation.vassalBreachAgainst = ovId;
      const ovRel = getRelation(state, nationId, ovId);
      if (ovRel) {
        ovRel.allied = false;
        ovRel.militaryAccess = false;
        ovRel.truceTurns = 0;
        ovRel.score = Math.max(-100, ovRel.score - 35);
      }
      cb.addLog(
        `🔥 BAĞIMSIZLIK & SAF DEĞİŞTİRME! ${NATIONS[nationId].name}, zayıflayan ${NATIONS[ovId].name} himayesinden ayrıldı — ${NATIONS[ovId].name} üzerine yürüyebilir!`
      );
      return;
    }
  }

  // 0a) KALICI RAKİPLERDE GEÇİCİ SAVAŞ İTTİFAKI ÇÖZÜLMESİ (Ortak savaş bittiyse Prusya-Britanya gibi geçici ittifaklar dağılır)
  for (const otherId of state.turnOrder) {
    if (otherId === nationId) continue;
    const rel = getRelation(state, nationId, otherId);
    if (!rel || !rel.allied || rel.atWar) continue;
    const isPermRival =
      doc?.permanentRivals?.includes(otherId) ||
      NATIONS[otherId]?.doctrine.permanentRivals?.includes(nationId);
    if (!isPermRival) continue;
    if (nation.overlordId === otherId || state.nations[otherId]?.overlordId === nationId) continue;
    const hasSharedWar = state.turnOrder.some(
      (e) => e !== nationId && e !== otherId && areAtWar(state, nationId, e) && areAtWar(state, otherId, e)
    );
    if (!hasSharedWar) {
      rel.allied = false;
      rel.militaryAccess = false;
      cb.addLog(`📜 Ortak savaş sona erdiği için ${NATIONS[nationId].name} ve ${NATIONS[otherId].name} arasındaki geçici ittifak dağıldı.`);
    }
  }

  // 0b) ORTAK KOALİSYON BARIŞ KONFERANSI: AI koalisyon lideriyse ve kesin üstünlük kurulduysa toplu barış toplar!
  if (state.coalition && state.coalition.leaderId === nationId) {
    const conf = previewCoalitionPeaceConference(state);
    if (conf?.canConvene) {
      const res = executeCoalitionPeaceConference(state, nationId);
      if (res.ok && res.log) {
        cb.addLog(res.log);
        return;
      }
    }
  }

  // 1) AI ↔ AI BARIŞ ANTLAŞMASI
  for (const otherId of state.turnOrder) {
    if (otherId === nationId || isHuman(state, otherId)) continue;
    const rel = getRelation(state, nationId, otherId);
    if (!rel || !rel.atWar) continue;
    // Vasallar hamisi savaştayken ayrı barış yapamaz; hami barışı yönetir!
    if (getPeaceBlockedByOverlord(state, nationId, otherId)) continue;

    const myDesire = evaluatePeaceDesire(state, nationId, otherId);
    const otherDesire = evaluatePeaceDesire(state, otherId, nationId);
    const myWarScore = rel.nationA===nationId?rel.warScore:-rel.warScore;

    // Gerçekçi barış tetikleyicisi: sırf 5-10 tur geçti diye barış yapılmaz; şehir fethi, ordu çöküşü, çift cephe veya gerçek uzun çıkmaz gerekir!
    const activeMomentum =
      hasActiveSiegeMomentum(state, nationId, otherId) || hasActiveSiegeMomentum(state, otherId, nationId);
    const bothIntact = hasIntactArmy(state, nationId) && hasIntactArmy(state, otherId);
    const anyOccupiedBetween = Object.values(state.cities).some(
      (c) =>
        (c.nationId === nationId && (c.legalOwnerId ?? c.coreNationId) === otherId) ||
        (c.nationId === otherId && (c.legalOwnerId ?? c.coreNationId) === nationId)
    );
    const trueStalemate =
      rel.warTurns >= 22 && !activeMomentum && !anyOccupiedBetween && Math.abs(myWarScore) <= 20;
    const minMutualTurns = anyOccupiedBetween ? 6 : bothIntact || activeMomentum ? 14 : 9;
    // Kazanan taraf henüz şehir almadıysa ve cephe değerlendirmesi "şehri alabiliriz" diyorsa sadece +120 altın için savaşı kesmez!
    const myFeas = evaluateFrontlineFeasibility(state, nationId, otherId);
    const otherFeas = evaluateFrontlineFeasibility(state, otherId, nationId);
    const winnerFeas = myWarScore >= 0 ? myFeas : otherFeas;
    // Anlamsız savaş kontrolü: iki taraf da şehir düşüremiyorsa veya 20+ turdur tek şehir el değiştirmediyse beyaz barış!
    const pointlessStalemate =
      !anyOccupiedBetween &&
      ((rel.warTurns >= 12 && myFeas.verdict === 'cannot_capture' && otherFeas.verdict === 'cannot_capture' && Math.abs(myWarScore) < 35) ||
        (rel.warTurns >= 20 && Math.abs(myWarScore) < 32 && winnerFeas.verdict !== 'can_capture') ||
        (rel.warTurns >= 28 && Math.abs(myWarScore) < 35));
    const prematureGoldPeace =
      !anyOccupiedBetween &&
      !trueStalemate &&
      !pointlessStalemate &&
      Math.abs(myWarScore) < 55 &&
      urgentPeaceFront(state, nationId) !== otherId &&
      urgentPeaceFront(state, otherId) !== nationId &&
      (winnerFeas.verdict === 'can_capture' || (winnerFeas.verdict === 'contested' && rel.warTurns < 14));
    const hopelessFront = !myFeas.hasReachableFront && !otherFeas.hasReachableFront && rel.warTurns >= 10;
    if (
      !prematureGoldPeace &&
      ((rel.warTurns >= 7 && urgentPeaceFront(state, nationId) === otherId && otherDesire >= 40) ||
        (rel.warTurns >= minMutualTurns && myDesire >= 60 && otherDesire >= 50) ||
        (rel.warTurns >= 5 && Math.abs(myWarScore) >= 55) ||
        hopelessFront ||
        pointlessStalemate ||
        trueStalemate)
    ) {
      // Bir anlamı kalmayan / çıkmaza giren savaşta bir şey istemeden Beyaz Barış imzala!
      if (myWarScore === 0 || pointlessStalemate || hopelessFront || trueStalemate) {
        const tie = signPeaceTreaty(state, nationId, otherId, [], true);
        if (tie.log) cb.addLog(tie.log);
        continue;
      }
      const winnerId = myWarScore > 0 ? nationId : otherId;
      const loserId = winnerId === nationId ? otherId : nationId;
      const budget = Math.max(0, getWarScoreFor(state, winnerId, loserId));
      // İlhak önceliği: Önce fethedilen şehirleri ilhak et, sonra himaye/tazminat/ganimet!
      const kindRank: Record<string, number> = {
        annex_city: 0,
        vassalize: 1,
        reparations: 2,
        loot: 3,
        regime_pressure: 4,
      };
      const allDemands = getAvailablePeaceDemands(state, winnerId, loserId);
      const allowUnoccupiedBorder = canForceUnoccupiedBorderCity(state, winnerId, loserId);
      const cityDemands = allDemands.filter(
        (d) =>
          d.kind === 'annex_city' &&
          (allowUnoccupiedBorder || (d.cityId && state.cities[d.cityId]?.nationId === winnerId))
      );
      const vassalDemand = allDemands.find((d) => d.kind === 'vassalize');
      const otherDemands = allDemands
        .filter((d) => d.kind !== 'annex_city' && d.kind !== 'vassalize')
        .sort((a, b) => (kindRank[a.kind] ?? 9) - (kindRank[b.kind] ?? 9));

      // Ağır mağlubiyette AI kendi mantığıyla karar verir: ya doğrudan arazi ilhakı ya da vasallık!
      // Britanya kıtada henüz üssü yoksa aldığı ilk limanı himaye yerine kalıcı üs olarak ilhak etmeyi seçer.
      const winnerDoc = NATIONS[winnerId]?.doctrine;
      const isPermRival =
        winnerDoc?.permanentRivals?.includes(loserId) ||
        NATIONS[loserId]?.doctrine.permanentRivals?.includes(winnerId);
      const loserCitiesCount = Object.values(state.cities).filter((c) => c.nationId === loserId).length;
      const winnerCitiesCount = Object.values(state.cities).filter((c) => c.nationId === winnerId).length;
      const occupiedCityDemands = cityDemands.filter(
        (d) => d.cityId && state.cities[d.cityId]?.nationId === winnerId && d.cost <= budget
      );
      const britainWantsBase = winnerId === 'britain' && winnerCitiesCount <= 9 && occupiedCityDemands.length > 0;
      // V14: İşgal edilmiş şehir varsa önce toprak ilhakı tercih edilir; himaye yalnızca hem işgal hem ordu mağlubiyeti şartı sağlanırsa seçilir
      const wantsVassal = Boolean(
        vassalDemand &&
          budget >= vassalDemand.cost &&
          !isPermRival &&
          !britainWantsBase &&
          canVassalizeTarget(state, winnerId, loserId).ok &&
          (occupiedCityDemands.length === 0 ||
            (loserCitiesCount <= 4 && occupiedCityDemands.length <= 1 && winnerDoc?.id === 'imperial_hegemon'))
      );

      let chosenIds: string[];
      let leftBudget: number;
      if (wantsVassal && vassalDemand) {
        chosenIds = [vassalDemand.id];
        leftBudget = budget - vassalDemand.cost;
      } else {
        const cityPick = pickContiguousCityDemands(state, winnerId, cityDemands, budget);
        chosenIds = cityPick.picked.map((d) => d.id);
        leftBudget = cityPick.remainingCredit;
      }
      for (const d of otherDemands) {
        if (d.cost <= leftBudget) {
          chosenIds.push(d.id);
          leftBudget -= d.cost;
        }
      }
      const res = signPeaceTreaty(state, winnerId, loserId, chosenIds, true);
      if (res.ok && res.log) {
        cb.addLog(`🕊 ${res.log}`);
      }
      return;
    }
  }

  // Only the belligerent chooses a partner, at most one per turn.
  const request=selectAllyCall(state,nationId);
  if (request && !isHuman(state,request.ally)) {
    const result=callAllyToWar(state,nationId,request.ally,request.enemy);
    if (result.log) cb.addLog(result.log);
    if (result.ok) return;
  }

  // 2) AI → OYUNCU DİPLOMATİK TEKLİFLERİ (Barış, Karşılıklı Savaşa Çağırma, İttifak, Ticaret)
  if (state.turn >= 2) for (const pId of humanIds(state)) {
    if (!canReceiveOffer(state, pId)) continue;
    const relP = getRelation(state, nationId, pId);
    if (relP) {
      // 2a) AI → OYUNCU SAVAŞA ÇAĞIRMA (Müttefik veya Oyuncunun Garanti Ettiği Devlet Saldırıya Uğradı!)
      const playerGuaranteesMe = isGuaranteedBy(state, nationId, pId);
      if (!relP.atWar && (relP.allied || playerGuaranteesMe)) {
        for (const enemyId of state.turnOrder) {
          if (enemyId === nationId || enemyId === pId) continue;
          const warRel = getRelation(state, nationId, enemyId);
          const pEnemyRel = getRelation(state, pId, enemyId);
          if (!warRel?.atWar || !pEnemyRel || pEnemyRel.atWar) continue;
          if (pEnemyRel.truceTurns > 0 || (pEnemyRel.nonAggressionTurns ?? 0) > 0) continue;

          const isDef = warRel.warInitiatorId !== nationId;
          if (relP.allied && (request?.ally!==pId || request.enemy!==enemyId)) continue;
          if (!relP.allied && !isDef) continue;
          if (isDef) {
            deliverOffer(state, pId, {
              id: `offer_cta_${nationId}_${enemyId}_${state.turn}`,
              fromNationId: nationId,
              kind: 'call_to_arms',
              targetEnemyId: enemyId,
              isDefensiveCall: true,
              isGuaranteeCall: playerGuaranteesMe && !relP.allied,
              title: playerGuaranteesMe && !relP.allied
                ? `🛡 GARANTİ SAVAŞ ÇAĞRISI: ${NATIONS[nationId].name}`
                : `📯 SAVUNMA ÇAĞRISI: ${NATIONS[nationId].name}`,
              message: `${NATIONS[enemyId].name}, ${playerGuaranteesMe && !relP.allied ? 'bağımsızlığını garanti ettiğiniz' : 'müttefikiniz'} ${NATIONS[nationId].name} topraklarına saldırdı! Yanımızda savaşa katılacak mısınız? (Reddetmek ${playerGuaranteesMe && !relP.allied ? 'garantiyi bozar ve -15 İtibar' : 'ittifakı bozar, -20 İtibar, -30 İlişki ve -25 Güven'} kaybettirir.)`,
            });
            return;
          } else if (relP.allied) {
            deliverOffer(state, pId, {
              id: `offer_cta_off_${nationId}_${enemyId}_${state.turn}`,
              fromNationId: nationId,
              kind: 'call_to_arms',
              targetEnemyId: enemyId,
              isDefensiveCall: false,
              title: `⚔ SALDIRI ÇAĞRISI: ${NATIONS[nationId].name}`,
              message: `Müttefikiniz ${NATIONS[nationId].name}, ${NATIONS[enemyId].name} üzerine başlattığı seferde desteğinizi istiyor. (Bu bir saldırı savaşıdır — reddederseniz ilişki 30, güven 25 düşer. İttifak kopabilir.)`,
            });
            return;
          }
        }
      }

      if (relP.atWar && state.turn >= 3 && !getPeaceBlockedByOverlord(state, nationId, pId)) {
        const desire = evaluatePeaceDesire(state, nationId, pId);
        const stalemate = relP.warScore === 0 && relP.warTurns >= 20;
        const myScoreP = getWarScoreFor(state, nationId, pId);
        // V14: Henüz şehir düşürmemiş ama oyuncunun şehrini alabilecek durumdaki AI, erken barış teklifi atmaz!
        const occupiedEnemyCitiesP = Object.values(state.cities).filter(
          (c) => c.nationId === nationId && (c.legalOwnerId ?? c.coreNationId) === pId
        ).length;
        const feasibilityP = evaluateFrontlineFeasibility(state, nationId, pId);
        const pressingSiege =
          occupiedEnemyCitiesP === 0 &&
          (hasActiveSiegeMomentum(state, nationId, pId) || feasibilityP.verdict === 'can_capture') &&
          hasIntactArmy(state, nationId) &&
          myScoreP < 70 &&
          countActiveWars(state, nationId) <= 1;
        if (!pressingSiege && relP.warTurns >= 4 && (desire >= 52 || stalemate) && rng() < 0.55) {
          const proposal = playerPeaceOffer(state,nationId,pId);
          if(proposal){deliverOffer(state,pId,proposal);return;}
        }
      } else if (relP.truceTurns === 0 && state.turn >= 3) {
        const allyEval = evaluateDiplomaticProposal(state, pId, nationId, 'alliance');
        if (!relP.allied && allyEval.accepted && allyEval.score >= 12 && rng() < 0.22) {
          deliverOffer(state, pId, {
            id: `offer_ally_${nationId}_${state.turn}`,
            fromNationId: nationId,
            kind: 'alliance',
            title: `⭐ ${NATIONS[nationId].name} İttifak Teklifi`,
            message: `${NATIONS[nationId].name}, ortak çıkarlar ve güvenlik gerekçesiyle Savunma İttifakı öneriyor (${allyEval.reason}).`,
          });
          return;
        }
        const tradeEval = evaluateDiplomaticProposal(state, pId, nationId, 'trade');
        if (!relP.tradePact && tradeEval.accepted && tradeEval.score >= 15 && rng() < 0.16) {
          deliverOffer(state, pId, {
            id: `offer_trade_${nationId}_${state.turn}`,
            fromNationId: nationId,
            kind: 'trade',
            title: `🤝 ${NATIONS[nationId].name} Ticaret Teklifi`,
            message: `${NATIONS[nationId].name}, karşılıklı Ticaret Anlaşması öneriyor.`,
          });
          return;
        }
      }
    }
  }

  // 3) BRİTANYA DENGE SİYASETİ: Hegemonla savaşan ülkelere altın sübvansiyonu gönderir!
  if (doc?.id === 'balance_of_power' && nation.gold >= 260) {
    const hegemon = getContinentalHegemon(state);
    if (hegemon && hegemon !== nationId) {
      for (const allyCand of state.turnOrder) {
        if (allyCand === nationId || allyCand === hegemon) continue;
        if (areAtWar(state, allyCand, hegemon) && !areAtWar(state, nationId, allyCand)) {
          const res = sendSubsidyGift(state, nationId, allyCand);
          if (res.ok && res.log) {
            cb.addLog(`🇬🇧 DENGE SÜBVANSİYONU: ${res.log}`);
            return;
          }
        }
      }
    }
  }

  // 4) RESMÎ KOALİSYON KOORDİNASYONU & YAKINLAŞMA
  if (state.coalition && state.coalition.memberIds.includes(nationId)) {
    const tId = state.coalition.targetId;
    const tRel = getRelation(state, nationId, tId);
    // Koalisyon üyeleri birbirleriyle hızlı yakınlaşır
    for (const peer of state.coalition.memberIds) {
      if (peer === nationId) continue;
      const peerRel = getRelation(state, nationId, peer);
      if (peerRel && !peerRel.atWar) {
        peerRel.score = Math.min(100, peerRel.score + 4);
      }
    }
    // Lider veya başka bir üye zaten koalisyon savaşına girdiyse diğer üyeler koordineli katılır!
    const coalitionAtWar = state.coalition.memberIds.some((m) => areAtWar(state, m, tId));
    if (
      tRel &&
      !tRel.atWar &&
      tRel.truceTurns === 0 &&
      (tRel.nonAggressionTurns ?? 0) === 0 &&
      (coalitionAtWar || (state.coalition.leaderId === nationId && getThreatToward(state, nationId, tId) >= 70))
    ) {
      const res = declareWarBetween(state, nationId, tId, 'coalition', {
        originalAggressorId: tId,
        joinKind: 'coalition',
      });
      if (res.ok) {
        cb.addLog(`🔥 KOALİSYON SAVAŞI! ${NATIONS[nationId].name}, Avrupa Koalisyonu ile ${NATIONS[tId].name} üzerine yürüdü!`);
        return;
      }
    }
  } else if (posture === 'coalition_alert') {
    let topThreatId: string | null = null;
    let topThreatVal = 0;
    for (const other of state.turnOrder) {
      if (other === nationId) continue;
      const th = getThreatToward(state, nationId, other);
      if (th > topThreatVal) {
        topThreatVal = th;
        topThreatId = other;
      }
    }
    if (topThreatId && topThreatVal >= 55) {
      for (const peer of state.turnOrder) {
        if (peer === nationId || peer === topThreatId) continue;
        const peerRel = getRelation(state, nationId, peer);
        if (peerRel && !peerRel.atWar && getThreatToward(state, peer, topThreatId) >= 35) {
          peerRel.score = Math.min(100, peerRel.score + 4);
        }
      }
    }
  }

  // 5) İTTİFAK & GARANTİ SAVUNMA ÇAĞRISI (Savunma vs Saldırı ayrımı + asıl saldırgan korunur!)
  if (countActiveWars(state, nationId) < 2 && (nation.bankruptcyTurns ?? 0) === 0) {
    // 5a) Garanti edilen devlet saldırıya uğradıysa koruma CB ile katıl (boşta ve güçlü iken!)
    if (countActiveWars(state, nationId) === 0) {
      for (const protectedId of getGuaranteesBy(state, nationId)) {
        for (const enemyId of state.turnOrder) {
          if (enemyId === nationId || enemyId === protectedId) continue;
          const pWar = getRelation(state, protectedId, enemyId);
          if (!pWar?.atWar || pWar.warInitiatorId === protectedId) continue;
          if (pWar.warJoinKind && pWar.warJoinKind !== 'primary' && pWar.warJoinKind !== 'ultimatum') continue;
          const enemyRel = getRelation(state, nationId, enemyId);
          if (enemyRel && !enemyRel.atWar && enemyRel.truceTurns === 0 && (enemyRel.nonAggressionTurns ?? 0) === 0) {
            const cares =
              sharesLandBorder(state, nationId, enemyId) ||
              doc?.id === 'balance_of_power' ||
              getThreatToward(state, nationId, enemyId) >= 25;
            if (!cares) continue;
            const res = declareWarBetween(state, nationId, enemyId, 'guarantee_defense', {
              originalAggressorId: enemyId,
              joinKind: 'guarantee',
            });
            if (res.ok) {
              cb.addLog(
                `🛡 GARANTİ SAVUNMASI: ${NATIONS[nationId].name}, garanti ettiği ${NATIONS[protectedId].name} için ${NATIONS[enemyId].name} devletine savaş açtı!`
              );
              return;
            }
          }
        }
      }
    }

  }

  // 5c) SAVAŞTA ASKERÎ GEÇİŞ ARAYIŞI (Tarafsız devlet onaylar veya reddeder; süreli 8 tur + geçiş ücreti!)
  const activeEnemies = state.turnOrder.filter((o) => o !== nationId && areAtWar(state, nationId, o));
  for (const enemyId of activeEnemies) {
    if (sharesLandBorder(state, nationId, enemyId)) continue;
    for (const bufId of state.turnOrder) {
      if (bufId === nationId || bufId === enemyId) continue;
      const bufRel = getRelation(state, nationId, bufId);
      if (!bufRel || bufRel.atWar || bufRel.militaryAccess || bufRel.allied) continue;
      if (sharesLandBorder(state, nationId, bufId) && sharesLandBorder(state, bufId, enemyId)) {
        if (isHuman(state, bufId)) {
          if (canReceiveOffer(state, bufId) && nation.gold >= 90 && bufRel.score >= -15) {
            deliverOffer(state, bufId, {
              id: `offer_access_${nationId}_${state.turn}`,
              fromNationId: nationId,
              kind: 'military_access',
              militaryAccessFee: 50,
              militaryAccessTurns: 8,
              title: `🚩 Askerî Geçiş Talebi: ${NATIONS[nationId].name}`,
              message: `${NATIONS[nationId].name}, ${NATIONS[enemyId].name} cephesine ulaşmak için topraklarınızdan 8 turluk Askerî Geçiş Hakkı istiyor ve karşılığında +50 Altın geçiş ücreti teklif ediyor.`,
            });
            return;
          }
          continue;
        }
        if (evaluateDiplomaticProposal(state, nationId, bufId, 'military_access').accepted) {
          const fee = nation.gold >= 90 ? 40 : 0;
          if (fee > 0) {
            nation.gold -= fee;
            state.nations[bufId].gold += fee;
          }
          bufRel.militaryAccess = true;
          bufRel.militaryAccessTurns = 8;
          bufRel.lastActionTurn = state.turn;
          cb.addLog(
            `🚩 ${NATIONS[nationId].name}, ${NATIONS[enemyId].name} cephesi için ${NATIONS[bufId].name} üzerinden 8 turluk Askerî Geçiş aldı${fee > 0 ? ` (${fee} altın)` : ''}.`
          );
          return;
        }
      }
    }
  }

  // 6) PLAN ODAKLI DİPLOMASİ: Çok Turlu AIPlan doğrultusunda tutarlı adımlar!
  if (plan.type === 'seek_alliance' && !isHuman(state, plan.targetId)) {
    const tRel = getRelation(state, nationId, plan.targetId);
    if (tRel && !tRel.atWar && !tRel.allied) {
      if (evaluateDiplomaticProposal(state, nationId, plan.targetId, 'alliance').accepted) {
        tRel.allied = true;
        enforceTradeEmbargoes(state);
        tRel.militaryAccess = true;
        tRel.lastActionTurn = state.turn;
        cb.addLog(`⭐ ${NATIONS[nationId].name} ile ${NATIONS[plan.targetId].name} Savunma İttifakı kurdu!`);
        return;
      }
      if (!tRel.tradePact) {
        const tRes = toggleTradePactBetween(state, nationId, plan.targetId);
        if (tRes.ok && tRes.log) {
          cb.addLog(tRes.log);
          return;
        }
      }
      if ((tRel.nonAggressionTurns ?? 0) === 0) {
        const nRes = signNonAggressionPact(state, nationId, plan.targetId);
        if (nRes.ok && nRes.log) {
          cb.addLog(nRes.log);
          return;
        }
      }
      if (nation.gold >= 120) {
        const eRes = sendDiplomaticEnvoy(state, nationId, plan.targetId);
        if (eRes.ok && eRes.log) {
          cb.addLog(eRes.log);
          return;
        }
      }
    }
  }

  // 6b) BÜYÜK GÜÇ BAĞIMSIZLIK GARANTİSİ (Yalnızca tehdit altındaki küçük devlete, ölçülü limit: AI 1, Britanya 2)
  const aiMaxGuarantees = doc?.id === 'balance_of_power' ? 2 : 1;
  if (
    (plan.type === 'contain_hegemon' || plan.type === 'expand_influence') &&
    state.turn >= 5 &&
    getGuaranteesBy(state, nationId).length < aiMaxGuarantees &&
    rng() < 0.08
  ) {
    const heg = getContinentalHegemon(state);
    for (const minorId of state.turnOrder) {
      if (minorId === nationId || minorId === plan.targetId) continue;
      if (isGuaranteedBy(state, minorId, nationId)) continue;
      if (!canGuarantee(state, nationId, minorId).ok) continue;
      const mRel = getRelation(state, nationId, minorId);
      if (!mRel || mRel.score < 12) continue;
      const threatenedByTarget =
        (plan.type === 'contain_hegemon' &&
          (getThreatToward(state, minorId, plan.targetId) >= 22 || sharesLandBorder(state, minorId, plan.targetId))) ||
        (heg !== null && heg !== nationId && sharesLandBorder(state, minorId, heg));
      if (threatenedByTarget) {
        const gRes = toggleGuaranteeBetween(state, nationId, minorId);
        if (gRes.ok && gRes.log) {
          cb.addLog(gRes.log);
          return;
        }
      }
    }
  }

  // 6c) AI ↔ AI TİCARET VE İTTİFAK (Şeffaf Realpolitik değerlendirmesiyle, anlık puan sıçraması yok)
  if (state.turn >= 2 && rng() < 0.3) {
    for (const otherId of state.turnOrder) {
      if (otherId === nationId || isHuman(state, otherId)) continue;
      const rel = getRelation(state, nationId, otherId);
      if (!rel || rel.atWar) continue;
      if (!rel.tradePact && evaluateDiplomaticProposal(state, nationId, otherId, 'trade').accepted) {
        rel.tradePact = true;
        rel.lastActionTurn = state.turn;
        cb.addLog(`🤝 ${NATIONS[nationId].name} ile ${NATIONS[otherId].name} Ticaret Anlaşması imzaladı.`);
        return;
      }
      if (!rel.allied && evaluateDiplomaticProposal(state, nationId, otherId, 'alliance').accepted) {
        rel.allied = true;
        enforceTradeEmbargoes(state);
        rel.militaryAccess = true;
        rel.lastActionTurn = state.turn;
        cb.addLog(`⭐ ${NATIONS[nationId].name} ile ${NATIONS[otherId].name} Savunma İttifakı kurdu!`);
        return;
      }
    }
  }

  // 6d) V5 MİLLÎ HEDEF KRİZİ & AMBARGO: Pasif bekleyen büyük güçler (özellikle Avusturya) aktif diplomasi yürütür!
  const primaryAmb = ambitions.find((a) => a.tier === 'primary' && !a.completed);
  if (
    state.turn >= 6 &&
    posture !== 'recovery' &&
    posture !== 'peace_seeking' &&
    countActiveWars(state, nationId) === 0 &&
    (nation.hunger ?? 0) < 25 &&
    primaryAmb &&
    primaryAmb.targetNationId &&
    primaryAmb.targetNationId !== nationId &&
    (!nation.overlordId || nation.overlordId === primaryAmb.targetNationId)
  ) {
    const tId = primaryAmb.targetNationId;
    const tRel = getRelation(state, nationId, tId);
    const idleTurns = state.turn - (nation.lastMajorActionTurn ?? 0);
    const crisisChance = idleTurns >= 15 ? 0.42 : 0.24;
    if (
      tRel &&
      !tRel.atWar &&
      tRel.truceTurns === 0 &&
      (tRel.nonAggressionTurns ?? 0) === 0 &&
      !tRel.allied &&
      rng() < crisisChance
    ) {
      const claimCity = primaryAmb.targetCityIds
        .map((cid) => state.cities[cid])
        .find((c) => c && c.nationId === tId && !c.isCapital);
      const myBloc = getBlocPower(state, nationId);
      const targBloc = getBlocPower(state, tId);
      if (claimCity && frontReadiness(state,nationId,tId,claimCity.id).ready && sharesLandBorder(state, nationId, tId) && myBloc >= targBloc * 0.92) {
        const kind = claimCity.coreNationId === nationId ? 'core_claim' : 'city_claim';
        if (canInitiateCrisis(state, nationId, tId, kind, claimCity.id).ok) {
          const cRes = initiateDiplomaticCrisis(state, nationId, tId, kind, claimCity.id);
          if (cRes.ok && cRes.log) {
            cb.addLog(cRes.log);
            return;
          }
        }
      } else if (
        tRel.score <= -25 &&
        !nation.embargoedNations?.includes(tId) &&
        rng() < 0.35
      ) {
        const eRes = toggleEmbargoBetween(state, nationId, tId);
        if (eRes.ok && eRes.log) {
          cb.addLog(eRes.log);
          return;
        }
      }
    }
  }

  // 6e) STRATEJİK ARKA CEPHE SALDIRMAZLIK PAKTI (Bismarck / Tilsit Reinsurance Diplomasisi):
  // Bir devlet savaşa hazırlanırken (veya savaşırken) açıkta kalan güçlü sınır komşusuyla önce Saldırmazlık Paktı imzalar!
  {
    const frontTargetId =
      plan.type === 'prepare_war' || plan.type === 'restore_core'
        ? plan.targetId
        : activeEnemies.length > 0
          ? activeEnemies[0]
          : null;
    if (frontTargetId && frontTargetId !== nationId && posture !== 'recovery') {
      const myPow = getNationPower(state, nationId);
      const flankCandidates = state.turnOrder
        .filter((o) => {
          if (o === nationId || o === frontTargetId) return false;
          if (!sharesLandBorder(state, nationId, o)) return false;
          const r = getRelation(state, nationId, o);
          if (!r || r.atWar || r.allied || r.truceTurns > 0 || (r.nonAggressionTurns ?? 0) > 0) return false;
          if (state.nations[o]?.overlordId === nationId || nation.overlordId === o) return false;
          if (getRelation(state, o, frontTargetId)?.allied) return false;
          return getNationPower(state, o) >= myPow * 0.45;
        })
        .sort((a, b) => getNationPower(state, b) - getNationPower(state, a));

      for (const flankId of flankCandidates) {
        const fRel = getRelation(state, nationId, flankId);
        if (!fRel) continue;
        if (isHuman(state, flankId)) {
          if (canReceiveOffer(state, flankId) && fRel.score >= -20 && rng() < 0.45) {
            deliverOffer(state, flankId, {
              id: `offer_nap_${nationId}_${state.turn}`,
              fromNationId: nationId,
              kind: 'non_aggression',
              title: `🛡 Saldırmazlık Paktı Teklifi: ${NATIONS[nationId].name}`,
              message: `${NATIONS[nationId].name}, ${NATIONS[frontTargetId].name} cephesi öncesinde sınır güvenliğini sağlamak için sizinle 10 turluk Saldırmazlık Paktı imzalamak istiyor.`,
            });
            return;
          }
          continue;
        }
        const nRes = signNonAggressionPact(
          state,
          nationId,
          flankId,
          10,
          `${NATIONS[frontTargetId].name} cephesi öncesi`
        );
        if (nRes.ok && nRes.log) {
          cb.addLog(nRes.log);
          return;
        }
      }
    }
  }

  // 7) PLAN HAFIZALI KADEMELİ SAVAŞ KARARI (Her tur zar atılmaz — plan başına 3 turda 1 karar!)
  if (
    state.turn >= 3 &&
    posture !== 'recovery' &&
    posture !== 'peace_seeking' &&
    (plan.type === 'prepare_war' || plan.type === 'restore_core' ||
      (plan.type==='expand_influence' && plan.targetId===primaryAmb?.targetNationId)) &&
    (plan.lastWarRollTurn === undefined || state.turn - plan.lastWarRollTurn >= 3)
  ) {
    const targetId = plan.targetId;
    const hasLandBorder = Boolean(targetId && sharesLandBorder(state, nationId, targetId));
    const MARITIME_STRIKERS = new Set(['britain', 'spain', 'france', 'italy', 'ottoman', 'sweden']);
    const myWarships = Object.values(state.units).filter(
      (u) => u.nationId === nationId && UNIT_TYPES[u.typeId]?.unitClass === 'naval'
    ).length;
    const myTotalLand = Object.values(state.units).filter(
      (u) => u.nationId === nationId && UNIT_TYPES[u.typeId]?.unitClass !== 'naval'
    ).length;
    const targetHasPort = Boolean(
      targetId && Object.values(state.cities).some((c) => c.nationId === targetId && c.isPort)
    );
    const canNavalStrike =
      !hasLandBorder &&
      MARITIME_STRIKERS.has(nationId) &&
      (myWarships >= 2 || (nation.gold >= 2000 && myWarships >= 1)) &&
      myTotalLand >= 8 &&
      targetHasPort &&
      Object.values(state.cities).some((c) => c.nationId === nationId && c.isPort);

    if (targetId && targetId !== nationId && (hasLandBorder || canNavalStrike) && canOpenVoluntaryFront(state,nationId,targetId)) {
      const ev = evaluateWarUtility(state, nationId, targetId);
      plan.lastWarRollTurn = state.turn;
      const warChance =
        ev.utility >= 55 ? 1.0 : ev.utility >= 45 ? 0.85 : ev.utility >= 35 ? 0.6 : ev.utility >= 25 ? 0.25 : 0;
      if (warChance > 0 && rng() < warChance) {
        const stagedNearBorder = hasLandBorder ? countUnitsNearTargetBorder(state, nationId, targetId, 6) : 0;
        const totalLand = myTotalLand;
        const minRequiredForUltimatum = totalLand >= 5 ? 3 : 2;
        const minRequiredForWar = totalLand >= 4 ? 2 : 1;

        // Kara sınırında henüz gerçek ordu yığınağı yoksa savaş/ültimatom ertelenir (Deniz seferinde filo+ordu kontrolü yeterlidir)
        if (hasLandBorder && (!frontReadiness(state,nationId,targetId).ready || stagedNearBorder < minRequiredForWar)) {
          plan.lastWarRollTurn = state.turn - 2; // 1 tur sonra tekrar kontrol et
          return;
        }
        if (!hasLandBorder && ev.utility < 30) {
          return;
        }

        const ultEval = evaluateUltimatum(state, nationId, targetId, 'tribute');
        if (
          stagedNearBorder >= minRequiredForUltimatum &&
          isHuman(state, targetId) &&
          canReceiveOffer(state, targetId) &&
          ultEval.ratio >= 1.35
        ) {
          deliverOffer(state, targetId, {
            id: `offer_ult_${nationId}_${state.turn}`,
            fromNationId: nationId,
            kind: 'ultimatum',
            ultimatumGold: 150,
            title: `⚡ ${NATIONS[nationId].name} ÜLTİMATOMU!`,
            message: `${NATIONS[nationId].name} sınırlarınıza ${stagedNearBorder} ordu yığdı ve 150 Altın haraç talep ediyor! Kabul ederseniz 6 tur ateşkes sağlanır; reddederseniz DERHÂL SAVAŞ başlar!`,
          });
          return;
        }
        if (
          stagedNearBorder >= minRequiredForUltimatum &&
          !isHuman(state, targetId) &&
          ultEval.willYield &&
          rng() < 0.4
        ) {
          const uRes = sendUltimatumBetween(state, nationId, targetId, 'tribute');
          if (uRes.ok && uRes.log) {
            cb.addLog(uRes.log);
            return;
          }
        }
        const res = declareWarBetween(state, nationId, targetId, undefined, {
          originalAggressorId: nationId,
          joinKind: 'primary',
        });
        if (res.ok && res.log) {
          cb.addLog(res.log);
        }
      }
    }
  }
}

export function getNationStrength(state: GameState, nationId: string): number {
  return getNationPower(state, nationId);
}
