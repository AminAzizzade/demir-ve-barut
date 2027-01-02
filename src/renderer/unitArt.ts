import { Unit } from '../core/types.js';
import { NATIONS } from '../data/nations.js';
import { UNIT_TYPES } from '../data/units.js';
import { getGeneralDef } from '../data/generals.js';
import { getUnitRank } from '../core/systems/combat.js';
import { drawNationalFlag } from './mapSprites.js';
import { REGIMENTS, UnitPoseState } from './regiments.js';
import { drawCached } from './spriteCache.js';

/** Gövde, gemi direkleri ve etiketler bu kutudan taşmaz */
const BODY_BOX = { left: 75, right: 75, top: 75, bottom: 45 };
const STATUS_BOX = { left: 75, right: 75, top: 60, bottom: 45 };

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
    baseRing: isFriendly ? '#71b5d7' : flag,
  };
}

export interface UnitVisualAnim {
  chargeTurn?: number;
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
  statusOffsetX?: number;
  visualHp?: number;
  deadFade?: number; // 0..1 when dying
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
  const facing = anim?.attackFacing ?? facingOverride ?? (isFriendly ? -1 : 1);
  const nowMs = anim?.nowMs ?? 0;
  const phase = unitPhase(unit.id);
  const isNaval = def.unitClass === 'naval' || Boolean(unit.embarked);

  ctx.save();
  ctx.translate(cx, cy);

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

  const moving = anim?.isMarching || marchBob !== 0;
  const posePhase: UnitPoseState['phase'] =
    anim?.attackProgress !== undefined && anim.attackProgress >= 0
      ? 'attack'
      : moving
        ? 'march'
        : 'idle';
  const isActiveAnim = posePhase !== 'idle';
  const canWaveFlag = isFriendly && unit.mpLeft > 0 && !unit.hasAttacked && nowMs > 0;
  const flagNowMs = isActiveAnim || canWaveFlag ? nowMs : 0;
  const bodyNowMs = isActiveAnim ? nowMs : 0;

  // Duran birliğin görünüşü bunlar değişmedikçe aynıdır
  const sig = `${JSON.stringify(unit)}|${isFriendly}|${isWarEnemy}|${facing}`;
  const paintBody = (ctx: CanvasRenderingContext2D): void => {
    // 2) Kare Düzeni görsel formasyon çerçevesi
    if (unit.stance === 'square') {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.8 * scale;
      ctx.setLineDash([4 * scale, 2.5 * scale]);
      ctx.strokeRect(-18 * scale, -12 * scale, 36 * scale, 26 * scale);
      ctx.setLineDash([]);
    }

    // 3) Yumuşak 3B radyal zemin gölgesi + ulus renkli şık kaide halkası
    // 3) Hizli 2 katmanli zemin golgesi (per-unit createRadialGradient/shadowBlur yok -> 60 FPS!)
    if (!isNaval) {
      ctx.beginPath();
      ctx.ellipse(0, 12 * scale, 19.5 * scale, 8.2 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = isWarEnemy ? 'rgba(185, 28, 28, 0.28)' : 'rgba(8, 12, 22, 0.28)';
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(0, 11 * scale, 16.5 * scale, 6.8 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = exhausted ? 'rgba(30, 41, 59, 0.45)' : 'rgba(15, 23, 42, 0.36)';
      ctx.fill();
      ctx.strokeStyle = exhausted
        ? '#94a3b8'
        : isFriendly
          ? '#71b5d7'
          : isWarEnemy
            ? '#c65340'
            : pal.flag;
      ctx.lineWidth = (isWarEnemy ? 1.35 : 1.1) * scale;
      ctx.stroke();
    }

    if (exhausted) {
      ctx.globalAlpha = 0.7;
    }

    // 4) Birim sınıfına göre gerçek asker / atlı / topçu / donanma çizimi (boşta sadece oynanmamış dost birimin bayrağı sallanır)
    ctx.save();
    const totalBob = moving && isNaval ? Math.tanh(marchBob) * 0.14 : 0;
    const totalTilt = isActiveAnim ? (isNaval ? 0.006 * Math.tanh((anim?.tilt ?? 0) * 10) : (anim?.tilt ?? 0)) : 0;
    if (totalBob !== 0) {
      ctx.translate(0, -totalBob * scale);
    }
    if (totalTilt !== 0) {
      ctx.rotate(totalTilt);
    }
    const poseT =
      posePhase === 'attack'
        ? anim!.attackProgress!
        : posePhase === 'march'
          ? anim?.marchPhase ?? nowMs * 0.014
          : 0;

    REGIMENTS.drawArticulatedUnit(ctx, unit, isFriendly, scale * 1.12, {
      phase: posePhase,
      chargeTurn: anim?.chargeTurn,
      t: poseT,
      nowMs: bodyNowMs,
      seed: phase,
      facing,
      travelPx: anim?.travelPx,
      stride:
        moving && anim?.travelPx !== undefined && !isNaval && def.unitClass !== 'cavalry'
          ? anim.travelPx /
            (16 *
              1.12 *
              Math.max(0.01, scale) *
              (unit.nationId === 'ottoman' && def.unitClass === 'infantry'
                ? [1, 0.93, 0.962, 0.995, 1.03][def.tier ?? 1] ?? 0.96
                : def.unitClass === 'skirmisher' || def.isElite
                  ? 1.02
                  : def.unitClass === 'artillery'
                    ? 0.92
                    : 0.96))
          : anim?.stride,
      weight: anim?.weight,
      dirX: anim?.dirX,
      dirY: anim?.dirY,
    });

    ctx.restore();

    ctx.globalAlpha = 1;
  };
  if (isActiveAnim) paintBody(ctx);
  else drawCached(ctx, `birlik:${unit.id}`, sig, scale, BODY_BOX, paintBody);

  // 5) Dalgalanan ulus sancağı (gemiler kendi kıç sancaklarını çizer) + ikmal noktası + XP Veteran yıldızı
  if (!isNaval) drawBannerFlag(ctx, pal, scale, facing, unit, flagNowMs, phase);

  ctx.translate(anim?.statusOffsetX ?? 0, 0);
  const attacking = def.unitClass === 'cavalry' && posePhase === 'attack';
  const paintStatus = (ctx: CanvasRenderingContext2D): void => {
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
    const tier = def.tier ?? 1;
    if (tier >= 2 && !(def.unitClass === 'cavalry' && posePhase === 'attack')) {
      const roman = tier === 2 ? 'II' : tier === 3 ? 'III' : 'IV';
      const wide =
        isNaval || def.unitClass === 'infantry' || def.unitClass === 'cavalry' || def.unitClass === 'artillery';
      const tx = facing * (wide ? 25 : 13) * scale;
      const ty = (wide ? 17.5 : 8) * scale;
      ctx.fillStyle = tier === 4 ? 'rgba(180, 120, 12, 0.92)' : 'rgba(15, 23, 42, 0.85)';
      ctx.beginPath();
      ctx.roundRect(tx - (wide ? 5 : 7) * scale, ty - 4.5 * scale, (wide ? 10 : 14) * scale, 9 * scale, 3);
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
    const barH = Math.max(3.4, 2.3 * scale);
    const bx = -barW / 2 + 3.5 * scale;
    const by = 15.5 * scale;
    const displayHp = anim?.visualHp !== undefined ? anim.visualHp : unit.hp;
    const hpRatio = Math.max(0, Math.min(1, displayHp / Math.max(1, unit.maxHp)));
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
      hpGrad.addColorStop(0, '#88e2ab');
      hpGrad.addColorStop(1, '#27966e');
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
    ctx.fillStyle = '#71b5d7';
    ctx.fillRect(bx, by + barH + 1.1, barW * moraleRatio, barH * 0.65);

    // Sol uçta ulus renkli mini sınıf rozeti
    const badgeR = Math.max(4.4, 3.85 * scale);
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
    ctx.font = `800 ${Math.max(6.2, 5.3 * scale)}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(classBadgeIcon(def.unitClass, unit.embarked), badgeX, badgeY + 0.3);
  };
  drawCached(ctx, `durum:${unit.id}`, `${sig}|${anim?.visualHp}|${attacking}|${isSelected}`, scale, STATUS_BOX, paintStatus);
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
  const naval = unit.embarked || UNIT_TYPES[unit.typeId]?.unitClass === 'naval';
  const fx =
    -facing * (naval ? (unit.embarked ? 13 : 19) : UNIT_TYPES[unit.typeId]?.unitClass === 'infantry' ? 18 : 14) * scale -
    (facing > 0 ? fw : 0);
  const fy = (naval ? -26 : -22) * scale;
  const pole = facing > 0 ? fx + fw : fx;
  ctx.fillStyle = '#4a301b';
  ctx.fillRect(pole - 0.52 * scale, fy - 2 * scale, 1.04 * scale, 29 * scale);
  ctx.fillStyle = '#ebbd64';
  ctx.fillRect(pole - 0.36 * scale, fy - 2 * scale, 0.32 * scale, 29 * scale);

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
    unit.supplyStatus === 'green' ? '#88e2ab' : unit.supplyStatus === 'yellow' ? '#facc15' : '#ef4444';
  ctx.beginPath();
  ctx.arc(pole, fy - 2 * scale, 1.55 * scale, 0, Math.PI * 2);
  ctx.fillStyle = supColor;
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.55 * scale;
  ctx.stroke();
}
