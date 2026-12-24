/**
 * What a big machine tells the player: one short line as each round starts (its one
 * new rule), and, if a round drags on, exactly what to do. Controls are named for the
 * device in hand.
 */
export interface BossControls {
  net: string;
  jump: string;
  collect: string;
}

export interface BossMoment {
  boss: 'keeper' | 'warden';
  round: number;
  /** The keeper's shield is already off. */
  torn: boolean;
  /** Kestrel carries the grapple line. */
  grapple: boolean;
}

/** "throw the net", with its key or button where there is one to name (on a phone the button already says Net). */
const netIt = (k: BossControls): string => (k.net.toLowerCase() === 'net' ? 'throw the net' : `throw the net (${k.net})`);

export function roundLine(m: BossMoment, k: BossControls): string {
  if (m.boss === 'keeper') {
    if (m.round === 1) return `The Hull Keeper wakes. Jump its shockwave: the slam leaves its core open. Then ${netIt(k)}.`;
    if (m.round === 2) return 'It tears free, and its shield locks. Only a charge into a wall will crack it. Climb a ledge and let it run under you.';
    if (m.torn) return 'No shield left: its slams open the core again, and so do the walls.';
    return m.grapple
      ? `The cracked shield hangs by a glowing hinge. As it winds up, hold ${k.collect} to tear it off with the grapple.`
      : 'The cracked shield hangs by a glowing hinge. One more charge into a wall will tear it off.';
  }
  if (m.round === 1) return `The Array Warden is blind: it hunts by sound, and loses you when you stand still. Switch on a speaker, and while the Warden stands there listening, ${netIt(k)}.`;
  if (m.round === 2) return 'Now it charges at far-off noises. Jump over it, then lead it to another speaker.';
  return 'Now it smashes any speaker it reaches. Have the net ready the moment it gets there.';
}

export function hintLine(m: BossMoment, k: BossControls): string {
  if (m.boss === 'keeper') {
    if (m.round === 1) return `Press ${k.jump} as its hammer lands, then ${netIt(k)} while the core glows.`;
    if (m.round === 2) return `Stand far from it so it charges, climb to the high ledge (${k.jump} twice), and ${netIt(k)} once it hits the wall.`;
    if (!m.torn && m.grapple) return `Stay near, and while its arm is raised hold ${k.collect}: the grapple tears the shield off.`;
    if (!m.torn) return `Climb to the high ledge (${k.jump} twice) and let it charge into the wall.`;
    return `Press ${k.jump} as its hammer lands, then ${netIt(k)} while the core is open.`;
  }
  return `Hold ${k.collect} at a speaker to switch it on. When the Warden is right beside it, it hears nothing else: ${netIt(k)}.`;
}
