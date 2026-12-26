import { TREE_RADIUS } from '../game/geometry.ts';
import { TILE, type Floor, type GameMap } from '../game/maps.ts';
import { chipColors, looks, thingTop, wallFace, wallTop } from './textures.ts';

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
  each((x, y, cell, random) => drawFloor(ctx, map, cell, x, y, random));
  drawRugs(ctx, map);
  each((x, y, cell, random) => {
    if (!map.block[cell] && !map.broken.has(cell)) drawDetail(ctx, map, cell, x, y, random);
  });
  each((x, y, cell) => {
    if (map.block[cell] === 'water') drawWater(ctx, map, cell, x, y);
  });
  drawShadows(ctx, map);
  each((x, y, cell) => {
    if (map.block[cell] !== 'wall') drawCorners(ctx, map, cell, x, y);
  });
  for (const lamp of map.lamps) drawLamp(ctx, lamp.x, lamp.y);
  each((x, y, cell, random) => {
    const block = map.broken.get(cell);
    if (block) drawRubble(ctx, chipColors(map, block), x, y, random);
  });
  if (flat) return;
  each((x, y, cell, random) => {
    const block = map.block[cell];
    const look = looks(map).get(cell);
    if (block && look) ctx.drawImage(thingTop(look), x, y, TILE + 0.5, TILE + 0.5);
    if (block === 'wall') drawWall(ctx, map, cell, x, y);
    if (block === 'tree') drawTree(ctx, x + TILE / 2, y + TILE / 2, random);
  });
}

function drawRubble(ctx: Ctx, colors: [string, string], x: number, y: number, random: () => number): void {
  ctx.fillStyle = 'rgba(20, 18, 24, 0.35)';
  ctx.fillRect(x, y, TILE, TILE);
  for (let i = 0; i < 34; i++) {
    const color = colors[i % 3 ? 1 : 0]!;
    const size = 4 + random() * 10;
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

function drawFloor(ctx: Ctx, map: GameMap, cell: number, x: number, y: number, random: () => number): void {
  const floor = map.floor[cell]!;
  const color = FLOOR_COLORS[floor];
  // Pół piksela zapasu zakrywa szpary między polami.
  const fill = (style: string, dx = 0, dy = 0, w = TILE, h = TILE) => {
    ctx.fillStyle = style;
    ctx.fillRect(x + dx, y + dy, w + 0.5, h + 0.5);
  };
  const dot = (style: string, dx: number, dy: number, rx: number, ry = rx) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.ellipse(x + dx, y + dy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  fill(color);
  switch (floor) {
    case 'wood':
      for (let i = 0; i < 5; i++) {
        const [top, high] = [i * 12.8, 12.8];
        const plank = shade(color, (random() - 0.5) * 0.26);
        fill(plank, 0, top, TILE, high);
        for (let grain = 0; grain < 4; grain++) fill('rgba(60, 30, 10, 0.13)', random() * 46, top + 2 + random() * 8, 10 + random() * 14, 0.7);
        if (random() < 0.16) dot('rgba(60, 30, 10, 0.4)', 8 + random() * 48, top + 6, 2.4, 1.5);
        const joint = Math.floor(random() * 58);
        fill('rgba(40, 20, 8, 0.5)', joint, top, 0.9, high);
        for (const side of [-3, 3]) fill('rgba(40, 20, 8, 0.5)', joint + side, top + 3, 1, 1);
        fill('rgba(255, 225, 180, 0.12)', 0, top + 0.8, TILE, 0.8);
        fill('rgba(40, 20, 8, 0.45)', 0, top, TILE, 0.8);
      }
      break;
    case 'tiles':
      fill('#8b979f');
      for (let i = 0; i < 4; i++) {
        const [dx, dy] = [(i % 2) * 32, i > 1 ? 32 : 0];
        const tile = shade(color, i === 0 || i === 3 ? 0.3 : -0.08);
        fill(tile, dx + 0.8, dy + 0.8, 29.9, 29.9);
        fill('rgba(255, 255, 255, 0.28)', dx + 0.8, dy + 0.8, 29.9, 1);
        fill('rgba(255, 255, 255, 0.12)', dx + 4, dy + 5, 12, 3);
        fill('rgba(30, 40, 60, 0.14)', dx + 0.8, dy + 29.4, 29.9, 1.2);
        if (random() < 0.06) crack(ctx, x + dx + 6, y + dy + 6, 20, random);
      }
      break;
    case 'carpet':
      for (let i = 0; i < 8; i++) fill(shade(color, i % 2 ? 0.08 : -0.06), i * 8, 0, 8, TILE);
      for (let i = 0; i < 4; i++) dot('rgba(240, 220, 170, 0.28)', 16 + (i % 2) * 32, i > 1 ? 48 : 16, 3.2);
      for (let i = 0; i < 40; i++) fill(random() < 0.5 ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 20, 0.08)', random() * 62, random() * 62, 1.6, 1.6);
      break;
    case 'grass':
      for (let i = 0; i < 4; i++) dot(random() < 0.5 ? 'rgba(40, 90, 40, 0.22)' : 'rgba(160, 200, 90, 0.13)', random() * TILE, random() * TILE, 10 + random() * 14, 7 + random() * 9);
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 26; i++) {
        const [px, py] = [x + random() * 62, y + 6 + random() * 56];
        ctx.strokeStyle = shade(color, random() * 0.5 - 0.24);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + (random() - 0.5) * 5, py - 4 - random() * 4);
        ctx.stroke();
      }
      break;
    case 'dirt':
    case 'sand':
      for (let i = 0; i < 4; i++) dot(random() < 0.5 ? 'rgba(90, 60, 25, 0.14)' : 'rgba(255, 235, 190, 0.14)', random() * TILE, random() * TILE, 12 + random() * 14, 6 + random() * 8);
      if (floor === 'sand') {
        ctx.strokeStyle = 'rgba(140, 100, 50, 0.25)';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 4; i++) {
          const wave = y + 8 + i * 16 + random() * 5;
          ctx.beginPath();
          ctx.moveTo(x, wave);
          ctx.quadraticCurveTo(x + 16, wave - 5, x + 32, wave);
          ctx.quadraticCurveTo(x + 48, wave + 5, x + TILE, wave);
          ctx.stroke();
        }
      }
      for (let i = 0; i < 16; i++) fill(shade(color, random() < 0.5 ? -0.24 : 0.2), random() * 61, random() * 61, 1.2 + random() * 2.4, 1.2 + random() * 1.4);
      break;
    case 'road':
      for (let i = 0; i < 46; i++) fill(random() < 0.5 ? 'rgba(20, 22, 30, 0.22)' : 'rgba(190, 195, 210, 0.13)', random() * 63, random() * 63, 1.6, 1.6);
      if (random() < 0.16) crack(ctx, x + 8, y + 12, 44, random);
      drawRoadLines(ctx, map, cell, x, y);
      break;
    case 'concrete':
      for (let i = 0; i < 3; i++) dot(random() < 0.6 ? 'rgba(50, 55, 65, 0.09)' : 'rgba(255, 255, 255, 0.07)', random() * TILE, random() * TILE, 10 + random() * 18, 8 + random() * 14);
      for (let i = 0; i < 24; i++) fill(shade(color, random() < 0.5 ? -0.12 : 0.1), random() * 62, random() * 62, 1.6, 1.6);
      if (random() < 0.12) crack(ctx, x + 6, y + 10, 46, random);
      fill('rgba(30, 34, 44, 0.32)', 0, 0, TILE, 1.4);
      fill('rgba(30, 34, 44, 0.32)', 0, 0, 1.4, TILE);
      fill('rgba(255, 255, 255, 0.12)', 0, 1.6, TILE, 1);
      break;
    case 'pavement':
      fill('#7c7973');
      for (let row = 0; row < 4; row++) {
        for (let i = row % 2 ? -1 : 0; i < 3; i++) {
          const from = Math.max(0, i * 26 + (row % 2 ? 13 : 0));
          const to = Math.min(TILE, i * 26 + (row % 2 ? 13 : 0) + 25);
          if (to <= from) continue;
          fill(shade(color, (random() - 0.5) * 0.24), from, row * 16 + 0.8, to - from, 14.4);
          fill('rgba(255, 255, 255, 0.16)', from, row * 16 + 0.8, to - from, 1);
        }
      }
      drawCurb(ctx, map, cell, x, y);
      break;
    case 'metal':
      for (let i = 0; i < 16; i++) {
        const [px, py] = [8 + (i % 4) * 16, 8 + Math.floor(i / 4) * 16];
        ctx.strokeStyle = (i + Math.floor(i / 4)) % 2 ? 'rgba(255, 255, 255, 0.13)' : 'rgba(20, 28, 40, 0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + px - 4, y + py + ((i + (i >> 2)) % 2 ? 3 : -3));
        ctx.lineTo(x + px + 4, y + py - ((i + (i >> 2)) % 2 ? 3 : -3));
        ctx.stroke();
      }
      fill(shade(color, -0.4), 0, 0, TILE, 1.6);
      fill(shade(color, -0.4), 0, 0, 1.6, TILE);
      fill('rgba(255, 255, 255, 0.18)', 1.6, 1.6, TILE - 2, 1);
      for (const [dx, dy] of [[5, 5], [57, 5], [5, 57], [57, 57]]) dot(shade(color, -0.45), dx!, dy!, 1.8);
      if (random() < 0.12) dot('rgba(130, 70, 30, 0.25)', random() * TILE, random() * TILE, 12, 8);
      break;
  }
}

function crack(ctx: Ctx, x: number, y: number, size: number, random: () => number): void {
  ctx.strokeStyle = 'rgba(20, 18, 26, 0.45)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x, y + random() * size * 0.5);
  for (let i = 1; i <= 5; i++) ctx.lineTo(x + (i / 5) * size, y + random() * size * 0.7);
  ctx.stroke();
}

/** Przerywana linia na środku jezdni. */
function drawRoadLines(ctx: Ctx, map: GameMap, cell: number, x: number, y: number): void {
  const run = (step: number) => {
    let count = 0;
    for (let next = cell + step; map.floor[next] === 'road' && map.block[next] !== 'wall' && count < 30; next += step) count++;
    return count;
  };
  const [left, right, up, down] = [run(-1), run(1), run(-map.columns), run(map.columns)];
  ctx.fillStyle = 'rgba(240, 232, 200, 0.62)';
  const across = left + right;
  const along = up + down;
  if (across > 6 && along < 5) {
    if (up === down) ctx.fillRect(x + 12, y + TILE / 2 - 2, 36, 4);
    else if (down - up === 1) ctx.fillRect(x + 12, y + TILE - 2, 36, 4);
  } else if (along > 4 && across < 5) {
    if (left === right) ctx.fillRect(x + TILE / 2 - 2, y + 12, 4, 36);
    else if (right - left === 1) ctx.fillRect(x + TILE - 4, y + 12, 4, 36);
  }
}

/** Krawężnik tam, gdzie chodnik styka się z jezdnią. */
function drawCurb(ctx: Ctx, map: GameMap, cell: number, x: number, y: number): void {
  const road = (other: number) => map.floor[other] === 'road' && !map.block[other];
  const strip = (dx: number, dy: number, w: number, h: number) => {
    ctx.fillStyle = '#d6d3ca';
    ctx.fillRect(x + dx, y + dy, w, h);
    ctx.fillStyle = 'rgba(30, 28, 36, 0.35)';
    if (w > h) ctx.fillRect(x + dx, y + dy + (dy ? 0 : h - 1), w, 1);
    else ctx.fillRect(x + dx + (dx ? 0 : w - 1), y + dy, 1, h);
  };
  if (road(cell - map.columns)) strip(0, 0, TILE, 6);
  if (road(cell + map.columns)) strip(0, TILE - 6, TILE, 6);
  if (road(cell - 1)) strip(0, 0, 6, TILE);
  if (road(cell + 1)) strip(TILE - 6, 0, 6, TILE);
}

const RUGS = [['#8c3f3a', '#d8b06a'], ['#35587f', '#cfd6de'], ['#4a6b4a', '#d9c48c']] as const;

/** Dywany pod meblami w pokojach z drewnianą podłogą. */
function drawRugs(ctx: Ctx, map: GameMap): void {
  for (const [cell, look] of looks(map)) {
    if (look.column !== 0 || look.row !== 0 || map.floor[cell] !== 'wood' || (look.thing !== 'sofa' && look.thing !== 'table')) continue;
    const [x, y] = [(cell % map.columns) * TILE - 34, Math.floor(cell / map.columns) * TILE - 34];
    const [w, h] = [look.columns * TILE + 68, look.rows * TILE + 68];
    const [cloth, trim] = RUGS[look.group % RUGS.length]!;
    ctx.fillStyle = 'rgba(20, 12, 10, 0.25)';
    ctx.fillRect(x + 2, y + 3, w, h);
    ctx.fillStyle = trim;
    for (let i = 0; i < h; i += 5) ctx.fillRect(x - 5, y + i + 1, w + 10, 2);
    ctx.fillStyle = cloth;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = trim;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + 7, y + 7, w - 14, h - 14);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);
  }
}

/** Drobiazgi rozrzucone po podłodze. */
function drawDetail(ctx: Ctx, map: GameMap, cell: number, x: number, y: number, random: () => number): void {
  const floor = map.floor[cell]!;
  const chance = randomFor(cell * 5 + 3)();
  const [cx, cy] = [x + 14 + random() * 36, y + 14 + random() * 36];
  const dot = (style: string, dx: number, dy: number, rx: number, ry = rx) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.ellipse(dx, dy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  if (floor === 'grass') {
    if (chance < 0.14) {
      const petals = ['#f4e36a', '#f2f2f2', '#e98fb0', '#9fa8f0'][Math.floor(random() * 4)]!;
      for (let i = 0; i < 6; i++) {
        const [px, py] = [cx + (random() - 0.5) * 32, cy + (random() - 0.5) * 32];
        for (const [ax, ay] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) dot(petals, px + ax!, py + ay!, 1.5);
        dot('#d9862f', px, py, 1.1);
      }
    } else if (chance < 0.24) {
      for (const [size, color] of [[15, '#2c6238'], [11, '#3f854a'], [6, '#62a659']] as const) {
        for (let i = 0; i < 5; i++) dot(color, cx + Math.cos(i * 1.26) * size * 0.6, cy + Math.sin(i * 1.26) * size * 0.45, size * 0.55, size * 0.5);
      }
    } else if (chance < 0.32) {
      dot('rgba(20, 30, 20, 0.35)', cx + 2, cy + 3, 9, 6);
      dot('#8a8f94', cx, cy, 9, 6.5);
      dot('#adb2b6', cx - 2, cy - 2, 5, 3);
    }
  } else if (floor === 'sand' || floor === 'dirt') {
    if (chance < 0.12) {
      for (let i = 0; i < 4; i++) {
        const [px, py, size] = [cx + (random() - 0.5) * 30, cy + (random() - 0.5) * 24, 3 + random() * 5];
        dot('rgba(60, 40, 20, 0.35)', px + 1.5, py + 2, size, size * 0.7);
        dot('#a89880', px, py, size, size * 0.7);
      }
    }
  } else if (floor === 'road' || floor === 'concrete' || floor === 'metal') {
    if (chance < 0.07) {
      for (let i = 0; i < 4; i++) dot('rgba(15, 14, 24, 0.28)', cx + (random() - 0.5) * 18, cy + (random() - 0.5) * 14, 6 + random() * 9, 5 + random() * 6);
    } else if (chance < 0.1 && floor !== 'metal') {
      dot('#33373f', cx, cy, 13);
      dot('#5a606b', cx, cy, 11);
      ctx.fillStyle = '#33373f';
      for (let i = -2; i < 3; i++) ctx.fillRect(cx - 8, cy + i * 4 - 0.8, 16, 1.6);
    } else if (chance < 0.16 && floor === 'metal') {
      ctx.fillStyle = '#2d343d';
      ctx.fillRect(x + 12, y + 12, 40, 40);
      ctx.fillStyle = '#5b6672';
      for (let i = 0; i < 6; i++) ctx.fillRect(x + 14, y + 15 + i * 6, 36, 3);
    }
  } else if (map.indoor[cell] && chance < 0.09) {
    // Porozrzucane kartki
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(cx + (random() - 0.5) * 26, cy + (random() - 0.5) * 26);
      ctx.rotate(random() * 6);
      ctx.fillStyle = 'rgba(20, 14, 20, 0.3)';
      ctx.fillRect(-4, -5, 11, 14);
      ctx.fillStyle = '#ece8db';
      ctx.fillRect(-5, -7, 11, 14);
      ctx.fillStyle = 'rgba(60, 60, 80, 0.5)';
      for (let line = 0; line < 4; line++) ctx.fillRect(-3, -4 + line * 2.6, 7, 0.9);
      ctx.restore();
    }
  }
}

/** Przy ścianach jest trochę ciemniej, więc nie wyglądają, jakby wisiały nad podłogą. */
function drawCorners(ctx: Ctx, map: GameMap, cell: number, x: number, y: number): void {
  const reach = 18;
  const strip = (from: [number, number], to: [number, number]) => {
    const gradient = ctx.createLinearGradient(x + from[0], y + from[1], x + to[0], y + to[1]);
    gradient.addColorStop(0, 'rgba(10, 8, 24, 0.34)');
    gradient.addColorStop(1, 'rgba(10, 8, 24, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, TILE, TILE);
  };
  if (map.block[cell - 1] === 'wall') strip([0, 0], [reach, 0]);
  if (map.block[cell + 1] === 'wall') strip([TILE, 0], [TILE - reach, 0]);
  if (map.block[cell - map.columns] === 'wall') strip([0, 0], [0, reach]);
  if (map.block[cell + map.columns] === 'wall') strip([0, TILE], [0, TILE - reach]);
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
  const variant = Math.floor(randomFor(cell * 3 + 1)() * 4);
  ctx.drawImage(wallTop(map, variant, 0), x, y, TILE + 0.5, TILE + 0.5);
  // Góra ściany jest ciemniejsza niż podłoga, żeby pokoje się odcinały.
  ctx.fillStyle = 'rgba(20, 16, 40, 0.42)';
  ctx.fillRect(x, y, TILE + 0.5, TILE + 0.5);
  const column = cell % map.columns;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  if (!wall(cell - map.columns)) ctx.fillRect(x, y, TILE + 0.5, 4);
  if (column > 0 && !wall(cell - 1)) ctx.fillRect(x, y, 4, TILE + 0.5);
  ctx.fillStyle = 'rgba(10, 8, 24, 0.4)';
  if (column < map.columns - 1 && !wall(cell + 1)) ctx.fillRect(x + TILE - 4, y, 4, TILE + 0.5);
  // Ściana od strony gracza ma widoczny bok, więc wygląda na wysoką.
  if (!wall(cell + map.columns)) {
    ctx.drawImage(wallFace(map, variant, 'none', 0), x, y + TILE - 20, TILE + 0.5, 20);
    ctx.fillStyle = 'rgba(10, 8, 24, 0.22)';
    ctx.fillRect(x, y + TILE - 20, TILE + 0.5, 20);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(x, y + TILE - 22, TILE + 0.5, 2);
  }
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
