/** Linnea's tail: it grows with the sea and never shrinks, she says each thing once, and her gift comes once. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const [T, S] = await Promise.all(['tail', 'sea'].map((f) => server.ssrLoadModule(`/src/game/${f}.ts`)));
  const fresh = () => ({ tips: [], gear: [] });
  let id = 1;
  const home = (save, species) => S.goHome(save, { id: id++, species, stage: 'grown' }, 'N', { colour: 1, pattern: 0 }, false);
  const talk = (save, hello = false) => {
    const t = T.tailTalk(save, hello);
    if (t) save.tips.push(...t.tips);
    if (t?.gift) save.gear.push('flare');
    return t;
  };

  // Nothing at first; a bud plain to see after the first friend; more with every step, all of it at the end.
  const s = fresh();
  assert.equal(T.tailGrown(s), 0);
  assert.equal(T.tailStage(s), 'none');
  assert.deepEqual(talk(s, true).lines, [T.TAIL_HELLO]);
  assert.equal(talk(s), null, 'she tells it once');
  let last = 0;
  const stages = [];
  for (const sp of ['ray', 'ray', 'ray', 'glowfin', 'puffcap', 'glowfin', 'puffcap', 'crab', 'shrimp', 'crab', 'shrimp', 'crab', 'snail', 'eel', 'horse', 'snail', 'eel', 'ray', 'ray', 'ray', 'ray', 'ray']) {
    const steps = S.seaSteps(s);
    home(s, sp);
    const now = T.tailGrown(s);
    if (S.seaSteps(s) > steps) assert.ok(now > last, 'every step shows');
    else assert.equal(now, last);
    last = now;
    const t = talk(s);
    if (t) stages.push([T.tailStage(s), !!t.gift]);
    assert.ok(T.TAIL_NOTE[T.tailStage(s)]);
  }
  assert.equal(last, 1);
  assert.deepEqual(stages, [['bud', true], ['short', false], ['long', false], ['whole', false]], 'each stage once, the gift with the first');
  assert.equal(s.gear.length, 1);
  const one = fresh();
  home(one, 'ray');
  assert.ok(T.tailGrown(one) >= 0.15, 'the first bud can be seen');

  // A save from before the story: told first, then only the newest stage, and the gift still comes, once.
  const old = fresh();
  for (let i = 0; i < 5; i++) home(old, i < 3 ? 'ray' : 'glowfin');
  const t = talk(old);
  assert.equal(t.lines[0], T.TAIL_HELLO);
  assert.ok(t.lines.length <= 3 && t.gift);
  assert.equal(talk(old), null, 'what was skipped is not said later');
  // The first meeting is only the hello, and a launcher already owned is not given again.
  const late = fresh();
  late.gear.push('flare');
  home(late, 'ray');
  assert.equal(talk(late, true).lines.length, 1);
  const bud = talk(late);
  assert.ok(bud && !bud.gift);
  console.log('tail ok');
} finally {
  await server.close();
}
