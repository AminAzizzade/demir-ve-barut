import { getMapSprite } from './mapSprites.js';

const frames = [
  [31,120,479,204],[550,103,533,223],[13,430,512,237],
  [554,429,520,236],[13,742,515,276],[549,757,537,262],[6,1118,533,242]
];

export function drawOttomanCity(ctx:CanvasRenderingContext2D, x:number, y:number, r:number, level:number, _port:boolean, occupied:boolean) {
  const index = Math.min(6,Math.max(0,Math.round(level)-1));
  const [sx,sy,sw,sh] = frames[index];
  const atlas = getMapSprite('osmanli7');
  if (!atlas) return;

  // Level I spans one hex. Level VII keeps the previous maximum width.
  const scale = 1 + (1.442 - 1) * (index / 6);
  const width = Math.sqrt(3) * r * scale;
  const height = width * sh / sw;
  const bottom = y + r * (occupied ? .16 : .40);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(atlas, sx, sy, sw, sh, x - width / 2, bottom - height, width, height);
  ctx.restore();
}
