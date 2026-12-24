/**
 * The two big machines, three rounds each (run from test-progression.mjs). They run on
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
  function level(map, opts, layout, { grapple = true, wide = false, at } = {}) {
    const walker = { x: 0, y: 0, vx: 0, vy: 0, face: 1, onGround: true, pose: 'stand', view: { alpha: 1 }, guard: 0, aim: 0, aiming: 0, tumble: 0, spear: 'back', working: 0, visorTarget: 1, breakerPull: 0, hangTo: null, climbPhase: 0 };
    const room = Object.assign(Object.create(Interior.prototype), {
      active: true, map, W: map[0].length, H: map.length, walker, state: { breakers: [], taken: [] }, opts: { ...opts, powered: true }, hooks: null,
      broken: new Set(), crates: new Map(), spots: [], anchors: [], vents: [], ride: null, grapple: null, climbing: false, canGrapple: grapple,
      time: 0, jumpWas: false, collectWas: false, lampWas: false, lampOn: false, progress: 0, holdKey: '', needRelease: false, label: null,
      sprinting: false, coyote: 0, buffer: 0, dropTimer: 0, flingT: 0, fallFrom: 0, lastSafe: { x: 0, y: 0 },
      redrawState() {}, render() {},
    });
    const game = { room, walker, section: { taken: [] }, rounds: [], hints: [], cues: [], hurts: [], beaten: 0, seconds: 0 };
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
    assert.deepEqual(h.arena, [41 * T, 63 * T], 'The keeper fights between its door frame and its store shutter');
    const k = fLay.spawns.find((s) => s.kind === 'keeper');
    assert.equal(k.boss, 'warden');
    assert.deepEqual(k.arena, [73 * T, 119 * T], 'The warden has the array room, door to lift gate');
    assert.equal(fLay.speakers.length, 3, 'Three speakers');
    const xs = fLay.speakers.map((s) => s.x).sort((a, b) => a - b);
    assert.ok(xs[0] - k.arena[0] < 6 * T && k.arena[1] - xs[2] < 8 * T && xs[1] - xs[0] > 14 * T && xs[2] - xs[1] > 12 * T, 'Spread out, one near each end');
    assert.ok(fLay.speakers.every((s) => s.y === DECK), 'on the array deck');
    assert.equal(fLay.spawns.filter((s) => s.kind === 'drone' && s.x >= k.arena[0] && s.y <= DECK).length, 0, 'No drone watches the warden room');
    assert.equal(ENGINE_MAP[10][col(50) / T - 0.5], '3');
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

  /** Force the keeper into a round and a charge from where it stands. */
  const setRound = (f, round) => {
    f.round = round;
    f.told = round;
    if (!f.boss) f.shield = round === 1 ? 'up' : round === 2 ? 'locked' : 'loose';
  };
  const wake = (g, f) => { g.tick(); assert.notEqual(f.state, 'idle'); };

  // ---- A charge passes under a perch, smashes crates on the way and carries on ----
  {
    const g = engine({ at: { x: col(47), y: FLOOR - 3 * T } });
    const f = g.boss();
    f.x = col(60);
    wake(g, f);
    setRound(f, 2);
    f.state = 'charge';
    f.t = 0;
    f.face = -1;
    assert.equal(g.room.solidAt(col(58), FLOOR - 10), true);
    assert.equal(g.room.solidAt(col(48), FLOOR - 10), true);
    g.run(3, () => (f.state === 'stuck' ? 'stop' : {}));
    assert.equal(f.state, 'stuck', 'The charge ends on the wall');
    assert.ok(f.x >= 41 * T + KEEPER.halfW && f.x < 41 * T + KEEPER.halfW + 10, 'at the door frame');
    assert.equal(g.room.solidAt(col(58), FLOOR - 10) || g.room.solidAt(col(48), FLOOR - 10), false, 'both crates smashed');
    assert.equal(g.cues.filter((c) => c === 'crate').length, 2);
    assert.equal(g.hurts.length, 0, 'and it passed under him');
    assert.equal(f.shield, 'cracked', 'The wall cracks the shield');
  }

  // ---- One opening is one net, and one round, with either net ----
  for (const wide of [false, true]) {
    const g = engine({ wide, at: { x: col(46), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    f.x = g.walker.x + 220;
    f.state = 'walk';
    f.rest = 9;
    g.layer.throwNet();
    g.run(0.7);
    assert.ok(g.cues.includes('slip') && f.round === 1, 'Behind its shield the net slides off');
    f.x = g.walker.x + 220;
    f.state = 'stuck';
    f.hold = 99;
    f.t = 0;
    g.run(4, () => { g.layer.throwNet(); return {}; });
    assert.equal(g.cues.filter((c) => c === 'caught').length, 1, `One opening takes one net (wide ${wide})`);
    assert.equal(f.round, 2);
    assert.equal(f.shield, 'locked');
    assert.ok(g.cues.includes('keeperRoar'), 'It roars and tears free');
    assert.deepEqual(g.rounds.map((r) => r.n), [1, 2], 'Each round is announced once');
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

  // ---- A throw drops the guard, so a perfect brace can be followed up with Down still held ----
  {
    const g = engine({ at: { x: col(46), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    f.x = g.walker.x + 200;
    f.state = 'stagger';
    f.t = 0;
    f.hold = 9;
    g.run(0.3, () => ({ moveY: 1 }));
    g.layer.throwNet();
    g.run(1, () => ({ moveY: 1 }));
    assert.equal(f.round, 2);
  }

  // ---- Round 2: a slam opens nothing; a plain brace gives nothing; a perfect one staggers it ----
  {
    const g = engine({ at: { x: col(50), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    setRound(f, 2);
    f.x = col(52);
    f.rest = 0;
    let slams = 0;
    let was = f.state;
    const charged = g.run(8, () => {
      if (f.state === 'windCharge') return 'stop';
      if (f.state === 'slam' && was !== 'slam') slams++;
      was = f.state;
      assert.ok(f.state !== 'stuck' && f.state !== 'stagger', 'A round 2 slam opens nothing');
      g.walker.x = f.x - 120;
      return {};
    });
    assert.equal(slams, KEEPER.slamsThenCharge);
    assert.ok(charged, 'Kept close, it charges after two slams anyway');
    for (const perfect of [false, true]) {
      const b = engine({ at: { x: col(45), y: FLOOR } });
      const k = b.boss();
      wake(b, k);
      setRound(k, 2);
      k.state = 'windCharge';
      k.t = 0;
      b.run(3, () => (k.state === 'stagger' || (k.state === 'recover' && k.t > 0.1) ? 'stop' : { moveY: !perfect || (k.state === 'charge' && Math.abs(k.x - b.walker.x) < 130) ? 1 : 0, moveX: k.state === 'windCharge' ? (k.x > b.walker.x ? 0.2 : -0.2) : 0 }));
      assert.equal(k.state, perfect ? 'stagger' : 'recover', perfect ? 'A perfect brace staggers it open' : 'A plain brace opens nothing');
      assert.ok(!b.hurts.some((h) => h.result === 'hit'));
    }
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

  // ---- Round 3: the grapple tears the shield off; without one, a wall does; a wall works either way ----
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
    // From then on a slam opens it again.
    f.state = 'walk';
    f.rest = 0;
    g.walker.x = f.x - 100;
    g.run(3, () => (f.state === 'stuck' ? 'stop' : { jump: f.state === 'windSlam' && f.t > 0.7 }));
    assert.equal(f.state, 'stuck', 'With the shield gone a slam opens the core');
  }
  for (const grapple of [false, true]) {
    const g = engine({ grapple, at: { x: col(47), y: FLOOR - 3 * T } });
    const f = g.boss();
    f.x = col(60);
    wake(g, f);
    setRound(f, 3);
    // A slam leaves a loose shield shut.
    f.state = 'slam';
    f.t = 0;
    g.run(0.5);
    assert.equal(f.state, 'recover');
    f.state = 'charge';
    f.t = 0;
    f.face = -1;
    g.run(3, () => (f.state === 'stuck' ? 'stop' : {}));
    assert.equal(f.shield, 'gone', `A wall tears it off (grapple ${grapple})`);
    assert.equal(f.state, 'stuck');
  }

  // ---- The scripted fights ----
  /** Jump when the hammer is about to land within reach, or a shockwave is nearly here. */
  const dodge = (g, f) => {
    const w = g.walker;
    if (!w.onGround) return w.vy < 0;
    if (f.state === 'windSlam' && f.t > foesMod.windTime(f, KEEPER.windSlam) - 0.12 && Math.abs(w.x - f.x) < KEEPER.slamRange + 60) return true;
    return w.y >= f.y - 1 && g.layer.field.waves.some((v) => (w.x - v.x) * v.dir > 0 && Math.abs(w.x - v.x) < 70);
  };
  const toward = (g, x, k = 1) => (Math.abs(x - g.walker.x) < 10 ? 0 : x > g.walker.x ? k : -k);
  const netAt = (g, x) => {
    const w = g.walker;
    // Close enough first: the net only flies so far.
    if (Math.abs(x - w.x) > 300) return { moveX: toward(g, x) };
    g.layer.throwNet();
    return { moveX: (x > w.x ? 1 : -1) !== w.face ? (x > w.x ? 0.2 : -0.2) : 0 };
  };

  function fightKeeper({ grapple, wide }) {
    const lamp = eLay.lamps[2];
    const g = engine({ grapple, wide, at: { x: lamp.x, y: lamp.y } });
    const f = g.boss();
    const sides = [{ step: col(44), perch: col(47) }, { step: col(61), perch: col(58) }];
    let side = null;
    const openings = [];
    let was = 1;
    g.run(240, () => {
      const w = g.walker;
      if (f.round !== was) { openings.push(was); was = f.round; }
      if (f.dead) return 'stop';
      const open = f.state === 'stuck' || f.state === 'stagger';
      let jump = dodge(g, f);
      if (open) {
        side = null;
        // Down off the ledge first.
        if (w.y < FLOOR - 2) return { moveX: toward(g, f.x + (f.x > (f.arena[0] + f.arena[1]) / 2 ? -240 : 240)) };
        return { ...netAt(g, f.x), jump };
      }
      const wantsPerch = f.round === 2 || (f.round === 3 && f.shield === 'loose' && !grapple);
      if (wantsPerch) {
        // Stood close it only slams: give it room first, then get up high.
        const charging = f.state === 'windCharge' || f.state === 'charge';
        // It is solid to walk into, so back away on his own side of it. Cornered, climb the step and go over it.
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
      const collect = g.layer.act(w)?.key === 'tear';
      if (f.round === 3 && f.shield === 'loose') return { jump: collect ? false : jump, collect, moveX: collect ? 0 : toward(g, f.x + (w.x < f.x ? -130 : 130)) };
      // Rounds with slams that open it: stand a little way off and jump them.
      return { jump, moveX: Math.abs(w.x - f.x) > 300 ? toward(g, f.x) : 0 };
    });
    return { g, f, openings };
  }

  const times = {};
  for (const [name, o] of [['keeper, CN-1, grapple', { grapple: true, wide: false }], ['keeper, CN-1, no grapple', { grapple: false, wide: false }], ['keeper, CN-2, grapple', { grapple: true, wide: true }]]) {
    const { g, f, openings } = fightKeeper(o);
    assert.ok(f.dead, `${name}: stopped (round ${f.round}, ${f.state}, at ${Math.round(g.walker.x)},${g.walker.y}, hurt ${g.hurts.map((h) => h.attack)})`);
    assert.equal(g.beaten, 1);
    assert.deepEqual(g.rounds.map((r) => r.n), [1, 2, 3], `${name}: three rounds`);
    assert.deepEqual(openings, [1, 2]);
    assert.ok(g.cues.includes('tear') && g.cues.includes('keeperWall'), `${name}: the shield came off`);
    times[name] = `${g.seconds.toFixed(1)} s, knocked over ${g.hurts.filter((h) => h.result === 'hit').length}`;
  }

  function fightWarden({ wide }) {
    const lamp = fLay.lamps[3];
    const g = fulmar({ wide, at: { x: lamp.x, y: lamp.y } });
    const f = g.boss();
    const field = g.layer.field;
    let target = -1;
    const creep = 0.5;
    g.run(300, () => {
      const w = g.walker;
      if (f.dead) return 'stop';
      const jump = dodge(g, f);
      if (jump) return { jump, moveX: !w.onGround && target >= 0 ? toward(g, field.speakers[target].x) : 0 };
      const blaring = field.speakers.find((s) => s.state === 'blare');
      if (blaring) {
        // Stand off it, and net the warden once it is there and listening.
        if (f.rapt) return netAt(g, f.x);
        const spot = blaring.x + (f.x > blaring.x ? -170 : 170);
        const inRoom = Math.max(f.arena[0] + 30, Math.min(f.arena[1] - 30, spot));
        return { moveX: toward(g, inRoom, creep) };
      }
      if (target < 0 || field.speakers[target].state !== 'idle') {
        // The nearest ready speaker that the warden can reach before it falls quiet.
        const ready = field.speakers.map((s, i) => ({ s, i })).filter((c) => c.s.state === 'idle' && Math.abs(c.s.x - f.x) < 850);
        ready.sort((a, b) => Math.abs(a.s.x - w.x) - Math.abs(b.s.x - w.x));
        target = ready[0]?.i ?? -1;
      }
      if (target < 0) return {};
      const s = field.speakers[target];
      if (Math.abs(w.x - s.x) < 36) return { collect: true };
      // In the way: vault it (it hears the landing, and turns).
      const inWay = (f.x - w.x) * (s.x - w.x) > 0 && Math.abs(f.x - w.x) < 90;
      if (!w.onGround) return { jump: w.vy < 0, moveX: toward(g, s.x) };
      return { moveX: toward(g, s.x, inWay ? 1 : creep), jump: inWay && !g.room.jumpWas };
    });
    return { g, f };
  }

  for (const [name, o] of [['warden, CN-1', { wide: false }], ['warden, CN-2', { wide: true }]]) {
    const { g, f } = fightWarden(o);
    assert.ok(f.dead, `${name}: stopped (round ${f.round}, ${f.state} at ${Math.round(f.x)}, him ${Math.round(g.walker.x)}, hurt ${g.hurts.map((h) => h.attack)})`);
    assert.equal(g.beaten, 1);
    assert.deepEqual(g.rounds.map((r) => r.n), [1, 2, 3], `${name}: three rounds`);
    assert.ok(g.cues.filter((c) => c === 'blare').length >= 3, 'Each round took a speaker');
    times[name] = `${g.seconds.toFixed(1)} s, knocked over ${g.hurts.filter((h) => h.result === 'hit').length}`;
  }

  // ---- The warden's ears ----
  {
    // Running is heard; standing still loses him: it sweeps, then wanders, and never swings.
    const g = fulmar({ at: { x: col(84), y: DECK } });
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
    // A creep and the net are not heard; a landing is.
    f.x = col(110);
    g.run(1.5, () => ({ moveX: 0.5 }));
    assert.ok(f.heard > 1, 'A slow walk is quiet');
    g.run(0.8, (t) => ({ jump: t < 0.3 }));
    assert.ok(f.heard < 0.8, 'A landing is loud');
    g.run(2);
    g.layer.throwNet();
    g.run(0.5);
    assert.ok(g.cues.includes('throw') && f.heard > 1.5, 'The net is quiet');
    // From round 2 it charges at a far noise, but never from so far off that the wind-up is off screen.
    g.run(2);
    setRound(f, 2);
    const far = f.arena[1] - KEEPER.halfW - 5;
    assert.ok(far - g.walker.x > WARDEN.chargeTo + 100, 'Room to stand too far off');
    f.state = 'listen';
    f.rest = 0;
    f.x = far;
    const noise = () => Object.assign(f, { heard: 0, hearX: g.walker.x });
    g.run(0.8, () => (noise(), {}));
    assert.ok(!g.cues.includes('keeperWindCharge') && f.state === 'seek', 'Too far: it walks');
    f.state = 'listen';
    f.rest = 0;
    f.x = g.walker.x + 380;
    g.run(2.5, () => (g.cues.includes('keeperCharge') ? 'stop' : (noise(), {})));
    assert.ok(g.cues.includes('keeperCharge'), 'Round 2: it charges a far sound');
    // A jump clears the charge; standing there does not.
    for (const jumps of [true, false]) {
      const h = fulmar({ at: { x: col(84), y: DECK } });
      const w = h.boss();
      h.run(0.3);
      setRound(w, 2);
      w.state = 'charge';
      w.t = 0;
      w.face = -1;
      w.x = h.walker.x + 230;
      h.run(0.9, () => ({ jump: jumps && w.x - h.walker.x < 175 }));
      assert.equal(h.hurts.some((q) => q.attack === 'charge'), !jumps, jumps ? 'He jumps over it' : 'It runs him down');
    }
    // Its core never opens to a braced charge.
    g.run(2, () => (f.state === 'dazed' ? 'stop' : {}));
    f.state = 'dazed';
    assert.equal(foesMod.catchable(f), false);
  }

  // ---- Speakers: one draws it, and right beside it the warden hears nothing else ----
  {
    const g = fulmar({ at: { x: col(97), y: DECK } });
    const f = g.boss();
    g.run(0.2);
    assert.equal(g.layer.act(g.walker)?.label, 'Switch on the speaker');
    g.run(0.9, () => ({ collect: true }));
    const i = g.layer.field.speakers.findIndex((s) => s.state === 'blare');
    assert.ok(i >= 0, 'A 0.7 s hold switches it on');
    const s = g.layer.field.speakers[i];
    // On its way there it still slips a net.
    f.x = s.x + 300;
    g.put(s.x + 60, DECK);
    g.walker.face = 1;
    g.run(0.05);
    assert.ok(!f.rapt);
    g.layer.throwNet();
    g.run(0.45, () => (g.cues.includes('slip') ? 'stop' : {}));
    assert.ok(g.cues.includes('slip') && f.round === 1, 'Not while it is still walking there');
    assert.equal(s.state, 'blare', 'and the net leaves the speaker alone');
    // Beside it, it is caught, and the speaker winds down.
    g.put(s.x - 170, DECK);
    g.walker.face = 1;
    g.run(SPEAKER.blare - 1.5, () => (f.rapt ? 'stop' : {}));
    assert.ok(f.rapt && Math.abs(f.x - s.x) <= SPEAKER.near, `The blare draws it (${f.x} to ${s.x}, ${f.state})`);
    g.run(1.5, () => (f.round === 2 ? 'stop' : (g.layer.throwNet(), {})));
    assert.equal(f.round, 2, 'Netted while it listens');
    assert.equal(s.state, 'spent');
    assert.equal(g.layer.act(g.walker), null);
    g.run(SPEAKER.recover + 0.2);
    assert.equal(s.state, 'idle', 'It recovers');
  }
  {
    // Round 3: left alone, it smashes the speaker, which still recovers.
    const h = fulmar({ at: { x: col(80), y: DECK } });
    const k = h.boss();
    h.run(0.1);
    setRound(k, 3);
    h.layer.field.switchOn(1, []);
    h.run(SPEAKER.blare, () => (h.cues.includes('speakerSmash') ? 'stop' : {}));
    assert.ok(h.cues.includes('speakerSmash'), 'Round 3: it smashes the speaker');
    assert.equal(h.layer.field.speakers[1].state, 'spent');
    h.run(SPEAKER.recover + 0.1);
    assert.equal(h.layer.field.speakers[1].state, 'idle');
    // It can reach every speaker, crates or not.
    for (let i = 0; i < 3; i++) {
      const r = fulmar({ at: { x: col(84), y: DECK } });
      const boss = r.boss();
      r.run(0.1);
      r.layer.field.switchOn(i, []);
      // Held blaring: this is about the way there (crates and all), not how far one 6 s blast carries.
      r.run(12, () => {
        r.layer.field.speakers[i].t = 0;
        return {};
      });
      assert.ok(Math.abs(boss.x - r.layer.field.speakers[i].x) <= SPEAKER.reach + 5, `The warden reaches speaker ${i} (${boss.x})`);
    }
  }

  // ---- Leaving starts it over, and one that has been stopped stays stopped ----
  for (const [make, lay, room] of [[engine, eLay, 2], [fulmar, fLay, 3]]) {
    const lamp = lay.lamps[room];
    const g = make({ at: { x: lamp.x, y: lamp.y } });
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
    assert.equal(g.boss(), undefined);
  }

  // ---- A stuck round gets one plain hint ----
  {
    const g = engine({ at: { x: col(46), y: FLOOR } });
    const f = g.boss();
    g.run(BOSS.hintAfter * 2.2, () => { g.walker.x = col(43); return {}; });
    assert.equal(g.hints.length, 1, 'One hint per round');
    assert.ok(g.hints[0].t >= BOSS.hintAfter - 0.1);
    assert.equal(f.round, 1);
  }
  // Every line names the controls in hand and is short enough for a toast.
  const keys = { net: 'X', jump: 'Space', collect: 'C' };
  for (const boss of ['keeper', 'warden'])
    for (const round of [1, 2, 3])
      for (const torn of [false, true])
        for (const grapple of [false, true])
          for (const line of [talk.roundLine, talk.hintLine]) {
            const text = line({ boss, round, torn, grapple }, keys);
            assert.ok(text.length > 20 && text.length < 190, `${text.length}: ${text}`);
            if (!grapple) assert.ok(!/grapple/.test(text), text);
            assert.ok(!/shoot|rivet|fire/i.test(text), text);
          }

  console.log('Big machines (game seconds):', JSON.stringify(times));
}
