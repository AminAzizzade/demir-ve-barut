import { ActiveResearch, EraNumber, GameState, NationRuntime, ResearchMilestoneState, TechDef } from '../types.js';
import { ERA_NAMES, TECHNOLOGIES } from '../../data/technologies.js';
import { NATIONS } from '../../data/nations.js';
import { RESEARCH_V4 } from '../../data/balanceV4.js';
import { getNationalDoctrineDef, NATIONAL_DOCTRINE_OPTIONS } from '../../data/balanceV5.js';
import { hasGreatProject } from './projects.js';

export function hasTech(state: GameState, nationId: string, techId: string): boolean {
  return state.nations[nationId]?.unlockedTechs.includes(techId) ?? false;
}

export function hasAnyTech(state: GameState, nationId: string, techIds: string[]): boolean {
  const unlocked = state.nations[nationId]?.unlockedTechs;
  if (!unlocked) return false;
  return techIds.some((id) => unlocked.includes(id));
}

export function getAvailableTechsForNation(nationId: string): TechDef[] {
  return Object.values(TECHNOLOGIES).filter((t) => !t.nationId || t.nationId === nationId);
}

/**
 * V5 §12.2 Araştırma Hızı (Üst Sınırsız Yumuşak Azalan Getiri):
 * - Sıfır bilim üretimi = 0 ilerleme.
 * - base <= 39 doğrudan alınır; 39 üstü yumuşak eğriyle 48'e kadar büyür (Üniversite/Doktrin katkısıyla 54).
 */
export function computeResearchRate(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  if (!nation) return 0;
  const sciIncome = nation.lastSummary?.scienceIncome ?? 0;
  if (sciIncome <= 0) return 0;
  const base =
    RESEARCH_V4.baseRate *
    Math.max(RESEARCH_V4.minRateFactor, Math.pow(sciIncome / RESEARCH_V4.refScienceIncome, RESEARCH_V4.exponent));
  let effective = base <= 39 ? base : 39 + (base - 39) * 0.35;
  effective = Math.min(48, effective);

  const doc = getNationalDoctrineDef(nation.selectedDoctrineId);
  if (doc?.effects.researchRateBonus) effective += doc.effects.researchRateBonus;
  if (hasGreatProject(state, nationId, 'grand_university')) effective += 4;

  return Math.round(Math.min(54, effective));
}

/** V5 §12.3: Büyük güç başına 3 alternatif Millî Doktrin seçimi */
export function selectNationalDoctrine(
  state: GameState,
  nationId: string,
  doctrineId: string
): { ok: boolean; log?: string; reason?: string } {
  const nation = state.nations[nationId];
  const opts = NATIONAL_DOCTRINE_OPTIONS[nationId];
  if (!nation || !opts) {
    return { ok: false, reason: 'Bu devlet için özel doktrin seçeneği bulunmuyor.' };
  }
  const chosen = opts.find((d) => d.id === doctrineId);
  if (!chosen) return { ok: false, reason: 'Geçersiz doktrin.' };
  if (nation.selectedDoctrineId && state.turn > 2) {
    return { ok: false, reason: 'Millî doktrin sefer başına bir kez belirlenir.' };
  }
  nation.selectedDoctrineId = chosen.id;
  return {
    ok: true,
    log: `📜 ${NATIONS[nationId].name}, "${chosen.name}" Millî Doktrinini benimsedi (${chosen.summary})!`,
  };
}

/** V5 §12.4: Teknoloji saldırı/savunma tavanına (%30 evrensel) göre gerçek net kazanç özeti */
export function getTechNetGainNote(state: GameState, nationId: string, techId: string): string | null {
  const def = TECHNOLOGIES[techId];
  if (!def || def.branch === 'national') return null;
  const unlocked = state.nations[nationId]?.unlockedTechs ?? [];
  const atkTechIds = ['inf_bayonet_training', 'inf_rifled_muskets', 'inf_advanced_weapons', 'cav_sabre_drill', 'cav_shock_tactics', 'art_steel_barrels', 'nav_gunnery'];
  const defTechIds = ['inf_advanced_drill', 'inf_modern_tactics', 'cmd_field_engineering', 'nav_armored_hulls'];

  if (atkTechIds.includes(techId)) {
    const ownedAtkCount = atkTechIds.filter((id) => unlocked.includes(id)).length;
    if (ownedAtkCount >= 4) {
      return '⚠ Evrensel saldırı tavanı (%30) yakın — birlik açılımı ve özel etkiler tam geçerlidir.';
    }
    return '✅ Tam net kazanç (Evrensel %30 saldırı tavanının altında).';
  }
  if (defTechIds.includes(techId)) {
    const ownedDefCount = defTechIds.filter((id) => unlocked.includes(id)).length;
    if (ownedDefCount >= 3) {
      return '⚠ Evrensel savunma tavanı (%30) yakın — ek yan etkiler tam uygulanır.';
    }
    return '✅ Tam net kazanç (Evrensel %30 savunma tavanının altında).';
  }
  return null;
}

const ERA_TECH_COST_SCALE: Record<EraNumber, number> = {
  1: 0.65,
  2: 0.68,
  3: 0.58,
  4: 0.65,
};

/** Senaryo ölçeğine, çağ temposuna ve ilk teknoloji indirimine göre etkili bilim maliyeti */
/** V14: Devletin aynı anda yürütebileceği araştırma slotu sayısı (1 → 2 → 3) */
export function getResearchSlotCapacity(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  if (!nation) return 1;
  const cities = Object.values(state.cities).filter((c) => c.nationId === nationId);
  const academies = cities.filter((c) => c.buildings.includes('academy')).length;
  const universities = cities.filter((c) => c.buildings.includes('university')).length;
  let slots = 1;
  if (universities >= 1 || (nation.era >= 2 && academies >= 2)) slots = 2;
  if (hasGreatProject(state, nationId, 'grand_university') || (nation.era >= 3 && universities >= 2)) slots = 3;
  return slots;
}

/** V14: Aktif araştırma listesini döner (eski activeResearch alanı ile tam uyumlu) */
export function getActiveResearches(nation: NationRuntime | undefined): ActiveResearch[] {
  if (!nation) return [];
  if (Array.isArray(nation.activeResearches)) return nation.activeResearches;
  return nation.activeResearch ? [nation.activeResearch] : [];
}

/** V14: Paralel araştırma slot başına hız (1 slot %100, 2 slot her biri %60 = %120 toplam, 3 slot her biri %45 = %135 toplam) */
export function getPerSlotResearchRate(state: GameState, nationId: string, activeCount?: number): number {
  const rate = computeResearchRate(state, nationId);
  if (rate <= 0) return 0;
  const n = activeCount ?? Math.max(1, getActiveResearches(state.nations[nationId]).length);
  const mult = n <= 1 ? 1.0 : n === 2 ? 0.6 : 0.45;
  return Math.max(1, Math.round(rate * mult));
}

export function countNationsWithTech(state: GameState, techId: string, excludeNationId?: string): number {
  if (state.techSpread) {
    const own = excludeNationId !== undefined && hasTech(state, excludeNationId, techId);
    return (state.techSpread[techId] ?? 0) - Number(own);
  }
  let count = 0;
  for (const [id, n] of Object.entries(state.nations)) {
    if (id === excludeNationId) continue;
    if (n.unlockedTechs.includes(techId)) count++;
  }
  return count;
}

export function getEffectiveTechScienceCost(state: GameState, nationId: string, techId: string): number {
  const def = TECHNOLOGIES[techId];
  if (!def) return 999;
  const nation = state.nations[nationId];
  const isFirst = (nation?.unlockedTechs.length ?? 0) === 0 && def.era === 1;
  let base = isFirst
    ? RESEARCH_V4.firstTechScienceCost
    : Math.round(def.scienceCost * (ERA_TECH_COST_SCALE[def.era] ?? 1));
  if (state.scenarioScale === 'short') {
    base = Math.max(25, Math.round(base * RESEARCH_V4.shortScenarioCostScale));
  }
  if (def.branch === 'naval' && NATIONS[nationId]?.navalTechDiscount) {
    base = Math.max(20, Math.round(base * (1 - NATIONS[nationId].navalTechDiscount!)));
  }
  if ((def.branch === 'artillery' || def.branch === 'command') && NATIONS[nationId]?.artilleryCommandTechDiscount) {
    base = Math.max(20, Math.round(base * (1 - NATIONS[nationId].artilleryCommandTechDiscount!)));
  }
  // V14: Teknoloji yayılması — Avrupa'da 2+ devlet keşfettiyse -%10, 4+ devlet keşfettiyse -%18 maliyet indirimi
  if (!def.nationId) {
    const knownByOthers = countNationsWithTech(state, techId, nationId);
    if (knownByOthers >= 4) base = Math.max(20, Math.round(base * 0.82));
    else if (knownByOthers >= 2) base = Math.max(20, Math.round(base * 0.9));
  }
  // §14 Askerî başarı hızlandırması (en fazla %30)
  const boostPct = Math.min(
    RESEARCH_V4.maxMilestoneSpeedup,
    nation?.researchMilestones?.branchBoostPct?.[def.branch] ?? 0
  );
  return Math.max(20, Math.round(base * (1 - boostPct)));
}

/** Teknoloji için tek seferlik altın yatırımı (daha önce ödendiyse 0) */
export function getEffectiveTechGoldCost(state: GameState, nationId: string, techId: string): number {
  const def = TECHNOLOGIES[techId];
  if (!def) return 0;
  const nation = state.nations[nationId];
  if (nation?.paidTechIds?.includes(techId)) return 0;
  let raw = def.goldCost ?? 0;
  if (def.branch === 'naval' && NATIONS[nationId]?.navalTechDiscount) {
    raw = Math.round(raw * (1 - NATIONS[nationId].navalTechDiscount!));
  }
  if ((def.branch === 'artillery' || def.branch === 'command') && NATIONS[nationId]?.artilleryCommandTechDiscount) {
    raw = Math.round(raw * (1 - NATIONS[nationId].artilleryCommandTechDiscount!));
  }
  return state.scenarioScale === 'short' ? Math.round(raw * 0.4) : raw;
}

/** Çağ geçiş şartları (§11.5: Büyük Avrupa 6/7/8, Kısa Senaryo 3/3/3 + en az 2 dal!) */
export function getEraRequirement(
  state: GameState,
  targetEra: 2 | 3 | 4
): { requiredCount: number; prevEra: EraNumber; minBranches: number } {
  const isShort = state.scenarioScale === 'short';
  const reqMap = isShort ? RESEARCH_V4.eraUnlockCountsShort : RESEARCH_V4.eraUnlockCountsGrand;
  return {
    requiredCount: reqMap[targetEra],
    prevEra: (targetEra - 1) as EraNumber,
    minBranches: 2,
  };
}

export function getEraProgressInfo(
  state: GameState,
  nationId: string,
  targetEra: 2 | 3 | 4
): { count: number; required: number; branches: number; minBranches: number; unlocked: boolean } {
  const req = getEraRequirement(state, targetEra);
  const unlocked = state.nations[nationId]?.unlockedTechs ?? [];
  const prevTechs = unlocked.map((id) => TECHNOLOGIES[id]).filter((t): t is TechDef => Boolean(t && t.era === req.prevEra));
  const distinctBranches = new Set(prevTechs.map((t) => t.branch)).size;
  return {
    count: prevTechs.length,
    required: req.requiredCount,
    branches: distinctBranches,
    minBranches: req.minBranches,
    unlocked: prevTechs.length >= req.requiredCount && distinctBranches >= req.minBranches,
  };
}

export function isEraUnlocked(state: GameState, nationId: string, era: EraNumber): boolean {
  if (era === 1) return true;
  if (era === 2) return getEraProgressInfo(state, nationId, 2).unlocked;
  if (era === 3) return isEraUnlocked(state, nationId, 2) && getEraProgressInfo(state, nationId, 3).unlocked;
  return isEraUnlocked(state, nationId, 3) && getEraProgressInfo(state, nationId, 4).unlocked;
}

// Dal geçişi ulusal doktrinlerden ve ülkenin genel çağ eşiğinden bağımsızdır.
const militaryBranches = new Set<TechDef['branch']>([
  'infantry', 'skirmisher', 'cavalry', 'artillery', 'naval', 'command', 'logistics',
]);
const prerequisites = new Map<string, readonly string[]>();
for (const tech of Object.values(TECHNOLOGIES)) {
  const ids = new Set(tech.requires);
  if (!tech.nationId && militaryBranches.has(tech.branch) && tech.era > 1) {
    // Eski kayıtlarda daha erken çağlarda da eksikler bulunabilir.
    for (const prev of Object.values(TECHNOLOGIES)) {
      if (!prev.nationId && prev.branch === tech.branch && prev.era < tech.era) ids.add(prev.id);
    }
  }
  prerequisites.set(tech.id, [...ids]);
}

export function getTechPrerequisiteIds(techId: string): readonly string[] {
  return prerequisites.get(techId) ?? [];
}

export function getMissingPrereqs(state: GameState, nationId: string, techId: string): TechDef[] {
  const unlocked = state.nations[nationId]?.unlockedTechs ?? [];
  return getTechPrerequisiteIds(techId)
    .filter((reqId) => !unlocked.includes(reqId))
    .map((reqId) => TECHNOLOGIES[reqId])
    .filter((t): t is TechDef => Boolean(t));
}

export function estimateTechTurnsRemaining(state: GameState, nationId: string, techId: string): number {
  const nation = state.nations[nationId];
  const active = getActiveResearches(nation);
  const slotCount = active.some((a) => a.techId === techId)
    ? active.length
    : Math.min(getResearchSlotCapacity(state, nationId), active.length + 1);
  const rate = Math.max(1, getPerSlotResearchRate(state, nationId, Math.max(1, slotCount)));
  const target = getEffectiveTechScienceCost(state, nationId, techId);
  const saved = nation?.techProgress?.[techId] ?? 0;
  return Math.max(1, Math.ceil(Math.max(0, target - saved) / rate));
}

export function canResearchTech(state: GameState, nationId: string, techId: string): boolean {
  const def = TECHNOLOGIES[techId];
  const nation = state.nations[nationId];
  if (!def || !nation) return false;
  if (def.nationId && def.nationId !== nationId) return false;
  if (nation.unlockedTechs.includes(techId)) return false;
  if (getActiveResearches(nation).some((a) => a.techId === techId)) return false;
  if (!isEraUnlocked(state, nationId, def.era)) return false;
  if (getMissingPrereqs(state, nationId, techId).length > 0) return false;
  const goldNeed = getEffectiveTechGoldCost(state, nationId, techId);
  return nation.gold >= goldNeed;
}

/**
 * V4/V14 Çoklu Slotlu Araştırma Başlat / Değiştir:
 * - Boş araştırma slotu varsa yeni teknolojiyi paralel slota ekler (en fazla 3 slot).
 * - Tüm slotlar doluysa son slotun ilerlemesini `techProgress` içine güvenle saklayıp değiştirir.
 * - Altın yatırımı teknoloji başına yalnızca 1 kez ödenir (`paidTechIds`).
 */
export function startTechResearch(state: GameState, nationId: string, techId: string): string | null {
  if (!canResearchTech(state, nationId, techId)) return null;
  const def = TECHNOLOGIES[techId];
  const nation = state.nations[nationId];
  if (!nation.techProgress) nation.techProgress = {};
  if (!nation.paidTechIds) nation.paidTechIds = [];

  const list = getActiveResearches(nation).slice();
  const capacity = getResearchSlotCapacity(state, nationId);

  if (list.length >= capacity) {
    const replaced = list.pop();
    if (replaced && replaced.progress !== undefined) {
      nation.techProgress[replaced.techId] = replaced.progress;
    }
  }

  const goldCost = getEffectiveTechGoldCost(state, nationId, techId);
  if (goldCost > 0) {
    nation.gold -= goldCost;
    nation.paidTechIds.push(techId);
  }

  const targetCost = getEffectiveTechScienceCost(state, nationId, techId);
  const savedProgress = nation.techProgress[techId] ?? 0;
  const nextCount = list.length + 1;
  const rate = Math.max(1, getPerSlotResearchRate(state, nationId, nextCount));
  const remTurns = Math.max(1, Math.ceil(Math.max(0, targetCost - savedProgress) / rate));

  list.push({
    techId,
    progress: savedProgress,
    targetCost,
    turnsRemaining: remTurns,
    totalTurns: Math.max(1, Math.ceil(targetCost / rate)),
  });
  nation.activeResearches = list;
  nation.activeResearch = list[0] ?? null;

  const slotTag = capacity > 1 ? ` [Slot ${list.length}/${capacity}]` : '';
  return `📘 ${NATIONS[nationId].name}, "${def.name}" araştırmasını başlattı${slotTag} (~${remTurns} tur${goldCost > 0 ? `, -${goldCost} altın` : ''}).`;
}

/** Tur başında etkili bilim hızına göre TÜM aktif araştırma slotlarını paralel ilerletir + Bilim Yarışı ödülleri */
export function processTurnTech(state: GameState, nationId: string): { log: string | null; eraReached?: EraNumber } {
  const nation = state.nations[nationId];
  if (!nation) return { log: null };
  const activeList = getActiveResearches(nation).slice();
  if (activeList.length === 0) return { log: null };

  const baseRate = computeResearchRate(state, nationId);
  const perSlotRate = getPerSlotResearchRate(state, nationId, activeList.length);
  const remaining: ActiveResearch[] = [];
  const logs: string[] = [];
  let eraReached: EraNumber | undefined;
  if (!nation.techProgress) nation.techProgress = {};

  for (const item of activeList) {
    const techId = item.techId;
    const def = TECHNOLOGIES[techId];
    if (!def) continue;

    if (getMissingPrereqs(state, nationId, techId).length) {
      nation.techProgress[techId] = item.progress ?? nation.techProgress[techId] ?? 0;
      logs.push(`🔒 ${def.name} duraklatıldı. Önce eksik araştırmaları tamamlayın. İlerleme korundu.`);
      continue;
    }

    if (baseRate <= 0) {
      remaining.push(item);
      continue;
    }

    const targetCost = getEffectiveTechScienceCost(state, nationId, techId);
    const nextProgress = (item.progress ?? nation.techProgress[techId] ?? 0) + perSlotRate;
    nation.techProgress[techId] = nextProgress;
    item.progress = nextProgress;
    item.targetCost = targetCost;

    if (nextProgress < targetCost) {
      item.turnsRemaining = Math.max(1, Math.ceil((targetCost - nextProgress) / perSlotRate));
      remaining.push(item);
      continue;
    }

    // Teknoloji tamamlandı!
    delete nation.techProgress[techId];
    if (!nation.unlockedTechs.includes(techId)) {
      nation.unlockedTechs.push(techId);
    }

    // V14: Avrupa Bilim Yarışı — İlk keşif ödülü!
    let raceMsg = '';
    if (!def.nationId && state.turn > 1) {
      state.firstTechDiscoverers ??= {};
      if (!state.firstTechDiscoverers[techId]) {
        state.firstTechDiscoverers[techId] = nationId;
        const reward = 80 * def.era;
        nation.gold += reward;
        nation.reputation = Math.min(100, (nation.reputation ?? 70) + 2);
        raceMsg = ` 🏆 Avrupa’da İLK KEŞİF (+${reward} altın)!`;
      }
    }

    let eraMsg = '';
    for (const candEra of [2, 3, 4] as const) {
      if (nation.era < candEra && isEraUnlocked(state, nationId, candEra)) {
        nation.era = candEra;
        eraReached = candEra;
        state.firstEraDiscoverers ??= {};
        let firstEraBonus = '';
        if (state.turn > 1 && !state.firstEraDiscoverers[candEra]) {
          state.firstEraDiscoverers[candEra] = nationId;
          const eraGold = 120 * candEra;
          nation.gold += eraGold;
          firstEraBonus = ` (🌟 Avrupa’da İLK · +${eraGold} altın!)`;
        }
        eraMsg = ` — 🌟 ${ERA_NAMES[candEra]} BAŞLADI!${firstEraBonus}`;
      }
    }

    logs.push(`🎓 ${NATIONS[nationId].name}, "${def.name}" teknolojisini tamamladı!${raceMsg}${eraMsg}`);
  }

  nation.activeResearches = remaining;
  nation.activeResearch = remaining[0] ?? null;

  return {
    log: logs.length > 0 ? logs.join(' ') : null,
    eraReached,
  };
}

// ===== §14 ASKERÎ BAŞARILARLA ARAŞTIRMA HIZLANDIRMASI =====

function ensureMilestones(state: GameState, nationId: string): ResearchMilestoneState {
  const n = state.nations[nationId];
  if (!n.researchMilestones) {
    n.researchMilestones = {
      infantryWins: 0,
      artilleryFortAssists: 0,
      navalWins: 0,
      veteransCreated: 0,
      capitalDefended: 0,
      industryHubCreated: 0,
      claimedIds: [],
      branchBoostPct: {},
    };
  }
  return n.researchMilestones;
}

export type MilestoneEventKind =
  | 'infantry_win'
  | 'artillery_fort_assist'
  | 'naval_win'
  | 'veteran_created'
  | 'capital_defended'
  | 'industry_hub';

export function recordResearchMilestone(
  state: GameState,
  nationId: string,
  kind: MilestoneEventKind
): string | null {
  const m = ensureMilestones(state, nationId);
  const addBoost = (id: string, branch: string, pct: number, label: string): string | null => {
    if (m.claimedIds.includes(id)) return null;
    m.claimedIds.push(id);
    m.branchBoostPct[branch] = Math.min(RESEARCH_V4.maxMilestoneSpeedup, (m.branchBoostPct[branch] ?? 0) + pct);
    return `🏅 ARAŞTIRMA BAŞARISI (${NATIONS[nationId].name}): ${label} → +%${Math.round(pct * 100)} araştırma hızı!`;
  };

  if (kind === 'infantry_win') {
    m.infantryWins += 1;
    if (m.infantryWins >= 5) {
      return addBoost('ms_inf_5', 'infantry', 0.1, 'Piyadeyle 5 muharebe zaferi');
    }
  } else if (kind === 'artillery_fort_assist') {
    m.artilleryFortAssists += 1;
    if (m.artilleryFortAssists >= 3) {
      return addBoost('ms_art_3', 'artillery', 0.15, 'Topçuyla 3 kale kuşatması katkısı');
    }
  } else if (kind === 'naval_win') {
    m.navalWins += 1;
    if (m.navalWins >= 1) {
      return addBoost('ms_nav_1', 'naval', 0.1, 'Deniz muharebesi zaferi');
    }
  } else if (kind === 'veteran_created') {
    m.veteransCreated += 1;
    if (m.veteransCreated >= 1) {
      return addBoost('ms_vet_1', 'command', 0.1, 'İlk Veteran birlik terfisi');
    }
  } else if (kind === 'capital_defended') {
    m.capitalDefended += 1;
    if (m.capitalDefended >= 1) {
      return addBoost('ms_cap_1', 'infantry', 0.15, 'Başkent başarıyla savunuldu');
    }
  } else if (kind === 'industry_hub') {
    m.industryHubCreated += 1;
    if (m.industryHubCreated >= 1) {
      return addBoost('ms_ind_1', 'industry', 0.1, 'Sanayi Merkezi şehri kuruldu');
    }
  }
  return null;
}

/** Ön koşul grafında döngü olmadığını doğrulayan yardımcı (testler için) */
export function hasTechCycle(): boolean {
  const visited = new Set<string>();
  const stack = new Set<string>();
  const dfs = (id: string): boolean => {
    if (stack.has(id)) return true;
    if (visited.has(id)) return false;
    visited.add(id);
    stack.add(id);
    for (const req of getTechPrerequisiteIds(id)) {
      if (!TECHNOLOGIES[req] || dfs(req)) return true;
    }
    stack.delete(id);
    return false;
  };
  return Object.keys(TECHNOLOGIES).some((id) => dfs(id));
}
