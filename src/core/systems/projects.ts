import { GameState, GreatProjectId } from '../types.js';
import { GREAT_PROJECTS_V5 } from '../../data/balanceV5.js';
import { NATIONS } from '../../data/nations.js';

export function mainYardClosed(state:GameState,city:import('../types.js').City){
  return state.nations[city.nationId].activeProject?.projectId==='imperial_shipyard' &&
    Object.values(state.cities).filter(c=>c.nationId===city.nationId&&c.isPort)
      .sort((a,b)=>(b.shipyardLevel??0)-(a.shipyardLevel??0))[0]?.id===city.id;
}

export function hasGreatProject(state: GameState, nationId: string, projectId: GreatProjectId): boolean {
  return Boolean(state.nations[nationId]?.completedProjects?.includes(projectId));
}

export function getGreatProjectUpkeep(state: GameState, nationId: string): number {
  const completed = state.nations[nationId]?.completedProjects ?? [];
  let sum = state.nations[nationId]?.activeProject?.projectId==='grand_university'?40:0;
  for (const pid of completed) {
    sum += GREAT_PROJECTS_V5[pid]?.upkeep ?? 0;
  }
  return sum;
}

export function canStartGreatProject(
  state: GameState,
  nationId: string,
  projectId: GreatProjectId
): { ok: boolean; reason: string } {
  const nation = state.nations[nationId];
  const def = GREAT_PROJECTS_V5[projectId];
  if (!nation || !def) return { ok: false, reason: 'Geçersiz proje.' };
  if ((nation.bankruptcyTurns ?? 0) >= 4) {
    return { ok: false, reason: 'Ağır iflas nedeniyle büyük projeler kilitli.' };
  }
  if ((nation.completedProjects?.length??0)>=3) return {ok:false,reason:'Üç proje sınırına ulaşıldı.'};
  if (nation.completedProjects?.includes(projectId)) {
    return { ok: false, reason: 'Bu büyük proje zaten tamamlandı.' };
  }
  if (nation.activeProject) {
    return {
      ok: false,
      reason: `Aktif proje devam ediyor: ${GREAT_PROJECTS_V5[nation.activeProject.projectId]?.name ?? ''} (${nation.activeProject.turnsRemaining} tur).`,
    };
  }
  if (nation.era < def.requiredEra) {
    return { ok: false, reason: `Çağ ${def.requiredEra} gerekli (mevcut: Çağ ${nation.era}).` };
  }
  const cities=Object.values(state.cities).filter(c=>c.nationId===nationId);
  const units=Object.values(state.units).filter(u=>u.nationId===nationId);
  const count=(id:import('../types.js').BuildingId)=>cities.filter(c=>c.buildings.includes(id)).length;
  const requirements:Record<GreatProjectId,[string,boolean,string]>={
    imperial_railways:['log_railroads',count('rail_station')>=3,'Demiryolları ve 3 istasyon'],
    grand_war_academy:['cmd_war_academy',count('war_academy')>=1 && units.filter(u=>u.xp>=120).length>=2,'Harp Akademisi ve 2 Veteran birlik'],
    imperial_shipyard:['nav_steam_engine',cities.some(c=>(c.shipyardLevel??0)>=3),'Buharlı Motor ve Sv.3 tersane'],
    national_industry_program:['ind_industrial_factories',count('factory')>=3,'Endüstriyel Fabrikalar ve 3 fabrika'],
    grand_modernization:['inf_rifled_muskets',units.length>=10,'Yivli Tüfekler ve 10 aktif birlik'],
    capital_beautification:['',cities.some(c=>c.isCapital&&c.level>=4&&(c.population??0)>=100000&&!c.construction),'Şantiyesi boş, 100.000 nüfuslu Sv.4 başkent'],
    national_agriculture_reform:['agri_irrigation',count('advanced_farm')>=3,'Sulama Kanalları ve 3 gelişmiş çiftlik'],
    grand_university:['sci_universities',count('university')>=2,'Üniversiteler ve 2 üniversite']
  };
  const [tech,met,reason]=requirements[projectId];
  if(!met || (tech && !nation.unlockedTechs.includes(tech))) return {ok:false,reason:reason+' gerekli.'};
  if (nation.gold < def.goldCost || nation.industry < def.industryCost) {
    return {
      ok: false,
      reason: `Kaynak yetersiz (${def.goldCost} Altın / ${def.industryCost} Sanayi).`,
    };
  }
  return { ok: true, reason: `${def.buildTurns} turda inşa edilebilir.` };
}

export function startGreatProject(
  state: GameState,
  nationId: string,
  projectId: GreatProjectId
): { ok: boolean; log?: string; reason?: string } {
  const chk = canStartGreatProject(state, nationId, projectId);
  if (!chk.ok) return { ok: false, reason: chk.reason };
  const nation = state.nations[nationId];
  const def = GREAT_PROJECTS_V5[projectId];

  nation.gold -= def.goldCost;
  nation.industry -= def.industryCost;
  const turns =
    state.scenarioScale === 'short' ? Math.max(3, Math.ceil(def.buildTurns * 0.6)) : def.buildTurns;
  nation.activeProject = {
    projectId,
    turnsRemaining: turns,
    totalTurns: turns,
  };
  nation.lastMajorActionTurn = state.turn;

  return {
    ok: true,
    log: `${def.icon} ${NATIONS[nationId].name}, "${def.name}" büyük devlet projesini başlattı (-${def.goldCost} altın / -${def.industryCost} sanayi, ${turns} tur).`,
  };
}

export function processTurnStartProjects(state: GameState, nationId: string): string[] {
  const logs: string[] = [];
  const nation = state.nations[nationId];
  if(nation?.goldenAgeTurns) nation.goldenAgeTurns--;
  if (!nation?.activeProject) return logs;
  if(nation.activeProject.projectId==='imperial_railways') nation.industry=Math.max(0,nation.industry-30);

  nation.activeProject.turnsRemaining -= 1;
  if (nation.activeProject.turnsRemaining <= 0) {
    const pid = nation.activeProject.projectId;
    const def = GREAT_PROJECTS_V5[pid];
    nation.activeProject = null;
    if (!nation.completedProjects) nation.completedProjects = [];
    if (!nation.completedProjects.includes(pid)) {
      if(!Object.values(state.nations).some(n=>n.completedProjects?.includes(pid))){
        nation.goldenAgeTurns=(nation.goldenAgeTurns??0)+5;
        nation.reputation=Math.min(100,(nation.reputation??65)+15);
        logs.push(def.name+' Avrupa’da ilk kez tamamlandı. +15 itibar ve 5 tur Altın Çağ.');
      }
      nation.completedProjects.push(pid);
    }

    // Tek seferlik etki: Başkent İmarı
    if (pid === 'capital_beautification') {
      nation.reputation = Math.min(100, (nation.reputation ?? 65) + 10);
      const cap = Object.values(state.cities).find((c) => c.nationId === nationId && c.isCapital);
      if (cap) {
        cap.population = (cap.population ?? 65000) + 25000;
        cap.maxPopulation = (cap.maxPopulation ?? 180000) + 30000;
        cap.satisfaction = Math.min(100, cap.satisfaction + 15);
      }
    }
    if (nation.v5Stats) {
      nation.v5Stats.projectsCompleted = (nation.v5Stats.projectsCompleted ?? 0) + 1;
    }
    logs.push(
      `🏆 BÜYÜK PROJE TAMAMLANDI! ${NATIONS[nationId].name}: ${def.icon} ${def.name} (${def.summary})!`
    );
  }
  return logs;
}
