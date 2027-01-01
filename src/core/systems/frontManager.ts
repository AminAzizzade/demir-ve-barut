import type {GameState,Unit,CommandedArmy,ArmyFront} from '../types.js';
import {hexDistance} from '../hex/coords.js';
import {UNIT_TYPES} from '../../data/units.js';
import {ready,domain,armyOf} from './armyCommand.js';
import {areAtWar} from './diplomacy.js';

export function frontReadiness(s:GameState,nation:string,enemy:string,objective?:string){
  const cities=Object.values(s.cities).filter(c=>c.nationId===enemy && (!objective||c.id===objective));
  const force=Object.values(s.units).filter(u=>u.nationId===nation && domain(u)==='land' && !u.isHomelandMilitia && UNIT_TYPES[u.typeId].unitClass!=='depot');
  const nearby=force.filter(u=>ready(u)&&cities.some(c=>hexDistance(u.coord,c.coord)<=6));
  const required=Math.min(4,Math.max(2,Math.ceil(force.length*.25)));
  return {nearby:nearby.length,required,ready:nearby.length>=required && (s.nations[nation].hunger??0)<75};
}
// One assignment per army. Persist the objective until capture, peace or six stalled turns.
export function assignFronts(s:GameState,nation:string,armies:CommandedArmy[]){
  const fronts=s.fronts??={};
  const stalled=new Map<string,string>();
  for(const front of Object.values(fronts)){
    if(front.nationId!==nation)continue;
    const target=s.cities[front.targetCityId];
    const assigned=armies.filter(a=>a.frontId===front.id);
    const valid=target?.nationId===front.enemyId && areAtWar(s,nation,front.enemyId);
    if(valid && assigned.length){
      const distance=Math.min(...assigned.map(a=>hexDistance(s.units[a.commanderUnitId!].coord,target.coord)));
      if(distance<front.bestDistance){
        front.bestDistance=distance;
        front.lastProgressTurn=s.turn;
      }
      if(s.turn-front.lastProgressTurn<6){
        front.armyIds=assigned.map(a=>a.id);
        continue;
      }
      for(const a of assigned)stalled.set(a.id,target.id);
    }
    delete fronts[front.id];
  }
  for(const a of armies){
    const c=s.units[a.commanderUnitId!];
    let front:ArmyFront|undefined=a.frontId && !stalled.has(a.id)?fronts[a.frontId]:undefined;
    if(!front){
      const objective=objectiveFor(s,c,stalled.get(a.id));
      if(objective){
        const id=nation+'_'+objective.id;
        front=fronts[id]??={id,nationId:nation,enemyId:objective.nationId,targetCityId:objective.id,
          armyIds:[],bestDistance:hexDistance(c.coord,objective.coord),lastProgressTurn:s.turn};
        const distance=hexDistance(c.coord,objective.coord);
        if(distance<front.bestDistance){
          front.bestDistance=distance;
          front.lastProgressTurn=s.turn;
        }
        front.armyIds.push(a.id);
      }
    }
    if(stalled.has(a.id)){
      s.decisionLog?.push({turn:s.turn,nationId:nation,army:a.id,front:front?.id,action:'reassign',
        previous:stalled.get(a.id),target:front?.targetCityId,reason:'6 turns without progress'});
      if(s.decisionLog && s.decisionLog.length>1000)s.decisionLog.shift();
    }
    a.frontId=front?.id??null;
    a.targetCityId=front?.targetCityId??null;
    a.targetCoord=front?s.cities[front.targetCityId].coord:null;
    a.formation=c.hp<c.maxHp*.4?'defensive':front?'siege':'march';
  }
}
export function objectiveFor(s:GameState,u:Unit,avoid?:string){
  const n=s.nations[u.nationId], goal=n.currentPlan?.targetId;
  const score=(c:typeof s.cities[string])=>hexDistance(u.coord,c.coord)-(c.nationId===goal?5:0)
    +(c.id===avoid?1000:0)
    +(Object.values(s.fronts??{}).some(f=>f.nationId===u.nationId&&f.enemyId===c.nationId)?6:0)
    -(n.ambitions?.some(a=>!a.completed&&a.targetCityIds.includes(c.id))?3:0);
  return Object.values(s.cities).filter(c=>areAtWar(s,u.nationId,c.nationId)).sort((a,b)=>score(a)-score(b))[0];
}
/** Birliğin gidebileceği her kareye ordusu açısından puan veren işlev. Kareye bağlı olmayan kısım bir kez hesaplanır. */
export function supportScorer(s:GameState,u:Unit,enemies:Unit[]):(p:Unit['coord'])=>number{
  const army=armyOf(s,u.id);
  const c=army?.commanderUnitId && s.units[army.commanderUnitId];
  if(!army || !c) return ()=>0;
  const obj=army.targetCityId && s.cities[army.targetCityId];
  const progress=(p:Unit['coord'])=>obj ? (hexDistance(u.coord,obj.coord)-hexDistance(p,obj.coord))*9 : 0;
  if(u.id!==c.id){
    const shield=c.hp<c.maxHp*.4 && UNIT_TYPES[u.typeId].unitClass==='infantry';
    return p=>{
      const gap=hexDistance(c.coord,p);
      return progress(p)-Math.max(0,gap-2)*9+(shield && gap===1?45:0);
    };
  }
  const dangerous=enemies.filter(v=>!v.routedTurns && !v.upgradingTo && UNIT_TYPES[v.typeId].attack>0);
  const friends=Object.values(s.units).filter(v=>v.id!==u.id && v.nationId===u.nationId && ready(v));
  // A healthy, escorted commander can close to contact. An isolated wounded one should disengage.
  const wounded=u.hp<u.maxHp*.5;
  return p=>{
    const threats=dangerous.filter(v=>hexDistance(v.coord,p)<=v.maxMp+UNIT_TYPES[v.typeId].range).length;
    const cover=friends.filter(v=>hexDistance(v.coord,p)<=2).length;
    const isolated=threats>=2 && !cover;
    const penalty=isolated ? (wounded?240:105)+20*(threats-2) : 0;
    return progress(p)-penalty-threats*(wounded?45:cover?2:6);
  };
}
export const supportScore=(s:GameState,u:Unit,p:Unit['coord'],enemies:Unit[])=>supportScorer(s,u,enemies)(p);
