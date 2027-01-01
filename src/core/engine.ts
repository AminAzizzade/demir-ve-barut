import { writeLog } from './systems/gameLog.js';
import {applyTerrainEffects,imperial,imperialMarch,embarkCost} from './systems/nationalPowers.js';
import {
  coastalBatteries,
  fireCoastalBatteries,
  FortKind,
  getFortBuildCost,
  improveFort,
  isCoastalLandTile,
  recoverForts,
} from './systems/redoubts.js';
import { inContact, payContactLoss, pinnedThisTurn } from './systems/contact.js';
import {removeUnit} from './systems/unitLoss.js';
import {computeUnitMaxMorale} from './systems/production.js';
import { militaryTurn } from './systems/militaryTech.js';
import { createGrandEuropeScenario } from '../data/scenarios/grandEurope.js';
import {initializeProvinces} from './systems/provinces.js';
import { armyOf, domain, cleanArmies, createArmy, addMember } from './systems/armyCommand.js';
import { marchTarget, planMarch } from './systems/armyMovement.js';
import { findLongPath, legalStep } from './hex/pathfinding.js';
import { transferCityWithRegion } from './systems/provinces.js';
import {
  BuildingId,
  CommandedArmy,
  PendingDiplomaticOffer,
  CitySpecializationId,
  CombatResult,
  CrisisKind,
  CrisisResponseChoice,
  EraNumber,
  GameState,
  GreatProjectId,
  HexCoord,
  Season,
  Stance,
  TaxLevel,
  Unit,
} from './types.js';
import { UNIT_TYPES } from '../data/units.js';
import { betweenHumans, isHuman, sendToHuman, showNextOffer, switchPlayer } from './systems/players.js';
import { BUILDINGS, TAX_POLICIES } from '../data/buildings.js';
import { NATIONS } from '../data/nations.js';
import { GENERALS, getGeneralArrivalYear, getOfficerGraduationInterval, graduateAutomaticOfficer, trainOfficer, OfficerBranch, getGeneralDef, getGeneralRuntime } from '../data/generals.js';
import { COMBAT_V4, getCityMaxSlotsForLevel } from '../data/balanceV4.js';
import { hexDistance, hexKey, hexNeighbors } from './hex/coords.js';
import { getReachablePaths, getUnitAt } from './hex/pathfinding.js';
import {
  canUnitAttack,
  canUnitAttackCity,
  executeCitySiegeAttack,
  executeGeneralActiveSkill,
  executeHeavyArtilleryBarrage,
  resolveCombat,
} from './systems/combat.js';
import { processTurnStartSupply, refreshSupplyPaths } from './systems/supply.js';
import {
  demolishCityBuilding,
  ensureCityPopulation,
  previewNationEconomy,
  processTurnStartEconomy,
  repairCityFort,
  setAllCitiesTaxLevel,
  setCitySpecialization,
  setCityTaxLevel,
  startBuildingConstruction,
  upgradeCityLevel,
} from './systems/economy.js';
import {
  buyFoodFromMarket,
  computeNationFoodReport,
  getUnitFoodUpkeep,
  processTurnStartFood,
  sellFoodToMarket,
  sendFoodAidBetween,
  signFoodTradePact,
} from './systems/food.js';
import { processTurnStartProjects, startGreatProject } from './systems/projects.js';
import {
  initiateDiplomaticCrisis,
  processTurnCrises,
  refreshNationalAmbitions,
  resolveCrisisResponse,
  toggleEmbargoBetween,
} from './systems/nationalAmbitions.js';
import {
  buildArtilleryFacility,
  canRecruitLandUnitAtCity,
  disbandUnit,
  getEffectiveUnitCost,
  getFacilityAt,
  handleFacilityCapture,
  moveUnitToReserve,
  processTurnStartFacilities,
  processTurnStartReserves,
  processTurnStartShipyards,
  processTurnStartUnitUpgrades,
  queueArtilleryProduction,
  queueNavalProduction,
  repairArtilleryFacility,
  spawnCompletedUnit,
  startReserveRecall,
  startShipyardUpgrade,
  startUnitUpgrade,
  upgradeArtilleryFacility,
} from './systems/production.js';
import { runEconomyAI } from './systems/economyAI.js';
import { runDiplomacyAI } from './systems/diplomacyAI.js';
import { computeStrategicDirective } from './systems/strategicBrain.js';
import { runTacticalAI } from './systems/tacticalAI.js';
import {
  hasAnyTech,
  processTurnTech,
  recordResearchMilestone,
  selectNationalDoctrine,
  startTechResearch,
} from './systems/tech.js';
import { ECONOMY_V4 } from '../data/balanceV4.js';
import {
  evaluateCallToArms,
  evaluateDiplomaticProposal,
  evaluatePeaceAcceptance,
  hasActedDiplomaticallyThisTurn,
  activateHomelandDefense,
  addCoalitionContribution,
  addWarScore,
  adjustReputation,
  adjustTrust,
  areAtWar,
  callAllyToWar, declineAllyCall, tradeBlockReason, enforceTradeEmbargoes,
  declareWarBetween,
  executeCoalitionPeaceConference,
  getRelation,
  isSupplyPartner,
  processTurnDiplomacy,
  sendDiplomaticEnvoy,
  sendSubsidyGift,
  sendUltimatumBetween,
  signNonAggressionPact,
  signPeaceTreaty,
  toggleAllianceBetween,
  toggleGuaranteeBetween,
  toggleMilitaryAccessBetween,
  toggleTradePactBetween,
} from './systems/diplomacy.js';
import { maybeTriggerPlayerEvent, resolveEventChoice } from './systems/events.js';

const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export interface StepOwnerChange {
  coord: HexCoord;
  prevOwner: string | null;
  newOwner: string;
}

export type VisualActionEvent =
  | { kind: 'move'; unitId: string; path: HexCoord[]; stepChanges: StepOwnerChange[] }
  | {
      kind: 'combat';
      attackerId: string;
      defenderId: string;
      attackerCoord: HexCoord;
      defenderCoord: HexCoord;
      damage: number;
      counterDamage: number;
      fortDamage?: number;
    }
  | { kind: 'banner'; coord: HexCoord; text: string; color: string }
  | { kind: 'era_up'; nationId: string; era: EraNumber };

/** Teklif başka bir oyuncuya gönderildi, sonucu o oyuncunun yanıtı belirleyecek */
export type ProposalResult = boolean | 'sent';

const ARMY_OPTIONS = {
  movementMode: ['together','balanced','independent'],
  formation: ['balanced','offensive','defensive','siege','march'],
  controlMode: ['follow','manual','hold','auto_battle'],
} as const;

export class GameEngine {
  public state: GameState;
  private visualQueue: VisualActionEvent[] = [];

  constructor(initialState: GameState, loading=false) {
    this.state = initialState;
    initializeProvinces(this.state);
    cleanArmies(this.state);
    for(const tile of Object.values(initialState.tiles))if(tile.redoubt){
      tile.redoubt.level ??= 1;
      tile.redoubt.maxHp ??= 100;
    }
    for(const u of Object.values(initialState.units)){
      if(imperial(initialState,u.nationId)){
        const cap=computeUnitMaxMorale(initialState,u.nationId,u.typeId);
        if(!loading && u.morale===u.maxMorale)u.morale=cap;
        u.maxMorale=cap;
      }
      if(!loading && initialState.turn===1 && u.nationId===initialState.activeNationId && u.mpLeft>0 && u.homeMp===undefined){
        const bonus=(u.generalId ? getGeneralDef(initialState,u.generalId)?.mpBonus??0 : 0)
          + Number(imperialMarch(initialState,u)) + Number(u.nationId==='sweden' && UNIT_TYPES[u.typeId].unitClass==='naval');
        const max=UNIT_TYPES[u.typeId].maxMp+bonus;
        u.mpLeft+=max-u.maxMp;u.maxMp=max;
        applyTerrainEffects(initialState,u);
      }
    }
    if (!this.state.activeCrises) this.state.activeCrises = [];
    for (const city of Object.values(this.state.cities)) {
      // Keep existing buildings in older saves, but use the current limit for new construction.
      city.maxSlots = getCityMaxSlotsForLevel(city.level,city.isCapital);
      ensureCityPopulation(city, this.state);
    }
    for (const nationId of this.state.turnOrder) {
      const n = this.state.nations[nationId];
      if (n?.masked) {
        refreshSupplyPaths(this.state, nationId);
        continue; // Başka oyuncunun ülkesi: gizli alanları boştur, onlardan bir şey hesaplanmaz
      }
      if (n) {
        if (n.food === undefined) {
          const cap = computeNationFoodReport(this.state, nationId).storageCapacity;
          n.food = Math.round(cap * 0.65);
        }
        if (n.hunger === undefined) n.hunger = 0;
        if (n.criticalHungerTurns === undefined) n.criticalHungerTurns = 0;
        if (!n.reserves) n.reserves = [];
        if (!n.foodPacts) n.foodPacts = [];
        if (!n.embargoedNations) n.embargoedNations = [];
        if (!n.completedProjects) n.completedProjects = [];
        if (!n.v5Stats) {
          n.v5Stats = {
            demobilizedCount: 0,
            reserveUsedCount: 0,
            reserveRecalledCount: 0,
            homelandTriggeredCount: 0,
            militiaSpawnedCount: 0,
            foodCrisesCount: 0,
            foodRecoveredCount: 0,
            foodBought: 0,
            foodSold: 0,
            projectsCompleted: 0,
            ambitionsCompleted: 0,
            crisesStarted: 0,
            crisesResolvedPeacefully: 0,
            crisesEscalatedToWar: 0,
          };
        }
      }
      refreshSupplyPaths(this.state, nationId);
      refreshNationalAmbitions(this.state, nationId, !n?.ambitions || n.ambitions.length === 0);
      this.state.nations[nationId].lastSummary = previewNationEconomy(this.state, nationId);
    }
  }

  public drainVisualEvents(): VisualActionEvent[] {
    const copy = this.visualQueue;
    this.visualQueue = [];
    return copy;
  }

  public serialize(): string {
    return JSON.stringify(this.state);
  }

  public static deserialize(json: string): GameEngine {
    const parsed = JSON.parse(json) as GameState;
    // Legacy grand campaigns only stored current control, which may reflect conquests.
    if (parsed.scenarioScale === 'grand' &&
        Object.values(parsed.tiles).some(t => t.terrain !== 'water' && !t.provinceCityId)) {
      const original = createGrandEuropeScenario();
      const cities = Object.values(parsed.cities);
      const sameMap = cities.length === Object.keys(original.cities).length &&
        cities.every(c => {
          const start = original.cities[c.id];
          return start && start.coreNationId === c.coreNationId && hexKey(start.coord) === hexKey(c.coord);
        }) && Object.keys(parsed.tiles).length === Object.keys(original.tiles).length &&
        Object.entries(parsed.tiles).every(([key,t]) => original.tiles[key] &&
          (original.tiles[key].terrain === 'water') === (t.terrain === 'water'));
      if (sameMap) {
        for (const [key,tile] of Object.entries(parsed.tiles)) {
          tile.provinceCityId ??= original.tiles[key].provinceCityId;
        }
      }
    }
    return new GameEngine(parsed,true);
  }

  /** V3 Savaş Desteği Kartopu Freni: Tur başı zafer bonusu tavanı (+6) ve uzun savaşta azalan getiri */
  private grantVictoryWarSupport(winnerId: string, rawGain: number, warTurns: number): void {
    const nation = this.state.nations[winnerId];
    if (!nation || rawGain <= 0) return;
    const scaled = warTurns >= 8 ? Math.max(1, Math.floor(rawGain * 0.5)) : rawGain;
    const used = nation.warSupportGainThisTurn ?? 0;
    const allowed = Math.max(0, 6 - used);
    const applied = Math.min(scaled, allowed);
    if (applied > 0) {
      nation.warSupport = Math.min(100, nation.warSupport + applied);
      nation.warSupportGainThisTurn = used + applied;
    }
  }

  /** `owners` verilirse online oyunda kaydı yalnızca o ülkelerin oyuncuları görür. */
  public addLog(msg: string, owners: string[] | null = null): void {
    writeLog(this.state, msg, owners);
  }

  /** Krizler herkese duyurulur, ödenen altının tutarını yalnızca taraflar bilir. */
  private addCrisisLog(msg: string, sides: string[]): void {
    this.addLog(msg, /\d+ Altın/.test(msg) ? sides : null);
  }

  /** Kaynak, üretim, araştırma ve ordu emirleri gibi rakibin görmemesi gereken kayıtlar */
  private addPrivateLog(msg: string, ...owners: string[]): void {
    writeLog(this.state, msg, owners.length ? owners : [this.state.activeNationId]);
  }

  public createArmy(id:string,name:string){return createArmy(this.state,id,name);}
  public assignToArmy(key:string,id:string){
    const a=this.state.armies?.[key];
    return !!a && addMember(this.state,a,id);
  }
  private ownArmy(key:string){
    const a=this.state.armies?.[key];
    return a && a.nationId===this.state.activeNationId ? a : undefined;
  }
  public renameArmy(key:string,name:string):boolean{
    const a=this.ownArmy(key),clean=name.trim().slice(0,50);
    if(!a||!clean)return false;
    a.name=clean;return true;
  }
  public disbandArmy(key:string):boolean{
    if(!this.ownArmy(key))return false;
    delete this.state.armies![key];return true;
  }
  public removeFromArmy(key:string,id:string):boolean{
    const a=this.ownArmy(key);
    if(!a?.memberUnitIds.includes(id))return false;
    a.memberUnitIds=a.memberUnitIds.filter(x=>x!==id);
    if(this.state.units[id])this.state.units[id].independentOrders=false;
    return true;
  }
  public setArmyCommander(key:string,id:string):boolean{
    const a=this.ownArmy(key),u=this.state.units[id];
    if(!a||a.commanderUnitId||!u?.generalId||u.nationId!==a.nationId||armyOf(this.state,id)||domain(u)!==a.domain)return false;
    a.commanderUnitId=id;return true;
  }
  public setArmyOption<K extends keyof typeof ARMY_OPTIONS>(key:string,option:K,value:CommandedArmy[K]):boolean{
    const a=this.ownArmy(key);
    if(!a||!Object.hasOwn(ARMY_OPTIONS,option)||!(ARMY_OPTIONS[option] as readonly string[]).includes(value))return false;
    a[option]=value;
    if(option==='controlMode'&&(value==='hold'||value==='manual'))a.targetCoord=null;
    return true;
  }
  public toggleIndependentOrders(id:string):boolean{
    const u=this.state.units[id];
    if(!u||u.nationId!==this.state.activeNationId||!armyOf(this.state,id))return false;
    u.independentOrders=!u.independentOrders;return true;
  }
  public marchFollowers(key:string){
    const a=this.state.armies?.[key];
    if(!a||a.nationId!==this.state.activeNationId) return 0;
    const c=a.commanderUnitId&&this.state.units[a.commanderUnitId];
    if(!c||!c.generalId||a.controlMode==='hold'||a.controlMode==='manual') return 0;
    let count=0;
    for(const o of planMarch(this.state,a,c.coord,true)) if(this.moveUnit(o.id,o.to,true)) count++;
    if(count) a.lastProgressTurn=this.state.turn;
    if(a.controlMode==='auto_battle'){
      for(const id of a.memberUnitIds){
        const u=this.state.units[id];
        if(!u||u.independentOrders||u.autoMarchTarget||u.manualOverrideTurn===this.state.turn)continue;
        const victim=Object.values(this.state.units).filter(v=>canUnitAttack(this.state,u,v)).sort((x,y)=>x.hp-y.hp)[0];
        if(victim)this.attackUnit(id,victim.id,undefined,true);
      }
    }
    cleanArmies(this.state);
    return count;
  }
  public march(key:string,goal:HexCoord){
    const a=this.state.armies?.[key];
    if(!a||a.nationId!==this.state.activeNationId) return 0;
    a.targetCoord=null;
    let count=0;
    for(const o of planMarch(this.state,a,goal)) if(this.moveUnit(o.id,o.to,true)) count++;
    if(count) a.lastProgressTurn=this.state.turn;
    if(a.controlMode==='auto_battle'){
      for(const id of [a.commanderUnitId,...a.memberUnitIds]){
        if(!id)continue;
        const u=this.state.units[id];
        if(!u||u.independentOrders||u.autoMarchTarget||u.manualOverrideTurn===this.state.turn)continue;
        const victim=Object.values(this.state.units).filter(v=>canUnitAttack(this.state,u,v)).sort((x,y)=>x.hp-y.hp)[0];
        if(victim)this.attackUnit(id,victim.id,undefined,true);
      }
    }
    cleanArmies(this.state);
    return count;
  }
  public cancelAutoMarch(id:string){
    const s=this.state,u=s.units[id];
    if(!u||u.nationId!==s.playerNationId)return;
    u.autoMarchTarget=null;
    const a=armyOf(s,id);
    if(a?.commanderUnitId===id)a.targetCoord=null;
  }

  public setAutoMarch(id:string,goal:HexCoord):boolean {
    const s=this.state,u=s.units[id];
    if(!u||s.winnerNationId||s.activeNationId!==s.playerNationId||u.nationId!==s.playerNationId||
      u.upgradingTo||u.routedTurns||u.stance==='square'||findLongPath(s,u,goal).length<2)return false;
    const a=armyOf(s,id);
    if(a?.commanderUnitId===id){
      if(a.controlMode==='hold'||a.controlMode==='manual')return false;
      a.targetCoord={...goal};
    }else u.autoMarchTarget={...goal};
    u.manualOverrideTurn=undefined;
    return this.advanceMarch(id);
  }

  private advanceMarch(id:string):boolean {
    const s=this.state,u=s.units[id],goal=marchTarget(s,u);
    if(!goal)return false;
    const group=armyOf(s,id);
    const army=group?.commanderUnitId===id?group:null;
    const label=army?.name??UNIT_TYPES[u.typeId].name;
    const stop=(reason:string,arrived=false)=>{
      this.cancelAutoMarch(id);
      if(army&&!arrived)for(const member of army.memberUnitIds){
        if(s.units[member])s.units[member].manualOverrideTurn=s.turn;
      }
      const tile=s.tiles[hexKey(u.coord)];
      const place=s.cities[tile?.cityId??tile?.provinceCityId??'']?.name;
      this.addPrivateLog((arrived?'⚑ ':'⚠ ')+label+(place?' · '+place+' civarı':'')+' · '+reason);
      return arrived;
    };
    if(hexKey(u.coord)===hexKey(goal))return stop('Hedefe ulaştı.',true);
    if(u.upgradingTo||u.routedTurns||u.stance==='square'||army?.controlMode==='manual'||army?.controlMode==='hold')
      return stop('Yürüyüş emri kesildi.');
    const enemies=Object.values(s.units).filter(v=>v.nationId!==u.nationId && areAtWar(s,u.nationId,v.nationId));
    const danger=(p:HexCoord)=>enemies.some(v=>hexDistance(p,v.coord)<=2);
    const warning='Düşman görüldü, yürüyüş durdu.';
    const blocked='Rota kapandı, yürüyüş durdu.';
    if(danger(u.coord)||army?.memberUnitIds.some(key=>{
      const v=s.units[key];return v&&!v.independentOrders&&!v.autoMarchTarget&&danger(v.coord);
    }))return stop(warning);
    const path=findLongPath(s,u,goal);
    if(!path.length)return stop(blocked);
    if(u.mpLeft<=0)return true;
    const reachable=getReachablePaths(s,u);
    // Check the exact path moveUnit would use, including intermediate hexes.
    let step:HexCoord|undefined;
    for(const p of path.slice(1)){
      const node=reachable.get(hexKey(p));
      if(!node)continue;
      if(node.path.some(danger))return stop(warning);
      step=p;
    }
    if(!step)return u.mpLeft<u.maxMp ? true : stop(blocked);
    const orders=army?planMarch(s,army,step):[{id,to:step,path:reachable.get(hexKey(step))!.path}];
    if(orders.some(o=>o.path.some(danger)))return stop(warning);
    let moved=false;
    for(const order of orders){
      const v=s.units[order.id];
      const actual=getReachablePaths(s,v).get(hexKey(order.to));
      if(!actual||actual.path.some(danger))return stop(actual?warning:blocked);
      if(this.moveUnit(order.id,order.to,true))moved=true;
    }
    if(!moved)return stop(blocked);
    if(army)army.lastProgressTurn=s.turn;
    if(hexKey(u.coord)===hexKey(goal))return stop('Hedefe ulaştı.',true);
    return true;
  }

  private recordOrder(id:string){
    this.cancelAutoMarch(id);
    const s=this.state,a=armyOf(s,id);
    if(a && s.units[id] && !s.nations[a.nationId].isAI) s.units[id].manualOverrideTurn=s.turn;
  }
  public canEmbarkUnit(unitId: string): { ok: boolean; reason: string; waterCoord?: HexCoord; cost: number } {
    const cost = embarkCost(this.state.activeNationId);
    const unit = this.state.units[unitId];
    if (!unit || unit.nationId !== this.state.activeNationId) {
      return { ok: false, reason: 'Birlik seçili değil', cost };
    }
    const def = UNIT_TYPES[unit.typeId];
    if (def.unitClass === 'naval') return { ok: false, reason: 'Zaten savaş gemisi', cost };
    if (unit.embarked) return { ok: false, reason: 'Zaten denizde', cost };
    if (unit.isHomelandMilitia) return { ok: false, reason: 'Vatan milisi denize açılamaz', cost };
    if (unit.upgradingTo || unit.routedTurns > 0) return { ok: false, reason: 'Birlik hazır değil', cost };
    if (unit.mpLeft <= Number(!!unit.homeMp) || pinnedThisTurn(this.state, unit)) return { ok: false, reason: 'Hareket puanı bitti', cost };
    const nation = this.state.nations[unit.nationId];
    if (!nation || nation.gold < cost) return { ok: false, reason: `${cost} Altın gerekir`, cost };
    const waterCoord = hexNeighbors(unit.coord).find((n) => {
      const t = this.state.tiles[hexKey(n)];
      return t && t.terrain === 'water' && !getUnitAt(this.state, n);
    });
    if (!waterCoord) return { ok: false, reason: 'Bitişik boş deniz karesi yok', cost };
    return { ok: true, reason: `${cost} Altın ile denize açıl`, waterCoord, cost };
  }

  public embarkUnit(unitId: string): boolean {
    const check = this.canEmbarkUnit(unitId);
    if (!check.ok || !check.waterCoord) return false;
    const unit = this.state.units[unitId];
    const nation = this.state.nations[unit.nationId];
    const fromCoord = { ...unit.coord };
    const leavesContact = inContact(this.state, unit);
    nation.gold -= check.cost;
    unit.embarked = true;
    unit.stance = 'line';
    unit.coord = { ...check.waterCoord };
    unit.mpLeft = Math.max(0, unit.mpLeft - 1 - Number(!!unit.homeMp));
    unit.homeMp=false;
    this.recordOrder(unitId);
    this.visualQueue.push({
      kind: 'move',
      unitId: unit.id,
      path: [fromCoord, { ...check.waterCoord }],
      stepChanges: [],
    });
    if (leavesContact) this.applyContactLoss(unit);
    this.addPrivateLog(`⛵ ${unit.customName || UNIT_TYPES[unit.typeId].name} (${check.cost} Altın) nakliye gemisiyle denize açıldı!`);
    return true;
  }

  /** Canlı mod: düşmana bitişikken yerinden ayrılan birlik bedel öder ve o tur durur. */
  private applyContactLoss(unit: Unit): void {
    const loss = payContactLoss(this.state, unit);
    if (loss > 0) this.visualQueue.push({ kind: 'banner', coord: { ...unit.coord }, text: `Temastan çekildi: −${loss} can`, color: '#fca5a5' });
  }

  public moveUnit(unitId: string, target: HexCoord,automatic=false): boolean {
    if (this.state.winnerNationId) return false;
    const unit = this.state.units[unitId];
    if (!unit || unit.nationId !== this.state.activeNationId) return false;

    const reachable = getReachablePaths(this.state, unit);
    const targetKey = hexKey(target);
    const node = reachable.get(targetKey);
    if (!node) return false;

    // Barış halindeki ülkenin şehrinden geçmeye çalışırsa engelle
    for (let i = 1; i < node.path.length; i++) {
      if(!legalStep(this.state,unit,node.path[i])) return false;
    }

    // Yol üzerindeki HER ara kareyi sırayla yürü ve hakimiyet altına al (ışınlanma yok!)
    const stepChanges: StepOwnerChange[] = [];
    const affectedNations = new Set<string>([unit.nationId]);
    for (let i = 1; i < node.path.length; i++) {
      const stepCoord = node.path[i];
      const stepKey = hexKey(stepCoord);
      const tile = this.state.tiles[stepKey];
      if (!tile) continue;

      if(!tile.ownerNationId || !isSupplyPartner(this.state, unit.nationId, tile.ownerNationId))unit.homeMp=false;
      if(tile.redoubt && tile.redoubt.nationId!==unit.nationId && areAtWar(this.state,unit.nationId,tile.redoubt.nationId)){
        tile.redoubt.nationId=unit.nationId;
        tile.redoubt.hp=Math.min(tile.redoubt.hp,Math.floor(tile.redoubt.maxHp*.25));
      }
      if (tile.cityId) {
        const city = this.state.cities[tile.cityId];
        if (city && city.nationId !== unit.nationId && areAtWar(this.state, unit.nationId, city.nationId)) {
          const prevOwnerId = city.nationId;
          affectedNations.add(prevOwnerId);
          const prevOwner = NATIONS[prevOwnerId]?.name ?? prevOwnerId;
          transferCityWithRegion(this.state, city.id, unit.nationId, true);
          city.fortHp = 0;
          city.occupationTurns = city.isPort ? 1 : 2;
          city.satisfaction = Math.min(city.satisfaction, 45);
          city.construction = null;
          // §2.2: Tersane/liman kaybedildiğinde düşman tamamlanmamış gemi üretimini ücretsiz devralamaz!
          city.navalQueue = [];
          city.readyNavalUnitTypeId = null;
          city.shipyardConstruction = null;
          // §8.4: Şehir ele geçirme moral bonusu (+12)
          unit.morale = Math.min(unit.maxMorale, unit.morale + COMBAT_V4.moraleGainCaptureCity);
          const wsGain = city.isCapital ? 30 : city.isPort ? 22 : 16;
          addWarScore(this.state, unit.nationId, prevOwnerId, wsGain, 'city');
          // ZAFER İVMESİ + KARTOPU FRENİ: Kısa sürede geri al-ver sömürüsü engellenir, anavatan düşüşü yumuşatılır
          const warRel = getRelation(this.state, unit.nationId, prevOwnerId);
          if (warRel) warRel.lastCityCaptureTurn = this.state.turn;
          const recentlyFlipped =
            city.lastCaptureTurn !== undefined && this.state.turn - city.lastCaptureTurn <= 3;
          city.lastCaptureTurn = this.state.turn;
          if (!recentlyFlipped) {
            this.grantVictoryWarSupport(unit.nationId, city.isCapital ? 6 : 3, warRel?.warTurns ?? 1);
          }
          if (this.state.nations[prevOwnerId]) {
            const defCores = Object.values(this.state.cities).filter((c) => c.coreNationId === prevOwnerId);
            const defOccupied = defCores.filter((c) => c.nationId !== prevOwnerId).length;
            const deepHomeland = defCores.length > 0 && defOccupied / defCores.length >= 0.25;
            const loseDrop = city.isCapital ? (deepHomeland ? 10 : 13) : deepHomeland ? 5 : 7;
            this.state.nations[prevOwnerId].warSupport = Math.max(
              0,
              this.state.nations[prevOwnerId].warSupport - loseDrop
            );
          }
          if (
            this.state.coalition &&
            this.state.coalition.targetId === prevOwnerId &&
            this.state.coalition.memberIds.includes(unit.nationId)
          ) {
            addCoalitionContribution(this.state, unit.nationId, city.isCapital ? 45 : 25);
          }
          this.addLog(
            `${NATIONS[unit.nationId].name}, ${city.name} şehrini (${prevOwner}) ele geçirdi! (+${wsGain} Barış Kredisi)`
          );
          this.checkVictory();
        }
      }

      // §2.1: Düşman bağımsız Topçu Tesisini ele geçir (yarım üretim iptal, tesis hasarlı devralınır)
      const facOnStep = getFacilityAt(this.state, stepCoord);
      if (facOnStep && facOnStep.nationId !== unit.nationId && areAtWar(this.state, unit.nationId, facOnStep.nationId)) {
        const capLog = handleFacilityCapture(this.state, facOnStep, unit.nationId);
        this.addLog(capLog);
      }

      // Yalnızca düşmanla savaş halindeyse veya tarafsızsa o ara kareyi ele geçir
      if (
        !tile.ownerNationId ||
        tile.ownerNationId === unit.nationId ||
        areAtWar(this.state, unit.nationId, tile.ownerNationId)
      ) {
        const prevOwner = tile.ownerNationId;
        if (prevOwner !== unit.nationId) {
          stepChanges.push({ coord: { ...stepCoord }, prevOwner, newOwner: unit.nationId });
        }
        tile.ownerNationId = unit.nationId;
      }
    }

    const leavesContact = inContact(this.state, unit);
    unit.coord = { ...target };
    if (unit.embarked && this.state.tiles[targetKey]?.terrain !== 'water') {
      unit.embarked = false;
      delete unit.landingTargetId;
      delete unit.returningToCoast;
      this.addLog(`⚓ ${unit.customName || UNIT_TYPES[unit.typeId].name} karaya çıktı!`);
    }
    if(!automatic)this.recordOrder(unitId);
    unit.mpLeft = Math.max(0, unit.mpLeft - node.cost);
    unit.mpSpentThisTurn = (unit.mpSpentThisTurn ?? 0) + node.cost;
    this.visualQueue.push({ kind: 'move', unitId: unit.id, path: node.path, stepChanges });
    if (leavesContact) this.applyContactLoss(unit);

    // AI turlarında ikmal yenilemesi her tekil adımda değil, o AI'ın tüm taktik hamlesi bitince 1 kez yapılır!
    if (!this.state.nations[unit.nationId]?.isAI) {
      for (const nationId of this.state.turnOrder) {
        refreshSupplyPaths(this.state, nationId);
        this.state.nations[nationId].lastSummary = previewNationEconomy(this.state, nationId);
      }
    } else if (affectedNations.size > 1) {
      // Şehir ele geçirildiyse sadece kaybeden/kazanan ikmalini hemen yenile
      for (const nationId of affectedNations) {
        refreshSupplyPaths(this.state, nationId);
      }
    }
    return true;
  }

  public attackUnit(attackerId: string, defenderId: string, rng?: () => number, automatic=false): CombatResult | null {
    if (this.state.winnerNationId) return null;
    const attacker = this.state.units[attackerId];
    const defender = this.state.units[defenderId];
    if (!attacker || !defender || attacker.nationId !== this.state.activeNationId) return null;
    if (!canUnitAttack(this.state, attacker, defender)) return null;

    const atkCoord = { ...attacker.coord };
    const defCoord = { ...defender.coord };
    const defNationId = defender.nationId;
    const atkHadGeneral = Boolean(attacker.generalId);
    const defHadGeneral = Boolean(defender.generalId);
    const result = resolveCombat(this.state, attacker, defender, rng);
    this.addLog(result.summary);
    this.visualQueue.push({
      kind: 'combat',
      attackerId: attacker.id,
      defenderId: defender.id,
      attackerCoord: atkCoord,
      defenderCoord: defCoord,
      damage: result.damageDealt,
      counterDamage: result.counterDamage,
      fortDamage: result.fortDamage,
    });
    if (result.attackerPromoted) {
      this.visualQueue.push({
        kind: 'banner',
        coord: atkCoord,
        text: `🎖 TERFİ: ${result.attackerPromoted}!`,
        color: '#facc15',
      });
    }
    if (result.attackerBecameVeteran) {
      const mLog = recordResearchMilestone(this.state, attacker.nationId, 'veteran_created');
      if (mLog) this.addPrivateLog(mLog, attacker.nationId);
    }
    if (result.defenderBecameVeteran) {
      const mLog = recordResearchMilestone(this.state, defNationId, 'veteran_created');
      if (mLog) this.addPrivateLog(mLog, defNationId);
    }
    if (result.fortDamage > 0 && UNIT_TYPES[attacker.typeId]?.unitClass === 'artillery') {
      const mLog = recordResearchMilestone(this.state, attacker.nationId, 'artillery_fort_assist');
      if (mLog) this.addPrivateLog(mLog, attacker.nationId);
    }
    const combatWarRel = getRelation(this.state, attacker.nationId, defNationId);
    if (result.defenderDestroyed) {
      const atkCls = UNIT_TYPES[attacker.typeId]?.unitClass;
      if (atkCls === 'infantry' || atkCls === 'skirmisher') {
        const mLog = recordResearchMilestone(this.state, attacker.nationId, 'infantry_win');
        if (mLog) this.addPrivateLog(mLog, attacker.nationId);
      } else if (atkCls === 'naval') {
        const mLog = recordResearchMilestone(this.state, attacker.nationId, 'naval_win');
        if (mLog) this.addPrivateLog(mLog, attacker.nationId);
      }
      addWarScore(this.state, attacker.nationId, defNationId, 6 + (defHadGeneral ? 8 : 0), 'battle');
      this.grantVictoryWarSupport(attacker.nationId, 2, combatWarRel?.warTurns ?? 1);
      this.state.nations[defNationId].warSupport = Math.max(0, this.state.nations[defNationId].warSupport - 3);
      if (
        this.state.coalition &&
        this.state.coalition.targetId === defNationId &&
        this.state.coalition.memberIds.includes(attacker.nationId)
      ) {
        addCoalitionContribution(this.state, attacker.nationId, 12);
      }
    }
    if (result.attackerDestroyed) {
      const defTile = this.state.tiles[hexKey(defCoord)];
      const defCity = defTile?.cityId ? this.state.cities[defTile.cityId] : null;
      if (defCity && defCity.isCapital && defCity.nationId === defNationId) {
        const mLog = recordResearchMilestone(this.state, defNationId, 'capital_defended');
        if (mLog) this.addPrivateLog(mLog, defNationId);
      }
      addWarScore(this.state, defNationId, attacker.nationId, 6 + (atkHadGeneral ? 8 : 0), 'battle');
      this.grantVictoryWarSupport(defNationId, 2, combatWarRel?.warTurns ?? 1);
      this.state.nations[attacker.nationId].warSupport = Math.max(0, this.state.nations[attacker.nationId].warSupport - 3);
      if (
        this.state.coalition &&
        this.state.coalition.targetId === attacker.nationId &&
        this.state.coalition.memberIds.includes(defNationId)
      ) {
        addCoalitionContribution(this.state, defNationId, 12);
      }
    }
    this.checkVictory();

    if (!this.state.nations[attacker.nationId]?.isAI) {
      for (const nationId of this.state.turnOrder) {
        refreshSupplyPaths(this.state, nationId);
        this.state.nations[nationId].lastSummary = previewNationEconomy(this.state, nationId);
      }
    }
    if(!automatic)this.recordOrder(attackerId);
    cleanArmies(this.state);
    return result;
  }

  public attackCity(
    attackerId: string,
    cityId: string
  ): { fortDamage: number; attackerDamage: number; breached: boolean; log: string } | null {
    const attacker = this.state.units[attackerId];
    const city = this.state.cities[cityId];
    if (!attacker || !city || attacker.nationId !== this.state.activeNationId) return null;
    if (!canUnitAttackCity(this.state, attacker, city)) return null;

    const result = executeCitySiegeAttack(this.state, attacker, city);
    this.visualQueue.push({
      kind: 'combat',
      attackerId: attacker.id,
      defenderId: city.id,
      attackerCoord: { ...attacker.coord },
      defenderCoord: { ...city.coord },
      damage: result.fortDamage,
      counterDamage: result.attackerDamage,
      fortDamage: result.fortDamage,
    });
    this.addLog(result.log);
    this.recordOrder(attackerId);
    return result;
  }

  public setStance(unitId: string, stance: Stance): boolean {
    const unit = this.state.units[unitId];
    if (!unit || unit.nationId !== this.state.activeNationId || unit.upgradingTo) return false;
    const def = UNIT_TYPES[unit.typeId];
    if (stance === 'square' && !def.canSquare) return false;

    const spent = unit.mpSpentThisTurn ?? 0;
    this.recordOrder(unitId);
    unit.stance = stance;
    if (stance === 'square') {
      unit.mpLeft = 0;
    } else if (stance === 'line') {
      // Check #1: Kısmi hareket sonrası march → line geçişinde harcanmış MP kesin düşülür!
      unit.mpLeft = Math.max(0, Math.min(unit.mpLeft, unit.maxMp + Number(!!unit.homeMp) - spent));
    } else if (stance === 'march' && !unit.marchBonusUsedThisTurn && spent === 0 && unit.mpLeft === unit.maxMp + Number(!!unit.homeMp)) {
      // Yürüyüş düzeni bonusu tur başına yalnızca 1 kez ve hareket edilmemişken alınır!
      unit.mpLeft += 1;
      unit.marchBonusUsedThisTurn = true;
    }
    return true;
  }

  public setCityTax(cityId: string, taxLevel: TaxLevel): boolean {
    const existing = this.state.cities[cityId];
    if (!existing || existing.taxLevel === taxLevel) return false;
    const ok = setCityTaxLevel(this.state, cityId, taxLevel);
    if (ok) {
      const city = this.state.cities[cityId];
      if (!this.state.nations[city.nationId]?.isAI) {
        this.state.nations[city.nationId].lastSummary = previewNationEconomy(this.state, city.nationId);
        this.addPrivateLog(`${city.name} vergi politikası "${TAX_POLICIES[taxLevel].label}" olarak ayarlandı.`);
      }
    }
    return ok;
  }

  public setAllCitiesTax(taxLevel: TaxLevel): boolean {
    const count = setAllCitiesTaxLevel(this.state, this.state.activeNationId, taxLevel);
    if (count === 0) return false;
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    if (this.state.activeNationId === this.state.playerNationId) {
      this.addPrivateLog(`🏛 Tüm şehirlerin (${count}) vergi politikası "${TAX_POLICIES[taxLevel].label}" yapıldı.`);
    }
    return true;
  }

  public setCitySpecialization(cityId: string, specId: CitySpecializationId): boolean {
    const res = setCitySpecialization(this.state, cityId, specId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    if (specId === 'industry_hub') {
      const mLog = recordResearchMilestone(this.state, this.state.activeNationId, 'industry_hub');
      if (mLog) this.addPrivateLog(mLog);
    }
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public repairFort(cityId: string): boolean {
    const res = repairCityFort(this.state, cityId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  public setAutoReinforceMode(mode: 'all' | 'priority' | 'off'): void {
    const n = this.state.nations[this.state.playerNationId];
    if (n) n.autoReinforceMode = mode;
  }

  public toggleAutoDevelopCities(): void {
    const n = this.state.nations[this.state.playerNationId];
    if (n) n.autoDevelopCities = !n.autoDevelopCities;
  }

  public buildArtilleryFacility(coord: HexCoord): boolean {
    const res = buildArtilleryFacility(this.state, this.state.activeNationId, coord);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public upgradeArtilleryFacility(facilityId: string): boolean {
    const res = upgradeArtilleryFacility(this.state, facilityId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  public repairArtilleryFacility(facilityId: string): boolean {
    const res = repairArtilleryFacility(this.state, facilityId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  public queueArtillery(facilityId: string, typeId: string): boolean {
    const res = queueArtilleryProduction(this.state, facilityId, typeId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  public upgradeShipyard(cityId: string): boolean {
    const res = startShipyardUpgrade(this.state, cityId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  public queueNavalUnit(cityId: string, typeId: string): boolean {
    const res = queueNavalProduction(this.state, cityId, typeId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  public startUnitUpgrade(unitId: string): boolean {
    const res = startUnitUpgrade(this.state, unitId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  // ===== V5 TERHİS, YEDEK ORDU, ERZAK TİCARETİ, BÜYÜK PROJELER, DOKTRİN VE KRİZLER =====

  public disbandUnit(unitId: string): boolean {
    const res = disbandUnit(this.state, unitId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public moveUnitToReserve(unitId: string): boolean {
    const res = moveUnitToReserve(this.state, unitId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public recallReserveUnit(reserveId: string, cityId: string): boolean {
    const res = startReserveRecall(this.state, this.state.activeNationId, reserveId, cityId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    return true;
  }

  public buyFood(amount: number): boolean {
    const res = buyFoodFromMarket(this.state, this.state.activeNationId, amount);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public sellFood(amount: number): boolean {
    const res = sellFoodToMarket(this.state, this.state.activeNationId, amount);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public sendFoodAid(targetNationId: string, amount: number): boolean {
    const res = sendFoodAidBetween(this.state, this.state.activeNationId, targetNationId, amount);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log, this.state.activeNationId, targetNationId);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public signFoodPact(targetNationId: string, amountPerTurn: number, durationTurns = 8): boolean {
    if (betweenHumans(this.state, this.state.activeNationId, targetNationId)) return false; // Onay akışı yok
    const res = signFoodTradePact(
      this.state,
      this.state.activeNationId,
      targetNationId,
      amountPerTurn,
      durationTurns
    );
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log, this.state.activeNationId, targetNationId);
    return true;
  }

  public startGreatProject(projectId: GreatProjectId): boolean {
    const res = startGreatProject(this.state, this.state.activeNationId, projectId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public selectDoctrine(doctrineId: string): boolean {
    const res = selectNationalDoctrine(this.state, this.state.activeNationId, doctrineId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public toggleEmbargo(targetNationId: string): boolean {
    const res = toggleEmbargoBetween(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public initiateCrisis(targetNationId: string, kind: CrisisKind, targetCityId?: string): boolean {
    const res = initiateDiplomaticCrisis(this.state, this.state.activeNationId, targetNationId, kind, targetCityId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    return true;
  }

  public respondCrisis(crisisId: string, choice: CrisisResponseChoice): boolean {
    const crisis = this.state.activeCrises?.find((c) => c.id === crisisId);
    const res = resolveCrisisResponse(this.state, crisisId, choice);
    if (!res.ok) return false;
    if (res.log) this.addCrisisLog(res.log, crisis ? [crisis.initiatorId, crisis.targetId] : []);
    for (const nid of this.state.turnOrder) {
      refreshSupplyPaths(this.state, nid);
      this.state.nations[nid].lastSummary = previewNationEconomy(this.state, nid);
    }
    return true;
  }

  public renameUnit(unitId: string, newName: string): boolean {
    const unit = this.state.units[unitId];
    const clean = newName.trim().slice(0, 28);
    if (!unit || unit.nationId !== this.state.activeNationId || !clean) return false;
    unit.customName = clean;
    return true;
  }

  public useGeneralSkill(unitId: string): boolean {
    const unit = this.state.units[unitId];
    if (!unit || unit.nationId !== this.state.activeNationId) return false;
    const res = executeGeneralActiveSkill(this.state, unit);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    if (res.effectText) {
      this.visualQueue.push({ kind: 'banner', coord: { ...unit.coord }, text: res.effectText, color: '#fde047' });
    }
    return true;
  }

  public useArtilleryBarrage(unitId: string, targetCoord: HexCoord): boolean {
    const unit = this.state.units[unitId];
    if (!unit || unit.nationId !== this.state.activeNationId) return false;
    const res = executeHeavyArtilleryBarrage(this.state, unit, targetCoord);
    if (!res.ok) return false;
    this.recordOrder(unitId);
    if (res.log) this.addLog(res.log);
    this.visualQueue.push({
      kind: 'banner',
      coord: { ...targetCoord },
      text: `💥 BOMBARDIMAN (-${res.damage ?? 0})`,
      color: '#f97316',
    });
    return true;
  }

  public startConstruction(cityId: string, buildingId: BuildingId): boolean {
    const ok = startBuildingConstruction(this.state, cityId, buildingId);
    if (ok) {
      const city = this.state.cities[cityId];
      const def = BUILDINGS[buildingId];
      this.addPrivateLog(`🏗 ${city.name}: ${def.name} Sv. ${city.construction?.targetLevel} inşaatı başladı (${city.construction?.turnsRemaining} tur).`);
      this.state.nations[city.nationId].lastSummary = previewNationEconomy(this.state, city.nationId);
    }
    return ok;
  }

  public upgradeCity(cityId: string): boolean {
    const res = upgradeCityLevel(this.state, cityId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log);
    const city = this.state.cities[cityId];
    this.state.nations[city.nationId].lastSummary = previewNationEconomy(this.state, city.nationId);
    return true;
  }

  public demolishBuilding(cityId: string, buildingId: BuildingId): boolean {
    const ok = demolishCityBuilding(this.state, cityId, buildingId);
    if (ok) {
      const city = this.state.cities[cityId];
      this.addPrivateLog(`🔨 ${city.name}: ${BUILDINGS[buildingId].name} kaldırıldı.`);
      this.state.nations[city.nationId].lastSummary = previewNationEconomy(this.state, city.nationId);
    }
    return ok;
  }

  public researchTech(techId: string): boolean {
    const msg = startTechResearch(this.state, this.state.activeNationId, techId);
    if (!msg) return false;
    this.addPrivateLog(msg);
    return true;
  }

  public recruitUnit(cityId: string, typeId: string): boolean {
    const city = this.state.cities[cityId];
    const def = UNIT_TYPES[typeId];
    if (!city || !def || city.nationId !== this.state.activeNationId) return false;
    // §2.1 & §2.2: Topçu ASLA şehirden üretilemez; gemiler tersane kuyruğundan üretilir!
    if (!canRecruitLandUnitAtCity(this.state, city, typeId).ok) return false;

    const nation = this.state.nations[city.nationId];
    const cost = getEffectiveUnitCost(this.state, city.nationId, typeId, city);
    const recruitFoodCost = getUnitFoodUpkeep(def) * 2;
    if (
      nation.gold < cost.gold ||
      nation.manpower < cost.manpower ||
      nation.industry < cost.industry ||
      (nation.food ?? 0) < recruitFoodCost
    ) {
      return false;
    }

    nation.gold -= cost.gold;
    nation.manpower -= cost.manpower;
    nation.industry -= cost.industry;
    nation.food = Math.max(0, (nation.food ?? 0) - recruitFoodCost);

    spawnCompletedUnit(this.state, city.nationId, typeId, city.coord, city);
    this.addPrivateLog(`${city.name} şehrinde ${def.name} basıldı.`);
    if (!nation.isAI) {
      refreshSupplyPaths(this.state, city.nationId);
    }
    nation.lastSummary = previewNationEconomy(this.state, city.nationId);
    return true;
  }

  public recruitNewOfficer(nationId:string, branch:OfficerBranch|'auto'='auto', rng=Math.random):string|null {
    const id=trainOfficer(this.state,nationId,branch,rng);
    if(!id)return null;
    const officer=getGeneralDef(this.state,id)!;
    this.addPrivateLog(officer.stars===4
      ? '🌟 ASKERÎ DEHA DOĞDU: '+NATIONS[nationId].name+' ordusundan 4★ genç komutan '+officer.name+' yetişti!'
      : '🎖 '+officer.name+' ('+officer.stars+'★) yetişti.');
    return id;
  }

  public assignGeneral(unitId: string, generalId: string): boolean {
    const unit = this.state.units[unitId];
    const gen = getGeneralDef(this.state, generalId);
    if (!unit || !gen) return false;
    // Check #6: Vatan Savunması Milislerine general atanarak sınırsız bonus üretilemez!
    if (unit.isHomelandMilitia) return false;
    if (unit.nationId !== this.state.activeNationId) return false;
    if (gen.nationId !== unit.nationId) return false;
    if (unit.generalId === generalId) return false;

    const alreadyOn = Object.values(this.state.units).find((u) => u.generalId === generalId);
    if (alreadyOn) return false;

    // §7 General açığını kapat: Aynı turda 2. atama YASAK, söküldükten sonra 2 tur bekleme!
    const rt = getGeneralRuntime(this.state, unit.nationId, generalId);
    if (rt.fallen || (rt.availableTurn??0)>this.state.turn) return false;
    if (rt.lastAssignedTurn === this.state.turn) return false;
    if (rt.unassignedTurn !== undefined && this.state.turn - rt.unassignedTurn < 2) return false;

    const nation = this.state.nations[unit.nationId];
    if (!nation.hiredGenerals) nation.hiredGenerals = [];
    const alreadyHired = nation.hiredGenerals.includes(generalId);

    if (!alreadyHired) {
      if (nation.gold < gen.goldCost) return false;
      nation.gold -= gen.goldCost;
      nation.hiredGenerals.push(generalId);
    }

    const baseDef = UNIT_TYPES[unit.typeId];
    const hpRatio = unit.hp / Math.max(1, unit.maxHp);
    if (unit.generalId) getGeneralRuntime(this.state, unit.nationId, unit.generalId).unassignedTurn = this.state.turn;
    unit.generalId = generalId;
    unit.maxHp = baseDef.maxHp + gen.hpBonus;
    // Tekrarlı atamayla ücretsiz can/moral/MP üretilemez!
    unit.hp = Math.min(unit.maxHp, Math.max(1, Math.round(unit.maxHp * hpRatio)));
    const navExtra = baseDef.unitClass === 'naval' && (unit.nationId==='sweden' || hasAnyTech(this.state, unit.nationId, ['uk_naval_supremacy'])) ? 1 : 0;
    unit.maxMp = baseDef.maxMp + gen.mpBonus + navExtra + (unit.researchMp ?? 0);
    rt.lastAssignedTurn = this.state.turn;

    this.addPrivateLog(
      `🎖 ${gen.name}, ${unit.customName || baseDef.name} birliğinin komutasına atandı! (+${gen.hpBonus} MaxHP${alreadyHired ? '' : `, -${gen.goldCost} Altın`})`
    );
    return true;
  }

  public unassignGeneral(unitId: string): boolean {
    const unit = this.state.units[unitId];
    if (!unit || unit.nationId !== this.state.activeNationId || !unit.generalId) return false;
    const gen = getGeneralDef(this.state, unit.generalId);
    const baseDef = UNIT_TYPES[unit.typeId];
    const hpRatio = unit.hp / Math.max(1, unit.maxHp);
    const rt = getGeneralRuntime(this.state, unit.nationId, unit.generalId);
    rt.unassignedTurn = this.state.turn;

    unit.generalId = null;
    unit.maxHp = baseDef.maxHp;
    unit.hp = Math.min(unit.maxHp, Math.max(1, Math.round(unit.maxHp * hpRatio)));
    const navExtra = baseDef.unitClass === 'naval' && (unit.nationId==='sweden' || hasAnyTech(this.state, unit.nationId, ['uk_naval_supremacy'])) ? 1 : 0;
    unit.maxMp = baseDef.maxMp + navExtra + (unit.researchMp ?? 0);
    unit.mpLeft = Math.min(unit.mpLeft, unit.maxMp + Number(!!unit.homeMp));
    if (gen) {
      this.addPrivateLog(`🎖 ${gen.shortName} yedek karargâha çekildi (2 tur yeniden atama beklemesi).`);
    }
    return true;
  }

  /**
   * Hedef başka bir insan oyuncuysa anlaşmayı imzalamak yerine ona teklif gönderir.
   * Hedef insan değilse veya mevcut bir anlaşma bozuluyorsa null döner ve işlem eskisi gibi yürür.
   */
  private proposeToHuman(
    targetId: string,
    kind: PendingDiplomaticOffer['kind'],
    extra: Partial<PendingDiplomaticOffer> = {}
  ): ProposalResult | null {
    const s = this.state;
    const me = s.activeNationId;
    if (!betweenHumans(s, me, targetId)) return null;
    const rel = getRelation(s, me, targetId);
    if (!rel) return false;
    const name = NATIONS[me].name;
    const text: Record<PendingDiplomaticOffer['kind'], [string, string]> = {
      trade: [`🤝 ${name} Ticaret Teklifi`, `${name}, karşılıklı Ticaret Anlaşması öneriyor.`],
      non_aggression: [`🛡 ${name} Saldırmazlık Teklifi`, `${name}, 10 turluk Saldırmazlık Paktı öneriyor.`],
      military_access: [`🚩 ${name} Geçiş Talebi`, `${name}, karşılıklı Askerî Geçiş Hakkı istiyor.`],
      alliance: [`⭐ ${name} İttifak Teklifi`, `${name}, Savunma İttifakı kurmayı öneriyor.`],
      peace: [
        `🕊 ${name} Barış Teklifi`,
        extra.demandIds?.length
          ? `${name} barış için aşağıdaki şartları istiyor. Kabul ederseniz bu tavizleri siz verirsiniz.`
          : `${name} şartsız barış öneriyor. İşgal edilen bölgeler karşılıklı iade edilir.`,
      ],
      ultimatum: [
        `⚡ ${name} Ültimatomu`,
        extra.ultimatumDemand === 'vassalize'
          ? `${name}, himayesine girmenizi istiyor. Reddederseniz savaş ilan eder.`
          : `${name} haraç istiyor. Reddederseniz savaş ilan eder.`,
      ],
      call_to_arms: [
        `📯 ${name} Savaşa Çağırıyor`,
        `${name}, ${NATIONS[extra.targetEnemyId ?? '']?.name ?? 'düşmanına'} karşı savaşa katılmanızı istiyor.`,
      ],
    };
    const ok = sendToHuman(s, targetId, {
      id: `offer_${kind}_${me}_${s.turn}`,
      fromNationId: me,
      kind,
      title: text[kind][0],
      message: text[kind][1],
      fromHuman: true,
      ...extra,
    });
    return ok ? 'sent' : false;
  }

  private proposePact(
    targetId: string,
    kind: 'trade' | 'non_aggression' | 'alliance' | 'military_access'
  ): ProposalResult | null {
    const s = this.state;
    const me = s.activeNationId;
    const rel = getRelation(s, me, targetId);
    if (!rel || !betweenHumans(s, me, targetId)) return null;
    const active = { trade: rel.tradePact, alliance: rel.allied, military_access: rel.militaryAccess, non_aggression: false }[kind];
    if (active) return null; // Mevcut anlaşmayı tek taraf bozabilir
    if (kind === 'non_aggression' && (rel.nonAggressionTurns ?? 0) > 0) return false;
    if (hasActedDiplomaticallyThisTurn(s, me, targetId)) return false;
    if (!evaluateDiplomaticProposal(s, me, targetId, kind).accepted) return false;
    return this.proposeToHuman(targetId, kind);
  }

  /** Başka bir oyuncudan gelen teklifin yanıtı */
  private answerHumanOffer(offer: PendingDiplomaticOffer, accept: boolean): boolean {
    const s = this.state;
    const me = s.playerNationId;
    const from = offer.fromNationId;
    const rel = getRelation(s, from, me);
    if (!rel) return false;
    let res: { ok: boolean; log?: string };
    if (offer.kind === 'ultimatum') {
      res = sendUltimatumBetween(s, from, me, offer.ultimatumDemand ?? 'tribute', accept);
    } else if (!accept) {
      rel.lastActionTurn = s.turn;
      this.addLog(`✖ ${NATIONS[me].name}, ${NATIONS[from].name} teklifini reddetti.`, [me, from]);
      return true;
    } else {
      // "Tur başına bir adım" kuralı teklifi gönderirken işler, yanıtı engellemez
      const before = rel.lastActionTurn;
      rel.lastActionTurn = -1;
      if (offer.kind === 'peace') res = signPeaceTreaty(s, from, me, offer.demandIds ?? [], true);
      else if (offer.kind === 'trade' && !rel.tradePact) res = toggleTradePactBetween(s, from, me);
      else if (offer.kind === 'alliance' && !rel.allied) res = toggleAllianceBetween(s, from, me);
      else if (offer.kind === 'military_access' && !rel.militaryAccess) res = toggleMilitaryAccessBetween(s, from, me);
      else if (offer.kind === 'non_aggression') res = signNonAggressionPact(s, from, me);
      else res = { ok: false };
      if (!res.ok) rel.lastActionTurn = before;
    }
    const log = res.ok ? res.log : `✉ ${NATIONS[from].name} teklifinin koşulları artık geçerli değil.`;
    if (log) this.addLog(log, !res.ok || (offer.kind === 'ultimatum' && accept) ? [me, from] : null);
    for (const nid of s.turnOrder) {
      refreshSupplyPaths(s, nid);
      s.nations[nid].lastSummary = previewNationEconomy(s, nid);
    }
    return res.ok;
  }

  public signPeace(targetNationId: string, demandIds: string[]): ProposalResult {
    if (betweenHumans(this.state, this.state.activeNationId, targetNationId)) {
      if (!evaluatePeaceAcceptance(this.state, this.state.activeNationId, targetNationId, demandIds).accepted) return false;
      return this.proposeToHuman(targetNationId, 'peace', {
        peaceWinnerId: this.state.activeNationId,
        demandIds: [...demandIds],
      }) ?? false;
    }
    const res = signPeaceTreaty(this.state, this.state.activeNationId, targetNationId, demandIds);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    for (const nationId of this.state.turnOrder) {
      refreshSupplyPaths(this.state, nationId);
      this.state.nations[nationId].lastSummary = previewNationEconomy(this.state, nationId);
    }
    return true;
  }

  public declareWar(targetNationId: string): boolean {
    const activeId = this.state.activeNationId;
    const myOv = this.state.nations[activeId]?.overlordId;
    if (myOv && this.state.nations[myOv] && targetNationId !== myOv && !areAtWar(this.state, myOv, targetNationId)) {
      this.addLog(`⚠ Vasal devlet hamisi (${NATIONS[myOv].name}) olmadan 3. bir devlete savaş açamaz.`);
      return false;
    }
    const res = declareWarBetween(this.state, activeId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    return true;
  }

  public toggleTradePact(targetNationId: string): ProposalResult {
    const sent = this.proposePact(targetNationId, 'trade');
    if (sent !== null) return sent;
    const res = toggleTradePactBetween(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public sendEnvoy(targetNationId: string): boolean {
    const res = sendDiplomaticEnvoy(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log, this.state.activeNationId, targetNationId);
    return true;
  }

  public sendSubsidy(targetNationId: string): boolean {
    const res = sendSubsidyGift(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addPrivateLog(res.log, this.state.activeNationId, targetNationId);
    return true;
  }

  public signNonAggression(targetNationId: string): ProposalResult {
    const sent = this.proposePact(targetNationId, 'non_aggression');
    if (sent !== null) return sent;
    const res = signNonAggressionPact(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    return true;
  }

  public toggleAlliance(targetNationId: string): ProposalResult {
    const sent = this.proposePact(targetNationId, 'alliance');
    if (sent !== null) return sent;
    const res = toggleAllianceBetween(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    return true;
  }

  public toggleMilitaryAccess(targetNationId: string): ProposalResult {
    const sent = this.proposePact(targetNationId, 'military_access');
    if (sent !== null) return sent;
    const res = toggleMilitaryAccessBetween(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    return true;
  }

  public sendUltimatum(targetNationId: string, demand: 'tribute' | 'vassalize'): { ok: boolean; yielded: boolean; sent?: boolean } {
    if (betweenHumans(this.state, this.state.activeNationId, targetNationId)) {
      const rel = getRelation(this.state, this.state.activeNationId, targetNationId);
      const cities = Object.values(this.state.cities).filter((c) => c.nationId === targetNationId).length;
      const allowed =
        rel && !rel.atWar && !rel.allied && rel.truceTurns === 0 && (rel.nonAggressionTurns ?? 0) === 0 &&
        !hasActedDiplomaticallyThisTurn(this.state, this.state.activeNationId, targetNationId) &&
        (demand === 'tribute' || cities <= 8);
      const sent = Boolean(allowed) && this.proposeToHuman(targetNationId, 'ultimatum', {
        ultimatumDemand: demand,
        ultimatumGold: ECONOMY_V4.ultimatumTributeGold,
      }) === 'sent';
      return { ok: sent, yielded: false, sent };
    }
    const res = sendUltimatumBetween(this.state, this.state.activeNationId, targetNationId, demand);
    if (!res.ok) return { ok: false, yielded: false };
    if (res.log) this.addLog(res.log, res.yielded ? [this.state.activeNationId, targetNationId] : null); // Haraç tutarı iki tarafın bilgisi
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return { ok: true, yielded: res.yielded };
  }

  public callAlly(allyNationId: string, enemyNationId: string): { ok: boolean; joined: boolean; sent?: boolean } {
    const me = this.state.activeNationId;
    if (betweenHumans(this.state, me, allyNationId)) {
      const callable =
        getRelation(this.state, me, allyNationId)?.allied &&
        areAtWar(this.state, me, enemyNationId) &&
        !areAtWar(this.state, allyNationId, enemyNationId);
      const sent = Boolean(callable) && this.proposeToHuman(allyNationId, 'call_to_arms', {
        targetEnemyId: enemyNationId,
        isDefensiveCall: evaluateCallToArms(this.state, me, allyNationId, enemyNationId).isDefensive,
      }) === 'sent';
      return { ok: sent, joined: false, sent };
    }
    const res = callAllyToWar(this.state, this.state.activeNationId, allyNationId, enemyNationId);
    if (!res.ok) return { ok: false, joined: false };
    if (res.log) this.addLog(res.log);
    return { ok: true, joined: res.joined };
  }

  public toggleGuarantee(targetNationId: string): boolean {
    const res = toggleGuaranteeBetween(this.state, this.state.activeNationId, targetNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    return true;
  }

  public conveneCoalitionConference(): boolean {
    const res = executeCoalitionPeaceConference(this.state, this.state.activeNationId);
    if (!res.ok) return false;
    if (res.log) this.addLog(res.log);
    for (const nationId of this.state.turnOrder) {
      refreshSupplyPaths(this.state, nationId);
      this.state.nations[nationId].lastSummary = previewNationEconomy(this.state, nationId);
    }
    return true;
  }

  public triggerHomelandDefense(): boolean {
    const msg = activateHomelandDefense(this.state, this.state.activeNationId);
    if (!msg) return false;
    this.addLog(msg);
    this.state.nations[this.state.activeNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.activeNationId
    );
    return true;
  }

  public resolveEvent(choiceId: string): boolean {
    const msg = resolveEventChoice(this.state, choiceId);
    if (!msg) return false;
    showNextOffer(this.state);
    this.addPrivateLog(msg);
    this.state.nations[this.state.playerNationId].lastSummary = previewNationEconomy(
      this.state,
      this.state.playerNationId
    );
    return true;
  }

  /** Barış teklifini yanıtlamadan kapatır. Oyuncu diplomasi ekranından karşı şart sunar. */
  public dismissPeaceOffer(): boolean {
    if (this.state.pendingOffer?.kind !== 'peace') return false;
    this.state.pendingOffer = null;
    showNextOffer(this.state);
    return true;
  }

  public respondToOffer(accept: boolean): boolean {
    const offer = this.state.pendingOffer;
    if (!offer) return false;
    this.state.pendingOffer = null;
    // Savaşa çağrının sonuçları yapay zekâ çağrısıyla aynıdır
    const ok = offer.fromHuman && offer.kind !== 'call_to_arms'
      ? this.answerHumanOffer(offer, accept)
      : this.answerOffer(offer, accept);
    showNextOffer(this.state);
    return ok;
  }

  private answerOffer(offer: PendingDiplomaticOffer, accept: boolean): boolean {

    const pId = this.state.playerNationId;
    const fromId = offer.fromNationId;
    const rel = getRelation(this.state, pId, fromId);
    if (!rel) return false;

    if (!accept) {
      if (offer.kind === 'ultimatum') {
        const war=declareWarBetween(this.state, fromId, pId, undefined, {
          originalAggressorId: fromId,
          joinKind: 'ultimatum',
        });
        this.addLog(war.ok ? `🔥 ${NATIONS[fromId].name} ültimatomu reddedildi — SAVAŞ BAŞLADI!` : `${NATIONS[fromId].name} ültimatomu reddedildi. Savaş ilan edilmedi.`);
        return true;
      }
      if (offer.kind === 'call_to_arms') {
        if (offer.isGuaranteeCall) {
          this.state.guarantees = (this.state.guarantees ?? []).filter(
            (g) => !(g.guarantorId === pId && g.targetId === fromId)
          );
          adjustReputation(this.state, pId, -15);
          adjustTrust(rel, -25);
          this.addLog(`💔 GARANTİ İHLALİ: ${NATIONS[fromId].name} savunmasını reddettiniz! Garanti düştü (-15 İtibar).`);
        } else if (offer.isDefensiveCall) {
          this.addLog(declineAllyCall(this.state,fromId,pId,true), [pId, fromId]);
          if (this.state.nations[fromId]?.overlordId === pId) {
            this.state.nations[fromId].overlordId = null;
            this.addLog(`💔 HİMAYE ÇÖKTÜ: Vasalınız ${NATIONS[fromId].name} savunmasına katılmadığınız için vasallık bozuldu (-20 İtibar)!`);
          } else if (this.state.nations[pId]?.overlordId === fromId) {
            this.state.nations[pId].overlordId = null;
            this.state.nations[pId].vassalBreachAgainst = fromId;
            this.addLog(`🔥 VASAL İSYANI: Hamîniz ${NATIONS[fromId].name} savaşına katılmadınız — vasallık bozuldu!`);
          }
        } else {
          this.addLog(declineAllyCall(this.state,fromId,pId,false), [pId, fromId]);
        }
        return true;
      }
      if (offer.kind === 'military_access') {
        rel.score = Math.max(-100, rel.score - 3);
        this.addLog(`🚩 ${NATIONS[fromId].name} askerî geçiş talebi reddedildi (tarafsızlık korundu).`, [pId, fromId]);
        return true;
      }
      if (offer.kind !== 'peace') {
        rel.score = Math.max(-100, rel.score - 5);
      }
      this.addLog(`✖ ${NATIONS[fromId].name} diplomatik teklifi reddedildi.`, [pId, fromId]);
      return true;
    }

    if (offer.kind === 'peace') {
      const winner = offer.peaceWinnerId ?? pId;
      if(winner!==pId && winner!==fromId)return false;
      const loser = winner===pId ? fromId : pId;
      const res = signPeaceTreaty(this.state, winner, loser, offer.demandIds ?? [], true);
      if(!res.ok){this.addLog('Barış koşulları artık geçerli değil. Savaş sürüyor.', [pId, fromId]);return false;}
      if (res.ok && res.log) this.addLog(`🕊 ${res.log}`);
    } else if (offer.kind === 'trade') {
      const block=tradeBlockReason(this.state,pId,fromId);
      if (block) { this.addLog(block, [pId, fromId]); return false; }
      rel.tradePact = true;
      this.addLog(`🤝 ${NATIONS[fromId].name} ile Ticaret Anlaşması imzalandı!`);
    } else if (offer.kind === 'alliance') {
      rel.allied = true;
      enforceTradeEmbargoes(this.state);
      rel.militaryAccess = true;
      this.addLog(`⭐ ${NATIONS[fromId].name} ile Savunma İttifakı kuruldu!`);
    } else if (offer.kind === 'non_aggression') {
      rel.nonAggressionTurns = 10;
      rel.lastActionTurn = this.state.turn;
      adjustTrust(rel, 3);
      this.addLog(`🛡 ${NATIONS[fromId].name} ile 10 turluk Saldırmazlık Paktı imzalandı!`);
    } else if (offer.kind === 'military_access') {
      const fee = Math.min(this.state.nations[fromId].gold, offer.militaryAccessFee ?? 0);
      if (fee > 0) {
        this.state.nations[fromId].gold -= fee;
        this.state.nations[pId].gold += fee;
      }
      rel.militaryAccess = true;
      rel.militaryAccessTurns = offer.militaryAccessTurns ?? 8;
      adjustTrust(rel, 5);
      this.addLog(
        `🚩 ${NATIONS[fromId].name} ile ${rel.militaryAccessTurns} turluk Askerî Geçiş Hakkı imzalandı${fee > 0 ? ` (+${fee} Altın)` : ''}!`,
        [pId, fromId]
      );
    } else if (offer.kind === 'call_to_arms' && offer.targetEnemyId) {
      const enemyId = offer.targetEnemyId;
      const allyWarRel = getRelation(this.state, fromId, enemyId);
      const origAgg = allyWarRel?.warInitiatorId ?? (offer.isDefensiveCall ? enemyId : fromId);
      const cb = offer.isGuaranteeCall
        ? 'guarantee_defense'
        : offer.isDefensiveCall
          ? 'defensive_ally'
          : 'unprovoked';
      const wRes = declareWarBetween(this.state, pId, enemyId, cb, {
        originalAggressorId: origAgg,
        joinKind: offer.isGuaranteeCall ? 'guarantee' : 'ally',
      });
      adjustTrust(rel, 10);
      if (wRes.ok && wRes.log) this.addLog(`📯 ${wRes.log}`);
    } else if (offer.kind === 'ultimatum') {
      const gold = Math.min(this.state.nations[pId].gold, offer.ultimatumGold ?? 150);
      this.state.nations[pId].gold -= gold;
      this.state.nations[fromId].gold += gold;
      rel.truceTurns = 6;
      this.addLog(`⚡ ${NATIONS[fromId].name} ültimatomu kabul edildi (-${gold} Altın, 6 tur ateşkes).`, [pId, fromId]);
    }

    for (const nid of this.state.turnOrder) {
      refreshSupplyPaths(this.state, nid);
      this.state.nations[nid].lastSummary = previewNationEconomy(this.state, nid);
    }
    return true;
  }

  public upgradeRedoubt(coord:HexCoord){return improveFort(this.state,coord);}
  public buildCoastalBattery(coord:HexCoord):boolean { return this.buildRedoubt(coord,'coastal_battery'); }
  public buildRedoubt(coord:HexCoord,kind:FortKind='fort'):boolean {
    const s=this.state,t=s.tiles[hexKey(coord)],n=s.nations[s.activeNationId];
    if(!t || t.ownerNationId!==s.activeNationId || t.terrain==='water' || t.terrain==='mountain' || t.cityId || getFacilityAt(s,coord))return false;
    const f=t.redoubt,occupant=getUnitAt(s,coord);
    if(occupant && (!f || occupant.nationId!==s.activeNationId))return false;
    if(f && (f.hp>=f.maxHp || f.nationId!==s.activeNationId))return false;
    if(!f && kind==='coastal_battery' && !isCoastalLandTile(s,coord))return false;
    const {gold,industry}=f?{gold:40,industry:6}:getFortBuildCost(s,s.activeNationId,kind);
    if(n.gold<gold || n.industry<industry)return false;
    n.gold-=gold;n.industry-=industry;
    if(f)f.hp=Math.min(f.maxHp,f.hp+40);
    else if(kind==='coastal_battery'){
      const hp=coastalBatteries[0].hp;
      t.redoubt={nationId:s.activeNationId,level:1,hp,maxHp:hp,kind:'coastal_battery'};
    }else t.redoubt={nationId:s.activeNationId,level:1,hp:100,maxHp:100,kind:'fort'};
    return true;
  }

  /** Bağlı birlikler tur sonunda komutanlarına doğru yürür ("Takip" ve "Otomatik muharebe"). */
  private marchArmiesAtTurnEnd(): void {
    for (const a of Object.values(this.state.armies ?? {})) {
      if (
        a.nationId === this.state.activeNationId &&
        !a.targetCoord && (a.controlMode === 'follow' || a.controlMode === 'auto_battle')
      ) {
        this.marchFollowers(a.id);
      }
    }
  }

  /** Süresi içinde yanıtlanmayan teklif reddedilmiş, olayda ilk seçenek seçilmiş sayılır. Kriz kendi süresini işletir. */
  public settleUnanswered(): void {
    const s = this.state;
    if (s.activeEvent) this.resolveEvent(s.activeEvent.choices[0].id);
    s.activeEvent = null;
    showNextOffer(s);
    while (s.pendingOffer) this.respondToOffer(false);
    s.pendingCrisis = null;
  }

  /**
   * Canlı online turu kapatır. İnsanların hamleleri bu noktaya kadar aynı anda uygulanmıştır. Burada tur sonu
   * yürüyüşleri yapılır, yapay zekâ ülkeleri oynar ve herkesin yeni turu başlar.
   */
  public resolveLiveRound(): void {
    const s = this.state;
    for (const id of [...(s.humanNationIds ?? [])]) {
      switchPlayer(s, id);
      s.activeNationId = id;
      this.settleUnanswered();
      cleanArmies(s);
      this.marchArmiesAtTurnEnd();
    }
    s.activeNationId = s.turnOrder[0];
    for (let i = 0; i < s.turnOrder.length && !s.winnerNationId; i++) this.endTurn(true, true);
  }

  public endTurn(singleStep = false, liveRound = false): void {
    if (this.state.winnerNationId) return;
    // Yalnızca oyuncu tur bitirirken açık olay/teklif engeller; AI döngüsü kendi turunu kesintisiz bitirir!
    if (
      !liveRound &&
      this.state.activeNationId === this.state.playerNationId &&
      (this.state.activeEvent || this.state.pendingOffer || this.state.pendingCrisis)
    ) {
      return;
    }

    cleanArmies(this.state);
    // Oyuncu tur bitirirken "Takip" veya "Otomatik muharebe" modundaki bağlı birlikler komutanlarına doğru otomatik yürür
    if (!liveRound && !this.state.nations[this.state.activeNationId]?.isAI) this.marchArmiesAtTurnEnd();
    const currentIdx = this.state.turnOrder.indexOf(this.state.activeNationId);
    const nextIdx = (currentIdx + 1) % this.state.turnOrder.length;

    if (nextIdx === 0) {
      this.state.turn += 1;
      const seasonIdx = (this.state.turn - 1) % 4;
      this.state.season = SEASONS[seasonIdx];
      if (seasonIdx === 0) {
        this.state.year += 1;
        for (const g of Object.values(GENERALS)) {
          if (
            getGeneralArrivalYear(g.id) === this.state.year &&
            this.state.nations[g.nationId] &&
            Object.values(this.state.cities).some((c) => c.nationId === g.nationId)
          ) {
            this.addLog(`⭐ YENİ TARİHÎ KOMUTAN (${this.state.year}): ${NATIONS[g.nationId].name} — ${g.name} (${g.title}) göreve hazır!`);
          }
        }
        // V14: Yıl başında her yaşayan devlet için periyodik otomatik Harp Akademisi subay mezuniyeti
        for (const nid of this.state.turnOrder) {
          if (!Object.values(this.state.cities).some((c) => c.nationId === nid)) continue;
          const step = getOfficerGraduationInterval(this.state, nid);
          if (this.state.year > 1806 && (this.state.year - 1806) % step === 0) {
            const grad = graduateAutomaticOfficer(this.state, nid);
            if (grad) {
              this.addLog(`🎓 YENİ SUBAY MEZUN OLDU (${this.state.year}): ${NATIONS[nid].name} — ${grad.name} (${grad.stars}★ ${grad.title})`);
            }
          }
        }
      }
    }

    const nextNationId = this.state.turnOrder[nextIdx];
    this.state.activeNationId = nextNationId;
    // Online: teklif, kriz, olay ve otomatik yürüyüşler sırası gelen insana ait olsun
    if (this.state.humanNationIds && isHuman(this.state, nextNationId)) switchPlayer(this.state, nextNationId);
    this.startTurnFor(nextNationId);
    cleanArmies(this.state);

    if (this.state.nations[nextNationId]?.isAI && !this.state.winnerNationId) {
      // Hiyerarşik Üst Akıl: Önce ülkenin ana modunu ('offense' | 'defense' | 'economy') ve bütçe dağıtımını belirle
      computeStrategicDirective(this.state, nextNationId);
      runDiplomacyAI(this.state, nextNationId, {
        addLog: (m) => this.addLog(m),
      });
      runEconomyAI(this.state, nextNationId, {
        setCityTax: (c, t) => this.setCityTax(c, t),
        startConstruction: (c, b) => this.startConstruction(c, b),
        upgradeCity: (c) => this.upgradeCity(c),
        setCitySpecialization: (c, s) => this.setCitySpecialization(c, s),
        recruitUnit: (c, u) => this.recruitUnit(c, u),
        researchTech: (t) => this.researchTech(t),
        buildArtilleryFacility: (coord) => this.buildArtilleryFacility(coord),
        upgradeArtilleryFacility: (fid) => this.upgradeArtilleryFacility(fid),
        queueArtillery: (fid, u) => this.queueArtillery(fid, u),
        upgradeShipyard: (c) => this.upgradeShipyard(c),
        queueNavalUnit: (c, u) => this.queueNavalUnit(c, u),
        startUnitUpgrade: (uid) => this.startUnitUpgrade(uid),
        recruitOfficer: branch=>this.recruitNewOfficer(nextNationId,branch),
        assignGeneral: (uid, gid) => (gid ? this.assignGeneral(uid, gid) : this.unassignGeneral(uid)),
        repairFort: (c) => this.repairFort(c),
        buyFood: (amt) => this.buyFood(amt),
        sellFood: (amt) => this.sellFood(amt),
        disbandUnit: (uid) => this.disbandUnit(uid),
        moveUnitToReserve: (uid) => this.moveUnitToReserve(uid),
        recallReserveUnit: (rid, cid) => this.recallReserveUnit(rid, cid),
        startGreatProject: (pid) => this.startGreatProject(pid),
        selectDoctrine: (did) => this.selectDoctrine(did),
        triggerHomelandDefense: () => this.triggerHomelandDefense(),
        buildRedoubt: (coord, kind) => this.buildRedoubt(coord, kind),
      });
      runTacticalAI(this.state, nextNationId, {
        moveUnit: (u, c) => this.moveUnit(u, c),
        attackUnit: (a, d) => this.attackUnit(a, d) !== null,
        attackCity: (u, cid) => this.attackCity(u, cid) !== null,
        setStance: (u, s) => this.setStance(u, s),
        useGeneralSkill: (u) => this.useGeneralSkill(u),
        useArtilleryBarrage: (u, c) => this.useArtilleryBarrage(u, c),
        embarkUnit: (u) => this.embarkUnit(u),
      });
      refreshSupplyPaths(this.state, nextNationId);
      this.state.nations[nextNationId].lastSummary = previewNationEconomy(this.state, nextNationId);
      if (!singleStep) this.endTurn();
    }
  }

  private startTurnFor(nationId: string): void {
    // 0) Başkenti düşmüş veya yeni şehir geri almış devlette başkenti en büyük şehre otomatik taşı (0 bilim kilidi olmasın)
    const ownedCities = Object.values(this.state.cities).filter((c) => c.nationId === nationId);
    if (ownedCities.length > 0 && !ownedCities.some((c) => c.isCapital)) {
      const nextCap = [...ownedCities].sort((a, b) => b.level - a.level || (b.population ?? 0) - (a.population ?? 0))[0];
      nextCap.isCapital = true;
      nextCap.maxSlots = Math.min(5, nextCap.maxSlots + 1);
      this.addLog(`👑 ${NATIONS[nationId].name}, geçici başkentini ${nextCap.name} şehrine taşıdı!`);
    }

    // 1) Ekonomi, nüfus, 7 seviyeli şehirler, erzak & açlık, tesisler, tersaneler, yedekler, projeler ve araştırma
    recoverForts(this.state,nationId);
    for (const l of fireCoastalBatteries(this.state, nationId)) this.addLog(l);
    const ecoLogs = processTurnStartEconomy(this.state, nationId);
    for (const l of ecoLogs) this.addPrivateLog(l);

    const foodLogs = processTurnStartFood(this.state, nationId);
    for (const l of foodLogs) this.addPrivateLog(l);

    const facLogs = processTurnStartFacilities(this.state, nationId);
    for (const l of facLogs) this.addPrivateLog(l);

    const yardLogs = processTurnStartShipyards(this.state, nationId);
    for (const l of yardLogs) this.addPrivateLog(l);

    const upgLogs = processTurnStartUnitUpgrades(this.state, nationId);
    for (const l of upgLogs) this.addPrivateLog(l);

    const resLogs = processTurnStartReserves(this.state, nationId);
    for (const l of resLogs) this.addPrivateLog(l);

    const projLogs = processTurnStartProjects(this.state, nationId);
    for (const l of projLogs) this.addLog(l);

    const techRes = processTurnTech(this.state, nationId);
    if (techRes.log) {
      this.addPrivateLog(techRes.log);
      this.state.nations[nationId].lastSummary = previewNationEconomy(this.state, nationId);
      if (techRes.eraReached && nationId === this.state.playerNationId) {
        this.visualQueue.push({ kind: 'era_up', nationId, era: techRes.eraReached });
      }
    }

    // General yetenek bekleme sürelerini 1 tur azalt
    const genStates = this.state.nations[nationId]?.generalStates;
    if (genStates) {
      for (const gs of Object.values(genStates)) {
        if (gs.activeSkillCooldown > 0) gs.activeSkillCooldown -= 1;
      }
    }

    // 2) Hareket/saldırı sıfırlama + General moral/aura yenilemesi + Geçici buff düşümü
    for (const unit of Object.values(this.state.units)) {
      if (unit.nationId !== nationId) continue;
      const def = UNIT_TYPES[unit.typeId];
      if (!def) continue;
      const gen = unit.generalId ? getGeneralDef(this.state, unit.generalId) : null;
      const genMp = gen?.id==='napoleon' && !imperial(this.state,nationId) ? 0 : gen?.mpBonus ?? 0;
      const navExtra = def.unitClass === 'naval' && hasAnyTech(this.state, nationId, ['uk_naval_supremacy']) ? 1 : 0;
      unit.researchMp = 0;
      unit.maxMp = def.maxMp + genMp + navExtra + Number(imperialMarch(this.state,unit))
        + Number(nationId==='sweden' && def.unitClass==='naval');
      if(nationId==='france'){
        unit.maxMorale=computeUnitMaxMorale(this.state,nationId,unit.typeId);
        unit.morale=Math.min(unit.maxMorale,unit.morale+(imperial(this.state,nationId)?6:0));
      }
      unit.hasAttacked = Boolean(unit.upgradingTo);
      unit.marchBonusUsedThisTurn = false;
      unit.mpSpentThisTurn = 0;
      if ((unit.specialAbilityCooldown ?? 0) > 0) unit.specialAbilityCooldown = (unit.specialAbilityCooldown ?? 0) - 1;
      if (unit.activeBuffs) {
        if (unit.activeBuffs.lastStandTurns) unit.activeBuffs.lastStandTurns = Math.max(0, unit.activeBuffs.lastStandTurns - 1);
        unit.activeBuffs.grandBarrageTurns = 0;
        unit.activeBuffs.cavalryChargeTurns = 0;
      }
      if (unit.routedTurns > 0) {
        unit.routedTurns -= 1;
        unit.morale = Math.max(unit.morale, 35);
      }
      if (gen?.skills.includes('unbreakable')) {
        unit.morale = Math.min(unit.maxMorale, unit.morale + 12);
      }
      if (
        this.state.tiles[hexKey(unit.coord)]?.ownerNationId === nationId &&
        hasAnyTech(this.state, nationId, ['ru_motherland_doctrine'])
      ) {
        unit.morale = Math.min(unit.maxMorale, unit.morale + 8);
      }
      if (gen?.skills.includes('imperial_aura')) {
        for (const n of hexNeighbors(unit.coord)) {
          const ally = getUnitAt(this.state, n);
          if (ally && ally.nationId === nationId) {
            ally.morale = Math.min(ally.maxMorale, ally.morale + 5);
          }
        }
      }
      if (unit.upgradingTo) {
        unit.mpLeft = 0;
      } else if (unit.stance === 'square') {
        unit.mpLeft = 0;
      } else if (unit.stance === 'march') {
        unit.mpLeft = unit.maxMp + 1;
        unit.marchBonusUsedThisTurn = true;
      } else {
        unit.mpLeft = unit.maxMp;
      }
    }

    // 3) İkmal, ücretli takviye ve kuşatma işleme
    const supplyLogs = processTurnStartSupply(this.state, nationId);
    for (const l of supplyLogs) this.addPrivateLog(l);
    // Supply must be current before checking medical eligibility.
    for(const unit of Object.values(this.state.units)){
      if(unit.nationId!==nationId || unit.hp<=0)continue;
      const bonus=militaryTurn(this.state,unit);
      if(bonus.hp)unit.hp=Math.min(unit.maxHp,unit.hp+bonus.hp);
      if(bonus.morale)unit.morale=Math.min(unit.maxMorale,unit.morale+bonus.morale);
      unit.researchMp=bonus.mp;
      unit.maxMp+=bonus.mp;
      if(!unit.upgradingTo && unit.stance!=='square')unit.mpLeft+=bonus.mp;
      applyTerrainEffects(this.state,unit);
      if(unit.hp<=0)removeUnit(this.state,unit.id);
    }

    // 4) Diplomasi, Millî Hedefler, Krizler, ateşkes, Savaş Kabulü ve Önemli Olay kontrolü
    const dipLogs = processTurnDiplomacy(this.state, nationId);
    for (const l of dipLogs) this.addLog(l);

    refreshNationalAmbitions(this.state, nationId);
    const crisisSides = [nationId, ...(this.state.activeCrises ?? []).filter((c) => c.targetId === nationId).map((c) => c.initiatorId)];
    const crisisLogs = processTurnCrises(this.state, nationId);
    for (const l of crisisLogs) this.addCrisisLog(l, crisisSides);

    // 5) Başkent Direniş Süresi (3 tur geri dönüş fırsatı) & Senaryo Tur Zaferi kontrolü
    this.updateCapitalResistanceAndCheckVictory(nationId);
    this.state.nations[nationId].lastSummary = previewNationEconomy(this.state, nationId);

    if(nationId===this.state.playerNationId && !this.state.winnerNationId){
      for(const u of Object.values(this.state.units)){
        if(u.nationId===nationId && u.manualOverrideTurn!==this.state.turn && marchTarget(this.state,u))
          this.advanceMarch(u.id);
      }
    }
    // Oyuncu otomatik şehir geliştirmeyi açtıysa hafif bina yatırımı yap
    if (nationId === this.state.playerNationId && this.state.nations[nationId].autoDevelopCities) {
      const n = this.state.nations[nationId];
      for (const c of Object.values(this.state.cities)) {
        if (c.nationId !== nationId || c.construction) continue;
        if (n.gold >= 320 && n.industry >= 30) {
          const priorities: BuildingId[] = ['farm', 'granary', 'market', 'foundry', 'barracks', 'academy'];
          for (const bid of [...priorities.filter(id => !c.buildings.includes(id)), ...c.buildings]) {
            if (this.startConstruction(c.id, bid)) break;
          }
        }
      }
    }

    if (nationId === this.state.playerNationId) {
      maybeTriggerPlayerEvent(this.state);
    }
  }

  private updateCapitalResistanceAndCheckVictory(nationId: string): void {
    const nation = this.state.nations[nationId];
    if (nation) {
      const myCapital = Object.values(this.state.cities).find(
        (c) => c.coreNationId === nationId && c.isCapital
      );
      const ownsAnyCity = Object.values(this.state.cities).some((c) => c.nationId === nationId);
      if (myCapital && myCapital.nationId !== nationId && ownsAnyCity) {
        nation.capitalFallenTurns = (nation.capitalFallenTurns ?? 0) + 1;
      } else {
        nation.capitalFallenTurns = 0;
      }
    }
    this.checkVictory();
  }

  private checkVictory(): void {
    if (this.state.winnerNationId) return;

    // 1) Hızlı Muharebe / Kısa Sefer tur sınırı puan zaferi
    if (this.state.maxTurns && this.state.turn > this.state.maxTurns) {
      let bestId = this.state.turnOrder[0];
      let bestScore = -1;
      for (const nid of this.state.turnOrder) {
        const cities = Object.values(this.state.cities).filter((c) => c.nationId === nid);
        const units = Object.values(this.state.units).filter((u) => u.nationId === nid);
        const score =
          cities.reduce((s, c) => s + c.level * 25 + (c.isCapital ? 60 : 0), 0) +
          units.reduce((s, u) => s + Math.round((u.hp / Math.max(1, u.maxHp)) * 20), 0) +
          Math.round((this.state.nations[nid]?.gold ?? 0) / 50);
        if (score > bestScore) {
          bestScore = score;
          bestId = nid;
        }
      }
      this.state.winnerNationId = bestId;
      this.addLog(
        `🏆 SEFER TAMAMLANDI (${this.state.maxTurns} Tur)! ${NATIONS[bestId].name} stratejik puan üstünlüğüyle zafer kazandı!`
      );
      return;
    }

    // 2) Tüm şehirleri elinde tutan tek devlet varsa anında kesin zafer
    const cityOwners = new Set<string>();
    for (const city of Object.values(this.state.cities)) {
      cityOwners.add(city.nationId);
    }
    if (cityOwners.size === 1) {
      this.state.winnerNationId = [...cityOwners][0];
      this.addLog(`🏆 KESİN ZAFER! ${NATIONS[this.state.winnerNationId].name} tüm şehirleri fethetti!`);
      return;
    }

    // 3) Başkent zaferi + V5 §14: Başkenti düşen devletin başka şehirleri ve ordusu varsa 3 tur direniş fırsatı!
    const capitalOwners = new Set<string>();
    for (const city of Object.values(this.state.cities)) {
      if (city.isCapital) capitalOwners.add(city.nationId);
    }
    if (capitalOwners.size === 1) {
      const winnerCand = [...capitalOwners][0];
      const resistingOther = this.state.turnOrder.some((nid) => {
        if (nid === winnerCand) return false;
        const hasCities = Object.values(this.state.cities).some((c) => c.nationId === nid);
        const hasUnits = Object.values(this.state.units).some((u) => u.nationId === nid);
        return hasCities && hasUnits && (this.state.nations[nid]?.capitalFallenTurns ?? 0) < 3;
      });
      if (!resistingOther) {
        this.state.winnerNationId = winnerCand;
        this.addLog(`🏆 ZAFER! ${NATIONS[winnerCand].name} tüm başkentleri ele geçirip direnişi kırdı!`);
      }
    }
  }
}
