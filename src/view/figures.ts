import type { Fighter } from '../game/world.ts';
import { darken, tone } from './colors.ts';
import type { Projection } from './projection.ts';

type Ctx = CanvasRenderingContext2D;

/** Kolory ubrań. Numer 0 ma gracz i jego drużyna. */
export const LOOKS = [
  { shirt: '#3b9be8', dark: '#22639c', hat: '#1d4f80' },
  { shirt: '#f29a2e', dark: '#a8620f', hat: '#7c460a' },
  { shirt: '#56b85a', dark: '#2f7a37', hat: '#235c2a' },
  { shirt: '#b074e0', dark: '#6f3f9c', hat: '#522d75' },
  { shirt: '#f2d13a', dark: '#a88a10', hat: '#77610a' },
  { shirt: '#ec7fb4', dark: '#a8447a', hat: '#7d2f59' },
  { shirt: '#3fc1b0', dark: '#1f7f74', hat: '#165c54' },
  { shirt: '#c9cfd8', dark: '#7f8794', hat: '#565d69' },
];

const OUTLINE = '#1a1d2e';
const HELMET_COLOR = '#4c5a3c';
const HELMET_LIGHT = '#66774f';
const VEST_COLOR = '#3d4a35';

/** Ludzik widziany z góry. Patrzy w prawo, a obraca go `aim`. */
export function drawFighter(ctx: Ctx, fighter: Fighter, clock: number): void {
  const look = LOOKS[fighter.look % LOOKS.length]!;
  const { controls } = fighter;
  const step = Math.sin(fighter.walked * 0.065) * (fighter.speed > 10 ? 11 : 0);
  const recoil = Math.max(0, 1 - fighter.sinceShot / 0.1) * 5;

  ctx.save();
  ctx.translate(fighter.x, fighter.y);
  ctx.fillStyle = 'rgba(10, 12, 35, 0.3)';
  ellipse(ctx, 5, 7, 22, 22);

  // Nogi idą tam, gdzie ludzik, nawet gdy celuje w inną stronę.
  ctx.save();
  ctx.rotate(fighter.speed > 10 ? Math.atan2(controls.moveY, controls.moveX) : fighter.aim);
  ctx.fillStyle = '#2b2f42';
  ellipse(ctx, step, -9, 11, 6.5);
  ellipse(ctx, -step, 9, 11, 6.5);
  ctx.restore();

  ctx.rotate(fighter.aim);
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;

  // Broń z latarką
  const { gun } = fighter;
  const short = gun.tip - (gun.quiet ? 11 : 0) < 40;
  const barrel = gun.quiet ? gun.tip - 11 : gun.tip;
  ctx.fillStyle = '#30364a';
  box(ctx, 10 - recoil, -4, barrel - 10, 8, 2);
  if (gun.quiet) box(ctx, barrel - recoil, -5, 11, 10, 2);
  if (!short) {
    ctx.fillStyle = gun.wood ? '#8a5a30' : '#4d566f';
    box(ctx, 14 - recoil, gun.type === 'heavy' ? -8 : -6, gun.type === 'heavy' ? 19 : 13, gun.type === 'heavy' ? 16 : 12, 3);
  }
  ctx.fillStyle = fighter.light ? '#fff0b0' : '#8a93a8';
  box(ctx, (short ? 24 : 30) - recoil, 4, 9, 6, 2);

  // Plecak, ramiona i ręce
  ctx.fillStyle = look.dark;
  box(ctx, -21, -10, 14, 20, 5);
  ctx.fillStyle = look.shirt;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 12, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (fighter.vest > 0) {
    ctx.fillStyle = VEST_COLOR;
    box(ctx, -11, -13, 20, 26, 6);
  }
  limb(ctx, 3, -16, 27 - recoil, -4, look.shirt);
  limb(ctx, 3, 16, 17 - recoil, 5, look.shirt);
  ctx.fillStyle = '#f3c79b';
  for (const [x, y] of [[28 - recoil, -4], [18 - recoil, 5]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Głowa w czapce z daszkiem
  ctx.lineWidth = 3;
  const helmet = fighter.helmet > 0;
  ctx.fillStyle = helmet ? HELMET_COLOR : look.hat;
  ctx.beginPath();
  ctx.ellipse(8, 0, 10, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = helmet ? HELMET_LIGHT : look.dark;
  ctx.beginPath();
  ctx.arc(0, 0, helmet ? 13.5 : 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ellipse(ctx, -3, -4, 5, 4);

  if (fighter.sinceHurt < 0.09) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ellipse(ctx, 0, 0, 22, 23);
  }
  ctx.restore();

  if (fighter.shield > 0) {
    ctx.strokeStyle = `rgba(190, 235, 255, ${0.45 + 0.35 * Math.sin(clock * 14)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(fighter.x, fighter.y, 31, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Ludzik w widoku z ukosa. Składa się z cienkich warstw jedna nad drugą, więc można go oglądać z każdej strony.
 * `dark` mówi, jak bardzo stoi w cieniu.
 */
export function drawTallFighter(ctx: Ctx, view: Projection, fighter: Fighter, dark: number, clock: number): void {
  const look = LOOKS[fighter.look % LOOKS.length]!;
  const { controls, gun, x, y } = fighter;
  const moving = fighter.speed > 10;
  const step = Math.sin(fighter.walked * 0.065) * (moving ? 9 : 0);
  const recoil = Math.max(0, 1 - fighter.sinceShot / 0.1) * 5;
  const bounce = moving ? Math.abs(Math.cos(fighter.walked * 0.065)) * 1.5 : 0;
  const hurt = fighter.sinceHurt < 0.09;
  const paint = (color: string) => (hurt ? '#ffffff' : darken(color, dark));
  const layer = (z: number, angle: number) => {
    view.floor(ctx, view.scale, z);
    ctx.translate(x, y);
    ctx.rotate(angle);
  };

  layer(0, 0);
  ctx.fillStyle = 'rgba(5, 7, 22, 0.35)';
  ellipse(ctx, 4, 5, 21, 21);

  const legs = moving ? Math.atan2(controls.moveY, controls.moveX) : fighter.aim;
  for (let z = 1; z <= 13; z += 3) {
    layer(z, legs);
    const part = 1 - z / 16;
    ctx.fillStyle = paint(z < 4 ? '#1d2030' : '#3a4060');
    ellipse(ctx, step * part, -6.5, z < 4 ? 8 : 5.5, 5);
    ellipse(ctx, -step * part, 6.5, z < 4 ? 8 : 5.5, 5);
  }

  for (let z = 14; z <= 28; z += 2) {
    layer(z + bounce, fighter.aim);
    if (z >= 17 && z <= 26) {
      ctx.fillStyle = paint(tone(look.dark, -0.15));
      ctx.fillRect(-19, -9, 12, 18);
    }
    ctx.fillStyle = paint(z === 14 ? '#22263a' : z < 21 ? look.dark : look.shirt);
    const slim = z > 25 ? 3 : 0;
    ellipse(ctx, -1, 0, 10 - slim / 2, 17 - slim);
    if (fighter.vest > 0 && z >= 16 && z <= 26) {
      // Kamizelka z kieszeniami na piersi
      ctx.fillStyle = paint(z === 18 || z === 20 ? tone(VEST_COLOR, 0.18) : VEST_COLOR);
      ellipse(ctx, 0, 0, 11.5 - slim / 2, 13.5);
    }
    if (z >= 20 && z <= 24) {
      thick(ctx, 2, -14, 25 - recoil, -3, 8, paint(look.shirt));
      thick(ctx, 2, 14, 15 - recoil, 4, 8, paint(look.shirt));
      const wide = gun.type === 'heavy' ? 9 : 6;
      const barrel = gun.quiet ? gun.tip - 11 : gun.tip;
      ctx.fillStyle = paint(z < 23 ? '#262b3d' : gun.wood ? '#8a5a30' : '#4d566f');
      ctx.fillRect(8 - recoil, -wide / 2, (z < 23 ? barrel : barrel * 0.62) - 8, wide);
      if (gun.quiet) {
        ctx.fillStyle = paint('#3a4259');
        ctx.fillRect(barrel - recoil, -4, 11, 8);
      }
      ctx.fillStyle = paint('#f3c79b');
      ellipse(ctx, 26 - recoil, -3, 4.5, 4.5);
      ellipse(ctx, 16 - recoil, 4, 4.5, 4.5);
    }
  }

  if (gun.type === 'sniper') {
    layer(28 + bounce, fighter.aim);
    ctx.fillStyle = paint('#1d2130');
    ctx.fillRect(14 - recoil, -2.5, 14, 5);
  }

  for (let z = 29; z <= 41; z += 2) {
    layer(z + bounce, fighter.aim);
    const hat = z >= 35;
    const helmet = fighter.helmet > 0;
    ctx.fillStyle = paint(hat ? (helmet ? (z > 37 ? HELMET_LIGHT : HELMET_COLOR) : z > 38 ? look.shirt : look.hat) : '#f3c79b');
    if (helmet && hat) {
      // Hełm jest szerszy niż czapka i zachodzi na boki głowy.
      ellipse(ctx, z === 35 ? 1.5 : 0, 0, z > 40 ? 8 : z > 38 ? 10.5 : 12.5, z > 40 ? 8 : z > 38 ? 10.5 : 12);
      continue;
    }
    if (z === 35) ellipse(ctx, 8, 0, 9, 8);
    ellipse(ctx, 0, 0, z > 40 ? 6.5 : z > 38 ? 9 : 10, z > 40 ? 6.5 : z > 38 ? 9 : 10);
    if (z === 33) {
      // Oczy patrzą tam, gdzie laser.
      ctx.fillStyle = paint('#1a1d2e');
      ellipse(ctx, 9, -4, 2, 2);
      ellipse(ctx, 9, 4, 2, 2);
    }
  }

  if (fighter.shield > 0) {
    layer(12, 0);
    ctx.strokeStyle = `rgba(190, 235, 255, ${0.45 + 0.35 * Math.sin(clock * 14)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function thick(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, width: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.stroke();
  ctx.fill();
}

function limb(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, color: string): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const [width, style] of [[13, OUTLINE], [8, color]] as const) {
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}
