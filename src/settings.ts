import { gunCode, type GunId, type ModId } from './game/guns.ts';

/** Wybory gracza zapamiętane w telefonie. */
export type TimeOfDay = 'day' | 'night';
export type ModeId = 'deathmatch' | 'team' | 'survival';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type RoundLength = 'short' | 'normal' | 'long';
/**
 * `edge`: strzela, gdy czerwona gałka jest mocno wychylona. `button`: jedno naciśnięcie przycisku to jeden strzał.
 * `auto`: strzela sam, gdy laser trafi we wroga.
 */
export type FireMode = 'edge' | 'button' | 'auto';
/** Widok prosto z góry albo z ukosa, w którym ściany i ludziki mają wysokość. */
export type ViewMode = 'iso' | 'top';
/** Plamy po trafionych: czerwone, w kolorze ubrania jak farba albo żadne. */
export type Stains = 'red' | 'paint' | 'off';

/** Kupiona broń: wszystkie jej dodatki i te, które są teraz założone. */
export interface OwnedGun {
  mods: ModId[];
  on: ModId[];
}

export interface Settings {
  language: 'pl' | 'en';
  /** Imię widoczne dla innych w grze razem. */
  name: string;
  sound: boolean;
  fire: FireMode;
  view: ViewMode;
  stains: Stains;
  map: string;
  time: TimeOfDay;
  mode: ModeId;
  difficulty: Difficulty;
  opponents: number;
  length: RoundLength;
  /** Najdalsza fala w trybie Przetrwanie, osobno dla każdej mapy. */
  bestWave: Record<string, number>;
  money: number;
  gun: GunId;
  guns: Partial<Record<GunId, OwnedGun>>;
}

const KEY = 'alusshooting.settings';

const defaults: Settings = {
  language: globalThis.navigator?.language?.startsWith('pl') === false ? 'en' : 'pl',
  name: '',
  sound: true,
  fire: 'edge',
  view: 'iso',
  stains: 'red',
  map: 'house',
  time: 'night',
  mode: 'deathmatch',
  difficulty: 'easy',
  opponents: 3,
  length: 'normal',
  bestWave: {},
  money: 0,
  gun: 'pistol',
  guns: { pistol: { mods: [], on: [] } },
};

function load(): Settings {
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return { ...defaults };
  }
}

export const settings = load();

export function change(values: Partial<Settings>): void {
  Object.assign(settings, values);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Bez zapisu gra działa dalej, tylko nie pamięta wyborów.
  }
}

/** Numer wybranej broni razem z założonymi dodatkami. */
export function chosenGun(): number {
  return gunCode(settings.gun, settings.guns[settings.gun]?.on);
}
