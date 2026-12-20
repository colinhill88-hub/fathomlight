// Run with node scripts/test-greenhouse.mjs. No browser, real saves or graphics context.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const { freshSave, loadSave } = await server.ssrLoadModule('/src/game/state.ts');
  const F = await server.ssrLoadModule('/src/game/factory.ts');
  const save = freshSave(0, 0);
  const m = F.machineData(save, 7);
  Object.assign(m, { grow: 'resin', press: .5, fibre: 3, resin: 2 });
  const beds = F.bedsOf(m);
  assert.equal(beds.length, 6);
  assert.deepEqual(beds[0], { crop: 'resin', progress: .5 });
  beds[1] = { crop: 'oxygen', progress: 0 };
  F.growBeds(save, m, F.OXYGEN_SECONDS, true);
  assert.equal(beds[1].progress, 1);
  assert.ok(!save.oxygenCulture);
  assert.equal(m.resin, 2);
  assert.ok(F.harvestBed(save, m, 1));
  assert.equal(beds[1], null);
  assert.ok(!F.harvestBed(save, m, 1));
  F.growBeds(save, m, 500, false);
  assert.equal(beds[0].progress, 1);
  assert.ok(F.harvestBed(save, m, 0));
  assert.equal(m.resin, 3);
  F.growBeds(save, m, F.RESIN_SECONDS, true);
  assert.equal(m.resin, 4);
  F.growBeds(save, m, F.RESIN_SECONDS, true);
  assert.equal(beds[0].progress, 1);
  assert.ok(!F.harvestBed(save, m, 0));
  beds[2] = { crop: 'grass', progress: 0 };
  F.growBeds(save, m, F.CUTTING_SECONDS, true);
  assert.ok(F.harvestBed(save, m, 2));
  assert.equal(save.cuttings.grass, 1);
  globalThis.localStorage = { getItem: () => JSON.stringify(save) };
  const loaded = loadSave(0, 0);
  assert.ok(loaded.loaded && loaded.data.oxygenCulture);
  assert.deepEqual(loaded.data.machines['7'].beds, beds);
  const six = F.machineData(save, 8);
  six.beds = Array.from({ length: 6 }, () => ({ crop: 'fibre', progress: 0 }));
  F.growBeds(save, six, F.FARM_SECONDS, false);
  assert.equal(six.beds.reduce((sum, b) => sum + b.progress, 0), 1.5);
  console.log('Greenhouse checks passed.');
} finally { await server.close(); }
