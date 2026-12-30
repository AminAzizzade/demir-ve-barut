import {createQuickBattleScenario,createShortCampaignScenario} from './data/scenarios/v5Modes.js';
import {marchTarget} from './core/systems/armyMovement.js';
import {locationName,openCouncil,previewMarch,councilOpen} from './ui/council.js';
import { GameEngine, StepOwnerChange, VisualActionEvent } from './core/engine.js';
import { createRhineScenario } from './data/scenarios/rhineFrontier.js';
import { createGrandEuropeScenario } from './data/scenarios/grandEurope.js';
import { NATIONS, PlayableNationId } from './data/nations.js';
import { UNIT_TYPES } from './data/units.js';
import { Camera } from './renderer/camera.js';
import {
  ActiveStrikeOverlay,
  CaptureRipple,
  FloatingEffect,
  renderGame,
  renderMinimap,
  SmokePuff,
  UnitAttackEffect,
  UnitHitEffect,
  UnitMotionOverride,
} from './renderer/mapRenderer.js';
import {
  ActionItem,
  AnimSpeed,
  CombatParticle,
  createActionPlayer,
  getStrikeTiming,
  HEX_CENTER_SPACING,
  LocalMuzzleFlash,
  MARCH_MS_PER_HEX,
  mix,
  ParticleKind,
  readAnimSpeed,
  routePoint,
  sat,
  saveAnimSpeed,
  ShipWakePoint,
  smooth,
  SPACING_SCALE,
} from './renderer/actionPlayer.js';
import { setMapSpritesLoadedCallback } from './renderer/mapSprites.js';
import { CityTab, DiplomacyTab, HexMenuContext, renderHUD, TechViewTab } from './ui/hud.js';
import { MainMenuScreen, renderMenus, SaveMeta, ScenarioId } from './ui/menus.js';
import { CombatPreview, Difficulty, GameState, HexCoord } from './core/types.js';
import { axialToPixel, hexKey, offsetToAxial } from './core/hex/coords.js';
import { findLongPath,getTerrainMoveCost,getReachablePaths, getUnitAt, ReachableNode } from './core/hex/pathfinding.js';
import { canUnitAttack, canUnitAttackCity, previewCombat } from './core/systems/combat.js';
import { getFacilityAt } from './core/systems/production.js';
import { ERA_NAMES, TECHNOLOGIES } from './data/technologies.js';
import { selectCompletedTech } from './ui/techView.js';
import {
  loadSavedOnlineSession,
  MultiplayerClient,
  OnlineRoomSnapshot,
  OpenRoomSummary,
} from './net/multiplayer.js';

const SAVE_STORAGE_KEY = 'demir_ve_barut_save_v1';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const miniCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const miniCtx = miniCanvas.getContext('2d')!;

let selectedScenario: ScenarioId = 'grand_europe';
let selectedNation: PlayableNationId = 'ottoman';
let selectedEra:1|2|3|4=1;
let selectedDifficulty: Difficulty = 'normal';

function createSelectedScenario(): GameState {
  if (selectedScenario === 'grand_europe') {
    return createGrandEuropeScenario(selectedNation, selectedDifficulty);
  }
  if(selectedScenario==='short')return createShortCampaignScenario(selectedNation,selectedDifficulty);
  if(selectedScenario==='quick')return createQuickBattleScenario(selectedNation,selectedEra,selectedDifficulty);
  const rhineNation = selectedNation === 'france' ? 'france' : 'prussia';
  return createRhineScenario(rhineNation, selectedDifficulty);
}

function centerCameraOnPlayerCapital(): void {
  const cap = Object.values(engine.state.cities).find(
    (c) => c.nationId === engine.state.playerNationId && c.isCapital
  );
  if (cap) {
    camera.centerOn(cap.coord);
  } else {
    camera.centerOn(offsetToAxial(Math.floor(engine.state.cols / 2), Math.floor(engine.state.rows / 2)));
  }
}

let engine = new GameEngine(createSelectedScenario());
const camera = new Camera();
centerCameraOnPlayerCapital();

// ===== ONLINE MULTIPLAYER STATE & AUTHORITATIVE PROXY =====
const ONLINE_PROXY_ACTIONS = new Set([
  'moveUnit', 'attackUnit', 'attackCity', 'setUnitStance', 'embarkUnit',
  'useGeneralSkill', 'useArtilleryBarrage', 'buildRedoubt', 'repairRedoubt', 'improveRedoubt',
  'setUnitMarchOrder', 'clearUnitMarchOrder', 'createArmy', 'disbandArmy',
  'assignToArmy', 'removeFromArmy', 'setArmyMarchOrder', 'clearArmyMarchOrder',
  'assignGeneral', 'unassignGeneral', 'recruitUnit', 'moveUnitToReserve',
  'recallReserveUnit', 'disbandUnit', 'startUnitUpgrade',
  'startConstruction', 'demolishBuilding', 'setCityTax', 'setAllTax',
  'upgradeCity', 'setSpecialization', 'repairFort', 'upgradeShipyard',
  'queueNavalUnit', 'buildArtilleryFacility', 'upgradeArtilleryFacility',
  'repairArtilleryFacility', 'queueArtillery', 'buyFood', 'sellFood',
  'sendFoodAid', 'signFoodPact', 'setAutoDevelopCities',
  'startResearch', 'startProject', 'selectDoctrine', 'triggerHomelandDefense',
  'declareWar', 'toggleTradePact', 'signNonAggression', 'toggleMilitaryAccess',
  'toggleAlliance', 'toggleGuarantee', 'sendEnvoy', 'sendSubsidy', 'toggleEmbargo',
  'initiateCrisis', 'resolveCrisis', 'sendUltimatum', 'callAllyToWar',
  'conveneCoalitionPeace', 'signPeace', 'respondToPendingOffer', 'chooseEventOption',
  'endTurn',
]);

let onlineOpenRooms: OpenRoomSummary[] = [];
let onlinePlayerName = loadSavedOnlineSession()?.playerName || 'Komutan';
let onlineJoinCode = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase() || '';
let onlineStatusMsg = '';
let onlineChatOpen = false;
let onlineActionBusy = false;
let onlineCameraCentered = false;
let lastOnlineVersion = 0;

function wrapEngineForOnline(realEngine: GameEngine): GameEngine {
  return new Proxy(realEngine, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && ONLINE_PROXY_ACTIONS.has(prop) && mp.isPlaying()) {
        return (...args: unknown[]) => {
          if (!mp.isMyTurn()) {
            const curName = NATIONS[target.state.activeNationId]?.name ?? target.state.activeNationId;
            showToast(`⏳ Şu an sıra ${curName} devletinde.`);
            return prop === 'attackUnit' || prop === 'attackCity' ? null : false;
          }
          if (onlineActionBusy) return prop === 'attackUnit' || prop === 'attackCity' ? null : false;
          onlineActionBusy = true;
          void mp.sendAction(prop, args).then((res) => {
            onlineActionBusy = false;
            if (!res.ok && res.error) showToast(`⚠ ${res.error}`);
            draw();
          });
          return prop === 'attackUnit' || prop === 'attackCity' ? null : false;
        };
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });
}

function applyOnlineState(room: OnlineRoomSnapshot, serverState: GameState, visualEvents: VisualActionEvent[]): void {
  const wasInLobby = menuScreen === 'online' || !onlineCameraCentered;
  const realEngine = new GameEngine(serverState, true);
  engine = wrapEngineForOnline(realEngine);
  if (room.version > lastOnlineVersion) {
    lastOnlineVersion = room.version;
    if (visualEvents.length > 0) {
      enqueueVisualEvents(visualEvents, 90);
    }
  }
  if (room.status === 'playing' || room.status === 'finished') {
    menuScreen = 'none';
    if (wasInLobby) {
      clearTransientUI();
      camera.zoom = room.scenario === 'grand_europe' ? 0.88 : 1;
      centerCameraOnPlayerCapital();
      onlineCameraCentered = true;
      showToast(`🌐 Online sefer başladı! Ülken: ${NATIONS[room.myNationId ?? '']?.name ?? ''}`);
    }
  }
  draw();
}

const mp = new MultiplayerClient({
  onRoom: (_room) => {
    onlineStatusMsg = '';
    draw();
  },
  onState: (room, state, visualEvents) => {
    onlineStatusMsg = '';
    applyOnlineState(room, state, visualEvents);
  },
  onChat: (msg, _room) => {
    if (menuScreen === 'none' && !onlineChatOpen && msg.sender !== mp.room?.myName) {
      showToast(`💬 ${msg.sender}: ${msg.text}`);
    }
    draw();
  },
  onConnectionChange: (conn) => {
    if (mp.isActive()) {
      onlineStatusMsg = conn ? '' : '⚠ Bağlantı koptu, otomatik yeniden bağlanılıyor...';
      draw();
    }
  },
});

function renderOnlineOverlay(): void {
  const banner = document.getElementById('online-banner');
  const chatDock = document.getElementById('online-chat-dock');
  if (!banner || !chatDock) return;

  if (!mp.isPlaying() || !mp.room || menuScreen !== 'none') {
    banner.classList.add('hidden');
    chatDock.classList.add('hidden');
    return;
  }

  const room = mp.room;
  const activeName = room.activeNationId ? NATIONS[room.activeNationId]?.name ?? room.activeNationId : '—';
  const myName = room.myNationId ? NATIONS[room.myNationId]?.name ?? room.myNationId : '—';
  const turnText = room.isMyTurn
    ? `🟢 SIRA SENDE (${myName})`
    : `⏳ Sıra: ${activeName}${room.activePlayerName ? ` (${room.activePlayerName})` : ' (AI)'}`;

  banner.className = `online-banner ${room.isMyTurn ? 'my-turn' : 'wait-turn'}`;
  banner.innerHTML = `
    <span>${turnText}</span>
    <span style="color:#94a3b8">•</span>
    <span style="color:#facc15">Oda ${room.code}</span>
    <button id="btn-online-chat-toggle" class="btn small secondary">💬 Sohbet (${room.chat.length})</button>
    <button id="btn-online-invite-in" class="btn small secondary">🔗 Davet</button>
  `;
  document.getElementById('btn-online-chat-toggle')?.addEventListener('click', () => {
    onlineChatOpen = !onlineChatOpen;
    renderOnlineOverlay();
  });
  document.getElementById('btn-online-invite-in')?.addEventListener('click', () => {
    const url = `${window.location.origin}/?room=${room.code}`;
    void navigator.clipboard?.writeText(url);
    showToast(`🔗 Davet linki kopyalandı: ${room.code}`);
  });

  if (!onlineChatOpen) {
    chatDock.classList.add('hidden');
  } else {
    chatDock.classList.remove('hidden');
    const msgs = room.chat
      .slice(-25)
      .map((m) => `<div class="online-chat-line"><strong>${m.sender}:</strong> ${m.text}</div>`)
      .join('');
    chatDock.innerHTML = `
      <div class="menu-header"><span>💬 Oda Sohbeti (${room.code})</span><button id="btn-chat-close" class="close-x">✕</button></div>
      <div class="online-chat-box" id="ingame-chat-box">${msgs}</div>
      <form id="ingame-chat-form" class="online-chat-form">
        <input id="ingame-chat-input" type="text" maxlength="200" placeholder="Mesaj yaz..." />
        <button type="submit" class="btn small cmd-btn">Gönder</button>
      </form>
    `;
    document.getElementById('btn-chat-close')?.addEventListener('click', () => {
      onlineChatOpen = false;
      renderOnlineOverlay();
    });
    document.getElementById('ingame-chat-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const inp = document.getElementById('ingame-chat-input') as HTMLInputElement;
      const txt = inp?.value.trim();
      if (txt) {
        void mp.sendChat(txt);
        inp.value = '';
      }
    });
    const box = document.getElementById('ingame-chat-box');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

let menuScreen: MainMenuScreen = onlineJoinCode ? 'online' : 'home';
let pauseOpen = false;
let guideOpen = false;
let showHexGrid = false;

let selectedUnitId: string | null = null;
let choosingMarch=false;
let marchRoute:HexCoord[]=[];
let marchStatus='';
let selectedCityId: string | null = null;
let selectedFacilityId: string | null = null;
let selectedEmptyHex: HexCoord | null = null;
let barrageUnitId: string | null = null;
let hoveredHex: HexCoord | null = null;
let reachableNodes = new Map<string, ReachableNode>();
let reachableHexes = new Map<string, number>();
let attackableUnitIds = new Set<string>();
let combatPreview: CombatPreview | null = null;
let menuOpen = false;
let techModalOpen = false;
let completedTechId: string | null = null;
let techTab: TechViewTab = 'universal';
let diplomacyModalOpen = false;
let selectedPeaceDemands = new Set<string>();
let cityTab: CityTab = 'manage';
let diplomacyTab: DiplomacyTab = 'embassy';
let diplomacyTargetId = '';
let logCollapsed = true;

const ONBOARDING_DONE_KEY = 'dvb_onboarding_done';
let onboardingDismissed = (() => {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
  } catch {
    return false;
  }
})();
let onboardingCityVisited = false;
let onboardingUnitMoved = false;

type ActionView =
  | {
      kind: 'march';
      unitId: string;
      pathCoords: HexCoord[];
      waypoints: Array<{ x: number; y: number }>;
      stepChanges: Map<string, StepOwnerChange>;
      revealedKeys: Set<string>;
      unitClass: string;
      isNaval: boolean;
      lastTrailF: number;
      lastStepFoot: number;
    }
  | {
      kind: 'camera';
      from: { x: number; y: number; zoom: number };
      to: { x: number; y: number; zoom: number };
    }
  | {
      kind: 'strike';
      attackerId: string | null;
      defenderId: string | null;
      attackerCoord: HexCoord;
      defenderCoord: HexCoord;
      a: { x: number; y: number };
      b: { x: number; y: number };
      dx: number;
      dy: number;
      unitClass: string;
      targetIsSea: boolean;
      targetIsCity: boolean;
      damage: number;
      reply: boolean;
      contact: number;
      release: number;
      sword: boolean;
      musket: boolean;
      ship: boolean;
      shots: LocalMuzzleFlash[];
      ms: number;
      fired?: boolean;
    };

let animSpeed: AnimSpeed = readAnimSpeed();
let actionLocked = false;
let activeUnitMotions = new Map<string, UnitMotionOverride>();
let activeTileOwnerOverrides = new Map<string, string | null>();
let activeStrikeOverlay: ActiveStrikeOverlay | null = null;
let activeScreenShake = 0;
let visualHpOverrides = new Map<string, number>();
let shipWakes = new Map<string, ShipWakePoint[]>();
let combatParticles: CombatParticle[] = [];
let effects: FloatingEffect[] = [];
let smokePuffs: SmokePuff[] = [];
let hitEffects: UnitHitEffect[] = [];
let attackEffects: UnitAttackEffect[] = [];
let captureRipples: CaptureRipple[] = [];
let animFrameId: number | null = null;
let pendingActionQueue: ActionItem<ActionView>[] = [];

function emitParticle(kind: ParticleKind, x: number, y: number, count: number, dx = 0, dy = 0): void {
  if (animSpeed === 0) return;
  const now = performance.now();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = Math.random();
    const v = kind === 'spark' ? 220 : kind === 'foam' ? 75 : kind === 'stone' ? 115 : 28;
    combatParticles.push({
      kind,
      x,
      y,
      birth: now,
      vx: dx + Math.cos(a) * v * s,
      vy: dy + Math.sin(a) * v * s,
      size: 0.4 + 0.7 * Math.random(),
      life: (kind === 'smoke' ? 1.15 : kind === 'spark' ? 0.4 : 0.65) * (0.68 + Math.random() * 0.48),
    });
  }
}

function recordShipWake(unitId: string, x: number, y: number, dx: number, dy: number, now: number): void {
  let list = shipWakes.get(unitId);
  if (!list) {
    list = [];
    shipWakes.set(unitId, list);
  }
  list.push({ x, y, dx, dy, t: now });
  if (list.length > 90) list.splice(0, list.length - 90);
}

const actionPlayer = createActionPlayer<ActionView>({
  speed: () => animSpeed,
  lock: (locked) => {
    actionLocked = locked;
    draw();
  },
  clear: () => {
    activeUnitMotions.clear();
    activeTileOwnerOverrides.clear();
    activeStrikeOverlay = null;
    activeScreenShake = 0;
    visualHpOverrides.clear();
  },
  paint: (view, k, applied, now) => {
    if (view.kind === 'camera') {
      const f = smooth(k);
      camera.x = mix(view.from.x, view.to.x, f);
      camera.y = mix(view.from.y, view.to.y, f);
      camera.zoom = mix(view.from.zoom, view.to.zoom, f);
      return;
    }

    if (view.kind === 'march') {
      const segCount = view.waypoints.length - 1;
      const f = segCount * (k - 0.065 * Math.sin(k * Math.PI * 2));
      const p = routePoint(view.waypoints, f);
      const facing: 1 | -1 = Math.abs(p.dx) > 0.02 ? (p.dx >= 0 ? 1 : -1) : 1;
      const isCav = view.unitClass === 'cavalry';
      const stride = f * (isCav ? 1 : 1.5);
      const weight = smooth(sat(Math.min(f, segCount - f) * 5));
      const travelPx = f * HEX_CENTER_SPACING;

      const reachedIdx = Math.floor(f + 0.55);
      activeTileOwnerOverrides.clear();
      for (let i = 1; i < view.pathCoords.length; i++) {
        const key = hexKey(view.pathCoords[i]);
        const sc = view.stepChanges.get(key);
        if (!sc) continue;
        if (i > reachedIdx && k < 1) {
          activeTileOwnerOverrides.set(key, sc.prevOwner);
        } else if (!view.revealedKeys.has(key)) {
          view.revealedKeys.add(key);
          captureRipples.push({
            coord: { ...sc.coord },
            color: NATIONS[sc.newOwner]?.color ?? '#facc15',
            createdAt: now,
            durationMs: 420,
          });
        }
      }

      const foot = Math.floor(stride * 2);
      if (foot !== view.lastStepFoot && animSpeed > 0 && weight > 0.2) {
        view.lastStepFoot = foot;
        if (!view.isNaval) {
          emitParticle('dust', p.x + p.dx * 5, p.y + 6 + p.dy * 5, isCav ? 5 : 2, -p.dx * 12, -12);
        }
      }
      if (animSpeed > 0 && f - view.lastTrailF > 0.04) {
        view.lastTrailF = f;
        if (view.isNaval) {
          recordShipWake(view.unitId, p.x - 16 * p.dx, p.y + 5 - 8 * p.dy, p.dx, p.dy, now);
          emitParticle('spray', p.x + p.dx * 20, p.y + 4 + p.dy * 6, 2, p.dx * 8, -12);
        } else if (view.unitClass !== 'infantry' && view.unitClass !== 'skirmisher') {
          emitParticle('dust', p.x - 12 * p.dx, p.y + 6 - 8 * p.dy, 1, -p.dx * 14, -10);
        }
      }

      activeUnitMotions.clear();
      activeUnitMotions.set(view.unitId, {
        worldX: p.x,
        worldY: p.y,
        facing,
        bob: isCav ? Math.abs(Math.sin(stride * Math.PI * 2)) * 3.8 * weight : 0,
        tilt: view.isNaval ? p.dy * 0.055 * weight : 0,
        isMarching: k < 1,
        stride,
        travelPx,
        weight,
        dirX: p.dx,
        dirY: p.dy,
      });
      return;
    }

    if (view.kind === 'strike') {
      const j = sat((k - view.contact) / Math.max(0.001, 1 - view.contact));
      const lungeDist = 43 * SPACING_SCALE;
      const windupDist = 8 * SPACING_SCALE;
      const lunge = view.sword
        ? k < 0.18
          ? -windupDist * smooth(k / 0.18)
          : k < view.contact
            ? mix(-windupDist, lungeDist, smooth((k - 0.18) / (view.contact - 0.18)))
            : lungeDist * (1 - smooth(j))
        : 0;

      let kick = 0;
      for (const ball of view.shots) {
        if (k >= ball.start) {
          const q = ((k - ball.start) * view.ms) / 1000;
          kick +=
            (view.ship ? 3 : ball.small ? 5 : 11) *
            SPACING_SCALE *
            Math.min(1, q / 0.045) *
            Math.exp(-q * 7);
          if (!ball.launched) {
            ball.launched = true;
            emitParticle('smoke', ball.x, ball.y, ball.small ? 9 : 14, view.dx * 34, view.dy * 18 - 30);
          }
        }
        if (k >= ball.end && !ball.hit) {
          ball.hit = true;
          if (view.targetIsSea) {
            emitParticle('foam', ball.ex, ball.ey + 6, 28, view.dx * 14, -76);
            emitParticle('spray', ball.ex, ball.ey, 14, view.dx * 8, -48);
          }
          emitParticle('spark', ball.ex, ball.ey, ball.small ? 5 : 15, view.dx * 40, -22);
          emitParticle('stone', ball.ex, ball.ey, ball.small ? 3 : 11, view.dx * 28, -56);
          emitParticle('smoke', ball.ex, ball.ey, ball.small ? 3 : 10, view.dx * 10, -20);
        }
      }

      if (view.sword && k >= view.release && !view.fired) {
        view.fired = true;
        emitParticle('dust', view.a.x, view.a.y, 9, -view.dx * 24, -16);
      }

      const push =
        Math.sin(j * Math.PI * 2) *
        Math.exp(-j * 4) *
        (view.targetIsCity ? 2 : view.musket ? 8 : 13) *
        SPACING_SCALE;
      const ax = view.a.x + view.dx * (lunge - kick);
      const ay = view.a.y + view.dy * (lunge - kick);
      const tx = view.b.x + view.dx * push;
      const ty = view.b.y + view.dy * push;
      const facing: 1 | -1 = view.dx >= 0 ? 1 : -1;

      activeUnitMotions.clear();
      if (view.attackerId) {
        activeUnitMotions.set(view.attackerId, {
          worldX: ax,
          worldY: ay,
          facing,
          bob: view.sword ? Math.sin(k * Math.PI) * 3 : 0,
        });
      }
      if (view.defenderId) {
        activeUnitMotions.set(view.defenderId, {
          worldX: tx,
          worldY: ty,
          facing: (-facing) as 1 | -1,
          bob: 0,
        });
      }

      activeStrikeOverlay = {
        attackerX: ax,
        attackerY: ay,
        targetX: tx,
        targetY: ty,
        dx: view.dx,
        dy: view.dy,
        k,
        j,
        sword: view.sword,
        reply: view.reply,
        shots: view.shots,
      };
      activeScreenShake =
        applied && animSpeed > 0
          ? (view.musket ? 1.2 : view.sword ? 3 : 5) * Math.sin(j * 42) * Math.exp(-j * 7)
          : 0;
    }
  },
});

async function drainActionQueue(): Promise<void> {
  if (actionPlayer.busy || pendingActionQueue.length === 0) return;
  const batch = pendingActionQueue.splice(0, pendingActionQueue.length);
  await actionPlayer.run(batch);
  if (pendingActionQueue.length > 0) {
    void drainActionQueue();
  }
}
let toastTimer: number | null = null;

// Pan / Drag state
let isDragging = false;
let dragMoved = false;
let lastMouseX = 0;
let lastMouseY = 0;

function showToast(msg: string): void {
  const el = document.getElementById('toast-box');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.add('hidden');
    toastTimer = null;
  }, 2200);
}

function readSaveMeta(): SaveMeta | null {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    return {
      nationName: NATIONS[parsed.playerNationId]?.name ?? parsed.playerNationId,
      year: parsed.year,
      turn: parsed.turn,
      difficulty: parsed.difficulty ?? 'normal',
    };
  } catch {
    return null;
  }
}

function saveGameToStorage(): void {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, engine.serialize());
    showToast('💾 Oyun kaydedildi!');
  } catch {
    showToast('⚠ Kayıt başarısız oldu.');
  }
}

function loadGameFromStorage(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return false;
    engine = GameEngine.deserialize(raw);
    selectedNation = (engine.state.playerNationId as PlayableNationId) ?? 'ottoman';
    selectedDifficulty = engine.state.difficulty ?? 'normal';
    clearTransientUI();
    menuScreen = 'none';
    pauseOpen = false;
    centerCameraOnPlayerCapital();
    showToast('📂 Kayıtlı sefer yüklendi!');
    draw();
    return true;
  } catch {
    showToast('⚠ Kayıt dosyası okunamadı.');
    return false;
  }
}

function clearTransientUI(): void {
  completedTechId = null;
  selectedUnitId = null;
  selectedCityId = null;
  selectedFacilityId = null;
  selectedEmptyHex = null;
  barrageUnitId = null;
  menuOpen = false;
  techModalOpen = false;
  diplomacyModalOpen = false;
  selectedPeaceDemands = new Set();
  pendingActionQueue = [];
  activeUnitMotions.clear();
  activeTileOwnerOverrides.clear();
  activeStrikeOverlay = null;
  activeScreenShake = 0;
  visualHpOverrides.clear();
  shipWakes.clear();
  combatParticles = [];
  effects = [];
  smokePuffs = [];
  captureRipples = [];
  recomputeSelection();
}

function enqueueVisualEvents(events: VisualActionEvent[], _staggerMs = 0): void {
  const actions: ActionItem<ActionView>[] = [];

  for (const ev of events) {
    if (ev.kind === 'move' && ev.path.length > 1) {
      const unit = engine.state.units[ev.unitId];
      const unitClass = unit ? (UNIT_TYPES[unit.typeId]?.unitClass ?? 'infantry') : 'infantry';
      const isNaval = unitClass === 'naval' || Boolean(unit?.embarked);
      const isAIUnit = Boolean(unit && engine.state.nations[unit.nationId]?.isAI);
      const waypoints = ev.path.map((c) => axialToPixel(c, camera.hexSize));
      const stepChanges = new Map<string, StepOwnerChange>();
      for (const sc of ev.stepChanges) stepChanges.set(hexKey(sc.coord), sc);
      const msPerHex = (MARCH_MS_PER_HEX[isNaval ? 'naval' : unitClass] ?? 860) * (isAIUnit ? 0.73 : 1);
      const segCount = waypoints.length - 1;

      actions.push({
        ms: Math.round(msPerHex * segCount),
        contact: 1,
        view: {
          kind: 'march',
          unitId: ev.unitId,
          pathCoords: ev.path,
          waypoints,
          stepChanges,
          revealedKeys: new Set<string>(),
          unitClass,
          isNaval,
          lastTrailF: -9,
          lastStepFoot: -1,
        },
        apply: () => {
          // Motor konumu önceden uygular; burada son kare bayrak dalgasını kesinleştiririz
          for (const [k, sc] of stepChanges.entries()) {
            activeTileOwnerOverrides.delete(k);
            captureRipples.push({
              coord: { ...sc.coord },
              color: NATIONS[sc.newOwner]?.color ?? '#facc15',
              createdAt: performance.now(),
              durationMs: 420,
            });
          }
        },
      });
    } else if (ev.kind === 'combat') {
      const pf = axialToPixel(ev.attackerCoord, camera.hexSize);
      const pt = axialToPixel(ev.defenderCoord, camera.hexSize);
      const dist = Math.max(1, Math.hypot(pt.x - pf.x, pt.y - pf.y));
      const dx = (pt.x - pf.x) / dist;
      const dy = (pt.y - pf.y) / dist;
      const atkUnit = getUnitAt(engine.state, ev.attackerCoord);
      const defUnit = getUnitAt(engine.state, ev.defenderCoord);
      const atkCls = atkUnit ? (UNIT_TYPES[atkUnit.typeId]?.unitClass ?? 'infantry') : 'infantry';
      const defCls = defUnit ? (UNIT_TYPES[defUnit.typeId]?.unitClass ?? 'infantry') : 'infantry';
      const isAIAtk = Boolean(atkUnit && engine.state.nations[atkUnit.nationId]?.isAI);
      const defTile = engine.state.tiles[hexKey(ev.defenderCoord)];
      const atkTile = engine.state.tiles[hexKey(ev.attackerCoord)];
      const defIsSea = defTile?.terrain === 'water' || defCls === 'naval';
      const atkIsSea = atkTile?.terrain === 'water' || atkCls === 'naval';
      const defIsCity = Boolean(defTile?.cityId);

      // Çatışma öncesi kamera çerçevelemesi (iki birliği de gösterecek kadar yaklaştır, sonra geri dön)
      const camSnap = { x: camera.x, y: camera.y, zoom: camera.zoom };
      const shouldFrameCam = animSpeed > 0 && !isAIAtk;
      if (shouldFrameCam) {
        const targetZoom = Math.max(
          camera.zoom,
          Math.min(
            canvas.width / (Math.abs(pf.x - pt.x) + 194),
            (canvas.height - 160) / (Math.abs(pf.y - pt.y) + 180),
            1.45
          )
        );
        const targetCam = {
          x: (pf.x + pt.x) * 0.5,
          y: (pf.y + pt.y) * 0.5,
          zoom: Math.max(0.55, Math.min(1.65, targetZoom)),
        };
        actions.push({
          ms: 340,
          contact: 1,
          view: { kind: 'camera', from: camSnap, to: targetCam },
          apply: () => {},
        });
      }

      // 1) Ana saldırı (motor hasarı zaten uyguladı -> görsel HP'yi temas anına kadar sakla)
      const spec = getStrikeTiming(atkCls);
      const strikeMs = Math.round(spec.ms * (isAIAtk ? 0.82 : 1));
      const facing: 1 | -1 = dx >= 0 ? 1 : -1;
      if (defUnit) {
        visualHpOverrides.set(defUnit.id, Math.min(defUnit.maxHp, defUnit.hp + ev.damage));
      }
      const shots: LocalMuzzleFlash[] = spec.flashes.map((fl) => ({
        x: pf.x + (spec.isShip ? fl.offsetFactor * 14 : spec.small ? facing * 24 : atkCls === 'artillery' ? facing * 24 : dx * 18) * SPACING_SCALE,
        y: pf.y + (spec.isShip ? -3 : spec.small ? -14 : -10) * SPACING_SCALE,
        ex: pt.x + (spec.isShip ? fl.offsetFactor * 11 : 0) * SPACING_SCALE,
        ey: pt.y + (defIsSea ? -4 : spec.small ? -12 : -8) * SPACING_SCALE,
        start: fl.start,
        end: fl.end,
        small: spec.small,
      }));
      if (atkUnit) {
        attackEffects.push({
          unitId: atkUnit.id,
          facing,
          createdAt: performance.now(),
          durationMs: strikeMs,
        });
      }
      actions.push({
        ms: strikeMs,
        contact: spec.contact,
        view: {
          kind: 'strike',
          attackerId: atkUnit?.id ?? null,
          defenderId: defUnit?.id ?? null,
          attackerCoord: { ...ev.attackerCoord },
          defenderCoord: { ...ev.defenderCoord },
          a: pf,
          b: pt,
          dx,
          dy,
          unitClass: atkCls,
          targetIsSea: defIsSea,
          targetIsCity: defIsCity,
          damage: ev.damage,
          reply: false,
          contact: spec.contact,
          release: spec.release,
          sword: spec.isSword,
          musket: spec.small,
          ship: spec.isShip,
          shots,
          ms: strikeMs,
        },
        apply: () => {
          // Sadece görsel HP'yi gerçek motor değerine indir (hasarı yeniden hesaplama!)
          if (defUnit) {
            visualHpOverrides.delete(defUnit.id);
            hitEffects.push({ unitId: defUnit.id, createdAt: performance.now(), durationMs: 280 });
          }
          if (spec.isSword) {
            emitParticle('spark', pt.x - 8 * dx, pt.y - 16, 15, dx * 38, -22);
          }
          effects.push({
            coord: { ...ev.defenderCoord },
            text: `−${ev.damage} HP`,
            color: '#ff4d4d',
            createdAt: performance.now(),
            durationMs: 1400,
          });
        },
      });

      // 2) Karşı saldırı — ayrı aksiyon olarak oynatılır (savunan öldüyse counterDamage === 0)
      if (ev.counterDamage > 0) {
        const cSpec = getStrikeTiming(defCls);
        const cMs = Math.round(cSpec.ms * 0.77 * (isAIAtk ? 0.85 : 1));
        const cFacing: 1 | -1 = -dx >= 0 ? 1 : -1;
        if (atkUnit) {
          visualHpOverrides.set(atkUnit.id, Math.min(atkUnit.maxHp, atkUnit.hp + ev.counterDamage));
        }
        const cShots: LocalMuzzleFlash[] = cSpec.flashes.map((fl) => ({
          x: pt.x + (cSpec.isShip ? fl.offsetFactor * 14 : cSpec.small ? cFacing * 24 : defCls === 'artillery' ? cFacing * 24 : -dx * 18) * SPACING_SCALE,
          y: pt.y + (cSpec.isShip ? -3 : cSpec.small ? -14 : -10) * SPACING_SCALE,
          ex: pf.x + (cSpec.isShip ? fl.offsetFactor * 11 : 0) * SPACING_SCALE,
          ey: pf.y + (atkIsSea ? -4 : cSpec.small ? -12 : -8) * SPACING_SCALE,
          start: fl.start,
          end: fl.end,
          small: cSpec.small,
        }));
        actions.push({
          ms: cMs,
          contact: cSpec.contact,
          view: {
            kind: 'strike',
            attackerId: defUnit?.id ?? null,
            defenderId: atkUnit?.id ?? null,
            attackerCoord: { ...ev.defenderCoord },
            defenderCoord: { ...ev.attackerCoord },
            a: pt,
            b: pf,
            dx: -dx,
            dy: -dy,
            unitClass: defCls,
            targetIsSea: atkIsSea,
            targetIsCity: Boolean(atkTile?.cityId),
            damage: ev.counterDamage,
            reply: true,
            contact: cSpec.contact,
            release: cSpec.release,
            sword: cSpec.isSword,
            musket: cSpec.small,
            ship: cSpec.isShip,
            shots: cShots,
            ms: cMs,
          },
          apply: () => {
            if (atkUnit) {
              visualHpOverrides.delete(atkUnit.id);
              hitEffects.push({ unitId: atkUnit.id, createdAt: performance.now(), durationMs: 260 });
            }
            if (cSpec.isSword) {
              emitParticle('spark', pf.x + 8 * dx, pf.y - 16, 12, -dx * 36, -20);
            }
            effects.push({
              coord: { ...ev.attackerCoord },
              text: `⚔ Karşı −${ev.counterDamage} HP`,
              color: '#facc15',
              createdAt: performance.now(),
              durationMs: 1450,
              offsetY: -14,
            });
          },
        });
      }

      if (shouldFrameCam) {
        actions.push({
          ms: 320,
          contact: 1,
          view: {
            kind: 'camera',
            from: { x: (pf.x + pt.x) * 0.5, y: (pf.y + pt.y) * 0.5, zoom: Math.max(0.55, Math.min(1.65, Math.max(camera.zoom, 1.15))) },
            to: camSnap,
          },
          apply: () => {},
        });
      }
    } else if (ev.kind === 'banner') {
      showToast(ev.text);
    } else if (ev.kind === 'era_up') {
      showToast(`🌟 YENİ ÇAĞ: ${ERA_NAMES[ev.era] ?? `Çağ ${ev.era}`}!`);
    }
  }

  if (actions.length > 0) {
    pendingActionQueue.push(...actions);
    void drainActionQueue();
    startAnimationLoop();
  }
}

function getHoverMovePath(): HexCoord[] | undefined {
  if (!selectedUnitId || !hoveredHex) return undefined;
  const node = reachableNodes.get(hexKey(hoveredHex));
  return node?.path;
}

function renderCanvasFrame(now: number, updateMinimap = false): void {
  // Tek animasyon döngüsünün başında actionPlayer.tick(now) çağrılır
  actionPlayer.tick(now);

  const spd = Math.max(1, animSpeed);
  effects = effects.filter((e) => now - e.createdAt < e.durationMs);
  smokePuffs = smokePuffs.filter((s) => now - s.createdAt < s.durationMs);
  hitEffects = hitEffects.filter((h) => now - h.createdAt < h.durationMs);
  attackEffects = attackEffects.filter((a) => now - a.createdAt < a.durationMs);
  captureRipples = captureRipples.filter((r) => now - r.createdAt < r.durationMs);
  combatParticles = combatParticles.filter((p) => ((now - p.birth) * spd) / 1000 < p.life);
  for (const [uid, trail] of shipWakes.entries()) {
    const kept = trail.filter((pt) => now - pt.t < 1800 / spd);
    if (kept.length > 0) shipWakes.set(uid, kept);
    else shipWakes.delete(uid);
  }

  renderGame(ctx, canvas.width, canvas.height, engine.state, camera, {
    selectedUnitId,
    selectedCityId,
    selectedFacilityId,
    barrageUnitId,
    reachableHexes,
    attackableUnitIds,
    hoveredHex,
    marchRoute,
    hoverMovePath: getHoverMovePath(),
    unitMotions: activeUnitMotions,
    tileOwnerOverrides: activeTileOwnerOverrides,
    captureRipples,
    effects,
    smokePuffs,
    hitEffects,
    attackEffects,
    shipWakes,
    strikeOverlay: activeStrikeOverlay,
    combatParticles,
    visualHpOverrides,
    screenShake: activeScreenShake,
    animSpeed,
    showHexGrid,
  });
  if (updateMinimap) {
    renderMinimap(miniCtx, miniCanvas.width, miniCanvas.height, engine.state, camera, canvas.width, canvas.height);
  }
}

function startAnimationLoop(): void {
  if (animFrameId !== null) return;
  const tick = (): void => {
    const now = performance.now();
    renderCanvasFrame(now, false);
    const hasBusyAnim =
      actionPlayer.busy ||
      effects.length > 0 ||
      smokePuffs.length > 0 ||
      combatParticles.length > 0 ||
      shipWakes.size > 0 ||
      hitEffects.length > 0 ||
      attackEffects.length > 0 ||
      captureRipples.length > 0;
    if (hasBusyAnim) {
      animFrameId = requestAnimationFrame(tick);
    } else {
      animFrameId = null;
      renderMinimap(miniCtx, miniCanvas.width, miniCanvas.height, engine.state, camera, canvas.width, canvas.height);
    }
  };
  animFrameId = requestAnimationFrame(tick);
}

function resizeCanvas(): void {
  const rect = canvas.parentElement!.getBoundingClientRect();
  canvas.width = rect.width;
  canvas.height = rect.height;
  draw();
}

function recomputeSelection(): void {
  marchRoute=[];marchStatus='';choosingMarch=false;
  reachableNodes = new Map();
  reachableHexes = new Map();
  attackableUnitIds = new Set();
  combatPreview = null;

  if (!selectedUnitId) return;
  const unit = engine.state.units[selectedUnitId];
  if (!unit) {
    selectedUnitId = null;
    return;
  }

  if (unit.nationId === engine.state.playerNationId) {
    const goal=marchTarget(engine.state,unit);
    if(goal){
      marchRoute=findLongPath(engine.state,unit,goal);
      const cost=marchRoute.slice(1).reduce((sum,p)=>sum+getTerrainMoveCost(engine.state.tiles[hexKey(p)].terrain,unit),0);
      marchStatus=locationName(engine.state,goal)+' · '+(cost?'≈ '+Math.ceil(cost/Math.max(1,unit.maxMp))+' tur':'Rota kapalı');
    }
    reachableNodes = getReachablePaths(engine.state, unit);
    for (const [k, v] of reachableNodes.entries()) {
      reachableHexes.set(k, v.cost);
    }
    for (const enemy of Object.values(engine.state.units)) {
      if (canUnitAttack(engine.state, unit, enemy)) {
        attackableUnitIds.add(enemy.id);
      }
    }
    for (const city of Object.values(engine.state.cities)) {
      if (canUnitAttackCity(engine.state, unit, city)) {
        attackableUnitIds.add(`city:${city.id}`);
      }
    }
  }
}

function buildHexMenu(): HexMenuContext | null {
  if (!menuOpen || menuScreen !== 'none' || pauseOpen) return null;
  if (selectedUnitId && engine.state.units[selectedUnitId]) {
    const u = engine.state.units[selectedUnitId];
    const p = camera.hexToScreen(u.coord, canvas.width, canvas.height);
    const tile = engine.state.tiles[hexKey(u.coord)];
    const fac = getFacilityAt(engine.state, u.coord);
    return {
      x: p.x,
      y: p.y,
      unitId: u.id,
      cityId: tile?.cityId ?? null,
      facilityId: fac?.id ?? null,
      emptyCoord: null,
      attackableUnitIds,
    };
  }
  if (selectedCityId && engine.state.cities[selectedCityId]) {
    const c = engine.state.cities[selectedCityId];
    const p = camera.hexToScreen(c.coord, canvas.width, canvas.height);
    return {
      x: p.x,
      y: p.y,
      unitId: null,
      cityId: c.id,
      facilityId: null,
      emptyCoord: null,
      attackableUnitIds,
    };
  }
  if (selectedEmptyHex) {
    const p = camera.hexToScreen(selectedEmptyHex, canvas.width, canvas.height);
    return {
      x: p.x,
      y: p.y,
      unitId: null,
      cityId: null,
      facilityId: null,
      emptyCoord: selectedEmptyHex,
      attackableUnitIds,
    };
  }
  return null;
}

let advancing = false;
function showResearchCompletion(): void {
  const s = engine.state;
  if (!completedTechId || s.activeEvent || s.pendingOffer || s.pendingCrisis || councilOpen()) return;
  const tech = TECHNOLOGIES[completedTechId];
  completedTechId = null;
  if (!tech || s.winnerNationId || menuScreen !== 'none') return;

  const dialog = document.createElement('dialog');
  dialog.className = 'research-complete';
  dialog.setAttribute('aria-labelledby', 'research-title');
  dialog.innerHTML = `<button class="research-open" type="button">
    <span>✦ &nbsp; Araştırma tamamlandı &nbsp; ✦</span>
    <strong id="research-title"></strong>
    <span>Teknolojilere git →</span>
  </button><button class="research-dismiss" type="button" aria-label="Kapat">×</button>`;
  dialog.querySelector('strong')!.textContent = tech.name;
  dialog.querySelector('.research-dismiss')!.addEventListener('click', () => dialog.close());
  dialog.querySelector('.research-open')!.addEventListener('click', () => {
    dialog.close();
    selectedCityId = selectedFacilityId = null;
    diplomacyModalOpen = pauseOpen = guideOpen = false;
    techTab = selectCompletedTech(tech);
    techModalOpen = true;
    draw();
    const card = document.querySelector<HTMLButtonElement>('#tech-modal .tv-card.selected');
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
const turnBanner = document.createElement('div');
turnBanner.setAttribute('role','status');
turnBanner.style.cssText='position:fixed;top:12%;left:50%;transform:translateX(-50%);z-index:9999;pointer-events:none;background:#101e2a;color:#ffdb87;border:1px solid #e5b657;padding:12px 22px;border-radius:6px';
turnBanner.hidden=true;
document.body.append(turnBanner);
window.addEventListener('click', e=>{
  if (advancing && !(e.target as Element).closest('#cam-in,#cam-out,#cam-center')) {
    e.preventDefault(); e.stopImmediatePropagation();
  }
},true);

async function advancePlayerTurn() {
  const s=engine.state;
  if (advancing || actionLocked || s.activeEvent || s.pendingOffer || s.pendingCrisis || s.winnerNationId) return;
  advancing=true;
  const player = s.nations[s.playerNationId];
  const researchId = player.activeResearch?.techId;
  const priorLog=s.logs[0];
  document.querySelector<HTMLButtonElement>("#btn-end-turn")!.disabled=true;
  barrageUnitId=null; menuOpen=false; selectedEmptyHex=null;
  try {
    for(let n=0;n<s.turnOrder.length;n++) {
      const next=s.turnOrder[(s.turnOrder.indexOf(s.activeNationId)+1)%s.turnOrder.length];
      if(s.nations[next].isAI){
        turnBanner.textContent='⏳ Yapay Zekâ Sırası · '+NATIONS[next].name+' hamle yapıyor…';
        turnBanner.hidden=false;
        await new Promise(resolve=>setTimeout(resolve,95));
      }
      engine.endTurn(true);
      enqueueVisualEvents(engine.drainVisualEvents(),110);
      if(s.winnerNationId || !s.nations[s.activeNationId].isAI) break;
    }
    if (actionPlayer.busy || pendingActionQueue.length > 0) {
      turnBanner.textContent = '⏳ Birlikler hamlelerini tamamlıyor…';
      turnBanner.hidden = false;
      const deadline = performance.now() + (animSpeed === 0 ? 50 : 2800);
      while ((actionPlayer.busy || pendingActionQueue.length > 0) && performance.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      if (pendingActionQueue.length > 0) pendingActionQueue = [];
    }
    if (researchId && s.activeNationId === s.playerNationId && player.unlockedTechs.includes(researchId)) {
      completedTechId = researchId;
    }
  } finally {
    turnBanner.hidden=true; advancing=false; recomputeSelection(); draw();
    const newer=s.logs.indexOf(priorLog);
    const notice=s.logs.slice(0,newer<0?s.logs.length:newer).find(l=>/yürüyüş durdu|Hedefe ulaştı|Yürüyüş emri kesildi/.test(l));
    if(notice)showToast(notice);
  }
}
function isModalBlocking(): boolean {
  if (advancing) return false;
  return (
    menuScreen !== 'none' ||
    pauseOpen ||
    guideOpen ||
    Boolean(selectedCityId && engine.state.cities[selectedCityId]) ||
    techModalOpen ||
    diplomacyModalOpen ||
    Boolean(engine.state.activeEvent) ||
    Boolean(engine.state.winnerNationId)
  );
}

function draw(): void {
  renderCanvasFrame(performance.now(), true);

  if (advancing) return;
  if(engine.state.pendingCrisis && !engine.state.pendingOffer && !engine.state.activeEvent && !councilOpen() && menuScreen==='none')openCouncil(engine,draw);
  renderHUD(
    engine.state,
    {
      selectedUnitId, marchStatus, choosingMarch,
      selectedCityId,
      selectedFacilityId,
      barrageUnitId,
      hoveredHex,
      combatPreview,
      hexMenu: buildHexMenu(),
      techModalOpen,
      techTab,
      diplomacyModalOpen,
      selectedPeaceDemands,
      cityTab,
      diplomacyTab,
      diplomacyTargetId,
      logCollapsed,
      onboarding: {
        dismissed: onboardingDismissed,
        cityVisited: onboardingCityVisited || Boolean(selectedCityId && engine.state.cities[selectedCityId]?.nationId === engine.state.playerNationId),
        unitMoved: onboardingUnitMoved,
      },
      animSpeed,
      animBusy: actionLocked || actionPlayer.busy,
    },
    {
      onCycleAnimSpeed: () => {
        animSpeed = animSpeed === 1 ? 2 : animSpeed === 2 ? 0 : 1;
        saveAnimSpeed(animSpeed);
        showToast(animSpeed === 0 ? '⏹ Animasyonlar kapatıldı' : `⏩ Animasyon hızı: ${animSpeed}×`);
        draw();
      },
      onFocusUnit: (unitId) => {
        const u = engine.state.units[unitId];
        if (!u) return;
        selectedUnitId = u.id;
        selectedCityId = null;
        selectedFacilityId = null;
        selectedEmptyHex = null;
        menuOpen = false;
        barrageUnitId = null;
        choosingMarch = false;
        camera.centerOn(u.coord);
        recomputeSelection();
        draw();
      },
      onFocusCity: (cityId) => {
        const c = engine.state.cities[cityId];
        if (!c) return;
        onboardingCityVisited = true;
        selectedCityId = c.id;
        selectedUnitId = null;
        selectedFacilityId = null;
        selectedEmptyHex = null;
        menuOpen = false;
        barrageUnitId = null;
        choosingMarch = false;
        camera.centerOn(c.coord);
        recomputeSelection();
        draw();
      },
      onDismissOnboarding: () => {
        onboardingDismissed = true;
        try {
          localStorage.setItem(ONBOARDING_DONE_KEY, '1');
        } catch {}
        draw();
      },
      onAutoMarch:cancel=>{
        if(!selectedUnitId)return;
        menuOpen=false;barrageUnitId=null;
        if(cancel){
          engine.cancelAutoMarch(selectedUnitId);recomputeSelection();
          showToast('Yürüyüş iptal edildi.');
        }else{
          choosingMarch=!choosingMarch;
          if(choosingMarch)showToast('Haritada boş bir hedef seç. Çıkmak için Esc.');
        }
        draw();
      },
      onHelp:()=>{guideOpen=true;draw();},
      onCouncil:(id,action)=>openCouncil(engine,()=>{recomputeSelection();draw();},id,id?'Ordu':'Erzak',action),
      onRallyArmy:(armyId)=>{
        const moved=engine.marchFollowers(armyId);
        enqueueVisualEvents(engine.drainVisualEvents(),0);
        recomputeSelection();
        draw();
        showToast(moved>0?`⚔ ${moved} bağlı birlik komutanın yanına yürüdü!`:'Bağlı birlikler zaten yakında veya hareket puanı bitti.');
      },
      onEmbarkUnit:(unitId)=>{
        if(engine.embarkUnit(unitId)){
          enqueueVisualEvents(engine.drainVisualEvents(),0);
          menuOpen=false;
          recomputeSelection();
          draw();
          showToast('⛵ Birlik '+engine.canEmbarkUnit(unitId).cost+' Altın karşılığında denize açıldı!');
        }else{
          showToast(engine.canEmbarkUnit(unitId).reason);
        }
      },
      onEndTurn: () => void advancePlayerTurn(),
      onOpenPauseMenu: () => {
        pauseOpen = !pauseOpen;
        if (pauseOpen) {
          techModalOpen = false;
          diplomacyModalOpen = false;
          menuOpen = false;
        }
        draw();
      },
      onRedoubt:(coord,upgrade,kind)=>{
        if(!(upgrade?engine.upgradeRedoubt(coord):engine.buildRedoubt(coord,kind??'fort'))) showToast('Boş dost kara/kıyı alanı, hasarlı istihkâm veya yeterli kaynak gerekli.');
        menuOpen=false;draw();
      },
      onQuickSave: () => {
        saveGameToStorage();
        draw();
      },
      onSetAutoReinforceMode: (mode) => {
        engine.setAutoReinforceMode(mode);
        showToast(`🩹 Otomatik Takviye: ${mode === 'all' ? 'Tümü' : mode === 'priority' ? 'Öncelikli' : 'Kapalı'}`);
        draw();
      },
      onSetStance: (unitId, stance) => {
        engine.setStance(unitId, stance);
        recomputeSelection();
        draw();
      },
      onAssignGeneral: (unitId, generalId) => {
        if (engine.assignGeneral(unitId, generalId)) {
          showToast('🎖 General birliğin komutasına atandı!');
          recomputeSelection();
          draw();
        }
      },
      onUnassignGeneral: (unitId) => {
        if (engine.unassignGeneral(unitId)) {
          showToast('🎖 General yedek karargâha çekildi (2 tur bekleme).');
          recomputeSelection();
          draw();
        }
      },
      onUseGeneralSkill: (unitId) => {
        if (engine.useGeneralSkill(unitId)) {
          enqueueVisualEvents(engine.drainVisualEvents(), 0);
          recomputeSelection();
          draw();
        }
      },
      onToggleBarrageMode: (unitId) => {
        barrageUnitId = barrageUnitId === unitId ? null : unitId;
        if (barrageUnitId) showToast('💥 Ağır Bombardıman için menzildeki düşman/kale karesine tıklayın!');
        draw();
      },
      onStartUnitUpgrade: (unitId) => {
        if (engine.startUnitUpgrade(unitId)) {
          showToast('⬆ Birlik modernizasyona alındı (1 tur)!');
          recomputeSelection();
          draw();
        }
      },
      onRenameUnit: (unitId, customName) => {
        engine.renameUnit(unitId, customName);
        draw();
      },
      onRecruit: (cityId, typeId) => {
        if (engine.recruitUnit(cityId, typeId)) {
          menuOpen = false;
          recomputeSelection();
          draw();
        }
      },
      onUpgradeShipyard: (cityId) => {
        if (engine.upgradeShipyard(cityId)) {
          showToast('⚓ Tersane inşaatı/yükseltmesi başladı!');
          draw();
        }
      },
      onQueueNaval: (cityId, typeId) => {
        if (engine.queueNavalUnit(cityId, typeId)) {
          showToast('⛵ Savaş gemisi tersane kızağına kondu!');
          draw();
        }
      },
      onBuildFacility: (coord) => {
        const res = engine.buildArtilleryFacility(coord);
        if (res) {
          const fac = getFacilityAt(engine.state, coord);
          selectedFacilityId = fac?.id ?? null;
          selectedEmptyHex = null;
          menuOpen = false;
          showToast('🏭 Topçu Atölyesi inşaatı başladı!');
          draw();
        }
      },
      onUpgradeFacility: (facilityId) => {
        if (engine.upgradeArtilleryFacility(facilityId)) {
          showToast('🏭 Topçu Tesisi yükseltmesi başladı!');
          draw();
        }
      },
      onRepairFacility: (facilityId) => {
        if (engine.repairArtilleryFacility(facilityId)) {
          showToast('🔧 Topçu Tesisi onarıldı!');
          draw();
        }
      },
      onQueueArtillery: (facilityId, typeId) => {
        if (engine.queueArtillery(facilityId, typeId)) {
          showToast('💣 Topçu birimi üretim kuyruğuna eklendi!');
          draw();
        }
      },
      onSelectFacility: (facilityId) => {
        selectedFacilityId = facilityId;
        selectedUnitId = null;
        selectedCityId = null;
        selectedEmptyHex = null;
        menuOpen = false;
        recomputeSelection();
        draw();
      },
      onAttackDirect: (attackerId, defenderId) => {
        engine.attackUnit(attackerId, defenderId);
        enqueueVisualEvents(engine.drainVisualEvents(), 0);
        recomputeSelection();
        draw();
      },
      onSelectCity: (cityId) => {
        selectedCityId = cityId;
        selectedUnitId = null;
        selectedFacilityId = null;
        selectedEmptyHex = null;
        menuOpen = true;
        recomputeSelection();
        draw();
      },
      onSelectUnit: (unitId) => {
        selectedUnitId = unitId;
        selectedCityId = null;
        selectedFacilityId = null;
        selectedEmptyHex = null;
        menuOpen = true;
        recomputeSelection();
        draw();
      },
      onSetTax: (cityId, tax) => {
        engine.setCityTax(cityId, tax);
        draw();
      },
      onSetAllTax: (tax) => {
        engine.setAllCitiesTax(tax);
        showToast('💰 Tüm şehirlerin vergi politikası güncellendi!');
        draw();
      },
      onSetSpecialization: (cityId, specId) => {
        if (engine.setCitySpecialization(cityId, specId)) {
          showToast('🌟 Şehir uzmanlığı belirlendi!');
          draw();
        }
      },
      onRepairFort: (cityId) => {
        if (engine.repairFort(cityId)) {
          showToast('🏰 Yıldız Kale onarıldı!');
          draw();
        }
      },
      onToggleAutoDevelop: () => {
        engine.toggleAutoDevelopCities();
        draw();
      },
      onBuild: (cityId, buildingId) => {
        engine.startConstruction(cityId, buildingId);
        draw();
      },
      onDemolish: (cityId, buildingId) => {
        if (engine.demolishBuilding(cityId, buildingId)) {
          showToast('🔨 Bina kaldırıldı (%25 iade)');
          draw();
        }
      },
      onUpgradeCity: (cityId) => {
        if (engine.upgradeCity(cityId)) {
          showToast('🏛 Şehir seviyesi yükseltildi!');
          draw();
        }
      },
      onCloseCity: () => { selectedCityId = null; menuOpen = false; recomputeSelection(); draw(); },
      onCycleCity: (dir) => {
        const myCities = Object.values(engine.state.cities).filter(
          (c) => c.nationId === engine.state.playerNationId
        );
        if (myCities.length === 0) return;
        const idx = myCities.findIndex((c) => c.id === selectedCityId);
        const nextIdx = (idx + dir + myCities.length) % myCities.length;
        const nextCity = myCities[nextIdx];
        selectedCityId = nextCity.id;
        selectedUnitId = null;
        menuOpen = false;
        camera.centerOn(nextCity.coord);
        recomputeSelection();
        draw();
      },
      onToggleTechModal: () => {
        techModalOpen = !techModalOpen;
        if (techModalOpen) {
          diplomacyModalOpen = false;
          pauseOpen = false;
        }
        draw();
      },
      onSetTechTab: (tab) => {
        techTab = tab;
        draw();
      },
      onResearchTech: (techId) => {
        if (engine.researchTech(techId)) {
          showToast('📘 Araştırma başlatıldı!');
          recomputeSelection();
          draw();
        }
      },
      onToggleDiplomacyModal: () => {
        diplomacyModalOpen = !diplomacyModalOpen;
        if (diplomacyModalOpen) {
          techModalOpen = false;
          pauseOpen = false;
        }
        selectedPeaceDemands = new Set();
        draw();
      },
      onSetDiplomacyTab: (tab) => {
        diplomacyTab = tab;
        draw();
      },
      onSelectDiplomacyTarget: (nationId) => {
        diplomacyTargetId = nationId;
        selectedPeaceDemands = new Set();
        draw();
      },
      onTogglePeaceDemand: (demandId) => {
        if (selectedPeaceDemands.has(demandId)) selectedPeaceDemands.delete(demandId);
        else selectedPeaceDemands.add(demandId);
        draw();
      },
      onSignPeace: (targetId) => {
        if (engine.signPeace(targetId, [...selectedPeaceDemands])) {
          selectedPeaceDemands = new Set();
          recomputeSelection();
          draw();
        }
      },
      onAcceptCounterOffer: (targetId, demandIds) => {
        if (engine.signPeace(targetId, demandIds)) {
          selectedPeaceDemands = new Set();
          showToast('🕊 Karşı teklif kabul edilip mühürlendi!');
          recomputeSelection();
          draw();
        }
      },
      onDeclareWar: (targetId) => {
        engine.declareWar(targetId);
        recomputeSelection();
        draw();
      },
      onToggleTrade: (targetId) => {
        if (engine.toggleTradePact(targetId)) {
          showToast('🤝 Ticaret anlaşması güncellendi');
          draw();
        }
      },
      onSignNonAggression: (targetId) => {
        if (engine.signNonAggression(targetId)) {
          showToast('🛡 10 turluk Saldırmazlık Paktı imzalandı!');
          draw();
        }
      },
      onToggleMilitaryAccess: (targetId) => {
        if (engine.toggleMilitaryAccess(targetId)) {
          showToast('🚩 Askerî Geçiş Hakkı güncellendi!');
          recomputeSelection();
          draw();
        }
      },
      onToggleAlliance: (targetId) => {
        if (engine.toggleAlliance(targetId)) {
          showToast('⭐ İttifak durumu güncellendi!');
          recomputeSelection();
          draw();
        }
      },
      onToggleGuarantee: (targetId) => {
        if (engine.toggleGuarantee(targetId)) {
          showToast('🛡 Bağımsızlık garantisi güncellendi!');
          draw();
        }
      },
      onConveneCoalitionConference: () => {
        if (engine.conveneCoalitionConference()) {
          selectedPeaceDemands = new Set();
          showToast('🏛 Ortak Koalisyon Barış Konferansı imzalandı!');
          recomputeSelection();
          draw();
        }
      },
      onSendUltimatum: (targetId, demand) => {
        const res = engine.sendUltimatum(targetId, demand);
        if (res.ok) {
          showToast(res.yielded ? '⚡ Ültimatom kabul edildi — kansız zafer!' : '🔥 Ültimatom reddedildi — SAVAŞ BAŞLADI!');
          recomputeSelection();
          draw();
        }
      },
      onCallAlly: (allyId, enemyId) => {
        const res = engine.callAlly(allyId, enemyId);
        if (res.ok) {
          showToast(res.joined ? '📯 Müttefik savaşa katıldı!' : '📜 Müttefik çağrıyı reddetti.');
          draw();
        }
      },
      onSendEnvoy: (targetId) => {
        if (engine.sendEnvoy(targetId)) {
          showToast('✉ Diplomatik elçi gönderildi!');
          draw();
        }
      },
      onSendSubsidy: (targetId) => {
        if (engine.sendSubsidy(targetId)) {
          showToast('💰 100 Altın sübvansiyon gönderildi!');
          draw();
        }
      },
      onActivateHomelandDefense: () => {
        engine.triggerHomelandDefense();
        draw();
      },
      onResolveEvent: (choiceId) => {
        engine.resolveEvent(choiceId);
        recomputeSelection();
        draw();
      },
      onNegotiate: () => {
        const offer=engine.state.pendingOffer;
        if(offer?.kind!=='peace') return;
        diplomacyModalOpen=true; diplomacyTab='embassy'; diplomacyTargetId=offer.fromNationId;
        selectedPeaceDemands=new Set(offer.peaceWinnerId===offer.fromNationId?[]:offer.demandIds??[]);
        engine.state.pendingOffer=null;
        draw();
      },
      onRespondOffer: (accept) => {
        if (engine.respondToOffer(accept)) {
          showToast(accept ? '📜 Diplomatik teklif kabul edildi!' : '✖ Teklif reddedildi.');
        }else{
          showToast('Teklif artık geçerli değil.');
        }
        recomputeSelection();
        draw();
      },
      onSetCityTab: (tab) => {
        cityTab = tab;
        draw();
      },
      onToggleLog: () => {
        logCollapsed = !logCollapsed;
        draw();
      },
      onCloseMenu: () => {
        menuOpen = false;
        draw();
      },
    }
  );

  renderMenus(
    engine.state,
    {
      screen: menuScreen,
      selectedScenario,selectedEra,
      selectedNation,
      selectedDifficulty,
      pauseOpen,
      guideOpen,
      showHexGrid,
      saveMeta: readSaveMeta(),
      onlineRoom: mp.room,
      onlineOpenRooms,
      onlineSavedSession: loadSavedOnlineSession(),
      onlinePlayerName,
      onlineJoinCode,
      onlineStatusMsg,
    },
    {
      onGoSetup: () => {
        menuScreen = 'setup';
        draw();
      },
      onGoOnline: () => {
        menuScreen = 'online';
        onlineStatusMsg = '';
        void mp.listOpenRooms().then((rooms) => {
          onlineOpenRooms = rooms;
          draw();
        });
        draw();
      },
      onGoHome: () => {
        menuScreen = 'home';
        draw();
      },
      onOnlineCreateRoom: (playerName) => {
        onlinePlayerName = playerName;
        onlineStatusMsg = 'Oda oluşturuluyor...';
        draw();
        void mp.createRoom(playerName, selectedScenario, selectedDifficulty, selectedEra).then((res) => {
          if (!res.ok) onlineStatusMsg = `⚠ ${res.error}`;
          draw();
        });
      },
      onOnlineJoinRoom: (code, playerName) => {
        onlinePlayerName = playerName;
        onlineJoinCode = code.toUpperCase();
        onlineStatusMsg = 'Odaya bağlanılıyor...';
        draw();
        void mp.joinRoom(code, playerName).then((res) => {
          if (!res.ok) onlineStatusMsg = `⚠ ${res.error}`;
          draw();
        });
      },
      onOnlineReconnect: () => {
        const saved = loadSavedOnlineSession();
        if (!saved) return;
        onlineStatusMsg = `${saved.code} odasına yeniden bağlanılıyor...`;
        draw();
        void mp.joinRoom(saved.code, saved.playerName, saved.token).then((res) => {
          if (!res.ok) onlineStatusMsg = `⚠ ${res.error}`;
          draw();
        });
      },
      onOnlineRefreshRooms: () => {
        void mp.listOpenRooms().then((rooms) => {
          onlineOpenRooms = rooms;
          draw();
        });
      },
      onOnlineSelectNation: (nationId) => {
        void mp.selectNation(nationId).then((res) => {
          if (!res.ok && res.error) onlineStatusMsg = `⚠ ${res.error}`;
          draw();
        });
      },
      onOnlineStartGame: () => {
        onlineStatusMsg = 'Sefer başlatılıyor...';
        draw();
        void mp.startGame().then((res) => {
          if (!res.ok && res.error) onlineStatusMsg = `⚠ ${res.error}`;
          draw();
        });
      },
      onOnlineLeaveRoom: () => {
        mp.disconnect(true);
        onlineCameraCentered = false;
        onlineStatusMsg = '';
        void mp.listOpenRooms().then((rooms) => {
          onlineOpenRooms = rooms;
          draw();
        });
        draw();
      },
      onOnlineSendChat: (text) => {
        void mp.sendChat(text);
      },
      onOnlineCopyInvite: (code) => {
        const url = `${window.location.origin}/?room=${code}`;
        void navigator.clipboard?.writeText(url);
        showToast(`🔗 Davet linki kopyalandı: ${url}`);
      },
      onPickEra:e=>{selectedEra=e;draw();},
      onPickScenario: (sc) => {
        selectedScenario = sc;
        if (sc === 'rhine_1806' && selectedNation !== 'prussia' && selectedNation !== 'france') {
          selectedNation = 'prussia';
        }
        draw();
      },
      onPickNation: (nation) => {
        selectedNation = nation;
        draw();
      },
      onPickDifficulty: (diff) => {
        selectedDifficulty = diff;
        draw();
      },
      onStartCampaign: () => {
        engine = new GameEngine(createSelectedScenario());
        clearTransientUI();
        menuScreen = 'none';
        pauseOpen = false;
        camera.zoom = selectedScenario === 'grand_europe' ? 0.88 : 1;
        centerCameraOnPlayerCapital();
        showToast(`⚔ ${NATIONS[selectedNation].name} seferi başladı!`);
        draw();
      },
      onContinueSave: () => {
        loadGameFromStorage();
      },
      onResumeGame: () => {
        pauseOpen = false;
        draw();
      },
      onSaveGame: () => {
        saveGameToStorage();
        draw();
      },
      onLoadGame: () => {
        loadGameFromStorage();
      },
      onToggleHexGrid: () => {
        showHexGrid = !showHexGrid;
        draw();
      },
      onToggleGuide: () => {
        guideOpen = !guideOpen;
        draw();
      },
      onRestartCampaign: () => {
        engine = new GameEngine(createSelectedScenario());
        clearTransientUI();
        pauseOpen = false;
        camera.zoom = selectedScenario === 'grand_europe' ? 0.88 : 1;
        centerCameraOnPlayerCapital();
        showToast('↺ Sefer yeniden başlatıldı.');
        draw();
      },
      onReturnToMainMenu: () => {
        if (mp.isActive()) {
          mp.disconnect(false);
          onlineCameraCentered = false;
        }
        pauseOpen = false;
        guideOpen = false;
        techModalOpen = false;
        diplomacyModalOpen = false;
        menuScreen = 'home';
        draw();
      },
    }
  );
  renderOnlineOverlay();
  showResearchCompletion();
}

// Kamera butonları & minimap tıklama
document.getElementById('cam-in')?.addEventListener('click', () => {
  camera.zoom = Math.min(1.9, camera.zoom * 1.15);
  draw();
});
document.getElementById('cam-out')?.addEventListener('click', () => {
  camera.zoom = Math.max(0.14, camera.zoom * 0.82);
  draw();
});
document.getElementById('cam-center')?.addEventListener('click', () => {
  camera.zoom = selectedScenario === 'grand_europe' ? 0.88 : 1;
  centerCameraOnPlayerCapital();
  draw();
});

miniCanvas.addEventListener('mousedown', (e) => {
  if (isModalBlocking()) return;
  const rect = miniCanvas.getBoundingClientRect();
  const rx = (e.clientX - rect.left) / rect.width;
  const ry = (e.clientY - rect.top) / rect.height;
  const col = Math.max(0, Math.min(engine.state.cols - 1, Math.floor(rx * engine.state.cols)));
  const row = Math.max(0, Math.min(engine.state.rows - 1, Math.floor(ry * engine.state.rows)));
  camera.centerOn(offsetToAxial(col, row));
  draw();
});

// Klavye kısayolları
window.addEventListener('keydown', (e) => {
  if(councilOpen())return;
  if (advancing && !['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','=','-'].includes(e.key)) { e.preventDefault(); return; }
  if (e.key === 'Escape') {
    if(choosingMarch){choosingMarch=false;draw();return;}
    if (guideOpen) {
      guideOpen = false;
    } else if (techModalOpen || diplomacyModalOpen) {
      techModalOpen = false;
      diplomacyModalOpen = false;
    } else if (barrageUnitId) {
      barrageUnitId = null;
    } else if (selectedUnitId || selectedCityId || selectedFacilityId || selectedEmptyHex || menuOpen) {
      selectedUnitId = null;
      selectedCityId = null;
      selectedFacilityId = null;
      selectedEmptyHex = null;
      menuOpen = false;
      recomputeSelection();
    } else if (menuScreen === 'none') {
      pauseOpen = !pauseOpen;
    }
    draw();
    return;
  }
  if (isModalBlocking()) return;

  const panStep = 45 / camera.zoom;
  if (e.key === 'w' || e.key === 'ArrowUp') {
    camera.y -= panStep;
    draw();
  } else if (e.key === 's' || e.key === 'ArrowDown') {
    camera.y += panStep;
    draw();
  } else if (e.key === 'a' || e.key === 'ArrowLeft') {
    camera.x -= panStep;
    draw();
  } else if (e.key === 'd' || e.key === 'ArrowRight') {
    camera.x += panStep;
    draw();
  } else if (e.key === '+' || e.key === '=') {
    camera.zoom = Math.min(1.9, camera.zoom * 1.1);
    draw();
  } else if (e.key === '-') {
    camera.zoom = Math.max(0.14, camera.zoom * 0.85);
    draw();
  } else if (e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) void advancePlayerTurn();
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (isModalBlocking() || actionLocked) return;
  isDragging = true;
  dragMoved = false;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
});

canvas.addEventListener('touchstart', (e) => {
  if (isModalBlocking() || actionLocked || e.touches.length !== 1) return;
  isDragging = true;
  dragMoved = false;
  lastMouseX = e.touches[0].clientX;
  lastMouseY = e.touches[0].clientY;
}, { passive: true });

canvas.addEventListener('touchmove', (e) => {
  if (!isDragging || e.touches.length !== 1) return;
  const dx = e.touches[0].clientX - lastMouseX;
  const dy = e.touches[0].clientY - lastMouseY;
  if (Math.hypot(dx, dy) > 5) dragMoved = true;
  if (dragMoved) {
    camera.x -= dx / camera.zoom;
    camera.y -= dy / camera.zoom;
    lastMouseX = e.touches[0].clientX;
    lastMouseY = e.touches[0].clientY;
    draw();
  }
}, { passive: true });

canvas.addEventListener('touchend', () => {
  isDragging = false;
}, { passive: true });

window.addEventListener('mousemove', (e) => {
  if ((!isDragging && e.target!==canvas) || isModalBlocking() || councilOpen()) return;
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;

  if (isDragging) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    if (Math.abs(dx) + Math.abs(dy) > 10) dragMoved = true;
    if (dragMoved) {
      camera.x -= dx / camera.zoom;
      camera.y -= dy / camera.zoom;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      draw();
    }
    return;
  }

  const hex = camera.screenToHex(sx, sy, canvas.width, canvas.height);
  if (!hoveredHex || hoveredHex.q !== hex.q || hoveredHex.r !== hex.r) {
    hoveredHex = engine.state.tiles[hexKey(hex)] ? hex : null;
    combatPreview = null;
    if (selectedUnitId && hoveredHex) {
      const attacker = engine.state.units[selectedUnitId];
      const targetUnit = getUnitAt(engine.state, hoveredHex);
      if (attacker && targetUnit && attackableUnitIds.has(targetUnit.id)) {
        combatPreview = previewCombat(engine.state, attacker, targetUnit);
      }
    }
    draw();
  }
});

window.addEventListener('mouseup', (e) => {
  if (!isDragging) return;
  isDragging = false;
  if (advancing || actionLocked || dragMoved || isModalBlocking()) return;

  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  if (sx < 0 || sy < 0 || sx > rect.width || sy > rect.height) return;

  const clickedHex = camera.screenToHex(sx, sy, canvas.width, canvas.height);
  const key = hexKey(clickedHex);
  const tile = engine.state.tiles[key];
  if (!tile) return;

  const clickedUnit = getUnitAt(engine.state, clickedHex);
  const clickedFac = getFacilityAt(engine.state, clickedHex);

  if(choosingMarch && selectedUnitId){
    const prev=engine.state.logs[0];
    const sent=engine.setAutoMarch(selectedUnitId,clickedHex);
    enqueueVisualEvents(engine.drainVisualEvents(),0);
    recomputeSelection();draw();
    const msg=engine.state.logs[0];
    showToast(msg!==prev && /^[⚠⚑]/.test(msg)?msg:sent?'🧭 Yürüyüş başladı.':'Hedefe gidilemiyor. Boş bir kare ve uygun yürüyüş düzeni seç.');
    return;
  }
  // Ağır Bombardıman hedef modu aktifse
  if (barrageUnitId) {
    const fired = engine.useArtilleryBarrage(barrageUnitId, clickedHex);
    barrageUnitId = null;
    if (fired) {
      enqueueVisualEvents(engine.drainVisualEvents(), 0);
      showToast('💥 AĞIR BOMBARDIMAN ATEŞLENDİ!');
      recomputeSelection();
      draw();
      return;
    }
    draw();
    return;
  }

  if (selectedUnitId && engine.state.units[selectedUnitId]?.nationId === engine.state.playerNationId) {
    if (clickedUnit && attackableUnitIds.has(clickedUnit.id)) {
      onboardingUnitMoved = true;
      engine.attackUnit(selectedUnitId, clickedUnit.id);
      enqueueVisualEvents(engine.drainVisualEvents(), 0);
      recomputeSelection();
      draw();
      return;
    }
    if (!clickedUnit && tile.cityId && attackableUnitIds.has(`city:${tile.cityId}`)) {
      onboardingUnitMoved = true;
      engine.attackCity(selectedUnitId, tile.cityId);
      enqueueVisualEvents(engine.drainVisualEvents(), 0);
      recomputeSelection();
      draw();
      return;
    }
    if (!clickedUnit && reachableHexes.has(key)) {
      if(previewMarch(engine,selectedUnitId,clickedHex,()=>{
        onboardingUnitMoved = true;
        enqueueVisualEvents(engine.drainVisualEvents(),0);recomputeSelection();draw();
      }))return;
      onboardingUnitMoved = true;
      engine.moveUnit(selectedUnitId, clickedHex);
      enqueueVisualEvents(engine.drainVisualEvents(), 0);
      menuOpen = true;
      recomputeSelection();
      draw();
      return;
    }
  }

  if (clickedUnit) {
    selectedUnitId = clickedUnit.id;
    selectedCityId = null;
    selectedFacilityId = null;
    selectedEmptyHex = null;
    menuOpen = true;
  } else if (clickedFac) {
    selectedFacilityId = clickedFac.id;
    selectedUnitId = null;
    selectedCityId = null;
    selectedEmptyHex = null;
    menuOpen = false;
  } else if (tile.cityId) {
    selectedCityId = tile.cityId;
    selectedUnitId = null;
    selectedFacilityId = null;
    selectedEmptyHex = null;
    menuOpen = true;
  } else if (
    (tile.redoubt || tile.ownerNationId === engine.state.playerNationId) &&
    tile.terrain !== 'water' &&
    tile.terrain !== 'mountain'
  ) {
    selectedEmptyHex = clickedHex;
    selectedUnitId = null;
    selectedCityId = null;
    selectedFacilityId = null;
    menuOpen = true;
  } else {
    selectedUnitId = null;
    selectedCityId = null;
    selectedFacilityId = null;
    selectedEmptyHex = null;
    menuOpen = false;
  }

  recomputeSelection();
  draw();
});

canvas.addEventListener(
  'wheel',
  (e) => {
    if (isModalBlocking()) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.88;
    camera.zoom = Math.max(0.14, Math.min(1.9, camera.zoom * factor));
    draw();
  },
  { passive: false }
);

window.addEventListener('resize', resizeCanvas);
setMapSpritesLoadedCallback(() => draw());
resizeCanvas();
