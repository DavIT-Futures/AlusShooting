import '@fontsource/russo-one/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import './style.css';
import { createWorld, update, type Fighter, type World, type WorldEvent } from './game/world.ts';
import { MAPS } from './game/maps.ts';
import { Hud } from './hud.ts';
import { Input } from './input.ts';
import { Menu } from './menu.ts';
import { change, settings } from './settings.ts';
import { sound } from './sound.ts';
import { confirmStarted, watchForUpdates } from './updates.ts';
import { Renderer } from './view/renderer.ts';

const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const canvas = find('#view') as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const hud = new Hud(find('#hud'));

let world: World = demo();
let focus: Fighter = world.fighters[0]!;
let paused = false;
let resultsIn = 0;

const menu = new Menu(find('#menu'), { play, resume, quit });
const input = new Input(find('#hud'), find('.stick.move'), find('.stick.aim'), { light: toggleLight, pause: togglePause });

/** W tle menu na losowej mapie grają same boty. */
function demo(): World {
  const map = MAPS[Math.floor(Math.random() * MAPS.length)]!;
  const result = createWorld({ map: map.id, time: 'night', mode: 'deathmatch', difficulty: 'normal', opponents: 6 }, false);
  result.timeLeft = result.goal = Infinity;
  return result;
}

function begin(next: World): void {
  world = next;
  focus = next.player ?? next.fighters[0]!;
  paused = false;
  resultsIn = 1.6;
  renderer.reset(focus);
  input.clear();
}

function play(): void {
  begin(createWorld({ map: settings.map, time: settings.time, mode: settings.mode, difficulty: settings.difficulty, opponents: settings.opponents }));
  hud.start();
  hud.root.hidden = false;
  menu.close();
}

function quit(): void {
  hud.root.hidden = true;
  begin(demo());
  menu.title();
}

function pause(): void {
  if (!world.player || paused || world.over) return;
  paused = true;
  input.clear();
  menu.pause();
}

function resume(): void {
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

function press(selector: string, action: () => void): void {
  // Przycisk działa od razu po dotknięciu i nie rusza gałek pod spodem.
  find(selector).addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    action();
  });
}
press('.round.light', toggleLight);
press('.round.reload', () => input.reload());
press('.round.pause', togglePause);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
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

function playSound(event: WorldEvent, player: Fighter): void {
  switch (event.type) {
    case 'shot': {
      const distance = Math.hypot(event.x - player.x, event.y - player.y);
      sound.shot(Math.max(0, 1 - distance / 1100) ** 1.5);
      break;
    }
    case 'hit':
      if (event.target === player) sound.hurt();
      else if (event.by === player) sound.hit();
      break;
    case 'out':
      if (event.target === player) sound.down();
      else if (event.by === player) sound.out();
      break;
    case 'reload':
      if (event.by === player) sound.reload();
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

function step(dt: number): void {
  const { player } = world;
  if (!paused) {
    if (player?.alive) input.apply(world, player, (x, y) => renderer.toWorld(x, y));
    update(world, dt);
    for (const event of world.events) {
      renderer.react(event, player);
      if (!player) continue;
      hud.react(event, player);
      playSound(event, player);
    }
    world.events.length = 0;
    if (player) hud.update(world, player);
  }
  if (!player && !focus.alive) focus = world.fighters.find((fighter) => fighter.alive) ?? focus;
  if (world.over && player && resultsIn > 0) {
    resultsIn -= dt;
    if (resultsIn <= 0) {
      hud.root.hidden = true;
      menu.results(world, player);
    }
  }
  renderer.draw(world, focus, player, dt, paused);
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
  watchSpeed(now);
  // Po dłuższej przerwie gra nie nadrabia straconego czasu.
  step(Math.min(0.04, (now - last) / 1000));
  last = now;
  requestAnimationFrame(frame);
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

if (import.meta.env.DEV) Object.assign(window, { game: { get world() { return world; }, step, renderer, menu } });
