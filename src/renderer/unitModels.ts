import { Unit } from '../core/types.js';
import { UNIT_TYPES } from '../data/units.js';
import { NATIONS } from '../data/nations.js';

export interface ArticulatedPalette {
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
      coat: '#14532d',
      coatDark: '#0c351c',
      trim: '#eab308',
      pants: '#e7dfd0',
      plume: '#facc15',
      hat: '#b91c1c',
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
      coat: '#b91c1c',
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
      coatDark: '#14532d',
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
  const pal: ArticulatedPalette = { ...p, flag };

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
    pal.coat = '#14532d';
    pal.hat = '#111827';
    pal.hatStyle = 'bersaglieri';
    pal.plume = '#18181b';
  } else if (tid === 'ru_cossack_cavalry') {
    pal.coat = '#1e3a5f';
    pal.hat = '#292524';
    pal.hatStyle = 'papakha';
    pal.plume = '#ef4444';
  } else if (tid === 'au_hungarian_hussars') {
    pal.coat = '#b91c1c';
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
    drawArticulatedInfantry(ctx, pal, scale, pose, tier, isMilitia, Boolean(def?.isElite));
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Yardımcı: Eklemli İnsan Askeri (2 parçalı IK bacak + karşı kol salınımı + tüfek)
// ---------------------------------------------------------------------------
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
    muzzleFlash?: number; // 0..1 namlu alevi
    tier: number;
    isSkirmisher?: boolean;
    isMilitia?: boolean;
    isElite?: boolean;
    noRifle?: boolean;
  }
): void {
  const crouch = opts.crouch ?? 0;
  const aim = opts.aim ?? 0;
  const recoil = opts.recoil ?? 0;
  const weight = opts.walkWeight ?? 0;
  const phaseRad = opts.stridePhase * Math.PI * 2;
  const walkBob = weight * (0.9 * Math.cos(phaseRad * 2) - 0.65) * s;
  const hipY = y + crouch * 3.5 * s + walkBob;

  ctx.save();
  ctx.translate(x - recoil * 2.2 * s, 0);

  // 1-2) İki parçalı IK bacaklar (marchMan: basan ayak yerde sabit kalır, sallanan diz bükülür!)
  const upperLen = 4.9 * s;
  const lowerLen = 4.9 * s;
  const absDx = Math.max(0.35, Math.abs(opts.dirX ?? 1));
  const dySlope = opts.dirY ?? 0;

  for (const side of [-1, 1] as const) {
    const f = (((opts.stridePhase + (side === 1 ? 0.5 : 0)) % 1) + 1) % 1;
    const flight = Math.max(0, Math.min(1, (f - 0.5) * 2));
    const lift = Math.sin(Math.PI * flight);
    const smoothFlight = flight * flight * (3 - 2 * flight);
    // Basan ayak (f < 0.5) kalçaya göre geriye akar (yerde sabit!); havadaki ayak öne uzanır
    const shift =
      weight * (f < 0.5 ? (0.25 - f) * 14.5 * s : (-3.625 + 7.25 * smoothFlight) * s);
    const fx = shift * absDx + side * 1.1 * s + crouch * (side > 0 ? 2.6 : -2.2) * s;
    const fy = y + 8.6 * s - 2.6 * lift * weight * s + shift * dySlope * 0.22;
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
    ctx.lineWidth = 2.45 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(kx, ky);
    ctx.stroke();

    // Alt bacak & çizme
    ctx.strokeStyle = side > 0 ? '#1e293b' : '#0f172a';
    ctx.lineWidth = 2.25 * s;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();

    // Ayak ucu
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.9 * s;
    ctx.beginPath();
    ctx.moveTo(fx - 0.4 * s, fy);
    ctx.lineTo(fx + 2.0 * s, fy + 0.3 * lift * s);
    ctx.stroke();
  }

  // 3) Gövde / Üniforma Ceketi (ülke renginde + çapraz kayış + apolet)
  const torsoTopY = hipY - 9.2 * s;
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(weight * (0.04 + 0.025 * Math.sin(phaseRad)));
  ctx.translate(0, -hipY);

  ctx.fillStyle = opts.isSkirmisher ? pal.coatDark : pal.coat;
  ctx.beginPath();
  ctx.roundRect(-3.6 * s, torsoTopY, 7.2 * s, 9.6 * s, 1.8 * s);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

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

  // Karşı serbest kol: öndeki bacağın tersine salınır!
  if (weight > 0.05 || opts.noRifle) {
    const handX = -3.4 * Math.cos(phaseRad) * weight * s - 1.0 * s;
    const elbowX = -2.2 * s + 0.35 * handX;
    const elbowY = torsoTopY + 5.2 * s;
    const handY = torsoTopY + 8.4 * s - Math.abs(handX) * 0.2;
    ctx.strokeStyle = opts.isSkirmisher ? pal.coatDark : pal.coat;
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(-2.2 * s, torsoTopY + 2.0 * s);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.fillStyle = '#f5cba7';
    ctx.beginPath();
    ctx.arc(handX, handY, 1.1 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4) Kafa & Ulusal Şapka / Fes / Şako / Ayı Postu
  const headY = torsoTopY - 3.0 * s;
  ctx.fillStyle = '#f5cba7';
  ctx.beginPath();
  ctx.arc(0.3 * s, headY, 2.7 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.hat;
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

  // 5) Eklemli Kol + Tüfek & Süngü (omuzda ↔ yatay nişan ↔ geri tepme)
  if (!opts.noRifle) {
    const shY = torsoTopY + 2.5 * s;
    const rifleAngle = -0.82 * (1 - aim) + aim * (-0.04 - recoil * 0.14);
    ctx.save();
    ctx.translate(1.2 * s, shY);
    ctx.rotate(rifleAngle);

    // Ön kol
    ctx.strokeStyle = opts.isSkirmisher ? pal.coatDark : pal.coat;
    ctx.lineWidth = 2.1 * s;
    ctx.beginPath();
    ctx.moveTo(-0.5 * s, 0);
    ctx.lineTo(4.2 * s, 0.8 * s);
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

    // Parlak çelik süngü (piyade için; gönüllü milislerde süngü yok!)
    if (!opts.isSkirmisher && !opts.isMilitia) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.moveTo(12.2 * s, 0.4 * s);
      ctx.lineTo(17.5 * s, 0.2 * s);
      ctx.stroke();
    }

    // Namlu alevi (ateş anında!)
    if ((opts.muzzleFlash ?? 0) > 0.05) {
      const f = opts.muzzleFlash!;
      ctx.fillStyle = `rgba(254, 240, 138, ${Math.min(1, f * 1.2).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(13.8 * s, -0.5 * s);
      ctx.lineTo((13.8 + 8.5 * f) * s, -3.2 * f * s);
      ctx.lineTo((13.8 + 11.5 * f) * s, -0.5 * s);
      ctx.lineTo((13.8 + 8.5 * f) * s, 2.2 * f * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore(); // gövde eğimi
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1) PİYADE & MİLİS & ELİT MUHAFIZ (3 askerlik düzenli hat veya düzensiz milis)
// ---------------------------------------------------------------------------
function drawArticulatedInfantry(
  ctx: CanvasRenderingContext2D,
  pal: ArticulatedPalette,
  s: number,
  pose: UnitPoseState,
  tier: number,
  isMilitia = false,
  isElite = false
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

    if (pose.phase === 'march') {
      aim = 0.0;
    } else if (pose.phase === 'attack') {
      const p = pose.t;
      crouch = pos.front ? Math.min(1, p * 4) * (p > 0.84 ? (1 - p) / 0.16 : 1) : 0;
      aim = p < 0.18 ? p / 0.18 : p < 0.84 ? 1 : (1 - p) / 0.16;
      const fireCenter = 0.34;
      const dist = Math.abs(p - fireCenter);
      if (dist < 0.14) {
        recoil = 1 - dist / 0.14;
        muzzleFlash = Math.max(0, 1 - dist / 0.085);
      }
    } else {
      aim = 0.06 + Math.sin(pose.nowMs * 0.0022 + pose.seed + pos.phaseOff) * 0.04;
    }

    drawSoldierFigure(ctx, pos.x, pos.y, s * (isElite ? 1.02 : 0.96), pal, {
      stridePhase: baseStride + pos.phaseOff,
      walkWeight: w,
      dirX: pose.dirX,
      dirY: pose.dirY,
      crouch,
      aim,
      recoil,
      muzzleFlash,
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

    if (pose.phase === 'march') {
      crouch = 0.22;
      aim = 0.35;
    } else if (pose.phase === 'attack') {
      const p = pose.t;
      crouch = 0.85;
      aim = 1.0;
      const d = Math.abs(p - 0.34);
      if (d < 0.14) {
        recoil = 1 - d / 0.14;
        muzzleFlash = Math.max(0, 1 - d / 0.085);
      }
    } else {
      crouch = 0.35 + Math.sin(pose.nowMs * 0.0026 + pose.seed + pos.off) * 0.06;
      aim = 0.45 + Math.sin(pose.nowMs * 0.002 + pose.seed) * 0.08;
    }

    drawSoldierFigure(ctx, pos.x, pos.y, s * 1.02, pal, {
      stridePhase: baseStride + pos.off,
      walkWeight: w,
      dirX: pose.dirX,
      dirY: pose.dirY,
      crouch,
      aim,
      recoil,
      muzzleFlash,
      tier,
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
  phaseOff: number
): void {
  const gallopPhase =
    pose.phase === 'march' ? (pose.stride ?? pose.t / (Math.PI * 2)) * Math.PI * 2 + phaseOff : 0;
  const weight = pose.phase === 'march' ? pose.weight ?? 1 : 0;
  const isAtk = pose.phase === 'attack';
  const atkP = isAtk ? pose.t : 0;

  // gallop: 4 bacağa ayrı faz + gövde yükselip alçalma
  const rise = pose.phase === 'march' ? (1.25 * Math.cos(gallopPhase) - 0.8) * weight * s : 0;
  const bodyTilt = isAtk
    ? -Math.sin(atkP * Math.PI) * 0.22
    : pose.phase === 'march'
      ? 0.065 * Math.sin(gallopPhase) * weight
      : 0;
  const headNod =
    pose.phase === 'idle'
      ? Math.sin(pose.nowMs * 0.0028 + pose.seed + phaseOff) * 0.08
      : pose.phase === 'march'
        ? Math.sin(gallopPhase) * 0.12 * weight
        : -0.15;

  ctx.save();
  ctx.translate(x, y + rise);
  ctx.rotate(bodyTilt);

  // Kuyruk (dalgalanan)
  const tailWave = Math.sin(pose.nowMs * 0.005 + pose.seed + phaseOff) * 2.0 * s;
  ctx.strokeStyle = '#1f1610';
  ctx.lineWidth = 2.1 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8.5 * s, -2.5 * s);
  ctx.quadraticCurveTo(-13.5 * s, -1.0 * s + tailWave, -14.5 * s, 3.8 * s + tailWave * 0.6);
  ctx.stroke();

  // 4 Bacaklı Eklemli Dörtnala (gallop: her bacak ayrı faz: front?0:2.3 + side*0.79)
  const drawGallopLeg = (front: boolean, side: -1 | 1, shade: string) => {
    const r = gallopPhase + (front ? 0 : 2.3) + side * 0.79;
    const bx = (front ? 5.8 : -5.6) * s;
    const by = 1.4 * s;
    let fx: number;
    let fy: number;
    let kx: number;
    let ky: number;
    if (pose.phase === 'march') {
      const stretch = Math.cos(r) * weight;
      const fold = Math.max(0, Math.sin(r)) * weight;
      fx = bx + 5.6 * stretch * s;
      fy = 9.2 * s - 3.6 * fold * s;
      kx = bx + stretch * 2.8 * s + (front ? 1 : -1) * (0.5 + 2.5 * fold) * s;
      ky = (by + fy) * 0.5 - 0.9 * fold * s;
    } else if (isAtk) {
      const rear = Math.sin(atkP * Math.PI);
      fx = bx + (front ? 3.8 * rear : -2.2 * rear) * s;
      fy = 9.2 * s - (front ? 3.8 * rear : 0.4 * rear) * s;
      kx = (bx + fx) * 0.5 + (front ? 1.5 : -1.0) * s;
      ky = (by + fy) * 0.5;
    } else {
      fx = bx + side * 0.6 * s;
      fy = 9.2 * s;
      kx = bx + (front ? 0.4 : -0.4) * s;
      ky = 5.4 * s;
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
  ctx.fillStyle = horseColor;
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
  ctx.restore();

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
  if (pal.hatStyle === 'papakha') {
    // Kazak Süvarisi: kürklü papakha başlık
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.roundRect(-2.6 * s, -20.6 * s, 5.8 * s, 5.0 * s, 2.0 * s);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-1.4 * s, -21.2 * s, 3.2 * s, 1.3 * s);
  } else {
    ctx.fillStyle = isHeavy ? '#cbd5e1' : pal.hat;
    ctx.beginPath();
    ctx.arc(0.3 * s, -16.4 * s, 2.8 * s, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = pal.plume;
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(0.2 * s, -19.0 * s);
    ctx.quadraticCurveTo(-3.2 * s, -19.6 * s, -4.4 * s, -16.2 * s);
    ctx.stroke();
  }

  // Eklemli Silah Kolu: Mızraklı Süvari/Kazak için uzun flamalı MIZRAK, diğerleri için KILIÇ!
  if (isLancer) {
    const lanceAng = isAtk
      ? atkP < 0.28
        ? -0.45 + (atkP / 0.28) * 0.42
        : -0.03 + Math.sin(atkP * Math.PI) * 0.08
      : pose.phase === 'march'
        ? -0.55 + Math.sin(gallopPhase) * 0.06
        : -0.88;
    const thrust = isAtk && atkP >= 0.28 && atkP <= 0.72 ? Math.sin(((atkP - 0.28) / 0.44) * Math.PI) * 5.5 * s : 0;
    ctx.save();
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
      ? atkP < 0.34
        ? -1.65 - (atkP / 0.34) * 0.65
        : -2.3 + Math.min(1, (atkP - 0.34) / 0.34) * 2.95
      : pose.phase === 'march'
        ? -0.95 + Math.sin(gallopPhase) * 0.14
        : -1.15;

    ctx.save();
    ctx.translate(1.8 * s, -10.4 * s);
    ctx.rotate(saberAng);
    ctx.strokeStyle = pal.coat;
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(4.2 * s, 0);
    ctx.stroke();
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = (isHeavy ? 2.1 : 1.6) * s;
    ctx.beginPath();
    ctx.moveTo(4.0 * s, 0);
    if (isHeavy) ctx.lineTo(15.2 * s, 0);
    else ctx.quadraticCurveTo(9.5 * s, -1.5 * s, 14.2 * s, -0.4 * s);
    ctx.stroke();
    ctx.restore();

    if (isAtk && atkP >= 0.34 && atkP <= 0.78) {
      const slashFade = 1 - (atkP - 0.34) / 0.44;
      ctx.strokeStyle = `rgba(248, 250, 252, ${(slashFade * 0.85).toFixed(2)})`;
      ctx.lineWidth = 3.0 * s;
      ctx.beginPath();
      ctx.arc(3.5 * s, -10.0 * s, 13.5 * s, -1.6, 0.55);
      ctx.stroke();
    }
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
  const frontHorse = isHeavy ? '#54321e' : '#8c5330';
  const szMul = isHeavy ? 1.04 : 0.96;
  drawHorseAndRider(ctx, -4.5 * s, -2.5 * s, s * 0.88 * szMul, pal, pose, rearHorse, isHeavy, isLancer, 0.7);
  drawHorseAndRider(ctx, 4.5 * s, 2.0 * s, s * 0.96 * szMul, pal, pose, frontHorse, isHeavy, isLancer, 0);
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
  const recoilPx =
    isAtk && atkP >= 0.24
      ? atkP < 0.38
        ? ((atkP - 0.24) / 0.14) * 7.5
        : Math.max(0, (1 - (atkP - 0.38) / 0.62) * 7.5)
      : 0;
  const wheelRadiusWorld = 12;
  const wheelRot =
    pose.phase === 'march'
      ? (pose.travelPx ?? pose.t * 12) / wheelRadiusWorld
      : -recoilPx / 5.6;
  const muzzleFlash = isAtk && atkP >= 0.24 && atkP <= 0.38 ? 1 - Math.abs(atkP - 0.28) / 0.1 : 0;

  // Arka topçu neferi (Sv.2+ ikinci gözcü neferle!)
  drawSoldierFigure(ctx, -11.5 * s, -1.0 * s, s * 0.92, pal, {
    stridePhase: pose.stride ?? pose.t / (Math.PI * 2),
    walkWeight: pose.phase === 'march' ? pose.weight ?? 1 : 0,
    dirX: pose.dirX,
    dirY: pose.dirY,
    crouch: isAtk && atkP < 0.26 ? 0.3 : 0,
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

  if (muzzleFlash > 0.05) {
    const f = Math.min(1, muzzleFlash);
    ctx.fillStyle = `rgba(251, 146, 60, ${(f * 0.9).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(barrelLen + 0.3 * s, -2.3 * s);
    ctx.lineTo(barrelLen + 14 * f * s, -8.5 * f * s);
    ctx.lineTo(barrelLen + 18 * f * s, -2.3 * s);
    ctx.lineTo(barrelLen + 14 * f * s, 4.0 * f * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(254, 249, 195, ${(f * 0.95).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(barrelLen + 2.8 * s, -2.3 * s, 4.5 * f * s, 0, Math.PI * 2);
    ctx.fill();
  }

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
  const isIronclad = !isEmbarked && (unitTypeId === 'ironclad' || unitTypeId === 'uk_royal_ironclad' || unitTypeId === 'armored_cruiser' || tier >= 4);
  const isSteam = !isEmbarked && (isIronclad || unitTypeId === 'steam_frigate' || unitTypeId === 'steam_battleship' || tier === 3);
  const isBigShip =
    !isEmbarked &&
    (unitTypeId.includes('ship_of') || unitTypeId.includes('battleship') || unitTypeId.includes('ironclad'));
  const isDoubleDeck = !isEmbarked && !isIronclad && isBigShip;
  const isAtk = pose.phase === 'attack';
  const atkP = isAtk ? pose.t : 0;
  const sailPuff =
    (pose.phase === 'march' ? 1.35 : 1.0) + Math.sin(pose.nowMs * 0.003 + pose.seed) * 0.1;

  ctx.save();
  if (isAtk && atkP >= 0.16 && atkP <= 0.65) {
    ctx.rotate(-Math.sin(((atkP - 0.16) / 0.49) * Math.PI) * 0.1);
  }

  const hullW = (isBigShip ? 20 : isEmbarked ? 13 : unitTypeId === 'corvette' ? 14.5 : 16.5) * s;
  ctx.fillStyle = isIronclad ? '#334155' : '#5c3317';
  ctx.beginPath();
  ctx.moveTo(-hullW, (isDoubleDeck ? -0.5 : 2) * s);
  ctx.lineTo(hullW * 0.85, (isDoubleDeck ? -0.5 : 2) * s);
  ctx.lineTo(hullW * (isIronclad ? 1.28 : 1.15), 6.5 * s);
  ctx.lineTo(-hullW * 0.82, 8.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.0 * s;
  ctx.stroke();

  ctx.fillStyle = isIronclad ? (unitTypeId === 'uk_royal_ironclad' ? '#eab308' : '#64748b') : '#eab308';
  ctx.fillRect(-hullW * 0.72, 3.8 * s, hullW * 1.45, 1.4 * s);
  if (isDoubleDeck) {
    ctx.fillRect(-hullW * 0.68, 1.0 * s, hullW * 1.38, 1.3 * s);
  }

  if (isIronclad) {
    const turretCount = unitTypeId === 'uk_royal_ironclad' ? 2 : 1;
    const txList = turretCount === 2 ? [-7 * s, 6.5 * s] : [5 * s];
    for (const tx of txList) {
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9 * s;
      ctx.beginPath();
      ctx.roundRect(tx - 4 * s, -3.5 * s, 8 * s, 5.5 * s, 2.2 * s);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(tx + 3 * s, -1.5 * s);
      ctx.lineTo(tx + 10.5 * s, -2.2 * s);
      ctx.stroke();
    }
  }

  const portCount = isBigShip ? 4 : isEmbarked ? 2 : 3;
  for (let i = 0; i < portCount; i++) {
    const px = -hullW * 0.52 + (i * hullW * 1.05) / Math.max(1, portCount - 1);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px - 1.1 * s, 3.7 * s, 2.2 * s, 1.6 * s);

    if (isAtk) {
      const fireT = 0.16 + i * 0.115;
      const d = Math.abs(atkP - fireT);
      if (d < 0.1) {
        const f = 1 - d / 0.1;
        ctx.fillStyle = `rgba(251, 146, 60, ${f.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px + 2 * s, 4.3 * s, (4.5 + 3 * f) * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (isSteam) {
    const stacks = isIronclad ? [-5.5 * s, 0.5 * s] : [-2.5 * s];
    for (const sx of stacks) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx - 2 * s, -13 * s, 3.8 * s, 15 * s);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(sx - 2 * s, -10 * s, 3.8 * s, 2.1 * s);
    }
  }

  if (!isIronclad) {
    const masts = isBigShip ? [-8.5, 0, 8.0] : isEmbarked ? [0] : [-5.5, 4.5];
    for (let i = 0; i < masts.length; i++) {
      const mx = masts[i] * s;
      const mh = (i === 1 && isBigShip ? 23 : isBigShip ? 19 : 17) * s;
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(mx, 2 * s);
      ctx.lineTo(mx, -mh);
      ctx.stroke();

      const sw = (isBigShip ? 6.8 : 6.0) * s * sailPuff;
      ctx.fillStyle = isEmbarked ? '#fef3c7' : '#f8fafc';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8 * s;
      ctx.beginPath();
      ctx.moveTo(mx, -mh + 2 * s);
      ctx.quadraticCurveTo(mx + sw, -mh * 0.5, mx, -2 * s);
      ctx.lineTo(mx - 2.2 * s, -3 * s);
      ctx.quadraticCurveTo(mx + sw * 0.45, -mh * 0.5, mx - 1.8 * s, -mh + 2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const wave = Math.sin(pose.nowMs * 0.006 + pose.seed + i) * 1.4 * s;
      ctx.fillStyle = pal.flag;
      ctx.beginPath();
      ctx.moveTo(mx, -mh);
      ctx.lineTo(mx + 6 * s, -mh + 1.5 * s + wave);
      ctx.lineTo(mx, -mh + 3.2 * s);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(-11 * s, 2 * s);
    ctx.lineTo(-11 * s, -15 * s);
    ctx.stroke();
    ctx.fillStyle = pal.flag;
    ctx.beginPath();
    ctx.moveTo(-11 * s, -15 * s);
    ctx.lineTo(-4 * s, -13 * s);
    ctx.lineTo(-11 * s, -11 * s);
    ctx.closePath();
    ctx.fill();
  }

  if (pose.phase === 'march') {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.8)';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(hullW * 1.0, 7.5 * s);
    ctx.lineTo(hullW * 1.45, 5.5 * s);
    ctx.moveTo(hullW * 1.0, 7.5 * s);
    ctx.lineTo(hullW * 1.35, 9.5 * s);
    ctx.stroke();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 6) İKMAL (Sv.1 Araba / Sv.2 Sahra Deposu / Sv.3 Buharlı Lojistik Vagonu)
// ---------------------------------------------------------------------------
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

  // Ulus şeridi
  ctx.fillStyle = pal.flag;
  ctx.fillRect(-12 * s, -1.5 * s, 14 * s, 2.2 * s);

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

  // Ön koşum atı (basit)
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
