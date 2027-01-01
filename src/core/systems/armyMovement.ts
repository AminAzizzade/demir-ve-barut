import type {GameState,CommandedArmy,HexCoord,Unit} from '../types.js';
import {hexDistance,hexKey} from '../hex/coords.js';
import {getReachablePaths,getUnitAt,legalStep} from '../hex/pathfinding.js';
import {armyOf} from './armyCommand.js';
import {inContact} from './contact.js';
import {UNIT_TYPES} from '../../data/units.js';

export function marchTarget(s:GameState,u:Unit){
  const army=armyOf(s,u.id);
  return army?.commanderUnitId===u.id ? army.targetCoord : u.autoMarchTarget;
}

export function planMarch(s:GameState,a:CommandedArmy,goal:HexCoord,followersOnly=false){
  const c=a.commanderUnitId&&s.units[a.commanderUnitId];
  const orders:{id:string;to:HexCoord;path:HexCoord[];cost:number}[]=[];
  if(!c||!c.generalId||c.nationId!==s.activeNationId||a.controlMode==='hold'||a.controlMode==='manual') return orders;
  const reserve=new Set<string>();
  const unitIds=followersOnly?a.memberUnitIds:[c.id,...a.memberUnitIds];
  for(const id of unitIds){
    const u=s.units[id];
    if(!u||(id!==c.id&&(u.independentOrders||u.autoMarchTarget||u.manualOverrideTurn===s.turn))||u.upgradingTo||u.routedTurns||u.mpLeft<=0)continue;
    // Komutanını izleyen birlik, oyuncu istemeden temastan ayrılıp bedel ödemez
    if(followersOnly && inContact(s,u))continue;
    const role=UNIT_TYPES[u.typeId].unitClass;
    const anchor=orders.find(o=>o.id===c.id)?.to??c.coord;
    const score=(p:HexCoord)=>{
      const d=hexDistance(p,goal),gap=hexDistance(p,anchor);
      if(id===c.id)return d*10;
      const back=role==='artillery'||role==='depot';
      const spacing=a.formation==='march'?1:a.formation==='offensive'&&role==='cavalry'?3:back?2:1;
      const distance=a.formation==='siege'&&role==='artillery'?Math.abs(d-UNIT_TYPES[u.typeId].range):d;
      const weight=a.movementMode==='independent'?0:a.formation==='defensive'||a.movementMode==='together'?12:5;
      return distance*4+Math.abs(gap-spacing)*weight+(back&&d<hexDistance(anchor,goal)?12:0);
    };
    let best=score(u.coord),choice:typeof orders[number]|undefined;
    for(const [key,node] of getReachablePaths(s,u)){
      const p=s.tiles[key].coord;
      if(reserve.has(key)||getUnitAt(s,p)) continue;
      if(node.path.slice(1).some(step=>!legalStep(s,u,step))) continue;
      const value=score(p)+node.cost*.01;
      if(value<best){best=value;choice={id,to:p,path:node.path,cost:node.cost};}
    }
    if(choice){reserve.add(hexKey(choice.to));orders.push(choice);}
  }
  if(!followersOnly && a.movementMode==='together'){
    const lead=orders.find(o=>o.id===c.id);
    if(lead && a.memberUnitIds.some(id=>{
      const u=s.units[id];return u && !u.independentOrders && !u.autoMarchTarget && u.manualOverrideTurn!==s.turn && u.mpLeft>0 && !u.upgradingTo && !u.routedTurns &&
        hexDistance(orders.find(o=>o.id===id)?.to??u.coord,lead.to)>2;
    })) return orders.filter(o=>o.id!==c.id);
  }
  return orders;
}
