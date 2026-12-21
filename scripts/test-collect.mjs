/** Collect with several things in reach: one-off finds, then what the goal is short of, then the nearest. Run from test-progression.mjs. */
import assert from 'node:assert/strict';

export async function runCollectChecks(server) {
  const [{ Pickups }, state, { firstDiveCue, goalMaterials }, { COLLECT_REACH }] = await Promise.all(
    ['/src/world/pickups.ts', '/src/game/state.ts', '/src/game/firstdive.ts', '/src/game/reach.ts'].map((p) => server.ssrLoadModule(p)),
  );
  const p = new Pickups();
  const save = state.freshSave(0, 0);
  const at = (id) => p.items.find((i) => i.spot.id === id).spot;
  const step = (x, y, held = false, wants = [], n = 1) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push(...p.update(0.05, i * 0.05, x, y, save, held, 0, COLLECT_REACH, wants));
    return out;
  };

  // By the anchor: the copper is nearer, but the jar is what Collect takes.
  const jar = at('kit-jar');
  const copper = at('copper-2');
  const x = (jar.x + copper.x) / 2 - 4;
  const y = Math.min(jar.y, copper.y) - 10;
  assert.ok(Math.hypot(x - copper.x, y - copper.y) < Math.hypot(x - jar.x, y - jar.y));
  step(x, y);
  assert.equal(p.relic?.kind, 'jar');
  assert.equal(p.target, null, 'No copper while the jar is in reach');
  assert.equal(save.kit.jar, false, 'Being near it is not enough');
  assert.deepEqual(step(x, y, true), [{ type: 'kit', what: 'jar' }]);
  assert.equal(save.kit.jar, true);
  step(x, y, false, [], 10);
  assert.equal(p.target?.id, 'copper-2', 'Then the copper');

  // Two materials in reach: the goal's comes first, and the nearest one when the goal has no say.
  const all = p.materials();
  const pairs = all.flatMap((a) => all.filter((b) => b.kind !== a.kind && Math.hypot(a.x - b.x, a.y - b.y) < 150).map((b) => [a, b]));
  let tried = 0;
  for (const [a, b] of pairs) {
    const px = a.x + (b.x - a.x) * 0.45;
    const py = Math.min(a.y, b.y) - 10;
    step(px, py);
    if (p.target?.id !== a.id) continue;
    step(px, py, false, [b.kind]);
    if (p.target?.id !== b.id) continue; // rock between them, or out of reach
    tried++;
    step(px, py, false, [a.kind, b.kind]);
    assert.equal(p.target.id, a.id, 'Both wanted: the nearest');
  }
  assert.ok(tried > 0, `At least one overlapping pair was checked (of ${pairs.length})`);

  // What each goal is short of.
  assert.deepEqual(goalMaterials(null), []);
  save.bag.scrap = 2;
  assert.deepEqual(goalMaterials(firstDiveCue(save, 0)), ['copper', 'fibre'], 'The drone still needs copper and fibre');
  save.drone = 'active';
  const cue = firstDiveCue(save, 0);
  assert.deepEqual(goalMaterials(cue), cue.items.filter((i) => i.have < i.need).map((i) => i.id));
  assert.ok(goalMaterials(cue).length > 0);
}
