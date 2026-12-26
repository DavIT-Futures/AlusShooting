import { TILE, type Block, type GameMap } from '../game/maps.ts';
import { darken, tone } from './colors.ts';
import type { Shade } from './lights.ts';
import { randomFor } from './mapArt.ts';
import type { Projection } from './projection.ts';

type Ctx = CanvasRenderingContext2D;

export const BLOCK_HEIGHT: Record<Block, number> = { wall: 48, crate: 40, furniture: 17, tree: 62, water: 0 };

export interface Solid {
  cell: number;
  block: Block;
  x: number;
  y: number;
  /** Im większa, tym bliżej patrzącego. */
  depth: number;
  height: number;
  color: string;
  /** Czy widać bok od strony +x i od strony +y. */
  right: boolean;
  left: boolean;
}

export function solidsOf(map: GameMap): Solid[] {
  const list: Solid[] = [];
  map.block.forEach((block, cell) => {
    if (!block || block === 'water') return;
    const column = cell % map.columns;
    const row = Math.floor(cell / map.columns);
    const height = BLOCK_HEIGHT[block];
    const covers = (other: number) => {
      const next = map.block[other];
      return next !== null && next !== undefined && next !== 'tree' && BLOCK_HEIGHT[next] >= height;
    };
    const cloth = map.floor[cell] === 'carpet' || map.floor[cell] === 'wood' ? '#2f8f83' : '#c9d0d6';
    list.push({
      cell,
      block,
      x: column * TILE,
      y: row * TILE,
      depth: (column + row + 1) * TILE,
      height,
      color: block === 'wall' ? map.wall : block === 'crate' ? '#b98544' : cloth,
      right: column < map.columns - 1 && !covers(cell + 1),
      left: row < map.rows - 1 && !covers(cell + map.columns),
    });
  });
  return list.sort((a, b) => a.depth - b.depth);
}

/** Pudełko z dwoma widocznymi bokami. Każdy bok jest tak jasny, jak podłoga tuż przed nim. */
export function drawSolid(ctx: Ctx, view: Projection, shade: Shade, solid: Solid): void {
  if (solid.block === 'tree') return drawTree(ctx, view, shade, solid);
  const { x, y, height, color } = solid;
  const far = TILE + 7;
  const right = solid.right ? [shade.at(x + far, y + 8), shade.at(x + far, y + TILE - 8)] : null;
  const left = solid.left ? [shade.at(x + 8, y + far), shade.at(x + TILE - 8, y + far)] : null;
  view.upright(ctx);
  if (left) side(ctx, view, solid, [x, y + TILE], [x + TILE, y + TILE], tone(color, -0.3), left);
  if (right) side(ctx, view, solid, [x + TILE, y + TILE], [x + TILE, y], tone(color, -0.12), [right[1]!, right[0]!]);

  // Góra jest widoczna także w nocy, ale słabo, żeby było wiadomo, gdzie stoją ściany.
  const lit = Math.min(...(left ?? [0.72]), ...(right ?? [0.72]));
  const wall = solid.block === 'wall';
  const top = shade.night ? (wall ? 0.42 + lit * 0.42 : 0.25 + lit * 0.68) : 0.14;
  view.floor(ctx, view.scale, height);
  ctx.fillStyle = darken(tone(color, 0.12), top);
  ctx.fillRect(x, y, TILE + 0.6, TILE + 0.6);
  if (solid.block === 'crate') {
    ctx.strokeStyle = darken('#7d5228', top);
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 6);
    ctx.lineTo(x + TILE - 6, y + TILE - 6);
    ctx.moveTo(x + TILE - 6, y + 6);
    ctx.lineTo(x + 6, y + TILE - 6);
    ctx.stroke();
  }
  if (wall) {
    ctx.fillStyle = darken(tone(color, 0.4), top);
    if (solid.right) ctx.fillRect(x + TILE - 3, y, 3, TILE);
    if (solid.left) ctx.fillRect(x, y + TILE - 3, TILE, 3);
  }
}

function side(ctx: Ctx, view: Projection, solid: Solid, from: number[], to: number[], color: string, dark: number[]): void {
  const a = view.point(from[0]!, from[1]!);
  const b = view.point(to[0]!, to[1]!);
  const { height } = solid;
  if (Math.abs(dark[0]! - dark[1]!) < 0.04) ctx.fillStyle = darken(color, dark[0]!);
  else {
    const gradient = ctx.createLinearGradient(a.x, 0, b.x, 0);
    gradient.addColorStop(0, darken(color, dark[0]!));
    gradient.addColorStop(1, darken(color, dark[1]!));
    ctx.fillStyle = gradient;
  }
  ctx.beginPath();
  ctx.moveTo(a.x - 0.3, a.y);
  ctx.lineTo(b.x + 0.3, b.y);
  ctx.lineTo(b.x + 0.3, b.y - height);
  ctx.lineTo(a.x - 0.3, a.y - height);
  ctx.fill();
  if (solid.block === 'furniture') return;
  // Deski na skrzyni albo cegły na ścianie
  const rows = solid.block === 'crate' ? 3 : 4;
  ctx.strokeStyle = 'rgba(5, 7, 22, 0.28)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 1; i < rows; i++) {
    const h = (height * i) / rows;
    ctx.moveTo(a.x, a.y - h);
    ctx.lineTo(b.x, b.y - h);
  }
  if (solid.block === 'wall') {
    for (let i = 0; i < rows; i++) {
      for (const part of i % 2 ? [0.25, 0.75] : [0.02, 0.5]) {
        const [x, y] = [a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part];
        ctx.moveTo(x, y - (height * i) / rows);
        ctx.lineTo(x, y - (height * (i + 1)) / rows);
      }
    }
  }
  ctx.stroke();
}

function drawTree(ctx: Ctx, view: Projection, shade: Shade, solid: Solid): void {
  const [x, y] = [solid.x + TILE / 2, solid.y + TILE / 2];
  const dark = Math.min(shade.at(x + 32, y), shade.at(x, y + 32), shade.at(x - 32, y), shade.at(x, y - 32));
  const random = randomFor(solid.cell + 1);
  const base = view.point(x, y);
  view.upright(ctx);
  ctx.fillStyle = darken('#6b4a2c', dark);
  ctx.fillRect(base.x - 6, base.y - 30, 12, 32);
  const turn = random() * 6;
  for (const [height, radius, color] of [[34, 27, '#2f6b3c'], [44, 23, '#3d8549'], [56, 15, '#57a35a']] as const) {
    ctx.fillStyle = darken(color, dark);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = turn + (i / 6) * Math.PI * 2;
      const px = base.x + Math.cos(angle) * radius * 0.6;
      const py = base.y - height + Math.sin(angle) * radius * 0.38;
      ctx.moveTo(px + radius * 0.55, py);
      ctx.arc(px, py, radius * 0.55, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}
