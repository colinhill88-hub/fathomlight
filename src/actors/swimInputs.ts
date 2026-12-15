import type { KestrelAction } from './kestrelMotion';

/**
 * P05: the diver's free-swim inputs, shared by Earth and Europa.
 * Each planet supplies its own context and states its overrides explicitly;
 * the rules for drive, gating, action and current live only here.
 */

/** Swim tuning both planets read. Change a value once and it reaches both. */
export const SWIM = {
  /** The Choir's slipstream speeds free swimming on every world. */
  slipstream: 1.22,
  /** Earth only: acclimated after the Sanctum (passed in as `speed`). */
  acclimated: 1.15,
  /** Water flow (units/s) that turns Kestrel's fins fully with the current. */
  currentFull: 65,
};

/** The controls a free swim reads (a subset of the input state). */
export interface SwimControls {
  moveX: number;
  moveY: number;
  boost: boolean;
  lamp: boolean;
  scan: boolean;
  collect: boolean;
  board: boolean;
  flare: boolean;
}

export interface SwimContext {
  inControl: boolean;
  /** A menu or panel holds the controls. */
  suspended: boolean;
  s: SwimControls;
  /** Thruster tier (0: none). */
  thruster: number;
  slipstream: boolean;
  /** Planet override: an extra speed multiplier (Earth: acclimation). */
  speed?: number;
  /** Planet override: local actions that make the diver busy (Earth: dart). */
  busy?: boolean;
  /** Planet override: local states that hold off free swimming (Earth: peek). */
  hold?: boolean;
}

export interface SwimDrive {
  moveX: number;
  moveY: number;
  boost: boolean;
  lamp: boolean;
  /** Gates the surface reaction in Diver.update. */
  freeSwimming: boolean;
}

/** Controls already acting on the diver, on every planet. */
const occupied = (c: SwimContext): boolean =>
  !c.inControl || c.suspended || c.s.collect || c.s.board || c.s.flare || !!c.busy;

/** Movement, thrust, lamp and free-swim gating for Diver.update. */
export function swimDrive(c: SwimContext): SwimDrive {
  const mult = (c.slipstream ? SWIM.slipstream : 1) * (c.speed ?? 1);
  return {
    moveX: c.inControl ? c.s.moveX * mult : 0,
    moveY: c.inControl ? c.s.moveY * mult : 0,
    boost: c.inControl && c.s.boost && c.thruster > 0,
    lamp: c.inControl && c.s.lamp,
    freeSwimming: !occupied(c) && !c.hold && !c.s.boost && !c.s.scan,
  };
}

/** The pose action the controls ask for (grapple is Earth's own and overrides). */
export function swimAction(c: SwimContext, grapple = false): KestrelAction {
  if (grapple) return 'grapple';
  return occupied(c) ? 'busy' : c.s.scan ? 'scan' : 'free';
}

/** Visual current (-1..1) along the diver's facing, from a flow speed in units/s. */
export function visualCurrentOf(flowX: number, facing: number): number {
  return Math.max(-1, Math.min(1, (flowX * facing) / SWIM.currentFull));
}

/** The water state a diver carries between frames. */
export interface WaterState {
  current: { x: number; y: number };
  visualCurrent: number;
  visualTarget: { id: string; x: number; y: number } | null;
  visualAction: KestrelAction;
}

/** Clear current, target and action when the diver changes worlds, so nothing carries over. */
export function resetWaterState(d: WaterState): void {
  d.current.x = d.current.y = 0;
  d.visualCurrent = 0;
  d.visualTarget = null;
  d.visualAction = 'free';
}
