import { cellCenter, lightShape, raycast } from '../game/geometry.ts';
import { TILE, type GameMap, type Point } from '../game/maps.ts';
import {
  FLASHLIGHT_HALF,
  FLASHLIGHT_REACH,
  GLOW_REACH,
  isVisible,
  LAMP_REACH,
  laserOf,
  MAX_HP,
  GRENADES,
  smokeRadius,
  type Fighter,
  type Smoke,
  type Toss,
  type World,
  type WorldEvent,
} from '../game/world.ts';
import { t } from '../language.ts';
import { settings } from '../settings.ts';
import { damageLevel, drawSolid, solidsOf, type Solid } from './blocks.ts';
import { Effects, GUN_HEIGHT, softSprite } from './effects.ts';
import { drawBody, FALL_TIME, isGone, middleOf, newBody, type Body } from './fallen.ts';
import { clothesOf, drawFighter, drawTallFighter, LOOKS } from './figures.ts';
import { Shade, type Light } from './lights.ts';
import { drawMap, repaintMap } from './mapArt.ts';
import { Ruins, SIDES, type Hole } from './ruins.ts';
import { chipColors, crackSprite, holeSprite } from './textures.ts';
import { Projection } from './projection.ts';

type Ctx = CanvasRenderingContext2D;

/** Tyle świata widać naraz, niezależnie od rozmiaru ekranu. */
const VIEW_AREA = 1240 * 640;
/** Ciemność jest rysowana w mniejszej skali: szybciej, a brzegi światła są miękkie. */
const DARKNESS_SCALE = 0.5;
/** Kamera wychodzi trochę poza mapę, żeby napisy u góry nie zasłaniały postaci przy ścianie. */
const EDGE = 90;
const MOST_PIXELS = 1920;
/** Spłaszczenie podłogi, gdy kamera jest nisko, zwyczajnie i wysoko. */
const TILTS = { low: 0.46, middle: 0.62, high: 0.8 };

const BLOOD = '#a3141f';
/** Kółko i strzałka mojego ludzika. Tego koloru nie ma na mapach ani na strojach. */
const OWN_COLOR = '#4df0ff';
/** Tyle sekund świeci wybuch. */
const BLAST_SHINE = 0.3;
const GRENADE_COLORS = ['#5f7a3c', '#9aa3b2', '#e8edf7'];

interface Lamp extends Light {
  shape: Path2D;
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: Ctx;
  private readonly darkness = document.createElement('canvas');
  private readonly dark: Ctx;
  private map: GameMap | null = null;
  /** Zmienił się rozmiar obrazu, więc mapę trzeba narysować od nowa. */
  private outdated = true;
  private art: HTMLCanvasElement | null = null;
  private lamps: Lamp[] = [];
  private roofs = new Path2D();
  private drawnBroken = 0;
  /** Ślady po kulach na bokach ścian: numer pola * 4 i numer boku. */
  private readonly holes = new Map<number, Hole[]>();
  /** Te same ślady na planie, dla widoku prosto z góry. */
  private marks: (Point & { cell: number; variant: number })[] = [];
  private readonly ruins = new Ruins();
  private solids: Solid[] = [];
  private shade: Shade | null = null;
  private lights: Light[] = [];
  private readonly effects = new Effects();
  private readonly view = new Projection();
  /** Rzut, w który gracz właśnie celuje. */
  toss: Toss | null = null;
  private quality = 1;
  private scale = 1;
  private viewWidth = 0;
  private viewHeight = 0;
  private shake = 0;
  private visible = new Set<Fighter>();
  /** Kto był na nogach w poprzedniej klatce i skąd dostał ostatni strzał. */
  private standing = new Set<Fighter>();
  private readonly pushed = new Map<Fighter, number>();
  private bodies: Body[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.dark = this.darkness.getContext('2d')!;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    const ratio = this.quality * Math.min(devicePixelRatio || 1, MOST_PIXELS / Math.max(clientWidth, clientHeight));
    this.canvas.width = Math.round(clientWidth * ratio);
    this.canvas.height = Math.round(clientHeight * ratio);
    this.zoom();
    this.darkness.width = Math.ceil(this.canvas.width * DARKNESS_SCALE);
    this.darkness.height = Math.ceil(this.canvas.height * DARKNESS_SCALE);
    this.outdated = true;
  }

  /** Z której strony ekranu jest to miejsce: -1 to lewy brzeg, 1 to prawy. */
  side(x: number, y: number): number {
    return this.view.point(x, y).x / (this.view.halfWidth || 1);
  }

  /** Przelicza widok po zmianie ekranu albo przybliżenia. */
  zoom(): void {
    this.scale = Math.sqrt((this.canvas.width * this.canvas.height) / VIEW_AREA) * settings.zoom;
    this.viewWidth = this.canvas.width / this.scale;
    this.viewHeight = this.canvas.height / this.scale;
  }

  /** Na słabszym telefonie rysuje mniej pikseli, żeby gra nie zwalniała. */
  lowerQuality(): void {
    if (this.quality < 0.5) return;
    this.quality *= 0.75;
    this.resize();
  }

  private prepare(map: GameMap): void {
    this.view.turn = settings.turn;
    this.view.tilt = TILTS[settings.tilt];
    if (!this.outdated && this.map === map && this.view.mode === settings.view) {
      if (map.broken.size === this.drawnBroken) return;
      repaintMap(this.art!, map, this.view.iso, [...map.broken.keys()].slice(this.drawnBroken));
      this.build(map);
      return;
    }
    this.map = map;
    this.outdated = false;
    this.view.mode = settings.view;
    const { iso } = this.view;
    // Zwalnia pamięć po poprzedniej mapie, bo telefon może mieć jej mało.
    if (this.art) this.art.width = this.art.height = 0;
    this.art = drawMap(map, Math.min(this.scale / settings.zoom, 1.5), iso);
    this.build(map);
    this.roofs = new Path2D();
    map.indoor.forEach((indoor, cell) => {
      if (indoor) this.roofs.rect((cell % map.columns) * TILE - 0.5, Math.floor(cell / map.columns) * TILE - 0.5, TILE + 1, TILE + 1);
    });
  }

  /** Wszystko, co zależy od ścian, więc zmienia się też po wybuchu. */
  private build(map: GameMap): void {
    this.drawnBroken = map.broken.size;
    this.solids = this.view.iso ? solidsOf(map) : [];
    this.lamps = map.lamps.map((lamp) => ({ ...lamp, reach: LAMP_REACH, power: 0.62, shape: path(lightShape(map, lamp.x, lamp.y, LAMP_REACH)) }));
    this.shade = new Shade(map, this.lamps);
  }

  /** Nowa gra zaczyna się od razu przy postaci, bez przesuwania kamery przez całą mapę. */
  reset(focus: Fighter): void {
    this.view.cameraX = focus.x;
    this.view.cameraY = focus.y;
    this.effects.clear();
    this.standing.clear();
    this.pushed.clear();
    this.bodies = [];
    this.holes.clear();
    this.marks = [];
    this.ruins.clear();
    this.toss = null;
    this.shake = 0;
  }

  /** Miejsce na mapie pod punktem ekranu. Oba argumenty są od 0 do 1. */
  toWorld(x: number, y: number): Point {
    // W widoku z ukosa laser jest nad podłogą, więc kropka ma być pod kursorem.
    return this.view.unproject((x - 0.5) * this.viewWidth, (y - 0.5) * this.viewHeight + (this.view.iso ? GUN_HEIGHT : 0));
  }

  /** Kierunek na ekranie, na przykład wychylenie gałki, jako kierunek na mapie. Długość się nie zmienia. */
  toWorldDirection(x: number, y: number): Point {
    const way = this.view.direction(x, y);
    const scale = Math.hypot(x, y) / (Math.hypot(way.x, way.y) || 1);
    return { x: way.x * scale, y: way.y * scale };
  }

  /** Rysuje świat oczami `viewer`. Bez niego widać wszystko, tak jak w tle menu. */
  draw(world: World, focus: Fighter, viewer: Fighter | null, dt: number, frozen = false): void {
    this.prepare(world.map);
    this.moveCamera(world, focus, dt);
    this.visible = new Set(world.fighters.filter((fighter) => fighter.alive && (!viewer || fighter === viewer || this.shows(world, viewer, fighter))));
    for (const brick of this.ruins.wear(world.map)) this.effects.brick(brick);
    if (!frozen) {
      this.dropBodies(world, viewer, dt);
      this.smokeBarrels(dt);
      this.effects.update(dt);
    }

    const { ctx, view } = this;
    view.scale = this.scale;
    view.halfWidth = this.viewWidth / 2 + (Math.random() - 0.5) * this.shake;
    view.halfHeight = this.viewHeight / 2 + (Math.random() - 0.5) * this.shake;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a0d1c';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    view.floor(ctx);
    ctx.drawImage(this.art!, 0, 0, world.map.width, world.map.height);
    this.effects.drawStains(ctx, view);
    this.collectLights(world, viewer);

    if (view.iso) {
      this.drawLight(world, viewer);
      this.drawOwnRing(world, viewer);
      this.drawStanding(world, viewer);
      this.effects.drawMatte(ctx, view, (x, y) => this.shade!.at(x, y));
      for (const smoke of world.smokes) this.drawSmoke(world, smoke, this.shade!.at(smoke.x, smoke.y));
    } else {
      this.drawWallDamage(world.map);
      this.drawMedkits(world);
      for (const body of this.bodies) if (this.showsBody(world, viewer, body)) drawBody(ctx, view, body, 0);
      for (const fighter of this.visible) {
        view.floor(ctx);
        drawFighter(ctx, fighter, world.clock);
      }
      this.drawGrenades(world, () => 0);
      this.effects.drawMatte(ctx, view, () => 0);
      for (const smoke of world.smokes) this.drawSmoke(world, smoke, 0);
      this.drawLight(world, viewer);
      this.drawOwnRing(world, viewer);
    }

    this.drawFlames();
    this.drawBullets(world);
    this.effects.drawGlowing(ctx, view);
    for (const fighter of this.visible) this.drawLaser(world, fighter, fighter === focus);
    if (viewer?.alive && this.toss) this.drawToss(world, viewer, this.toss);
    for (const fighter of this.visible) this.drawHealth(world, fighter, viewer);
    this.drawOwnMark(world, viewer);
    this.effects.drawLabels(ctx, view);
    if (viewer?.alive && viewer.blind > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, viewer.blind * 1.1) * 0.97})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  private shows(world: World, viewer: Fighter, fighter: Fighter): boolean {
    // Swoją drużynę widać zawsze, a gdy gracz leży, kamera pokazuje całe pole.
    return !viewer.alive || fighter.team === viewer.team || isVisible(world, viewer, fighter);
  }

  /** Kto właśnie przestał stać, ten pada, leży chwilę i dopiero znika. */
  private dropBodies(world: World, viewer: Fighter | null, dt: number): void {
    const now = new Set(world.fighters.filter((fighter) => fighter.alive));
    for (const fighter of this.standing) {
      if (now.has(fighter)) continue;
      // Leżącego nie ma dwa razy, nawet gdy zaraz po powrocie znowu upadnie.
      this.bodies = this.bodies.filter((body) => body.fighter.id !== fighter.id);
      this.bodies.push(newBody(world.map, fighter, this.pushed.get(fighter) ?? fighter.aim + Math.PI));
      this.pushed.delete(fighter);
    }
    this.standing = now;
    for (const body of this.bodies) {
      body.age += dt;
      if (body.landed || body.age < FALL_TIME) continue;
      body.landed = true;
      const { x, y } = middleOf(body);
      if (this.showsBody(world, viewer, body)) this.effects.thud(x, y);
    }
    this.bodies = this.bodies.filter((body) => !isGone(body));
  }

  private showsBody(world: World, viewer: Fighter | null, { fighter }: Body): boolean {
    return this.view.sees(fighter, 90) && (!viewer || fighter.id === viewer.id || this.shows(world, viewer, fighter));
  }

  private moveCamera(world: World, focus: Fighter, dt: number): void {
    const ahead = focus.human ? focus.gun.sight : 40;
    const follow = Math.min(1, dt * 7);
    const { view } = this;
    view.cameraX += (focus.x + Math.cos(focus.aim) * ahead - view.cameraX) * follow;
    view.cameraY += (focus.y + Math.sin(focus.aim) * ahead - view.cameraY) * follow;
    const limit = (value: number, seen: number, size: number) => {
      // Z ukosa mapa jest rombem, więc wystarczy nie odchodzić za blisko jej brzegu.
      const near = view.iso ? 230 : seen / 2 - EDGE;
      return near * 2 >= size ? size / 2 : Math.max(near, Math.min(size - near, value));
    };
    view.cameraX = limit(view.cameraX, this.viewWidth, world.map.width);
    view.cameraY = limit(view.cameraY, this.viewHeight, world.map.height);
    this.shake *= Math.exp(-dt * 9);
  }

  /** Po dłuższej serii z lufy jeszcze przez chwilę leci dym. */
  private smokeBarrels(dt: number): void {
    for (const { gun, heat, warm, overheated, sinceShot, aim, x, y } of this.visible) {
      // Przegrzana broń dymi gęsto, nawet z tłumikiem.
      const smoke = overheated ? 1 : Math.max(gun.quiet ? 0 : heat, warm - 0.4);
      if (smoke < 0.25 || sinceShot < 0.05 || Math.random() > dt * (overheated ? 45 : 26)) continue;
      this.effects.barrelSmoke(x + Math.cos(aim) * gun.tip, y + Math.sin(aim) * gun.tip, 0, 0, 0.32 * smoke + 0.08);
    }
  }

  /** Wszystko, co teraz świeci, oprócz lamp. */
  private collectLights(world: World, viewer: Fighter | null): void {
    const night = world.config.time === 'night';
    this.lights = [];
    for (const fighter of world.fighters) {
      if (!fighter.alive || !this.view.sees(fighter, FLASHLIGHT_REACH)) continue;
      const { x, y, aim } = fighter;
      if (fighter.light) this.lights.push({ x, y, aim, reach: FLASHLIGHT_REACH, half: FLASHLIGHT_HALF, power: 0.95 });
      if (fighter.sinceShot < 0.06 && !fighter.gun.quiet) this.lights.push({ x, y, reach: 220 + 50 * fighter.gun.flash, power: 0.75 });
      if (night && (fighter === viewer || (viewer && fighter.team === viewer.team))) this.lights.push({ x, y, reach: GLOW_REACH, power: 0.6 });
    }
    for (const { kind, x, y, age } of this.effects.blasts) {
      if (kind !== 1 && age < BLAST_SHINE) this.lights.push({ x, y, reach: 520, power: 0.98 * (1 - age / BLAST_SHINE) });
    }
    this.shade!.begin(night, this.lights, night || !viewer?.alive ? null : viewer);
  }

  /** Dziury i pęknięcia w widoku prosto z góry. */
  private drawWallDamage(map: GameMap): void {
    const { ctx, view } = this;
    view.floor(ctx);
    for (const cell of map.cracks.keys()) {
      if (map.block[cell] === 'wall') {
        this.ruins.drawFlat(ctx, map, cell);
        continue;
      }
      const level = damageLevel(map, cell);
      const { x, y } = cellCenter(map, cell);
      if (level < 2 || !view.sees({ x, y }, TILE)) continue;
      ctx.globalAlpha = 0.35 + level * 0.07;
      ctx.drawImage(crackSprite(level), x - TILE / 2, y - TILE / 2, TILE, TILE);
    }
    ctx.globalAlpha = 1;
    for (const { x, y, cell, variant } of this.marks) {
      if (map.solid[cell] && view.sees({ x, y }, 20)) ctx.drawImage(holeSprite(map, map.block[cell]!, variant), x - 5, y - 5, 10, 10);
    }
  }

  /** Wybuch kruszy ściany od swojej strony. */
  private scorch(map: GameMap, { x, y }: Point): void {
    for (let row = -2; row <= 2; row++) {
      for (let column = -2; column <= 2; column++) {
        const [cellX, cellY] = [Math.floor(x / TILE) + column, Math.floor(y / TILE) + row];
        const cell = cellY * map.columns + cellX;
        if (cellX >= 0 && cellX < map.columns && map.cracks.has(cell)) this.ruins.strike(map, cell, x, y);
      }
    }
  }

  /** Zapamiętuje dziurę tam, gdzie kula weszła w ścianę. */
  private addHole(map: GameMap, cell: number, x: number, y: number, dx: number, dy: number): void {
    const block = map.block[cell];
    if (block !== 'wall' && block !== 'crate') return;
    const variant = Math.floor(Math.random() * 5);
    this.marks.push({ x: x + dx * 3, y: y + dy * 3, cell, variant });
    if (this.marks.length > 160) this.marks.shift();
    const inX = x - (cell % map.columns) * TILE;
    const inY = y - Math.floor(cell / map.columns) * TILE;
    // Kula wchodzi przez bok, który jest najbliżej, licząc tylko te, na które leci.
    const gaps = SIDES.map(([sx, sy]) => (sx * dx + sy * dy > 0 ? Infinity : sx ? (sx > 0 ? TILE - inX : inX) : sy > 0 ? TILE - inY : inY));
    const side = gaps.indexOf(Math.min(...gaps));
    const key = cell * 4 + side;
    const list = this.holes.get(key) ?? [];
    list.push({ u: [inX, TILE - inY, TILE - inX, inY][side]!, v: 26 + (Math.random() - 0.5) * 20, variant });
    if (list.length > 14) list.shift();
    this.holes.set(key, list);
  }

  /** Widok z ukosa: ściany, przedmioty i postacie od najdalszych do najbliższych. */
  private drawStanding(world: World, viewer: Fighter | null): void {
    const { ctx, view } = this;
    const shade = this.shade!;
    const items: { depth: number; draw(): void }[] = [];
    // Tego, co zasłania moją postać albo kogoś, kogo widzę, nie rysuje się w pełni.
    const people = viewer ? [...this.visible].map((fighter) => ({ depth: view.depth(fighter.x, fighter.y), at: view.point(fighter.x, fighter.y, 18) })) : [];
    for (const solid of this.solids) {
      const middle = { x: solid.x + TILE / 2, y: solid.y + TILE / 2 };
      if (!view.sees(middle, 110)) continue;
      const depth = view.depth(middle.x, middle.y);
      items.push({
        depth,
        draw: () => {
          const spot = view.point(middle.x, middle.y);
          const hides = people.some((one) => one.depth < depth && Math.abs(one.at.x - spot.x) < 58 && one.at.y > spot.y - solid.height * view.rise - 34 && one.at.y < spot.y + 34);
          ctx.globalAlpha = hides ? 0.38 : 1;
          drawSolid(ctx, view, shade, world.map, solid, this.holes, this.ruins, hides);
          ctx.globalAlpha = 1;
        },
      });
    }
    for (const fighter of this.visible) {
      if (!view.sees(fighter, 80)) continue;
      items.push({ depth: view.depth(fighter.x, fighter.y), draw: () => drawTallFighter(ctx, view, fighter, Math.min(fighter === viewer ? 0.45 : 0.8, shade.at(fighter.x, fighter.y)), world.clock, fighter === viewer) });
    }
    for (const body of this.bodies) {
      if (!this.showsBody(world, viewer, body)) continue;
      const { x, y } = middleOf(body);
      items.push({ depth: view.depth(x, y) - 12, draw: () => drawBody(ctx, view, body, Math.min(0.8, shade.at(x, y))) });
    }
    items.sort((a, b) => a.depth - b.depth);
    this.drawMedkits(world);
    for (const item of items) item.draw();
    this.drawGrenades(world, (x, y) => shade.at(x, y));
  }

  /** Noc, cień pod dachem i miejsca zasłonięte ścianami. Światła wycinają w tym dziury. */
  private drawLight(world: World, viewer: Fighter | null): void {
    const { dark, ctx, view } = this;
    const { map } = world;
    const night = world.config.time === 'night';
    dark.setTransform(1, 0, 0, 1, 0, 0);
    dark.globalCompositeOperation = 'source-over';
    dark.clearRect(0, 0, this.darkness.width, this.darkness.height);
    dark.fillStyle = night ? 'rgba(5, 7, 22, 0.95)' : 'rgba(12, 14, 44, 0.26)';
    if (night) dark.fillRect(0, 0, this.darkness.width, this.darkness.height);
    view.floor(dark, this.scale * DARKNESS_SCALE);
    view.floor(ctx);
    if (!night) dark.fill(this.roofs);

    dark.globalCompositeOperation = 'destination-out';
    const strength = night ? 0.17 : 0.1;
    const shine = (shape: Path2D, x: number, y: number, reach: number, power: number, warm: number) => {
      dark.fillStyle = glow(dark, x, y, reach, `rgba(0, 0, 0, ${power})`, `rgba(0, 0, 0, ${power * 0.72})`, 'rgba(0, 0, 0, 0)');
      dark.fill(shape);
      if (!warm) return;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glow(ctx, x, y, reach, `rgba(255, 214, 140, ${warm})`, `rgba(255, 200, 120, ${warm * 0.6})`, 'rgba(255, 190, 100, 0)');
      ctx.fill(shape);
      ctx.globalCompositeOperation = 'source-over';
    };

    if (night) {
      for (const lamp of this.lamps) if (view.sees(lamp, LAMP_REACH)) shine(lamp.shape, lamp.x, lamp.y, LAMP_REACH, 0.62, 0.1);
    }
    for (const { x, y, reach, power, aim, half } of this.lights) {
      if (half !== undefined) {
        // Bliżej brzegu stożek słabnie, więc wygląda jak prawdziwa latarka, a nie jak wycinek koła.
        shine(path(lightShape(map, x, y, reach, aim, half)), x, y, reach, 0.7, strength * 0.5);
        shine(path(lightShape(map, x, y, reach, aim, half * 0.72)), x, y, reach, power, strength);
      } else {
        const bright = reach !== GLOW_REACH;
        shine(path(lightShape(map, x, y, reach)), x, y, reach, power, bright ? 0.3 * power : 0);
      }
    }

    if (!night && viewer?.alive) {
      // Za ścianą nic nie widać, więc to miejsce jest przyciemnione.
      const seen = path(lightShape(map, viewer.x, viewer.y, 1600));
      seen.rect(-3000, -3000, map.width + 6000, map.height + 6000);
      dark.globalCompositeOperation = 'source-over';
      dark.fillStyle = 'rgba(12, 14, 44, 0.34)';
      dark.fill(seen, 'evenodd');
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.darkness, 0, 0, this.darkness.width / DARKNESS_SCALE, this.darkness.height / DARKNESS_SCALE);
  }

  private drawLaser(world: World, fighter: Fighter, main: boolean): void {
    if (fighter.reloading > 0 && !main) return;
    const { ctx, view } = this;
    const { length } = laserOf(world, fighter);
    const [dx, dy] = [Math.cos(fighter.aim), Math.sin(fighter.aim)];
    const start = Math.min(fighter.gun.tip + 2, length);
    const from = view.point(fighter.x + dx * start, fighter.y + dy * start, GUN_HEIGHT);
    const { x, y } = view.point(fighter.x + dx * length, fighter.y + dy * length, GUN_HEIGHT);
    view.upright(ctx);
    ctx.globalAlpha = main ? 1 : 0.4;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(x, y);
    ctx.strokeStyle = 'rgba(255, 40, 50, 0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 60, 66, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Czerwona kropka celownika
    ctx.drawImage(softSprite('#ff323c'), x - 16, y - 16, 32, 32);
    circle(ctx, x, y, main ? 5.5 : 4, '#ff2b38');
    circle(ctx, x, y, main ? 2.2 : 1.5, '#ffd9dc');
    ctx.globalAlpha = 1;
  }

  /** Płomień z lufy: przez chwilę po strzale, za każdym razem trochę inny. */
  private drawFlames(): void {
    const { ctx, view } = this;
    ctx.globalCompositeOperation = 'lighter';
    for (const fighter of this.visible) {
      if (fighter.sinceShot > 0.055) continue;
      const long = (1 - fighter.sinceShot / 0.09) * (30 + Math.random() * 20) * fighter.gun.flash;
      view.floor(ctx, view.scale, GUN_HEIGHT);
      ctx.translate(fighter.x, fighter.y);
      ctx.rotate(fighter.aim);
      ctx.translate(fighter.gun.tip - 4, 0);
      for (const [size, color] of [[1, 'rgba(255, 120, 30, 0.75)'], [0.65, 'rgba(255, 210, 90, 0.9)'], [0.35, 'rgba(255, 255, 235, 1)']] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (const [angle, reach] of [[-1, 0.4], [-0.45, 0.22], [0, 1], [0.45, 0.22], [1, 0.4], [Math.PI, 0.1]] as const) {
          ctx.lineTo(Math.cos(angle) * reach * long * size, Math.sin(angle) * reach * long * size);
        }
        ctx.fill();
      }
      const glow = 64 * fighter.gun.flash;
      ctx.drawImage(softSprite('#ffb54a'), 6 - glow / 2, -glow / 2, glow, glow);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawBullets(world: World): void {
    const { ctx, view } = this;
    view.upright(ctx);
    ctx.lineCap = 'round';
    for (const bullet of world.bullets) {
      const { gun } = bullet.owner;
      const tail = Math.min(gun.type === 'sniper' ? 420 : gun.pellets > 1 ? 45 : 90, gun.range - bullet.left);
      const from = view.point(bullet.x - bullet.dx * tail, bullet.y - bullet.dy * tail, GUN_HEIGHT);
      const to = view.point(bullet.x, bullet.y, GUN_HEIGHT);
      const fade = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
      fade.addColorStop(0, 'rgba(255, 190, 90, 0)');
      fade.addColorStop(1, 'rgba(255, 240, 180, 1)');
      ctx.strokeStyle = fade;
      ctx.lineWidth = gun.pellets > 1 ? 2.2 : gun.damage > 45 ? 4.5 : 3.2;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  private drawGrenades(world: World, darkness: (x: number, y: number) => number): void {
    const { ctx, view } = this;
    for (const grenade of world.grenades) {
      if (!view.sees(grenade, 60)) continue;
      view.floor(ctx);
      circle(ctx, grenade.x, grenade.y, 7, 'rgba(5, 7, 22, 0.4)');
      view.upright(ctx);
      const { x, y } = view.point(grenade.x, grenade.y, grenade.z + 6);
      // Z góry nie widać wysokości, więc wyżej lecący granat jest po prostu większy.
      const size = 7 + (view.iso ? 0 : grenade.z * 0.06);
      const lift = view.iso ? 0 : grenade.z * 0.25;
      ctx.globalAlpha = 1 - darkness(grenade.x, grenade.y) * 0.5;
      circle(ctx, x, y - lift, size + 1.5, '#10142a');
      circle(ctx, x, y - lift, size, GRENADE_COLORS[GRENADES.indexOf(grenade.kind)]!);
      ctx.globalAlpha = 1;
      if (grenade.kind !== 'smoke' && Math.sin(world.clock * 30) > 0) circle(ctx, x, y - lift, 2.6, '#ff3b46');
    }
  }

  private drawSmoke(world: World, smoke: Smoke, dark: number): void {
    const { ctx, view } = this;
    if (!view.sees(smoke, 200)) return;
    const reach = smokeRadius(smoke);
    const sprite = softSprite('#b9bfcc');
    view.upright(ctx);
    for (let i = 0; i < 14; i++) {
      // Kłęby powoli krążą, a za ścianę dym nie przechodzi.
      const angle = i * 2.4 + world.clock * (i % 2 ? 0.12 : -0.09);
      const far = raycast(world.map, smoke.x, smoke.y, Math.cos(angle), Math.sin(angle), reach * Math.sqrt(i / 14));
      const size = reach * (0.55 + 0.08 * Math.sin(world.clock * 0.9 + i));
      const { x, y } = view.point(smoke.x + Math.cos(angle) * far * 0.85, smoke.y + Math.sin(angle) * far * 0.85, 14 + (i % 4) * 9);
      ctx.globalAlpha = 0.5 * Math.min(1, smoke.left / 1.5) * (1 - dark * 0.88);
      ctx.drawImage(sprite, x - size, y - size * (view.iso ? 0.8 : 1), size * 2, size * (view.iso ? 1.6 : 2));
    }
    ctx.globalAlpha = 1;
  }

  /** Łuk lotu i kółko tam, gdzie granat spadnie. */
  private drawToss(world: World, fighter: Fighter, toss: Toss): void {
    const { ctx, view } = this;
    const [dx, dy] = [Math.cos(toss.aim), Math.sin(toss.aim)];
    const reach = raycast(world.map, fighter.x, fighter.y, dx, dy, toss.reach);
    const [x, y] = [fighter.x + dx * reach, fighter.y + dy * reach];
    ctx.strokeStyle = 'rgba(255, 217, 138, 0.9)';
    ctx.lineWidth = 3;
    view.floor(ctx);
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.stroke();
    view.upright(ctx);
    ctx.setLineDash([9, 9]);
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const part = i / 12;
      const spot = view.point(fighter.x + dx * reach * part, fighter.y + dy * reach * part, 20 * (1 - part) + 340 * part * (1 - part) * (toss.reach / 430));
      ctx.lineTo(spot.x, spot.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawMedkits(world: World): void {
    const { ctx, view } = this;
    for (const medkit of world.medkits) {
      if (medkit.returnIn > 0 || !view.sees(medkit, 40)) continue;
      view.floor(ctx);
      const size = 15 + Math.sin(world.clock * 4) * 1.5;
      ctx.fillStyle = 'rgba(10, 12, 35, 0.3)';
      ctx.fillRect(medkit.x - size + 4, medkit.y - size + 5, size * 2, size * 2);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(medkit.x - size, medkit.y - size, size * 2, size * 2, 5);
      ctx.fill();
      ctx.fillStyle = '#35b66a';
      ctx.fillRect(medkit.x - 3.5, medkit.y - 10, 7, 20);
      ctx.fillRect(medkit.x - 10, medkit.y - 3.5, 20, 7);
    }
  }

  /** Świecące kółko pod moim ludzikiem. Widać je także po ciemku. */
  private drawOwnRing(world: World, viewer: Fighter | null): void {
    if (!viewer?.alive) return;
    const { ctx, view } = this;
    const size = 27 + Math.sin(world.clock * 4) * 1.5;
    view.floor(ctx);
    // Prosto z góry kółko rysuje się po ludziku, więc poświata by go zabarwiła.
    ctx.globalAlpha = view.iso ? 0.4 : 0;
    ctx.drawImage(softSprite(OWN_COLOR), viewer.x - 48, viewer.y - 48, 96, 96);
    ctx.globalAlpha = 1;
    for (const [width, color] of [[8, 'rgba(10, 14, 40, 0.6)'], [4.5, OWN_COLOR]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(viewer.x, viewer.y, size, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** Strzałka nad moją głową. */
  private drawOwnMark(world: World, viewer: Fighter | null): void {
    if (!viewer?.alive) return;
    const { ctx, view } = this;
    const { x, y } = view.point(viewer.x, viewer.y, 66);
    const tip = y - (view.iso ? 0 : 40) + Math.sin(world.clock * 5) * 2.5;
    view.upright(ctx);
    ctx.beginPath();
    ctx.moveTo(x, tip);
    ctx.lineTo(x - 12, tip - 16);
    ctx.lineTo(x, tip - 11.5);
    ctx.lineTo(x + 12, tip - 16);
    ctx.closePath();
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(20, 16, 40, 0.8)';
    ctx.stroke();
    ctx.fillStyle = OWN_COLOR;
    ctx.fill();
  }

  private drawHealth(world: World, fighter: Fighter, viewer: Fighter | null): void {
    if (fighter === viewer || !viewer) return;
    const { ctx, view } = this;
    const spot = view.point(fighter.x, fighter.y, 62);
    const [x, y] = [spot.x - 24, spot.y - (view.iso ? 0 : 44)];
    view.upright(ctx);
    if (fighter.human) {
      ctx.font = '700 15px Rubik, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8, 10, 24, 0.8)';
      ctx.strokeText(fighter.name, spot.x, y - 9);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fighter.name, spot.x, y - 9);
    }
    const friend = fighter.team === viewer.team;
    if (fighter.hp >= MAX_HP && !friend && world.config.mode !== 'deathmatch') return;
    ctx.fillStyle = 'rgba(8, 10, 24, 0.75)';
    ctx.fillRect(x - 2, y - 2, 52, 9);
    ctx.fillStyle = LOOKS[fighter.look % LOOKS.length]!.shirt;
    ctx.fillRect(x, y, (48 * Math.max(0, fighter.hp)) / MAX_HP, 5);
  }

  /** Iskry, dym i plamy po tym, co się stało w świecie. */
  react(event: WorldEvent, viewer: Fighter | null, map: GameMap): void {
    const { effects } = this;
    switch (event.type) {
      case 'shot':
        effects.shot(event.x, event.y, Math.atan2(event.dy, event.dx), event.by.gun.flash);
        if (event.by === viewer) this.shake = Math.max(this.shake, 3.5 * event.by.gun.flash);
        break;
      case 'wall':
        effects.wall(event.x, event.y, Math.atan2(-event.dy, -event.dx), event.power, chipColors(map, map.block[event.cell] ?? 'wall'));
        this.addHole(map, event.cell, event.x, event.y, event.dx, event.dy);
        this.ruins.strike(map, event.cell, event.x, event.y);
        break;
      case 'hit': {
        const { target, by, x, y } = event;
        const angle = Math.atan2(target.y - by.y, target.x - by.x);
        if (target !== by) this.pushed.set(target, angle);
        effects.hit(x, y, angle, target.shield > 0 || event.armor ? null : this.stainColor(target), event.head === 1);
        if (event.armor) effects.spark(x, y, angle + Math.PI);
        if (target === viewer) this.shake = Math.max(this.shake, 9);
        if (event.head && by === viewer && target.shield <= 0) effects.label(target.x, target.y, t({ pl: 'W głowę!', en: 'Headshot!' }), '#ffd98a');
        break;
      }
      case 'out': {
        const { x, y } = event.target;
        if (this.visible.has(event.target)) effects.out(x, y, this.stainColor(event.target), clothesOf(event.target).shirt);
        break;
      }
      case 'blast': {
        effects.blast(event.kind, event.x, event.y);
        if (event.kind === 0) this.scorch(map, event);
        const distance = Math.hypot(event.x - this.view.cameraX, event.y - this.view.cameraY);
        if (event.kind !== 1) this.shake = Math.max(this.shake, (event.kind === 0 ? 34 : 14) * Math.max(0, 1 - distance / 900));
        break;
      }
      case 'crumble': {
        const { x, y } = cellCenter(map, event.cell);
        effects.crumble(x, y, chipColors(map, event.block));
        for (const brick of this.ruins.collapse(map, event.cell)) effects.brick(brick);
        for (let side = 0; side < 4; side++) this.holes.delete(event.cell * 4 + side);
        break;
      }
      case 'heal':
        if (event.who === viewer || this.visible.has(event.who)) effects.heal(event.who.x, event.who.y);
        break;
    }
  }

  /** Napis nad miejscem na mapie. */
  label(at: Point, text: string): void {
    this.effects.label(at.x, at.y, text, '#ffd98a');
  }

  private stainColor(fighter: Fighter): string | null {
    if (settings.stains === 'off') return null;
    return settings.stains === 'red' ? BLOOD : clothesOf(fighter).shirt;
  }
}

function circle(ctx: Ctx, x: number, y: number, radius: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function glow(ctx: Ctx, x: number, y: number, radius: number, inside: string, middle: string, outside: string): CanvasGradient {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, inside);
  gradient.addColorStop(0.55, middle);
  gradient.addColorStop(1, outside);
  return gradient;
}

function path(shape: number[]): Path2D {
  const result = new Path2D();
  result.moveTo(shape[0]!, shape[1]!);
  for (let i = 2; i < shape.length; i += 2) result.lineTo(shape[i]!, shape[i + 1]!);
  result.closePath();
  return result;
}
