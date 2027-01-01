import {allianceLimit} from './nationalPowers.js';
import { DiplomaticFactor, GameState, NationGrandStrategy, SphereId } from '../types.js';
import { NATIONS } from '../../data/nations.js';
import {
  areAtWar,
  countIndependentAllies,
  getBlocPower,
  getContinentalHegemon,
  getAllNationPowers,
  getNationPower,
  getRelation,
  getThreatToward,
  isVassalOf,
  sharesLandBorder,
} from './diplomacy.js';

export const SPHERE_LABELS: Record<SphereId, string> = {
  balkans_straits: 'Balkanlar & Boğazlar',
  germany_rhine: 'Almanya & Ren',
  italy_med: 'İtalya & Akdeniz',
  iberia_atlantic: 'İberya & Atlantik',
  baltic_east: 'Baltık & Doğu Avrupa',
  continental_balance: 'Kıta Dengesi',
};

export function getSharedSpheres(nationA: string, nationB: string): SphereId[] {
  const sA = NATIONS[nationA]?.doctrine.spheres ?? [];
  const sB = NATIONS[nationB]?.doctrine.spheres ?? [];
  return sA.filter((s) => sB.includes(s));
}

/**
 * Devletin Üst Aklı (Staatsräson):
 * Haritadaki güç dengesine, aktif savaşlara, tehdit (AE) puanlarına, çekirdek kayıplara
 * ve nüfuz alanı çatışmalarına bakarak devletin baş tehdidini ve ittifak ihtiyacını hesaplar.
 */
export function computeNationGrandStrategy(
  state: GameState,
  nationId: string,
  hegemon: string | null = getContinentalHegemon(state),
  powers: Map<string, number> = getAllNationPowers(state)
): NationGrandStrategy {
  const doc = NATIONS[nationId]?.doctrine;
  const myPower = powers.get(nationId) ?? getNationPower(state, nationId);
  const myBloc = getBlocPower(state, nationId, powers);

  const scoredThreats: Array<{ id: string; score: number }> = [];

  for (const otherId of state.turnOrder) {
    if (otherId === nationId) continue;
    const rel = getRelation(state, nationId, otherId);
    if (!rel) continue;

    let tScore = 0;
    const otherPower = powers.get(otherId) ?? getNationPower(state, otherId);
    const ae = getThreatToward(state, nationId, otherId);

    if (rel.atWar) tScore += 55;
    tScore += ae * 1.15;

    const holdsMyCore = Object.values(state.cities).some(
      (c) => c.nationId === otherId && c.coreNationId === nationId
    );
    if (holdsMyCore) tScore += 36;

    if (hegemon === otherId) {
      if (doc?.id === 'balance_of_power') tScore += 55;
      else if (sharesLandBorder(state, nationId, otherId) || ae >= 20) tScore += 28;
    }

    const border = sharesLandBorder(state, nationId, otherId);
    if (border && otherPower >= myPower * 0.85 && !rel.allied && !isVassalOf(state, otherId, nationId)) {
      tScore += 16;
    }

    const sharedSpheres = getSharedSpheres(nationId, otherId);
    if (sharedSpheres.length > 0 && !rel.allied && !isVassalOf(state, otherId, nationId)) {
      tScore += sharedSpheres.length * 9;
    }

    if (doc?.historicRivals.includes(otherId) && rel.score < 10) {
      tScore += 10;
    }

    if (rel.allied || isVassalOf(state, otherId, nationId) || isVassalOf(state, nationId, otherId)) {
      tScore -= 45;
    } else if (rel.score >= 30 && ae < 15) {
      tScore -= 18;
    }

    if (tScore >= 26) {
      scoredThreats.push({ id: otherId, score: Math.round(tScore) });
    }
  }

  scoredThreats.sort((a, b) => b.score - a.score);
  const primary = scoredThreats[0]?.id ?? null;
  const secondary = scoredThreats[1]?.score >= 34 ? scoredThreats[1].id : null;

  let needsAlly = false;
  if (primary) {
    const threatBloc = getBlocPower(state, primary, powers);
    const atWarWithPrimary = areAtWar(state, nationId, primary);
    needsAlly =
      atWarWithPrimary ||
      threatBloc >= myBloc * 0.85 ||
      doc?.id === 'survival_client' ||
      (doc?.id === 'balance_of_power' && hegemon === primary);
  }

  let agendaSummary = 'Güvende — bağlayıcı ittifak aramıyor, ticaret ve iç istikrara odaklı.';
  if (primary) {
    const tName = NATIONS[primary]?.name ?? primary;
    if (areAtWar(state, nationId, primary)) {
      agendaSummary = `${tName} ile aktif savaşta — cepheyi hafifletecek stratejik müttefik arıyor.`;
    } else if (needsAlly) {
      agendaSummary = `${tName} tehdidine karşı caydırıcı müttefik ve denge arıyor.`;
    } else {
      agendaSummary = `${tName} rakibini yakından izliyor; kendi gücü yeterli, gereksiz ittifak yükü almıyor.`;
    }
  }

  const gs: NationGrandStrategy = {
    primaryThreatId: primary,
    secondaryThreatId: secondary,
    needsAlly,
    agendaSummary,
  };
  if (state.nations[nationId]) {
    state.nations[nationId].grandStrategy = gs;
  }
  return gs;
}

export interface GrandStrategyAllianceResult {
  factors: DiplomaticFactor[];
  hasStrategicReason: boolean;
  /** Kesin Veto (puan toplamı yüksek olsa bile ittifakı kesinlikle engeller!) */
  hardVeto: string | null;
}

/**
 * İttifak teklifinin "Devlet Üst Aklı" açısından stratejik değerlendirmesi:
 * - Kesin Vetolar: Stratejik çıkar yokluğu, birincil tehdit, 2/2 ittifak kapasitesi.
 * - Çifte sayım engeli: Ortak düşman/tehdit bonusu yalnızca EN YÜKSEK tek kademeden alınır (en fazla +45/+55)!
 */
export function evaluateGrandStrategyForAlliance(
  state: GameState,
  fromId: string,
  toId: string,
  hasSharedWar: boolean,
  hasCommonHighAE: boolean,
  hegemon: string | null
): GrandStrategyAllianceResult {
  const factors: DiplomaticFactor[] = [];
  const powers = getAllNationPowers(state);
  const toGS = computeNationGrandStrategy(state, toId, hegemon, powers);
  const fromGS = computeNationGrandStrategy(state, fromId, hegemon, powers);
  const toDoc = NATIONS[toId]?.doctrine;
  const fromPow = powers.get(fromId) ?? getNationPower(state, fromId);
  const toPow = powers.get(toId) ?? getNationPower(state, toId);

  // 1) KESİN VETO: Teklif eden devlet bizzat hedef devletin Baş Tehdidi!
  if (toGS.primaryThreatId === fromId && !hasSharedWar) {
    factors.push({ label: 'Üst Akıl VETO: Birincil Tehdit!', value: -100 });
    return {
      factors,
      hasStrategicReason: false,
      hardVeto: `${NATIONS[toId]?.name} seni birincil tehdit olarak görüyor — ittifak kesinlikle reddedilir.`,
    };
  }

  // 2) KESİN VETO: İttifak Kapasitesi Limiti (ÇİFT TARAFLI KONTROL: hem toId hem fromId en fazla 2 bağımsız müttefik! Himaye ve koalisyon hariç)
  const targetIndependentAllies = countIndependentAllies(state, toId, fromId);
  if (targetIndependentAllies >= allianceLimit(toId)) {
    factors.push({ label: `Üst Akıl VETO: Hedef İttifak Kapasitesi Dolu (${targetIndependentAllies}/${allianceLimit(toId)})`, value: -100 });
    return {
      factors,
      hasStrategicReason: false,
      hardVeto: `${NATIONS[toId]?.name} ittifak kapasitesi dolu (${targetIndependentAllies}/${allianceLimit(toId)} bağımsız müttefik).`,
    };
  }
  const proposerIndependentAllies = countIndependentAllies(state, fromId, toId);
  if (proposerIndependentAllies >= allianceLimit(fromId)) {
    factors.push({ label: `Üst Akıl VETO: İttifak Kapasitemiz Dolu (${proposerIndependentAllies}/${allianceLimit(fromId)})`, value: -100 });
    return {
      factors,
      hasStrategicReason: false,
      hardVeto: `İttifak kapasiteniz dolu (${proposerIndependentAllies}/${allianceLimit(fromId)} bağımsız müttefik; koalisyon ve garantiler hariç).`,
    };
  }

  // 3) Baş Düşmanın Müttefiki (İki taraflı oynama engeli!)
  if (toGS.primaryThreatId && !hasSharedWar) {
    const fromThreatRel = getRelation(state, fromId, toGS.primaryThreatId);
    if (fromThreatRel?.allied) {
      factors.push({
        label: `Üst Akıl: Baş Düşmanın (${NATIONS[toGS.primaryThreatId]?.name}) Müttefiki`,
        value: -38,
      });
    }
  }

  // 4) Stratejik Çıkar / Ortak Tehdit (ÇİFTE SAYIM YOK — sadece en güçlü tek stratejik bağ!)
  let hasStrategicReason = hasSharedWar || hasCommonHighAE;
  if (!hasSharedWar && toGS.primaryThreatId) {
    const tId = toGS.primaryThreatId;
    const tName = NATIONS[tId]?.name ?? tId;
    const fromAtWarWithTargetThreat = areAtWar(state, fromId, tId);
    const samePrimaryThreat = fromGS.primaryThreatId === tId || fromGS.secondaryThreatId === tId;

    if (fromAtWarWithTargetThreat) {
      factors.push({ label: `Üst Akıl: Baş Tehdidimizle (${tName}) Savaşta`, value: 34 });
      hasStrategicReason = true;
    } else if (samePrimaryThreat) {
      factors.push({ label: `Üst Akıl: Ortak Baş Tehdit (${tName})`, value: 30 });
      hasStrategicReason = true;
    } else if (toGS.needsAlly && fromPow >= getNationPower(state, tId) * 0.55) {
      const fromThreatScore = getRelation(state, fromId, tId)?.score ?? 0;
      if (fromThreatScore <= 5) {
        factors.push({ label: `Üst Akıl: ${tName} Karşısında Denge Ortağı`, value: 22 });
        hasStrategicReason = true;
      }
    }
  }

  if (!hasStrategicReason && toDoc?.id === 'survival_client' && toGS.needsAlly && fromPow >= toPow * 1.4) {
    factors.push({ label: 'Üst Akıl: Güçlü Koruyucu İhtiyacı', value: 18 });
    hasStrategicReason = true;
  }

  // 5) KESİN VETO: Stratejik çıkar / ortak tehdit yoksa sırf yüksek ilişkiyle ASLA ittifak kurulmaz!
  if (!hasStrategicReason) {
    factors.push({ label: 'Üst Akıl VETO: Stratejik Çıkar / Ortak Tehdit Yok', value: -100 });
    return {
      factors,
      hasStrategicReason: false,
      hardVeto: 'Ortak stratejik çıkar veya tehdit yok — sırf dostlukla ittifak kurulmaz.',
    };
  }

  // 6) Nüfuz Alanı Çatışması
  const sharedSpheres = getSharedSpheres(fromId, toId);
  if (sharedSpheres.length > 0 && toDoc?.id !== 'survival_client' && !hasSharedWar) {
    factors.push({
      label: `Nüfuz Alanı Çatışması (${SPHERE_LABELS[sharedSpheres[0]]})`,
      value: -14,
    });
  }

  // 7) Askerî Yük Kontrolü
  if (fromPow < toPow * 0.45 && !hasSharedWar) {
    factors.push({ label: 'Üst Akıl: Askerî Yük Riski (Zayıf Ordu)', value: -22 });
  }

  return { factors, hasStrategicReason, hardVeto: null };
}
