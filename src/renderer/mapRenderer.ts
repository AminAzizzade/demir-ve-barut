import { armyOf } from '../core/systems/armyCommand.js';
import { getCityProvinceTileKeys } from '../core/systems/provinces.js';
import { ArtilleryFacility, City, GameState, HexCoord, TerrainType } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { HEX_DIRECTIONS, hexDistance, hexKey, offsetToAxial } from '../core/hex/coords.js';
import { getUnitAt } from '../core/hex/pathfinding.js';
import { Camera } from './camera.js';
import { drawMiniatureArmy } from './unitArt.js';
import { areAtWar, getRelation } from '../core/systems/diplomacy.js';
import { computeCityFortMaxHp, isPortBlockaded } from '../core/systems/economy.js';
import { EUROPE_GEO } from '../data/europeMap.js';
import { EUROPE_BOUNDS, lonLatToAtlasXY } from '../data/scenarios/europeGeo.js';

export interface FloatingEffect {
  coord: HexCoord;
  text: string;
  color: string;
  createdAt: number;
  durationMs: number;
  offsetY?: number;
}

export interface SmokePuff {
  worldX: number;
  worldY: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  createdAt: number;
  durationMs: number;
}

export interface UnitMotionOverride {
  worldX: number;
  worldY: number;
  facing: 1 | -1;
  bob: number;
}

export interface CaptureRipple {
  coord: HexCoord;
  color: string;
  createdAt: number;
  durationMs: number;
}

export type MapMode = 'political' | 'physical' | 'diplomatic';

export interface RenderSelection {
  selectedUnitId: string | null;
  selectedCityId: string | null;
  selectedFacilityId?: string | null;
  barrageUnitId?: string | null;
  reachableHexes: Map<string, number>;
  attackableUnitIds: Set<string>;
  hoveredHex: HexCoord | null;
  marchRoute?: HexCoord[];
  hoverMovePath?: HexCoord[];
  unitMotions?: Map<string, UnitMotionOverride>;
  tileOwnerOverrides?: Map<string, string | null>;
  captureRipples?: CaptureRipple[];
  effects?: FloatingEffect[];
  smokePuffs?: SmokePuff[];
  showHexGrid?: boolean;
  mapMode?: MapMode;
}

function effectiveOwner(tileKey: string, actualOwner: string | null, overrides?: Map<string, string | null>): string | null {
  if (overrides && overrides.has(tileKey)) {
    return overrides.get(tileKey) ?? null;
  }
  return actualOwner;
}

/** European War 6: 1804 tarzı mat parşömen & serulean deniz paleti */
const TERRAIN_PALETTE: Record<TerrainType, { base: string; edge: string }> = {
  plains: { base: '#c6bea6', edge: '#b5ac93' },
  forest: { base: '#b9b69a', edge: '#a6a388' },
  hill: { base: '#bfb69b', edge: '#ada48a' },
  mountain: { base: '#b8b099', edge: '#a29a84' },
  water: { base: '#4e779c', edge: '#3f6587' },
};

/** EW6 pastel masaüstü ülke yıkama renkleri (parşömenle harmanlanarak mat ve okunaklı görünür) */
const EW6_NATION_TINT: Record<string, string> = {
  france: '#6c9ea8',
  ottoman: '#b8a57e',
  britain: '#c27b78',
  austria: '#cbb274',
  russia: '#7da17e',
  prussia: '#7c8ca3',
  spain: '#cca566',
  sweden: '#7ea3bd',
  portugal: '#7ba68c',
  naples: '#b58da6',
  papal: '#c4b882',
  piedmont: '#8f84ab',
  switzerland: '#96ab72',
  bavaria: '#7eaac4',
  saxony: '#88ab8e',
  denmark: '#bd7c7c',
  netherlands: '#cc9768',
  serbia: '#a3897a',
};

// ===== YÜKSEK ÇÖZÜNÜRLÜKLÜ 3B KABARTMALI AVRUPA HARİTASI (2048x1320 PNG) =====
let reliefImg: HTMLImageElement | null = null;
let reliefReady = false;
let reliefRequested = false;
let reliefLoadedCb: (() => void) | null = null;

export function setReliefMapLoadedCallback(cb: () => void): void {
  reliefLoadedCb = cb;
}

function getReliefMapImage(): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  if (!reliefRequested) {
    reliefRequested = true;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      reliefReady = true;
      reliefLoadedCb?.();
    };
    img.src = '/assets/maps/europe_relief.png?v=2';
    reliefImg = img;
  }
  return reliefReady && reliefImg && reliefImg.naturalWidth > 0 ? reliefImg : null;
}

function getDiplomaticTint(state: GameState, ownerId: string): { color: string; alpha: number } {
  const pid = state.playerNationId;
  if (ownerId === pid) return { color: '#16a34a', alpha: 0.36 };
  if (areAtWar(state, pid, ownerId)) return { color: '#dc2626', alpha: 0.42 };
  const rel = getRelation(state, pid, ownerId);
  const ownerNation = state.nations[ownerId];
  const playerNation = state.nations[pid];
  if (ownerNation?.overlordId === pid || playerNation?.overlordId === ownerId) {
    return { color: '#d97706', alpha: 0.36 };
  }
  if (rel && rel.allied) return { color: '#0284c7', alpha: 0.36 };
  if (rel && rel.score >= 25) return { color: '#4ade80', alpha: 0.24 };
  if (rel && rel.score <= -25) return { color: '#f97316', alpha: 0.28 };
  return { color: '#94a3b8', alpha: 0.14 };
}

// ===== PROSEDÜREL 19. YY PARŞÖMEN & DENİZ DOKULARI (1 KEZ ÖNBELLEKLENİR — 60 FPS) =====
let parchmentPattern: CanvasPattern | null = null;
let seaPattern: CanvasPattern | null = null;

function ensureAtlasPatterns(ctx: CanvasRenderingContext2D): void {
  if (parchmentPattern && seaPattern) return;
  if (typeof document === 'undefined') return;

  // 1) İnce 19. yy parşömen kağıt granülü
  const pc = document.createElement('canvas');
  pc.width = 192;
  pc.height = 192;
  const pctx = pc.getContext('2d');
  if (pctx) {
    let s = 18061815;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 2400; i++) {
      const x = rnd() * 192;
      const y = rnd() * 192;
      const r = 0.6 + rnd() * 1.6;
      const dark = rnd() > 0.48;
      pctx.fillStyle = dark ? 'rgba(68, 52, 28, 0.055)' : 'rgba(255, 248, 224, 0.06)';
      pctx.fillRect(x, y, r, r);
    }
    // Çok hafif diyagonal gravür lifleri
    pctx.strokeStyle = 'rgba(84, 65, 36, 0.032)';
    pctx.lineWidth = 0.7;
    for (let y = 0; y < 192; y += 12) {
      pctx.beginPath();
      pctx.moveTo(0, y);
      pctx.lineTo(192, y + 4);
      pctx.stroke();
    }
    parchmentPattern = ctx.createPattern(pc, 'repeat');
  }

  // 2) İnce 19. yy deniz dalga / kartografik çizgi dokusu
  const sc = document.createElement('canvas');
  sc.width = 160;
  sc.height = 160;
  const sctx = sc.getContext('2d');
  if (sctx) {
    sctx.strokeStyle = 'rgba(195, 228, 238, 0.055)';
    sctx.lineWidth = 0.9;
    for (let row = 0; row < 160; row += 16) {
      for (let col = (row % 32 === 0 ? 0 : 20); col < 160; col += 40) {
        sctx.beginPath();
        sctx.moveTo(col, row + 8);
        sctx.quadraticCurveTo(col + 10, row + 5, col + 20, row + 8);
        sctx.stroke();
      }
    }
    seaPattern = ctx.createPattern(sc, 'repeat');
  }
}

// ===== NATURAL EARTH 1:50m VEKTÖR KIYI, NEHİR & ENLEM-BOYLAM KATMANI (60 FPS Path2D ÖNBELLEK) =====
interface CachedAtlasOverlay {
  key: string;
  coastPath: Path2D;
  riverPath: Path2D;
  gridPath: Path2D;
  compassPos: [number, number];
  seaLabels: Array<{ text: string; wx: number; wy: number; size: number }>;
}

let cachedOverlay: CachedAtlasOverlay | null = null;

function atlasXYToLonLat(ax: number, ay: number): [number, number] {
  // 4-step Newton-Raphson inversion of lonLatToAtlasXY (<1e-5 deg accuracy)
  let lon = (ax - 340) / 21;
  let lat = (1740 - ay) / 31;
  const eps = 1e-4;
  for (let i = 0; i < 4; i++) {
    const [fx, fy] = lonLatToAtlasXY(lon, lat);
    const ex = fx - ax;
    const ey = fy - ay;
    if (Math.abs(ex) < 0.01 && Math.abs(ey) < 0.01) break;
    const [fx1, fy1] = lonLatToAtlasXY(lon + eps, lat);
    const [fx2, fy2] = lonLatToAtlasXY(lon, lat + eps);
    const j11 = (fx1 - fx) / eps;
    const j12 = (fx2 - fx) / eps;
    const j21 = (fy1 - fy) / eps;
    const j22 = (fy2 - fy) / eps;
    const det = j11 * j22 - j12 * j21;
    if (Math.abs(det) < 1e-9) break;
    lon -= (j22 * ex - j12 * ey) / det;
    lat -= (-j21 * ex + j11 * ey) / det;
  }
  return [lon, lat];
}

function lonLatToWorld(lon: number, lat: number, cols: number, rows: number, hexSize: number): [number, number] {
  const colF = ((lon - EUROPE_BOUNDS.minLon) / (EUROPE_BOUNDS.maxLon - EUROPE_BOUNDS.minLon)) * cols;
  const rowF = ((EUROPE_BOUNDS.maxLat - lat) / (EUROPE_BOUNDS.maxLat - EUROPE_BOUNDS.minLat)) * rows - 0.5;
  const wx = hexSize * Math.sqrt(3) * colF;
  const wy = hexSize * 1.5 * rowF;
  return [wx, wy];
}

function getAtlasOverlay(state: GameState, hexSize: number): CachedAtlasOverlay | null {
  if (state.cols !== 80 || state.rows !== 52) return null;
  const key = `${state.cols}x${state.rows}:${hexSize}`;
  if (cachedOverlay && cachedOverlay.key === key) return cachedOverlay;

  const coastPath = new Path2D();
  for (const raw of EUROPE_GEO.coast.split('Z')) {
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
    if (y0 >= 630 && x1 <= 600) continue; // Kuzey Afrika hariç
    // Oyun mantığıyla birebir uyum: küçük adacıklar deniz sayıldığı için ana kara + büyük adalar çizilir
    const pw = x1 - x0;
    const ph = y1 - y0;
    if (!(Math.max(pw, ph) >= 39 || (pw >= 23 && ph >= 33))) continue;
    for (let i = 0; i < pts.length; i++) {
      let [lon, lat] = atlasXYToLonLat(pts[i][0], pts[i][1]);
      if (pts[i][0] >= 1236) lon = Math.max(lon, EUROPE_BOUNDS.maxLon + 2.5);
      if (pts[i][1] <= 0 && lon > 4.5) lat = Math.max(lat, EUROPE_BOUNDS.maxLat + 2.5);
      const [wx, wy] = lonLatToWorld(lon, lat, state.cols, state.rows, hexSize);
      if (i === 0) coastPath.moveTo(wx, wy);
      else coastPath.lineTo(wx, wy);
    }
    coastPath.closePath();
  }

  const riverPath = new Path2D();
  for (const seg of EUROPE_GEO.river.split('M')) {
    if (!seg.trim()) continue;
    const re = /([-\d.]+),([-\d.]+)/g;
    let m: RegExpExecArray | null;
    let first = true;
    while ((m = re.exec(seg))) {
      const [lon, lat] = atlasXYToLonLat(Number(m[1]), Number(m[2]));
      if (lon < EUROPE_BOUNDS.minLon - 1 || lon > EUROPE_BOUNDS.maxLon + 1 || lat < EUROPE_BOUNDS.minLat - 1 || lat > EUROPE_BOUNDS.maxLat + 1) {
        first = true;
        continue;
      }
      const [wx, wy] = lonLatToWorld(lon, lat, state.cols, state.rows, hexSize);
      if (first) {
        riverPath.moveTo(wx, wy);
        first = false;
      } else {
        riverPath.lineTo(wx, wy);
      }
    }
  }

  const gridPath = new Path2D();
  for (const seg of EUROPE_GEO.grid.split('M')) {
    if (!seg.trim()) continue;
    const re = /([-\d.]+),([-\d.]+)/g;
    let m: RegExpExecArray | null;
    let first = true;
    while ((m = re.exec(seg))) {
      const [lon, lat] = atlasXYToLonLat(Number(m[1]), Number(m[2]));
      const [wx, wy] = lonLatToWorld(lon, lat, state.cols, state.rows, hexSize);
      if (first) {
        gridPath.moveTo(wx, wy);
        first = false;
      } else {
        gridPath.lineTo(wx, wy);
      }
    }
  }

  const compassPos = lonLatToWorld(-9.4, 46.2, state.cols, state.rows, hexSize);

  const seaDefs: Array<[string, number, number, number]> = [
    ['ATLAS OKYANUSU', -8.0, 48.8, 22],
    ['KUZEY DENİZİ', 3.2, 56.2, 18],
    ['BALTIK DENİZİ', 19.2, 57.6, 17],
    ['AKDENİZ', 15.8, 34.4, 24],
    ['EGE DENİZİ', 25.0, 38.6, 14],
    ['KARADENİZ', 34.0, 43.2, 19],
  ];
  const seaLabels = seaDefs.map(([text, lon, lat, size]) => {
    const [wx, wy] = lonLatToWorld(lon, lat, state.cols, state.rows, hexSize);
    return { text, wx, wy, size };
  });

  cachedOverlay = { key, coastPath, riverPath, gridPath, compassPos, seaLabels };
  return cachedOverlay;
}

function drawCompassRose(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.52;
  ctx.strokeStyle = '#d4b46e';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.9, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    const len = i % 2 === 0 ? radius * 1.12 : radius * 0.72;
    const hw = i % 2 === 0 ? radius * 0.16 : radius * 0.11;
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = '#f0d48f';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(-hw, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = '#735b2e';
    ctx.fill();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#1b3440';
  ctx.fill();
  ctx.strokeStyle = '#f0d48f';
  ctx.stroke();

  ctx.fillStyle = '#f0d48f';
  ctx.font = `600 ${Math.round(radius * 0.34)}px Divan, Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('K', 0, -radius * 1.18);
  ctx.restore();
}

function drawNaturalEarthOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  camera: Camera,
  width: number,
  height: number
): void {
  const ov = getAtlasOverlay(state, camera.hexSize);
  if (!ov) return;

  ctx.save();
  ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
  ctx.scale(camera.zoom, camera.zoom);

  // 1) EW6 tarzı boyalı çelik-mavi şerit nehirler (koyu kıyı konturu + parlak mavi iç akış)
  ctx.save();
  ctx.clip(ov.coastPath);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(35, 62, 86, 0.82)';
  ctx.lineWidth = Math.max(3.8, 5.2 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.riverPath);
  ctx.strokeStyle = '#6896bc';
  ctx.lineWidth = Math.max(2.2, 3.1 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.riverPath);
  ctx.strokeStyle = 'rgba(182, 218, 242, 0.35)';
  ctx.lineWidth = Math.max(0.8, 1.1 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.riverPath);
  ctx.restore();

  // 2) Keskin EW6 kıyı konturu (koyu lacivert-kurşun mürekkep çizgi)
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(28, 52, 74, 0.88)';
  ctx.lineWidth = Math.max(2.0, 2.7 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.coastPath);

  // 3) Çok ince enlem-boylam + Pusula + Klasik italik deniz isimleri
  ctx.strokeStyle = 'rgba(220, 238, 252, 0.06)';
  ctx.lineWidth = Math.max(0.6, 0.9 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.gridPath);

  drawCompassRose(ctx, ov.compassPos[0], ov.compassPos[1], 52);

  ctx.fillStyle = 'rgba(220, 238, 252, 0.36)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const lbl of ov.seaLabels) {
    ctx.font = `italic 600 ${lbl.size}px "Palatino Linotype", Georgia, serif`;
    ctx.fillText(lbl.text, lbl.wx, lbl.wy);
  }

  ctx.restore();
}

const DIR_TO_EDGE: ReadonlyArray<[number, number]> = [
  [0, 1], // (+1,  0) East
  [5, 0], // (+1, -1) NE
  [4, 5], // ( 0, -1) NW
  [3, 4], // (-1,  0) West
  [2, 3], // (-1, +1) SW
  [1, 2], // ( 0, +1) SE
];

interface Point {
  x: number;
  y: number;
}

interface VisibleBounds {
  colMin: number;
  colMax: number;
  rowMin: number;
  rowMax: number;
}

function getVisibleBounds(
  state: GameState,
  camera: Camera,
  width: number,
  height: number,
  margin = 2
): VisibleBounds {
  const topLeft = camera.screenToWorld(0, 0, width, height);
  const botRight = camera.screenToWorld(width, height, width, height);
  const rowStep = camera.hexSize * 1.5;
  const colStep = camera.hexSize * Math.sqrt(3);

  return {
    rowMin: Math.max(0, Math.floor(topLeft.y / rowStep) - margin),
    rowMax: Math.min(state.rows - 1, Math.ceil(botRight.y / rowStep) + margin),
    colMin: Math.max(0, Math.floor(topLeft.x / colStep) - margin),
    colMax: Math.min(state.cols - 1, Math.ceil(botRight.x / colStep) + margin),
  };
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  sel: RenderSelection
): void {
  ctx.clearRect(0, 0, width, height);

  // Koyu harita masası arkaplanı
  const bg = ctx.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, Math.max(width, height) * 0.78);
  bg.addColorStop(0, '#223142');
  bg.addColorStop(1, '#101824');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const hexRadius = camera.hexSize * camera.zoom;
  const provinceId=sel.hoveredHex && state.tiles[hexKey(sel.hoveredHex)]?.cityId;
  const province=new Set(provinceId ? getCityProvinceTileKeys(state,provinceId) : []);
  const bounds = getVisibleBounds(state, camera, width, height, 2);
  const showDetail = camera.zoom >= 0.36;
  const showGrid = sel.showHexGrid !== false && camera.zoom >= 0.42;

  const visibleForts: {tile:GameState['tiles'][string];pos:{x:number;y:number}}[]=[];
  ensureAtlasPatterns(ctx);
  const atlasOv = getAtlasOverlay(state, camera.hexSize);
  const mapMode: MapMode = sel.mapMode ?? 'political';
  const usePhysicalRelief = mapMode === 'physical' && Boolean(atlasOv);
  const relief = usePhysicalRelief ? getReliefMapImage() : null;

  // Şehirlerin etrafındaki tarla yaması (EW6 tarzı yeşil tarım kareleri) için hızlı lookup
  const farmHexes = new Set<string>();
  if (atlasOv && !usePhysicalRelief) {
    for (const city of Object.values(state.cities)) {
      const h = (city.coord.q * 17 + city.coord.r * 31) & 5;
      const d = HEX_DIRECTIONS[h];
      const fc = { q: city.coord.q + d.q, r: city.coord.r + d.r };
      const fk = hexKey(fc);
      const ft = state.tiles[fk];
      if (ft && ft.terrain === 'plains' && !ft.cityId) {
        farmHexes.add(fk);
      }
    }
  }

  if (atlasOv) {
    const mapW = state.cols * camera.hexSize * Math.sqrt(3);
    const mapH = state.rows * camera.hexSize * 1.5;
    const reliefTopY = -0.5 * camera.hexSize * 1.5;

    ctx.save();
    ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
    ctx.scale(camera.zoom, camera.zoom);

    if (relief) {
      ctx.fillStyle = '#142d3b';
      ctx.fillRect(-camera.hexSize * 6, -camera.hexSize * 6, mapW + camera.hexSize * 12, mapH + camera.hexSize * 12);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(relief, 0, reliefTopY, mapW, mapH);
    } else {
      // ===== EUROPEAN WAR 6: 1804 TARZI SERULEAN DENİZ + 2 KATMANLI KIYI ŞERİDİ =====
      const seaGrad = ctx.createRadialGradient(mapW * 0.48, mapH * 0.5, mapW * 0.05, mapW * 0.48, mapH * 0.5, mapW * 0.78);
      seaGrad.addColorStop(0, '#5a84aa');
      seaGrad.addColorStop(0.65, '#4d7599');
      seaGrad.addColorStop(1, '#3f6385');
      ctx.fillStyle = seaGrad;
      ctx.fillRect(-camera.hexSize * 6, -camera.hexSize * 6, mapW + camera.hexSize * 12, mapH + camera.hexSize * 12);
      if (seaPattern) {
        ctx.fillStyle = seaPattern;
        ctx.fillRect(-camera.hexSize * 6, -camera.hexSize * 6, mapW + camera.hexSize * 12, mapH + camera.hexSize * 12);
      }

      // EW6 2 katmanlı temiz kıyı sığ su bandı (açık mavi halo + kıyı parıltısı)
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(136, 180, 212, 0.56)';
      ctx.lineWidth = Math.max(16, 22 / Math.sqrt(camera.zoom));
      ctx.stroke(atlasOv.coastPath);
      ctx.strokeStyle = 'rgba(186, 218, 238, 0.48)';
      ctx.lineWidth = Math.max(5.5, 7.5 / Math.sqrt(camera.zoom));
      ctx.stroke(atlasOv.coastPath);

      // Kara gövdesi (sıcak mat parşömen taban)
      ctx.fillStyle = TERRAIN_PALETTE.plains.base;
      ctx.fill(atlasOv.coastPath);
    }
    ctx.restore();

    // ===== KARA MASKESİ İÇİNDE: MAT PARŞÖMEN + PASTEL ÜLKE BOYASI + IZGARA + TARLALAR =====
    ctx.save();
    ctx.beginPath();
    ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.clip(atlasOv.coastPath);
    ctx.scale(1 / camera.zoom, 1 / camera.zoom);
    ctx.translate(-(width / 2 - camera.x * camera.zoom), -(height / 2 - camera.y * camera.zoom));

    // 1) Pastel mat devlet rengi (EW6 tarzı: gözü yormayan, tertemiz harita zemini)
    if (!usePhysicalRelief) {
      for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
        for (let col = bounds.colMin; col <= bounds.colMax; col++) {
          const coord = offsetToAxial(col, row);
          const tileKey = hexKey(coord);
          const tile = state.tiles[tileKey];
          if (!tile || tile.terrain === 'water') continue;

          const pos = camera.hexToScreen(tile.coord, width, height);
          const tileOwner = effectiveOwner(tileKey, tile.ownerNationId, sel.tileOwnerOverrides);

          if (tileOwner && mapMode === 'political') {
            const tint = EW6_NATION_TINT[tileOwner] ?? NATIONS[tileOwner]?.color;
            if (tint) {
              drawHexPath(ctx, pos.x, pos.y, hexRadius * 1.24);
              ctx.fillStyle = hexToRgba(tint, 0.44);
              ctx.fill();
            }
          } else if (tileOwner && mapMode === 'diplomatic') {
            const dip = getDiplomaticTint(state, tileOwner);
            drawHexPath(ctx, pos.x, pos.y, hexRadius * 1.24);
            ctx.fillStyle = hexToRgba(dip.color, dip.alpha);
            ctx.fill();
          }
        }
      }

      // Parşömen kağıt granülü
      if (parchmentPattern) {
        ctx.fillStyle = parchmentPattern;
        ctx.fillRect(0, 0, width, height);
      }

      // İnce EW6 altıgen ızgarası + şehir yanı yeşil tarla yamaları
      for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
        for (let col = bounds.colMin; col <= bounds.colMax; col++) {
          const coord = offsetToAxial(col, row);
          const tileKey = hexKey(coord);
          const tile = state.tiles[tileKey];
          if (!tile || tile.terrain === 'water') continue;

          const pos = camera.hexToScreen(tile.coord, width, height);
          if (farmHexes.has(tileKey) && showDetail) {
            drawFarmPatch(ctx, pos.x, pos.y, hexRadius, col * 7 + row * 13);
          }
          if (showGrid) {
            drawHexPath(ctx, pos.x, pos.y, hexRadius);
            ctx.strokeStyle = 'rgba(34, 45, 56, 0.22)';
            ctx.lineWidth = Math.max(0.75, 1.0 * Math.min(1.1, camera.zoom));
            ctx.stroke();
          }
          if (province.has(tileKey)) {
            drawHexPath(ctx, pos.x, pos.y, hexRadius);
            ctx.fillStyle = 'rgba(255, 204, 71, 0.22)';
            ctx.fill();
          }
          if (tile.redoubt) visibleForts.push({ tile, pos });
        }
      }

      // Dev klasik harita ülke filigranları — EW6'daki gibi dağların ve şehirlerin ALTINDA!
      drawNationWatermarks(ctx, state, camera, width, height, true);

      // 2.5B İllüstrasyon Dağlar, Tepeler ve Biyom Ormanları (Y-sıralı: üstteki alta biner, 3B derinlik!)
      for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
        for (let col = bounds.colMin; col <= bounds.colMax; col++) {
          const coord = offsetToAxial(col, row);
          const tileKey = hexKey(coord);
          const tile = state.tiles[tileKey];
          if (!tile || tile.terrain === 'water') continue;
          if (tile.terrain === 'plains') continue;
          if (!showDetail && tile.terrain !== 'mountain') continue;

          const pos = camera.hexToScreen(tile.coord, width, height);
          drawTerrainDetail(ctx, tile.terrain, pos.x, pos.y, hexRadius, col * 11 + row * 23, col, row);
        }
      }
    } else {
      // Fiziksel 3B kabartma modunda sadece ızgara, eyalet vurgusu ve tabyalar
      for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
        for (let col = bounds.colMin; col <= bounds.colMax; col++) {
          const coord = offsetToAxial(col, row);
          const tileKey = hexKey(coord);
          const tile = state.tiles[tileKey];
          if (!tile || tile.terrain === 'water') continue;
          const pos = camera.hexToScreen(tile.coord, width, height);
          if (showGrid) {
            drawHexPath(ctx, pos.x, pos.y, hexRadius);
            ctx.strokeStyle = 'rgba(25, 36, 48, 0.16)';
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
          if (province.has(tileKey)) {
            drawHexPath(ctx, pos.x, pos.y, hexRadius);
            ctx.fillStyle = 'rgba(255, 204, 71, 0.22)';
            ctx.fill();
          }
          if (tile.redoubt) visibleForts.push({ tile, pos });
        }
      }
    }
    ctx.restore();

    // Maske DIŞINDA: deniz hex ızgarası (açıksa) + tüm hareket menzili vurguları (kara + deniz)
    for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
      for (let col = bounds.colMin; col <= bounds.colMax; col++) {
        const coord = offsetToAxial(col, row);
        const tileKey = hexKey(coord);
        const tile = state.tiles[tileKey];
        if (!tile) continue;

        const pos = camera.hexToScreen(tile.coord, width, height);
        if (showGrid && tile.terrain === 'water') {
          drawHexPath(ctx, pos.x, pos.y, hexRadius);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
        if (sel.reachableHexes.has(tileKey)) {
          drawHexPath(ctx, pos.x, pos.y, hexRadius * 0.9);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
          ctx.lineWidth = 1.8;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(pos.x, pos.y, Math.max(2.6, 3.6 * camera.zoom), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
          ctx.fill();
        }
      }
    }
  } else {
    // 1) Küçük/özel senaryolar için standart altıgen arazi çizimi
    for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
      for (let col = bounds.colMin; col <= bounds.colMax; col++) {
        const coord = offsetToAxial(col, row);
        const tileKey = hexKey(coord);
        const tile = state.tiles[tileKey];
        if (!tile) continue;

        const pos = camera.hexToScreen(tile.coord, width, height);
        const pal = TERRAIN_PALETTE[tile.terrain];
        drawHexPath(ctx, pos.x, pos.y, hexRadius + 0.7);
        if (tile.terrain === 'water') {
          let nearLand = false;
          for (const d of HEX_DIRECTIONS) {
            const nt = state.tiles[hexKey({ q: tile.coord.q + d.q, r: tile.coord.r + d.r })];
            if (nt && nt.terrain !== 'water') {
              nearLand = true;
              break;
            }
          }
          ctx.fillStyle = nearLand ? '#49788b' : pal.base;
        } else {
          ctx.fillStyle = pal.base;
        }
        ctx.fill();

        const tileOwner = effectiveOwner(tileKey, tile.ownerNationId, sel.tileOwnerOverrides);
        if (tileOwner && tile.terrain !== 'water') {
          const nation = NATIONS[tileOwner];
          if (nation) {
            ctx.fillStyle = hexToRgba(nation.color, 0.21);
            ctx.fill();
          }
        }

        if (showDetail || tile.terrain === 'mountain') {
          drawTerrainDetail(ctx, tile.terrain, pos.x, pos.y, hexRadius, tile.coord.q * 7 + tile.coord.r * 13);
        }

        if (showGrid) {
          drawHexPath(ctx, pos.x, pos.y, hexRadius);
          ctx.strokeStyle = tile.terrain === 'water' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(30, 41, 59, 0.11)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        if (province.has(tileKey)) {
          drawHexPath(ctx, pos.x, pos.y, hexRadius);
          ctx.fillStyle = 'rgba(255,204,71,.22)';
          ctx.fill();
        }
        if (tile.redoubt) visibleForts.push({ tile, pos });
        if (sel.reachableHexes.has(tileKey)) {
          drawHexPath(ctx, pos.x, pos.y, hexRadius * 0.9);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
          ctx.lineWidth = 1.8;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(pos.x, pos.y, Math.max(2.6, 3.6 * camera.zoom), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
          ctx.fill();
        }
      }
    }
  }

  // 2) Yuvarlaklaştırılmış Kıyı Şeridi (yalnızca atlas yoksa), Kenar Nehirleri & 6gen Ülke Sınırları
  drawSmoothBordersAndCoasts(ctx, state, camera, width, height, hexRadius, bounds, sel.tileOwnerOverrides, Boolean(atlasOv));

  // 2.05) Gerçek Natural Earth 1:50m vektör kıyı çizgileri, nehirler ve deniz isimleri
  drawNaturalEarthOverlay(ctx, state, camera, width, height);

  // 2a) Harita üstü kartografik ülke isimleri (EW6 modunda zemin üstüne çizildiği için sadece savaş/ticaret rozetleri)
  if (!atlasOv || usePhysicalRelief) {
    drawNationWatermarks(ctx, state, camera, width, height, false);
  } else {
    drawNationWatermarks(ctx, state, camera, width, height, false, true);
  }

  // 2b) Yeni fethedilen arazi dalga efekti (at/asker bastığı an parlar)
  if (sel.captureRipples && sel.captureRipples.length > 0) {
    const now = performance.now();
    ctx.save();
    for (const rip of sel.captureRipples) {
      const elapsed = now - rip.createdAt;
      if (elapsed > rip.durationMs) continue;
      const t = elapsed / rip.durationMs;
      const p = camera.hexToScreen(rip.coord, width, height);
      drawHexPath(ctx, p.x, p.y, hexRadius * (0.45 + t * 0.55));
      ctx.fillStyle = hexToRgba(rip.color, (1 - t) * 0.32);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(rip.color, (1 - t) * 0.85);
      ctx.lineWidth = Math.max(1.5, 2.8 * camera.zoom * (1 - t * 0.5));
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3) Hover çerçevesi (ince ve zarif)
  if (sel.hoveredHex && state.tiles[hexKey(sel.hoveredHex)]) {
    const hp = camera.hexToScreen(sel.hoveredHex, width, height);
    drawHexPath(ctx, hp.x, hp.y, hexRadius * 0.94);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // 4) Seçili birimin ikmal hattı (kesikli lojistik yolu)
  if (sel.selectedUnitId) {
    const selectedUnit = state.units[sel.selectedUnitId];
    if (selectedUnit && selectedUnit.supplyPath.length > 1) {
      ctx.save();
      ctx.setLineDash([7 * camera.zoom, 5 * camera.zoom]);
      ctx.lineWidth = Math.max(2.4, 3.5 * camera.zoom);
      ctx.lineCap = 'round';
      ctx.strokeStyle =
        selectedUnit.supplyStatus === 'green'
          ? '#22c55e'
          : selectedUnit.supplyStatus === 'yellow'
            ? '#eab308'
            : '#ef4444';
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 3;
      ctx.beginPath();
      selectedUnit.supplyPath.forEach((coord, idx) => {
        const p = camera.hexToScreen(coord, width, height);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }
  }

  if(sel.marchRoute && sel.marchRoute.length>1){
    ctx.save();
    ctx.strokeStyle='#ffe294';ctx.lineWidth=3;ctx.setLineDash([8,5]);
    ctx.shadowColor='#120e08';ctx.shadowBlur=4;
    ctx.beginPath();
    for(const [index,c] of sel.marchRoute.entries()){
      const p=camera.hexToScreen(c,width,height);
      if(index)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);
    }
    ctx.stroke();
    ctx.restore();
  }
  // 5) Yürüyüş rotası önizleme çizgisi (fareyle hareket edilecek karenin üzerine gelince)
  if (sel.hoverMovePath && sel.hoverMovePath.length > 1) {
    ctx.save();
    ctx.setLineDash([5 * camera.zoom, 5 * camera.zoom]);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
    ctx.lineWidth = Math.max(2.2, 3 * camera.zoom);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    sel.hoverMovePath.forEach((c, idx) => {
      const p = camera.hexToScreen(c, width, height);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    // Ara karelerde fethedilecek adım noktaları
    ctx.setLineDash([]);
    for (let i = 1; i < sel.hoverMovePath.length; i++) {
      const p = camera.hexToScreen(sel.hoverMovePath[i], width, height);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, 4.2 * camera.zoom), 0, Math.PI * 2);
      ctx.fillStyle = i === sel.hoverMovePath.length - 1 ? '#facc15' : 'rgba(254, 240, 138, 0.85)';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5b) Saldırı önizleme oku
  if (sel.selectedUnitId && sel.hoveredHex) {
    const atk = state.units[sel.selectedUnitId];
    const target = getUnitAt(state, sel.hoveredHex);
    const hoverCityId = state.tiles[hexKey(sel.hoveredHex)]?.cityId;
    if (atk && target && sel.attackableUnitIds.has(target.id)) {
      const from = camera.hexToScreen(atk.coord, width, height);
      const to = camera.hexToScreen(target.coord, width, height);
      drawAttackArrow(ctx, from.x, from.y, to.x, to.y, camera.zoom);
    } else if (atk && !target && hoverCityId && sel.attackableUnitIds.has(`city:${hoverCityId}`)) {
      const from = camera.hexToScreen(atk.coord, width, height);
      const to = camera.hexToScreen(sel.hoveredHex, width, height);
      drawAttackArrow(ctx, from.x, from.y, to.x, to.y, camera.zoom);
    }
  }

  // 5c) Ağır Bombardıman menzil vurgusu (Seviye IV Topçu özel yeteneği aktifse)
  if (sel.barrageUnitId && state.units[sel.barrageUnitId]) {
    const bu = state.units[sel.barrageUnitId];
    const bRange = UNIT_TYPES[bu.typeId]?.range ?? 3;
    ctx.save();
    for (const tile of Object.values(state.tiles)) {
      const d = hexDistance(bu.coord, tile.coord);
      if (d < 1 || d > bRange) continue;
      const p = camera.hexToScreen(tile.coord, width, height);
      drawHexPath(ctx, p.x, p.y, hexRadius * 0.92);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  for(const {tile,pos} of visibleForts){
      if(tile.redoubt){
        ctx.save();ctx.fillStyle='#241c12';ctx.strokeStyle='#ffdb8a';ctx.lineWidth=2;
        drawHexPath(ctx,pos.x,pos.y,hexRadius*.69);ctx.fill();ctx.stroke();
        ctx.font='bold '+Math.max(9,hexRadius*.55)+'px Georgia';ctx.textAlign='center';ctx.fillStyle='#ffdb8a';
        ctx.fillText('♜',pos.x,pos.y+hexRadius*.15);
        healthStrip(ctx,pos.x,pos.y+hexRadius*.33,hexRadius*.84,tile.redoubt.hp/tile.redoubt.maxHp);
        ctx.font='bold '+Math.max(9,hexRadius*.34)+'px Georgia';
        ctx.lineWidth=3;ctx.strokeStyle='#140f0a';
        const badge='★'+tile.redoubt.level;
        ctx.strokeText(badge,pos.x,pos.y-hexRadius*.33);
        ctx.fillText(badge,pos.x,pos.y-hexRadius*.33);
        if(tile.redoubt.name && hexRadius>=20){
          const y=pos.y+hexRadius*.76;
          ctx.strokeText(tile.redoubt.name,pos.x,y,hexRadius*2.5);
          ctx.fillText(tile.redoubt.name,pos.x,y,hexRadius*2.5);
        }
        ctx.restore();
      }
  }
  // 6) Şehirler ve Limanlar (Kale HP + Tersane + Deniz Ablukası göstergeli)
  for (const city of Object.values(state.cities)) {
    const hasUnitOnCity = Boolean(getUnitAt(state, city.coord));
    drawCity(ctx, state, city, camera, width, height, sel.selectedCityId === city.id, hasUnitOnCity);
  }

  // 6a) Bağımsız Harita Topçu Üretim Tesisleri (§2.1)
  for (const fac of Object.values(state.facilities ?? {})) {
    const hasUnitOnFac = Boolean(getUnitAt(state, fac.coord));
    drawArtilleryFacility(ctx, fac, camera, width, height, sel.selectedFacilityId === fac.id, hasUnitOnFac);
  }

  // 6b) Yürüyüş tozu & barut dumanı partikülleri
  if (sel.smokePuffs && sel.smokePuffs.length > 0) {
    const now = performance.now();
    ctx.save();
    for (const puff of sel.smokePuffs) {
      const elapsed = now - puff.createdAt;
      if (elapsed > puff.durationMs) continue;
      const t = elapsed / puff.durationMs;
      const wx = puff.worldX + puff.vx * t;
      const wy = puff.worldY + puff.vy * t;
      const sp = camera.worldToScreen(wx, wy, width, height);
      ctx.globalAlpha = Math.max(0, (1 - t) * 0.72);
      ctx.fillStyle = puff.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, puff.radius * (0.7 + t * 0.9) * camera.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 7) Gerçek Napolyon Minyatür Orduları (Y sırasına göre derinlik sıralı + yürüyüş animasyonlu!)
  const sortedUnits = Object.values(state.units).sort((a, b) => {
    const ma = sel.unitMotions?.get(a.id);
    const mb = sel.unitMotions?.get(b.id);
    const ya = ma ? ma.worldY : a.coord.r * 60;
    const yb = mb ? mb.worldY : b.coord.r * 60;
    return ya - yb;
  });

  const group=sel.selectedUnitId && armyOf(state,sel.selectedUnitId);
  if(group && group.commanderUnitId && state.units[group.commanderUnitId]){
    const leader=camera.hexToScreen(state.units[group.commanderUnitId].coord,width,height);
    ctx.save();ctx.strokeStyle='#ffd479';ctx.lineWidth=2;
    for(const id of [group.commanderUnitId,...group.memberUnitIds]){
      if(!state.units[id])continue;
      const p=camera.hexToScreen(state.units[id].coord,width,height);
      ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(leader.x,leader.y);ctx.lineTo(p.x,p.y);ctx.stroke();
      ctx.setLineDash([]);drawHexPath(ctx,p.x,p.y,hexRadius*.96);ctx.stroke();
    }
    ctx.restore();
  }
  for (const unit of sortedUnits) {
    const motion = sel.unitMotions?.get(unit.id);
    let pos: { x: number; y: number };
    if (motion) {
      pos = camera.worldToScreen(motion.worldX, motion.worldY, width, height);
    } else {
      const tile = state.tiles[hexKey(unit.coord)];
      const onCity = Boolean(tile?.cityId);
      const basePos = camera.hexToScreen(unit.coord, width, height);
      if (onCity) {
        pos = { x: basePos.x + hexRadius * 0.24, y: basePos.y + hexRadius * 0.1 };
      } else {
        // Kıyıya bitişik birlikleri görsel olarak kendi ortamına doğru hafifçe it:
        // Gemiler açık denize, kara birlikleri kara içine kayar -> asla kıyı üstünde çakışmazlar!
        const isWaterTile = tile?.terrain === 'water';
        let pushX = 0;
        let pushY = 0;
        for (const d of HEX_DIRECTIONS) {
          const nCoord = { q: unit.coord.q + d.q, r: unit.coord.r + d.r };
          const nt = state.tiles[hexKey(nCoord)];
          if (!nt) continue;
          const isOpposite = isWaterTile ? nt.terrain !== 'water' : nt.terrain === 'water';
          if (isOpposite) {
            const np = camera.hexToScreen(nCoord, width, height);
            pushX += basePos.x - np.x;
            pushY += basePos.y - np.y;
          }
        }
        const len = Math.hypot(pushX, pushY);
        if (len > 0.01) {
          const shift = hexRadius * (isWaterTile ? 0.28 : 0.22);
          pos = { x: basePos.x + (pushX / len) * shift, y: basePos.y + (pushY / len) * shift };
        } else {
          pos = basePos;
        }
      }
    }

    drawMiniatureArmy(
      ctx,
      unit,
      unit.nationId === state.playerNationId,
      areAtWar(state, state.playerNationId, unit.nationId),
      pos.x,
      pos.y,
      camera.zoom * 1.05,
      sel.selectedUnitId === unit.id,
      sel.attackableUnitIds.has(unit.id),
      motion?.facing,
      motion?.bob ?? 0, state
    );
  }

  if(group && group.commanderUnitId && state.units[group.commanderUnitId]){
    const p=camera.hexToScreen(state.units[group.commanderUnitId].coord,width,height);
    ctx.save();ctx.translate(p.x,p.y-hexRadius*.8);ctx.beginPath();
    ctx.arc(0,0,10,0,Math.PI*2);ctx.fillStyle='#0b121e';ctx.fill();
    ctx.strokeStyle=ctx.fillStyle='#f4d58d';ctx.lineWidth=2;ctx.stroke();
    ctx.font='15px Georgia';ctx.textAlign='center';ctx.fillText('★',0,5);ctx.restore();
  }
  if(sel.marchRoute && sel.marchRoute.length>1){
    const flag=camera.hexToScreen(sel.marchRoute[sel.marchRoute.length-1],width,height);
    ctx.save();ctx.translate(flag.x+hexRadius*.38,flag.y-hexRadius*.4);
    ctx.strokeStyle='#211609';ctx.lineWidth=4;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(0,4);ctx.lineTo(0,-23);ctx.stroke();
    ctx.strokeStyle='#ffe294';ctx.lineWidth=2;ctx.stroke();
    ctx.strokeStyle='#211609';ctx.fillStyle='#ffca48';
    ctx.beginPath();ctx.moveTo(0,-23);ctx.lineTo(18,-16);ctx.lineTo(0,-10);ctx.closePath();ctx.stroke();ctx.fill();
    ctx.restore();
  }
  // 8) Yüzen savaş & karşı ateş hasar metinleri
  if (sel.effects && sel.effects.length > 0) {
    const now = performance.now();
    ctx.save();
    for (const fx of sel.effects) {
      const elapsed = now - fx.createdAt;
      if (elapsed > fx.durationMs) continue;
      const progress = elapsed / fx.durationMs;
      const pos = camera.hexToScreen(fx.coord, width, height);
      const y = pos.y - 26 - progress * 36 + (fx.offsetY ?? 0);

      ctx.globalAlpha = Math.max(0, 1 - progress * progress);
      ctx.font = '800 14px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10, 15, 28, 0.95)';
      ctx.strokeText(fx.text, pos.x, y);
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.text, pos.x, y);
    }
    ctx.restore();
  }
}

/**
 * Altıgen kenar segmentlerini birleştirip Chaikin köşe yumuşatma + Quadratic Bezier ile
 * hafif yuvarlak, gerçek kartografik ülke sınırları ve kıyı çizgileri çizer.
 */
function drawSmoothBordersAndCoasts(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  camera: Camera,
  width: number,
  height: number,
  hexRadius: number,
  bounds: VisibleBounds,
  tileOwnerOverrides?: Map<string, string | null>,
  skipHexCoast = false
): void {
  const provinceEdges=new Path2D();
  const coastSegments: Array<[Point, Point]> = [];
  const riverSegments: Array<[Point, Point]> = [];
  const nationSegments = new Map<string, Array<[Point, Point]>>();
  const frontlineSegments: Array<[Point, Point]> = [];

  for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
    for (let col = bounds.colMin; col <= bounds.colMax; col++) {
      const coord = offsetToAxial(col, row);
      const tKey = hexKey(coord);
      const tile = state.tiles[tKey];
      if (!tile || tile.terrain === 'water') continue;

      const pos = camera.hexToScreen(tile.coord, width, height);
      const verts = getHexVertices(pos.x, pos.y, hexRadius);
      const myOwner = effectiveOwner(tKey, tile.ownerNationId, tileOwnerOverrides);

      for (let dirIdx = 0; dirIdx < 6; dirIdx++) {
        const d = HEX_DIRECTIONS[dirIdx];
        const nKey = hexKey({ q: tile.coord.q + d.q, r: tile.coord.r + d.r });
        const neighbor = state.tiles[nKey];
        const [v1, v2] = DIR_TO_EDGE[dirIdx];
        const seg: [Point, Point] = [verts[v1], verts[v2]];

        if (neighbor?.terrain === 'water') {
          coastSegments.push(seg);
        }

        if (dirIdx < 3 && tile.riverEdges.includes(dirIdx)) {
          riverSegments.push(seg);
        }

        const neighborOwner = neighbor
          ? effectiveOwner(nKey, neighbor.ownerNationId, tileOwnerOverrides)
          : null;

        if(dirIdx<3 && neighbor && neighbor.terrain!=='water' && neighborOwner===myOwner &&
            tile.provinceCityId!==neighbor.provinceCityId){
          provinceEdges.moveTo(seg[0].x,seg[0].y);
          provinceEdges.lineTo(seg[1].x,seg[1].y);
        }
        if (myOwner && neighbor && neighbor.terrain !== 'water' && neighborOwner !== myOwner) {
          const list = nationSegments.get(myOwner) ?? [];
          list.push(seg);
          nationSegments.set(myOwner, list);

          if (
            myOwner === state.playerNationId &&
            neighborOwner &&
            areAtWar(state, state.playerNationId, neighborOwner)
          ) {
            frontlineSegments.push(seg);
          }
        }
      }
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.lineWidth=Math.min(1.15,Math.max(.65,camera.zoom));
  ctx.strokeStyle='rgba(255,240,201,.49)';
  ctx.stroke(provinceEdges);
  // Yumuşak kıyı çizgisi
  // 1) Kıyı şeridi (gerçek Natural Earth kıyı katmanı varsa hex kıyı çizgisi çizilmez)
  const coastChains = skipHexCoast ? [] : chainSegments(coastSegments);
  for (const chain of coastChains) {
    const smooth = chaikinSmooth(chain.points, chain.closed, 2);
    traceSmoothPath(ctx, smooth, chain.closed);
    ctx.strokeStyle = 'rgba(235, 244, 248, 0.52)';
    ctx.lineWidth = Math.max(2, 3.6 * camera.zoom);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(65, 95, 118, 0.45)';
    ctx.lineWidth = Math.max(1, 1.3 * camera.zoom);
    ctx.stroke();
  }

  // Altıgen sınırlarından akan nehirler (gerçek Natural Earth atlas nehirleri varsa çift çizimi önle)
  if (!skipHexCoast && riverSegments.length > 0) {
    const riverChains = chainSegments(riverSegments);
    for (const chain of riverChains) {
      const smooth = chaikinSmooth(chain.points, chain.closed, 2);
      // Kıyı yatağı gölgesi
      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = 'rgba(37, 82, 115, 0.78)';
      ctx.lineWidth = Math.max(2.6, 5.2 * camera.zoom);
      ctx.stroke();

      // Ana nehir akışı
      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = 'rgba(104, 174, 212, 0.92)';
      ctx.lineWidth = Math.max(1.6, 3.2 * camera.zoom);
      ctx.stroke();

      // Parlak su yansıması
      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)';
      ctx.lineWidth = Math.max(0.8, 1.1 * camera.zoom);
      ctx.stroke();
    }
  }

  // Yumuşak, hafif yuvarlak ülke sınır çizgileri
  for (const [nationId, segs] of nationSegments.entries()) {
    const nation = NATIONS[nationId];
    if (!nation) continue;
    const isWarEnemy = areAtWar(state, state.playerNationId, nationId);
    const chains = chainSegments(segs);
    for (const chain of chains) {
      const smooth = chaikinSmooth(chain.points, chain.closed, 2);

      // EW6 tarzı belirgin koyu kurşun sınır çizgisi + yumuşak iç ülke tonu
      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = isWarEnemy ? 'rgba(220, 38, 38, 0.36)' : hexToRgba(EW6_NATION_TINT[nationId] ?? nation.color, 0.34);
      ctx.lineWidth = Math.max(4.5, (isWarEnemy ? 9.0 : 7.8) * camera.zoom);
      ctx.stroke();

      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = isWarEnemy ? '#b91c1c' : 'rgba(46, 54, 62, 0.88)';
      ctx.lineWidth = Math.max(2.1, (isWarEnemy ? 3.2 : 2.9) * camera.zoom);
      ctx.stroke();
    }
  }

  // Aktif cephe hattı (oyuncu ile savaştığı düşman arasındaki kesikli ateşli sınır)
  if (frontlineSegments.length > 0) {
    const frontChains = chainSegments(frontlineSegments);
    ctx.setLineDash([7 * camera.zoom, 5 * camera.zoom]);
    for (const chain of frontChains) {
      const smooth = chaikinSmooth(chain.points, chain.closed, 2);
      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = '#ff3b3b';
      ctx.lineWidth = Math.max(3, 4.2 * camera.zoom);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function pointKey(p: Point): string {
  return `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`;
}

function chainSegments(segments: Array<[Point, Point]>): Array<{ points: Point[]; closed: boolean }> {
  // Kenarları uç noktalarına göre adjacency list olarak bağla
  const unused = segments.map((s) => ({ a: s[0], b: s[1], used: false }));
  const adj = new Map<string, number[]>();

  unused.forEach((seg, idx) => {
    const ka = pointKey(seg.a);
    const kb = pointKey(seg.b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push(idx);
    adj.get(kb)!.push(idx);
  });

  const chains: Array<{ points: Point[]; closed: boolean }> = [];

  for (let i = 0; i < unused.length; i++) {
    if (unused[i].used) continue;
    unused[i].used = true;
    const pts: Point[] = [unused[i].a, unused[i].b];

    // İleriye doğru uzat
    let extending = true;
    while (extending) {
      extending = false;
      const tail = pts[pts.length - 1];
      const candidates = adj.get(pointKey(tail)) ?? [];
      for (const idx of candidates) {
        if (unused[idx].used) continue;
        unused[idx].used = true;
        const nextPt = pointKey(unused[idx].a) === pointKey(tail) ? unused[idx].b : unused[idx].a;
        pts.push(nextPt);
        extending = true;
        break;
      }
    }

    // Geriye doğru uzat
    extending = true;
    while (extending) {
      extending = false;
      const head = pts[0];
      const candidates = adj.get(pointKey(head)) ?? [];
      for (const idx of candidates) {
        if (unused[idx].used) continue;
        unused[idx].used = true;
        const prevPt = pointKey(unused[idx].a) === pointKey(head) ? unused[idx].b : unused[idx].a;
        pts.unshift(prevPt);
        extending = true;
        break;
      }
    }

    const closed = pts.length > 3 && pointKey(pts[0]) === pointKey(pts[pts.length - 1]);
    if (closed) pts.pop();
    chains.push({ points: pts, closed });
  }

  return chains;
}

/** Chaikin köşe yuvarlatma: keskin 120° altıgen zikzaklarını akıcı eğriye dönüştürür */
function chaikinSmooth(points: Point[], closed: boolean, iterations: number): Point[] {
  let pts = points;
  for (let it = 0; it < iterations; it++) {
    if (pts.length < 3) break;
    const next: Point[] = [];
    if (!closed) next.push(pts[0]);

    const limit = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < limit; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % pts.length];
      next.push({ x: p0.x * 0.75 + p1.x * 0.25, y: p0.y * 0.75 + p1.y * 0.25 });
      next.push({ x: p0.x * 0.25 + p1.x * 0.75, y: p0.y * 0.25 + p1.y * 0.75 });
    }

    if (!closed) next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

function traceSmoothPath(ctx: CanvasRenderingContext2D, pts: Point[], closed: boolean): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  if (closed) ctx.closePath();
}

let minimapCacheCanvas: HTMLCanvasElement | null = null;
let minimapCacheKey = '';

export function renderMinimap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: GameState,
  camera: Camera,
  viewportW: number,
  viewportH: number
): void {
  // Statik arazi + ülke renklerini önbellekte tut (16.640 hex'i her karede tekrar çizme!)
  const citySig = Object.values(state.cities)
    .map((c) => `${c.id}:${c.nationId}`)
    .join(',');
  const cacheKey = `${state.cols}x${state.rows}|t${state.turn}|l${state.logs.length}|${citySig}`;

  if (!minimapCacheCanvas || minimapCacheCanvas.width !== w || minimapCacheCanvas.height !== h || minimapCacheKey !== cacheKey) {
    minimapCacheCanvas = document.createElement('canvas');
    minimapCacheCanvas.width = w;
    minimapCacheCanvas.height = h;
    const mctx = minimapCacheCanvas.getContext('2d')!;
    mctx.fillStyle = TERRAIN_PALETTE.water.edge;
    mctx.fillRect(0, 0, w, h);

    const cellW = w / (state.cols + 0.5);
    const cellH = h / state.rows;

    for (let row = 0; row < state.rows; row++) {
      for (let col = 0; col < state.cols; col++) {
        const coord = offsetToAxial(col, row);
        const tile = state.tiles[hexKey(coord)];
        if (!tile || tile.terrain === 'water') continue;

        const x = (col + (row & 1 ? 0.5 : 0)) * cellW;
        const y = row * cellH;

        let color = TERRAIN_PALETTE[tile.terrain].base;
        if (tile.ownerNationId) {
          color = NATIONS[tile.ownerNationId]?.color ?? color;
        }
        mctx.fillStyle = color;
        mctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
      }
    }

    // Şehir noktaları
    for (const city of Object.values(state.cities)) {
      const col = city.coord.q + ((city.coord.r - (city.coord.r & 1)) >> 1);
      const row = city.coord.r;
      const x = (col + (row & 1 ? 0.5 : 0)) * cellW;
      const y = row * cellH;
      mctx.fillStyle = city.isCapital ? '#facc15' : '#f8fafc';
      mctx.fillRect(x - 1, y - 1, 3, 3);
    }

    minimapCacheKey = cacheKey;
  }

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(minimapCacheCanvas, 0, 0);

  const cellW = w / (state.cols + 0.5);
  const cellH = h / state.rows;

  for (const u of Object.values(state.units)) {
    const col = u.coord.q + ((u.coord.r - (u.coord.r & 1)) >> 1);
    const row = u.coord.r;
    const x = (col + (row & 1 ? 0.5 : 0) + 0.5) * cellW;
    const y = (row + 0.5) * cellH;
    ctx.beginPath();
    ctx.arc(x, y, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = u.nationId === state.playerNationId ? '#93c5fd' : '#fca5a5';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  const topLeft = camera.screenToWorld(0, 0, viewportW, viewportH);
  const botRight = camera.screenToWorld(viewportW, viewportH, viewportW, viewportH);
  const maxWorldX = camera.hexSize * Math.sqrt(3) * (state.cols + 0.5);
  const maxWorldY = camera.hexSize * 1.5 * state.rows;

  const rx = (topLeft.x / maxWorldX) * w;
  const ry = (topLeft.y / maxWorldY) * h;
  const rw = ((botRight.x - topLeft.x) / maxWorldX) * w;
  const rh = ((botRight.y - topLeft.y) / maxWorldY) * h;

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(rx, ry, rw, rh);
}

function drawNationWatermarks(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  camera: Camera,
  width: number,
  height: number,
  underlayMode = false,
  badgesOnly = false
): void {
  // Her devletin başkentini bul (uzak koloniler / Kuzey Afrika gibi eksklavlar etiketi denize çekmesin)
  const capitals = new Map<string, { q: number; r: number }>();
  for (const city of Object.values(state.cities)) {
    if (city.isCapital) capitals.set(city.nationId, city.coord);
  }

  const sums = new Map<string, { sx: number; sy: number; weight: number }>();
  for (const city of Object.values(state.cities)) {
    const cap = capitals.get(city.nationId);
    if (cap && !city.isCapital) {
      const dist = Math.max(
        Math.abs(city.coord.q - cap.q),
        Math.abs(city.coord.r - cap.r),
        Math.abs(city.coord.q + city.coord.r - (cap.q + cap.r))
      );
      if (dist > Math.round(state.cols * 0.22)) continue; // Uzak eyalet/eksklav filigran merkezini bozmasın
    }
    const pos = camera.hexToScreen(city.coord, width, height);
    const cur = sums.get(city.nationId) ?? { sx: 0, sy: 0, weight: 0 };
    const w = city.isCapital ? 3 : 1;
    cur.sx += pos.x * w;
    cur.sy += pos.y * w;
    cur.weight += w;
    sums.set(city.nationId, cur);
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [nationId, info] of sums.entries()) {
    const nation = NATIONS[nationId];
    if (!nation) continue;
    const cx = info.sx / info.weight;
    const cy = info.sy / info.weight;
    if (cx < -200 || cx > width + 200 || cy < -100 || cy > height + 100) continue;

    const fontSize = underlayMode
      ? Math.max(20, Math.min(62, 42 * Math.max(0.5, camera.zoom)))
      : Math.max(13, Math.min(34, 24 * Math.max(0.55, camera.zoom)));

    if (!badgesOnly) {
      const spaced = underlayMode ? nation.name.toUpperCase().split('').join('  ') : nation.name.toUpperCase();
      ctx.font = underlayMode
        ? `700 ${fontSize}px "Palatino Linotype", Georgia, serif`
        : `700 ${fontSize}px "Palatino Linotype", Georgia, serif`;
      if (underlayMode) {
        ctx.fillStyle = 'rgba(255, 252, 240, 0.14)';
        ctx.fillText(spaced, cx + 1, cy + 1);
        ctx.fillStyle = 'rgba(34, 42, 48, 0.19)';
        ctx.fillText(spaced, cx, cy);
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fillText(spaced, cx + 1, cy + 1);
        ctx.fillStyle = hexToRgba(nation.color, 0.45);
        ctx.fillText(spaced, cx, cy);
      }
    }

    if (!underlayMode && nationId !== state.playerNationId) {
      const rel = getRelation(state, state.playerNationId, nationId);
      if (rel?.atWar) {
        const tag = '⚔ SAVAŞTA';
        ctx.font = `800 ${Math.max(10, 12 * Math.max(0.7, camera.zoom))}px "Segoe UI", sans-serif`;
        const tw = ctx.measureText(tag).width + 12;
        const ty = cy + fontSize * 0.85;
        ctx.fillStyle = 'rgba(185, 28, 28, 0.92)';
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, ty - 9, tw, 18, 999);
        ctx.fill();
        ctx.strokeStyle = '#fecaca';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(tag, cx, ty);
      } else if (rel?.tradePact) {
        const tag = '🤝 TİCARET';
        ctx.font = `700 ${Math.max(9.5, 11 * Math.max(0.7, camera.zoom))}px "Segoe UI", sans-serif`;
        const tw = ctx.measureText(tag).width + 10;
        const ty = cy + fontSize * 0.85;
        ctx.fillStyle = 'rgba(21, 128, 61, 0.85)';
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, ty - 8, tw, 16, 999);
        ctx.fill();
        ctx.fillStyle = '#dcfce7';
        ctx.fillText(tag, cx, ty);
      }
    }
  }
  ctx.restore();
}

function drawAttackArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  zoom: number
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 11 * zoom;
  ctx.save();
  ctx.strokeStyle = '#ef4444';
  ctx.fillStyle = '#ef4444';
  ctx.lineWidth = Math.max(2.5, 3.4 * zoom);
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(angle) * head * 0.7, y2 - Math.sin(angle) * head * 0.7);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCity(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  city: City,
  camera: Camera,
  width: number,
  height: number,
  isSelected: boolean,
  hasUnitOnCity: boolean
): void {
  const pos = camera.hexToScreen(city.coord, width, height);
  const r = camera.hexSize * camera.zoom;
  if (pos.x < -r * 3 || pos.x > width + r * 3 || pos.y < -r * 3 || pos.y > height + r * 3) {
    return;
  }
  const nation = NATIONS[city.nationId];
  const cx = hasUnitOnCity ? pos.x - r * 0.28 : pos.x;
  const cy = hasUnitOnCity ? pos.y - r * 0.18 : pos.y;
  const w = r * 0.72;
  const h = r * 0.54;

  ctx.save();

  if (isSelected) {
    drawHexPath(ctx, pos.x, pos.y, r * 0.92);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  if (city.buildings.includes('star_fort')) {
    drawHexPath(ctx, cx, cy + h * 0.05, r * 0.56);
    ctx.strokeStyle = '#c9a24d';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // EW6 tarzı izometrik taş şehir kümesi (gölge + sur duvarı + çoklu çatılar + kubbe/kule)
  const left = cx - w / 2;
  const top = cy - h / 2;
  const wallH = h * 0.62;
  const wallY = top + h - wallH;

  // Dış taban gölgesi
  ctx.fillStyle = 'rgba(18, 26, 36, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx + w * 0.05, top + h + h * 0.06, w * 0.64, h * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Arka şehir evleri / kuleler (seviyeye göre büyür)
  const tier = Math.max(1, Math.min(4, city.level || 1));
  // Sol kule / ev
  ctx.fillStyle = '#ddd3be';
  ctx.strokeStyle = '#3d454e';
  ctx.lineWidth = Math.max(1.1, 1.4 * camera.zoom);
  ctx.fillRect(left + w * 0.08, top + h * 0.08, w * 0.28, h * 0.48);
  ctx.strokeRect(left + w * 0.08, top + h * 0.08, w * 0.28, h * 0.48);
  ctx.fillStyle = '#9c4c3a';
  ctx.beginPath();
  ctx.moveTo(left + w * 0.04, top + h * 0.09);
  ctx.lineTo(left + w * 0.22, top - h * 0.14);
  ctx.lineTo(left + w * 0.40, top + h * 0.09);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sağ ev / kule
  ctx.fillStyle = '#cfc4ad';
  ctx.fillRect(left + w * 0.64, top + h * 0.12, w * 0.28, h * 0.44);
  ctx.strokeRect(left + w * 0.64, top + h * 0.12, w * 0.28, h * 0.44);
  ctx.fillStyle = '#8b4232';
  ctx.beginPath();
  ctx.moveTo(left + w * 0.60, top + h * 0.13);
  ctx.lineTo(left + w * 0.78, top - h * 0.08);
  ctx.lineTo(left + w * 0.96, top + h * 0.13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Merkez büyük yapı (Başkent veya seviye 3+ kubbeli/yüksek kuleli saray)
  ctx.fillStyle = '#eee6d4';
  ctx.fillRect(left + w * 0.30, top - h * 0.06, w * 0.40, h * 0.62);
  ctx.strokeRect(left + w * 0.30, top - h * 0.06, w * 0.40, h * 0.62);
  if (city.isCapital || tier >= 3) {
    ctx.fillStyle = city.nationId === 'ottoman' ? '#6a7d8a' : '#7b3e30';
    ctx.beginPath();
    ctx.arc(cx, top - h * 0.06, w * 0.20, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#a45340';
    ctx.beginPath();
    ctx.moveTo(left + w * 0.26, top - h * 0.05);
    ctx.lineTo(cx, top - h * 0.30);
    ctx.lineTo(left + w * 0.74, top - h * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Ön taş sur duvarı + mazgallar
  const toothW = w / 5;
  const toothH = wallH * 0.28;
  ctx.beginPath();
  ctx.moveTo(left, top + h);
  ctx.lineTo(left, wallY);
  ctx.lineTo(left + toothW, wallY);
  ctx.lineTo(left + toothW, wallY + toothH);
  ctx.lineTo(left + toothW * 2, wallY + toothH);
  ctx.lineTo(left + toothW * 2, wallY);
  ctx.lineTo(left + toothW * 3, wallY);
  ctx.lineTo(left + toothW * 3, wallY + toothH);
  ctx.lineTo(left + toothW * 4, wallY + toothH);
  ctx.lineTo(left + toothW * 4, wallY);
  ctx.lineTo(left + w, wallY);
  ctx.lineTo(left + w, top + h);
  ctx.closePath();
  ctx.fillStyle = '#e7dfd0';
  ctx.fill();
  ctx.strokeStyle = '#3b444e';
  ctx.lineWidth = Math.max(1.3, 1.8 * camera.zoom);
  ctx.stroke();

  // Kapı kemeri
  ctx.fillStyle = '#2d353e';
  ctx.beginPath();
  ctx.arc(cx, top + h, w * 0.16, Math.PI, 0);
  ctx.fill();

  // EW6 tarzı küçük dikdörtgen ulus bayrağı (direkli)
  const fx = left - w * 0.04;
  const fy = top - h * 0.12;
  ctx.strokeStyle = '#242c34';
  ctx.lineWidth = Math.max(1.2, 1.5 * camera.zoom);
  ctx.beginPath();
  ctx.moveTo(fx, top + h * 0.52);
  ctx.lineTo(fx, fy - h * 0.38);
  ctx.stroke();

  const flagW = w * 0.38;
  const flagH = h * 0.28;
  ctx.fillStyle = nation?.color ?? '#475569';
  ctx.fillRect(fx, fy - h * 0.38, flagW, flagH);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.lineWidth = 1;
  ctx.strokeRect(fx, fy - h * 0.38, flagW, flagH);

  if (city.isCapital) {
    ctx.fillStyle = '#facc15';
    ctx.font = `bold ${Math.max(10, 12 * camera.zoom)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('★', fx + flagW * 0.5, fy - h * 0.44);
  }
  if (city.isPort) {
    const blockaded = isPortBlockaded(state, city);
    ctx.fillStyle = blockaded ? '#ef4444' : '#0ea5e9';
    ctx.font = `bold ${Math.max(9.5, 11.5 * camera.zoom)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(blockaded ? '⛔' : `⚓${city.shipyardLevel ? city.shipyardLevel : ''}`, cx + w * 0.68, top + h * 0.2);
  }

  // Şehir sur / savunma dayanıklılık mini çubuğu
  {
    const maxF = computeCityFortMaxHp(state, city);
    const curF = city.fortHp ?? maxF;
    const showWall = maxF > 0 && (curF < maxF || (city.nationId !== state.playerNationId && curF > 0));
    if (showWall) {
      const fw = 26 * camera.zoom;
      const fy2 = top - h * 0.36;
      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.fillRect(cx - fw / 2 - 1, fy2 - 1, fw + 2, 4.5 * camera.zoom + 2);
      ctx.fillStyle = curF === 0 ? '#ef4444' : curF < maxF * 0.5 ? '#f97316' : '#eab308';
      ctx.fillRect(cx - fw / 2, fy2, fw * (curF / maxF), 4.5 * camera.zoom);
    }
  }

  // EW6 tarzı tertemiz büyük harf beyaz şehir ismi + siyah kontur + Roma rakamı seviye (I..IV)
  if (camera.zoom >= 0.40 || city.isCapital || isSelected) {
    const roman = tier === 1 ? 'I' : tier === 2 ? 'II' : tier === 3 ? 'III' : 'IV';
    const occLabel = city.occupationTurns > 0 ? ` (${city.occupationTurns}t)` : '';
    const riotIcon = city.satisfaction < 30 ? ' 🔥' : '';
    const label = `${city.name.toUpperCase()}${occLabel}${riotIcon}`;
    const fontSize = Math.max(9.5, Math.min(15, (city.isCapital ? 12.2 : 10.8) * camera.zoom));
    const ly = pos.y + r * 0.78;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Seviye Roma rakamı (EW6'daki gibi ismin hemen üstünde)
    if (camera.zoom >= 0.58) {
      ctx.font = `700 ${Math.max(8, 9.2 * camera.zoom)}px Georgia, serif`;
      ctx.lineWidth = Math.max(2.2, 2.8 * camera.zoom);
      ctx.strokeStyle = 'rgba(14, 20, 28, 0.9)';
      ctx.strokeText(roman, pos.x, ly - fontSize * 0.86);
      ctx.fillStyle = city.isCapital ? '#fde047' : '#e2e8f0';
      ctx.fillText(roman, pos.x, ly - fontSize * 0.86);
    }

    ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.lineWidth = Math.max(2.8, 3.6 * camera.zoom);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(12, 18, 26, 0.92)';
    ctx.strokeText(label, pos.x, ly);
    ctx.fillStyle = city.isCapital ? '#fff6cc' : '#ffffff';
    ctx.fillText(label, pos.x, ly);
  }

  ctx.restore();
}

function getHexVertices(cx: number, cy: number, radius: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
  }
  return pts;
}

function drawHexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
  const verts = getHexVertices(cx, cy, radius);
  ctx.beginPath();
  verts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
}

function drawFarmPatch(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed: number): void {
  ctx.save();
  drawHexPath(ctx, cx, cy, r * 0.84);
  ctx.clip();

  // EW6 tarzı geometrik yeşil tarla parselleri
  ctx.fillStyle = 'rgba(142, 178, 92, 0.52)';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  ctx.strokeStyle = 'rgba(98, 130, 60, 0.48)';
  ctx.lineWidth = Math.max(0.9, r * 0.035);
  const angle = (Math.abs(seed) % 3) * 0.45 - 0.3;
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-r, i * r * 0.24);
    ctx.lineTo(r, i * r * 0.24);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(176, 198, 108, 0.42)';
  ctx.fillRect(-r * 0.45, -r * 0.24, r * 0.52, r * 0.48);

  // Minik çiftlik evi
  ctx.fillStyle = '#d8cbb0';
  ctx.fillRect(-r * 0.08, -r * 0.08, r * 0.16, r * 0.12);
  ctx.fillStyle = '#9c523b';
  ctx.fillRect(-r * 0.10, -r * 0.14, r * 0.20, r * 0.07);
  ctx.restore();
}

function drawTerrainDetail(
  ctx: CanvasRenderingContext2D,
  terrain: TerrainType,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  col = 40,
  row = 26
): void {
  ctx.save();
  const isMed = row >= 35; // Akdeniz / Ege / Anadolu / İspanya biyomu
  const isAlpine = row >= 23 && row <= 32 && col >= 24 && col <= 44; // Alp / Karpat karlı kuşağı

  if (terrain === 'forest') {
    const clusters = [
      { dx: -0.28, dy: -0.04, s: 0.22 },
      { dx: 0.24, dy: -0.02, s: 0.21 },
      { dx: -0.02, dy: -0.24, s: 0.25 },
      { dx: -0.14, dy: 0.18, s: 0.20 },
      { dx: 0.16, dy: 0.20, s: 0.22 },
    ];
    for (let i = 0; i < clusters.length; i++) {
      const o = clusters[i];
      const jitterX = (((seed + i * 19) % 7) - 3) * 0.018 * r;
      const jitterY = (((seed + i * 31) % 7) - 3) * 0.015 * r;
      const tx = cx + o.dx * r + jitterX;
      const ty = cy + o.dy * r + jitterY;
      const sz = r * o.s;

      // 2.5B yere düşen sağ-alt gölge
      ctx.fillStyle = 'rgba(22, 34, 24, 0.30)';
      ctx.beginPath();
      ctx.ellipse(tx + sz * 0.34, ty + sz * 0.70, sz * 0.68, sz * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isMed) {
        // EW6 Akdeniz zeytin / palmiye öbeği (Screenshot 1: Bursa, Atina, İzmir)
        ctx.fillStyle = '#5c4d35';
        ctx.fillRect(tx - sz * 0.11, ty + sz * 0.15, sz * 0.22, sz * 0.56);
        for (let k = 0; k < 5; k++) {
          const ang = -Math.PI + (k * Math.PI) / 4;
          ctx.fillStyle = k % 2 === 0 ? '#55723c' : '#6f8c4d';
          ctx.beginPath();
          ctx.ellipse(
            tx + Math.cos(ang) * sz * 0.42,
            ty + Math.sin(ang) * sz * 0.24,
            sz * 0.48,
            sz * 0.20,
            ang * 0.65,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else {
        // EW6 Orta/Kuzey Avrupa & Alp çam/ladin öbeği (Screenshot 2: Fransa, İsviçre, Torino)
        const darkGreen = isAlpine ? '#4a6b5d' : '#2d5740';
        const litGreen = isAlpine ? '#8ab09d' : '#4f8562';
        ctx.fillStyle = darkGreen;
        ctx.beginPath();
        ctx.moveTo(tx, ty - sz * 1.15);
        ctx.lineTo(tx - sz * 0.66, ty + sz * 0.70);
        ctx.lineTo(tx + sz * 0.66, ty + sz * 0.70);
        ctx.closePath();
        ctx.fill();

        // Aydınlık sol yüzey
        ctx.fillStyle = litGreen;
        ctx.beginPath();
        ctx.moveTo(tx, ty - sz * 1.15);
        ctx.lineTo(tx - sz * 0.62, ty + sz * 0.68);
        ctx.lineTo(tx + sz * 0.04, ty + sz * 0.56);
        ctx.closePath();
        ctx.fill();

        // Alp karlı çam tepesi
        if (isAlpine) {
          ctx.fillStyle = 'rgba(242, 248, 252, 0.86)';
          ctx.beginPath();
          ctx.moveTo(tx, ty - sz * 1.15);
          ctx.lineTo(tx - sz * 0.34, ty - sz * 0.12);
          ctx.lineTo(tx + sz * 0.34, ty - sz * 0.12);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  } else if (terrain === 'hill') {
    // EW6 tarzı 2.5B yumuşak fasetli tepe tümsekleri
    const lit = isMed ? '#d7ccb2' : '#c6d1cf';
    const shd = isMed ? '#9a8e74' : '#8d9b9d';
    const hills = [
      { ox: -0.22, oy: 0.12, w: 0.36, h: 0.30 },
      { ox: 0.22, oy: 0.20, w: 0.32, h: 0.25 },
      { ox: 0.02, oy: -0.08, w: 0.34, h: 0.28 },
    ];
    for (const hl of hills) {
      const hx = cx + hl.ox * r;
      const hy = cy + hl.oy * r;
      const topY = hy - hl.h * r;
      const botY = hy + hl.h * 0.35 * r;

      // Gölge
      ctx.fillStyle = 'rgba(28, 36, 42, 0.16)';
      ctx.beginPath();
      ctx.moveTo(hx, topY);
      ctx.lineTo(hx + hl.w * 1.25 * r, botY + r * 0.06);
      ctx.lineTo(hx + hl.w * 0.15 * r, botY + r * 0.06);
      ctx.closePath();
      ctx.fill();

      // Sol aydınlık yüz
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.moveTo(hx, topY);
      ctx.lineTo(hx - hl.w * r, botY);
      ctx.lineTo(hx + hl.w * 0.08 * r, botY + r * 0.04);
      ctx.closePath();
      ctx.fill();

      // Sağ gölgeli yüz
      ctx.fillStyle = shd;
      ctx.beginPath();
      ctx.moveTo(hx, topY);
      ctx.lineTo(hx + hl.w * 0.08 * r, botY + r * 0.04);
      ctx.lineTo(hx + hl.w * r, botY);
      ctx.closePath();
      ctx.fill();
    }
  } else if (terrain === 'mountain') {
    // EW6 tarzı keskin 2.5B piramidal fasetli dağlar (Screenshot 1 Arnavutluk + Screenshot 2 Alpler)
    const litFace = isMed ? '#ded4bc' : '#d2dfe3';
    const shadeFace = isMed ? '#8d8069' : '#7f929b';
    const hasSnow = !isMed || isAlpine;
    const peaks = [
      { ox: -0.34, oy: 0.16, w: 0.42, h: 0.56, snow: 0.34 },
      { ox: 0.34, oy: 0.18, w: 0.38, h: 0.50, snow: 0.30 },
      { ox: 0.0, oy: 0.08, w: 0.54, h: 0.74, snow: 0.40 },
    ];
    for (const pk of peaks) {
      const px = cx + pk.ox * r;
      const py = cy + pk.oy * r;
      const topY = py - pk.h * r;
      const botY = py + 0.32 * r;

      // Yere düşen sağ-alt dağ gölgesi
      ctx.fillStyle = 'rgba(24, 32, 38, 0.24)';
      ctx.beginPath();
      ctx.moveTo(px, topY + (botY - topY) * 0.25);
      ctx.lineTo(px + pk.w * 1.32 * r, botY + 0.05 * r);
      ctx.lineTo(px + pk.w * 0.22 * r, botY + 0.05 * r);
      ctx.closePath();
      ctx.fill();

      // Aydınlık kuzeybatı yamacı
      ctx.fillStyle = litFace;
      ctx.beginPath();
      ctx.moveTo(px, topY);
      ctx.lineTo(px - pk.w * r, botY);
      ctx.lineTo(px + pk.w * 0.06 * r, botY + 0.05 * r);
      ctx.closePath();
      ctx.fill();

      // Gölgeli güneydoğu yamacı
      ctx.fillStyle = shadeFace;
      ctx.beginPath();
      ctx.moveTo(px, topY);
      ctx.lineTo(px + pk.w * 0.06 * r, botY + 0.05 * r);
      ctx.lineTo(px + pk.w * r, botY);
      ctx.closePath();
      ctx.fill();

      // Karlı zirve (Alpler, Karpatlar, Kafkaslar, Pireneler)
      if (hasSnow) {
        const sy = topY + (botY - topY) * pk.snow;
        ctx.fillStyle = '#f4f8fb';
        ctx.beginPath();
        ctx.moveTo(px, topY);
        ctx.lineTo(px - pk.w * r * pk.snow, sy);
        ctx.lineTo(px - pk.w * r * pk.snow * 0.25, sy - 0.05 * r);
        ctx.lineTo(px + pk.w * r * pk.snow * 0.08, sy + 0.05 * r);
        ctx.lineTo(px + pk.w * r * pk.snow * 0.85, sy - 0.02 * r);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (terrain === 'water' && Math.abs(seed) % 3 === 0) {
    // EW6 ince gravür deniz dalgacıkları
    ctx.strokeStyle = 'rgba(218, 238, 252, 0.22)';
    ctx.lineWidth = Math.max(1.0, r * 0.036);
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.28, cy);
    ctx.quadraticCurveTo(cx - r * 0.14, cy - r * 0.09, cx, cy);
    ctx.quadraticCurveTo(cx + r * 0.14, cy - r * 0.09, cx + r * 0.28, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function healthStrip(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,hp:number){
  ctx.fillStyle='#0b121e';ctx.fillRect(x-w/2-1,y-1,w+2,5);
  ctx.fillStyle=hp>.55?'#22c55e':hp>.25?'#f59e0b':'#ef4444';
  ctx.fillRect(x-w/2,y,w*Math.max(0,Math.min(hp,1)),3);
}

function drawArtilleryFacility(
  ctx: CanvasRenderingContext2D,
  fac: ArtilleryFacility,
  camera: Camera,
  width: number,
  height: number,
  isSelected: boolean,
  hasUnitOnHex: boolean
): void {
  const pos = camera.hexToScreen(fac.coord, width, height);
  const r = camera.hexSize * camera.zoom;
  if (pos.x < -r * 3 || pos.x > width + r * 3 || pos.y < -r * 3 || pos.y > height + r * 3) {
    return;
  }
  const nation = NATIONS[fac.nationId];
  const cx = hasUnitOnHex ? pos.x - r * 0.3 : pos.x;
  const cy = hasUnitOnHex ? pos.y - r * 0.18 : pos.y;
  const s = camera.zoom;

  ctx.save();
  if (isSelected) {
    drawHexPath(ctx, pos.x, pos.y, r * 0.92);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 9 * s, 15 * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = fac.level >= 3 ? '#475569' : '#78350f';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = Math.max(1.2, 1.6 * s);
  ctx.beginPath();
  ctx.roundRect(cx - 12 * s, cy - 6 * s, 24 * s, 14 * s, 2 * s);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.fillRect(cx + 5 * s, cy - 19 * s, 5 * s, 15 * s);
  ctx.strokeRect(cx + 5 * s, cy - 19 * s, 5 * s, 15 * s);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.beginPath();
  ctx.arc(cx + 8 * s, cy - 22 * s, 3 * s, 0, Math.PI * 2);
  ctx.arc(cx + 11 * s, cy - 25 * s, 3.8 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = nation?.color ?? '#64748b';
  ctx.fillRect(cx - 12 * s, cy - 6 * s, 24 * s, 3.8 * s);

  ctx.fillStyle = '#facc15';
  ctx.font = `bold ${Math.max(8, 9.5 * s)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`💣${fac.level}`, cx - 2 * s, cy + 2 * s);

  if (fac.construction || fac.queue.length > 0 || fac.readyUnitTypeId) {
    const tag = fac.construction
      ? `🏗${fac.construction.turnsRemaining}t`
      : fac.readyUnitTypeId
        ? '✔HAZIR'
        : `⚙${fac.queue[0].turnsRemaining}t`;
    ctx.font = `800 ${Math.max(7.5, 8.5 * s)}px "Segoe UI", sans-serif`;
    const tw = ctx.measureText(tag).width + 6;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy + 10 * s, tw, 11 * s, 3);
    ctx.fill();
    ctx.fillStyle = fac.readyUnitTypeId ? '#4ade80' : '#fbbf24';
    ctx.fillText(tag, cx, cy + 15.5 * s);
  }
  healthStrip(ctx,cx,cy-16*s,23*s,fac.hp/fac.maxHp);

  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
