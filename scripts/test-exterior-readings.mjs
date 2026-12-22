// The readings the base shows outside (src/world/exteriorReadings.ts), split out of main.ts in P17b.
// Run: node scripts/test-exterior-readings.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const [{ exteriorReadings }, { BaseLayout }, { Factory }, { freshSave }] = await Promise.all(
    ['/src/world/exteriorReadings.ts', '/src/game/base.ts', '/src/game/factory.ts', '/src/game/state.ts'].map((p) => server.ssrLoadModule(p)),
  );
  const save = freshSave(900, 200);
  save.pieces = [
    { id: 1, kind: 'dome', gx: 22, gy: 7, rot: 0 },
    { id: 2, kind: 'workshop', gx: 24, gy: 7, rot: 0 },
    { id: 3, kind: 'feeder', gx: 26, gy: 7, rot: 0 },
    { id: 4, kind: 'press', gx: 27, gy: 7, rot: 0 },
  ];
  const layout = new BaseLayout(save.pieces);
  const factory = new Factory();
  const r = exteriorReadings(save, layout, factory);

  // Nothing fitted, filled or running yet.
  assert.equal(r.whorls(3), 0);
  assert.deepEqual(r.feeder(3), { hopper: 0, mash: 0, run: false });
  assert.deepEqual(r.press(4), { makes: 'plate', main: 0, second: 0, plates: 0, progress: 0, since: 99, run: false });
  assert.equal(r.station(2), false);

  // They follow the save and the factory live, with no copy taken when they were made.
  save.fitted['3'] = 2;
  Object.assign(save.machines['3'], { fibre: 2, mash: 6 });
  Object.assign(save.machines['4'], { scrap: 3, copper: 3, plate: 2, press: 0.4 });
  factory.feederState.set(3, 'running');
  factory.pressState.set(4, 'running');
  factory.stroke.set(4, 0.2);
  assert.equal(r.whorls(3), 2);
  assert.deepEqual(r.feeder(3), { hopper: 0.5, mash: 0.25, run: true });
  assert.deepEqual(r.press(4), { makes: 'plate', main: 0.5, second: 1, plates: 2, progress: 0.4, since: 0.2, run: true });

  // Overfull machines stop at the top of their gauges; a blocked one is not running.
  Object.assign(save.machines['3'], { fibre: 99, mash: 99 });
  Object.assign(save.machines['4'], { scrap: 99, copper: 99, plate: 99 });
  factory.feederState.set(3, 'full');
  factory.pressState.set(4, 'full');
  assert.deepEqual(r.feeder(3), { hopper: 1, mash: 1, run: false });
  assert.deepEqual([r.press(4).main, r.press(4).second, r.press(4).plates, r.press(4).run], [1, 1, 4, false]);

  // A station works only while it has a job and still stands, including after the piece list is replaced.
  save.jobs['2'] = { id: 'build:light', progress: 0 };
  save.jobs['9'] = { id: 'build:visor', progress: 0 };
  assert.equal(r.station(2), true);
  assert.equal(r.station(9), false);
  layout.set(layout.pieces.filter((p) => p.id !== 2));
  assert.equal(r.station(2), false);
  console.log('Exterior readings checks passed.');
} finally {
  await server.close();
}
