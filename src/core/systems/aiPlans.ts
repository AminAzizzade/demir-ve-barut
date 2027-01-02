import {allianceLimit} from './nationalPowers.js';
import { AIPlan, AIPlanType, AIPosture, GameState } from '../types.js';
import { NATIONS } from '../../data/nations.js';
import { UNIT_TYPES } from '../../data/units.js';
import {
  areAtWar,
  countIndependentAllies,
  evaluateDiplomaticProposal,
  getContinentalHegemon,
  getNationPower,
  getRelation,
  getThreatToward,
  isVassalOf,
  sharesLandBorder,
} from './diplomacy.js';
import { computeNationGrandStrategy } from './grandStrategy.js';

export const AI_PLAN_LABELS: Record<AIPlanType, string> = {
  contain_hegemon: 'Hegemon Çevreleme',
  seek_alliance: 'Stratejik İttifak Arayışı',
  recover_economy: 'Ekonomik & Askerî Toparlanma',
  restore_core: 'Çekirdek Toprak Geri Alma',
  seek_peace: 'Diplomatik Barış Arayışı',
  prepare_war: 'Cephe Hazırlığı & Fırsat',
  expand_influence: 'Bölgesel Nüfuz & Denge',
};

function isPlanStillValid(state: GameState, nationId: string, plan: AIPlan, posture: AIPosture): boolean {
  if (state.turn >= plan.expirationTurn) return false;
  const nation = state.nations[nationId];
  if (!nation) return false;

  const targetAlive =
    plan.targetId === nationId || Object.values(state.cities).some((c) => c.nationId === plan.targetId);
  if (!targetAlive) return false;

  // Acil durumlar planı erken bozar: beklenmedik büyük savaş, kritik iflas (<55g) veya başkent düşmesi
  const capitalFallen = Object.values(state.cities).some(
    (c) => c.coreNationId === nationId && c.isCapital && c.nationId !== nationId
  );
  if (capitalFallen && plan.type !== 'seek_peace' && plan.type !== 'recover_economy') {
    return false;
  }

  const activeWars = state.turnOrder.filter((o) => o !== nationId && areAtWar(state, nationId, o));
  const withinMin = state.turn < plan.createdTurn + plan.minimumDuration;

  if (plan.type === 'recover_economy') {
    if (!withinMin && posture !== 'recovery') return false;
    return true;
  }
  if (plan.type === 'seek_peace') {
    return areAtWar(state, nationId, plan.targetId);
  }
  if (plan.type === 'seek_alliance') {
    const rel = getRelation(state, nationId, plan.targetId);
    if (!rel || rel.atWar || rel.allied) return false;
    if (countIndependentAllies(state, nationId) >= allianceLimit(nationId)) return false;
    return true;
  }
  if (plan.type === 'restore_core') {
    const stillHoldsCore = Object.values(state.cities).some(
      (c) => c.nationId === plan.targetId && c.coreNationId === nationId
    );
    return stillHoldsCore && !getRelation(state, nationId, plan.targetId)?.allied;
  }
  if (plan.type === 'contain_hegemon') {
    const heg = getContinentalHegemon(state);
    const threat = getThreatToward(state, nationId, plan.targetId);
    const coalTarget = state.coalition?.targetId === plan.targetId;
    return withinMin || heg === plan.targetId || coalTarget || threat >= 35;
  }
  if (plan.type === 'prepare_war') {
    const rel = getRelation(state, nationId, plan.targetId);
    if (!rel || rel.atWar || rel.allied || rel.truceTurns > 0 || (rel.nonAggressionTurns ?? 0) > 0) {
      return false;
    }
    if (activeWars.length > 0 || posture === 'recovery' || posture === 'peace_seeking') return false;
    return true;
  }
  if (plan.type === 'expand_influence') {
    if (!withinMin && (activeWars.length >= 2 || posture === 'peace_seeking')) return false;
    return true;
  }
  return true;
}

/**
 * Çok Turlu Yapay Zekâ Plan Hafızası:
 * - Mevcut plan hâlâ geçerliyse onu korur (her tur savrulan kararları ve birikimli zar istismarını bitirir).
 * - Süresi dolduğunda veya acil durum oluştuğunda Üst Akıl + duruş + güç dengesine göre 3–8 turluk yeni plan seçer.
 */
export function refreshNationAIPlan(
  state: GameState,
  nationId: string,
  posture: AIPosture,
  warUtilityFn: (s: GameState, from: string, to: string) => { utility: number; reasons: string[] }
): { plan: AIPlan; changed: boolean } {
  const nation = state.nations[nationId];
  const existing = nation.currentPlan ?? null;
  if (existing && isPlanStillValid(state, nationId, existing, posture)) {
    return { plan: existing, changed: false };
  }

  const gs = computeNationGrandStrategy(state, nationId);
  const doc = NATIONS[nationId]?.doctrine;
  const activeWars = state.turnOrder.filter((o) => o !== nationId && areAtWar(state, nationId, o));
  const hegemon = getContinentalHegemon(state);

  let next: AIPlan;

  // 1) Ağır savaşta yorulmuşsa Barış Arayışı (2–4 tur)
  if (posture === 'peace_seeking' && activeWars.length > 0) {
    next = {
      type: 'seek_peace',
      targetId: activeWars[0],
      createdTurn: state.turn,
      minimumDuration: 2,
      expirationTurn: state.turn + 4,
      priority: 95,
      confidence: 80,
    };
  }
  // 2) Kıtasal hegemon veya koalisyon tehdidi varsa Çevreleme (5–8 tur)
  else if (
    (hegemon && hegemon !== nationId && !getRelation(state, nationId, hegemon)?.allied) ||
    (state.coalition && state.coalition.memberIds.includes(nationId))
  ) {
    const targetId = state.coalition?.memberIds.includes(nationId)
      ? state.coalition.targetId
      : (hegemon ?? gs.primaryThreatId ?? nationId);
    next = {
      type: 'contain_hegemon',
      targetId,
      createdTurn: state.turn,
      minimumDuration: 4,
      expirationTurn: state.turn + 7,
      priority: doc?.id === 'balance_of_power' ? 92 : 85,
      confidence: 82,
    };
  }
  // 3) Ekonomi veya ordu yıpranmışsa Toparlanma (4–6 tur)
  else if (posture === 'recovery') {
    next = {
      type: 'recover_economy',
      targetId: nationId,
      createdTurn: state.turn,
      minimumDuration: 4,
      expirationTurn: state.turn + 6,
      priority: 88,
      confidence: 85,
    };
  }
  // 4) Kaybedilmiş çekirdek şehri varsa Geri Alma planı (4–6 tur — en çok çekirdek tutan ve ateşkesi biten öncelikli!)
  else {
    const coreHolders = state.turnOrder
      .filter((oid) => oid !== nationId && !getRelation(state, nationId, oid)?.allied)
      .map((oid) => {
        const count = Object.values(state.cities).filter((c) => c.nationId === oid && c.coreNationId === nationId).length;
        const rel = getRelation(state, nationId, oid);
        const readyNow = rel && rel.truceTurns === 0 && (rel.nonAggressionTurns ?? 0) === 0 ? 1 : 0;
        return { oid, count, readyNow };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.readyNow - a.readyNow || b.count - a.count);
    const coreHolder = coreHolders[0]?.oid;
    if (coreHolder) {
      next = {
        type: 'restore_core',
        targetId: coreHolder,
        createdTurn: state.turn,
        minimumDuration: 3,
        expirationTurn: state.turn + 6,
        priority: 90,
        confidence: 84,
      };
    }
    // 5) Üst Akıl müttefik arıyorsa ve kapasite boşsa İttifak Arayışı (3–5 tur)
    else if (gs.needsAlly && countIndependentAllies(state, nationId) < allianceLimit(nationId)) {
      let bestAllyCand: string | null = null;
      let bestAllyScore = -999;
      for (const oid of state.turnOrder) {
        if (oid === nationId || oid === gs.primaryThreatId) continue;
        const r = getRelation(state, nationId, oid);
        if (!r || r.atWar || r.allied || isVassalOf(state, oid, nationId)) continue;
        const ev = evaluateDiplomaticProposal(state, nationId, oid, 'alliance');
        if (ev.score > bestAllyScore && ev.score > -35) {
          bestAllyScore = ev.score;
          bestAllyCand = oid;
        }
      }
      if (bestAllyCand) {
        next = {
          type: 'seek_alliance',
          targetId: bestAllyCand,
          createdTurn: state.turn,
          minimumDuration: 3,
          expirationTurn: state.turn + 5,
          priority: 76,
          confidence: 72,
        };
      } else {
        next = pickWarOrInfluencePlan(state, nationId, warUtilityFn);
      }
    } else {
      next = pickWarOrInfluencePlan(state, nationId, warUtilityFn);
    }
  }

  nation.currentPlan = next;
  return { plan: next, changed: true };
}

function pickWarOrInfluencePlan(
  state: GameState,
  nationId: string,
  warUtilityFn: (s: GameState, from: string, to: string) => { utility: number; reasons: string[] }
): AIPlan {
  const activeWars = state.turnOrder.filter((o) => o !== nationId && areAtWar(state, nationId, o));
  if (state.turn >= 3 && activeWars.length === 0) {
    const MARITIME_STRIKERS = new Set(['britain', 'spain', 'france', 'italy', 'ottoman', 'sweden']);
    const myNation = state.nations[nationId];
    const hasOwnPort = Object.values(state.cities).some((c) => c.nationId === nationId && c.isPort);
    const myWarships = Object.values(state.units).filter(
      (u) => u.nationId === nationId && UNIT_TYPES[u.typeId]?.unitClass === 'naval'
    ).length;
    const myLand = Object.values(state.units).filter(
      (u) => u.nationId === nationId && UNIT_TYPES[u.typeId]?.unitClass !== 'naval'
    ).length;
    const canOverseasPlan =
      hasOwnPort &&
      MARITIME_STRIKERS.has(nationId) &&
      myLand >= 8 &&
      (myWarships >= 2 || ((myNation?.gold ?? 0) >= 2000 && myWarships >= 1));

    let bestTarget: string | null = null;
    let bestUtility = 26;
    for (const targetId of state.turnOrder) {
      if (targetId === nationId) continue;
      const landBorder = sharesLandBorder(state, nationId, targetId);
      if (!landBorder) {
        if (!canOverseasPlan) continue;
        const targetHasPort = Object.values(state.cities).some((c) => c.nationId === targetId && c.isPort);
        if (!targetHasPort) continue;
      }
      const ev = warUtilityFn(state, nationId, targetId);
      const effectiveUtil = landBorder ? ev.utility : ev.utility - 4;
      if (effectiveUtil > bestUtility) {
        bestUtility = effectiveUtil;
        bestTarget = targetId;
      }
    }
    if (bestTarget) {
      return {
        type: 'prepare_war',
        targetId: bestTarget,
        createdTurn: state.turn,
        minimumDuration: 3,
        expirationTurn: state.turn + 5,
        priority: 74,
        confidence: Math.min(95, Math.max(40, bestUtility + 20)),
      };
    }
  }

  // Varsayılan: Bölgesel Nüfuz & Denge (6–8 tur)
  const myPow = getNationPower(state, nationId);
  const minor = state.turnOrder.find(
    (oid) =>
      oid !== nationId &&
      !areAtWar(state, nationId, oid) &&
      !state.nations[oid]?.overlordId &&
      getNationPower(state, oid) < myPow * 0.8
  );
  return {
    type: 'expand_influence',
    targetId: minor ?? nationId,
    createdTurn: state.turn,
    minimumDuration: 4,
    expirationTurn: state.turn + 7,
    priority: 55,
    confidence: 65,
  };
}

export function formatAIPlanSummary(state: GameState, nationId: string): string | null {
  const plan = state.nations[nationId]?.currentPlan;
  if (!plan) return null;
  const rem = Math.max(1, plan.expirationTurn - state.turn);
  const label = AI_PLAN_LABELS[plan.type];
  const tName = plan.targetId !== nationId ? NATIONS[plan.targetId]?.name : null;
  return tName ? `${label} → ${tName} (${rem} tur)` : `${label} (${rem} tur)`;
}
