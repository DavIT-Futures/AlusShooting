const NIGHT = [5, 7, 22] as const;
const LEVELS = 24;
const cache = new Map<string, string>();

/** Kolor przyciemniony jak w cieniu: 0 to pełne światło, a 1 zupełna ciemność. */
export function darken(color: string, darkness: number): string {
  const level = Math.round(Math.max(0, Math.min(1, darkness)) * LEVELS);
  if (level === 0) return color;
  const key = color + level;
  let result = cache.get(key);
  if (!result) {
    const n = parseInt(color.slice(1), 16);
    const part = level / LEVELS;
    const mix = (from: number, to: number) => Math.round(from + (to - from) * part);
    result = `rgb(${mix(n >> 16, NIGHT[0])}, ${mix((n >> 8) & 255, NIGHT[1])}, ${mix(n & 255, NIGHT[2])})`;
    cache.set(key, result);
  }
  return result;
}

/** Jaśniejszy (amount > 0) albo ciemniejszy odcień w zapisie #rrggbb. */
export function tone(color: string, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const n = parseInt(color.slice(1), 16);
  const mix = (from: number) => Math.round(from + (target - from) * Math.abs(amount));
  return `#${((1 << 24) | (mix(n >> 16) << 16) | (mix((n >> 8) & 255) << 8) | mix(n & 255)).toString(16).slice(1)}`;
}
