import type {GameState,HexCoord,HexTile} from '../types.js';
import {hexDistance,hexKey} from '../hex/coords.js';
import {areAtWar} from './diplomacy.js';
export const forts=[
  {name:'Tabya',hp:100,def:40,gold:110,industry:20},
  {name:'Yıldız Kale',hp:150,def:55,gold:140,industry:30},
  {name:'Topçu Tabyası',hp:210,def:70,gold:180,industry:45},
  {name:'Çelik İstihkâm',hp:280,def:85,gold:240,industry:65}
];
export const redoubtDefense=(f:NonNullable<HexTile['redoubt']>)=>f.hp>0?forts[(f.level??1)-1].def:0;
export function improveFort(s:GameState,c:HexCoord){
  const f=s.tiles[hexKey(c)]?.redoubt,n=s.nations[s.activeNationId];
  if(!f || f.nationId!==s.activeNationId || f.level>=n.era || f.level>=4)return false;
  const next=forts[f.level];
  if(n.gold<next.gold || n.industry<next.industry)return false;
  n.gold-=next.gold;n.industry-=next.industry;
  f.level++;f.hp+=next.hp-f.maxHp;f.maxHp=next.hp;
  return true;
}
export function recoverForts(s:GameState,id:string){
  for(const t of Object.values(s.tiles)){
    const f=t.redoubt;
    if(f?.nationId!==id || f.hp>=f.maxHp)continue;
    if(!Object.values(s.units).some(u=>u.nationId!==id && hexDistance(u.coord,t.coord)<=1 && areAtWar(s,id,u.nationId)))
      f.hp=Math.min(f.maxHp,f.hp+8);
  }
}
