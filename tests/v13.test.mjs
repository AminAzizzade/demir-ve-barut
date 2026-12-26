import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGrandEuropeScenario as create} from '../dist/data/scenarios/grandEurope.js';
import {GameEngine} from '../dist/core/engine.js';
import {hexKey,hexNeighbors} from '../dist/core/hex/coords.js';
import {getReachablePaths,getReachableHexes} from '../dist/core/hex/pathfinding.js';
import {UNIT_TYPES as U} from '../dist/data/units.js';
import {officerOdds} from '../dist/data/generals.js';
import {computeNationFoodReport,getUnitFoodUpkeep} from '../dist/core/systems/food.js';
import {computeUnitMaxMorale,getUnitUpgradeInfo} from '../dist/core/systems/production.js';
import {removeUnit} from '../dist/core/systems/unitLoss.js';
import {calculateCityOutput,customsIncome,computeCityFortMaxHp,processTurnStartEconomy,tradePactIncome,getBuildingEffectiveCost,getCityUpgradeCost} from '../dist/core/systems/economy.js';
import {getRelation} from '../dist/core/systems/diplomacy.js';
import {evaluateGrandStrategyForAlliance} from '../dist/core/systems/grandStrategy.js';
import {runEconomyAI} from '../dist/core/systems/economyAI.js';
import {nationalCombat,applyTerrainEffects,moraleLoss} from '../dist/core/systems/nationalPowers.js';
import {recoverForts,redoubtDefense} from '../dist/core/systems/redoubts.js';
import {previewCombat} from '../dist/core/systems/combat.js';

const unit=(s,id)=>Object.values(s.units).find(u=>u.nationId===id&&!u.generalId&&U[u.typeId].unitClass!=='naval');
const forts=s=>Object.values(s.tiles).filter(t=>t.redoubt);
const war=(s,a,b)=>getRelation(s,a,b).atWar=true;
function fixture(typeId){
 const s=create('prussia'),u=s.units.pr_inf_1;
 const {maxMp}=U[typeId];
 Object.assign(u,{typeId,maxMp,mpLeft:maxMp,generalId:null,coord:{q:22,r:18}});
 s.units={[u.id]:u};
 const row=[0,1,2,3].map(d=>s.tiles[hexKey({q:22+d,r:18})]);
 for(const t of row)Object.assign(t,{terrain:'plains',ownerNationId:'prussia',cityId:null,redoubt:undefined});
 war(s,'prussia','france');
 return {s,u,row,g:new GameEngine(s)};
}
for(const type of ['line_infantry','field_artillery'])test('İç hat ve sınırda tek seferlik hız kaybı '+type,()=>{
 const {s,u,row,g}=fixture(type);
 assert.equal(u.mpLeft,U[type].maxMp+1);
 assert.equal(getReachablePaths(s,u).get(hexKey(row[1].coord)).cost,1);
 row[1].ownerNationId='france';
 assert.equal(getReachablePaths(s,u).get(hexKey(row[1].coord)).cost,2);
 assert.ok(getReachableHexes(s,u).has(hexKey(row[1].coord)));
 assert.ok(g.moveUnit(u.id,row[1].coord));
 assert.equal(u.mpLeft,U[type].maxMp-1);
 assert.equal(u.homeMp,false);
});
test('Napolyon komutası, moral halesi, iaşe ve kayıp',()=>{
 const s=create('france'),g=new GameEngine(s),leader=s.units.fr_art_1;
 const wing=unit(s,'france');
 wing.coord=hexNeighbors(leader.coord)[0];
 const a=g.createArmy(leader.id,'Muhafız');
 assert.ok(g.assignToArmy(a.id,wing.id));
 const base=U[wing.typeId];
 assert.equal(computeUnitMaxMorale(s,'france',wing.typeId),base.maxMorale+10);
 wing.morale=25;
 g.startTurnFor('france');
 assert.equal(leader.maxMp,U[leader.typeId].maxMp+3);
 assert.equal(wing.maxMp,base.maxMp+1);
 assert.ok(wing.morale>=31);
 assert.equal(moraleLoss(s,leader,20),14);
 assert.equal(moraleLoss(s,wing,20),14);
 wing.coord={q:leader.coord.q+3,r:leader.coord.r};
 assert.equal(moraleLoss(s,wing,20),20);
 const check=f=>assert.ok(Math.abs(computeNationFoodReport(s,'france').consumption-
 Object.values(s.units).filter(u=>u.nationId==='france').reduce((v,u)=>v+getUnitFoodUpkeep(U[u.typeId])*f,0))<.001);
 check(.75);removeUnit(s,leader.id);check(.9);
 assert.ok(s.logs.some(m=>m.includes('İmparatorun Gölgesi')));
 assert.equal(wing.maxMorale,base.maxMorale);
 g.startTurnFor('france');
 assert.equal(wing.maxMp,base.maxMp);
});
test('Prusya kara çağları, subay ve modernizasyon indirimi',()=>{
 const s=create(),u=s.units.pr_inf_1,t=s.tiles[hexKey(u.coord)];
 for(const [e,a,d] of [[2,0,0],[3,.08,.06],[4,.14,.1]]){
 s.nations.prussia.era=e;
 assert.equal(nationalCombat(s,u,t,true),a);assert.equal(nationalCombat(s,u,t,false),d);
 }
 assert.equal(nationalCombat(s,{...u,typeId:'frigate'},t,true),0);
 for(const id of ['prussia','france'])s.nations[id].unlockedTechs=[];
 assert.equal(officerOdds(s,'france').two-officerOdds(s,'prussia').two,5);
 const normal=getUnitUpgradeInfo(s,{...u,nationId:'france'}),pr=getUnitUpgradeInfo(s,u);
 assert.ok(normal.goldCost>0);
 for(const k of ['goldCost','industryCost'])assert.equal(pr[k],Math.round(normal[k]*.7));
});
test('Rus kışı, İsveç muafiyeti, gerilla ve arazi etkileri',()=>{
 const s=create(),u=s.units.pr_inf_1,t=s.tiles[hexKey(u.coord)];
 t.ownerNationId='russia';s.season='winter';war(s,'prussia','russia');war(s,'sweden','russia');
 for(const id of ['prussia','sweden','russia']){
 const v={...u,nationId:id,mpLeft:3,hp:90};
 applyTerrainEffects(s,v);assert.equal(v.hp,id==='prussia'?84:90);
 assert.equal(v.mpLeft,id==='prussia'?2:id==='sweden'?3:4);
 }
 s.season='spring';t.ownerNationId='prussia';t.cityId=null;t.provinceCityId='madrid';war(s,'prussia','spain');
 const v={...u,hp:80,morale:60};applyTerrainEffects(s,v);
 assert.equal(v.hp,75);assert.equal(v.morale,52);
 for(const [id,terrain] of [['austria','hill'],['sweden','forest']])
 assert.equal(nationalCombat(s,{...u,nationId:id},{...t,terrain},false),.15);
 t.provinceCityId=Object.values(s.cities).find(c=>c.coreNationId==='italy').id;
 assert.equal(nationalCombat(s,{...u,nationId:'italy'},t,true),.12);
});
test('Britanya binişi, İsveç donanması',()=>{
 const s=create('britain'),g=new GameEngine(s),u=unit(s,'britain');
 const shore=Object.values(s.tiles).find(t=>t.ownerNationId==='britain'&&hexNeighbors(t.coord).some(c=>s.tiles[hexKey(c)]?.terrain==='water'));
 u.coord=shore.coord;s.nations.britain.gold=15;
 for(const v of Object.values(s.units))if(v.nationId==='britain'&&v.id!==u.id)delete s.units[v.id];
 assert.ok(g.embarkUnit(u.id));assert.equal(s.nations.britain.gold,0);
 const ship=Object.values(s.units).find(u=>u.nationId==='sweden'&&U[u.typeId].unitClass==='naval');
 g.startTurnFor('sweden');assert.equal(ship.maxMp,U[ship.typeId].maxMp+1);
});
test('İstanbul, Osmanlı surları ve İspanya açık limanı',()=>{
 const s=create(),c=s.cities.istanbul;
 assert.equal(customsIncome(s,'ottoman'),25);
 assert.equal(computeCityFortMaxHp(s,c),Math.round(computeCityFortMaxHp(s,{...c,nationId:'spain'})*1.2));
 c.fortHp=1;processTurnStartEconomy(s,'ottoman');assert.equal(c.fortHp,10);
 c.nationId='russia';assert.equal(customsIncome(s,'ottoman'),0);
 assert.equal(customsIncome(s,'spain'),20);
 for(const port of Object.values(s.cities))if(port.nationId==='spain')port.isPort=false;
 assert.equal(customsIncome(s,'spain'),0);
});
test('Rus iş gücü, Ren üretimi ve inşaat indirimi',()=>{
 const s=create(),c={...s.cities.berlin,nationId:'prussia',level:6};
 const base=calculateCityOutput(c),rh={...c,nationId:'rhine'};
 assert.ok(Math.abs(calculateCityOutput(rh).industry-base.industry*1.25)<=1);
 assert.ok(Math.abs(calculateCityOutput({...c,nationId:'russia'}).manpower-base.manpower*1.25)<=1);
 for(const f of [getCityUpgradeCost,v=>getBuildingEffectiveCost(v,'market')])assert.equal(f(rh).gold,Math.round(f(c).gold*.85));
});
test('Avusturya üçüncü ittifakı kabul edebilir, İtalyan ticareti +%30',()=>{
 const s=create();
 for(const r of Object.values(s.relations))Object.assign(r,{allied:false,atWar:false,tradePact:false});
 getRelation(s,'italy','spain').tradePact=true;
 assert.equal(tradePactIncome(s,'italy'),29);assert.equal(tradePactIncome(s,'spain'),22);
 const veto=()=>evaluateGrandStrategyForAlliance(s,'spain','austria',true,true).hardVeto??'';
 for(const id of ['prussia','france'])getRelation(s,'austria',id).allied=true;
 assert.doesNotMatch(veto(),/kapasitesi/);
 getRelation(s,'austria','russia').allied=true;
 assert.match(veto(),/3\/3/);
});
test('Dokuz tarihi kale, çağ kilitleri, maliyetler, yenilenme ve eski kayıt',()=>{
 const s=create('ottoman'),g=new GameEngine(s),n=s.nations.ottoman;
 const list=forts(s);assert.equal(new Set(list.map(t=>t.redoubt.name)).size,9);
 for(const t of list){
 assert.ok(!t.cityId&&!['mountain','water'].includes(t.terrain));
 assert.equal(t.redoubt.nationId,t.ownerNationId);assert.equal(t.redoubt.hp,100);
 assert.ok(![...Object.values(s.units),...Object.values(s.facilities)].some(v=>hexKey(v.coord)===hexKey(t.coord)));
 }
 const t=list.find(t=>t.redoubt.name==='Vidin Kalesi'),f=t.redoubt;
 n.gold=n.industry=1000;
 for(const [level,hp,def,gold,ind] of [[1,100,40,1000,1000],[2,150,55,860,970],[3,210,70,680,925],[4,280,85,440,860]]){
 n.era=level;
 if(level>1)assert.ok(g.upgradeRedoubt(t.coord));
 assert.equal(f.maxHp,hp);assert.equal(redoubtDefense(f),def);
 assert.equal(n.gold,gold);assert.equal(n.industry,ind);assert.ok(!g.upgradeRedoubt(t.coord));
 }
 f.hp=50;recoverForts(s,'ottoman');assert.equal(f.hp,58);
 assert.ok(g.buildRedoubt(t.coord));assert.equal(f.hp,98);
 const copy=GameEngine.deserialize(g.serialize());assert.deepEqual(copy.state.tiles[hexKey(t.coord)].redoubt,f);
 delete f.maxHp;delete f.level;const old=GameEngine.deserialize(g.serialize()).state.tiles[hexKey(t.coord)].redoubt;
 assert.equal(old.level,1);assert.equal(old.maxHp,100);
});
test('Muharebede kale savunması, işgal ve kuşatma sırasında onarım engeli',()=>{
 const {s,g,row,u}=fixture('line_infantry'),t=row[1];
 t.ownerNationId='france';t.redoubt={nationId:'france',level:4,hp:280,maxHp:280};
 const v={...u,id:'enemy',nationId:'france',coord:t.coord};s.units.enemy=v;
 const strong=previewCombat(s,u,v);t.redoubt.hp=0;
 assert.ok(strong.expectedDamage<previewCombat(s,u,v).expectedDamage);
 recoverForts(s,'france');assert.equal(t.redoubt.hp,0);
 t.redoubt.hp=180;delete s.units.enemy;
 assert.ok(g.moveUnit(u.id,t.coord));assert.equal(t.redoubt.nationId,'prussia');assert.equal(t.redoubt.hp,70);
});
test('AI yeni çağda tarihi kaleyi yükseltir',()=>{
 const s=create('france');Object.assign(s.nations.france,{isAI:true,era:2,gold:2000,industry:500});
 runEconomyAI(s,'france',new Proxy({},{get:()=>()=>false}));
 assert.equal(forts(s).find(t=>t.redoubt.nationId==='france').redoubt.level,2);
});
