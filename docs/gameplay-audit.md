# Gameplay loop audit (Nov 29, 2026)

Colin asked for an audit of the gameplay loop from start to finish: how it feels, and where gameplay or visuals could improve. He singled out the Grand Sanctuary tank on Earth: its mini games felt superficial (the feeding one is good, the bubble toy silly), and the Habitat console he had brought into the tank needed polish.

## How this was done, and its limits

- **No full real-time playthrough.** Headless Chrome in the cloud container runs the game at about 7% of real speed (see [pacing-audit.md](pacing-audit.md)), so a ten-hour game would take days. Instead:
  - the opening, the base and the tank were played in the browser and screenshotted on a PC screen and an iPhone 14 (landscape);
  - the rules were read end to end (`src/game/*.ts`), with the pacing models ([`scripts/pacing-model.mjs`](../scripts/pacing-model.mjs), [`scripts/pacing-europa.mjs`](../scripts/pacing-europa.mjs)) for timings;
  - the code was checked for places where a reward can be farmed or a mini game is skipped by a free button.
- **What it can't judge:** feel in the hands (controls, camera, timing of fights), and how lost a first-time player gets. Colin's own play is the test for those.

## The loop, start to finish

| Act | What you do | Its new verb |
| --- | --- | --- |
| The shallows (about 45 min) | Repair KD-1, build the dome, Lab and Workshop | Collect, scan, build |
| The kelp forest | Dive light, cutter, tow line, the Creature room | Cut, tow, catch and keep creatures |
| The wreck shelf | The Corvina, the mag-boot race, the engine room | Walk in boots, fight (RD-1) |
| The trench | Depth plating, the Signal array, breeding for fragments | Breed for traits |
| The sanctum | First contact with the Choir | The song |
| The Petrel | Build the ship in five stages | Long-term building |
| Europa (5 biomes) | Hab, floe ray, the kin, the crystal caverns, the plume fields | Ride, sing to crystals, hop plumes |
| The ending | Carry the song home | — |

**What works.** Every act brings a new verb, and the story pays off what it sets up (the Choir hints, the Petrel, the kin's song). The painted art now carries the whole game in one style. The base on Earth and the hab on Europa give a reason to come home between dives. Feeding in the tank is the best small moment in the base: immediate, visible and cheap.

## Findings, most important first

### 1. Creatures: too many numbers that say the same thing

A creature has **fed, comfort, contentment, trust (bond), sickness** and a **make** meter. Its tank has **water, Harmony stars, thriving, the tonic, the filter, the trough**. Breeding odds add **care power**. Most of these are versions of "is it happy?", shown in two places (the tank's own HUD and the Habitat console), with different words.

**Built (Colin agreed):** one happiness ring per creature (contentment, already computed from the rest) and one score per tank (Harmony stars), with the details one tap deeper, in the console.

### 2. Free buttons that make the mini games pointless (partly fixed)

The tank's mini games had rewards that a free button or a spammed click gave out anyway:

- **Scrub Glass** spread algae on every visit, even with clean water, and the console's **Clean tank** button cleans for free and at once. **Fixed:** algae now shows only as much as the water is dirty, and scrubbing to 100% earns something Clean tank doesn't: the water stays clean twice as long for 10 minutes.
- **Mineral grit and shimmer spores** were free and unlimited: every bite of grit added 45% of a material, so a few clicks made materials faster than the creatures do on their own. **Fixed:** a creature takes one special treat every 90 seconds (grit now adds 30%, the shimmer tonic is capped at three minutes ahead). Kelp flakes are unchanged.
- **The bubble toy's rings** also added to a creature's next material, so dragging made materials. **Fixed:** the toy is gone (see below).
- **Pair & Breed was a shortcut. Fixed (Colin chose option 1):** Pairing two grown creatures in the tank lays an egg at once, skipping the 18-minute breeding timer, and four taps hatch it. Up to three eggs per species can be waiting. That makes the trench's "breed for the fragments" wait, and the Hatchery, close to meaningless. Options:
  1. pairing starts a courtship that lays the egg when the breeding timer is due (the dance replaces the wait without skipping it);
  2. keep instant pairing but give each pair a rest of about 18 minutes;
  3. leave it as a deliberate shortcut.

### 3. The tank's look

- **Fixed:** a gold line ran from the top-left corner to every egg (the hatch ring drew from the last point it had drawn). The treat tray stayed on screen in every tool. The algae were flat green discs that read as out-of-focus bubbles even when the glass was clean; they are now ragged smudges that only appear on dirty glass.
- **Built:** pillars under the rock bowls and silt-curtain veils over the locked wings. **Colin's call:** the creatures' size is fine; the tank will fill up. *Originally suggested:* the creatures are small against a very big scene (they're drawn at showcase scale 0.72 and the phone view is zoomed out). A gentle camera that frames the occupied part of the tank, or a slightly larger scale, would make them the stars. The rock bowls hang in open water with no supports, which reads oddly; painted ledges fixed to the back wall or rising from the floor would sit better. The locked wings are flat dark rectangles; a frosted glass pane or a painted curtain of silt would fit the style.

### 4. The Habitat console inside the tank (polished)

- On phones the drawer was squeezed between the tank's top and bottom bars: only its header and its Release button showed, and it covered the Exit button. It now runs the full height on the right, and the tank's own toolbar steps aside while it's open.
- The filter chips took three rows; they're now one row that scrolls sideways.
- "9/999" (the tank has no real limit) now reads "9 here".
- Picking a creature in the console now rings it in the tank.
- **Still worth a decision:** the console repeats the tank's Feed button and Harmony stars. Inside the tank it could drop those and keep only what the tank can't do (the roster, the jar, release, the reserve).

### 5. Pacing

The pacing models are current ([pacing-audit.md](pacing-audit.md)). The Nov 27 fixes thinned the kelp-forest unlock burst and the plate-press wait. Two waits remain:

- **The wreck shelf is still the densest stretch** (about 15 optional blueprints). It's spread out in play, but the Lab queue gets long.
- **Europa's last biomes stack several running systems** (the supply line both ways, the cold and warm tanks, the ray calves, the production chain). Each is light alone; together they can feel like chores between story beats. Folding the warm tank into the cold tank's console, or letting the supply line run on its own once upgraded, would ease it.

### 6. Smaller things

- The tank's tool hints are long sentences at the end of the toolbar; on a phone they sit off screen, past the last tool. A short line above the toolbar would be seen.

## The tank's new Play tool (built)

The bubble toy is replaced by **Play: Kestrel's lure**, a glowing brass-and-glass bob on a fine line.

- Lead it through the water (on a phone, drag it with a finger). Creatures with energy chase it. One that keeps close behind it for about two seconds has played: a happy leap, hearts, and a step up in **trust** (`bond`, 15% a time).
- Each species plays its own way: floor crawlers (crabs, snails) follow along the sand, and shy puffcaps only come to a lure that's held still.
- A creature rests for a minute after playing.
- **Why it matters:** trust was already part of the game (contentment, and the better odds of rare young from a content pair), but only the inspector's Hand-feed button raised it. Four plays now take a creature to "knows Kestrel". The tray counts who knows Kestrel and who's ready to play.
