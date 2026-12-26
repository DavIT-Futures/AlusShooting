import { wrapAngle } from '../game/geometry.ts';
import { createFighter, flyBullets, moveFighter, settle, type Fighter, type World, type WorldEvent } from '../game/world.ts';

/** Drugi telefon pokazuje grę z małym opóźnieniem, żeby ruch był płynny mimo nierównego łącza. */
const DELAY = 0.075;

/** Sterowanie wysyłane do telefonu, który założył grę. */
export interface RemoteControls {
  x: number;
  y: number;
  aim: number;
  fire: boolean;
  reload: boolean;
  light: boolean;
}

/** id, drużyna, kolor, imię, człowiek, żyje, latarka, x, y, kąt, życie, naboje, przeładowanie, osłona, powrót, trafieni, upadki */
type FighterRow = [number, number, number, string, 0 | 1, 0 | 1, 0 | 1, number, number, number, number, number, number, number, number, number, number];

/** Zdarzenie, w którym zamiast postaci są ich numery. */
type FlatEvent = Record<string, unknown> & { type: WorldEvent['type'] };

export interface Snapshot {
  clock: number;
  /** -1, gdy tryb nie ma limitu czasu. */
  timeLeft: number;
  teamScore: [number, number];
  wave: number;
  lives: number;
  over: boolean;
  fighters: FighterRow[];
  medkits: (0 | 1)[];
  events: FlatEvent[];
}

const FIGHTER_KEYS = ['by', 'target', 'who'];
const round = (value: number, digits: number) => Number(value.toFixed(digits));

export function flatten(events: WorldEvent[]): FlatEvent[] {
  return events.map((event) => {
    const flat: FlatEvent = { ...event };
    for (const key of FIGHTER_KEYS) if (key in flat) flat[key] = (flat[key] as Fighter).id;
    for (const key of ['x', 'y', 'dx', 'dy']) if (key in flat) flat[key] = round(flat[key] as number, 3);
    return flat;
  });
}

export function takeSnapshot(world: World, events: FlatEvent[]): Snapshot {
  return {
    clock: round(world.clock, 4),
    timeLeft: Number.isFinite(world.timeLeft) ? round(world.timeLeft, 2) : -1,
    teamScore: world.teamScore,
    wave: world.wave,
    lives: world.lives,
    over: world.over,
    fighters: world.fighters.map((f) => [
      f.id, f.team, f.look, f.name, f.human ? 1 : 0, f.alive ? 1 : 0, f.light ? 1 : 0,
      round(f.x, 1), round(f.y, 1), round(f.aim, 3), round(f.hp, 1), f.ammo,
      round(Math.max(0, f.reloading), 2), round(f.shield, 2), round(Math.max(0, f.respawnIn), 2), f.kills, f.deaths,
    ]),
    medkits: world.medkits.map((medkit) => (medkit.returnIn > 0 ? 0 : 1)),
    events,
  };
}

/** Wpisuje ruchy z drugiego telefonu. Nie ufa im, bo mogły przyjść z zepsutej albo zmienionej gry. */
export function applyRemote(fighter: Fighter, remote: RemoteControls): void {
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  const { controls } = fighter;
  controls.moveX = Math.max(-1, Math.min(1, number(remote.x)));
  controls.moveY = Math.max(-1, Math.min(1, number(remote.y)));
  controls.aim = number(remote.aim);
  controls.fire = remote.fire === true;
  controls.reload ||= remote.reload === true;
  fighter.light = remote.light === true;
}

/** Kopia gry na drugim telefonie, składana ze stanów przysyłanych przez pierwszy. */
export class Mirror {
  readonly world: World;
  private readonly you: number;
  private snapshots: Snapshot[] = [];
  private pending: { clock: number; event: FlatEvent }[] = [];
  /** Czas od ostatniej wiadomości. */
  silence = 0;

  constructor(world: World, you: number) {
    this.world = world;
    this.you = you;
    world.fighters = [];
    world.player = null;
  }

  receive(snapshot: Snapshot): void {
    this.silence = 0;
    for (const event of snapshot.events) this.pending.push({ clock: snapshot.clock, event });
    if (this.snapshots.length === 0) this.world.clock = snapshot.clock - DELAY;
    this.snapshots.push(snapshot);
    if (this.snapshots.length > 30) this.snapshots.shift();
  }

  update(dt: number): void {
    const { world } = this;
    const latest = this.snapshots.at(-1);
    this.silence += dt;
    if (!latest) return;

    // Zegar płynie sam i powoli dopasowuje się do drugiego telefonu.
    world.clock += dt;
    const drift = latest.clock - DELAY - world.clock;
    if (Math.abs(drift) > 0.35 || latest.over) world.clock += drift;
    else world.clock += drift * Math.min(1, dt * 4);
    while (this.snapshots.length > 2 && this.snapshots[1]!.clock <= world.clock) this.snapshots.shift();
    const from = this.snapshots[0]!;
    const to = this.snapshots[1] ?? from;
    const span = to.clock - from.clock;
    const part = span > 0 ? Math.max(0, Math.min(1, (world.clock - from.clock) / span)) : 1;

    world.timeLeft = to.timeLeft < 0 ? Infinity : to.timeLeft;
    world.teamScore = to.teamScore;
    world.wave = to.wave;
    world.lives = to.lives;
    world.over = latest.over;
    to.medkits.forEach((ready, i) => {
      const medkit = world.medkits[i];
      if (medkit) medkit.returnIn = ready ? 0 : 1;
    });

    const known = new Map(world.fighters.map((fighter) => [fighter.id, fighter]));
    const before = new Map(from.fighters.map((row) => [row[0], row]));
    const gone = known;
    world.fighters = to.fighters.map((row) => {
      const fighter = known.get(row[0]) ?? this.meet(row);
      this.place(fighter, before.get(row[0]) ?? row, row, part, dt);
      return fighter;
    });
    this.replayEvents(gone, latest.over);
    flyBullets(world, dt);
  }

  private meet(row: FighterRow): Fighter {
    const [id, team, look, name, human, , , x, y, aim] = row;
    const fighter = createFighter(this.world, { id, team, look, name, human: human === 1 });
    Object.assign(fighter, { x, y, aim, safe: { x, y } });
    if (id === this.you) this.world.player = fighter;
    return fighter;
  }

  private place(fighter: Fighter, from: FighterRow, to: FighterRow, part: number, dt: number): void {
    const wasAlive = fighter.alive;
    const [, , , name, human, alive, light, , , , hp, ammo, reloading, shield, respawnIn, kills, deaths] = to;
    Object.assign(fighter, { name, human: human === 1, alive: alive === 1, hp, ammo, reloading, shield, respawnIn, kills, deaths });
    fighter.sinceShot += dt;
    fighter.sinceHurt += dt;

    // Po powrocie do gry postać pojawia się w nowym miejscu, a nie sunie przez mapę.
    const jumped = Math.hypot(to[7] - from[7], to[8] - from[8]) > 90;
    const x = jumped ? to[7] : from[7] + (to[7] - from[7]) * part;
    const y = jumped ? to[8] : from[8] + (to[8] - from[8]) * part;

    if (fighter === this.world.player && fighter.alive && wasAlive) {
      // Swój ludzik rusza się od razu, a potem lekko poprawia miejsce według pierwszego telefonu.
      moveFighter(fighter, dt);
      settle(this.world, fighter);
      const [dx, dy] = [to[7] - fighter.x, to[8] - fighter.y];
      const pull = Math.hypot(dx, dy) > 130 ? 1 : Math.min(1, dt * 5);
      fighter.x += dx * pull;
      fighter.y += dy * pull;
      return;
    }
    const [dx, dy] = [x - fighter.x, y - fighter.y];
    const distance = Math.hypot(dx, dy);
    fighter.speed = distance > 60 || dt <= 0 ? 0 : distance / dt;
    if (fighter.speed > 10) Object.assign(fighter.controls, { moveX: dx / distance, moveY: dy / distance });
    fighter.walked += fighter.speed * dt;
    fighter.x = x;
    fighter.y = y;
    fighter.safe = { x, y };
    fighter.aim = from[9] + wrapAngle(to[9] - from[9]) * part;
    if (fighter !== this.world.player) fighter.light = light === 1;
    else fighter.controls.aim = fighter.aim;
  }

  private replayEvents(gone: Map<number, Fighter>, all: boolean): void {
    const { world } = this;
    const find = (id: unknown) => world.fighters.find((fighter) => fighter.id === id) ?? gone.get(id as number);
    while (this.pending[0] && (all || this.pending[0].clock <= world.clock)) {
      const { event } = this.pending.shift()!;
      const full: Record<string, unknown> = { ...event };
      let complete = true;
      for (const key of FIGHTER_KEYS) {
        if (!(key in event)) continue;
        full[key] = find(event[key]);
        complete &&= full[key] !== undefined;
      }
      if (!complete) continue;
      const known = full as WorldEvent;
      if (known.type === 'shot') {
        known.by.sinceShot = 0;
        world.bullets.push({ x: known.x, y: known.y, dx: known.dx, dy: known.dy, owner: known.by, left: 1450 });
      }
      if (known.type === 'hit') known.target.sinceHurt = 0;
      world.events.push(known);
    }
  }
}
