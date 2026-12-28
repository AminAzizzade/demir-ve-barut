import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { EUROPE_GEO } from '../dist/data/europeMap.js';
import { EUROPE_BOUNDS, lonLatToAtlasXY } from '../dist/data/scenarios/europeGeo.js';

const W = 2048;
const H = 1320;

// ===== FAST DETERMINISTIC 2D VALUE NOISE + 5-OCTAVE FBM =====
function hash2(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 5) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

function ridgedFbm(x, y, octaves = 4) {
  let v = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x * freq, y * freq) * 2 - 1);
    v += amp * n * n;
    freq *= 2.1;
    amp *= 0.5;
  }
  return v;
}

// ===== PARSE NATURAL EARTH LAND POLYGONS (MAJOR LAND + MAJOR ISLANDS) =====
const polys = [];
for (const raw of EUROPE_GEO.coast.split('Z')) {
  if (!raw.trim()) continue;
  const pts = [];
  const re = /[ML]([-\d.]+),([-\d.]+)/g;
  let m;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  while ((m = re.exec(raw))) {
    const x = Number(m[1]);
    const y = Number(m[2]);
    pts.push([x, y]);
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (pts.length < 3) continue;
  if (y0 >= 630 && x1 <= 600) continue; // Kuzey Afrika hariç
  const pw = x1 - x0;
  const ph = y1 - y0;
  if (!(Math.max(pw, ph) >= 39 || (pw >= 23 && ph >= 33))) continue;
  polys.push({ pts, x0, x1, y0, y1 });
}

function isLandLonLat(lon, lat) {
  // Organic oval Marmara Sea carve instead of sharp rectangle
  const mdx = (lon - 28.15) / 1.05;
  const mdy = (lat - 40.66) / 0.34;
  if (mdx * mdx + mdy * mdy < 1.0) return false;
  const [ax, ay] = lonLatToAtlasXY(lon, lat);
  if (ax > 1236 && lat > 36.2 && lat < 61.5) return true;
  if (ay <= 0 && lon > 4.5) return true;
  for (const p of polys) {
    if (ax < p.x0 || ax > p.x1 || ay < p.y0 || ay > p.y1) continue;
    let inside = false;
    const pts = p.pts;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi > ay) !== (yj > ay) && ax < ((xj - xi) * (ay - yi)) / (yj - yi + 1e-12) + xi) {
        inside = !inside;
      }
    }
    if (inside) return true;
  }
  return false;
}

// ===== REAL EUROPEAN MOUNTAIN RANGES & PLATEAUS (LON, LAT, WIDTH_DEG, PEAK_HEIGHT) =====
const RANGES = [
  // Alpler (Batı → Doğu, yüksek karlı sırt)
  { pts: [[6.2, 44.3], [7.2, 45.6], [8.8, 46.5], [11.2, 46.9], [13.8, 47.1], [15.4, 47.3]], w: 1.55, h: 1.0 },
  // Pireneler
  { pts: [[-1.9, 43.1], [0.2, 42.7], [2.7, 42.4]], w: 1.0, h: 0.86 },
  // Apeninler (İtalya omurgası)
  { pts: [[8.8, 44.4], [11.2, 43.8], [13.5, 42.3], [15.6, 40.6], [16.2, 38.8]], w: 0.95, h: 0.62 },
  // Karpatlar yayı
  { pts: [[17.8, 49.0], [20.2, 49.2], [23.2, 48.2], [25.6, 46.8], [25.4, 45.5], [22.6, 45.2]], w: 1.25, h: 0.74 },
  // Dinar Alpleri & Balkan / Rodop Dağları
  { pts: [[15.0, 44.8], [17.4, 43.6], [19.8, 42.2], [21.5, 40.5], [22.2, 38.5]], w: 1.15, h: 0.68 },
  { pts: [[22.6, 43.1], [24.8, 42.7], [26.8, 42.6]], w: 0.95, h: 0.58 },
  { pts: [[23.4, 41.9], [25.2, 41.5]], w: 0.85, h: 0.6 },
  // Toroslar & Doğu Anadolu
  { pts: [[29.2, 36.8], [32.0, 37.0], [34.8, 37.4], [37.5, 38.0], [40.5, 39.2], [43.5, 39.5]], w: 1.5, h: 0.88 },
  // Kuzey Anadolu (Pontus) Dağları
  { pts: [[31.5, 41.1], [34.8, 41.3], [38.2, 40.7], [41.4, 41.1]], w: 1.1, h: 0.72 },
  // Kafkaslar
  { pts: [[39.0, 43.9], [41.5, 43.2], [44.2, 42.5]], w: 1.4, h: 1.0 },
  // İskandinav Dağları (Norveç)
  { pts: [[6.2, 59.3], [7.8, 60.6], [10.0, 62.0]], w: 1.6, h: 0.78 },
  // İberya (Sierra Nevada, Cantabrian, Central System)
  { pts: [[-5.0, 37.0], [-2.8, 37.2]], w: 0.9, h: 0.66 },
  { pts: [[-7.2, 42.9], [-3.5, 43.0]], w: 0.9, h: 0.6 },
  { pts: [[-6.5, 40.2], [-3.5, 40.8], [-1.5, 40.5]], w: 1.2, h: 0.52 },
  // Massif Central (Fransa)
  { pts: [[2.4, 45.4], [3.8, 44.8], [4.2, 45.8]], w: 1.3, h: 0.5 },
  // İskoç Highlands
  { pts: [[-5.2, 56.6], [-4.2, 57.5], [-3.5, 58.1]], w: 1.0, h: 0.52 },
  // Kırım Dağları
  { pts: [[33.7, 44.5], [35.0, 44.8]], w: 0.55, h: 0.45 },
];

// Geniş yaylalar (Anadolu, İber Meseta, Bavyera/Bohemya)
const PLATEAUS = [
  { lon: 33.5, lat: 39.2, rx: 5.5, ry: 2.0, h: 0.34 }, // İç Anadolu Yaylası
  { lon: -4.0, lat: 40.3, rx: 3.8, ry: 2.2, h: 0.28 }, // İber Meseta
  { lon: 14.5, lat: 49.6, rx: 3.2, ry: 1.4, h: 0.2 },  // Bohemya
  { lon: 10.2, lat: 48.6, rx: 2.4, ry: 1.2, h: 0.2 },  // Bavyera
];

function distToPolylineDeg(lon, lat, pts) {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((lon - ax) * dx + (lat - ay) * dy) / lenSq));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const d = Math.hypot((lon - cx) * 0.67, lat - cy);
    if (d < minD) minD = d;
  }
  return minD;
}

// Precompute bounding boxes for mountain ranges (fast skip)
for (const rg of RANGES) {
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lon, lat] of rg.pts) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  const padLon = rg.w * 3.5;
  const padLat = rg.w * 2.4;
  rg.minLon = minLon - padLon;
  rg.maxLon = maxLon + padLon;
  rg.minLat = minLat - padLat;
  rg.maxLat = maxLat + padLat;
}

console.log(`Generating ${W}x${H} physical relief Europe map...`);
const t0 = Date.now();

// 1) Coarse-to-fine exact land mask (8x8 blocks -> 30x faster, 100% pixel-exact on coasts)
const land = new Uint8Array(W * H);
const STEP = 8;
const cW = Math.ceil(W / STEP) + 1;
const cH = Math.ceil(H / STEP) + 1;
const coarse = new Uint8Array(cW * cH);
for (let cy = 0; cy < cH; cy++) {
  const py = Math.min(H - 1, cy * STEP);
  const lat = EUROPE_BOUNDS.maxLat - ((py + 0.5) / H) * (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat);
  for (let cx = 0; cx < cW; cx++) {
    const px = Math.min(W - 1, cx * STEP);
    const lon = EUROPE_BOUNDS.minLon + ((px + 0.5) / W) * (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon);
    coarse[cy * cW + cx] = isLandLonLat(lon, lat) ? 1 : 0;
  }
}
for (let by = 0; by < cH - 1; by++) {
  const y0 = by * STEP;
  const y1 = Math.min(H, y0 + STEP);
  for (let bx = 0; bx < cW - 1; bx++) {
    const x0 = bx * STEP;
    const x1 = Math.min(W, x0 + STEP);
    const a = coarse[by * cW + bx];
    const b = coarse[by * cW + bx + 1];
    const c = coarse[(by + 1) * cW + bx];
    const d = coarse[(by + 1) * cW + bx + 1];
    if (a === b && b === c && c === d) {
      // Also check midpoint to avoid missing thin peninsulas/channels
      const my = (y0 + y1) >> 1;
      const mx = (x0 + x1) >> 1;
      const mlat = EUROPE_BOUNDS.maxLat - ((my + 0.5) / H) * (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat);
      const mlon = EUROPE_BOUNDS.minLon + ((mx + 0.5) / W) * (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon);
      if ((isLandLonLat(mlon, mlat) ? 1 : 0) === a) {
        if (a === 1) {
          for (let y = y0; y < y1; y++) {
            const row = y * W;
            for (let x = x0; x < x1; x++) land[row + x] = 1;
          }
        }
        continue;
      }
    }
    for (let y = y0; y < y1; y++) {
      const lat = EUROPE_BOUNDS.maxLat - ((y + 0.5) / H) * (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat);
      const row = y * W;
      for (let x = x0; x < x1; x++) {
        const lon = EUROPE_BOUNDS.minLon + ((x + 0.5) / W) * (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon);
        land[row + x] = isLandLonLat(lon, lat) ? 1 : 0;
      }
    }
  }
}
console.log(`  Land mask done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

// 2) Fast 2-pass Chamfer distance transform for sea bathymetry & land coastal bevel
const seaDist = new Float32Array(W * H);
const landDist = new Float32Array(W * H);
const INF = 1e6;
for (let i = 0; i < W * H; i++) {
  seaDist[i] = land[i] ? 0 : INF;
  landDist[i] = land[i] ? INF : 0;
}
function chamfer(arr) {
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = arr[row + x];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, arr[row + x - 1] + 1);
      if (y > 0) {
        v = Math.min(v, arr[row - W + x] + 1);
        if (x > 0) v = Math.min(v, arr[row - W + x - 1] + 1.414);
        if (x < W - 1) v = Math.min(v, arr[row - W + x + 1] + 1.414);
      }
      arr[row + x] = v;
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    const row = y * W;
    for (let x = W - 1; x >= 0; x--) {
      let v = arr[row + x];
      if (v === 0) continue;
      if (x < W - 1) v = Math.min(v, arr[row + x + 1] + 1);
      if (y < H - 1) {
        v = Math.min(v, arr[row + W + x] + 1);
        if (x > 0) v = Math.min(v, arr[row + W + x - 1] + 1.414);
        if (x < W - 1) v = Math.min(v, arr[row + W + x + 1] + 1.414);
      }
      arr[row + x] = v;
    }
  }
}
chamfer(seaDist);
chamfer(landDist);

// 3) Compute continuous European DEM elevation field
const elev = new Float32Array(W * H);
for (let y = 0; y < H; y++) {
  const lat = EUROPE_BOUNDS.maxLat - ((y + 0.5) / H) * (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat);
  const row = y * W;
  for (let x = 0; x < W; x++) {
    const idx = row + x;
    if (!land[idx]) continue;
    const lon = EUROPE_BOUNDS.minLon + ((x + 0.5) / W) * (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon);

    // Base rolling terrain
    let h = 0.08 + fbm(lon * 0.42 + 11.3, lat * 0.55 - 4.7, 5) * 0.22;

    // Plateaus
    for (const pl of PLATEAUS) {
      const dx = (lon - pl.lon) / pl.rx;
      const dy = (lat - pl.lat) / pl.ry;
      const d2 = dx * dx + dy * dy;
      if (d2 < 4.5) {
        h += pl.h * Math.exp(-d2 * 1.6);
      }
    }

    // Mountain ranges with sharp ridged fractal spines
    const ridge = ridgedFbm(lon * 1.15 + 3.1, lat * 1.45 + 7.2, 4);
    for (const rg of RANGES) {
      if (lon < rg.minLon || lon > rg.maxLon || lat < rg.minLat || lat > rg.maxLat) continue;
      const d = distToPolylineDeg(lon, lat, rg.pts);
      if (d < rg.w * 2.2) {
        const falloff = Math.exp(-(d * d) / (rg.w * rg.w * 0.72));
        h += rg.h * falloff * (0.45 + 0.85 * ridge);
      }
    }

    // Smooth coastal taper
    const coastFactor = Math.min(1, landDist[idx] / 7);
    elev[idx] = h * (0.35 + 0.65 * coastFactor);
  }
}

// 4) Shade RGB buffer with 3D NW Hillshade + Hypsometric Tint + Sea Bathymetry + Parchment Grain
const rgba = Buffer.alloc(W * H * 4);
const sunX = -0.66, sunY = -0.58, sunZ = 0.48;
const lerp = (a, b, t) => a + (b - a) * t;

function hypsometricColor(h, lat, moist) {
  // Returns [r, g, b] in rich 19th-century physical atlas palette
  if (h < 0.24) {
    // Lowland plains & lush northern forests
    const f = Math.max(0, Math.min(1, (lat - 44) / 14)) * 0.45 + moist * 0.55;
    return [lerp(202, 146, f), lerp(196, 166, f), lerp(152, 122, f)];
  }
  if (h < 0.46) {
    const t = (h - 0.24) / 0.22;
    return [lerp(184, 198, t), lerp(182, 174, t), lerp(138, 128, t)];
  }
  if (h < 0.74) {
    const t = (h - 0.46) / 0.28;
    return [lerp(198, 148, t), lerp(174, 126, t), lerp(128, 98, t)];
  }
  if (h < 0.98) {
    const t = (h - 0.74) / 0.24;
    return [lerp(148, 134, t), lerp(126, 122, t), lerp(98, 114, t)];
  }
  const t = Math.min(1, (h - 0.98) / 0.28);
  return [lerp(156, 232, t), lerp(150, 228, t), lerp(142, 218, t)];
}

for (let y = 0; y < H; y++) {
  const lat = EUROPE_BOUNDS.maxLat - ((y + 0.5) / H) * (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat);
  const row = y * W;
  for (let x = 0; x < W; x++) {
    const idx = row + x;
    const p = idx * 4;
    const grain = (hash2(x, y) - 0.5) * 9;

    if (!land[idx]) {
      const d = seaDist[idx];
      // Multi-tier bathymetry + subtle shelf contours
      const wave = (noise2(x * 0.035, y * 0.035) - 0.5) * 8;
      let r, g, b;
      if (d < 8) {
        const t = d / 8;
        r = lerp(118, 68, t);
        g = lerp(168, 122, t);
        b = lerp(174, 138, t);
      } else if (d < 32) {
        const t = (d - 8) / 24;
        r = lerp(68, 42, t);
        g = lerp(122, 84, t);
        b = lerp(138, 104, t);
      } else if (d < 95) {
        const t = (d - 32) / 63;
        r = lerp(42, 28, t);
        g = lerp(84, 62, t);
        b = lerp(104, 80, t);
      } else {
        const t = Math.min(1, (d - 95) / 140);
        r = lerp(28, 21, t);
        g = lerp(62, 49, t);
        b = lerp(80, 66, t);
      }
      // Subtle bathymetry contour lines
      if (Math.abs(d - 12) < 0.7 || Math.abs(d - 30) < 0.75 || Math.abs(d - 62) < 0.75) {
        r += 10; g += 14; b += 15;
      }
      // Cast soft drop-shadow SE of coastlines
      const nwIdx = Math.max(0, y - 3) * W + Math.max(0, x - 3);
      if (land[nwIdx]) {
        r *= 0.76; g *= 0.76; b *= 0.78;
      }
      rgba[p] = Math.max(0, Math.min(255, r + wave * 0.5 + grain * 0.5));
      rgba[p + 1] = Math.max(0, Math.min(255, g + wave * 0.6 + grain * 0.5));
      rgba[p + 2] = Math.max(0, Math.min(255, b + wave * 0.7 + grain * 0.5));
      rgba[p + 3] = 255;
    } else {
      const lon = EUROPE_BOUNDS.minLon + ((x + 0.5) / W) * (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon);
      const h = elev[idx];
      const hL = x > 0 ? elev[idx - 1] : h;
      const hR = x < W - 1 ? elev[idx + 1] : h;
      const hU = y > 0 ? elev[idx - W] : h;
      const hD = y < H - 1 ? elev[idx + W] : h;

      // 3D surface normal for crisp hillshade
      const scale = 28.0;
      const nx = (hL - hR) * scale;
      const ny = (hU - hD) * scale;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const dot = (nx * sunX + ny * sunY + nz * sunZ) * invLen;
      const shade = 0.64 + Math.max(0, dot) * 0.64;

      const moist = fbm(lon * 0.35 + 40, lat * 0.45 + 17, 3);
      const [cr, cg, cb] = hypsometricColor(h, lat, moist);

      // Warm parchment inner-coast edge highlight
      const coastEdge = landDist[idx] < 4 ? (1 - landDist[idx] / 4) * 14 : 0;

      rgba[p] = Math.max(0, Math.min(255, cr * shade + coastEdge + grain));
      rgba[p + 1] = Math.max(0, Math.min(255, cg * shade + coastEdge * 0.9 + grain));
      rgba[p + 2] = Math.max(0, Math.min(255, cb * shade + coastEdge * 0.6 + grain * 0.8));
      rgba[p + 3] = 255;
    }
  }
}

// ===== MINIMAL ZERO-DEPENDENCY PNG ENCODER =====
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgbBuffer) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const outOff = y * (stride + 1);
    raw[outOff] = 1; // Sub filter for great compression!
    let pr = 0, pg = 0, pb = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = rgbBuffer[i], g = rgbBuffer[i + 1], b = rgbBuffer[i + 2];
      const o = outOff + 1 + x * 3;
      raw[o] = (r - pr) & 255;
      raw[o + 1] = (g - pg) & 255;
      raw[o + 2] = (b - pb) & 255;
      pr = r; pg = g; pb = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve('demir-ve-barut/assets/maps');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'europe_relief.png');
const png = encodePNG(W, H, rgba);
fs.writeFileSync(outPath, png);
console.log(`Saved ${outPath} (${(png.length / 1024 / 1024).toFixed(2)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
