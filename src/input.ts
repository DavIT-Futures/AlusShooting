import { wrapAngle } from './game/geometry.ts';
import { areEnemies, isVisible, laserOf, type Fighter, type World } from './game/world.ts';
import { settings } from './settings.ts';

/** Poniżej tego wychylenia gałka nic nie robi. */
const DEAD_ZONE = 0.18;
/** Od tego wychylenia czerwona gałka strzela. */
const FIRE_AT = 0.86;
/** Na ekranie dotykowym trudno wycelować co do stopnia, więc laser lekko przyciąga do wroga. */
const HELP_ANGLE = 0.1;
const HELP_STRENGTH = 0.65;

/** Kółko z gałką. Pojawia się tam, gdzie dotknie palec, a puszczone wraca na swoje miejsce. */
class Stick {
  x = 0;
  y = 0;
  private pointer: number | null = null;
  private startX = 0;
  private startY = 0;
  private readonly element: HTMLElement;
  private readonly knob: HTMLElement;

  constructor(element: HTMLElement) {
    this.element = element;
    this.knob = element.firstElementChild as HTMLElement;
  }

  get active(): boolean {
    return this.pointer !== null;
  }

  get size(): number {
    return Math.min(1, Math.hypot(this.x, this.y));
  }

  owns(event: PointerEvent): boolean {
    return this.pointer === event.pointerId;
  }

  press(event: PointerEvent): void {
    if (this.active) return;
    this.pointer = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    const box = this.element.getBoundingClientRect();
    this.element.style.translate = `${event.clientX - box.left - box.width / 2}px ${event.clientY - box.top - box.height / 2}px`;
    this.element.classList.add('held');
    this.move(event);
  }

  move(event: PointerEvent): void {
    const radius = this.element.offsetWidth / 2;
    const dx = (event.clientX - this.startX) / radius;
    const dy = (event.clientY - this.startY) / radius;
    const length = Math.max(1, Math.hypot(dx, dy));
    this.x = dx / length;
    this.y = dy / length;
    this.knob.style.translate = `${this.x * radius * 0.7}px ${this.y * radius * 0.7}px`;
    this.element.classList.toggle('full', this.size > FIRE_AT);
  }

  release(): void {
    this.pointer = null;
    this.x = this.y = 0;
    this.element.style.translate = this.knob.style.translate = '';
    this.element.classList.remove('held', 'full');
  }
}

export interface Actions {
  light(): void;
  pause(): void;
}

export class Input {
  private readonly moveStick: Stick;
  private readonly aimStick: Stick;
  private readonly surface: HTMLElement;
  private readonly keys = new Set<string>();
  private mouse: { x: number; y: number; down: boolean } | null = null;
  private wantsReload = false;

  constructor(surface: HTMLElement, moveStick: HTMLElement, aimStick: HTMLElement, actions: Actions) {
    this.surface = surface;
    this.moveStick = new Stick(moveStick);
    this.aimStick = new Stick(aimStick);

    surface.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') {
        this.mouse = { x: event.clientX, y: event.clientY, down: true };
        return;
      }
      this.mouse = null;
      document.body.classList.add('touch');
      const left = event.clientX < innerWidth / 2;
      (left ? this.moveStick : this.aimStick).press(event);
    });
    addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') {
        this.mouse = { x: event.clientX, y: event.clientY, down: this.mouse?.down ?? false };
        return;
      }
      for (const stick of [this.moveStick, this.aimStick]) if (stick.owns(event)) stick.move(event);
    });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      addEventListener(type, (event) => {
        if (event.pointerType === 'mouse' && this.mouse) this.mouse.down = false;
        for (const stick of [this.moveStick, this.aimStick]) if (stick.owns(event)) stick.release();
      });
    }

    addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.keys.add(event.code);
      if (event.code === 'KeyF') actions.light();
      if (event.code === 'KeyR') this.reload();
      if (event.code === 'Escape' || event.code === 'KeyP') actions.pause();
    });
    addEventListener('keyup', (event) => this.keys.delete(event.code));
    addEventListener('blur', () => this.clear());
  }

  reload(): void {
    this.wantsReload = true;
  }

  clear(): void {
    this.keys.clear();
    this.moveStick.release();
    this.aimStick.release();
    this.wantsReload = false;
    if (this.mouse) this.mouse.down = false;
  }

  /** Zamienia gałki, klawisze i mysz na ruch gracza. `toWorld` podaje miejsce na mapie pod kursorem. */
  apply(world: World, player: Fighter, toWorld: (x: number, y: number) => { x: number; y: number }): void {
    const { controls } = player;
    const held = (...codes: string[]) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
    const move = this.moveStick;
    controls.moveX = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') || (move.size > DEAD_ZONE ? move.x : 0);
    controls.moveY = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp') || (move.size > DEAD_ZONE ? move.y : 0);
    controls.reload = this.wantsReload;
    this.wantsReload = false;
    controls.fire = false;

    const aim = this.aimStick;
    if (this.mouse) {
      const box = this.surface.getBoundingClientRect();
      const point = toWorld((this.mouse.x - box.left) / box.width, (this.mouse.y - box.top) / box.height);
      controls.aim = Math.atan2(point.y - player.y, point.x - player.x);
      controls.fire = this.mouse.down || (settings.fire === 'auto' && laserOnEnemy(world, player));
    } else if (aim.active && aim.size > DEAD_ZONE) {
      controls.aim = helpAim(world, player, Math.atan2(aim.y, aim.x));
      controls.fire = settings.fire === 'auto' ? laserOnEnemy(world, player) : aim.size > FIRE_AT;
    } else if (!aim.active && move.size > DEAD_ZONE) {
      // Bez celowania ludzik patrzy tam, gdzie idzie.
      controls.aim = Math.atan2(move.y, move.x);
    }
  }
}

function laserOnEnemy(world: World, player: Fighter): boolean {
  const { target } = laserOf(world, player);
  return target !== null && areEnemies(player, target) && isVisible(world, player, target);
}

function helpAim(world: World, player: Fighter, angle: number): number {
  let best = HELP_ANGLE;
  let result = angle;
  for (const other of world.fighters) {
    if (!other.alive || !areEnemies(player, other)) continue;
    const difference = wrapAngle(Math.atan2(other.y - player.y, other.x - player.x) - angle);
    if (Math.abs(difference) < best && isVisible(world, player, other)) {
      best = Math.abs(difference);
      result = angle + difference * HELP_STRENGTH;
    }
  }
  return result;
}
