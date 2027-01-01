import { Unit } from '../core/types.js';
import { NATIONS as GAME_NATIONS } from '../data/nations.js';
import { drawNationalFlag as drawGameNationalFlag } from './mapSprites.js';

export interface UnitPoseState {
  chargeTurn?: number;
  phase: 'idle' | 'march' | 'attack';
  t: number;
  nowMs: number;
  seed: number;
  facing: 1 | -1;
  travelPx?: number;
  stride?: number;
  weight?: number;
  dirX?: number;
  dirY?: number;
}

export interface RegimentUnitMeta {
  id: string;
  name: string;
  group: number;
  tier: number;
  unitClass: string;
  isHeavy: boolean;
  isElite: boolean;
  owner?: string;
}

export interface RegimentPalette {
  id?: string;
  kind?: string;
  nation?: string;
  os?: boolean;
  fr?: boolean;
  uk?: boolean;
  eu?: boolean;
  continental?: boolean;
  regal?: boolean;
  home?: boolean;
  g?: number;
  t?: number;
  model?: string;
  fhat?: string;
  ukHat?: string;
  cap?: string;
  special?: boolean;
  mark?: string;
  band?: string;
  accent?: string;
  metal?: string;
  horse?: string;
  base?: string;
  sign?: string;
  coat: string;
  coatDark: string;
  trim: string;
  pants: string;
  plume: string;
  hat: string;
  hatStyle:
    | 'shako'
    | 'fez'
    | 'bicorne'
    | 'bearskin'
    | 'helm'
    | 'pickelhaube'
    | 'mitre'
    | 'tricorn'
    | 'bersaglieri'
    | 'papakha'
    | 'peasant';
  flag: string;
}

const pathCache = new Map<string, Path2D>();
function cachedPath(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

export function createRegiments() {
const armies: Record<string, string[]> = {
 ottoman:['Osmanlı','#c92632','Eyalet Piyadesi','Nizâm-ı Cedîd','Hassa Piyadesi','Saray Muhafızları'],
 france:['Fransa','#2246a4','Hat Piyadesi','Füzilyeler','Grenadyerler','Eski Muhafızlar'],
 britain:['Büyük Britanya','#ab1e32','Kırmızı Ceketliler','Hat Piyadesi','Ayak Muhafızları','Kraliyet Muhafızları'],
 prussia:['Prusya','#1c3148','Hat Piyadesi','Landwehr','Yivli Piyade','Prusya Muhafızları'],
 austria:['Avusturya','#cc921f','Hat Piyadesi','Sınır Piyadesi','Grenadyerler','Saray Muhafızları'],
 russia:['Rusya','#126446','Silahşorlar','Hat Piyadesi','Grenadyerler','Çarlık Muhafızları'],
 spain:['İspanya','#b52d25','Hat Piyadesi','Düzenli Piyade','Seçkin Piyade','Kralın Muhafızları'],
 sweden:['İsveç','#265796','Bölge Piyadesi','Hat Piyadesi','Kuzey Grenadyerleri','Karolen Muhafızları'],
 italy:['İtalya','#17704c','Hat Piyadesi','Düzenli Piyade','Bersaglieri','Saray Muhafızları'],
 rhine:['Ren Konfederasyonu','#4479af','Ren Piyadesi','Hat Piyadesi','Ren Grenadyerleri','Dükalık Muhafızları']
};
const UNIT_TYPES: Record<string, RegimentUnitMeta> = {};
  const NATIONS: Record<string, { color: string; accentColor?: string }> = Object.fromEntries(
    Object.entries(armies).map(([k, v]) => [k, { color: GAME_NATIONS[k]?.color ?? v[1], accentColor: GAME_NATIONS[k]?.accentColor }])
  );
  for (const [k, n] of Object.entries(GAME_NATIONS)) {
    if (!NATIONS[k]) NATIONS[k] = { color: n.color, accentColor: n.accentColor };
  }
const classes=['infantry','naval','cavalry','skirmisher','artillery','depot','infantry','cavalry','naval'];
const labels=['Hat piyadesi','Hafif filo','Hafif süvari','Avcı','Topçu','İkmal','Milis','Ağır süvari','Ağır filo','Ulusal özel'];
const groups=[
'line_infantry Hat Piyadesi|trained_infantry Eğitimli Piyade|rifled_infantry Yivli Piyade|guard_infantry Muhafız Piyadesi',
'corvette Korvet|frigate Fırkateyn|steam_frigate Buharlı Fırkateyn|armored_cruiser Zırhlı Kruvazör',
'light_cavalry Hafif Süvari|hussar Hussar|lancer Mızraklı Süvari|elite_cavalry Seçkin Süvari',
'skirmisher Avcı Eri|trained_marksman Eğitimli Nişancı|sharpshooter Keskin Nişancı|elite_jaeger Seçkin Avcı',
'light_artillery Hafif Sahra Topu|field_artillery Sahra Topçusu|rifled_artillery Yivli Topçu|steel_artillery Ağır Çelik Topçu',
'supply_wagon İkmal Arabası|supply_depot Sahra Deposu|advanced_logistics Gelişmiş Lojistik Birliği',
'militia Gönüllü Milis|trained_militia Eğitimli Milis|national_guard Ulusal Muhafız|homeland_militia Vatan Savunması Milisi',
'heavy_cavalry Ağır Süvari|armored_cavalry Zırhlı Süvari|cuirassier Cuirassier|imperial_cavalry İmparatorluk Süvarisi',
'ship_of_the_line Hat Gemisi|grand_ship_of_line Büyük Hat Gemisi|steam_battleship Buharlı Hat Gemisi|ironclad Zırhlı Savaş Gemisi'
].map((row,group)=>row.split('|').map((part,i)=>{
 const [id,...name]=part.split(' '),tier=id==='homeland_militia'?1:i+1;
 UNIT_TYPES[id]={id,name:name.join(' '),group,tier,unitClass:classes[group],isHeavy:group===7||group===8,isElite:tier===4};
 return id
}));
const national: Record<string, string[]> = {
ottoman:['03 ot_hassa_infantry Hassa Piyadesi','44 ot_imperial_artillery İmparatorluk Topçusu'],
france:['04 fr_old_guard Eski Muhafızlar','73 fr_guard_cavalry İmparatorluk Muhafız Süvarisi'],
britain:['03 uk_redcoats Redcoats (Kırmızı Ceketliler)','84 uk_royal_ironclad Kraliyet Zırhlısı'],
prussia:['02 pr_landwehr Landwehr Piyadesi','04 pr_prussian_guard Prusya Muhafızları'],
russia:['22 ru_cossack_cavalry Kazak Süvarisi','04 ru_imperial_grenadiers İmparatorluk Grenadyeleri'],
austria:['32 au_grenzer Grenzer Sınır Muhafızı','73 au_hungarian_hussars Macar Hussarları'],
spain:['03 sp_tercio_guard İspanyol Kraliyet Muhafızı'],
sweden:['03 sw_carolean_guard Karolean Muhafızları'],
rhine:['33 rh_bavarian_jaeger Bavyera Avcı Taburu'],
italy:['33 it_bersaglieri Bersaglieri Seçkin Avcıları']
};
for(const owner of Object.keys(national))national[owner]=national[owner].map(part=>{
 const [code,id,...name]=part.split(' '),group=+code[0],tier=+code[1];
 UNIT_TYPES[id]={...UNIT_TYPES[groups[group][tier-1]],id,name:name.join(' '),owner,isElite:true};
 return id
});
const dress: Record<string, [string, string, string, string]> = {
militia:['946b44','695039','e6c996','straw'],trained_militia:['48584e','343a35','efd4ab','cap'],national_guard:['254975','212d43','df3935','guard'],homeland_militia:['81342c','53302a','ffdfaa','wrap'],
ot_hassa_infantry:['a51d32','56182a','ffd36c','hassa'],fr_old_guard:['193257','101f39','e93529','fur'],fr_guard_cavalry:['173559','14233c','cd262a','helm'],uk_redcoats:['e02b29','9e181a','fff9da','guard'],pr_landwehr:['25405c','1a2a42','d94730','cap'],pr_prussian_guard:['132b48','132039','fff6d4','spike'],ru_cossack_cavalry:['383643','271c22','b32325','cossack'],ru_imperial_grenadiers:['10563e','11342e','c42b29','mitre'],au_grenzer:['934837','6e3426','4383b8','wrap'],au_hungarian_hussars:['15688a','18445e','e62f28','hussar'],sp_tercio_guard:['f9e8bd','a49168','c12329','bicorne'],sw_carolean_guard:['234ca5','0e2e62','ffd351','tri'],rh_bavarian_jaeger:['306343','1c5037','74c4fc','crest'],it_bersaglieri:['184139','124236','ef3e29','feather'],hussar:['256185','253b60','d53231','hussar']
};
const kits: Record<number, string[]> = {
0:['sarik a16536','fes c12f32','nizam 1d4366','divan 006153'],
2:['akinci 237267','cepken a42c3e','tug 167776','kartal 144c65'],
3:['av 865c38','orman 4c6937','pusucu 254f44','sahin 123933'],
4:['takke a55b37','topcu 2a5670','usta 274451','miralay 182d45'],
6:['koy 916746','talim 416c72','vatan 34496a','direnis 923625'],
7:['demir 624133','zirh 305063','sipahi 1d3548','saltanat 8e182e']
};
function outfit(p: RegimentPalette, id: string){
 const d=UNIT_TYPES[id],t=d.tier;
 p.os=true;p.g=d.group;p.t=t;
 if(!kits[d.group])return;
 let [hat,hue]=kits[d.group][id==='homeland_militia'?3:t-1].split(' ');
 if(id==='ot_hassa_infantry'){hat='hassa';hue='a31c30'}
 if(id==='ot_imperial_artillery'){hat='padisah';hue='861b2c'}
 p.model=hat;p.coat='#'+hue;p.coatDark=p.coat;p.trim=t>2?'#ffd16c':'#e8cf9c';p.plume='#c62c30';
 p.pants=d.group===3?'#473b2f':t===4?'#fff1d4':t===1?'#bca080':'#293a51';
}
function osBrush(c: CanvasRenderingContext2D, s: number, y: number, fn: (f: (path: string, fill: string | CanvasGradient, b?: string | false, w?: number) => void, l: (path: string, stroke: string, w?: number) => void, o: (x: number, y: number, r: number, color: string, h?: number) => void, g: string, w: string, r: string, k: string) => void){
 c.save();c.translate(0,y);c.scale(s,s);c.lineJoin='round';c.lineCap='round';
 const fill=(path: string, f: string | CanvasGradient, b: string | false = '#221f28', w = .34)=>{let q=cachedPath(path);c.fillStyle=f;c.fill(q);if(b){c.strokeStyle=b;c.lineWidth=w;c.stroke(q)}};
 const l=(path: string, f: string, w = .55)=>{c.strokeStyle=f;c.lineWidth=w;c.stroke(cachedPath(path))};
 const dot=(x: number, y: number, r: number, f: string, h = r)=>detail(c,f,x,y,r,h);
 fn(fill,l,dot,'#ffd36a','#fff1cf','#b82231','#192334');c.restore()
}
function hilal(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string){
 c.save();c.translate(x,y);c.scale(r,r);c.fillStyle=color;c.fill(cachedPath('M.67 -.74A1 1 0 1 0 .67 .74A.82 .82 0 1 1 .67 -.74'));c.restore()
}
function osHead(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, chief: boolean){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const h=p.model??"",t=p.t??1,steel=relief(c,-3,6,t>2?'#b7c9cc':'#64788b'),cap=relief(c,-3,6,p.coat);
 const feather=(col: string, d = 0)=>{c.save();c.translate(0,d);f('M0 -3Q-2 -11 -8 -9Q-4 -12 0 -8L1 -4Z',col);l('M0 -4Q-3 -10 -7 -9',w,.3);c.restore()};
 const wrap=(color: string)=>{f('M-3.6 -1Q-5 -4 -2 -4.3L3 -3.4Q5 -1 2 -1Z',color);l('M-3 -1.7L2.7 -3.4','#8c6649',.45)};
 const fez=(color: string)=>{f('M-3 -1L-2.3 -6.6Q0 -7.6 2.6 -6.4L3 -1Z',color);l('M0 -6.6Q-4 -7 -3.6 -3',k,.93)};
 if(p.g===7||h==='miralay'){
 f('M-3 -2L-4 2L-2.2 3L-1 -2Z',steel);
 if(t===1)f('M-3.5 -1Q-3 -8 0 -6Q3 -6 3.5 -1Z',steel);
 else f('M-3.8 -1Q-3 -6 0 -9Q3 -6 3.5 -1Z',steel);
 l('M-3.6 -1.5L3.8 -1.7M1 -2V.5',t>=3?g:w,.68);
 if(t>=2)l('M-2 -2L0 -7L2 -2',t===2?k:g,.48);
 if(t===3){wrap('#a72430');o(0,-9,.72,g)}
 if(t===4){feather(r,-1);feather(w,1);l('M-3 -3L0 -4L3 -3',g,1);o(1,-3,1,g);o(1,-3,.52,'#00a39b')}
 }else if(p.g===3){
 if(t<3){f('M-5 -1Q-3 -1 -3 -4Q0 -7 3 -4L4 -1Z',cap);l('M-4 -1.6L4 -1.6',t===1?'#edc080':'#abc272',.84);if(t===2)l('M-2 -3Q-6 -9 -7 -5','#8da654',1.45)}
 else{f('M-5 2Q-5 -6 -2 -7Q2 -7 4 -2Q-1 -4 -1 2Z',cap);l('M-2 2Q-3 -5 3 -2',t===4?g:'#8ba999');if(t===4){feather('#13232a',1);feather('#398875',3);o(-2,-3,.86,g)}}
 }else if(h==='divan'||h==='sarik'||h==='nizam')ottomanDress(c,1,0,t,chief,true,0);
 else if(h==='fes')fez('#ba2627');
 else if(h==='hassa'||h==='padisah'){
 f('M-3 -1L-4 -7Q-6 -10 -7 -4L-8 -7Q-7 -13 -2 -10L3 -9V-1Z',h==='hassa'?w:r);
 f('M-3 -1L-3 -4L0 -6L3 -4V-1Z',h==='hassa'?r:k);l('M-3 -2H3',g,1);
 hilal(c,0,-3.8,1.1,g);o(0,-10,.7,g);if(h==='padisah')feather(w,-1)
 }else if(h==='akinci'||h==='cepken'||h==='tug'||h==='kartal'){
 if(t===1){f('M-4 -1L-3 -5L0 -7L3 -3V-1Z','#5b3625');wrap(w)}
 if(t===2){fez(r);wrap(k);l('M-2 -4Q-6 -9 -7 -6',g,1.3)}
 if(t===3){f('M-3 -1L-3 -6L-5 -8H4L3 -6V-1Z',cap);l('M-4 -7H3',g,1);wrap(w)}
 if(t===4){fez(k);wrap('#f1d5a2');feather(r);feather(w,2);o(0,-4,1,g)}
 }else if(h==='vatan'||h==='usta'||h==='topcu'){
 fez(h==='vatan'?r:k);wrap(h==='topcu'?r:h==='usta'?'#cd872d':w);hilal(c,0,-5,1,g);
 if(h==='usta')l('M-3 -4Q-6 -8 -6 -3',r,1.5)
 }else{
 o(0,-2.8,3,h==='talim'?k:h==='takke'?r:'#60392b',h==='takke'?1.6:2.2);
 wrap(h==='direnis'?r:h==='talim'?p.coat:w);
 if(h==='direnis'||h==='koy')l('M-3 -2Q-3 2 -5 3',h==='direnis'?r:w,1.6);
 if(h==='talim')o(1,-2,.7,g)
 }
 });return true
}
function osBody(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, wind: number){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const t=p.t??1,h=p.model??"";
 if(p.g===6){
 l('M-3 -8L2 -2','#54342a',1.4);l('M-3 -1.3H3',t===2?w:r,1.8);
 if(h==='direnis'){f('M-4 -9L4 -8L-1 -6Z',r);l('M-3 -8L-7 -5',r,1.1)}
 if(t===3){l('M3 -8L-3 -2M-3 -8L3 -2',w,1.08);hilal(c,0,-5,1.1,g)}
 }else if(p.g===3){
 c.save();c.translate(-2,-8);c.rotate(wind);f('M0 0Q-4 1 -5 6L-7 '+(7+t)+'L-4 9L-2 10L0 8Z',p.coat,t===4?g:k);l('M-1 2L-4 8','#ffffff44');c.restore();
 l('M-3 -8L2 -2','#583122',1.8);
 for(let j=0;j<t+1;j++)l('M'+(-3+j)+' '+(-7+j)+'l1 -1',g,.7)
 }else if(p.g===4){
 f('M-2 -8L2 -8L3 0H-3Z',h==='padisah'?r:'#50322a');l('M-3 -1H3',g,1);
 if(t>1){l('M-2 -7L2 -3M2 -7L-2 -3',w,.58);o(0,-5,.84,g)}
 if(h==='padisah'){l('M-3 -8L-6 1L-3 0',r,2);hilal(c,0,-5,1.7,g)}
 }else if(h==='hassa'){
 f('M-3 -8L-6 2L-2 1L0 -2L3 1L4 -7Z','#971827',g,.54);
 for(let j=0;j<4;j++)l('M-2 '+(-7+j*1.3)+'h4',g,.58);l('M-3 -1H3',w,1.4);
 }
 })
}
function horseGear(c: CanvasRenderingContext2D, s: number, p: RegimentPalette){
 osBrush(c,s,0,(f,l,o,g,w,r,k)=>{
 let t=p.t??1,heavy=p.g===7;
 if(heavy){
 const plate=relief(c,-8,14,t===4?'#c48d39':t===3?'#92acb8':'#576575');
 f('M-8 -4L3 -4L4 1L-4 3L-8 1Z',t===1?'#66402c':plate);
 for(let i=0;i<t+1;i++)l('M'+(-7+i*2)+' -3l1 4',t>2?w:k,.45);
 if(t>=2){f('M4 -5L8 -4L10 0L8 2L5 0Z',plate);o(7,-2,1,t>2?g:w)}
 if(t===4){f('M-8 -4L1 -4L0 1L-4 4L-8 1Z',r,g,.7);hilal(c,-4,-.6,1.9,g);for(let j=-7;j<1;j+=2)o(j,2.7-Math.abs(j+4)*.4,.56,g)}
 }else{
 f('M-6 -4H2L1 0L-4 2L-6 -1Z',p.coat,t>1?g:k);
 if(t===2)l('M-6 -2L-4 1L0 -2',w);
 if(t===3)f('M-5 -3H-1L-3 1Z',w);
 if(t===4){hilal(c,-3,-1,1.74,g);l('M-7 -3L-10 1M-6 -3L-8 2',r,1)}
 }
 })
}
function seaKit(c: CanvasRenderingContext2D, p: RegimentPalette, w: number, deck: number, wind: number, heavy: boolean, transport: boolean){
 osBrush(c,1,0,(f,l,o,g,iv,r,k)=>{
 const t=p.t??1;
 if(!transport&&t<3){
 const x=heavy?-2:t===2?-1:-9,y=heavy?(t===2?-11:-9):-10;
 hilal(c,x,y,2.64,r);o(x+1.46,y,.51,r);
 if(heavy){l('M'+(-w+2)+' '+(deck-4)+'h7v3',g,.84);for(let i=0;i<4;i++)o(-w+1+i*1.6,deck-2,.59,iv)}
 }
 if(!transport&&t>=3){
 for(const x of heavy?[-6,1]:[-3]){
 l('M'+(x-1.8)+' -12h3.6',r,2.8);l('M'+(x-1.8)+' -11h3.6',iv,.53)}
 if(t===4){l('M'+(3-w)+' 5.9H'+(w-4),r,1.66);l('M'+(3-w)+' 6.8H'+(w-4),g,.34);
 if(heavy){f('M-28 -2V-6H-21V-2Z','#526573');l('M-28 -5L-33 -6',k,1.4);l('M-23 -7V-14',k,.66);l('M-23 -9H-27',g,.5)}}
 }
 const x=-w+2,top=deck-(transport?10:heavy?14:10);
 l('M'+x+' '+deck+'V'+top,'#452b27',.63);o(x,top,.56,g);
 c.save();c.translate(x,top+.5);c.rotate(wind*.054);
 f('M0 0L-10 .2L-9 3L-10 5.5H0Z',r);hilal(c,-4.5,2.65,1.9,iv);o(-3.2,2.65,.44,iv);c.restore();
 if(transport)for(let j=0;j<3;j++){o(-8+2.5*j,-4,1,'#d89a66');o(-8+2.5*j,-5,1.22,r,.84)}
 })
}

const frenchKits: Record<number, string[]> = {
0:['bicorne 365186','shako 254b90','cordon 173a72','plume 152e58'],
2:['chasseur 256453','busby 37a3c5','lance 951e33','hussard 173777'],
3:['brim 795c3e','cor 4d734d','voltigeur 245245','elite 123931'],
4:['bonnet 37517b','canon 15335c','train 374255','officier 182e50'],
6:['civil 97683e','police 467393','garde 284385','rouge 8e3231'],
7:['dragon 236048','acier 275374','cuirasse 1d355d','carabinier f7ead0']
};
function franceKit(p: RegimentPalette, id: string){
 const d=UNIT_TYPES[id];p.fr=true;p.t=d.tier;p.g=d.group;p.special=!!d.owner;
 if(!frenchKits[p.g])return;
 const [h,col]=(p.special?(p.g===7?'grenadier 132e53':'vieille 12274e'):frenchKits[p.g][id==='homeland_militia'?3:p.t-1]).split(' ');
 p.fhat=h;p.coat=p.coatDark='#'+col;p.trim=p.t>=3?'#f9c654':'#fff1d0';p.plume=p.g===3?'#92b550':'#dd2338';
 p.pants=p.g===3?'#574636':p.g===2?'#8f202d':p.g===6?'#594e4a':'#ebe3d0';
}
function eagle(c: CanvasRenderingContext2D, x: number, y: number, r: number){
 c.save();c.translate(x,y);c.scale(r,r);
 c.fillStyle='#ffd671';c.fill(cachedPath('M0 -1L.28 -.52L1.75 -1.2L1.28 -.24L.43 .18L.72 .97L0 .66L-.72 .97L-.43 .18L-1.28 -.24L-1.75 -1.2L-.28 -.52L-.26 -.95Z'));c.restore()
}
function frenchHat(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, chief: boolean){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const h=p.fhat??"",t=p.t??1,blue='#17346d',felt=relief(c,-4,8,'#333640'),a=p.g===3?'#8ea841':'#ed3040';
 function rosette(x: number, y: number){o(x,y,1.08,r);o(x,y,.74,w);o(x,y,.42,blue)}
 function plume(x: number, y: number, col: string, b = 2.5){o(x,y,1.02,col,b);l('M'+x+' '+y+'l.18 '+b,'#ffffff66',.3)}
 if(['vieille','grenadier','busby','hussard'].includes(h)){
 const height=p.special?10.7:7.5;
 c.fillStyle=relief(c,-4,8,'#262634');c.beginPath();c.roundRect(-3.65,-height,7.1,height-1,2);c.fill();
 for(let j=0;j<10;j++)o(-3.1+.67*j,-height+.46-Math.sin(.35*j),.68,j%2?'#202330':'#171820',.93);
 if(!p.special)f('M-3 -7H2L-4 -4L-5 -3Z',h==='busby'?r:'#2784af',g);
 l('M-3 -5Q0 .2 3 -4M-3 -6Q0 -1 3 -5',h==='vieille'?w:g,.43);
 if(h==='vieille'){f('M-1 -6H2.8V-3L1 -2L-1 -3Z','#b78036');eagle(c,.91,-4,1)}
 if(h==='grenadier'){l('M-3 -8Q-6 -3 -5 1',g,.63);o(-5,1,.65,g,1.2)}
 plume(-3.34,-height+.66,h==='grenadier'?w:a,chief?3.4:2.4);rosette(-3,-height+2.5)
 }else if(p.g===7){
 const metal=relief(c,-3,6,t===1||t===4?'#d6a247':'#a6b5c7');
 f('M-3 -1Q-4 -7 0 -6.5Q3 -6 3 -2L5 -1Z',metal);
 f('M2 -6Q-4 -11 -5 -5L-6 1L-4 0Q-4 -7 2 -5Z',t===4?r:k);
 l('M2 -6Q-2 -9 -3 -5',g,1.06);l('M-3 -2H3',t===1?'#69422a':k,1.1);
 if(t>=2)plume(-2.8,-6.5,t===4?w:a,t===2?1.5:3);if(t>2)eagle(c,.5,-3.35,.95)
 }else if(h==='rouge'||h==='bonnet'||h==='police'){
 f('M-3 -1Q-4 -8 -7 -4Q-5 -10 1 -6L3 -1Z',h==='rouge'?r:blue);l('M-3 -1.7H3',h==='rouge'?w:r,1.1);o(-6.6,-4,.84,h==='rouge'?w:r);rosette(1,-3)
 }else if(h==='civil'||h==='brim'||h==='cor'){
 f('M-5 -1L-3 -2L-2 -5H2L3 -2L5 -1Z',h==='civil'?'#835536':felt);
 l('M-4 -1.6H4',h==='civil'?'#e0b776':p.coat,1);if(h==='cor')l('M-2 -4Q-5 -9 -7 -6',a,1.52);rosette(-2,-3.1)
 }else if(h==='bicorne'||h==='garde'||h==='officier'||(chief&&h==='plume')){
 f('M-6 -1Q-4 -2 -2 -5Q0 -7 2 -5L6 -1Z',felt);
 l('M-5 -1.6Q0 -10 5 -1.6',t>2?g:'#a2a8a8',.56);
 if(t>2)plume(-1,-6,chief?w:a);rosette(-1,-4)
 }else{
 const H=t===1?5.4:t===2?6.6:8;
 f('M-3 -1L-3.7 -'+H+'H3.4L3 -1Z',h==='elite'?'#18362d':felt);
 l('M-3.5 -'+H+'h6.9',p.g===4?r:t>2?g:w,.67);l('M-2 -1.3H4',k,.88);
 if(h==='lance'){f('M-3 -6L-5 -9L0 -11L5 -9L3 -6Z',r,g)}
 if(t>=3){l('M-3 -5Q0 -1 3 -4',g,.5);eagle(c,1,-3,.75)}
 if(h==='cordon'||h==='plume'||p.g===3||h==='train')plume(-2.6,-H-.76,a,t===4?3:1.66);
 else o(-2.5,-H,.99,h==='chasseur'?'#69a143':r);rosette(-2,-H+1.48)
 }
 });return true
}
function frenchDress(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, wind: number){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const t=p.t??1;
 if(p.g===0||p.g===6){
 if(p.g===0)f('M-3 -9H3L1 -2H-1Z',w);
 if(t>1||p.g===0){l('M-3 -8L3 -1M3 -8L-3 -1',p.g===0?'#f7e8c9':w,1.05);l('M-3 -9H3',r,1)}
 if(p.fhat==='rouge')l('M-3 -7L3 -2',w,1.4);
 if(t>=3)for(let side of [-1,1]){o(3.35*side,-8,1.49,p.g===6?w:r,.92);for(let j=0;j<3;j++)l('M'+(side*3+j*.48-.48)+' -8v1.5',p.special?r:g,.44)}
 if(p.special){l('M-3 -1H3',w,1.5);o(0,-1,.88,g);f('M-4 -8L-6 2L-3 1L-2 -5Z',p.coat,r);l('M-4 -7L-5 1',w,.6)}
 }else if(p.g===3){
 c.save();c.translate(-2,-8);c.rotate(wind);
 f('M0 0Q-4 1 -5 5L-'+(5+t)+' '+(6+t)+'L-3 8L0 7Z',p.coat,t===4?g:k);c.restore();
 l('M-3 -8H3','#ecc35c',1.4);l('M-3 -7L3 -1','#493125',1.5);
 for(let j=0;j<t+1;j++)o(-2+j,-6+j,.44,g,.82)
 }else if(p.g===4){
 f('M-2 -8H2L3 0H-3Z',t===1?'#915639':'#242833');l('M-3 -8H3M-3 -1H3',r,1.15);l('M-2 -6L2 -3M2 -6L-2 -3',g,.6);o(0,-5,.86,k)
 }
 })
}
function frenchHorse(c: CanvasRenderingContext2D, s: number, p: RegimentPalette, rider: boolean){
 osBrush(c,s,0,(f,l,o,g,w,r,k)=>{
 const t=p.t??1,heavy=p.g===7;
 if(rider){
 if(heavy&&!p.special){
 f('M-3 -12L0 -11L3 -12L2 -6L0 -5L-3 -6Z',t===1?p.coat:relief(c,-3,6,t===4?'#dbab4f':'#cbd6de'),t>=3?g:k);
 l('M-2 -12L2 -6',t===1?w:'#684a2c',.86);if(t>2)eagle(c,0,-9,.9)
 }else{
 l('M-3 -11L2 -6M2 -11L-3 -6',w,.9);
 if(p.special){l('M-3 -12H3',r,1.28);eagle(c,0,-8,.76)}
 if(p.fhat==='busby'||p.fhat==='hussard'){f('M-2 -12L-9 -6L-5 -4L-1 -9Z',r,w,.8);for(let j=0;j<4;j++)l('M-2 '+(-11+j*1.3)+'h4',g,.55)}
 }
 return
 }
 f(heavy?'M-8 -4H2L1 2L-7 2Z':'M-7 -4H1L0 0L-4 3L-7 0Z',t===1?p.coat:p.special?'#112959':heavy?r:'#20477d',t>=3?g:w,.58);
 if(t>1)l('M-7 -3L-6 .5H0',w,.46);
 if(t>=3)eagle(c,-4,-1,1.25);
 if(heavy){l('M4 -4L8 1L10 -3','#362823',1.38);o(8,1,t===1?.68:1.1,g);if(t>=3)l('M4 -4L8 1L10 -3',g,.51)}
 if(p.special){for(let j=0;j<6;j++)o(-7+j*1.25,2.54,.45,g,.85);l('M-8 -4H1',r,1.25)}
 })
}
function frenchNavy(c: CanvasRenderingContext2D, p: RegimentPalette, w: number, d: number, wind: number, heavy: boolean, transport: boolean){
 osBrush(c,1,0,(f,l,o,g,iv,r,k)=>{
 const t=p.t??1,blue='#203e86',x=2-w,y=d-(transport?9:heavy?13:10);
 l('M'+x+' '+d+'V'+y,k,.66);o(x,y,.54,g);
 c.save();c.translate(x,y+.5);c.rotate(wind*.08);
 for(let j=0;j<3;j++){c.fillStyle=[blue,iv,r][j];c.fillRect(-3.4*(j+1),0,3.5,5.8)}c.restore();
 l('M'+(2-w)+' '+(d+.24)+'H'+(w-2),blue,1.2);
 l('M'+(4-w)+' 6.46H'+(w-4),iv,.59);
 if(transport){for(let j=0;j<3;j++){o(-8+2.5*j,-4,1,'#daa578');o(-8+2.5*j,-5,1.1,k)}return}
 if(t<=2){
 const m=heavy?-2:t===1?-9:-1;
 if(heavy){o(m,-11,2.83,blue);eagle(c,m,-11,1.38)}
 else {o(m,-10,2.16,r);o(m,-10,1.55,iv);o(m,-10,1,blue)}
 if(heavy&&t===2){f('M-28 -4V-11H-21V-4Z',blue,g);eagle(c,-24.5,-8,1.45)}
 }else{
 for(const n of heavy?[-6,1]:[-3])for(let j=0;j<3;j++)l('M'+(n-1.7)+' '+(-13+j*1.23)+'h3.4',[r,iv,blue][j],1.25);
 if(t===4){f('M-13 -4V-8H-9V-4Z',blue,g);eagle(c,-11,-6,.9);if(heavy){l('M-28 -3L-34 -5',k,1.55);f('M-29 -2V-6H-23V-2Z','#73899b')}}
 }
 })
}

const britishPatterns: Record<number, string[]> = {
0:['round b23026','pipe c42b2d','belgic c41b2a','bear b81128'],
2:['tarleton 224980','busby 214074','square 1d335b','royal 16315b'],
3:['brim 665335','rifle 39533a','bugle 214434','ranger 123729'],
4:['cap 314670','gunner 243a6c','battery 183457','officer 132753'],
6:['floppy 875339','bonnet 636c79','local 982832','home 244558'],
7:['crest 95222b','dragoon ba2334','brass 1d3663','life d32031']
};
function britKit(p: RegimentPalette, id: string){
 const d=UNIT_TYPES[id];p.uk=true;p.g=d.group;p.t=d.tier;p.regal=!!d.owner;
 if(!britishPatterns[p.g])return;
 const [h,b]=(p.regal?'redcoat e31927':britishPatterns[p.g][id==='homeland_militia'?3:p.t-1]).split(' ');
 p.ukHat=h;p.coat=p.coatDark='#'+b;p.trim=p.t>2?'#ffd371':'#fffae4';p.plume=p.g===3?'#65944a':'#fff8df';
 p.pants=p.regal||p.g===7?'#fff5dc':p.g===0?'#bec6ca':p.g===3?'#223b30':'#3d404b';
}
function crown(c: CanvasRenderingContext2D, x: number, y: number, z: number){
 c.save();c.translate(x,y);c.scale(z,z);
 c.fillStyle='#ffcf57';c.fill(cachedPath('M-2 -1L-1 -.1L0 -1.5L1 -.1L2 -1L1.55 .72H-1.55ZM-1.5 .94H1.5V1.32H-1.5Z'));
 detail(c,'#ba172b',0,.14,.35);c.restore()
}
function britHat(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, lead: boolean){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const h=p.ukHat??"",t=p.t??1,black=relief(c,-3,6,'#2a2b36'),navy='#122545',steel=relief(c,-3,6,t>2?'#e6b459':'#b2c6d2');
 const peak=()=>l('M-2 -1.6L4.1 -1.3','#121922',.88);
 const tuft=(x: number, y: number, b: number, color: string)=>{o(x,y,1.05,color,b);l('M'+x+' '+y+'l.25 '+b,'#ffffff77',.34)};
 if(['bear','busby','royal'].includes(h)){
 const a=h==='bear'?10.6:h==='royal'?8.7:7;
 c.fillStyle=black;c.beginPath();c.roundRect(-3.66,-a,7.06,a-1,2.5);c.fill();
 for(let j=0;j<9;j++)o(-3+j*.74,-a+1.29-Math.sin(j*.4)*1.5,.77,j%2?'#141922':'#22232e',1.4);
 if(h!=='bear'){f('M-4 -7L2 -7L-4 -3L-5 -2Z',r,g);l('M-3 -4Q1 -1 3 -5',g)}
 tuft(-3,-a+1,h==='bear'?2.6:1.7,lead?g:w);l('M-2 -1Q0 3 2 2',g,.42);if(lead||h==='royal')crown(c,1,-4,.86)
 }else if(p.g===7||h==='tarleton'){
 f('M-3 -1L-3 -4Q0 -8 3 -4L4 -1Z',h==='tarleton'?black:steel);
 f('M3 -4Q-2 -10 -5 -6L-6 -1Q-4 -6 3 -4Z',h==='life'?w:h==='brass'?r:'#171d29');
 l('M-3 -2H3',h==='tarleton'?r:g,1);peak();
 if(t>=2){l('M-3 -4Q-5 -6 -5 1',h==='life'?w:k,1.4);crown(c,1,-3.36,.65)}
 if(t>2){tuft(-1,-7.6,t===4?3:2,h==='brass'?r:w);l('M-2 -1Q0 2 2 1',g,.48)}
 }else if(h==='officer'||h==='local'){
 f('M-6 -1L-3 -5L-1 -4L2 -6L5 -1Z',black);l('M-5 -1.7Q-1 -3 2 -5L4 -2',h==='officer'?g:w,.75);tuft(-2,-5,1.8,h==='local'?r:w)
 }else if(['floppy','brim','round','home'].includes(h)){
 f('M-5 -1L-3 -2L-2.7 -5.4L2 -5.6L3 -2L5 -1Z',h==='floppy'?'#754832':black);
 l('M-4 -1.7H4',h==='home'?w:h==='round'?r:'#a78753',.78);
 if(h==='home'){l('M-3 -3Q-7 -9 -7 -5',w,1.42);o(-2,-3,1,r)}
 }else if(h==='cap'||h==='bonnet'){
 o(0,-3,4,h==='cap'?navy:'#445572',2);l('M-3 -2H3',r,1.23);if(h==='bonnet')for(let j=-3;j<4;j+=2)o(j,-2,.54,w);o(-1,-5,.84,r)
 }else{
 const H=h==='redcoat'?9.2:h==='rifle'?4.7:t===3?7.6:6;
 f('M-3 -1L-3.4 -'+(H-1)+'L3 -'+H+'V-1Z',black);peak();
 if(h==='redcoat'||h==='belgic'){f('M-2 -2V-6Q0 -'+(H+3)+' 3 -'+H+'V-2Z',black,h==='redcoat'?g:'#131c2c');l('M-3 -5Q-1 .2 3 -4',w,.46)}
 if(h==='square')f('M-3 -5L-6 -8L0 -10L5 -8L3 -5Z',navy,g);
 if(p.g===3){l('M-3 -2L3 -2','#131a19',1);l('M-1 -4Q0 -1 2 -4',g,.52);tuft(-2,-H-1,t===4?3:1.44,'#70a74f');if(t===4)l('M-2 -5Q-5 -10 -7 -7','#456d3d',1.57)}
 else{l('M-3 -'+(H-1)+'L3 -'+H,p.g===4?r:g,.59);crown(c,.55,-3.6,.68);tuft(-2.75,-H,1.47,r);if(h==='redcoat'||h==='pipe')tuft(-2.75,-H-1.8,h==='redcoat'?1.95:1.12,w)}
 }
 });return true
}
function britDress(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, wind: number){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const t=p.t??1;
 if(p.g===0||p.g===6){
 if(p.regal){f('M-3 -8L-5 2L-1 0L3 1L3 -8Z',p.coat,'#fff4cc');l('M-2 -8V-1M2 -8V-1',k,1.28);for(let j=0;j<5;j++)l('M-2 '+(-7+j*1.2)+'h4',g,.37)}
 if(p.g===0||t>1)l('M-3 -8L3 -1M3 -8L-3 -1',w,p.regal?1.5:1.04);
 l('M-3 -9H3M-3 -1H3',p.g===6?r:k,1.27);o(0,-1,.7,g);
 if(t>2)for(let side of [-1,1]){o(side*3.22,-8,1.45,p.regal?w:g,.77);l('M'+(side*3.2)+' -8v1.3',p.regal?w:r,.87)}
 if(p.ukHat==='home')l('M-3 -8L3 -2',r,1.55);
 }else if(p.g===3){
 c.save();c.translate(-2,-8);c.rotate(wind);f('M0 0L-4 2L-'+(4+t)+' '+(7+t)+'L-1 8Z',p.coat,t===4?'#9fa86c':k);c.restore();
 l('M-3 -8L2 -1','#161b1c',1.7);l('M-3 -8H3',k,1.6);for(let j=0;j<=t;j++)o(-2.4+j,-7+j,.38,'#d7dac4',.59)
 }else if(p.g===4){
 l('M-3 -8H3M-3 -1H3',r,1.3);for(let j=0;j<t+1;j++)l('M-2 '+(-7+j*1.2)+'h4',g,.52);l('M2 -8L-2 -2',w,.98)
 }
 })
}
function britHorse(c: CanvasRenderingContext2D, s: number, p: RegimentPalette, mounted: boolean){
 osBrush(c,s,0,(f,l,o,g,w,r,k)=>{
 const t=p.t??1,heavy=p.g===7,blue='#122855';
 if(mounted){
 if(heavy&&t>1){f('M-3 -12L0 -11L3 -12V-6L0 -5L-3 -6Z',relief(c,-3,6,t===4?'#eef3fa':'#8396ad'),t>2?g:k);l('M-2 -11L2 -6',t>2?r:w,1.05);if(t>2)crown(c,0,-9,.74)}
 else if(t===2||t===4){f('M-2 -12L-8 -7L-6 -4L-1 -8Z',t===4?r:blue,w,.88);for(let i=0;i<5;i++)l('M-2 '+(-11+i*1.1)+'h4',g,.52)}
 else l('M-2 -12L2 -6',w,1.16);
 }else{
 f(heavy?'M-8 -4H2L1 2H-8Z':'M-7 -4H2L-4 3L-7 0Z',heavy?blue:r,t>=3?g:w,.61);
 if(t>=2)l('M-6 -3L-4 1L0 -3',w);
 if(t>=3)crown(c,-4,-1.1,1.15);
 if(heavy){l('M4 -5L8 1L10 -3',w,1.17);o(8,1,1,g)}
 if(t===4)for(let i=0;i<6;i++)o(-7+i*1.25,2,.42,g,.88)
 }
 })
}
function britSea(c: CanvasRenderingContext2D, p: RegimentPalette, w: number, d: number, wind: number, heavy: boolean, transport: boolean){
 osBrush(c,1,0,(f,l,o,g,iv,r,k)=>{
 const t=p.t??1,x=2-w,y=d-(transport?9:heavy?14:11);
 l('M'+x+' '+d+'V'+y,k,.71);o(x,y,.55,g);
 c.save();c.translate(x,y+.42);c.rotate(.04*wind);c.fillStyle=transport?r:'#fffbea';c.fillRect(-12,0,12,7);
 if(!transport)l('M-12 3.5H0M-5.7 0V7',r,1.04);
 drawNationalFlag(c,'britain',r,-5,0,5,3);c.restore();
 l('M'+(3-w)+' 6.56H'+(w-4),t>=3?iv:g,.72);
 if(transport){for(let j=0;j<3;j++){o(-8+2.5*j,-4,.9,'#ebaf7e');o(-8+2.5*j,-5,1,k,.72)}return}
 if(t<=2){
 const m=heavy?-2:t===1?-9:-1;
 c.save();c.translate(m,heavy?-11:-10);l('M-3 0H3M0 -2.4V2.4',r,1.25);c.restore();
 if(heavy){f('M-2 -3H6V3H-2Z','#192536',g);crown(c,2,0,1.37)}
 if(t===2&&heavy){f('M-28 -4V-11H-20V-4Z',k,g);for(let j=0;j<3;j++)l('M'+(-26+j*2.2)+' -9v3',iv,1)}
 }else{
 if(!p.regal)for(let n of heavy?[-6,1]:[-3])l('M'+(n-1.64)+' -12h3.28',iv,1.09);
 if(t===4){l('M-20 0H20',iv,.7);if(p.regal){
 f('M-29 -2L-28 -7H-22L-21 -2Z','#7a8d9b');l('M-27 -6L-34 -8M-27 -4L-34 -6',k,1.32);
 f('M-15 -5V-11H-10V-5Z','#ede3c8');l('M-15 -10H-10',k,1.18);
 f('M-6 -1H6L5 5H-5Z','#132b51',g);crown(c,0,2,1.87);
 l('M-12 -19L-5 -17L2 -18L10 -17',k,.36);
 for(let i=0;i<5;i++){c.fillStyle=[r,iv,g][i%3];c.fillRect(-10+i*4,-18+(i===1?1:0),1.74,2.3)}
 }}
 }
 })
}

const regalia: Record<string, any> = {
 prussia:['1b345f','edf4ff','bd313d','19222e','244e39','cap shako spike plume','cross','34343a'],
 russia:['15553e','f7c65c','bd3033','193d35','335a38','fur shako high mitre','sun','894827'],
 austria:['f6ead0','ffc343','aa2338','27202a','844331','brim crest bear tall','double','d4c1a4'],
 spain:['f2ddac','ffce43','c82b2d','a92027','436547','round bicorne shako high','castle','b77a42'],
 sweden:['205399','ffda49','f3bd36','224783','295970','cap tri high crest','swede','d5d5cc'],
 rhine:['699fde','f5fcfa','20477d','3269ab','285539','round crest helm plume','lozenge','8f5838'],
 italy:['167052','fff4db','d33239','15513c','19473b','brim shako feather plume','star','492c22']
};
const rare: Record<string, [string, string, string]> = {
 pr_landwehr:['land','263e61','Haçlı Landwehr başlığı'],
 pr_prussian_guard:['guard','102744','Altın kartal ve beyaz sorguç'],
 ru_cossack_cavalry:['cossack','263956','Kızıl kalpak ve mızrak'],
 ru_imperial_grenadiers:['gold','104632','Altın grenadyer külahı'],
 au_grenzer:['border','8f422d','Kırmızı başlık ve omuz örtüsü'],
 au_hungarian_hussars:['magyar','1487a1','Kürk kenarlı dolaman'],
 sp_tercio_guard:['king','f5dfab','Kırmızı kuşak ve çift tüy'],
 sw_carolean_guard:['carolean','12419a','Altın şeritli üç köşeli şapka'],
 rh_bavarian_jaeger:['jaeger','185439','Mavi beyaz taraklı miğfer'],
 it_bersaglieri:['bers','123733','Siyah horoz tüyleri']
};
const hatNames: Record<string, string> = {cap:'Siperlikli başlık',shako:'Şako',spike:'Sivri miğfer',plume:'Sorguçlu miğfer',fur:'Kürk kalpak',high:'Yüksek şako',mitre:'Grenadyer külahı',brim:'Geniş kenarlı şapka',crest:'Taraklı miğfer',bear:'Kürk başlık',tall:'Tören başlığı',round:'Yuvarlak şapka',bicorne:'İki köşeli şapka',tri:'Üç köşeli şapka',helm:'Metal miğfer',feather:'Tüylü şapka',hood:'Kapüşon',square:'Kare tepeli şapka',busby:'Hussar kalpağı',wing:'Çift sorguç',bonnet:'Saha başlığı',civil:'Sivil şapka'};
function continent(p: RegimentPalette, n: string, id: string){
 const d=UNIT_TYPES[id],t=d.tier,b=d.group,[coat,edge,band,base,hunt,hats,sign,horse]=regalia[n];
 const a=hats.split(' '),special=rare[id],home=id==='homeland_militia';
 const variants: Record<number, string[]> = {0:a,2:[a[0],'busby','square','wing'],3:['brim',a[0]==='brim'?'cap':a[0],'hood','feather'],4:['bonnet',a[1],a[2],'tall'],6:['civil','bonnet',a[1]],7:['helm','crest',a[2]==='crest'?'spike':a[2],'plume']};
 const hue=special?special[1]:home?base:b===6&&t===1?'866041':b===6&&t===2?'596771':b===3?hunt:b===4?base:b===2&&t===2?band:coat;
 Object.assign(p,{continental:true,nation:n,g:b,t,cap:special?special[0]:home?'hood':variants[b]?.[t-1],special:!!special,coat:'#'+hue,coatDark:'#'+hue,pants:b===3||b===6?'#473e39':n==='sweden'?'#d7ab4a':t>2?'#efe6cd':'#697482',trim:'#'+edge,plume:'#'+band,base:'#'+base,sign,horse:'#'+horse,home});
}
function badge(c: CanvasRenderingContext2D, p: RegimentPalette, x: number, y: number, z: number){
 c.save();c.translate(x,y);c.scale(z,z);
 osBrush(c,1,0,(f,l,o,g,w,r,k)=>{
 const a=p.trim,b=(p.base??p.coat);
 switch((p.sign??"")){
 case 'cross':f('M-1 -2H1L.54 -.54L2 -1V1L.54 .54L1 2H-1L-.54 .54L-2 1V-1L-.54 -.54Z',k,w,.35);break;
 case 'sun':for(let j=0;j<8;j++){l('M0 0V-2',g,.5);c.rotate(Math.PI/4)}o(0,0,1.26,g);o(0,0,.79,r);break;
 case 'double':f('M-2 -2L0 -1L2 -2V1L0 2L-2 1Z',g);f('M-1.8 -1L0 0L1.8 -1L1 .8H-1Z',k);o(0,-.5,.55,k);break;
 case 'castle':f('M-1.8 1.5V-1.6H-.9V-.7H-.4V-2H.4V-.7H.9V-1.6H1.8V1.5Z',g);l('M0 1V.4',b,.85);break;
 case 'swede':for(let [u,v] of [[-1,-.72],[1,-.72],[0,1]])crown(c,u,v,.53);break;
 case 'lozenge':for(let u of [-.86,.86]){c.save();c.translate(u,0);f('M0 -2L.99 0L0 2L-.99 0Z',u<0?a:'#69b4ff',a,.18);c.restore()}break;
 case 'star':f('M0 -2L.49 -.6L2 -.6L.82 .35L1.25 1.87L0 1L-1.25 1.87L-.82 .35L-2 -.6L-.49 -.6Z',w,r,.32);break;
 }
 });c.restore()
}
function euroHat(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, leader: boolean){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const h=p.cap??"",t=p.t??1,a=p.trim,b=(p.base??p.coat),v=p.plume,felt=relief(c,-3,6,'#2a323e'),metal=relief(c,-3,6,p.g===7&&t>2?'#bfcfd8':'#475365');
 function tuft(x: number, y: number, color: string, len: number){o(x,y,1.05,color,len);l('M'+x+' '+y+'l.22 '+len,'#ffffff80',.37)}
 function fan(color: string, count: number){for(let j=0;j<count;j++)l('M-2 -3 Q-5 '+(-10+j*.45)+' '+(-8-j*.24)+' '+(-6+j*1.14),j%2?color:'#131c29',1.22)}
 if(['cap','land','bonnet','border'].includes(h)){
 f('M-3 -1L-4 -4Q0 -6 3 -4L3 -1Z',h==='border'?r:h==='land'?b:p.coat);
 l('M-3 -2H3',h==='border'?w:v,1.25);l('M-2 -1H4',k,.65);
 if(h==='land'){l('M-3 -4H3',r,.58);badge(c,p,.65,-3,.87)}
 else if(h==='border'){l('M-3 -3L-5 3',r,1.44);o(1,-3,.73,g)}
 else o(1,-3,.63,a)
 }else if(h==='hood'){
 f('M-5 2Q-5 -7 -1 -7L4 -2Q-1 -4 -1 2Z',p.home?v:p.coat,b);
 l('M-2 2Q-3 -5 3 -2',a,.54);if(p.home)l('M-3 -1L-7 2',v,1.56)
 }else if(['mitre','gold'].includes(h)){
 f('M-3 -1L-3.4 -7L0 -11L3 -7L3 -1Z',h==='gold'?relief(c,-3,6,'#efb445'):b,g);
 f('M-2 -2V-5L0 -9L2 -5V-2Z',v,g);badge(c,p,0,-5,.83);o(0,-11,.86,w);if(h==='gold'){l('M-3 -2H3',w,.97);l('M-3 -4Q-5 -1 -4 1',g)}
 }else if(['bear','fur','cossack','busby','magyar'].includes(h)){
 const H=h==='bear'?9:h==='fur'?5.3:7.6;
 c.fillStyle=h==='magyar'?r:felt;c.beginPath();c.roundRect(-3.56,-H,6.82,H-1,1.5);c.fill();
 for(let j=0;j<9;j++)o(-3+j*.7,-H+.58-Math.sin(j*.41),.65,h==='cossack'||h==='magyar'?r:'#231f28',.85);
 if(h==='busby'||h==='magyar'){f('M-3 -7H3L-4 -4L-5 -2Z',h==='magyar'?g:v,a);tuft(-2,-8,w,2);l('M-3 -5Q0 0 3 -4',g)}
 if(h==='cossack'){l('M-3 -2H3',r,1);l('M-3 -6L-5 -2',r,1.24)}
 badge(c,p,1,-3,.59)
 }else if(['helm','crest','wing','spike','guard','jaeger','plume'].includes(h)){
 f('M-4 -1Q-3 -7 0 -6Q3 -6 3 -2L5 -1Z',metal);
 if(['spike','guard'].includes(h))f('M-1 -6L0 -10L1 -6Z',a);
 if(h==='guard'){l('M0 -9Q-6 -12 -6 -2',w,2.2);eagle(c,.2,-3.36,1.15)}
 if(h==='crest'||h==='jaeger'){l('M2 -5Q-4 -9 -5 -3',h==='jaeger'?'#75c4fc':b,2.85);l('M2 -6Q-4 -10 -5 -4',a,.88)}
 if(h==='jaeger')fan('#255544',3);
 if(h==='plume'||h==='wing'){l('M1 -5Q-4 -12 -7 -5',v,2.18);tuft(-1,-7.65,a,2.6);if(h==='wing')l('M-1 -6Q-6 -9 -8 -3',w,1.31)}
 l('M-3 -1.6H4',a,.68);if(h!=='guard')badge(c,p,.6,-3.26,.7)
 }else if(['square','shako','high','tall'].includes(h)){
 const H=h==='shako'?6:8;
 f('M-3 -1L-3.6 -'+H+'H3.2L3 -1Z',felt);l('M-3 -'+H+'H3',a,.77);
 if(h==='square')f('M-3 -6L-5 -8L0 -10L5 -8L3 -6Z',v,a);
 else tuft(-2,-H,t===2?v:a,h==='shako'?1.2:2.15);
 if(t>=3)l('M-3 -5Q0 -1 3 -5',v,.78);
 badge(c,p,.45,-3.2,.82);l('M-3 -1.3H4',k,.72)
 }else{
 const tri=h==='tri'||h==='carolean',bi=h==='bicorne'||h==='king';
 f(tri?'M-5 -5L-2 -3L0 -7L3 -3L5 -5L3 -1H-3Z':bi?'M-6 -1Q0 -10 6 -1Z':'M-5 -1L-3 -2Q-3 -7 2 -5L3 -2L5 -1Z',h==='civil'?'#754827':felt);
 l(tri?'M-4 -4L0 -1.6L4 -4':bi?'M-5 -1.7Q0 -8.7 5 -1.7':'M-4 -1.8H4',a,p.special?1:.54);
 if(h==='bers'||h==='feather'){fan(h==='bers'?'#18282d':v,h==='bers'?9:4);o(-2,-3,1,r);o(-2,-3,.59,w)}
 if(h==='king'){tuft(-2,-5,r,2.7);tuft(-3.6,-5,w,2.2)}
 if(h==='carolean'){o(-2.6,-4,1.26,b);o(-2.6,-4,.73,g);l('M-3 -2L-4 1',g,.82)}
 if(h==='round')l('M-2 -4H2',v,.8)
 }
 if(leader&&h!=='guard'&&h!=='gold')tuft(-3,-7,w,2.61)
 });return true
}
function euroDress(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, wind: number){
 osBrush(c,s,y,(f,l,o,g,w,r,k)=>{
 const t=p.t??1,a=p.trim,v=p.plume,b=(p.base??p.coat);
 if(p.g===3){
 c.save();c.translate(-2,-8);c.rotate(wind);f('M0 0L-3 -1L-'+(4+t)+' '+(7+t)+'L-4 8L-1 9Z',p.coat,t===4||p.special?a:k);l('M-2 1L-4 7',b,.65);c.restore();
 l('M-3 -8H3',p.special?v:b,1.63);l('M-3 -7L2 -2','#472e21',1.7);
 for(let i=0;i<=t;i++)o(-2.55+i,-6.58+i,.43,g,.8);
 if(p.cap==='border')l('M-4 -8L-6 -3',r,1.55);
 if(p.cap==='bers')l('M-4 -8L-8 -6',r,1.47)
 }else if(p.g===4){
 f('M-2 -8H2L3 0H-3Z',t===1?'#725034':b);l('M-2 -7L2 -3M-2 -3L2 -7',a,.63);l('M-3 -1H3',v,1.24);
 if(t>=3)badge(c,p,0,-5,.87)
 }else{
 const strap=p.nation==='austria'||p.nation==='spain'?b:w;
 if(p.g===0||t>1){l('M-3 -8L3 -1',strap,1.02);if(t>1)l('M3 -8L-3 -1',strap,1.02)}
 l('M-3 -8.8H3M-3 -1H3',v,1.18);o(.1,-1,.71,g);
 if(p.home)l('M-3 -8L2 -2',a,1.29);
 if(p.special){
 f('M-3 -8L-5 2L-2 1L0 -2L3 1L3 -8Z',p.coat,a,.4);
 for(let j=0;j<4;j++)l('M-2 '+(-7+j*1.35)+'h4',p.cap==='land'?k:a,.57);
 l('M-3 -1H3',v,1.45);l('M-3 -8L2 -2',p.cap==='king'?r:w,1.08);badge(c,p,-1,-6,.64)
 }
 if(t>=3)for(let q of [-1,1])o(q*3.28,-8,1.22,p.special?a:v,.88)
 }
 })
}
function euroHorse(c: CanvasRenderingContext2D, s: number, p: RegimentPalette, rider: boolean){
 osBrush(c,s,0,(f,l,o,g,w,r,_k)=>{
 const heavy=p.g===7,a=p.trim,b=(p.base??p.coat),v=p.plume,t=p.t??1;
 if(rider){
 if(p.cap==='magyar'||p.cap==='busby'){
 f('M-2 -12L-10 -7L-7 -4L-1 -8Z',p.special?r:b,w,1.02);
 f('M-3 -12H3V-5H-3Z',p.coat);for(let j=0;j<5;j++)l('M-2.5 '+(-11+j*1.16)+'h5',g,.6)
 }else if(p.cap==='cossack'){
 f('M-3 -12L-10 -5L-3 -3L3 -6V-12Z','#243555',r);l('M-3 -6H3',r,1.6);
 for(let j=0;j<5;j++)l('M'+(-2+j)+' -11v2',w,.61)
 }else if(heavy){
 f('M-3 -12L0 -11L3 -12V-6L0 -5L-3 -6Z',t===1?p.coat:relief(c,-3,6,t===4?'#e0b368':'#a3bfce'),a);
 l('M-2 -12L2 -6',v,1.1);if(t>2)badge(c,p,0,-9,1.02)
 }else{l('M-2 -12L2 -6',a,1.15);l('M-3 -6H3',v,1.3)}
 }else{
 f(heavy?'M-8 -4H2L1 2H-7Z':'M-7 -4H1L-4 3L-7 0Z',p.cap==='magyar'?r:b,a,.64);
 if(t>1)l('M-6 -3L-4 1L0 -3',v,1.15);
 if(t>=3||p.special)badge(c,p,-4,-1,1.07);
 if(heavy){l('M4 -5L8 1L10 -3',a,1.33);o(8,1,1.1,v)}
 if(t===4||p.cap==='magyar')for(let j=-7;j<0;j++)o(j,heavy?2.48:2.8-Math.abs(j+4)*.65,.42,g,.79)
 }
 })
}
function euroSea(c: CanvasRenderingContext2D, p: RegimentPalette, w: number, d: number, wind: number, heavy: boolean, transport: boolean){
 osBrush(c,1,0,(f,l,o,g,iv,_r,k)=>{
 const t=p.t??1,x=2-w,y=d-(transport?10:heavy?13:11),a=p.trim,b=(p.base??p.coat),v=p.plume;
 l('M'+x+' '+d+'V'+y,k,.72);o(x,y,.58,g);
 c.save();c.translate(x,y+.6);c.rotate(.052*wind);drawNationalFlag(c,p.nation??"",p.flag,-11,0,11,7);c.restore();
 l('M'+(3-w)+' 6.62H'+(w-4),a,.66);l('M'+(1-w)+' '+d+'H'+(w-1),b,1.13);
 if(transport){
 for(let j=0;j<3;j++){o(-8+2.4*j,-4,.92,'#e5ad79');o(-8+2.4*j,-5,1,b,.83)}
 l('M-12 4H12',v,1.07);return
 }
 if(t<=2){
 const m=heavy?-2:t===1?-9:-1;
 o(m,-10,2.8,b);badge(c,p,m,-10,1.13);
 if(heavy){
 f('M-2 -3H6V3H-2Z',b,g);badge(c,p,2,0,1.29);
 if(t===2){f('M-28 -4V-11H-20V-4Z',b,a);for(let j=0;j<3;j++)l('M'+(-26+j*2.33)+' -9v3',iv,1.12)}
 }
 }else{
 for(let j of heavy?[-6,1]:[-3]){l('M'+(j-1.78)+' -12h3.56',v,2.64);l('M'+(j-1.78)+' -11h3.56',a,.72)}
 if(t===3){f('M-24 -6H-19V2H-24Z',b,a);badge(c,p,-21.5,-3,1.01)}
 if(t===4){f('M-4 -2H4V4H-4Z',b,a);badge(c,p,0,1,1.47);
 if(heavy){l('M-26 -5L-33 -7M-26 -3L-33 -5',k,1.3);f('M-28 -2V-6H-22V-2Z','#7c929c')}}
 }
 })
}
function euroEquipment(c: CanvasRenderingContext2D, s: number, p: RegimentPalette, gun: boolean){
 osBrush(c,s,0,(f,l,o,g,_w,_r,k)=>{
 const a=p.trim,b=(p.base??p.coat),v=p.plume,t=p.t??1;
 if(gun){
 l('M-10 6L0 0',b,2.32);l('M-8 5L-3 1',a,.5);
 if(t>1){l('M-4 -4H2',v,1.2);o(-3,-4,.89,g)}
 if(t===3)l('M6 -4H15',a,.54);
 if(t===4){f('M4 -8H9L10 3H4Z',b,a);badge(c,p,6.5,-4,1.15);l('M5 -1H9',v,1.3)}
 }else{
 l('M1 0L11 2','#452816',1.17);
 if(t===3){
 f('M-13 -9V-14H0V-9Z','#685032',g);l('M-10 -14V-9M-4 -14V-9',k,1.08);
 f('M-13 -8H4V-2H-13Z',b,a);badge(c,p,-5,-5,1.44)
 }else{
 l('M-12 -3H2',v,1.4);o(-5,-5,2.78,b);badge(c,p,-5,-5,1.12)
 }
 if(t>=2)drawNationalFlag(c,p.nation??"",p.flag,-14,-17,7,4)
 }
 })
}
function unitNote(n: string, id: string){
 const d=UNIT_TYPES[id],p={} as RegimentPalette;continent(p,n,id);
 if(rare[id])return rare[id][2];
 const text: Record<number, string[]> = {1:['İki direk','Üç direk','Çarklı gövde','Tek taret'],4:['Bronz namlu','Mühimmat sandığı','Yivli namlu','Armalı siper'],5:['Armalı tente','Sahra çadırı','Takviyeli vagon'],8:['İki batarya','Üç batarya','Çift baca','Zırhlı taretler']};
 return text[d.group]?.[d.tier-1]||hatNames[p.cap??""]
}

function insignia(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, chief = false){
 if(p.cap)return euroHat(c,s,y,p,chief);if(p.ukHat)return britHat(c,s,y,p,chief);if(p.fhat)return frenchHat(c,s,y,p,chief);if(p.model)return osHead(c,s,y,p,chief);const kind=p.kind;if(!kind)return false;
 c.save();c.translate(0,y);c.scale(s,s);
 const ink='#141923',gold='#ffce61',ivory='#fff1cf',a=p.trim;
 const fill=(d: string, f: string | CanvasGradient)=>{let q=cachedPath(d);c.fillStyle=f;c.fill(q);c.strokeStyle=ink;c.lineWidth=.32;c.stroke(q)};
 const line=(d: string, f: string, w = .55)=>{c.lineCap='round';c.lineWidth=w;c.strokeStyle=f;c.stroke(cachedPath(d))};
 const dot=(x: number, y: number, r: number, f: string, h = r)=>detail(c,f,x,y,r,h);
 const felt=relief(c,-3,6,'#333742');
 if(kind==='straw'||kind==='feather'){
 fill('M-5 -1L-3 -2Q-3 -7 2 -5L3 -2L5 -1Z',kind==='straw'?'#d6ae63':felt);
 line('M-3 -2.4H3',p.flag,1);
 if(kind==='feather')for(let j=0;j<7;j++)line('M-2 -3 Q-6 '+(-12+j)+' '+(-9+j*.33)+' '+(-6+j*1.3),j%2?'#152022':'#25504c',1.26);
 }else if(kind==='cap'||kind==='wrap'){
 fill('M-3 -1Q-5 -6 0 -5L3 -4L3 -1Z',kind==='wrap'?a:p.coat);
 line('M-3 -2L3 -2',kind==='wrap'?p.coat:a,1.1);
 if(kind==='wrap')line('M-3 -2 Q-5 0 -5 4',a,1.4);
 else{line('M-2 -1H4',ink,1);line('M1 -4V-1.4M0 -3H2',ivory,.54)}
 }else if(kind==='tri'||kind==='bicorne'){
 fill(kind==='tri'?'M-5 -5L-2 -3L0 -6L3 -3L5 -5L3 -1H-3Z':'M-6 -1Q0 -10 6 -1Z',felt);
 line(kind==='tri'?'M-4 -4L0 -1.7L4 -4':'M-5 -1.6Q0 -8 5 -1.6',gold,.8);dot(-2,-4,1,a,2);
 }else if(kind==='mitre'||kind==='hassa'){
 fill(kind==='mitre'?'M-3 -1L-3 -6L0 -11L3 -6L3 -1Z':'M-3 -1L-4 -9Q-3 -12 3 -9L3 -1Z',kind==='mitre'?gold:ivory);
 fill('M-3 -1V-4L0 -7L3 -4V-1Z',p.trim===gold?p.coat:'#ba1c28');line('M-3 -2H3',gold,1);
 dot(0,-5,1,gold);dot(0,-10,.9,kind==='mitre'?ivory:gold);
 if(kind==='hassa')line('M-2 -5Q-3 -12 -7 -10',ivory,1.6);
 }else if(['helm','spike','crest','steel'].includes(kind)){
 fill('M-4 -1Q-3 -8 0 -6Q3 -6 3 -2L5 -1Z',kind==='steel'||kind==='helm'?relief(c,-3,6,'#b6c8cf'):felt);
 if(kind==='spike')fill('M-1 -6L0 -10L1 -6Z',gold);
 if(kind!=='steel'){line('M1 -5Q-3 -10 -5 -3',kind==='crest'?ink:a,2.4);line('M2 -5Q-3 -9 -4 -5',gold,.6)}
 line('M-3 -1.7H4',gold,.74);
 }else{
 const fur=kind==='fur'||kind==='cossack',h=kind==='fur'?10:kind==='cossack'?6:8;
 c.fillStyle=kind==='hussar'?a:felt;c.beginPath();c.roundRect(-3.5,-h,6.6,h-1,fur?1.7:.42);c.fill();
 if(fur)for(let j=0;j<9;j++)dot(-3+j*.71,-h+.4-Math.sin(j*.36),.64,kind==='fur'?ink:a);
 else line('M-3 -7H3',gold,.78);
 line('M-3 -5Q0 -1 3 -4',gold);line('M-3 -1H4',ink,.83);
 if(kind!=='cossack')dot(-2.6,-h,1.05,kind==='hussar'?ivory:a,2.4);
 }
 if(kind!=='straw')dot(1,-2.5,.68,gold);
 c.restore();return true
}


function drawNationalFlag(c: CanvasRenderingContext2D, id: string, col: string, x: number, y: number, w: number, h: number) {
  drawGameNationalFlag(c, id, col, x, y, w, h);
}




                                     
                  
               
                   
               
                
                
              
                                                                                                                                            
               
 

                                
                      
                                     
                                                                  
            
                
               
                 
                                                                                                 
                    
                                                          
                  
                                                     
                  
                                   
                
                
 

function getNationArticulatedPalette(unit: Unit, isFriendly: boolean): RegimentPalette {
  const nation = NATIONS[unit.nationId];
  const flag = nation?.color ?? (isFriendly ? '#2563eb' : '#dc2626');
  const presets: Record<string, Omit<RegimentPalette, "flag">> = {
    ottoman: {
      coat: '#007565',
      coatDark: '#0c351c',
      trim: '#eab308',
      pants: '#e7dfd0',
      plume: '#facc15',
      hat: '#de2029',
      hatStyle: 'fez',
    },
    france: {
      coat: '#1d4ed8',
      coatDark: '#1e3a8a',
      trim: '#f8fafc',
      pants: '#f1f5f9',
      plume: '#ef4444',
      hat: '#111827',
      hatStyle: 'shako' as const,
    },
    britain: {
      coat: '#de2029',
      coatDark: '#7f1d1d',
      trim: '#fef3c7',
      pants: '#f8fafc',
      plume: '#f8fafc',
      hat: '#18181b',
      hatStyle: 'bearskin',
    },
    prussia: {
      coat: '#1e3a5f',
      coatDark: '#0f1f36',
      trim: '#e2e8f0',
      pants: '#cbd5e1',
      plume: '#f8fafc',
      hat: '#0f172a',
      hatStyle: 'shako',
    },
    austria: {
      coat: '#e7e2d5',
      coatDark: '#c5beb0',
      trim: '#ca8a04',
      pants: '#334155',
      plume: '#facc15',
      hat: '#1e293b',
      hatStyle: 'helm',
    },
    russia: {
      coat: '#115e59',
      coatDark: '#0a3d3a',
      trim: '#ef4444',
      pants: '#e2e8f0',
      plume: '#facc15',
      hat: '#111827',
      hatStyle: 'shako',
    },
    spain: {
      coat: '#f1e8d6',
      coatDark: '#d4c5a9',
      trim: '#dc2626',
      pants: '#1e3a5f',
      plume: '#dc2626',
      hat: '#1e293b',
      hatStyle: 'bicorne',
    },
    sweden: {
      coat: '#1d4ed8',
      coatDark: '#172554',
      trim: '#facc15',
      pants: '#fef08a',
      plume: '#facc15',
      hat: '#0f172a',
      hatStyle: 'shako',
    },
    italy: {
      coat: '#15803d',
      coatDark: '#007565',
      trim: '#f8fafc',
      pants: '#f1f5f9',
      plume: '#ef4444',
      hat: '#111827',
      hatStyle: 'shako',
    },
    rhine: {
      coat: '#2563eb',
      coatDark: '#1e40af',
      trim: '#facc15',
      pants: '#f1f5f9',
      plume: '#facc15',
      hat: '#111827',
      hatStyle: 'helm',
    },
    serbia: {
      coat: '#334155',
      coatDark: '#1e293b',
      trim: '#dc2626',
      pants: '#cbd5e1',
      plume: '#ef4444',
      hat: '#7f1d1d',
      hatStyle: 'fez',
    },
  };
  const p = presets[unit.nationId] ?? {
    coat: flag,
    coatDark: '#1e293b',
    trim: '#f8fafc',
    pants: '#e2e8f0',
    plume: nation?.accentColor ?? '#facc15',
    hat: '#111827',
    hatStyle: 'shako'         ,
  };
  const pal: RegimentPalette = { ...p, flag, nation: unit.nationId };

  // Birlik türüne & ulusal elite göre özel tarihî üniforma / başlık dokunuşları
  const tid = unit.typeId;
  if (tid === 'militia' || tid === 'homeland_militia') {
    pal.coat = '#6e5c49';
    pal.coatDark = '#4e4134';
    pal.trim = '#a89a86';
    pal.pants = '#524940';
    pal.hat = '#4a3d31';
    pal.hatStyle = 'peasant';
  } else if (tid === 'fr_old_guard') {
    pal.hat = '#111827';
    pal.hatStyle = 'bearskin';
    pal.plume = '#ef4444';
    pal.trim = '#facc15';
  } else if (tid === 'pr_prussian_guard') {
    pal.hat = '#111827';
    pal.hatStyle = 'pickelhaube';
    pal.trim = '#facc15';
  } else if (tid === 'ot_hassa_infantry') {
    pal.coat = '#991b1b';
    pal.coatDark = '#7f1d1d';
    pal.trim = '#facc15';
    pal.hat = '#dc2626';
    pal.hatStyle = 'fez';
  } else if (tid === 'ru_imperial_grenadiers') {
    pal.hat = '#d97706';
    pal.hatStyle = 'mitre';
    pal.trim = '#facc15';
  } else if (tid === 'sw_carolean_guard') {
    pal.hat = '#0f172a';
    pal.hatStyle = 'tricorn';
    pal.trim = '#facc15';
  } else if (tid === 'it_bersaglieri') {
    pal.coat = '#007565';
    pal.hat = '#111827';
    pal.hatStyle = 'bersaglieri';
    pal.plume = '#18181b';
  } else if (tid === 'ru_cossack_cavalry') {
    pal.coat = '#1e3a5f';
    pal.hat = '#292524';
    pal.hatStyle = 'papakha';
    pal.plume = '#ef4444';
  } else if (tid === 'au_hungarian_hussars') {
    pal.coat = '#de2029';
    pal.trim = '#facc15';
    pal.plume = '#facc15';
  } else if (tid === 'sp_tercio_guard') {
    pal.coat = '#f8fafc';
    pal.trim = '#dc2626';
    pal.hatStyle = 'bicorne';
  }
  const d=dress[tid];pal.id=tid;
  if(d){pal.coat='#'+d[0];pal.coatDark='#'+d[1];pal.trim='#'+d[2];pal.kind=d[3]}
  else if(UNIT_TYPES[tid]?.group===7)pal.kind=tid==='heavy_cavalry'?'steel':tid==='armored_cavalry'?'spike':'helm';
  if(regalia[unit.nationId])continent(pal,unit.nationId,tid);if(unit.nationId==='britain')britKit(pal,tid);if(unit.nationId==='france')franceKit(pal,tid);if(unit.nationId==='ottoman')outfit(pal,tid);
  return pal;
}

/**
 * Ana yönlendirici: Her birim sınıfını ve alt türünü kendi eklemli 2.5B tasarımı, yürüyüşü ve vuruş animasyonuyla çizer.
 */
function drawArticulatedUnit(ctx: CanvasRenderingContext2D, unit: Unit, isFriendly: boolean, scale: number, pose: UnitPoseState): void {
  const def = UNIT_TYPES[unit.typeId];
  const pal = getNationArticulatedPalette(unit, isFriendly);
  const tier = def?.tier ?? 1;
  const tid = unit.typeId;
  const isNaval = def?.unitClass === 'naval' || Boolean(unit.embarked);

  ctx.save();
  // Karakterler sağa (+1) çizilir; sola (-1) bakarken yatay aynalanır
  ctx.scale(pose.facing, 1);

  if (isNaval) {
    drawArticulatedShip(ctx, pal, scale, pose, tid, tier, Boolean(unit.embarked));
  } else if (def?.unitClass === 'cavalry') {
    const isHeavy =
      Boolean(def.isHeavy) ||
      tid.includes('heavy') ||
      tid.includes('armored') ||
      tid.includes('cuirassier') ||
      tid.includes('imperial_cav') ||
      tid === 'fr_guard_cavalry';
    const isLancer = tid === 'lancer' || tid === 'ru_cossack_cavalry';
    drawArticulatedCavalry(ctx, pal, scale, pose, isHeavy, isLancer, tier);
  } else if (def?.unitClass === 'artillery') {
    drawArticulatedArtillery(ctx, pal, scale, pose, tid, tier);
  } else if (def?.unitClass === 'skirmisher') {
    drawArticulatedSkirmisher(ctx, pal, scale, pose, tier);
  } else if (def?.unitClass === 'depot') {
    drawArticulatedDepot(ctx, pal, scale, pose, tier);
  } else {
    const isMilitia = tid === 'militia' || tid === 'homeland_militia' || tid === 'trained_militia';
    drawArticulatedInfantry(ctx, pal, scale, pose, tier, isMilitia, Boolean(def?.isElite),pal.os&&pal.g===0&&pal.model!=='hassa');
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Yardımcı: Eklemli İnsan Askeri (2 parçalı IK bacak + karşı kol salınımı + tüfek)
// ---------------------------------------------------------------------------
function relief(c: CanvasRenderingContext2D, x: number, w: number, base: string) {
  const g=c.createLinearGradient(x,0,x+w,0);
  g.addColorStop(0,'#1a1b22'); g.addColorStop(.4,base); g.addColorStop(.72,base); g.addColorStop(1,'#231e21');
  return g;
}
function detail(c: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, h = r){
  c.fillStyle=color; c.beginPath(); c.ellipse(x,y,r,h,0,0,Math.PI*2); c.fill();
}
// Sınıfın ve ülkenin temel başlığını koruyan seviye ayrıntıları.
function dressRank(ctx: CanvasRenderingContext2D, s: number, y: number, t: number, p: RegimentPalette, scout = false){
  ctx.save();ctx.translate(0,y);ctx.scale(s,s);
  if(scout){
    ctx.fillStyle='#273e31';ctx.beginPath();ctx.moveTo(-3,-2);ctx.lineTo(-4.8,-.6);ctx.lineTo(3.8,-.8);ctx.lineTo(2,-2);ctx.fill();
    ctx.fillStyle='#667944';ctx.fillRect(-2.7,2.3,5.6,1.25);
  }
  if(t>=2){
    ctx.fillStyle=t===2?'#f7edce':t===3?'#7a99ad':'#e8af47';
    ctx.beginPath();ctx.roundRect(-3.15,-3.65,6.2,1.55,.7);ctx.fill();
    detail(ctx,'#5a3419',1.5,-2.91,.82);
    detail(ctx,t===4?'#ffdf72':p.plume,1.48,-3,.53);
    for(const x of [-3,3]){
      ctx.fillStyle=t===2?'#f1e6c7':'#ffcb62';ctx.fillRect(x-1.3,3.4,2.6,.94);
      if(t===4)for(let j=0;j<3;j++)ctx.fillRect(x-1.1+j*.8,4.2,.45,1.55);
    }
  }
  if(t===3){
    ctx.fillStyle='#1d2c37';ctx.fillRect(-2.9,-2.15,7,.72);
    detail(ctx,'#d8e4ea',-2,-5.8,.94,1.72);
  }
  if(t===4){
    ctx.strokeStyle='#ae702d';ctx.lineWidth=.67;ctx.beginPath();ctx.moveTo(-.6,-4);ctx.lineTo(-1.4,-8);ctx.stroke();
    for(let j=0;j<6;j++)detail(ctx,j%2?'#fff6d4':'#e8c989',-1-j*.55,-7-Math.sin(j*.6)*1.45,1.01,1.43);
    detail(ctx,'#c12e24',-.95,-5.9,.84);
    ctx.fillStyle='#fde29a';ctx.fillRect(-2.4,-4.9,4.9,.54);
  }
  ctx.restore();
}
// Yerel namlu koordinatlarında kısa alev ve yükselerek dağılan barut dumanı.
function powder(c: CanvasRenderingContext2D, x: number, y: number, size: number, flash: number, u: number, seed: number){
  if(flash<=0 && (u<=0 || u>=1))return;
  c.save();c.translate(x,y);c.scale(size,size);
  const alpha=c.globalAlpha;
  if(u>0 && u<1){
    const push=1-Math.exp(-6*u);
    for(let j=0;j<11;j++){
      const angle=j*2.4+seed;
      const dx=push*(3+j*.97)+u*2*Math.sin(angle*3);
      const dy=Math.sin(angle)*(1+u*5)-u*u*10-push*1.4;
      const radius=(.48+.22*(j%4)+4.9*u);
      c.globalAlpha=alpha*(.32-.013*j)*(1-u)**1.4;
      detail(c,j%3?'#eee9dc':'#bcbeb7',dx,dy,radius*1.24,radius);
    }
  }
  if(flash>0){
    c.globalAlpha=alpha*flash;
    const g=c.createRadialGradient(1,0,0,1,0,5);
    g.addColorStop(0,'#fffbd4');g.addColorStop(.29,'#ffb544cc');g.addColorStop(1,'#ff861100');
    c.fillStyle=g;c.fillRect(-4,-5,10,10);
    c.fillStyle='#fff6c2';c.beginPath();c.moveTo(0,-.7);
    for(let j=0;j<9;j++)c.lineTo((j%2?2:4+Math.sin(j+seed)*1.9)*flash,(j-4)*.47);
    c.lineTo(0,.7);c.fill();
  }
  c.restore();
}
// Oyun için yorumlanmış Osmanlı piyade kıyafetleri. Yerel ölçü birimi s.
function ottomanDress(c: CanvasRenderingContext2D, s: number, y: number, t: number, lead: boolean, head: boolean, flutter: number){
  const ink='#201c24',gold='#efba51',linen='#fff3d5';
  c.save();c.translate(0,y);c.scale(s,s);c.lineJoin='round';c.lineCap='round';
  function shape(d: string, fill: string | CanvasGradient, edge = ink, width = .32){
    const path=cachedPath(d);c.fillStyle=fill;c.fill(path);
    if(width){c.strokeStyle=edge;c.lineWidth=width;c.stroke(path)}
  }
  function seam(d: string, color: string, width = .36){
    c.strokeStyle=color;c.lineWidth=width;c.stroke(cachedPath(d))
  }
  function dye(a: string, b: string, d: string){
    const g=c.createLinearGradient(-4,0,3,0);g.addColorStop(0,a);g.addColorStop(.66,b);g.addColorStop(1,d);return g;
  }
  const metal=dye('#835326','#ffe39b','#b98034');
  if(head){
    if(t===1){
      shape('M-3 -1 Q-3 -5.4 0 -5 Q2 -5 3 -1Z','#8c3529');
      shape('M-3.4 -1 Q-4.2 -4 -1.9 -4 Q1 -3.1 3 -3 Q4 -2 3 -1.2 Q0 -1.5 -3.4 -1',dye('#90735c','#f4dfb9','#c49e77'));
      seam('M-3 -2 Q-1 -3 2.9 -3.1',linen,.59);
      shape('M-3 -1 L-3.6 2.6 -2 1.7 -1.8 -1Z','#af7951');
    }else if(t===2){
      shape('M-3.2 -1.3 L-2.4 -6 Q.5 -6.8 2.4 -6 L3 -1.4Z',dye('#75192a','#eb3531','#a91b23'));
      seam('M-3.2 -1.6 L3 -1.6','#132438',.87);
      seam('M.2 -6 Q-3.4 -7 -3.4 -2.8 L-3.5 .3',ink,.59);
      detail(c,'#16283c',-3.5,.1,.73,1.4);detail(c,gold,1.5,-2.2,.55);
    }else if(t===3){
      shape('M-3.2 -1 L-3.6 -5 Q-3.1 -7.7 .1 -7.3 Q3.8 -7.6 3.2 -4.3 L2.9 -1.5Z',dye('#0c1721','#364355','#131926'));
      shape('M-2.8 -6 Q0 -8.7 2.9 -6.3 L1.3 -5.5Z','#a02230');
      seam('M-3 -2 Q0 -1.4 3 -2.2',gold,.52);
      shape('M-.5 -3.8 L1.6 -5.2 2.6 -3.8 1.4 -2.4Z',metal);
      seam('M-2 -4 Q-3.7 -9 -6 -8','#e5ecdb',1.05);
    }else{
      shape('M-2.9 -1.4 Q-4 -7 -.6 -7.4 Q2 -8 3 -1.6Z',dye('#68152a','#e02534','#842039'));
      shape('M-3.7 -1 Q-5.2 -4.6 -2 -5 Q1 -3.9 3 -4.4 Q4.7 -3 3 -1.2 Q0 -2 -3.7 -1Z',dye('#ad8861','#fff6dc','#dbc494'));
      seam('M-3.4 -1.3 Q-1 -4 3 -4.2',linen,.84);
      seam('M-3.3 -1.1 Q0 -2 3 -1.45',gold,.55);
      if(lead){
        shape('M1 -4 Q-4 -14 -9 -9 Q-5 -10 -2 -5Z','#a51026');
        shape('M1 -4 Q-1 -15 -8 -12 Q-4 -12 -2 -6Z',dye('#bf9764','#fff7d5','#e5d7af'));
        seam('M1 -4 Q-2 -11 -6 -11.5',gold,.38);
        detail(c,'#482026',1.22,1.88,1.25,.68);
      }else seam('M1 -4 Q0 -9 -3 -9',linen,1.4);
      detail(c,gold,1,-3.86,1.08,1.5);detail(c,'#007363',1,-3.86,.58,.9);
    }
  }else{
    // Origin at hip. Coat tails and cloak move independently of the boots.
    if(t===4&&lead){
      c.save();c.translate(-2,-9);c.rotate(flutter);
      shape('M0 0 Q-4 2 -5.3 9 L-9 14 Q-3 12.6 2 14 L3 .3Z',dye('#651024','#c51b31','#551226'));
      seam('M-7.8 13.3 Q-3.3 12 1 13.3',gold,.48);seam('M-1 2 Q-2 7 -5 11','#ee5447',.5);c.restore();
    }
    const fabric=t===1?dye('#513730','#ad7450','#643d2c'):t===2?dye('#721425','#d52c2b','#92212a'):t===3?dye('#111e36','#24486c','#112544'):dye('#072624','#00705d','#062e32');
    shape(t===1?'M-3.8 -8 Q-3 -10 2.8 -9 L3.8 -7 3 -1 4 1 -4 1Z':t===2?'M-4 -9 L3.5 -9 3 -.4 4 2.1 0 1 -4.1 2Z':'M-4.2 -9 Q-1 -10 3.9 -9 L3 -2 4.7 3.1 1.1 2.6 .2 .3 -1 3 -5 3.5 -3.2 -1Z',fabric);
    if(t===1){
      shape('M-2 -9 L1 -4 2 -9Z',linen);seam('M-2.9 -8 L2.4 -1','#56341d',1.13);
      seam('M-3 0 L3 -.4','#a42321',1.8);
    }else if(t===2){
      seam('M-3 -8.7 L2.6 -1 M3 -8.7 L-2.8 -1',linen,1.14);
      seam('M-3 0 H3','#152940',1.46);
    }else{
      seam('M-3 -9 L2.7 -9',t===3?'#d84332':gold,1.13);
      seam('M.4 -8 L.4 .5',gold,.41);
      for(let j=0;j<5;j++){
        const yy=-7.7+j*1.24;
        if(t===4)seam('M-2.6 '+yy+' q2.8 1.1 5.2 0',gold,.44);
        detail(c,t===3?'#c7dae7':linen,1,yy+.18,.27);
      }
      if(t===3)seam('M2 -8.4 L-3 -.5','#985533',1.15);
      seam('M-3.1 -.2 H3.1',t===3?'#181826':'#cd2332',1.63);
      for(const x of [-3.2,3.2]){
        detail(c,t===3?'#d14831':gold,x,-8.48,1.49,.77);
        if(t===4)for(let n=-1;n<2;n++)seam('M'+(x+n*.7)+' -8 v1.48',gold,.47);
      }
    }
    shape('M-.45 -1 H1.45 V.25 H-.45Z',metal);
    if(t!==4)shape('M-4.8 -2.1 H-2.1 V.4 H-4.8Z','#44261b');
  }
  c.restore();
}

function regimentalHat(c: CanvasRenderingContext2D, s: number, y: number, p: RegimentPalette, t: number, chief = false, scout = false){
  const n=p.nation, gold=t===1?'#af8851':t===2?'#dedac6':'#ffd06c',ink='#131925';
  const high=t>2, guard=t===4,accent=p.plume;
  c.save();c.translate(0,y);c.scale(s,s);
  const shape=(d: string, color: string | CanvasGradient)=>{
    const path=cachedPath(d);c.fillStyle=color;c.fill(path);c.lineWidth=.32;c.strokeStyle='#121622';c.stroke(path)
  };
  const line=(d: string, color: string, width = .45)=>{
    c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.stroke(cachedPath(d))
  };
  const felt=relief(c,-3,6,t===1?p.coatDark:'#354154');
  if(scout&&t<3){
    shape('M-5 -1 L-3 -2 Q-3 -6 2 -5 L3 -2 5 -1Z',felt);
    line('M-3 -2 L2 -2.6',p.trim);
    if(t===2)line('M-2 -3 Q-5 -8 -6 -5',accent,1.2);
  }else if(n==='spain'||n==='sweden'||(chief&&n==='france')){
    shape(n==='sweden'?'M-5 -4 L-2 -3 0 -6 3 -3 5 -4 3 -1 -3 -1Z':'M-5 -1 Q-1 -9 5 -1Z',felt);
    line(n==='sweden'?'M-4 -3 L0 -1.8 4 -3':'M-4 -1.7 Q0 -7 4 -1.7',gold,.64);
    if(high)detail(c,accent,-1,-4.7,1.3,1.6);
  }else if((n==='france'&&guard)||(n==='britain'&&high)||p.hatStyle==='papakha'){
    c.fillStyle=relief(c,-3,6,'#30313a');c.beginPath();c.roundRect(-3.38,-8.7,6.47,7.6,2.3);c.fill();
    for(let i=0;i<8;i++)detail(c,'#20212c',-2.85+i*.73,-7.7-Math.sin(i*.44),.59,.75);
    line('M-2.9 -5 Q1 0 3 -3',gold);
    if(n==='france')shape('M-1 -4 L2 -4 2 -2 -1 -2Z','#c39a4e');
    detail(c,n==='france'?'#df322d':'#fff1cf',-3,-6.4,.88,2.36);
  }else if(n==='russia'&&high){
    shape('M-3 -1 L-2.9 -5 0 -9 3 -5 3 -1Z',relief(c,-3,6,'#f2bc53'));
    shape('M-1 -3 L0 -6 1.6 -3Z','#b83127');detail(c,linenColor,0,-9,.84);
  }else if(n==='italy'&&t>=2){
    shape('M-5 -2 Q-4 -3 -3 -3 Q-2 -7 2 -5 L3 -3 5 -2Z','#253133');
    for(let j=0;j<t+1;j++)line('M-2 -3 Q-5 '+(-9+j)+' '+(-7+j*.45)+' '+(-5+j*.87),j%2?'#1c2d2d':'#101622',1.1);
    detail(c,'#ea3e30',-2,-3,.68);
  }else if(n==='austria'||n==='rhine'||(n==='prussia'&&high)){
    shape('M-3.4 -1 Q-3.5 -6 0 -5.9 Q3 -6 3 -1Z',felt);
    if(n==='prussia')shape('M-1 -5 L0 -9 1 -5Z',gold);
    else line('M-3.6 -3 Q-2 -8 2 -5.3',n==='rhine'?'#dadeee':'#e7a623',high?2.2:1.33);
    line('M-3 -1.7 H4',gold,.58);
  }else{
    shape(t===1?'M-3 -1 L-2.6 -4.5 2 -5 3 -1Z':'M-3 -1 L-3.6 -6.7 3.3 -6.7 2.9 -1Z',felt);
    if(t>1){line('M-3 -6 L3 -6',gold,.55);detail(c,accent,-1.9,-7.5,.91,high?2.12:1.15)}
  }
  line('M-2 -1.6 L3.7 -1.4',ink,.63);
  detail(c,gold,1.15,-2.59,.67,t===1?.48:.92);
  if(chief){
    line('M.2 -4 Q-2 -12 -7 -10',linenColor,1.8);
    line('M.2 -4 Q-2 -10 -6 -8',accent,1.05);
    detail(c,gold,.1,-4.2,.9);
  }
  c.restore();
}
const linenColor='#fff2cd';

function drawSoldierFigure(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, pal: RegimentPalette, opts: any): void {
  const crouch = opts.crouch ?? 0;
  const aim = opts.aim ?? 0;
  const recoil = opts.recoil ?? 0;
  const weight = opts.walkWeight ?? 0;
  const phaseRad = opts.stridePhase * Math.PI * 2;
  // Faz mesafeye bağlıdır. Çift destek geçişinde kalça hafifçe alçalır.
  const walkBob = weight * (.235*Math.cos(phaseRad*2-.53)-.06)*s;
  const hipY = y + crouch * 3.5*s + walkBob;
  ctx.save();
  ctx.translate(x,0);
  const upperLen = (4.41 + weight*.17)*s;
  const lowerLen = upperLen;
  const absDx = Math.abs(opts.dirX ?? 1);
  const dySlope = opts.dirY ?? 0;

  for (const side of [-1, 1] as const) {
    const f = ((opts.stridePhase + (side===1?.5:0))%1+1)%1;
    const contact=.575;
    const swing=Math.max(0,(f-contact)/(1-contact));
    const advance=easePose(swing);
    const lift= Math.sin(Math.PI*swing)**2 * (1.24-.48*swing);
    const toeOff=easePose((f-.425)/.17)*(1-easePose((f-.595)/.225));
    const heel=easePose((f-.845)/.155) + (1-easePose(f/.083));
    const roll=weight*(.59*toeOff-.21*heel);
    // Yere basan ayağın yatay hareketi gövdenin hızını dengeler.
    const shift=weight*s*16.0*(contact*.5-f+advance);
    const fx=shift*absDx+side*(1.1-.5*weight)*s+crouch*(side>0?2.6:-2.2)*s
       + Math.max(0,1-Math.cos(roll))*1.7*s;
    const fy=y+8.6*s+shift*dySlope*.32-s*(weight*lift+Math.max(0,Math.sin(roll))*1.7);
    const hx = side * 0.9 * s;
    const hy = hipY;
    const dx = fx - hx;
    const dy = fy - hy;
    const dist = Math.max(0.01, Math.min(upperLen + lowerLen - 0.1 * s, Math.hypot(dx, dy)));
    const bend = Math.sqrt(Math.max(0, upperLen * upperLen - (dist * dist) / 4));
    // Diz öne bükülür
    const kx = (fx + hx) * 0.5 + (bend * dy) / dist;
    const ky = (fy + hy) * 0.5 - (bend * dx) / dist;

    // Üst bacak (pantolon)
    ctx.strokeStyle = side > 0 ? pal.pants : '#94a3b8';
    ctx.lineWidth = 2.22 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(kx, ky);
    ctx.stroke();

    // Alt bacak & çizme
    ctx.strokeStyle = side > 0 ? '#1e293b' : '#0f172a';
    ctx.lineWidth = 1.86 * s;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();

    ctx.save();
    ctx.translate(fx,fy);ctx.rotate(roll);ctx.scale(s,s);
    ctx.fillStyle=side>0?'#18202c':'#111722';
    ctx.beginPath();ctx.moveTo(-.84,-.84);ctx.lineTo(.52,-.84);
    ctx.quadraticCurveTo(.96,-.26,1.72,-.22);
    ctx.quadraticCurveTo(2.29,-.13,2.18,.52);ctx.lineTo(-.84,.52);ctx.fill();
    ctx.fillStyle='#080e16';ctx.fillRect(-.86,.43,3.07,.41);ctx.fillRect(-.86,.81,.91,.17);
    ctx.restore();
  }

  // 3) Gövde / Üniforma Ceketi (ülke renginde + çapraz kayış + apolet)
  const torsoTopY = hipY - 9.2 * s;
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(weight * (.036 + .009*Math.sin(phaseRad)) - recoil*.079);
  ctx.translate(0, -hipY);

  if(opts.ottoman) ottomanDress(ctx,s,hipY,opts.tier,!!opts.leader,false,opts.wind??0);
  else {
  ctx.fillStyle = relief(ctx,-3.6*s,7.2*s,opts.isSkirmisher ? pal.coatDark : pal.coat);
  
  ctx.beginPath();
  ctx.roundRect(-3.6 * s, torsoTopY, 7.2 * s, 9.6 * s, 1.8 * s);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  if(opts.tier>=3){
    ctx.save();ctx.translate(0,torsoTopY);ctx.scale(s,s);
    ctx.fillStyle=opts.tier===4?'#812829':'#283850';
    ctx.beginPath();ctx.moveTo(-2,1);ctx.lineTo(-5.5,1);ctx.lineTo(-6.7-weight*Math.sin(phaseRad),10);ctx.lineTo(-3.1,9);ctx.fill();
    ctx.fillStyle=opts.tier===4?'#f2c873':'#a5bcd2';ctx.fillRect(-6,8.65,2.9,.58);
    if(opts.tier===4)for(let j=0;j<4;j++)ctx.fillRect(-2.6,2+j*1.35,5.2,.43);
    ctx.restore();
  }
  // Çapraz beyaz/altın kayış & düğme şeridi (milislerde çapraz kayış yok!)
  if (!opts.isMilitia) {
    ctx.strokeStyle = opts.isElite ? '#facc15' : pal.trim;
    ctx.lineWidth = (opts.isElite ? 1.3 : 1.15) * s;
    ctx.beginPath();
    ctx.moveTo(-2.8 * s, torsoTopY + 1.0 * s);
    ctx.lineTo(2.6 * s, hipY - 1.2 * s);
    ctx.moveTo(2.6 * s, torsoTopY + 1.0 * s);
    ctx.lineTo(-2.6 * s, hipY - 1.2 * s);
    ctx.stroke();

    // Apolet (yüksek çağ/elitlerde altın)
    ctx.fillStyle = opts.tier >= 3 || opts.isElite ? '#facc15' : pal.trim;
    ctx.beginPath();
    ctx.arc(-3.2 * s, torsoTopY + 1.4 * s, 1.35 * s, 0, Math.PI * 2);
    ctx.arc(3.2 * s, torsoTopY + 1.4 * s, 1.35 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(0,hipY); ctx.scale(s,s);
  ctx.fillStyle='#381f19';ctx.fillRect(-3.7,-1.7,7.4,1.45);
  ctx.fillStyle='#ffce69';ctx.fillRect(-.4,-1.8,2.1,1.55);
  ctx.fillStyle='#733b21';ctx.fillRect(.1,-1.45,1.1,.8);
  ctx.fillStyle='#412823';ctx.beginPath();ctx.roundRect(-5,-8.3,2.7,6.3,.65);ctx.fill();
  ctx.fillStyle='#ca9557';ctx.fillRect(-4.7,-7.65,.45,4.6);
  ctx.fillStyle='#fff2ca';ctx.fillRect(-3,-9,5.9,.64);
  ctx.restore();
  }
  if(!opts.ottoman){
    ctx.save();ctx.translate(0,hipY);ctx.scale(s,s);
    if(opts.leader||opts.isSkirmisher){
      ctx.save();ctx.translate(-2,-8);ctx.rotate(opts.wind??0);
      ctx.fillStyle=opts.leader?pal.flag:opts.tier===1?'#846141':opts.tier===2?'#4c6543':opts.tier===3?'#33443e':'#154738';
      ctx.beginPath();ctx.moveTo(-1,0);ctx.lineTo(-3,-.5);ctx.lineTo(-4-opts.tier,8+opts.tier);ctx.lineTo(-1,9);ctx.fill();
      ctx.strokeStyle=opts.tier===4?'#ffc758':'#332a23';ctx.lineWidth=.54;ctx.stroke();ctx.restore();
    }
    if(opts.tier>=2){
      ctx.fillStyle=opts.tier===2?pal.trim:'#eab655';ctx.fillRect(-3.2,-9.2,6.4,.7);
      if(opts.tier>=3)for(let side of [-1,1])detail(ctx,opts.leader?'#ffe393':pal.plume,side*3.35,-8,1.35,.8);
    }
    if(opts.isSkirmisher){
      ctx.fillStyle=opts.tier>=3?'#51665a':'#89684b';ctx.fillRect(-3.5,-8.9,7.2,1.8);
      for(let j=0;j<4;j++){ctx.fillStyle='#d6a467';ctx.fillRect(-2.7+j*1.24,-2-j*1.26,.72,1.69)}
    }
    ctx.restore();
  }
  if(pal.continental)euroDress(ctx,s,hipY,pal,opts.wind??0);if(pal.uk)britDress(ctx,s,hipY,pal,opts.wind??0);if(pal.fr)frenchDress(ctx,s,hipY,pal,opts.wind??0);if(pal.os)osBody(ctx,s,hipY,pal,opts.wind??0);
  // Serbest kol, aynı taraftaki bacağın ters yönünde salınır.
  if (weight>0 || opts.noRifle) {
    ctx.save();ctx.translate(-2.45*s,torsoTopY+1.68*s);ctx.scale(s,s);
    if(!opts.noRifle)ctx.globalAlpha*=easePose(weight/.26);
    const swing=weight*Math.cos(phaseRad-.21);
    const arm=-.36*swing-.025;
    const elbowX=-3.55*Math.sin(arm), elbowY=3.55*Math.cos(arm);
    const forearm=arm-.28+.06*weight*Math.sin(phaseRad);
    const handX=elbowX-3.32*Math.sin(forearm), handY=elbowY+3.32*Math.cos(forearm);
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(elbowX,elbowY);ctx.lineTo(handX,handY);
    ctx.strokeStyle='#16232a';ctx.lineWidth=2.34;ctx.stroke();
    ctx.strokeStyle=opts.isSkirmisher?pal.coatDark:pal.coat;ctx.lineWidth=1.76;ctx.stroke();
    ctx.translate(handX,handY);ctx.rotate(forearm);
    ctx.fillStyle=pal.trim;ctx.fillRect(-.92,-.62,1.84,.48);
    detail(ctx,'#e2ac7e',0,.68,.72,.93);ctx.restore();
  }

  // 4) Kafa & Ulusal Şapka / Fes / Şako / Ayı Postu
  const headY = torsoTopY - 3.0 * s;
  ctx.save();ctx.translate(0,headY);ctx.scale(s,s);
  detail(ctx,'#2c1b1a',0,0,2.94,2.8);
  detail(ctx,'#c87a4e',.57,.1,2.47,2.63);
  detail(ctx,'#ffcd94',1.32,.25,1.68,2.17);
  ctx.fillStyle='#ffcf9c';ctx.fillRect(2.65,-.1,.88,.9);
  ctx.fillStyle='#41221e';ctx.fillRect(1.16,-.77,1.72,.37);
  detail(ctx,'#211718',2.27,-.13,.3,.41);
  detail(ctx,'#44231c',2.1,1.29,1.25,.38);
  detail(ctx,'#43271e',-1.08,-.32,.91,1.65);
  detail(ctx,'#e49b6f',-.67,.52,.61,.8);
  ctx.restore();
  if(insignia(ctx,s,headY,pal,opts.leader)){}else if(opts.ottoman||pal.nation==='ottoman') ottomanDress(ctx,s,headY,opts.tier,!!opts.leader,true,0);
  else if(pal.nation&&pal.nation!=='serbia'&&!opts.isMilitia)regimentalHat(ctx,s,headY,pal,opts.tier,opts.leader,opts.isSkirmisher);
  else {
  ctx.fillStyle = relief(ctx,-3*s,6*s,pal.hat);
  if (pal.hatStyle === 'fez') {
    // Osmanlı fesi / kavuk + altın püskül
    ctx.beginPath();
    ctx.moveTo(-2.6 * s, headY - 1.2 * s);
    ctx.lineTo(2.8 * s, headY - 1.2 * s);
    ctx.lineTo(2.1 * s, headY - 5.2 * s);
    ctx.lineTo(-2.0 * s, headY - 5.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.0 * s;
    ctx.beginPath();
    ctx.moveTo(0, headY - 5.0 * s);
    ctx.lineTo(-2.2 * s, headY - 2.6 * s);
    ctx.stroke();
  } else if (pal.hatStyle === 'bearskin') {
    // Britanya uzun ayı postu başlık
    ctx.beginPath();
    ctx.roundRect(-2.7 * s, headY - 7.8 * s, 5.6 * s, 6.8 * s, 2.4 * s);
    ctx.fill();
    ctx.fillStyle = pal.plume;
    ctx.fillRect(-3.1 * s, headY - 6.5 * s, 1.1 * s, 3.8 * s);
  } else if (pal.hatStyle === 'bicorne') {
    // İspanya / Napolyon iki köşeli şapka
    ctx.beginPath();
    ctx.moveTo(-4.4 * s, headY - 1.4 * s);
    ctx.quadraticCurveTo(0, headY - 6.8 * s, 4.6 * s, headY - 1.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.plume;
    ctx.beginPath();
    ctx.arc(0.4 * s, headY - 3.6 * s, 1.1 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (pal.hatStyle === 'helm') {
    // Avusturya / Ren sorguçlu miğfer
    ctx.beginPath();
    ctx.arc(0.2 * s, headY - 1.8 * s, 3.1 * s, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = pal.plume;
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.arc(0.2 * s, headY - 3.4 * s, 2.6 * s, Math.PI * 1.15, Math.PI * 1.9);
    ctx.stroke();
  } else if (pal.hatStyle === 'pickelhaube') {
    // Prusya Muhafızları: sivri pirinç uçlu Pickelhaube miğferi
    ctx.beginPath();
    ctx.arc(0.2 * s, headY - 1.5 * s, 3.0 * s, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(0.2 * s, headY - 4.3 * s);
    ctx.lineTo(0.2 * s, headY - 7.6 * s);
    ctx.stroke();
  } else if (pal.hatStyle === 'mitre') {
    // Rus İmparatorluk Grenadyeleri: yüksek pirinç alınlıklı Mitre şapkası
    ctx.beginPath();
    ctx.moveTo(-2.6 * s, headY - 1.2 * s);
    ctx.lineTo(2.8 * s, headY - 1.2 * s);
    ctx.lineTo(0.3 * s, headY - 8.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-1.4 * s, headY - 4.4 * s, 3.0 * s, 2.2 * s);
  } else if (pal.hatStyle === 'tricorn') {
    // İsveç Karolean: üç köşeli tricorn şapka
    ctx.beginPath();
    ctx.moveTo(-4.6 * s, headY - 1.4 * s);
    ctx.lineTo(0.2 * s, headY - 5.4 * s);
    ctx.lineTo(4.8 * s, headY - 1.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 0.8 * s;
    ctx.stroke();
  } else if (pal.hatStyle === 'bersaglieri') {
    // İtalya Bersaglieri: geniş kenarlı + uzun siyah tüylü şapka
    ctx.fillRect(-4.2 * s, headY - 2.2 * s, 8.4 * s, 1.3 * s);
    ctx.beginPath();
    ctx.arc(0.2 * s, headY - 2.2 * s, 2.6 * s, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(-1.0 * s, headY - 3.6 * s);
    ctx.quadraticCurveTo(-5.2 * s, headY - 4.4 * s, -5.8 * s, headY + 0.8 * s);
    ctx.stroke();
  } else if (pal.hatStyle === 'peasant') {
    // Gönüllü Milis: sade kasket / başlık
    ctx.beginPath();
    ctx.arc(0.2 * s, headY - 1.4 * s, 2.8 * s, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-2.4 * s, headY - 1.6 * s, 6.0 * s, 1.0 * s);
  } else {
    // Klasik 19. yy Şako + tüy sorguç
    ctx.fillRect(-2.6 * s, headY - 5.8 * s, 5.4 * s, 4.6 * s);
    ctx.fillStyle = '#090d16';
    ctx.fillRect(-2.6 * s, headY - 1.6 * s, 6.6 * s, 1.0 * s);
    ctx.fillStyle = pal.plume;
    ctx.beginPath();
    ctx.ellipse(0.4 * s, headY - 7.1 * s, 1.1 * s, 2.1 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();ctx.translate(0,headY);ctx.scale(s,s);
  ctx.fillStyle='#3b251d';ctx.fillRect(-2.7,-1.78,5.9,.72);
  ctx.fillStyle='#ffcd69';ctx.fillRect(-2.6,-2.09,5.6,.38);
  detail(ctx,'#e4a63c',1.18,-2.45,.67,.83);
  detail(ctx,'#fff1a2',1,-2.7,.24);
  if(pal.hatStyle==='fez'){
    ctx.strokeStyle='#202236';ctx.lineWidth=.58;ctx.beginPath();ctx.moveTo(0,-5);
    ctx.quadraticCurveTo(-3,-6,-3.6,-2.7);ctx.stroke();detail(ctx,'#172e44',-3.6,-2.25,.58,1.15);
  }
  ctx.restore();
  dressRank(ctx,s,headY,opts.tier,pal,opts.isSkirmisher);
  }
  if(opts.leader){
    const signal=easePose((aim-.12)/.55);
    ctx.save();ctx.translate(2*s,torsoTopY+2.4*s);ctx.scale(s,s);
    ctx.rotate(-1.04+.96*signal+.056*weight*Math.sin(phaseRad));
    ctx.strokeStyle=opts.ottoman?'#063329':pal.coat;ctx.lineWidth=2.38;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(4.8,1);ctx.lineTo(6,0);ctx.stroke();
    detail(ctx,'#f0c28b',6,0,.96);
    ctx.strokeStyle='#e6ae4f';ctx.lineWidth=.74;ctx.beginPath();ctx.moveTo(6.9,-1.92);ctx.lineTo(6.9,1.75);ctx.stroke();
    ctx.beginPath();ctx.moveTo(7,-.7);ctx.quadraticCurveTo(14,0,19,-3.8);ctx.quadraticCurveTo(16,.7,7,.74);
    ctx.fillStyle='#f4fbff';ctx.fill();ctx.strokeStyle='#546575';ctx.lineWidth=.32;ctx.stroke();ctx.restore();
  }
  // 5) Eklemli Kol + Tüfek & Süngü (omuzda ↔ yatay nişan ↔ geri tepme)
  if (!opts.noRifle) {
    const shY = torsoTopY + 2.5 * s;
    const rest = (!opts.isSkirmisher?[-.82,-.55,-1.09,-.78,-1.28][opts.tier]??-.82:-.82)*(1-aim)+aim*(-.04-recoil*.057);
    const carry=opts.isSkirmisher?-.49:opts.ottoman?[-1.13,-.76,-1.17,-.99,-1.35][opts.tier]??-1.13:-1.13;
    const rifleAngle=rest+weight*(carry-rest+.012*Math.sin(phaseRad*2-.45));
    ctx.save();
    ctx.translate((1.2-recoil*.56+weight*2.6+(opts.ottoman?2.65*(1-aim)*(1-weight):0))*s,shY+weight*2.2*s);
    ctx.rotate(rifleAngle);

    // Tüfek kabzası avuçta, dirsek gövdeye yakın.
    if(weight>0){
      ctx.save();ctx.globalAlpha*=weight;
      ctx.strokeStyle=pal.coatDark;ctx.lineWidth=1.68*s;
      ctx.beginPath();ctx.moveTo(.8*s,-1.1*s);ctx.lineTo(-1.8*s,-1.35*s);ctx.lineTo(-.88*s,.25*s);ctx.stroke();ctx.restore();
    }
    // Ön kol
    ctx.strokeStyle = opts.isSkirmisher ? pal.coatDark : pal.coat;
    ctx.lineWidth = 2.1 * s;
    ctx.beginPath();
    ctx.moveTo(-0.5 * s, 0);
    ctx.lineTo((4.2-4.85*weight) * s, 0.8 * s);
    ctx.stroke();

    // Ahşap tüfek dipçiği & namlu
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(-3.5 * s, 0.8 * s);
    ctx.lineTo(7.5 * s, 0);
    ctx.stroke();

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.35 * s;
    ctx.beginPath();
    ctx.moveTo(4.0 * s, -0.3 * s);
    ctx.lineTo(13.5 * s, -0.5 * s);
    ctx.stroke();

    ctx.save();ctx.scale(s,s);
    ctx.fillStyle='#3f2b21';ctx.fillRect(-2,-1,14.6,.9);
    ctx.fillStyle='#f4e4c5';ctx.fillRect(0,-1,12.5,.28);
    ctx.fillStyle='#c99040';for(const x of [2,7,11.5])ctx.fillRect(x,-1.2,.65,1.94);
    detail(ctx,'#f7c590',4.7-5.58*weight,.48,.91,1.02);
    ctx.restore();
    if(opts.tier>=3){
      ctx.fillStyle='#27303a';ctx.fillRect(4*s,-1.46*s,9.4*s,.77*s);
      if(opts.isSkirmisher){
        ctx.fillStyle='#161f26';ctx.fillRect(.25*s,-2.45*s,6*s,1.28*s);
        ctx.fillStyle='#e1b966';ctx.fillRect(5*s,-2.6*s,1.1*s,1.56*s);
      }
    }
    // Parlak çelik süngü (piyade için; gönüllü milislerde süngü yok!)
    if (!opts.isSkirmisher && !opts.isMilitia && !(opts.ottoman&&opts.tier===1)) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.moveTo(12.2 * s, 0.4 * s);
      ctx.lineTo(17.5 * s, 0.2 * s);
      ctx.stroke();
    }

    if((pal.os||pal.fr||pal.uk||pal.continental)&&opts.isSkirmisher&&opts.tier>=2){
      ctx.fillStyle='#252e30';ctx.fillRect(13*s,-1*s,(opts.tier+1)*s,1.2*s);ctx.fillStyle='#d1b477';ctx.fillRect((13+opts.tier)*s,-1.25*s,.6*s,1.5*s)
    }
    powder(ctx,((pal.os||pal.fr||pal.uk||pal.continental)&&opts.isSkirmisher&&opts.tier>=2?14+opts.tier:12.5)*s,-.63*s,s,opts.muzzleFlash??0,opts.smoke??0,x/s);
    ctx.restore();
  }

  ctx.restore(); // gövde eğimi
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1) PİYADE & MİLİS & ELİT MUHAFIZ (3 askerlik düzenli hat veya düzensiz milis)
// ---------------------------------------------------------------------------
function easePose(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x*x*(3-2*x);
}

function volley(p: number, offset: number) {
  const age = p - (0.34 + offset * 0.105);
  return {
    recoil: easePose(age / 0.038) * (1 - easePose((age - 0.038) / 0.18)),
    muzzleFlash: age < 0 ? 0 : 1 - easePose(age / 0.044),
    smoke: age < 0 ? 0 : Math.min(1, age / 0.56)
  };
}

function drawArticulatedInfantry(ctx: CanvasRenderingContext2D, pal: RegimentPalette, s: number, pose: UnitPoseState, tier: number, isMilitia = false, isElite = false, ottoman = false): void {
  const positions = isMilitia
    ? [
        { x: -7.5 * s, y: -2.0 * s, phaseOff: 0, front: false },
        { x: 1.5 * s, y: -3.2 * s, phaseOff: 0.35, front: false },
        { x: 7.0 * s, y: 2.0 * s, phaseOff: 0.6, front: true },
      ]
    : [
        { x: -8.5 * s, y: -3.5 * s, phaseOff: 0, front: false },
        { x: -0.5 * s, y: -1.0 * s, phaseOff: 0.14, front: false },
        { x: 7.5 * s, y: 1.5 * s, phaseOff: 0.28, front: true },
      ];

  const baseStride = pose.stride ?? pose.t / (Math.PI * 2);
  const w = pose.phase === 'march' ? pose.weight ?? 1 : 0;

  for (const pos of positions) {
    let crouch = 0;
    let aim = 0.08;
    let recoil = 0;
    let muzzleFlash = 0, smoke = 0;

    if (pose.phase === 'march') {
      aim = .06;
    } else if (pose.phase === 'attack') {
      const p = pose.t;
      const brace = easePose(p / 0.25) * (1 - easePose((p - 0.68) / 0.32));
      crouch = tier===4 ? .06*brace : pos.front ? 0.85 * brace : 0.1 * brace;
      aim = 0.06 + 0.94 * brace;
      ({recoil, muzzleFlash, smoke} = volley(p, pos.phaseOff*((pal.os||pal.fr||pal.uk||pal.continental)?(isMilitia?1.95:[0,1.6,1,.46,.08][tier]):1)));
    } else {
      aim = 0.06 + (pose.nowMs > 0 ? Math.sin(pose.nowMs * 0.0022 + pose.seed + pos.phaseOff) * 0.04 : 0);
    }

    const leader=tier===4&&pos.front&&!isMilitia;
    const wardrobe=ottoman?{...pal,coat:['','#97613e','#bd2631','#203d61','#005345'][tier],pants:['','#dad0b6','#203450','#546683','#f1e1be'][tier]}:pal;
    const size=ottoman?[1,.93,.962,.995,1.03][tier]:(isElite?1.02:.96);
    const px=pos.x*((pal.os||pal.fr||pal.uk||pal.continental)?[0,1.44,1.29,1.19,1.13][tier]:tier===1?1.18:1.24);
    const py=(pal.fr||pal.os||pal.uk||pal.continental)&&pal.g===6?pos.y*(tier===1?1.6:.74):(pal.fr||pal.os||pal.uk||pal.continental)&&tier===2?pos.y*.55:tier===4?(leader?2.7:-2.1)*s:pos.y;
    drawSoldierFigure(ctx,px,py,s*size,wardrobe,{
      ottoman,leader,noRifle:leader,wind:.051*Math.sin(pose.nowMs*.0035)+.21*w,

      stridePhase: baseStride + pos.phaseOff*((pal.os||pal.fr||pal.uk||pal.continental)?(isMilitia?.29:.27/tier):isMilitia?.21:.077),
      walkWeight: w,
      dirX: pose.dirX,
      dirY: pose.dirY,
      crouch,
      aim,
      recoil:leader?0:recoil,
      muzzleFlash, smoke,
      tier,
      isMilitia,
      isElite,
    });
  }
}

// ---------------------------------------------------------------------------
// 2) AVCI / NİŞANCI (2 çevik nişancı — hızlı IK koşu & çömelerek keskin atış)
// ---------------------------------------------------------------------------
function drawArticulatedSkirmisher(ctx: CanvasRenderingContext2D, pal: RegimentPalette, s: number, pose: UnitPoseState, tier: number): void {
  const positions = [
    { x: -7.0 * s, y: -2.0 * s, off: 0 },
    { x: 6.5 * s, y: 1.5 * s, off: 0.32 },
  ];
  const baseStride = pose.stride ?? pose.t / (Math.PI * 2);
  const w = pose.phase === 'march' ? pose.weight ?? 1 : 0;

  for (const pos of positions) {
    let crouch = 0.35;
    let aim = 0.45;
    let recoil = 0;
    let muzzleFlash = 0, smoke = 0;

    if (pose.phase === 'march') {
      crouch = .35-.13*w;
      aim = .45-.1*w;
    } else if (pose.phase === 'attack') {
      const p = pose.t;
      const brace = easePose(p / 0.24) * (1 - easePose((p - 0.68) / 0.32));
      crouch = 0.35 + 0.5 * brace;
      aim = 0.45 + 0.55 * brace;
      ({recoil, muzzleFlash, smoke} = volley(p, pos.off));
    } else {
      crouch = 0.35 + (pose.nowMs > 0 ? Math.sin(pose.nowMs * 0.0026 + pose.seed + pos.off) * 0.06 : 0);
      aim = 0.45 + (pose.nowMs > 0 ? Math.sin(pose.nowMs * 0.002 + pose.seed) * 0.08 : 0);
    }

    if(pal.os||pal.fr||pal.uk||pal.continental){crouch+=([0,-.13,0,.26,.14][tier])*(1-w)*(pos.off?1:.2);aim+=(1-aim)*(.09*tier-.25)*(1-w)}
    drawSoldierFigure(ctx, pos.x*((pal.os||pal.fr||pal.uk||pal.continental)?1.38:1), pos.y, s * 1.02, pal, {
      stridePhase: baseStride + pos.off*.32,
      walkWeight: w,
      dirX: pose.dirX,
      dirY: pose.dirY,
      crouch,
      aim,
      recoil,
      muzzleFlash, smoke,
      tier,
      wind:.19*w+.04*Math.sin(pose.nowMs*.003+pos.off),isSkirmisher: true,
    });
  }
}

// ---------------------------------------------------------------------------
// 3) SÜVARİ (2 eklemli savaş atı + kılıç/mızraklı süvari — dörtnala & kılıç darbesi!)
// ---------------------------------------------------------------------------
function drawHorseAndRider(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, pal: RegimentPalette, pose: UnitPoseState, horseColor: string, isHeavy: boolean, isLancer: boolean, phaseOff: number, rank: number): void {
  const isAtk = pose.phase === 'attack';
  const charge = isAtk && pose.travelPx !== undefined;
  const atkP = isAtk ? Math.max(0,pose.t-.021*phaseOff*Math.sin(Math.PI*pose.t)) : 0;
  const weight = pose.phase==='march'||charge ? pose.weight??1 : 0;
  const gallopPhase=(pose.stride??pose.t/(2*Math.PI))*2*Math.PI+phaseOff;
  const pulse=(a: number, b: number, d: number, f: number)=>easePose((atkP-a)/(b-a))*(1-easePose((atkP-d)/(f-d)));
  const gather=pulse(0,.053,.066,.128);
  const cut=pulse(.355,.437,.452,.539);
  const brake=pulse(.411,.48,.497,.575);
  const pitch=(isHeavy?.16:isLancer?.19:.24)*weight+.12*cut-.16*brake-.085*gather;
  const yaw=Math.PI*(pose.chargeTurn??0);
  const sideView=Math.cos(yaw), turn=Math.sin(yaw);
  const rise=s*((.82*Math.cos(gallopPhase-.38)-.45)*weight+.78*gather-.68*brake);
  const bodyTilt=.06*Math.sin(gallopPhase)*weight-.155*brake+.055*gather;
  const headNod=.093*weight*Math.sin(gallopPhase+.75)+.10*weight-.18*brake+
    Math.sin(pose.nowMs*.0028+pose.seed+phaseOff)*.035;
  ctx.save();
  ctx.translate(x+(phaseOff? -weight*2:weight*1.1)*s, y+rise);
  if(sideView<0)ctx.scale(-1,1);
  ctx.rotate(bodyTilt);
  ctx.save();
  ctx.scale(1-.46*turn*turn,1);
  // Kuyruk (dalgalanan)
  const tailWave = Math.sin(pose.nowMs * 0.005 + pose.seed + phaseOff) * 2.0 * s;
  ctx.strokeStyle = '#1f1610';
  ctx.lineWidth = 2.1 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8.5 * s, -2.5 * s);
  ctx.quadraticCurveTo(-13.5*s,-s+tailWave*.55,(-14.5-3*weight)*s,(3.8-5.3*weight)*s+tailWave*.6);
  ctx.stroke();

  // 4 Bacaklı Eklemli Dörtnala (gallop: her bacak ayrı faz: front?0:2.3 + side*0.79)
  const drawGallopLeg = (front: boolean, side: number, shade: string) => {
    // Asimetrik dört zamanlı dörtnal ve kısa havalanma.
    const f=((gallopPhase/(2*Math.PI)+(front?.46:0)+(side===1?.135:0))%1+1)%1;
    const stance=.32;
    const u=Math.max(0,(f-stance)/(1-stance));
    const lift=Math.sin(Math.PI*u)**2;
    const stretch=f<stance?1-2*f/stance:-1+2*easePose(u);
    const bx=(front?5.8:-5.6)*s, by=1.4*s;
    const fx=bx+s*(side*(((pal.os||pal.fr||pal.uk||pal.continental)?1.42:.64)+turn*2.15)+stretch*4.55*weight+(front?1.2:-.55)*brake);
    const fy=s*(9.2-weight*lift*(front?4.2:3.4)-(front?3.25:0)*brake)
      -rise-bodyTilt*fx;
    const bend=(.48+(3.4*weight*lift+1.35*brake)*(front?1:.85))*s;
    const kx=(bx+fx)*.5+(front?bend:-bend);
    const ky=(by+fy)*.5-(fx-bx)*.14*(front?1:-1);
    if(!front&&weight>.12){
      ctx.save();
      for(let n=0;n<5;n++){
        const age=(f+.78+n*.048)%1;
        if(age>.55)continue;

        detail(ctx,'rgba(211,174,111,'+(.32*weight*(1-age/.55))+')',
          bx-(3+age*(21+n*2))*s,fy+weight*lift*3.4*s-(1+age*(3+n))*s,(.36+age*3.6)*s,(.28+age*2.6)*s);
      }
      ctx.restore();
    }
    ctx.strokeStyle = shade;
    ctx.lineWidth = (front ? 2.0 : 2.3) * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();
    // Toynak
    ctx.strokeStyle = '#18110d';
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(fx - 0.4 * s, fy);
    ctx.lineTo(fx + 1.1 * s, fy + 0.2 * s);
    ctx.stroke();
  };

  // Arka taraf bacakları (gövde altında)
  drawGallopLeg(false, -1, '#3b2416');
  drawGallopLeg(true, -1, '#3b2416');

  // At gövdesi
  ctx.fillStyle = relief(ctx,-9*s,18*s,horseColor);
  ctx.beginPath();
  ctx.ellipse(0, -1.2 * s, 9.2 * s, 4.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e130b';
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  // Ulus renkli eyer örtüsü
  ctx.fillStyle = pal.flag;
  ctx.beginPath();
  ctx.roundRect(-4.0 * s, -5.2 * s, 7.6 * s, 4.6 * s, 1.2 * s);
  ctx.fill();
  ctx.strokeStyle = pal.trim;
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  // Ağır süvari / Cuirassier at göğüs zırhı
  if (isHeavy) {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.arc(5.5 * s, -1.2 * s, 4.2 * s, -0.7, 0.8);
    ctx.stroke();
  }

  if(rank>=2){
    ctx.save();ctx.scale(s,s);ctx.lineWidth=.52;ctx.strokeStyle='#eaba57';ctx.fillStyle=rank===4?'#811a30':pal.coat;
    ctx.beginPath();ctx.moveTo(-6,-4);ctx.lineTo(2,-4);ctx.lineTo(1,1);ctx.lineTo(-4,rank===4?3:1.8);ctx.lineTo(-6,0);ctx.closePath();ctx.fill();ctx.stroke();
    detail(ctx,'#f2ca67',-3,-1,.96);ctx.restore();
  }
  if(pal.continental)euroHorse(ctx,s,pal,false);if(pal.uk)britHorse(ctx,s,pal,false);if(pal.fr)frenchHorse(ctx,s,pal,false);if(pal.os)horseGear(ctx,s,pal);
  // Ön taraf bacakları (gövde önünde)
  drawGallopLeg(false, 1, horseColor);
  drawGallopLeg(true, 1, horseColor);

  // At boynu & başı
  ctx.save();
  ctx.translate(6.8 * s, -3.4 * s);
  ctx.rotate(headNod);
  ctx.fillStyle = horseColor;
  ctx.beginPath();
  ctx.moveTo(-1.8 * s, 1.2 * s);
  ctx.lineTo(2.4 * s, -6.2 * s);
  ctx.lineTo(5.8 * s, -4.4 * s);
  ctx.lineTo(2.2 * s, 2.0 * s);
  ctx.closePath();
  ctx.fill();
  // Yele
  ctx.strokeStyle = '#1a110b';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(-1.2 * s, 0);
  ctx.lineTo(2.0 * s, -5.6 * s);
  ctx.stroke();
  ctx.save();ctx.scale(s,s);
  ctx.fillStyle='#4e2b1d';ctx.beginPath();ctx.moveTo(.5,-4);ctx.lineTo(2,-8.7);ctx.lineTo(3.4,-6.4);ctx.lineTo(5,-8.1);ctx.lineTo(5,-5);ctx.lineTo(9,-1.9);ctx.quadraticCurveTo(10,.9,7,.8);ctx.lineTo(3,-1.1);ctx.fill();
  detail(ctx,'#ad6439',4.4,-3.65,2.55,1.95);
  detail(ctx,'#22171a',5.24,-4,.52);
  detail(ctx,'#f0ca87',5.38,-4.1,.18);
  detail(ctx,'#281718',8,-.55,.97,.77);
  ctx.strokeStyle='#d9a957';ctx.lineWidth=.45;ctx.beginPath();ctx.moveTo(3,-6);ctx.lineTo(7,.1);ctx.quadraticCurveTo(1,2,-5,-5);ctx.stroke();
  if(pal.os&&isHeavy&&rank>=2)osBrush(ctx,1,0,(f,l,o,g,w,r,_k)=>{
    f('M2 -6L5 -6L9 -2L8 -1L5 -4L3 -3Z',rank===4?g:'#a0b3c2');
    if(rank>=3){l('M4 -6Q4 -10 1 -11',rank===4?r:w,1.5);o(4,-6,.7,g)}
  });
  ctx.restore();
  ctx.restore();

  ctx.restore();
  // Üzengi, çizme ve eyer. Binici ağırlığını koşu yönüne verir.
  ctx.save();ctx.scale(s,s);
  ctx.strokeStyle='#272331';ctx.lineWidth=2.05;
  ctx.beginPath();ctx.moveTo(-.6,-5.8);ctx.lineTo(2.1,-2.7);ctx.lineTo(.8,.45);ctx.lineTo(2.4,.45);ctx.stroke();
  ctx.strokeStyle='#d8ab61';ctx.lineWidth=.4;ctx.strokeRect(.24,-.42,2.56,1.6);
  ctx.restore();
  ctx.save();
  ctx.translate(0,(-5-.48*weight*Math.cos(gallopPhase))*s);
  ctx.rotate(pitch);
  ctx.translate(0,5*s);
  if(rank===4){
    ctx.save();ctx.scale(s,s);ctx.translate(-1,-12);ctx.rotate(.18*weight+.04*Math.sin(pose.nowMs*.004));
    ctx.fillStyle='#961832';ctx.strokeStyle='#efc05a';ctx.lineWidth=.52;
    ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(-5,0,-12-weight*3,7);ctx.lineTo(-5,9);ctx.lineTo(1,5);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
  // Süvari Binicisi
  ctx.fillStyle = isHeavy ? '#94a3b8' : pal.coat; // Ağır süvaride çelik göğüs zırhı!
  ctx.beginPath();
  ctx.roundRect(-3.0 * s, -12.8 * s, 6.2 * s, 8.2 * s, 1.6 * s);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  // Baş & Miğfer/Şako/Papakha
  ctx.fillStyle = '#f5cba7';
  ctx.beginPath();
  ctx.arc(0.3 * s, -15.2 * s, 2.4 * s, 0, Math.PI * 2);
  ctx.fill();
  detail(ctx,'#3c2318',1.7*s,-15.34*s,.31*s);
  detail(ctx,'#42271a',1.67*s,-14.17*s,1.06*s,.31*s);
  if(insignia(ctx,s,-15.2*s,pal)){}else if(pal.nation==='ottoman')ottomanDress(ctx,s,-15.2*s,rank,rank===4&&phaseOff===0,true,0);
  else regimentalHat(ctx,s,-15.2*s,pal,rank,rank===4&&phaseOff===0);
  if(rank>=2){
    ctx.save();ctx.scale(s,s);
    ctx.fillStyle=rank===4?'#a92f28':pal.coat;
    ctx.beginPath();ctx.moveTo(-2,-12);ctx.lineTo(-8,-6);ctx.lineTo(-3,-5);ctx.fill();
    for(let i=0;i<4;i++){ctx.fillStyle=rank===3?'#dfebec':'#ffd787';ctx.fillRect(-2.3,-10.8+i*1.22,4.6,.5)}
    ctx.restore();
  }
  if(pal.kind==='hussar'||pal.id==='fr_guard_cavalry'||pal.id==='ru_cossack_cavalry'){
    ctx.save();ctx.scale(s,s);ctx.fillStyle=pal.coat;ctx.fillRect(-3,-12,6,6.6);
    for(let j=0;j<5;j++){ctx.fillStyle=pal.kind==='cossack'?'#f6e4c2':'#ffce59';ctx.fillRect(-2.6,-11.5+j*1.17,5,.48)}
    ctx.fillStyle=pal.trim;ctx.fillRect(-3.1,-6.6,6.2,1.1);ctx.restore()
  }
  if(pal.continental)euroHorse(ctx,s,pal,true);if(pal.uk)britHorse(ctx,s,pal,true);if(pal.fr)frenchHorse(ctx,s,pal,true);if(pal.os&&!isHeavy&&rank===1)osBrush(ctx,s,0,(_f,l,_o,_g,w,r,_k)=>{l('M-2 -12L2 -7',w,1);l('M-3 -6H3',r,1.2)});
  if(pal.os&&isHeavy)osBrush(ctx,s,0,(f,l,_o,g,w,r,k)=>{
    f('M-3 -12L0 -11L3 -12L2 -6L0 -5L-2 -6Z',relief(ctx,-3,6,rank===4?'#ddb157':rank===3?'#e0ebef':'#536273'),rank>2?g:k);
    if(rank>=2)l('M0 -11V-6',w,.47);if(rank>2)hilal(ctx,0,-8.5,1.6,rank===4?r:k)
  });
  // Eklemli Silah Kolu: Mızraklı Süvari/Kazak için uzun flamalı MIZRAK, diğerleri için KILIÇ!
  if (isLancer) {
    const lanceAng = isAtk
      ? (-.88+.895*pulse(.14,.37,.47,.637))-pitch-bodyTilt
      : pose.phase === 'march'
        ? -0.55 + Math.sin(gallopPhase) * 0.06
        : -0.88;
    const thrust = cut*5.65*s;
    ctx.save();
    ctx.strokeStyle=pal.coat;ctx.lineWidth=2*s;ctx.beginPath();ctx.moveTo(1.8*s,-10.2*s);
    ctx.lineTo(3*s+thrust,-10.2*s);ctx.stroke();
    ctx.translate(1.8*s+thrust,-10.2*s);
    ctx.rotate(lanceAng);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(-8 * s, 0);
    ctx.lineTo(19 * s, 0);
    ctx.stroke();
    // Çelik mızrak ucu
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(19 * s, -1.2 * s);
    ctx.lineTo(23.5 * s, 0);
    ctx.lineTo(19 * s, 1.2 * s);
    ctx.closePath();
    ctx.fill();
    // Dalgalanan mızrak flaması
    const fw = Math.sin(pose.nowMs * 0.007 + pose.seed + phaseOff) * 1.4 * s;
    ctx.fillStyle = pal.flag;
    ctx.beginPath();
    ctx.moveTo(16.5 * s, 0.4 * s);
    ctx.lineTo(11.0 * s, 3.6 * s + fw);
    ctx.lineTo(13.5 * s, 0.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else {
    const saberAng = isAtk
      ? -1.15 - (rank===2?1.42:1.04)*easePose(atkP/.33)
        + (rank===2?3.24:2.86)*easePose((atkP-(isHeavy?.348:.36))/(isHeavy?.133:.12))
        - 1.82*easePose((atkP-.478)/.187)-pitch-bodyTilt
      : pose.phase === 'march'
        ? -0.95 + Math.sin(gallopPhase) * 0.14
        : -1.15;

    ctx.save();
    ctx.translate((1.8+1.45*cut)*s,-10.4*s);
    ctx.rotate(saberAng);
    ctx.strokeStyle = pal.coat;
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(4.2 * s, 0);
    ctx.stroke();
    ctx.strokeStyle='#dda749';ctx.lineWidth=.86*s;ctx.beginPath();ctx.moveTo(4*s,-1.65*s);ctx.lineTo(4*s,1.65*s);ctx.stroke();
    detail(ctx,'#f6be8e',3.3*s,0,.85*s);
    if(pal.os||pal.fr||pal.uk||pal.continental){
      osBrush(ctx,s,0,(f,l,o,g,_w,_r,_k)=>{
        f(isHeavy?'M4 -.74L14 -.74L16 0L14 .74L4 .74Z':'M4 -.48Q11 .16 15 -3.6Q13 .8 4 .62Z','#c7d9e4','#465567',.28);
        l(isHeavy?'M4 .52H14L16 0':'M4 .58Q13 .8 15 -3.6','#fff',.38);
        l('M4 -1.47Q1 -1.6 2 1L4 1.5',g,.46);
        if(rank>=3)o(4,0,.66,g)
      })
    }else{
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = (isHeavy ? 2.1 : 1.6) * s;
    ctx.beginPath();
    ctx.moveTo(4.0 * s, 0);
    if (isHeavy) ctx.lineTo(15.2 * s, 0);
    else ctx.quadraticCurveTo(9.5 * s, -1.5 * s, 14.2 * s, -0.4 * s);
    ctx.stroke();}
    ctx.restore();

    // Kılıcın keskin kenarında kısa bir ışık yansıması.
    if (isAtk && atkP>.425 && atkP<.545){
      ctx.save();ctx.translate((1.8+1.45*cut)*s,-10.4*s);ctx.rotate(saberAng);
      ctx.globalAlpha*=Math.sin((atkP-.425)*Math.PI/.12);
      ctx.strokeStyle='#fff9ce';ctx.lineWidth=.52*s;
      ctx.beginPath();ctx.moveTo(7*s,-.5*s);ctx.lineTo(14*s,-.4*s);ctx.stroke();ctx.restore();
    }

  }

  ctx.restore();
  if(turn>.46){
    ctx.save();ctx.scale(s,s);ctx.globalAlpha*=easePose((turn-.46)/.44);
    detail(ctx,horseColor,0,-3,4.4,5.8);
    detail(ctx,'#32201b',0,-6.45,3.65,4.5);
    detail(ctx,horseColor,0,-6.45,3.32,4.12);
    for(const sign of [-1,1]){
      detail(ctx,'#301f1a',sign*2.5,-10.4,.7,1.94);
      detail(ctx,'#140e0b',sign*2,-7.8,.42);
    }
    detail(ctx,'#f8e5c0',0,-6.32,.66,2.95);
    detail(ctx,'#382623',0,-3.8,2.72,1.5);
    ctx.fillStyle='#dfad5b';ctx.fillRect(-2.6,-5.56,5.2,.52);
    ctx.restore();
  }
  ctx.restore();
}

function drawArticulatedCavalry(ctx: CanvasRenderingContext2D, pal: RegimentPalette, s: number, pose: UnitPoseState, isHeavy: boolean, isLancer: boolean, _tier: number): void {
  const rearHorse = isHeavy ? '#3b2416' : '#6b3f24';
  const frontHorse = pal.continental?(pal.special?(pal.cap==="magyar"?"#e4d8c5":"#995734"):isHeavy?["","#533730",pal.horse,"#25242e","#e1d8c2"][_tier]:["","#9e6237","#c99154",pal.horse,"#dad2bf"][_tier]):pal.uk?(isHeavy?["","#59422d","#d4c6ad","#533223","#18181b"][_tier]:["","#a16439","#4f2e1f","#a2a2a1","#faf2d8"][_tier]):pal.fr?(pal.special?"#171820":isHeavy?["","#704631","#272329","#5d3225","#ede4d2"][_tier]:["","#b07645","#d4d2c3","#51312a","#9b5536"][_tier]):pal.os&&isHeavy?['','#44291e','#1c1b23','#443332','#e1d6ba'][_tier]:_tier===4 ? '#ddd5bd' : _tier===3 ? '#464349' : _tier===2 ? '#be7041' : isHeavy ? '#54321e' : '#8c5330';
  const szMul = (pal.os||pal.fr||pal.uk||pal.continental)?(isHeavy?1+.025*_tier:.86+.024*_tier):isHeavy?1.04:.96;
  drawHorseAndRider(ctx, -4.5 * s, -2.5 * s, s * 0.88 * szMul, pal, pose, rearHorse, isHeavy, isLancer, 0.7, _tier);
  drawHorseAndRider(ctx, 4.5 * s, 2.0 * s, s * 0.96 * szMul, pal, pose, frontHorse ?? '#8c5330', isHeavy, isLancer, 0, _tier);
}

// ---------------------------------------------------------------------------
// 4) TOPÇU BATARYASI (Hafif / Sahra / Yivli / Ağır Çelik & İmparatorluk Topçusu)
// ---------------------------------------------------------------------------
function drawArticulatedArtillery(ctx: CanvasRenderingContext2D, pal: RegimentPalette, s: number, pose: UnitPoseState, unitTypeId: string, tier: number): void {
  const isImperial = unitTypeId === 'ot_imperial_artillery';
  const isHeavySteel = tier >= 4 || unitTypeId === 'steel_artillery' || isImperial;
  const isAtk = pose.phase === 'attack';
  const atkP = isAtk ? pose.t : 0;
  const age = atkP-.24;
  const recoilPx = (isHeavySteel?2.45:3.65)*easePose(age/.063)*(1-easePose((age-.16)/.57));
  const wheelRadiusWorld = 12;
  const wheelRot =
    pose.phase === 'march'
      ? (pose.travelPx ?? pose.t * 12) / wheelRadiusWorld
      : -recoilPx / 5.6;
  const muzzleFlash = isAtk && atkP >= 0.24 && atkP <= 0.38 ? 1 - easePose((atkP - 0.24) / 0.052) : 0;

  if((pal.fr||pal.os||pal.uk||pal.continental)&&tier===2)osBrush(ctx,s,0,(f,l,o,g,_w,_r,k)=>{
    f('M-19 1H-11V8H-19Z','#92542b');l('M-19 1L-11 8M-11 1L-19 8',g);
    for(let i=0;i<3;i++)o(-18+i*2.6,0,1.18,k)
  });
  // Arka topçu neferi (Sv.2+ ikinci gözcü neferle!)
  drawSoldierFigure(ctx, -11.5 * s, -1.0 * s, s * 0.92, pal, {
    stridePhase: pose.stride ?? pose.t / (Math.PI * 2),
    walkWeight: pose.phase === 'march' ? pose.weight ?? 1 : 0,
    dirX: pose.dirX,
    dirY: pose.dirY,
    crouch: easePose(atkP/.19)*.39*(1-easePose((atkP-.31)/.42)),
    tier,
    noRifle: true,
  });
  if (tier >= 2) {
    drawSoldierFigure(ctx, -5.5 * s, -4.5 * s, s * 0.84, pal, {
      stridePhase: (pose.stride ?? 0) + 0.35,
      walkWeight: pose.phase === 'march' ? pose.weight ?? 1 : 0,
      dirX: pose.dirX,
      dirY: pose.dirY,
      tier,
      noRifle: true,
    });
  }

  if(tier>=3){
    ctx.save();ctx.scale(s,s);ctx.fillStyle='#302421';ctx.fillRect(-17,-15,.66,18);
    ctx.fillStyle=pal.flag;ctx.beginPath();ctx.moveTo(-17,-15);ctx.lineTo(-23,-13+Math.sin(pose.nowMs*.004));ctx.lineTo(-17,-10);ctx.fill();
    detail(ctx,'#ffca65',-16.7,-15.4,.65);ctx.restore();
  }
  // Top Kundak & Namlu (geri tepme ile kayar!)
  ctx.save();
  ctx.translate(-recoilPx * s, 0);

  ctx.strokeStyle = tier >= 3 ? '#334155' : '#5c3a21';
  ctx.lineWidth = (isHeavySteel ? 3.8 : 3.2) * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10.5 * s, 7.2 * s);
  ctx.lineTo(3.5 * s, 1.0 * s);
  ctx.stroke();

  const barrelLen = (tier === 1 ? 12.2 : tier === 2 ? 14.5 : isHeavySteel ? 17.5 : 16.0) * s;
  const barrelGrad = ctx.createLinearGradient(0, -4.5 * s, 0, 2.5 * s);
  if (isImperial) {
    barrelGrad.addColorStop(0, '#fde047');
    barrelGrad.addColorStop(0.45, '#92400e');
    barrelGrad.addColorStop(1, '#292524');
  } else if (tier >= 3) {
    barrelGrad.addColorStop(0, '#cbd5e1');
    barrelGrad.addColorStop(0.5, '#334155');
    barrelGrad.addColorStop(1, '#0f172a');
  } else {
    barrelGrad.addColorStop(0, '#fde047');
    barrelGrad.addColorStop(0.5, '#b45309');
    barrelGrad.addColorStop(1, '#451a03');
  }
  ctx.fillStyle = barrelGrad;
  ctx.beginPath();
  ctx.moveTo(-3.5 * s, (isHeavySteel ? -3.4 : -2.5) * s);
  ctx.lineTo(barrelLen, (isHeavySteel ? -4.8 : -4.2) * s);
  ctx.lineTo(barrelLen, (isHeavySteel ? 0.4 : -0.4) * s);
  ctx.lineTo(-3.5 * s, (isHeavySteel ? 3.0 : 2.2) * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9 * s;
  ctx.stroke();

  if (isHeavySteel) {
    ctx.fillStyle = isImperial ? '#78350f' : '#475569';
    ctx.strokeStyle = isImperial ? '#facc15' : '#94a3b8';
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.roundRect(1.5 * s, -7.2 * s, 3.4 * s, 11.5 * s, 1.0 * s);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle=barrelGrad;
  for(const x of [0,barrelLen*.68,barrelLen*.94]){
    ctx.fillRect(x,-4.5*s,1.3*s,5.3*s);
    ctx.strokeStyle='#382319';ctx.lineWidth=.36*s;ctx.strokeRect(x,-4.5*s,1.3*s,5.3*s);
  }
  if(tier===4){
    ctx.save();ctx.scale(s,s);ctx.fillStyle=isImperial?'#a91928':'#243648';ctx.strokeStyle='#d7aa53';ctx.lineWidth=.55;
    ctx.beginPath();ctx.moveTo(4,-7);ctx.lineTo(8,-7);ctx.lineTo(10,6);ctx.lineTo(3,6);ctx.closePath();ctx.fill();ctx.stroke();
    detail(ctx,'#f6cb74',6.7,-1,1.22);ctx.restore();
  }
  const wx = 1.5 * s;
  const wy = 4.2 * s;
  const wr = ((pal.os||pal.fr||pal.uk||pal.continental)?[0,4.5,5.35,5.88,6.3][tier]:isHeavySteel ? 6.2 : 5.6) * s;
  if(pal.continental)euroEquipment(ctx,s,pal,true);if(pal.uk)osBrush(ctx,s,0,(f,l,o,g,w,r,_k)=>{
    l('M-10 6L0 0','#627b8f',2.3);
    if(tier>=2){l('M-7 4L-4 1',w,.7);o(-4,1,.87,g)}
    if(tier===3)l('M6 -4H15','#91a9b2',.52);
    if(tier===4){f('M4 -8H9L10 3H4Z','#142744',g);crown(ctx,6.6,-4,1.32);l('M5 -1H9',r,1.05)}
  });
  if(pal.fr)osBrush(ctx,s,0,(f,l,o,g,_w,r,_k)=>{
    l('M-10 6L0 0','#596735',1.88);
    if(tier>=2){l('M-4 -4L2 -5',g,.8);o(-3,-4,.8,r)}
    if(tier===3)l('M5 -4H16','#b6c4d4',.48);
    if(tier===4){f('M4 -7H8L10 3H4Z','#1d386a',g);eagle(ctx,6.7,-3,1.5)}
  });
  if(isImperial)osBrush(ctx,s,0,(f,l,o,g,_w,r,_k)=>{
    f('M-1 -6L4 -10L9 -7L11 5L0 4Z',r,g,.64);hilal(ctx,5.8,-4,2.65,g);
    l('M11 -4H17M11 0H17',g);for(let i=0;i<3;i++)o(12+i*2,-2,.6,g)
  });
  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(wheelRot);
  ctx.strokeStyle = tier >= 3 ? '#1e293b' : '#451a03';
  ctx.lineWidth = 2.1 * s;
  ctx.beginPath();
  ctx.arc(0, 0, wr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = tier >= 3 ? '#64748b' : '#78350f';
  ctx.lineWidth = 1.0 * s;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * wr, Math.sin(a) * wr);
    ctx.lineTo(-Math.cos(a) * wr, -Math.sin(a) * wr);
    ctx.stroke();
  }
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.arc(0, 0, 1.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  powder(ctx,barrelLen+1.3*s,-2.3*s,1.96*s,muzzleFlash,age/.71,3);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 5) DONANMA (Nakliye / Korvet / Fırkateyn / Hat Gemisi / Buharlı / Zırhlı!)
// ---------------------------------------------------------------------------
function drawArticulatedShip(ctx: CanvasRenderingContext2D, pal: RegimentPalette, s: number, pose: UnitPoseState, unitTypeId: string, tier: number, isEmbarked: boolean): void {
  // Yerel eksende baş sağda, su çizgisi y=9. Nakliye tekneleri teknolojiden bağımsız.
  const iron = !isEmbarked && (tier >= 4 || unitTypeId.includes('ironclad') || unitTypeId==='armored_cruiser');
  const paddle = !isEmbarked && !iron && (tier===3 || unitTypeId.includes('steam'));
  const royal=unitTypeId==='uk_royal_ironclad',heavy=!isEmbarked&&UNIT_TYPES[unitTypeId]?.group===8;
  const lineShip=heavy&&!iron&&!paddle;
  const w=isEmbarked?16:heavy?[0,23,28,29,30][tier]:[0,18,22,24,25][tier];
  const c=ctx, time=pose.nowMs*.001, pi=Math.PI, wind=pose.nowMs>0?Math.sin(time*2.3+pose.seed):0;
  const run=pose.phase==='march' ? pose.weight ?? 1 : 0;
  const attack=pose.phase==='attack' ? pose.t : -1;
  const ink='#121f29', brass='#e6b969', ivory='#fff2cf', rope='#514137';
  const fine=s>1.4;
  c.save(); c.scale(.87*s,.87*s);c.lineJoin='round';c.lineCap='round';
  function gradient(y: number, h: number, ...colors: string[]){
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g;
  }
  function box(x: number, y: number, b: number, h: number, color: string | CanvasGradient){
    c.fillStyle=color;c.fillRect(x,y,b,h);
  }
  function stroke(color: string, width: number, ...points: number[]){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);c.stroke();
  }
  function shape(col: string | CanvasGradient, edge = ink, size = .36){
    c.closePath();c.fillStyle=col;c.fill();if(size>0){c.strokeStyle=edge;c.lineWidth=size;c.stroke()}
  }
  function pennant(x: number, y: number){
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x-2,y-.9,x-7,y+wind);c.lineTo(x-4,y+1.2);c.lineTo(x-6,y+2.1+wind);c.lineTo(x,y+2);
    shape(pal.flag,'#582f27',.2);detail(c,brass,x,y,.46);
  }
  // Kıç izi ve pruva dalgası, rota yönünü izler.
  detail(c,'#0d344966',0,9,w,.98);
  const travel=(pose.travelPx??pose.t*5)/Math.max(.01,s);
  if(run>0){
    c.save();c.translate(0,9);c.rotate(Math.atan2(pose.dirY??0,(pose.dirX??pose.facing)*pose.facing));
    c.globalAlpha*=run;
    for(const side of [-1,1])for(let j=0;j<18;j++){
      const f=((j+travel*.54+18)%18)/18;
      const x=-w*.55-30*f,y=side*(1+6*f)+Math.sin(f*17+time*3)*.55;
      detail(c,'rgba(210,250,252,'+(.74*(1-f))+')',x,y,2.1-f,.66-f*.42);
    }
    c.restore();
  }
  const kick=(a: number)=>a<0?0:Math.sin(Math.min(1,a/.14)*pi)*Math.exp(-a*9);
  const recoil=kick(attack-.16)+kick(attack-.275)+kick(attack-.39);
  c.translate(-recoil*.21,0);c.rotate(-.002*recoil);
  function mast(x: number, h: number, width: number, count: number){
    stroke(rope,.33,x-8,1,x,-h+1,x+9,1);
    stroke(ink,1.04,x,2,x,-h);stroke('#bd8952',.38,x+.17,1,x+.17,-h);
    if(fine)for(let j=0;j<4;j++)stroke('#392e29aa',.18,x-5+j*1.1,1,x,-h*.56);
    let y=-h+3;
    const gap=(h-4)/count;
    for(let i=0;i<count;i++){
      const a=width*(.67+.33*(i+1)/count),b=gap-.48;
      const puff=1.12+.43*Math.sin(time*2+x+i*.35)+.58*run;
      c.beginPath();c.moveTo(x-a,y);c.lineTo(x+a,y);
      c.quadraticCurveTo(x+a+puff*1.85,y+b*.43,x+a+.35,y+b);
      c.quadraticCurveTo(x+.8,y+b-1.36,x-a-.6,y+b+.22);
      c.quadraticCurveTo(x-a+puff,y+b*.52,x-a,y);
      shape(gradient(y,b,'#b79562','#ffefc4','#fff9e4','#e2c18a'),'#5a4832',.32);
      if(fine)for(let j=1;j<5;j++){
        const xx=x-a+2*a*j/5;c.beginPath();c.moveTo(xx,y);c.quadraticCurveTo(xx+puff*1.4,y+b*.48,xx,y+b-.47);
        c.strokeStyle='#975e2a57';c.lineWidth=.17;c.stroke();
      }
      stroke(rope,.63,x-a-1,y,x+a+1,y);
      y+=gap;
    }
    box(x-1.55,-h*.59,3.1,.73,ink);pennant(x,-h);
  }
  if(!iron){
    const fore=isEmbarked?0:paddle?13:lineShip?12:tier===2?10:7;
    const height=isEmbarked?15:paddle?17:lineShip?22:20;
    stroke(rope,.85,w-4,2,w+6,-4);
    stroke(rope,.32,fore,-height+2,w+6,-4,w,3);
    c.beginPath();c.moveTo(fore+5,-height+7);c.lineTo(w+4,-4);c.lineTo(fore+6,-1.2);
    c.quadraticCurveTo(fore+8+wind,-6,fore+5,-height+7);shape(ivory,rope,.28);
    if(!isEmbarked){
      const rear=paddle?-15:lineShip?-15:tier===2?-13:-9;
      stroke(rope,.31,rear,-17,fore,-height+2);
      c.beginPath();c.moveTo(rear-1,-13);c.lineTo(-w,-6);c.lineTo(rear-2,-1);shape('#e3bd80',rope);
      mast(rear,paddle?15:lineShip?19:23,paddle?4:lineShip?4.6:6,paddle?2:3);
      if(lineShip)mast(-2,tier===2?28:24,6.2,tier===2?4:3);
      if(unitTypeId==='frigate')mast(-1,23,3.8,3);
    }
    mast(fore,height,isEmbarked?5:paddle?4:5.4,height>=20?3:2);
  }else{
    stroke(ink,.36,-w,1,-12,-21,10,-18,w-2,1);
    for(const x of [-12,10]){
      stroke(ink,.86,x,1,x,x<0?-22:-19);
      stroke(ink,.4,x-4,-14,x+4,-14);
      box(x-1.7,-12,3.4,1.1,'#344353');
    }
    pennant(-12,-22);
    box(-13,-5,26,6,ink);box(-12,-4.7,24,4.7,'#85949a');
    box(6,-10,6,6,'#bbbbb0');box(5.5,-10,7,.78,ink);
    for(let j=0;j<4;j++)box(6.4+1.48*j,-8.8,1,1.35,'#243746');
    stroke(ink,.6,5,-6,13,-6);
    for(const x of heavy?[-19,18]:[15]){
      for(const y of [-1.8,-.6])stroke(ink,1.2,x,y,x+9,y-1.2);
      box(x-4,-3.6,8,5,ink);box(x-3.6,-3.3,7.2,4,gradient(-3.3,4,'#c6d4d6','#586d7d','#253845'));
      box(x-3,-4,5.7,.66,'#314454');
    }
  }
  if(iron||paddle){
    for(const x of royal?[-9,-3,3]:heavy&&(iron||paddle)?[-6,1]:[-3]){
      for(let j=0;j<9;j++){
        const f=(time*.54+j/9+.5)%1;
        detail(c,'rgba(44,50,55,'+(.52*(1-f))+')',x-f*13,-15-7*f+Math.sin(f*8)*.52,1.6+3*f,1.55+1.8*f);
      }
      box(x-2,-15,4,iron?10:16,ink);box(x-1.55,-13.8,3.1,iron?8.6:14,iron?'#b8864b':'#b54d31');
      box(x-.1,-13.8,.85,iron?8.6:14,'#ffdb9266');box(x-2.3,-15,4.6,1.6,ink);box(x-2,-11.8,4,.78,ink);
    }
  }
  // Borda, bakır kaplama ve batarya sıraları
  const deck=heavy?(tier===2?-4:-2):iron?.5:1;
  if(isEmbarked)for(const x of [-9,4,9]){box(x,-3,4,4,'#bc8245');stroke(rope,.56,x,-3,x+4,1,x+4,-3,x,1)}
  if(heavy&&paddle){box(-24,-5,7,4,ink);box(-24,-5,7,1,brass)}

  c.beginPath();c.moveTo(-w,deck-1.35);c.quadraticCurveTo(0,deck+2,w,deck-1);
  c.lineTo(w-2.7,6);c.quadraticCurveTo(w-3.5,9,w-9,9);c.lineTo(6-w,9);c.quadraticCurveTo(1-w,8,-w,deck-1.35);
  shape(gradient(deck,9-deck,...(iron?['#8097a7','#32495e','#1e2e3d','#0f1824']:['#865538','#49291c','#251d1c','#101e27'])),ink,.7);
  stroke('#a9462f',1.1,5-w,8.1,0,8.55,w-6,8.1);
  stroke(iron?'#adbfc4':brass,.79,-w,deck-1.2,-w*.58,deck+.06,0,deck+.45,w*.61,deck+.15,w,deck-.87);
  if(!iron){
    box(-w+.2,deck-3.6,6.1,3.8,'#482514');box(-w-.2,deck-3.8,6.9,.61,brass);
    for(let j=0;j<3;j++)box(-w+.83+j*1.7,deck-2.65,1.13,1.58,'#ffd988');
  }
  for(const y of isEmbarked?[]:heavy&&tier===2?[-1.8,1.52,4.8]:heavy?[1.12,4.64]:[4.18]){
    if(!iron)box(-w+2,y-1.22,2*w-4.6,2.26,paddle?'#e9dbc0':'#e4ac57');
    const count=Math.floor(w/2);
    for(let j=0;j<count;j++){
      const x=4-w+(w*2-8)*j/(count-1);
      if(iron){detail(c,ink,x,y,.87);detail(c,'#f5cc80',x,y,.42)}
      else {box(x-1.03,y-.9,2.06,1.83,ink);box(x-.8,y-.8,1.6,.3,'#8c6a49')}
    }
  }
  if(!isEmbarked){
    box(-w+.55,deck-1.3,4.9,3.23,pal.flag);
    detail(c,brass,-w+3,deck+.28,.83);
    if(lineShip||iron)stroke(brass,.39,-w+4,6.61,w-4,6.61);
    if(royal){
      box(-27,2,54,1.2,ivory);box(-27,3.2,54,.66,brass);
      for(let x of [-9,-3,3]){box(x-2,-13.2,4,2.6,'#db3936');box(x-2,-12,4,.58,ivory)}
      detail(c,brass,24,1,2.1);detail(c,'#b12233',24,1,1.18)
    }
    if(iron){box(7,-7.2,4,.94,pal.flag);pennant(10,-19)}
  }
  if(pal.continental)euroSea(c,pal,w,deck,wind,heavy,isEmbarked);if(pal.uk)britSea(c,pal,w,deck,wind,heavy,isEmbarked);if(pal.fr)frenchNavy(c,pal,w,deck,wind,heavy,isEmbarked);if(pal.os)seaKit(c,pal,w,deck,wind,heavy,isEmbarked);
  if(paddle){
    detail(c,ink,-2,4,6.9);detail(c,'#ad532e',-2,4,6.1);
    for(let j=0;j<14;j++){
      const a=2*pi*j/14+travel/6;
      stroke('#ffcc75',.59,-2,4,-2+5.8*Math.cos(a),4+5.8*Math.sin(a));
    }
    detail(c,ink,-2,4,2.3);detail(c,brass,-2,4,1.28);
    c.beginPath();c.arc(-2,4,6.62,pi,2*pi);c.strokeStyle='#e6cda4';c.lineWidth=1.1;c.stroke();
  }
  for(let j=0;j<3;j++){
    const age=attack-.16-j*.115;
    if(isEmbarked||age<0||age>.49)continue;
    const ports=Math.floor(w/2);
    const index=Math.round((ports-1)*[.12,.5,.88][j]);
    const x=iron?(heavy?(j===0?-10:27):24):paddle?[-16,9,17][j]:4-w+(w*2-8)*index/(ports-1);
    const y=iron?(j===2?-1:-2.5):4.18;
    powder(c,x,y,iron?1.28:.94,1-easePose(age/.039),age/.49,j);

  }
  for(let j=0;j<27;j++){
    const f=j/26,x=(w-2)*(2*f-1);
    detail(c,'#cbffffb5',x,9+.5*Math.sin(time*3+j*2),.84+Math.sin(j)*.4,.23+run*.23);
    if(run&&j>19)detail(c,'#e5ffffb0',x+run*2,8.6-run*(1+Math.sin(time*5+j))*(j-19)*.26,1.4,.42);
  }
  c.restore();
}

function drawArticulatedDepot(ctx: CanvasRenderingContext2D, pal: RegimentPalette, s: number, pose: UnitPoseState, tier = 1): void {
  if(pal.id==='supply_depot'&&pose.phase!=='march'){
    ctx.save();ctx.scale(s,s);
    const fill=(d: string, col: string)=>{let path=cachedPath(d);ctx.fillStyle=col;ctx.fill(path);ctx.lineWidth=.55;ctx.strokeStyle='#362a1e';ctx.stroke(path)};
    fill('M-16 7L-4 -11H9L19 7Z','#bc9464');fill('M-16 7L-4 -11L7 7Z','#fff1c8');fill('M-9 7L-4 -7L1 7Z','#4e3627');
    if(pal.continental){ctx.fillStyle=pal.base??pal.coat;ctx.fillRect(1,-2,9,2);badge(ctx,pal,3,-4,1.25)}
    ctx.fillStyle='#593920';ctx.fillRect(-4.4,-19,.72,26);drawNationalFlag(ctx,pal.nation??"",pal.flag,-4,-19,10,6);
    for(let [x,y] of [[5,2],[12,2],[8,-3],[-17,4]]){ctx.save();ctx.translate(x,y);fill('M0 0H6V5H0Z M0 0L6 5M6 0L0 5','#c98744');ctx.restore()}
    ctx.restore();return
  }
  const wheelRot = pose.phase === 'march' ? (pose.travelPx ?? pose.t * 10) / 10 : 0;

  if (tier >= 3) {
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0 * s;
    ctx.beginPath();
    ctx.roundRect(-13 * s, -9.5 * s, 19 * s, 11.5 * s, 2.5 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b45309';
    ctx.fillRect(2 * s, -14.5 * s, 2.8 * s, 5.2 * s);
  } else {
    ctx.fillStyle = tier === 2 ? '#dcd2bc' : '#e7dfd0';
    ctx.strokeStyle = '#6b5b4b';
    ctx.lineWidth = 1.0 * s;
    ctx.beginPath();
    ctx.roundRect(-13 * s, -9 * s, 16 * s, 11 * s, [6 * s, 6 * s, 1 * s, 1 * s]);
    ctx.fill();
    ctx.stroke();
  }

  if(tier<3){
    ctx.save();ctx.scale(s,s);
    for(let x=-10;x<3;x+=4){ctx.fillStyle='#886e4b';ctx.fillRect(x,-7,.6,6);ctx.fillStyle='#fff6d8';ctx.fillRect(x+.6,-7,.8,6)}
    ctx.restore();
  }
  ctx.save();ctx.scale(s,s);
  if(tier===2){
    ctx.fillStyle='#80441c';ctx.fillRect(-12,-10,13,1.4);
    for(let j=0;j<3;j++){
      ctx.fillStyle='#b4783a';ctx.fillRect(-12+4.3*j,-14,4,4);
      ctx.strokeStyle='#593519';ctx.lineWidth=.42;ctx.strokeRect(-12+4.3*j,-14,4,4);
    }
  }
  if(tier>=3){
    ctx.fillStyle=tier===4?'#1e303c':'#ae8e5d';ctx.fillRect(-12,-8,16,5);
    for(let j=0;j<4;j++)detail(ctx,'#ead39e',-11+4*j,-5.5,.5);
    if(tier===4){
      ctx.fillStyle='#22313d';ctx.fillRect(-11,-13,10,4);
      ctx.fillStyle='#a4c6d4';ctx.fillRect(-9,-12,6,1.7);
      ctx.fillStyle='#b88e52';ctx.fillRect(-12,-14,12,1);
    }
  }
  ctx.restore();
  // Ulus şeridi
  ctx.fillStyle = pal.flag;
  ctx.fillRect(-12 * s, -1.5 * s, 14 * s, 2.2 * s);

  ctx.save();ctx.scale(s,s);
  if(tier>=2){
    ctx.fillStyle='#392b24';ctx.fillRect(-14,-17,.68,17);
    ctx.fillStyle=pal.flag;ctx.fillRect(-14,-17,7,4);detail(ctx,'#f1cb74',-13.65,-17.5,.75);
    ctx.fillStyle=tier>=3?'#d7a45b':'#836137';ctx.fillRect(-13,1,18,1.03);
  }
  if(tier===4){
    ctx.fillStyle='#23374a';ctx.fillRect(-15,-4,22,5);
    for(let j=0;j<5;j++)detail(ctx,'#f2c16e',-13+j*4,-1,.5);
    ctx.fillStyle=pal.flag;ctx.fillRect(-8,-8,5,4);detail(ctx,'#f3cf83',-5.5,-6,1.16);
  }
  ctx.restore();
  if(pal.continental)euroEquipment(ctx,s,pal,false);if(pal.uk)osBrush(ctx,s,0,(f,l,_o,g,_w,r,k)=>{
    l('M1 0L11 2','#452816',1.12);
    if(tier===3){
      f('M-13 -9V-14H0V-9Z','#624532',g);l('M-10 -14V-9M-4 -14V-9',k,1.1);
      f('M-13 -8H4V-2H-13Z','#293c55',g);crown(ctx,-5,-5,1.87)
    }else l('M-12 -4H2M-5 -8V-1',r,1.64);
    if(tier>=2)drawNationalFlag(ctx,'britain',pal.flag,-14,-17,7,4)
  });
  if(pal.fr)osBrush(ctx,s,0,(f,l,_o,g,w,r,k)=>{
    l('M1 0L11 2','#492d18',1.1);
    if(tier===3){
      f('M-13 -9V-14H0V-9Z','#5c6a40',g);l('M-10 -14V-9M-4 -14V-9',k,1.1);
      f('M-13 -8H4V-2H-13Z','#203665',g);eagle(ctx,-5,-5,2.1)
    }else{for(let j=0;j<3;j++)l('M'+(-8+j*2.3)+' -8v6',['#163471',w,r][j],2.3)}
    if(tier>=2)drawNationalFlag(ctx,'france',pal.flag,-14,-17,7,4)
  });
  if(pal.os)osBrush(ctx,s,0,(f,l,o,g,_w,r,_k)=>{
    if(tier===1){l('M-12 -3H2',r,2);hilal(ctx,-5,-4.4,2,r)}
    if(tier===3){
      f('M-13 -9V-14H0V-9Z','#295951',g);l('M-10 -14V-9M-3 -14V-9',g,1);
      f('M-13 -8H4V-2H-13Z','#16473e',g);hilal(ctx,-5,-5,2.44,g);
      for(let i=0;i<3;i++){o(-11+i*3.9,-14,1.76,'#b88753');o(-11+i*3.9,-14,1.1,'#68422f')}
    }
    l('M1 0L11 2','#492d18',1.1)
  });
  // Dönen 2 tekerlek
  for (const wx of [-9.5 * s, -0.5 * s]) {
    ctx.save();
    ctx.translate(wx, 4.5 * s);
    ctx.rotate(wheelRot);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 4.2 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4 * s, 0);
    ctx.lineTo(4 * s, 0);
    ctx.moveTo(0, -4 * s);
    ctx.lineTo(0, 4 * s);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();ctx.translate(11*s,-1*s);ctx.scale(.93,.93);
  ctx.save();ctx.scale(s,s);
  ctx.fillStyle='#4e2b1d';ctx.beginPath();ctx.moveTo(.5,-4);ctx.lineTo(2,-8.7);ctx.lineTo(3.4,-6.4);ctx.lineTo(5,-8.1);ctx.lineTo(5,-5);ctx.lineTo(9,-1.9);ctx.quadraticCurveTo(10,.9,7,.8);ctx.lineTo(3,-1.1);ctx.fill();
  detail(ctx,'#ad6439',4.4,-3.65,2.55,1.95);
  detail(ctx,'#22171a',5.24,-4,.52);
  detail(ctx,'#f0ca87',5.38,-4.1,.18);
  detail(ctx,'#281718',8,-.55,.97,.77);
  ctx.strokeStyle='#d9a957';ctx.lineWidth=.45;ctx.beginPath();ctx.moveTo(3,-6);ctx.lineTo(7,.1);ctx.quadraticCurveTo(1,2,-5,-5);ctx.stroke();
  ctx.restore();
  ctx.restore();
  // Ön koşum atı
  if(pal.os||pal.fr||pal.uk||pal.continental)osBrush(ctx,s,0,(f,l,_o,_g,_w,_r,_k)=>{
    f('M5 0Q5 -4 12 -3L14 -7L16 -5L14 1Q10 4 5 2Z','#805034');
    l('M6 0L3 4','#49261d',1.4);
    for(let i of [7,12]){let j=pose.phase==='march'?Math.sin((pose.travelPx??0)/s*.43)*2.4:1;l('M'+i+' 2l'+(i===7?j:-j)+' 6','#412f26',1.36)}
  });
  ctx.fillStyle = '#7c4a2d';
  ctx.beginPath();
  ctx.ellipse(9.5 * s, 0.5 * s, 5.2 * s, 2.8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const legS = pose.phase === 'march' ? Math.sin((pose.travelPx??pose.t*8)/Math.max(1,s)*.43) * 2.4 * s : (pal.os||pal.fr||pal.uk||pal.continental)?-s:0;
  ctx.strokeStyle = '#4a2c1a';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(7 * s, 2 * s);
  ctx.lineTo(7 * s - legS, 7.5 * s);
  ctx.moveTo(12 * s, 2 * s);
  ctx.lineTo(12 * s + legS, 7.5 * s);
  ctx.stroke();
}









                          
               
               
                
                
               
                   
 

  return {
    armies,
    UNIT_TYPES,
    groups,
    classes,
    labels,
    national,
    drawNationalFlag,
    drawArticulatedUnit,
    detail,
    unitNote,
  };
}

/** Tekil (singleton) başlatma — createRegiments() uygulama boyunca yalnızca bir kez çağrılır. */
export const REGIMENTS = createRegiments();
