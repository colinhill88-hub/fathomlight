# Pacing audit (Nov 27, 2026)

Colin asked for a test playthrough to check pacing: how long it takes to gather materials and build what each biome needs, and whether too many blueprints unlock at once in the kelp forest.

## How this was done, and its limits

- **No real playthrough was possible in the cloud container.** With no graphics card, headless Chrome runs the game at about **7% of real speed** (measured: 0.07 game-seconds per real second), so an hour of play would take about 14 hours. The browser was used only to confirm timings: prying loose a scrap took 2.35 s of game time (the code says 2.2 s).
- **Instead, a pacing model** ([`scripts/pacing-model.mjs`](../scripts/pacing-model.mjs)) simulates an efficient player on a fresh save, second by second, with the game's real numbers. It reads them from the code, so it stays correct as numbers change:
  - every piece, gear, research and KS-1 cost and time;
  - every wild pickup spot (by zone), its collect effort and its regrow time;
  - the dive bag's carry limit and the swim speed (taken as 200 wu/s, a little under the 230 top speed);
  - the plate press (0.5 plating a minute);
  - creature output (one material every 4 minutes from a happy grown creature), growing (12 min) and breeding (18 min a lay).

  The player sweeps the zones they can reach for what's missing, unloads, and builds, decodes and crafts in order. The Lab, Workshop, drone and press work on their real timers alongside.
- **What it leaves out:** puzzles, caves, fights, reading and getting lost. It adds a flat guess per zone instead: 8 minutes in the shallows, 25 in the kelp forest, 30 on the wreck shelf and 35 in the trench. **Its times are a floor for an efficient player; a first-time player will be slower.**
- Run it with `node scripts/pacing-model.mjs` (keen player) or `--critical` (the route only).

## Results

| Reached | Route only | Keen player (decodes and builds every optional blueprint as it unlocks) |
| --- | --- | --- |
| Kelp forest (dive light built) | 0:44 | 0:47 |
| Wreck shelf (race crossed) | 1:44 | 2:36 |
| Trench (PS-1 built) | 3:03 | 4:48 |
| Resonator (sanctum, first contact) | 4:14 | 6:20 |

### What holds the route up

1. **The plate press: about 28 minutes of the route-only run were spent waiting for hull plating.** One press makes 1 plating every 2 minutes. The workshop and light need 6, the dock 6, and **KS-1 alone 12, which is 24 minutes on one press**. Nothing tells the player that a second press would halve it.
2. **Resin (5 wild spots, 20 minutes to regrow).** The Creature room took 15–18 minutes to afford, mostly waiting for resin. In the kelp forest, resin is wanted by the cutter (2), the tow line (2), the Creature room (4), the sorting pod (4) and the air relay (4): 16 in all. That's three full regrow cycles of every wild resin spot, unless the player grows it in a Kelp farm.
3. **Breeding at the end: one lay, hatch and grow cycle is at least 32 minutes** (18 min to lay, 1.5 to hatch, 12 to grow). Fragments 3 and 4 need patterns bred at the base. A player who only starts breeding when the Signal array asks for it waits half an hour at the very end. Breeding was slowed to 18 minutes a lay on Nov 25, which made this longer.
4. **The shallows opening takes about 45 minutes** to the dive light (KD-1 repaired at 1 min, dome at about 3, Lab at 13, Workshop at 28). That's a reasonable first chapter. The Workshop is its slowest step, because of the 4 plating.

### The unlock bursts (Colin's concern)

Blueprints that become decodable in each zone, besides the ones the route needs:

| Zone | Optional blueprints that unlock | Lab time | Plus the route's |
| --- | --- | --- | --- |
| Shallows | satchel | 0:45 | dive light |
| **Kelp forest** | **sorting pod, air relay, welder, flare, echo visor, dash** | **6:30** | **cutter, tow line, Creature room** |
| **Wreck shelf** | **recompression room, salvage crane, sonar, mag-boots, stun dart, rivet driver, afterburner, ballast, tractor, sonar dome, KS-1 habitat, core generator, revival pool, RD-2** | **18:35** | **PS-1** |
| Trench | depth plating, heat cowl, drill | 4:30 | PS-2, Signal array, resonator |

- **The kelp forest is the first big burst.** Nine blueprints, after one in the shallows. Most of them come from finds in one cave system: the relay log, the weld chip, the tow coil, the cutter cache and the nursery log. A keen player spends about **50 minutes on optional kelp work before starting the cutter and tow line** the route needs. That matches what Colin felt.
- **The wreck shelf is a bigger burst (15).** In play it's spread out a little, since its finds come one by one as you get into the Corvina. It's still the densest stretch of the game.

## Built (Colin chose all five, Nov 27, 2026)

All five proposals below are now in the game (proposal 5 is "leave resin as it is"). The model was rerun before and after, with one fix to the model itself: the press now only runs while plating is wanted, as a player would feed it. That also changed the "before" numbers slightly from the tables above.

| Reached | Route only, before | Route only, after | Keen player, before | Keen player, after |
| --- | --- | --- | --- | --- |
| Kelp forest | 0:44 | 0:42 | 0:47 | 0:45 |
| Wreck shelf | 1:45 | 1:42 | 2:42 | 2:00 |
| Trench | 3:05 | 2:47 | 5:05 | 4:20 |
| Resonator | 4:14 | 3:55 | 6:30 | 5:53 |

- **Kelp forest:** a keen player now starts the cutter about 12 minutes after arriving, instead of about an hour, with only 2 optional blueprints (sorting pod and flare) beside the route's three.
- **Waiting on plating on the route:** 36 minutes before, 13 after.
- **Still dense:** the wreck shelf now lists 15 optional blueprints. In play they arrive at different moments: entering the shelf, the race, the Corvina, the silt slump and inside the wreck. If it still feels crowded, the shelf is the next place to look.

## Proposals (not built; for Colin to choose)

(Kept as they were proposed; see above for what was built.)

### 1. Space out the kelp forest's optional blueprints

Add one later scan to four of them, so each unlocks where it first becomes useful. The finds stay where they are: the player still picks up the relay log in the caves, but the Lab can only read it once they've seen the place it refers to.

| Blueprint | Today | Proposed | Why there |
| --- | --- | --- | --- |
| DR-2 welder (drone welds twice as fast) | weld chip (caves) | + first look at the wreck shelf (`wshelf`) | the dock (6 plating) and KS-1 (12) come next: the biggest builds yet |
| AR-1 air relay | relay log (caves) | + the Corvina (`corvina`) | long dives inside and around the wreck |
| TH-3 dash | the cold surge | + the race (`race`) | a burst of speed for the race's currents |
| EV-1 echo visor | an echo whorl + lumen moss | + the silt slump (`hidden`) | the visor finds what's hidden; the slump is the first hidden thing |

The kelp forest then unlocks **5** (sorting pod and flare, plus the route's cutter, tow line and Creature room), and the four moved ones arrive at four different moments on the shelf.

### 2. Thin the wreck shelf by moving three blueprints to the trench

| Blueprint | Today | Proposed | Why there |
| --- | --- | --- | --- |
| Recompression room RC-1 | shelf + lurker | + the trench (`trench`) | its own text says it "prepares you for the deep" |
| KS-1 habitat pod | air pocket + Corvina | + the trench | long sub dives start in the trench |
| KS-1 sonar dome | the Corvina's log | + the trench | finding materials in the dark |

### 3. Ease the plate press

Either or both:
- **A hint** when plating is what a build is waiting for: "A second plate press would make plating twice as fast." This keeps the factory feel.
- **Raise the press from 0.5 to 0.75 plating a minute.** KS-1's 12 plating would go from 24 to 16 minutes.

### 4. Nudge breeding earlier

When the Creature room is built, have Linnea (or the room's console) say that bred babies bring new patterns, and that the Signal array will want them later. That way the 32-minute cycle overlaps with the wreck shelf and the trench instead of sitting at the end.

### 5. Leave resin as it is (for now)

Resin being scarce is Colin's own choice (it makes the Kelp farm matter). Proposal 1 already takes 4 resin out of the kelp forest's crunch by moving the air relay later.

## Saves

Proposals 1 and 2 only add a scan to blueprints that haven't been decoded yet. Anything already decoded or built stays. A player mid-game might see one of those four blueprints wait until they've scanned the new place, which is the intent. No save field changes.


## Europa, re-run to the end of the plume fields (Nov 29, 2026)

Colin asked for the pacing estimate again after the caverns, the plume fields and the animals' loop. `scripts/pacing-europa.mjs` now plays on past the kin, through the crystal caverns and the plume fields, to the oldest glyph past the great plume. It adds:
- the base room each fitting needs (tank room, workshop, moon pool);
- catching young one jar at a time, with a trip back to the hab for each;
- growing up (10 min), and the products the gear is now grown from;
- the bellwings' song shards;
- the kiln's ice glass and the warm tank;
- the snails' vent pearls, a kindling core and the heat plating;
- the tanks' upkeep.

The caverns' tunes and the plume fields' crossings are flat minutes (2 per tune, 6 exploring the caverns, 5 crossing the plumes).

| | Total | Landing to the kin | The caverns | The plume fields | Waiting |
| --- | --- | --- | --- | --- | --- |
| Nov 28 (to the kin only) | 51 min | 51 min | not built | not built | 1 min |
| **Nov 29** | **140 min** | 78 min | 13 min | 49 min | 54 min |
| Nov 29, with the supply line | 135 min | 73 min | 13 min | 49 min | 62 min |

**What it says:**
1. **The animals now set the pace, as Colin wanted.** The two longest waits are the animals:
   - 16 minutes for the moths' first frost scale before the air bladder (10 to grow up, 7 to make);
   - 19 minutes for the snails' three vent pearls before the heat plating.
   
   Most of the "waiting" is time a real player spends exploring, catching other young, breeding, and doing Linnea's wishes and the workshops. So it reads as pacing, not as dead time, as long as there's something to do meanwhile.
2. **Europa is now about 2 h 20 min for an efficient player** (it was 51 min). Colin's target is 4+ hours, like Earth. A real player is slower than this model (Earth's model came out at a third to a half of real play time). That puts Europa at roughly 3 to 4½ hours, close to the target, before phase 6 and 7 add more.
3. **Watch the first frost scale.** Sixteen minutes of waiting at minute 22, before the passage, is the riskiest stretch. If playtesting shows boredom there, the fix is one number: let moths make their first scale as they grow up, or cut `PRODUCT_EVERY` to 5 minutes.
4. **Song shards are cheap:** only the warm tank's 2 shards are on the critical path (the resonator and the beacon are optional), so the bellwings are never waited on.

## Europa (Nov 28, 2026)

Colin asked for the same check on Europa before the supply line was built. A second model, [`scripts/pacing-europa.mjs`](../scripts/pacing-europa.mjs), plays an efficient player from landing to the kin restored. It uses the game's real numbers:
- Europa's pickup spots and their 8-minute regrowth;
- every piece, gear, core and fuel cost;
- weld and grow times, run alongside other work;
- swim (200) and ray speeds (400, or 520 with the saddle);
- the dive bag's limit for Earth's vent ore.

Finding the way, the passage and the song are flat minutes. Run it with `node scripts/pacing-europa.mjs`, or `--supply` with the supply line.

| | Total | Waiting (regrowth or a job) | Trips home |
| --- | --- | --- | --- |
| Before | 65 min | 14 min | 2 |
| After the tuning below | 51 min | 1 min | 2 |
| With the supply line | 45 min | 9 min (the pods' flights; free time to explore) | 0 |

**What held it up:**
1. **A 7-minute wait right after befriending the floe ray, in Europa's first 10 minutes.** There were 6 frost-frond spots under the ice; the ray's trust and the saddle take 7. *Fixed:* 4 more frond spots under the ice (at x 700, 1900, 4000 and 4900, clear of the brine pools), added after the old ones so saves keep their regrow times.
2. **A 6-minute wait for the three kindling cores** (12 rime, 9 brine, 6 fronds at once). *Fixed:* a core now costs 3 rime, 2 brine and 2 fronds (it was 4, 3 and 2).
3. **Two trips home for vent ore.** The far vents need 8, and the dive bag carries at most 24 kg, so 6 lumps of ore at 3.5 kg. The second trip was 7 minutes and a fuel payment for 2 lumps. *Fixed by the supply line*, which carries the ore without a trip.
