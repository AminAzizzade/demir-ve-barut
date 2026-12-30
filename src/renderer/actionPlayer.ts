export type AnimSpeed = 0 | 1 | 2;

export const ANIM_SPEED_KEY = 'demir_barut_anim_speed_v1';

export const sat = (x: number): number => Math.max(0, Math.min(1, x));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Altıgen merkez aralığı (pointy-top hexSize=42 => sqrt(3)*42 ≈ 72.75 px) ve 76 px referans ölçeği */
export const HEX_CENTER_SPACING = Math.sqrt(3) * 42;
export const SPACING_SCALE = HEX_CENTER_SPACING / 76;

export const MARCH_MS_PER_HEX: Record<string, number> = {
  cavalry: 490,
  infantry: 860,
  skirmisher: 860,
  depot: 860,
  artillery: 670,
  naval: 680,
};

export interface StrikeTiming {
  ms: number;
  release: number;
  contact: number;
  flashes: Array<{ start: number; end: number; offsetFactor: number }>;
  small: boolean;
  isSword: boolean;
  isShip: boolean;
}

export function getStrikeTiming(unitClass: string): StrikeTiming {
  if (unitClass === 'cavalry') {
    return { ms: 1130, release: 0.27, contact: 0.49, flashes: [], small: false, isSword: true, isShip: false };
  }
  if (unitClass === 'artillery') {
    return {
      ms: 1350,
      release: 0.24,
      contact: 0.34,
      flashes: [{ start: 0.24, end: 0.34, offsetFactor: 0 }],
      small: false,
      isSword: false,
      isShip: false,
    };
  }
  if (unitClass === 'naval') {
    return {
      ms: 1630,
      release: 0.16,
      contact: 0.365,
      flashes: [
        { start: 0.16, end: 0.25, offsetFactor: -1 },
        { start: 0.275, end: 0.365, offsetFactor: 0 },
        { start: 0.39, end: 0.48, offsetFactor: 1 },
      ],
      small: false,
      isSword: false,
      isShip: true,
    };
  }
  // Piyade & Avcı (tüfek yaylım ateşi)
  return {
    ms: 1050,
    release: 0.34,
    contact: 0.415,
    flashes: [{ start: 0.34, end: 0.415, offsetFactor: 0 }],
    small: true,
    isSword: false,
    isShip: false,
  };
}

export function readAnimSpeed(): AnimSpeed {
  try {
    const raw = localStorage.getItem(ANIM_SPEED_KEY);
    if (raw === '0' || raw === '1' || raw === '2') return Number(raw) as AnimSpeed;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return 0;
  }
  return 1;
}

export function saveAnimSpeed(v: AnimSpeed): void {
  try {
    localStorage.setItem(ANIM_SPEED_KEY, String(v));
  } catch {
    // ignore
  }
}

export interface RouteSample {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * Yumuşatılmış köşeli rota interpolasyonu (routePoint):
 * Başlangıç ve son yavaş, ara altıgenlerde kesintisiz ve akıcı yönelim.
 */
export function routePoint(path: Array<{ x: number; y: number }>, z: number): RouteSample {
  const sample = (f: number) => {
    const clamped = Math.max(0, Math.min(path.length - 1, f));
    const i = Math.min(Math.floor(clamped), Math.max(0, path.length - 2));
    const a = path[i];
    const b = path[Math.min(path.length - 1, i + 1)];
    const u = clamped - i;
    return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u) };
  };
  const a = sample(z);
  const b = sample(z - 0.23);
  const c = sample(z + 0.23);
  const s = Math.sin(Math.PI * sat(Math.min(z, path.length - 1 - z) / 0.23) * 0.5) ** 2;
  const dx = c.x - b.x;
  const dy = c.y - b.y;
  const d = Math.hypot(dx, dy) || 1;
  return {
    x: a.x + s * (b.x + c.x - 2 * a.x) * 0.22,
    y: a.y + s * (b.y + c.y - 2 * a.y) * 0.22,
    dx: dx / d,
    dy: dy / d,
  };
}

export interface ShipWakePoint {
  x: number;
  y: number;
  dx: number;
  dy: number;
  t: number;
}

export type ParticleKind = 'smoke' | 'dust' | 'spark' | 'stone' | 'foam' | 'spray';

export interface CombatParticle {
  kind: ParticleKind;
  x: number;
  y: number;
  birth: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
}

export interface LocalMuzzleFlash {
  x: number;
  y: number;
  ex: number;
  ey: number;
  start: number;
  end: number;
  small: boolean;
  launched?: boolean;
  hit?: boolean;
}

export interface ActionItem<TView> {
  ms: number;
  contact?: number;
  view: TView;
  apply: () => void;
}

export interface ActionPlayer<TView> {
  tick: (now: number) => void;
  run: (actions: ActionItem<TView>[]) => Promise<boolean>;
  readonly busy: boolean;
}

/**
 * Tek animasyon döngüsüne bağlı deterministik eylem oynatıcısı (createActionPlayer).
 * - Hız 0 (Kapalı) veya sekme gizliyken anında contact + bitiş uygulanır, oyun sonucu değişmez.
 * - apply() her aksiyonda tam 1 kez çağrılır (düşük FPS'te bile çifte hasar oluşmaz).
 */
export function createActionPlayer<TView>(opts: {
  lock: (locked: boolean) => void;
  paint: (view: TView, t: number, applied: boolean, now: number) => void;
  clear: () => void;
  speed?: () => number;
}): ActionPlayer<TView> {
  const getSpeed = opts.speed ?? (() => 1);
  let active: {
    ms: number;
    contact: number;
    view: TView;
    apply: () => void;
    last: number;
    elapsed: number;
    applied: boolean;
    resolve: () => void;
    reject: (err: unknown) => void;
  } | null = null;
  let running = false;

  function tick(now: number): void {
    const a = active;
    if (!a) return;
    try {
      const rate = typeof document !== 'undefined' && document.hidden ? 0 : getSpeed();
      a.elapsed += Math.max(0, now - a.last) * rate;
      a.last = now;
      const t = rate > 0 && a.ms > 0 ? Math.min(1, a.elapsed / a.ms) : 1;
      if (t >= a.contact && !a.applied) {
        a.applied = true;
        a.apply();
      }
      opts.paint(a.view, t, a.applied, now);
      if (t >= 1) {
        active = null;
        a.resolve();
      }
    } catch (error) {
      active = null;
      a.reject(error);
    }
  }

  async function run(actions: ActionItem<TView>[]): Promise<boolean> {
    if (running) return false;
    running = true;
    try {
      opts.lock(true);
      for (const action of actions) {
        await new Promise<void>((resolve, reject) => {
          active = {
            contact: action.contact ?? 1,
            ms: action.ms,
            view: action.view,
            apply: action.apply,
            last: performance.now(),
            elapsed: 0,
            applied: false,
            resolve,
            reject,
          };
          tick(active.last);
        });
      }
      return true;
    } finally {
      active = null;
      running = false;
      try {
        opts.clear();
      } finally {
        opts.lock(false);
      }
    }
  }

  return {
    tick,
    run,
    get busy() {
      return running;
    },
  };
}
