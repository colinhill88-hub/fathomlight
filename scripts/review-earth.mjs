// P22. Isolate the post-contact supply chain. No world, real saves or elapsed travel.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const [S, F, P] = await Promise.all(['state', 'factory', 'petrel'].map(id => server.ssrLoadModule('/src/game/' + id + '.ts')));
  const bill = {};
  for (const delivery of P.PETREL_DELIVERIES) {
    for (const [k, n] of Object.entries(delivery.recipe)) bill[k] = (bill[k] ?? 0) + n;
  }
  console.log('Ship alone', bill);
  const nav = P.PETREL_DELIVERIES.find(delivery => delivery.id === 'nav');
  const reserve = nav.recipe.copper; // after the final plating job
  // P27a: the raw pieces behind every pressed part.
  const raw = {};
  for (const [k, n] of Object.entries(bill)) {
    const r = F.PRESS_RECIPES[k];
    for (const [m, per] of r ? [[r.main, F.PRESS_MAIN], [r.second, F.PRESS_SECOND]] : [[k, 1]]) raw[m] = (raw[m] ?? 0) + n * per;
  }
  console.log('Raw pieces behind it', raw);

  // Isolate press logistics. Assume the Works is built, all animal keys met,
  // no mentors, ample storage, full power and exact materials except plating.
  function run(mode) {
    const save = S.freshSave(0, 0);
    save.sanctum.contact = true;
    save.trip = { star: true, seed: true, bell: true }; // P47: the giant's three trips are done
    save.creatures = ['crab', 'eel', 'puffcap', 'glowfin', 'glowfin', 'glowfin', 'horse'].map((species, i) =>
      ({ id: i + 1, species, tank: 9, stage: 'grown', traits: { colour: 0, pattern: i % 3, gen: 2, choir: i === 6 } }));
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
      for (const k of Object.keys(save.stored)) save.stored[k] = raw[k] ?? 0;
      if (mode === 'fine') save.fine = { ...raw };
      save.lines = [{ id: 1, kind: 'belt', from: 2, to: 3 }];
      if (mode !== 'manual') save.lines.push({ id: 2, kind: 'belt', from: 3, to: 2 });
      if (mode === 'automatic' || mode === 'overreserved') {
        const keep = mode === 'overreserved' ? 99 : reserve;
        save.sorting = { copper: { reserve: keep, to: null, overflow: true } };
      }
    }
    let trips = 0;
    const fitted = [];
    for (let t = 0.5; t <= 7200; t += 0.5) {
      factory.tick(save, grid, 0.5, () => 1000);
      // The player sets the press to whatever the ship is short of. Manual play notices at the next visit.
      if (mode !== 'stocked' && (mode !== 'manual' || t % 180 === 0)) {
        const now = P.currentDelivery(save);
        const need = now && Object.keys(now.recipe).find(k => F.PRESS_RECIPES[k] && P.worksStock(save, k) + F.heldIn(press, k) < now.recipe[k]);
        if (need) F.setPressRecipe(save, 3, need);
      }
      if (!save.oxygenCulture && farm.beds[0]?.progress >= 1) assert.ok(F.harvestBed(save, farm, 0));
      // Collect by hand every three minutes. No travel cost or other bag contents.
      if (mode === 'manual' && t % 180 === 0 && F.heldIn(press, F.pressRecipe(press).makes)) {
        trips++;
        const k = F.pressRecipe(press).makes;
        while (F.heldIn(press, k) && S.bagHasRoom(save, k)) {
          save.bag[k]++;
          F.hold(press, k, -1);
        }
      }
      if (mode === 'manual' && t % 180 === 0) P.deliverToWorks(save, grid);
      for (const ev of P.tickPetrel(save, grid, 0.5)) if (ev.type === 'delivery') fitted.push(t);
      if (P.canLaunch(save)) {
        assert.equal(fitted.length, 5);
        save.ending = { at: t };
        assert.ok(!P.canLaunch(save));
        return { fitted, trips, seconds: t };
      }
    }
    const delivery = P.currentDelivery(save);
    return {
      fitted, trips, delivery: delivery.id, short: P.shortOf(save, delivery),
      storedCopper: save.stored.copper, hopper: press.copper,
    };
  }
  for (const mode of ['stocked', 'manual', 'automatic', 'unrestricted', 'fine', 'overreserved']) {
    const result = run(mode);
    console.log(mode, result);
    if (mode !== 'overreserved') assert.ok(result.seconds, mode + ' must reach launch');
    else assert.equal(result.short, 'plate', 'The press must respect an explicit high reserve');
  }
} finally { await server.close(); }
