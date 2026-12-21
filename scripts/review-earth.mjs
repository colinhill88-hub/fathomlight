// P22. Isolate the post-contact supply chain. No world, real saves or elapsed travel.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const [S, F, P, E] = await Promise.all(['state', 'factory', 'petrel', 'europa'].map(id => server.ssrLoadModule('/src/game/' + id + '.ts')));
  const bill = {};
  for (const stage of P.PETREL_STAGES) {
    for (const [k, n] of Object.entries(stage.recipe)) bill[k] = (bill[k] ?? 0) + n * stage.parts;
  }
  console.log('Ship alone', bill);
  const nav = P.PETREL_STAGES.find(stage => stage.id === 'nav');
  const reserve = nav.parts * nav.recipe.copper; // after the final plating job

  // Isolate press logistics. Assume the Works is built, all animal keys met,
  // no mentors, ample storage, full power and exact materials except plating.
  function run(mode) {
    const save = S.freshSave(0, 0);
    save.sanctum.contact = true;
    save.creatures = ['crab', 'ray', 'eel', 'snail', 'puffcap', 'shrimp', 'glowfin', 'glowfin', 'glowfin', 'horse'].map((species, i) =>
      ({ id: i + 1, species, tank: 9, stage: 'grown', traits: { colour: 0, pattern: i % 3, gen: 2, choir: i === 9 } }));
    Object.assign(save.stored, bill);
    const pieces = ['works', 'sorter', 'press', 'farm'].map((kind, i) => ({ id: i + 1, kind }));
    // Deliberately stub topology and power. No resource pickups or further breeding.
    save.pieces = pieces;
    const grid = { pieces, powered: new Set(pieces.map(p => p.id)), powerRate: () => 1 };
    const factory = new F.Factory();
    const press = F.machineData(save, 3);
    const farm = F.machineData(save, 4);
    farm.beds = [{ crop: 'oxygen', progress: 0 }, null, null, null, null, null];
    if (mode !== 'stocked') {
      save.stored.plate = 0;
      for (const [k, n] of Object.entries(F.PLATE_RECIPE)) save.stored[k] += n * bill.plate;
      save.lines = [{ id: 1, kind: 'belt', from: 2, to: 3 }];
      if (mode !== 'manual') save.lines.push({ id: 2, kind: 'belt', from: 3, to: 2 });
      if (mode === 'automatic' || mode === 'overreserved') {
        const keep = mode === 'overreserved' ? bill.copper : reserve;
        save.sorting = { copper: { reserve: keep, to: null, overflow: true } };
      }
    }
    let trips = 0;
    const fitted = [];
    for (let t = 0.5; t <= 7200; t += 0.5) {
      factory.tick(save, grid, 0.5, () => 1000);
      if (!save.oxygenCulture && farm.beds[0]?.progress >= 1) assert.ok(F.harvestBed(save, farm, 0));
      // Collect by hand every three minutes. No travel cost or other bag contents.
      if (mode === 'manual' && t % 180 === 0 && press.plate) {
        trips++;
        while (press.plate && S.bagHasRoom(save, 'plate')) {
          save.bag.plate++;
          press.plate--;
        }
      }
      if (mode === 'manual' && t % 180 === 0) P.deliverToWorks(save, grid);
      for (const ev of P.tickPetrel(save, grid, 0.5)) if (ev.type === 'stage') fitted.push(t);
      if (E.canLaunch(save)) {
        assert.equal(fitted.length, 5);
        assert.ok(E.arrive(save) && !E.canLaunch(save));
        return { fitted, trips, seconds: t };
      }
    }
    const stage = P.currentStage(save);
    return {
      fitted, trips, stage: stage.id, parts: save.petrel.parts, short: P.shortOf(save, stage),
      storedCopper: save.stored.copper, hopper: press.copper,
    };
  }
  for (const mode of ['stocked', 'manual', 'automatic', 'unrestricted', 'overreserved']) {
    const result = run(mode);
    console.log(mode, result);
    if (mode !== 'overreserved') assert.ok(result.seconds, mode + ' must reach launch');
    else assert.equal(result.short, 'plate', 'The press must respect an explicit high reserve');
  }
} finally { await server.close(); }
