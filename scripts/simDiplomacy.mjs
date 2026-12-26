import { GameEngine } from '../dist/core/engine.js';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { runDiplomacyAI } from '../dist/core/systems/diplomacyAI.js';
import { runEconomyAI } from '../dist/core/systems/economyAI.js';
import { runTacticalAI } from '../dist/core/systems/tacticalAI.js';
import {
  countIndependentAllies,
  getContinentalHegemon,
  getGuaranteesBy,
  getRelation,
  isVassalOf,
} from '../dist/core/systems/diplomacy.js';

const RUNS = Number(process.argv[2] ?? 20);
const TURNS = Number(process.argv[3] ?? 40);

function median(arr) {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

const stats = {
  runs: RUNS,
  turnsPerRun: TURNS,
  initialWarsTotal: 0,
  warPairsOpened: 0,
  warPairsClosed: 0,
  endActiveWarsTotal: 0,
  accountingDiscrepancies: 0,
  warsByJoinKind: { primary: 0, ally: 0, coalition: 0, vassal: 0, guarantee: 0, ultimatum: 0, other: 0 },
  primaryWarsByCB: {},
  allWarsByCB: {},
  warDurations: [],
  coalitionConferenceCount: 0,
  coalitionRuns: 0,
  hegemonSeenRuns: 0,
  hegemonStoppedByCoalition: 0,
  hegemonEndCounts: {},
  hegemonMaxStreaks: [],
  vassalFlips: 0,
  militaryAccessDeals: 0,
  guaranteesSigned: 0,
  britSubsidies: 0,
  britCoalitionsLed: 0,
  britGuaranteesGiven: 0,
  planChangesTotal: 0,
  bankruptcyNationTurns: 0,
  totalNationTurns: 0,
  longestPeaceStreaks: [],
  trueDeadlockRuns: 0,
  ottomanFinalIndepAllies: 0,
  ottomanIsolatedRuns: 0,
  avgIndepAlliancesPerNation: 0,
  avgVassalLinksPerRun: 0,
  avgEndCities: {},
  minEndCities: {},
  maxEndCities: {},
  avgEndUnits: {},
  avgEndWarSupport: {},
  nationSurvivedRuns: {},
};

const t0 = Date.now();

for (let run = 0; run < RUNS; run++) {
  const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
  const pId = engine.state.playerNationId;

  // Canlı ilişki geçiş takibi (log metnine değil, DOĞRUDAN state.relations durumuna dayalı %100 kesin muhasebe!)
  const prevWarState = new Map();
  const prevWarTurns = new Map();
  let initWars = 0;
  for (const [k, r] of Object.entries(engine.state.relations)) {
    prevWarState.set(k, r.atWar);
    prevWarTurns.set(k, r.warTurns);
    if (r.atWar) initWars++;
  }
  stats.initialWarsTotal += initWars;

  const prevPlans = new Map();
  let runOpened = 0;
  let runClosed = 0;
  let runCoalitionSeen = false;
  let runBritLedCoalition = false;
  let runHegemonSeen = false;
  let runHegemonMaxStreak = 0;
  let runPeaceStreak = 0;
  let runMaxPeaceStreak = 0;
  let lastDiplomaticEventTurn = 1;

  const origAddLog = engine.addLog.bind(engine);
  engine.addLog = (msg) => {
    if (msg.includes('SAF DEĞİŞTİRME')) stats.vassalFlips++;
    if (msg.includes('Askerî Geçiş')) stats.militaryAccessDeals++;
    if (msg.includes('DENGE SÜBVANSİYONU')) stats.britSubsidies++;
    if (msg.includes('KOALİSYON BARIŞ KONFERANSI')) stats.coalitionConferenceCount++;
    if (msg.includes('BAĞIMSIZLIK GARANTİSİ')) {
      stats.guaranteesSigned++;
      if (msg.includes('Britanya,')) stats.britGuaranteesGiven++;
    }
    origAddLog(msg);
  };

  const syncRelationsDelta = (turn) => {
    for (const [k, r] of Object.entries(engine.state.relations)) {
      const wasAtWar = prevWarState.get(k) ?? false;
      if (!wasAtWar && r.atWar) {
        runOpened++;
        stats.warPairsOpened++;
        const jk = r.warJoinKind ?? 'other';
        stats.warsByJoinKind[jk] = (stats.warsByJoinKind[jk] ?? 0) + 1;
        const cb = r.casusBelli ?? 'unknown';
        stats.allWarsByCB[cb] = (stats.allWarsByCB[cb] ?? 0) + 1;
        if (jk === 'primary') {
          stats.primaryWarsByCB[cb] = (stats.primaryWarsByCB[cb] ?? 0) + 1;
        }
        lastDiplomaticEventTurn = turn;
      } else if (wasAtWar && !r.atWar) {
        runClosed++;
        stats.warPairsClosed++;
        stats.warDurations.push(Math.max(1, prevWarTurns.get(k) ?? 1));
        lastDiplomaticEventTurn = turn;
      }
      prevWarState.set(k, r.atWar);
      prevWarTurns.set(k, r.warTurns);
    }
  };

  for (let turn = 1; turn <= TURNS; turn++) {
    if (engine.state.winnerNationId) break;
    engine.state.activeEvent = null;
    engine.state.pendingOffer = null;

    engine.state.nations[pId].isAI = true;
    runDiplomacyAI(engine.state, pId, { addLog: (m) => engine.addLog(m) });
    syncRelationsDelta(turn);
    runEconomyAI(engine.state, pId, {
      setCityTax: (c, t) => engine.setCityTax(c, t),
      startConstruction: (c, b) => engine.startConstruction(c, b),
      recruitUnit: (c, u) => engine.recruitUnit(c, u),
      researchTech: (t) => engine.researchTech(t),
    });
    runTacticalAI(engine.state, pId, {
      moveUnit: (u, c) => engine.moveUnit(u, c),
      attackUnit: (a, d) => engine.attackUnit(a, d) !== null,
      setStance: (u, s) => engine.setStance(u, s),
    });
    engine.state.nations[pId].isAI = false;

    engine.endTurn();
    engine.state.activeEvent = null;
    engine.state.pendingOffer = null;
    syncRelationsDelta(turn);

    // Tur sonu makro ölçümler
    let activeNow = 0;
    for (const r of Object.values(engine.state.relations)) {
      if (r.atWar) activeNow++;
    }
    if (activeNow === 0) {
      runPeaceStreak++;
      if (runPeaceStreak > runMaxPeaceStreak) runMaxPeaceStreak = runPeaceStreak;
    } else {
      runPeaceStreak = 0;
    }

    if (engine.state.coalition) {
      runCoalitionSeen = true;
      if (engine.state.coalition.leaderId === 'britain') runBritLedCoalition = true;
    }
    const hegNow = getContinentalHegemon(engine.state);
    if (hegNow) {
      runHegemonSeen = true;
      const st = engine.state.hegemonTracker?.streak ?? 1;
      if (st > runHegemonMaxStreak) runHegemonMaxStreak = st;
    }

    for (const nid of engine.state.turnOrder) {
      const n = engine.state.nations[nid];
      stats.totalNationTurns++;
      if (n.gold < 20 && n.lastSummary.netGold < 0) stats.bankruptcyNationTurns++;
      const planSig = n.currentPlan ? `${n.currentPlan.type}:${n.currentPlan.targetId}:${n.currentPlan.createdTurn}` : 'none';
      if (prevPlans.has(nid) && prevPlans.get(nid) !== planSig) {
        stats.planChangesTotal++;
        lastDiplomaticEventTurn = turn;
      }
      prevPlans.set(nid, planSig);
    }
  }

  let endActive = 0;
  for (const r of Object.values(engine.state.relations)) {
    if (r.atWar) endActive++;
  }
  stats.endActiveWarsTotal += endActive;
  if (initWars + runOpened - runClosed !== endActive) {
    stats.accountingDiscrepancies++;
  }

  if (runCoalitionSeen) stats.coalitionRuns++;
  if (runBritLedCoalition) stats.britCoalitionsLed++;
  if (runHegemonSeen) {
    stats.hegemonSeenRuns++;
    stats.hegemonMaxStreaks.push(runHegemonMaxStreak);
    if (!getContinentalHegemon(engine.state) && runCoalitionSeen) {
      stats.hegemonStoppedByCoalition++;
    }
  }

  const endHeg = getContinentalHegemon(engine.state) ?? 'yok';
  stats.hegemonEndCounts[endHeg] = (stats.hegemonEndCounts[endHeg] ?? 0) + 1;
  stats.longestPeaceStreaks.push(runMaxPeaceStreak);
  if (TURNS - lastDiplomaticEventTurn >= 15 && endActive === 0) {
    stats.trueDeadlockRuns++;
  }

  // Bağımsız ittifaklar vs himaye bağları AYRI raporlanır!
  let indepTotal = 0;
  let vassalCount = 0;
  for (const nid of engine.state.turnOrder) {
    indepTotal += countIndependentAllies(engine.state, nid);
    if (engine.state.nations[nid].overlordId) vassalCount++;
  }
  stats.avgIndepAlliancesPerNation += indepTotal / engine.state.turnOrder.length;
  stats.avgVassalLinksPerRun += vassalCount;

  const otIndep = countIndependentAllies(engine.state, 'ottoman');
  stats.ottomanFinalIndepAllies += otIndep;
  if (otIndep === 0) stats.ottomanIsolatedRuns++;

  for (const nid of engine.state.turnOrder) {
    const cCount = Object.values(engine.state.cities).filter((c) => c.nationId === nid).length;
    const uCount = Object.values(engine.state.units).filter((u) => u.nationId === nid).length;
    const ws = engine.state.nations[nid].warSupport;
    stats.avgEndCities[nid] = (stats.avgEndCities[nid] ?? 0) + cCount;
    stats.minEndCities[nid] = Math.min(stats.minEndCities[nid] ?? 999, cCount);
    stats.maxEndCities[nid] = Math.max(stats.maxEndCities[nid] ?? 0, cCount);
    stats.avgEndUnits[nid] = (stats.avgEndUnits[nid] ?? 0) + uCount;
    stats.avgEndWarSupport[nid] = (stats.avgEndWarSupport[nid] ?? 0) + ws;
    if (cCount > 0 && !engine.state.nations[nid].overlordId) {
      stats.nationSurvivedRuns[nid] = (stats.nationSurvivedRuns[nid] ?? 0) + 1;
    }
  }
}

const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2);
const avgDur =
  stats.warDurations.length > 0
    ? (stats.warDurations.reduce((a, b) => a + b, 0) / stats.warDurations.length).toFixed(2)
    : '0';
const medDur = median(stats.warDurations).toFixed(1);
const maxDur = stats.warDurations.length > 0 ? Math.max(...stats.warDurations) : 0;

console.log(`\n=== DEMİR VE BARUT V3 — ${RUNS}x${TURNS} TUR DOĞRULANMIŞ OTONOM SİMÜLASYON (${elapsedSec}s) ===`);
console.log(
  `Muhasebe Doğrulama (Başlangıç + Açılan - Kapanan === Final): ` +
    `${(stats.initialWarsTotal / RUNS).toFixed(2)} + ${(stats.warPairsOpened / RUNS).toFixed(2)} - ${(stats.warPairsClosed / RUNS).toFixed(2)} = ${(stats.endActiveWarsTotal / RUNS).toFixed(2)} ` +
    `| Tutarsızlık: ${stats.accountingDiscrepancies}/${RUNS}`
);
console.log(`Açılan Savaş Çifti Dağılımı (Tür):`, stats.warsByJoinKind);
console.log(`Ana Savaş İlanı Casus Belli Dağılımı (primary):`, stats.primaryWarsByCB);
console.log(`Tüm Savaş Katılımları Casus Belli Dağılımı:`, stats.allWarsByCB);
console.log(`Savaş Süresi (tur): Ort ${avgDur} | Medyan ${medDur} | En Uzun ${maxDur}`);
console.log(
  `Koalisyon Kurulan Sefer: ${stats.coalitionRuns}/${RUNS} (%${Math.round((stats.coalitionRuns / RUNS) * 100)}) | ` +
    `Ortak Barış Konferansı: ${stats.coalitionConferenceCount}`
);
console.log(
  `Hegemon Görülen Sefer: ${stats.hegemonSeenRuns}/${RUNS} | Koalisyonla Durdurulan: ${stats.hegemonStoppedByCoalition}/${stats.hegemonSeenRuns} | ` +
    `Final Hegemon Dağılımı:`,
  stats.hegemonEndCounts
);
console.log(
  `Britanya Denge Karnesi -> Sübvansiyon: ${stats.britSubsidies} | Garanti: ${stats.britGuaranteesGiven} | Koalisyon Liderliği: ${stats.britCoalitionsLed}/${RUNS} sefer`
);
console.log(
  `Himaye Saf Değiştirme: ${stats.vassalFlips} | Süreli Geçiş: ${stats.militaryAccessDeals} | Toplam Garanti: ${stats.guaranteesSigned}`
);
console.log(
  `Devlet Başına Ort. BAĞIMSIZ İttifak: ${(stats.avgIndepAlliancesPerNation / RUNS).toFixed(2)} (Himaye ort: ${(stats.avgVassalLinksPerRun / RUNS).toFixed(2)}/sefer)`
);
console.log(
  `Osmanlı Bağımsız Müttefik: Ort ${(stats.ottomanFinalIndepAllies / RUNS).toFixed(2)} | Yalnız (0) Sefer: ${stats.ottomanIsolatedRuns}/${RUNS}`
);
console.log(
  `AI Plan Değişim Sıklığı: ${(stats.planChangesTotal / (RUNS * 10)).toFixed(2)} plan/devlet | ` +
    `İflas Oranı: %${((stats.bankruptcyNationTurns / Math.max(1, stats.totalNationTurns)) * 100).toFixed(2)}`
);
console.log(
  `En Uzun Barış Dönemi (Medyan/Max): ${median(stats.longestPeaceStreaks).toFixed(1)}t / ${Math.max(...stats.longestPeaceStreaks)}t | ` +
    `Gerçek Kilitlenme: ${stats.trueDeadlockRuns}/${RUNS}`
);

console.log('\nDevlet Bazlı Final Şehir (Ort [Min-Max]) | Birlik | Savaş Desteği | Bağımsız Kalma:');
for (const nid of Object.keys(stats.avgEndCities)) {
  const c = (stats.avgEndCities[nid] / RUNS).toFixed(1);
  const cMin = stats.minEndCities[nid];
  const cMax = stats.maxEndCities[nid];
  const u = (stats.avgEndUnits[nid] / RUNS).toFixed(1);
  const ws = (stats.avgEndWarSupport[nid] / RUNS).toFixed(0);
  const surv = Math.round(((stats.nationSurvivedRuns[nid] ?? 0) / RUNS) * 100);
  console.log(
    `  ${nid.padEnd(9)} -> ${c.padStart(4)} [${String(cMin).padStart(2)}-${String(cMax).padStart(2)}] şehir | ${u.padStart(4)} birlik | Destek ${ws.padStart(2)} | Bağımsız %${surv}`
  );
}
