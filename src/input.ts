import { wrapAngle } from './game/geometry.ts';
import { areEnemies, GRENADES, isVisible, laserOf, MOST_REACH, type Fighter, type GrenadeKind, type Toss, type World } from './game/world.ts';
import { settings } from './settings.ts';

/** Poniżej tego wychylenia gałka nic nie robi. */
const DEAD_ZONE = 0.18;
/** Od tego wychylenia czerwona gałka strzela, a przestaje dopiero poniżej drugiego, żeby seria się nie rwała. */
const FIRE_AT = 0.72;
const STOP_AT = 0.55;
/** Palec może wyjść trochę za kółko. Dalej kółko jedzie za nim, więc od razu można zawrócić. */
const SLACK = 1.15;
/** Jak szybko celownik dogania palec. */
const AIM_SPEED = 26;
/** Tyle sekund po puszczeniu gałki ludzik dalej celuje w to samo miejsce. */
const AIM_KEPT = 1.8;
/** Krótsze dotknięcie gałki, bez ruszania, to strzał w trybie z przyciskiem. */
const TAP_TIME = 260;
/** Przesunięcie palca, od którego przycisk zaczyna celować, i takie, które daje najdalszy rzut. */
const DRAG_FROM = 14;
const DRAG_FULL = 90;
const SHORT_TOSS = 270;
/** Na ekranie dotykowym trudno wycelować co do stopnia, więc laser lekko przyciąga do wroga. */
const HELP_ANGLE = 0.1;
const HELP_STRENGTH = 0.65;

/** Kółko z gałką. Pojawia się tam, gdzie dotknie palec, a puszczone wraca na swoje miejsce. */
class Stick {
  x = 0;
  y = 0;
  /** Czy gałka jest wychylona tak mocno, że strzela. */
  far = false;
  private moved = false;
  private pressedAt = 0;
  private pointer: number | null = null;
  private startX = 0;
  private startY = 0;
  private homeX = 0;
  private homeY = 0;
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
    this.element.style.translate = '';
    const box = this.element.getBoundingClientRect();
    this.homeX = box.left + box.width / 2;
    this.homeY = box.top + box.height / 2;
    this.element.classList.add('held');
    this.moved = false;
    this.pressedAt = event.timeStamp;
    this.move(event);
  }

  move(event: PointerEvent): void {
    const radius = this.element.offsetWidth / 2;
    let dx = (event.clientX - this.startX) / radius;
    let dy = (event.clientY - this.startY) / radius;
    const length = Math.hypot(dx, dy);
    if (length > SLACK) {
      this.startX += dx * radius * (1 - SLACK / length);
      this.startY += dy * radius * (1 - SLACK / length);
    }
    dx /= Math.max(1, length);
    dy /= Math.max(1, length);
    this.x = dx;
    this.y = dy;
    this.moved ||= this.size > DEAD_ZONE;
    this.far = this.size > (this.far ? STOP_AT : FIRE_AT);
    this.element.style.translate = `${this.startX - this.homeX}px ${this.startY - this.homeY}px`;
    this.knob.style.translate = `${this.x * radius * 0.7}px ${this.y * radius * 0.7}px`;
    this.element.classList.toggle('full', this.far);
  }

  isTap(event: PointerEvent): boolean {
    return !this.moved && event.timeStamp - this.pressedAt < TAP_TIME;
  }

  release(): void {
    this.pointer = null;
    this.x = this.y = 0;
    this.far = false;
    this.element.style.translate = this.knob.style.translate = '';
    this.element.classList.remove('held', 'full');
  }
}

/** Przycisk, który działa po dotknięciu, a przeciągnięty też celuje. */
class DragButton {
  x = 0;
  y = 0;
  private pointer: number | null = null;
  private startX = 0;
  private startY = 0;

  constructor(element: HTMLElement, onPress: () => void, onRelease: () => void) {
    element.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      if (this.pointer !== null) return;
      this.pointer = event.pointerId;
      this.startX = event.clientX;
      this.startY = event.clientY;
      this.x = this.y = 0;
      onPress();
    });
    addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.pointer) return;
      this.x = event.clientX - this.startX;
      this.y = event.clientY - this.startY;
    });
    addEventListener('pointerup', (event) => {
      if (event.pointerId !== this.pointer) return;
      onRelease();
      this.clear();
    });
    addEventListener('pointercancel', (event) => {
      if (event.pointerId === this.pointer) this.clear();
    });
  }

  clear(): void {
    this.pointer = null;
    this.x = this.y = 0;
  }

  get dragged(): boolean {
    return Math.hypot(this.x, this.y) > DRAG_FROM;
  }

  /** Od 0 do 1, jak daleko odjechał palec. */
  get far(): number {
    return Math.min(1, Math.hypot(this.x, this.y) / DRAG_FULL);
  }
}

/** To, co wejście musi wiedzieć o widoku. */
export interface View {
  toWorld(x: number, y: number): { x: number; y: number };
  toWorldDirection(x: number, y: number): { x: number; y: number };
}

export type CameraMove = 'view' | 'turn' | 'tilt' | 'closer' | 'farther';

export interface Actions {
  light(): void;
  pause(): void;
  medkit(): void;
  camera(move: CameraMove, amount?: number): void;
}

export class Input {
  private readonly moveStick: Stick;
  private readonly aimStick: Stick;
  private readonly surface: HTMLElement;
  private readonly keys = new Set<string>();
  private mouse: { x: number; y: number; down: boolean } | null = null;
  private wantsReload = false;
  private readonly trigger: DragButton;
  private readonly tosser: DragButton;
  private pulls = 0;
  private wantsToss = false;
  private sinceAimed = 99;
  /** Kierunek z gałki, zanim pomoc w celowaniu przyciągnie go do wroga. */
  private smooth = 0;
  /** Wybrany rodzaj granatu. */
  kind: GrenadeKind = 'frag';
  /** Rzut, w który gracz właśnie celuje palcem. */
  preview: Toss | null = null;
  /** Cel z poprzedniej klatki, bo w chwili rzutu palca już nie ma na ekranie. */
  private tossed: Toss | null = null;

  constructor(surface: HTMLElement, actions: Actions) {
    const find = (selector: string) => surface.querySelector<HTMLElement>(selector)!;
    this.surface = surface;
    this.moveStick = new Stick(find('.stick.move'));
    this.aimStick = new Stick(find('.stick.aim'));
    this.trigger = new DragButton(find('.trigger'), () => this.pulls++, () => {});
    this.tosser = new DragButton(find('.grenade'), () => {}, () => (this.wantsToss = true));

    surface.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') {
        this.mouse = { x: event.clientX, y: event.clientY, down: true };
        if (settings.fire === 'button') this.pulls++;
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
        if (settings.fire === 'button' && this.aimStick.owns(event) && this.aimStick.isTap(event)) this.pulls++;
        for (const stick of [this.moveStick, this.aimStick]) if (stick.owns(event)) stick.release();
      });
    }

    addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.keys.add(event.code);
      if (event.code === 'KeyF') actions.light();
      if (event.code === 'KeyR') this.reload();
      if (event.code === 'KeyG') this.wantsToss = true;
      if (event.code === 'KeyQ') this.nextKind();
      if (event.code === 'KeyH') actions.medkit();
      if (event.code === 'KeyV') actions.camera('view');
      if (event.code === 'KeyE') actions.camera('turn');
      if (event.code === 'KeyC') actions.camera('tilt');
      if (event.code === 'Escape' || event.code === 'KeyP') actions.pause();
    });
    surface.addEventListener('wheel', (event) => actions.camera(event.deltaY < 0 ? 'closer' : 'farther', 0.05), { passive: true });
    addEventListener('keyup', (event) => this.keys.delete(event.code));
    addEventListener('blur', () => this.clear());
  }

  reload(): void {
    this.wantsReload = true;
  }

  nextKind(): void {
    this.kind = GRENADES[(GRENADES.indexOf(this.kind) + 1) % GRENADES.length]!;
  }

  clear(): void {
    this.trigger.clear();
    this.tosser.clear();
    this.pulls = 0;
    this.wantsToss = false;
    this.preview = this.tossed = null;
    this.keys.clear();
    this.moveStick.release();
    this.aimStick.release();
    this.wantsReload = false;
    if (this.mouse) this.mouse.down = false;
  }

  /** Zamienia gałki, przyciski, klawisze i mysz na ruch gracza. */
  apply(world: World, player: Fighter, view: View, dt: number): void {
    const { controls } = player;
    const held = (...codes: string[]) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
    const move = this.moveStick;
    const walk = view.toWorldDirection(
      held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') || (move.size > DEAD_ZONE ? move.x : 0),
      held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp') || (move.size > DEAD_ZONE ? move.y : 0),
    );
    controls.moveX = walk.x;
    controls.moveY = walk.y;
    controls.reload = this.wantsReload;
    controls.pulls = Math.min(3, controls.pulls + this.pulls);
    controls.fire = false;
    this.wantsReload = false;
    this.pulls = 0;

    const { fire } = settings;
    const aim = this.aimStick;
    const { trigger, tosser } = this;
    const pointer = trigger.dragged ? trigger : aim.active && aim.size > DEAD_ZONE ? aim : null;
    let mouseReach = 0;
    this.sinceAimed += dt;
    if (this.mouse) {
      const box = this.surface.getBoundingClientRect();
      const point = view.toWorld((this.mouse.x - box.left) / box.width, (this.mouse.y - box.top) / box.height);
      controls.aim = Math.atan2(point.y - player.y, point.x - player.x);
      mouseReach = Math.hypot(point.y - player.y, point.x - player.x);
      controls.fire = (fire !== 'button' && this.mouse.down) || (fire === 'auto' && laserOnEnemy(world, player));
    } else if (pointer) {
      const way = view.toWorldDirection(pointer.x, pointer.y);
      const wanted = Math.atan2(way.y, way.x);
      // Pierwszy ruch ustawia celownik od razu, a potem lekko wygładza drżenie palca.
      const follow = this.sinceAimed > 0.2 ? 1 : 1 - Math.exp(-dt * AIM_SPEED);
      this.smooth += wrapAngle(wanted - this.smooth) * follow;
      controls.aim = helpAim(world, player, this.smooth);
      this.sinceAimed = 0;
      controls.fire = fire === 'auto' ? laserOnEnemy(world, player) : fire === 'edge' && aim.far;
    } else if (!aim.active && this.sinceAimed > AIM_KEPT && move.size > DEAD_ZONE) {
      // Bez celowania ludzik patrzy tam, gdzie idzie.
      controls.aim = Math.atan2(walk.y, walk.x);
    }

    let toss: Toss = { kind: this.kind, aim: controls.aim, reach: Math.min(MOST_REACH, mouseReach || SHORT_TOSS) };
    if (tosser.dragged) {
      const way = view.toWorldDirection(tosser.x, tosser.y);
      toss = { kind: this.kind, aim: Math.atan2(way.y, way.x), reach: Math.max(70, tosser.far * MOST_REACH) };
    }
    this.preview = tosser.dragged && !this.wantsToss ? toss : null;
    if (this.wantsToss && player.grenades[GRENADES.indexOf(this.kind)]) controls.toss = this.tossed ?? toss;
    this.wantsToss = false;
    this.tossed = this.preview;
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
