import { Synth } from './synth.ts';

type Samples = Float32Array<ArrayBuffer>;

/** Nuta jak z małego dzwonka. */
function bell(synth: Synth, at: number, pitch: number, volume: number, fade: number): void {
  synth.tone(at, volume, pitch, pitch, fade, 0.002).tone(at, volume * 0.35, pitch * 2.01, pitch * 2.01, fade * 0.6, 0.002).tone(at, volume * 0.15, pitch * 3.9, pitch * 3.9, fade * 0.25, 0.001);
}

const melody = (notes: number[], gap: number, fade: number, peak: number): Samples => {
  const synth = new Synth(notes.length * gap + fade * 5);
  notes.forEach((note, i) => bell(synth, i * gap, note, 1, fade));
  return synth.finish(peak);
};

/** Ile różnych wersji ma dźwięk, który często się powtarza. */
export const VERSIONS: Partial<Record<EffectId, number>> = { brick: 4, plank: 4, soft: 4, hard: 4, wood: 4, metal: 4, hit: 3, armor: 3, crumble: 2 };

export type EffectId = keyof typeof EFFECTS;

/** Wszystkie dźwięki poza bronią. `seed` daje kolejne, trochę inne wersje. */
export const EFFECTS = {
  // Kula w mur: suchy trzask i sypiący się tynk.
  brick(seed: number): Samples {
    const synth = new Synth(0.3, seed);
    synth.punch(0, 0.0008, 0.7).hiss({ volume: 1.4, fade: 0.012, from: 2600 * synth.vary(0.25), to: 900, pass: 'band', sharp: 0.9 });
    for (let i = 0; i < 7; i++) synth.hiss({ at: 0.03 + synth.random() * 0.2, volume: 0.35 * synth.random(), fade: 0.005, from: 2500 + synth.random() * 3000, pass: 'band', sharp: 2 });
    return synth.finish(0.3);
  },
  plank(seed: number): Samples {
    const synth = new Synth(0.22, seed);
    const pitch = 330 * synth.vary(0.2);
    synth.punch(0, 0.001, 0.7).tone(0, 1, pitch, pitch * 0.9, 0.022).tone(0, 0.6, pitch * 2.4, pitch * 2.3, 0.012);
    synth.hiss({ volume: 1.2, fade: 0.01, from: 1900, to: 700, pass: 'band', sharp: 1.2 });
    return synth.finish(0.32);
  },
  /** Rozwala się cały kawałek ściany. */
  crumble(seed: number): Samples {
    const synth = new Synth(1.4, seed);
    synth.hiss({ volume: 1.4, rise: 0.02, fade: 0.2, from: 900, to: 180 }).tone(0, 0.9, 90, 42, 0.14);
    for (let i = 0; i < 26; i++) {
      const at = 0.02 + synth.random() ** 1.6 * 1;
      const size = synth.random();
      synth.hiss({ at, volume: (1.3 - at) * (0.4 + size * 0.7), fade: 0.008 + size * 0.02, from: 2400 - size * 1900, pass: 'band', sharp: 1.6 });
    }
    return synth.finish(0.62);
  },

  explosion(): Samples {
    const synth = new Synth(2.6, 3);
    synth.punch(0, 0.004, 1.8).hiss({ volume: 1.2, fade: 0.012, from: 5000, pass: 'high' });
    synth.hiss({ volume: 2, fade: 0.2, from: 2600, to: 160, slide: 0.12 }).tone(0, 1.5, 120, 30, 0.28, 0.002, 0.15);
    synth.drive(5).echo([0.07, 0.13, 0.21, 0.34], 0.4, 700);
    synth.hiss({ at: 0.04, volume: 0.9, rise: 0.08, fade: 0.5, from: 700, to: 120, slide: 0.5 });
    // Spadające kawałki.
    for (let i = 0; i < 30; i++) synth.hiss({ at: 0.35 + synth.random() * 1.5, volume: 0.14 * synth.random(), fade: 0.01, from: 900 + synth.random() * 3000, pass: 'band', sharp: 2 });
    return synth.finish(1);
  },
  smoke(): Samples {
    const synth = new Synth(2.2, 4);
    synth.clank(0, 0.4, 1500, 0.02).tone(0, 0.8, 160, 80, 0.04);
    synth.hiss({ at: 0.03, volume: 0.9, rise: 0.09, fade: 0.55, from: 4200, to: 1800, slide: 0.7, pass: 'band', sharp: 0.6 });
    return synth.finish(0.42);
  },
  /** Huk, po którym piszczy w uszach. */
  flash(): Samples {
    const synth = new Synth(2.6, 6);
    synth.punch(0, 0.0009, 1.8).hiss({ volume: 2, fade: 0.05, from: 9000, to: 900 }).tone(0, 0.9, 240, 90, 0.05);
    synth.drive(5).echo([0.03, 0.06], 0.3, 2500);
    synth.tone(0.05, 0.13, 3150, 3130, 0.8, 0.15).tone(0.05, 0.06, 4730, 4700, 0.5, 0.15);
    return synth.finish(0.9);
  },
  toss(): Samples {
    const synth = new Synth(0.5, 7);
    // Zawleczka i machnięcie ręką.
    synth.clank(0, 0.5, 3600, 0.03).scrape(0.07, 0.2, 0.9, 500, 1500);
    return synth.finish(0.26);
  },

  hit(seed: number): Samples {
    const synth = new Synth(0.16, seed);
    synth.hiss({ volume: 1.4, fade: 0.014, from: 1500 * synth.vary(0.15), to: 500 }).tone(0, 0.9, 260, 120, 0.02).tone(0, 0.3, 1500, 1300, 0.012);
    return synth.finish(0.34);
  },
  armor(seed: number): Samples {
    const synth = new Synth(0.4, seed);
    synth.clank(0, 0.8, 1750 * synth.vary(0.06), 0.06).hiss({ volume: 0.7, fade: 0.015, from: 900 });
    return synth.finish(0.34);
  },
  head(): Samples {
    const synth = new Synth(0.7, 8);
    synth.hiss({ volume: 1.1, fade: 0.014, from: 2400, to: 600 }).clank(0.004, 0.5, 2300, 0.05);
    bell(synth, 0.05, 1568, 0.6, 0.12);
    return synth.finish(0.4);
  },
  hurt(): Samples {
    const synth = new Synth(0.35, 9);
    synth.tone(0, 1.4, 170, 62, 0.06).hiss({ volume: 0.8, fade: 0.035, from: 900, to: 250 }).drive(2.5);
    return synth.finish(0.5);
  },
  down(): Samples {
    const synth = new Synth(1.3, 10);
    synth.tone(0, 1, 330, 70, 0.32, 0.01, 0.25).tone(0, 0.5, 333, 69, 0.32, 0.01, 0.25);
    return synth.finish(0.5);
  },
  /** Ludzik upada na ziemię. */
  fall(): Samples {
    const synth = new Synth(0.5, 15);
    synth.tone(0, 1.3, 125, 50, 0.06).hiss({ volume: 1, fade: 0.05, from: 900, to: 220 });
    return synth.clank(0.07, 0.25, 1500, 0.02).hiss({ at: 0.1, volume: 0.4, fade: 0.03, from: 700 }).finish(0.4);
  },
  /** Syk przegrzanej lufy. */
  overheat(): Samples {
    const synth = new Synth(1.6, 16);
    synth.clank(0, 0.5, 1300, 0.03).clank(0.07, 0.3, 1700, 0.02);
    return synth.hiss({ at: 0.03, volume: 0.9, rise: 0.05, fade: 0.38, from: 6500, to: 3000, slide: 0.6, pass: 'band', sharp: 0.7 }).finish(0.34);
  },
  out: () => melody([784, 1175], 0.075, 0.1, 0.3),
  heal(): Samples {
    const synth = new Synth(1, 11);
    synth.scrape(0, 0.16, 0.35, 1800, 3600);
    [523, 659, 880].forEach((note, i) => bell(synth, 0.16 + i * 0.08, note, 0.6, 0.12));
    return synth.finish(0.3);
  },

  // Kroki na różnych podłogach.
  soft(seed: number): Samples {
    const synth = new Synth(0.2, seed);
    for (let i = 0; i < 4; i++) synth.hiss({ at: i * 0.018 * synth.vary(0.4), volume: 0.5 + synth.random() * 0.5, rise: 0.006, fade: 0.012, from: 1500 * synth.vary(0.3), pass: 'band', sharp: 0.7 });
    return synth.tone(0, 0.35, 110, 70, 0.025).finish(0.13);
  },
  hard(seed: number): Samples {
    const synth = new Synth(0.14, seed);
    synth.hiss({ volume: 1, fade: 0.008, from: 1600 * synth.vary(0.15), to: 600, pass: 'band', sharp: 1 }).tone(0, 0.7, 170, 95, 0.016);
    return synth.hiss({ at: 0.035, volume: 0.35, fade: 0.012, from: 2600, pass: 'band' }).finish(0.13);
  },
  wood(seed: number): Samples {
    const synth = new Synth(0.18, seed);
    const pitch = 185 * synth.vary(0.12);
    return synth.tone(0, 1, pitch, pitch * 0.85, 0.028).tone(0, 0.4, pitch * 2.7, pitch * 2.6, 0.013).hiss({ volume: 0.6, fade: 0.008, from: 1100, pass: 'band' }).finish(0.15);
  },
  metal(seed: number): Samples {
    const synth = new Synth(0.28, seed);
    return synth.clank(0, 0.5, 620 * synth.vary(0.08), 0.04).tone(0, 0.8, 150, 90, 0.025).finish(0.13);
  },

  light: (): Samples => new Synth(0.1, 12).clank(0, 0.6, 2900, 0.006).clank(0.028, 0.35, 2300, 0.007).finish(0.2),
  tap(): Samples {
    const synth = new Synth(0.09, 13);
    return synth.tone(0, 1, 760, 640, 0.012).hiss({ volume: 0.4, fade: 0.004, from: 2400, pass: 'band' }).finish(0.18);
  },
  /** Brzęk monet. */
  money(): Samples {
    const synth = new Synth(0.7, 14);
    [0, 0.06, 0.1, 0.17].forEach((at, i) => synth.clank(at, 0.5 - i * 0.07, 3100 * synth.vary(0.12), 0.07));
    bell(synth, 0.1, 2093, 0.35, 0.12);
    return synth.finish(0.26);
  },
  wave: () => melody([330, 440, 554], 0.13, 0.16, 0.34),
  win: () => melody([523, 659, 784, 1047, 1319], 0.13, 0.22, 0.36),
  lose: () => melody([392, 330, 262, 196], 0.21, 0.24, 0.34),
} satisfies Record<string, (seed: number) => Samples>;
