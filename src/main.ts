import '@fontsource/russo-one/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import './style.css';
import { SystemBars } from '@capacitor/core';
import { addHuman, createWorld, equip, GRENADES, handToBot, MAX_HP, update, wear, type Config, type Fighter, type World, type WorldEvent } from './game/world.ts';
import { cellAt, cellCenter } from './game/geometry.ts';
import { gunOf } from './game/guns.ts';
import { MAPS } from './game/maps.ts';
import { MEDKIT_WAIT } from './game/gear.ts';
import { Hud } from './hud.ts';
import { Input, type CameraMove } from './input.ts';
import { t } from './language.ts';
import { cash, Menu, verdict } from './menu.ts';
import { applyRemote, Mirror, Recorder, type RemoteControls } from './net/mirror.ts';
import { GuestRoom, HostRoom } from './net/room.ts';
import { change, chosenGear, chosenGun, chosenStyle, FARTHEST, NEAREST, settings, TILT_ORDER } from './settings.ts';
import { sound } from './sound.ts';
import { confirmStarted, watchForUpdates } from './updates.ts';
import { FALL_TIME } from './view/fallen.ts';
import { Minimap } from './view/minimap.ts';
import { Renderer } from './view/renderer.ts';
import { wallStyle } from './view/textures.ts';

const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const canvas = find('#view') as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const hud = new Hud(find('#hud'));
const minimap = new Minimap(find('.minimap') as HTMLCanvasElement);

let world: World = demo();
let focus: Fighter = world.fighters[0]!;
/** Otwarte menu w czasie gry. Gdy gramy razem, gra pod spodem idzie dalej. */
let paused = false;
let resultsIn = 0;
/** Pieniądze zarobione w tym meczu. */
let earned = 0;
const KILL_PAY = 50;
const HEADSHOT_PAY = 25;
const WIN_PAY = { short: 300, normal: 500, long: 800 };
const WAVE_PAY = 60;
/** Na trudniejszym poziomie płacą więcej. */
const PAY_FOR = { easy: 1, normal: 1.4, hard: 2 };

/** Gra razem: ten telefon albo założył grę, albo do niej dołączył. */
const SEND_EVERY = 1 / 20;
let host: HostRoom | null = null;
let guest: GuestRoom | null = null;
let mirror: Mirror | null = null;
let sendIn = 0;
let wasOverheated = false;
let recorder = new Recorder(0);
let gameNumber = Math.floor(Math.random() * 1e6);
/** Ile razy jeszcze powtórzyć prośbę o przeładowanie, bo pojedyncza wiadomość może zginąć. */
let reloadRepeats = 0;
/** Strzały z przycisku i rzuty, które drugi telefon zgłasza pierwszemu. */
let pulls = 0;
let tosses = 0;
let heals = 0;
/** Ile sekund do następnej własnej apteczki. */
let medkitWait = 0;
let lastToss: RemoteControls['toss'] = [0, 0, 0];

const menu = new Menu(find('#menu'), { play, resume, quit, hostGame, joinGame, leave, planChanged: () => host?.sendRoom() });
const input = new Input(find('#hud'), { light: toggleLight, pause: togglePause, medkit: useMedkit, camera: moveCamera });

/** W tle menu na losowej mapie grają same boty. */
function demo(): World {
  const map = MAPS[Math.floor(Math.random() * MAPS.length)]!;
  const result = createWorld({ map: map.id, time: 'night', mode: 'deathmatch', difficulty: 'normal', opponents: 6, length: 'normal' }, []);
  result.timeLeft = result.goal = Infinity;
  return result;
}

function begin(next: World): void {
  world = next;
  focus = next.player ?? next.fighters[0] ?? focus;
  paused = false;
  resultsIn = 1.6;
  earned = 0;
  recorder = new Recorder(++gameNumber);
  reloadRepeats = 0;
  medkitWait = 0;
  renderer.reset(focus);
  input.clear();
  strides.clear();
  if (next.player) sound.prepare([gunOf(chosenGun()), ...next.fighters.map((fighter) => fighter.gun)]);
}

function showGame(): void {
  // Klawiatura przy wpisywaniu kodu przywraca paski systemu, więc chowa je znowu.
  SystemBars.hide().catch(() => {});
  hud.start();
  document.body.classList.toggle('button-fire', settings.fire === 'button');
  hud.root.hidden = false;
  menu.close();
}

/** Gra według tego, co jest teraz wybrane w menu. */
function plan(): Config {
  const { map, time, mode, difficulty, length } = settings;
  return { map, time, mode, difficulty, length, opponents: host ? settings.opponents : Math.max(2, settings.opponents) };
}

/** Start działa na każdym telefonie, ale grę zawsze zaczyna ten, który ją założył. */
function play(): void {
  if (guest) return guest.begin();
  const config = plan();
  begin(createWorld(config, host?.names ?? ['']));
  // Imiona i postacie są w tej samej kolejności, a pierwsza należy do tego telefonu.
  host?.guests.forEach((other, i) => host!.start(other, config, world.fighters[i + 1]!.id, gameNumber));
  showGame();
}

/** Kończy grę, ale nie rozłącza grających razem. */
function quit(): void {
  if (guest) return leave();
  hud.root.hidden = true;
  begin(demo());
  if (host) {
    host.lobby();
    menu.setup(host);
  } else menu.title();
}

function leave(): void {
  host?.close();
  guest?.close();
  host = guest = mirror = null;
  hud.root.hidden = true;
  begin(demo());
  menu.title();
}

async function hostGame(name: string): Promise<void> {
  host = await HostRoom.open(name, {
    joined(other) {
      if (world.player) {
        // Gra już trwa, więc nowy gracz od razu do niej wchodzi.
        host!.start(other, world.config, addHuman(world, other.name).id, gameNumber);
      } else menu.setup(host);
    },
    left(other) {
      const fighter = world.fighters.find((one) => one.id === other.fighter);
      if (world.player && fighter) {
        handToBot(world, fighter);
        hud.say(t({ pl: `${other.name} wychodzi z gry`, en: `${other.name} left the game` }));
      } else if (!world.player) menu.setup(host);
    },
    controls(other, controls) {
      const fighter = world.fighters.find((one) => one.id === other.fighter);
      if (fighter?.human) applyRemote(fighter, controls, world.clock);
    },
    begin() {
      if (!world.player || world.over) play();
    },
    plan,
  });
  stayAwake();
  menu.setup(host);
}

async function joinGame(code: string, name: string): Promise<void> {
  let show = () => {};
  guest = await GuestRoom.join(code, name, {
    room(names, chosen) {
      show = () => menu.waiting(names, chosen);
      if (!mirror) show();
    },
    start(config, you, game) {
      const next = createWorld(config, []);
      mirror = new Mirror(next, you, game);
      begin(next);
      showGame();
    },
    state: (state) => mirror?.receive(state),
    lobby() {
      mirror = null;
      hud.root.hidden = true;
      begin(demo());
      show();
    },
    closed(details) {
      leave();
      // Kod jest już wpisany, więc wystarczy dotknąć „Dołącz”.
      menu.together(t({ pl: 'Połączenie się urwało. Dotknij „Dołącz”, żeby wrócić.', en: 'The connection was lost. Tap “Join” to come back.' }) + ` (${details})`, code);
    },
  });
  stayAwake();
}

/** Zgaszony ekran przerwałby połączenie. */
function stayAwake(): void {
  navigator.wakeLock?.request('screen').catch(() => {});
}

function earn(amount: number): number {
  const pay = Math.round((amount * PAY_FOR[world.config.difficulty]) / 5) * 5;
  earned += pay;
  change({ money: settings.money + pay });
  return pay;
}

/** Premia za wynik całego meczu. */
function payForMatch(player: Fighter): number {
  if (world.config.mode === 'survival') return earn(WAVE_PAY * Math.max(0, world.wave - 1));
  return verdict(world, player).won ? earn(WIN_PAY[world.config.length]) : 0;
}

function pause(): void {
  if (!world.player || paused || world.over) return;
  paused = true;
  input.clear();
  world.player.controls = { ...world.player.controls, moveX: 0, moveY: 0, fire: false, pulls: 0, toss: null };
  menu.pause(host !== null || guest !== null, host, (host ?? guest)?.describe());
}

function resume(): void {
  document.body.classList.toggle('button-fire', settings.fire === 'button');
  paused = false;
  menu.close();
}

function togglePause(): void {
  if (paused) menu.goBack();
  else pause();
}

function toggleLight(): void {
  if (!world.player || paused) return;
  world.player.light = !world.player.light;
  sound.light();
}

function useMedkit(): void {
  const { player } = world;
  if (!player?.alive || paused || world.over || medkitWait > 0 || settings.medkits <= 0 || player.hp >= MAX_HP) return;
  medkitWait = MEDKIT_WAIT;
  change({ medkits: settings.medkits - 1 });
  // Życie dodaje telefon, który założył grę, więc drugi tylko go o to prosi.
  if (guest) heals++;
  else player.controls.heal = true;
}

/** Zmienia widok w trakcie gry i zapamiętuje go na następne mecze. */
function moveCamera(move: CameraMove, amount = 0.15): void {
  if (!world.player || paused) return;
  const { view, turn, tilt, zoom } = settings;
  if (move === 'view') change({ view: view === 'iso' ? 'top' : 'iso' });
  if (move === 'turn') change({ view: 'iso', turn: (turn + 1) % 4 });
  if (move === 'tilt') change({ view: 'iso', tilt: TILT_ORDER[(TILT_ORDER.indexOf(tilt) + 1) % TILT_ORDER.length]! });
  if (move === 'closer' || move === 'farther') {
    change({ zoom: Math.max(FARTHEST, Math.min(NEAREST, Number((zoom + (move === 'closer' ? amount : -amount)).toFixed(2)))) });
    renderer.zoom();
  }
  hud.camera();
}

function press(selector: string, action: () => void): void {
  // Przycisk działa od razu po dotknięciu i nie rusza gałek pod spodem.
  find(selector).addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    action();
  });
}
press('.round.light', toggleLight);
press('.round.reload', () => input.reload());
press('.round.kind', () => input.nextKind());
press('.round.pause', togglePause);
press('.round.medkit', useMedkit);
press('.round.camera', () => hud.toggleCamera());
for (const move of ['view', 'turn', 'tilt', 'closer', 'farther'] as const) press(`.camera-panel .${move}`, () => moveCamera(move));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  else if (host || guest) stayAwake();
});
document.addEventListener('contextmenu', (event) => event.preventDefault());

// Przycisk „wstecz” w telefonie: w grze pauza, w menu poprzedni ekran, a na ekranie tytułowym wyjście.
history.pushState(null, '');
addEventListener('popstate', () => {
  if (world.player && !paused && !world.over) pause();
  else if (!menu.goBack()) {
    history.back();
    return;
  }
  history.pushState(null, '');
});

/** Jak blisko gracza jest to miejsce, od 0 (już nie słychać) do 1, i z której strony ekranu. */
function heard(x: number, y: number, player: Fighter, reach: number): [near: number, side: number] {
  return [Math.max(0, 1 - Math.hypot(x - player.x, y - player.y) / reach) ** 1.4, renderer.side(x, y)];
}

/** Tyle przechodzi ludzik między jednym a drugim krokiem w swojej animacji. */
const STRIDE = Math.PI / 0.065;
const strides = new Map<number, number>();
function playSteps(player: Fighter): void {
  for (const fighter of world.fighters) {
    const stride = Math.floor(fighter.walked / STRIDE);
    if (strides.get(fighter.id) === stride) continue;
    strides.set(fighter.id, stride);
    const floor = world.map.floor[cellAt(world.map, fighter.x, fighter.y)];
    if (!fighter.alive || fighter.speed < 60 || !floor) continue;
    const [near, side] = heard(fighter.x, fighter.y, player, 520);
    // Własne kroki są cichsze, żeby nie zagłuszały cudzych.
    sound.step(fighter === player ? 0.55 : near, fighter === player ? 0 : side, floor);
  }
}

function playSound(event: WorldEvent, player: Fighter): void {
  switch (event.type) {
    case 'shot': {
      const [near, side] = heard(event.x, event.y, player, 1200);
      sound.shot(event.by === player ? 1 : near * 0.8, event.by === player ? 0 : side, event.by.gun, event.by);
      break;
    }
    case 'hit':
      if (event.target === player) sound.hurt();
      else if (event.by === player) event.armor ? sound.armor() : event.head ? sound.head() : sound.hit();
      break;
    case 'out':
      sound.fall(...heard(event.target.x, event.target.y, player, 900), FALL_TIME);
      if (event.target === player) sound.down();
      else if (event.by === player) {
        sound.out();
        const pay = earn(KILL_PAY + (event.head ? HEADSHOT_PAY : 0));
        renderer.label(event.target, (event.head ? t({ pl: 'W głowę! ', en: 'Headshot! ' }) : '') + `+${cash(pay)}`);
      }
      break;
    case 'toss':
      if (event.by === player) sound.toss();
      break;
    case 'blast':
      sound.blast(event.kind, ...heard(event.x, event.y, player, 1700));
      break;
    case 'wall': {
      const [near, side] = heard(event.x, event.y, player, 750);
      sound.wall(near * Math.min(1, 0.3 + event.power / 25), side, wallStyle(world.map).core === 'log' ? 'crate' : (world.map.block[event.cell] ?? 'wall'));
      break;
    }
    case 'crumble': {
      const { x, y } = cellCenter(world.map, event.cell);
      sound.crumble(...heard(x, y, player, 1300));
      break;
    }
    case 'reload':
      if (event.by === player) sound.reload(player.gun);
      break;
    case 'heal':
      if (event.who === player) sound.heal();
      break;
    case 'wave':
      sound.wave();
      break;
    case 'over':
      if (world.config.mode === 'survival' && world.wave > (settings.bestWave[world.map.id] ?? 0)) {
        change({ bestWave: { ...settings.bestWave, [world.map.id]: world.wave } });
      }
      break;
  }
}

const LEAST_GAP = 1 / 40;
let lastMoves = { moveX: 0, moveY: 0, fire: false };
function movesChanged({ controls }: Fighter): boolean {
  return controls.fire !== lastMoves.fire || Math.hypot(controls.moveX - lastMoves.moveX, controls.moveY - lastMoves.moveY) > 0.25;
}

/** Drugi telefon wysyła tylko ruchy, a pierwszy stan całej gry. */
function exchange(dt: number): void {
  const { player } = world;
  if (guest && player?.controls.reload) reloadRepeats = 5;
  if (host && player && host.guests.length > 0) recorder.note(world.events);
  sendIn -= dt;
  // Zmianę kierunku albo strzał wysyła od razu, bez czekania na swoją kolej.
  const hurry = guest && player && sendIn < SEND_EVERY - LEAST_GAP && movesChanged(player);
  if (sendIn > 0 && !hurry) return;
  sendIn = SEND_EVERY;
  if (guest && player && mirror) {
    const { moveX, moveY, aim, fire } = player.controls;
    lastMoves = { moveX, moveY, fire };
    const controls: RemoteControls = { step: mirror.stamp(), x: moveX, y: moveY, aim, fire: fire && player.alive, reload: reloadRepeats-- > 0, light: player.light, pulls, tosses, heals, toss: lastToss, gun: chosenGun(), gear: chosenGear(), style: chosenStyle() };
    guest.sendControls(controls);
  }
  if (host && player && host.guests.length > 0) host.sendState(recorder.take(world));
}

function step(dt: number): void {
  if (!paused || host || guest) {
    if (world.player?.alive && !paused) {
      const { controls } = world.player;
      const waiting = controls.pulls;
      input.apply(world, world.player, renderer, dt);
      if (guest) {
        pulls += controls.pulls - waiting;
        if (controls.toss) {
          tosses++;
          lastToss = [GRENADES.indexOf(controls.toss.kind), controls.toss.aim, controls.toss.reach];
        }
      }
    } else input.clear();
    renderer.toss = input.preview;
    medkitWait = Math.max(0, medkitWait - dt);
    if (world.player && !guest) {
      equip(world.player, chosenGun());
      wear(world.player, chosenGear());
      world.player.style = chosenStyle();
    }
    if (mirror) mirror.update(dt);
    else update(world, dt);
    const { player } = world;
    // Na drugim telefonie postać pojawia się dopiero z pierwszym stanem gry.
    if (player && focus !== player) {
      focus = player;
      renderer.reset(focus);
    }
    exchange(dt);
    for (const event of world.events) {
      renderer.react(event, player, world.map);
      if (!player) continue;
      hud.react(event, player);
      playSound(event, player);
    }
    if (player) playSteps(player);
    if (player?.overheated && !wasOverheated) sound.overheat();
    wasOverheated = player?.overheated ?? false;
    world.events.length = 0;
    if (player) hud.update(world, player, input.kind, medkitWait);
    minimap.draw(world);
    if (mirror && mirror.silence > 2 && !world.over) hud.say(t({ pl: 'Czekam na drugi telefon…', en: 'Waiting for the other phone…' }), guest?.describe());
  }
  const { player } = world;
  if (!player && !focus.alive) focus = world.fighters.find((fighter) => fighter.alive) ?? focus;
  if (world.over && player && resultsIn > 0) {
    resultsIn -= dt;
    if (resultsIn <= 0) {
      hud.root.hidden = true;
      const bonus = payForMatch(player);
      menu.results(world, player, guest !== null, { earned, bonus });
    }
  }
  if (!mirror || player) renderer.draw(world, focus, player, dt, paused && !host && !guest);
}

let last = performance.now();
let measured = 0;
let measuredSince = last;
/** Co 120 klatek sprawdza, czy telefon nadąża. */
function watchSpeed(now: number): void {
  if (++measured < 120) return;
  const average = (now - measuredSince) / measured;
  // Bardzo długie klatki to raczej gra w tle niż wolny telefon.
  if (average > 24 && average < 200) renderer.lowerQuality();
  measured = 0;
  measuredSince = now;
}

function frame(now: number): void {
  // Najpierw zamawia następną klatkę, więc błąd w jednej nie zatrzyma całej gry.
  requestAnimationFrame(frame);
  watchSpeed(now);
  // Po dłuższej przerwie gra nie nadrabia straconego czasu.
  step(Math.min(0.04, (now - last) / 1000));
  last = now;
}

document.documentElement.lang = settings.language;
renderer.reset(focus);
menu.title();
requestAnimationFrame((now) => {
  last = now;
  frame(now);
  // Pierwsza klatka się narysowała, więc ta wersja działa.
  confirmStarted();
});
watchForUpdates((found) => menu.offerUpdate(found));

if (import.meta.env.DEV) Object.assign(window, { game: { input, get world() { return world; }, get host() { return host; }, step, renderer, menu } });
