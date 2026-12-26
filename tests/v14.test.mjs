import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { UNIT_TYPES } from '../dist/data/units.js';
import { hexKey, hexNeighbors } from '../dist/core/hex/coords.js';
import { getRelation, declareWarBetween, evaluateDiplomaticProposal, evaluatePeaceAcceptance, getAvailablePeaceDemands, signPeaceTreaty, canOpenVoluntaryFront, addWarScore, getWarScoreFor, canVassalizeTarget } from '../dist/core/systems/diplomacy.js';
import { getNationGenerals, trainOfficer, graduateAutomaticOfficer, getNextOfficerGraduationYear, getGeneralDef } from '../dist/data/generals.js';
import { canResearchTech, getAvailableTechsForNation, getResearchSlotCapacity, getActiveResearches, startTechResearch, processTurnTech, getEffectiveTechScienceCost } from '../dist/core/systems/tech.js';
import { calculateCityOutput, getUnitGoldUpkeep, computeNationUnitUpkeep, previewNationEconomy, vassalOverlordIncome } from '../dist/core/systems/economy.js';
import { GameEngine } from '../dist/core/engine.js';
import { getReachablePaths } from '../dist/core/hex/pathfinding.js';
import { runEconomyAI, computeMarketFoodCapacity } from '../dist/core/systems/economyAI.js';
import { buyFoodFromMarket, computeNationFoodReport } from '../dist/core/systems/food.js';
import { canAssaultCityTarget, runTacticalAI } from '../dist/core/systems/tacticalAI.js';
import { evaluatePeaceDesire, evaluateWarUtility, hasIntactArmy, hasActiveSiegeMomentum, runDiplomacyAI } from '../dist/core/systems/diplomacyAI.js';
import { transferCityWithRegion } from '../dist/core/systems/provinces.js';
import { buildSupplyHubs, refreshSupplyPaths } from '../dist/core/systems/supply.js';

const callbacks = (obj) => new Proxy(obj, { get: (o, k) => o[k] ?? (() => false) });

test('V14 dengeli birim altın bakımı ve Napolyon hayattayken Fransa kara indirimi', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  // Prusya normal dengeli bakım (%45 aktif, %50 yedek, milis 0)
  const expectedInf = Math.max(1, Math.round(UNIT_TYPES.line_infantry.upkeep * 0.45));
  assert.equal(getUnitGoldUpkeep(s, 'prussia', 'militia', false, false), 0);
  assert.equal(getUnitGoldUpkeep(s, 'prussia', 'line_infantry', false, false), expectedInf);
  assert.equal(getUnitGoldUpkeep(s, 'prussia', 'line_infantry', true, false), Math.round(expectedInf * 0.5));

  // Fransa: Napolyon hayattayken kara birlikleri %50 indirimli, donanma normal bakım
  const expectedNapInf = Math.max(1, Math.round(expectedInf * 0.5));
  assert.equal(getUnitGoldUpkeep(s, 'france', 'line_infantry', false, false), expectedNapInf);
  assert.equal(getUnitGoldUpkeep(s, 'france', 'line_infantry', true, false), Math.round(expectedNapInf * 0.5));
  assert.equal(
    getUnitGoldUpkeep(s, 'france', 'frigate', false, false),
    Math.max(1, Math.round(UNIT_TYPES.frigate.upkeep * 0.45))
  );
  const frUpkeepAlive = computeNationUnitUpkeep(s, 'france');

  // Napolyon ölünce Fransa kara birlikleri de normal bakıma döner
  s.nations.france.generalStates ??= {};
  s.nations.france.generalStates.napoleon = {
    ...(s.nations.france.generalStates.napoleon ?? {}),
    fallen: true,
  };
  assert.equal(getUnitGoldUpkeep(s, 'france', 'line_infantry', false, false), expectedInf);
  const frUpkeepFallen = computeNationUnitUpkeep(s, 'france');
  assert.ok(frUpkeepFallen > frUpkeepAlive);
  assert.ok(previewNationEconomy(s, 'france').upkeep > 0);
});

test('V14 yapay zekâ garnizonlu veya surlu düşman şehrine tek birlikle saldırmaz, 2+ birlikte saldırır', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  const city = s.cities.berlin;
  city.fortHp = 50;
  city.fortMaxHp = 50;
  getRelation(s, 'france', 'prussia').atWar = true;

  const landNbrs = hexNeighbors(city.coord).filter((n) => {
    const t = s.tiles[hexKey(n)];
    return t && t.terrain !== 'water';
  });
  assert.ok(landNbrs.length >= 2);

  const seedInf = Object.values(s.units).find((u) => u.typeId === 'line_infantry');
  const seedArt = { ...seedInf, id: 'fr_art', nationId: 'france', typeId: 'light_artillery', coord: landNbrs[1] };
  s.units = {
    fr_1: { ...seedInf, id: 'fr_1', nationId: 'france', coord: landNbrs[0], hp: 100, maxHp: 100, mpLeft: 3, hasAttacked: false, routedTurns: 0, embarked: false, generalId: null },
    pr_gar: { ...seedInf, id: 'pr_gar', nationId: 'prussia', coord: city.coord, hp: 100, maxHp: 100, mpLeft: 3, hasAttacked: false, routedTurns: 0, embarked: false, generalId: null },
  };
  const cacheSolo = {
    unitByHex: new Map(Object.values(s.units).map((u) => [hexKey(u.coord), u])),
  };

  // Tek piyade garnizonlu şehre saldıramaz
  assert.equal(canAssaultCityTarget(s, s.units.fr_1, city, cacheSolo, s.units.pr_gar), false);
  // Garnizon yoksa bile sur sağlamken tek piyade boş sura saldıramaz
  assert.equal(canAssaultCityTarget(s, s.units.fr_1, city, cacheSolo, null), false);

  // İkinci dost birlik gelince (2+ birlik) taarruz açılır
  s.units.fr_2 = { ...s.units.fr_1, id: 'fr_2', coord: landNbrs[1] };
  const cacheDuo = {
    unitByHex: new Map(Object.values(s.units).map((u) => [hexKey(u.coord), u])),
  };
  assert.equal(canAssaultCityTarget(s, s.units.fr_1, city, cacheDuo, s.units.pr_gar), true);
  assert.equal(canAssaultCityTarget(s, s.units.fr_1, city, cacheDuo, null), true);

  // Topçu uzaktan her zaman ateş edebilir
  assert.equal(canAssaultCityTarget(s, seedArt, city, cacheSolo, s.units.pr_gar), true);
});

test('V14 ordusu sağlam ve düşman şehri kapısında olan devlet erken barış istemez, eriyen devlet ister', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  for (const r of Object.values(s.relations)) r.atWar = false;
  const rel = getRelation(s, 'france', 'prussia');
  rel.atWar = true;
  rel.warTurns = 8;
  rel.warScore = 10;
  s.nations.france.warSupport = 80;
  s.nations.france.bankruptcyTurns = 0;

  const berlin = s.cities.berlin;
  const landNbrs = hexNeighbors(berlin.coord).filter((n) => s.tiles[hexKey(n)]?.terrain !== 'water');
  const seedInf = Object.values(s.units).find((u) => u.typeId === 'line_infantry');
  s.units = {};
  for (let i = 0; i < 6; i++) {
    s.units[`fr_${i}`] = {
      ...seedInf,
      id: `fr_${i}`,
      nationId: 'france',
      coord: landNbrs[i % landNbrs.length],
      hp: 100,
      maxHp: 100,
      routedTurns: 0,
      isHomelandMilitia: false,
      generalId: null,
    };
  }
  assert.equal(hasIntactArmy(s, 'france'), true);
  assert.equal(hasActiveSiegeMomentum(s, 'france', 'prussia'), true);
  const intactDesire = evaluatePeaceDesire(s, 'france', 'prussia');

  // Ordu ağır eridiğinde (düşük can ve az birlik, kuşatma dağılmış) barış isteği ciddi şekilde artar
  for (const u of Object.values(s.units)) u.hp = 25;
  delete s.units.fr_1;
  delete s.units.fr_2;
  delete s.units.fr_3;
  delete s.units.fr_4;
  delete s.units.fr_5;
  s.nations.france.warSupport = 42;
  assert.equal(hasIntactArmy(s, 'france'), false);
  assert.equal(hasActiveSiegeMomentum(s, 'france', 'prussia'), false);
  const depletedDesire = evaluatePeaceDesire(s, 'france', 'prussia');
  assert.ok(depletedDesire > intactDesire + 25, `expected ${depletedDesire} > ${intactDesire} + 25`);
});

test('V14 yapay zekâ savaşta da ikmal birliği üretir ve ikmal birliği cephedeki dost birliği takip eder', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  for (const r of Object.values(s.relations)) r.atWar = false;
  getRelation(s, 'prussia', 'france').atWar = true;
  Object.assign(s.nations.prussia, { gold: 4000, manpower: 4000, industry: 4000, food: 4000 });

  const seedInf = Object.values(s.units).find((u) => u.typeId === 'line_infantry');
  s.units = {};
  // 4 piyade + 2 süvari şehirlerden uzakta, şehirde lojistik merkezi var -> Prusya savaşta 1 ikmal birliği talep etmeli
  const prCities = Object.values(s.cities).filter((c) => c.nationId === 'prussia');
  for (const c of prCities) {
    if (!c.buildings.includes('logistics_center')) c.buildings.push('logistics_center');
  }
  for (let i = 0; i < 6; i++) {
    s.units[`pr_${i}`] = {
      ...seedInf,
      id: `pr_${i}`,
      typeId: i < 4 ? 'line_infantry' : 'light_cavalry',
      nationId: 'prussia',
      coord: { q: prCities[0].coord.q + 1 + i, r: prCities[0].coord.r + 2 },
      hp: 100,
      maxHp: 100,
      routedTurns: 0,
      embarked: false,
      generalId: null,
    };
  }
  const recruited = [];
  runEconomyAI(
    s,
    'prussia',
    callbacks({
      recruitUnit: (_cityId, typeId) => {
        recruited.push(typeId);
        return true;
      },
    })
  );
  assert.ok(
    recruited.some((id) => UNIT_TYPES[id]?.unitClass === 'depot'),
    `expected a depot unit in wartime recruitment, got: ${recruited.join(',')}`
  );
});

test('V14 liman şehirleri seviye ve ticaret paktlarından deniz ticareti geliri alır, abluka bunu keser', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  for (const r of Object.values(s.relations)) {
    r.atWar = false;
    r.tradePact = false;
  }
  const port = Object.values(s.cities).find((c) => c.nationId === 'france' && c.isPort);
  assert.ok(port);
  const noPactGold = calculateCityOutput(port, s).gold;

  // 3 aktif ticaret paktı limana deniz ticareti geliri ekler
  for (const partner of ['spain', 'ottoman', 'sweden']) {
    getRelation(s, 'france', partner).tradePact = true;
  }
  const withPactsGold = calculateCityOutput(port, s).gold;
  assert.ok(withPactsGold > noPactGold, `expected ${withPactsGold} > ${noPactGold}`);

  // Düşman savaş gemisi limanı ablukaya alınca deniz ticareti kesilir ve gelir sert düşer
  const waterNbr = hexNeighbors(port.coord).find((n) => s.tiles[hexKey(n)]?.terrain === 'water');
  assert.ok(waterNbr);
  getRelation(s, 'france', 'britain').atWar = true;
  const seedShip = Object.values(s.units).find((u) => UNIT_TYPES[u.typeId]?.unitClass === 'naval');
  s.units.uk_blockader = { ...seedShip, id: 'uk_blockader', nationId: 'britain', coord: waterNbr };
  const blockadedOut = calculateCityOutput(port, s);
  assert.equal(blockadedOut.blockaded, true);
  assert.ok(blockadedOut.gold < noPactGold, `expected blockaded ${blockadedOut.gold} < ${noPactGold}`);
});

test('V14 Sırbistan 1806 senaryosunda tek şehir Belgrad, 1 general Karayorgi ve Rusya himayesiyle Osmanlıyla savaşta başlar', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  assert.equal(s.cities.belgrade.nationId, 'serbia');
  assert.equal(s.cities.belgrade.isCapital, true);
  assert.equal(Object.values(s.cities).filter((c) => c.nationId === 'serbia').length, 1);
  assert.equal(s.nations.serbia.overlordId, 'russia');
  assert.equal(getRelation(s, 'russia', 'serbia').allied, true);
  assert.equal(getRelation(s, 'ottoman', 'serbia').atWar, true);
  const srUnits = Object.values(s.units).filter((u) => u.nationId === 'serbia');
  assert.equal(srUnits.length, 5);
  assert.ok(srUnits.some((u) => u.generalId === 'karadjordje'));
  const srTiles = Object.values(s.tiles).filter((t) => t.ownerNationId === 'serbia').length;
  assert.ok(srTiles >= 12, `expected Serbia to own >= 12 tiles, got ${srTiles}`);
});

test('V14 son şehrini kaybeden devlet tamamen yıkılır (birlikleri ve savaşları silinir, barışla geri dönmez)', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  assert.equal(getRelation(s, 'ottoman', 'serbia').atWar, true);
  assert.equal(s.nations.serbia.overlordId, 'russia');

  // Osmanlı Belgrad'ı (Sırbistan'ın tek şehrini) fetheder -> Sırbistan tamamen yıkılır!
  transferCityWithRegion(s, 'belgrade', 'ottoman', true);
  assert.equal(s.cities.belgrade.nationId, 'ottoman');
  assert.equal(s.cities.belgrade.legalOwnerId, 'ottoman');
  assert.equal(Object.values(s.units).filter((u) => u.nationId === 'serbia').length, 0);
  assert.equal(getRelation(s, 'ottoman', 'serbia').atWar, false);
  assert.equal(s.nations.serbia.overlordId, null);
});

test('V14 zayıf devlet büyük güce karşı barışa istekli olur, ama Sırbistan-Osmanlı bağımsızlık savaşında istisna işler', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  for (const r of Object.values(s.relations)) r.atWar = false;
  // Sırbistan vs Osmanlı (bağımsızlık savaşı -> istisna)
  const srOt = getRelation(s, 'serbia', 'ottoman');
  srOt.atWar = true;
  srOt.warTurns = 5;
  srOt.warScore = 0;
  // Sırbistan vs Avusturya (normal zayıf devlet -> barışa daha istekli)
  const srAu = getRelation(s, 'serbia', 'austria');
  srAu.atWar = true;
  srAu.warTurns = 5;
  srAu.warScore = 0;
  const vsOttoman = evaluatePeaceDesire(s, 'serbia', 'ottoman');
  const vsAustria = evaluatePeaceDesire(s, 'serbia', 'austria');
  assert.ok(vsAustria > vsOttoman + 15, `expected vsAustria (${vsAustria}) > vsOttoman (${vsOttoman}) + 15`);
});

test('V14 vasala saldırıldığında hamisi ateşkes olsa bile doğrudan savaşa girer', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  // Osmanlı hem Rusya hem Sırbistan ile barışta ve Rusya ile ateşkes aktif
  const orRel = getRelation(s, 'ottoman', 'russia');
  const osRel = getRelation(s, 'ottoman', 'serbia');
  orRel.atWar = false;
  orRel.truceTurns = 8;
  osRel.atWar = false;
  osRel.truceTurns = 0;
  s.nations.serbia.overlordId = 'russia';

  // Osmanlı Sırbistan'a savaş açtığında Rusya ateşkes beklemeden doğrudan savunmaya girer!
  const res = declareWarBetween(s, 'ottoman', 'serbia');
  assert.equal(res.ok, true);
  assert.equal(osRel.atWar, true);
  assert.equal(orRel.atWar, true);
  assert.equal(orRel.truceTurns, 0);
});

test('V14 tarihî generallerin gelme yılları işler ve akademi subayın uzmanlığını kendi belirler', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  s.year = 1806;
  const ot1806 = getNationGenerals('ottoman', s).map((g) => g.id);
  assert.ok(ot1806.includes('alemdar'));
  assert.ok(!ot1806.includes('gazi_osman'));
  assert.ok(!ot1806.includes('omer_lutfi'));

  s.year = 1838;
  const ot1838 = getNationGenerals('ottoman', s).map((g) => g.id);
  assert.ok(ot1838.includes('gazi_osman'));
  assert.ok(ot1838.includes('omer_lutfi'));

  s.activeNationId = 'ottoman';
  s.nations.ottoman.gold = 500;
  const gid = trainOfficer(s, 'ottoman', 'auto', () => 0.25);
  assert.ok(gid);
  const def = getGeneralDef(s, gid);
  assert.ok(def && def.primaryBranch);
  assert.ok(def.ratings[def.primaryBranch] >= 2);

  // Otomatik yıllık mezuniyet (altın harcamadan, kendi yılına göre, rastgele dal & yeteneklerle)
  s.year = 1806;
  assert.equal(getNextOfficerGraduationYear(s, 'ottoman'), 1809);
  const goldBefore = s.nations.ottoman.gold;
  const autoGrad = graduateAutomaticOfficer(s, 'ottoman', () => 0.85);
  assert.ok(autoGrad);
  assert.equal(s.nations.ottoman.gold, goldBefore);
  assert.ok(autoGrad.stars >= 3 && autoGrad.skills.length >= 1);
});

test('V14 çoklu araştırma slotu (1→2→3), Avrupa ilk keşif ödülü ve teknoloji yayılması çalışır', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  s.turn = 5;
  const frCities = Object.values(s.cities).filter((c) => c.nationId === 'france');
  // Başlangıçta 1 slot, Üniversite kurulunca 2 slot, Çağ III + 2 Üniversite ile 3 slot açılır
  for (const c of frCities) c.buildings = c.buildings.filter((b) => b !== 'university' && b !== 'academy');
  assert.equal(getResearchSlotCapacity(s, 'france'), 1);
  frCities[0].buildings.push('university');
  assert.equal(getResearchSlotCapacity(s, 'france'), 2);
  s.nations.france.era = 3;
  frCities[1].buildings.push('university');
  assert.equal(getResearchSlotCapacity(s, 'france'), 3);

  // 2 teknoloji aynı anda paralel araştırılır
  s.nations.france.gold = 2000;
  s.nations.france.lastSummary.scienceIncome = 80;
  const readyUniversal = getAvailableTechsForNation('france').filter(
    (t) => !t.nationId && canResearchTech(s, 'france', t.id)
  );
  assert.ok(readyUniversal.length >= 2);
  const [t1, t2] = readyUniversal;
  assert.ok(startTechResearch(s, 'france', t1.id));
  assert.ok(startTechResearch(s, 'france', t2.id));
  assert.equal(getActiveResearches(s.nations.france).length, 2);

  // İlk keşif ödülü: Fransa t1'i Avrupa'da ilk kez tamamlayınca +80*era altın kazanır
  const goldBefore = s.nations.france.gold;
  for (let i = 0; i < 15; i++) {
    const res = processTurnTech(s, 'france');
    if (s.nations.france.unlockedTechs.includes(t1.id)) {
      assert.equal(s.firstTechDiscoverers?.[t1.id], 'france');
      assert.ok(s.nations.france.gold >= goldBefore + 80 * t1.era);
      assert.match(res.log ?? '', /İLK KEŞİF/);
      break;
    }
  }
  assert.ok(s.nations.france.unlockedTechs.includes(t1.id));

  // Teknoloji yayılması: 2+ devlet keşfettiğinde diğerlerine maliyet indirimi gelir
  const baseCost = getEffectiveTechScienceCost(s, 'ottoman', t1.id);
  s.nations.prussia.unlockedTechs.push(t1.id);
  const diffusedCost = getEffectiveTechScienceCost(s, 'ottoman', t1.id);
  assert.ok(diffusedCost < baseCost, `expected diffused ${diffusedCost} < base ${baseCost}`);
});

test('V14 ordular vasal, hami ve müttefik şehirlerinden ikmal alır; bağ kopunca ikmal kesilir', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  // 1) Vasal şehrinden ikmal: Rusya, vasalı Sırbistan'ın başkenti Belgrad'dan ikmal alabilmeli
  const belgradeKey = hexKey(s.cities.belgrade.coord);
  const ruHubs = buildSupplyHubs(s, 'russia');
  assert.ok(ruHubs.has(belgradeKey), 'Rusya vasalı Sırbistan şehrini ikmal üssü görmeli');

  // Belgrad'ın bitişiğine bir Rus birliği koy -> yeşil ikmal almalı
  const adjHex = hexNeighbors(s.cities.belgrade.coord).find((n) => {
    const t = s.tiles[hexKey(n)];
    return t && t.terrain !== 'water' && t.terrain !== 'mountain';
  });
  assert.ok(adjHex);
  const ruUnit = Object.values(s.units).find((u) => u.nationId === 'russia' && UNIT_TYPES[u.typeId].unitClass === 'infantry');
  assert.ok(ruUnit);
  // Başka birim çakışmasını temizle
  for (const [id, u] of Object.entries(s.units)) {
    if (id !== ruUnit.id && hexKey(u.coord) === hexKey(adjHex)) delete s.units[id];
  }
  ruUnit.coord = { ...adjHex };
  ruUnit.supplyStock = 3;
  refreshSupplyPaths(s, 'russia');
  assert.equal(ruUnit.supplyStatus, 'green');
  assert.ok(ruUnit.supplyPath.length > 0);

  // 2) Hami şehrinden ikmal: Sırbistan, hamisi Rusya'nın şehirlerini ikmal üssü görmeli
  const srHubs = buildSupplyHubs(s, 'serbia');
  const kievKey = hexKey(s.cities.kiev.coord);
  assert.ok(srHubs.has(kievKey), 'Vasal ülke hamisinin şehrini ikmal üssü görmeli');

  // 3) İttifak + himaye bağı kopunca Belgrad artık Rusya için ikmal üssü olmamalı
  s.nations.serbia.overlordId = null;
  getRelation(s, 'russia', 'serbia').allied = false;
  const ruHubsAfter = buildSupplyHubs(s, 'russia');
  assert.equal(ruHubsAfter.has(belgradeKey), false);
});

test('V14 iç hat hızlı yürüme bonusu vasal ve müttefik arazisinde devam eder; hamiler vasallardan ekstra altın alır', () => {
  const s = createGrandEuropeScenario('france', 'normal');
  // 1) Hızlı yürüme bonusu: Fransa birliği vasalı Ren Konfederasyonu toprağına geçerken +1 hızını korur
  const u = Object.values(s.units).find((x) => x.nationId === 'france' && UNIT_TYPES[x.typeId].unitClass === 'infantry');
  assert.ok(u);
  const baseCoord = { q: 20, r: 18 };
  const nextCoord = { q: 21, r: 18 };
  s.units = { [u.id]: u };
  u.coord = { ...baseCoord };
  u.generalId = null;
  u.homeMp = undefined;
  Object.assign(s.tiles[hexKey(baseCoord)], { terrain: 'plains', ownerNationId: 'france', cityId: null, redoubt: undefined });
  Object.assign(s.tiles[hexKey(nextCoord)], { terrain: 'plains', ownerNationId: 'rhine', cityId: null, redoubt: undefined });
  const g = new GameEngine(s);
  assert.equal(u.homeMp, true);
  assert.equal(getReachablePaths(s, u).get(hexKey(nextCoord))?.cost, 1);
  assert.ok(g.moveUnit(u.id, nextCoord));
  assert.equal(u.homeMp, true, 'Vasal arazisine geçince hızlı yürüme bonusu düşmemeli');

  // 2) Hami ekstra vasal geliri: Fransa (Ren 5 şehir + İtalya 5 şehir) ve Rusya (Sırbistan 1 şehir) ekstra altın alır
  const frBonus = vassalOverlordIncome(s, 'france');
  const ruBonus = vassalOverlordIncome(s, 'russia');
  assert.equal(frBonus, (10 + 5 * 3) + (10 + 5 * 3));
  assert.equal(ruBonus, 10 + 1 * 3);
  const ruPreviewWithVassal = previewNationEconomy(s, 'russia').goldIncome;
  s.nations.serbia.overlordId = null;
  const ruPreviewWithoutVassal = previewNationEconomy(s, 'russia').goldIncome;
  assert.equal(ruPreviewWithVassal - ruPreviewWithoutVassal, ruBonus);
});

test('V14 stratejik Saldırmazlık Paktı: Fransa cephesine hazırlanan Prusya önce Rusya ile pakt imzalar ve arka cephe güvencesi alır', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  s.turn = 8;
  for (const r of Object.values(s.relations)) {
    r.atWar = false;
    r.allied = false;
    r.truceTurns = 0;
    r.nonAggressionTurns = 0;
  }
  // Prusya Fransa ile savaşa hazırlanıyor; doğu sınırındaki Rusya ile henüz saldırmazlık yok
  s.nations.prussia.currentPlan = {
    type: 'prepare_war',
    targetId: 'france',
    createdTurn: 8,
    minimumDuration: 4,
    expirationTurn: 14,
    priority: 80,
    confidence: 75,
  };
  const prRu = getRelation(s, 'prussia', 'russia');
  prRu.score = 10;
  prRu.trust = 55;
  const prFr = getRelation(s, 'prussia', 'france');
  prFr.score = -40;

  // 1) Değerlendirme altyapısı: Fransa'ya hazırlanan Prusya'nın Rusya teklifine arka güvenlik bonusu verilir
  const napEval = evaluateDiplomaticProposal(s, 'prussia', 'russia', 'non_aggression');
  assert.equal(napEval.accepted, true, `expected NAP accepted, got: ${napEval.reason}`);
  assert.ok(napEval.factors.some((f) => f.label.includes('Arka Güvenlik')));

  // 2) Savaş faydası: Rusya ile saldırmazlık yokken açık arka cephe cezası vardır
  const utilBefore = evaluateWarUtility(s, 'prussia', 'france').utility;

  // 3) Diplomasi AI önce Rusya ile stratejik Saldırmazlık Paktı imzalar
  const logs = [];
  runDiplomacyAI(s, 'prussia', { addLog: (m) => logs.push(m) }, () => 0.5);
  assert.equal(prRu.nonAggressionTurns, 10);
  assert.ok(logs.some((l) => l.includes('STRATEJİK SALDIRMAZLIK')));

  // 4) Saldırmazlık imzalandıktan sonra Fransa'ya karşı savaş faydası artar
  const utilAfter = evaluateWarUtility(s, 'prussia', 'france').utility;
  assert.ok(utilAfter > utilBefore, `expected utilAfter (${utilAfter}) > utilBefore (${utilBefore})`);

  // 5) Hedef ülke zaten bize savaş hazırlığındaysa saldırmazlık kesin veto yer
  s.nations.france.currentPlan = {
    type: 'prepare_war',
    targetId: 'prussia',
    createdTurn: 8,
    minimumDuration: 4,
    expirationTurn: 14,
    priority: 80,
    confidence: 75,
  };
  const blockedEval = evaluateDiplomaticProposal(s, 'prussia', 'france', 'non_aggression');
  assert.equal(blockedEval.accepted, false);
});

test('V14 birikmiş hazinesi olan devlet piyasadan proaktif erzak alır ve daha büyük ordu besleyebilir', () => {
  const s = createGrandEuropeScenario('france', 'normal');
  s.nations.france.gold = 3500;
  s.nations.france.food = 60;
  s.nations.france.era = 2;
  // Mevcut erzak fazlasını düşürmek için ek birimler ekleyelim
  const paris = s.cities.paris;
  const baseUnit = Object.values(s.units).find((u) => u.nationId === 'france');
  for (let i = 0; i < 8; i++) {
    s.units[`fr_extra_${i}`] = { ...baseUnit, id: `fr_extra_${i}`, generalId: null };
  }
  const repBefore = computeNationFoodReport(s, 'france');
  const sumBefore = previewNationEconomy(s, 'france');
  // Birikmiş hazineyle proaktif erzak alımı tetiklenir
  let boughtAmount = 0;
  runEconomyAI(
    s,
    'france',
    callbacks({
      buyFood: (amt) => {
        const res = buyFoodFromMarket(s, 'france', amt);
        if (res.ok) boughtAmount += amt;
        return res.ok;
      },
    })
  );
  assert.ok(boughtAmount >= 20, `expected proactive food buy >= 20, got ${boughtAmount}`);
  const repAfter = computeNationFoodReport(s, 'france');
  assert.ok(repAfter.stock > repBefore.stock);
  const marketCapWar = computeMarketFoodCapacity(s, 'france', sumBefore, repAfter, true);
  assert.ok(marketCapWar > 0, `expected positive wartime market food capacity, got ${marketCapWar}`);
  // Barışta anlamsız yere savaş-hazinesi erzak kapasitesi açılmaz
  assert.equal(computeMarketFoodCapacity(s, 'france', sumBefore, repAfter, false), 0);
});

test('V14 vasal savaş & barış hukuku: vasala saldırıda hami girer, hamide vasallar girer, vasal ayrı barış yapamaz, barışta hamiyi takip eder', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  for (const r of Object.values(s.relations)) {
    r.atWar = false;
    r.truceTurns = 0;
    r.nonAggressionTurns = 0;
  }
  // Ren Konfederasyonu ve İtalya, Fransa'nın vasalları
  assert.equal(s.nations.rhine.overlordId, 'france');
  assert.equal(s.nations.italy.overlordId, 'france');

  // 0) Vasal devlet hamisinden bağımsız olarak 3. bir devlete gönüllü savaş açamaz
  assert.equal(canOpenVoluntaryFront(s, 'italy', 'prussia'), false);
  assert.equal(canOpenVoluntaryFront(s, 'italy', 'france'), true);

  // 1) Prusya Ren'e saldırınca Fransa (hami) VE İtalya (kardeş vasal) doğrudan savaşa girer (geri durma yok!)
  const wRes = declareWarBetween(s, 'prussia', 'rhine');
  assert.equal(wRes.ok, true);
  assert.equal(getRelation(s, 'prussia', 'rhine').atWar, true);
  assert.equal(getRelation(s, 'prussia', 'france').atWar, true);
  assert.equal(getRelation(s, 'prussia', 'italy').atWar, true);

  // 2) Fransa hâlâ savaştayken Prusya ile Ren arasında ayrı barış ENGELLİDİR
  assert.equal(evaluatePeaceAcceptance(s, 'prussia', 'rhine', []).accepted, false);
  assert.equal(signPeaceTreaty(s, 'prussia', 'rhine', [], true).ok, false);

  // 3) Fransa mağlup olup barış masasına oturduğunda Prusya Ren'in himayeden çıkarılmasını talep edebilir
  const prFr = getRelation(s, 'prussia', 'france');
  prFr.warScore = prFr.nationA === 'prussia' ? 60 : -60;
  const demands = getAvailablePeaceDemands(s, 'prussia', 'france');
  assert.ok(demands.some((d) => d.id === 'liberate_vassal_rhine'), 'Fransa barış masasında Ren himayeden çıkarma maddesi olmalı');

  // 4) Fransa Prusya ile barış imzalayınca Ren (himayeden çıkarılsa bile) ve İtalya da hamiyle birlikte barışa geçer
  const pRes = signPeaceTreaty(s, 'prussia', 'france', ['liberate_vassal_rhine'], true);
  assert.equal(pRes.ok, true);
  assert.equal(s.nations.rhine.overlordId, null, 'Barış maddesiyle Ren Fransa himayesinden çıkmalı');
  assert.equal(s.nations.italy.overlordId, 'france', 'İtalya Fransa himayesinde kalmalı');
  assert.equal(getRelation(s, 'prussia', 'italy').atWar, false, 'Vasal İtalya hamisi Fransa ile birlikte barışa geçmeli');
});

test('V14 savaş skoru net farkı: işgalsiz muharebe skoru 40 tavanında kalır; himaye için fiilî işgal + ordu kırılması gerekir', () => {
  const s = createGrandEuropeScenario('ottoman', 'normal');
  // Fransa ile Britanya savaşta, ama Britanya'nın hiçbir şehri işgal edilmedi
  assert.equal(getRelation(s, 'france', 'britain').atWar, true);
  addWarScore(s, 'france', 'britain', 30, 'battle');
  addWarScore(s, 'france', 'britain', 30, 'battle');
  assert.equal(getWarScoreFor(s, 'france', 'britain'), 40, 'İşgalsiz muharebe skoru en fazla 40 olmalı');

  // Britanya bir Fransız birliğini imha ederse net fark düşer
  addWarScore(s, 'britain', 'france', 14, 'battle');
  assert.equal(getWarScoreFor(s, 'france', 'britain'), 26);

  // İşgal olmadan Britanya himayeye alınamaz
  assert.equal(canVassalizeTarget(s, 'france', 'britain').ok, false);

  // Britanya'nın başkenti Londra işgal edilince ve ordusu kırılınca himaye açılır
  s.cities.london.nationId = 'france';
  for (const [id, u] of Object.entries(s.units)) {
    if (u.nationId === 'britain' && UNIT_TYPES[u.typeId].unitClass !== 'naval') delete s.units[id];
  }
  assert.equal(canVassalizeTarget(s, 'france', 'britain').ok, true);
});
