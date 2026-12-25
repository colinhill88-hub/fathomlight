/**
 * Where the goal banner may sit indoors (P51, Dec 25, 2026: it lay over the signs that say which room is which).
 * The signs move with the camera, so no one place is always clear: this finds the nearest that is. No drawing here.
 */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Shift {
  dx: number;
  dy: number;
}

/** Air left round a sign. */
const GAP = 6;

const moved = (b: Box, s: Shift): Box => ({ x0: b.x0 + s.dx, y0: b.y0 + s.dy, x1: b.x1 + s.dx, y1: b.y1 + s.dy });
export const touches = (a: Box, b: Box): boolean => a.x0 < b.x1 + GAP && a.x1 > b.x0 - GAP && a.y0 < b.y1 + GAP && a.y1 > b.y0 - GAP;

/**
 * How far to move `home` so it covers nothing in `keep` and stays inside `area`. It stays where it is (`now`) while that
 * is clear, so it does not wander about. With no clear place at all it stays home.
 */
export function clearSpot(home: Box, keep: Box[], area: Box, now: Shift = { dx: 0, dy: 0 }): Shift {
  const ok = (s: Shift): boolean => {
    const b = moved(home, s);
    return b.x0 >= area.x0 && b.x1 <= area.x1 && b.y0 >= area.y0 && b.y1 <= area.y1 && !keep.some((k) => touches(b, k));
  };
  if (ok(now)) return now;
  // The nearest clear place always rests against something, or keeps the row or column it had.
  const xs = [0, area.x0 - home.x0, area.x1 - home.x1, ...keep.flatMap((k) => [k.x0 - GAP - home.x1, k.x1 + GAP - home.x0])];
  const ys = [0, area.y0 - home.y0, area.y1 - home.y1, ...keep.flatMap((k) => [k.y0 - GAP - home.y1, k.y1 + GAP - home.y0])];
  let best: Shift = { dx: 0, dy: 0 };
  let far = Infinity;
  for (const dx of xs) {
    for (const dy of ys) {
      const d = Math.hypot(dx, dy);
      if (d < far && ok({ dx, dy })) {
        best = { dx, dy };
        far = d;
      }
    }
  }
  return best;
}
