import { areEnemies, GRENADES, type GrenadeKind, MAX_HP, type Fighter, type World, type WorldEvent } from './game/world.ts';
import { ARMOR } from './game/gear.ts';
import { t } from './language.ts';
import { FARTHEST, NEAREST, settings } from './settings.ts';
import { LOOKS } from './view/figures.ts';

const KIND_NAMES = {
  frag: { pl: 'Wybuchowy', en: 'Explosive' },
  smoke: { pl: 'Dymny', en: 'Smoke' },
  flash: { pl: 'Oślepiający', en: 'Flash' },
};

const FEED_SIZE = 4;
const FEED_TIME = 4000;

/** Napisy nad grą: życie, naboje, wynik i to, kto kogo trafił. */
export class Hud {
  readonly root: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly hp: HTMLElement;
  private readonly ammo: HTMLElement;
  private readonly barrel: HTMLElement;
  private readonly score: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly notice: HTMLElement;
  private readonly light: HTMLElement;
  private readonly grenade: HTMLElement;
  private readonly grenadesLeft: HTMLElement;
  private readonly kindName: HTMLElement;
  private readonly medkit: HTMLElement;
  private readonly medkitsLeft: HTMLElement;
  private readonly armor: HTMLElement;
  private readonly panel: HTMLElement;
  private noticeUntil = 0;
  private shown = new Map<HTMLElement, string>();

  constructor(root: HTMLElement) {
    this.root = root;
    const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
    this.bar = find('.health i');
    this.hp = find('.health b');
    this.ammo = find('.ammo');
    this.barrel = find('.barrel i');
    this.score = find('.score');
    this.feed = find('.feed');
    this.notice = find('.notice');
    this.light = find('.light');
    this.grenade = find('.grenade');
    this.grenadesLeft = find('.grenade b');
    this.kindName = find('.kind');
    this.medkit = find('.medkit');
    this.medkitsLeft = find('.medkit b');
    this.armor = find('.armor');
    this.panel = find('.camera-panel');
  }

  start(): void {
    this.feed.replaceChildren();
    this.noticeUntil = 0;
    this.shown.clear();
    this.root.querySelector('.light')!.ariaLabel = t({ pl: 'Latarka', en: 'Flashlight' });
    this.root.querySelector('.reload')!.ariaLabel = t({ pl: 'Przeładuj', en: 'Reload' });
    this.root.querySelector('.trigger')!.ariaLabel = t({ pl: 'Strzał', en: 'Shoot' });
    this.grenade.ariaLabel = t({ pl: 'Rzuć granat', en: 'Throw a grenade' });
    this.medkit.ariaLabel = t({ pl: 'Użyj apteczki', en: 'Use a medkit' });
    this.root.querySelector('.round.camera')!.ariaLabel = t({ pl: 'Kamera', en: 'Camera' });
    this.panel.hidden = true;
    this.root.classList.remove('camera-open');
    this.camera();
    this.root.querySelector('.pause')!.ariaLabel = t({ pl: 'Pauza', en: 'Pause' });
  }

  /** Otwiera albo zamyka przyciski kamery. Gra idzie dalej, więc od razu widać zmianę. */
  toggleCamera(): void {
    this.panel.hidden = !this.panel.hidden;
    this.root.classList.toggle('camera-open', !this.panel.hidden);
  }

  /** Napisy na przyciskach kamery. */
  camera(): void {
    const labels = {
      view: settings.view === 'iso' ? t({ pl: 'Z góry', en: 'Top' }) : t({ pl: 'Z ukosa', en: 'Angled' }),
      turn: t({ pl: 'Obróć', en: 'Turn' }),
      tilt: { low: t({ pl: 'Kąt: niski', en: 'Angle: low' }), middle: t({ pl: 'Kąt: średni', en: 'Angle: mid' }), high: t({ pl: 'Kąt: wysoki', en: 'Angle: high' }) }[settings.tilt],
      closer: t({ pl: 'Przybliż', en: 'Closer' }),
      farther: t({ pl: 'Oddal', en: 'Farther' }),
    };
    for (const [name, label] of Object.entries(labels)) this.panel.querySelector(`.${name}`)!.textContent = label;
    this.panel.querySelector('.closer')!.classList.toggle('empty', settings.zoom >= NEAREST);
    this.panel.querySelector('.farther')!.classList.toggle('empty', settings.zoom <= FARTHEST);
  }

  /** `medkitWait` to sekundy do następnej apteczki z ekwipunku. */
  update(world: World, player: Fighter, kind: GrenadeKind, medkitWait: number): void {
    const hp = Math.max(0, Math.ceil(player.hp));
    this.bar.style.scale = `${hp / MAX_HP} 1`;
    this.root.classList.toggle('weak', player.alive && hp <= 35);
    this.write(this.hp, String(hp));
    this.barrel.style.scale = `${player.alive ? player.warm : 0} 1`;
    this.root.classList.toggle('overheated', player.alive && player.overheated);
    this.write(this.ammo, player.reloading > 0 ? t({ pl: 'Przeładowanie…', en: 'Reloading…' }) : player.overheated ? t({ pl: 'Broń stygnie…', en: 'Cooling down…' }) : `${player.ammo} / ${player.gun.magazine}`);
    const left = player.grenades[GRENADES.indexOf(kind)] ?? 0;
    this.write(this.grenadesLeft, String(left));
    this.write(this.kindName, t(KIND_NAMES[kind]));
    this.grenade.dataset.kind = kind;
    this.grenade.classList.toggle('empty', left === 0);
    this.medkit.hidden = settings.medkits === 0 && medkitWait <= 0;
    this.write(this.medkitsLeft, medkitWait > 0 ? `${Math.ceil(medkitWait)} s` : String(settings.medkits));
    this.medkit.classList.toggle('empty', medkitWait > 0 || settings.medkits === 0 || player.hp >= MAX_HP);
    this.medkit.classList.toggle('needed', player.alive && hp <= 45 && medkitWait <= 0 && settings.medkits > 0);
    this.armor.hidden = !settings.helmet && !settings.vest;
    for (const part of ['helmet', 'vest'] as const) {
      const bar = this.armor.querySelector<HTMLElement>(`.${part}`)!;
      bar.hidden = !settings[part];
      bar.querySelector<HTMLElement>('i')!.style.scale = `${player[part] / ARMOR[part].points} 1`;
    }
    this.light.classList.toggle('on', player.light);
    this.write(this.score, scoreLine(world, player));
    if (!player.alive && !world.over) {
      this.write(this.notice, t({ pl: 'Wracasz za', en: 'Back in' }) + ` ${Math.max(1, Math.ceil(player.respawnIn))}`);
    } else if (performance.now() > this.noticeUntil) {
      this.write(this.notice, '');
      this.notice.dataset.details = '';
    }
  }

  react(event: WorldEvent, player: Fighter): void {
    if (event.type === 'wave') this.say(t({ pl: `Fala ${event.number}`, en: `Wave ${event.number}` }));
    if (event.type !== 'out') return;
    const item = document.createElement('li');
    item.append(nameTag(event.by, player), event.head ? t({ pl: ' ▸ w głowę ▸ ', en: ' ▸ headshot ▸ ' }) : ' ▸ ', nameTag(event.target, player));
    if (event.by === player || event.target === player) item.className = 'mine';
    this.feed.append(item);
    while (this.feed.childElementCount > FEED_SIZE) this.feed.firstElementChild!.remove();
    setTimeout(() => item.remove(), FEED_TIME);
  }

  /** `details` to mały dopisek pod spodem, na przykład stan łącza. */
  say(text: string, details = ''): void {
    this.write(this.notice, text);
    this.notice.dataset.details = details;
    this.noticeUntil = performance.now() + 1800;
  }

  /** Zmienia napis tylko wtedy, gdy jest inny, żeby nie układać strony od nowa w każdej klatce. */
  private write(element: HTMLElement, text: string): void {
    if (this.shown.get(element) === text) return;
    this.shown.set(element, text);
    // Wynik ma w sobie znaczniki, a w pozostałych napisach mogą być imiona z innych telefonów.
    if (element === this.score) element.innerHTML = text;
    else element.textContent = text;
  }
}

export function nameOf(fighter: Fighter, player: Fighter): string {
  return fighter === player ? t({ pl: 'Ty', en: 'You' }) : fighter.name;
}

function nameTag(fighter: Fighter, player: Fighter): HTMLElement {
  const tag = document.createElement('span');
  tag.textContent = nameOf(fighter, player);
  tag.style.color = LOOKS[fighter.look % LOOKS.length]!.shirt;
  return tag;
}

function scoreLine(world: World, player: Fighter): string {
  if (world.config.mode === 'survival') {
    const left = world.fighters.filter((fighter) => areEnemies(player, fighter)).length;
    return `<b>${t({ pl: 'Fala', en: 'Wave' })} ${world.wave}</b><small>${t({ pl: 'Wrogów', en: 'Enemies' })}: ${left} · ${t({ pl: 'Życia', en: 'Lives' })}: ${world.lives}</small>`;
  }
  const seconds = Math.max(0, Math.ceil(world.timeLeft));
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  if (world.config.mode === 'team') {
    const [ours, theirs] = world.teamScore;
    return `<b><span style="color:${LOOKS[0]!.shirt}">${ours}</span> : <span style="color:${LOOKS[1]!.shirt}">${theirs}</span></b><small>${time} · ${t({ pl: 'do', en: 'to' })} ${world.goal}</small>`;
  }
  const place = 1 + world.fighters.filter((fighter) => fighter.kills > player.kills).length;
  return `<b>${player.kills} / ${world.goal}</b><small>${time} · ${t({ pl: `${place}. miejsce`, en: `Place ${place}` })}</small>`;
}
