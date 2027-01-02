import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createShortCampaignScenario } from '../dist/data/scenarios/v5Modes.js';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { GameEngine } from '../dist/core/engine.js';
import { UNIT_TYPES } from '../dist/data/units.js';
import { NATIONS } from '../dist/data/nations.js';
import * as menus from '../dist/ui/menus.js';
import * as cityView from '../dist/ui/cityView.js';

/** Oyunu gerçek motorla bitirir: `by` puanla mı başkentlerle mi, `winner` kim. */
function finish(by, winner, { online = false, cities = true } = {}) {
  const s = createShortCampaignScenario('france');
  if (online) s.liveMode = true;
  const g = new GameEngine(s, true);
  s.activeEvent = s.pendingOffer = s.pendingCrisis = null;
  if (!cities) for (const c of Object.values(s.cities)) if (c.nationId === 'france') c.nationId = winner;
  if (by === 'puan') {
    s.turn = s.maxTurns + 1;
    s.nations[winner].gold = 1e7;
  } else {
    for (const c of Object.values(s.cities)) c.nationId = winner;
  }
  g.endTurn(true);
  assert.equal(s.winnerNationId, winner);
  return s;
}
const rival = () => createShortCampaignScenario('france').turnOrder.find((id) => id !== 'france');

test('Bitiş ekranı oyunun nasıl bittiğini söyler: puanla mı, başkentlerle mi', () => {
  const other = rival(), name = NATIONS[other].name;
  const read = (s) => Object.values(menus.campaignEnding(s)).join(' ');
  for (const online of [false, true]) {
    const scoreWin = read(finish('puan', 'france', { online }));
    assert.match(scoreWin, /Tur sınırı doldu/);
    assert.match(scoreWin, /en yüksek puan/);
    assert.doesNotMatch(scoreWin, /başkent/i);
    const scoreLoss = read(finish('puan', other, { online }));
    assert.match(scoreLoss, /Tur sınırı doldu/);
    assert.ok(scoreLoss.includes(name));
    assert.doesNotMatch(scoreLoss, /başkent/i);
    const capitalWin = read(finish('başkent', 'france', { online }));
    assert.match(capitalWin, /başkentler/);
    assert.doesNotMatch(capitalWin, /Tur sınırı/);
    const capitalLoss = read(finish('başkent', other, { online }));
    assert.match(capitalLoss, /Başkentiniz düştü/);
    assert.ok(capitalLoss.includes(name));
    assert.doesNotMatch(capitalLoss, /Tur sınırı/);
  }
  assert.match(read(finish('puan', other, { cities: false })), /Bütün şehirlerinizi kaybettiniz/);
});

test('Osmanlı askerlerinin resmi yalnızca Osmanlıda çıkar', () => {
  const land = Object.values(UNIT_TYPES).filter((u) => u.unitClass !== 'naval' && u.unitClass !== 'artillery');
  const nations = createGrandEuropeScenario('france').turnOrder.filter((id) => id !== 'ottoman');
  assert.ok(land.length > 20 && nations.length > 5);
  for (const u of land) {
    assert.match(cityView.troopPicture('ottoman', u.id), /class="d2-pic men/);
    for (const nation of nations) {
      const html = cityView.troopPicture(nation, u.id);
      assert.doesNotMatch(html, /d2-pic men/, `${nation} ${u.id}`);
      const file = html.match(/url\((\/assets\/divan\/[a-z_]+\.webp)\)/)?.[1];
      assert.ok(file && fs.existsSync(new URL(`..${file}`, import.meta.url)), `${u.id}: ${file}`);
    }
  }
});

test('Dolan veya taşan şehir alanı "Dolu" yazar', () => {
  assert.equal(cityView.slotText(2, 4), '2 / 4');
  assert.equal(cityView.slotText(4, 4), 'Dolu (4/4)');
  assert.equal(cityView.slotText(5, 4), 'Dolu (5/4)');
});
