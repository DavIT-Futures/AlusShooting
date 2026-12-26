import { TILE, type GameMap, type Point } from '../game/maps.ts';
import { tone } from './colors.ts';
import { randomFor } from './mapArt.ts';
import { Projection } from './projection.ts';
import { FACE_HEIGHT, holeSprite, wallFace, wallStyle, wallTop, type WallExtra } from './textures.ts';

type Ctx = CanvasRenderingContext2D;

/** Ostrzelana ściana to kostka z tylu klocków wzdłuż, w głąb i w górę. */
const SIDE = 4;
const LAYERS = 6;
const LONG = TILE / SIDE;
const HIGH = FACE_HEIGHT / LAYERS;
/** Tyle klocków zostaje tuż przed tym, jak ściana się rozsypie. */
const LAST = 0.14;
/** Na wysokości lufy ubywa najszybciej. */
const HIT_LAYER = 2.6;
/** Pół obrazka w poziomie, w górę i w dół od środka pola, w jednostkach gry. */
const HALF = 56;
const ABOVE = 108;
const BELOW = 54;
/** Tyle gotowych obrazków może czekać poza ekranem. Te z ostatniej klatki zostają zawsze. */
const MOST_PICTURES = 40;
/** Sama nowa dziura po kuli może poczekać tyle ms na przerysowanie ściany. */
const HOLE_WAIT = 90;
/** Maski cienia mogą być mniej dokładne. */
const MASK = 0.5;

/** Ślad po kuli na boku ściany. `u` to miejsce wzdłuż boku od lewej, a `v` od góry. */
export interface Hole {
  u: number;
  v: number;
  variant: number;
}

/** Klocek, który właśnie odpadł. */
export interface Fallen extends Point {
  z: number;
  color: string;
  /** Kierunek od środka ściany do miejsca, w które ktoś strzela. */
  away: number;
}

/** Obrazek i trzy maski: lewy bok, prawy bok i góra. Każda ma inne światło. */
interface Picture {
  key: string;
  image: HTMLCanvasElement;
  masks: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
  /** Numer klatki, w której ostatnio był na ekranie, i czas narysowania. */
  used: number;
  painted: number;
}

interface Ruin {
  bricks: Uint8Array;
  left: number;
  /** Ostatnie trafienie, w klockach od rogu pola. */
  hit: [number, number, number];
  picture: Picture | null;
  /** Doszła dziura po kuli, której jeszcze nie ma na obrazku. */
  hasNewHole: boolean;
}

const at = (column: number, row: number, layer: number) => layer * SIDE * SIDE + row * SIDE + column;

/** Boki w kolejności: +y, +x, -y, -x. */
export const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;

/** Początek i koniec boku kwadratu, patrząc z zewnątrz od lewej do prawej. */
export function edgeOf(side: number, x: number, y: number, size: number): [number, number, number, number] {
  if (side === 0) return [x, y + size, x + size, y + size];
  if (side === 1) return [x + size, y + size, x + size, y];
  return side === 2 ? [x + size, y, x, y] : [x, y, x, y + size];
}

/** Ściany, które kruszą się klocek po klocku. Tylko do oglądania: o tym, kiedy ściana znika, decyduje świat gry. */
export class Ruins {
  private ruins = new Map<number, Ruin>();
  private frame = 0;

  clear(): void {
    for (const ruin of this.ruins.values()) release(ruin);
    this.ruins.clear();
  }

  has(cell: number): boolean {
    return this.ruins.has(cell);
  }

  /** Zapamiętuje, gdzie trafiono ścianę, żeby kruszyła się właśnie tam. */
  strike(map: GameMap, cell: number, x: number, y: number): void {
    if (map.block[cell] !== 'wall') return;
    const inside = (value: number) => Math.max(0, Math.min(SIDE, value / LONG));
    const ruin = this.ruinOf(cell);
    ruin.hasNewHole = true;
    ruin.hit = [inside(x - (cell % map.columns) * TILE), inside(y - Math.floor(cell / map.columns) * TILE), HIT_LAYER + (Math.random() - 0.5) * 2.4];
  }

  private ruinOf(cell: number): Ruin {
    let ruin = this.ruins.get(cell);
    if (!ruin) {
      const random = randomFor(cell + 7);
      ruin = { bricks: new Uint8Array(SIDE * SIDE * LAYERS).fill(1), left: SIDE * SIDE * LAYERS, hit: [random() * SIDE, random() * SIDE, HIT_LAYER], picture: null, hasNewHole: false };
      this.ruins.set(cell, ruin);
    }
    return ruin;
  }

  /** Raz na klatkę dopasowuje ściany do ich uszkodzeń i zwraca klocki, które przez to odpadły. */
  wear(map: GameMap): Fallen[] {
    this.frame++;
    this.forget();
    const fallen: Fallen[] = [];
    for (const [cell, damage] of map.cracks) {
      if (map.block[cell] !== 'wall') continue;
      const ruin = this.ruinOf(cell);
      const wanted = Math.round(ruin.bricks.length * (1 - (1 - LAST) * damage * (isBorder(map, cell) ? 0.4 : 1)));
      if (ruin.left <= wanted) continue;
      while (ruin.left > wanted) this.takeBrick(map, cell, ruin, fallen);
    }
    return fallen;
  }

  /** Zabiera całą ścianę, która właśnie się rozsypała, i zwraca to, co z niej zostało. */
  collapse(map: GameMap, cell: number): Fallen[] {
    const ruin = this.ruins.get(cell);
    const fallen: Fallen[] = [];
    if (ruin) {
      for (let index = 0; index < ruin.bricks.length; index++) if (ruin.bricks[index]) this.drop(map, cell, ruin, index, fallen);
    }
    if (ruin) release(ruin);
    this.ruins.delete(cell);
    return fallen;
  }

  private takeBrick(map: GameMap, cell: number, ruin: Ruin, fallen: Fallen[]): void {
    let best = -1;
    let bestScore = Infinity;
    for (let index = 0; index < ruin.bricks.length; index++) {
      if (!ruin.bricks[index]) continue;
      const [column, row, layer] = place(index);
      if (!isBare(ruin, column, row, layer)) continue;
      const [x, y, z] = ruin.hit;
      // Najpierw to, co najbliżej trafienia. Dolny rząd trzyma się najdłużej.
      const score = Math.hypot(column + 0.5 - x, row + 0.5 - y, (layer + 0.5 - z) * 0.7) + randomFor(cell * 97 + index)() * 1.3 + (layer === 0 ? 2 : 0);
      if (score >= bestScore) continue;
      best = index;
      bestScore = score;
    }
    this.drop(map, cell, ruin, best, fallen);
    // To, co straciło oparcie, też spada.
    for (let falling = true; falling; ) {
      falling = false;
      for (let index = SIDE * SIDE; index < ruin.bricks.length; index++) {
        if (!ruin.bricks[index] || isHeld(ruin, ...place(index))) continue;
        this.drop(map, cell, ruin, index, fallen);
        falling = true;
      }
    }
  }

  private drop(map: GameMap, cell: number, ruin: Ruin, index: number, fallen: Fallen[]): void {
    ruin.bricks[index] = 0;
    ruin.left--;
    const [column, row, layer] = place(index);
    const style = wallStyle(map);
    const outside = column === 0 || row === 0 || column === SIDE - 1 || row === SIDE - 1;
    fallen.push({
      x: (cell % map.columns) * TILE + (column + 0.5) * LONG,
      y: Math.floor(cell / map.columns) * TILE + (row + 0.5) * LONG,
      z: (layer + 0.5) * HIGH,
      color: outside && style.plaster && index % 3 === 0 ? style.plaster : brickColor(map, cell, index),
      away: Math.atan2(ruin.hit[1] - SIDE / 2, ruin.hit[0] - SIDE / 2),
    });
  }

  /** Rysuje w widoku z ukosa. `darkness` to cień lewego boku, prawego boku i góry. */
  draw(ctx: Ctx, view: Projection, map: GameMap, cell: number, variant: number, extras: WallExtra[], holes: Map<number, Hole[]>, darkness: [number, number, number]): void {
    const ruin = this.ruins.get(cell)!;
    const key = `${ruin.left} ${view.turn} ${view.tilt} ${view.scale}`;
    let { picture } = ruin;
    if (picture?.key !== key || (ruin.hasNewHole && performance.now() - picture.painted > HOLE_WAIT)) {
      picture = ruin.picture = paint(map, cell, ruin, view, variant, extras, holes, key, picture);
      ruin.hasNewHole = false;
    }
    picture.used = this.frame;
    const { image, masks } = picture;
    const middle = view.point(((cell % map.columns) + 0.5) * TILE, (Math.floor(cell / map.columns) + 0.5) * TILE);
    view.upright(ctx);
    const area = [middle.x - HALF, middle.y - ABOVE, HALF * 2, ABOVE + BELOW] as const;
    ctx.drawImage(image, ...area);
    const alpha = ctx.globalAlpha;
    masks.forEach((mask, i) => {
      ctx.globalAlpha = alpha * darkness[i]!;
      ctx.drawImage(mask, ...area);
    });
    ctx.globalAlpha = alpha;
  }

  /** Zwalnia pamięć po obrazkach, których dawno nie było na ekranie. */
  private forget(): void {
    const away = [...this.ruins.values()].filter((ruin) => ruin.picture && ruin.picture.used < this.frame - 1);
    if (away.length <= MOST_PICTURES) return;
    away.sort((a, b) => a.picture!.used - b.picture!.used);
    for (const ruin of away.slice(0, away.length - MOST_PICTURES)) release(ruin);
  }

  /** Widok prosto z góry: w miejscu wykruszonych klocków widać gruz. */
  drawFlat(ctx: Ctx, map: GameMap, cell: number): void {
    const ruin = this.ruins.get(cell);
    if (!ruin) return;
    const [x, y] = [(cell % map.columns) * TILE, Math.floor(cell / map.columns) * TILE];
    const style = wallStyle(map);
    for (let row = 0; row < SIDE; row++) {
      for (let column = 0; column < SIDE; column++) {
        let height = LAYERS;
        while (height > 0 && !ruin.bricks[at(column, row, height - 1)]) height--;
        if (height === LAYERS) continue;
        const color = height ? brickColor(map, cell, at(column, row, height - 1)) : tone(style.color, -0.72);
        ctx.fillStyle = tone(color, -0.5 + (height / LAYERS) * 0.4);
        ctx.fillRect(x + column * LONG, y + row * LONG, LONG + 0.5, LONG + 0.5);
        ctx.fillStyle = 'rgba(15, 10, 20, 0.5)';
        ctx.fillRect(x + column * LONG, y + row * LONG, LONG, 1.5);
        ctx.fillRect(x + column * LONG, y + row * LONG, 1.5, LONG);
      }
    }
  }
}

/** Muru dookoła mapy nie da się rozwalić, więc widać na nim tylko mniejsze wyrwy. */
function isBorder(map: GameMap, cell: number): boolean {
  const column = cell % map.columns;
  return column === 0 || column === map.columns - 1 || cell < map.columns || cell >= map.columns * (map.rows - 1);
}

/** Puste płótno od razu oddaje pamięć, a telefon ma jej mało. */
function release(ruin: Ruin): void {
  if (!ruin.picture) return;
  for (const one of [ruin.picture.image, ...ruin.picture.masks]) one.width = one.height = 0;
  ruin.picture = null;
}

function place(index: number): [number, number, number] {
  return [index % SIDE, Math.floor(index / SIDE) % SIDE, Math.floor(index / (SIDE * SIDE))];
}

const present = (ruin: Ruin, column: number, row: number, layer: number) =>
  column >= 0 && row >= 0 && column < SIDE && row < SIDE && layer < LAYERS && ruin.bricks[at(column, row, layer)] === 1;

/** Czy klocek ma choć jeden odkryty bok. */
function isBare(ruin: Ruin, column: number, row: number, layer: number): boolean {
  return !present(ruin, column, row, layer + 1) || SIDES.some(([dx, dy]) => !present(ruin, column + dx, row + dy, layer));
}

/** Klocek trzyma się na tym pod spodem albo na sąsiedzie, który sam ma oparcie. */
function isHeld(ruin: Ruin, column: number, row: number, layer: number): boolean {
  if (present(ruin, column, row, layer - 1)) return true;
  return SIDES.some(([dx, dy]) => present(ruin, column + dx, row + dy, layer) && present(ruin, column + dx, row + dy, layer - 1));
}

function brickColor(map: GameMap, cell: number, index: number): string {
  return tone(wallStyle(map).color, (randomFor(cell * 131 + index)() - 0.5) * 0.34);
}

function canvas(old: HTMLCanvasElement | undefined, scale: number): [HTMLCanvasElement, Ctx] {
  const result = old ?? document.createElement('canvas');
  const ctx = result.getContext('2d')!;
  const [width, height] = [Math.ceil(HALF * 2 * scale), Math.ceil((ABOVE + BELOW) * scale)];
  if (result.width === width && result.height === height) {
    // Czyszczenie jest dużo tańsze niż nowe płótno.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);
  } else [result.width, result.height] = [width, height];
  return [result, ctx];
}

/** Dwa boki malowanej ściany. Używane w kółko, żeby nie robić nowych płócien przy każdej kuli. */
const scratch: HTMLCanvasElement[] = [];

function paint(map: GameMap, cell: number, ruin: Ruin, main: Projection, variant: number, extras: WallExtra[], holes: Map<number, Hole[]>, key: string, old: Picture | null): Picture {
  const [image, ctx] = canvas(old?.image, main.scale);
  const layers = [0, 1, 2].map((i) => canvas(old?.masks[i], main.scale * MASK));
  const view = new Projection();
  Object.assign(view, { mode: main.mode, turn: main.turn, tilt: main.tilt, cameraX: TILE / 2, cameraY: TILE / 2, halfWidth: HALF, halfHeight: ABOVE });

  /** Ten sam kształt na obrazku i na maskach: na swojej zostaje, a z pozostałych znika, bo je zasłania. */
  const shape = (mask: number, set: (ctx: Ctx, scale: number) => void, width: number, height: number, fill: (ctx: Ctx) => void) => {
    set(ctx, main.scale);
    fill(ctx);
    layers.forEach(([, other], i) => {
      other.globalCompositeOperation = i === mask ? 'source-over' : 'destination-out';
      other.fillStyle = '#050716';
      set(other, main.scale * MASK);
      other.fillRect(0, 0, width, height);
    });
  };

  // Pod ścianą leży gruz.
  const style = wallStyle(map);
  shape(2, (one, scale) => view.floor(one, scale), TILE + 0.6, TILE + 0.6, (one) => {
    one.fillStyle = tone(style.color, -0.72);
    one.fillRect(0, 0, TILE + 0.6, TILE + 0.6);
    const random = randomFor(cell + 3);
    for (let i = 0; i < 30; i++) {
      one.fillStyle = i % 4 || !style.plaster ? tone(style.color, -0.45 + random() * 0.4) : tone(style.plaster, -0.25);
      one.fillRect(random() * 56, random() * 56, 4 + random() * 6, 3 + random() * 5);
    }
  });

  // Oba widoczne boki ściany ze wszystkimi dziurami po kulach. Każdy klocek dostaje swój kawałek.
  const seen = [view.turn, (view.turn + 1) % 4];
  const worn = Math.min(3, 1 + Math.floor((1 - ruin.left / ruin.bricks.length) * 5));
  const faces = seen.map((side, i) => {
    const source = wallFace(map, (variant + side) % 4, extras[side]!, worn);
    const face = (scratch[i] ??= document.createElement('canvas'));
    if (face.width !== source.width) [face.width, face.height] = [source.width, source.height];
    const one = face.getContext('2d')!;
    one.setTransform(1, 0, 0, 1, 0, 0);
    one.drawImage(source, 0, 0);
    one.scale(source.width / TILE, source.width / TILE);
    for (const hole of holes.get(cell * 4 + side) ?? []) one.drawImage(holeSprite(map, 'wall', hole.variant), hole.u - 6, hole.v - 6, 12, 12);
    return face;
  });
  const cover = wallTop(map, variant, 0);

  const order = Array.from({ length: SIDE * SIDE }, (_, i) => place(i)).sort((a, b) => view.depth(a[0], a[1]) - view.depth(b[0], b[1]));
  for (const [column, row] of order) {
    for (let layer = 0; layer < LAYERS; layer++) {
      if (!present(ruin, column, row, layer)) continue;
      const [x, y] = [column * LONG, row * LONG];
      const color = brickColor(map, cell, at(column, row, layer));
      seen.forEach((side, i) => {
        const [dx, dy] = SIDES[side]!;
        if (present(ruin, column + dx, row + dy, layer)) return;
        const [ax, ay, bx, by] = edgeOf(side, x, y, LONG);
        const [from, to] = [view.point(ax, ay, (layer + 1) * HIGH), view.point(bx, by, (layer + 1) * HIGH)];
        const set = (one: Ctx, scale: number) => {
          one.setTransform(scale, 0, 0, scale, HALF * scale, ABOVE * scale);
          one.transform((to.x - from.x) / LONG, (to.y - from.y) / LONG, 0, view.rise, from.x, from.y);
        };
        const own = i ? 0.06 : 0.26;
        const outer = column + dx < 0 || row + dy < 0 || column + dx >= SIDE || row + dy >= SIDE;
        shape(i, set, LONG + 0.4, HIGH + 0.4, (one) => {
          if (outer) {
            const u = side === 0 ? x : side === 1 ? TILE - y - LONG : side === 2 ? TILE - x - LONG : y;
            const density = faces[i]!.width / TILE;
            one.drawImage(faces[i]!, u * density, (LAYERS - 1 - layer) * HIGH * density, LONG * density, HIGH * density, 0, 0, LONG + 0.4, HIGH + 0.4);
            one.fillStyle = `rgba(5, 7, 22, ${own})`;
            one.fillRect(0, 0, LONG + 0.4, HIGH + 0.4);
            return;
          }
          // Świeżo odsłonięty środek ściany.
          one.fillStyle = tone(style.joint, -0.45 - own);
          one.fillRect(0, 0, LONG + 0.4, HIGH + 0.4);
          one.fillStyle = tone(color, -0.12 - own);
          one.fillRect(0.5, 0.5, LONG - 1, HIGH - 1);
          one.fillStyle = tone(color, 0.1 - own);
          one.fillRect(0.5, 0.5, LONG - 1, 1.2);
        });
      });
      if (present(ruin, column, row, layer + 1)) continue;
      const set = (one: Ctx, scale: number) => {
        view.floor(one, scale, (layer + 1) * HIGH);
        one.translate(x, y);
      };
      shape(2, set, LONG + 0.4, LONG + 0.4, (one) => {
        if (layer === LAYERS - 1) {
          const density = cover.width / TILE;
          one.drawImage(cover, x * density, y * density, LONG * density, LONG * density, 0, 0, LONG + 0.4, LONG + 0.4);
          return;
        }
        // Im głębiej, tym mniej światła.
        const deep = -0.3 * (1 - layer / LAYERS);
        one.fillStyle = tone(style.joint, -0.4 + deep);
        one.fillRect(0, 0, LONG + 0.4, LONG + 0.4);
        one.fillStyle = tone(color, deep + 0.12 > 0 ? deep + 0.12 : deep);
        one.fillRect(0.8, 0.8, LONG - 1.6, LONG / 2 - 1.2);
        one.fillRect(0.8, LONG / 2 + 0.4, LONG - 1.6, LONG / 2 - 1.2);
      });
    }
  }
  return { key, image, masks: layers.map(([mask]) => mask) as Picture['masks'], used: 0, painted: performance.now() };
}
