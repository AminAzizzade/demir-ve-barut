import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGrandEuropeScenario} from '../dist/data/scenarios/grandEurope.js';
import {NATIONS} from '../dist/data/nations.js';
import {UNIT_TYPES} from '../dist/data/units.js';
import {getRelation,declareWarBetween,callAllyToWar,declineAllyCall,evaluateCallToArms,
  toggleTradePactBetween,evaluateDiplomaticProposal,tradeBlockReason,refreshEuropeanCoalition,
  addThreatToward,sharesLandBorder,getContinentalHegemon} from '../dist/core/systems/diplomacy.js';
import {selectAllyCall} from '../dist/core/systems/diplomacyAI.js';
import {tradePactIncome,previewNationEconomy,processTurnStartEconomy} from '../dist/core/systems/economy.js';
import {runEconomyAI} from '../dist/core/systems/economyAI.js';
import {computeNationFoodReport,getUnitFoodUpkeep} from '../dist/core/systems/food.js';

function setup(){
  const s=createGrandEuropeScenario('austria','normal');
  for(const n of Object.values(s.nations))n.overlordId=null;
  for(const r of Object.values(s.relations))Object.assign(r,{atWar:false,allied:false,tradePact:false,
    trust:90,score:70,warTurns:0,nonAggressionTurns:0,truceTurns:0,threatAB:0,threatBA:0});
  return s;
}
test('V11 müttefik, hami ve vasal savaşa girince iki yönde ambargo ve tek günlük kaydı',()=>{
  for(const kind of ['ally','lord','vassal']){
    const s=setup(),pact=getRelation(s,'prussia','spain');
    if(kind==='ally')getRelation(s,'prussia','austria').allied=true;
    if(kind==='lord')s.nations.prussia.overlordId='austria';
    if(kind==='vassal')s.nations.austria.overlordId='prussia';
    pact.tradePact=true;
    assert.equal(tradePactIncome(s,'prussia'),22);
    assert.ok(declareWarBetween(s,'austria','spain').ok);
    assert.equal(pact.tradePact,false);
    assert.equal(getRelation(s,'prussia','spain').atWar,false);
    assert.equal(tradePactIncome(s,'prussia'),0);
    assert.equal(tradeBlockReason(s,'prussia','spain'),'Müttefikiniz bu devletle savaşta');
    assert.equal(toggleTradePactBetween(s,'prussia','spain').ok,false);
    assert.equal(evaluateDiplomaticProposal(s,'spain','prussia','trade').accepted,false);
    assert.equal(s.logs.filter(l=>l.includes('Ticaret Ambargosu')).length,1);
    getRelation(s,'austria','spain').atWar=false;
    assert.equal(tradeBlockReason(s,'spain','prussia'),'');
  }
});
test('V11 savaş sayısı ne olursa olsun ticaret toplamı %20 azalır, önizleme ve tahsilat eşleşir',()=>{
  const s=setup(),id='austria';
  for(const n of ['spain','sweden'])getRelation(s,id,n).tradePact=true;
  assert.equal(tradePactIncome(s,id),39);
  for(const n of ['russia','france']){
    getRelation(s,id,n).atWar=true;
    assert.equal(tradePactIncome(s,id),Math.round(39*.8));
    assert.equal(tradePactIncome(s,'spain'),22);
    const without=structuredClone(s);
    for(const r of Object.values(without.relations))r.tradePact=false;
    const withTrade=structuredClone(s);
    assert.equal(previewNationEconomy(s,id).goldIncome-previewNationEconomy(without,id).goldIncome,31);
    for(const state of [withTrade,without])processTurnStartEconomy(state,id,()=>0.5);
    assert.equal(withTrade.nations[id].lastSummary.goldIncome-without.nations[id].lastSummary.goldIncome,31);
  }
});
function callState(){
  const s=setup();
  s.units={};
  getRelation(s,'austria','spain').allied=true;
  Object.assign(getRelation(s,'austria','russia'),{atWar:true,warInitiatorId:'austria',warJoinKind:'primary'});
  Object.assign(s.nations.spain,{warSupport:100,gold:800,manpower:800});
  addThreatToward(s,'spain','russia',100);
  return s;
}
const reaction=s=>evaluateCallToArms(s,'austria','spain','russia');
test('V11 erişimsiz saldırıda -45, AI gereksiz çağrı yapmaz',()=>{
  const s=callState();
  assert.equal(sharesLandBorder(s,'spain','russia'),false);
  const first=reaction(s);
  assert.ok(first.accepted);
  assert.equal(selectAllyCall(s,'austria').ally,'spain');
  for(const c of Object.values(s.cities))if(c.nationId==='spain')c.isPort=false;
  assert.equal(first.score-reaction(s).score,45);
  assert.equal(reaction(s).accepted,false);
  assert.equal(selectAllyCall(s,'austria'),undefined);
  assert.equal(getRelation(s,'austria','spain').trust,90);
});
test('V11 savaş yükü, iflas, hasarlı sur ve iki cephede kritik savunma',()=>{
  const s=callState(),base=reaction(s).score;
  s.nations.spain.bankruptcyTurns=1;
  assert.equal(reaction(s).score,base-35);
  s.nations.spain.bankruptcyTurns=0;
  Object.assign(s.cities.madrid,{fortHp:10,fortMaxHp:40});
  assert.equal(reaction(s).score,base-35);
  s.cities.madrid.fortHp=40;
  getRelation(s,'spain','france').atWar=true;
  assert.equal(reaction(s).score,base-30);
  getRelation(s,'spain','prussia').atWar=true;
  assert.equal(reaction(s).score,base-60);
  assert.equal(reaction(s).accepted,false);
  assert.equal(selectAllyCall(s,'austria'),undefined);
  getRelation(s,'austria','russia').warInitiatorId='russia';
  assert.equal(reaction(s).accepted,true);
  getRelation(s,'austria','spain').trust=80;
  assert.equal(reaction(s).accepted,false);
});
test('V11 ret ilişkiyi ve güveni azaltır, savunmada kesin, saldırıda koşullu kopuş',()=>{
  const s=callState(),rel=getRelation(s,'austria','spain');
  for(const roll of [0.44,0.45]){
    Object.assign(rel,{allied:true,trust:95,score:80});
    declineAllyCall(s,'austria','spain',false,()=>roll);
    assert.equal(rel.allied,roll>=.45);
    assert.equal(rel.trust,70);assert.equal(rel.score,50);
  }
  rel.trust=60;
  declineAllyCall(s,'austria','spain',false,()=>.99);
  assert.equal(rel.allied,false);
  rel.allied=true;rel.trust=20;
  getRelation(s,'austria','russia').warInitiatorId='russia';
  getRelation(s,'spain','france').atWar=true;
  getRelation(s,'spain','prussia').atWar=true;
  const result=callAllyToWar(s,'austria','spain','russia');
  assert.equal(result.joined,false);assert.match(result.log,/ittifakı bozdu/);
  assert.equal(rel.allied,false);
});
test('V11 Fransa on iki kara birliği, benzersiz konumlar, doktrin ve %25 iaşe indirimi',()=>{
  const s=createGrandEuropeScenario('france'),u=Object.values(s.units).filter(u=>u.nationId==='france');
  const land=u.filter(v=>UNIT_TYPES[v.typeId].unitClass!=='naval');
  assert.equal(land.length,12);
  assert.equal(new Set(land.map(v=>JSON.stringify(v.coord))).size,12);
  for(const k of ['brest','paris','strasbourg'])assert.ok(land.some(v=>v.coord.q===s.cities[k].coord.q&&v.coord.r===s.cities[k].coord.r));
  assert.equal(NATIONS.france.infantryAttackBonus,.10);
  assert.equal(NATIONS.france.cavalryAttackBonus,.06);
  const raw=u.reduce((sum,v)=>sum+getUnitFoodUpkeep(UNIT_TYPES[v.typeId]),0);
  assert.equal(computeNationFoodReport(s,'france').consumption,raw*.75);
});
test('V11 koalisyon ilk üç tur korunur, sonra üyeler tekrar değerlendirilir',()=>{
  const s=setup();
  for(const id of ['france','austria'])addThreatToward(s,id,'spain',55);
  refreshEuropeanCoalition(s);
  const coalition=s.coalition;
  assert.equal(coalition.targetId,'spain');
  for(const id of ['france','austria'])addThreatToward(s,id,'spain',-55);
  for(const d of [0,0,1,2]){
    s.turn=coalition.formedTurn+d;refreshEuropeanCoalition(s);
    assert.equal(s.coalition,coalition);
  }
  s.turn++;refreshEuropeanCoalition(s);
  assert.equal(s.coalition,null);
});
test('V11 hegemon karşısında Britanya ve 20 AE sınır komşusu kalır',()=>{
  const s=setup(),id='prussia';
  for(const c of Object.values(s.cities))if(c.nationId===id)c.level=7;
  const seed=Object.values(s.units).find(u=>u.nationId===id);
  for(let i=0;i<250;i++)s.units['mass'+i]={...seed,id:'mass'+i};
  assert.equal(getContinentalHegemon(s),id);
  assert.ok(sharesLandBorder(s,'austria',id));
  addThreatToward(s,'austria',id,24);
  refreshEuropeanCoalition(s);
  assert.ok(s.coalition);
  s.turn+=3;
  addThreatToward(s,'austria',id,-4);
  refreshEuropeanCoalition(s);
  assert.deepEqual([...s.coalition.memberIds].sort(),['austria','britain']);
});
const callbacks=obj=>new Proxy(obj,{get:(o,k)=>o[k]??(()=>false)});
test('V11 iflasta dört karede üretim yok, üç karede veya hasarlı surda yalnız milis',()=>{
  for(const [d,damaged] of [[4,false],[3,false],[9,true]]){
    const s=setup(),id='prussia',orders=[];
    const c=s.cities.berlin;
    for(const t of Object.values(s.cities))if(t.nationId===id && t!==c)delete s.cities[t.id];
    if(damaged)Object.assign(c,{fortHp:10,fortMaxHp:40});
    const u=Object.values(s.units).find(v=>v.typeId==='line_infantry');
    s.units={enemy:{...u,id:'enemy',nationId:'france',coord:{q:c.coord.q+d,r:c.coord.r}}};
    Object.assign(s.nations[id],{bankruptcyTurns:1,gold:200,food:200,industry:200,manpower:400});
    getRelation(s,id,'france').atWar=true;
    runEconomyAI(s,id,callbacks({recruitUnit:(k,t)=>{orders.push([k,t]);return true}}));
    assert.deepEqual(orders,d>3&&!damaged?[]:[['berlin','militia']]);
  }
});
test('V11 barışta açık varsa fazla birlikler derhal yedeğe alınır',()=>{
  const s=setup(),id='prussia',orders=[];
  const u=Object.values(s.units).find(v=>v.typeId==='line_infantry');
  for(let i=0;i<55;i++)s.units['extra'+i]={...u,id:'extra'+i,nationId:id,generalId:null};
  const fac=Object.values(s.facilities).find(f=>f.nationId===id);
  for(let i=0;i<25;i++)s.facilities['cost'+i]={...fac,id:'cost'+i,level:4};
  assert.ok(previewNationEconomy(s,id).netGold<0);
  runEconomyAI(s,id,callbacks({moveUnitToReserve:k=>{orders.push(k);delete s.units[k];return true},recruitUnit:()=>assert.fail('Açıkta üretim')}));
  assert.ok(orders.length>0);
});
