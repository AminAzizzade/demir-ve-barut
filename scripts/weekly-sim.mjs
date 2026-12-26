import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
if(isMainThread){
  const versions=process.argv.slice(2);
  if(!versions.length) versions.push('dist');
  const queue=Array.from({length:Number(process.env.SEEDS??30)},(_,i)=>versions.map((root,index)=>({root,seed:i+1,index}))).flat();
  const results=[];
  fs.mkdirSync('output',{recursive:true});
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
      const job=queue.shift();
      const result=await new Promise((resolve,reject)=>{
        const thread=new Worker(new URL(import.meta.url),{workerData:job});
        thread.once('message',resolve);thread.once('error',reject);
      });
      results.push(result);
      console.log(results.length,result.seed,result.version,result.turns);
      fs.writeFileSync(process.env.SIM_OUTPUT??'output/weekly-sim.json',JSON.stringify(results,null,2));
    }
  }));
}else{
  const {root,seed,index}=workerData;
  let value=seed;
  Math.random=()=>((value=Math.imul(value,1664525)+1013904223>>>0)/4294967296);
  const load=file=>import(pathToFileURL(root+'/'+file+'.js'));
  const {GameEngine}=await load('core/engine'),{createGrandEuropeScenario}=await load('data/scenarios/grandEurope');
  const {hexDistance,hexKey}=await load('core/hex/coords');
  const {areAtWar}=await load('core/systems/diplomacy');
  const {UNIT_TYPES}=await load('data/units');
  const player=['ottoman','austria','france','prussia'][(seed-1)%4];
  const game=new GameEngine(createGrandEuropeScenario(player)),s=game.state;
  const r={version:index,seed,player,turns:0,battles:0,failedMoves:0,generalMoves:0,exposed:0,ms:[],winner:null};
  const {getReachableHexes}=await load('core/hex/pathfinding');
  const {getRelation}=await load('core/systems/diplomacy');
  const {frontReadiness}=await import('../dist/core/systems/frontManager.js');
  const initial=Object.values(s.relations).filter(v=>v.atWar);
  Object.assign(r,{initial:initial.length,forced:0,wars:[],durations:[]});
  const known=new Set(initial),movedLeaders=new Set(),actions=[];
  const originalEnd=game.endTurn.bind(game);
  let lastTime=0;
  game.endTurn=(...args)=>{
    const nation=s.activeNationId;
    if(nation!==player){
      r.durations.push(+(performance.now()-lastTime).toFixed(2));
      for(const rel of Object.values(s.relations)){
        if(!rel.atWar){known.delete(rel);continue;}
        if(known.has(rel))continue;
        known.add(rel);
        const attacker=rel.warInitiatorId;
        if(!['primary','ultimatum'].includes(rel.warJoinKind)||!attacker){r.forced++;continue;}
        const enemy=rel.nationA===attacker?rel.nationB:rel.nationA;
        r.wars.push({attacker,enemy,start:s.turn,observed:0,contact:false,readyAtDeclaration:rel.readyAtDeclaration,ready:frontReadiness(s,attacker,enemy).ready});
      }
      for(const w of r.wars)if(w.attacker===nation&&w.observed<3&&getRelation(s,nation,w.enemy)?.atWar){
        w.observed++;
        if(actions.includes(w.enemy))w.contact=true;
      }
      const units=Object.values(s.units).filter(v=>!v.routedTurns&&!v.upgradingTo&&UNIT_TYPES[v.typeId].attack>0);
      for(const key of movedLeaders){
        const u=s.units[key];if(!u||s.tiles[hexKey(u.coord)].cityId)continue;
        if(units.some(v=>v!==u&&(v.nationId===nation||getRelation(s,nation,v.nationId)?.allied)&&hexDistance(v.coord,u.coord)<=2))continue;
        const threats=units.filter(v=>areAtWar(s,nation,v.nationId)&&hexDistance(v.coord,u.coord)<=v.maxMp+UNIT_TYPES[v.typeId].range);
        if(threats.length<2)continue;
        let hits=0;
        for(const v of threats){
          const range=UNIT_TYPES[v.typeId].range;
          if(hexDistance(v.coord,u.coord)<=range || [...getReachableHexes(s,{...v,mpLeft:v.maxMp}).keys()].some(k=>hexDistance(s.tiles[k].coord,u.coord)<=range))hits++;
        }
        if(hits>=2)r.exposed++;
      }
    }
    actions.length=0;movedLeaders.clear();lastTime=performance.now();
    return originalEnd(...args);
  };
  const attack=game.attackUnit.bind(game),move=game.moveUnit.bind(game);
  game.attackUnit=(...args)=>{const enemy=s.units[args[1]]?.nationId;const result=attack(...args);if(result){actions.push(enemy);r.battles++;}return result;};
  game.moveUnit=(...args)=>{
    const owner=s.cities[s.tiles[hexKey(args[1])]?.cityId]?.nationId;
    const moved=move(...args),u=s.units[args[0]];
    if(!moved)r.failedMoves++;
    if(moved&&owner&&owner!==u?.nationId)actions.push(owner);
    if(moved&&u?.generalId){r.generalMoves++;movedLeaders.add(u.id);}
    return moved;
  };
  while(r.turns<50&&!s.winnerNationId){
    s.activeEvent=null;s.pendingOffer=null;
    if(s.pendingCrisis) game.respondCrisis(s.pendingCrisis.id,'reject');
    const turn=s.turn,start=performance.now();
    game.endTurn();
    r.ms.push(Math.round(performance.now()-start));
    if(s.turn===turn&&!s.winnerNationId)break;
    game.drainVisualEvents();
    r.turns++;
  }
  r.winner=s.winnerNationId??null;parentPort.postMessage(r);
}
