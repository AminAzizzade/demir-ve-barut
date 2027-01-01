import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RoomManager } from '../server/rooms.mjs';

/** Gerçek sunucuyu açar. `env` ile Render'daki gibi vekil arkasında da çalışır. */
async function withServer(env, run) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demir-'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { ...process.env, RENDER: '', PORT: String(port), HOST: '127.0.0.1', ROOMS_FILE: path.join(dir, 'rooms.json'), ...env },
  });
  const streams = [];
  const call = async (url, body, headers = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, retry: res.headers.get('retry-after'), ...(await res.json()) };
  };
  const stream = async (code, token) => {
    const stop = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/rooms/${code}/events?token=${token}`, { signal: stop.signal });
    const s = { status: res.status, text: '', closed: false, stop: () => stop.abort() };
    streams.push(s);
    s.done = (async () => {
      try {
        for await (const part of res.body) s.text += Buffer.from(part).toString();
      } catch { /* deneme kapattı */ }
      s.closed = true;
    })();
    return s;
  };
  try {
    await once(child.stdout, 'data');
    await run({ call, stream });
  } finally {
    for (const s of streams) s.stop();
    const gone = once(child, 'exit');
    child.kill();
    await gone;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
/** Sınıra takılana kadar tekrarlar, kaçıncıda takıldığını döner */
async function untilLimited(max, send) {
  for (let i = 0; i < max; i++) {
    const r = await send(i);
    if (r.status === 429) {
      assert.match(r.error, /Çok|çok/);
      assert.ok(Number(r.retry) >= 1);
      return i;
    }
  }
  return -1;
}

test('Sınır: bir adres sunucuyu odayla dolduramaz, başka adres oda kurabilir', async () => {
  await withServer({ RENDER: 'true' }, async ({ call }) => {
    const from = (ip, extra) => ({ 'cf-connecting-ip': ip, ...extra });
    const n = await untilLimited(40, (i) => call('/api/rooms', { playerName: 'A' }, from('203.0.113.5', { 'x-forwarded-for': `10.9.8.${i}, 203.0.113.5` })));
    assert.ok(n >= 5 && n <= 15, `${n}. odada durdu`);
    assert.equal((await call('/api/rooms', { playerName: 'B' }, from('203.0.113.6'))).status, 200);
    // Aynı IPv6 ağından adres değiştirmek sınırı aşmaz
    const six = await untilLimited(40, (i) => call('/api/rooms', { playerName: 'C' }, from(`2001:db8:1:2::${i + 1}`)));
    assert.ok(six > 0);
  });
});

test('Sınır: vekil başlığı yalnızca son eklenen değerden okunur, vekil yoksa hiç okunmaz', async () => {
  for (const env of [{ RENDER: 'true' }, {}]) {
    await withServer(env, async ({ call }) => {
      const n = await untilLimited(40, (i) => call('/api/rooms', { playerName: 'A' }, { 'x-forwarded-for': `198.51.100.${i}, 203.0.113.9`, ...(env.RENDER ? {} : { 'cf-connecting-ip': `198.51.100.${i}` }) }));
      assert.ok(n > 0, 'Sahte başlık sınırı aştı');
    });
  }
});

test('Sınır: oda kodu deneyerek arama durdurulur', async () => {
  await withServer({}, async ({ call }) => {
    assert.ok(await untilLimited(200, () => call('/api/rooms/ABCDEF/join', { playerName: 'X' })) > 0);
    assert.ok(await untilLimited(400, () => call('/api/rooms/ABCDEF/action', { token: 'yok', method: 'endTurn' })) > 0);
  });
});

test('Sınır: sohbet ve komut seli yalnızca yapanı durdurur', async () => {
  await withServer({}, async ({ call }) => {
    const a = await call('/api/quick', { playerName: 'Ahmet' });
    const b = await call('/api/quick', { playerName: 'Mehmet' });
    assert.equal(a.code, b.code);
    assert.ok(await untilLimited(40, () => call(`/api/rooms/${a.code}/chat`, { token: a.token, text: 'sel' })) >= 4);
    assert.equal((await call(`/api/rooms/${a.code}/chat`, { token: b.token, text: 'merhaba' })).status, 200);
    let limited = 0;
    for (let i = 0; i < 6; i++) {
      const all = await Promise.all(Array.from({ length: 30 }, () => call(`/api/rooms/${a.code}/action`, { token: a.token, method: 'renameUnit', args: ['yok', 'x'] })));
      limited += all.filter((r) => r.status === 429).length;
    }
    assert.ok(limited > 50, `${limited} komut durduruldu`);
    assert.notEqual((await call(`/api/rooms/${a.code}/action`, { token: b.token, method: 'renameUnit', args: ['yok', 'x'] })).status, 429);
  });
});

test('Sınır: bir oyuncunun en çok 3 açık akışı olur, en eskisi kapatılır ve oyuncu bağlı kalır', async () => {
  await withServer({}, async ({ call, stream }) => {
    const a = await call('/api/quick', { playerName: 'Ahmet' });
    const all = [];
    for (let i = 0; i < 5; i++) all.push(await stream(a.code, a.token));
    await Promise.race([Promise.all([all[0].done, all[1].done]), new Promise((r) => setTimeout(r, 2000))]);
    assert.ok(all[0].text.includes('event: replaced'));
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(all.map((s) => s.closed), [true, true, false, false, false]);
    const again = await call(`/api/rooms/${a.code}/join`, { token: a.token });
    assert.equal(again.room.players.find((p) => p.isMe).connected, true);
  });
});

test('Sınır: aynı adresten 7 kişi girer, oynar, sohbet eder ve sayfayı yeniler', async () => {
  await withServer({ LIVE_ROUND_MS: '600000' }, async ({ call, stream }) => {
    const team = await Promise.all(Array.from({ length: 7 }, (_, i) => call('/api/quick', { playerName: `Oyuncu ${i + 1}` })));
    assert.equal(new Set(team.map((p) => p.code)).size, 1);
    const bad = [];
    const ok = async (p) => { const r = await p; if (r.status === 429) bad.push(r.error); return r; };
    await Promise.all(team.map(async (p) => {
      for (let round = 0; round < 3; round++) {
        const s = await stream(p.code, p.token);
        assert.equal(s.status, 200);
        const me = await ok(call(`/api/rooms/${p.code}/join`, { token: p.token }));
        const mine = Object.values(me.state.units).filter((u) => u.nationId === me.room.myNationId);
        for (let i = 0; i < 12; i++) await ok(call(`/api/rooms/${p.code}/action`, { token: p.token, method: 'renameUnit', args: [mine[i % mine.length].id, `Alay ${i}`] }));
        await ok(call(`/api/rooms/${p.code}/chat`, { token: p.token, text: `tur ${round}` }));
        await ok(call('/api/rooms'));
        s.stop();
      }
    }));
    assert.deepEqual(bad, []);
  });
});

test('Boş ve bitmiş odalar süresi geçince silinir, oynanan oda silinmez', () => {
  const mgr = new RoomManager(null);
  const room = (setup) => {
    const r = mgr.rooms.get(mgr.createRoom({ playerName: 'A', mode: 'live' }).code);
    setup(r);
    return r.code;
  };
  const ago = (min) => Date.now() - min * 60_000;
  const gone = [
    room((r) => { r.updatedAt = ago(46); }),
    room((r) => { r.updatedAt = ago(46); r.status = 'finished'; }),
    room((r) => { r.updatedAt = ago(11); r.quick = true; r.status = 'playing'; }),
    room((r) => { r.updatedAt = ago(12 * 60 + 1); r.status = 'playing'; }),
  ];
  const kept = [
    room((r) => { r.updatedAt = ago(5); }),
    room((r) => { r.updatedAt = ago(60); r.status = 'playing'; }),
    room((r) => { r.updatedAt = ago(900); r.status = 'playing'; [...r.players.values()][0].connected = true; }),
  ];
  mgr.cleanupStaleRooms();
  assert.ok(gone.every((c) => !mgr.rooms.has(c)));
  assert.ok(kept.every((c) => mgr.rooms.has(c)));
});
