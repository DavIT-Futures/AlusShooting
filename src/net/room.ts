import type { Peer, PeerOptions } from 'peerjs';
import type { Config } from '../game/world.ts';
import { Link } from './link.ts';
import { isRelayKey, newRelayKey, type RelayKey } from './relay.ts';
import type { RemoteControls, Snapshot } from './mirror.ts';

/** Zwiększ po każdej zmianie wiadomości, żeby telefony z różnymi wersjami gry się nie łączyły. */
const PROTOCOL = 10;
export const MOST_PLAYERS = 4;
const CODE_LENGTH = 5;
const CONNECT_TIMEOUT = 25_000;
/** Co tyle ponawia próbę bezpośredniego połączenia, dopóki się nie uda. */
const DIRECT_RETRY = 6000;
const MOST_DIRECT_TRIES = 6;
type FromHost =
  | { type: 'room'; names: string[]; plan: Config }
  /** `game` odróżnia stany tej gry od spóźnionych stanów poprzedniej. */
  | { type: 'start'; config: Config; you: number; game: number }
  | { type: 'lobby' };
type FromGuest = { type: 'hello'; name: string } | { type: 'begin' };

export type RoomError = 'not-found' | 'full' | 'offline';

export class RoomFailure extends Error {
  readonly reason: RoomError;
  constructor(reason: RoomError) {
    super(reason);
    this.reason = reason;
  }
}

/** Serwer PeerJS tylko poznaje telefony ze sobą. Sama gra idzie potem prosto między nimi. */
async function openPeer(id?: string): Promise<Peer> {
  const { Peer } = await import('peerjs');
  const testHost: string | undefined = import.meta.env.VITE_PEER_HOST;
  const options: PeerOptions = testHost ? { host: testHost, port: 9100, path: '/', secure: false } : {};
  const peer = id ? new Peer(id, options) : new Peer(options);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new RoomFailure('offline')), CONNECT_TIMEOUT);
    const fail = (error: Error) => {
      clearTimeout(timer);
      peer.destroy();
      reject(error);
    };
    peer.once('open', () => {
      clearTimeout(timer);
      peer.off('error', fail);
      resolve(peer);
    });
    peer.once('error', fail);
  });
}

const peerId = (code: string) => `alusshooting-${PROTOCOL}-${code}`;

export function cleanName(name: unknown): string {
  return String(name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 12);
}

export interface Guest {
  name: string;
  /** Numer postaci w trwającej grze. */
  fighter: number | null;
  link: Link;
}

export interface HostEvents {
  joined(guest: Guest): void;
  left(guest: Guest): void;
  controls(guest: Guest, controls: RemoteControls): void;
  /** Gość dotknął „Start”. */
  begin(): void;
  /** Mapa i tryb wybrane teraz w menu. */
  plan(): Config;
}

/** Telefon, który założył grę. Liczy całą rozgrywkę i rozsyła jej stan. */
export class HostRoom {
  readonly code: string;
  readonly guests: Guest[] = [];
  /** Wszystkie łącza według klucza, także tych, którzy jeszcze się nie przedstawili. */
  private readonly links = new Map<string, Link>();
  private readonly peer: Peer;
  private readonly name: string;
  private readonly events: HostEvents;

  static async open(name: string, events: HostEvents): Promise<HostRoom> {
    for (let attempt = 0; ; attempt++) {
      const code = String(Math.floor(Math.random() * 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
      try {
        return new HostRoom(code, await openPeer(peerId(code)), name, events);
      } catch (error) {
        // Ten kod ma już ktoś inny, więc losuje następny.
        if ((error as { type?: string }).type === 'unavailable-id' && attempt < 5) continue;
        throw error instanceof RoomFailure ? error : new RoomFailure('offline');
      }
    }
  }

  private constructor(code: string, peer: Peer, name: string, events: HostEvents) {
    this.code = code;
    this.peer = peer;
    this.name = name;
    this.events = events;
    peer.on('connection', (connection) => {
      const key = connection.metadata as unknown;
      if (!isRelayKey(key)) return connection.close();
      // Kolejna próba tego samego telefonu trafia do łącza, które już ma.
      const link = this.links.get(key.topic) ?? this.accept(key);
      link.attach(connection);
    });
    peer.on('error', console.warn);
    // Bez serwera gra trwa dalej, ale nikt nowy nie dołączy, więc łączy się z nim ponownie.
    peer.on('disconnected', () => setTimeout(() => peer.destroyed || peer.reconnect(), 2000));
  }

  get names(): string[] {
    return [this.name, ...this.guests.map((guest) => guest.name)];
  }

  private accept(key: RelayKey): Link {
    const { events } = this;
    let guest: Guest | null = null;
    const link = new Link('host', key, {
      message: (message: FromGuest) => {
        if (message.type === 'begin' && guest) events.begin();
        if (message.type !== 'hello' || guest) return;
        if (this.guests.length + 1 >= MOST_PLAYERS) {
          link.close();
          return;
        }
        guest = { name: cleanName(message.name) || `Gracz ${this.guests.length + 2}`, fighter: null, link };
        this.guests.push(guest);
        this.sendRoom();
        events.joined(guest);
      },
      fast: (controls: RemoteControls) => {
        if (guest && controls) events.controls(guest, controls);
      },
      lost: () => {
        this.links.delete(key.topic);
        const index = guest ? this.guests.indexOf(guest) : -1;
        if (index < 0) return;
        this.guests.splice(index, 1);
        this.sendRoom();
        events.left(guest!);
      },
    });
    this.links.set(key.topic, link);
    return link;
  }

  private send(guest: Guest, message: FromHost): void {
    guest.link.send(message);
  }

  /** Mówi gościom, kto już jest i co wybiera gospodarz. */
  sendRoom(): void {
    for (const guest of this.guests) this.send(guest, { type: 'room', names: this.names, plan: this.events.plan() });
  }

  start(guest: Guest, config: Config, fighter: number, game: number): void {
    guest.fighter = fighter;
    this.send(guest, { type: 'start', config, you: fighter, game });
  }

  lobby(): void {
    for (const guest of this.guests) {
      guest.fighter = null;
      this.send(guest, { type: 'lobby' });
    }
  }

  sendState(state: Snapshot): void {
    for (const guest of this.guests) if (guest.fighter !== null) guest.link.sendFast(state);
  }

  describe(): string {
    return this.guests.map((guest) => `${guest.name}: ${guest.link.describe()}`).join(' · ');
  }

  close(): void {
    for (const link of this.links.values()) link.close();
    setTimeout(() => this.peer.destroy(), 500);
  }
}

export interface GuestEvents {
  room(names: string[], plan: Config): void;
  start(config: Config, you: number, game: number): void;
  state(state: Snapshot): void;
  lobby(): void;
  /** `details` opisuje łącze w chwili, gdy się urwało. */
  closed(details: string): void;
}

/** Telefon, który dołączył kodem. Wysyła ruchy gałek i pokazuje stan gry z pierwszego telefonu. */
export class GuestRoom {
  private readonly peer: Peer;
  private readonly link: Link;
  private readonly retry: ReturnType<typeof setInterval>;

  static async join(code: string, name: string, events: GuestEvents): Promise<GuestRoom> {
    let peer: Peer;
    try {
      peer = await openPeer();
    } catch {
      throw new RoomFailure('offline');
    }
    const key = newRelayKey();
    return new Promise((resolve, reject) => {
      let room: GuestRoom | null = null;
      const link: Link = new Link('guest', key, {
        message: (message: FromHost) => {
          // Pierwsza wiadomość znaczy, że gospodarz przyjął gracza.
          if (!room) {
            clearTimeout(timer);
            room = new GuestRoom(peer, link, retry);
            resolve(room);
          }
          if (message.type === 'room') events.room(message.names.map(cleanName), message.plan);
          if (message.type === 'start') events.start(message.config, message.you, message.game);
          if (message.type === 'lobby') events.lobby();
        },
        fast: (state: Snapshot) => events.state(state),
        lost: () => {
          clearInterval(retry);
          if (room) events.closed(link.describe());
          else fail('full');
        },
      });
      const fail = (reason: RoomError) => {
        if (room) return;
        clearTimeout(timer);
        clearInterval(retry);
        link.close();
        peer.destroy();
        reject(new RoomFailure(reason));
      };
      const timer = setTimeout(() => fail('offline'), CONNECT_TIMEOUT);
      peer.on('error', (error) => {
        if (error.type === 'peer-unavailable') fail('not-found');
        else console.warn(error);
      });

      // Razem z prośbą o połączenie idzie klucz, więc oba telefony od razu mają też drogę przez internet.
      let tries = 0;
      const knock = () => {
        if (link.directWorks || peer.disconnected || tries++ >= MOST_DIRECT_TRIES) return;
        const connection = peer.connect(peerId(code), { reliable: true, serialization: 'json', metadata: key });
        if (connection) link.attach(connection);
      };
      const retry = setInterval(knock, DIRECT_RETRY);
      knock();
      link.send({ type: 'hello', name } satisfies FromGuest);
    });
  }

  private constructor(peer: Peer, link: Link, retry: ReturnType<typeof setInterval>) {
    this.peer = peer;
    this.retry = retry;
    this.link = link;
  }

  /** Prosi pierwszy telefon, żeby zaczął grę. */
  begin(): void {
    this.link.send({ type: 'begin' } satisfies FromGuest);
  }

  sendControls(controls: RemoteControls): void {
    this.link.sendFast(controls);
  }

  describe(): string {
    return this.link.describe();
  }

  close(): void {
    clearInterval(this.retry);
    this.link.close();
    setTimeout(() => this.peer.destroy(), 500);
  }
}
