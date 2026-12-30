import {
  coastalBatteries,
  FortKind,
  forts,
  getFortBuildCost,
  getFortUpgradeCost,
  isCoastalLandTile,
  redoubtDefense,
} from '../core/systems/redoubts.js';
import {embarkCost} from '../core/systems/nationalPowers.js';
import {
  AutoReinforceMode,
  BuildingId,
  CitySpecializationId,
  CombatPreview,
  GameState,
  HexCoord,
  Season,
  Stance,
  TaxLevel,
  TerrainType,
} from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { ARTILLERY_FACILITY_TIERS, COMBAT_V4, ECONOMY_V4 } from '../data/balanceV4.js';
import {
  getGeneralDef,
  GENERAL_RANKS,
  GENERAL_SKILLS,
  getGeneralActiveSkill,
  getGeneralEffectiveBonuses,
  getGeneralEffectiveSkills,
  getGeneralRuntime,
  getNationGenerals,
  getTierLabel,
} from '../data/generals.js';
import { TECHNOLOGIES } from '../data/technologies.js';
import { hexKey, hexNeighbors } from '../core/hex/coords.js';
import { getUnitAt } from '../core/hex/pathfinding.js';
import { getUnitRank, previewCombat } from '../core/systems/combat.js';
import { canResearchTech, computeResearchRate, getAvailableTechsForNation } from '../core/systems/tech.js';
import {
  canBuildArtilleryFacilityAt,
  canQueueArtilleryAtFacility,
  canRecruitLandUnitAtCity,
  canUpgradeArtilleryFacility,
  getEffectiveUnitCost,
  getFacilityAt,
  getUnitUpgradeInfo,
} from '../core/systems/production.js';
import {activeUnitFood,computeNationFoodReport} from '../core/systems/food.js';
import {armyOf} from '../core/systems/armyCommand.js';
import { areAtWar } from '../core/systems/diplomacy.js';
import { renderUnitPortraitHTML } from './unitPortraits.js';
import { DiplomacyTab, renderModernDiplomacyModal } from './diplomacyView.js';
import { CityTab, renderModernCityPanel } from './cityView.js';
import { renderModernTechModal, TechViewTab } from './techView.js';

export type { CityTab, DiplomacyTab, TechViewTab };

const SEASON_TR: Record<Season, { label: string; icon: string }> = {
  spring: { label: 'İlkbahar', icon: '🌿' },
  summer: { label: 'Yaz', icon: '☀' },
  autumn: { label: 'Sonbahar', icon: '🍂' },
  winter: { label: 'Kış', icon: '❄' },
};

const TERRAIN_TR: Record<TerrainType, { label: string; bonus: string }> = {
  plains: { label: 'Ova', bonus: 'Süvari +%10 Hücum' },
  forest: { label: 'Orman', bonus: '+%20 Savunma • Avcı +%15' },
  hill: { label: 'Tepe', bonus: '+%25 Savunma • Topçu +%15' },
  mountain: { label: 'Dağ', bonus: 'Zorlu Geçiş • +%40 Savunma • Süvari -%20' },
  water: { label: 'Deniz', bonus: 'Kara birliğine kapalı' },
};

const ROMAN_TIER: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };

export interface HexMenuContext {
  x: number;
  y: number;
  unitId: string | null;
  cityId: string | null;
  facilityId: string | null;
  emptyCoord: HexCoord | null;
  attackableUnitIds: Set<string>;
}

export interface OnboardingState {
  dismissed: boolean;
  cityVisited: boolean;
  unitMoved: boolean;
}

export interface UIViewState {
  selectedUnitId: string | null;
  marchStatus:string;
  choosingMarch:boolean;
  selectedCityId: string | null;
  selectedFacilityId: string | null;
  barrageUnitId: string | null;
  hoveredHex: HexCoord | null;
  combatPreview: CombatPreview | null;
  hexMenu: HexMenuContext | null;
  techModalOpen: boolean;
  techTab: TechViewTab;
  diplomacyModalOpen: boolean;
  selectedPeaceDemands: Set<string>;
  cityTab: CityTab;
  diplomacyTab: DiplomacyTab;
  diplomacyTargetId: string;
  logCollapsed: boolean;
  onboarding: OnboardingState;
  animSpeed?: 0 | 1 | 2;
  animBusy?: boolean;
}

export interface HUDCallbacks {
  onHelp:()=>void;
  onFocusUnit: (unitId: string) => void;
  onFocusCity: (cityId: string) => void;
  onDismissOnboarding: () => void;
  onAutoMarch:(cancel:boolean)=>void;
  onCouncil:(unitId?:string,action?:'reserve'|'dismiss')=>void;
  onRallyArmy:(armyId:string)=>void;
  onEmbarkUnit:(unitId:string)=>void;
  onEndTurn: () => void;
  onCycleAnimSpeed: () => void;
  onOpenPauseMenu: () => void;
  onQuickSave: () => void;
  onSetAutoReinforceMode: (mode: AutoReinforceMode) => void;
  onSetStance: (unitId: string, stance: Stance) => void;
  onAssignGeneral: (unitId: string, generalId: string) => void;
  onUnassignGeneral: (unitId: string) => void;
  onUseGeneralSkill: (unitId: string) => void;
  onToggleBarrageMode: (unitId: string) => void;
  onStartUnitUpgrade: (unitId: string) => void;
  onRenameUnit: (unitId: string, customName: string) => void;
  onRecruit: (cityId: string, typeId: string) => void;
  onUpgradeShipyard: (cityId: string) => void;
  onQueueNaval: (cityId: string, typeId: string) => void;
  onRedoubt: (coord:HexCoord,upgrade?:boolean,kind?:FortKind)=>void;
  onBuildFacility: (coord: HexCoord) => void;
  onUpgradeFacility: (facilityId: string) => void;
  onRepairFacility: (facilityId: string) => void;
  onQueueArtillery: (facilityId: string, typeId: string) => void;
  onSelectFacility: (facilityId: string) => void;
  onAttackDirect: (attackerId: string, defenderId: string) => void;
  onSelectCity: (cityId: string) => void;
  onSelectUnit: (unitId: string) => void;
  onSetTax: (cityId: string, tax: TaxLevel) => void;
  onSetAllTax: (tax: TaxLevel) => void;
  onSetSpecialization: (cityId: string, specId: CitySpecializationId) => void;
  onRepairFort: (cityId: string) => void;
  onToggleAutoDevelop: () => void;
  onBuild: (cityId: string, buildingId: BuildingId) => void;
  onDemolish: (cityId: string, buildingId: BuildingId) => void;
  onUpgradeCity: (cityId: string) => void;
  onCloseCity: () => void;
  onCycleCity: (dir: -1 | 1) => void;
  onToggleTechModal: () => void;
  onSetTechTab: (tab: TechViewTab) => void;
  onResearchTech: (techId: string) => void;
  onToggleDiplomacyModal: () => void;
  onSetDiplomacyTab: (tab: DiplomacyTab) => void;
  onSelectDiplomacyTarget: (nationId: string) => void;
  onTogglePeaceDemand: (demandId: string) => void;
  onSignPeace: (targetId: string) => void;
  onAcceptCounterOffer: (targetId: string, demandIds: string[]) => void;
  onDeclareWar: (targetId: string) => void;
  onToggleTrade: (targetId: string) => void;
  onSignNonAggression: (targetId: string) => void;
  onToggleMilitaryAccess: (targetId: string) => void;
  onToggleAlliance: (targetId: string) => void;
  onToggleGuarantee: (targetId: string) => void;
  onConveneCoalitionConference: () => void;
  onSendUltimatum: (targetId: string, demand: 'tribute' | 'vassalize') => void;
  onCallAlly: (allyId: string, enemyId: string) => void;
  onSendEnvoy: (targetId: string) => void;
  onSendSubsidy: (targetId: string) => void;
  onActivateHomelandDefense: () => void;
  onResolveEvent: (choiceId: string) => void;
  onNegotiate: () => void;
  onRespondOffer: (accept: boolean) => void;
  onSetCityTab: (tab: CityTab) => void;
  onToggleLog: () => void;
  onCloseMenu: () => void;
}

const REINFORCE_LABEL: Record<AutoReinforceMode, string> = {
  all: 'Tümü',
  priority: 'Öncelik',
  off: 'Kapalı',
};

const NEXT_REINFORCE: Record<AutoReinforceMode, AutoReinforceMode> = {
  all: 'priority',
  priority: 'off',
  off: 'all',
};

export function renderHUD(state: GameState, ui: UIViewState, cb: HUDCallbacks): void {
  const topBar = document.getElementById('top-bar')!;
  const panel = document.getElementById('selection-panel')!;
  const logEl = document.getElementById('combat-log')!;
  const legendEl = document.getElementById('legend-bar')!;
  const inspectorEl = document.getElementById('tile-inspector')!;
  const menuEl = document.getElementById('hex-menu')!;
  const techEl = document.getElementById('tech-modal')!;
  const dipEl = document.getElementById('diplomacy-modal')!;
  const eventEl = document.getElementById('event-modal')!;

  const player = state.nations[state.playerNationId];
  const playerDef = NATIONS[state.playerNationId];
  const sum = player.lastSummary;
  const availableTechs = getAvailableTechsForNation(state.playerNationId);
  const canUnlockAny = !player.activeResearch && availableTechs.some((t) => canResearchTech(state, state.playerNationId, t.id));
  const rate = computeResearchRate(state, state.playerNationId);
  const wars=state.turnOrder.filter(x=>x!==state.playerNationId&&areAtWar(state,state.playerNationId,x)).length;
  const food=computeNationFoodReport(state,state.playerNationId);
  const resource=(name:string,stock:string|number,net:number,detail:string,flag='')=>
    `<div tabindex="0" class="resource" data-tip="${detail}"><small>${name} ${flag}</small><div>${stock} <b class="${net<0?'bad':'good'}">${net>0?'+':''}${net}</b></div></div>`;
  const season = SEASON_TR[state.season];
  const reinforceMode: AutoReinforceMode = player.autoReinforceMode ?? 'all';
  const bankruptcy = player.bankruptcyTurns ?? 0;

  topBar.innerHTML = `
    <div class="nation-title"><img src="/assets/divan/crest.webp" alt=""><div><strong>${playerDef.name}</strong> <span class="badge">Çağ ${ROMAN_TIER[player.era]}</span>
    <small>${state.year} ${season.label} · Tur ${state.turn}</small></div></div>
    <div class="resources">
    ${resource('💰 Altın',player.gold,sum.netGold,`Gelir +${sum.goldIncome} · Bakım −${sum.upkeep} · Net ${sum.netGold}/tur`,bankruptcy?'⚠':'')}
    ${resource('🌾 Erzak',food.stock+'/'+food.storageCapacity,food.netFood,`Üretim ${food.production} · Tüketim ${food.consumption} · İthalat ${food.importAmount} · İhracat ${food.exportAmount}`,nHunger())}
    ${resource('👥 İnsan gücü',player.manpower,sum.manpowerIncome,`Tur başına +${sum.manpowerIncome} · Asker alımı ve takviye için kullanılır.`)}
    ${resource('⚙ Sanayi',player.industry,sum.industryIncome,`Tur başına +${sum.industryIncome} · İnşaat ve üretimde harcanır.`)}
    ${resource('📚 Bilim','',rate,`Ham bilim +${sum.scienceIncome} · Etkili hız +${rate}/tur · ${player.activeResearch?TECHNOLOGIES[player.activeResearch.techId]?.name:'Araştırma seçilmedi'}`,player.activeResearch?'':'🟡')}
    </div>
    <div class="commands">
    <button id="council-open">🏛 Divan${state.pendingCrisis?'<b class="alert-dot">!</b>':''}</button>
    <button id="btn-tech" class="${canUnlockAny?'research-idle':''}">📘 Teknoloji</button>
    <button id="btn-diplomacy">🕊 Diplomasi ${state.pendingOffer?'✉':wars||''}</button>
    <button id="btn-end-turn" class="btn-primary" ${ui.animBusy||state.winnerNationId||state.activeEvent||state.pendingOffer||state.pendingCrisis?'disabled':''}>${ui.animBusy?'⏳ Bekle…':'▶ TURU BİTİR'}</button>
    <div class="top-util-group">
      <button id="btn-anim-speed" title="Animasyon Hızı (1× / 2× / Kapalı)">${ui.animSpeed===0?'⏹ Kapalı':ui.animSpeed===2?'⏩ 2×':'▶ 1×'}</button>
      <button id="btn-reinforce-mode" title="Otomatik Takviye · ${REINFORCE_LABEL[reinforceMode]}">✚</button>
      <button id="btn-quicksave" title="Hızlı Kaydet">💾</button>
      <button id="btn-help" title="Nasıl Oynanır? / Rehber">?</button>
      <button id="btn-menu" title="Menü ve Ayarlar">☰</button>
    </div></div>`;
  function nHunger(){return food.hunger.hunger?'<b class="alert-dot">! '+food.hunger.hunger+'</b>':'';}
  document.getElementById('btn-help')!.onclick=cb.onHelp;
  document.getElementById('btn-anim-speed')?.addEventListener('click', cb.onCycleAnimSpeed);
  document.getElementById('btn-reinforce-mode')?.addEventListener('click', () => {
    cb.onSetAutoReinforceMode(NEXT_REINFORCE[reinforceMode]);
  });
  document.getElementById('btn-diplomacy')?.addEventListener('click', cb.onToggleDiplomacyModal);
  document.getElementById('btn-tech')?.addEventListener('click', cb.onToggleTechModal);
  document.getElementById('btn-quicksave')?.addEventListener('click', cb.onQuickSave);
  document.getElementById('btn-menu')?.addEventListener('click', cb.onOpenPauseMenu);
  document.getElementById('council-open')?.addEventListener('click',()=>cb.onCouncil());
  document.getElementById('btn-end-turn')?.addEventListener('click', cb.onEndTurn);

  if (ui.barrageUnitId) {
    legendEl.classList.remove('hidden');
    legendEl.innerHTML = `<span class="leg-hint leg-mode-alert">💥 AĞIR BOMBARDIMAN HEDEFİ SEÇİN · İptal için Esc</span>`;
  } else if (ui.choosingMarch) {
    legendEl.classList.remove('hidden');
    legendEl.innerHTML = `<span class="leg-hint leg-mode-info">🧭 OTOMATİK YÜRÜYÜŞ HEDEFİ SEÇİN · Haritada bir kareye tıkla (Esc: İptal)</span>`;
  } else {
    legendEl.classList.add('hidden');
    legendEl.innerHTML = '';
  }

  renderTileInspector(inspectorEl, state, ui.hoveredHex);

  renderModernTechModal(techEl, state, ui.techModalOpen, ui.techTab, {
    onClose: cb.onToggleTechModal,
    onSetTab: cb.onSetTechTab,
    onResearchTech: cb.onResearchTech,
  });

  renderModernDiplomacyModal(
    dipEl,
    state,
    ui.diplomacyModalOpen,
    ui.diplomacyTab,
    ui.diplomacyTargetId,
    ui.selectedPeaceDemands,
    {
      onClose: cb.onToggleDiplomacyModal,
      onSetTab: cb.onSetDiplomacyTab,
      onSelectTarget: cb.onSelectDiplomacyTarget,
      onTogglePeaceDemand: cb.onTogglePeaceDemand,
      onSignPeace: cb.onSignPeace,
      onAcceptCounterOffer: cb.onAcceptCounterOffer,
      onDeclareWar: cb.onDeclareWar,
      onToggleTrade: cb.onToggleTrade,
      onSignNonAggression: cb.onSignNonAggression,
      onToggleMilitaryAccess: cb.onToggleMilitaryAccess,
      onToggleAlliance: cb.onToggleAlliance,
      onToggleGuarantee: cb.onToggleGuarantee,
      onConveneCoalitionConference: cb.onConveneCoalitionConference,
      onSendUltimatum: cb.onSendUltimatum,
      onCallAlly: cb.onCallAlly,
      onSendEnvoy: cb.onSendEnvoy,
      onSendSubsidy: cb.onSendSubsidy,
      onActivateHomelandDefense: cb.onActivateHomelandDefense,
    }
  );

  renderEventModal(eventEl, state, cb);
  renderHexMenu(menuEl, state, ui.hexMenu, cb);
  if(ui.hexMenu && !menuEl.classList.contains('hidden')){
    const rect=document.getElementById('viewport')!.getBoundingClientRect();
    menuEl.style.left=Math.max(6,Math.min(ui.hexMenu.x+24,rect.width-menuEl.offsetWidth-8))+'px';
    menuEl.style.top=Math.max(6,Math.min(ui.hexMenu.y-24,rect.height-menuEl.offsetHeight-8))+'px';
  }

  // Sağ komuta paneli (Birlik / Şehir / Bağımsız Topçu Tesisi)
  if (ui.selectedUnitId && state.units[ui.selectedUnitId]) {
    panel.classList.remove('d2-city-overlay');
    renderUnitPanel(panel, state, ui.selectedUnitId, ui.combatPreview, ui.barrageUnitId === ui.selectedUnitId, cb,ui.marchStatus,ui.choosingMarch);
  } else if (ui.selectedFacilityId && state.facilities?.[ui.selectedFacilityId]) {
    panel.classList.remove('d2-city-overlay');
    renderFacilityPanel(panel, state, ui.selectedFacilityId, cb);
  } else if (ui.selectedCityId && state.cities[ui.selectedCityId]) {
    renderModernCityPanel(panel, state, ui.selectedCityId, ui.cityTab, {
      onSetCityTab: cb.onSetCityTab,
      onSetTax: cb.onSetTax,
      onSetAllTax: cb.onSetAllTax,
      onSetSpecialization: cb.onSetSpecialization,
      onRepairFort: cb.onRepairFort,
      onToggleAutoDevelop: cb.onToggleAutoDevelop,
      onBuild: cb.onBuild,
      onDemolish: cb.onDemolish,
      onUpgradeCity: cb.onUpgradeCity,
      onRecruit: cb.onRecruit,
      onUpgradeShipyard: cb.onUpgradeShipyard,
      onQueueNaval: cb.onQueueNaval,
      onSelectUnit: cb.onSelectUnit,
      onCloseCity: cb.onCloseCity,
      onCycleCity: cb.onCycleCity,
    });
  } else {
    panel.classList.remove('d2-city-overlay');
    panel.classList.add('hidden');
  }

  logEl.classList.toggle('collapsed', ui.logCollapsed);
  logEl.innerHTML = `
    <div id="log-header-bar" class="log-header" title="Harekat günlüğünü aç/kapat">
      <span class="subhead" style="margin:0">📜 Günlük <span class="log-count">${state.logs.length}</span></span>
      <button id="btn-toggle-log" class="icon-btn">${ui.logCollapsed ? '▲' : '▼'}</button>
    </div>
    ${
      ui.logCollapsed
        ? ''
        : `<ul>
          ${state.logs
            .slice(0, 8)
            .map((l) => {
              const cls=/erzak|tarım|açlık|🌾/i.test(l)?'good':/savaş|hasar|imha|⚔|iflas/i.test(l)?'bad':/ittifak|barış|elçi|diploma|🕊/i.test(l)?'info':'gold-text';
              return `<li class="${cls}">${l}</li>`;
            })
            .join('')}
        </ul>`
    }
  `;
  document.getElementById('log-header-bar')?.addEventListener('click', cb.onToggleLog);

  renderNextActionDock(state, ui, canUnlockAny, cb);
  renderOnboardingCard(state, ui, canUnlockAny, cb);
}

function getIdlePlayerUnits(state: GameState) {
  return Object.values(state.units).filter(
    (u) =>
      u.nationId === state.playerNationId &&
      u.mpLeft >= 1 &&
      !u.hasAttacked &&
      u.routedTurns === 0 &&
      !u.upgradingTo &&
      !u.autoMarchTarget
  );
}

function renderNextActionDock(
  state: GameState,
  ui: UIViewState,
  canUnlockAny: boolean,
  cb: HUDCallbacks
): void {
  const dock = document.getElementById('next-action-dock');
  if (!dock) return;

  if (state.winnerNationId || state.activeEvent || state.activeNationId !== state.playerNationId) {
    dock.classList.add('hidden');
    return;
  }

  const idleUnits = getIdlePlayerUnits(state);
  let kind: 'crisis' | 'offer' | 'tech' | 'unit' | 'end' = 'end';
  let icon = '▶';
  let title = 'TURU BİTİR';
  let sub = 'Tüm işler hazır · Space';

  if (state.pendingCrisis) {
    kind = 'crisis';
    icon = '⚠';
    title = 'Kriz Bekliyor';
    sub = 'Divan kararını ver';
  } else if (state.pendingOffer) {
    kind = 'offer';
    icon = '✉';
    title = 'Diplomatik Teklif';
    sub = 'Yanıtlamak için tıkla';
  } else if (canUnlockAny) {
    kind = 'tech';
    icon = '📘';
    title = 'Araştırma Seç';
    sub = 'Boşta bilim puanı var';
  } else if (idleUnits.length > 0) {
    kind = 'unit';
    icon = '⚔';
    title = `Ordu Bekliyor (${idleUnits.length})`;
    sub = 'Sıradaki birliğe git';
  }

  dock.classList.remove('hidden');
  dock.innerHTML = `
    <button id="btn-smart-next" class="smart-next-btn kind-${kind}" title="${sub}">
      <span class="sn-icon">${icon}</span>
      <span class="sn-text">
        <strong>${title}</strong>
        <small>${sub}</small>
      </span>
    </button>
  `;

  document.getElementById('btn-smart-next')?.addEventListener('click', () => {
    if (kind === 'crisis') {
      cb.onCouncil();
    } else if (kind === 'offer') {
      cb.onToggleDiplomacyModal();
    } else if (kind === 'tech') {
      cb.onToggleTechModal();
    } else if (kind === 'unit' && idleUnits.length > 0) {
      const idx = ui.selectedUnitId ? idleUnits.findIndex((u) => u.id === ui.selectedUnitId) : -1;
      const next = idleUnits[(idx + 1) % idleUnits.length];
      cb.onFocusUnit(next.id);
    } else {
      cb.onEndTurn();
    }
  });
}

function renderOnboardingCard(
  state: GameState,
  ui: UIViewState,
  canUnlockAny: boolean,
  cb: HUDCallbacks
): void {
  const card = document.getElementById('onboarding-card');
  if (!card) return;

  const player = state.nations[state.playerNationId];
  const techDone = Boolean(player.activeResearch) || !canUnlockAny;
  const turnDone = state.turn >= 2;
  const allDone = ui.onboarding.cityVisited && ui.onboarding.unitMoved && techDone && turnDone;

  if (ui.onboarding.dismissed || allDone || state.turn > 4 || state.winnerNationId) {
    card.classList.add('hidden');
    return;
  }

  const steps = [
    {
      id: 'city',
      done: ui.onboarding.cityVisited,
      label: 'Bir şehrine tıkla',
      hint: 'Asker bas & bina kur',
    },
    {
      id: 'unit',
      done: ui.onboarding.unitMoved,
      label: 'Bir ordunu hareket ettir',
      hint: 'Birliğe tıkla → yeşil kareye tıkla',
    },
    {
      id: 'tech',
      done: techDone,
      label: 'Bir teknoloji seç',
      hint: 'Üstteki Teknoloji ekranından',
    },
    {
      id: 'turn',
      done: turnDone,
      label: 'İlk turunu bitir',
      hint: 'Turu Bitir butonuna bas',
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  card.classList.remove('hidden');
  card.innerHTML = `
    <div class="ob-head">
      <div>
        <strong>🧭 İlk Sefer Rehberi</strong>
        <span class="ob-progress">${doneCount}/4</span>
      </div>
      <button id="btn-ob-dismiss" class="icon-btn mini" title="Rehberi kapat">✕</button>
    </div>
    <div class="ob-list">
      ${steps
        .map(
          (s) => `
        <button class="ob-step ${s.done ? 'done' : ''}" data-ob-step="${s.id}" ${s.done ? 'disabled' : ''}>
          <span class="ob-check">${s.done ? '✓' : '○'}</span>
          <span class="ob-body">
            <strong>${s.label}</strong>
            <small>${s.hint}</small>
          </span>
        </button>
      `
        )
        .join('')}
    </div>
  `;

  document.getElementById('btn-ob-dismiss')?.addEventListener('click', cb.onDismissOnboarding);
  card.querySelectorAll<HTMLButtonElement>('button[data-ob-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.dataset.obStep;
      if (step === 'city') {
        const cap =
          Object.values(state.cities).find((c) => c.nationId === state.playerNationId && c.isCapital) ??
          Object.values(state.cities).find((c) => c.nationId === state.playerNationId);
        if (cap) cb.onFocusCity(cap.id);
      } else if (step === 'unit') {
        const idle = getIdlePlayerUnits(state)[0] ?? Object.values(state.units).find((u) => u.nationId === state.playerNationId);
        if (idle) cb.onFocusUnit(idle.id);
      } else if (step === 'tech') {
        cb.onToggleTechModal();
      } else if (step === 'turn') {
        cb.onEndTurn();
      }
    });
  });
}

function renderTileInspector(el: HTMLElement, state: GameState, hovered: HexCoord | null): void {
  if (!hovered) {
    el.classList.add('hidden');
    return;
  }
  const tile = state.tiles[hexKey(hovered)];
  if (!tile) {
    el.classList.add('hidden');
    return;
  }
  const tInfo =
    tile.navalStraitLinks && tile.navalStraitLinks.length > 0
      ? { label: 'Boğaz Ağzı', bonus: 'Gemiler boğazdan karşı denize geçebilir' }
      : TERRAIN_TR[tile.terrain];
  const owner = tile.ownerNationId ? NATIONS[tile.ownerNationId]?.name : 'Tarafsız';
  const river = tile.riverEdges.length > 0 ? ' • 🌊 Nehir Kıyısı (-%30 Geçiş)' : '';
  const city = tile.cityId ? ` • 🏰 ${state.cities[tile.cityId].name}` : '';
  const fac = getFacilityAt(state, hovered);
  const facStr = fac ? ` • 🏭 ${fac.name} (Sv.${fac.level})` : '';
  el.classList.remove('hidden');
  el.innerHTML = `<strong>${tInfo.label}</strong> <span class="muted">(${tInfo.bonus})</span>${river}${city}${facStr} • <span>${owner}</span>`;
}

function renderFacilityPanel(panel: HTMLElement, state: GameState, facilityId: string, cb: HUDCallbacks): void {
  const fac = state.facilities?.[facilityId];
  if (!fac) {
    panel.classList.add('hidden');
    return;
  }
  const nation = NATIONS[fac.nationId];
  const isMine = fac.nationId === state.playerNationId;
  const upg = canUpgradeArtilleryFacility(state, fac);
  const unitOnHex = getUnitAt(state, fac.coord);
  const hpPct = Math.round((fac.hp / Math.max(1, fac.maxHp)) * 100);
  const needsRepair = fac.hp < fac.maxHp;

  const artilleryUnits = Object.values(UNIT_TYPES)
    .filter((u) => u.productionFacility === 'artillery_foundry' && (!u.nationId || u.nationId === fac.nationId))
    .sort((a, b) => a.tier - b.tier);

  panel.classList.remove('hidden');
  panel.innerHTML = `
    <div class="city-banner" style="border-left: 4px solid ${nation.color}">
      <div class="city-banner-top">
        <div>
          <h3>🏭 ${fac.name}</h3>
          <div class="city-badges">
            <span class="cbadge" style="background:${nation.color}">${nation.name}</span>
            <span class="cbadge gold">Sv.${fac.level}/4</span>
            <span class="cbadge subtle">HP ${fac.hp}/${fac.maxHp}</span>
          </div>
        </div>
      </div>
      ${
        unitOnHex
          ? `<button id="btn-fac-unit" class="btn small full-btn" style="margin-top:8px">⚔ Üzerindeki Birlik: ${unitOnHex.customName || UNIT_TYPES[unitOnHex.typeId].name} (Seç)</button>`
          : ''
      }
    </div>

    <div class="meter-group" style="margin-top:8px">
      <div class="meter-label"><span>Tesis Dayanıklılığı</span><strong>${fac.hp} / ${fac.maxHp} HP</strong></div>
      <div class="meter-track"><div class="meter-fill hp" style="width:${hpPct}%"></div></div>
    </div>

    ${
      isMine
        ? `
      <div class="btn-row" style="margin-top:8px">
        ${
          needsRepair
            ? `<button id="btn-repair-fac" class="btn small">🔧 Onar</button>`
            : ''
        }
        ${
          fac.construction
            ? `<div class="construction-box" style="flex:1; margin:0">🏗 Sv.${fac.construction.targetLevel} inşaatı: ${fac.construction.turnsRemaining} tur</div>`
            : fac.level < 4
              ? `<button id="btn-upgrade-fac" class="btn small ${upg.ok ? 'upgrade-ready' : ''}" style="flex:1" ${upg.ok ? '' : 'disabled'} title="${upg.reason}">
                  ⬆ ${upg.ok ? `${ARTILLERY_FACILITY_TIERS[upg.nextLevel!].name} (${upg.goldCost}A/${upg.industryCost}S)` : `🔒 ${upg.reason}`}
                </button>`
              : `<div class="bldg-tag" style="flex:1; text-align:center">★ Maksimum Arsenal (Sv.4)</div>`
        }
      </div>

      ${
        fac.readyUnitTypeId
          ? `<div class="construction-box" style="margin-top:8px">💣 <strong>${UNIT_TYPES[fac.readyUnitTypeId]?.name}</strong> tamamlandı! Sevk için bitişik boş kara karesi bekleniyor.</div>`
          : ''
      }

      ${
        fac.queue.length > 0
          ? `
        <div class="subhead">📋 Topçu Üretim Kuyruğu (${fac.queue.length}/3)</div>
        <div class="queue-list">
          ${fac.queue
            .map(
              (q, idx) => `<div class="queue-item">
                <span>${idx + 1}. ${UNIT_TYPES[q.unitTypeId]?.name ?? q.unitTypeId}</span>
                <strong>${q.turnsRemaining}/${q.totalTurns} tur</strong>
              </div>`
            )
            .join('')}
        </div>
      `
          : ''
      }

      <div class="subhead">💣 Topçu Üretimi</div>
      <div class="recruit-list">
        ${artilleryUnits
          .map((d) => {
            const check = canQueueArtilleryAtFacility(state, fac, d.id);
            const cost = getEffectiveUnitCost(state, fac.nationId, d.id, null);
            return `
              <button data-qart="${d.id}" class="btn small portrait-card-btn" ${check.ok ? '' : 'disabled'} title="${check.reason}">
                ${renderUnitPortraitHTML(d.id, 'md')}
                <div class="pcard-body">
                  <div class="card-btn-top">
                    <strong>${d.nationId ? '⭐ ' : ''}${d.name} <span class="tier-pill">Sv.${ROMAN_TIER[d.tier]}</span></strong>
                    <span>${cost.gold}A ${cost.manpower}İG ${cost.industry}S • ${cost.buildTurns}t</span>
                  </div>
                  <div class="card-btn-sub">
                    ${check.ok ? `HP ${d.maxHp} • ⚔${d.attack} • Menzil ${d.range} • 🌾 ${activeUnitFood(d, fac.nationId,state)} erzak / tur` : `🔒 ${check.reason}`}
                  </div>
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    `
        : `<div class="enemy-hint">Düşman Topçu Tesisi (${nation.name}). Birliğini üzerine yürüterek ele geçirebilirsin!</div>`
    }
  `;

  document.getElementById('btn-fac-unit')?.addEventListener('click', () => {
    if (unitOnHex) cb.onSelectUnit(unitOnHex.id);
  });
  document.getElementById('btn-repair-fac')?.addEventListener('click', () => cb.onRepairFacility(fac.id));
  document.getElementById('btn-upgrade-fac')?.addEventListener('click', () => cb.onUpgradeFacility(fac.id));
  panel.querySelectorAll<HTMLButtonElement>('button[data-qart]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onQueueArtillery(fac.id, btn.dataset.qart!));
  });
}

function renderUnitPanel(
  panel: HTMLElement,
  state: GameState,
  unitId: string,
  combatPreview: CombatPreview | null,
  isBarrageActive: boolean,
  cb: HUDCallbacks, marchStatus:string, choosingMarch:boolean
): void {
  const u = state.units[unitId];
  const def = UNIT_TYPES[u.typeId];
  const nation = NATIONS[u.nationId];
  const isMine = u.nationId === state.playerNationId;
  const tile = state.tiles[hexKey(u.coord)];
  const cityUnder = tile?.cityId ? state.cities[tile.cityId] : null;
  const facUnder = getFacilityAt(state, u.coord);
  const hpPct = Math.round((u.hp / u.maxHp) * 100);
  const morPct = Math.round((u.morale / u.maxMorale) * 100);

  const rank = getUnitRank(u.xp);
  const nextRank = COMBAT_V4.xpRanks[rank.index + 1];
  const xpProgPct = nextRank
    ? Math.min(100, Math.round(((u.xp - rank.minXp) / Math.max(1, nextRank.minXp - rank.minXp)) * 100))
    : 100;

  const assignedGen = u.generalId ? getGeneralDef(state, u.generalId) : null;
  const genRt = assignedGen ? getGeneralRuntime(state, u.nationId, assignedGen.id) : null;
  const genExtraSkills = assignedGen ? getGeneralEffectiveSkills(state, u.nationId, assignedGen.id) : [];
  const effBonuses = assignedGen
    ? getGeneralEffectiveBonuses(assignedGen, def.unitClass, genRt?.level ?? 1, genExtraSkills)
    : null;
  const atkDelta = Math.round(def.attack * ((effBonuses?.atkPct ?? 0) + rank.atkBonus));
  const defDelta = Math.round(def.defense * ((effBonuses?.defPct ?? 0) + rank.defBonus));
  const effAtk = def.attack + atkDelta;
  const effDef = def.defense + defDelta;

  const upgradeInfo = isMine ? getUnitUpgradeInfo(state, u) : null;
  const upgradeTargetDef = upgradeInfo?.targetTypeId ? UNIT_TYPES[upgradeInfo.targetTypeId] : null;

  const pips = [1, 2, 3]
    .map((i) => `<span class="pip ${i <= u.supplyStock ? u.supplyStatus : 'empty'}"></span>`)
    .join('');

  panel.classList.remove('hidden');
  panel.innerHTML = `
    <div class="panel-title-row">
      <div class="unit-head-left">
        ${renderUnitPortraitHTML(u.typeId, 'lg')}
        <div>
          <div style="display:flex; align-items:center; gap:5px">
            <h3>${(u.customName || def.name).replaceAll('<','&lt;')}</h3>
            ${isMine ? `<button id="btn-rename-unit" class="icon-btn mini" title="Alaya özel isim ver">✎</button>` : ''}
          </div>
          <div class="panel-sub" style="color:${nation.accentColor}">
            ${nation.name} • ${def.name} <span class="tier-pill">Sv.${ROMAN_TIER[def.tier]}</span>
          </div>
          <div class="xp-rank-row">
            <span class="rank-pill rank-${rank.index}">${'★'.repeat(rank.index + 1)} ${rank.label}</span>
            <span class="muted">${u.xp} XP${rank.atkBonus > 0 ? ` (+%${Math.round(rank.atkBonus * 100)})` : ''}</span>
          </div>
        </div>
      </div>
    </div>

    ${
      u.upgradingTo
        ? `<div class="construction-box" style="margin:6px 0">⬆ Modernize ediliyor → <strong>${UNIT_TYPES[u.upgradingTo.targetTypeId]?.name}</strong> (${u.upgradingTo.turnsRemaining} tur)</div>`
        : ''
    }

    <div class="meter-group">
      <div class="meter-label"><span>Can (HP)</span><strong>${u.hp} / ${u.maxHp}</strong></div>
      <div class="meter-track"><div class="meter-fill hp" style="width:${hpPct}%"></div></div>
    </div>

    <div class="meter-group">
      <div class="meter-label"><span>Moral</span><strong>${u.morale} / ${u.maxMorale}${u.routedTurns > 0 ? ' (BOZGUN)' : ''}</strong></div>
      <div class="meter-track"><div class="meter-fill morale" style="width:${morPct}%"></div></div>
    </div>

    <span id="army-badge"></span>

    <div class="stat-grid-4">
      <div class="mini-stat" title="Saldırı gücü"><span>⚔ Saldırı</span><strong>${effAtk}${atkDelta > 0 ? ` <small class="stat-boost">+${atkDelta}</small>` : ''}</strong></div>
      <div class="mini-stat" title="Savunma gücü"><span>🛡 Savunma</span><strong>${effDef}${defDelta > 0 ? ` <small class="stat-boost">+${defDelta}</small>` : ''}</strong></div>
      <div class="mini-stat" title="${u.homeMp ? 'İç hat bonusu (+1 hareket) aktif' : 'Kalan / Maksimum hareket puanı'}"><span>🥾 Hareket</span><strong>${u.mpLeft.toFixed(1)}/${u.maxMp + Number(!!u.homeMp)}</strong></div>
      <div class="mini-stat supply-${u.supplyStatus}" title="İkmal durumu: ${{ green: 'Tam ikmal', yellow: 'Kısıtlı ikmal', red: 'İkmal kesik!' }[u.supplyStatus]}"><span>📦 İkmal</span><strong>${u.supplyStock}/3</strong></div>
    </div>

    ${
      isMine && u.routedTurns === 0 && !u.upgradingTo && def.unitClass !== 'naval'
        ? `
      <div class="subhead">Formasyon</div>
      <div class="stance-grid">
        <button data-stance="line" class="btn small ${u.stance === 'line' ? 'active' : ''}" title="Dengeli ateş ve savunma">Hat</button>
        ${
          def.canSquare
            ? `<button data-stance="square" class="btn small ${u.stance === 'square' ? 'active' : ''}" title="Süvariye güçlü savunma (%44 hasar azaltma), topçudan +%35 hasar">Kare</button>`
            : ''
        }
        <button data-stance="march" class="btn small ${u.stance === 'march' ? 'active' : ''}" title="+1 Hareket, düşük savunma">Yürüyüş</button>
      </div>
    `
        : ''
    }

    ${isMine?`<div class="auto-march" style="margin-top:8px">
      ${marchStatus?`<strong>⚑ ${marchStatus}</strong><button id="cancel-march" class="btn small full-btn">✕ Yürüyüşü İptal Et</button>`:
        `<button id="send-march" class="btn small full-btn" aria-pressed="${choosingMarch}">${choosingMarch?'Haritada hedef seç · Vazgeç':'🧭 Otomatik Hedefe Gönder'}</button>`}
    </div>`:''}

    ${
      isMine && def.specialAbility === 'heavy_bombardment' && u.routedTurns === 0 && !u.upgradingTo
        ? `
      <button id="btn-heavy-barrage" class="btn small full-btn ${isBarrageActive ? 'danger' : 'upgrade-ready'}" style="margin-top:6px" ${u.hasAttacked || (u.specialAbilityCooldown ?? 0) > 0 ? 'disabled' : ''}>
        💥 ${
          isBarrageActive
            ? 'Bombardıman Hedefi Seçin (İptal için tıkla)'
            : (u.specialAbilityCooldown ?? 0) > 0
              ? `Ağır Bombardıman (Bekleme: ${u.specialAbilityCooldown}t)`
              : 'Ağır Bombardıman (Kale Yıkımı + Alan Moral)'
        }
      </button>
    `
        : ''
    }

    ${
      cityUnder
        ? `<button id="btn-switch-city" class="btn small full-btn" style="margin-top:8px">🏰 Altındaki Şehri Yönet (${cityUnder.name})</button>`
        : ''
    }
    ${
      facUnder
        ? `<button id="btn-switch-fac" class="btn small full-btn" style="margin-top:6px">🏭 Topçu Tesisini Yönet (${facUnder.name})</button>`
        : ''
    }

    ${renderUnitGeneralSection(state, u.id, isMine)}

    ${
      !isMine
        ? `<div class="enemy-hint">Düşman birliği. Saldırmak için önce kendi <strong>Mavi</strong> birliğine tıkla, sonra kırmızı halkalı hedefi seç.</div>`
        : `
      <details class="unit-collapsible" ${upgradeInfo?.canUpgrade ? 'open' : ''}>
        <summary>
          <span>⚙ İleri Komutlar & Modernizasyon</span>
          ${upgradeInfo?.canUpgrade ? '<span class="mini-ready-pill">⬆ Hazır</span>' : ''}
        </summary>
        <div class="unit-collapsible-body">
          <div class="meter-group" style="margin-top:2px">
            <div class="meter-label"><span>Tecrübe (${rank.label})</span><strong>${nextRank ? `${u.xp}/${nextRank.minXp} → ${nextRank.label}` : 'MAX MUHAFIZ'}</strong></div>
            <div class="meter-track" style="height:5px"><div class="meter-fill xp" style="width:${xpProgPct}%"></div></div>
          </div>
          <div class="kv" style="margin-top:4px">
            <span>İkmal Durumu:</span>
            <span class="pip-row">${pips} <strong>${{ green: 'Tam', yellow: 'Kısıtlı', red: 'Kesik' }[u.supplyStatus]}</strong></span>
          </div>
          ${
            upgradeInfo && upgradeTargetDef
              ? `
            <div class="upgrade-unit-card">
              <div class="card-btn-top">
                <strong>⬆ Modernizasyon → ${upgradeTargetDef.name}</strong>
                <span>${upgradeInfo.goldCost}A • ${upgradeInfo.industryCost}S</span>
              </div>
              <div class="upgrade-diff-row">
                <span>HP ${def.maxHp}→<b>${upgradeTargetDef.maxHp}</b></span>
                <span>⚔ ${def.attack}→<b>${upgradeTargetDef.attack}</b></span>
                <span>🛡 ${def.defense}→<b>${upgradeTargetDef.defense}</b></span>
              </div>
              <button id="btn-unit-upgrade" class="btn small full-btn ${upgradeInfo.canUpgrade ? 'primary' : ''}" ${upgradeInfo.canUpgrade ? '' : 'disabled'}>
                ${upgradeInfo.canUpgrade ? '⬆ Modernize Et (1 Tur • XP/General Korunur)' : `🔒 ${upgradeInfo.reason}`}
              </button>
            </div>
          `
              : ''
          }
          <div class="action-row" style="margin-top:8px">
            <button id="command-army">⚔ Ordu Yönetimi</button>
            <button id="unit-reserve">Yedeğe Al</button>
            <button class="btn-danger" id="unit-dismiss">Terhis</button>
          </div>
        </div>
      </details>
    `
    }

    ${
      combatPreview
        ? `
      <div class="preview-box">
        <div class="subhead" style="margin-top:0">⚔ Saldırı Tahmini</div>
        <div class="kv"><span>Vereceğin Hasar:</span><strong style="color:#f87171">-${combatPreview.expectedDamage} HP / -${combatPreview.expectedMoraleDamage} Moral</strong></div>
        <div class="kv"><span>Karşı Ateş:</span><strong style="color:#facc15">${combatPreview.canCounter ? `-${combatPreview.expectedCounterDamage} HP` : 'Yok'}</strong></div>
        ${combatPreview.notes.length ? `<div class="notes">${combatPreview.notes.join(' • ')}</div>` : ''}
      </div>
    `
        : ''
    }
  `;

  const army=armyOf(state,u.id);
  if(army){const badge=panel.querySelector('#army-badge')!;badge.className='badge';badge.textContent='⚔ '+army.name;}
  panel.querySelector('#send-march')?.addEventListener('click',()=>cb.onAutoMarch(false));
  panel.querySelector('#cancel-march')?.addEventListener('click',()=>cb.onAutoMarch(true));
  panel.querySelector('#command-army')?.addEventListener('click',()=>cb.onCouncil(u.id));
  panel.querySelector('#unit-reserve')?.addEventListener('click',()=>cb.onCouncil(u.id,'reserve'));
  panel.querySelector('#unit-dismiss')?.addEventListener('click',()=>cb.onCouncil(u.id,'dismiss'));
  panel.querySelector('#btn-rename-unit')?.addEventListener('click',()=>{
    const form=document.createElement('form');
    form.innerHTML='<input maxlength="45" aria-label="Alay adı"><button>Kaydet</button>';
    const input=form.querySelector('input')!;
    input.value=u.customName??def.name;
    panel.querySelector('#btn-rename-unit')!.replaceWith(form);
    form.onsubmit=e=>{e.preventDefault();cb.onRenameUnit(u.id,input.value.trim());};input.select();
  });
  if(combatPreview)panel.prepend(panel.querySelector('.preview-box')!);
  document.getElementById('btn-unit-upgrade')?.addEventListener('click', () => cb.onStartUnitUpgrade(u.id));
  document.getElementById('btn-gen-active-skill')?.addEventListener('click', () => cb.onUseGeneralSkill(u.id));
  document.getElementById('btn-heavy-barrage')?.addEventListener('click', () => cb.onToggleBarrageMode(u.id));

  panel.querySelectorAll<HTMLButtonElement>('button[data-stance]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onSetStance(u.id, btn.dataset.stance as Stance));
  });
  panel.querySelectorAll<HTMLButtonElement>('button[data-assign-gen]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onAssignGeneral(u.id, btn.dataset.assignGen!));
  });
  document.getElementById('btn-unassign-gen')?.addEventListener('click', () => {
    cb.onUnassignGeneral(u.id);
  });
  document.getElementById('btn-switch-city')?.addEventListener('click', () => {
    if (cityUnder) cb.onSelectCity(cityUnder.id);
  });
  document.getElementById('btn-switch-fac')?.addEventListener('click', () => {
    if (facUnder) cb.onSelectFacility(facUnder.id);
  });
}

function renderStars5(n: number): string {
  const filled = '★'.repeat(Math.max(0, Math.min(5, n)));
  const empty = '☆'.repeat(Math.max(0, 5 - n));
  return `<span class="stars-on">${filled}</span><span class="stars-off">${empty}</span>`;
}

function renderUnitGeneralSection(state: GameState, unitId: string, isMine: boolean): string {
  const u = state.units[unitId];
  const unitDef = UNIT_TYPES[u.typeId];
  const assigned = u.generalId ? getGeneralDef(state, u.generalId) : null;

  if (assigned) {
    const rt = getGeneralRuntime(state, u.nationId, assigned.id);
    const rankList: ReadonlyArray<(typeof GENERAL_RANKS)[number]> = GENERAL_RANKS;
    const rankDef = rankList[Math.min(rankList.length - 1, rt.level - 1)];
    const nextGenRank = rankList[rt.level];
    const extraSkills = getGeneralEffectiveSkills(state, u.nationId, assigned.id);
    const activeSkill = getGeneralActiveSkill(assigned.id);
    const tierInfo = getTierLabel(assigned.tier);
    const eff = getGeneralEffectiveBonuses(assigned, unitDef.unitClass, rt.level, extraSkills);
    const activeBranch = unitDef.unitClass === 'skirmisher' ? 'infantry' : unitDef.unitClass;

    const branchRows = [
      { key: 'infantry', icon: '🪖', label: 'Asker', val: assigned.ratings.infantry },
      { key: 'cavalry', icon: '🐎', label: 'At', val: assigned.ratings.cavalry },
      { key: 'artillery', icon: '💣', label: 'Top', val: assigned.ratings.artillery },
      { key: 'naval', icon: '⚓', label: 'Deniz', val: assigned.ratings.naval },
    ]
      .map(
        (b) => `
          <div class="gen-branch-cell ${activeBranch === b.key ? 'match' : ''}">
            <span>${b.icon} ${b.label}</span>
            <span class="gen-branch-stars">${renderStars5(b.val)}</span>
          </div>
        `
      )
      .join('');

    const skillRows = extraSkills
      .map((sid) => {
        const sk = GENERAL_SKILLS[sid];
        return `
          <div class="gen-skill-row">
            <div class="gsr-title">${sk.icon} <strong>${sk.name}</strong></div>
            <div class="gsr-desc">${sk.summary}</div>
          </div>
        `;
      })
      .join('');

    const canFireSkill = isMine && rt.activeSkillCooldown === 0 && u.routedTurns === 0;

    return `
      <div class="general-card ${assigned.tier}">
        <div class="gc-head">
          <div>
            <div class="gc-name">🎖 ${assigned.name} ${assigned.stars}★</div>
            <div class="gc-sub">Sv.${rt.level} ${rankDef.title} (${rt.xp}${nextGenRank ? `/${nextGenRank.minXp}` : ''} XP) • +${assigned.hpBonus} HP${assigned.mpBonus ? ` • +${assigned.mpBonus} MP` : ''}</div>
          </div>
          <span class="tier-badge ${tierInfo.cls}">${tierInfo.label}</span>
        </div>

        <div class="gen-branch-grid">${branchRows}</div>

        <div class="gc-stats">
          Bu Birlikte: <strong>+%${Math.round(eff.atkPct * 100)} Saldırı</strong> • <strong>+%${Math.round(eff.defPct * 100)} Savunma</strong>
        </div>

        <div class="gen-skills-wrap">${skillRows}</div>

        ${
          isMine
            ? `
          <button id="btn-gen-active-skill" class="btn small full-btn ${canFireSkill ? 'upgrade-ready' : ''}" style="margin-top:7px" ${canFireSkill ? '' : 'disabled'} title="${activeSkill.summary}">
            ${activeSkill.icon} ${
              rt.activeSkillCooldown > 0
                ? `${activeSkill.name} (Bekleme: ${rt.activeSkillCooldown}t)`
                : `Aktif Yetenek: ${activeSkill.name}`
            }
          </button>
          <button id="btn-unassign-gen" class="btn secondary small full-btn" style="margin-top:5px">↩ Yedek Karargâha Çek (2t bekleme)</button>
        `
            : ''
        }
      </div>
    `;
  }

  if (!isMine) return '';

  const nation = state.nations[u.nationId];
  const hired = new Set(nation.hiredGenerals ?? []);
  const busyGenIds = new Set(
    Object.values(state.units)
      .filter((x) => x.generalId)
      .map((x) => x.generalId!)
  );
  const pool = getNationGenerals(u.nationId,state);
  if (pool.length === 0) return '';

  const readyGenCount = pool.filter((g) => {
    const rt = nation.generalStates?.[g.id];
    const cdLeft = Math.max(0, (rt?.availableTurn ?? 0) - state.turn, (rt?.unassignedTurn ?? -2) + 2 - state.turn);
    return !busyGenIds.has(g.id) && !rt?.fallen && cdLeft === 0;
  }).length;

  return `
    <details class="unit-collapsible">
      <summary>
        <span>🎖 Komutan / General Ata</span>
        <span class="mini-count-pill">${readyGenCount} hazır</span>
      </summary>
      <div class="general-pick-list" style="margin-top:6px">
      ${pool
        .map((g) => {
          const isBusy = busyGenIds.has(g.id);
          const isHired = hired.has(g.id);
          const rt = nation.generalStates?.[g.id];
          const cdLeft = Math.max(0,(rt?.availableTurn??0)-state.turn,(rt?.unassignedTurn??-2)+2-state.turn);
          const canAfford = !rt?.fallen && (isHired || nation.gold >= g.goldCost) && cdLeft === 0;
          const eff = getGeneralEffectiveBonuses(g, unitDef.unitClass, rt?.level ?? 1);
          const tierInfo = getTierLabel(g.tier);
          const activeSk = getGeneralActiveSkill(g.id);
          const skillIcons = getGeneralEffectiveSkills(state,u.nationId,g.id)
            .map((sid) => `<span title="${GENERAL_SKILLS[sid].name}: ${GENERAL_SKILLS[sid].summary}">${GENERAL_SKILLS[sid].icon}</span>`)
            .join(' ');
          return `
            <div class="general-pick-row ${isBusy ? 'busy' : ''} ${g.tier}">
              <div class="gpr-info">
                <div class="gpr-top">
                  <strong>${g.shortName} ${g.stars}★</strong>${rt?.fallen ? '<span style="color:#f87171">☠ Şehit (Tur '+rt.fallenTurn+')</span>' : ''}
                  <span class="tier-badge mini ${tierInfo.cls}">${tierInfo.label}</span>
                </div>
                <div class="gpr-branches">🪖${g.ratings.infantry} 🐎${g.ratings.cavalry} 💣${g.ratings.artillery} ⚓${g.ratings.naval} • ${skillIcons} <span title="Aktif: ${activeSk.name}">${activeSk.icon}</span></div>
                <small class="gpr-fit">Bu birlikte: +%${Math.round(eff.atkPct * 100)}S / +%${Math.round(eff.defPct * 100)}Sv • +${g.hpBonus}HP</small>
              </div>
              ${
                isBusy
                  ? `<span class="gpr-tag">Görevde</span>`
                  : cdLeft > 0
                    ? `<span class="gpr-tag">⏳ ${cdLeft}t</span>`
                    : `<button data-assign-gen="${g.id}" class="btn small ${isHired ? 'primary' : ''}" ${canAfford ? '' : 'disabled'}>
                        ${isHired ? 'Ata' : `${g.goldCost}g`}
                      </button>`
              }
            </div>
          `;
        })
        .join('')}
    </div>
    </details>
  `;
}

function renderHexMenu(
  menuEl: HTMLElement,
  state: GameState,
  ctx: HexMenuContext | null,
  cb: HUDCallbacks
): void {
  if (!ctx) {
    menuEl.classList.add('hidden');
    return;
  }

  function showFort(coord:HexCoord){
    const f=state.tiles[hexKey(coord)]?.redoubt;
    if(!f)return;
    const isBattery=f.kind==='coastal_battery';
    const n=state.nations[state.playerNationId];
    const next=getFortUpgradeCost(state,f.nationId,f);
    const box=document.createElement('div');
    box.className='menu-hint';
    if(isBattery){
      const spec=coastalBatteries[(f.level??1)-1];
      box.textContent='⚓ '+(f.name??spec.name)+' · Sv.'+f.level+' · '+NATIONS[f.nationId].name+' · '+f.hp+'/'+f.maxHp+' HP · Gemilere '+spec.navalDmg+' hasar (Menzil '+spec.range+')';
    }else{
      box.textContent='♜ '+(f.name??forts[f.level-1].name)+' · Sv.'+f.level+' · '+NATIONS[f.nationId].name+' · '+f.hp+'/'+f.maxHp+' HP · +%'+redoubtDefense(f)+' savunma';
    }
    menuEl.append(box);
    if(f.nationId!==state.playerNationId)return;
    const action=(upgrade:boolean,label:string,gold:number,industry:number,locked=false)=>{
      const btn=document.createElement('button');
      btn.className='btn small full-btn';
      btn.textContent=label+' · '+gold+' altın / '+industry+' sanayi';
      btn.disabled=locked || n.gold<gold || n.industry<industry;
      btn.onclick=()=>cb.onRedoubt(coord,upgrade,f.kind);
      menuEl.append(btn);
    };
    if(next)action(true,'Yükselt · '+next.name+' (Çağ '+(f.level+1)+')',next.gold,next.industry,n.era<=f.level);
    if(f.hp<f.maxHp)action(false,'Onar +40 HP',40,6);
  }
  const unit = ctx.unitId ? state.units[ctx.unitId] : null;
  const city = ctx.cityId ? state.cities[ctx.cityId] : null;
  const fac = ctx.facilityId ? state.facilities?.[ctx.facilityId] : null;

  if (!unit && !city && !fac && !ctx.emptyCoord) {
    menuEl.classList.add('hidden');
    return;
  }

  const viewport = document.getElementById('viewport')!.getBoundingClientRect();
  const left = Math.min(Math.max(12, ctx.x + 28), viewport.width - 265);
  const top = Math.min(Math.max(54, ctx.y - 24), viewport.height - 245);
  menuEl.style.left = `${left}px`;
  menuEl.style.top = `${top}px`;

  if (unit) {
    const def = UNIT_TYPES[unit.typeId];
    const isMine = unit.nationId === state.playerNationId;
    const attackTargets = [...ctx.attackableUnitIds]
      .map((id) => state.units[id])
      .filter((t): t is NonNullable<typeof t> => Boolean(t));

    menuEl.classList.remove('hidden');
    menuEl.innerHTML = `
      <div class="menu-header">
        <strong>${(unit.customName || def.name).replaceAll('<','&lt;')}</strong>
        <button id="menu-close" class="close-x">✕</button>
      </div>
      ${
        isMine
          ? `
        <div class="menu-hint">${unit.upgradingTo ? '⬆ Modernizasyon sürüyor (1t)' : unit.embarked ? '⛵ Denizde Nakliye (Zayıf) • Kıyıya tıklayıp karaya çık' : unit.mpLeft > 0 ? '🔵 Mavi noktalı karelere tıkla: Hareket' : 'Hareket puanı bitti'}</div>
        ${
          attackTargets.length > 0
            ? attackTargets.slice(0,5-Number(!!city)-Number(!!fac))
                .map((target) => {
                  const tDef = UNIT_TYPES[target.typeId];
                  const prev = previewCombat(state, unit, target);
                  return `<button data-atk="${target.id}" class="btn small danger full-btn">⚔ Saldır: ${tDef.name} (-${prev.expectedDamage} HP)</button>`;
                })
                .join('')
            : ''
        }
        ${
          attackTargets.length + Number(!!city) + Number(!!fac) <= 2 && unit.routedTurns === 0 && !unit.upgradingTo && def.unitClass !== 'naval'
            ? `
          <div class="btn-row" style="margin-top:6px">
            <button data-mstance="line" class="btn small ${unit.stance === 'line' ? 'active' : ''}">Hat</button>
            ${
              def.canSquare
                ? `<button data-mstance="square" class="btn small ${unit.stance === 'square' ? 'active' : ''}">Kare</button>`
                : ''
            }
            <button data-mstance="march" class="btn small ${unit.stance === 'march' ? 'active' : ''}">Yürüyüş</button>
          </div>
        `
            : ''
        }
        ${
          (() => {
            const canSea =
              def.unitClass !== 'naval' &&
              !unit.embarked &&
              !unit.isHomelandMilitia &&
              !unit.upgradingTo &&
              unit.routedTurns === 0 &&
              unit.mpLeft > 0 &&
              hexNeighbors(unit.coord).some((n) => {
                const t = state.tiles[hexKey(n)];
                return t && t.terrain === 'water' && !getUnitAt(state, n);
              });
            if (!canSea) return '';
            const afford = state.nations[unit.nationId].gold >= embarkCost(unit.nationId) && unit.mpLeft>Number(!!unit.homeMp);
            return `<button id="menu-embark" class="btn small full-btn" style="margin-top:6px" ${afford ? '' : 'disabled'}>⛵ Denize Çık (${embarkCost(unit.nationId)} Altın)</button>`;
          })()
        }
        ${
          city
            ? `<button id="menu-open-city" class="btn small full-btn" style="margin-top:6px">🏰 Şehri Yönet (${city.name})</button>`
            : ''
        }
        ${
          (() => {
            const cmdArmy = armyOf(state, unit.id);
            return cmdArmy && cmdArmy.commanderUnitId === unit.id && cmdArmy.memberUnitIds.length > 0
              ? `<button id="menu-rally-army" data-rally="${cmdArmy.id}" class="btn small full-btn" style="margin-top:6px">⚔ Birlikleri Yanına Çek (${cmdArmy.memberUnitIds.length})</button>`
              : '';
          })()
        }
        ${
          fac
            ? `<button id="menu-open-fac" class="btn small full-btn" style="margin-top:6px">🏭 Topçu Tesisini Yönet</button>`
            : ''
        }
      `
          : `<div class="menu-hint">🔴 Düşman Birliği (HP ${unit.hp}/${unit.maxHp})</div>`
      }
    `;

    menuEl.querySelectorAll<HTMLButtonElement>('button[data-atk]').forEach((btn) => {
      btn.addEventListener('click', () => cb.onAttackDirect(unit.id, btn.dataset.atk!));
    });
    menuEl.querySelectorAll<HTMLButtonElement>('button[data-mstance]').forEach((btn) => {
      btn.addEventListener('click', () => cb.onSetStance(unit.id, btn.dataset.mstance as Stance));
    });
    showFort(unit.coord);
    document.getElementById('menu-embark')?.addEventListener('click', () => cb.onEmbarkUnit(unit.id));
    document.getElementById('menu-open-city')?.addEventListener('click', () => {
      if (city) cb.onSelectCity(city.id);
    });
    document.getElementById('menu-rally-army')?.addEventListener('click', (e) => {
      const aid = (e.currentTarget as HTMLButtonElement).dataset.rally;
      if (aid) cb.onRallyArmy(aid);
    });
    document.getElementById('menu-open-fac')?.addEventListener('click', () => {
      if (fac) cb.onSelectFacility(fac.id);
    });
    document.getElementById('menu-close')?.addEventListener('click', cb.onCloseMenu);
  } else if (city) {
    const isMine = city.nationId === state.playerNationId;
    menuEl.classList.remove('hidden');
    menuEl.innerHTML = `
      <div class="menu-header">
        <strong>${city.isPort ? '⚓' : '🏰'} ${city.name}</strong>
        <button id="menu-close" class="close-x">✕</button>
      </div>
      ${
        isMine
          ? `
        <div class="menu-hint">Memnuniyet ${city.satisfaction}% • Hızlı Kara Birliği:</div>
        <div class="recruit-list">
          ${['line_infantry', 'skirmisher', 'light_cavalry', 'militia']
            .map((tid) => {
              const d = UNIT_TYPES[tid];
              const check = canRecruitLandUnitAtCity(state, city, tid);
              const cost = getEffectiveUnitCost(state, city.nationId, tid, city);
              return `<button data-mrecruit="${tid}" class="btn small portrait-mini-btn" ${check.ok ? '' : 'disabled'} title="${check.reason}">
                ${renderUnitPortraitHTML(tid, 'sm')}
                <span class="pmini-name">${d.name}</span>
                <span class="pmini-cost">${cost.gold}A</span>
              </button>`;
            })
            .join('')}
        </div>
      `
          : `<div class="menu-hint">🔴 Düşman Şehri — Ele geçirmek için üzerine yürü.</div>`
      }
    `;
    menuEl.querySelectorAll<HTMLButtonElement>('button[data-mrecruit]').forEach((btn) => {
      btn.addEventListener('click', () => cb.onRecruit(city.id, btn.dataset.mrecruit!));
    });
    document.getElementById('menu-close')?.addEventListener('click', cb.onCloseMenu);
  } else if (ctx.emptyCoord) {
    const check = canBuildArtilleryFacilityAt(state, state.playerNationId, ctx.emptyCoord);
    const earthwork=state.tiles[hexKey(ctx.emptyCoord)]?.redoubt;
    const pNation=state.nations[state.playerNationId];
    const fortCost=getFortBuildCost(state,state.playerNationId,'fort');
    const coastal=isCoastalLandTile(state,ctx.emptyCoord);
    const batCost=coastal?getFortBuildCost(state,state.playerNationId,'coastal_battery'):null;
    menuEl.classList.remove('hidden');
    menuEl.innerHTML = `
      <div class="menu-header">
        <strong>🏭 Arazi Tesis Kurulumu</strong>
        <button id="menu-close" class="close-x">✕</button>
      </div>
      ${earthwork?'':`<button id="redoubt" class="btn small full-btn" ${(pNation.gold<fortCost.gold||pNation.industry<fortCost.industry)?'disabled':''}>♜ Tabya Kur (#${fortCost.count+1}) · ${fortCost.gold} altın / ${fortCost.industry} sanayi</button>`}
      ${earthwork||!batCost?'':`<button id="coastal-battery" class="btn small full-btn" ${(pNation.gold<batCost.gold||pNation.industry<batCost.industry)?'disabled':''}>⚓ Kıyı Bataryası Kur (#${batCost.count+1}) · ${batCost.gold} altın / ${batCost.industry} sanayi</button>`}
    `;
    if(earthwork){
      menuEl.querySelector('strong')!.textContent=earthwork.kind==='coastal_battery'?'⚓ Kıyı Topçu Bataryası':'♜ Arazi Kalesi';
      showFort(ctx.emptyCoord);
    }else menuEl.insertAdjacentHTML('beforeend',`<div class="menu-hint">${coastal?'Kıyı bataryası yalnızca gemilere ateş eder (Menzil 2). ':''}${check.reason}</div>
      <button id="menu-build-fac" class="btn small full-btn" ${check.ok?'':'disabled'}>🏭 Topçu Atölyesi Kur (Sv.1)</button>`);
    document.getElementById('redoubt')?.addEventListener('click',()=>cb.onRedoubt(ctx.emptyCoord!,false,'fort'));
    document.getElementById('coastal-battery')?.addEventListener('click',()=>cb.onRedoubt(ctx.emptyCoord!,false,'coastal_battery'));
    document.getElementById('menu-build-fac')?.addEventListener('click', () => {
      if (ctx.emptyCoord) cb.onBuildFacility(ctx.emptyCoord);
    });
    document.getElementById('menu-close')?.addEventListener('click', cb.onCloseMenu);
  } else {
    menuEl.classList.add('hidden');
  }
}

function renderEventModal(eventEl: HTMLElement, state: GameState, cb: HUDCallbacks): void {
  const ev = state.activeEvent;
  if (ev) {
    const catLabel =
      ev.category === 'diplomacy'
        ? '📜 Diplomatik Kriz'
        : ev.category === 'economy'
          ? '⚙ İç Politika & Sanayi'
          : ev.category === 'research'
            ? '📘 Bilim & Prototip Olayı'
            : '⚔ Askeri Olay';

    eventEl.classList.remove('hidden');
    eventEl.innerHTML = `
      <div class="modal-card event-card">
        <div class="event-cat">${catLabel}</div>
        <h2>${ev.title}</h2>
        <p class="event-desc">${ev.description}</p>
        <div class="event-choices">
          ${ev.choices
            .map(
              (c) => `
            <button data-evchoice="${c.id}" class="btn event-choice-btn">
              <strong>${c.label}</strong>
              <small>${c.effectText}</small>
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `;

    eventEl.querySelectorAll<HTMLButtonElement>('button[data-evchoice]').forEach((btn) => {
      btn.addEventListener('click', () => cb.onResolveEvent(btn.dataset.evchoice!));
    });
    return;
  }

  const offer = state.pendingOffer;
  if (offer) {
    const fromDef = NATIONS[offer.fromNationId];
    const acceptTitle =
      offer.kind === 'call_to_arms'
        ? '⚔ Savaşa Katıl ve Sözünü Tut'
        : offer.kind === 'ultimatum'
          ? `💰 Haracı Öde (${offer.ultimatumGold ?? 150} Altın)`
          : offer.kind === 'military_access'
            ? `🚩 Geçiş İzni Ver (+${offer.militaryAccessFee ?? 0} Altın / ${offer.militaryAccessTurns ?? 8}t)`
            : '✔ Teklifi Kabul Et';
    const acceptSub =
      offer.kind === 'call_to_arms'
        ? `${NATIONS[offer.targetEnemyId ?? '']?.name ?? 'Düşman'} ile derhâl savaş başlar (+10 Güven${offer.isDefensiveCall ? ', +3 İtibar' : ''}).`
        : offer.kind === 'ultimatum'
          ? '6 tur ateşkes sağlanır, savaş önlenir.'
          : 'Antlaşma derhâl yürürlüğe girer.';
    const rejectTitle =
      offer.kind === 'call_to_arms'
        ? offer.isDefensiveCall
          ? '💔 Çağrıyı Reddet (İhanet!)'
          : '✖ Saldırı Çağrısını Reddet'
        : offer.kind === 'ultimatum'
          ? '🔥 Boyun Eğme — SAVAŞA GİR!'
          : '✖ Teklifi Reddet';
    const rejectSub =
      offer.kind === 'call_to_arms'
        ? offer.isGuaranteeCall
          ? 'Garanti düşer (-15 İtibar, -25 Güven).'
          : offer.isDefensiveCall
            ? 'İttifak bozulur (-20 İtibar, -30 Güven)!'
            : 'İttifak sürer, yalnızca -10 Güven düşer.'
        : offer.kind === 'ultimatum'
          ? 'Ültimatom reddedilir ve derhâl savaş başlar!'
          : 'Elçi geri gönderilir.';

    let peaceSummaryHtml = '';
    if (offer.kind === 'peace') {
      const pId = state.playerNationId;
      const winnerId = offer.peaceWinnerId ?? pId;
      const loserId = winnerId === pId ? offer.fromNationId : pId;
      const aiWinning = winnerId !== pId;
      const dIds = offer.demandIds ?? [];
      const annexedIds = new Set<string>();
      const termItems: string[] = [];

      for (const did of dIds) {
        if (did.startsWith('annex_')) {
          const cid = did.slice(6);
          annexedIds.add(cid);
          const c = state.cities[cid];
          if (c) {
            termItems.push(
              `<li class="${aiWinning ? 'bad' : 'good'}">🏰 <strong>${c.name} ve eyaleti</strong> → ${NATIONS[winnerId]?.name ?? winnerId} toprağına katılır</li>`
            );
          }
        } else if (did === 'reparations') {
          termItems.push(
            `<li class="${aiWinning ? 'bad' : 'good'}">💰 <strong>Savaş Tazminatı / Haraç:</strong> ${NATIONS[loserId]?.name} 10 tur boyunca (max ${ECONOMY_V4.reparationsMaxPerTurn} Altın/tur) öder</li>`
          );
        } else if (did === 'loot') {
          termItems.push(
            `<li class="${aiWinning ? 'bad' : 'good'}">🪙 <strong>Tek Seferlik Savaş Ganimeti:</strong> ${NATIONS[loserId]?.name} ${ECONOMY_V4.peaceLootGold} Altın öder</li>`
          );
        } else if (did === 'vassalize') {
          termItems.push(
            `<li class="${aiWinning ? 'bad' : 'good'}">👑 <strong>Himaye:</strong> ${NATIONS[loserId]?.name}, ${NATIONS[winnerId]?.name} himayesine girer (%25 haraç, 10 tur kilit)</li>`
          );
        } else if (did === 'regime_pressure') {
          termItems.push(
            `<li class="${aiWinning ? 'bad' : 'good'}">⚖ <strong>Ağır Barış:</strong> ${ECONOMY_V4.peaceHeavyLootGold} Altın tazminat ve 12 tur ateşkes</li>`
          );
        }
      }

      if (termItems.length === 0) {
        termItems.push('<li class="info">🕊 <strong>Beyaz Barış:</strong> Hiçbir toprak veya altın devri yapılmaz.</li>');
      }

      const returnedToPlayer: string[] = [];
      const returnedToEnemy: string[] = [];
      for (const c of Object.values(state.cities)) {
        const legal = c.legalOwnerId ?? c.coreNationId;
        if (c.nationId === offer.fromNationId && legal === pId && !annexedIds.has(c.id)) {
          returnedToPlayer.push(c.name);
        } else if (c.nationId === pId && legal === offer.fromNationId && !annexedIds.has(c.id)) {
          returnedToEnemy.push(c.name);
        }
      }

      peaceSummaryHtml = `
        <div style="background:#0d1928;border:1px solid #c9a24d88;border-radius:8px;padding:12px 14px;margin:10px 0 14px;text-align:left;font-size:13.5px;line-height:1.45">
          <div style="font-weight:700;color:#f7d582;margin-bottom:6px">
            📜 Barış Antlaşması Maddeleri (${aiWinning ? `${NATIONS[winnerId]?.name} lehine` : dIds.length ? 'Sizin lehinize' : 'Karşılıklı'})
          </div>
          <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px">
            ${termItems.join('')}
          </ul>
          ${
            returnedToPlayer.length > 0
              ? `<div style="margin-top:8px;color:#86efac">↩ Size iade edilecek işgal şehirleri: <strong>${returnedToPlayer.join(', ')}</strong></div>`
              : ''
          }
          ${
            returnedToEnemy.length > 0
              ? `<div style="margin-top:6px;color:#cbd5e1">↩ ${NATIONS[offer.fromNationId]?.name} devletine iade edilecekler: <strong>${returnedToEnemy.join(', ')}</strong></div>`
              : ''
          }
          <div style="margin-top:8px;color:#9eb0c4;font-size:12px">🕊 Barış imzalanınca ateşkes başlar ve yabancı topraktaki kara birlikleri kendi sınırlarına çekilir.</div>
        </div>
      `;
    }

    eventEl.classList.remove('hidden');
    eventEl.innerHTML = `
      <div class="modal-card event-card">
        <div class="event-cat" style="color:${fromDef?.accentColor ?? '#facc15'}">✉ ELÇİLİK TEKLİFİ — ${fromDef?.name ?? ''}</div>
        <h2>${offer.title}</h2>
        <p class="event-desc">${offer.message}</p>
        ${peaceSummaryHtml}
        <div class="event-choices">
          <button id="offer-accept" class="btn end-turn-btn event-choice-btn">
            <strong>${acceptTitle}</strong>
            <small>${acceptSub}</small>
          </button>
          ${offer.kind==='peace'?'<button id="offer-negotiate" class="btn event-choice-btn">⚖ Müzakere Et</button>':''}
          <button id="offer-reject" class="btn danger event-choice-btn">
            <strong>${rejectTitle}</strong>
            <small>${rejectSub}</small>
          </button>
        </div>
      </div>
    `;
    document.getElementById('offer-negotiate')?.addEventListener('click', cb.onNegotiate);
    document.getElementById('offer-accept')?.addEventListener('click', () => cb.onRespondOffer(true));
    document.getElementById('offer-reject')?.addEventListener('click', () => cb.onRespondOffer(false));
    return;
  }

  eventEl.classList.add('hidden');
}
