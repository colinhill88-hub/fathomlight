import { SEA_STEPS, seaSteps } from './sea';
import type { SaveData } from './state';

/**
 * Linnea's tail (Colin, Dec 24, 2026). An old net took it, long before the game starts. Axolotls grow
 * back what they lose, but only in healthy water, so hers never did. Each step the sea recovers
 * (src/game/sea.ts) grows a little of it: a bud after the first friend goes home, all of it when every
 * stretch is whole. It never shrinks. It is an old hurt and she is cheerful about it: never sad, never sore.
 *
 * Only rules and words live here, so scripts/test-tail.mjs can check them.
 */

/** How much of it there is at the first step. Below this it would be too small to notice. */
const BUD = 0.16;

/** 0 (none) to 1 (whole). */
export function tailGrown(save: SaveData): number {
  const n = seaSteps(save);
  return n <= 0 ? 0 : BUD + ((1 - BUD) * (n - 1)) / (SEA_STEPS - 1);
}

export type TailStage = 'none' | 'bud' | 'short' | 'long' | 'whole';
/** The steps each stage starts at. */
const STAGE_AT: [TailStage, number][] = [['whole', SEA_STEPS], ['long', 9], ['short', 4], ['bud', 1], ['none', 0]];
export function tailStage(save: SaveData): TailStage {
  const n = seaSteps(save);
  return STAGE_AT.find(([, at]) => n >= at)![0];
}

/** For the Collection's page about the sea. */
export const TAIL_NOTE: Record<TailStage, string> = {
  none: 'Linnea’s tail has not grown back. The water isn’t well enough yet.',
  bud: 'Linnea’s tail: a small bud.',
  short: 'Linnea’s tail: short, and it wiggles.',
  long: 'Linnea’s tail: nearly all there.',
  whole: 'Linnea’s tail: whole.',
};

const TOLD = 'tail-told';
const SAYS: Record<Exclude<TailStage, 'none'>, string[]> = {
  bud: ['Look! No, behind me. There’s a bud! It tickles.', 'You let one go home, and the water got a bit better, and so did I.'],
  short: ['It’s long enough to wiggle now. Watch!', 'The more of the sea wakes up, the faster it grows. I can feel it.'],
  long: ['I can steer again! I went round the kelp twice, just because I could.'],
  whole: ['It’s all here. Every bit of it, right to the tip.', 'You put the sea back, Kestrel. And the sea put me back.'],
};

/** Her tail, the first time Kestrel meets her. */
export const TAIL_HELLO = 'My tail? An old net had it, ages ago. It doesn’t hurt. It just never grew back.';

export interface TailTalk {
  lines: string[];
  /** Kept in the save's `tips` once said. */
  tips: string[];
  /** Her thank-you for the first friend sent home: the flare launcher. */
  gift?: true;
}

/**
 * What she has to say about it now, or null. Each stage is said once. If several passed since the last
 * talk she only says the newest. `hello` is the very first meeting.
 */
export function tailTalk(save: SaveData, hello: boolean): TailTalk | null {
  const told = save.tips.includes(TOLD);
  const stage = tailStage(save);
  // Saves that met her before she had this story hear it at the next talk, whatever has grown since.
  if (!told && (stage === 'none' || hello)) return { lines: [TAIL_HELLO], tips: [TOLD] };
  if (stage === 'none' || hello || save.tips.includes(`tail-${stage}`)) return null;
  const passed = STAGE_AT.filter(([s, at]) => s !== 'none' && seaSteps(save) >= at).map(([s]) => `tail-${s}`);
  const first = !save.tips.some((t) => t.startsWith('tail-') && t !== TOLD);
  return {
    lines: [...(told ? [] : [TAIL_HELLO]), ...SAYS[stage]],
    tips: [...new Set([...(told ? [] : [TOLD]), ...passed])].filter((t) => !save.tips.includes(t)),
    ...(first && !save.gear.includes('flare') ? { gift: true as const } : {}),
  };
}

export const TAIL_GIFT_LINE = 'Here, this is for you. It throws little lights, for the dark places. I don’t need it so much now.';
