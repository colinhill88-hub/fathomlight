/**
 * P42: the tide at the river mouth, the giant's second trip. The sea there falls and comes back every few
 * minutes. High water is the same height as the surface at home (0), so it only ever falls from there.
 *
 * Only the rule lives here. It runs on the save's play time, so it stops with the game.
 */

/** How far the water falls, in world units. */
export const TIDE_FALL = 330;
/** Seconds it stands high, runs out, stands low and comes in. */
export const TIDE = { high: 50, ebb: 34, low: 50, flood: 34 } as const;
export const TIDE_CYCLE = TIDE.high + TIDE.ebb + TIDE.low + TIDE.flood;

export type TidePhase = keyof typeof TIDE;

/** Which part of the tide it is, how far through it (0..1), and the seconds left of it. */
export function tidePhase(seconds: number): { phase: TidePhase; t: number; left: number } {
  let s = ((seconds % TIDE_CYCLE) + TIDE_CYCLE) % TIDE_CYCLE;
  for (const phase of ['high', 'ebb', 'low', 'flood'] as const) {
    if (s < TIDE[phase]) return { phase, t: s / TIDE[phase], left: TIDE[phase] - s };
    s -= TIDE[phase];
  }
  return { phase: 'high', t: 0, left: TIDE.high };
}

/** How low the water is: 0 at high water, 1 at low water. */
export function tideLow(seconds: number): number {
  const { phase, t } = tidePhase(seconds);
  const ease = t * t * (3 - 2 * t);
  return phase === 'high' ? 0 : phase === 'ebb' ? ease : phase === 'low' ? 1 : 1 - ease;
}

/** The height of the water, in world units down from high water. */
export const seaLevel = (seconds: number): number => tideLow(seconds) * TIDE_FALL;

/** How hard the water runs: towards the sea (east, +1) as it falls, up the river (west, -1) as it comes in, 0 while it stands. */
export function tideRun(seconds: number): number {
  const { phase, t } = tidePhase(seconds);
  const push = 4 * t * (1 - t);
  return phase === 'ebb' ? push : phase === 'flood' ? -push : 0;
}
