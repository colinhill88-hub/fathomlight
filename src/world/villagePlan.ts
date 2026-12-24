import plan from './village/houses.json';

/**
 * P46: where everything stands in the drowned village. The houses' outlines, rooms and fallen walls are in
 * village/houses.json, in pixels of their own paintings: scripts/prep-away.mjs cuts the paintings along the same
 * lines that Kestrel bumps into here. No drawing, and nothing that imports the game.
 */
type Poly = [number, number][];
export type HouseId = keyof typeof plan;
export interface House {
  id: HouseId;
  /** World place of the painting's top left corner, and world size of one of its pixels. */
  left: number;
  top: number;
  scale: number;
  /** World x of its middle, and the ground it stands on. */
  x: number;
  ground: number;
  /** World polygons: the whole house, its room, and the ways in. */
  outline: Poly;
  room: Poly;
  ways: Poly[];
  box: [number, number, number, number];
  panes: number[][];
}
/** Widths of the paintings as written by the prep script. */
const WIDTH: Record<HouseId, number> = { cottage: 800, croft: 720, bakery: 860, school: 1100, tower: 380 };

const ease = (v: number): number => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};
/** The lane comes down the hill in steps, with a level place for each house, to the green. */
export function villageFloor(x: number): number {
  let y = 905 + Math.sin(x * 0.013) * 2 + Math.sin(x * 0.031 + 1) * 1.4;
  y += 75 * ease((-6470 - x) / 100) + 60 * ease((-7355 - x) / 90) + 70 * ease((-8225 - x) / 120);
  y += 140 * ease((-9390 - x) / 250) + 150 * ease((-10830 - x) / 230) - 60 * ease((-12080 - x) / 420);
  y -= (y - 40) * ease((x + 5810) / 100);
  y -= (y - 40) * ease((-13070 - x) / 110);
  return y;
}

export const inPoly = (x: number, y: number, poly: Poly): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

export const HOUSES: readonly House[] = (Object.keys(plan) as HouseId[]).map((id) => {
  const p = plan[id] as { x: number; scale: number; base: number; outline: number[][]; room: number[][]; gaps: number[][][]; open?: number[][]; panes: number[][] };
  const ground = villageFloor(p.x);
  const left = p.x - (WIDTH[id] * p.scale) / 2;
  // A little into the ground, so no light shows under a wall.
  const top = ground + 5 - p.base * p.scale;
  const world = (list: number[][]): Poly => list.map(([x, y]) => [left + x * p.scale, top + y * p.scale]);
  const outline = world(p.outline);
  const xs = outline.map((q) => q[0]);
  const ys = outline.map((q) => q[1]);
  return {
    id, left, top, scale: p.scale, x: p.x, ground, outline, room: world(p.room), ways: [...p.gaps, ...(p.open ? [p.open] : [])].map(world),
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], panes: p.panes,
  };
});
const house = (id: HouseId): House => HOUSES.find((h) => h.id === id)!;
/** A pixel of a house's painting, in the world. */
export const spotIn = (id: HouseId, px: number, py: number): { x: number; y: number } => {
  const h = house(id);
  return { x: h.left + px * h.scale, y: h.top + py * h.scale };
};

/** Is there a wall, a roof or a floor here? */
export function wallAt(x: number, y: number): boolean {
  for (const h of HOUSES) {
    if (x < h.box[0] || x > h.box[2] || y < h.box[1] || y > h.box[3]) continue;
    return inPoly(x, y, h.outline) && !inPoly(x, y, h.room) && !h.ways.some((w) => inPoly(x, y, w));
  }
  return false;
}
/** The house Kestrel is in, or null. */
export const houseAt = (x: number, y: number): House | null => HOUSES.find((h) => inPoly(x, y, h.room) || (inPoly(x, y, h.outline) && h.ways.some((w) => inPoly(x, y, w)))) ?? null;

/** Air is still trapped under the cottage roof: the only way in is low down. */
const loft = spotIn('cottage', 420, 158);
export const LOFT_AIR = { shape: { kind: 'ell' as const, x: loft.x, y: loft.y, rx: 205, ry: 88 }, waterY: spotIn('cottage', 0, 186).y };

/** Where the bell hangs. */
export const BELL = spotIn('tower', 190, 214);

export type HideId = 'barrel' | 'oven' | 'tower' | 'hearth' | 'desk' | 'well' | 'croft';
export interface Hide {
  id: HideId;
  /** The edge it looks out over. */
  x: number;
  y: number;
  /** "in the bakery" */
  where: string;
}
export const WELL_X = -11240;
export const BARREL_X = -7455;
export const HIDES: readonly Hide[] = [
  { id: 'barrel', x: BARREL_X, y: villageFloor(BARREL_X) - 78, where: 'in the lane' },
  { id: 'hearth', ...spotIn('cottage', 393, 418), where: 'in the first cottage' },
  { id: 'oven', ...spotIn('bakery', 412, 470), where: 'in the bakery' },
  { id: 'desk', ...spotIn('school', 708, 440), where: 'in the school' },
  { id: 'well', x: WELL_X, y: villageFloor(WELL_X) - 66, where: 'on the green' },
  { id: 'croft', ...spotIn('croft', 365, 424), where: 'in the second cottage' },
  { id: 'tower', ...spotIn('tower', 190, 852), where: 'at the foot of the bell tower' },
];
/** The first game leads him down through the village to the bell. */
export const FIRST_GAME: readonly HideId[] = ['barrel', 'oven', 'tower'];

/** Who moves in where, and when. `gift`: where they leave things for Kestrel, against the wall outside. */
export const HOMES: readonly { house: HouseId; water: 'lanes' | 'green'; step: number; gift: number; cat?: number }[] = [
  { house: 'cottage', water: 'lanes', step: 1, gift: spotIn('cottage', 112, 0).x, cat: spotIn('cottage', 762, 0).x },
  { house: 'bakery', water: 'lanes', step: 2, gift: spotIn('bakery', -8, 0).x, cat: spotIn('bakery', 868, 0).x },
  { house: 'croft', water: 'lanes', step: 3, gift: spotIn('croft', 684, 0).x, cat: spotIn('croft', 2, 0).x },
  { house: 'school', water: 'green', step: 1, gift: spotIn('school', 1062, 0).x },
  { house: 'tower', water: 'green', step: 2, gift: spotIn('tower', 40, 0).x },
];
