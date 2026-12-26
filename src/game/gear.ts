import type { Words } from '../language.ts';

/** Ekwipunek noszony na sobie. Liczby składają się w jedną, bo tak wysyła się je między telefonami. */
export const HELMET = 1;
export const VEST = 2;

/** Ile obrażeń wytrzyma i jaką ich część bierze na siebie. Po powrocie do gry znowu jest cały. */
export const ARMOR = {
  helmet: { points: 60, share: 0.6 },
  vest: { points: 60, share: 0.45 },
};

export const MEDKIT_HEAL = 60;
export const MOST_MEDKITS = 5;
/** Co ile sekund można użyć własnej apteczki. */
export const MEDKIT_WAIT = 8;

export type GearId = 'medkit' | 'helmet' | 'vest';

export const GEAR: { id: GearId; name: Words; about: Words; price: number }[] = [
  {
    id: 'medkit', name: { pl: 'Apteczka', en: 'Medkit' }, price: 100,
    about: { pl: `Dodaje ${MEDKIT_HEAL} życia, kiedy chcesz. Jest na jeden raz, a nosisz najwyżej ${MOST_MEDKITS}.`, en: `Gives ${MEDKIT_HEAL} health when you want. Single use, and you carry up to ${MOST_MEDKITS}.` },
  },
  {
    id: 'helmet', name: { pl: 'Hełm', en: 'Helmet' }, price: 600,
    about: { pl: 'Osłabia strzały w głowę, aż się rozbije. Kupujesz raz, a po każdym powrocie do gry jest cały.', en: 'Softens headshots until it breaks. Buy it once, and it is whole again each time you come back.' },
  },
  {
    id: 'vest', name: { pl: 'Kamizelka', en: 'Vest' }, price: 900,
    about: { pl: 'Zatrzymuje prawie połowę obrażeń od kul i granatów, aż się zużyje. Kupujesz raz, na zawsze.', en: 'Stops almost half the damage from bullets and grenades until it wears out. Buy it once, for good.' },
  },
];
