import { available, BaseLayout, GRID_BASE, GRID_X0, GRID_X1, isDone, isTankKind, pieceCost, pieceRect, type PieceKind } from './base';
import { PLANTS } from './creatures';
import { pendingPlant } from './firstrescue';
import { inCollectReach, REPAIR_REACH } from './reach';
import { groundY } from '../world/terrain';
import { DRONE_REPAIR_COST, MATERIAL_ORDER, MATERIALS, type MaterialId, type SaveData } from './state';

/** Where both lie on the seabed (src/world/pickups.ts, src/actors/drone.ts). */
export const JAR_SPOT = { x: 2770, y: groundY(2770) - 6 };
export const DRONE_SPOT = { x: 4540, y: groundY(4540) - 22 };
/** The first young puffcaps drift here (src/world/wildlife.ts), nearer than any ray. */
const PUFFCAP_X = 5430;
/** One line of the live construction checklist (P10c). */
export interface CueItem {
  id: MaterialId;
  label: string;
  have: number;
  need: number;
}
export interface FirstDiveCue {
  id: 'jar' | 'drone' | 'catch' | 'home' | 'bag' | 'deposit' | 'care' | 'plant' | 'air' | 'next' | 'friend';
  text: string;
  dir: -1 | 0 | 1;
  /** P10c: the construction goal ("Rebuild the base 1/3 — Habitat dome") and its live material checklist. */
  title?: string;
  items?: CueItem[];
  state?: 'gather' | 'ready' | 'welding' | 'power';
  /** Materials this goal is short of, when it has no checklist of its own. */
  wants?: MaterialId[];
  /** Indoors: the room where this is done, so the line can point to it. */
  room?: PieceKind;
}
/** The materials the current goal still needs: Collect takes these first when several things are in reach. */
export function goalMaterials(cue: FirstDiveCue | null): MaterialId[] {
  return cue?.wants ?? cue?.items?.filter((i) => i.have < i.need).map((i) => i.id) ?? [];
}
/** Where the nearest loose material of a kind lies (the live pickups), for a checklist hint. */
export type FindMaterial = (k: MaterialId) => { x: number; y: number } | null;

/** P10c: the three essential structures, in the order the guide asks for them. */
const ESSENTIALS: { kind: PieceKind; name: string; is: (k: PieceKind) => boolean }[] = [
  { kind: 'dome', name: 'Habitat dome', is: (k) => k === 'dome' },
  { kind: 'turbine', name: 'Current turbine', is: (k) => k === 'turbine' || k === 'thermal' || k === 'lantern' },
  { kind: 'gtank', name: 'Sanctuary tank', is: isTankKind },
];
export const WHERE: Partial<Record<MaterialId, string>> = {
  scrap: 'rusted wreckage on the sand',
  copper: 'green nodules half buried in sand',
  quartz: 'pale crystal on reef rock',
  fibre: 'golden kelp holdfasts',
};


/**
 * P10c: the live construction goal after the first catch. Steps are judged from the save, so any build
 * order works: a step with a frame is never asked for again, it shows as welding instead.
 */
/** P10c.1: each essential keeps its own number, whatever order it is built in. */
const stepTitle = (i: number) => `Rebuild the base · Step ${i + 1} of 3 — ${ESSENTIALS[i].name}`;

/**
 * Which way a deposit lies from the diver: horizontal distance for a mostly sideways deposit, above or
 * below only when the vertical part dominates, both when it is diagonal. Reach is the collecting rule.
 */
export function materialHint(dx: number, dy: number, x = 0, y = 0): { text: string; dir: -1 | 0 | 1 } {
  // (x, y): where the diver is, so rock in the way counts here just as it does when collecting.
  if (inCollectReach(x, y, x + dx, y + dy)) return { text: 'within reach: hold Collect', dir: 0 };
  return whereIs(dx, dy);
}

/** Near enough to talk (inside LINNEA_TALK_RANGE). */
export const BESIDE = 130;
/** Which way somebody floats from the diver, up and down too. Null once he is beside them. */
export const wayTo = (dx: number, dy: number): { text: string; dir: -1 | 0 | 1 } | null => (Math.hypot(dx, dy) < BESIDE ? null : whereIs(dx, dy));

function whereIs(dx: number, dy: number): { text: string; dir: -1 | 0 | 1 } {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const side = dx > 0 ? 'east' : 'west';
  const vert = dy > 0 ? 'below' : 'above';
  // 75 units to the metre: whole metres up close (P10d), steps of 5 further out.
  const m = (d: number) => (d < 375 ? Math.max(1, Math.round(d / 75)) : Math.round(d / 375) * 5);
  if (ay < ax * 0.5) return { text: `${m(ax)} m ${side}`, dir: dx > 0 ? 1 : -1 };
  if (ax < ay * 0.5) return { text: `${m(ay)} m ${vert} you`, dir: 0 };
  return { text: `${m(Math.hypot(ax, ay))} m ${side}, ${vert} you`, dir: dx > 0 ? 1 : -1 };
}

type Step = (typeof ESSENTIALS)[number] & { done: boolean; frame?: SaveData['pieces'][number] };
function essentialSteps(save: SaveData): Step[] {
  return ESSENTIALS.map((s) => {
    const mine = save.pieces.filter((p) => s.is(p.kind));
    return { ...s, done: mine.some(isDone), frame: mine.find((p) => !isDone(p)) };
  });
}

/** P10c.1: the drone's current job among the essentials, for the outdoor and indoor cues alike. */
function weldingCue(steps: Step[], inside: boolean): FirstDiveCue | null {
  const i = steps.findIndex((s) => s.frame);
  if (i < 0) return null;
  const pct = Math.floor((steps[i].frame!.progress ?? 0) * 100);
  const wait = inside ? 'You can wait safely inside; the drone carries on.' : 'Refill your air while you wait.';
  return { id: 'home', dir: 0, state: 'welding', title: stepTitle(i), text: `Drone welding · ${pct}%. ${wait}` };
}

/**
 * P10c.1: a finished dome and tank still need power before the first resident moves in. Placement always
 * joins a collar, but dismantling a link piece (or an older save) can leave them cut off.
 */
/** P10d: `built` is the game's own layout, so power isn't worked out again every frame. */
function powerCue(save: SaveData, inside: boolean, built?: BaseLayout): FirstDiveCue | null {
  const layout = built ?? new BaseLayout(save.pieces);
  const live = (is: (k: PieceKind) => boolean) => save.pieces.some((p) => is(p.kind) && isDone(p) && layout.powered.has(p.id));
  const cut = [!live((k) => k === 'dome') && 'dome', !live(isTankKind) && 'Sanctuary tank'].filter(Boolean);
  if (!cut.length) return null;
  const what = cut.join(' and ');
  const fix = 'Open Build and join it to a turbine through collars.';
  return { id: 'home', dir: 0, state: 'power', title: stepTitle(1), text: inside ? `No power reaches the ${what}. Head outside, then: ${fix}` : `No power reaches the ${what}. ${fix}` };
}

function rebuildCue(save: SaveData, x: number, y: number, find?: FindMaterial, layout?: BaseLayout): FirstDiveCue | null {
  const steps = essentialSteps(save);
  if (steps.every((s) => s.done)) return powerCue(save, false, layout);
  const away = x <= GRID_X0 - 260 || x >= GRID_X1 + 260 || y >= GRID_BASE + 120;
  const next = steps.find((s) => !s.done && !s.frame);
  if (!next) return weldingCue(steps, false);
  const n = steps.indexOf(next) + 1;
  const title = stepTitle(n - 1);
  const have = available(save.bag, save.stored);
  const cost = pieceCost(next.kind, save).cost;
  const items = MATERIAL_ORDER.filter((k) => cost[k]).map((k) => ({ id: k, label: MATERIALS[k].name, have: have[k], need: cost[k]! }));
  const welding = steps.find((s) => s.frame);
  const also = welding ? ` · ${welding.name.toLowerCase()} welding` : '';
  const short = items.find((i) => i.have < i.need);
  if (short) {
    const at = find?.(short.id);
    const name = MATERIALS[short.id].name;
    const where = WHERE[short.id] ?? 'out on the reef';
    const hint = at ? materialHint(at.x - x, at.y - y, x, y) : null;
    const text = !hint ? `${name}: ${where}${also}`
      : hint.dir === 0 && hint.text.startsWith('within') ? `${name} ${hint.text}${also}`
      : `${name}: ${where} · ${hint.text}${also}`;
    return { id: 'home', dir: hint?.dir ?? 0, state: 'gather', title, items, text };
  }
  if (away) {
    const c = toward('home', (GRID_X0 + GRID_X1) / 2 - x, 'Ready · Kestrel build site', '');
    return { ...c, state: 'ready', title, items };
  }
  const where = next.kind === 'dome' ? 'Open Build at Kestrel and place it.' : `Open Build and join it to the ${n === 2 ? 'dome' : 'base'}.`;
  return { id: 'home', dir: 0, state: 'ready', title, items, text: `Ready · ${where}${also}` };
}

export function toward(id: FirstDiveCue['id'], dx: number, title: string, nearby: string, radius = 400): FirstDiveCue {
  if (Math.abs(dx) < radius) return { id, dir: 0, text: nearby };
  const metres = Math.max(5, Math.round(Math.abs(dx) / 375) * 5);
  return { id, dir: dx > 0 ? 1 : -1, text: `${title} · ${metres} m ${dx > 0 ? 'east' : 'west'}` };
}

/** A thing on the seabed: which way it lies, up and down too, and "hold Collect" only once that works (P34a). */
function seek(id: FirstDiveCue['id'], dx: number, dy: number, there: boolean, title: string, nearby: string): FirstDiveCue {
  if (there) return { id, dir: 0, text: nearby };
  const at = materialHint(dx, dy);
  // In reach but for a bump of sand in between: it is still down there.
  return { id, dir: at.dir, text: `${title} · ${at.text.startsWith('within') ? 'just below you' : at.text}` };
}

/** No quest counter. Re-evaluate after building out of order, a rescue or a reload. */
export function firstDiveCue(save: SaveData, x: number, inside = false, y = 0, livingBases = true, find?: FindMaterial, layout?: BaseLayout, bagCue = true): FirstDiveCue | null {
  const say = (id: FirstDiveCue['id'], text: string): FirstDiveCue => ({ id, text, dir: 0 });
  if (save.creatures.length > 1) return null;
  const meal = save.tips.includes('first-meal-pending');
  // P10e: after the meal, point at the free cutting until it is planted.
  const plant = pendingPlant(save);
  if (!meal && plant && save.creatures.some((c) => c.stage !== 'egg'))
    return say('plant', `Plant your free ${PLANTS[plant].name.toLowerCase()} cutting: open your tank and choose Flora.`);
  if (!meal && (save.creatures.length || save.tips.includes('care'))) return null;
  const held = save.jar ?? save.jar2;
  if (meal && save.creatures.length) {
    if (!save.creatures.some(c => c.stage !== 'egg')) return null;
    return say('care', inside ? 'Select your resident in the tank and choose Feed.' : 'Return to the tank to hand-feed your new resident a free treat.');
  }
  if (inside) {
    if (!held) return null;
    if (save.pieces.some(p => isTankKind(p.kind) && isDone(p))) {
      // P10c.1: an unpowered dome or tank is fixed outside before the deposit.
      const power = powerCue(save, true, layout);
      if (power) return power;
      return say('deposit', livingBases ? 'Hold Collect at the tank’s console (Manage Habitat), then choose “Put it in the tank”.' : 'Walk to the tank and hold Collect to settle your catch.');
    }
    // P10c.1: indoors too, show the weld in progress and its percentage.
    return weldingCue(essentialSteps(save), true) ?? say('home', 'Head outside to finish building the Sanctuary tank.');
  }
  if (held && save.oxygen < 20) return say('air', 'Low air! Refill at the surface to keep your catch safe.');
  // P10e: a protected rescue can still be in the jar while the bag lies on the seabed.
  // P13k: the bag keeps its own marker; its line only leads the goal for a short while after a blackout (the caller says when).
  if (bagCue && save.dropped && (!held || essentialSteps(save).some((s) => !s.done))) return toward('bag', save.dropped.x - x, 'Dropped bag', 'Swim into the blinking amber bag on the seabed.');
  if (!save.kit.jar) return seek('jar', JAR_SPOT.x - x, JAR_SPOT.y - y, inCollectReach(x, y, JAR_SPOT.x, JAR_SPOT.y), 'Old specimen jar by the anchor', 'Hold Collect to take the jar.');
  if (save.drone !== 'active') {
    const cost = '2 scrap, 1 copper, 1 fibre';
    const have = available(save.bag, save.stored);
    const wants = MATERIAL_ORDER.filter((k) => have[k] < (DRONE_REPAIR_COST[k] ?? 0));
    return { wants, ...seek('drone', DRONE_SPOT.x - x, DRONE_SPOT.y - y, Math.hypot(DRONE_SPOT.x - x, DRONE_SPOT.y - y) < REPAIR_REACH, 'Repair the small drone by the sled wreck · ' + cost, 'Hold Collect to repair the small drone (KD-1) with ' + cost + '.') };
  }
  if (!held) {
    const known = save.scans.includes('puffcap') ? 'puffcap' : save.scans.includes('ray') ? 'dapple ray' : null;
    const line = known ? `Hold Collect beside a young ${known} to bring it home.` : 'Scan a puffcap or dapple ray, then hold Collect beside a young one.';
    // P13k: the Rebuild the base checklist is up as soon as the drone works. One thing at a time since the playthrough of
    // Dec 24, 2026: it points at what is short, and the catch has the line while the drone welds and once the base stands.
    const rebuild = rebuildCue(save, x, y, find, layout);
    if (rebuild?.items || rebuild?.state === 'power') return { ...rebuild, id: 'catch' };
    return known === 'dapple ray' ? say('catch', line) : { ...toward('catch', PUFFCAP_X - x, 'Puffcaps, in open water', line, 700), id: 'catch' };
  }
  const dome = save.pieces.find(p => p.kind === 'dome' && isDone(p));
  const rebuild = rebuildCue(save, x, y, find, layout);
  if (rebuild || !dome) return rebuild ?? say('home', 'Open Build at the base and place a dome.');
  const r = pieceRect(dome);
  const near = y < r.y - 150 ? 'The dome airlock is below you. Swim down to it.' : 'Hold Collect at the dome airlock, then walk to the tank.';
  return toward('deposit', r.x + r.w / 2 - x, 'Dome airlock', near, 200);
}
