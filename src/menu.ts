import { version } from '../package.json';
import { ARMOR, GEAR, HELMET, MOST_MEDKITS, VEST, type GearId } from './game/gear.ts';
import { GUN_TYPES, gunCode, gunOf, GUNS, MOD_INFO, MODS, type GunId, type GunType, type ModId } from './game/guns.ts';
import { MAPS } from './game/maps.ts';
import { SKINS, type SkinKind } from './game/skins.ts';
import { ROUNDS, type Config, type Fighter, type World } from './game/world.ts';
import { nameOf } from './hud.ts';
import { t, type Words } from './language.ts';
import { PROJECT_URL, STUDIO_URL } from './links.ts';
import { cleanName, RoomFailure, type HostRoom } from './net/room.ts';
import { change, chosenGear, chosenGun, chosenStyle, settings, type Difficulty, type FireMode, type ModeId, type RoundLength, type Stains, type TimeOfDay, type ViewMode } from './settings.ts';
import { sound } from './sound.ts';
import type { Update } from './updates.ts';
import { drawTallFighter, LOOKS, mannequin } from './view/figures.ts';
import { Projection } from './view/projection.ts';
import { gearPicture, gunPicture } from './view/gunArt.ts';
import { drawMap } from './view/mapArt.ts';

export interface MenuActions {
  play(): void;
  resume(): void;
  quit(): void;
  hostGame(name: string): Promise<void>;
  joinGame(code: string, name: string): Promise<void>;
  leave(): void;
  /** Zmieniła się mapa, pora, tryb, poziom albo liczba wrogów. */
  planChanged(): void;
}

type Screen = 'none' | 'title' | 'setup' | 'together' | 'waiting' | 'options' | 'credits' | 'armory' | 'wardrobe' | 'pause' | 'results';

const MODES: { id: ModeId; name: Words; about: Words }[] = [
  { id: 'deathmatch', name: { pl: 'Deathmatch', en: 'Deathmatch' }, about: { pl: 'Każdy na każdego', en: 'Everyone for themselves' } },
  { id: 'team', name: { pl: 'Drużynowy', en: 'Team' }, about: { pl: 'Niebiescy na pomarańczowych', en: 'Blue against orange' } },
  { id: 'survival', name: { pl: 'Przetrwanie', en: 'Survival' }, about: { pl: 'Coraz większe fale', en: 'Growing waves' } },
];

export interface Pay {
  earned: number;
  /** Część z `earned`, którą dała wygrana albo przetrwane fale. */
  bonus: number;
}

/** Kwota w walucie wybranego języka. */
export function cash(amount: number): string {
  return t({ pl: `${amount} zł`, en: `$${amount}` });
}

const previews = new Map<string, HTMLCanvasElement>();

export class Menu {
  screen: Screen = 'none';
  private readonly root: HTMLElement;
  private readonly actions: MenuActions;
  private update: Update | null = null;
  private back: () => void = () => {};

  constructor(root: HTMLElement, actions: MenuActions) {
    this.root = root;
    this.actions = actions;
  }

  offerUpdate(update: Update): void {
    this.update = update;
    if (this.screen === 'title') this.title();
  }

  /** Przycisk „wstecz” w telefonie. Zwraca false, gdy nie ma dokąd wracać. */
  goBack(): boolean {
    if (this.screen === 'none' || this.screen === 'title') return false;
    this.back();
    return true;
  }

  close(): void {
    this.show('none');
  }

  title(): void {
    const side = element('div', 'side');
    side.append(
      button(t({ pl: 'Graj', en: 'Play' }), () => this.setup(), 'primary big'),
      button(t({ pl: 'Graj razem', en: 'Play together' }), () => this.together()),
      this.shops(() => this.title()),
      button(t({ pl: 'Opcje', en: 'Options' }), () => this.options(() => this.title())),
      link(t({ pl: 'Strona projektu', en: 'Project page' }), PROJECT_URL),
    );
    const update = this.update;
    if (update) {
      side.prepend(button(t({ pl: `Jest nowa wersja ${update.version}! Dotknij`, en: `New version ${update.version}! Tap here` }), () => update.apply(), 'update'));
    }
    const name = element('div', 'name');
    name.innerHTML = `<h1>Alus <span>Shooting</span></h1><p>${t({ pl: 'Wersja', en: 'Version' })} ${version}</p>`;
    const footer = element('footer', '');
    footer.append('© 2026', link('DavIT Futures', STUDIO_URL), button(t({ pl: 'O autorach', en: 'Credits' }), () => this.credits(), 'link'));
    name.append(footer);
    this.show('title', name, side);
  }

  private credits(): void {
    this.back = () => this.title();
    const box = element('div', 'authors');
    const line = (role: string, ...who: (Node | string)[]) => {
      const row = element('p', '');
      const label = element('small', '');
      label.textContent = role;
      row.append(label, ...who);
      box.append(row);
    };
    line(t({ pl: 'Autorzy', en: 'Authors' }), t({ pl: 'Alus i wujek Dawid', en: 'Alus and Uncle Dawid' }));
    line(t({ pl: 'Współautor', en: 'Co-author' }), link('DavIT Futures', STUDIO_URL));
    line(t({ pl: 'Pomysły', en: 'Ideas' }), t({ pl: 'wspólne', en: 'all of us together' }));
    const tools = element('p', 'about');
    tools.textContent = t({ pl: 'W grze działają też: Capacitor, PeerJS oraz kroje pisma Rubik i Russo One.', en: 'The game also uses Capacitor, PeerJS and the Rubik and Russo One typefaces.' });
    const year = element('p', 'about');
    year.textContent = `Alus Shooting ${version} · © 2026 DavIT Futures`;
    box.append(tools, year);
    this.show('credits', header(t({ pl: 'O autorach', en: 'Credits' }), () => this.back()), box);
  }

  /** Gra na kilku telefonach: jeden zakłada grę, a reszta wpisuje jego kod. */
  together(problem = '', lastCode = ''): void {
    this.back = () => this.title();
    const name = input(t({ pl: 'Twoje imię', en: 'Your name' }), settings.name);
    name.maxLength = 12;
    const code = input(t({ pl: 'Kod gry', en: 'Game code' }), lastCode);
    code.inputMode = 'numeric';
    code.maxLength = 5;
    const status = element('p', 'about');
    status.setAttribute('role', 'status');
    status.textContent = problem;

    const connect = async (work: (name: string) => Promise<void>) => {
      change({ name: cleanName(name.value) });
      const buttons = [...this.root.querySelectorAll('button')];
      for (const one of buttons) one.disabled = true;
      status.textContent = t({ pl: 'Łączę…', en: 'Connecting…' });
      try {
        await work(settings.name || t({ pl: 'Gracz', en: 'Player' }));
      } catch (error) {
        for (const one of buttons) one.disabled = false;
        status.textContent = explain(error);
      }
    };
    const host = element('div', 'half');
    const hostText = element('p', 'about');
    hostText.textContent = t({ pl: 'Dostaniesz kod dla drugiego telefonu i wybierzesz mapę.', en: 'You get a code for the other phone and choose the map.' });
    host.append(heading(t({ pl: 'Załóż grę', en: 'Start a game' })), hostText, button(t({ pl: 'Załóż grę', en: 'Start a game' }), () => void connect((me) => this.actions.hostGame(me)), 'primary'));
    const join = element('div', 'half');
    join.append(
      heading(t({ pl: 'Dołącz', en: 'Join' })),
      field(t({ pl: 'Kod z drugiego telefonu', en: 'Code from the other phone' }), code),
      button(t({ pl: 'Dołącz', en: 'Join' }), () => {
        if (/^\d{5}$/.test(code.value.trim())) void connect((me) => this.actions.joinGame(code.value.trim(), me));
        else status.textContent = t({ pl: 'Kod ma pięć cyfr.', en: 'The code has five digits.' });
      }, 'primary'),
    );
    const halves = element('div', 'halves');
    halves.append(host, join);
    this.show('together', header(t({ pl: 'Graj razem', en: 'Play together' }), () => this.back()), field(t({ pl: 'Twoje imię', en: 'Your name' }), name), halves, status);
  }

  /** Drugi telefon widzi na bieżąco, co wybiera pierwszy, i też może zacząć grę. */
  waiting(names: string[], plan: Config): void {
    this.back = () => this.actions.leave();
    const box = element('div', 'box');
    const text = element('p', 'about');
    const mode = MODES.find((one) => one.id === plan.mode);
    const map = MAPS.find((one) => one.id === plan.map);
    const choice = [map && t(map.name), plan.time === 'day' ? t({ pl: 'Dzień', en: 'Day' }) : t({ pl: 'Noc', en: 'Night' }), mode && t(mode.name)];
    text.append(`${names[0] ?? ''}: `, strong(choice.filter(Boolean).join(', ')));
    const start = button(t({ pl: 'Start', en: 'Start' }), () => {
      start.disabled = true;
      start.textContent = t({ pl: 'Zaczynamy…', en: 'Starting…' });
      this.actions.play();
      // Gdyby prośba przepadła, można dotknąć jeszcze raz.
      setTimeout(() => {
        start.disabled = false;
        start.textContent = t({ pl: 'Start', en: 'Start' });
      }, 3000);
    }, 'primary');
    box.append(heading(t({ pl: 'Połączono!', en: 'Connected!' })), playerList(names), text, start, button(t({ pl: 'Wyjdź', en: 'Leave' }), () => this.actions.leave()));
    this.show('waiting', box);
  }

  setup(room: HostRoom | null = null): void {
    this.back = () => (room ? this.actions.leave() : this.title());
    const maps = element('div', 'maps');
    maps.setAttribute('role', 'radiogroup');
    maps.ariaLabel = t({ pl: 'Mapa', en: 'Map' });
    for (const map of MAPS) {
      const card = element('button', 'map') as HTMLButtonElement;
      card.type = 'button';
      card.setAttribute('role', 'radio');
      card.append(preview(map.id), document.createTextNode(t(map.name)));
      card.addEventListener('click', () => {
        sound.tap();
        change({ map: map.id });
        mark();
      });
      card.dataset.id = map.id;
      maps.append(card);
    }
    const mark = () => {
      for (const card of maps.children as HTMLCollectionOf<HTMLElement>) card.ariaChecked = String(card.dataset.id === settings.map);
      maps.classList.toggle('night', settings.time === 'night');
    };

    const about = element('p', 'about');
    const describe = () => {
      const best = settings.bestWave[settings.map];
      const round = ROUNDS[settings.length];
      const minutes = (settings.mode === 'team' ? round.teamTime : round.time) / 60;
      const goal = settings.mode === 'team' ? round.teamGoal : round.goal;
      about.textContent = t(MODES.find((mode) => mode.id === settings.mode)!.about);
      if (settings.mode === 'survival') about.textContent += `. ${t({ pl: `Życia: ${round.lives}`, en: `Lives: ${round.lives}` })}`;
      else about.textContent += `. ${t({ pl: `Do ${goal} trafionych albo ${minutes} minut`, en: `First to ${goal}, or ${minutes} minutes` })}`;
      if (room && settings.mode !== 'deathmatch') about.textContent += `. ${t({ pl: 'Gracie w jednej drużynie', en: 'You play on the same team' })}`;
      if (room && settings.mode === 'deathmatch') about.textContent += `. ${t({ pl: 'Gracie przeciwko sobie, a 0 wrogów to pojedynek', en: 'You play against each other, and 0 enemies is a duel' })}`;
      if (settings.mode === 'survival' && best) about.textContent += `. ${t({ pl: 'Rekord: fala', en: 'Best: wave' })} ${best}`;
    };
    maps.addEventListener('click', describe);

    const choices = element('div', 'choices');
    choices.addEventListener('click', () => this.actions.planChanged());
    maps.addEventListener('click', () => this.actions.planChanged());
    choices.append(
      choice<TimeOfDay>(
        t({ pl: 'Pora', en: 'Time' }),
        [['day', t({ pl: 'Dzień', en: 'Day' })], ['night', t({ pl: 'Noc', en: 'Night' })]],
        settings.time,
        (time) => {
          change({ time });
          mark();
        },
      ),
      choice<ModeId>(t({ pl: 'Tryb', en: 'Mode' }), MODES.map((mode) => [mode.id, t(mode.name)]), settings.mode, (mode) => {
        change({ mode });
        describe();
      }),
      choice<Difficulty>(
        t({ pl: 'Poziom', en: 'Level' }),
        [['easy', t({ pl: 'Łatwy', en: 'Easy' })], ['normal', t({ pl: 'Średni', en: 'Normal' })], ['hard', t({ pl: 'Trudny', en: 'Hard' })]],
        settings.difficulty,
        (difficulty) => change({ difficulty }),
      ),
      choice<number>(t({ pl: 'Wrogowie', en: 'Enemies' }), [...(room ? [[0, '0'] as [number, string]] : []), [2, '2'], [3, '3'], [5, '5'], [7, '7']], room ? settings.opponents : Math.max(2, settings.opponents), (opponents) => change({ opponents })),
      choice<RoundLength>(
        t({ pl: 'Mecz', en: 'Match' }),
        [['short', t({ pl: 'Krótki', en: 'Short' })], ['normal', t({ pl: 'Średni', en: 'Medium' })], ['long', t({ pl: 'Długi', en: 'Long' })]],
        settings.length,
        (length) => {
          change({ length });
          describe();
        },
      ),
    );
    choices.append(about);
    mark();
    describe();
    this.show(
      'setup',
      header(room ? '' : t({ pl: 'Wybierz mapę', en: 'Choose a map' }), () => this.back(), ...(room ? [roomInfo(room)] : []), button(t({ pl: 'Start', en: 'Start' }), () => this.actions.play(), 'primary')),
      maps,
      choices,
    );
    maps.querySelector('[aria-checked="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  options(back: () => void): void {
    this.back = back;
    const choices = element('div', 'choices single');
    choices.append(
      choice<FireMode>(
        t({ pl: 'Strzelanie', en: 'Shooting' }),
        [
          ['edge', t({ pl: 'Gałka: seria', en: 'Stick: burst' })],
          ['button', t({ pl: 'Przycisk: 1 kula', en: 'Button: 1 bullet' })],
          ['auto', t({ pl: 'Samo na wrogu', en: 'Automatic on enemy' })],
        ],
        settings.fire,
        (fire) => change({ fire }),
      ),
      choice<ViewMode>(t({ pl: 'Widok', en: 'View' }), [['iso', t({ pl: 'Z ukosa (3D)', en: 'Angled (3D)' })], ['top', t({ pl: 'Prosto z góry', en: 'Straight down' })]], settings.view, (view) => change({ view })),
      choice<Stains>(
        t({ pl: 'Plamy', en: 'Stains' }),
        [['red', t({ pl: 'Czerwone', en: 'Red' })], ['paint', t({ pl: 'Kolorowa farba', en: 'Colored paint' })], ['off', t({ pl: 'Bez plam', en: 'None' })]],
        settings.stains,
        (stains) => change({ stains }),
      ),
      choice<string>(t({ pl: 'Dźwięk', en: 'Sound' }), [['on', t({ pl: 'Włączony', en: 'On' })], ['off', t({ pl: 'Wyłączony', en: 'Off' })]], settings.sound ? 'on' : 'off', (value) =>
        change({ sound: value === 'on' }),
      ),
      choice<'pl' | 'en'>(t({ pl: 'Język', en: 'Language' }), [['pl', 'Polski'], ['en', 'English']], settings.language, (language) => {
        change({ language });
        document.documentElement.lang = language;
        this.options(back);
      }),
    );
    const help = element('p', 'about');
    help.textContent = t({
      pl: 'Lewe kółko: chodzenie. Czerwone kółko: celowanie, a mocno wychylone strzela. Granat: dotknij, żeby rzucić, albo przeciągnij, żeby wycelować. Na komputerze: WASD, mysz, G granat, Q zmiana granatu, F latarka, R przeładowanie, H apteczka, V, E, C i kółko myszy: kamera.',
      en: 'Left circle: walk. Red circle: aim, and push it far to shoot. Grenade: tap to throw, or drag to aim. On a computer: WASD, mouse, G grenade, Q switch grenade, F flashlight, R reload, H medkit, V, E, C and the wheel: camera.',
    });
    this.show('options', header(t({ pl: 'Opcje', en: 'Options' }), () => this.back()), choices, help);
  }

  /** Kupowanie broni i dodatków. `shown` to broń, którą gracz właśnie ogląda. */
  armory(back: () => void, shown: GunId = settings.gun): void {
    this.back = back;
    const type = GUNS.find((gun) => gun.id === shown)!.type;
    const again = (id = shown) => {
      const at = this.root.querySelector('.guns')?.scrollLeft ?? 0;
      this.armory(back, id);
      this.root.querySelector('.guns')!.scrollLeft = at;
    };
    const list = element('div', 'guns');
    list.setAttribute('role', 'radiogroup');
    list.ariaLabel = t({ pl: 'Broń', en: 'Weapon' });
    for (const gun of GUNS.filter((one) => one.type === type)) {
      const own = settings.guns[gun.id];
      const card = element('button', 'gun') as HTMLButtonElement;
      card.type = 'button';
      card.setAttribute('role', 'radio');
      card.ariaChecked = String(gun.id === shown);
      card.innerHTML = gunPicture(gun.id, own?.on, chosenStyle());
      const name = element('b', '');
      name.textContent = gun.name;
      const state = element('small', gun.id === settings.gun ? 'chosen' : '');
      state.textContent = gun.id === settings.gun ? t({ pl: 'W ręku', en: 'Equipped' }) : own ? t({ pl: 'Masz', en: 'Owned' }) : cash(gun.price);
      card.append(name, state);
      card.addEventListener('click', () => {
        // Od razu słychać, jak strzela.
        sound.preview(gunOf(gunCode(gun.id, own?.on)));
        // Broń, którą już masz, od razu trafia do ręki.
        if (own) change({ gun: gun.id });
        again(gun.id);
      });
      list.append(card);
    }

    const kind = GUNS.find((gun) => gun.id === shown)!;
    const own = settings.guns[shown];
    const picture = element('div', 'gun-big');
    picture.innerHTML = gunPicture(shown, own?.on, chosenStyle());
    const about = element('p', 'about');
    about.textContent = t(kind.about);
    picture.append(about);
    if (!own) {
      const missing = kind.price - settings.money;
      const buy = button(missing > 0 ? t({ pl: `Brakuje ${cash(missing)}`, en: `You need ${cash(missing)} more` }) : t({ pl: `Kup za ${cash(kind.price)}`, en: `Buy for ${cash(kind.price)}` }), () => {
        change({ money: settings.money - kind.price, gun: shown, guns: { ...settings.guns, [shown]: { mods: [], on: [] } } });
        sound.money();
        again();
      }, 'primary');
      buy.disabled = missing > 0;
      picture.append(buy);
    }

    const mods = element('div', 'mods');
    for (const id of MODS) mods.append(modButton(shown, id, () => again()));
    const detail = element('div', 'gun-detail');
    detail.append(picture, gunStats(gunCode(shown, own?.on)), mods);
    this.show('armory', this.armoryHeader(back, type), list, detail);
    list.querySelector('[aria-checked="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  /** Zbrojownia i Wygląd obok siebie. */
  private shops(back: () => void): HTMLElement {
    const row = element('div', 'row');
    row.append(
      button(t({ pl: 'Zbrojownia', en: 'Armory' }), () => this.armory(back)),
      button(t({ pl: 'Wygląd', en: 'Look' }), () => this.wardrobe(back)),
    );
    return row;
  }

  /** Stroje, czapki i skórki na broń. `tried` to rzecz, którą gracz właśnie przymierza. */
  private wardrobe(back: () => void, kind: SkinKind = 'outfit', tried = settings[kind]): void {
    this.back = back;
    const has = (id: string) => SKINS[kind][0]!.id === id || settings.skins.includes(`${kind} ${id}`);
    const style = chosenStyle({ [kind]: tried });
    const list = element('div', 'skins');
    list.setAttribute('role', 'radiogroup');
    for (const { id, name, price } of SKINS[kind]) {
      const card = element('button', 'gun skin') as HTMLButtonElement;
      card.type = 'button';
      card.setAttribute('role', 'radio');
      card.ariaChecked = String(id === tried);
      const look = chosenStyle({ [kind]: id });
      if (kind === 'paint') card.innerHTML = gunPicture(settings.gun, settings.guns[settings.gun]?.on, look);
      else card.append(portrait(look));
      const label = element('b', '');
      label.textContent = t(name);
      const on = id === settings[kind];
      const state = element('small', on ? 'chosen' : '');
      state.textContent = on ? t({ pl: 'Założone', en: 'On' }) : has(id) ? t({ pl: 'Masz', en: 'Owned' }) : cash(price);
      card.append(label, state);
      card.addEventListener('click', () => {
        sound.tap();
        // To, co już masz, od razu się zakłada.
        if (has(id)) change({ [kind]: id });
        this.wardrobe(back, kind, id);
      });
      list.append(card);
    }

    const stage = element('div', 'stage');
    stage.append(turntable(style));
    const item = SKINS[kind].find((one) => one.id === tried)!;
    if (has(tried)) {
      const worn = element('p', 'about');
      worn.textContent = kind === 'paint' ? t({ pl: 'Skórka jest na każdej twojej broni.', en: 'The skin is on all your weapons.' }) : kind === 'outfit' ? t({ pl: 'W grze drużynowej koszulka zostaje w kolorze drużyny.', en: 'In team games the shirt keeps the team color.' }) : t({ pl: 'Inna czapka zasłania hełm, ale hełm dalej chroni.', en: 'A different hat covers the helmet, but the helmet still protects.' });
      stage.append(worn);
    } else {
      const missing = item.price - settings.money;
      const buy = button(missing > 0 ? t({ pl: `Brakuje ${cash(missing)}`, en: `You need ${cash(missing)} more` }) : t({ pl: `Kup za ${cash(item.price)}`, en: `Buy for ${cash(item.price)}` }), () => {
        change({ money: settings.money - item.price, skins: [...settings.skins, `${kind} ${tried}`], [kind]: tried });
        sound.money();
        this.wardrobe(back, kind, tried);
      }, 'primary');
      buy.disabled = missing > 0;
      stage.append(buy);
    }

    const tabs: [SkinKind, string][] = [['outfit', t({ pl: 'Strój', en: 'Outfit' })], ['hat', t({ pl: 'Czapka', en: 'Hat' })], ['paint', t({ pl: 'Skórka broni', en: 'Weapon skin' })]];
    const body = element('div', 'wardrobe-body');
    body.append(stage, list);
    this.show('wardrobe', this.shopHeader(tabs, kind, (next) => this.wardrobe(back, next)), body);
  }

  /** Zakładki z typami broni i ekwipunkiem. */
  private armoryHeader(back: () => void, shown: GunType | 'gear'): HTMLElement {
    const tabs: [GunType | 'gear', string][] = [...(Object.keys(GUN_TYPES) as GunType[]).map((type): [GunType, string] => [type, t(GUN_TYPES[type])]), ['gear', t({ pl: 'Ekwipunek', en: 'Gear' })]];
    return this.shopHeader(tabs, shown, (type) => {
      if (type === 'gear') return this.gear(back);
      const guns = GUNS.filter((gun) => gun.type === type);
      // Najpierw broń w ręku, potem ostatnia kupiona, a na końcu najtańsza.
      const first = guns.find((gun) => gun.id === settings.gun) ?? guns.filter((gun) => settings.guns[gun.id]).at(-1) ?? guns[0]!;
      this.armory(back, first.id);
    });
  }

  private shopHeader<T extends string>(all: [T, string][], shown: T, open: (id: T) => void): HTMLElement {
    const tabs = element('div', 'group tabs');
    tabs.setAttribute('role', 'tablist');
    for (const [id, label] of all) {
      const tab = element('button', '') as HTMLButtonElement;
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.ariaSelected = String(id === shown);
      tab.textContent = label;
      tab.addEventListener('click', () => {
        sound.tap();
        open(id);
      });
      tabs.append(tab);
    }
    const money = element('b', 'money');
    money.textContent = cash(settings.money);
    const result = element('header', '');
    const arrow = button('‹', () => this.back(), 'back');
    arrow.ariaLabel = t({ pl: 'Wróć', en: 'Back' });
    result.append(arrow, tabs, money);
    return result;
  }

  /** Apteczki, hełm i kamizelka. */
  private gear(back: () => void): void {
    this.back = back;
    const list = element('div', 'gear');
    for (const { id, name, about, price } of GEAR) {
      const card = element('div', 'gear-card');
      card.innerHTML = gearPicture(id);
      const text = element('p', 'about');
      text.textContent = t(about);
      const full = id === 'medkit' ? settings.medkits >= MOST_MEDKITS : settings[id];
      const missing = price - settings.money;
      const label = full
        ? id === 'medkit' ? t({ pl: 'Masz komplet', en: 'You are full' }) : t({ pl: 'Masz na sobie', en: 'You are wearing it' })
        : missing > 0 ? t({ pl: `Brakuje ${cash(missing)}`, en: `You need ${cash(missing)} more` }) : t({ pl: `Kup za ${cash(price)}`, en: `Buy for ${cash(price)}` });
      const buy = button(label, () => {
        change({ money: settings.money - price, ...bought(id) });
        sound.money();
        this.gear(back);
      }, 'primary');
      buy.disabled = full || missing > 0;
      card.append(heading(t(name) + (id === 'medkit' ? `: ${settings.medkits} / ${MOST_MEDKITS}` : '')), text, buy);
      list.append(card);
    }
    this.show('armory', this.armoryHeader(back, 'gear'), list);
  }

  pause(together = false, room: HostRoom | null = null, details = ''): void {
    this.back = () => this.actions.resume();
    const again = () => this.pause(together, room, details);
    const more = this.shops(again);
    more.append(button(t({ pl: 'Opcje', en: 'Options' }), () => this.options(again)));
    const box = element('div', 'box');
    box.append(
      heading(together ? t({ pl: 'Gra trwa dalej', en: 'The game goes on' }) : t({ pl: 'Pauza', en: 'Paused' })),
      button(t({ pl: 'Graj dalej', en: 'Resume' }), () => this.actions.resume(), 'primary'),
      more,
      button(t({ pl: 'Zakończ grę', en: 'Quit game' }), () => this.actions.quit()),
    );
    // Kto wypadł z gry, może wrócić tym samym kodem.
    if (room) box.firstElementChild!.after(roomInfo(room));
    if (details) {
      const line = element('p', 'about details');
      line.textContent = `${t({ pl: 'Łącze', en: 'Link' })}: ${details}`;
      box.append(line);
    }
    this.show('pause', box);
  }

  results(world: World, player: Fighter, waits: boolean, pay: Pay, again = false): void {
    this.back = () => this.actions.quit();
    const { title, won } = verdict(world, player);
    if (!again) (won ? sound.win : sound.lose)();
    const box = element('div', 'box');
    box.append(heading(title));
    if (world.config.mode !== 'survival') box.append(table(world, player));
    else {
      const summary = element('p', 'about');
      summary.textContent = `${t({ pl: 'Trafieni wrogowie', en: 'Enemies hit' })}: ${player.kills}. ${t({ pl: 'Rekord: fala', en: 'Best: wave' })} ${settings.bestWave[world.map.id] ?? world.wave}`;
      box.append(summary);
    }
    const money = element('div', 'money-row');
    const text = element('p', 'about');
    text.append(t({ pl: 'Zarobione: ', en: 'Earned: ' }), strong(cash(pay.earned)));
    if (pay.bonus) text.append(world.config.mode === 'survival' ? t({ pl: `, w tym ${cash(pay.bonus)} za fale`, en: `, with ${cash(pay.bonus)} for waves` }) : t({ pl: `, w tym ${cash(pay.bonus)} za wygraną`, en: `, with ${cash(pay.bonus)} for the win` }));
    money.append(text, button(t({ pl: 'Zbrojownia', en: 'Armory' }), () => this.armory(() => this.results(world, player, waits, pay, true))));
    box.append(money);
    if (waits) {
      const row = element('div', 'row');
      row.append(
        button(t({ pl: 'Jeszcze raz', en: 'Play again' }), () => this.actions.play(), 'primary'),
        button(t({ pl: 'Wyjdź', en: 'Leave' }), () => this.actions.leave()),
      );
      box.append(row);
      this.show('results', box);
      return;
    }
    const row = element('div', 'row');
    row.append(
      button(t({ pl: 'Jeszcze raz', en: 'Play again' }), () => this.actions.play(), 'primary'),
      button(t({ pl: 'Zmień mapę', en: 'Change map' }), () => {
        this.actions.quit();
        // Grający razem wracają do wyboru mapy już w quit().
        if (this.screen === 'title') this.setup();
      }),
      button(t({ pl: 'Menu', en: 'Menu' }), () => this.actions.leave()),
    );
    box.append(row);
    this.show('results', box);
  }

  private show(screen: Screen, ...content: HTMLElement[]): void {
    this.screen = screen;
    this.root.className = screen;
    this.root.replaceChildren(...content);
  }
}

export function verdict(world: World, player: Fighter): { title: string; won: boolean } {
  if (world.config.mode === 'survival') {
    return { title: t({ pl: `Koniec na fali ${world.wave}`, en: `You reached wave ${world.wave}` }), won: world.wave > 3 };
  }
  if (world.config.mode === 'team') {
    const [ours, theirs] = world.teamScore;
    if (ours === theirs) return { title: t({ pl: 'Remis', en: 'Draw' }), won: false };
    return ours > theirs
      ? { title: t({ pl: 'Niebiescy wygrywają!', en: 'Blue team wins!' }), won: true }
      : { title: t({ pl: 'Pomarańczowi wygrywają', en: 'Orange team wins' }), won: false };
  }
  const place = 1 + world.fighters.filter((fighter) => fighter.kills > player.kills).length;
  return place === 1
    ? { title: t({ pl: 'Wygrywasz!', en: 'You win!' }), won: true }
    : { title: t({ pl: `Koniec! ${place}. miejsce`, en: `The end! Place ${place}` }), won: false };
}

function table(world: World, player: Fighter): HTMLElement {
  const list = [...world.fighters].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  const wrap = element('div', 'table');
  wrap.innerHTML = `<table><thead><tr><th></th><th>${t({ pl: 'Trafieni', en: 'Hits' })}</th><th>${t({ pl: 'Upadki', en: 'Falls' })}</th></tr></thead><tbody></tbody></table>`;
  const body = wrap.querySelector('tbody')!;
  for (const fighter of list) {
    const row = body.insertRow();
    if (fighter === player) row.className = 'mine';
    const dot = element('i', '');
    dot.style.background = LOOKS[fighter.look % LOOKS.length]!.shirt;
    // Imię mogło przyjść z innego telefonu, więc wstawiam je jako zwykły tekst.
    row.insertCell().append(dot, nameOf(fighter, player));
    row.insertCell().textContent = String(fighter.kills);
    row.insertCell().textContent = String(fighter.deaths);
  }
  return wrap;
}

/** Rysuje ludzika na środku płótna. `size` to ile razy jest większy niż w grze. */
function drawModel(canvas: HTMLCanvasElement, style: number, aim: number, size: number): void {
  const ctx = canvas.getContext('2d')!;
  const view = new Projection();
  const gear = chosenGear();
  view.mode = 'iso';
  view.scale = size * 2;
  view.halfWidth = canvas.width / view.scale / 2;
  view.halfHeight = canvas.height / view.scale / 2 + 26;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const armor = { helmet: gear & HELMET ? ARMOR.helmet.points : 0, vest: gear & VEST ? ARMOR.vest.points : 0 };
  drawTallFighter(ctx, view, mannequin(style, chosenGun(), aim, armor), 0, 0);
}

/** Mały ludzik na karcie. */
function portrait(style: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [200, 170];
  drawModel(canvas, style, 0.75, 1.3);
  return canvas;
}

/** Duży ludzik, który powoli się obraca, dopóki jest na ekranie. */
function turntable(style: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [520, 460];
  const turn = (now: number) => {
    drawModel(canvas, style, 0.75 + Math.sin(now / 1400) * 1.6, 2.3);
    if (canvas.isConnected) requestAnimationFrame(turn);
  };
  requestAnimationFrame(turn);
  return canvas;
}

function bought(id: GearId): Partial<typeof settings> {
  return id === 'medkit' ? { medkits: settings.medkits + 1 } : { [id]: true };
}

/** Dodatek do broni: najpierw się go kupuje, a potem można go zakładać i zdejmować. */
function modButton(gun: GunId, id: ModId, done: () => void): HTMLElement {
  const own = settings.guns[gun];
  const info = MOD_INFO[id];
  const has = own?.mods.includes(id) ?? false;
  const on = own?.on.includes(id) ?? false;
  const result = element('button', `mod${on ? ' on' : ''}`) as HTMLButtonElement;
  result.type = 'button';
  result.disabled = !own || (!has && settings.money < info.price);
  if (has) result.ariaPressed = String(on);
  const name = element('b', '');
  name.textContent = t(info.name);
  const about = element('span', '');
  about.textContent = t(info.about);
  const state = element('small', '');
  state.textContent = on ? t({ pl: 'Założone', en: 'On' }) : has ? t({ pl: 'Zdjęte', en: 'Off' }) : cash(info.price);
  result.append(name, state, about);
  result.addEventListener('click', () => {
    if (!own) return;
    const next = { mods: has ? own.mods : [...own.mods, id], on: on ? own.on.filter((other) => other !== id) : [...own.on, id] };
    change({ money: settings.money - (has ? 0 : info.price), guns: { ...settings.guns, [gun]: next } });
    if (!has) sound.money();
    else if (id === 'silencer') sound.preview(gunOf(gunCode(gun, next.on)));
    else sound.tap();
    done();
  });
  return result;
}

/** Paski od 0 do 1, żeby łatwo było porównać bronie. */
function gunStats(code: number): HTMLElement {
  const gun = gunOf(code);
  const list = element('dl', 'stats');
  const rows: [string, number][] = [
    [t({ pl: 'Siła', en: 'Power' }), Math.sqrt((gun.damage * gun.pellets) / 120)],
    [t({ pl: 'Szybkość', en: 'Speed' }), Math.sqrt(0.075 / gun.every)],
    [t({ pl: 'Celność', en: 'Accuracy' }), 1 - Math.min(0.92, (gun.spread + gun.bloom * 0.7) * 5.5)],
    [t({ pl: 'Zasięg', en: 'Range' }), gun.range / 1500],
    [t({ pl: 'Lekkość', en: 'Lightness' }), (gun.pace - 0.6) / 0.45],
  ];
  for (const [label, value] of rows) {
    const name = element('dt', '');
    name.textContent = label;
    const bar = element('dd', '');
    const fill = element('i', '');
    fill.style.width = `${Math.round(Math.max(0.04, Math.min(1, value)) * 100)}%`;
    bar.append(fill);
    list.append(name, bar);
  }
  const name = element('dt', '');
  name.textContent = t({ pl: 'Magazynek', en: 'Magazine' });
  const count = element('dd', 'count');
  count.textContent = String(gun.magazine);
  list.append(name, count);
  return list;
}

function preview(id: string): HTMLCanvasElement {
  let canvas = previews.get(id);
  if (!canvas) {
    canvas = drawMap(MAPS.find((map) => map.id === id)!, 0.16);
    previews.set(id, canvas);
  }
  return canvas;
}

function explain(error: unknown): string {
  const reason = error instanceof RoomFailure ? error.reason : 'offline';
  if (reason === 'not-found') {
    return t({ pl: 'Nie ma gry z tym kodem. Sprawdź cyfry i to, czy oba telefony mają najnowszą wersję gry.', en: 'No game has this code. Check the digits and that both phones have the newest version.' });
  }
  if (reason === 'full') return t({ pl: 'W tej grze nie ma już miejsca.', en: 'This game is full.' });
  return t({ pl: 'Nie udało się połączyć. Sprawdź internet, a najlepiej włącz na obu telefonach to samo Wi-Fi.', en: 'Could not connect. Check the internet, and preferably put both phones on the same Wi-Fi.' });
}

function playerList(names: string[]): HTMLElement {
  const list = element('ul', 'players');
  for (const name of names) {
    const item = element('li', '');
    item.textContent = name;
    list.append(item);
  }
  return list;
}

function roomInfo(room: HostRoom): HTMLElement {
  const info = element('div', 'room');
  const code = element('b', '');
  code.textContent = room.code;
  const label = element('span', '');
  label.textContent = t({ pl: 'Kod gry', en: 'Game code' });
  info.append(label, code, playerList(room.names));
  return info;
}

function input(label: string, value: string): HTMLInputElement {
  const result = document.createElement('input');
  result.value = value;
  result.autocomplete = 'off';
  result.ariaLabel = label;
  return result;
}

function field(label: string, control: HTMLInputElement): HTMLElement {
  const result = element('label', 'field');
  const text = element('span', 'label');
  text.textContent = label;
  result.append(text, control);
  return result;
}

function element(tag: string, className: string): HTMLElement {
  const result = document.createElement(tag);
  result.className = className;
  return result;
}

function strong(text: string): HTMLElement {
  const result = element('strong', '');
  result.textContent = text;
  return result;
}

function heading(text: string): HTMLElement {
  const result = element('h2', '');
  result.textContent = text;
  return result;
}

function button(label: string, onPress: () => void, className = ''): HTMLButtonElement {
  const result = element('button', `button ${className}`) as HTMLButtonElement;
  result.type = 'button';
  result.textContent = label;
  result.addEventListener('click', () => {
    sound.tap();
    onPress();
  });
  return result;
}

function link(label: string, url: string): HTMLElement {
  const result = element('a', 'link') as HTMLAnchorElement;
  result.href = url;
  result.target = '_blank';
  result.rel = 'noopener';
  result.textContent = label;
  return result;
}

function header(title: string, back: () => void, ...more: HTMLElement[]): HTMLElement {
  const result = element('header', '');
  const arrow = button('‹', back, 'back');
  arrow.ariaLabel = t({ pl: 'Wróć', en: 'Back' });
  result.append(arrow, heading(title), ...more);
  return result;
}

function choice<T extends string | number>(label: string, options: [T, string][], current: T, onChange: (value: T) => void): HTMLElement {
  const result = element('div', 'choice');
  const name = element('span', 'label');
  name.textContent = label;
  const group = element('div', 'group');
  group.setAttribute('role', 'radiogroup');
  group.ariaLabel = label;
  for (const [value, text] of options) {
    const item = element('button', '') as HTMLButtonElement;
    item.type = 'button';
    item.setAttribute('role', 'radio');
    item.ariaChecked = String(value === current);
    item.textContent = text;
    item.addEventListener('click', () => {
      for (const other of group.children) other.ariaChecked = String(other === item);
      onChange(value);
      sound.tap();
    });
    group.append(item);
  }
  result.append(name, group);
  return result;
}
