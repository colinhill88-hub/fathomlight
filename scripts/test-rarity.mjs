/**
 * Phases 22 and 23 (Session B): Node checks for the new inherited traits (size, shape,
 * heirloom lines, the Choir's touch), the tiered odds and the care bonus, the planner's
 * odds, the book's rare forms, and old creatures loading unchanged.
 * Run from scripts/test-progression.mjs (it passes its Vite server in).
 */
import assert from 'node:assert/strict';

export async function runRarityChecks(server) {
  const [state, care, traits, col, rng] = await Promise.all([
    server.ssrLoadModule('/src/game/state.ts'),
    server.ssrLoadModule('/src/game/creatures.ts'),
    server.ssrLoadModule('/src/game/traits.ts'),
    server.ssrLoadModule('/src/game/collection.ts'),
    server.ssrLoadModule('/src/rng.ts'),
  ]);
  const scanner = await server.ssrLoadModule('/src/game/scanner.ts');
  const songMod = await server.ssrLoadModule('/src/game/choirSong.ts');
  // ---- Phase 22: every species, the two new ones included, is complete ----
  {
    assert.ok(care.SPECIES_ORDER.includes('eel') && care.SPECIES_ORDER.includes('horse'), 'The kiln eel and chime seahorse are keepable species');
    for (const sp of care.SPECIES_ORDER) {
      assert.equal(traits.COLOURS[sp].length, 4, `${sp} has 4 colours`);
      assert.equal(traits.PATTERNS[sp].length, 3, `${sp} has 3 glow patterns`);
      assert.equal(traits.SHAPES[sp].length, 3, `${sp} has 3 shapes`);
      assert.ok(scanner.SCAN_ENTRIES.some((e) => e.id === care.SPECIES[sp].scan), `${sp} has a scanner entry`);
      assert.ok(care.PLANTS[care.SPECIES[sp].plant], `${sp} likes a real plant`);
    }
    const save = state.freshSave(0, 0);
    assert.equal(care.wildAllowed(save, 'eel'), true, 'A founding pair of eels can be taken from the wild');
    assert.equal(col.pageOf(save, 'horse').filled, 0, 'The seahorse has an empty book page');
  }
  const N = 100000;
  const plain = { colour: 0, pattern: 0, gen: 1 };
  const sample = (a, b, care = 1, opts = {}, n = N) => {
    const r = rng.mulberry32(99);
    const out = { tiny: 0, giant: 0, s1: 0, s2: 0, heir: 0, choir: 0 };
    for (let i = 0; i < n; i++) {
      const t = traits.inherit(a, b, r, care, opts);
      if (t.size === 'tiny') out.tiny++;
      if (t.size === 'giant') out.giant++;
      if (t.shape === 1) out.s1++;
      if (t.shape === 2) out.s2++;
      if (t.heirloom) out.heir++;
      if (t.choir) out.choir++;
    }
    for (const k in out) out[k] /= n;
    return out;
  };
  const near = (x, want, tol, what) => assert.ok(Math.abs(x - want) < tol, `${what}: ${x.toFixed(4)} (want about ${want.toFixed(4)})`);

  // ---- Tiered rarity from two ordinary parents (Colin: uncommon 1 in 8, rare 1 in 25, heirloom/Choir 1 in 100 or rarer) ----
  {
    const o = sample(plain, plain);
    near(o.tiny + o.giant, 1 / 8, 0.006, 'A size variant is about 1 in 8 (uncommon)');
    near(o.s1, 1 / 8, 0.006, 'The second shape is about 1 in 8 (uncommon)');
    near(o.s2, 1 / 25, 0.004, 'The third shape is about 1 in 25 (rare)');
    assert.equal(o.heir, 0, 'No heirloom before the 4th generation');
    assert.equal(o.choir, 0, 'No Choir-touched egg before first contact');
    const g3 = { ...plain, gen: 3 };
    const h = sample(g3, g3, 1, {}, 300000);
    near(h.heir, 1 / 100, 0.0015, 'An heirloom is about 1 in 100 from the 4th generation');
    const c = sample(plain, plain, 1, { contact: true }, 300000);
    near(c.choir, traits.CHOIR_ODDS, 0.0012, 'Choir-touched is about 1 in 150 after contact');
    assert.ok(traits.CHOIR_ODDS <= 1 / 100 && traits.HEIRLOOM_ODDS <= 1 / 100, 'The rarest tier is 1 in 100 or rarer');
  }

  // ---- Great care makes every fresh chance about twice as likely ----
  {
    const g3 = { ...plain, gen: 3 };
    const low = sample(g3, g3, 1, { contact: true }, 300000);
    const high = sample(g3, g3, 2, { contact: true }, 300000);
    for (const k of ['tiny', 'giant', 's1', 's2', 'heir', 'choir']) {
      const ratio = high[k] / low[k];
      assert.ok(ratio > 1.7 && ratio < 2.3, `Great care makes ${k} about twice as likely (×${ratio.toFixed(2)})`);
    }
  }

  // ---- Traits run in families ----
  {
    const giant = { ...plain, size: 'giant', shape: 2 };
    const o = sample(giant, giant);
    assert.ok(o.giant > 0.7, `Two giants mostly have giant young (${o.giant.toFixed(2)})`);
    assert.ok(o.s2 > 0.6, `Two parents with the rare shape mostly pass it on (${o.s2.toFixed(2)})`);
    const one = sample(giant, plain);
    assert.ok(one.giant > 0.35 && one.giant < 0.5, `One giant parent: some giant young (${one.giant.toFixed(2)})`);
    const heir = sample({ ...plain, heirloom: true }, plain);
    near(heir.heir, 0.5, 0.01, 'One heirloom parent passes the line on about half the time (any generation)');
    const both = sample({ ...plain, heirloom: true }, { ...plain, heirloom: true });
    near(both.heir, 0.85, 0.01, 'Two heirloom parents: most young carry it');
    const ch = sample({ ...plain, choir: true }, plain, 1, { contact: true });
    near(ch.choir, 1 / 12, 0.004, "A Choir-touched parent passes the Choir's light on about 1 in 12");
    assert.equal(traits.choirChance({ ...plain, choir: true }, { ...plain, choir: true }, 2, false), 0, 'Never before contact, even from touched parents');
    // Generation still counts up; the older traits keep their exact draws.
    const r1 = rng.mulberry32(5);
    const t = traits.inherit({ ...plain, gen: 4 }, plain, r1);
    assert.equal(t.gen, 5);
  }

  // ---- The planner's odds match breeding ----
  {
    for (const [a, b, k, opts] of [
      [plain, plain, 1, {}],
      [{ ...plain, size: 'tiny', shape: 1, gen: 3 }, { ...plain, size: 'giant', shape: 2, gen: 2 }, 1.6, { contact: true }],
      [{ ...plain, heirloom: true, choir: true }, plain, 2, { contact: true }],
    ]) {
      const odds = traits.eggOdds(a, b, k, opts);
      const s = sample(a, b, k, opts, 200000);
      near(odds.tiny, s.tiny, 0.004, 'Planner tiny odds');
      near(odds.giant, s.giant, 0.004, 'Planner giant odds');
      near(odds.shape[1], s.s1, 0.004, 'Planner second-shape odds');
      near(odds.shape[2], s.s2, 0.004, 'Planner rare-shape odds');
      near(odds.heirloom, s.heir, 0.004, 'Planner heirloom odds');
      near(odds.choir, s.choir, 0.003, 'Planner Choir odds');
      assert.ok(Math.abs(odds.shape.reduce((x, y) => x + y) - 1) < 1e-9, 'Shape odds add up to 1');
    }
  }

  // ---- Tiers, wild forms and tidy-up ----
  {
    assert.equal(traits.rarityTier(plain), 'common');
    assert.equal(traits.rarityTier({ ...plain, size: 'tiny' }), 'uncommon');
    assert.equal(traits.rarityTier({ ...plain, shape: 2 }), 'rare');
    assert.equal(traits.rarityTier({ ...plain, heirloom: true }), 'legendary');
    assert.equal(traits.rarityTier({ ...plain, choir: true }), 'legendary');
    let shape2 = 0;
    let sized = 0;
    const r = rng.mulberry32(3);
    for (let i = 0; i < 20000; i++) {
      const f = traits.wildForms(r);
      if (f.shape === 2) shape2++;
      if (f.size) sized++;
    }
    assert.equal(shape2, 0, 'The rare shape is never found in the wild');
    near(sized / 20000, 1 / 8, 0.01, 'Wild creatures are tiny or giant about 1 in 8');
    const messy = { colour: 1, pattern: 0, size: 'huge', shape: 7, heirloom: 'yes', choir: 1 };
    traits.cleanTraits(messy);
    assert.deepEqual(messy, { colour: 1, pattern: 0 }, 'Malformed new traits are dropped');
    assert.match(traits.traitText('glowfin', { colour: 3, pattern: 2, size: 'giant', shape: 1, heirloom: true, radiant: true }), /giant · sail fin · heirloom · radiant/);
  }

  // ---- Old creatures load unchanged, with sensible default traits ----
  {
    // A creature from before milestone 9 (no traits) keeps exactly the looks its id gave it: no size, no shape.
    for (let id = 1; id < 300; id++) {
      const t = traits.traitsOf({ id });
      assert.equal(t.size, undefined);
      assert.equal(t.shape, undefined);
      assert.equal(t.heirloom, undefined);
    }
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const s = state.freshSave(0, 0);
    s.creatures.push({ id: 1, species: 'glowfin', tank: 5, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0 });
    s.creatures.push({ id: 2, species: 'ray', tank: 5, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 2, pattern: 1, gen: 3, radiant: true } });
    s.book = { 'ray:2:1': { src: 'bred', gen: 3, t: 10, radiant: true } };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const { data, loaded } = state.loadSave(0, 0);
    assert.ok(loaded);
    assert.deepEqual(data.creatures[1].traits, { colour: 2, pattern: 1, gen: 3, radiant: true }, 'Saved traits load as they were');
    assert.equal(data.bookForms, undefined, 'No rare forms page until it is used');
    col.book(data);
    assert.deepEqual(data.bookForms, {}, 'Ordinary creatures add nothing to the rare forms page');
    assert.equal(col.sweepBook(data).length, 1, 'The old glowfin goes into the book (it was not recorded before)');
    // New fields survive a round trip; malformed ones are dropped.
    data.creatures[1].traits.size = 'giant';
    data.creatures[1].traits.heirloom = true;
    state.writeSave(data);
    const back = state.loadSave(0, 0).data;
    assert.equal(back.creatures[1].traits.size, 'giant');
    assert.equal(back.creatures[1].traits.heirloom, true);
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, bookForms: 4, creatures: [{ ...s.creatures[1], traits: { colour: 2, pattern: 1, size: 'enormous', shape: 'fan' } }] }));
    const bad = state.loadSave(0, 0).data;
    assert.equal(bad.bookForms, undefined);
    assert.deepEqual(bad.creatures[0].traits, { colour: 2, pattern: 1 });
    delete globalThis.localStorage;
  }

  // ---- The book's rare forms: news, hatch tiers and the forms reward ----
  {
    const save = state.freshSave(0, 0);
    const egg = (t) => ({ id: save.nextCreatureId++, species: 'crab', tank: 1, stage: 'young', growth: 0, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { gen: 2, ...t } });
    const a = egg({ colour: 0, pattern: 0, size: 'tiny' });
    let n = col.kindNews(save, a);
    assert.deepEqual(n.newForms, ['tiny']);
    assert.equal(col.hatchTier({ ...n, newColour: false, newPattern: false, newKind: false }), 'notable', 'A first tiny one gets a reward card');
    col.record(save, a);
    assert.deepEqual(col.kindNews(save, egg({ colour: 0, pattern: 0, size: 'tiny' })).newForms, [], 'Only the first of a form is news');
    const rare = col.kindNews(save, egg({ colour: 0, pattern: 0, shape: 2 }));
    assert.equal(col.hatchTier(rare), 'major', 'A first rare shape is a major moment');
    const heir = col.kindNews(save, egg({ colour: 0, pattern: 0, heirloom: true }));
    assert.equal(col.hatchTier(heir), 'major', 'A first heirloom is a major moment');
    for (const t of [{ size: 'giant' }, { shape: 1 }, { shape: 2 }]) {
      const c = egg({ colour: 0, pattern: 0, ...t });
      save.creatures.push(c);
      col.record(save, c);
    }
    save.bookClaimed = [];
    const got = col.claimBookRewards(save).map((r) => r.id);
    assert.ok(got.includes('forms:crab'), 'Every size and shape of a species gives a reward');
    assert.ok(!col.claimBookRewards(save).some((r) => r.id === 'forms:crab'), 'Only once');
    // Restocking keeps size and the uncommon shape, not the rare shape or heirloom.
    col.restock(save, 'crab', { colour: 1, pattern: 0, gen: 3, size: 'giant', shape: 2, heirloom: true });
    assert.deepEqual(save.restocked.crab[0], { colour: 1, pattern: 0, gen: 1, size: 'giant' });
  }

  // ---- Phase 23: the Choir's song grows with the collection; the companion is optional ----
  {
    const save = state.freshSave(0, 0);
    let id = 1;
    const keep = (species, colour, pattern, extra = {}) => {
      const c = { id: id++, species, tank: 1, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour, pattern, gen: 2, ...extra } };
      save.creatures.push(c);
      return c;
    };
    keep('glowfin', 0, 0);
    keep('puffcap', 1, 1);
    col.sweepBook(save);
    const small = songMod.choirSong(save);
    assert.equal(small.tier, 0, 'A small collection: the ending plays as before');
    assert.equal(small.words.length, 2);
    assert.equal(small.outstanding, false);
    // A big, varied, rare collection.
    for (const sp of care.SPECIES_ORDER) for (let c = 0; c < 4; c++) for (let p = 0; p < 2; p++) keep(sp, c, p);
    keep('ray', 3, 2, { radiant: true });
    keep('crab', 0, 0, { heirloom: true, shape: 2 });
    col.sweepBook(save);
    const big = songMod.choirSong(save);
    assert.equal(big.tier, 3, `A varied, rare collection: the richest song (richness ${big.richness.toFixed(2)})`);
    assert.equal(big.outstanding, true, 'An outstanding collection gets the special line');
    assert.equal(big.species, care.SPECIES_ORDER.length);
    assert.ok(big.words.some((w) => w.legendary && w.species === 'crab'), 'The heirloom line is sung with a shimmer');
    assert.ok(big.words.length >= 16, 'It sings back every pattern the book holds');
    // Companion: only a raised creature carried in the jar.
    assert.equal(songMod.companion(save), null, 'No companion: the ending plays as before');
    save.jar = { species: 'eel', stage: 'young', traits: { colour: 0, pattern: 0, gen: 1 } };
    assert.equal(songMod.companion(save), null, 'A wild catch in the jar is not a companion');
    const pip = save.creatures[0];
    save.jar = { species: pip.species, stage: 'grown', keep: pip };
    assert.equal(songMod.companion(save), pip, 'A raised creature in the jar joins the song');
    assert.match(songMod.companionWord(pip).name, /Glowfin · /);
  }

  // ---- Colin (after Session B): the Creature room, slower breeding, bigger tanks ----
  {
    const { BaseLayout } = await server.ssrLoadModule('/src/game/base.ts');
    assert.equal(care.BREED_SECONDS, 1080, 'A pair lays every 18 minutes (slowed again on Nov 25, 2026)');
    assert.equal(care.GROW_SECONDS, 720, 'Young take 12 minutes to grow');
    // The unified Grand Sanctuary Tank (Nov 25, 2026): every tank has room for all your creatures.
    assert.ok(care.tankCapacity(new BaseLayout([{ id: 1, kind: 'tank', gx: 0, gy: 0, rot: 0 }]), 1) >= 999, 'Tanks have room for every creature');
    // With room for everyone (Nov 25, 2026), crowding no longer slows breeding.
    assert.equal(care.crowding(6, 12), 1);
    assert.equal(care.crowding(12, 12), 1, 'A busy tank breeds at full speed');
    const world = () => {
      const layout = new BaseLayout([
        { id: 1, kind: 'tank', gx: 0, gy: 0, rot: 0 },
        { id: 2, kind: 'gtank', gx: 4, gy: 0, rot: 0 },
        { id: 3, kind: 'hatch', gx: 9, gy: 0, rot: 0 },
      ]);
      for (const id of [1, 2, 3]) layout.powered.add(id);
      layout.powerRate = () => 1; // as if the base had plenty of power
      const save = state.freshSave(0, 0);
      save.tankData[1] = { water: 1, plant: 'coral' };
      save.tankData[2] = { water: 1, plant: 'grass' };
      return { save, layout };
    };
    const young = (save, species, from) => {
      const c = { id: save.nextCreatureId++, species, tank: -1, stage: 'young', growth: 0, fed: 1, comfort: 0.5, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 2 }, from };
      save.nursery.push(c);
      return c;
    };
    {
      const { save, layout } = world();
      const c = young(save, 'glowfin', 2);
      assert.equal(care.settleYoung(save, layout, c), 2, "It swims to its parents' tank first");
      assert.equal(save.nursery.length, 0);
      assert.ok(save.creatures.includes(c));
      const d = young(save, 'ray');
      assert.equal(care.settleYoung(save, layout, d), 2, 'Otherwise to a tank with its favourite plant');
      // Every species gets along since the Nov 25, 2026 redesign (no dislikes), so puffcaps in both
      // tanks no longer push a young glowfin out to the reserve: it goes to its parents' tank.
      care.newCreature(save, 'puffcap', 'grown', 1);
      care.newCreature(save, 'puffcap', 'grown', 2);
      const e = young(save, 'glowfin', 1);
      assert.equal(care.settleYoung(save, layout, e), 1, "Its parents' tank, puffcaps and all");
    }
    {
      // Tanks never fill now (Nov 25, 2026): a young one settles into its parents' tank however busy it is.
      const layout = new BaseLayout([{ id: 1, kind: 'tank', gx: 0, gy: 0, rot: 0 }]);
      layout.powered.add(1);
      const save = state.freshSave(0, 0);
      save.tankData[1] = { water: 1, plant: 'coral' };
      while (care.creaturesIn(save, 1).length < 12) care.newCreature(save, 'snail', 'grown', 1);
      const c = young(save, 'snail', 1);
      assert.equal(care.settleYoung(save, layout, c), 1, 'A busy tank still takes it');
      assert.ok(!save.nursery.includes(c));
    }
    {
      // Hatching in the Creature room settles it at once, unless switched off.
      const { save, layout } = world();
      const egg = { id: save.nextCreatureId++, species: 'ray', tank: -1, stage: 'egg', growth: 0.999, fed: 1, comfort: 0.5, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 2 }, from: 2 };
      save.nursery.push(egg);
      const ev = care.tickCare(save, layout, 5).find((x) => x.type === 'nursery-hatched');
      assert.equal(ev?.home, 2, 'A hatchling swims home by itself');
      assert.equal(save.nursery.length, 0);
      const { save: s2, layout: l2 } = world();
      s2.autoSettle = false;
      const egg2 = { ...egg, id: 77, stage: 'egg', growth: 0.999, tank: -1 };
      s2.nursery.push(egg2);
      const ev2 = care.tickCare(s2, l2, 5).find((x) => x.type === 'nursery-hatched');
      assert.equal(ev2?.home, null, 'Switched off: it waits for you, as before');
      assert.equal(s2.nursery.length, 1);
    }
    {
      // A happy pair lays in about BREED_SECONDS, and since Nov 25, 2026 a busy tank lays just as fast.
      // (Eggs are laid right in the tank now, not the nursery.)
      const lays = (fill) => {
        const { save, layout } = world();
        const [a, b] = [care.newCreature(save, 'glowfin', 'grown', 1), care.newCreature(save, 'glowfin', 'grown', 1)];
        while (care.creaturesIn(save, 1).length < fill) care.newCreature(save, 'snail', 'egg', 1);
        const laid = () => save.creatures.some((x) => x.species === 'glowfin' && x.stage === 'egg');
        let t = 0;
        while (!laid() && t < 4000) {
          for (const x of save.creatures) x.fed = 1;
          for (const x of [a, b]) x.comfort = 1;
          save.tankData[1].water = 1;
          care.tickCare(save, layout, 5);
          t += 5;
        }
        return t;
      };
      const roomy = lays(2);
      const packed = lays(12);
      assert.ok(roomy >= care.BREED_SECONDS - 10 && roomy <= care.BREED_SECONDS * 1.2, `A happy pair lays in about ${care.BREED_SECONDS / 60} minutes (${roomy} s)`);
      assert.ok(Math.abs(packed - roomy) <= 10, `A busy tank lays as fast (${packed} s vs ${roomy} s)`);
    }
    // The shoal bonus is capped, so a tank of 24 does not make 4x as much each.
    assert.equal(care.SHOAL_MAX, 1.05);
  }
}

// Run on its own: node scripts/test-rarity.mjs (it also runs inside test-progression.mjs).
if (import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runRarityChecks(server);
    console.log('Rarity checks passed.');
  } finally {
    await server.close();
  }
}
