/**
 * Phases 20 and 21 (Session A): Node checks for the collection book, the care bonus to the
 * odds, contentment and hand-feeding, capacity and the reserve, Linnea's requests and
 * restocking. Run from scripts/test-progression.mjs (it passes its Vite server in).
 */
import assert from 'node:assert/strict';

export async function runCreatureCareChecks(server) {
  const [state, { BaseLayout }, care, traits, col, rng] = await Promise.all([
    server.ssrLoadModule('/src/game/state.ts'),
    server.ssrLoadModule('/src/game/base.ts'),
    server.ssrLoadModule('/src/game/creatures.ts'),
    server.ssrLoadModule('/src/game/traits.ts'),
    server.ssrLoadModule('/src/game/collection.ts'),
    server.ssrLoadModule('/src/rng.ts'),
  ]);

  const base = () => {
    const layout = new BaseLayout([
      { id: 1, kind: 'tank', gx: 0, gy: 0, rot: 0 },
      { id: 2, kind: 'gtank', gx: 4, gy: 0, rot: 0 },
      { id: 3, kind: 'hatch', gx: 9, gy: 0, rot: 0 },
    ]);
    for (const id of [1, 2, 3]) layout.powered.add(id);
    const save = state.freshSave(0, 0);
    save.tankData[1] = { water: 1, plant: 'coral' };
    save.tankData[2] = { water: 1, plant: 'coral' };
    return { save, layout };
  };

  // ---- Odds: the care bonus doubles rare results, and the planner's odds match inherit() ----
  {
    const a = { colour: 0, pattern: 0, gen: 1 };
    const b = { colour: 1, pattern: 1, gen: 1 };
    const sample = (care, n = 60000) => {
      const r = rng.mulberry32(42);
      let rare = 0, third = 0, rad = 0;
      for (let i = 0; i < n; i++) {
        const t = traits.inherit(a, b, r, care);
        if (t.colour === 3) rare++;
        if (t.pattern === 2) third++;
        if (t.radiant) rad++;
      }
      return { rare: rare / n, third: third / n, rad: rad / n };
    };
    const low = sample(1), high = sample(2);
    for (const k of ['rare', 'third', 'rad']) {
      const ratio = high[k] / low[k];
      assert.ok(ratio > 1.8 && ratio < 2.2, `Great care makes ${k} about twice as likely (×${ratio.toFixed(2)})`);
    }
    const odds = traits.eggOdds(a, b, 2);
    assert.ok(Math.abs(odds.colour.reduce((x, y) => x + y) - 1) < 1e-9, 'Colour odds add up to 1');
    assert.ok(Math.abs(odds.pattern.reduce((x, y) => x + y) - 1) < 1e-9, 'Pattern odds add up to 1');
    assert.ok(Math.abs(odds.colour[3] - high.rare) < 0.005, `Planner rare colour odds match breeding (${odds.colour[3]} vs ${high.rare})`);
    assert.ok(Math.abs(odds.pattern[2] - high.third) < 0.008, 'Planner third-pattern odds match breeding');
    assert.ok(Math.abs(odds.radiant - high.rad) < 0.005, 'Planner radiant odds match breeding');
    assert.equal(traits.radiantChance({ colour: 0, pattern: 0, radiant: true }, { colour: 0, pattern: 0, radiant: true }, 2), traits.RADIANT_CAP, 'Radiance never becomes certain');
    // care = 1 keeps the old odds exactly (same random draws, same result).
    const r1 = rng.mulberry32(7), r2 = rng.mulberry32(7);
    for (let i = 0; i < 200; i++) assert.deepEqual(traits.inherit(a, b, r1), traits.inherit(a, b, r2, 1));
  }

  // ---- Contentment and hand-feeding ----
  {
    const { save, layout } = base();
    const g = care.newCreature(save, 'glowfin', 'grown', 1);
    const h = care.newCreature(save, 'glowfin', 'grown', 1);
    for (const c of [g, h]) Object.assign(c, { fed: 0.62, comfort: 0.76 });
    save.tankData[1].water = 0.62;
    assert.ok(care.isHappy(save, g), 'A neglected-but-happy creature can still breed');
    assert.equal(care.carePower(save, g, h), 1, 'A pair that only just meets its needs gets the old odds');
    assert.notEqual(care.contentment(save, g).label, 'Content');
    for (const c of [g, h]) Object.assign(c, { fed: 1, comfort: 1, bond: 1 });
    save.tankData[1].water = 1;
    save.tankData[1].decor = ['arch', 'clam'];
    assert.equal(care.contentment(save, g).value, 1, 'Needs met, decorations and a bond with Kestrel: fully content');
    assert.equal(care.contentment(save, g).label, 'Content');
    assert.equal(care.carePower(save, g, h), 2, 'A content, well-kept pair: twice as likely');
    // Hand-feeding: a treat, a bond, then a cooldown.
    const c = care.newCreature(save, 'glowfin', 'young', 2);
    c.fed = 0.3;
    assert.equal(care.handFeed(save, c), null);
    assert.equal(c.bond, care.BOND_PER_FEED);
    assert.ok(Math.abs(c.fed - 0.5) < 1e-9, 'A treat feeds it a little');
    assert.match(care.handFeed(save, c), /treat/, 'One treat at a time');
    save.playSeconds += care.HAND_FEED_COOLDOWN;
    assert.equal(care.handFeed(save, c), null, 'Ready again after the cooldown');
    const egg = care.newCreature(save, 'glowfin', 'egg', 2);
    const ship = await server.ssrLoadModule('/src/game/petrel.ts');
    // P27a: trust and tank Harmony decide how much a creature makes and how much of it is fine.
    {
      const C = await server.ssrLoadModule('/src/game/creatures.ts');
      const { freshSave } = await server.ssrLoadModule('/src/game/state.ts');
      const { fineOf } = await server.ssrLoadModule('/src/game/fine.ts');
      const s = freshSave(0, 0);
      const crab = { id: 1, species: 'crab', tank: 5, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } };
      s.creatures = [crab];
      s.pieces = [{ id: 5, kind: 'gtank', gx: 0, gy: 0, rot: 0 }];
      const grid = { pieces: s.pieces, powered: new Set([5]), powerRate: () => 1, links: new Map() };
      const plain = C.makeRate(s, grid, crab).perMin;
      assert.ok(plain > 0);
      assert.equal(C.fineShare(s, crab), 0, 'A stranger makes nothing fine');
      crab.bond = 0.5;
      const stars = C.tankHarmony(s, 5).stars;
      assert.ok(Math.abs(C.makeRate(s, grid, crab).perMin / plain - 1.25) < 1e-9, 'Half trust: a quarter more');
      assert.ok(Math.abs(C.fineShare(s, crab) - 0.5 * stars / 5) < 1e-9);
      crab.bond = 1;
      assert.ok(Math.abs(C.makeRate(s, grid, crab).perMin / plain - 1.5) < 1e-9, 'Full trust: half as much again');
      assert.equal(C.fineShare(s, crab, { ...C.tankHarmony(s, 5), stars: 5 }), 1, 'Full trust in a five-star tank: all fine');
      crab.stage = 'young';
      assert.equal(C.fineShare(s, crab), 0);
      crab.stage = 'grown';
      // The share adds up over real pieces: no luck, and none counted without a piece in the tray.
      let made = 0, fine = 0;
      const share = C.fineShare(s, crab);
      for (let i = 0; i < 4000 && made < 20; i++) {
        Object.assign(crab, { fed: 1, comfort: 1, sickness: 0 });
        s.tankData['5'].water = 1;
        for (const ev of C.tickCare(s, grid, 2)) if (ev.type === 'made') { made++; if (ev.fine) fine++; }
        const out = s.tankData['5'].out;
        if (out?.scrap) { s.stored.scrap += out.scrap; delete out.scrap; }
      }
      assert.equal(made, 20);
      assert.ok(Math.abs(fine - 20 * share) <= 1, `${fine} fine of 20 at ${share}`);
      assert.equal(fineOf(s, 'scrap'), fine);
    }
    const [frame, , , nav] = ship.PETREL_DELIVERIES;
    assert.equal(save.petrelMentors.glowfin, care.creatureName(c));
    const later = { ...save, creatures: [] };
    assert.equal(ship.deliverySeconds(later, nav), ship.DELIVERY_SECONDS * .8);
    assert.equal(ship.deliverySeconds(later, frame), ship.DELIVERY_SECONDS);
    assert.ok(ship.missingKey(later, ship.stageOf(nav)), 'A mentor cannot bypass breeding');
    assert.ok(care.handFeed(save, egg), 'Eggs are not hand-fed');
    // Earned trust persists between visits.
    const before = c.bond;
    care.tickCare(save, layout, 60);
    assert.equal(c.bond, before, 'Partial trust persists');
    // Breeding stores the parents' names on the egg.
    save.creatures = save.creatures.filter((x) => x.tank === 1);
    // Long enough for one lay at the current breeding time (slowed to BREED_SECONDS on Nov 25, 2026), with margin.
    // Since Colin's Nov 25, 2026 change, the egg is laid right in the tank (not the nursery).
    const eggIn = () => save.creatures.find((x) => x.tank === 1 && x.stage === 'egg' && x.parents);
    for (let i = 0; i < care.BREED_SECONDS * 1.5 && !eggIn(); i++) {
      save.tankData[1].water = 1;
      for (const x of [g, h]) x.fed = 1;
      care.tickCare(save, layout, 1);
    }
    assert.ok(eggIn(), 'A content pair lays an egg in their tank');
    assert.deepEqual([...eggIn().parents].sort(), [care.creatureName(g), care.creatureName(h)].sort(), 'The egg knows its parents');
  }

  // ---- Names ----
  {
    const c = { id: 9, species: 'ray' };
    assert.equal(care.creatureName(c), care.suggestedName(c), 'No chosen name: the suggestion');
    assert.equal(care.creatureName({ ...c, name: 'Biscuit' }), 'Biscuit', 'A chosen name wins');
    // Suggestions vary (the old hash gave ids 1-4 the same name), and old creatures keep theirs.
    const names = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((id) => care.suggestedName({ id, species: 'glowfin' })));
    assert.ok(names.size >= 6, `Suggested names vary (${[...names]})`);
    const olds = state.freshSave(0, 0);
    const kept = care.newCreature(olds, 'glowfin', 'grown', 1);
    const before = care.legacyName(kept);
    assert.equal(care.keepOldNames(olds), true);
    assert.equal(care.creatureName(kept), before, 'A creature kept before the change keeps its old name');
    assert.equal(care.keepOldNames(olds), false, 'Runs once per save');
    assert.equal(care.cleanName('  <b>Sir   Flaps-a-lot the Third</b> '), 'bSir Flaps-a-lot', 'Names are tidied and kept short');
  }

  // ---- Capacity: upgrades, the display aquarium, the reserve, moving, care for all ----
  {
    const { save, layout } = base();
    // P26b (Dec 21, 2026): limited room again. An older save that fitted a size kit keeps its extra room.
    assert.equal(care.tankCapacity(layout, 1, save), 12, 'A tank holds twelve');
    save.tankData[2].level = 1;
    assert.equal(care.tankCapacity(layout, 2, save), 18, 'An extended tank keeps its room');
    save.tankData[2].level = 0;
    assert.match(care.upgradeTank(save, layout, 1), /no more upgrades/, 'No size upgrades any more');
    assert.ok(care.isDisplay(save, layout, 2), 'The Grand tank is the display aquarium');
    assert.equal(care.decorSlots(save, layout, 2), 8, 'The Grand tank has 8 decoration sockets');
    // The reserve: rest, no care, and back again.
    const r = care.newCreature(save, 'ray', 'grown', 1);
    r.fed = 0.2;
    assert.equal(care.moveCreature(save, layout, r.id, 'reserve'), null);
    assert.equal(save.creatures.includes(r), false);
    assert.equal(save.reserve.length, 1);
    care.tickCare(save, layout, 3000);
    assert.equal(care.isSleepy(save, r), false, 'A creature resting in the reserve waits on nothing');
    assert.equal(r.fed, 0.2, 'It does not get hungry there');
    assert.equal(care.moveCreature(save, layout, r.id, 2), null);
    assert.equal(r.tank, 2);
    assert.ok(r.fed >= 0.75, 'It comes back fed');
    assert.equal(save.reserve.length, 0);
    // A tank over its room keeps everyone, but takes no more; the reserve is the way out.
    for (let i = 0; i < 20; i++) care.newCreature(save, 'glowfin', 'young', 1);
    assert.equal(care.moveCreature(save, layout, r.id, 1), care.TANK_FULL);
    assert.equal(r.tank, 2, 'Nothing moved');
    assert.ok(care.creaturesIn(save, 1).length >= 20, 'Nobody is turned out');
    // The reserve opens with any tank now (it used to need the Creature room); with no tank, none.
    const bare = new BaseLayout([{ id: 1, kind: 'dome', gx: 0, gy: 0, rot: 0 }]);
    assert.ok(care.moveCreature(save, bare, r.id, 'reserve'), 'No tank, no reserve');
    // Reserve creatures still count toward the wild's founding pair.
    save.wildCaught.snail = 2;
    save.reserve = [{ ...r, id: 900, species: 'snail', tank: -2 }, { ...r, id: 901, species: 'snail', tank: -2 }];
    assert.equal(care.wildAllowed(save, 'snail'), false, 'Resting creatures count as the founding pair');
    // Care for all: one fibre per hungry tank, every dirty tank scrubbed.
    for (const c of save.creatures) c.fed = 0.3;
    save.tankData[1].water = 0.4;
    save.tankData[2].water = 0.5;
    save.stored.fibre = 1;
    const res = care.careForAll(save, layout);
    assert.deepEqual({ fed: res.fed, cleaned: res.cleaned, short: res.short }, { fed: 1, cleaned: 2, short: 1 }, 'Feeds what it can afford and says how many it could not');
    assert.equal(res.fedTanks.length, 1, 'and names only the tank it fed');
    assert.equal(save.stored.fibre, 0);
  }

  // ---- The book: kinds, the hatching tier, row and page rewards ----
  {
    const { save } = base();
    const mk = (species, colour, pattern, extra = {}) => care.newCreature(save, species, 'young', 1, { colour, pattern, gen: 2, ...extra });
    col.book(save);
    const first = mk('glowfin', 0, 0);
    const news = col.kindNews(save, first);
    assert.equal(news.newKind && news.newColour && news.newPattern, true);
    col.record(save, first);
    assert.equal(col.hatchTier(col.kindNews(save, { ...first, id: 99 })), 'reveal', 'Another of a kind you have: a short reveal');
    assert.equal(col.hatchTier(col.kindNews(save, { id: 98, species: 'glowfin', traits: { colour: 1, pattern: 0 } })), 'notable', 'A first-ever colour: a reward card');
    assert.equal(col.hatchTier(col.kindNews(save, { id: 97, species: 'glowfin', traits: { colour: 3, pattern: 0 } })), 'major', 'The first rare colour: a major card');
    assert.equal(col.hatchTier(col.kindNews(save, { id: 96, species: 'glowfin', traits: { colour: 0, pattern: 0, radiant: true } })), 'major', 'The first radiant of a kind: major');
    // A sweep picks up every kept creature, once.
    mk('glowfin', 1, 0); mk('glowfin', 2, 0);
    assert.equal(col.sweepBook(save).length, 2);
    assert.equal(col.sweepBook(save).length, 0, 'Nothing new on a second sweep');
    assert.equal(col.claimBookRewards(save).length, 0, 'An incomplete row gives nothing');
    mk('glowfin', 3, 0);
    col.sweepBook(save);
    const got = col.claimBookRewards(save);
    assert.equal(got.length, 1, 'A completed row gives one reward');
    assert.equal(Object.values(save.decor).reduce((a, b) => a + b, 0), 1, 'It is a decoration');
    assert.equal(col.claimBookRewards(save).length, 0, 'Rewards are given once');
    for (let p = 1; p < 3; p++) for (let c = 0; c < 4; c++) mk('glowfin', c, p);
    col.sweepBook(save);
    const page = col.claimBookRewards(save);
    assert.equal(page.filter((x) => x.page).length, 1, 'A completed page');
    assert.equal(save.gifts.length, 1, 'gives a rare egg');
    assert.equal(save.gifts[0].traits.radiant, true);
    assert.equal(col.pageOf(save, 'glowfin').complete, true);
    // Old saves: the book fills from what is already kept, with no fanfare.
    const old = base().save;
    care.newCreature(old, 'ray', 'grown', 1, { colour: 2, pattern: 1, gen: 1 });
    delete old.book;
    assert.equal(Object.keys(col.book(old)).length, 1, 'An older save starts with its creatures in the book');
    assert.equal(col.sweepBook(old).length, 0);
  }

  // ---- Linnea's requests ----
  {
    const { save } = base();
    care.newCreature(save, 'ray', 'grown', 1, { colour: 0, pattern: 0, gen: 1 });
    assert.equal(col.topUpRequests(save).length, 0, 'No requests before anything is bred');
    care.newCreature(save, 'ray', 'young', 1, { colour: 1, pattern: 0, gen: 2 });
    col.sweepBook(save);
    const fresh = col.topUpRequests(save);
    assert.equal(fresh.length, col.REQUESTS_OPEN, 'She opens two requests');
    assert.equal(col.topUpRequests(save).length, 0, 'No more while two are open');
    const again = JSON.parse(JSON.stringify(save));
    again.requests = undefined;
    col.topUpRequests(again);
    assert.deepEqual(again.requests.active, save.requests.active, 'Requests are the same for the same save (no reshuffling on reload)');
    for (const q of save.requests.active) assert.equal(col.book(save)[col.kindKey(q.species, q.colour, q.pattern)], undefined, 'She asks for a kind the book is missing');
    // Show her a matching creature in the jar: the reward, and the creature stays yours.
    const q = save.requests.active[0];
    const kept = care.newCreature(save, q.species, 'grown', 1, { colour: q.colour, pattern: q.pattern, gen: 3 });
    save.creatures = save.creatures.filter((c) => c !== kept);
    save.jar = { species: q.species, stage: 'grown', keep: kept, traits: kept.traits };
    const wrong = { species: q.species === 'ray' ? 'glowfin' : 'ray', stage: 'grown', traits: { colour: 0, pattern: 0 } };
    save.jar2 = wrong;
    const res = col.showToLinnea(save);
    assert.ok(res && res.req.id === q.id, 'A matching creature fulfils its request');
    assert.equal(save.jar.keep, kept, 'You keep the creature');
    assert.equal(save.requests.done, 1);
    assert.equal(save.requests.active.length, 1);
    assert.equal(col.showToLinnea(save), null, 'A creature that matches nothing does nothing');
    // Every gift is one she can really give (the display plans build nothing since the Sanctuary tank); requests never expire.
    col.topUpRequests(save);
    const third = save.requests.active.at(-1);
    assert.ok(save.requests.active.every((x) => x.reward.kind !== 'display'), 'No gift is plans for something that cannot be built');
    save.playSeconds += 1e6;
    col.topUpRequests(save);
    assert.ok(save.requests.active.includes(third), 'No time limits');
    assert.equal(col.matchesRequest({ species: 'ray', pattern: 1, radiant: true }, 'ray', { colour: 2, pattern: 1 }), false, 'A radiant request needs a radiant one');
    assert.equal(col.matchesRequest({ species: 'ray', pattern: 1, radiant: true }, 'ray', { colour: 2, pattern: 1, radiant: true }), true);
    const owned = JSON.stringify(save.decor ?? null);
    assert.ok(/place it/.test(col.giveReward(save, { kind: 'display' })), 'An older promise becomes a decoration');
    assert.ok(!save.blueprints.includes('display') && JSON.stringify(save.decor ?? null) !== owned);
  }

  // ---- Restocking the reef ----
  {
    const { save } = base();
    assert.equal(col.restock(save, 'ray', { colour: 3, pattern: 2, gen: 1 }), false, 'A wild-born release changes nothing');
    assert.equal(col.restock(save, 'ray', { colour: 3, pattern: 2, gen: 2 }), true, 'A bred release restocks the reef');
    assert.equal(col.restock(save, 'ray', { colour: 3, pattern: 2, gen: 4 }), false, 'The same look once');
    assert.deepEqual(col.restockedLook(save, 'ray', 0), { colour: 3, pattern: 2, gen: 1 }, 'It turns up in the wild');
    assert.equal(col.restockedLook(save, 'ray', 1), null, 'Every other wild one keeps its natural looks');
    for (let c = 0; c < 6; c++) col.restock(save, 'glowfin', { colour: c % 4, pattern: Math.floor(c / 4), gen: 2 });
    assert.equal(save.restocked.glowfin.length, col.RESTOCK_KEEP, 'Only the latest few looks are kept');
  }

  // ---- Old saves load with every new field absent, and new fields survive a round trip ----
  {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const s = state.freshSave(0, 0);
    s.creatures.push({ id: 1, species: 'glowfin', tank: 5, stage: 'grown', growth: 1, fed: 1, comfort: 1, sickness: 0, make: 0 });
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const { data, loaded } = state.loadSave(0, 0);
    assert.ok(loaded);
    assert.equal(data.book, undefined);
    assert.equal(care.creatureName(data.creatures[0]), care.suggestedName(data.creatures[0]), 'Old creatures keep their names');
    data.creatures[0].name = 'Pip II';
    data.reserve = [];
    data.requests = { active: [], done: 2, nextId: 3 };
    state.writeSave(data);
    const back = state.loadSave(0, 0).data;
    assert.equal(back.creatures[0].name, 'Pip II');
    assert.equal(back.requests.done, 2);
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, requests: 'bad', reserve: 7, book: 3 }));
    const bad = state.loadSave(0, 0).data;
    assert.equal(bad.requests, undefined, 'Malformed new fields are dropped, not fatal');
    assert.equal(bad.reserve, undefined);
    assert.equal(bad.book, undefined);
    delete globalThis.localStorage;
  }

  // ---- Tank refinement (Nov 29, 2026): lure play, special treats with a rest, scrubbed glass ----
  {
    const { save } = base();
    save.playSeconds = 1000;
    const mk = (species, stage) => {
      const c = { id: save.nextCreatureId++, species, tank: 2, stage, growth: 0.2, fed: 0.5, comfort: 0.5, sickness: 0, make: 0 };
      save.creatures.push(c);
      return c;
    };
    const g = mk('glowfin', 'grown');
    const y = mk('glowfin', 'young');
    // Play: bond and comfort, then a rest; the fourth play crosses "knows Kestrel".
    let r = care.playWith(save, g);
    assert.ok(r && Math.abs(r.bond - care.PLAY_BOND) < 1e-9 && !r.knowsNow);
    assert.ok(g.comfort > 0.5);
    assert.equal(care.playWith(save, g), null, 'A creature rests after playing');
    assert.ok(care.playWait(save, g) > 0);
    let knew = false;
    for (let i = 0; i < 4; i++) {
      save.playSeconds += care.PLAY_COOLDOWN;
      r = care.playWith(save, g);
      knew ||= !!r?.knowsNow;
    }
    assert.ok(knew && g.bond >= care.KNOWS_KESTREL, 'Play alone can win its trust');
    // Treats: the special effect once per rest. P10: treats are not meals, so they add no food.
    const out0 = save.tankData[2].out?.glow ?? 0;
    const fed = g.fed;
    assert.equal(care.eatTreat(save, 2, g, 'mineral'), 'nudged');
    assert.equal(care.eatTreat(save, 2, g, 'mineral'), null, 'Grit works once per rest');
    assert.equal(g.fed, fed, 'Treats add no food');
    let made = 0;
    for (let i = 0; i < 6; i++) {
      save.playSeconds += care.TREAT_COOLDOWN;
      if (care.eatTreat(save, 2, g, 'mineral') === 'made') made++;
    }
    assert.ok(made >= 1 && made <= 2, `Grit makes a material every few treats (made ${made})`);
    assert.ok(Object.values(save.tankData[2].out ?? {}).reduce((a, b) => a + b, 0) > out0);
    assert.equal(care.eatTreat(save, 2, y, 'growth'), 'grew');
    assert.equal(care.eatTreat(save, 2, y, 'growth'), null);
    assert.equal(care.eatTreat(save, 2, g, 'growth'), null, 'Growth pellets only help the young');
    save.playSeconds += care.TREAT_COOLDOWN;
    for (let i = 0; i < 10; i++) {
      save.playSeconds += care.TREAT_COOLDOWN;
      care.eatTreat(save, 2, y, 'shimmer');
    }
    assert.ok(save.tankData[2].tonicUntil <= save.playSeconds + 180, 'Shimmer tonic is capped at three minutes ahead');
    // Cosmetic cleaning never changes water or comfort.
    const tank = save.tankData[2];
    tank.water = 0.4;
    tank.glassSoil = .85;
    const comfort = y.comfort;
    care.sparkleTank(save, 2);
    assert.equal(care.glassDirt(save, 2), 0);
    assert.equal(tank.water, .4);
    assert.equal(y.comfort, comfort);
    const layout2 = new BaseLayout([{ id: 2, kind: 'gtank', gx: 4, gy: 0, rot: 0 }]);
    layout2.powered.add(2);
    care.tickCare(save, layout2, 60);
    assert.ok(care.glassDirt(save, 2) > 0);
    const film = care.glassDirt(save, 2);
    care.cleanTank(save, 2);
    assert.equal(care.glassDirt(save, 2), film);
  }

  // ---- Pair & Breed takes the breeding time (Nov 29, 2026) ----
  {
    const { save } = base();
    const layout = new BaseLayout([{ id: 2, kind: 'gtank', gx: 4, gy: 0, rot: 0 }]);
    layout.powered.add(2);
    save.tankData[2] = { water: 1, plant: 'coral' };
    const mk = () => {
      const c = { id: save.nextCreatureId++, species: 'glowfin', tank: 2, stage: 'grown', growth: 0, fed: 1, comfort: 1, sickness: 0, make: 0 };
      save.creatures.push(c);
      return c;
    };
    const [a, b, c3] = [mk(), mk(), mk()];
    const eggs = () => save.creatures.filter((x) => x.stage === 'egg');
    const r = care.breedPairInTank(save, 2, a.id, b.id);
    assert.ok(r.ok && r.minutes >= Math.floor(care.BREED_SECONDS / 60) - 1, `Pairing gives the full breeding time (${r.minutes} min)`);
    assert.equal(eggs().length, 0, 'No egg straight away');
    const feedAll = () => { for (const x of save.creatures) { x.fed = 1; x.comfort = 1; } save.tankData[2].water = 1; };
    for (let t = 0; t < care.BREED_SECONDS - 30; t += 30) { feedAll(); care.tickCare(save, layout, 30); }
    assert.equal(eggs().length, 0, 'Still courting before the time is up');
    for (let t = 0; t < 90; t += 30) { feedAll(); care.tickCare(save, layout, 30); }
    const laid = save.creatures.filter((x) => x.parents);
    assert.equal(laid.length, 1, 'One egg once the breeding time has passed (even without a Creature room)');
    assert.deepEqual(laid[0].parents, [care.creatureName(a), care.creatureName(b)], 'From the chosen pair');
    // Re-pairing doesn't reset the clock or lay early.
    const before = save.tankData[2].breed.glowfin;
    care.breedPairInTank(save, 2, a.id, c3.id);
    assert.equal(save.tankData[2].breed.glowfin, before);
    // A pair that's split up stops courting.
    save.creatures = save.creatures.filter((x) => x.id !== c3.id);
    care.tickCare(save, layout, 1);
    assert.equal(save.tankData[2].pairs?.glowfin, undefined);
  }

  // P22: a chosen pair keeps progress during a missed meal and can earn
  // the navigation pattern without a Hatchery or a lucky roll.
  {
    const { save, layout } = base();
    layout.powered.delete(3);
    const [a, b] = [0, 1].map(pattern => care.newCreature(save, 'glowfin', 'grown', 2, { colour: 1, pattern, gen: 1 }));
    for (const c of [a, b]) Object.assign(c, { fed: 1, comfort: 1, bond: 1 });
    assert.equal(care.breedPairInTank(save, 2, a.id, b.id).minutes, 12);
    assert.equal(care.eggPower(save, a, b), 2);
    const td = save.tankData[2];
    care.tickCare(save, layout, 30);
    assert.equal(td.breed.glowfin, 30 / care.COURT_SECONDS);
    a.fed = 0.35; // hungry, above the sleepy threshold
    care.tickCare(save, layout, 1);
    assert.equal(td.breed.glowfin, 30 / care.COURT_SECONDS);
    a.fed = 1;
    td.tonicUntil = save.playSeconds + 500;
    assert.equal(care.breedMinutes(save, 2, 'glowfin'), 8);
    const original = Math.random;
    try {
      Math.random = () => 0.99;
      for (const misses of [1, 2, 0]) {
        td.breed.glowfin = 0.9999;
        care.tickCare(save, layout, 1);
        assert.equal(save.glowfinMisses, misses);
      }
    } finally { Math.random = original; }
    assert.equal(save.creatures.at(-1).traits.pattern, 2);
    assert.deepEqual(traits.eggOdds(a.traits, b.traits, 2, { newPattern: true }).pattern, [0, 0, 1]);
    assert.equal(care.complementaryGlowfins(a, a), false);
  }

  // ---- Rare eggs go into the tank (Dec 2, 2026): not a Creature room the player may not have ----
  {
    const sv = state.freshSave(0, 0);
    const egg0 = col.giftEgg(sv, 'glowfin', { colour: 1, pattern: 2 });
    assert.equal(egg0.tank, -1, 'No tank yet: the egg waits');
    assert.equal(sv.gifts.length, 1);
    sv.pieces.push({ id: 7, kind: 'gtank', gx: 0, gy: 0, rot: 0 });
    assert.equal(col.settleGifts(sv), 1, 'Once a tank is built, it goes in');
    assert.equal(sv.gifts.length, 0);
    assert.ok(sv.creatures.some((c) => c.id === egg0.id && c.tank === 7 && c.stage === 'egg'));
    const egg1 = col.giftEgg(sv, 'crab', { colour: 0, pattern: 1 });
    assert.equal(egg1.tank, 7, 'With a tank, a new rare egg is laid straight in it');
    assert.ok(sv.creatures.includes(egg1));
  }

  // ---- P09: habitat preferences, open-cap formatting, and crowded legacy tank simulation ----
  {
    const { save, layout } = base();
    save.tankData[2] = { water: 1, plant: null };
    const gf = care.newCreature(save, 'glowfin', 'young', 2);
    gf.name = 'Vesper';
    const before = care.comfortTarget(save, layout, gf);
    assert.equal(before.target, 0.5, 'Unimproved shelter species starts at 50% comfort target');
    assert.ok(before.notes.some((n) => !n.good && /shelter/i.test(n.text)), 'Comfort feedback explains missing shelter flora');

    // Improve habitat via Sanctuary flora & decor (sanctuaryPlants + sanctuaryDecor).
    save.tankData[2].sanctuaryPlants = ['coral'];
    save.tankData[2].sanctuaryDecor = [{ id: 'arch', x: 0.14, y: 0.72 }];
    const after = care.comfortTarget(save, layout, gf);
    assert.equal(after.target, 0.8, 'Preferred shelter flora raises comfort target to 80%');
    assert.ok(after.notes.some((n) => n.good && /shelter/i.test(n.text)), 'Comfort feedback confirms shelter flora');
    assert.ok(care.contentment(save, gf).notes.some((n) => n.good && /decoration/i.test(n.text)), 'Sanctuary decor counts toward contentment');

    const pf = care.newCreature(save, 'puffcap', 'young', 2);
    const pfBefore = care.comfortTarget(save, layout, pf);
    assert.ok(pfBefore.notes.some((n) => !n.good && /open swim lane/i.test(n.text)), 'Open-water species feedback names the open swim lane');
    save.tankData[2].sanctuaryPlants.push('kelp');
    const pfAfter = care.comfortTarget(save, layout, pf);
    assert.ok(pfAfter.notes.some((n) => n.good && /open swim lane/i.test(n.text)), 'Planting ribbon kelp satisfies open-water species');

    assert.equal(care.formatTankRoom(3, care.tankCapacity(layout, 2, save)), '3/12');

    // ---- P26b: one like or dislike per species, shown before it goes in ----
    for (const id of care.SPECIES_ORDER) {
      const sp = care.SPECIES[id];
      assert.equal(sp.dislikes.length > 0, sp.company === 'peace', `${id} has one like or one dislike, not both`);
      assert.match(care.companyText(id), /^(Likes|Dislikes) /);
    }
    const tank = (...kinds) => {
      const s = state.freshSave(0, 0);
      const l = new BaseLayout([{ id: 1, kind: 'gtank', gx: 0, gy: 0, rot: 0 }]);
      l.powered.add(1);
      s.tankData[1] = { water: 1, plant: null, sanctuaryPlants: ['coral', 'kelp', 'grass', 'bladder', 'lumen'] };
      return { s, l, made: kinds.map((k) => care.newCreature(s, k, 'grown', 1)) };
    };
    for (const [hurt, by] of [['puffcap', 'crab'], ['horse', 'crab'], ['eel', 'puffcap']]) {
      const { s, l, made } = tank(hurt, by);
      const t = care.comfortTarget(s, l, made[0]).target;
      assert.ok(t < care.COMFORT_HAPPY && t > care.SLEEPY_BELOW, `${hurt} with ${by}: unhappy, not sleepy (${t})`);
      const alone = tank(hurt);
      assert.equal(care.comfortTarget(alone.s, alone.l, alone.made[0]).target, 1, `${hurt} by itself is content`);
      assert.deepEqual(care.fitNote(alone.s, 1, by), { good: false, text: `${care.SPECIES[hurt].name}s dislike ${care.SPECIES[by].name.toLowerCase()}s, and one lives here` }, 'The newcomer is flagged before it goes in');
      assert.equal(care.fitNote(tank(by).s, 1, hurt).good, false, 'and the other way round');
      // The young one keeps clear of the clash by itself.
      const y = { id: 900, species: hurt, tank: -1, stage: 'young', growth: 0, fed: 1, comfort: 0.5, sickness: 0, make: 0 };
      const other = tank(by);
      other.s.nursery.push(y);
      assert.equal(care.settleYoung(other.s, other.l, y), 'reserve');
      // An older save's tank-mates are used to each other: nothing turns unhappy, once per save.
      assert.equal(care.settleOldMates(s), true);
      assert.ok(care.comfortTarget(s, l, made[0]).target >= care.COMFORT_HAPPY);
      assert.equal(care.settleOldMates(s), false);
      assert.ok(!care.newCreature(s, hurt, 'grown', 1).easy, 'A newcomer is not');
    }
    // A tank far over its room is no less comfortable, and a full one holds its egg back.
    {
      const { s, l, made } = tank(...Array(40).fill('glowfin'));
      assert.equal(care.comfortTarget(s, l, made[0]).target, 1);
      for (const c of s.creatures) Object.assign(c, { fed: 1, comfort: 1 });
      assert.equal(care.breedPairInTank(s, 1, made[0].id, made[1].id).ok, true);
      s.tankData[1].breed.glowfin = 0.99999;
      care.tickCare(s, l, 1);
      assert.equal(s.creatures.length, 40, 'No egg while it is full');
      assert.match(care.breedNote(s, l, made[0]).text, /No room for an egg/);
      for (const c of s.creatures.slice(11)) care.moveCreature(s, l, c.id, 'reserve');
      assert.equal(s.creatures.length, 11, 'Creatures can always leave');
      care.tickCare(s, l, 1);
      assert.equal(s.creatures.length, 12, 'The egg comes once there is room');
    }

    // Crowded legacy tank (60 residents): preserves all residents, no cap, fast O(N) simulation.
    const crowded = state.freshSave(0, 0);
    const crowdedLayout = new BaseLayout([{ id: 1, kind: 'gtank', gx: 0, gy: 0, rot: 0 }]);
    crowdedLayout.powered.add(1);
    crowded.tankData[1] = { water: 1, plant: 'coral', sanctuaryPlants: ['coral', 'kelp', 'grass', 'bladder', 'lumen'] };
    const spp = care.SPECIES_ORDER;
    for (let i = 0; i < 60; i++) {
      const c = care.newCreature(crowded, spp[i % spp.length], i % 5 === 0 ? 'young' : 'grown', 1);
      c.fed = 0.9;
      c.comfort = 0.9;
    }
    assert.equal(crowded.creatures.length, 60, 'Crowded legacy tank preserves all 60 residents');
    const t0 = performance.now();
    for (let step = 0; step < 300; step++) care.tickCare(crowded, crowdedLayout, 1 / 30);
    const simMs = performance.now() - t0;
    assert.ok(simMs < 1500, `300 ticks of 60-creature Sanctuary care simulation stayed fast (${simMs.toFixed(2)} ms total, ${(simMs / 300).toFixed(3)} ms/tick)`);
  }
}

// Run on its own: node scripts/test-creature-care.mjs (it also runs inside test-progression.mjs).
if (import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runCreatureCareChecks(server);
    console.log('Creature care checks passed.');
  } finally {
    await server.close();
  }
}
