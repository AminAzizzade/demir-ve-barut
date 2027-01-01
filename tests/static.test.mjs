import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

test('Görseller önbellekte kalır, HTML, CSS ve JS her seferinde yenilenir ve sıkıştırılarak gider', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
  });
  const get = (path, headers = {}) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
      const parts = [];
      res.on('data', (p) => parts.push(p));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', reject);
  });
  const file = (path) => fs.readFileSync(new URL(`..${path}`, import.meta.url));
  try {
    await once(child.stdout, 'data');
    const page = (await get('/')).body.toString();
    assert.match((await get('/')).headers['cache-control'], /no-store/);
    assert.equal(zlib.gunzipSync((await get('/', { 'accept-encoding': 'gzip' })).body).toString(), page);
    const preloads = [...page.matchAll(/<link rel="modulepreload" href="([^"]+)" \/>/g)];
    assert.ok(preloads.length > 40);
    for (const [, url] of preloads) assert.equal((await get(url)).status, 200, url);
    assert.equal(page.replace(/<link rel="modulepreload"[^>]*>/g, ''), file('/index.html').toString());
    for (const [url, path] of [['/src/style.css?v=1', '/src/style.css'], ['/dist/main.js', '/dist/main.js'], ['/dist/main', '/dist/main.js']]) {
      const zip = await get(url, { 'accept-encoding': 'gzip, br' });
      assert.equal(zip.status, 200);
      assert.match(zip.headers['cache-control'], /no-store/);
      assert.equal(zip.headers['content-encoding'], 'gzip', url);
      assert.deepEqual(zlib.gunzipSync(zip.body), file(path));
      const plain = await get(url);
      assert.equal(plain.headers['content-encoding'], undefined);
      assert.deepEqual(plain.body, file(path));
    }
    const image = '/assets/divan/crest.webp';
    const first = await get(image, { 'accept-encoding': 'gzip' });
    assert.match(first.headers['cache-control'], /max-age=86400/);
    assert.equal(first.headers['content-encoding'], undefined);
    assert.deepEqual(first.body, file(image));
    const again = await get(image, { 'if-none-match': first.headers.etag });
    assert.equal(again.status, 304);
    assert.equal(again.body.length, 0);
    assert.match((await get('/assets/map_sprites/west7.png?v=1')).headers['cache-control'], /max-age=31536000/);
    assert.equal((await get('/assets/divan')).status, 404);
  } finally {
    child.kill();
  }
});
