import net from 'node:net';

/**
 * İstek sınırları. Her hakkın bir birikimi (`burst`) ve saniyede yenilenen miktarı (`perSec`) vardır.
 * Adres sınırları aynı evden bağlanan 7 kişiye yetecek kadar geniştir, oyuncu sınırları insan hızının üstündedir.
 */
export const LIMITS = {
  // Adres başına
  create: { burst: 10, perSec: 1 / 120, error: 'Çok sık oda kuruyorsun. Birkaç dakika sonra tekrar dene.' },
  quick: { burst: 30, perSec: 1 / 5, error: 'Çok sık maç aradın. Birazdan tekrar dene.' },
  join: { burst: 40, perSec: 1 / 2, error: 'Çok sık odaya girmeyi denedin. Birazdan tekrar dene.' },
  general: { burst: 150, perSec: 5, error: 'Çok fazla istek geldi. Birazdan tekrar dene.' },
  // Oyuncu başına
  rejoin: { burst: 40, perSec: 1, error: 'Çok sık yeniden bağlandın. Birazdan tekrar dene.' },
  action: { burst: 60, perSec: 10, error: 'Çok hızlı komut verdin. Bir saniye bekle.' },
  chat: { burst: 6, perSec: 1 / 2, error: 'Çok hızlı yazıyorsun. Birkaç saniye bekle.' },
};

/** Bir adresin aynı anda açık tutabileceği, kendi kurduğu oda sayısı */
export const MAX_ROOMS_PER_ADDRESS = 10;

export class RateLimiter {
  constructor(limits = LIMITS) {
    this.limits = limits;
    this.buckets = new Map();
    this.sweptAt = Date.now();
  }

  /** İzin varsa 0, yoksa kaç saniye sonra yeniden denenebileceğini döner. */
  take(kind, who, now = Date.now()) {
    const { burst, perSec } = this.limits[kind];
    this.sweep(now);
    const key = `${kind}|${who}`;
    const b = this.buckets.get(key) ?? { left: burst, at: now, fullMs: (burst / perSec) * 1000 };
    b.left = Math.min(burst, b.left + ((now - b.at) / 1000) * perSec);
    b.at = now;
    this.buckets.set(key, b);
    if (b.left < 1) return Math.max(1, Math.ceil((1 - b.left) / perSec));
    b.left -= 1;
    return 0;
  }

  /** Hakkı tamamen dolmuş kayıtlar silinir, yoksa liste her yeni adresle büyür. */
  sweep(now) {
    if (now - this.sweptAt < 60_000) return;
    this.sweptAt = now;
    for (const [key, b] of this.buckets) if (now - b.at > b.fullMs) this.buckets.delete(key);
  }
}

/** Bir IPv6 ağındaki cihaz adresini istediği gibi değiştirebilir, bu yüzden ağın tamamı tek adres sayılır. */
function addressKey(raw) {
  const ip = String(raw ?? '').trim().replace(/^::ffff:(?=\d+\.)/i, '');
  if (net.isIPv4(ip)) return ip;
  if (!net.isIPv6(ip)) return null;
  const [head, tail] = ip.toLowerCase().split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

/**
 * İsteği yapanın adresi. Başlıklara yalnızca vekil arkasında (`behindProxy`) bakılır.
 * Render'ın önündeki Cloudflare `cf-connecting-ip` başlığını kendisi yazar. `x-forwarded-for` başlığına ise vekiller
 * sonuna ekler: baştaki değerleri istemci uydurabilir, bu yüzden yalnızca sondaki okunur.
 */
export function clientAddress(req, behindProxy) {
  const direct = addressKey(req.socket?.remoteAddress) ?? 'bilinmiyor';
  if (!behindProxy) return direct;
  return addressKey(req.headers['cf-connecting-ip'])
    ?? addressKey(String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1))
    ?? direct;
}
