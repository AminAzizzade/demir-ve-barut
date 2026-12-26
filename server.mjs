import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RoomManager } from './server/rooms.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 5173);
const HOST = process.env.HOST ?? '0.0.0.0';

const roomManager = new RoomManager();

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
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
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

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const urlPath = parsedUrl.pathname;
  const method = req.method ?? 'GET';

  // Healthcheck for cloud hosting (Render / Railway / Fly.io)
  if (urlPath === '/healthz') {
    sendJson(res, 200, { ok: true, rooms: roomManager.rooms.size, uptimeSec: Math.round(process.uptime()) });
    return;
  }

  // Multiplayer REST + SSE API
  if (urlPath.startsWith('/api/rooms')) {
    try {
      // GET /api/rooms -> open lobbies
      if (method === 'GET' && urlPath === '/api/rooms') {
        sendJson(res, 200, { ok: true, rooms: roomManager.listOpenRooms() });
        return;
      }

      // POST /api/rooms -> create room
      if (method === 'POST' && urlPath === '/api/rooms') {
        const body = await readJsonBody(req);
        const result = roomManager.createRoom(body);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      // /api/rooms/:code/:sub
      const parts = urlPath.split('/').filter(Boolean); // ['api', 'rooms', code, sub?]
      const code = parts[2];
      const sub = parts[3] ?? '';

      if (method === 'GET' && code && sub === 'events') {
        const token = parsedUrl.searchParams.get('token') ?? '';
        roomManager.attachSSE(code, token, req, res);
        return;
      }

      if (method === 'POST' && code && sub === 'join') {
        const body = await readJsonBody(req);
        const result = roomManager.joinRoom(code, body);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'nation') {
        const body = await readJsonBody(req);
        const result = roomManager.selectNation(code, body.token, body.nationId);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'start') {
        const body = await readJsonBody(req);
        const result = roomManager.startGame(code, body.token);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'action') {
        const body = await readJsonBody(req);
        const result = roomManager.handleAction(code, body.token, body.method, body.args);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (method === 'POST' && code && sub === 'chat') {
        const body = await readJsonBody(req);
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

  // Static files (safe path resolution inside project root)
  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  let filePath = path.resolve(__dirname, relPath);
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) && fs.existsSync(`${filePath}.js`)) {
    filePath = `${filePath}.js`;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath);
  const headers = {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    ...(ext === '.html' || ext === '.css' || ext === '.js' || ext === '.mjs'
      ? { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
      : {}),
  };
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Demir ve Barut online sunucu hazır -> http://localhost:${PORT}`);
});
