import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { LIMITS, MAX_ROOMS_PER_ADDRESS, RateLimiter, clientAddress } from './server/limits.mjs';
import { RoomManager } from './server/rooms.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 5173);
const HOST = process.env.HOST ?? '0.0.0.0';

// Deneme betiği kısa turlarla ve ayrı bir kayıt dosyasıyla çalışır (scripts/mac-denemesi.mjs)
const roomManager = new RoomManager(process.env.ROOMS_FILE || undefined, {
  liveRoundMs: Number(process.env.LIVE_ROUND_MS) || undefined,
  awayMs: Number(process.env.AWAY_MS) || undefined,
});

const limiter = new RateLimiter();
// Render bu değişkeni kendisi koyar. Bilgisayarda vekil olmadığı için başlıklara bakılmaz.
const BEHIND_PROXY = process.env.RENDER === 'true';

/** Sınır aşıldıysa 429 yanıtını gönderir ve true döner. */
function limited(res, kind, who) {
  const wait = limiter.take(kind, who);
  if (wait) tooMany(res, LIMITS[kind].error, wait);
  return wait > 0;
}
function tooMany(res, error, wait) {
  res.setHeader('Retry-After', String(wait));
  sendJson(res, 429, { ok: false, error });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  let body = Buffer.from(JSON.stringify(data));
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
  if (body.length > 1400 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] ?? '')) {
    body = zlib.gzipSync(body);
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, headers);
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

// Her açılışta yeniden inen dosyalar. Yavaş telefon için sıkıştırılır, sıkıştırılmış hâli dosya değişene kadar bellekte kalır.
const TEXT_FILES = new Set(['.html', '.css', '.js', '.mjs']);
const zipped = new Map();
function zippedFile(filePath, stat) {
  const version = `${stat.size}|${stat.mtimeMs}`;
  let entry = zipped.get(filePath);
  if (entry?.version !== version) {
    entry = { version, body: zlib.gzipSync(fs.readFileSync(filePath)) };
    zipped.set(filePath, entry);
  }
  return entry.body;
}

/**
 * Oyunun JS dosyaları birbirini çağırır. Tarayıcı bunları sırayla keşfederse yavaş bağlantıda açılış uzar,
 * bu yüzden sayfaya hepsini baştan isteyen satırlar eklenir.
 */
function modulePreloads() {
  const found = new Set();
  const visit = (file) => {
    if (found.has(file) || !fs.existsSync(file)) return;
    found.add(file);
    for (const [, to] of fs.readFileSync(file, 'utf8').matchAll(/^(?:import|export)\b[^'"]*['"](\.[^'"]+)['"]/gm)) visit(path.resolve(path.dirname(file), to));
  };
  visit(path.join(__dirname, 'dist', 'main.js'));
  return [...found].slice(1).map((f) => `<link rel="modulepreload" href="/${path.relative(__dirname, f).replaceAll('\\', '/')}" />`).join('');
}
let indexPage = null;
function readIndex(stat) {
  if (indexPage?.mtimeMs !== stat.mtimeMs) {
    const body = Buffer.from(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('</head>', `${modulePreloads()}</head>`));
    indexPage = { mtimeMs: stat.mtimeMs, body, zip: zlib.gzipSync(body) };
  }
  return indexPage;
}

// Tarayıcının ihtiyaç duyduğu dosyalar. Kayıtlar, sunucu kodu ve .git dışarıya açılmaz.
function isPublicFile(relPath) {
  return relPath === 'index.html' || /^(assets|dist)\//.test(relPath) || /^src\/[\w.-]+\.css$/.test(relPath);
}

const server = http.createServer(async (req, res) => {
  let parsedUrl;
  try {
    parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    sendJson(res, 400, { ok: false, error: 'Geçersiz adres.' });
    return;
  }
  const urlPath = parsedUrl.pathname;
  const method = req.method ?? 'GET';

  // Healthcheck for cloud hosting (Render / Railway / Fly.io)
  if (urlPath === '/healthz') {
    roomManager.cleanupStaleRooms();
    sendJson(res, 200, { ok: true, rooms: roomManager.rooms.size, uptimeSec: Math.round(process.uptime()) });
    return;
  }

  // Multiplayer REST + SSE API
  if (urlPath.startsWith('/api/rooms') || urlPath === '/api/quick') {
    const address = clientAddress(req, BEHIND_PROXY);
    try {
      if (urlPath === '/api/quick') {
        if (method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Yalnızca POST.' });
        if (limited(res, 'quick', address)) return;
        const result = roomManager.quickPlay(await readJsonBody(req));
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      // GET /api/rooms -> open lobbies
      if (method === 'GET' && urlPath === '/api/rooms') {
        if (limited(res, 'general', address)) return;
        sendJson(res, 200, { ok: true, rooms: roomManager.listOpenRooms() });
        return;
      }

      // POST /api/rooms -> create room
      if (method === 'POST' && urlPath === '/api/rooms') {
        if (limited(res, 'create', address)) return;
        if (roomManager.countRoomsFrom(address) >= MAX_ROOMS_PER_ADDRESS) {
          return tooMany(res, 'Çok fazla açık odan var. Önce onlardan birini kullan.', 600);
        }
        const body = await readJsonBody(req);
        const result = roomManager.createRoom(body, address);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      // /api/rooms/:code/:sub
      const parts = urlPath.split('/').filter(Boolean); // ['api', 'rooms', code, sub?]
      const code = parts[2];
      const sub = parts[3] ?? '';

      if (method === 'GET' && code && sub === 'events') {
        const token = parsedUrl.searchParams.get('token') ?? '';
        if (limited(res, ...(roomManager.hasPlayer(code, token) ? ['rejoin', `akış|${token}`] : ['general', address]))) return;
        roomManager.attachSSE(code, token, req, res);
        return;
      }

      if (method === 'POST' && code && sub === 'join') {
        const body = await readJsonBody(req);
        // Oyuncu kendi maçına dönerken adres sınırına takılmaz
        if (limited(res, ...(roomManager.hasPlayer(code, body.token) ? ['rejoin', body.token] : ['join', address]))) return;
        const result = roomManager.joinRoom(code, body);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'leave') {
        const body = await readJsonBody(req);
        if (limited(res, 'general', address)) return;
        const result = roomManager.leaveQuick(code, body.token);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'nation') {
        const body = await readJsonBody(req);
        if (limited(res, 'general', address)) return;
        const result = roomManager.selectNation(code, body.token, body.nationId);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'start') {
        const body = await readJsonBody(req);
        if (limited(res, 'general', address)) return;
        const result = roomManager.startGame(code, body.token);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'action') {
        const body = await readJsonBody(req);
        if (limited(res, ...(roomManager.hasPlayer(code, body.token) ? ['action', body.token] : ['general', address]))) return;
        // Yeni durum herkese, hamleyi yapana da, olay akışından gider
        const { state: _state, visualEvents: _events, ...result } = roomManager.handleAction(code, body.token, body.method, body.args);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'chat') {
        const body = await readJsonBody(req);
        if (limited(res, ...(roomManager.hasPlayer(code, body.token) ? ['chat', body.token] : ['general', address]))) return;
        const result = roomManager.postChat(code, body.token, body.text);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Bilinmeyen API yolu.' });
      return;
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Sunucu hatası' });
      return;
    }
  }

  // Static files (only the public parts of the project)
  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  let filePath = path.resolve(__dirname, relPath);
  if (!filePath.startsWith(__dirname + path.sep) || !isPublicFile(relPath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  if (!fs.existsSync(filePath) && fs.existsSync(`${filePath}.js`)) {
    filePath = `${filePath}.js`;
  }

  const stat = fs.statSync(filePath, { throwIfNoEntry: false });
  if (!stat || stat.isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath);
  const headers = { 'Content-Type': MIME[ext] ?? 'application/octet-stream' };
  if (TEXT_FILES.has(ext)) {
    headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
    headers.Vary = 'Accept-Encoding';
    if (/\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' });
      res.end(relPath === 'index.html' ? readIndex(stat).zip : zippedFile(filePath, stat));
      return;
    }
    if (relPath === 'index.html') {
      res.writeHead(200, headers);
      res.end(readIndex(stat).body);
      return;
    }
  } else {
    // Görsel değişince adresindeki ?v= sayısı artar. Sayısı olmayanlar günde bir kez sorulur.
    headers['Cache-Control'] = `public, max-age=${parsedUrl.searchParams.has('v') ? 31536000 : 86400}`;
    headers.ETag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`;
    if (req.headers['if-none-match'] === headers.ETag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
  }
  const stream = fs.createReadStream(filePath);
  stream.on('open', () => res.writeHead(200, headers));
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Demir ve Barut online sunucu hazır -> http://localhost:${PORT}`);
});
