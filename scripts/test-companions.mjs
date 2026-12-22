/** P28b: humming, dive companions and what a full tank does. Run from test-progression.mjs. */
import assert from 'node:assert/strict';

export async function runCompanionChecks(server) {
  const [hum, mates, state, { BaseLayout }, care, { CHOIR_NOTE_HZ }, terrain, { discoveryNotes }] = await Promise.all(
    ['/src/game/hum.ts', '/src/game/companions.ts', '/src/game/state.ts', '/src/game/base.ts', '/src/game/creatures.ts', '/src/game/songs.ts', '/src/world/terrain.ts', '/src/game/discovery.ts'].map((p) => server.ssrLoadModule(p)),
  );

  // Every pattern has a phrase of its own that fits one bar and never makes the Choir's chord.
  const phrases = new Set();
  for (const sp of care.SPECIES_ORDER) {
    for (const pattern of [0, 1, 2]) {
      const p = hum.humPhrase(sp, pattern);
      assert.ok(p.length >= 2);
      assert.ok(p.every((n, i) => n.step < hum.HUM_STEPS && (!i || n.step > p[i - 1].step)), `${sp} ${pattern} is in step order`);
      assert.ok(p.every((n) => n.freq > 90 && n.freq < 2000), `${sp} ${pattern} is in a comfortable range`);
      const fromC = p.map((n) => (((12 * Math.log2(n.freq / CHOIR_NOTE_HZ[0])) % 12) + 12) % 12);
      assert.ok(fromC.every((s) => s > 0.5 && s < 11.5), `${sp} ${pattern} never sounds the Choir's C, in any octave`);
      phrases.add(`${sp}:${p.map((n) => `${n.step}/${n.freq.toFixed(1)}`).join()}`);
    }
    assert.equal(hum.humPhrase(sp, 2).length, 4, 'The bred pattern is the richest');
  }
  assert.equal(phrases.size, care.SPECIES_ORDER.length * 3);

  // Who sings: one voice a pattern, grown, well and content; never more than four at once; everyone in turn.
  const layout = new BaseLayout([{ id: 1, kind: 'tank', gx: 0, gy: 0, rot: 0 }]);
  layout.powered.add(1);
  const save = state.freshSave(0, 0);
  save.tankData[1] = { water: 1, plant: 'coral' };
  const add = (sp, pattern, more = {}) => Object.assign(care.newCreature(save, sp, more.stage ?? 'grown', 1, { colour: 1, pattern, gen: 1 }), { fed: 1, comfort: 1, bond: 0 }, more);
  const a = add('glowfin', 0);
  const b = add('glowfin', 1);
  add('glowfin', 1);
  add('puffcap', 0, { stage: 'young' });
  add('ray', 0, { sickness: 0.4 });
  assert.deepEqual(hum.hummers(save.creatures, () => true).map((h) => h.id), [a.id, b.id]);
  assert.deepEqual(hum.hummers(save.creatures, (c) => c !== a).map((h) => h.id), [b.id]);
  assert.deepEqual(hum.humBar([], 0), []);
  const choir = Array.from({ length: 10 }, (_, id) => ({ id, species: 'crab', pattern: 0 }));
  const heard = new Set();
  for (let bar = 0; bar < 40; bar++) {
    const now = hum.humBar(choir, bar);
    assert.ok(now.length <= hum.HUM_VOICES && new Set(now.map((v) => v.id)).size === now.length);
    now.forEach((v) => heard.add(v.id));
  }
  assert.equal(heard.size, 10);

  // Trust, not only size, brings a creature out of the jar. Crawlers stay in; a glowfin leads.
  const jar = (c) => ({ species: c.species, stage: c.stage, keep: c });
  assert.equal(mates.diveCompanion({ jar: jar(a) }), null);
  assert.equal(mates.shyGlowfin({ jar: jar(a) }), true);
  a.bond = state.TRUSTED_BOND;
  assert.equal(mates.diveCompanion({ jar: jar(a) }), a);
  assert.equal(mates.shyGlowfin({ jar: jar(a) }), false);
  const horse = add('horse', 0, { bond: 1 });
  const crab = add('crab', 0, { bond: 1 });
  assert.equal(mates.diveCompanion({ jar: jar(horse) }), horse);
  assert.equal(mates.diveCompanion({ jar: jar(horse), jar2: jar(a) }), a);
  assert.equal(mates.diveCompanion({ jar: jar(crab) }), null);
  assert.equal(mates.diveCompanion({ jar: jar({ ...a, stage: 'young' }) }), null);
  assert.equal(mates.diveCompanion({ jar: { species: 'glowfin', stage: 'grown' } }), null, 'A wild one has no trust yet');
  assert.equal(mates.diveCompanion({ jar: null }), null);

  // The way back out of the lightless water is open water.
  assert.equal(terrain.isSolid(terrain.LIGHTLESS_EDGE.x, terrain.LIGHTLESS_EDGE.y), false);
  assert.ok(!discoveryNotes(save).some((n) => n.startsWith('Lightless')));
  save.tips.push('lightless');
  assert.ok(discoveryNotes(save).some((n) => n.startsWith('Lightless water')));
  save.tips.push('grottohum');
  assert.equal(discoveryNotes(save).filter((n) => n.startsWith('Lightless')).length, 1);

  // A full tank holds an egg back, says so once, harms nobody, and lays it as soon as there is room.
  {
    const s = state.freshSave(0, 0);
    s.tankData[1] = { water: 1, plant: 'coral' };
    const cap = care.tankCapacity(layout, 1, s);
    for (let i = 0; i < cap; i++) Object.assign(care.newCreature(s, 'glowfin', 'grown', 1, { colour: 1, pattern: i % 2, gen: 1 }), { fed: 1, comfort: 1, bond: 1 });
    assert.equal(care.tankFull(s, layout, 1), true);
    care.breedPairInTank(s, 1, s.creatures[0].id, s.creatures[1].id);
    s.tankData[1].breed = { glowfin: 0.9999 };
    const tick = () => {
      for (const c of s.creatures) Object.assign(c, { fed: 1, comfort: 1 });
      s.tankData[1].water = 1;
      return care.tickCare(s, layout, 1).map((e) => e.type);
    };
    assert.equal(tick().filter((t) => t === 'egg-held').length, 1);
    for (let i = 0; i < 5; i++) assert.ok(!tick().some((t) => t === 'egg-held' || t === 'laid'), 'Said once, and still held');
    assert.equal(s.creatures.length, cap);
    assert.equal(s.tankData[1].breed.glowfin, 1, 'The egg is kept');
    assert.equal(care.moveCreature(s, layout, s.creatures.at(-1).id, 'reserve'), null);
    assert.equal(care.tankFull(s, layout, 1), false);
    assert.ok(tick().includes('laid'));
    assert.equal(s.creatures.length, cap);
  }
}
