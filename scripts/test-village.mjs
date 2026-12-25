/** P46, the drowned village: that he can swim into every house, the hide and seek, the bell, what is left by the walls, and old saves. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const [V, T, S, H, P, W, linnea, goals, keep, regrowth] = await Promise.all(
    ['game/village', 'game/trip', 'game/sea', 'game/homes', 'world/villagePlan', 'world/terrain', 'game/linnea', 'game/storygoal', 'game/keepsakes', 'world/west'].map(load),
  );

  // ---- The place itself ----
  W.setWest('village');
  W.ice.away = true;
  assert.equal(regrowth.west.place, 'village');
  // Swim everywhere a body of Kestrel's size fits, starting from where the passage lets him out.
  const STEP = 12;
  const R = 15;
  const { x0, x1 } = W.ICE;
  const cols = Math.ceil((x1 - x0) / STEP);
  const rows = Math.ceil(1500 / STEP);
  const fits = (x, y) => {
    for (let a = 0; a < 8; a++) if (W.isSolid(x + Math.cos((a * Math.PI) / 4) * R, y + Math.sin((a * Math.PI) / 4) * R)) return false;
    return !W.isSolid(x, y);
  };
  const been = new Uint8Array(cols * rows);
  const cell = (x, y) => Math.round((y - 20) / STEP) * cols + Math.round((x - x0) / STEP);
  const out = W.PASSAGE.village.out;
  const queue = [cell(out.x, out.y)];
  been[queue[0]] = 1;
  while (queue.length) {
    const c = queue.pop();
    const cx = c % cols;
    const cy = Math.floor(c / cols);
    for (const [i, j] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (i < 0 || j < 0 || i >= cols || j >= rows || been[j * cols + i]) continue;
      if (!fits(x0 + i * STEP, 20 + j * STEP)) continue;
      been[j * cols + i] = 1;
      queue.push(j * cols + i);
    }
  }
  const reach = (x, y, far) => {
    for (let dx = -far; dx <= far; dx += STEP) for (let dy = -far; dy <= far; dy += STEP) if (Math.hypot(dx, dy) <= far && been[cell(x + dx, y + dy)]) return true;
    return false;
  };
  for (const h of P.HIDES) assert.ok(reach(h.x, h.y - 20, 60), `Kestrel can get to the octopus ${h.where}`);
  assert.ok(reach(P.BELL.x, P.BELL.y + 50, 60), 'he can get to the bell');
  for (const h of P.HOUSES) {
    const mid = h.room.reduce((s, q) => [s[0] + q[0] / h.room.length, s[1] + q[1] / h.room.length], [0, 0]);
    assert.ok(reach(mid[0], mid[1], 24), `he can swim into the ${h.id}`);
    assert.ok(P.houseAt(mid[0], mid[1])?.id === h.id);
    // Its walls keep him out everywhere else, and it stands on level ground.
    assert.ok(W.isSolid(h.outline[0][0] + 6, h.ground - 30) || h.ways.length > 1, h.id);
    for (const x of [h.box[0], h.box[2]]) assert.ok(Math.abs(W.groundY(x) - h.ground) < 12, `the ${h.id} stands level`);
  }
  // Air under the cottage roof, and he can get his head into it.
  assert.ok(W.airPockets().includes(P.LOFT_AIR));
  assert.ok(reach(P.LOFT_AIR.shape.x, P.LOFT_AIR.waterY, 20) && P.houseAt(P.LOFT_AIR.shape.x, P.LOFT_AIR.waterY)?.id === 'cottage');
  W.ice.away = false;
  assert.ok(!W.airPockets().includes(P.LOFT_AIR), 'at home there is no loft');
  W.ice.away = true;
  // What friends build and leave stands in the open.
  for (const id of ['lanes', 'green']) {
    const { x } = H.HOME_SITES[id];
    for (const dx of [-120, 0, 120]) assert.ok(!P.HOUSES.some((h) => x + dx > h.box[0] && x + dx < h.box[2]) && Math.abs(W.groundY(x + dx) - W.groundY(x)) < 26, `${id}: room for a home`);
  }
  for (const h of P.HOMES) assert.ok(!W.isSolid(h.gift, W.groundY(h.gift) - 20) && reach(h.gift, W.groundY(h.gift) - 20, 60), `${h.house}: he can reach what they left`);
  assert.ok(P.HOMES.every((h, i) => P.HOMES.findIndex((q) => q.house === h.house) === i));

  // ---- The game ----
  const look = { colour: 1, pattern: 0, gen: 2 };
  let id = 1;
  const friend = (save) => S.goHome(save, { id: id++, species: 'ray', stage: 'grown' }, `N${id}`, look, false);
  const see = (save) => { for (const s of S.AWAY.village) S.swimIn(save, (s.see[0] + s.see[1]) / 2); };
  const save = { stored: { scrap: 40, copper: 40, quartz: 40, fibre: 9, resin: 40, brass: 40 }, bag: {}, tips: ['linnea:village'], playSeconds: 1000, trip: { at: 'village', village: true } };
  assert.equal(V.hiding(save), null, 'nobody plays in an empty lane');
  assert.equal(T.tripHint(save), 'village-friend');
  assert.deepEqual(V.giftsLeft(save), []);
  friend(save);
  assert.equal(T.tripHint(save), 'village-see');
  assert.equal(V.hiding(save), null, 'not before he has seen the light');
  see(save);
  assert.equal(T.tripHint(save), 'village-find', 'P47: the bell is what the ship needs from here');
  const shown = [];
  for (let i = 0; i < V.GAME; i++) {
    const at = V.hiding(save);
    shown.push(at.id);
    // P53: the line says where only once he has looked for a while: first the house, then the very spot.
    const clues = [];
    for (const [t, know] of [[0, 'lanes'], [V.NAME_AFTER, 'where'], [V.SHOW_AFTER - V.NAME_AFTER, 'spot']]) {
      V.lookFor(save, t);
      assert.equal(V.clue(save), know);
      clues.push(goals.goalFor(save, 'village-more'));
    }
    assert.ok(clues[0].x === clues[1].x && P.HIDES.every((h) => h.x !== clues[0].x && Math.abs(h.x - clues[0].x) < clues[0].reach), 'no arrow inside the village');
    assert.ok(!clues[0].near.includes(at.where) && clues[1].near.includes(at.where));
    assert.equal(clues[2].x, at.x);
    assert.equal(T.fitTrip(JSON.parse(JSON.stringify(save.trip)), true).look, V.SHOW_AFTER, 'and a save keeps it');
    assert.equal(V.foundIt(save, 0.5), i === V.GAME - 1, 'the clapper comes with the last find');
  }
  assert.equal(save.trip.look, undefined);
  V.lookFor(save, 60);
  assert.equal(save.trip.look, undefined, 'after the first game nobody is timed');
  assert.deepEqual(shown, [...P.FIRST_GAME]);
  assert.ok(shown.map((s) => P.HIDES.find((h) => h.id === s).x).every((x, i, a) => !i || x < a[i - 1]), 'the first game leads down through the village');
  assert.ok(V.hasClapper(save) && V.hiding(save) === null, 'it waits to hear the bell');
  assert.equal(goals.goalFor(save, 'village-more').x, P.BELL.x);
  assert.ok(!keep.KEEPSAKES.find((k) => k.id === 'mini_octopus').earned(save));
  assert.ok(V.ringBell(save) && !V.ringBell(save));
  assert.ok(keep.KEEPSAKES.find((k) => k.id === 'mini_octopus').earned(save));
  // After that it hides for fun, somewhere else each time, once it has caught its breath.
  assert.equal(V.hiding(save), null);
  for (let i = 0; i < 40; i++) {
    save.playSeconds += V.REST;
    const at = V.hiding(save);
    assert.ok(at);
    assert.equal(V.foundIt(save, i / 40), false);
    assert.equal(V.hiding(save), null);
    save.playSeconds += V.REST;
    assert.notEqual(V.hiding(save).id, at.id);
  }
  assert.equal(T.scarcest(save), 'fibre', 'it keeps what the base is short of');

  // Somebody moves in with each friend, and leaves things by the wall.
  assert.deepEqual(V.lived(save), [true, false, false, false, false]);
  save.playSeconds = V.GIFT_SECONDS * 50 + 1;
  assert.deepEqual(V.giftsLeft(save), [0]);
  assert.ok(V.takeGift(save, 0) && !V.takeGift(save, 0) && !V.takeGift(save, 1));
  save.playSeconds += V.GIFT_SECONDS;
  assert.deepEqual(V.giftsLeft(save), [0]);
  assert.ok(!V.ringsItself(save));
  while (!T.placeWhole(save, 'village')) { friend(save); see(save); }
  assert.deepEqual(V.lived(save), [true, true, true, true, true]);
  assert.ok(V.ringsItself(save));
  save.ending = true;
  assert.equal(goals.goalFor(save, T.tripHint(save)), null, 'nothing left to ask once the story is told');
  delete save.ending;
  save.trip.rang = true;
  assert.ok(!V.ringsItself(save));
  assert.equal(S.seaSteps(save), 0, 'nothing here counts at home');

  // ---- Saves ----
  const again = T.fitTrip(JSON.parse(JSON.stringify(save.trip)), true);
  assert.deepEqual(again, save.trip);
  assert.ok(T.headHome(save));
  assert.deepEqual(Object.keys(save.trip).sort(), ['bell', 'rang', 'tag', 'village']);
  assert.deepEqual(V.giftsLeft(save), []);
  assert.equal(V.hiding(save), null);
  for (const odd of [{ at: 'village', tag: -2, bell: true, rang: true, hid: 'x', gifts: [1] }, { at: 'moon', tag: 1.5 }]) {
    const t = T.fitTrip(odd, true);
    assert.ok(!t?.tag && !t?.bell && !t?.rang && !t?.hid && !t?.gifts);
  }
  assert.deepEqual(T.fitTrip({ been: true, river: true, sung: true }, true), { been: true, river: true, sung: true });
  for (const hint of ['arrive', 'friend', 'see', 'more', 'whole']) assert.ok(linnea.LINNEA_SPOTS.village && goals.goalFor !== undefined, hint);
  console.log('Village checks pass: every house can be entered, every hiding place reached, and the bell rung.');
} finally {
  await server.close();
}
