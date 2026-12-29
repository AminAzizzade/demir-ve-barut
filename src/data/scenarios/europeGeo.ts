import { TerrainType } from '../../core/types.js';
import { EuropeNationId } from '../nations.js';
import { EUROPE_GEO } from '../europeMap.js';

export type LonLat = [number, number]; // [lon, lat]

/** Calibrated quadratic fit from [lon, lat] to Natural Earth 1240×750 atlas SVG coordinates (<3px RMS) */
export function lonLatToAtlasXY(lon: number, lat: number): [number, number] {
  const x =
    339.742728 +
    27.722061 * lon -
    1.911086 * lat +
    0.045604 * lon * lon -
    0.235408 * lon * lat +
    0.055918 * lat * lat;
  const y =
    1743.522241 +
    1.072939 * lon -
    31.581519 * lat -
    0.110945 * lon * lon +
    0.037936 * lon * lat +
    0.053622 * lat * lat;
  return [x, y];
}

interface AtlasPoly {
  pts: Array<[number, number]>;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

let cachedAtlasPolys: AtlasPoly[] | null = null;

function getNaturalEarthLandPolys(): AtlasPoly[] {
  if (cachedAtlasPolys) return cachedAtlasPolys;
  const list: AtlasPoly[] = [];
  const rawPolys = EUROPE_GEO.coast.split('Z');
  for (const raw of rawPolys) {
    if (!raw.trim()) continue;
    const pts: Array<[number, number]> = [];
    const re = /[ML]([-\d.]+),([-\d.]+)/g;
    let m: RegExpExecArray | null;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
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
    // Exclude North Africa landmass (Maghreb south of Mediterranean: y0 >= 630 && x1 <= 600)
    if (y0 >= 630 && x1 <= 600) continue;
    // Küçük adaları (Ege, İyonya, Balear, Dalmaçya, Gotland vb.) deniz say;
    // yalnızca ana kara ve büyük adalar (Britanya, İrlanda, Sicilya, Sardinya, Korsika, Girit, Kıbrıs, Zealand) kara kalır
    const w = x1 - x0;
    const h = y1 - y0;
    const isMajorLandOrIsland = Math.max(w, h) >= 39 || (w >= 23 && h >= 33);
    if (!isMajorLandOrIsland) continue;
    list.push({ pts, x0, x1, y0, y1 });
  }
  cachedAtlasPolys = list;
  return list;
}

function pointInAtlasPoly(x: number, y: number, poly: AtlasPoly): boolean {
  if (x < poly.x0 || x > poly.x1 || y < poly.y0 || y > poly.y1) return false;
  const pts = poly.pts;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Gerçek Natural Earth 1:50m kıyı eşleşmesi:
 * Belirsiz kıyı kareleri karaya verilir (görsel kıyı çizgisi ile oyun içi kara/deniz %99+ birebir uyumlu).
 */
export function isNaturalEarthEuropeLand(lon: number, lat: number): boolean {
  // Marmara Denizi ortasını açık su tut (boğaz geçitleri grandEurope.ts içinde tanımlı)
  if (lon > 27.1 && lon < 29.15 && lat > 40.35 && lat < 40.98) return false;
  const [ax, ay] = lonLatToAtlasXY(lon, lat);
  if (ax > 1236 && lat > 36.2 && lat < 61.5) return true;
  if (ay <= 0 && lon > 4.5) return true;
  const polys = getNaturalEarthLandPolys();
  for (const poly of polys) {
    if (pointInAtlasPoly(ax, ay, poly)) return true;
  }
  return false;
}

export const EUROPE_BOUNDS = {
  minLon: -12.0,
  maxLon: 38.8,
  minLat: 32.5,
  maxLat: 61.5,
};

/** (col, row) -> gerçek dünya [lon, lat] */
export function gridToLonLat(col: number, row: number, cols: number, rows: number): LonLat {
  const lon = EUROPE_BOUNDS.minLon + ((col + (row & 1 ? 0.5 : 0)) / cols) * (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon);
  const lat = EUROPE_BOUNDS.maxLat - ((row + 0.5) / rows) * (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat);
  return [lon, lat];
}

/** Gerçek dünya [lon, lat] -> en yakın (col, row) */
export function lonLatToGrid(lon: number, lat: number, cols: number, rows: number): { col: number; row: number } {
  const row = Math.max(
    0,
    Math.min(rows - 1, Math.round(((EUROPE_BOUNDS.maxLat - lat) / (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat)) * rows - 0.5))
  );
  const col = Math.max(
    0,
    Math.min(cols - 1, Math.round(((lon - EUROPE_BOUNDS.minLon) / (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon)) * cols - (row & 1 ? 0.5 : 0)))
  );
  return { col, row };
}

/** Ray-casting point-in-polygon testi */
export function pointInPolygon(pt: LonLat, poly: readonly LonLat[]): boolean {
  const [x, y] = pt;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Noktanın bir poliline (dağ sırası / nehir) olan en kısa derece mesafesi */
function distToPolyline(pt: LonLat, line: readonly LonLat[]): number {
  const [px, py] = pt;
  let minD = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    // Enlem/boylam oranı düzeltmesi (Avrupa ortalaması cos(48) ≈ 0.67)
    const d = Math.hypot((px - cx) * 0.67, py - cy);
    if (d < minD) minD = d;
  }
  return minD;
}

// Kara/su örneklemesi artık Natural Earth 1:50m vektör poligonları (EUROPE_GEO.coast) üzerinden yapılır.

// ===== GERÇEK DAĞ SIRALARI (STRATEJİK GEÇİTLERLE) =====
const MOUNTAIN_RANGES: readonly (readonly LonLat[])[] = [
  [[-0.95, 42.92], [1.95, 42.56]], // Pireneler (merkez yüksek sırt; iki kıyı geçidi açık)
  [[6.6, 44.6], [8.6, 46.2], [11.0, 46.8], [13.8, 47.0]], // Alpler
  [[19.4, 49.1], [23.2, 48.2], [25.6, 45.8], [23.2, 45.3]], // Karpatlar
  [[16.8, 43.8], [19.5, 42.4]], // Dinar Alpleri
  [[31.0, 37.1], [34.2, 37.3], [38.2, 38.3], [41.8, 39.2]], // Toroslar & Doğu Anadolu
  [[39.8, 43.6], [43.4, 42.4]], // Kafkaslar
  [[6.5, 59.6], [9.5, 61.4]], // İskandinav Dağları
];

// Stratejik dağ geçitleri (buralarda dağ yerine tepe/geçit olur — ordular tıkanmaz)
const MOUNTAIN_PASSES: readonly LonLat[] = [
  [-1.75, 43.30], // Bask / Bayonne-Irun Geçidi (Batı Pireneler — Atlantik koridoru)
  [2.75, 42.46],  // Katalonya / Perpignan-Girona Geçidi (Doğu Pireneler — Akdeniz koridoru)
  [11.5, 47.0],   // Brenner Geçidi (Alpler)
  [6.9, 45.2],    // Mont Cenis (Fransa-İtalya)
  [22.4, 48.7],   // Karpat Geçidi
  [34.8, 37.3],   // Gülek Boğazı (Toroslar)
  [41.5, 42.9],   // Daryal Geçidi (Kafkaslar)
];

// ===== DAR BOĞAZ NEHİRLERİNDEN KARŞI DENİZE GEMİ GEÇİŞ ÇİFTLERİ (KARE DEĞİL, SADECE NEHİR KENARI!) =====
export const STRAIT_SEA_LINKS: readonly [LonLat, LonLat][] = [
  [[29.0, 41.75], [28.9, 40.75]], // İstanbul Boğazı: Karadeniz <-> Marmara Denizi
  [[25.4, 39.8], [27.0, 40.45]],  // Çanakkale Boğazı: Ege Denizi <-> Marmara Denizi
  [[-6.4, 35.9], [-4.5, 36.0]],   // Cebelitarık Boğazı: Atlantik <-> Akdeniz
  [[11.2, 56.8], [13.2, 54.8]],   // Danimarka / Öresund Boğazı: Kuzey Denizi <-> Baltık
  [[15.2, 38.6], [15.8, 37.5]],   // Messina Boğazı: Tiren <-> İyon Denizi
];

// ===== GERÇEK BÜYÜK AVRUPA NEHİRLERİ + BOĞAZ KENAR NEHİRLERİ (İKİ KARE SINIRINA OTURUR) =====
export const MAJOR_RIVERS: readonly (readonly LonLat[])[] = [
  [[8.0, 47.5], [8.1, 49.5], [6.9, 51.0], [4.6, 52.0]], // Ren Nehri
  [[9.5, 48.4], [13.4, 48.6], [16.4, 48.2], [19.0, 47.5], [19.5, 45.3], [22.6, 44.2], [27.5, 44.2], [29.6, 45.2]], // Tuna Nehri
  [[4.5, 47.6], [2.3, 48.9], [0.1, 49.5]], // Seine Nehri
  [[3.8, 45.8], [1.9, 47.9], [-2.1, 47.2]], // Loire Nehri
  [[14.4, 50.1], [13.7, 51.1], [11.6, 52.1], [9.5, 53.8]], // Elbe Nehri
  [[19.2, 50.0], [21.0, 52.2], [18.8, 54.4]], // Vistül Nehri
  [[32.2, 54.8], [30.5, 50.4], [34.8, 48.2], [32.6, 46.5]], // Dinyeper Nehri
  [[35.5, 56.8], [39.5, 57.5], [43.5, 55.5]], // Volga Nehri
  [[7.6, 45.0], [10.5, 45.1], [12.5, 44.9]], // Po Nehri
  [[37.5, 39.8], [34.0, 39.2], [33.5, 40.8], [35.9, 41.7]], // Kızılırmak
];

// ===== 1806 REFERANS HARİTASINA GÖRE İMPARATORLUK & BÖLGESEL DEVLET SINIRLARI =====
const EMPIRE_POLYGONS: Array<{ id: EuropeNationId; poly: readonly LonLat[] }> = [
  // Büyük Britanya (İngiltere, İskoçya, Galler, İrlanda — Manş kuzeyi)
  {
    id: 'britain',
    poly: [[-10.5, 49.9], [2.2, 50.6], [2.2, 59.5], [-10.5, 59.5]],
  },
  // Fransa İmparatorluğu (1806: Bretanya, Normandiya, Belçika/Valonya, Ren Sol Yakası, İsviçre/Helvetia, Piedmont, Liguria)
  {
    id: 'france',
    poly: [
      [-5.4, 48.9], [-5.2, 47.2], [-1.85, 43.35], [3.35, 42.42], [7.2, 43.5], [9.6, 44.3],
      [9.1, 44.8], [10.0, 46.0], [10.0, 47.4], [7.5, 47.6], [8.2, 49.0], [6.4, 51.4], [2.4, 51.3],
      [-2.0, 50.1],
    ],
  },
  // Korsika (Fransa — kendi ayrı poligonu, kesişme yok!)
  {
    id: 'france',
    poly: [[8.2, 41.2], [9.8, 41.2], [9.8, 43.1], [8.2, 43.1]],
  },
  // Prusya (1806: Brandenburg, Pomeranya, Posenland, Silezya, Doğu Prusya)
  {
    id: 'prussia',
    poly: [
      [10.8, 52.0], [11.2, 54.4], [18.8, 55.2], [22.6, 55.6], [23.2, 53.0],
      [19.5, 51.2], [17.8, 50.0], [15.0, 50.8], [13.5, 51.4],
    ],
  },
  // Ren Konfederasyonu + Hollanda + Bavyera + Saksonya + Hannover (Orta-Batı Almanya)
  {
    id: 'rhine',
    poly: [
      [3.5, 51.4], [6.4, 51.4], [8.2, 49.0], [7.5, 47.4], [10.0, 47.3],
      [13.4, 48.2], [13.0, 50.2], [15.0, 50.8], [13.5, 51.4], [10.8, 52.0],
      [11.2, 54.4], [8.2, 54.2], [4.0, 53.5],
    ],
  },
  // Habsburg / Avusturya İmparatorluğu (Bohemya, Moravya, Galiçya, Macaristan, Transilvanya, Tirol, Hırvatistan)
  {
    id: 'austria',
    poly: [
      [9.8, 47.4], [10.0, 46.0], [13.2, 45.6], [15.2, 44.2], [17.8, 45.1],
      [21.8, 44.8], [26.0, 45.5], [26.2, 49.0], [24.2, 50.8], [19.5, 51.3],
      [17.8, 50.0], [15.0, 50.8], [13.0, 50.2], [13.4, 48.2],
    ],
  },
  // Sırbistan (1806 Birinci Sırp İsyanı — Belgrad ve Morava vadisi; Osmanlı'dan ÖNCE gelmeli!)
  {
    id: 'serbia',
    poly: [[19.2, 44.9], [22.2, 44.8], [22.3, 42.5], [19.4, 42.7]],
  },
  // İtalya Krallığı, Papalık & Napoli + Sicilya + Sardinya (Otranto Boğazı batısı — Osmanlı'dan önce!)
  {
    id: 'italy',
    poly: [
      [8.0, 36.4], [18.8, 36.4], [18.8, 41.2], [16.5, 43.8], [13.5, 45.8], [9.5, 46.2],
      [8.6, 44.6], [9.7, 43.8], [8.0, 41.2],
    ],
  },
  // Osmanlı İmparatorluğu (Bosna, Bulgaristan, Eflak, Boğdan, Yunanistan, Girit, Kıbrıs, Anadolu, Suriye/Levant)
  {
    id: 'ottoman',
    poly: [
      [15.4, 44.2], [17.8, 45.1], [21.8, 44.8], [26.0, 45.5], [26.2, 49.0],
      [29.8, 46.2], [29.2, 42.2], [41.8, 42.2], [44.5, 41.5], [44.5, 32.0],
      [22.0, 32.0], [19.2, 39.0], [19.1, 41.0],
    ],
  },

  // Rusya İmparatorluğu (Estonya, Livonya, Belarus, Ukrayna, Kırım, Azak, Kafkasya)
  {
    id: 'russia',
    poly: [
      [22.6, 55.6], [23.2, 53.0], [19.5, 51.2], [24.2, 50.6], [26.2, 49.0],
      [27.0, 48.4], [29.8, 46.2], [32.0, 44.0], [41.8, 42.2], [44.5, 41.5], [44.5, 62.0],
      [26.5, 62.0], [23.8, 59.5], [20.5, 56.5],
    ],
  },
  // İspanya & Portekiz (İber Yarımadası + Balear Adaları — 1659 Pireneler Antlaşması sınırı)
  {
    id: 'spain',
    poly: [[-12.2, 35.5], [3.6, 35.5], [3.6, 42.42], [-1.85, 43.35], [-12.2, 44.3]],
  },
  // İsveç, Norveç & Danimarka (İskandinavya + Jutland + Gotland)
  {
    id: 'sweden',
    poly: [[4.5, 54.4], [27.5, 54.4], [27.5, 62.0], [4.5, 62.0]],
  },
];

export function sampleEuropeTile(
  col: number,
  row: number,
  cols: number,
  rows: number
): { terrain: TerrainType; ownerNationId: EuropeNationId | null } {
  const pt = gridToLonLat(col, row, cols, rows);
  const [lon, lat] = pt;

  const isLand = isNaturalEarthEuropeLand(lon, lat);
  if (!isLand) {
    return { terrain: 'water', ownerNationId: null };
  }

  // Dağ sıraları (geçit noktaları hariç)
  let minMtn = Infinity;
  for (const range of MOUNTAIN_RANGES) {
    const d = distToPolyline(pt, range);
    if (d < minMtn) minMtn = d;
  }
  const nearPass = MOUNTAIN_PASSES.some(([plon, plat]) => Math.hypot((lon - plon) * 0.67, lat - plat) < 0.62);

  let terrain: TerrainType = 'plains';
  if (minMtn < 0.36 && !nearPass) {
    terrain = 'mountain';
  } else if (minMtn < 0.92) {
    terrain = 'hill';
  } else {
    const hash = Math.abs(Math.sin(lon * 12.9898 + lat * 78.233) * 43758.5453) % 1;
    if (lat > 52 && hash < 0.34) terrain = 'forest';
    else if (lat > 46 && hash < 0.18) terrain = 'forest';
    else if (lat < 42 && hash < 0.22) terrain = 'hill';
  }

  // 1806 İmparatorluk sınırı — DAĞLAR DA ÜLKE SINIRINA DAHİL!
  let ownerNationId: EuropeNationId | null = null;
  for (const emp of EMPIRE_POLYGONS) {
    if (pointInPolygon(pt, emp.poly)) {
      ownerNationId = emp.id;
      break;
    }
  }

  return { terrain, ownerNationId };
}

interface AtlasRiver {
  pts: Array<[number, number]>;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

let cachedAtlasRivers: AtlasRiver[] | null = null;

function getNaturalEarthRivers(): AtlasRiver[] {
  if (cachedAtlasRivers) return cachedAtlasRivers;
  const list: AtlasRiver[] = [];
  for (const seg of EUROPE_GEO.river.split('M')) {
    if (!seg.trim()) continue;
    const pts: Array<[number, number]> = [];
    const re = /([-\d.]+),([-\d.]+)/g;
    let m: RegExpExecArray | null;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    while ((m = re.exec(seg))) {
      const x = Number(m[1]);
      const y = Number(m[2]);
      pts.push([x, y]);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (pts.length >= 2) {
      list.push({ pts, x0, x1, y0, y1 });
    }
  }
  cachedAtlasRivers = list;
  return list;
}

/** İki doğru parçasının kesişip kesişmediğini test eder (Natural Earth nehirlerini altıgen kenarlarına oturtmak için) */
function segmentsIntersect(a: LonLat, b: LonLat, c: LonLat, d: LonLat): boolean {
  const ccw = (p1: LonLat, p2: LonLat, p3: LonLat): number =>
    (p3[1] - p1[1]) * (p2[0] - p1[0]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);
  const d1 = ccw(a, c, d);
  const d2 = ccw(b, c, d);
  const d3 = ccw(a, b, c);
  const d4 = ccw(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function doesRiverCrossBetween(a: LonLat, b: LonLat): boolean {
  const pa = lonLatToAtlasXY(a[0], a[1]);
  const pb = lonLatToAtlasXY(b[0], b[1]);
  const minX = Math.min(pa[0], pb[0]);
  const maxX = Math.max(pa[0], pb[0]);
  const minY = Math.min(pa[1], pb[1]);
  const maxY = Math.max(pa[1], pb[1]);
  const rivers = getNaturalEarthRivers();
  for (const r of rivers) {
    if (maxX < r.x0 || minX > r.x1 || maxY < r.y0 || minY > r.y1) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      if (segmentsIntersect(pa, pb, r.pts[i], r.pts[i + 1])) {
        return true;
      }
    }
  }
  return false;
}
