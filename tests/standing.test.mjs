import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { createShortCampaignScenario } from '../dist/data/scenarios/v5Modes.js';
import { GameEngine } from '../dist/core/engine.js';
import { computeStanding, nationScore } from '../dist/core/systems/standing.js';
import { goalText, guideStep } from '../dist/ui/guide.js';
import { getReachablePaths, getUnitAt } from '../dist/core/hex/pathfinding.js';

/** Kuralın bağımsız yazılmış hâli: seviye başına 25, başkente 60, birliğin canına göre 20, her 50 altına 1 puan. */
function expected(s, id) {
  let total = Math.round(s.nations[id].gold / 50);
  for (const c of Object.values(s.cities)) if (c.nationId === id) total += c.level * 25 + (c.isCapital ? 60 : 0);
  for (const u of Object.values(s.units)) if (u.nationId === id) total += Math.round((u.hp / u.maxHp) * 20);
  return total;
}
const clear = (s) => { s.activeEvent = s.pendingOffer = s.pendingCrisis = null; };

test('Puan şehir, başkent, birlik ve altından gelir', () => {
  const s = createGrandEuropeScenario('france');
  for (const id of s.turnOrder) {
    const p = nationScore(s, id);
    assert.equal(p.total, expected(s, id), id);
    assert.equal(p.cities + p.capitals + p.units + p.gold, p.total);
  }
  const before = nationScore(s, 'france').total;
  Object.values(s.units).find((u) => u.nationId === 'france').hp = 0.1;
  s.nations.france.gold += 500;
  assert.equal(nationScore(s, 'france').total, before - 20 + 10);
});

test('Ekranda birinci görünen ülke seferi kazanır, eşitlikte sırası önce olan', () => {
  for (let i = 0; i < 12; i++) {
    const s = createShortCampaignScenario('france');
    const g = new GameEngine(s, true);
    clear(s);
    s.turn = s.maxTurns + 1;
    s.turnOrder.forEach((id, n) => (s.nations[id].gold = ((i * 7 + n * 13) % 11) * 900));
    if (i > 8) { // Eşitlik
      const top = s.turnOrder.slice(1, 3);
      top.forEach((id) => (s.nations[id].gold = 1e6 - 50 * (expected(s, id) - Math.round(s.nations[id].gold / 50))));
    }
    const ranks = s.turnOrder.map((id) => computeStanding(s, id).rank);
    assert.deepEqual([...ranks].sort((a, b) => a - b), s.turnOrder.map((_, n) => n + 1), 'sıralar tekrar etmez');
    assert.equal(computeStanding(s, 'france').of, s.turnOrder.length);
    const first = s.turnOrder[ranks.indexOf(1)];
    // Turun kapanması geliri değiştirmesin: kazanan doğrudan belirlenir
    g.checkVictory();
    assert.equal(s.winnerNationId, first);
  }
});

test('Hedef yazısı: tur sınırı varsa puan, yoksa başkentler', () => {
  const short = createShortCampaignScenario('france');
  const withLimit = goalText(short);
  assert.match(withLimit.title, /40\. tur.*en yüksek puan/);
  const st = computeStanding(short, 'france');
  assert.ok(withLimit.line.includes(`${st.rank}/${st.of}`) && withLimit.line.includes(String(st.total)));

  const grand = createGrandEuropeScenario('ottoman');
  const capitals = Object.values(grand.cities).filter((c) => c.isCapital);
  const open = goalText(grand);
  assert.match(open.title, /başkentleri al/);
  assert.ok(open.line.includes(`1/${capitals.length}`));
  capitals.find((c) => c.nationId !== 'ottoman').nationId = 'ottoman';
  assert.ok(goalText(grand).line.includes(`2/${capitals.length}`));
  // Online maçta sunucunun gönderdiği sıra kullanılır, rakibin gizli altını 0 göründüğü için hesaplanmaz
  short.standing = { cities: 1, capitals: 2, units: 3, gold: 4, total: 10, rank: 9, of: 10 };
  assert.ok(goalText(short).line.includes('9/10'));
});

test('İlk tur rehberi sırayla ilerler ve tıklanacak yeri gösterir', () => {
  const s = createGrandEuropeScenario('ottoman');
  clear(s);
  const flags = { dismissed: false, unitMoved: false, cityWorked: false, turnEnded: false };
  const view = { selectedUnitId: null, reachable: new Map(), techReady: true, techOpen: false, touch: false };
  const step = () => guideStep(s, flags, view);

  const army = step();
  assert.deepEqual([army.id, army.no], ['army', 1]);
  const unit = getUnitAt(s, army.coord);
  assert.equal(unit.nationId, 'ottoman');
  assert.ok(unit.mpLeft >= 1);

  view.selectedUnitId = unit.id;
  view.reachable = new Map([...getReachablePaths(s, unit)].map(([k, v]) => [k, v.cost]));
  const move = step();
  assert.equal(move.id, 'move');
  const key = `${move.coord.q},${move.coord.r}`;
  assert.ok(view.reachable.has(key) && s.tiles[key].terrain !== 'water' && !getUnitAt(s, move.coord), 'yürünebilen boş kara karesi');

  flags.unitMoved = true;
  assert.equal(step().id, 'tech');
  assert.match(step().glow, /btn-tech/);
  view.techOpen = true;
  assert.match(step().glow, /research/);
  view.techReady = false;
  const city = step();
  assert.equal(city.id, 'city');
  const target = Object.values(s.cities).find((c) => c.coord.q === city.coord.q && c.coord.r === city.coord.r);
  assert.equal(target.nationId, 'ottoman');
  assert.equal(getUnitAt(s, target.coord), undefined, 'asker alınabilsin diye boş şehir');

  // Seçili ordunun yürüyebildiği şehre tıklamak şehri açmaz, orduyu oraya yürütür: başka şehir gösterilir
  view.reachable = new Map([[`${target.coord.q},${target.coord.r}`, 1]]);
  const other = step();
  assert.notDeepEqual(other.coord, target.coord);
  assert.equal(getUnitAt(s, other.coord), undefined);

  flags.cityWorked = true;
  assert.equal(step().id, 'turn');
  flags.turnEnded = true;
  assert.equal(step(), null);
  flags.turnEnded = false;
  flags.dismissed = true;
  assert.equal(step(), null);
});
