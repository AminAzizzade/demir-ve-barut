import {createQuickBattleScenario,createShortCampaignScenario} from './data/scenarios/v5Modes.js';
import {marchTarget} from './core/systems/armyMovement.js';
import {locationName,openCouncil,previewMarch,councilOpen,refreshCouncil} from './ui/council.js';
import { markOnlineCallHandled, onlineCall, ONLINE_ACTIONS } from './net/onlineActions.js';
import { escapeHtml } from './ui/html.js';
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
  groundIsScaled,
} from './renderer/mapRenderer.js';
import {
  ActionItem,
  AnimSpeed,
  cavalryChargeFrame,
  CombatParticle,
  createActionPlayer,
  getStrikeTiming,
  HEX_CENTER_SPACING,
  LocalMuzzleFlash,
  MARCH_MS_PER_HEX,
  marchDurationMs,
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
import { ZOOM_SETTLE_MS } from './renderer/spriteCache.js';
import { canStartResearch, CityTab, DiplomacyTab, HexMenuContext, renderHUD, TechViewTab } from './ui/hud.js';
import { guideStep, GuideStep } from './ui/guide.js';
import { endTurnBlock, idleUnits, showTurnRunning } from './ui/bottomBar.js';
import { openingTarget } from './ui/diplomacyView.js';
import { paintIcons } from './ui/icons.js';
import { renderPlayers } from './ui/players.js';
import { MainMenuScreen, NEXT_REINFORCE, REINFORCE_LABEL, renderMenus, SaveMeta, ScenarioId } from './ui/menus.js';
import { CombatPreview, Difficulty, GameState, HexCoord } from './core/types.js';
import { axialToPixel, hexKey, offsetToAxial } from './core/hex/coords.js';
import { findLongPath,getTerrainMoveCost,getReachablePaths, getUnitAt, ReachableNode } from './core/hex/pathfinding.js';
import { canUnitAttack, canUnitAttackCity, previewCombat } from './core/systems/combat.js';
import { getFacilityAt } from './core/systems/production.js';
import { ERA_NAMES, TECHNOLOGIES } from './data/technologies.js';
import { selectCompletedTech } from './ui/techView.js';
import { moveMark, TurnFact, TurnReport, TurnWatch } from './core/systems/turnReport.js';
import { OnlineMode,
  loadSavedOnlineSession,
  MultiplayerClient,
  OnlineRoomSnapshot,
  OpenRoomSummary,
} from './net/multiplayer.js';

const SAVE_STORAGE_KEY = 'demir_ve_barut_save_v1';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
// Haritanın CSS piksel boyu. Dokunmatik ekranda tuval daha sık pikselle çizilir, yoksa harita bulanık kalır.
let viewW = 1;
let viewH = 1;
const touchScreen = window.matchMedia('(pointer: coarse)').matches;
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
const ONLINE_PROXY_ACTIONS: ReadonlySet<string> = new Set(ONLINE_ACTIONS);

let onlineOpenRooms: OpenRoomSummary[] = [];
let onlinePlayerName = loadSavedOnlineSession()?.playerName || 'Komutan';
let onlineJoinCode = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase() || '';
let onlineStatusMsg = '';
let onlineMode: OnlineMode = 'turn';
let onlineTurnLimit = 180;
let onlineChatOpen = false;
let onlineActionBusy = false;
/** Turu bitirdim, sunucunun yanıtı bekleniyor */
let endTurnSent = false;
let onlineCameraCentered = false;
let lastOnlineVersion = 0;
let lastOnlineCode = '';
let quickBusy = false;
const ONLINE_ROUND_ANIMATION_MS = 2800;

function wrapEngineForOnline(realEngine: GameEngine): GameEngine {
  return new Proxy(realEngine, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && ONLINE_PROXY_ACTIONS.has(prop) && mp.isPlaying()) {
        return (...args: unknown[]) => {
          if (!mp.isMyTurn() && mp.room?.mode === 'live') {
            showToast('✔ Turunu bitirdin, diğer komutanlar bekleniyor.');
            markOnlineCallHandled();
            return prop === 'attackUnit' || prop === 'attackCity' ? null : false;
          }
          if (!mp.isMyTurn()) {
            const curName = NATIONS[target.state.activeNationId]?.name ?? target.state.activeNationId;
            showToast(`⏳ Şu an sıra ${curName} devletinde.`);
            markOnlineCallHandled();
            return prop === 'attackUnit' || prop === 'attackCity' ? null : false;
          }
          markOnlineCallHandled();
          if (onlineActionBusy) return prop === 'attackUnit' || prop === 'attackCity' ? null : false;
          onlineActionBusy = true;
          endTurnSent = prop === 'endTurn';
          void mp.sendAction(prop, args).then((res) => {
            onlineActionBusy = endTurnSent = false;
            if (!res.ok && res.error) showToast(`⚠ ${res.error}`);
            else if (res.result === 'sent' || (res.result as { sent?: boolean } | null)?.sent) showToast('✉ Teklif gönderildi. Karşı oyuncu kendi turunda yanıtlayacak.');
            else if (res.result === false || res.result === null) showToast('Bu işlem için koşullar sağlanmadı.');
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

function applyOnlineState(
  room: OnlineRoomSnapshot,
  serverState: GameState,
  visualEvents: VisualActionEvent[],
  actorNationId: string | null
): void {
  if (room.code !== lastOnlineCode) {
    lastOnlineCode = room.code;
    lastOnlineVersion = 0;
    onlineCameraCentered = false;
  }
  const wasInLobby = menuScreen === 'online' || !onlineCameraCentered;
  const live = room.mode === 'live';
  const turnPassed =
    engine.state.turn !== serverState.turn || (!live && engine.state.activeNationId !== serverState.activeNationId);
  // Canlı modda başkasının hamlesi benim ekranımı kilitlememeli: birlikler yeni yerinde çizilir, bana saldırı bildirilir
  const othersMove = live && actorNationId !== null && actorNationId !== room.myNationId;
  const attackOnMe = othersMove && visualEvents.find(
    (e) => e.kind === 'combat' && engine.state.units[e.defenderId]?.nationId === room.myNationId
  );
  const realEngine = new GameEngine(serverState, true);
  engine = wrapEngineForOnline(realEngine);
  // Benim komutumun sonucu haber değildir, geri kalan her değişiklik tur özetine girer
  if (actorNationId !== null && actorNationId === room.myNationId && !turnPassed) turnWatch.touch(serverState);
  else turnWatch.pass(serverState, visualEvents);
  if (turnPassed && (live || serverState.activeNationId === room.myNationId)) openTurnReport();
  if (!othersMove) refreshCouncil(engine); // Başkasının hamlesi, Divan'da yazılanı silmesin
  if (attackOnMe) showToast(`⚔ ${NATIONS[actorNationId!]?.name ?? ''} birliğine saldırdı!`);
  if (room.version > lastOnlineVersion) {
    lastOnlineVersion = room.version;
    if (visualEvents.length > 0 && !othersMove) {
      enqueueVisualEvents(visualEvents, 90);
      // Bütün ülkelerin hamleleri tek pakette gelir. Sıradaki oyuncu dakikalarca animasyon beklemesin.
      if (turnPassed) window.setTimeout(() => actionPlayer.skip(), ONLINE_ROUND_ANIMATION_MS);
    }
  }
  if (room.status === 'playing' || room.status === 'finished') {
    menuScreen = 'none';
    if (wasInLobby) {
      clearTransientUI();
      camera.zoom = room.scenario === 'grand_europe' ? 0.88 : 1;
      centerCameraOnPlayerCapital();
      onlineCameraCentered = true;
      showToast(`${room.quick ? '⚡ Maça girdin' : '🌐 Online sefer başladı'}! Ülken: ${NATIONS[room.myNationId ?? '']?.name ?? ''}`);
    }
  }
  recomputeSelection();
  draw();
}

const mp = new MultiplayerClient({
  onRoom: (_room) => {
    onlineStatusMsg = '';
    draw();
  },
  onState: (room, state, visualEvents, actorNationId) => {
    onlineStatusMsg = '';
    applyOnlineState(room, state, visualEvents, actorNationId);
  },
  onChat: (msg, _room) => {
    if (menuScreen === 'none' && !onlineChatOpen && msg.sender !== mp.room?.myName) {
      showToast(`💬 ${msg.sender}: ${msg.text}`);
    }
    draw();
  },
  onRoomLost: () => {
    clearTransientUI();
    menuScreen = 'home';
    onlineStatusMsg = '⚠ Bu maç artık açık değil. Yeni bir maça girebilirsin.';
    draw();
  },
  onReplaced: () => {
    clearTransientUI();
    menuScreen = 'home';
    onlineStatusMsg = '⚠ Oyun başka sekmelerde açık, bu sekme maçtan çıktı.';
    draw();
  },
  onConnectionChange: (conn) => {
    if (mp.isActive()) {
      onlineStatusMsg = conn ? '' : '⚠ Bağlantı koptu, otomatik yeniden bağlanılıyor...';
      draw();
    }
  },
});

function onlineClockText(): string {
  if (!mp.roundEndsAt) return mp.room?.mode === 'live' ? '⏸' : '';
  const sec = Math.max(0, Math.ceil((mp.roundEndsAt - Date.now()) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
window.setInterval(() => {
  const el = document.getElementById('online-clock');
  if (!el) return;
  el.textContent = onlineClockText();
  el.classList.toggle('urgent', Boolean(mp.roundEndsAt && mp.roundEndsAt - Date.now() < 10_000));
}, 250);

function renderOnlineOverlay(): void {
  const banner = document.getElementById('online-banner');
  const chatDock = document.getElementById('online-chat-dock');
  if (!banner || !chatDock) return;
  document.getElementById('online-lost')?.classList.toggle('hidden', !(mp.lost && mp.isPlaying() && menuScreen === 'none'));

  if (!mp.isPlaying() || !mp.room || menuScreen !== 'none') {
    banner.classList.add('hidden');
    chatDock.classList.add('hidden');
    renderPlayers(null, { onPick: showNation, onClose: () => undefined });
    return;
  }

  const room = mp.room;
  const activeName = room.activeNationId ? NATIONS[room.activeNationId]?.name ?? room.activeNationId : '—';
  const myName = room.myNationId ? NATIONS[room.myNationId]?.name ?? room.myNationId : '—';
  const fighting = room.players.filter((p) => p.connected);
  const away = room.players.some((p) => p.nationId === room.activeNationId && !p.connected);
  const turnText = room.mode === 'live'
    ? `${room.isMyTurn ? '🟢 OYNA' : room.players.some((p) => p.isMe && p.bot) ? '☠ DEVLETİN YIKILDI' : '✔ HAZIR'} · Tur ${engine.state.turn}${engine.state.maxTurns ? `/${engine.state.maxTurns}` : ''} · Hazır ${fighting.filter((p) => p.ready).length}/${fighting.length}`
    : room.isMyTurn
    ? `🟢 SIRA SENDE (${myName})`
    : `⏳ Sıra: ${activeName}${room.activePlayerName ? ` (${escapeHtml(room.activePlayerName)}${away ? ', bağlantısı koptu' : ''})` : ' (AI)'}`;

  banner.className = `online-banner ${room.isMyTurn ? 'my-turn' : 'wait-turn'}`;
  banner.innerHTML = `
    <span>${turnText}</span>
    <span class="dot-sep" style="color:#94a3b8">•</span>
    <span class="room-code" style="color:#facc15">Oda ${room.code}</span>
    <button id="btn-players" class="btn small secondary" title="Oyuncular" aria-pressed="${playersVisible()}">👥 ${room.players.length}</button>
    <button id="btn-online-chat-toggle" class="btn small secondary" title="Sohbet">💬 <span class="lbl">Sohbet</span> (${room.chat.length})</button>
    <button id="btn-online-invite-in" class="btn small secondary" title="Davet">🔗 <span class="lbl">Davet</span></button>
  `;
  paintIcons(banner);
  renderPlayers(playersVisible() ? room : null, {
    onClose: () => {
      playersOpen = false;
      draw();
    },
    onPick: showNation,
  });
  document.getElementById('btn-players')?.addEventListener('click', () => {
    playersOpen = !playersVisible();
    if (playersOpen) {
      closeSidePanel();
      if (phoneLayout.matches) {
        logCollapsed = true;
        onlineChatOpen = false;
      }
    }
    draw();
  });
  document.getElementById('btn-online-chat-toggle')?.addEventListener('click', () => {
    onlineChatOpen = !onlineChatOpen;
    if (onlineChatOpen && phoneLayout.matches) {
      closeSidePanel();
      logCollapsed = true;
      playersOpen = false;
    }
    draw();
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
    // Canlı modda ekran sık yenilenir: yazılmakta olan mesaj kaybolmasın
    const typing = document.getElementById('ingame-chat-input') as HTMLInputElement | null;
    const draft = { text: typing?.value ?? '', focused: typing !== null && document.activeElement === typing };
    const msgs = room.chat
      .slice(-25)
      .map((m) => `<div class="online-chat-line"><strong>${escapeHtml(m.sender)}:</strong> ${escapeHtml(m.text)}</div>`)
      .join('');
    chatDock.innerHTML = `
      <div class="menu-header"><span>Oda Sohbeti (${room.code})</span><button id="btn-chat-close" class="close-x">✕</button></div>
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
        void mp.sendChat(txt).then((res) => {
          if (res.ok) return;
          showToast(`⚠ ${res.error}`);
          const box = document.getElementById('ingame-chat-input') as HTMLInputElement | null;
          if (box && !box.value) box.value = txt; // Gönderilemeyen mesaj kaybolmasın
        });
        inp.value = '';
      }
    });
    const chatInput = document.getElementById('ingame-chat-input') as HTMLInputElement;
    chatInput.value = draft.text;
    if (draft.focused) chatInput.focus();
    const box = document.getElementById('ingame-chat-box');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

/** Telefon düzeni, mobile.css ile aynı sınırlar */
const phoneLayout = window.matchMedia('(max-width: 820px), (max-height: 500px)');
let playersOpen = !phoneLayout.matches;

/** Oyuncu listesi, birlik paneliyle aynı yerde durur: panel açıkken gizlenir */
function playersVisible(): boolean {
  return playersOpen && !selectedUnitId && !selectedFacilityId && !(phoneLayout.matches && selectedEmptyHex);
}

function closeSidePanel(): void {
  selectedUnitId = selectedFacilityId = selectedCityId = null;
  selectedEmptyHex = null;
  barrageUnitId = null;
  menuOpen = false;
  recomputeSelection();
}

/** Haritayı bir ülkenin başkentine götürür */
function showNation(nationId: string): void {
  const own = Object.values(engine.state.cities).filter((c) => c.nationId === nationId);
  const city = own.find((c) => c.isCapital) ?? own[0];
  if (!city) {
    showToast(`${NATIONS[nationId]?.name ?? 'Bu ülke'} haritada kalmadı.`);
    return;
  }
  camera.centerOn(city.coord);
  if (phoneLayout.matches) playersOpen = false;
  draw();
}

/** Online maçta şu an neden oynayamadığım. Oynayabiliyorsam null. */
function turnWaitReason(): string | null {
  const room = mp.room;
  if (!room || !mp.isPlaying()) return null;
  if (endTurnSent) return 'Tur hesaplanıyor';
  if (room.isMyTurn) return null;
  if (room.players.some((p) => p.isMe && p.bot)) return 'Devletin yıkıldı';
  if (room.mode === 'live') return 'Hazırsın, rakipler bekleniyor';
  return `Sıra: ${NATIONS[room.activeNationId ?? '']?.name ?? 'rakipte'}`;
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
const turnWatch = new TurnWatch();
let turnReport: TurnReport | null = null;
/** Özet açıkken: açıldığı andaki durumum. Hamle yapınca değişir ve kutu kapanır. */
let reportMark: string | null = null;
/** Son çizimde oyuncudan bir cevap bekleniyordu: olay, teklif veya kriz */
let reportAsked = false;
const reportCompact = (): boolean => phoneLayout.matches || (mp.isPlaying() && mp.room?.mode === 'live');

/** Yeni turum başladı. Tek satırlık düzende anlatacak bir şey yoksa kutu çıkmaz. */
function openTurnReport(): void {
  turnReport = turnWatch.finish(engine.state);
  reportMark = turnReport.facts.length || !reportCompact() ? moveMark(engine.state) : null;
}

/** Özetteki satırın yeri: haritada kare, teknoloji veya diplomasi ekranı */
function openReportFact(f: TurnFact): void {
  const s = engine.state;
  if (f.kind === 'tech' || !f.coord) {
    closeSidePanel();
    if (f.kind === 'tech') {
      techTab = selectCompletedTech(TECHNOLOGIES[f.id]);
      techModalOpen = true;
    } else {
      diplomacyTargetId = f.id;
      diplomacyModalOpen = true;
    }
    draw();
    return;
  }
  const mine = s.units[f.id]?.nationId === s.playerNationId;
  selectedCityId = f.kind === 'building' && s.cities[f.id]?.nationId === s.playerNationId ? f.id : null;
  selectedUnitId = mine ? f.id : null;
  selectedFacilityId = selectedEmptyHex = barrageUnitId = null;
  menuOpen = choosingMarch = false;
  const coord = mine ? s.units[f.id].coord : f.coord;
  camera.centerOn(coord);
  keepAbovePanel(coord);
  recomputeSelection();
  draw();
}
/** "Bu tur beklesin" denen birlikler. Yalnızca bu ekranda tutulur, yeni turda sıfırlanır. */
const heldUnits = new Set<string>();
/** Ordu beklerken Turu Bitir'e bir kez basıldı */
let endWarned = false;
let orderTurn: number | null = null;

const GUIDE_DONE_KEY = 'dvb_onboarding_done';
let guideDismissed = (() => {
  try {
    return localStorage.getItem(GUIDE_DONE_KEY) === '1';
  } catch {
    return false;
  }
})();
let guideUnitMoved = false;
let guideCityWorked = false;
/** Rehberin başladığı tur. Sonraki tura geçilince "Turu bitir" adımı tamamdır. */
let guideStartTurn: number | null = null;
let guide: GuideStep | null = null;

function endGuide(): void {
  guideDismissed = true;
  try {
    localStorage.setItem(GUIDE_DONE_KEY, '1');
  } catch {}
}

/** Rehberin sıradaki adımını bulur. Beş adım da bitince rehber bir daha çıkmaz. */
function updateGuide(): void {
  guide = null;
  if (guideDismissed || menuScreen !== 'none') return;
  const s = engine.state;
  guideStartTurn ??= s.turn;
  guide = guideStep(
    s,
    { dismissed: false, unitMoved: guideUnitMoved, cityWorked: guideCityWorked, turnEnded: s.turn > guideStartTurn },
    { selectedUnitId, reachable: reachableHexes, techReady: canStartResearch(s), techOpen: techModalOpen, touch: touchScreen }
  );
  if (!guide && !s.winnerNationId) {
    endGuide();
    showToast('🧭 Rehber bitti. Hedefin sol üstte yazıyor, ayrıntılar ☰ menüsündeki Komuta Rehberi’nde.');
  }
}

const guideMarker = document.getElementById('guide-marker')!;
/** Rehberin gösterdiği kareyi parlatır. Harita her çizildiğinde yerini yeniden bulur. */
function placeGuideMarker(): void {
  const coord = selectedCityId || actionLocked ? null : guide?.coord;
  guideMarker.classList.toggle('hidden', !coord);
  if (!coord) return;
  const p = camera.hexToScreen(coord, viewW, viewH);
  guideMarker.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  guideMarker.style.setProperty('--size', `${Math.round(Math.max(40, 78 * camera.zoom))}px`);
}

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
      distance: number;
      dx: number;
      dy: number;
      unitClass: string;
      isLancer: boolean;
      isHeavy: boolean;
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
        if (!view.isNaval && view.unitClass !== 'infantry' && view.unitClass !== 'skirmisher') {
          emitParticle('dust', p.x - 12 * p.dx, p.y + 6 - 8 * p.dy, 1, -p.dx * 14, -10);
        }
      }

      activeUnitMotions.clear();
      activeUnitMotions.set(view.unitId, {
        worldX: p.x,
        worldY: p.y,
        facing,
        bob: 0,
        tilt: 0,
        isMarching: k < 1,
        marchPhase: travelPx / 16,
        stride: isCav ? travelPx / (1.05 * 28) : stride,
        travelPx,
        weight,
        dirX: p.dx,
        dirY: p.dy,
      });
      return;
    }

    if (view.kind === 'strike') {
      const j = sat((k - view.contact) / Math.max(0.001, 1 - view.contact));
      const facing: 1 | -1 = view.dx >= 0 ? 1 : -1;

      for (const ball of view.shots) {
        if (k >= ball.start && !ball.launched) {
          ball.launched = true;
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
      const tx = view.b.x + view.dx * push;
      const ty = view.b.y + view.dy * push;

      let ax = view.a.x;
      let ay = view.a.y;
      let atkMotion: UnitMotionOverride = {
        worldX: ax,
        worldY: ay,
        facing,
        bob: 0,
        attackProgress: k,
        attackFacing: facing,
      };

      if (view.sword) {
        const z = Math.max(0.01, camera.zoom);
        const charge = cavalryChargeFrame(k, view.distance * z, z * 1.05, view.isLancer, view.isHeavy);
        const fwdW = charge.forward / z;
        const latW = charge.lateral / z;
        ax = view.a.x + view.dx * fwdW - view.dy * latW;
        ay = view.a.y + view.dy * fwdW + view.dx * latW;
        atkMotion = {
          worldX: ax,
          worldY: ay,
          facing,
          bob: 0,
          travelPx: charge.travelPx / z,
          stride: charge.stride,
          weight: charge.weight,
          chargeTurn: charge.turn,
          attackProgress: k,
          attackFacing: facing,
          statusOffsetX: facing * Math.min(0, (view.distance - fwdW) * z - 46 * z * 1.05),
        };
      }

      activeUnitMotions.clear();
      if (view.attackerId) {
        activeUnitMotions.set(view.attackerId, atkMotion);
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
  if (onlineCall.handled) return; // Sonucu sunucu yanıtı gösterecek
  const el = document.getElementById('toast-box');
  if (!el) return;
  el.textContent = msg;
  paintIcons(el);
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
  turnWatch.reset(engine.state);
  turnReport = reportMark = null;
  guideStartTurn = null;
  orderTurn = null;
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
      let marchMs = Math.round(msPerHex * segCount);
      if (!isNaval && (unitClass === 'infantry' || unitClass === 'skirmisher')) {
        let totalWorldDist = 0;
        for (let i = 1; i < waypoints.length; i++) {
          totalWorldDist += Math.hypot(waypoints[i].x - waypoints[i - 1].x, waypoints[i].y - waypoints[i - 1].y);
        }
        const z = Math.max(0.01, camera.zoom);
        const def = unit ? UNIT_TYPES[unit.typeId] : undefined;
        const figRatio =
          unit?.nationId === 'ottoman' && unitClass === 'infantry'
            ? ([1, 0.93, 0.962, 0.995, 1.03][def?.tier ?? 1] ?? 0.96)
            : unitClass === 'skirmisher' || def?.isElite
              ? 1.02
              : 0.96;
        marchMs = Math.max(
          420,
          Math.round(marchDurationMs(totalWorldDist * z, z * 1.05, figRatio) * 0.27 * (isAIUnit ? 0.73 : 1))
        );
      }

      actions.push({
        ms: marchMs,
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
            viewW / (Math.abs(pf.x - pt.x) + 194),
            (viewH - 160) / (Math.abs(pf.y - pt.y) + 180),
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
      const cavFlags = (u: typeof atkUnit) => {
        if (!u) return { isLancer: false, isHeavy: false };
        const d = UNIT_TYPES[u.typeId];
        const tid = u.typeId;
        const isHeavy =
          Boolean(d?.isHeavy) ||
          tid.includes('heavy') ||
          tid.includes('armored') ||
          tid.includes('cuirassier') ||
          tid.includes('imperial_cav') ||
          tid === 'fr_guard_cavalry';
        const isLancer = tid === 'lancer' || tid === 'ru_cossack_cavalry';
        return { isLancer, isHeavy };
      };
      const atkCav = cavFlags(atkUnit);
      const defCav = cavFlags(defUnit);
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
          distance: dist,
          dx,
          dy,
          unitClass: atkCls,
          isLancer: atkCav.isLancer,
          isHeavy: atkCav.isHeavy,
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
            distance: dist,
            dx: -dx,
            dy: -dy,
            unitClass: defCls,
            isLancer: defCav.isLancer,
            isHeavy: defCav.isHeavy,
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

let frameWanted = false;
/** Fare ve parmak olayları ekrandan hızlı gelebilir: hepsi için bir sonraki karede tek çizim yapılır. */
function requestCanvasFrame(): void {
  if (frameWanted) return;
  frameWanted = true;
  requestAnimationFrame(() => {
    if (frameWanted) renderCanvasFrame(performance.now(), false);
  });
}

let drawWanted = false;
function requestDraw(): void {
  if (drawWanted) return;
  drawWanted = true;
  requestAnimationFrame(() => {
    if (drawWanted) draw();
  });
}

let zoomTimer = 0;

function renderCanvasFrame(now: number, updateMinimap = false): void {
  frameWanted = false;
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

  renderGame(ctx, viewW, viewH, engine.state, camera, {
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
  placeGuideMarker();
  if (groundIsScaled(camera)) {
    window.clearTimeout(zoomTimer);
    zoomTimer = window.setTimeout(requestCanvasFrame, ZOOM_SETTLE_MS + 10);
  }
  if (updateMinimap) {
    renderMinimap(miniCtx, miniCanvas.width, miniCanvas.height, engine.state, camera, viewW, viewH);
  }
}

function hasUnplayedPlayerUnit(): boolean {
  const pid = engine.state.playerNationId;
  for (const u of Object.values(engine.state.units)) {
    if (u.nationId === pid && u.mpLeft > 0 && !u.hasAttacked) return true;
  }
  return false;
}

let lastIdleFlagFrame = 0;

function startAnimationLoop(): void {
  if (animFrameId !== null) return;
  const tick = (): void => {
    const now = performance.now();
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
      renderCanvasFrame(now, false);
      const stillBusy =
        actionPlayer.busy ||
        effects.length > 0 ||
        smokePuffs.length > 0 ||
        combatParticles.length > 0 ||
        shipWakes.size > 0 ||
        hitEffects.length > 0 ||
        attackEffects.length > 0 ||
        captureRipples.length > 0;
      if (!stillBusy) {
        renderMinimap(miniCtx, miniCanvas.width, miniCanvas.height, engine.state, camera, viewW, viewH);
      }
      animFrameId = requestAnimationFrame(tick);
      return;
    }

    const canIdleWave =
      menuScreen === 'none' &&
      !pauseOpen &&
      !document.hidden &&
      animSpeed > 0 &&
      hasUnplayedPlayerUnit();
    if (canIdleWave) {
      if (now - lastIdleFlagFrame >= 66) {
        lastIdleFlagFrame = now;
        renderCanvasFrame(now, false);
      }
      animFrameId = requestAnimationFrame(tick);
    } else {
      animFrameId = null;
    }
  };
  animFrameId = requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && menuScreen === 'none' && !pauseOpen && animSpeed > 0 && hasUnplayedPlayerUnit()) {
    startAnimationLoop();
  }
});

let viewRatio = 0;
/** Tuvali haritaya kalan yere uydurur. Boylar tutmazsa harita ezilir ve dokunuş yanlış kareyi seçer. */
function resizeCanvas(): void {
  const rect = canvas.parentElement!.getBoundingClientRect();
  const ratio = touchScreen ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const w = Math.floor(rect.width);
  const h = Math.floor(rect.height);
  if (w === viewW && h === viewH && ratio === viewRatio) return;
  viewW = w;
  viewH = h;
  viewRatio = ratio;
  canvas.width = viewW * ratio;
  canvas.height = viewH * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  // Boyu değişen tuval silinir: boş görünmesin diye hemen çizilir
  renderCanvasFrame(performance.now(), true);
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
    const p = camera.hexToScreen(u.coord, viewW, viewH);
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
    const p = camera.hexToScreen(c.coord, viewW, viewH);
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
    const p = camera.hexToScreen(selectedEmptyHex, viewW, viewH);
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

/** Düğmeyle bitirince, bekleyen ordu varsa bir kez uyarır. Canlı maçta süre dar, uyarı çıkmaz. */
function pressEndTurn(): void {
  const live = mp.isPlaying() && mp.room?.mode === 'live';
  const waiting = idleUnits(engine.state, heldUnits).length;
  const blocked = endTurnBlock(engine.state, { busy: actionLocked || actionPlayer.busy, wait: turnWaitReason() });
  if (waiting > 0 && !endWarned && !live && !blocked && guide?.id !== 'turn') {
    endWarned = true;
    showToast(`${waiting} ordun bekliyor. Yine de bitirmek için bir kez daha bas.`);
    draw();
    return;
  }
  void advancePlayerTurn();
}

async function advancePlayerTurn() {
  const s=engine.state;
  if (advancing || actionLocked || s.activeEvent || s.pendingOffer || s.pendingCrisis || s.winnerNationId) return;
  reportMark=null;
  if (mp.isPlaying()) {
    barrageUnitId=null; menuOpen=false; selectedEmptyHex=null;
    engine.endTurn();
    draw();
    return;
  }
  advancing=true;
  const player = s.nations[s.playerNationId];
  const researchId = player.activeResearch?.techId;
  const priorLog=s.logs[0];
  const happened: VisualActionEvent[] = [];
  turnWatch.touch(s);
  showTurnRunning();
  barrageUnitId=null; menuOpen=false; selectedEmptyHex=null;
  try {
    for(let n=0;n<s.turnOrder.length;n++) {
      const next=s.turnOrder[(s.turnOrder.indexOf(s.activeNationId)+1)%s.turnOrder.length];
      if(s.nations[next].isAI){
        turnBanner.textContent='⏳ Yapay Zekâ Sırası · '+NATIONS[next].name+' hamle yapıyor…';
        paintIcons(turnBanner);
        turnBanner.hidden=false;
        await new Promise(resolve=>setTimeout(resolve,95));
      }
      engine.endTurn(true);
      const events = engine.drainVisualEvents();
      happened.push(...events);
      enqueueVisualEvents(events,110);
      if(s.winnerNationId || !s.nations[s.activeNationId].isAI) break;
    }
    if (actionPlayer.busy || pendingActionQueue.length > 0) {
      turnBanner.textContent = '⏳ Birlikler hamlelerini tamamlıyor…';
      paintIcons(turnBanner);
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
    turnWatch.pass(s, happened);
    openTurnReport();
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
  drawWanted = false;
  renderCanvasFrame(performance.now(), true);
  if (menuScreen === 'none' && !pauseOpen && animSpeed > 0 && hasUnplayedPlayerUnit()) {
    startAnimationLoop();
  }

  if (advancing) return;
  if (orderTurn !== engine.state.turn) {
    orderTurn = engine.state.turn;
    heldUnits.clear();
    endWarned = false;
  }
  if(engine.state.pendingCrisis && !engine.state.pendingOffer && !engine.state.activeEvent && !councilOpen() && menuScreen==='none')openCouncil(engine,draw);
  updateGuide();
  placeGuideMarker();
  const { activeEvent, pendingOffer, pendingCrisis } = engine.state;
  const asked = Boolean(activeEvent || pendingOffer || pendingCrisis);
  if (reportMark !== null) {
    const mark = moveMark(engine.state);
    // Tur başında çıkan soruyu yanıtlamak hamle değildir, özet henüz okunmadı
    if (asked || reportAsked) reportMark = mark;
    else if (mark !== reportMark) reportMark = null;
  }
  reportAsked = asked;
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
      report: reportMark === null ? null : turnReport,
      reportCompact: reportCompact(),
      hasReport: turnReport !== null,
      guide,
      clock: onlineClockText(),
      turnWait: turnWaitReason(),
      heldUnits,
      endWarned,
      animBusy: actionLocked || actionPlayer.busy,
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
        keepAbovePanel(u.coord);
        recomputeSelection();
        draw();
      },
      onToggleHold: (unitId) => {
        if (!heldUnits.delete(unitId)) heldUnits.add(unitId);
        draw();
      },
      onDismissGuide: () => {
        endGuide();
        draw();
      },
      onShowGuide: () => {
        if (!guide?.coord) return;
        camera.centerOn(guide.coord);
        keepAbovePanel(guide.coord);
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
      onEndTurn: pressEndTurn,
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
        guideCityWorked = true;
        if (engine.recruitUnit(cityId, typeId)) {
          menuOpen = false;
          recomputeSelection();
          draw();
        }
      },
      onUpgradeShipyard: (cityId) => {
        guideCityWorked = true;
        if (engine.upgradeShipyard(cityId)) {
          showToast('⚓ Tersane inşaatı/yükseltmesi başladı!');
          draw();
        }
      },
      onQueueNaval: (cityId, typeId) => {
        guideCityWorked = true;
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
        guideCityWorked = true;
        engine.setCityTax(cityId, tax);
        draw();
      },
      onSetAllTax: (tax) => {
        guideCityWorked = true;
        engine.setAllCitiesTax(tax);
        showToast('💰 Tüm şehirlerin vergi politikası güncellendi!');
        draw();
      },
      onSetSpecialization: (cityId, specId) => {
        guideCityWorked = true;
        if (engine.setCitySpecialization(cityId, specId)) {
          showToast('🌟 Şehir uzmanlığı belirlendi!');
          draw();
        }
      },
      onRepairFort: (cityId) => {
        guideCityWorked = true;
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
        guideCityWorked = true;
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
        guideCityWorked = true;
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
          diplomacyTargetId = openingTarget(engine.state, diplomacyTargetId);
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
        engine.dismissPeaceOffer();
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
      onPickReport: openReportFact,
      onCloseReport: () => {
        reportMark = null;
        draw();
      },
      onShowReport: () => {
        reportMark = moveMark(engine.state);
        if (phoneLayout.matches) logCollapsed = true;
        draw();
      },
      onToggleLog: () => {
        logCollapsed = !logCollapsed;
        if (!logCollapsed && phoneLayout.matches) {
          closeSidePanel();
          playersOpen = onlineChatOpen = false;
        }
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
      onlineMode,
      onlineTurnLimit,
      quickBusy,
      selectedNation,
      selectedDifficulty,
      pauseOpen,
      guideOpen,
      showHexGrid,
      saveMeta: readSaveMeta(),
      animSpeed,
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
        void mp.createRoom(playerName, selectedScenario, selectedDifficulty, selectedEra, onlineMode, onlineTurnLimit).then((res) => {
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
        void mp.sendChat(text).then((res) => {
          if (!res.ok) showToast(`⚠ ${res.error}`);
        });
      },
      onOnlineCopyInvite: (code) => {
        const url = `${window.location.origin}/?room=${code}`;
        void navigator.clipboard?.writeText(url);
        showToast(`🔗 Davet linki kopyalandı: ${url}`);
      },
      onPlayerName: (name) => {
        onlinePlayerName = name;
      },
      onQuickPlay: (fresh) => {
        if (quickBusy) return;
        quickBusy = true;
        onlineStatusMsg = '';
        draw();
        const start = async () => {
          if (fresh) await mp.leaveQuick();
          const res = await mp.quickPlay(onlinePlayerName.trim() || 'Komutan');
          quickBusy = false;
          if (!res.ok) {
            menuScreen = 'home';
            onlineStatusMsg = `⚠ ${res.error}`;
          }
          draw();
        };
        void start();
      },
      onPickTurnLimit: (seconds) => {
        onlineTurnLimit = seconds;
        draw();
      },
      onPickOnlineMode: (mode) => {
        onlineMode = mode;
        draw();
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
      onCycleAnimSpeed: () => {
        animSpeed = animSpeed === 1 ? 2 : animSpeed === 2 ? 0 : 1;
        saveAnimSpeed(animSpeed);
        draw();
      },
      onCycleReinforce: () => {
        const mode = NEXT_REINFORCE[engine.state.nations[engine.state.playerNationId].autoReinforceMode ?? 'all'];
        engine.setAutoReinforceMode(mode);
        showToast(`Otomatik takviye: ${REINFORCE_LABEL[mode]}`);
        draw();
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
        if (mp.isActive()) {
          showToast('Online maç yeniden başlatılamaz.');
          return;
        }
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

let touchAttackKey: string | null = null;
/** İki parmakla yakınlaştırma: parmakların ortasındaki nokta haritada yerinde kalır. */
let pinch: { dist: number; zoom: number; wx: number; wy: number } | null = null;
function pinchInfo(t: TouchList): { dist: number; x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    dist: Math.max(1, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)),
    x: (t[0].clientX + t[1].clientX) / 2 - rect.left,
    y: (t[0].clientY + t[1].clientY) / 2 - rect.top,
  };
}

canvas.addEventListener('touchstart', (e) => {
  if (isModalBlocking() || actionLocked) return;
  if (e.touches.length === 2) {
    const p = pinchInfo(e.touches);
    const w = camera.screenToWorld(p.x, p.y, viewW, viewH);
    pinch = { dist: p.dist, zoom: camera.zoom, wx: w.x, wy: w.y };
    isDragging = false;
    return;
  }
  if (e.touches.length !== 1) return;
  isDragging = true;
  dragMoved = false;
  lastMouseX = e.touches[0].clientX;
  lastMouseY = e.touches[0].clientY;
}, { passive: true });

canvas.addEventListener('touchmove', (e) => {
  if (pinch && e.touches.length === 2) {
    const p = pinchInfo(e.touches);
    camera.zoom = Math.max(0.14, Math.min(1.9, (pinch.zoom * p.dist) / pinch.dist));
    camera.x = pinch.wx - (p.x - viewW / 2) / camera.zoom;
    camera.y = pinch.wy - (p.y - viewH / 2) / camera.zoom;
    requestCanvasFrame();
    return;
  }
  if (!isDragging || e.touches.length !== 1) return;
  const dx = e.touches[0].clientX - lastMouseX;
  const dy = e.touches[0].clientY - lastMouseY;
  if (Math.hypot(dx, dy) > 5) dragMoved = true;
  if (dragMoved) {
    camera.x -= dx / camera.zoom;
    camera.y -= dy / camera.zoom;
    lastMouseX = e.touches[0].clientX;
    lastMouseY = e.touches[0].clientY;
    requestCanvasFrame();
  }
}, { passive: true });

function endTouch(e: TouchEvent): void {
  if (pinch && e.touches.length === 1) {
    // Bir parmak kalktı: kalan parmakla sıçramadan kaydırmaya devam et
    lastMouseX = e.touches[0].clientX;
    lastMouseY = e.touches[0].clientY;
    isDragging = true;
    dragMoved = true;
  } else {
    if (pinch || dragMoved) draw();
    isDragging = false;
  }
  pinch = null;
}
canvas.addEventListener('touchend', endTouch, { passive: true });
canvas.addEventListener('touchcancel', endTouch, { passive: true });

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
      requestCanvasFrame();
    }
    return;
  }

  const hex = camera.screenToHex(sx, sy, viewW, viewH);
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
  if (dragMoved) {
    renderMinimap(miniCtx, miniCanvas.width, miniCanvas.height, engine.state, camera, viewW, viewH);
  }
  if (advancing || actionLocked || dragMoved || isModalBlocking()) return;

  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  if (sx < 0 || sy < 0 || sx > rect.width || sy > rect.height) return;

  const clickedHex = camera.screenToHex(sx, sy, viewW, viewH);
  const key = hexKey(clickedHex);
  const tile = engine.state.tiles[key];
  if (!tile) return;

  const clickedUnit = getUnitAt(engine.state, clickedHex);
  const clickedFac = getFacilityAt(engine.state, clickedHex);
  // Dokunmatik ekranda üzerine gelme yok: ilk dokunuş tahmini gösterir, ikincisi saldırır
  const armed = touchAttackKey === `${selectedUnitId}>${key}`;
  touchAttackKey = null;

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
    const attackable = clickedUnit
      ? attackableUnitIds.has(clickedUnit.id)
      : Boolean(tile.cityId && attackableUnitIds.has(`city:${tile.cityId}`));
    if (touchScreen && attackable && !armed) {
      touchAttackKey = `${selectedUnitId}>${key}`;
      combatPreview = clickedUnit ? previewCombat(engine.state, engine.state.units[selectedUnitId], clickedUnit) : null;
      draw();
      showToast(combatPreview
        ? `⚔ Vereceğin hasar ${combatPreview.expectedDamage}, karşı ateş ${combatPreview.canCounter ? combatPreview.expectedCounterDamage : 'yok'}. Saldırmak için tekrar dokun.`
        : '⚔ Şehre saldırmak için tekrar dokun.');
      return;
    }
    if (clickedUnit && attackableUnitIds.has(clickedUnit.id)) {
      guideUnitMoved = true;
      engine.attackUnit(selectedUnitId, clickedUnit.id);
      enqueueVisualEvents(engine.drainVisualEvents(), 0);
      recomputeSelection();
      draw();
      return;
    }
    if (!clickedUnit && tile.cityId && attackableUnitIds.has(`city:${tile.cityId}`)) {
      guideUnitMoved = true;
      engine.attackCity(selectedUnitId, tile.cityId);
      enqueueVisualEvents(engine.drainVisualEvents(), 0);
      recomputeSelection();
      draw();
      return;
    }
    if (!clickedUnit && reachableHexes.has(key)) {
      if(previewMarch(engine,selectedUnitId,clickedHex,()=>{
        guideUnitMoved = true;
        enqueueVisualEvents(engine.drainVisualEvents(),0);recomputeSelection();draw();
      }))return;
      guideUnitMoved = true;
      engine.moveUnit(selectedUnitId, clickedHex);
      enqueueVisualEvents(engine.drainVisualEvents(), 0);
      menuOpen = false;
      recomputeSelection();
      draw();
      return;
    }
  }

  if (clickedUnit && clickedUnit.id === selectedUnitId && tile.cityId && engine.state.cities[tile.cityId].nationId === engine.state.playerNationId) {
    // Seçili ordunun durduğu şehre ikinci tık şehri açar
    selectedCityId = tile.cityId;
    selectedUnitId = null;
    menuOpen = false;
  } else if (clickedUnit) {
    selectedUnitId = clickedUnit.id;
    selectedCityId = null;
    selectedFacilityId = null;
    selectedEmptyHex = null;
    menuOpen = false;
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

  keepAbovePanel(clickedHex);
  recomputeSelection();
  draw();
});

/** Seçilen kare panelin altında kalmasın: telefonda panel alttan, geniş ekranda sağdan açılır */
function keepAbovePanel(coord: HexCoord): void {
  if (!(selectedUnitId || selectedFacilityId || (selectedEmptyHex && phoneLayout.matches))) return;
  if (phoneLayout.matches) {
    // Telefonda aynı anda tek pencere açık kalır
    logCollapsed = true;
    playersOpen = onlineChatOpen = false;
  }
  const p = camera.hexToScreen(coord, viewW, viewH);
  if (phoneLayout.matches && viewH > viewW) camera.y += Math.max(0, p.y - viewH * 0.45) / camera.zoom;
  else camera.x += Math.max(0, p.x - (viewW - 380)) / camera.zoom;
}

canvas.addEventListener(
  'wheel',
  (e) => {
    if (isModalBlocking()) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.88;
    camera.zoom = Math.max(0.14, Math.min(1.9, camera.zoom * factor));
    requestDraw();
  },
  { passive: false }
);

window.addEventListener('resize', () => {
  resizeCanvas();
  draw();
});
setMapSpritesLoadedCallback(() => requestDraw());
resizeCanvas();
draw();
// Telefonda üst çubuk dolunca haritaya kalan yer değişir, pencere boyu değişmediği için resize olayı gelmez
new ResizeObserver(resizeCanvas).observe(canvas.parentElement!);
