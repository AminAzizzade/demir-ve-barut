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
  CaptureRipple,
  CombatProjectile,
  FloatingEffect,
  renderGame,
  renderMinimap,
  SmokePuff,
  UnitAttackEffect,
  UnitHitEffect,
  UnitMotionOverride,
} from './renderer/mapRenderer.js';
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

interface MarchAnimation {
  unitId: string;
  pathCoords: HexCoord[];
  waypoints: Array<{ x: number; y: number }>;
  stepChanges: Map<string, StepOwnerChange>;
  revealedKeys: Set<string>;
  startTime: number;
  msPerSegment: number;
  isCavalry: boolean;
  lastDustAt: number;
}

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

interface AttackLunge {
  unitId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startTime: number;
  durationMs: number;
}

let activeMarches: MarchAnimation[] = [];
let activeLunges: AttackLunge[] = [];
let effects: FloatingEffect[] = [];
let smokePuffs: SmokePuff[] = [];
let projectiles: CombatProjectile[] = [];
let hitEffects: UnitHitEffect[] = [];
let attackEffects: UnitAttackEffect[] = [];
let captureRipples: CaptureRipple[] = [];
let animFrameId: number | null = null;
let lastIdleRenderAt = 0;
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
  activeMarches = [];
  effects = [];
  smokePuffs = [];
  captureRipples = [];
  recomputeSelection();
}

function spawnGunpowderSmoke(from: HexCoord, to: HexCoord): void {
  const now = performance.now();
  const pf = axialToPixel(from, camera.hexSize);
  const pt = axialToPixel(to, camera.hexSize);
  const dx = pt.x - pf.x;
  const dy = pt.y - pf.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;

  smokePuffs.push({
    worldX: pf.x + ux * 16,
    worldY: pf.y + uy * 16,
    vx: ux * 14,
    vy: uy * 14,
    radius: 8,
    color: '#fb923c',
    createdAt: now,
    durationMs: 220,
  });

  for (let i = 0; i < 4; i++) {
    smokePuffs.push({
      worldX: pf.x + ux * (14 + i * 5) + (Math.random() - 0.5) * 10,
      worldY: pf.y + uy * (14 + i * 5) + (Math.random() - 0.5) * 10,
      vx: ux * (18 + Math.random() * 14) + (Math.random() - 0.5) * 10,
      vy: uy * (18 + Math.random() * 14) - 8 - Math.random() * 8,
      radius: 6 + Math.random() * 5,
      color: '#e2e8f0',
      createdAt: now + i * 25,
      durationMs: 750 + Math.random() * 250,
    });
  }

  for (let i = 0; i < 3; i++) {
    smokePuffs.push({
      worldX: pt.x + (Math.random() - 0.5) * 14,
      worldY: pt.y + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 14,
      vy: -12 - Math.random() * 10,
      radius: 7 + Math.random() * 4,
      color: i === 0 ? '#f97316' : '#cbd5e1',
      createdAt: now + 90,
      durationMs: i === 0 ? 260 : 700,
    });
  }
}

function enqueueVisualEvents(events: VisualActionEvent[], staggerMs = 0): void {
  const baseNow = performance.now();
  let delay = 0;

  for (const ev of events) {
    if (ev.kind === 'move' && ev.path.length > 1) {
      const unit = engine.state.units[ev.unitId];
      const isCav = unit ? UNIT_TYPES[unit.typeId].unitClass === 'cavalry' : false;
      const waypoints = ev.path.map((c) => axialToPixel(c, camera.hexSize));
      const stepChanges = new Map<string, StepOwnerChange>();
      for (const sc of ev.stepChanges) {
        stepChanges.set(hexKey(sc.coord), sc);
      }
      activeMarches = activeMarches.filter((m) => m.unitId !== ev.unitId);
      activeMarches.push({
        unitId: ev.unitId,
        pathCoords: ev.path,
        waypoints,
        stepChanges,
        revealedKeys: new Set<string>(),
        startTime: baseNow + delay,
        msPerSegment: isCav ? 145 : 190,
        isCavalry: isCav,
        lastDustAt: 0,
      });
      delay += staggerMs;
    } else if (ev.kind === 'combat') {
      const fireAt = baseNow + delay;
      const pf = axialToPixel(ev.attackerCoord, camera.hexSize);
      const pt = axialToPixel(ev.defenderCoord, camera.hexSize);
      const atkUnit = getUnitAt(engine.state, ev.attackerCoord);
      const defUnit = getUnitAt(engine.state, ev.defenderCoord);
      const atkCls = atkUnit ? UNIT_TYPES[atkUnit.typeId]?.unitClass : 'infantry';
      const style: CombatProjectile['style'] =
        atkCls === 'artillery' ? 'cannonball' : atkCls === 'naval' ? 'naval' : 'musket';
      const projDur = style === 'musket' ? 200 : 340;
      const atkFacing: 1 | -1 = pt.x >= pf.x ? 1 : -1;
      const atkAnimDur =
        atkCls === 'artillery' ? 680 : atkCls === 'naval' ? 620 : atkCls === 'cavalry' ? 540 : 520;
      if (atkUnit) {
        attackEffects.push({
          unitId: atkUnit.id,
          facing: atkFacing,
          createdAt: fireAt,
          durationMs: atkAnimDur,
        });
      }

      if (atkCls === 'cavalry' && atkUnit) {
        activeLunges.push({
          unitId: atkUnit.id,
          fromX: pf.x,
          fromY: pf.y,
          toX: pt.x,
          toY: pt.y,
          startTime: fireAt,
          durationMs: 280,
        });
      } else {
        projectiles.push({
          fromX: pf.x,
          fromY: pf.y,
          toX: pt.x,
          toY: pt.y,
          style,
          createdAt: fireAt,
          durationMs: projDur,
        });
      }
      if (defUnit) {
        hitEffects.push({
          unitId: defUnit.id,
          createdAt: fireAt + Math.round(projDur * 0.65),
          durationMs: 280,
        });
      }
      spawnGunpowderSmoke(ev.attackerCoord, ev.defenderCoord);
      effects.push({
        coord: { ...ev.defenderCoord },
        text: `-${ev.damage} HP`,
        color: '#ff4d4d',
        createdAt: fireAt + 90,
        durationMs: 1450,
      });
      if (ev.counterDamage > 0) {
        const defCls = defUnit ? UNIT_TYPES[defUnit.typeId]?.unitClass : 'infantry';
        const cStyle: CombatProjectile['style'] =
          defCls === 'artillery' ? 'cannonball' : defCls === 'naval' ? 'naval' : 'musket';
        projectiles.push({
          fromX: pt.x,
          fromY: pt.y,
          toX: pf.x,
          toY: pf.y,
          style: cStyle,
          createdAt: fireAt + 150,
          durationMs: cStyle === 'musket' ? 200 : 320,
        });
        if (defUnit) {
          attackEffects.push({
            unitId: defUnit.id,
            facing: pf.x >= pt.x ? 1 : -1,
            createdAt: fireAt + 140,
            durationMs: defCls === 'artillery' ? 640 : 500,
          });
        }
        if (atkUnit) {
          hitEffects.push({
            unitId: atkUnit.id,
            createdAt: fireAt + 260,
            durationMs: 260,
          });
        }
        spawnGunpowderSmoke(ev.defenderCoord, ev.attackerCoord);
        effects.push({
          coord: { ...ev.attackerCoord },
          text: `⚔ Karşı Ateş -${ev.counterDamage} HP`,
          color: '#facc15',
          createdAt: fireAt + 180,
          durationMs: 1600,
          offsetY: -14,
        });
      }
      delay += staggerMs;
    } else if (ev.kind === 'banner') {
      showToast(ev.text);
    } else if (ev.kind === 'era_up') {
      showToast(`🌟 YENİ ÇAĞ: ${ERA_NAMES[ev.era] ?? `Çağ ${ev.era}`}!`);
    }

  }

  if (activeMarches.length > 0 || effects.length > 0 || smokePuffs.length > 0) {
    startAnimationLoop();
  }
}

function computeUnitMotions(now: number): {
  motions: Map<string, UnitMotionOverride>;
  tileOwnerOverrides: Map<string, string | null>;
} {
  const motions = new Map<string, UnitMotionOverride>();
  const tileOwnerOverrides = new Map<string, string | null>();
  const remaining: MarchAnimation[] = [];

  for (const m of activeMarches) {
    const segCount = m.waypoints.length - 1;
    const totalMs = segCount * m.msPerSegment;
    const elapsed = now - m.startTime;

    if (elapsed < 0) {
      const p0 = m.waypoints[0];
      const p1 = m.waypoints[1];
      motions.set(m.unitId, {
        worldX: p0.x,
        worldY: p0.y,
        facing: p1.x >= p0.x ? 1 : -1,
        bob: 0,
      });
      for (const [k, sc] of m.stepChanges.entries()) {
        tileOwnerOverrides.set(k, sc.prevOwner);
      }
      remaining.push(m);
      continue;
    }

    if (elapsed >= totalMs) {
      for (const [k, sc] of m.stepChanges.entries()) {
        if (!m.revealedKeys.has(k)) {
          m.revealedKeys.add(k);
          captureRipples.push({
            coord: { ...sc.coord },
            color: NATIONS[sc.newOwner]?.color ?? '#facc15',
            createdAt: now,
            durationMs: 420,
          });
        }
      }
      continue;
    }

    const exactSeg = elapsed / m.msPerSegment;
    const segIdx = Math.min(segCount - 1, Math.floor(exactSeg));
    const localT = exactSeg - segIdx;
    const a = m.waypoints[segIdx];
    const b = m.waypoints[segIdx + 1];

    const reachedIndex = segIdx + (localT >= 0.45 ? 1 : 0);
    for (let i = 1; i < m.pathCoords.length; i++) {
      const k = hexKey(m.pathCoords[i]);
      const sc = m.stepChanges.get(k);
      if (!sc) continue;
      if (i > reachedIndex) {
        tileOwnerOverrides.set(k, sc.prevOwner);
      } else if (!m.revealedKeys.has(k)) {
        m.revealedKeys.add(k);
        captureRipples.push({
          coord: { ...sc.coord },
          color: NATIONS[sc.newOwner]?.color ?? '#facc15',
          createdAt: now,
          durationMs: 420,
        });
      }
    }

    const worldX = a.x + (b.x - a.x) * localT;
    const worldY = a.y + (b.y - a.y) * localT;
    const facing: 1 | -1 = b.x - a.x >= 0 ? 1 : -1;
    const unitObj = engine.state.units[m.unitId];
    const isNavalMove = Boolean(unitObj && (UNIT_TYPES[unitObj.typeId]?.unitClass === 'naval' || unitObj.embarked));
    const bobFreq = m.isCavalry ? 3 : isNavalMove ? 1 : 2;
    const bobAmp = m.isCavalry ? 5.2 : isNavalMove ? 2.2 : 3.0;
    const bob = Math.abs(Math.sin(localT * Math.PI * bobFreq)) * bobAmp;
    const tilt = m.isCavalry
      ? facing * 0.11
      : isNavalMove
        ? Math.sin(localT * Math.PI * 2) * 0.05
        : Math.sin(localT * Math.PI * bobFreq * 2) * 0.04;

    if (now - m.lastDustAt > (m.isCavalry ? 55 : 90)) {
      m.lastDustAt = now;
      smokePuffs.push({
        worldX: worldX + (Math.random() - 0.5) * 6,
        worldY: worldY + 10,
        vx: -facing * (6 + Math.random() * 6),
        vy: isNavalMove ? (Math.random() - 0.5) * 4 : -3 - Math.random() * 4,
        radius: m.isCavalry ? 4.2 : isNavalMove ? 3.8 : 3.0,
        color: isNavalMove ? '#e0f2fe' : '#d8ceb8',
        createdAt: now,
        durationMs: isNavalMove ? 520 : 420,
      });
    }

    const marchPhase = (segIdx + localT) * Math.PI * (m.isCavalry ? 3.2 : 2.6);
    motions.set(m.unitId, { worldX, worldY, facing, bob, tilt, isMarching: true, marchPhase });
    remaining.push(m);
  }

  activeMarches = remaining;

  // Süvari hücum / yakın dövüş hamlesi (ileri atılıp geri yaylanma)
  const remainingLunges: AttackLunge[] = [];
  for (const l of activeLunges) {
    const el = now - l.startTime;
    if (el < 0) {
      remainingLunges.push(l);
      continue;
    }
    if (el >= l.durationMs) continue;
    const t = el / l.durationMs;
    const push = Math.sin(t * Math.PI) * 0.34;
    const facing: 1 | -1 = l.toX >= l.fromX ? 1 : -1;
    motions.set(l.unitId, {
      worldX: l.fromX + (l.toX - l.fromX) * push,
      worldY: l.fromY + (l.toY - l.fromY) * push,
      facing,
      bob: Math.sin(t * Math.PI) * 6,
      tilt: facing * Math.sin(t * Math.PI) * 0.18,
    });
    remainingLunges.push(l);
  }
  activeLunges = remainingLunges;

  return { motions, tileOwnerOverrides };
}

function getHoverMovePath(): HexCoord[] | undefined {
  if (!selectedUnitId || !hoveredHex) return undefined;
  const node = reachableNodes.get(hexKey(hoveredHex));
  return node?.path;
}

function renderCanvasFrame(now: number): void {
  const { motions: unitMotions, tileOwnerOverrides } = computeUnitMotions(now);
  effects = effects.filter((e) => now - e.createdAt < e.durationMs);
  smokePuffs = smokePuffs.filter((s) => now - s.createdAt < s.durationMs);
  projectiles = projectiles.filter((p) => now - p.createdAt < p.durationMs);
  hitEffects = hitEffects.filter((h) => now - h.createdAt < h.durationMs);
  attackEffects = attackEffects.filter((a) => now - a.createdAt < a.durationMs);
  captureRipples = captureRipples.filter((r) => now - r.createdAt < r.durationMs);

  renderGame(ctx, canvas.width, canvas.height, engine.state, camera, {
    selectedUnitId,
    selectedCityId,
    selectedFacilityId,
    barrageUnitId,
    reachableHexes,
    attackableUnitIds,
    hoveredHex,
    marchRoute, hoverMovePath: getHoverMovePath(),
    unitMotions,
    tileOwnerOverrides,
    captureRipples,
    effects,
    smokePuffs,
    projectiles,
    hitEffects,
    attackEffects,
    showHexGrid,
  });
  renderMinimap(miniCtx, miniCanvas.width, miniCanvas.height, engine.state, camera, canvas.width, canvas.height);
}

function startAnimationLoop(): void {
  if (animFrameId !== null) return;
  const tick = (): void => {
    const now = performance.now();
    const hasBusyAnim =
      activeMarches.length > 0 ||
      activeLunges.length > 0 ||
      effects.length > 0 ||
      smokePuffs.length > 0 ||
      projectiles.length > 0 ||
      hitEffects.length > 0 ||
      attackEffects.length > 0 ||
      captureRipples.length > 0;
    if (hasBusyAnim || now - lastIdleRenderAt >= 55) {
      lastIdleRenderAt = now;
      renderCanvasFrame(now);
    }
    animFrameId = requestAnimationFrame(tick);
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
  if (advancing || s.activeEvent || s.pendingOffer || s.pendingCrisis || s.winnerNationId) return;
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
    if(activeMarches.length){
      turnBanner.textContent='⏳ Birlikler yürüyüşlerini tamamlıyor…';
      turnBanner.hidden=false;
      const deadline=performance.now()+1400;
      while(activeMarches.length && performance.now()<deadline){
        await new Promise(resolve=>setTimeout(resolve,16));
      }
      // A throttled tab or long queue must not leave stale positions after unlock.
      if(activeMarches.length) activeMarches=[];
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
  renderCanvasFrame(performance.now());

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
    },
    {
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
  if (isModalBlocking()) return;
  isDragging = true;
  dragMoved = false;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
});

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
  if (advancing || dragMoved || isModalBlocking()) return;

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
startAnimationLoop();
