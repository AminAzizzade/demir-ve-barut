import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { costHtml, ICON_OF } from '../dist/ui/icons.js';
import { openingTarget } from '../dist/ui/diplomacyView.js';
import { getRelation } from '../dist/core/systems/diplomacy.js';

const root = new URL('../src/', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const files = (dir, ext) => readdirSync(new URL(dir, root)).filter((f) => f.endsWith(ext)).map((f) => dir + f);

test('Hiçbir yazı 12 pikselden küçük tanımlanmaz', () => {
  for (const file of [...files('./', '.css'), ...files('ui/', '.ts')]) {
    for (const [, size] of read(file).matchAll(/font(?:-size)?:[^;{}]*?(?<![\w.#])(\d+(?:\.\d+)?)px/g))
      assert.ok(Number(size) >= 12, `${file}: ${size}px`);
  }
});

test('Panellerde geçen her emojinin çizgi simgesi var', () => {
  const sprite = read('ui/divanSprite.ts');
  for (const id of Object.values(ICON_OF)) if (id) assert.ok(sprite.includes(`id="i-${id}"`), id);
  for (const file of [...files('ui/', '.ts'), ...files('data/', '.ts'), 'main.ts'])
    for (const [emoji] of read(file).matchAll(/\p{Emoji_Presentation}/gu)) assert.ok(emoji in ICON_OF, `${file}: ${emoji}`);
});

test('Oyuncuya gösterilen metinlerde "180A 65İG", "AE" ve "hex" kısaltması kalmadı', () => {
  const core = files('core/systems/', '.ts');
  for (const file of [...core, ...files('data/', '.ts'), ...files('ui/', '.ts')]) {
    for (const line of read(file).split('\n')) {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
      assert.doesNotMatch(line, /\}(A|S|İG|E)( [/•]|\/-|\)|, \$|<)|\} AE\b|\d hex\b|\d AE\b/, `${file}: ${line.trim().slice(0, 120)}`);
    }
  }
});

test('Maliyet simge ve sayıyla yazılır, sıfır olan kaynak yazılmaz', () => {
  const html = costHtml({ gold: 180, manpower: 65, industry: 0 }, 2);
  assert.match(html, /title="180 altın"/);
  assert.match(html, /title="65 insan gücü"/);
  assert.match(html, /2 tur/);
  assert.doesNotMatch(html, /sanayi/);
});

test('Diplomasi savaştaki ülkeyle açılır, savaş yoksa son bakılan ülke kalır', () => {
  const state = createGrandEuropeScenario('ottoman');
  const enemies = state.turnOrder.filter((id) => getRelation(state, 'ottoman', id)?.atWar);
  assert.ok(enemies.length > 1);
  assert.equal(openingTarget(state, ''), enemies[0]);
  assert.equal(openingTarget(state, 'prussia'), enemies[0]);
  assert.equal(openingTarget(state, enemies[1]), enemies[1], 'bakılan düşman değişmez');
  for (const id of enemies) getRelation(state, 'ottoman', id).atWar = false;
  assert.equal(openingTarget(state, 'prussia'), 'prussia');
});
