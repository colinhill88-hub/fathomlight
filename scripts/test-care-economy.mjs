/**
 * P10: personal care and reliable automation. Every food action has one cost and one effect,
 * refused actions change nothing, automation covers essentials and personal care adds trust.
 * All time is simulated play time in fixed steps (reproducible). Run from
 * scripts/test-progression.mjs, or alone: node scripts/test-care-economy.mjs
 */
import assert from 'node:assert/strict';

export async function runCareEconomyChecks(server) {
  const [state, { BaseLayout }, care, F] = await Promise.all([
    server.ssrLoadModule('/src/game/state.ts'),
    server.ssrLoadModule('/src/game/base.ts'),
    server.ssrLoadModule('/src/game/creatures.ts'),
    server.ssrLoadModule('/src/game/factory.ts'),
  ]);
  const report = [];
  const SP = 'glowfin';
  const PLANT = care.SPECIES[SP].plant;
  const inv = (s) => JSON.stringify({ bag: s.bag, stored: s.stored });
  const residents = (s) => JSON.stringify(s.creatures.map(({ id, fed, comfort, growth, stage, bond, treatAt, make }) => ({ id, fed, comfort, growth, stage, bond, treatAt, make })));
  const zeroFibre = (s) => { s.bag.fibre = 0; s.stored.fibre = 0; };
  const fibre = (s) => s.bag.fibre + s.stored.fibre;

  /** One powered tank, nothing else. */
  const plain = () => {
    const save = state.freshSave(0, 0);
    const layout = new BaseLayout([{ id: 1, kind: 'turbine', gx: 12, gy: 3, rot: 0 }, { id: 4, kind: 'tank', gx: 13, gy: 3, rot: 0 }]);
    save.pieces = layout.pieces;
    save.tankData[4] = { water: 1, plant: PLANT, sanctuaryPlants: [PLANT] };
    zeroFibre(save);
    return { save, layout, tank: 4 };
  };
  /** turbine | kelp farm =belt=> auto feeder =pipe=> tank | filter pump. Nothing pre-filled. */
  const automated = () => {
    const save = state.freshSave(0, 0);
    const pieces = [
      { id: 1, kind: 'turbine', gx: 10, gy: 3, rot: 0 },
      { id: 2, kind: 'farm', gx: 11, gy: 3, rot: 0 },
      { id: 3, kind: 'feeder', gx: 13, gy: 3, rot: 0 },
      { id: 4, kind: 'tank', gx: 14, gy: 3, rot: 0 },
      { id: 5, kind: 'filter', gx: 16, gy: 3, rot: 0 },
    ];
    const layout = new BaseLayout(pieces);
    save.pieces = layout.pieces;
    save.lines.push({ id: 1, kind: 'belt', from: 2, to: 3, tier: 1 }, { id: 2, kind: 'pipe', from: 3, to: 4, tier: 1 });
    save.tankData[4] = { water: 1, plant: PLANT, sanctuaryPlants: [PLANT] };
    zeroFibre(save);
    return { save, layout, tank: 4, factory: new F.Factory() };
  };
  /** Advance simulated play in fixed 1 s steps; machines (if any) and care together, as main.ts does. */
  const run = (w, seconds, each) => {
    const events = [];
    for (let t = 0; t < seconds; t++) {
      w.save.playSeconds += 1;
      if (w.factory) w.factory.tick(w.save, w.layout, 1, () => 0, (ship) => events.push(...care.tickCare(w.save, w.layout, 1, ship)));
      else events.push(...care.tickCare(w.save, w.layout, 1));
      each?.(t + 1);
    }
    return events;
  };

  // ---- Fixtures are what they claim ----
  {
    const w = automated();
    for (const id of [2, 3, 4, 5]) assert.ok(w.layout.powered.has(id), `piece ${id} is powered`);
    assert.equal(care.tankFilters(w.layout).get(4), 1, 'The filter pump serves the tank');
    const c = care.newCreature(w.save, SP, 'young', 4);
    assert.ok(care.comfortTarget(w.save, w.layout, c).target >= care.COMFORT_HAPPY, 'The lone juvenile has its plant: comfortable enough to grow');
  }

  // ---- The free first meal, across reload, then zero fibre after onboarding ----
  {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const { save, tank } = plain();
    const first = care.newCreature(save, SP, 'young', tank);
    save.tips.push('care', 'first-meal-pending');
    first.fed = 0.3;
    // Tapping the water with nothing to pay: refused, and it says how to get the free meal.
    const before = [inv(save), residents(save)];
    const tap = care.dropFood(save, tank, 'flakes');
    assert.equal(tap.ok, false);
    assert.match(tap.recovery, /free first meal/, 'The refusal points at the free first meal');
    assert.deepEqual([inv(save), residents(save)], before, 'A refused tap changes no inventory and no resident');
    // Reload before feeding: the free meal is still waiting.
    state.writeSave(save);
    const back = state.loadSave(0, 0).data;
    assert.ok(back.tips.includes('first-meal-pending'), 'The free first meal survives a reload');
    const c = back.creatures[0];
    const invBefore = inv(back);
    assert.equal(care.handFeed(back, c), null);
    assert.ok(Math.abs(c.fed - (0.3 + care.FEED_AMOUNT)) < 1e-9, `The first meal is a full meal (+${care.FEED_AMOUNT})`);
    assert.equal(inv(back), invBefore, 'and it is free');
    assert.equal(c.bond, care.BOND_PER_FEED, 'It starts the bond');
    assert.equal(back.tips.includes('first-meal-pending'), false);
    // Reload after: it is not offered again. A later hand-feed is a trust treat, not a meal.
    state.writeSave(back);
    const again = state.loadSave(0, 0).data;
    assert.equal(again.tips.includes('first-meal-pending'), false, 'The first meal is given once, across reloads');
    const c2 = again.creatures[0];
    assert.deepEqual({ fed: c2.fed, bond: c2.bond, handFedAt: c2.handFedAt }, { fed: c.fed, bond: c.bond, handFedAt: c.handFedAt }, 'Reloading changes no resident (no offline catch-up)');
    assert.match(care.handFeed(again, c2), /nibbling/, 'The hand-feed cooldown survives the reload');
    again.playSeconds += care.HAND_FEED_COOLDOWN;
    const fedBefore = c2.fed;
    assert.equal(care.handFeed(again, c2), null);
    assert.equal(c2.fed, fedBefore, 'Above the snack cap a treat adds trust, not food');
    assert.equal(c2.bond, care.BOND_PER_FEED * 2);
    // Zero fibre after onboarding: every drop is refused with no change.
    for (const kind of ['flakes', 'growth', 'shimmer', 'mineral']) {
      c2.fed = 0.3;
      const snap = [inv(again), residents(again), JSON.stringify(again.tankData)];
      const r = care.dropFood(again, tank, kind);
      assert.equal(r.ok, false, `${kind} refused at zero fibre`);
      assert.doesNotMatch(r.recovery, /first meal/, 'After onboarding the recovery points at fibre and the feeder');
      assert.deepEqual([inv(again), residents(again), JSON.stringify(again.tankData)], snap, `${kind}: no inventory, resident or tank change`);
    }
    assert.match(care.dropFood(again, tank, 'flakes').recovery, /kelp holdfast|auto feeder/);
    assert.ok(care.feedTank(again, tank), 'The console refuses too');
    // A hungry creature: the pocket treat holds hunger off at the snack cap, never more.
    again.playSeconds += care.HAND_FEED_COOLDOWN;
    c2.fed = 0.4;
    care.handFeed(again, c2);
    assert.equal(c2.fed, care.HAND_SNACK_CAP, `A treat tops a hungry creature up to ${care.HAND_SNACK_CAP} only`);
    delete globalThis.localStorage;
    report.push(`first meal: +${care.FEED_AMOUNT} fed, 0 fibre, kept across reload; zero fibre: 4/4 drops refused with no delta`);
  }

  // ---- Exact payment, a full tank, eggs only ----
  {
    const { save, tank } = plain();
    const a = care.newCreature(save, SP, 'young', tank);
    const b = care.newCreature(save, SP, 'grown', tank);
    a.fed = 0.3;
    b.fed = 0.2;
    save.stored.fibre = 1;
    const r = care.dropFood(save, tank, 'flakes');
    assert.equal(r.ok, true);
    assert.equal(save.stored.fibre, 0, 'Exactly 1 kelp fibre is paid');
    assert.equal(save.bag.fibre, 0);
    assert.ok(Math.abs(a.fed - 0.9) < 1e-9 && Math.abs(b.fed - 0.8) < 1e-9, 'Each eater gets FEED_AMOUNT once, no particle bonus');
    assert.deepEqual(r.fed.sort(), [a.id, b.id].sort());
    save.bag.fibre = 1;
    save.stored.fibre = 1;
    a.fed = 0.5;
    care.dropFood(save, tank, 'flakes');
    assert.deepEqual([save.bag.fibre, save.stored.fibre], [0, 1], 'Carried fibre is used before stored');
    // Full: everyone at or above FULL_AT.
    a.fed = 0.96;
    b.fed = 1;
    save.stored.fibre = 3;
    const full = [inv(save), residents(save)];
    const rf = care.dropFood(save, tank, 'flakes');
    assert.equal(rf.ok, false);
    assert.match(rf.reason, /all eaten/);
    assert.deepEqual([inv(save), residents(save)], full, 'A full tank costs nothing');
    // Eggs only.
    const eggs = plain();
    care.newCreature(eggs.save, SP, 'egg', eggs.tank);
    eggs.save.stored.fibre = 2;
    const snap = [inv(eggs.save), residents(eggs.save)];
    for (const kind of ['flakes', 'growth', 'shimmer', 'mineral']) {
      const re = care.dropFood(eggs.save, eggs.tank, kind);
      assert.equal(re.ok, false);
      assert.match(re.reason, /eggs/i);
      assert.match(re.recovery, /hatches in about \d+ s/);
    }
    assert.deepEqual([inv(eggs.save), residents(eggs.save)], snap, 'Eggs only: nothing paid, nothing changed');
    // Care for all reports exactly the tanks it fed (and the view only drops flakes there).
    const two = state.freshSave(0, 0);
    const lay2 = new BaseLayout([{ id: 1, kind: 'tank', gx: 0, gy: 0, rot: 0 }, { id: 2, kind: 'tank', gx: 4, gy: 0, rot: 0 }]);
    for (const id of [1, 2]) { two.tankData[id] = { water: 1, plant: PLANT }; const x = care.newCreature(two, SP, 'young', id); x.fed = 0.3; }
    zeroFibre(two);
    two.stored.fibre = 1;
    const all = care.careForAll(two, lay2);
    assert.deepEqual([all.fed, all.short, all.fedTanks.length, two.stored.fibre], [1, 1, 1, 0]);
    report.push('exact payment: −1 fibre, +0.6 fed per eater once; full tank and eggs-only: no charge');
  }

  // ---- Special treats: one cost, one effect per creature, cooldown checked before payment ----
  {
    const { save, tank } = plain();
    save.playSeconds = 500;
    const y = care.newCreature(save, SP, 'young', tank);
    const g = care.newCreature(save, SP, 'grown', tank);
    save.stored.fibre = 5;
    const fed = [y.fed, g.fed];
    const r = care.dropFood(save, tank, 'growth');
    assert.equal(r.ok, true);
    assert.deepEqual(r.treats.map((t) => [t.id, t.res]), [[y.id, 'grew']], 'Growth pellets work on the young one only');
    assert.equal(save.stored.fibre, 4);
    assert.deepEqual([y.fed, g.fed], fed, 'Treats are not meals: no food added');
    const growth = y.growth;
    const snap = [inv(save), residents(save)];
    const again = care.dropFood(save, tank, 'growth');
    assert.equal(again.ok, false, 'Inside the cooldown the drop is refused');
    assert.match(again.recovery, new RegExp(`Ready again in ${care.TREAT_COOLDOWN} s`));
    assert.deepEqual([inv(save), residents(save)], snap, 'Refused before payment: same fibre, same growth');
    assert.equal(y.growth, growth);
    const grit = care.dropFood(save, tank, 'mineral');
    assert.equal(grit.ok, true, 'The grown one is still ready for its own treat');
    assert.deepEqual(grit.treats.map((t) => t.id), [g.id]);
    assert.equal(care.dropFood(save, tank, 'shimmer').ok, false, 'Both have now had a treat: shimmer waits too');
    save.playSeconds += care.TREAT_COOLDOWN;
    assert.equal(care.dropFood(save, tank, 'growth').ok, true, 'Ready again after the cooldown');
    assert.equal(save.stored.fibre, 2, 'Three treats paid, refusals free');
    report.push(`treats: growth +0.14 to the young only, refused for ${care.TREAT_COOLDOWN} s without charge`);
  }

  // ---- Hand-fed juvenile vs automated tank vs both (30 min each) ----
  const minutes = 30;
  {
    // Hand-fed only, no fibre at all: trust grows, it never gets sleepy, but treats alone cannot make it grow.
    const hand = plain();
    const h = care.newCreature(hand.save, SP, 'young', hand.tank);
    let sleepyAt = -1;
    let halfway = 0;
    run(hand, minutes * 60, (t) => {
      if (care.handFeedWait(hand.save, h) === 0) care.handFeed(hand.save, h);
      if (care.isSleepy(hand.save, h) && sleepyAt < 0) sleepyAt = t;
      if (t === (minutes * 60) / 2) halfway = h.growth;
    });
    assert.equal(sleepyAt, -1, 'Regular hand-feeding keeps a juvenile awake');
    assert.ok(h.bond >= care.KNOWS_KESTREL, `It knows Kestrel (trust ${h.bond.toFixed(2)})`);
    assert.equal(h.stage, 'young');
    assert.ok(halfway > 0 && h.growth === halfway, `It grows on its arrival food, then treats alone cannot keep it growing (${(h.growth * 100).toFixed(0)}% from minute 15 on)`);
    assert.match(care.careExplain(hand.save, hand.layout, h).text, /hungry/, 'The one explanation: hungry');
    assert.match(care.careExplain(hand.save, hand.layout, h).fix, /kelp flakes|auto feeder/);
    assert.equal(fibre(hand.save), 0, 'No fibre was ever spent');

    // Automated: farm, feeder, pipe and filter cover every need without Kestrel.
    const auto = automated();
    const a = care.newCreature(auto.save, SP, 'young', auto.tank);
    let firstMash = -1, grownAt = -1;
    run(auto, minutes * 60, (t) => {
      if (firstMash < 0 && (auto.save.tankData[4].mash ?? 0) > 0) firstMash = t;
      if (grownAt < 0 && a.stage === 'grown') grownAt = t;
    });
    assert.ok(firstMash > 0 && firstMash < 360, `Mash reaches the tank (${firstMash} s)`);
    assert.ok(grownAt > 0, `The automated juvenile grows up (${grownAt} s)`);
    assert.equal(care.isSleepy(auto.save, a), false);
    assert.ok(auto.save.tankData[4].water > 0.95, 'The filter keeps the water clean');
    assert.equal(a.bond ?? 0, 0, 'Automation earns no trust');
    assert.equal(fibre(auto.save), 0, 'and spends no carried or stored fibre');

    // Both: grows like the automated one and knows Kestrel.
    const both = automated();
    const b = care.newCreature(both.save, SP, 'young', both.tank);
    let bothGrown = -1;
    run(both, minutes * 60, (t) => {
      if (care.handFeedWait(both.save, b) === 0) care.handFeed(both.save, b);
      if (bothGrown < 0 && b.stage === 'grown') bothGrown = t;
    });
    assert.ok(bothGrown > 0 && bothGrown <= grownAt + 1, 'Personal care never slows automated growth');
    assert.ok(care.contentment(both.save, b).value > care.contentment(auto.save, a).value, 'Personal care adds contentment');
    report.push(`hand-fed only: growth ${(h.growth * 100).toFixed(0)}% / trust ${(h.bond * 100).toFixed(0)}% / never sleepy; automated: mash at ${firstMash} s, grown at ${grownAt} s, trust 0; both: grown at ${bothGrown} s, contentment ${care.contentment(both.save, b).value.toFixed(2)} vs ${care.contentment(auto.save, a).value.toFixed(2)}`);
  }

  // No charge, lost growth, cooldown or tray overflow at the limits.
  for (const kind of ['growth', 'mineral', 'shimmer']) {
    const { save, tank } = plain();
    save.playSeconds = 100;
    save.bag.fibre = 2;
    const td = save.tankData[tank];
    const c = care.newCreature(save, SP, kind === 'growth' ? 'young' : 'grown', tank);
    c.growth = 0.995;
    c.make = 0.95;
    td.tonicUntil = 280;
    td.out = { quartz: F.TRAY_CAP };
    const before = JSON.stringify(save);
    assert.equal(care.dropFood(save, tank, kind).ok, false);
    assert.equal(JSON.stringify(save), before, kind + ' refusal leaves the save untouched');
    const other = care.newCreature(save, SP, c.stage, tank);
    other.make = 0.95;
    other.growth = 0.7;
    if (kind === 'mineral') td.out.quartz--;
    if (kind === 'shimmer') td.tonicUntil -= 15;
    const drop = care.dropFood(save, tank, kind);
    assert.ok(drop.ok);
    assert.equal(drop.treats.length, 1);
    assert.equal(fibre(save), 1);
    assert.equal(F.trayCount(td), F.TRAY_CAP);
    assert.equal(td.tonicUntil, 280);
    assert.equal(c.growth, 0.995);
    assert.equal((kind === 'growth' ? c : other).treatAt, undefined);
  }

  // ---- Loss and restoration of power, then of the feed supply ----
  {
    const w = automated();
    const c = care.newCreature(w.save, SP, 'young', w.tank);
    run(w, 400);
    assert.ok((w.save.tankData[4].mash ?? 0) > 0, 'Supply running');
    const turbine = w.layout.pieces.find((p) => p.kind === 'turbine');
    const invBefore = inv(w.save);
    const growthBefore = c.growth;
    // Power cut: the turbine is gone. Empty the trough and feeder so hunger shows within the test.
    w.layout.set(w.layout.pieces.filter((p) => p !== turbine));
    w.save.tankData[4].mash = 0;
    w.save.machines[3].mash = 0;
    const warning = care.careExplain(w.save, w.layout, c);
    assert.match(warning.text, /no power/i);
    assert.doesNotMatch(warning.text, /paused/i, 'Growth still runs during the initial outage');
    let stalledAt = -1;
    run(w, 900, (t) => { if (stalledAt < 0 && !care.isHappy(w.save, c)) stalledAt = t; });
    assert.equal(w.factory.feederState.get(3), 'no-power');
    assert.ok(stalledAt > 0, `Growth stalls after the power cut (${stalledAt} s)`);
    const stalledGrowth = c.growth;
    run(w, 60);
    assert.equal(c.growth, stalledGrowth, 'No growth while stalled');
    const why = care.careExplain(w.save, w.layout, c);
    assert.match(why.text, /Growth paused/);
    assert.match(why.text, /no power/, 'One explanation names the power');
    assert.match(why.fix, /turbine/);
    assert.ok(!w.save.reserve?.length, 'Nobody goes to rest during the outage');
    // Power restored.
    w.layout.set([...w.layout.pieces, turbine]);
    let resumedAt = -1;
    run(w, 900, (t) => { if (resumedAt < 0 && care.isHappy(w.save, c)) resumedAt = t; });
    assert.ok(resumedAt > 0, `Growth resumes after power returns (${resumedAt} s)`);
    assert.ok(c.growth > stalledGrowth);
    assert.equal(care.isSleepy(w.save, c), false);
    assert.equal(inv(w.save), invBefore, 'Outage and recovery change no inventory');
    report.push(`power: stalled ${stalledAt} s after the cut, growth ${(growthBefore * 100).toFixed(0)}→${(stalledGrowth * 100).toFixed(0)}% held, resumed ${resumedAt} s after restore, awake`);

    // Feed supply cut: the farm's belt is taken up.
    const belt = w.save.lines.find((l) => l.kind === 'belt');
    w.save.lines = w.save.lines.filter((l) => l !== belt);
    w.save.tankData[4].mash = 0;
    w.save.machines[3].mash = 0;
    w.save.machines[3].fibre = 0;
    let hungryAt = -1;
    run(w, 900, (t) => { if (hungryAt < 0 && c.fed < care.HAPPY_AT) hungryAt = t; });
    assert.equal(w.factory.feederState.get(3), 'no-belt');
    assert.ok(hungryAt > 0, `Hunger returns without the belt (${hungryAt} s)`);
    assert.match(care.careExplain(w.save, w.layout, c).fix, /feed trough is empty/, 'The explanation points at the feeder');
    w.save.lines.push(belt);
    let fedAt = -1;
    run(w, 600, (t) => { if (fedAt < 0 && c.fed >= care.HAPPY_AT) fedAt = t; });
    assert.ok(fedAt > 0, `The belt back, it eats again (${fedAt} s)`);
    report.push(`feed supply: hungry ${hungryAt} s after the belt went, fed ${fedAt} s after it returned`);
  }

  // ---- A hatch, and a long expedition (2 hours) with an automated tank ----
  {
    const w = automated();
    const egg = care.newCreature(w.save, SP, 'egg', w.tank);
    const others = [care.newCreature(w.save, SP, 'young', w.tank), care.newCreature(w.save, SP, 'grown', w.tank), care.newCreature(w.save, SP, 'grown', w.tank)];
    for (const o of others) o.bond = 1;
    let hatchedAt = -1;
    const ev = run(w, 2 * 3600, (t) => { if (hatchedAt < 0 && egg.stage !== 'egg') hatchedAt = t; });
    assert.ok(hatchedAt > 0 && hatchedAt <= care.HATCH_SECONDS + 1, `The egg hatches (${hatchedAt} s)`);
    assert.equal(ev.filter((e) => e.type === 'sleepy').length, 0, 'Nobody gets sleepy on a long expedition');
    assert.ok(w.save.creatures.filter((c) => c.stage !== 'egg').every((c) => c.fed >= care.HAPPY_AT));
    assert.ok(w.save.tankData[4].water > 0.9);
    assert.equal(egg.stage, 'grown', 'The hatchling grows up while Kestrel is away');
    for (const o of others) assert.equal(o.bond, 1, 'Full trust survives two hours away');
    assert.ok(care.contentment(w.save, others[1]).value >= 0.65, 'but nothing is punished: still at least settled');
    const made = ev.filter((e) => e.type === 'made').length;
    report.push(`2 h expedition: egg hatched at ${hatchedAt} s and grew, 0 sleepy, ${made} materials made, trust 1.00→${others[0].bond.toFixed(2)}`);
  }

  // ---- Two hours unfed: everyone stays, asleep and making nothing, until one meal and clean water ----
  {
    const w = plain();
    const kids = [0, 1, 2].map(() => care.newCreature(w.save, SP, 'young', w.tank));
    const grown = [0, 1].map(() => care.newCreature(w.save, SP, 'grown', w.tank));
    const all = [...kids, ...grown];
    const ids = all.map((c) => c.id);
    for (const c of all) Object.assign(c, { fed: 0.3, comfort: 1 });
    Object.assign(kids[0], { bond: 0.75, name: 'Pip' });
    w.save.stored.fibre = 1;
    assert.equal(care.dropFood(w.save, w.tank, 'flakes').ok, true);
    assert.equal(care.dropFood(w.save, w.tank, 'flakes').ok, false, 'The second drop is refused');
    const first = run(w, 3600);
    const work = () => JSON.stringify([all.map((c) => [c.growth, c.make, c.stage]), w.save.tankData[w.tank].out, w.save.tankData[w.tank].breed, w.save.creatures.length]);
    const before = work();
    const second = run(w, 3600);
    assert.equal(work(), before, 'Asleep, nothing grows, is made or breeds');
    assert.equal(second.length, 0, 'and nothing more happens to them');
    assert.deepEqual(first.filter((e) => e.type === 'sleepy').map((e) => e.c.id).sort(), [...ids].sort(), 'Each dozes off once');
    assert.deepEqual(w.save.creatures.map((c) => c.id), ids, 'Every creature is still there');
    assert.ok(all.every((c) => c.tank === w.tank && care.isSleepy(w.save, c) && !care.isHappy(w.save, c)), 'in its tank, sleepy');
    assert.ok(!w.save.reserve?.length, 'Nobody moves to the reserve by themselves');
    assert.ok(all.every((c) => c.fed === care.HUNGER_FLOOR), 'Hunger stopped at its floor');
    assert.deepEqual([kids[0].name, kids[0].bond], ['Pip', 0.75], 'Name and trust are kept');
    assert.deepEqual(care.treatRecipients(w.save, w.tank, all, 'growth'), [], 'Pellets do not grow a sleeper');
    assert.deepEqual(care.treatRecipients(w.save, w.tank, all, 'mineral'), [], 'and grit makes it make nothing');
    assert.match(care.statusLine(w.save, grown[0]), /^Sleepy: /);
    // One meal and clean water.
    w.save.stored.fibre = 1;
    assert.equal(care.dropFood(w.save, w.tank, 'flakes').ok, true);
    w.save.tankData[w.tank].water = 1;
    assert.ok(all.every((c) => !care.isSleepy(w.save, c) && care.isHappy(w.save, c)), 'Productive again at once');
    const growth = kids[0].growth;
    const make = grown[0].make;
    run(w, 60);
    assert.ok(kids[0].growth > growth && grown[0].make > make, 'and still at work a minute later');
    report.push('two hours unfed: 5 of 5 asleep in their tank, nothing made or lost; one meal and clean water: all at work');
  }

  // ---- A young one waiting in the Creature room follows the same rule with food alone ----
  {
    const w = plain();
    const y = { id: 900, species: SP, tank: -1, stage: 'young', growth: 0, fed: 0.26, comfort: 0, make: 0 };
    w.save.nursery.push(y);
    const ev = run(w, 3600);
    assert.deepEqual(ev.map((e) => [e.type, e.c.id, e.why]), [['sleepy', 900, 'fed']]);
    assert.deepEqual([w.save.nursery.length, y.tank, care.isSleepy(w.save, y)], [1, -1, true]);
  }

  // ---- A save from before: its sickness does nothing, and whoever it had moved to the reserve comes back ----
  {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const w = plain();
    const c = care.newCreature(w.save, SP, 'grown', w.tank);
    const rested = care.newCreature(w.save, SP, 'grown', w.tank);
    assert.equal('sickness' in c, false, 'New creatures carry no sickness');
    assert.equal(care.moveCreature(w.save, w.layout, rested.id, 'reserve'), null);
    Object.assign(c, { fed: 1, comfort: 1, sickness: 0.9 });
    state.writeSave(w.save);
    const back = state.loadSave(0, 0).data;
    delete globalThis.localStorage;
    const [old] = back.creatures;
    assert.ok(care.isHappy(back, old) && !care.isSleepy(back, old));
    const events = [];
    for (let t = 0; t < 30; t++) events.push(...care.tickCare(back, w.layout, 1));
    assert.ok(old.make > 0, 'It makes at once');
    assert.equal(events.filter((e) => e.c.id === old.id).length, 0);
    assert.equal(care.moveCreature(back, w.layout, rested.id, w.tank), null);
    report.push('old save with sickness 0.9: no effect; a reserve creature comes back as before');
  }

  for (const line of report) console.log(`  P10 ${line}`);
}

if (import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runCareEconomyChecks(server);
    console.log('Care economy checks passed.');
  } finally {
    await server.close();
  }
}
