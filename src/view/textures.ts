import type { Block, GameMap } from '../game/maps.ts';
import { TILE } from '../game/maps.ts';
import { tone } from './colors.ts';
import { randomFor } from './mapArt.ts';

type Ctx = CanvasRenderingContext2D;

/** Bok ściany w jednostkach gry i gęstość obrazka. */
export const FACE_HEIGHT = 48;
const DENSITY = 2;
const COURSE = 8;
/** Na tyle stopni dzieli się uszkodzenie ściany. */
export const DAMAGE_STEPS = 9;

interface WallStyle {
  /** Cegły, bloczki albo bale pod tynkiem. */
  core: 'brick' | 'block' | 'log';
  color: string;
  joint: string;
  /** Tynk albo farba. Bez niego od razu widać środek. */
  plaster: string | null;
  /** Ile tynku brakuje od początku, od 0 do 1. */
  worn: number;
}

const STYLES: Record<string, WallStyle> = {
  house: { core: 'brick', color: '#a65a42', joint: '#c9b8a6', plaster: '#b9a7c4', worn: 0.12 },
  town: { core: 'brick', color: '#b0563c', joint: '#d0bfae', plaster: '#dcc7a2', worn: 0.4 },
  warehouse: { core: 'block', color: '#8d9298', joint: '#62676e', plaster: '#7793a6', worn: 0.14 },
  forest: { core: 'log', color: '#8a6038', joint: '#4b321c', plaster: null, worn: 0 },
  base: { core: 'brick', color: '#c08a52', joint: '#8d6a43', plaster: '#d4bd8c', worn: 0.2 },
};

export function wallStyle(map: GameMap): WallStyle {
  return STYLES[map.id] ?? STYLES.house!;
}

/** Kolory odłamków, które lecą z trafionego pola. */
export function chipColors(map: GameMap, block: Block): [string, string] {
  if (block === 'wall') {
    const style = wallStyle(map);
    return [style.plaster ?? tone(style.color, 0.25), style.color];
  }
  return block === 'crate' ? ['#d6a868', '#8d6134'] : ['#9b7247', '#5c7f86'];
}

const cache = new Map<string, HTMLCanvasElement>();

function sprite(key: string, width: number, height: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  let canvas = cache.get(key);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = width * DENSITY;
  canvas.height = height * DENSITY;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(DENSITY, DENSITY);
  draw(ctx);
  cache.set(key, canvas);
  return canvas;
}

function rect(ctx: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Nieregularna plama, na przykład odpadnięty tynk. */
function blob(ctx: Ctx, x: number, y: number, radius: number, random: () => number): void {
  const corners = 9;
  ctx.beginPath();
  for (let i = 0; i < corners; i++) {
    const angle = (i / corners) * Math.PI * 2;
    const reach = radius * (0.65 + random() * 0.55);
    ctx.lineTo(x + Math.cos(angle) * reach * 1.25, y + Math.sin(angle) * reach);
  }
  ctx.closePath();
  ctx.fill();
}

function drawCore(ctx: Ctx, style: WallStyle, width: number, height: number, random: () => number): void {
  rect(ctx, style.joint, 0, 0, width, height);
  if (style.core === 'log') {
    for (let y = 0; y < height; y += 12) {
      const color = tone(style.color, (random() - 0.5) * 0.18);
      rect(ctx, tone(color, -0.35), 0, y + 0.8, width, 10.8);
      rect(ctx, color, 0, y + 1, width, 7.5);
      rect(ctx, tone(color, 0.2), 0, y + 2, width, 2);
      for (let i = 0; i < 4; i++) rect(ctx, tone(color, -0.25), random() * width, y + 2 + random() * 6, 6 + random() * 14, 0.8);
    }
    return;
  }
  const [long, high] = style.core === 'brick' ? [16, COURSE] : [32, COURSE * 2];
  for (let y = 0, row = 0; y < height; y += high, row++) {
    for (let x = row % 2 ? -long / 2 : 0; x < width; x += long) {
      const color = tone(style.color, (random() - 0.5) * 0.34);
      rect(ctx, color, x + 0.6, y + 0.6, long - 1.2, high - 1.2);
      rect(ctx, tone(color, 0.18), x + 0.6, y + 0.6, long - 1.2, 1);
      rect(ctx, tone(color, -0.25), x + 0.6, y + high - 1.6, long - 1.2, 1);
    }
  }
}

/** Tynk z dziurami. Im większe uszkodzenie, tym więcej go odpada. */
function drawPlaster(ctx: Ctx, style: WallStyle, gone: number, random: () => number): void {
  if (!style.plaster) return;
  const layer = document.createElement('canvas');
  layer.width = TILE * DENSITY;
  layer.height = FACE_HEIGHT * DENSITY;
  const top = layer.getContext('2d')!;
  top.scale(DENSITY, DENSITY);
  rect(top, style.plaster, 0, 0, TILE, FACE_HEIGHT);
  for (let i = 0; i < 26; i++) {
    top.fillStyle = `rgba(${random() < 0.5 ? '255, 255, 255' : '40, 30, 40'}, ${0.03 + random() * 0.05})`;
    blob(top, random() * TILE, random() * FACE_HEIGHT, 3 + random() * 9, random);
  }
  rect(top, tone(style.plaster, -0.32), 0, FACE_HEIGHT - 7, TILE, 7);
  rect(top, tone(style.plaster, 0.12), 0, FACE_HEIGHT - 8, TILE, 1);
  top.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26; i++) {
    // Kolejność plam jest stała, więc uszkodzona ściana tylko traci tynk, a nie zmienia wzoru.
    const [x, y, size] = [random() * TILE, random() * FACE_HEIGHT, 5 + random() * 8];
    if (i / 26 < gone) blob(top, x, y, size, random);
    else for (let skip = 0; skip < 9; skip++) random();
  }
  // Cień pod krawędzią tynku pokazuje jego grubość.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = 'brightness(0)';
  ctx.globalAlpha = 0.45;
  ctx.drawImage(layer, 2, 3);
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

function drawCracks(ctx: Ctx, count: number, random: () => number): void {
  ctx.strokeStyle = 'rgba(20, 14, 20, 0.75)';
  for (let i = 0; i < count; i++) {
    let [x, y, angle] = [10 + random() * 44, 8 + random() * 30, random() * 6];
    ctx.lineWidth = 0.8 + random();
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 6; step++) {
      angle += (random() - 0.5) * 1.3;
      x += Math.cos(angle) * 6;
      y += Math.sin(angle) * 5;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export type WallExtra = 'none' | 'picture' | 'ivy' | 'pipe';

/** Bok ściany. `damage` od 0 do `DAMAGE_STEPS`. */
export function wallFace(map: GameMap, variant: number, extra: WallExtra, damage: number): HTMLCanvasElement {
  const style = wallStyle(map);
  return sprite(`wall ${map.id} ${variant} ${extra} ${damage}`, TILE, FACE_HEIGHT, (ctx) => {
    drawCore(ctx, style, TILE, FACE_HEIGHT, randomFor(variant * 31 + 5));
    drawPlaster(ctx, style, Math.min(1, style.worn * (0.6 + variant * 0.25) + damage / 7), randomFor(variant * 17 + 9));
    const random = randomFor(variant * 13 + 3);
    if (extra === 'picture' && damage < 4) {
      rect(ctx, 'rgba(20, 14, 20, 0.35)', 21, 11, 24, 18);
      rect(ctx, '#5b3a20', 20, 9, 24, 18);
      rect(ctx, ['#7fb4cf', '#d8a65a', '#86a96b', '#c97b6b'][variant]!, 22, 11, 20, 14);
      rect(ctx, 'rgba(30, 50, 60, 0.45)', 22, 19, 20, 6);
      rect(ctx, 'rgba(255, 244, 200, 0.8)', 35, 13, 4, 4);
    }
    if (extra === 'pipe') {
      rect(ctx, '#4b545e', 0, 8, TILE, 6);
      rect(ctx, '#a3adb8', 0, 9, TILE, 2);
      for (const x of [10, 42]) rect(ctx, '#363d45', x, 6, 4, 10);
    }
    if (extra === 'ivy' && damage < 6) {
      for (let i = 0; i < 46; i++) {
        const x = random() * TILE;
        const y = random() ** 1.6 * 40;
        ctx.fillStyle = ['#2f6b3c', '#3d8549', '#57a35a'][Math.floor(random() * 3)]!;
        ctx.beginPath();
        ctx.ellipse(x, y, 2.6, 1.9, random() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (damage > 1) drawCracks(ctx, damage, random);
    if (damage > 3) {
      // Z mocno ostrzelanej ściany wypadają całe cegły.
      for (let i = 0; i < damage - 2; i++) {
        const row = Math.floor(random() * 6);
        const x = Math.floor(random() * 4) * 16 - (row % 2 ? 8 : 0);
        rect(ctx, '#1d151a', x + 0.5, row * COURSE + 0.5, 15, 7);
        rect(ctx, tone(style.color, -0.55), x + 2, row * COURSE + 4, 13.5, 3.5);
      }
    }
    // Przy podłodze jest brudniej, a u góry widać krawędź.
    const dirt = ctx.createLinearGradient(0, 26, 0, FACE_HEIGHT);
    dirt.addColorStop(0, 'rgba(15, 10, 20, 0)');
    dirt.addColorStop(1, 'rgba(15, 10, 20, 0.4)');
    ctx.fillStyle = dirt;
    ctx.fillRect(0, 0, TILE, FACE_HEIGHT);
  });
}

/** Góra ściany z rzędem cegieł na brzegu. */
export function wallTop(map: GameMap, variant: number, damage: number): HTMLCanvasElement {
  const style = wallStyle(map);
  return sprite(`top ${map.id} ${variant} ${Math.min(2, damage >> 2)}`, TILE, TILE, (ctx) => {
    const random = randomFor(variant * 19 + 7);
    drawCore(ctx, style, TILE, TILE, random);
    if (damage < 4) {
      rect(ctx, style.plaster ? tone(style.plaster, -0.12) : 'rgba(0, 0, 0, 0)', 0, 0, TILE + 1, TILE + 1);
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = `rgba(${random() < 0.5 ? '255, 255, 255' : '30, 20, 30'}, 0.06)`;
        blob(ctx, random() * TILE, random() * TILE, 4 + random() * 9, random);
      }
      return;
    }
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = random() < 0.6 ? 'rgba(20, 12, 18, 0.7)' : tone(style.color, 0.15);
      blob(ctx, random() * TILE, random() * TILE, 3 + random() * 7, random);
    }
  });
}

/** Kawałki tynku odłupane przez kulę, z ciemną dziurą w środku. */
export function holeSprite(map: GameMap, block: Block, variant: number): HTMLCanvasElement {
  const style = wallStyle(map);
  return sprite(`hole ${block === 'wall' ? map.id : block} ${variant}`, 20, 20, (ctx) => {
    const random = randomFor(variant * 53 + 11);
    const under = block === 'wall' ? (style.plaster ? style.color : tone(style.color, 0.4)) : '#e0b777';
    ctx.fillStyle = 'rgba(20, 12, 18, 0.45)';
    blob(ctx, 10.6, 10.8, 6.4, randomFor(variant));
    ctx.fillStyle = tone(under, -0.08);
    blob(ctx, 10, 10, 6, randomFor(variant));
    ctx.fillStyle = tone(under, 0.22);
    blob(ctx, 9, 8.6, 3, random);
    ctx.fillStyle = '#150e14';
    blob(ctx, 10, 10, 2.3, random);
  });
}

/** Pęknięcia widziane z góry, dla widoku prosto z góry. */
export function crackSprite(level: number): HTMLCanvasElement {
  return sprite(`crack ${level}`, TILE, TILE, (ctx) => {
    const random = randomFor(77);
    ctx.save();
    ctx.scale(1, TILE / FACE_HEIGHT);
    drawCracks(ctx, 2 + level, random);
    ctx.restore();
    ctx.fillStyle = 'rgba(20, 12, 18, 0.55)';
    for (let i = 0; i < level * 2; i++) blob(ctx, random() * TILE, random() * TILE, 2 + random() * (2 + level * 0.8), random);
  });
}

/* Skrzynie i meble */

export type Thing = 'crate' | 'container' | 'sofa' | 'table' | 'bed' | 'counter' | 'desk';

export interface Look {
  thing: Thing;
  color: string;
  /** Prostokąt całej grupy sąsiednich pól: z ilu pól się składa i które to pole. */
  columns: number;
  rows: number;
  column: number;
  row: number;
  group: number;
}

const looksOf = new WeakMap<GameMap, Map<number, Look>>();
const CONTAINERS = ['#b5482f', '#2f6f9f', '#4f8a4a', '#c78a2b'];
const CLOTHS = ['#a8504a', '#3f6fa3', '#4f8a72', '#8a5aa0'];

/** Sąsiednie pola tego samego rodzaju to jeden przedmiot, więc wyglądają tak samo. */
export function looks(map: GameMap): Map<number, Look> {
  let all = looksOf.get(map);
  if (all) return all;
  all = new Map();
  const at = (cell: number) => map.block[cell] ?? map.broken.get(cell);
  let group = 0;
  for (let start = 0; start < map.block.length; start++) {
    const block = at(start);
    if ((block !== 'crate' && block !== 'furniture') || all.has(start)) continue;
    const cells = [start];
    const seen = new Set(cells);
    for (const cell of cells) {
      for (const next of [cell - 1, cell + 1, cell - map.columns, cell + map.columns]) {
        if (at(next) !== block || seen.has(next)) continue;
        seen.add(next);
        cells.push(next);
      }
    }
    const columns = cells.map((cell) => cell % map.columns);
    const rows = cells.map((cell) => Math.floor(cell / map.columns));
    const [left, top] = [Math.min(...columns), Math.min(...rows)];
    const size = { columns: Math.max(...columns) - left + 1, rows: Math.max(...rows) - top + 1 };
    group++;
    const floor = map.floor[start]!;
    let thing: Thing;
    if (block === 'crate') thing = cells.length > 1 && (floor === 'concrete' || floor === 'metal') && group % 3 ? 'container' : 'crate';
    else if (floor === 'tiles') thing = 'counter';
    else if (floor === 'carpet') thing = 'bed';
    else if (floor === 'metal' || floor === 'concrete') thing = 'desk';
    else thing = group % 2 ? 'sofa' : 'table';
    const color = { crate: '#b98544', container: CONTAINERS[group % 4]!, sofa: CLOTHS[group % 4]!, bed: CLOTHS[(group + 1) % 4]!, table: '#9b6a3c', counter: '#dfe3e6', desk: '#7d6248' }[thing];
    for (const cell of cells) all.set(cell, { thing, color, ...size, column: (cell % map.columns) - left, row: Math.floor(cell / map.columns) - top, group });
  }
  looksOf.set(map, all);
  return all;
}

const lookKey = (look: Look) => `${look.thing} ${look.color} ${look.columns}x${look.rows} ${look.column},${look.row}`;

export const THING_HEIGHT: Record<Thing, number> = { crate: 40, container: 44, sofa: 17, table: 20, bed: 14, counter: 24, desk: 20 };

export function thingFace(look: Look, right: boolean): HTMLCanvasElement {
  const { thing, color } = look;
  return sprite(`face ${thing} ${color} ${right} ${right ? look.row : look.column}`, TILE, FACE_HEIGHT, (ctx) => {
    const random = randomFor(look.column * 7 + look.row * 3 + 2);
    rect(ctx, color, 0, 0, TILE, FACE_HEIGHT);
    if (thing === 'crate') {
      for (let y = 0; y < FACE_HEIGHT; y += 10) {
        const plank = tone(color, (random() - 0.5) * 0.24);
        rect(ctx, plank, 0, y, TILE, 9.2);
        rect(ctx, tone(plank, -0.45), 0, y + 9.2, TILE, 0.9);
        for (let i = 0; i < 3; i++) rect(ctx, tone(plank, -0.18), random() * 50, y + 2 + random() * 5, 8 + random() * 12, 0.7);
      }
      ctx.strokeStyle = '#8d6134';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 11, TILE - 6, 34);
      ctx.beginPath();
      ctx.moveTo(5, 43);
      ctx.lineTo(TILE - 5, 13);
      ctx.stroke();
      for (const [x, y] of [[4, 12], [60, 12], [4, 44], [60, 44]]) rect(ctx, '#3a2a1b', x! - 0.8, y! - 0.8, 1.8, 1.8);
    } else if (thing === 'container') {
      for (let x = 0; x < TILE; x += 8) {
        rect(ctx, tone(color, 0.16), x, 0, 3, FACE_HEIGHT);
        rect(ctx, tone(color, -0.28), x + 4, 0, 3, FACE_HEIGHT);
      }
      rect(ctx, tone(color, -0.4), 0, 4, TILE, 4);
      rect(ctx, tone(color, -0.4), 0, FACE_HEIGHT - 5, TILE, 5);
      if (!right && look.column === 0) rect(ctx, 'rgba(240, 240, 235, 0.85)', 14, 17, 30, 9);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = 'rgba(96, 52, 26, 0.5)';
        blob(ctx, random() * TILE, 30 + random() * 16, 1.5 + random() * 3, random);
      }
    } else if (thing === 'counter' || thing === 'desk') {
      const from = FACE_HEIGHT - THING_HEIGHT[thing];
      rect(ctx, tone(color, -0.06), 0, from, TILE, 30);
      rect(ctx, tone(color, -0.4), 0, from + 3, TILE, 1.2);
      ctx.strokeStyle = tone(color, -0.4);
      ctx.lineWidth = 1;
      for (const x of [2, 33]) {
        ctx.strokeRect(x, from + 6, 29, THING_HEIGHT[thing] - 9);
        rect(ctx, '#4d5560', x + 11, from + 9, 8, 1.6);
      }
    } else if (thing === 'table') {
      const from = FACE_HEIGHT - THING_HEIGHT.table;
      ctx.clearRect(0, 0, TILE, FACE_HEIGHT);
      rect(ctx, 'rgba(12, 10, 20, 0.62)', 0, from + 6, TILE, 20);
      rect(ctx, tone(color, -0.1), 0, from, TILE, 6);
      const last = right ? look.row === look.rows - 1 : look.column === look.columns - 1;
      const first = right ? look.row === 0 : look.column === 0;
      if (first) rect(ctx, tone(color, -0.25), right ? TILE - 9 : 3, from + 5, 6, 20);
      if (last) rect(ctx, tone(color, -0.25), right ? 3 : TILE - 9, from + 5, 6, 20);
    } else {
      const from = FACE_HEIGHT - THING_HEIGHT[thing];
      rect(ctx, tone(color, -0.08), 0, from, TILE, 24);
      rect(ctx, tone(color, -0.32), 0, from + 7, TILE, 1.2);
      rect(ctx, '#3a2a1b', 0, FACE_HEIGHT - 3, TILE, 3);
      if (thing === 'bed') rect(ctx, '#e9e4da', 0, from, TILE, 4);
    }
  });
}

/** Przedmiot widziany z góry. Używają tego oba widoki. */
export function thingTop(look: Look): HTMLCanvasElement {
  const { thing, color, column, row, columns, rows } = look;
  return sprite(`above ${lookKey(look)}`, TILE, TILE, (ctx) => {
    const random = randomFor(look.group * 11 + column * 5 + row * 3);
    const edge = { left: column === 0, right: column === columns - 1, top: row === 0, bottom: row === rows - 1 };
    rect(ctx, color, 0, 0, TILE, TILE);
    const rim = (width: number, style: string) => {
      if (edge.left) rect(ctx, style, 0, 0, width, TILE);
      if (edge.right) rect(ctx, style, TILE - width, 0, width, TILE);
      if (edge.top) rect(ctx, style, 0, 0, TILE, width);
      if (edge.bottom) rect(ctx, style, 0, TILE - width, TILE, width);
    };
    const wood = (base: string, size: number) => {
      for (let y = 0; y < TILE; y += size) {
        const plank = tone(base, (random() - 0.5) * 0.2);
        rect(ctx, plank, 0, y, TILE, size - 0.8);
        rect(ctx, tone(plank, -0.4), 0, y + size - 0.8, TILE, 0.8);
        for (let i = 0; i < 3; i++) rect(ctx, tone(plank, -0.16), random() * 48, y + 2 + random() * (size - 5), 8 + random() * 12, 0.7);
      }
    };
    if (thing === 'crate') {
      wood(color, 10.7);
      ctx.strokeStyle = '#8d6134';
      ctx.lineWidth = 7;
      ctx.strokeRect(3.5, 3.5, TILE - 7, TILE - 7);
      ctx.beginPath();
      ctx.moveTo(6, 6);
      ctx.lineTo(TILE - 6, TILE - 6);
      ctx.stroke();
      for (const [x, y] of [[4, 4], [60, 4], [4, 60], [60, 60]]) rect(ctx, '#3a2a1b', x! - 1, y! - 1, 2, 2);
    } else if (thing === 'container') {
      const along = columns >= rows;
      for (let i = 0; i < TILE; i += 8) {
        if (along) {
          rect(ctx, tone(color, 0.18), i, 0, 3, TILE);
          rect(ctx, tone(color, -0.2), i + 4, 0, 3, TILE);
        } else {
          rect(ctx, tone(color, 0.18), 0, i, TILE, 3);
          rect(ctx, tone(color, -0.2), 0, i + 4, TILE, 3);
        }
      }
      rim(5, tone(color, -0.35));
    } else if (thing === 'counter') {
      rect(ctx, '#c4cbd1', 0, 0, TILE, TILE);
      if ((column + row) % 2 === 0) {
        rect(ctx, '#2c323b', 12, 12, 40, 40);
        for (const [x, y] of [[23, 23], [41, 23], [23, 41], [41, 41]]) {
          ctx.strokeStyle = '#8a4a3a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x!, y!, 6, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        rect(ctx, '#8b959f', 12, 14, 40, 34);
        rect(ctx, '#5d6771', 16, 18, 32, 26);
        rect(ctx, '#e7ecf0', 30, 8, 4, 16);
      }
      rim(4, '#eef1f3');
    } else if (thing === 'table' || thing === 'desk') {
      wood(color, 12.8);
      rim(3, tone(color, -0.3));
      if (thing === 'desk') {
        rect(ctx, '#1f2530', 14, 12, 36, 8);
        rect(ctx, '#7fd0e8', 16, 18, 32, 2.5);
        rect(ctx, '#39414f', 18, 30, 28, 10);
        rect(ctx, '#f0ede2', 14, 46, 12, 14);
      } else {
        for (const [x, y, plate] of [[20, 22, 9], [46, 40, 7]]) {
          ctx.fillStyle = '#f1efe8';
          ctx.beginPath();
          ctx.arc(x!, y!, plate!, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = plate === 9 ? '#c9563c' : '#7a4a24';
          ctx.beginPath();
          ctx.arc(x!, y!, plate! * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (thing === 'sofa') {
      rim(13, tone(color, -0.22));
      rim(3, tone(color, 0.1));
      ctx.strokeStyle = tone(color, -0.35);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(edge.left ? 14 : 1, edge.top ? 14 : 1, TILE - (edge.left ? 14 : 1) - (edge.right ? 14 : 1), TILE - (edge.top ? 14 : 1) - (edge.bottom ? 14 : 1));
      if (edge.left) {
        ctx.fillStyle = '#e8cf9a';
        ctx.beginPath();
        ctx.roundRect(16, 20, 18, 22, 5);
        ctx.fill();
      }
    } else {
      // Łóżko: poduszka od góry, a dalej koc.
      rect(ctx, '#ece7dc', 0, 0, TILE, TILE);
      rect(ctx, color, 0, edge.top ? 26 : 0, TILE, TILE);
      rect(ctx, tone(color, 0.25), 0, edge.top ? 26 : 0, TILE, edge.top ? 6 : 0);
      for (let i = 0; i < 4; i++) rect(ctx, tone(color, -0.12), 6 + i * 16, edge.top ? 34 : 0, 4, TILE);
      if (edge.top) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(9, 6, 46, 16, 6);
        ctx.fill();
      }
      rim(3, '#7a5a3a');
    }
  });
}
