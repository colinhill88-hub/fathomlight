/** P51: a goal line to trust. One goal indoors and out, the Hull Keeper on the way, which way Linnea is, and room signs left clear. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const [state, goals, linnea, care, firstdive, home, combat, terrain, spot] = await Promise.all(
    ['game/state', 'game/storygoal', 'game/linnea', 'game/creatures', 'game/firstdive', 'game/firsthome', 'game/combat', 'world/terrain', 'ui/cuespot'].map((f) => server.ssrLoadModule(`/src/${f}.ts`)),
  );
  const view = { x: 3000, y: 600, inside: false, baseX: 1000, petrelX: 1380, full: true };
  const cue = (s, o = {}) => goals.storyCue(s, { ...view, ...o });
  /** The goal's name, whichever way the line is folded. */
  const name = (c) => c?.title ?? c?.text.split(' · ')[0];

  /** A diver ready for the Fulmar: PS-2 on, the cleft open, KS-1 begun. */
  const deep = (gear = []) => {
    const s = state.freshSave(0, 0);
    s.gear.push('light', 'cutter', 'boots', 'tow', 'psuit', 'psuit2', ...gear);
    s.tips.push('darkcave', 'care');
    s.mapSeen = '1'.repeat(140);
    s.brackets.fill(true);
    s.vane = s.cleftOpen = true;
    s.corvina.hatch = true;
    s.corvina.breakers.fill(true);
    s.sub = { stage: 'frame', works: { done: 0, parts: 0 }, docked: true, dock: 1 };
    return s;
  };

  // ---- One goal, indoors and out, however hungry the creatures are ----
  {
    const stages = {
      keel: (s) => (s.sub = null),
      chimney: (s) => (s.cleftOpen = false),
      hatch: () => {},
      keeper: (s) => s.gear.push('rivet'),
      spools: (s) => { s.fulmar.open = true; s.fulmar.breakers.fill(true); },
      ks1: (s) => { s.signals.found = s.signals.decoded = ['sig1', 'sig2', 'sig3', 'sig4']; s.blueprints.push('resonator'); },
      door: (s) => { s.signals.found = s.signals.decoded = ['sig1', 'sig2', 'sig3', 'sig4']; s.gear.push('resonator'); s.sub = { ...s.sub, stage: 'built', plating: true, works: { done: 3, parts: 0 }, hull: 1 }; s.boomOpen = true; },
      works: (s) => (s.sanctum.contact = true),
      ice: (s) => { s.sanctum.contact = true; s.trip = { at: 'ice' }; },
    };
    for (const [stage, set] of Object.entries(stages)) {
      const s = deep();
      set(s);
      const c = care.newCreature(s, 'puffcap', 'grown', 1);
      if (!s.creatures.includes(c)) s.creatures.push(c);
      c.fed = 0.05;
      assert.ok(care.isSleepy(s, c), 'someone is asleep');
      const names = [false, true].flatMap((inside) => [true, false].map((full) => name(cue(s, { inside, full }))));
      assert.equal(new Set(names).size, 1, `${stage}: one goal, not ${[...new Set(names)].join(' / ')}`);
      assert.doesNotMatch(names[0], /Wake your/);
    }
    // Past the stone door the folded line keeps its name too.
    const s = deep(['resonator']);
    s.signals.found = s.signals.decoded = ['sig1', 'sig2', 'sig3', 'sig4'];
    s.sub = { ...s.sub, stage: 'built', plating: true, works: { done: 3, parts: 0 }, hull: 1 };
    s.boomOpen = s.sanctum.door = true;
    s.sanctum.locks = [false, false];
    for (const full of [true, false]) assert.equal(cue(s, { sanctum: true, x: 32360, full }).title, 'Meet the Choir');
  }

  // ---- The Hull Keeper: once the net can open its door, before the Fulmar's machines, and never in the way ----
  {
    const hint = (s) => linnea.linneaPlan(s).hint;
    assert.equal(hint(deep()), 'fulmar-hatch', 'no net, no way in: not asked for');
    const s = deep(['rivet']);
    assert.equal(hint(s), 'corvina-keeper');
    assert.equal(cue(s).title, 'Quiet the Hull Keeper');
    assert.equal(cue(s).dir, 1, 'east, to the wreck');
    assert.match(cue(s, { x: terrain.CV_HATCH.x }).text, /deck hatch.*hold/);
    assert.match(goals.wreckCue(s, 'corvina').text, /west end of the lower hold/, 'and aboard, which way');
    assert.equal(goals.wreckCue(s, 'fulmar').title, 'Wake the Fulmar', 'already aboard the Fulmar, she comes first');
    s.corvina.door = true;
    assert.equal(goals.goalFor(s, 'corvina-keeper').x, terrain.CORVINA.doorX, 'the open lower door is the short way');
    const skipped = structuredClone(s);
    skipped.fulmar.open = true;
    skipped.fulmar.breakers[0] = true;
    assert.equal(hint(skipped), 'fulmar-power', 'he went on without it, and so does the line');
    s.corvina.engine = { taken: [combat.KEEPER_BEATEN] };
    assert.equal(hint(s), 'fulmar-hatch', 'asleep: on to the Fulmar');
  }

  // ---- Which way Linnea is ----
  {
    for (const at of ['ice', 'river', 'village']) {
      const s = deep();
      s.sanctum.contact = true;
      s.trip = { at };
      terrain.setWest(at);
      const her = linnea.LINNEA_SPOTS[at];
      const y = terrain.groundY(her.x) - her.lift;
      const near = (dx, dy, o = {}) => cue(s, { x: her.x + dx, y: y + dy, ...o });
      assert.match(near(-700, 0).text, /^Linnea · 10 m east$/, `${at}: from far off`);
      assert.match(near(0, -400).text, /^Linnea is 5 m below you\./, 'over her');
      assert.match(near(0, 300).text, /^Linnea is 4 m above you\./, 'under her');
      assert.match(near(-300, 250).text, /^Linnea is 5 m east, above you\./);
      assert.equal(near(-300, 250).dir, 1);
      assert.match(near(300, 0, { full: false, speaking: true }).text, /^See where it has brought you · 4 m west$/, 'and while a notice speaks');
      assert.match(near(40, 40).text, /^Linnea is beside you\./);
      for (const c of [near(0, 300), near(40, 40), near(-700, 0)]) assert.doesNotMatch(c.text, /is here|NaN/);
    }
    assert.ok(firstdive.BESIDE < linnea.LINNEA_TALK_RANGE, 'beside her he can talk');
    // The same near the reef, where she floats high over the drop-off.
    const s = state.freshSave(0, 0);
    s.tips.push('care');
    const { x, lift } = home.MEET.drop;
    const y = terrain.groundY(x) - lift;
    const go = (dy) => home.firstHomeCue(s, { x, y: y + dy, inside: false });
    assert.match(go(350).text, /^She is 5 m above you\. Swim up/);
    assert.match(go(0).text, /^Swim up/);
    for (const m of Object.values(home.MEET)) assert.equal(m.lift, linnea.LINNEA_SPOTS[m.spot].lift);
  }

  // ---- The banner keeps off the room signs ----
  {
    const { clearSpot, touches } = spot;
    const box = (x0, y0, w, h) => ({ x0, y0, x1: x0 + w, y1: y0 + h });
    const at = (b, s) => box(b.x0 + s.dx, b.y0 + s.dy, b.x1 - b.x0, b.y1 - b.y0);
    // As they stood on screen in the dome (desktop, then a phone).
    const screens = [
      { home: box(449, 84, 382, 48), area: box(8, 8, 1264, 294), keep: [box(828, 105, 113, 17), box(553, 168, 174, 18), box(333, 23, 74, 21), box(10, 8, 108, 108), box(126, 12, 184, 26), box(526, 12, 228, 61), box(1164, 12, 104, 48)] },
      { home: box(418, 56, 246, 54), area: box(8, 8, 828, 156), keep: [box(524, 57, 61, 9), box(375, 91, 94, 10), box(256, 12, 40, 12), box(8, 6, 84, 84), box(98, 10, 172, 26), box(418, 12, 246, 42), box(751, 6, 85, 40)] },
    ];
    for (const { home: b, area, keep } of screens) {
      assert.ok(keep.some((k) => touches(b, k)), 'it was over a sign');
      const s = clearSpot(b, keep, area);
      assert.ok(!keep.some((k) => touches(at(b, s), k)), 'now it is over none');
      assert.ok(Math.hypot(s.dx, s.dy) < 130, 'and has not gone far');
      assert.deepEqual(clearSpot(b, keep, area, s), s, 'it stays put once clear');
    }
    assert.deepEqual(clearSpot(box(100, 100, 50, 20), [], box(0, 0, 400, 300)), { dx: 0, dy: 0 });
    assert.deepEqual(clearSpot(box(100, 100, 50, 20), [box(0, 0, 400, 300)], box(0, 0, 400, 300)), { dx: 0, dy: 0 }, 'no room anywhere: it stays home');
  }
  console.log('goal line: one goal, the Hull Keeper, Linnea, room signs ok');
} finally {
  await server.close();
}
