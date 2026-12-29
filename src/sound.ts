import { EFFECTS, VERSIONS, type EffectId } from './audio/effects.ts';
import { reloadSound, shotSound } from './audio/shots.ts';
import { RATE } from './audio/synth.ts';
import type { Gun } from './game/guns.ts';
import type { Block, Floor } from './game/maps.ts';
import { settings } from './settings.ts';

/** Dźwięki powstają w telefonie, bez plików: każdy liczy się raz, a potem gra z pamięci. */
let context: AudioContext | null = null;
let output: AudioNode | null = null;
const ready = new Map<string, AudioBuffer>();
const waiting: (() => void)[] = [];

const SHOT_VERSIONS = 3;
/** Więcej naraz i tak zlewa się w hałas, a telefon by nie nadążał. */
const MOST_VOICES = 26;
/** Tyle strzałów jednej postaci może wybrzmiewać naraz. */
const MOST_SHOTS = 4;
const TOO_QUIET = 0.02;

function audio(): AudioContext | null {
  if (!settings.sound) return null;
  try {
    context ??= new AudioContext();
  } catch {
    return null;
  }
  // Przeglądarka pozwala na dźwięk dopiero po dotknięciu ekranu.
  if (context.state === 'suspended' && !document.hidden) void context.resume();
  if (context.state !== 'running') return null;
  if (!output) {
    // Kilka strzałów naraz nie może trzeszczeć, więc całość jest lekko ściśnięta.
    const squeeze = new DynamicsCompressorNode(context, { threshold: -16, knee: 14, ratio: 9, attack: 0.002, release: 0.14 });
    squeeze.connect(new GainNode(context, { gain: 0.95 })).connect(context.destination);
    output = squeeze;
    prepareEffects();
  }
  return context;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) void context?.suspend();
  else void context?.resume();
});
// Pierwsze dotknięcie odblokowuje dźwięk.
addEventListener('pointerdown', () => audio(), { passive: true });

function bufferOf(key: string, make: () => Float32Array<ArrayBuffer>): AudioBuffer {
  let buffer = ready.get(key);
  if (!buffer) {
    const samples = make();
    buffer = new AudioBuffer({ length: samples.length, sampleRate: RATE });
    buffer.copyToChannel(samples, 0);
    ready.set(key, buffer);
  }
  return buffer;
}

const effectBuffer = (id: EffectId, version: number) => bufferOf(`${id} ${version}`, () => EFFECTS[id](version + 1));
const shotBuffer = (gun: Gun, version: number) => bufferOf(`${gun.id} ${gun.quiet} ${version}`, () => shotSound(gun, version + 1));
const reloadBuffer = (gun: Gun) => bufferOf(`reload ${gun.id} ${gun.magazine}`, () => reloadSound(gun));

/** Liczy dźwięki po jednym w wolnych chwilach, żeby gra się nie zacinała. */
function later(job: () => void): void {
  waiting.push(job);
  if (waiting.length === 1) setTimeout(work, 30);
}

function work(): void {
  waiting[0]?.();
  waiting.shift();
  if (waiting.length > 0) setTimeout(work, 30);
}

function prepareEffects(): void {
  for (const id of Object.keys(EFFECTS) as EffectId[]) {
    for (let version = 0; version < (VERSIONS[id] ?? 1); version++) later(() => effectBuffer(id, version));
  }
}

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  owner: unknown;
}
let voices: Voice[] = [];

function hush(voice: Voice, seconds: number): void {
  const now = context!.currentTime;
  voices = voices.filter((one) => one !== voice);
  voice.gain.gain.setTargetAtTime(0, now, seconds / 4);
  voice.source.stop(now + seconds);
}

interface Playing {
  /** Jak blisko gracza, od 0 do 1. Daleki dźwięk jest cichszy i stłumiony. */
  near?: number;
  /** Strona, od -1 (lewa) do 1 (prawa). */
  side?: number;
  volume?: number;
  rate?: number;
  delay?: number;
  owner?: unknown;
}

function play(pick: () => AudioBuffer, { near = 1, side = 0, volume = 1, rate = 1, delay = 0, owner = null }: Playing = {}): void {
  const ctx = audio();
  if (!ctx || near * volume < TOO_QUIET) return;
  if (voices.length >= MOST_VOICES) hush(voices[0]!, 0.03);
  const source = new AudioBufferSourceNode(ctx, { buffer: pick(), playbackRate: rate });
  const gain = new GainNode(ctx, { gain: near * volume });
  let last: AudioNode = source.connect(gain);
  if (near < 0.95) last = last.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 700 + 13000 * near ** 1.5, Q: 0 }));
  if (side) last = last.connect(new StereoPannerNode(ctx, { pan: Math.max(-0.8, Math.min(0.8, side)) }));
  last.connect(output!);
  source.start(ctx.currentTime + delay);
  const voice = { source, gain, owner };
  voices.push(voice);
  source.onended = () => {
    voices = voices.filter((one) => one !== voice);
    last.disconnect();
  };
}

const any = (count: number) => Math.floor(Math.random() * count);
const effect = (id: EffectId, playing?: Playing) => play(() => effectBuffer(id, any(VERSIONS[id] ?? 1)), playing);
const simple = (id: EffectId) => () => effect(id);

const STEPS: Record<Floor, EffectId> = {
  wood: 'wood', tiles: 'hard', carpet: 'soft', grass: 'soft', concrete: 'hard', road: 'hard', pavement: 'hard', dirt: 'soft', metal: 'metal', sand: 'soft',
};

const PREVIEW = 'preview';
const RELOAD = 'reload';

function stopAll(owner: unknown): void {
  for (const voice of voices.filter((one) => one.owner === owner)) hush(voice, 0.05);
}

/** `near` od 0 do 1: jak blisko gracza powstał dźwięk, a `side` od -1 do 1: z której strony ekranu. */
export const sound = {
  /** Zawczasu liczy dźwięki broni, które są w tym meczu. */
  prepare(guns: Iterable<Gun>): void {
    for (const gun of new Set(guns)) {
      for (let version = 0; version < SHOT_VERSIONS; version++) later(() => shotBuffer(gun, version));
      later(() => reloadBuffer(gun));
    }
  },
  shot(near: number, side: number, gun: Gun, owner: unknown): void {
    const before = voices.filter((voice) => voice.owner === owner);
    if (before.length >= MOST_SHOTS) hush(before[0]!, 0.04);
    play(() => shotBuffer(gun, any(SHOT_VERSIONS)), { near, side, rate: 0.97 + Math.random() * 0.06, owner });
  },
  /** W Zbrojowni: krótka seria z broni automatycznej albo jeden strzał. */
  preview(gun: Gun): void {
    stopAll(PREVIEW);
    const shots = gun.every < 0.16 ? Math.round(0.45 / gun.every) : 1;
    for (let i = 0; i < shots; i++) play(() => shotBuffer(gun, i % SHOT_VERSIONS), { delay: i * gun.every, volume: 0.7, owner: PREVIEW });
  },
  reload(gun: Gun): void {
    stopAll(RELOAD);
    play(() => reloadBuffer(gun), { owner: RELOAD });
  },
  /** Kula trafia w przeszkodę. */
  wall: (near: number, side: number, block: Block) => effect(block === 'wall' ? 'brick' : 'plank', { near, side, rate: 0.9 + Math.random() * 0.2 }),
  crumble: (near: number, side: number) => effect('crumble', { near, side }),
  step: (near: number, side: number, floor: Floor) => effect(STEPS[floor], { near, side, rate: 0.92 + Math.random() * 0.16 }),
  /** `kind`: 0 wybuchowy, 1 dymny, 2 oślepiający. */
  blast: (kind: number, near: number, side: number) => effect(kind === 0 ? 'explosion' : kind === 1 ? 'smoke' : 'flash', { near, side }),
  down(): void {
    stopAll(RELOAD);
    effect('down');
  },
  /** `delay` to czas do uderzenia o ziemię. */
  fall: (near: number, side: number, delay: number) => effect('fall', { near, side, delay }),
  overheat: simple('overheat'),
  money: simple('money'),
  head: simple('head'),
  toss: simple('toss'),
  hit: simple('hit'),
  /** Kula w hełm albo kamizelkę. */
  armor: simple('armor'),
  hurt: simple('hurt'),
  out: simple('out'),
  heal: simple('heal'),
  light: simple('light'),
  tap: simple('tap'),
  wave: simple('wave'),
  win: simple('win'),
  lose: simple('lose'),
};
