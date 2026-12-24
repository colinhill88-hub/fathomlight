// P41: who speaks, and when. One story at a time, replies at once, and nothing lost.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'silent' });
try {
  const { NoticeDesk, STORY_WAIT, PLACE_WAIT, LATELY, lifeOf } = await server.ssrLoadModule('/src/ui/notices.ts');
  const heard = [];
  const make = () => new NoticeDesk((k) => heard.push(k));
  const run = (d, s, covered = false, quiet = false) => {
    for (let t = 0; t < s - 1e-9; t += 0.1) d.tick(0.1, covered, quiet);
  };

  // Four places at once: one shows, the rest follow in order, and all of them can be read again.
  let d = make();
  for (const t of ['one', 'two', 'three', 'four']) d.say(t, 'big');
  const order = [];
  for (let i = 0; i < 300; i++) {
    d.tick(0.1, false, false);
    if (d.story && order.at(-1) !== d.story.text) order.push(d.story.text);
  }
  assert.deepEqual(order, ['one', 'two', 'three', 'four']);
  assert.deepEqual(d.lately, ['four', 'three', 'two', 'one']);
  assert.equal(d.speaking, false);

  // News waits behind a story, even one that comes later.
  d = make();
  d.say('news', 'news');
  d.say('place', 'big');
  d.tick(0.1, false, false);
  assert.equal(d.story.text, 'place');

  // A place just reached steps in front of a lesson, which comes back after it. The place before it is not mentioned again.
  d = make();
  d.say('A lesson about presses', 'big');
  run(d, 1);
  d.say('The kelp forest', 'place');
  d.tick(0, false, false);
  assert.equal(d.story.text, 'The kelp forest');
  d.say('The wreck shelf', 'place');
  d.tick(0, false, false);
  assert.equal(d.story.text, 'The wreck shelf');
  run(d, 6);
  assert.equal(d.story.text, 'A lesson about presses');
  assert.deepEqual(d.lately.slice(0, 2), ['The wreck shelf', 'The kelp forest']);
  // One that could not be said on arrival is let go sooner than a lesson.
  d = make();
  d.say('word '.repeat(60), 'place');
  d.stories.push({ ...d.stories[0], id: 99, text: 'late', base: 'late', waited: PLACE_WAIT });
  run(d, 1);
  assert.equal(d.lately[0], 'late');

  // After a long talk with Linnea he may be anywhere: the place line does not come back. After a short card it does.
  for (const [wait, back] of [[3, true], [PLACE_WAIT + 2, false]]) {
    d = make();
    d.say('The kelp forest', 'place');
    run(d, 0.5);
    run(d, wait, false, true);
    run(d, 1);
    assert.equal(d.story?.text === 'The kelp forest', back);
    assert.equal(d.lately.includes('The kelp forest'), !back);
  }

  // A reply never waits for a story.
  d = make();
  d.say('A long story about a place far away', 'big');
  d.say('Stored 12 items', 'done');
  d.tick(0, false, false);
  assert.equal(d.reply.text, 'Stored 12 items');
  assert.ok(d.story);

  // A warning takes the place of a reply at once, and is not pushed aside by a pickup before it can be read.
  d.say('30 seconds of air left. Turn back.', 'warn');
  d.tick(0, false, false);
  assert.equal(d.reply.kind, 'warn');
  d.say('+1 Quartz');
  run(d, 1);
  assert.equal(d.reply.kind, 'warn');
  run(d, 1.5);
  assert.equal(d.reply.text, '+1 Quartz');

  // Linnea speaks: a story just begun steps back and starts again; one nearly read is done.
  d = make();
  d.say('The kelp forest', 'big');
  run(d, 1);
  d.tick(0.1, false, true);
  assert.equal(d.story, null);
  assert.ok(d.speaking);
  run(d, 60, false, true);
  assert.ok(d.speaking, 'a story does not grow old while somebody else speaks');
  run(d, 1);
  assert.equal(d.story.text, 'The kelp forest');
  assert.ok(d.story.left > d.story.life - 1.2);
  run(d, 3);
  d.tick(0.1, false, true);
  assert.equal(d.speaking, false);
  assert.equal(d.lately[0], 'The kelp forest');

  // Behind a menu nothing runs out, but a warning gets through a card.
  d = make();
  d.say('Stored 3 items', 'done');
  d.tick(0, false, false);
  run(d, 30, true, true);
  assert.equal(d.reply.text, 'Stored 3 items');
  d.say('Crush depth!', 'warn');
  d.tick(0, true, true);
  assert.equal(d.reply.kind, 'warn');

  // A story that waited too long is not put up any more, but it is kept.
  d = make();
  for (let i = 0; i < 6; i++) d.say(`${i} ` + 'word '.repeat(50), 'big');
  let most = 0;
  for (let t = 0; t < 80; t += 0.1) {
    d.tick(0.1, false, false);
    if (d.story) most = Math.max(most, d.story.waited);
  }
  assert.ok(most <= STORY_WAIT + 0.2);
  assert.equal(d.speaking, false);
  assert.equal(d.lately.length, 6);

  // The same words count up, a group becomes one line, and the list stays short.
  d = make();
  d.say('+1 Scrap');
  d.say('+1 Scrap');
  d.tick(0, false, false);
  assert.equal(d.reply.text, '+1 Scrap ×2');
  const goal = (item) => d.say(`Goal reached: ${item}`, 'news', { group: 'goal', item, summary: (l) => `Goals reached: ${l.join(', ')}` });
  goal('A');
  goal('B');
  d.tick(0, false, false);
  assert.equal(d.story.text, 'Goals reached: A, B');
  for (let i = 0; i < 40; i++) d.keep(`line ${i}`);
  assert.equal(d.lately.length, LATELY);
  assert.equal(d.lately[0], 'line 39');

  // Taking down words that no longer apply works before and after they show.
  d = make();
  d.say('Kestrel site: press B', 'big');
  d.dismiss('Kestrel site: ');
  assert.equal(d.speaking, false);

  // News makes itself known quietly; the caller decides by kind.
  assert.ok(heard.includes('news') && heard.includes('warn'));
  assert.ok(lifeOf('+1 Scrap', 'item') >= 2 && lifeOf('word '.repeat(200), 'big') <= 14);

  // Nothing in the game may go round the desk and write into the notices itself.
  const main = readFileSync('src/main.ts', 'utf8');
  assert.ok(!/getElementById\('toasts'\)/.test(main));
  console.log('notices ok');
} finally {
  await server.close();
}
