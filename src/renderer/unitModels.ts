import { Unit } from '../core/types.js';
import { UNIT_TYPES } from '../data/units.js';
import { NATIONS } from '../data/nations.js';

export interface ArticulatedPalette {
  nation?: string;
  coat: string;
  coatDark: string;
  trim: string;
  pants: string;
  plume: string;
  hat: string;
  hatStyle: 'shako' | 'fez' | 'bicorne' | 'bearskin' | 'helm' | 'pickelhaube' | 'mitre' | 'tricorn' | 'bersaglieri' | 'papakha' | 'peasant';
  flag: string;
}

export interface UnitPoseState {
  chargeTurn?: number;
  phase: 'idle' | 'march' | 'attack';
  /** attack: 0..1 progress; march/idle: continuous radian time */
  t: number;
  nowMs: number;
  seed: number;
  facing: 1 | -1;
  /** Kat edilen dünya mesafesi (piksel) — tekerlek dönüşü (mesafe/yarıçap) ve ayak adımı için */
  travelPx?: number;
  /** Rota boyunca kesintisiz adım sayısı (sıfırlanmaz) */
  stride?: number;
  /** Başlangıç ve bitiş yumuşatma ağırlığı (0..1) */
  weight?: number;
  /** Hareket yönü birim vektörü */
  dirX?: number;
  dirY?: number;
}

export function getNationArticulatedPalette(unit: Unit, isFriendly: boolean): ArticulatedPalette {
  const nation = NATIONS[unit.nationId];
  const flag = nation?.color ?? (isFriendly ? '#2563eb' : '#dc2626');
  const presets: Record<string, Omit<ArticulatedPalette, 'flag'>> = {
    ottoman: {
      coat: '#007565',
      coatDark: '#0c351c',
      trim: '#eab308',
      pants: '#e7dfd0',
      plume: '#facc15',
      hat: '#de2029',
      hatStyle: 'fez',
    },
    france: {
      coat: '#1d4ed8',
      coatDark: '#1e3a8a',
      trim: '#f8fafc',
      pants: '#f1f5f9',
      plume: '#ef4444',
      hat: '#111827',
      hatStyle: 'shako',
    },
    britain: {
      coat: '#de2029',
      coatDark: '#7f1d1d',
      trim: '#fef3c7',
      pants: '#f8fafc',
      plume: '#f8fafc',
      hat: '#18181b',
      hatStyle: 'bearskin',
    },
    prussia: {
      coat: '#1e3a5f',
      coatDark: '#0f1f36',
      trim: '#e2e8f0',
      pants: '#cbd5e1',
      plume: '#f8fafc',
      hat: '#0f172a',
      hatStyle: 'shako',
    },
    austria: {
      coat: '#e7e2d5',
      coatDark: '#c5beb0',
      trim: '#ca8a04',
      pants: '#334155',
      plume: '#facc15',
      hat: '#1e293b',
      hatStyle: 'helm',
    },
    russia: {
      coat: '#115e59',
      coatDark: '#0a3d3a',
      trim: '#ef4444',
      pants: '#e2e8f0',
      plume: '#facc15',
      hat: '#111827',
      hatStyle: 'shako',
    },
    spain: {
      coat: '#f1e8d6',
      coatDark: '#d4c5a9',
      trim: '#dc2626',
      pants: '#1e3a5f',
      plume: '#dc2626',
      hat: '#1e293b',
      hatStyle: 'bicorne',
    },
    sweden: {
      coat: '#1d4ed8',
      coatDark: '#172554',
      trim: '#facc15',
      pants: '#fef08a',
      plume: '#facc15',
      hat: '#0f172a',
      hatStyle: 'shako',
    },
    italy: {
      coat: '#15803d',
      coatDark: '#007565',
      trim: '#f8fafc',
      pants: '#f1f5f9',
      plume: '#ef4444',
      hat: '#111827',
      hatStyle: 'shako',
    },
    rhine: {
      coat: '#2563eb',
      coatDark: '#1e40af',
      trim: '#facc15',
      pants: '#f1f5f9',
      plume: '#facc15',
      hat: '#111827',
      hatStyle: 'helm',
    },
    serbia: {
      coat: '#334155',
      coatDark: '#1e293b',
      trim: '#dc2626',
      pants: '#cbd5e1',
      plume: '#ef4444',
      hat: '#7f1d1d',
      hatStyle: 'fez',
    },
  };
  const p = presets[unit.nationId] ?? {
    coat: flag,
    coatDark: '#1e293b',
    trim: '#f8fafc',
    pants: '#e2e8f0',
    plume: nation?.accentColor ?? '#facc15',
    hat: '#111827',
    hatStyle: 'shako' as const,
  };
  const pal: ArticulatedPalette = { ...p, flag, nation: unit.nationId };

  // Birlik türüne & ulusal elite göre özel tarihî üniforma / başlık dokunuşları
  const tid = unit.typeId;
  if (tid === 'militia' || tid === 'homeland_militia') {
    pal.coat = '#6e5c49';
    pal.coatDark = '#4e4134';
    pal.trim = '#a89a86';
    pal.pants = '#524940';
    pal.hat = '#4a3d31';
    pal.hatStyle = 'peasant';
  } else if (tid === 'fr_old_guard') {
    pal.hat = '#111827';
    pal.hatStyle = 'bearskin';
    pal.plume = '#ef4444';
    pal.trim = '#facc15';
  } else if (tid === 'pr_prussian_guard') {
    pal.hat = '#111827';
    pal.hatStyle = 'pickelhaube';
    pal.trim = '#facc15';
  } else if (tid === 'ot_hassa_infantry') {
    pal.coat = '#991b1b';
    pal.coatDark = '#7f1d1d';
    pal.trim = '#facc15';
    pal.hat = '#dc2626';
    pal.hatStyle = 'fez';
  } else if (tid === 'ru_imperial_grenadiers') {
    pal.hat = '#d97706';
    pal.hatStyle = 'mitre';
    pal.trim = '#facc15';
  } else if (tid === 'sw_carolean_guard') {
    pal.hat = '#0f172a';
    pal.hatStyle = 'tricorn';
    pal.trim = '#facc15';
  } else if (tid === 'it_bersaglieri') {
    pal.coat = '#007565';
    pal.hat = '#111827';
    pal.hatStyle = 'bersaglieri';
    pal.plume = '#18181b';
  } else if (tid === 'ru_cossack_cavalry') {
    pal.coat = '#1e3a5f';
    pal.hat = '#292524';
    pal.hatStyle = 'papakha';
    pal.plume = '#ef4444';
  } else if (tid === 'au_hungarian_hussars') {
    pal.coat = '#de2029';
    pal.trim = '#facc15';
    pal.plume = '#facc15';
  } else if (tid === 'sp_tercio_guard') {
    pal.coat = '#f8fafc';
    pal.trim = '#dc2626';
    pal.hatStyle = 'bicorne';
  }
  return pal;
}

/**
 * Ana yönlendirici: Her birim sınıfını ve alt türünü kendi eklemli 2.5B tasarımı, yürüyüşü ve vuruş animasyonuyla çizer.
 */
export function drawArticulatedUnit(
  ctx: CanvasRenderingContext2D,
  unit: Unit,
  isFriendly: boolean,
  scale: number,
  pose: UnitPoseState
): void {
  const def = UNIT_TYPES[unit.typeId];
  const pal = getNationArticulatedPalette(unit, isFriendly);
  const tier = def?.tier ?? 1;
  const tid = unit.typeId;
  const isNaval = def?.unitClass === 'naval' || Boolean(unit.embarked);

  ctx.save();
  // Karakterler sağa (+1) çizilir; sola (-1) bakarken yatay aynalanır
  ctx.scale(pose.facing, 1);

  if (isNaval) {
    drawArticulatedShip(ctx, pal, scale, pose, tid, tier, Boolean(unit.embarked));
  } else if (def?.unitClass === 'cavalry') {
    const isHeavy =
      Boolean(def.isHeavy) ||
      tid.includes('heavy') ||
      tid.includes('armored') ||
      tid.includes('cuirassier') ||
      tid.includes('imperial_cav') ||
      tid === 'fr_guard_cavalry';
    const isLancer = tid === 'lancer' || tid === 'ru_cossack_cavalry';
    drawArticulatedCavalry(ctx, pal, scale, pose, isHeavy, isLancer, tier);
  } else if (def?.unitClass === 'artillery') {
    drawArticulatedArtillery(ctx, pal, scale, pose, tid, tier);
  } else if (def?.unitClass === 'skirmisher') {
    drawArticulatedSkirmisher(ctx, pal, scale, pose, tier);
  } else if (def?.unitClass === 'depot') {
    drawArticulatedDepot(ctx, pal, scale, pose, tier);
  } else {
    const isMilitia = tid === 'militia' || tid === 'homeland_militia' || tid === 'trained_militia';
    drawArticulatedInfantry(ctx, pal, scale, pose, tier, isMilitia, Boolean(def?.isElite), unit.nationId === 'ottoman');
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Yardımcı: Eklemli İnsan Askeri (2 parçalı IK bacak + karşı kol salınımı + tüfek)
// ---------------------------------------------------------------------------
function relief(c: CanvasRenderingContext2D, x: number, w: number, base: string) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, '#1a1b22');
  g.addColorStop(0.4, base);
  g.addColorStop(0.72, base);
  g.addColorStop(1, '#231e21');
  return g;
}
function detail(c: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, h = r) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, r, h, 0, 0, Math.PI * 2);
  c.fill();
}
// Sınıfın ve ülkenin temel başlığını koruyan seviye ayrıntıları.
function dressRank(ctx: CanvasRenderingContext2D, s: number, y: number, t: number, p: ArticulatedPalette, scout = false) {
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(s, s);
  if (scout) {
    ctx.fillStyle = '#273e31';
    ctx.beginPath();
    ctx.moveTo(-3, -2);
    ctx.lineTo(-4.8, -0.6);
    ctx.lineTo(3.8, -0.8);
    ctx.lineTo(2, -2);
    ctx.fill();
    ctx.fillStyle = '#667944';
    ctx.fillRect(-2.7, 2.3, 5.6, 1.25);
  }
  if (t >= 2) {
    ctx.fillStyle = t === 2 ? '#f7edce' : t === 3 ? '#7a99ad' : '#e8af47';
    ctx.beginPath();
    ctx.roundRect(-3.15, -3.65, 6.2, 1.55, 0.7);
    ctx.fill();
    detail(ctx, '#5a3419', 1.5, -2.91, 0.82);
    detail(ctx, t === 4 ? '#ffdf72' : p.plume, 1.48, -3, 0.53);
    for (const x of [-3, 3]) {
      ctx.fillStyle = t === 2 ? '#f1e6c7' : '#ffcb62';
      ctx.fillRect(x - 1.3, 3.4, 2.6, 0.94);
      if (t === 4) for (let j = 0; j < 3; j++) ctx.fillRect(x - 1.1 + j * 0.8, 4.2, 0.45, 1.55);
    }
  }
  if (t === 3) {
    ctx.fillStyle = '#1d2c37';
    ctx.fillRect(-2.9, -2.15, 7, 0.72);
    detail(ctx, '#d8e4ea', -2, -5.8, 0.94, 1.72);
  }
  if (t === 4) {
    ctx.strokeStyle = '#ae702d';
    ctx.lineWidth = 0.67;
    ctx.beginPath();
    ctx.moveTo(-0.6, -4);
    ctx.lineTo(-1.4, -8);
    ctx.stroke();
    for (let j = 0; j < 6; j++)
      detail(ctx, j % 2 ? '#fff6d4' : '#e8c989', -1 - j * 0.55, -7 - Math.sin(j * 0.6) * 1.45, 1.01, 1.43);
    detail(ctx, '#c12e24', -0.95, -5.9, 0.84);
    ctx.fillStyle = '#fde29a';
    ctx.fillRect(-2.4, -4.9, 4.9, 0.54);
  }
  ctx.restore();
}
// Yerel namlu koordinatlarında kısa alev ve yükselerek dağılan barut dumanı.
function powder(c: CanvasRenderingContext2D, x: number, y: number, size: number, flash: number, u: number, seed: number) {
  if (flash <= 0 && (u <= 0 || u >= 1)) return;
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  const alpha = c.globalAlpha;
  if (u > 0 && u < 1) {
    const push = 1 - Math.exp(-6 * u);
    for (let j = 0; j < 11; j++) {
      const angle = j * 2.4 + seed;
      const dx = push * (3 + j * 0.97) + u * 2 * Math.sin(angle * 3);
      const dy = Math.sin(angle) * (1 + u * 5) - u * u * 10 - push * 1.4;
      const radius = 0.48 + 0.22 * (j % 4) + 4.9 * u;
      c.globalAlpha = alpha * (0.32 - 0.013 * j) * (1 - u) ** 1.4;
      detail(c, j % 3 ? '#eee9dc' : '#bcbeb7', dx, dy, radius * 1.24, radius);
    }
  }
  if (flash > 0) {
    c.globalAlpha = alpha * flash;
    const g = c.createRadialGradient(1, 0, 0, 1, 0, 5);
    g.addColorStop(0, '#fffbd4');
    g.addColorStop(0.29, '#ffb544cc');
    g.addColorStop(1, '#ff861100');
    c.fillStyle = g;
    c.fillRect(-4, -5, 10, 10);
    c.fillStyle = '#fff6c2';
    c.beginPath();
    c.moveTo(0, -0.7);
    for (let j = 0; j < 9; j++) c.lineTo((j % 2 ? 2 : 4 + Math.sin(j + seed) * 1.9) * flash, (j - 4) * 0.47);
    c.lineTo(0, 0.7);
    c.fill();
  }
  c.restore();
}
const pathCache = new Map<string, Path2D>();
function cachedPath(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}
// Oyun için yorumlanmış Osmanlı piyade kıyafetleri. Yerel ölçü birimi s.
function ottomanDress(c: CanvasRenderingContext2D, s: number, y: number, t: number, lead: boolean, head: boolean, flutter: number) {
  const ink = '#201c24';
  const gold = '#efba51';
  const linen = '#fff3d5';
  c.save();
  c.translate(0, y);
  c.scale(s, s);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  function shape(d: string, fill: string | CanvasGradient, edge = ink, width = 0.32) {
    const path = cachedPath(d);
    c.fillStyle = fill;
    c.fill(path);
    if (width) {
      c.strokeStyle = edge;
      c.lineWidth = width;
      c.stroke(path);
    }
  }
  function seam(d: string, color: string, width = 0.36) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(cachedPath(d));
  }
  function dye(a: string, b: string, d: string) {
    const g = c.createLinearGradient(-4, 0, 3, 0);
    g.addColorStop(0, a);
    g.addColorStop(0.66, b);
    g.addColorStop(1, d);
    return g;
  }
  const metal = dye('#835326', '#ffe39b', '#b98034');
  if (head) {
    if (t === 1) {
      shape('M-3 -1 Q-3 -5.4 0 -5 Q2 -5 3 -1Z', '#8c3529');
      shape('M-3.4 -1 Q-4.2 -4 -1.9 -4 Q1 -3.1 3 -3 Q4 -2 3 -1.2 Q0 -1.5 -3.4 -1', dye('#90735c', '#f4dfb9', '#c49e77'));
      seam('M-3 -2 Q-1 -3 2.9 -3.1', linen, 0.59);
      shape('M-3 -1 L-3.6 2.6 -2 1.7 -1.8 -1Z', '#af7951');
    } else if (t === 2) {
      shape('M-3.2 -1.3 L-2.4 -6 Q.5 -6.8 2.4 -6 L3 -1.4Z', dye('#75192a', '#eb3531', '#a91b23'));
      seam('M-3.2 -1.6 L3 -1.6', '#132438', 0.87);
      seam('M.2 -6 Q-3.4 -7 -3.4 -2.8 L-3.5 .3', ink, 0.59);
      detail(c, '#16283c', -3.5, 0.1, 0.73, 1.4);
      detail(c, gold, 1.5, -2.2, 0.55);
    } else if (t === 3) {
      shape('M-3.2 -1 L-3.6 -5 Q-3.1 -7.7 .1 -7.3 Q3.8 -7.6 3.2 -4.3 L2.9 -1.5Z', dye('#0c1721', '#364355', '#131926'));
      shape('M-2.8 -6 Q0 -8.7 2.9 -6.3 L1.3 -5.5Z', '#a02230');
      seam('M-3 -2 Q0 -1.4 3 -2.2', gold, 0.52);
      shape('M-.5 -3.8 L1.6 -5.2 2.6 -3.8 1.4 -2.4Z', metal);
      seam('M-2 -4 Q-3.7 -9 -6 -8', '#e5ecdb', 1.05);
    } else {
      shape('M-2.9 -1.4 Q-4 -7 -.6 -7.4 Q2 -8 3 -1.6Z', dye('#68152a', '#e02534', '#842039'));
      shape('M-3.7 -1 Q-5.2 -4.6 -2 -5 Q1 -3.9 3 -4.4 Q4.7 -3 3 -1.2 Q0 -2 -3.7 -1Z', dye('#ad8861', '#fff6dc', '#dbc494'));
      seam('M-3.4 -1.3 Q-1 -4 3 -4.2', linen, 0.84);
      seam('M-3.3 -1.1 Q0 -2 3 -1.45', gold, 0.55);
      if (lead) {
        shape('M1 -4 Q-4 -14 -9 -9 Q-5 -10 -2 -5Z', '#a51026');
        shape('M1 -4 Q-1 -15 -8 -12 Q-4 -12 -2 -6Z', dye('#bf9764', '#fff7d5', '#e5d7af'));
        seam('M1 -4 Q-2 -11 -6 -11.5', gold, 0.38);
        detail(c, '#482026', 1.22, 1.88, 1.25, 0.68);
      } else seam('M1 -4 Q0 -9 -3 -9', linen, 1.4);
      detail(c, gold, 1, -3.86, 1.08, 1.5);
      detail(c, '#007363', 1, -3.86, 0.58, 0.9);
    }
  } else {
    // Origin at hip. Coat tails and cloak move independently of the boots.
    if (t === 4 && lead) {
      c.save();
      c.translate(-2, -9);
      c.rotate(flutter);
      shape('M0 0 Q-4 2 -5.3 9 L-9 14 Q-3 12.6 2 14 L3 .3Z', dye('#651024', '#c51b31', '#551226'));
      seam('M-7.8 13.3 Q-3.3 12 1 13.3', gold, 0.48);
      seam('M-1 2 Q-2 7 -5 11', '#ee5447', 0.5);
      c.restore();
    }
    const fabric =
      t === 1
        ? dye('#513730', '#ad7450', '#643d2c')
        : t === 2
          ? dye('#721425', '#d52c2b', '#92212a')
          : t === 3
            ? dye('#111e36', '#24486c', '#112544')
            : dye('#072624', '#00705d', '#062e32');
    shape(
      t === 1
        ? 'M-3.8 -8 Q-3 -10 2.8 -9 L3.8 -7 3 -1 4 1 -4 1Z'
        : t === 2
          ? 'M-4 -9 L3.5 -9 3 -.4 4 2.1 0 1 -4.1 2Z'
          : 'M-4.2 -9 Q-1 -10 3.9 -9 L3 -2 4.7 3.1 1.1 2.6 .2 .3 -1 3 -5 3.5 -3.2 -1Z',
      fabric
    );
    if (t === 1) {
      shape('M-2 -9 L1 -4 2 -9Z', linen);
      seam('M-2.9 -8 L2.4 -1', '#56341d', 1.13);
      seam('M-3 0 L3 -.4', '#a42321', 1.8);
    } else if (t === 2) {
      seam('M-3 -8.7 L2.6 -1 M3 -8.7 L-2.8 -1', linen, 1.14);
      seam('M-3 0 H3', '#152940', 1.46);
    } else {
      seam('M-3 -9 L2.7 -9', t === 3 ? '#d84332' : gold, 1.13);
      seam('M.4 -8 L.4 .5', gold, 0.41);
      for (let j = 0; j < 5; j++) {
        const yy = -7.7 + j * 1.24;
        if (t === 4) seam('M-2.6 ' + yy + ' q2.8 1.1 5.2 0', gold, 0.44);
        detail(c, t === 3 ? '#c7dae7' : linen, 1, yy + 0.18, 0.27);
      }
      if (t === 3) seam('M2 -8.4 L-3 -.5', '#985533', 1.15);
      seam('M-3.1 -.2 H3.1', t === 3 ? '#181826' : '#cd2332', 1.63);
      for (const x of [-3.2, 3.2]) {
        detail(c, t === 3 ? '#d14831' : gold, x, -8.48, 1.49, 0.77);
        if (t === 4) for (let n = -1; n < 2; n++) seam('M' + (x + n * 0.7) + ' -8 v1.48', gold, 0.47);
      }
    }
    shape('M-.45 -1 H1.45 V.25 H-.45Z', metal);
    if (t !== 4) shape('M-4.8 -2.1 H-2.1 V.4 H-4.8Z', '#44261b');
  }
  c.restore();
}

function regimentalHat(c: CanvasRenderingContext2D, s: number, y: number, p: ArticulatedPalette, t: number, chief = false, scout = false) {
  const n = p.nation;
  const gold = t === 1 ? '#af8851' : t === 2 ? '#dedac6' : '#ffd06c';
  const ink = '#131925';
  const high = t > 2;
  const guard = t === 4;
  const accent = p.plume;
  c.save();
  c.translate(0, y);
  c.scale(s, s);
  const shape = (d: string, color: string | CanvasGradient) => {
    const path = cachedPath(d);
    c.fillStyle = color;
    c.fill(path);
    c.lineWidth = 0.32;
    c.strokeStyle = '#121622';
    c.stroke(path);
  };
  const line = (d: string, color: string, width = 0.45) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.stroke(cachedPath(d));
  };
  const felt = relief(c, -3, 6, t === 1 ? p.coatDark : '#354154');
  if (scout && t < 3) {
    shape('M-5 -1 L-3 -2 Q-3 -6 2 -5 L3 -2 5 -1Z', felt);
    line('M-3 -2 L2 -2.6', p.trim);
    if (t === 2) line('M-2 -3 Q-5 -8 -6 -5', accent, 1.2);
  } else if (n === 'spain' || n === 'sweden' || (chief && n === 'france')) {
    shape(n === 'sweden' ? 'M-5 -4 L-2 -3 0 -6 3 -3 5 -4 3 -1 -3 -1Z' : 'M-5 -1 Q-1 -9 5 -1Z', felt);
    line(n === 'sweden' ? 'M-4 -3 L0 -1.8 4 -3' : 'M-4 -1.7 Q0 -7 4 -1.7', gold, 0.64);
    if (high) detail(c, accent, -1, -4.7, 1.3, 1.6);
  } else if ((n === 'france' && guard) || (n === 'britain' && high) || p.hatStyle === 'papakha') {
    c.fillStyle = relief(c, -3, 6, '#30313a');
    c.beginPath();
    c.roundRect(-3.38, -8.7, 6.47, 7.6, 2.3);
    c.fill();
    for (let i = 0; i < 8; i++) detail(c, '#20212c', -2.85 + i * 0.73, -7.7 - Math.sin(i * 0.44), 0.59, 0.75);
    line('M-2.9 -5 Q1 0 3 -3', gold);
    if (n === 'france') shape('M-1 -4 L2 -4 2 -2 -1 -2Z', '#c39a4e');
    detail(c, n === 'france' ? '#df322d' : '#fff1cf', -3, -6.4, 0.88, 2.36);
  } else if (n === 'russia' && high) {
    shape('M-3 -1 L-2.9 -5 0 -9 3 -5 3 -1Z', relief(c, -3, 6, '#f2bc53'));
    shape('M-1 -3 L0 -6 1.6 -3Z', '#b83127');
    detail(c, linenColor, 0, -9, 0.84);
  } else if (n === 'italy' && t >= 2) {
    shape('M-5 -2 Q-4 -3 -3 -3 Q-2 -7 2 -5 L3 -3 5 -2Z', '#253133');
    for (let j = 0; j < t + 1; j++)
      line('M-2 -3 Q-5 ' + (-9 + j) + ' ' + (-7 + j * 0.45) + ' ' + (-5 + j * 0.87), j % 2 ? '#1c2d2d' : '#101622', 1.1);
    detail(c, '#ea3e30', -2, -3, 0.68);
  } else if (n === 'austria' || n === 'rhine' || (n === 'prussia' && high)) {
    shape('M-3.4 -1 Q-3.5 -6 0 -5.9 Q3 -6 3 -1Z', felt);
    if (n === 'prussia') shape('M-1 -5 L0 -9 1 -5Z', gold);
    else line('M-3.6 -3 Q-2 -8 2 -5.3', n === 'rhine' ? '#dadeee' : '#e7a623', high ? 2.2 : 1.33);
    line('M-3 -1.7 H4', gold, 0.58);
  } else {
    shape(t === 1 ? 'M-3 -1 L-2.6 -4.5 2 -5 3 -1Z' : 'M-3 -1 L-3.6 -6.7 3.3 -6.7 2.9 -1Z', felt);
    if (t > 1) {
      line('M-3 -6 L3 -6', gold, 0.55);
      detail(c, accent, -1.9, -7.5, 0.91, high ? 2.12 : 1.15);
    }
  }
  line('M-2 -1.6 L3.7 -1.4', ink, 0.63);
  detail(c, gold, 1.15, -2.59, 0.67, t === 1 ? 0.48 : 0.92);
  if (chief) {
    line('M.2 -4 Q-2 -12 -7 -10', linenColor, 1.8);
    line('M.2 -4 Q-2 -10 -6 -8', accent, 1.05);
    detail(c, gold, 0.1, -4.2, 0.9);
  }
  c.restore();
}
const linenColor = '#fff2cd';

function drawSoldierFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  pal: ArticulatedPalette,
  opts: {
    stridePhase: number; // sürekli adım fazı (0..∞, tam tur = 1 adım çifti)
    walkWeight?: number; // 0=durgun, 1=tam yürüyüş
    dirX?: number;
    dirY?: number;
    crouch?: number; // 0..1 çömelme
    aim?: number; // 0..1 nişan alma (0=omuzda, 1=yatay ateş)
    recoil?: number; // 0..1 geri tepme
    smoke?: number;
    muzzleFlash?: number; // 0..1 namlu alevi
    tier: number;
    isSkirmisher?: boolean;
    isMilitia?: boolean;
    isElite?: boolean;
    ottoman?: boolean;
    leader?: boolean;
    wind?: number;
    noRifle?: boolean;
  }
): void {
  const crouch = opts.crouch ?? 0;
  const aim = opts.aim ?? 0;
  const recoil = opts.recoil ?? 0;
  const weight = opts.walkWeight ?? 0;
  const phaseRad = opts.stridePhase * Math.PI * 2;
  // Faz mesafeye bağlıdır. Çift destek geçişinde kalça hafifçe alçalır.
  const walkBob = weight * (0.235 * Math.cos(phaseRad * 2 - 0.53) - 0.06) * s;
  const hipY = y + crouch * 3.5 * s + walkBob;
  ctx.save();
  ctx.translate(x, 0);
  const upperLen = (4.41 + weight * 0.17) * s;
  const lowerLen = upperLen;
  const absDx = Math.abs(opts.dirX ?? 1);
  const dySlope = opts.dirY ?? 0;

  for (const side of [-1, 1] as const) {
    const f = (((opts.stridePhase + (side === 1 ? 0.5 : 0)) % 1) + 1) % 1;
    const contact = 0.575;
    const swing = Math.max(0, (f - contact) / (1 - contact));
    const advance = easePose(swing);
    const lift = Math.sin(Math.PI * swing) ** 2 * (1.24 - 0.48 * swing);
    const toeOff = easePose((f - 0.425) / 0.17) * (1 - easePose((f - 0.595) / 0.225));
    const heel = easePose((f - 0.845) / 0.155) + (1 - easePose(f / 0.083));
    const roll = weight * (0.59 * toeOff - 0.21 * heel);
    // Yere basan ayağın yatay hareketi gövdenin hızını dengeler.
    const shift = weight * s * 16.0 * (contact * 0.5 - f + advance);
    const fx =
      shift * absDx +
      side * (1.1 - 0.5 * weight) * s +
      crouch * (side > 0 ? 2.6 : -2.2) * s +
      Math.max(0, 1 - Math.cos(roll)) * 1.7 * s;
    const fy = y + 8.6 * s + shift * dySlope * 0.32 - s * (weight * lift + Math.max(0, Math.sin(roll)) * 1.7);
    const hx = side * 0.9 * s;
    const hy = hipY;
    const dx = fx - hx;
    const dy = fy - hy;
    const dist = Math.max(0.01, Math.min(upperLen + lowerLen - 0.1 * s, Math.hypot(dx, dy)));
    const bend = Math.sqrt(Math.max(0, upperLen * upperLen - (dist * dist) / 4));
    // Diz öne bükülür
    const kx = (fx + hx) * 0.5 + (bend * dy) / dist;
    const ky = (fy + hy) * 0.5 - (bend * dx) / dist;

    // Üst bacak (pantolon)
    ctx.strokeStyle = side > 0 ? pal.pants : '#94a3b8';
    ctx.lineWidth = 2.22 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(kx, ky);
    ctx.stroke();

    // Alt bacak & çizme
    ctx.strokeStyle = side > 0 ? '#1e293b' : '#0f172a';
    ctx.lineWidth = 1.86 * s;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();

    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(roll);
    ctx.scale(s, s);
    ctx.fillStyle = side > 0 ? '#18202c' : '#111722';
    ctx.beginPath();
    ctx.moveTo(-0.84, -0.84);
    ctx.lineTo(0.52, -0.84);
    ctx.quadraticCurveTo(0.96, -0.26, 1.72, -0.22);
    ctx.quadraticCurveTo(2.29, -0.13, 2.18, 0.52);
    ctx.lineTo(-0.84, 0.52);
    ctx.fill();
    ctx.fillStyle = '#080e16';
    ctx.fillRect(-0.86, 0.43, 3.07, 0.41);
    ctx.fillRect(-0.86, 0.81, 0.91, 0.17);
    ctx.restore();
  }

  // 3) Gövde / Üniforma Ceketi (ülke renginde + çapraz kayış + apolet)
  const torsoTopY = hipY - 9.2 * s;
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(weight * (0.036 + 0.009 * Math.sin(phaseRad)) - recoil * 0.079);
  ctx.translate(0, -hipY);

  if (opts.ottoman) ottomanDress(ctx, s, hipY, opts.tier, !!opts.leader, false, opts.wind ?? 0);
  else {
    ctx.fillStyle = relief(ctx, -3.6 * s, 7.2 * s, opts.isSkirmisher ? pal.coatDark : pal.coat);

    ctx.beginPath();
    ctx.roundRect(-3.6 * s, torsoTopY, 7.2 * s, 9.6 * s, 1.8 * s);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8 * s;
    ctx.stroke();

    if (opts.tier >= 3) {
      ctx.save();
      ctx.translate(0, torsoTopY);
      ctx.scale(s, s);
      ctx.fillStyle = opts.tier === 4 ? '#812829' : '#283850';
      ctx.beginPath();
      ctx.moveTo(-2, 1);
      ctx.lineTo(-5.5, 1);
      ctx.lineTo(-6.7 - weight * Math.sin(phaseRad), 10);
      ctx.lineTo(-3.1, 9);
      ctx.fill();
      ctx.fillStyle = opts.tier === 4 ? '#f2c873' : '#a5bcd2';
      ctx.fillRect(-6, 8.65, 2.9, 0.58);
      if (opts.tier === 4) for (let j = 0; j < 4; j++) ctx.fillRect(-2.6, 2 + j * 1.35, 5.2, 0.43);
      ctx.restore();
    }
    // Çapraz beyaz/altın kayış & düğme şeridi (milislerde çapraz kayış yok!)
    if (!opts.isMilitia) {
      ctx.strokeStyle = opts.isElite ? '#facc15' : pal.trim;
      ctx.lineWidth = (opts.isElite ? 1.3 : 1.15) * s;
      ctx.beginPath();
      ctx.moveTo(-2.8 * s, torsoTopY + 1.0 * s);
      ctx.lineTo(2.6 * s, hipY - 1.2 * s);
      ctx.moveTo(2.6 * s, torsoTopY + 1.0 * s);
      ctx.lineTo(-2.6 * s, hipY - 1.2 * s);
      ctx.stroke();

      // Apolet (yüksek çağ/elitlerde altın)
      ctx.fillStyle = opts.tier >= 3 || opts.isElite ? '#facc15' : pal.trim;
      ctx.beginPath();
      ctx.arc(-3.2 * s, torsoTopY + 1.4 * s, 1.35 * s, 0, Math.PI * 2);
      ctx.arc(3.2 * s, torsoTopY + 1.4 * s, 1.35 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(0, hipY);
    ctx.scale(s, s);
    ctx.fillStyle = '#381f19';
    ctx.fillRect(-3.7, -1.7, 7.4, 1.45);
    ctx.fillStyle = '#ffce69';
    ctx.fillRect(-0.4, -1.8, 2.1, 1.55);
    ctx.fillStyle = '#733b21';
    ctx.fillRect(0.1, -1.45, 1.1, 0.8);
    ctx.fillStyle = '#412823';
    ctx.beginPath();
    ctx.roundRect(-5, -8.3, 2.7, 6.3, 0.65);
    ctx.fill();
    ctx.fillStyle = '#ca9557';
    ctx.fillRect(-4.7, -7.65, 0.45, 4.6);
    ctx.fillStyle = '#fff2ca';
    ctx.fillRect(-3, -9, 5.9, 0.64);
    ctx.restore();
  }
  if (!opts.ottoman) {
    ctx.save();
    ctx.translate(0, hipY);
    ctx.scale(s, s);
    if (opts.leader || opts.isSkirmisher) {
      ctx.save();
      ctx.translate(-2, -8);
      ctx.rotate(opts.wind ?? 0);
      ctx.fillStyle = opts.leader
        ? pal.flag
        : opts.tier === 1
          ? '#846141'
          : opts.tier === 2
            ? '#4c6543'
            : opts.tier === 3
              ? '#33443e'
              : '#154738';
      ctx.beginPath();
      ctx.moveTo(-1, 0);
      ctx.lineTo(-3, -0.5);
      ctx.lineTo(-4 - opts.tier, 8 + opts.tier);
      ctx.lineTo(-1, 9);
      ctx.fill();
      ctx.strokeStyle = opts.tier === 4 ? '#ffc758' : '#332a23';
      ctx.lineWidth = 0.54;
      ctx.stroke();
      ctx.restore();
    }
    if (opts.tier >= 2) {
      ctx.fillStyle = opts.tier === 2 ? pal.trim : '#eab655';
      ctx.fillRect(-3.2, -9.2, 6.4, 0.7);
      if (opts.tier >= 3)
        for (const side of [-1, 1]) detail(ctx, opts.leader ? '#ffe393' : pal.plume, side * 3.35, -8, 1.35, 0.8);
    }
    if (opts.isSkirmisher) {
      ctx.fillStyle = opts.tier >= 3 ? '#51665a' : '#89684b';
      ctx.fillRect(-3.5, -8.9, 7.2, 1.8);
      for (let j = 0; j < 4; j++) {
        ctx.fillStyle = '#d6a467';
        ctx.fillRect(-2.7 + j * 1.24, -2 - j * 1.26, 0.72, 1.69);
      }
    }
    ctx.restore();
  }
  // Serbest kol, aynı taraftaki bacağın ters yönünde salınır.
  if (weight > 0 || opts.noRifle) {
    ctx.save();
    ctx.translate(-2.45 * s, torsoTopY + 1.68 * s);
    ctx.scale(s, s);
    if (!opts.noRifle) ctx.globalAlpha *= easePose(weight / 0.26);
    const swing = weight * Math.cos(phaseRad - 0.21);
    const arm = -0.36 * swing - 0.025;
    const elbowX = -3.55 * Math.sin(arm);
    const elbowY = 3.55 * Math.cos(arm);
    const forearm = arm - 0.28 + 0.06 * weight * Math.sin(phaseRad);
    const handX = elbowX - 3.32 * Math.sin(forearm);
    const handY = elbowY + 3.32 * Math.cos(forearm);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(handX, handY);
    ctx.strokeStyle = '#16232a';
    ctx.lineWidth = 2.34;
    ctx.stroke();
    ctx.strokeStyle = opts.isSkirmisher ? pal.coatDark : pal.coat;
    ctx.lineWidth = 1.76;
    ctx.stroke();
    ctx.translate(handX, handY);
    ctx.rotate(forearm);
    ctx.fillStyle = pal.trim;
    ctx.fillRect(-0.92, -0.62, 1.84, 0.48);
    detail(ctx, '#e2ac7e', 0, 0.68, 0.72, 0.93);
    ctx.restore();
  }

  // 4) Kafa & Ulusal Şapka / Fes / Şako / Ayı Postu
  const headY = torsoTopY - 3.0 * s;
  ctx.save();
  ctx.translate(0, headY);
  ctx.scale(s, s);
  detail(ctx, '#2c1b1a', 0, 0, 2.94, 2.8);
  detail(ctx, '#c87a4e', 0.57, 0.1, 2.47, 2.63);
  detail(ctx, '#ffcd94', 1.32, 0.25, 1.68, 2.17);
  ctx.fillStyle = '#ffcf9c';
  ctx.fillRect(2.65, -0.1, 0.88, 0.9);
  ctx.fillStyle = '#41221e';
  ctx.fillRect(1.16, -0.77, 1.72, 0.37);
  detail(ctx, '#211718', 2.27, -0.13, 0.3, 0.41);
  detail(ctx, '#44231c', 2.1, 1.29, 1.25, 0.38);
  detail(ctx, '#43271e', -1.08, -0.32, 0.91, 1.65);
  detail(ctx, '#e49b6f', -0.67, 0.52, 0.61, 0.8);
  ctx.restore();
  if (opts.ottoman || pal.nation === 'ottoman') ottomanDress(ctx, s, headY, opts.tier, !!opts.leader, true, 0);
  else if (pal.nation && pal.nation !== 'serbia' && !opts.isMilitia)
    regimentalHat(ctx, s, headY, pal, opts.tier, opts.leader, opts.isSkirmisher);
  else {
    ctx.fillStyle = relief(ctx, -3 * s, 6 * s, pal.hat);
    if (pal.hatStyle === 'fez') {
      // Osmanlı fesi / kavuk + altın püskül
      ctx.beginPath();
      ctx.moveTo(-2.6 * s, headY - 1.2 * s);
      ctx.lineTo(2.8 * s, headY - 1.2 * s);
      ctx.lineTo(2.1 * s, headY - 5.2 * s);
      ctx.lineTo(-2.0 * s, headY - 5.2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.0 * s;
      ctx.beginPath();
      ctx.moveTo(0, headY - 5.0 * s);
      ctx.lineTo(-2.2 * s, headY - 2.6 * s);
      ctx.stroke();
    } else if (pal.hatStyle === 'bearskin') {
      // Britanya uzun ayı postu başlık
      ctx.beginPath();
      ctx.roundRect(-2.7 * s, headY - 7.8 * s, 5.6 * s, 6.8 * s, 2.4 * s);
      ctx.fill();
      ctx.fillStyle = pal.plume;
      ctx.fillRect(-3.1 * s, headY - 6.5 * s, 1.1 * s, 3.8 * s);
    } else if (pal.hatStyle === 'bicorne') {
      // İspanya / Napolyon iki köşeli şapka
      ctx.beginPath();
      ctx.moveTo(-4.4 * s, headY - 1.4 * s);
      ctx.quadraticCurveTo(0, headY - 6.8 * s, 4.6 * s, headY - 1.4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal.plume;
      ctx.beginPath();
      ctx.arc(0.4 * s, headY - 3.6 * s, 1.1 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (pal.hatStyle === 'helm') {
      // Avusturya / Ren sorguçlu miğfer
      ctx.beginPath();
      ctx.arc(0.2 * s, headY - 1.8 * s, 3.1 * s, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = pal.plume;
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.arc(0.2 * s, headY - 3.4 * s, 2.6 * s, Math.PI * 1.15, Math.PI * 1.9);
      ctx.stroke();
    } else if (pal.hatStyle === 'pickelhaube') {
      // Prusya Muhafızları: sivri pirinç uçlu Pickelhaube miğferi
      ctx.beginPath();
      ctx.arc(0.2 * s, headY - 1.5 * s, 3.0 * s, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.3 * s;
      ctx.beginPath();
      ctx.moveTo(0.2 * s, headY - 4.3 * s);
      ctx.lineTo(0.2 * s, headY - 7.6 * s);
      ctx.stroke();
    } else if (pal.hatStyle === 'mitre') {
      // Rus İmparatorluk Grenadyeleri: yüksek pirinç alınlıklı Mitre şapkası
      ctx.beginPath();
      ctx.moveTo(-2.6 * s, headY - 1.2 * s);
      ctx.lineTo(2.8 * s, headY - 1.2 * s);
      ctx.lineTo(0.3 * s, headY - 8.2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-1.4 * s, headY - 4.4 * s, 3.0 * s, 2.2 * s);
    } else if (pal.hatStyle === 'tricorn') {
      // İsveç Karolean: üç köşeli tricorn şapka
      ctx.beginPath();
      ctx.moveTo(-4.6 * s, headY - 1.4 * s);
      ctx.lineTo(0.2 * s, headY - 5.4 * s);
      ctx.lineTo(4.8 * s, headY - 1.4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 0.8 * s;
      ctx.stroke();
    } else if (pal.hatStyle === 'bersaglieri') {
      // İtalya Bersaglieri: geniş kenarlı + uzun siyah tüylü şapka
      ctx.fillRect(-4.2 * s, headY - 2.2 * s, 8.4 * s, 1.3 * s);
      ctx.beginPath();
      ctx.arc(0.2 * s, headY - 2.2 * s, 2.6 * s, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(-1.0 * s, headY - 3.6 * s);
      ctx.quadraticCurveTo(-5.2 * s, headY - 4.4 * s, -5.8 * s, headY + 0.8 * s);
      ctx.stroke();
    } else if (pal.hatStyle === 'peasant') {
      // Gönüllü Milis: sade kasket / başlık
      ctx.beginPath();
      ctx.arc(0.2 * s, headY - 1.4 * s, 2.8 * s, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-2.4 * s, headY - 1.6 * s, 6.0 * s, 1.0 * s);
    } else {
      // Klasik 19. yy Şako + tüy sorguç
      ctx.fillRect(-2.6 * s, headY - 5.8 * s, 5.4 * s, 4.6 * s);
      ctx.fillStyle = '#090d16';
      ctx.fillRect(-2.6 * s, headY - 1.6 * s, 6.6 * s, 1.0 * s);
      ctx.fillStyle = pal.plume;
      ctx.beginPath();
      ctx.ellipse(0.4 * s, headY - 7.1 * s, 1.1 * s, 2.1 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(0, headY);
    ctx.scale(s, s);
    ctx.fillStyle = '#3b251d';
    ctx.fillRect(-2.7, -1.78, 5.9, 0.72);
    ctx.fillStyle = '#ffcd69';
    ctx.fillRect(-2.6, -2.09, 5.6, 0.38);
    detail(ctx, '#e4a63c', 1.18, -2.45, 0.67, 0.83);
    detail(ctx, '#fff1a2', 1, -2.7, 0.24);
    if (pal.hatStyle === 'fez') {
      ctx.strokeStyle = '#202236';
      ctx.lineWidth = 0.58;
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.quadraticCurveTo(-3, -6, -3.6, -2.7);
      ctx.stroke();
      detail(ctx, '#172e44', -3.6, -2.25, 0.58, 1.15);
    }
    ctx.restore();
    dressRank(ctx, s, headY, opts.tier, pal, opts.isSkirmisher);
  }
  if (opts.leader) {
    const signal = easePose((aim - 0.12) / 0.55);
    ctx.save();
    ctx.translate(2 * s, torsoTopY + 2.4 * s);
    ctx.scale(s, s);
    ctx.rotate(-1.04 + 0.96 * signal + 0.056 * weight * Math.sin(phaseRad));
    ctx.strokeStyle = opts.ottoman ? '#063329' : pal.coat;
    ctx.lineWidth = 2.38;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(4.8, 1);
    ctx.lineTo(6, 0);
    ctx.stroke();
    detail(ctx, '#f0c28b', 6, 0, 0.96);
    ctx.strokeStyle = '#e6ae4f';
    ctx.lineWidth = 0.74;
    ctx.beginPath();
    ctx.moveTo(6.9, -1.92);
    ctx.lineTo(6.9, 1.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(7, -0.7);
    ctx.quadraticCurveTo(14, 0, 19, -3.8);
    ctx.quadraticCurveTo(16, 0.7, 7, 0.74);
    ctx.fillStyle = '#f4fbff';
    ctx.fill();
    ctx.strokeStyle = '#546575';
    ctx.lineWidth = 0.32;
    ctx.stroke();
    ctx.restore();
  }
  // 5) Eklemli Kol + Tüfek & Süngü (omuzda ↔ yatay nişan ↔ geri tepme)
  if (!opts.noRifle) {
    const shY = torsoTopY + 2.5 * s;
    const rest =
      ((!opts.isSkirmisher ? [-0.82, -0.55, -1.09, -0.78, -1.28][opts.tier] ?? -0.82 : -0.82) * (1 - aim)) +
      aim * (-0.04 - recoil * 0.057);
    const carry = opts.isSkirmisher
      ? -0.49
      : opts.ottoman
        ? [-1.13, -0.76, -1.17, -0.99, -1.35][opts.tier] ?? -1.13
        : -1.13;
    const rifleAngle = rest + weight * (carry - rest + 0.012 * Math.sin(phaseRad * 2 - 0.45));
    ctx.save();
    ctx.translate(
      (1.2 - recoil * 0.56 + weight * 2.6 + (opts.ottoman ? 2.65 * (1 - aim) * (1 - weight) : 0)) * s,
      shY + weight * 2.2 * s
    );
    ctx.rotate(rifleAngle);

    // Tüfek kabzası avuçta, dirsek gövdeye yakın.
    if (weight > 0) {
      ctx.save();
      ctx.globalAlpha *= weight;
      ctx.strokeStyle = pal.coatDark;
      ctx.lineWidth = 1.68 * s;
      ctx.beginPath();
      ctx.moveTo(0.8 * s, -1.1 * s);
      ctx.lineTo(-1.8 * s, -1.35 * s);
      ctx.lineTo(-0.88 * s, 0.25 * s);
      ctx.stroke();
      ctx.restore();
    }
    // Ön kol
    ctx.strokeStyle = opts.isSkirmisher ? pal.coatDark : pal.coat;
    ctx.lineWidth = 2.1 * s;
    ctx.beginPath();
    ctx.moveTo(-0.5 * s, 0);
    ctx.lineTo((4.2 - 4.85 * weight) * s, 0.8 * s);
    ctx.stroke();

    // Ahşap tüfek dipçiği & namlu
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(-3.5 * s, 0.8 * s);
    ctx.lineTo(7.5 * s, 0);
    ctx.stroke();

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.35 * s;
    ctx.beginPath();
    ctx.moveTo(4.0 * s, -0.3 * s);
    ctx.lineTo(13.5 * s, -0.5 * s);
    ctx.stroke();

    ctx.save();
    ctx.scale(s, s);
    ctx.fillStyle = '#3f2b21';
    ctx.fillRect(-2, -1, 14.6, 0.9);
    ctx.fillStyle = '#f4e4c5';
    ctx.fillRect(0, -1, 12.5, 0.28);
    ctx.fillStyle = '#c99040';
    for (const bx of [2, 7, 11.5]) ctx.fillRect(bx, -1.2, 0.65, 1.94);
    detail(ctx, '#f7c590', 4.7 - 5.58 * weight, 0.48, 0.91, 1.02);
    ctx.restore();
    if (opts.tier >= 3) {
      ctx.fillStyle = '#27303a';
      ctx.fillRect(4 * s, -1.46 * s, 9.4 * s, 0.77 * s);
      if (opts.isSkirmisher) {
        ctx.fillStyle = '#161f26';
        ctx.fillRect(0.25 * s, -2.45 * s, 6 * s, 1.28 * s);
        ctx.fillStyle = '#e1b966';
        ctx.fillRect(5 * s, -2.6 * s, 1.1 * s, 1.56 * s);
      }
    }
    // Parlak çelik süngü (piyade için; gönüllü milislerde süngü yok!)
    if (!opts.isSkirmisher && !opts.isMilitia && !(opts.ottoman && opts.tier === 1)) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.moveTo(12.2 * s, 0.4 * s);
      ctx.lineTo(17.5 * s, 0.2 * s);
      ctx.stroke();
    }

    powder(ctx, 12.5 * s, -0.63 * s, s, opts.muzzleFlash ?? 0, opts.smoke ?? 0, x / s);
    ctx.restore();
  }

  ctx.restore(); // gövde eğimi
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1) PİYADE & MİLİS & ELİT MUHAFIZ (3 askerlik düzenli hat veya düzensiz milis)
// ---------------------------------------------------------------------------
function easePose(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function volley(p: number, offset: number) {
  const age = p - (0.34 + offset * 0.105);
  return {
    recoil: easePose(age / 0.038) * (1 - easePose((age - 0.038) / 0.18)),
    muzzleFlash: age < 0 ? 0 : 1 - easePose(age / 0.044),
    smoke: age < 0 ? 0 : Math.min(1, age / 0.56),
  };
}

function drawArticulatedInfantry(
  ctx: CanvasRenderingContext2D,
  pal: ArticulatedPalette,
  s: number,
  pose: UnitPoseState,
  tier: number,
  isMilitia = false,
  isElite = false,
  ottoman = false
): void {
  const positions = isMilitia
    ? [
        { x: -7.5 * s, y: -2.0 * s, phaseOff: 0, front: false },
        { x: 1.5 * s, y: -3.2 * s, phaseOff: 0.35, front: false },
        { x: 7.0 * s, y: 2.0 * s, phaseOff: 0.6, front: true },
      ]
    : [
        { x: -8.5 * s, y: -3.5 * s, phaseOff: 0, front: false },
        { x: -0.5 * s, y: -1.0 * s, phaseOff: 0.14, front: false },
        { x: 7.5 * s, y: 1.5 * s, phaseOff: 0.28, front: true },
      ];

  const baseStride = pose.stride ?? pose.t / (Math.PI * 2);
  const w = pose.phase === 'march' ? pose.weight ?? 1 : 0;

  for (const pos of positions) {
    let crouch = 0;
    let aim = 0.08;
    let recoil = 0;
    let muzzleFlash = 0;
    let smoke = 0;

    if (pose.phase === 'march') {
      aim = 0.06;
    } else if (pose.phase === 'attack') {
      const p = pose.t;
      const brace = easePose(p / 0.25) * (1 - easePose((p - 0.68) / 0.32));
      crouch = tier === 4 ? 0.06 * brace : pos.front ? 0.85 * brace : 0.1 * brace;
      aim = 0.06 + 0.94 * brace;
      ({ recoil, muzzleFlash, smoke } = volley(p, pos.phaseOff));
    } else {
      aim = 0.06 + Math.sin(pose.nowMs * 0.0022 + pose.seed + pos.phaseOff) * 0.04;
    }

    const leader = tier === 4 && pos.front && !isMilitia;
    const wardrobe = ottoman
      ? {
          ...pal,
          coat: ['', '#97613e', '#bd2631', '#203d61', '#005345'][tier] ?? pal.coat,
          pants: ['', '#dad0b6', '#203450', '#546683', '#f1e1be'][tier] ?? pal.pants,
        }
      : pal;
    const size = ottoman ? [1, 0.93, 0.962, 0.995, 1.03][tier] ?? 0.96 : isElite ? 1.02 : 0.96;
    const px = pos.x * (tier === 1 ? 1.18 : 1.24);
    const py = tier === 4 ? (leader ? 2.7 : -2.1) * s : pos.y;
    drawSoldierFigure(ctx, px, py, s * size, wardrobe, {
      ottoman,
      leader,
      noRifle: leader,
      wind: 0.051 * Math.sin(pose.nowMs * 0.0035) + 0.21 * w,
      stridePhase: baseStride + pos.phaseOff * (isMilitia ? 0.21 : 0.077),
      walkWeight: w,
      dirX: pose.dirX,
      dirY: pose.dirY,
      crouch,
      aim,
      recoil: leader ? 0 : recoil,
      muzzleFlash,
      smoke,
      tier,
      isMilitia,
      isElite,
    });
  }
}

// ---------------------------------------------------------------------------
// 2) AVCI / NİŞANCI (2 çevik nişancı — hızlı IK koşu & çömelerek keskin atış)
// ---------------------------------------------------------------------------
function drawArticulatedSkirmisher(
  ctx: CanvasRenderingContext2D,
  pal: ArticulatedPalette,
  s: number,
  pose: UnitPoseState,
  tier: number
): void {
  const positions = [
    { x: -7.0 * s, y: -2.0 * s, off: 0 },
    { x: 6.5 * s, y: 1.5 * s, off: 0.32 },
  ];
  const baseStride = pose.stride ?? pose.t / (Math.PI * 2);
  const w = pose.phase === 'march' ? pose.weight ?? 1 : 0;

  for (const pos of positions) {
    let crouch = 0.35;
    let aim = 0.45;
    let recoil = 0;
    let muzzleFlash = 0;
    let smoke = 0;

    if (pose.phase === 'march') {
      crouch = 0.35 - 0.13 * w;
      aim = 0.45 - 0.1 * w;
    } else if (pose.phase === 'attack') {
      const p = pose.t;
      const brace = easePose(p / 0.24) * (1 - easePose((p - 0.68) / 0.32));
      crouch = 0.35 + 0.5 * brace;
      aim = 0.45 + 0.55 * brace;
      ({ recoil, muzzleFlash, smoke } = volley(p, pos.off));
    } else {
      crouch = 0.35 + Math.sin(pose.nowMs * 0.0026 + pose.seed + pos.off) * 0.06;
      aim = 0.45 + Math.sin(pose.nowMs * 0.002 + pose.seed) * 0.08;
    }

    drawSoldierFigure(ctx, pos.x, pos.y, s * 1.02, pal, {
      stridePhase: baseStride + pos.off * 0.32,
      walkWeight: w,
      dirX: pose.dirX,
      dirY: pose.dirY,
      crouch,
      aim,
      recoil,
      muzzleFlash,
      smoke,
      tier,
      wind: 0.19 * w + 0.04 * Math.sin(pose.nowMs * 0.003 + pos.off),
      isSkirmisher: true,
    });
  }
}

// ---------------------------------------------------------------------------
// 3) SÜVARİ (2 eklemli savaş atı + kılıç/mızraklı süvari — dörtnala & kılıç darbesi!)
// ---------------------------------------------------------------------------
function drawHorseAndRider(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  pal: ArticulatedPalette,
  pose: UnitPoseState,
  horseColor: string,
  isHeavy: boolean,
  isLancer: boolean,
  phaseOff: number,
  rank: number
): void {
  const isAtk = pose.phase === 'attack';
  const charge = isAtk && pose.travelPx !== undefined;
  const atkP = isAtk ? Math.max(0, pose.t - 0.021 * phaseOff * Math.sin(Math.PI * pose.t)) : 0;
  const weight = pose.phase === 'march' || charge ? pose.weight ?? 1 : 0;
  const gallopPhase = (pose.stride ?? pose.t / (2 * Math.PI)) * 2 * Math.PI + phaseOff;
  const pulse = (a: number, b: number, d: number, f: number) =>
    easePose((atkP - a) / (b - a)) * (1 - easePose((atkP - d) / (f - d)));
  const gather = pulse(0, 0.053, 0.066, 0.128);
  const cut = pulse(0.355, 0.437, 0.452, 0.539);
  const brake = pulse(0.411, 0.48, 0.497, 0.575);
  const pitch = (isHeavy ? 0.16 : isLancer ? 0.19 : 0.24) * weight + 0.12 * cut - 0.16 * brake - 0.085 * gather;
  const yaw = Math.PI * (pose.chargeTurn ?? 0);
  const sideView = Math.cos(yaw);
  const turn = Math.sin(yaw);
  const rise = s * ((0.82 * Math.cos(gallopPhase - 0.38) - 0.45) * weight + 0.78 * gather - 0.68 * brake);
  const bodyTilt = 0.06 * Math.sin(gallopPhase) * weight - 0.155 * brake + 0.055 * gather;
  const headNod =
    0.093 * weight * Math.sin(gallopPhase + 0.75) +
    0.1 * weight -
    0.18 * brake +
    Math.sin(pose.nowMs * 0.0028 + pose.seed + phaseOff) * 0.035;
  ctx.save();
  ctx.translate(x + (phaseOff ? -weight * 2 : weight * 1.1) * s, y + rise);
  if (sideView < 0) ctx.scale(-1, 1);
  ctx.rotate(bodyTilt);
  ctx.save();
  ctx.scale(1 - 0.46 * turn * turn, 1);
  // Kuyruk (dalgalanan)
  const tailWave = Math.sin(pose.nowMs * 0.005 + pose.seed + phaseOff) * 2.0 * s;
  ctx.strokeStyle = '#1f1610';
  ctx.lineWidth = 2.1 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8.5 * s, -2.5 * s);
  ctx.quadraticCurveTo(
    -13.5 * s,
    -s + tailWave * 0.55,
    (-14.5 - 3 * weight) * s,
    (3.8 - 5.3 * weight) * s + tailWave * 0.6
  );
  ctx.stroke();

  // 4 Bacaklı Eklemli Dörtnala (gallop: her bacak ayrı faz: front?0:2.3 + side*0.79)
  const drawGallopLeg = (front: boolean, side: -1 | 1, shade: string) => {
    // Asimetrik dört zamanlı dörtnal ve kısa havalanma.
    const f = (((gallopPhase / (2 * Math.PI) + (front ? 0.46 : 0) + (side === 1 ? 0.135 : 0)) % 1) + 1) % 1;
    const stance = 0.32;
    const u = Math.max(0, (f - stance) / (1 - stance));
    const lift = Math.sin(Math.PI * u) ** 2;
    const stretch = f < stance ? 1 - (2 * f) / stance : -1 + 2 * easePose(u);
    const bx = (front ? 5.8 : -5.6) * s;
    const by = 1.4 * s;
    const fx = bx + s * (side * (0.64 + turn * 2.15) + stretch * 4.55 * weight + (front ? 1.2 : -0.55) * brake);
    const fy = s * (9.2 - weight * lift * (front ? 4.2 : 3.4) - (front ? 3.25 : 0) * brake) - rise - bodyTilt * fx;
    const bend = (0.48 + (3.4 * weight * lift + 1.35 * brake) * (front ? 1 : 0.85)) * s;
    const kx = (bx + fx) * 0.5 + (front ? bend : -bend);
    const ky = (by + fy) * 0.5 - (fx - bx) * 0.14 * (front ? 1 : -1);
    if (!front && weight > 0.12) {
      ctx.save();
      for (let n = 0; n < 5; n++) {
        const age = (f + 0.78 + n * 0.048) % 1;
        if (age > 0.55) continue;
        detail(
          ctx,
          'rgba(211,174,111,' + 0.32 * weight * (1 - age / 0.55) + ')',
          bx - (3 + age * (21 + n * 2)) * s,
          fy + weight * lift * 3.4 * s - (1 + age * (3 + n)) * s,
          (0.36 + age * 3.6) * s,
          (0.28 + age * 2.6) * s
        );
      }
      ctx.restore();
    }
    ctx.strokeStyle = shade;
    ctx.lineWidth = (front ? 2.0 : 2.3) * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();
    // Toynak
    ctx.strokeStyle = '#18110d';
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(fx - 0.4 * s, fy);
    ctx.lineTo(fx + 1.1 * s, fy + 0.2 * s);
    ctx.stroke();
  };

  // Arka taraf bacakları (gövde altında)
  drawGallopLeg(false, -1, '#3b2416');
  drawGallopLeg(true, -1, '#3b2416');

  // At gövdesi
  ctx.fillStyle = relief(ctx, -9 * s, 18 * s, horseColor);
  ctx.beginPath();
  ctx.ellipse(0, -1.2 * s, 9.2 * s, 4.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e130b';
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  // Ulus renkli eyer örtüsü
  ctx.fillStyle = pal.flag;
  ctx.beginPath();
  ctx.roundRect(-4.0 * s, -5.2 * s, 7.6 * s, 4.6 * s, 1.2 * s);
  ctx.fill();
  ctx.strokeStyle = pal.trim;
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  // Ağır süvari / Cuirassier at göğüs zırhı
  if (isHeavy) {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.arc(5.5 * s, -1.2 * s, 4.2 * s, -0.7, 0.8);
    ctx.stroke();
  }

  if (rank >= 2) {
    ctx.save();
    ctx.scale(s, s);
    ctx.lineWidth = 0.52;
    ctx.strokeStyle = '#eaba57';
    ctx.fillStyle = rank === 4 ? '#811a30' : pal.coat;
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(2, -4);
    ctx.lineTo(1, 1);
    ctx.lineTo(-4, rank === 4 ? 3 : 1.8);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    detail(ctx, '#f2ca67', -3, -1, 0.96);
    ctx.restore();
  }
  // Ön taraf bacakları (gövde önünde)
  drawGallopLeg(false, 1, horseColor);
  drawGallopLeg(true, 1, horseColor);

  // At boynu & başı
  ctx.save();
  ctx.translate(6.8 * s, -3.4 * s);
  ctx.rotate(headNod);
  ctx.fillStyle = horseColor;
  ctx.beginPath();
  ctx.moveTo(-1.8 * s, 1.2 * s);
  ctx.lineTo(2.4 * s, -6.2 * s);
  ctx.lineTo(5.8 * s, -4.4 * s);
  ctx.lineTo(2.2 * s, 2.0 * s);
  ctx.closePath();
  ctx.fill();
  // Yele
  ctx.strokeStyle = '#1a110b';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(-1.2 * s, 0);
  ctx.lineTo(2.0 * s, -5.6 * s);
  ctx.stroke();
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = '#4e2b1d';
  ctx.beginPath();
  ctx.moveTo(0.5, -4);
  ctx.lineTo(2, -8.7);
  ctx.lineTo(3.4, -6.4);
  ctx.lineTo(5, -8.1);
  ctx.lineTo(5, -5);
  ctx.lineTo(9, -1.9);
  ctx.quadraticCurveTo(10, 0.9, 7, 0.8);
  ctx.lineTo(3, -1.1);
  ctx.fill();
  detail(ctx, '#ad6439', 4.4, -3.65, 2.55, 1.95);
  detail(ctx, '#22171a', 5.24, -4, 0.52);
  detail(ctx, '#f0ca87', 5.38, -4.1, 0.18);
  detail(ctx, '#281718', 8, -0.55, 0.97, 0.77);
  ctx.strokeStyle = '#d9a957';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(3, -6);
  ctx.lineTo(7, 0.1);
  ctx.quadraticCurveTo(1, 2, -5, -5);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  ctx.restore();
  // Üzengi, çizme ve eyer. Binici ağırlığını koşu yönüne verir.
  ctx.save();
  ctx.scale(s, s);
  ctx.strokeStyle = '#272331';
  ctx.lineWidth = 2.05;
  ctx.beginPath();
  ctx.moveTo(-0.6, -5.8);
  ctx.lineTo(2.1, -2.7);
  ctx.lineTo(0.8, 0.45);
  ctx.lineTo(2.4, 0.45);
  ctx.stroke();
  ctx.strokeStyle = '#d8ab61';
  ctx.lineWidth = 0.4;
  ctx.strokeRect(0.24, -0.42, 2.56, 1.6);
  ctx.restore();
  ctx.save();
  ctx.translate(0, (-5 - 0.48 * weight * Math.cos(gallopPhase)) * s);
  ctx.rotate(pitch);
  ctx.translate(0, 5 * s);
  if (rank === 4) {
    ctx.save();
    ctx.scale(s, s);
    ctx.translate(-1, -12);
    ctx.rotate(0.18 * weight + 0.04 * Math.sin(pose.nowMs * 0.004));
    ctx.fillStyle = '#961832';
    ctx.strokeStyle = '#efc05a';
    ctx.lineWidth = 0.52;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-5, 0, -12 - weight * 3, 7);
    ctx.lineTo(-5, 9);
    ctx.lineTo(1, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Süvari Binicisi
  ctx.fillStyle = isHeavy ? '#94a3b8' : pal.coat; // Ağır süvaride çelik göğüs zırhı!
  ctx.beginPath();
  ctx.roundRect(-3.0 * s, -12.8 * s, 6.2 * s, 8.2 * s, 1.6 * s);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  // Baş & Miğfer/Şako/Papakha
  ctx.fillStyle = '#f5cba7';
  ctx.beginPath();
  ctx.arc(0.3 * s, -15.2 * s, 2.4 * s, 0, Math.PI * 2);
  ctx.fill();
  detail(ctx, '#3c2318', 1.7 * s, -15.34 * s, 0.31 * s);
  detail(ctx, '#42271a', 1.67 * s, -14.17 * s, 1.06 * s, 0.31 * s);
  if (pal.nation === 'ottoman') ottomanDress(ctx, s, -15.2 * s, rank, rank === 4 && phaseOff === 0, true, 0);
  else regimentalHat(ctx, s, -15.2 * s, pal, rank, rank === 4 && phaseOff === 0);
  if (rank >= 2) {
    ctx.save();
    ctx.scale(s, s);
    ctx.fillStyle = rank === 4 ? '#a92f28' : pal.coat;
    ctx.beginPath();
    ctx.moveTo(-2, -12);
    ctx.lineTo(-8, -6);
    ctx.lineTo(-3, -5);
    ctx.fill();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = rank === 3 ? '#dfebec' : '#ffd787';
      ctx.fillRect(-2.3, -10.8 + i * 1.22, 4.6, 0.5);
    }
    ctx.restore();
  }
  // Eklemli Silah Kolu: Mızraklı Süvari/Kazak için uzun flamalı MIZRAK, diğerleri için KILIÇ!
  if (isLancer) {
    const lanceAng = isAtk
      ? -0.88 + 0.895 * pulse(0.14, 0.37, 0.47, 0.637) - pitch - bodyTilt
      : pose.phase === 'march'
        ? -0.55 + Math.sin(gallopPhase) * 0.06
        : -0.88;
    const thrust = cut * 5.65 * s;
    ctx.save();
    ctx.strokeStyle = pal.coat;
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(1.8 * s, -10.2 * s);
    ctx.lineTo(3 * s + thrust, -10.2 * s);
    ctx.stroke();
    ctx.translate(1.8 * s + thrust, -10.2 * s);
    ctx.rotate(lanceAng);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(-8 * s, 0);
    ctx.lineTo(19 * s, 0);
    ctx.stroke();
    // Çelik mızrak ucu
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(19 * s, -1.2 * s);
    ctx.lineTo(23.5 * s, 0);
    ctx.lineTo(19 * s, 1.2 * s);
    ctx.closePath();
    ctx.fill();
    // Dalgalanan mızrak flaması
    const fw = Math.sin(pose.nowMs * 0.007 + pose.seed + phaseOff) * 1.4 * s;
    ctx.fillStyle = pal.flag;
    ctx.beginPath();
    ctx.moveTo(16.5 * s, 0.4 * s);
    ctx.lineTo(11.0 * s, 3.6 * s + fw);
    ctx.lineTo(13.5 * s, 0.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else {
    const saberAng = isAtk
      ? -1.15 -
        (rank === 2 ? 1.42 : 1.04) * easePose(atkP / 0.33) +
        (rank === 2 ? 3.24 : 2.86) * easePose((atkP - (isHeavy ? 0.348 : 0.36)) / (isHeavy ? 0.133 : 0.12)) -
        1.82 * easePose((atkP - 0.478) / 0.187) -
        pitch -
        bodyTilt
      : pose.phase === 'march'
        ? -0.95 + Math.sin(gallopPhase) * 0.14
        : -1.15;

    ctx.save();
    ctx.translate((1.8 + 1.45 * cut) * s, -10.4 * s);
    ctx.rotate(saberAng);
    ctx.strokeStyle = pal.coat;
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(4.2 * s, 0);
    ctx.stroke();
    ctx.strokeStyle = '#dda749';
    ctx.lineWidth = 0.86 * s;
    ctx.beginPath();
    ctx.moveTo(4 * s, -1.65 * s);
    ctx.lineTo(4 * s, 1.65 * s);
    ctx.stroke();
    detail(ctx, '#f6be8e', 3.3 * s, 0, 0.85 * s);
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = (isHeavy ? 2.1 : 1.6) * s;
    ctx.beginPath();
    ctx.moveTo(4.0 * s, 0);
    if (isHeavy) ctx.lineTo(15.2 * s, 0);
    else ctx.quadraticCurveTo(9.5 * s, -1.5 * s, 14.2 * s, -0.4 * s);
    ctx.stroke();
    ctx.restore();

    // Kılıcın keskin kenarında kısa bir ışık yansıması.
    if (isAtk && atkP > 0.425 && atkP < 0.545) {
      ctx.save();
      ctx.translate((1.8 + 1.45 * cut) * s, -10.4 * s);
      ctx.rotate(saberAng);
      ctx.globalAlpha *= Math.sin(((atkP - 0.425) * Math.PI) / 0.12);
      ctx.strokeStyle = '#fff9ce';
      ctx.lineWidth = 0.52 * s;
      ctx.beginPath();
      ctx.moveTo(7 * s, -0.5 * s);
      ctx.lineTo(14 * s, -0.4 * s);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
  if (turn > 0.46) {
    ctx.save();
    ctx.scale(s, s);
    ctx.globalAlpha *= easePose((turn - 0.46) / 0.44);
    detail(ctx, horseColor, 0, -3, 4.4, 5.8);
    detail(ctx, '#32201b', 0, -6.45, 3.65, 4.5);
    detail(ctx, horseColor, 0, -6.45, 3.32, 4.12);
    for (const sign of [-1, 1]) {
      detail(ctx, '#301f1a', sign * 2.5, -10.4, 0.7, 1.94);
      detail(ctx, '#140e0b', sign * 2, -7.8, 0.42);
    }
    detail(ctx, '#f8e5c0', 0, -6.32, 0.66, 2.95);
    detail(ctx, '#382623', 0, -3.8, 2.72, 1.5);
    ctx.fillStyle = '#dfad5b';
    ctx.fillRect(-2.6, -5.56, 5.2, 0.52);
    ctx.restore();
  }
  ctx.restore();
}

function drawArticulatedCavalry(
  ctx: CanvasRenderingContext2D,
  pal: ArticulatedPalette,
  s: number,
  pose: UnitPoseState,
  isHeavy: boolean,
  isLancer: boolean,
  _tier: number
): void {
  const rearHorse = isHeavy ? '#3b2416' : '#6b3f24';
  const frontHorse =
    _tier === 4
      ? '#ddd5bd'
      : _tier === 3
        ? '#464349'
        : _tier === 2
          ? '#be7041'
          : isHeavy
            ? '#54321e'
            : '#8c5330';
  const szMul = isHeavy ? 1.04 : 0.96;
  drawHorseAndRider(ctx, -4.5 * s, -2.5 * s, s * 0.88 * szMul, pal, pose, rearHorse, isHeavy, isLancer, 0.7, _tier);
  drawHorseAndRider(ctx, 4.5 * s, 2.0 * s, s * 0.96 * szMul, pal, pose, frontHorse, isHeavy, isLancer, 0, _tier);
}

// ---------------------------------------------------------------------------
// 4) TOPÇU BATARYASI (Hafif / Sahra / Yivli / Ağır Çelik & İmparatorluk Topçusu)
// ---------------------------------------------------------------------------
function drawArticulatedArtillery(
  ctx: CanvasRenderingContext2D,
  pal: ArticulatedPalette,
  s: number,
  pose: UnitPoseState,
  unitTypeId: string,
  tier: number
): void {
  const isImperial = unitTypeId === 'ot_imperial_artillery';
  const isHeavySteel = tier >= 4 || unitTypeId === 'steel_artillery' || isImperial;
  const isAtk = pose.phase === 'attack';
  const atkP = isAtk ? pose.t : 0;
  const age = atkP - 0.24;
  const recoilPx = (isHeavySteel ? 2.45 : 3.65) * easePose(age / 0.063) * (1 - easePose((age - 0.16) / 0.57));
  const wheelRadiusWorld = 12;
  const wheelRot =
    pose.phase === 'march'
      ? (pose.travelPx ?? pose.t * 12) / wheelRadiusWorld
      : -recoilPx / 5.6;
  const muzzleFlash = isAtk && atkP >= 0.24 && atkP <= 0.38 ? 1 - easePose((atkP - 0.24) / 0.052) : 0;

  // Arka topçu neferi (Sv.2+ ikinci gözcü neferle!)
  drawSoldierFigure(ctx, -11.5 * s, -1.0 * s, s * 0.92, pal, {
    stridePhase: pose.stride ?? pose.t / (Math.PI * 2),
    walkWeight: pose.phase === 'march' ? pose.weight ?? 1 : 0,
    dirX: pose.dirX,
    dirY: pose.dirY,
    crouch: easePose(atkP / 0.19) * 0.39 * (1 - easePose((atkP - 0.31) / 0.42)),
    tier,
    noRifle: true,
  });
  if (tier >= 2) {
    drawSoldierFigure(ctx, -5.5 * s, -4.5 * s, s * 0.84, pal, {
      stridePhase: (pose.stride ?? 0) + 0.35,
      walkWeight: pose.phase === 'march' ? pose.weight ?? 1 : 0,
      dirX: pose.dirX,
      dirY: pose.dirY,
      tier,
      noRifle: true,
    });
  }

  if (tier >= 3) {
    ctx.save();
    ctx.scale(s, s);
    ctx.fillStyle = '#302421';
    ctx.fillRect(-17, -15, 0.66, 18);
    ctx.fillStyle = pal.flag;
    ctx.beginPath();
    ctx.moveTo(-17, -15);
    ctx.lineTo(-23, -13 + Math.sin(pose.nowMs * 0.004));
    ctx.lineTo(-17, -10);
    ctx.fill();
    detail(ctx, '#ffca65', -16.7, -15.4, 0.65);
    ctx.restore();
  }
  // Top Kundak & Namlu (geri tepme ile kayar!)
  ctx.save();
  ctx.translate(-recoilPx * s, 0);

  ctx.strokeStyle = tier >= 3 ? '#334155' : '#5c3a21';
  ctx.lineWidth = (isHeavySteel ? 3.8 : 3.2) * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10.5 * s, 7.2 * s);
  ctx.lineTo(3.5 * s, 1.0 * s);
  ctx.stroke();

  const barrelLen = (tier === 1 ? 12.2 : tier === 2 ? 14.5 : isHeavySteel ? 17.5 : 16.0) * s;
  const barrelGrad = ctx.createLinearGradient(0, -4.5 * s, 0, 2.5 * s);
  if (isImperial) {
    barrelGrad.addColorStop(0, '#fde047');
    barrelGrad.addColorStop(0.45, '#92400e');
    barrelGrad.addColorStop(1, '#292524');
  } else if (tier >= 3) {
    barrelGrad.addColorStop(0, '#cbd5e1');
    barrelGrad.addColorStop(0.5, '#334155');
    barrelGrad.addColorStop(1, '#0f172a');
  } else {
    barrelGrad.addColorStop(0, '#fde047');
    barrelGrad.addColorStop(0.5, '#b45309');
    barrelGrad.addColorStop(1, '#451a03');
  }
  ctx.fillStyle = barrelGrad;
  ctx.beginPath();
  ctx.moveTo(-3.5 * s, (isHeavySteel ? -3.4 : -2.5) * s);
  ctx.lineTo(barrelLen, (isHeavySteel ? -4.8 : -4.2) * s);
  ctx.lineTo(barrelLen, (isHeavySteel ? 0.4 : -0.4) * s);
  ctx.lineTo(-3.5 * s, (isHeavySteel ? 3.0 : 2.2) * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9 * s;
  ctx.stroke();

  if (isHeavySteel) {
    ctx.fillStyle = isImperial ? '#78350f' : '#475569';
    ctx.strokeStyle = isImperial ? '#facc15' : '#94a3b8';
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.roundRect(1.5 * s, -7.2 * s, 3.4 * s, 11.5 * s, 1.0 * s);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = barrelGrad;
  for (const bx of [0, barrelLen * 0.68, barrelLen * 0.94]) {
    ctx.fillRect(bx, -4.5 * s, 1.3 * s, 5.3 * s);
    ctx.strokeStyle = '#382319';
    ctx.lineWidth = 0.36 * s;
    ctx.strokeRect(bx, -4.5 * s, 1.3 * s, 5.3 * s);
  }
  if (tier === 4) {
    ctx.save();
    ctx.scale(s, s);
    ctx.fillStyle = '#243648';
    ctx.strokeStyle = '#d7aa53';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(4, -7);
    ctx.lineTo(8, -7);
    ctx.lineTo(10, 6);
    ctx.lineTo(3, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    detail(ctx, '#f6cb74', 6.7, -1, 1.22);
    ctx.restore();
  }
  const wx = 1.5 * s;
  const wy = 4.2 * s;
  const wr = (isHeavySteel ? 6.2 : 5.6) * s;
  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(wheelRot);
  ctx.strokeStyle = tier >= 3 ? '#1e293b' : '#451a03';
  ctx.lineWidth = 2.1 * s;
  ctx.beginPath();
  ctx.arc(0, 0, wr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = tier >= 3 ? '#64748b' : '#78350f';
  ctx.lineWidth = 1.0 * s;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * wr, Math.sin(a) * wr);
    ctx.lineTo(-Math.cos(a) * wr, -Math.sin(a) * wr);
    ctx.stroke();
  }
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.arc(0, 0, 1.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  powder(ctx, barrelLen + 1.3 * s, -2.3 * s, 1.96 * s, muzzleFlash, age / 0.71, 3);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 5) DONANMA (Nakliye / Korvet / Fırkateyn / Hat Gemisi / Buharlı / Zırhlı!)
// ---------------------------------------------------------------------------
function drawArticulatedShip(
  ctx: CanvasRenderingContext2D,
  pal: ArticulatedPalette,
  s: number,
  pose: UnitPoseState,
  unitTypeId: string,
  tier: number,
  isEmbarked: boolean
): void {
  // Yerel eksende baş sağda, su çizgisi y=9. Nakliye tekneleri teknolojiden bağımsız.
  const iron = !isEmbarked && (tier >= 4 || unitTypeId.includes('ironclad') || unitTypeId === 'armored_cruiser');
  const paddle = !isEmbarked && !iron && (tier === 3 || unitTypeId.includes('steam'));
  const lineShip =
    !isEmbarked && !iron && !paddle && (tier === 2 || unitTypeId.includes('ship_of') || unitTypeId.includes('battleship'));
  const w = isEmbarked ? 16 : iron ? 28 : lineShip ? 25 : paddle ? 26 : 21;
  const c = ctx;
  const time = pose.nowMs * 0.001;
  const pi = Math.PI;
  const wind = Math.sin(time * 2.3 + pose.seed);
  const run = pose.phase === 'march' ? pose.weight ?? 1 : 0;
  const attack = pose.phase === 'attack' ? pose.t : -1;
  const ink = '#121f29';
  const brass = '#e6b969';
  const ivory = '#fff2cf';
  const rope = '#514137';
  const fine = s > 1.4;
  c.save();
  c.scale(0.87 * s, 0.87 * s);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  function gradient(y: number, h: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    return g;
  }
  function box(x: number, y: number, b: number, h: number, color: string | CanvasGradient) {
    c.fillStyle = color;
    c.fillRect(x, y, b, h);
  }
  function stroke(color: string, width: number, ...points: number[]) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }
  function shape(col: string | CanvasGradient, edge = ink, size = 0.36) {
    c.closePath();
    c.fillStyle = col;
    c.fill();
    if (size > 0) {
      c.strokeStyle = edge;
      c.lineWidth = size;
      c.stroke();
    }
  }
  function pennant(x: number, y: number) {
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x - 2, y - 0.9, x - 7, y + wind);
    c.lineTo(x - 4, y + 1.2);
    c.lineTo(x - 6, y + 2.1 + wind);
    c.lineTo(x, y + 2);
    shape(pal.flag, '#582f27', 0.2);
    detail(c, brass, x, y, 0.46);
  }
  // Kıç izi ve pruva dalgası, rota yönünü izler.
  detail(c, '#0d344966', 0, 9, w, 0.98);
  const travel = (pose.travelPx ?? pose.t * 5) / Math.max(0.01, s);
  if (run > 0) {
    c.save();
    c.translate(0, 9);
    c.rotate(Math.atan2(pose.dirY ?? 0, (pose.dirX ?? pose.facing) * pose.facing));
    c.globalAlpha *= run;
    for (const side of [-1, 1])
      for (let j = 0; j < 18; j++) {
        const f = ((j + travel * 0.54 + 18) % 18) / 18;
        const x = -w * 0.55 - 30 * f;
        const y = side * (1 + 6 * f) + Math.sin(f * 17 + time * 3) * 0.55;
        detail(c, 'rgba(210,250,252,' + 0.74 * (1 - f) + ')', x, y, 2.1 - f, 0.66 - f * 0.42);
      }
    c.restore();
  }
  const kick = (a: number) => (a < 0 ? 0 : Math.sin(Math.min(1, a / 0.14) * pi) * Math.exp(-a * 9));
  const recoil = kick(attack - 0.16) + kick(attack - 0.275) + kick(attack - 0.39);
  c.translate(-recoil * 0.21, 0);
  c.rotate(-0.002 * recoil);
  function mast(x: number, h: number, width: number, count: number) {
    stroke(rope, 0.33, x - 8, 1, x, -h + 1, x + 9, 1);
    stroke(ink, 1.04, x, 2, x, -h);
    stroke('#bd8952', 0.38, x + 0.17, 1, x + 0.17, -h);
    if (fine) for (let j = 0; j < 4; j++) stroke('#392e29aa', 0.18, x - 5 + j * 1.1, 1, x, -h * 0.56);
    let y = -h + 3;
    const gap = (h - 4) / count;
    for (let i = 0; i < count; i++) {
      const a = width * (0.67 + (0.33 * (i + 1)) / count);
      const b = gap - 0.48;
      const puff = 1.12 + 0.43 * Math.sin(time * 2 + x + i * 0.35) + 0.58 * run;
      c.beginPath();
      c.moveTo(x - a, y);
      c.lineTo(x + a, y);
      c.quadraticCurveTo(x + a + puff * 1.85, y + b * 0.43, x + a + 0.35, y + b);
      c.quadraticCurveTo(x + 0.8, y + b - 1.36, x - a - 0.6, y + b + 0.22);
      c.quadraticCurveTo(x - a + puff, y + b * 0.52, x - a, y);
      shape(gradient(y, b, '#b79562', '#ffefc4', '#fff9e4', '#e2c18a'), '#5a4832', 0.32);
      if (fine)
        for (let j = 1; j < 5; j++) {
          const xx = x - a + (2 * a * j) / 5;
          c.beginPath();
          c.moveTo(xx, y);
          c.quadraticCurveTo(xx + puff * 1.4, y + b * 0.48, xx, y + b - 0.47);
          c.strokeStyle = '#975e2a57';
          c.lineWidth = 0.17;
          c.stroke();
        }
      stroke(rope, 0.63, x - a - 1, y, x + a + 1, y);
      y += gap;
    }
    box(x - 1.55, -h * 0.59, 3.1, 0.73, ink);
    pennant(x, -h);
  }
  if (!iron) {
    const fore = isEmbarked ? 0 : paddle ? 13 : lineShip ? 12 : 7;
    const height = isEmbarked ? 15 : paddle ? 17 : lineShip ? 22 : 20;
    stroke(rope, 0.85, w - 4, 2, w + 6, -4);
    stroke(rope, 0.32, fore, -height + 2, w + 6, -4, w, 3);
    c.beginPath();
    c.moveTo(fore + 5, -height + 7);
    c.lineTo(w + 4, -4);
    c.lineTo(fore + 6, -1.2);
    c.quadraticCurveTo(fore + 8 + wind, -6, fore + 5, -height + 7);
    shape(ivory, rope, 0.28);
    if (!isEmbarked) {
      const rear = paddle ? -15 : lineShip ? -15 : -9;
      stroke(rope, 0.31, rear, -17, fore, -height + 2);
      c.beginPath();
      c.moveTo(rear - 1, -13);
      c.lineTo(-w, -6);
      c.lineTo(rear - 2, -1);
      shape('#e3bd80', rope);
      mast(rear, paddle ? 15 : lineShip ? 19 : 23, paddle ? 4 : lineShip ? 4.6 : 6, paddle ? 2 : 3);
      if (lineShip) mast(-2, 25, 6.2, 3);
    }
    mast(fore, height, isEmbarked ? 5 : paddle ? 4 : 5.4, height >= 20 ? 3 : 2);
  } else {
    stroke(ink, 0.36, -w, 1, -12, -21, 10, -18, w - 2, 1);
    for (const x of [-12, 10]) {
      stroke(ink, 0.86, x, 1, x, x < 0 ? -22 : -19);
      stroke(ink, 0.4, x - 4, -14, x + 4, -14);
      box(x - 1.7, -12, 3.4, 1.1, '#344353');
    }
    pennant(-12, -22);
    box(-13, -5, 26, 6, ink);
    box(-12, -4.7, 24, 4.7, '#85949a');
    box(6, -10, 6, 6, '#bbbbb0');
    box(5.5, -10, 7, 0.78, ink);
    for (let j = 0; j < 4; j++) box(6.4 + 1.48 * j, -8.8, 1, 1.35, '#243746');
    stroke(ink, 0.6, 5, -6, 13, -6);
    for (const x of [-19, 18]) {
      for (const y of [-1.8, -0.6]) stroke(ink, 1.2, x, y, x + 9, y - 1.2);
      box(x - 4, -3.6, 8, 5, ink);
      box(x - 3.6, -3.3, 7.2, 4, gradient(-3.3, 4, '#c6d4d6', '#586d7d', '#253845'));
      box(x - 3, -4, 5.7, 0.66, '#314454');
    }
  }
  if (iron || paddle) {
    for (const x of iron ? [-6, 1] : [-3]) {
      for (let j = 0; j < 9; j++) {
        const f = (time * 0.54 + j / 9 + 0.5) % 1;
        detail(
          c,
          'rgba(44,50,55,' + 0.52 * (1 - f) + ')',
          x - f * 13,
          -15 - 7 * f + Math.sin(f * 8) * 0.52,
          1.6 + 3 * f,
          1.55 + 1.8 * f
        );
      }
      box(x - 2, -15, 4, iron ? 10 : 16, ink);
      box(x - 1.55, -13.8, 3.1, iron ? 8.6 : 14, iron ? '#b8864b' : '#b54d31');
      box(x - 0.1, -13.8, 0.85, iron ? 8.6 : 14, '#ffdb9266');
      box(x - 2.3, -15, 4.6, 1.6, ink);
      box(x - 2, -11.8, 4, 0.78, ink);
    }
  }
  // Borda, bakır kaplama ve batarya sıraları
  const deck = lineShip ? -2 : iron ? 0.5 : 1;
  c.beginPath();
  c.moveTo(-w, deck - 1.35);
  c.quadraticCurveTo(0, deck + 2, w, deck - 1);
  c.lineTo(w - 2.7, 6);
  c.quadraticCurveTo(w - 3.5, 9, w - 9, 9);
  c.lineTo(6 - w, 9);
  c.quadraticCurveTo(1 - w, 8, -w, deck - 1.35);
  shape(
    gradient(
      deck,
      9 - deck,
      ...(iron ? ['#8097a7', '#32495e', '#1e2e3d', '#0f1824'] : ['#865538', '#49291c', '#251d1c', '#101e27'])
    ),
    ink,
    0.7
  );
  stroke('#a9462f', 1.1, 5 - w, 8.1, 0, 8.55, w - 6, 8.1);
  stroke(
    iron ? '#adbfc4' : brass,
    0.79,
    -w,
    deck - 1.2,
    -w * 0.58,
    deck + 0.06,
    0,
    deck + 0.45,
    w * 0.61,
    deck + 0.15,
    w,
    deck - 0.87
  );
  if (!iron) {
    box(-w + 0.2, deck - 3.6, 6.1, 3.8, '#482514');
    box(-w - 0.2, deck - 3.8, 6.9, 0.61, brass);
    for (let j = 0; j < 3; j++) box(-w + 0.83 + j * 1.7, deck - 2.65, 1.13, 1.58, '#ffd988');
  }
  for (const y of lineShip ? [1.12, 4.64] : [4.18]) {
    if (!iron) box(-w + 2, y - 1.22, 2 * w - 4.6, 2.26, paddle ? '#e9dbc0' : '#e4ac57');
    const count = Math.floor(w / 2);
    for (let j = 0; j < count; j++) {
      const x = 4 - w + ((w * 2 - 8) * j) / (count - 1);
      if (iron) {
        detail(c, ink, x, y, 0.87);
        detail(c, '#f5cc80', x, y, 0.42);
      } else {
        box(x - 1.03, y - 0.9, 2.06, 1.83, ink);
        box(x - 0.8, y - 0.8, 1.6, 0.3, '#8c6a49');
      }
    }
  }
  if (!isEmbarked) {
    box(-w + 0.55, deck - 1.3, 4.9, 3.23, pal.flag);
    detail(c, brass, -w + 3, deck + 0.28, 0.83);
    if (lineShip || iron) stroke(brass, 0.39, -w + 4, 6.61, w - 4, 6.61);
    if (iron) {
      box(7, -7.2, 4, 0.94, pal.flag);
      pennant(10, -19);
    }
  }
  if (paddle) {
    detail(c, ink, -2, 4, 6.9);
    detail(c, '#ad532e', -2, 4, 6.1);
    for (let j = 0; j < 14; j++) {
      const a = (2 * pi * j) / 14 + travel / 6;
      stroke('#ffcc75', 0.59, -2, 4, -2 + 5.8 * Math.cos(a), 4 + 5.8 * Math.sin(a));
    }
    detail(c, ink, -2, 4, 2.3);
    detail(c, brass, -2, 4, 1.28);
    c.beginPath();
    c.arc(-2, 4, 6.62, pi, 2 * pi);
    c.strokeStyle = '#e6cda4';
    c.lineWidth = 1.1;
    c.stroke();
  }
  for (let j = 0; j < 3; j++) {
    const age = attack - 0.16 - j * 0.115;
    if (age < 0 || age > 0.49) continue;
    const ports = Math.floor(w / 2);
    const index = Math.round((ports - 1) * [0.12, 0.5, 0.88][j]);
    const x = iron ? (j === 0 ? -10 : 27) : paddle ? [-16, 9, 17][j] : 4 - w + ((w * 2 - 8) * index) / (ports - 1);
    const y = iron ? (j === 2 ? -1 : -2.5) : 4.18;
    powder(c, x, y, iron ? 1.28 : 0.94, 1 - easePose(age / 0.039), age / 0.49, j);
  }
  for (let j = 0; j < 27; j++) {
    const f = j / 26;
    const x = (w - 2) * (2 * f - 1);
    detail(c, '#cbffffb5', x, 9 + 0.5 * Math.sin(time * 3 + j * 2), 0.84 + Math.sin(j) * 0.4, 0.23 + run * 0.23);
    if (run && j > 19)
      detail(c, '#e5ffffb0', x + run * 2, 8.6 - run * (1 + Math.sin(time * 5 + j)) * (j - 19) * 0.26, 1.4, 0.42);
  }
  c.restore();
}

function drawArticulatedDepot(
  ctx: CanvasRenderingContext2D,
  pal: ArticulatedPalette,
  s: number,
  pose: UnitPoseState,
  tier = 1
): void {
  const wheelRot = pose.phase === 'march' ? (pose.travelPx ?? pose.t * 10) / 10 : 0;

  if (tier >= 3) {
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0 * s;
    ctx.beginPath();
    ctx.roundRect(-13 * s, -9.5 * s, 19 * s, 11.5 * s, 2.5 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b45309';
    ctx.fillRect(2 * s, -14.5 * s, 2.8 * s, 5.2 * s);
  } else {
    ctx.fillStyle = tier === 2 ? '#dcd2bc' : '#e7dfd0';
    ctx.strokeStyle = '#6b5b4b';
    ctx.lineWidth = 1.0 * s;
    ctx.beginPath();
    ctx.roundRect(-13 * s, -9 * s, 16 * s, 11 * s, [6 * s, 6 * s, 1 * s, 1 * s]);
    ctx.fill();
    ctx.stroke();
  }

  if (tier < 3) {
    ctx.save();
    ctx.scale(s, s);
    for (let x = -10; x < 3; x += 4) {
      ctx.fillStyle = '#886e4b';
      ctx.fillRect(x, -7, 0.6, 6);
      ctx.fillStyle = '#fff6d8';
      ctx.fillRect(x + 0.6, -7, 0.8, 6);
    }
    ctx.restore();
  }
  ctx.save();
  ctx.scale(s, s);
  if (tier === 2) {
    ctx.fillStyle = '#80441c';
    ctx.fillRect(-12, -10, 13, 1.4);
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = '#b4783a';
      ctx.fillRect(-12 + 4.3 * j, -14, 4, 4);
      ctx.strokeStyle = '#593519';
      ctx.lineWidth = 0.42;
      ctx.strokeRect(-12 + 4.3 * j, -14, 4, 4);
    }
  }
  if (tier >= 3) {
    ctx.fillStyle = tier === 4 ? '#1e303c' : '#ae8e5d';
    ctx.fillRect(-12, -8, 16, 5);
    for (let j = 0; j < 4; j++) detail(ctx, '#ead39e', -11 + 4 * j, -5.5, 0.5);
    if (tier === 4) {
      ctx.fillStyle = '#22313d';
      ctx.fillRect(-11, -13, 10, 4);
      ctx.fillStyle = '#a4c6d4';
      ctx.fillRect(-9, -12, 6, 1.7);
      ctx.fillStyle = '#b88e52';
      ctx.fillRect(-12, -14, 12, 1);
    }
  }
  ctx.restore();
  // Ulus şeridi
  ctx.fillStyle = pal.flag;
  ctx.fillRect(-12 * s, -1.5 * s, 14 * s, 2.2 * s);

  ctx.save();
  ctx.scale(s, s);
  if (tier >= 2) {
    ctx.fillStyle = '#392b24';
    ctx.fillRect(-14, -17, 0.68, 17);
    ctx.fillStyle = pal.flag;
    ctx.fillRect(-14, -17, 7, 4);
    detail(ctx, '#f1cb74', -13.65, -17.5, 0.75);
    ctx.fillStyle = tier >= 3 ? '#d7a45b' : '#836137';
    ctx.fillRect(-13, 1, 18, 1.03);
  }
  if (tier === 4) {
    ctx.fillStyle = '#23374a';
    ctx.fillRect(-15, -4, 22, 5);
    for (let j = 0; j < 5; j++) detail(ctx, '#f2c16e', -13 + j * 4, -1, 0.5);
    ctx.fillStyle = pal.flag;
    ctx.fillRect(-8, -8, 5, 4);
    detail(ctx, '#f3cf83', -5.5, -6, 1.16);
  }
  ctx.restore();
  // Dönen 2 tekerlek
  for (const wx of [-9.5 * s, -0.5 * s]) {
    ctx.save();
    ctx.translate(wx, 4.5 * s);
    ctx.rotate(wheelRot);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 4.2 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4 * s, 0);
    ctx.lineTo(4 * s, 0);
    ctx.moveTo(0, -4 * s);
    ctx.lineTo(0, 4 * s);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(11 * s, -1 * s);
  ctx.scale(0.93, 0.93);
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = '#4e2b1d';
  ctx.beginPath();
  ctx.moveTo(0.5, -4);
  ctx.lineTo(2, -8.7);
  ctx.lineTo(3.4, -6.4);
  ctx.lineTo(5, -8.1);
  ctx.lineTo(5, -5);
  ctx.lineTo(9, -1.9);
  ctx.quadraticCurveTo(10, 0.9, 7, 0.8);
  ctx.lineTo(3, -1.1);
  ctx.fill();
  detail(ctx, '#ad6439', 4.4, -3.65, 2.55, 1.95);
  detail(ctx, '#22171a', 5.24, -4, 0.52);
  detail(ctx, '#f0ca87', 5.38, -4.1, 0.18);
  detail(ctx, '#281718', 8, -0.55, 0.97, 0.77);
  ctx.strokeStyle = '#d9a957';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(3, -6);
  ctx.lineTo(7, 0.1);
  ctx.quadraticCurveTo(1, 2, -5, -5);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  // Ön koşum atı
  ctx.fillStyle = '#7c4a2d';
  ctx.beginPath();
  ctx.ellipse(9.5 * s, 0.5 * s, 5.2 * s, 2.8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const legS = pose.phase === 'march' ? Math.sin(pose.t * 1.3) * 2.4 * s : 0;
  ctx.strokeStyle = '#4a2c1a';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(7 * s, 2 * s);
  ctx.lineTo(7 * s - legS, 7.5 * s);
  ctx.moveTo(12 * s, 2 * s);
  ctx.lineTo(12 * s + legS, 7.5 * s);
  ctx.stroke();
}
