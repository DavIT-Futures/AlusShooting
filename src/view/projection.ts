import type { Point } from '../game/maps.ts';
import type { ViewMode } from '../settings.ts';

const ZOOM = 1.14;
/** Przy tym spłaszczeniu podłogi wysokości są takie, jak zapisano w grze. */
const PLAIN_TILT = 0.62;

/** Zamienia miejsce na mapie na miejsce na ekranie i z powrotem, w obu widokach. */
export class Projection {
  mode: ViewMode = 'top';
  /** Z którego z czterech rogów patrzy kamera w widoku z ukosa. */
  turn = 0;
  /** Jak bardzo podłoga jest spłaszczona: mniejsza liczba to kamera niżej nad ziemią. */
  tilt = PLAIN_TILT;
  cameraX = 0;
  cameraY = 0;
  /** Połowa ekranu i liczba pikseli na jednostkę. */
  halfWidth = 0;
  halfHeight = 0;
  scale = 1;

  get iso(): boolean {
    return this.mode === 'iso';
  }

  /** Im niżej kamera, tym wyższe wydają się ściany. */
  get rise(): number {
    return Math.sqrt((1 - this.tilt ** 2) / (1 - PLAIN_TILT ** 2));
  }

  private get angle(): [cos: number, sin: number] {
    const angle = Math.PI / 4 + (this.turn * Math.PI) / 2;
    return [Math.cos(angle) * ZOOM, Math.sin(angle) * ZOOM];
  }

  private get matrix(): [number, number, number, number] {
    if (!this.iso) return [1, 0, 0, 1];
    const [cos, sin] = this.angle;
    return [cos, sin * this.tilt, -sin, cos * this.tilt];
  }

  /** Co ma większą liczbę, stoi bliżej patrzącego. Dwa sąsiednie pola po skosie różnią się o tyle, ile ich boki razem. */
  depth(x: number, y: number): number {
    const [cos, sin] = this.angle;
    return Math.sign(sin) * x + Math.sign(cos) * y;
  }

  /** Miejsce na ekranie w jednostkach gry, licząc od środka. `z` to wysokość nad podłogą. */
  point(x: number, y: number, z = 0): Point {
    const [a, b, c, d] = this.matrix;
    const [dx, dy] = [x - this.cameraX, y - this.cameraY];
    return { x: a * dx + c * dy, y: b * dx + d * dy - (this.iso ? z * this.rise : 0) };
  }

  /** Odwrotność `point` dla podłogi. */
  unproject(x: number, y: number): Point {
    const { x: dx, y: dy } = this.direction(x, y);
    return { x: this.cameraX + dx, y: this.cameraY + dy };
  }

  /** Przesunięcie na ekranie jako przesunięcie na mapie. */
  direction(x: number, y: number): Point {
    if (!this.iso) return { x, y };
    const [cos, sin] = this.angle;
    const [u, v] = [x / ZOOM ** 2, y / (ZOOM ** 2 * this.tilt)];
    return { x: cos * u + sin * v, y: cos * v - sin * u };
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
