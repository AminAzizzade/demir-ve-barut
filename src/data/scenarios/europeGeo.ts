import { TerrainType } from '../../core/types.js';
import { EuropeNationId } from '../nations.js';

export type LonLat = [number, number]; // [lon, lat]

export const EUROPE_BOUNDS = {
  minLon: -10.5,
  maxLon: 38.8,
  minLat: 33.5,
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

// ===== GERÇEK AVRUPA KARA POLİGONLARI [lon, lat] =====

/** Ana Kara Avrupa + Balkanlar + Yunanistan + İtalya + İberya + Doğu Rusya */
const MAINLAND_EUROPE: LonLat[] = [
  // İber Yarımadası (Portekiz & İspanya — temiz dikdörtgenimsi yarımada, çentiksiz kuzey kıyısı)
  [-9.1, 37.0], [-9.4, 38.8], [-8.9, 41.4], [-9.2, 43.1], [-6.0, 43.5], [-1.8, 43.4],
  // Fransa Atlantik, Biskay Körfezi, Bretanya Yarımadası, Normandiya ve Manş Güney Kıyısı
  [-1.3, 44.8], [-1.2, 46.2], [-2.5, 47.4], [-4.8, 48.1], [-4.3, 48.7], [-2.0, 48.6],
  [-1.8, 49.5], [0.2, 49.4], [1.6, 50.4], [3.2, 51.2],
  // Hollanda, Almanya Kuzey, Danimarka (Jutland)
  [4.8, 53.0], [8.5, 53.9], [8.2, 57.1], [10.4, 57.6], [10.4, 54.4],
  // Baltık Güney Kıyısı (Almanya, Polonya, Baltık Devletleri, Finlandiya Körfezi)
  [14.2, 54.0], [18.7, 54.5], [21.0, 56.0], [24.0, 57.0], [24.5, 59.4], [29.8, 60.0],
  // Karelya & Kuzey Rusya -> Doğu sınırı
  [28.5, 62.0], [44.5, 62.0], [44.5, 41.0],
  // Kafkasya & Karadeniz Doğu/Kuzey/Batı Kıyısı
  [41.6, 41.5], [39.0, 44.5], [36.5, 45.2], [35.5, 46.8], [33.0, 46.0],
  // Kırım Yarımadası!
  [33.3, 45.3], [36.4, 45.2], [34.2, 44.4], [32.6, 45.3],
  // Odesa & Romanya & Bulgaristan Karadeniz Kıyısı -> İstanbul Boğazı Avrupa Yakası -> Marmara Kuzey Kıyısı (Trakya)
  [30.5, 46.5], [29.6, 45.2], [28.6, 43.8], [27.9, 42.1], [28.95, 41.55], [28.8, 41.2], [26.8, 41.15],
  // Gelibolu -> Trakya -> Ege Kuzey (Selanik), Yunanistan Yarımadası & Mora
  [26.2, 40.4], [25.8, 40.7], [23.8, 40.1], [22.9, 40.5], [23.0, 39.0], [24.0, 37.8],
  [23.2, 36.6], [21.6, 36.8], [20.5, 39.2],
  // Arnavutluk & Dalmaçya (Adriyatik Doğu) -> Venedik
  [19.3, 41.3], [16.4, 43.5], [13.8, 45.6], [12.3, 45.4],
  // İtalya Çizmesi (Adriyatik Batı -> Topuk -> Burun -> Tiren Kıyısı -> Cenova)
  [13.5, 43.6], [16.2, 41.9], [18.4, 40.1], [17.8, 39.9], [16.8, 40.4],
  [16.1, 38.3], [15.6, 38.4], [15.9, 39.9], [14.1, 40.8], [12.2, 41.8],
  [10.2, 43.8], [8.9, 44.4], [7.5, 43.8],
  // Fransa Akdeniz (Marsilya) & İspanya Akdeniz -> Cebelitarık
  [5.4, 43.2], [3.2, 42.4], [2.1, 41.3], [0.5, 40.5], [-0.4, 38.3],
  [-2.2, 36.8], [-5.4, 36.2], [-6.5, 37.1], [-8.9, 37.0],
];

/** Anadolu Yarımadası (Marmara Denizi ortada geniş ve belirgin AÇIK SU kalır; sadece İstanbul ve Çanakkale Boğazlarında kıyı birleşir!) */
const ANATOLIA: LonLat[] = [
  [29.1, 41.55], [31.5, 41.6], [35.2, 42.0], [38.0, 41.0], [41.6, 41.5],
  [44.5, 41.5], [44.5, 36.5], [36.2, 36.0], [36.0, 36.9], [34.5, 36.6],
  [32.5, 36.1], [30.7, 36.9], [29.0, 36.6], [27.2, 37.1], [26.6, 38.4],
  // Biga -> Çanakkale Boğazı Güney -> Marmara Güney Kıyısı (Bandırma/Bursa/İzmit Körfezi) -> İstanbul Anadolu Yakası
  [26.2, 39.8], [26.7, 40.0], [29.4, 40.0], [30.2, 40.75], [29.2, 41.15],
];

/** Büyük Britanya (Referans haritaya göre: Cornwall, Güney Kıyı, Kent, East Anglia, Galler, Bristol Kanalı, İskoçya beli ve Highlands!) */
const GREAT_BRITAIN: LonLat[] = [
  // Cornwall ucu -> Devon -> Dorset -> Kent (Dover)
  [-5.7, 50.1], [-4.1, 50.35], [-2.0, 50.65], [0.2, 50.8], [1.45, 51.25],
  // Thames ağzı -> East Anglia çıkıntısı -> The Wash -> Yorkshire -> Northumberland
  [0.8, 51.55], [1.75, 52.55], [1.2, 53.0], [0.1, 52.95], [0.1, 53.7],
  [-0.5, 54.5], [-1.5, 55.6], [-2.1, 56.0],
  // Firth of Forth beli -> Aberdeenshire çıkıntısı -> Moray -> John o' Groats (Kuzey İskoçya)
  [-3.3, 56.05], [-2.6, 56.4], [-1.75, 57.55], [-3.8, 57.65], [-3.1, 58.65],
  // Kuzeybatı Highlands -> Batı İskoçya -> Kintyre/Clyde
  [-5.1, 58.6], [-5.8, 57.4], [-5.2, 55.4], [-4.8, 54.9],
  // Solway -> Lake District -> Liverpool Körfezi -> Kuzey Galler -> Güney Galler
  [-3.4, 54.7], [-3.5, 54.1], [-3.0, 53.35], [-4.6, 53.3], [-4.2, 52.5],
  [-5.1, 51.9], [-3.8, 51.55],
  // Bristol Kanalı girintisi -> Kuzey Devon -> Cornwall
  [-3.3, 51.4], [-4.2, 51.1], [-5.2, 50.55],
];

/** İrlanda Adası (Hibernia — Galler ve İskoçya'nın batısında, İrlanda Denizi ile net ayrılmış) */
const IRELAND: LonLat[] = [
  [-9.9, 51.65], [-8.0, 51.7], [-6.2, 52.2], [-6.1, 53.4], [-5.5, 54.5],
  [-6.2, 55.25], [-8.2, 55.2], [-9.9, 54.25], [-9.8, 53.1], [-10.2, 52.1],
];

/** İskandinavya (Norveç & İsveç & Finlandiya — Kattegat Boğazı açık!) */
const SCANDINAVIA: LonLat[] = [
  [5.0, 59.0], [8.0, 58.0], [11.2, 59.0], [13.0, 55.6], [15.8, 56.1],
  [18.5, 59.4], [17.8, 62.0], [21.5, 62.0], [21.5, 60.5], [27.5, 60.4],
  [28.5, 62.0], [5.5, 62.0],
];

/** Sicilya, Sardinya, Korsika, Balear, Malta, Girit, Kıbrıs, Gotland */
const SICILY: LonLat[] = [[12.5, 37.9], [15.3, 38.0], [15.0, 36.7], [13.5, 37.1]];
const SARDINIA: LonLat[] = [[8.3, 41.1], [9.7, 41.1], [9.6, 38.9], [8.4, 38.9]];
const CORSICA: LonLat[] = [[8.6, 42.9], [9.5, 42.9], [9.4, 41.4], [8.7, 41.5]];
const MALLORCA: LonLat[] = [[2.4, 39.8], [3.4, 39.8], [3.3, 39.3], [2.4, 39.4]];
const GOTLAND: LonLat[] = [[18.1, 57.9], [19.1, 57.9], [18.9, 57.0], [18.1, 57.0]];
const CRETE: LonLat[] = [[23.6, 35.5], [26.2, 35.3], [25.8, 34.9], [23.6, 35.1]];
const CYPRUS: LonLat[] = [[32.3, 35.1], [34.5, 35.6], [33.8, 34.7], [32.4, 34.7]];



const LAND_POLYGONS: readonly (readonly LonLat[])[] = [
  MAINLAND_EUROPE,
  ANATOLIA,
  GREAT_BRITAIN,
  IRELAND,
  SCANDINAVIA,
  SICILY,
  SARDINIA,
  CORSICA,
  MALLORCA,
  GOTLAND,
  CRETE,
  CYPRUS,

];

// ===== GERÇEK DAĞ SIRALARI (STRATEJİK GEÇİTLERLE) =====
const MOUNTAIN_RANGES: readonly (readonly LonLat[])[] = [
  [[-1.6, 43.0], [2.4, 42.5]], // Pireneler
  [[6.6, 44.6], [8.6, 46.2], [11.0, 46.8], [13.8, 47.0]], // Alpler
  [[19.4, 49.1], [23.2, 48.2], [25.6, 45.8], [23.2, 45.3]], // Karpatlar
  [[16.8, 43.8], [19.5, 42.4]], // Dinar Alpleri
  [[31.0, 37.1], [34.2, 37.3], [38.2, 38.3], [41.8, 39.2]], // Toroslar & Doğu Anadolu
  [[39.8, 43.6], [43.4, 42.4]], // Kafkaslar
  [[6.5, 59.6], [9.5, 61.4]], // İskandinav Dağları
];

// Stratejik dağ geçitleri (buralarda dağ yerine tepe/geçit olur — ordular tıkanmaz)
const MOUNTAIN_PASSES: readonly LonLat[] = [
  [11.5, 47.0], // Brenner Geçidi (Alpler)
  [6.9, 45.2], // Mont Cenis (Fransa-İtalya)
  [22.4, 48.7], // Karpat Geçidi
  [34.8, 37.3], // Gülek Boğazı (Toroslar)
  [41.5, 42.9], // Daryal Geçidi (Kafkaslar)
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
  // Fransa İmparatorluğu (1806: Bretanya, Normandiya, Belçika/Valonya, Ren Sol Yakası, Piedmont, Liguria)
  {
    id: 'france',
    poly: [
      [-5.4, 48.9], [-5.2, 47.2], [-2.2, 43.3], [3.4, 42.3], [7.2, 43.5], [9.6, 44.3],
      [9.1, 44.8], [8.5, 46.1], [6.8, 46.4], [8.2, 49.0], [6.4, 51.4], [2.4, 51.3],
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
      [9.8, 47.3], [10.0, 46.0], [13.2, 45.6], [15.2, 44.2], [17.8, 45.1],
      [21.8, 44.8], [26.0, 45.5], [26.2, 49.0], [24.2, 50.6], [19.5, 50.4],
      [17.8, 50.0], [15.0, 50.8], [13.0, 50.2], [13.4, 48.2],
    ],
  },
  // Sırbistan (1806 Birinci Sırp İsyanı — Belgrad ve Morava vadisi; Osmanlı'dan ÖNCE gelmeli!)
  {
    id: 'serbia',
    poly: [[19.2, 44.9], [22.2, 44.8], [22.3, 42.5], [19.4, 42.7]],
  },
  // Osmanlı İmparatorluğu (Bosna, Sırbistan, Bulgaristan, Eflak, Boğdan, Yunanistan, Girit, Kıbrıs, Anadolu, Suriye + Cezayir/Tunus!)
  {
    id: 'ottoman',
    poly: [
      [15.4, 44.2], [17.8, 45.1], [21.8, 44.8], [26.0, 45.5], [27.0, 48.4],
      [29.8, 46.2], [29.2, 41.4], [41.8, 41.6], [44.5, 41.5], [44.5, 33.5],
      [22.0, 34.5], [18.5, 39.0],
    ],
  },

  // Rusya İmparatorluğu (Estonya, Livonya, Belarus, Ukrayna, Kırım, Azak, Kafkasya)
  {
    id: 'russia',
    poly: [
      [22.6, 55.6], [23.2, 53.0], [19.5, 51.2], [24.2, 50.6], [26.2, 49.0],
      [27.0, 48.4], [29.8, 46.2], [41.8, 41.6], [44.5, 41.5], [44.5, 62.0],
      [26.5, 62.0], [23.8, 59.5], [20.5, 56.5],
    ],
  },
  // İspanya & Portekiz (İber Yarımadası + Balear Adaları — Pireneler güneyinde net sınır!)
  {
    id: 'spain',
    poly: [[-10.2, 36.0], [3.6, 36.0], [3.6, 42.3], [-1.8, 43.4], [-10.2, 43.8]],
  },
  // İtalya Krallığı, Papalık & Napoli + Sicilya + Sardinya
  {
    id: 'italy',
    poly: [
      [8.0, 36.4], [19.0, 36.4], [19.0, 43.8], [13.5, 45.8], [9.5, 46.2],
      [8.6, 44.6], [9.7, 43.8], [8.0, 41.2],
    ],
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

  const isLand = LAND_POLYGONS.some((poly) => pointInPolygon(pt, poly));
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

/** İki doğru parçasının kesişip kesişmediğini test eder (nehirleri altıgen kenarlarına oturtmak için) */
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
  for (const river of MAJOR_RIVERS) {
    for (let i = 0; i < river.length - 1; i++) {
      if (segmentsIntersect(a, b, river[i], river[i + 1])) {
        return true;
      }
    }
  }
  return false;
}
