import type { DataConnection } from 'peerjs';
import { newRelayKey, Relay, type RelayKey } from './relay.ts';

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
  | { k: 'key'; key: RelayKey }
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
  private readonly connection: DataConnection;
  private readonly side: 'host' | 'guest';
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

  /** Połączenie musi być już otwarte. */
  constructor(connection: DataConnection, side: 'host' | 'guest', events: LinkEvents) {
    this.connection = connection;
    this.side = side;
    this.events = events;
    this.timer = setInterval(() => this.tick(), TICK);
    connection.on('data', (data) => this.receive(data as Wire, true, false));
    connection.on('error', console.warn);
    this.openFastChannel();
    if (side === 'host') {
      const key = newRelayKey();
      this.sendDirect({ k: 'key', key });
      this.openRelay(key);
    }
  }

  /** Kanał, na którym zgubiona wiadomość nie zatrzymuje następnych. */
  private openFastChannel(): void {
    try {
      const channel = this.connection.peerConnection.createDataChannel('fast', { negotiated: true, id: FAST_CHANNEL, ordered: false, maxRetransmits: 0 });
      channel.onmessage = (event) => this.receive(JSON.parse(event.data as string) as Wire, true, true);
      this.fastChannel = channel;
    } catch (error) {
      // Zostaje droga przez internet.
      console.warn(error);
    }
  }

  private openRelay(key: RelayKey): void {
    try {
      this.relay ??= new Relay(key, this.side, (text) => this.receive(JSON.parse(text) as Wire, false, false));
    } catch (error) {
      console.warn(error);
    }
  }

  private get directWorks(): boolean {
    return this.heardDirect && performance.now() - this.lastDirect < PATH_TIMEOUT;
  }

  private sendDirect(message: Wire): void {
    if (!this.connection.open) return;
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
    for (const { message, at } of this.unconfirmed.values()) {
      if (now - at < TICK) continue;
      this.sendFastDirect(message);
      this.relay?.send(JSON.stringify(message), true);
    }
    void this.findRoute();
    if (++this.missed > MOST_MISSED) this.lose();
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
      case 'key':
        if (this.side === 'guest') this.openRelay(message.key);
        break;
      case 'bye':
        this.lose();
        break;
    }
  }

  private async findRoute(): Promise<void> {
    try {
      const stats = await this.connection.peerConnection?.getStats();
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
    setTimeout(() => this.connection.close(), 300);
  }
}
