import type { Words } from '../language.ts';

export const MODS = ['magazine', 'barrel', 'stock', 'silencer'] as const;
export type ModId = (typeof MODS)[number];
export type GunId =
  | 'pistol' | 'beretta' | 'colt' | 'revolver' | 'burst' | 'magnum'
  | 'uzi' | 'smg' | 'mac' | 'mp7' | 'p90'
  | 'sawed' | 'shotgun' | 'spas' | 'benelli' | 'auto'
  | 'famas' | 'ar' | 'rifle' | 'grot' | 'aug' | 'scar'
  | 'kar' | 'm24' | 'marksman' | 'sniper' | 'barrett'
  | 'rpk' | 'heavy' | 'm249' | 'mg42' | 'minigun';

export type GunType = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'heavy';

export const GUN_TYPES: Record<GunType, Words> = {
  pistol: { pl: 'Pistolety', en: 'Pistols' },
  smg: { pl: 'Maszynowe', en: 'SMGs' },
  shotgun: { pl: 'Strzelby', en: 'Shotguns' },
  rifle: { pl: 'Karabiny', en: 'Rifles' },
  sniper: { pl: 'Snajperki', en: 'Snipers' },
  heavy: { pl: 'Ciężkie', en: 'Heavy' },
};

interface GunKind {
  id: GunId;
  type: GunType;
  /** Nazwa modelu, taka sama w każdym języku. */
  name: string;
  about: Words;
  price: number;
  /** Czy ma drewniane części. */
  wood: boolean;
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
  /** Po ilu sekundach ciągłego ognia się przegrzewa. Powolna broń stygnie szybciej, niż się grzeje. */
  overheat: number;
  /** Jak mocno, w porównaniu z obrażeniami, niszczy ściany. */
  bite: number;
}

type Common = Omit<GunKind, 'id' | 'type' | 'name' | 'about' | 'price' | 'wood'>;

/** Zwyczajna broń każdego typu. Modele zapisują tylko to, czym się od niej różnią. */
const COMMON: Record<GunType, Common> = {
  pistol: { damage: 24, pellets: 1, every: 0.2, magazine: 12, reload: 1, spread: 0.01, bloom: 0.1, kick: 0.3, range: 1100, pace: 1, sight: 110, tip: 36, flash: 0.75, overheat: 12, bite: 0.3 },
  smg: { damage: 14, pellets: 1, every: 0.075, magazine: 32, reload: 1.4, spread: 0.03, bloom: 0.13, kick: 0.12, range: 800, pace: 1.05, sight: 110, tip: 40, flash: 0.75, overheat: 3.2, bite: 0.5 },
  shotgun: { damage: 13, pellets: 8, every: 0.75, magazine: 6, reload: 1.8, spread: 0.13, bloom: 0, kick: 0, range: 460, pace: 0.97, sight: 100, tip: 47, flash: 1.7, overheat: 14, bite: 0.45 },
  rifle: { damage: 21, pellets: 1, every: 0.115, magazine: 30, reload: 1.6, spread: 0.01, bloom: 0.09, kick: 0.16, range: 1500, pace: 0.97, sight: 130, tip: 47, flash: 1, overheat: 4, bite: 1 },
  sniper: { damage: 90, pellets: 1, every: 1.2, magazine: 5, reload: 2.2, spread: 0.001, bloom: 0.02, kick: 0.5, range: 1500, pace: 0.88, sight: 270, tip: 60, flash: 1.6, overheat: 20, bite: 1 },
  heavy: { damage: 22, pellets: 1, every: 0.09, magazine: 80, reload: 3.2, spread: 0.03, bloom: 0.09, kick: 0.08, range: 1500, pace: 0.8, sight: 120, tip: 53, flash: 1.2, overheat: 5, bite: 1 },
};

function model(id: GunId, type: GunType, name: string, price: number, about: Words, own: Partial<Common & { wood: boolean }> = {}): GunKind {
  return { ...COMMON[type], id, type, name, price, about, wood: false, ...own };
}

/** Kolejność ma znaczenie tylko dla numerów wysyłanych między telefonami: po zmianie trzeba podnieść `PROTOCOL`. */
export const GUNS: GunKind[] = [
  model('pistol', 'pistol', 'Glock 17', 0, { pl: 'Lekki i celny. Na początek.', en: 'Light and accurate. A good start.' }),
  model('beretta', 'pistol', 'Beretta 92', 250, { pl: 'Większy magazynek i szybszy spust.', en: 'A bigger magazine and a faster trigger.' }, { damage: 25, every: 0.18, magazine: 15 }),
  model('colt', 'pistol', 'Colt M1911', 350, { pl: 'Stary, ale mocno kopie.', en: 'Old, but it kicks hard.' }, { wood: true, damage: 35, every: 0.23, magazine: 8, tip: 37, flash: 0.9 }),
  model('revolver', 'pistol', 'Colt Python', 400, { pl: 'Mało kul, ale każda boli.', en: 'Few bullets, but each one hurts.' }, { wood: true, damage: 52, every: 0.42, magazine: 6, reload: 1.5, spread: 0.006, bloom: 0.12, kick: 0.5, range: 1200, sight: 120, tip: 38, flash: 1.1, bite: 0.35 }),
  model('burst', 'pistol', 'Beretta 93R', 500, { pl: 'Mała, a strzela serią.', en: 'Small, but fully automatic.' }, { damage: 15, every: 0.09, magazine: 20, reload: 1.1, spread: 0.025, bloom: 0.16, kick: 0.2, range: 850, pace: 1.04, tip: 37, flash: 0.7, overheat: 4, bite: 0.4 }),
  model('magnum', 'pistol', 'Desert Eagle', 800, { pl: 'Dwa trafienia i po sprawie.', en: 'Two hits and it is over.' }, { damage: 58, every: 0.34, magazine: 8, reload: 1.4, spread: 0.008, bloom: 0.14, kick: 0.55, range: 1200, sight: 120, tip: 39, flash: 1.3, bite: 0.45 }),
  model('uzi', 'smg', 'Uzi', 550, { pl: 'Tania i krótka, sypie na wszystkie strony.', en: 'Cheap and short, sprays everywhere.' }, { every: 0.085, spread: 0.04, tip: 38 }),
  model('smg', 'smg', 'MP5', 600, { pl: 'Najcelniejszy z małych.', en: 'The most accurate of the small ones.' }, { spread: 0.024, bloom: 0.11 }),
  model('mac', 'smg', 'MAC-10', 700, { pl: 'Pusty magazynek w dwie sekundy.', en: 'An empty magazine in two seconds.' }, { damage: 12, every: 0.052, spread: 0.05, bloom: 0.18, range: 650, pace: 1.07, tip: 37, overheat: 2.3 }),
  model('mp7', 'smg', 'MP7', 1000, { pl: 'Dobry także z daleka.', en: 'Good at longer range too.' }, { damage: 16, every: 0.068, magazine: 40, spread: 0.02, bloom: 0.1, range: 1000, bite: 0.6 }),
  model('p90', 'smg', 'P90', 1300, { pl: 'Pięćdziesiąt kul i lekki krok.', en: 'Fifty bullets and a light step.' }, { damage: 15, every: 0.066, magazine: 50, reload: 1.8, spread: 0.025, bloom: 0.1, range: 950, bite: 0.6 }),
  model('sawed', 'shotgun', 'Dwururka', 500, { pl: 'Dwa strzały, ale jakie.', en: 'Two shots, but what shots.' }, { wood: true, damage: 14, pellets: 10, every: 0.28, magazine: 2, reload: 1.5, spread: 0.2, range: 360, pace: 1, tip: 42, flash: 1.9 }),
  model('shotgun', 'shotgun', 'Remington 870', 900, { pl: 'Osiem śrucin naraz. Z daleka słaba.', en: 'Eight pellets at once. Weak at range.' }, { wood: true }),
  model('spas', 'shotgun', 'SPAS-12', 1200, { pl: 'Mocniejszy śrut i więcej naboi.', en: 'Stronger pellets and more shells.' }, { damage: 15, every: 0.68, magazine: 8, reload: 2.1, spread: 0.12, pace: 0.94, flash: 1.8 }),
  model('benelli', 'shotgun', 'Benelli M4', 1500, { pl: 'Strzela dwa razy szybciej niż zwykła.', en: 'Fires twice as fast as a regular one.' }, { damage: 12, every: 0.38, magazine: 7, reload: 2 }),
  model('auto', 'shotgun', 'AA-12', 1900, { pl: 'Sypie śrutem bez przerwy.', en: 'Pellets without a pause.' }, { damage: 10, every: 0.32, magazine: 10, reload: 2.3, spread: 0.16, range: 430, pace: 0.92, tip: 48, flash: 1.6, overheat: 5, bite: 0.5 }),
  model('famas', 'rifle', 'FAMAS', 1300, { pl: 'Bardzo szybkie serie.', en: 'Very fast bursts.' }, { damage: 17, every: 0.075, magazine: 25, spread: 0.016, bloom: 0.12, kick: 0.15, tip: 45, overheat: 2.6 }),
  model('ar', 'rifle', 'AR-15', 1400, { pl: 'Celny i spokojny.', en: 'Accurate and calm.' }, { damage: 19, every: 0.105, spread: 0.006, bloom: 0.065, kick: 0.14 }),
  model('rifle', 'rifle', 'AK-47', 1500, { pl: 'Mocny i prosty. Dobry na wszystko.', en: 'Strong and simple. Good for everything.' }, { wood: true, damage: 23, bloom: 0.1 }),
  model('grot', 'rifle', 'FB Grot', 1600, { pl: 'Polski karabin, lekki i szybki.', en: 'A Polish rifle, light and quick.' }, { damage: 21, every: 0.105, spread: 0.007, bloom: 0.075, pace: 0.99 }),
  model('aug', 'rifle', 'AUG', 1800, { pl: 'Ma lunetę, więc widzisz dalej.', en: 'Has a scope, so you see farther.' }, { damage: 20, every: 0.105, spread: 0.005, bloom: 0.06, sight: 190, tip: 46 }),
  model('scar', 'rifle', 'SCAR-H', 2200, { pl: 'Ciężka kula, trzy trafienia i koniec.', en: 'A heavy bullet, three hits and done.' }, { damage: 31, every: 0.135, magazine: 20, reload: 1.8, kick: 0.2, pace: 0.94, tip: 49, flash: 1.2, bite: 1.1, overheat: 3.3 }),
  model('kar', 'sniper', 'Kar98k', 1400, { pl: 'Stary karabin na pojedyncze strzały.', en: 'An old rifle for single shots.' }, { wood: true, damage: 75, every: 1.15, reload: 2.4, spread: 0.002, pace: 0.92, sight: 210, tip: 58, flash: 1.5 }),
  model('m24', 'sniper', 'M24', 1800, { pl: 'Celny i lżejszy od większych.', en: 'Accurate and lighter than the big ones.' }, { wood: true, damage: 82, every: 1.1, pace: 0.9, sight: 250 }),
  model('marksman', 'sniper', 'SWD Dragunow', 2000, { pl: 'Strzela raz za razem, bez przeładowania zamka.', en: 'Shot after shot, no bolt to pull.' }, { wood: true, damage: 46, every: 0.33, magazine: 12, reload: 1.7, spread: 0.003, bloom: 0.06, kick: 0.4, pace: 0.93, sight: 200, tip: 54, flash: 1.3 }),
  model('sniper', 'sniper', 'AWM', 2300, { pl: 'Widzi dalej i kończy jednym strzałem w głowę.', en: 'Sees farther and ends it with one headshot.' }, { damage: 94 }),
  model('barrett', 'sniper', 'Barrett M82', 3800, { pl: 'Jedno trafienie wystarczy, a mury się sypią.', en: 'One hit is enough, and walls fall apart.' }, { damage: 125, every: 0.9, magazine: 10, reload: 3, kick: 0.7, pace: 0.74, sight: 280, tip: 64, flash: 2, bite: 3 }),
  model('rpk', 'heavy', 'RPK', 2200, { pl: 'Najlżejszy z ciężkich.', en: 'The lightest of the heavy ones.' }, { wood: true, damage: 22, every: 0.1, magazine: 45, reload: 2.3, spread: 0.018, pace: 0.89 }),
  model('heavy', 'heavy', 'PKM', 2600, { pl: 'Osiemdziesiąt kul, ale chodzisz wolniej.', en: 'Eighty bullets, but you walk slower.' }, { wood: true }),
  model('m249', 'heavy', 'M249', 3000, { pl: 'Sto kul bez przerwy.', en: 'A hundred bullets without a break.' }, { damage: 20, every: 0.077, magazine: 100, reload: 3.6, pace: 0.78 }),
  model('mg42', 'heavy', 'MG 42', 3500, { pl: 'Strzela tak szybko, że aż warczy.', en: 'Fires so fast that it growls.' }, { wood: true, damage: 21, every: 0.055, magazine: 75, reload: 3.4, spread: 0.042, pace: 0.74, tip: 56, flash: 1.3, overheat: 3.4 }),
  model('minigun', 'heavy', 'M134 Minigun', 4500, { pl: 'Ściany znikają same. Bardzo ciężki.', en: 'Walls just vanish. Very heavy.' }, { damage: 17, every: 0.05, magazine: 150, reload: 4.5, spread: 0.05, bloom: 0.05, kick: 0.05, range: 1300, pace: 0.66, tip: 56, overheat: 4.2, bite: 1.3 }),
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
