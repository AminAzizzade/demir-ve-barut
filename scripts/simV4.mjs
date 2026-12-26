import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../dist/core/engine.js';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { createRhineScenario } from '../dist/data/scenarios/rhineFrontier.js';
import { runDiplomacyAI } from '../dist/core/systems/diplomacyAI.js';
import { runEconomyAI } from '../dist/core/systems/economyAI.js';
import { runTacticalAI } from '../dist/core/systems/tacticalAI.js';
import { refreshSupplyPaths } from '../dist/core/systems/supply.js';
import { previewNationEconomy } from '../dist/core/systems/economy.js';
import { UNIT_TYPES } from '../dist/data/units.js';

const GREAT_POWERS = new Set(['ottoman', 'france', 'britain', 'prussia', 'russia', 'austria']);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.floor((s.length - 1) * p));
  return s[idx];
}

function avg(arr) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function runSingleSimulation(scenario, turns, seed) {
  const origRandom = Math.random;
  const rng = mulberry32(seed);
  Math.random = rng;

  const initState =
    scenario === 'rhine'
      ? createRhineScenario('prussia', 'normal')
      : createGrandEuropeScenario('ottoman', 'normal');
  const engine = new GameEngine(initState);
  const pId = engine.state.playerNationId;

  const res = {
    totalTurnsSimulated: 0,
    turnTimesMs: [],
    t30GPReserves: { gold: [], manpower: [], industry: [] },
    endReservesByNation: {},
    netGoldSamples: [],
    upkeepRatioSamples: [],
    bankruptcyNationTurns: 0,
    totalNationTurns: 0,
    nationsEverBankrupt: 0,
    nationsRecoveredFromBankruptcy: 0,
    eraReachTurns: { 2: [], 3: [], 4: [] },
    eraReachedCount: { 2: 0, 3: 0, 4: 0 },
    totalNationSlots: engine.state.turnOrder.length,
    unlockedTechCounts: [],
    unlockedNationalTechCounts: [],
    producedByClass: { infantry: 0, skirmisher: 0, cavalry: 0, artillery: 0, naval: 0, depot: 0, national_elite: 0 },
    modernizationsTotal: 0,
    veteransAtEndTotal: 0,
    guardsAtEndTotal: 0,
    hiredGeneralsEndTotal: 0,
    activeSkillsUsedTotal: 0,
    heavyBarragesUsedTotal: 0,
    facilitiesAtEndTotal: 0,
    facilityLevelsSum: 0,
    shipyardsAtEndTotal: 0,
    shipyardLevelsSum: 0,
    shipsProducedTotal: 0,
    cityLevelsEnd: [],
    specializationsEndTotal: 0,
    survivalByNation: {},
    initialWarsTotal: 0,
    warPairsOpened: 0,
    warPairsClosed: 0,
    endActiveWarsTotal: 0,
    accountingDiscrepancies: 0,
    warDurations: [],
  };

  const prevWar = new Map();
  const prevWarTurns = new Map();
  let initWars = 0;
  for (const [k, r] of Object.entries(engine.state.relations)) {
    prevWar.set(k, r.atWar);
    prevWarTurns.set(k, r.warTurns);
    if (r.atWar) initWars++;
  }
  res.initialWarsTotal = initWars;
  let runOpened = 0;
  let runClosed = 0;

  const seenUnitIds = new Set(Object.keys(engine.state.units));
  const eraReachedRun = {};
  const everBankruptRun = new Set();
  for (const nid of engine.state.turnOrder) {
    eraReachedRun[nid] = { 2: false, 3: false, 4: false };
  }

  const origUpgrade = engine.startUnitUpgrade.bind(engine);
  engine.startUnitUpgrade = (uid) => {
    const ok = origUpgrade(uid);
    if (ok) res.modernizationsTotal++;
    return ok;
  };
  const origSkill = engine.useGeneralSkill.bind(engine);
  engine.useGeneralSkill = (uid) => {
    const ok = origSkill(uid);
    if (ok) res.activeSkillsUsedTotal++;
    return ok;
  };
  const origBarrage = engine.useArtilleryBarrage.bind(engine);
  engine.useArtilleryBarrage = (uid, coord) => {
    const ok = origBarrage(uid, coord);
    if (ok) res.heavyBarragesUsedTotal++;
    return ok;
  };

  const syncRelations = () => {
    for (const [k, r] of Object.entries(engine.state.relations)) {
      const was = prevWar.get(k) ?? false;
      if (!was && r.atWar) {
        runOpened++;
        res.warPairsOpened++;
      } else if (was && !r.atWar) {
        runClosed++;
        res.warPairsClosed++;
        res.warDurations.push(Math.max(1, prevWarTurns.get(k) ?? 1));
      }
      prevWar.set(k, r.atWar);
      prevWarTurns.set(k, r.warTurns);
    }
  };

  const scanNewUnits = () => {
    for (const u of Object.values(engine.state.units)) {
      if (!seenUnitIds.has(u.id)) {
        seenUnitIds.add(u.id);
        const def = UNIT_TYPES[u.typeId];
        if (!def) continue;
        res.producedByClass[def.unitClass] = (res.producedByClass[def.unitClass] ?? 0) + 1;
        if (def.nationId) res.producedByClass.national_elite++;
        if (def.unitClass === 'naval') res.shipsProducedTotal++;
      }
    }
  };

  for (let turn = 1; turn <= turns; turn++) {
    if (engine.state.winnerNationId) break;
    const tTurn0 = performance.now();

    engine.state.activeEvent = null;
    engine.state.pendingOffer = null;
    runDiplomacyAI(engine.state, pId, { addLog: (m) => engine.addLog(m) }, rng);
    runEconomyAI(engine.state, pId, {
      setCityTax: (c, t) => engine.setCityTax(c, t),
      startConstruction: (c, b) => engine.startConstruction(c, b),
      upgradeCity: (c) => engine.upgradeCity(c),
      setCitySpecialization: (c, s) => engine.setCitySpecialization(c, s),
      recruitUnit: (c, u) => engine.recruitUnit(c, u),
      researchTech: (t) => engine.researchTech(t),
      buildArtilleryFacility: (coord) => engine.buildArtilleryFacility(coord),
      upgradeArtilleryFacility: (fid) => engine.upgradeArtilleryFacility(fid),
      queueArtillery: (fid, u) => engine.queueArtillery(fid, u),
      upgradeShipyard: (c) => engine.upgradeShipyard(c),
      queueNavalUnit: (c, u) => engine.queueNavalUnit(c, u),
      startUnitUpgrade: (uid) => engine.startUnitUpgrade(uid),
      assignGeneral: (uid, gid) => (gid ? engine.assignGeneral(uid, gid) : engine.unassignGeneral(uid)),
      repairFort: (c) => engine.repairFort(c),
    });
    runTacticalAI(engine.state, pId, {
      moveUnit: (u, c) => engine.moveUnit(u, c),
      attackUnit: (a, d) => engine.attackUnit(a, d, rng) !== null,
      setStance: (u, s) => engine.setStance(u, s),
      useGeneralSkill: (u) => engine.useGeneralSkill(u),
      useArtilleryBarrage: (u, c) => engine.useArtilleryBarrage(u, c),
    });
    refreshSupplyPaths(engine.state, pId);
    engine.state.nations[pId].lastSummary = previewNationEconomy(engine.state, pId);

    engine.endTurn();
    res.turnTimesMs.push(performance.now() - tTurn0);
    res.totalTurnsSimulated++;

    syncRelations();
    scanNewUnits();

    const aliveNations = new Set(Object.values(engine.state.cities).map((c) => c.nationId));
    for (const nid of engine.state.turnOrder) {
      if (!aliveNations.has(nid)) continue;
      const n = engine.state.nations[nid];
      res.totalNationTurns++;
      const sum = n.lastSummary;
      if (sum) {
        res.netGoldSamples.push(sum.netGold);
        if (sum.goldIncome > 0) res.upkeepRatioSamples.push(sum.upkeep / sum.goldIncome);
      }
      if ((n.bankruptcyTurns ?? 0) > 0) {
        res.bankruptcyNationTurns++;
        everBankruptRun.add(nid);
      }

      for (const eraNum of [2, 3, 4]) {
        if (n.era >= eraNum && !eraReachedRun[nid][eraNum]) {
          eraReachedRun[nid][eraNum] = true;
          res.eraReachedCount[eraNum]++;
          res.eraReachTurns[eraNum].push(turn);
        }
      }

      if (turn === 30 && GREAT_POWERS.has(nid)) {
        res.t30GPReserves.gold.push(n.gold);
        res.t30GPReserves.manpower.push(n.manpower);
        res.t30GPReserves.industry.push(n.industry);
      }
    }
  }

  const endActive = Object.values(engine.state.relations).filter((r) => r.atWar).length;
  res.endActiveWarsTotal = endActive;
  if (initWars + runOpened - runClosed !== endActive) {
    res.accountingDiscrepancies = 1;
  }

  const aliveEnd = new Set(Object.values(engine.state.cities).map((c) => c.nationId));
  for (const nid of everBankruptRun) {
    res.nationsEverBankrupt++;
    if (aliveEnd.has(nid) && (engine.state.nations[nid].bankruptcyTurns ?? 0) === 0) {
      res.nationsRecoveredFromBankruptcy++;
    }
  }

  for (const nid of engine.state.turnOrder) {
    const n = engine.state.nations[nid];
    res.endReservesByNation[nid] = { gold: [], manpower: [], industry: [] };
    res.survivalByNation[nid] = aliveEnd.has(nid) ? 1 : 0;
    if (aliveEnd.has(nid)) {
      res.endReservesByNation[nid].gold.push(n.gold);
      res.endReservesByNation[nid].manpower.push(n.manpower);
      res.endReservesByNation[nid].industry.push(n.industry);
    }
    res.unlockedTechCounts.push(n.unlockedTechs.length);
    const natCount = n.unlockedTechs.filter((tid) => tid.startsWith(`${nid.slice(0, 2)}_`) || tid.startsWith('uk_')).length;
    res.unlockedNationalTechCounts.push(natCount);
    res.hiredGeneralsEndTotal += (n.hiredGenerals ?? []).length;
  }

  for (const u of Object.values(engine.state.units)) {
    if (u.xp >= 120) res.veteransAtEndTotal++;
    if (u.xp >= 200) res.guardsAtEndTotal++;
  }
  for (const f of Object.values(engine.state.facilities ?? {})) {
    res.facilitiesAtEndTotal++;
    res.facilityLevelsSum += f.level;
  }
  for (const c of Object.values(engine.state.cities)) {
    res.cityLevelsEnd.push(c.level);
    if (c.specialization) res.specializationsEndTotal++;
    if (c.isPort && (c.shipyardLevel ?? 0) > 0) {
      res.shipyardsAtEndTotal++;
      res.shipyardLevelsSum += c.shipyardLevel;
    }
  }

  Math.random = origRandom;
  return res;
}

if (!isMainThread) {
  const { scenario, turns, seeds } = workerData;
  const results = seeds.map((seed) => runSingleSimulation(scenario, turns, seed));
  parentPort.postMessage(results);
} else {
  const SCENARIO = process.argv[2] ?? 'grand';
  const RUNS = Number(process.argv[3] ?? 10);
  const TURNS = Number(process.argv[4] ?? 30);
  const BASE_SEED = Number(process.argv[5] ?? 20260401);
  const WORKERS = Math.min(RUNS, Number(process.argv[6] ?? Math.max(1, Math.min(6, os.cpus().length - 1))));

  const tStartAll = Date.now();
  const allSeeds = Array.from({ length: RUNS }, (_, i) => BASE_SEED + i * 7919);

  let runResults = [];
  if (WORKERS <= 1 || (SCENARIO === 'rhine' && RUNS <= 30)) {
    runResults = allSeeds.map((seed) => runSingleSimulation(SCENARIO, TURNS, seed));
  } else {
    const chunks = Array.from({ length: WORKERS }, () => []);
    allSeeds.forEach((s, i) => chunks[i % WORKERS].push(s));
    const scriptFile = fileURLToPath(import.meta.url);
    const promises = chunks
      .filter((c) => c.length > 0)
      .map(
        (seeds) =>
          new Promise((resolve, reject) => {
            const w = new Worker(scriptFile, { workerData: { scenario: SCENARIO, turns: TURNS, seeds } });
            w.on('message', resolve);
            w.on('error', reject);
          })
      );
    const settled = await Promise.all(promises);
    for (const part of settled) runResults.push(...part);
  }

  // Tüm sefer sonuçlarını birleştir
  const m = {
    totalTurnsSimulated: 0,
    turnTimesMs: [],
    t30GPReserves: { gold: [], manpower: [], industry: [] },
    endReservesByNation: {},
    netGoldSamples: [],
    upkeepRatioSamples: [],
    bankruptcyNationTurns: 0,
    totalNationTurns: 0,
    nationsEverBankrupt: 0,
    nationsRecoveredFromBankruptcy: 0,
    eraReachTurns: { 2: [], 3: [], 4: [] },
    eraReachedCount: { 2: 0, 3: 0, 4: 0 },
    totalNationSlots: 0,
    unlockedTechCounts: [],
    unlockedNationalTechCounts: [],
    producedByClass: { infantry: 0, skirmisher: 0, cavalry: 0, artillery: 0, naval: 0, depot: 0, national_elite: 0 },
    modernizationsTotal: 0,
    veteransAtEndTotal: 0,
    guardsAtEndTotal: 0,
    hiredGeneralsEndTotal: 0,
    activeSkillsUsedTotal: 0,
    heavyBarragesUsedTotal: 0,
    facilitiesAtEndTotal: 0,
    facilityLevelsSum: 0,
    shipyardsAtEndTotal: 0,
    shipyardLevelsSum: 0,
    shipsProducedTotal: 0,
    cityLevelsEnd: [],
    specializationsEndTotal: 0,
    survivalByNation: {},
    initialWarsTotal: 0,
    warPairsOpened: 0,
    warPairsClosed: 0,
    endActiveWarsTotal: 0,
    accountingDiscrepancies: 0,
    warDurations: [],
  };

  for (const r of runResults) {
    m.totalTurnsSimulated += r.totalTurnsSimulated;
    m.turnTimesMs.push(...r.turnTimesMs);
    m.t30GPReserves.gold.push(...r.t30GPReserves.gold);
    m.t30GPReserves.manpower.push(...r.t30GPReserves.manpower);
    m.t30GPReserves.industry.push(...r.t30GPReserves.industry);
    m.netGoldSamples.push(...r.netGoldSamples);
    m.upkeepRatioSamples.push(...r.upkeepRatioSamples);
    m.bankruptcyNationTurns += r.bankruptcyNationTurns;
    m.totalNationTurns += r.totalNationTurns;
    m.nationsEverBankrupt += r.nationsEverBankrupt;
    m.nationsRecoveredFromBankruptcy += r.nationsRecoveredFromBankruptcy;
    for (const e of [2, 3, 4]) {
      m.eraReachTurns[e].push(...r.eraReachTurns[e]);
      m.eraReachedCount[e] += r.eraReachedCount[e];
    }
    m.totalNationSlots += r.totalNationSlots;
    m.unlockedTechCounts.push(...r.unlockedTechCounts);
    m.unlockedNationalTechCounts.push(...r.unlockedNationalTechCounts);
    for (const k of Object.keys(m.producedByClass)) m.producedByClass[k] += r.producedByClass[k] ?? 0;
    m.modernizationsTotal += r.modernizationsTotal;
    m.veteransAtEndTotal += r.veteransAtEndTotal;
    m.guardsAtEndTotal += r.guardsAtEndTotal;
    m.hiredGeneralsEndTotal += r.hiredGeneralsEndTotal;
    m.activeSkillsUsedTotal += r.activeSkillsUsedTotal;
    m.heavyBarragesUsedTotal += r.heavyBarragesUsedTotal;
    m.facilitiesAtEndTotal += r.facilitiesAtEndTotal;
    m.facilityLevelsSum += r.facilityLevelsSum;
    m.shipyardsAtEndTotal += r.shipyardsAtEndTotal;
    m.shipyardLevelsSum += r.shipyardLevelsSum;
    m.shipsProducedTotal += r.shipsProducedTotal;
    m.cityLevelsEnd.push(...r.cityLevelsEnd);
    m.specializationsEndTotal += r.specializationsEndTotal;
    m.initialWarsTotal += r.initialWarsTotal;
    m.warPairsOpened += r.warPairsOpened;
    m.warPairsClosed += r.warPairsClosed;
    m.endActiveWarsTotal += r.endActiveWarsTotal;
    m.accountingDiscrepancies += r.accountingDiscrepancies;
    m.warDurations.push(...r.warDurations);
    for (const [nid, surv] of Object.entries(r.survivalByNation)) {
      m.survivalByNation[nid] = (m.survivalByNation[nid] ?? 0) + surv;
    }
    for (const [nid, d] of Object.entries(r.endReservesByNation)) {
      if (!m.endReservesByNation[nid]) m.endReservesByNation[nid] = { gold: [], manpower: [], industry: [] };
      m.endReservesByNation[nid].gold.push(...d.gold);
      m.endReservesByNation[nid].manpower.push(...d.manpower);
      m.endReservesByNation[nid].industry.push(...d.industry);
    }
  }

  const elapsedSec = Number(((Date.now() - tStartAll) / 1000).toFixed(2));
  const out = {
    config: { scenario: SCENARIO, runs: RUNS, turns: TURNS, baseSeed: BASE_SEED, workers: WORKERS, elapsedSec },
    performance: {
      totalTurns: m.totalTurnsSimulated,
      avgTurnMs: Number(avg(m.turnTimesMs).toFixed(1)),
      medianTurnMs: Number(median(m.turnTimesMs).toFixed(1)),
      p95TurnMs: Number(percentile(m.turnTimesMs, 0.95).toFixed(1)),
    },
    economy: {
      turn30GreatPowerGoldAvg: Math.round(avg(m.t30GPReserves.gold)),
      turn30GreatPowerGoldMed: Math.round(median(m.t30GPReserves.gold)),
      turn30GreatPowerMpAvg: Math.round(avg(m.t30GPReserves.manpower)),
      turn30GreatPowerIndAvg: Math.round(avg(m.t30GPReserves.industry)),
      avgNetGoldPerTurn: Number(avg(m.netGoldSamples).toFixed(1)),
      avgUpkeepRatioPct: Number((avg(m.upkeepRatioSamples) * 100).toFixed(1)),
      bankruptcyTurnPct: Number(((m.bankruptcyNationTurns / Math.max(1, m.totalNationTurns)) * 100).toFixed(2)),
      nationsEverBankrupt: m.nationsEverBankrupt,
      bankruptcyRecoveryPct:
        m.nationsEverBankrupt > 0
          ? Number(((m.nationsRecoveredFromBankruptcy / m.nationsEverBankrupt) * 100).toFixed(1))
          : 100,
      endReservesAvgMed: Object.fromEntries(
        Object.entries(m.endReservesByNation).map(([nid, d]) => [
          nid,
          {
            goldAvg: Math.round(avg(d.gold)),
            goldMed: Math.round(median(d.gold)),
            mpAvg: Math.round(avg(d.manpower)),
            indAvg: Math.round(avg(d.industry)),
          },
        ])
      ),
    },
    research: {
      avgTechsUnlockedPerNation: Number(avg(m.unlockedTechCounts).toFixed(1)),
      avgNationalTechsPerNation: Number(avg(m.unlockedNationalTechCounts).toFixed(1)),
      era2: {
        reachPct: Number(((m.eraReachedCount[2] / Math.max(1, m.totalNationSlots)) * 100).toFixed(1)),
        avgTurn: Number(avg(m.eraReachTurns[2]).toFixed(1)),
        medTurn: Number(median(m.eraReachTurns[2]).toFixed(1)),
      },
      era3: {
        reachPct: Number(((m.eraReachedCount[3] / Math.max(1, m.totalNationSlots)) * 100).toFixed(1)),
        avgTurn: Number(avg(m.eraReachTurns[3]).toFixed(1)),
        medTurn: Number(median(m.eraReachTurns[3]).toFixed(1)),
      },
      era4: {
        reachPct: Number(((m.eraReachedCount[4] / Math.max(1, m.totalNationSlots)) * 100).toFixed(1)),
        avgTurn: Number(avg(m.eraReachTurns[4]).toFixed(1)),
        medTurn: Number(median(m.eraReachTurns[4]).toFixed(1)),
      },
    },
    militaryAndProduction: {
      producedPerRun: Object.fromEntries(
        Object.entries(m.producedByClass).map(([k, v]) => [k, Number((v / RUNS).toFixed(1))])
      ),
      modernizationsPerRun: Number((m.modernizationsTotal / RUNS).toFixed(1)),
      veteransEndPerRun: Number((m.veteransAtEndTotal / RUNS).toFixed(1)),
      guardsEndPerRun: Number((m.guardsAtEndTotal / RUNS).toFixed(1)),
      hiredGeneralsEndPerRun: Number((m.hiredGeneralsEndTotal / RUNS).toFixed(1)),
      activeSkillsUsedPerRun: Number((m.activeSkillsUsedTotal / RUNS).toFixed(1)),
      heavyBarragesPerRun: Number((m.heavyBarragesUsedTotal / RUNS).toFixed(1)),
      facilitiesEndPerRun: Number((m.facilitiesAtEndTotal / RUNS).toFixed(1)),
      avgFacilityLevel: Number((m.facilityLevelsSum / Math.max(1, m.facilitiesAtEndTotal)).toFixed(2)),
      shipyardsEndPerRun: Number((m.shipyardsAtEndTotal / RUNS).toFixed(1)),
      avgShipyardLevel: Number((m.shipyardLevelsSum / Math.max(1, m.shipyardsAtEndTotal)).toFixed(2)),
      shipsProducedPerRun: Number((m.shipsProducedTotal / RUNS).toFixed(1)),
      avgCityLevel: Number(avg(m.cityLevelsEnd).toFixed(2)),
      specializationsPerRun: Number((m.specializationsEndTotal / RUNS).toFixed(1)),
    },
    diplomacyAndSurvival: {
      accountingDiscrepancies: m.accountingDiscrepancies,
      warPairsOpenedPerRun: Number((m.warPairsOpened / RUNS).toFixed(1)),
      warPairsClosedPerRun: Number((m.warPairsClosed / RUNS).toFixed(1)),
      endActiveWarsPerRun: Number((m.endActiveWarsTotal / RUNS).toFixed(1)),
      avgWarDuration: Number(avg(m.warDurations).toFixed(1)),
      medWarDuration: Number(median(m.warDurations).toFixed(1)),
      survivalPctByNation: Object.fromEntries(
        Object.entries(m.survivalByNation).map(([nid, cnt]) => [nid, Number(((cnt / RUNS) * 100).toFixed(1))])
      ),
    },
  };

  console.log(JSON.stringify(out, null, 2));
}
