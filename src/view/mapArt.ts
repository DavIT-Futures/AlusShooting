import { TREE_RADIUS } from '../game/geometry.ts';
import { TILE, type Block, type Floor, type GameMap } from '../game/maps.ts';

type Ctx = CanvasRenderingContext2D;

/** Losowe, ale zawsze takie same liczby dla danego pola, żeby mapa nie zmieniała się między grami. */
export function randomFor(seed: number): () => number {
  let state = (seed * 2654435761 + 12345) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let n = state;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(color: string, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const mix = (from: number) => Math.round(from + (target - from) * Math.abs(amount));
  const n = parseInt(color.slice(1), 16);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

const FLOOR_COLORS: Record<Floor, string> = {
  wood: '#a9774c',
  tiles: '#b9c4cb',
  carpet: '#5d6f9e',
  grass: '#5f9a52',
  concrete: '#8f949c',
  road: '#50545e',
  pavement: '#a7a49d',
  dirt: '#a5814f',
  metal: '#7f8a94',
  sand: '#d3b278',
};

/** Rysuje całą nieruchomą mapę raz, na osobnym płótnie. `flat` to sama podłoga z cieniami, bez ścian i przedmiotów. */
export function drawMap(map: GameMap, scale: number, flat = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(map.width * scale);
  canvas.height = Math.ceil(map.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  paint(ctx, map, flat, 0, 0, map.columns, map.rows);
  return canvas;
}

/** Po wybuchu rysuje od nowa tylko okolicę rozwalonych pól. */
export function repaintMap(canvas: HTMLCanvasElement, map: GameMap, flat: boolean, cells: number[]): void {
  const ctx = canvas.getContext('2d')!;
  const columns = cells.map((cell) => cell % map.columns);
  const rows = cells.map((cell) => Math.floor(cell / map.columns));
  const [left, top] = [Math.max(0, Math.min(...columns) - 1), Math.max(0, Math.min(...rows) - 1)];
  const [right, bottom] = [Math.min(map.columns, Math.max(...columns) + 2), Math.min(map.rows, Math.max(...rows) + 2)];
  ctx.save();
  ctx.beginPath();
  ctx.rect(left * TILE, top * TILE, (right - left) * TILE, (bottom - top) * TILE);
  ctx.clip();
  // Drzewa i lampy z sąsiednich pól mogą tu wystawać.
  paint(ctx, map, flat, Math.max(0, left - 1), Math.max(0, top - 1), Math.min(map.columns, right + 1), Math.min(map.rows, bottom + 1));
  ctx.restore();
}

function paint(ctx: Ctx, map: GameMap, flat: boolean, left: number, top: number, right: number, bottom: number): void {
  const each = (draw: (x: number, y: number, cell: number, random: () => number) => void) => {
    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        const cell = row * map.columns + column;
        draw(column * TILE, row * TILE, cell, randomFor(cell + 1));
      }
    }
  };
  each((x, y, cell, random) => drawFloor(ctx, map.floor[cell]!, x, y, random));
  each((x, y, cell) => {
    if (map.block[cell] === 'water') drawWater(ctx, map, cell, x, y);
  });
  drawShadows(ctx, map);
  for (const lamp of map.lamps) drawLamp(ctx, lamp.x, lamp.y);
  each((x, y, cell, random) => {
    const block = map.broken.get(cell);
    if (block) drawRubble(ctx, BLOCK_COLORS[block] ?? map.wall, x, y, random);
  });
  if (flat) return;
  each((x, y, cell, random) => {
    const block = map.block[cell];
    if (block === 'crate') drawCrate(ctx, x, y);
    if (block === 'furniture') drawFurniture(ctx, map, cell, x, y);
    if (block === 'wall') drawWall(ctx, map, cell, x, y);
    if (block === 'tree') drawTree(ctx, x + TILE / 2, y + TILE / 2, random);
  });
}

/** Kolor gruzu i odłamków. Ściana ma kolor z mapy. */
export const BLOCK_COLORS: Partial<Record<Block, string>> = { crate: '#b98544', furniture: '#2f8f83' };

function drawRubble(ctx: Ctx, color: string, x: number, y: number, random: () => number): void {
  ctx.fillStyle = 'rgba(20, 18, 24, 0.35)';
  ctx.fillRect(x, y, TILE, TILE);
  for (let i = 0; i < 26; i++) {
    const size = 4 + random() * 11;
    const [cx, cy, turn] = [x + 7 + random() * (TILE - 14), y + 7 + random() * (TILE - 14), random() * 6];
    for (const [move, tone] of [[2.5, -0.65], [0, random() * 0.5 - 0.3]] as const) {
      ctx.fillStyle = shade(color, tone);
      ctx.beginPath();
      for (let corner = 0; corner < 4; corner++) {
        const angle = turn + (corner * Math.PI) / 2;
        const reach = size * (corner % 2 ? 0.55 : 0.75);
        ctx.lineTo(cx + move + Math.cos(angle) * reach, cy + move + Math.sin(angle) * reach);
      }
      ctx.fill();
    }
  }
}

function drawFloor(ctx: Ctx, floor: Floor, x: number, y: number, random: () => number): void {
  const color = FLOOR_COLORS[floor];
  // Pół piksela zapasu zakrywa szpary między polami.
  const fill = (style: string, dx = 0, dy = 0, w = TILE, h = TILE) => {
    ctx.fillStyle = style;
    ctx.fillRect(x + dx, y + dy, w + 0.5, h + 0.5);
  };
  fill(color);
  switch (floor) {
    case 'wood':
      for (let i = 0; i < 4; i++) {
        fill(shade(color, (random() - 0.5) * 0.16), 0, i * 16, TILE, 16);
        fill(shade(color, -0.28), 0, i * 16, TILE, 1.2);
        fill(shade(color, -0.28), Math.floor(random() * 60), i * 16, 1.2, 16);
      }
      break;
    case 'tiles':
      for (let i = 0; i < 4; i++) {
        const [dx, dy] = [(i % 2) * 32, i > 1 ? 32 : 0];
        fill(shade(color, i === 0 || i === 3 ? 0.18 : -0.06), dx + 1, dy + 1, 30, 30);
      }
      break;
    case 'carpet':
      for (let i = 0; i < 4; i++) fill(shade(color, i % 2 ? 0.07 : -0.05), i * 16, 0, 16, TILE);
      break;
    case 'grass':
    case 'dirt':
    case 'sand': {
      fill(shade(color, (random() - 0.5) * 0.07));
      const blades = floor === 'grass' ? 12 : 9;
      for (let i = 0; i < blades; i++) {
        ctx.fillStyle = shade(color, random() < 0.5 ? -0.16 : 0.16);
        const [px, py] = [x + random() * 60, y + random() * 58];
        if (floor === 'grass') ctx.fillRect(px, py, 2, 6);
        else ctx.fillRect(px, py, 3 + random() * 3, 2);
      }
      break;
    }
    case 'road':
    case 'concrete':
      for (let i = 0; i < 7; i++) {
        fill(shade(color, random() < 0.5 ? -0.12 : 0.1), random() * 60, random() * 60, 2, 2);
      }
      if (floor === 'concrete') {
        fill(shade(color, -0.16), 0, 0, TILE, 1.2);
        fill(shade(color, -0.16), 0, 0, 1.2, TILE);
      }
      break;
    case 'pavement':
      for (let i = 0; i < 4; i++) {
        fill(shade(color, (random() - 0.5) * 0.12), (i % 2) * 32 + 1, (i > 1 ? 32 : 0) + 1, 30, 30);
      }
      break;
    case 'metal':
      fill(shade(color, -0.22), 0, 0, TILE, 1.5);
      fill(shade(color, -0.22), 0, 0, 1.5, TILE);
      for (const [dx, dy] of [[6, 6], [55, 6], [6, 55], [55, 55]]) fill(shade(color, -0.3), dx, dy, 3, 3);
      break;
  }
}

function drawWater(ctx: Ctx, map: GameMap, cell: number, x: number, y: number): void {
  ctx.fillStyle = '#3c86a8';
  ctx.fillRect(x, y, TILE + 0.5, TILE + 0.5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(x + 10, y + 18 + (cell % 3) * 6, 22, 3);
  ctx.fillRect(x + 34, y + 44, 16, 3);
  ctx.fillStyle = '#c9b27c';
  const water = (other: number) => map.block[other] === 'water' || map.block[other] === 'wall';
  if (!water(cell - 1)) ctx.fillRect(x, y, 6, TILE);
  if (!water(cell + 1)) ctx.fillRect(x + TILE - 6, y, 6, TILE);
  if (!water(cell - map.columns)) ctx.fillRect(x, y, TILE, 6);
  if (!water(cell + map.columns)) ctx.fillRect(x, y + TILE - 6, TILE, 6);
}

/** Cienie wszystkich przedmiotów to jeden kształt, więc nie robią się ciemniejsze tam, gdzie na siebie zachodzą. */
function drawShadows(ctx: Ctx, map: GameMap): void {
  const shape = new Path2D();
  map.block.forEach((block, cell) => {
    if (!block || block === 'water') return;
    const x = (cell % map.columns) * TILE;
    const y = Math.floor(cell / map.columns) * TILE;
    if (block === 'tree') {
      const [cx, cy, radius] = [x + TILE / 2 + 9, y + TILE / 2 + 11, TREE_RADIUS + 6];
      shape.moveTo(cx + radius, cy);
      shape.arc(cx, cy, radius, 0, Math.PI * 2);
      return;
    }
    const reach = block === 'wall' ? 16 : 9;
    shape.moveTo(x, y);
    for (const [dx, dy] of [[TILE, 0], [TILE + reach, reach], [TILE + reach, TILE + reach], [reach, TILE + reach], [0, TILE]] as const) {
      shape.lineTo(x + dx, y + dy);
    }
    shape.closePath();
  });
  ctx.fillStyle = 'rgba(10, 12, 35, 0.28)';
  ctx.fill(shape);
}

function drawWall(ctx: Ctx, map: GameMap, cell: number, x: number, y: number): void {
  const wall = (other: number) => map.block[other] === 'wall' || map.block[other] === undefined;
  ctx.fillStyle = map.wall;
  ctx.fillRect(x, y, TILE + 0.5, TILE + 0.5);
  ctx.fillStyle = shade(map.wall, 0.3);
  const column = cell % map.columns;
  if (!wall(cell - map.columns)) ctx.fillRect(x, y, TILE + 0.5, 5);
  if (column > 0 && !wall(cell - 1)) ctx.fillRect(x, y, 5, TILE + 0.5);
  ctx.fillStyle = shade(map.wall, -0.28);
  if (column < map.columns - 1 && !wall(cell + 1)) ctx.fillRect(x + TILE - 5, y, 5, TILE + 0.5);
  // Ściana od strony gracza ma widoczny bok, więc wygląda na wysoką.
  if (!wall(cell + map.columns)) {
    ctx.fillStyle = shade(map.wall, -0.42);
    ctx.fillRect(x, y + TILE - 16, TILE + 0.5, 16);
    ctx.fillStyle = shade(map.wall, 0.3);
    ctx.fillRect(x, y + TILE - 19, TILE + 0.5, 3);
  }
}

function drawCrate(ctx: Ctx, x: number, y: number): void {
  ctx.fillStyle = '#7d5228';
  ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
  ctx.fillStyle = '#b98544';
  ctx.fillRect(x + 5, y + 5, TILE - 10, TILE - 10);
  ctx.strokeStyle = '#8f6230';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(x + 9, y + 9);
  ctx.lineTo(x + TILE - 9, y + TILE - 9);
  ctx.moveTo(x + TILE - 9, y + 9);
  ctx.lineTo(x + 9, y + TILE - 9);
  ctx.stroke();
  ctx.strokeStyle = '#d5a663';
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);
}

/** Sąsiednie pola łączą się w jeden długi mebel. */
function drawFurniture(ctx: Ctx, map: GameMap, cell: number, x: number, y: number): void {
  const joined = (other: number) => (map.block[other] === 'furniture' ? 0 : 5);
  const left = joined(cell - 1);
  const right = joined(cell + 1);
  const top = joined(cell - map.columns);
  const bottom = joined(cell + map.columns);
  const box = (inset: number, color: string) => {
    ctx.fillStyle = color;
    const [l, r, t, b] = [left, right, top, bottom].map((edge) => (edge ? edge + inset : 0)) as [number, number, number, number];
    ctx.beginPath();
    ctx.roundRect(x + l, y + t, TILE - l - r + (r ? 0 : 0.5), TILE - t - b + (b ? 0 : 0.5), [
      left && top ? 9 : 0,
      right && top ? 9 : 0,
      right && bottom ? 9 : 0,
      left && bottom ? 9 : 0,
    ]);
    ctx.fill();
  };
  const cloth = map.floor[cell] === 'carpet' || map.floor[cell] === 'wood' ? '#2f8f83' : '#d9dee2';
  box(0, shade(cloth, -0.35));
  box(4, cloth);
  box(12, shade(cloth, 0.18));
}

function drawTree(ctx: Ctx, x: number, y: number, random: () => number): void {
  const turn = random() * 6;
  for (const [radius, color] of [[34, '#2f6b3c'], [28, '#3d8549'], [18, '#57a35a']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const angle = turn + (i / 7) * Math.PI * 2;
      const px = x + Math.cos(angle) * radius * 0.55 - (34 - radius) * 0.2;
      const py = y + Math.sin(angle) * radius * 0.55 - (34 - radius) * 0.2;
      ctx.moveTo(px + radius * 0.5, py);
      ctx.arc(px, py, radius * 0.5, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function drawLamp(ctx: Ctx, x: number, y: number): void {
  for (const [radius, color] of [[13, 'rgba(10, 12, 35, 0.35)'], [11, '#3b4252'], [7, '#fff3c4']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}
