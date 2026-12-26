import type { GunId, ModId } from '../game/guns.ts';

/** Kształty od najciemniejszych do najjaśniejszych. Broń patrzy w prawo, a oś lufy jest na wysokości 34. */
const STEEL = '#8b97b5';
const DARK = '#4a5575';
const WOOD = '#b97a3f';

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
    parts: [[WOOD, 'M14 36l60-10h62v16H78l-10 18H52l-4-10-34 14z'], [STEEL, 'M72 24h52v12H72z'], [DARK, 'M124 28h102v6H124z'], [DARK, 'M78 8h54v11H78zM90 19h6v6h-6zM114 19h6v6h-6z'], [STEEL, 'M74 6h6v15h-6zM130 5h8v17h-8z']],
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

/** Obrazek broni z boku, z założonymi dodatkami. */
export function gunPicture(id: GunId, mods: Iterable<ModId> = []): string {
  const art = ART[id];
  const on = new Set(mods);
  const parts: Part[] = [];
  if (on.has('stock')) parts.push(art.stock);
  parts.push(on.has('magazine') ? art.bigMagazine : art.magazine, ...art.parts);
  if (on.has('barrel')) parts.push(['#ffd98a', `M${art.tip - 32} 27h30v14h-30z`]);
  if (on.has('silencer')) parts.push(['#5f6b8c', `M${art.tip - 4} 25h32v17h-32z`], ['#79869f', `M${art.tip - 4} 25h32v5h-32z`]);
  return `<svg viewBox="0 0 260 96" aria-hidden="true">${parts.map(([color, path]) => `<path fill="${color}" d="${path}"/>`).join('')}</svg>`;
}
