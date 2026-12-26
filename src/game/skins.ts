import type { Words } from '../language.ts';

/** Wygląd: tylko do oglądania, na walkę nie ma wpływu. Kolejność to numer wysyłany między telefonami, więc nowe dopisuje się na końcu. */
export type SkinKind = 'outfit' | 'hat' | 'paint';

interface Skin {
  id: string;
  name: Words;
  price: number;
}

export interface Outfit extends Skin {
  /** Bez kolorów zostaje zwykłe ubranie zawodnika. */
  colors?: { shirt: string; dark: string; hat: string; pants: string };
  /** Kolor łat albo pasków. */
  spots?: string;
}

export const OUTFITS: Outfit[] = [
  { id: 'plain', name: { pl: 'Zwykły', en: 'Plain' }, price: 0 },
  { id: 'camo', name: { pl: 'Moro', en: 'Camo' }, price: 300, colors: { shirt: '#67854a', dark: '#445a32', hat: '#4f6a3b', pants: '#4a5a36' }, spots: '#2f4024' },
  { id: 'desert', name: { pl: 'Pustynny', en: 'Desert' }, price: 300, colors: { shirt: '#d3b67f', dark: '#a08656', hat: '#b99b63', pants: '#8e7850' }, spots: '#8a6a3c' },
  { id: 'night', name: { pl: 'Nocny', en: 'Night' }, price: 500, colors: { shirt: '#39425e', dark: '#232a40', hat: '#1b2133', pants: '#1f2538' }, spots: '#141827' },
  { id: 'snow', name: { pl: 'Śnieżny', en: 'Snow' }, price: 500, colors: { shirt: '#ebf0f6', dark: '#aebccb', hat: '#ffffff', pants: '#c4d0dd' }, spots: '#9fb0c2' },
  { id: 'fire', name: { pl: 'Strażak', en: 'Firefighter' }, price: 700, colors: { shirt: '#dc4431', dark: '#94271a', hat: '#f2c230', pants: '#40322f' }, spots: '#ffe680' },
  { id: 'tiger', name: { pl: 'Tygrys', en: 'Tiger' }, price: 900, colors: { shirt: '#f3902b', dark: '#bb6114', hat: '#e07d1f', pants: '#4a3320' }, spots: '#2a1c12' },
  { id: 'gold', name: { pl: 'Złoty', en: 'Gold' }, price: 2000, colors: { shirt: '#f6cb3f', dark: '#bd8f18', hat: '#ffe27a', pants: '#8f6a14' }, spots: '#fff3bd' },
];

export const HATS: Skin[] = [
  { id: 'cap', name: { pl: 'Z daszkiem', en: 'Cap' }, price: 0 },
  { id: 'beanie', name: { pl: 'Zimowa', en: 'Beanie' }, price: 200 },
  { id: 'chef', name: { pl: 'Kucharz', en: 'Chef' }, price: 300 },
  { id: 'cowboy', name: { pl: 'Kowboj', en: 'Cowboy' }, price: 400 },
  { id: 'mohawk', name: { pl: 'Irokez', en: 'Mohawk' }, price: 500 },
  { id: 'bunny', name: { pl: 'Królik', en: 'Bunny' }, price: 600 },
  { id: 'top', name: { pl: 'Cylinder', en: 'Top hat' }, price: 800 },
  { id: 'crown', name: { pl: 'Korona', en: 'Crown' }, price: 1500 },
];

export interface Paint extends Skin {
  /** Kolory jasnych i ciemnych części. Bez nich broń jest taka jak z fabryki. */
  light?: string;
  dark?: string;
  spots?: string;
  pattern?: 'camo' | 'stripes';
}

export const PAINTS: Paint[] = [
  { id: 'plain', name: { pl: 'Fabryczna', en: 'Factory' }, price: 0 },
  { id: 'camo', name: { pl: 'Moro', en: 'Camo' }, price: 300, light: '#7d9a5a', dark: '#4c6238', spots: '#2f4024', pattern: 'camo' },
  { id: 'desert', name: { pl: 'Pustynna', en: 'Desert' }, price: 300, light: '#d9bd86', dark: '#a78a57', spots: '#7d5f35', pattern: 'camo' },
  { id: 'snow', name: { pl: 'Śnieżna', en: 'Snow' }, price: 400, light: '#f2f6fa', dark: '#b9c7d6', spots: '#8fa3b8', pattern: 'camo' },
  { id: 'red', name: { pl: 'Czerwona', en: 'Red' }, price: 500, light: '#ea4a3f', dark: '#8f2222', spots: '#ffb3a8', pattern: 'stripes' },
  { id: 'tiger', name: { pl: 'Tygrysia', en: 'Tiger' }, price: 700, light: '#f59a35', dark: '#b8641a', spots: '#2a1c12', pattern: 'stripes' },
  { id: 'neon', name: { pl: 'Neonowa', en: 'Neon' }, price: 900, light: '#43f0d0', dark: '#7a35e0', spots: '#ff4fd0', pattern: 'stripes' },
  { id: 'gold', name: { pl: 'Złota', en: 'Gold' }, price: 2500, light: '#ffd84d', dark: '#c6931c', spots: '#fff6c9', pattern: 'stripes' },
];

export const SKINS: Record<SkinKind, Skin[]> = { outfit: OUTFITS, hat: HATS, paint: PAINTS };

/** Strój, czapka i skórka broni w jednej liczbie. */
export function styleCode(outfit: string, hat: string, paint: string): number {
  const index = (list: Skin[], id: string) => Math.max(0, list.findIndex((one) => one.id === id));
  return index(OUTFITS, outfit) + index(HATS, hat) * 16 + index(PAINTS, paint) * 256;
}

/** Nieznany numer, na przykład z nowszej wersji, daje zwykły wygląd. */
export function styleOf(code: number): { outfit: Outfit; hat: string; paint: Paint } {
  return { outfit: OUTFITS[code & 15] ?? OUTFITS[0]!, hat: (HATS[(code >> 4) & 15] ?? HATS[0]!).id, paint: PAINTS[(code >> 8) & 15] ?? PAINTS[0]! };
}
