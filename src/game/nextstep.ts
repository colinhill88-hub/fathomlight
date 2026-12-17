/**
 * P11: what to do next after first creature care, up to the first dive light and the dark cave.
 * One line (and, for a build, the same material checklist as the reconstruction guide), judged
 * from the save alone: a reload, a cancelled job or building out of order just re-reads it.
 * No drawing and no saved state of its own.
 */
import { available, BaseLayout, isDone, isStoreKind, pieceCode, pieceCost, type PieceKind, type Placed } from './base';
import { lineCost, lineRoute, newLineLane, PRESS_PLATE_CAP, PRESS_RATE, PLATE_RECIPE, whorlMult } from './factory';
import { materialHint, toward, WHERE, type CueItem, type FindMaterial, type FirstDiveCue } from './firstdive';
import { GEAR, hasGear, jobSecondsLeft, RESEARCH } from './gear';
import { MATERIAL_ORDER, MATERIALS, type MaterialId, type SaveData } from './state';

export interface NextStepView {
  x: number;
  y: number;
  inside: boolean;
  /** Where the survey sled, its recorder and the dark cave are (world x). */
  sledX: number;
  recorderX: number;
  caveX: number;
  /** Room left in base storage (main.ts storageRoom). */
  room(k: MaterialId): number;
  find?: FindMaterial;
}

type Cost = Partial<Record<MaterialId, number>>;

export function nextStepCue(save: SaveData, layout: BaseLayout, view: NextStepView): FirstDiveCue | null {
  const { inside } = view;
  if (!save.tips.includes('care') || save.tips.includes('first-meal-pending')) return null;
  // The kelp forest lies beyond the cave: a save that has been there is long past this.
  if (save.tips.includes('forest') || save.tips.includes('darkcave')) return null;

  const cue = (title: string, text: string, extra: Partial<FirstDiveCue> = {}): FirstDiveCue => ({
    id: 'next',
    dir: 0,
    title: `Next: dive light · ${title}`,
    text,
    ...extra,
  });
  /** A line that points along the reef when outdoors and far off. */
  const go = (title: string, x: number, far: string, near: string): FirstDiveCue => {
    if (inside) return cue(title, `Head outside. ${near}`);
    const c = toward('next', x - view.x, far, near, 500);
    return cue(title, c.text, { dir: c.dir });
  };

  if (hasGear(save, 'light'))
    return go('Explore', view.caveX, 'The dark cave in the east cliff', 'Switch on your Lamp and swim into the dark cave.');
  if (save.gear.length) return null;

  const pieces = (is: (k: PieceKind) => boolean) => layout.pieces.filter((p) => is(p.kind));
  const best = (is: (k: PieceKind) => boolean): Placed | undefined => {
    const all = pieces(is);
    return all.find((p) => isDone(p) && layout.powered.has(p.id)) ?? all.find(isDone) ?? all[0];
  };
  const job = (id: string) => Object.entries(save.jobs).find(([, j]) => j.id === id);
  const total = available(save.bag, save.stored);
  const items = (cost: Cost): CueItem[] =>
    MATERIAL_ORDER.filter((k) => cost[k]).map((k) => ({ id: k, label: MATERIALS[k].name, have: total[k], need: cost[k]! }));

  /** The nearest way to the first material still short, or null with everything in hand. */
  const gather = (title: string, list: CueItem[]): FirstDiveCue | null => {
    const short = list.find((i) => i.have < i.need);
    if (!short) return null;
    const name = MATERIALS[short.id].name;
    const where = WHERE[short.id] ?? 'out on the reef';
    if (inside) return cue(title, `Head outside for ${name.toLowerCase()}: ${where}.`, { items: list, state: 'gather' });
    const at = view.find?.(short.id);
    const hint = at ? materialHint(at.x - view.x, at.y - view.y, view.x, view.y) : null;
    const text = !hint ? `${name}: ${where}` : hint.text.startsWith('within') ? `${name} ${hint.text}` : `${name}: ${where} · ${hint.text}`;
    return cue(title, text, { items: list, state: 'gather', dir: hint?.dir ?? 0 });
  };

  /** A piece that has to stand, be welded and have power before its step can go on. */
  const building = (title: string, kind: PieceKind, name: string): FirstDiveCue | null => {
    const p = best((k) => k === kind || (kind === 'storage' && isStoreKind(k)));
    if (!p) {
      const list = items(pieceCost(kind, save).cost);
      return gather(title, list) ?? cue(title, `${inside ? 'Go outside, open' : 'Open'} Build at Kestrel and join ${name} to the base.`, { items: list, state: 'ready' });
    }
    if (!isDone(p)) return cue(title, `Drone welding ${name} · ${Math.floor((p.progress ?? 0) * 100)}%.`, { state: 'welding' });
    if (!layout.powered.has(p.id)) return cue(title, `No power at ${pieceCode(layout, p)}. In Build, join it to a current turbine.`, { state: 'power' });
    return null;
  };
  const slow = (p: Placed) => (layout.powerRate(p.id) < 1 ? ' Short of power: add a turbine.' : '');

  const decoded = save.blueprints.includes(RESEARCH.light.id);
  const decoding = job('research:light');
  if (!decoded && !decoding) {
    const wait = building('Build a Lab', 'lab', 'a Lab');
    if (wait) return wait;
    if (save.labQueue?.includes('light')) return cue('Decode', 'The Dive light is in the Lab queue.');
    const scanned = save.scans.includes('sled');
    const held = save.finds.includes('recorder');
    if (!scanned && !held) return go('Survey sled', view.sledX, 'Survey sled wreck: scan it, then unclip its recorder', 'Scan the sled wreck, then hold Collect at its blinking recorder.');
    if (!held) return go('Recorder', view.recorderX, 'The sled recorder', 'Hold Collect at the blinking recorder west of the sled.');
    if (!scanned) return go('Scan the sled', view.sledX, 'Scan the survey sled wreck for the Lab', 'Scan the survey sled wreck: the Lab needs it too.');
    return cue('Decode', 'Use the Lab and decode the Dive light blueprint.');
  }
  const researching = decoding ? ` Lab decoding: ${jobSecondsLeft(decoding[1])} s left.` : '';

  const workshop = best((k) => k === 'workshop');
  const shopJob = job('build:light');
  if (shopJob) return cue('Building', `Workshop building the dive light: ${jobSecondsLeft(shopJob[1])} s left.`);

  // ---- Hull plating: the Workshop takes 2 to build, the light 2 more ----
  const need = workshop ? GEAR.light.cost.plate! : pieceCost('workshop', save).cost.plate!;
  if (total.plate < need) {
    const storage = building('Storage for the press', 'storage', 'a Storage pod');
    if (storage) return storage;
    const press = building('Plate press', 'press', 'a Plate press');
    if (press) return press;
    const p = best((k) => k === 'press')!;
    const code = pieceCode(layout, p);
    const m = save.machines[String(p.id)];
    const rack = pieces((k) => k === 'press').reduce((a, q) => a + (save.machines[String(q.id)]?.plate ?? 0), 0);
    const title = `Hull plating ${Math.min(need, total.plate + rack)}/${need}`;
    const drains = save.lines.some((l) => l.kind === 'belt' && l.from === p.id);
    if (rack > 0 && ((!drains && total.plate + rack >= need) || rack >= PRESS_PLATE_CAP))
      return cue(title, `Take the ${rack} hull plating off the rack: hold Collect at ${code}, inside the base.`, { state: 'ready' });
    if (!save.lines.some((l) => l.kind === 'belt' && l.to === p.id)) {
      const from = best(isStoreKind)!;
      const price = items(lineCost('belt', lineRoute(from, p, 'belt', newLineLane(save, layout, 'belt', from, p)).cells));
      return (
        gather(`Conveyor to ${code}`, price) ??
        cue(title, `${inside ? 'Go outside. ' : ''}In Build, draw a conveyor from the Storage pod to ${code}.`, { items: price, state: 'ready' })
      );
    }
    const rest = need - total.plate - rack;
    // What is still to gather for the plates left, counting the press's own hopper and storage.
    const inHopper = { scrap: m?.scrap ?? 0, copper: m?.copper ?? 0 } as Cost;
    const feed = (['scrap', 'copper'] as const).map((k) => {
      const want = rest * PLATE_RECIPE[k]!;
      return { id: k, label: MATERIALS[k].name, have: (inHopper[k] ?? 0) + total[k], need: want };
    });
    const next = (['scrap', 'copper'] as const).every((k) => (inHopper[k] ?? 0) >= PLATE_RECIPE[k]!);
    if (rest > 0) {
      const short = gather(title, feed);
      if (short && !next) return short;
      const carried = feed.find((i) => save.bag[i.id] > 0 && (inHopper[i.id] ?? 0) + save.stored[i.id] < i.need);
      if (carried && !next) {
        const k = carried.id;
        return view.room(k) > 0
          ? cue(title, `Unload your ${MATERIALS[k].name.toLowerCase()} into storage: the conveyor only draws from there.`, { items: feed })
          : cue(title, 'Storage is full: use some materials, or join another Storage pod.', { items: feed });
      }
    }
    const secs = Math.max(1, Math.ceil(((Math.max(1, rest) - (m?.press ?? 0)) * 60) / (PRESS_RATE * whorlMult(save, p.id) * (layout.powerRate(p.id) || 1))));
    const meanwhile = workshop && total.quartz < GEAR.light.cost.quartz! ? ' Meanwhile, chip quartz for the light.' : '';
    return cue(title, `${code} pressing: about ${secs < 90 ? `${secs} s` : `${Math.ceil(secs / 60)} min`} more.${slow(p) || meanwhile || researching}`, { items: feed });
  }

  // ---- The Workshop, then the light ----
  const shop = building('Workshop', 'workshop', 'a Workshop');
  if (shop) return shop;
  if (!decoded) return cue('Decode', `${researching.trim()}${slow(best((k) => k === 'lab') ?? workshop!)}`);
  const list = items(GEAR.light.cost);
  return gather('Materials for the light', list) ?? cue('Build it', `Use the Workshop and build the Dive light.${slow(workshop!)}`, { items: list, state: 'ready' });
}
