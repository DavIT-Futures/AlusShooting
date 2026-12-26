import type { Point } from '../game/maps.ts';
import type { ViewMode } from '../settings.ts';

const ZOOM = 1.14;
const SIDE = Math.SQRT1_2 * ZOOM;
/** Jak bardzo podłoga jest spłaszczona w widoku z ukosa. */
const TILT = 0.62;

/** Zamienia miejsce na mapie na miejsce na ekranie i z powrotem, w obu widokach. */
export class Projection {
  mode: ViewMode = 'top';
  cameraX = 0;
  cameraY = 0;
  /** Połowa ekranu i liczba pikseli na jednostkę. */
  halfWidth = 0;
  halfHeight = 0;
  scale = 1;

  get iso(): boolean {
    return this.mode === 'iso';
  }

  private get matrix(): [number, number, number, number] {
    return this.iso ? [SIDE, SIDE * TILT, -SIDE, SIDE * TILT] : [1, 0, 0, 1];
  }

  /** Miejsce na ekranie w jednostkach gry, licząc od środka. `z` to wysokość nad podłogą. */
  point(x: number, y: number, z = 0): Point {
    const [a, b, c, d] = this.matrix;
    const [dx, dy] = [x - this.cameraX, y - this.cameraY];
    return { x: a * dx + c * dy, y: b * dx + d * dy - (this.iso ? z : 0) };
  }

  /** Odwrotność `point` dla podłogi. */
  unproject(x: number, y: number): Point {
    const { x: dx, y: dy } = this.direction(x, y);
    return { x: this.cameraX + dx, y: this.cameraY + dy };
  }

  /** Przesunięcie na ekranie jako przesunięcie na mapie. */
  direction(x: number, y: number): Point {
    if (!this.iso) return { x, y };
    const [u, v] = [x / SIDE, y / (SIDE * TILT)];
    return { x: (u + v) / 2, y: (v - u) / 2 };
  }

  /** Rysowanie na podłodze, w jednostkach mapy. */
  floor(ctx: CanvasRenderingContext2D, scale = this.scale, z = 0): void {
    const [a, b, c, d] = this.matrix;
    const origin = this.point(0, 0, z);
    ctx.setTransform(a * scale, b * scale, c * scale, d * scale, (this.halfWidth + origin.x) * scale, (this.halfHeight + origin.y) * scale);
  }

  /** Rysowanie prosto na ekranie, a punkt (0, 0) to jego środek. */
  upright(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.scale, 0, 0, this.scale, this.halfWidth * this.scale, this.halfHeight * this.scale);
  }

  sees(point: Point, margin: number): boolean {
    const { x, y } = this.point(point.x, point.y);
    return Math.abs(x) < this.halfWidth + margin && Math.abs(y) < this.halfHeight + margin;
  }
}
