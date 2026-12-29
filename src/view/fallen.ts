import { cellAt } from '../game/geometry.ts';
import type { GameMap } from '../game/maps.ts';
import { styleOf } from '../game/skins.ts';
import type { Fighter } from '../game/world.ts';
import { darken, tone } from './colors.ts';
import { clothesOf, HELMET_COLOR, OUTLINE, SKIN, VEST_COLOR } from './figures.ts';
import type { Projection } from './projection.ts';

type Ctx = CanvasRenderingContext2D;

/** Tyle sekund trwa upadek, potem leżenie, a na końcu znikanie. */
export const FALL_TIME = 0.5;
const LIE_TIME = 1.7;
const FADE_TIME = 0.7;
/** Tyle miejsca zajmuje leżący ludzik, licząc od stóp. */
const LENGTH = 50;

export interface Body {
  /** Kopia postaci z chwili trafienia, bo prawdziwa zaraz wraca do gry w innym miejscu. */
  fighter: Fighter;
  /** W którą stronę pada, na mapie. */
  way: number;
  age: number;
  landed: boolean;
}

/** Kula, z których złożony jest padający ludzik: do przodu, w bok, w górę, promień. */
type Ball = [forward: number, side: number, up: number, radius: number, color: string];

/** Pada od strzału, ale nie w ścianę. */
export function newBody(map: GameMap, fighter: Fighter, wanted: number): Body {
  const free = (way: number) => [0.5, 1].every((part) => !map.solid[cellAt(map, fighter.x + Math.cos(way) * LENGTH * part, fighter.y + Math.sin(way) * LENGTH * part)]);
  const way = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI].map((turn) => wanted + turn).find(free) ?? wanted;
  return { fighter: { ...fighter }, way, age: 0, landed: false };
}

export const isGone = (body: Body) => body.age > FALL_TIME + LIE_TIME + FADE_TIME;

/** Środek leżącego ludzika, na przykład na kurz przy upadku. */
export function middleOf({ fighter, way }: Body): { x: number; y: number } {
  return { x: fighter.x + Math.cos(way) * 26, y: fighter.y + Math.sin(way) * 26 };
}

function ballsOf(fighter: Fighter, limp: number): Ball[] {
  const look = clothesOf(fighter);
  const { hat } = styleOf(fighter.style);
  const balls: Ball[] = [];
  const line = (from: [number, number, number], to: [number, number, number], count: number, radius: number, color: string) => {
    for (let i = 0; i < count; i++) {
      const part = i / (count - 1);
      balls.push([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part, from[2] + (to[2] - from[2]) * part, radius, color]);
    }
  };
  // Im bardziej leży, tym szerzej rozrzuca ręce i nogi.
  for (const side of [-1, 1]) {
    const foot = side * (6.5 + limp * (side > 0 ? 6 : 3));
    line([limp * 2, foot, 3], [0, side * 5.5, 15], 5, 5, look.pants);
    balls.push([3, foot, 2.5, 5.5, '#1d2030']);
  }
  line([-11, -4, 20], [-11, 4, 20], 3, 6.5, tone(look.dark, -0.15));
  for (const up of [16, 20, 24, 27]) line([0, up > 26 ? -7 : -8.5, up], [0, up > 26 ? 7 : 8.5, up], 4, 8.5, up < 19 ? look.dark : look.shirt);
  if (look.spots) for (const [side, up] of [[-8, 25], [4, 22], [9, 27], [-3, 18]] as const) balls.push([6, side, up, 3.4, look.spots]);
  if (fighter.vest > 0) for (const up of [18, 22, 26]) line([2, -5, up], [2, 5, up], 3, 8, VEST_COLOR);
  for (const side of [-1, 1]) {
    const hand: [number, number, number] = [20 - limp * 16, side * (5 + limp * 21), 22 + limp * (side > 0 ? 12 : -5)];
    line([0, side * 14, 24], hand, 5, 4.6, look.shirt);
    balls.push([...hand, 4.8, SKIN]);
  }
  balls.push([0, 0, 36, 10, SKIN], [8, -4, 35, 2, OUTLINE], [8, 4, 35, 2, OUTLINE]);
  if (hat === 'cap') balls.push([0, 0, 40, 9.5, fighter.helmet > 0 ? HELMET_COLOR : look.hat], [6, 0, 39, fighter.helmet > 0 ? 7 : 6, fighter.helmet > 0 ? HELMET_COLOR : look.hat]);
  if (hat === 'beanie') balls.push([0, 0, 40, 10, '#d8433b'], [0, 0, 50, 4, '#ffffff']);
  if (hat === 'chef') balls.push([0, 0, 41, 10, '#dfe4ea'], [0, 0, 47, 12, '#ffffff']);
  if (hat === 'cowboy') {
    for (let i = 0; i < 8; i++) balls.push([Math.cos(i * 0.785) * 12, Math.sin(i * 0.785) * 12, 38, 5, '#7a4b24']);
    balls.push([0, 0, 43, 9, '#946031']);
  }
  if (hat === 'mohawk') line([-7, 0, 44], [7, 0, 44], 4, 4, '#e832b0');
  if (hat === 'bunny') {
    balls.push([0, 0, 39, 10.5, '#f4f4fa']);
    for (const side of [-1, 1]) line([-1, side * 5, 48], [-1, side * 6, 57], 4, 3, '#f4f4fa');
  }
  if (hat === 'top') line([0, 0, 40], [0, 0, 50], 4, 10, '#232735');
  if (hat === 'crown') for (let i = 0; i < 8; i++) balls.push([Math.cos(i * 0.785) * 9, Math.sin(i * 0.785) * 9, 43, 3.6, '#ffd84d']);
  return balls;
}

const scratch = document.createElement('canvas');

/** Rysuje ludzika, który pada, leży albo już znika. Działa w obu widokach. */
export function drawBody(ctx: Ctx, view: Projection, body: Body, dark: number): void {
  const { fighter, way, age } = body;
  const part = Math.min(1, age / FALL_TIME);
  // Najpierw powoli traci równowagę, potem spada coraz szybciej, a na końcu lekko się odbija.
  const bounce = age > FALL_TIME ? Math.max(0, Math.sin(((age - FALL_TIME) / 0.16) * Math.PI)) * (age < FALL_TIME + 0.16 ? 0.07 : 0) : 0;
  const lean = (part ** 2.2 - bounce) * (Math.PI / 2);
  const limp = Math.min(1, part * 1.2);
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  const [wayX, wayY] = [Math.cos(way), Math.sin(way)];
  const turn = fighter.aim - way;

  /** Miejsce kawałka ludzika na mapie po przechyleniu całego ciała. */
  const place = (forward: number, side: number, up: number, radius: number) => {
    const along = forward * Math.cos(turn) - side * Math.sin(turn);
    const across = forward * Math.sin(turn) + side * Math.cos(turn);
    const far = along * cos + up * sin;
    const x = fighter.x + wayX * far - wayY * across;
    const y = fighter.y + wayY * far + wayX * across;
    const z = Math.max(radius * 0.7, up * cos - along * sin);
    return { x, y, z, at: view.point(x, y, z), order: view.iso ? view.depth(x, y) + z * 0.9 : z };
  };

  const size = view.iso ? 1.1 : 1;
  const balls = ballsOf(fighter, limp).map(([forward, side, up, radius, color]) => ({ ...place(forward, side, up, radius), radius: radius * size, color }));
  balls.sort((a, b) => a.order - b.order);

  // Broń wypada z ręki i ląduje obok.
  const { gun } = fighter;
  const { paint } = styleOf(fighter.style);
  const drop = Math.min(1, part * 1.6) ** 2;
  const aim = fighter.aim + drop * 0.9;
  const [gunX, gunY] = [fighter.x + Math.cos(fighter.aim) * (10 + drop * 12) - wayX * drop * 8, fighter.y + Math.sin(fighter.aim) * (10 + drop * 12) - wayY * drop * 8];
  const butt = view.point(gunX, gunY, 22 * (1 - drop) + 1.5);
  const stock = view.point(gunX + Math.cos(aim) * (gun.tip - 10) * 0.55, gunY + Math.sin(aim) * (gun.tip - 10) * 0.55, 22 * (1 - drop) + 1.5);
  const muzzle = view.point(gunX + Math.cos(aim) * (gun.tip - 10), gunY + Math.sin(aim) * (gun.tip - 10), 22 * (1 - drop) + 1.5);

  const draw = (to: Ctx) => {
    to.lineCap = 'round';
    const stroke = (from: typeof butt, end: typeof butt, width: number, color: string) => {
      to.strokeStyle = color;
      to.lineWidth = width;
      to.beginPath();
      to.moveTo(from.x, from.y);
      to.lineTo(end.x, end.y);
      to.stroke();
    };
    if (!view.iso) stroke(butt, muzzle, 11, OUTLINE);
    stroke(butt, muzzle, 5, darken(paint.dark ?? '#262b3d', dark));
    stroke(butt, stock, 7, darken(paint.light ?? (gun.wood ? '#8a5a30' : '#4d566f'), dark));
    to.lineCap = 'butt';
    const round = (x: number, y: number, radius: number, color: string) => {
      to.fillStyle = color;
      to.beginPath();
      to.arc(x, y, radius, 0, Math.PI * 2);
      to.fill();
    };
    // Z góry każdy ludzik ma ciemny obrys, więc ten też.
    if (!view.iso) for (const { at, radius } of balls) round(at.x, at.y, radius + 2.5, OUTLINE);
    for (const { at, radius, color } of balls) {
      round(at.x, at.y + radius * 0.12, radius, darken(tone(color, -0.18), dark));
      round(at.x, at.y - radius * 0.1, radius * 0.86, darken(color, dark));
    }
  };

  const shown = 1 - Math.max(0, age - FALL_TIME - LIE_TIME) / FADE_TIME;
  if (shown <= 0) return;
  view.floor(ctx);
  ctx.fillStyle = `rgba(5, 7, 22, ${0.32 * shown})`;
  ctx.translate(fighter.x + wayX * 24 * sin + 3, fighter.y + wayY * 24 * sin + 4);
  ctx.rotate(way);
  ctx.beginPath();
  ctx.ellipse(0, 0, 20 + 13 * sin, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  if (shown >= 1) {
    view.upright(ctx);
    draw(ctx);
    return;
  }
  // Znika jako całość: osobno przezroczyste kule prześwitywałyby jedna przez drugą.
  const middle = view.point(fighter.x + wayX * 24, fighter.y + wayY * 24);
  const half = 95;
  const pixels = Math.ceil(half * 2 * view.scale);
  if (scratch.width !== pixels) scratch.width = scratch.height = pixels;
  const own = scratch.getContext('2d')!;
  own.setTransform(1, 0, 0, 1, 0, 0);
  own.clearRect(0, 0, pixels, pixels);
  own.setTransform(view.scale, 0, 0, view.scale, (half - middle.x) * view.scale, (half - middle.y) * view.scale);
  draw(own);
  view.upright(ctx);
  ctx.globalAlpha = shown;
  ctx.drawImage(scratch, middle.x - half, middle.y - half, half * 2, half * 2);
  ctx.globalAlpha = 1;
}
