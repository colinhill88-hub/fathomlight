import { BaseLayout, berthOf, isDone, pieceCost, Placed } from './base';
import { BlueprintId, MATERIAL_ORDER, MaterialId, MATERIALS, SaveData, SubData, SubModule } from './state';
import { handOver, lacking, spendStock, type Recipe } from './stock';

/**
 * The submersible KS-1 (milestone 6): the rules, with no drawing. The actor
 * that drives and draws it is src/actors/sub.ts; the dock panel is
 * src/ui/dock.ts.
 *
 * The sub is built at a powered Moon pool dock in three stages (KS1_STAGES), the factory's
 * first big project. It carries its own air, so it is a mobile safe point:
 * aboard, the diver breathes from the sub's reserve, and after a blackout
 * the crew can bring the diver back to the sub instead of the dome. Hard
 * knocks against rock dent the hull; the dock repairs it with hull plating.
 * Any unlocked module can be fitted at the dock alongside the others.
 */

/**
 * KS-1 is what the factory is for before the Petrel (Colin, Dec 22, 2026: "the factory needs to matter before the
 * petrel... maybe the KS-1 is needed to reach the Choir"). The dock takes each section's parts out of base storage as
 * the creatures and the press fill it, and KD-1 welds the section on when Kestrel is home. Two stages make it sail; the
 * third takes it to the trench floor and carries the ring that sings to the Choir's door.
 */
export interface Ks1Stage {
  id: 'hull' | 'windows' | 'shell';
  name: string;
  /** What each section is called (plural). */
  part: string;
  parts: number;
  /** What one section takes. */
  recipe: Recipe;
  /** Where its parts come from: the creatures and the press. */
  how: string;
  /** What finishing it gives, in words. */
  reward: string;
}
export const KS1_STAGES: Ks1Stage[] = [
  {
    id: 'hull', name: 'Hull', part: 'hull sections', parts: 4, recipe: { plate: 4 },
    how: 'The Plate press makes plating from scrap and copper. Tinker crabs find scrap and dapple rays bring copper.',
    reward: 'The press can make lens glass now, for her windows.',
  },
  {
    id: 'windows', name: 'Windows and power', part: 'window rings', parts: 3, recipe: { glass: 1, copper: 3 },
    how: 'A press set to lens glass makes it from quartz and brass. Glowfins make quartz.',
    reward: 'She sails: her own air, and safe to 45 m.',
  },
  {
    id: 'shell', name: 'Deep shell', part: 'shell bands', parts: 3, recipe: { plate: 2, ore: 3 },
    how: 'Vent ore lies by the hot vents in the trench. Cinder snails make it at home.',
    reward: 'She is safe to 120 m, and her shell can sing.',
  },
];
/** Seconds KD-1 takes to weld on one section. Its parts are the slow half. */
export const SECTION_SECONDS = 14;
/** The stages that make her a boat rather than a frame. */
export const KS1_SAILS = 2;
/** Seconds of air in a full reserve (10 minutes). */
export const SUB_AIR = 600;
/** Hull plating per quarter of the hull repaired. */
export const REPAIR_PLATE_PER_QUARTER = 1;
/**
 * Dents: an impact into rock faster than this (world units per second,
 * along the hit) dents the hull; each unit faster takes DENT_PER_SPEED.
 * Cruising straight into a wall (about 330) costs ~15%; a full thruster
 * ram (about 600) ~40%. Brushing along rock is free.
 */
export const DENT_SPEED = 170;
export const DENT_PER_SPEED = 1 / 1100;

export interface ModuleDef {
  id: SubModule;
  name: string;
  /** Stencil code painted on the module. */
  code: string;
  job: string;
  cost: Partial<Record<MaterialId, number>>;
  /** After milestone 12: a blueprint the Lab must decode before the dock offers it. */
  blueprint?: BlueprintId;
}

export const MODULES: Record<SubModule, ModuleDef> = {
  cargo: {
    id: 'cargo',
    name: 'Cargo bay',
    code: 'CB-S',
    job: 'A belly hold. Aboard, you can carry 40 kg more, with no slowdown until 51 kg. What you cannot carry when you climb out stays in the hold; the dock unloads it into storage.',
    cost: { plate: 3, scrap: 2, fibre: 1 },
  },
  lights: {
    id: 'lights',
    name: 'Floodlights',
    code: 'FL-S',
    job: 'Twin bow floodlights, far brighter and wider than the running lamp. Lamp button switches them.',
    cost: { plate: 2, quartz: 2, copper: 1 },
  },
  grabber: {
    id: 'grabber',
    name: 'Grabber arm',
    code: 'GA-S',
    job: 'A folding claw under the bow. Drive slowly past loose materials and it gathers them by itself. Hold Collect next to a young creature to take it without climbing out.',
    cost: { plate: 3, copper: 2, scrap: 1 },
  },
  // ---- After milestone 12 ----
  booster: {
    id: 'booster',
    name: 'Afterburner',
    code: 'AB-S',
    job: 'A second burner under the stern. Boost is half again as fast and burns three times as long.',
    cost: { plate: 3, brass: 3, copper: 2 },
    blueprint: 'booster',
  },
  ballast: {
    id: 'ballast',
    name: 'Ballast pod',
    code: 'BP-S',
    job: 'Trim tanks under the keel. Currents and upwellings move KS-1 a fifth as much.',
    cost: { plate: 3, scrap: 3, brass: 1 },
    blueprint: 'ballast',
  },
  tractor: {
    id: 'tractor',
    name: 'Tractor beam',
    code: 'TB-S',
    job: 'A lime beam from the chin. Drive slowly past loose materials and it draws them into KS-1 by itself, one at a time.',
    cost: { quartz: 3, moss: 2, plate: 2, copper: 2 },
    blueprint: 'tractor',
  },
  sdome: {
    id: 'sdome',
    name: 'Sonar dome',
    code: 'SD-S',
    job: 'A dome on the back that pings every few seconds. Materials within about 25 m show as marks, through rock, while you drive.',
    cost: { brass: 3, quartz: 2, plate: 2 },
    blueprint: 'sdome',
  },
  habitat: {
    id: 'habitat',
    name: 'Habitat pod',
    code: 'HP-S',
    job: "A pressurised pod with air scrubbers. Aboard, your own air refills, and the sub's reserve falls a quarter as fast.",
    cost: { plate: 4, quartz: 3, fibre: 3, resin: 2 },
    blueprint: 'habitat',
  },
  drill: {
    id: 'drill',
    name: 'Drill nose',
    code: 'DN-S',
    job: 'A cutting nose that bores soft rock and hard mineral lodes. Bow over a lode (or at the soft seam) and hold Collect: the cuttings go in the dive bag, and a lode seals over again in about ten minutes.',
    cost: { brass: 4, plate: 4, ore: 2 },
    blueprint: 'drill',
  },
};
export const MODULE_ORDER: SubModule[] = ['cargo', 'lights', 'grabber', 'booster', 'drill'];
/** Cut, or folded into the grabber arm (Dec 19, 2026): not offered to new saves, kept by those that have them. */
export const RETIRED_MODULES: SubModule[] = ['ballast', 'tractor', 'sdome', 'habitat'];
/** The modules this save sees: the current ones, plus any retired one it decoded or fitted. */
export function moduleList(save: SaveData): SubModule[] {
  return [...MODULE_ORDER, ...RETIRED_MODULES.filter((m) => save.sub?.modules.includes(m) || moduleKnown(save, m))];
}
/** Is this module's blueprint decoded (or does it need none)? */
export function moduleKnown(save: SaveData, m: SubModule): boolean {
  const b = MODULES[m].blueprint;
  return !b || save.blueprints.includes(b);
}

/** Carried first, then stored, as for base pieces. */
export function haveFor(save: SaveData, cost: Partial<Record<MaterialId, number>>): boolean {
  return MATERIAL_ORDER.every((k) => save.bag[k] + save.stored[k] >= (cost[k] ?? 0));
}

export function payFor(save: SaveData, cost: Partial<Record<MaterialId, number>>): boolean {
  if (!haveFor(save, cost)) return false;
  for (const k of MATERIAL_ORDER) {
    let need = cost[k] ?? 0;
    const fromBag = Math.min(need, save.bag[k]);
    save.bag[k] -= fromBag;
    need -= fromBag;
    save.stored[k] -= need;
  }
  return true;
}

/** What is short, as text: "3 hull plating, 1 quartz". */
export function missingText(save: SaveData, cost: Partial<Record<MaterialId, number>>): string {
  return MATERIAL_ORDER.filter((k) => save.bag[k] + save.stored[k] < (cost[k] ?? 0))
    .map((k) => `${(cost[k] ?? 0) - save.bag[k] - save.stored[k]} ${MATERIALS[k].name.toLowerCase()}`)
    .join(', ');
}

/** Lay the keel: the sub starts as a frame in a dock's berth. */
export function startSub(save: SaveData, dock: Placed): SubData {
  const b = berthOf(dock);
  save.sub = {
    stage: 'frame',
    dock: dock.id,
    x: b.x,
    y: b.y,
    face: 1,
    hull: 1,
    air: SUB_AIR,
    docked: true,
    aboard: false,
    modules: [],
    hold: {},
    lights: true,
    works: { done: 0, parts: 0 },
  };
  return save.sub;
}

/** Stages finished. A sub from before the stages is a finished boat, and her depth plating is the deep shell. */
export function ks1Done(save: SaveData): number {
  const s = save.sub;
  if (!s) return 0;
  return s.works?.done ?? (s.stage === 'frame' ? 0 : s.plating ? KS1_STAGES.length : KS1_SAILS);
}
export function ks1Stage(save: SaveData): Ks1Stage | null {
  return save.sub ? (KS1_STAGES[ks1Done(save)] ?? null) : null;
}
function ks1Works(s: SubData, save: SaveData): NonNullable<SubData['works']> {
  return (s.works ??= { done: ks1Done(save), parts: 0 });
}
/** A frame from before the stages had been paid for in full: it is a boat now. */
export function fitOldSub(save: SaveData): void {
  const s = save.sub;
  if (!s || s.works || s.stage !== 'frame') return;
  s.stage = 'built';
  delete s.progress;
}
/** The deep shell is drawn from the crushed probe's hull logs. Whoever has the deep suit has learned as much. */
export function shellKnown(save: SaveData): boolean {
  return save.blueprints.includes('plating') || save.finds.includes('hulllogs') || save.gear.includes('psuit2') || save.signals.decoded.length >= 4;
}

export type Ks1State = 'done' | 'locked' | 'away' | 'wait' | 'short' | 'weld';
/**
 * What the dock may use. The Signal array comes first in the story and wants plating too, so until it stands its parts
 * stay in storage (player K, Dec 25, 2026: the dock kept eating them). What Kestrel hands over himself is always taken.
 */
export function ks1Stock(save: SaveData): SaveData {
  if (!save.blueprints.includes('signal') || save.pieces.some((p) => p.kind === 'signal')) return save;
  const stored = { ...save.stored };
  for (const [k, n] of Object.entries(pieceCost('signal', save).cost) as [MaterialId, number][]) stored[k] = Math.max(0, stored[k] - n);
  return { ...save, stored };
}

/** What the build is doing, and what it lacks. */
export function ks1Status(save: SaveData, powered = true): { state: Ks1State; stage: Ks1Stage | null; lack: [MaterialId, number][]; why: string } {
  const stage = ks1Stage(save);
  const s = save.sub;
  if (!stage || !s) return { state: 'done', stage: null, lack: [], why: '' };
  const say = (state: Ks1State, why: string, lack: [MaterialId, number][] = []) => ({ state, stage, lack, why });
  if (stage.id === 'shell' && !shellKnown(save)) return say('locked', 'A deep probe lies crushed on the trench’s first ledge. Its hull logs would show how to shell KS-1 for the deep.');
  if (!powered) return say('away', 'The dock needs power: join it to a current turbine.');
  if (!s.docked) return say('away', 'Berth KS-1 in her dock to go on.');
  if (s.works?.paid) return say('weld', `KD-1 is welding her ${stage.part}.`);
  const lack = lacking(ks1Stock(save), s.works?.tray, stage.recipe);
  if (s.works?.wait) return say('wait', 'The dock is leaving storage alone, as you asked.', lack);
  if (lack.length && !lacking(save, s.works?.tray, stage.recipe).length) return say('short', `Needs ${lackText(lack)}. What is in storage is kept for the Signal array.`, lack);
  if (lack.length) return say('short', `Needs ${lackText(lack)}. ${stage.how}`, lack);
  return say('weld', `The next of the ${stage.part} is ready to weld.`);
}
/** What the rest of the stage still lacks, not only its next section: one trip can then fetch it all. */
export function ks1Rest(save: SaveData): [MaterialId, number][] {
  const stage = ks1Stage(save);
  const w = save.sub?.works;
  if (!stage || (stage.id === 'shell' && !shellKnown(save))) return [];
  const left = stage.parts - (w?.parts ?? 0) - (w?.paid ? 1 : 0);
  const all: Recipe = {};
  for (const [k, n] of Object.entries(stage.recipe) as [MaterialId, number][]) all[k] = n * left;
  return lacking(ks1Stock(save), w?.tray, all);
}
/** "2 hull plating and 1 copper" */
export function lackText(lack: [MaterialId, number][]): string {
  const t = lack.map(([k, n]) => `${n} ${(n === 1 ? MATERIALS[k].name : MATERIALS[k].plural).toLowerCase()}`);
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}` : (t[0] ?? '');
}

/** Take the next section's parts out of storage as soon as they are all there. True when they were taken. */
export function stockKs1(save: SaveData, layout: BaseLayout): boolean {
  const s = save.sub;
  const stage = ks1Stage(save);
  if (!s || !stage || s.works?.paid || ks1Status(save, layout.powered.has(s.dock)).state !== 'weld') return false;
  const w = ks1Works(s, save);
  spendStock(save, w.tray ?? {}, stage.recipe);
  delete w.tray;
  w.paid = true;
  s.progress = 0;
  return true;
}
/** Hand over what the next section lacks from the dive bag. Returns how many pieces moved. */
export function supplyKs1(save: SaveData): number {
  const s = save.sub;
  const st = ks1Status(save);
  if (!s || !st.stage || st.state !== 'short') return 0;
  // The bag and the tray are the save's own: only what counts as stored differs.
  return handOver(ks1Stock(save), (ks1Works(s, save).tray ??= {}), st.stage.recipe);
}
export function setKs1Wait(save: SaveData, wait: boolean): void {
  const s = save.sub;
  if (!s) return;
  const w = ks1Works(s, save);
  if (wait) w.wait = true;
  else delete w.wait;
}
/** KD-1 finished a section. Returns the stage it belongs to, and whether that finished the stage. */
export function fitSection(save: SaveData): { stage: Ks1Stage; parts: number; finished: boolean } | null {
  const s = save.sub;
  const stage = ks1Stage(save);
  if (!s || !stage) return null;
  const w = ks1Works(s, save);
  delete w.paid;
  delete s.progress;
  w.parts++;
  const parts = w.parts;
  const finished = parts >= stage.parts;
  if (finished) {
    w.done++;
    w.parts = 0;
    if (w.done === KS1_SAILS) s.stage = 'built';
    if (stage.id === 'shell') s.plating = true;
  }
  return { stage, parts, finished };
}
/** 0..1 of the way to sailing (for the frame in the berth). */
export function ks1Frame(save: SaveData): number {
  const s = save.sub;
  if (!s || s.stage === 'built') return 1;
  const total = KS1_STAGES.slice(0, KS1_SAILS).reduce((n, st) => n + st.parts, 0);
  const past = KS1_STAGES.slice(0, ks1Done(save)).reduce((n, st) => n + st.parts, 0);
  return (past + (s.works?.parts ?? 0) + (s.works?.paid ? (s.progress ?? 0) : 0)) / total;
}
/** Everything put into an unfinished frame, to give back if its dock has to go. */
export function ks1Spent(save: SaveData): Recipe {
  const out: Recipe = { ...save.sub?.works?.tray };
  const done = ks1Done(save);
  KS1_STAGES.forEach((st, i) => {
    const n = i < done ? st.parts : i === done ? (save.sub?.works?.parts ?? 0) + (save.sub?.works?.paid ? 1 : 0) : 0;
    for (const [k, q] of Object.entries(st.recipe) as [MaterialId, number][]) if (n) out[k] = (out[k] ?? 0) + q * n;
  });
  return out;
}
/** The deep shell is on and all four patterns are read: KS-1's shell can be tuned into the Choir's song. */
export function ringReady(save: SaveData): boolean {
  return ks1Done(save) >= KS1_STAGES.length && save.signals.decoded.length >= 4 && !save.gear.includes('resonator');
}

/** The dock piece the sub belongs to, if it still exists. */
export function subDock(save: SaveData, layout: BaseLayout): Placed | null {
  const s = save.sub;
  if (!s) return null;
  return layout.pieces.find((p) => p.id === s.dock && p.kind === 'dock') ?? null;
}

/** Finished Moon pool docks. */
export function docks(layout: BaseLayout): Placed[] {
  return layout.pieces.filter((p) => p.kind === 'dock' && isDone(p));
}

/** The crew's patch: in her berth she always has at least this much hull, for nothing (Colin, Dec 25, 2026). */
export const CREW_PATCH = 0.25;

/** Patch a berthed hull up to CREW_PATCH, so losing her never costs more than the trip. True if it needed it. */
export function crewPatch(s: SubData): boolean {
  if (s.stage !== 'built' || !s.docked || !(s.hull < CREW_PATCH)) return false;
  s.hull = CREW_PATCH;
  return true;
}

/** Plating to repair the hull fully. */
export function repairCost(hull: number): number {
  return Math.ceil((1 - hull) * 4 - 1e-6) * REPAIR_PLATE_PER_QUARTER;
}

export function holdCount(s: SubData): number {
  return MATERIAL_ORDER.reduce((a, k) => a + (s.hold[k] ?? 0), 0);
}

export function holdKg(s: SubData): number {
  return MATERIAL_ORDER.reduce((a, k) => a + (s.hold[k] ?? 0) * MATERIALS[k].kg, 0);
}

/** "9:41" */
export function airClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Max speed (wu/s) at which KS-1 stays quiet in the dark when thrusters and drill are off. */
export const SILENT_SPEED = 175;
/** Fraction of a Trench predator's diver-bite damage dealt to KS-1's hull when rammed. */
export const SUB_HUNTER_DENT = 0.5;

/** True when KS-1 is running dark and quiet so Trench predators lose its signature. */
export function isSubSilent(opts: { lightsOn: boolean; thrusting: boolean; drilling: boolean; speed: number }): boolean {
  return !opts.lightsOn && !opts.thrusting && !opts.drilling && opts.speed <= SILENT_SPEED;
}
