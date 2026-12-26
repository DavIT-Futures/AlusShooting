import { settings } from './settings.ts';

export interface Words {
  pl: string;
  en: string;
}

/** Każdy napis podaj w obu językach: `t({ pl: 'Graj', en: 'Play' })`. */
export function t(words: Words): string {
  return words[settings.language];
}
