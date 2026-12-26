import type { Gun } from './game/guns.ts';
import { settings } from './settings.ts';

/** Proste dźwięki tworzone w locie, bez plików. */
let context: AudioContext | null = null;
let hiss: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (!settings.sound) return null;
  try {
    context ??= new AudioContext();
  } catch {
    return null;
  }
  // Przeglądarka pozwala na dźwięk dopiero po dotknięciu ekranu.
  if (context.state === 'suspended' && !document.hidden) void context.resume();
  return context.state === 'running' ? context : null;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) void context?.suspend();
  else void context?.resume();
});
// Pierwsze dotknięcie odblokowuje dźwięk.
addEventListener('pointerdown', () => audio(), { passive: true });

function tone(from: number, to: number, seconds: number, type: OscillatorType, volume: number, delay = 0): void {
  const ctx = audio();
  if (!ctx || volume < 0.005) return;
  const start = ctx.currentTime + delay;
  const osc = new OscillatorNode(ctx, { type, frequency: from });
  const gain = new GainNode(ctx, { gain: 0 });
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + seconds);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + seconds);
}

function noise(seconds: number, volume: number, frequency: number): void {
  const ctx = audio();
  if (!ctx || volume < 0.005) return;
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const source = new AudioBufferSourceNode(ctx, { buffer: hiss });
  const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency });
  const gain = new GainNode(ctx, { gain: volume });
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(0, Math.random() * 0.2);
  source.stop(ctx.currentTime + seconds);
}

/** `near` od 0 do 1: jak blisko gracza powstał dźwięk. */
export const sound = {
  shot(near: number, gun: Gun): void {
    // Tłumik zostawia tylko ciche pyknięcie.
    if (gun.quiet) {
      noise(0.07, 0.2 * near, 1500);
      return;
    }
    // Krótki trzask, uderzenie i echo. Mocniejsza broń brzmi niżej i dłużej, a każdy strzał odrobinę inaczej.
    const heavy = gun.flash;
    const pitch = (0.92 + Math.random() * 0.16) / Math.sqrt(heavy);
    const loud = near * Math.min(1.3, 0.55 + heavy * 0.45);
    noise(0.05, 0.42 * loud, 6500 * near + 800);
    noise(Math.min(0.48, 0.2 * heavy + 0.05), 0.32 * loud, (700 + 1200 * near) * pitch);
    tone(190 * pitch, 42, 0.12 * heavy, 'triangle', 0.4 * loud);
  },
  /** Kula odłupuje tynk. */
  wall: (near: number) => noise(0.06, 0.13 * near, 1800 + Math.random() * 1500),
  crumble: (near: number) => noise(0.45, 0.6 * near, 420),
  money: () => {
    tone(1320, 1320, 0.05, 'square', 0.06);
    tone(1760, 1760, 0.12, 'square', 0.06, 0.06);
  },
  head: () => {
    tone(1500, 1500, 0.06, 'square', 0.09);
    tone(2250, 2100, 0.16, 'triangle', 0.22, 0.05);
  },
  toss: () => noise(0.12, 0.16, 1400),
  /** `kind`: 0 wybuchowy, 1 dymny, 2 oślepiający. */
  blast(kind: number, near: number): void {
    if (kind === 1) return noise(0.45, 0.35 * near, 2600);
    noise(kind === 0 ? 0.5 : 0.3, 0.9 * near, kind === 0 ? 500 + 900 * near : 5000);
    tone(kind === 0 ? 110 : 320, kind === 0 ? 26 : 60, kind === 0 ? 0.7 : 0.25, 'triangle', 0.8 * near);
    if (kind === 2) tone(3100, 2900, 1.6, 'sine', 0.09 * near, 0.1);
  },
  hit: () => tone(1150, 900, 0.05, 'square', 0.09),
  /** Kula w hełm albo kamizelkę. */
  armor: () => {
    tone(2600, 1700, 0.07, 'triangle', 0.16);
    noise(0.05, 0.12, 3500);
  },
  hurt: () => tone(190, 70, 0.16, 'sawtooth', 0.16),
  out: () => {
    tone(660, 660, 0.07, 'square', 0.1);
    tone(990, 990, 0.13, 'square', 0.1, 0.07);
  },
  down: () => tone(420, 60, 0.6, 'triangle', 0.3),
  reload: () => {
    noise(0.04, 0.3, 3000);
    tone(1500, 700, 0.04, 'square', 0.05, 0.9);
  },
  heal: () => tone(420, 1050, 0.25, 'triangle', 0.25),
  light: () => noise(0.025, 0.4, 5000),
  tap: () => tone(620, 780, 0.05, 'square', 0.05),
  wave: () => [330, 440, 554].forEach((f, i) => tone(f, f, 0.16, 'square', 0.08, i * 0.13)),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.25, 'square', 0.09, i * 0.15)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.22, i * 0.22)),
};
