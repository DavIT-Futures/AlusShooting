import type { Difficulty, ModeId, RoundLength, TimeOfDay } from '../settings.ts';
import { newBrain, think, type Brain } from './bot.ts';
import { breakCell, canSee, cellAt, cellCenter, distanceToSegment, pushOut, raycast, rayCircle, wrapAngle } from './geometry.ts';
import { ARMOR, HELMET, MEDKIT_HEAL as OWN_MEDKIT_HEAL, VEST } from './gear.ts';
import { gunCode, gunOf, type Gun, type GunId } from './guns.ts';
import { copyMap, mapById, TILE, type Block, type GameMap, type Point } from './maps.ts';

export const FIGHTER_RADIUS = 20;
export const MAX_HP = 100;
export const FLASHLIGHT_REACH = 560;
export const FLASHLIGHT_HALF = 0.46;
export const GLOW_REACH = 135;
export const LAMP_REACH = 250;

const WALK_SPEED = 225;
const BULLET_SPEED = 1500;
/** Słabsi przeciwnicy zadają też mniejsze obrażenia, żeby gracz miał czas zareagować. */
const BOT_POWER = { easy: 0.35, normal: 0.55, hard: 0.8 };
const BOT_GUNS: Record<Difficulty, GunId[]> = {
  easy: ['pistol', 'pistol', 'beretta', 'colt', 'revolver', 'burst', 'uzi'],
  normal: ['pistol', 'beretta', 'revolver', 'burst', 'uzi', 'smg', 'sawed', 'shotgun', 'famas', 'rifle'],
  hard: ['revolver', 'magnum', 'mp7', 'p90', 'spas', 'benelli', 'auto', 'ar', 'rifle', 'grot', 'scar', 'kar', 'marksman', 'sniper', 'heavy', 'm249'],
};
/** Ile obrażeń wytrzyma ściana i skrzynia. Karabin potrzebuje na ścianę półtora magazynka. */
const STRENGTH: Partial<Record<Block, number>> = { wall: 900, crate: 420 };
/** Jak długo trwa mecz: do ilu trafionych, ile sekund i ile żyć w Przetrwaniu. */
export const ROUNDS = {
  short: { goal: 15, time: 240, teamGoal: 25, teamTime: 300, lives: 3 },
  normal: { goal: 30, time: 480, teamGoal: 50, teamTime: 600, lives: 5 },
  long: { goal: 50, time: 900, teamGoal: 80, teamTime: 1080, lives: 8 },
};
/** Pocisk, który przejdzie tak blisko środka ludzika, trafia w głowę. */
const HEAD_RADIUS = 6;
const COOLING = 2;
/** Jaka część przegrzania stygnie w ciągu sekundy i do ilu musi ostygnąć przegrzana broń, żeby znowu strzelać. */
const BARREL_COOLING = 0.3;
const COOL_ENOUGH = 0.35;
const LASER_REACH = 1500;
const RESPAWN_TIME = 2.5;
const SHIELD_TIME = 1.6;
const MEDKIT_HEAL = 50;
const MEDKIT_RETURN = 15;
const REST_BEFORE_HEALING = 6;
const HEALING_PER_SECOND = 8;

export const GRENADES = ['frag', 'smoke', 'flash'] as const;
export type GrenadeKind = (typeof GRENADES)[number];
export const GRENADES_PER_LIFE = 2;
export const MOST_REACH = 430;
export const BLAST_REACH = 170;
const BLAST_DAMAGE = 115;
/** Tak blisko wybuchu ściana, skrzynia albo mebel się rozwala. */
const BREAK_REACH = 75;
/** Trochę dalej ściany tylko pękają. */
const CRACK_REACH = 120;
const CRACK_POWER = 380;
const FLASH_REACH = 430;
export const SMOKE_REACH = 130;
export const SMOKE_TIME = 9;
const FUSE = { frag: 1.4, smoke: 0.95, flash: 1.05 };
const GRAVITY = 900;

export interface Grenade extends Point {
  id: number;
  kind: GrenadeKind;
  /** Wysokość nad ziemią. */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  owner: Fighter | null;
}

export interface Smoke extends Point {
  left: number;
}

export interface Toss {
  kind: GrenadeKind;
  aim: number;
  reach: number;
}

export interface Config {
  map: string;
  time: TimeOfDay;
  mode: ModeId;
  difficulty: Difficulty;
  opponents: number;
  length: RoundLength;
}

/** Co postać chce teraz zrobić. Ustawia to gracz albo bot. */
export interface Controls {
  moveX: number;
  moveY: number;
  aim: number;
  fire: boolean;
  /** Czekające pojedyncze strzały, po jednym za każde naciśnięcie przycisku. */
  pulls: number;
  toss: Toss | null;
  reload: boolean;
  /** Użycie apteczki z ekwipunku. */
  heal: boolean;
}

export interface Fighter extends Point {
  id: number;
  name: string;
  /** W Deathmatchu każdy ma swoją drużynę. */
  team: number;
  /** Numer koloru ubrania. */
  look: number;
  /** Kupiony wygląd: numer ze `styleCode`. */
  style: number;
  /** Czy koszulka musi pokazywać kolor drużyny. */
  uniform: boolean;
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
  /** Rozgrzanie broni od 0 do 1. */
  heat: number;
  /** Temperatura lufy od 0 do 1. Przy 1 broń się przegrzewa i milknie, aż ostygnie. */
  warm: number;
  overheated: boolean;
  /** Ile sekund jeszcze nic nie widzi po granacie oślepiającym. */
  blind: number;
  /** Ile zostało granatów, w kolejności z `GRENADES`. */
  grenades: number[];
  /** Ile strzałów i rzutów zgłosił już drugi telefon. -1, dopóki nic nie przysłał. */
  remotePulls: number;
  remoteTosses: number;
  remoteHeals: number;
  /** Numer ostatnich ruchów z drugiego telefonu i chwila, w której doszły. */
  remoteStep: number;
  remoteAt: number;
  /** Czas od ostatniego strzału i od ostatniego trafienia. */
  sinceShot: number;
  sinceHurt: number;
  gun: Gun;
  /** Numer broni, którą weźmie po powrocie do gry. */
  nextGun: number;
  /** Co nosi: suma `HELMET` i `VEST`. Obok, ile jeszcze wytrzymają. */
  gear: number;
  helmet: number;
  vest: number;
  /** Jaką część siły broni ma ten zawodnik. */
  power: number;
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
  /** `power` to siła, z jaką kula uderzyła w pole `cell`. */
  | { type: 'wall'; x: number; y: number; dx: number; dy: number; cell: number; power: number }
  | { type: 'hit'; target: Fighter; by: Fighter; x: number; y: number; head: number; armor: number }
  | { type: 'out'; target: Fighter; by: Fighter; head: number }
  | { type: 'toss'; by: Fighter }
  /** `kind` to numer z `GRENADES`. */
  | { type: 'blast'; kind: number; x: number; y: number }
  | { type: 'crumble'; cell: number; block: Block }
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
  grenades: Grenade[];
  smokes: Smoke[];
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
  const round = ROUNDS[config.length] ?? ROUNDS.normal;
  const map = copyMap(mapById(config.map));
  const world: World = {
    map,
    config,
    fighters: [],
    player: null,
    nextId: 0,
    bullets: [],
    medkits: map.medkits.map((point) => ({ ...point, returnIn: 0 })),
    grenades: [],
    smokes: [],
    events: [],
    clock: 0,
    timeLeft: config.mode === 'team' ? round.teamTime : config.mode === 'deathmatch' ? round.time : Infinity,
    goal: config.mode === 'team' ? round.teamGoal : round.goal,
    teamScore: [0, 0],
    wave: 0,
    nextWaveIn: 2.5,
    lives: round.lives,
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
  fighter.power = BOT_POWER[world.config.difficulty];
}

type Identity = Pick<Fighter, 'id' | 'name' | 'team' | 'look' | 'human'>;

function addFighter(world: World, identity: Identity): Fighter {
  const fighter = createFighter(world, identity);
  world.nextId++;
  world.fighters.push(fighter);
  spawn(world, fighter);
  return fighter;
}

/** Zmienia broń. Kto już strzelał, dostanie ją dopiero po powrocie do gry. */
export function equip(fighter: Fighter, code: number): void {
  if (fighter.nextGun === code) return;
  fighter.nextGun = code;
  if (fighter.sinceShot < 99) return;
  fighter.gun = gunOf(code);
  fighter.ammo = fighter.gun.magazine;
}

/** Zakłada hełm i kamizelkę. W środku walki trzeba na nie poczekać do powrotu do gry. */
export function wear(fighter: Fighter, gear: number): void {
  if (fighter.gear === gear) return;
  fighter.gear = gear;
  if (fighter.sinceShot >= 99) mendArmor(fighter);
}

function mendArmor(fighter: Fighter): void {
  fighter.helmet = fighter.gear & HELMET ? ARMOR.helmet.points : 0;
  fighter.vest = fighter.gear & VEST ? ARMOR.vest.points : 0;
}

function randomGun(world: World): Gun {
  const choice = BOT_GUNS[world.config.difficulty];
  return gunOf(gunCode(choice[Math.floor(Math.random() * choice.length)]!));
}

export function createFighter(world: World, identity: Identity): Fighter {
  const gun = identity.human ? gunOf(0) : randomGun(world);
  return {
    ...identity,
    style: 0,
    uniform: world.config.mode === 'team',
    brain: identity.human ? null : newBrain(),
    controls: { moveX: 0, moveY: 0, aim: 0, fire: false, pulls: 0, toss: null, reload: false, heal: false },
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
    ammo: gun.magazine,
    reloading: 0,
    cooldown: 0,
    light: world.config.time === 'night',
    heat: 0,
    warm: 0,
    overheated: false,
    blind: 0,
    grenades: GRENADES.map(() => GRENADES_PER_LIFE),
    remotePulls: -1,
    remoteTosses: -1,
    remoteHeals: -1,
    remoteStep: 0,
    remoteAt: 0,
    sinceShot: 99,
    sinceHurt: 99,
    gun,
    nextGun: gun.code,
    gear: 0,
    helmet: 0,
    vest: 0,
    power: identity.human ? 1 : BOT_POWER[world.config.difficulty],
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
  fighter.gun = fighter.human ? gunOf(fighter.nextGun) : randomGun(world);
  Object.assign(fighter, { x, y, aim, hp: MAX_HP, alive: true, ammo: fighter.gun.magazine, reloading: 0, cooldown: 0, sinceHurt: 99, sinceShot: 99, heat: 0, warm: 0, overheated: false, blind: 0 });
  fighter.grenades = GRENADES.map(() => GRENADES_PER_LIFE);
  mendArmor(fighter);
  Object.assign(fighter.controls, { fire: false, pulls: 0, toss: null, heal: false });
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
  if (viewer.brain && viewer.blind > 0) return false;
  if (!canSee(world.map, viewer, other) || isSmoky(world, viewer, other)) return false;
  if (world.config.time === 'day') return true;
  const dx = other.x - viewer.x;
  const dy = other.y - viewer.y;
  const distance = Math.hypot(dx, dy);
  if (distance < GLOW_REACH || other.light || (other.sinceShot < 0.25 && !other.gun.quiet)) return true;
  if (viewer.light && distance < FLASHLIGHT_REACH * 0.9 && Math.abs(wrapAngle(Math.atan2(dy, dx) - viewer.aim)) < FLASHLIGHT_HALF) return true;
  return world.map.lamps.some((lamp) => Math.hypot(lamp.x - other.x, lamp.y - other.y) < LAMP_REACH * 0.8 && canSee(world.map, lamp, other));
}

export function smokeRadius(smoke: Smoke): number {
  const age = SMOKE_TIME - smoke.left;
  return SMOKE_REACH * Math.min(1, 0.25 + age * 1.1) * Math.min(1, smoke.left);
}

/** Czy między postaciami jest dym. Z bardzo bliska i tak się widzą. */
function isSmoky(world: World, a: Point, b: Point): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) < 70) return false;
  return world.smokes.some((smoke) => distanceToSegment(smoke, a, b) < smokeRadius(smoke) * 0.8);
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
    throwGrenade(world, fighter);
    useMedkit(world, fighter);
  }
  separate(world);
  moveBullets(world, dt);
  moveGrenades(world, dt);
  world.smokes = world.smokes.filter((smoke) => (smoke.left -= dt) > 0);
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
  const pace = WALK_SPEED * fighter.gun.pace;
  fighter.speed = Math.min(1, push) * pace;
  fighter.x += controls.moveX * scale * pace * dt;
  fighter.y += controls.moveY * scale * pace * dt;
  fighter.walked += fighter.speed * dt;
  fighter.aim = wrapAngle(controls.aim);
  fighter.shield = Math.max(0, fighter.shield - dt);
  fighter.sinceShot += dt;
  fighter.sinceHurt += dt;
  fighter.heat = Math.max(0, fighter.heat - COOLING * dt);
  fighter.warm = Math.max(0, fighter.warm - BARREL_COOLING * dt);
  if (fighter.warm <= COOL_ENOUGH) fighter.overheated = false;
  fighter.blind = Math.max(0, fighter.blind - dt);
  if (fighter.sinceHurt > REST_BEFORE_HEALING) fighter.hp = Math.min(MAX_HP, fighter.hp + HEALING_PER_SECOND * dt);
}

function useGun(world: World, fighter: Fighter, dt: number): void {
  const { controls, gun } = fighter;
  fighter.cooldown -= dt;
  if (fighter.reloading > 0) {
    fighter.reloading -= dt;
    controls.pulls = 0;
    if (fighter.reloading > 0) return;
    fighter.ammo = gun.magazine;
  }
  if (fighter.ammo === 0 || (controls.reload && fighter.ammo < gun.magazine)) {
    fighter.reloading = gun.reload;
    controls.reload = false;
    world.events.push({ type: 'reload', by: fighter });
    return;
  }
  controls.reload = false;
  shoot(world, fighter);
}

/** Oddaje strzał, jeśli ktoś trzyma spust albo nacisnął przycisk, a broń jest gotowa. */
export function shoot(world: World, fighter: Fighter): void {
  const { controls, gun } = fighter;
  if (fighter.overheated) controls.pulls = 0;
  if (fighter.overheated || !(controls.fire || controls.pulls > 0) || fighter.cooldown > 0) return;
  if (!controls.fire) controls.pulls--;
  // Reszta z poprzedniej klatki sprawia, że seria idzie równo niezależnie od liczby klatek.
  fighter.cooldown = gun.every + Math.max(-0.03, fighter.cooldown);
  fighter.ammo--;
  fighter.sinceShot = 0;
  fighter.shield = 0;
  const angle = fighter.aim + (Math.random() + Math.random() - 1) * (gun.pellets > 1 ? 0 : gun.spread + gun.bloom * fighter.heat);
  fighter.heat = Math.min(1, fighter.heat + gun.kick);
  // Przy ciągłym ogniu lufa dochodzi do 1 po `gun.overheat` sekundach, mimo że cały czas też stygnie.
  fighter.warm = Math.min(1, fighter.warm + gun.every * (1 / gun.overheat + BARREL_COOLING));
  if (fighter.warm >= 1) fighter.overheated = true;
  fireBullets(world, fighter, fighter.x, fighter.y, angle);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  world.events.push({ type: 'shot', by: fighter, x: fighter.x + dx * gun.tip, y: fighter.y + dy * gun.tip, dx, dy });
}

/** Strzelba wyrzuca kilka pocisków naraz, każdy trochę w inną stronę. */
export function fireBullets(world: World, owner: Fighter, x: number, y: number, aim: number): void {
  const { pellets, spread, range } = owner.gun;
  for (let i = 0; i < pellets; i++) {
    const angle = pellets === 1 ? aim : aim + ((i + Math.random()) / pellets - 0.5) * 2 * spread;
    world.bullets.push({ x, y, dx: Math.cos(angle), dy: Math.sin(angle), owner, left: range });
  }
}

function useMedkit(world: World, fighter: Fighter): void {
  if (!fighter.controls.heal) return;
  fighter.controls.heal = false;
  fighter.hp = Math.min(MAX_HP, fighter.hp + OWN_MEDKIT_HEAL);
  world.events.push({ type: 'heal', who: fighter });
}

function throwGrenade(world: World, fighter: Fighter): void {
  const { toss } = fighter.controls;
  fighter.controls.toss = null;
  if (!toss) return;
  const index = GRENADES.indexOf(toss.kind);
  if (!fighter.grenades[index]) return;
  fighter.grenades[index]!--;
  const reach = Math.max(60, Math.min(MOST_REACH, toss.reach));
  const flight = 0.35 + reach / 720;
  world.grenades.push({
    id: world.nextId++,
    kind: toss.kind,
    x: fighter.x,
    y: fighter.y,
    z: 20,
    vx: (Math.cos(toss.aim) * reach) / flight,
    vy: (Math.sin(toss.aim) * reach) / flight,
    vz: (GRAVITY * flight) / 2 - 20 / flight,
    fuse: FUSE[toss.kind],
    owner: fighter,
  });
  world.events.push({ type: 'toss', by: fighter });
}

function moveGrenades(world: World, dt: number): void {
  const { map } = world;
  const blocked = (x: number, y: number) => map.opaque[cellAt(map, x, y)] !== false;
  world.grenades = world.grenades.filter((grenade) => {
    // Od ścian się odbija.
    if (blocked(grenade.x + grenade.vx * dt, grenade.y)) grenade.vx *= -0.45;
    if (blocked(grenade.x, grenade.y + grenade.vy * dt)) grenade.vy *= -0.45;
    if (!blocked(grenade.x + grenade.vx * dt, grenade.y + grenade.vy * dt)) {
      grenade.x += grenade.vx * dt;
      grenade.y += grenade.vy * dt;
    }
    grenade.vz -= GRAVITY * dt;
    grenade.z += grenade.vz * dt;
    if (grenade.z < 0) {
      grenade.z = 0;
      grenade.vz *= -0.35;
      grenade.vx *= 0.4;
      grenade.vy *= 0.4;
    }
    grenade.fuse -= dt;
    if (grenade.fuse > 0) return true;
    explode(world, grenade);
    return false;
  });
}

function explode(world: World, grenade: Grenade): void {
  const { kind, x, y, owner } = grenade;
  world.events.push({ type: 'blast', kind: GRENADES.indexOf(kind), x, y });
  if (kind === 'smoke') world.smokes.push({ x, y, left: SMOKE_TIME });
  if (kind === 'smoke' || !owner) return;
  const reach = kind === 'frag' ? BLAST_REACH : FLASH_REACH;
  for (const target of [...world.fighters]) {
    // Swojej drużynie nie szkodzi, ale trzeba uważać na siebie.
    if (!target.alive || (target !== owner && !areEnemies(owner, target))) continue;
    const distance = Math.hypot(target.x - x, target.y - y);
    if (distance > reach || (distance > 30 && !canSee(world.map, grenade, target))) continue;
    const power = 1 - distance / reach;
    if (kind === 'flash') {
      const looking = Math.abs(wrapAngle(Math.atan2(y - target.y, x - target.x) - target.aim)) < 1.5;
      target.blind = Math.max(target.blind, (0.7 + 2.6 * power) * (looking ? 1 : 0.5));
    } else {
      const strength = (target === owner ? 0.5 : 1) * owner.power;
      hurt(world, target, owner, (12 + BLAST_DAMAGE * power) * strength, false, target.x, target.y);
    }
  }
  // Ściana jeszcze chroni przed tym wybuchem, a dopiero potem się rozpada.
  if (kind === 'frag') breakAround(world, x, y);
}

function breakAround(world: World, x: number, y: number): void {
  const { map } = world;
  for (let row = Math.floor((y - CRACK_REACH) / TILE); row * TILE < y + CRACK_REACH; row++) {
    for (let column = Math.floor((x - CRACK_REACH) / TILE); column * TILE < x + CRACK_REACH; column++) {
      const dx = x - Math.max(column * TILE, Math.min(x, (column + 1) * TILE));
      const dy = y - Math.max(row * TILE, Math.min(y, (row + 1) * TILE));
      const cell = row * map.columns + column;
      if (Math.hypot(dx, dy) < BREAK_REACH) crumble(world, cell);
      else if (map.solid[cell]) damageWall(world, cell, CRACK_POWER);
    }
  }
}

export function crumble(world: World, cell: number): void {
  const block = breakCell(world.map, cell);
  if (block) world.events.push({ type: 'crumble', cell, block });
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
  const { hits, walls } = flyBullets(world, dt);
  for (const { bullet, target } of hits) hit(world, bullet, target);
  for (const { cell, power } of walls) damageWall(world, cell, power);
}

/** Ściana pęka od każdego trafienia, a w końcu się rozsypuje. */
function damageWall(world: World, cell: number, power: number): void {
  const { map } = world;
  const strength = STRENGTH[map.block[cell]!];
  if (!strength) return;
  const damage = (map.cracks.get(cell) ?? 0) + power / strength;
  if (damage >= 1) {
    crumble(world, cell);
    if (!map.solid[cell]) return;
  }
  map.cracks.delete(cell);
  map.cracks.set(cell, Math.min(1, damage));
}

/** Przesuwa pociski i zwraca te, które kogoś trafiły, oraz trafione ściany. */
export function flyBullets(world: World, dt: number): { hits: { bullet: Bullet; target: Fighter }[]; walls: { cell: number; power: number }[] } {
  const hits: { bullet: Bullet; target: Fighter }[] = [];
  const walls: { cell: number; power: number }[] = [];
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
      const { gun, power: skill } = bullet.owner;
      const cell = cellAt(world.map, bullet.x + bullet.dx * 2, bullet.y + bullet.dy * 2);
      const power = gun.damage * gun.bite * skill;
      walls.push({ cell, power });
      world.events.push({ type: 'wall', x: bullet.x, y: bullet.y, dx: bullet.dx, dy: bullet.dy, cell, power });
      return false;
    }
    return bullet.left > 0;
  });
  return { hits, walls };
}

function hit(world: World, bullet: Bullet, target: Fighter): void {
  const by = bullet.owner;
  const miss = Math.abs((target.x - bullet.x) * bullet.dy - (target.y - bullet.y) * bullet.dx);
  const head = miss < HEAD_RADIUS;
  const more = by.gun.pellets > 1 ? 1.3 : by.human ? 2.3 : 1.4;
  hurt(world, target, by, by.gun.damage * by.power * (head ? more : 1), head, bullet.x, bullet.y);
}

function hurt(world: World, target: Fighter, by: Fighter, damage: number, isHead: boolean, x: number, y: number): void {
  const head = isHead ? 1 : 0;
  const part = isHead ? 'helmet' : 'vest';
  const stopped = target.shield > 0 ? 0 : Math.min(target[part], damage * ARMOR[part].share);
  world.events.push({ type: 'hit', target, by, x, y, head, armor: stopped > 0 ? 1 : 0 });
  // Dwa pociski mogą trafić w tej samej chwili, a liczy się tylko pierwszy, który wystarczył.
  if (target.shield > 0 || !target.alive) return;
  target[part] -= stopped;
  target.hp -= damage - stopped;
  target.sinceHurt = 0;
  if (target.brain && by !== target) {
    target.brain.alertX = by.x;
    target.brain.alertY = by.y;
    target.brain.alertFor = 4;
  }
  if (target.hp > 0) return;
  target.alive = false;
  target.deaths++;
  target.respawnIn = RESPAWN_TIME;
  if (by !== target) by.kills++;
  if (world.config.mode === 'team' && by !== target) world.teamScore[by.team as 0 | 1]++;
  world.events.push({ type: 'out', target, by, head });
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
