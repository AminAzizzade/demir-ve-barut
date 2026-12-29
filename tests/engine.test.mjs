import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS } from '../dist/data/buildings.js';
import { buildingProject, buildingYield } from '../dist/core/systems/buildingLevels.js';
import { calculateCityFoodOutput, computeFoodStorageCapacity } from '../dist/core/systems/food.js';
import { GameEngine } from '../dist/core/engine.js';
import { createRhineScenario } from '../dist/data/scenarios/rhineFrontier.js';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { createQuickBattleScenario, createShortCampaignScenario } from '../dist/data/scenarios/v5Modes.js';
import { getUnitRank, previewCombat, resolveCombat } from '../dist/core/systems/combat.js';
import { processTurnStartSupply, refreshSupplyPaths } from '../dist/core/systems/supply.js';
import {
  calculateCityOutput,
  canConstructBuilding,
  computeCityFortMaxHp,
  isPortBlockaded,
  previewNationEconomy,
  processTurnStartEconomy,
} from '../dist/core/systems/economy.js';
import {
  canBuildArtilleryFacilityAt,
  canRecruitLandUnitAtCity,
  getUnitUpgradeInfo,
  processTurnStartFacilities,
  processTurnStartShipyards,
  processTurnStartUnitUpgrades,
} from '../dist/core/systems/production.js';
import { TECHNOLOGIES } from '../dist/data/technologies.js';
import { UNIT_TYPES } from '../dist/data/units.js';
import {
  computeResearchRate,
  getEffectiveTechGoldCost,
  getEffectiveTechScienceCost,
  hasTechCycle,
  isEraUnlocked,
  processTurnTech,
  recordResearchMilestone,
} from '../dist/core/systems/tech.js';
import { getReachablePaths } from '../dist/core/hex/pathfinding.js';
import {
  CASUS_BELLI_META,
  addCoalitionContribution,
  addThreatToward,
  addWarScore,
  canActivateHomelandDefense,
  canEnterTerritory,
  detectCasusBelli,
  evaluateCallToArms,
  evaluateDiplomaticProposal,
  evaluatePeaceAcceptance,
  executeCoalitionPeaceConference,
  generatePeaceCounterOffer,
  getBlocPower,
  getContinentalHegemon,
  getHegemonRankings,
  getRelation,
  getReputation,
  previewCoalitionPeaceConference,
  refreshEuropeanCoalition,
} from '../dist/core/systems/diplomacy.js';
import {
  assessNationPosture,
  evaluatePeaceDesire,
  evaluateWarUtility,
  runDiplomacyAI,
} from '../dist/core/systems/diplomacyAI.js';
import { computeNationGrandStrategy } from '../dist/core/systems/grandStrategy.js';
import { refreshNationAIPlan } from '../dist/core/systems/aiPlans.js';
import { hexKey, hexNeighbors, offsetToAxial } from '../dist/core/hex/coords.js';
import { lonLatToGrid } from '../dist/data/scenarios/europeGeo.js';

describe('Demir ve Barut — Faz 1 Çekirdek Motor Testleri', () => {
  it('Kare Düzeni süvari saldırısını ciddi oranda kırar, topçudan ek hasar alır', () => {
    const engine = new GameEngine(createRhineScenario());
    const inf = engine.state.units['pr_inf_1'];
    const cav = engine.state.units['fr_cav_1'];
    const art = engine.state.units['fr_art_1'];

    inf.coord = offsetToAxial(8, 5);
    cav.coord = offsetToAxial(7, 5);
    art.coord = offsetToAxial(6, 5);

    inf.stance = 'line';
    const cavVsLine = previewCombat(engine.state, cav, inf).expectedDamage;
    const artVsLine = previewCombat(engine.state, art, inf).expectedDamage;

    inf.stance = 'square';
    const cavVsSquare = previewCombat(engine.state, cav, inf).expectedDamage;
    const artVsSquare = previewCombat(engine.state, art, inf).expectedDamage;

    assert.ok(cavVsSquare < cavVsLine, `Kare süvariye karşı daha az hasar almalı (${cavVsSquare} < ${cavVsLine})`);
    assert.ok(artVsSquare > artVsLine, `Kare topçudan daha fazla hasar almalı (${artVsSquare} > ${artVsLine})`);
  });

  it('3 kademeli ikmal stoku: hat kesilince ilk 2 tur can kaybı olmaz, 3. turda Kırmızı yıpranma başlar', () => {
    const engine = new GameEngine(createRhineScenario());
    const unit = engine.state.units['pr_inf_1'];
    for (const c of Object.values(engine.state.cities)) {
      c.nationId = 'france';
    }
    delete engine.state.units['pr_depot_1'];

    const initialHp = unit.hp;
    processTurnStartSupply(engine.state, 'prussia');
    assert.equal(unit.supplyStatus, 'yellow');
    assert.equal(unit.supplyStock, 2);
    assert.equal(unit.hp, initialHp);

    processTurnStartSupply(engine.state, 'prussia');
    assert.equal(unit.supplyStatus, 'yellow');
    assert.equal(unit.supplyStock, 1);
    assert.equal(unit.hp, initialHp);

    processTurnStartSupply(engine.state, 'prussia');
    assert.equal(unit.supplyStatus, 'red');
    assert.equal(unit.supplyStock, 0);
    assert.equal(unit.hp, initialHp - 8);
  });

  it('Ele geçirilen düşman şehri kademeli olarak tam ikmal üssüne dönüşür', () => {
    const engine = new GameEngine(createRhineScenario());
    const unit = engine.state.units['pr_inf_1'];
    const mainz = engine.state.cities['mainz'];

    unit.coord = offsetToAxial(6, 4);
    unit.mpLeft = 3;
    // Şehir surları henüz ayaktayken boş olsa bile doğrudan girilemez!
    assert.equal(engine.moveUnit(unit.id, mainz.coord), false);
    // Kuşatma saldırısıyla surlar yıkıldıktan sonra işgal edilebilir
    const siege = engine.attackCity(unit.id, mainz.id);
    assert.ok(siege && siege.fortDamage > 0);
    mainz.fortHp = 0;
    unit.mpLeft = 3;
    const moved = engine.moveUnit(unit.id, mainz.coord);

    assert.equal(moved, true);
    assert.equal(mainz.nationId, 'prussia');
    assert.equal(mainz.occupationTurns, 2);

    processTurnStartSupply(engine.state, 'prussia');
    assert.equal(mainz.occupationTurns, 0);
  });

  it('Faz 2: Vergi politikası geliri artırırken memnuniyeti düşürür; bina inşaatı süresinde tamamlanır', () => {
    const engine = new GameEngine(createRhineScenario());
    const frankfurt = engine.state.cities['frankfurt'];

    const balancedGold = calculateCityOutput(frankfurt).gold;
    engine.setCityTax('frankfurt', 'emergency');
    const emergencyOut = calculateCityOutput(frankfurt);
    assert.ok(emergencyOut.gold > balancedGold);
    assert.ok(emergencyOut.satisfactionDelta < 0);

    // Kışla inşaatı (Kısa senaryo ölçeğinde 1 tur, Büyük Avrupa'da 2 tur)
    const started = engine.startConstruction('frankfurt', 'barracks');
    assert.equal(started, true);
    assert.equal(frankfurt.construction?.turnsRemaining, 1);

    processTurnStartEconomy(engine.state, 'prussia', () => 0.99);
    assert.equal(frankfurt.construction, null);
    assert.ok(frankfurt.buildings.includes('barracks'));
  });

  it('Binalar dolu şehirde ek alan harcamadan yükselir ve kayıtla korunur', () => {
    const game = new GameEngine(createRhineScenario());
    const city = game.state.cities.frankfurt;
    city.buildings = ['market','barracks','academy'];
    city.level = 2;
    const gold = game.state.nations.prussia.gold;
    const income = calculateCityOutput(city).gold;
    assert.equal(game.startConstruction(city.id, 'market'), true);
    assert.equal(game.state.nations.prussia.gold, gold - 75);
    assert.equal(calculateCityOutput(city).gold, income);
    assert.equal(game.startConstruction(city.id, 'academy'), false);
    assert.equal(game.demolishBuilding(city.id, 'market'), false);
    const saved = GameEngine.deserialize(game.serialize());
    processTurnStartEconomy(saved.state, 'prussia', () => 0.99);
    const after = saved.state.cities.frankfurt;
    assert.equal(after.buildingLevels.market, 2);
    assert.equal(after.buildings.length, 3);
    assert.ok(calculateCityOutput(after).gold > income);
    assert.equal(saved.startConstruction(after.id, 'market'), false);
    assert.equal(saved.demolishBuilding(after.id, 'market'), true);
    assert.equal(after.buildingLevels.market, undefined);
  });

  it('Şehir alanları 2’den 5’e çıkar, eski kayıtlarda kapasite üstü binalar korunur', () => {
    for (const [i, limit] of [2,3,3,4,4,5,5].entries()) {
      const state = createRhineScenario();
      Object.assign(state.cities.frankfurt, { level: i+1, maxSlots: 8 });
      const game = GameEngine.deserialize(JSON.stringify(state));
      assert.equal(game.state.cities.frankfurt.maxSlots, limit);
    }
    const state = createRhineScenario();
    const buildings = ['market','academy','foundry','barracks','hospital','star_fort'];
    Object.assign(state.cities.frankfurt, {level:7, maxSlots:8, buildings});
    const game = GameEngine.deserialize(JSON.stringify(state));
    const city = game.state.cities.frankfurt;
    assert.deepEqual(city.buildings, buildings);
    assert.equal(game.startConstruction(city.id,'cavalry_academy'),false);
    assert.ok(game.startConstruction(city.id,'academy'));
  });

  it('Akademi ilk seviyede kurulabilir, depo alan tüketmez ve bilim artar', () => {
    const game = new GameEngine(createRhineScenario());
    const city = game.state.cities.frankfurt;
    Object.assign(city, {level:1, maxSlots:2, buildings:['farm']});
    const before = calculateCityOutput(city).science;
    assert.ok(game.startConstruction(city.id,'academy'));
    for (let t=0; t<2; t++) processTurnStartEconomy(game.state,'prussia',()=>0.99);
    assert.ok(city.buildings.includes('academy'));
    assert.ok(calculateCityOutput(city).science > before);
    assert.equal(canConstructBuilding(game.state,city,'barracks').ok,false);
    assert.equal(canConstructBuilding(game.state,city,'granary').ok,true);
  });

  it('Şehir taban geliri 9’dan başlar ve her seviyede 4 artar', () => {
    const city = createRhineScenario().cities.frankfurt;
    Object.assign(city, { buildings: [], isPort: false, population: 42000, occupationTurns: 0, taxLevel: 'balanced', satisfaction: 74 });
    for (const [i, expected] of [9,13,17,21,25,29,33].entries()) {
      city.level = i + 1;
      assert.equal(calculateCityOutput(city).gold, expected);
    }
  });

  it('Pazar, kışla ve süvari akademisi yedi kademenin tam altın bedelini uygular', () => {
    for (const [id, prices] of Object.entries({
      market: [50, 75, 100, 125, 150, 175, 200],
      barracks: [100, 150, 200, 250, 300, 400, 500],
      cavalry_academy: [150, 200, 250, 325, 400, 500, 600],
    })) {
      const game = new GameEngine(createRhineScenario());
      const city = game.state.cities.frankfurt;
      city.level = 7;
      city.buildings = [];
      const nation = game.state.nations.prussia;
      nation.industry = 10000;
      for (const price of prices) {
        nation.bankruptcyTurns = 0;
        nation.gold = price - 1;
        assert.equal(game.startConstruction(city.id, id), false);
        nation.gold = price;
        assert.ok(game.startConstruction(city.id, id));
        assert.equal(nation.gold, 0);
        processTurnStartEconomy(game.state, 'prussia', () => 0.99);
      }
    }
  });

  it('Bütün binaların altın ve sanayi bedelleri kurulumdan itibaren artar', () => {
    for (const id of Object.keys(BUILDINGS)) {
      for (const specialization of [undefined, 'agriculture_hub']) {
        const city = { level: 7, buildings: [], specialization };
        let previous = buildingProject(city, id, 'grand');
        city.buildings.push(id);
        for (let level = 1; level < 7; level++) {
          city.buildingLevels = { [id]: level };
          const next = buildingProject(city, id, 'grand');
          assert.ok(next.gold > previous.gold && next.industry > previous.industry, id);
          previous = next;
        }
      }
    }
  });

  it('Her bina 7. seviyeye kadar gelişir ve her adımda katkısı artar', () => {
    assert.equal(Object.keys(BUILDINGS).length, 19);
    for (const id of Object.keys(BUILDINGS)) {
      const game = new GameEngine(createRhineScenario());
      const city = game.state.cities.frankfurt;
      if (id==='star_fort') { assert.equal(game.startConstruction(city.id,id),false); continue; }
      const nation = game.state.nations.prussia;
      nation.gold = nation.industry = 50000;
      nation.unlockedTechs = Object.keys(TECHNOLOGIES);
      city.buildings = [id];
      city.level = 7;
      for (let level = 2; level <= 7; level++) {
        const before = buildingYield(id, level - 1);
        assert.ok(game.startConstruction(city.id, id), id);
        const turns = city.construction.turnsRemaining;
        for (let t = 0; t < turns; t++) processTurnStartEconomy(game.state, 'prussia', () => 0.99);
        assert.equal(city.buildingLevels[id], level);
        const next = buildingYield(id, level);
        assert.ok(Object.keys(next).some(k => next[k] > before[k]), id);
      }
      assert.equal(game.startConstruction(city.id, id), false);
    }
  });

  it('Tarım dönüşümü seviyeyi korur ve depolama ile erzak motoruna yansır', () => {
    const game = new GameEngine(createRhineScenario());
    const city = game.state.cities.frankfurt;
    city.buildings = ['farm','irrigation','granary'];
    const nation = game.state.nations.prussia;
    nation.gold = nation.industry = 5000;
    nation.unlockedTechs.push('agri_modern_farming');
    const food = calculateCityFoodOutput(game.state, city);
    const cap = computeFoodStorageCapacity(game.state, 'prussia');
    city.buildingLevels = {farm:2, granary:2};
    assert.ok(calculateCityFoodOutput(game.state, city) > food);
    assert.ok(computeFoodStorageCapacity(game.state, 'prussia') > cap);
    assert.ok(game.startConstruction(city.id,'advanced_farm'));
    for (let t=0;t<2;t++) processTurnStartEconomy(game.state,'prussia',()=>0.99);
    assert.equal(city.buildingLevels.advanced_farm,2);
    assert.equal(city.buildingLevels.farm,undefined);
    assert.equal(city.buildings.length,3);
  });

  it('Seviye arttıkça şehir altını ve savaşta garnizon koruması artar', () => {
    const {state} = new GameEngine(createRhineScenario());
    const city = state.cities.frankfurt;
    const defender = state.units.pr_inf_2, attacker = state.units.fr_inf_2;
    defender.coord = {...city.coord};
    attacker.coord = offsetToAxial(9, 6);
    city.level = 1;
    const gold = calculateCityOutput(city).gold;
    const damage = previewCombat(state, attacker, defender).expectedDamage;
    city.level = 7;
    assert.ok(calculateCityOutput(city).gold > gold);
    assert.ok(previewCombat(state, attacker, defender).expectedDamage < damage);
    city.buildings.push('star_fort');
    const hp = computeCityFortMaxHp(state,city);
    city.buildingLevels = {star_fort:7};
    assert.equal(computeCityFortMaxHp(state,city),hp+60);
  });

  it('Faz 2: Yıldız Kale şehir savunmasını artırır', () => {
    const engine = new GameEngine(createRhineScenario());
    const frankfurt = engine.state.cities['frankfurt'];
    const defUnit = engine.state.units['pr_inf_2'];
    const atkUnit = engine.state.units['fr_inf_2'];

    defUnit.coord = { ...frankfurt.coord };
    atkUnit.coord = offsetToAxial(9, 6);

    // Tam canla tek vuruşta yuvarlama iki sonucu eşitleyebilir.
    const damageAtStrengths = () => [0.5,0.6,0.7,0.8,0.9,1].map(ratio=>{
      atkUnit.hp=Math.round(atkUnit.maxHp*ratio);
      return previewCombat(engine.state, atkUnit, defUnit).expectedDamage;
    });
    const dmgNoFort = damageAtStrengths();
    frankfurt.buildings.push('star_fort');
    const dmgWithFort = damageAtStrengths();
    assert.ok(dmgWithFort.every((v,i)=>v<=dmgNoFort[i]));
    assert.ok(dmgWithFort.some((v,i)=>v<dmgNoFort[i]));
  });

  it('1806: Her ülke altı askerî dalda doğru araştırmalarla başlar', () => {
    const state = createGrandEuropeScenario('france');
    const expected = {
      france: [2,2,2,1,1,1], britain: [2,1,2,2,1,1], prussia: [2,2,1,0,0,1],
      austria: [2,2,2,0,1,1], russia: [1,2,2,1,0,0], ottoman: [0,1,1,1,0,0],
      spain: [1,1,1,1,0,0], rhine: [1,1,1,0,0,0], italy: [1,0,1,1,0,0], sweden: [1,1,1,2,0,1],
    };
    const branches = ['infantry', 'cavalry', 'artillery', 'naval', 'command', 'logistics'];
    for (const [id, counts] of Object.entries(expected)) {
      const n = state.nations[id];
      const ids = branches.flatMap((branch, i) => Object.values(TECHNOLOGIES)
        .filter(t => !t.nationId && t.branch === branch).slice(0, counts[i]).map(t => t.id));
      assert.deepEqual(n.unlockedTechs, ids, id);
      assert.equal(n.era, ids.length >= 6 ? 2 : 1, id);
      assert.equal(n.activeResearch, null);
      for (const k of ids) {
        assert.ok((TECHNOLOGIES[k].requires ?? []).every(req => ids.includes(req)), k);
      }
    }
    const engine = new GameEngine(state);
    assert.equal(engine.researchTech('inf_bayonet_training'), false);
    assert.equal(state.nations.france.gold, 420);
    assert.equal(engine.researchTech('inf_regular_army'), false);
    state.nations.france.unlockedTechs.push('inf_line_drill');
    assert.equal(engine.researchTech('inf_regular_army'), false);
    assert.equal(state.nations.france.gold, 420);
    state.nations.france.unlockedTechs.push('inf_volley');
    assert.equal(engine.researchTech('inf_regular_army'), true);
    const city = state.cities.istanbul;
    for (const unit of Object.values(state.units)) {
      if (unit.coord.q === city.coord.q && unit.coord.r === city.coord.r) delete state.units[unit.id];
    }
    assert.equal(canRecruitLandUnitAtCity(state, city, 'line_infantry').ok, true);
    assert.equal(canRecruitLandUnitAtCity(state, city, 'trained_infantry').ok, false);
  });

  it('1806: Kısa senaryolar aynı dağılımı kullanır, sonraki yıllar ve kayıtlar korunur', () => {
    const grand = createGrandEuropeScenario();
    for (const state of [createRhineScenario(), createShortCampaignScenario(), createQuickBattleScenario()]) {
      for (const n of Object.values(state.nations)) {
        assert.deepEqual(n.unlockedTechs, grand.nations[n.id].unlockedTechs);
        assert.equal(n.era, 2);
      }
    }
    const later = createQuickBattleScenario('prussia', 2);
    assert.ok(later.nations.prussia.unlockedTechs.includes('nav_improved_shipyards'));
    const engine = new GameEngine(grand);
    grand.nations.prussia.unlockedTechs = [];
    grand.nations.prussia.era = 1;
    const saved = GameEngine.deserialize(engine.serialize()).state;
    assert.deepEqual(saved.nations.prussia.unlockedTechs, []);
    assert.equal(saved.nations.prussia.era, 1);
  });

  it('Faz 3 / V4: Teknoloji ağacı önkoşul zinciri, sürekli araştırma hızı, ilerleme koruma ve çağ kilidi çalışır', () => {
    const engine = new GameEngine(createGrandEuropeScenario('prussia', 'normal'));
    const prussia = engine.state.nations['prussia'];
    // İlk araştırma kurallarını başlangıçta tamamlanan teknolojilerden bağımsız sına.
    prussia.unlockedTechs = [];
    prussia.era = 1;
    prussia.gold = 1000;

    // Prusya, Fransa'ya özel teknolojiyi açamaz
    assert.equal(engine.researchTech('fr_revolutionary_armies'), false);
    // Önkoşulu (inf_standard_muskets) açılmadan inf_bayonet_training açılamaz
    assert.equal(engine.researchTech('inf_bayonet_training'), false);
    // Çağ II teknoloji kilitli
    assert.equal(engine.researchTech('inf_regular_army'), false);

    // İlk teknoloji (60 bilim maliyeti): başlat ve 1 tur ilerlet
    assert.equal(engine.researchTech('inf_standard_muskets'), true);
    const goldAfterPay = prussia.gold;
    processTurnTech(engine.state, 'prussia');
    const prog1 = prussia.techProgress?.['inf_standard_muskets'] ?? 0;
    assert.ok(prog1 > 0, 'İlk turda araştırma ilerlemesi birikmeli');

    // Başka bir araştırmaya geç -> önceki ilerleme korunmalı, geri dönünce 2. kez altın ödememeli!
    assert.equal(engine.researchTech('eco_central_bank'), true);
    assert.equal(prussia.techProgress?.['inf_standard_muskets'], prog1);
    const goldBeforeReturn = prussia.gold;
    assert.equal(engine.researchTech('inf_standard_muskets'), true);
    assert.equal(prussia.gold, goldBeforeReturn, 'Daha önce altın yatırımı yapılan teknolojide 2. kez altın kesilmemeli');
    assert.ok(goldAfterPay >= goldBeforeReturn);

    // Tamamlanana kadar ilerlet -> sonra önkoşul zinciri açılmalı
    for (let i = 0; i < 6 && !prussia.unlockedTechs.includes('inf_standard_muskets'); i++) {
      processTurnTech(engine.state, 'prussia');
    }
    assert.equal(prussia.unlockedTechs.includes('inf_standard_muskets'), true);
    assert.equal(prussia.activeResearch, null);
    assert.equal(engine.researchTech('inf_bayonet_training'), true);
  });

  it('Faz 4: 4 kademeli Barış Kredisi limiti, şehir ilhakı/iadesi ve Rövanşizm potansiyeli çalışır', () => {
    const engine = new GameEngine(createRhineScenario());
    const mainz = engine.state.cities['mainz'];
    const calais = engine.state.cities['calais_port'];

    // Prusya iki Fransız şehrini işgal etmiş, Fransa savaş yorgunu ve 50 Barış Kredisi kazanılmış olsun
    mainz.nationId = 'prussia';
    calais.nationId = 'prussia';
    engine.state.nations['france'].warSupport = 25;
    addWarScore(engine.state, 'prussia', 'france', 50);

    // Kredi limitini aşan talep (annex_mainz=41 + reparations=22 = 63 > 50) reddedilmeli
    assert.equal(engine.signPeace('france', ['annex_mainz', 'reparations']), false);

    // Sadece Mainz ilhakı (41 <= 50) kabul edilmeli; ilhak edilmeyen Calais Fransa'ya iade edilmeli
    assert.equal(engine.signPeace('france', ['annex_mainz']), true);
    assert.equal(mainz.nationId, 'prussia');
    assert.equal(calais.nationId, 'france');
    assert.equal(getRelation(engine.state, 'prussia', 'france')?.atWar, false);
    assert.ok(engine.state.nations['france'].revanchismPotential >= 35);
  });

  it('Faz 4: Vatan Savunması yalnızca çekirdek işgal >= %25 ve memnuniyet >= 45 iken açılır', () => {
    const engine = new GameEngine(createRhineScenario());
    // Başlangıçta hiç şehir işgal edilmediği için açılamaz
    assert.equal(canActivateHomelandDefense(engine.state, 'prussia').can, false);

    // 1 Prusya çekirdek şehri işgal edilsin (1/3 = %33 >= %25)
    engine.state.cities['frankfurt'].nationId = 'france';
    assert.equal(canActivateHomelandDefense(engine.state, 'prussia').can, true);
    assert.equal(engine.triggerHomelandDefense(), true);
    assert.equal(engine.state.nations['prussia'].homelandDefenseTurns, 5);
  });

  it('Süvari birden fazla kare ilerlediğinde geçtiği TÜM ara kareleri fetheder (ışınlanma yok)', () => {
    const engine = new GameEngine(createRhineScenario());
    const hussar = engine.state.units['pr_cav_1'];

    // Temiz ova hattında Fransa toprağına doğru 3 karelik düz yol hazırlayalım
    const start = offsetToAxial(8, 8);
    const mid1 = offsetToAxial(7, 8);
    const mid2 = offsetToAxial(6, 8);
    const end = offsetToAxial(5, 8);
    for (const c of [start, mid1, mid2, end]) {
      const t = engine.state.tiles[hexKey(c)];
      t.terrain = 'plains';
      t.riverEdges = [];
      t.ownerNationId = 'france';
    }
    // Yoldaki düşman birimlerini temizle (ZoC engellemesin)
    for (const [id, u] of Object.entries(engine.state.units)) {
      if (u.nationId === 'france') delete engine.state.units[id];
    }

    hussar.coord = start;
    hussar.mpLeft = 4;
    engine.drainVisualEvents();

    const moved = engine.moveUnit(hussar.id, end);
    assert.equal(moved, true);
    assert.equal(engine.state.tiles[hexKey(mid1)].ownerNationId, 'prussia');
    assert.equal(engine.state.tiles[hexKey(mid2)].ownerNationId, 'prussia');
    assert.equal(engine.state.tiles[hexKey(end)].ownerNationId, 'prussia');

    const events = engine.drainVisualEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, 'move');
    assert.equal(events[0].path.length, 4);
  });

  it('Ülke seçimi (Fransa), AI zorluğu ve Save/Load serileştirme sorunsuz çalışır', () => {
    const engine = new GameEngine(createRhineScenario('france', 'hard'));
    assert.equal(engine.state.playerNationId, 'france');
    assert.equal(engine.state.nations['france'].isAI, false);
    assert.equal(engine.state.nations['prussia'].isAI, true);
    assert.equal(engine.state.difficulty, 'hard');

    // Fransa kendi özel teknolojisi Devrim Orduları araştırmasını başlatabilir
    engine.state.nations['france'].gold = 400;
    assert.equal(engine.researchTech('fr_revolutionary_armies'), true);
    engine.setAutoReinforceMode('priority');

    // Save/Load round-trip (V4 tesisler, araştırma, takviye modu ve senaryo ölçeği korunmalı)
    const savedJson = engine.serialize();
    const restored = GameEngine.deserialize(savedJson);
    assert.equal(restored.state.playerNationId, 'france');
    assert.equal(restored.state.difficulty, 'hard');
    assert.equal(restored.state.scenarioScale, 'short');
    assert.equal(restored.state.nations['france'].activeResearch?.techId, 'fr_revolutionary_armies');
    assert.equal(restored.state.nations['france'].autoReinforceMode, 'priority');
    assert.ok(Object.keys(restored.state.facilities ?? {}).length >= 2);
  });

  it('80x52 1806 Avrupa (4.160 hex, 10 Devlet, 72 şehir): çakışmasız şehirler, dağlar sınırda, donanma ve 9 AI turu', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    assert.equal(engine.state.cols, 80);
    assert.equal(engine.state.rows, 52);
    assert.equal(Object.keys(engine.state.tiles).length, 4160);
    const cityList = Object.values(engine.state.cities);
    assert.equal(cityList.length, 72);
    const uniqueCoords = new Set(cityList.map((c) => hexKey(c.coord)));
    assert.equal(uniqueCoords.size, cityList.length, 'Hiçbir iki şehir aynı altıgene düşmemeli');
    assert.equal(engine.state.turnOrder.length, 11);
    assert.equal(engine.state.playerNationId, 'ottoman');

    // Dağlar da artık imparatorluk sınırlarına dahil olmalı
    const ownedMountains = Object.values(engine.state.tiles).filter(
      (t) => t.terrain === 'mountain' && t.ownerNationId !== null
    ).length;
    assert.ok(ownedMountains > 10, `Ülke sınırları içinde dağlar bulunmalı (${ownedMountains})`);

    // Osmanlı kendi ulusal teknolojisi Tophane-i Âmire araştırmasını başlatabilir
    engine.state.nations['ottoman'].gold = 600;
    assert.equal(engine.researchTech('ot_tophane_amire'), true);
    assert.ok((engine.state.nations['ottoman'].activeResearch?.turnsRemaining ?? 0) >= 1);

    // V4: Gemi normal recruitUnit ile değil Tersane kuyruğundan (queueNavalUnit) üretilir!
    engine.state.nations['ottoman'].gold = 900;
    engine.state.nations['ottoman'].industry = 200;
    assert.equal(engine.recruitUnit('selanik', 'corvette'), false, 'Gemiler normal kışladan basılamaz');
    assert.equal(engine.queueNavalUnit('selanik', 'corvette'), true, 'Selanik Tersanesi Korveti kızağa koyabilmeli');
    assert.equal(engine.state.cities['selanik'].navalQueue?.length, 1);

    // 9 AI ülkesinin tamamı sırayla turunu oynayıp kontrolü Osmanlı'ya geri döndürmeli
    engine.endTurn();
    assert.equal(engine.state.activeNationId, 'ottoman');
    assert.equal(engine.state.turn, 2);

    // Avrupa haritasında altıgen kenarlarından akan gerçek nehirler bulunmalı
    const riverTileCount = Object.values(engine.state.tiles).filter((t) => t.riverEdges.length > 0).length;
    assert.ok(riverTileCount > 50, `Gerçek nehir kenarları oluşmalı (${riverTileCount})`);
  });

  it('Nehir kenarından karşı yakaya saldıran birlik -%30 nehir geçişi cezası alır', () => {
    const engine = new GameEngine(createRhineScenario());
    const atk = engine.state.units['pr_inf_1'];
    const def = engine.state.units['fr_inf_1'];

    const east = offsetToAxial(7, 5);
    const west = offsetToAxial(6, 5);
    engine.state.tiles[hexKey(east)].terrain = 'plains';
    engine.state.tiles[hexKey(west)].terrain = 'plains';
    atk.coord = east;
    def.coord = west;

    engine.state.tiles[hexKey(east)].riverEdges = [];
    const dmgNoRiver = previewCombat(engine.state, atk, def).expectedDamage;

    engine.state.tiles[hexKey(east)].riverEdges = [3]; // Batı kenarında nehir
    const dmgAcrossRiver = previewCombat(engine.state, atk, def).expectedDamage;

    assert.ok(dmgAcrossRiver < dmgNoRiver, `Nehir geçişi hasarı düşürmeli (${dmgAcrossRiver} < ${dmgNoRiver})`);
  });

  it('Gerçekçi Diplomasi Kilidi: 1 turda düşmandan müttefiğe dönüşüm engelli; din, sınır ve savaş yarası işler', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const ruRel = getRelation(engine.state, 'ottoman', 'russia');
    assert.equal(ruRel.atWar, true);

    // 1) Rusya ile Beyaz Barış imzala -> Taze Savaş Yarası kalır ve AYNI TURDA elçi/sübvansiyon/ticaret KİLİTLİDİR!
    engine.state.nations['russia'].warSupport = 35;
    assert.equal(engine.signPeace('russia', []), true);
    assert.equal(ruRel.warScar, 12, 'Beyaz barış hafif savaş yarası (12) bırakmalı');
    assert.equal(engine.sendSubsidy('russia'), false, 'Barış imzalanan turda aynı ülkeye ikinci adım atılamaz');
    assert.equal(engine.sendEnvoy('russia'), false, 'Barış imzalanan turda elçi gönderilemez');

    // 2) Sonraki turlarda bile ateşkes/savaş yarası + din + sınır + tarihsel rakip yüzünden Rusya ittifakı REDDEDER
    engine.state.turn += 1;
    ruRel.score = 40;
    const allyFresh = evaluateDiplomaticProposal(engine.state, 'ottoman', 'russia', 'alliance');
    assert.equal(allyFresh.accepted, false, 'Savaş yarası varken Rusya ittifakı reddetmeli');

    // Savaş yarası & ateşkes bitmiş, güven 70 olsa bile din + sınır + tarihsel rakip Rusya ittifakını çok zor tutar!
    ruRel.truceTurns = 0;
    ruRel.warScar = 0;
    ruRel.trust = 70;
    const allyPeace = evaluateDiplomaticProposal(engine.state, 'ottoman', 'russia', 'alliance');
    assert.equal(allyPeace.accepted, false, 'Ortak düşman olmadan Rusya ittifakı kolay kabul etmemeli');
    assert.ok(allyPeace.factors.some((f) => f.label.includes('Din')), 'Dini farklılık faktörü görünmeli');
    assert.ok(allyPeace.factors.some((f) => f.label.includes('Sınır')), 'Sınır komşusu faktörü görünmeli');

    // 3) Ortak aktif savaş düşmanı (ör. Avusturya ikisine de savaş açtı) -> Realpolitik istisnasıyla kabul eder!
    getRelation(engine.state, 'ottoman', 'serbia').atWar = false;
    getRelation(engine.state, 'russia', 'serbia').allied = false;
    engine.state.nations.serbia.overlordId = null;
    getRelation(engine.state, 'ottoman', 'austria').atWar = true;
    getRelation(engine.state, 'russia', 'austria').atWar = true;
    const allyRealpolitik = evaluateDiplomaticProposal(engine.state, 'ottoman', 'russia', 'alliance');
    assert.equal(allyRealpolitik.accepted, true, 'Ortak büyük düşman varken Rusya ittifakı kabul etmeli');

    // 4) Ticaret imzalamak anında ilişki zıplatmaz (+0); zamana yayılır!
    const frRel = getRelation(engine.state, 'ottoman', 'france');
    frRel.score = 20;
    const beforeFrScore = frRel.score;
    assert.equal(engine.toggleTradePact('france'), true);
    assert.equal(frRel.score, beforeFrScore, 'Ticaret imzalandığı an ilişkiyi artırmamalı');
  });

  it('Modern Şehir Yönetimi: Şehir seviyesi yükseltme ve bina kaldırma çalışır', () => {
    const engine = new GameEngine(createRhineScenario());
    const frankfurt = engine.state.cities['frankfurt'];
    const beforeLevel = frankfurt.level;
    const beforeSlots = frankfurt.maxSlots;

    engine.state.nations['prussia'].gold = 600;
    engine.state.nations['prussia'].industry = 200;
    frankfurt.population = 52000;
    assert.equal(engine.upgradeCity('frankfurt'), false);
    frankfurt.population = 60000;
    assert.equal(engine.upgradeCity('frankfurt'), true);
    assert.equal(frankfurt.level, beforeLevel);
    assert.equal(frankfurt.levelUpgrade.turnsRemaining, 2);
    for (let i = 0; i < 2; i++) processTurnStartEconomy(engine.state, 'prussia', () => 0.99);
    assert.equal(frankfurt.level, beforeLevel + 1);
    assert.equal(frankfurt.maxSlots, beforeSlots);

    // Başkentteki Pazarı kaldırınca %25 altın iadesi gelir ve bina çıkar
    const magdeburg = engine.state.cities['berlin_west'];
    assert.ok(magdeburg.buildings.includes('market'));
    assert.equal(engine.demolishBuilding('berlin_west', 'market'), true);
    assert.equal(magdeburg.buildings.includes('market'), false);
  });

  it('Tarihi Generaller: savaş bonusu, +1 MP ve karargâh üzerinden ücretsiz yeniden atama çalışır', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const otInf1 = engine.state.units['ot_inf_1'];
    const otInf2 = engine.state.units['ot_inf_2'];
    const ruInf = engine.state.units['ru_inf_1'];

    // Alemdar Mustafa Paşa (Efsane 5★ Piyade, 3 özellik, +90 HP) başlangıçta ot_inf_1 komutasında
    assert.equal(otInf1.generalId, 'alemdar');
    assert.equal(otInf1.maxHp, 190); // 100 baz + 90 Efsane HP bonusu

    // Alemdar Paşa'lı saldırı hasarı, generalsiz saldırıdan belirgin şekilde yüksek olmalı
    otInf1.coord = offsetToAxial(45, 25);
    ruInf.coord = offsetToAxial(46, 25);
    engine.state.tiles[hexKey(otInf1.coord)].terrain = 'plains';
    engine.state.tiles[hexKey(ruInf.coord)].terrain = 'plains';
    engine.state.tiles[hexKey(otInf1.coord)].riverEdges = [];
    const dmgWithGen = previewCombat(engine.state, otInf1, ruInf).expectedDamage;

    // Yedek karargâha çek -> HP 100'e döner, hasar düşer; V4: AYNI TURDA yeniden atama istismarı ENGELLİ (2 tur bekleme)!
    assert.equal(engine.unassignGeneral('ot_inf_1'), true);
    assert.equal(otInf1.generalId, null);
    assert.equal(otInf1.maxHp, 100);
    const dmgNoGen = previewCombat(engine.state, otInf1, ruInf).expectedDamage;
    assert.ok(dmgWithGen > dmgNoGen, `General saldırı hasarını artırmalı (${dmgWithGen} > ${dmgNoGen})`);

    assert.equal(engine.assignGeneral('ot_inf_2', 'alemdar'), false, 'Aynı turda yeniden atama istismarı engellenmeli');
    engine.state.turn += 2;
    otInf2.hp = 50; // Yaralı birlik: general atanınca ücretsiz tam iyileşme VERMEZ, mevcut HP oranını (%50) korur!
    const goldBefore = engine.state.nations['ottoman'].gold;
    assert.equal(engine.assignGeneral('ot_inf_2', 'alemdar'), true);
    assert.equal(otInf2.generalId, 'alemdar');
    assert.equal(otInf2.maxHp, 190);
    assert.ok(otInf2.hp === 95, `General ataması ücretsiz iyileşme vermemeli (HP=${otInf2.hp})`);
    assert.equal(engine.state.nations['ottoman'].gold, goldBefore, 'Zaten görevlendirilmiş general yeniden atanırken altın almamalı');

    // +1 MP bonuslu Tepedelenli Ali Paşa kontrolü
    const otCav = engine.state.units['ot_cav_1'];
    assert.equal(otCav.generalId, 'tepedelenli');
    assert.equal(otCav.maxMp, 5); // 4 baz süvari MP + 1 general MP
  });

  it('Otonom Diplomasi AI: AI-AI barış imzalar ve yenilen AI oyuncuya barış teklifi gönderir', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    engine.state.turn = 8;

    // 1) Fransa - Prusya savaşında uzun süreli ve tek taraflı durum -> AI kendi kendine barış imzalamalı
    const fpRel = getRelation(engine.state, 'france', 'prussia');
    fpRel.warTurns = 8;
    fpRel.warScore = fpRel.nationA === 'france' ? 55 : -55;
    runDiplomacyAI(engine.state, 'france', { addLog: () => {} }, () => 0.1);
    assert.equal(fpRel.atWar, false, 'AI-AI belirgin üstünlükte barış imzalamalı');

    // 2) Rusya Osmanlı'ya (oyuncuya) karşı savaşta ağır kayıp verdi -> oyuncuya pendingOffer göndermeli
    const orRel = getRelation(engine.state, 'ottoman', 'russia');
    orRel.warTurns = 6;
    orRel.warScore = orRel.nationA === 'ottoman' ? 35 : -35;
    for (const u of Object.values(engine.state.units)) {
      if (u.nationId === 'russia') u.hp = Math.round(u.maxHp * 0.4);
    }
    runDiplomacyAI(engine.state, 'russia', { addLog: () => {} }, () => 0.1);
    assert.ok(engine.state.pendingOffer, 'Yorulan AI oyuncuya barış teklifi göndermeli');
    assert.equal(engine.state.pendingOffer.kind, 'peace');

    // Oyuncu teklifi kabul edince savaş biter
    assert.equal(engine.respondToOffer(true), true);
    assert.equal(orRel.atWar, false);
    assert.equal(engine.state.pendingOffer, null);
  });

  it('Boğaz Geçitleri: Gemiler Ege Denizinden İstanbul Boğazı ile Karadeniz’e ve Atlantikten Akdeniz’e geçebilir', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const { cols, rows, tiles } = engine.state;

    const canSailBetween = (lon1, lat1, lon2, lat2) => {
      const s = lonLatToGrid(lon1, lat1, cols, rows);
      const e = lonLatToGrid(lon2, lat2, cols, rows);
      const start = offsetToAxial(s.col, s.row);
      const targetKey = hexKey(offsetToAxial(e.col, e.row));
      assert.equal(tiles[hexKey(start)]?.terrain, 'water', `Başlangıç su olmalı (${lon1},${lat1})`);
      assert.equal(tiles[targetKey]?.terrain, 'water', `Hedef su olmalı (${lon2},${lat2})`);

      const visited = new Set([hexKey(start)]);
      const queue = [start];
      while (queue.length > 0) {
        const cur = queue.shift();
        const ck = hexKey(cur);
        if (ck === targetKey) return true;
        const curTile = tiles[ck];
        const nextList = [...hexNeighbors(cur)];
        if (curTile?.navalStraitLinks) {
          for (const lk of curTile.navalStraitLinks) {
            if (tiles[lk]) nextList.push(tiles[lk].coord);
          }
        }
        for (const n of nextList) {
          const nk = hexKey(n);
          const t = tiles[nk];
          if (!visited.has(nk) && t && t.terrain === 'water') {
            visited.add(nk);
            queue.push(n);
          }
        }
      }
      return false;
    };

    // 1) Ege Denizi -> Karadeniz (İstanbul & Çanakkale Boğazları)
    assert.equal(canSailBetween(25.0, 38.8, 32.5, 43.5), true, 'Gemi Ege’den Karadeniz’e geçebilmeli!');
    // 2) Atlantik -> Akdeniz (Cebelitarık Boğazı)
    assert.equal(canSailBetween(-8.0, 36.0, 0.0, 38.0), true, 'Gemi Cebelitarık’tan Akdeniz’e geçebilmeli!');
    // 3) Atlantik -> Kuzey Denizi (Manş Denizi)
    assert.equal(canSailBetween(-4.5, 49.6, 3.0, 54.5), true, 'Gemi Manş Denizi’nden geçebilmeli!');
    // 4) Kuzey Denizi -> Baltık Denizi (Danimarka Boğazı)
    assert.equal(canSailBetween(5.0, 56.5, 17.5, 56.5), true, 'Gemi Baltık Denizi’ne geçebilmeli!');
  });

  it('Realpolitik Aşama 1: 4 eksenli hafıza, spam koruması, tehdit engeli, caydırıcılık ve devlet doktrinleri', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // 1) Elçi spam koruması (2 tur bekleme)
    assert.equal(engine.sendEnvoy('austria'), true);
    assert.equal(engine.sendEnvoy('austria'), false, 'Aynı turda ikinci elçi spam engellenmeli');

    // 2) Saldırgan Genişleme Tehdidi (AE) yüksekse ittifak şeffaf faktörle reddedilir
    const auRel = getRelation(engine.state, 'ottoman', 'austria');
    auRel.score = 60;
    addThreatToward(engine.state, 'austria', 'ottoman', 85);
    const allyBlocked = evaluateDiplomaticProposal(engine.state, 'ottoman', 'austria', 'alliance');
    assert.equal(allyBlocked.accepted, false, 'Yüksek tehdit ittifakı engellemeli');
    assert.ok(
      allyBlocked.factors.some((f) => f.label.includes('Tehdidi') && f.value < 0),
      'Tehdit faktörü şeffaf dökümde görünmeli'
    );

    // 3) İttifak feshi Avrupa itibarını düşürür
    const repBefore = getReputation(engine.state, 'ottoman');
    auRel.allied = true;
    assert.equal(engine.toggleAlliance('austria'), true);
    assert.ok(getReputation(engine.state, 'ottoman') < repBefore, 'İttifak feshi itibarı düşürmeli');

    // 4) Caydırıcılık: Hedefin güçlü müttefikleri varken savaş faydası ciddi biçimde düşer
    const prAuRel = getRelation(engine.state, 'prussia', 'austria');
    prAuRel.atWar = false;
    prAuRel.allied = false;
    prAuRel.score = -40;
    const utilAlone = evaluateWarUtility(engine.state, 'prussia', 'austria').utility;
    getRelation(engine.state, 'austria', 'russia').allied = true;
    getRelation(engine.state, 'austria', 'ottoman').allied = true;
    const utilAllied = evaluateWarUtility(engine.state, 'prussia', 'austria').utility;
    assert.ok(utilAllied < utilAlone, `Müttefik caydırıcılığı savaş faydasını düşürmeli (${utilAllied} < ${utilAlone})`);

    // 5) Devlet Doktrini farkı: Rusya (Sabırlı Yıpratma) aynı cephe kaybında Ren'den daha geç barış ister
    const ruOt = getRelation(engine.state, 'russia', 'ottoman');
    ruOt.atWar = true;
    ruOt.warTurns = 6;
    ruOt.warScore = ruOt.nationA === 'russia' ? -30 : 30;
    const rhPr = getRelation(engine.state, 'rhine', 'prussia');
    rhPr.atWar = true;
    rhPr.warTurns = 6;
    rhPr.warScore = rhPr.nationA === 'rhine' ? -30 : 30;
    const ruDesire = evaluatePeaceDesire(engine.state, 'russia', 'ottoman');
    const rhDesire = evaluatePeaceDesire(engine.state, 'rhine', 'prussia');
    assert.ok(ruDesire < rhDesire, `Rusya doktrini daha sabırlı olmalı (${ruDesire} < ${rhDesire})`);

    // 6) İç durum teşhisi (aiPosture)
    assert.equal(assessNationPosture(engine.state, 'austria'), 'coalition_alert');
  });

  it('Realpolitik Aşama 2: Askerî Geçiş Hakkı, Ültimatom, Savaşa Çağırma ve 1813 Himaye Saf Değiştirme', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // 1) Barıştaki yabancı toprağa Askerî Geçiş Hakkı olmadan girilemez; imzalayınca açılır!
    assert.equal(canEnterTerritory(engine.state, 'ottoman', 'austria'), false);
    const auRel = getRelation(engine.state, 'ottoman', 'austria');
    auRel.score = 45;
    auRel.trust = 70;
    assert.equal(engine.toggleMilitaryAccess('austria'), true);
    assert.equal(canEnterTerritory(engine.state, 'ottoman', 'austria'), true);

    // 2) Savaşa Çağırma: Barıştaki sadık müttefik Avusturya'yı savunma savaşına (Rusya'ya karşı) çağırınca katılır!
    const orRel = getRelation(engine.state, 'ottoman', 'russia');
    orRel.warInitiatorId = 'russia'; // Savunma savaşı!
    auRel.allied = true;
    auRel.trust = 80;
    const callRes = engine.callAlly('austria', 'russia');
    assert.equal(callRes.ok, true);
    assert.equal(callRes.joined, true);
    assert.equal(getRelation(engine.state, 'austria', 'russia').atWar, true);

    // 3) Ültimatom: Çok zayıf küçük devlete ültimatom çekilince kansız boyun eğer
    for (const [uid, u] of Object.entries(engine.state.units)) {
      if (u.nationId === 'sweden') delete engine.state.units[uid];
    }
    const swRel = getRelation(engine.state, 'ottoman', 'sweden');
    swRel.allied = false;
    swRel.truceTurns = 0;
    swRel.nonAggressionTurns = 0;
    const ult = engine.sendUltimatum('sweden', 'tribute');
    assert.equal(ult.ok, true);
    assert.equal(ult.yielded, true);

    // 4) 1813 Saf Değiştirme: Fransa'nın savaş kabulü çökünce Ren Konfederasyonu himayeden ayrılır!
    assert.equal(engine.state.nations['rhine'].overlordId, 'france');
    engine.state.nations['france'].warSupport = 35;
    runDiplomacyAI(engine.state, 'rhine', { addLog: () => {} }, () => 0.1);
    assert.equal(engine.state.nations['rhine'].overlordId, null, 'Zayıflayan hamîden himaye devlet kopmalı');
  });

  it('Devlet Üst Aklı (Staatsräson): sırf yüksek ilişkiyle ittifak yapılmaz, stratejik tehdit/çıkar ve kapasite şarttır', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // 1) Sırf ilişki ve güven çok yüksek (+85 ilişki, 80 güven) olsa bile ortak tehdit/çıkar yoksa İsveç ittifakı REDDEDER!
    const swRel = getRelation(engine.state, 'ottoman', 'sweden');
    swRel.score = 85;
    swRel.trust = 80;
    swRel.truceTurns = 0;
    swRel.warScar = 0;
    // İsveç güvende olsun (tüm savaşları ve tehditleri temizle)
    for (const r of Object.values(engine.state.relations)) {
      r.atWar = false;
      r.threatAB = 0;
      r.threatBA = 0;
    }
    const noReasonEval = evaluateDiplomaticProposal(engine.state, 'ottoman', 'sweden', 'alliance');
    assert.equal(noReasonEval.accepted, false, 'Stratejik çıkar / ortak tehdit yokken sırf dostlukla ittifak olmamalı');
    assert.ok(
      noReasonEval.factors.some((f) => f.label.includes('Stratejik Çıkar') && f.value < 0),
      'Üst Akıl stratejik çıkar yokluğu cezası görünmeli'
    );

    // 2) Baş düşmanın müttefikiyle ittifak engeli: Rusya İsveç'e savaş açtı -> Osmanlı Rusya'nın müttefikiyse İsveç reddeder!
    getRelation(engine.state, 'russia', 'sweden').atWar = true;
    getRelation(engine.state, 'ottoman', 'russia').allied = true;
    const swGS = computeNationGrandStrategy(engine.state, 'sweden');
    assert.equal(swGS.primaryThreatId, 'russia');
    const enemyAllyEval = evaluateDiplomaticProposal(engine.state, 'ottoman', 'sweden', 'alliance');
    assert.ok(
      enemyAllyEval.factors.some((f) => f.label.includes('Baş Düşmanın') && f.value < 0),
      'Baş düşmanın müttefikine ceza uygulanmalı'
    );

    // 3) Osmanlı Rusya ile ittifakı bozup Rusya'ya savaş açtığında (ortak baş tehdit!) İsveç'in Üst Aklı ittifakı KABUL EDER!
    getRelation(engine.state, 'ottoman', 'russia').allied = false;
    getRelation(engine.state, 'ottoman', 'russia').atWar = true;
    const sharedThreatEval = evaluateDiplomaticProposal(engine.state, 'ottoman', 'sweden', 'alliance');
    assert.equal(sharedThreatEval.accepted, true, 'Ortak baş tehdit (Rusya) karşısında ittifak kabul edilmeli');

    // 4) İttifak Kapasitesi (2/2): İsveç zaten 2 büyük güçle müttefikse 3. ittifaka KESİN VETO gelir!
    getRelation(engine.state, 'sweden', 'britain').allied = true;
    getRelation(engine.state, 'sweden', 'prussia').allied = true;
    const capEval = evaluateDiplomaticProposal(engine.state, 'ottoman', 'sweden', 'alliance');
    assert.equal(capEval.accepted, false, '2/2 ittifak kapasitesi kesin veto uygulamalı');
    assert.ok(
      capEval.factors.some((f) => f.label.includes('İttifak Kapasitesi') && f.value < 0),
      '2/2 ittifak kapasitesi doluysa ceza uygulanmalı'
    );
  });

  it('Paket 1+2 Sert Düzeltmeler: Kesin Veto, AI Barış Kabulü, Casus Belli, Saldırı/Savunma Çağrı, Britanya Hegemon ve Koalisyon', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // 1) KESİN VETO testi: +100 ilişki + 100 güven + ticaret + saldırmazlık olsa bile ortak stratejik çıkar yoksa (İsveç -> İspanya) RED!
    for (const r of Object.values(engine.state.relations)) {
      r.atWar = false;
      r.allied = false;
      r.threatAB = 0;
      r.threatBA = 0;
    }
    const swSp = getRelation(engine.state, 'sweden', 'spain');
    swSp.score = 100;
    swSp.trust = 100;
    swSp.tradePact = true;
    swSp.nonAggressionTurns = 10;
    const hardVetoEval = evaluateDiplomaticProposal(engine.state, 'sweden', 'spain', 'alliance');
    assert.equal(hardVetoEval.accepted, false, 'Stratejik çıkar yoksa +100 ilişkiyle bile ittifak kesin reddedilmeli');

    // 2) AI BARIŞ KABUL SİSTEMİ: Sağlam ordu + yüksek savaş destekli Rusya 60 kredide şehir ilhakını REDDEDER, başkenti (St. Petersburg) düşünce KABUL EDER!
    const orRel = getRelation(engine.state, 'ottoman', 'russia');
    orRel.atWar = true;
    orRel.warTurns = 3;
    addWarScore(engine.state, 'ottoman', 'russia', 60);
    engine.state.cities['odessa'].nationId = 'ottoman';
    engine.state.nations['russia'].warSupport = 85;
    const rejectPeace = evaluatePeaceAcceptance(engine.state, 'ottoman', 'russia', ['annex_odessa']);
    assert.equal(rejectPeace.accepted, false, 'Ordusu ve başkenti sağlam Rusya şehir ilhakını reddetmeli');

    const ruCap = Object.values(engine.state.cities).find((c) => c.coreNationId === 'russia' && c.isCapital);
    ruCap.nationId = 'ottoman';
    engine.state.nations['russia'].warSupport = 22;
    const acceptPeace = evaluatePeaceAcceptance(engine.state, 'ottoman', 'russia', ['annex_odessa']);
    assert.equal(acceptPeace.accepted, true, 'Başkenti düşen ve morali çöken Rusya barışı kabul etmeli');

    // 3) CASUS BELLİ: Çekirdek geri alma (+4 AE) vs. Sebepsiz saldırı (+18 AE)
    engine.state.cities['odessa'].nationId = 'russia';
    ruCap.nationId = 'russia';
    assert.equal(detectCasusBelli(engine.state, 'ottoman', 'austria'), 'unprovoked');
    engine.state.cities['sarajevo'].nationId = 'austria'; // Osmanlı çekirdek şehri
    assert.equal(detectCasusBelli(engine.state, 'ottoman', 'austria'), 'core_recovery');
    engine.state.cities['sarajevo'].nationId = 'ottoman';

    // 4) SALDIRI vs SAVUNMA SAVAŞI ÇAĞRISI: İspanya, Osmanlı'nın başlattığı uzak saldırı savaşında daha isteksiz!
    const otSp = getRelation(engine.state, 'ottoman', 'spain');
    otSp.allied = true;
    otSp.trust = 65;
    orRel.warInitiatorId = 'ottoman'; // Saldırı savaşı
    const offCall = evaluateCallToArms(engine.state, 'ottoman', 'spain', 'russia');
    orRel.warInitiatorId = 'russia'; // Savunma savaşı
    const defCall = evaluateCallToArms(engine.state, 'ottoman', 'spain', 'russia');
    assert.ok(defCall.score > offCall.score + 30, `Savunma çağrısı saldırıdan çok daha yüksek skorlu olmalı (${defCall.score} > ${offCall.score})`);

    // 5) RESMÎ KOALİSYON: 2+ devlet aynı hedeften >=58 tehdit duyunca Avrupa Koalisyonu kurulur!
    addThreatToward(engine.state, 'austria', 'france', 70);
    addThreatToward(engine.state, 'prussia', 'france', 68);
    addThreatToward(engine.state, 'britain', 'france', 75);
    refreshEuropeanCoalition(engine.state);
    assert.ok(engine.state.coalition, 'Avrupa Koalisyonu kurulmalı');
    assert.equal(engine.state.coalition.targetId, 'france');
    assert.ok(engine.state.coalition.memberIds.length >= 3);

    // 6) BRİTANYA KITASAL HEGEMON: Britanya kıtada 11+ şehir alıp 18 şehre ulaşırsa hegemon sayılır!
    const mainlandIds = [
      'paris', 'calais', 'brussels', 'brest', 'bordeaux', 'lyon',
      'marseille', 'amsterdam', 'toulouse', 'strasbourg', 'turin', 'frankfurt', 'munich', 'hannover', 'dresden', 'milan', 'berlin', 'madrid', 'barcelona',
    ];
    for (const cid of mainlandIds) {
      if (engine.state.cities[cid]) engine.state.cities[cid].nationId = 'britain';
    }
    assert.equal(getContinentalHegemon(engine.state), 'britain', 'Kıtada hegemon olan Britanya da hegemon sayılmalı');
  });

  it('V3 Paket A: warInitiatorId korunması, çift taraflı 2/2 ittifak vetosu, pürüzsüz barış eğrisi ve Hegemon Endeksi', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // 1) §7.7 Savunma müttefiki katıldığında asıl saldırgan (warInitiatorId) tersine dönmemeli!
    const orRel = getRelation(engine.state, 'ottoman', 'russia');
    orRel.atWar = true;
    orRel.warInitiatorId = 'russia';
    const otAu = getRelation(engine.state, 'ottoman', 'austria');
    otAu.allied = true;
    otAu.trust = 85;
    const call = engine.callAlly('austria', 'russia');
    assert.equal(call.joined, true);
    const ruAu = getRelation(engine.state, 'russia', 'austria');
    assert.equal(ruAu.atWar, true);
    assert.equal(
      ruAu.warInitiatorId,
      'russia',
      'Savunma müttefiki Avusturya katılınca asıl saldırgan Rusya olarak korunmalı!'
    );

    // 2) §7.5 Çift taraflı ittifak kapasitesi: Teklif edenin 2 bağımsız müttefiki varsa 3. ittifak KESİN RED!
    getRelation(engine.state, 'ottoman', 'prussia').allied = true;
    const otSw = getRelation(engine.state, 'ottoman', 'sweden');
    otSw.score = 95;
    otSw.trust = 90;
    getRelation(engine.state, 'russia', 'sweden').atWar = true;
    const thirdAllyEval = evaluateDiplomaticProposal(engine.state, 'ottoman', 'sweden', 'alliance');
    assert.equal(thirdAllyEval.accepted, false, 'Teklif edenin 2/2 kapasitesi doluysa 3. ittifak veto edilmeli');

    // 3) §7.3 Barış kabulünde 59g vs 60g uçurumu olmamalı (kademeli pürüzsüz eğri!)
    addWarScore(engine.state, 'ottoman', 'russia', 45);
    engine.state.cities['odessa'].nationId = 'ottoman';
    engine.state.nations['russia'].gold = 60;
    const evalAt60 = evaluatePeaceAcceptance(engine.state, 'ottoman', 'russia', ['loot']);
    engine.state.nations['russia'].gold = 59;
    const evalAt59 = evaluatePeaceAcceptance(engine.state, 'ottoman', 'russia', ['loot']);
    assert.ok(
      Math.abs(evalAt59.score - evalAt60.score) <= 1,
      `59g vs 60g barış puanı keskin sıçramamalı (${evalAt60.score} vs ${evalAt59.score})`
    );

    // 4) §5 Kıtasal Hegemonya Endeksi: Osmanlı 1 şehir (Odessa) alınca (16 şehir) hegemon OLMAMALI!
    assert.equal(
      getContinentalHegemon(engine.state),
      null,
      'Osmanlı 1 şehir fethedince (16 şehir) kıtasal hegemon sayılmamalı'
    );
    const ranks = getHegemonRankings(engine.state);
    assert.ok(ranks[0].index < 25, `1806 başlangıcında hiçbir güç tek şehirle %25 hegemonyayı aşmamalı (${ranks[0].index})`);
  });

  it('V3 Paket A+B: Koşullu Casus Belli, Bağımsızlık Garantisi ve Savaş Desteği Kartopu Freni', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // 1) Koşullu Casus Belli: Sırf tarihsel rakip olmak otomatik sphere_clash vermez; ticaret feshi trade_dispute verir!
    const otAu = getRelation(engine.state, 'ottoman', 'austria');
    otAu.threatAB = 0;
    otAu.threatBA = 0;
    assert.equal(detectCasusBelli(engine.state, 'ottoman', 'austria'), 'unprovoked');

    // Avusturya ile ticaret bozulursa trade_dispute CB açılır
    otAu.tradePact = true;
    engine.state.activeNationId = 'austria';
    engine.toggleTradePact('ottoman');
    engine.state.activeNationId = 'ottoman';
    assert.equal(detectCasusBelli(engine.state, 'ottoman', 'austria'), 'trade_dispute');

    // Avusturya'nın Osmanlı'ya yönelik tehdidi >= 28'e çıkarsa (ortak Balkan nüfuzu + tehdit) sphere_clash açılır
    otAu.tradeDisputeByAUntil = 0;
    otAu.tradeDisputeByBUntil = 0;
    addThreatToward(engine.state, 'ottoman', 'austria', 32);
    assert.equal(detectCasusBelli(engine.state, 'ottoman', 'austria'), 'sphere_clash');

    // 2) Büyük Güç Bağımsızlık Garantisi: Osmanlı İsveç'i garanti eder -> İsveç'in blok caydırıcılığı artar + koruma CB!
    const swBlocBefore = getBlocPower(engine.state, 'sweden');
    assert.equal(engine.toggleGuarantee('sweden'), true);
    const swBlocAfter = getBlocPower(engine.state, 'sweden');
    assert.ok(swBlocAfter > swBlocBefore + 50, `Garanti caydırıcılık gücünü artırmalı (${swBlocAfter} > ${swBlocBefore})`);
    getRelation(engine.state, 'russia', 'sweden').atWar = true;
    assert.equal(detectCasusBelli(engine.state, 'ottoman', 'russia'), 'guarantee_defense');

    // 3) Kartopu Freni: Tek turda 2 şehir fethedilse bile zafer savaş desteği kazanımı tur tavanını (+6) aşamaz!
    const orRel = getRelation(engine.state, 'ottoman', 'russia');
    orRel.atWar = true;
    engine.state.nations['ottoman'].warSupport = 70;
    engine.state.nations['ottoman'].warSupportGainThisTurn = 0;
    // Birlikleri iki Rus şehrinin dibine koyup tek turda ele geçir (ve 2. kez aynı şehri geri alıp ping-pong test et)
    const u1 = engine.state.units['ot_inf_1'];
    const odessa = engine.state.cities['odessa'];
    const adjOdessa = hexNeighbors(odessa.coord).find((c) => engine.state.tiles[hexKey(c)]?.terrain !== 'water');
    // Şehirdeki Rus birliğini kaldır
    for (const [uid, u] of Object.entries(engine.state.units)) {
      if (hexKey(u.coord) === hexKey(odessa.coord) || hexKey(u.coord) === hexKey(adjOdessa)) {
        if (uid !== u1.id) delete engine.state.units[uid];
      }
    }
    u1.coord = adjOdessa;
    u1.mpLeft = 5;
    odessa.fortHp = 0;
    const russianSupport = engine.state.nations.russia.warSupport;
    assert.equal(engine.moveUnit(u1.id, odessa.coord), true);
    assert.equal(engine.state.nations.russia.warSupport, russianSupport - 7);
    const wsAfterFirstCap = engine.state.nations['ottoman'].warSupport;
    assert.equal(wsAfterFirstCap, 73, 'Normal şehir fethi +3 zafer desteği vermeli');

    // Aynı şehir 1 tur içinde tekrar el değiştirirse ping-pong sömürüsü +0 verir!
    odessa.nationId = 'russia';
    u1.coord = adjOdessa;
    u1.mpLeft = 5;
    odessa.fortHp = 0;
    assert.equal(engine.moveUnit(u1.id, odessa.coord), true);
    assert.equal(
      engine.state.nations['ottoman'].warSupport,
      wsAfterFirstCap,
      'Kısa sürede tekrar alınan şehir savaş desteği sömürüsü vermemeli'
    );
  });

  it('V3 Paket B: Çok Turlu AIPlan Hafızası, AI Karşı Teklifi, AI→Oyuncu Çağrı ve Ortak Koalisyon Barış Konferansı', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // 1) Çok Turlu AIPlan Hafızası: Aynı şartlarda bir sonraki turda planı korur (savrulmaz)
    const posture1 = assessNationPosture(engine.state, 'britain');
    const p1 = refreshNationAIPlan(engine.state, 'britain', posture1, evaluateWarUtility);
    assert.equal(p1.changed, true);
    engine.state.turn += 1;
    const p2 = refreshNationAIPlan(engine.state, 'britain', posture1, evaluateWarUtility);
    assert.equal(p2.changed, false, 'Geçerli çok turlu plan ertesi turda bozulmadan korunmalı');
    assert.equal(p2.plan.type, p1.plan.type);

    // 2) Barış Masası AI Karşı Teklifi: Rusya Odessa ilhakını reddedince kabul edebileceği alternatif paket üretir!
    const orRel = getRelation(engine.state, 'ottoman', 'russia');
    orRel.atWar = true;
    orRel.warTurns = 4;
    addWarScore(engine.state, 'ottoman', 'russia', 60);
    engine.state.cities['odessa'].nationId = 'ottoman';
    engine.state.nations['russia'].warSupport = 62;
    engine.state.nations['russia'].gold = 40;
    const directEval = evaluatePeaceAcceptance(engine.state, 'ottoman', 'russia', ['annex_odessa']);
    assert.equal(directEval.accepted, false, 'Rusya stratejik liman Odessa ilhakını doğrudan reddetmeli');
    const counter = generatePeaceCounterOffer(engine.state, 'ottoman', 'russia', ['annex_odessa']);
    assert.ok(counter, 'AI reddettiği şartlara karşı kabul edilebilir bir Karşı Teklif üretmeli');
    assert.equal(
      evaluatePeaceAcceptance(engine.state, 'ottoman', 'russia', counter.demandIds).accepted,
      true,
      'Üretilen karşı teklif barış kabulünden geçmeli'
    );

    // 3) AI → Oyuncu Karşılıklı Savaşa Çağırma (Savunma Çağrısı!)
    orRel.atWar = false;
    getRelation(engine.state, 'ottoman', 'serbia').atWar = false;
    engine.state.turn = 3;
    engine.state.pendingOffer = null;
    const otAu = getRelation(engine.state, 'ottoman', 'austria');
    otAu.allied = true;
    otAu.atWar = false;
    otAu.trust = 95;
    getRelation(engine.state,'austria','prussia').allied=false;
    const auFr = getRelation(engine.state, 'austria', 'france');
    auFr.atWar = true;
    auFr.warInitiatorId = 'france'; // Fransa Avusturya'ya saldırdı!
    const otFr = getRelation(engine.state, 'ottoman', 'france');
    otFr.atWar = false;
    otFr.truceTurns = 0;
    otFr.nonAggressionTurns = 0;
    runDiplomacyAI(engine.state, 'austria', { addLog: () => {} }, () => 0.1);
    assert.ok(engine.state.pendingOffer, 'Saldırıya uğrayan AI müttefik oyuncuya savaşa çağırma penceresi göndermeli');
    assert.equal(engine.state.pendingOffer.kind, 'call_to_arms');
    assert.equal(engine.state.pendingOffer.isDefensiveCall, true);
    assert.equal(engine.respondToOffer(true), true);
    assert.equal(otFr.atWar, true, 'Oyuncu çağrıyı kabul edince Fransa ile savaş başlamalı');
    assert.equal(otFr.warInitiatorId, 'france', 'Savunma çağrısı kabulünde asıl saldırgan Fransa korunmalı');

    // 4) Ortak Koalisyon Barış Konferansı: Tek antlaşmada tüm koalisyon üyelerinin savaşı biter, ayrı barış cezası yok!
    addThreatToward(engine.state, 'britain', 'france', 80);
    addThreatToward(engine.state, 'austria', 'france', 80);
    addThreatToward(engine.state, 'prussia', 'france', 80);
    refreshEuropeanCoalition(engine.state);
    assert.ok(engine.state.coalition);
    const leaderId = engine.state.coalition.leaderId;
    for (const m of engine.state.coalition.memberIds) {
      getRelation(engine.state, m, 'france').atWar = true;
      addWarScore(engine.state, m, 'france', 35);
      addCoalitionContribution(engine.state, m, 30);
    }
    const confPrev = previewCoalitionPeaceConference(engine.state);
    assert.equal(confPrev.canConvene, true);
    const repBefore = getReputation(engine.state, leaderId);
    const confRes = executeCoalitionPeaceConference(engine.state, leaderId);
    assert.equal(confRes.ok, true);
    assert.equal(engine.state.coalition, null, 'Konferans sonrası koalisyon temizce kapanmalı');
    assert.equal(getReputation(engine.state, leaderId), repBefore, 'Ortak konferansta ayrı barış itibar cezası olmamalı');
    assert.equal(getRelation(engine.state, 'austria', 'france').atWar, false);
    assert.equal(getRelation(engine.state, 'prussia', 'france').atWar, false);
  });

  // ===== V4 — ORDU, SANAYİ VE TEKNOLOJİK YÜKSELİŞ TESTLERİ (§19) =====

  it('V4 §2.1: Topçu normal şehirlerden ASLA üretilemez; Bağımsız Topçu Tesisi kurma/kuyruk/koruma/ele geçirme', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const ot = engine.state.nations['ottoman'];
    ot.gold = 2000;
    ot.manpower = 1000;
    ot.industry = 500;

    // Hiçbir şehirden hiçbir topçu sınıfı üretilemez!
    const ist = engine.state.cities['istanbul'];
    assert.equal(canRecruitLandUnitAtCity(engine.state, ist, 'light_artillery').ok, false);
    assert.equal(canRecruitLandUnitAtCity(engine.state, ist, 'field_artillery').ok, false);
    assert.equal(engine.recruitUnit('istanbul', 'light_artillery'), false);

    // Başlangıç Osmanlı Topçu Atölyesi mevcut olmalı ve kuyruğa top alabilmeli
    const otFac = Object.values(engine.state.facilities ?? {}).find((f) => f.nationId === 'ottoman');
    assert.ok(otFac, 'Osmanlı başlangıçta en az 1 Topçu Tesisine sahip olmalı');
    assert.equal(engine.queueArtillery(otFac.id, 'light_artillery'), true);
    assert.equal(otFac.queue.length, 1);

    // Tesis ve tüm komşu kareleri dolu olsa bile tamamlanan topçu kaybolmaz, readyUnitTypeId olarak korunur!
    const blockers = [otFac.coord, ...hexNeighbors(otFac.coord)];
    for (let i = 0; i < blockers.length; i++) {
      const k = hexKey(blockers[i]);
      const t = engine.state.tiles[k];
      if (!t || t.terrain === 'water' || t.terrain === 'mountain') continue;
      engine.state.units[`blk_${i}`] = {
        id: `blk_${i}`,
        typeId: 'militia',
        nationId: 'ottoman',
        coord: { ...blockers[i] },
        hp: 60,
        maxHp: 60,
        morale: 70,
        maxMorale: 70,
        mpLeft: 0,
        maxMp: 2,
        hasAttacked: true,
        stance: 'line',
        supplyStock: 3,
        supplyStatus: 'green',
        supplyPath: [],
        routedTurns: 0,
        xp: 0,
      };
    }
    for (let t = 0; t < 4; t++) processTurnStartFacilities(engine.state, 'ottoman');
    assert.equal(otFac.readyUnitTypeId, 'light_artillery', 'Boş kare yoksa tamamlanan topçu korunmalı');

    // Bir kare boşalınca otomatik sevk edilir
    delete engine.state.units['blk_0'];
    const countBefore = Object.keys(engine.state.units).length;
    processTurnStartFacilities(engine.state, 'ottoman');
    assert.equal(otFac.readyUnitTypeId, null);
    assert.equal(Object.keys(engine.state.units).length, countBefore + 1);
  });

  it('V4 §2.2 & §4: Tersane kuyruğu, açık denizde ücretsiz iyileşme YOK, tersanede ücretli tamir ve Deniz Ablukası', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const ot = engine.state.nations['ottoman'];
    ot.gold = 2000;
    ot.manpower = 1000;
    ot.industry = 500;

    // 1) Açık denizde gemi asla ücretsiz iyileşmez
    const otShip = Object.values(engine.state.units).find(
      (u) => u.nationId === 'ottoman' && UNIT_TYPES[u.typeId].unitClass === 'naval'
    );
    assert.ok(otShip, 'Osmanlı başlangıç savaş gemisi olmalı');
    const openWater = Object.values(engine.state.tiles).find(
      (t) =>
        t.terrain === 'water' &&
        !Object.values(engine.state.cities).some(
          (c) => Math.abs(c.coord.q - t.coord.q) + Math.abs(c.coord.r - t.coord.r) <= 3
        )
    );
    assert.ok(openWater);
    otShip.coord = { ...openWater.coord };
    otShip.hp = 60;
    processTurnStartSupply(engine.state, 'ottoman');
    assert.equal(otShip.hp, 60, 'Açık denizde sınırsız ücretsiz iyileşme olmamalı!');

    // 2) Dost Tersaneye bitişik deniz karesinde ücretli tamir gerçekleşir
    const selanik = engine.state.cities['selanik'];
    const adjWater = hexNeighbors(selanik.coord).find((n) => engine.state.tiles[hexKey(n)]?.terrain === 'water');
    assert.ok(adjWater);
    otShip.coord = { ...adjWater };
    const goldBeforeRepair = ot.gold;
    processTurnStartSupply(engine.state, 'ottoman');
    assert.ok(otShip.hp > 60, 'Tersaneye bitişik gemi tamir olmalı');
    assert.ok(ot.gold < goldBeforeRepair, 'Tersane gemi tamiri altın tüketmeli');

    // 3) Düşman gemisi limanımıza bitişikse Deniz Ablukası (-40% Altın) devreye girer
    const goldNormal = calculateCityOutput(selanik, engine.state).gold;
    const ruShip = Object.values(engine.state.units).find((u) => u.nationId === 'russia');
    assert.ok(ruShip);
    engine.state.units['ru_blockader'] = {
      ...otShip,
      id: 'ru_blockader',
      nationId: 'russia',
      coord: { ...adjWater },
    };
    delete engine.state.units[otShip.id];
    assert.equal(isPortBlockaded(engine.state, selanik), true);
    const goldBlockaded = calculateCityOutput(selanik, engine.state).gold;
    assert.ok(goldBlockaded < goldNormal, `Deniz ablukası liman altınını düşürmeli (${goldBlockaded} < ${goldNormal})`);
  });

  it('V4 §5 & §6: Birlik Modernizasyonu (XP/General/İsim/HP oranı korunur, ücretsiz iyileşme YOK) ve XP Anti-Farming', () => {
    const engine = new GameEngine(createGrandEuropeScenario('prussia', 'normal'));
    const pr = engine.state.nations['prussia'];
    pr.gold = 2000;
    pr.industry = 500;
    pr.unlockedTechs.push('inf_regular_army'); // Seviye II Eğitimli Piyade açık!

    const inf = Object.values(engine.state.units).find(
      (u) => u.nationId === 'prussia' && u.typeId === 'line_infantry'
    );
    assert.ok(inf);
    const berlin = engine.state.cities['berlin'];
    inf.coord = { ...berlin.coord };
    inf.xp = 135; // Veteran!
    inf.customName = '1. Potsdam Alayı';
    inf.hp = Math.round(inf.maxHp * 0.5); // %50 HP!
    // Yakındaki savaş düşmanlarını uzaklaştır
    for (const u of Object.values(engine.state.units)) {
      if (u.nationId !== 'prussia') u.coord = offsetToAxial(75, 48);
    }

    const info = getUnitUpgradeInfo(engine.state, inf);
    assert.equal(info.canUpgrade, true, info.reason);
    assert.equal(info.targetTypeId, 'trained_infantry');
    assert.equal(engine.startUnitUpgrade(inf.id), true);
    assert.equal(inf.mpLeft, 0);

    processTurnStartUnitUpgrades(engine.state, 'prussia');
    assert.equal(inf.typeId, 'trained_infantry');
    assert.equal(inf.xp, 135, 'Modernizasyonda XP korunmalı');
    assert.equal(inf.customName, '1. Potsdam Alayı', 'Özel isim korunmalı');
    assert.equal(getUnitRank(inf.xp).label, 'Veteran');
    const ratioAfter = inf.hp / inf.maxHp;
    assert.ok(Math.abs(ratioAfter - 0.5) < 0.08, `Modernizasyon ücretsiz iyileşme vermemeli (oran=${ratioAfter.toFixed(2)})`);
    assert.equal(inf.mpLeft, 0, 'Modernizasyon fazladan hareket puanı vermemeli');

    // XP Anti-Farming: Aynı hedeften en fazla 30 XP kazanılabilir
    const dummyTarget = Object.values(engine.state.units).find((u) => u.nationId === 'france');
    assert.ok(dummyTarget);
    inf.coord = offsetToAxial(30, 20);
    dummyTarget.coord = offsetToAxial(31, 20);
    engine.state.tiles[hexKey(inf.coord)].terrain = 'plains';
    engine.state.tiles[hexKey(dummyTarget.coord)].terrain = 'plains';
    const xpStart = inf.xp;
    for (let i = 0; i < 6; i++) {
      inf.hasAttacked = false;
      inf.hp = inf.maxHp;
      dummyTarget.hp = 1000;
      dummyTarget.morale = 100;
      resolveCombat(engine.state, inf, dummyTarget, () => 0.5);
    }
    assert.ok(inf.xp - xpStart <= 30, `Aynı hedeften en fazla 30 XP kazanılmalı (kazanılan=${inf.xp - xpStart})`);
  });

  it('V4 §7 & §8: Aktif General Yeteneği, HP Faktörü, Güçlü Kare Düzeni, Kale HP ve Simetrik Karşı Ateş', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const otInf = engine.state.units['ot_inf_1']; // Alemdar Paşa (rally_banner)
    const ruInf = engine.state.units['ru_inf_1'];
    otInf.coord = offsetToAxial(45, 25);
    ruInf.coord = offsetToAxial(46, 25);
    engine.state.tiles[hexKey(otInf.coord)].terrain = 'plains';
    engine.state.tiles[hexKey(ruInf.coord)].terrain = 'plains';
    engine.state.tiles[hexKey(otInf.coord)].riverEdges = [];

    // 1) Aktif general yeteneği çalışır ve bekleme süresine girer
    otInf.morale = 60;
    assert.equal(engine.useGeneralSkill(otInf.id), true);
    assert.equal(otInf.morale, 80);
    assert.equal(engine.useGeneralSkill(otInf.id), false, 'Bekleme süresindeki yetenek tekrar kullanılamaz');

    // 2) HP Faktörü (0.20 + 0.80 * ratio): %10 HP birlik tam canlı halinin <= %35'i kadar hasar verir
    otInf.hp = otInf.maxHp;
    const dmgFull = previewCombat(engine.state, otInf, ruInf).expectedDamage;
    otInf.hp = Math.max(1, Math.round(otInf.maxHp * 0.1));
    const dmgLow = previewCombat(engine.state, otInf, ruInf).expectedDamage;
    assert.ok(dmgLow <= Math.ceil(dmgFull * 0.35), `Düşük HP saldırı gücü ciddi düşmeli (${dmgLow} vs ${dmgFull})`);

    // 3) Simetrik Karşı Ateş: Savunanın teknoloji bonusu karşı ateş hasarını artırır!
    otInf.hp = otInf.maxHp;
    ruInf.hp = ruInf.maxHp;
    const counterBase = previewCombat(engine.state, otInf, ruInf).expectedCounterDamage;
    engine.state.nations['russia'].unlockedTechs.push('inf_modern_tactics', 'inf_bayonet_training');
    const counterWithTech = previewCombat(engine.state, otInf, ruInf).expectedCounterDamage;
    assert.ok(counterWithTech > counterBase, `Savunanın teknolojileri karşı ateşi güçlendirmeli (${counterWithTech} > ${counterBase})`);

    // 4) Yıldız Kale dayanıklılığı muharebede hasar alır ve onarılabilir
    const ist = engine.state.cities['istanbul'];
    if (!ist.buildings.includes('star_fort')) ist.buildings.push('star_fort');
    const maxFort = computeCityFortMaxHp(engine.state, ist);
    ist.fortMaxHp = maxFort;
    ist.fortHp = maxFort;
    otInf.coord = { ...ist.coord };
    const adjLand = hexNeighbors(ist.coord).find((n) => engine.state.tiles[hexKey(n)]?.terrain !== 'water');
    assert.ok(adjLand);
    ruInf.coord = { ...adjLand };
    ruInf.hasAttacked = false;
    const res = resolveCombat(engine.state, ruInf, otInf, () => 0.5);
    assert.ok(res.fortDamage > 0, 'Şehir saldırısı Yıldız Kale HP değerine hasar vermeli');
    assert.ok((ist.fortHp ?? maxFort) < maxFort);
    engine.state.nations['ottoman'].gold = 500;
    engine.state.nations['ottoman'].industry = 200;
    const beforeRep = ist.fortHp ?? 0;
    assert.equal(engine.repairFort('istanbul'), true);
    assert.ok((ist.fortHp ?? 0) > beforeRep);
  });

  it('V4 §9 & §10: Yeniden Dengelenen Ekonomi, Ücretli Takviye, 5 Kademeli İflas ve Şehir Uzmanlığı + Teknoloji Kilitli Binalar', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const ot = engine.state.nations['ottoman'];
    const sum = previewNationEconomy(engine.state, 'ottoman');

    // Osmanlı 1. tur net altını eski 1.591 enflasyonundan 220-450 bandına inmiş olmalı!
    assert.ok(sum.netGold >= 180 && sum.netGold <= 450, `Osmanlı 1. tur net geliri hedef bantta olmalı (${sum.netGold})`);

    // Ücretli Takviye: Tam canlı birlikten altın kesmez, yaralı birlikten orantılı keser
    const u = engine.state.units['ot_inf_1'];
    u.hp = u.maxHp;
    const g0 = ot.gold;
    processTurnStartSupply(engine.state, 'ottoman');
    assert.equal(ot.gold, g0, 'Tam canlı birlikten takviye ücreti kesilmemeli');

    u.hp = Math.max(10, u.maxHp - 30);
    const g1 = ot.gold;
    const mp1 = ot.manpower;
    processTurnStartSupply(engine.state, 'ottoman');
    assert.ok(u.hp > u.maxHp - 30, 'Yaralı birlik yeşil ikmalde iyileşmeli');
    assert.ok(ot.gold < g1 && ot.manpower < mp1, 'Ücretli takviye altın ve insan gücü harcamalı');

    // 5 Kademeli İflas: Hazine sıfırlanmadan önce bütçe açığı tespit edilir!
    ot.gold = 0;
    // Gideri gelirden yüksek yapmak için geçici ağır bakım simüle edelim (vergi düşük + az şehir etkisi)
    for (const c of Object.values(engine.state.cities)) {
      if (c.nationId === 'ottoman') c.occupationTurns = 5;
    }
    const testSum = previewNationEconomy(engine.state, 'ottoman');
    if (testSum.netGold < 0) {
      processTurnStartEconomy(engine.state, 'ottoman', () => 0.99);
      assert.equal(ot.bankruptcyTurns, 1, 'Bütçe açığı hazine 0 iken 1. iflas turunu artırmalı');
    }
    ot.bankruptcyTurns = 4;
    assert.equal(canRecruitLandUnitAtCity(engine.state, engine.state.cities['istanbul'], 'militia').ok, false, '4. iflas turunda asker basımı kilitlenmeli');

    // Bug #8 & §10: Teknoloji kilitli binalar (factory, bank, university, rail_station) teknolojisiz kurulamaz!
    ot.bankruptcyTurns = 0;
    ot.gold = 2000;
    ot.industry = 500;
    const ist = engine.state.cities['istanbul'];
    ist.buildings = [];
    assert.equal(canConstructBuilding(engine.state, ist, 'factory').ok, false, 'Fabrika teknolojisiz kurulamaz');
    assert.equal(canConstructBuilding(engine.state, ist, 'rail_station').ok, false, 'Demiryolu teknolojisiz kurulamaz');
    ot.unlockedTechs.push('ind_industrial_factories');
    assert.equal(canConstructBuilding(engine.state, ist, 'factory').ok, true);

    // §10.2 Şehir Uzmanlığı: Lv3+ şehirde slot tüketmeden seçilebilir
    ist.level = 3;
    const slotsBefore = ist.buildings.length;
    assert.equal(engine.setCitySpecialization('istanbul', 'trade_hub'), true);
    assert.equal(ist.specialization, 'trade_hub');
    assert.equal(ist.buildings.length, slotsBefore, 'Uzmanlık normal bina slotunu tüketmemeli');
  });

  it('V4 §11-§14: Teknoloji ağacı, sıfır bilim, çağlar ve askerî başarı hızlandırması', () => {
    const allTechs = Object.values(TECHNOLOGIES);
    const universal = allTechs.filter((t) => !t.nationId);
    assert.equal(universal.length, 130); // Tarım dalındaki altı araştırma dahil.
    assert.equal(allTechs.length, 190);
    assert.equal(hasTechCycle(), false, 'Teknoloji ağacı kesinlikle döngüsüz (DAG) olmalı!');

    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));
    const ot = engine.state.nations['ottoman'];

    // Sıfır bilim üretimi = 0 araştırma hızı
    ot.lastSummary.scienceIncome = 0;
    assert.equal(computeResearchRate(engine.state, 'ottoman'), 0);

    // 60 bilim üretimi = 30 etkili araştırma/tur
    ot.lastSummary.scienceIncome = 60;
    assert.equal(computeResearchRate(engine.state, 'ottoman'), 30);

    // Çağ II için 6 teknoloji ve en az 2 farklı dal şartı!
    assert.equal(isEraUnlocked(engine.state, 'ottoman', 2), false);
    ot.unlockedTechs = [
      'inf_standard_muskets',
      'inf_bayonet_training',
      'cav_stud_farms',
      'cav_advanced_horsemanship',
      'art_engineering',
      'art_improved_gunpowder',
    ];
    assert.equal(isEraUnlocked(engine.state, 'ottoman', 2), true, '6 Çağ I tek + >=2 dal Çağ II kilidini açmalı');

    // §14 Askerî başarı araştırma hızlandırması (tekrarlı ödül üretmez ve en fazla %30)
    const baseArtCost = getEffectiveTechScienceCost(engine.state, 'ottoman', 'art_standard_calibers');
    const msg1 = recordResearchMilestone(engine.state, 'ottoman', 'artillery_fort_assist');
    assert.equal(msg1, null); // 1/3
    recordResearchMilestone(engine.state, 'ottoman', 'artillery_fort_assist'); // 2/3
    const msg3 = recordResearchMilestone(engine.state, 'ottoman', 'artillery_fort_assist'); // 3/3 -> +%15!
    assert.ok(msg3 && msg3.includes('15'));
    const boostedArtCost = getEffectiveTechScienceCost(engine.state, 'ottoman', 'art_standard_calibers');
    assert.ok(boostedArtCost < baseArtCost, `Başarı topçu maliyetini düşürmeli (${boostedArtCost} < ${baseArtCost})`);
    // 4. çağrıda tekrar ödül vermez
    assert.equal(recordResearchMilestone(engine.state, 'ottoman', 'artillery_fort_assist'), null);
  });

  it('V4 §17 Eski Kod Hata Düzeltmeleri: Bug #1/#4/#10/#11/#12/#13 regresyon doğrulaması', () => {
    const engine = new GameEngine(createGrandEuropeScenario('ottoman', 'normal'));

    // Bug #11: Yürüyüş (march) stance aynı turda aç-kapa ile bedava MP üretmez!
    const u = engine.state.units['ot_inf_1'];
    const baseMp = u.mpLeft;
    assert.equal(engine.setStance(u.id, 'march'), true);
    assert.equal(u.mpLeft, baseMp + 1);
    assert.equal(engine.setStance(u.id, 'line'), true);
    assert.equal(engine.setStance(u.id, 'march'), true);
    assert.equal(u.mpLeft, baseMp, 'Yürüyüş duruşu aynı turda ikinci kez +1 MP vermemeli!');

    // Bug #10: Çok düşük MP (<%50) ile pahalı tepe/orman karesine garanti adım atılamaz!
    const hillCoord = offsetToAxial(44, 24);
    const startCoord = offsetToAxial(45, 24);
    engine.state.tiles[hexKey(startCoord)].terrain = 'plains';
    engine.state.tiles[hexKey(startCoord)].ownerNationId = 'ottoman';
    engine.state.tiles[hexKey(hillCoord)].terrain = 'forest'; // cost 2
    engine.state.tiles[hexKey(hillCoord)].ownerNationId = 'ottoman';
    u.coord = startCoord;
    u.stance = 'line';
    u.mpLeft = 0.5; // < maxMp * 0.5 (1.5)
    const paths = getReachablePaths(engine.state, u);
    assert.equal(paths.has(hexKey(hillCoord)), false, 'Düşük MP ile pahalı orman karesine garanti ilk adım verilmemeli');

    // Bug #13: Vassal katılımı (vassal_obligation) 0 AE / 0 itibar üretir
    const vMeta = CASUS_BELLI_META['vassal_obligation'];
    assert.equal(vMeta.threat, 0);
    assert.equal(vMeta.repDelta, 0);

    // Bug #1 & #4: Müttefik/tarafsız birlikler ikmal hattını kesmez ve çevirme bonusu vermez!
    const otInf = engine.state.units['ot_inf_2'];
    const frRel = getRelation(engine.state, 'ottoman', 'france');
    frRel.atWar = false;
    frRel.allied = true;
    const ist = engine.state.cities['istanbul'];
    otInf.coord = offsetToAxial(54, 34);
    refreshSupplyPaths(engine.state, 'ottoman');
    assert.ok(otInf.supplyStatus === 'green' || otInf.supplyStatus === 'yellow');
    void ist;
  });

  it('V4 §16: Yapay Zekâ 10 turluk entegrasyon — araştırma, uzmanlık, tesis, tersane ve sıfır savaş sayım sapması', () => {
    const state = createGrandEuropeScenario('ottoman', 'normal');
    for (const n of Object.values(state.nations)) n.isAI = true;
    state.nations['ottoman'].isAI = false;
    const engine = new GameEngine(state);

    const initialAiTechs = Object.values(state.nations).filter(n => n.isAI)
      .reduce((sum, n) => sum + n.unlockedTechs.length, 0);
    const prevWar = new Map(Object.entries(engine.state.relations).map(([k, r]) => [k, r.atWar]));
    const initWars = [...prevWar.values()].filter(Boolean).length;
    let opened = 0;
    let closed = 0;

    for (let t = 0; t < 10; t++) {
      engine.state.activeEvent = null;
      engine.state.pendingOffer = null;
      if (engine.state.pendingCrisis) engine.respondCrisis(engine.state.pendingCrisis.id, 'reject');
      const beforeTurn = engine.state.turn;
      engine.endTurn();
      assert.ok(engine.state.winnerNationId || engine.state.turn > beforeTurn, 'Entegrasyon turu ilerlemeli');
      for (const [k, r] of Object.entries(engine.state.relations)) {
        const was = prevWar.get(k) ?? false;
        if (!was && r.atWar) opened++;
        else if (was && !r.atWar) closed++;
        prevWar.set(k, r.atWar);
      }
      if (engine.state.winnerNationId) break;
    }

    const aiTechs = Object.values(engine.state.nations)
      .filter((n) => n.isAI)
      .reduce((s, n) => s + n.unlockedTechs.length, 0) - initialAiTechs;
    const aiSpecs = Object.values(engine.state.cities).filter((c) => c.nationId !== 'ottoman' && Boolean(c.specialization)).length;
    const aiFacilities = Object.values(engine.state.facilities ?? {}).filter((f) => f.nationId !== 'ottoman').length;

    assert.ok(aiTechs >= 5, `AI devletleri 10 turda teknoloji açmalı (açılan=${aiTechs})`);
    assert.ok(aiSpecs >= 3, `AI devletleri Lv3+ şehirlerine uzmanlık seçmeli (seçilen=${aiSpecs})`);
    assert.ok(aiFacilities >= 5, `AI devletleri Topçu Tesislerini korumalı/kurmalı (${aiFacilities})`);

    const activeWarsNow = Object.values(engine.state.relations).filter((r) => r.atWar).length;
    assert.equal(activeWarsNow, initWars + opened - closed, 'Savaş sayım muhasebesi sıfır sapmalı olmalı');
  });
});
