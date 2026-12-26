import { TILE, type Block, type GameMap, type Point } from './maps.ts';

export const TREE_RADIUS = 27;

export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function cellAt(map: GameMap, x: number, y: number): number {
  return Math.floor(y / TILE) * map.columns + Math.floor(x / TILE);
}

export function cellCenter(map: GameMap, cell: number): Point {
  return { x: ((cell % map.columns) + 0.5) * TILE, y: (Math.floor(cell / map.columns) + 0.5) * TILE };
}

/** Odległość do okręgu wzdłuż promienia albo nieskończoność, gdy promień go mija. */
export function rayCircle(x: number, y: number, dx: number, dy: number, cx: number, cy: number, radius: number): number {
  const along = (cx - x) * dx + (cy - y) * dy;
  const side = (cx - x) * dy - (cy - y) * dx;
  const half = radius * radius - side * side;
  if (half < 0 || along + Math.sqrt(half) < 0) return Infinity;
  return Math.max(0, along - Math.sqrt(half));
}

/** Jak daleko doleci promień o kierunku (dx, dy), zanim trafi na zajęte pole. `dx` i `dy` mają długość 1. */
export function raycast(map: GameMap, x: number, y: number, dx: number, dy: number, max: number, blocked = map.opaque): number {
  let column = Math.floor(x / TILE);
  let row = Math.floor(y / TILE);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const deltaX = dx === 0 ? Infinity : TILE / Math.abs(dx);
  const deltaY = dy === 0 ? Infinity : TILE / Math.abs(dy);
  let nextX = dx === 0 ? Infinity : ((dx > 0 ? column + 1 : column) * TILE - x) / dx;
  let nextY = dy === 0 ? Infinity : ((dy > 0 ? row + 1 : row) * TILE - y) / dy;
  let distance = 0;
  while (distance < max) {
    if (column < 0 || row < 0 || column >= map.columns || row >= map.rows) return distance;
    const cell = row * map.columns + column;
    if (blocked[cell]) {
      if (map.block[cell] !== 'tree') return distance;
      const hit = rayCircle(x, y, dx, dy, (column + 0.5) * TILE, (row + 0.5) * TILE, TREE_RADIUS);
      if (hit < Infinity) return Math.min(hit, max);
    }
    if (nextX < nextY) {
      distance = nextX;
      nextX += deltaX;
      column += stepX;
    } else {
      distance = nextY;
      nextY += deltaY;
      row += stepY;
    }
  }
  return max;
}

export function canSee(map: GameMap, a: Point, b: Point): boolean {
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  if (distance < 1) return true;
  return raycast(map, a.x, a.y, (b.x - a.x) / distance, (b.y - a.y) / distance, distance) >= distance - 0.01;
}

/** Najmniejsza odległość punktu od odcinka. */
export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const part = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - dx * part, point.y - a.y - dy * part);
}

/** Czy postać o danym promieniu przejdzie prosto z punktu do punktu. */
export function canWalk(map: GameMap, a: Point, b: Point, radius: number): boolean {
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  if (distance < 1) return true;
  const dx = (b.x - a.x) / distance;
  const dy = (b.y - a.y) / distance;
  for (const side of [-radius, radius]) {
    if (raycast(map, a.x - dy * side, a.y + dx * side, dx, dy, distance, map.solid) < distance - 0.01) return false;
  }
  return true;
}

/** Wypycha koło ze ścian i przedmiotów. */
export function pushOut(map: GameMap, point: Point, radius: number): void {
  const column = Math.floor(point.x / TILE);
  const row = Math.floor(point.y / TILE);
  for (let r = row - 1; r <= row + 1; r++) {
    for (let c = column - 1; c <= column + 1; c++) {
      if (r < 0 || c < 0 || r >= map.rows || c >= map.columns) continue;
      const cell = r * map.columns + c;
      if (!map.solid[cell]) continue;
      const tree = map.block[cell] === 'tree';
      const nearX = tree ? (c + 0.5) * TILE : Math.max(c * TILE, Math.min(point.x, (c + 1) * TILE));
      const nearY = tree ? (r + 0.5) * TILE : Math.max(r * TILE, Math.min(point.y, (r + 1) * TILE));
      const reach = tree ? radius + TREE_RADIUS : radius;
      const dx = point.x - nearX;
      const dy = point.y - nearY;
      const distance = Math.hypot(dx, dy);
      if (distance >= reach || distance === 0) continue;
      point.x = nearX + (dx / distance) * reach;
      point.y = nearY + (dy / distance) * reach;
    }
  }
}

const cornersOf = new WeakMap<GameMap, Point[]>();

/** Rogi ścian. Tylko tam światło może się urwać, więc tam celują promienie. */
function corners(map: GameMap): Point[] {
  let list = cornersOf.get(map);
  if (list) return list;
  list = [];
  const square = (row: number, column: number) => {
    const cell = row * map.columns + column;
    return map.opaque[cell] && map.block[cell] !== 'tree' ? 1 : 0;
  };
  for (let row = 1; row < map.rows; row++) {
    for (let column = 1; column < map.columns; column++) {
      const [a, b, c, d] = [square(row - 1, column - 1), square(row - 1, column), square(row, column - 1), square(row, column)];
      const count = a + b + c + d;
      if (count === 1 || count === 3 || (count === 2 && a === d)) list.push({ x: column * TILE, y: row * TILE });
    }
  }
  map.block.forEach((block, cell) => {
    if (block === 'tree') list.push(cellCenter(map, cell));
  });
  cornersOf.set(map, list);
  return list;
}

/** Zamienia ścianę, skrzynię albo mebel w gruz, po którym można chodzić. Zwraca to, co tam stało. */
export function breakCell(map: GameMap, cell: number): Block | null {
  const block = map.block[cell];
  const column = cell % map.columns;
  const row = Math.floor(cell / map.columns);
  // Mur dookoła mapy zostaje, żeby nikt z niej nie wyszedł.
  if (column < 1 || row < 1 || column >= map.columns - 1 || row >= map.rows - 1) return null;
  if (block !== 'wall' && block !== 'crate' && block !== 'furniture') return null;
  map.block[cell] = null;
  map.solid[cell] = map.opaque[cell] = false;
  map.broken.set(cell, block);
  map.cracks.delete(cell);
  cornersOf.delete(map);
  return block;
}

/**
 * Kształt oświetlonego miejsca: punkty x, y po kolei. Światło świeci od kąta `facing` o `half` w obie strony.
 * `bleed` wpuszcza je trochę w ścianę, żeby było widać jej brzeg.
 */
export function lightShape(map: GameMap, x: number, y: number, radius: number, facing = 0, half = Math.PI, bleed = 12): number[] {
  const angles: number[] = [];
  const steps = Math.max(8, Math.ceil(half * 14));
  for (let i = 0; i <= steps; i++) angles.push(-half + (2 * half * i) / steps);
  const add = (angle: number) => {
    const relative = wrapAngle(angle - facing);
    if (Math.abs(relative) < half) angles.push(relative);
  };
  for (const corner of corners(map)) {
    const dx = corner.x - x;
    const dy = corner.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance > radius + TILE) continue;
    const angle = Math.atan2(dy, dx);
    const tree = corner.x % TILE !== 0;
    const spread = tree ? Math.asin(Math.min(1, TREE_RADIUS / Math.max(distance, TREE_RADIUS))) : 0;
    add(angle - spread - 0.0008);
    add(angle + spread + 0.0008);
    if (tree) {
      add(angle - spread * 0.95);
      add(angle - spread * 0.5);
      add(angle + spread * 0.5);
      add(angle + spread * 0.95);
    }
    add(angle);
  }
  angles.sort((a, b) => a - b);
  const shape: number[] = half < Math.PI ? [x, y] : [];
  for (const relative of angles) {
    const dx = Math.cos(facing + relative);
    const dy = Math.sin(facing + relative);
    const hit = raycast(map, x, y, dx, dy, radius);
    const distance = hit < radius ? hit + bleed : radius;
    shape.push(x + dx * distance, y + dy * distance);
  }
  return shape;
}

/** Droga po polach, od następnego pola do celu. Pusta, gdy nie da się dojść. */
export function findPath(map: GameMap, from: number, to: number): number[] {
  if (from === to || map.solid[to] !== false) return [];
  const previous = new Int32Array(map.solid.length).fill(-1);
  previous[to] = to;
  const queue = [to];
  // Szukamy od celu, więc potem idziemy po śladach już we właściwą stronę.
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]!;
    if (cell === from) break;
    for (const next of [cell - 1, cell + 1, cell - map.columns, cell + map.columns]) {
      if (map.solid[next] !== false || previous[next] !== -1) continue;
      previous[next] = cell;
      queue.push(next);
    }
  }
  if (previous[from] === -1) return [];
  const path: number[] = [];
  for (let cell = previous[from]!; ; cell = previous[cell]!) {
    path.push(cell);
    if (cell === to) return path;
  }
}
