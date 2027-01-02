import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RoomManager } from '../server/rooms.mjs';
import { applyStatePatch } from '../dist/net/statePatch.js';
import { GameEngine } from '../dist/core/engine.js';
import { getHegemonRankings, getNationIntel } from '../dist/core/systems/diplomacy.js';
import { getEffectiveTechScienceCost, canResearchTech, getAvailableTechsForNation } from '../dist/core/systems/tech.js';
import { computeStanding } from '../dist/core/systems/standing.js';
import { previewCombat } from '../dist/core/systems/combat.js';
import { computeCityFortMaxHp } from '../dist/core/systems/economy.js';
import { TECHNOLOGIES } from '../dist/data/technologies.js';
import { hexKey, hexNeighbors } from '../dist/core/hex/coords.js';

// Sayılar ve adlar başka hiçbir yerde geçmez. Giden metnin içinde aranır.
const MARK = '76543';
const WORD = 'GIZLI';

function startRoom(names, mode = 'live') {
  const mgr = new RoomManager(null, { liveRoundMs: 3_600_000 });
  const host = mgr.createRoom({ playerName: names[0], mode, turnLimit: 0 });
  const tokens = [host.token, ...names.slice(1).map((playerName) => mgr.joinRoom(host.code, { playerName }).token)];
  const room = mgr.rooms.get(host.code);
  return {
    mgr, room, tokens, code: host.code,
    start: () => assert.equal(mgr.startGame(host.code, host.token).ok, true),
    nationOf: (t) => room.players.get(t).nationId,
    get state() { return room.engine.state; },
    act: (t, method, ...args) => mgr.handleAction(host.code, t, method, args),
    stop() { clearTimeout(room.timer); },
  };
}

/** Oyuncunun tarayıcısı gibi davranır: gelen her metni saklar, durumu farklardan kurar. */
function connect(g, token) {
  const c = { raw: {}, rev: -1, texts: [] };
  const res = { writeHead() {}, end() {}, write(text) {
    c.texts.push(text);
    const [head, data] = text.split('\n');
    if (!data) return;
    const msg = JSON.parse(data.slice(6));
    if (head === 'event: sync' && msg.state) { c.raw = msg.state; c.rev = msg.rev; }
    if (head === 'event: state') {
      if (msg.patch.full) c.raw = {};
      else assert.equal(msg.patch.from, c.rev);
      applyStatePatch(c.raw, msg.patch);
      Object.assign(c.raw, msg.personal);
      c.rev = msg.patch.to;
    }
  } };
  const req = { headers: {}, on(_n, fn) { c.close = fn; } };
  g.mgr.attachSSE(g.code, token, req, res);
  return c;
}

/** Ülkenin gizli alanlarına tanınabilir değerler koyar. */
function plant(state, id) {
  const n = state.nations[id];
  Object.assign(n, { gold: 7654301, manpower: 7654302, industry: 7654303, science: 7654304, food: 7654305 });
  n.activeResearch = { techId: `${WORD}_arastirma`, progress: 7654306, turnsRemaining: 3, totalTurns: 5 };
  n.activeResearches = [n.activeResearch];
  n.techProgress = { [`${WORD}_ilerleme`]: 7654307 };
  n.paidTechIds = [`${WORD}_odenen`];
  n.reserves = [{ id: `${WORD}_yedek`, typeId: 'line_infantry', nationId: id, hpRatio: 1, xp: 0, storedTurn: 1, recallingTurns: 0 }];
  n.currentPlan = { type: 'war', targetId: `${WORD}_plan`, expirationTurn: 9 };
  n.lastSummary = { ...n.lastSummary, goldIncome: 7654308, scienceIncome: 7654309 };
  const city = Object.values(state.cities).find((c) => c.nationId === id);
  city.construction = { buildingId: `${WORD}_bina`, turnsRemaining: 4 };
  city.navalQueue = [{ unitTypeId: `${WORD}_gemi`, turnsRemaining: 2, totalTurns: 3 }];
  city.readyNavalUnitTypeId = `${WORD}_hazir_gemi`;
  city.shipyardConstruction = { targetLevel: 2, turnsRemaining: 7654310 };
  city.levelUpgrade = { targetLevel: 3, turnsRemaining: 7654311, totalTurns: 7654311 };
  const unit = Object.values(state.units).find((u) => u.nationId === id && u.generalId);
  unit.autoMarchTarget = { q: 7654312, r: 7654313 };
  (state.facilities ??= {})[`tesis_${id}`] = {
    id: `tesis_${id}`, name: 'Tesis', nationId: id, coord: { ...city.coord }, level: 1, hp: 50, maxHp: 50, construction: null,
    queue: [{ unitTypeId: `${WORD}_top`, turnsRemaining: 1, totalTurns: 2 }], readyUnitTypeId: `${WORD}_hazir_top`,
  };
  (state.armies ??= {})[`ordu_${id}`] = {
    id: `ordu_${id}`, name: `${WORD}_ordu`, nationId: id, domain: 'land', commanderUnitId: unit.id, memberUnitIds: [],
    formation: 'siege', movementMode: 'together', controlMode: 'auto_battle',
    targetCityId: `${WORD}_sehir`, targetCoord: { q: 7654314, r: 7654315 }, createdTurn: 1, lastProgressTurn: 1,
  };
  (state.fronts ??= {})[`cephe_${id}`] = { id: `cephe_${id}`, nationId: id, enemyId: 'x', targetCityId: `${WORD}_cephe`, armyIds: [], bestDistance: 1, lastProgressTurn: 1 };
  (state.decisionLog ??= []).push({ nationId: id, note: `${WORD}_karar` });
  return { city, unit };
}

function assertClean(texts, label) {
  for (const t of texts) {
    for (const needle of [MARK, WORD]) {
      const at = t.indexOf(needle);
      assert.equal(at, -1, `${label}: gizli bilgi gitti: …${t.slice(Math.max(0, at - 90), at + 40)}…`);
    }
  }
}
/** Ham metinde değil, kurulan durumda da hiçbir gizli alanın dolu olmadığını denetler. */
function assertMasked(raw, id) {
  const n = raw.nations[id];
  assert.deepEqual([n.gold, n.manpower, n.industry, n.science, n.food ?? 0], [0, 0, 0, 0, 0]);
  assert.equal(n.activeResearch, null);
  for (const key of ['activeResearches', 'techProgress', 'paidTechIds', 'reserves', 'currentPlan', 'strategicDirective', 'ambitions', 'foodPacts', 'activeProject']) {
    assert.equal(n[key], undefined, key);
  }
  for (const c of Object.values(raw.cities).filter((x) => x.nationId === id)) {
    assert.ok(!c.construction && !c.navalQueue?.length && !c.readyNavalUnitTypeId && !c.shipyardConstruction && !c.levelUpgrade, c.id);
  }
  for (const u of Object.values(raw.units).filter((x) => x.nationId === id)) assert.ok(!u.autoMarchTarget, u.id);
  for (const f of Object.values(raw.facilities ?? {}).filter((x) => x.nationId === id)) assert.ok(!f.queue.length && !f.readyUnitTypeId);
  for (const a of Object.values(raw.armies ?? {}).filter((x) => x.nationId === id)) assert.ok(!a.targetCityId && !a.targetCoord && !a.frontId);
  assert.ok(!Object.values(raw.fronts ?? {}).some((f) => f.nationId === id));
}

for (const mode of ['live', 'turn']) {
  test(`Gizlilik (${mode}): ilk mesaj, fark ve yeniden bağlanmada rakibin gizli alanları yoktur, sahibi hepsini görür`, () => {
    const g = startRoom(['Ahmet', 'Mehmet'], mode);
    const [a, b] = g.tokens;
    const A = connect(g, a), B = connect(g, b); // Lobideyken bağlananlara ilk durum tam fark olarak gider
    const all = [];
    try {
      const broadcast = g.mgr.broadcast.bind(g.mgr);
      g.mgr.broadcast = (room, ...rest) => { // İlk yayından önce işaretle
        if (rest[0] === 'state' && !room.flat) plant(room.engine.state, g.nationOf(b));
        return broadcast(room, ...rest);
      };
      g.start();
      g.mgr.broadcast = broadcast;
      const id = g.nationOf(b);
      assertClean(A.texts, 'ilk fark');
      assertMasked(A.raw, id);
      assert.equal(B.raw.nations[id].gold, 7654301);
      assert.equal(B.raw.armies[`ordu_${id}`].targetCityId, `${WORD}_sehir`);

      // Fark: gizli alanlar değişir
      const n = g.state.nations[id];
      n.gold = 7654399;
      n.activeResearch.progress = 7654398;
      g.mgr.broadcast(g.room, 'state', []);
      assertClean(A.texts, 'fark');
      assert.equal(B.raw.nations[id].gold, 7654399);

      // Ülkenin herkese açık bir alanı değişince sahibinin gizli alanları silinmez
      n.warSupport = 41;
      const city = Object.values(g.state.cities).find((c) => c.construction?.buildingId === `${WORD}_bina`);
      city.satisfaction = 37;
      g.mgr.broadcast(g.room, 'state', []);
      assert.equal(A.raw.nations[id].warSupport, 41);
      assert.equal(A.raw.cities[city.id].satisfaction, 37);
      assert.equal(B.raw.nations[id].gold, 7654399);
      assert.equal(B.raw.cities[city.id].construction.buildingId, `${WORD}_bina`);

      // Gizli alan boşalınca sahibi açık hâlini alır, silinen ordu sahibinden de silinir
      const unit = Object.values(g.state.units).find((u) => u.nationId === id && u.autoMarchTarget);
      unit.autoMarchTarget = null;
      delete g.state.fronts[`cephe_${id}`];
      g.mgr.broadcast(g.room, 'state', []);
      assert.equal(B.raw.units[unit.id].autoMarchTarget, null);
      assert.equal(B.raw.fronts[`cephe_${id}`], undefined);

      // Yeniden bağlanma ve oturumla katılma
      const again = connect(g, a);
      all.push(again);
      assertClean(again.texts, 'yeniden bağlanma');
      assertMasked(again.raw, id);
      const joined = g.mgr.joinRoom(g.code, { token: a });
      assertClean([JSON.stringify(joined)], 'katılma yanıtı');
      assertClean([JSON.stringify(g.act(a, 'renameUnit', Object.values(g.state.units).find((u) => u.nationId === g.nationOf(a)).id, 'Alay'))], 'komut yanıtı');
      for (const [client, token] of [[A, a], [again, a], [B, b]]) {
        assert.deepEqual(client.raw, JSON.parse(JSON.stringify(g.mgr.buildClientState(g.room, token))));
      }
    } finally {
      for (const c of [A, B, ...all]) c.close();
      g.stop();
    }
  });
}

test('Gizlilik: kopan oyuncunun ülkesi yapay zekâdayken de gizlidir, devralan oyuncu yalnızca kendi ülkesini görür', () => {
  const g = startRoom(['Ahmet', 'Mehmet', 'Ayşe']);
  g.start();
  const [a, b, c] = g.tokens;
  const A = connect(g, a), C = connect(g, c);
  let B = connect(g, b), D = null;
  const id = g.nationOf(b);
  try {
    B.close();
    for (let i = 0; i < 2; i++) g.mgr.finishLiveRound(g.room);
    assert.ok(!g.state.humanNationIds.includes(id));
    plant(g.state, id);
    g.mgr.broadcast(g.room, 'state', []);
    assertClean(A.texts, 'yapay zekâdayken');
    assertMasked(A.raw, id);

    // Süresi geçince ülke yeni gelen oyuncuya verilir
    g.room.players.get(b).leftAt = 0;
    g.mgr.freeNations = () => [id];
    const taken = g.mgr.joinRoom(g.code, { playerName: 'Zeynep' });
    assert.equal(taken.room.myNationId, id);
    assert.equal(taken.state.nations[id].gold, 7654301);
    for (const other of [a, c]) assertMasked(taken.state, g.nationOf(other));
    D = connect(g, taken.token);
    assertMasked(D.raw, g.nationOf(a));
    assertClean(A.texts, 'ülke devralma');
    assertClean(C.texts, 'ülke devralma');
  } finally {
    for (const x of [A, C, D]) x?.close();
    g.stop();
  }
});

test('Gizlilik: gerçek komutlar ve tur geçişi rakibe ne alan ne de günlük kaydı sızdırır', () => {
  const g = startRoom(['Ahmet', 'Mehmet']);
  g.start();
  const [a, b] = g.tokens;
  const A = connect(g, a), B = connect(g, b);
  const id = g.nationOf(b), s = g.state;
  try {
    s.nations[id].gold = 50_000; s.nations[id].industry = 5000;
    s.nations[id].activeResearch = null; s.nations[id].activeResearches = [];
    const tech = getAvailableTechsForNation(id).find((t) => canResearchTech(s, id, t.id));
    assert.equal(g.act(b, 'researchTech', tech.id).result, true);
    const city = Object.values(s.cities).find((c) => c.nationId === id && !c.construction);
    assert.equal(g.act(b, 'setCityTax', city.id, 'war').result, true);
    assert.equal(g.act(b, 'upgradeCity', city.id).result, true);
    assert.equal(g.act(b, 'sendEnvoy', s.turnOrder.find((x) => x !== id && x !== g.nationOf(a) && !s.relations[[id, x].sort().join('_')]?.atWar)).ok, true);
    const own = B.raw.logs.filter((l) => l.includes(TECHNOLOGIES[tech.id].name) || l.includes(city.name));
    assert.ok(own.length >= 3, 'Sahibi kendi kayıtlarını görür');
    for (const l of own) assert.ok(!A.raw.logs.includes(l), l);
    assert.ok(!A.texts.some((t) => own.some((l) => t.includes(JSON.stringify(l).slice(1, -1)))));
    assertMasked(A.raw, id);

    // Herkese açık olaylar iki tarafta da görünür
    g.room.engine.addLog('🏆 Herkese açık kayıt');
    g.mgr.broadcast(g.room, 'state', []);
    for (const x of [A, B]) assert.equal(x.raw.logs[0], '🏆 Herkese açık kayıt');

    for (let i = 0; i < 4; i++) g.mgr.finishLiveRound(g.room);
    assertMasked(A.raw, id);
    assertMasked(B.raw, g.nationOf(a));
    assert.ok(A.raw.logs.length <= 30 && A.raw.logs.length > 0);
    for (const [x, t] of [[A, a], [B, b]]) assert.deepEqual(x.raw, JSON.parse(JSON.stringify(g.mgr.buildClientState(g.room, t))));
  } finally {
    A.close(); B.close(); g.stop();
  }
});

test('Gizlilik: ekranda gösterilen güç, hegemonya, araştırma bedeli, sur ve saldırı tahmini gizlemeden etkilenmez', () => {
  const g = startRoom(['Ahmet', 'Mehmet', 'Ayşe']);
  g.start();
  const [a, b] = g.tokens;
  const me = g.nationOf(a), foe = g.nationOf(b), s = g.state;
  try {
    for (let i = 0; i < 3; i++) g.mgr.finishLiveRound(g.room);
    for (const id of s.turnOrder) s.nations[id].unlockedTechs = Object.values(TECHNOLOGIES).filter((t) => !t.nationId || t.nationId === id).map((t) => t.id);
    for (const c of Object.values(s.cities)) { c.fortMaxHp = computeCityFortMaxHp(s, c); c.fortHp = c.fortMaxHp; }
    new GameEngine(s, true); // Yeni teknolojilere göre moral sınırları
    const full = new GameEngine(structuredClone(s), true).state;
    const seen = new GameEngine(JSON.parse(JSON.stringify(g.mgr.buildClientState(g.room, a))), true).state;
    for (const id of s.turnOrder) assert.deepEqual(getNationIntel(seen, id), getNationIntel(full, id), id);
    assert.deepEqual(getHegemonRankings(seen), getHegemonRankings(full));
    for (const t of getAvailableTechsForNation(me)) assert.equal(getEffectiveTechScienceCost(seen, me, t.id), getEffectiveTechScienceCost(full, me, t.id), t.id);
    for (const c of Object.keys(s.cities)) assert.equal(computeCityFortMaxHp(seen, seen.cities[c]), computeCityFortMaxHp(full, full.cities[c]), c);

    // Benim her birlik türüm, rakibin her birliğine bitişikken aynı tahmini verir
    let compared = 0;
    for (const target of Object.values(s.units).filter((u) => u.nationId === foe)) {
      const spot = hexNeighbors(target.coord).find((h) => s.tiles[hexKey(h)]);
      for (const mine of Object.values(s.units).filter((u) => u.nationId === me)) {
        const pair = [full, seen].map((st) => {
          const u = { ...st.units[mine.id], coord: spot };
          return previewCombat({ ...st, units: { ...st.units, [mine.id]: u } }, u, st.units[target.id]);
        });
        assert.deepEqual(pair[1], pair[0]);
        compared++;
      }
    }
    assert.ok(compared > 20);
  } finally {
    g.stop();
  }
});

test('Gizlilik: muharebe hesabının baktığı her teknoloji herkese açık listededir', async () => {
  const { isPublicTech } = await import('../dist/net/playerView.js');
  for (const file of ['combat.ts', 'militaryTech.ts']) {
    const source = fs.readFileSync(new URL(`../src/core/systems/${file}`, import.meta.url), 'utf8');
    const ids = [...source.matchAll(/'([a-z]+_[a-z_]+)'/g)].map((m) => m[1]).filter((id) => TECHNOLOGIES[id]);
    assert.ok(ids.length > 20);
    // İkmal ve sanayi teknolojilerine yalnızca saldıranın kendisi için bakılır
    for (const id of ids) if (!/^(log|ind)_/.test(id)) assert.ok(isPublicTech(id), id);
  }
  assert.ok(!isPublicTech('eco_central_bank'));
});

test('Gizlilik: oyuncu kendi puanını ve sırasını görür, rakibin puanı gönderilmez', () => {
  const g = startRoom(['Ahmet', 'Mehmet'], 'live');
  g.start();
  const [a, b] = g.tokens;
  const A = connect(g, a), B = connect(g, b);
  try {
    const [mine, rival] = [g.nationOf(a), g.nationOf(b)];
    for (const gold of [50 * 7_654_300, 50 * 7_654_500]) { // İlk mesajdan sonra farkta da
      g.state.nations[rival].gold = gold;
      g.mgr.broadcast(g.room, 'state', []);
      const own = computeStanding(g.state, mine), other = computeStanding(g.state, rival);
      assert.deepEqual(A.raw.standing, own);
      assert.deepEqual(B.raw.standing, other);
      assert.equal(other.rank, 1);
      assert.ok(own.rank > 1, 'sıra rakibin gerçek altınıyla hesaplanır');
      for (const t of A.texts) for (const secretNumber of [other.total, other.gold]) assert.ok(!t.includes(String(secretNumber)), 'rakibin puanı gitti');
    }
  } finally {
    A.close(); B.close(); g.stop();
  }
});
