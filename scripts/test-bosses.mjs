/**
 * The two three-round bosses (run from test-progression.mjs). The fights run on
 * the real maps through the game's own loop (Interior.update with the drawing
 * stubbed out, and the real CombatLayer), so the movement, ledges, crates and
 * Collect prompts are the ones played. The scripted player only walks, creeps,
 * jumps, shoots and holds Collect.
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
  function level(map, opts, layout, { grapple = true, rapid = false, at } = {}) {
    const walker = { x: 0, y: 0, vx: 0, vy: 0, face: 1, onGround: true, pose: 'stand', view: { alpha: 1 }, guard: 0, aim: 0, aiming: 0, kick: 0, spear: 'back', working: 0, visorTarget: 1, breakerPull: 0, hangTo: null, climbPhase: 0 };
    const room = Object.assign(Object.create(Interior.prototype), {
      active: true, map, W: map[0].length, H: map.length, walker, state: { breakers: [], taken: [] }, opts: { ...opts, powered: true }, hooks: null,
      broken: new Set(), crates: new Map(), spots: [], anchors: [], vents: [], ride: null, grapple: null, climbing: false, canGrapple: grapple,
      time: 0, jumpWas: false, collectWas: false, lampWas: false, lampOn: false, progress: 0, holdKey: '', needRelease: false, label: null,
      sprinting: false, coyote: 0, buffer: 0, dropTimer: 0, flingT: 0, fallFrom: 0, lastSafe: { x: 0, y: 0 },
      redrawState() {}, render() {},
    });
    const game = { room, walker, section: { taken: [] }, rounds: [], hints: [], cues: [], hurts: [], beaten: 0, suit: 1, deaths: 0, seconds: 0 };
    const layer = new CombatLayer(room, layout, () => game.section, {
      cue: (c) => game.cues.push(c),
      hurt: (attack, result) => {
        game.hurts.push({ attack, result, t: game.seconds });
        game.suit = combat.afterHit(game.suit, attack, result);
      },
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
    layer.rapid = rapid;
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
    assert.equal(combat.FOE_HP.keeper, 9);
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
    f.hp = BOSS.hp - (round - 1) * BOSS.roundHp;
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

  // ---- A round can never take more than a third, even with the RD-2 ----
  for (const rapid of [false, true]) {
    const g = engine({ rapid, at: { x: col(46), y: FLOOR } });
    const f = g.boss();
    wake(g, f);
    f.state = 'stuck';
    f.hold = 99;
    f.t = 0;
    g.run(4, () => { g.layer.shoot(); return {}; });
    assert.equal(f.hp, 6, `One opening stops at the mark (rapid ${rapid})`);
    assert.equal(f.round, 2);
    assert.equal(f.shield, 'locked');
    assert.ok(g.cues.includes('keeperRoar') && g.cues.includes('ping'), 'It roars and the core is shut');
    assert.deepEqual(g.rounds.map((r) => r.n), [1, 2], 'Each round is announced once');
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
      assert.equal(b.suit, 1);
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
  const shootAt = (g, x) => {
    const w = g.walker;
    g.layer.shoot();
    return { moveX: (x > w.x ? 1 : -1) !== w.face ? (x > w.x ? 0.2 : -0.2) : 0 };
  };

  function fightKeeper({ grapple, rapid }) {
    const lamp = eLay.lamps[2];
    const g = engine({ grapple, rapid, at: { x: lamp.x, y: lamp.y } });
    const f = g.boss();
    const sides = [{ step: col(44), perch: col(47) }, { step: col(61), perch: col(58) }];
    let side = null;
    const openings = [];
    let was = f.hp;
    g.run(240, () => {
      const w = g.walker;
      if (f.hp < was) { openings.push(f.round); was = f.hp; }
      if (f.dead) return 'stop';
      const open = f.state === 'stuck' || f.state === 'stagger';
      let jump = dodge(g, f);
      if (open) {
        side = null;
        // Down off the ledge first: a rivet flies flat.
        if (w.y < FLOOR - 2) return { moveX: toward(g, f.x + (f.x > (f.arena[0] + f.arena[1]) / 2 ? -240 : 240)) };
        return { ...shootAt(g, f.x), jump };
      }
      const wantsPerch = f.round === 2 || (f.round === 3 && f.shield === 'loose' && !grapple);
      if (wantsPerch) {
        // Stood close it only slams: give it room first, then get up high.
        const charging = f.state === 'windCharge' || f.state === 'charge';
        if (!charging && Math.abs(w.x - f.x) < KEEPER.chargeFrom + 20) {
          side = null;
          // It is solid to walk into, so back away on his own side of it.
          const far = w.x < f.x ? f.arena[0] + 30 : f.arena[1] - 30;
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
  for (const [name, o] of [['keeper, RD-1, grapple', { grapple: true, rapid: false }], ['keeper, RD-1, no grapple', { grapple: false, rapid: false }], ['keeper, RD-2, grapple', { grapple: true, rapid: true }]]) {
    const { g, f, openings } = fightKeeper(o);
    assert.ok(f.dead, `${name}: beaten (round ${f.round}, hp ${f.hp}, ${f.state}, at ${Math.round(g.walker.x)},${g.walker.y}, hurt ${g.hurts.map((h) => h.attack)})`);
    assert.equal(g.beaten, 1);
    assert.deepEqual(g.rounds.map((r) => r.n), [1, 2, 3], `${name}: three rounds`);
    assert.ok(openings.includes(1) && openings.includes(2) && openings.includes(3));
    assert.ok(g.cues.includes('tear') && g.cues.includes('keeperWall') && g.suit > 0, `${name}: the shield came off and he lived (${g.suit})`);
    times[name] = `${g.seconds.toFixed(1)} s, suit ${Math.round(g.suit * 100)}%`;
  }

  function fightWarden({ rapid }) {
    const lamp = fLay.lamps[3];
    const g = fulmar({ rapid, at: { x: lamp.x, y: lamp.y } });
    const f = g.boss();
    const field = g.layer.field;
    let target = -1;
    const creep = 0.5;
    g.run(300, () => {
      const w = g.walker;
      if (f.dead) return 'stop';
      const jump = dodge(g, f);
      if (f.state === 'stuck') return { ...shootAt(g, f.x), jump };
      if (jump) return { jump, moveX: !w.onGround && target >= 0 ? toward(g, field.speakers[target].x) : 0 };
      const blaring = field.speakers.find((s) => s.state === 'blare');
      if (blaring) {
        // Stand off it, face it, and shoot it when the warden arrives.
        if (Math.abs(f.x - blaring.x) <= SPEAKER.overloadRange - 8) return shootAt(g, blaring.x);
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

  for (const [name, o] of [['warden, RD-1', { rapid: false }], ['warden, RD-2', { rapid: true }]]) {
    const { g, f } = fightWarden(o);
    assert.ok(f.dead, `${name}: beaten (round ${f.round}, hp ${f.hp}, ${f.state} at ${Math.round(f.x)}, him ${Math.round(g.walker.x)}, hurt ${g.hurts.map((h) => h.attack)})`);
    assert.equal(g.beaten, 1);
    assert.deepEqual(g.rounds.map((r) => r.n), [1, 2, 3], `${name}: three rounds`);
    assert.ok(g.cues.filter((c) => c === 'speakerBang').length >= 3, 'Each round took an overload');
    assert.ok(g.suit > 0);
    times[name] = `${g.seconds.toFixed(1)} s, suit ${Math.round(g.suit * 100)}%`;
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
    // A creep is not heard; a landing and a shot are.
    f.x = col(110);
    g.run(1.5, () => ({ moveX: 0.5 }));
    assert.ok(f.heard > 1, 'A slow walk is quiet');
    g.run(0.8, (t) => ({ jump: t < 0.3 }));
    assert.ok(f.heard < 0.8, 'A landing is loud');
    g.run(2);
    g.layer.shoot();
    g.run(0.3);
    assert.ok(f.heard < 0.3, 'So is the Rivet driver');
    // From round 2 it charges at a far noise, but never from so far off that the wind-up is off screen.
    g.run(2);
    setRound(f, 2);
    const far = f.arena[1] - KEEPER.halfW - 5;
    assert.ok(far - g.walker.x > WARDEN.chargeTo + 100, 'Room to stand too far off');
    f.state = 'listen';
    f.rest = 0;
    f.x = far;
    g.run(0.8, () => (g.layer.shoot(), {}));
    assert.ok(!g.cues.includes('keeperWindCharge') && f.state === 'seek', 'Too far: it walks');
    f.state = 'listen';
    f.rest = 0;
    f.x = g.walker.x + 380;
    g.run(2.5, () => (g.cues.includes('keeperCharge') ? 'stop' : (g.layer.shoot(), {})));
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
    assert.equal(foesMod.vulnerable(f), false);
  }

  // ---- Speakers: one draws it and overloading it opens the core; a wasted one comes back ----
  {
    const g = fulmar({ at: { x: col(97), y: DECK } });
    const f = g.boss();
    g.run(0.2);
    assert.equal(g.layer.act(g.walker)?.label, 'Switch on the speaker');
    g.run(0.9, () => ({ collect: true }));
    const i = g.layer.field.speakers.findIndex((s) => s.state === 'blare');
    assert.ok(i >= 0, 'A 0.7 s hold switches it on');
    const s = g.layer.field.speakers[i];
    // With the warden far off, a rivet only silences it.
    f.x = col(112);
    g.put(col(92), DECK);
    g.walker.face = 1;
    g.run(0.05);
    f.x = col(112);
    g.layer.shoot();
    g.run(0.5);
    assert.equal(s.state, 'spent');
    assert.notEqual(f.state, 'stuck');
    assert.equal(g.layer.act(g.walker), null);
    g.run(SPEAKER.recover);
    assert.equal(s.state, 'idle', 'It recovers');
    // Again, and this time wait for the warden.
    g.layer.field.switchOn(i, []);
    g.put(col(92), DECK);
    g.walker.face = 1;
    g.run(SPEAKER.blare - 0.5, () => (Math.abs(f.x - s.x) <= SPEAKER.overloadRange - 10 ? 'stop' : {}));
    assert.ok(Math.abs(f.x - s.x) <= SPEAKER.overloadRange, `The blare draws it (${f.x} to ${s.x}, ${f.state})`);
    g.layer.shoot();
    g.run(0.6, () => (f.state === 'stuck' ? 'stop' : {}));
    assert.equal(f.state, 'stuck', 'Overloading it opens the core');
    assert.ok(Math.abs(f.hold - WARDEN.stunned) < 1e-9);
  }
  {
    // A warden standing in the way: a rivet still reaches the blaring speaker behind it.
    const g = fulmar({ at: { x: col(92), y: DECK } });
    const f = g.boss();
    g.run(0.1);
    g.layer.field.switchOn(1, []);
    const s = g.layer.field.speakers[1];
    f.x = s.x - SPEAKER.reach;
    g.walker.face = 1;
    g.layer.shoot();
    g.run(0.5);
    assert.equal(f.state, 'stuck', 'The aim goes past the warden to the speaker');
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

  // ---- Losing puts everything back ----
  for (const [make, lay, room] of [[engine, eLay, 2], [fulmar, fLay, 3]]) {
    const lamp = lay.lamps[room];
    const g = make({ at: { x: lamp.x, y: lamp.y } });
    const f = g.boss();
    g.run(0.2);
    setRound(f, 3);
    f.shield = f.boss ? 'none' : 'gone';
    f.x = f.arena[0] + 100;
    const crate = lay === eLay ? { x: col(48), y: FLOOR - 10 } : { x: col(106), y: DECK - 10 };
    assert.ok(g.room.smash(crate.x, crate.y));
    if (g.layer.field.speakers.length) g.layer.field.switchOn(0, []);
    const at = g.layer.wake();
    assert.deepEqual([at.x, at.y], [lamp.x, lamp.y], 'He wakes at the lamp by the boss room');
    const fresh = g.boss();
    assert.equal(fresh.hp, BOSS.hp);
    assert.equal(fresh.round, 1);
    assert.equal(fresh.shield, fresh.boss ? 'none' : 'up');
    assert.equal(fresh.x, lay.spawns.find((s) => s.kind === 'keeper').x);
    assert.equal(g.room.solidAt(crate.x, crate.y), true, 'The crates are back');
    assert.ok(g.layer.field.speakers.every((s) => s.state === 'idle'), 'and the speakers');
    assert.equal(g.layer.field.alive.filter((e) => e.room === room).length, lay.spawns.filter((s) => s.room === room).length, 'and its small machines');
    // A beaten boss stays beaten.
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
    assert.equal(f.hp, BOSS.hp);
  }
  // Every line names the controls in hand and is short enough for a toast.
  const keys = { shoot: 'X', jump: 'Space', collect: 'C' };
  for (const boss of ['keeper', 'warden'])
    for (const round of [1, 2, 3])
      for (const torn of [false, true])
        for (const grapple of [false, true])
          for (const line of [talk.roundLine, talk.hintLine]) {
            const text = line({ boss, round, torn, grapple }, keys);
            assert.ok(text.length > 20 && text.length < 190, `${text.length}: ${text}`);
            if (!grapple) assert.ok(!/grapple/.test(text), text);
          }

  console.log('Boss fights (game seconds):', JSON.stringify(times));
}
