import { canSee, cellAt, raycast, wrapAngle } from '../game/geometry.ts';
import type { GameMap, Point } from '../game/maps.ts';

export interface Light extends Point {
  reach: number;
  power: number;
  /** Kierunek i połowa kąta, gdy to latarka. */
  aim?: number;
  half?: number;
}

/** Oblicza, jak ciemno jest w danym punkcie. Używa tego widok z ukosa do ścian i ludzików. */
export class Shade {
  private readonly map: GameMap;
  private readonly lamps: Light[];
  private readonly fromLamps = new Map<number, number>();
  private lights: Light[] = [];
  night = true;
  private viewer: Point | null = null;

  constructor(map: GameMap, lamps: Light[]) {
    this.map = map;
    this.lamps = lamps;
  }

  begin(night: boolean, lights: Light[], viewer: Point | null): void {
    this.night = night;
    this.lights = lights;
    this.viewer = viewer;
  }

  private left(light: Light, x: number, y: number): number {
    const dx = x - light.x;
    const dy = y - light.y;
    const distance = Math.hypot(dx, dy);
    if (distance >= light.reach) return 1;
    let power = light.power;
    if (light.half !== undefined && distance > 20) {
      const off = Math.abs(wrapAngle(Math.atan2(dy, dx) - light.aim!));
      if (off > light.half) return 1;
      if (off > light.half * 0.72) power *= 0.7;
    }
    if (distance > 1 && raycast(this.map, light.x, light.y, dx / distance, dy / distance, distance) < distance - 3) return 1;
    const part = distance / light.reach;
    const fade = part < 0.55 ? 1 - 0.5 * part : 0.725 * (1 - (part - 0.55) / 0.45);
    return 1 - power * fade;
  }

  /** 0 to pełne światło, a 1 zupełna ciemność. */
  at(x: number, y: number): number {
    let dark = 0.95;
    if (this.night) {
      // Lampy stoją w miejscu, więc ich światło liczy się tylko raz.
      const key = Math.round(x) * 8192 + Math.round(y);
      let lamps = this.fromLamps.get(key);
      if (lamps === undefined) {
        lamps = this.lamps.reduce((sum, lamp) => sum * this.left(lamp, x, y), 1);
        if (this.fromLamps.size < 6000) this.fromLamps.set(key, lamps);
      }
      dark *= lamps;
    } else {
      dark = this.map.indoor[cellAt(this.map, x, y)] ? 0.26 : 0;
    }
    for (const light of this.lights) dark *= this.left(light, x, y);
    if (!this.night && this.viewer && !canSee(this.map, this.viewer, { x, y })) dark = 1 - (1 - dark) * 0.62;
    return dark;
  }
}
