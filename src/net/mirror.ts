import { wrapAngle } from '../game/geometry.ts';
import { gunOf } from '../game/guns.ts';
import { ARMOR } from '../game/gear.ts';
import { botName, createFighter, crumble, equip, fireBullets, flyBullets, GRENADES, moveFighter, settle, shoot, wear, type Fighter, type World, type WorldEvent } from '../game/world.ts';

/** Drugi telefon pokazuje grę z małym opóźnieniem, żeby ruch był płynny mimo nierównego łącza. */
const LEAST_DELAY = 0.075;
const MOST_DELAY = 0.35;
/** Zdarzenia idą w kilku kolejnych stanach, więc zgubienie jednego nic nie psuje. */
const REPEATS = 4;

/** Sterowanie wysyłane do telefonu, który założył grę. */
export interface RemoteControls {
  /** Numer tej wiadomości z `Mirror.stamp`. */
  step: number;
  x: number;
  y: number;
  aim: number;
  fire: boolean;
  reload: boolean;
  light: boolean;
  /** Liczniki od włączenia aplikacji, więc zgubiona wiadomość nie zjada strzału ani rzutu. */
  pulls: number;
  tosses: number;
  heals: number;
  /** Ostatni rzut: rodzaj, kąt i odległość. */
  toss: [number, number, number];
  /** Numer broni z dodatkami. */
  gun: number;
  /** Hełm i kamizelka. */
  gear: number;
  /** Strój, czapka i skórka broni. */
  style: number;
}

/**
 * id, drużyna, kolor, znaczniki, x, y, kąt * 100, życie, naboje, przeładowanie * 10, osłona * 10, powrót * 10, trafieni, upadki,
 * oślepienie * 10, granaty jako trzy cyfry, broń, hełm * 100 + kamizelka, wygląd,
 * temperatura lufy * 20, a przegrzana ma dodane 100.
 * Same krótkie liczby, bo mała wiadomość łatwiej przechodzi przez słabe łącze.
 */
type FighterRow = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
const HUMAN = 1;
const ALIVE = 2;
const LIGHT = 4;

/** Zdarzenie jako lista: numer, rodzaj i liczby. Zamiast postaci są ich numery. */
type FlatEvent = [number, keyof typeof EVENTS, ...number[]];

const EVENTS = {
  s: { type: 'shot', keys: ['by', 'x', 'y', 'dx', 'dy'] },
  r: { type: 'reload', keys: ['by'] },
  w: { type: 'wall', keys: ['x', 'y', 'dx', 'dy'] },
  h: { type: 'hit', keys: ['target', 'by', 'x', 'y', 'head', 'armor'] },
  o: { type: 'out', keys: ['target', 'by', 'head'] },
  t: { type: 'toss', keys: ['by'] },
  x: { type: 'blast', keys: ['kind', 'x', 'y'] },
  b: { type: 'spawn', keys: ['who'] },
  m: { type: 'heal', keys: ['who'] },
  n: { type: 'wave', keys: ['number'] },
  e: { type: 'over', keys: [] },
} as const;

export interface Snapshot {
  game: number;
  /** Imiona ludzi według numeru postaci. */
  names: Record<number, string>;
  clock: number;
  /** -1, gdy tryb nie ma limitu czasu. */
  timeLeft: number;
  teamScore: [number, number];
  wave: number;
  lives: number;
  over: boolean;
  fighters: FighterRow[];
  medkits: (0 | 1)[];
  /** numer, rodzaj, x, y, wysokość */
  grenades: [number, number, number, number, number][];
  /** x, y, ile jeszcze sekund * 10 */
  smokes: [number, number, number][];
  /** Rozwalone pola: ostatnie i po kolei kilka starszych, więc po chwili każdy telefon zna wszystkie. */
  broken: number[];
  /** Uszkodzone pola: numer * 20 + stopień od 0 do 19, też po kilka naraz. */
  cracks: number[];
  events: FlatEvent[];
  /** Które ruchy każdego gościa już działają: numer postaci, numer wiadomości i ile ms temu doszła. */
  echo: [number, number, number][];
}

const FIGHTER_KEYS = ['by', 'target', 'who'];
const NEWEST = 5;
const OLDER = 5;
/** Różnice miejsca mojego ludzika: takiej nie widać, a taka to już powrót do gry w innym miejscu. */
const SMALL_MISS = 2.5;
const FAR_MISS = 130;
/** Tyle klatek wstecz pamięta drugi telefon, czyli około dwóch sekund. */
const MOST_TRACK = 150;
const CRACK_STEPS = 20;
const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** Pakuje kolejne stany gry na pierwszym telefonie. */
export class Recorder {
  private readonly game: number;
  private nextEvent = 1;
  private readonly turns = { broken: 0, cracks: 0 };
  private readonly recent: FlatEvent[][] = [[]];

  constructor(game: number) {
    this.game = game;
  }

  /** Zapamiętuje zdarzenia z tej klatki. */
  note(events: WorldEvent[]): void {
    for (const event of events) {
      // Trafienia w ścianę drugi telefon liczy sam z lotu pocisku, a gruz idzie osobno w `broken`.
      if (event.type === 'wall' || event.type === 'crumble') continue;
      const [code, { keys }] = Object.entries(EVENTS).find(([, kind]) => kind.type === event.type)! as [keyof typeof EVENTS, { keys: readonly string[] }];
      const values = keys.map((key) => {
        const value = (event as Record<string, unknown>)[key];
        return typeof value === 'number' ? round(value, key.length > 1 ? 3 : 0) : (value as Fighter).id;
      });
      this.recent.at(-1)!.push([this.nextEvent++, code, ...values]);
    }
  }

  /** Kilka najnowszych pozycji z listy i po kolei kilka starszych. */
  private some(all: number[], turn: 'broken' | 'cracks'): number[] {
    const older = all.slice(0, -NEWEST);
    const from = this.turns[turn] >= older.length ? 0 : this.turns[turn];
    this.turns[turn] = from + OLDER;
    return [...all.slice(-NEWEST), ...older.slice(from, from + OLDER)];
  }

  take(world: World): Snapshot {
    const snapshot: Snapshot = {
      game: this.game,
      names: Object.fromEntries(world.fighters.filter((f) => f.human).map((f) => [f.id, f.name])),
      clock: round(world.clock, 3),
      timeLeft: Number.isFinite(world.timeLeft) ? round(world.timeLeft, 1) : -1,
      teamScore: world.teamScore,
      wave: world.wave,
      lives: world.lives,
      over: world.over,
      fighters: world.fighters.map((f) => [
        f.id, f.team, f.look, (f.human ? HUMAN : 0) | (f.alive ? ALIVE : 0) | (f.light ? LIGHT : 0),
        round(f.x, 0), round(f.y, 0), round(f.aim * 100, 0), Math.ceil(f.hp), f.ammo,
        Math.ceil(Math.max(0, f.reloading) * 10), Math.ceil(f.shield * 10), Math.ceil(Math.max(0, f.respawnIn) * 10), f.kills, f.deaths,
        Math.ceil(f.blind * 10), f.grenades.reduce((sum, count) => sum * 10 + count, 0), f.gun.code, Math.ceil(f.helmet) * 100 + Math.ceil(f.vest), f.style,
        Math.round(f.warm * 20) + (f.overheated ? 100 : 0),
      ]),
      medkits: world.medkits.map((medkit) => (medkit.returnIn > 0 ? 0 : 1)),
      grenades: world.grenades.map((g) => [g.id, GRENADES.indexOf(g.kind), round(g.x, 0), round(g.y, 0), round(g.z, 0)]),
      smokes: world.smokes.map((smoke) => [round(smoke.x, 0), round(smoke.y, 0), Math.ceil(smoke.left * 10)]),
      broken: this.some([...world.map.broken.keys()], 'broken'),
      cracks: this.some([...world.map.cracks].map(([cell, damage]) => cell * CRACK_STEPS + Math.min(CRACK_STEPS - 1, Math.floor(damage * CRACK_STEPS))), 'cracks'),
      events: this.recent.flat(),
      echo: world.fighters.filter((f) => f.human && f.remoteStep > 0).map((f) => [f.id, f.remoteStep, round((world.clock - f.remoteAt) * 1000, 0)]),
    };
    this.recent.push([]);
    if (this.recent.length > REPEATS) this.recent.shift();
    return snapshot;
  }
}

/** Wpisuje ruchy z drugiego telefonu. Nie ufa im, bo mogły przyjść z zepsutej albo zmienionej gry. */
export function applyRemote(fighter: Fighter, remote: RemoteControls, now: number): void {
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  const { controls } = fighter;
  fighter.remoteStep = number(remote.step);
  fighter.remoteAt = now;
  controls.moveX = Math.max(-1, Math.min(1, number(remote.x)));
  controls.moveY = Math.max(-1, Math.min(1, number(remote.y)));
  controls.aim = number(remote.aim);
  controls.fire = remote.fire === true;
  controls.reload ||= remote.reload === true;
  fighter.light = remote.light === true;
  equip(fighter, gunOf(number(remote.gun)).code);
  wear(fighter, number(remote.gear) & 3);
  fighter.style = number(remote.style) & 4095;
  const pulls = number(remote.pulls);
  const tosses = number(remote.tosses);
  const heals = number(remote.heals);
  // Pierwsza wiadomość podaje tylko, od czego zacząć liczyć.
  if (fighter.remotePulls < 0) [fighter.remotePulls, fighter.remoteTosses, fighter.remoteHeals] = [pulls, tosses, heals];
  if (heals > fighter.remoteHeals) controls.heal = true;
  fighter.remoteHeals = Math.max(heals, fighter.remoteHeals);
  controls.pulls = Math.min(3, controls.pulls + Math.max(0, pulls - fighter.remotePulls));
  fighter.remotePulls = Math.max(pulls, fighter.remotePulls);
  if (tosses > fighter.remoteTosses && Array.isArray(remote.toss)) {
    const [kind, aim, reach] = remote.toss.map(number);
    controls.toss = { kind: GRENADES[kind!] ?? 'frag', aim: aim!, reach: reach! };
  }
  fighter.remoteTosses = Math.max(tosses, fighter.remoteTosses);
}

/** Kopia gry na drugim telefonie, składana ze stanów przysyłanych przez pierwszy. */
export class Mirror {
  readonly world: World;
  private readonly you: number;
  private snapshots: Snapshot[] = [];
  private pending: { clock: number; event: FlatEvent }[] = [];
  private lastEvent = 0;
  private readonly game: number;
  private delay = LEAST_DELAY;
  /** Czas od ostatniej wiadomości. */
  silence = 0;
  /** Zegar tego telefonu, chwile wysłania ruchów i miejsca, w których był wtedy mój ludzik. */
  private time = 0;
  private step = 0;
  private readonly sentAt = new Map<number, number>();
  private track: { time: number; x: number; y: number }[] = [];
  /** O ile trzeba jeszcze przesunąć mojego ludzika, żeby zgadzał się z pierwszym telefonem. */
  private miss = { x: 0, y: 0 };

  constructor(world: World, you: number, game = 0) {
    this.game = game;
    this.world = world;
    this.you = you;
    world.fighters = [];
    world.player = null;
  }

  receive(snapshot: Snapshot): void {
    const latest = this.snapshots.at(-1);
    // Spóźniony stan albo stan poprzedniej gry.
    if (snapshot.game !== this.game || (latest && snapshot.clock < latest.clock)) return;
    // Im bardziej nierówno przychodzą stany, tym większy zapas, żeby obraz nie szarpał.
    if (latest) this.delay = Math.max(this.delay * 0.99, Math.min(MOST_DELAY, this.silence * 1.4 + 0.02), LEAST_DELAY);
    this.silence = 0;
    for (const event of snapshot.events) {
      if (event[0] <= this.lastEvent) continue;
      this.lastEvent = event[0];
      this.pending.push({ clock: snapshot.clock, event });
    }
    if (!latest) this.world.clock = snapshot.clock - this.delay;
    this.snapshots.push(snapshot);
    if (this.snapshots.length > 30) this.snapshots.shift();
    this.compare(snapshot);
  }

  /** Numer dla wysyłanych właśnie ruchów. */
  stamp(): number {
    this.sentAt.set(++this.step, this.time);
    this.sentAt.delete(this.step - 200);
    return this.step;
  }

  /**
   * Porównuje miejsce z pierwszego telefonu z tym, gdzie mój ludzik był po tych samych ruchach.
   * Dzięki temu opóźnienie łącza nie cofa go w czasie chodzenia.
   */
  private compare(snapshot: Snapshot): void {
    const row = snapshot.fighters.find(([id]) => id === this.you);
    const echo = snapshot.echo.find(([id]) => id === this.you);
    const sent = echo && this.sentAt.get(echo[1]);
    if (!row || !echo || sent === undefined || !(row[3] & ALIVE)) return;
    const when = sent + echo[2] / 1000;
    const next = this.track.findIndex(({ time }) => time >= when);
    if (next < 1) return;
    const [a, b] = [this.track[next - 1]!, this.track[next]!];
    const part = (when - a.time) / (b.time - a.time || 1);
    this.miss = { x: row[4] - (a.x + (b.x - a.x) * part), y: row[5] - (a.y + (b.y - a.y) * part) };
  }

  /** Powoli poprawia różnicę, a bardzo dużą od razu. */
  private correct(player: Fighter, dt: number): void {
    const { miss } = this;
    const distance = Math.hypot(miss.x, miss.y);
    const pull = distance > FAR_MISS ? 1 : distance < SMALL_MISS ? 0 : Math.min(1, dt * 7);
    const [dx, dy] = [miss.x * pull, miss.y * pull];
    player.x += dx;
    player.y += dy;
    miss.x -= dx;
    miss.y -= dy;
    for (const spot of this.track) {
      spot.x += dx;
      spot.y += dy;
    }
    this.track.push({ time: this.time, x: player.x, y: player.y });
    if (this.track.length > MOST_TRACK) this.track.shift();
  }

  update(dt: number): void {
    const { world } = this;
    this.time += dt;
    const latest = this.snapshots.at(-1);
    this.silence += dt;
    if (!latest) return;

    // Zegar płynie sam i powoli dopasowuje się do drugiego telefonu.
    world.clock += dt;
    const drift = latest.clock - this.delay - world.clock;
    if (Math.abs(drift) > 0.6 || latest.over) world.clock += drift;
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

    const flying = new Map(from.grenades.map((row) => [row[0], row]));
    world.grenades = to.grenades.map((row) => {
      const [id, kind, x, y, z] = row;
      const [, , fromX, fromY, fromZ] = flying.get(id) ?? row;
      const between = (a: number, b: number) => a + (b - a) * part;
      return { id, kind: GRENADES[kind] ?? 'frag', x: between(fromX, x), y: between(fromY, y), z: between(fromZ, z), vx: 0, vy: 0, vz: 0, fuse: 1, owner: null };
    });
    world.smokes = to.smokes.map(([x, y, left]) => ({ x, y, left: left / 10 }));

    for (const cell of to.broken) crumble(world, cell);
    for (const crack of to.cracks) {
      const cell = Math.floor(crack / CRACK_STEPS);
      if (world.map.solid[cell]) world.map.cracks.set(cell, ((crack % CRACK_STEPS) + 0.5) / CRACK_STEPS);
    }

    const known = new Map(world.fighters.map((fighter) => [fighter.id, fighter]));
    const before = new Map(from.fighters.map((row) => [row[0], row]));
    const gone = known;
    world.fighters = to.fighters.map((row) => {
      const fighter = known.get(row[0]) ?? this.meet(row, to.names);
      this.place(fighter, before.get(row[0]) ?? row, row, part, dt);
      return fighter;
    });
    this.replayEvents(gone, latest.over);
    flyBullets(world, dt);
  }

  private meet(row: FighterRow, names: Record<number, string>): Fighter {
    const [id, team, look, marks, x, y, aim] = row;
    const fighter = createFighter(this.world, { id, team, look, name: names[id] ?? botName(id), human: (marks & HUMAN) > 0 });
    Object.assign(fighter, { x, y, aim: aim / 100, safe: { x, y } });
    if (id === this.you) this.world.player = fighter;
    return fighter;
  }

  private place(fighter: Fighter, from: FighterRow, to: FighterRow, part: number, dt: number): void {
    const wasAlive = fighter.alive;
    const [, , , marks, toX, toY, toAim, hp, ammo, reloading, shield, respawnIn, kills, deaths, blind, grenades, gun, armor, style, barrel] = to;
    Object.assign(fighter, { human: (marks & HUMAN) > 0, alive: (marks & ALIVE) > 0, hp, ammo, kills, deaths });
    Object.assign(fighter, { reloading: reloading / 10, shield: shield / 10, respawnIn: respawnIn / 10, blind: blind / 10 });
    fighter.gun = gunOf(gun);
    this.warmUp(fighter, (barrel % 100) / 20, barrel >= 100, dt);
    fighter.style = style;
    fighter.helmet = Math.min(ARMOR.helmet.points, Math.floor(armor / 100));
    fighter.vest = Math.min(ARMOR.vest.points, armor % 100);
    fighter.grenades = [Math.floor(grenades / 100), Math.floor(grenades / 10) % 10, grenades % 10];

    // Po powrocie do gry postać pojawia się w nowym miejscu, a nie sunie przez mapę.
    const jumped = Math.hypot(toX - from[4], toY - from[5]) > 130;
    const x = jumped ? toX : from[4] + (toX - from[4]) * part;
    const y = jumped ? toY : from[5] + (toY - from[5]) * part;

    if (fighter === this.world.player && fighter.alive && wasAlive) {
      // Swój ludzik rusza się od razu, a miejsce poprawia dopiero według pierwszego telefonu.
      moveFighter(fighter, dt);
      settle(this.world, fighter);
      // Swoje strzały też widać i słychać od razu, a o trafieniach decyduje pierwszy telefon.
      fighter.cooldown -= dt;
      if (reloading > 0 || ammo <= 0) fighter.controls.pulls = 0;
      else shoot(this.world, fighter);
      fighter.controls.toss = null;
      this.correct(fighter, dt);
      return;
    }
    if (fighter === this.world.player) {
      this.track = [];
      this.miss = { x: 0, y: 0 };
    }
    fighter.sinceShot += dt;
    fighter.sinceHurt += dt;
    const [dx, dy] = [x - fighter.x, y - fighter.y];
    const distance = Math.hypot(dx, dy);
    fighter.speed = distance > 60 || dt <= 0 ? 0 : distance / dt;
    if (fighter.speed > 10) Object.assign(fighter.controls, { moveX: dx / distance, moveY: dy / distance });
    fighter.walked += fighter.speed * dt;
    fighter.x = x;
    fighter.y = y;
    fighter.safe = { x, y };
    fighter.aim = from[6] / 100 + wrapAngle((toAim - from[6]) / 100) * part;
    if (fighter !== this.world.player) fighter.light = (marks & LIGHT) > 0;
    else fighter.controls.aim = fighter.aim;
  }

  /** Swoją lufę ten telefon liczy od razu sam i tylko poprawia ją według pierwszego. */
  private warmUp(fighter: Fighter, warm: number, overheated: boolean, dt: number): void {
    if (fighter !== this.world.player || !fighter.alive) {
      Object.assign(fighter, { warm, overheated });
      return;
    }
    fighter.warm += (warm - fighter.warm) * Math.min(1, dt * 1.5);
    if (overheated) fighter.overheated = true;
  }

  private replayEvents(gone: Map<number, Fighter>, all: boolean): void {
    const { world } = this;
    const find = (id: unknown) => world.fighters.find((fighter) => fighter.id === id) ?? gone.get(id as number);
    while (this.pending[0] && (all || this.pending[0].clock <= world.clock)) {
      const [, code, ...values] = this.pending.shift()!.event;
      const kind = EVENTS[code];
      if (!kind) continue;
      const full: Record<string, unknown> = { type: kind.type };
      kind.keys.forEach((key, i) => (full[key] = FIGHTER_KEYS.includes(key) ? find(values[i]) : values[i]));
      const complete = Object.values(full).every((value) => value !== undefined);
      if (!complete) continue;
      const known = full as WorldEvent;
      if (known.type === 'shot') {
        if (known.by === world.player) continue;
        known.by.sinceShot = 0;
        fireBullets(world, known.by, known.x, known.y, Math.atan2(known.dy, known.dx));
      }
      if (known.type === 'hit') known.target.sinceHurt = 0;
      world.events.push(known);
    }
  }
}
