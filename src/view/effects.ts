import type { Point } from '../game/maps.ts';
import { randomFor } from './mapArt.ts';
import type { Projection } from './projection.ts';
import { tone } from './colors.ts';
import type { Fallen } from './ruins.ts';

type Ctx = CanvasRenderingContext2D;

const MOST_PARTICLES = 420;
const MOST_STAINS = 130;
const STAIN_SIZE = 128;
/** Na tej wysokości jest lufa, laser i lecący pocisk. */
export const GUN_HEIGHT = 22;

/** `spark` i `fire` świecą, a `puff`, `shell` i `brick` potrzebują światła jak wszystko inne. */
type Kind = 'spark' | 'fire' | 'puff' | 'shell' | 'brick';

interface Particle extends Point {
  z: number;
  vx: number;
  vy: number;
  vz: number;
  kind: Kind;
  size: number;
  /** Ile razy urośnie do końca życia. */
  grow: number;
  color: string;
  alpha: number;
  drag: number;
  gravity: number;
  turn: number;
  age: number;
  life: number;
}

interface Stain extends Point {
  sprite: HTMLCanvasElement;
  size: number;
  turn: number;
  alpha: number;
}

interface Blast extends Point {
  kind: number;
  age: number;
}

interface Label extends Point {
  text: string;
  color: string;
  age: number;
}

const stains = new Map<string, HTMLCanvasElement[]>();

/** Kilka kształtów plam w danym kolorze, rysowanych tylko raz. */
function stainSprites(color: string): HTMLCanvasElement[] {
  let list = stains.get(color);
  if (list) return list;
  list = [1, 2, 3, 4].map((seed) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = STAIN_SIZE;
    const ctx = canvas.getContext('2d')!;
    const random = randomFor(seed * 97);
    const middle = STAIN_SIZE / 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const angle = random() * Math.PI * 2;
      const far = i < 9 ? random() * 14 : 14 + random() * 42;
      const radius = i < 9 ? 12 + random() * 10 : 1.5 + random() * (62 - far) * 0.13;
      const [x, y] = [middle + Math.cos(angle) * far, middle + Math.sin(angle) * far];
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.fill();
    return canvas;
  });
  stains.set(color, list);
  return list;
}

const chips = new Map<string, HTMLCanvasElement>();

/** Drobny gruz na podłodze. */
function chipSprite(outside: string, inside: string): HTMLCanvasElement {
  let canvas = chips.get(outside);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = STAIN_SIZE / 2;
  const ctx = canvas.getContext('2d')!;
  const random = randomFor(41);
  for (let i = 0; i < 22; i++) {
    const [x, y, size] = [8 + random() * 48, 8 + random() * 48, 2 + random() * 6];
    ctx.fillStyle = 'rgba(15, 10, 20, 0.5)';
    ctx.fillRect(x + 1.5, y + 2, size, size * 0.8);
    ctx.fillStyle = i % 3 ? outside : inside;
    ctx.fillRect(x, y, size, size * 0.8);
  }
  chips.set(outside, canvas);
  return canvas;
}

let scorch: HTMLCanvasElement | null = null;
function scorchSprite(): HTMLCanvasElement {
  if (scorch) return scorch;
  scorch = document.createElement('canvas');
  scorch.width = scorch.height = STAIN_SIZE;
  const ctx = scorch.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(12, 10, 14, 0.85)');
  gradient.addColorStop(0.5, 'rgba(18, 15, 18, 0.5)');
  gradient.addColorStop(1, 'rgba(18, 15, 18, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, STAIN_SIZE, STAIN_SIZE);
  return scorch;
}

const soft = new Map<string, HTMLCanvasElement>();
/** Miękkie kółko. Gotowy obrazek rysuje się dużo szybciej niż gradient w każdej klatce. */
export function softSprite(color: string): HTMLCanvasElement {
  let canvas = soft.get(color);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const n = parseInt(color.slice(1), 16);
  const rgb = `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, `rgba(${rgb}, 1)`);
  gradient.addColorStop(0.45, `rgba(${rgb}, 0.65)`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  soft.set(color, canvas);
  return canvas;
}

const between = (from: number, to: number) => from + Math.random() * (to - from);

/** Iskry, dym, ogień, łuski i plamy. Tylko do oglądania, na grę nie mają wpływu. */
export class Effects {
  private particles: Particle[] = [];
  private stains: Stain[] = [];
  private labels: Label[] = [];
  blasts: Blast[] = [];

  clear(): void {
    this.particles = [];
    this.stains = [];
    this.labels = [];
    this.blasts = [];
  }

  private add(kind: Kind, x: number, y: number, z: number, values: Partial<Particle>): void {
    if (this.particles.length >= MOST_PARTICLES) this.particles.shift();
    this.particles.push({ kind, x, y, z, vx: 0, vy: 0, vz: 0, size: 5, grow: 1, color: '#ffffff', alpha: 1, drag: 4, gravity: 0, turn: Math.random() * 6, age: 0, life: 0.5, ...values });
  }

  private sprays(count: number, angle: number, spread: number, speed: number, make: (vx: number, vy: number) => void): void {
    for (let i = 0; i < count; i++) {
      const way = angle + (Math.random() * 2 - 1) * spread;
      const pace = speed * between(0.35, 1.15);
      make(Math.cos(way) * pace, Math.sin(way) * pace);
    }
  }

  /** Odłamki i kurz z rozwalonej ściany. */
  crumble(x: number, y: number, colors: [string, string]): void {
    this.sprays(12, 0, Math.PI, 230, (vx, vy) =>
      this.add('puff', x + between(-22, 22), y + between(-22, 22), between(8, 40), { vx, vy, vz: between(60, 240), gravity: 620, color: colors[Math.random() < 0.5 ? 0 : 1], size: between(3.5, 5.8), drag: 1.4, life: between(0.7, 1.3) }),
    );
    this.sprays(6, 0, Math.PI, 70, (vx, vy) => this.add('puff', x, y, 14, { vx, vy, vz: 18, color: '#a9a39b', alpha: 0.55, size: between(20, 30), grow: 2, life: between(0.9, 1.7) }));
  }

  /** Cegła, która odpadła od ściany: spada, odbija się i jeszcze chwilę leży. */
  brick({ x, y, z, color, away }: Fallen): void {
    const way = away + between(-0.9, 0.9);
    const pace = between(25, 95);
    this.add('brick', x, y, z, { vx: Math.cos(way) * pace, vy: Math.sin(way) * pace, vz: between(-10, 70), gravity: 620, drag: 0.8, color, size: between(6, 11), life: between(1.6, 3.2) });
    if (Math.random() < 0.3) this.add('puff', x, y, z, { vx: Math.cos(way) * 30, vy: Math.sin(way) * 30, vz: 8, color: '#b5aca0', alpha: 0.4, size: between(10, 16), grow: 2, life: between(0.6, 1.1) });
  }

  /** `flash` to siła broni: tłumik prawie nic nie zostawia. */
  shot(x: number, y: number, aim: number, flash: number): void {
    this.sprays(Math.round(3 * flash), aim, 0.35, 330, (vx, vy) => this.add('spark', x, y, GUN_HEIGHT, { vx, vy, color: '#ffd76a', size: 3, life: between(0.06, 0.14) }));
    this.sprays(Math.ceil(1.6 * flash), aim, 0.3, 90, (vx, vy) => this.barrelSmoke(x, y, vx, vy, 0.34));
    // Łuska wylatuje w bok i upada.
    const side = aim + Math.PI / 2 + between(-0.4, 0.4);
    this.add('shell', x - Math.cos(aim) * 22, y - Math.sin(aim) * 22, GUN_HEIGHT, {
      vx: Math.cos(side) * between(50, 110), vy: Math.sin(side) * between(50, 110), vz: between(60, 120), gravity: 420, drag: 1.5, color: '#e3b04b', size: 5, life: 2.5,
    });
  }

  barrelSmoke(x: number, y: number, vx: number, vy: number, alpha: number): void {
    this.add('puff', x, y, GUN_HEIGHT, { vx: vx + between(-8, 8), vy: vy + between(-8, 8), vz: between(10, 24), color: '#c9cedb', alpha, size: between(6, 9), grow: 3.4, drag: 2.5, life: between(0.6, 1.2) });
  }

  /** Kula w ścianie: iskry, kurz i kawałki tynku. Im mocniejsza broń, tym więcej się sypie. */
  wall(x: number, y: number, back: number, power: number, [outside, inside]: [string, string]): void {
    const much = Math.min(2.2, 0.35 + power / 16);
    this.sprays(Math.round(2 + 3 * much), back, 1, 230, (vx, vy) => this.add('spark', x, y, GUN_HEIGHT, { vx, vy, vz: between(-20, 90), gravity: 320, color: '#ffd27a', size: 2.4, life: between(0.1, 0.28) }));
    this.sprays(Math.round(1 + 4 * much), back, 1.1, 120, (vx, vy) =>
      this.add('puff', x, y, GUN_HEIGHT + between(-6, 8), { vx, vy, vz: between(0, 110), gravity: 520, color: Math.random() < 0.6 ? outside : inside, size: between(2, 2.6 + much * 1.5), drag: 1.6, life: between(0.5, 1) }),
    );
    this.sprays(Math.ceil(1.4 * much), back, 0.7, 55, (vx, vy) => this.add('puff', x, y, GUN_HEIGHT, { vx, vy, vz: 6, color: '#c2b8aa', alpha: 0.42, size: 7 + 3 * much, grow: 2.6, life: between(0.4, 0.8) }));
    // Pod ścianą zbiera się gruz.
    if (Math.random() < 0.22 * much) {
      const far = between(6, 24);
      this.addStain({ x: x + Math.cos(back) * far + between(-14, 14), y: y + Math.sin(back) * far + between(-14, 14), sprite: chipSprite(outside, inside), size: between(20, 34), turn: Math.random() * 6, alpha: 1 });
    }
  }

  /** Kula odbita od hełmu albo kamizelki. */
  spark(x: number, y: number, back: number): void {
    this.sprays(7, back, 0.9, 260, (vx, vy) => this.add('spark', x, y, GUN_HEIGHT + 6, { vx, vy, vz: between(-10, 120), gravity: 320, color: '#cfe4ff', size: 2.6, life: between(0.12, 0.3) }));
  }

  hit(x: number, y: number, angle: number, color: string | null, head: boolean): void {
    this.sprays(head ? 9 : 5, angle, 0.6, 260, (vx, vy) =>
      this.add('puff', x, y, head ? 36 : GUN_HEIGHT, { vx, vy, vz: between(0, 60), gravity: 260, color: color ?? '#ffffff', alpha: 0.95, size: between(3, 5), grow: 1, life: between(0.2, 0.4) }),
    );
    if (color && Math.random() < 0.5) this.stain(x + Math.cos(angle) * between(18, 50), y + Math.sin(angle) * between(18, 50), color, between(16, 30));
  }

  out(x: number, y: number, color: string | null, shirt: string): void {
    this.sprays(12, 0, Math.PI, 240, (vx, vy) => this.add('puff', x, y, 24, { vx, vy, vz: between(40, 170), gravity: 480, color: color ?? shirt, alpha: 1, size: between(4, 7), grow: 0.7, drag: 2, life: between(0.4, 0.8) }));
    if (!color) return;
    this.stain(x, y, color, between(88, 112));
    for (let i = 0; i < 3; i++) this.stain(x + between(-46, 46), y + between(-46, 46), color, between(24, 42));
  }

  /** Kurz, gdy ludzik upada na ziemię. */
  thud(x: number, y: number): void {
    this.sprays(9, 0, Math.PI, 85, (vx, vy) => this.add('puff', x + vx * 0.15, y + vy * 0.15, 3, { vx, vy, vz: 8, color: '#cfc8ba', alpha: 0.38, size: between(9, 14), grow: 2, life: between(0.4, 0.8) }));
  }

  private stain(x: number, y: number, color: string, size: number): void {
    const sprites = stainSprites(color);
    this.addStain({ x, y, sprite: sprites[Math.floor(Math.random() * sprites.length)]!, size, turn: Math.random() * 6, alpha: 0.82 });
  }

  private addStain(stain: Stain): void {
    if (this.stains.length >= MOST_STAINS) this.stains.shift();
    this.stains.push(stain);
  }

  heal(x: number, y: number): void {
    this.sprays(12, 0, Math.PI, 90, (vx, vy) => this.add('spark', x, y, 10, { vx, vy, vz: between(30, 90), color: '#58e08f', size: 5, life: 0.7 }));
  }

  blast(kind: number, x: number, y: number): void {
    this.blasts.push({ kind, x, y, age: 0 });
    if (kind === 1) {
      this.sprays(10, 0, Math.PI, 160, (vx, vy) => this.add('puff', x, y, 8, { vx, vy, color: '#cdd3de', alpha: 0.6, size: 18, grow: 2.5, life: 1 }));
      return;
    }
    this.sprays(kind === 0 ? 22 : 16, 0, Math.PI, kind === 0 ? 520 : 420, (vx, vy) =>
      this.add('spark', x, y, 10, { vx, vy, vz: between(20, 260), gravity: 420, color: kind === 0 ? '#ffb84d' : '#ffffff', size: between(3, 5), drag: 2.5, life: between(0.3, 0.8) }),
    );
    if (kind === 2) return;
    this.sprays(20, 0, Math.PI, 260, (vx, vy) => this.add('fire', x, y, between(4, 26), { vx, vy, vz: between(10, 80), color: Math.random() < 0.5 ? '#ff8a2b' : '#ffd152', size: between(20, 34), grow: 1.7, drag: 5, life: between(0.25, 0.55) }));
    this.sprays(16, 0, Math.PI, 130, (vx, vy) => this.add('puff', x, y, 12, { vx, vy, vz: between(20, 60), color: '#4a4a55', alpha: 0.7, size: between(20, 30), grow: 2.4, drag: 2.2, life: between(1, 2.2) }));
    this.addStain({ x, y, sprite: scorchSprite(), size: 190, turn: 0, alpha: 1 });
  }

  label(x: number, y: number, text: string, color: string): void {
    // Kolejny taki napis w tym samym miejscu zastępuje poprzedni.
    this.labels = this.labels.filter((other) => Math.hypot(other.x - x, other.y - y) > 80);
    this.labels.push({ x, y, text, color, age: 0 });
  }

  update(dt: number): void {
    this.particles = this.particles.filter((one) => {
      one.age += dt;
      const slow = Math.exp(-dt * one.drag);
      one.x += one.vx * dt;
      one.y += one.vy * dt;
      one.z += one.vz * dt;
      one.vx *= slow;
      one.vy *= slow;
      one.vz -= one.gravity * dt;
      if (one.z < 0) {
        one.z = 0;
        one.vz *= -0.3;
        one.vx *= 0.4;
        one.vy *= 0.4;
      }
      return one.age < one.life;
    });
    for (const blast of this.blasts) blast.age += dt;
    this.blasts = this.blasts.filter((blast) => blast.age < 0.5);
    for (const label of this.labels) label.age += dt;
    this.labels = this.labels.filter((label) => label.age < 1);
  }

  /** Plamy leżą na podłodze, więc rysują się przed wszystkim innym. */
  drawStains(ctx: Ctx, view: Projection): void {
    for (const stain of this.stains) {
      if (!view.sees(stain, stain.size)) continue;
      view.floor(ctx);
      ctx.translate(stain.x, stain.y);
      ctx.rotate(stain.turn);
      ctx.globalAlpha = stain.alpha;
      ctx.drawImage(stain.sprite, -stain.size / 2, -stain.size / 2, stain.size, stain.size);
    }
    ctx.globalAlpha = 1;
  }

  /** Dym, krople i łuski. `darkness` podaje, jak ciemno jest w danym miejscu. */
  drawMatte(ctx: Ctx, view: Projection, darkness: (x: number, y: number) => number): void {
    view.upright(ctx);
    for (const one of this.particles) {
      if (one.kind === 'spark' || one.kind === 'fire' || !view.sees(one, 40)) continue;
      const part = one.age / one.life;
      const { x, y } = view.point(one.x, one.y, one.z);
      const size = one.size * (1 + (one.grow - 1) * part);
      const fade = one.kind === 'shell' || one.kind === 'brick' ? Math.min(1, (1 - part) * 4) : 1 - part;
      ctx.globalAlpha = one.alpha * fade * (1 - darkness(one.x, one.y) * 0.9);
      if (one.kind === 'shell') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(one.turn + Math.min(one.age, 0.7) * 14);
        ctx.fillStyle = one.color;
        ctx.fillRect(-size / 2, -1.2, size, 2.4);
        ctx.restore();
      } else if (one.kind === 'brick') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(one.turn + Math.min(one.age, 0.6) * 9);
        ctx.fillStyle = tone(one.color, -0.45);
        ctx.fillRect(-size / 2, -size * 0.3 + 1.8, size, size * 0.6);
        ctx.fillStyle = one.color;
        ctx.fillRect(-size / 2, -size * 0.3, size, size * 0.6);
        ctx.restore();
      } else if (one.size > 5.9) {
        ctx.drawImage(softSprite(one.color), x - size, y - size, size * 2, size * 2);
      } else {
        ctx.fillStyle = one.color;
        ctx.beginPath();
        ctx.arc(x, y, size / 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Ogień, iskry i fale wybuchu świecą własnym światłem. */
  drawGlowing(ctx: Ctx, view: Projection): void {
    ctx.globalCompositeOperation = 'lighter';
    for (const blast of this.blasts) {
      if (blast.kind === 1) continue;
      const part = blast.age / 0.5;
      view.floor(ctx);
      ctx.strokeStyle = blast.kind === 0 ? `rgba(255, 190, 110, ${0.8 * (1 - part)})` : `rgba(230, 240, 255, ${0.9 * (1 - part)})`;
      ctx.lineWidth = 16 * (1 - part) + 1;
      ctx.beginPath();
      ctx.arc(blast.x, blast.y, 30 + 210 * Math.sqrt(part), 0, Math.PI * 2);
      ctx.stroke();
      if (blast.age < 0.16) {
        view.upright(ctx);
        const { x, y } = view.point(blast.x, blast.y, 16);
        const size = (blast.kind === 0 ? 190 : 330) * (1 - blast.age / 0.2);
        ctx.drawImage(softSprite(blast.kind === 0 ? '#ffd9a0' : '#ffffff'), x - size, y - size, size * 2, size * 2);
      }
    }
    view.upright(ctx);
    for (const one of this.particles) {
      if ((one.kind !== 'spark' && one.kind !== 'fire') || !view.sees(one, 40)) continue;
      const part = one.age / one.life;
      const { x, y } = view.point(one.x, one.y, one.z);
      const size = one.size * (1 + (one.grow - 1) * part);
      ctx.globalAlpha = one.alpha * (1 - part);
      if (one.kind === 'fire') ctx.drawImage(softSprite(one.color), x - size, y - size, size * 2, size * 2);
      else {
        // Iskra ciągnie za sobą krótką smugę.
        const tail = view.point(one.x - one.vx * 0.022, one.y - one.vy * 0.022, one.z - one.vz * 0.022);
        ctx.strokeStyle = one.color;
        ctx.lineWidth = one.size * 0.8;
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(x + 0.5, y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawLabels(ctx: Ctx, view: Projection): void {
    view.upright(ctx);
    ctx.textAlign = 'center';
    ctx.font = "400 24px 'Russo One', sans-serif";
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(8, 10, 24, 0.85)';
    for (const label of this.labels) {
      const { x, y } = view.point(label.x, label.y, 60);
      const top = y - 14 - 34 * Math.sqrt(label.age);
      ctx.globalAlpha = Math.min(1, (1 - label.age) * 3);
      ctx.strokeText(label.text, x, top);
      ctx.fillStyle = label.color;
      ctx.fillText(label.text, x, top);
    }
    ctx.globalAlpha = 1;
  }
}
