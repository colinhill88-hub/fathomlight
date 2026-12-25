import { BaseLayout, canAfford, collarsOf, isDone, PIECES, pieceCost, pieceRect, POWER_DRAW, POWER_MAKE, TURBINE_LIMIT, type PieceKind, type Placed } from './base';
import type { SaveData } from './state';

/**
 * P52: what would cure a room that is short of power, or has none. The room itself offers it, and Build opens with
 * the generator already in hand where it joins. Only rules live here (no drawing); scripts/test-snags.mjs checks them.
 */
export interface PowerFix {
  /** The generator to add. Null when none is left to build: `why` says where the next kind comes from. */
  kind: PieceKind | null;
  /** One is already up as a frame beside this grid, waiting for the drone. */
  coming: boolean;
  /** Watts missing. */
  short: number;
}

/** Cheapest first. */
const SOURCES: readonly PieceKind[] = ['turbine', 'thermal', 'lantern'];
/** Said when the current can drive no more turbines and nothing stronger is known. */
export const STRONGER = 'The Corvina’s log shows how to build a stronger generator.';

const open = (save: SaveData, layout: BaseLayout, k: PieceKind): boolean => {
  const { blueprint } = PIECES[k];
  return (!blueprint || save.blueprints.includes(blueprint)) && (k !== 'turbine' || layout.count('turbine') < TURBINE_LIMIT);
};

/** Every finished room on one grid with this one, lit or dark. */
function gridOf(layout: BaseLayout, id: number): Set<number> {
  const net = layout.netFor(id);
  if (net) return new Set(net.ids);
  const done = new Set(layout.pieces.filter(isDone).map((p) => p.id));
  const on = new Set([id]);
  for (const at of on) for (const n of layout.links.get(at) ?? []) if (done.has(n)) on.add(n);
  return on;
}

/** What this room's grid needs, or null while it has enough. */
export function powerFix(save: SaveData, layout: BaseLayout, id: number): PowerFix | null {
  const p = layout.pieces.find((q) => q.id === id);
  if (!p || !isDone(p)) return null;
  const net = layout.netFor(id);
  if (net && net.rate >= 1) return null;
  const on = gridOf(layout, id);
  const draw = net?.draw ?? layout.pieces.reduce((n, q) => n + (on.has(q.id) ? POWER_DRAW[q.kind] : 0), 0);
  if (!draw) return null;
  const short = draw - (net?.make ?? 0);
  const coming = layout.frames().some((f) => !!POWER_MAKE[f.kind] && (layout.links.get(f.id) ?? []).some((n) => on.has(n)));
  const afford = (k: PieceKind) => canAfford(pieceCost(k, save).cost, save.bag, save.stored);
  // One he can pay for comes first, then one that is enough by itself, then the cheapest.
  const kind = SOURCES.filter((k) => open(save, layout, k))
    .map((k, i) => ({ k, rank: (afford(k) ? 0 : 4) + (POWER_MAKE[k]! >= short ? 0 : 2) + i / 10 }))
    .sort((a, b) => a.rank - b.rank)[0]?.k ?? null;
  return { kind, coming, short };
}

/** The nearest place to `id` where a piece joins its grid. Null when no collar there is free. */
export function joinSpot(layout: BaseLayout, id: number, kind: PieceKind): { gx: number; gy: number; rot: number } | null {
  const home = layout.pieces.find((q) => q.id === id);
  if (!home) return null;
  const on = gridOf(layout, id);
  const mid = (p: Omit<Placed, 'id'>) => {
    const r = pieceRect(p);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  };
  const to = mid(home);
  let best: { gx: number; gy: number; rot: number } | null = null;
  let bestD = Infinity;
  for (let rot = 0; rot < PIECES[kind].shapes.length; rot++)
    for (const s of layout.validSpots(kind, rot)) {
      const at = { kind, ...s, rot };
      const c = mid(at);
      const d = Math.hypot(c.x - to.x, c.y - to.y);
      if (d >= bestD || !collarsOf(at).some((k) => on.has(layout.collarPartner(k)?.id ?? -1))) continue;
      bestD = d;
      best = { ...s, rot };
    }
  return best;
}

/** The same in words, for a room, a panel or Build: what is wrong, and the button that offers the cure. */
export function powerSays(save: SaveData, layout: BaseLayout, id: number): { text: string; label: string | null } | null {
  const fix = powerFix(save, layout, id);
  if (!fix) return null;
  const rate = layout.powerRate(id);
  const what = rate ? `Short of power: ${Math.round(rate * 100)}% speed` : 'No power';
  if (fix.coming) return { text: `${what}. More is being welded`, label: null };
  return fix.kind ? { text: what, label: `Add a ${PIECES[fix.kind].name.toLowerCase()}` } : { text: `${what}. ${STRONGER}`, label: null };
}
