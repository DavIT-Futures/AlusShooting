import { styleOf } from '../game/skins.ts';
import { gunOf } from '../game/guns.ts';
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

export const OUTLINE = '#1a1d2e';
export const HELMET_COLOR = '#4c5a3c';
const HELMET_LIGHT = '#66774f';
export const VEST_COLOR = '#3d4a35';

export const SKIN = '#f3c79b';

interface Clothes {
  shirt: string;
  dark: string;
  hat: string;
  pants: string;
  spots?: string;
}

/** Ubranie zawodnika. W grze drużynowej koszulka zostaje w kolorze drużyny, a zmienia się reszta. */
export function clothesOf(fighter: Pick<Fighter, 'look' | 'style' | 'uniform'>): Clothes {
  const look = LOOKS[fighter.look % LOOKS.length]!;
  const { colors, spots } = styleOf(fighter.style).outfit;
  if (!colors) return { ...look, pants: '#3a4060' };
  if (fighter.uniform) return { ...look, hat: colors.hat, pants: colors.pants };
  return { ...colors, spots };
}

/** Ludzik widziany z góry. Patrzy w prawo, a obraca go `aim`. */
export function drawFighter(ctx: Ctx, fighter: Fighter, clock: number): void {
  const look = clothesOf(fighter);
  const { hat, paint } = styleOf(fighter.style);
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
  ctx.fillStyle = tone(look.pants, -0.25);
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
  ctx.fillStyle = paint.dark ?? '#30364a';
  box(ctx, 10 - recoil, -4, barrel - 10, 8, 2);
  if (gun.quiet) box(ctx, barrel - recoil, -5, 11, 10, 2);
  glowingBarrel(ctx, fighter, barrel - recoil, 8);
  if (!short) {
    ctx.fillStyle = paint.light ?? (gun.wood ? '#8a5a30' : '#4d566f');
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
  if (look.spots) {
    ctx.fillStyle = look.spots;
    for (const [x, y, size] of [[-4, -14, 4], [3, -7, 3], [-5, 5, 4], [2, 14, 4]] as const) ellipse(ctx, x, y, size * 0.8, size);
  }
  if (fighter.vest > 0) {
    ctx.fillStyle = VEST_COLOR;
    box(ctx, -11, -13, 20, 26, 6);
  }
  limb(ctx, 3, -16, 27 - recoil, -4, look.shirt);
  limb(ctx, 3, 16, 17 - recoil, 5, look.shirt);
  ctx.fillStyle = SKIN;
  for (const [x, y] of [[28 - recoil, -4], [18 - recoil, 5]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.lineWidth = 3;
  if (hat !== 'cap') drawFlatHat(ctx, hat);
  else drawCap(ctx, look, fighter.helmet > 0);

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
export function drawTallFighter(ctx: Ctx, view: Projection, fighter: Fighter, dark: number, clock: number, mine = false): void {
  const look = clothesOf(fighter);
  const { hat, paint: gunPaint } = styleOf(fighter.style);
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

  // Jasna obwódka wokół mojego ludzika: te same kształty, tylko trochę większe, pod spodem.
  if (mine) {
    ctx.fillStyle = '#fff6d8';
    for (let z = 2; z <= 41; z += 3) {
      layer(z + bounce, fighter.aim);
      if (z < 14) ellipse(ctx, 0, 0, 10, 13);
      else if (z < 29) ellipse(ctx, -2, 0, 13 + (z < 27 && z > 16 ? 6 : 0), 20);
      else ellipse(ctx, 0, 0, 13, 13);
    }
  }

  const legs = moving ? Math.atan2(controls.moveY, controls.moveX) : fighter.aim;
  for (let z = 1; z <= 13; z += 3) {
    layer(z, legs);
    const part = 1 - z / 16;
    ctx.fillStyle = paint(z < 4 ? '#1d2030' : look.pants);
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
    if (look.spots && z > 14 && z % 4 === 0) {
      ctx.fillStyle = paint(look.spots);
      for (const [px, py] of [[5, -7], [6, 3], [-3, -11], [-4, 8], [2, 12]] as const) ellipse(ctx, px - (z % 8 ? 2 : 0), py + (z % 8 ? 2 : 0), 2.9, 2.9);
    }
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
      ctx.fillStyle = paint(z < 23 ? gunPaint.dark ?? '#262b3d' : gunPaint.light ?? (gun.wood ? '#8a5a30' : '#4d566f'));
      ctx.fillRect(8 - recoil, -wide / 2, (z < 23 ? barrel : barrel * 0.62) - 8, wide);
      if (gunPaint.spots && z === 24) {
        ctx.fillStyle = paint(gunPaint.spots);
        for (let at = 14; at < barrel * 0.62 - 4; at += 7) ctx.fillRect(at - recoil, -wide / 2, 2.4, wide);
      }
      if (gun.quiet) {
        ctx.fillStyle = paint('#3a4259');
        ctx.fillRect(barrel - recoil, -4, 11, 8);
      }
      glowingBarrel(ctx, fighter, barrel - recoil, wide);
      ctx.fillStyle = paint(SKIN);
      ellipse(ctx, 26 - recoil, -3, 4.5, 4.5);
      ellipse(ctx, 16 - recoil, 4, 4.5, 4.5);
    }
  }

  const cap = hat === 'cap';
  if (gun.type === 'sniper') {
    layer(28 + bounce, fighter.aim);
    ctx.fillStyle = paint('#1d2130');
    ctx.fillRect(14 - recoil, -2.5, 14, 5);
  }

  for (let z = 29; z <= 41; z += 2) {
    layer(z + bounce, fighter.aim);
    const top = z >= 35;
    const helmet = fighter.helmet > 0;
    ctx.fillStyle = paint(top && cap ? (helmet ? (z > 37 ? HELMET_LIGHT : HELMET_COLOR) : z > 38 ? look.shirt : look.hat) : SKIN);
    if (helmet && top && cap) {
      // Hełm jest szerszy niż czapka i zachodzi na boki głowy.
      ellipse(ctx, z === 35 ? 1.5 : 0, 0, z > 40 ? 8 : z > 38 ? 10.5 : 12.5, z > 40 ? 8 : z > 38 ? 10.5 : 12);
      continue;
    }
    if (z === 35 && cap) ellipse(ctx, 8, 0, 9, 8);
    ellipse(ctx, 0, 0, z > 40 ? 6.5 : z > 38 ? 9 : 10, z > 40 ? 6.5 : z > 38 ? 9 : 10);
    if (z === 33) {
      // Oczy patrzą tam, gdzie laser.
      ctx.fillStyle = paint('#1a1d2e');
      ellipse(ctx, 9, -4, 2, 2);
      ellipse(ctx, 9, 4, 2, 2);
    }
  }

  if (!cap) drawTallHat(ctx, hat, (z) => layer(z + bounce, fighter.aim), paint);

  if (fighter.shield > 0) {
    layer(12, 0);
    ctx.strokeStyle = `rgba(190, 235, 255, ${0.45 + 0.35 * Math.sin(clock * 14)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Mocno rozgrzana lufa robi się czerwona. */
function glowingBarrel(ctx: Ctx, { warm, gun }: Fighter, end: number, width: number): void {
  if (!(warm > 0.45)) return;
  ctx.fillStyle = `rgba(255, ${Math.round(150 - 90 * warm)}, 30, ${(warm - 0.45) * 1.5})`;
  const long = (gun.tip - 8) * 0.55;
  ctx.fillRect(end - long, -width / 2, long, width);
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

/** Czapki z „Wyglądu” w widoku z ukosa, warstwa po warstwie nad głową. */
function drawTallHat(ctx: Ctx, hat: string, layer: (z: number) => void, paint: (color: string) => string): void {
  const slices = (from: number, to: number, color: (z: number) => string, radius: (z: number) => number) => {
    for (let z = from; z <= to; z += 1.5) {
      layer(z);
      ctx.fillStyle = paint(color(z));
      ellipse(ctx, 0, 0, radius(z), radius(z));
    }
  };
  if (hat === 'beanie') {
    slices(36, 45, (z) => (z < 39 ? '#f4f4f4' : z % 6 < 3 ? '#d8433b' : '#b5322c'), (z) => 11.5 - Math.max(0, z - 39) * 0.9);
    slices(46, 50, () => '#ffffff', () => 4);
  } else if (hat === 'chef') {
    slices(36, 42, () => '#dfe4ea', () => 10.5);
    slices(43, 51, (z) => (z > 49 ? '#ffffff' : '#eef1f5'), (z) => (z > 49 ? 10 : 13.5));
  } else if (hat === 'cowboy') {
    layer(36);
    ctx.fillStyle = paint('#6d431f');
    ellipse(ctx, 0, 0, 19, 16);
    layer(37.2);
    ctx.fillStyle = paint('#946031');
    ellipse(ctx, 0, 0, 19, 16);
    slices(38.5, 48, (z) => (z < 41 ? '#3a2412' : z > 46 ? '#a9713d' : '#8a5729'), (z) => 10 - (z - 38) * 0.25);
  } else if (hat === 'mohawk') {
    for (let z = 40; z <= 51; z += 1.5) {
      layer(z);
      ctx.fillStyle = paint(z > 48 ? '#ff8ae0' : '#e832b0');
      const short = Math.max(0, z - 44) * 0.7;
      ctx.fillRect(-10 + short, -2.2, 19 - short * 2, 4.4);
    }
  } else if (hat === 'bunny') {
    slices(35, 42, (z) => (z > 40 ? '#ffffff' : '#e6e6ee'), (z) => (z > 40 ? 8 : 10.8));
    // Najpierw całe białe uszy, a potem różowe środki, żeby nie robiły się paski.
    for (const [color, x, long, wide, last] of [['#f4f4fa', -2, 2.4, 3.2, 58], ['#f5a3bd', 0.4, 0.8, 1.7, 55]] as const) {
      ctx.fillStyle = paint(color);
      for (let z = 42; z <= last; z += 0.8) {
        layer(z);
        for (const side of [-1, 1]) ellipse(ctx, x, side * (4.5 + (z - 42) * 0.12), long, z > last - 3 ? wide * 0.6 : wide);
      }
    }
  } else if (hat === 'top') {
    layer(36);
    ctx.fillStyle = paint('#14161f');
    ellipse(ctx, 0, 0, 15.5, 15.5);
    slices(37.5, 54, (z) => (z < 42 ? '#c8323a' : z > 52 ? '#3b4054' : '#232735'), () => 9.8);
  } else if (hat === 'crown') {
    slices(35, 40, () => '#5a3a22', () => 10);
    slices(39, 44, (z) => (z > 42 ? '#ffe27a' : '#eab52c'), () => 11.5);
    layer(44.5);
    ctx.fillStyle = paint('#8c2136');
    ellipse(ctx, 0, 0, 8.5, 8.5);
    for (let z = 45; z <= 50; z += 1.5) {
      layer(z);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        ctx.fillStyle = paint(z > 48.5 ? '#ff5a6a' : '#ffd84d');
        ellipse(ctx, Math.cos(angle) * 10, Math.sin(angle) * 10, z > 48.5 ? 1.8 : 2.6, z > 48.5 ? 1.8 : 2.6);
      }
    }
  }
}

/** Głowa w czapce z daszkiem albo w hełmie. */
function drawCap(ctx: Ctx, look: Clothes, helmet: boolean): void {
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
}

/** Te same czapki widziane prosto z góry. */
function drawFlatHat(ctx: Ctx, hat: string): void {
  const disc = (color: string, rx: number, ry = rx) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  if (hat === 'beanie') {
    disc('#d8433b', 12.5);
    disc('#ffffff', 5);
  } else if (hat === 'chef') {
    disc('#f4f6f9', 14.5);
    disc('#e2e7ee', 8);
  } else if (hat === 'cowboy') {
    disc('#946031', 20, 17);
    disc('#7a4b24', 10, 8);
  } else if (hat === 'mohawk') {
    disc(SKIN, 11.5);
    ctx.fillStyle = '#e832b0';
    box(ctx, -12, -3, 23, 6, 3);
  } else if (hat === 'bunny') {
    disc('#f4f4fa', 12);
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#f4f4fa';
      box(ctx, -19, side * 5 - 3.5, 18, 7, 3.5);
      ctx.fillStyle = '#f5a3bd';
      ellipse(ctx, -10, side * 5, 6, 1.6);
    }
  } else if (hat === 'top') {
    disc('#232735', 16);
    disc('#c8323a', 10.5);
    disc('#3b4054', 9);
  } else if (hat === 'crown') {
    disc('#eab52c', 13);
    disc('#8c2136', 8);
    ctx.fillStyle = '#ff5a6a';
    for (let i = 0; i < 6; i++) ellipse(ctx, Math.cos(i * 1.047) * 10.5, Math.sin(i * 1.047) * 10.5, 2, 2);
  }
}

/** Ludzik do przymierzania strojów, bez gry. */
export function mannequin(style: number, gun: number, aim: number, armor = { helmet: 0, vest: 0 }): Fighter {
  const controls = { moveX: 0, moveY: 0 };
  return { x: 0, y: 0, look: 0, style, uniform: false, gun: gunOf(gun), aim, controls, speed: 0, walked: 0, sinceShot: 99, sinceHurt: 99, shield: 0, light: false, ...armor } as Fighter;
}
