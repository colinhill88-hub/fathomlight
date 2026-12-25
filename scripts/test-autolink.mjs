// Rooms that link themselves (P50). Run with node scripts/test-autolink.mjs. No browser, real saves or graphics context.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/src/game/${f}.ts`);
  const [S, B, F, A, P, H, K] = await Promise.all(['state', 'base', 'factory', 'autolink', 'petrel', 'homes', 'sub'].map(load));

  /** Rooms in a row on the seabed, `gap` cells apart. */
  const row = (kinds, gap = 3) => kinds.map((kind, i) => ({ id: i + 1, kind, gx: 2 + i * gap, gy: 0, rot: 0 }));
  const base = (kinds, gap) => {
    const save = S.freshSave(0, 0);
    save.pieces = row(kinds, gap);
    save.nextPieceId = kinds.length + 1;
    return save;
  };
  const ends = (lines) => lines.map((l) => `${l.kind} ${l.from}>${l.to}`).sort();
  const id = (save, kind) => save.pieces.find((p) => p.kind === kind).id;

  // The plainest base: a press beside storage. It takes from it and sends back, for nothing.
  let s = base(['storage', 'press']);
  const before = JSON.stringify([s.bag, s.stored]);
  assert.deepEqual(ends(A.autoLink(s, s.pieces)), ['belt 1>2', 'belt 2>1']);
  assert.equal(JSON.stringify([s.bag, s.stored]), before, 'free');
  assert.ok(s.lines.every((l) => l.auto && l.tier === 1));
  assert.equal(new Set(s.lines.map((l) => l.id)).size, 2);
  assert.ok(s.nextLineId > Math.max(...s.lines.map((l) => l.id)));
  assert.deepEqual(A.autoLink(s, s.pieces), [], 'nothing more to do the second time');

  // The whole chain, in whatever order the rooms went up.
  for (const kinds of [['storage', 'feeder', 'gtank', 'farm', 'hatch'], ['hatch', 'farm', 'gtank', 'feeder', 'storage']]) {
    s = base(kinds);
    A.autoLink(s, s.pieces);
    const [st, fe, ta, fa, ha] = ['storage', 'feeder', 'gtank', 'farm', 'hatch'].map((k) => id(s, k));
    assert.deepEqual(ends(s.lines), [`belt ${st}>${fe}`, `belt ${ta}>${st}`, `belt ${fa}>${st}`, `pipe ${fe}>${ta}`, `pipe ${fe}>${ha}`].sort());
  }

  // A frame waits for its weld.
  s = base(['storage', 'press']);
  s.pieces[1].progress = 0.4;
  assert.deepEqual(A.autoLink(s, s.pieces), []);
  s.pieces[1].progress = 1;
  assert.equal(A.autoLink(s, s.pieces).length, 2);

  // The nearest storage is the one, and it never runs out of places.
  s = base(['storage', 'press', 'storage'], 3);
  s.pieces[2].gx = 20;
  A.autoLink(s, s.pieces);
  assert.ok(s.lines.every((l) => l.from === 1 || l.to === 1));
  s = base(['storage', ...Array(9).fill('tank')], 2);
  A.autoLink(s, s.pieces);
  assert.equal(s.lines.length, 9, 'nine tanks on one storage pod');

  // Too far is too far, and it says so.
  s = base(['storage', 'press'], 50);
  assert.deepEqual(A.autoLink(s, s.pieces), []);
  s.pieces.pop();
  const far = A.previewLinks(s, s.pieces, { kind: 'press', gx: 52, gy: 0, rot: 0 });
  assert.ok(far.lone && !far.routes.length && !far.note);
  const near = A.previewLinks(s, s.pieces, { kind: 'press', gx: 5, gy: 0, rot: 0 });
  assert.equal(near.routes.length, 2);
  assert.equal(near.note, 'Linked to storage');
  assert.ok(!near.lone);
  assert.equal(A.previewLinks(s, s.pieces, { kind: 'dome', gx: 5, gy: 0, rot: 0 }), null);
  assert.equal(s.lines.length, 0, 'a preview changes nothing');

  // A line taken away stays away, through a save, until one is drawn by hand.
  s = base(['storage', 'press', 'storage']);
  A.autoLink(s, s.pieces);
  const cut = s.lines.find((l) => l.to === 2);
  s.lines = s.lines.filter((l) => l !== cut);
  A.lineCut(s, s.pieces, cut);
  assert.deepEqual(s.unlinked, ['belt:in:2']);
  assert.deepEqual(A.autoLink(s, s.pieces), []);
  const hand = { id: s.nextLineId++, kind: 'belt', from: 3, to: 2, tier: 1 };
  s.lines.push(hand);
  A.lineDrawn(s, s.pieces, hand);
  assert.equal(s.unlinked, undefined);
  // Both notes come through a save, a broken one does not, and an older save has neither.
  const reload = (o) => {
    globalThis.localStorage = { getItem: () => JSON.stringify(o) };
    return S.loadSave(0, 0).data;
  };
  assert.deepEqual(reload({ ...s, unlinked: ['belt:in:2', 'nonsense', 4] }).unlinked, ['belt:in:2']);
  assert.equal(reload(s).unlinked, undefined);
  assert.deepEqual(reload(s).lines, s.lines);
  // Its room gone, the note goes too.
  s.unlinked = ['belt:in:99'];
  A.autoLink(s, s.pieces);
  assert.equal(s.unlinked, undefined);

  // Storage that goes away hands its rooms to the next one.
  s = base(['storage', 'press', 'storage']);
  A.autoLink(s, s.pieces);
  const used = s.lines[0].from === 2 ? s.lines[0].to : s.lines[0].from;
  s.pieces = s.pieces.filter((p) => p.id !== used);
  s.lines = s.lines.filter((l) => l.from !== used && l.to !== used);
  A.autoLink(s, s.pieces);
  assert.equal(s.lines.length, 2);
  assert.ok(s.lines.every((l) => l.from !== used && l.to !== used));

  // An older base: what the player drew is kept as it was, and only loose ends are joined.
  s = base(['storage', 'press', 'farm', 'feeder', 'gtank']);
  s.lines = [{ id: 7, kind: 'belt', from: 3, to: 4, tier: 2 }];
  s.nextLineId = 8;
  const mine = JSON.stringify(s.lines[0]);
  A.autoLink(s, s.pieces);
  assert.equal(JSON.stringify(s.lines[0]), mine);
  assert.ok(!s.lines.some((l) => l.from === 1 && l.to === 4), 'its farm feeds that feeder already');
  assert.ok(s.lines.some((l) => l.from === 3 && l.to === 1 && l.auto), 'and the farm sends the rest to storage');

  // Flow. The feeder comes first; storage gets what it has no room for.
  const world = (save) => ({ pieces: save.pieces, powered: new Set(save.pieces.map((p) => p.id)), powerRate: () => 1 });
  let f = new F.Factory();
  F.machineData(s, 3).fibre = 1;
  f.tick(s, world(s), 20, () => 99);
  assert.equal(F.machineData(s, 4).fibre, 1);
  assert.equal(s.stored.fibre, 0);

  // A press on its own line stops at its stock, and says so. One drawn by hand keeps going.
  const run = (auto, plates) => {
    const w = base(['storage', 'press']);
    A.autoLink(w, w.pieces);
    if (!auto) for (const l of w.lines) delete l.auto;
    Object.assign(w.stored, { scrap: 20, copper: 10, plate: plates });
    const fac = new F.Factory();
    for (let i = 0; i < 60; i++) fac.tick(w, world(w), 1, () => 99);
    return { w, status: F.pressStatus(fac.pressState.get(2), w, 2), used: 20 - w.stored.scrap };
  };
  assert.ok(run(true, 0).used > 0);
  const full = run(true, F.PRESS_STOCK.plate);
  assert.equal(full.used, 0);
  assert.equal(full.status, `Enough for now: ${F.PRESS_STOCK.plate} stored`);
  assert.ok(run(false, F.PRESS_STOCK.plate).used > 0);

  // Creatures on a line of their own never bury the shelves in kelp, and other things still get past a full tray.
  const kelp = base(['storage', 'tank']);
  A.autoLink(kelp, kelp.pieces);
  kelp.stored.fibre = F.RAW_STOCK - 1;
  kelp.tankData[2] = { water: 1, plant: null, out: { fibre: 4 } };
  let space = 30;
  const pump = new F.Factory();
  const ship = (item, secs) => {
    let sent = 0;
    for (let i = 0; i < secs; i++) pump.tick(kelp, world(kelp), 1, () => space, (go) => { if (item && go(2, item)) { sent++; item = null; } });
    return sent;
  };
  ship(null, 60);
  assert.equal(kelp.stored.fibre, F.RAW_STOCK);
  assert.deepEqual(F.trayFull(kelp, kelp.tankData[2].out, 60), { enough: true, text: 'Enough kelp fibre stored' });
  kelp.tankData[2].out.fibre = 4;
  assert.equal(ship('quartz', 60), 1, 'a full tray of kelp does not hold up the quartz');
  kelp.stored.fibre = 5;
  assert.match(F.trayFull(kelp, { fibre: 4 }, 60).text, /keep up/);
  assert.match(F.trayFull(kelp, { fibre: 4 }, 10).text, /no room/);
  kelp.stored.fibre = 0;
  space = 8;
  ship(null, 60);
  assert.equal(kelp.stored.fibre, 0, 'the last shelves are left for him');
  delete kelp.lines[0].auto;
  ship(null, 60);
  assert.ok(kelp.stored.fibre > 0, 'his own line fills them if he likes');

  // That stock covers the biggest single thing anyone asks for, so no goal can wait on a press that has stopped.
  const asks = [
    ...P.PETREL_DELIVERIES.map((d) => d.recipe),
    ...Object.values(H.HOME_SITES).map((h) => h.parts),
    ...K.KS1_STAGES.map((g) => g.recipe),
    ...Object.values(B.PIECES).map((p) => p.cost),
  ];
  assert.ok(asks.length > 40);
  for (const r of asks) for (const [k, n] of Object.entries(r)) if (!(k in F.PRESS_STOCK)) assert.ok(n <= F.RAW_STOCK, `${k}: ${n} asked`);
  for (const [k, n] of Object.entries(F.PRESS_STOCK)) for (const r of asks) assert.ok((r[k] ?? 0) <= n, `${k}: ${r[k]} asked, ${n} kept`);
  console.log('autolink: ok');
} finally {
  await server.close();
}
