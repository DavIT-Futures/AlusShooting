import type { Fighter } from '../game/world.ts';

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

  // Karabin z latarką
  ctx.fillStyle = '#30364a';
  box(ctx, 10 - recoil, -4, 34, 8, 2);
  ctx.fillStyle = '#4d566f';
  box(ctx, 14 - recoil, -6, 13, 12, 3);
  ctx.fillStyle = fighter.light ? '#fff0b0' : '#8a93a8';
  box(ctx, 30 - recoil, 4, 9, 6, 2);

  // Plecak, ramiona i ręce
  ctx.fillStyle = look.dark;
  box(ctx, -21, -10, 14, 20, 5);
  ctx.fillStyle = look.shirt;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 12, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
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
  ctx.fillStyle = look.hat;
  ctx.beginPath();
  ctx.ellipse(8, 0, 10, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = look.dark;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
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
