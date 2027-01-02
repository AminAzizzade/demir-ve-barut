import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RoomManager } from '../server/rooms.mjs';
import { GameEngine } from '../dist/core/engine.js';
import { deliverOffer } from '../dist/core/systems/players.js';
import { canResearchTech, getAvailableTechsForNation } from '../dist/core/systems/tech.js';
import { ONLINE_ACTIONS } from '../dist/net/onlineActions.js';
import { applyStatePatch } from '../dist/net/statePatch.js';
import { getRelation } from '../dist/core/systems/diplomacy.js';
import { escapeHtml } from '../dist/ui/html.js';

test('Online Çok Oyunculu: oda kurma, katılma, ülke çakışma engeli, sıra kontrolü, AI geçişi ve geri bağlanma', () => {
  const mgr = new RoomManager(null); // in-memory test (no disk snapshot)

  // 1) Kurucu oda kurar (Ren Sınırı 1806: Prusya vs Fransa)
  const created = mgr.createRoom({
    playerName: 'Ahmet',
    scenario: 'rhine_1806',
    difficulty: 'normal',
    era: 1,
  });
  assert.equal(created.ok, true);
  assert.equal(created.code.length, 6);
  const { code, token: hostToken } = created;
  assert.equal(mgr.listOpenRooms().length, 1);

  // 2) 2. oyuncu katılır
  const joined = mgr.joinRoom(code, { playerName: 'Mehmet' });
  assert.equal(joined.ok, true);
  const guestToken = joined.token;
  assert.notEqual(joined.room.myNationId, created.room.myNationId);

  // 3) Ülke çakışma engeli: 2. oyuncu kurucunun ülkesini seçemez
  const conflict = mgr.selectNation(code, guestToken, created.room.myNationId);
  assert.equal(conflict.ok, false);

  // 4) Kurucu olmayan seferi başlatamaz; kurucu başlatınca oyun başlar
  assert.equal(mgr.startGame(code, guestToken).ok, false);
  const started = mgr.startGame(code, hostToken);
  assert.equal(started.ok, true);
  assert.equal(started.room.status, 'playing');

  // 5) Sıra kontrolü: sırası olmayan oyuncu hamle yapamaz
  const firstActive = started.room.activeNationId;
  const activeToken = started.room.myNationId === firstActive ? hostToken : guestToken;
  const waitingToken = activeToken === hostToken ? guestToken : hostToken;

  const wrongTurn = mgr.handleAction(code, waitingToken, 'endTurn', []);
  assert.equal(wrongTurn.ok, false);

  // 6) Sırası gelen oyuncu tur bitirince sıra diğer insan oyuncuya geçer
  const endRes = mgr.handleAction(code, activeToken, 'endTurn', []);
  assert.equal(endRes.ok, true);
  assert.notEqual(endRes.room.activeNationId, firstActive);

  // 7) Kopan oyuncu token ile oyun ortasında kaldığı yerden geri bağlanabilir
  const recon = mgr.joinRoom(code, { playerName: 'Mehmet', token: guestToken });
  assert.equal(recon.ok, true);
  assert.equal(recon.reconnected, true);
  assert.ok(recon.state);

  // 8) Oda içi sohbet çalışır
  const chatRes = mgr.postChat(code, hostToken, 'Selam, hamle sende!');
  assert.equal(chatRes.ok, true);
  assert.equal(chatRes.msg.sender, 'Ahmet');
});

function startRoom(playerNames, scenario = 'grand_europe', mode = 'turn', options = {}) {
  const mgr = new RoomManager(null, options);
  const host = mgr.createRoom({ playerName: playerNames[0], scenario, mode });
  const tokens = [host.token];
  for (const playerName of playerNames.slice(1)) tokens.push(mgr.joinRoom(host.code, { playerName }).token);
  assert.equal(mgr.startGame(host.code, host.token).ok, true);
  const room = mgr.rooms.get(host.code);
  const nationOf = (token) => room.players.get(token).nationId;
  return {
    mgr, room, tokens, nationOf,
    state: room.engine.state,
    active: () => tokens.find((t) => nationOf(t) === room.engine.state.activeNationId),
    act: (token, method, ...args) => mgr.handleAction(host.code, token, method, args),
  };
}
const tradeOffer = (from) => ({ id: 'test_offer', fromNationId: from, kind: 'trade', title: 'Ticaret', message: 'Test' });

test('Online komut listesindeki her ad motorda vardır', () => {
  for (const name of ONLINE_ACTIONS) assert.equal(typeof GameEngine.prototype[name], 'function', name);
});

test('Arayüzün motoru değiştiren çağrılarının hepsi online listesindedir', () => {
  const local = new Set(['serialize', 'drainVisualEvents', 'canEmbarkUnit']);
  for (const file of ['main.ts', 'ui/council.ts']) {
    const source = fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    for (const [, name] of source.matchAll(/\b(?:engine|game)\.(\w+)\(/g)) {
      assert.ok(local.has(name) || ONLINE_ACTIONS.includes(name), `${file}: ${name}`);
    }
  }
});

test('Online araştırma, birlik düzeni, vergi ve ordu komutları sunucudaki oyunu değiştirir', () => {
  const g = startRoom(['Ahmet', 'Mehmet']);
  const me = g.active(), id = g.nationOf(me), nation = g.state.nations[id];
  nation.gold = 5000;
  nation.activeResearch = null;
  const tech = getAvailableTechsForNation(id).find((t) => canResearchTech(g.state, id, t.id));
  assert.equal(g.act(me, 'researchTech', tech.id).result, true);
  assert.equal(nation.activeResearch.techId, tech.id);
  assert.equal(g.act(me, 'setAllCitiesTax', 'war').result, true);
  const commander = Object.values(g.state.units).find((u) => u.nationId === id && u.generalId);
  assert.equal(g.act(me, 'setStance', commander.id, 'march').result, true);
  assert.equal(g.act(me, 'setStance', commander.id, 'uydurma').ok, false);
  assert.equal(commander.stance, 'march');
  const army = g.act(me, 'createArmy', commander.id, 'Birinci Ordu').result;
  assert.equal(g.act(me, 'renameArmy', army.id, 'Muhafızlar').result, true);
  assert.equal(g.act(me, 'setArmyOption', army.id, 'formation', 'siege').result, true);
  assert.equal(g.act(me, 'setArmyOption', army.id, 'nationId', 'france').result, false);
  assert.deepEqual([g.state.armies[army.id].name, g.state.armies[army.id].formation], ['Muhafızlar', 'siege']);
  assert.equal(g.act(me, 'disbandArmy', army.id).result, true);
  assert.equal(g.state.armies[army.id], undefined);
});

test('Teklif yalnızca alıcısına görünür ve yanıtlanana kadar sadece onun turunu bekletir', () => {
  const g = startRoom(['Ahmet', 'Mehmet']);
  const first = g.active(), second = g.tokens.find((t) => t !== first);
  const seen = (token) => g.mgr.buildClientState(g.room, token).pendingOffer?.id ?? null;
  deliverOffer(g.state, g.nationOf(second), tradeOffer('spain'));
  assert.deepEqual([seen(first), seen(second)], [null, null]);
  assert.equal(g.mgr.buildClientState(g.room, first).inboxes, undefined);

  assert.equal(g.act(first, 'endTurn').ok, true);
  assert.equal(g.active(), second);
  assert.deepEqual([seen(first), seen(second)], [null, 'test_offer']);
  const blocked = g.act(second, 'endTurn');
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /teklifi yanıtlayın/);
  assert.equal(g.act(second, 'respondToOffer', false).result, true);
  while (g.state.activeEvent) g.act(second, 'resolveEvent', g.state.activeEvent.choices[0].id);
  assert.equal(g.act(second, 'endTurn').ok, true);
  assert.equal(g.active(), first);
});

test('Elenen oyuncunun bekleyen kararı diğerlerini kilitlemez', () => {
  const g = startRoom(['Ahmet', 'Mehmet']);
  const first = g.active(), second = g.tokens.find((t) => t !== first), lost = g.nationOf(second);
  deliverOffer(g.state, lost, tradeOffer('spain'));
  for (const c of Object.values(g.state.cities)) if (c.nationId === lost) c.nationId = 'russia';
  assert.equal(g.act(first, 'endTurn').ok, true);
  assert.equal(g.active(), first);
  assert.deepEqual(g.state.humanNationIds, [g.nationOf(first)]);
  assert.equal(g.state.nations[lost].isAI, true);
});

test('Üç oyunculu Büyük Avrupa 35 tur boyunca kilitlenmeden ilerler', () => {
  const g = startRoom(['Ahmet', 'Mehmet', 'Ayşe']);
  const answered = new Set();
  let steps = 0;
  while (g.state.turn <= 35 && g.room.status === 'playing') {
    assert.ok(++steps < 2000, `Tur ${g.state.turn} ilerlemiyor`);
    const me = g.active(), id = g.nationOf(me), s = g.state;
    assert.equal(s.playerNationId, id);
    let res;
    if (s.activeEvent) res = g.act(me, 'resolveEvent', s.activeEvent.choices[0].id);
    else if (s.pendingOffer) {
      answered.add(id);
      assert.notEqual(s.pendingOffer.fromNationId, id);
      res = g.act(me, 'respondToOffer', false);
    } else if (s.pendingCrisis) {
      assert.equal(s.pendingCrisis.targetId, id);
      res = g.act(me, 'respondCrisis', s.pendingCrisis.id, 'reject');
    } else res = g.act(me, 'endTurn');
    assert.equal(res.ok, true, res.error);
  }
  assert.ok(answered.size >= 2, 'Teklifler birden fazla oyuncuya ulaşmalı');
});

test('Sunucu yalnızca oyun dosyalarını verir ve bozuk adreste çökmez', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
  });
  const status = (path) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  try {
    await once(child.stdout, 'data');
    assert.equal(await status('//'), 400);
    for (const path of ['/', '/dist/main.js?v=1', '/src/style.css', '/assets/divan/crest.webp', '/healthz'])
      assert.equal(await status(path), 200, path);
    for (const path of ['/data/rooms-snapshot.json', '/server/rooms.mjs', '/server.mjs', '/package.json', '/.git/config',
      '/dist/../package.json', '/dist/%2e%2e/package.json', '/src/main.ts'])
      assert.equal(await status(path), 404, path);
  } finally {
    child.kill();
  }
});

test('Oyuncu metinleri HTML olarak çalışmaz', () => {
  assert.equal(escapeHtml(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
});

// ===== CANLI MOD =====
function startLive(playerNames, options, scenario = 'grand_europe') {
  const g = startRoom(playerNames, scenario, 'live', options);
  for (const t of g.tokens) g.room.players.get(t).connected = true;
  return g;
}
const view = (g, token) => g.mgr.buildClientState(g.room, token);
function answerAll(g, token) {
  for (let i = 0; i < 10; i++) {
    const v = view(g, token);
    if (v.activeEvent) g.act(token, 'resolveEvent', v.activeEvent.choices[0].id);
    else if (v.pendingOffer) g.act(token, 'respondToOffer', false);
    else if (v.pendingCrisis) {
      assert.equal(v.pendingCrisis.targetId, g.nationOf(token));
      g.act(token, 'respondCrisis', v.pendingCrisis.id, 'reject');
    } else return;
  }
}

test('Canlı: herkes aynı turda hamle yapar, tur herkes hazır olunca kapanır', () => {
  const g = startLive(['Ahmet', 'Mehmet', 'Ayşe']);
  for (const t of [...g.tokens, ...g.tokens]) {
    const id = g.nationOf(t), unit = Object.values(g.state.units).find((u) => u.nationId === id && !u.hasAttacked);
    assert.equal(g.act(t, 'renameUnit', unit.id, 'Alay').result, true);
    assert.equal(view(g, t).activeNationId, id);
    assert.equal(view(g, t).playerNationId, id);
  }
  const [a, b, c] = g.tokens;
  const foreign = Object.values(g.state.units).find((u) => u.nationId === g.nationOf(b));
  assert.notEqual(g.act(a, 'renameUnit', foreign.id, 'Çalıntı').result, true);

  assert.equal(g.act(a, 'endTurn').ok, true);
  assert.equal(g.act(a, 'setAllCitiesTax', 'war').ok, false, 'Hazır oyuncu hamle yapamaz');
  assert.equal(g.act(b, 'setAllCitiesTax', 'war').ok, true);
  g.act(b, 'endTurn');
  assert.equal(g.state.turn, 1);
  g.act(c, 'endTurn');
  assert.equal(g.state.turn, 2);
  assert.ok(g.tokens.every((t) => g.mgr.serializeRoomFor(g.room, t).isMyTurn));
  clearTimeout(g.room.timer);
});

test('Canlı: kopan oyuncu beklenmez, oda boşalınca süre durur', () => {
  const g = startLive(['Ahmet', 'Mehmet']);
  const [a, b] = g.tokens;
  g.room.players.get(b).connected = false;
  g.act(a, 'endTurn');
  assert.equal(g.state.turn, 2);
  g.room.players.get(a).connected = false;
  g.mgr.pauseIfEmpty(g.room);
  assert.equal(g.room.timer, null);
  assert.equal(g.mgr.serializeRoomFor(g.room, a).roundMsLeft, null);
});

test('Canlı: süre dolunca yanıtsız teklif reddedilir ve tur kendiliğinden geçer', async () => {
  const g = startLive(['Ahmet', 'Mehmet'], { liveRoundMs: 60 }, 'rhine_1806');
  const offered = g.tokens[1];
  deliverOffer(g.state, g.nationOf(offered), tradeOffer(g.nationOf(g.tokens[0])));
  assert.equal(view(g, offered).pendingOffer.id, 'test_offer');
  assert.equal(view(g, g.tokens[0]).pendingOffer, null);
  assert.equal(g.act(offered, 'endTurn').ok, false);
  await new Promise((r) => setTimeout(r, 100));
  clearTimeout(g.room.timer);
  assert.ok(g.state.turn >= 2);
  assert.notEqual(view(g, offered).pendingOffer?.id, 'test_offer');
});

test('Canlı: bir turda her ülke tam bir kez gelir ve hareket hakkı kazanır', () => {
  const g = startLive(['Ahmet', 'Mehmet']);
  const starts = [];
  const engine = g.room.engine, original = engine.startTurnFor;
  engine.startTurnFor = function (id) { starts.push(id); return original.call(this, id); };
  for (const t of g.tokens) { answerAll(g, t); g.act(t, 'endTurn'); }
  clearTimeout(g.room.timer);
  assert.deepEqual([...starts].sort(), [...g.state.turnOrder].sort());
  for (const t of g.tokens) {
    const u = Object.values(g.state.units).filter((x) => x.nationId === g.nationOf(t) && x.stance === 'line' && !x.upgradingTo);
    assert.ok(u.some((x) => x.mpLeft > 0));
  }
});

test('Canlı: 7 oyunculu Büyük Avrupa 40 turda biter, farklardan kurulan durum sunucuyla aynı kalır', () => {
  const g = startLive(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  const watcher = g.tokens[3];
  const raw = {};
  let rev = 0, biggest = 0;
  g.room.clients.set(watcher, new Set([{ write(text) {
    const [head, data] = text.split('\n');
    if (head !== 'event: state') return;
    const msg = JSON.parse(data.slice(6));
    assert.equal(msg.patch.from, rev);
    if (msg.patch.full) assert.equal(rev, 0);
    else biggest = Math.max(biggest, data.length);
    applyStatePatch(raw, msg.patch);
    Object.assign(raw, msg.personal);
    rev = msg.patch.to;
  } }]));
  g.room.flat = null; g.room.rev = 0;
  for (let round = 0; round < 60 && g.room.status === 'playing'; round++) {
    const before = g.state.turn;
    for (const t of g.tokens) {
      if (!g.state.humanNationIds.includes(g.nationOf(t))) continue;
      if (g.room.status !== 'playing') break;
      answerAll(g, t);
      const res = g.act(t, 'endTurn');
      assert.equal(res.ok, true, res.error);
    }
    assert.ok(g.state.turn > before || g.room.status === 'finished', `Tur ${before} ilerlemiyor`);
    if (round % 10 === 0) assert.deepEqual(raw, JSON.parse(JSON.stringify(view(g, watcher))));
  }
  clearTimeout(g.room.timer);
  assert.equal(g.room.status, 'finished');
  assert.ok(g.state.winnerNationId);
  assert.deepEqual(raw, JSON.parse(JSON.stringify(view(g, watcher))));
  assert.ok(biggest < 250_000, `En büyük fark ${biggest}`);
});

// ===== SIRA TABANLI: OYUNCULAR ARASI ONAY =====
function pair(mode = 'turn') {
  const g = startRoom(['Ahmet', 'Mehmet'], 'grand_europe', mode);
  const a = g.active() ?? g.tokens[0], b = g.tokens.find((t) => t !== a);
  const A = g.nationOf(a), B = g.nationOf(b);
  const rel = getRelation(g.state, A, B);
  Object.assign(rel, { atWar: false, allied: false, tradePact: false, militaryAccess: false, truceTurns: 0, nonAggressionTurns: 0, warScar: 0, lastActionTurn: -1 });
  g.state.coalition = null;
  return { ...g, a, b, A, B, rel };
}
/** Sırayı karşı oyuncuya geçirir ve önüne gelen olayları kapatır. */
function passTo(g, from, to) {
  answerAll(g, from);
  assert.equal(g.act(from, 'endTurn').ok, true);
  assert.equal(g.active(), to);
  while (g.state.activeEvent) g.act(to, 'resolveEvent', g.state.activeEvent.choices[0].id);
}
function answerFrom(g, token, sender, accept) {
  for (let i = 0; i < 10 && g.state.pendingOffer; i++) {
    const mine = g.state.pendingOffer.fromHuman && g.state.pendingOffer.fromNationId === sender;
    const res = g.act(token, 'respondToOffer', mine ? accept : false);
    if (mine) return res;
  }
  assert.fail('Oyuncunun teklifi gelmedi');
}

test('Oyuncular arası ticaret, ittifak, saldırmazlık ve geçiş yalnızca karşı oyuncu kabul edince başlar', () => {
  for (const [method, active] of [
    ['toggleTradePact', (r) => r.tradePact], ['toggleAlliance', (r) => r.allied],
    ['signNonAggression', (r) => r.nonAggressionTurns > 0], ['toggleMilitaryAccess', (r) => r.militaryAccess],
  ]) {
    for (const accept of [true, false]) {
      const g = pair();
      for (const r of Object.values(g.state.relations)) r.tradePact = false;
      assert.equal(g.act(g.a, method, g.B).result, 'sent', method);
      assert.equal(Boolean(active(g.rel)), false, method);
      assert.equal(g.act(g.a, method, g.B).result, false, 'Aynı teklif iki kez gönderilmez');
      assert.equal(JSON.stringify(view(g, g.a)).includes('test_offer') || 'offerQueue' in view(g, g.a), false);
      passTo(g, g.a, g.b);
      assert.equal(answerFrom(g, g.b, g.A, accept).result, true, method);
      assert.equal(Boolean(active(g.rel)), accept, `${method} ${accept}`);
    }
  }
});

test('Barış şartları onaysız imzalanmaz, kabul edilince uygulanır', () => {
  for (const accept of [false, true]) {
    const g = pair();
    Object.assign(g.rel, { atWar: true, warTurns: 8, warScore: g.rel.nationA === g.A ? 60 : -60 });
    g.state.nations[g.B].overlordId = null;
    g.state.nations[g.A].overlordId = null;
    assert.equal(g.act(g.a, 'signPeace', g.B, ['loot']).result, 'sent');
    assert.equal(g.rel.atWar, true);
    passTo(g, g.a, g.b);
    g.rel.warScore = g.rel.nationA === g.A ? 60 : -60;
    answerFrom(g, g.b, g.A, accept);
    assert.equal(g.rel.atWar, !accept);
  }
});

test('Ültimatomun sonucunu karşı oyuncu belirler', () => {
  for (const accept of [true, false]) {
    const g = pair();
    const res = g.act(g.a, 'sendUltimatum', g.B, 'tribute').result;
    assert.equal(res.sent, true);
    assert.equal(g.rel.atWar, false);
    passTo(g, g.a, g.b);
    const gold = g.state.nations[g.B].gold;
    assert.equal(answerFrom(g, g.b, g.A, accept).result, true);
    assert.equal(g.rel.atWar, !accept);
    if (accept) assert.ok(g.state.nations[g.B].gold < gold);
  }
});

test('Müttefik oyuncu savaşa kendi kararıyla katılır, birden fazla teklif sırayla gelir', () => {
  const g = pair();
  const enemy = g.state.turnOrder.find((id) => id !== g.A && id !== g.B && !getRelation(g.state, id, g.B).allied);
  g.rel.allied = true;
  getRelation(g.state, g.A, enemy).atWar = true;
  const br = getRelation(g.state, g.B, enemy);
  Object.assign(br, { atWar: false, truceTurns: 0, nonAggressionTurns: 0 });
  for (const r of Object.values(g.state.relations)) r.tradePact = false;
  assert.equal(g.act(g.a, 'toggleTradePact', g.B).result, 'sent');
  assert.equal(g.act(g.a, 'callAlly', g.B, enemy).result.sent, true);
  assert.equal(br.atWar, false);
  passTo(g, g.a, g.b);
  const seen = [];
  while (g.state.pendingOffer) {
    if (g.state.pendingOffer.fromHuman) seen.push(g.state.pendingOffer.kind);
    g.act(g.b, 'respondToOffer', false);
  }
  assert.deepEqual(seen.sort(), ['call_to_arms', 'trade']);
  assert.equal(br.atWar, false);
  assert.equal(g.act(g.b, 'endTurn').ok, true);
});

// ===== SIRA TABANLI: SÜRE VE KOPAN OYUNCU =====
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('Kopan oyuncunun yerine yapay zekâ geçer, dönünce ülkesini geri alır', async () => {
  const g = startRoom(['Ahmet', 'Mehmet', 'Ayşe'], 'grand_europe', 'turn', { awayMs: 40 });
  const a = g.active(), A = g.nationOf(a);
  for (const t of g.tokens) g.room.players.get(t).connected = t !== a;
  g.mgr.armTurn(g.room);
  await wait(900);
  assert.notEqual(g.active(), a);
  assert.equal(g.state.nations[A].isAI, true);
  assert.deepEqual(g.state.humanNationIds.includes(A), false);
  assert.equal(g.mgr.serializeRoomFor(g.room, a).players.find((p) => p.isMe).bot, true);

  const fake = { writeHead() {}, write() {}, end() {} };
  const req = { headers: {}, handlers: {}, on(name, fn) { this.handlers[name] = fn; } };
  g.mgr.attachSSE(g.room.code, a, req, fake);
  assert.equal(g.state.nations[A].isAI, false);
  for (let i = 0; i < 3 && g.active() !== a; i++) { const t = g.active(); answerAll(g, t); g.act(t, 'endTurn'); }
  assert.equal(g.active(), a);
  assert.equal(g.act(a, 'setAllCitiesTax', 'war').ok, true);
  req.handlers.close();
  for (const t of g.tokens) g.room.players.get(t).connected = false;
  g.mgr.armTurn(g.room);
  assert.equal(g.room.timer, null, 'Kimse yokken süre durur');
});

test('Tur süresi dolunca sıra geçer, sınırsız seçilirse süre işlemez', async () => {
  const g = startRoom(['Ahmet', 'Mehmet'], 'rhine_1806');
  for (const t of g.tokens) g.room.players.get(t).connected = true;
  const first = g.active();
  g.room.turnLimit = 0.03;
  g.mgr.armTurn(g.room, true);
  await wait(45);
  assert.notEqual(g.active(), first);
  assert.equal(g.state.nations[g.nationOf(first)].isAI, false, 'Bağlı oyuncunun ülkesi elinden alınmaz');
  g.room.turnLimit = 0;
  g.mgr.armTurn(g.room, true);
  assert.equal(g.room.timer, null);
  assert.equal(g.mgr.createRoom({ playerName: 'X', turnLimit: 7 }).ok, false);
});

// ===== HEMEN OYNA =====
function quickLobby(options) {
  const mgr = new RoomManager(null, options);
  const enter = (playerName, extra = {}) => {
    const r = mgr.quickPlay({ playerName, ...extra });
    if (r.ok) mgr.rooms.get(r.code).players.get(r.token).connected = true;
    return r;
  };
  return { mgr, enter };
}
const stopAll = (mgr) => { for (const r of mgr.rooms.values()) clearTimeout(r.timer); };

test('Hemen Oyna: ilk oyuncu maç açar, sonrakiler aynı maçta farklı ülkeleri devralır, 8. oyuncuya yeni maç açılır', () => {
  const { mgr, enter } = quickLobby();
  const players = Array.from({ length: 8 }, (_, i) => enter(`Oyuncu ${i + 1}`));
  assert.ok(players.every((p) => p.ok));
  const first = players.slice(0, 7);
  assert.equal(new Set(first.map((p) => p.code)).size, 1);
  assert.notEqual(players[7].code, first[0].code);
  const room = mgr.rooms.get(first[0].code);
  const nations = first.map((p) => room.players.get(p.token).nationId);
  assert.equal(new Set(nations).size, 7);
  assert.deepEqual([...room.engine.state.humanNationIds].sort(), [...nations].sort());
  for (const p of first) {
    const id = room.players.get(p.token).nationId;
    assert.equal(room.engine.state.nations[id].isAI, false);
    assert.equal(p.state.playerNationId, id);
    assert.equal(mgr.handleAction(p.code, p.token, 'setAllCitiesTax', ['war']).ok, true);
  }
  stopAll(mgr);
});

test('Hemen Oyna: arkadaş odalarına ve bitmek üzere olan maçlara girilmez', () => {
  const { mgr, enter } = quickLobby();
  const priv = mgr.createRoom({ playerName: 'Ev sahibi', mode: 'live' });
  mgr.startGame(priv.code, priv.token);
  mgr.rooms.get(priv.code).players.get(priv.token).connected = true;
  const a = enter('A');
  assert.notEqual(a.code, priv.code);
  mgr.rooms.get(a.code).engine.state.turn = 31;
  assert.notEqual(enter('B').code, a.code);
  stopAll(mgr);
});

test('Hemen Oyna: yarım kalan maça dönülür, bırakılan ülke yapay zekâya geçer ve yeniden verilir', () => {
  const { mgr, enter } = quickLobby();
  const a = enter('A'), b = enter('B');
  const room = mgr.rooms.get(a.code), B = room.players.get(b.token).nationId;
  const back = enter('B', { code: b.code, token: b.token });
  assert.deepEqual([back.code, back.token], [b.code, b.token]);
  assert.equal(room.players.size, 2);

  assert.equal(mgr.leaveQuick(b.code, b.token).ok, true);
  assert.equal(room.engine.state.nations[B].isAI, true);
  assert.equal(mgr.handleAction(b.code, b.token, 'endTurn', []).ok, false);
  const c = enter('C');
  assert.equal(c.code, a.code);
  assert.equal(c.reconnected, undefined);

  mgr.leaveQuick(c.code, c.token);
  mgr.leaveQuick(a.code, a.token);
  assert.equal(mgr.rooms.has(a.code), false, 'Boşalan maç silinir');
  stopAll(mgr);
});

test('Hemen Oyna: kopan oyuncunun ülkesi 2 tur sonra yapay zekâya geçer, 5 dakika ona ayrılır', () => {
  const { mgr, enter } = quickLobby();
  const a = enter('A'), b = enter('B');
  const room = mgr.rooms.get(a.code), s = room.engine.state, gone = room.players.get(b.token), B = gone.nationId;
  gone.connected = false;
  gone.leftAt = Date.now();
  for (let i = 0; i < 2; i++) {
    answerAll({ mgr, room, act: (t, m, ...args) => mgr.handleAction(a.code, t, m, args), nationOf: (t) => room.players.get(t).nationId }, a.token);
    assert.equal(mgr.handleAction(a.code, a.token, 'endTurn', []).ok, true);
  }
  assert.equal(s.nations[B].isAI, true);
  assert.equal(mgr.freeNations(room).includes(B), false);
  gone.leftAt -= 6 * 60_000;
  assert.equal(mgr.freeNations(room).includes(B), Object.values(s.cities).some((c) => c.nationId === B));
  stopAll(mgr);
});

test('Başlamış arkadaş maçına kodla girilir, biten maça girilmez', () => {
  for (const mode of ['live', 'turn']) {
    const g = startRoom(['Ahmet'], 'grand_europe', mode);
    const late = g.mgr.joinRoom(g.room.code, { playerName: 'Geç kalan' });
    assert.equal(late.ok, true);
    assert.equal(g.state.humanNationIds.length, 2);
    clearTimeout(g.room.timer);
    g.room.status = 'finished';
    assert.equal(g.mgr.joinRoom(g.room.code, { playerName: 'X' }).ok, false);
  }
});

test('Dönen oyuncunun ülkesini geri aldığı, diğer oyuncuların ekranına da hemen ulaşır', () => {
  const g = startLive(['Ahmet', 'Mehmet', 'Ayşe']);
  const [a, b] = g.tokens;
  const connect = (token) => {
    const raw = {};
    const res = { writeHead() {}, write(text) {
      const [head, data] = text.split('\n');
      const msg = data ? JSON.parse(data.slice(6)) : null;
      if (head === 'event: sync') Object.assign(raw, msg.state);
      if (head === 'event: state') { applyStatePatch(raw, msg.patch); Object.assign(raw, msg.personal); }
    } };
    const req = { headers: {}, on(_name, fn) { req.close = fn; } };
    g.mgr.attachSSE(g.room.code, token, req, res);
    return { raw, close: () => req.close() };
  };
  const watcher = connect(a), other = connect(g.tokens[2]), leaver = connect(b);
  let back = null;
  try {
    leaver.close();
    for (let i = 0; i < 2; i++) g.mgr.finishLiveRound(g.room);
    assert.ok(!watcher.raw.humanNationIds.includes(g.nationOf(b)));
    back = connect(b);
    clearTimeout(g.room.timer);
    for (const [client, token] of [[watcher, a], [back, b]]) {
      assert.deepEqual(client.raw, JSON.parse(JSON.stringify(view(g, token))));
    }
  } finally {
    for (const c of [watcher, other, back]) c?.close();
    clearTimeout(g.room.timer);
  }
});

test('İstemci maç sürerken sunucuyu uyanık tutar, lobide ve maçtan çıkınca istek göndermez', async () => {
  const { MultiplayerClient, KEEP_AWAKE_MS } = await import('../dist/net/multiplayer.js');
  assert.ok(KEEP_AWAKE_MS <= 5 * 60_000, 'Render 15 dakikada uyur, bir iki istek kaçsa da yetişmeli');
  const oldFetch = globalThis.fetch;
  const sent = [];
  let tick;
  globalThis.window = { setInterval: (fn, ms) => { if (ms === KEEP_AWAKE_MS) tick = fn; }, addEventListener() {} };
  globalThis.fetch = async (url) => { sent.push(url); throw new Error('bağlantı yok'); };
  try {
    const noop = () => {};
    const client = new MultiplayerClient({ onRoom: noop, onState: noop, onChat: noop, onConnectionChange: noop, onRoomLost: noop });
    tick();
    Object.assign(client, { code: 'ABCDEF', token: 't', room: { status: 'lobby' } });
    tick();
    assert.deepEqual(sent, []);
    client.room.status = 'playing';
    tick();
    assert.deepEqual(sent, ['/healthz']);
    client.room.status = 'finished';
    tick();
    client.room.status = 'playing';
    client.disconnect();
    tick();
    assert.equal(sent.length, 1);
    await wait(5); // Başarısız istek hata olarak yükselmemeli
  } finally {
    globalThis.fetch = oldFetch;
    delete globalThis.window;
  }
});

test('İstemci kopan bağlantıyı fark eder, oyuncuya bildirir ve kendisi yeniden bağlanır', async () => {
  const { MultiplayerClient, KEEP_AWAKE_MS, SILENCE_MS } = await import('../dist/net/multiplayer.js');
  const oldNow = Date.now, oldSource = globalThis.EventSource;
  const streams = [], on = {}, changes = [];
  let watch, now = 1_000_000;
  Date.now = () => now;
  globalThis.window = { setInterval: (fn, ms) => { if (ms !== KEEP_AWAKE_MS) watch = fn; }, addEventListener: (name, fn) => { on[name] = fn; } };
  globalThis.EventSource = class {
    constructor() { this.on = {}; streams.push(this); }
    addEventListener(name, fn) { (this.on[name] ??= []).push(fn); }
    emit(name, data = {}) { for (const fn of this.on[name]) fn({ data: JSON.stringify(data) }); }
    close() { this.closed = true; }
  };
  try {
    const noop = () => {};
    const client = new MultiplayerClient({ onRoom: noop, onState: noop, onChat: noop, onConnectionChange: (ok) => changes.push(ok), onRoomLost: noop, onReplaced: () => changes.push('sekme') });
    watch(); on.offline(); on.online();
    assert.equal(streams.length, 0, 'Maçta değilken bağlanmaz');
    Object.assign(client, { code: 'ABCDEF', token: 't', room: { status: 'playing' } });
    client.connectStream();
    streams[0].onopen();
    now += SILENCE_MS - 1000; streams[0].emit('ping');
    now += SILENCE_MS - 1000; watch();
    assert.equal(streams.length, 1, 'Ses geldiği sürece bağlantı sürer');
    now += 2000; watch();
    assert.equal(client.lost, true);
    assert.equal(streams[0].closed, true);
    streams[1].onopen();
    assert.equal(client.lost, false);
    on.offline();
    assert.equal(client.lost, true);
    on.online();
    streams[2].onopen();
    assert.deepEqual(changes, [true, false, true, false, false, true]);
    streams[2].emit('replaced');
    assert.equal(client.isActive(), false);
    assert.equal(changes.at(-1), 'sekme');
    assert.equal(streams.length, 3);
  } finally {
    Date.now = oldNow;
    globalThis.EventSource = oldSource;
    delete globalThis.window;
  }
});

test('komut, yeni durum ekrana gelmeden bitmiş sayılmaz', async () => {
  const { MultiplayerClient } = await import('../dist/net/multiplayer.js');
  const oldFetch = globalThis.fetch, oldSource = globalThis.EventSource;
  let stream, rev = 1;
  const room = { code: 'ABCDEF', status: 'playing' };
  globalThis.window = { setInterval() {}, addEventListener() {} };
  globalThis.EventSource = class {
    constructor() { this.on = {}; stream = this; }
    addEventListener(name, fn) { (this.on[name] ??= []).push(fn); }
    close() {}
    send(name, data) { for (const fn of this.on[name] ?? []) fn({ data: JSON.stringify(data) }); }
  };
  globalThis.fetch = async (url) => ({
    status: 200,
    json: async () => url.endsWith('/join')
      ? { ok: true, code: 'ABCDEF', token: 't', room, state: { turn: 1 }, rev: 1 }
      : { ok: true, result: true, rev },
  });
  try {
    const mp = new MultiplayerClient({ onRoom() {}, onState() {}, onChat() {}, onConnectionChange() {}, onRoomLost() {}, onReplaced() {} });
    await mp.joinRoom('ABCDEF', 'Ali');
    rev = 2;
    let done = false;
    const action = mp.sendAction('endTurn').then((r) => { done = true; return r; });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(done, false, 'yeni durum gelmeden ikinci basışa izin verildi');
    stream.send('state', { room, personal: {}, patch: { full: false, from: 1, to: 2, set: [], del: [] } });
    assert.equal((await action).ok, true);

    // Durum zaten gelmişse beklemez
    const start = Date.now();
    await mp.sendAction('endTurn');
    assert.ok(Date.now() - start < 500);

    // Akış susmuşsa düğme sonsuza kadar kilitli kalmaz
    rev = 3;
    assert.equal((await mp.sendAction('endTurn')).ok, true);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.EventSource = oldSource;
    delete globalThis.window;
  }
});
