import type { Words } from '../language.ts';

export const TILE = 64;

export type Floor = 'wood' | 'tiles' | 'carpet' | 'grass' | 'concrete' | 'road' | 'pavement' | 'dirt' | 'metal' | 'sand';
export type Block = 'wall' | 'crate' | 'tree' | 'furniture' | 'water';

/*
 * Znaki na mapach:
 *   #  ściana            C  skrzynia           T  drzewo
 *   B  mebel (można nad nim strzelać i świecić)
 *   ~  woda (tak samo)   L  lampa              M  apteczka
 *   .  ,  :  =           podłogi, opisane w `floors`
 */
interface MapSource {
  id: string;
  name: Words;
  floors: Record<string, Floor>;
  /** Podłogi pod dachem. W dzień jest tam ciemniej niż na dworze. */
  indoor: string;
  wall: string;
  /** Rysunek jest tylko lewą połową mapy, a prawa to jej lustrzane odbicie. */
  mirror?: boolean;
  rows: string[];
}

export interface Point {
  x: number;
  y: number;
}

export interface GameMap {
  id: string;
  name: Words;
  columns: number;
  rows: number;
  width: number;
  height: number;
  wall: string;
  floor: Floor[];
  block: (Block | null)[];
  indoor: boolean[];
  /** Nie da się przejść. */
  solid: boolean[];
  /** Zatrzymuje też pociski i światło. */
  opaque: boolean[];
  lamps: Point[];
  medkits: Point[];
  /** Numery pól, na których można stanąć. */
  open: number[];
  /** Rozwalone pola i to, co na nich stało. */
  broken: Map<number, Block>;
  /** Uszkodzenie ostrzelanych pól od 0 do 1. Ostatnio trafione są na końcu. */
  cracks: Map<number, number>;
}

const SOURCES: MapSource[] = [
  {
    id: 'house',
    name: { pl: 'Dom', en: 'House' },
    floors: { '.': 'wood', ',': 'grass', ':': 'tiles', '=': 'carpet' },
    indoor: '.:=',
    wall: '#6a5a78',
    rows: [
      '##############################',
      '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#,,T,,,,,,,,L,,,,,,,,,,,T,,,,#',
      '#,,,#######.####.#########,,,#',
      '#,,,#.....#....#::::#====#,,,#',
      '#,,,#.BB..#..M.#:BB:#=BB=#,,,#',
      '#,,,#.BB.......#::::.====.,,,#',
      '#,,,#..L..#....#::::#====#,,,#',
      '#,,,###.###....##.########,,,#',
      '#,,,..................L...,,,#',
      '#,,,#.....................,,,#',
      '#,,,######.#####.####.####,,,#',
      '#,,,#........#:::::#=====#,,,#',
      '#,,,#.BBB..B.#:BB::#=BBB=#,,,#',
      '#,,,..BBB..B..:::::.=====#,,,#',
      '#,,,#...L....#::L::#=====#,,,#',
      '#,,,####.########.########,,,#',
      '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#,T,,,,,,,,,,L,,,,,,M,,,,,T,,#',
      '##############################',
    ],
  },
  {
    id: 'warehouse',
    name: { pl: 'Magazyn', en: 'Warehouse' },
    floors: { '.': 'concrete' },
    indoor: '.',
    wall: '#4f6272',
    mirror: true,
    rows: [
      '################',
      '#......#........',
      '#.CC...#..CC....',
      '#.CC.L....CC..L.',
      '#......#........',
      '###..###...CCC..',
      '#..........C....',
      '#..CC..C......C.',
      '#..CC..C..L..CC.',
      '#M...........C..',
      '#......CCC......',
      '#.CC.......CC...',
      '#.CC..L....CC..C',
      '#......C.......C',
      '##.#####..CC....',
      '#......#........',
      '#.C....#...CCC..',
      '#.C.L.....L....M',
      '#......#........',
      '################',
    ],
  },
  {
    id: 'town',
    name: { pl: 'Miasteczko', en: 'Town' },
    floors: { '.': 'wood', ':': 'pavement', '=': 'road' },
    indoor: '.',
    wall: '#7a5550',
    mirror: true,
    rows: [
      '##################',
      '#:::::::::::::::==',
      '#:######:######:==',
      '#:#....#:#....#:==',
      '#:#.BB.::#.B..#:==',
      '#:#..L.#:#..L.:L==',
      '#:###.##:###.##:==',
      '#:::::::::::::::==',
      '#L:::M::::L:::::==',
      '#=================',
      '#=====C===========',
      '#=================',
      '#:::::::L:::::::==',
      '#:####.##:###.##==',
      '#:#.....#:#...#:==',
      '#:#.BBB.#:#.L.#:==',
      '#:...L...:#.B...==',
      '#:#.....#:#...#:==',
      '#:#######:#####:==',
      '#::::T::::::T::M==',
      '##################',
    ],
  },
  {
    id: 'forest',
    name: { pl: 'Las', en: 'Forest' },
    floors: { '.': 'grass', ',': 'dirt', ':': 'wood' },
    indoor: ':',
    wall: '#5b4a38',
    mirror: true,
    rows: [
      '#################',
      '#..T.....T......,',
      '#.......T....T..,',
      '#.T..T.......L..,',
      '#...........T..,,',
      '#T..####.##....,.',
      '#...#:::::#.T..,.',
      '#...::B::L#...,,.',
      '#.T.#:::::#..,,.T',
      '#...##.####.,,...',
      '#L..,,,,,,,,,..~~',
      '#,,,,..T.....~~~~',
      '#...,..M..T..~~~~',
      '#.T.,,,......~~~~',
      '#.....,,.T....~~~',
      '#..T...,,,.......',
      '#.T.....L,,,,..T.',
      '#....T.....,,,,,,',
      '#.T....T..T...L.,',
      '#..T.........T..,',
      '#################',
    ],
  },
  {
    id: 'base',
    name: { pl: 'Baza na pustyni', en: 'Desert base' },
    floors: { '.': 'metal', ':': 'tiles', ',': 'sand' },
    indoor: '.:',
    wall: '#77694c',
    mirror: true,
    rows: [
      '################',
      '#,,,,,,,,,,,,,,,',
      '#,C,,L,,,C,,,,C,',
      '#,,,,,,,,,,,,,,,',
      '#,,######.######',
      '#,,#....#.......',
      '#,,#.B..#..L...B',
      '#,,..B......BB..',
      '#,,#....#.......',
      '#,,#.L..####.###',
      '#,,##.###.......',
      '#C,#........CC..',
      '#,,....L....C..M',
      '#,,#.......:::::',
      '#,,##.####.#####',
      '#,,#...#........',
      '#,,#.B.#..B.L...',
      '#M,..B....B.....',
      '#,,#...#........',
      '#,,######..#####',
      '#,,,,,,,,,,,,,,,',
      '#,,C,,,L,,,C,,,,',
      '################',
    ],
  },
];

const BLOCKS: Record<string, Block> = { '#': 'wall', C: 'crate', T: 'tree', B: 'furniture', '~': 'water' };

function build(source: MapSource): GameMap {
  const lines = source.mirror ? source.rows.map((row) => row + [...row].reverse().join('')) : source.rows;
  const columns = lines[0]!.length;
  const rows = lines.length;
  const map: GameMap = {
    id: source.id,
    name: source.name,
    wall: source.wall,
    columns,
    rows,
    width: columns * TILE,
    height: rows * TILE,
    floor: [],
    block: [],
    indoor: [],
    solid: [],
    opaque: [],
    lamps: [],
    medkits: [],
    open: [],
    broken: new Map(),
    cracks: new Map(),
  };
  lines.forEach((line, row) => {
    if (line.length !== columns) throw new Error(`${source.id}: wiersz ${row} ma ${line.length} pól zamiast ${columns}`);
    [...line].forEach((sign, column) => {
      const index = map.block.length;
      const block = BLOCKS[sign] ?? null;
      // Pod przedmiotem jest ta sama podłoga co obok.
      const floorSign = source.floors[sign] ? sign : (nearestFloor(line, column, source.floors) ?? Object.keys(source.floors)[0]!);
      const center = { x: (column + 0.5) * TILE, y: (row + 0.5) * TILE };
      map.block.push(block);
      map.floor.push(source.floors[floorSign]!);
      map.indoor.push(block === 'wall' || source.indoor.includes(floorSign));
      map.solid.push(block !== null);
      map.opaque.push(block === 'wall' || block === 'crate' || block === 'tree');
      if (sign === 'L') map.lamps.push(center);
      if (sign === 'M') map.medkits.push(center);
      if (!block) map.open.push(index);
    });
  });
  return map;
}

function nearestFloor(line: string, column: number, floors: Record<string, Floor>): string | undefined {
  for (let step = 1; step < line.length; step++) {
    for (const sign of [line[column - step], line[column + step]]) {
      if (sign === '#') continue;
      if (sign && floors[sign]) return sign;
    }
  }
  return undefined;
}

export const MAPS: GameMap[] = SOURCES.map(build);

export function mapById(id: string): GameMap {
  return MAPS.find((map) => map.id === id) ?? MAPS[0]!;
}

/** Osobna mapa na jeden mecz, bo wybuchy ją zmieniają. */
export function copyMap(map: GameMap): GameMap {
  return { ...map, block: [...map.block], solid: [...map.solid], opaque: [...map.opaque], broken: new Map(), cracks: new Map() };
}
