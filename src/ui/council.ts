import {GENERALS,getGeneralArrivalYear,getNextOfficerGraduationYear,officerOdds,officerBranches,getGeneralDef,GENERAL_RANKS,getGeneralRuntime} from '../data/generals.js';
import {TECHNOLOGIES} from '../data/technologies.js';
import {NATIONS} from '../data/nations.js';
import {getUnitRank} from '../core/systems/combat.js';
import {canInitiateCrisis} from '../core/systems/nationalAmbitions.js';
import type {GreatProjectId,BuildingId} from '../core/types.js';
import type {GameEngine} from '../core/engine.js';
import type {CommandedArmy, CrisisResponseChoice, Unit} from '../core/types.js';
import {GREAT_PROJECTS_V5, NATIONAL_DOCTRINE_OPTIONS} from '../data/balanceV5.js';
import {UNIT_TYPES} from '../data/units.js';
import {canStartGreatProject} from '../core/systems/projects.js';
import {computeNationFoodReport,getFoodMarketPrices} from '../core/systems/food.js';
import {armyOf,cleanArmies,cohesion,domain} from '../core/systems/armyCommand.js';
import {hexDistance,hexKey} from '../core/hex/coords.js';
import {onlineCall} from '../net/onlineActions.js';
import {planMarch} from '../core/systems/armyMovement.js';
import {paintIcons} from './icons.js';

export function locationName(s:GameEngine['state'],coord:Unit['coord']){
  const tile=s.tiles[hexKey(coord)];
  if(!tile)return 'Harita dışı';
  if(tile.cityId && s.cities[tile.cityId])return s.cities[tile.cityId].name;
  const terrain=tile.redoubt?'Tabya':({plains:'Ova',forest:'Orman',hill:'Tepe',mountain:'Dağ',water:'Deniz'}[tile.terrain]);
  let closest='',distance=Infinity;
  for(const city of Object.values(s.cities)){
    const d=hexDistance(coord,city.coord);
    if(d<distance){distance=d;closest=city.name;}
  }
  return closest?closest+' civarı · '+terrain:terrain;
}

const dialog=document.createElement('dialog');
dialog.id='council';
document.body.append(dialog);
export const councilOpen=()=>dialog.open;
let lastView:{draw:()=>void;unitId?:string;tab:string}|null=null;
/** Online oyunda sunucudan yeni durum gelince açık Divan'ı güncel motorla yeniden çizer. */
export function refreshCouncil(game:GameEngine){
  if(!dialog.open||!lastView||dialog.className==='march')return;
  const s=game.state,answered=dialog.className==='crisis-card'&&!s.pendingCrisis;
  if(answered||s.activeNationId!==s.playerNationId||s.winnerNationId)dialog.close();
  else openCouncil(game,lastView.draw,lastView.unitId,lastView.tab);
}
export function openCouncil(game:GameEngine,draw:()=>void,unitId?:string,tab='Erzak',action?:'reserve'|'dismiss'){
  const s=game.state, id=s.playerNationId,n=s.nations[id];
  if(s.activeNationId!==id||s.winnerNationId)return;
  cleanArmies(s);
  lastView={draw,unitId,tab};
  const crisis=s.pendingCrisis;
  dialog.className=crisis?'crisis-card':'';
  dialog.replaceChildren();
  if(!dialog.open)dialog.showModal();
  dialog.oncancel=e=>{if(crisis)e.preventDefault();};
  const el=<T extends keyof HTMLElementTagNameMap>(tag:T,text='',parent:HTMLElement=dialog)=>{
    const item=document.createElement(tag);item.textContent=text;if(text)paintIcons(item);parent.append(item);return item;
  };
  const button=(name:string,action:()=>void,disabled=false,parent:HTMLElement=dialog)=>{
    const b=el('button',name,parent);b.disabled=disabled;b.onclick=action;return b;
  };
  const redraw=()=>{draw();openCouncil(game,draw,unitId,tab);};
  const finish=()=>{dialog.close();draw();};
  const act=(ok:boolean)=>{if(ok)redraw();else if(!onlineCall.handled)el('p','Bu işlem için koşullar sağlanmadı.');};
  if(crisis){
    el('h2',crisis.title);el('p',crisis.description);
    const choices:Record<CrisisResponseChoice,string>={
      accept:'Kabul et · Talebi yerine getir',reject:'Reddet · Savaş riski',offer_gold:'Altınla uzlaş · '+Math.min(n.gold,220),
      counter_region:'Karşı bölge teklifi · Alternatif bir şehir öner',call_ally_support:'Müttefik desteği iste · Başarısızsa ret'};
    for(const key of Object.keys(choices) as CrisisResponseChoice[])
      button(choices[key],()=>{if(game.respondCrisis(crisis.id,key))finish();},key==='offer_gold'&&n.gold<80);
    return;
  }
  const cities=Object.values(s.cities).filter(c=>c.nationId===id);
  const own=Object.values(s.units).filter(u=>u.nationId===id);
  const box=(cls:string,parent:HTMLElement=dialog)=>{const d=el('div','',parent);d.className=cls;return d;};
  const bar=(parent:HTMLElement,value:number,max=100)=>{
    const p=el('progress','',parent);p.max=Math.max(1,max);p.value=value;
    p.className=value/p.max<.25?'red':value/p.max<.55?'yellow':'green';
  };
  const note=(parent:HTMLElement,text:string,cls='badge')=>{el('span',text,parent).className=cls;};
  const card=(parent:HTMLElement,title:string)=>{
    const d=box('card',parent);el('h3',title,d);return d;
  };
  const nav=el('nav');nav.className='tab-bar';
  const tabs=[['Erzak','🌾 Erzak'],['Projeler','🏆 Büyük Projeler'],['Millî hedefler','🎯 Millî Hedefler'],['Doktrin','📜 Doktrin'],['Ordu','⚔ Ordular (1+5)'],['Yedekler','🛡 Yedek Ordu']];
  for(const [key,title] of tabs){
    const b=button(title,()=>{tab=key;redraw();dialog.scrollTop=0;},tab===key,nav);
    b.dataset.section=key;
  }
  button('Kapat ×',finish,false,nav);
  const head=box('c-heading');
  el('h2','Devlet',head);
  note(head,NATIONS[id].name+'　·　'+n.gold+' altın　·　'+n.industry+' sanayi');
  if(tab==='Erzak'){
    const f=computeNationFoodReport(s,id),price=getFoodMarketPrices(s,id);
    const kpis=box('stat-grid');
    const stock=card(kpis,'Depo doluluğu');
    el('strong',f.stock+' / '+f.storageCapacity,stock);
    bar(stock,f.stock,f.storageCapacity);
    const use=card(kpis,'Üretim / tüketim');
    el('strong',f.production+' / '+f.consumption,use);
    el('small','İthalat '+f.importAmount+' · İhracat '+f.exportAmount,use);
    const flow=card(kpis,'Net akış');
    el('strong',(f.netFood>0?'+':'')+f.netFood+' / tur',flow).className=f.netFood<0?'bad':'good';
    el('small',f.runwayTurns===null?'Stok tükenmiyor':f.runwayTurns+' tur yetecek stok',flow);
    const hunger=card(kpis,'Açlık · '+f.hunger.hunger+'/100');
    el('strong',f.hunger.stageLabel,hunger).className=f.hunger.hunger?'bad':'good';
    el('small','Saldırı −%'+Math.round(100*(1-f.hunger.attackFactor))+' · Savunma −%'+Math.round(100*(1-f.hunger.defenseFactor)),hunger);
    const grid=box('c-grid'),table=card(grid,'Sınıf başına tüketim');
    for(const [k,v] of Object.entries(f.breakdown)){
      const row=box('c-row',table);el('span',k,row);el('b',v+' erzak',row);
    }
    const market=card(grid,'Erzak piyasası');
    el('p','Birim alış '+price.buyPrice+' · Satış '+price.sellPrice+' altın',market);
    for(const qty of [10,25,50]){
      const row=box('c-row',market),cost=Math.ceil(qty*price.buyPrice);
      el('b',qty+' erzak',row);
      button('Al · '+cost,()=>act(game.buyFood(qty)),!!n.foodSoldThisTurn||n.gold<cost,row).className='btn-primary';
      button('Sat · '+Math.floor(qty*price.sellPrice),()=>act(game.sellFood(qty)),!!n.foodBoughtThisTurn||f.stock<qty,row);
    }
    el('p','Aynı tur içinde hem alım hem satış yapılamaz.',market).className='warning';
  }
  if(tab==='Projeler'){
    const status=box('card c-heading');
    el('strong','Tamamlanan projeler · '+(n.completedProjects?.length??0)+' / 3',status);
    note(status,'Altın Çağ · '+(n.goldenAgeTurns??0)+' tur');
    if(n.activeProject){
      const p=n.activeProject;
      const active=card(dialog,GREAT_PROJECTS_V5[p.projectId].name+' · '+p.turnsRemaining+' tur kaldı');
      bar(active,p.totalTurns-p.turnsRemaining,p.totalTurns);
    }
    const count=(key:BuildingId)=>cities.filter(c=>c.buildings.includes(key)).length;
    const requirements:Record<GreatProjectId,[string,boolean,string]>={
      imperial_railways:['log_railroads',count('rail_station')>=3,'3 istasyon'],
      grand_war_academy:['cmd_war_academy',count('war_academy')>=1,'1 Harp Akademisi'],
      imperial_shipyard:['nav_steam_engine',cities.some(c=>(c.shipyardLevel??0)>=3),'Sv.3 tersane'],
      national_industry_program:['ind_industrial_factories',count('factory')>=3,'3 fabrika'],
      grand_modernization:['inf_rifled_muskets',own.length>=10,'10 aktif birlik'],
      capital_beautification:['',cities.some(c=>c.isCapital&&c.level>=4),'Sv.4 başkent'],
      national_agriculture_reform:['agri_irrigation',count('advanced_farm')>=3,'3 gelişmiş çiftlik'],
      grand_university:['sci_universities',count('university')>=2,'2 üniversite']
    };
    const effects:Record<keyof typeof GREAT_PROJECTS_V5,string>={
      imperial_railways:'Her tur 30 sanayi harcanır.',
      grand_war_academy:'Asker alımına %15 ek altın ödenir.',
      imperial_shipyard:'Ana tersane kullanılamaz.',
      national_industry_program:'Şehir memnuniyeti 2 puan düşer.',
      grand_modernization:'Şehir altın geliri %15 azalır.',
      capital_beautification:'Başkentte yeni inşaat başlatılamaz.',
      national_agriculture_reform:'Şehir altın geliri %10 azalır.',
      grand_university:'Her tur 40 altın harcanır.'
    };
    el('p','Avrupa’da ilk tamamlayan devlet 15 itibar ve 5 tur Altın Çağ kazanır.');
    const grid=box('c-grid');
    for(const p of Object.values(GREAT_PROJECTS_V5)){
      const d=card(grid,p.icon+' '+p.name),check=canStartGreatProject(s,id,p.id);
      const first=!Object.values(s.nations).some(x=>x.completedProjects?.includes(p.id));
      note(d,first?'Avrupa’da ilk olma ödülü açık':'İlk tamamlama ödülü verildi');
      const turns=s.scenarioScale==='short'?Math.max(3,Math.ceil(p.buildTurns*.6)):p.buildTurns;
      el('p',p.goldCost+' altın · '+p.industryCost+' sanayi · '+turns+' tur · Bakım '+p.upkeep+'/tur',d);
      const req=(ok:boolean,label:string)=>note(d,(ok?'✓ ':'✕ ')+label,'badge '+(ok?'good':'bad'));
      const [tech,met,label]=requirements[p.id];
      req(n.era>=p.requiredEra,'Çağ '+p.requiredEra);
      if(tech)req(n.unlockedTechs.includes(tech),TECHNOLOGIES[tech]?.name??tech);
      req(met,label);
      if(p.id==='grand_war_academy')req(own.filter(u=>u.xp>=120).length>=2,'2 veteran');
      if(p.id==='capital_beautification'){
        const cap=cities.find(c=>c.isCapital);
        req((cap?.population??0)>=100000,'100.000 nüfus');req(!!cap&&!cap.construction,'Boş şantiye');
      }
      el('p','İnşaat süresince · '+effects[p.id],d).className='warning';
      el('p',p.summary,d).className='reward';
      button(n.completedProjects?.includes(p.id)?'✓ Tamamlandı':check.ok?'İnşaatı başlat':check.reason,()=>act(game.startGreatProject(p.id)),!check.ok,d).className='btn-primary';
    }
  }
  if(tab==='Millî hedefler'){
    const grid=box('c-grid');
    for(const a of n.ambitions??[]){
      const d=card(grid,({primary:'Ana hedef',secondary:'İkincil hedef',imperial:'İmparatorluk'})[a.tier]+' · '+a.title);
      if(a.tier==='primary')d.classList.add('featured');
      el('p',a.description??'',d);
      if(a.targetNationId)note(d,NATIONS[a.targetNationId]?.name);
      const targets=a.targetCityIds.map(k=>s.cities[k]).filter(Boolean);
      for(const c of targets)note(d,c.name,'badge '+(c.nationId===id?'good':''));
      el('p',a.completed?'✓ Tamamlandı':'İlerleme %'+a.progress,d);bar(d,a.progress);
      if(!a.completed)for(const c of targets.filter(c=>c.nationId!==id)){
        const kind=c.coreNationId===id?'core_claim':'city_claim';
        const check=canInitiateCrisis(s,id,c.nationId,kind,c.id);
        if(check.ok)button('⚡ '+c.name+' için hak iddiası başlat',()=>act(game.initiateCrisis(c.nationId,kind,c.id)),false,d);
        else el('small',c.name+' · '+check.reason,d);
      }
    }
    if(!n.ambitions?.length)el('p','Henüz millî hedef belirlenmedi.').className='empty-state';
  }
  if(tab==='Doktrin'){
    const grid=box('c-grid three');
    for(const [i,d] of (NATIONAL_DOCTRINE_OPTIONS[id]??[]).entries()){
      const item=card(grid,['⚔ ','♜ ','⚓ '][i]+d.name);
      note(item,'Çağ '+d.requiredEra);
      for(const line of d.summary.split(/,\s+|;\s+/))el('p','◆ '+line,item);
      button(n.selectedDoctrineId===d.id?'✓ Seçildi':'Doktrini seç',()=>act(game.selectDoctrine(d.id)),!!n.selectedDoctrineId||n.era<d.requiredEra,item).className='btn-primary';
    }
    if(!grid.childElementCount)el('p','Bu devlet için millî doktrin bulunmuyor.').className='empty-state';
  }
  if(tab==='Yedekler'){
    if(!n.reserves?.length)el('p','Yedekte birlik yok. Ordular sekmesinden bir birlik seçebilirsin.').className='empty-state';
    const grid=box('c-grid');
    for(const r of n.reserves??[]){
      const d=card(grid,r.customName||UNIT_TYPES[r.typeId].name);
      note(d,getUnitRank(r.xp).label+' · '+r.xp+' XP · %'+Math.round(100*r.hpRatio)+' can');
      bar(d,r.hpRatio,1);
      el('p','Yedekler temel erzağın %20’sini ve aktif altın bakımının %50’sini tüketir.',d);
      const pick=el('select','',d);
      for(const c of cities)pick.add(new Option(c.name,c.id,false,c.id===r.recallCityId));
      pick.disabled=!!r.recallingTurns;
      button(r.recallingTurns?r.recallingTurns+' tur kaldı':'2 turda geri çağır',()=>act(game.recallReserveUnit(r.id,pick.value)),!!r.recallingTurns||!cities.length,d);
    }
  }
  if(tab!=='Ordu')return;
  const odds=officerOdds(s,id);
  const nextGradYear=getNextOfficerGraduationYear(s,id);
  const school=card(dialog,'🎓 Harp Akademisi & Subay Mezuniyeti');
  note(school,odds.living>=4
    ? 'Subay havuzu dolu (4/4) · Boşluk açılınca yeni subay otomatik mezun olur.'
    : '⏳ Sonraki otomatik mezuniyet: '+nextGradYear+' ('+(odds.academy?'Harp Akademisi · 2 yılda bir':'Normal · 3 yılda bir')+') · '+odds.living+'/4 subay');
  note(school,'Mezuniyet olasılıkları (otomatik dal & yetenek): 2★ %'+odds.two+' · 3★ %'+odds.three+' · 4★ %'+odds.four+(odds.academy?' · +20 XP':''));
  const upcoming=Object.values(GENERALS).filter(g=>g.nationId===id && getGeneralArrivalYear(g.id)>s.year)
    .sort((a,b)=>getGeneralArrivalYear(a.id)-getGeneralArrivalYear(b.id));
  for(const g of upcoming){
    note(school,'⏳ '+getGeneralArrivalYear(g.id)+' · '+g.name+' ('+g.title+')');
  }
  for(const g of Object.values(s.customGenerals??{})){
    if(g.nationId!==id||n.generalStates?.[g.id]?.fallen)continue;
    const rt=getGeneralRuntime(s,id,g.id);
    note(school,g.name+' · '+['Piyade','Süvari','Topçu','Amiral'][officerBranches.indexOf(g.primaryBranch!)]+' · '+g.stars+'★ / '+g.maxPotentialStars+'★ · '+rt.xp+' XP');
  }
  for (const [gid,rt] of Object.entries(n.generalStates ?? {})) {
    if (rt.fallen) el('small', '☠ Şehit (Tur ' + rt.fallenTurn + ') · ' + getGeneralDef(s, gid)!.name).style.color='#f87171';
  }
  const u=own.find(v=>v.id===unitId)??own.find(v=>v.generalId)??own[0];
  if(!u){el('p','Aktif birlik yok.').className='empty-state';return;}
  unitId=u.id;
  const nameOf=(v:Unit)=>v.customName||UNIT_TYPES[v.typeId].name;
  const label=(v:Unit)=>nameOf(v)+' · '+locationName(s,v.coord);
  const a=armyOf(s,u.id);
  const grid=box('c-grid armies');
  const list=box('card army-list',grid),detail=box('army-detail',grid);
  const select=(v:Unit,title:string)=>{
    const b=button(title,()=>{unitId=v.id;redraw();},false,list);
    b.setAttribute('aria-pressed',String(v.id===u.id));
  };
  el('h3','Mevcut ordular',list);
  for(const x of Object.values(s.armies??{}).filter(x=>x.nationId===id)){
    const v=s.units[x.commanderUnitId??x.memberUnitIds[0]];
    if(v)select(v,x.name+' · '+x.memberUnitIds.length+'/5');
  }
  el('h3','Boştaki komutanlar',list);
  for(const v of own.filter(v=>v.generalId&&!armyOf(s,v.id)))select(v,'★ '+getGeneralDef(s, v.generalId!)!.name+' · '+nameOf(v));
  el('h3','Bağımsız birlikler',list);
  for(const v of own.filter(v=>!v.generalId&&!armyOf(s,v.id)))select(v,label(v));
  const stats=(v:Unit)=>{
    const d=card(detail,label(v));
    if(v.generalId){
      const gen=getGeneralDef(s, v.generalId)!,rt=getGeneralRuntime(s,id,v.generalId);
      note(d,gen.name+' · '+GENERAL_RANKS[rt.level-1]?.title+' · '+'★'.repeat(Math.max(...Object.values(gen.ratings))));
    }
    const row=box('stat-grid three',d);
    for(const [k,num,max] of [['Can',v.hp,v.maxHp],['Moral',v.morale,v.maxMorale],['İkmal',v.supplyStock,3]] as const){
      const col=box('',row);el('small',k+' '+num+'/'+max,col);bar(col,num,max);
    }
    note(d,({green:'Tam ikmal',yellow:'Kısıtlı ikmal',red:'İkmal kesik'})[v.supplyStatus],'badge '+v.supplyStatus);
    return d;
  };
  const confirmAction=(reserve:boolean)=>{
    dialog.replaceChildren();
    el('h2',reserve?'Yedek orduya al':'Birliği terhis et');
    el('p',label(u));
    el('p',reserve?'Birliği yeniden göreve çağırmak iki tur sürer.':'Bu birlik ordudan kalıcı olarak ayrılacak. Bu işlem geri alınamaz.');
    button('Vazgeç',redraw).focus();
    button(reserve?'Yedeğe al':'Terhisi onayla',()=>act(reserve?game.moveUnitToReserve(u.id):game.disbandUnit(u.id))).className=reserve?'btn-primary':'btn-danger';
    dialog.oncancel=e=>{e.preventDefault();redraw();};
  };
  if(action){confirmAction(action==='reserve');return;}
  if(!a){
    const d=stats(u);
    button('Yedeğe al',()=>confirmAction(true),false,d);
    button('Terhis et',()=>confirmAction(false),false,d).className='btn-danger';
    if(u.generalId){
      const form=card(detail,'Yeni ordu kur');
      const input=el('input','',form);input.placeholder='Ordu adı';input.maxLength=50;
      button('Ordu kur',()=>act(!!game.createArmy(u.id,input.value)),false,form).className='btn-primary';
    }else el('p','Yeni ordu kurmak için bu birliğe general ata.',detail);
    return;
  }
  const commander=a.commanderUnitId&&s.units[a.commanderUnitId];
  const d=card(detail,a.name+' · Üyeler '+a.memberUnitIds.length+'/5');
  const rename=el('input','',d);rename.value=a.name;rename.maxLength=50;
  button('Adı kaydet',()=>{game.renameArmy(a.id,rename.value);redraw();},false,d);
  button('Orduyu dağıt',()=>{game.disbandArmy(a.id);redraw();},false,d).className='btn-danger';
  if(!commander){
    el('p','Komutan kaybedildi. Takip durduruldu.',detail);
    for(const v of own.filter(v=>v.generalId&&!armyOf(s,v.id)&&domain(v)===a.domain))
      button('Komutan yap · '+label(v),()=>{game.setArmyCommander(a.id,v.id);redraw();},false,detail);
    return;
  }
  const leader=stats(commander);
  el('small','Bütünlük %'+cohesion(s,a),leader);bar(leader,cohesion(s,a));
  function setting<K extends 'movementMode'|'formation'|'controlMode'>(army:CommandedArmy,k:K,title:string,options:Record<CommandedArmy[K],string>){
    el('small',title,leader);
    for(const value of Object.keys(options) as CommandedArmy[K][])
      button(options[value],()=>{
        game.setArmyOption(army.id,k,value);
        redraw();
      },false,leader).setAttribute('aria-pressed',String(value===army[k]));
  }
  setting(a,'movementMode','Yürüyüş',{together:'Birlikte',balanced:'Dengeli',independent:'Serbest'});
  setting(a,'formation','Düzen',{balanced:'Dengeli',offensive:'Taarruz',defensive:'Savunma',siege:'Kuşatma',march:'Yürüyüş'});
  setting(a,'controlMode','Kontrol',{follow:'Takip',manual:'Manuel',hold:'Mevziyi koru',auto_battle:'Otomatik muharebe'});
  el('h3','Üyeler　'+'■ '.repeat(a.memberUnitIds.length)+'□ '.repeat(5-a.memberUnitIds.length),detail);
  for(const key of a.memberUnitIds){
    const v=s.units[key],item=stats(v);
    button('Bağımsız görev',()=>{game.toggleIndependentOrders(v.id);redraw();},false,item).setAttribute('aria-pressed',String(!!v.independentOrders));
    button('Çıkar',()=>{game.removeFromArmy(a.id,key);redraw();},false,item);
  }
  const candidates=card(detail,'4 kare içindeki birlikler');
  for(const v of own.filter(v=>v!==commander&&!a.memberUnitIds.includes(v.id)&&hexDistance(commander.coord,v.coord)<=4)){
    const reason=armyOf(s,v.id)?'Başka orduda':v.generalId?'Komutan':v.isHomelandMilitia?'Yerel milis':domain(v)!==a.domain?'Farklı sınıf':a.memberUnitIds.length>=5?'Ordu dolu':'';
    const row=box('c-row',candidates);el('span',label(v),row);
    button(reason||'+ Ata',()=>act(game.assignToArmy(a.id,v.id)),!!reason,row);
  }
  if(candidates.childElementCount===1)el('p','Yakında başka birlik yok.',candidates);
  el('p','Yürüyüşü önizlemek için haritada komutanı ve ardından hedefi seç.',detail);
}
export function previewMarch(game:GameEngine,id:string,goal:Unit['coord'],finish:()=>void){
  const s=game.state,a=armyOf(s,id);
  if(!a||a.commanderUnitId!==id||a.controlMode==='manual'||a.controlMode==='hold')return false;
  const orders=planMarch(s,a,goal);
  dialog.className="march";dialog.replaceChildren();dialog.oncancel=null;
  const title=document.createElement('h2');title.textContent=a.name+' · Hedef '+locationName(s,goal);dialog.append(title);
  for(const key of [id,...a.memberUnitIds]){
    const order=orders.find(o=>o.id===key),u=s.units[key];if(!u)continue;
    const p=document.createElement('p');
    p.textContent=UNIT_TYPES[u.typeId].name+' · '+(order?locationName(s,order.to)+' · '+(order.path.length-1)+' adım'+' · '+order.cost+' hareket':u.independentOrders||u.manualOverrideTurn===s.turn?'Bireysel emir':'Mevzide kalır');
    p.className='card '+(order?'':'warning');
    dialog.append(p);
  }
  const ok=document.createElement('button'),cancel=document.createElement('button');
  ok.textContent=a.controlMode==='auto_battle'?'Yürü ve menzildeki düşmana saldır':'Orduyu yürüt';
  ok.className="btn-primary";
  ok.onclick=()=>{game.march(a.id,goal);dialog.close();finish();};
  cancel.textContent='İptal';cancel.onclick=()=>dialog.close();dialog.append(ok,cancel);dialog.showModal();return true;
}
