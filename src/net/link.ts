import type { DataConnection } from 'peerjs';
import { Relay, type RelayKey } from './relay.ts';

const TICK = 500;
/** Po tylu ms bez wiadomości uznajemy, że dana droga nie działa. */
const PATH_TIMEOUT = 1500;
/** Po tylu odliczeniach bez żadnej wiadomości drugiego telefonu już nie ma. */
const MOST_MISSED = 30;
const FAST_CHANNEL = 100;
const MOST_WAITING_BYTES = 4000;

type Wire =
  /** Ważna wiadomość z numerem. Musi dojść i to po kolei. */
  | { k: 'm'; n: number; d: unknown }
  /** Stan gry albo ruchy. Liczy się tylko najnowsza, zgubionych nikt nie powtarza. */
  | { k: 'f'; n: number; d: unknown }
  /** Znak życia: co już doszło i czy słychać drugi telefon bezpośrednio. */
  | { k: 's'; got: number; direct: boolean }
  | { k: 'bye' };

export interface LinkEvents {
  message(data: any): void;
  fast(data: any): void;
  lost(): void;
}

/**
 * Połączenie dwóch telefonów dwiema drogami naraz: bezpośrednio (WebRTC) i przez internet (Relay).
 * Dopóki bezpośrednia działa, stan gry idzie tylko nią. Gdy ucichnie, od razu przejmuje go druga.
 */
export class Link {
  private connection: DataConnection | null = null;
  private readonly events: LinkEvents;
  private readonly timer: ReturnType<typeof setInterval>;
  private fastChannel: RTCDataChannel | null = null;
  private relay: Relay | null = null;
  private sent = 0;
  private readonly unconfirmed = new Map<number, { message: Wire; at: number }>();
  private received = 0;
  private readonly early = new Map<number, unknown>();
  private fastSent = 0;
  private fastReceived = 0;
  private lastDirect = -Infinity;
  private lastRelay = -Infinity;
  /** Czy drugi telefon potwierdza, że słyszy nas bezpośrednio. */
  private heardDirect = false;
  private missed = 0;
  private closed = false;
  private route = '';

  constructor(side: 'host' | 'guest', key: RelayKey, events: LinkEvents) {
    this.events = events;
    this.timer = setInterval(() => this.tick(), TICK);
    try {
      this.relay = new Relay(key, side, (text) => this.receive(JSON.parse(text) as Wire, false, false), () => this.repeat(0));
    } catch (error) {
      console.warn(error);
    }
  }

  /**
   * Podłącza bezpośrednią drogę. Nie trzeba na nią czekać, bo wiadomości idą już przez internet.
   * Gdy pierwsza próba się nie uda, można podłączyć następną.
   */
  attach(connection: DataConnection): void {
    const ready = () => {
      if (this.closed || this.directWorks) {
        connection.close();
        return;
      }
      this.connection?.close();
      this.connection = connection;
      this.openFastChannel(connection);
      this.repeat(0);
    };
    connection.on('data', (data) => this.receive(data as Wire, true, false));
    connection.on('error', console.warn);
    if (connection.open) ready();
    else connection.once('open', ready);
  }

  /** Kanał, na którym zgubiona wiadomość nie zatrzymuje następnych. */
  private openFastChannel(connection: DataConnection): void {
    try {
      const channel = connection.peerConnection.createDataChannel('fast', { negotiated: true, id: FAST_CHANNEL, ordered: false, maxRetransmits: 0 });
      channel.onmessage = (event) => this.receive(JSON.parse(event.data as string) as Wire, true, true);
      this.fastChannel = channel;
    } catch (error) {
      // Zostaje droga przez internet.
      console.warn(error);
    }
  }

  get directWorks(): boolean {
    return this.heardDirect && performance.now() - this.lastDirect < PATH_TIMEOUT;
  }

  private sendDirect(message: Wire): void {
    if (!this.connection?.open) return;
    try {
      void this.connection.send(message);
    } catch (error) {
      console.warn(error);
    }
  }

  private sendFastDirect(message: Wire): void {
    const channel = this.fastChannel;
    if (channel?.readyState === 'open' && channel.bufferedAmount < MOST_WAITING_BYTES) channel.send(JSON.stringify(message));
  }

  /** Ważna wiadomość: idzie obiema drogami i jest powtarzana, aż drugi telefon ją potwierdzi. */
  send(data: unknown): void {
    if (this.closed) return;
    const message: Wire = { k: 'm', n: ++this.sent, d: data };
    this.unconfirmed.set(message.n, { message, at: performance.now() });
    this.sendDirect(message);
    this.relay?.send(JSON.stringify(message), false);
  }

  sendFast(data: unknown): void {
    if (this.closed) return;
    const message: Wire = { k: 'f', n: ++this.fastSent, d: data };
    this.sendFastDirect(message);
    if (!this.directWorks) this.relay?.send(JSON.stringify(message), true);
  }

  private tick(): void {
    const now = performance.now();
    const sign: Wire = { k: 's', got: this.received, direct: now - this.lastDirect < PATH_TIMEOUT };
    this.sendFastDirect(sign);
    this.relay?.send(JSON.stringify(sign), true);
    this.repeat(TICK);
    void this.findRoute();
    if (++this.missed > MOST_MISSED) this.lose();
  }

  /** Wysyła jeszcze raz niepotwierdzone wiadomości starsze niż `age` ms. */
  private repeat(age: number): void {
    const now = performance.now();
    for (const { message, at } of this.unconfirmed.values()) {
      if (now - at < age) continue;
      this.sendFastDirect(message);
      this.relay?.send(JSON.stringify(message), true);
    }
  }

  private receive(message: Wire, direct: boolean, fast: boolean): void {
    if (this.closed || !message) return;
    this.missed = 0;
    // Zwykły kanał może oddać po długiej przerwie stare wiadomości, więc o stanie łącza mówi tylko szybki.
    if (fast) this.lastDirect = performance.now();
    if (!direct) this.lastRelay = performance.now();
    switch (message.k) {
      case 'm':
        if (message.n <= this.received) break;
        this.early.set(message.n, message.d);
        while (this.early.has(this.received + 1)) {
          const data = this.early.get(++this.received);
          this.early.delete(this.received);
          this.events.message(data);
          if (this.closed) break;
        }
        break;
      case 'f':
        if (message.n <= this.fastReceived) break;
        this.fastReceived = message.n;
        this.events.fast(message.d);
        break;
      case 's':
        this.heardDirect = message.direct;
        for (const n of this.unconfirmed.keys()) if (n <= message.got) this.unconfirmed.delete(n);
        break;
      case 'bye':
        this.lose();
        break;
    }
  }

  private async findRoute(): Promise<void> {
    try {
      const stats = await this.connection?.peerConnection?.getStats();
      stats?.forEach((report) => {
        if (report.type !== 'candidate-pair' || !report.nominated || report.state !== 'succeeded') return;
        const kind = (id: string) => (stats.get(id) as { candidateType?: string } | undefined)?.candidateType ?? '?';
        this.route = `${kind(report.localCandidateId)}-${kind(report.remoteCandidateId)}`;
      });
    } catch {
      // To tylko informacja na ekran.
    }
  }

  /** Krótki opis łącza na ekran: A to droga bezpośrednia (słyszę, słychać mnie), a B przez internet. Pomaga znaleźć przyczynę, gdy coś nie działa. */
  describe(): string {
    const now = performance.now();
    const mark = (last: number) => (now - last < PATH_TIMEOUT ? '✓' : '✗');
    return `A${mark(this.lastDirect)}${this.heardDirect ? '✓' : '✗'} ${this.route} B${mark(this.lastRelay)}`;
  }

  private lose(): void {
    if (this.closed) return;
    this.shut();
    this.events.lost();
  }

  close(): void {
    if (this.closed) return;
    const bye: Wire = { k: 'bye' };
    this.sendDirect(bye);
    this.relay?.send(JSON.stringify(bye), false);
    this.shut();
  }

  private shut(): void {
    this.closed = true;
    clearInterval(this.timer);
    this.relay?.close();
    // Daje pożegnaniu chwilę na wyjście.
    setTimeout(() => this.connection?.close(), 300);
  }
}
