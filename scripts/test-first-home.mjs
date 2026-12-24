/** P36a: the guided first release. Every step from the save alone, never a dead end, and how long it takes. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const [H, S, care, base, state, L, N, T] = await Promise.all(
    ['firsthome', 'sea', 'creatures', 'base', 'state', 'linnea', 'nextstep', 'tail'].map((f) => server.ssrLoadModule(`/src/game/${f}.ts`)),
  );
  const terrain = await server.ssrLoadModule('/src/world/terrain.ts');
  const { Pickups } = await server.ssrLoadModule('/src/world/pickups.ts');
  const fresh = () => state.freshSave(0, 0);
  const step = (s) => H.firstHome(s)?.step ?? null;
  const layout = new base.BaseLayout([]);
  const cue = (s, o = {}) => N.nextStepCue(s, layout, { x: 3000, y: 600, inside: false, grottoX: 6155, caveX: 8790, room: () => 99, ...o });

  // Where she waits: in open water, inside the stretch she speaks of, and clear of anything Collect would take first.
  for (const [at, m] of Object.entries(H.MEET)) {
    const spot = L.LINNEA_SPOTS[m.spot];
    assert.equal(spot.x, m.x);
    for (const dx of [-L.LINNEA_TALK_RANGE, 0, L.LINNEA_TALK_RANGE]) assert.equal(S.inOpenWater(m.x + dx)?.id ?? at, at, 'the change plays wherever they talk');
    const y = terrain.groundY(spot.x) - spot.lift;
    for (const k of state.MATERIAL_ORDER) for (const p of Pickups.spotsOf(k)) assert.ok(Math.hypot(p.x - spot.x, p.y - y) >= 190, `${k} beside ${m.spot}`);
  }

  // The whole way through, with a puffcap.
  const s = fresh();
  assert.equal(step(s), 'grey');
  assert.equal(cue(s), null, 'nothing before the first resident is settled');
  s.tips.push('care');
  const pip = care.newCreature(s, 'puffcap', 'young', 1);
  pip.name = 'Pip';
  assert.equal(step(s), 'grow');
  assert.match(cue(s).title, /Someone is out there/, 'first, meet her');
  assert.match(cue(s).text, /m east/);
  L.markLinneaMet(s, 'edge');
  assert.match(cue(s).title, /glowfin/, 'while Pip grows, the way to the light');
  pip.stage = 'grown';
  assert.equal(step(s), 'company', 'the tank is not left empty');
  assert.match(cue(s).title, /glowfin/);
  const glow = care.newCreature(s, 'glowfin', 'young', 1);
  assert.equal(step(s), 'ready');
  assert.match(cue(s).title, /^Take Pip to Linnea$/);
  assert.match(cue(s, { inside: true }).text, /^At the Sanctuary tank.*tap Pip/);
  assert.match(cue(s, { patient: false }).title, /glowfin/, 'asked long enough: the light takes the line back');
  assert.equal(L.linneaPlan(s).hint, 'first-ready', 'and she still hopes');
  s.creatures = [glow];
  s.jar = { species: 'puffcap', stage: 'grown', keep: pip, traits: pip.traits };
  assert.equal(step(s), 'open');
  assert.match(cue(s, { patient: false }).title, /^Take Pip to Linnea$/, 'with Pip in the jar the line always helps');
  assert.match(cue(s, { x: 5380 }).text, /Choose Release/);
  s.jar = null;
  S.goHome(s, pip, 'Pip', pip.traits, true);
  assert.equal(step(s), 'after');
  assert.equal(L.linneaPlan(s).spot, 'edge');
  assert.match(cue(s).title, /See Linnea/);
  s.tips.push('tail-told');
  const talk = T.tailTalk(s, false);
  assert.ok(talk.gift && talk.tips.includes('tail-bud'));
  s.tips.push(...talk.tips);
  s.gear.push('flare');
  assert.equal(step(s), null, 'told once');
  assert.equal(L.linneaPlan(s).spot, 'cliff', 'she goes on to the cave');
  assert.match(cue(s).title, /glowfin/, 'and her gift does not end the guide');

  // A ray's home is the meadow, so she waits there. A puffcap's water is nearer and comes first.
  const r = fresh();
  r.tips.push('care', 'linnea:edge');
  const ray = care.newCreature(r, 'ray', 'grown', 1);
  care.newCreature(r, 'glowfin', 'young', 1);
  assert.deepEqual([H.firstHome(r).at, L.linneaPlan(r).spot], ['meadow', 'cliff']);
  care.newCreature(r, 'puffcap', 'grown', 1);
  assert.equal(H.firstHome(r).at, 'drop');
  assert.ok(ray);

  // The glowfin that has not taught him yet is never asked for.
  const g = fresh();
  care.newCreature(g, 'glowfin', 'grown', 1);
  care.newCreature(g, 'glowfin', 'grown', 1);
  assert.equal(step(g), 'grey');
  g.blueprints.push('light');
  assert.equal(step(g), 'ready');

  // Older saves, and anyone who swam on, are past it.
  for (const tip of ['darkcave', 'forest', 'tail-bud']) {
    const o = fresh();
    o.tips.push(tip);
    assert.equal(step(o), null, tip);
  }

  // Short lines, nothing sad.
  for (const st of ['grey', 'grow', 'company', 'ready', 'open', 'after']) {
    const lines = H.homeWords({ step: st, at: 'drop', who: { id: 1, name: 'Marigold', species: 'puffcap' } });
    assert.ok(lines.length >= 1 && lines.length <= 2);
    for (const line of lines) {
      assert.ok(line.length <= 125, line);
      assert.doesNotMatch(line, /sad|hurt|sorry|must|have to/i, line);
    }
  }

  // Time: with its own plant, a meal and a few treats the first young one is grown within nine minutes.
  for (const species of ['puffcap', 'ray']) {
    const t = fresh();
    const tank = new base.BaseLayout([{ id: 1, kind: 'gtank', gx: 0, gy: 0, rot: 0, progress: 1 }]);
    tank.powered.add(1);
    t.tips.push('care', 'first-meal-pending');
    const c = care.newCreature(t, species, 'young', 1);
    care.tankDataFor(t, 1).plant = care.SPECIES[species].plant;
    care.handFeed(t, c);
    let secs = 0;
    while (c.stage === 'young' && secs < 1800) {
      care.tickCare(t, tank, 1);
      t.playSeconds += 1;
      if (++secs % 200 === 0) care.handFeed(t, c);
    }
    assert.ok(secs <= 540, `${species} took ${secs} s`);
  }
  console.log('first home: ok');
} finally {
  await server.close();
}
