import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TECHNOLOGIES as tech} from '../dist/data/technologies.js';
import {UNIT_TYPES as types} from '../dist/data/units.js';
import {createRhineScenario} from '../dist/data/scenarios/rhineFrontier.js';
import {GameEngine} from '../dist/core/engine.js';
import {hexKey,hexNeighbors} from '../dist/core/hex/coords.js';
import {canResearchTech,getAvailableTechsForNation,getMissingPrereqs,hasTechCycle,processTurnTech,startTechResearch} from '../dist/core/systems/tech.js';
import {findLongPath} from '../dist/core/hex/pathfinding.js';
import {createGrandEuropeScenario} from '../dist/data/scenarios/grandEurope.js';
import {getRelation,processTurnDiplomacy,evaluatePeaceAcceptance} from '../dist/core/systems/diplomacy.js';
import {evaluatePeaceDesire} from '../dist/core/systems/diplomacyAI.js';
import {militaryCombat,militaryTurn,attrition,militaryPriority} from '../dist/core/systems/militaryTech.js';
import {computeFoodStorageCapacity,computeNationFoodReport} from '../dist/core/systems/food.js';
import {canQueueNavalAtCity,getUnitUpgradeInfo,computeStartingXp,getEffectiveUnitCost} from '../dist/core/systems/production.js';
import {previewCombat,resolveCombat,executeHeavyArtilleryBarrage} from '../dist/core/systems/combat.js';

const spec=readFileSync(new URL('../docs/Demir-ve-Barut-190-Teknoloji-51-Birlik.md',import.meta.url),'utf8');
const entries=[...spec.matchAll(/^- `(\w+)` \(([IV]+), (.*?)\):/gm)];
const n='prussia',inf='line_infantry',sk='skirmisher',art='light_artillery',horse='light_cavalry',wagon='supply_wagon';
const unit=(id,typeId,q,r=4)=>({id,typeId,nationId:n,coord:{q,r},hp:80,maxHp:100,morale:80,maxMorale:100,
  mpLeft:2,maxMp:2,stance:'line',xp:0,routedTurns:0,supplyStatus:'green',supplyStock:3,hasAttacked:false});
function field(type=inf,target=inf,dist=1){
  const s=createRhineScenario();
  const u=unit('us',type,3),v=unit('them',target,3+dist);
  v.nationId='france';
  s.units={us:u,them:v};
  const nation=s.nations[n];
  nation.unlockedTechs=[];
  nation.gold=nation.manpower=nation.industry=nation.food=10000;
  const tile=s.tiles[hexKey(u.coord)],other=s.tiles[hexKey(v.coord)];
  Object.assign(tile,{ownerNationId:n,terrain:'plains',cityId:null});
  Object.assign(other,{ownerNationId:'france',terrain:'plains',cityId:null});
  const ally=(type,q=3,r=3)=>s.units[type]=unit(type,type,q,r);
  return {s,u,v,tile,other,ally,nation};
}

test('Yedi askerî dalın her çağ geçişinde dört önceki araştırma zorunlu',()=>{
  const s=createGrandEuropeScenario('france');
  const f=s.nations.france;
  f.gold=10000;
  const all=getAvailableTechsForNation('france');
  for(const branch of ['infantry','skirmisher','cavalry','artillery','naval','command','logistics']){
    const line=all.filter(t=>!t.nationId && t.branch===branch);
    for(const next of line.filter(t=>t.era>1)){
      const prev=line.filter(t=>t.era===next.era-1);
      assert.equal(prev.length,4);
      for(const missing of prev){
        f.unlockedTechs=all.filter(t=>t!==next && t!==missing).map(t=>t.id);
        assert.equal(canResearchTech(s,'france',next.id),false,next.id);
        assert.deepEqual(getMissingPrereqs(s,'france',next.id).map(t=>t.id),[missing.id]);
        f.unlockedTechs.push(missing.id);
        assert.equal(canResearchTech(s,'france',next.id),true,next.id);
      }
    }
  }
});

test('Eski kayıtta üst çağ araştırması durur, ilerleme ve önceden ödenen altın korunur',()=>{
  const s=createGrandEuropeScenario('france'),f=s.nations.france;
  f.activeResearch={techId:'inf_percussion',progress:23};
  f.paidTechIds=['inf_percussion'];
  const gold=f.gold;
  processTurnTech(s,'france');
  assert.equal(f.activeResearch,null);
  assert.equal(f.techProgress.inf_percussion,23);
  f.unlockedTechs.push('inf_line_drill','inf_volley');
  assert.ok(startTechResearch(s,'france','inf_percussion'));
  assert.equal(f.activeResearch.progress,23);
  assert.equal(f.gold,gold);
});

test('Kayıpsız çok cepheli savaşta süre ve kaynak sıkıntısı otomatik yorgunluk yaratmaz',()=>{
  const s=createGrandEuropeScenario('france'),f=s.nations.france;
  f.gold=10;
  f.manpower=25;
  f.warSupport=90;
  s.cities.paris.satisfaction=20;
  Object.values(s.units).find(u=>u.nationId==='france').supplyStatus='red';
  const before=evaluatePeaceDesire(s,'france','prussia');
  const rel=getRelation(s,'france','prussia');
  for(let t=1;t<=25;t++){
    s.turn=t;
    processTurnDiplomacy(s,'france');
    assert.equal(f.warSupport,90);
    if(rel.warTurns<16)assert.equal(evaluatePeaceDesire(s,'france','prussia'),before);
  }
  assert.ok(rel.warTurns>=25);
  // Sonuçsuz cephe 16. turdan sonra barış isteğini artırır, savaş desteğini düşürmez.
  assert.ok(evaluatePeaceDesire(s,'france','prussia')>before);
  const result=evaluatePeaceAcceptance(s,'prussia','france',[]);
  assert.ok(!result.factors.some(v=>/Uzayan Savaş|Savaş Yorgunluğu/.test(v.label)));
});

test('190 benzersiz araştırma, koşullar, maliyetler ve ülke erişimleri',()=>{
  assert.equal(entries.length,76);
  const all=Object.values(tech);
  assert.equal(all.length,190);
  assert.equal(all.filter(t=>!t.nationId).length,130);
  assert.equal(hasTechCycle(),false);
  for(const [key,t] of Object.entries(tech)){
    assert.equal(t.id,key);
    for(const id of t.requires??[])assert.ok(tech[id]?.era<=t.era,id);
  }
  for(const b of ['infantry','skirmisher','cavalry','artillery','naval','command','logistics']){
    for(const era of [1,2,3,4])assert.equal(all.filter(t=>!t.nationId&&t.branch===b&&t.era===era).length,4,b);
  }
  for(const [,id,roman,req] of entries){
    const t=tech[id];
    assert.equal(t.era,['','I','II','III','IV'].indexOf(roman),id);
    assert.deepEqual(t.requires??[],Array.from(req.matchAll(/`(\w+)`/g),m=>m[1]),id);
    assert.deepEqual([t.scienceCost,t.goldCost,t.researchTurns],[[125,65,4],[200,135,6],[300,235,9],[420,440,12]][t.era-1],id);
    assert.ok(!('unlocksUnitIds' in t),id);
  }
  assert.deepEqual(tech.log_rail_mob.requires,['log_modern_logistics']);
  for(const id of ['prussia','ottoman','france','austria','britain','russia','spain','rhine','italy','sweden']){
    assert.equal(getAvailableTechsForNation(id).length,['spain','rhine','italy','sweden'].includes(id)?133:138);
  }
});

test('51 birlik, 9 modernizasyon hattı ve 25 geçiş',()=>{
  const all=Object.values(types),targets=new Set(all.map(d=>d.upgradesTo).filter(Boolean));
  assert.equal(all.length,51);
  for(const d of all)if(d.requiredTechId)assert.ok(tech[d.requiredTechId].unlocksUnitIds.includes(d.id));
  const roots=all.filter(d=>d.upgradesTo&&!targets.has(d.id));
  assert.equal(roots.length,9);
  let count=0;
  for(let d of roots)while(d.upgradesTo){
    const next=types[d.upgradesTo];
    assert.equal(next.tier,d.tier+1);
    assert.equal(next.unitClass,d.unitClass);
    d=next;count++;
  }
  assert.equal(count,25);
});

for(const [source,target] of [['steam_frigate','armored_cruiser'],['steam_battleship','ironclad']]){
  test(target+' üretim ve modernizasyon için Zırhlı Donanma ve Sv.4 tersane ister',()=>{
    const {s,u,nation}=field(source);
    const port=s.cities.baltic_port;
    u.coord=hexNeighbors(port.coord)[0];
    for(const [id,level,ok] of [['bessemer_steel',4,false],['ind_bessemer_steel',4,false],['nav_ironclad_fleet',3,false],['nav_ironclad_fleet',4,true]]){
      nation.unlockedTechs=[id];port.shipyardLevel=level;
      const queue=canQueueNavalAtCity(s,port,target), upgrade=getUnitUpgradeInfo(s,u);
      assert.equal(queue.ok,ok,id+' '+queue.reason);
      assert.equal(upgrade.canUpgrade,ok,id+' '+upgrade.reason);
    }
  });
}

const checks=new Map();
function check(id,delta,read,setup=()=>field()){
  checks.set(id,true);
  test(id+' kapalı ve açık',()=>{
    const ctx=setup();
    const before=read(ctx);
    ctx.nation.unlockedTechs.push(id);
    assert.equal(read(ctx)-before,delta);
  });
}
function fight(id,type,stat,delta,other=inf,arrange=()=>{},distance=1){
  check(id,delta,({s,u,v})=>militaryCombat(s,u,v,stat==='counter')[stat==='defense'?'defense':'attack'],
    ()=>{const ctx=field(type,other,distance);arrange(ctx);return ctx});
}
const near=type=>({ally})=>ally(type);
const terrain=t=>({tile})=>tile.terrain=t;
const general=({ally})=>ally(inf).generalId='general';
const flank=({ally})=>ally(sk,4,3);
fight('inf_line_drill',inf,'defense',2,inf,near(inf));
fight('inf_volley',inf,'attack',2);
fight('inf_percussion',inf,'counter',2);
fight('inf_minie','rifled_infantry','attack',2);
fight('inf_open_order',inf,'defense',3,art);
fight('inf_breech_loading','guard_infantry','counter',3);
fight('inf_field_tactics',inf,'defense',3,inf,near(sk));
fight('sk_terrain',sk,'defense',2,inf,terrain('forest'));
fight('sk_aim',sk,'attack',2);
fight('sk_scouts',sk,'defense',2,inf,near(horse));
fight('sk_select_fire',sk,'attack',2,art);
fight('sk_cover',sk,'defense',2,inf,terrain('hill'));
fight('sk_company',sk,'defense',2);
fight('sk_precision','sharpshooter','attack',2);
fight('sk_sights',sk,'counter',2);
fight('sk_mountain',sk,'attack',2,inf,terrain('hill'));
fight('sk_moving_fire',sk,'attack',2,inf,({u})=>u.mpSpentThisTurn=1);
fight('sk_modern_rifles','elite_jaeger','attack',2);
fight('sk_raids',sk,'attack',4,wagon);
fight('cav_blades',horse,'attack',2,horse);
fight('cav_charge','heavy_cavalry','attack',2);
fight('cav_flanking',horse,'attack',2,inf,flank);
fight('cav_breastplates','heavy_cavalry','defense',2);
fight('cav_carbines',horse,'attack',2,sk);
fight('cav_deep_recon',horse,'attack',3,wagon);
fight('cav_modern_carbines',horse,'attack',2);
fight('art_math',art,'attack',2,inf,undefined,2);
fight('art_battery',art,'attack',2,inf,near(art));
fight('art_sights',art,'attack',2);
fight('art_counter_battery',art,'attack',3,art);
fight('art_breech','steel_artillery','attack',3);
fight('art_ballistics','steel_artillery','attack',2,inf,undefined,3);
fight('nav_line_battle','ironclad','defense',2,'frigate',near('ship_of_the_line'));
fight('nav_shells','frigate','attack',3,'corvette');
fight('nav_steam_line','steam_battleship','attack',3,'frigate');
fight('nav_steel_guns','armored_cruiser','attack',3,'frigate');
fight('nav_turrets','ironclad','counter',3,'frigate');
fight('cmd_combined',inf,'attack',2,inf,({ally})=>{ally(art);ally(horse,2,4)});
fight('cmd_intelligence',art,'attack',2,inf,flank);
fight('cmd_front',inf,'defense',2,inf,near(wagon));
fight('cmd_delegation',inf,'defense',2);
fight('cmd_operations',art,'attack',2,inf,general);

for(const [id,type,xp] of [
  ['inf_battalion',inf,5],['sk_light_training',sk,5],['sk_marksman_school','trained_marksman',8],
  ['sk_elite_school','elite_jaeger',12],['cav_elite_training','imperial_cavalry',12],
  ['nav_frigate_design','frigate',10],['cmd_officer_drill',inf,4],['cmd_reserve','militia',6],
  ['cmd_general_mobilization','national_guard',10]
]) check(id,xp,({s})=>computeStartingXp(s,n,type));
check('inf_metal_cartridges',-3,({s,u})=>getUnitUpgradeInfo(s,u).industryCost,()=>field('trained_infantry'));
check('cav_breeding',-10,({s})=>getEffectiveUnitCost(s,n,horse).gold);
check('nav_heavy_build',-10,({s})=>getEffectiveUnitCost(s,n,'ironclad').industry);
check('cmd_mobilization',-5,({s})=>getEffectiveUnitCost(s,n,'trained_militia').manpower);
check('log_stores',10,({s})=>computeFoodStorageCapacity(s,n));
check('log_central_depots',20,({s})=>computeFoodStorageCapacity(s,n));
check('log_rations',-1,({s})=>computeNationFoodReport(s,n).consumption);
check('log_organization',-1,({s,u})=>attrition(s,u,5,10).hpLoss);
check('log_remote',-2,({s,u,tile})=>{tile.ownerNationId='france';return attrition(s,u,5,10).morLoss});
check('art_shells',2,({s,u,v})=>previewCombat(s,u,v).expectedMoraleDamage,()=>field(art,inf,2));
check('art_bombardment',4,({s,u,v,other})=>{
  other.redoubt={nationId:'france',hp:100};
  assert.ok(executeHeavyArtilleryBarrage(s,u,v.coord).ok);
  u.specialAbilityCooldown=0;u.hasAttacked=false;
  return 100-other.redoubt.hp;
},()=>field('steel_artillery',inf,2));

const city=({tile,s})=>{tile.cityId='frankfurt';s.cities.frankfurt.buildings=['rail_station']};
for(const [id,type,key,delta,arrange] of [
  ['sk_recon',sk,'mp',1,({tile})=>tile.ownerNationId='france'],
  ['cav_detached',horse,'morale',4],
  ['art_horse_transport',art,'mp',1,near(horse)],
  ['nav_sails','frigate','mp',1],['nav_screw','steam_frigate','mp',1],
  ['log_pack_animals',wagon,'mp',1],['log_roads',inf,'mp',1,city],
  ['log_hospitals',inf,'hp',2,near(wagon)],['log_telegraph',inf,'morale',3,general],
  ['log_shipping',wagon,'mp',1,({s})=>s.cities.baltic_port.coord={q:2,r:4}],
  ['log_rail_mob',art,'mp',1,city],['log_medical',inf,'hp',2],
  ['cmd_maps',sk,'mp',1,general],['cmd_staff_training',inf,'morale',3,general]
])check(id,delta,({s,u})=>militaryTurn(s,u)[key],()=>{
  const ctx=field(type,inf,2);arrange?.(ctx);return ctx;
});

test('Her yeni araştırma bağımsız olarak ölçülür',()=>{
  assert.equal(checks.size,76);
  for(const [,id] of entries)assert.ok(checks.has(id),id);
});
test('Gerçek turda iki hareket bonusu birikmez, sonraki turda şartlar tekrar ölçülür',()=>{
  const ctx=field(sk,inf,2),{s,u,tile,nation}=ctx;
  const g=new GameEngine(s);
  tile.ownerNationId='france';
  general(ctx);
  s.units[inf].generalId=Object.keys(nation.generalStates??{})[0]??'pr_blucher';
  nation.unlockedTechs=['cmd_maps','sk_recon'];
  assert.equal(militaryTurn(s,u).mp,1);
  for(let i=0;i<2;i++){
    g.startTurnFor(n);
    assert.equal(u.maxMp,types[sk].maxMp+1);
    assert.equal(u.mpLeft,u.maxMp);
  }
  tile.ownerNationId=n;s.units[inf].generalId=null;
  g.startTurnFor(n);
  assert.equal(u.maxMp,types[sk].maxMp);
});
test('Vatan Savunması Milisi ve sıfır tüketim',()=>{
  const ctx=field('homeland_militia'),{s,u,v,nation}=ctx;
  u.isHomelandMilitia=true;
  nation.unlockedTechs=entries.map(m=>m[1]);
  assert.deepEqual(militaryTurn(s,u),{mp:0,hp:0,morale:0});
  assert.deepEqual(militaryCombat(s,u,v),{attack:0,defense:0});
  assert.deepEqual(attrition(s,u,5,10),{hpLoss:5,morLoss:10});
  assert.equal(computeStartingXp(s,n,u.typeId),0);
  assert.equal(computeNationFoodReport(s,n).consumption,0);
});
test('Patlayıcı mermi moral farkı gerçek muharebede de tam iki puan',()=>{
  function fire(enabled){
    const {s,u,v,nation}=field(art,inf,2);
    if(enabled)nation.unlockedTechs=['art_shells'];
    return resolveCombat(s,u,v,()=>0.9).moraleDamage;
  }
  assert.equal(fire(true)-fire(false),2);
});

test('Hareketten sonra yaylım ateşi ve karşı ateş aynı saldırıya eklenmez',()=>{
  const {s,u,v,nation}=field();
  const base=previewCombat(s,u,v);
  nation.unlockedTechs=['inf_volley','inf_percussion'];
  assert.ok(previewCombat(s,u,v).expectedDamage>base.expectedDamage);
  u.mpSpentThisTurn=1;
  assert.equal(previewCombat(s,u,v).expectedDamage,base.expectedDamage);
  u.hp=90; // Tam karşı ateşte yuvarlama, %80 canda iki sonucu eşitliyor.
  const counter=previewCombat(s,v,u).expectedCounterDamage;
  nation.unlockedTechs=[];
  assert.ok(counter>previewCombat(s,v,u).expectedCounterDamage);
});

test('Sahra sağlık hizmeti temas veya zayıf ikmalde işlemez, ikmalsizlik indirimi kaybı eksiye düşürmez',()=>{
  const {s,u,v,nation,tile}=field();
  nation.unlockedTechs=['log_medical','log_remote','log_organization'];
  assert.equal(militaryTurn(s,u).hp,0);
  v.coord.q+=1;
  u.supplyStatus='yellow';
  assert.equal(militaryTurn(s,u).hp,0);
  assert.equal(attrition(s,u,1,1).morLoss,1);
  tile.ownerNationId='france';
  assert.deepEqual(attrition(s,u,1,1),{hpLoss:0,morLoss:0});
});

test('Düşman şehrinde yol ve demiryolu bonusu yok, dost şehirde iki topçu bonusu en fazla +1',()=>{
  const ctx=field(art),{s,u,tile,nation}=ctx;
  nation.unlockedTechs=['log_rail_mob','art_horse_transport','log_roads'];
  tile.cityId='mainz';s.cities.mainz.buildings=['rail_station'];
  assert.equal(militaryTurn(s,u).mp,0);
  u.typeId=inf;
  assert.equal(militaryTurn(s,u).mp,0);
  u.typeId=art;
  city(ctx);near(horse)(ctx);
  assert.equal(militaryTurn(s,u).mp,1);
});

test('Avcı dalı araştırma önceliği sahadaki avcı sayısını dikkate alır',()=>{
  const {u}=field(sk);
  assert.ok(militaryPriority(tech.sk_aim,[u],false)>militaryPriority(tech.sk_aim,[],false));
  assert.ok(militaryPriority(tech.log_rations,[],true)>militaryPriority(tech.log_rations,[],false));
});

import {GENERALS,GENERAL_ACTIVE_SKILL_MAP,getGeneralRuntime} from '../dist/data/generals.js';
import {EUROPE_BOUNDS,lonLatToGrid} from '../dist/data/scenarios/europeGeo.js';
import {offsetToAxial,HEX_DIRECTIONS} from '../dist/core/hex/coords.js';
import {planLanding,runTacticalAI} from '../dist/core/systems/tacticalAI.js';
import {reserveLimit} from '../dist/core/systems/economyAI.js';
import {processTurnStartUnitUpgrades} from '../dist/core/systems/production.js';
import {previewNationEconomy,processTurnStartEconomy} from '../dist/core/systems/economy.js';
import {transferCityWithRegion} from '../dist/core/systems/provinces.js';

test('V8 karşı ateş katsayıları ve süvari moral şoku',()=>{
  for(const [type,stance,morale,terrain,charge,scale,shock] of [
    [inf,'line',100,'plains',0,100,0],[inf,'line',60,'plains',0,100,0],
    [horse,'line',100,'plains',0,100,0],['lancer','line',60,'plains',0,100,0],
    ['lancer','square',60,'plains',1,100,0],['heavy_cavalry','line',60,'forest',1,100,0],
    [horse,'line',60,'hill',0,100,0],['lancer','line',60,'plains',1,60,15]
  ]){
    const {s,u,v,other}=field(type);
    v.stance=stance;v.morale=morale;other.terrain=terrain;
    u.activeBuffs={cavalryChargeTurns:charge};
    const p=previewCombat(s,u,v);
    assert.ok(p.notes.some(x=>x.startsWith('Karşı ateş %'+scale)),p.notes.join('/'));
    assert.equal(p.notes.find(x=>x.includes('Süvari Moral Şoku')),shock?'🐎 Süvari Moral Şoku (+'+shock+')':undefined);
    const out=resolveCombat(s,u,v,()=>.5);
    assert.equal(out.counterDamage,p.expectedCounterDamage);
    assert.equal(v.morale,morale-p.expectedMoraleDamage);
  }
});
test('V8 hücum yeteneği, şehir ve bozgun bağışıklığı',()=>{
  const {s,u,v,other}=field('lancer');
  u.generalId='blucher';
  assert.ok(previewCombat(s,u,v).notes.includes('🐎 Süvari Moral Şoku (+15)'));
  other.cityId=Object.keys(s.cities)[0];
  assert.ok(!previewCombat(s,u,v).notes.some(x=>x.includes('Süvari Moral Şoku')));
  for(const immune of [false,true]){
    const {s,u,v}=field('lancer');
    u.hp=100;v.morale=43;
    if(immune)v.activeBuffs={lastStandTurns:1};
    resolveCombat(s,u,v,()=>.25);
    assert.equal(v.routedTurns,immune?0:1);
  }
});
test('V8/V14 46 general, ulusal dağılım, aktif yetenekler ve can',()=>{
  const pool=Object.values(GENERALS);
  assert.equal(pool.length,46);
  for(const [key,count] of Object.entries({france:6,britain:6,prussia:5,ottoman:6,austria:5,russia:5,italy:3,spain:3,rhine:3,sweden:3,serbia:1}))
    assert.equal(pool.filter(g=>g.nationId===key).length,count);
  for(const g of pool){
    assert.ok(GENERAL_ACTIVE_SKILL_MAP[g.id]);
    assert.equal(g.hpBonus,({commander:45,elite:65,legendary:90})[g.tier]);
  }
});
test('V8 general ölümü ve kayıt sonrası kalıcılığı',()=>{
  for(const counter of [true,false]){
    const {s,u,v}=field();
    const dead=counter?u:v, killer=counter?v:u;
    dead.hp=1;dead.generalId=counter?'blucher':'ney';
    const nation=s.nations[dead.nationId];nation.warSupport=80;
    resolveCombat(s,u,v,()=>.5);
    assert.equal(s.units[dead.id],undefined);
    assert.equal(nation.warSupport,76);
    assert.ok(s.logs.some(x=>x.includes('GENERAL ŞEHİT DÜŞTÜ')));
    const game=GameEngine.deserialize(new GameEngine(s).serialize());
    const rt=getGeneralRuntime(game.state,dead.nationId,dead.generalId);
    assert.equal(rt.fallen,true);assert.equal(rt.fallenTurn,s.turn);
    assert.equal(rt.fallenByNationId,killer.nationId);
    game.state.turn+=20;game.state.activeNationId=dead.nationId;
    game.state.nations[dead.nationId].gold=1000;
    game.state.units.next={...dead,id:'next',generalId:null,hp:100};
    assert.equal(game.assignGeneral('next',dead.generalId),false);
  }
});
test('V8 sök-tak ve modernizasyonda can oranı korunur',()=>{
  const s=createGrandEuropeScenario('ottoman'),g=new GameEngine(s),u=s.units.ot_inf_1;
  u.hp=95;
  for(let i=0;i<4;i++){
    assert.ok(g.unassignGeneral(u.id));assert.equal(u.hp,50);
    s.turn+=2;assert.ok(g.assignGeneral(u.id,'alemdar'));assert.equal(u.hp,95);
  }
  u.upgradingTo={targetTypeId:'guard_infantry',turnsRemaining:1};
  processTurnStartUnitUpgrades(s,'ottoman');
  assert.equal(u.maxHp,types.guard_infantry.maxHp+90);assert.equal(u.hp,Math.round(u.maxHp/2));
});
test('V8 doğu sınırı, Afrika, Rusya ve boğazların kara bağlantısı',()=>{
  const s=createGrandEuropeScenario('ottoman');
  assert.equal(EUROPE_BOUNDS.maxLon,38.8);
  for(const id of ['rostov','trabzon','tunis'])assert.ok(!s.cities[id]);
  const at=(lon,lat)=>{const {col,row}=lonLatToGrid(lon,lat,s.cols,s.rows);return s.tiles[hexKey(offsetToAxial(col,row))]};
  assert.equal(at(10.1,36.8).terrain,'water');
  assert.equal(Object.values(s.cities).filter(c=>c.nationId==='russia').length,10);
  assert.equal(Object.values(s.units).filter(u=>u.nationId==='russia'&&types[u.typeId].unitClass!=='naval').length,10);
  assert.ok(s.cities.kharkov);
  for(const c of [s.cities.kiev,s.cities.smolensk])assert.ok(['farm','barracks'].every(b=>c.buildings.includes(b)));
  const bosphorus=at(29,41);
  assert.notEqual(bosphorus.terrain,'water');
  assert.ok(bosphorus.riverEdges.some(i=>{
    const d=HEX_DIRECTIONS[i],z=s.tiles[hexKey({q:bosphorus.coord.q+d.q,r:bosphorus.coord.r+d.r})];
    return z.terrain!=='water'&&z.riverEdges.includes((i+3)%6);
  }));
  // Çanakkale girişi denizdir. Trakya ile Anadolu arasındaki kara yolu doğusundan geçer.
  assert.equal(at(26.3,40.2).terrain,'water');
  const walker=Object.values(s.units).find(v=>v.nationId==='ottoman'&&v.typeId===inf);
  s.units={[walker.id]:walker};walker.coord={...s.cities.istanbul.coord};
  const route=findLongPath(s,walker,s.cities.izmir.coord);
  assert.ok(route.length>1);
  assert.ok(route.every(c=>s.tiles[hexKey(c)].terrain!=='water'));
});
test('V8 yedek sınırı ve şehirsiz devletin ekonomik bağları',()=>{
  assert.deepEqual([0,2,5,12].map(reserveLimit),[3,3,5,8]);
  const s=createGrandEuropeScenario('ottoman'),r=getRelation(s,'ottoman','britain');
  r.tradePact=true;s.nations.ottoman.overlordId='britain';s.nations.spain.overlordId='ottoman';
  for(const c of Object.values(s.cities))if(c.nationId==='ottoman')transferCityWithRegion(s,c.id,'russia');
  assert.equal(r.tradePact,false);assert.equal(s.nations.spain.overlordId,null);assert.equal(s.nations.ottoman.overlordId,null);
  r.tradePact=true;
  assert.equal(previewNationEconomy(s,'ottoman').goldIncome,0);
  processTurnStartEconomy(s,'ottoman');assert.equal(r.tradePact,false);
});
test('V8 nakliye zayıf kıyıya yönelir, savaş bitince kendi kıyısına döner',()=>{
  const {s,u,v}=field();
  s.units={us:u};u.embarked=true;
  for(const t of Object.values(s.tiles))Object.assign(t,{terrain:'water',cityId:null,navalStraitLinks:[]});
  const coast=(q,id,nationId,fortHp)=>{
    const coord={q,r:4};Object.assign(s.tiles[hexKey(coord)],{terrain:'plains',ownerNationId:nationId});
    return {coord,id,nationId,fortHp};
  };
  const strong=coast(4,'fort','france',90),weak=coast(7,'weak','france',0);
  const home=coast(2,'home',n,0);
  const occ=new Map([[hexKey(strong.coord),v]]);
  assert.equal(planLanding(s,u,[strong,weak],occ).city,'weak');
  assert.equal(planLanding(s,u,[],occ).path.at(-1),hexKey(home.coord));
  for(const r of Object.values(s.relations))r.atWar=false;
  let dest;
  runTacticalAI(s,n,{moveUnit:(_,c)=>{dest=c;return true}});
  assert.deepEqual(dest,home.coord);
});

import {runEconomyAI} from '../dist/core/systems/economyAI.js';
test('V8 barışta eksik ordu yedekten çağırır, ölen general AI tarafından seçilmez',()=>{
  const {s,u,nation}=field();
  for(const r of Object.values(s.relations))r.atWar=false;
  nation.reserves=[{id:'reserve',typeId:inf,recallingTurns:0,hpRatio:1,xp:0}];
  const called=[],assigned=[];
  for(const g of Object.values(GENERALS).filter(g=>g.nationId===n))getGeneralRuntime(s,n,g.id).fallen=true;
  runEconomyAI(s,n,new Proxy({
    recallReserveUnit:id=>{called.push(id);return true},
    assignGeneral:(id,g)=>{assigned.push(g);return true}
  },{get:(o,k)=>o[k]??(()=>false)}));
  assert.deepEqual(called,['reserve']);
  assert.deepEqual(assigned,[]);
});
test('V8 başka savaş varken hedefi düşen nakliye eve döner',()=>{
  const {s,u}=field();
  s.units={us:u};u.embarked=true;u.landingTargetId='lost';
  for(const t of Object.values(s.tiles))Object.assign(t,{terrain:'water',cityId:null,navalStraitLinks:[]});
  const home={q:2,r:4};
  Object.assign(s.tiles[hexKey(home)],{terrain:'plains',ownerNationId:n});
  getRelation(s,n,'france').atWar=true;
  let dest;
  runTacticalAI(s,n,new Proxy({moveUnit:(_,c)=>{dest=c;return true}},{get:(o,k)=>o[k]??(()=>false)}));
  assert.deepEqual(dest,home);
  assert.equal(u.returningToCoast,true);
});

test('Tek vuruş eşiği azami cana bağlıdır, önceki hasar birikmez',()=>{
  for(const [maxHp,scale] of [[60,100],[73,100],[180,100]]){
    const {s,u,v}=field();
    v.maxHp=maxHp;v.hp=60;
    const p=previewCombat(s,u,v);
    assert.equal(p.expectedDamage,18);
    assert.ok(p.notes.includes('Karşı ateş %'+scale));
  }
});
test('Süvari şoku ve zayıf karşılık gerçek hasara göre aynı anda tetiklenir',()=>{
  for(const roll of [0,0.5,1]){
    const {s,u,v}=field('lancer',horse);
    const p=previewCombat(s,u,v);
    assert.equal(p.expectedDamage,30);
    let first=true;
    const out=resolveCombat(s,u,v,()=>{if(first){first=false;return roll}return .5});
    assert.equal(out.moraleDamage,Math.round((p.expectedMoraleDamage-9)*(.92+roll*.16))+(roll===0?0:9));
    if(roll===0)assert.ok(out.counterDamage>p.expectedCounterDamage);
    else assert.match(out.summary,/Karşı ateş %60/);
  }
});

test('Kare düzeninde moral sıfıra inse bile bozgun ve geri çekilme olmaz',()=>{
  for (const type of [inf,'lancer']) {
    const {s,u,v}=field(type);
    v.stance='square';v.morale=1;
    const before={...v.coord};
    const result=resolveCombat(s,u,v,()=>0);
    assert.equal(result.defenderRouted,false);
    assert.equal(v.routedTurns,0);
    assert.deepEqual(v.coord,before);
    assert.ok(v.hp>0);
  }
});

import {awardGeneralXp,getGeneralDef,officerOdds,getGeneralEffectiveSkills} from '../dist/data/generals.js';
import {removeUnit} from '../dist/core/systems/unitLoss.js';
import {hexDistance} from '../dist/core/hex/coords.js';

const callbacks=actions=>new Proxy(actions,{get:(o,k)=>o[k]??(()=>false)});
test('V9 dört branş, maliyet, canlı subay sınırı, kalıcı ölüm ve kayıt',()=>{
  const s=createGrandEuropeScenario(n),game=new GameEngine(s);
  s.nations[n].gold=850;
  assert.equal(game.recruitNewOfficer('france','infantry'),null);
  assert.equal(game.recruitNewOfficer(n,'depot'),null);
  const ids=['infantry','cavalry','artillery','naval'].map(branch=>{
    const id=game.recruitNewOfficer(n,branch,()=>.99);
    const g=getGeneralDef(s,id);
    assert.equal(g.primaryBranch,branch);
    assert.equal(g.ratings[branch],4);
    assert.equal(g.skills.length,1);
    assert.ok(s.logs[0].includes('DEHA'));
    return id;
  });
  assert.equal(new Set(ids.map(i=>s.customGenerals[i].name)).size,4);
  assert.equal(game.recruitNewOfficer(n,'naval'),null);
  assert.equal(s.nations[n].gold,170);
  const u=s.units.pr_inf_2;
  assert.ok(game.assignGeneral(u.id,ids[0]));
  assert.equal(s.nations[n].gold,170);
  removeUnit(s,u.id);
  assert.ok(game.recruitNewOfficer(n,'naval'));
  assert.equal(s.nations[n].gold,0);
  const restored=GameEngine.deserialize(game.serialize());
  assert.deepEqual(restored.state.customGenerals,s.customGenerals);
  assert.equal(getGeneralRuntime(restored.state,n,ids[0]).fallen,true);
  assert.ok(!new GameEngine(createGrandEuropeScenario(n)).state.customGenerals);
});
test('V9 subay olasılıkları, teknoloji sınırı ve akademi XP',()=>{
  const s=createGrandEuropeScenario(n),game=new GameEngine(s),nation=s.nations[n];
  nation.gold=169;nation.unlockedTechs=[];
  assert.equal(game.recruitNewOfficer(n,'infantry'),null);
  nation.gold=1000;
  assert.deepEqual(officerOdds(s,n),{two:65,three:28,four:7,academy:false,living:0});
  s.cities.berlin.buildings.push('war_academy');
  assert.deepEqual(officerOdds(s,n),{two:47,three:38,four:15,academy:true,living:0});
  nation.unlockedTechs=['pr_kriegsakademie'];
  assert.equal(officerOdds(s,n).four,17);
  nation.unlockedTechs.push('cmd_war_academy','cmd_general_staff','cmd_professional_officers');
  assert.deepEqual(officerOdds(s,n),{two:41,three:38,four:21,academy:true,living:0});
  const id=game.recruitNewOfficer(n,'naval',()=>.81);
  assert.equal(getGeneralDef(s,id).stars,4);
  assert.equal(getGeneralRuntime(s,n,id).xp,20);
});
test('V9 120 XP pasifi, 220 XP terfisi, can oranı ve tek yıldız tavanı',()=>{
  for(const [roll,stars,bonus] of [[.2,2,45],[.8,3,65],[.98,4,90]]){
    const {s,u,nation}=field();s.activeNationId=n;
    const game=new GameEngine(s);
    const id=game.recruitNewOfficer(n,'cavalry',()=>roll),g=getGeneralDef(s,id);
    assert.equal(g.stars,stars);
    assert.ok(game.assignGeneral(u.id,id));
    const ratio=u.hp/u.maxHp;
    awardGeneralXp(s,n,id,120);
    assert.equal(getGeneralRuntime(s,n,id).level,3);
    assert.ok(getGeneralEffectiveSkills(s,n,id).includes('blitz_charge'));
    awardGeneralXp(s,n,id,99);
    assert.equal(g.stars,stars);
    awardGeneralXp(s,n,id,1);
    assert.equal(g.stars,stars+1);assert.equal(g.ratings.cavalry,stars+1);
    assert.equal(u.maxHp,100+bonus);assert.equal(u.hp,Math.round(ratio*u.maxHp));
    if(stars===4)assert.equal(g.auraBonus,.08);
    awardGeneralXp(s,n,id,500);
    assert.equal(g.stars,g.maxPotentialStars);
    assert.equal(nation.gold,9830);
  }
});
test('V9 yaralı komutan geri çekilir, generalsiz birlik saldırır',()=>{
  for(const [hp,supply,gen,attack] of [[44,'green','yorck',false],[64,'red','yorck',false],[70,'green',null,true]]){
    const {s,u,v}=field();u.hp=hp;u.supplyStatus=supply;u.generalId=gen;
    getRelation(s,n,'france').atWar=true;
    let fired=false,moved;
    runTacticalAI(s,n,callbacks({attackUnit:()=>fired=true,moveUnit:(_,c)=>{moved=c;return true}}));
    assert.equal(fired,attack);
    if(gen)assert.ok(moved && hexDistance(moved,v.coord)>1);
  }
});
test('V9 perdesiz topçu düşmana yaklaşmaz, menzilde güvenli ateş açar',()=>{
  for(const dist of [2,3]){
    const {s,u,v}=field(art,inf,dist);getRelation(s,n,'france').atWar=true;
    let fired=false;
    runTacticalAI(s,n,callbacks({attackUnit:()=>fired=true,moveUnit:(_,c)=>{assert.ok(hexDistance(c,v.coord)>=dist);return true}}));
    if(dist<=types[art].range)assert.ok(fired);
  }
});
test('V10 acil savunmadan sonra akademili şehirden süvari gelir, ön hatsız ve uzak topçu bekler',()=>{
  for(const [count,danger] of [[3,false],[5,true],[5,false]]){
    const s=createGrandEuropeScenario(n),p=s.nations[n],log=[];
    p.gold=p.food=p.industry=p.manpower=5000;
    const fac=Object.values(s.facilities).find(f=>f.nationId===n);
    // V12: keep winter rations ample to isolate recruitment order and range.
    for(const c of Object.values(s.cities))if(c.nationId===n&&!c.buildings.includes('farm'))c.buildings.push('farm');
    fac.coord=s.cities.paris.coord;
    s.facilities.far={...fac,id:'far',coord:{q:200,r:200}};
    s.units={};
    for(let i=0;i<count;i++)s.units[i]=unit(String(i),inf,i);
    if(danger)s.units.enemy={...unit('enemy',inf,1),nationId:'france',coord:hexNeighbors(s.cities.berlin.coord)[0]};
    runEconomyAI(s,n,callbacks({
      recruitUnit:(cid,tid)=>{log.push([cid,types[tid].unitClass]);return true},
      queueArtillery:id=>{log.push([id,'artillery']);return true}
    }));
    const firstNormal=danger ? log.findIndex(([id])=>hexDistance(s.cities[id].coord,s.units.enemy.coord)>4) : 0;
    if(danger) {
      assert.ok(firstNormal>0);
      assert.ok(log.slice(0,firstNormal).every(([,kind])=>kind==='infantry'));
      assert.ok(log.slice(0,firstNormal).some(([id])=>id==='berlin'));
    }
    assert.equal(log[firstNormal][1],'cavalry',JSON.stringify(log));
    assert.ok(s.cities[log[firstNormal][0]].buildings.includes('cavalry_academy'));
    assert.equal(log.some(([id])=>id===fac.id),count>=4&&!danger);
    assert.ok(!log.some(([id])=>id==='far'));
  }
});
test('V9 yapay zekâ komutansız güçlü birliğe subay yetiştirir',()=>{
  const {s,u,nation}=field(horse);s.activeNationId=n;
  const game=new GameEngine(s);
  for(const g of Object.values(GENERALS).filter(g=>g.nationId===n))getGeneralRuntime(s,n,g.id).fallen=true;
  runEconomyAI(s,n,callbacks({recruitOfficer:b=>game.recruitNewOfficer(n,b),assignGeneral:(id,g)=>game.assignGeneral(id,g)}));
  assert.equal(getGeneralDef(s,u.generalId)?.primaryBranch,'cavalry');
});


test('V9 sınırdaki kışla ve ikinci süvari akademisi yatırım sırasının başında',()=>{
  const s=createGrandEuropeScenario(n),p=s.nations[n],orders=[];
  p.gold=p.food=p.industry=5000;
  const cities=Object.values(s.cities).filter(c=>c.nationId===n);
  const border=cities.find(c=>!c.isCapital&&!c.isPort);
  for(const c of cities){
    c.buildings=c===border?[]:['barracks'];
    c.maxSlots=5;
  }
  s.cities.berlin.buildings.push('cavalry_academy');
  s.units={enemy:{...unit('enemy',inf,1),nationId:'france',coord:hexNeighbors(border.coord)[0]}};
  runEconomyAI(s,n,callbacks({startConstruction:(id,b)=>{orders.push([id,b]);return true}}));
  assert.ok(orders.some(([id,b])=>id===border.id&&b==='barracks'),JSON.stringify(orders));
  assert.ok(orders.some(([,b])=>b==='cavalry_academy'),JSON.stringify(orders));
});
test('V9 altı kara birliği varken savaşta 200 altınla ordu takviyesi',()=>{
  const s=createGrandEuropeScenario(n),p=s.nations[n],orders=[];
  p.gold=200;p.food=p.industry=p.manpower=1000;
  s.units={};
  for(let i=0;i<6;i++)s.units[i]=unit(String(i),inf,i);
  runEconomyAI(s,n,callbacks({recruitUnit:(cid,tid)=>{orders.push(tid);return true}}));
  assert.ok(orders.length>0);
  assert.ok(orders.every(t=>getEffectiveUnitCost(s,n,t,null).gold<=150));
});
test('V9 süvari açık ovadaki korumasız topçuya yönelir',()=>{
  const {s,u,v}=field(horse);
  const gun=unit('gun',art,3,5);gun.nationId='france';
  s.units.gun=gun;
  Object.assign(s.tiles[hexKey(gun.coord)],{terrain:'plains',cityId:null,ownerNationId:'france'});
  v.stance='square';
  getRelation(s,n,'france').atWar=true;
  let target;
  runTacticalAI(s,n,callbacks({attackUnit:(id,enemy)=>{target=enemy;return true}}));
  assert.equal(target,gun.id);
});


import {mayEmbark,planReinforcements} from '../dist/core/systems/tacticalAI.js';
import {canOpenVoluntaryFront,sharesLandBorder,declareWarBetween} from '../dist/core/systems/diplomacy.js';
import {urgentPeaceFront} from '../dist/core/systems/diplomacyAI.js';

function defenseFixture(){
  const s=createGrandEuropeScenario(n);
  s.units={};
  for(const r of Object.values(s.relations)) r.atWar=false;
  getRelation(s,n,'france').atWar=true;
  Object.assign(s.nations[n],{gold:5000,food:5000,industry:5000,manpower:5000});
  return s;
}
function raiseDefenders(s){
  const log=[];
  runEconomyAI(s,n,callbacks({recruitUnit:(id,type)=>{
    const cost=getEffectiveUnitCost(s,n,type,s.cities[id]);
    s.nations[n].gold-=cost.gold;
    s.nations[n].manpower-=cost.manpower;
    log.push([id,type]);
    return true;
  }}));
  return log;
}
test('V10 acil milis 93 altın ve 70 iş gücü ile üretilebilir',()=>{
  const s=defenseFixture();
  Object.assign(s.nations[n],{gold:93,manpower:70});
  Object.assign(s.cities.berlin,{fortHp:1,fortMaxHp:40});
  assert.equal(types.militia.manpowerCost,70);
  assert.deepEqual(raiseDefenders(s)[0],['berlin','militia']);
});
test('V10 dar bütçede iki garnizon, acil üretimde üçten fazla şehir',()=>{
  for(const count of [2,4]){
    const s=defenseFixture();
    const cities=Object.values(s.cities).filter(c=>c.nationId===n).slice(0,count);
    s.nations[n].gold=54*count;
    for(const c of cities) Object.assign(c,{fortHp:5,fortMaxHp:50});
    const log=raiseDefenders(s);
    assert.deepEqual(new Set(log.map(([id])=>id)),new Set(cities.map(c=>c.id)));
    assert.ok(log.every(([,type])=>type==='militia'));
  }
});
test('V10 başkente uzak saldırıdan önce iki zorunlu takviye gönderir',()=>{
  const s=defenseFixture(),c=s.cities.berlin;
  Object.assign(c,{fortHp:1,fortMaxHp:40});
  const places=Object.values(s.tiles).filter(t=>t.ownerNationId===n && !t.cityId && t.terrain==='plains' && hexDistance(c.coord,t.coord)>=2)
    .sort((a,b)=>hexDistance(a.coord,c.coord)-hexDistance(b.coord,c.coord));
  for(const [j,t] of places.slice(0,3).entries())s.units[j]=unit(String(j),inf,t.coord.q,t.coord.r);
  const orders=planReinforcements(s,n);
  assert.equal(orders.size,2);
  assert.equal(orders.get('0').city.id,'berlin');
  const moves=[];
  runTacticalAI(s,n,callbacks({moveUnit:(id,p)=>{moves.push([id,p]);return true}}));
  assert.ok(moves.some(([id,p])=>id==='0' && hexDistance(p,c.coord)<hexDistance(s.units[id].coord,c.coord)));
});
test('V11 zorunlu takviye başkentte 7, diğer şehirde 5 kare, hasarlı surda sınırsız',()=>{
  const s=defenseFixture(),c=s.cities.berlin;
  for(const city of Object.values(s.cities))if(city.nationId===n && city!==c)delete s.cities[city.id];
  const tile=Object.values(s.tiles).find(t=>t.ownerNationId===n && t.terrain==='plains' && hexDistance(c.coord,t.coord)===3);
  s.units.a=unit('a',inf,tile.coord.q,tile.coord.r);
  s.units.e={...unit('e',inf,c.coord.q+9,c.coord.r),nationId:'france'};
  assert.equal(planReinforcements(s,n).size,0);
  s.units.e.coord.q--;
  assert.equal(planReinforcements(s,n).size,0);
  s.units.e.coord.q--;
  assert.equal(planReinforcements(s,n).size,1);
  c.isCapital=false;
  s.units.e.coord.q--;
  assert.equal(planReinforcements(s,n).size,0);
  s.units.e.coord.q--;
  assert.equal(planReinforcements(s,n).size,1);
  s.units.e.coord.q+=5;
  Object.assign(c,{fortHp:10,fortMaxHp:40});
  assert.equal(planReinforcements(s,n).size,1);
  s.units.a.coord=hexNeighbors(c.coord)[0];
  assert.equal(planReinforcements(s,n).size,0);
});
test('V10 kara savaşında %20 ve iki nakliye sınırı, Britanya istisnası',()=>{
  const s=defenseFixture();
  assert.equal(mayEmbark(s,n,1),false);
  assert.equal(mayEmbark(s,'britain',2),true);
  const neighbor=s.turnOrder.find(id=>id!==n && sharesLandBorder(s,n,id));
  getRelation(s,n,neighbor).atWar=true;
  for(let j=0;j<9;j++)s.units[j]=unit(String(j),inf,j);
  assert.ok(mayEmbark(s,n,0));
  s.units[0].embarked=true;
  assert.equal(mayEmbark(s,n,0),false);
  for(let j=9;j<20;j++)s.units[j]=unit(String(j),inf,j);
  assert.ok(mayEmbark(s,n,0));
  s.units[1].embarked=true;
  assert.equal(mayEmbark(s,n,0),false);
});
test('V10 iki savaşta yeni gönüllü cephe yok, ikinci cephede erken barış',()=>{
  const s=defenseFixture();
  getRelation(s,n,'austria').atWar=true;
  s.nations[n].isAI=true;
  assert.equal(canOpenVoluntaryFront(s,n,'spain'),false);
  assert.equal(declareWarBetween(s,n,'spain',undefined,{joinKind:'primary'}).ok,false);
  assert.equal(urgentPeaceFront(s,n),undefined);
  const baseline=evaluatePeaceDesire(s,n,'austria');
  Object.assign(s.cities.berlin,{fortHp:1,fortMaxHp:50});
  assert.equal(urgentPeaceFront(s,n),'austria');
  assert.ok(evaluatePeaceDesire(s,n,'austria')>baseline);
  s.cities.berlin.fortHp=50;
  for(const city of Object.values(s.cities).filter(c=>c.nationId===n&&!c.isCapital).slice(0,2)){
    city.legalOwnerId=n;city.nationId='france';
  }
  assert.equal(urgentPeaceFront(s,n),'austria');
});
import {emergencyLandLimit} from '../dist/core/systems/economyAI.js';
import {homeDefenseBias} from '../dist/core/systems/tacticalAI.js';
test('V10 acil ordu sınırı şehir başına bir, en çok üç ek birlik',()=>{
  assert.deepEqual([0,1,2,3,4].map(k=>emergencyLandLimit(12,k)),[12,13,14,15,15]);
  assert.equal(emergencyLandLimit(37,4),40);
});
test('V10 iki tehditte uzak yürüyüş cezalı, geri dönüş öncelikli',()=>{
  const from={q:0,r:0},to={q:3,r:0},cities=[{coord:from},{coord:{q:-2,r:0}}];
  assert.equal(homeDefenseBias(from,to,cities.slice(0,1)),0);
  assert.ok(homeDefenseBias(from,to,cities)<-125);
  assert.ok(homeDefenseBias(to,from,cities)>0);
});
test('V10 kara komşusuyla savaşta yalnız ezici üstünlük ve güvenli anavatan',()=>{
  const s=defenseFixture();
  getRelation(s,n,'france').atWar=false;
  const neighbor=s.turnOrder.find(id=>id!==n && sharesLandBorder(s,n,id));
  getRelation(s,n,neighbor).atWar=true;
  assert.equal(canOpenVoluntaryFront(s,n,'russia'),false);
  for(let i=0;i<60;i++)s.units[i]=unit(String(i),inf,i);
  assert.equal(canOpenVoluntaryFront(s,n,'russia'),true);
  Object.assign(s.cities.berlin,{fortHp:1,fortMaxHp:40});
  assert.equal(canOpenVoluntaryFront(s,n,'russia'),false);
});
test('V10 başkent önceliği, iki saldırgana iki takviye ve kuşatmacı istisnası',()=>{
  const s=defenseFixture(),c=s.cities.berlin;
  const side=s.cities.konigsberg;
  Object.assign(c,{fortHp:1,fortMaxHp:60});
  Object.assign(side,{fortHp:1,fortMaxHp:50});
  // Şehre bitişik birlik garnizon sayılıp yerinde kalır. Takviyeler hiçbir şehre bitişik olmamalı.
  const places=Object.values(s.tiles).filter(t=>t.ownerNationId===n && !t.cityId && t.terrain==='plains' && Object.values(s.cities).every(x=>hexDistance(x.coord,t.coord)>1))
    .sort((a,b)=>hexDistance(a.coord,c.coord)-hexDistance(b.coord,c.coord));
  for(const [i,t] of places.slice(0,2).entries())s.units[i]=unit(String(i),inf,t.coord.q,t.coord.r);
  const siege=hexNeighbors(s.cities.paris.coord)[0];
  s.units.siege=unit('siege',inf,siege.q,siege.r);
  assert.deepEqual([...planReinforcements(s,n).values()].map(v=>v.city.id),['berlin','berlin']);
  c.isCapital=false;
  side.fortHp=50;
  assert.equal(planReinforcements(s,n).size,1);
  for (const j of [1,2]) s.units['e'+j]={...unit('e'+j,inf,c.coord.q+j+3,c.coord.r),nationId:'france'};
  const orders=planReinforcements(s,n);
  assert.equal(orders.size,2);
  assert.ok(!orders.has('siege'));
  assert.ok([...orders.values()].every(v=>v.city.id===c.id));
});
