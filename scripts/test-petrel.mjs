/**
 * Beyond Earth (Nov 27, 2026): Node checks for the Petrel's rules (src/game/petrel.ts).
 * Run from scripts/test-progression.mjs (it passes its Vite server in), or on its own:
 *   node scripts/test-petrel.mjs
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function runPetrelChecks(server) {
  const [state, { BaseLayout, PIECES, POWER_DRAW }, P, linnea] = await Promise.all([
    server.ssrLoadModule('/src/game/state.ts'),
    server.ssrLoadModule('/src/game/base.ts'),
    server.ssrLoadModule('/src/game/petrel.ts'),
    server.ssrLoadModule('/src/game/linnea.ts'),
  ]);

  const setup = () => {
    const layout = new BaseLayout([{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }]);
    layout.powered.add(1);
    layout.netOf.set(1, { make: 40, draw: 6, rate: 1 });
    const save = state.freshSave(0, 0);
    save.pieces = [{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }];
    save.oxygenCulture = true;
    save.sanctum.contact = true;
    return { save, layout };
  };
  const grow = (save, species, n = 1, pattern = 0) => {
    for (let i = 0; i < n; i++)
      save.creatures.push({ id: 1000 + save.creatures.length, species, tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: pattern + i, gen: 2 } });
  };
  const fill = (save, n = 99) => {
    for (const k of state.MATERIAL_ORDER) save.stored[k] = n;
  };

  {
    const { save, layout } = setup();
    save.petrel = { done: 2, progress: 0, v: 3 };
    delete save.oxygenCulture;
    grow(save, 'puffcap');
    grow(save, 'glowfin', 3);
    fill(save);
    assert.match(P.petrelStatus(save, layout).why, /oxygen culture/);
    P.tickPetrel(save, layout, 600);
    assert.equal(save.petrel.done, 2);
    save.petrel.progress = .1;
    assert.equal(P.petrelStatus(save, layout).state, 'running');
    save.petrel.progress = 0;
    save.oxygenCulture = true;
    P.tickPetrel(save, layout, 600);
    assert.equal(save.petrel.done, 3);
  }

  assert.equal(PIECES.works.blueprint, 'works', 'The Petrel works is unlocked by its own blueprint');
  assert.ok(POWER_DRAW.works > 0, 'The works draws power');
  assert.deepEqual(P.PETREL_STAGES.map((s) => s.name), ['Hull', 'Life aboard', 'Choir core']);
  assert.deepEqual(P.PETREL_DELIVERIES.map((d) => [d.id, d.stage]), [['frame', 'hull'], ['shield', 'hull'], ['air', 'life'], ['nav', 'life'], ['core', 'core']]);
  assert.deepEqual(P.PETREL_DELIVERIES.map((d) => d.recipe), [
    { plate: 16 }, { plate: 10, ore: 20, brass: 16 }, { weave: 10, resin: 10 }, { glass: 10, copper: 12 }, { bloom: 14, glass: 5, weave: 5 },
  ]);
  assert.equal(P.DELIVERY_SECONDS, 110);

  // Stage keys: asked before a stage's first delivery, never again inside it. Rays, snails and shrimps are not keys.
  {
    const [hull, life, core] = P.PETREL_STAGES;
    assert.deepEqual(P.PETREL_STAGES.flatMap((s) => s.keys.map((k) => k.species)), ['crab', 'eel', 'puffcap', 'glowfin', 'horse']);
    const { save, layout } = setup();
    save.sanctum.contact = false;
    fill(save);
    assert.equal(P.petrelStatus(save, layout).state, 'locked');
    assert.equal(P.tickPetrel(save, layout, 999).length, 0, 'Nothing is made before first contact');
    save.sanctum.contact = true;
    assert.equal(P.petrelStatus(save, layout).state, 'needs-key');
    grow(save, 'crab');
    assert.match(P.petrelStatus(save, layout).why, /kiln eel/);
    grow(save, 'eel');
    assert.equal(P.missingKey(save, hull), null);
    assert.equal(P.petrelStatus(save, layout).state, 'running');
    for (const [done, stage] of [[2, life], [4, core]]) {
      save.petrel = { done, progress: 0, v: 3 };
      assert.equal(P.petrelStatus(save, layout).state, 'needs-key', stage.name);
      assert.equal(P.tickPetrel(save, layout, 999).length, 0);
    }
    for (const done of [1, 3]) {
      save.creatures = [];
      save.petrel = { done, progress: 0, v: 3 };
      assert.equal(P.neededKey(save), null);
      assert.equal(P.petrelStatus(save, layout).state, 'running', 'The second delivery of a stage asks for no creatures');
    }
    grow(save, 'puffcap');
    grow(save, 'glowfin', 2);
    assert.match(P.missingKey(save, life), /3 grown glowfins/);
    grow(save, 'glowfin', 1, 2);
    assert.equal(P.missingKey(save, life), null);
    grow(save, 'horse');
    save.creatures.forEach((c) => (c.traits.choir = false));
    assert.match(P.missingKey(save, core), /Choir-touched/);
    save.creatures[0].traits.choir = true;
    assert.equal(P.missingKey(save, core), null);
  }

  // Handed in a bagful at a time, far past what storage holds, and kept across a reload.
  {
    const { save, layout } = setup();
    save.petrel = { done: 1, progress: 0, v: 3 };
    fill(save, 0);
    layout.powered.clear();
    assert.equal(P.deliverToWorks(save, layout), 0);
    layout.powered.add(1);
    Object.assign(save.bag, { plate: 4, ore: 8, brass: 6, quartz: 4 });
    assert.equal(P.deliverToWorks(save, layout), 18);
    assert.equal(save.bag.quartz, 4);
    const previous = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => JSON.stringify(save) };
    const loaded = state.loadSave(0, 0).data;
    globalThis.localStorage = previous;
    assert.deepEqual(loaded.petrel.delivered, { plate: 4, ore: 8, brass: 6 });
    Object.assign(loaded.bag, { plate: 6, ore: 12, brass: 30 });
    assert.equal(P.deliverToWorks(loaded, layout), 28, 'Only what is still lacking');
    assert.equal(loaded.bag.brass, 20);
    assert.deepEqual(loaded.petrel.delivered, { plate: 10, ore: 20, brass: 16 });
    assert.equal(P.tickPetrel(loaded, layout, P.DELIVERY_SECONDS / 2).length, 0, 'Half the work is not a delivery');
    const events = P.tickPetrel(loaded, layout, P.DELIVERY_SECONDS / 2 + .01);
    assert.equal(events.length, 1);
    assert.deepEqual([events[0].type, events[0].delivery.id, events[0].index, events[0].works], ['delivery', 'shield', 1, 1]);
    assert.equal(loaded.petrel.done, 2);
    assert.equal(loaded.petrel.delivered, undefined);
    assert.deepEqual([loaded.stored.plate, loaded.stored.ore, loaded.stored.brass], [0, 0, 0]);
  }

  // Storage feeds the works (never the bag), and each delivery is one step of done.
  {
    const { save, layout } = setup();
    grow(save, 'crab'); grow(save, 'eel'); grow(save, 'puffcap'); grow(save, 'glowfin', 3); grow(save, 'horse');
    save.creatures[0].traits.choir = true;
    fill(save);
    save.bag.plate = 5;
    const seen = [];
    for (let i = 0; i < 8; i++) for (const e of P.tickPetrel(save, layout, P.DELIVERY_SECONDS + .01)) seen.push(e.delivery.id);
    assert.deepEqual(seen, ['frame', 'shield', 'air', 'nav', 'core']);
    assert.equal(save.stored.plate, 99 - 26);
    assert.equal(save.bag.plate, 5, 'The dive bag is never touched');
    assert.equal(save.credits, undefined);
    assert.ok(P.petrelComplete(save));
  }

  // Short of a material: it waits.
  {
    const { save, layout } = setup();
    grow(save, 'crab');
    grow(save, 'eel');
    fill(save, 0);
    assert.equal(P.petrelStatus(save, layout).state, 'short');
    assert.equal(P.tickPetrel(save, layout, 999).length, 0);
    assert.equal(save.petrel?.progress ?? 0, 0, 'Nothing advances while short');
  }

  // No works, or no power: nothing happens.
  {
    const { save } = setup();
    grow(save, 'crab');
    grow(save, 'eel');
    fill(save);
    const unpowered = new BaseLayout([{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }]);
    assert.equal(P.petrelStatus(save, unpowered).state, 'no-works');
    assert.equal(P.tickPetrel(save, unpowered, 999).length, 0);
  }

  // P13: the third glowfin pattern is bred-only, so the ship says how to get it, and says so ahead of time.
  {
    const { save } = setup();
    // Before the stage: a foreshadow, until a glowfin with a bred-only pattern is grown.
    assert.match(P.stageForeshadow(save), /never shows/);
    assert.match(P.stageNeeds(P.PETREL_STAGES[1]), /3 glowfins showing 3 patterns\. Wild glowfins only ever show two patterns/);
    save.petrel = { done: 2, progress: 0, v: 3 };
    grow(save, 'glowfin', 3, 0);
    save.creatures.forEach((c) => (c.traits.pattern = c.id % 2));
    assert.match(P.keyHint(save, P.PETREL_STAGES[1]), /Find a mate/);
    assert.match(P.keyHint(save, P.PETREL_STAGES[1]), /1 egg in 5/);
    assert.equal(P.keyHint(save, P.PETREL_STAGES[0]), null); // stages with no bred-only pattern have no hint
    save.creatures[0].traits.pattern = 2;
    save.creatures[1].traits.pattern = 0;
    save.creatures[2].traits.pattern = 1;
    assert.equal(P.keyHint(save, P.PETREL_STAGES[1]), null);
    assert.equal(P.stageForeshadow(save), null); // a bred-only pattern is already grown
    // A save past the stage is never nagged, and the old message text is unchanged.
    save.petrel = { done: 4, progress: 0, v: 3 };
    save.creatures.length = 0;
    assert.equal(P.stageForeshadow(save), null);
  }
  // P13b: stage 5 says where a Choir-touched creature comes from, and the Signal array asks for no bred patterns.
  {
    const { save } = setup();
    save.petrel = { done: 4, progress: 0, v: 3 };
    grow(save, 'horse');
    const hint = P.keyHint(save, P.PETREL_STAGES[2], true);
    assert.match(hint, /After first contact, eggs laid in your tank can hatch Choir-touched, and one is certain by egg 9/);
    assert.match(P.stageNeeds(P.PETREL_STAGES[2]), /chime seahorse, a Choir-touched creature\. After first contact/);
    assert.match(P.keyHint(save, P.PETREL_STAGES[2], false), /1 in 150 at first.*1 in 12/);
    save.creatures[0].traits.choir = true;
    assert.equal(P.keyHint(save, P.PETREL_STAGES[2]), null); // an egg or creature that is Choir-touched ends the hint
    // P28a: only the Petrel asks for a bred pattern; the Signal array counts any grown creature.
    const S = await server.ssrLoadModule('/src/game/signals.ts');
    assert.equal(S.BRED_NOTE, undefined);
    assert.equal(S.fragmentNeed(S.FRAGMENTS[2]), '5 different glow patterns');
    assert.equal(S.fragmentNeed(S.FRAGMENTS[0]), '2 different glow patterns');
    const fresh = state.freshSave(0, 0);
    fresh.signals.found.push('sig3'); fresh.signals.decoded.push('sig1', 'sig2');
    const lay = new BaseLayout([{ id: 1, kind: 'signal', gx: 0, gy: 0, rot: 0 }]);
    lay.powered.add(1); lay.netOf.set(1, { make: 40, draw: 6, rate: 1 });
    fresh.pieces = [{ id: 1, kind: 'signal', gx: 0, gy: 0, rot: 0 }];
    assert.match(S.signalStatus(fresh, lay), /needs 5 different glow patterns/);
    assert.ok(S.signalStatus(fresh, lay).includes(S.PATTERN_NOTE));
    for (let i = 0; i < 6; i++) fresh.creatures.push({ id: 50 + i, species: 'glowfin', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: i % 3, gen: 1 } });
    fresh.creatures.push({ id: 90, species: 'puffcap', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    fresh.creatures.push({ id: 91, species: 'ray', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    fresh.creatures.push({ id: 92, species: 'crab', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    fresh.creatures.push({ id: 93, species: 'shrimp', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    assert.match(S.signalStatus(fresh, lay), /decoding fragment 3/, 'Wild creatures are enough');
  }
  // P13c: where plating comes from, which animals do not count as a key and why, the Exchange condition, the real egg times.
  {
    const { save, layout } = setup();
    const C = await server.ssrLoadModule('/src/game/creatures.ts');
    const T = await server.ssrLoadModule('/src/game/traits.ts');
    // 1. the rare egg is in the long wording
    assert.match(T.bredPatternHow('glowfin'), /a rare egg from one of Linnea’s orders often carries it too/);
    // 2. plating: the status says where it comes from, and the sources are the real ones
    save.stored.scrap = 40; save.stored.copper = 40;
    grow(save, 'crab'); grow(save, 'eel');
    save.stored.plate = 0;
    const st = P.petrelStatus(save, layout);
    assert.equal(st.state, 'short');
    assert.match(st.why, /Waiting for hull plating in storage or at the works\. Hull plating comes from a Plate press \(2 scrap and 1 copper each; a second press makes it twice as fast\) or from salvage broken down at the Salvage crane/);
    const F = await server.ssrLoadModule('/src/game/factory.ts');
    assert.deepEqual({ ...F.PLATE_RECIPE }, { scrap: 2, copper: 1 });
    assert.equal(F.PRESS_RATE, 0.75); // one plate every 80 s: the text says "about every 80 seconds"
    assert.match(P.platingHow(), /about every 80 seconds/);
    assert.match(P.platingHow(), /a second press doubles that/); // each press keeps its own stroke and store (factory.ts), so two make twice as much
    // Even while something else is the first thing short, a part the press makes says how; once stocked it goes.
    const core = setup();
    core.save.petrel = { done: 4, progress: 0, v: 3 };
    grow(core.save, 'horse');
    core.save.creatures[0].traits.choir = true;
    assert.match(P.petrelStatus(core.save, core.layout).why, /Waiting for glowing bloom in storage or at the works\. Lens glass comes from a press set to it: 2 quartz and 1 brass/);
    core.save.stored.glass = 5;
    assert.match(P.petrelStatus(core.save, core.layout).why, /Living weave comes from a press set to it: 2 kelp fibre and 1 moss/);
    save.stored.plate = 16;
    assert.doesNotMatch(P.petrelStatus(save, layout).why || '', /Plate press/);
    save.stored.plate = 0;
    assert.equal(PIECES.crane.job.includes('1 hull plating'), true);
    // 3. animals that exist but do not count as a key
    const s3 = state.freshSave(0, 0);
    s3.sanctum.contact = true;
    s3.petrel = { done: 2, progress: 0, v: 3 };
    const stage3 = P.PETREL_STAGES[1]; // puffcap and glowfins
    assert.equal(P.keyNote(s3, stage3), null);
    s3.reserve = [{ id: 1, species: 'puffcap', tank: 0, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0 }];
    // P26b: the tank has limited room, so one resting in the reserve still counts.
    assert.equal(P.missingKey(s3, stage3), '3 grown glowfins at the base');
    s3.reserve = [];
    s3.creatures.push({ id: 2, species: 'puffcap', tank: 9, stage: 'young', growth: 0.3, fed: 1, comfort: 1, sickness: 0, make: 0 });
    assert.match(P.keyNote(s3, stage3), /A young puffcap is still growing/);
    s3.creatures.length = 0;
    s3.jar = { species: 'puffcap', keep: { id: 3, species: 'puffcap', tank: 0, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0 } };
    assert.match(P.keyNote(s3, stage3), /specimen jar/);
    // the note rides on the needs-key status and Linnea's line, and the rule it explains is the real one: the jar does not count
    const lay = new BaseLayout([{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }]);
    lay.powered.add(1); lay.netOf.set(1, { make: 40, draw: 6, rate: 1 });
    s3.pieces = [{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }];
    const st3 = P.petrelStatus(s3, lay);
    assert.equal(st3.state, 'needs-key');
    assert.match(st3.why, /Needs a grown puffcap at the base\. A grown puffcap is in your specimen jar/);
    assert.equal(P.missingKey(s3, stage3) !== null, true);
    // 4. egg timing: the numbers the hints quote are the real ones (18 minutes a lay, 8 to grow, 90 s to hatch: about 27 and a half minutes)
    assert.equal(C.BREED_SECONDS, 1080);
    assert.equal(C.GROW_SECONDS, 480);
    assert.equal(C.HATCH_SECONDS, 90);
    assert.equal((C.COURT_SECONDS + C.HATCH_SECONDS + C.GROW_SECONDS) / 60, 21.5);
  }
  // P13e: the first-trip fuel line reads the real amounts, and follows the still.
  {
    const E = await server.ssrLoadModule('/src/game/europa.ts');
    const s = state.freshSave(0, 0);
    assert.equal(E.fuelNote(s), 'The trip home needs 4 brine salt and 3 rime crystals, gathered on Europa.');
    assert.equal(E.FUEL_COST.brine, 4); assert.equal(E.FUEL_COST.rime, 3);
    E.europaOf(s).built.push('still');
    assert.equal(E.fuelNote(s), 'The trip home needs 2 brine salt and 2 rime crystals, gathered on Europa.');
  }
  // Rewards: heat tiles, a spare air cartridge, brighter tank lamps; the whole ship.
  {
    const s = state.freshSave(0, 0);
    const air0 = state.maxOxygen(s);
    assert.equal(P.petrelScald(s), 1);
    s.petrel = { done: 3, progress: 0, v: 3 };
    assert.equal(P.petrelScald(s), P.PETREL_SCALD);
    assert.equal(state.maxOxygen(s), air0 + state.PETREL_AIR);
    assert.equal(P.petrelYield(s), 1);
    s.petrel.done = 5;
    assert.equal(P.petrelYield(s), P.PETREL_YIELD);
    assert.ok(P.petrelComplete(s));
    assert.equal(P.petrelStatus(s, new BaseLayout([])).state, 'done');
    assert.equal(P.petrelFraction(s), 1);
  }

  // Saves: old saves have no ship; a save that met the Choir gets the blueprint and the memory on load.
  {
    const s = state.freshSave(0, 0);
    s.sanctum.contact = true;
    s.glowfinMisses = 2;
    s.petrel = { done: 2, progress: 0.5, v: 3 };
    const raw = JSON.parse(JSON.stringify(s));
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(raw));
    const loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.glowfinMisses, 2);
    assert.deepEqual(loaded.petrel, { done: 2, progress: 0.5, v: 3 }, 'The ship survives a save and load');
    assert.ok(loaded.blueprints.includes('works') && loaded.scans.includes('farmoon'), 'Contact saves get the works and the memory');
    delete raw.petrel;
    raw.sanctum.contact = false;
    raw.blueprints = [];
    store.set('fathomlight.save.v1', JSON.stringify(raw));
    const old = state.loadSave(0, 0).data;
    assert.equal(old.petrel, undefined, 'Saves without a ship load as before');
    assert.ok(!old.blueprints.includes('works'), 'No blueprint before first contact');
    delete globalThis.localStorage;
  }

  // Linnea follows the build after first contact.
  {
    const { save } = setup();
    save.pieces = [];
    assert.equal(linnea.homePlan(save).hint, 'home-works', 'Before the works: she mentions the ship');
    save.pieces = [{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }];
    assert.equal(linnea.homePlan(save).hint, 'home-petrel-hull', 'She names what stage 1 needs');
    assert.match(linnea.homePlan(save).lines[1], /tinker crab/);
    grow(save, 'crab');
    grow(save, 'eel');
    assert.equal(linnea.homePlan(save).hint, 'home-petrel-run-frame', 'With the creatures grown, she says to keep storage full');
    save.petrel = { done: 5, progress: 0, v: 3 };
    assert.equal(linnea.homePlan(save).hint, 'home-petrel-whole');
  }

  // ---- Deliveries are made from the press's parts (P27a), and fine pieces count double ----
  {
    const F = await server.ssrLoadModule('/src/game/factory.ts');
    const { SPECIES } = await server.ssrLoadModule('/src/game/creatures.ts');
    const made = new Set([...Object.values(SPECIES).map((s) => s.makes), 'resin']);
    for (const d of P.PETREL_DELIVERIES) {
      const wants = Object.keys(d.recipe);
      assert.ok(wants.length <= 3, d.id);
      assert.ok(wants.some((k) => k in F.PRESS_RECIPES), `${d.id} uses a pressed part`);
      for (const k of wants) {
        const r = F.PRESS_RECIPES[k];
        for (const m of r ? [r.main, r.second] : [k]) assert.ok(made.has(m), `${m} has a living source`);
      }
    }

    const rich = setup();
    rich.save.petrel = { done: 1, progress: 0, v: 3 };
    Object.assign(rich.save.stored, { plate: 10, ore: 14, brass: 8 });
    rich.save.fine = { ore: 6, brass: 8 };
    assert.equal(P.petrelStatus(rich.save, rich.layout).state, 'running', '6 fine and 8 ordinary ore do for 20');
    assert.equal(P.tickPetrel(rich.save, rich.layout, P.DELIVERY_SECONDS + .01)[0]?.delivery.id, 'shield');
    assert.deepEqual([rich.save.stored.plate, rich.save.stored.ore, rich.save.stored.brass], [0, 0, 0]);
    assert.deepEqual(rich.save.fine, {}, 'Fine pieces are spent');
    // One fine piece short of enough is still short.
    const odd = setup();
    odd.save.petrel = { done: 3, progress: 0, v: 3, delivered: { quartz: 9 } };
    Object.assign(odd.save.stored, { glass: 10, copper: 6 });
    odd.save.fine = { copper: 5 };
    assert.equal(P.shortOf(odd.save, P.PETREL_DELIVERIES[3]), 'copper');
    odd.save.fine = { copper: 6 };
    assert.equal(P.tickPetrel(odd.save, odd.layout, P.DELIVERY_SECONDS + .01)[0]?.delivery.id, 'nav');
    assert.equal(odd.save.stored.copper, 0, '6 fine copper do for 12');
    assert.equal(odd.save.stored.quartz, 9, 'What the recipe does not want goes back to storage');
    assert.ok(P.PETREL_DELIVERIES.length * P.DELIVERY_SECONDS <= 10 * 60, 'The whole ship in about nine minutes of works time');
  }

  // ---- Carry-over from parts: nothing handed in or already made is lost, and `done` keeps its number ----
  {
    const old = [
      { parts: 3, recipe: { plate: 6 } },
      { parts: 3, recipe: { plate: 4, ore: 10, brass: 8 } },
      { parts: 3, recipe: { weave: 4, resin: 4 } },
      { parts: 3, recipe: { glass: 4, copper: 5 } },
      { parts: 2, recipe: { bloom: 10, glass: 3, weave: 3 } },
    ];
    const previous = globalThis.localStorage;
    const reload = (save) => {
      globalThis.localStorage = { getItem: () => JSON.stringify(save) };
      const data = state.loadSave(0, 0).data;
      P.fitPetrelSave(data);
      return data;
    };
    for (let done = 0; done < 5; done++) {
      for (let parts = 0; parts < old[done].parts; parts++) {
        const sv = state.freshSave(0, 0);
        const tray = { quartz: 2, [Object.keys(old[done].recipe)[0]]: 30 };
        sv.petrel = { done, parts, progress: .5, v: 2, delivered: tray };
        const got = reload(sv);
        assert.deepEqual([got.petrel.done, got.petrel.v, got.petrel.parts], [done, 3, undefined]);
        const need = P.PETREL_DELIVERIES[done].recipe;
        for (const k of state.MATERIAL_ORDER) {
          const before = (old[done].recipe[k] ?? 0) * parts + (tray[k] ?? 0);
          const inTray = got.petrel.delivered?.[k] ?? 0;
          assert.equal(inTray, Math.min(before, need[k] ?? 0), `${done}/${parts} ${k} handed in`);
          assert.equal(got.stored[k], before - inTray, `${done}/${parts} ${k} back in storage`);
        }
        assert.ok(Math.abs(got.petrel.progress - (parts + .5) / old[done].parts) < 1e-9);
        const again = reload(got);
        assert.deepEqual([again.petrel, again.stored], [got.petrel, got.stored], 'Carried over once only');
      }
    }
    const whole = state.freshSave(0, 0);
    whole.petrel = { done: 5, parts: 0, progress: 0, v: 2 };
    assert.deepEqual(reload(whole).petrel, { done: 5, progress: 0, v: 3 });
    // Older still (8 to 12 parts, no v): 7 of 12 was 1 of 3; 11 of 12 was 2 of 3.
    for (const [was, parts] of [[7, 1], [11, 2]]) {
      const sv = state.freshSave(0, 0);
      sv.petrel = { done: 0, parts: was, progress: 0 };
      const got = reload(sv);
      assert.equal(got.petrel.delivered.plate, 6 * parts);
      assert.equal(got.stored.plate, 0);
    }
    globalThis.localStorage = previous;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runPetrelChecks(server);
    console.log('Petrel checks passed.');
  } finally {
    await server.close();
  }
}
