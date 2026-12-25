import assert from 'node:assert/strict';

/** Fewer unlocks (Dec 19, 2026): what finds and scans teach, what is earned elsewhere, and what older saves keep. */
export async function runUnlockChecks(server) {
  const load = (p) => server.ssrLoadModule(p);
  const [state, gear, trust, care, sub, base] = await Promise.all([
    load('/src/game/state.ts'), load('/src/game/gear.ts'), load('/src/game/trustgear.ts'), load('/src/game/creatures.ts'),
    load('/src/game/sub.ts'), load('/src/game/base.ts'),
  ]);
  const fresh = () => state.freshSave(0, 0);
  const workshop = () => {
    const l = new base.BaseLayout([{ id: 1, kind: 'workshop', gx: 0, gy: 0, rot: 0 }]);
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
    assert.ok(!gear.learnBlueprints(s).includes('light'), 'The recorder is a log now: a glowfin teaches the light');
    scanner.overlay.destroy();
  }

  // ---- A new save can learn 14 blueprints, however much it has scanned ----
  {
    const s = fresh();
    s.scans = [...new Set(Object.values(gear.RESEARCH).flatMap((r) => r.scans))];
    s.finds = Object.keys(gear.FINDS);
    const got = gear.learnBlueprints(s);
    assert.equal(gear.RESEARCH_ORDER.length, 14);
    for (const id of [...gear.RETIRED_RESEARCH, 'boots', 'tow', 'light']) {
      assert.ok(!gear.RESEARCH_ORDER.includes(id) && !got.includes(id) && !s.blueprints.includes(id), `${id} is never offered`);
      assert.ok(gear.RESEARCH[id], `${id} keeps its definition for older saves`);
    }
    assert.ok(s.finds.includes('towcoil') && s.finds.includes('recorder'), 'A restoration keeps its find');
    assert.deepEqual(got, gear.RESEARCH_ORDER);
    assert.deepEqual(s.blueprints, gear.RESEARCH_ORDER);
    assert.deepEqual(gear.learnBlueprints(s), [], 'Nothing is learned twice');
    assert.deepEqual(s.blueprints, gear.RESEARCH_ORDER);
    assert.deepEqual(sub.moduleList(s), ['cargo', 'lights', 'grabber', 'booster', 'drill']);
    assert.ok(!gear.shopList(s).includes('dart') && !base.PIECE_ORDER.includes('recomp') && !base.PIECE_ORDER.includes('lab'));
  }

  // ---- P28a: the last clue in hand teaches the blueprint ----
  {
    // A find alone: learned at once, and the find is used up. The welder pays out in the Kelp Forest.
    const s = fresh();
    s.finds = ['weldchip'];
    assert.deepEqual(gear.learnBlueprints(s), ['welder']);
    assert.deepEqual([s.blueprints, s.finds, s.jobs], [['welder'], [], {}]);
    assert.deepEqual(gear.learnBlueprints(s), []);
    assert.deepEqual(s.blueprints, ['welder']);
    // A scan alone.
    const k = fresh();
    k.scans = ['gkelp'];
    assert.deepEqual(gear.learnBlueprints(k), [], 'One scan of two is not enough');
    k.scans.push('bladder');
    assert.deepEqual(gear.learnBlueprints(k), ['sorter']);
    // Find and scan: both, in either order.
    const find = fresh();
    find.finds = ['relaylog'];
    assert.deepEqual(gear.learnBlueprints(find), []);
    assert.deepEqual(find.finds, ['relaylog'], 'The log is kept while it waits');
    find.scans.push('corvina');
    assert.deepEqual(gear.learnBlueprints(find), ['relay']);
    assert.deepEqual(find.finds, []);
    const scan = fresh();
    scan.scans = ['corvina'];
    assert.deepEqual(gear.learnBlueprints(scan), []);
    scan.finds.push('relaylog');
    assert.deepEqual(gear.learnBlueprints(scan), ['relay']);
    assert.deepEqual(scan.finds, []);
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
    s.gear.push('satchel', 'flare');
    s.tips.push('linnea:edge');
    assert.match(say(), /Find a glowfin.*grotto/, 'What a friend taught, and what Linnea gave, does not end the guide');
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
    assert.match(say(true), /trusts Kestrel/, 'Trust won, before the lesson lands');
    assert.doesNotMatch(say(true), /more trust/);
    trust.earnTrustGear(s);
    assert.match(say(), /^Dive light 1\/5 · Storage/, 'Then the first of five steps');
    assert.equal(base.PIECES.workshop.cost.plate, undefined, 'One round of pressing, not two');
    c.fed = 0.1;
    assert.match(say(true), /^Dive light 1\/5.* is asleep: gather kelp fibre/, 'Indoors, a sleepy resident is mentioned after the errand');
    assert.doesNotMatch(say(), /asleep/, 'Out on a dive it waits');
    c.fed = 0.9;
    // The five steps, in order, with the Workshop going up while the press works.
    {
      const road = structuredClone(s);
      for (const k of ['scrap', 'copper', 'quartz', 'fibre']) road.stored[k] = 30;
      const parts = [['turbine', 0], ['turbine', 1], ['dome', 2], ['gtank', 4]].map(([kind, i], n) => ({ id: 50 + n, kind, gx: 20 + i * 2, gy: 3, rot: 0, progress: 1 }));
      const seenSteps = [];
      const look = () => {
        const lay = new base.BaseLayout(parts);
        for (const p of lay.pieces) lay.powered.add(p.id);
        const c = nextStepCue(road, lay, { x: 3000, y: 600, inside: false, grottoX: 6155, caveX: 8790, room: () => 99 });
        seenSteps.push(c.title.split(' · ')[0]);
        return c;
      };
      look();
      parts.push({ id: 60, kind: 'storage', gx: 40, gy: 3, rot: 0, progress: 1 });
      look();
      parts.push({ id: 61, kind: 'press', gx: 44, gy: 3, rot: 0, progress: 1 });
      // P50: the press has linked itself by the time it is welded, so the road never teaches wiring.
      const { autoLink } = await load('/src/game/autolink.ts');
      autoLink(road, parts);
      assert.ok(road.lines.some((l) => l.from === 60 && l.to === 61) && road.lines.some((l) => l.from === 61 && l.to === 60));
      road.stored.scrap = 0;
      const feed = look().text;
      assert.match(feed, /scrap/i, 'only what to fetch');
      assert.doesNotMatch(feed, /conveyor|Lines|link/i);
      road.stored.scrap = 30;
      road.machines['61'] = { scrap: 4, copper: 2, plate: 0, press: 0 };
      assert.match(look().text, /pressing the plating/);
      parts.push({ id: 62, kind: 'workshop', gx: 48, gy: 3, rot: 0, progress: 1 });
      assert.match(look().text, /pressing: about/);
      road.stored.plate = 2;
      assert.match(look().text, /build the Dive light/);
      assert.deepEqual(seenSteps, ['1/5', '2/5', '3/5', '4/5', '5/5', '5/5'].map((n) => 'Dive light ' + n));
    }
    s.gear.push('cutter');
    assert.equal(say(), null, 'Workshop gear means an older save, long past this');
    s.gear.push('light');
    assert.match(say(), /dark cave/, 'No tank yet: straight to the cave');
    const tanked = new base.BaseLayout([{ id: 1, kind: 'gtank', gx: 20, gy: 3, rot: 0, progress: 1 }]);
    const pump = nextStepCue(s, tanked, { x: 3000, y: 600, inside: false, grottoX: 6155, caveX: 8790, room: () => 99 });
    assert.match(pump.title, /dark cave/, 'The new light goes to the dark cave first');
    const indoors = nextStepCue(s, tanked, { x: 3000, y: 600, inside: true, grottoX: 6155, caveX: 8790, room: () => 99 });
    assert.match(indoors.text, /Filter pump/, 'and indoors the line mentions a pump');
    assert.match(say(), /^Next: the dark cave \| The dark cave in the east cliff · \d+ m east/);
  }

  // ---- The Hull Keeper gives the wide net itself ----
  {
    const s = fresh();
    assert.equal(gear.awardKeeperGear(s), true);
    assert.ok(s.gear.includes('rivet2'));
    assert.equal(gear.awardKeeperGear(s), false);
    const carrying = fresh();
    carrying.finds = ['keepercore', 'recorder'];
    carrying.jobs['1'] = { id: 'research:rivet2', progress: 0.4 };
    gear.awardKeeperGear(carrying);
    assert.deepEqual([carrying.finds, carrying.jobs, carrying.gear], [['recorder'], {}, ['rivet2']], 'A winch in hand or in the Lab becomes the wide net');
    const paid = fresh();
    paid.jobs['1'] = { id: 'build:rivet2', progress: 0.4 };
    assert.equal(gear.awardKeeperGear(paid), false);
    assert.ok(paid.jobs['1'], 'A paid build is left to finish');
  }

  // ---- Older saves keep what they decoded, queued, fitted or were working on ----
  {
    const s = fresh();
    s.blueprints = ['dart', 'ballast', 'visor'];
    s.sub = { modules: ['habitat', 'tractor'], stage: 'built' };
    s.labQueue = ['sdome'];
    s.scans = [...gear.RESEARCH.sdome.scans];
    s.jobs['1'] = { id: 'research:recomp', progress: 0.99 };
    assert.deepEqual(sub.moduleList(s).slice(5), ['ballast', 'tractor', 'habitat']);
    assert.deepEqual(gear.buildableNow(s).sort(), ['visor'], 'A decoded plan can still be built, except the dart: nothing shoots');
    // An older save's Lab hands over what it had running or queued, through a real save and load.
    s.blueprints = ['dart', 'ballast', 'visor'];
    s.finds = ['weldchip'];
    s.jobs['2'] = { id: 'research:cutter', progress: 0.1 };
    s.jobs['3'] = { id: 'build:visor', progress: 0.5 };
    s.labQueue = ['sdome', 'welder'];
    const kept = new Map();
    globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
    kept.set('fathomlight.save.v1', JSON.stringify(s));
    const old = state.loadSave(0, 0).data;
    delete globalThis.localStorage;
    assert.deepEqual(gear.learnBlueprints(old).sort(), ['cutter', 'recomp', 'sdome', 'thermal', 'welder'], 'With the Lab jobs, whatever its scans now teach (thermal)');
    for (const id of ['dart', 'ballast', 'visor', 'sdome', 'recomp', 'cutter', 'welder']) assert.equal(old.blueprints.filter((b) => b === id).length, 1, `${id} is kept once`);
    assert.deepEqual(old.jobs, { 3: { id: 'build:visor', progress: 0.5 } }, 'Only the Lab jobs are cleared');
    assert.equal(old.labQueue, undefined);
    assert.deepEqual(old.finds, []);
    assert.deepEqual(gear.learnBlueprints(old), []);
    // A Workshop job still ticks.
    const l = workshop();
    l.pieces[0].id = 3;
    l.powered.add(3);
    const done = [];
    for (let t = 0; t < 400 && !done.length; t++) for (const ev of gear.tickStations(old, l, 0.5)) if (ev.type === 'built') done.push(ev.id);
    assert.deepEqual(done, ['visor']);
    assert.ok(old.gear.includes('visor'));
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
  // The goal line after the dive light: one goal for every hint Linnea has, along the whole route.
  {
    const { storyCue, goalFor, wreckCue } = await load('/src/game/storygoal.ts');
    const { linneaPlan } = await load('/src/game/linnea.ts');
    const { readFileSync } = await import('node:fs');
    const s = fresh();
    const at = (o = {}) => storyCue(s, { x: 0, inside: false, baseX: 0, petrelX: 1380, full: true, ...o });
    assert.equal(at(), null, 'Before the light, the first guides lead');
    s.gear.push('light');
    s.tips.push('darkcave');
    const hints = [...readFileSync(new URL('../src/game/linnea.ts', import.meta.url), 'utf8').matchAll(/hint: '([a-z0-9-]+)'/g)].map((m) => m[1]).filter((h) => !h.startsWith('cliff-') && h !== 'home-after');
    assert.ok(hints.length > 25);
    for (const h of hints) {
      const g = goalFor(s, h);
      assert.ok(g?.title && g.near, h + ' has a goal');
      assert.ok(g.x === undefined || g.place, h + ' names its place');
      assert.ok(g.title.length <= 34, h + ' has a short title');
    }
    const steps = [
      ['forest-east', () => {}], ['caves-moss', () => (s.mapSeen = '1'.repeat(83))], ['caves-cache', () => s.brackets.fill(true)],
      ['caves-cutter', () => s.blueprints.push('cutter')], ['boots-locker', () => s.gear.push('cutter')], ['boots-repair', () => s.blueprints.push('boots')],
      ['shelf-vane', () => s.gear.push('boots')], ['trawler', () => (s.vane = true)], ['tow-crab', () => s.finds.push('towcoil')],
      ['tow-repair', () => s.blueprints.push('tow')], ['shelf-race', () => s.gear.push('tow')], ['corvina-hatch', () => (s.mapSeen = '1'.repeat(140))],
      ['corvina-power', () => (s.corvina.hatch = true)], ['corvina-hold', () => s.corvina.breakers.fill(true)], ['corvina-suit', () => s.blueprints.push('psuit')],
      ['rim-keel', () => s.gear.push('psuit')], ['rim-chimney', () => (s.sub = { stage: 'frame', works: { done: 0, parts: 0 }, docked: true, dock: 1 })], ['fulmar-deep', () => (s.cleftOpen = true)], ['fulmar-hatch', () => s.gear.push('psuit2')],
      ['fulmar-power', () => (s.fulmar.open = true)], ['fulmar-spools', () => s.fulmar.breakers.fill(true)], ['sanctum-array', () => { s.signals.found = ['sig1', 'sig2', 'sig3', 'sig4']; s.blueprints.push('resonator'); }],
      ['sanctum-ks1', () => (s.signals.decoded = ['sig1', 'sig2', 'sig3', 'sig4'])], ['sanctum-boom', () => { s.sub = { ...s.sub, stage: 'built', plating: true, works: { done: 3, parts: 0 } }; s.gear.push('resonator'); }],
      ['sanctum-door', () => (s.boomOpen = true)],
      ['sanctum-heart', () => (s.sanctum.door = true)], ['home-works', () => (s.sanctum.contact = true)],
    ];
    // Seen from afar before he has the grapple, the Corvina still sends him back for it.
    const early = structuredClone(s);
    early.gear.push('cutter', 'boots');
    early.vane = true;
    early.mapSeen = '1'.repeat(140);
    assert.equal(linneaPlan(early).hint, 'trawler');
    const titles = new Set();
    for (const [hint, step] of steps) {
      step();
      assert.equal(linneaPlan(s).hint, hint, 'The route reaches ' + hint);
      titles.add(at().title);
      // A job at the bench names its room, so the line can point there. One that still lacks something does not.
      const indoors = at({ inside: true });
      if (/^(Build|Restore|Repair|Make) (it|them|the net) in the Workshop|in the Workshop\.$/.test(indoors.text)) assert.equal(indoors.room, 'workshop', indoors.title);
      if (/^Still needs/.test(indoors.text)) assert.equal(indoors.room, undefined, indoors.title);
    }
    assert.equal(titles.size, steps.length, 'Each step has its own goal');
    // East of home the straight way is a dead end for her: up and over first, then the door.
    s.sanctum = { ...s.sanctum, door: false, contact: false };
    assert.match(at({ x: 3000 }).title, /over the clifftop/);
    assert.match(at({ x: 12000 }).title, /stone door/);
    s.sanctum = { ...s.sanctum, door: true, contact: true };
    s.pieces.push({ id: 90, kind: 'works', gx: 0, gy: 0, rot: 0, progress: 1 });
    assert.match(at().title, /^The Petrel: /);
    // Far off it gives a direction; once read, only the name and distance stay; indoors it never points.
    s.sanctum.contact = false;
    assert.equal(at().dir, 1);
    assert.match(at({ full: false }).text, /^Meet the Choir · \d+ m east$/);
    assert.equal(at({ inside: true }).dir, 0);
    assert.equal(at({ inside: true }).room, undefined, 'Nothing at home to point to for a job out at sea');
    // Indoors a sleepy resident is mentioned once the goal has been read, never on top of it.
    const c = care.newCreature(s, 'puffcap', 'grown', 1);
    Object.assign(c, { fed: 0.1 });
    if (!s.creatures.includes(c)) s.creatures.push(c);
    assert.match(at({ inside: true }).title, /^Meet the Choir/);
    assert.doesNotMatch(at({ inside: true }).text, /asleep/, 'One job at a time');
    assert.equal(at({ inside: true, full: false }).title, 'Wake your creatures', 'under its own name');
    assert.match(at({ inside: true, full: false }).text, /asleep: gather kelp fibre/);
    s.stored.fibre = 5;
    assert.match(at({ inside: true, full: false }).text, /asleep: feed them kelp flakes/);
    assert.doesNotMatch(at().text, /asleep/, 'Outside it never comes up');
    Object.assign(c, { fed: 0.9, comfort: 0.9 });
    s.tankData = { ...s.tankData, [c.tank]: { water: 1, plant: null } };
    assert.doesNotMatch(at({ inside: true, full: false }).text, /asleep/, 'Fed, it wakes at once');
    assert.equal(at({ inside: true, full: false }).title, undefined, 'and only the goal’s name stays up');
    s.creatures = [];
    // Past the stone door the line never points back at the door.
    s.sanctum.locks = [false, false];
    const deep = (x, o = {}) => at({ sanctum: true, x, ...o });
    assert.equal(deep(32360).dir, -1, 'It leads west to the first song-lock');
    assert.match(deep(31700, { full: false }).text, /disc of light/);
    s.sanctum.locks = [true, true];
    assert.match(deep(29500).text, /glowing arch/);
    // Folded, the line still says what to do once he is there, unless a notice is speaking.
    assert.match(at({ x: 32300, full: false }).text, /ring|Swim down/);
    assert.equal(at({ x: 32300, full: false, speaking: true }).text, 'Meet the Choir');
    // In the caves it leads on to the brackets once the moss is in the bag.
    s.brackets = [true, false, false, false];
    s.bag.moss = 1;
    assert.match(goalFor(s, 'caves-moss').near, /2 more/);
    s.bag.moss = 3;
    assert.equal(goalFor(s, 'caves-moss').x, 17960);
    // A Workshop job names what is missing and where it comes from.
    s.bag = Object.fromEntries(Object.keys(s.bag).map((k) => [k, 0]));
    s.stored = { ...s.bag, plate: 4, quartz: 2, brass: 4, ore: 1 };
    s.blueprints.push('psuit2');
    assert.match(goalFor(s, 'fulmar-deep').near, /^Still needs 4 .*ore.*hot vents/i);
    assert.equal(goalFor(s, 'fulmar-deep').x, goalFor(s, 'rim-snail-ready').x, 'and points at the vents, not at home');
    s.jobs = { 5: { id: 'build:psuit2', progress: 0.5 } };
    assert.equal(goalFor(s, 'fulmar-deep').near, 'The Workshop is making it.', 'Paid for: nothing is still needed');
    s.jobs = {};
    // The cleft says what to bring before the long swim, and points home while the snail is there.
    assert.match(goalFor(s, 'rim-chimney').near, /raise it/);
    const snail = care.newCreature(s, 'snail', 'grown', 1);
    if (!s.creatures.includes(snail)) s.creatures.push(snail);
    assert.match(goalFor(s, 'rim-chimney').near, /Take your grown one in a jar/);
    assert.equal(goalFor(s, 'rim-chimney').x, undefined);
    s.creatures = [];
    s.stored.ore = 8;
    assert.match(goalFor(s, 'fulmar-deep').near, /Build it in the Workshop/);
    // Without a net the Fulmar's machines cannot be stopped: first the drawings, then the Workshop.
    assert.match(goalFor(s, 'fulmar-power').near, /locker by her airlock/);
    s.blueprints.push('rivet');
    assert.equal(goalFor(s, 'fulmar-power').title, 'Make a catch net');
    s.gear.push('rivet');
    assert.equal(goalFor(s, 'fulmar-power').title, 'Wake the Fulmar');
    // Aboard the two wrecks the line says what is left to do there.
    {
      const w = structuredClone(s);
      w.gear = ['light', 'cutter', 'boots', 'tow', 'jar'];
      w.blueprints = ['light', 'cutter', 'boots', 'tow'];
      w.corvina = { ...w.corvina, hatch: true, breakers: [false, true] };
      assert.match(wreckCue(w, 'corvina').text, /1 still off/);
      w.corvina.breakers = [true, true];
      assert.match(wreckCue(w, 'corvina').text, /survey lab/);
      w.blueprints.push('psuit');
      assert.match(wreckCue(w, 'corvina').text, /Workshop/);
      w.gear.push('psuit');
      assert.equal(wreckCue(w, 'corvina'), null, 'Nothing left aboard, no line');
    }
    // Short of glow patterns, or of a spool, the array says which.
    s.pieces.push({ id: 91, kind: 'signal', gx: 0, gy: 0, rot: 0, progress: 1 });
    s.signals = { ...s.signals, found: ['sig1', 'sig2'], decoded: ['sig1'] };
    assert.match(goalFor(s, 'sanctum-array').near, /needs 4 different glow patterns/);
    s.signals.decoded = ['sig1', 'sig2'];
    // With the array at work, what is missing is out there: the goal says how many and points at the next one.
    assert.match(goalFor(s, 'sanctum-array').title, /two more/);
    assert.match(goalFor(s, 'sanctum-array').near, /Fulmar/);
    s.signals.found = ['sig3', 'sig4'];
    s.signals.decoded = ['sig3', 'sig4'];
    const buoy = goalFor(s, 'sanctum-array');
    assert.ok(buoy.x > 27000 && buoy.x < 27200 && /buoy/.test(buoy.place), 'at the relay buoy, not at home');
    s.signals.found = s.signals.decoded = ['sig3', 'sig4', 'sig1'];
    assert.match(goalFor(s, 'sanctum-array').title, /last/);
    // What KD-1 is carrying is on its way, not lost.
    {
      const w = structuredClone(s);
      w.pieces = w.pieces.filter((p) => p.kind !== 'signal');
      w.blueprints = [...new Set([...w.blueprints, 'signal'])];
      w.stored.plate = w.stored.ore = w.bag.plate = w.bag.ore = 0;
      assert.match(goalFor(w, 'sanctum-array').near, /still needs/);
      w.droneCargo = { ...base.pieceCost('signal', w).cost };
      assert.match(goalFor(w, 'sanctum-array').near, /KD-1 is bringing/);
    }
    // A full store with KD-1 still loaded stops every job that needs materials, and only those.
    {
      const hint = linneaPlan(s).hint;
      const w = structuredClone(s);
      w.droneCargo = { ore: 2 };
      const goal = goalFor(w, hint);
      const packed = storyCue(w, { x: 0, inside: false, baseX: 0, petrelX: 0, full: true, packed: true });
      if (goal.x === undefined || goal.haul) assert.match(packed.text, /still holds 2\. In Build, add a storage pod/);
      else assert.doesNotMatch(packed.text, /storage pod/);
    }
    s.signals = { ...s.signals, found: ['sig1', 'sig2'], decoded: ['sig1', 'sig2'] };
    // The whole ship sends the Choir home; after that no goal is set. A save that had been to Europa is no different.
    s.sanctum.contact = true;
    s.petrel = { done: 5, parts: 0, progress: 0 };
    s.europa = { visited: true, finale: { answered: true } };
    assert.equal(at().title, 'Send the Choir home');
    s.pieces = s.pieces.filter((p) => p.kind !== 'works');
    assert.equal(at().title, 'Send the Choir home', 'a whole ship does not ask for the works again');
    s.ending = { at: 100 };
    assert.equal(linneaPlan(s).hint, 'home-after');
    assert.equal(at(), null);
  }
  // The Revival pool is gone (Dec 22, 2026). A base that had one keeps its shape: two corridors stand in its place.
  {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const s = fresh();
    s.site = 2;
    s.pieces = [{ id: 1, kind: 'dome', gx: 26, gy: 3, rot: 0, progress: 1 }, { id: 4, kind: 'revive', gx: 28, gy: 3, rot: 0, progress: 1 }, { id: 7, kind: 'storage', gx: 30, gy: 3, rot: 0, progress: 1 }];
    s.blueprints = ['cutter', 'revive'];
    s.finds = ['poolplans', 'recorder'];
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const back = state.loadSave(0, 0).data;
    delete globalThis.localStorage;
    assert.deepEqual(back.pieces.map((p) => [p.id, p.kind, p.gx]), [[1, 'dome', 26], [4, 'corridor', 28], [8, 'corridor', 29], [7, 'storage', 30]]);
    const l = new base.BaseLayout(back.pieces);
    assert.ok(l.links.get(8).includes(7) && l.links.get(4).includes(1), 'Still joined through');
    assert.ok(!back.blueprints.includes('revive') && !back.finds.includes('poolplans') && back.finds.includes('recorder'));
  }
  console.log('Unlock checks passed');
}
