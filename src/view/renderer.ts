import { lightShape } from '../game/geometry.ts';
import { TILE, type GameMap, type Point } from '../game/maps.ts';
import {
  FLASHLIGHT_HALF,
  FLASHLIGHT_REACH,
  GLOW_REACH,
  isVisible,
  LAMP_REACH,
  laserOf,
  MAX_HP,
  type Fighter,
  type World,
  type WorldEvent,
} from '../game/world.ts';
import { drawFighter, LOOKS } from './figures.ts';
import { drawMap } from './mapArt.ts';

type Ctx = CanvasRenderingContext2D;

/** Tyle świata widać naraz, niezależnie od rozmiaru ekranu. */
const VIEW_AREA = 1240 * 640;
/** Ciemność jest rysowana w mniejszej skali: szybciej, a brzegi światła są miękkie. */
const DARKNESS_SCALE = 0.5;
/** Kamera wychodzi trochę poza mapę, żeby napisy u góry nie zasłaniały postaci przy ścianie. */
const EDGE = 90;
const MOST_PIXELS = 1920;

interface Particle extends Point {
  vx: number;
  vy: number;
  size: number;
  color: string;
  age: number;
  life: number;
  puff: boolean;
}

interface Lamp extends Point {
  shape: Path2D;
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: Ctx;
  private readonly darkness = document.createElement('canvas');
  private readonly dark: Ctx;
  private map: GameMap | null = null;
  private art: HTMLCanvasElement | null = null;
  private lamps: Lamp[] = [];
  private roofs = new Path2D();
  private particles: Particle[] = [];
  private quality = 1;
  private scale = 1;
  private viewWidth = 0;
  private viewHeight = 0;
  private cameraX = 0;
  private cameraY = 0;
  private shake = 0;
  private visible = new Set<Fighter>();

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
    this.scale = Math.sqrt((this.canvas.width * this.canvas.height) / VIEW_AREA);
    this.viewWidth = this.canvas.width / this.scale;
    this.viewHeight = this.canvas.height / this.scale;
    this.darkness.width = Math.ceil(this.canvas.width * DARKNESS_SCALE);
    this.darkness.height = Math.ceil(this.canvas.height * DARKNESS_SCALE);
    this.map = null;
  }

  /** Na słabszym telefonie rysuje mniej pikseli, żeby gra nie zwalniała. */
  lowerQuality(): void {
    if (this.quality < 0.5) return;
    this.quality *= 0.75;
    this.resize();
  }

  private prepare(map: GameMap): void {
    if (this.map === map) return;
    this.map = map;
    // Zwalnia pamięć po poprzedniej mapie, bo telefon może mieć jej mało.
    if (this.art) this.art.width = this.art.height = 0;
    this.art = drawMap(map, Math.min(this.scale, 1.5));
    this.lamps = map.lamps.map((lamp) => ({ ...lamp, shape: path(lightShape(map, lamp.x, lamp.y, LAMP_REACH)) }));
    this.roofs = new Path2D();
    map.indoor.forEach((indoor, cell) => {
      if (indoor) this.roofs.rect((cell % map.columns) * TILE - 0.5, Math.floor(cell / map.columns) * TILE - 0.5, TILE + 1, TILE + 1);
    });
  }

  /** Nowa gra zaczyna się od razu przy postaci, bez przesuwania kamery przez całą mapę. */
  reset(focus: Fighter): void {
    this.cameraX = focus.x;
    this.cameraY = focus.y;
    this.particles = [];
    this.shake = 0;
  }

  /** Miejsce na mapie pod punktem ekranu. Oba argumenty są od 0 do 1. */
  toWorld(x: number, y: number): Point {
    return { x: this.cameraX + (x - 0.5) * this.viewWidth, y: this.cameraY + (y - 0.5) * this.viewHeight };
  }

  /** Rysuje świat oczami `viewer`. Bez niego widać wszystko, tak jak w tle menu. */
  draw(world: World, focus: Fighter, viewer: Fighter | null, dt: number, frozen = false): void {
    this.prepare(world.map);
    this.moveCamera(world, focus, dt);
    if (!frozen) this.moveParticles(dt);
    this.visible = new Set(world.fighters.filter((fighter) => fighter.alive && (!viewer || fighter === viewer || this.shows(world, viewer, fighter))));

    const { ctx } = this;
    const left = this.cameraX - this.viewWidth / 2 + (Math.random() - 0.5) * this.shake;
    const top = this.cameraY - this.viewHeight / 2 + (Math.random() - 0.5) * this.shake;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a0d1c';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, -left * this.scale, -top * this.scale);
    ctx.drawImage(this.art!, 0, 0, world.map.width, world.map.height);

    this.drawMedkits(world);
    for (const particle of this.particles) if (particle.puff) drawParticle(ctx, particle);
    for (const fighter of this.visible) drawFighter(ctx, fighter, world.clock);

    this.drawLight(world, viewer, left, top);

    this.drawBullets(world);
    for (const particle of this.particles) if (!particle.puff) drawParticle(ctx, particle);
    for (const fighter of this.visible) this.drawLaser(world, fighter, fighter === focus);
    for (const fighter of this.visible) this.drawHealth(world, fighter, viewer);
  }

  private shows(world: World, viewer: Fighter, fighter: Fighter): boolean {
    // Swoją drużynę widać zawsze, a gdy gracz leży, kamera pokazuje całe pole.
    return !viewer.alive || fighter.team === viewer.team || isVisible(world, viewer, fighter);
  }

  private moveCamera(world: World, focus: Fighter, dt: number): void {
    const ahead = focus.human ? 110 : 40;
    const follow = Math.min(1, dt * 7);
    this.cameraX += (focus.x + Math.cos(focus.aim) * ahead - this.cameraX) * follow;
    this.cameraY += (focus.y + Math.sin(focus.aim) * ahead - this.cameraY) * follow;
    const limit = (value: number, view: number, size: number) =>
      view >= size + EDGE * 2 ? size / 2 : Math.max(view / 2 - EDGE, Math.min(size - view / 2 + EDGE, value));
    this.cameraX = limit(this.cameraX, this.viewWidth, world.map.width);
    this.cameraY = limit(this.cameraY, this.viewHeight, world.map.height);
    this.shake *= Math.exp(-dt * 9);
  }

  private onScreen(point: Point, margin: number): boolean {
    return (
      Math.abs(point.x - this.cameraX) < this.viewWidth / 2 + margin && Math.abs(point.y - this.cameraY) < this.viewHeight / 2 + margin
    );
  }

  /** Noc, cień pod dachem i miejsca zasłonięte ścianami. Światła wycinają w tym dziury. */
  private drawLight(world: World, viewer: Fighter | null, left: number, top: number): void {
    const { dark, ctx } = this;
    const { map } = world;
    const night = world.config.time === 'night';
    const scale = this.scale * DARKNESS_SCALE;
    dark.setTransform(1, 0, 0, 1, 0, 0);
    dark.globalCompositeOperation = 'source-over';
    dark.clearRect(0, 0, this.darkness.width, this.darkness.height);
    dark.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    dark.fillStyle = night ? 'rgba(5, 7, 22, 0.95)' : 'rgba(12, 14, 44, 0.26)';
    if (night) dark.fillRect(left, top, this.viewWidth, this.viewHeight);
    else dark.fill(this.roofs);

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
      for (const lamp of this.lamps) if (this.onScreen(lamp, LAMP_REACH)) shine(lamp.shape, lamp.x, lamp.y, LAMP_REACH, 0.62, 0.1);
    }
    for (const fighter of world.fighters) {
      if (!fighter.alive || !this.onScreen(fighter, FLASHLIGHT_REACH)) continue;
      const { x, y } = fighter;
      if (fighter.light) {
        // Bliżej brzegu stożek słabnie, więc wygląda jak prawdziwa latarka, a nie jak wycinek koła.
        const wide = path(lightShape(map, x, y, FLASHLIGHT_REACH, fighter.aim, FLASHLIGHT_HALF));
        const narrow = path(lightShape(map, x, y, FLASHLIGHT_REACH, fighter.aim, FLASHLIGHT_HALF * 0.72));
        shine(wide, x, y, FLASHLIGHT_REACH, 0.7, strength * 0.5);
        shine(narrow, x, y, FLASHLIGHT_REACH, 0.95, strength);
      }
      if (fighter.sinceShot < 0.06) shine(path(lightShape(map, x, y, 260)), x, y, 260, 0.75, 0.25);
      if (night && (fighter === viewer || (viewer && fighter.team === viewer.team))) {
        shine(path(lightShape(map, x, y, GLOW_REACH)), x, y, GLOW_REACH, 0.6, 0);
      }
    }

    if (!night && viewer?.alive) {
      // Za ścianą nic nie widać, więc to miejsce jest przyciemnione.
      const seen = path(lightShape(map, viewer.x, viewer.y, 1600));
      seen.rect(left, top, this.viewWidth, this.viewHeight);
      dark.globalCompositeOperation = 'source-over';
      dark.fillStyle = 'rgba(12, 14, 44, 0.34)';
      dark.fill(seen, 'evenodd');
    }
    ctx.drawImage(this.darkness, left, top, this.darkness.width / scale, this.darkness.height / scale);
  }

  private drawLaser(world: World, fighter: Fighter, main: boolean): void {
    if (fighter.reloading > 0 && !main) return;
    const { ctx } = this;
    const { length } = laserOf(world, fighter);
    const [dx, dy] = [Math.cos(fighter.aim), Math.sin(fighter.aim)];
    const start = Math.min(46, length);
    const [x, y] = [fighter.x + dx * length, fighter.y + dy * length];
    ctx.globalAlpha = main ? 1 : 0.4;
    ctx.beginPath();
    ctx.moveTo(fighter.x + dx * start, fighter.y + dy * start);
    ctx.lineTo(x, y);
    ctx.strokeStyle = 'rgba(255, 40, 50, 0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 60, 66, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Czerwona kropka celownika
    ctx.fillStyle = glow(ctx, x, y, 18, 'rgba(255, 50, 60, 0.9)', 'rgba(255, 30, 40, 0.35)', 'rgba(255, 30, 40, 0)');
    ctx.fillRect(x - 18, y - 18, 36, 36);
    circle(ctx, x, y, main ? 5.5 : 4, '#ff2b38');
    circle(ctx, x, y, main ? 2.2 : 1.5, '#ffd9dc');
    ctx.globalAlpha = 1;
  }

  private drawBullets(world: World): void {
    const { ctx } = this;
    ctx.lineCap = 'round';
    for (const bullet of world.bullets) {
      const tail = Math.min(60, 1500 - bullet.left);
      ctx.strokeStyle = 'rgba(255, 226, 130, 0.9)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(bullet.x - bullet.dx * tail, bullet.y - bullet.dy * tail);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  private drawMedkits(world: World): void {
    const { ctx } = this;
    for (const medkit of world.medkits) {
      if (medkit.returnIn > 0) continue;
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

  private drawHealth(world: World, fighter: Fighter, viewer: Fighter | null): void {
    if (fighter === viewer || !viewer) return;
    if (fighter.human) {
      const { ctx } = this;
      ctx.font = '700 15px Rubik, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8, 10, 24, 0.8)';
      ctx.strokeText(fighter.name, fighter.x, fighter.y - 53);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fighter.name, fighter.x, fighter.y - 53);
    }
    const friend = fighter.team === viewer.team;
    if (fighter.hp >= MAX_HP && !friend && world.config.mode !== 'deathmatch') return;
    const { ctx } = this;
    const [x, y] = [fighter.x - 24, fighter.y - 44];
    ctx.fillStyle = 'rgba(8, 10, 24, 0.75)';
    ctx.fillRect(x - 2, y - 2, 52, 9);
    ctx.fillStyle = LOOKS[fighter.look % LOOKS.length]!.shirt;
    ctx.fillRect(x, y, (48 * Math.max(0, fighter.hp)) / MAX_HP, 5);
  }

  /** Iskry, dym i konfetti po tym, co się stało w świecie. */
  react(event: WorldEvent, viewer: Fighter | null): void {
    switch (event.type) {
      case 'shot':
        this.burst(event.x, event.y, 3, '#ffe9a8', 160, 0.12, 5);
        if (event.by === viewer) this.shake = Math.max(this.shake, 3);
        break;
      case 'wall':
        this.burst(event.x, event.y, 5, '#ffd27a', 190, 0.25, 3, Math.atan2(-event.dy, -event.dx), 1.1);
        break;
      case 'hit':
        this.burst(event.x, event.y, 6, '#ffffff', 200, 0.25, 4);
        if (event.target === viewer) this.shake = 9;
        break;
      case 'out': {
        const { x, y, look } = event.target;
        if (!this.visible.has(event.target)) break;
        for (let i = 0; i < 9; i++) this.add(x, y, '#dfe5f2', 60 + Math.random() * 70, Math.random() * 7, 0.8, 15, true);
        this.burst(x, y, 16, LOOKS[look % LOOKS.length]!.shirt, 260, 0.7, 6);
        this.burst(x, y, 8, '#ffd84d', 300, 0.6, 5);
        break;
      }
      case 'heal':
        if (event.who === viewer || this.visible.has(event.who)) this.burst(event.who.x, event.who.y, 12, '#58e08f', 130, 0.6, 5);
        break;
    }
  }

  private burst(x: number, y: number, count: number, color: string, speed: number, life: number, size: number, angle = 0, spread = Math.PI): void {
    for (let i = 0; i < count; i++) {
      this.add(x, y, color, speed * (0.4 + Math.random() * 0.8), angle + (Math.random() * 2 - 1) * spread, life, size, false);
    }
  }

  private add(x: number, y: number, color: string, speed: number, angle: number, life: number, size: number, puff: boolean): void {
    this.particles.push({ x, y, color, size, puff, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life });
  }

  private moveParticles(dt: number): void {
    this.particles = this.particles.filter((particle) => {
      particle.age += dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-dt * 4);
      particle.vy *= Math.exp(-dt * 4);
      return particle.age < particle.life;
    });
  }
}

function drawParticle(ctx: Ctx, particle: Particle): void {
  const left = 1 - particle.age / particle.life;
  ctx.globalAlpha = particle.puff ? left * 0.6 : left;
  if (particle.puff) circle(ctx, particle.x, particle.y, particle.size * (1.8 - left), particle.color);
  else {
    ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
  }
  ctx.globalAlpha = 1;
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
