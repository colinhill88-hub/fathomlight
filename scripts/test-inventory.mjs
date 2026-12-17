/**
 * P10d: discarding cargo, the full-bag warning, one hold per door and one repair per drone.
 * Seeded saves, no browser. Run from scripts/test-progression.mjs.
 */
import assert from 'node:assert/strict';

export async function runInventoryChecks(server) {
  const [state, bag, { ReleaseLatch }, { firstDiveCue }, { BaseLayout }, { repairStep }] = await Promise.all(
    ['/src/game/state.ts', '/src/game/bag.ts', '/src/controls/latch.ts', '/src/game/firstdive.ts', '/src/game/base.ts', '/src/actors/drone.ts']
      .map((p) => server.ssrLoadModule(p)),
  );
  const { discardFromBag, DiscardAsk, kgShort, fullBagText } = bag;
  const { freshSave, carriedKg, bagHasRoom, bagLimits, MATERIALS } = state;
  const full = () => {
    const s = freshSave(0, 0);
    Object.assign(s.bag, { scrap: 4, copper: 3, quartz: 4, fibre: 2 });
    Object.assign(s.stored, { scrap: 7, ore: 2 });
    return s;
  };

  // One unit, then a whole stack: weight and room follow at once; storage never moves.
  {
    const s = full();
    const stored = JSON.stringify(s.stored);
    const before = carriedKg(s);
    assert.equal(discardFromBag(s, 'scrap', 1), 1);
    assert.equal(s.bag.scrap, 3);
    assert.equal(carriedKg(s), before - MATERIALS.scrap.kg);
    assert.equal(discardFromBag(s, 'quartz', s.bag.quartz), 4);
    assert.equal(s.bag.quartz, 0);
    assert.equal(carriedKg(s), before - MATERIALS.scrap.kg - 4 * MATERIALS.quartz.kg);
    assert.equal(JSON.stringify(s.stored), stored);
  }

  // Never negative, never more than carried, never creates anything; an empty bag is a no-op.
  {
    const s = full();
    assert.equal(discardFromBag(s, 'fibre', 99), 2);
    for (const n of [1, -3, 0, NaN, 0.5]) assert.equal(discardFromBag(s, 'fibre', n), 0);
    assert.equal(discardFromBag(s, 'copper', -5), 0);
    assert.deepEqual([s.bag.fibre, s.bag.copper], [0, 3]);
    const empty = freshSave(0, 0);
    const json = JSON.stringify(empty);
    for (const k of state.MATERIAL_ORDER) assert.equal(discardFromBag(empty, k, 1), 0);
    assert.equal(JSON.stringify(empty), json);
  }

  // Asking is not doing: keep, cancel and a second yes all leave the bag alone.
  {
    const s = full();
    const ask = new DiscardAsk();
    ask.ask('scrap', true);
    ask.ask('scrap', true); // "Keep"
    assert.equal(ask.take(s), null);
    ask.ask('scrap', false);
    ask.cancel();
    assert.equal(ask.take(s), null);
    ask.ask('scrap', false);
    ask.ask('copper', true); // a different row replaces the question
    assert.deepEqual(ask.take(s), { kind: 'copper', count: 3 });
    assert.equal(ask.take(s), null, 'one yes, one discard');
    assert.equal(s.bag.scrap, 4);
  }

  // Full-bag text: what is carried, what the thing weighs, what to free, how to get there.
  {
    const s = freshSave(0, 0);
    s.bag.scrap = 9; // 22.5 kg
    s.bag.fibre = 1;
    const kg = carriedKg(s);
    assert.equal(bagHasRoom(s, 'scrap'), false);
    const need = kgShort(s, 'scrap');
    assert.ok(need > 0 && kg + MATERIALS.scrap.kg - need <= bagLimits(s).max + 1e-6);
    const text = fullBagText(s, 'scrap', 'Press I, then choose Bag,');
    for (const part of [`${kg} of ${bagLimits(s).max} kg`, `${MATERIALS.scrap.kg} kg`, `free ${need} kg`, 'Press I']) assert.ok(text.includes(part), part);
    discardFromBag(s, 'scrap', 1);
    assert.equal(bagHasRoom(s, 'scrap'), true);
    assert.equal(kgShort(s, 'scrap'), 0);
  }

  // Reload keeps the discard, and the blackout bag on the seabed is untouched.
  {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const s = full();
    s.dropped = { x: 100, y: 200, items: { scrap: 3, brass: 1 } };
    const dropped = JSON.stringify(s.dropped);
    discardFromBag(s, 'scrap', 4);
    assert.equal(JSON.stringify(s.dropped), dropped);
    assert.equal(state.writeSave(s), true);
    const { data } = state.loadSave(0, 0);
    delete globalThis.localStorage;
    assert.equal(data.bag.scrap, 0);
    assert.equal(data.bag.copper, 3);
    assert.equal(data.stored.scrap, 7);
    assert.equal(JSON.stringify(data.dropped), dropped);
  }

  // The live checklist stops counting what was thrown away (bag and storage together).
  {
    const s = freshSave(0, 0);
    Object.assign(s, { scans: ['puffcap'], kit: { ...s.kit, jar: true }, drone: 'active', jar: { species: 'puffcap', stage: 'young' } });
    Object.assign(s.bag, { scrap: 2, quartz: 1 });
    const row = () => JSON.stringify(firstDiveCue(s, 0).items);
    const had = row();
    discardFromBag(s, 'scrap', 2);
    assert.notEqual(row(), had);
    // With the game's own layout passed in, the cue reads the same.
    assert.deepEqual(firstDiveCue(s, 0, false, 0, true, undefined, new BaseLayout(s.pieces)), firstDiveCue(s, 0));
  }

  // One hold, one door: it stays locked however long it is held, and a new press works.
  {
    const latch = new ReleaseLatch();
    assert.equal(latch.read(true), false);
    latch.arm(); // went through
    for (let i = 0; i < 600; i++) assert.equal(latch.read(true), true);
    assert.equal(latch.read(false), false);
    assert.equal(latch.read(true), false);
  }

  // P13k: recovering a dropped bag never goes over the full load; the rest stays in it.
  {
    const s = freshSave(0, 0);
    Object.assign(s.bag, { copper: 6 }); // 18 kg of 24
    s.dropped = { x: 100, y: 100, items: { scrap: 4, quartz: 2, fibre: 3 } };
    const { taken, left } = bag.splitDropped(s);
    const takenKg = Object.entries(taken).reduce((a, [k, n]) => a + n * MATERIALS[k].kg, 0);
    assert.ok(carriedKg(s) + takenKg <= bagLimits(s).max + 1e-9, 'never over the full load');
    for (const k of ['scrap', 'quartz', 'fibre']) assert.equal((taken[k] ?? 0) + (left[k] ?? 0), s.dropped.items[k], `${k} is all accounted for`);
    assert.ok(Object.keys(left).length > 0, 'something stays at the marker');
    // An old save that is already over capacity takes nothing and loses nothing.
    Object.assign(s.bag, { copper: 9 });
    const over = bag.splitDropped(s);
    assert.deepEqual(over.taken, {});
    assert.deepEqual(over.left, s.dropped.items);
    // Room for everything takes everything.
    s.bag.copper = 0;
    assert.deepEqual(bag.splitDropped(s).left, {});
  }

  // P13k: the dropped bag leads the goal only while the caller says so; the real goal shows otherwise.
  {
    const s = freshSave(0, 0);
    Object.assign(s, { scans: ['puffcap'], kit: { ...s.kit, jar: true }, drone: 'active' });
    s.dropped = { x: 0, y: 500, items: { scrap: 1 } };
    assert.equal(firstDiveCue(s, 0).id, 'bag');
    const real = firstDiveCue(s, 0, false, 0, true, undefined, undefined, false);
    assert.equal(real.id, 'catch');
    assert.ok(real.title && real.items.length, 'the Rebuild Kestrel checklist is up as soon as the drone works');
    assert.match(real.title, /Step 1 of 3/);
  }

  // A held repair finishes once, and is out of reach in the very frame it finishes.
  {
    const drone = { mode: 'stranded', inReach: true, repairProgress: 0 };
    let repaired = 0;
    for (let t = 0; t < 12; t += 0.05) {
      if (!repairStep(drone, 0.05, true)) continue;
      assert.equal(drone.inReach, false, 'no second repair, and no "need materials", on this frame');
      repaired++;
    }
    assert.equal(repaired, 1);
  }
}
