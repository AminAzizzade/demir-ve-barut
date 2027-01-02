import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrandEuropeScenario } from '../dist/data/scenarios/grandEurope.js';
import { endTurnBlock, idleUnits, nextAction } from '../dist/ui/bottomBar.js';
import { playerRows, playerStatus } from '../dist/ui/players.js';

const view = (over = {}) => ({ held: new Set(), busy: false, wait: null, canResearch: false, warned: false, logOpen: false, ...over });
const fresh = () => {
  const s = createGrandEuropeScenario('france');
  s.activeEvent = s.pendingOffer = s.pendingCrisis = null;
  return s;
};

test('Büyük düğme en önemli işi gösterir: kriz, teklif, araştırma, ordu, tur', () => {
  const s = fresh();
  s.pendingCrisis = {};
  s.pendingOffer = {};
  const kinds = [];
  const all = { canResearch: true };
  kinds.push(nextAction(s, view(all)).kind);
  s.pendingCrisis = null;
  kinds.push(nextAction(s, view(all)).kind);
  s.pendingOffer = null;
  kinds.push(nextAction(s, view(all)).kind, nextAction(s, view()).kind);
  const held = new Set(idleUnits(s, new Set()).map((u) => u.id));
  kinds.push(nextAction(s, view({ held })).kind);
  assert.deepEqual(kinds, ['crisis', 'offer', 'tech', 'unit', 'end']);
});

test('"Bu tur beklesin" denen ordu sayıdan düşer, rakibin ordusu sayılmaz', () => {
  const s = fresh();
  const idle = idleUnits(s, new Set());
  assert.ok(idle.length > 2);
  assert.ok(idle.every((u) => u.nationId === 'france'));
  const after = idleUnits(s, new Set([idle[0].id]));
  assert.equal(after.length, idle.length - 1);
  assert.match(nextAction(s, view({ held: new Set([idle[0].id]) })).title, new RegExp(`^${after.length} ordu`));
});

test('Tur bitirilemiyorsa düğme nedenini yazar', () => {
  const s = fresh();
  assert.equal(endTurnBlock(s, view()), null);
  assert.equal(endTurnBlock(s, view({ busy: true })), 'Birlikler yürüyor');
  assert.equal(endTurnBlock(s, view({ wait: 'Sıra: Prusya', busy: true })), 'Sıra: Prusya');
  s.pendingOffer = {};
  assert.equal(endTurnBlock(s, view()), 'Önce teklifi yanıtla');
  s.pendingCrisis = {};
  assert.equal(endTurnBlock(s, view()), 'Önce krize karar ver');
  s.winnerNationId = 'france';
  assert.equal(endTurnBlock(s, view()), 'Oyun bitti');
});

test('Online maçta sıra bende değilken düğme iş göstermez', () => {
  const s = fresh();
  assert.equal(nextAction(s, view({ wait: 'Sıra: Prusya', canResearch: true })).kind, 'end');
});

test('Oyuncu listesi durumu doğru yazar ve adları zararsız hâle getirir', () => {
  const p = (over) => ({ name: 'Ali', nationId: 'france', connected: true, isHost: false, isMe: false, ready: false, bot: false, ...over });
  const live = { mode: 'live', activeNationId: null }, turn = { mode: 'turn', activeNationId: 'france' };
  assert.equal(playerStatus(live, p()).text, 'Oynuyor');
  assert.equal(playerStatus(live, p({ ready: true })).text, 'Hazır');
  assert.equal(playerStatus(live, p({ connected: false })).text, 'Bağlantısı koptu');
  assert.equal(playerStatus(live, p({ connected: false, bot: true })).text, 'Yapay zekâ oynuyor');
  assert.equal(playerStatus(live, p({ bot: true })).text, 'Devleti yıkıldı');
  assert.equal(playerStatus(turn, p()).text, 'Sıra onda');
  assert.equal(playerStatus(turn, p({ nationId: 'prussia' })).text, 'Bekliyor');
  const html = playerRows({ ...live, players: [p({ name: '<img src=x onerror=alert(1)>' })] });
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});
