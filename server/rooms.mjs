import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../dist/core/engine.js';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { createRhineScenario } from '../dist/data/scenarios/rhineFrontier.js';
import { createQuickBattleScenario, createShortCampaignScenario } from '../dist/data/scenarios/v5Modes.js';
import { NATIONS, PLAYABLE_NATION_IDS } from '../dist/data/nations.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = path.join(__dirname, '..', 'data', 'rooms-snapshot.json');

const ALLOWED_ACTIONS = new Set([
  // Unit & Combat
  'moveUnit', 'attackUnit', 'attackCity', 'setUnitStance', 'embarkUnit',
  'useGeneralSkill', 'useArtilleryBarrage', 'buildRedoubt', 'repairRedoubt', 'improveRedoubt',
  'setUnitMarchOrder', 'clearUnitMarchOrder', 'createArmy', 'disbandArmy',
  'assignToArmy', 'removeFromArmy', 'setArmyMarchOrder', 'clearArmyMarchOrder',
  'assignGeneral', 'unassignGeneral', 'recruitUnit', 'moveUnitToReserve',
  'recallReserveUnit', 'disbandUnit', 'startUnitUpgrade',
  // Economy & Cities
  'startConstruction', 'demolishBuilding', 'setCityTax', 'setAllTax',
  'upgradeCity', 'setSpecialization', 'repairFort', 'upgradeShipyard',
  'queueNavalUnit', 'buildArtilleryFacility', 'upgradeArtilleryFacility',
  'repairArtilleryFacility', 'queueArtillery', 'buyFood', 'sellFood',
  'sendFoodAid', 'signFoodPact', 'setAutoDevelopCities',
  // Tech & Projects
  'startResearch', 'startProject', 'selectDoctrine', 'triggerHomelandDefense',
  // Diplomacy
  'declareWar', 'toggleTradePact', 'signNonAggression', 'toggleMilitaryAccess',
  'toggleAlliance', 'toggleGuarantee', 'sendEnvoy', 'sendSubsidy', 'toggleEmbargo',
  'initiateCrisis', 'resolveCrisis', 'sendUltimatum', 'callAllyToWar',
  'conveneCoalitionPeace', 'signPeace', 'respondToPendingOffer', 'chooseEventOption',
  // Turn
  'endTurn',
]);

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
  constructor(persistPath = SNAPSHOT_PATH) {
    this.rooms = new Map();
    this.persistPath = persistPath;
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
          engine = new GameEngine(r.engineState, true);
        }
        this.rooms.set(r.code, {
          code: r.code,
          hostToken: r.hostToken,
          scenario: r.scenario ?? 'grand_europe',
          difficulty: r.difficulty ?? 'normal',
          era: r.era ?? 1,
          status: r.status ?? 'lobby',
          players,
          engine,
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
      const maxIdle = room.status === 'playing' ? 1000 * 60 * 60 * 12 : 1000 * 60 * 45;
      if (!anyConnected && now - room.updatedAt > maxIdle) {
        this.rooms.delete(code);
      }
    }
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
        hostName: r.players.get(r.hostToken)?.name ?? 'Kurucu',
        playerCount: r.players.size,
        maxPlayers: getScenarioPlayableNations(r.scenario).length,
        createdAt: r.createdAt,
      }));
  }

  serializeRoomFor(room, viewerToken) {
    const me = room.players.get(viewerToken);
    const activeNationId = room.engine?.state.activeNationId ?? null;
    const activePlayer = activeNationId
      ? [...room.players.values()].find((p) => p.nationId === activeNationId)
      : null;

    return {
      code: room.code,
      scenario: room.scenario,
      difficulty: room.difficulty,
      era: room.era,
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
      })),
      activeNationId,
      activePlayerName: activePlayer?.name ?? null,
      isMyTurn: Boolean(room.status === 'playing' && me?.nationId && activeNationId === me.nationId),
      chat: room.chat.slice(-40),
    };
  }

  createRoom({ playerName, scenario = 'grand_europe', difficulty = 'normal', era = 1 }) {
    this.cleanupStaleRooms();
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
      };
    }

    if (room.status !== 'lobby') {
      return { ok: false, error: 'Bu sefer zaten başladı (yalnızca kayıtlı oyuncular geri bağlanabilir).' };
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

    room.engine = new GameEngine(initialState);
    room.status = 'playing';
    room.version++;
    room.updatedAt = Date.now();
    room.chat.push({
      id: `sys_${Date.now()}`,
      sender: 'Sistem',
      nationId: firstHuman,
      text: `⚔ Sefer başladı! İlk sıra: ${NATIONS[firstHuman]?.name ?? firstHuman}.`,
      ts: Date.now(),
    });

    this.broadcast(room, 'state', []);
    this.saveSnapshot();

    return {
      ok: true,
      room: this.serializeRoomFor(room, token),
      state: this.buildClientState(room, token),
    };
  }

  buildClientState(room, viewerToken) {
    if (!room.engine) return null;
    const me = room.players.get(viewerToken);
    // Shallow-clone top-level state so each client sees its own nation as playerNationId
    const s = room.engine.state;
    return {
      ...s,
      playerNationId: me?.nationId ?? s.playerNationId,
    };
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
    if (engine.state.activeNationId !== player.nationId) {
      const curName = NATIONS[engine.state.activeNationId]?.name ?? engine.state.activeNationId;
      return { ok: false, error: `Şu an sıra ${curName} devletinde.` };
    }

    // Ensure playerNationId matches the active human during server-side execution
    engine.state.playerNationId = player.nationId;
    engine.drainVisualEvents();

    let result;
    if (method === 'endTurn') {
      this.advanceToNextHuman(room);
      result = true;
    } else {
      const fn = engine[method];
      if (typeof fn !== 'function') {
        return { ok: false, error: `Metot bulunamadı: ${method}` };
      }
      result = fn.apply(engine, Array.isArray(args) ? args : []);
    }

    const visualEvents = engine.drainVisualEvents();
    if (engine.state.winnerNationId) {
      room.status = 'finished';
    }
    room.version++;
    room.updatedAt = Date.now();

    this.broadcast(room, 'state', visualEvents);
    if (method === 'endTurn' || room.status === 'finished') {
      this.saveSnapshot();
    }

    return {
      ok: true,
      result,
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
          curNation.isAI = true;
          continue;
        }
        state.playerNationId = curId;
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

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const player = room.players.get(token);
    player.connected = true;
    room.updatedAt = Date.now();

    if (!room.clients.has(token)) room.clients.set(token, new Set());
    room.clients.get(token).add(res);

    // Send immediate initial sync to the connecting client
    const initPayload = {
      room: this.serializeRoomFor(room, token),
      state: room.engine ? this.buildClientState(room, token) : null,
      visualEvents: [],
    };
    res.write(`event: sync\ndata: ${JSON.stringify(initPayload)}\n\n`);

    // Notify others that this player connected
    this.broadcast(room, 'room');

    const heartbeat = setInterval(() => {
      try {
        res.write(`: ping\n\n`);
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const set = room.clients.get(token);
      if (set) {
        set.delete(res);
        if (set.size === 0) {
          room.clients.delete(token);
          player.connected = false;
          this.broadcast(room, 'room');
        }
      }
    });
  }

  broadcast(room, eventName, extra) {
    for (const [viewerToken, sockets] of room.clients.entries()) {
      let payload;
      if (eventName === 'chat') {
        payload = { msg: extra, room: this.serializeRoomFor(room, viewerToken) };
      } else if (eventName === 'state') {
        payload = {
          room: this.serializeRoomFor(room, viewerToken),
          state: room.engine ? this.buildClientState(room, viewerToken) : null,
          visualEvents: extra ?? [],
        };
      } else {
        payload = { room: this.serializeRoomFor(room, viewerToken) };
      }
      const line = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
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
