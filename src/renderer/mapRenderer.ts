import { armyOf } from '../core/systems/armyCommand.js';
import { getCityProvinceTileKeys } from '../core/systems/provinces.js';
import { ArtilleryFacility, City, GameState, HexCoord, TerrainType } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { HEX_DIRECTIONS, hexDistance, hexKey, offsetToAxial } from '../core/hex/coords.js';
import { getUnitAt } from '../core/hex/pathfinding.js';
import { Camera } from './camera.js';
import { drawCached, isZooming, noteZoom } from './spriteCache.js';
import { drawMiniatureArmy } from './unitArt.js';
import { drawNationalFlag, getMapSprite } from './mapSprites.js';
import { cityRegion, drawCityModel } from './cityModels.js';
import { areAtWar, getRelation } from '../core/systems/diplomacy.js';
import { computeCityFortMaxHp, isPortBlockaded } from '../core/systems/economy.js';
import { EUROPE_GEO } from '../data/europeMap.js';
import { EUROPE_BOUNDS, lonLatToAtlasXY } from '../data/scenarios/europeGeo.js';

import { CombatParticle, LocalMuzzleFlash, ShipWakePoint } from './actionPlayer.js';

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
  tilt?: number;
  isMarching?: boolean;
  marchPhase?: number;
  travelPx?: number;
  stride?: number;
  weight?: number;
  dirX?: number;
  dirY?: number;
  chargeTurn?: number;
  attackProgress?: number;
  attackFacing?: 1 | -1;
  statusOffsetX?: number;
}

export interface UnitAttackEffect {
  unitId: string;
  facing: 1 | -1;
  createdAt: number;
  durationMs: number;
}

export interface ActiveStrikeOverlay {
  attackerX: number;
  attackerY: number;
  targetX: number;
  targetY: number;
  dx: number;
  dy: number;
  k: number;
  j: number;
  sword: boolean;
  reply: boolean;
  shots: LocalMuzzleFlash[];
}

export interface UnitHitEffect {
  unitId: string;
  createdAt: number;
  durationMs: number;
}

export interface CaptureRipple {
  coord: HexCoord;
  color: string;
  createdAt: number;
  durationMs: number;
}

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
  hitEffects?: UnitHitEffect[];
  attackEffects?: UnitAttackEffect[];
  /** Gemi bazlı V-biçimli su izi geçmişi (her gemi ayrı dizi) */
  shipWakes?: Map<string, ShipWakePoint[]>;
  /** Yerel namlu parlaması, süvari kılıç yayı ve darbe halkası */
  strikeOverlay?: ActiveStrikeOverlay | null;
  /** Yerel duman, toz, kıvılcım, taş, su sıçraması partikülleri */
  combatParticles?: CombatParticle[];
  /** Görsel can değerleri (temas anında güncellenir, motor hasarını yeniden hesaplamaz) */
  visualHpOverrides?: Map<string, number>;
  /** Kısa darbe ekran titremesi (piksel) */
  screenShake?: number;
  /** Animasyon hızı (0=Kapalı, 1=1x, 2=2x) */
  animSpeed?: number;
  showHexGrid?: boolean;
}

function effectiveOwner(tileKey: string, actualOwner: string | null, overrides?: Map<string, string | null>): string | null {
  if (overrides && overrides.has(tileKey)) {
    return overrides.get(tileKey) ?? null;
  }
  return actualOwner;
}

/** 19. yy Kartografik Atlas Paleti — dağ/tepe zemini ovayla kaynaşır, 3B kabartma doğrudan zeminden yükselir */
const TERRAIN_PALETTE: Record<TerrainType, { base: string; edge: string }> = {
  plains: { base: '#d6cca8', edge: '#c7bc96' },
  forest: { base: '#c1c49a', edge: '#b0b38a' },
  hill: { base: '#d2c7a0', edge: '#c2b68f' },
  mountain: { base: '#cfc49e', edge: '#bfb38d' },
  water: { base: '#244657', edge: '#1b3847' },
};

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

  // 1) Gerçek Natural Earth 1:50m kıvrımlı Avrupa nehirleri (kara maskesi içinde — denize taşmaz!)
  ctx.save();
  ctx.clip(ov.coastPath);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(130, 185, 206, 0.34)';
  ctx.lineWidth = Math.max(2.6, 3.6 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.riverPath);
  ctx.strokeStyle = 'rgba(42, 98, 128, 0.78)';
  ctx.lineWidth = Math.max(1.3, 1.85 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.riverPath);
  ctx.restore();

  // 2) Keskin 19. yy mürekkep kıyı konturu (beyazımsı halo olmadan)
  ctx.strokeStyle = 'rgba(42, 36, 24, 0.76)';
  ctx.lineWidth = Math.max(1.25, 1.75 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.coastPath);

  // 3) İnce enlem-boylam ızgarası + Pusula Gülü + Kartografik deniz isimleri
  ctx.strokeStyle = 'rgba(235, 224, 186, 0.08)';
  ctx.lineWidth = Math.max(0.7, 1.0 / Math.sqrt(camera.zoom));
  ctx.stroke(ov.gridPath);

  drawCompassRose(ctx, ov.compassPos[0], ov.compassPos[1], 56);

  ctx.fillStyle = 'rgba(238, 228, 192, 0.46)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const lbl of ov.seaLabels) {
    ctx.font = `italic 600 ${lbl.size}px Divan, Georgia, serif`;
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

/** Haritanın hareket etmeyen her şeyi: deniz, kara, ülke renkleri, sınırlar, nehirler ve ülke adları */
function paintGround(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  sel: RenderSelection
): void {
  const hexRadius = camera.hexSize * camera.zoom;
  const bounds = getVisibleBounds(state, camera, width, height, 2);
  const showDetail = camera.zoom >= 0.36;
  const showGrid = sel.showHexGrid !== false && camera.zoom >= 0.42;

  ensureAtlasPatterns(ctx);
  const atlasOv = getAtlasOverlay(state, camera.hexSize);

  if (atlasOv) {
    // ===== GERÇEK NATURAL EARTH 1:50m MASKELİ KARA + BATİMETRİK DENİZ + 19. YY PARŞÖMEN =====
    const mapW = state.cols * camera.hexSize * Math.sqrt(3);
    const mapH = state.rows * camera.hexSize * 1.5;
    ctx.save();
    ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
    ctx.scale(camera.zoom, camera.zoom);

    // 1a) Derin okyanus gradyanı + deniz dalga dokusu
    const seaGrad = ctx.createRadialGradient(mapW * 0.48, mapH * 0.52, mapW * 0.08, mapW * 0.48, mapH * 0.52, mapW * 0.72);
    seaGrad.addColorStop(0, '#2c5568');
    seaGrad.addColorStop(0.6, '#234454');
    seaGrad.addColorStop(1, '#193340');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(-camera.hexSize * 3, -camera.hexSize * 3, mapW + camera.hexSize * 6, mapH + camera.hexSize * 6);
    if (seaPattern) {
      ctx.fillStyle = seaPattern;
      ctx.fillRect(-camera.hexSize * 3, -camera.hexSize * 3, mapW + camera.hexSize * 6, mapH + camera.hexSize * 6);
    }

    // 2 kademeli derin petrol-mavi kıyı batimetri halosu (beyazımsı parlama yok)
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(44, 92, 114, 0.40)';
    ctx.lineWidth = Math.max(26, 36 / Math.sqrt(camera.zoom));
    ctx.stroke(atlasOv.coastPath);
    ctx.strokeStyle = 'rgba(62, 118, 142, 0.30)';
    ctx.lineWidth = Math.max(11, 15 / Math.sqrt(camera.zoom));
    ctx.stroke(atlasOv.coastPath);

    // Kara kıtasının denize düşen 3B kabartma gölgesi
    ctx.save();
    ctx.shadowColor = 'rgba(6, 16, 24, 0.55)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = TERRAIN_PALETTE.plains.base;
    ctx.fill(atlasOv.coastPath);
    ctx.restore();

    // 1b) Gerçek Natural Earth kıyı poligonunun İÇİNE maskele (clip) -> karalar jilet gibi kıyıya oturur!
    ctx.clip(atlasOv.coastPath);
    ctx.fillStyle = TERRAIN_PALETTE.plains.base;
    ctx.fillRect(-camera.hexSize * 2, -camera.hexSize * 2, mapW + camera.hexSize * 4, mapH + camera.hexSize * 4);
    ctx.restore();

    // Kara hex'lerinin arazi tonu ve 6gen bazlı siyasi ülke rengi — gerçek kıyı maskesi içinde!
    ctx.save();
    ctx.beginPath();
    ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.clip(atlasOv.coastPath);
    // Ekran koordinatlarıyla çizebilmek için ters transform yap (clip bölgesi dünya uzayında korunur!)
    ctx.scale(1 / camera.zoom, 1 / camera.zoom);
    ctx.translate(-(width / 2 - camera.x * camera.zoom), -(height / 2 - camera.y * camera.zoom));

    // 1. Geçiş: Kıyıya taşan deniz karelerini komşu kara ülkesiyle alt-katman olarak boya (burun/ada uçlarında beyaz/bej leke kalmaz, sahip değişince anında güncellenir!)
    for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
      for (let col = bounds.colMin; col <= bounds.colMax; col++) {
        const coord = offsetToAxial(col, row);
        const tileKey = hexKey(coord);
        const tile = state.tiles[tileKey];
        if (!tile || tile.terrain !== 'water') continue;

        let tileOwner: string | null = null;
        for (const d of HEX_DIRECTIONS) {
          const nk = hexKey({ q: coord.q + d.q, r: coord.r + d.r });
          const nt = state.tiles[nk];
          if (nt && nt.terrain !== 'water') {
            tileOwner = effectiveOwner(nk, nt.ownerNationId, sel.tileOwnerOverrides);
            if (tileOwner) break;
          }
        }
        if (!tileOwner) continue;
        const nation = NATIONS[tileOwner];
        if (!nation) continue;

        const pos = camera.hexToScreen(tile.coord, width, height);
        drawHexPath(ctx, pos.x, pos.y, hexRadius * 1.48);
        ctx.fillStyle = TERRAIN_PALETTE.plains.base;
        ctx.fill();
        ctx.fillStyle = hexToRgba(nation.color, 0.22);
        ctx.fill();
      }
    }

    // 2. Geçiş: Gerçek kara karelerini üstüne boya -> her kara karesi her zaman %100 kendi güncel sahibinin rengini gösterir!
    for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
      for (let col = bounds.colMin; col <= bounds.colMax; col++) {
        const coord = offsetToAxial(col, row);
        const tileKey = hexKey(coord);
        const tile = state.tiles[tileKey];
        if (!tile || tile.terrain === 'water') continue;

        const pos = camera.hexToScreen(tile.coord, width, height);
        const pal = TERRAIN_PALETTE[tile.terrain];
        drawHexPath(ctx, pos.x, pos.y, hexRadius * 1.48);
        ctx.fillStyle = pal.base;
        ctx.fill();

        const tileOwner = effectiveOwner(tileKey, tile.ownerNationId, sel.tileOwnerOverrides);
        if (tileOwner) {
          const nation = NATIONS[tileOwner];
          if (nation) {
            ctx.fillStyle = hexToRgba(nation.color, 0.22);
            ctx.fill();
          }
        }
      }
    }

    // Ardından tam boyutlu kara hex detayları (dağ, orman, tepe, ızgara, eyalet vurgusu)
    for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
      for (let col = bounds.colMin; col <= bounds.colMax; col++) {
        const coord = offsetToAxial(col, row);
        const tileKey = hexKey(coord);
        const tile = state.tiles[tileKey];
        if (!tile || tile.terrain === 'water') continue;

        const pos = camera.hexToScreen(tile.coord, width, height);
        if (showDetail || tile.terrain === 'mountain') {
          drawTerrainDetail(ctx, tile.terrain, pos.x, pos.y, hexRadius, tile.coord.q * 7 + tile.coord.r * 13);
        }
        if (showGrid) {
          drawHexPath(ctx, pos.x, pos.y, hexRadius);
          ctx.strokeStyle = 'rgba(30, 41, 59, 0.11)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      }
    }
    // Kara üzerine ince 19. yy parşömen kağıt dokusu giydir
    if (parchmentPattern) {
      // Doku dünyaya sabitlenir, yoksa katman her yenilendiğinde yerinden oynar
      ctx.translate((width / 2 - camera.x * camera.zoom) % 192, (height / 2 - camera.y * camera.zoom) % 192);
      ctx.fillStyle = parchmentPattern;
      ctx.fillRect(-192, -192, width + 384, height + 384);
    }
    ctx.restore();

    // Maske DIŞINDA: deniz hex ızgarası
    for (let row = bounds.rowMin; showGrid && row <= bounds.rowMax; row++) {
      for (let col = bounds.colMin; col <= bounds.colMax; col++) {
        const tile = state.tiles[hexKey(offsetToAxial(col, row))];
        if (tile?.terrain !== 'water') continue;
        const pos = camera.hexToScreen(tile.coord, width, height);
        drawHexPath(ctx, pos.x, pos.y, hexRadius);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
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

      }
    }
  }

  // 2) Yuvarlaklaştırılmış Kıyı Şeridi (yalnızca atlas yoksa), Kenar Nehirleri & 6gen Ülke Sınırları
  drawSmoothBordersAndCoasts(ctx, state, camera, width, height, hexRadius, bounds, sel.tileOwnerOverrides, Boolean(atlasOv));

  // 2.05) Gerçek Natural Earth 1:50m vektör kıyı çizgileri, nehirler ve deniz isimleri
  drawNaturalEarthOverlay(ctx, state, camera, width, height);

  // 2a) Harita üstü kartografik ülke isimleri (şehir merkezlerinden hızlı hesap)
  drawNationWatermarks(ctx, state, camera, width, height);
}

interface GroundLayer {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  zoom: number;
  width: number;
  height: number;
  viewW: number;
  viewH: number;
  ratio: number;
  sig: string;
  owners: (string | null)[];
  provinces: (string | null | undefined)[];
}

/** Zemin her karede baştan çizilmez: ekrandan büyük bir katmana bir kez çizilir, harita kayınca katman kaydırılır. */
let ground: GroundLayer | null = null;
const GROUND_MARGIN = 0.25;
let landOf: GameState['tiles'] | null = null;
let landTiles: Array<[string, GameState['tiles'][string]]> = [];

/** Ekrandaki zemin geçici olarak ölçeklenmiş: yakınlaştırma durunca bir kare daha çizilmeli */
export function groundIsScaled(camera: Camera): boolean {
  return ground !== null && ground.zoom !== camera.zoom;
}

function groundSignature(state: GameState, sel: RenderSelection): string {
  const me = state.playerNationId;
  const relations = state.turnOrder.map((n) => `${areAtWar(state, me, n) ? 'w' : ''}${getRelation(state, me, n)?.atWar ? 'W' : ''}${getRelation(state, me, n)?.tradePact ? 't' : ''}`);
  const cities = Object.values(state.cities).map((c) => `${c.nationId}${c.isCapital ? '*' : ''}`);
  const fonts = typeof document !== 'undefined' && document.fonts ? document.fonts.status : '';
  return `${state.cols}x${state.rows}|${me}|${sel.showHexGrid !== false}|${fonts}|${relations}|${cities}`;
}

function drawGround(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  camera: Camera,
  sel: RenderSelection
): void {
  noteZoom(camera.zoom);
  if (landOf !== state.tiles) {
    landOf = state.tiles;
    landTiles = Object.entries(state.tiles).filter(([, t]) => t.terrain !== 'water');
  }
  const ratio = ctx.getTransform().a || 1;
  const sig = groundSignature(state, sel);
  const scale = ground ? camera.zoom / ground.zoom : 1;
  const place = (g: GroundLayer): { x: number; y: number; w: number; h: number } => ({
    x: (g.x - camera.x) * camera.zoom + width / 2 - (g.width * scale) / 2,
    y: (g.y - camera.y) * camera.zoom + height / 2 - (g.height * scale) / 2,
    w: g.width * scale,
    h: g.height * scale,
  });
  let fresh = ground !== null && ground.viewW === width && ground.viewH === height && ground.ratio === ratio && ground.sig === sig &&
    ground.owners.length === landTiles.length && (scale === 1 || isZooming());
  if (fresh) {
    const at = place(ground!);
    fresh = at.x <= 0 && at.y <= 0 && at.x + at.w >= width && at.y + at.h >= height;
  }
  for (let i = 0; fresh && i < landTiles.length; i++) {
    const [key, tile] = landTiles[i];
    fresh = ground!.owners[i] === effectiveOwner(key, tile.ownerNationId, sel.tileOwnerOverrides) && ground!.provinces[i] === tile.provinceCityId;
  }

  if (!fresh) {
    const w = width + 2 * Math.round(width * GROUND_MARGIN);
    const h = height + 2 * Math.round(height * GROUND_MARGIN);
    const canvas = ground?.canvas ?? document.createElement('canvas');
    const pw = Math.round(w * ratio);
    const ph = Math.round(h * ratio);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const g = canvas.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    const view = new Camera();
    view.x = camera.x;
    view.y = camera.y;
    view.zoom = camera.zoom;
    paintGround(g, w, h, state, view, sel);
    ground = {
      canvas, x: camera.x, y: camera.y, zoom: camera.zoom, width: w, height: h, viewW: width, viewH: height, ratio, sig,
      owners: landTiles.map(([key, t]) => effectiveOwner(key, t.ownerNationId, sel.tileOwnerOverrides)),
      provinces: landTiles.map(([, t]) => t.provinceCityId),
    };
    ctx.drawImage(canvas, -(w - width) / 2, -(h - height) / 2, w, h);
    return;
  }
  const at = place(ground!);
  // Tam piksele oturtulmazsa kayan harita bulanıklaşır
  const snap = (v: number): number => (scale === 1 ? Math.round(v * ratio) / ratio : v);
  ctx.drawImage(ground!.canvas, snap(at.x), snap(at.y), at.w, at.h);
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
  drawGround(ctx, width, height, state, camera, sel);

  const visibleForts: {tile:GameState['tiles'][string];pos:{x:number;y:number}}[]=[];
  for (const [, tile] of landTiles) {
    if (!tile.redoubt) continue;
    const pos = camera.hexToScreen(tile.coord, width, height);
    if (pos.x > -120 && pos.x < width + 120 && pos.y > -80 && pos.y < height + 80) visibleForts.push({ tile, pos });
  }

  const atlasOv = getAtlasOverlay(state, camera.hexSize);
  const mapW = state.cols * camera.hexSize * Math.sqrt(3);
  const mapH = state.rows * camera.hexSize * 1.5;

  // Farenin üstünde durduğu şehrin eyaleti, kıyıdan taşmadan
  const provinceId = sel.hoveredHex && state.tiles[hexKey(sel.hoveredHex)]?.cityId;
  if (provinceId) {
    ctx.save();
    if (atlasOv) {
      ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.clip(atlasOv.coastPath);
      ctx.scale(1 / camera.zoom, 1 / camera.zoom);
      ctx.translate(-(width / 2 - camera.x * camera.zoom), -(height / 2 - camera.y * camera.zoom));
    }
    ctx.fillStyle = 'rgba(255,204,71,.22)';
    for (const key of getCityProvinceTileKeys(state, provinceId)) {
      const tile = state.tiles[key];
      if (!tile || (atlasOv && tile.terrain === 'water')) continue;
      const pos = camera.hexToScreen(tile.coord, width, height);
      drawHexPath(ctx, pos.x, pos.y, hexRadius);
      ctx.fill();
    }
    ctx.restore();
  }

  // Hareket menzili
  const seaReachable: Array<{ x: number; y: number }> = [];
  for (const key of sel.reachableHexes.keys()) {
    const tile = state.tiles[key];
    if (!tile) continue;
    const pos = camera.hexToScreen(tile.coord, width, height);
    if (pos.x < -hexRadius || pos.x > width + hexRadius || pos.y < -hexRadius || pos.y > height + hexRadius) continue;
    if (atlasOv && tile.terrain === 'water') {
      seaReachable.push(pos);
      continue;
    }
    drawHexPath(ctx, pos.x, pos.y, hexRadius * 0.9);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pos.x, pos.y, Math.max(2.6, 3.6 * camera.zoom), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
    ctx.fill();
  }
  // Deniz hareket vurgularını yalnızca deniz alanına kırp (karaların üstüne beyazımsı taşma olmaz!)
  if (atlasOv && seaReachable.length > 0) {
    ctx.save();
    const seaOnly = new Path2D();
    seaOnly.rect(-camera.hexSize * 8, -camera.hexSize * 8, mapW + camera.hexSize * 16, mapH + camera.hexSize * 16);
    seaOnly.addPath(atlasOv.coastPath);
    ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.clip(seaOnly, 'evenodd');
    ctx.scale(1 / camera.zoom, 1 / camera.zoom);
    ctx.translate(-(width / 2 - camera.x * camera.zoom), -(height / 2 - camera.y * camera.zoom));

    for (const pos of seaReachable) {
      drawHexPath(ctx, pos.x, pos.y, hexRadius * 0.9);
      ctx.fillStyle = 'rgba(14, 116, 168, 0.30)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 1.7;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, Math.max(2.5, 3.4 * camera.zoom), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
      ctx.fill();
    }
    ctx.restore();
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
        const isBattery = tile.redoubt.kind === 'coastal_battery';
        ctx.save();
        ctx.fillStyle = isBattery ? '#122638' : '#241c12';
        ctx.strokeStyle = isBattery ? '#7ec8ff' : '#ffdb8a';
        ctx.lineWidth = 2;
        drawHexPath(ctx,pos.x,pos.y,hexRadius*.69);ctx.fill();ctx.stroke();
        ctx.font='bold '+Math.max(9,hexRadius*.52)+'px Georgia';ctx.textAlign='center';
        ctx.fillStyle = isBattery ? '#9ad8ff' : '#ffdb8a';
        ctx.fillText(isBattery ? '⚓' : '♜',pos.x,pos.y+hexRadius*.15);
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
  const nowAnimMs = (sel.animSpeed ?? 1) === 0 ? 0 : performance.now();
  const shakeOffset = sel.screenShake ?? 0;
  if (shakeOffset !== 0) {
    ctx.save();
    ctx.translate(shakeOffset, shakeOffset * 0.45);
  }

  // 6c) Gemi su izi artık doğrudan drawArticulatedShip içinde rota yönüne göre çizilir (çift köpük çizilmez)

  const hitByUnit = new Map<string, { flash: number; shakeX: number }>();
  if (sel.hitEffects && sel.hitEffects.length > 0) {
    for (const h of sel.hitEffects) {
      const el = nowAnimMs - h.createdAt;
      if (el < 0 || el > h.durationMs) continue;
      const p = el / h.durationMs;
      hitByUnit.set(h.unitId, {
        flash: Math.max(0, 1 - p * 1.4),
        shakeX: Math.sin(p * Math.PI * 6) * (1 - p) * 4.2,
      });
    }
  }
  const atkByUnit = new Map<string, { progress: number; facing: 1 | -1 }>();
  if (sel.attackEffects && sel.attackEffects.length > 0) {
    for (const a of sel.attackEffects) {
      const el = nowAnimMs - a.createdAt;
      if (el < 0 || el > a.durationMs) continue;
      atkByUnit.set(a.unitId, { progress: el / a.durationMs, facing: a.facing });
    }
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

    // Ekran dışı birlikleri çizme (viewport culling -> zoom'da %75+ hız artışı!)
    if (pos.x < -80 || pos.x > width + 80 || pos.y < -80 || pos.y > height + 80) continue;

    const hitInfo = hitByUnit.get(unit.id);
    const atkInfo = atkByUnit.get(unit.id);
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
      motion?.bob ?? 0,
      state,
      {
        nowMs: nowAnimMs,
        tilt: motion?.tilt,
        hitFlash: hitInfo?.flash ?? 0,
        shakeX: hitInfo?.shakeX ?? 0,
        isMarching: motion?.isMarching,
        marchPhase: motion?.marchPhase,
        travelPx: motion?.travelPx !== undefined ? motion.travelPx * camera.zoom : undefined,
        stride: motion?.stride,
        weight: motion?.weight,
        dirX: motion?.dirX,
        dirY: motion?.dirY,
        chargeTurn: motion?.chargeTurn,
        attackProgress: motion?.attackProgress ?? atkInfo?.progress,
        attackFacing: motion?.attackFacing ?? atkInfo?.facing,
        statusOffsetX: motion?.statusOffsetX,
        visualHp: sel.visualHpOverrides?.get(unit.id),
      }
    );
  }

  // 7a) Şehir adları: şehrin içindeki ordu adı örtmesin
  for (const city of Object.values(state.cities)) {
    drawCityName(ctx, state, city, camera, width, height, sel.selectedCityId === city.id);
  }

  // 7b) Hedef darbe halkası ve karşı saldırı etiketi (namlu alevi/duman ve kılıç parıltısı model içinde çizilir; uçan mermi/gülle YOK!)
  if (sel.strikeOverlay) {
    const a = sel.strikeOverlay;
    const z = camera.zoom;
    const tp = camera.worldToScreen(a.targetX, a.targetY, width, height);
    const ap = camera.worldToScreen(a.attackerX, a.attackerY, width, height);

    if (a.j > 0 && a.j < 0.26 && !a.sword) {
      ctx.save();
      ctx.globalAlpha = 1 - a.j / 0.26;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y - 14 * z, (5 + 42 * a.j) * z, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 182, 55, 0.65)';
      ctx.fill();
      ctx.lineWidth = 2 * z;
      ctx.strokeStyle = '#ffefbf';
      ctx.stroke();
      ctx.restore();
    }

    if (a.reply) {
      ctx.save();
      ctx.font = `800 ${Math.max(10, 12 * z)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe3a0';
      ctx.strokeStyle = 'rgba(8, 12, 22, 0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText('Karşı saldırı', ap.x, ap.y - 44 * z);
      ctx.fillText('Karşı saldırı', ap.x, ap.y - 44 * z);
      ctx.restore();
    }
  }

  // 7c) Yerel savaş partikülleri (duman, toz, kıvılcım, taş, su sıçraması/köpük)
  if (sel.combatParticles && sel.combatParticles.length > 0 && nowAnimMs > 0) {
    const spd = Math.max(1, sel.animSpeed ?? 1);
    const z = camera.zoom;
    ctx.save();
    for (const p of sel.combatParticles) {
      const tSec = ((nowAnimMs - p.birth) * spd) / 1000;
      const r = tSec / p.life;
      if (r < 0 || r > 1) continue;
      const isSmoke = p.kind === 'smoke';
      const isDust = p.kind === 'dust';
      const isSpark = p.kind === 'spark';
      const isFoam = p.kind === 'foam' || p.kind === 'spray';
      const wx = p.x + p.vx * tSec + (isSmoke ? 10 * r * r : 0);
      const wy = p.y + p.vy * tSec + (isSmoke || isDust ? 0 : isFoam ? 120 : 165) * tSec * tSec;
      const sp = camera.worldToScreen(wx, wy, width, height);
      ctx.globalAlpha = (1 - r) * (isSmoke ? 0.64 : isDust ? 0.32 : 1);
      if (isSmoke || isDust) {
        const rad = p.size * (5 + 18 * r) * z;
        const grad = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, rad);
        grad.addColorStop(0, isSmoke ? '#eee9db' : '#f4d699');
        grad.addColorStop(0.55, isSmoke ? 'rgba(211,207,195,0.7)' : 'rgba(220,196,150,0.45)');
        grad.addColorStop(1, 'rgba(165,161,153,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (isFoam) {
        ctx.fillStyle = '#d7ffff';
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, 2.2 * p.size * z, 1.0 * p.size * z, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (isSpark) {
        ctx.strokeStyle = '#ffed9a';
        ctx.lineWidth = 1.8 * p.size * z;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - p.vx * 0.042 * z, sp.y - p.vy * 0.042 * z);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#70391a';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 2.3 * p.size * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  if (shakeOffset !== 0) {
    ctx.restore();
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

      // İç yumuşak gölge/bant (savaştığımız ülkenin sınırı hafif kırmızı parıltılı!)
      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = isWarEnemy ? 'rgba(239, 68, 68, 0.38)' : hexToRgba(nation.color, 0.24);
      ctx.lineWidth = Math.max(4, (isWarEnemy ? 8.5 : 7.2) * camera.zoom);
      ctx.stroke();

      traceSmoothPath(ctx, smooth, chain.closed);
      ctx.strokeStyle = isWarEnemy ? '#dc2626' : hexToRgba(nation.color, 0.85);
      ctx.lineWidth = Math.max(1.8, (isWarEnemy ? 2.8 : 2.3) * camera.zoom);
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
  height: number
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

    const fontSize = Math.max(13, Math.min(34, 24 * Math.max(0.55, camera.zoom)));
    ctx.font = `700 ${fontSize}px "Palatino Linotype", Georgia, serif`;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillText(nation.name.toUpperCase(), cx + 1, cy + 1);
    ctx.fillStyle = hexToRgba(nation.color, 0.45);
    ctx.fillText(nation.name.toUpperCase(), cx, cy);

    if (nationId !== state.playerNationId) {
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
  const blockaded = city.isPort && isPortBlockaded(state, city);
  const maxFort = computeCityFortMaxHp(state, city);
  const mine = city.nationId === state.playerNationId;
  const region = cityRegion(city);
  const sig = `${JSON.stringify(city)}|${isSelected}|${hasUnitOnCity}|${blockaded}|${maxFort}|${mine}|${getMapSprite(region) !== null}`;
  ctx.save();
  ctx.translate(pos.x, pos.y);
  drawCached(ctx, `şehir:${city.id}`, sig, camera.zoom, CITY_BOX, (g) =>
    paintCity(g, city, r, camera.zoom, region, isSelected, hasUnitOnCity, blockaded, maxFort, mine));
  ctx.restore();
}

/** Şehir modeli, bayrağı ve adı bu kutudan taşmaz */
const CITY_BOX = { left: 115, right: 115, top: 85, bottom: 55 };

function paintCity(
  ctx: CanvasRenderingContext2D,
  city: City,
  r: number,
  zoom: number,
  region: ReturnType<typeof cityRegion>,
  isSelected: boolean,
  hasUnitOnCity: boolean,
  blockaded: boolean,
  maxF: number,
  mine: boolean
): void {
  const pos = { x: 0, y: 0 };
  const nation = NATIONS[city.nationId];
  const cx = hasUnitOnCity ? pos.x - r * 0.28 : pos.x;
  const cy = hasUnitOnCity ? pos.y - r * 0.18 : pos.y;
  const h = r * 0.54;

  ctx.save();

  const cityLevel = Math.max(1, Math.min(7, Math.round(city.level || 1)));
  drawCityModel(region, ctx, pos.x, pos.y, r, cityLevel, hasUnitOnCity);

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

  // Gerçekçi 1806 ulus bayrağı (şehrin sol-üst burcunda)
  const flagW = Math.max(10, 14 * zoom);
  const flagH = Math.max(6.5, 9 * zoom);
  const flagX = cx - r * 0.44;
  const flagY = cy - r * 0.64;
  drawNationalFlag(ctx, city.nationId, nation?.color ?? '#475569', flagX, flagY, flagW, flagH, true);

  if (city.isCapital) {
    ctx.fillStyle = '#facc15';
    ctx.font = `bold ${Math.max(10, 12.5 * zoom)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.strokeText('★', flagX + flagW * 0.5, flagY - 3 * zoom);
    ctx.fillText('★', flagX + flagW * 0.5, flagY - 3 * zoom);
  }
  if (city.isPort) {
    ctx.fillStyle = blockaded ? '#ef4444' : '#38bdf8';
    ctx.font = `bold ${Math.max(9.5, 11.5 * zoom)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(10, 18, 28, 0.9)';
    ctx.lineWidth = 2.2;
    const portTxt = blockaded ? '⛔' : `⚓${city.shipyardLevel ? city.shipyardLevel : ''}`;
    ctx.strokeText(portTxt, cx + r * 0.52, cy - r * 0.36);
    ctx.fillText(portTxt, cx + r * 0.52, cy - r * 0.36);
  }

  // Şehir sur / savunma dayanıklılık mini çubuğu (düşman şehirlerde veya hasarlı dost şehirlerde görünür)
  {
    const curF = city.fortHp ?? maxF;
    const showWall = maxF > 0 && (curF < maxF || (!mine && curF > 0));
    if (showWall) {
      const fw = 26 * zoom;
      const fy = cy - r * 0.68;
      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.fillRect(cx - fw / 2 - 1, fy - 1, fw + 2, 4.2 * zoom + 2);
      ctx.fillStyle = curF === 0 ? '#ef4444' : curF < maxF * 0.5 ? '#f97316' : '#eab308';
      ctx.fillRect(cx - fw / 2, fy, fw * (curF / maxF), 4.2 * zoom);
    }
  }

  ctx.restore();
}

/** Şehrin adı, üstündeki ordunun altında kalmasın diye birliklerden sonra çizilir */
function drawCityName(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  city: City,
  camera: Camera,
  width: number,
  height: number,
  isSelected: boolean
): void {
  const zoom = camera.zoom;
  if (!(zoom >= 0.42 || city.isCapital || isSelected)) return;
  const pos = camera.hexToScreen(city.coord, width, height);
  const r = camera.hexSize * zoom;
  if (pos.x < -r * 3 || pos.x > width + r * 3 || pos.y < -r * 3 || pos.y > height + r * 3) return;
  const hasUnit = Boolean(getUnitAt(state, city.coord));
  const sig = [city.name, city.level, city.occupationTurns, city.isCapital, city.satisfaction < 30, city.buildings.includes('star_fort'), zoom >= 0.56, hasUnit].join('|');
  ctx.save();
  ctx.translate(pos.x, pos.y + r * (hasUnit ? 0.98 : 0.72));
  drawCached(ctx, `ad:${city.id}`, sig, zoom, NAME_BOX, (g) => paintCityName(g, city, zoom, hasUnit));
  ctx.restore();
}

const NAME_BOX = { left: 115, right: 115, top: 26, bottom: 14 };

/** Temiz siyah konturlu büyük harf şehir ismi + Roma rakamı seviye (I..VII) */
function paintCityName(ctx: CanvasRenderingContext2D, city: City, zoom: number, hasUnit: boolean): void {
  ctx.save();
  {
    const tier = Math.max(1, Math.min(7, Math.round(city.level || 1)));
    const roman = (['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const)[tier - 1];
    const occLabel = city.occupationTurns > 0 ? ` (${city.occupationTurns}t)` : '';
    const fortIcon = city.buildings.includes('star_fort') ? '🛡 ' : '';
    const riotIcon = city.satisfaction < 30 ? ' 🔥' : '';
    const label = `${hasUnit && zoom >= 0.56 ? `${roman} ` : ''}${fortIcon}${city.name.toUpperCase()}${occLabel}${riotIcon}`;
    const fontSize = Math.max(9.5, Math.min(14.5, (city.isCapital ? 12 : 10.5) * zoom));

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    // Ordu varken rakam ordunun can çubuğuna denk gelir, adın başına yazılır
    if (zoom >= 0.56 && !hasUnit) {
      ctx.font = `700 ${Math.max(8, 9 * zoom)}px Georgia, serif`;
      ctx.lineWidth = Math.max(2.2, 2.8 * zoom);
      ctx.strokeStyle = 'rgba(12, 18, 26, 0.92)';
      ctx.strokeText(roman, 0, -fontSize * 0.85);
      ctx.fillStyle = city.isCapital ? '#fde047' : '#e2e8f0';
      ctx.fillText(roman, 0, -fontSize * 0.85);
    }

    ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.lineWidth = Math.max(2.8, 3.6 * zoom);
    ctx.strokeStyle = 'rgba(10, 16, 24, 0.94)';
    ctx.strokeText(label, 0, 0);
    ctx.fillStyle = city.isCapital ? '#fff6cc' : '#ffffff';
    ctx.fillText(label, 0, 0);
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

function drawTerrainDetail(
  ctx: CanvasRenderingContext2D,
  terrain: TerrainType,
  cx: number,
  cy: number,
  r: number,
  seed: number
): void {
  ctx.save();
  // Deterministik küçük varyasyon (bitişik kareler aynı damga gibi durmasın)
  let s = ((seed * 2654435761) ^ 0x5f3759df) >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  /**
   * Resimlerdeki gibi zeminden doğrudan yükselen, dış çizgisiz (outline-free),
   * tabanı harita rengiyle kusursuz kaynaşan 3B fasetli piramit dağ/tepe çizicisi.
   */
  const drawSculptedPeak = (
    px: number,
    py: number,
    w: number,
    h: number,
    litAlpha: number,
    shadeAlpha: number,
    shadowAlpha: number
  ) => {
    const topY = py - h;
    const baseY = py + h * 0.24;
    const ridgeX = px + w * 0.04;

    // 1) Sağ-alta yumuşak yere düşen gölge
    const castGrad = ctx.createLinearGradient(px, topY + h * 0.25, px + w * 1.45, baseY + h * 0.14);
    castGrad.addColorStop(0, `rgba(28, 24, 18, ${shadowAlpha})`);
    castGrad.addColorStop(0.75, `rgba(28, 24, 18, ${shadowAlpha * 0.35})`);
    castGrad.addColorStop(1, 'rgba(28, 24, 18, 0)');
    ctx.fillStyle = castGrad;
    ctx.beginPath();
    ctx.moveTo(px, topY + h * 0.18);
    ctx.lineTo(px + w * 1.42, baseY + h * 0.10);
    ctx.lineTo(ridgeX, baseY + h * 0.14);
    ctx.closePath();
    ctx.fill();

    // 2) Sol aydınlık yamaç (zirveden tabana harita rengine eriyen yumuşak ışık gradyanı)
    const litGrad = ctx.createLinearGradient(px - w * 0.15, topY, px - w * 0.85, baseY);
    litGrad.addColorStop(0, `rgba(255, 252, 242, ${litAlpha})`);
    litGrad.addColorStop(0.55, `rgba(246, 240, 224, ${litAlpha * 0.45})`);
    litGrad.addColorStop(1, 'rgba(246, 240, 224, 0)');
    ctx.fillStyle = litGrad;
    ctx.beginPath();
    ctx.moveTo(px, topY);
    ctx.lineTo(px - w, baseY);
    ctx.lineTo(ridgeX, baseY + h * 0.14);
    ctx.closePath();
    ctx.fill();

    // 3) Sağ gölgeli yamaç (keskin merkez sırttan sağ tabana eriyen derin 3B gölge)
    const shdGrad = ctx.createLinearGradient(px, topY, px + w * 0.92, baseY);
    shdGrad.addColorStop(0, `rgba(38, 34, 26, ${shadeAlpha})`);
    shdGrad.addColorStop(0.62, `rgba(48, 42, 32, ${shadeAlpha * 0.58})`);
    shdGrad.addColorStop(1, 'rgba(48, 42, 32, 0)');
    ctx.fillStyle = shdGrad;
    ctx.beginPath();
    ctx.moveTo(px, topY);
    ctx.lineTo(ridgeX, baseY + h * 0.14);
    ctx.lineTo(px + w, baseY);
    ctx.closePath();
    ctx.fill();

    // 4) Zirve sırtı boyunca çok ince parlak ışık çizgisi (heykelimsi keskinlik)
    const crestGrad = ctx.createLinearGradient(px, topY, ridgeX, baseY);
    crestGrad.addColorStop(0, `rgba(255, 254, 248, ${Math.min(0.82, litAlpha * 1.1)})`);
    crestGrad.addColorStop(0.45, `rgba(255, 252, 240, ${litAlpha * 0.25})`);
    crestGrad.addColorStop(1, 'rgba(255, 252, 240, 0)');
    ctx.strokeStyle = crestGrad;
    ctx.lineWidth = Math.max(1.0, r * 0.032);
    ctx.beginPath();
    ctx.moveTo(px, topY);
    ctx.lineTo(ridgeX, baseY + h * 0.10);
    ctx.stroke();
  };

  if (terrain === 'forest') {
    // EW6 tarzı dış çizgisiz, sağa gölge düşüren temiz 2.5B ağaç öbekleri
    const trees = [
      { dx: -0.26, dy: -0.20, sc: 0.22 },
      { dx: 0.18, dy: -0.18, sc: 0.21 },
      { dx: -0.34, dy: 0.06, sc: 0.23 },
      { dx: 0.02, dy: -0.02, sc: 0.26 },
      { dx: 0.30, dy: 0.08, sc: 0.22 },
      { dx: -0.12, dy: 0.22, sc: 0.24 },
      { dx: 0.16, dy: 0.24, sc: 0.20 },
    ];

    for (const t of trees) {
      const tx = cx + (t.dx + (rnd() - 0.5) * 0.08) * r;
      const ty = cy + (t.dy + (rnd() - 0.5) * 0.06) * r;
      const sz = r * t.sc * (0.9 + rnd() * 0.2);

      // Sağ-alta düşen yumuşak ağaç gölgesi
      ctx.fillStyle = 'rgba(24, 38, 22, 0.26)';
      ctx.beginPath();
      ctx.ellipse(tx + sz * 0.38, ty + sz * 0.58, sz * 0.62, sz * 0.24, 0.15, 0, Math.PI * 2);
      ctx.fill();

      // Koyu çam konisi (dış çizgisiz, yumuşak yuvarlatılmış taban)
      const treeGrad = ctx.createLinearGradient(tx - sz * 0.5, ty - sz, tx + sz * 0.5, ty + sz * 0.5);
      treeGrad.addColorStop(0, '#6a9652');
      treeGrad.addColorStop(0.48, '#3f6d3d');
      treeGrad.addColorStop(1, '#264628');
      ctx.fillStyle = treeGrad;
      ctx.beginPath();
      ctx.moveTo(tx, ty - sz * 1.15);
      ctx.quadraticCurveTo(tx - sz * 0.58, ty + sz * 0.15, tx - sz * 0.46, ty + sz * 0.55);
      ctx.quadraticCurveTo(tx, ty + sz * 0.72, tx + sz * 0.46, ty + sz * 0.55);
      ctx.quadraticCurveTo(tx + sz * 0.58, ty + sz * 0.15, tx, ty - sz * 1.15);
      ctx.closePath();
      ctx.fill();
    }
  } else if (terrain === 'hill') {
    // Zeminden yumuşakça yükselen, daha alçak 3B kabartma tepeler (resimlerdeki gibi)
    const jx = (rnd() - 0.5) * 0.08;
    const jy = (rnd() - 0.5) * 0.06;
    drawSculptedPeak(cx + (-0.28 + jx) * r, cy + (0.04 + jy) * r, r * 0.44, r * 0.34, 0.42, 0.32, 0.16);
    drawSculptedPeak(cx + (0.28 + jx) * r, cy + (0.10 + jy) * r, r * 0.40, r * 0.30, 0.40, 0.30, 0.15);
    drawSculptedPeak(cx + (0.02 + jx) * r, cy + (0.24 + jy) * r, r * 0.48, r * 0.36, 0.44, 0.34, 0.17);
  } else if (terrain === 'mountain') {
    // Resimlerdeki gibi iri, birbirine geçen, zeminden oyulmuş 3B piramidal sıradağlar!
    const jx = (rnd() - 0.5) * 0.07;
    const jy = (rnd() - 0.5) * 0.05;
    // Arka/yan zirveler (komşu dağ kareleriyle kesintisiz sıradağ oluşturur)
    drawSculptedPeak(cx + (-0.42 + jx) * r, cy + (-0.06 + jy) * r, r * 0.58, r * 0.62, 0.66, 0.54, 0.24);
    drawSculptedPeak(cx + (0.42 + jx) * r, cy + (-0.02 + jy) * r, r * 0.54, r * 0.58, 0.64, 0.52, 0.23);
    // Ana heybetli orta zirve
    drawSculptedPeak(cx + (0.0 + jx) * r, cy + (0.12 + jy) * r, r * 0.74, r * 0.86, 0.74, 0.60, 0.28);
    // Ön küçük etek zirvesi
    drawSculptedPeak(cx + (-0.24 + jx) * r, cy + (0.34 + jy) * r, r * 0.44, r * 0.44, 0.58, 0.46, 0.20);
  } else if (terrain === 'water' && Math.abs(seed) % 2 === 0) {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.16)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.26, cy);
    ctx.quadraticCurveTo(cx, cy - r * 0.1, cx + r * 0.26, cy);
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
