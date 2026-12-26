import type { Words } from '../language.ts';

export const MODS = ['magazine', 'barrel', 'stock', 'silencer'] as const;
export type ModId = (typeof MODS)[number];
export type GunId = 'pistol' | 'revolver' | 'magnum' | 'burst' | 'smg' | 'shotgun' | 'auto' | 'rifle' | 'marksman' | 'sniper' | 'heavy' | 'minigun';

interface GunKind {
  id: GunId;
  name: Words;
  about: Words;
  price: number;
  /** Obrażenia jednego pocisku i ile pocisków leci naraz. */
  damage: number;
  pellets: number;
  /** Co ile sekund strzela. */
  every: number;
  magazine: number;
  reload: number;
  /** Rozrzut pierwszego strzału, dodatkowy rozrzut rozgrzanej broni i to, ile grzeje jeden strzał. */
  spread: number;
  bloom: number;
  kick: number;
  range: number;
  /** Jaka część zwykłej prędkości zostaje temu, kto ją niesie. */
  pace: number;
  /** Jak daleko przed ludzika wychyla się kamera. */
  sight: number;
  /** Odległość wylotu lufy od środka ludzika. */
  tip: number;
  /** Siła błysku i huku. */
  flash: number;
  /** Jak mocno, w porównaniu z obrażeniami, niszczy ściany. */
  bite: number;
}

export const GUNS: GunKind[] = [
  {
    id: 'pistol', name: { pl: 'Pistolet', en: 'Pistol' }, about: { pl: 'Lekki i celny. Na początek.', en: 'Light and accurate. A good start.' }, price: 0,
    damage: 24, pellets: 1, every: 0.2, magazine: 12, reload: 1, spread: 0.01, bloom: 0.1, kick: 0.3, range: 1100, pace: 1, sight: 110, tip: 36, flash: 0.75, bite: 0.3,
  },
  {
    id: 'revolver', name: { pl: 'Rewolwer', en: 'Revolver' }, about: { pl: 'Mało kul, ale każda boli.', en: 'Few bullets, but each one hurts.' }, price: 400,
    damage: 52, pellets: 1, every: 0.42, magazine: 6, reload: 1.5, spread: 0.006, bloom: 0.12, kick: 0.5, range: 1200, pace: 1, sight: 120, tip: 38, flash: 1.1, bite: 0.35,
  },
  {
    id: 'burst', name: { pl: 'Pistolet automatyczny', en: 'Machine pistol' }, about: { pl: 'Mały, a strzela serią.', en: 'Small, but fully automatic.' }, price: 500,
    damage: 15, pellets: 1, every: 0.09, magazine: 20, reload: 1.1, spread: 0.025, bloom: 0.16, kick: 0.2, range: 850, pace: 1.04, sight: 110, tip: 37, flash: 0.7, bite: 0.4,
  },
  {
    id: 'smg', name: { pl: 'Pistolet maszynowy', en: 'Submachine gun' }, about: { pl: 'Bardzo szybki, najlepszy z bliska.', en: 'Very fast, best up close.' }, price: 600,
    damage: 14, pellets: 1, every: 0.075, magazine: 32, reload: 1.4, spread: 0.03, bloom: 0.13, kick: 0.12, range: 800, pace: 1.05, sight: 110, tip: 40, flash: 0.75, bite: 0.5,
  },
  {
    id: 'magnum', name: { pl: 'Ciężki pistolet', en: 'Hand cannon' }, about: { pl: 'Dwa trafienia i po sprawie.', en: 'Two hits and it is over.' }, price: 800,
    damage: 58, pellets: 1, every: 0.34, magazine: 8, reload: 1.4, spread: 0.008, bloom: 0.14, kick: 0.55, range: 1200, pace: 1, sight: 120, tip: 39, flash: 1.3, bite: 0.45,
  },
  {
    id: 'shotgun', name: { pl: 'Strzelba', en: 'Shotgun' }, about: { pl: 'Osiem śrucin naraz. Z daleka słaba.', en: 'Eight pellets at once. Weak at range.' }, price: 900,
    damage: 13, pellets: 8, every: 0.75, magazine: 6, reload: 1.8, spread: 0.13, bloom: 0, kick: 0, range: 460, pace: 0.97, sight: 100, tip: 47, flash: 1.7, bite: 0.45,
  },
  {
    id: 'rifle', name: { pl: 'Karabin', en: 'Rifle' }, about: { pl: 'Dobry na każdą odległość.', en: 'Good at any distance.' }, price: 1500,
    damage: 21, pellets: 1, every: 0.115, magazine: 30, reload: 1.6, spread: 0.01, bloom: 0.09, kick: 0.16, range: 1500, pace: 0.97, sight: 130, tip: 47, flash: 1, bite: 1,
  },
  {
    id: 'auto', name: { pl: 'Strzelba automatyczna', en: 'Auto shotgun' }, about: { pl: 'Sypie śrutem bez przerwy.', en: 'Pellets without a pause.' }, price: 1900,
    damage: 10, pellets: 8, every: 0.32, magazine: 10, reload: 2.3, spread: 0.16, bloom: 0, kick: 0, range: 430, pace: 0.92, sight: 100, tip: 48, flash: 1.6, bite: 0.5,
  },
  {
    id: 'marksman', name: { pl: 'Karabin wyborowy', en: 'Marksman rifle' }, about: { pl: 'Celny i mocny, strzela pojedynczo.', en: 'Accurate and strong, single shots.' }, price: 2000,
    damage: 46, pellets: 1, every: 0.33, magazine: 12, reload: 1.7, spread: 0.003, bloom: 0.06, kick: 0.4, range: 1500, pace: 0.93, sight: 200, tip: 54, flash: 1.3, bite: 1,
  },
  {
    id: 'sniper', name: { pl: 'Snajperka', en: 'Sniper rifle' }, about: { pl: 'Widzi dalej i kończy jednym strzałem w głowę.', en: 'Sees farther and ends it with one headshot.' }, price: 2200,
    damage: 90, pellets: 1, every: 1.2, magazine: 5, reload: 2.2, spread: 0.001, bloom: 0.02, kick: 0.5, range: 1500, pace: 0.88, sight: 270, tip: 60, flash: 1.6, bite: 1,
  },
  {
    id: 'heavy', name: { pl: 'Ciężki karabin', en: 'Machine gun' }, about: { pl: 'Osiemdziesiąt kul, ale chodzisz wolniej.', en: 'Eighty bullets, but you walk slower.' }, price: 2600,
    damage: 22, pellets: 1, every: 0.09, magazine: 80, reload: 3.2, spread: 0.03, bloom: 0.09, kick: 0.08, range: 1500, pace: 0.8, sight: 120, tip: 53, flash: 1.2, bite: 1,
  },
  {
    id: 'minigun', name: { pl: 'Minigun', en: 'Minigun' }, about: { pl: 'Ściany znikają same. Bardzo ciężki.', en: 'Walls just vanish. Very heavy.' }, price: 4500,
    damage: 17, pellets: 1, every: 0.05, magazine: 150, reload: 4.5, spread: 0.05, bloom: 0.05, kick: 0.05, range: 1300, pace: 0.66, sight: 120, tip: 56, flash: 1.2, bite: 1.3,
  },
];

export const MOD_INFO: Record<ModId, { name: Words; about: Words; price: number }> = {
  magazine: { name: { pl: 'Większy magazynek', en: 'Bigger magazine' }, about: { pl: 'O połowę więcej kul', en: 'Half as many bullets again' }, price: 250 },
  barrel: { name: { pl: 'Mocna lufa', en: 'Strong barrel' }, about: { pl: 'Siła większa o 15%', en: '15% more power' }, price: 400 },
  stock: { name: { pl: 'Kolba i uchwyt', en: 'Stock and grip' }, about: { pl: 'Dużo mniejszy rozrzut', en: 'Much less spread' }, price: 300 },
  silencer: { name: { pl: 'Tłumik', en: 'Silencer' }, about: { pl: 'Cichy strzał bez błysku', en: 'Quiet shots without a flash' }, price: 200 },
};

/** Broń razem z założonymi dodatkami. */
export interface Gun extends GunKind {
  /** Numer broni i dodatków w jednej liczbie. Tak wysyła się go między telefonami. */
  code: number;
  mods: Set<ModId>;
  quiet: boolean;
}

export function gunCode(id: GunId, mods: ModId[] = []): number {
  return GUNS.findIndex((gun) => gun.id === id) * 16 + mods.reduce((sum, mod) => sum | (1 << MODS.indexOf(mod)), 0);
}

const known = new Map<number, Gun>();

/** Nieznany numer, na przykład z zepsutej wiadomości, daje pistolet. */
export function gunOf(code: number): Gun {
  const kind = GUNS[Math.floor(code / 16)];
  if (!kind || !Number.isInteger(code)) return gunOf(0);
  let gun = known.get(code);
  if (!gun) {
    const mods = new Set(MODS.filter((_, i) => code & (1 << i)));
    const calm = mods.has('stock') ? 0.55 : 1;
    gun = {
      ...kind,
      code,
      mods,
      quiet: mods.has('silencer'),
      magazine: Math.round(kind.magazine * (mods.has('magazine') ? 1.5 : 1)),
      damage: kind.damage * (mods.has('barrel') ? 1.15 : 1),
      // Śrut ma się rozlatywać, więc kolba skupia go tylko trochę.
      spread: kind.spread * (kind.pellets > 1 ? (1 + calm) / 2 : calm),
      bloom: kind.bloom * calm,
      flash: kind.flash * (mods.has('silencer') ? 0.25 : 1),
      tip: kind.tip + (mods.has('silencer') ? 11 : 0),
    };
    known.set(code, gun);
  }
  return gun;
}
