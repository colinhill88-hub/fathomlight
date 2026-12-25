/** KS-1's build in three stages, and the ring that only she can open (Colin, Dec 22, 2026). Run: node scripts/test-ks1.mjs */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  const state = await load('/src/game/state.ts');
  const sub = await load('/src/game/sub.ts');
  const base = await load('/src/game/base.ts');
  const factory = await load('/src/game/factory.ts');
  const fine = await load('/src/game/fine.ts');
  const { shopList } = await load('/src/game/gear.ts');
  const { goalFor } = await load('/src/game/storygoal.ts');

  const fresh = () => state.freshSave(0, 0);
  const dock = { id: 5, kind: 'dock', gx: 30, gy: 3, rot: 0 };
  const layout = { pieces: [dock], powered: new Set([5]) };
  const keel = () => {
    const s = fresh();
    s.pieces = [dock];
    sub.startSub(s, dock);
    return s;
  };
  const give = (s, m) => { for (const [k, n] of Object.entries(m)) s.stored[k] += n; };
  /** Give a stage exactly what it asks for, section by section, and weld it. */
  const finish = (s) => {
    const stage = sub.ks1Stage(s);
    for (let i = 0; i < stage.parts; i++) {
      give(s, stage.recipe);
      assert.ok(sub.stockKs1(s, layout), `${stage.id} section ${i + 1} starts`);
      assert.equal(sub.fitSection(s).finished, i === stage.parts - 1);
    }
  };

  // Laying the keel is free; the dock takes a whole section's plating at once, and never part of one.
  {
    const s = keel();
    assert.deepEqual([s.sub.stage, sub.ks1Done(s), sub.ks1Stage(s).id], ['frame', 0, 'hull']);
    give(s, { plate: 3 });
    assert.equal(sub.stockKs1(s, layout), false);
    assert.equal(s.stored.plate, 3, 'Short of a section, storage is left alone');
    assert.match(sub.ks1Status(s).why, /Needs 1 hull plating/);
    give(s, { plate: 2 });
    assert.ok(sub.stockKs1(s, layout));
    assert.equal(s.stored.plate, 1);
    assert.equal(sub.stockKs1(s, layout), false, 'One section at a time');
    s.sub.progress = 0.5;
    assert.ok(sub.ks1Frame(s) > 0 && sub.ks1Frame(s) < 0.1);
    const back = sub.ks1Spent(s);
    assert.deepEqual(back, { plate: 4 }, 'What went in can be given back');
  }
  // The Signal array wants plating as well, and comes first: its parts are left until it stands.
  {
    const w = keel();
    w.blueprints = [...new Set([...w.blueprints, 'signal'])];
    w.pieces = w.pieces.filter((p) => p.kind !== 'signal');
    const keep = base.pieceCost('signal', w).cost.plate;
    const recipe = sub.ks1Stage(w).recipe.plate;
    w.stored.plate = recipe;
    const st = sub.ks1Status(w);
    assert.equal(st.state, 'short');
    assert.match(st.why, /kept for the Signal array/);
    w.bag.plate = recipe;
    assert.ok(sub.supplyKs1(w) > 0, 'What he hands over himself is taken');
    const v = structuredClone(w);
    if (v.sub.works) delete v.sub.works.tray;
    v.stored.plate = recipe + keep;
    assert.equal(sub.ks1Status(v).state, 'weld', 'With enough for both, she goes on');
    v.stored.plate = recipe;
    v.pieces.push({ id: 990, kind: 'signal', gx: 0, gy: 0, rot: 0, progress: 1 });
    assert.equal(sub.ks1Status(v).state, 'weld', 'and so she does once the array stands');
  }
  // Told to leave storage alone, it does, and it needs power and her berth.
  {
    const s = keel();
    give(s, { plate: 8 });
    sub.setKs1Wait(s, true);
    assert.equal(sub.stockKs1(s, layout), false);
    sub.setKs1Wait(s, false);
    assert.equal(sub.stockKs1(s, { pieces: [dock], powered: new Set() }), false);
    s.sub.docked = false;
    assert.equal(sub.stockKs1(s, layout), false);
    s.sub.docked = true;
    assert.ok(sub.stockKs1(s, layout));
  }
  // Fine plating goes twice as far, and what Kestrel hands over is not taken twice.
  {
    const s = keel();
    give(s, { plate: 2 });
    fine.addFine(s, 'plate');
    fine.addFine(s, 'plate');
    assert.ok(sub.stockKs1(s, layout), 'Two fine plates make a section');
    assert.deepEqual([s.stored.plate, fine.fineOf(s, 'plate')], [0, 0]);
    sub.fitSection(s);
    s.bag.plate = 6;
    assert.equal(sub.supplyKs1(s), 4);
    assert.deepEqual([s.bag.plate, s.sub.works.tray.plate, fine.heldOf(s, 'plate')], [2, 4, 6]);
    assert.ok(sub.stockKs1(s, layout));
    assert.deepEqual([s.stored.plate, s.sub.works.tray], [0, undefined]);
  }
  // Hull, then lens glass opens at the press, then she sails, then the deep shell and her song.
  {
    const s = keel();
    const makes = () => factory.openRecipes(s).map((r) => r.makes);
    assert.deepEqual(makes(), ['plate']);
    finish(s);
    assert.deepEqual([s.sub.stage, makes()], ['frame', ['plate', 'glass']]);
    assert.ok(factory.setPressRecipe(s, 9, 'glass'));
    finish(s);
    assert.deepEqual([s.sub.stage, !!s.sub.plating, sub.ks1Stage(s).id], ['built', false, 'shell']);
    assert.equal(sub.ks1Status(s).state, 'locked', 'The deep shell waits for the probe');
    s.finds.push('hulllogs');
    assert.equal(sub.ks1Status(s).state, 'short');
    s.signals.decoded = ['sig1', 'sig2', 'sig3', 'sig4'];
    assert.equal(sub.ringReady(s), false, 'The song needs her shell');
    finish(s);
    assert.deepEqual([s.sub.plating, sub.ks1Stage(s), sub.ringReady(s)], [true, null, true]);
    s.gear.push('resonator');
    assert.equal(sub.ringReady(s), false, 'Given once');
    const deaf = keel();
    [0, 1].forEach(() => finish(deaf));
    deaf.finds.push('hulllogs');
    finish(deaf);
    assert.equal(sub.ringReady(deaf), false, 'Her shell needs the four patterns');
  }
  // Windows and shell cost a third less (Colin, Dec 25, 2026). A tray filled at the old price loses nothing.
  {
    const s = keel();
    finish(s);
    assert.deepEqual(sub.ks1Stage(s).recipe, { glass: 1, copper: 3 });
    s.sub.works.tray = { glass: 2, copper: 1 };
    s.stored.copper = 2;
    s.stored.glass = 0;
    assert.ok(sub.stockKs1(s, layout));
    assert.deepEqual([s.stored.glass, s.stored.copper, s.sub.works.tray], [1, 0, undefined], 'The spare glass goes to storage');
    sub.fitSection(s);
    give(s, { glass: 1, copper: 6 });
    while (sub.stockKs1(s, layout)) sub.fitSection(s);
    assert.deepEqual([s.sub.stage, sub.ks1Stage(s).id, sub.ks1Stage(s).recipe], ['built', 'shell', { plate: 2, ore: 3 }]);
  }
  // The Workshop no longer sells the resonator; whoever has one keeps it.
  {
    const s = fresh();
    s.blueprints.push('resonator');
    assert.ok(!shopList(s).includes('resonator'));
    s.gear.push('resonator');
    assert.ok(shopList(s).includes('resonator'));
  }
  // Saves from before the stages.
  {
    const old = (o) => {
      const s = fresh();
      s.sub = { stage: 'built', dock: 5, x: 0, y: 0, face: 1, hull: 1, air: 600, docked: true, aboard: false, modules: [], hold: {}, lights: true, ...o };
      sub.fitOldSub(s);
      return s;
    };
    assert.equal(sub.ks1Done(old({})), 2, 'A finished KS-1 keeps sailing');
    assert.equal(sub.ks1Done(old({ plating: true })), 3, 'Depth plating is the deep shell');
    const half = old({ stage: 'frame', progress: 0.4 });
    assert.deepEqual([half.sub.stage, sub.ks1Done(half)], ['built', 2], 'A frame already paid for is a boat');
    const shell = old({});
    shell.gear.push('psuit2');
    finish(shell);
    assert.deepEqual([shell.sub.plating, sub.ks1Done(shell)], [true, 3], 'An older KS-1 can still get her shell');
    // It all survives a save and load, half built or settled on the ring.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const s = keel();
    give(s, { plate: 4 });
    sub.stockKs1(s, layout);
    s.sub.ring = true;
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const back = state.loadSave(0, 0).data.sub;
    delete globalThis.localStorage;
    assert.deepEqual([back.works, back.ring, back.stage], [{ done: 0, parts: 0, paid: true }, true, 'frame']);
  }
  // The goal says what she lacks, or how to begin.
  {
    const s = fresh();
    assert.match(goalFor(s, 'sanctum-ks1').near, /In Build, join a Moon pool dock/);
    const k = keel();
    assert.deepEqual(goalFor(k, 'sanctum-ks1').title, 'KS-1: hull');
    // It asks for the whole stage at once, as what there is to find, and says when it is the press's turn.
    const near = (q) => goalFor(q, 'sanctum-ks1');
    assert.match(near(k).near, /In Build, join a Plate press/);
    k.pieces = [dock, { id: 9, kind: 'press', gx: 0, gy: 0, rot: 0, progress: 1 }];
    k.lines = [];
    assert.match(near(k).near, /^Find 32 scrap metal and 16 copper nodules\. Scrap/);
    assert.equal(near(k).x, undefined);
    finish(k);
    assert.match(near(k).near, /Set the press to lens glass/);
    assert.equal(near(k).room, 'press');
    factory.setPressRecipe(k, 9, 'glass');
    assert.match(near(k).near, /6 quartz.*3 brass.*9 copper.*wrecks/);
    assert.ok(near(k).x > 0 && near(k).haul, 'Brass is far off: the goal points there');
    k.bag.brass = 3;
    assert.match(near(k).near, /^Find (?!.*brass).*quartz/);
    assert.equal(near(k).x, undefined, 'What is in the bag is not looked for');
    Object.assign(k.stored, { quartz: 6, copper: 9 });
    assert.match(near(k).near, /Put what you carry into storage/);
    k.bag.brass = 0;
    k.stored.brass = 3;
    assert.match(near(k).near, /^Load the press: 2 quartz \+ 1 brass/);
    k.lines = [{ id: 1, kind: 'belt', from: 3, to: 9 }];
    assert.match(near(k).near, /The press is making/);
    k.machines[9] = { ...k.machines[9], glass: 3 };
    assert.match(near(k).near, /Carry it to storage/);
    k.machines[9].glass = 0;
    k.stored.glass = 3;
    assert.deepEqual(sub.ks1Rest(k), []);
    while (sub.stockKs1(k, layout)) sub.fitSection(k);
    k.gear.push('psuit2');
    factory.setPressRecipe(k, 9, 'plate');
    assert.match(near(k).near, /9 vent ore.*trench/);
    assert.ok(near(k).x > 20000, 'Vent ore: to the trench');
  }
  // The crew patches a berthed hull to a quarter, for nothing, and only in the berth. The goal says she can go, and what mends her.
  {
    const s = keel();
    s.pieces.push({ id: 9, kind: 'press', gx: 32, gy: 3, rot: 0 });
    Object.assign(s.sub, { stage: 'built', works: { done: 3, parts: 0 }, docked: false, hull: 0 });
    assert.equal(sub.crewPatch(s.sub), false, 'Not out on the reef');
    s.sub.docked = true;
    assert.ok(sub.crewPatch(s.sub));
    assert.equal(s.sub.hull, 0.25);
    assert.equal(sub.crewPatch(s.sub), false, 'Only ever up to a quarter');
    assert.equal(sub.repairCost(s.sub.hull), 3);
    factory.setPressRecipe(s, 9, 'plate');
    const goal = () => goalFor(s, 'sanctum-door');
    assert.match(goal().title, /out, or mend her/);
    assert.match(goal().near, /25%.*3 hull plating.*scrap/);
    assert.equal(goal().haul, undefined);
    s.stored.plate = 3;
    assert.match(goal().near, /You have it/);
    assert.equal(goal().room, 'dock');
    s.sub.hull = 0.6;
    assert.match(goal().title, /stone door/, 'A dent does not hold her back');
    assert.equal(sub.crewPatch(s.sub), false, 'A better hull is left alone');
    s.sub.hull = 0.25;
    s.sub.docked = false;
    assert.match(goal().title, /stone door/, 'Out again, the door is the goal');
  }
  assert.ok(base.PIECES.dock);
  console.log("KS-1: three stages, fine pieces, hand-over, older saves and the Choir's ring pass");
} finally {
  await server.close();
}
