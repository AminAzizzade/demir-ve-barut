import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { GameEngine } from '../dist/core/engine.js';
import { hexDistance, hexKey } from '../dist/core/hex/coords.js';
import { getReachableHexes, getReachablePaths } from '../dist/core/hex/pathfinding.js';
import { getRelation } from '../dist/core/systems/diplomacy.js';
import { inContact } from '../dist/core/systems/contact.js';
import { UNIT_TYPES } from '../dist/data/units.js';
import { RoomManager } from '../server/rooms.mjs';

/** Boş bir ovada iki birlik: Prusya ortada, Fransa `gap` kare sağında. */
function field({ live = true, gap = 1, war = true, type = 'line_infantry', enemyType = 'line_infantry' } = {}) {
  const s = createGrandEuropeScenario('prussia');
  const center = { q: 22, r: 18 };
  const u = s.units.pr_inf_1;
  const foe = Object.values(s.units).find((x) => x.nationId === 'france');
  for (const t of Object.values(s.tiles)) {
    if (hexDistance(t.coord, center) <= 6) Object.assign(t, { terrain: 'plains', ownerNationId: 'prussia', cityId: null, redoubt: undefined, riverEdges: [] });
  }
  const put = (unit, typeId, coord) => Object.assign(unit, {
    typeId, coord, maxMp: UNIT_TYPES[typeId].maxMp, mpLeft: UNIT_TYPES[typeId].maxMp, hp: 80, maxHp: 100,
    generalId: null, stance: 'line', hasAttacked: false, homeMp: false, routedTurns: 0,
  });
  put(u, type, { ...center });
  put(foe, enemyType, { q: center.q + gap, r: center.r });
  s.units = { [u.id]: u, [foe.id]: foe };
  Object.assign(getRelation(s, 'prussia', 'france'), { atWar: war, allied: false, militaryAccess: true });
  s.activeNationId = s.playerNationId = 'prussia';
  if (live) s.liveMode = true;
  const g = new GameEngine(s, true);
  return { s, u, foe, g, at: (dq, dr = 0) => ({ q: center.q + dq, r: center.r + dr }) };
}
const far = (s, u) => Math.max(...[...getReachablePaths(s, u).keys()].map((k) => hexDistance(u.coord, s.tiles[k].coord)));
const sameKeys = (s, u) => assert.deepEqual([...getReachablePaths(s, u).keys()].sort(), [...getReachableHexes(s, u).keys()].sort());

test('Temas: en çok 1 kare yürünür, canın %10u gider, o tur bir daha yürünmez', () => {
  const { s, u, g, at } = field();
  assert.equal(far(s, u), 1);
  sameKeys(s, u);
  assert.equal(g.moveUnit(u.id, at(-2)), false);
  assert.equal(u.hp, 80);
  assert.equal(g.moveUnit(u.id, at(-1)), true);
  assert.equal(u.hp, 72);
  assert.equal(getReachablePaths(s, u).size, 0, 'Temastan çıkınca kalan puanla kaçamaz');
  u.mpLeft = 2; // General yeteneği hareket puanı verse de
  assert.equal(getReachablePaths(s, u).size, 0);
  assert.equal(getReachableHexes(s, u).size, 0);
  s.turn++;
  assert.ok(far(s, u) > 1, 'Yeni turda serbest');
});

test('Temas: kaçış bedeli birliği yok etmez', () => {
  for (const [hp, left] of [[1, 1], [2, 1], [15, 13]]) {
    const { s, u, g, at } = field();
    u.hp = hp;
    assert.equal(g.moveUnit(u.id, at(-1)), true);
    assert.equal(s.units[u.id].hp, left);
  }
});

test('Temas yokken, barışta ve denizde hiçbir şey değişmez', () => {
  for (const options of [{ gap: 3 }, { war: false }, { enemyType: 'frigate' }]) {
    const a = field(options), b = field({ ...options, live: false });
    assert.deepEqual([...getReachablePaths(a.s, a.u)], [...getReachablePaths(b.s, b.u)], JSON.stringify(options));
    assert.ok(far(a.s, a.u) > 1);
    assert.equal(a.g.moveUnit(a.u.id, a.at(-1)), true);
    assert.equal(a.u.hp, 80);
    assert.ok(a.u.mpLeft > 0);
  }
});

test('Sıra tabanlı ve tek kişilik oyunda temas kuralı yoktur', () => {
  const { s, u, g, at } = field({ live: false });
  assert.ok(far(s, u) > 1);
  sameKeys(s, u);
  assert.equal(g.moveUnit(u.id, at(-2)), true);
  assert.equal(u.hp, 80);
});

test('Temasta saldırmak bedelsizdir, düşmana bitişik kareye girince durma kuralı sürer', () => {
  const { u, foe, g } = field();
  const before = u.hp;
  const result = g.attackUnit(u.id, foe.id, () => 0.5);
  assert.ok(result);
  assert.equal(u.hp, before - result.counterDamage);

  const near = field({ gap: 3, type: 'hussar' });
  const keys = getReachablePaths(near.s, near.u);
  assert.ok(keys.has(hexKey(near.at(2))));
  assert.equal(near.g.moveUnit(near.u.id, near.at(2)), true);
  assert.equal(near.u.hp, 80, 'Temasa girmek bedelsizdir');
});

test('Temas: denize açılarak bedelsiz kaçılamaz', () => {
  const { s, u, g, at } = field();
  s.nations.prussia.gold = 500;
  s.tiles[hexKey(at(-1))].terrain = 'water';
  s.tiles[hexKey(at(-2))].terrain = 'water';
  assert.equal(g.embarkUnit(u.id), true);
  assert.equal(u.hp, 72);
  assert.equal(getReachablePaths(s, u).size, 0);
});

test('Temas: otomatik yürüyüş ve ordu yürüyüşü kuralı delmez', () => {
  const auto = field();
  auto.g.setAutoMarch(auto.u.id, auto.at(-5));
  assert.ok(hexDistance(auto.u.coord, auto.at(0)) <= 1);
  assert.equal(auto.u.hp, hexDistance(auto.u.coord, auto.at(0)) ? 72 : 80);

  for (const command of ['march', 'follow', 'round']) {
    const { s, u, g, at } = field();
    const leader = structuredClone(u);
    Object.assign(leader, { id: 'leader', generalId: 'blucher', coord: at(-4) });
    s.units.leader = leader;
    const army = g.createArmy('leader', 'Ordu');
    assert.ok(army);
    assert.equal(g.assignToArmy(army.id, u.id), true);
    if (command === 'march') g.march(army.id, at(-5));
    else if (command === 'follow') g.marchFollowers(army.id);
    else { s.humanNationIds = ['prussia', 'france']; g.marchArmiesAtTurnEnd(); }
    const steps = hexDistance(u.coord, at(0));
    assert.ok(steps <= 1, `${command}: ${steps} kare yürüdü`);
    assert.equal(u.hp, steps ? 72 : 80, command);
    if (command !== 'march') assert.equal(steps, 0, 'Oyuncu istemeden takipçi bedel ödemez');
  }
});

test('Canlı oda temas kuralını açar, sıra tabanlı oda açmaz, eski kayıtlar açılır', () => {
  for (const mode of ['live', 'turn']) {
    const file = path.join(os.tmpdir(), `demir-temas-${process.pid}-${mode}.json`);
    const mgr = new RoomManager(file);
    const host = mgr.createRoom({ playerName: 'A', mode });
    mgr.startGame(host.code, host.token);
    const room = mgr.rooms.get(host.code);
    clearTimeout(room.timer);
    assert.equal(Boolean(room.engine.state.liveMode), mode === 'live');
    delete room.engine.state.liveMode;
    mgr.saveSnapshot();
    const restored = new RoomManager(file).rooms.get(host.code);
    fs.rmSync(file);
    assert.equal(Boolean(restored.engine.state.liveMode), mode === 'live');
  }
});

test('Yapay zekâ birlikleri de canlı maçta aynı kurala uyar', () => {
  const s = createGrandEuropeScenario('prussia');
  Object.assign(s, { liveMode: true, humanNationIds: ['prussia'] });
  const g = new GameEngine(s);
  const move = g.moveUnit;
  let left = 0;
  g.moveUnit = function (id, target, ...rest) {
    const u = s.units[id], from = u && { ...u.coord }, hp = u?.hp;
    const touching = u && inContact(s, u);
    const ok = move.call(this, id, target, ...rest);
    if (ok && touching) {
      left++;
      assert.equal(hexDistance(from, u.coord), 1);
      assert.ok(u.hp < hp || hp === 1);
      assert.equal(getReachableHexes(s, u).size, 0);
    }
    return ok;
  };
  for (let i = 0; i < 25; i++) g.resolveLiveRound();
  assert.ok(left > 0, 'Deneme en az bir ayrılma içermeli');
});
