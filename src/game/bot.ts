import { canWalk, cellAt, cellCenter, findPath, wrapAngle } from './geometry.ts';
import type { Point } from './maps.ts';
import { areEnemies, FIGHTER_RADIUS, GRENADES, isVisible, type Fighter, type World } from './world.ts';

const SKILL = {
  /** Czas reakcji (s), błąd celowania (rad), prędkość obrotu (rad/s), strzały w serii, przerwa między seriami (s) i co ile rzuca granat (s). */
  easy: { reaction: 0.75, error: 0.2, turn: 4, burst: 3, pause: 0.9, toss: 22 },
  normal: { reaction: 0.45, error: 0.11, turn: 6.5, burst: 5, pause: 0.55, toss: 13 },
  hard: { reaction: 0.22, error: 0.055, turn: 10, burst: 8, pause: 0.3, toss: 8 },
};

const SIGHT = 900;
const HEARING = 650;

export interface Brain {
  target: Fighter | null;
  lookIn: number;
  /** Od kiedy widzi obecny cel. */
  seen: number;
  /** Miejsce, które chce sprawdzić, bo coś tam widział, słyszał albo stamtąd oberwał. */
  alertX: number;
  alertY: number;
  alertFor: number;
  goal: number;
  path: number[];
  pathIn: number;
  error: number;
  errorIn: number;
  strafe: number;
  strafeIn: number;
  shots: number;
  pause: number;
  tossIn: number;
  stuck: number;
  lastX: number;
  lastY: number;
}

export function newBrain(): Brain {
  return {
    target: null,
    lookIn: Math.random() * 0.15,
    seen: 0,
    alertX: 0,
    alertY: 0,
    alertFor: 0,
    goal: -1,
    path: [],
    pathIn: 0,
    error: 0,
    errorIn: 0,
    strafe: 1,
    strafeIn: 0,
    shots: 0,
    pause: 0,
    tossIn: 4 + Math.random() * 12,
    stuck: 0,
    lastX: 0,
    lastY: 0,
  };
}

export function think(world: World, bot: Fighter, brain: Brain, dt: number): void {
  const skill = SKILL[world.config.difficulty];
  const { controls } = bot;
  controls.moveX = controls.moveY = 0;
  controls.fire = false;

  brain.lookIn -= dt;
  if (brain.lookIn <= 0) {
    brain.lookIn = 0.12;
    lookAround(world, bot, brain);
  }
  brain.alertFor -= dt;
  brain.tossIn -= dt;
  if (bot.blind > 0) {
    // Oślepiony kręci się w miejscu i strzela na oślep.
    brain.target = null;
    controls.aim = bot.aim + Math.sin(world.clock * 7 + bot.id) * 6 * dt;
    controls.moveX = Math.cos(world.clock * 3 + bot.id) * 0.5;
    controls.moveY = Math.sin(world.clock * 4 + bot.id) * 0.5;
    controls.fire = Math.random() < 0.25;
    return;
  }

  const { target } = brain;
  if (target?.alive) {
    brain.seen += dt;
    brain.alertX = target.x;
    brain.alertY = target.y;
    brain.alertFor = 5;
    fight(bot, brain, target, skill, dt);
    return;
  }

  brain.seen = 0;
  if (bot.ammo < bot.gun.magazine / 2) controls.reload = true;
  walk(world, bot, brain, dt);
}

function lookAround(world: World, bot: Fighter, brain: Brain): void {
  let nearest: Fighter | null = null;
  let nearestDistance = SIGHT;
  for (const other of world.fighters) {
    if (!other.alive || !areEnemies(bot, other)) continue;
    const dx = other.x - bot.x;
    const dy = other.y - bot.y;
    const distance = Math.hypot(dx, dy);
    const inFront = Math.abs(wrapAngle(Math.atan2(dy, dx) - bot.aim)) < 1.2;
    if (distance < nearestDistance && (inFront || distance < 110 || other === brain.target) && isVisible(world, bot, other)) {
      nearest = other;
      nearestDistance = distance;
    } else if (other.sinceShot < 0.15 && distance < (other.gun.quiet ? HEARING / 3 : HEARING) && brain.alertFor <= 0) {
      brain.alertX = other.x;
      brain.alertY = other.y;
      brain.alertFor = 4;
    }
  }
  if (nearest !== brain.target) {
    brain.target = nearest;
    brain.seen = 0;
    brain.pathIn = 0;
  }
}

function fight(bot: Fighter, brain: Brain, target: Fighter, skill: (typeof SKILL)['easy'], dt: number): void {
  const { controls } = bot;
  const dx = target.x - bot.x;
  const dy = target.y - bot.y;
  const distance = Math.hypot(dx, dy) || 1;

  brain.errorIn -= dt;
  if (brain.errorIn <= 0) {
    brain.errorIn = 0.25 + Math.random() * 0.4;
    brain.error = (Math.random() + Math.random() - 1) * skill.error;
  }
  const wanted = Math.atan2(dy, dx) + brain.error;
  controls.aim = turn(bot.aim, wanted, skill.turn * dt);

  brain.pause -= dt;
  if (brain.seen > skill.reaction && brain.pause <= 0 && distance < bot.gun.range && Math.abs(wrapAngle(wanted - controls.aim)) < 0.08) {
    controls.fire = true;
    if (bot.sinceShot === 0 || bot.cooldown <= 0) brain.shots++;
    // Z wolnej broni nie strzela seriami.
    if (brain.shots > (bot.gun.every > 0.3 ? 1 : skill.burst)) {
      brain.shots = 0;
      brain.pause = skill.pause * (0.6 + Math.random() * 0.8);
    }
  }

  if (brain.tossIn <= 0 && brain.seen > 0.6 && distance > 190 && distance < 410) {
    brain.tossIn = skill.toss * (0.6 + Math.random() * 0.8);
    controls.toss = { kind: GRENADES[Math.floor(Math.random() * GRENADES.length)]!, aim: Math.atan2(dy, dx) + brain.error, reach: distance };
  }

  brain.strafeIn -= dt;
  if (brain.strafeIn <= 0) {
    brain.strafeIn = 0.5 + Math.random() * 0.9;
    brain.strafe = Math.random() < 0.25 ? 0 : Math.random() < 0.5 ? -1 : 1;
  }
  const far = Math.min(380, bot.gun.range * 0.55);
  const forward = distance > far ? 0.8 : distance < far * 0.45 ? -0.8 : 0;
  controls.moveX = (dx * forward - dy * brain.strafe * 0.7) / distance;
  controls.moveY = (dy * forward + dx * brain.strafe * 0.7) / distance;
}

function walk(world: World, bot: Fighter, brain: Brain, dt: number): void {
  const { map } = world;
  const here = cellAt(map, bot.x, bot.y);

  // Gdy długo stoi w miejscu, szuka nowej drogi.
  if (Math.hypot(bot.x - brain.lastX, bot.y - brain.lastY) > 25) {
    brain.lastX = bot.x;
    brain.lastY = bot.y;
    brain.stuck = 0;
  } else {
    brain.stuck += dt;
  }

  brain.pathIn -= dt;
  if (brain.pathIn <= 0 || brain.path.length === 0 || brain.stuck > 1) {
    if (brain.stuck > 1) {
      brain.stuck = 0;
      brain.alertFor = 0;
      brain.goal = -1;
    }
    brain.goal = chooseGoal(world, bot, brain, here);
    brain.path = findPath(map, here, brain.goal);
    brain.pathIn = 1.5;
  }

  // Idzie prosto do najdalszego punktu drogi, do którego nic nie zasłania.
  while (brain.path.length > 0 && brain.path[0] === here) brain.path.shift();
  let next: Point | null = null;
  for (const cell of brain.path.slice(0, 7)) {
    const point = cellCenter(map, cell);
    if (next && !canWalk(map, bot, point, FIGHTER_RADIUS)) break;
    next = point;
  }
  if (!next) return;
  const passed = brain.path.findIndex((cell) => cell === here);
  if (passed >= 0) brain.path.splice(0, passed + 1);

  const angle = Math.atan2(next.y - bot.y, next.x - bot.x);
  const pace = brain.alertFor > 0 ? 0.95 : 0.75;
  bot.controls.moveX = Math.cos(angle) * pace;
  bot.controls.moveY = Math.sin(angle) * pace;
  // Rozgląda się na boki, więc światło latarki chodzi po ścianach.
  const wanted = angle + Math.sin(world.clock * 1.6 + bot.id * 2) * 0.45;
  bot.controls.aim = turn(bot.aim, wanted, 5 * dt);
}

function chooseGoal(world: World, bot: Fighter, brain: Brain, here: number): number {
  const { map } = world;
  if (bot.hp < 45) {
    const medkit = world.medkits
      .filter((item) => item.returnIn <= 0)
      .sort((a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y))[0];
    if (medkit) return cellAt(map, medkit.x, medkit.y);
  }
  if (brain.alertFor > 0) {
    const cell = cellAt(map, brain.alertX, brain.alertY);
    if (cell !== here) return cell;
    brain.alertFor = 0;
  }
  // W Przetrwaniu fala zawsze idzie na najbliższego gracza.
  if (world.config.mode === 'survival') {
    const prey = world.fighters
      .filter((other) => other.human && other.alive)
      .sort((a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y))[0];
    if (prey) return cellAt(map, prey.x, prey.y);
  }
  if (brain.goal >= 0 && brain.goal !== here && brain.path.length > 0) return brain.goal;
  // Co drugi raz idzie tam, gdzie ktoś jest, żeby gra nie stała w miejscu.
  const enemies = world.fighters.filter((other) => other.alive && areEnemies(bot, other));
  const enemy = enemies[Math.floor(Math.random() * enemies.length)];
  if (enemy && Math.random() < 0.5) return cellAt(map, enemy.x, enemy.y);
  return map.open[Math.floor(Math.random() * map.open.length)]!;
}

function turn(from: number, to: number, most: number): number {
  const difference = wrapAngle(to - from);
  return from + Math.max(-most, Math.min(most, difference));
}
