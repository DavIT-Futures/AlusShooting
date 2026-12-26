/**
 * Zapasowa droga między telefonami, gdy bezpośrednie połączenie nie działa: publiczne serwery MQTT.
 * Wiadomości są zaszyfrowane kluczem, który telefony przekazały sobie wcześniej przez serwer PeerJS,
 * więc serwer MQTT widzi tylko losowe bajty pod losową nazwą.
 */
const BROKERS: string[] = import.meta.env?.VITE_RELAY
  ? String(import.meta.env.VITE_RELAY).split(',')
  : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

const KEEP_ALIVE = 30;
const RETRY = 3000;
const MOST_WAITING_BYTES = 20_000;

export interface RelayKey {
  topic: string;
  secret: string;
}

const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const unhex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));

export function newRelayKey(): RelayKey {
  const random = () => hex(crypto.getRandomValues(new Uint8Array(16)));
  return { topic: `alusshooting/${random()}`, secret: random() };
}

/** Klucz przychodzi z innego telefonu, więc trzeba sprawdzić, czy naprawdę wygląda jak klucz. */
export function isRelayKey(key: any): key is RelayKey {
  return /^alusshooting\/[0-9a-f]{32}$/.test(key?.topic) && /^[0-9a-f]{32}$/.test(key?.secret);
}

export class Relay {
  private readonly sockets = new Map<string, WebSocket>();
  private readonly ready = new Set<WebSocket>();
  private readonly key: Promise<CryptoKey>;
  private readonly sendTopic: string;
  private readonly receiveTopic: string;
  private readonly onMessage: (text: string) => void;
  private readonly onOpen: () => void;
  private readonly timer: ReturnType<typeof setInterval>;
  private outgoing: Promise<void> = Promise.resolve();
  private incoming: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(key: RelayKey, side: 'host' | 'guest', onMessage: (text: string) => void, onOpen: () => void) {
    this.key = crypto.subtle.importKey('raw', unhex(key.secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
    this.sendTopic = `${key.topic}/${side}`;
    this.receiveTopic = `${key.topic}/${side === 'host' ? 'guest' : 'host'}`;
    this.onMessage = onMessage;
    this.onOpen = onOpen;
    for (const broker of BROKERS) this.connect(broker);
    this.timer = setInterval(() => {
      for (const socket of this.ready) socket.send(Uint8Array.of(0xc0, 0));
    }, (KEEP_ALIVE * 1000) / 2);
  }

  get open(): boolean {
    return this.ready.size > 0;
  }

  private connect(broker: string): void {
    if (this.closed) return;
    const socket = new WebSocket(broker, 'mqtt');
    socket.binaryType = 'arraybuffer';
    this.sockets.set(broker, socket);
    socket.onopen = () => {
      const id = `alus${hex(crypto.getRandomValues(new Uint8Array(8)))}`;
      socket.send(packet(0x10, text('MQTT'), [4, 2, 0, KEEP_ALIVE], text(id)));
    };
    let waiting = new Uint8Array(0);
    socket.onmessage = (event) => {
      // Jeden pakiet MQTT może przyjść w kilku częściach albo kilka pakietów razem.
      waiting = join(waiting, new Uint8Array(event.data as ArrayBuffer));
      for (let next = readPacket(waiting); next; next = readPacket(waiting)) {
        waiting = waiting.slice(next.size);
        this.handle(socket, next.type, next.body);
      }
    };
    socket.onclose = () => {
      this.ready.delete(socket);
      if (!this.closed) setTimeout(() => this.connect(broker), RETRY);
    };
  }

  private handle(socket: WebSocket, type: number, body: Uint8Array): void {
    if (type === 2 && body[1] === 0) socket.send(packet(0x82, [0, 1], text(this.receiveTopic), [0]));
    if (type === 9) {
      this.ready.add(socket);
      this.onOpen();
    }
    if (type !== 3) return;
    const topicLength = body[0]! * 256 + body[1]!;
    const sealed = body.slice(2 + topicLength);
    this.incoming = this.incoming
      .then(async () => {
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, 12) }, await this.key, sealed.slice(12));
        if (!this.closed) this.onMessage(new TextDecoder().decode(plain));
      })
      // Obca albo uszkodzona wiadomość.
      .catch(console.warn);
  }

  /** `droppable`: wolno pominąć, gdy łącze nie nadąża, bo zaraz będzie nowsza. */
  send(message: string, droppable: boolean): void {
    if (!this.open) return;
    this.outgoing = this.outgoing.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.key, new TextEncoder().encode(message));
      const data = packet(0x30, text(this.sendTopic), iv, new Uint8Array(sealed));
      for (const socket of this.ready) {
        if (socket.readyState === WebSocket.OPEN && !(droppable && socket.bufferedAmount > MOST_WAITING_BYTES)) socket.send(data);
      }
    });
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    // Pożegnanie mogło jeszcze czekać na zaszyfrowanie.
    void this.outgoing.then(() => {
      for (const socket of this.sockets.values()) socket.close();
    });
  }
}

function text(value: string): number[] {
  const bytes = new TextEncoder().encode(value);
  return [bytes.length >> 8, bytes.length & 255, ...bytes];
}

function join(...parts: ArrayLike<number>[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

function packet(head: number, ...parts: ArrayLike<number>[]): Uint8Array<ArrayBuffer> {
  const body = join(...parts);
  const size: number[] = [];
  let left = body.length;
  do {
    size.push((left & 127) | (left > 127 ? 128 : 0));
    left >>= 7;
  } while (left > 0);
  return join([head], size, body);
}

function readPacket(data: Uint8Array): { type: number; body: Uint8Array; size: number } | null {
  let length = 0;
  for (let i = 1; i <= 4 && i < data.length; i++) {
    length |= (data[i]! & 127) << (7 * (i - 1));
    if (data[i]! & 128) continue;
    const size = i + 1 + length;
    return data.length < size ? null : { type: data[0]! >> 4, body: data.slice(i + 1, size), size };
  }
  return null;
}
