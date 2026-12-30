import { Unit } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { getGeneralDef } from '../data/generals.js';
import { getUnitRank } from '../core/systems/combat.js';
import { drawNationalFlag } from './mapSprites.js';
import { drawArticulatedUnit, UnitPoseState } from './unitModels.js';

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
  isMarching?: boolean;
  marchPhase?: number;
  travelPx?: number;
  stride?: number;
  weight?: number;
  dirX?: number;
  dirY?: number;
  attackProgress?: number; // 0..1 when actively attacking
  attackFacing?: 1 | -1;
  visualHp?: number;
  deadFade?: number; // 0..1 when dying
}

function unitPhase(unitId: string): number {
  let h = 0;
  for (let i = 0; i < unitId.length; i++) h = (h * 31 + unitId.charCodeAt(i)) | 0;
  return (Math.abs(h) % 628) / 100;
}

function classBadgeIcon(unitClass: string, embarked?: boolean): string {
  if (unitClass === 'naval' || embarked) return 'âš“';
  if (unitClass === 'cavalry') return 'â™';
  if (unitClass === 'artillery') return 'â—';
  if (unitClass === 'skirmisher') return 'âœ¦';
  if (unitClass === 'depot') return 'â– ';
  return 'âš”';
}

/**
 * Harita Ã¼zerinde gerÃ§ekÃ§i 19. yy Napolyon minyatÃ¼r ordusu Ã§izer.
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
  const facing = anim?.attackFacing ?? facingOverride ?? (isFriendly ? -1 : 1);
  const nowMs = anim?.nowMs ?? 0;
  const phase = unitPhase(unit.id);
  const isNaval = def.unitClass === 'naval' || Boolean(unit.embarked);
  const hitFlash = anim?.hitFlash ?? 0;
  const shakeX = (anim?.shakeX ?? 0) * scale;

  ctx.save();
  ctx.translate(cx + shakeX, cy);

  // 1) SaldÄ±rÄ±labilir hedef halkasÄ± veya seÃ§im halkasÄ± (canlÄ± nabÄ±z animasyonlu)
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

  // 1b) Deniz birimleri iÃ§in animasyonlu su dalgasÄ± halkasÄ±
  if (isNaval && nowMs > 0) {
    const wave = (nowMs * 0.00055 + phase * 0.16) % 1;
    ctx.beginPath();
    ctx.ellipse(0, 11.5 * scale, (15 + wave * 11) * scale, (5.5 + wave * 4.5) * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(224, 242, 254, ${((1 - wave) * 0.45).toFixed(2)})`;
    ctx.lineWidth = 1.4 * scale;
    ctx.stroke();
  }

  // 2) Kare DÃ¼zeni gÃ¶rsel formasyon Ã§erÃ§evesi
  if (unit.stance === 'square') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.8 * scale;
    ctx.setLineDash([4 * scale, 2.5 * scale]);
    ctx.strokeRect(-18 * scale, -12 * scale, 36 * scale, 26 * scale);
    ctx.setLineDash([]);
  }

  // 3) YumuÅŸak 3B radyal zemin gÃ¶lgesi + ulus renkli ÅŸÄ±k kaide halkasÄ±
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

  // 4) Birim sÄ±nÄ±fÄ±na gÃ¶re gerÃ§ek asker / atlÄ± / topÃ§u / donanma Ã§izimi + canlÄ± bekleme & yÃ¼rÃ¼yÃ¼ÅŸ animasyonu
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
  // Eklemli 2.5B Asker / SÃ¼vari / TopÃ§u / Donanma / Ä°kmal Ã‡izimi (Ã¼lke Ã¼niformalÄ±, canlÄ± yÃ¼rÃ¼yÃ¼ÅŸ & vuruÅŸ!)
  const posePhase: UnitPoseState['phase'] =
    anim?.attackProgress !== undefined && anim.attackProgress >= 0
      ? 'attack'
      : anim?.isMarching || marchBob !== 0
        ? 'march'
        : 'idle';
  const poseT =
    posePhase === 'attack'
      ? anim!.attackProgress!
      : posePhase === 'march'
        ? anim?.marchPhase ?? nowMs * 0.014
        : nowMs * 0.003;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
  ctx.shadowBlur = 3.5 * scale;
  ctx.shadowOffsetY = 1.8 * scale;
  drawArticulatedUnit(ctx, unit, isFriendly, scale * 1.12, {
    phase: posePhase,
    t: poseT,
    nowMs,
    seed: phase,
    facing,
    travelPx: anim?.travelPx,
    stride: anim?.stride,
    weight: anim?.weight,
    dirX: anim?.dirX,
    dirY: anim?.dirY,
  });
  ctx.restore();

  // Hasar anÄ±nda parlak kÄ±rmÄ±zÄ±-beyaz darbe parlamasÄ±
  if (hitFlash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, -6 * scale, 18 * scale, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 110, 90, ${(hitFlash * 0.52).toFixed(2)})`;
    ctx.fill();
  }
  ctx.restore();

  ctx.globalAlpha = 1;

  // 5) Dalgalanan ulus sancaÄŸÄ± + ikmal noktasÄ± + XP Veteran yÄ±ldÄ±zÄ±
  drawBannerFlag(ctx, pal, scale, facing, unit, nowMs, phase);

  const rank = getUnitRank(unit.xp ?? 0);
  if (rank.index > 0) {
    const stars = 'â˜…'.repeat(rank.index);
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
  const tier = def.tier ?? 1;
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
    ctx.fillText('â¬† YÃœK', 0, -17 * scale);
  }

  // 6) DuruÅŸ / Bozgun etiketi + Sade Yuvarlak AltÄ±n General NiÅŸanÄ± (seÃ§ili/yakÄ±n zoomda ince isim)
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
    ctx.fillText('â˜…', gx, gy + 0.4 * scale);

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
    const badge = unit.routedTurns > 0 ? 'BOZGUN' : unit.stance === 'square' ? 'KARE' : 'YÃœRÃœYÃœÅ';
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

  // 7) Modern KapsÃ¼l HP & Moral barÄ± + SÄ±nÄ±f Rozeti (European War 6 stili)
  const barW = 32 * scale;
  const barH = Math.max(3.4, 4.0 * scale);
  const bx = -barW / 2 + 3.5 * scale;
  const by = 15.5 * scale;
  const displayHp = anim?.visualHp !== undefined ? anim.visualHp : unit.hp;
  const hpRatio = Math.max(0, Math.min(1, displayHp / Math.max(1, unit.maxHp)));
  const moraleRatio = Math.max(0, Math.min(1, unit.morale / Math.max(1, unit.maxMorale)));

  // Koyu yuvarlatÄ±lmÄ±ÅŸ Ã§erÃ§eve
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

  // Ä°nce bÃ¶lme Ã§izgileri (%25/%50/%75)
  ctx.fillStyle = 'rgba(10, 15, 26, 0.45)';
  for (let k = 1; k <= 3; k++) {
    ctx.fillRect(bx + (barW * k) / 4, by, 0.7, barH);
  }

  // Moral barÄ±
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(bx, by + barH + 1.1, barW * moraleRatio, barH * 0.65);

  // Sol uÃ§ta ulus renkli mini sÄ±nÄ±f rozeti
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

  // RÃ¼zgÃ¢rda hafifÃ§e dalgalanan gerÃ§ekÃ§i 1806 ulus bayraÄŸÄ±
  ctx.save();
  if (nowMs > 0) {
    const flutter = Math.sin(nowMs * 0.0052 + phase) * 0.065;
    ctx.translate(fx, fy + fh);
    ctx.transform(1, flutter, 0, 1, 0, 0);
    ctx.translate(-fx, -(fy + fh));
  }
  drawNationalFlag(ctx, unit.nationId, pal.flag, fx, fy, fw, fh, true);
  ctx.restore();

  // Ä°kmal durumu noktasÄ± (bayrak direÄŸinin hemen altÄ±nda)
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
