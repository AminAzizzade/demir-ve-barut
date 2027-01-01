/**
 * 2.5B İzometrik Harita Sprite Yükleyici & Gerçekçi 11 Devlet Mini Bayrak Çizicisi
 */

export type MapSpriteKey =
  | 'osmanli7'
  | 'west7'
  | 'north7'
  | 'city_euro_town'
  | 'city_euro_capital'
  | 'city_ottoman_town'
  | 'city_ottoman_capital'
  | 'unit_infantry'
  | 'unit_skirmisher'
  | 'unit_cavalry'
  | 'unit_artillery'
  | 'unit_frigate'
  | 'unit_ship_of_line';

const SPRITE_URLS: Record<MapSpriteKey, string> = {
  osmanli7: '/assets/map_sprites/osmanli7.png?v=1',
  west7: '/assets/map_sprites/west7.png?v=1',
  north7: '/assets/map_sprites/north7.png?v=1',
  city_euro_town: '/assets/map_sprites/city_euro_town.png?v=1',
  city_euro_capital: '/assets/map_sprites/city_euro_capital.png?v=1',
  city_ottoman_town: '/assets/map_sprites/city_ottoman_town.png?v=1',
  city_ottoman_capital: '/assets/map_sprites/city_ottoman_capital.png?v=1',
  unit_infantry: '/assets/map_sprites/unit_infantry.png?v=1',
  unit_skirmisher: '/assets/map_sprites/unit_skirmisher.png?v=1',
  unit_cavalry: '/assets/map_sprites/unit_cavalry.png?v=1',
  unit_artillery: '/assets/map_sprites/unit_artillery.png?v=1',
  unit_frigate: '/assets/map_sprites/unit_frigate.png?v=1',
  unit_ship_of_line: '/assets/map_sprites/unit_ship_of_line.png?v=1',
};

const SPRITE_SVG_FALLBACK: Record<MapSpriteKey, string> = {
  osmanli7: '/assets/map_sprites/osmanli7.png?v=1',
  west7: '/assets/map_sprites/west7.png?v=1',
  north7: '/assets/map_sprites/north7.png?v=1',
  city_euro_town: '/assets/map_sprites/city_euro_town.svg?v=1',
  city_euro_capital: '/assets/map_sprites/city_euro_capital.svg?v=1',
  city_ottoman_town: '/assets/map_sprites/city_ottoman_town.svg?v=1',
  city_ottoman_capital: '/assets/map_sprites/city_ottoman_capital.svg?v=1',
  unit_infantry: '/assets/map_sprites/unit_infantry.svg?v=1',
  unit_skirmisher: '/assets/map_sprites/unit_skirmisher.svg?v=1',
  unit_cavalry: '/assets/map_sprites/unit_cavalry.svg?v=1',
  unit_artillery: '/assets/map_sprites/unit_artillery.svg?v=1',
  unit_frigate: '/assets/map_sprites/unit_frigate.svg?v=1',
  unit_ship_of_line: '/assets/map_sprites/unit_ship_of_line.svg?v=1',
};

interface SpriteEntry {
  img: HTMLImageElement;
  ready: boolean;
}

const cache = new Map<MapSpriteKey, SpriteEntry>();
let onAnyLoaded: (() => void) | null = null;

export function setMapSpritesLoadedCallback(cb: () => void): void {
  onAnyLoaded = cb;
}

export function getMapSprite(key: MapSpriteKey): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let entry = cache.get(key);
  if (!entry) {
    const img = new Image();
    img.decoding = 'async';
    entry = { img, ready: false };
    let triedFallback = false;
    img.onload = () => {
      entry!.ready = true;
      onAnyLoaded?.();
    };
    img.onerror = () => {
      if (!triedFallback) {
        triedFallback = true;
        img.src = SPRITE_SVG_FALLBACK[key];
      }
    };
    img.src = SPRITE_URLS[key];
    cache.set(key, entry);
  }
  return entry.ready && entry.img.naturalWidth > 0 ? entry.img : null;
}

/**
 * 1806 Avrupa devletlerinin gerçekçi mini dikdörtgen ulus bayrağını (direkli) çizer.
 */
export function drawNationalFlag(
  ctx: CanvasRenderingContext2D,
  nationId: string,
  fallbackColor: string,
  x: number,
  y: number,
  w: number,
  h: number,
  withPole = true
): void {
  ctx.save();
  if (withPole) {
    ctx.strokeStyle = '#1e2530';
    ctx.lineWidth = Math.max(1.1, w * 0.09);
    ctx.beginPath();
    ctx.moveTo(x, y + h * 1.9);
    ctx.lineTo(x, y - h * 0.12);
    ctx.stroke();
    // Altın alem topuzu
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(x, y - h * 0.15, Math.max(1.2, w * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }

  // Bayrak zemini
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.save();
  ctx.clip();

  switch (nationId) {
    case 'ottoman': {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(x, y, w, h);
      // Hilal & Yıldız
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + w * 0.42, y + h * 0.5, h * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(x + w * 0.48, y + h * 0.5, h * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + w * 0.68, y + h * 0.5, h * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'france': {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(x, y, w / 3, h);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + w / 3, y, w / 3, h);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + (2 * w) / 3, y, w / 3 + 0.5, h);
      break;
    }
    case 'britain': {
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = h * 0.22;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y + h);
      ctx.moveTo(x + w, y);
      ctx.lineTo(x, y + h);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + w * 0.4, y, w * 0.2, h);
      ctx.fillRect(x, y + h * 0.36, w, h * 0.28);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + w * 0.44, y, w * 0.12, h);
      ctx.fillRect(x, y + h * 0.42, w, h * 0.16);
      break;
    }
    case 'prussia': {
      ctx.fillStyle = '#111827';
      ctx.fillRect(x, y, w, h * 0.22);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, y + h * 0.22, w, h * 0.56);
      ctx.fillStyle = '#111827';
      ctx.fillRect(x, y + h * 0.78, w, h * 0.22);
      // Prusya Kartalı silueti
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(x + w * 0.5, y + h * 0.5, h * 0.17, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'austria': {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(x, y, w, h * 0.5);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(x, y + h * 0.5, w, h * 0.5);
      break;
    }
    case 'russia': {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x, y + (2 * h) / 3, w, h / 3 + 0.5);
      break;
    }
    case 'spain': {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x, y, w, h * 0.25);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x, y + h * 0.25, w, h * 0.5);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x, y + h * 0.75, w, h * 0.25);
      break;
    }
    case 'italy': {
      ctx.fillStyle = '#15803d';
      ctx.fillRect(x, y, w / 3, h);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + w / 3, y, w / 3, h);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + (2 * w) / 3, y, w / 3 + 0.5, h);
      break;
    }
    case 'sweden': {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + w * 0.3, y, w * 0.16, h);
      ctx.fillRect(x, y + h * 0.4, w, h * 0.2);
      break;
    }
    case 'rhine': {
      ctx.fillStyle = '#15803d';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(x, y + (2 * h) / 3, w, h / 3 + 0.5);
      break;
    }
    case 'serbia': {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, y + (2 * h) / 3, w, h / 3 + 0.5);
      break;
    }
    default: {
      ctx.fillStyle = fallbackColor;
      ctx.fillRect(x, y, w, h);
      break;
    }
  }

  // Hafif kumaş kıvrım gölgesi
  const sheen = ctx.createLinearGradient(x, y, x + w, y);
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.5, 'rgba(0,0,0,0.06)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // İnce çerçeve
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}
