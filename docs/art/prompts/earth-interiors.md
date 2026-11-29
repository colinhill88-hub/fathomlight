# Image-generation prompts: variety inside the Earth base (Nov 29, 2026)

**Status:** all nine are **made and in the game** (Colin, Nov 29, 2026).

**Why:** Colin: "Should we have some variety for back walls in the Earth base instead of all the same platform and wall background repeated?" Every Earth room uses one wall painting (`wall_bulkhead`) and one floor strip (`deck_grate`). These paintings give each **kind** of room its own wall and floor, the way the Europa rooms have their own.

**The code is already wired** (`src/interior/baselevel.ts`, `wallFamily` and `familyDeck`): drop the files into `src/art/interior/` and run `python3 -I scripts/prep-europa-art.py <folder>`. Anything not painted yet keeps today's wall and grating. The Europa base uses the floors too: wood in the hab, tread plate in the workshop, and wet plate by the water.

**Style line** (add to every prompt): *Victorian watercolor and gouache illustration, soft hand-painted texture, dark ink outlines, riveted charcoal-gunmetal plates with brass fittings, the cool teal light of a base on the seabed, original design, not in the style of any existing game or film, straight-on, no perspective.*

## 1. Back walls (six paintings)

Like the Europa walls: **one painting per cell, repeated along the room, with every other copy mirrored.**
- **Size:** 2:1, for example **2048 × 1024**.
- **It must repeat seamlessly left to right.**
- **Back wall only, edge to edge.** No floor, ceiling, people, text, or furniture standing in front; the machines and consoles stand in front of it.
- **Keep the top 10% and bottom 15% plain** (the ceiling beam and the deck cover them). Put the interesting things (a porthole, a shelf, a gauge cluster) in the **middle, a little off-centre**, so mirrored copies don't make a pattern.

Save as `src/art/interior/wall_<family>.webp`:

| File | Rooms | Prompt |
| --- | --- | --- |
| `wall_living` | Dome, bedroom | *The inside wall of a homely seabed habitat: charcoal riveted plates over a band of warm wooden wainscot, a round brass porthole onto blue-green water with a fish passing, a little shelf with a plant pot and a tin mug, a framed sketch of a kelp forest, a warm brass wall lamp.* |
| `wall_passage` | Corridor, junction, shaft, bracket | *The inside wall of a seabed base corridor: curved riveted gunmetal ribs, bundles of brass and copper pipes along the top, a small stencilled arrow plate, a wall-mounted emergency lamp in a cage, a small round porthole onto teal water.* |
| `wall_works` | Workshop, press, recompressor, crane, works, turbine, thermal | *The inside wall of an underwater machine shop: soot-stained riveted plates, a pegboard of spanners and wrenches, a large valve wheel, a chain hoist hook coiled on a bracket, warning-striped edges, a dented oil can on a shelf, warm work-lamp light.* |
| `wall_lab` | Lab, signal array, lantern | *The inside wall of a seabed research lab: pale riveted plates, a pinned chart of fish and kelp sketches, a brass oscilloscope with a glowing green trace, a rack of labelled specimen jars, a blackboard with sonar diagrams.* |
| `wall_stores` | Storage, sorter, filter, feeder | *The inside wall of a storeroom: riveted plates with stencilled bay numbers, wooden slatted shelves holding small crates and coils of rope, a brass manifest clipboard on a hook, a caged lamp.* |
| `wall_wet` | Creature tanks, dock, Hatchery, revive pool, farm | *The inside wall of a damp aquarium room: teal-stained riveted plates glistening with condensation, a mossy drip line, brass pipes with dripping valves, a hanging net, a round gauge reading water temperature, rippling blue-green light reflected across it.* |

## 2. Floor strips (three paintings)

They're the same format as today's grating (`deck_grate`, a thin strip).
- **Size:** **2048 × 100**, a strip about 20:1.
- **It must repeat seamlessly left to right.** Side view of the floor's top edge and its thickness only.

| File | Rooms | Prompt |
| --- | --- | --- |
| `deck_wood` | Dome, bedroom (and Europa's hab) | *A long thin strip of ship's deck seen exactly side-on: varnished oak planks laid on a riveted iron beam, brass nail heads, a worn edge.* |
| `deck_plate` | The works rooms and stores (and Europa's workshop) | *A long thin strip of diamond-pattern steel tread plate seen exactly side-on, bolted to an iron beam, a yellow-and-black hazard stripe along its lip, a little oil staining.* |
| `deck_wet` | Tanks, dock, Hatchery, revive, farm (and Europa's tank room and moon pool) | *A long thin strip of perforated brass-edged deck plate seen exactly side-on, wet and glistening, small drips falling from its underside, teal water stains.* |

## 3. A flat workbench (Colin, Nov 29, 2026)

The current workshop bench (`workshop_bench`) is painted a little from above, so its back legs show behind the front ones. That gives it depth, but it doesn't match the flat, side-on rooms around it. This replaces it.

**`src/art/interior/workshop_bench.webp`**, about **2:1** (for example 2048 × 1024), **isolated on pure white**. The game sizes it to about 260 wide and stands it on the floor.

> *A heavy Victorian workshop bench seen exactly from the side, as a flat elevation with no perspective at all: you see only its front face, so each back leg sits hidden directly behind its front leg and the bench top is a single straight edge, not a surface seen from above. A thick riveted iron frame with a scarred oak top, a bench vice clamped at the left end, a few spanners and a hand drill lying along the top edge, a row of three small drawers with brass pulls under the top, a lower shelf with a coil of rope and a tin, and riveted iron feet. Nothing in front of or behind it. Isolated on pure white.* + style line

No other pieces need repainting for this. If any other furniture looks too "3D" in the rooms, the same wording ("exactly from the side, as a flat elevation with no perspective; back legs hidden behind the front legs") will fix it.
