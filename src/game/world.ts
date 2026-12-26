import type { Difficulty, ModeId, TimeOfDay } from '../settings.ts';
import { newBrain, think, type Brain } from './bot.ts';
import { canSee, cellAt, cellCenter, pushOut, raycast, rayCircle, wrapAngle } from './geometry.ts';
import { mapById, TILE, type GameMap, type Point } from './maps.ts';

export const FIGHTER_RADIUS = 20;
export const MAGAZINE = 24;
export const MAX_HP = 100;
export const FLASHLIGHT_REACH = 560;
export const FLASHLIGHT_HALF = 0.46;
export const GLOW_REACH = 135;
export const LAMP_REACH = 250;

const WALK_SPEED = 225;
const BULLET_SPEED = 1500;
const BULLET_DAMAGE = 18;
/** Słabsi przeciwnicy zadają też mniejsze obrażenia, żeby gracz miał czas zareagować. */
const BOT_DAMAGE = { easy: 7, normal: 11, hard: 16 };
const FIRE_EVERY = 0.14;
const RELOAD_TIME = 1.4;
const MUZZLE = 40;
const LASER_REACH = 1500;
const RESPAWN_TIME = 2.5;
const SHIELD_TIME = 1.6;
const MEDKIT_HEAL = 50;
const MEDKIT_RETURN = 15;
const REST_BEFORE_HEALING = 6;
const HEALING_PER_SECOND = 8;

export interface Config {
  map: string;
  time: TimeOfDay;
  mode: ModeId;
  difficulty: Difficulty;
  opponents: number;
}

/** Co postać chce teraz zrobić. Ustawia to gracz albo bot. */
export interface Controls {
  moveX: number;
  moveY: number;
  aim: number;
  fire: boolean;
  reload: boolean;
}

export interface Fighter extends Point {
  id: number;
  name: string;
  /** W Deathmatchu każdy ma swoją drużynę. */
  team: number;
  /** Numer koloru ubrania. */
  look: number;
  human: boolean;
  brain: Brain | null;
  controls: Controls;
  aim: number;
  /** Ostatnie miejsce poza ścianami. Wraca tam, gdy tłok wepchnie ją w róg. */
  safe: Point;
  speed: number;
  /** Przebyta droga, od której zależy ruch nóg. */
  walked: number;
  hp: number;
  alive: boolean;
  respawnIn: number;
  shield: number;
  ammo: number;
  reloading: number;
  cooldown: number;
  light: boolean;
  /** Czas od ostatniego strzału i od ostatniego trafienia. */
  sinceShot: number;
  sinceHurt: number;
  damage: number;
  kills: number;
  deaths: number;
}

export interface Bullet extends Point {
  dx: number;
  dy: number;
  owner: Fighter;
  left: number;
}

export interface Medkit extends Point {
  returnIn: number;
}

export type WorldEvent =
  | { type: 'shot'; by: Fighter; x: number; y: number; dx: number; dy: number }
  | { type: 'reload'; by: Fighter }
  | { type: 'wall'; x: number; y: number; dx: number; dy: number }
  | { type: 'hit'; target: Fighter; by: Fighter; x: number; y: number }
  | { type: 'out'; target: Fighter; by: Fighter }
  | { type: 'spawn'; who: Fighter }
  | { type: 'heal'; who: Fighter }
  | { type: 'wave'; number: number }
  | { type: 'over' };

export interface Laser {
  length: number;
  target: Fighter | null;
}

export interface World {
  map: GameMap;
  config: Config;
  fighters: Fighter[];
  /** Postać gracza przy tym telefonie. */
  player: Fighter | null;
  nextId: number;
  bullets: Bullet[];
  medkits: Medkit[];
  events: WorldEvent[];
  clock: number;
  /** Sekundy do końca. W Przetrwaniu nie ma limitu. */
  timeLeft: number;
  goal: number;
  teamScore: [number, number];
  wave: number;
  nextWaveIn: number;
  lives: number;
  over: boolean;
}

const NAMES = ['Kefir', 'Pestka', 'Bigos', 'Żbik', 'Kluska', 'Turbo', 'Ogórek', 'Rosół', 'Pierog', 'Borsuk', 'Kisiel', 'Wafel'];

/** `humans` to imiona ludzi, a pierwszy z nich gra przy tym telefonie. Bez nich grają same boty, na przykład w tle menu. */
export function createWorld(config: Config, humans: string[] = ['']): World {
  const map = mapById(config.map);
  const world: World = {
    map,
    config,
    fighters: [],
    player: null,
    nextId: 0,
    bullets: [],
    medkits: map.medkits.map((point) => ({ ...point, returnIn: 0 })),
    events: [],
    clock: 0,
    timeLeft: config.mode === 'team' ? 300 : config.mode === 'deathmatch' ? 240 : Infinity,
    goal: config.mode === 'team' ? 25 : 15,
    teamScore: [0, 0],
    wave: 0,
    nextWaveIn: 2.5,
    lives: 3,
    over: false,
  };
  for (const name of humans) addHuman(world, name);
  world.player = world.fighters[0] ?? null;
  if (config.mode === 'deathmatch') {
    for (let i = 0; i < config.opponents; i++) addBot(world, world.nextId, world.nextId);
  } else if (config.mode === 'team') {
    const size = Math.max(config.opponents, humans.length);
    for (let i = humans.length; i < size; i++) addBot(world, 0, 0);
    for (let i = 0; i < size; i++) addBot(world, 1, 1);
  }
  return world;
}

/** Człowiek może dołączyć także w trakcie gry. */
export function addHuman(world: World, name: string): Fighter {
  const own = world.config.mode === 'deathmatch' ? world.nextId : 0;
  return addFighter(world, { id: world.nextId, name, team: own, look: own, human: true });
}

export function botName(id: number): string {
  return NAMES[id % NAMES.length]!;
}

function addBot(world: World, team: number, look: number): Fighter {
  return addFighter(world, { id: world.nextId, name: botName(world.nextId), team, look, human: false });
}

/** Gdy ktoś wyjdzie z gry, jego ludzikiem dalej kieruje bot. */
export function handToBot(world: World, fighter: Fighter): void {
  if (world.config.mode === 'survival') {
    world.fighters = world.fighters.filter((other) => other !== fighter);
    return;
  }
  fighter.human = false;
  fighter.brain = newBrain();
  fighter.damage = BOT_DAMAGE[world.config.difficulty];
}

type Identity = Pick<Fighter, 'id' | 'name' | 'team' | 'look' | 'human'>;

function addFighter(world: World, identity: Identity): Fighter {
  const fighter = createFighter(world, identity);
  world.nextId++;
  world.fighters.push(fighter);
  spawn(world, fighter);
  return fighter;
}

export function createFighter(world: World, identity: Identity): Fighter {
  return {
    ...identity,
    brain: identity.human ? null : newBrain(),
    controls: { moveX: 0, moveY: 0, aim: 0, fire: false, reload: false },
    x: 0,
    y: 0,
    aim: 0,
    safe: { x: 0, y: 0 },
    speed: 0,
    walked: 0,
    hp: MAX_HP,
    alive: true,
    respawnIn: 0,
    shield: 0,
    ammo: MAGAZINE,
    reloading: 0,
    cooldown: 0,
    light: world.config.time === 'night',
    sinceShot: 99,
    sinceHurt: 99,
    damage: identity.human ? BULLET_DAMAGE : BOT_DAMAGE[world.config.difficulty],
    kills: 0,
    deaths: 0,
  };
}

function spawn(world: World, fighter: Fighter): void {
  const { map, config } = world;
  const enemies = world.fighters.filter((other) => other !== fighter && other.alive && other.team !== fighter.team);
  let best = map.open[0]!;
  let bestScore = -Infinity;
  for (let i = 0; i < 40; i++) {
    const cell = map.open[Math.floor(Math.random() * map.open.length)]!;
    const spot = cellCenter(map, cell);
    let score = Math.random() * 60;
    for (const enemy of enemies) {
      const distance = Math.hypot(enemy.x - spot.x, enemy.y - spot.y);
      score += Math.min(0, distance - 700);
      if (distance < 900 && canSee(map, enemy, spot)) score -= 500;
    }
    if (config.mode === 'team') {
      const side = fighter.team === 0 ? spot.x / map.width : 1 - spot.x / map.width;
      score -= Math.max(0, side - 0.22) * 4000;
    }
    if (world.fighters.some((other) => other !== fighter && other.alive && Math.hypot(other.x - spot.x, other.y - spot.y) < TILE)) score -= 900;
    if (score > bestScore) {
      best = cell;
      bestScore = score;
    }
  }
  const { x, y } = cellCenter(map, best);
  fighter.safe = { x, y };
  const aim = Math.atan2(map.height / 2 - y, map.width / 2 - x);
  Object.assign(fighter, { x, y, aim, hp: MAX_HP, alive: true, ammo: MAGAZINE, reloading: 0, cooldown: 0, sinceHurt: 99, sinceShot: 99 });
  fighter.shield = fighter.human || config.mode !== 'survival' ? SHIELD_TIME : 0;
  fighter.controls.aim = aim;
  if (fighter.brain) fighter.brain = newBrain();
  world.events.push({ type: 'spawn', who: fighter });
}

export function areEnemies(a: Fighter, b: Fighter): boolean {
  return a.team !== b.team;
}

/** Gdzie kończy się czerwony laser: na ścianie albo na pierwszej postaci po drodze. */
export function laserOf(world: World, fighter: Fighter): Laser {
  const dx = Math.cos(fighter.aim);
  const dy = Math.sin(fighter.aim);
  let length = raycast(world.map, fighter.x, fighter.y, dx, dy, LASER_REACH);
  let target: Fighter | null = null;
  for (const other of world.fighters) {
    if (other === fighter || !other.alive) continue;
    const distance = rayCircle(fighter.x, fighter.y, dx, dy, other.x, other.y, FIGHTER_RADIUS);
    if (distance < length) {
      length = distance;
      target = other;
    }
  }
  return { length, target };
}

/** Czy `viewer` widzi teraz tę postać. W nocy musi ją jeszcze coś oświetlać. */
export function isVisible(world: World, viewer: Fighter, other: Fighter): boolean {
  if (!canSee(world.map, viewer, other)) return false;
  if (world.config.time === 'day') return true;
  const dx = other.x - viewer.x;
  const dy = other.y - viewer.y;
  const distance = Math.hypot(dx, dy);
  if (distance < GLOW_REACH || other.light || other.sinceShot < 0.25) return true;
  if (viewer.light && distance < FLASHLIGHT_REACH * 0.9 && Math.abs(wrapAngle(Math.atan2(dy, dx) - viewer.aim)) < FLASHLIGHT_HALF) return true;
  return world.map.lamps.some((lamp) => Math.hypot(lamp.x - other.x, lamp.y - other.y) < LAMP_REACH * 0.8 && canSee(world.map, lamp, other));
}

export function update(world: World, dt: number): void {
  if (world.over) return;
  world.clock += dt;
  world.timeLeft -= dt;

  for (const fighter of world.fighters) {
    if (!fighter.alive) {
      fighter.respawnIn -= dt;
      if (fighter.respawnIn <= 0) spawn(world, fighter);
      continue;
    }
    if (fighter.brain) think(world, fighter, fighter.brain, dt);
    moveFighter(fighter, dt);
    useGun(world, fighter, dt);
  }
  separate(world);
  moveBullets(world, dt);
  updateMedkits(world, dt);
  if (world.config.mode === 'survival') updateWaves(world, dt);
  else if (world.timeLeft <= 0 || bestScore(world) >= world.goal) finish(world);
}

function bestScore(world: World): number {
  return world.config.mode === 'team' ? Math.max(...world.teamScore) : Math.max(...world.fighters.map((fighter) => fighter.kills));
}

function finish(world: World): void {
  world.over = true;
  world.events.push({ type: 'over' });
}

export function moveFighter(fighter: Fighter, dt: number): void {
  const { controls } = fighter;
  const push = Math.hypot(controls.moveX, controls.moveY);
  const scale = push > 1 ? 1 / push : 1;
  fighter.speed = Math.min(1, push) * WALK_SPEED;
  fighter.x += controls.moveX * scale * WALK_SPEED * dt;
  fighter.y += controls.moveY * scale * WALK_SPEED * dt;
  fighter.walked += fighter.speed * dt;
  fighter.aim = wrapAngle(controls.aim);
  fighter.shield = Math.max(0, fighter.shield - dt);
  fighter.sinceShot += dt;
  fighter.sinceHurt += dt;
  if (fighter.sinceHurt > REST_BEFORE_HEALING) fighter.hp = Math.min(MAX_HP, fighter.hp + HEALING_PER_SECOND * dt);
}

function useGun(world: World, fighter: Fighter, dt: number): void {
  const { controls } = fighter;
  fighter.cooldown -= dt;
  if (fighter.reloading > 0) {
    fighter.reloading -= dt;
    if (fighter.reloading > 0) return;
    fighter.ammo = MAGAZINE;
  }
  if (fighter.ammo === 0 || (controls.reload && fighter.ammo < MAGAZINE)) {
    fighter.reloading = RELOAD_TIME;
    controls.reload = false;
    world.events.push({ type: 'reload', by: fighter });
    return;
  }
  controls.reload = false;
  if (!controls.fire || fighter.cooldown > 0) return;
  fighter.cooldown = FIRE_EVERY;
  fighter.ammo--;
  fighter.sinceShot = 0;
  fighter.shield = 0;
  const angle = fighter.aim + (Math.random() - 0.5) * 0.035;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  world.bullets.push({ x: fighter.x, y: fighter.y, dx, dy, owner: fighter, left: LASER_REACH });
  world.events.push({ type: 'shot', by: fighter, x: fighter.x + dx * MUZZLE, y: fighter.y + dy * MUZZLE, dx, dy });
}

/** Postacie nie wchodzą na siebie ani w ściany. */
function separate(world: World): void {
  const alive = world.fighters.filter((fighter) => fighter.alive);
  alive.forEach((a, i) => {
    for (const b of alive.slice(i + 1)) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 1;
      const overlap = FIGHTER_RADIUS * 2 - distance;
      if (overlap <= 0) continue;
      a.x -= (dx / distance) * (overlap / 2);
      a.y -= (dy / distance) * (overlap / 2);
      b.x += (dx / distance) * (overlap / 2);
      b.y += (dy / distance) * (overlap / 2);
    }
  });
  for (const fighter of alive) settle(world, fighter);
}

/** Wyprowadza postać ze ściany. */
export function settle(world: World, fighter: Fighter): void {
  pushOut(world.map, fighter, FIGHTER_RADIUS);
  pushOut(world.map, fighter, FIGHTER_RADIUS);
  if (world.map.solid[cellAt(world.map, fighter.x, fighter.y)]) Object.assign(fighter, fighter.safe);
  else fighter.safe = { x: fighter.x, y: fighter.y };
}

function moveBullets(world: World, dt: number): void {
  for (const { bullet, target } of flyBullets(world, dt)) hit(world, bullet, target);
}

/** Przesuwa pociski i zwraca te, które kogoś trafiły. */
export function flyBullets(world: World, dt: number): { bullet: Bullet; target: Fighter }[] {
  const hits: { bullet: Bullet; target: Fighter }[] = [];
  world.bullets = world.bullets.filter((bullet) => {
    const step = Math.min(BULLET_SPEED * dt, bullet.left);
    const wall = raycast(world.map, bullet.x, bullet.y, bullet.dx, bullet.dy, step);
    let reach = wall;
    let target: Fighter | null = null;
    for (const other of world.fighters) {
      // Pociski przelatują przez kolegów z drużyny.
      if (!other.alive || !areEnemies(bullet.owner, other)) continue;
      const distance = rayCircle(bullet.x, bullet.y, bullet.dx, bullet.dy, other.x, other.y, FIGHTER_RADIUS);
      if (distance < reach) {
        reach = distance;
        target = other;
      }
    }
    bullet.x += bullet.dx * reach;
    bullet.y += bullet.dy * reach;
    bullet.left -= step;
    if (target) {
      hits.push({ bullet, target });
      return false;
    }
    if (wall < step) {
      world.events.push({ type: 'wall', x: bullet.x, y: bullet.y, dx: bullet.dx, dy: bullet.dy });
      return false;
    }
    return bullet.left > 0;
  });
  return hits;
}

function hit(world: World, bullet: Bullet, target: Fighter): void {
  const by = bullet.owner;
  world.events.push({ type: 'hit', target, by, x: bullet.x, y: bullet.y });
  // Dwa pociski mogą trafić w tej samej chwili, a liczy się tylko pierwszy, który wystarczył.
  if (target.shield > 0 || !target.alive) return;
  target.hp -= by.damage;
  target.sinceHurt = 0;
  if (target.brain) {
    target.brain.alertX = by.x;
    target.brain.alertY = by.y;
    target.brain.alertFor = 4;
  }
  if (target.hp > 0) return;
  target.alive = false;
  target.deaths++;
  target.respawnIn = RESPAWN_TIME;
  by.kills++;
  if (world.config.mode === 'team') world.teamScore[by.team as 0 | 1]++;
  world.events.push({ type: 'out', target, by });
  if (world.config.mode === 'survival' && target.human) {
    world.lives--;
    if (world.lives <= 0 && !world.over) finish(world);
  }
}

function updateMedkits(world: World, dt: number): void {
  for (const medkit of world.medkits) {
    medkit.returnIn -= dt;
    if (medkit.returnIn > 0) continue;
    for (const fighter of world.fighters) {
      if (!fighter.alive || fighter.hp >= MAX_HP || Math.hypot(fighter.x - medkit.x, fighter.y - medkit.y) > 38) continue;
      fighter.hp = Math.min(MAX_HP, fighter.hp + MEDKIT_HEAL);
      medkit.returnIn = MEDKIT_RETURN;
      world.events.push({ type: 'heal', who: fighter });
      break;
    }
  }
}

function updateWaves(world: World, dt: number): void {
  // Pokonani przeciwnicy z fali już nie wracają.
  world.fighters = world.fighters.filter((fighter) => fighter.human || fighter.alive);
  if (world.fighters.some((fighter) => fighter.team === 1)) return;
  world.nextWaveIn -= dt;
  if (world.nextWaveIn > 0) return;
  world.wave++;
  world.nextWaveIn = 4;
  const humans = world.fighters.length;
  const count = Math.min(14, Math.max(1, world.config.opponents) + world.wave - 1 + (humans - 1));
  for (let i = 0; i < count; i++) {
    const fighter = addBot(world, 1, 1 + ((world.wave - 1) % 5));
    fighter.hp = Math.min(MAX_HP, 45 + world.wave * 5);
  }
  world.events.push({ type: 'wave', number: world.wave });
}
