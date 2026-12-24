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

/** "Throw the net", with its key or button where there is one to name (on a phone the button already says Net). */
const netIt = (k: BossControls): string => (k.net.toLowerCase() === 'net' ? 'Throw the net' : `Throw the net (${k.net})`);

export function roundLine(m: BossMoment, k: BossControls): string {
  if (m.boss === 'keeper') {
    if (m.round === 1) return 'The Hull Keeper takes you for rust. It has a switch on its back. Let it charge into a wall, and its claw will jam there long enough to reach it.';
    if (m.round === 2) return `One off, two to go. Now it brakes before the walls. ${netIt(k)} round its legs as it charges, and it can't.`;
    if (m.torn) return 'There is the last switch, on its chest. Jump its shockwave: the slam leaves its hammer stuck in the deck.';
    return m.grapple
      ? `The last switch is on its chest, behind that loose shield. As its arm goes up, hold ${k.collect} to tear the shield off with the grapple.`
      : 'The last switch is on its chest, behind that loose shield. One more charge into a wall will knock the shield off.';
  }
  if (m.round === 1) return "The Array Warden is blind and nearly out of charge, and it can't find its dock at the far end. It goes to whatever it hears. The speakers still work.";
  if (m.round === 2) return "It's following the sound! Now it charges at footsteps, and knocks over each speaker it reaches. Get past it and keep calling.";
  return 'The dock is just ahead, and no speaker stands past it. Get to the far side and make the noise yourself.';
}

export function hintLine(m: BossMoment, k: BossControls): string {
  if (m.boss === 'keeper') {
    if (m.round === 1) return `Stand far from it so it charges, and climb to the high ledge (${k.jump} twice). Once it hits the wall, run up behind it and hold ${k.collect}.`;
    if (m.round === 2) return `From the high ledge, ${netIt(k).replace('Throw', 'throw')} as it comes at you. Once it is jammed, hold ${k.collect} at the switch on its back.`;
    if (!m.torn && m.grapple) return `Stay near, and while its arm is raised hold ${k.collect}: the grapple tears the shield off.`;
    if (!m.torn) return `Climb to the high ledge (${k.jump} twice) and let it charge into the wall.`;
    return `Stay close. Press ${k.jump} as its hammer lands, then hold ${k.collect} in front of it while the hammer is stuck.`;
  }
  if (m.round === 1) return `Hold ${k.collect} at a speaker to switch it on. Beside one the Warden hears nothing else, so that is the time to jump over it.`;
  if (m.round === 2) return `Switch on the next speaker along (hold ${k.collect}) before it comes back for you. It can't hear one from the other end of the gallery.`;
  return `Stand past the dock, not too far, and run or jump (${k.jump}). It comes to the sound and settles in.`;
}
