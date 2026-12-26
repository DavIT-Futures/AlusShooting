import type { Gun, GunId, GunType } from '../game/guns.ts';
import { Synth } from './synth.ts';

/** Co słychać po strzale, gdy broń trzeba przeładować ręcznie. */
type Hand = 'pump' | 'bolt' | null;

interface Voice {
  /** Niskie uderzenie: wysokość w Hz i jak długo brzmi. */
  boom: number;
  boomFade: number;
  boomLevel: number;
  /** Barwa huku: środek pasma w Hz, jak bardzo je słychać i jak długo. Najbardziej odróżnia modele. */
  body: number;
  sharp: number;
  bodyFade: number;
  /** Ostry trzask na początku: jasność w Hz i siła. */
  crack: number;
  crackLevel: number;
  /** Drugi trzask, od pocisku szybszego niż dźwięk. */
  snap: number;
  /** Echo po strzale. */
  tail: number;
  tailLevel: number;
  drive: number;
  /** Stuk zamka: po ilu sekundach, jak wysoki i jak głośny. */
  action: [delay: number, pitch: number, level: number];
  hand: Hand;
  /** Warczenie silnika, w Hz. */
  motor: number;
  loud: number;
}

const COMMON: Record<GunType, Voice> = {
  pistol: { boom: 170, boomFade: 0.035, boomLevel: 0.6, body: 1150, sharp: 1.1, bodyFade: 0.03, crack: 5200, crackLevel: 0.9, snap: 0, tail: 0.11, tailLevel: 0.16, drive: 2.6, action: [0.045, 2600, 0.12], hand: null, motor: 0, loud: 0.62 },
  smg: { boom: 190, boomFade: 0.022, boomLevel: 0.45, body: 1400, sharp: 1.4, bodyFade: 0.02, crack: 5600, crackLevel: 0.75, snap: 0, tail: 0.07, tailLevel: 0.12, drive: 2.4, action: [0.028, 2300, 0.18], hand: null, motor: 0, loud: 0.55 },
  shotgun: { boom: 88, boomFade: 0.1, boomLevel: 1.1, body: 480, sharp: 0.8, bodyFade: 0.075, crack: 3000, crackLevel: 0.8, snap: 0, tail: 0.26, tailLevel: 0.3, drive: 4, action: [0.06, 1500, 0.1], hand: null, motor: 0, loud: 0.92 },
  rifle: { boom: 125, boomFade: 0.05, boomLevel: 0.75, body: 850, sharp: 1, bodyFade: 0.04, crack: 6500, crackLevel: 1.1, snap: 0.5, tail: 0.17, tailLevel: 0.2, drive: 3.2, action: [0.04, 1900, 0.12], hand: null, motor: 0, loud: 0.72 },
  sniper: { boom: 82, boomFade: 0.11, boomLevel: 1, body: 620, sharp: 0.8, bodyFade: 0.065, crack: 7500, crackLevel: 1.3, snap: 0.9, tail: 0.42, tailLevel: 0.36, drive: 4.2, action: [0.05, 1500, 0.06], hand: null, motor: 0, loud: 0.95 },
  heavy: { boom: 105, boomFade: 0.05, boomLevel: 0.95, body: 650, sharp: 1, bodyFade: 0.045, crack: 5200, crackLevel: 1, snap: 0.45, tail: 0.15, tailLevel: 0.2, drive: 3.8, action: [0.035, 1250, 0.2], hand: null, motor: 0, loud: 0.8 },
};

/** Czym każdy model różni się od zwyczajnej broni swojego typu. */
const OWN: Record<GunId, Partial<Voice>> = {
  // Suchy, krótki trzask plastikowej broni.
  pistol: { body: 1450, bodyFade: 0.024, crack: 5800, tail: 0.09 },
  beretta: { body: 1150, sharp: 1.7, action: [0.05, 3300, 0.22] },
  // Wolny i ciężki nabój .45: głuche, niskie uderzenie.
  colt: { boom: 125, boomFade: 0.055, boomLevel: 1, body: 720, bodyFade: 0.042, crack: 3400, action: [0.06, 2100, 0.2], loud: 0.68 },
  // Rewolwer nie ma zamka, za to długo dzwoni po całej okolicy.
  revolver: { boom: 115, boomFade: 0.06, boomLevel: 0.85, body: 1700, sharp: 1.2, bodyFade: 0.045, crack: 7200, crackLevel: 1.3, tail: 0.27, tailLevel: 0.28, drive: 3.4, action: [0, 0, 0], loud: 0.8 },
  burst: { body: 1800, sharp: 1.8, bodyFade: 0.017, crack: 6800, tail: 0.06, action: [0.03, 3600, 0.24], loud: 0.56 },
  magnum: { boom: 78, boomFade: 0.1, boomLevel: 1.2, body: 560, bodyFade: 0.06, crack: 5000, crackLevel: 1.2, tail: 0.3, tailLevel: 0.3, drive: 4.2, action: [0.075, 1700, 0.25], loud: 0.9 },

  // Głośny, blaszany zamek Uzi.
  uzi: { body: 950, sharp: 1.5, bodyFade: 0.024, crack: 4200, action: [0.036, 1450, 0.42] },
  smg: { body: 1500, bodyFade: 0.016, crack: 4800, crackLevel: 0.6, tail: 0.055, action: [0.03, 2700, 0.14], loud: 0.52 },
  mac: { boom: 145, boomLevel: 0.7, body: 760, sharp: 1.9, bodyFade: 0.016, crack: 3600, tail: 0.05, action: [0.022, 1900, 0.32], loud: 0.58 },
  mp7: { boom: 230, body: 2300, sharp: 1.3, bodyFade: 0.015, crack: 8500, crackLevel: 1, snap: 0.4, tail: 0.08, action: [0.026, 3500, 0.13] },
  p90: { boom: 210, body: 1900, sharp: 2.4, bodyFade: 0.018, crack: 7600, snap: 0.3, tail: 0.1, action: [0.03, 4200, 0.2] },

  // Obie lufy naraz: samo grzmotnięcie, bez żadnego zamka.
  sawed: { boom: 66, boomFade: 0.15, boomLevel: 1.4, body: 360, bodyFade: 0.1, crack: 2600, crackLevel: 1, tail: 0.36, tailLevel: 0.38, drive: 5.5, action: [0, 0, 0], loud: 1 },
  shotgun: { hand: 'pump' },
  spas: { boom: 74, boomFade: 0.12, body: 780, sharp: 2.4, crack: 3800, action: [0.07, 1100, 0.35] },
  benelli: { boom: 100, boomFade: 0.075, body: 980, sharp: 1.8, bodyFade: 0.055, crack: 4600, tail: 0.19, action: [0.055, 2200, 0.3], loud: 0.88 },
  auto: { boom: 112, boomFade: 0.06, boomLevel: 1.3, body: 400, sharp: 1.6, bodyFade: 0.045, crack: 2200, tail: 0.13, action: [0.09, 850, 0.4], loud: 0.86 },

  famas: { boom: 150, body: 1350, sharp: 1.3, bodyFade: 0.026, crack: 8800, tail: 0.12, action: [0.03, 2800, 0.2] },
  ar: { boom: 145, boomLevel: 0.6, body: 1350, sharp: 1.2, bodyFade: 0.032, crack: 7800, crackLevel: 1.2, snap: 0.65, action: [0.04, 2500, 0.14], loud: 0.7 },
  // AK ma niższy, chropowaty huk i wyraźny stuk ciężkiego zamka.
  rifle: { boom: 98, boomFade: 0.065, boomLevel: 1.1, body: 610, sharp: 1.3, bodyFade: 0.048, crack: 4400, crackLevel: 0.9, tail: 0.2, tailLevel: 0.24, drive: 4.4, action: [0.05, 1150, 0.36], loud: 0.8 },
  grot: { boom: 132, body: 760, sharp: 2.8, crack: 6900, tail: 0.15, action: [0.042, 1750, 0.25] },
  aug: { boom: 175, body: 1650, sharp: 2.4, bodyFade: 0.036, crack: 5000, crackLevel: 0.8, snap: 0.3, tail: 0.14, action: [0.036, 3200, 0.12], loud: 0.68 },
  scar: { boom: 80, boomFade: 0.08, boomLevel: 1.15, body: 860, sharp: 1.2, bodyFade: 0.052, crack: 6200, crackLevel: 1.3, snap: 0.7, tail: 0.27, tailLevel: 0.27, drive: 4, action: [0.055, 1500, 0.2], loud: 0.86 },

  kar: { boom: 96, body: 540, sharp: 2.6, bodyFade: 0.055, crack: 6000, tail: 0.36, hand: 'bolt', loud: 0.9 },
  m24: { boom: 92, boomFade: 0.08, body: 1080, sharp: 1.8, bodyFade: 0.045, crack: 8800, snap: 1.2, tail: 0.4, hand: 'bolt', loud: 0.9 },
  marksman: { boom: 104, boomFade: 0.075, body: 900, sharp: 3, bodyFade: 0.05, crack: 7000, tail: 0.3, tailLevel: 0.28, action: [0.06, 1300, 0.35], loud: 0.88 },
  sniper: { boom: 68, boomFade: 0.14, boomLevel: 1.2, body: 400, sharp: 1.2, crack: 8800, snap: 1.2, tail: 0.55, tailLevel: 0.42, hand: 'bolt', loud: 0.98 },
  barrett: { boom: 48, boomFade: 0.2, boomLevel: 1.7, body: 300, bodyFade: 0.11, crack: 5500, crackLevel: 1.6, snap: 1, tail: 0.62, tailLevel: 0.5, drive: 6.5, action: [0.11, 700, 0.4], loud: 1 },

  rpk: { boom: 92, body: 1080, sharp: 3, bodyFade: 0.04, crack: 4700, drive: 4.2, action: [0.045, 1350, 0.32] },
  heavy: { boom: 84, boomFade: 0.065, boomLevel: 1.15, body: 430, sharp: 2, crack: 5600, action: [0.04, 950, 0.3], loud: 0.85 },
  m249: { boom: 135, boomFade: 0.035, boomLevel: 0.8, body: 1000, sharp: 1.4, bodyFade: 0.03, crack: 6600, tail: 0.12, action: [0.032, 2100, 0.38], loud: 0.75 },
  // Strzały zlewają się w jeden dźwięk darcia materiału.
  mg42: { boom: 118, boomFade: 0.03, boomLevel: 1.1, body: 820, sharp: 2.2, bodyFade: 0.026, crack: 5000, crackLevel: 1.3, tail: 0.16, tailLevel: 0.25, drive: 5, action: [0.025, 1600, 0.2], loud: 0.85 },
  minigun: { boom: 155, boomFade: 0.024, boomLevel: 1, body: 440, sharp: 1.8, bodyFade: 0.024, crack: 3800, crackLevel: 0.8, snap: 0.2, tail: 0.13, tailLevel: 0.24, motor: 310, action: [0, 0, 0], loud: 0.78 },
};

const voiceOf = ({ id, type }: Pick<Gun, 'id' | 'type'>): Voice => ({ ...COMMON[type], ...OWN[id] });

/** Zamek czterotaktowy: w górę, do tyłu, do przodu, w dół. */
function bolt(synth: Synth, at: number, pitch: number): void {
  synth.clank(at, 0.13, pitch, 0.014).scrape(at + 0.05, 0.09, 0.14, 1500, 2600).clank(at + 0.15, 0.17, pitch * 0.8, 0.02);
  synth.scrape(at + 0.24, 0.08, 0.14, 2600, 1500).clank(at + 0.33, 0.2, pitch * 0.72, 0.022).clank(at + 0.4, 0.13, pitch * 1.1, 0.014);
}

function pump(synth: Synth, at: number): void {
  synth.scrape(at, 0.07, 0.2, 900, 2100).clank(at + 0.075, 0.26, 1050, 0.022);
  synth.scrape(at + 0.14, 0.06, 0.2, 2100, 1000).clank(at + 0.21, 0.32, 820, 0.028);
}

/** Jeden strzał. `seed` daje kolejne, trochę inne wersje. */
export function shotSound(gun: Pick<Gun, 'id' | 'type' | 'quiet' | 'every'>, seed: number): Float32Array<ArrayBuffer> {
  const voice = voiceOf(gun);
  const [delay, pitch, clank] = voice.action;
  const handAt = voice.hand === 'pump' ? 0.3 : 0.42;
  const byHand = voice.hand ? handAt + 0.55 : 0;

  if (gun.quiet) {
    // Tłumik zostawia dmuchnięcie i to, co stuka w samej broni.
    const synth = new Synth(Math.max(0.3, byHand), seed);
    const wide = Math.sqrt(voice.bodyFade / 0.03);
    synth.punch(0, 0.0012, 0.35).hiss({ volume: 1.5, fade: 0.022 * wide, from: voice.body * 1.5 + 500, to: 350, pass: 'band', sharp: 0.9 });
    synth.hiss({ volume: 0.5, rise: 0.004, fade: 0.05 * wide, from: 900, to: 300 }).tone(0, 0.35, voice.boom * 1.4, voice.boom * 0.8, 0.02);
    if (clank) synth.clank(delay, clank * 1.1 + 0.08, pitch);
    if (voice.hand === 'pump') pump(synth, handAt);
    if (voice.hand === 'bolt') bolt(synth, handAt, 1500);
    return synth.finish(0.2 + voice.loud * 0.12);
  }

  // Przy szybkiej serii następny strzał i tak zagłusza długie echo.
  const tail = Math.min(voice.tail, 0.08 + gun.every * 1.2);
  const synth = new Synth(Math.max(0.22 + tail * 4.5, byHand), seed);
  const body = voice.body * synth.vary(0.04);
  synth.punch(0, 0.045 / voice.boom, 0.9);
  synth.hiss({ volume: voice.crackLevel * 1.5, fade: 0.0045, from: voice.crack, pass: 'high' });
  synth.hiss({ volume: 1.5, fade: voice.bodyFade, from: body * 3.4, to: body * 0.9, slide: voice.bodyFade });
  // Drugie, wyższe pasmo słychać także z małego głośnika telefonu, który prawie nie gra basów.
  synth.hiss({ volume: 2.4, fade: voice.bodyFade * 1.2, from: body, to: body * 0.85, pass: 'band', sharp: voice.sharp * 2.2 });
  synth.hiss({ volume: 1.1, fade: voice.bodyFade * 0.7, from: body * 2.7, to: body * 2.3, pass: 'band', sharp: voice.sharp * 2.2 });
  synth.tone(0, voice.boomLevel * 0.6, voice.boom * 2.1, voice.boom * 0.62, voice.boomFade, 0.0015, voice.boomFade * 0.7);
  if (voice.snap) synth.punch(0.0065, 0.0003, voice.snap * 1.3).hiss({ at: 0.0065, volume: voice.snap, fade: 0.003, from: 7000, pass: 'high' });
  synth.drive(voice.drive);
  synth.echo([0.023 * synth.vary(0.1), 0.041 * synth.vary(0.1), 0.067 * synth.vary(0.1)], voice.tailLevel * 0.9, 1800);
  synth.hiss({ at: 0.012, volume: voice.tailLevel * 1.5, rise: 0.02, fade: tail, from: body * 1.7 + 400, to: 260, slide: tail * 0.8 });
  if (voice.motor) synth.tone(0, 0.1, voice.motor, voice.motor, 0.05, 0.01).tone(0, 0.06, voice.motor * 2.02, voice.motor * 2.02, 0.05, 0.01);
  if (clank) synth.clank(delay, clank, pitch);
  if (voice.hand === 'pump') pump(synth, handAt);
  if (voice.hand === 'bolt') bolt(synth, handAt, 1500);
  return synth.finish(voice.loud);
}

/** Całe przeładowanie. Kończy się wtedy, gdy znowu można strzelać. */
export function reloadSound(gun: Pick<Gun, 'id' | 'type' | 'reload' | 'magazine'>): Float32Array<ArrayBuffer> {
  const { id, type, reload } = gun;
  const synth = new Synth(reload + 0.15, 5);
  const pitch = Math.max(700, voiceOf(gun).action[1] || 1600);
  const end = reload - 0.06;
  if (id === 'sawed') {
    synth.clank(0.05, 0.6, 900, 0.03).scrape(0.12, 0.12, 0.2, 700, 1300);
    for (const at of [0.55, 0.8]) synth.scrape(at, 0.07, 0.3, 800, 1500).hiss({ at: at + 0.08, volume: 0.6, fade: 0.012, from: 700 });
    synth.clank(end - 0.05, 0.9, 620, 0.04);
  } else if (id === 'revolver') {
    synth.clank(0.05, 0.4, 2100, 0.02);
    // Łuski wypadają na podłogę.
    for (let i = 0; i < 6; i++) synth.clank(0.25 + i * 0.045 * synth.vary(0.3), 0.16, 3900 * synth.vary(0.15), 0.045);
    synth.hiss({ at: 0.75, volume: 0.7, fade: 0.018, from: 900 });
    for (let i = 0; i < 9; i++) synth.clank(end - 0.42 + i * 0.033, 0.13, 2900, 0.008);
    synth.clank(end - 0.05, 0.6, 1500, 0.03);
  } else if (type === 'shotgun' && id !== 'auto') {
    // Naboje wchodzą do rury po jednym.
    const shells = Math.min(8, gun.magazine);
    const room = (end - 0.35) / shells;
    for (let i = 0; i < shells; i++) {
      const at = 0.05 + i * room;
      synth.scrape(at, room * 0.4, 0.28, 700, 1500).clank(at + room * 0.45, 0.3 * synth.vary(0.25), 1300 * synth.vary(0.08), 0.014);
    }
    pump(synth, end - 0.24);
  } else {
    const heavy = type === 'heavy' || id === 'barrett';
    const low = heavy ? 0.7 : 1;
    if (type === 'heavy' && id !== 'rpk') {
      // Pokrywa w górę, taśma na miejsce, pokrywa w dół.
      synth.clank(0.06, 0.5, 900, 0.03);
      for (let i = 0; i < 14; i++) synth.clank(reload * 0.32 + i * 0.05 * synth.vary(0.2), 0.14 * synth.vary(0.4), 2600 * synth.vary(0.2), 0.012);
      synth.clank(reload * 0.68, 0.75, 700, 0.04);
    } else {
      synth.clank(0.05, 0.3, pitch * 1.2, 0.012).scrape(0.07, 0.1, 0.25, 1600 * low, 800 * low);
      synth.scrape(reload * 0.5, 0.09, 0.25, 800 * low, 1700 * low);
      synth.clank(reload * 0.5 + 0.1, 0.65, pitch * 0.75 * low, 0.022).hiss({ at: reload * 0.5 + 0.1, volume: 0.8, fade: 0.014, from: 600 * low });
    }
    synth.scrape(end - 0.24, 0.1, 0.3, 1100 * low, 2300 * low).clank(end - 0.13, 0.4, pitch * low, 0.018).clank(end - 0.02, 0.7, pitch * 0.8 * low, 0.024);
  }
  return synth.finish(0.32);
}
