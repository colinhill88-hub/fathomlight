import { isDone, isTankKind, type BaseLayout, type Placed } from './base';
import { creaturesIn, makeRate, careFactor } from './creatures';
import { bedsOf, CUTTING_SECONDS, FARM_SECONDS, FEEDER_RATE, lineRate, MASH_PER_FIBRE,
  OXYGEN_SECONDS, heldIn, PRESS_MAIN, PRESS_PLATE_CAP, pressRecipe, PRESS_SECOND, RESIN_SECONDS, TRAY_CAP, trayCount, whorlMult,
  FEEDER_MASH_CAP, lampShare } from './factory';
import type { SaveData } from './state';

const fmt = (n: number) => String(+n.toFixed(2));

// Compare installed capacity with the proposed socket count. Transport ceilings
// assume a steady supply and room downstream, never a promise of deliveries.
export function whorlPreview(save: SaveData, layout: BaseLayout, p: Placed, step: -1 | 0 | 1, tankRate?: number) {
  const id = p.id;
  const now = whorlMult(save, id);
  const next = now + step;
  const pair = (unit: (m: number) => string) => step ? unit(now) + ' → ' + unit(next) : unit(now);
  const scale = pair(m => '×' + m);
  if (isTankKind(p.kind)) {
    const rate = tankRate ?? creaturesIn(save, id).reduce((sum, c) =>
      c.stage === 'grown' ? sum + makeRate(save, layout, c).perMin : sum, 0);
    const full = trayCount(save.tankData[id]) >= TRAY_CAP;
    const benefit = rate ? pair(m => fmt(rate * m / now)) + ' items/min' : 'Yield ' + scale;
    const hint = !rate ? 'Needs happy adults' : full ? 'Tray full · collect or ship' : '';
    // The price comes first: a long prompt is cut off at its end.
    return { benefit, hint: ['Hunger & fouling ×' + careFactor(next), hint].filter(Boolean).join(' · ') };
  }
  const power = layout.powerRate(id);
  if (!power || !layout.powered.has(id)) return { benefit: 'Speed ' + scale, hint: 'No output until powered' };
  const data = save.machines[id] ?? { fibre: 0, mash: 0, press: 0 };
  if (p.kind === 'farm') {
    const beds = bedsOf({ ...data });
    const growing = beds.filter(b => b && b.progress < 1);
    const bed = growing[0];
    if (!bed) return { benefit: 'Growth ' + scale, hint: beds.some(Boolean) ? 'Harvest ripe beds first' : 'Plant a bed first' };
    const crop = bed.crop;
    const seconds = crop === 'oxygen' ? OXYGEN_SECONDS : crop === 'resin' ? RESIN_SECONDS
      : crop === 'fibre' ? FARM_SECONDS : CUTTING_SECONDS;
    const share = crop === 'oxygen' ? 1 : lampShare(growing.filter(b => b?.crop !== 'oxygen').length);
    const benefit = 'Bed ' + (beds.indexOf(bed) + 1) + ' · ' + pair(m => Math.ceil(seconds / (share * power * m)) + 's') + ' per crop';
    return { benefit, hint: growing.length > 1 && share < 1 ? 'Beds share lamp light' : '' };
  }
  const press = p.kind === 'press';
  const recipe = pressRecipe(data);
  const part = recipe.makes === 'plate' ? 'plate' : 'part';
  const rate = (press ? recipe.rate : FEEDER_RATE * MASH_PER_FIBRE) * power;
  const benefit = press ? pair(m => fmt(60 / (rate * m)) + 's') + ' per ' + part
    : pair(m => fmt(rate * m)) + ' L/min mash';
  let cap = 0;
  for (const line of save.lines) {
    if (press ? line.kind !== 'belt' || line.to !== id : line.kind !== 'pipe' || line.from !== id) continue;
    const other = layout.pieces.find(q => q.id === (press ? line.from : line.to));
    if (!other || !isDone(other) || (press && !layout.powered.has(other.id))) continue;
    cap += lineRate(line) * (press ? Math.min(power, layout.powerRate(other.id)) : power);
  }
  if (press) cap /= PRESS_MAIN + PRESS_SECOND;
  let hint = '';
  if (press && heldIn(data, recipe.makes) >= PRESS_PLATE_CAP) hint = 'Rack full · collect ' + part + 's';
  else if (!cap) hint = press ? 'Not linked to powered storage' : 'Not linked to a tank';
  else if (cap < rate * next) {
    const limit = press ? 'Belt limit · ' + fmt(60 / cap) + 's per ' + part : 'Pipe limit · ' + fmt(cap) + ' L/min';
    hint = step > 0 && cap <= rate * now ? limit + ' · upgrade first' : limit;
  } else if (!press && data.mash > FEEDER_MASH_CAP - MASH_PER_FIBRE) hint = 'Mash full · check tank demand';
  else if (!press && data.fibre < 1) hint = 'Supply kelp fibre';
  else if (press && heldIn(data, recipe.main) < PRESS_MAIN) hint = 'Waiting for ' + recipe.main;
  else if (press && heldIn(data, recipe.second) < PRESS_SECOND) hint = 'Waiting for ' + recipe.second;
  return { benefit, hint };
}
