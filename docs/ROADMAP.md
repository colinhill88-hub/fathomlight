# Fathomlight roadmap

**Europa lamp, horizon and Petrel film implemented for review.** See [Progress](../PROGRESS.md).

**Europa lighting and KD-1 deliveries implemented for review.** See [Progress](../PROGRESS.md).

**Signal Array, KS-1 and wreck shelf follow-up implemented for review.** See [Progress](../PROGRESS.md).

**Europa visual follow-up implemented for review.** The Floe Ray’s glow gland obeys Lamp while ridden, cold-tank lighting is softer and the cursor ring is gone, and Linnea’s tail moves in the hab jar. See [Progress](../PROGRESS.md).

**Automation follow-up implemented for review.** A full tank tray can ship new output on a powered conveyor if the destination accepts the material and has room. See the mixed tank output entry in [Progress](../PROGRESS.md).

Nov 21, 2026 · planned with Colin after Phase 14 (reward moments, PR #36)

This is the agreed plan for work that is **not built yet**. Nothing here is implemented unless [Progress](../PROGRESS.md) says so. Read the [development handoff](AI_DEVELOPMENT_HANDOFF.md) before starting any of it, whichever AI tool you are. When a phase ships, move its entry into PROGRESS.md and mark it done here. Do not delete it.

The order below is Colin's agreed phasing. **Phases 20 and 21 (Session A) are built and merged** (PR #50). **Phases 22 and 23 (Session B) are built and merged** (PR #51, Nov 22, 2026); the Creature room follow-up is merged (PR #52); Kestrel's open-water size change is on a new pull request. Phases 15, 16 and 17 are built and merged. **Phase 18 is built** (on a branch with a pull request for Colin). **Phase 19 is agreed and ready to build** (planned with Colin on Nov 21, 2026, after Phase 16), each with a session prompt in `docs/prompts/`. Later items need a design pass with Colin before code. Ask him the open questions listed with each item.

## Creature containment base (Grand Sanctuary tank), Nov 26, 2026

- **Automation scaling:** GT-1 can take feed pipes from multiple feeders and benefit from multiple powered filter pumps. See [Progress](../PROGRESS.md).

- **Mobile tank zoom: done** (see PROGRESS.md). Colin asked for the tank on mobile to look zoomed out "as if on a 2K monitor", keeping the mobile UI and controls the same. Next: Colin to try it on his phone and say whether to zoom more or less (`TANK_VIRTUAL_H` in `src/scene/sanctuaryView.ts`).

## Gameplay audit follow-ups (Nov 29, 2026)

- **Exchange surplus:** the Exchange Store now buys excess material from base storage for Survey Credits. See [Progress](../PROGRESS.md).

From [gameplay-audit.md](gameplay-audit.md). Built: the tank's Play lure, treat rests, Scrub Glass tied to the water, the console drawer; then (Colin's picks) Pair & Breed taking the breeding time, one happiness ring, pillars under the rock bowls and silt-curtain veils. **Colin's calls:** the creatures' size is fine (the tank will fill up). The console inside the tank no longer repeats Feed or the Harmony stars (Colin, Nov 29).
- **Europa's late chores:** fold the warm tank into the cold tank's console, or let an upgraded supply line run itself.

## Colin's decisions (Nov 30, 2026): AAA gameplay pass

From the start-to-finish gameplay review, Colin approved all six upgrades (built on `claude/aaa-gameplay-pass`; see [Progress](../PROGRESS.md)):
- **Backup Rivet Driver schematic inside Fulmar's airlock** so players who reach the Fulmar without opening Corvina's optional bosun's locker are never stranded unarmed.
- **Choir-touched bad-luck protection** after First Contact (`save.choirDry`: rising odds from egg 3, guaranteed by egg 8) so Petrel Stage 5 never turns into pure 1-in-150 RNG.
- **Trench silent running in KS-1:** floodlights, boosting and drilling draw Trench predators onto KS-1; running dark and coasting quietly slips past them, and KS-1 can pulse Sonar.
- **Snappier swimming and movement flow:** faster reverse turns, rock/seabed fin push-offs (even before finding TH-1), fast surface dolphin-hops, grapple slingshots that chain into TH-3 dashes, stronger indoor swing jumps, and rhythmic Floe Ray wingbeat surges.
- **Dungeon climaxes and permanent shortcuts** at all three Earth dungeons (Kelp Caves outflow flume, Corvina 45 s rising-bilge escape to her seaward bulkhead, Fulmar Array Warden boss + east hydrophone hatch) plus angled Rivet shots, hit-stop, and gamepad rumble.
- **Playable Alien Resonator songs** in open water on Earth and Europa, learned from the four Signal Array fragments (`Song of Stillness`, `Song of Echoes`, `Song of Kinship`, `Song of Passage`).

## Proposed (Dec 2, 2026): connecting conveyors and pipes on a phone

Colin finds the amber and teal port arrows hard to use on a big base on a phone. **Option 1 is built** (Colin's pick, see PROGRESS.md); 2 to 4 are not:
1. **Tap, then tap (no dragging).** Tap a port or a piece and choose "Conveyor out" or "Pipe in"; the view zooms to fit it and every piece it could join, which pulse while the rest dim; tap one to connect. A list of the valid ends ("Storage ST-2 · 4 cells") sits in the bar for picking without hunting.
2. **A Lines view.** A toggle that fades the pieces and shows only conveyors and pipes, drawn by shape as well as colour (conveyors as amber chevrons, pipes as teal beads), with the material each carries; tap a line to delete or upgrade it.
3. **Bigger, calmer ports.** One badge per piece when zoomed out (with how many ports it has), splitting into labelled In and Out ports when zoomed in.
4. **Connect for me.** On a selected machine, one tap joins it to the nearest storage (or feeder) by the cheapest route, with the cost shown before it is built.

## Colin's decisions (Nov 29, 2026): UI

- **Total minimalism in the UI, with a Swedish influence.** The painted world is the only ornament. Flat, quiet panels; one sans; line icons, never emoji; muted colours; the main action filled, the rest outlined. Built (see PROGRESS.md). Optional art: the title backdrop (`docs/art/prompts/ui-minimal.md`).
- **The console inside the tank** doesn't repeat the tank's Feed button or Harmony stars. Built.

## Colin's decisions (Nov 21, 2026)

**After Phase 16 (planning the next phases):**
- **Mag-boots become a toggle walking mode** (Phase 17), like Ocarina of Time's iron boots. One press clamps on, another lets go. Kestrel walks in a walking pose with heavy footsteps, can hop, isn't pushed by currents, and sinks slowly with the boots on when walking off a ledge. Slower than swimming. Mainly for the Wreck Shelf race; other boot sections may come later.
- **The Field kit portrait reuses the real Kestrel assets** (Phase 17), and hovering over an attachment highlights it on the body.
- **Linnea, a friendly axolotl guide** (Phase 18; the idea and the name come from Colin's daughter). Gentle hints, only when Kestrel swims up to her. Soft coral with warm frilly gills, not hot pink. Painterly, high-fidelity, drawn in code like the other creatures, with personality. First found at the first gear gate.
- **Combat, on foot, inside wrecks only** (Phase 19). A change from the original vision that Colin wants: the game feels a little too cozy without it. Enemies are small mechanical robots, drones and creatures of rust and wreckage that infest parts of the wrecks, never wildlife. Reading moves, timing, blocking and ducking behind cover (Ori is the reference for feel). A weapon that mounts on the suit and changes the silhouette. Losing means a gentle blackout and a restart at the wreck's entrance or the last safe platform. Touch gets one more button, Shoot. Not while swimming. Colin may change his mind after playing it.
- **Phase 19 design (Colin, Nov 22, 2026, at the start of the Phase 19 session):** he accepted every proposal.
  - **The weapon is the Rivet driver RD-1:** a chunky forearm launcher grown from the harpoon, firing glowing hot rivets, with a guard plate that folds out when Kestrel braces.
  - **Health is suit integrity:** the ring already on the dive watch. Hits crack it, and it seals itself after a few quiet seconds.
  - **The hull keeper stays beaten forever (saved).** The small machines rebuild themselves on every visit.
  - **The first infested section is a new, optional engine room in the Corvina,** behind a welded door in her hold. The weapon drawings are in the bosun's locker beside the door.
  - **Enemies (proposed and kept):** the rust tick (rattles, then lunges), the weld drone (aims a sighting line, then fires a bolt), the hull keeper (shield; a slam shockwave or a charge, then its core opens).
  - **Controls (proposed and kept):** Shoot is X / RT / the touch Shoot button. Brace and duck is holding Down. A perfect brace knocks the attacker back.
  - **Story:** the Corvina's old automatic hull-cleaning machines rebuilt themselves from rust.
- **One session per phase** (Colin saves usage that way). Phases 17's two parts share a session because both are Kestrel-rig work.

- **No offer ping (after Phase 16 round 3).** The soft ding when a new action appeared on the control bar played every time you passed something you could use (every room in a busy base, every copper nugget), and Colin found it annoying. It is off. The bar's sonar ripple still marks new offers. Don't bring back a sound for routine offers without asking him.

- **Releasing a named creature needs confirmation.** A creature taken out of one of your own tanks has a name and may carry bred traits. Releasing it from the jar needs a second press within a few seconds. Use the same pattern as the over-depth hatch warning: the first press arms it and shows a warning; a second press within 4 s confirms. Wild-caught creatures release on one press.
- **Audio may use recorded sound files.** The rule from milestone 7b that all sound is synthesised in code is lifted for audio only. Art is still drawn in code. *(Superseded for art on Nov 22, 2026: see "Art may use generated images" below.)* Conditions:
  - **Licence:** only files that carry no copyright obligation. In practice that means public domain or **CC0**. "Royalty-free" packs with their own licence terms, CC-BY (which requires attribution) and anything "free for non-commercial use" are **not** acceptable without asking Colin first. Colin may sell the game on Steam.
  - **Ledger:** record every file in `public/audio/CREDITS.md` with its source URL, author, licence and date downloaded, plus any edits made (trimmed, pitched, layered).
  - **Bundled:** files ship inside the build, as the Steam plan in DESIGN.md requires. Never stream them from a third-party site at runtime.
  - **Format:** use a format iPhone Safari decodes reliably through the Web Audio API (`.mp3` or `.m4a`/AAC; `.wav` for very short one-shots). Keep files short, mono where stereo adds nothing, and the total small, because the game loads on a phone.
  - **Routing:** play samples through the existing engine buses (`sfx`, `ui`, `ambience`, `music` in `src/audio/engine.ts`) so volume sliders, the underwater muffle, the phone-speaker mix and the mute all still apply. Synthesis stays wherever it already sounds good, including the Phase 14 reward stings, which Colin likes.

## Colin's decisions (Nov 22, 2026)

- **Art may use generated images (Colin, after Phase 19).** The early rule that every piece of art is drawn by code is lifted. Colin worked with other AI tools to generate painted images for the zone backdrops, the reef and kelp, the creatures' look and Kestrel. He considers that one of the biggest improvements to the game so far. New art may be drawn by code or generated, whichever looks best. Conditions:
  - **Original only:** no imitating or recreating another game's, film's or artist's characters, creatures, logos or distinctive look. Reference games are for feel, as before.
  - **One style:** match the painterly, high-fidelity look the game already has, and its lighting pipeline (images sit in the lit, emissive and glow layers like the existing plates).
  - **Colour rule unchanged:** cyan, violet and magenta stay the Choir's (Choir-touched creatures are the one exception; see Phase 23).
  - **Ledger:** log every generated image in `docs/art/SOURCES.md` with the file, what it is, the tool used, the date and the prompt (or a summary of it). The licence of the tool must allow selling the game (Colin may sell it on Steam). If unsure, ask Colin before using it.
  - **Phone-friendly:** keep files small (prefer `.webp`, sized to how big they are on screen), and keep a procedural fallback wherever the code already has one (`?art=procedural`).
  - **Animated things:** creatures and characters still need to move naturally. Painted textures can dress a jointed code rig (as Kestrel's face and suit materials do), rather than replacing animation with stiff sprites.
- **3D creatures in the game (Colin, Dec 3, 2026).** Every creature, predator and machine is drawn from its animated 3D model (`src/actors/creature3d.ts`), as Kestrel is. The 2D rigs stay as the fallback and behind `?creatures3d=off`. Linnea joined them on Dec 4, 2026 (on Earth and in her Europa jar), and so did the Petrel (one model per build stage, on her platform and in the voyage cutscene) and the night-sky UFO, and the wild floe rays and the calf. Not drawn by this renderer: the floe ray mount (its own rigid model, with gear), KD-1 and KS-1, which keep their own art.
- **3D backgrounds, first test (Colin, Dec 4, 2026).** Colin found that mixing code-drawn and painted layers behind the playfield is visually distracting. As a test, the first two biomes (x -5600 to 19300) now have a real-time 3D background (`src/scene/backdrop3d.ts`, models from `scripts/build_scenery3d.py`). It replaces the code ridges, zone plates and shallows backdrop there; `?scenery3d=off` brings them back. Colin liked it, so it now covers:
  - all of Earth, with a second kit for the deep (done, Dec 4);
  - Europa, with its own ice kit and the ice overhead in 3D (done, Dec 4, on a branch until Colin merges it);
  - full 3D water: the sea's surface in the same 3D camera, from above and below (done, Dec 4);
  - more detail: new rock shapes and coral on Earth, more ice on Europa (done, Dec 4);
  - the terrain itself in 3D on Earth, with a slight camera tilt (done, Dec 4, on a branch until Colin merges it; plan and status in `docs/TERRAIN_3D_PLAN.md`);
  - Europa's terrain in 3D (phase 4, Dec 5, 2026, on `claude/terrain3d-europa`): the ice shelf and seabed, with props by zone. The floes and icicles stay 2D;
  - the Europa base in 3D, outside and inside (Dec 5, 2026, on `claude/europa-base-3d`): one model from the grid, with a Blender kit for its brass, frost, anchors and connectors; a cutaway of the same model inside;
  - Earth's terrain fixes (Dec 5, 2026, on `claude/terrain3d-earth-fixes`): walls, ceilings and cave back walls held to the collision outline on screen; props and seagrass rooted on the ground;
  - next: one shared GL context (phase 5 of the plan), then 3D floes and icicles;
  - still open: possibly the front kelp layer.
- **Phases 20–23 design answers (Colin, Nov 22, 2026, answered all at once to save tokens; build in two sessions, A and B, below):**
  - **Phase 20:**
    - The collection book is a **new tab in the Field kit**.
    - At hatching the game **suggests a name, which the player can keep with one tap or edit**.
    - Completing a row or page gives **rare eggs and tank decorations**.
    - The hatching moment is **scaled by rarity**: every egg gets a short reveal; a first-ever colour or pattern, or a radiant baby, gets a full reward card and fanfare.
  - **Phase 21:**
    - **Linnea gives the creature requests.**
    - They pay in **rare eggs and tank decorations**.
    - They have **no time limits**.
    - Good care makes rare traits **clearly more likely**: about twice as likely for a content, well-kept pair as for a neglected one, and the planner shows it.
  - **Room for more creatures (Colin raised this):** if breeding becomes the focus, today's tanks are too small (a small tank holds 4, a Grand tank 8; about 40–50 creatures by the end of the game). Add all three:
    - a **huge display aquarium** (about 20 creatures; a late showpiece unlocked by a request or blueprint);
    - **upgradeable tanks** in the Workshop (small 4 → 6, Grand 8 → 12);
    - a **creature reserve** where creatures not on show rest safely with no care needed, and can be brought back to any tank.

    The care and Hatchery panels must handle large numbers: lists that **sort and filter** (species, rare, needs care), a quick **move** between tanks and the reserve, and a **"care for all"** button for routine feeding and cleaning.
  - **Phase 22:**
    - New traits: **size** (the occasional tiny or giant one), **fin or shell shape**, and **heirloom lines**. Markings were not chosen.
    - **Two new species:** one from the trench and one from the sanctum's edge, each with its own rare forms.
    - **Tiered rarity:** uncommon traits about 1 in 8 hatchings, rare about 1 in 25, heirloom and Choir-touched 1 in 100 or rarer, all better with great care.
  - **Phase 23:**
    - **Choir-touched creatures may carry the Choir's cyan, violet and magenta.** This is the one exception to the colour rule, and only for them.
    - The ending is **richer, same story**: the same ending for everyone, but its colours, sounds and the patterns the Choir sings back grow richer with a varied, rare collection, plus a special line for an outstanding one.
    - A raised creature carried in the jar is an **optional companion** that joins the call and answer with its own moment.
- **More from Colin before merging the plan (Nov 22, 2026):**
  - **Puffcaps' room to drift scales with the tank (done in this pull request).**
    - The problem: a puffcap was only happy with at most one tank-mate, whatever the tank's size, so nobody could raise many of them.
    - Now a puffcap is content while its tank is no more than half full (`driftRoom` in `src/game/creatures.ts`, Node-tested). A small tank still allows 2, a Grand tank 4, and upgraded tanks and the display aquarium will allow more automatically.
  - **Living tanks (added to Session A). Done in Session A, except generated tank backdrops (see Phase 21).** With generated art allowed, make the tanks themselves beautiful, building on the work already done on the open water and how it reacts to Kestrel (`src/fx/waterWake.ts`, `src/fx/surface.ts`, `src/world/habitatWater.ts`, `src/world/tanklife.ts`):
    - **creatures swim naturally,** trailing water behind them: a soft wake and drifting particles stirred by their tails, as Kestrel's swimming does outside;
    - **surfacing:** when a creature breaks the surface at the top of the tank, ripples spread across it, a few bubbles and a little splash, like Kestrel surfacing;
    - **richer tank art:** generated painted backdrops, substrate, rocks and plants for the tank interiors (logged in `docs/art/SOURCES.md`), glass reflections and caustic light, and decorations (the Phase 20 and 21 rewards) that look like real aquarium pieces;
    - **performance:** keep it smooth on the iPhone with several tanks on screen (only tanks in view animate fully).
  - **Kestrel is a boy (he/him).** Some earlier documentation and code comments called Kestrel "she"; they are corrected in this pull request. Use he/him for Kestrel everywhere. (Linnea is "she"; the Corvina and the Fulmar are "her", as ships traditionally are.)
- **Session B (Colin, Nov 22, 2026, during the session):** he approved the two new species from zoo screenshots: the **kiln eel** (trench) and the **chime seahorse** (the sanctum's edge), names and looks as drawn.
- **The Creature room and smaller creatures (Colin, Nov 23, 2026, after playing Session B; built on a new pull request after PR #51 merged):**
  - **The problem:** with about six breeding pairs the Hatchery (4 cradles) filled up fast, and walking room to room in a big base to manage creatures felt disconnected.
  - **The Hatchery becomes the Creature room** (option A): one console with a **Tanks** tab showing every tank (who lives there, contentment, water, plant, who is laying) where you can feed, clean, move any creature to a tank or the reserve, and open cards. **Only while standing in the room** (Colin: coming home should matter), not from the Field kit.
  - **Young swim home by themselves** (option B): when one hatches it goes to its parents' tank, or another that suits it, or the reserve; it only waits in a cradle if nothing suits. A switch on the console turns this off.
  - **Smaller creatures, much bigger tanks:** creatures in tanks drawn at about 59% of before (Colin: at least 65%, maybe more); tanks hold about three times as many (Colin: triple or quadruple): small 12 (extended 18), Grand 24 (36), display aquarium 60.
  - **Slower pace:** a pair lays every 10 minutes (was 6), crowded tanks lay more slowly (a full tank at a quarter of the speed), young take 12 minutes to grow (was 8).
  - **Depth:** code shading first (underside shadow and top light, shadows on the sand, depth inside the tanks), then **Codex** makes painted textures with baked shading (and optional normal maps); the prompt is section 7 of `docs/art/prompts/phases-22-23-creatures.md`.
  - **Choices the session made** (Colin can change them): smaller creatures dirty water a third as much and eat about 30% less (so a full tank fouls about as fast as before and a young one can still grow between visits); the shoal bonus stops growing at seven tank-mates (so a tank of 24 doesn't make four times as much each); creatures in the wild keep their size.
- **Kestrel's size in the open water (Colin, Nov 23, 2026, after PR #52 merged; built on a new pull request):** the swimmer was drawn much bigger than the mag-boots walker. Colin prefers the smaller walker ("it makes the ocean seem bigger"): make the swimmer match the walker, and both **20% smaller** than the walker was. Done with one setting, `Diver.KESTREL_SIZE` (0.8). Interiors (bases and wrecks) keep their size; ask Colin if he wants them smaller too.
- **What's next (Colin, after Phase 19 merged):** make creature care and breeding the heart of the game (Dave the Diver is the inspiration for how satisfying that loop feels), with more rare and unique creatures tied into the Choir encounter. Then premium polish. Combat gets more sections and tuning later, through playtesting. The plan is Phases 20–24 below; each needs a short design check with Colin first (the open questions are listed with each).

## Phase 15: quality of life and the Field kit (built, PR #38)

### 15a. Release the creature in the jar: **done** (see PROGRESS.md)

**Problem (Colin):** out in the wild, a creature in the jar can only leave by being put in a tank. If you catch the wrong one, you are stuck with it.

- Add a **Release** action whenever the jar (or the satchel's second jar) holds a creature and Kestrel is swimming outside.
  - Keyboard: choose an unused key in `src/controls/bindings.ts`. That file is the only place bindings are decided.
  - Gamepad: a button the pad table doesn't use yet.
  - Touch: tap the jar readout or a small jar button.
- The control helper (`src/ui/controlHelper.ts`) advertises it whenever a creature is held.
- **Wild-caught** (no `keep` record): it swims away with a little animation and bubbles. Call the existing `wildlife.release(species, stage, save)`, which already returns it to the wild and its quota. See the blackout path in `main.ts`, search "The specimen jar came open".
- **Named, from your tanks** (`jar.keep` set): the first press arms a warning that names it ("Release Pip the glowfin? It won't come back. Press again to release.") and a second press within 4 s confirms. Its name and traits are lost.
- With two jars held, release the most recently caught first. Say which one in the prompt.
- Check: release, then catching the right species, works end to end with real input. The wild cap counts correctly after a release. Releasing a named creature without the second press does nothing. `node scripts/test-progression.mjs` gets a check for the quota refund.

### 15b. The Field kit screen (press I): **done** (see PROGRESS.md). Not done yet: per-zone breakdowns in the Collection tab (it shows game-wide totals). The portrait now reuses the Kestrel rig (**done in Phase 17a**).

**Idea (Colin):** a screen showing the character with every attachment and everything unlocked, as a reminder. It grew into an Ocarina of Time-style pause sub-screen.

- Opens with **I** (a new binding; a pad button; a touch button near the log). Pause the air clock while it is open, as the reading panel does. Close with I, Esc or B.
- **Kit tab:**
  - a large drawn portrait of Kestrel wearing what the save has, using the existing rig or art;
  - each attachment called out: dive light, thrusters TH-1/2/3, mag-boots, echo visor, heat-shield cowl, harpoon and darts, flare launcher, specimen jar and satchel, the suit tier (Kestrel suit, PS-1 or PS-2, with crush depth) and the resonator;
  - KS-1 beside it with its fitted modules and depth plating;
  - KD-1 with its welder and cargo cradle.
- **Empty silhouettes for gear not found yet.** This is what makes Zelda's version motivating. Show the shape dark, without the name, so the screen hints at more to find without spoiling it.
- **Collection tab:**
  - creatures scanned, kept and bred;
  - glow patterns collected toward the Signal array, mirroring its distinct species × pattern rule;
  - air tanks, whorls, lodes and scans found, shown per zone (for example "Kelp forest 7/9").
- Links into the existing log, zone map and rates panel rather than duplicating them.
- Reuse the Phase 14 emblem icons (`src/ui/reward.ts`) so a reward and its Field kit entry look the same.
- Gamepad navigation through `src/ui/padnav.ts` like every other panel. Touch targets of at least 44 px. It has to work in iPhone landscape.

### 15c. Restyle the control helper bar: **done**. Colin chose the sonar look; the other two candidates were removed. The CSS is the `skin-sonar` rules at the end of `src/style.css`, and the ping is `onOffer` in controlHelper.ts → `sound.offerPing()`. The original brief follows.

**Problem (Colin):** the Phase 13 key bar along the bottom looks bland. It should fit an underwater, somewhat sci-fi world, perhaps musical, since the Choir's story is told in song.

- Proposed direction:
  - **The staff:** a thin bar of dark glass with brass end caps and a faint five-line musical staff running through it. Each action sits on the staff like a note.
  - **The keys:** round brass-rimmed buttons styled like gauge faces behind lime glass. They replace the flat keycaps.
  - **New offers:** a fresh action ripples outward like a sonar ping and plays a very soft tone in the current music zone's key.
  - **Choir colours:** only where the action is a Choir one (resonator, song-locks), following the colour rule.
- **Mock up two or three looks** (screenshots at desktop and iPhone landscape) and let Colin choose before building. Keep the Phase 13 behaviour unchanged: modes, info versus action, pad glyphs and the Settings preference. Change only the styling (the `#ctl-helper` rules in `src/style.css`) and any markup it needs.

## Phase 16: the audio audit (rounds 1 and 2 merged; round 3 on a review branch; needs Colin's ears)

**Status:** the satchel bug is **done**. Round 1 of the audit is built: see [`phase-16-audio-audit.md`](phase-16-audio-audit.md) for the inventory, the changes and the listening guide. Done in round 1: the inventory; gathering shapes for every material; the cutter, winch, drill, grabber (via the material strokes), tractor, scanning, docking and weld shapes; round-robin variety; danger-first mix fixes; phone-speaker harmonics; spatial drone whir and placed welds; indoor room echo, hull filter and footsteps; jar release polish. **Round 2 (merged, PR #41):** the first 16 CC0 files from Kenney's Impact Sounds are in. **Round 3 (review branch): done:** the rest of the shortlist (30 CC0 files from Freesound: bubbles, the regulator's breath out, diving in, a 10 s underwater ambience loop, kelp snaps, moss rips, wreck groans and metal creaks, a sand trickle, wet footsteps for the wrecks), soft creature calls placed in the world, and KS-1 heard from outside. **Not done yet:** tuning from Colin's listening notes (none given yet for rounds 1–3), per-zone footstep surfaces in the base, and the offer ping's level (**decided:** Colin turned the ping off after round 3; see his decisions above).

**Session prompt:** [`docs/prompts/phase-16-audio.md`](prompts/phase-16-audio.md). It also covers the satchel bug below, which should be fixed first.

**Bug to fix first (Colin, after Phase 15): done** (`jarRoom()`, `putInJar()`, `takeFromJar()` in creatures.ts). with the specimen satchel (two jar slots), the base's Habitat console and Hatchery only move **one** creature into the jar. `take()` in `src/ui/care.ts`, `toJar()` and `jarBlock` in `src/ui/hatch.ts`, and the Revival pool's `revive` in main.ts check only `save.jar` and ignore `save.jar2`. Depositing indoors also takes only from `save.jar`, and `jar2` moves up only while swimming (`gearFrame`). Use one helper for jar room and add tests.

**Goal (Colin):** polished audio. Natural sounds that pop and have a purpose. Even digging something up should feel satisfying. He likes the current sounds and especially the Phase 14 reward stings.

- **Inventory first.** List every cue: the `SoundDirector` methods in `src/audio/director.ts`, the about 50 `sound.*`/`audio.*` calls in `main.ts`, the ambience beds and the music. For each, note what triggers it, its bus, its loudness and what is wrong with it.
- **Give every action a shape:** anticipation, contact and payoff. Gathering is the model case. Today copper plays the same thud each stroke and a quiet clink at the end. It should have:
  - strokes that vary and build;
  - a clear **release** when the material comes loose (a crunch or pop);
  - a reward note (the Phase 14 pickup ting already climbs the scale).

  Apply the same thinking to scrap, quartz, resin, moss, ore and brass, the cutter, the winch, the drill and the grabber.
- **No machine-gun repetition.** Use pools of variants with round-robin selection and small random pitch and level changes.
- **Mix hierarchy.**
  - Order of importance: danger, then reward, then interaction, then ambience, then music.
  - Check loudness per bus.
  - Test on the iPhone speaker (the `phone` speaker mix) and on headphones.
  - Keep the limiter for peaks only.
- **Natural textures are where samples help.** Water, gravel, kelp, metal hulls and footsteps per surface. Follow the licence and ledger rules above.
- **Spatial sound.** Pan and distance for sounds placed in the world (creatures, machines, the drone), and a duller, roomier sound inside hulls.
- **Work in rounds with Colin listening.** Each round: change a group of sounds, record a short before/after capture or describe exactly where to stand in the game to hear it, then ask for feedback.

## Phase 17: Kestrel's kit (the Field kit portrait, and walking mag-boots). **Built** (see PROGRESS.md); waiting for Colin to try it and merge.

**Session prompt:** [`docs/prompts/phase-17-kit-portrait-and-boots.md`](prompts/phase-17-kit-portrait-and-boots.md). Both parts are work on Kestrel's rig and poses, so they share one session.

### 17a. The Field kit portrait uses the real Kestrel: **done**

Built with the on-foot rig standing (it reads better in a tall panel than the swimmer), turning round slowly now and then; the roadmap's default of a floating swim pose was not used. Cutter, sonar and relay kits have no piece on the body, so their cards light nothing.

**Problem (Colin):** the Kit tab's portrait looks boxy and code-drawn, not like the character.

- Replace the SVG portrait in `src/ui/fieldkit.ts` with the real Kestrel rig (`src/actors/diver.ts`, and the walker in `src/actors/walker.ts` if a standing pose reads better), rendered live inside the panel and wearing exactly what the save has.
- **Highlight on hover:** hovering over an attachment card (PC), tapping it (touch) or focusing it with the gamepad (`padnav.ts`) makes that part of the body glow or pulse: tanks, thrusters, light, boots, visor, cowl, harpoon, dart, flare tube, jar and satchel, the suit tier, the resonator. Gear not found yet stays a dark silhouette marked "???".
- Keep it working in iPhone landscape and keep the world paused while the Field kit is open.
- Open choice for the session (default if Colin doesn't say): a calm floating swim pose, slowly turning a little.

### 17b. Mag-boots: a walking mode: **done**

Choices the session made (Colin can change them): the key is **N** (B was taken by Build), the pad button is **d-pad up**, the touch button says **Boots** and glows lime while clamped. Only Boots lets go (Boost is Jump, so it hops). The old hold-Down brace is gone. Footsteps reuse the logged CC0 files (slowed metal impacts and steps) under synthesised thumps: no new sound files.

**Problem (Colin):** the boots don't really lock onto the ocean floor. Today you hold Down near the seabed to brace (`bootsOnFloor` and `bracing` in `main.ts`; the control helper shows "brace"). There is no Boots button.

- **A new Boots action** in `src/controls/bindings.ts` (keyboard key, a free pad button, a touch button that shows once the boots are owned). Press once to clamp on, press again to let go. The control helper advertises it.
- **Clamped:** Kestrel sinks to the seabed and stands in a walking pose (reuse the walker's walk cycle where possible, adapted to slow, heavy, underwater steps). Left and right walk along the bottom, following slopes. Walking is slower than swimming.
- **Heavy footsteps:** a deep, clanking stomp with a puff of silt each step, placed on the sfx bus (so it is muffled underwater like everything else). Reuse the Phase 16 footstep and sample machinery; a CC0 file may be added under the usual rules.
- **Hop:** Jump makes a short, heavy hop.
- **Currents don't move Kestrel** while clamped (the race, the vents).
- **Ledges:** walking off an edge sinks slowly with the boots still on (Ocarina's iron boots), landing with a heavy thud.
- **Letting go:** press Boots again (and perhaps boost; the session decides and says so). Swimming resumes at once.
- The diver's world position must stay stable when switching rigs. Air still runs as normal. No save field needed beyond what exists (the toggle doesn't need saving; start unclamped).
- Check with real input in the race and on slopes, with keyboard, pad and touch. Update the progression audit if the race route changes.

## Phase 18: Linnea, the axolotl guide. **Built** (see PROGRESS.md and [`phase-18-linnea.md`](phase-18-linnea.md)); waiting for Colin to play it and merge.

**Decided with Colin during the session (Nov 21, 2026):** her look was approved from screenshots before the hints were wired up ("she's lovely"). All nine spots were confirmed: the dark east cliff, where the cliff cave comes out in the Kelp Forest (where she also mentions the boom's winch if KS-1 exists and the boom is shut, instead of a spot of its own), outside the kelp caves, above the race, outside the Corvina, the trench rim, outside the Fulmar, by the round stone door, and home by the Kestrel buoy after first contact. The hint wording was approved as written; every line is listed in the Phase 18 notes. Talk uses the Collect action (C, X on a pad, the Collect button on touch), so no new button.

The original brief follows.

**Session prompt:** [`docs/prompts/phase-18-linnea.md`](prompts/phase-18-linnea.md).

- **Who:** Linnea, a friendly axolotl (Colin's daughter's idea and name). Soft coral and peach with warm, frilly gills, not hot pink; never Choir cyan, violet or magenta. Drawn in code in the painterly, high-fidelity style of the Phase 10 creatures and Kestrel, with personality: blinking, gill flutter, a little bob when she talks, a curious tilt as Kestrel approaches.
- **Where:** first at **the first gear gate**, the dark east cliff in Sunlit Shallows that needs the dive light (Colin described "the first block in your path where you need a piece of equipment, the brighter lamp"; he also mentioned the first winch that lets the sub through, the Kelp Forest boom, which can be a later spot). Then at other key places: each new zone's entrance and outside the major sites. She moves on as the story moves (she isn't in every spot at once).
- **How she helps:** only when Kestrel swims up to her (a Talk action offered by the control helper). She never calls out or follows you. One or two gentle lines, hinting rather than ordering ("I heard something clicking in the kelp..."). The hint is chosen from where the player really is in the progression (the [progression audit](phase-12-progression-audit.md) lists the gates and order). A soft chirp when she speaks.
- **Save:** optional new fields only (for example which of her spots you've met), with safe defaults.
- Not decided yet (the session asks Colin, or picks a sensible default and says so): the full list of her spots and the hint wording for each stage.

## Phase 19: combat inside the wrecks. First section built and merged (PR #47, with the Corvina scan point moved by her stern); more sections and tuning wait for Colin's playtesting.

**Built (Nov 22, 2026):** the Corvina's engine room, the Rivet driver RD-1, the rust tick, the weld drone and the hull keeper. Also bracing and ducking, safe lamps, a gentle blackout, warning sounds, and the Shoot action and touch button. See [the Phase 19 notes](phase-19-wreck-combat.md) and PROGRESS.md.
- **Still to do after Colin plays it:**
  - tune by feel: damage, timings, the perfect-brace window, the soft aim;
  - decide how many more sections, and in which wrecks (the Fulmar is next in line);
  - decide whether the keeper becomes a Corvina climax;
  - decide whether a gamepad button should also brace.

The open questions below were answered at the start of the session (see "Colin's decisions").

**Session prompt:** [`docs/prompts/phase-19-wreck-combat.md`](prompts/phase-19-wreck-combat.md). Probably more than one session: the first builds the weapon, two or three enemy types and one infested section of a wreck to play, then Colin plays it before more is built.

- **Where:** on foot in dry wreck interiors (`src/interior/`), starting with one section of the Corvina or the Fulmar. Not while swimming; the shallows and the sanctum stay combat-free.
- **Enemies:** small mechanical robots, drones and creatures made of rust and wreckage that infest parts of the wrecks, with a story reason (for example the wrecks' old automated systems, still running, or salvage machines gone wrong). Never the sea's wildlife. Each type has its own moves and telegraphs them clearly. First ideas to offer Colin: a skittering rust crawler that lunges, a hovering weld drone that charges up a beam, a heavy shielded sentinel that is only open after it attacks.
- **Fighting:** reading moves and timing. Shoot, plus a way to defend: a block or brace, ducking, and cover (crates and bulkheads). Ori is the reference for feel only; nothing is copied.
- **The weapon:** new gear that mounts visibly on the suit (shoulder or forearm) and changes Kestrel's silhouette, growing from the harpoon's design (DESIGN.md's Crest diver notes). Earned through the usual blueprint and Workshop path, with a major `grant()` reward. Its effects use the base kit palette (lime, gold, red), never Choir colours.
- **Controls:** a Shoot action in `bindings.ts` (keyboard, pad, and one touch button shown once the weapon is owned), plus whatever the defence needs.
- **Losing:** not punishing. Kestrel blacks out and wakes at the wreck's entrance or the last safe platform, keeping everything.
- **Sound:** every enemy move gets an audible telegraph (danger first in the mix, per Phase 16).
- **Open questions for Colin, early in the session:** what the weapon is and is called; how Kestrel's health works indoors (reuse suit integrity or something new); whether cleared rooms stay cleared or refill when you come back; how many infested sections, and in which wrecks.

## Phase 20: the creature collection book and the hatching moment. **Built in Session A** (pull request; see PROGRESS.md). Design answered: see "Colin's decisions (Nov 22, 2026)".

**Done:** the Book tab, the hatching reveal scaled by rarity, naming (a suggestion kept with one tap, or typed), creature cards, and rare eggs and decorations for finished rows and pages. Choices the session made (Colin can change them): a row is every colour of one glow pattern (it gives a decoration); a page is all 12 kinds (a radiant rare egg); name suggestions are better mixed, and creatures kept before keep their old names. The original brief follows.

**Why:** breeding already has real depth: four colours per species (the fourth only from breeding), three glow patterns (the third only from breeding), and radiant glow that runs in families (`src/game/traits.ts`). But the player rarely sees it. This phase makes rarity visible and every hatching exciting. It is the biggest visible win for the least work.

- **A collection book** (a new tab in the Field kit, or its own screen).
  - A page per species, with a grid of every colour × pattern, and radiant shown as a gold frame.
  - Kinds you haven't raised show as dark silhouettes marked "???", like unfound gear in the Kit tab.
  - Rare ones (the fourth colour, the third pattern, radiant) are marked as rare.
  - Each kind shows where it came from: wild, bred, and which generation.
  - Completing a row (every colour of a pattern, say) gives a small reward card.
- **The hatching moment.**
  - An egg cracks with a short reveal at the Hatchery: a wobble, light through the shell, the baby tumbling out.
  - The reveal scales with rarity: an ordinary baby gets a minor sparkle; a first-ever colour or pattern, or a radiant baby, gets a notable or major reward card (Phase 14 tiers) and a new page lighting up in the book.
  - The player names it then and there (names are derived from ids today; a chosen name would be a new optional save field).
- **Creature cards.** Tapping a creature in a tank (or in the book) shows a card with its portrait, name, parents, generation, traits and how content it is.
- **Open questions for Colin:**
  - a tab in the Field kit, or its own screen at the base;
  - whether players choose names (or keep the generated ones);
  - what completing a row or a page gives (materials, a decoration, a rare egg).

## Phase 21: care that pays, a breeding planner, and requests. **Built in Session A, with room for more creatures** (pull request; see PROGRESS.md). Design answered: see "Colin's decisions (Nov 22, 2026)".

**Done:** contentment, hand-feeding and recognising Kestrel, the care bonus (×1 to ×2 on rare results, shown in the planner), the breeding planner, Linnea's requests, restocking the reef, tank extensions (4 → 6, 8 → 12), the reserve, the display aquarium (20), sort/filter/move/care for all, decorations, and living tanks (wakes, surfacing, caustics, sand). Choices the session made (Colin can change them):
- **Requests are shown, not given away:** bring the creature to Linnea in the jar and talk to her; you keep it. She opens two requests once something has been bred, and her third pays the display aquarium plans.
- **The display aquarium is a refit** of an extended Grand tank (DR-1 kit), not a new base piece, so it uses the Grand tank's room.
- **The reserve is part of the Hatchery** (opens once one is built, holds 30).
- **Hand-feeding is free** (a treat, about once a minute per creature); it builds a bond that fades over about half an hour.
- **Done (Nov 23, 2026):** generated painted backdrops for every tank interior (`src/art/tanks/{bare,coral,kelp,grass,bladder,lumen}.webp`, wired via `src/art/tankArt.ts` and `HabitatWater.setTheme()`, logged in `docs/art/SOURCES.md`, with `?art=procedural` fallback).

The original brief follows.

**Why:** give breeding a rhythm and a reason, the way Dave the Diver's farm and orders keep you coming back, without copying them.

- **Contentment you can see:** each creature shows how happy it is (fed, clean water, the right plants, tank mates it likes, room to swim), with small behaviours: playful when content, sluggish when not. Content creatures breed better, and **rare results are more likely in a well-kept tank.** That makes care pay off directly, the fourth pillar.
- **Hand-feeding and interaction:** feed a creature by hand at the glass; creatures you tend often recognise Kestrel and swim to him.
- **A breeding planner** at the Hatchery: pick two parents and see the odds ("about 1 in 5 for a new pattern; radiant runs in this family").
- **Requests:** Linnea, the Kestrel radio or a passing research contact asks for a specific creature ("a moss-coloured ray with a ring glow"), each with a reward. A short list refreshes over play time. This gives purpose between story beats.
- **Restocking the reef:** releasing a bred creature can make its colour or pattern turn up in the wild later, so your work shows in the world.
- **Open questions for Colin:**
  - who gives the requests (Linnea, a radio voice, a new character);
  - what they reward (materials, rare eggs, decorations, blueprints);
  - how strongly care should change the odds;
  - whether requests have time limits (suggested: none, to stay cozy).

## Phase 22: more ways to be rare. **Built in Session B** (merged, PR #51; see PROGRESS.md). Design answered: see "Colin's decisions (Nov 22, 2026)".

**Done:** size (tiny, giant), two new fin or shell shapes per species, heirloom lines (from the 4th generation), tiered rarity (uncommon 1 in 8, rare 1 in 25, heirloom 1 in 100, Choir-touched 1 in 150; great care doubles each), the book's rare forms row, planner odds, and two new species with their own rare forms: the kiln eel (trench floor) and the chime seahorse (the sanctum's antechamber). Choices the session made (Colin can change them):
- tiny and giant are looks only (no change to what a creature makes);
- the uncommon shape and sizes also turn up in the wild; the rare shape, heirlooms and the Choir's light only from breeding;
- every size and shape of a species gives a tank decoration;
- the kiln eel makes brass and the chime seahorse grows glowing blooms;
- no creature is "bred only" as a whole species (both new species have wild founders).
- **Not done:** painted textures for the creature rigs (no image generator in this session; prompts are ready in `docs/art/prompts/phases-22-23-creatures.md`).

The original brief follows.

**Why:** Colin wants more rare and unique creatures possible. Today rarity is colour, pattern and radiance.

- **New inherited traits** so creatures look unique, not just recoloured:
  - **size:** the occasional tiny or giant one;
  - **fin or shell shape:** two or three per species;
  - **markings:** spots, stripes or freckles;
  - **heirloom lines:** a trait that only appears after several generations of careful breeding (generation 4+), as a long-term goal.
- **Possibly new species** found deeper or later (the trench, the sanctum's edge), each with its own rare forms, and perhaps a few creatures that can only be bred, never caught.
- **Art:** with the art rule relaxed (Nov 22, 2026), the creatures can get painted textures and new generated detail on their jointed code rigs, so the rare forms look special.
- **Open questions for Colin:**
  - which new traits matter most to him;
  - whether to add species (how many, and where);
  - how rare "rare" should feel (one in ten hatchings, one in fifty).

## Phase 23: creatures and the Choir. **Built in Session B** (merged, PR #51; see PROGRESS.md). Design answered: see "Colin's decisions (Nov 22, 2026)".

**Done:** Choir-touched creatures (after contact, 1 in 150, in the Choir's cyan, violet and magenta), the Choir singing back every pattern in your book in your creatures' colours, four tiers of richness (colours, circling lights, harmony, a held chord, sparkles and shimmers) and a special line for an outstanding collection, and the optional jar companion with its own moment. Choices the session made (Colin can change them):
- after first contact the plinth in the heart lets you **sing with the Choir again** (no gifts, no credits), so a later collection, Choir-touched creatures and a companion can still be heard;
- only a creature raised at the base can be a companion (not a fresh wild catch);
- the outstanding line needs 6+ species, 30+ kinds and an heirloom or Choir-touched one (or 10+ rare kinds).
- **Not done:** "the Choir's requests after the ending" (legendary lines it asks to see). It was an idea in the brief, not one of Colin's decisions; it could follow Linnea's requests later.

The original brief follows.

**Why:** tie the creature collection into the story's climax, so the ending is personal to each player.

- **The Choir's song is built from your collection.** At first contact (`src/ui/contact.ts`), the more varied and rare the creatures you've raised, the richer the Choir's answer looks and sounds. It already sings back the patterns of every creature you raised; this deepens that.
- **A companion in the sanctum:** bring a creature you raised (in the jar) into the heart, and it answers the Choir too.
- **Choir-touched creatures:** after contact, a creature can very rarely hatch carrying the Choir's light: the rarest thing in the game, and the reason to keep breeding after the credits.
- **The Choir's requests after the ending:** legendary lines it asks to see, as an endgame.
- **Open questions for Colin:**
  - **the colour rule:** may Choir-touched creatures carry cyan, violet or magenta (the one exception, because the Choir touched them), or should they show its light another way (a shimmer, an aura)?
  - how much the ending should change with the collection (a little colour and sound, or new moments);
  - whether a companion creature is required, optional, or a bonus.

## Phase 24: premium polish. Not built.

**Why:** the things that make a game feel finished and expensive.

- **First impressions:** a short opening scene (the Kestrel buoy, the first dive), and a proper title screen.
- **Moving through the world:** zone name cards when entering a new area, smoother transitions between zones and into interiors, and a music layer that rises in fights (Phase 19) and falls away after.
- **Photo mode:** freeze the game, move the camera, hide the interface, add a frame. This suits a game this good-looking, especially with rare creatures.
- **Comfort and reach:**
  - several save slots;
  - subtitles or captions for important sounds;
  - a colour-blind option for enemy warnings;
  - controller rumble in combat;
  - the key remapping screen (already queued in "Later", item 6).
- **Already planned in "Later"** (keep them; design with Colin): maps that fill in (5), a goal board (4), songs on the resonator (1), a climax at each major site (2), movement flow (3).
- **For Steam later:** a desktop build (deferred until now), achievements, cloud saves.
- **Open questions for Colin:**
  - what the opening should show;
  - which comfort features matter most;
  - when Steam becomes a real target.

## Suggested order (Colin agreed in principle, Nov 22, 2026)

1. Phase 20: the collection book and the hatching moment.
2. Phase 21: care that pays, the breeding planner, requests.
3. Phases 22 and 23: new rare traits and Choir-touched creatures, tied into the ending.
4. Phase 24: premium polish.
5. Combat (Phase 19) gets more sections and tuning whenever Colin is ready to playtest; it can slot in between any of these.

**Update (Colin, Nov 22, 2026): Phases 20–23 are built in two sessions, with every design question already answered** (see "Colin's decisions (Nov 22, 2026)"), so each session can start building after a quick look at a mock-up:
- **Session A: Phases 20 and 21, plus room for more creatures. Built (pull request, Nov 22, 2026).**
  - The collection book tab, the hatching moment, naming and creature cards.
  - Contentment, hand-feeding, the breeding planner, Linnea's requests and restocking the reef.
  - Upgradeable tanks, the creature reserve and the display aquarium.
  - Panels that sort, filter, move and "care for all".
  - Living tanks: natural swimming with wakes, ripples and bubbles when creatures surface, and richer tank art (generated images allowed). If Session A runs long, this part can move to Session B.
  - Prompt: [`prompts/phases-20-21-creature-care.md`](prompts/phases-20-21-creature-care.md).
- **Session B: Phases 22 and 23. Built and merged (PR #51, Nov 22, 2026).**
  - Size, shape and heirloom traits and the tiered rarity.
  - The two new species.
  - Choir-touched creatures.
  - The richer ending and the optional companion.
  - Prompt: [`prompts/phases-22-23-rarity-and-choir.md`](prompts/phases-22-23-rarity-and-choir.md).

  Session B builds on Session A (the book and the care odds), so A comes first.

## Pacing (Nov 27, 2026): **built** (Colin chose all five proposals)

From the pacing model and audit ([`pacing-audit.md`](pacing-audit.md), [`scripts/pacing-model.mjs`](../scripts/pacing-model.mjs)):
- Four kelp blueprints now need a later scan: DR-2 welder (`wshelf`), AR-1 air relay (`corvina`), TH-3 dash (`race`), echo visor (`hidden`).
- Three shelf blueprints now need the trench: recompression room, KS-1 habitat pod, KS-1 sonar dome.
- The plate press makes 0.75 plating a minute (was 0.5). A one-time tip suggests a second press when plating holds up KS-1 or Workshop gear.
- A tip to start breeding early appears when the Creature room is first finished.
- Resin is unchanged.

**Next:** Colin plays the kelp forest and the shelf to feel it. The wreck shelf still lists 15 optional blueprints, spread over its sites.

## Beyond Earth: the Choir's ship and Europa (planned with Colin, Nov 27, 2026). **Built** (see PROGRESS.md): the hints, the Petrel's five stages, the launch, Europa's three biomes, the floe ray, the kin, the painted art, and the supply line (Nov 28).

**Built in the second session (Nov 27, 2026): the launch and Europa's landing site** (see PROGRESS.md). Colin's choices for it:
- **Coming along:** Kestrel's gear, KD-1 and Linnea. **KS-1 stays home:** Europa gets a new way of getting around, to design with Colin (it is also what gets past the thick-ice wall to biomes 2 and 3).
- **Europa's glow:** icy white and pale blue-green.
- **Base pieces:** only Europa pieces work there, and they are **discovered after arriving** (built: glyphs in the ice that the Petrel's core reads; the Brine still and the Air bell, welded onto the hab by KD-1).

**Built in the third session (Nov 27, 2026): the floe ray and biome 2, the floe field** (see PROGRESS.md). Colin's choices: **a creature to ride, the floe ray, befriended in the wild** (not an ice-crawler: Europa must not need an ice roof everywhere, and Kestrel can **surface through broken ice** floating on open water); **organic gear for it, like KS-1's modules, unlocked gradually** (saddle and pouch, air bladder, ice-breaker crest, glow gland); and the floe field in the same session.

**Built in the fourth session (Nov 27, 2026): biome 3, the warm deep, and the Choir's kin** (see PROGRESS.md). Colin's choices: a **hydrothermal deep**; meeting the kin is a **call-and-answer song, and they need help** (the vents are going cold: rekindle three, the far two with vent ore carried from Earth). Restored, they leave a gate between the hab and the hearth, and promise to show the way onward "when you are ready".

**Art (Nov 28, 2026):** Colin's painted Petrel works, platform and five ship stages are in the game, and so is all of Europa's art from [`art/prompts/petrel.md`](art/prompts/petrel.md) section 4: each zone's background, midground and foreground, the sky and Jupiter, the objects, materials and creatures (the floe ray with its gear as overlays), the kin, the voyage paintings and the works room props. New Europa images go through `scripts/prep-europa-art.py` (see the handoff). **Saved for later:** the crystal caverns biome.

**Earth scenery polish (Nov 28, 2026):** the code fixes are done (see PROGRESS). Colin's paintings from [`art/prompts/earth-polish.md`](art/prompts/earth-polish.md) are in, and the trench walls are fixed. New Earth plates go through `scripts/prep-earth-art.py`.

**Saved for later (Colin, Nov 27, 2026): a crystal caverns biome.** Caves inside the ice shelf, full of glowing crystal, where the kin's song echoes. It was the other choice for biome 3; Colin wants to keep it for a later biome. It could be where the kin show the way onward.

**The supply line (built Nov 28, 2026).** A cargo pod shuttles on its own between the Petrel's platform and the hab, so Kestrel never flies it:
- Ordered at the hab's console from the Earth base's storage, it lands down the bore shaft 4 minutes later, into a crate the far vents draw on.
- It carries 10 kg, enlarged with Europa materials to 20, then 36.
- The pacing check before it is in [`pacing-audit.md`](pacing-audit.md) (Europa).

**Europa as big as Earth (Colin, Nov 28, 2026).** The pacing model put Europa at about 45–50 minutes for an efficient player, against 4¼ to 6⅓ hours for Earth. Colin wants Europa **as big as Earth: 4+ hours**. His choices for the cold tank: it lives at the hab (learned from a glyph), young are caught in the specimen jar, and grown creatures make Europa's materials. Europa's materials are now carried in the dive bag and unloaded at the hab, like on Earth.

Proposed phases (each one or more sessions; check the order with Colin):
1. **Built (Nov 28):** carrying in the dive bag; the cold tank (catch, grow, make, breed), with a full-screen view like Earth's sanctuary tank.
2. **Cold-tank care, like Earth's:**
   - feeding and comfort (**built Nov 28**: fed, cold and company);
   - traits worth breeding for (**built Nov 28**: frost-blue, sea-green, radiant);
   - **floe ray calves** (**built Nov 28**: a ray pen; courting a wild ray; the calf grows into a pack ray that carries 12 kg);
   - Linnea's requests on Europa (**built Nov 28**: seven wishes, each paying Europa materials);
   - letting a creature go from the cold or warm tank to free a place, and Europa's creatures in the Field kit's Collection tab (**built Dec 4**, Colin's playtest).

   **Phase 2 is done.**
**The Europa base (Colin, Nov 28, 2026).** The fittings must sit inside a real base, not hang on struts. Colin chose a grid build mode like Earth's, walkable interiors, the ray pen in a moon-pool room, and prompts for him to paint. **Stage 1 is built:** the grid, five pieces (corridor, workshop, greenhouse, tank room, moon pool), the planner on the console, and the rooms' outsides. **Stage 2 is built:** walking inside, with each fitting in its room. **Stage 3, his hull paintings, is in** ([prompts](art/prompts/europa-base.md)). His interior paintings are in too (Nov 29). **Earth's base has the same variety now:** six painted wall families and three floors (Nov 29). Linnea's painted jar is next ([prompt](art/prompts/europa-interiors.md)).

3. **A Europa production chain (built Nov 28):** the rime kiln, frond loom and brine press make ice glass, frost weave and salt bricks; the parts build the frond garden, rime crib and salt pan (materials by themselves) and the cold tank extension (10 creatures). 
4. **Biome 4, the crystal caverns (built Nov 29):** past the last floe, caves in the ice where the kin's song echoes. Their song sings the mouth open; tunes on glyphs open two more seals (swim through the singing crystals in order); song shards, the bellwing (into the cold tank, makes shards), the crystal resonator (a gate from the hab), and the kin's memory, which points to the plumes. The caverns are painted (Nov 29; [prompts](art/prompts/europa-caverns.md)).
5. **Biome 5, the plume fields (built Nov 29):** past the caverns' Memory chamber, vents erupting in turn under thin ice, throwing plumes up through fissures into space; the landing beacon, a second landing site (the Petrel hops between it and the hab); and the oldest glyph, how the Choir left Europa. Paintings next for Colin ([prompts](art/prompts/europa-plumes.md)). **The animals' loop is built (Nov 29):** every Europa creature makes a product only it makes, and the gear onward is grown from them (frost scales, horn lenses, krill oil, song shards, and the warm tank's vent pearls and kindling cores for heat plating past the great plume; [prompts](art/prompts/europa-animals.md)).
6. **The supply line both ways (built Nov 29):** the pod goes home with Europa's goods for two Earth recipes (a suit lining for more air, a bag frame for a bigger bag, both worlds), and the Petrel works winds copper coils that only Earth can make, for Europa's warm tank extension and coil-heated workshops.
7. **Europa's ending (built Nov 29):** Colin chose "carry the song home", a big build, credits and then play carries on, with Linnea, KD-1, the floe ray and the Choir. After the oldest glyph, the kin ask Kestrel to carry their song to the Choir; the core draws the **song crystal SC-1** (stores, parts, two of every animal product and three of Earth's copper coils). KD-1 builds it beside the base; the plated floe ray carries it into the great plume, which throws the song toward Earth; in the Choir's chamber the Choir answers, Linnea has the last word, the credits roll and play carries on. Colin's paintings are in ([prompts](art/prompts/europa-ending.md)). **Europa's seven phases are all built.** Next: Colin plays it end to end and tunes the costs and pacing.

The pacing model (`scripts/pacing-europa.mjs`) should grow with each phase, so the hours are measured, not guessed.

**Built in the first session (Nov 27, 2026), with Colin's choices:** the ship is named **the Petrel** (Colin chose a bird name, like Kestrel, Corvina and Fulmar); the five stages and their creatures are as proposed below; the launch platform floats at the surface just east of the base. All art is drawn by code for now: the prompts for Colin to make painted versions in Gemini are in [`art/prompts/petrel.md`](art/prompts/petrel.md). **Next:** Colin plays it and tunes the costs; then the launch and the arrival shot.

**The problem it solves.** Once a base has many happy creatures, material counts keep climbing and there is nothing left to build. Satisfactory has its space elevator and Subnautica its escape rocket. Fathomlight needs a big project that keeps using what the base makes. Colin compared ideas from Claude, GPT and Gemini (Nov 26–27, 2026) and chose the plan below.

### Colin's decisions (Nov 27, 2026)

- **The art style is Victorian watercolor.** It grew naturally in recent art passes and Colin likes it: riveted gunmetal, brass bands and fittings, dark ink outlines, gauges, warm amber portholes and lamps, a soft watercolor-and-gouache wash (see `src/art/base/` and `src/art/kestrel/`). Keep it for everything new, the ship and Europa included.
- **First contact is not the ending. It is the beginning of the next stage.** After first contact the Choir shows Kestrel where its kin are still singing: an ocean under the ice of Europa. (The Choir has lived below "for a very long time"; it came from out there.)
- **The destination is Europa**, a moon with a liquid ocean under its ice. So the next stage is still an ocean game.
- **The story thrill of leaving Earth matters most** (more than simply having stranger creatures). Put the effort into the launch, the arrival, the ice and meeting the Choir's kin.
- **Each creature's biology gives the ship a system** (an idea from GPT that Colin likes best). Creature care becomes the launch program.
- **The ship uses the materials the base already makes** (kelp fibre, copper, scrap, brass and the rest). A **new base piece converts raw materials into ship parts.**
- **Travel back to Earth is allowed, but each trip costs Europa resources.** Europa resources may also be what **upgrades the supply line from Earth.** So each world's production pays for access to the other.
- **Europa has its own base with new pieces in its own tone.** Once Earth's building area is full, it is fun to start again with new pieces, and to build differently with what you learned on Earth.
- **Three Europa biomes** is the sweet spot.
- **Europa creatures can't survive in Earth water**: it is too warm for them; they need the cold.
- **Ice-themed gear with Choir-touched elements** for Europa.

### The story, in short

1. First contact in the sanctum. The Choir answers and shows a memory: a frozen moon, an ocean under it, its kin still singing.
2. Kestrel builds a ship in stages, on a launch platform at the surface: Kestrel hardware outside, a Choir core grown in the sanctum at its heart.
3. Launch. The first game's credits can roll as the ship arrives above Europa's ice: a satisfying close with the door left open.
4. On Europa: down through the ice, a lonely landing site, then three biomes that build from eerie to wonder to awe, ending with the Choir's kin.

**Plant the seeds now** (small, cheap, any session): hints in the Earth ocean that the Choir came from elsewhere. For example: something in the sanctum that looks like it fell from the sky; a signal fragment that points up instead of down; a star pattern hidden in the Choir's song; perhaps a curious line from Linnea. Ask Colin which.

### Part 1: building the ship on Earth (the material sink)

- **A ship-parts piece** (name to decide; it needs a stencil code like the others, for example `SW-1`). It takes raw materials from storage by conveyor, as the presses do, and turns them into ship parts, which go up to the launch platform. Fits the collar, power and line rules like any other piece.
- **The launch platform** floats at the surface above the home base, so the ship grows in the sky view (day and night, weather and seagulls are already there) every time Kestrel comes up for air.
- **Five stages, each a ship system made from creatures' work.** A first proposal (Colin to confirm or change):

| Stage | Ship system | Creatures whose materials it needs | Ship part made by the new piece |
| --- | --- | --- | --- |
| 1 | Frame and launch platform | Tinker crab (scrap), Dapple ray (copper) | Girders and hull plating |
| 2 | Heat shield and engine bells | Kiln eel (brass), Cinder snail (vent ore) | Heat tiles |
| 3 | Life support (an air garden) | Puffcap (kelp fibre), Lantern shrimp (lumen moss) | Air cartridges |
| 4 | Navigation and viewports | Glowfin (quartz) | Lenses and star charts |
| 5 | The Choir core | Chime seahorse (glowing blooms), plus a Choir-touched egg | The core housing |

- **Components and milestones, not just counts.** Each stage also needs something you must go and get or breed (a heirloom line, a Choir-touched egg, a part salvaged from a wreck), so it never turns into waiting for counters.
- **Costs fit Fathomlight's economy.** Tune each stage to a few hours of a well-run base at real production rates (scrap trickles in at about one a minute in the shallows), not Satisfactory-sized numbers.
- **Every stage pays off at once** with a Phase 14 reward ceremony and something usable. Ideas: the platform as a surface landmark; heat lining for Kestrel's suit near the vents; more air from the air garden; a sonar or map upgrade from navigation; the launch.

### Part 2: Europa

- **Arrival.** The ship lands on the ice; Kestrel goes down through it into a black ocean. The landed ship becomes the first piece of the Europa base.
- **Three biomes** (proposal): **under the ice ceiling** (an upside-down world of hanging ice and brine channels; eerie and lonely), **a frozen crystal forest** (cold-water life; wonder), and **the warm-cold boundary by the deep vents** where the Choir's kin sing (awe). Keep a mood ladder like Earth's, so it's not a scarier copy of the ocean.
- **Creatures that need the cold.** They live in Europa tanks only, because Earth water is too warm. Their care, breeding and production reuse the Earth systems.
- **A Europa base with new pieces** in Europa's tone: Victorian watercolor still, with frost, enamel and insulation, and Choir light in the ice. A fresh building area.
- **Europa materials** (new) go into Europa's pieces and gear, the fuel for trips home, and upgrades to the supply line from Earth.
- **The supply line.** Earth keeps shipping what it makes to Europa, so the home base, its tanks and its conveyors keep their job. Europa materials raise how much it can carry.
- **Ice gear with Choir-touched elements**, for example a thermal suit lining, a tool to cut or melt through ice, and something resonant made of Choir ice.
- **Never stranded (a rule, like the cozy shallows).** Since going home costs Europa resources, there must always be a safe, slow way to gather enough near the landing site.

### Suggested order

1. **Seeds** in the Earth ocean. **Done:** fragment 3's extra phrase (COLD · ABOVE · KIN, pointing up), fallen-star stone in the sanctum and on the heart, and the Choir's memory of the cold moon at first contact (scan `farmoon`). Linnea talks about the ship after contact.
2. **The ship on Earth:** the ship-parts piece, the launch platform, the five stages, the launch, and the arrival shot as the first game's close. This alone solves the material problem. **Done except the launch and the arrival shot.**
3. **A first Europa slice:** the landing site, the first biome, a few base pieces, two or three cold creatures, and the trip home. **Done** (with the launch and the arrival).
4. **The rest of Europa:** biomes two and three, the Choir's kin, supply line upgrades, more creatures and gear.

### Open questions for Colin

- ~~The ship's name, and the name of the ship-parts piece.~~ The Petrel, and the Petrel works PW-1 (Colin chose bird names; both easy to rename).
- Is Europa part of the first Steam release, or an expansion after it?
- What comes along from Earth: KS-1, the drone KD-1, Kestrel's gear? Does Linnea come?
- Can a cold creature ever be brought back to Earth (for example in a chilled tank), and can Europa creatures breed with Earth ones?
- Europa's colour rule. On Earth, creature glow is warm, and cyan, violet and magenta are the Choir's. What does Europa's own life glow in?
- Which seeds to plant in the Earth ocean.
- Do Earth base pieces work on Europa at all, or only Europa pieces (for example, because Earth hardware cracks in the cold)?

## Later: needs a design pass with Colin first

These came from comparing Fathomlight with Ocarina of Time, Ori and the Will of the Wisps, Hearthstone and Satisfactory. Colin likes all of them. Design each with him before building.

1. **Songs Kestrel can play (the Ocarina idea): done** (Nov 30, 2026; see PROGRESS.md, `src/game/songs.ts`, `src/ui/resonatorBar.ts`). The story is about learning the Choir's light language, and the resonator exists. Decoded fragments could become songs played on it with a short input phrase. The contact scene in `src/ui/contact.ts` already does call and response. Possible songs:
   - call a grown creature to you;
   - calm a predator;
   - open the Choir gate home;
   - wake a dormant structure.

   Open questions: how many songs, how they're input on touch, keyboard and pad, and which existing gates they replace or add to. This is the biggest idea on the list and the strongest fit with the story.
2. **A climax at each major site (Zelda's bosses, Ori's escape sequences), without combat: done** (Nov 30, 2026; see PROGRESS.md, `src/game/climaxes.ts`). (Update after Phase 16: Colin now allows combat inside wrecks, Phase 19, so a wreck's climax could be a fight; open-water climaxes stay combat-free.) Each major site currently ends with a blueprint in a room. Possible set pieces:
   - the Corvina flooding while you climb out;
   - the trench stalker hunting you while you find the way;
   - a collapsing vent field.

   This turns "danger with depth" into something you feel. Open questions: whether failing costs anything, and how to keep the shallows cozy.
3. **Movement flow (Ori): done** (Nov 30, 2026; see PROGRESS.md, `src/actors/diver.ts`, `src/main.ts`). Let abilities chain into each other:
   - dash out of a grapple;
   - boost off kelp or hull plates;
   - keep momentum through currents.

   Add trails and small flourishes when abilities are used. The swimming rig and physics are in `src/actors/diver.ts`. Keep world positions stable.
4. **Goals you can see (Satisfactory's milestones, Hearthstone's quests): done** (Nov 30, 2026; `src/game/achievements.ts`, Field kit → Goals; production rates in `src/ui/rates.ts`). A goal board at the base with goals like "Grow a tinker crab", "Power the base to 40 W" or "Find 3 whorls", each with a small reward that uses the Phase 14 cards. Add Satisfactory-style production graphs for large bases.
5. **Maps that fill in as you explore each major site,** like Zelda's dungeon maps. They could hang off the existing zone map.
6. **Quality of life already queued:**
   - a key remapping screen (the storage in `bindings.ts` exists);
   - gamepad buttons that dismiss reward cards (today they close by themselves);
   - tuning drill-lode yields from a real economy run.
