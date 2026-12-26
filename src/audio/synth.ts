/** Klocki, z których powstają wszystkie dźwięki. Liczą zwykłe próbki, więc działają też poza przeglądarką. */
export const RATE = 44100;

/** Szum zawsze taki sam dla tego samego numeru. */
function randomFrom(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 2 ** 32;
  };
}

export interface Hiss {
  at?: number;
  volume: number;
  /** Po tylu sekundach cichnie mniej więcej trzykrotnie. */
  fade: number;
  /** Przez tyle sekund narasta. */
  rise?: number;
  /** Środek pasma na początku i na końcu, w Hz. */
  from: number;
  to?: number;
  /** Jak szybko pasmo przechodzi od `from` do `to`. */
  slide?: number;
  /** `low` przepuszcza wszystko poniżej, `high` powyżej, a `band` tylko okolice. */
  pass?: 'low' | 'band' | 'high';
  /** Im więcej, tym węższe pasmo i bardziej słychać jego wysokość. */
  sharp?: number;
}

export class Synth {
  readonly random: () => number;
  private readonly data: Float32Array;

  constructor(seconds: number, seed = 1) {
    this.data = new Float32Array(Math.ceil(seconds * RATE));
    this.random = randomFrom(seed);
  }

  /** Mnożnik blisko 1, żeby powtórzenia trochę się różniły. */
  vary(amount: number): number {
    return 1 + (this.random() * 2 - 1) * amount;
  }

  /** Fala uderzeniowa: nagły skok ciśnienia i krótkie podciśnienie. */
  punch(at: number, width: number, volume: number): this {
    const { data } = this;
    const first = Math.round(at * RATE);
    const last = Math.min(data.length, first + Math.ceil(width * 8 * RATE));
    for (let i = Math.max(0, first); i < last; i++) {
      const t = (i - first) / RATE / width;
      data[i]! += volume * (1 - t) * Math.exp(-t);
    }
    return this;
  }

  hiss({ at = 0, volume, fade, rise = 0, from, to = from, slide = fade, pass = 'low', sharp = 0.7 }: Hiss): this {
    const { data, random } = this;
    const first = Math.round(at * RATE);
    const last = Math.min(data.length, first + Math.ceil((rise + fade * 7) * RATE));
    let low = 0;
    let band = 0;
    let g = 0;
    const damp = 1 / sharp;
    for (let i = Math.max(0, first); i < last; i++) {
      const t = (i - first) / RATE;
      // Strojenie filtra jest drogie, a co kilkanaście próbek nikt nie usłyszy różnicy.
      if ((i - first) % 16 === 0) g = Math.tan((Math.PI * Math.min(16000, to + (from - to) * Math.exp(-t / slide))) / RATE);
      const input = random() * 2 - 1;
      const high = (input - (damp + g) * band - low) / (1 + g * (g + damp));
      const middle = band + g * high;
      band = middle + g * high;
      const deep = low + g * middle;
      low = deep + g * middle;
      const level = t < rise ? t / rise : Math.exp(-(t - rise) / fade);
      data[i]! += volume * level * (pass === 'low' ? deep : pass === 'band' ? middle * damp : high);
    }
    return this;
  }

  /** Czysty ton, który zmienia wysokość i cichnie. */
  tone(at: number, volume: number, from: number, to: number, fade: number, rise = 0.001, slide = fade): this {
    const { data } = this;
    const first = Math.round(at * RATE);
    const last = Math.min(data.length, first + Math.ceil((rise + fade * 7) * RATE));
    let phase = 0;
    for (let i = Math.max(0, first); i < last; i++) {
      const t = (i - first) / RATE;
      phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / slide))) / RATE;
      data[i]! += volume * (t < rise ? t / rise : Math.exp(-(t - rise) / fade)) * Math.sin(phase);
    }
    return this;
  }

  /** Stuknięcie metalu o metal: kilka tonów, które do siebie nie pasują. */
  clank(at: number, volume: number, pitch: number, fade = 0.02): this {
    [1, 1.52, 2.27, 3.14, 4.41].forEach((ratio, i) => {
      const frequency = pitch * ratio * this.vary(0.03);
      if (frequency < 15000) this.tone(at, (volume * 0.5) / (1 + i * 0.6), frequency, frequency, (fade / (1 + i * 0.35)) * this.vary(0.2), 0.0004);
    });
    return this.hiss({ at, volume: volume * 0.9, fade: 0.004, from: pitch * 2.2, pass: 'band', sharp: 0.8 });
  }

  /** Tarcie, na przykład zamka broni przesuwanego w komorze. */
  scrape(at: number, seconds: number, volume: number, from: number, to: number): this {
    return this.hiss({ at, volume, rise: seconds * 0.6, fade: seconds * 0.15, from, to, slide: seconds * 0.5, pass: 'band', sharp: 1.5 });
  }

  /** Odbicia od ścian: coraz cichsze i bardziej przytłumione kopie. */
  echo(gaps: number[], volume: number, frequency: number): this {
    const { data } = this;
    const dry = data.slice();
    const keep = Math.exp((-2 * Math.PI * frequency) / RATE);
    gaps.forEach((gap, n) => {
      const shift = Math.round(gap * RATE);
      const level = volume / (n + 1);
      let soft = 0;
      for (let i = shift; i < data.length; i++) {
        soft = dry[i - shift]! * (1 - keep) + soft * keep;
        data[i]! += soft * level;
      }
    });
    return this;
  }

  /** Przesterowanie, jak w nagraniu prawdziwego huku. Dzięki niemu niskie dźwięki słychać też z małego głośnika. */
  drive(amount: number): this {
    const { data } = this;
    let top = 0;
    for (const value of data) top = Math.max(top, Math.abs(value));
    for (let i = 0; i < data.length; i++) data[i] = Math.tanh((data[i]! / (top || 1)) * amount);
    return this;
  }

  /** Gotowe próbki o podanej największej głośności, bez stałego przesunięcia i z łagodnym końcem. */
  finish(peak: number): Float32Array<ArrayBuffer> {
    const { data } = this;
    const keep = Math.exp((-2 * Math.PI * 35) / RATE);
    let before = 0;
    let out = 0;
    let top = 0;
    for (let i = 0; i < data.length; i++) {
      out = keep * (out + data[i]! - before);
      before = data[i]!;
      data[i] = out;
      top = Math.max(top, Math.abs(out));
    }
    const ending = Math.min(data.length, Math.round(0.04 * RATE));
    for (let i = 0; i < data.length; i++) data[i]! *= (peak / (top || 1)) * Math.min(1, (data.length - 1 - i) / ending);
    return data as Float32Array<ArrayBuffer>;
  }
}
