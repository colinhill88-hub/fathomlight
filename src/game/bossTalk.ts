/**
 * What a boss fight tells the player: one short line as each round starts
 * (its one new rule), and, if a round drags on, exactly what to do. Controls
 * are named for the device in hand.
 */
export interface BossControls {
  shoot: string;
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

/** "shoot", with its key or button where there is one to name ("shoot (X)"; on a phone the button already says Shoot). */
const shootIt = (k: BossControls): string => (k.shoot.toLowerCase() === 'shoot' ? 'shoot' : `shoot (${k.shoot})`);

export function roundLine(m: BossMoment, k: BossControls): string {
  if (m.boss === 'keeper') {
    if (m.round === 1) return `The Hull Keeper wakes. Jump its shockwave: the slam leaves its core open. Then ${shootIt(k)}.`;
    if (m.round === 2) return 'Its shield locks over the core. Only a charge into a wall will crack it. Climb a ledge and let it run under you.';
    if (m.torn) return 'No shield left: its slams open the core again, and so do the walls.';
    return m.grapple
      ? `The cracked shield hangs by a glowing hinge. As it winds up, hold ${k.collect} to tear it off with the grapple.`
      : 'The cracked shield hangs by a glowing hinge. One more charge into a wall will tear it off.';
  }
  if (m.round === 1) return `The Array Warden is blind: it hunts by sound, and loses you when you stand still. Switch on a speaker, wait for the Warden to reach it, then ${shootIt(k)}.`;
  if (m.round === 2) return 'Now it charges at far-off noises. Jump over it, then lead it to another speaker.';
  return 'Now it smashes any speaker it reaches. Be ready to shoot the moment it gets there.';
}

export function hintLine(m: BossMoment, k: BossControls): string {
  if (m.boss === 'keeper') {
    if (m.round === 1) return `Press ${k.jump} as its hammer lands, then ${shootIt(k)} at the glowing core.`;
    if (m.round === 2) return `Stand far from it so it charges, climb to the high ledge (${k.jump} twice), and ${shootIt(k)} when it hits the wall.`;
    if (!m.torn && m.grapple) return `Stay near, and while its arm is raised hold ${k.collect}: the grapple tears the shield off.`;
    if (!m.torn) return `Climb to the high ledge (${k.jump} twice) and let it charge into the wall.`;
    return `Press ${k.jump} as its hammer lands, then ${shootIt(k)} at the open core.`;
  }
  return `Hold ${k.collect} at a speaker to switch it on. When the Warden is right beside it, ${shootIt(k)}: the speaker blows and its core opens. Then shoot that.`;
}
