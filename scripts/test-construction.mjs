/**
 * P10c: the Kestrel reconstruction discount and the live construction checklist.
 * One price for preview, affordability, payment and refund; each discount once per save;
 * refunds never exceed what was paid; older saves stay safe. Seeded saves, no browser.
 * Run from scripts/test-progression.mjs, or alone: node scripts/test-construction.mjs
 */
import assert from 'node:assert/strict';

export async function runConstructionChecks(server) {
  const [state, B, { firstDiveCue }] = await Promise.all([
    server.ssrLoadModule('/src/game/state.ts'),
    server.ssrLoadModule('/src/game/base.ts'),
    server.ssrLoadModule('/src/game/firstdive.ts'),
  ]);
  const { PIECES, RECON_COST, pieceCost, canAfford, missingFor, buyPiece, releasePiece, refundOf, costKg } = B;
  const inv = (s) => JSON.stringify({ bag: s.bag, stored: s.stored });
  const total = (s, k) => s.bag[k] + s.stored[k];
  const give = (s, cost) => { for (const [k, n] of Object.entries(cost)) s.bag[k] += n; };
  let nextId = 1;
  /** Place a frame the way Build does: a valid spot (collars joined), pay, then add the frame with what it cost. */
  const place = (s, kind) => {
    // On the hill's wide top, or wherever fits (the lowest open spots are narrow gaps).
    const spots = new B.BaseLayout(s.pieces).validSpots(kind, 0);
    const spot = spots.find((q) => q.gx >= 20 && q.gy >= 5) ?? spots[0];
    assert.ok(spot, `somewhere to put a ${kind}`);
    const bought = buyPiece(s, kind);
    if (!bought) return null;
    const p = { id: nextId++, kind, gx: spot.gx, gy: spot.gy, rot: 0, progress: 0, ...bought };
    s.pieces.push(p);
    return p;
  };
  /** Remove a piece the way Build does: it leaves the base, then its refund comes back. */
  const remove = (s, p) => {
    s.pieces = s.pieces.filter((q) => q !== p);
    give(s, releasePiece(s, p));
  };
  const fresh = () => state.freshSave(0, 0);

  // ---- First-build costs, exactly as specified ----
  {
    const s = fresh();
    assert.deepEqual(pieceCost('dome', s), { cost: { scrap: 2, quartz: 2, fibre: 1 }, recon: true });
    assert.deepEqual(pieceCost('turbine', s), { cost: { scrap: 1, copper: 2, fibre: 1 }, recon: true });
    assert.deepEqual(pieceCost('gtank', s), { cost: { scrap: 2, quartz: 2, copper: 1, fibre: 1 }, recon: true });
    assert.deepEqual([costKg(RECON_COST.dome), costKg(RECON_COST.turbine), costKg(RECON_COST.gtank)], [8.5, 9, 11.5]);
    assert.equal(costKg(PIECES.dome.cost) + costKg(PIECES.turbine.cost) + costKg(PIECES.gtank.cost), 52.5, 'normal recipes unchanged');
    for (const k of B.PIECE_ORDER.filter((k) => !B.isReconKind(k))) assert.deepEqual(pieceCost(k, s), { cost: PIECES[k].cost, recon: false }, `${k} keeps its recipe`);
    assert.equal(pieceCost('tank', s).recon, false, 'legacy creature tanks never take the discount');
  }

  // ---- Insufficient materials: refused, nothing changes; the missing list matches ----
  {
    const s = fresh();
    give(s, { scrap: 2, quartz: 2 });
    assert.equal(canAfford(pieceCost('dome', s).cost, s.bag, s.stored), false);
    assert.deepEqual(missingFor(pieceCost('dome', s).cost, s.bag, s.stored), ['fibre']);
    const before = inv(s);
    assert.equal(place(s, 'dome'), null);
    assert.equal(inv(s), before);
    assert.deepEqual(s.recon, [], 'a refused build spends no discount');
  }

  // ---- Exact payment: bag first, then storage ----
  {
    const s = fresh();
    s.bag.scrap = 3; s.bag.quartz = 1; s.stored.quartz = 1; s.stored.fibre = 2;
    const p = place(s, 'dome');
    assert.ok(p?.recon);
    assert.deepEqual(p.paid, { scrap: 2, quartz: 2, fibre: 1 });
    assert.deepEqual([s.bag.scrap, s.bag.quartz, s.stored.quartz, s.bag.fibre, s.stored.fibre], [1, 0, 0, 0, 1]);
    assert.deepEqual(s.recon, ['dome']);
    assert.deepEqual(pieceCost('dome', s).cost, PIECES.dome.cost, 'a second dome pays the normal recipe');
  }

  // ---- Cancel a frame, and interrupt a weld: exact refund, discount back, no gain ----
  for (const progress of [0, 0.6]) {
    const s = fresh();
    give(s, { scrap: 2, quartz: 2, fibre: 1 });
    const start = inv(s);
    const p = place(s, 'dome');
    p.progress = progress;
    remove(s, p);
    assert.equal(inv(s), start, `cancelling at ${progress * 100}% returns exactly what was paid`);
    assert.equal(pieceCost('dome', s).recon, true, 'the discount waits again');
    for (let i = 0; i < 5; i++) {
      const q = place(s, 'dome');
      assert.ok(q?.recon, 'rebuilding after a cancel is discounted once more');
      remove(s, q);
    }
    assert.equal(inv(s), start, 'repeated place and cancel creates no materials');
  }

  // ---- Dismantle a finished piece: paid back, discount stays spent ----
  {
    const s = fresh();
    give(s, { scrap: 3, copper: 6, fibre: 2 });
    const p = place(s, 'turbine');
    delete p.progress; // welded
    remove(s, p);
    assert.deepEqual([total(s, 'scrap'), total(s, 'copper'), total(s, 'fibre')], [3, 6, 2], 'dismantling returns what was paid');
    assert.deepEqual(pieceCost('turbine', s), { cost: PIECES.turbine.cost, recon: false }, 'no second discount');
    const q = place(s, 'turbine');
    assert.equal(q.recon, undefined);
    assert.deepEqual([total(s, 'scrap'), total(s, 'copper'), total(s, 'fibre')], [1, 2, 1], 'the rebuild pays the normal recipe');
    delete q.progress;
    remove(s, q);
    assert.deepEqual([total(s, 'scrap'), total(s, 'copper'), total(s, 'fibre')], [3, 6, 2], 'a full-price piece refunds its full recipe');
  }

  // ---- Never refund more than paid ----
  assert.deepEqual(refundOf({ kind: 'dome', paid: { scrap: 99, quartz: -4, fibre: 1.7, copper: 5 } }), { scrap: 3, fibre: 1 });

  // ---- Reload during construction, established saves and legacy tanks ----
  {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    try {
      const s = fresh();
      give(s, { scrap: 2, quartz: 2, fibre: 1 });
      const p = place(s, 'dome');
      p.progress = 0.4;
      state.writeSave(s);
      const back = state.loadSave(0, 0).data;
      const frame = back.pieces[0];
      assert.deepEqual([frame.recon, frame.paid, back.recon], [true, { scrap: 2, quartz: 2, fibre: 1 }, ['dome']], 'the frame keeps its price across a reload');
      assert.equal(pieceCost('dome', back).recon, false, 'no second discount after reload');
      remove(back, frame);
      assert.deepEqual([total(back, 'scrap'), total(back, 'quartz'), total(back, 'fibre')], [2, 2, 1], 'cancel after reload refunds exactly');

      // A save from before P10c: an established base keeps paying normal prices.
      const legacy = fresh();
      delete legacy.recon;
      legacy.pieces = [
        { id: 1, kind: 'dome', gx: 47, gy: 11, rot: 0 },
        { id: 2, kind: 'turbine', gx: 46, gy: 11, rot: 0 },
        { id: 3, kind: 'tank', gx: 49, gy: 11, rot: 0 },
      ];
      legacy.site = 2;
      store.set('fathomlight.save.v1', JSON.stringify(legacy));
      const old = state.loadSave(0, 0).data;
      assert.deepEqual(old.recon, ['dome', 'turbine', 'gtank'], 'established bases have spent every discount');
      for (const k of ['dome', 'turbine', 'gtank']) assert.equal(pieceCost(k, old).recon, false);
      assert.deepEqual(refundOf(old.pieces[2]), PIECES.tank.cost, 'a legacy tank refunds its own recipe');
      // Removing a legacy tank does not open the Sanctuary tank discount.
      old.pieces = old.pieces.filter((q) => q.kind !== 'tank');
      assert.equal(pieceCost('gtank', old).recon, false);

      // A legacy unfinished frame paid full price: full refund, and its discount stays spent.
      const half = fresh();
      delete half.recon;
      half.pieces = [{ id: 1, kind: 'dome', gx: 47, gy: 11, rot: 0, progress: 0.3 }];
      half.site = 2;
      store.set('fathomlight.save.v1', JSON.stringify(half));
      const h = state.loadSave(0, 0).data;
      assert.deepEqual(h.recon, ['dome']);
      assert.equal(pieceCost('turbine', h).recon, true, 'its turbine and tank still get the discount');
      remove(h, h.pieces[0]);
      assert.deepEqual([total(h, 'scrap'), total(h, 'quartz'), total(h, 'fibre')], [3, 4, 2], 'a full-price frame refunds the full recipe');
      assert.equal(pieceCost('dome', h).recon, false);
    } finally {
      delete globalThis.localStorage;
    }
  }

  // ---- The live checklist ----
  {
    const s = fresh();
    s.scans.push('coral', 'puffcap');
    s.kit.jar = true;
    s.drone = 'active';
    // Before the first catch the list is up too, and its line says where the missing piece lies.
    assert.equal(firstDiveCue(s, 0).id, 'catch');
    assert.match(firstDiveCue(s, 0, false, 0, true, (k) => (k === 'scrap' ? { x: 1500, y: 0 } : null)).text, /^Scrap metal.*20 m east/);
    s.jar = { species: 'puffcap', stage: 'young' };
    let c = firstDiveCue(s, 0);
    assert.equal(c.title, 'Rebuild the base · Step 1 of 3 — Habitat dome');
    assert.deepEqual(c.items.map((i) => [i.id, i.have, i.need]), [['scrap', 0, 2], ['quartz', 0, 2], ['fibre', 0, 1]], 'uses the discounted recipe');
    assert.equal(c.state, 'gather');
    // Updates at once as materials arrive, counting storage too.
    s.bag.scrap = 2;
    s.stored.quartz = 2;
    c = firstDiveCue(s, 0);
    assert.deepEqual(c.items.map((i) => i.have >= i.need), [true, true, false]);
    assert.match(c.text, /^Kelp fibre/);
    // A hint toward the nearest fibre.
    c = firstDiveCue(s, 0, false, 0, true, (k) => (k === 'fibre' ? { x: 1500, y: 400 } : null));
    assert.equal(c.dir, 1);
    assert.match(c.text, /20 m east/);
    s.bag.fibre = 1;
    c = firstDiveCue(s, 0);
    assert.equal(c.state, 'ready');
    assert.match(c.text, /^Ready · Open Build/);
    c = firstDiveCue(s, 4000);
    assert.equal(c.state, 'ready');
    assert.equal(c.dir, -1, 'ready away from home points back to Kestrel');
    // Spending the materials updates it too; a frame is never asked for again.
    const dome = place(s, 'dome');
    c = firstDiveCue(s, 0);
    assert.equal(c.title, 'Rebuild the base · Step 2 of 3 — Current turbine');
    assert.match(c.text, /habitat dome welding/);
    assert.deepEqual(c.items.map((i) => [i.id, i.have]), [['scrap', 0], ['copper', 0], ['fibre', 0]]);
    // Out of order: the tank goes up before the turbine.
    give(s, RECON_COST.gtank);
    const tank = place(s, 'gtank');
    assert.equal(firstDiveCue(s, 0).title, 'Rebuild the base · Step 2 of 3 — Current turbine');
    delete dome.progress;
    delete tank.progress;
    give(s, RECON_COST.turbine);
    c = firstDiveCue(s, 0);
    assert.equal(c.state, 'ready');
    const turbine = place(s, 'turbine');
    c = firstDiveCue(s, 0);
    assert.equal(c.state, 'welding', 'everything placed: wait for the drone');
    assert.match(c.title, /Step 2 of 3 — Current turbine/);
    assert.equal(c.items, undefined);
    delete turbine.progress;
    assert.equal(firstDiveCue(s, 0).id, 'deposit', 'first-resident guidance follows the build');
    // Out of order from scratch: a turbine first leaves the dome as the goal.
    const t = fresh();
    Object.assign(t, { scans: ['puffcap'], kit: { ...t.kit, jar: true }, drone: 'active', jar: { species: 'puffcap', stage: 'young' } });
    t.pieces.push({ id: 1, kind: 'turbine', gx: 0, gy: 0, rot: 0 });
    assert.equal(firstDiveCue(t, 0).title, 'Rebuild the base · Step 1 of 3 — Habitat dome');
    // Low air and the dropped bag still come first.
    t.oxygen = 10;
    assert.equal(firstDiveCue(t, 0).id, 'air');
  }

  // ---- P10c.1: reach, direction, welding indoors and out, numbering, power ----
  {
    const { materialHint } = await server.ssrLoadModule('/src/game/firstdive.ts');
    const { COLLECT_REACH, COLLECT_STILL_SPEED, inCollectReach, gatherBrake } = await server.ssrLoadModule('/src/game/reach.ts');
    assert.equal(COLLECT_REACH, 84, 'the checklist uses the collecting reach (P10f: a sixth more than 72)');
    assert.ok(COLLECT_REACH / 72 >= 1.15 && COLLECT_REACH / 72 <= 1.2);
    // Same rule as collecting: strictly closer than the reach.
    assert.equal(inCollectReach(0, 0, 83, 0), true);
    assert.equal(inCollectReach(0, 0, 84, 0), false);
    assert.match(materialHint(83, 0).text, /within reach/);
    // P10f: nothing is collected through rock, and the checklist agrees.
    const { groundY, isSolid } = await server.ssrLoadModule('/src/world/terrain.ts');
    const floor = groundY(2000);
    assert.equal(inCollectReach(2000, floor - 40, 2000, floor - 5), true, 'a material bedded in the sand');
    assert.equal(inCollectReach(2000, floor - 40, 2000, floor + 40), false, 'below the sand');
    assert.ok(isSolid(2000, floor + 30));
    assert.doesNotMatch(materialHint(0, 80, 2000, floor - 40).text, /within reach/);
    // Braking only ever slows, more when coasting than under a full stick.
    assert.ok(gatherBrake(0, 1 / 60) < gatherBrake(1, 1 / 60) && gatherBrake(1, 1 / 60) < 1);
    assert.equal(COLLECT_STILL_SPEED, 85);
    for (const [d, m] of [[84, 1], [85, 1], [120, 2]]) {
      const h = materialHint(d, 0);
      assert.doesNotMatch(h.text, /within reach|above|below/, `${d} units east is out of reach and sideways`);
      assert.deepEqual([h.text, h.dir], [`${m} m east`, 1]);
    }
    assert.deepEqual(materialHint(-120, 10), { text: '2 m west', dir: -1 }, 'mostly horizontal: no above or below');
    assert.deepEqual(materialHint(0, 120), { text: '2 m below you', dir: 0 }, 'vertical: below');
    assert.deepEqual(materialHint(20, -400), { text: '5 m above you', dir: 0 }, 'mostly vertical: above');
    // P10d: whole metres (75 units) up close, steps of 5 from 375 units out.
    assert.deepEqual([225, 300, 374, 375].map((d) => materialHint(d, 0).text), ['3 m east', '4 m east', '5 m east', '5 m east']);
    assert.deepEqual(materialHint(300, 300), { text: '5 m east, below you', dir: 1 }, 'diagonal: both');
    assert.deepEqual(materialHint(-1500, -900), { text: '25 m west, above you', dir: -1 });
    assert.match(materialHint(50, 50).text, /within reach/, '71 units diagonally is in reach');

    const s = fresh();
    Object.assign(s, { scans: ['puffcap'], kit: { ...s.kit, jar: true }, drone: 'active', jar: { species: 'puffcap', stage: 'young' } });
    // Through the live cue, at 71 and 85 units from a quartz deposit (in reach, then just out).
    s.bag.scrap = 2;
    const at = (dx, dy) => firstDiveCue(s, 0, false, 0, true, (k) => (k === 'quartz' ? { x: dx, y: dy } : null));
    assert.match(at(71, 0).text, /^Quartz within reach: hold Collect/);
    assert.match(at(85, 0).text, /^Quartz: .* · 1 m east$/);
    assert.equal(at(85, 0).dir, 1);
    assert.doesNotMatch(at(120, 0).text, /above|below/);
    // Numbering stays with each step; welding percentage is separate.
    give(s, RECON_COST.dome);
    const dome = place(s, 'dome');
    give(s, RECON_COST.turbine);
    const turbine = place(s, 'turbine');
    let c = firstDiveCue(s, 0);
    assert.equal(c.title, 'Rebuild the base · Step 3 of 3 — Sanctuary tank', 'the next unplaced step is the objective');
    delete dome.progress;
    turbine.progress = 0.5;
    give(s, RECON_COST.gtank);
    const tank = place(s, 'gtank');
    tank.progress = 0.44;
    c = firstDiveCue(s, 0);
    assert.deepEqual([c.state, c.title], ['welding', 'Rebuild the base · Step 2 of 3 — Current turbine'], 'first unfinished step in order');
    assert.match(c.text, /^Drone welding · 50%/);
    delete turbine.progress;
    c = firstDiveCue(s, 0);
    assert.deepEqual([c.state, c.title], ['welding', 'Rebuild the base · Step 3 of 3 — Sanctuary tank'], 'the third step is numbered 3 while it welds');
    assert.match(c.text, /^Drone welding · 44%\. Refill your air/);
    // Indoors: the same weld and percentage, and that waiting inside is fine.
    c = firstDiveCue(s, 0, true);
    assert.deepEqual([c.state, c.title], ['welding', 'Rebuild the base · Step 3 of 3 — Sanctuary tank']);
    assert.match(c.text, /^Drone welding · 44%\. You can wait safely inside/);
    assert.doesNotMatch(c.text, /Head outside/);
    // Welding finishes: deposit guidance, indoors and out.
    delete tank.progress;
    assert.equal(firstDiveCue(s, 0).id, 'deposit');
    assert.match(firstDiveCue(s, 0, true).text, /Habitat Console/);

    // Disconnected power: legitimate through dismantling the piece that joined the turbine.
    const cut = fresh();
    Object.assign(cut, { scans: ['puffcap'], kit: { ...cut.kit, jar: true }, drone: 'active', jar: { species: 'puffcap', stage: 'young' } });
    const L = () => new B.BaseLayout(cut.pieces);
    cut.bag.scrap = 99; cut.bag.copper = 99; cut.bag.quartz = 99; cut.bag.fibre = 99;
    const d2 = place(cut, 'dome');
    const g2 = place(cut, 'gtank');
    // A corridor run away from the base, then a turbine at its end.
    let corridor;
    for (let i = 0; i < 12 && !corridor; i++) {
      const spots = L().validSpots('corridor', 0).filter((p) => p.gx > Math.max(d2.gx, g2.gx) + 1);
      if (!spots.length) break;
      corridor = { id: nextId++, kind: 'corridor', ...spots[0], rot: 0 };
      cut.pieces.push(corridor);
      const tSpot = L().validSpots('turbine', 0).find((p) => p.gx > corridor.gx);
      if (!tSpot) { cut.pieces.pop(); corridor = null; }
      else cut.pieces.push({ id: nextId++, kind: 'turbine', ...tSpot, rot: 0 });
    }
    assert.ok(corridor, 'a corridor can join the turbine to the base');
    for (const p of cut.pieces) delete p.progress;
    assert.ok(L().powered.has(d2.id) && L().powered.has(g2.id), 'joined: powered');
    assert.equal(firstDiveCue(cut, 0).id, 'deposit');
    // Dismantle the corridor (Remove in Build allows it): the dome and tank lose power.
    cut.pieces = cut.pieces.filter((p) => p !== corridor);
    assert.ok(!L().powered.has(d2.id) && !L().powered.has(g2.id), 'cut off: unpowered');
    c = firstDiveCue(cut, 0);
    assert.deepEqual([c.id, c.state, c.title], ['home', 'power', 'Rebuild the base · Step 2 of 3 — Current turbine']);
    assert.match(c.text, /^No power reaches the dome and Sanctuary tank\. Open Build and join it to a turbine/);
    c = firstDiveCue(cut, 0, true);
    assert.equal(c.state, 'power');
    assert.match(c.text, /Head outside/);
    assert.notEqual(c.id, 'deposit', 'no deposit into an unpowered tank');
  }
  console.log('  P10c construction: discounts, refunds, reloads, legacy saves and the checklist hold.');
  console.log('  P10c.1: reach 83 in / 84, 85, 120 out; directions by dominant axis; welding 44% indoors and out; steps 1–3 fixed; cut power caught.');
}

if (import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runConstructionChecks(server);
    console.log('Construction checks passed.');
  } finally {
    await server.close();
  }
}
