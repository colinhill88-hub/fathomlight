import type { SaveData } from './state';
import { currentDelivery, keyHint, keyNote, neededFind, neededKey, stageForeshadow, stageOf } from './petrel';
import { nextFragment, vocabulary } from './signals';
import { KS1_SAILS, KS1_STAGES, ks1Done } from './sub';
import { firstHome, homeWords, MEET } from './firsthome';
import { SEA_STEPS, seaSteps } from './sea';
import { eyeOpen, shedSeen } from './hill';
import { isAway, tripHint, wantsFor, type TripHint } from './trip';
import type { TreasureId } from './treasures';
import { combatOn, engineDoorOpen, keeperBeaten } from './combat';
import { WORLD_X0 } from '../world/terrain';

/**
 * Phase 18: Linnea, the axolotl guide (Colin's daughter's idea and name).
 *
 * She waits at one place at a time and moves on as the story moves. When
 * Kestrel swims up to her and talks, she says one or two short, gentle lines
 * that hint at what to look for next, never orders. Which place and which
 * lines come only from the save, so this file has no graphics and is tested
 * in Node (scripts/test-progression.mjs).
 *
 * The route and its gates are in docs/phase-12-progression-audit.md.
 */

export type LinneaSpotId = 'edge' | 'cliff' | 'forest' | 'caves' | 'shelf' | 'corvina' | 'rim' | 'fulmar' | 'sanctum' | 'home' | 'ice' | 'river' | 'village';

export interface LinneaSpot {
  id: LinneaSpotId;
  /** Where she floats: x, and how far above the seabed there. */
  x: number;
  lift: number;
  /** Which way she looks while nobody is near (1 right, -1 left): towards where Kestrel comes from. */
  face: 1 | -1;
  /** For the docs and checks: where this is, in words. */
  where: string;
}

/**
 * Each spot is in open water and at least 190 units from any material or
 * find, so Talk is never hidden behind a Collect for something else (pickups
 * claim Collect within 72 units; she talks within 150).
 */
export const LINNEA_SPOTS: Record<LinneaSpotId, LinneaSpot> = {
  edge: { id: 'edge', x: 5400, lift: 440, face: -1, where: 'the drop-off, where the reef ends and the faded water begins' },
  cliff: { id: 'cliff', x: 8330, lift: 110, face: -1, where: 'Sunlit Shallows, outside the dark cave in the east cliff' },
  forest: { id: 'forest', x: 10130, lift: 210, face: -1, where: 'Kelp Forest, where the cliff cave comes out' },
  caves: { id: 'caves', x: 14560, lift: 110, face: -1, where: 'Kelp Forest, outside the mouth of the kelp caves' },
  shelf: { id: 'shelf', x: 19150, lift: 52, face: -1, where: 'the rock plateau above the race, at the edge of the Wreck Shelf' },
  corvina: { id: 'corvina', x: 25230, lift: 64, face: -1, where: 'Wreck Shelf, outside the Corvina' },
  rim: { id: 'rim', x: 26920, lift: 58, face: -1, where: 'the trench rim, where the Wreck Shelf ends' },
  fulmar: { id: 'fulmar', x: 30990, lift: 170, face: -1, where: 'the trench floor, outside the Fulmar deep station' },
  sanctum: { id: 'sanctum', x: 32215, lift: 215, face: -1, where: 'the trench floor, by the round stone door' },
  home: { id: 'home', x: 1820, lift: 265, face: -1, where: 'Sunlit Shallows, just east of the Kestrel base, after first contact' },
  ice: { id: 'ice', x: -6760, lift: 520, face: 1, where: 'under the ice, past the passage at the giant\'s tail, while the base is away' },
  river: { id: 'river', x: -6330, lift: 290, face: 1, where: 'in the channel at the river mouth, which never runs dry, while the base is away' },
  village: { id: 'village', x: -6130, lift: 330, face: 1, where: 'above the top of the lane in the drowned village, while the base is away' },
};
/** P40, P42: what she says while the base is away. She came along on the giant's back. */
const TRIP_LINES: Record<TripHint, string[]> = {
  'ice-arrive': ['We came such a long way! I held on to its shell the whole time.', 'It\'s so quiet under here. There\'s nobody home.', 'You can\'t come up just anywhere. Look for the round holes, that\'s where the air is.'],
  'ice-friend': ['If you let a friend go while we\'re here, I think it would stay. It would be the first one!', 'It\'s cold, but it\'s a nice cold. Like when you put your face near the window.'],
  'ice-see': ['Somebody\'s moved in! Did you see? Go and look!'],
  'ice-find': ['There was something IN the ice, where the seals made the new hole! Did you see?', 'It isn\'t a stone from here. I think it fell out of the sky, ages and ages ago.'],
  'ice-home': ['You\'ve got the star! It\'s so heavy. I tried to push it and I went backwards.', 'We can go home whenever you like. It knows the way. Just ask it.'],
  'ice-more': ['The seals bite the ice to keep the holes open. They\'re so clever.', 'If there were more friends here, there\'d be more seals. And more holes. And you could go further.'],
  'ice-whole': ['Listen... that\'s the whales. They talk all day long.', 'We can go home whenever you like. It knows the way. Just ask it.'],
  'river-arrive': ['It\'s so warm here! I think a river comes out somewhere over that way.', 'Watch the water. It goes away! And then it comes back. I counted.', 'When it\'s gone you can walk on the mud. I tried. I\'m better at swimming.'],
  'river-friend': ['If you let a friend go while we\'re here, I think it would stay. It would be the first one!', 'There\'s a big bank with oysters on it. You can only get over it when the water\'s high.', 'Sometimes somebody small gets left behind when the water goes. I can\'t walk over there. You can!'],
  'river-see': ['Somebody\'s moved in! Did you see? Go and look!'],
  'river-find': ['There are baby trees in the mud, on the other side of the big bank. They drink salt water! Imagine!', 'You can only get over the bank when the water\'s high. I don\'t think the trees mind waiting.'],
  'river-home': ['You found a baby tree! Keep its feet wet. I would want that.', 'We can go home whenever you like. It knows the way. Just ask it.'],
  'river-more': ['The mud is full of things when there\'s somebody living in it. You have to wait until it\'s dry.', 'Sometimes somebody small gets left behind when the water goes. I can\'t walk over there. You can!', 'I heard splashing on the other side of the big bank once.', 'I like the bit when the water comes back. It tickles.'],
  'river-whole': ['The manatees said hello. It took them ages. They do everything slowly.', 'We can go home whenever you like. It knows the way. Just ask it.'],
  'village-arrive': ['People used to live here! With chairs and everything.', 'You can swim right into the houses. Nobody minds. I knocked.', 'I think somebody\'s still here, though. I saw an eye.'],
  'village-friend': ['If you let a friend go while we\'re here, I think it would stay. It would be the first one!', 'It\'s a nice village. It just needs somebody in it.'],
  'village-see': ['Somebody\'s moved in! There\'s a light on! Go and look!'],
  'village-find': ['If the octopus waves at you, that means it wants you to find it.', 'It took something out of the bell, so that it wouldn\'t get lost. I think it only wants somebody to ask.', 'I looked in the cottage roof and there was AIR in there. Old air. It smelled like toast.'],
  'village-home': ['I heard the bell! I felt it in my toes.', 'We can go home whenever you like. It knows the way. Just ask it.'],
  'village-more': ['There are cats here. Sort of. They\'re sharks. But they sleep on the step.', 'If the octopus waves at you, that means it wants you to find it.', 'I looked in the cottage roof and there was AIR in there. Old air. It smelled like toast.'],
  'village-whole': ['All the windows are lit! It looks like somebody\'s birthday.', 'We can go home whenever you like. It knows the way. Just ask it.'],
};

/** The order she moves through them (each one only while it is the current stage). */
export const LINNEA_ORDER: LinneaSpotId[] = ['edge', 'cliff', 'forest', 'caves', 'shelf', 'corvina', 'rim', 'fulmar', 'sanctum', 'home'];

/** P47: what the ship is waiting for, before anybody knows where it is, and once the sleeper is awake. */
const FIND_LINES: Record<TreasureId, { need: string; trip: string }> = {
  star: { need: 'Her nose needs iron that has fallen out of the sky once already. I looked everywhere. There isn\'t any here.', trip: 'I bet things that fall out of the sky get stuck in the ice! It could take us there. I can hold on.' },
  seed: { need: 'Her garden needs a plant that likes salt water. Nothing here has proper leaves.', trip: 'There are trees that stand in the sea, where a river comes out. I\'ve never seen one. Can we go?' },
  bell: { need: 'The Choir wants one deep note to steer by. I tried. Mine isn\'t deep enough.', trip: 'I know who has a deep note. A bell! There\'s a whole village under the water somewhere. We could go and ask.' },
};

export interface LinneaPlan {
  spot: LinneaSpotId;
  /** A short id for this hint (tests, and to tell a new hint from one already heard). */
  hint: string;
  /** One or two short lines. */
  lines: string[];
}

const MAP_COL = 250;
/** Has Kestrel been near x? (The zone map's record: one character per 250 units.) */
function seen(save: SaveData, x: number): boolean {
  return (save.mapSeen ?? '')[Math.floor((x - WORLD_X0) / MAP_COL)] === '1';
}
const has = (save: SaveData, g: string) => (save.gear as string[]).includes(g);
const bp = (save: SaveData, b: string) => (save.blueprints as string[]).includes(b);
const found = (save: SaveData, f: string) => (save.finds as string[]).includes(f);
const researching = (save: SaveData, what: string) => Object.values(save.jobs ?? {}).some((j) => j.id === `research:${what}` || j.id === `build:${what}`);

/** The Kelp caves' mouth and the Corvina: once Kestrel has been near, Linnea moves on to them. */
const CAVES_X = 14975;
const CORVINA_X = 25900;

/**
 * P51: with the net in hand the Corvina's welded engine room opens, and she lies on the way to the Fulmar. Asked for before
 * the Fulmar's machines, where the wide net helps. It never holds him up: at her first breaker the line goes on without it.
 */
const keeperWaits = (save: SaveData): boolean => engineDoorOpen(save, combatOn()) && !keeperBeaten(save.corvina.engine) && !save.fulmar.breakers.some(Boolean);

/** Where Linnea is now, and what she would say. */
export function linneaPlan(save: SaveData): LinneaPlan {
  // P40: she came along.
  if (isAway(save)) {
    const hint = tripHint(save);
    // An older save can be out here before it has met the Choir: the song is still waiting at home.
    const song = !save.sanctum?.contact && !save.ending && /-(home|whole)$/.test(hint) ? ['And somebody is still singing at home, right down at the bottom. We never found out who.'] : [];
    return { spot: save.trip!.at!, hint, lines: [...TRIP_LINES[hint], ...song] };
  }
  // The story is told: she is at home, whatever an older save skipped on the way.
  if (save.ending) return homePlan(save);
  const light = has(save, 'light');
  // 0. The first friend to go home (P36a), until the dark cave or her bud.
  const first = firstHome(save);
  if (first) return { spot: MEET[first.at]!.spot, hint: `first-${first.step}`, lines: homeWords(first) };
  // 1. The first gear gate: the dark cave in the east cliff needs the dive light.
  if (!light) {
    if (bp(save, 'light') || researching(save, 'light'))
      return { spot: 'cliff', hint: 'cliff-build', lines: ['The glowfin showed you its light, didn\'t it? I can tell.', 'Once a Workshop builds it, the dark in there won\'t be so dark.'] };
    if ([...save.creatures, ...(save.reserve ?? [])].some((c) => c.species === 'glowfin'))
      return { spot: 'cliff', hint: 'cliff-trust', lines: ['Your glowfin is shy. Feed it from your hand until it trusts you.', 'Then it might show you how it glows.'] };
    return { spot: 'cliff', hint: 'cliff-glowfin', lines: ['It\'s so dark in that cave... but the little glowfins in the grotto carry their own light.', 'Maybe one would like to come home with you.'] };
  }
  const tow = has(save, 'tow');
  // 2. Just through the cliff: the Kelp Forest, until Kestrel has seen the caves' mouth.
  if (!tow && !seen(save, CAVES_X)) {
    if (ks1Done(save) >= KS1_SAILS && !save.boomOpen)
      return { spot: 'forest', hint: 'forest-boom', lines: ['Your little sub is too big for the cave, isn\'t it?', 'The old boom up on the clifftop has a winch on this side...'] };
    return { spot: 'forest', hint: 'forest-east', lines: ['Welcome to the kelp! Listen... something echoes in the rock wall, far to the east.'] };
  }
  // The cutter opens wrecks. The maintenance locker holds the boots.
  if (!tow) {
    const lit = save.brackets.filter(Boolean).length;
    const cutter = has(save, 'cutter');
    if (!cutter && !found(save, 'cache') && !bp(save, 'cutter')) {
      if (lit < save.brackets.length)
        return { spot: 'caves', hint: 'caves-moss', lines: ['Deep inside, the water is darker than dark.', 'The glowing moss on the shady rocks out here... I wonder if it would help, set in those old brackets?'] };
      return { spot: 'caves', hint: 'caves-cache', lines: ['You lit the black water! It\'s so pretty now.', 'Someone left something at the far end, I\'m sure of it.'] };
    }
    if (!cutter)
      return { spot: 'caves', hint: 'caves-cutter', lines: ['That old cache had plans for something hot and bright.', save.tips.includes('lightless') && !save.tips.includes('grottohum') ? 'And that water that eats every lamp? I bet it can\'t eat a glowfin\'s light.' : 'A Workshop could make it real.'] };
    if (!save.vane && !has(save, 'boots')) {
      if (bp(save, 'boots')) return { spot: 'shelf', hint: 'boots-repair', lines: ['The soles are still magnetic!', 'A Workshop can restore them. Bring plating, copper and resin.'] };
      return { spot: 'shelf', hint: 'boots-locker', lines: ['The maintenance crew walked down into that current.', 'Their boot locker is just east of me, before the drop.'] };
    }
  }
  const psuit = has(save, 'psuit');
  // 4. The plateau above the race, until Kestrel has reached the Corvina.
  if (!psuit && !seen(save, CORVINA_X)) {
    if (!save.vane) return { spot: 'shelf', hint: 'shelf-vane', lines: ['Fill your air tank. Clamp the boots here and walk east.', 'Wind the winch across the Race to open a calm route overhead.'] };
    if (!tow) return towPlan(save);
    return { spot: 'shelf', hint: 'shelf-race', lines: ['The upper water is calm now.', 'Follow the wrecks east to the Corvina.'] };
  }
  // 5. Outside the Corvina (the Wreck Shelf's major site), until the PS-1 suit is built.
  if (!psuit) {
    // He swam ahead and has seen her: her hatch still waits for the grapple.
    if (!save.corvina.hatch && !tow) return towPlan(save);
    if (!save.corvina.hatch)
      return { spot: 'corvina', hint: 'corvina-hatch', lines: ['The deck hatch is welded shut.', 'Try your cutter on the seam.'] };
    if (!save.corvina.breakers.every(Boolean))
      return { spot: 'corvina', hint: 'corvina-power', lines: ['Inside, the old ship is fast asleep.', 'Wake her breakers and maybe her doors will listen.'] };
    if (!found(save, 'suitplans') && !bp(save, 'psuit'))
      return { spot: 'corvina', hint: 'corvina-hold', lines: ['She hums again! Something about deep-water suits is tucked away down in her hold.'] };
    return { spot: 'corvina', hint: 'corvina-suit', lines: ['Those suit plans! With a Workshop, you could swim deeper than ever.'] };
  }
  // 6. The trench rim: first KS-1's keel, so the base builds her while Kestrel explores; then the cleft's chimney.
  if (!save.cleftOpen && !save.sub)
    return { spot: 'rim', hint: 'rim-keel', lines: ['It goes down and down... I don\'t think anyone could swim all of it.', 'Your dock could build a boat for the deep. If you start her now, she can grow while you explore!'] };
  if (!save.cleftOpen) {
    const grownSnail = [save.jar, save.jar2].some((j) => j?.species === 'snail' && j.stage === 'grown');
    if (grownSnail)
      return { spot: 'rim', hint: 'rim-snail-ready', lines: ['Your snail looks hungry!', 'There\'s a mineral chimney sealing a crack by the vents. I bet it would love a nibble.'] };
    // Once a spool is in hand and the tanks show few glows, a gentle nudge to raise more kinds.
    const moreKinds = save.signals.found.length > 0 && vocabulary(save) < 4;
    return { spot: 'rim', hint: 'rim-chimney', lines: ['Down by the warm vents, a crack in the rock is sealed by a mineral chimney.', 'The little cinder snails graze on those. A grown one might clear it...', ...(moreKinds ? ['Oh, and that spool! The deep ones love many kinds of glow. Maybe raise a few different friends.'] : [])] };
  }
  const resonReady = bp(save, 'resonator') || found(save, 'resonplans') || has(save, 'resonator') || save.signals.found.length >= 4;
  // 7. The trench floor outside the Fulmar, until her resonator plans and spools are found.
  if (!resonReady) {
    if (!has(save, 'psuit2'))
      return { spot: 'fulmar', hint: 'fulmar-deep', lines: ['There\'s an old station on the very bottom. It\'s deeper than your suit can go.', 'The cleft by the vents held plans for a stronger one, didn\'t it?'] };
    if (keeperWaits(save))
      return { spot: 'fulmar', hint: 'corvina-keeper', lines: ['Something big is still scraping about in the Corvina. I don\'t think it\'s cross. I think it\'s cleaning.', 'Your net would get you through its door. And it has a switch on its back! I saw.'] };
    if (!save.fulmar.open)
      return { spot: 'fulmar', hint: 'fulmar-hatch', lines: ['The station\'s airlock is on top. Its old winch might still turn.'] };
    if (!save.fulmar.breakers.every(Boolean))
      return { spot: 'fulmar', hint: 'fulmar-power', lines: ['It\'s so dark inside the station.', 'Three breakers to wake it, I think.'] };
    return { spot: 'fulmar', hint: 'fulmar-spools', lines: ['Spools of light are hidden in there. The Choir\'s own patterns, I\'m sure of it.'] };
  }
  // 8. By the round stone door in the trench floor, until first contact.
  if (!save.sanctum.contact) {
    if (!save.sanctum.door) {
      // While the array only needs time, KS-1 is the thing to do.
      const next = nextFragment(save);
      const reading = save.signals.found.length >= 4 && save.pieces.some((p) => p.kind === 'signal') && !!next && vocabulary(save) >= next.need;
      const built = ks1Done(save) >= KS1_STAGES.length;
      if (save.signals.decoded.length < 4 && !has(save, 'resonator') && (built || !reading))
        return { spot: 'sanctum', hint: 'sanctum-array', lines: ['Your Signal array needs to understand the light.', 'The more kinds of glowing friends you raise, the more it can read.'] };
      if (!built)
        return { spot: 'sanctum', hint: 'sanctum-ks1', lines: ['See the ring round the door? It\'s as wide as a boat\'s hatch.', 'I don\'t think it opens for swimmers. It wants a hull to hold on to.'] };
      if (!save.boomOpen)
        return { spot: 'sanctum', hint: 'sanctum-boom', lines: ['Your boat is so big! She won\'t fit through the cliff cave.', 'The old boom on the clifftop has a winch, on the kelp side.'] };
      return { spot: 'sanctum', hint: 'sanctum-door', lines: ['This door is listening. I think it wants a song.', 'Settle your boat on its ring, and let her sing.'] };
    }
    return { spot: 'sanctum', hint: 'sanctum-heart', lines: ['They\'re waiting for you, down at the very bottom.', 'I can feel them singing in my gills.'] };
  }
  // 9. After first contact: home in the shallows. Beyond Earth: she follows the Petrel's build.
  return homePlan(save);
}

/** The grapple: found in the trawler, freed by a crab, repaired in the Workshop. */
function towPlan(save: SaveData): LinneaPlan {
  if (bp(save, 'tow')) return { spot: 'shelf', hint: 'tow-repair', lines: ['A Workshop can repair that grapple.', 'Take it inside the Corvina to cross the gaps.'] };
  if (found(save, 'towcoil')) return { spot: 'shelf', hint: 'tow-crab', lines: ['Oh, its drum is stuck fast. Tinker crabs from the kelp love stuck things.', 'Maybe one would help, once it trusts you.'] };
  return { spot: 'shelf', hint: 'trawler', lines: ['The first wreck past the winch is a trawler.', 'Cut open its wheelhouse for a grapple to swing across gaps.'] };
}

/** After first contact (Beyond Earth, Nov 27, 2026): Linnea at home in the shallows, following the Petrel's build. */
export function homePlan(save: SaveData): LinneaPlan {
  if (save.ending) {
    const lines = ['I look up every night. I think that one is the Petrel. The one that winks.'];
    lines.push(seaSteps(save) >= SEA_STEPS ? 'It\'s nice, isn\'t it? Being home.' : 'There\'s still some grey water out there. We could wake it up. There\'s no hurry.');
    return { spot: 'home', hint: 'home-after', lines };
  }
  const delivery = currentDelivery(save);
  // A whole ship no longer needs the works.
  if (delivery && !save.pieces.some((p) => p.kind === 'works'))
    return { spot: 'home', hint: 'home-works', lines: ['You did it! The Choir sang all the way up to the shallows.', 'It showed you a ship, didn\'t it? I saw it in the light. The Petrel works would be a start.'] };
  if (delivery) {
    const stage = stageOf(delivery);
    const key = neededKey(save);
    if (key) {
      const how = keyNote(save, stage) ?? keyHint(save, stage, true);
      return { spot: 'home', hint: `home-petrel-${stage.id}`, lines: [`Her ${stage.words} needs what your creatures know.`, `I think it wants ${key}.`, ...(how ? [how] : [])] };
    }
    // P47: then the one thing that isn't in this sea. The sleeper wakes for it, and takes them there.
    const find = neededFind(save);
    if (find) {
      const { need, trip } = FIND_LINES[find.id];
      if (!eyeOpen(save))
        return { spot: 'home', hint: 'home-wake', lines: [need, shedSeen(save) ? 'The hill moved again! It does that whenever the sea gets a bit louder. I wonder what happens if you go on.' : 'If more of the sea woke up, maybe somebody would know where to look.'] };
      return { spot: 'home', hint: `home-trip-${find.at}`, lines: [trip, ...(wantsFor(save, find.at) ? ['It\'s hungry first, though. It likes the bits in your storage.'] : [])] };
    }
    const ahead = stageForeshadow(save);
    return { spot: 'home', hint: `home-petrel-run-${delivery.id}`, lines: ['Look up! She gets a little bigger every time I surface.', 'Keep the storage full, and the works will build the next piece of her.', ...(ahead ? [ahead] : [])] };
  }
  return { spot: 'home', hint: 'home-petrel-whole', lines: ['She\'s whole! The Petrel, waiting on the water.', 'The Choir has been away from home for such a long time. I think it\'s ready.'] };
}

/** How close Kestrel must be to talk (world units), and where she notices Kestrel coming. */
export const LINNEA_TALK_RANGE = 150;
export const LINNEA_NOTICE_RANGE = 340;

/**
 * The save keeps which places Kestrel has met Linnea at (in `tips`, as
 * `linnea:<spot>`), so her first hello at each place is a little warmer. Older
 * saves simply have none: no new field is needed.
 */
export function linneaMet(save: SaveData, spot: LinneaSpotId): boolean {
  return save.tips.includes(`linnea:${spot}`);
}
export function markLinneaMet(save: SaveData, spot: LinneaSpotId): void {
  if (!linneaMet(save, spot)) save.tips.push(`linnea:${spot}`);
}

/** The very first time Kestrel meets her, she says who she is before the hint. */
export function linneaGreeting(save: SaveData): string | null {
  return LINNEA_ORDER.some((s) => linneaMet(save, s)) ? null : 'Oh! Hello. I\'m Linnea.';
}
