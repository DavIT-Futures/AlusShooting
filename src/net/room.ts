import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import type { Config } from '../game/world.ts';
import type { RemoteControls, Snapshot } from './mirror.ts';

/** Zwiększ po każdej zmianie wiadomości, żeby telefony z różnymi wersjami gry się nie łączyły. */
const PROTOCOL = 2;
export const MOST_PLAYERS = 4;
const CODE_LENGTH = 5;
const CONNECT_TIMEOUT = 15_000;
/**
 * Telefony co sekundę dają sobie znak. Zerwane łącze czasem samo tego nie zgłasza,
 * więc po tylu sekundach ciszy uznajemy, że drugiego telefonu już nie ma.
 */
const SIGN_EVERY = 1000;
const MOST_MISSED = 12;
/** Gdy łącze nie nadąża, pomija stan gry zamiast ustawiać go w coraz dłuższej kolejce. */
const MOST_WAITING_BYTES = 40_000;

type FromHost =
  | { type: 'room'; names: string[]; plan: Config }
  | { type: 'sign' }
  | { type: 'start'; config: Config; you: number }
  | { type: 'state'; state: Snapshot }
  | { type: 'lobby' };
type FromGuest = { type: 'hello'; name: string } | { type: 'begin' } | { type: 'sign' } | { type: 'controls'; controls: RemoteControls };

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
  connection: DataConnection;
  missed: number;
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
  private readonly peer: Peer;
  private readonly name: string;
  private readonly events: HostEvents;
  private readonly timer: ReturnType<typeof setInterval>;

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
    this.timer = setInterval(() => this.checkGuests(), SIGN_EVERY);
    peer.on('connection', (connection) => this.accept(connection));
    peer.on('error', console.warn);
    // Bez serwera gra trwa dalej, ale nikt nowy nie dołączy, więc łączy się z nim ponownie.
    peer.on('disconnected', () => setTimeout(() => peer.destroyed || peer.reconnect(), 2000));
  }

  get names(): string[] {
    return [this.name, ...this.guests.map((guest) => guest.name)];
  }

  private checkGuests(): void {
    for (const guest of [...this.guests]) {
      this.send(guest, { type: 'sign' });
      if (++guest.missed > MOST_MISSED) guest.connection.close();
    }
  }

  private accept(connection: DataConnection): void {
    const { events } = this;
    let guest: Guest | null = null;
    connection.on('data', (data) => {
      const message = data as FromGuest;
      if (guest) guest.missed = 0;
      if (message?.type === 'hello' && !guest) {
        if (this.guests.length + 1 >= MOST_PLAYERS) {
          connection.close();
          return;
        }
        guest = { name: cleanName(message.name) || `Gracz ${this.guests.length + 2}`, fighter: null, connection, missed: 0 };
        this.guests.push(guest);
        this.sendRoom();
        events.joined(guest);
      } else if (message?.type === 'controls' && guest && message.controls) {
        events.controls(guest, message.controls);
      } else if (message?.type === 'begin' && guest) {
        events.begin();
      }
    });
    connection.on('close', () => {
      const index = guest ? this.guests.indexOf(guest) : -1;
      if (index < 0) return;
      this.guests.splice(index, 1);
      this.sendRoom();
      events.left(guest!);
    });
    connection.on('error', console.warn);
  }

  private send(guest: Guest, message: FromHost): void {
    if (guest.connection.open) void guest.connection.send(message);
  }

  /** Mówi gościom, kto już jest i co wybiera gospodarz. */
  sendRoom(): void {
    for (const guest of this.guests) this.send(guest, { type: 'room', names: this.names, plan: this.events.plan() });
  }

  start(guest: Guest, config: Config, fighter: number): void {
    guest.fighter = fighter;
    this.send(guest, { type: 'start', config, you: fighter });
  }

  lobby(): void {
    for (const guest of this.guests) {
      guest.fighter = null;
      this.send(guest, { type: 'lobby' });
    }
  }

  /** Zwraca false, gdy ktoś ma jeszcze zaległości. Wtedy ten sam stan trzeba wysłać później. */
  sendState(state: Snapshot): boolean {
    const busy = this.guests.some((guest) => (guest.connection.dataChannel?.bufferedAmount ?? 0) > MOST_WAITING_BYTES);
    if (busy) return false;
    for (const guest of this.guests) if (guest.fighter !== null) this.send(guest, { type: 'state', state });
    return true;
  }

  close(): void {
    clearInterval(this.timer);
    this.peer.destroy();
  }
}

export interface GuestEvents {
  room(names: string[], plan: Config): void;
  start(config: Config, you: number): void;
  state(state: Snapshot): void;
  lobby(): void;
  closed(): void;
}

/** Telefon, który dołączył kodem. Wysyła ruchy gałek i pokazuje stan gry z pierwszego telefonu. */
export class GuestRoom {
  private readonly peer: Peer;
  private readonly connection: DataConnection;
  private finished = false;
  private missed = 0;
  private readonly timer: ReturnType<typeof setInterval>;

  static async join(code: string, name: string, events: GuestEvents): Promise<GuestRoom> {
    let peer: Peer;
    try {
      peer = await openPeer();
    } catch {
      throw new RoomFailure('offline');
    }
    const connection = peer.connect(peerId(code), { reliable: true, serialization: 'json' });
    return new Promise((resolve, reject) => {
      let room: GuestRoom | null = null;
      const fail = (reason: RoomError) => {
        if (room) return;
        clearTimeout(timer);
        peer.destroy();
        reject(new RoomFailure(reason));
      };
      const timer = setTimeout(() => fail('offline'), CONNECT_TIMEOUT);
      peer.on('error', (error) => fail(error.type === 'peer-unavailable' ? 'not-found' : 'offline'));
      connection.on('open', () => void connection.send({ type: 'hello', name } satisfies FromGuest));
      connection.on('data', (data) => {
        const message = data as FromHost;
        // Pierwsza wiadomość znaczy, że gospodarz przyjął gracza.
        if (!room) {
          clearTimeout(timer);
          room = new GuestRoom(peer, connection, events);
          resolve(room);
        }
        room.missed = 0;
        if (message.type === 'room') events.room(message.names.map(cleanName), message.plan);
        if (message.type === 'start') events.start(message.config, message.you);
        if (message.type === 'state') events.state(message.state);
        if (message.type === 'lobby') events.lobby();
      });
      connection.on('close', () => {
        fail('full');
        room?.lose(events);
      });
    });
  }

  private constructor(peer: Peer, connection: DataConnection, events: GuestEvents) {
    this.peer = peer;
    this.connection = connection;
    this.timer = setInterval(() => {
      this.send({ type: 'sign' });
      if (++this.missed > MOST_MISSED) this.lose(events);
    }, SIGN_EVERY);
  }

  private lose(events: GuestEvents): void {
    if (this.finished) return;
    this.close();
    events.closed();
  }

  private send(message: FromGuest): void {
    if (this.connection.open) void this.connection.send(message);
  }

  /** Prosi pierwszy telefon, żeby zaczął grę. */
  begin(): void {
    this.send({ type: 'begin' });
  }

  sendControls(controls: RemoteControls): void {
    this.send({ type: 'controls', controls });
  }

  close(): void {
    this.finished = true;
    clearInterval(this.timer);
    this.peer.destroy();
  }
}
