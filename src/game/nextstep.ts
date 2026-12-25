/**
 * P11: what to do next after first creature care, up to the first dive light and the dark cave.
 * One line (and, for a build, the same material checklist as the reconstruction guide), judged
 * from the save alone: a reload, a cancelled job or building out of order just re-reads it.
 * No drawing and no saved state of its own.
 */
import { available, BaseLayout, isDone, isStoreKind, isTankKind, pieceCode, pieceCost, pieceRect, type PieceKind, type Placed } from './base';
import { lineCost, lineRoute, newLineLane, PRESS_PLATE_CAP, PRESS_RATE, PLATE_RECIPE, whorlMult } from './factory';
import { materialHint, toward, WHERE, type CueItem, type FindMaterial, type FirstDiveCue } from './firstdive';
import { firstHomeCue } from './firsthome';
import { creatureName, handFeedWait, isSleepy, KNOWS_KESTREL, SPECIES, worstNeed } from './creatures';
import { GEAR, hasGear, jobSecondsLeft, RESEARCH } from './gear';
import { TRUST_GEAR } from './trustgear';
import { pressBoost } from './helpers';
import { MATERIAL_ORDER, MATERIALS, type MaterialId, type SaveData } from './state';

export interface NextStepView {
  x: number;
  y: number;
  inside: boolean;
  /** Where the glowfins' grotto and the dark cave are (world x). */
  grottoX: number;
  caveX: number;
  /** Room left in base storage (main.ts storageRoom). */
  room(k: MaterialId): number;
  find?: FindMaterial;
  /** False once the first friend has been asked for long enough (firsthome.ts). */
  patient?: boolean;
}

type Cost = Partial<Record<MaterialId, number>>;

/**
 * Who is asleep and what wakes them, in a few words, for the end of an indoor goal. It used to be a goal of its own, and hid
 * where to go next (the playthrough of Dec 24, 2026). Nothing happens to a sleeper, so it can wait.
 */
export function careNote(save: SaveData): string {
  const all = save.creatures.filter((c) => isSleepy(save, c)).sort((a, b) => worstNeed(save, a).value - worstNeed(save, b).value);
  if (!all.length) return '';
  const who = `${creatureName(all[0])}${all.length > 1 ? ` and ${all.length - 1} more are` : ' is'}`;
  const need = worstNeed(save, all[0]).which;
  const fibre = save.bag.fibre + save.stored.fibre > 0;
  return ` ${who} asleep: ${need === 'water' ? 'filter the water at the tank.' : need !== 'fed' ? 'plant what they like, in the tank’s Flora.' : fibre ? 'feed them kelp flakes at the tank.' : 'gather kelp fibre to feed them.'}`;
}

/** The room of the sleeper careNote names. */
export function careRoom(save: SaveData): PieceKind | undefined {
  const c = save.creatures.filter((q) => isSleepy(save, q)).sort((a, b) => worstNeed(save, a).value - worstNeed(save, b).value)[0];
  return c && save.pieces.find((p) => p.id === c.tank)?.kind;
}

export function nextStepCue(save: SaveData, layout: BaseLayout, view: NextStepView): FirstDiveCue | null {
  const c = roadToLight(save, layout, view);
  return c && view.inside ? { ...c, text: c.text + careNote(save) } : c;
}

function roadToLight(save: SaveData, layout: BaseLayout, view: NextStepView): FirstDiveCue | null {
  const { inside } = view;
  if (!save.tips.includes('care') || save.tips.includes('first-meal-pending')) return null;
  // The kelp forest lies beyond the cave: a save that has been there is long past this.
  if (save.tips.includes('forest') || save.tips.includes('darkcave')) return null;

  // Once the light is learned the road to it is five things: the title counts them.
  let step = 0;
  const cue = (title: string, text: string, extra: Partial<FirstDiveCue> = {}): FirstDiveCue => ({
    id: 'next',
    dir: 0,
    title: `${step ? `Dive light ${step}/5` : 'Next: dive light'} · ${title}`,
    text,
    ...extra,
  });
  /** A line that points along the reef when outdoors and far off. */
  const go = (title: string, x: number, far: string, near: string): FirstDiveCue => {
    if (inside) return cue(title, `Head outside. ${near}`);
    const c = toward('next', x - view.x, far, near, 500);
    return cue(title, c.text, { dir: c.dir });
  };

  const lit = hasGear(save, 'light');
  const toCave = () => ({ ...go('Explore', view.caveX, 'The dark cave in the east cliff', 'Switch on your Lamp and swim into the dark cave, about 7 m down in the cliff.'), title: 'Next: the dark cave' });
  // Anything built in a Workshop means an older save, long past this. What friends teach, and Linnea's gift, don't count.
  if (!lit && save.gear.some((g) => g !== 'flare' && !TRUST_GEAR.some((t) => t.gear === g))) return null;

  // P36a: the first friend goes home, on the way to the light.
  const friend = firstHomeCue(save, view);
  if (friend) return friend;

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
      return gather(title, list) ?? cue(title, `${inside ? 'Go outside, open' : 'Open'} Build at Kestrel and join ${name} to the base. No free collar? Add a Cross junction first.`, { items: list, state: 'ready' });
    }
    if (!isDone(p)) return cue(title, `Drone welding ${name} · ${Math.floor((p.progress ?? 0) * 100)}%.`, { state: 'welding' });
    if (!layout.powered.has(p.id)) return cue(title, `No power at ${pieceCode(layout, p)}. In Build, join it to a current turbine.`, { state: 'power' });
    return null;
  };
  const slow = (p: Placed) => (layout.powerRate(p.id) < 1 ? ' Short of power: add a turbine.' : '');

  // A new light wants a dark cave (Dec 24, 2026: a Filter pump came first here, and read as one more chore).
  // The trips get long from here, so indoors the line mentions the pump.
  if (lit) {
    const cave = toCave();
    const pump = inside && best(isTankKind) && !best((k) => k === 'filter');
    return pump ? { ...cave, text: `${cave.text} A Filter pump would keep the tank clean on longer trips.` } : cave;
  }

  const decoded = save.blueprints.includes(RESEARCH.light.id);
  // P26b: a glowfin that trusts Kestrel teaches the light.
  if (!decoded) {
    const friends = save.creatures.filter((c) => c.species === 'glowfin');
    const teacher = friends.filter((c) => c.stage !== 'egg').sort((a, b) => (b.bond ?? 0) - (a.bond ?? 0))[0];
    if (teacher) {
      // The lesson itself is given a moment after the trust is won.
      if ((teacher.bond ?? 0) >= KNOWS_KESTREL) return cue('Win a glowfin’s trust', `${creatureName(teacher)} trusts Kestrel and is showing him how it glows.`);
      const left = Math.max(1, Math.round((KNOWS_KESTREL - (teacher.bond ?? 0)) * 100));
      const wait = handFeedWait(save, teacher);
      return cue('Win a glowfin’s trust', `${inside ? '' : 'Go inside. '}At the Sanctuary tank, hand-feed ${creatureName(teacher)}${wait ? ` again in ${wait} s` : ''}. ${left}% more trust and it shows Kestrel how it glows.`);
    }
    if (friends.length) return cue('A glowfin egg', 'It is hatching in the Sanctuary tank. Hand-feed the fry to win its trust.');
    if ([save.jar, save.jar2].some((j) => j?.species === 'glowfin')) {
      const line = 'Put it in the Sanctuary tank, then hand-feed it.';
      const tank = best(isTankKind);
      if (inside || !tank) return cue('Bring the glowfin home', line);
      const r = pieceRect(tank);
      return go('Bring the glowfin home', r.x + r.w / 2, 'The base', `Go in through the dome airlock. ${line}`);
    }
    if (save.reserve?.some((c) => c.species === 'glowfin')) return cue('Wake a glowfin', 'Move your glowfin from the reserve into the Sanctuary tank, then hand-feed it.');
    return go('Find a glowfin', view.grottoX, `Glowfins live in ${SPECIES.glowfin.home}`, 'Collect a young glowfin or an egg clutch in the dark grotto.');
  }

  const workshop = best((k) => k === 'workshop');
  const shopJob = job('build:light');
  step = 5;
  if (shopJob) return cue('Building', `Workshop building the dive light: ${jobSecondsLeft(shopJob[1])} s left.`);

  // ---- Hull plating: the light takes 2. The Workshop goes up while they press. ----
  const need = GEAR.light.cost.plate!;
  if (total.plate < need) {
    step = 1;
    const storage = building('Storage for the press', 'storage', 'a Storage pod');
    if (storage) return storage;
    step = 2;
    const press = building('Plate press', 'press', 'a Plate press');
    if (press) return press;
    step = 3;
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
    // The press has all it needs.
    step = 4;
    const early = building('Workshop', 'workshop', 'a Workshop');
    if (early) return { ...early, text: `${early.text} (${code} is pressing the plating.)` };
    step = 5;
    const secs = Math.max(1, Math.ceil(((Math.max(1, rest) - (m?.press ?? 0)) * 60) / (PRESS_RATE * whorlMult(save, p.id) * pressBoost(save) * (layout.powerRate(p.id) || 1))));
    const meanwhile = workshop && total.quartz < GEAR.light.cost.quartz! ? ' Meanwhile, chip quartz for the light.' : '';
    return cue(title, `${code} pressing: about ${secs < 90 ? `${secs} s` : `${Math.ceil(secs / 60)} min`} more.${slow(p) || meanwhile}`, { items: feed });
  }

  // ---- The Workshop, then the light ----
  step = 4;
  const shop = building('Workshop', 'workshop', 'a Workshop');
  if (shop) return shop;
  step = 5;
  const list = items(GEAR.light.cost);
  return gather('Materials for the light', list) ?? cue('Build it', `Use the Workshop and build the Dive light.${slow(workshop!)}`, { items: list, state: 'ready' });
}
