/**
 * P47: what the ship needs from the giant's three trips, the weight of the fallen star, and that the story and the
 * sea still work while the base is away, also in a save that has not met the Choir yet.
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const [state, R, T, S, hill, P, V, linnea, goals, { BaseLayout }, W, { west }] = await Promise.all(
    ['game/state', 'game/treasures', 'game/trip', 'game/sea', 'game/hill', 'game/petrel', 'game/village', 'game/linnea', 'game/storygoal', 'game/base', 'world/terrain', 'world/west'].map(load),
  );
  const look = { colour: 1, pattern: 0, gen: 2 };
  let id = 1;
  const friend = (save, species = 'ray') => S.goHome(save, { id: id++, species, stage: 'grown' }, `N${id}`, look, false);
  const see = (save, at) => { for (const s of S.AWAY[at]) S.swimIn(save, (s.see[0] + s.see[1]) / 2); };
  const away = (at, contact = true) => {
    west.place = at;
    const save = state.freshSave(0, 0);
    save.sanctum.contact = contact;
    save.hill = { shed: 4, eye: true };
    save.trip = T.fitTrip({ at, [at === 'ice' ? 'been' : at]: true }, true);
    save.tips.push(`linnea:${at}`);
    return save;
  };
  const goal = (save) => goals.goalFor(save, linnea.linneaPlan(save).hint);
  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} is not ${b}`);

  // ---- The star's weight is real ----
  {
    const s = away('ice');
    assert.equal(R.starState(s), 'ice');
    assert.equal(R.liftStar(s), false, 'frozen in');
    friend(s);
    assert.equal(R.starState(s), 'ice', 'not before he has seen the hole open');
    see(s, 'ice');
    assert.equal(R.starState(s), 'floor');
    assert.equal(R.starX(s), W.ICE_HOLES[1]);
    const kinds = state.MATERIAL_ORDER.filter((k) => state.MATERIALS[k].kg > 0);
    const [k] = kinds.sort((a, b) => state.MATERIALS[b].kg - state.MATERIALS[a].kg);
    near(state.carriedKg(s), 0, 'empty');
    const light = state.bagLoad(s);
    assert.ok(R.liftStar(s) && !R.liftStar(s));
    near(state.carriedKg(s), R.STAR_KG, 'the star alone');
    assert.ok(state.bagLoad(s) > 1 && state.bagLoad(s) > light, 'over the rated load: he feels it');
    // What still fits beside it is what is left of the bag, for every material.
    for (const m of kinds) {
      s.bag = Object.fromEntries(state.MATERIAL_ORDER.map((q) => [q, 0]));
      let n = 0;
      while (state.bagHasRoom(s, m)) { s.bag[m]++; n++; assert.ok(n < 500); }
      assert.equal(n, Math.floor((state.BAG_MAX_KG - R.STAR_KG) / state.MATERIALS[m].kg + 1e-6), m);
      assert.ok(state.carriedKg(s) <= state.BAG_MAX_KG + 1e-6);
    }
    s.bag = Object.fromEntries(state.MATERIAL_ORDER.map((q) => [q, 0]));
    s.bag[k] = 1;
    near(state.carriedKg(s), R.STAR_KG + state.MATERIALS[k].kg, 'star and bag together');
    // Put down, it waits there and weighs nothing; reloading keeps both states.
    assert.deepEqual(T.fitTrip(JSON.parse(JSON.stringify(s.trip)), true), s.trip, 'reloaded in his hands');
    assert.ok(R.dropStar(s, -7000) && !R.dropStar(s, -7000));
    near(state.carriedKg(s), state.MATERIALS[k].kg, 'put down');
    assert.equal(R.starX(s), -7000);
    assert.deepEqual(T.fitTrip(JSON.parse(JSON.stringify(s.trip)), true), s.trip, 'reloaded on the floor');
    // Wherever he lets go, it comes to rest where he can reach it.
    for (const x of [-99999, W.ICE.x0, W.ICE.x1, 0, 99999]) {
      R.liftStar(s);
      R.dropStar(s, x);
      assert.ok(R.starX(s) > W.ICE.x0 && R.starX(s) < W.ICE.x1 + 1, `${x} -> ${R.starX(s)}`);
      assert.ok(!W.isSolid(R.starX(s), W.groundY(R.starX(s)) - 30));
    }
    // Swimming home without it leaves it there for next time.
    const left = JSON.parse(JSON.stringify(s));
    T.headHome(left);
    assert.ok(!left.trip.star && !('lift' in left.trip) && !('left' in left.trip));
    R.liftStar(s);
    assert.ok(R.bringStar(s) && !R.bringStar(s));
    assert.equal(R.starState(s), 'gone');
    near(state.carriedKg(s), state.MATERIALS[k].kg, 'handed in');
    T.headHome(s);
    assert.equal(s.trip.star, true, 'kept at home');
    assert.deepEqual(T.fitTrip(JSON.parse(JSON.stringify(s.trip)), true), s.trip);
    // Nonsense is dropped: nobody carries it at home, or twice.
    assert.equal(T.fitTrip({ ice: true, lift: true, left: 5 }, true)?.lift, undefined);
    assert.equal(T.fitTrip({ at: 'ice', star: true, lift: true }, true).lift, undefined);
    assert.equal(T.fitTrip({ at: 'ice', left: 'x' }, true).left, undefined);
  }

  // ---- The seedling ----
  {
    const s = away('river');
    assert.equal(R.seedState(s), 'small');
    assert.equal(R.takeSeed(s), false);
    friend(s);
    see(s, 'river');
    assert.equal(R.seedState(s), 'ready');
    assert.ok(R.takeSeed(s) && !R.takeSeed(s));
    assert.equal(R.seedState(s), 'gone');
    assert.ok(R.SEED_X < W.RIVER_BAR.x0, 'past the bank');
  }

  // ---- Two waters, one way between them: the goal leads to the passage from either side ----
  for (const at of ['ice', 'river', 'village']) {
    const s = away(at, true);
    s.tips.length = 0;
    const cue = (x) => goals.storyCue(s, { inside: false, sanctum: false, full: true, baseX: 0, petrelX: 1380, x });
    assert.match(cue(0).text, /passage.*50 m west/i, `${at}: from the base, to the passage`);
    assert.match(cue(W.PASSAGE.home.x).text, /seabed, by its tail/, `${at}: and it says how deep`);
    s.tips.push(`linnea:${at}`);
    assert.equal(linnea.linneaPlan(s).hint, `${at}-friend`);
    assert.match(cue(W.PASSAGE[at].x - 2000).text, /passage back to the base.*east/i, `${at}: to fetch a friend, back through it`);
    assert.match(cue(0).text, /Release a grown creature/, `${at}: at the base, what to do`);
  }

  // ---- Every step of a trip has a goal, before and after the Choir ----
  for (const at of ['ice', 'river', 'village']) {
    for (const contact of [true, false]) {
      const s = away(at, contact);
      s.tips.length = 0;
      const said = [];
      const step = () => {
        const { hint, lines } = linnea.linneaPlan(s);
        said.push(hint);
        assert.ok(lines.length && lines.every(Boolean), hint);
        const g = goals.goalFor(s, hint);
        assert.ok(g?.title && g.title.length <= 34 && g.near, `${hint}: a goal`);
        assert.ok(g.x === undefined || (g.x < W.ICE.x1 + 6200 && g.place), `${hint}: somewhere he can go`);
        // The first cues at home (no dive light yet) must not leave him without a goal out here.
        assert.ok(goals.storyCue(s, { inside: false, sanctum: false, full: true, baseX: 0, petrelX: 1380, x: -7000 })?.title, `${hint}: shown without the dive light`);
        return g;
      };
      step();
      s.tips.push(`linnea:${at}`);
      step();
      friend(s);
      step();
      see(s, at);
      step();
      if (at === 'ice') {
        s.bag.scrap = 20;
        assert.match(goal(s).near, /Free [\d.]+ kg/);
        s.bag.scrap = 0;
        R.liftStar(s);
        assert.match(goal(s).title, /Carry/);
        R.bringStar(s);
      } else if (at === 'river') R.takeSeed(s);
      else {
        for (let i = 0; i < V.GAME; i++) V.foundIt(s, 0.5);
        assert.equal(linnea.linneaPlan(s).hint, 'village-find', 'the bell still has to ring');
        V.ringBell(s);
      }
      assert.ok(R.hasTreasure(s, R.treasureAt(at).id));
      assert.ok(!s.gear.includes('light'), 'all of that without the dive light');
      s.gear.push('light');
      s.tips.push('darkcave');
      const g = step();
      assert.match(g.near, /Waiting there: ./, `${at}: it says what waits at home`);
      const singing = linnea.linneaPlan(s).lines.some((l) => /singing at home/.test(l));
      assert.equal(singing, !contact);
      while (!T.placeWhole(s, at)) { friend(s); see(s, at); }
      step();
      assert.deepEqual(said, ['arrive', 'friend', 'see', 'find', 'home', 'whole'].map((q) => `${at}-${q}`));
      s.ending = true;
      assert.equal(goal(s), null, 'after the ending nobody hurries him');
      delete s.ending;

      // The home sea's steps still work from out here: friends go home once these waters are whole.
      const before = S.seaSteps(s);
      const g2 = friend(s, 'crab');
      assert.ok(!S.isAwayWater(g2.stretch.id));
      assert.ok(S.seaSteps(s) > before, 'the step counts at once');
      assert.equal(S.shownStep(s, g2.stretch.id), 0, 'and shows when he swims in');
      T.headHome(s);
      assert.ok(S.swimIn(s, (g2.stretch.see[0] + g2.stretch.see[1]) / 2));
      assert.ok(S.shownStep(s, g2.stretch.id) > 0);
      assert.ok(!linnea.linneaPlan(s).hint.startsWith(at), 'and the story goes on at home');
    }
  }

  // ---- The hill: sand while he is away, the eye only after the Choir ----
  {
    const s = state.freshSave(0, 0);
    s.sea = { n: {}, shown: {}, friends: [] };
    for (const x of S.STRETCHES) { s.sea.n[x.id] = x.at[2]; s.sea.shown[x.id] = 3; }
    while (hill.stir(s, true, true)) assert.ok(!hill.eyeOpen(s));
    assert.equal(hill.shedSeen(s), 4);
    assert.ok(!hill.eyeReady(s));
    s.sanctum.contact = true;
    assert.ok(hill.eyeReady(s));
    assert.equal(hill.stir(s, true, true), 'eye');
    // Awake in an older save, it stays awake.
    assert.ok(hill.eyeOpen(away('ice', false)));
  }

  // ---- The ship asks for each once, at the start of its stage ----
  {
    const s = state.freshSave(0, 0);
    s.sanctum.contact = true;
    s.oxygenCulture = true;
    s.pieces = [{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }];
    const layout = new BaseLayout(s.pieces);
    layout.powered.add(1);
    layout.netOf.set(1, { make: 40, draw: 6, rate: 1 });
    const grow = (species, n = 1) => { for (let i = 0; i < n; i++) s.creatures.push({ id: 900 + s.creatures.length, species, tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: i, gen: 2, choir: species === 'horse' } }); };
    for (const k of state.MATERIAL_ORDER) s.stored[k] = 999;
    assert.match(P.petrelStatus(s, layout).why, /tinker crab/, 'creatures first');
    ['crab', 'eel', 'puffcap', 'horse'].forEach((k) => grow(k));
    grow('glowfin', 3);
    const want = [['star', 'ice', 2], ['seed', 'river', 4], ['bell', 'village', 5]];
    for (const [find, at, done] of want) {
      assert.equal(P.neededFind(s)?.id, find);
      assert.equal(P.nextFind(s)?.id, find);
      const st = P.petrelStatus(s, layout);
      assert.equal(st.state, 'needs-key');
      P.tickPetrel(s, layout, 9999);
      assert.ok((s.petrel?.progress ?? 0) === 0, `${find}: nothing is made without it`);
      // Asleep: wake it. Awake: go there. Nothing says what the hill is before that.
      if (find === 'star') {
        assert.equal(linnea.homePlan(s).hint, 'home-wake');
        const g = goals.goalFor(s, 'home-wake');
        const words = `${g.title} ${g.near} ${g.place ?? ''} ${st.why} ${linnea.homePlan(s).lines.join(' ')}`;
        assert.ok(!/sleeper|giant|creature under|turtle|\bIt could\b/i.test(words), words);
        assert.match(g.near, new RegExp(`${hill.EYE_AT} more changes`));
        s.hill = { shed: 4, eye: true };
      }
      assert.equal(linnea.homePlan(s).hint, `home-trip-${at}`);
      const poor = s.stored;
      s.stored = { ...poor, scrap: 40 };
      assert.match(goals.goalFor(s, `home-trip-${at}`).near, /Feed it 45 spare/);
      s.stored = Object.fromEntries(Object.keys(poor).map((k) => [k, 0]));
      assert.match(goals.goalFor(s, `home-trip-${at}`).near, /none to spare/);
      s.stored = poor;
      s.trip = { ...s.trip, [find]: true };
      assert.equal(P.neededFind(s), null);
      // Away, a delivery is made but not fitted; at home it is.
      s.trip.at = 'river';
      const was = P.petrelDone(s);
      for (let i = 0; i < 40; i++) P.tickPetrel(s, layout, 60);
      assert.equal(P.petrelDone(s), was, 'nobody fits anything while the base is away');
      assert.ok(P.petrelStatus(s, layout).waits);
      delete s.trip.at;
      for (let i = 0; i < 90 && P.petrelDone(s) < done; i++) P.tickPetrel(s, layout, 60);
      assert.equal(P.petrelDone(s), done);
    }
    assert.equal(P.nextFind(s), null);
    assert.ok(P.petrelDone(s) === P.PETREL_DELIVERIES.length);
  }
  // A ship begun before P47 is not held up in the stage it is in, and only asks for what comes later.
  {
    const s = state.freshSave(0, 0);
    s.sanctum.contact = true;
    for (const [petrel, need, next] of [[{ done: 0, progress: 0.2, v: 3 }, null, 'seed'], [{ done: 1, progress: 0, v: 3 }, null, 'seed'], [{ done: 3, progress: 0, v: 3 }, null, 'bell'], [{ done: 4, progress: 0, v: 3 }, 'bell', 'bell'], [{ done: 5, progress: 0, v: 3 }, null, null]]) {
      s.petrel = petrel;
      assert.equal(P.neededFind(s)?.id ?? null, need);
      assert.equal(P.nextFind(s)?.id ?? null, next);
    }
  }
  console.log('Treasure checks passed');
} finally {
  await server.close();
}
