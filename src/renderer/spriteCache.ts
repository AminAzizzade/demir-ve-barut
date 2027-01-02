/**
 * Haritada duran birlik ve şehirler her karede fırça fırça çizilmez. Görünüşü (`sig`) değişene kadar
 * bir kez çizilmiş resmi kopyalanır.
 */
interface Sprite {
  canvas: HTMLCanvasElement;
  sig: string;
  scale: number;
  ratio: number;
}

/** Çizimin, merkezinden ne kadar uzağa taşabileceği (1 ölçekte piksel) */
export interface SpriteBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Resimlerin toplam pikseli bunu aşınca hepsi bırakılır (yaklaşık 100 MB) */
const MAX_PIXELS = 25_000_000;
const sprites = new Map<string, Sprite>();
let pixels = 0;

/** Küçültülmüş haritada yazılar belli bir boydan küçülmez, kutu da küçülmemeli */
function reach(v: number, scale: number, ratio: number): number {
  return Math.ceil(v * Math.max(0.8, scale) * ratio);
}

/** Yakınlaştırma sürerken resimler büyütülüp küçültülür, bu kadar durunca keskin hâliyle yeniden çizilir. */
export const ZOOM_SETTLE_MS = 140;
let lastZoom = 0;
let zoomedAt = -Infinity;

export function noteZoom(zoom: number): void {
  if (zoom === lastZoom) return;
  lastZoom = zoom;
  zoomedAt = performance.now();
}

export function isZooming(): boolean {
  return performance.now() - zoomedAt < ZOOM_SETTLE_MS;
}

/** `ctx` çizimin merkezine taşınmış olmalı. `paint` aynı merkeze göre çizer. */
export function drawCached(
  ctx: CanvasRenderingContext2D,
  id: string,
  sig: string,
  scale: number,
  box: SpriteBox,
  paint: (g: CanvasRenderingContext2D) => void
): void {
  const m = ctx.getTransform();
  const ratio = m.a;
  // Eğik çizim kopyalanamaz
  if (m.b !== 0 || m.c !== 0 || !(ratio > 0)) {
    paint(ctx);
    return;
  }
  let s = sprites.get(id);
  if (!s || s.sig !== sig || s.ratio !== ratio || (s.scale !== scale && !isZooming())) {
    const canvas = s?.canvas ?? document.createElement('canvas');
    const left = reach(box.left, scale, ratio);
    const top = reach(box.top, scale, ratio);
    const w = left + reach(box.right, scale, ratio);
    const h = top + reach(box.bottom, scale, ratio);
    if (s) pixels -= canvas.width * canvas.height;
    if (pixels + w * h > MAX_PIXELS) {
      sprites.clear();
      pixels = 0;
    }
    pixels += w * h;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const g = canvas.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(ratio, 0, 0, ratio, left, top);
    g.save();
    paint(g);
    g.restore();
    s = { canvas, sig, scale, ratio };
    sprites.set(id, s);
  }
  const stretch = scale / s.scale;
  // Tam piksele oturtulur, yoksa kayan haritada resim bulanıklaşır
  const x = Math.round(m.e) - reach(box.left, s.scale, ratio) * stretch;
  const y = Math.round(m.f) - reach(box.top, s.scale, ratio) * stretch;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(s.canvas, x, y, s.canvas.width * stretch, s.canvas.height * stretch);
  ctx.restore();
}
