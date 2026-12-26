import {GameEngine} from '../dist/core/engine.js';
import {createGrandEuropeScenario} from '../dist/data/scenarios/grandEurope.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';

let seed=1;
Math.random=()=>{
  let x=seed+=0x6D2B79F5;
  x=Math.imul(x^(x>>>15),x|1);
  x^=x+Math.imul(x^(x>>>7),x|61);
  return ((x^(x>>>14))>>>0)/4294967296;
};
const game=new GameEngine(createGrandEuropeScenario('ottoman')),s=game.state;
const summary=[],decisions=[];
for(let i=0;i<19&&!s.winnerNationId;i++){
  const turn=s.turn,event=s.activeEvent?.id,offer=s.pendingOffer?.kind,crisis=s.pendingCrisis?.id;
  if(event) assert.ok(game.resolveEvent(s.activeEvent.choices[0].id));
  if(offer) game.respondToOffer(false);
  if(crisis) assert.ok(game.respondCrisis(crisis,'reject'));
  s.decisionLog=[];
  game.endTurn();
  game.drainVisualEvents();
  assert.ok(s.turn>turn||s.winnerNationId);
  decisions.push(...s.decisionLog);
  summary.push({turn,event,offer,crisis,decisions:s.decisionLog.length,units:Object.keys(s.units).length,belgrade:s.cities.belgrade?.nationId,sofia:s.cities.sofia?.nationId});
}
fs.mkdirSync('output',{recursive:true});
fs.writeFileSync('output/weekly-replay.json',JSON.stringify({summary,decisions},null,2));
console.log(summary.length,decisions.length,summary.at(-1));
