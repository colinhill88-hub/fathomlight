import { BRINE_POOLS, CAVE_AIR, CAVERNS, PLUMES, ceilY, DEAD_VENTS, FLOE_X0, FLOE_X1, FLOES, floorY, HEARTH, ICE_WALL_X, LANDER, PASSAGE, SEALS, type SealId } from '../world/europaTerrain';
import { petrelComplete } from './petrel';
import { bagLimits, carriedKg, EUROPA_KG, MATERIALS, MATERIAL_ORDER, RAY_PACK_KG, type DroppedBag, type GearId, type MaterialId, type SaveData } from './state';

/**
 * Beyond Earth (Nov 27, 2026): Europa's rules. No drawing here.
 * See "Beyond Earth" in docs/ROADMAP.md for Colin's decisions:
 *  - First contact is the start of the next stage; the Petrel carries Kestrel to Europa.
 *  - Kestrel's gear, the drone KD-1 and Linnea come along; KS-1 stays home (Europa will
 *    get its own way of getting around, designed later with Colin).
 *  - Europa's own life glows icy white and pale blue-green (the Choir keeps cyan, violet, magenta).
 *  - Earth base pieces don't work in the cold. Europa's pieces are discovered there: the
 *    Choir's kin carved them into the ice as glyphs, and the Petrel's Choir core reads them.
 *  - Going home costs Europa resources (fuel refined from brine and rime). Going back to
 *    Europa is free: the Choir core carries the Petrel there. Never stranded: the fuel's
 *    materials always grow back near the lander.
 *
 * Europa's materials live in their own store (save.europa.stores), apart from the Earth
 * materials, so nothing on Earth changes.
 */

export type EuropaMat = 'rime' | 'brine' | 'frond' | 'shard';
export const EUROPA_MATS: EuropaMat[] = ['rime', 'brine', 'frond', 'shard'];
export const EUROPA_MAT: Record<EuropaMat, { name: string; plural: string; kg: number; effort: number; blurb: string }> = {
  rime: { name: 'Rime crystal', plural: 'Rime crystals', kg: EUROPA_KG.rime, effort: 2.4, blurb: 'Clear ice grown in needles on the ceiling. Cold-proof glass and the fuel’s oxidiser.' },
  brine: { name: 'Brine salt', plural: 'Brine salt', kg: EUROPA_KG.brine, effort: 2.2, blurb: 'Salt crust from the edge of a brine pool. The Petrel’s fuel is refined from it.' },
  frond: { name: 'Frost frond', plural: 'Frost fronds', kg: EUROPA_KG.frond, effort: 1.6, blurb: 'Stiff, glassy weed from the seabed. Woven into seals that stay soft in the cold.' },
  // Biome 4 (Nov 29, 2026): grown only in the crystal caverns.
  shard: { name: 'Song shard', plural: 'Song shards', kg: EUROPA_KG.shard, effort: 2, blurb: 'A splinter of the caverns’ singing crystal. It hums when warmed in the hand, and holds a note forever.' },
};
/**
 * Animal products (Colin, Nov 29, 2026: "reinforce the loop of animals, generate resources, unlock
 * gear that allows progression"). Things only Europa's creatures make, content and grown, in the
 * cold tank or the warm tank. Each is what the gear for the next stretch of Europa needs.
 */
export type ProductId = 'scale' | 'lens' | 'oil' | 'pearl';
export const PRODUCTS: ProductId[] = ['scale', 'lens', 'oil', 'pearl'];
export const PRODUCT: Record<ProductId, { name: string; plural: string; blurb: string }> = {
  scale: { name: 'Frost scale', plural: 'Frost scales', blurb: 'Shed from a rime moth’s wings: a scale of frost that holds air in a skin as thin as soap. The ray’s air bladder is grown on them.' },
  lens: { name: 'Horn lens', plural: 'Horn lenses', blurb: 'A glasshorn’s shed horn-tip, clear as a lens and still faintly lit. The ray’s glow gland is grown round two.' },
  oil: { name: 'Krill oil', plural: 'Krill oil', blurb: 'Pressed from what the lantern krill leave in the tank: rich, glowing, and a floe ray calf’s favourite food. It grows fast on it.' },
  pearl: { name: 'Vent pearl', plural: 'Vent pearls', blurb: 'A vent snail’s pearl, hot to the touch and hard as iron. Fired with a kindling core, they make plates that shrug off a plume’s heat.' },
};
export const noProducts = (): Record<ProductId, number> => ({ scale: 0, lens: 0, oil: 0, pearl: 0 });
export function productsOf(save: SaveData): Record<ProductId, number> {
  const e = europaOf(save);
  if (!e.products) e.products = noProducts();
  return e.products;
}
const hasProducts = (save: SaveData, need: Partial<Record<ProductId, number>> | undefined) =>
  (Object.entries(need ?? {}) as [ProductId, number][]).every(([k, n]) => (save.europa?.products?.[k] ?? 0) >= n);
const productsText = (need: Partial<Record<ProductId, number>>) =>
  (Object.entries(need) as [ProductId, number][]).map(([k, n]) => `${n} ${(n > 1 ? PRODUCT[k].plural : PRODUCT[k].name).toLowerCase()}`).join(', ');

/** An empty store of every Europa material. */
export const noMats = (): Record<EuropaMat, number> => ({ rime: 0, brine: 0, frond: 0, shard: 0 });
/** Seconds for a Europa material to grow back (play time). */
export const EUROPA_REGROW = 8 * 60;

export interface EuropaSpot {
  id: string;
  kind: EuropaMat;
  x: number;
  y: number;
}

/** Where the materials are: rime on the ceiling, brine at the pools' edges, fronds on the seabed. */
export const EUROPA_SPOTS: EuropaSpot[] = (() => {
  const s: EuropaSpot[] = [];
  const rime = [1250, 1700, 2450, 3200, 4150, 4500, 4850, 5650];
  rime.forEach((x, i) => s.push({ id: `rime-${i}`, kind: 'rime', x, y: ceilY(x) + 16 }));
  BRINE_POOLS.forEach((p, i) => {
    for (const side of [-1, 1]) {
      const x = p.x + side * (p.w / 2 + 30);
      s.push({ id: `brine-${i}-${side < 0 ? 'w' : 'e'}`, kind: 'brine', x, y: floorY(x) - 8 });
    }
  });
  // Pacing (Nov 28, 2026): 6 fronds under the ice had a new player waiting 7 minutes right after
  // befriending the ray (trust and the saddle take 7). Four more, clear of the pools, added at the
  // end so the old spots keep their ids (and saves their regrow times).
  const fronds = [1100, 1500, 2600, 3050, 4300, 5800, 700, 1900, 4000, 4900];
  fronds.forEach((x, i) => s.push({ id: `frond-${i}`, kind: 'frond', x, y: floorY(x) - 10 }));
  // The floe field (biome 2): rime under the floes, fronds and brine crust on the open seabed.
  FLOES.filter((f) => !f.thin).forEach((f, i) => s.push({ id: `rime-f${i}`, kind: 'rime', x: f.x + (i % 2 ? 60 : -60), y: f.depth + 14 }));
  [9300, 10500, 10750, 12600, 13800].forEach((x, i) => s.push({ id: `frond-f${i}`, kind: 'frond', x, y: floorY(x) - 10 }));
  [11650, 12150].forEach((x, i) => s.push({ id: `brine-f${i}`, kind: 'brine', x, y: floorY(x) - 8 }));
  // The crystal caverns (biome 4): song shards come only from bellwings (Colin, Nov 29, 2026: the
  // animals make what the gear needs), so the caverns have none lying about.
  return s;
})();

/** The Choir kin's ice glyphs: read one (hold Collect) and the Petrel's core learns a Europa piece. */
export interface Glyph {
  id: 'still' | 'bell' | 'tank' | 'pen' | 'kiln' | 'loom' | 'press' | 'bladder' | 'crest' | 'gland' | 'echo' | 'gallery' | 'resonator' | 'memory' | 'beacon' | 'plumes' | 'warmth' | 'plating';
  x: number;
  y: number;
  /** What it teaches: a piece for the hab, or a piece of gear for the floe ray. */
  module?: EuropaModuleId;
  gear?: RayGearId;
  /** Biome 4: the tune it shows, for the seal it opens (notes 0-3: cold, deep, warm, kin). */
  tune?: { seal: SealId; notes: number[] };
  text: string;
}
export const GLYPHS: Glyph[] = [
  {
    id: 'still',
    x: 2150,
    y: floorY(2150 - 210) - 60,
    module: 'still',
    text: 'Rings cut into a pillar of ice beside the first brine pool, glowing faintly from inside. The Petrel’s core hums as you read them, and a drawing forms: a still that boils fuel out of brine using the cold itself.',
  },
  {
    id: 'bell',
    x: 4500,
    y: ceilY(4500) + 40,
    module: 'bell',
    text: 'A glyph carved upside down into the low ice of the icicle forest: a dome of trapped air, held by rings. The core draws it out: an air bell that can hang anywhere under the ice.',
  },
  // The cold tank (Colin, Nov 28, 2026): raising Europa's own creatures at the hab.
  {
    id: 'tank',
    x: 4700,
    y: floorY(4700) - 60,
    module: 'tank',
    text: 'Rings carved round a hollow in the ice by the third pool, and inside them, very small, young moths and glasshorns curled in a bubble of still, cold water. The core draws it: a tank that keeps Europa’s water as cold as Europa, where its creatures can grow up and breed.',
  },
  // Phase 3 (Nov 28, 2026): the workshops that turn Europa's materials into parts.
  {
    id: 'kiln',
    x: 2850,
    y: floorY(2850) - 60,
    module: 'kiln',
    text: 'Rings round a small hollow where the ice has been melted and frozen again, clear as a window. The core draws it: a kiln that melts rime and lets it freeze slowly, into glass that will not crack in the cold.',
  },
  {
    id: 'loom',
    x: 5600,
    y: floorY(5600) - 60,
    module: 'loom',
    text: 'A glyph of fronds crossing over and under each other, in rows. The core draws it: a loom that weaves frost fronds into a cloth that stays soft and strong in the cold.',
  },
  {
    id: 'press',
    x: 9500,
    y: floorY(9500) - 70,
    module: 'press',
    text: 'On the floe field’s seabed, rings pressed flat into a square. The core draws it: a press that packs brine salt into bricks as hard as stone.',
  },
  // The ray pen (Phase 2, Nov 28, 2026): raising a floe ray calf.
  {
    id: 'pen',
    x: 13800,
    y: floorY(13800) - 70,
    module: 'pen',
    text: 'At the far edge of the floe field, a glyph of two rays circling each other over a ring, and inside the ring a small one. The core draws it: a pen of woven fronds and rime, hung beside the hab, where a calf could hatch and grow.',
  },
  // The floe ray's gear (Colin, Nov 27, 2026: unlocked one at a time, not all at once).
  {
    id: 'bladder',
    x: ICE_WALL_X - 180,
    y: floorY(ICE_WALL_X - 180) - 70,
    gear: 'bladder',
    text: 'At the foot of the thick-ice wall, beside the black mouth of a passage, rings carved round a hollow: a ray with a bubble of air on its back, and a rider breathing from it. The current in the passage is strong and the water freezing. A diver alone could never cross it. A floe ray carrying air for its rider could.',
  },
  {
    id: 'crest',
    x: 10100,
    y: floorY(10100) - 70,
    gear: 'crest',
    text: 'On the rocky rise in the floe field, a glyph of a ray with a hard crest of rime on its brow, breaking upward through a floe. Thin ice, it seems, is no wall at all to a ray wearing one.',
  },
  {
    id: 'gland',
    x: 11020,
    y: floorY(11020) - 70,
    gear: 'gland',
    text: 'On the lip of the abyss, where the seabed falls away into nothing, a glyph that glows by itself: a ray with a lantern grown on its brow, lighting a way down through water blacker than any night. At the bottom of the glyph, very small, a warm light, and rings.',
  },
  // Biome 4, the crystal caverns (Nov 29, 2026): two tunes that sing the seals open, a piece for
  // the hab, and the kin's memory.
  {
    id: 'echo',
    x: 15330,
    y: floorY(15330) - 60,
    tune: { seal: 's1', notes: [2, 0, 3, 1] },
    text: 'Four rings of colour cut in a row into a crystal plinth beside the seal, each one ringing faintly as you read it: warm, then cold, then kin, then deep. Around the hall, four great crystals glow in the same four colours. Swim through them in that order and the seal should answer.',
  },
  {
    id: 'gallery',
    x: 16950,
    y: floorY(16950) - 60,
    tune: { seal: 's2', notes: [1, 3, 0, 2, 3] },
    text: 'A longer tune, five rings this time, carved down a pillar: deep, kin, cold, warm, and kin again. The gallery’s crystals hang among the columns. One will have to ring twice.',
  },
  {
    id: 'resonator',
    x: 16150,
    y: floorY(16150) - 60,
    module: 'resonator',
    text: 'Rings round a ring: a hoop of song crystal standing in the kin’s own gate, singing one note forever. The core draws it: a resonator that tunes the kin’s gate by the hab to these caverns, so the song can carry you here in a step.',
  },
  {
    id: 'memory',
    x: CAVERNS.memory,
    y: floorY(CAVERNS.memory) - 70,
    text: 'The last chamber is round, and every crystal in it is singing the same slow song. It is not a glyph you read, it is one you hear. In it, the kin remember: falling for a very long time, through cold and dark, toward a warm blue world and a white one; the Choir going on to the warm one, and these few, the kin, staying behind in the ice to keep a light burning for them. And they remember something more. Far above the caverns, where the ice is thinnest, Europa breathes out into space: plumes of water rising through the ice, out under Jupiter. The kin sing that the way they came is there.',
  },
  // Biome 5, the plume fields (Nov 29, 2026): a landing site for the Petrel, and how the Choir left.
  {
    id: 'beacon',
    x: 19150,
    y: floorY(19150) - 60,
    module: 'beacon',
    text: 'Rings round a ring of fire: a vent, and above it a small light rising and falling on the plume, again and again, like a lamp on a buoy. The core draws it: a beacon to float in a plume’s crater, where the ice is thin enough for the Petrel to set down beside it. A second landing site, far from the hab.',
  },
  // The animals' loop (Colin, Nov 29, 2026): the warm tank for the vent's creatures, and heat
  // plating for the ray (from their products), the only way past the great plume.
  {
    id: 'warmth',
    x: 18320,
    y: floorY(18320) - 60,
    module: 'warmtank',
    text: 'Rings round a small round chamber full of warm water, and in it, curled on the stones, small shelled creatures and a long red eel. The core draws it: a tank kept warm by the hab’s still, for the creatures that only live by the vents. Europa’s cold would kill them.',
  },
  {
    id: 'plating',
    x: 20850,
    y: floorY(20850) - 60,
    gear: 'plating',
    text: 'Before the great plume, which never sleeps, a glyph of a ray in shining plates rising straight up through a roaring column, untouched. The plates, the core shows, are pearls from the vents fired with the heat of a kindling core. A ray wearing them could swim through the great plume.',
  },
  {
    id: 'plumes',
    x: 21650,
    y: floorY(21650) - 60,
    text: 'The last glyph in the plume fields is the oldest of all, worn almost smooth by the warm water. Rings rising on a plume, up through the ice, out into the dark, and on and on, toward a small warm blue light. The Choir did not stay. Long ago it rode a plume out of Europa, as seeds of song, and fell a very long way to the warm blue world, and grew there in the deep. The kin stayed behind in the ice to keep a light burning, so the Choir could find its way home. They are still waiting for it to answer.',
  },
];

export type EuropaModuleId = 'still' | 'bell' | 'tank' | 'pen' | 'kiln' | 'loom' | 'press' | 'garden' | 'crib' | 'pan' | 'bigtank' | 'resonator' | 'beacon' | 'warmtank' | 'warmext' | 'coilworks' | 'songcrystal';
export interface EuropaModuleDef {
  id: EuropaModuleId;
  name: string;
  code: string;
  job: string;
  cost: Partial<Record<EuropaMat, number>>;
  /** Seconds of KD-1 welding. */
  seconds: number;
  /** Phase 3: parts it is built from (rooms), and the pieces that must be built first. */
  parts?: Partial<Record<EuropaPart, number>>;
  needs?: EuropaModuleId[];
  /** Phase 6 (Nov 29, 2026): copper coils wound on Earth, brought by the pod. */
  coils?: number;
  /** Phase 7: animal products (the song crystal takes some of every one). */
  products?: Partial<Record<ProductId, number>>;
}

// ---- Phase 3 (Nov 28, 2026): Europa's production chain ----
//
// Three workshops (each from a glyph) turn Europa's materials into parts, a few at a time from the
// hab's console; the parts build new hab rooms that grow materials by themselves, and a bigger
// cold tank. The Petrel's core draws a room once the workshops it needs are built. It all runs on
// the play clock, like the tank, so it keeps working while Kestrel is out or on Earth.
export type EuropaPart = 'glass' | 'weave' | 'salt';
export const EUROPA_PARTS: EuropaPart[] = ['glass', 'weave', 'salt'];
export const EUROPA_PART: Record<EuropaPart, { name: string; plural: string; from: EuropaMat; per: number; seconds: number; maker: EuropaModuleId }> = {
  glass: { name: 'Ice glass', plural: 'Ice glass', from: 'rime', per: 3, seconds: 90, maker: 'kiln' },
  weave: { name: 'Frost weave', plural: 'Frost weave', from: 'frond', per: 3, seconds: 75, maker: 'loom' },
  salt: { name: 'Salt brick', plural: 'Salt bricks', from: 'brine', per: 3, seconds: 90, maker: 'press' },
};
/** The rooms that grow materials by themselves: what, and how often. */
export const ROOM_MAKES: Partial<Record<EuropaModuleId, { mat: EuropaMat; every: number }>> = {
  garden: { mat: 'frond', every: 300 },
  crib: { mat: 'rime', every: 300 },
  pan: { mat: 'brine', every: 360 },
};
/** The rooms stop adding to the hab's stores at this many of a material. */
export const ROOM_STORE_CAP = 40;
/** The cold tank's size, and with its extension. */
export const tankSize = (save: SaveData): number => (save.europa?.built.includes('bigtank') ? 10 : TANK_SIZE);
export const EUROPA_MODULES: Record<EuropaModuleId, EuropaModuleDef> = {
  // Phase 7 (Colin, Nov 29, 2026: the big build): the kin's song, set in a crystal grown from
  // everything Europa's animals make, Earth's coils and the workshops' parts.
  songcrystal: {
    id: 'songcrystal',
    name: 'Song crystal',
    code: 'SC-1',
    job: 'The kin’s song, sung into a great crystal of song shards wrapped in frost weave, bound with salt and ice glass and Earth’s copper, lit by every creature’s gift. It holds the song for the long fall to Earth.',
    cost: { rime: 6, brine: 6, frond: 6, shard: 8 },
    parts: { glass: 3, weave: 3, salt: 3 },
    products: { scale: 2, lens: 2, oil: 2, pearl: 2 },
    coils: 3,
    seconds: 120,
  },
  // Phase 6 (Nov 29, 2026): built with copper coils from Earth (learned when the first coils land).
  warmext: {
    id: 'warmext',
    name: 'Warm tank extension',
    code: 'WT-2',
    job: 'A second round tank bolted to the first, warmed by Earth’s copper coils: the warm tank holds 8.',
    cost: { rime: 3, brine: 3 },
    parts: { glass: 2 },
    coils: 2,
    needs: ['warmtank'],
    seconds: 45,
  },
  coilworks: {
    id: 'coilworks',
    name: 'Coil-heated workshops',
    code: 'CW-1',
    job: 'Earth’s copper coils wound round the kiln, the loom and the press: they make their parts twice as fast.',
    cost: { rime: 2, frond: 2 },
    coils: 3,
    needs: ['kiln'],
    seconds: 40,
  },
  // The animals' loop (Nov 29, 2026): in the moon pool room, warmed by the vent water under its floor.
  warmtank: {
    id: 'warmtank',
    name: 'Warm tank',
    code: 'WT-1',
    job: 'A small round tank of warm water beside the moon pool, for the creatures that only live by the vents: vent snails grow pearls, hearth eels cough up kindling cores. Feed it brine salt to keep it warm.',
    cost: { rime: 3, brine: 4, shard: 2 },
    parts: { glass: 2 },
    seconds: 50,
  },
  // Biome 5 (Nov 29, 2026): welded at the hab, then floated in the third plume's crater.
  beacon: {
    id: 'beacon',
    name: 'Landing beacon',
    code: 'LB-1',
    job: 'A brass buoy with a lamp, floated in a plume’s crater: the Petrel can land beside it and hop you between the hab and the plume fields.',
    cost: { rime: 4, brine: 4, shard: 4 },
    parts: { salt: 2 },
    seconds: 60,
  },
  // Biome 4 (Nov 29, 2026): it stands in the kin's gate by the hab, beside the gate to the hearth.
  resonator: {
    id: 'resonator',
    name: 'Crystal resonator',
    code: 'CR-1',
    job: 'A hoop of song crystal set in the kin’s gate by the hab: step through it to the caverns’ Hall of Echoes, and back.',
    cost: { shard: 6, rime: 4 },
    parts: { glass: 2 },
    seconds: 60,
  },
  still: {
    id: 'still',
    name: 'Brine still',
    code: 'BS-1',
    job: 'Bolts to the lander’s ring and refines brine with the cold outside: the fuel for the trip home takes half as much.',
    cost: { rime: 3, frond: 3, brine: 2 },
    seconds: 40,
  },
  bell: {
    id: 'bell',
    name: 'Air bell',
    code: 'AB-1',
    job: 'A dome of air hung under the ice by the icicle forest. Swim up into it to breathe, far from the hab.',
    cost: { rime: 4, frond: 2 },
    seconds: 35,
  },
  tank: {
    id: 'tank',
    name: 'Cold tank',
    code: 'CT-1',
    job: 'A tank of Europa’s own water, kept as cold as the ocean outside, bolted beside the hab. Young caught in the specimen jar grow up in it, make materials, and breed.',
    cost: { rime: 5, brine: 2, frond: 4 },
    seconds: 50,
  },
  pen: {
    id: 'pen',
    name: 'Ray pen',
    code: 'RP-1',
    job: 'A pen of woven fronds and rime rings, hung beside the hab: room for a floe ray’s egg case to hatch and its calf to grow.',
    cost: { rime: 6, brine: 4, frond: 6 },
    seconds: 60,
  },
  kiln: {
    id: 'kiln',
    name: 'Rime kiln',
    code: 'RK-1',
    job: 'Melts rime crystals and lets them freeze slowly into ice glass that will not crack in the cold: 3 rime make 1 ice glass.',
    cost: { rime: 4, brine: 2, frond: 2 },
    seconds: 45,
  },
  loom: {
    id: 'loom',
    name: 'Frond loom',
    code: 'FL-1',
    job: 'Weaves frost fronds into frost weave, soft and strong in the cold: 3 fronds make 1 frost weave.',
    cost: { frond: 5, rime: 2 },
    seconds: 45,
  },
  press: {
    id: 'press',
    name: 'Brine press',
    code: 'BP-1',
    job: 'Packs brine salt into salt bricks, hard as stone: 3 brine salt make 1 salt brick.',
    cost: { brine: 4, rime: 2 },
    seconds: 45,
  },
  garden: {
    id: 'garden',
    name: 'Frond garden',
    code: 'FG-1',
    job: 'Glass beds of frost fronds in woven trays, lit by the hab: a frost frond every 5 minutes, into the hab’s stores.',
    cost: {},
    parts: { weave: 2, glass: 2 },
    needs: ['loom', 'kiln'],
    seconds: 50,
  },
  crib: {
    id: 'crib',
    name: 'Rime crib',
    code: 'RC-1',
    job: 'A cage of glass and salt where rime needles grow in the cold water: a rime crystal every 5 minutes, into the hab’s stores.',
    cost: {},
    parts: { glass: 3, salt: 1 },
    needs: ['kiln', 'press'],
    seconds: 50,
  },
  pan: {
    id: 'pan',
    name: 'Salt pan',
    code: 'SP-1',
    job: 'Salt-brick trays under woven covers, where brine crusts as it seeps through: brine salt every 6 minutes, into the hab’s stores.',
    cost: {},
    parts: { salt: 2, weave: 2 },
    needs: ['press', 'loom'],
    seconds: 50,
  },
  bigtank: {
    id: 'bigtank',
    name: 'Cold tank extension',
    code: 'CT-2',
    job: 'A second glass section bolted under the cold tank: room for 10 creatures instead of 6, and a feeder and chiller that keep the tank fed and cold from the hab’s stores.',
    cost: {},
    parts: { glass: 4, salt: 2, weave: 2 },
    needs: ['kiln', 'press', 'loom', 'tank'],
    seconds: 60,
  },
};

export function partsOf(save: SaveData): Record<EuropaPart, number> {
  const e = europaOf(save);
  if (!e.parts) e.parts = { glass: 0, weave: 0, salt: 0 };
  return e.parts;
}
const hasParts = (save: SaveData, need: Partial<Record<EuropaPart, number>> | undefined) =>
  !need || (Object.entries(need) as [EuropaPart, number][]).every(([k, n]) => (save.europa?.parts?.[k] ?? 0) >= n);

/** Set a workshop to make n parts (their materials are taken now). Returns why not, or null. */
export function queuePart(save: SaveData, part: EuropaPart, n: number): string | null {
  const e = europaOf(save);
  const def = EUROPA_PART[part];
  if (!e.built.includes(def.maker)) return `Needs the ${EUROPA_MODULES[def.maker].name.toLowerCase()}.`;
  const cost = { [def.from]: def.per * n } as Partial<Record<EuropaMat, number>>;
  if (!canAfford(save, cost)) return `Needs ${missingText(save, cost)}.`;
  pay(save, cost);
  e.queue ??= {};
  const q = (e.queue[part] ??= { n: 0, progress: 0 });
  q.n += n;
  e.prodTick ??= save.playSeconds;
  return null;
}

/** The Petrel's core draws a room once the pieces it needs are all built. Returns rooms newly learned. */
export function learnRooms(save: SaveData): EuropaModuleId[] {
  const e = europaOf(save);
  const out: EuropaModuleId[] = [];
  for (const d of Object.values(EUROPA_MODULES))
    if (d.needs && !e.learned.includes(d.id) && d.needs.every((n) => e.built.includes(n))) {
      e.learned.push(d.id);
      out.push(d.id);
    }
  return out;
}

/** Run the workshops and the rooms on the play clock (in steps; time away is caught up, 12 hours at most). */
export function tickProduction(save: SaveData): { made: EuropaPart[]; grown: EuropaMat[] } {
  const out = { made: [] as EuropaPart[], grown: [] as EuropaMat[] };
  const e = save.europa;
  if (!e) return out;
  const rooms = (Object.keys(ROOM_MAKES) as EuropaModuleId[]).filter((id) => e.built.includes(id));
  const busy = e.queue && EUROPA_PARTS.some((p) => (e.queue?.[p]?.n ?? 0) > 0);
  const end = save.playSeconds;
  if (!busy && !rooms.length) {
    e.prodTick = end;
    return out;
  }
  let at = Math.max(e.prodTick ?? end, end - 12 * 3600);
  e.roomProg ??= {};
  while (at < end) {
    const dt = Math.min(30, end - at);
    at += dt;
    for (const p of EUROPA_PARTS) {
      const q = e.queue?.[p];
      if (!q || q.n <= 0) continue;
      q.progress += (dt / EUROPA_PART[p].seconds) * (e.built.includes('coilworks') ? 2 : 1);
      // (A small tolerance: steps of a tenth add up to 0.9999999, not 1.)
      if (q.progress >= 1 - 1e-9) {
        q.progress = 0;
        q.n--;
        partsOf(save)[p]++;
        out.made.push(p);
      }
    }
    for (const id of rooms) {
      const r = ROOM_MAKES[id]!;
      if (e.stores[r.mat] >= ROOM_STORE_CAP) continue;
      e.roomProg[id] = (e.roomProg[id] ?? 0) + dt / r.every;
      if (e.roomProg[id]! >= 1 - 1e-9) {
        e.roomProg[id] = 0;
        e.stores[r.mat]++;
        out.grown.push(r.mat);
      }
    }
  }
  e.prodTick = end;
  return out;
}
/** Where the air bell hangs once built. */
export const BELL_AT = { x: 4120, y: ceilY(4120) + 30 };

// ---- The floe ray (Colin, Nov 27, 2026): befriended, ridden, and fitted with organic gear ----

/** Where the wild floe ray glides, near the hab, until Kestrel befriends it. */
export const RAY_HOME = { x: 1650, y: 820 };
/** Frost fronds it must be offered (one at a time) before it lets Kestrel ride. */
export const RAY_TRUST = 3;

export type RayGearId = 'saddle' | 'bladder' | 'crest' | 'gland' | 'plating';
export interface RayGearDef {
  id: RayGearId;
  name: string;
  job: string;
  cost: Partial<Record<EuropaMat, number>>;
  /** Seconds to grow in the hab's brine vat. */
  seconds: number;
  /** Animal products it is grown from (Nov 29, 2026), and kindling cores. */
  products?: Partial<Record<ProductId, number>>;
  cores?: number;
}
/** The order they unlock in: the saddle once the ray trusts Kestrel, then a glyph each. */
export const RAY_GEAR_ORDER: RayGearId[] = ['saddle', 'bladder', 'crest', 'gland', 'plating'];
export const RAY_GEAR: Record<RayGearId, RayGearDef> = {
  saddle: {
    id: 'saddle',
    name: 'Frond saddle and pouch',
    job: 'A saddle woven from frost fronds, with a pouch: the ray swims faster with a rider who sits well, and Kestrel can gather without getting off.',
    cost: { frond: 4, brine: 1 },
    seconds: 30,
  },
  bladder: {
    id: 'bladder',
    name: 'Air bladder',
    job: 'A bladder of air grown on the saddle: Kestrel breathes from it while riding, and the ray will carry him through the cold passage under the wall.',
    cost: { frond: 3, rime: 2, brine: 2 },
    products: { scale: 1 },
    seconds: 40,
  },
  crest: {
    id: 'crest',
    name: 'Ice-breaker crest',
    job: 'A hard crest of rime grown on the ray’s brow: at speed, it rams through thin ice. A thin patch over the first biome, and two thin floes, will break.',
    cost: { rime: 5, brine: 2 },
    seconds: 45,
  },
  gland: {
    id: 'gland',
    name: 'Glow gland',
    job: 'A lantern grown on the ray’s brow, glowing icy blue-green: a wide light ahead of you while riding, for the darkest water.',
    cost: { rime: 3, frond: 3, brine: 1 },
    products: { lens: 2 },
    seconds: 40,
  },
  plating: {
    id: 'plating',
    name: 'Heat plating',
    job: 'Plates of vent pearl fired with a kindling core, grown over the ray’s back and belly: a plume’s heat can’t touch you, and the ray swims straight through even the great plume.',
    cost: { brine: 2 },
    products: { pearl: 3 },
    cores: 1,
    seconds: 50,
  },
};

export interface RayData {
  /** Fronds offered so far (it trusts Kestrel at RAY_TRUST). */
  trust: number;
  /** Where it waits when Kestrel isn't riding. */
  x: number;
  y: number;
  riding: boolean;
  /** The fitted brow lamp starts off until the rider toggles it. */
  glandLit?: boolean;
  learned: RayGearId[];
  gear: RayGearId[];
  growing?: { id: RayGearId; progress: number };
  /** Phase 2 (Nov 28, 2026): a calf in the ray pen, from an egg case to a grown pack ray. */
  calf?: RayCalf;
}

// ---- Floe ray calves (Phase 2, Nov 28, 2026) ----
//
// With the ray pen built, ride your ray up to a wild ray in the floe field and they court; an egg
// case appears in the pen. It hatches, and the calf grows while it is fed (frost fronds). Grown, it
// is a pack ray that follows Kestrel about Europa and carries some of the load: the bag holds more.
export interface RayCalf {
  stage: 'egg' | 'calf' | 'grown';
  /** 0..1: the egg case towards hatching, then the calf towards grown. */
  growth: number;
  fedAt?: number;
  lastTick: number;
}
/** Seconds of play: the egg case to hatching, the calf to grown (while fed). */
export const CALF_HATCH = 10 * 60;
export const CALF_GROW = 30 * 60;
/** A feed for the calf: two frost fronds, lasting this long. */
export const CALF_FEED_COST: Partial<Record<EuropaMat, number>> = { frond: 2 };
export const CALF_FEED_LASTS = 20 * 60;
/** What the grown pack ray carries for Kestrel (kg added to the bag's limits, anywhere on Europa). */
export const RAY_PACK = RAY_PACK_KG;
/** Wild floe rays glide over the floe field; your ray courts one there. */
export const WILD_RAYS = { x0: FLOE_X0, x1: FLOE_X1 };

export const calfFed = (save: SaveData): number => {
  const c = save.europa?.ray?.calf;
  return !c?.fedAt ? 0 : Math.max(0, 1 - (save.playSeconds - c.fedAt) / CALF_FEED_LASTS);
};

/** Ride your ray up to a wild one: they court, and an egg case appears in the pen. Returns why not, or null. */
export function courtRays(save: SaveData): string | null {
  const e = europaOf(save);
  const r = e.ray;
  if (!e.built.includes('pen')) return 'Nowhere for a calf yet: the glyphs may show a pen.';
  if (!r?.riding) return 'Ride your floe ray up to the wild one.';
  if (r.calf) return r.calf.stage === 'grown' ? 'Your pack ray is already grown.' : 'There is already a calf in the pen.';
  r.calf = { stage: 'egg', growth: 0, lastTick: save.playSeconds };
  return null;
}

/** Feed the calf (two frost fronds from the hab's stores). Returns why not, or null. */
export function feedCalf(save: SaveData): string | null {
  const c = save.europa?.ray?.calf;
  if (!c || c.stage !== 'calf') return c?.stage === 'egg' ? 'The egg case needs no food: wait for it to hatch.' : 'There is no calf to feed.';
  if (!canAfford(save, CALF_FEED_COST)) return 'The calf eats two frost fronds from the hab’s stores.';
  pay(save, CALF_FEED_COST);
  c.fedAt = save.playSeconds;
  return null;
}

/** Feed the calf krill oil (Nov 29, 2026): it gulps it down and grows a quarter of the way at once. */
export const OIL_GROWTH = 0.25;
export function feedCalfOil(save: SaveData): string | null {
  const c = save.europa?.ray?.calf;
  if (!c || c.stage !== 'calf') return c?.stage === 'egg' ? 'The egg case needs no food: wait for it to hatch.' : 'There is no calf to feed.';
  const pr = productsOf(save);
  if (pr.oil < 1) return 'No krill oil: lantern krill in the cold tank make it.';
  pr.oil--;
  c.growth = Math.min(0.999, c.growth + OIL_GROWTH);
  c.fedAt = save.playSeconds;
  return null;
}

/** Run the calf on the play clock (in steps, so a feed running out mid-way counts). Returns what changed. */
export function tickRayCalf(save: SaveData): 'hatched' | 'grown' | null {
  const c = save.europa?.ray?.calf;
  if (!c || c.stage === 'grown') return null;
  const end = save.playSeconds;
  let at = Math.max(c.lastTick, end - 12 * 3600);
  let out: 'hatched' | 'grown' | null = null;
  while (at < end) {
    const dt = Math.min(30, end - at);
    at += dt;
    if (c.stage === 'egg') {
      c.growth += dt / CALF_HATCH;
      if (c.growth >= 1) {
        c.stage = 'calf';
        c.growth = 0;
        out = 'hatched';
      }
    } else if (c.stage === 'calf') {
      const fed = !c.fedAt ? 0 : Math.max(0, 1 - (at - c.fedAt) / CALF_FEED_LASTS);
      if (fed <= 0.15) continue;
      c.growth += dt / CALF_GROW;
      if (c.growth >= 1) {
        c.stage = 'grown';
        c.growth = 1;
        out = 'grown';
        break;
      }
    }
  }
  c.lastTick = end;
  return out;
}
export const hasPackRay = (save: SaveData): boolean => save.europa?.ray?.calf?.stage === 'grown';

// ---- Linnea's requests on Europa (Phase 2, Nov 28, 2026) ----
// From her jar in the hab, she asks to see things in the cold tank and the pen, one at a time;
// each one met gives a bundle of Europa materials (she knows where the best patches are).
export interface EuropaRequest {
  id: string;
  text: string;
  met: (save: SaveData) => boolean;
  reward: Partial<Record<EuropaMat, number>>;
  /** Gear that comes with it. */
  gear?: GearId;
}
const tankCs = (save: SaveData) => save.europa?.coldTank?.creatures ?? [];
export const EUROPA_REQUESTS: EuropaRequest[] = [
  { id: 'moths', text: 'Two grown rime moths in the cold tank. I want to see them flutter together.', met: (s) => tankCs(s).filter((c) => c.species === 'moth' && c.grown).length >= 2, reward: { frond: 3, brine: 2 }, gear: 'flare' },
  { id: 'trio', text: 'A grown glasshorn and a grown lantern krill in the tank, at the same time.', met: (s) => tankCs(s).some((c) => c.species === 'glasshorn' && c.grown) && tankCs(s).some((c) => c.species === 'krill' && c.grown), reward: { rime: 3, brine: 2 } },
  { id: 'frost', text: 'A frost-blue one. Bred in the tank: the colour comes from the parents.', met: (s) => tankCs(s).some((c) => c.trait === 'frost'), reward: { rime: 4, frond: 2 } },
  { id: 'green', text: 'A sea-green one, like the leads under Jupiter.', met: (s) => tankCs(s).some((c) => c.trait === 'green'), reward: { brine: 4, frond: 3 } },
  { id: 'full', text: 'A full tank: six! It would look like a little ocean.', met: (s) => tankCs(s).length >= TANK_SIZE, reward: { rime: 5, brine: 3, frond: 3 } },
  { id: 'radiant', text: 'A radiant one. They say their lights burn white.', met: (s) => tankCs(s).some((c) => c.trait === 'radiant'), reward: { rime: 6, brine: 4, frond: 4 } },
  { id: 'calf', text: 'Your floe ray’s calf, grown up. I want to see two rays at the porthole!', met: (s) => hasPackRay(s), reward: { rime: 6, brine: 6, frond: 6 } },
];
/** Linnea's current request on Europa, or null once they are all done. */
export function currentRequest(save: SaveData): EuropaRequest | null {
  return EUROPA_REQUESTS[save.europa?.requestsDone ?? 0] ?? null;
}
/** Show her what she asked for: the reward goes into the hab's stores. Returns the reward, or why not. */
export function claimRequest(save: SaveData): Partial<Record<EuropaMat, number>> | string {
  const r = currentRequest(save);
  if (!r) return 'Linnea has nothing more to ask for now.';
  if (!r.met(save)) return 'Not yet.';
  const e = europaOf(save);
  for (const [k, n] of Object.entries(r.reward) as [EuropaMat, number][]) e.stores[k] += n;
  e.requestsDone = (e.requestsDone ?? 0) + 1;
  grantWishGear(save);
  return r.reward;
}
/** Gear from the wishes already met. Also run on load, for saves that met one before it gave gear. */
export function grantWishGear(save: SaveData): void {
  for (const r of EUROPA_REQUESTS.slice(0, save.europa?.requestsDone ?? 0))
    if (r.gear && !save.gear.includes(r.gear)) save.gear.push(r.gear);
}

/** Fuel for one trip home, before and after the Brine still. */
// Never stranded: the four brine spots at the two pools nearest the hab pay for a trip (checked in scripts/test-europa.mjs).
export const FUEL_COST: Partial<Record<EuropaMat, number>> = { brine: 4, rime: 3 };
export const FUEL_COST_STILL: Partial<Record<EuropaMat, number>> = { brine: 2, rime: 2 };

/** Europa's two creatures in the first biome (scanned, not yet raised: a cold tank comes later). */
export type EuropaSpecies = 'moth' | 'glasshorn' | 'krill' | 'floeray' | 'bellwing' | 'snail' | 'eel';
export const EUROPA_CREATURES: Record<EuropaSpecies, { name: string; where: string; text: string; count: number }> = {
  moth: {
    name: 'Rime moth',
    where: 'under the ice',
    count: 5,
    text: 'A palm-sized swimmer with four frost-white fin-wings, fluttering along the underside of the ice. Rows of pale blue-green lights run down its wings. It drinks the warmth of your lamp and follows it, a little. It would die in Earth’s water: far too warm.',
  },
  glasshorn: {
    name: 'Glasshorn',
    where: 'by the brine pools',
    count: 3,
    text: 'A slow, long creature as clear as glass, walking the brine pools’ edges on dozens of fine legs. A single horn of ice-white light glows on its head. It grazes the salt crust, and leaves a trail of tiny bubbles.',
  },
  krill: {
    name: 'Lantern krill',
    where: 'in the floe field’s leads',
    count: 4,
    text: 'Swarms of tiny swimmers, each one a speck of icy white light, gathering under the open leads where Jupiter’s light comes down. A swarm turns all at once, like a flock of birds.',
  },
  bellwing: {
    name: 'Bellwing',
    where: 'in the crystal caverns',
    count: 4,
    text: 'A bell of clear, living crystal the size of a lantern, drifting among the caverns’ columns on a fringe of glassy threads. Each beat of its bell rings a soft note, and the crystals round it ring back. It feeds on the hum of the song shards, and grows them as it goes.',
  },
  snail: {
    name: 'Vent snail',
    where: 'on the plume fields’ chimneys',
    count: 5,
    text: 'A snail the size of a fist, its spiral shell crusted with orange minerals, clinging to the vent chimneys where the water is hottest. Between eruptions it grazes the crust; when a plume roars it pulls in and rides it out. It grows a pearl in its shell, hot to the touch. Europa’s cold would kill it.',
  },
  eel: {
    name: 'Hearth eel',
    where: 'round the kin’s hearth',
    count: 3,
    text: 'A long ribbon of an eel, deep red with a line of ember-orange light down its back, winding through the warm water round the hearth. It swallows the vents’ heat and keeps it: at the hab, in a warm tank, it coughs up little kindling cores, as if it knew what the kin need.',
  },
  floeray: {
    name: 'Floe ray',
    where: 'near the hab, and the floe field',
    count: 0,
    text: 'A broad, gentle ray as wide as KS-1 is long, white underneath and slate above, with pale blue-green lights along the edges of its wings. It glides under the ice for hours without a beat of its wings. It is curious about Kestrel, and very fond of frost fronds.',
  },
};

/** Europa's own scanner log entries. */
export const EUROPA_LOG: Record<string, { name: string; text: string }> = {
  eu_ice: { name: 'Under the ice', text: 'Europa. The Petrel bored down through kilometres of ice and her hab hangs here, under it, in a black ocean. No sun has ever reached this water. Far to the east, very faintly, something is singing.' },
  eu_brine: { name: 'Brine pool', text: 'A lake on the seabed: water so salty it lies under the ocean like a pool under air, with its own shimmering surface. Salt crusts its edges.' },
  eu_wall: { name: 'The thick-ice wall', text: 'The ice comes down almost to the seabed here, blue-black and very old, and a long, low passage runs under it, with a cold current pouring out. The singing comes from beyond it. A diver alone could never swim against it.' },
  eu_deep: { name: 'The warm deep', text: 'Under the eastern floes the seabed falls away into an abyss, through a band of water blacker than any night. Below it the water is warm: the only warm water on Europa. Old vents stand in rows, most of them cold and silent, and one still breathes a little heat. Around it, faint as breath on glass, rings of light.' },
  eu_kin: { name: 'The Choir’s kin', text: 'The Choir’s kin: rings and ribbons of light like the Choir’s own, but older, and so faint they are almost gone. They sang with you, and in the song they showed you why. The deep is cooling. One by one the vents have gone cold, and their light goes with them. Rekindle the vents, they asked, and showed how: a kindling core made from what this world grows. The farthest vents need more heat than Europa still holds. But you come from a world with warm vents of its own.' },
  eu_caverns: { name: 'The crystal caverns', text: 'Past the last floe the ice comes down again, and inside it the kin’s song echoes: caves of clear crystal, every surface ringing faintly as you swim by. Seals of singing ice close the way on. The kin’s glyphs here are tunes.' },
  bellwing: { name: 'Bellwing', text: 'A bell of clear, living crystal the size of a lantern, drifting among the caverns’ columns on a fringe of glassy threads. Each beat of its bell rings a soft note, and the crystals round it ring back. It feeds on the hum of the song shards, and grows them as it goes.' },
  eu_plumes: { name: 'The plume fields', text: 'Past the Memory chamber the ice is thin, and the seabed is hot. Vents in rows throw columns of scalding water up through fissures in the ice, one after another, out into space under Jupiter. Between the eruptions the fissures are calm, and open to the sky. Cross a plume’s column while it sleeps.' },
  snail: { name: 'Vent snail', text: 'A snail the size of a fist, its spiral shell crusted with orange minerals, clinging to the vent chimneys where the water is hottest. Between eruptions it grazes the crust; when a plume roars it pulls in and rides it out. It grows a pearl in its shell, hot to the touch. Europa’s cold would kill it.' },
  eel: { name: 'Hearth eel', text: 'A long ribbon of an eel, deep red with a line of ember-orange light down its back, winding through the warm water round the hearth. It swallows the vents’ heat and keeps it: in a warm tank it coughs up little kindling cores, as if it knew what the kin need.' },
  eu_floes: { name: 'The floe field', text: 'Past the wall the ice is broken: floes as big as houses float on open water, with leads of black water between them, and above them a black sky with Jupiter in it, banded and enormous. You can surface here, and breathe.' },
  moth: { name: EUROPA_CREATURES.moth.name, text: EUROPA_CREATURES.moth.text },
  glasshorn: { name: EUROPA_CREATURES.glasshorn.name, text: EUROPA_CREATURES.glasshorn.text },
};

export interface EuropaData {
  /** Has Kestrel been to Europa? */
  visited: boolean;
  /** Is Kestrel on Europa right now (so a load starts there)? */
  here: boolean;
  stores: Record<EuropaMat, number>;
  /** Europa materials in Kestrel's dive bag, not yet unloaded at the hab (Colin, Nov 28, 2026). */
  bag?: Record<EuropaMat, number>;
  /** What KD-1 holds in its cradle, on its way to the hab (Earth's is save.droneCargo). */
  cargo?: Record<EuropaMat, number>;
  /** The dive bag, where Kestrel blacked out on Europa (Earth's is save.dropped). */
  dropped?: DroppedBag | null;
  /** Spot id -> play time it was taken. */
  taken: Record<string, number>;
  /** Europa log entries and glyphs read. */
  scans: string[];
  /** Europa pieces learned from glyphs, and built. */
  learned: EuropaModuleId[];
  built: EuropaModuleId[];
  /** A piece being welded: which, and 0..1. */
  welding?: { id: EuropaModuleId; progress: number };
  /** Trips made home. */
  trips: number;
  /** The floe ray (missing until Kestrel first offers it a frond). */
  ray?: RayData;
  /** Ice the crest has broken: the skylight over biome 1, and thin floes by id. */
  skylight?: boolean;
  brokenFloes?: string[];
  /** Biome 3: the Choir's kin (missing until Kestrel reaches the warm deep). */
  kin?: KinData;
  /** The supply line from Earth (missing until it is first used). */
  supply?: SupplyData;
  /** The cold tank's creatures (missing until the first goes in). */
  coldTank?: ColdTank;
  /** A young Europa creature in the specimen jar, on its way to the cold tank. */
  jar?: TankSpecies | WarmSpecies;
  /** The animals' loop (Nov 29, 2026): animal products in the hab, and the warm tank. */
  products?: Record<ProductId, number>;
  warmTank?: WarmTank;
  /** Linnea's requests met (Phase 2). */
  requestsDone?: number;
  /** Phase 7 (Nov 29, 2026): the ending, step by step. */
  finale?: FinaleData;
  /** Phase 6 (Nov 29, 2026): copper coils from Earth at the hab, and what the pods took home. */
  coils?: number;
  home?: HomeData;
  /** Biome 4 (Nov 29, 2026): the caverns' seals sung open, and whether the kin's memory has been heard. */
  caverns?: { seals: SealId[]; memory?: boolean };
  /** The base (Colin, Nov 28, 2026): rooms and corridors placed on the grid under the ice. */
  base?: EuropaBase;
  /** Phase 3: parts made, what the workshops are making, the rooms' progress, and the last tick. */
  parts?: Record<EuropaPart, number>;
  queue?: Partial<Record<EuropaPart, { n: number; progress: number }>>;
  roomProg?: Partial<Record<EuropaModuleId, number>>;
  prodTick?: number;
}

// ---- The cold tank (Colin, Nov 28, 2026) ----
//
// Colin's choices: it lives at the hab (learned from a glyph, welded on by KD-1); young are caught
// in the specimen jar, like on Earth; grown creatures make Europa's materials. Times run on the play
// clock, so the tank keeps working while Kestrel is on Earth.

/** The species that can be kept (the floe ray is too big). */
export type TankSpecies = 'moth' | 'glasshorn' | 'krill' | 'bellwing';
export const TANK_SPECIES: TankSpecies[] = ['moth', 'glasshorn', 'krill', 'bellwing'];
/** What each makes once grown. */
export const TANK_MAKES: Record<TankSpecies, EuropaMat> = { moth: 'rime', glasshorn: 'brine', krill: 'frond', bellwing: 'shard' };
/** And the products only they make (Nov 29, 2026), more slowly. Bellwings' song shards are already only theirs. */
export const TANK_PRODUCT: Partial<Record<TankSpecies, ProductId>> = { moth: 'scale', glasshorn: 'lens', krill: 'oil' };
export const PRODUCT_EVERY = 7 * 60;
export const TANK_SIZE = 6;
/** Seconds of play: young to grown, between makes, between lays (with two grown of a kind). */
export const TANK_GROW = 10 * 60;
export const TANK_MAKE = 5 * 60;
export const TANK_LAY = 15 * 60;
/** How many of each material wait in the tray before the makers stop. */
export const TRAY_MAX = 3;
/** Young waiting to be caught, near the adults; they come back this long after one is caught. */
export const YOUNG_REGROW = 12 * 60;

/** A bred young's look (Phase 2, Nov 28, 2026): most are plain; some come out frost-blue or sea-green,
 * and a rare few radiant, glowing bright, which make their materials half again as fast. */
export type TankTrait = 'frost' | 'green' | 'radiant';
export const TANK_TRAITS: Record<TankTrait, { name: string; text: string }> = {
  frost: { name: 'Frost-blue', text: 'A deep frost-blue, like old ice.' },
  green: { name: 'Sea-green', text: 'Washed sea-green, like the leads under Jupiter.' },
  radiant: { name: 'Radiant', text: 'Its lights burn bright white. It makes its materials half again as fast.' },
};
export interface TankCreature {
  id: number;
  species: TankSpecies;
  born: number;
  grown?: boolean;
  /** Legacy (before care): the play time it last made something. */
  lastMake: number;
  /** 0..1 towards grown (care, Nov 28, 2026; missing in older saves, worked out from born). */
  growth?: number;
  /** 0..1 towards its next make. */
  make?: number;
  /** 0..1 towards its next animal product. */
  prod?: number;
  trait?: TankTrait;
}
export interface ColdTank {
  creatures: TankCreature[];
  tray: Record<EuropaMat, number>;
  lastLay: Partial<Record<TankSpecies, number>>;
  nextId: number;
  /** Care (Nov 28, 2026): the play time it was last fed and last chilled, and the last tick. */
  fedAt?: number;
  chillAt?: number;
  lastTick?: number;
  /** 0..1 towards the next young, per kind. */
  layProg?: Partial<Record<TankSpecies, number>>;
  /** Animal products waiting in the tray (Nov 29, 2026). */
  trayP?: Partial<Record<ProductId, number>>;
}

// ---- Cold-tank care (Phase 2, Colin, Nov 28, 2026: care like Earth's) ----
/** How long a feed and a chill last (they run down evenly). */
export const FEED_LASTS = 25 * 60;
export const CHILL_LASTS = 40 * 60;
/** What feeding and chilling cost, from the hab's stores. */
export const FEED_COST: Partial<Record<EuropaMat, number>> = { frond: 1 };
export const CHILL_COST: Partial<Record<EuropaMat, number>> = { rime: 1 };
/** Below this a need counts as unmet. */
const NEED_LOW = 0.25;
const level = (at: number | undefined, lasts: number, now: number) => (at === undefined ? 1 : Math.max(0, 1 - (now - at) / lasts));
export const tankFed = (save: SaveData): number => level(save.europa?.coldTank?.fedAt, FEED_LASTS, save.playSeconds);
export const tankChill = (save: SaveData): number => level(save.europa?.coldTank?.chillAt, CHILL_LASTS, save.playSeconds);

/** Feed the tank (one frost frond from the hab's stores). Returns why not, or null. */
export function feedTank(save: SaveData): string | null {
  const t = coldTankOf(save);
  if (!t.creatures.length) return 'Nothing in the tank to feed.';
  if (!canAfford(save, FEED_COST)) return 'Feeding takes a frost frond from the hab’s stores.';
  pay(save, FEED_COST);
  t.fedAt = save.playSeconds;
  return null;
}
/** Chill the tank (one rime crystal into the chiller). Returns why not, or null. */
export function chillTank(save: SaveData): string | null {
  const t = coldTankOf(save);
  if (!canAfford(save, CHILL_COST)) return 'The chiller takes a rime crystal from the hab’s stores.';
  pay(save, CHILL_COST);
  t.chillAt = save.playSeconds;
  return null;
}

export interface TankNeeds {
  fed: boolean;
  cold: boolean;
  company: boolean;
  /** 0..3: how many are met. */
  met: number;
}
/** What a creature's needs are now: fed, cold enough, and another of its kind. */
export function needsOf(save: SaveData, c: TankCreature): TankNeeds {
  const t = save.europa?.coldTank;
  const fed = tankFed(save) > NEED_LOW;
  const cold = tankChill(save) > NEED_LOW;
  const company = !!t && t.creatures.some((o) => o.id !== c.id && o.species === c.species);
  return { fed, cold, company, met: (fed ? 1 : 0) + (cold ? 1 : 0) + (company ? 1 : 0) };
}
/** Content: at least two of the three needs met (it grows full speed, makes, and breeds). */
export const isContent = (save: SaveData, c: TankCreature): boolean => needsOf(save, c).met >= 2;
export interface YoungSpot {
  id: string;
  species: TankSpecies | WarmSpecies;
  x: number;
  y: number;
}
export const YOUNG_SPOTS: YoungSpot[] = [
  { id: 'moth-a', species: 'moth', x: 2350, y: ceilY(2350) + 70 },
  { id: 'moth-b', species: 'moth', x: 4800, y: ceilY(4800) + 70 },
  { id: 'horn-a', species: 'glasshorn', x: 1800, y: floorY(1800) - 16 },
  { id: 'horn-b', species: 'glasshorn', x: 4060, y: floorY(4060) - 16 },
  { id: 'krill-a', species: 'krill', x: 9900, y: 260 },
  { id: 'krill-b', species: 'krill', x: 12700, y: 300 },
  // Biome 4: young bellwings among the gallery's columns, past the first seal.
  { id: 'bell-a', species: 'bellwing', x: 16250, y: floorY(16250) - 140 },
  { id: 'bell-b', species: 'bellwing', x: 16750, y: ceilY(16750) + 120 },
  // The warm tank's (Nov 29, 2026): young vent snails by the plumes' chimneys, young hearth eels by the hearth.
  { id: 'snail-a', species: 'snail', x: 18500, y: floorY(18500) - 30 },
  { id: 'snail-b', species: 'snail', x: 19700, y: floorY(19700) - 30 },
  { id: 'eel-a', species: 'eel', x: HEARTH.x + 260, y: HEARTH.y - 90 },
  { id: 'eel-b', species: 'eel', x: HEARTH.x - 320, y: HEARTH.y - 120 },
];

export function coldTankOf(save: SaveData): ColdTank {
  const e = europaOf(save);
  if (!e.coldTank) e.coldTank = { creatures: [], tray: noMats(), lastLay: {}, nextId: 1 };
  e.coldTank.tray.shard ??= 0;
  return e.coldTank;
}
export const youngPresent = (save: SaveData, y: YoungSpot): boolean => {
  const t = save.europa?.taken[`young-${y.id}`];
  return t === undefined || save.playSeconds - t >= YOUNG_REGROW;
};

/** Catch a young creature in the specimen jar. Returns why not, or null. */
export function catchYoung(save: SaveData, y: YoungSpot): string | null {
  const e = europaOf(save);
  if (!youngPresent(save, y)) return 'It has gone.';
  if (isWarm(y.species)) {
    if (!e.built.includes('warmtank')) return 'It would die in the cold: it needs a warm tank (a glyph in the plume fields shows one).';
    if (e.jar) return `Your specimen jar already holds a young ${EUROPA_CREATURES[e.jar].name.toLowerCase()}: take it to the hab first.`;
    if (save.jar) return 'Your specimen jar holds a creature from Earth. Leave it in a tank at home first.';
    if (warmTankOf(save).creatures.length >= warmSize(save)) return `The warm tank is full (${warmSize(save)}).`;
    e.taken[`young-${y.id}`] = save.playSeconds;
    e.jar = y.species;
    return null;
  }
  if (!e.built.includes('tank')) return 'Nowhere cold enough to keep it yet: the kin’s glyphs may show a way.';
  if (e.jar) return `Your specimen jar already holds a young ${EUROPA_CREATURES[e.jar].name.toLowerCase()}: take it to the cold tank.`;
  if (save.jar) return 'Your specimen jar holds a creature from Earth: it would freeze. Leave it in a tank at home first.';
  if (coldTankOf(save).creatures.length >= tankSize(save)) return `The cold tank is full (${tankSize(save)}).`;
  e.taken[`young-${y.id}`] = save.playSeconds;
  e.jar = y.species;
  return null;
}

/** At the hab: the young in the jar goes into the cold tank. Returns its species, or null. */
export function releaseToTank(save: SaveData): TankSpecies | WarmSpecies | null {
  const e = europaOf(save);
  if (e.jar && isWarm(e.jar)) {
    const w = warmTankOf(save);
    if (!e.built.includes('warmtank') || w.creatures.length >= warmSize(save)) return null;
    const sp = e.jar;
    w.creatures.push({ id: w.nextId++, species: sp, born: save.playSeconds, growth: 0, make: 0 });
    w.fedAt ??= save.playSeconds;
    w.lastTick ??= save.playSeconds;
    e.jar = undefined;
    return sp;
  }
  if (!e.jar || !e.built.includes('tank')) return null;
  const t = coldTankOf(save);
  if (t.creatures.length >= tankSize(save)) return null;
  const sp = e.jar as TankSpecies;
  t.creatures.push({ id: t.nextId++, species: sp, born: save.playSeconds, lastMake: save.playSeconds, growth: 0, make: 0 });
  // A new tank starts fed and cold.
  t.fedAt ??= save.playSeconds;
  t.chillAt ??= save.playSeconds;
  t.lastTick ??= save.playSeconds;
  e.jar = undefined;
  return sp;
}

/**
 * Let a creature go back into the sea to free a place in its tank. Give an id to let that one go,
 * or a species to let go the youngest of that kind. Returns the creature, or null if none.
 */
export function letGoCold(save: SaveData, which: { id?: number; species?: TankSpecies }): TankCreature | null {
  const t = save.europa?.coldTank;
  if (!t) return null;
  let c: TankCreature | undefined;
  if (which.id !== undefined) c = t.creatures.find((q) => q.id === which.id);
  else if (which.species) {
    const kin = t.creatures.filter((q) => q.species === which.species);
    c = kin.sort((a, b) => growthOf(save, a) - growthOf(save, b))[0];
  }
  if (!c) return null;
  t.creatures = t.creatures.filter((q) => q !== c);
  return c;
}
/** The warm tank's: lets the youngest of a species go back to the vents. */
export function letGoWarm(save: SaveData, species: WarmSpecies): WarmCreature | null {
  const w = save.europa?.warmTank;
  if (!w) return null;
  const c = w.creatures.filter((q) => q.species === species).sort((a, b) => (a.grown ? 1 : a.growth) - (b.grown ? 1 : b.growth))[0];
  if (!c) return null;
  w.creatures = w.creatures.filter((q) => q !== c);
  return c;
}

export const isGrown =(_save: SaveData, c: TankCreature): boolean => !!c.grown;
/** 0..1 grown (older saves without growth work it out from when it was born). */
export const growthOf = (save: SaveData, c: TankCreature): number => (c.grown ? 1 : c.growth ?? Math.min(1, (save.playSeconds - c.born) / TANK_GROW));

/** A bred young's look, from its parents': their traits make one more likely, radiance stays rare. */
export function inheritTrait(a: TankCreature, b: TankCreature, rand: () => number = Math.random): TankTrait | undefined {
  const parents = [a.trait, b.trait];
  const radiant = 0.04 + (parents.includes('radiant') ? 0.1 : 0);
  const frost = 0.18 + parents.filter((x) => x === 'frost').length * 0.2;
  const green = 0.12 + parents.filter((x) => x === 'green').length * 0.2;
  const r = rand();
  if (r < radiant) return 'radiant';
  if (r < radiant + frost) return 'frost';
  if (r < radiant + frost + green) return 'green';
  return undefined;
}

/** Run the tank on the play clock, in steps (so time away on Earth is caught up fairly, with the feed
 * and the chill running down as it goes). Returns what grew up and what was born. */
export function tickColdTank(save: SaveData, rand: () => number = Math.random): { grew: TankSpecies[]; born: TankSpecies[] } {
  const out = { grew: [] as TankSpecies[], born: [] as TankSpecies[] };
  const t = save.europa?.coldTank;
  if (!t) return out;
  const end = save.playSeconds;
  // Older saves: start fed and cold, and carry on from now.
  t.fedAt ??= end;
  t.chillAt ??= end;
  t.layProg ??= {};
  for (const c of t.creatures) {
    if (c.growth === undefined) c.growth = c.grown ? 1 : Math.min(1, (end - c.born) / TANK_GROW);
    c.make ??= 0;
  }
  let at = t.lastTick ?? end;
  // At most 12 hours caught up at once.
  at = Math.max(at, end - 12 * 3600);
  const STEP = 30;
  const real = save.playSeconds;
  while (at < end) {
    const dt = Math.min(STEP, end - at);
    at += dt;
    save.playSeconds = at;
    for (const c of t.creatures) {
      const met = needsOf(save, c).met;
      if (!c.grown) {
        // Content young grow at full speed; a little uncared-for, half; neglected, a quarter.
        c.growth = Math.min(1, (c.growth ?? 0) + (dt / TANK_GROW) * (met >= 2 ? 1 : met === 1 ? 0.5 : 0.25));
        if (c.growth >= 1) {
          c.grown = true;
          out.grew.push(c.species);
        }
        continue;
      }
      // Grown and content: it makes its material (radiant ones half again as fast), up to the tray's limit.
      if (met < 2) continue;
      const m = TANK_MAKES[c.species];
      // Its product (frost scales, horn lenses, krill oil), slower, up to the tray's limit.
      const pid = TANK_PRODUCT[c.species];
      if (pid) {
        t.trayP ??= {};
        if ((t.trayP[pid] ?? 0) < TRAY_MAX) {
          c.prod = (c.prod ?? 0) + (dt / PRODUCT_EVERY) * (c.trait === 'radiant' ? 1.5 : 1);
          if (c.prod >= 1) {
            c.prod -= 1;
            t.trayP[pid] = (t.trayP[pid] ?? 0) + 1;
          }
        }
      }
      if (t.tray[m] >= TRAY_MAX) continue;
      c.make = (c.make ?? 0) + (dt / TANK_MAKE) * (c.trait === 'radiant' ? 1.5 : 1);
      if (c.make >= 1) {
        c.make -= 1;
        t.tray[m]++;
      }
    }
    // Two content grown of a kind breed, while there is room.
    for (const sp of TANK_SPECIES) {
      const pair = t.creatures.filter((c) => c.species === sp && c.grown && needsOf(save, c).met >= 2);
      if (pair.length < 2 || t.creatures.length >= tankSize(save)) continue;
      t.layProg[sp] = (t.layProg[sp] ?? 0) + dt / TANK_LAY;
      if (t.layProg[sp]! < 1) continue;
      t.layProg[sp] = 0;
      const [a, b] = pair;
      t.creatures.push({ id: t.nextId++, species: sp, born: at, lastMake: at, growth: 0, make: 0, trait: inheritTrait(a, b, rand) });
      t.lastLay[sp] = at;
      out.born.push(sp);
    }
  }
  save.playSeconds = real;
  t.lastTick = end;
  return out;
}

/** Take one of a material from the tank's tray into the hab's stores (tapped in the tank's view). */
export function takeTrayOne(save: SaveData, mat: EuropaMat): boolean {
  const t = save.europa?.coldTank;
  if (!t || t.tray[mat] < 1) return false;
  t.tray[mat]--;
  europaOf(save).stores[mat]++;
  return true;
}

/** Empty the tank's tray into the hab's stores. Returns how many. */
export function takeTray(save: SaveData): number {
  const t = save.europa?.coldTank;
  if (!t) return 0;
  let n = 0;
  for (const k of EUROPA_MATS) {
    europaOf(save).stores[k] += t.tray[k];
    n += t.tray[k];
    t.tray[k] = 0;
  }
  const pr = productsOf(save);
  for (const k of PRODUCTS) {
    const v = t.trayP?.[k] ?? 0;
    pr[k] += v;
    n += v;
    if (t.trayP) t.trayP[k] = 0;
  }
  return n;
}

// ---- The supply line from Earth (Colin, Nov 27 and 28, 2026) ----
//
// Earth keeps shipping what it makes, so the home base keeps its job once Kestrel has gone;
// Europa's materials pay to make the line carry more. A cargo pod shuttles on its own between
// the Petrel's platform and the hab (Kestrel never has to fly it): ordered at the hab's console
// from what the Earth base has in storage, it drops down the bore shaft a few minutes later.

export interface SupplyData {
  /** 1 to SUPPLY_LEVELS.length: how much the pod carries. */
  level: number;
  /** Late-game automation (Nov 30, 2026): at the biggest pod, an order sent again each time the pod lands. */
  standing?: Partial<Record<MaterialId, number>>;
  /** The pod on its way: what it carries and the play time it lands. Going home (phase 6), `home`
   * holds Europa's goods for Earth; coming out, `coils` are copper coils wound on Earth. */
  pod?: { items: Partial<Record<MaterialId, number>>; arriveAt: number; home?: HomeGoods; coils?: number };
  /** What earlier pods brought, waiting in the crate at the hab. */
  cargo: Partial<Record<MaterialId, number>>;
}
/** What the pod carries at each level (kg), and what the upgrade to it costs in Europa materials. */
export const SUPPLY_LEVELS: { kg: number; cost: Partial<Record<EuropaMat, number>> }[] = [
  { kg: 10, cost: {} },
  { kg: 20, cost: { rime: 3, frond: 3 } },
  { kg: 36, cost: { rime: 5, brine: 3, frond: 2 } },
];
/** Seconds of play time from sending for a pod to its landing at the hab. */
export const POD_FLIGHT = 4 * 60;

export function supplyOf(save: SaveData): SupplyData {
  const e = europaOf(save);
  if (!e.supply) e.supply = { level: 1, cargo: {} };
  return e.supply;
}
export const podCapacity = (save: SaveData): number => SUPPLY_LEVELS[Math.min(SUPPLY_LEVELS.length, Math.max(1, save.europa?.supply?.level ?? 1)) - 1].kg;
export const orderKg = (items: Partial<Record<MaterialId, number>>): number =>
  (Object.entries(items) as [MaterialId, number][]).reduce((a, [k, n]) => a + MATERIALS[k].kg * n, 0);

/** Upgrade the pod to carry more. Returns why not, or null. */
export function upgradeSupply(save: SaveData): string | null {
  const sp = supplyOf(save);
  if (sp.level >= SUPPLY_LEVELS.length) return 'The pod already carries all it can.';
  const cost = SUPPLY_LEVELS[sp.level].cost;
  if (!canAfford(save, cost)) return `Still needs ${missingText(save, cost)}.`;
  pay(save, cost);
  sp.level++;
  return null;
}

/** Send for a pod with these Earth materials, taken from the Earth base's storage. Returns why not, or null. */
export function sendPod(save: SaveData, items: Partial<Record<MaterialId, number>>, coils = 0): string | null {
  const sp = supplyOf(save);
  if (sp.pod) return 'A pod is already on its way.';
  const order = Object.fromEntries((Object.entries(items) as [MaterialId, number][]).filter(([k, n]) => MATERIAL_ORDER.includes(k) && n > 0).map(([k, n]) => [k, Math.floor(n)])) as Partial<Record<MaterialId, number>>;
  coils = Math.max(0, Math.floor(coils));
  if (!Object.keys(order).length && !coils) return 'Choose what the pod should bring.';
  if (orderKg(order) + coils * COIL_KG > podCapacity(save) + 1e-6) return `The pod carries ${podCapacity(save)} kg.`;
  if (coils > (save.europa?.home?.coils ?? 0)) return `The Petrel works on Earth has only ${save.europa?.home?.coils ?? 0} copper coils wound.`;
  for (const [k, n] of Object.entries(order) as [MaterialId, number][]) if ((save.stored[k] ?? 0) < n) return `The base on Earth has only ${save.stored[k] ?? 0} ${MATERIALS[k].plural.toLowerCase()} in storage.`;
  for (const [k, n] of Object.entries(order) as [MaterialId, number][]) save.stored[k] -= n;
  if (coils) homeOf(save).coils -= coils;
  sp.pod = { items: order, arriveAt: save.playSeconds + POD_FLIGHT, coils: coils || undefined };
  return null;
}

/** Land the pod if it is due. Returns what it brought, if it landed this tick. */
export function tickSupply(save: SaveData): Partial<Record<MaterialId, number>> | null {
  const sp = save.europa?.supply;
  if (!sp?.pod || save.playSeconds < sp.pod.arriveAt) return null;
  const items = sp.pod.items;
  for (const [k, n] of Object.entries(items) as [MaterialId, number][]) sp.cargo[k] = (sp.cargo[k] ?? 0) + n;
  const e = europaOf(save);
  // Phase 6: a pod going home lands Europa's goods in the Petrel works on Earth.
  if (sp.pod.home) {
    const h = homeOf(save);
    for (const [k, n] of Object.entries(sp.pod.home) as [HomeGood, number][]) h.goods[k] = (h.goods[k] ?? 0) + n;
  }
  // Coils from Earth: the core reads the works' drawings for what they're for.
  if (sp.pod.coils) {
    e.coils = (e.coils ?? 0) + sp.pod.coils;
    for (const id of ['warmext', 'coilworks'] as const) if (!e.learned.includes(id)) e.learned.push(id);
  }
  const wasHome = !!sp.pod.home;
  sp.pod = undefined;
  // Late-game automation: a standing order goes out again as soon as the pod is back (if Earth has it).
  if (!wasHome && sp.standing && sp.level >= SUPPLY_LEVELS.length && Object.keys(sp.standing).length) sendPod(save, sp.standing);
  return items;
}

/** Whether standing orders are open: the pod is at its biggest. */
export const canStand = (save: SaveData): boolean => (save.europa?.supply?.level ?? 1) >= SUPPLY_LEVELS.length;

/**
 * Late-game automation (Colin, Nov 30, 2026): with the tank extension built, the hab keeps the cold
 * tank fed and chilled from its own stores when either runs low. Returns what it did.
 */
export function autoTendTank(save: SaveData): { fed: boolean; chilled: boolean } {
  const t = save.europa?.coldTank;
  const out = { fed: false, chilled: false };
  if (!t || !save.europa?.built.includes('bigtank')) return out;
  if (t.creatures.length && tankFed(save) < 0.3 && canAfford(save, FEED_COST)) out.fed = feedTank(save) === null;
  if (tankChill(save) < 0.3 && canAfford(save, CHILL_COST)) out.chilled = chillTank(save) === null;
  return out;
}

/** Vent ore Kestrel can use at the vents: in the dive bag, and in the crate the pods filled. */
export const oreAtHand = (save: SaveData): number => (save.bag?.ore ?? 0) + (save.europa?.supply?.cargo.ore ?? 0);

// ---- Biome 3: the Choir's kin (Colin, Nov 27, 2026: a call-and-answer song, and they need help) ----

export interface KinData {
  /** Sung with them at the hearth (the call and answer). */
  met: boolean;
  /** Vents rekindled, by id. */
  vents: string[];
  /** Kindling cores made at the hab and not yet used. */
  cores: number;
}
/** A kindling core: made at the hab's console (in the Brine still) once the kin have shown how. */
/** Pacing (Nov 28, 2026): was rime 4, brine 3, frond 2, which left a 6-minute wait for the three. */
export const CORE_COST: Partial<Record<EuropaMat, number>> = { rime: 3, brine: 2, frond: 2 };
/** The two far vents need more heat than Europa holds: vent ore from Earth's trench (in the dive bag, or brought by the supply line). */
export const EARTH_ORE_PER_VENT = 4;
/** Vents that only need a core (the nearest); the rest also take Earth's vent ore. */
export const CORE_ONLY_VENTS = ['v1'];

export function kinOf(save: SaveData): KinData {
  const e = europaOf(save);
  if (!e.kin) e.kin = { met: false, vents: [], cores: 0 };
  return e.kin;
}
export const kinRestored = (save: SaveData): boolean => (save.europa?.kin?.vents.length ?? 0) >= DEAD_VENTS.length;
/** 0..1: how bright the kin are (dim and flickering at first, whole when every vent burns). */
export const kinLight = (save: SaveData): number => 0.25 + 0.75 * ((save.europa?.kin?.vents.length ?? 0) / DEAD_VENTS.length);

/** After the song at the hearth. */
export function meetKin(save: SaveData): boolean {
  const k = kinOf(save);
  if (k.met) return false;
  k.met = true;
  const e = europaOf(save);
  if (!e.scans.includes('eu_kin')) e.scans.push('eu_kin');
  return true;
}

/** Make a kindling core at the hab (it needs the Brine still, and the kin's song). */
export function makeCore(save: SaveData): string | null {
  const k = kinOf(save);
  if (!k.met) return 'Only the Choir’s kin know how.';
  if (!europaOf(save).built.includes('still')) return 'The cores are distilled in the Brine still: build it first.';
  if (!canAfford(save, CORE_COST)) return `Still needs ${missingText(save, CORE_COST)}.`;
  pay(save, CORE_COST);
  k.cores++;
  return null;
}

/** What a cold vent still needs, in words, or null if it can be rekindled now. */
export function ventNeeds(save: SaveData, id: string): string | null {
  const k = kinOf(save);
  if (k.vents.includes(id)) return 'already burning';
  if (!k.met) return 'the kin’s song first';
  if (k.cores < 1) return 'a kindling core (made at the hab)';
  if (!CORE_ONLY_VENTS.includes(id) && oreAtHand(save) < EARTH_ORE_PER_VENT) return `${EARTH_ORE_PER_VENT} vent ore from Earth’s trench (send for it on the supply line at the hab, or carry it in your dive bag)`;
  return null;
}

/** Rekindle a cold vent. Returns true if it caught. */
export function rekindle(save: SaveData, id: string): boolean {
  if (ventNeeds(save, id)) return false;
  const k = kinOf(save);
  k.cores--;
  if (!CORE_ONLY_VENTS.includes(id)) {
    // The crate's ore first (it is what the supply line is for), then the dive bag's.
    const cargo = save.europa?.supply?.cargo;
    const fromCrate = Math.min(cargo?.ore ?? 0, EARTH_ORE_PER_VENT);
    if (cargo && fromCrate) cargo.ore = (cargo.ore ?? 0) - fromCrate;
    save.bag.ore -= EARTH_ORE_PER_VENT - fromCrate;
  }
  k.vents.push(id);
  return true;
}

/** The kin's gift once restored: a Choir gate between the hab and the hearth. */
export const KIN_GATES = { hab: { x: LANDER.x + 260, y: ceilY(LANDER.x + 260) + 220 }, deep: { x: HEARTH.x - 260, y: HEARTH.y - 60 } };

export function freshEuropa(): EuropaData {
  return { visited: false, here: false, stores: noMats(), taken: {}, scans: [], learned: [], built: [], trips: 0 };
}

export function europaOf(save: SaveData): EuropaData {
  if (!save.europa) save.europa = freshEuropa();
  // Biome 4 added song shards (Nov 29, 2026): stores from before have none yet.
  save.europa.stores.shard ??= 0;
  return save.europa;
}

/** Can the Petrel fly to Europa now? (Whole, and not already there.) */
export function canLaunch(save: SaveData): boolean {
  return petrelComplete(save) && !save.europa?.here;
}

export function isPresent(save: SaveData, spot: EuropaSpot): boolean {
  const t = save.europa?.taken[spot.id];
  return t === undefined || save.playSeconds - t >= EUROPA_REGROW;
}

/** Take a material from a spot into Europa's store (the hab keeps it: no dive bag on Europa yet). */
/** Europa materials in the dive bag. */
export function europaBag(save: SaveData): Record<EuropaMat, number> {
  const e = europaOf(save);
  if (!e.bag) e.bag = noMats();
  e.bag.shard ??= 0;
  return e.bag;
}
/** Is there room in the dive bag for one more of this? */
export const euBagHasRoom = (save: SaveData, kind: EuropaMat): boolean => carriedKg(save) + EUROPA_MAT[kind].kg <= bagLimits(save).max + 1e-6;

/** Gather a spot into the dive bag (Colin, Nov 28, 2026: carried like on Earth, unloaded at the hab). */
export function takeSpot(save: SaveData, spot: EuropaSpot): boolean {
  const e = europaOf(save);
  if (!isPresent(save, spot) || !euBagHasRoom(save, spot.kind)) return false;
  e.taken[spot.id] = save.playSeconds;
  europaBag(save)[spot.kind]++;
  return true;
}

/** Move every Europa material from one place to another. Returns how many. */
function moveMats(from: Record<EuropaMat, number>, to: Record<EuropaMat, number>): number {
  let n = 0;
  for (const k of EUROPA_MATS) {
    to[k] += from[k];
    n += from[k];
    from[k] = 0;
  }
  return n;
}
/** KD-1 takes Europa's bag into its cradle, and later sets it down in the hab's stores. */
export const loadCargo = (save: SaveData): number => moveMats(europaBag(save), (europaOf(save).cargo ??= noMats()));
export const dropCargo = (save: SaveData): number => moveMats((europaOf(save).cargo ??= noMats()), europaOf(save).stores);

/** Unload the dive bag's Europa materials into the hab's stores. Returns how many. */
export const unloadEuropa = (save: SaveData): number => moveMats(europaBag(save), europaOf(save).stores);

/** What KD-1 should weld next on Europa: the base's frames first, then the fitting on order. */
export function europaWeld(save: SaveData): { rect: { x: number; y: number; w: number; h: number }; progress: number; buildTime: number } | null {
  const frame = save.europa?.base?.pieces.find((p) => p.progress !== undefined);
  const job = frame ?? save.europa?.welding;
  if (!job) return null;
  let rect;
  if (frame) rect = pieceRect(frame);
  else {
    const { id } = save.europa!.welding!;
    const spot = fittingSpot(save, id);
    const c = id === 'bell' ? BELL_AT
      : id === 'songcrystal' ? { x: SONG_CRYSTAL_X, y: ceilY(SONG_CRYSTAL_X) + 190 }
        : spot ? { x: spot.cx, y: spot.cy } : { x: LANDER.x + 150, y: ceilY(LANDER.x) + 100 };
    rect = { x: c.x - 50, y: c.y - 35, w: 100, h: 70 };
  }
  return {
    rect,
    get progress() { return job.progress ?? 1; },
    set progress(v: number) { job.progress = v; },
    buildTime: frame ? BASE_KINDS[frame.kind].seconds : EUROPA_MODULES[save.europa!.welding!.id].seconds,
  };
}

export function fuelCost(save: SaveData): Partial<Record<EuropaMat, number>> {
  return save.europa?.built.includes('still') ? FUEL_COST_STILL : FUEL_COST;
}

/** P13c/e: the one line before the first trip: the way home is fuelled from Europa's own brine and rime, gathered there. */
export function fuelNote(save: SaveData): string {
  const parts = (Object.entries(fuelCost(save)) as [EuropaMat, number][]).map(([k, n]) => `${n} ${(n > 1 ? EUROPA_MAT[k].plural : EUROPA_MAT[k].name).toLowerCase()}`);
  return `The trip home needs ${parts.join(' and ')}, gathered on Europa.`;
}

export function canAfford(save: SaveData, cost: Partial<Record<EuropaMat, number>>): boolean {
  const s = save.europa?.stores;
  return !!s && (Object.entries(cost) as [EuropaMat, number][]).every(([k, n]) => s[k] >= n);
}

export function missingText(save: SaveData, cost: Partial<Record<EuropaMat, number>>): string {
  const s = europaOf(save).stores;
  return (Object.entries(cost) as [EuropaMat, number][])
    .filter(([k, n]) => s[k] < n)
    .map(([k, n]) => `${n - s[k]} ${(n - s[k] > 1 ? EUROPA_MAT[k].plural : EUROPA_MAT[k].name).toLowerCase()}`)
    .join(', ');
}

function pay(save: SaveData, cost: Partial<Record<EuropaMat, number>>): void {
  const s = europaOf(save).stores;
  for (const [k, n] of Object.entries(cost) as [EuropaMat, number][]) s[k] -= n;
}

/** Read a glyph: learn its piece. */
export function readGlyph(save: SaveData, g: Glyph): boolean {
  const e = europaOf(save);
  if (e.scans.includes(`glyph_${g.id}`)) return false;
  e.scans.push(`glyph_${g.id}`);
  if (g.module && !e.learned.includes(g.module)) e.learned.push(g.module);
  learnFromGlyph(save, g);
  return true;
}

/** Start welding a learned piece onto the lander (KD-1 does the welding). */
export function startModule(save: SaveData, id: EuropaModuleId): string | null {
  const e = europaOf(save);
  if (!e.learned.includes(id)) return 'Not learned yet: find its glyph in the ice.';
  if (e.built.includes(id)) return 'Already built.';
  if (e.welding) return `KD-1 is still welding the ${EUROPA_MODULES[e.welding.id].name.toLowerCase()}.`;
  const def = EUROPA_MODULES[id];
  if (def.needs && !def.needs.every((n) => e.built.includes(n))) return 'Needs other pieces built first.';
  // The base (Nov 28, 2026): fittings go inside a room.
  const rk = roomKindFor(id);
  if (rk && !roomFor(save, id)) return `Build a ${BASE_KINDS[rk].name.toLowerCase()} on the base first: it goes inside one.`;
  if (!canAfford(save, def.cost)) return `Still needs ${missingText(save, def.cost)}.`;
  if (def.products && !hasProducts(save, def.products)) return `It takes ${productsText(def.products)}: the creatures in your tanks make them.`;
  if (def.coils && (e.coils ?? 0) < def.coils) return `It needs ${def.coils} copper coils, wound in the Petrel works on Earth: the pod brings them (${e.coils ?? 0} at the hab).`;
  if (!hasParts(save, def.parts)) {
    const short = (Object.entries(def.parts!) as [EuropaPart, number][]).filter(([k, n]) => (e.parts?.[k] ?? 0) < n).map(([k, n]) => `${n - (e.parts?.[k] ?? 0)} more ${EUROPA_PART[k].plural.toLowerCase()}`);
    return `Still needs ${short.join(', ')}.`;
  }
  pay(save, def.cost);
  if (def.parts) for (const [k, n] of Object.entries(def.parts) as [EuropaPart, number][]) partsOf(save)[k] -= n;
  if (def.coils) e.coils = (e.coils ?? 0) - def.coils;
  if (def.products) for (const [k, n] of Object.entries(def.products) as [ProductId, number][]) productsOf(save)[k] -= n;
  e.welding = { id, progress: 0 };
  return null;
}

/** Run the welding forward (the game passes 0: KD-1 has done the work, see europaWeld). Returns the piece finished, if any. */
export function tickEuropa(save: SaveData, dt: number): EuropaModuleId | null {
  const w = save.europa?.welding;
  if (!w) return null;
  w.progress = Math.min(1, w.progress + dt / EUROPA_MODULES[w.id].seconds);
  if (w.progress < 1) return null;
  const e = europaOf(save);
  e.built.push(w.id);
  e.welding = undefined;
  learnRooms(save);
  return w.id;
}

// ---- The floe ray ----

export function rayOf(save: SaveData): RayData {
  const e = europaOf(save);
  if (!e.ray) e.ray = { trust: 0, x: RAY_HOME.x, y: RAY_HOME.y, riding: false, learned: [], gear: [] };
  return e.ray;
}
export const rayTrusts = (save: SaveData): boolean => (save.europa?.ray?.trust ?? 0) >= RAY_TRUST;
export const hasRayGear = (save: SaveData, id: RayGearId): boolean => !!save.europa?.ray?.gear.includes(id);

/** Offer the wild ray a frost frond. Returns what happened, for a message. */
export function offerFrond(save: SaveData): 'no-frond' | 'trusting' | 'trusts' | 'already' {
  const e = europaOf(save);
  const r = rayOf(save);
  if (r.trust >= RAY_TRUST) return 'already';
  // From the dive bag first: that is what he is holding out.
  const from = europaBag(save).frond > 0 ? europaBag(save) : e.stores;
  if (from.frond < 1) return 'no-frond';
  from.frond--;
  r.trust++;
  if (r.trust < RAY_TRUST) return 'trusting';
  // Trusting Kestrel at last: Linnea thinks of a saddle.
  if (!r.learned.includes('saddle')) r.learned.push('saddle');
  if (!e.scans.includes('floeray')) e.scans.push('floeray');
  return 'trusts';
}

/** Grow a learned piece of ray gear in the hab's brine vat. */
export function startGear(save: SaveData, id: RayGearId): string | null {
  const r = rayOf(save);
  if (!r.learned.includes(id)) return 'Not learned yet.';
  if (r.gear.includes(id)) return 'Already fitted.';
  if (r.growing) return `The vat is still growing the ${RAY_GEAR[r.growing.id].name.toLowerCase()}.`;
  const def = RAY_GEAR[id];
  if (!canAfford(save, def.cost)) return `Still needs ${missingText(save, def.cost)}.`;
  if (def.products && !hasProducts(save, def.products)) return `It is grown from ${productsText(def.products)}: the creatures in your tanks make them.`;
  if (def.cores && (save.europa?.kin?.cores ?? 0) < def.cores) return `It needs ${def.cores} kindling core${def.cores > 1 ? 's' : ''} (hearth eels make them in the warm tank; the Brine still distils them too).`;
  pay(save, def.cost);
  const pr = productsOf(save);
  for (const [k, n] of Object.entries(def.products ?? {}) as [ProductId, number][]) pr[k] -= n;
  if (def.cores) kinOf(save).cores -= def.cores;
  r.growing = { id, progress: 0 };
  return null;
}

/** Run the vat forward; returns the gear grown (and fitted) this tick, if any. */
export function tickRayGear(save: SaveData, dt: number): RayGearId | null {
  const g = save.europa?.ray?.growing;
  if (!g) return null;
  g.progress = Math.min(1, g.progress + dt / RAY_GEAR[g.id].seconds);
  if (g.progress < 1) return null;
  const r = rayOf(save);
  r.gear.push(g.id);
  r.growing = undefined;
  return g.id;
}

/** Can the ray take Kestrel through the passage under the wall? */
export const canCrossPassage = (save: SaveData): boolean => !!save.europa?.ray?.riding && hasRayGear(save, 'bladder');
/** The passage's current (world units a second, pushing west) for whoever isn't allowed through. */
export const PASSAGE_CURRENT = 420;
export const passageSpan = PASSAGE;

/** Break thin ice with the crest: the skylight, or a thin floe. Returns true if something broke. */
export function breakIce(save: SaveData, what: 'skylight' | string): boolean {
  const e = europaOf(save);
  if (!hasRayGear(save, 'crest')) return false;
  if (what === 'skylight') {
    if (e.skylight) return false;
    e.skylight = true;
    return true;
  }
  e.brokenFloes ??= [];
  if (e.brokenFloes.includes(what)) return false;
  e.brokenFloes.push(what);
  return true;
}

/** Read a glyph that teaches ray gear (the ray must trust Kestrel first: it is gear for *his* ray). */
export function learnFromGlyph(save: SaveData, g: Glyph): void {
  if (g.gear) {
    const r = rayOf(save);
    if (!r.learned.includes(g.gear)) r.learned.push(g.gear);
  }
}

/** Fuel the Petrel and fly home. Returns why not, or null on success. */
export function flyHome(save: SaveData): string | null {
  const cost = fuelCost(save);
  // What's in the bag goes into the hab first (it counts toward the fuel, and stays on Europa).
  unloadEuropa(save);
  dropCargo(save);
  if (!canAfford(save, cost)) return `The return tanks still need ${missingText(save, cost)}.`;
  pay(save, cost);
  const e = europaOf(save);
  e.here = false;
  if (e.ray) e.ray.riding = false;
  e.trips++;
  return null;
}

/** Arrive on Europa (the first time or again). */
export function arrive(save: SaveData): boolean {
  const e = europaOf(save);
  const first = !e.visited;
  e.visited = true;
  e.here = true;
  if (!e.scans.includes('eu_ice')) e.scans.push('eu_ice');
  return first;
}

/** Linnea's lines on Europa (her jar sits in the hab's window). */
export function linneaEuropa(save: SaveData): string[] {
  const e = europaOf(save);
  const r = e.ray;
  // Phase 7: the ending, once it has begun, comes first of all.
  const f = e.finale;
  if (f?.answered) return ['Two worlds singing. Can you hear them, Kestrel?', 'I think I’ll stay by the porthole a while and listen.'];
  if (f?.sent) return ['The song’s on its way! It’s a long fall to Earth.', 'Let’s fly home and go down to the Choir. I want to hear it answer.'];
  if (e.built.includes('songcrystal')) return ['The song crystal is ready. It hums all night.', 'Take it to the great plume on your ray, in its heat plating.'];
  if (f?.asked) return ['The kin want us to carry their song home!', 'The core has drawn a crystal for it. It takes something from every creature we keep, and Earth’s copper coils too.'];
  if (e.scans.includes('glyph_plumes')) return ['So the Choir rode a plume all the way to Earth…', 'Go and tell the kin you read it. I think they have something to ask.'];
  // The kin, once found, come first.
  const k = e.kin;
  if (k?.met) {
    const lit = k.vents.length;
    if (lit >= DEAD_VENTS.length) return ['They’re singing so brightly now! I can feel it in the hab.', 'And they left a ring of light by the hab: a way down to them, any time.'];
    if (!e.built.includes('still')) return ['The kin need kindling cores, and the still makes them.', 'Build the Brine still on the hab first.'];
    if (lit === 0) return ['The nearest cold vent needs one kindling core.', 'Make one at the console, then carry it down to them.'];
    return [`${lit} of ${DEAD_VENTS.length} vents burning! The kin are brighter already.`, 'The far ones want Earth’s vent ore too. Send for some on the supply line, or carry it in your dive bag.'];
  }
  if (e.scans.includes('eu_deep')) return ['You found warm water down there? And lights, like the Choir?', 'Go and sing to them. I think they’re waiting.'];
  // The floe ray comes first once she has seen it.
  if (!r || r.trust === 0) {
    if (e.scans.includes('glyph_still') || e.stores.frond > 0)
      return ['There’s a big ray gliding out there, by the first pool. It keeps looking at the hab.', 'I think it smells the frost fronds. Maybe offer it one?'];
  } else if (r.trust < RAY_TRUST) return ['It came closer this time! Rays are shy.', `A few more fronds and it might let you ride (${r.trust} of ${RAY_TRUST}).`];
  else if (!r.gear.includes('saddle')) return ['It trusts you! But holding onto a fin all day…', 'Weave a saddle from the fronds in the vat: then you could gather without hopping off.'];
  else if (!r.learned.includes('bladder')) return ['That current under the big wall is far too strong to swim.', 'Ride over and look at the wall’s foot. The glyphs might know a way.'];
  else if (!r.gear.includes('bladder')) return ['An air bladder for you, on the ray’s back! Grow it in the vat.', 'Then the ray can take you right through the passage.'];
  else if (!e.scans.includes('eu_floes')) return ['The singing is louder past the wall, isn’t it?', 'Hold on tight in the passage.'];
  else if (!r.learned.includes('crest') || !r.learned.includes('gland')) return ['You saw Jupiter! I wish I could see it.', 'There were glyphs out there on the seabed, under the floes.'];
  if (!e.scans.includes('glyph_still') && !e.scans.includes('glyph_bell'))
    return ['It’s so cold. My gills are tingling!', 'The ice by the salty pools is glowing a little. Is that writing?'];
  if (e.learned.length && !e.built.length) return ['The Petrel’s heart drew a picture from the glyph!', 'If we gather enough, the drone could build it onto the hab.'];
  if (!e.scans.includes('glyph_bell')) return ['Do you hear it too? Far to the east, behind the ice.', 'There might be more glyphs where the ice hangs low.'];
  if (!canAfford(save, fuelCost(save))) return ['When you want to go home, the tanks need brine and rime.', 'Don’t worry, it all grows back near here.'];
  if (e.scans.includes('eu_floes')) return ['The singing comes from even farther away now, past the floes.', 'Wherever it is, it’s deep and dark. Your ray will want a light.'];
  return ['The singing is coming from beyond that big wall of ice.', 'Maybe the big ray could take us there?'];
}


// ---- The Europa base (Colin, Nov 28, 2026) ----
//
// Colin: "We need indoor and outdoor base pieces to contain these images. They can't just hang
// outside connected with a brass strut. I want a base like we have on Earth." His choices: a grid
// build mode like Earth's; walkable interiors (next session); the ray pen in a moon-pool room; and
// prompts for him to paint the hulls and rooms.
//
// The grid hangs under the ice either side of the hab: 21 columns of 112 from x 284, three rows from
// y 340 (below the ice everywhere along it). The hab takes columns 4-6 of the top two rows. A piece
// must join the hab or another piece; KD-1 welds one at a time. The workshops, growing rooms, cold
// tank and ray pen are fittings that go inside rooms: a room must be built before its fittings.
export type BaseKind = 'corridor' | 'workshop' | 'greenhouse' | 'tankroom' | 'moonpool';
export const BASE_CELL = 112;
export const BASE_COLS = 21;
export const BASE_ROWS = 3;
/** Columns 4-6 (the hab's) are centred on the hab's shaft. */
export const BASE_X0 = 284;
export const BASE_Y0 = 340;
/** The hab's own cells (columns 4-6, rows 0-1). */
export const HAB_CELLS = { c0: 4, c1: 6, r0: 0, r1: 1 };
export interface BasePiece {
  id: number;
  kind: BaseKind;
  gx: number;
  gy: number;
  /** 0..1 while KD-1 welds it; missing once built. */
  progress?: number;
}
export interface EuropaBase {
  pieces: BasePiece[];
  nextId: number;
}
export interface BaseKindDef {
  name: string;
  code: string;
  w: number;
  h: number;
  cost: Partial<Record<EuropaMat, number>>;
  seconds: number;
  job: string;
  /** The fittings it holds, and how many. */
  holds?: EuropaModuleId[];
  /** Learned once any of these is learned (corridors are known from the start). */
  learnedBy?: EuropaModuleId[];
}
export const BASE_KINDS: Record<BaseKind, BaseKindDef> = {
  corridor: { name: 'Corridor', code: 'EC', w: 1, h: 1, cost: { rime: 2, frond: 1 }, seconds: 15, job: 'A short pressurised tube of rime-glass and brass: it joins rooms to the hab.' },
  workshop: { name: 'Workshop', code: 'EW', w: 2, h: 1, cost: { rime: 6, brine: 3, frond: 3 }, seconds: 40, job: 'A warm room for the rime kiln, frond loom and brine press.', holds: ['kiln', 'loom', 'press'], learnedBy: ['kiln', 'loom', 'press'] },
  greenhouse: { name: 'Greenhouse', code: 'EG', w: 2, h: 1, cost: { rime: 6, brine: 2, frond: 5 }, seconds: 40, job: 'A glass-roofed room, lit by the hab, for the frond garden, rime crib and salt pan.', holds: ['garden', 'crib', 'pan'], learnedBy: ['garden', 'crib', 'pan'] },
  tankroom: { name: 'Tank room', code: 'ET', w: 1, h: 2, cost: { rime: 5, brine: 3, frond: 3 }, seconds: 40, job: 'A tall, cold room for the cold tank and its extension.', holds: ['tank', 'bigtank'], learnedBy: ['tank'] },
  moonpool: { name: 'Moon pool', code: 'EM', w: 2, h: 1, cost: { rime: 8, brine: 4, frond: 4 }, seconds: 50, job: 'A room with the ocean in its floor: the ray pen’s home, where the egg case hatches and the calf grows, and the pack ray comes and goes.', holds: ['pen', 'warmtank'], learnedBy: ['pen', 'warmtank'] },
};
export const BASE_ORDER: BaseKind[] = ['corridor', 'workshop', 'greenhouse', 'tankroom', 'moonpool'];

export function baseOf(save: SaveData): EuropaBase {
  const e = europaOf(save);
  if (!e.base) e.base = { pieces: [], nextId: 1 };
  return e.base;
}
export const baseKindLearned = (save: SaveData, k: BaseKind): boolean => {
  const d = BASE_KINDS[k];
  return !d.learnedBy || d.learnedBy.some((m) => save.europa?.learned.includes(m));
};
/** World position of a cell's top-left. */
export const cellXY = (gx: number, gy: number): { x: number; y: number } => ({ x: BASE_X0 + gx * BASE_CELL, y: BASE_Y0 + gy * BASE_CELL });
const cellsOf = (k: BaseKind, gx: number, gy: number): [number, number][] => {
  const d = BASE_KINDS[k];
  const out: [number, number][] = [];
  for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) out.push([gx + i, gy + j]);
  return out;
};
const isHabCell = (gx: number, gy: number) => gx >= HAB_CELLS.c0 && gx <= HAB_CELLS.c1 && gy >= HAB_CELLS.r0 && gy <= HAB_CELLS.r1;
/** Who holds a cell: 'hab', a piece, or nothing. */
export function cellOwner(save: SaveData, gx: number, gy: number): 'hab' | BasePiece | null {
  if (isHabCell(gx, gy)) return 'hab';
  for (const p of save.europa?.base?.pieces ?? []) if (cellsOf(p.kind, p.gx, p.gy).some(([x, y]) => x === gx && y === gy)) return p;
  return null;
}

/** Can this piece go here? Returns why not, or null. */
export function canPlace(save: SaveData, k: BaseKind, gx: number, gy: number): string | null {
  const cells = cellsOf(k, gx, gy);
  if (cells.some(([x, y]) => x < 0 || y < 0 || x >= BASE_COLS || y >= BASE_ROWS)) return 'It doesn’t fit there.';
  if (cells.some(([x, y]) => cellOwner(save, x, y))) return 'Something is already there.';
  // It must join the hab or another piece, side by side or above and below.
  const joins = cells.some(([x, y]) => ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => {
    const o = cellOwner(save, x + dx, y + dy);
    return o && !cells.some(([cx, cy]) => cx === x + dx && cy === y + dy);
  }));
  if (!joins) return 'It has to join the hab or another piece.';
  return null;
}

/** Place a piece for KD-1 to weld (its materials are taken now). Returns why not, or null. */
export function placeBase(save: SaveData, k: BaseKind, gx: number, gy: number): string | null {
  if (!baseKindLearned(save, k)) return 'Not learned yet.';
  const why = canPlace(save, k, gx, gy);
  if (why) return why;
  const cost = BASE_KINDS[k].cost;
  if (!canAfford(save, cost)) return `Still needs ${missingText(save, cost)}.`;
  pay(save, cost);
  const b = baseOf(save);
  b.pieces.push({ id: b.nextId++, kind: k, gx, gy, progress: 0 });
  return null;
}

/** The base's frames, one at a time (the game passes 0, as for tickEuropa). Returns a piece finished this tick. */
export function tickBase(save: SaveData, dt: number): BasePiece | null {
  const p = save.europa?.base?.pieces.find((q) => q.progress !== undefined);
  if (!p) return null;
  p.progress = Math.min(1, p.progress! + dt / BASE_KINDS[p.kind].seconds);
  if (p.progress < 1) return null;
  p.progress = undefined;
  return p;
}

/** The built room a fitting goes in (or would), if there is one with room for it. */
export function roomFor(save: SaveData, fit: EuropaModuleId): BasePiece | null {
  const kind = BASE_ORDER.find((k) => BASE_KINDS[k].holds?.includes(fit));
  if (!kind) return null;
  const rooms = (save.europa?.base?.pieces ?? []).filter((p) => p.kind === kind && p.progress === undefined);
  return rooms[0] ?? null;
}
/** Does this fitting need a room (and which)? */
export const roomKindFor = (fit: EuropaModuleId): BaseKind | null => BASE_ORDER.find((k) => BASE_KINDS[k].holds?.includes(fit)) ?? null;

/**
 * Saves from before the base (fittings built hanging outside): KD-1 moves them indoors, into rooms
 * built for them beside the hab, for free. Returns the kinds it built.
 */
export function moveFittingsIndoors(save: SaveData): BaseKind[] {
  const e = save.europa;
  if (!e) return [];
  const out: BaseKind[] = [];
  for (const k of BASE_ORDER) {
    const d = BASE_KINDS[k];
    if (!d.holds || !d.holds.some((f) => e.built.includes(f))) continue;
    if ((e.base?.pieces ?? []).some((p) => p.kind === k)) continue;
    // The nearest free spot that joins the base, working out from the hab.
    let done = false;
    for (let dist = 1; dist < BASE_COLS && !done; dist++)
      for (const side of [-1, 1])
        for (let gy = 0; gy < BASE_ROWS && !done; gy++) {
          const gx = side < 0 ? HAB_CELLS.c0 - dist - (d.w - 1) : HAB_CELLS.c1 + dist;
          if (canPlace(save, k, gx, gy)) continue;
          const b = baseOf(save);
          b.pieces.push({ id: b.nextId++, kind: k, gx, gy });
          out.push(k);
          done = true;
        }
  }
  return out;
}

/** A built (or welding) piece's hull, in world space (a little inside its cells). */
export function pieceRect(p: Pick<BasePiece, 'kind' | 'gx' | 'gy'>): { x: number; y: number; w: number; h: number } {
  const d = BASE_KINDS[p.kind];
  const { x, y } = cellXY(p.gx, p.gy);
  return { x: x + 6, y: y + 6, w: d.w * BASE_CELL - 12, h: d.h * BASE_CELL - 12 };
}
/** A piece's painted hull fills its cells edge to edge, so the collars of neighbours meet. */
export function hullRect(p: Pick<BasePiece, 'kind' | 'gx' | 'gy'>): { x: number; y: number; w: number; h: number } {
  const d = BASE_KINDS[p.kind];
  const { x, y } = cellXY(p.gx, p.gy);
  return { x, y, w: d.w * BASE_CELL, h: d.h * BASE_CELL };
}
/**
 * Where the see-through window is in each of Colin's hull paintings (Nov 28, 2026), as fractions
 * of the painting (x0, x1, y0, y1): printed by scripts/prep-europa-art.py, trimmed a hair inside
 * the brass frame.
 */
export const HULL_WINDOWS: Partial<Record<BaseKind, [number, number, number, number]>> = {
  workshop: [0.1, 0.9, 0.335, 0.66],
  greenhouse: [0.104, 0.896, 0.388, 0.622],
  moonpool: [0.117, 0.883, 0.329, 0.61],
  tankroom: [0.3, 0.682, 0.165, 0.838],
};
/** The window in a room's hull: the fittings show through it. */
export function windowRect(p: Pick<BasePiece, 'kind' | 'gx' | 'gy'>): { x: number; y: number; w: number; h: number } {
  const f = HULL_WINDOWS[p.kind];
  if (!f) {
    const r = pieceRect(p);
    return { x: r.x + 14, y: r.y + 16, w: r.w - 28, h: r.h - 34 };
  }
  const r = hullRect(p);
  return { x: r.x + r.w * f[0], y: r.y + r.h * f[2], w: r.w * (f[1] - f[0]), h: r.h * (f[3] - f[2]) };
}
/** Where a fitting sits inside its room's window (world space), or null without a room. */
export function fittingSpot(save: SaveData, fit: EuropaModuleId): { x: number; y: number; w: number; h: number; cx: number; cy: number } | null {
  const room = roomFor(save, fit);
  if (!room) return null;
  const win = windowRect(room);
  const holds = BASE_KINDS[room.kind].holds!;
  let r: { x: number; y: number; w: number; h: number };
  if (room.kind === 'tankroom') {
    // The tank fills the top of the tall window; the extension bolts on under it.
    const split = win.h * 0.62;
    r = fit === 'tank' ? { x: win.x, y: win.y, w: win.w, h: split } : { x: win.x, y: win.y + split, w: win.w, h: win.h - split };
  } else {
    const i = holds.indexOf(fit);
    const sw = win.w / holds.length;
    r = { x: win.x + i * sw, y: win.y, w: sw, h: win.h };
  }
  return { ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 };
}


// ---- Biome 4: the crystal caverns (Nov 29, 2026) ----
//
// Where the kin lead once they are whole: past the last floe, caves in the ice where their song
// echoes. Seals of singing ice close the way. The mouth opens to the kin's song (once restored);
// each seal after it opens to a tune shown on a glyph nearby, rung on four great crystals in the
// chamber, one per note (cold, deep, warm, kin), by swimming through them in order. A wrong note
// only starts the tune over. Song shards grow here, bellwings drift here (their young can go in
// the cold tank and make shards), a glyph draws the crystal resonator (the kin's gate to the hall),
// and the last chamber holds the kin's memory, which points the way on: the plume fields.
export const NOTE_NAMES = ['cold', 'deep', 'warm', 'kin'] as const;
/** The singing crystals, by the seal they open. Placed so the colours don't run in order. */
export const CRYSTALS: { seal: TuneSeal; note: number; x: number; y: number }[] = [
  { seal: 's1', note: 3, x: 14420, y: floorY(14420) - 150 },
  { seal: 's1', note: 0, x: 14700, y: ceilY(14700) + 170 },
  { seal: 's1', note: 2, x: 15020, y: floorY(15020) - 200 },
  { seal: 's1', note: 1, x: 15260, y: ceilY(15260) + 150 },
  { seal: 's2', note: 2, x: 15950, y: floorY(15950) - 170 },
  { seal: 's2', note: 0, x: 16300, y: ceilY(16300) + 180 },
  { seal: 's2', note: 3, x: 16620, y: floorY(16620) - 220 },
  { seal: 's2', note: 1, x: 16880, y: ceilY(16880) + 160 },
];
/** How close counts as swimming through a crystal. */
export const CRYSTAL_R = 70;
export type TuneSeal = 's1' | 's2';
export const TUNES: Record<TuneSeal, number[]> = { s1: [2, 0, 3, 1], s2: [1, 3, 0, 2, 3] };

export function cavernsOf(save: SaveData): { seals: SealId[]; memory?: boolean } {
  const e = europaOf(save);
  if (!e.caverns) e.caverns = { seals: [] };
  return e.caverns;
}
export const sealOpen = (save: SaveData, id: SealId): boolean => !!save.europa?.caverns?.seals.includes(id);

/** Sing the kin's song to the mouth's seal: it opens once the kin are whole. Returns why not, or null. */
export function singMouth(save: SaveData): string | null {
  if (sealOpen(save, 'mouth')) return 'It is already open.';
  if (!kinRestored(save)) return 'A wall of clear, ringing ice. Something behind it hums, too faint to answer. The kin might know it.';
  cavernsOf(save).seals.push('mouth');
  return null;
}

/**
 * One note rung on a seal's tune: returns how far along the tune is now (0 after a wrong note,
 * or the first note again if it was), and whether the tune is complete (the seal opens).
 */
export function ringNote(save: SaveData, seal: TuneSeal, progress: number, note: number): { progress: number; opened: boolean; wrong: boolean } {
  const tune = TUNES[seal];
  if (sealOpen(save, seal)) return { progress: 0, opened: false, wrong: false };
  if (tune[progress] === note) {
    const next = progress + 1;
    if (next < tune.length) return { progress: next, opened: false, wrong: false };
    cavernsOf(save).seals.push(seal);
    return { progress: 0, opened: true, wrong: false };
  }
  return { progress: tune[0] === note ? 1 : 0, opened: false, wrong: true };
}

/** Hearing the kin's memory in the last chamber. */
export function hearMemory(save: SaveData): boolean {
  const c = cavernsOf(save);
  if (c.memory) return false;
  c.memory = true;
  return true;
}

/** Biome 5: the plume fields. The crack in the Memory chamber's wall opens with the memory. */
export function openCrack(save: SaveData): boolean {
  const c = cavernsOf(save);
  if (!c.memory || c.seals.includes('crack')) return false;
  c.seals.push('crack');
  return true;
}
/** Where the landing beacon floats: in the third plume's crater, at the surface. */
export const BEACON_AT = { x: PLUMES[2].x - 40, y: 30 };
/** The Petrel's hop between the hab and the beacon: a little fuel each way. */
export const HOP_COST: Partial<Record<EuropaMat, number>> = { brine: 1 };
/** Hop with the Petrel (from the hab to the beacon, or back). Returns why not, or null. */
export function hopPetrel(save: SaveData): string | null {
  if (!europaOf(save).built.includes('beacon')) return 'Build the landing beacon first (its glyph is in the plume fields).';
  if (!canAfford(save, HOP_COST)) return `The hop needs ${missingText(save, HOP_COST)} for fuel.`;
  pay(save, HOP_COST);
  return null;
}

/** Where the crystal gate stands by the hab (built with the resonator), and where it lets out in the caverns. */
export const CRYSTAL_GATE = { hab: { x: 1700, y: floorY(1700) - 200 }, hall: { x: CAVE_AIR.x - 260, y: floorY(CAVE_AIR.x - 260) - 220 } };
export { SEALS };


// ---- The warm tank (Colin, Nov 29, 2026: animals, resources, gear, progression) ----
//
// The vents' creatures die in Europa's cold, so they need a tank of their own, kept warm with
// brine salt (the still burns it). Vent snails grow vent pearls; hearth eels cough up kindling
// cores. Both go into heat plating for the ray, the only way past the great plume. No breeding:
// catch more young (they come back) to keep more.
export type WarmSpecies = 'snail' | 'eel';
export const WARM_SPECIES: WarmSpecies[] = ['snail', 'eel'];
export const isWarm = (sp: string): sp is WarmSpecies => sp === 'snail' || sp === 'eel';
export const WARM_SIZE = 4;
/** With the extension (phase 6), the warm tank holds 8. */
export const warmSize = (save: SaveData): number => (save.europa?.built.includes('warmext') ? 8 : WARM_SIZE);
export const WARM_MAKE = 6 * 60;
/** How long a feed of brine keeps it warm, and what it costs. */
export const WARM_LASTS = 25 * 60;
export const WARM_FEED_COST: Partial<Record<EuropaMat, number>> = { brine: 1 };
export interface WarmCreature {
  id: number;
  species: WarmSpecies;
  born: number;
  growth: number;
  make: number;
  grown?: boolean;
}
export interface WarmTank {
  creatures: WarmCreature[];
  /** Pearls and cores waiting to be taken. */
  tray: { pearl: number; core: number };
  fedAt?: number;
  lastTick?: number;
  nextId: number;
}
export function warmTankOf(save: SaveData): WarmTank {
  const e = europaOf(save);
  if (!e.warmTank) e.warmTank = { creatures: [], tray: { pearl: 0, core: 0 }, nextId: 1 };
  return e.warmTank;
}
export const warmLevel = (save: SaveData): number => level(save.europa?.warmTank?.fedAt, WARM_LASTS, save.playSeconds);
/** Keep it warm (a brine salt into the burner). Returns why not, or null. */
export function feedWarmTank(save: SaveData): string | null {
  if (!save.europa?.built.includes('warmtank')) return 'No warm tank yet.';
  if (!canAfford(save, WARM_FEED_COST)) return 'The warm tank burns a brine salt from the hab’s stores.';
  pay(save, WARM_FEED_COST);
  warmTankOf(save).fedAt = save.playSeconds;
  return null;
}
/** Run the warm tank on the play clock: young grow (half speed when it runs cold), grown ones make. */
export function tickWarmTank(save: SaveData): { grew: WarmSpecies[]; made: ('pearl' | 'core')[] } {
  const out = { grew: [] as WarmSpecies[], made: [] as ('pearl' | 'core')[] };
  const w = save.europa?.warmTank;
  if (!w) return out;
  const end = save.playSeconds;
  w.fedAt ??= end;
  let at = Math.max(w.lastTick ?? end, end - 12 * 3600);
  const real = save.playSeconds;
  while (at < end) {
    const dt = Math.min(30, end - at);
    at += dt;
    save.playSeconds = at;
    const warm = warmLevel(save) > NEED_LOW;
    for (const c of w.creatures) {
      if (!c.grown) {
        c.growth = Math.min(1, c.growth + (dt / TANK_GROW) * (warm ? 1 : 0.4));
        if (c.growth >= 1) {
          c.grown = true;
          out.grew.push(c.species);
        }
        continue;
      }
      if (!warm) continue;
      const k = c.species === 'snail' ? 'pearl' : 'core';
      if (w.tray[k] >= TRAY_MAX) continue;
      c.make += dt / WARM_MAKE;
      if (c.make >= 1) {
        c.make -= 1;
        w.tray[k]++;
        out.made.push(k);
      }
    }
  }
  save.playSeconds = real;
  w.lastTick = end;
  return out;
}
/** Take the warm tank's tray: pearls to the hab's products, cores to the kindling cores carried. */
export function takeWarmTray(save: SaveData): number {
  const w = save.europa?.warmTank;
  if (!w) return 0;
  const n = w.tray.pearl + w.tray.core;
  productsOf(save).pearl += w.tray.pearl;
  kinOf(save).cores += w.tray.core;
  w.tray = { pearl: 0, core: 0 };
  return n;
}


// ---- Phase 6: the supply line both ways (Nov 29, 2026) ----
//
// The roadmap: "pods carry Europa's materials home for new Earth recipes, and Earth's factory makes
// parts only Europa can use." The pod can go home loaded with Europa's goods (materials, parts and
// animal products); they land in the Petrel works on Earth, where two recipes use them with Earth's
// own materials: a frost-weave suit lining (more air) and a song-shard bag frame (a bigger dive
// bag), on both worlds. The works also winds copper coils from Earth's copper and brass, a part
// only Earth can make; the pod brings them out, and Europa builds two pieces with them: the warm
// tank extension and coil-heated workshops.
export type HomeGood = EuropaMat | EuropaPart | ProductId;
export type HomeGoods = Partial<Record<HomeGood, number>>;
export interface HomeData {
  /** Europa's goods in the Petrel works on Earth. */
  goods: HomeGoods;
  /** Earth recipes made with them. */
  made: HomeRecipeId[];
  /** Copper coils wound in the works, waiting for a pod. */
  coils: number;
}
export function homeOf(save: SaveData): HomeData {
  const e = europaOf(save);
  if (!e.home) e.home = { goods: {}, made: [], coils: 0 };
  return e.home;
}
/** How much a good weighs in the pod. */
export const COIL_KG = 1;
export function goodKg(k: HomeGood): number {
  if (k in EUROPA_KG) return EUROPA_KG[k as keyof typeof EUROPA_KG];
  if ((EUROPA_PARTS as string[]).includes(k)) return 1;
  return 0.5;
}
export const homeKg = (goods: HomeGoods): number => (Object.entries(goods) as [HomeGood, number][]).reduce((a, [k, n]) => a + goodKg(k) * n, 0);
export const goodName = (k: HomeGood, n: number): string => {
  const d = (EUROPA_MAT as Record<string, { name: string; plural: string }>)[k] ?? (EUROPA_PART as Record<string, { name: string; plural: string }>)[k] ?? PRODUCT[k as ProductId];
  return (n === 1 ? d.name : d.plural).toLowerCase();
};
/** How many of a good the hab has to send. */
export function goodAtHab(save: SaveData, k: HomeGood): number {
  const e = save.europa;
  if (!e) return 0;
  if (k in e.stores) return e.stores[k as EuropaMat];
  if ((EUROPA_PARTS as string[]).includes(k)) return e.parts?.[k as EuropaPart] ?? 0;
  return e.products?.[k as ProductId] ?? 0;
}
function takeFromHab(save: SaveData, k: HomeGood, n: number): void {
  const e = europaOf(save);
  if (k in e.stores) e.stores[k as EuropaMat] -= n;
  else if ((EUROPA_PARTS as string[]).includes(k)) partsOf(save)[k as EuropaPart] -= n;
  else productsOf(save)[k as ProductId] -= n;
}

/** Send the pod home to Earth with Europa's goods. Returns why not, or null. */
export function sendHome(save: SaveData, goods: HomeGoods): string | null {
  const sp = supplyOf(save);
  if (sp.pod) return 'The pod is away: wait for it to come back.';
  const load = Object.fromEntries((Object.entries(goods) as [HomeGood, number][]).filter(([, n]) => n > 0).map(([k, n]) => [k, Math.floor(n)])) as HomeGoods;
  if (!Object.keys(load).length) return 'Choose what the pod should take home.';
  if (homeKg(load) > podCapacity(save) + 1e-6) return `The pod carries ${podCapacity(save)} kg.`;
  for (const [k, n] of Object.entries(load) as [HomeGood, number][]) if (goodAtHab(save, k) < n) return `The hab has only ${goodAtHab(save, k)} ${goodName(k, 2)}.`;
  for (const [k, n] of Object.entries(load) as [HomeGood, number][]) takeFromHab(save, k, n);
  sp.pod = { items: {}, arriveAt: save.playSeconds + POD_FLIGHT, home: load };
  return null;
}

export type HomeRecipeId = 'lining' | 'frame';
export const HOME_RECIPES: Record<HomeRecipeId, { name: string; job: string; goods: HomeGoods; earth: Partial<Record<MaterialId, number>> }> = {
  lining: {
    name: 'Frost-weave suit lining',
    job: 'Frost weave from Europa’s loom, sealed with a moth’s frost scales, sewn inside Kestrel’s suit: it holds air longer, on both worlds (+30 s of air).',
    goods: { weave: 4, scale: 2 },
    earth: { fibre: 3, resin: 2 },
  },
  frame: {
    name: 'Song-shard bag frame',
    job: 'Song shards set in a brass frame round the dive bag: they hum, and the load seems lighter. The bag carries 4 kg more, on both worlds.',
    goods: { shard: 6, salt: 2 },
    earth: { brass: 3, copper: 2 },
  },
};
/** The air the lining adds, and the bag the frame adds. */
export const LINING_AIR = 30;
export const FRAME_KG = 4;
export const hasHome = (save: SaveData, id: HomeRecipeId): boolean => !!save.europa?.home?.made.includes(id);

/** Make an Earth recipe in the Petrel works. Returns why not, or null. */
export function makeHome(save: SaveData, id: HomeRecipeId): string | null {
  const r = HOME_RECIPES[id];
  const h = homeOf(save);
  if (h.made.includes(id)) return 'Already made.';
  for (const [k, n] of Object.entries(r.goods) as [HomeGood, number][]) if ((h.goods[k] ?? 0) < n) return `It needs ${n} ${goodName(k, n)} from Europa (send them home by pod).`;
  for (const [k, n] of Object.entries(r.earth) as [MaterialId, number][]) if ((save.stored[k] ?? 0) < n) return `It needs ${n} ${MATERIALS[k].plural.toLowerCase()} in the base's storage.`;
  for (const [k, n] of Object.entries(r.goods) as [HomeGood, number][]) h.goods[k] = (h.goods[k] ?? 0) - n;
  for (const [k, n] of Object.entries(r.earth) as [MaterialId, number][]) save.stored[k] -= n;
  h.made.push(id);
  return null;
}

/** Wind a copper coil in the Petrel works (Earth's copper and brass). Returns why not, or null. */
export const COIL_COST: Partial<Record<MaterialId, number>> = { copper: 3, brass: 1 };
export function windCoil(save: SaveData): string | null {
  for (const [k, n] of Object.entries(COIL_COST) as [MaterialId, number][]) if ((save.stored[k] ?? 0) < n) return `A coil takes ${n} ${MATERIALS[k].plural.toLowerCase()} from the base's storage.`;
  for (const [k, n] of Object.entries(COIL_COST) as [MaterialId, number][]) save.stored[k] -= n;
  homeOf(save).coils++;
  return null;
}


// ---- Phase 7: Europa's ending (Colin, Nov 29, 2026) ----
//
// Colin's choices: "carry the song home" (the kin's song to the Choir on Earth, which answers), a big
// build as the finale's challenge, credits and then free play, with Linnea, KD-1, the floe ray and
// the Choir on Earth all in it.
//  1. With the oldest glyph read, the kin at the hearth ask Kestrel to carry their song home.
//  2. The core draws the song crystal; KD-1 welds it at the hab from every animal's product, the
//     workshops' parts and Earth's copper coils.
//  3. The floe ray, in its heat plating, carries Kestrel and the crystal into the great plume, which
//     throws the song out into space toward Earth, the way the Choir left.
//  4. On Earth, in its chamber, the Choir answers. Linnea has the last word; the credits roll; play
//     carries on, the two worlds singing to each other.
/** Where the finished song crystal hangs: just past the base grid's east end. */
export const SONG_CRYSTAL_X = BASE_X0 + BASE_COLS * BASE_CELL + 140;
export interface FinaleData {
  asked?: boolean;
  sent?: boolean;
  answered?: boolean;
}
export function finaleOf(save: SaveData): FinaleData {
  const e = europaOf(save);
  if (!e.finale) e.finale = {};
  return e.finale;
}
/** Can the kin ask yet? (The oldest glyph read, and not asked already.) */
export const kinCanAsk = (save: SaveData): boolean => !!save.europa?.scans.includes('glyph_plumes') && !save.europa?.finale?.asked;
/** The kin ask Kestrel to carry their song: the core draws the song crystal. */
export function kinAsk(save: SaveData): boolean {
  if (!kinCanAsk(save)) return false;
  const e = europaOf(save);
  finaleOf(save).asked = true;
  if (!e.learned.includes('songcrystal')) e.learned.push('songcrystal');
  return true;
}
/** Give the song to the great plume (riding the plated ray, with the crystal built). Returns why not, or null. */
export function sendSong(save: SaveData): string | null {
  const e = europaOf(save);
  const f = finaleOf(save);
  if (f.sent) return 'The song is already on its way.';
  if (!e.built.includes('songcrystal')) return 'The song crystal isn’t made yet.';
  if (!e.ray?.riding || !e.ray.gear.includes('plating')) return 'Only your ray, in its heat plating, can carry the crystal into the great plume.';
  f.sent = true;
  return null;
}
/** The Choir on Earth answers (in its chamber, once the song has gone). */
export function choirAnswers(save: SaveData): boolean {
  const f = save.europa?.finale;
  if (!f?.sent || f.answered) return false;
  f.answered = true;
  return true;
}
export const FINALE_TEXT = {
  ask: 'The kin gather round you at the hearth, brighter than you have ever seen them, and sing the oldest song again: the long fall, the warm blue world, the light they kept burning. Then something new. They have waited long enough for the Choir to answer. Would you carry their song to it? Set it in a crystal, they show you, and give it to the great plume, the way the Choir left. The plume will throw it out into the dark, all the way home.',
  built: 'KD-1 welds the last brass band round the song crystal and backs away, its torch ticking as it cools. Inside the crystal, very small, the kin’s rings of light turn and turn. Linnea presses her nose to her jar. “It’s singing,” she whispers. “I can hear it from here.”',
  sent: 'Your ray swims straight into the great plume, plates glowing, and the roar closes round you both. You hold the song crystal up into the column. The plume takes it, and it rises, faster and faster, up through the fissure and out into the black, a small bright note falling toward a small warm blue light. Far below, the kin flare and sing it on its way.',
};
