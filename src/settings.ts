import { HELMET, VEST } from './game/gear.ts';
import { styleCode, type SkinKind } from './game/skins.ts';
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
/** Jak wysoko nad ziemią jest kamera w widoku z ukosa. */
export type Tilt = 'low' | 'middle' | 'high';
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
  /** Przybliżenie kamery, róg mapy, z którego patrzy, i jej wysokość. */
  zoom: number;
  turn: number;
  tilt: Tilt;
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
  medkits: number;
  helmet: boolean;
  vest: boolean;
  /** Założony strój, czapka i skórka broni oraz wszystko, co już kupione, na przykład „hat bunny”. */
  outfit: string;
  hat: string;
  paint: string;
  skins: string[];
}

const KEY = 'alusshooting.settings';

const defaults: Settings = {
  language: globalThis.navigator?.language?.startsWith('pl') === false ? 'en' : 'pl',
  name: '',
  sound: true,
  fire: 'edge',
  view: 'iso',
  zoom: 1,
  turn: 0,
  tilt: 'middle',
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
  medkits: 0,
  helmet: false,
  vest: false,
  outfit: 'plain',
  hat: 'cap',
  paint: 'plain',
  skins: [],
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

/** Kupiony hełm i kamizelka jako jedna liczba. */
export function chosenGear(): number {
  return (settings.helmet ? HELMET : 0) | (settings.vest ? VEST : 0);
}

export const TILT_ORDER: Tilt[] = ['low', 'middle', 'high'];
export const NEAREST = 1.6;
export const FARTHEST = 0.7;

/** Wygląd gracza jako jedna liczba. `tried` to rzecz tylko przymierzana. */
export function chosenStyle(tried: Partial<Record<SkinKind, string>> = {}): number {
  const { outfit, hat, paint } = { outfit: settings.outfit, hat: settings.hat, paint: settings.paint, ...tried };
  return styleCode(outfit, hat, paint);
}
