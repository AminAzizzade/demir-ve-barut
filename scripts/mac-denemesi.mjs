/**
 * Sahte oyuncularla tam maç denemesi. Oyuncular gerçek istemci gibi HTTP ve SSE kullanır, gerçek komutlar yollar.
 *
 *   npm run build && node scripts/mac-denemesi.mjs                     canlı 40 tur, yedi oyuncu
 *   node scripts/mac-denemesi.mjs --mode turn --turns 10               sıra tabanlı 10 tur
 *   node scripts/mac-denemesi.mjs --players 1 --turns 12               tek insan, kalanı yapay zekâ
 *   node scripts/mac-denemesi.mjs --docker --turns 8                   0.1 işlemci ve 512 MB ile
 *   node scripts/mac-denemesi.mjs --cpu 0.1 --turns 8                  aynı işlemci sınırı, Docker olmayan Windows
 *   node scripts/mac-denemesi.mjs --url https://adres --turns 5        çalışan bir sunucuya bağlanır
 *
 * Diğer seçenekler: --round-ms 8000, --actions 8, --port 5290, --seed 1, --no-restart, --no-drop
 * Her tur başında her oyuncunun farklardan kurduğu durum, sunucunun tam durumuyla karşılaştırılır.
 */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { applyStatePatch } from '../dist/net/statePatch.js';
import { hexDistance, hexKey } from '../dist/core/hex/coords.js';
import { getReachablePaths } from '../dist/core/hex/pathfinding.js';
import { canUnitAttack, canUnitAttackCity } from '../dist/core/systems/combat.js';
import { areAtWar } from '../dist/core/systems/diplomacy.js';
import { canRecruitLandUnitAtCity } from '../dist/core/systems/production.js';
import { canResearchTech, getAvailableTechsForNation } from '../dist/core/systems/tech.js';
import { UNIT_TYPES } from '../dist/data/units.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => (flag(name) ? argv[argv.indexOf(`--${name}`) + 1] : fallback);

const MODE = opt('mode', 'live');
const PLAYERS = Number(opt('players', 7));
const TURNS = Number(opt('turns', MODE === 'live' ? 40 : 10));
const ACTIONS = Number(opt('actions', 8));
const DOCKER = flag('docker');
const CPU = opt('cpu', null);
const SLOW = DOCKER || CPU !== null;
const ROUND_MS = Number(opt('round-ms', SLOW ? 60000 : 8000));
const PORT = Number(opt('port', 5290));
const EXTERNAL = opt('url', null);
const BASE = EXTERNAL ?? `http://127.0.0.1:${PORT}`;
const RESTART = !EXTERNAL && !flag('no-restart');
const DROP = PLAYERS > 2 && !flag('no-drop');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let seed = Number(opt('seed', 1));
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
}
const pick = (list) => list[Math.floor(rnd() * list.length)];

// ===== SUNUCU =====
const samples = { komut: [], turBitir: [], bellek: [] };
const roomsFile = path.join(os.tmpdir(), `demir-mac-${process.pid}`, 'rooms.json');
const container = `demir-mac-${process.pid}`;
let server = null;
let stopping = false;
let crashed = null;

function listen(child) {
  let rest = '';
  const onData = (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      if (line.startsWith('#OLCUM ')) {
        const s = JSON.parse(line.slice(7));
        samples[s.kind].push(s);
      } else if (line.trim() && !line.includes('sunucu hazır')) {
        console.log(`[sunucu] ${line}`);
        if (/hatası/.test(line)) crashed = line;
      }
    }
  };
  child.stdout.setEncoding('utf8').on('data', onData);
  child.stderr.setEncoding('utf8').on('data', (d) => { console.error(`[sunucu] ${d}`); crashed = d; });
  child.on('exit', (code) => { if (!stopping) crashed = `Sunucu kendiliğinden kapandı (${code})`; });
}

async function startServer() {
  stopping = false;
  if (DOCKER) {
    if (!server) {
      execFileSync('docker', ['build', '-q', '-t', 'demir-ve-barut-deneme', '.'], { cwd: ROOT, stdio: 'inherit' });
      server = spawn('docker', ['run', '--name', container, '--cpus=0.1', '--memory=512m', '--memory-swap=512m', '-p', `${PORT}:5173`,
        '-e', `LIVE_ROUND_MS=${ROUND_MS}`, '-e', 'AWAY_MS=5000', 'demir-ve-barut-deneme', 'node', 'scripts/olcum-sunucusu.mjs']);
    } else server = spawn('docker', ['start', '-a', container]);
  } else {
    const [program, args] = CPU
      ? ['powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/islemci-siniri.ps1', CPU, 'scripts/olcum-sunucusu.mjs']]
      : [process.execPath, ['scripts/olcum-sunucusu.mjs']];
    server = spawn(program, args, {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', LIVE_ROUND_MS: String(ROUND_MS), AWAY_MS: '5000', ROOMS_FILE: roomsFile },
    });
  }
  listen(server);
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(`${BASE}/healthz`)).ok) return;
    } catch { /* henüz açılmadı */ }
    if (crashed) throw new Error(crashed);
    await sleep(250);
  }
  throw new Error('Sunucu açılmadı');
}

async function stopServer() {
  stopping = true;
  const gone = new Promise((r) => server.once('exit', r));
  if (DOCKER) execFileSync('docker', ['kill', container], { stdio: 'ignore' });
  else server.kill('SIGKILL');
  await gone;
}

// ===== OYUNCU =====
const api = async (url, body) => {
  const res = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return res.json();
};
const counts = {}; // komut -> [gönderilen, kabul edilen]
const refusals = {};
const problems = [];

class Bot {
  constructor(name) {
    this.name = name;
    this.raw = null;
    this.rev = -1;
    this.room = null;
    this.req = null;
    this.bytes = 0;
    this.checkedTurn = 0;
    this.checks = 0;
    this.maxGap = 0;
    this.away = false;
    this.waiters = [];
  }

  wake() {
    for (const w of this.waiters.splice(0)) w();
  }
  event(ms = 1000) {
    return Promise.race([new Promise((r) => this.waiters.push(r)), sleep(ms)]);
  }

  connect() {
    const url = `${BASE}/api/rooms/${this.code}/events?token=${this.token}`;
    const req = (BASE.startsWith('https') ? https : http).get(url, { agent: false, headers: { 'Accept-Encoding': 'gzip' } });
    this.req = req;
    const lost = () => {
      if (this.req !== req) return;
      this.req = null;
      this.wake();
      if (!this.away && !this.closed) setTimeout(() => this.connect(), 400);
    };
    req.on('error', lost);
    req.on('response', (res) => {
      if (res.statusCode !== 200) {
        problems.push(`${this.name}: olay akışı ${res.statusCode}`);
        return lost();
      }
      res.on('data', (d) => { this.bytes += d.length; });
      res.on('close', lost);
      res.on('error', lost);
      const text = res.headers['content-encoding'] === 'gzip' ? res.pipe(zlib.createGunzip({ flush: zlib.constants.Z_SYNC_FLUSH })) : res;
      text.on('error', () => {});
      let rest = '';
      text.setEncoding('utf8');
      text.on('data', (chunk) => {
        const now = Date.now();
        if (this.lastData) this.maxGap = Math.max(this.maxGap, now - this.lastData);
        this.lastData = now;
        const parts = (rest + chunk).split('\n\n');
        rest = parts.pop();
        for (const part of parts) {
          const m = /^event: (\w+)\ndata: (.*)$/s.exec(part);
          if (m) this.receive(m[1], JSON.parse(m[2]));
        }
      });
    });
  }

  receive(kind, data) {
    if (!data.room) return; // Yalnızca "bağlantı açık" işareti (ping)
    this.room = data.room;
    if (kind === 'sync' && data.state) {
      this.raw = data.state;
      this.rev = data.rev;
    } else if (kind === 'state') {
      if (data.patch.full) this.raw = {};
      else if (data.patch.from !== this.rev) {
        problems.push(`${this.name}: fark kaçtı (${this.rev} yerine ${data.patch.from})`);
        this.req?.destroy();
        return;
      }
      applyStatePatch(this.raw, data.patch);
      Object.assign(this.raw, data.personal);
      this.rev = data.patch.to;
    }
    this.wake();
  }

  async act(method, ...args) {
    const res = await api(`/api/rooms/${this.code}/action`, { token: this.token, method, args }).catch((e) => ({ ok: false, error: String(e) }));
    const c = (counts[method] ??= [0, 0]);
    c[0]++;
    if (res.ok && res.result !== false && res.result !== null) c[1]++;
    else {
      const why = res.ok ? 'koşul sağlanmadı' : res.error;
      refusals[why] = (refusals[why] ?? 0) + 1;
    }
    // Yanıt, olay akışından önce gelebilir: hamlenin sonucu görülmeden yenisi yapılmaz
    for (let i = 0; i < 100 && res.ok && this.req && this.rev < res.rev; i++) await this.event(100);
    return res;
  }

  /** Sunucudan tam durumu ister ve farklardan kurulan durumla karşılaştırır. */
  async check() {
    for (let i = 0; i < 20; i++) {
      const full = await api(`/api/rooms/${this.code}/join`, { token: this.token }).catch(() => null);
      if (!full?.ok) return;
      for (let j = 0; j < 20 && this.rev < full.rev && this.req; j++) await this.event(100);
      if (this.rev !== full.rev) continue; // O sırada yeni bir hamle gelmiş
      try {
        assert.deepEqual(this.raw, full.state);
        this.checks++;
      } catch (err) {
        problems.push(`${this.name}: tur ${full.state.turn} durumu sunucudan farklı\n${String(err.message).slice(0, 600)}`);
      }
      return;
    }
    problems.push(`${this.name}: karşılaştırılacak an bulunamadı`);
  }

  async answer() {
    for (let i = 0; i < 12; i++) {
      const s = this.raw;
      let res;
      if (s.activeEvent) res = await this.act('resolveEvent', s.activeEvent.choices[0].id);
      else if (s.pendingOffer) res = await this.act('respondToOffer', rnd() < 0.5);
      else if (s.pendingCrisis) res = await this.act('respondCrisis', s.pendingCrisis.id, 'reject');
      else return;
      if (!res.ok) return;
    }
  }

  async playTurn() {
    await this.answer();
    const me = this.room.myNationId;
    const s = this.raw;
    const nation = s.nations[me];
    if (!nation.activeResearch) {
      const tech = pick(getAvailableTechsForNation(me).filter((t) => canResearchTech(s, me, t.id)));
      if (tech) await this.act('researchTech', tech.id);
    }
    const city = pick(Object.values(s.cities).filter((c) => c.nationId === me));
    if (city) {
      const type = pick(Object.keys(UNIT_TYPES).filter((id) => canRecruitLandUnitAtCity(s, city, id).ok));
      if (type) await this.act('recruitUnit', city.id, type);
    }
    const others = this.room.players.filter((p) => !p.isMe && !p.bot).map((p) => p.nationId);
    if (others.length && rnd() < 0.5) {
      await this.act(pick(['toggleTradePact', 'signNonAggression', 'toggleMilitaryAccess', 'toggleAlliance', 'signPeace']), pick(others), []);
    }
    if (rnd() < 0.15) await this.act('declareWar', pick(s.turnOrder.filter((id) => id !== me)));

    for (let n = 0; n < ACTIONS && this.room.isMyTurn && this.req; n++) {
      const now = this.raw;
      const mine = Object.values(now.units).filter((u) => u.nationId === me);
      const enemies = Object.values(now.units).filter((u) => areAtWar(now, me, u.nationId));
      const unit = pick(mine);
      if (!unit) break;
      const victim = enemies.find((e) => canUnitAttack(now, unit, e));
      const siege = Object.values(now.cities).find((c) => c.nationId !== me && canUnitAttackCity(now, unit, c));
      if (victim) await this.act('attackUnit', unit.id, victim.id);
      else if (siege) await this.act('attackCity', unit.id, siege.id);
      else {
        const goals = [...enemies.map((e) => e.coord), ...Object.values(now.cities).filter((c) => areAtWar(now, me, c.nationId)).map((c) => c.coord)];
        const near = (c) => Math.min(...goals.map((g) => hexDistance(c, g)));
        const spots = [...getReachablePaths(now, unit).keys()].map((k) => now.tiles[k].coord).filter((c) => hexKey(c) !== hexKey(unit.coord));
        const spot = goals.length ? spots.sort((a, b) => near(a) - near(b))[0] : pick(spots);
        if (spot) await this.act(rnd() < 0.15 ? 'setAutoMarch' : 'moveUnit', unit.id, spot);
      }
    }
  }
}

const bots = [];
const connected = () => bots.filter((b) => b.req && b.raw && !b.away);
let paused = false;

/** Yeni turda herkes karşılaştırmasını bitirmeden kimse hamle yapmaz. */
async function botLoop(bot) {
  while (!bot.closed) {
    if (paused || bot.away || !bot.req || !bot.raw || bot.room.status === 'lobby') {
      await sleep(50);
      continue;
    }
    const turn = bot.raw.turn;
    if (bot.checkedTurn < turn) {
      await bot.check();
      bot.checkedTurn = turn;
    }
    if (bot.room.status === 'finished') return;
    if (!bot.room.isMyTurn || connected().some((b) => b.checkedTurn < turn)) {
      await bot.event(100);
      continue;
    }
    await bot.playTurn();
    // Arada bir hiç kimse "hazır" demez: tur süresi dolarak da kapanmalı
    if (MODE === 'live' && !EXTERNAL && !SLOW && turn % 10 === 5 && bot === bots[0]) {
      while (bot.raw.turn === turn && !bot.closed && bot.req) await bot.event(200);
      continue;
    }
    for (let i = 0; i < 6 && bot.raw.turn === turn && bot.room.isMyTurn && bot.req; i++) {
      await bot.answer();
      if ((await bot.act('endTurn')).ok) break;
      await bot.event(100);
    }
    await bot.event(300);
  }
}

const stats = (list, key) => {
  const v = list.map((x) => x[key]).sort((a, b) => a - b);
  if (!v.length) return 'ölçüm yok';
  const at = (q) => v[Math.min(v.length - 1, Math.floor(v.length * q))];
  return `ortanca ${at(0.5).toFixed(0)} ms, %95 ${at(0.95).toFixed(0)} ms, en çok ${v.at(-1).toFixed(0)} ms (${v.length} ölçüm)`;
};

// ===== MAÇ =====
const started = Date.now();
let failed = null;
try {
  if (!EXTERNAL) await startServer();
  const host = new Bot('Oyuncu1');
  const made = await api('/api/rooms', { playerName: host.name, scenario: 'grand_europe', mode: MODE });
  assert.ok(made.ok, made.error);
  Object.assign(host, { code: made.code, token: made.token });
  bots.push(host);
  for (let i = 2; i <= PLAYERS; i++) {
    const bot = new Bot(`Oyuncu${i}`);
    const joined = await api(`/api/rooms/${made.code}/join`, { playerName: bot.name });
    assert.ok(joined.ok, joined.error);
    Object.assign(bot, { code: made.code, token: joined.token });
    bots.push(bot);
  }
  for (const b of bots) b.connect();
  while (bots.some((b) => !b.room)) await sleep(50);
  assert.ok((await api(`/api/rooms/${made.code}/start`, { token: host.token })).ok);
  console.log(`${MODE === 'live' ? 'Canlı' : 'Sıra tabanlı'} maç ${made.code}: ${PLAYERS} oyuncu, ${TURNS} tur`);

  const loops = bots.map((b) => botLoop(b));
  const dropAt = Math.max(2, Math.floor(TURNS * 0.25));
  const backAt = dropAt + (TURNS >= 12 ? 3 : 1);
  const restartAt = Math.max(3, Math.floor(TURNS * 0.5));
  let dropped = false, back = false, restarted = false, lastTurn = 0, lastProgress = Date.now();
  while (host.raw?.turn === undefined) await sleep(50);
  for (;;) {
    await sleep(50);
    if (crashed) throw new Error(crashed);
    const turn = host.raw.turn;
    if (turn !== lastTurn) {
      if (turn % 5 === 0) console.log(`  tur ${turn}, ${((Date.now() - started) / 1000).toFixed(0)} sn`);
      lastTurn = turn;
      lastProgress = Date.now();
    }
    const patience = (SLOW ? 600_000 : 60_000) + ROUND_MS;
    if (Date.now() - lastProgress > patience) throw new Error(`Tur ${turn} ilerlemiyor`);
    if (host.room.status === 'finished' || turn > TURNS) break;
    const guest = bots.at(-1);
    if (DROP && !dropped && turn >= dropAt) {
      dropped = true;
      guest.away = true;
      guest.req?.destroy();
      console.log(`  tur ${turn}: ${guest.name} bağlantısı kesildi`);
    }
    if (dropped && !back && turn >= backAt) {
      back = true;
      guest.away = false;
      guest.raw = null;
      guest.connect();
      console.log(`  tur ${turn}: ${guest.name} geri bağlandı`);
    }
    if (RESTART && !restarted && turn >= restartAt) {
      restarted = true;
      paused = true;
      await sleep(300);
      await stopServer();
      for (const b of bots) b.raw = null;
      await startServer();
      while (bots.some((b) => !b.away && !b.raw)) await sleep(50);
      paused = false;
      const now = host.raw.turn;
      console.log(`  tur ${turn}: sunucu yeniden başlatıldı, maç ${now}. turdan sürüyor`);
      if (now < turn) problems.push(`Yeniden başlatınca tur geriye gitti: ${turn} -> ${now}`);
    }
  }
  if (DROP) assert.ok(back, 'Kopan oyuncu geri dönmedi');
  if (RESTART) assert.ok(restarted, 'Sunucu yeniden başlatılmadı');
  if (MODE === 'live' && TURNS >= 40) {
    assert.equal(host.room.status, 'finished');
    assert.ok(host.raw.winnerNationId, 'Kazanan yok');
    await sleep(500);
    for (const b of connected()) await b.check();
  }
  for (const b of bots) b.closed = true;
  for (const b of bots) b.wake();
  await Promise.all(loops);
  console.log(`\nMaç bitti: tur ${host.raw.turn}, durum ${host.room.status}, kazanan ${host.raw.winnerNationId ?? '-'}`);
} catch (err) {
  failed = err;
} finally {
  for (const b of bots) { b.closed = true; b.req?.destroy(); }
  if (server) await stopServer().catch(() => {});
  if (DOCKER) try { execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' }); } catch { /* zaten yok */ }
  fs.rmSync(path.dirname(roomsFile), { recursive: true, force: true });
}

console.log(`Süre: ${((Date.now() - started) / 1000).toFixed(0)} sn`);
console.log(`Durum karşılaştırması: ${bots.reduce((n, b) => n + b.checks, 0)} kez aynı`);
console.log('Komutlar (gönderilen/kabul edilen):', Object.entries(counts).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', '));
console.log('Retler:', Object.entries(refusals).map(([k, n]) => `${k} ${n}`).join(', '));
console.log(`Oyuncu başına inen veri (gzip): ${bots.map((b) => (b.bytes / 1024).toFixed(0)).join(', ')} KB`);
console.log(`En uzun sessizlik: ${Math.max(...bots.map((b) => b.maxGap))} ms`);
if (!EXTERNAL) {
  console.log(`Tur kapanışı işlemci: ${stats(samples.turBitir, 'cpuMs')}`);
  console.log(`Tur kapanışı donma:   ${stats(samples.turBitir, 'ms')}`);
  console.log(`Tur tur donma: ${samples.turBitir.map((x) => x.ms.toFixed(0)).join(' ')}`);
  console.log(`Komut işlemci: ${stats(samples.komut, 'cpuMs')}`);
  console.log(`Komut donma:   ${stats(samples.komut, 'ms')}`);
  console.log(`Bellek en çok: ${Math.max(0, ...samples.bellek.map((x) => x.rssMb)).toFixed(0)} MB`);
}
for (const p of problems.slice(0, 10)) console.log(`SORUN: ${p}`);
if (failed) console.log(`HATA: ${failed.stack ?? failed}`);
console.log(failed || problems.length ? '✖ Deneme başarısız' : '✔ Deneme başarılı');
process.exit(failed || problems.length ? 1 : 0);
