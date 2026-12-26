import { HexCoord } from '../core/types.js';
import { axialToPixel, pixelToAxial } from '../core/hex/coords.js';

export class Camera {
  public x = 0;
  public y = 0;
  public zoom = 1;
  public readonly hexSize = 42;

  public worldToScreen(wx: number, wy: number, canvasWidth: number, canvasHeight: number): { x: number; y: number } {
    return {
      x: (wx - this.x) * this.zoom + canvasWidth / 2,
      y: (wy - this.y) * this.zoom + canvasHeight / 2,
    };
  }

  public screenToWorld(sx: number, sy: number, canvasWidth: number, canvasHeight: number): { x: number; y: number } {
    return {
      x: (sx - canvasWidth / 2) / this.zoom + this.x,
      y: (sy - canvasHeight / 2) / this.zoom + this.y,
    };
  }

  public hexToScreen(c: HexCoord, canvasWidth: number, canvasHeight: number): { x: number; y: number } {
    const p = axialToPixel(c, this.hexSize);
    return this.worldToScreen(p.x, p.y, canvasWidth, canvasHeight);
  }

  public screenToHex(sx: number, sy: number, canvasWidth: number, canvasHeight: number): HexCoord {
    const w = this.screenToWorld(sx, sy, canvasWidth, canvasHeight);
    return pixelToAxial(w.x, w.y, this.hexSize);
  }

  public centerOn(c: HexCoord): void {
    const p = axialToPixel(c, this.hexSize);
    this.x = p.x;
    this.y = p.y;
  }
}
