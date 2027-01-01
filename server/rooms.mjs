import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../dist/core/engine.js';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { createRhineScenario } from '../dist/data/scenarios/rhineFrontier.js';
import { createQuickBattleScenario, createShortCampaignScenario } from '../dist/data/scenarios/v5Modes.js';
import { ONLINE_ACTIONS } from '../dist/net/onlineActions.js';
import { removeHuman, restoreHuman, switchPlayer } from '../dist/core/systems/players.js';
import { ownEntries, playerState, publicState } from '../dist/net/playerView.js';
import { NATIONS, PLAYABLE_NATION_IDS } from '../dist/data/nations.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = path.join(__dirname, '..', 'data', 'rooms-snapshot.json');

const ALLOWED_ACTIONS = new Set(ONLINE_ACTIONS);

const SCENARIOS = ['grand_europe', 'rhine_1806', 'quick', 'short'];
const DIFFICULTIES = ['easy', 'normal', 'hard', 'imperial'];
const TAX_LEVELS = ['low', 'balanced', 'war', 'emergency'];

// Motorun tür denetimine bıraktığı değerler. İstemciden gelen veride burada denetlenir.
const ARG_CHECKS = {
  setStance: ([, stance]) => ['line', 'square', 'march'].includes(stance),
  setCityTax: ([, level]) => TAX_LEVELS.includes(level),
  setAllCitiesTax: ([level]) => TAX_LEVELS.includes(level),
  setAutoReinforceMode: ([mode]) => ['all', 'priority', 'off'].includes(mode),
  sendUltimatum: ([, demand]) => ['tribute', 'vassalize'].includes(demand),
  respondToOffer: ([accept]) => typeof accept === 'boolean',
  respondCrisis: ([id, choice], state) =>
    state.pendingCrisis?.id === id &&
    ['accept', 'reject', 'offer_gold', 'counter_region', 'call_ally_support'].includes(choice),
};

// Bu metotların sonraki parametreleri motorun iç kullanımı içindir (zar, otomatik hareket).
const MAX_ARGS = { moveUnit: 2, attackUnit: 2 };

const MODES = ['turn', 'live'];
const LIVE_ROUND_MS = 60_000;
const LIVE_MAX_TURNS = 40;
// Sıra tabanlı modda kurucunun seçebildiği süreler (saniye). 0: sınırsız
const TURN_LIMITS = [0, 90, 180, 300];
const DEFAULT_TURN_LIMIT = 180;
const AWAY_MS = 60_000;
const MAX_ROOMS = 60;
// Aynı oyuncunun aynı anda açık sekmesi
const MAX_STREAMS = 3;
// Hemen Oyna maçları
const QUICK_MAX_PLAYERS = 7;
const QUICK_MIN_TURNS_LEFT = 10;
// Kopan oyuncunun ülkesi bu süre boyunca ona ayrılır, sonra yeni gelene verilebilir
const RESERVE_MS = 5 * 60_000;

// Her oyuncuya göre değişen alanlar. Kalanı herkes için aynıdır ve yalnızca farkı gönderilir.
const PERSONAL_KEYS = new Set(['playerNationId', 'activeNationId', 'pendingOffer', 'pendingCrisis', 'activeEvent']);

/** Başka oyunculardan gizlenecek ülkeler. Kopan oyuncunun ülkesi yapay zekâdayken de gizli kalır. */
function secretNations(room) {
  return new Set([...room.players.values()].map((p) => p.nationId).concat(room.engine.state.humanNationIds ?? []).filter(Boolean));
}

/** Durumu iki seviyeli anahtarlara ayırır: `tiles` altındaki her kare, `units` altındaki her birlik ayrı izlenir. */
function flattenShared(state) {
  const flat = new Map();
  for (const [k, v] of Object.entries(state)) {
    if (PERSONAL_KEYS.has(k) || v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flat.set(JSON.stringify([k]), '{}');
      const prefix = JSON.stringify([k]).slice(0, -1);
      for (const [j, w] of Object.entries(v)) if (w !== undefined) flat.set(`${prefix},${JSON.stringify(j)}]`, JSON.stringify(w));
    } else flat.set(JSON.stringify([k]), JSON.stringify(v));
  }
  return flat;
}

/** Bir oyuncunun ortak durumun üzerine yazılan kendi kayıtları, aynı anahtar biçiminde */
function flattenOwn(room, token, secret) {
  const id = room.players.get(token)?.nationId;
  return new Map(ownEntries(room.engine.state, id, secret).map(([key, value]) => [JSON.stringify(key), JSON.stringify(value)]));
}

function diff(prev, next) {
  const set = new Map();
  const del = [];
  for (const [key, value] of next) if (prev.get(key) !== value) set.set(key, value);
  for (const key of prev.keys()) if (!next.has(key)) del.push(key);
  return { set, del };
}

/** Ortak farkın ardından oyuncunun kendi kayıtları yazılır. Ortak hâli değişen kaydın gizli alanları da yeniden gider. */
function ownDiff(shared, sharedFlat, prev, next) {
  const set = new Map();
  const del = [];
  for (const [key, value] of next) if (prev.get(key) !== value || shared.set.has(key)) set.set(key, value);
  for (const key of prev.keys()) {
    if (next.has(key) || shared.set.has(key)) continue;
    if (sharedFlat.has(key)) set.set(key, sharedFlat.get(key));
    else del.push(key);
  }
  return { set, del };
}

const entriesJson = (set) => [...set].map(([key, value]) => `[${key},${value}]`).join(',');
const joinParts = (...parts) => parts.filter(Boolean).join(',');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function genCode() {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
  }
  return out;
}

function genToken() {
  return crypto.randomBytes(16).toString('hex');
}

function sanitizeName(raw) {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 24);
  return s || 'Komutan';
}

function getScenarioPlayableNations(scenario) {
  if (scenario === 'rhine_1806') return ['prussia', 'france'];
  return [...PLAYABLE_NATION_IDS, 'spain', 'sweden', 'rhine', 'italy', 'serbia'].filter((id) => NATIONS[id]);
}

function createScenarioState(scenario, primaryNation, difficulty, era) {
  if (scenario === 'rhine_1806') {
    return createRhineScenario(primaryNation === 'france' ? 'france' : 'prussia', difficulty);
  }
  if (scenario === 'short') {
    return createShortCampaignScenario(primaryNation, difficulty);
  }
  if (scenario === 'quick') {
    return createQuickBattleScenario(primaryNation, era || 1, difficulty);
  }
  return createGrandEuropeScenario(primaryNation, difficulty);
}

export class RoomManager {
  constructor(persistPath = SNAPSHOT_PATH, { liveRoundMs = LIVE_ROUND_MS, awayMs = AWAY_MS } = {}) {
    this.rooms = new Map();
    this.persistPath = persistPath;
    this.liveRoundMs = liveRoundMs;
    this.awayMs = awayMs;
    this.loadSnapshot();
  }

  loadSnapshot() {
    if (!this.persistPath || !fs.existsSync(this.persistPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8'));
      const now = Date.now();
      for (const r of raw.rooms ?? []) {
        if (now - (r.updatedAt ?? 0) > 1000 * 60 * 60 * 24) continue; // 24h TTL
        const players = new Map();
        for (const p of r.players ?? []) {
          players.set(p.token, { ...p, connected: false });
        }
        let engine = null;
        if (r.engineState) {
          // Eski kayıtlarda insan listesi yoktur
          r.engineState.humanNationIds ??= Object.keys(r.engineState.nations).filter(
            (id) => !r.engineState.nations[id].isAI
          );
          if (r.mode === 'live') r.engineState.liveMode = true;
          engine = new GameEngine(r.engineState, true);
        }
        this.rooms.set(r.code, {
          code: r.code,
          hostToken: r.hostToken,
          scenario: r.scenario ?? 'grand_europe',
          difficulty: r.difficulty ?? 'normal',
          era: r.era ?? 1,
          status: r.status ?? 'lobby',
          mode: r.mode ?? 'turn',
          turnLimit: r.turnLimit ?? 0,
          quick: Boolean(r.quick),
          turnLeftMs: null,
          armedAt: null,
          players,
          engine,
          rev: 0,
          flat: null,
          timer: null,
          roundEndsAt: null,
          chat: r.chat ?? [],
          clients: new Map(),
          createdAt: r.createdAt ?? now,
          updatedAt: r.updatedAt ?? now,
          version: r.version ?? 1,
        });
      }
    } catch {
      // ignore corrupted snapshot
    }
  }

  saveSnapshot() {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      const data = {
        savedAt: Date.now(),
        rooms: [...this.rooms.values()].map((r) => ({
          code: r.code,
          hostToken: r.hostToken,
          scenario: r.scenario,
          difficulty: r.difficulty,
          era: r.era,
          mode: r.mode,
          turnLimit: r.turnLimit,
          quick: r.quick,
          status: r.status,
          players: [...r.players.values()].map(({ token, name, nationId, joinedAt }) => ({
            token,
            name,
            nationId,
            joinedAt,
          })),
          engineState: r.engine ? r.engine.state : null,
          chat: r.chat.slice(-50),
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          version: r.version,
        })),
      };
      fs.writeFileSync(this.persistPath, JSON.stringify(data), 'utf8');
    } catch {
      // non-fatal
    }
  }

  cleanupStaleRooms() {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const anyConnected = [...room.players.values()].some((p) => p.connected);
      const maxIdle = room.quick ? 1000 * 60 * 10 : room.status === 'playing' ? 1000 * 60 * 60 * 12 : 1000 * 60 * 45;
      if (!anyConnected && now - room.updatedAt > maxIdle) {
        clearTimeout(room.timer);
        this.rooms.delete(code);
      }
    }
  }

  hasPlayer(codeRaw, token) {
    return Boolean(this.rooms.get(String(codeRaw ?? '').trim().toUpperCase())?.players.has(token));
  }

  countRoomsFrom(address) {
    this.cleanupStaleRooms();
    return [...this.rooms.values()].filter((r) => r.createdFrom === address).length;
  }

  listOpenRooms() {
    this.cleanupStaleRooms();
    return [...this.rooms.values()]
      .filter((r) => r.status === 'lobby')
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20)
      .map((r) => ({
        code: r.code,
        scenario: r.scenario,
        difficulty: r.difficulty,
        mode: r.mode,
        hostName: r.players.get(r.hostToken)?.name ?? 'Kurucu',
        playerCount: r.players.size,
        maxPlayers: getScenarioPlayableNations(r.scenario).length,
        createdAt: r.createdAt,
      }));
  }

  serializeRoomFor(room, viewerToken) {
    const me = room.players.get(viewerToken);
    const live = room.mode === 'live';
    const activeNationId = live ? null : room.engine?.state.activeNationId ?? null;
    const activePlayer = activeNationId
      ? [...room.players.values()].find((p) => p.nationId === activeNationId)
      : null;

    return {
      code: room.code,
      scenario: room.scenario,
      difficulty: room.difficulty,
      era: room.era,
      mode: room.mode,
      turnLimit: room.turnLimit,
      quick: Boolean(room.quick),
      roundMsLeft: room.roundEndsAt ? Math.max(0, room.roundEndsAt - Date.now()) : null,
      status: room.status,
      version: room.version,
      isHost: viewerToken === room.hostToken,
      myNationId: me?.nationId ?? null,
      myName: me?.name ?? null,
      playableNations: getScenarioPlayableNations(room.scenario),
      players: [...room.players.values()].map((p) => ({
        name: p.name,
        nationId: p.nationId,
        connected: p.connected,
        isHost: p.token === room.hostToken,
        isMe: p.token === viewerToken,
        ready: Boolean(live && p.ready),
        bot: Boolean(room.engine && !room.engine.state.humanNationIds.includes(p.nationId)),
      })),
      activeNationId,
      activePlayerName: activePlayer?.name ?? null,
      isMyTurn: Boolean(room.status === 'playing' && me?.nationId && this.canAct(room, me)),
      chat: room.chat.slice(-40),
    };
  }

  createRoom({ playerName, scenario = 'grand_europe', difficulty = 'normal', era = 1, mode = 'turn', turnLimit = DEFAULT_TURN_LIMIT }, address = null) {
    if (!SCENARIOS.includes(scenario) || !DIFFICULTIES.includes(difficulty) || !MODES.includes(mode) || !TURN_LIMITS.includes(turnLimit)) {
      return { ok: false, error: 'Geçersiz senaryo, zorluk veya oyun türü.' };
    }
    this.cleanupStaleRooms();
    if (this.rooms.size >= MAX_ROOMS) return { ok: false, error: 'Sunucu şu an dolu. Birazdan tekrar dene.' };
    let code = genCode();
    while (this.rooms.has(code)) code = genCode();
    const token = genToken();
    const playable = getScenarioPlayableNations(scenario);
    const defaultNation = playable[0] ?? 'ottoman';

    const room = {
      code,
      hostToken: token,
      scenario,
      difficulty,
      era: Number(era) || 1,
      mode,
      turnLimit,
      turnLeftMs: null,
      armedAt: null,
      rev: 0,
      flat: null,
      timer: null,
      roundEndsAt: null,
      status: 'lobby',
      players: new Map([
        [
          token,
          {
            token,
            name: sanitizeName(playerName),
            nationId: defaultNation,
            connected: false,
            joinedAt: Date.now(),
          },
        ],
      ]),
      engine: null,
      chat: [
        {
          id: `sys_${Date.now()}`,
          sender: 'Sistem',
          nationId: null,
          text: `${sanitizeName(playerName)} odayı kurdu (${code}).`,
          ts: Date.now(),
        },
      ],
      clients: new Map(),
      createdFrom: address, // Yalnızca bellekte durur, kayıt dosyasına yazılmaz
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    };

    this.rooms.set(code, room);
    this.saveSnapshot();
    return {
      ok: true,
      code,
      token,
      room: this.serializeRoomFor(room, token),
    };
  }

  joinRoom(codeRaw, { playerName, token: existingToken }) {
    const code = String(codeRaw ?? '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Oda bulunamadı. Kodu kontrol edin.' };

    // Reconnect with existing token (works in BOTH lobby and playing!)
    if (existingToken && room.players.has(existingToken)) {
      const p = room.players.get(existingToken);
      if (playerName) p.name = sanitizeName(playerName);
      room.updatedAt = Date.now();
      return {
        ok: true,
        code,
        token: existingToken,
        reconnected: true,
        room: this.serializeRoomFor(room, existingToken),
        state: room.engine ? this.buildClientState(room, existingToken) : null,
        rev: room.rev,
      };
    }

    if (room.status === 'finished') return { ok: false, error: 'Bu sefer sona erdi.' };
    if (room.status === 'playing') {
      return this.claimNation(room, playerName) ?? { ok: false, error: 'Bu seferde boş ülke kalmadı.' };
    }

    const playable = getScenarioPlayableNations(room.scenario);
    const taken = new Set([...room.players.values()].map((p) => p.nationId).filter(Boolean));
    const freeNation = playable.find((n) => !taken.has(n)) ?? null;
    if (!freeNation) {
      return { ok: false, error: 'Odada boş ülke kalmadı.' };
    }

    const token = genToken();
    const cleanName = sanitizeName(playerName);
    room.players.set(token, {
      token,
      name: cleanName,
      nationId: freeNation,
      connected: false,
      joinedAt: Date.now(),
    });
    room.chat.push({
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: 'Sistem',
      nationId: freeNation,
      text: `${cleanName} odaya katıldı (${NATIONS[freeNation]?.name ?? freeNation}).`,
      ts: Date.now(),
    });
    room.version++;
    room.updatedAt = Date.now();
    this.broadcast(room, 'room');
    this.saveSnapshot();

    return {
      ok: true,
      code,
      token,
      room: this.serializeRoomFor(room, token),
      state: null,
    };
  }

  selectNation(codeRaw, token, nationId) {
    const code = String(codeRaw ?? '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (room.status !== 'lobby') return { ok: false, error: 'Oyun başladıktan sonra ülke değiştirilemez.' };
    const player = room.players.get(token);
    if (!player) return { ok: false, error: 'Yetkisiz oyuncu.' };

    const playable = getScenarioPlayableNations(room.scenario);
    if (!playable.includes(nationId)) return { ok: false, error: 'Bu senaryoda seçilemez ülke.' };

    for (const [otherToken, other] of room.players.entries()) {
      if (otherToken !== token && other.nationId === nationId) {
        return { ok: false, error: `${NATIONS[nationId]?.name ?? nationId} başka bir oyuncu tarafından seçildi.` };
      }
    }

    player.nationId = nationId;
    room.version++;
    room.updatedAt = Date.now();
    this.broadcast(room, 'room');
    this.saveSnapshot();
    return { ok: true, room: this.serializeRoomFor(room, token) };
  }

  /** Başlamış seferde yapay zekânın yönettiği ve kimseye ayrılmamış ülkeler */
  freeNations(room) {
    const s = room.engine.state;
    const now = Date.now();
    const reserved = new Set(
      [...room.players.values()]
        .filter((p) => s.humanNationIds.includes(p.nationId) || now - (p.leftAt ?? room.updatedAt) < RESERVE_MS)
        .map((p) => p.nationId)
    );
    const cities = (id) => Object.values(s.cities).filter((c) => c.nationId === id).length;
    return getScenarioPlayableNations(room.scenario)
      .filter((id) => !reserved.has(id) && !s.humanNationIds.includes(id) && cities(id) > 0)
      .sort((a, b) => cities(b) - cities(a));
  }

  /** Yeni gelen oyuncu, en güçlü boş ülkeyi yapay zekâdan devralır. Boş ülke yoksa null döner. */
  claimNation(room, playerName) {
    const nationId = this.freeNations(room)[0];
    if (!nationId) return null;
    for (const [oldToken, p] of room.players) if (p.nationId === nationId) room.players.delete(oldToken);
    const token = genToken();
    const name = sanitizeName(playerName);
    room.players.set(token, { token, name, nationId, connected: false, joinedAt: Date.now() });
    restoreHuman(room.engine.state, nationId);
    this.say(room, `⚔ ${name} sefere katıldı ve ${NATIONS[nationId]?.name ?? nationId} yönetimini devraldı.`, nationId);
    room.version++;
    room.updatedAt = Date.now();
    this.broadcast(room, 'state', [], nationId);
    this.saveSnapshot();
    return {
      ok: true,
      code: room.code,
      token,
      room: this.serializeRoomFor(room, token),
      state: this.buildClientState(room, token),
      rev: room.rev,
    };
  }

  /**
   * Hemen Oyna: devam eden maçı varsa oraya döner, yoksa en kalabalık açık maça girer.
   * Uygun maç da yoksa yeni bir canlı Büyük Avrupa maçı açar. Kalan ülkeleri yapay zekâ oynar.
   */
  quickPlay({ playerName, code, token } = {}) {
    const mine = this.rooms.get(String(code ?? '').toUpperCase());
    const me = mine?.players.get(token);
    if (me && mine.quick && mine.status === 'playing') {
      const alive = Object.values(mine.engine.state.cities).some((c) => c.nationId === me.nationId);
      if (alive) return this.joinRoom(mine.code, { playerName, token });
    }

    this.cleanupStaleRooms();
    const now = Date.now();
    const online = (r) => [...r.players.values()].filter((p) => p.connected).length;
    const open = [...this.rooms.values()]
      .filter((r) => {
        if (!r.quick || r.status !== 'playing') return false;
        const s = r.engine.state;
        return (
          s.humanNationIds.length < QUICK_MAX_PLAYERS &&
          s.maxTurns - s.turn >= QUICK_MIN_TURNS_LEFT &&
          // Yeni açılan maçın sahibi olay akışına henüz bağlanmamış olabilir
          (online(r) > 0 || now - r.createdAt < 15_000)
        );
      })
      .sort((a, b) => online(b) - online(a) || a.createdAt - b.createdAt);
    for (const room of open) {
      const joined = this.claimNation(room, playerName);
      if (joined) return joined;
    }

    const created = this.createRoom({ playerName, mode: 'live' });
    if (!created.ok) return created;
    const room = this.rooms.get(created.code);
    room.quick = true;
    room.players.get(created.token).nationId = PLAYABLE_NATION_IDS[Math.floor(Math.random() * PLAYABLE_NATION_IDS.length)];
    const started = this.startGame(created.code, created.token);
    if (!started.ok) {
      this.rooms.delete(created.code);
      return started;
    }
    return { ...started, code: created.code, token: created.token };
  }

  /** Oyuncu Hemen Oyna maçını bırakır. Ülkesi hemen yapay zekâya geçer ve yeni gelenlere açılır. */
  leaveQuick(codeRaw, token) {
    const room = this.rooms.get(String(codeRaw ?? '').trim().toUpperCase());
    const player = room?.players.get(token);
    if (!room?.quick || !player) return { ok: false, error: 'Maç bulunamadı.' };
    room.players.delete(token);
    room.clients.delete(token);
    const s = room.engine.state;
    if (room.status === 'playing' && s.humanNationIds.includes(player.nationId)) {
      if (removeHuman(s, player.nationId) === 0) room.status = 'finished';
      this.say(room, `🤖 ${player.name} maçtan ayrıldı. Ülkesini yapay zekâ yönetiyor.`, player.nationId);
    }
    if (![...room.players.values()].some((p) => p.connected)) {
      if (room.status === 'finished') {
        clearTimeout(room.timer);
        this.rooms.delete(room.code);
      } else this.pauseIfEmpty(room);
      this.saveSnapshot();
      return { ok: true };
    }
    room.version++;
    room.updatedAt = Date.now();
    if (room.status === 'finished') this.beginLiveRound(room);
    else if ([...room.players.values()].some((p) => p.ready) && this.everyoneReady(room)) {
      this.finishLiveRound(room);
      return { ok: true };
    }
    this.broadcast(room, 'state', [], player.nationId);
    this.saveSnapshot();
    return { ok: true };
  }

  startGame(codeRaw, token) {
    const code = String(codeRaw ?? '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (room.hostToken !== token) return { ok: false, error: 'Sadece oda kurucusu seferi başlatabilir.' };
    if (room.status !== 'lobby') return { ok: false, error: 'Sefer zaten başladı.' };

    const humanNationIds = new Set(
      [...room.players.values()].map((p) => p.nationId).filter(Boolean)
    );
    if (humanNationIds.size < 1) {
      return { ok: false, error: 'En az bir oyuncu ülke seçmeli.' };
    }

    const hostNation = room.players.get(room.hostToken)?.nationId ?? [...humanNationIds][0];
    const initialState = createScenarioState(room.scenario, hostNation, room.difficulty, room.era);

    // Mark human nations as non-AI, all remaining nations as AI
    for (const [nid, nRuntime] of Object.entries(initialState.nations)) {
      nRuntime.isAI = !humanNationIds.has(nid);
    }

    // Start on the first human nation in turnOrder (or hostNation)
    const firstHuman = initialState.turnOrder.find((id) => humanNationIds.has(id)) ?? hostNation;
    initialState.activeNationId = firstHuman;
    initialState.playerNationId = firstHuman;
    initialState.humanNationIds = initialState.turnOrder.filter((id) => humanNationIds.has(id));

    if (room.mode === 'live') {
      initialState.maxTurns ??= LIVE_MAX_TURNS;
      initialState.liveMode = true;
    }

    room.engine = new GameEngine(initialState);
    room.status = 'playing';
    room.version++;
    room.updatedAt = Date.now();
    room.chat.push({
      id: `sys_${Date.now()}`,
      sender: 'Sistem',
      nationId: firstHuman,
      text:
        room.mode === 'live'
          ? `⚔ Canlı sefer başladı! Herkes aynı anda oynar, tur ${Math.round(this.liveRoundMs / 1000)} saniye sürer.`
          : `⚔ Sefer başladı! İlk sıra: ${NATIONS[firstHuman]?.name ?? firstHuman}.`,
      ts: Date.now(),
    });

    this.beginLiveRound(room);
    this.armTurn(room, true);
    this.broadcast(room, 'state', []);
    this.saveSnapshot();

    return {
      ok: true,
      room: this.serializeRoomFor(room, token),
      state: this.buildClientState(room, token),
      rev: room.rev,
    };
  }

  /** Canlı modda turu açık olan herkes, sıra tabanlı modda yalnızca sırası gelen oynar. */
  canAct(room, player) {
    const s = room.engine?.state;
    if (!s || !player?.nationId) return false;
    if (room.mode === 'live') return !player.ready && s.humanNationIds.includes(player.nationId);
    return s.activeNationId === player.nationId;
  }

  beginLiveRound(room) {
    clearTimeout(room.timer);
    room.timer = null;
    room.roundEndsAt = null;
    if (room.mode !== 'live' || room.status !== 'playing') return;
    for (const p of room.players.values()) p.ready = false;
    room.roundEndsAt = Date.now() + this.liveRoundMs;
    room.timer = setTimeout(() => {
      if ([...room.players.values()].some((p) => p.connected)) this.finishLiveRound(room);
      else this.pauseIfEmpty(room);
    }, this.liveRoundMs);
    room.timer.unref?.();
  }

  /**
   * Sıra tabanlı modda sıradaki oyuncunun süresini işletir. Bağlantısı kopan oyuncu en fazla `awayMs` beklenir.
   * Oyunda bağlı kimse kalmadıysa süre durur ve kaldığı yerden devam eder.
   */
  armTurn(room, fresh = false) {
    if (room.mode !== 'turn') return;
    clearTimeout(room.timer);
    if (room.timer && !fresh) room.turnLeftMs -= Date.now() - room.armedAt;
    room.timer = null;
    room.roundEndsAt = null;
    if (room.status !== 'playing') return;
    if (fresh || room.turnLeftMs === null) room.turnLeftMs = room.turnLimit ? room.turnLimit * 1000 : Infinity;
    const s = room.engine.state;
    const players = [...room.players.values()];
    const active = players.find((p) => p.nationId === s.activeNationId);
    if (!active || !players.some((p) => p.connected && s.humanNationIds.includes(p.nationId))) return;
    const ms = Math.max(0, active.connected ? room.turnLeftMs : Math.min(room.turnLeftMs, this.awayMs));
    if (!Number.isFinite(ms)) return;
    room.armedAt = Date.now();
    room.roundEndsAt = room.armedAt + ms;
    room.timer = setTimeout(() => this.expireTurn(room), ms);
    room.timer.unref?.();
  }

  say(room, text, nationId = null) {
    room.chat.push({ id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, sender: 'Sistem', nationId, text, ts: Date.now() });
    if (room.chat.length > 60) room.chat.shift();
  }

  /** Süresi dolan oyuncunun turunu geçer. Bağlantısı da kopuksa ülkesini dönene kadar yapay zekâ yönetir. */
  expireTurn(room) {
    room.timer = null;
    if (room.status !== 'playing' || !room.engine) return;
    const engine = room.engine;
    const s = engine.state;
    let events = [];
    try {
      const player = [...room.players.values()].find((p) => p.nationId === s.activeNationId);
      engine.drainVisualEvents();
      engine.settleUnanswered();
      if (player && !player.connected && s.humanNationIds.length > 1) {
        removeHuman(s, player.nationId);
        this.say(room, `🤖 ${player.name} bağlantısını kaybetti. Dönene kadar ülkesini yapay zekâ yönetiyor.`, player.nationId);
      } else if (player) this.say(room, `⏱ ${player.name} süresini doldurdu, sıra geçti.`, player.nationId);
      this.advanceToNextHuman(room);
      events = engine.drainVisualEvents();
    } catch (err) {
      console.error(`Tur süresi hatası (${room.code}):`, err);
    }
    if (s.winnerNationId) room.status = 'finished';
    room.version++;
    room.updatedAt = Date.now();
    this.armTurn(room, true);
    this.broadcast(room, 'state', events);
    this.saveSnapshot();
  }

  /** Odada kimse yoksa süre durur. Biri dönünce yeni süre başlar. */
  pauseIfEmpty(room) {
    if (room.mode !== 'live' || [...room.players.values()].some((p) => p.connected)) return;
    clearTimeout(room.timer);
    room.timer = null;
    room.roundEndsAt = null;
  }

  /** Oyundaki bağlı oyuncuların hepsi hazırsa süreyi beklemeye gerek yoktur. */
  everyoneReady(room) {
    const alive = [...room.players.values()].filter((p) => room.engine.state.humanNationIds.includes(p.nationId));
    return alive.every((p) => p.ready || !p.connected);
  }

  finishLiveRound(room) {
    if (room.status !== 'playing' || !room.engine) return;
    const engine = room.engine;
    const s = engine.state;
    let events = [];
    try {
      engine.drainVisualEvents();
      // Bir turu bağlantısız geçiren oyuncunun ülkesi boş durmaz, dönene kadar yapay zekâ oynar
      for (const p of room.players.values()) {
        if (p.connected) p.missed = 0;
        else if (s.humanNationIds.includes(p.nationId) && s.humanNationIds.length > 1) {
          p.missed = (p.missed ?? 0) + 1;
          if (p.missed >= 2) {
            removeHuman(s, p.nationId);
            this.say(room, `🤖 ${p.name} bağlantısını kaybetti. Dönene kadar ülkesini yapay zekâ yönetiyor.`, p.nationId);
          }
        }
      }
      engine.resolveLiveRound();
      events = engine.drainVisualEvents();
      for (const id of [...s.humanNationIds]) {
        if (!Object.values(s.cities).some((c) => c.nationId === id)) removeHuman(s, id);
      }
    } catch (err) {
      // Zamanlayıcıdan gelen hata bütün sunucuyu kapatmasın
      console.error(`Canlı tur hatası (${room.code}):`, err);
    }
    if (s.winnerNationId || s.humanNationIds.length === 0) room.status = 'finished';
    room.version++;
    room.updatedAt = Date.now();
    this.beginLiveRound(room);
    this.broadcast(room, 'state', events);
    this.saveSnapshot();
  }

  /** Oyuncuya özel alanlar: kim olduğu, oynayıp oynayamayacağı ve yanıtlaması gereken kararlar. */
  personalState(room, viewerToken) {
    const s = room.engine.state;
    const me = room.players.get(viewerToken);
    const id = me?.nationId ?? s.playerNationId;
    const open = this.canAct(room, me);
    const box = !open ? null : id === s.playerNationId ? s : s.inboxes?.[id];
    let activeNationId = s.activeNationId;
    if (room.mode === 'live') activeNationId = open ? id : s.turnOrder.find((n) => n !== id);
    return {
      playerNationId: id,
      activeNationId,
      pendingOffer: box?.pendingOffer ?? null,
      pendingCrisis: box?.pendingCrisis ?? null,
      activeEvent: box?.activeEvent ?? null,
    };
  }

  buildClientState(room, viewerToken) {
    if (!room.engine) return null;
    const id = room.players.get(viewerToken)?.nationId;
    return { ...playerState(room.engine.state, id, secretNations(room)), ...this.personalState(room, viewerToken) };
  }

  handleAction(codeRaw, token, method, args = []) {
    const code = String(codeRaw ?? '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room || room.status !== 'playing' || !room.engine) {
      return { ok: false, error: 'Aktif oyun bulunamadı.' };
    }
    const player = room.players.get(token);
    if (!player || !player.nationId) {
      return { ok: false, error: 'Oda oyuncusu bulunamadı.' };
    }
    if (!ALLOWED_ACTIONS.has(method)) {
      return { ok: false, error: `Geçersiz işlem: ${method}` };
    }

    const engine = room.engine;
    if (room.mode === 'live') {
      if (!engine.state.humanNationIds.includes(player.nationId)) return { ok: false, error: 'Devletin yıkıldı, oyunu izliyorsun.' };
      if (player.ready) return { ok: false, error: 'Turunu bitirdin, diğer komutanlar bekleniyor.' };
      // Hamleler geliş sırasıyla uygulanır. Motor her an tek ülke adına çalışır.
      switchPlayer(engine.state, player.nationId);
      engine.state.activeNationId = player.nationId;
    } else if (engine.state.activeNationId !== player.nationId) {
      const curName = NATIONS[engine.state.activeNationId]?.name ?? engine.state.activeNationId;
      return { ok: false, error: `Şu an sıra ${curName} devletinde.` };
    }

    const callArgs = Array.isArray(args) ? args.slice(0, MAX_ARGS[method]) : [];
    if (ARG_CHECKS[method] && !ARG_CHECKS[method](callArgs, engine.state)) {
      return { ok: false, error: 'Geçersiz komut bilgisi.' };
    }
    if (method === 'endTurn') {
      const s = engine.state;
      const waiting = s.activeEvent ? 'olayı' : s.pendingOffer ? 'teklifi' : s.pendingCrisis ? 'krizi' : '';
      if (waiting) return { ok: false, error: `Turu bitirmeden önce bekleyen ${waiting} yanıtlayın.` };
    }
    engine.drainVisualEvents();

    let result;
    if (method === 'endTurn' && room.mode === 'live') {
      player.ready = true;
      result = true;
      if (this.everyoneReady(room)) {
        this.finishLiveRound(room);
        return { ok: true, result, rev: room.rev, room: this.serializeRoomFor(room, token), state: this.buildClientState(room, token) };
      }
    } else if (method === 'endTurn') {
      this.advanceToNextHuman(room);
      result = true;
    } else {
      const fn = engine[method];
      if (typeof fn !== 'function') {
        return { ok: false, error: `Metot bulunamadı: ${method}` };
      }
      result = fn.apply(engine, callArgs);
    }

    const visualEvents = engine.drainVisualEvents();
    if (engine.state.winnerNationId) {
      room.status = 'finished';
      this.beginLiveRound(room); // süreyi durdurur
    }
    room.version++;
    room.updatedAt = Date.now();
    if (method === 'endTurn' || room.status === 'finished') this.armTurn(room, true);

    this.broadcast(room, 'state', visualEvents, player.nationId);
    if (method === 'endTurn' || room.status === 'finished') {
      this.saveSnapshot();
    }

    return {
      ok: true,
      result,
      rev: room.rev,
      visualEvents,
      room: this.serializeRoomFor(room, token),
      state: this.buildClientState(room, token),
    };
  }

  advanceToNextHuman(room) {
    const engine = room.engine;
    const state = engine.state;
    const maxSteps = state.turnOrder.length * 2 + 2;

    for (let step = 0; step < maxSteps; step++) {
      // Advance exactly 1 nation step (runs AI automatically if next nation is AI)
      engine.endTurn(true);
      if (state.winnerNationId) break;

      const curId = state.activeNationId;
      const curNation = state.nations[curId];
      if (!curNation) continue;

      // If this nation is a human player, check if they still own at least 1 city
      if (!curNation.isAI) {
        const hasCities = Object.values(state.cities).some((c) => c.nationId === curId);
        if (!hasCities) {
          // Eliminated human nation -> skip automatically so room never softlocks
          if (removeHuman(state, curId) === 0) {
            room.status = 'finished';
            break;
          }
          continue;
        }
        break;
      }
    }
  }

  postChat(codeRaw, token, textRaw) {
    const code = String(codeRaw ?? '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    const player = room.players.get(token);
    if (!player) return { ok: false, error: 'Yetkisiz.' };
    const text = String(textRaw ?? '').trim().slice(0, 220);
    if (!text) return { ok: false, error: 'Boş mesaj.' };

    const msg = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: player.name,
      nationId: player.nationId,
      text,
      ts: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 60) room.chat.shift();
    room.updatedAt = Date.now();
    this.broadcast(room, 'chat', msg);
    return { ok: true, msg };
  }

  attachSSE(codeRaw, token, req, res) {
    const code = String(codeRaw ?? '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room || !room.players.has(token)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Oda veya oyuncu bulunamadı.' }));
      return;
    }

    const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
    });
    let zip = null;
    if (gzip) {
      zip = zlib.createGzip();
      zip.on('error', () => res.destroy());
      zip.pipe(res);
    }
    let ended = false;
    const client = {
      write(text) {
        if (ended) return;
        if (!zip) return res.write(text);
        zip.write(text);
        zip.flush(zlib.constants.Z_SYNC_FLUSH);
      },
      end() {
        ended = true;
        (zip ?? res).end();
        setTimeout(() => res.destroy(), 5000).unref(); // Karşı taraf çoktan gittiyse bağlantı açık kalmasın
      },
    };

    const player = room.players.get(token);
    player.connected = true;
    room.updatedAt = Date.now();
    if (room.mode === 'live' && room.status === 'playing' && !room.timer) this.beginLiveRound(room);
    const s = room.engine?.state;
    player.missed = 0;
    if (s && room.status === 'playing') {
      const mine = player.nationId;
      if (!s.humanNationIds.includes(mine) && Object.values(s.cities).some((c) => c.nationId === mine)) {
        restoreHuman(s, mine);
        player.ready = false;
        this.say(room, `👋 ${player.name} geri döndü ve ülkesinin yönetimini aldı.`, mine);
        this.broadcast(room, 'state', [], mine);
      }
      this.armTurn(room);
    }
    if (room.engine) {
      const secret = secretNations(room);
      if (!room.flat) room.flat = flattenShared(publicState(room.engine.state, secret));
      // Açık başka sekmesi yoksa farklar bu andan başlar
      if (!room.clients.has(token)) player.own = flattenOwn(room, token, secret);
    }

    if (!room.clients.has(token)) room.clients.set(token, new Set());
    const open = room.clients.get(token);
    open.add(client);
    // Telefonda ağ değişince eski akış bir süre açık görünür. Yenisini reddetmek yerine en eskisi kapatılır.
    if (open.size > MAX_STREAMS) {
      const [oldest] = open;
      open.delete(oldest);
      oldest.write('event: replaced\ndata: {}\n\n');
      oldest.end();
    }

    // Send immediate initial sync to the connecting client
    const initPayload = {
      room: this.serializeRoomFor(room, token),
      state: room.engine ? this.buildClientState(room, token) : null,
      rev: room.rev,
      visualEvents: [],
    };
    client.write(`event: sync\ndata: ${JSON.stringify(initPayload)}\n\n`);

    // Notify others that this player connected
    this.broadcast(room, 'room');

    const heartbeat = setInterval(() => {
      try {
        client.write('event: ping\ndata: {}\n\n'); // İstemci uzun süre ses duymazsa yeniden bağlanır
      } catch {
        clearInterval(heartbeat);
      }
    }, 10_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      zip?.destroy();
      const set = room.clients.get(token);
      if (set?.delete(client)) {
        if (set.size === 0) {
          room.clients.delete(token);
          player.connected = false;
          player.leftAt = Date.now();
          this.pauseIfEmpty(room);
          this.armTurn(room);
          const waitingOnHim = room.mode === 'live' && room.status === 'playing' && room.timer &&
            [...room.players.values()].some((p) => p.ready) && this.everyoneReady(room);
          if (waitingOnHim) this.finishLiveRound(room);
          else this.broadcast(room, 'room');
        }
      }
    });
  }

  broadcast(room, eventName, extra, actorNationId = null) {
    // Ortak durumun yalnızca son yayından beri değişen parçaları gönderilir
    let patchFor = null;
    if (eventName === 'state' && room.engine) {
      const secret = secretNations(room);
      const full = !room.flat;
      const next = flattenShared(publicState(room.engine.state, secret));
      const shared = diff(room.flat ?? new Map(), next);
      const sharedSet = entriesJson(shared.set);
      const sharedDel = shared.del.join(',');
      room.flat = next;
      room.rev++;
      patchFor = (token) => {
        const player = room.players.get(token);
        const mine = flattenOwn(room, token, secret);
        const own = ownDiff(shared, next, (full ? null : player.own) ?? new Map(), mine);
        player.own = mine;
        return `{"full":${full},"from":${room.rev - 1},"to":${room.rev},"set":[${joinParts(sharedSet, entriesJson(own.set))}],"del":[${joinParts(sharedDel, own.del.join(','))}]}`;
      };
    }
    for (const [viewerToken, sockets] of room.clients.entries()) {
      let payload;
      if (eventName === 'chat') {
        payload = { msg: extra, room: this.serializeRoomFor(room, viewerToken) };
      } else if (eventName === 'state') {
        payload = {
          room: this.serializeRoomFor(room, viewerToken),
          personal: room.engine ? this.personalState(room, viewerToken) : null,
          visualEvents: extra ?? [],
          actorNationId,
        };
      } else {
        payload = { room: this.serializeRoomFor(room, viewerToken) };
      }
      let json = JSON.stringify(payload);
      if (patchFor) json = `${json.slice(0, -1)},"patch":${patchFor(viewerToken)}}`;
      const line = `event: ${eventName}\ndata: ${json}\n\n`;
      for (const res of sockets) {
        try {
          res.write(line);
        } catch {
          // closed socket will be cleaned up on 'close'
        }
      }
    }
  }
}
