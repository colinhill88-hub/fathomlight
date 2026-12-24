/** Linnea's orders: two offers, one taken, paid once (they replaced the Field Contracts). Run: node scripts/test-orders.mjs */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  const state = await load('/src/game/state.ts');
  const orders = await load('/src/game/orders.ts');
  const creatures = await load('/src/game/creatures.ts');
  const { fineOf, settleFine } = await load('/src/game/fine.ts');
  const { DECOR_ORDER } = await load('/src/game/collection.ts');

  const fresh = () => state.freshSave(0, 0);
  const layout = { pieces: [{ id: 1, kind: 'gtank', gx: 30, gy: 3, rot: 0 }], powered: new Set([1]) };
  const piece = (kind, id) => ({ id, kind, gx: 30 + id * 4, gy: 3, rot: 0 });
  const grown = (species, id) => ({ id, species, tank: 1, stage: 'grown', growth: 1, fed: 1, comfort: 1, make: 0, traits: { colour: 0, pattern: 0, gen: 1 } });
  const keep = (s, ...species) => {
    s.pieces = [piece('gtank', 1), ...s.pieces.filter((p) => p.id !== 1)];
    species.forEach((sp, i) => {
      s.creatures.push(grown(sp, 100 + s.creatures.length + i));
      s.book = { ...(s.book ?? {}), [`${sp}:0:0`]: { src: 'wild', gen: 1, t: 0 } };
    });
  };
  const kinds = {
    'new game': () => fresh(),
    'one glowfin': () => { const s = fresh(); keep(s, 'glowfin'); return s; },
    'small base': () => { const s = fresh(); keep(s, 'glowfin', 'crab', 'ray'); return s; },
    'farm and press': () => { const s = fresh(); s.pieces = [piece('farm', 2), piece('press', 3)]; keep(s, 'puffcap', 'crab'); return s; },
    'everything': () => {
      const s = fresh();
      s.pieces = [piece('farm', 2), piece('press', 3)];
      keep(s, 'glowfin', 'puffcap', 'ray', 'crab', 'shrimp', 'snail', 'eel', 'horse');
      s.sanctum.contact = true;
      s.scans.push(creatures.PLANTS.bladder.scan);
      return s;
    },
    'snails only': () => { const s = fresh(); keep(s, 'snail', 'snail'); return s; },
  };

  // What can be made decides what she asks for.
  {
    assert.deepEqual(orders.orderMaterials(fresh()), ['scrap', 'copper', 'fibre']);
    assert.deepEqual(orders.orderMaterials(kinds['one glowfin']()), ['scrap', 'copper', 'quartz', 'fibre']);
    assert.deepEqual(orders.orderMaterials(kinds['small base']()), ['scrap', 'copper', 'quartz']);
    assert.deepEqual(orders.orderMaterials(kinds['farm and press']()), ['scrap', 'fibre', 'plate']);
    assert.equal(orders.orderMaterials(kinds.everything()).length, 12);
    const young = fresh();
    keep(young, 'eel', 'horse');
    for (const c of young.creatures) c.stage = 'young';
    assert.deepEqual(orders.orderMaterials(young), ['scrap', 'copper', 'fibre'], 'Young ones make nothing yet');
    const frame = kinds['farm and press']();
    for (const p of frame.pieces) if (p.kind !== 'gtank') p.progress = 0.5;
    assert.ok(!orders.orderMaterials(frame).includes('plate'), 'An unbuilt press makes nothing');
  }

  // At least 14 distinct lines, at least one for every material.
  {
    const lines = Object.values(orders.ORDER_LINES).flat();
    assert.ok(new Set(lines).size >= 14);
    assert.equal(new Set(lines).size, lines.length);
    for (const k of state.MATERIAL_ORDER) assert.ok(orders.ORDER_LINES[k].length, k);
  }

  // Many pairs on several kinds of save: different, makeable, within size, and the rarer rewards in their place.
  {
    let pairs = 0;
    const seen = new Set();
    for (const [name, make] of Object.entries(kinds)) {
      const s = make();
      const pool = orders.orderMaterials(s);
      for (let i = 0; i < 80; i++) {
        const st = orders.ensureOrders(s);
        const [a, b] = st.offer;
        const [ma, mb] = [a, b].map((o) => Object.keys(o.wants)[0]);
        assert.notEqual(ma, mb, `${name}: main materials differ`);
        assert.notEqual(a.reward.kind, b.reward.kind, `${name}: reward kinds differ`);
        const all = [...Object.keys(a.wants), ...Object.keys(b.wants)];
        assert.equal(new Set(all).size, all.length, `${name}: no material twice`);
        for (const o of st.offer) {
          const entries = Object.entries(o.wants);
          assert.ok(entries.length >= 1 && entries.length <= 2);
          let total = 0;
          for (const [k, n] of entries) {
            assert.ok(pool.includes(k), `${name}: ${k} can be made`);
            assert.ok(Number.isInteger(n) && n >= 1);
            if (k === 'ore') assert.ok(n <= orders.ORE_MAX);
            total += n;
          }
          assert.ok(total <= orders.ORDER_CAP + 1, `${name}: size ${total}`);
          if (o.reward.kind === 'whorl') assert.equal(st.done % orders.WHORL_EVERY, orders.WHORL_EVERY - 1);
          if (o.reward.kind === 'song') assert.ok(s.creatures.length, 'No song with nothing to sing to');
          if (o.reward.kind === 'parcel') {
            const { material, count } = o.reward;
            const [min, max] = orders.PARCEL[material];
            assert.ok(count >= min && count <= max, `${name}: ${count} ${material}`);
            assert.ok(!all.includes(material), `${name}: a parcel is not something either order wants`);
            const met = orders.metMaterials(s).filter((k) => !all.includes(k));
            if (met.length) assert.ok(met.includes(material), `${name}: ${material} has been met`);
            if (met.some((k) => orders.PARCEL_PRIZES.includes(k))) assert.ok(orders.PARCEL_PRIZES.includes(material), `${name}: the hard-made ones first`);
          }
          if (o.reward.kind === 'egg') assert.ok(creatures.SPECIES[o.reward.species] && s.book[`${o.reward.species}:0:0`]);
          seen.add(o.reward.kind);
        }
        // Finish one of them to get the next pair.
        const pick = st.offer[i % 2];
        orders.takeOrder(s, pick.id);
        for (const [k, n] of Object.entries(pick.wants)) s.stored[k] += n;
        assert.ok(orders.handOverOrder(s).done);
        pairs++;
      }
      assert.ok(orders.orderWhorls(s) <= orders.WHORL_MAX, `${name}: at most ${orders.WHORL_MAX} whorls`);
      assert.equal(new Set(s.whorls).size, s.whorls.length);
    }
    assert.ok(pairs >= 200);
    assert.deepEqual([...seen].sort(), ['decor', 'egg', 'parcel', 'song', 'whorl']);
  }

  // Sizes start at 5 or 6 pieces and grow slowly to the cap.
  {
    const size = (done) => {
      const s = fresh();
      s.orders = { offer: [], done, nextId: 1 };
      return orders.ensureOrders(s).offer.map((o) => ({ n: Object.values(o.wants).reduce((a, n) => a + n, 0), premium: o.reward.kind === 'egg' || o.reward.kind === 'whorl' }));
    };
    for (const { n, premium } of size(0)) assert.ok(n === 5 + (premium ? orders.PREMIUM_EXTRA : 0) || n === 6 + (premium ? orders.PREMIUM_EXTRA : 0), `start ${n}`);
    for (const { n } of size(100)) assert.equal(n, orders.ORDER_CAP);
  }

  // The same save offers the same two, and reading it again does not reshuffle.
  {
    const a = kinds.everything();
    const b = kinds.everything();
    assert.deepEqual(orders.ensureOrders(a), orders.ensureOrders(b));
    const before = JSON.stringify(a.orders);
    orders.ensureOrders(a);
    assert.equal(JSON.stringify(a.orders), before);
    keep(a, 'glowfin');
    orders.ensureOrders(a);
    assert.equal(JSON.stringify(a.orders), before, 'Offers stay while they can be made');
  }

  // Neither can be made at home any more: she thinks again.
  {
    const s = fresh();
    keep(s, 'eel', 'horse');
    const first = orders.ensureOrders(s).offer.map((o) => o.id);
    s.creatures = [];
    assert.notDeepEqual(orders.ensureOrders(s).offer.map((o) => o.id), first);
  }

  // Part by part, bag first, then storage; switching gives it all back.
  {
    const s = fresh();
    const st = orders.ensureOrders(s);
    const [a, b] = st.offer;
    const [k, need] = Object.entries(a.wants)[0];
    assert.equal(orders.handOverOrder(s).moved, 0, 'Nothing taken, nothing moves');
    orders.takeOrder(s, a.id);
    s.bag[k] = 2;
    s.stored[k] = 1;
    assert.equal(orders.handOverOrder(s).moved, 3);
    assert.deepEqual([s.bag[k], s.stored[k], st.tray[k]], [0, 0, 3]);
    assert.equal(orders.orderReady(s), false);
    assert.equal(orders.takeOrder(s, b.id), true);
    assert.deepEqual([s.stored[k], st.tray, st.taken], [3, undefined, b.id], 'Given back exactly');
    assert.equal(orders.takeOrder(s, b.id), false);
    orders.takeOrder(s, a.id);
    s.bag[k] = 1;
    s.stored[k] = need + 4;
    for (const [other, n] of Object.entries(a.wants).slice(1)) s.stored[other] = n;
    assert.equal(orders.orderReady(s), true);
    const res = orders.handOverOrder(s);
    assert.equal(res.done.order.id, a.id);
    assert.equal(s.bag[k], 0, 'The bag goes first');
    assert.equal(s.stored[k], 5, 'Then only what is still lacking');
    assert.deepEqual([st.done, st.taken, st.tray], [1, undefined, undefined]);
    assert.ok(st.offer.every((o) => o.id > b.id), 'A new pair');
    assert.equal(orders.handOverOrder(s).done, undefined, 'Paid once');
  }

  // Fine pieces count as one, stay counted while in the tray, and are never made up.
  {
    const s = fresh();
    const a = orders.ensureOrders(s).offer[0];
    const k = Object.keys(a.wants)[0];
    orders.takeOrder(s, a.id);
    s.stored[k] = 2;
    s.fine = { [k]: 2 };
    orders.handOverOrder(s);
    settleFine(s);
    assert.deepEqual([s.orders.tray[k], fineOf(s, k)], [2, 2]);
    orders.takeOrder(s, s.orders.offer[1].id);
    assert.deepEqual([s.stored[k], fineOf(s, k)], [2, 2]);
  }

  // Each reward, applied once.
  {
    const pay = (reward) => {
      const s = fresh();
      keep(s, 'glowfin');
      s.playSeconds = 1000;
      const st = orders.ensureOrders(s);
      st.offer[0] = { ...st.offer[0], reward };
      orders.takeOrder(s, st.offer[0].id);
      for (const [k, n] of Object.entries(st.offer[0].wants)) s.stored[k] += n;
      assert.ok(orders.handOverOrder(s).done.line);
      orders.handOverOrder(s);
      return s;
    };
    assert.equal(pay({ kind: 'parcel', material: 'brass', count: 4 }).stored.brass, 4);
    assert.equal(orders.orderRewardName({ kind: 'parcel', material: 'brass', count: 4 }), 'A parcel: 4 brass fittings');
    assert.equal(orders.orderRewardName({ kind: 'parcel', material: 'bloom', count: 1 }), `A parcel: 1 ${state.MATERIALS.bloom.name.toLowerCase()}`);
    assert.deepEqual(pay({ kind: 'whorl' }).whorls, ['order:1']);
    assert.equal(pay({ kind: 'decor', decor: 'arch' }).decor.arch, 1);
    const egg = pay({ kind: 'egg', species: 'glowfin', colour: 3, pattern: 2 }).creatures.filter((c) => c.stage === 'egg');
    assert.equal(egg.length, 1);
    assert.deepEqual([egg[0].tank, egg[0].traits.colour, egg[0].traits.pattern], [1, 3, 2]);
    const s = pay({ kind: 'song' });
    assert.equal(s.orders.songUntil, 1000 + orders.SONG_SECONDS);
    assert.equal(orders.songLeft(s), orders.SONG_SECONDS);
    // The song speeds making by half, then ends.
    const c = s.creatures[0];
    const sung = creatures.makeRate(s, layout, c).perMin;
    s.playSeconds = s.orders.songUntil;
    const plain = creatures.makeRate(s, layout, c).perMin;
    assert.ok(plain > 0);
    assert.ok(Math.abs(sung - plain * 1.5) < 1e-9);
    assert.equal(orders.songLeft(s), 0);
  }

  // Parcels grow gently with the order, and a decoration she sends is one he does not have yet.
  {
    const all = (done) => {
      const got = [];
      for (let id = 1; id < 400; id += 2) {
        const s = kinds.everything();
        for (const k of state.MATERIAL_ORDER) s.stored[k] = 1;
        s.decor = Object.fromEntries(DECOR_ORDER.slice(2).map((d) => [d, 1]));
        s.tankData['1'] = { ...(s.tankData['1'] ?? {}), decor: [DECOR_ORDER[0]] };
        s.orders = { offer: [], done, nextId: id };
        got.push(...orders.ensureOrders(s).offer.map((o) => o.reward));
      }
      return got;
    };
    for (const [done, end] of [[0, 0], [100, 1]]) {
      const got = all(done);
      for (const rw of got.filter((r) => r.kind === 'parcel')) assert.equal(rw.count, orders.PARCEL[rw.material][end]);
      assert.ok(got.some((r) => r.kind === 'decor'));
      for (const rw of got.filter((r) => r.kind === 'decor')) assert.equal(rw.decor, DECOR_ORDER[1]);
    }
  }

  // She mentions a pair once, and not once one is taken.
  {
    const s = fresh();
    assert.match(orders.linneaOrderLine(s), /two little wishes/);
    assert.equal(orders.linneaOrderLine(s), null);
    orders.takeOrder(s, s.orders.offer[0].id);
    assert.equal(orders.linneaOrderLine(s), null);
    for (const [k, n] of Object.entries(s.orders.offer[0].wants)) s.stored[k] += n;
    orders.handOverOrder(s);
    assert.ok(orders.linneaOrderLine(s), 'A new pair is news again');
  }

  // Saves: round trip, older saves without the field, damaged data, and the old contracts and credits dropped.
  {
    const keepStorage = globalThis.localStorage;
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    const read = (data) => {
      store.set('fathomlight.save.v1', JSON.stringify(data));
      return state.loadSave(0, 0).data;
    };

    const s = kinds.everything();
    const st = orders.ensureOrders(s);
    orders.takeOrder(s, st.offer[1].id);
    s.stored[Object.keys(st.offer[1].wants)[0]] = 2;
    orders.handOverOrder(s);
    st.songUntil = 77;
    orders.linneaOrderLine(s);
    assert.deepEqual(read(s).orders, s.orders);

    const old = read(fresh());
    assert.equal(old.orders, undefined);
    assert.equal(orders.ensureOrders(old).offer.length, 2);

    const bad = read({ ...fresh(), orders: { offer: [{ id: 1, wants: { nothing: 2 }, reward: {}, line: 3 }, null], taken: 1, tray: { scrap: 2 }, done: 'x' } });
    const mended = orders.ensureOrders(bad);
    assert.equal(mended.offer.length, 2);
    assert.deepEqual([mended.taken, mended.tray, bad.stored.scrap], [undefined, undefined, 2], 'What was in the tray comes back');
    const unknown = read({ ...s, orders: { ...s.orders, offer: s.orders.offer.map((o) => ({ ...o, reward: { kind: 'decor', decor: 'piano' } })) } });
    assert.ok(orders.ensureOrders(unknown).offer.every((o) => o.reward.decor !== 'piano'));

    const gone = read({
      ...fresh(), credits: 10, contractsDone: 4,
      contracts: [{ id: 'a', kind: 'gather', target: 3, progress: 3, credits: 55 }],
    });
    assert.deepEqual(['credits' in gone, 'contracts' in gone, 'contractsDone' in gone], [false, false, false]);

    // An offer still paying credits is replaced by a new pair, and what was handed over comes back.
    const paying = kinds.everything();
    const was = orders.ensureOrders(paying);
    orders.takeOrder(paying, was.offer[0].id);
    const mat = Object.keys(was.offer[0].wants)[0];
    paying.stored[mat] = 2;
    orders.handOverOrder(paying);
    was.offer[0].reward = { kind: 'credits', credits: 90 };
    const loaded = read({ ...paying, credits: 500 });
    const now = orders.ensureOrders(loaded);
    assert.ok(now.offer.every((o) => o.id > 2 && o.reward.kind !== 'credits'));
    assert.deepEqual([now.taken, now.tray, loaded.stored[mat]], [undefined, undefined, 2]);
    globalThis.localStorage = keepStorage;
  }

  console.log('test-orders: ok');

  if (process.argv.includes('--show')) {
    for (const [name, done] of [['new game', 0], ['one glowfin', 1], ['small base', 2], ['farm and press', 5], ['everything', 8], ['everything', 17]]) {
      const s = kinds[name]();
      s.orders = { offer: [], done, nextId: 1 + done * 2 };
      console.log(`\n${name}, ${done} done`);
      for (const o of orders.ensureOrders(s).offer)
        console.log(`  "${o.line}"\n    ${orders.wantsText(o)} -> ${orders.orderRewardName(o.reward)}: ${orders.orderRewardText(o.reward)}`);
    }
  }
} finally {
  await server.close();
}
