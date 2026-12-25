/**
 * The two big machines' puzzles, three steps each (run from test-progression.mjs). They run on
 * the real maps through the game's own loop (Interior.update with the drawing
 * stubbed out, and the real CombatLayer), so the movement, ledges, crates and
 * Collect prompts are the ones played. The scripted player only walks, creeps,
 * jumps, throws the net and holds Collect.
 */
import assert from 'node:assert/strict';

const DT = 1 / 60;
const T = 40;

export async function runBossChecks(server) {
  const load = (p) => server.ssrLoadModule(p);
  const combat = await load('/src/game/combat.ts');
  const foesMod = await load('/src/game/foes.ts');
  const talk = await load('/src/game/bossTalk.ts');
  const { Interior, GRAVITY, JUMP_V } = await load('/src/interior/interior.ts');
  const { CombatLayer } = await load('/src/interior/combatLayer.ts');
  const { ENGINE_MAP, ENGINE_OPTS, engineLayout } = await load('/src/interior/engineRoom.ts');
  const { FULMAR_MAP, FULMAR_OPTS, fulmarLayout } = await load('/src/interior/fulmar.ts');
  const { BOSS, KEEPER, SPEAKER, WARDEN, KEEPER_BEATEN } = combat;

  /** A level as the game runs it, minus the pictures. */
  function level(map, opts, layout, { grapple = true, wide = false, asleep = false, taken = [], at } = {}) {
    const walker = { x: 0, y: 0, vx: 0, vy: 0, face: 1, onGround: true, pose: 'stand', view: { alpha: 1 }, guard: 0, aim: 0, aiming: 0, tumble: 0, spear: 'back', working: 0, visorTarget: 1, breakerPull: 0, hangTo: null, climbPhase: 0 };
    const room = Object.assign(Object.create(Interior.prototype), {
      active: true, map, W: map[0].length, H: map.length, walker, state: { breakers: [], taken: [] }, opts: { ...opts, powered: true }, hooks: null,
      broken: new Set(), crates: new Map(), spots: [], anchors: [], vents: [], ride: null, grapple: null, climbing: false, canGrapple: grapple,
      time: 0, jumpWas: false, collectWas: false, lampWas: false, lampOn: false, progress: 0, holdKey: '', needRelease: false, label: null,
      sprinting: false, coyote: 0, buffer: 0, dropTimer: 0, flingT: 0, fallFrom: 0, lastSafe: { x: 0, y: 0 },
      redrawState() {}, render() {},
    });
    const game = { room, walker, section: { taken: [...taken] }, home: [], rounds: [], hints: [], cues: [], hurts: [], beaten: 0, seconds: 0 };
    walker.hand = () => ({ x: walker.x + walker.face * 20, y: walker.y - 60 });
    const layer = new CombatLayer(room, layout, () => game.section, {
      cue: (c) => game.cues.push(c),
      hurt: (attack, result) => game.hurts.push({ attack, result, t: game.seconds }),
      lamp: () => {},
      keeperBeaten: () => {
        game.beaten++;
        game.section.taken.push(KEEPER_BEATEN);
        room.state.taken.push(KEEPER_BEATEN);
      },
      round: (n, boss, torn) => game.rounds.push({ n, boss, torn }),
      hint: (n, boss, torn) => game.hints.push({ n, boss, torn, t: game.seconds }),
      mend: (kind, id) => !!game.home.push({ kind, id }),
      asleep,
    });
    room.opts.combat = layer;
    layer.wide = wide;
    game.layer = layer;
    game.boss = () => layer.field.foes.find((f) => f.kind === 'keeper');
    game.put = (x, y) => Object.assign(walker, { x, y, vx: 0, vy: 0, onGround: true });
    if (at) game.put(at.x, at.y);
    game.tick = (inp = {}) => {
      room.update(DT, { moveX: 0, moveY: 0, jump: false, collect: false, lamp: false, ...inp }, false);
      game.seconds += DT;
    };
    game.run = (secs, each) => {
      for (let t = 0; t < secs; t += DT) {
        const inp = each?.(t) ?? {};
        if (inp === 'stop') return true;
        game.tick(inp);
      }
      return false;
    };
    return game;
  }

  const eLay = engineLayout();
  const fLay = fulmarLayout();
  const engine = (o) => level(ENGINE_MAP, ENGINE_OPTS, eLay, o);
  const fulmar = (o) => level(FULMAR_MAP, FULMAR_OPTS, fLay, o);
  const FLOOR = 11 * T;
  const DECK = 9 * T;
  const col = (c) => c * T + T / 2;

  // ---- The rooms ----
  {
    const h = eLay.spawns.find((s) => s.kind === 'keeper');
    assert.deepEqual(h.arena, [41 * T, 63 * T], 'The keeper has the room between its door frame and its store shutter');
    const k = fLay.spawns.find((s) => s.kind === 'keeper');
    assert.equal(k.boss, 'warden');
    assert.deepEqual(k.arena, [73 * T, 119 * T], 'The warden has the array room, door to lift gate');
    const xs = fLay.speakers.map((s) => s.x);
    assert.equal(xs.length, 3, 'Three speakers');
    assert.ok(xs[0] < xs[1] && xs[1] < xs[2], 'in order along the gallery');
    assert.ok(fLay.dock.x > xs[2] + 5 * T && k.arena[1] - fLay.dock.x > 6 * T, 'The dock is past the last one, with room to stand beyond it');
    assert.ok(xs[1] - xs[0] <= SPEAKER.carry && xs[2] - xs[1] <= SPEAKER.carry, 'Each speaker can be heard from the one before');
    assert.ok(xs[2] - k.x > SPEAKER.carry, 'but the last not from where the warden starts');
    assert.ok(k.x > xs[0] && k.x < xs[1], 'It starts between the first two: there is a way to draw it back and slip by');
    assert.ok([...fLay.speakers, fLay.dock, k].every((s) => s.y === DECK), 'all on the array deck');
    assert.ok('c '.includes(FULMAR_MAP[8][fLay.dock.x / T - 2.5]) && !fLay.spawns.some((s) => s.kind === 'drone' && s.x >= k.arena[0] && s.y <= DECK), 'No drone watches the warden room');
    assert.equal(ENGINE_MAP[10][col(50) / T - 0.5], '3');
    for (const map of [ENGINE_MAP, FULMAR_MAP]) map.forEach((row, r) => [...row].forEach((ch, c) => ch === 'c' && assert.ok('c#='.includes(map[r + 1]?.[c]), `The crate at ${c},${r} stands on something`)));
    assert.ok([KEEPER.windSlam, KEEPER.windCharge, KEEPER.windMin, WARDEN.smashAfter].every((w) => w >= 0.8), 'Every wind-up is at least 0.8 s');
    for (const base of [KEEPER.windSlam, KEEPER.windCharge]) assert.ok(foesMod.windTime({ shield: 'gone' }, base) >= 0.8 && foesMod.windTime({ shield: 'gone' }, base) < base);
  }

  // ---- The ledges: reached by two real jumps, over the charge; a jump from the floor isn't ----
  for (const side of [{ step: 44, perch: 47, under: 47, dir: 1 }, { step: 61, perch: 58, under: 57, dir: -1 }]) {
    const g = engine({ at: { x: col(side.step), y: FLOOR } });
    g.section.taken.push(KEEPER_BEATEN);
    g.layer.begin();
    g.run(1, (t) => ({ jump: t < 0.4 }));
    assert.equal(g.walker.y, FLOOR - 2 * T, 'A jump from the floor reaches the step');
    g.run(1, (t) => ({ jump: t < 0.4, moveX: t < 0.4 && Math.abs(g.walker.x - col(side.perch)) > 12 ? side.dir * 0.6 : 0 }));
    assert.equal(g.walker.y, FLOOR - 3 * T, 'and a second one the high perch');
    const h = engine({ at: { x: col(side.under), y: FLOOR } });
    h.section.taken.push(KEEPER_BEATEN);
    h.layer.begin();
    let top = FLOOR;
    h.run(1, (t) => { top = Math.min(top, h.walker.y); return { jump: t < 0.5 }; });
    assert.ok(top > FLOOR - 3 * T && top < FLOOR - 100, `A floor jump peaks ${FLOOR - top} up: short of the perch`);
    assert.ok(FLOOR - top < KEEPER.chargeHeight, 'and cannot clear a charge');
    assert.equal(h.walker.y, FLOOR, 'so from under the perch alone it lands on the floor');
  }
  assert.ok((JUMP_V * JUMP_V) / (2 * GRAVITY) < 3 * T && 3 * T >= KEEPER.chargeHeight);

  /** Put one at a step of its puzzle. */
  const setRound = (f, round) => {
    f.round = round;
    f.told = round;
    if (!f.boss) f.shield = round === 3 ? 'loose' : 'up';
  };
  const wake = (g, f) => { g.tick(); assert.notEqual(f.state, 'idle'); };
  const charge = (f, face) => Object.assign(f, { state: 'charge', t: 0, face });

  // ---- A charge passes under a perch, smashes crates on the way and jams in the wall ----
  {
    const g = engine({ at: { x: col(47), y: FLOOR - 3 * T } });
    const f = g.boss();
    f.x = col(60);
    wake(g, f);
    charge(f, -1);
    assert.equal(g.room.solidAt(col(58), FLOOR - 10), true);
    assert.equal(g.room.solidAt(col(48), FLOOR - 10), true);
    g.run(3, () => (f.state === 'stuck' ? 'stop' : {}));
    assert.equal(f.state, 'stuck', 'The charge ends on the wall');
    assert.ok(f.x >= 41 * T + KEEPER.halfW && f.x < 41 * T + KEEPER.halfW + 10, 'at the door frame');
    assert.equal(g.room.solidAt(col(58), FLOOR - 10) || g.room.solidAt(col(48), FLOOR - 10), false, 'both crates smashed');
    assert.equal(g.cues.filter((c) => c === 'crate').length, 2);
    assert.equal(g.hurts.length, 0, 'and it passed under him');
    // Its back is to the room: the switch is thrown from there, on the floor, and close.
    assert.equal(g.layer.act(g.walker), null, 'Not from up on the ledge');
    g.put(f.x + 200, FLOOR);
    assert.equal(g.layer.act(g.walker), null, 'nor from across the room');
    g.put(f.x + 80, FLOOR);
    assert.equal(g.layer.act(g.walker)?.label, 'Throw the first switch');
    g.run(1, (t) => ({ collect: f.round === 1 }));
    assert.equal(f.round, 2);
    assert.ok(g.cues.includes('pull') && g.cues.includes('keeperRoar'), 'It shudders and shoves him clear');
    assert.equal(g.hurts.length, 0, 'No harm in it');
  }

  // ---- The net slides off it, except round its legs as it charges in step 2 ----
  for (const wide of [false, true]) {
    const g = engine({ wide, at: { x: col(46), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    const throwAt = (state) => {
      Object.assign(f, { x: g.walker.x + 220, state, t: 0, rest: 9, hold: 9 });
      g.cues.length = 0;
      g.layer.throwNet();
      g.run(0.7, () => (g.cues.includes('slip') || g.cues.includes('caught') ? 'stop' : {}));
      g.run(0.7);
      return g.cues.includes('caught');
    };
    for (const state of ['walk', 'stuck', 'recover']) assert.equal(throwAt(state), false, `Step 1, ${state}: it slides off`);
    assert.equal(f.round, 1, 'and a net alone never moves the puzzle on');
    setRound(f, 2);
    assert.equal(throwAt('walk'), false);
    assert.equal(throwAt('windCharge'), true, `Step 2, leaning back to charge: round its legs (wide ${wide})`);
  }

  // ---- Step 2: it brakes short of a wall, unless its legs are in the net ----
  for (const net of [false, true]) {
    const g = engine({ at: { x: col(47), y: FLOOR - 3 * T } });
    const f = g.boss();
    f.x = col(60);
    wake(g, f);
    setRound(f, 2);
    charge(f, -1);
    g.run(3, () => {
      if (net && !f.tripped && f.state === 'charge') g.layer.throwNet();
      return f.state === 'brake' || f.state === 'stuck' ? 'stop' : {};
    });
    assert.equal(f.state, net ? 'stuck' : 'brake', net ? 'Netted from the ledge, it slides into the wall' : 'It pulls up short');
    if (net) {
      assert.ok(f.hold > KEEPER.wallStuck, 'and is stuck for longer');
      g.run(KEEPER.netStuck + 0.2);
      assert.ok(!f.tripped && f.netT < 0 && f.round === 2, 'Left alone, it kicks the net off, and nothing is lost');
    } else {
      g.run(KEEPER.brake + 0.1);
      assert.ok(f.x > 41 * T + KEEPER.halfW + 40, 'clear of the wall');
      assert.ok(g.cues.includes('keeperBrake') && !g.cues.includes('keeperWall'));
    }
  }

  // ---- Knocked over: he sits a moment, then has time to get clear. Nothing else is lost. ----
  {
    const g = engine({ at: { x: col(55), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    f.x = col(57);
    f.state = 'windSlam';
    f.t = 0;
    g.run(3, () => (g.hurts.length ? 'stop' : {}));
    assert.deepEqual(g.hurts.map((h) => h.result), ['hit']);
    f.state = 'walk';
    f.rest = 99;
    g.run(0.45);
    const sat = g.walker.x;
    g.run(combat.TUMBLE - 0.62, () => ({ moveX: -1, jump: true }));
    assert.ok(Math.abs(g.walker.x - sat) < 12 && g.walker.tumble > 0.8, `Sat down, he goes nowhere (${g.walker.x - sat}, ${g.walker.tumble})`);
    g.run(0.7, () => ({ moveX: -1 }));
    assert.ok(g.walker.x < sat - 40, 'and then he is up and away');
    assert.ok(combat.HURT_GRACE > combat.TUMBLE + 0.8, 'with a moment when nothing can knock him over again');
  }

  // ---- Slams open nothing before the end; kept close it charges after two anyway. A perfect brace turns it round. ----
  {
    const g = engine({ at: { x: col(50), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    f.x = col(52);
    f.rest = 0;
    let slams = 0;
    let was = f.state;
    const charged = g.run(8, () => {
      if (f.state === 'windCharge') return 'stop';
      if (f.state === 'slam' && was !== 'slam') slams++;
      was = f.state;
      assert.ok(f.state !== 'stuck' && f.state !== 'stagger', 'A slam opens nothing yet');
      g.walker.x = f.x - 120;
      return {};
    });
    assert.equal(slams, KEEPER.slamsThenCharge);
    assert.ok(charged, 'Kept close, it charges after two slams anyway');
    for (const perfect of [false, true]) {
      const b = engine({ at: { x: col(45), y: FLOOR } });
      const k = b.boss();
      wake(b, k);
      k.state = 'windCharge';
      k.t = 0;
      b.run(3, () => (k.state === 'stagger' || (k.state === 'recover' && k.t > 0.1) ? 'stop' : { moveY: !perfect || (k.state === 'charge' && Math.abs(k.x - b.walker.x) < 130) ? 1 : 0, moveX: k.state === 'windCharge' ? (k.x > b.walker.x ? 0.2 : -0.2) : 0 }));
      assert.equal(k.state, perfect ? 'stagger' : 'recover', perfect ? 'A perfect brace knocks it round' : 'A plain brace opens nothing');
      assert.ok(!b.hurts.some((h) => h.result === 'hit'));
      if (!perfect) continue;
      b.run(KEEPER.stagger - 0.3, () => (k.round === 2 ? 'stop' : b.layer.act(b.walker) ? { collect: true } : { moveX: k.x > b.walker.x ? 1 : -1 }));
      assert.equal(k.round, 2, 'and there is time to throw the switch on its back');
    }
  }

  // ---- In its doorway it backs off and charges; once he has gone it walks back to its post (player J, Dec 25) ----
  {
    const g = engine({ at: { x: col(50), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    const gap = f.arena[0] + 24;
    g.put(gap, FLOOR);
    f.x = f.arena[0] + KEEPER.halfW + 2;
    f.rest = 0;
    let swings = 0, was = f.state;
    const came = g.run(8, () => {
      if (f.state === 'windSlam' && was !== 'windSlam') swings++;
      was = f.state;
      if (f.state === 'charge') return 'stop';
      // He holds his ground in the gap, however it shoves.
      g.walker.x = gap;
      return {};
    });
    assert.ok(came && f.x - g.walker.x > 150, `It makes room, then charges (${f.state}, ${Math.round(f.x)} / ${Math.round(g.walker.x)})`);
    assert.equal(swings, 0, 'and never swings at its own door frame');
    // Back out through the door while it stands there: the way in is free again.
    f.x = f.arena[0] + KEEPER.halfW + 2;
    f.state = 'walk';
    g.run(8, () => { g.put(f.arena[0] - 60, FLOOR); return {}; });
    assert.equal(f.state, 'idle');
    assert.ok(Math.abs(f.x - f.homeX) < 20, `It is back at its post (${Math.round(f.x)} / ${Math.round(f.homeX)})`);
  }

  // ---- A slam shakes a ledge in reach: stand and be hit, jump and be safe ----
  for (const jumping of [false, true]) {
    const g = engine({ at: { x: col(47), y: FLOOR - 3 * T } });
    const f = g.boss();
    f.x = col(49);
    wake(g, f);
    f.state = 'windSlam';
    f.t = 0;
    g.run(1.5, () => ({ jump: jumping && f.state === 'windSlam' && f.t > KEEPER.windSlam - 0.15 }));
    assert.equal(g.hurts.some((h) => h.attack === 'slam'), !jumping, jumping ? 'In the air it misses him' : 'No safe perch');
  }

  // ---- Step 3: the grapple tears the shield off, or a wall does; then a slam leaves its hammer stuck ----
  {
    const g = engine({ at: { x: col(49), y: FLOOR } });
    const f = g.boss();
    f.x = col(56);
    wake(g, f);
    setRound(f, 3);
    f.state = 'walk';
    f.rest = 9;
    g.tick();
    assert.equal(g.layer.act(g.walker), null, 'No prompt while it just walks');
    f.state = 'windSlam';
    f.t = 0;
    g.room.canGrapple = false;
    assert.equal(g.layer.act(g.walker), null, 'No prompt without the grapple');
    g.room.canGrapple = true;
    assert.equal(g.layer.act(g.walker)?.label, 'Tear the shield off');
    g.run(0.5, () => ({ collect: true }));
    assert.equal(f.shield, 'gone');
    assert.ok(g.cues.includes('tear'));
    assert.deepEqual(g.rounds.at(-1), { n: 3, boss: 'keeper', torn: true }, 'The last switch is pointed out');
    f.state = 'walk';
    f.rest = 0;
    g.walker.x = f.x - 100;
    g.run(3, () => (f.state === 'stuck' ? 'stop' : { jump: f.state === 'windSlam' && f.t > 0.7 }));
    assert.equal(f.state, 'stuck', 'Its hammer sticks in the deck');
    g.run(2, () => (f.dead ? 'stop' : g.layer.act(g.walker) ? { collect: true } : { moveX: f.x > g.walker.x ? 1 : -1 }));
    assert.ok(f.dead && g.beaten === 1, 'The last switch sends it to sleep');
  }
  for (const grapple of [false, true]) {
    const g = engine({ grapple, at: { x: col(47), y: FLOOR - 3 * T } });
    const f = g.boss();
    f.x = col(60);
    wake(g, f);
    setRound(f, 3);
    f.state = 'slam';
    f.t = 0;
    g.run(0.5);
    assert.equal(f.state, 'recover', 'With its shield on, a slam opens nothing');
    charge(f, -1);
    g.run(3, () => (f.state !== 'charge' ? 'stop' : {}));
    assert.equal(f.shield, 'gone', `A wall knocks it off, and it no longer brakes (grapple ${grapple})`);
    assert.equal(f.state, 'dazed');
    g.put(f.x + 80, FLOOR);
    assert.equal(g.layer.act(g.walker), null, 'There is nothing left to throw on its back');
  }

  // ---- The scripted players ----
  /** Jump when the hammer is about to land within reach, or a shockwave is nearly here. */
  const dodge = (g, f) => {
    const w = g.walker;
    if (!w.onGround) return w.vy < 0;
    if (f.state === 'windSlam' && f.t > foesMod.windTime(f, KEEPER.windSlam) - 0.12 && Math.abs(w.x - f.x) < KEEPER.slamRange + 60) return true;
    return w.y >= f.y - 1 && g.layer.field.waves.some((v) => (w.x - v.x) * v.dir > 0 && Math.abs(w.x - v.x) < 70);
  };
  const toward = (g, x, k = 1) => (Math.abs(x - g.walker.x) < 10 ? 0 : x > g.walker.x ? k : -k);

  function solveKeeper({ grapple, wide }) {
    const lamp = eLay.lamps[2];
    const g = engine({ grapple, wide, at: { x: lamp.x, y: lamp.y } });
    const f = g.boss();
    const sides = [{ step: col(44), perch: col(47) }, { step: col(61), perch: col(58) }];
    let side = null;
    g.run(240, () => {
      const w = g.walker;
      if (f.dead) return 'stop';
      const act = g.layer.act(w);
      if (act) return { collect: true };
      const jump = dodge(g, f);
      // Stuck: down off the ledge and up behind it (or in front, for the last).
      if (f.state === 'stuck' || f.state === 'stagger') {
        side = null;
        return { moveX: toward(g, f.x + (f.round < 3 ? -f.face : f.face) * 76), jump: w.onGround && w.y >= FLOOR - 2 ? jump : false };
      }
      const wantsPerch = f.round < 3 || (f.shield === 'loose' && !grapple);
      if (wantsPerch) {
        const charging = f.state === 'windCharge' || f.state === 'charge';
        if (f.round === 2 && charging && !f.tripped && w.y < FLOOR - 2 * T - 2) g.layer.throwNet();
        // Stood close it only slams: give it room first, then get up high. Cornered, climb the step and go over it.
        const far = w.x < f.x ? f.arena[0] + 30 : f.arena[1] - 30;
        if (!charging && Math.abs(w.x - f.x) < KEEPER.chargeFrom + 20 && Math.abs(w.x - far) > 150) {
          side = null;
          const move = toward(g, far);
          const blocked = w.onGround && move !== 0 && g.room.solidAt(w.x + Math.sign(move) * 40, w.y - 10);
          return { moveX: move, jump: jump || (blocked && !g.room.jumpWas) };
        }
        side ??= Math.abs(w.x - sides[0].step) < Math.abs(w.x - sides[1].step) ? sides[0] : sides[1];
        // No time to climb: a brace held early is a plain one (safe, but no opening).
        const late = f.state === 'charge' || (f.state === 'windCharge' && f.t > 0.4);
        if (late && w.y > FLOOR - 2 && Math.abs(w.x - side.step) > 90) return { moveY: 1, moveX: (f.x > w.x ? 1 : -1) !== w.face ? (f.x > w.x ? 0.2 : -0.2) : 0 };
        if (w.y <= FLOOR - 3 * T + 1) return { jump };
        if (w.y === FLOOR - 2 * T && w.onGround) return { jump: !g.room.jumpWas, moveX: toward(g, side.perch, 0.6) };
        if (!w.onGround) return { jump: w.vy < 0, moveX: toward(g, w.y < FLOOR - 2 * T - 4 ? side.perch : side.step, 0.6) };
        const there = Math.abs(w.x - side.step) < 16;
        return { jump: there ? !g.room.jumpWas : jump, moveX: toward(g, side.step) };
      }
      // The last one: keep near, jump the slams, and tear the shield off as its arm goes up.
      if (w.onGround && w.y < FLOOR - 2) return { moveX: w.x < col(52) ? 1 : -1 };
      return { jump, moveX: toward(g, f.x + (w.x < f.x ? -130 : 130)) };
    });
    return { g, f };
  }

  const times = {};
  for (const [name, o] of [['keeper, grapple', { grapple: true, wide: false }], ['keeper, no grapple', { grapple: false, wide: false }], ['keeper, wide net', { grapple: true, wide: true }]]) {
    const { g, f } = solveKeeper(o);
    assert.ok(f.dead, `${name}: asleep (step ${f.round}, ${f.state}, shield ${f.shield}, at ${Math.round(g.walker.x)},${g.walker.y}, it ${Math.round(f.x)}, hurt ${g.hurts.map((h) => h.attack)})`);
    assert.equal(g.beaten, 1);
    assert.deepEqual(g.rounds.map((r) => `${r.n}${r.torn ? 't' : ''}`), ['1', '2', '3', '3t'], `${name}: every step is told once`);
    assert.equal(g.cues.filter((c) => c === 'pull').length, 3, 'Three switches');
    assert.ok(g.cues.includes('caught') && g.cues.includes('tear'), `${name}: the net and the shield both had their turn`);
    times[name] = `${g.seconds.toFixed(1)} s, knocked over ${g.hurts.filter((h) => h.result === 'hit').length}`;
    // It comes home: he walks off, and it walks along behind.
    g.run(2);
    const inward = f.x > col(52) ? -1 : 1;
    g.put(f.x + inward * 80, FLOOR);
    assert.equal(g.layer.act(g.walker)?.label, 'Bring it home');
    g.run(2.5, () => (g.home.length ? 'stop' : { collect: true }));
    assert.deepEqual(g.home, [{ kind: 'keeper', id: f.id }]);
    assert.ok(g.layer.field.friends.includes(f) && !f.dead && !g.boss());
    const from = f.x;
    g.run(4, () => ({ moveX: inward, jump: g.room.solidAt(g.walker.x + inward * 40, g.walker.y - 10) && !g.room.jumpWas }));
    assert.ok((f.x - from) * inward > 150 && Math.abs(f.x - g.walker.x) < 700, 'It follows him');
    assert.equal(g.hurts.filter((h) => h.t > g.seconds - 4).length, 0);
  }

  /** The warden's puzzle, as a careful player goes about it: draw it back, slip by, call it along, be the noise. */
  function leadWarden({ sprint = false } = {}) {
    const g = fulmar({ at: { x: col(74), y: DECK } });
    const f = g.boss();
    const field = g.layer.field;
    const [a, b, c] = field.speakers;
    const dock = field.dock;
    const pace = sprint ? 1 : 0.5;
    g.run(300, (t) => {
      const w = g.walker;
      if (f.dead) return 'stop';
      const jump = dodge(g, f);
      if (jump) return { jump, moveX: !w.onGround ? toward(g, dock.x + 120) : 0 };
      // Go to a speaker and switch it on (vaulting the warden if it stands between).
      const go = (x) => {
        const inWay = (f.x - w.x) * (x - w.x) > 0 && Math.abs(f.x - w.x) < 95;
        if (!w.onGround) return { jump: w.vy < 0, moveX: toward(g, x) };
        const crate = g.room.solidAt(w.x + Math.sign(x - w.x) * 34, w.y - 10);
        return { moveX: toward(g, x, inWay || f.rapt ? 1 : pace), jump: (inWay || crate) && !g.room.jumpWas };
      };
      const on = (s) => (Math.abs(w.x - s.x) < 36 ? { collect: true } : go(s.x));
      const next = f.round === 1 ? b : c;
      if (f.round < 3) {
        // He is past it: call it. It is in the way: draw it back first.
        if (w.x > f.x + 60 || f.rapt) return next.state === 'idle' ? on(next) : go(next.x + 170);
        if (a.state === 'idle' && f.round === 1) return on(a);
        return a.state === 'blare' ? {} : go(next.x);
      }
      // Past the dock, and make a noise: up and down on the spot.
      if (w.x < dock.x + 90) return go(dock.x + 130);
      return { jump: t % 0.9 < 0.3 };
    });
    return { g, f };
  }
  for (const [name, o] of [['warden, creeping', {}], ['warden, running', { sprint: true }]]) {
    const { g, f } = leadWarden(o);
    assert.ok(f.dead, `${name}: docked (step ${f.round}, ${f.state} at ${Math.round(f.x)}, him ${Math.round(g.walker.x)}, hurt ${g.hurts.map((h) => h.attack)})`);
    assert.equal(f.x, fLay.dock.x);
    assert.equal(g.beaten, 1);
    assert.deepEqual(g.rounds.map((r) => r.n), [1, 2, 3], `${name}: three steps`);
    assert.ok(g.cues.includes('docked') && g.cues.filter((q) => q === 'speakerOn').length >= 2);
    times[name] = `${g.seconds.toFixed(1)} s, knocked over ${g.hurts.filter((h) => h.result === 'hit').length}`;
    g.run(2);
    g.put(f.x + 90, DECK);
    assert.equal(g.layer.act(g.walker), null, 'It stays on its charger: nobody takes it from there');
  }

  // ---- The warden's ears ----
  {
    const g = fulmar({ at: { x: col(77), y: DECK } });
    const f = g.boss();
    g.run(0.3);
    assert.equal(f.state, 'listen', 'Standing still it has nothing to go on');
    g.run(0.5, () => ({ moveX: -1 }));
    assert.equal(f.state, 'seek', 'Running is heard');
    assert.ok(Math.abs(f.hearX - g.walker.x) < 60);
    const winds = () => g.cues.filter((c) => c === 'keeperWindSlam').length;
    g.run(WARDEN.loseAfter + 0.4);
    assert.equal(f.state, 'sweep', 'After a moment of quiet it loses him');
    g.run(WARDEN.sweep);
    assert.equal(f.state, 'listen');
    assert.equal(winds(), 0);
    // A creep and the net are not heard; a landing is, and only from near enough.
    const quiet = () => Object.assign(f, { state: 'listen', t: 0, vx: 0, heard: 99, rest: 0 });
    quiet();
    f.x = g.walker.x + 380;
    g.run(0.6, () => ({ moveX: 0.5 }));
    assert.ok(f.heard > 1, 'A slow walk is quiet');
    g.layer.throwNet();
    g.run(0.6);
    assert.ok(g.cues.includes('throw') && f.heard > 1.5, 'The net is quiet');
    g.run(0.8, (t) => ({ jump: t < 0.3 }));
    assert.ok(f.heard < 0.8, 'A landing is loud');
    quiet();
    f.x = g.walker.x + WARDEN.hears + 120;
    g.run(0.9, (t) => ({ jump: t < 0.3 }));
    assert.ok(f.heard > 0.8, 'but not from the far end of the gallery');
    // The net does nothing to it, even while it listens.
    const s = g.layer.field.speakers[0];
    g.put(s.x + 170, DECK);
    g.walker.face = -1;
    Object.assign(f, { x: s.x + 30, state: 'listen' });
    g.layer.field.switchOn(0, []);
    g.cues.length = 0;
    g.run(1.2, () => (f.rapt ? 'stop' : {}));
    g.layer.throwNet();
    g.run(0.7);
    assert.ok(f.rapt && g.cues.includes('slip') && f.round === 1 && s.state === 'blare', 'The net slides off');
    // From the second step it charges at a sound, but never from so far off that the wind-up is off screen.
    const h = fulmar({ at: { x: col(84), y: DECK } });
    const w = h.boss();
    h.run(0.2);
    setRound(w, 2);
    Object.assign(w, { state: 'listen', rest: 0, x: h.walker.x + 380 });
    h.run(2.5, () => (h.cues.includes('keeperCharge') ? 'stop' : (Object.assign(w, { heard: 0, hearX: h.walker.x }), {})));
    assert.ok(h.cues.includes('keeperCharge'), 'It charges a far sound');
    assert.ok(WARDEN.hears <= WARDEN.chargeTo);
    // A jump clears the charge; standing there does not.
    for (const jumps of [true, false]) {
      const q = fulmar({ at: { x: col(84), y: DECK } });
      const k = q.boss();
      q.run(0.3);
      setRound(k, 2);
      charge(k, -1);
      k.x = q.walker.x + 230;
      q.run(0.9, () => ({ jump: jumps && k.x - q.walker.x < 175 }));
      assert.equal(q.hurts.some((e) => e.attack === 'charge'), !jumps, jumps ? 'He jumps over it' : 'It runs him down');
    }
  }

  // ---- Speakers: one draws it from near enough, and right beside it the warden hears nothing else ----
  {
    const g = fulmar({ at: { x: fLay.speakers[2].x, y: DECK } });
    const f = g.boss();
    g.run(0.2);
    assert.equal(g.layer.act(g.walker)?.label, 'Switch on the speaker');
    g.run(0.9, () => ({ collect: true }));
    assert.equal(g.layer.field.speakers[2].state, 'blare', 'A 0.7 s hold switches it on');
    assert.ok(g.cues.includes('unheard'), 'Too far from where it starts, and the game says so');
    g.run(2);
    assert.ok(f.state !== 'lure' && f.x < fLay.speakers[1].x, 'so it takes no notice');
    g.run(SPEAKER.blare + SPEAKER.recover);
    assert.equal(g.layer.field.speakers[2].state, 'idle', 'The speaker recovers');
  }
  {
    // It reaches each speaker from the one before, inside one blast, crates or not; from the second step it knocks them over.
    const g = fulmar({ at: { x: col(118), y: DECK } });
    const f = g.boss();
    g.run(0.1);
    for (const [i, from] of [[0, f.x], [1, fLay.speakers[0].x], [2, fLay.speakers[1].x]]) {
      Object.assign(f, { x: from, state: 'listen', t: 0, vx: 0 });
      g.cues.length = 0;
      g.layer.field.switchOn(i, []);
      g.run(SPEAKER.blare - 0.3, () => (f.rapt && Math.abs(f.x - fLay.speakers[i].x) <= SPEAKER.reach + 3 ? 'stop' : {}));
      assert.ok(Math.abs(f.x - fLay.speakers[i].x) <= SPEAKER.reach + 5, `The warden reaches speaker ${i} (${f.x}, ${f.state})`);
      g.run(0.1);
      assert.equal(f.round, i + 1, 'and is a step nearer home');
      g.run(WARDEN.smashAfter + 0.2);
      assert.equal(g.cues.includes('speakerSmash'), i > 0);
      g.run(SPEAKER.blare + SPEAKER.recover);
      assert.ok(g.layer.field.speakers.every((s) => s.state === 'idle'), 'Every speaker recovers');
      if (f.dead) break;
    }
    assert.ok(!f.dead, 'No speaker leads it into the dock by itself');
    // It never settles by luck as it wanders: it has to be going after a sound.
    Object.assign(f, { x: fLay.dock.x, state: 'listen', heard: 99, t: 0 });
    g.run(0.5);
    assert.ok(!f.dead);
    // A charge doesn't carry it past.
    Object.assign(f, { x: fLay.dock.x - 330 });
    charge(f, 1);
    g.run(1.5);
    assert.ok(f.dead && f.x === fLay.dock.x, 'It charges into its dock and stays');
  }

  // ---- Leaving starts it over; one that has gone to sleep is still there, asleep ----
  for (const [make, lay, room] of [[engine, eLay, 2], [fulmar, fLay, 3]]) {
    const lamp = lay.lamps[room];
    const g = make({ asleep: true, at: { x: lamp.x, y: lamp.y } });
    const f = g.boss();
    g.run(0.2);
    setRound(f, 3);
    f.x = f.arena[0] + 100;
    if (g.layer.field.speakers.length) g.layer.field.switchOn(0, []);
    g.layer.begin();
    const fresh = g.boss();
    assert.equal(fresh.round, 1);
    assert.equal(fresh.shield, fresh.boss ? 'none' : 'up');
    assert.equal(fresh.x, lay.spawns.find((s) => s.kind === 'keeper').x);
    assert.ok(g.layer.field.speakers.every((s) => s.state === 'idle'));
    g.section.taken.push(KEEPER_BEATEN);
    g.layer.begin();
    const still = g.boss();
    assert.ok(still.dead && g.layer.field.boss === null, 'Asleep, and no trouble');
    assert.equal(still.x, lay.dock?.x ?? lay.spawns.find((s) => s.kind === 'keeper').x);
    g.put(still.x + 90, still.y);
    g.run(3);
    assert.ok(still.dead && !g.hurts.length && !g.rounds.some((r) => r.torn));
    assert.equal(g.layer.act(g.walker)?.label ?? null, lay.dock ? null : 'Bring it home', 'An old save can still bring the keeper home');
    // Without the word from main (no net yet, in the Fulmar) nobody is there.
    const bare = make({ taken: [KEEPER_BEATEN], at: { x: lamp.x, y: lamp.y } });
    assert.equal(bare.boss(), undefined);
  }

  // ---- A step that drags on gets one plain hint ----
  {
    const g = engine({ at: { x: col(46), y: FLOOR } });
    const f = g.boss();
    g.run(BOSS.hintAfter * 2.2, () => { f.round = 1; g.walker.x = col(43); return {}; });
    assert.equal(g.hints.length, 1, 'One hint a step');
    assert.ok(g.hints[0].t >= BOSS.hintAfter - 0.1);
  }
  // Every line names the controls in hand and is short enough for a toast.
  for (const keys of [{ net: 'X', jump: 'Space', collect: 'C' }, { net: 'Net', jump: 'Boost', collect: 'Collect' }])
    for (const boss of ['keeper', 'warden'])
      for (const round of [1, 2, 3])
        for (const torn of [false, true])
          for (const grapple of [false, true])
            for (const line of [talk.roundLine, talk.hintLine]) {
              const text = line({ boss, round, torn, grapple }, keys);
              assert.ok(text.length > 20 && text.length < 190, `${text.length}: ${text}`);
              if (!grapple) assert.ok(!/grapple/.test(text), text);
              assert.ok(!/shoot|rivet|fire|core/i.test(text), text);
            }

  console.log('Big machines (game seconds):', JSON.stringify(times));
}
