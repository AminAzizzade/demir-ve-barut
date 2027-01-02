import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { MAX_ROWS, moveMark, reportRows, TurnWatch } from '../dist/core/systems/turnReport.js';
import { getRelation } from '../dist/core/systems/diplomacy.js';
import { GameEngine } from '../dist/core/engine.js';
import { playerState } from '../dist/net/playerView.js';
import { NATIONS } from '../dist/data/nations.js';
import { TECHNOLOGIES } from '../dist/data/technologies.js';

const ME = 'ottoman';
const unitsOf = (s, id) => Object.values(s.units).filter((u) => u.nationId === id);
const citiesOf = (s, id) => Object.values(s.cities).filter((c) => c.nationId === id);
const combat = (attackerId, defenderId) => ({ kind: 'combat', attackerId, defenderId, attackerCoord: { q: 0, r: 0 }, defenderCoord: { q: 0, r: 0 }, damage: 10, counterDamage: 5 });

/** Bir değişikliği başkasının hamlesi gibi işler ve özet satırlarını verir */
function report(change, events = () => []) {
  const s = createGrandEuropeScenario(ME);
  const watch = new TurnWatch();
  watch.reset(s);
  const ev = events(s);
  change(s);
  watch.pass(s, ev);
  const r = watch.finish(s);
  return { s, r, rows: reportRows(r), watch };
}
const only = (rows, kind) => {
  assert.deepEqual(rows.map((r) => r.kind), [kind]);
  return rows[0];
};

test('Tur özeti: hiçbir şey olmadıysa satır yok', () => {
  assert.deepEqual(report(() => {}).rows, []);
});

test('Tur özeti: saldırıya uğrayan ordular saldıranla yazılır', () => {
  const { rows } = report(() => {}, (s) => [combat(unitsOf(s, 'russia')[0].id, unitsOf(s, ME)[0].id), combat(unitsOf(s, 'russia')[1].id, unitsOf(s, ME)[1].id)]);
  const row = only(rows, 'unit_hit');
  assert.match(row.text, /^2 ordun saldırıya uğradı: .*\(Rusya\)/);
  assert.equal(row.short, '2 ordun saldırıya uğradı');
  assert.equal(row.facts.filter((f) => f.coord).length, 2);
});

test('Tur özeti: kaybedilen ordu, saldıran da o turda yok olsa bile yazılır', () => {
  const { rows } = report(
    (s) => { delete s.units[unitsOf(s, ME)[0].id]; delete s.units[unitsOf(s, 'russia')[0].id]; },
    (s) => [combat(unitsOf(s, 'russia')[0].id, unitsOf(s, ME)[0].id)],
  );
  assert.match(only(rows, 'unit_lost').text, /^Ordu kaybettin: .*\(Rusya\)/);
});

test('Tur özeti: süresi dolan vatan milisi kayıp sayılmaz', () => {
  const s = createGrandEuropeScenario(ME);
  const u = unitsOf(s, ME)[0];
  u.isHomelandMilitia = true;
  const watch = new TurnWatch();
  watch.reset(s);
  delete s.units[u.id];
  watch.pass(s, []);
  assert.deepEqual(watch.finish(s).facts, []);
});

test('Tur özeti: kaybedilen ve saldırıya uğrayan şehir', () => {
  let name;
  const lost = report((s) => { const c = citiesOf(s, ME)[0]; name = c.name; c.nationId = 'russia'; }, (s) => [combat(unitsOf(s, 'russia')[0].id, citiesOf(s, ME)[0].id)]);
  assert.equal(only(lost.rows, 'city_lost').text, `Şehir kaybettin: ${name} (Rusya)`);
  const hit = report(() => {}, (s) => [combat(unitsOf(s, 'russia')[0].id, citiesOf(s, ME)[0].id)]);
  assert.equal(only(hit.rows, 'city_hit').text, `Şehrin saldırıya uğradı: ${name} (Rusya)`);
});

test('Tur özeti: yeni savaş ve barış, yıkılan ülke barış sayılmaz', () => {
  const war = report((s) => { getRelation(s, ME, 'france').atWar = true; });
  assert.equal(only(war.rows, 'war').text, 'Yeni savaş: Fransa');
  const peace = report((s) => { getRelation(s, ME, 'russia').atWar = false; });
  assert.equal(only(peace.rows, 'peace').text, 'Barış yapıldı: Rusya');
  const gone = report((s) => { getRelation(s, ME, 'serbia').atWar = false; for (const c of citiesOf(s, 'serbia')) c.nationId = 'austria'; });
  assert.deepEqual(gone.rows, []);
});

test('Tur özeti: biten araştırma, bina, şehir seviyesi ve tersane', () => {
  let tech;
  const done = report((s) => {
    const n = s.nations[ME];
    tech = Object.values(TECHNOLOGIES).find((t) => !n.unlockedTechs.includes(t.id));
    n.unlockedTechs.push(tech.id);
  });
  assert.equal(only(done.rows, 'tech').text, `Araştırma bitti: ${tech.name}`);
  const built = report((s) => {
    const [a, b] = citiesOf(s, ME);
    a.buildings.push('bank');
    b.level += 1;
    b.shipyardLevel = (b.shipyardLevel ?? 0) + 1;
  });
  const row = only(built.rows, 'building');
  assert.match(row.text, /^İnşaat bitti: /);
  assert.match(row.text, /Şehir seviyesi \d/);
  assert.match(row.text, /Tersane seviyesi \d/);
  assert.equal(row.short, '3 inşaat bitti');
});

test('Tur özeti: gelen yeni birlik, yanındaki şehirle yazılır', () => {
  const { rows } = report((s) => { const u = unitsOf(s, ME)[0]; s.units.yeni = { ...structuredClone(u), id: 'yeni' }; });
  assert.match(only(rows, 'unit_new').text, /^Asker hazır: .+ \(.+\)$/);
});

test('Tur özeti: altın ve erzak farkı, kendi hamlem hariç toplanır', () => {
  const s = createGrandEuropeScenario(ME);
  s.nations[ME].food = 50;
  const watch = new TurnWatch();
  watch.reset(s);
  s.nations[ME].gold -= 100; // ben harcadım
  watch.touch(s);
  s.nations[ME].gold += 30;
  s.nations[ME].food -= 4;
  watch.pass(s, []);
  s.nations[ME].gold += 5;
  watch.pass(s, []);
  const r = watch.finish(s);
  assert.deepEqual([r.gold, r.food], [35, -4]);
  assert.deepEqual([watch.finish(s).gold, watch.finish(s).facts.length], [0, 0], 'bir kez verilir');
});

test('Tur özeti: önemlisi üstte, en çok beş satır', () => {
  const { rows } = report((s) => {
    const mine = unitsOf(s, ME);
    delete s.units[mine[0].id];
    s.units.yeni = { ...structuredClone(mine[1]), id: 'yeni' };
    const [a, b] = citiesOf(s, ME);
    a.nationId = 'russia';
    b.level += 1;
    getRelation(s, ME, 'france').atWar = true;
    getRelation(s, ME, 'russia').atWar = false;
  }, (s) => [combat(unitsOf(s, 'russia')[0].id, unitsOf(s, ME)[2].id)]);
  assert.equal(rows.length, MAX_ROWS);
  assert.deepEqual(rows.map((r) => r.kind), ['city_lost', 'unit_lost', 'war', 'unit_hit', 'peace']);
});

test('Tur özeti: saldırıya uğrayıp sonra yok olan ordu bir kez, kayıp olarak yazılır', () => {
  const s = createGrandEuropeScenario(ME);
  const watch = new TurnWatch();
  watch.reset(s);
  const u = unitsOf(s, ME)[0], e = unitsOf(s, 'russia')[0];
  watch.pass(s, [combat(e.id, u.id)]);
  delete s.units[u.id];
  watch.pass(s, [combat(e.id, u.id)]);
  assert.deepEqual(watch.finish(s).facts.map((f) => f.kind), ['unit_lost']);
});

test('Kutuyu kapatan işaret kendi hamlemle değişir, başkasının saldırısıyla değişmez', () => {
  const s = createGrandEuropeScenario(ME);
  const before = moveMark(s);
  const [a, b] = unitsOf(s, ME);
  a.hp -= 20;
  delete s.units[b.id];
  unitsOf(s, 'russia')[0].mpLeft = 0;
  assert.equal(moveMark(s), before);
  a.mpLeft -= 1;
  assert.notEqual(moveMark(s), before);
});

test('Online özet, rakibin gizli bilgisinden etkilenmez', () => {
  const secret = new Set(['ottoman', 'russia']);
  const play = (rich) => {
    const engine = new GameEngine(createGrandEuropeScenario(ME));
    const s = engine.state;
    s.humanNationIds = [...secret];
    const watch = new TurnWatch();
    watch.reset(playerState(s, ME, secret));
    const foe = s.nations.russia, city = citiesOf(s, 'russia')[0];
    if (rich) { foe.gold = 987654; foe.unlockedTechs.push('sci_universities'); city.buildings.push('bank'); city.level += 1; }
    watch.pass(playerState(s, ME, secret), [combat(unitsOf(s, 'russia')[0].id, unitsOf(s, ME)[0].id)]);
    return watch.finish(playerState(s, ME, secret));
  };
  const plain = play(false);
  assert.deepEqual(play(true), plain);
  assert.deepEqual(plain.facts.map((f) => f.kind), ['unit_hit']);
  assert.equal(plain.facts[0].nationId, 'russia');
  assert.ok(NATIONS.russia);
});

test('Günlük kaydının turu saklanır, eski kayıtlar "önceki" sayılır', () => {
  const engine = new GameEngine(createGrandEuropeScenario(ME));
  const s = engine.state;
  engine.addLog('birinci tur');
  assert.equal(s.logTurns[0], 1);
  s.turn = 4;
  engine.addLog('dördüncü tur');
  assert.deepEqual([s.logs[0], s.logTurns[0], s.logTurns[1]], ['dördüncü tur', 4, 1]);
  assert.equal(s.logTurns.length, s.logs.length);
  delete s.logTurns; // eski kayıt dosyası
  engine.addLog('yeni');
  assert.deepEqual([s.logTurns[0], s.logTurns[1]], [4, 0]);
  for (let i = 0; i < 300; i++) {
    s.turn = 5 + Math.floor(i / 30);
    engine.addLog(`k${i}`);
  }
  assert.equal(s.logTurns.length, s.logs.length);
  assert.deepEqual([...new Set(s.logTurns)], [14, 13, 12, 11, 10], 'Günlükte son beş tur kalır');
});

test('Online günlükte tur numaraları süzülen kayıtlarla aynı sırada gider', () => {
  const secret = new Set(['ottoman', 'russia']);
  const engine = new GameEngine(createGrandEuropeScenario(ME));
  const s = engine.state;
  s.humanNationIds = [...secret];
  s.turn = 2;
  engine.addLog('herkese');
  s.turn = 3;
  engine.addLog('yalnız Rusya', ['russia']);
  s.turn = 5;
  engine.addLog('yalnız ben', [ME]);
  const view = playerState(s, ME, secret);
  assert.deepEqual(view.logs.slice(0, 2), ['yalnız ben', 'herkese']);
  assert.deepEqual(view.logTurns.slice(0, 2), [5, 2]);
  assert.equal(view.logTurns.length, view.logs.length);
});
