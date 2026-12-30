import { GameState, StrategicDirective, StrategicMode, TreasuryBudget } from '../types.js';
import { UNIT_TYPES } from '../../data/units.js';
import { hexDistance } from '../hex/coords.js';
import { getUnitAt } from '../hex/pathfinding.js';
import { NATIONS } from '../../data/nations.js';
import { areAtWar, damagedWalls, getRelation, getWarScoreFor, isVassalOf } from './diplomacy.js';
import { evaluateFrontlineFeasibility, getArmyIntegrity } from './diplomacyAI.js';
import { computeNationFoodReport } from './food.js';
import { computeNationGrandStrategy } from './grandStrategy.js';

const MODE_BASE_SHARES: Record<
  StrategicMode,
  { military: number; economy: number; research: number; reserve: number; minReserve: number }
> = {
  offense: { military: 0.65, economy: 0.18, research: 0.12, reserve: 0.05, minReserve: 60 },
  defense: { military: 0.58, economy: 0.22, research: 0.08, reserve: 0.12, minReserve: 90 },
  economy: { military: 0.18, economy: 0.54, research: 0.2, reserve: 0.08, minReserve: 100 },
};

/**
 * Hiyerarşik Devlet Aklı — Katman 0 (Üst Strateji & Hazine Yöneticisi):
 * 1) Cephe yapılabilirliği, tehdit altındaki şehirler, ordu sağlamlığı, erzak ve mali duruma bakar.
 * 2) Ülkenin ana modunu seçer: 'offense' (Saldırı), 'defense' (Savunma) veya 'economy' (Ekonomi).
 * 3) Hazineyi bu moda göre Askeriye / Ekonomi / Araştırma / Rezerv bütçelerine ayırır.
 */
export function computeStrategicDirective(state: GameState, nationId: string): StrategicDirective {
  const nation = state.nations[nationId];
  if (!nation) {
    return {
      turn: state.turn,
      mode: 'economy',
      reason: 'Devlet bulunamadı',
      budget: {
        totalGold: 0,
        reserveFloor: 0,
        spendableGold: 0,
        militaryGold: 0,
        economyGold: 0,
        researchGold: 0,
        militaryShare: 0,
        economyShare: 0,
        researchShare: 0,
      },
      primaryTargetEnemyId: null,
      primaryTargetCityId: null,
      bestWinChance: 0,
      threatenedCityCount: 0,
      armyIntegrity: 1,
    };
  }

  // Üst akıl tehdit özetini taze tut
  computeNationGrandStrategy(state, nationId);

  const myCities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  const activeEnemies = state.turnOrder.filter((o) => o !== nationId && areAtWar(state, nationId, o));
  const atWar = activeEnemies.length > 0;
  const bankruptcy = nation.bankruptcyTurns ?? 0;
  const hunger = nation.hunger ?? 0;
  const armyIntegrity = getArmyIntegrity(state, nationId);
  const foodRep = computeNationFoodReport(state, nationId);
  const foodUrgent = hunger >= 8 || foodRep.netFood < 0 || (foodRep.runwayTurns !== null && foodRep.runwayTurns <= 6);

  // Tehdit altındaki kendi şehirlerimizi ve kaybettiğimiz şehirleri gerçekçi say:
  // (Sadece garnizonu sağlam sınır şehrinin karşısında düşman olması tüm devleti 60 tur savunmaya kilitlemez!)
  const myCombatLand = Object.values(state.units).filter(
    (u) =>
      u.nationId === nationId &&
      !u.routedTurns &&
      !u.upgradingTo &&
      UNIT_TYPES[u.typeId]?.attack > 0 &&
      UNIT_TYPES[u.typeId]?.unitClass !== 'naval'
  );
  const enemyCombatLand = atWar
    ? Object.values(state.units).filter(
        (u) =>
          areAtWar(state, nationId, u.nationId) &&
          !u.routedTurns &&
          !u.upgradingTo &&
          UNIT_TYPES[u.typeId]?.attack > 0 &&
          UNIT_TYPES[u.typeId]?.unitClass !== 'naval'
      )
    : [];

  let threatenedCityCount = 0;
  for (const city of myCities) {
    if (!atWar) break;
    const hasGarrison = Boolean(getUnitAt(state, city.coord));
    const nearEnemies = enemyCombatLand.filter((u) => hexDistance(u.coord, city.coord) <= 4).length;
    const nearFriends = myCombatLand.filter((u) => hexDistance(u.coord, city.coord) <= 4).length;
    const undefendedDanger = !hasGarrison && enemyCombatLand.some((u) => hexDistance(u.coord, city.coord) <= 5);
    const outnumberedDanger = nearEnemies >= 2 && nearEnemies >= nearFriends + 2;
    if (damagedWalls(city) || undefendedDanger || outnumberedDanger) {
      threatenedCityCount++;
    }
  }

  // Barış zamanı aşamalı teyakkuz: Saldırmazlık/ateşkes olmayan komşu sınıra yığılma yapıyorsa şehirleri kontrol et!
  let borderBuildupThreatId: string | null = null;
  let borderBuildupCount = 0;
  if (!atWar && myCities.length > 0) {
    const foreignByNation: Record<string, number> = {};
    for (const u of Object.values(state.units)) {
      if (u.nationId === nationId || u.embarked || u.routedTurns > 0) continue;
      const cls = UNIT_TYPES[u.typeId]?.unitClass;
      if (!cls || cls === 'naval' || cls === 'depot') continue;
      const rel = getRelation(state, nationId, u.nationId);
      if (
        !rel ||
        rel.allied ||
        rel.truceTurns > 0 ||
        (rel.nonAggressionTurns ?? 0) > 0 ||
        isVassalOf(state, u.nationId, nationId) ||
        isVassalOf(state, nationId, u.nationId)
      ) {
        continue;
      }
      if (myCities.some((c) => hexDistance(u.coord, c.coord) <= 6)) {
        foreignByNation[u.nationId] = (foreignByNation[u.nationId] ?? 0) + 1;
      }
    }
    for (const [nid, cnt] of Object.entries(foreignByNation)) {
      if (cnt >= 3 && cnt > borderBuildupCount) {
        borderBuildupCount = cnt;
        borderBuildupThreatId = nid;
      }
    }
  }

  const lostMyCities = Object.values(state.cities).filter(
    (c) => c.nationId !== nationId && (c.legalOwnerId ?? c.coreNationId) === nationId && areAtWar(state, nationId, c.nationId)
  ).length;

  // Her aktif düşman için cephe yapılabilirlik değerlendirmesi
  let primaryTargetEnemyId: string | null = null;
  let primaryTargetCityId: string | null = null;
  let bestWinChance = 0;
  let bestVerdict: 'can_capture' | 'contested' | 'cannot_capture' = 'cannot_capture';
  let worstEnemyWarScore = 0;

  for (const enemyId of activeEnemies) {
    const enemyScore = getWarScoreFor(state, enemyId, nationId);
    if (enemyScore > worstEnemyWarScore) worstEnemyWarScore = enemyScore;
    const feas = evaluateFrontlineFeasibility(state, nationId, enemyId);
    if (
      !primaryTargetEnemyId ||
      feas.winChance > bestWinChance ||
      (feas.verdict === 'can_capture' && bestVerdict !== 'can_capture')
    ) {
      primaryTargetEnemyId = enemyId;
      primaryTargetCityId = feas.targetCityId;
      bestWinChance = feas.winChance;
      bestVerdict = feas.verdict;
    }
  }

  // 1) ANA MOD SEÇİMİ (Aşamalı Hiyerarşik Karar Ağacı)
  let mode: StrategicMode = 'economy';
  let reason = 'Barış dönemi — ekonomik kalkınma ve teknoloji öncelikli';
  let isVigilanceAlert = false;

  const plan = nation.currentPlan;
  const preparingOffensive =
    !atWar &&
    bankruptcy === 0 &&
    hunger < 15 &&
    (plan?.type === 'prepare_war' || plan?.type === 'restore_core');

  if (atWar) {
    const canPushDespiteMinorThreat =
      bestVerdict === 'can_capture' &&
      lostMyCities === 0 &&
      threatenedCityCount <= 1 &&
      armyIntegrity >= 0.72 &&
      worstEnemyWarScore < 15 &&
      bankruptcy === 0 &&
      hunger < 25;

    const underSeverePressure =
      !canPushDespiteMinorThreat &&
      (threatenedCityCount > 0 ||
        lostMyCities > 0 ||
        worstEnemyWarScore >= 20 ||
        armyIntegrity < 0.62 ||
        bankruptcy >= 1 ||
        hunger >= 35 ||
        (activeEnemies.length >= 2 && bestVerdict !== 'can_capture'));

    if (underSeverePressure) {
      mode = 'defense';
      reason =
        threatenedCityCount > 0
          ? `${threatenedCityCount} şehir doğrudan tehlike altında — savunma ve garnizon öncelikli`
          : lostMyCities > 0
            ? `${lostMyCities} şehir kaybedildi — cepheyi tutma ve toparlanma`
            : armyIntegrity < 0.62
              ? 'Ordu yıprandı — savunma ve takviye modu'
              : 'Çok cepheli baskı veya mali/erzak krizi — savunma modu';
    } else if (bestVerdict === 'can_capture' || bestVerdict === 'contested') {
      mode = 'offense';
      reason =
        bestVerdict === 'can_capture'
          ? `Hedef şehir düşürülebilir (%${Math.round(bestWinChance * 100)}) — tam taarruz`
          : `Cephe dengeli (%${Math.round(bestWinChance * 100)}) — saldırı inisiyatifi`;
    } else {
      // Ulaşılabilir veya kazanılabilir cephe yok, şehirlerimiz de güvende -> boşuna orduya para gömme, ekonomiyi güçlendir
      mode = 'economy';
      reason = 'Cephede kazanılabilir hedef yok — ekonomi ve donanma/teknoloji biriktirme';
    }
  } else if (preparingOffensive) {
    mode = 'offense';
    primaryTargetEnemyId = plan?.targetId ?? null;
    reason = 'Sefer hazırlığı — ordu ve ikmal yığınağı';
  } else if (borderBuildupThreatId) {
    // Aşamalı teyakkuz: Savaş yok ama saldırmazlık da yok ve komşu sınıra yığılıyor -> şehirleri kontrol et!
    mode = 'defense';
    isVigilanceAlert = true;
    const tName = NATIONS[borderBuildupThreatId]?.name ?? borderBuildupThreatId;
    reason = `${tName} sınırda yığılma yapıyor (${borderBuildupCount} birlik, saldırmazlık yok) — teyakkuz ve şehir kontrolü`;
  } else if (bankruptcy >= 1 || hunger >= 20) {
    mode = 'economy';
    reason = 'Mali veya erzak toparlanma — tasarruf ve tarım/gelir yatırımı';
  }

  // 2) BÜTÇE DAĞITIMI (Seçilen moda göre hazine payları)
  const base = MODE_BASE_SHARES[mode];
  let militaryShare = isVigilanceAlert ? 0.42 : base.military;
  let economyShare = isVigilanceAlert ? 0.36 : base.economy;
  let researchShare = isVigilanceAlert ? 0.12 : base.research;
  const reserveRatio = isVigilanceAlert ? 0.1 : base.reserve;

  // Dinamik ince ayar: acil erzak sıkıntısı varsa ekonomiye pay kaydır; şehir tehdidi varsa askeriyeye kaydır
  if (foodUrgent && mode !== 'economy') {
    const shift = Math.min(0.1, militaryShare - 0.3);
    if (shift > 0) {
      militaryShare -= shift;
      economyShare += shift;
    }
  }
  if (threatenedCityCount > 0 && mode === 'defense') {
    const shift = Math.min(0.12, economyShare - 0.1);
    if (shift > 0) {
      economyShare -= shift;
      militaryShare += shift;
    }
  }

  const totalGold = Math.max(0, Math.floor(nation.gold));
  const netGold = nation.lastSummary?.netGold ?? 0;
  const surplusTreasury = (totalGold >= 1400 && netGold >= 60) || totalGold >= 2200;
  // Hazine fazlası varsa rezerv tabanı 300 altınla sınırlanır ki biriken para şehir/ordu/donanma/bataryaya aksın!
  const rawReserve = Math.min(Math.floor(totalGold * 0.25), Math.max(base.minReserve, Math.floor(totalGold * reserveRatio)));
  const reserveFloor =
    threatenedCityCount > 0 ? 0 : surplusTreasury ? Math.min(300, rawReserve) : rawReserve;
  const spendableGold = Math.max(0, totalGold - reserveFloor);

  // Payları toplamda spendableGold'a normalize et
  const shareSum = Math.max(0.01, militaryShare + economyShare + researchShare);
  const normMil = militaryShare / shareSum;
  const normEco = economyShare / shareSum;
  const normRes = researchShare / shareSum;

  const budget: TreasuryBudget = {
    totalGold,
    reserveFloor,
    spendableGold,
    militaryGold: Math.floor(spendableGold * normMil),
    economyGold: Math.floor(spendableGold * normEco),
    researchGold: Math.floor(spendableGold * normRes),
    militaryShare: Number(normMil.toFixed(2)),
    economyShare: Number(normEco.toFixed(2)),
    researchShare: Number(normRes.toFixed(2)),
  };

  const directive: StrategicDirective = {
    turn: state.turn,
    mode,
    reason: surplusTreasury ? `${reason} (Hazine fazlası — geniş yatırım)` : reason,
    budget,
    primaryTargetEnemyId,
    primaryTargetCityId,
    bestWinChance: Number(bestWinChance.toFixed(2)),
    threatenedCityCount,
    armyIntegrity: Number(armyIntegrity.toFixed(2)),
    surplusTreasury,
  };

  nation.strategicDirective = directive;
  return directive;
}

/** Mevcut tur için direktifi döndürür (henüz hesaplanmadıysa hesaplar). */
export function getOrComputeStrategicDirective(state: GameState, nationId: string): StrategicDirective {
  const existing = state.nations[nationId]?.strategicDirective;
  if (existing && existing.turn === state.turn) return existing;
  return computeStrategicDirective(state, nationId);
}
