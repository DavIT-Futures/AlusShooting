import type { GearId } from '../game/gear.ts';
import { styleOf, type Paint } from '../game/skins.ts';
import type { GunId, ModId } from '../game/guns.ts';

/** Kształty od najciemniejszych do najjaśniejszych. Broń patrzy w prawo, a oś lufy jest na wysokości 34. */
const STEEL = '#8b97b5';
const DARK = '#4a5575';
const WOOD = '#b97a3f';
const BLACK = '#343c56';
const SAND = '#c2a878';
const GREEN = '#6f8a55';

type Part = [color: string, path: string];

interface Art {
  parts: Part[];
  /** Gdzie kończy się lufa i gdzie zaczyna magazynek, żeby dodatki trafiły na swoje miejsce. */
  tip: number;
  magazine: Part;
  bigMagazine: Part;
  stock: Part;
}

const ART: Record<GunId, Art> = {
  pistol: {
    tip: 150,
    parts: [[DARK, 'M84 40h26l-7 36H80z'], [STEEL, 'M78 25h70v17H78z'], [DARK, 'M108 42h16v9q-8 6-16 0z'], [DARK, 'M84 28h4v11h-4zM92 28h4v11h-4z']],
    magazine: [STEEL, 'M79 74h24v5H78z'],
    bigMagazine: [STEEL, 'M79 74h24l-3 15H76z'],
    stock: [WOOD, 'M40 30h40v8H52l-4 24h-8z'],
  },
  revolver: {
    tip: 162,
    parts: [[WOOD, 'M74 38h22l-10 36q-14 6-18-2z'], [STEEL, 'M84 28h76v10H84z'], [DARK, 'M94 24h28v22H94z'], [STEEL, 'M98 28h20v3H98zM98 35h20v3H98z'], [DARK, 'M76 22h10v10H76zM100 46h14v8q-7 5-14 0z']],
    magazine: [STEEL, 'M104 40h8v3h-8z'],
    bigMagazine: [STEEL, 'M92 21h32v28H92z'],
    stock: [WOOD, 'M34 36h42v8H48l-4 22H34z'],
  },
  burst: {
    tip: 156,
    parts: [[DARK, 'M84 40h24l-6 34H78z'], [STEEL, 'M76 22h66v20H76z'], [DARK, 'M142 28h14v8h-14z'], [DARK, 'M106 42h16v9q-8 6-16 0z'], [DARK, 'M82 26h4v11h-4zM90 26h4v11h-4zM98 26h4v11h-4z'], [STEEL, 'M126 42h9v18h-9z']],
    magazine: [STEEL, 'M78 72h23v12H75z'],
    bigMagazine: [STEEL, 'M78 72h23l-3 22H72z'],
    stock: [WOOD, 'M34 27h42v6H42v26h-8z'],
  },
  magnum: {
    tip: 166,
    parts: [[DARK, 'M80 42h28l-7 38H75z'], [STEEL, 'M72 20h94v23H72z'], [DARK, 'M110 43h18v10q-9 6-18 0z'], [DARK, 'M78 24h5v15h-5zM87 24h5v15h-5zM96 24h5v15h-5zM118 34h48v3h-48z'], [WOOD, 'M84 50h18l-4 20H80z']],
    magazine: [STEEL, 'M74 78h27v5H73z'],
    bigMagazine: [STEEL, 'M74 78h27l-3 14H72z'],
    stock: [WOOD, 'M30 30h42v9H42l-4 26h-8z'],
  },
  auto: {
    tip: 200,
    parts: [[DARK, 'M20 28h52v16H44l-12 16H20z'], [DARK, 'M80 46h19l-6 28H74z'], [STEEL, 'M68 20h82v26H68z'], [DARK, 'M150 24h50v12h-50z'], [WOOD, 'M150 36h30v11h-30z'], [DARK, 'M88 13h40v7H88z']],
    magazine: [DARK, 'M108 46h28v26h-28z'],
    bigMagazine: [DARK, 'M122 46a24 24 0 1 0 .1 0z'],
    stock: [WOOD, 'M12 26h11v36H12zM158 47h10v18h-10z'],
  },
  marksman: {
    tip: 218,
    parts: [[WOOD, 'M16 32l54-6v18l-20 2-34 16z'], [DARK, 'M84 42h17l-6 26H79z'], [STEEL, 'M68 23h74v20H68z'], [WOOD, 'M142 27h36v12h-36z'], [DARK, 'M178 29h40v6h-40z'], [DARK, 'M84 10h44v10H84zM92 19h6v5h-6zM114 19h6v5h-6z']],
    magazine: [DARK, 'M110 43h18l3 18h-19z'],
    bigMagazine: [DARK, 'M110 43h18l8 34-18 4z'],
    stock: [DARK, 'M10 30h9v36h-9zM160 39h5l-7 30h-5zM166 39h5l7 30h-5z'],
  },
  minigun: {
    tip: 216,
    parts: [[DARK, 'M36 24h34v36H36z'], [STEEL, 'M66 18h58v32H66z'], [DARK, 'M78 50h18l-5 26H74z'], [STEEL, 'M124 20h92v6h-92zM124 30h92v6h-92zM124 40h92v6h-92z'], [DARK, 'M140 17h8v32h-8zM196 17h8v32h-8z'], [DARK, 'M80 8h40v5H80zM80 8h5v11h-5zM115 8h5v11h-5z']],
    magazine: [WOOD, 'M98 50h34v30H98z'],
    bigMagazine: [WOOD, 'M94 50h48v42H94z'],
    stock: [STEEL, 'M22 22h16v8H30v28h-8zM154 49h11v20h-11z'],
  },
  beretta: {
    tip: 154,
    parts: [[DARK, 'M84 40h25l-6 36H79z'], [STEEL, 'M76 25h24v8h34v-8h12v17H76z'], [DARK, 'M100 27h36v5h-36zM146 30h8v7h-8z'], [DARK, 'M108 42h17v9q-9 6-17 0z'], [DARK, 'M72 24h8v7h-8zM82 29h3v10h-3zM88 29h3v10h-3z']],
    magazine: [STEEL, 'M78 74h24v5H77z'],
    bigMagazine: [STEEL, 'M78 74h24l-3 16H75z'],
    stock: [WOOD, 'M40 30h38v8H52l-4 24h-8z'],
  },
  colt: {
    tip: 156,
    parts: [[STEEL, 'M82 40h27l-6 36H77z'], [WOOD, 'M86 46h18l-4 25H82z'], [STEEL, 'M74 24h80v14H74z'], [DARK, 'M76 38h62v4H76zM80 27h3v9h-3zM86 27h3v9h-3zM150 28h6v6h-6z'], [DARK, 'M108 42h16v9q-8 6-16 0zM70 26h8v7h-8z']],
    magazine: [DARK, 'M77 75h25v4H76z'],
    bigMagazine: [DARK, 'M77 75h25l-3 15H74z'],
    stock: [WOOD, 'M36 30h40v8H48l-4 24h-8z'],
  },
  uzi: {
    tip: 160,
    parts: [[DARK, 'M98 42h20v30H98z'], [STEEL, 'M66 22h78v20H66z'], [DARK, 'M144 29h16v8h-16z'], [BLACK, 'M92 15h14v7H92zM74 27h50v3H74z'], [BLACK, 'M128 42h12v9h-12z'], [DARK, 'M118 44h12v7q-6 5-12 0z']],
    magazine: [BLACK, 'M101 70h14v14h-14z'],
    bigMagazine: [BLACK, 'M101 70h14v26h-14z'],
    stock: [STEEL, 'M30 24h38v5H37v28h-7z'],
  },
  mac: {
    tip: 150,
    parts: [[DARK, 'M96 44h20v26H96z'], [BLACK, 'M72 20h64v24H72z'], [STEEL, 'M136 28h14v9h-14z'], [STEEL, 'M98 13h9v7h-9zM78 26h36v3H78z'], [DARK, 'M116 46h12v7q-6 5-12 0z'], [WOOD, 'M130 44h5v20h-5z']],
    magazine: [STEEL, 'M99 68h14v18H99z'],
    bigMagazine: [STEEL, 'M99 68h14v28H99z'],
    stock: [STEEL, 'M34 26h40v4H40v26h-6zM40 40h34v4H40z'],
  },
  mp7: {
    tip: 164,
    parts: [[BLACK, 'M94 42h20l-2 28H94z'], [DARK, 'M62 22h84v21H62z'], [STEEL, 'M146 29h18v7h-18z'], [BLACK, 'M66 16h74v6H66z'], [STEEL, 'M84 6h30v9H84z'], [BLACK, 'M134 43h11v20h-11z'], [BLACK, 'M114 45h12v7q-6 5-12 0z']],
    magazine: [STEEL, 'M96 68h15v16H96z'],
    bigMagazine: [STEEL, 'M96 68h15v27H96z'],
    stock: [BLACK, 'M24 24h40v6H34v28H24z'],
  },
  p90: {
    tip: 176,
    parts: [[BLACK, 'M28 24h122v18l-14 4-6 18h-16l-4-14H92l-6 16H66l-6-14H28z'], [DARK, 'M98 50h12l3 10H96z'], [STEEL, 'M150 30h26v7h-26z'], [DARK, 'M96 8h34v11H96zM100 19h26v4h-26z'], [STEEL, 'M34 30h28v4H34z']],
    magazine: [SAND, 'M44 17h92v8H44z'],
    bigMagazine: [SAND, 'M34 11h112v14H34z'],
    stock: [DARK, 'M18 22h11v36H18z'],
  },
  sawed: {
    tip: 178,
    parts: [[WOOD, 'M38 44l42-20h18v18l-16 4-30 26-16-6z'], [STEEL, 'M94 23h22v19H94z'], [DARK, 'M114 24h64v7h-64zM114 33h64v7h-64z'], [WOOD, 'M116 40h34v7h-34z'], [DARK, 'M94 43h15v9q-8 5-15 0z']],
    magazine: [STEEL, 'M176 24h3v7h-3zM176 33h3v7h-3z'],
    bigMagazine: [SAND, 'M118 14h40v8h-40z'],
    stock: [DARK, 'M20 42h16l-2 32H20z'],
  },
  spas: {
    tip: 204,
    parts: [[BLACK, 'M84 44h18l-5 28H78z'], [DARK, 'M66 22h64v22H66z'], [STEEL, 'M130 24h74v7h-74zM130 34h62v7h-62z'], [BLACK, 'M126 30h54v16h-54z'], [DARK, 'M132 32h4v12h-4zM142 32h4v12h-4zM152 32h4v12h-4zM162 32h4v12h-4z'], [STEEL, 'M44 13h76v5H44zM196 18h5v6h-5z'], [DARK, 'M102 46h14v7q-7 5-14 0z']],
    magazine: [STEEL, 'M190 34h5v7h-5z'],
    bigMagazine: [BLACK, 'M106 44h22v24h-22z'],
    stock: [STEEL, 'M28 14h30v5H36v36h-8zM36 50h12v5H36z'],
  },
  benelli: {
    tip: 208,
    parts: [[BLACK, 'M20 32l46-6v14l-18 3-28 16z'], [BLACK, 'M80 44h17l-6 26H74z'], [DARK, 'M64 22h66v22H64z'], [STEEL, 'M130 24h78v7h-78zM130 34h52v7h-52z'], [BLACK, 'M126 30h46v15h-46z'], [STEEL, 'M84 15h22v7H84zM200 18h5v6h-5z'], [BLACK, 'M98 45h13v7q-7 5-13 0z']],
    magazine: [STEEL, 'M180 34h6v7h-6z'],
    bigMagazine: [STEEL, 'M180 34h24v7h-24z'],
    stock: [DARK, 'M12 30h10v32H12zM152 45h10v18h-10z'],
  },
  ar: {
    tip: 208,
    parts: [[BLACK, 'M26 26h32v6h14v8H52L40 56H26z'], [BLACK, 'M82 42h16l-6 28H77z'], [DARK, 'M66 22h68v20H66z'], [BLACK, 'M134 23h42v16h-42z'], [DARK, 'M140 26h5v10h-5zM150 26h5v10h-5zM160 26h5v10h-5z'], [STEEL, 'M176 29h32v6h-32z'], [BLACK, 'M174 12h5v14h-5zM76 14h44v5H76zM80 18h5v5h-5zM110 18h5v5h-5z'], [DARK, 'M98 43h12v7q-6 5-12 0z']],
    magazine: [STEEL, 'M111 42h17l3 26h-17z'],
    bigMagazine: [STEEL, 'M111 42h17l7 42h-18z'],
    stock: [STEEL, 'M16 24h11v34H16zM150 39h10v22h-10z'],
  },
  famas: {
    tip: 196,
    parts: [[BLACK, 'M22 24h64v24l-30 6-34 8z'], [BLACK, 'M106 42h17l-6 28h-16z'], [DARK, 'M80 24h70v18H80z'], [STEEL, 'M150 28h46v7h-46z'], [BLACK, 'M84 8h70v6H84zM86 13h6v12h-6zM146 13h6v12h-6z'], [DARK, 'M123 44h14v7q-7 5-14 0z'], [STEEL, 'M30 30h34v4H30z']],
    magazine: [STEEL, 'M62 48h18l3 24H64z'],
    bigMagazine: [STEEL, 'M62 48h18l8 40H68z'],
    stock: [DARK, 'M12 22h11v42H12zM140 42h10v20h-10z'],
  },
  grot: {
    tip: 206,
    parts: [[BLACK, 'M24 24h38v10h10v7H52L42 56H24z'], [BLACK, 'M82 42h17l-6 28H77z'], [SAND, 'M64 20h70v11H64z'], [BLACK, 'M64 31h70v12H64z'], [SAND, 'M134 21h42v17h-42z'], [BLACK, 'M140 28h30v4h-30zM70 14h104v5H70z'], [STEEL, 'M176 27h30v6h-30z'], [BLACK, 'M99 44h12v7q-6 5-12 0z']],
    magazine: [BLACK, 'M111 43h18l4 26h-18z'],
    bigMagazine: [BLACK, 'M111 43h18l10 42h-19z'],
    stock: [SAND, 'M14 22h11v36H14zM150 38h10v22h-10z'],
  },
  aug: {
    tip: 204,
    parts: [[GREEN, 'M18 26h92v14h26l-8 12h-8l-4 18h-16l-2-20H70l-20 8H18z'], [BLACK, 'M106 23h44v14h-44z'], [STEEL, 'M150 27h54v6h-54z'], [BLACK, 'M92 8h50v9H92zM98 16h6v8h-6zM130 16h6v8h-6z'], [BLACK, 'M148 36h10v22h-10z']],
    magazine: [BLACK, 'M56 52h20l4 22H60z'],
    bigMagazine: [BLACK, 'M56 52h20l8 38H64z'],
    stock: [BLACK, 'M9 24h10v38H9z'],
  },
  scar: {
    tip: 214,
    parts: [[SAND, 'M20 22h38v12h12v7H52l-6 16H20z'], [BLACK, 'M82 43h17l-6 28H77z'], [SAND, 'M62 19h112v13H62z'], [BLACK, 'M62 32h74v12H62zM68 13h104v5H68z'], [SAND, 'M136 32h32v7h-32z'], [STEEL, 'M174 25h34v7h-34z'], [BLACK, 'M206 23h8v11h-8zM86 4h34v9H86z'], [BLACK, 'M99 45h12v7q-6 5-12 0z']],
    magazine: [BLACK, 'M112 44h22v23h-20z'],
    bigMagazine: [BLACK, 'M112 44h22l3 38h-22z'],
    stock: [BLACK, 'M10 20h11v40H10zM150 39h11v22h-11z'],
  },
  kar: {
    tip: 230,
    parts: [[WOOD, 'M16 38l58-12h100v13H86l-10 8-16 2-44 14z'], [STEEL, 'M78 22h44v9H78z'], [DARK, 'M122 23h108v6H122z'], [STEEL, 'M88 28h5l-3 14h-6zM140 22h5v18h-5zM170 22h5v18h-5z'], [DARK, 'M220 15h4v8h-4z'], [DARK, 'M86 40h13v8q-7 5-13 0z'], [DARK, 'M84 10h40v7H84zM92 17h4v6h-4zM110 17h4v6h-4z']],
    magazine: [DARK, 'M100 39h12v5h-12z'],
    bigMagazine: [DARK, 'M100 39h14v22h-14z'],
    stock: [DARK, 'M8 36h9v30H8zM160 38h5l-8 30h-5zM166 38h5l8 30h-5z'],
  },
  m24: {
    tip: 226,
    parts: [[GREEN, 'M14 32l58-6h84v13H92l-4 9-14 1-6-6-20 3-34 14z'], [STEEL, 'M76 22h48v9H76z'], [DARK, 'M124 24h102v7H124z'], [BLACK, 'M74 6h22v11H74zM94 8h26v7H94zM118 5h22v13h-22zM88 16h6v7h-6zM112 16h6v7h-6z'], [STEEL, 'M84 28h5l-2 13h-5z'], [DARK, 'M92 41h12v7q-6 5-12 0z']],
    magazine: [DARK, 'M106 39h15v6h-15z'],
    bigMagazine: [DARK, 'M106 39h16v22h-16z'],
    stock: [DARK, 'M6 30h9v32H6zM150 38h5l-8 32h-5zM156 38h5l8 32h-5z'],
  },
  barrett: {
    tip: 246,
    parts: [[BLACK, 'M12 26h40v8h12v10H40l-6 12H12z'], [BLACK, 'M76 46h18l-6 26H71z'], [SAND, 'M56 20h92v13H56z'], [BLACK, 'M56 33h92v13H56z'], [STEEL, 'M148 25h84v7h-84z'], [BLACK, 'M230 20h16v17h-16zM234 24h3v9h-3z'], [BLACK, 'M66 3h62v11H66zM78 13h6v8h-6zM110 13h6v8h-6zM60 5h8v7h-8z'], [BLACK, 'M94 47h12v7q-6 5-12 0z'], [STEEL, 'M160 32h5l-9 34h-5zM166 32h5l9 34h-5z']],
    magazine: [STEEL, 'M108 46h28v22h-28z'],
    bigMagazine: [STEEL, 'M108 46h28l2 38h-28z'],
    stock: [SAND, 'M4 24h9v36H4zM22 56h6v16h-6z'],
  },
  rpk: {
    tip: 222,
    parts: [[WOOD, 'M12 30l52-4v13l-22 4-14 16-16-4z'], [WOOD, 'M80 42h17l-6 28H75z'], [STEEL, 'M62 22h74v20H62z'], [WOOD, 'M136 25h38v14h-38z'], [DARK, 'M174 29h48v6h-48zM210 19h5v11h-5zM82 16h34v6H82z'], [DARK, 'M196 35h5l-9 33h-5zM202 35h5l9 33h-5z'], [DARK, 'M97 43h11v7q-5 5-11 0z']],
    magazine: [DARK, 'M108 42h18l14 40-18 6z'],
    bigMagazine: [DARK, 'M121 42a23 23 0 1 0 .1 0z'],
    stock: [DARK, 'M4 28h9v32H4zM146 39h11v22h-11z'],
  },
  m249: {
    tip: 218,
    parts: [[BLACK, 'M16 24h48v12H52L38 58H16z'], [BLACK, 'M78 44h18l-6 28H72z'], [DARK, 'M60 18h86v26H60z'], [BLACK, 'M146 24h36v17h-36z'], [STEEL, 'M182 28h36v7h-36z'], [BLACK, 'M100 6h40v6h-40zM104 11h5v9h-5zM204 17h5v11h-5z'], [STEEL, 'M66 24h44v4H66z'], [STEEL, 'M184 36h5l-9 32h-5zM190 36h5l9 32h-5z']],
    magazine: [GREEN, 'M104 44h36v28h-36z'],
    bigMagazine: [GREEN, 'M100 44h48v42h-48z'],
    stock: [STEEL, 'M7 22h10v38H7zM152 41h10v20h-10z'],
  },
  mg42: {
    tip: 230,
    parts: [[WOOD, 'M10 24l44 4v14l-18 4-26 18z'], [WOOD, 'M80 46h17l-6 26H75z'], [STEEL, 'M52 22h82v24H52z'], [DARK, 'M134 22h80v18h-80z'], [STEEL, 'M142 27h12v7h-12zM160 27h12v7h-12zM178 27h12v7h-12zM196 27h12v7h-12z'], [DARK, 'M212 24h18v13h-18zM84 14h44v8H84z'], [DARK, 'M194 40h5l-10 32h-5zM200 40h5l10 32h-5z']],
    magazine: [SAND, 'M104 46h12v32h-12zM106 50h8v2h-8zM106 56h8v2h-8zM106 62h8v2h-8zM106 68h8v2h-8z'],
    bigMagazine: [DARK, 'M116 44a21 21 0 1 0 .1 0z'],
    stock: [DARK, 'M2 22h9v44H2z'],
  },
  smg: {
    tip: 166,
    parts: [[DARK, 'M80 42h20l-6 30H76z'], [STEEL, 'M70 24h74v18H70z'], [DARK, 'M144 30h22v8h-22z'], [DARK, 'M80 18h40v6H80z'], [STEEL, 'M138 42h10v16h-10z']],
    magazine: [DARK, 'M108 42h15v32h-15z'],
    bigMagazine: [DARK, 'M108 42h15v48h-15z'],
    stock: [STEEL, 'M26 26h46v6H34v24h-8z'],
  },
  shotgun: {
    tip: 200,
    parts: [[WOOD, 'M20 34l58-8v18l-22 4-36 16z'], [STEEL, 'M74 24h50v20H74z'], [DARK, 'M122 26h78v8h-78z'], [STEEL, 'M122 36h66v7h-66z'], [WOOD, 'M130 34h42v13h-42z'], [DARK, 'M86 44h14v9q-7 5-14 0z']],
    magazine: [DARK, 'M184 35h6v9h-6z'],
    bigMagazine: [DARK, 'M104 44h22v26h-22z'],
    stock: [DARK, 'M14 32h12v34H14zM62 46h12l-6 24H56z'],
  },
  rifle: {
    tip: 206,
    parts: [[DARK, 'M22 28h50v12H50l-14 18H22z'], [DARK, 'M82 42h18l-6 28H76z'], [STEEL, 'M68 22h70v20H68z'], [WOOD, 'M138 25h34v14h-34z'], [DARK, 'M172 30h34v6h-34zM194 20h5v10h-5zM84 15h30v7H84z']],
    magazine: [DARK, 'M108 42h18l8 28-17 5z'],
    bigMagazine: [DARK, 'M108 42h18l14 42-18 6z'],
    stock: [WOOD, 'M14 26h12v36H14zM146 39h11v22h-11z'],
  },
  sniper: {
    tip: 226,
    parts: [[GREEN, 'M14 36l60-10h62v16H78l-10 18H52l-4-10-34 14z'], [STEEL, 'M72 24h52v12H72z'], [DARK, 'M124 28h102v6H124z'], [DARK, 'M78 8h54v11H78zM90 19h6v6h-6zM114 19h6v6h-6z'], [STEEL, 'M74 6h6v15h-6zM130 5h8v17h-8z']],
    magazine: [DARK, 'M100 42h16v11h-16z'],
    bigMagazine: [DARK, 'M100 42h18v26h-18z'],
    stock: [DARK, 'M8 32h9v36H8zM160 34h5l-8 34h-5zM166 34h5l8 34h-5z'],
  },
  heavy: {
    tip: 214,
    parts: [[WOOD, 'M14 28h50v12l-34 20H14z'], [DARK, 'M78 44h20l-6 28H72z'], [STEEL, 'M62 20h86v24H62z'], [DARK, 'M148 26h66v9h-66z'], [STEEL, 'M148 22h34v4h-34zM148 35h34v4h-34z'], [DARK, 'M84 12h36v5H84zM84 12h5v9h-5zM115 12h5v9h-5zM192 35h5l-9 33h-5zM198 35h5l9 33h-5z']],
    magazine: [DARK, 'M104 44h34v28h-34z'],
    bigMagazine: [DARK, 'M100 44h46v42h-46z'],
    stock: [STEEL, 'M8 25h10v38H8zM152 39h11v22h-11z'],
  },
};

function repaint(color: string, paint: Paint): string {
  if (!paint.light || !paint.dark) return color;
  return color === STEEL || color === WOOD || color === SAND || color === GREEN ? paint.light : paint.dark;
}

function patternOf(paint: Paint): string {
  const drawing =
    paint.pattern === 'camo'
      ? '<path d="M2 4q8-6 14 0t10 2q2 8-8 7T4 12zM24 20q8-4 12 2t-4 8-10-2zM4 24q6-3 9 1t-4 7-8-3z"/>'
      : '<path d="M4 0h6L2 34h-6zM22 0h5l-8 34h-5zM38 0h6l-8 34h-6z"/>';
  return `<defs><pattern id="paint-${paint.id}" width="${paint.pattern === 'camo' ? 38 : 34}" height="34" patternUnits="userSpaceOnUse"><g fill="${paint.spots}" opacity="0.85">${drawing}</g></pattern></defs>`;
}

/** Obrazek broni z boku, z założonymi dodatkami. */
export function gunPicture(id: GunId, mods: Iterable<ModId> = [], style = 0): string {
  const art = ART[id];
  const on = new Set(mods);
  const parts: Part[] = [];
  if (on.has('stock')) parts.push(art.stock);
  parts.push(on.has('magazine') ? art.bigMagazine : art.magazine, ...art.parts);
  if (on.has('barrel')) parts.push(['#ffd98a', `M${art.tip - 32} 27h30v14h-30z`]);
  if (on.has('silencer')) parts.push(['#5f6b8c', `M${art.tip - 4} 25h32v17h-32z`], ['#79869f', `M${art.tip - 4} 25h32v5h-32z`]);
  const { paint } = styleOf(style);
  const shapes = parts.map(([color, path]) => `<path fill="${repaint(color, paint)}" d="${path}"/>`).join('');
  const pattern = paint.pattern ? `${patternOf(paint)}<g fill="url(#paint-${paint.id})">${parts.map(([, path]) => `<path d="${path}"/>`).join('')}</g>` : '';
  return `<svg viewBox="6 0 ${Math.max(180, art.tip + 26)} 96" aria-hidden="true">${shapes}${pattern}</svg>`;
}

const GEAR_ART: Record<GearId, Part[]> = {
  medkit: [['#a82f35', 'M62 30h76a10 10 0 0 1 10 10v44a10 10 0 0 1-10 10H62a10 10 0 0 1-10-10V40a10 10 0 0 1 10-10z'], ['#d9484e', 'M62 26h76a10 10 0 0 1 10 10v42a10 10 0 0 1-10 10H62a10 10 0 0 1-10-10V36a10 10 0 0 1 10-10z'], ['#7f8aa8', 'M82 26V14h36v12h-7v-5H89v5z'], ['#ffffff', 'M92 38h16v12h12v16h-12v12H92V66H80V50h12z']],
  helmet: [['#4c5a3c', 'M44 66a56 50 0 0 1 112 0l-4 12h-20l-6-12z'], ['#66774f', 'M50 60a50 42 0 0 1 100 0z'], ['#8a9c6b', 'M66 40a44 30 0 0 1 40-18v6a40 26 0 0 0-34 16z'], ['#3a4530', 'M40 64h122v8H40z'], ['#2b3324', 'M128 72h7l-9 22H96v-6h25z']],
  vest: [['#3d4a35', 'M66 10l12 0 6 14h32l6-14h12l12 18-4 22 4 44H54l4-44-4-22z'], ['#4f5f45', 'M66 30h68v18H66z'], ['#66774f', 'M64 58h22v26H64zM89 58h22v26H89zM114 58h22v26h-22z'], ['#2b3324', 'M64 58h22v7H64zM89 58h22v7H89zM114 58h22v7h-22z'], ['#d8dcc8', 'M88 34h24v9H88z']],
};

export function gearPicture(id: GearId): string {
  return `<svg viewBox="0 0 200 100" aria-hidden="true">${GEAR_ART[id].map(([color, path]) => `<path fill="${color}" d="${path}"/>`).join('')}</svg>`;
}
