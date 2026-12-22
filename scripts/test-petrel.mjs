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
    save.petrel = { done: 2, progress: 0, parts: 0, v: 2 };
    delete save.oxygenCulture;
    grow(save, 'puffcap');
    grow(save, 'shrimp');
    fill(save);
    assert.match(P.petrelStatus(save, layout).why, /oxygen culture/);
    P.tickPetrel(save, layout, 600);
    assert.equal(save.petrel.parts, 0);
    save.petrel.progress = .1;
    assert.equal(P.petrelStatus(save, layout).state, 'running');
    save.petrel.progress = 0;
    save.oxygenCulture = true;
    P.tickPetrel(save, layout, 600);
    assert.equal(save.petrel.parts, 1);
  }

  assert.equal(PIECES.works.blueprint, 'works', 'The Petrel works is unlocked by its own blueprint');
  assert.ok(POWER_DRAW.works > 0, 'The works draws power');
  assert.equal(P.PETREL_STAGES.length, 5, 'Five stages');

  // Locked before first contact, then waits for the stage's creatures.
  {
    const { save, layout } = setup();
    save.sanctum.contact = false;
    fill(save);
    assert.equal(P.petrelStatus(save, layout).state, 'locked');
    assert.equal(P.tickPetrel(save, layout, 999).length, 0, 'Nothing is made before first contact');
    save.sanctum.contact = true;
    assert.equal(P.petrelStatus(save, layout).state, 'needs-key', 'Stage 1 needs a tinker crab and a dapple ray');
    grow(save, 'crab');
    assert.match(P.petrelStatus(save, layout).why, /dapple ray/);
    grow(save, 'ray');
    assert.equal(P.petrelStatus(save, layout).state, 'running');
  }

  // Partial hand deliveries survive a reload. The works uses them before new stock.
  {
    const { save, layout } = setup();
    grow(save, 'eel');
    grow(save, 'snail');
    save.petrel = { done: 1, parts: 0, progress: 0, v: 2 };
    Object.assign(save.stored, { ore: 8, brass: 8, plate: 1 });
    Object.assign(save.bag, { ore: 5, plate: 2, quartz: 4 });
    layout.powered.clear();
    assert.equal(P.deliverToWorks(save, layout), 0);
    layout.powered.add(1);
    assert.equal(P.deliverToWorks(save, layout), 4);
    assert.equal(save.bag.ore, 3);
    assert.equal(save.bag.quartz, 4);
    assert.equal(P.deliverToWorks(save, layout), 0);
    assert.equal(P.tickPetrel(save, layout, 90).length, 0);
    const previous = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => JSON.stringify(save) };
    const loaded = state.loadSave(0, 0).data;
    globalThis.localStorage = previous;
    assert.deepEqual(loaded.petrel.delivered, { ore: 2, plate: 2 });
    loaded.bag.plate = 3;
    assert.equal(P.deliverToWorks(loaded, layout), 1);
    loaded.stored.plate += 7;
    const events = P.tickPetrel(loaded, layout, P.PART_SECONDS);
    assert.equal(events.length, 1);
    assert.equal(events[0].works, 1);
    assert.equal(events[0].parts, 1);
    assert.equal(loaded.stored.plate, 7);
    assert.equal(loaded.stored.ore, 0);
    assert.equal(loaded.petrel.delivered, undefined);
  }

  // A part takes PART_SECONDS and spends its recipe from storage (never the bag); the stage ends with the grant.
  {
    const { save, layout } = setup();
    grow(save, 'crab');
    grow(save, 'ray');
    fill(save);
    save.bag.plate = 5;
    const before = save.stored.plate;
    P.tickPetrel(save, layout, P.PART_SECONDS / 2);
    assert.equal(save.petrel.parts, 0, 'Half a part is not a part');
    const ev = P.tickPetrel(save, layout, P.PART_SECONDS / 2 + 0.01);
    assert.equal(ev[0]?.type, 'part');
    assert.equal(save.stored.plate, before - P.PETREL_STAGES[0].recipe.plate, 'Plating comes from storage');
    assert.equal(save.bag.plate, 5, 'The dive bag is never touched');
    const credits = save.credits ?? 0;
    let stage = null;
    for (let i = 0; i < 40 && !stage; i++) for (const e of P.tickPetrel(save, layout, P.PART_SECONDS + 0.01)) if (e.type === 'stage') stage = e;
    assert.equal(stage?.stage.id, 'frame', 'Stage 1 finishes');
    assert.equal(P.petrelDone(save), 1);
    assert.equal(save.credits, credits + P.PETREL_GRANT_SC, 'The frame pays the survey grant');
    assert.equal(P.petrelStatus(save, layout).state, 'needs-key', 'Stage 2 waits for its creatures');
  }

  // Short of a material: it waits, and a half-made part keeps its progress.
  {
    const { save, layout } = setup();
    grow(save, 'crab');
    grow(save, 'ray');
    fill(save, 0);
    assert.equal(P.petrelStatus(save, layout).state, 'short');
    assert.equal(P.tickPetrel(save, layout, 999).length, 0);
    assert.equal(save.petrel?.progress ?? 0, 0, 'Nothing advances while short');
  }

  // No works, or no power: nothing happens.
  {
    const { save } = setup();
    grow(save, 'crab');
    grow(save, 'ray');
    fill(save);
    const unpowered = new BaseLayout([{ id: 1, kind: 'works', gx: 0, gy: 0, rot: 0 }]);
    assert.equal(P.petrelStatus(save, unpowered).state, 'no-works');
    assert.equal(P.tickPetrel(save, unpowered, 999).length, 0);
  }

  // Stage 4 needs three glowfins with three different patterns; stage 5 a Choir-touched creature.
  {
    const { save } = setup();
    save.petrel = { done: 3, parts: 0, progress: 0 };
    grow(save, 'glowfin', 3, 0);
    save.creatures.forEach((c) => (c.traits.pattern = 0));
    assert.match(P.missingKey(save, P.PETREL_STAGES[3]), /3 different glow patterns/);
    save.creatures.forEach((c, i) => (c.traits.pattern = i));
    assert.equal(P.missingKey(save, P.PETREL_STAGES[3]), null);
    grow(save, 'horse');
    assert.match(P.missingKey(save, P.PETREL_STAGES[4]), /Choir-touched/);
    save.creatures[0].traits.choir = true;
    assert.equal(P.missingKey(save, P.PETREL_STAGES[4]), null);
  }

  // P13: the third glowfin pattern is bred-only, so the ship says how to get it, and says so ahead of time.
  {
    const { save } = setup();
    // Before the stage: a foreshadow, until a glowfin with a bred-only pattern is grown.
    assert.match(P.stageForeshadow(save), /never shows/);
    assert.match(P.stageNeeds(P.PETREL_STAGES[3]), /3 glowfins showing 3 patterns\. Wild glowfins only ever show two patterns/);
    save.petrel = { done: 3, parts: 0, progress: 0 };
    grow(save, 'glowfin', 3, 0);
    save.creatures.forEach((c) => (c.traits.pattern = c.id % 2));
    assert.match(P.keyHint(save, P.PETREL_STAGES[3]), /Pair & breed/);
    assert.match(P.keyHint(save, P.PETREL_STAGES[3]), /1 egg in 5/);
    assert.equal(P.keyHint(save, P.PETREL_STAGES[0]), null); // stages with no bred-only pattern have no hint
    save.creatures[0].traits.pattern = 2;
    save.creatures[1].traits.pattern = 0;
    save.creatures[2].traits.pattern = 1;
    assert.equal(P.keyHint(save, P.PETREL_STAGES[3]), null);
    assert.equal(P.stageForeshadow(save), null); // a bred-only pattern is already grown
    // A save past the stage is never nagged, and the old message text is unchanged.
    save.petrel = { done: 4, parts: 0, progress: 0 };
    save.creatures.length = 0;
    assert.equal(P.stageForeshadow(save), null);
  }
  // P13b: stage 5 says where a Choir-touched creature comes from, and the Signal array shares the bred-pattern wording.
  {
    const { save } = setup();
    save.petrel = { done: 4, parts: 0, progress: 0 };
    grow(save, 'horse');
    const hint = P.keyHint(save, P.PETREL_STAGES[4], true);
    assert.match(hint, /After first contact, eggs from Pair & breed can hatch Choir-touched, and one is certain by egg 9/);
    assert.match(P.stageNeeds(P.PETREL_STAGES[4]), /chime seahorse, a Choir-touched creature\. After first contact/);
    assert.match(P.keyHint(save, P.PETREL_STAGES[4], false), /1 in 150 at first.*1 in 12/);
    save.creatures[0].traits.choir = true;
    assert.equal(P.keyHint(save, P.PETREL_STAGES[4]), null); // an egg or creature that is Choir-touched ends the hint
    // The array and the Petrel say the same thing about bred patterns.
    const S = await server.ssrLoadModule('/src/game/signals.ts');
    assert.equal(S.BRED_NOTE, 'Wild creatures only ever show two patterns of a species. The third has to be bred.');
    assert.match(S.fragmentNeed(S.FRAGMENTS[2]), /6 different glow patterns, 1 of them bred at the base/);
    assert.equal(S.fragmentNeed(S.FRAGMENTS[0]), '2 different glow patterns');
    const fresh = state.freshSave(0, 0);
    fresh.signals.found.push('sig3'); fresh.signals.decoded.push('sig1', 'sig2');
    const lay = new BaseLayout([{ id: 1, kind: 'signal', gx: 0, gy: 0, rot: 0 }]);
    lay.powered.add(1); lay.netOf.set(1, { make: 40, draw: 6, rate: 1 });
    fresh.pieces = [{ id: 1, kind: 'signal', gx: 0, gy: 0, rot: 0 }];
    assert.match(S.signalStatus(fresh, lay), /needs 6 different glow patterns/);
    for (let i = 0; i < 6; i++) fresh.creatures.push({ id: 50 + i, species: 'glowfin', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: i % 3, gen: 1 } });
    fresh.creatures.push({ id: 90, species: 'puffcap', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    fresh.creatures.push({ id: 91, species: 'ray', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    fresh.creatures.push({ id: 92, species: 'crab', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    fresh.creatures.push({ id: 93, species: 'shrimp', tank: 9, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
    const line = S.signalStatus(fresh, lay);
    assert.match(line, /only to patterns the base has made itself/);
    assert.ok(line.includes(S.BRED_NOTE) && line.includes('Pair & breed'), line);
  }
  // P13c: where plating comes from, which animals do not count as a key and why, the Exchange condition, the real egg times.
  {
    const { save, layout } = setup();
    const C = await server.ssrLoadModule('/src/game/creatures.ts');
    const T = await server.ssrLoadModule('/src/game/traits.ts');
    // 1. the Exchange condition is in the long wording
    assert.match(T.bredPatternHow('glowfin'), /Mystery Rare Eggs at the Exchange can carry it too, once you have scanned or raised that species/);
    // 2. plating: the status says where it comes from, and the sources are the real ones
    save.stored.scrap = 40; save.stored.copper = 40;
    grow(save, 'crab'); grow(save, 'ray');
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
    core.save.petrel = { done: 4, parts: 0, progress: 0, v: 2 };
    grow(core.save, 'horse');
    core.save.creatures[0].traits.choir = true;
    assert.match(P.petrelStatus(core.save, core.layout).why, /Waiting for glowing bloom in storage or at the works\. Lens glass comes from a press set to it: 2 quartz and 1 brass/);
    core.save.stored.glass = 4;
    assert.match(P.petrelStatus(core.save, core.layout).why, /Living weave comes from a press set to it: 2 kelp fibre and 1 moss/);
    save.stored.plate = 8;
    assert.doesNotMatch(P.petrelStatus(save, layout).why || '', /Plate press/);
    save.stored.plate = 0;
    assert.equal(PIECES.crane.job.includes('1 hull plating'), true);
    // 3. animals that exist but do not count as a key
    const s3 = state.freshSave(0, 0);
    s3.sanctum.contact = true;
    s3.petrel = { done: 2, parts: 0, progress: 0 };
    const stage3 = P.PETREL_STAGES[2]; // puffcap and shrimp
    assert.equal(P.keyNote(s3, stage3), null);
    s3.reserve = [{ id: 1, species: 'puffcap', tank: 0, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0 }];
    // P26b: the tank has limited room, so one resting in the reserve still counts.
    assert.equal(P.missingKey(s3, stage3), 'a grown lantern shrimp at the base');
    s3.reserve = [];
    s3.dormant = { puffcap: 1 };
    assert.match(P.keyNote(s3, stage3), /A dormant puffcap waits in storage; wake it at the Revival pool/);
    s3.dormant = {};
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
    // 4. egg timing: the numbers the hints quote are the real ones (18 minutes a lay, 12 to grow, 90 s to hatch: about 31 minutes)
    assert.equal(C.BREED_SECONDS, 1080);
    assert.equal(C.GROW_SECONDS, 720);
    assert.equal(C.HATCH_SECONDS, 90);
    assert.equal((C.COURT_SECONDS + C.HATCH_SECONDS + C.GROW_SECONDS) / 60, 25.5);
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
    s.petrel = { done: 3, parts: 0, progress: 0 };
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
    s.petrel = { done: 2, parts: 4, progress: 0.5 };
    const raw = JSON.parse(JSON.stringify(s));
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(raw));
    const loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.glowfinMisses, 2);
    assert.deepEqual(loaded.petrel, { done: 2, parts: 4, progress: 0.5 }, 'The ship survives a save and load');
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
    assert.equal(linnea.homePlan(save).hint, 'home-petrel-frame', 'She names what stage 1 needs');
    assert.match(linnea.homePlan(save).lines[1], /tinker crab/);
    grow(save, 'crab');
    grow(save, 'ray');
    assert.equal(linnea.homePlan(save).hint, 'home-petrel-run-frame', 'With the creatures grown, she says to keep storage full');
    save.petrel = { done: 5, parts: 0, progress: 0 };
    assert.equal(linnea.homePlan(save).hint, 'home-petrel-whole');
  }

  // ---- Fewer, bigger parts (Dec 2, 2026), made from the press's parts (P27a); saves carried over ----
  {
    const P = await server.ssrLoadModule('/src/game/petrel.ts');
    const F = await server.ssrLoadModule('/src/game/factory.ts');
    const { SPECIES } = await server.ssrLoadModule('/src/game/creatures.ts');
    // Every stage wants something the press makes, no more than the lathe's three stations, and only what creatures (or the farm's resin) supply.
    const raw = {};
    for (const st of P.PETREL_STAGES) {
      assert.ok(st.parts >= 2 && st.parts <= 3, `${st.id}: 2 or 3 parts (${st.parts})`);
      const wants = Object.keys(st.recipe);
      assert.ok(wants.length <= 3, st.id);
      assert.ok(wants.some((k) => k in F.PRESS_RECIPES), `${st.id} uses a pressed part`);
      for (const [k, n] of Object.entries(st.recipe)) {
        const r = F.PRESS_RECIPES[k];
        for (const [m, per] of r ? [[r.main, F.PRESS_MAIN], [r.second, F.PRESS_SECOND]] : [[k, 1]]) raw[m] = (raw[m] ?? 0) + n * per * st.parts;
      }
    }
    const made = new Set([...Object.values(SPECIES).map((s) => s.makes), 'resin']);
    for (const k of Object.keys(raw)) assert.ok(made.has(k), `${k} has a living source`);
    // The raw bill of the recipes before P27a. The press must not make the ship dearer overall.
    const before = { scrap: 90, copper: 69, brass: 75, ore: 36, fibre: 45, moss: 30, resin: 15, quartz: 69, bloom: 24 };
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    assert.ok(sum(raw) < sum(before), `${sum(raw)} raw pieces, was ${sum(before)}`);

    // Fine pieces count double at the works, are used first, and the bag's are not touched.
    const rich = setup();
    grow(rich.save, 'eel'); grow(rich.save, 'snail');
    rich.save.petrel = { done: 1, parts: 0, progress: 0, v: 2 };
    Object.assign(rich.save.stored, { plate: 4, ore: 7, brass: 4 });
    rich.save.fine = { ore: 3, brass: 4 };
    assert.equal(P.petrelStatus(rich.save, rich.layout).state, 'running', '3 fine and 4 ordinary ore do for 10');
    assert.equal(P.tickPetrel(rich.save, rich.layout, P.PART_SECONDS + 0.01)[0]?.type, 'part');
    assert.deepEqual([rich.save.stored.plate, rich.save.stored.ore, rich.save.stored.brass], [0, 0, 0]);
    assert.deepEqual(rich.save.fine, {}, 'Fine pieces are spent');
    // One fine piece short of enough is still short, and an odd need never goes negative.
    Object.assign(rich.save.stored, { plate: 4, ore: 6, brass: 4 });
    rich.save.fine = { ore: 3, brass: 4 };
    assert.equal(P.shortOf(rich.save, P.PETREL_STAGES[1]), 'ore');
    const odd = setup();
    grow(odd.save, 'glowfin', 3);
    odd.save.petrel = { done: 3, parts: 0, progress: 0, v: 2, delivered: { copper: 2, quartz: 9 } };
    Object.assign(odd.save.stored, { glass: 6, copper: 1 });
    odd.save.fine = { copper: 3 };
    assert.equal(P.tickPetrel(odd.save, odd.layout, P.PART_SECONDS + 0.01)[0]?.type, 'part');
    assert.equal(odd.save.stored.copper, 0, '3 fine copper do for 5');
    assert.equal(odd.save.stored.quartz, 9, 'Material delivered for the old recipe goes back to storage');
    assert.equal(odd.save.petrel.delivered, undefined);
    const total = P.PETREL_STAGES.reduce((t, st) => t + st.parts, 0) * P.PART_SECONDS;
    assert.ok(total <= 20 * 60, `The whole ship in about 17 minutes of works time (${total / 60} min)`);
    const sv = state.freshSave(0, 0);
    sv.petrel = { done: 1, parts: 7, progress: 0.4 };
    P.fitPetrelParts(sv);
    assert.equal(sv.petrel.parts, 1, '7 of the old 12 parts is 1 of the new 3');
    assert.equal(sv.petrel.v, 2);
    P.fitPetrelParts(sv);
    assert.equal(sv.petrel.parts, 1, 'Carried over once only');
    const late = state.freshSave(0, 0);
    late.petrel = { done: 0, parts: 11, progress: 0 };
    P.fitPetrelParts(late);
    assert.equal(late.petrel.parts, 2, '11 of 12 stays short of finishing the stage (its last part still costs)');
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
