import { TILE, type Block, type GameMap } from '../game/maps.ts';
import { darken, tone } from './colors.ts';
import type { Shade } from './lights.ts';
import { randomFor } from './mapArt.ts';
import type { Projection } from './projection.ts';
import { edgeOf, SIDES, type Hole, type Ruins } from './ruins.ts';
import { DAMAGE_STEPS, FACE_HEIGHT, holeSprite, crackSprite, looks, THING_HEIGHT, thingFace, thingTop, wallFace, wallStyle, wallTop, type Look, type WallExtra } from './textures.ts';

type Ctx = CanvasRenderingContext2D;

export interface Solid {
  cell: number;
  block: Block;
  x: number;
  y: number;
  height: number;
  /** Kolor używany, gdy ściana jest półprzezroczysta. */
  color: string;
  look: Look | null;
  variant: number;
  /** Ozdoby, pola przed bokami i to, czy widać bok. Kolejność boków jak w `SIDES`. */
  extras: WallExtra[];
  fronts: number[];
  open: boolean[];
}

/** Obraz, bluszcz albo rura na ścianie, zależnie od tego, co jest przed nią. */
function extraFor(map: GameMap, front: number, random: () => number): WallExtra {
  const chance = random();
  const floor = map.floor[front];
  if (floor === 'grass') return chance < 0.3 ? 'ivy' : 'none';
  if (!map.indoor[front] || map.block[front]) return 'none';
  if (floor === 'concrete' || floor === 'metal') return chance < 0.22 ? 'pipe' : 'none';
  return chance < 0.2 ? 'picture' : 'none';
}

export function solidsOf(map: GameMap): Solid[] {
  const list: Solid[] = [];
  const things = looks(map);
  const heightOf = (cell: number) => {
    const block = map.block[cell];
    if (block === 'wall') return FACE_HEIGHT;
    return things.has(cell) && block ? THING_HEIGHT[things.get(cell)!.thing] : 0;
  };
  map.block.forEach((block, cell) => {
    if (!block || block === 'water') return;
    const column = cell % map.columns;
    const row = Math.floor(cell / map.columns);
    const height = heightOf(cell);
    const random = randomFor(cell * 3 + 1);
    const look = things.get(cell) ?? null;
    const style = wallStyle(map);
    list.push({
      cell,
      block,
      x: column * TILE,
      y: row * TILE,
      height,
      look,
      color: look?.color ?? style.plaster ?? style.color,
      variant: Math.floor(random() * 4),
      extras: SIDES.map(([dx, dy]) => extraFor(map, cell + dx + dy * map.columns, random)),
      fronts: SIDES.map(([dx, dy]) => cell + dx + dy * map.columns),
      open: SIDES.map(([dx, dy]) => {
        const inside = column + dx >= 0 && row + dy >= 0 && column + dx < map.columns && row + dy < map.rows;
        return !inside || heightOf(cell + dx + dy * map.columns) < height;
      }),
    });
  });
  return list;
}

/** Stopień uszkodzenia pola od 0 do `DAMAGE_STEPS`. */
export function damageLevel(map: GameMap, cell: number): number {
  const damage = map.cracks.get(cell);
  return damage === undefined ? 0 : Math.min(DAMAGE_STEPS, 1 + Math.floor(damage * DAMAGE_STEPS));
}

/**
 * Pudełko z dwoma widocznymi bokami. Każdy bok jest tak jasny, jak podłoga tuż przed nim.
 * `ghost` to uproszczony rysunek ściany, przez którą widać ludzika.
 */
export function drawSolid(ctx: Ctx, view: Projection, shade: Shade, map: GameMap, solid: Solid, holes: Map<number, Hole[]>, ruins: Ruins, ghost: boolean): void {
  if (solid.block === 'tree') return drawTree(ctx, view, shade, solid);
  const { x, y, look, cell, variant, height } = solid;
  const wall = solid.block === 'wall';
  const { rise } = view;
  const sides = [view.turn, (view.turn + 1) % 4];
  // Przez dziurę w sąsiedniej ścianie widać też bok, który normalnie jest zasłonięty.
  const dark = sides.map((side) => {
    if (!solid.open[side] && !(wall && ruins.has(solid.fronts[side]!) && map.block[solid.fronts[side]!])) return null;
    const [dx, dy] = SIDES[side]!;
    const [ax, ay, bx, by] = edgeOf(side, x, y, TILE);
    const [stepX, stepY] = [((bx - ax) / TILE) * 8, ((by - ay) / TILE) * 8];
    return [shade.at(ax + dx * 7 + stepX, ay + dy * 7 + stepY), shade.at(bx + dx * 7 - stepX, by + dy * 7 - stepY)];
  });
  // Góra jest widoczna także w nocy, ale słabo, żeby było wiadomo, gdzie stoją ściany.
  const lit = Math.min(...dark.flatMap((pair) => pair ?? [0.72]));
  const top = shade.night ? (wall ? 0.48 + lit * 0.38 : 0.2 + lit * 0.72) : 0.08;

  if (wall && ruins.has(cell)) {
    const [left, right] = dark.map((pair) => (pair ? (pair[0]! + pair[1]!) / 2 : lit));
    ruins.draw(ctx, view, map, cell, variant, solid.extras, holes, [left!, right!, top]);
    return;
  }

  const level = damageLevel(map, cell);
  const side = (side: number, light: number[], own: number, image: HTMLCanvasElement) => {
    const [ax, ay, bx, by] = edgeOf(side, x, y, TILE);
    const a = view.point(ax, ay);
    const b = view.point(bx, by);
    view.upright(ctx);
    ctx.transform((b.x - a.x) / TILE, (b.y - a.y) / TILE, 0, rise, a.x, a.y - FACE_HEIGHT * rise);
    const from = FACE_HEIGHT - height;
    const [first, last] = light.map((value) => 1 - (1 - value) * (1 - own)) as [number, number];
    if (ghost) {
      ctx.fillStyle = darken(solid.color, first);
      ctx.fillRect(0, from, TILE, height);
      return;
    }
    const density = image.width / TILE;
    // Przedmiot oglądany z tyłu to lustrzane odbicie przodu.
    const mirrored = look !== null && side > 1;
    if (mirrored) ctx.transform(-1, 0, 0, 1, TILE, 0);
    ctx.drawImage(image, 0, from * density, image.width, height * density, mirrored ? -0.4 : 0, from, TILE + 0.4, height);
    if (mirrored) ctx.transform(-1, 0, 0, 1, TILE, 0);
    for (const hole of holes.get(cell * 4 + side) ?? []) {
      if (hole.v > from + 3) ctx.drawImage(holeSprite(map, solid.block, hole.variant), hole.u - 6, hole.v - 6, 12, 12);
    }
    if (level > 1) {
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = level / DAMAGE_STEPS;
      ctx.drawImage(crackSprite(level), 0, from, TILE, height);
      ctx.globalAlpha = alpha;
    }
    if (Math.abs(first - last) < 0.04) ctx.fillStyle = `rgba(5, 7, 22, ${first})`;
    else {
      const gradient = ctx.createLinearGradient(0, 0, TILE, 0);
      gradient.addColorStop(0, `rgba(5, 7, 22, ${first})`);
      gradient.addColorStop(1, `rgba(5, 7, 22, ${last})`);
      ctx.fillStyle = gradient;
    }
    ctx.fillRect(0, from, TILE + 0.4, height);
  };
  sides.forEach((one, i) => {
    const light = dark[i];
    if (light) side(one, light, i ? 0.06 : 0.26, look ? thingFace(look, one % 2 === 1) : wallFace(map, (variant + one) % 4, solid.extras[one]!, 0));
  });

  view.floor(ctx, view.scale, height);
  if (ghost) {
    ctx.fillStyle = darken(tone(solid.color, 0.1), top);
    ctx.fillRect(x, y, TILE + 0.6, TILE + 0.6);
    return;
  }
  ctx.drawImage(look ? thingTop(look) : wallTop(map, variant, 0), x, y, TILE + 0.6, TILE + 0.6);
  ctx.fillStyle = `rgba(5, 7, 22, ${top})`;
  ctx.fillRect(x, y, TILE + 0.6, TILE + 0.6);
  if (!wall) return;
  ctx.fillStyle = darken(tone(solid.color, 0.35), top);
  for (const one of sides) {
    if (!solid.open[one]) continue;
    if (one % 2) ctx.fillRect(one === 1 ? x + TILE - 3 : x, y, 3, TILE);
    else ctx.fillRect(x, one === 0 ? y + TILE - 3 : y, TILE, 3);
  }
}

function drawTree(ctx: Ctx, view: Projection, shade: Shade, solid: Solid): void {
  const [x, y] = [solid.x + TILE / 2, solid.y + TILE / 2];
  const dark = Math.min(shade.at(x + 32, y), shade.at(x, y + 32), shade.at(x - 32, y), shade.at(x, y - 32));
  const random = randomFor(solid.cell + 1);
  const spot = view.point(x, y);
  const base = { x: 0, y: 0 };
  view.upright(ctx);
  ctx.transform(1, 0, 0, view.rise, spot.x, spot.y);
  // Pień z korzeniami i jaśniejszą stroną
  ctx.fillStyle = darken('#5a3d24', dark);
  ctx.beginPath();
  ctx.moveTo(base.x - 12, base.y + 4);
  ctx.lineTo(base.x - 6, base.y - 8);
  ctx.lineTo(base.x - 5, base.y - 34);
  ctx.lineTo(base.x + 5, base.y - 34);
  ctx.lineTo(base.x + 6, base.y - 8);
  ctx.lineTo(base.x + 13, base.y + 3);
  ctx.lineTo(base.x + 2, base.y);
  ctx.fill();
  ctx.fillStyle = darken('#7d5834', dark);
  ctx.fillRect(base.x + 1, base.y - 34, 3, 30);
  const turn = random() * 6;
  const warm = random() < 0.3;
  const colors = warm ? ['#4d6b2c', '#6a8a37', '#8fab4a', '#b3c763'] : ['#24573a', '#327446', '#4a944f', '#74b562'];
  for (const [i, [height, radius]] of ([[32, 28], [42, 25], [53, 19], [62, 11]] as const).entries()) {
    ctx.fillStyle = darken(colors[i]!, dark);
    ctx.beginPath();
    for (let leaf = 0; leaf < 8; leaf++) {
      const angle = turn + i * 0.4 + (leaf / 8) * Math.PI * 2;
      const size = radius * (0.38 + 0.12 * ((leaf * 7 + i) % 3));
      const px = base.x + Math.cos(angle) * radius * 0.68;
      const py = base.y - height + Math.sin(angle) * radius * 0.42;
      ctx.moveTo(px + size, py);
      ctx.arc(px, py, size, 0, Math.PI * 2);
    }
    ctx.rect(base.x - radius * 0.5, base.y - height - radius * 0.3, radius, radius * 0.6);
    ctx.fill();
  }
}
