import { Unit } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { getGeneralDef } from '../data/generals.js';
import { getUnitRank } from '../core/systems/combat.js';
import { drawNationalFlag, getMapSprite, MapSpriteKey } from './mapSprites.js';

interface UniformPalette {
  coat: string;
  trim: string;
  pants: string;
  plume: string;
  flag: string;
  baseRing: string;
}

function getUniformPalette(unit: Unit, isFriendly: boolean): UniformPalette {
  const nation = NATIONS[unit.nationId];
  const flag = nation?.color ?? (isFriendly ? '#2563eb' : '#dc2626');
  const coats: Record<string, string> = {
    prussia: '#1e3254',
    france: '#1d4ed8',
    britain: '#b91c1c',
    ottoman: '#14532d',
    austria: '#d6cfc0',
    russia: '#115e59',
  };
  return {
    coat: coats[unit.nationId] ?? flag,
    trim: unit.nationId === 'austria' ? '#b45309' : '#f1f5f9',
    pants: '#e2e8f0',
    plume: nation?.accentColor ?? '#facc15',
    flag,
    baseRing: isFriendly ? '#38bdf8' : flag,
  };
}

export interface UnitVisualAnim {
  nowMs: number;
  tilt?: number;
  hitFlash?: number;
  shakeX?: number;
}

function unitPhase(unitId: string): number {
  let h = 0;
  for (let i = 0; i < unitId.length; i++) h = (h * 31 + unitId.charCodeAt(i)) | 0;
  return (Math.abs(h) % 628) / 100;
}

function classBadgeIcon(unitClass: string, embarked?: boolean): string {
  if (unitClass === 'naval' || embarked) return '⚓';
  if (unitClass === 'cavalry') return '♞';
  if (unitClass === 'artillery') return '●';
  if (unitClass === 'skirmisher') return '✦';
  if (unitClass === 'depot') return '■';
  return '⚔';
}

/**
 * Harita üzerinde gerçekçi 19. yy Napolyon minyatür ordusu çizer.
 */
export function drawMiniatureArmy(
  ctx: CanvasRenderingContext2D,
  unit: Unit,
  isFriendly: boolean,
  isWarEnemy: boolean,
  cx: number,
  cy: number,
  scale: number,
  isSelected: boolean,
  isAttackable: boolean,
  facingOverride: 1 | -1 | undefined,
  marchBob: number,
  state: import('../core/types.js').GameState,
  anim?: UnitVisualAnim
): void {
  const def = UNIT_TYPES[unit.typeId];
  const pal = getUniformPalette(unit, isFriendly);
  const exhausted = isFriendly && unit.hasAttacked && unit.mpLeft <= 0;
  const facing = facingOverride ?? (isFriendly ? -1 : 1);
  const nowMs = anim?.nowMs ?? 0;
  const phase = unitPhase(unit.id);
  const isNaval = def.unitClass === 'naval' || Boolean(unit.embarked);
  const hitFlash = anim?.hitFlash ?? 0;
  const shakeX = (anim?.shakeX ?? 0) * scale;

  ctx.save();
  ctx.translate(cx + shakeX, cy);

  // 1) Saldırılabilir hedef halkası veya seçim halkası (canlı nabız animasyonlu)
  const pulse = nowMs > 0 ? 0.5 + 0.5 * Math.sin(nowMs * 0.0065) : 0.5;
  if (isAttackable) {
    ctx.beginPath();
    ctx.ellipse(0, 10 * scale, (23.5 + pulse * 2.5) * scale, (11.5 + pulse * 1.4) * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${(0.22 + pulse * 0.14).toFixed(2)})`;
    ctx.fill();
    ctx.strokeStyle = '#ff4444';
    ctx.lineWidth = (2.4 + pulse * 0.8) * scale;
    ctx.stroke();
  }
  if (isSelected) {
    ctx.beginPath();
    ctx.ellipse(0, 10 * scale, (22.5 + pulse * 2.2) * scale, (11 + pulse * 1.2) * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(250, 204, 21, ${(0.14 + pulse * 0.12).toFixed(2)})`;
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = (2.4 + pulse * 0.7) * scale;
    ctx.stroke();
  }

  // 1b) Deniz birimleri için animasyonlu su dalgası halkası
  if (isNaval && nowMs > 0) {
    const wave = (nowMs * 0.00055 + phase * 0.16) % 1;
    ctx.beginPath();
    ctx.ellipse(0, 11.5 * scale, (15 + wave * 11) * scale, (5.5 + wave * 4.5) * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(224, 242, 254, ${((1 - wave) * 0.45).toFixed(2)})`;
    ctx.lineWidth = 1.4 * scale;
    ctx.stroke();
  }

  // 2) Kare Düzeni görsel formasyon çerçevesi
  if (unit.stance === 'square') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.8 * scale;
    ctx.setLineDash([4 * scale, 2.5 * scale]);
    ctx.strokeRect(-18 * scale, -12 * scale, 36 * scale, 26 * scale);
    ctx.setLineDash([]);
  }

  // 3) Yumuşak 3B radyal zemin gölgesi + ulus renkli şık kaide halkası
  const shadowGrad = ctx.createRadialGradient(0, 11.5 * scale, 2 * scale, 0, 11.5 * scale, 20 * scale);
  shadowGrad.addColorStop(0, 'rgba(8, 12, 22, 0.52)');
  shadowGrad.addColorStop(0.65, isWarEnemy ? 'rgba(185, 28, 28, 0.28)' : 'rgba(15, 23, 42, 0.22)');
  shadowGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.beginPath();
  ctx.ellipse(0, 11.5 * scale, 20 * scale, 8.5 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = shadowGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0, 11 * scale, 16.5 * scale, 6.8 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = exhausted ? 'rgba(30, 41, 59, 0.45)' : 'rgba(15, 23, 42, 0.34)';
  ctx.fill();
  ctx.strokeStyle = exhausted
    ? '#94a3b8'
    : isFriendly
      ? '#38bdf8'
      : isWarEnemy
        ? '#ff3b3b'
        : pal.flag;
  ctx.lineWidth = (isWarEnemy ? 2.5 : 2.0) * scale;
  ctx.stroke();

  if (exhausted) {
    ctx.globalAlpha = 0.7;
  }

  // 4) Birim sınıfına göre gerçek asker / atlı / topçu / donanma çizimi + canlı bekleme & yürüyüş animasyonu
  ctx.save();
  const idleBob =
    nowMs > 0
      ? isNaval
        ? Math.sin(nowMs * 0.0028 + phase) * 1.9
        : Math.sin(nowMs * 0.0032 + phase) * 0.55
      : 0;
  const idleTilt =
    nowMs > 0 && isNaval ? Math.sin(nowMs * 0.0021 + phase) * 0.045 : 0;
  const totalBob = marchBob !== 0 ? marchBob : idleBob;
  const totalTilt = (anim?.tilt ?? 0) + idleTilt;
  if (totalBob !== 0) {
    ctx.translate(0, -totalBob * scale);
  }
  if (totalTilt !== 0) {
    ctx.rotate(totalTilt);
  }
  const tier = def.tier ?? 1;
  const isHeavyCav =
    unit.typeId.includes('heavy') ||
    unit.typeId.includes('armored') ||
    unit.typeId.includes('cuirassier') ||
    unit.typeId.includes('imperial_cav');
  const isModernSteel = tier >= 3 || unit.typeId.includes('steel') || unit.typeId.includes('imperial_artillery');

  // 2.5B Yüksek Detaylı İzometrik Minyatür Sprite (yüklenirken yedek vektör çizimi çalışır)
  let spriteKey: MapSpriteKey | null = null;
  if (isNaval) {
    const isBigShip = !unit.embarked && (unit.typeId.includes('ship_of') || unit.typeId.includes('battleship') || unit.typeId.includes('ironclad') || tier >= 3);
    spriteKey = isBigShip ? 'unit_ship_of_line' : 'unit_frigate';
  } else if (def.unitClass === 'cavalry') {
    spriteKey = 'unit_cavalry';
  } else if (def.unitClass === 'artillery') {
    spriteKey = 'unit_artillery';
  } else if (def.unitClass === 'skirmisher') {
    spriteKey = 'unit_skirmisher';
  } else if (def.unitClass !== 'depot') {
    spriteKey = 'unit_infantry';
  }

  const spriteImg = spriteKey ? getMapSprite(spriteKey) : null;
  if (spriteImg) {
    ctx.save();
    // Sprite'lar sağa dönük; sola bakan birlikler için yatay çevir
    if (facing < 0) ctx.scale(-1, 1);
    const drawSz = (isNaval ? 48 : def.unitClass === 'cavalry' ? 44 : def.unitClass === 'artillery' ? 42 : 40) * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 4.5 * scale;
    ctx.shadowOffsetY = 2.2 * scale;
    ctx.drawImage(spriteImg, -drawSz * 0.5, -drawSz * 0.69, drawSz, drawSz);
    ctx.restore();
  } else if (isNaval) {
    drawNavalShip(ctx, pal, scale, facing, unit.embarked ? 'corvette' : unit.typeId, unit.embarked ? 1 : tier);
  } else if (def.unitClass === 'cavalry') {
    drawCavalry(ctx, pal, scale, facing, isHeavyCav, tier);
  } else if (def.unitClass === 'artillery') {
    drawArtillery(ctx, pal, scale, facing, isModernSteel, tier);
  } else if (def.unitClass === 'depot') {
    drawSupplyWagon(ctx, pal, scale, facing);
  } else if (def.unitClass === 'skirmisher') {
    drawSkirmishers(ctx, pal, scale, facing, tier);
  } else {
    drawInfantryFormation(ctx, pal, scale, facing, unit.typeId, tier);
  }

  // Hasar anında parlak kırmızı-beyaz darbe parlaması
  if (hitFlash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, -6 * scale, 18 * scale, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 110, 90, ${(hitFlash * 0.52).toFixed(2)})`;
    ctx.fill();
  }
  ctx.restore();

  ctx.globalAlpha = 1;

  // 5) Dalgalanan ulus sancağı + ikmal noktası + XP Veteran yıldızı
  drawBannerFlag(ctx, pal, scale, facing, unit, nowMs, phase);

  const rank = getUnitRank(unit.xp ?? 0);
  if (rank.index > 0) {
    const stars = '★'.repeat(rank.index);
    const rx = facing * 13 * scale;
    const ry = -16 * scale;
    ctx.font = `900 ${Math.max(7, 8 * scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(10, 15, 28, 0.9)';
    ctx.strokeText(stars, rx, ry);
    ctx.fillStyle = rank.index >= 4 ? '#fde047' : rank.index >= 3 ? '#fb923c' : '#e2e8f0';
    ctx.fillText(stars, rx, ry);
  }
  if (tier >= 2) {
    const roman = tier === 2 ? 'II' : tier === 3 ? 'III' : 'IV';
    const tx = facing * 13 * scale;
    const ty = 8 * scale;
    ctx.fillStyle = tier === 4 ? 'rgba(180, 120, 12, 0.92)' : 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(tx - 7 * scale, ty - 5 * scale, 14 * scale, 9.5 * scale, 3);
    ctx.fill();
    ctx.fillStyle = tier === 4 ? '#fef08a' : '#cbd5e1';
    ctx.font = `800 ${Math.max(7, 7.5 * scale)}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(roman, tx, ty);
  }
  if (unit.upgradingTo) {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.92)';
    ctx.beginPath();
    ctx.roundRect(-14 * scale, -22 * scale, 28 * scale, 10 * scale, 3);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.max(7, 7.5 * scale)}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⬆ YÜK', 0, -17 * scale);
  }

  // 6) Duruş / Bozgun etiketi + Sade Yuvarlak Altın General Nişanı (seçili/yakın zoomda ince isim)
  const gen = unit.generalId ? getGeneralDef(state, unit.generalId) : null;
  if (gen) {
    const gx = facing * 15 * scale;
    const gy = -22 * scale;
    const gr = Math.max(5.5, 6.8 * scale);
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fillStyle = '#1f1608';
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1.3, 1.6 * scale);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${Math.max(7.5, 9 * scale)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', gx, gy + 0.4 * scale);

    if (isSelected || scale >= 0.92) {
      const label = gen.shortName;
      ctx.font = `700 ${Math.max(8, 8.8 * scale)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2.4, 3 * scale);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(12, 18, 26, 0.92)';
      ctx.strokeText(label, 0, -29 * scale);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(label, 0, -29 * scale);
    }
  }

  if (unit.stance !== 'line' || unit.routedTurns > 0) {
    const badge = unit.routedTurns > 0 ? 'BOZGUN' : unit.stance === 'square' ? 'KARE' : 'YÜRÜYÜŞ';
    ctx.font = `800 ${Math.max(8, 8.5 * scale)}px "Segoe UI", sans-serif`;
    const bw = ctx.measureText(badge).width + 8;
    const sy = gen ? -43 * scale : -29 * scale;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(-bw / 2, sy, bw, 11 * scale, 3);
    ctx.fill();
    ctx.fillStyle = unit.routedTurns > 0 ? '#f87171' : '#facc15';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, 0, sy + 5.5 * scale);
  }

  // 7) Modern Kapsül HP & Moral barı + Sınıf Rozeti (European War 6 stili)
  const barW = 32 * scale;
  const barH = Math.max(3.4, 4.0 * scale);
  const bx = -barW / 2 + 3.5 * scale;
  const by = 15.5 * scale;
  const hpRatio = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));
  const moraleRatio = Math.max(0, Math.min(1, unit.morale / Math.max(1, unit.maxMorale)));

  // Koyu yuvarlatılmış çerçeve
  ctx.fillStyle = 'rgba(10, 15, 26, 0.9)';
  ctx.beginPath();
  ctx.roundRect(bx - 1.5, by - 1.5, barW + 3, barH * 1.9 + 3.5, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // HP gradyan dolgusu
  const hpGrad = ctx.createLinearGradient(bx, by, bx, by + barH);
  if (hpRatio > 0.55) {
    hpGrad.addColorStop(0, '#4ade80');
    hpGrad.addColorStop(1, '#16a34a');
  } else if (hpRatio > 0.3) {
    hpGrad.addColorStop(0, '#fbbf24');
    hpGrad.addColorStop(1, '#d97706');
  } else {
    hpGrad.addColorStop(0, '#f87171');
    hpGrad.addColorStop(1, '#dc2626');
  }
  ctx.fillStyle = hpGrad;
  ctx.beginPath();
  ctx.roundRect(bx, by, barW * hpRatio, barH, 1.5);
  ctx.fill();

  // İnce bölme çizgileri (%25/%50/%75)
  ctx.fillStyle = 'rgba(10, 15, 26, 0.45)';
  for (let k = 1; k <= 3; k++) {
    ctx.fillRect(bx + (barW * k) / 4, by, 0.7, barH);
  }

  // Moral barı
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(bx, by + barH + 1.1, barW * moraleRatio, barH * 0.65);

  // Sol uçta ulus renkli mini sınıf rozeti
  const badgeR = Math.max(4.4, 5.2 * scale);
  const badgeX = bx - badgeR * 0.75;
  const badgeY = by + barH * 0.85;
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = pal.flag;
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2 * scale;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.max(6.2, 6.8 * scale)}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(classBadgeIcon(def.unitClass, unit.embarked), badgeX, badgeY + 0.3);

  ctx.restore();
}

function drawSoldier(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  pal: UniformPalette,
  facing: number,
  style: 'line' | 'militia' | 'rifled' | 'kneeling'
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);

  const crouch = style === 'kneeling' ? 2.5 * s : 0;

  // Bacaklar & çizmeler
  ctx.strokeStyle = style === 'militia' ? '#6b5b4b' : pal.pants;
  ctx.lineWidth = 2.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.8 * s, 2 * s + crouch);
  ctx.lineTo(-2.6 * s, 9 * s);
  ctx.moveTo(1.8 * s, 2 * s + crouch);
  ctx.lineTo(2.8 * s, 9 * s);
  ctx.stroke();

  // Siyah çizme uçları
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.5 * s;
  ctx.beginPath();
  ctx.moveTo(-2.6 * s, 7.5 * s);
  ctx.lineTo(-2.6 * s, 9.5 * s);
  ctx.moveTo(2.8 * s, 7.5 * s);
  ctx.lineTo(2.8 * s, 9.5 * s);
  ctx.stroke();

  // Gövde / Üniforma ceketi
  ctx.fillStyle = style === 'militia' ? '#7c6f5b' : pal.coat;
  ctx.beginPath();
  ctx.roundRect(-4 * s, -7 * s + crouch, 8 * s, 10.5 * s - crouch * 0.4, 2 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.lineWidth = 0.8 * s;
  ctx.stroke();

  // Beyaz çapraz fişeklik kayışı (Napolyon imzası!)
  if (style !== 'militia') {
    ctx.strokeStyle = pal.trim;
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(-3.2 * s, -6 * s + crouch);
    ctx.lineTo(3.2 * s, 2 * s + crouch * 0.5);
    ctx.moveTo(3.2 * s, -6 * s + crouch);
    ctx.lineTo(-3.2 * s, 2 * s + crouch * 0.5);
    ctx.stroke();
  }

  // Baş (ten rengi)
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(0, -10.5 * s + crouch, 3.1 * s, 0, Math.PI * 2);
  ctx.fill();

  // Şapka / Şako / Pickelhaube
  if (style === 'militia') {
    // Geniş kenarlı kasket/şapka
    ctx.fillStyle = '#4a3f35';
    ctx.fillRect(-4.5 * s, -13.5 * s + crouch, 9 * s, 2.2 * s);
    ctx.fillRect(-2.8 * s, -15.5 * s + crouch, 5.6 * s, 2.5 * s);
  } else if (style === 'rifled') {
    // Geç dönem sivri miğfer / modern kepi
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, -12.5 * s + crouch, 3.5 * s, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.moveTo(0, -18.5 * s + crouch);
    ctx.lineTo(-1.3 * s, -15.2 * s + crouch);
    ctx.lineTo(1.3 * s, -15.2 * s + crouch);
    ctx.closePath();
    ctx.fill();
  } else {
    // Klasik silindirik Napolyon Şakosu + tüy (plume)
    ctx.fillStyle = '#111827';
    ctx.fillRect(-3.3 * s, -17 * s + crouch, 6.6 * s, 4.8 * s);
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(-3.6 * s, -13 * s + crouch, 7.2 * s, 1 * s);
    // Şako tüyü
    ctx.fillStyle = pal.plume;
    ctx.beginPath();
    ctx.ellipse(1.5 * s, -18.2 * s + crouch, 1.3 * s, 2.3 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tüfek & Süngü
  ctx.strokeStyle = '#5c3a21';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  if (style === 'kneeling') {
    // Nişan almış yatay tüfek
    ctx.moveTo(-2 * s, -3 * s + crouch);
    ctx.lineTo(11 * s, -4.5 * s + crouch);
  } else {
    // Omuzda/hazır çapraz tüfek
    ctx.moveTo(-2 * s, 2 * s);
    ctx.lineTo(8.5 * s, -11 * s);
  }
  ctx.stroke();

  // Parlak çelik süngü ucu
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.1 * s;
  ctx.beginPath();
  if (style === 'kneeling') {
    ctx.moveTo(11 * s, -4.5 * s + crouch);
    ctx.lineTo(14.5 * s, -4.8 * s + crouch);
  } else {
    ctx.moveTo(8.5 * s, -11 * s);
    ctx.lineTo(11.5 * s, -15.5 * s);
  }
  ctx.stroke();

  ctx.restore();
}

function drawInfantryFormation(
  ctx: CanvasRenderingContext2D,
  pal: UniformPalette,
  scale: number,
  facing: number,
  typeId: string,
  tier = 1
): void {
  const isMilitia = typeId.includes('militia') || typeId === 'national_guard';
  const style = isMilitia ? 'militia' : tier >= 3 ? 'rifled' : 'line';
  const guardPal = tier >= 4 ? { ...pal, trim: '#facc15', plume: '#fde047' } : pal;
  if (isMilitia && tier < 3) {
    drawSoldier(ctx, -6 * scale, 1 * scale, scale * 0.9, guardPal, facing, 'militia');
    drawSoldier(ctx, 6 * scale, 2 * scale, scale * 0.9, guardPal, facing, 'militia');
  } else {
    drawSoldier(ctx, 0, -2 * scale, scale * 0.85, guardPal, facing, style);
    drawSoldier(ctx, -8.5 * scale, 2.5 * scale, scale * 0.88, guardPal, facing, style);
    drawSoldier(ctx, 8.5 * scale, 2.5 * scale, scale * 0.88, guardPal, facing, style);
  }
}

function drawSkirmishers(
  ctx: CanvasRenderingContext2D,
  pal: UniformPalette,
  scale: number,
  facing: number,
  tier = 1
): void {
  const darkPal: UniformPalette = { ...pal, coat: tier >= 4 ? '#14532d' : '#264532', trim: tier >= 3 ? '#facc15' : pal.trim };
  drawSoldier(ctx, -6 * scale, -1 * scale, scale * 0.86, darkPal, facing, tier >= 3 ? 'rifled' : 'line');
  drawSoldier(ctx, 6 * scale, 3 * scale, scale * 0.88, darkPal, facing, 'kneeling');
}

function drawCavalry(
  ctx: CanvasRenderingContext2D,
  pal: UniformPalette,
  scale: number,
  facing: number,
  isHeavy: boolean,
  tier = 1
): void {
  const effectivePal = tier >= 4 ? { ...pal, plume: '#fde047', flag: '#d97706' } : pal;
  void effectivePal;
  ctx.save();
  ctx.scale(facing, 1);
  const s = scale;

  // At gövdesi (kahverengi veya doru at)
  const horseColor = isHeavy ? '#4a2e1b' : '#784421';
  const maneColor = '#1c120c';

  // At bacakları (hareketli duruş)
  ctx.strokeStyle = horseColor;
  ctx.lineWidth = 2.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8 * s, 2 * s);
  ctx.lineTo(-12 * s, 10.5 * s);
  ctx.moveTo(-5 * s, 2 * s);
  ctx.lineTo(-6 * s, 11 * s);
  ctx.moveTo(6 * s, 2 * s);
  ctx.lineTo(10 * s, 10.5 * s);
  ctx.moveTo(8 * s, 1 * s);
  ctx.lineTo(13 * s, 7.5 * s);
  ctx.stroke();

  // At kuyruğu
  ctx.strokeStyle = maneColor;
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath();
  ctx.moveTo(-10 * s, -1 * s);
  ctx.quadraticCurveTo(-16 * s, 1 * s, -15 * s, 7 * s);
  ctx.stroke();

  // At gövde ovali
  ctx.fillStyle = horseColor;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11.5 * s, 5.5 * s, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.6)';
  ctx.lineWidth = 0.9 * s;
  ctx.stroke();

  // At boynu ve başı
  ctx.beginPath();
  ctx.moveTo(7 * s, -2 * s);
  ctx.lineTo(13 * s, -10.5 * s);
  ctx.lineTo(18 * s, -8 * s);
  ctx.lineTo(16.5 * s, -5.5 * s);
  ctx.lineTo(11.5 * s, -4 * s);
  ctx.lineTo(10 * s, 2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Eyer örtüsü (ülke renginde)
  ctx.fillStyle = pal.flag;
  ctx.fillRect(-5 * s, -5 * s, 9 * s, 5.5 * s);

  // Süvari binici
  ctx.fillStyle = isHeavy ? '#cbd5e1' : pal.coat; // Ağır süvaride çelik göğüs zırhı (cuirass)
  ctx.beginPath();
  ctx.roundRect(-4 * s, -14 * s, 7.5 * s, 9.5 * s, 2 * s);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9 * s;
  ctx.stroke();

  // Binici başı & miğferi
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(0, -17 * s, 2.8 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isHeavy ? '#94a3b8' : '#111827';
  ctx.beginPath();
  ctx.arc(0, -18.5 * s, 3.2 * s, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = pal.plume;
  ctx.beginPath();
  ctx.ellipse(-2.5 * s, -20 * s, 3 * s, 1.4 * s, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Havaya kalkmış parlayan süvari kılıcı!
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(3 * s, -11 * s);
  ctx.quadraticCurveTo(10 * s, -18 * s, 14 * s, -23 * s);
  ctx.stroke();

  ctx.restore();
}

function drawArtillery(
  ctx: CanvasRenderingContext2D,
  pal: UniformPalette,
  scale: number,
  facing: number,
  isSteel: boolean,
  tier = 1
): void {
  ctx.save();
  const s = scale * (tier >= 4 ? 1.08 : 1.0);

  // Topçu neferi (topun arkasında)
  drawSoldier(ctx, -facing * 9 * s, 1 * s, s * 0.82, pal, facing, 'line');

  ctx.scale(facing, 1);

  // Top kundağı (ahşap gövde)
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = 3.5 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10 * s, 9 * s);
  ctx.lineTo(4 * s, 1 * s);
  ctx.stroke();

  // Top namlusu (Pirinç veya Çağ III Koyu Çelik)
  ctx.fillStyle = isSteel ? '#334155' : '#ca9a38';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1 * s;
  ctx.beginPath();
  ctx.moveTo(-3 * s, -3 * s);
  ctx.lineTo(15 * s, -5.5 * s);
  ctx.lineTo(15 * s, -1.5 * s);
  ctx.lineTo(-3 * s, 2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Büyük parmaklıklı ahşap top tekerleği
  const wx = 3 * s;
  const wy = 4 * s;
  const wr = 7.5 * s;
  ctx.strokeStyle = '#4a2e16';
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath();
  ctx.arc(wx, wy, wr, 0, Math.PI * 2);
  ctx.stroke();

  // Tekerlek parmaklıkları
  ctx.lineWidth = 1.1 * s;
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr);
    ctx.stroke();
  }
  ctx.fillStyle = '#d4af37';
  ctx.beginPath();
  ctx.arc(wx, wy, 1.8 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawSupplyWagon(
  ctx: CanvasRenderingContext2D,
  pal: UniformPalette,
  scale: number,
  facing: number
): void {
  ctx.save();
  ctx.scale(facing, 1);
  const s = scale;

  // Bez tenteli üst gövde
  ctx.fillStyle = '#e7dfd0';
  ctx.strokeStyle = '#5c4d3c';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.roundRect(-12 * s, -10 * s, 22 * s, 13 * s, [7 * s, 7 * s, 2 * s, 2 * s]);
  ctx.fill();
  ctx.stroke();

  // Ahşap kasa
  ctx.fillStyle = '#7c4d26';
  ctx.fillRect(-13 * s, 0, 24 * s, 5.5 * s);
  ctx.strokeRect(-13 * s, 0, 24 * s, 5.5 * s);

  // Ülke ikmal bandı
  ctx.fillStyle = pal.flag;
  ctx.fillRect(-6 * s, -7 * s, 10 * s, 4 * s);

  // 2 tekerlek
  for (const wx of [-8 * s, 6 * s]) {
    ctx.strokeStyle = '#3b2412';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.arc(wx, 6.5 * s, 4.8 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#d4af37';
    ctx.beginPath();
    ctx.arc(wx, 6.5 * s, 1.3 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawNavalShip(
  ctx: CanvasRenderingContext2D,
  pal: UniformPalette,
  scale: number,
  facing: number,
  typeId: string,
  tier = 1
): void {
  ctx.save();
  ctx.scale(facing, 1);
  const s = scale * (tier >= 4 ? 1.08 : 1.0);
  const isIronclad = tier >= 3 || typeId.includes('ironclad') || typeId.includes('steam');
  const isHeavy = typeId.includes('ship_of') || typeId.includes('battleship') || typeId.includes('royal_ironclad');

  // Su köpüğü izi
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(-19 * s, 9 * s);
  ctx.quadraticCurveTo(0, 12 * s, 19 * s, 8 * s);
  ctx.stroke();

  // Gemi gövdesi
  ctx.fillStyle = isIronclad ? '#334155' : '#6b4226';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(-16 * s, 1 * s);
  ctx.lineTo(15 * s, 1 * s);
  ctx.lineTo(19 * s, -2 * s);
  ctx.lineTo(13 * s, 9 * s);
  ctx.lineTo(-13 * s, 9 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top lombozları / zırh şeridi
  ctx.fillStyle = isIronclad ? '#94a3b8' : '#e2b75b';
  ctx.fillRect(-12 * s, 3.2 * s, 24 * s, 2.2 * s);

  if (isIronclad) {
    // Buharlı Zırhlı: demir baca + zırhlı taret + duman
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-5 * s, -12 * s, 4.5 * s, 13 * s);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.roundRect(2 * s, -5 * s, 9 * s, 6 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
    // Baca dumanı
    ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.beginPath();
    ctx.arc(-5 * s, -15 * s, 3.2 * s, 0, Math.PI * 2);
    ctx.arc(-9 * s, -18 * s, 4 * s, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Yelkenli Savaş Gemisi: 2 veya 3 direk + şişkin beyaz yelkenler
    const masts = isHeavy ? [-8, 0, 8] : [-5, 5];
    for (const mx of masts) {
      const h = mx === 0 || (!isHeavy && mx === 5) ? 20 : 16;
      ctx.strokeStyle = '#3b2412';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(mx * s, 1 * s);
      ctx.lineTo(mx * s, -h * s);
      ctx.stroke();

      // Şişkin beyaz yelken
      ctx.fillStyle = '#f8f5ec';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8 * s;
      ctx.beginPath();
      ctx.moveTo(mx * s, -(h - 2) * s);
      ctx.quadraticCurveTo((mx + 6.5) * s, -(h * 0.5) * s, mx * s, -2 * s);
      ctx.lineTo((mx - 3) * s, -3 * s);
      ctx.quadraticCurveTo((mx + 2) * s, -(h * 0.5) * s, (mx - 2.5) * s, -(h - 2) * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Gemi bayrağı
  ctx.fillStyle = pal.flag;
  ctx.beginPath();
  ctx.moveTo(-14 * s, 1 * s);
  ctx.lineTo(-14 * s, -10 * s);
  ctx.lineTo(-22 * s, -8 * s);
  ctx.lineTo(-14 * s, -5 * s);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawBannerFlag(
  ctx: CanvasRenderingContext2D,
  pal: UniformPalette,
  scale: number,
  facing: number,
  unit: Unit,
  nowMs = 0,
  phase = 0
): void {
  const fw = Math.max(9.5, 12.5 * scale);
  const fh = Math.max(6.2, 8.2 * scale);
  const fx = -facing * 14 * scale - (facing > 0 ? fw : 0);
  const fy = -22 * scale;

  // Rüzgârda hafifçe dalgalanan gerçekçi 1806 ulus bayrağı
  ctx.save();
  if (nowMs > 0) {
    const flutter = Math.sin(nowMs * 0.0052 + phase) * 0.065;
    ctx.translate(fx, fy + fh);
    ctx.transform(1, flutter, 0, 1, 0, 0);
    ctx.translate(-fx, -(fy + fh));
  }
  drawNationalFlag(ctx, unit.nationId, pal.flag, fx, fy, fw, fh, true);
  ctx.restore();

  // İkmal durumu noktası (bayrak direğinin hemen altında)
  const supColor =
    unit.supplyStatus === 'green' ? '#4ade80' : unit.supplyStatus === 'yellow' ? '#facc15' : '#ef4444';
  ctx.beginPath();
  ctx.arc(fx, fy - 3.2 * scale, 2.8 * scale, 0, Math.PI * 2);
  ctx.fillStyle = supColor;
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.0 * scale;
  ctx.stroke();
}
