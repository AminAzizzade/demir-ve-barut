import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGrandEuropeScenario} from '../dist/data/scenarios/grandEurope.js';
import {TECHNOLOGIES} from '../dist/data/technologies.js';
import {UNIT_TYPES} from '../dist/data/units.js';
import {getRelation,addThreatToward,evaluateCallToArms,getNationPower} from '../dist/core/systems/diplomacy.js';
import {selectAllyCall} from '../dist/core/systems/diplomacyAI.js';
import {previewNationEconomy,processTurnStartEconomy} from '../dist/core/systems/economy.js';
import {runEconomyAI,emergencyLandLimit,pickAndStartResearch} from '../dist/core/systems/economyAI.js';
import {computeNationFoodReport,activeUnitFood} from '../dist/core/systems/food.js';
import {getEraProgressInfo,startTechResearch,processTurnTech} from '../dist/core/systems/tech.js';

const id='prussia';
const callbacks=obj=>new Proxy(obj,{get:(o,k)=>o[k]??(()=>false)});
function setup(){
  const s=createGrandEuropeScenario('ottoman','normal');
  for(const r of Object.values(s.relations))Object.assign(r,{atWar:false,allied:false,trust:90,truceTurns:0,nonAggressionTurns:0});
  Object.assign(s.nations[id],{gold:5000,industry:5000,food:5000,manpower:5000});
  return s;
}
test('V12/V14 aktif, deniz ve yedek birlikler hafif altın + erzak tüketir, tesis gideri korunur',()=>{
  const s=setup(),p=s.nations[id],base=previewNationEconomy(s,id);
  const u=Object.values(s.units).find(u=>u.nationId===id);
  const food=computeNationFoodReport(s,id).consumption;
  s.units.ship={...u,id:'ship',typeId:'frigate'};
  p.reserves=Array.from({length:10},()=>({typeId:'line_infantry'}));
  const afterUnits=previewNationEconomy(s,id).upkeep;
  assert.ok(afterUnits>base.upkeep);
  assert.ok(computeNationFoodReport(s,id).consumption>food);
  const f=Object.values(s.facilities).find(f=>f.nationId===id);
  f.level++;
  s.cities.berlin.shipyardLevel=(s.cities.berlin.shipyardLevel??0)+1;
  assert.ok(base.upkeep>0);
  assert.equal(previewNationEconomy(s,id).upkeep,afterUnits+7);
  processTurnStartEconomy(s,id,()=>.5);
  assert.equal(p.lastSummary.upkeep,afterUnits+7);
});
function army(n){
  const s=setup(),seed=Object.values(s.units).find(u=>u.typeId==='line_infantry');
  s.units={};
  for(let i=0;i<n;i++)s.units[i]={...seed,id:String(i),nationId:id,coord:{q:i,r:0},generalId:null};
  return s;
}
test('V12 iki topçu için dört ön hat yeterli, savaşta 18 kare dahil, kuyruk hedefe sayılır',()=>{
  for(const [distance,queued] of [[18,0],[19,0],[18,1]]){
    const s=army(4);
    getRelation(s,id,'france').atWar=true;
    for(const c of Object.values(s.cities))if(c.nationId==='france')c.coord={q:0,r:0};
    const f=Object.values(s.facilities).find(f=>f.nationId===id);
    f.coord={q:distance,r:0};
    s.units.gun={...s.units[0],id:'gun',typeId:'light_artillery'};
    if(queued)s.facilities.busy={...f,id:'busy',queue:[{unitTypeId:'light_artillery'}]};
    const orders=[];
    runEconomyAI(s,id,callbacks({queueArtillery:k=>{orders.push(k);return true}}));
    assert.deepEqual(orders,distance===18&&!queued?[f.id]:[]);
  }
});
test('V12 idari tavan, açlık ve bekleyen siparişler üretimi sınırlar',()=>{
  assert.equal(emergencyLandLimit(45,3),46);
  for(const mode of ['free','full','hungry','pending','autumn']){
    const s=army(1),cities=Object.values(s.cities).filter(c=>c.nationId===id);
    const cap=Math.max(6,Math.round(cities.length*2.2));
    if(mode==='full')for(let i=1;i<cap;i++)s.units[i]={...s.units[0],id:String(i)};
    if(mode==='hungry')s.nations[id].hunger=10;
    if(mode==='pending'){
      s.season='winter';
      const net=computeNationFoodReport(s,id).netFood;
      s.nations[id].foodPacts=[{partnerId:'spain',direction:'export',amountPerTurn:net-2,turnsRemaining:8}];
      cities[0].navalQueue=[{unitTypeId:'frigate'}];
      assert.equal(computeNationFoodReport(s,id).netFood,activeUnitFood(UNIT_TYPES.frigate,id));
    }
    if(mode==='autumn'){
      s.season='autumn';
      const {winterProduction,consumption}=computeNationFoodReport(s,id);
      s.nations[id].foodPacts=[{partnerId:'spain',direction:'export',amountPerTurn:winterProduction-consumption,turnsRemaining:8}];
      assert.ok(computeNationFoodReport(s,id).netFood>2);
    }
    let total=0;
    runEconomyAI(s,id,callbacks({recruitUnit:()=>{total++;return true}}));
    assert.equal(total>0,mode==='free',mode);
  }
});
test('V12 tek cephede üstün taraf çağırmaz, iki cephede çağırabilir. Uzak saldırı cezası Britanya için yok',()=>{
  const s=army(0),caller='austria',enemy='russia';
  const war=getRelation(s,caller,enemy);
  Object.assign(war,{atWar:true,warJoinKind:'primary',warInitiatorId:caller});
  for(const ally of ['spain','britain']){
    const rel=getRelation(s,caller,ally);
    rel.allied=true;
    Object.assign(s.nations[ally],{warSupport:100,gold:800,manpower:800});
    addThreatToward(s,ally,enemy,100);
    const score=()=>evaluateCallToArms(s,caller,ally,enemy).score;
    const attack=score();
    war.warInitiatorId=enemy;
    assert.equal(score()-attack,ally==='britain'?50:85);
    war.warInitiatorId=caller;
  }
  assert.ok(selectAllyCall(s,caller));
  const u=Object.values(setup().units).find(u=>u.typeId==='line_infantry');
  for(let i=0;i<80;i++)s.units[i]={...u,nationId:caller,id:String(i)};
  assert.ok(getNationPower(s,caller)>1.3*getNationPower(s,enemy));
  assert.equal(selectAllyCall(s,caller),undefined);
  Object.assign(getRelation(s,caller,'france'),{atWar:true,warJoinKind:'ally'});
  assert.equal(selectAllyCall(s,caller)?.enemy,enemy);
});
test('V12 Prusya alt çağ seçenekleri varken Çağ III dallarını seçerek IV’e geçer',()=>{
  const s=setup(),p=s.nations[id];
  p.era=3;
  p.unlockedTechs=Object.values(TECHNOLOGIES).filter(t=>!t.nationId&&t.era<3).map(t=>t.id);
  p.lastSummary={...previewNationEconomy(s,id),scienceIncome:100};
  const required=getEraProgressInfo(s,id,4).required;
  for(let i=0;i<required;i++){
    pickAndStartResearch(s,id,true,true,false,{researchTech:key=>startTechResearch(s,id,key)});
    assert.equal(TECHNOLOGIES[p.activeResearch.techId].era,3);
    for(let j=0;j<100&&p.activeResearch;j++)processTurnTech(s,id);
    assert.equal(p.activeResearch,null);
    if(i===1)assert.ok(getEraProgressInfo(s,id,4).branches>=2);
  }
  assert.ok(getEraProgressInfo(s,id,4).unlocked);
  assert.equal(p.era,4);
});
