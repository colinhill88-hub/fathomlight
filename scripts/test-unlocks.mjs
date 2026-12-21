import assert from 'node:assert/strict';

/** Fewer unlocks (Dec 19, 2026): what the Lab offers, what is earned elsewhere, and what older saves keep. */
export async function runUnlockChecks(server) {
  const load = (p) => server.ssrLoadModule(p);
  const [state, gear, trust, care, sub, base, europa] = await Promise.all([
    load('/src/game/state.ts'), load('/src/game/gear.ts'), load('/src/game/trustgear.ts'), load('/src/game/creatures.ts'),
    load('/src/game/sub.ts'), load('/src/game/base.ts'), load('/src/game/europa.ts'),
  ]);
  const fresh = () => state.freshSave(0, 0);
  const lab = () => {
    const l = new base.BaseLayout([{ id: 1, kind: 'lab', gx: 0, gy: 0, rot: 0 }]);
    l.powered.add(1);
    l.powerRate = () => 1;
    return l;
  };

  // Earth field notes should never compete with a creature or require a return trip.
  {
    const { Scanner } = await load('/src/game/scanner.ts');
    const point = (id, x) => ({ id, points: () => [{ x, y: 0 }, { x, y: 0 }] });
    const scanner = new Scanner([point('bladder', 10), point('forest', 15), point('drone', 1),
      point('gkelp', 20), point('ray', 90), point('grass', 300)]);
    const s = fresh();
    const tick = (enabled, held) => scanner.update(0.1, 0, 0, held, new Set(s.scans), 0, 0, enabled);
    tick(false, false);
    assert.deepEqual(scanner.discoveries, []);
    tick(true, false);
    assert.deepEqual(scanner.discoveries, ['bladder', 'forest', 'drone', 'gkelp']);
    assert.equal(scanner.target?.id, 'ray');
    s.scans.push(...scanner.discoveries);
    assert.equal(gear.researchBlocker(s, gear.RESEARCH.sorter), null);
    const results = Array.from({ length: 16 }, () => tick(true, true)).filter(Boolean);
    assert.deepEqual(results, ['ray']);
    assert.deepEqual(scanner.discoveries, []);
    s.finds.push('recorder');
    assert.ok(!gear.decodableNow(s).includes('light'), 'The recorder is a log now: a glowfin teaches the light');
    scanner.overlay.destroy();
  }

  // ---- A new save is offered 15 blueprints, however much it has scanned ----
  {
    const s = fresh();
    s.scans = [...new Set(Object.values(gear.RESEARCH).flatMap((r) => r.scans))];
    s.finds = Object.keys(gear.FINDS);
    const offered = gear.decodableNow(s);
    assert.equal(gear.RESEARCH_ORDER.length, 15);
    for (const id of gear.RETIRED_RESEARCH) {
      assert.ok(!gear.RESEARCH_ORDER.includes(id) && !offered.includes(id), `${id} is not offered`);
      assert.ok(gear.RESEARCH[id], `${id} keeps its definition for older saves`);
    }
    assert.deepEqual(gear.labList(s), gear.RESEARCH_ORDER);
    assert.deepEqual(sub.moduleList(s), ['cargo', 'lights', 'grabber', 'booster', 'drill']);
    assert.ok(!gear.shopList(s).includes('dart') && !base.PIECE_ORDER.includes('recomp'));
    // The welder pays out in the Kelp Forest: its chip is enough.
    const kelp = fresh();
    kelp.finds = ['weldchip'];
    assert.deepEqual(gear.decodableNow(kelp), ['welder']);
  }

  // ---- Trust earns gear: the first friend, then each teacher ----
  {
    const s = fresh();
    const feed = (c) => {
      s.playSeconds += care.HAND_FEED_COOLDOWN + 1;
      assert.equal(care.handFeed(s, c), null);
    };
    const add = (species) => {
      const c = care.newCreature(s, species, 'young', 1);
      if (!s.creatures.includes(c)) s.creatures.push(c);
      return c;
    };
    assert.deepEqual(trust.earnTrustGear(s), []);
    const ray = add('ray');
    assert.match(trust.trustHint(s, 'ray'), /dashes/);
    feed(ray);
    assert.deepEqual(trust.earnTrustGear(s), [], 'One treat is not trust yet');
    feed(ray);
    assert.deepEqual(trust.earnTrustGear(s).map((g) => g.gear), ['satchel'], 'The first friend earns the satchel');
    assert.match(trust.trustHint(s, 'ray'), /TH-2/, 'The dash waits for the head it fits');
    s.kit.thruster = 2;
    assert.equal(trust.trustHint(s, 'ray'), null, 'With the head in hand there is nothing left to find');
    assert.deepEqual(trust.earnTrustGear(s).map((g) => g.gear), ['dash']);
    assert.equal(trust.trustHint(s, 'ray'), null);
    assert.deepEqual(trust.earnTrustGear(s), [], 'Nothing is given twice');
    for (const [species, g] of [['shrimp', 'visor'], ['snail', 'cowl']]) {
      const c = add(species);
      feed(c);
      feed(c);
      const got = trust.earnTrustGear(s);
      assert.deepEqual(got.map((x) => x.gear), [g]);
      assert.ok(got[0].text.includes(care.creatureName(c)), 'It names its teacher');
    }
    assert.equal(s.gear.filter((g) => g === 'dash').length, 1);
    // ---- P26b: three teach a recipe, and the Workshop builds it ----
    const teach = (species) => {
      const c = add(species);
      feed(c);
      feed(c);
      return trust.earnTrustGear(s);
    };
    for (const [species, g] of [['glowfin', 'light'], ['puffcap', 'sonar']]) {
      assert.ok(trust.trustHint(s, species));
      assert.deepEqual(teach(species).map((x) => [x.gear, x.recipe]), [[g, true]]);
      assert.ok(!s.gear.includes(g) && gear.buildableNow(s).includes(g), `${g}: learned, still to build`);
      assert.equal(trust.trustHint(s, species), null);
    }
    assert.deepEqual(teach('crab'), [], 'No grapple yet, so nothing to free');
    assert.match(trust.trustHint(s, 'crab'), /once Kestrel finds it/);
    s.finds.push('towcoil');
    assert.deepEqual(trust.earnTrustGear(s).map((x) => x.gear), ['tow']);
    assert.ok(gear.buildableNow(s).includes('tow') && !s.finds.includes('towcoil'));
    assert.deepEqual(trust.earnTrustGear(s), [], 'Lessons are given once');
    // An older save with a Lab part-way through one, or with it decoded, is left alone.
    for (const set of [(o) => (o.jobs['1'] = { id: 'research:light', progress: 0.5 }), (o) => o.blueprints.push('light')]) {
      const o = fresh();
      o.petrelMentors = { glowfin: 'Pip' };
      o.gear = ['satchel'];
      set(o);
      assert.deepEqual(trust.earnTrustGear(o), []);
    }
    // An older save whose animals already know Kestrel earns them at once, without a mentor record.
    const old = fresh();
    old.kit.thruster = 2;
    const c = care.newCreature(old, 'ray', 'grown', 1);
    c.bond = 0.6;
    if (!old.creatures.includes(c)) old.creatures.push(c);
    delete old.petrelMentors;
    assert.deepEqual(trust.earnTrustGear(old).map((g) => g.gear), ['satchel', 'dash']);
    // A Workshop already part-way through one finishes it: no second copy.
    const mid = fresh();
    mid.petrelMentors = { shrimp: 'Pip' };
    mid.gear = ['satchel'];
    mid.jobs['1'] = { id: 'build:visor', progress: 0.5 };
    assert.deepEqual(trust.earnTrustGear(mid), []);
  }

  // ---- P26b: the guide leads to a glowfin, its trust, then the Workshop ----
  {
    const { nextStepCue } = await load('/src/game/nextstep.ts');
    const s = fresh();
    const l = new base.BaseLayout([]);
    const say = (inside = false) => {
      const c = nextStepCue(s, l, { x: 3000, y: 600, inside, grottoX: 6155, caveX: 8790, room: () => 99 });
      return c && `${c.title} | ${c.text}`;
    };
    assert.equal(say(), null, 'Not before first care');
    s.tips.push('care');
    s.gear.push('satchel');
    assert.match(say(), /Find a glowfin.*grotto/, 'What a friend taught does not end the guide');
    s.jar = { species: 'glowfin', stage: 'young' };
    assert.match(say(), /Bring the glowfin home/);
    s.jar = null;
    const c = care.newCreature(s, 'glowfin', 'egg', 1);
    assert.match(say(), /egg/);
    c.stage = 'young';
    assert.match(say(), /Go inside.*50% more trust/);
    care.handFeed(s, c);
    assert.match(say(true), /again in \d+ s\. 25% more trust/);
    s.playSeconds += care.HAND_FEED_COOLDOWN + 1;
    care.handFeed(s, c);
    trust.earnTrustGear(s);
    assert.match(say(), /Hull plating|Storage/, 'Then what the Workshop needs');
    s.gear.push('cutter');
    assert.equal(say(), null, 'Workshop gear means an older save, long past this');
    s.gear.push('light');
    assert.match(say(), /Explore/);
  }

  // ---- The Hull Keeper gives the carbine itself ----
  {
    const s = fresh();
    assert.equal(gear.awardKeeperGear(s), true);
    assert.ok(s.gear.includes('rivet2'));
    assert.equal(gear.awardKeeperGear(s), false);
    const carrying = fresh();
    carrying.finds = ['keepercore', 'recorder'];
    carrying.jobs['1'] = { id: 'research:rivet2', progress: 0.4 };
    gear.awardKeeperGear(carrying);
    assert.deepEqual([carrying.finds, carrying.jobs, carrying.gear], [['recorder'], {}, ['rivet2']], 'A core in hand or in the Lab becomes the carbine');
    const paid = fresh();
    paid.jobs['1'] = { id: 'build:rivet2', progress: 0.4 };
    assert.equal(gear.awardKeeperGear(paid), false);
    assert.ok(paid.jobs['1'], 'A paid build is left to finish');
  }

  // ---- Linnea's first wish on Europa gives the flare launcher ----
  {
    const s = fresh();
    europa.grantWishGear(s);
    assert.ok(!s.gear.includes('flare'));
    europa.europaOf(s).coldTank = { creatures: [1, 2].map((id) => ({ id, species: 'moth', grown: true })) };
    assert.equal(typeof europa.claimRequest(s), 'object');
    assert.ok(s.gear.includes('flare'));
    s.gear = [];
    europa.grantWishGear(s);
    europa.grantWishGear(s);
    assert.deepEqual(s.gear, ['flare'], 'A save that met the wish earlier gets it once');
  }

  // ---- Older saves keep what they decoded, queued, fitted or were working on ----
  {
    const s = fresh();
    s.blueprints = ['dart', 'ballast', 'visor'];
    s.sub = { modules: ['habitat', 'tractor'], stage: 'built' };
    s.labQueue = ['sdome'];
    s.scans = [...gear.RESEARCH.sdome.scans];
    s.jobs['1'] = { id: 'research:recomp', progress: 0.99 };
    for (const id of ['dart', 'ballast', 'visor', 'sdome', 'recomp']) assert.ok(gear.labList(s).includes(id), `${id} still shows`);
    assert.deepEqual(sub.moduleList(s).slice(5), ['ballast', 'tractor', 'habitat']);
    assert.deepEqual(gear.buildableNow(s).sort(), ['dart', 'visor'], 'A decoded plan can still be built');
    const l = lab();
    const done = [];
    for (let t = 0; t < 400 && done.length < 2; t++) for (const ev of gear.tickStations(s, l, 0.5)) if (ev.type === 'decoded') done.push(ev.id);
    assert.deepEqual(done, ['recomp', 'sdome'], 'The running and queued blueprints finish');
    // All of it survives a save and load.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const whole = fresh();
    whole.blueprints = ['dart', 'recomp', 'habitat'];
    whole.gear = ['dart', 'flare', 'visor'];
    store.set('fathomlight.save.v1', JSON.stringify(whole));
    const back = state.loadSave(0, 0).data;
    delete globalThis.localStorage;
    assert.deepEqual([back.blueprints, back.gear], [whole.blueprints, whole.gear]);
  }
  console.log('Unlock checks passed');
}
