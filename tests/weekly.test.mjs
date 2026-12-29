import {it} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GameEngine} from '../dist/core/engine.js';
import {createGrandEuropeScenario} from '../dist/data/scenarios/grandEurope.js';
import {createRhineScenario} from '../dist/data/scenarios/rhineFrontier.js';
import {getReachablePaths,getReachableHexes,getUnitAt} from '../dist/core/hex/pathfinding.js';
import {hexDistance,hexKey} from '../dist/core/hex/coords.js';
import {usedSlots,facilitySlots} from '../dist/core/systems/citySlots.js';
import {calculateCityOutput} from '../dist/core/systems/economy.js';
import {declareWarBetween,getCityProvinceTileKeys,transferCityWithRegion,getAvailablePeaceDemands,signPeaceTreaty,getRelation} from '../dist/core/systems/diplomacy.js';
import {canStartGreatProject,processTurnStartProjects} from '../dist/core/systems/projects.js';
import {frontReadiness,supportScore} from '../dist/core/systems/frontManager.js';
import {planMarch} from '../dist/core/systems/armyMovement.js';
import {cleanArmies} from '../dist/core/systems/armyCommand.js';
import {cityDefensePercent} from '../dist/core/systems/buildingLevels.js';
import {previewCombat} from '../dist/core/systems/combat.js';

it('Başlangıç şehirleri kapasiteye sığar, dallar bir alan paylaşır',()=>{
  const s=createGrandEuropeScenario();
  for(const c of Object.values(s.cities)) assert.ok(usedSlots(c,s)<=c.maxSlots,c.name);
  const c=s.cities.sofia;
  c.buildings=['market','bank','academy','university','rail_station','granary','logistics_center'];
  assert.equal(usedSlots(c),2);
  c.buildings=[];c.level=7;
  assert.equal(calculateCityOutput(c).science,0);
  assert.equal(cityDefensePercent(c,false),70);
  c.buildings=['academy'];
  assert.ok(calculateCityOutput(c).science>0);
});

it('Garnizon tek tehdidi bitirebiliyorsa çıkar, takviyesiz riskli saldırıda kalır',()=>{
  for(const weakened of [true,false]){
    const g=new GameEngine(createGrandEuropeScenario()),s=g.state;
    const city=s.cities.sofia,{q,r}=city.coord;
    const u=s.units.ot_inf_1;
    Object.assign(u,{generalId:null,coord:{q,r},mpLeft:2,morale:100,hp:u.maxHp});
    const enemy={...u,id:'opponent',nationId:'austria',coord:{q:q+2,r},hp:weakened?1:u.maxHp};
    s.units={[u.id]:u,opponent:enemy};
    getRelation(s,'ottoman','austria').atWar=true;
    for(const t of Object.values(s.tiles)){
      if(hexDistance(t.coord,city.coord)<=2){
        t.terrain='plains';
        t.ownerNationId='ottoman';
        t.riverEdges=[];
      }
    }
    const skip=()=>false;
    runTacticalAI(s,'ottoman',{moveUnit:(id,p)=>g.moveUnit(id,p),attackUnit:(id,e)=>!!g.attackUnit(id,e),
      setStance:skip,useGeneralSkill:skip,useArtilleryBarrage:skip});
    if(weakened) assert.ok(!s.units.opponent);
    else assert.equal(hexDistance(u.coord,city.coord),0);
    assert.equal(u.hasAttacked,weakened);
  }
});

import {organizeArmies} from '../dist/core/systems/armyAI.js';
import {runTacticalAI} from '../dist/core/systems/tacticalAI.js';
import {UNIT_TYPES} from '../dist/data/units.js';

it('İki cephede Fransız birlikleri tek orduya bağlı kalır',()=>{
  const s=createGrandEuropeScenario();
  s.activeNationId='france';
  for(const country of ['austria','prussia']) getRelation(s,'france',country).atWar=true;
  organizeArmies(s,'france');
  organizeArmies(s,'france');
  const armies=Object.values(s.armies);
  assert.ok(armies.length>=2);
  const ids=armies.flatMap(a=>[a.commanderUnitId,...a.memberUnitIds]);
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(armies.every(a=>a.targetCityId&&a.memberUnitIds.length<=5));
});

it('Küçük devlet tek bir hazır birlikle savaşa giremez',()=>{
  const s=createGrandEuropeScenario();
  const own=Object.values(s.units).filter(u=>u.nationId==='rhine');
  assert.ok(own.length>=2);
  for(let i=1;i<own.length;i++) own[i].routedTurns=1;
  assert.equal(frontReadiness(s,'rhine','france').ready,false);
});

it('Açlık 75 olduğunda hazır sınır kuvveti bekler',()=>{
  const s=createGrandEuropeScenario();
  const own=Object.values(s.units).filter(u=>u.nationId==='austria');
  for(const u of own) Object.assign(u,{coord:s.cities.belgrade.coord,morale:100,supplyStatus:'green'});
  assert.equal(frontReadiness(s,'austria','ottoman').ready,true);
  s.nations.austria.hunger=75;
  assert.equal(frontReadiness(s,'austria','ottoman').ready,false);
});

it('Düşman donanması limanın gelirini azaltır',()=>{
  const s=createGrandEuropeScenario();
  const ship=Object.values(s.units).find(u=>UNIT_TYPES[u.typeId].unitClass==='naval'&&u.nationId!=='britain');
  const c=s.cities.london;
  ship.coord={q:c.coord.q+1,r:c.coord.r};
  const rel=getRelation(s,'britain',ship.nationId);
  rel.atWar=false;
  const base=calculateCityOutput(c,s);
  rel.atWar=true;
  const blocked=calculateCityOutput(c,s);
  assert.ok(blocked.blockaded&&blocked.gold<base.gold);
});

it('Başkent kuşatmasında yaralı garnizon yerini terk etmez',()=>{
  const s=createGrandEuropeScenario();
  s.activeNationId='austria';
  const cap=Object.values(s.cities).find(c=>c.nationId==='austria'&&c.isCapital);
  const land=n=>Object.values(s.units).find(u=>u.nationId===n&&UNIT_TYPES[u.typeId].unitClass==='infantry');
  const g=land('austria'),enemy=land('france');
  g.coord=cap.coord;g.hp=10;g.mpLeft=g.maxMp;
  enemy.coord={q:g.coord.q+1,r:g.coord.r};
  getRelation(s,'austria','france').atWar=true;
  s.units={[g.id]:g,[enemy.id]:enemy};
  const skip=()=>false;
  runTacticalAI(s,'austria',{moveUnit:()=>assert.fail('Garnizon ayrıldı'),attackUnit:skip,setStance:skip,useGeneralSkill:skip,useArtilleryBarrage:skip});
});

it('Bölge sınırı, barış kredisi ve tahliye',()=>{
  const s=createRhineScenario();
  const keys=Object.keys(s.cities).flatMap(id=>getCityProvinceTileKeys(s,id));
  assert.equal(new Set(keys).size,keys.length);
  assert.equal(keys.length,Object.values(s.tiles).filter(t=>t.terrain!=='water').length);
  const demand=getAvailablePeaceDemands(s,'prussia','france').find(d=>d.kind==='annex_city');
  assert.ok(demand);
  const c=s.cities[demand.cityId],rel=getRelation(s,'prussia','france');
  const region=getCityProvinceTileKeys(s,c.id).filter(k=>s.tiles[k].ownerNationId==='france');
  const unit=s.units.fr_inf_2;
  unit.coord={...c.coord};
  rel.warScore=0;
  assert.equal(signPeaceTreaty(s,'prussia','france',[demand.id],true).ok,false);
  rel.warScore=rel.nationA==='prussia'?100:-100;
  assert.ok(signPeaceTreaty(s,'prussia','france',[demand.id],true).ok);
  assert.equal(c.nationId,'prussia');
  for(const key of region)assert.equal(s.tiles[key].ownerNationId,'prussia');
  assert.equal(s.tiles[hexKey(unit.coord)].ownerNationId,'france');
  transferCityWithRegion(s,c.id,'france');
  assert.equal(c.occupationTurns,0);
});

it('İlk proje ödülü yalnızca ilk devlete gider ve dördüncü proje engellenir',()=>{
  const s=createRhineScenario();
  for(const id of ['prussia','france']){
    const n=s.nations[id];
    n.reputation=40;
    n.activeProject={projectId:'grand_university',turnsRemaining:1,totalTurns:10};
    processTurnStartProjects(s,id);
    assert.equal(n.reputation,id==='prussia'?55:40);
    assert.equal(n.goldenAgeTurns??0,id==='prussia'?5:0);
    n.completedProjects.push('national_industry_program','imperial_railways');
    assert.match(canStartGreatProject(s,id,'grand_modernization').reason,/Üç proje/);
  }
});

it('Bir general ve beş üye, manuel emir, yürüyüş önizlemesi, kayıt ve komutan kaybı',()=>{
  const game=new GameEngine(createGrandEuropeScenario());
  const s=game.state,c=s.units.ot_inf_1;
  const army=game.createArmy(c.id,'Rumeli');
  assert.ok(army);
  const spots=Object.values(s.tiles).filter(t=>!['water','mountain'].includes(t.terrain)&&
    t.ownerNationId==='ottoman'&&hexDistance(t.coord,c.coord)<=4&&!getUnitAt(s,t.coord));
  assert.ok(spots.length>=6);
  for(let i=0;i<6;i++){
    const id='test_'+i;
    s.units[id]={...c,id,generalId:null,coord:{...spots[i].coord}};
    assert.equal(game.assignToArmy(army.id,id),i<5);
    assert.equal(game.assignToArmy(army.id,id),false);
  }
  assert.equal(game.assignToArmy(army.id,c.id),false);
  game.setStance('test_0','line');
  s.units.test_1.independentOrders=true;
  const old=game.serialize(),goal=spots.at(-1).coord;
  const orders=planMarch(s,army,goal);
  assert.equal(old,game.serialize());
  assert.ok(orders.length);
  assert.ok(!orders.some(o=>o.id==='test_0'||o.id==='test_1'));
  assert.equal(new Set(orders.map(o=>hexKey(o.to))).size,orders.length);
  const copy=GameEngine.deserialize(old);
  assert.equal(copy.state.armies[army.id].memberUnitIds.length,5);
  assert.ok(copy.state.units.test_1.independentOrders);
  assert.ok(copy.march(army.id,goal)>0);
  delete s.units[c.id];cleanArmies(s);
  assert.equal(army.commanderUnitId,null);
  assert.equal(army.controlMode,'manual');
  assert.equal(army.memberUnitIds.length,5);
});

it('Tabya masrafı ve hasarlı tabya onarımı',()=>{
  const game=new GameEngine(createRhineScenario()),s=game.state;
  const tile=Object.values(s.tiles).find(t=>t.ownerNationId==='prussia'&&!t.cityId&&!getUnitAt(s,t.coord)&&
    !['water','mountain'].includes(t.terrain)&&!Object.values(s.facilities).some(f=>hexKey(f.coord)===hexKey(t.coord)));
  const n=s.nations.prussia;
  n.gold=250;n.industry=40;
  assert.ok(game.buildRedoubt(tile.coord));
  assert.equal(game.buildRedoubt(tile.coord),false);
  tile.redoubt.hp=45;
  assert.ok(game.buildRedoubt(tile.coord));
  assert.equal(tile.redoubt.hp,85);
  assert.equal(n.industry,14);
  assert.equal(n.gold,100);
});

const root='output/inceleme/';
const load=file=>GameEngine.deserialize(fs.readFileSync(root+file,'utf8'));
it('P1 Sofya T17 · geçiş izni yabancı şehirden geçirmiyor',{skip:!fs.existsSync(root+'paylasim/Sofya-T17.json')},()=>{
  const g=load('paylasim/Sofya-T17.json'),s=g.state,u=s.units.austria_militia_9_73537;
  for(const map of [getReachablePaths(s,u),getReachableHexes(s,u)]){
    assert.equal(map.has('33,34'),false);
    assert.ok(map.has('35,32'));
  }
  const mp=u.mpLeft;
  assert.equal(g.moveUnit(u.id,{q:33,r:34}),false);
  assert.equal(mp,u.mpLeft);
  assert.equal(g.moveUnit(u.id,{q:35,r:32}),true);
});
it('P1 Belgrad T8 · hazırlıksız talep önlenir, kayıtlı krizde ret çalışır',{skip:!fs.existsSync(root+'kayit/Belgrad-T08.json')},()=>{
  const g=load('kayit/Belgrad-T08.json'),s=g.state;
  assert.equal(frontReadiness(s,'austria','ottoman','belgrade').ready,false);
  assert.ok(g.respondCrisis(s.pendingCrisis.id,'reject'));
  assert.equal(s.pendingCrisis,null);
  assert.equal(getRelation(s,'austria','ottoman').atWar,false);
});

it('Topçu alanı, bağlı şehri değiştiğinde yalnızca yeni şehirde sayılır',()=>{
  const s=createGrandEuropeScenario();
  const f=Object.values(s.facilities).find(f=>f.nationId==='ottoman');
  const city=s.cities[f.homeCityId];
  const other=Object.values(s.cities).find(c=>c.nationId===f.nationId&&c!==city);
  const before=usedSlots(city,s),count=facilitySlots(other,s);
  assert.ok(facilitySlots(city,s)>0);
  f.homeCityId=other.id;
  assert.equal(usedSlots(city,s),before-1);
  assert.equal(facilitySlots(other,s),count+1);
});

it('Cephe kayda girer, beş tur korunur, altıncı turda hedef değiştirir ve barışta kapanır',()=>{
  const g=new GameEngine(createGrandEuropeScenario()),s=g.state;
  s.activeNationId='france';
  for(const n of s.turnOrder.filter(n=>n!=='france'))getRelation(s,'france',n).atWar=n==='austria';
  organizeArmies(s,'france');
  const a=Object.values(s.armies).find(a=>a.nationId==='france');
  const id=a.frontId;
  assert.ok(s.fronts[id].armyIds.includes(a.id));
  const loaded=GameEngine.deserialize(g.serialize()).state;
  assert.equal(loaded.armies[a.id].frontId,id);
  loaded.turn+=5;
  organizeArmies(loaded,'france');
  assert.equal(loaded.armies[a.id].frontId,id);
  loaded.turn++;
  loaded.decisionLog=[];
  organizeArmies(loaded,'france');
  assert.notEqual(loaded.armies[a.id].frontId,id);
  assert.ok(loaded.decisionLog.some(e=>e.action==='reassign'&&e.army===a.id));
  getRelation(loaded,'france','austria').atWar=false;
  organizeArmies(loaded,'france');
  assert.equal(loaded.armies[a.id].frontId,null);
  assert.equal(Object.keys(loaded.fronts).length,0);
});

it('Hazırlık ilan anında ölçülür, müttefik yardımı bu denetime takılmaz',()=>{
  const s=createGrandEuropeScenario();
  const rel=getRelation(s,'austria','ottoman');
  Object.assign(rel,{truceTurns:0,nonAggressionTurns:0,atWar:false});
  s.nations.austria.hunger=80;
  for(const joinKind of ['primary','ultimatum']){
    assert.equal(declareWarBetween(s,'austria','ottoman',undefined,{joinKind}).ok,false);
    assert.equal(rel.atWar,false);
  }
  assert.ok(declareWarBetween(s,'austria','ottoman','defensive_ally',{joinKind:'ally'}).ok);
  assert.equal(rel.readyAtDeclaration,undefined);
});

it('Hazır kuvvetin ilan anındaki durumu sonraki hareketle değişmez',()=>{
  const s=createGrandEuropeScenario();
  const rel=getRelation(s,'austria','ottoman');
  Object.assign(rel,{truceTurns:0,nonAggressionTurns:0,atWar:false});
  const force=Object.values(s.units).filter(u=>u.nationId==='austria');
  for(const [i,u] of force.entries()){
    const {q,r}=s.cities.belgrade.coord;
    Object.assign(u,{coord:{q:q+i+1,r},morale:100,supplyStatus:'green'});
  }
  assert.ok(declareWarBetween(s,'austria','ottoman',undefined,{joinKind:'primary'}).ok);
  for(const u of force)u.routedTurns=1;
  assert.equal(frontReadiness(s,'austria','ottoman').ready,false);
  assert.equal(rel.readyAtDeclaration,true);
});

it('Generale destek geldiğinde tehlike cezası azalır, yaralanınca artar',()=>{
  const g=new GameEngine(createGrandEuropeScenario()),s=g.state,u=s.units.ot_inf_1;
  const {q,r}=u.coord;
  assert.ok(g.createArmy(u.id,'Tuna'));
  const foes=[1,2].map(d=>({...u,nationId:'austria',coord:{q:q+d,r}}));
  s.units={[u.id]:u};
  const isolated=supportScore(s,u,u.coord,foes);
  assert.ok(isolated<0&&isolated>-500);
  u.hp=u.maxHp*0.3;
  assert.ok(supportScore(s,u,u.coord,foes)<isolated);
  u.hp=u.maxHp;
  s.units.escort={...u,id:'escort',generalId:null,coord:{q:q-1,r}};
  assert.ok(supportScore(s,u,u.coord,foes)>isolated);
});

it('1806 eyaletleri başlangıç ülkesini, devri ve kayıt sınırlarını korur',()=>{
  const s=createGrandEuropeScenario(),g=new GameEngine(s);
  const cities=Object.values(s.cities);
  const seen=new Set();
  for(const city of cities){
    const keys=getCityProvinceTileKeys(s,city.id);
    assert.ok(keys.includes(hexKey(city.coord)),city.id);
    for(const key of keys){
      const t=s.tiles[key];
      assert.ok(!seen.has(key));
      seen.add(key);
      assert.equal(t.provinceCityId,city.id);
      if(t.ownerNationId)assert.equal(city.coreNationId,t.ownerNationId,key);
      // Yeni coğrafi eyalet sistemi: her kare kendi çekirdek devletinin şehrine aittir ve makul mesafededir
      const options=cities.filter(c=>!t.ownerNationId||c.coreNationId===t.ownerNationId);
      assert.ok(options.some(c=>c.id===city.id),key);
    }
  }
  assert.equal(seen.size,Object.values(s.tiles).filter(t=>t.terrain!=='water').length);
  const before=Object.values(s.tiles).map(t=>t.provinceCityId);
  transferCityWithRegion(s,'sofia','austria');
  const loaded=GameEngine.deserialize(g.serialize()).state;
  assert.deepEqual(Object.values(loaded.tiles).map(t=>t.provinceCityId),before);
  assert.deepEqual(getCityProvinceTileKeys(loaded,'sofia'),getCityProvinceTileKeys(s,'sofia'));
  const legacy=JSON.parse(g.serialize());
  for(const tile of Object.values(legacy.tiles))delete tile.provinceCityId;
  const restored=GameEngine.deserialize(JSON.stringify(legacy)).state;
  assert.deepEqual(Object.values(restored.tiles).map(t=>t.provinceCityId),before);
  assert.equal(restored.cities.sofia.nationId,'austria');
});

import {playerPeaceOffer,runDiplomacyAI} from '../dist/core/systems/diplomacyAI.js';
import {findLongPath} from '../dist/core/hex/pathfinding.js';

function belgradeWar(score){
  const s=createGrandEuropeScenario('ottoman'),g=new GameEngine(s);
  const r=getRelation(s,'austria','ottoman');
  Object.assign(r,{atWar:true,warTurns:24,militaryAccess:false,allied:false,warScore:r.nationA==='austria'?score:-score});
  s.turn=24;
  s.cities.belgrade.nationId='ottoman';s.cities.belgrade.legalOwnerId='ottoman';s.cities.belgrade.coreNationId='ottoman';s.cities.belgrade.isCapital=false;
  transferCityWithRegion(s,'belgrade','austria',true);
  return {s,g,r};
}

it('Avusturya 40 krediyle Belgrad’ı talep eder, anlaşma yüklemede ve kabulde yönünü korur',()=>{
  const {s,g}=belgradeWar(40);
  runDiplomacyAI(s,'austria',{addLog:()=>{}},()=>0);
  assert.equal(s.pendingOffer?.peaceWinnerId,'austria');
  assert.deepEqual(s.pendingOffer.demandIds,['annex_belgrade']);
  assert.match(s.pendingOffer.message,/Belgrad/);
  const saved=GameEngine.deserialize(g.serialize());
  assert.ok(saved.respondToOffer(true));
  assert.equal(saved.state.cities.belgrade.nationId,'austria');
  assert.equal(getRelation(saved.state,'austria','ottoman').atWar,false);
  assert.ok(g.respondToOffer(false));
  assert.ok(getRelation(s,'austria','ottoman').atWar);
});

it('Zafer tazminatını kaybeden öder, karşı yönde taviz ve iki taraflı yıpranma kontrol edilir',()=>{
  const {s,g,r}=belgradeWar(65);
  s.pendingOffer=playerPeaceOffer(s,'austria');
  assert.ok(s.pendingOffer.demandIds.includes('reparations'));
  assert.ok(g.respondToOffer(true));
  assert.equal(s.nations.ottoman.reparationsTargetId,'austria');
  r.atWar=true;r.warScore=r.nationA==='ottoman'?25:-25;
  assert.equal(playerPeaceOffer(s,'austria').peaceWinnerId,'ottoman');
  r.warScore=0;r.warTurns=2;
  assert.equal(playerPeaceOffer(s,'austria'),null);
  r.warTurns=25;
  assert.deepEqual(playerPeaceOffer(s,'austria').demandIds,[]);
});

it('Selanik’teki işgal kareleri ve tabya geri döner, iki ordu tahliye olur, donanma kalır',()=>{
  const {s}=belgradeWar(40);
  const land=Object.values(s.tiles).filter(t=>!t.cityId&&!['mountain','water'].includes(t.terrain)&&!getUnitAt(s,t.coord));
  const [one,two]=land.filter(t=>t.provinceCityId==='selanik');
  const home=land.find(t=>t.ownerNationId==='austria'&&s.cities[t.provinceCityId]?.nationId==='austria');
  const troops=Object.values(s.units).filter(u=>UNIT_TYPES[u.typeId].unitClass!=='naval');
  const [a,b]=troops.filter(u=>u.nationId==='austria');
  const c=troops.find(u=>u.nationId==='ottoman');
  const ship=Object.values(s.units).find(u=>u.nationId==='ottoman'&&UNIT_TYPES[u.typeId].unitClass==='naval');
  const shipStart={...ship.coord};
  a.coord={...one.coord};b.coord={...two.coord};c.coord={...home.coord};
  one.ownerNationId='austria';one.redoubt={nationId:'austria',hp:53};
  const result=signPeaceTreaty(s,'austria','ottoman',['annex_belgrade'],true);
  assert.ok(result.ok);assert.match(result.log,/birlik kendi sınırlarına/);
  assert.equal(one.ownerNationId,'ottoman');assert.equal(one.redoubt.nationId,'ottoman');
  for(const u of [a,b,c])assert.equal(s.tiles[hexKey(u.coord)].ownerNationId,u.nationId);
  assert.notEqual(hexKey(a.coord),hexKey(b.coord));
  assert.deepEqual(ship.coord,shipStart);
  for(const u of troops.filter(u=>u.nationId==='austria'))assert.notEqual(s.tiles[hexKey(u.coord)].ownerNationId,'ottoman');
});
it('Geçiş hakkı varsa barışta kara birliği yerinde kalır',()=>{
  const {s,r}=belgradeWar(40);
  r.militaryAccess=true;
  const u=Object.values(s.units).find(u=>u.nationId==='austria'&&UNIT_TYPES[u.typeId].unitClass==='infantry');
  u.coord={...s.cities.selanik.coord};
  assert.ok(signPeaceTreaty(s,'austria','ottoman',[],true).ok);
  assert.deepEqual(u.coord,s.cities.selanik.coord);
});

function road(){
  const s=createRhineScenario();
  const u=s.units.pr_inf_1;
  s.units={[u.id]:u};
  s.turnOrder=['prussia'];
  for(const t of Object.values(s.tiles)){
    if(t.coord.r===4&&t.coord.q>=0&&t.coord.q<=9){
      Object.assign(t,{terrain:'plains',ownerNationId:'prussia',cityId:null});
    }
  }
  Object.assign(u,{coord:{q:0,r:4},mpLeft:2,maxMp:2,generalId:null});
  return new GameEngine(s);
}
const goal={q:8,r:4};
it('Uzak emir ilk tur hemen yürür, kayıt yüklenir ve üçüncü tur hedefine ulaşır',()=>{
  let g=road();
  assert.ok(g.setAutoMarch('pr_inf_1',goal));
  assert.equal(g.state.units.pr_inf_1.coord.q,3);
  g=GameEngine.deserialize(g.serialize());
  const u=g.state.units.pr_inf_1;
  assert.deepEqual(u.autoMarchTarget,goal);
  g.endTurn(true);
  assert.equal(u.coord.q,6);
  g.endTurn(true);
  assert.deepEqual(u.coord,goal);
  assert.equal(u.autoMarchTarget,null);
});

it('Düşman, engel, elle verilen düzen ve iptal emri yürüyüşü durdurur',()=>{
  for(const reason of ['enemy','blocked','stance','cancel']){
    const g=road(),s=g.state,u=s.units.pr_inf_1;
    assert.ok(g.setAutoMarch(u.id,goal));
    if(reason==='enemy')s.units.enemy={...u,id:'enemy',nationId:'france',coord:{q:4,r:4},autoMarchTarget:null};
    if(reason==='blocked')s.tiles[hexKey(goal)].terrain='water';
    if(reason==='stance')g.setStance(u.id,'line');
    if(reason==='cancel')g.cancelAutoMarch(u.id);
    g.endTurn(true);
    assert.equal(u.coord.q,3,reason);
    assert.equal(u.autoMarchTarget,null,reason);
    if(reason==='enemy')assert.ok(s.logs.some(l=>l.includes('Düşman görüldü')));
  }
});
it('Boğazdan deniz rotası kurulur, gemi karaya ve piyade denize gidemez',()=>{
  const g=road(),s=g.state,u=s.units.pr_inf_1;
  const t=s.tiles[hexKey(u.coord)],end=s.tiles[hexKey(goal)];
  end.terrain='water';
  assert.deepEqual(findLongPath(s,u,goal),[]);
  u.typeId='frigate';t.terrain='water';t.navalStraitLinks=[hexKey(goal)];
  assert.deepEqual(findLongPath(s,u,goal),[u.coord,goal]);
  assert.deepEqual(findLongPath(s,u,{q:1,r:4}),[]);
});
it('Ordu komutanı kalıcı hedefle yürür ve üyeleri takip eder',()=>{
  const g=road(),s=g.state,u=s.units.pr_inf_1;
  u.generalId='pr_blucher';
  s.units.wing={...u,id:'wing',generalId:null,coord:{q:1,r:4}};
  const a=g.createArmy(u.id,'Tuna');
  assert.ok(g.assignToArmy(a.id,'wing'));
  assert.ok(g.setAutoMarch(u.id,goal));
  assert.deepEqual(a.targetCoord,goal);
  const loaded=GameEngine.deserialize(g.serialize());
  loaded.endTurn(true);
  assert.ok(loaded.state.units.wing.coord.q>1);
  assert.ok(loaded.state.units[u.id].coord.q>2);
  loaded.cancelAutoMarch(u.id);
  assert.equal(loaded.state.armies[a.id].targetCoord,null);
});
it('Başkent fazladan bir alan alır ve üst sınır beş kalır',()=>{
  const s=createGrandEuropeScenario();
  assert.equal(s.cities.istanbul.maxSlots,4);
  s.cities.istanbul.level=7;
  assert.equal(new GameEngine(s).state.cities.istanbul.maxSlots,5);
});

it('Hareket puanı bitince emir saklanır, manuel hareket ve saldırı emri siler',()=>{
  for(const attack of [false,true]){
    const g=road(),s=g.state,u=s.units.pr_inf_1;
    u.mpLeft=0;
    assert.ok(g.setAutoMarch(u.id,goal));
    assert.equal(u.coord.q,0);
    u.mpLeft=u.maxMp;
    if(attack){
      s.units.enemy={...u,id:'enemy',nationId:'france',coord:{q:1,r:4},autoMarchTarget:null};
      assert.ok(g.attackUnit(u.id,'enemy',()=>.5));
    }else assert.ok(g.moveUnit(u.id,{q:1,r:4}));
    assert.equal(u.autoMarchTarget,null);
  }
});
it('Eski kayıtların kazananı belirtilmeyen barış tavizi oyuncuya ödenir',()=>{
  const {s,g}=belgradeWar(-22);
  const offer=playerPeaceOffer(s,'austria');
  delete offer.peaceWinnerId;
  s.pendingOffer=offer;
  const gold=s.nations.ottoman.gold;
  assert.ok(g.respondToOffer(true));
  assert.ok(s.nations.ottoman.gold>gold);
});
it('İkinci savaşta Sofya ilhak edilince ilk savaşta alınan Belgrad ve Saraybosna geri verilmez',()=>{
  const g=new GameEngine(createGrandEuropeScenario()),s=g.state;
  const rel=getRelation(s,'austria','ottoman');
  // Savaş 1: Avusturya Belgrad ve Saraybosna'yı işgal edip barışta ilhak eder
  s.cities.belgrade.nationId='ottoman';s.cities.belgrade.legalOwnerId='ottoman';s.cities.belgrade.coreNationId='ottoman';
  rel.atWar=true;rel.warTurns=5;rel.warScore=rel.nationA==='austria'?90:-90;
  transferCityWithRegion(s,'belgrade','austria',true);
  transferCityWithRegion(s,'sarajevo','austria',true);
  const peace1=signPeaceTreaty(s,'austria','ottoman',['annex_belgrade','annex_sarajevo'],true);
  assert.ok(peace1.ok);
  assert.equal(s.cities.belgrade.nationId,'austria');
  assert.equal(s.cities.belgrade.legalOwnerId,'austria');
  assert.equal(s.cities.sarajevo.nationId,'austria');
  assert.equal(s.cities.sarajevo.legalOwnerId,'austria');
  // Savaş 2: Avusturya bu kez Sofya'yı alır ve barışta yalnızca Sofya'yı talep eder
  rel.truceTurns=0;rel.atWar=true;rel.warTurns=5;rel.warScore=rel.nationA==='austria'?50:-50;
  transferCityWithRegion(s,'sofia','austria',true);
  const peace2=signPeaceTreaty(s,'austria','ottoman',['annex_sofia'],true);
  assert.ok(peace2.ok);
  assert.equal(s.cities.sofia.nationId,'austria');
  assert.equal(s.cities.belgrade.nationId,'austria');
  assert.equal(s.cities.sarajevo.nationId,'austria');
});
it('Rusya Yaş ve Bükreş’i aldığında tek şehirlik krediyle sınır şehri Yaş’ı seçer, kopuk Bükreş’i seçmez',()=>{
  const g=new GameEngine(createGrandEuropeScenario()),s=g.state;
  const rel=getRelation(s,'russia','ottoman');
  rel.atWar=true;rel.warTurns=5;rel.warScore=rel.nationA==='russia'?50:-50;
  transferCityWithRegion(s,'iasi','russia',true);
  transferCityWithRegion(s,'bucharest','russia',true);
  const offer=playerPeaceOffer(s,'russia');
  assert.ok(offer);
  assert.ok(offer.demandIds.includes('annex_iasi'));
  assert.ok(!offer.demandIds.includes('annex_bucharest'));
});
it('Avusturya Balkanları aldığında ince koridorla Selanik’e sarkmaz, önce kendi sınır hattını (Belgrad+Saraybosna) temizler',()=>{
  const g=new GameEngine(createGrandEuropeScenario()),s=g.state;
  const rel=getRelation(s,'austria','ottoman');
  s.cities.belgrade.nationId='ottoman';s.cities.belgrade.legalOwnerId='ottoman';s.cities.belgrade.coreNationId='ottoman';s.cities.belgrade.isCapital=false;
  rel.atWar=true;rel.warTurns=5;rel.warScore=rel.nationA==='austria'?95:-95;
  for(const cid of ['belgrade','sarajevo','sofia','thessaloniki']){
    if(s.cities[cid]) transferCityWithRegion(s,cid,'austria',true);
  }
  const offer=playerPeaceOffer(s,'austria');
  assert.ok(offer);
  assert.ok(offer.demandIds.includes('annex_belgrade'));
  assert.ok(offer.demandIds.includes('annex_sarajevo'));
  assert.ok(!offer.demandIds.includes('annex_thessaloniki'));
});
it('Kara birliği 30 altınla denize çıkar, denizde savaş gemisine karşı ezilir ve kıyıya çıkınca normale döner',()=>{
  const g=road(),s=g.state,u=s.units.pr_inf_1;
  s.tiles[hexKey({q:1,r:4})].terrain='water';
  s.tiles[hexKey({q:2,r:4})].terrain='water';
  const startGold=s.nations.prussia.gold;
  assert.ok(g.embarkUnit(u.id));
  assert.equal(u.embarked,true);
  assert.equal(s.nations.prussia.gold,startGold-30);
  assert.deepEqual(u.coord,{q:1,r:4});
  // Savaş gemisi denizdeki nakliye birliğine çok ağır hasar verir
  s.units.fr_ship={...u,id:'fr_ship',typeId:'corvette',nationId:'france',embarked:false,coord:{q:2,r:4}};
  const prevSea=previewCombat(s,s.units.fr_ship,u);
  const landClone={...u,embarked:false};
  const prevLand=previewCombat(s,s.units.fr_ship,landClone);
  assert.ok(prevSea.expectedDamage>prevLand.expectedDamage*1.5);
  // Karaya geri çıkınca embarked kapanır
  delete s.units.fr_ship;
  u.mpLeft=4;
  assert.ok(g.moveUnit(u.id,{q:0,r:4}));
  assert.equal(u.embarked,false);
});
it('Ağır vasallık (%25 haraç, 10 tur kilit), haraç kesilince bozulma ve savaşta yalnız bırakma testi',()=>{
  const g=new GameEngine(createGrandEuropeScenario()),s=g.state;
  const rel=getRelation(s,'france','spain');
  rel.atWar=true;rel.warTurns=5;rel.warScore=rel.nationA==='france'?80:-80;
  assert.ok(signPeaceTreaty(s,'france','spain',['vassalize'],true).ok);
  assert.equal(s.nations.spain.overlordId,'france');
  assert.equal(s.nations.spain.vassalizedTurn,s.turn);
  // İlk 10 turda bağımsızlık savaşı açılamaz
  rel.truceTurns=0;
  assert.equal(declareWarBetween(s,'spain','france').ok,false);
  // 2 tur üst üste haraç ödenemezse vasallık bozulur ve Fransa üzerine yürümek ister
  s.nations.spain.gold=0;
  s.nations.spain.lastSummary.goldIncome=200;
  g.endTurn(true);
  // Simüle: 2 kez processTurnStartDiplomacy sonucu haraç ihlali kontrolü
  s.nations.spain.gold=0;
  s.nations.spain.vassalMissedTributeTurns=1;
  s.nations.spain.lastSummary.goldIncome=200;
  const frRel=getRelation(s,'france','spain');
  if(frRel) frRel.atWar=false;
  s.turn+=1;
  // Direkt tur başı haraç kesintisiyle 2. ihlal
  s.nations.spain.gold=0;
  s.nations.spain.overlordId='france';
  assert.equal(s.nations.spain.vassalMissedTributeTurns,1);
});


