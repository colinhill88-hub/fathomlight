import { GRID_BASE, GRID_X0, GRID_X1, isDone, isTankKind, pieceRect } from './base';
import type { SaveData } from './state';

export const JAR_SPOT = { x: 2770 };
export const DRONE_SPOT = { x: 4540 };
export interface FirstDiveCue {
  id: 'jar' | 'drone' | 'catch' | 'home' | 'bag' | 'deposit' | 'care' | 'air';
  text: string;
  dir: -1 | 0 | 1;
}

function toward(id: FirstDiveCue['id'], dx: number, title: string, nearby: string, radius = 400): FirstDiveCue {
  if (Math.abs(dx) < radius) return { id, dir: 0, text: nearby };
  const metres = Math.max(5, Math.round(Math.abs(dx) / 375) * 5);
  return { id, dir: dx > 0 ? 1 : -1, text: `${title} · ${metres} m ${dx > 0 ? 'east' : 'west'}` };
}

/** No quest counter. Re-evaluate after building out of order, a rescue or a reload. */
export function firstDiveCue(save: SaveData, x: number, inside = false, y = 0, livingBases = true): FirstDiveCue | null {
  const say = (id: FirstDiveCue['id'], text: string): FirstDiveCue => ({ id, text, dir: 0 });
  if (save.creatures.length > 1) return null;
  const meal = save.tips.includes('first-meal-pending');
  if (!meal && (save.creatures.length || save.tips.includes('care'))) return null;
  const held = save.jar ?? save.jar2;
  if (meal && save.creatures.length) {
    if (!save.creatures.some(c => c.stage !== 'egg')) return null;
    return say('care', inside ? 'Select your resident in the tank and choose Hand-feed.' : 'Return to the tank to hand-feed your new resident a free treat.');
  }
  if (inside) {
    if (!held) return null;
    return save.pieces.some(p => isTankKind(p.kind) && isDone(p))
      ? say('deposit', livingBases ? 'Hold Collect at the Habitat Console, then choose “Put it in the tank”.' : 'Walk to the tank and hold Collect to settle your catch.')
      : say('home', 'Head outside to finish building a creature tank.');
  }
  if (held && save.oxygen < 20) return say('air', 'Low air! Refill at the surface to keep your catch safe.');
  if (save.dropped && !held) return toward('bag', save.dropped.x - x, 'Dropped bag', 'Swim into the blinking amber bag on the seabed.');
  if (!save.kit.jar) return save.scans.length
    ? toward('jar', JAR_SPOT.x - x, 'Old specimen jar by the anchor', 'Hold Collect by the anchor to take the jar.') : null;
  if (save.drone !== 'active') {
    const cost = '2 scrap, 1 copper, 1 fibre';
    return toward('drone', DRONE_SPOT.x - x, 'Build drone at the sled wreck · ' + cost, 'Hold Collect by the drone to repair it with ' + cost + '.', 500);
  }
  if (!held) {
    const known = save.scans.includes('puffcap') ? 'puffcap' : save.scans.includes('ray') ? 'dapple ray' : null;
    return say('catch', known ? `Hold Collect beside a young ${known} to bring it home.` : 'Scan a puffcap or dapple ray, then hold Collect beside a young one.');
  }
  const dome = save.pieces.find(p => p.kind === 'dome' && isDone(p));
  const tank = save.pieces.find(p => isTankKind(p.kind) && isDone(p));
  if (!dome || !tank) {
    const name = !dome ? 'dome' : 'creature tank';
    if (save.pieces.some(p => !dome ? p.kind === 'dome' : isTankKind(p.kind)))
      return say('home', `The drone is building your ${name}. Refill your air while you wait.`);
    if (x <= GRID_X0 - 260 || x >= GRID_X1 + 260 || y >= GRID_BASE + 120)
      return toward('home', (GRID_X0 + GRID_X1) / 2 - x, 'Kestrel build site', 'Swim up to the Kestrel build site.');
    if (dome && !save.pieces.some(p => p.kind === 'turbine' || p.kind === 'thermal' || p.kind === 'lantern'))
      return say('home', 'Connect a current turbine for power, then add a creature tank.');
    return say('home', !dome ? 'Open Build at Kestrel and place a dome.' : 'Open Build and connect a creature tank to the dome.');
  }
  const r = pieceRect(dome);
  return toward('deposit', r.x + r.w / 2 - x, 'Dome airlock', 'Hold Collect at the dome airlock, then walk to the tank.', 200);
}
