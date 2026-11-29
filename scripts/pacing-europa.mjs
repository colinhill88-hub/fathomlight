/**
 * Europa pacing model (Nov 28, 2026; extended Nov 29 to the end of the plume fields), the companion
 * to scripts/pacing-model.mjs.
 *
 * A simulated, efficient player from landing on Europa through the kin restored, the crystal
 * caverns and the plume fields to the oldest glyph past the great plume, stepped through the route
 * with the game's real numbers (the base rooms each fitting needs, catching young one jar at a
 * time, growing up, the animals' products that the gear is grown from, the tanks' feed): pickup spots and their regrow time, the costs of every
 * piece, gear and core, KD-1's weld and the vat's grow times, swim and ray speeds, the fuel home,
 * the dive bag's limit for Earth's vent ore. It answers "how long does Europa take, and what
 * holds it up?".
 *
 * It is a model, not a recording: the song, finding the way and the ride through the passage are
 * flat minutes (listed below), and it plays efficiently. Treat its minutes as a floor.
 *
 *   node scripts/pacing-europa.mjs
 *   node scripts/pacing-europa.mjs --supply   with the supply line carrying the vent ore
 */
import { createServer } from 'vite';

const SUPPLY = process.argv.includes('--supply');
const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' });

try {
  const [eu, terr, state] = await Promise.all([
    server.ssrLoadModule('/src/game/europa.ts'),
    server.ssrLoadModule('/src/world/europaTerrain.ts'),
    server.ssrLoadModule('/src/game/state.ts'),
  ]);

  // ---- Assumptions (all in one place) ----
  const SWIM = 200; // wu/s, swimming
  const RAY = 400; // wu/s, riding with no saddle (the game's own number)
  const RAY_SADDLE = 520; // wu/s, riding with the saddle
  const SETTLE = 3; // s to stop and line up on each pickup
  const HAB = terr.LANDER.x;
  const FLAT = { landing: 1, biome1: 6, passage: 2, floes: 8, deep: 5, song: 2, caverns: 6, tune: 2, plumes: 5 }; // minutes of finding the way, the song, the tunes, etc.
  const VOYAGE_OUT = 22; // s, the voyage to Europa
  const VOYAGE_HOME = 9; // s
  const EARTH_ORE_TRIP = 6 * 60; // s on Earth: platform to the trench, chip the ore, back to the platform (KS-1 and suit)
  const ORE_KG = state.MATERIALS.ore.kg;
  const BAG_ORE = Math.floor(state.BAG_MAX_KG / ORE_KG); // vent ore the dive bag holds (nothing else in it)

  // ---- The world ----
  const passageX = terr.PASSAGE.x1;
  const spots = eu.EUROPA_SPOTS.map((s) => ({ ...s, takenAt: -1e9, far: s.x > terr.ICE_WALL_X }));
  const regrow = eu.EUROPA_REGROW;
  const effort = (k) => eu.EUROPA_MAT[k].effort;

  // ---- The player ----
  let t = 0;
  let x = HAB;
  const stores = { rime: 0, brine: 0, frond: 0, shard: 0 };
  const has = new Set(); // still, bell, saddle, bladder, crest, gland, met
  const jobs = []; // { id, done } background welds and grows
  const log = [];
  let waiting = 0;
  let travelling = 0;
  let gathering = 0;
  let tripsHome = 0;
  let carried = 0; // kg of Europa materials in the dive bag
  let unloads = 0; // extra trips to the hab because the bag was full
  // The bag's limit, plus the saddle's pouch while riding (taken as always riding once it has one).
  const bagMax = () => state.BAG_MAX_KG + (has.has('saddle') ? state.RAY_POUCH.max : 0);
  let fuelPaid = { rime: 0, brine: 0 };
  const used = { rime: 0, brine: 0, frond: 0, shard: 0 };
  // The animals (Nov 29, 2026): when each creature in a tank grew up, by species.
  const grownAt = { moth: [], glasshorn: [], bellwing: [], snail: [] };
  let coldSince = null; // when the cold tank was first stocked (it needs a frond and a rime now and then)
  let warmSince = null; // when the warm tank was (a brine now and then)
  let careBought = { cold: 0, warm: 0 };
  const speed = () => (has.has('saddle') ? RAY_SADDLE : has.has('trust') ? RAY : SWIM);
  const go = (to) => {
    const dt = Math.abs(to - x) / speed();
    t += dt;
    travelling += dt;
    x = to;
  };
  const flat = (min, what) => {
    t += min * 60;
    log.push([t, `(${min} min: ${what})`]);
  };
  const reach = () => (has.has('bladder') ? Infinity : terr.ICE_WALL_X);
  const finishJobs = () => {
    for (const j of jobs) if (!has.has(j.id) && j.done <= t) has.add(j.id);
  };
  const waitFor = (id) => {
    const j = jobs.find((q) => q.id === id);
    if (j && j.done > t) {
      waiting += j.done - t;
      t = j.done;
    }
    finishJobs();
  };

  /** The time the `n`th product of a kind is made, from when each of its makers grew up. */
  function productAt(species, every, n) {
    const times = [];
    for (const g of grownAt[species]) for (let k = 1; k <= n; k++) times.push(g + k * every);
    times.sort((a, b) => a - b);
    return times[n - 1] ?? Infinity;
  }
  function waitUntil(at, label) {
    if (at > t) {
      waiting += at - t;
      t = at;
    }
    mark(label);
  }
  /** Catch a young one (the jar holds one) and bring it to the hab's tank: it grows up there. */
  function catchYoung(id) {
    const y = eu.YOUNG_SPOTS.find((q) => q.id === id);
    go(y.x);
    t += 1.2;
    go(HAB);
    const warm = y.species === 'snail';
    if (warm) warmSince ??= t;
    else coldSince ??= t;
    grownAt[y.species].push(t + eu.TANK_GROW);
  }
  function buildRoom(kind) {
    const d = eu.BASE_KINDS[kind];
    startAtHab(`room-${kind}`, d.cost, d.seconds, `the ${d.name.toLowerCase()} on the base`);
  }
  function build(id) {
    const d = eu.EUROPA_MODULES[id];
    startAtHab(id, d.cost, d.seconds, d.name);
  }

  /** Gather until the stores hold `need`, nearest available spot first; wait for regrowth if none. */
  function gather(need) {
    for (;;) {
      finishJobs();
      // Song shards don't lie about: they come from the bellwings (counted in as they are made).
      if (need.shard && stores.shard < need.shard) {
        const at = productAt('bellwing', eu.TANK_MAKE, used.shard + need.shard);
        waiting += Math.max(0, at - t);
        t = Math.max(t, at);
        stores.shard = need.shard;
      }
      const short = Object.keys(need).filter((k) => k !== 'shard' && stores[k] < need[k]);
      if (!short.length) return;
      // (A hair of tolerance: a spot due back exactly now must count as back, or the wait is zero forever.)
      const ready = spots.filter((s) => short.includes(s.kind) && s.x <= reach() && t - s.takenAt >= regrow - 1e-6);
      if (!ready.length) {
        const next = Math.min(...spots.filter((s) => short.includes(s.kind) && s.x <= reach()).map((s) => s.takenAt + regrow));
        waiting += next - t;
        t = next;
        continue;
      }
      ready.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
      const s = ready[0];
      // Carried in the dive bag (Colin, Nov 28, 2026): a full bag means a trip to the hab to unload.
      const kg = eu.EUROPA_MAT[s.kind].kg;
      if (carried + kg > bagMax()) {
        go(HAB);
        carried = 0;
        unloads++;
      }
      go(s.x);
      carried += kg;
      const g = effort(s.kind) + SETTLE;
      t += g;
      gathering += g;
      s.takenAt = t;
      stores[s.kind]++;
    }
  }
  /** Paying happens at the hab's console, so what's carried is unloaded there. */
  function pay(cost) {
    if (x === HAB) carried = 0;
    for (const [k, v] of Object.entries(cost)) {
      stores[k] -= v;
      used[k] += v;
    }
  }
  /** The tanks' upkeep due by now (a frond and a rime per feed and chill of the cold tank, a brine per warming of the warm one). */
  function careDue() {
    const c = coldSince === null ? 0 : Math.floor((t - coldSince) / eu.FEED_LASTS) + 1 - careBought.cold;
    const w = warmSince === null ? 0 : Math.floor((t - warmSince) / eu.WARM_LASTS) + 1 - careBought.warm;
    return { c: Math.max(0, c), w: Math.max(0, w) };
  }
  /** Start a weld or a grow at the hab's console; it runs while Kestrel gets on with things. */
  function startAtHab(id, cost, secs, label) {
    const due = careDue();
    if (due.c || due.w) {
      cost = { ...cost };
      cost.frond = (cost.frond ?? 0) + due.c;
      cost.rime = (cost.rime ?? 0) + Math.ceil(due.c * (eu.FEED_LASTS / eu.CHILL_LASTS));
      cost.brine = (cost.brine ?? 0) + due.w;
      careBought.cold += due.c;
      careBought.warm += due.w;
    }
    gather(cost);
    go(HAB);
    pay(cost);
    jobs.push({ id, done: t + secs });
    mark(`start ${label} (${secs} s)`);
  }
  let waitedAt = 0;
  const mark = (label) => {
    const w = waiting - waitedAt;
    waitedAt = waiting;
    log.push([t, w >= 30 ? `${label}  [waited ${Math.round(w / 60)} min for regrowth or a job]` : label]);
  };

  // ---- The route ----
  t += VOYAGE_OUT;
  flat(FLAT.landing, 'the hab, Linnea, the first look around');
  // Befriend the ray: three fronds, one at a time.
  for (let i = 0; i < eu.RAY_TRUST; i++) {
    gather({ frond: 1 });
    go(eu.RAY_HOME.x);
    stores.frond--;
    used.frond++;
  }
  has.add('trust');
  mark('the floe ray trusts Kestrel');
  startAtHab('saddle', eu.RAY_GEAR.saddle.cost, eu.RAY_GEAR.saddle.seconds, 'the frond saddle');
  // The still's glyph, then the still.
  go(eu.GLYPHS.find((g) => g.id === 'still').x);
  mark('read the still glyph');
  startAtHab('still', eu.EUROPA_MODULES.still.cost, eu.EUROPA_MODULES.still.seconds, 'the Brine still');
  flat(FLAT.biome1, 'exploring under the ice');
  // The bell (optional, but an efficient player builds it on the way east).
  go(eu.GLYPHS.find((g) => g.id === 'bell').x);
  mark('read the bell glyph');
  startAtHab('bell', eu.EUROPA_MODULES.bell.cost, eu.EUROPA_MODULES.bell.seconds, 'the Air bell');
  // The cold tank (its glyph by the third pool): a tank room on the base first, then the tank,
  // then two young moths and two young glasshorns, one jar at a time.
  go(eu.GLYPHS.find((g) => g.id === 'tank').x);
  mark('read the cold tank glyph');
  buildRoom('tankroom');
  waitFor('room-tankroom');
  build('tank');
  waitFor('tank');
  for (const id of ['moth-a', 'horn-a', 'moth-b', 'horn-b']) catchYoung(id);
  mark('two moths and two glasshorns in the cold tank');
  // The bladder's glyph at the wall, then the bladder.
  go(eu.GLYPHS.find((g) => g.id === 'bladder').x);
  mark('read the bladder glyph at the wall');
  // The animals' loop (Nov 29, 2026): the bladder is grown from a moth's frost scale.
  waitUntil(productAt('moth', eu.PRODUCT_EVERY, eu.RAY_GEAR.bladder.products.scale), 'a frost scale from the moths');
  startAtHab('bladder', eu.RAY_GEAR.bladder.cost, eu.RAY_GEAR.bladder.seconds, 'the air bladder');
  waitFor('saddle');
  waitFor('bladder');
  mark('ready to cross the passage');
  go(passageX);
  flat(FLAT.passage, 'riding the passage');
  flat(FLAT.floes, 'exploring the floe field');
  go(eu.GLYPHS.find((g) => g.id === 'crest').x);
  mark('read the crest glyph');
  startAtHab('crest', eu.RAY_GEAR.crest.cost, eu.RAY_GEAR.crest.seconds, 'the ice-breaker crest');
  go(eu.GLYPHS.find((g) => g.id === 'gland').x);
  mark('read the gland glyph on the abyss lip');
  waitUntil(productAt('glasshorn', eu.PRODUCT_EVERY, eu.RAY_GEAR.gland.products.lens), 'two horn lenses from the glasshorns');
  startAtHab('gland', eu.RAY_GEAR.gland.cost, eu.RAY_GEAR.gland.seconds, 'the glow gland');
  waitFor('gland');
  go(terr.HEARTH.x);
  flat(FLAT.deep + FLAT.song, 'down through the black water, and the song');
  has.add('met');
  mark('met the kin');
  waitFor('still');
  // Three cores, one per vent.
  const cores = { ...eu.CORE_COST };
  for (const k of Object.keys(cores)) cores[k] *= terr.DEAD_VENTS.length;
  gather(cores);
  go(HAB);
  pay(cores);
  mark('three kindling cores made');
  go(terr.DEAD_VENTS[0].x);
  mark('vent 1 rekindled');
  // The two far vents need Earth's vent ore.
  let ore = 0;
  let farLit = 0;
  const farNeed = eu.EARTH_ORE_PER_VENT * (terr.DEAD_VENTS.length - 1);
  while (farLit < terr.DEAD_VENTS.length - 1) {
    if (SUPPLY) {
      // The supply line carries it. Enlarge the pod once (Europa materials), then pods of what fits,
      // each landing POD_FLIGHT after it is sent; vents are lit as the ore lands.
      if (!has.has('pod2')) {
        const up = eu.SUPPLY_LEVELS[1];
        gather(up.cost);
        go(HAB);
        pay(up.cost);
        has.add('pod2');
        mark(`enlarge the pod to ${up.kg} kg`);
      }
      const perPod = Math.floor(eu.SUPPLY_LEVELS[1].kg / ORE_KG);
      const carried = Math.min(perPod, farNeed - farLit * eu.EARTH_ORE_PER_VENT - ore);
      go(HAB);
      waiting += eu.POD_FLIGHT;
      t += eu.POD_FLIGHT;
      ore += carried;
      mark(`a pod lands with ${carried} vent ore (sent from the hab, ${eu.POD_FLIGHT / 60} min)`);
    } else {
      const fuel = eu.FUEL_COST_STILL;
      gather(fuel);
      go(HAB);
      pay(fuel);
      for (const [k, v] of Object.entries(fuel)) fuelPaid[k] += v;
      t += VOYAGE_HOME + EARTH_ORE_TRIP + VOYAGE_OUT;
      tripsHome++;
      const carried = Math.min(BAG_ORE, farNeed - farLit * eu.EARTH_ORE_PER_VENT - ore);
      ore += carried;
      mark(`trip home ${tripsHome}: carried ${carried} vent ore back (the bag's limit is ${BAG_ORE})`);
    }
    while (ore >= eu.EARTH_ORE_PER_VENT && farLit < terr.DEAD_VENTS.length - 1) {
      ore -= eu.EARTH_ORE_PER_VENT;
      farLit++;
      go(terr.DEAD_VENTS[farLit].x);
      mark(`vent ${farLit + 1} rekindled`);
    }
  }
  mark('the kin restored');
  const kinAt = t;

  // ---- Biome 4, the crystal caverns ----
  go(terr.SEALS[0].x - 80);
  flat(1, 'singing the kin’s song to the mouth');
  flat(FLAT.caverns, 'exploring the caverns');
  flat(FLAT.tune, 'the first tune');
  // Young bellwings in the gallery, back to the cold tank: their song shards are the only ones.
  for (const id of ['bell-a', 'bell-b']) catchYoung(id);
  mark('two young bellwings in the cold tank');
  go(terr.SEALS[2].x);
  flat(FLAT.tune, 'the second tune');
  go(terr.CAVERNS.memory);
  mark('the kin’s memory heard: the crack opens');
  const cavernsAt = t;

  // ---- Biome 5, the plume fields ----
  flat(FLAT.plumes, 'crossing the plume fields between eruptions');
  go(eu.GLYPHS.find((g) => g.id === 'warmth').x);
  mark('read the warm tank glyph');
  // The warm tank needs 2 ice glass: a workshop and the rime kiln (its glyph in biome 1), and the moon pool room.
  go(eu.GLYPHS.find((g) => g.id === 'kiln').x);
  buildRoom('workshop');
  waitFor('room-workshop');
  build('kiln');
  waitFor('kiln');
  const glass = eu.EUROPA_PART.glass;
  startAtHab('glass', { rime: glass.per * 2 }, glass.seconds * 2, 'two ice glass in the kiln');
  buildRoom('moonpool');
  waitFor('room-moonpool');
  waitFor('glass');
  build('warmtank');
  waitFor('warmtank');
  for (const id of ['snail-a', 'snail-b']) catchYoung(id);
  mark('two young vent snails in the warm tank');
  // Heat plating: 3 vent pearls, a kindling core (distilled in the still), its glyph before the great plume.
  go(eu.GLYPHS.find((g) => g.id === 'plating').x);
  mark('read the heat plating glyph');
  gather(eu.CORE_COST);
  go(HAB);
  pay(eu.CORE_COST);
  waitUntil(productAt('snail', eu.WARM_MAKE, eu.RAY_GEAR.plating.products.pearl), 'three vent pearls from the snails');
  startAtHab('plating', eu.RAY_GEAR.plating.cost, eu.RAY_GEAR.plating.seconds, 'the heat plating');
  waitFor('plating');
  go(eu.GLYPHS.find((g) => g.id === 'plumes').x);
  mark('through the great plume: the oldest glyph');

  // ---- Report ----
  const mm = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  console.log(`Europa pacing model${SUPPLY ? ' (with the supply line)' : ''}: landing to the oldest glyph past the great plume\n`);
  for (const [at, what] of log) console.log(`  ${mm(at).padStart(6)}  ${what}`);
  console.log(`\nTotal: ${mm(t)} (about ${Math.round(t / 60)} minutes)`);
  console.log(`  landing to the kin restored: ${mm(kinAt)} · the caverns: ${mm(cavernsAt - kinAt)} · the plume fields: ${mm(t - cavernsAt)}`);
  console.log(`  waiting for regrowth or a job: ${mm(waiting)} · travelling: ${mm(travelling)} · gathering: ${mm(gathering)}`);
  console.log(`  trips to the hab to unload a full bag: ${unloads}`);
  console.log(`  materials used: rime ${used.rime}, brine ${used.brine}, fronds ${used.frond}, song shards ${used.shard} (tank upkeep: ${careBought.cold} feeds and chills, ${careBought.warm} warmings)`);
  console.log(`  spots: rime ${spots.filter((s) => s.kind === 'rime').length} (${spots.filter((s) => s.kind === 'rime' && !s.far).length} before the wall), brine ${spots.filter((s) => s.kind === 'brine').length} (${spots.filter((s) => s.kind === 'brine' && !s.far).length}), fronds ${spots.filter((s) => s.kind === 'frond').length} (${spots.filter((s) => s.kind === 'frond' && !s.far).length}); each regrows in ${regrow / 60} min`);
  console.log(`  trips home for vent ore: ${tripsHome} (the bag holds ${BAG_ORE} at ${ORE_KG} kg each; ${farNeed} needed), fuel paid: rime ${fuelPaid.rime}, brine ${fuelPaid.brine}`);
} finally {
  await server.close();
}
