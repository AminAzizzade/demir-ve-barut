import { getMapSprite } from './mapSprites.js';

import type { City } from '../core/types.js';

const regions = {
  osmanli7: [
  [31,120,479,204],[550,103,533,223],[13,430,512,237],
  [554,429,520,236],[13,742,515,276],[549,757,537,262],[6,1118,533,242]
  ],
  west7: [
    [25,119,491,213],[545,110,531,224],[7,415,524,265],
    [546,427,532,252],[4,731,524,294],[545,731,541,291],[5,1099,538,261]
  ],
  north7: [
    [24,126,490,204],[551,109,523,218],[9,405,514,269],
    [548,371,530,313],[7,726,527,279],[543,719,543,285],[0,1077,541,282]
  ]
};
type Region = keyof typeof regions;

export function cityRegion(city: City): Region {
  const origin = city.coreNationId || city.nationId;
  if (origin === 'ottoman') return 'osmanli7';
  if (['prussia','sweden','russia'].includes(origin) ||
      ['Amsterdam','Hannover'].includes(city.name)) return 'north7';
  return 'west7';
}

export function drawCityModel(region: Region, ctx:CanvasRenderingContext2D, x:number, y:number, r:number, level:number, occupied:boolean) {
  const index = Math.min(6,Math.max(0,Math.round(level)-1));
  const [sx,sy,sw,sh] = regions[region][index];
  const atlas = getMapSprite(region);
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
