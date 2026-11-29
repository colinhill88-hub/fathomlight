# Image-generation prompts: inside the Europa base (Nov 28, 2026)

**Status:** the first nine are **made and in the game** (Colin, Nov 29, 2026). Linnea's jar (section 3) is next.

**Why:** Kestrel walks inside the Europa base now (stage 2). Its rooms use Earth's riveted wall, tinted. These paintings give each room its own look. **The code is already wired for them** (`src/interior/europaBaseLevel.ts`): drop the files in and they replace the drawn versions. They go through `scripts/prep-europa-art.py`, as before.

**Style line** (add to every prompt): *Victorian watercolor and gouache illustration, soft hand-painted texture, dark ink outlines, riveted gunmetal, brass and dark wood, warm amber lamplight against the cold of Europa's ice outside, original design, not in the style of any existing game or film, straight-on side view, no perspective.*

## 1. Back walls (six paintings)

Each room's back wall is built from **one painting per cell, repeated side by side** (a 2-wide room shows it twice; the hab, 3 wide and 2 tall, shows it six times). So:
- **Size:** 7:4, for example **1792 × 1024**. The game sizes it down.
- **It must repeat seamlessly left to right:** whatever leaves the right edge comes back in at the left edge (pipes, rails and panel seams line up).
- **Back wall only, edge to edge, full frame.** No floor, no ceiling, no people, no text, and no foreground objects; Kestrel walks in front of it.
- **The bottom 15% is plain** (skirting and floor shadow), because the deck sits there. **Keep the middle fairly calm**, because the fittings (kiln, tank and so on) stand in front of it.

Save as `src/art/europa/inside_<room>.webp`:

| File | Prompt |
| --- | --- |
| `inside_hab` | *The inside wall of a cosy brass-and-wood ship's cabin hanging under ice: riveted gunmetal plates with dark wood panelling below, a round porthole showing dark blue ice-water, a small shelf of books and jars, a brass pressure gauge, pipes running along the top, warm amber lamplight.* |
| `inside_corridor` | *The inside wall of a narrow pressurised tube corridor: curved riveted gunmetal ribs, a bundle of brass and copper pipes along the top and bottom, a small round porthole onto dark ice-water, a little frost in the seams.* |
| `inside_workshop` | *The inside wall of a cramped workshop: soot-darkened riveted plates, a rack of tongs, hammers and files on hooks, a chalk-scrawled slate of strange glyph sketches, coiled brass tubing, a warm forge glow from below.* |
| `inside_greenhouse` | *The inside wall of a small greenhouse: tall glass panes in a brass lattice with frost and dark ice-water beyond, pale glassy frost-fronds in hanging woven trays, soft green-white grow lamps, water drops on the glass.* |
| `inside_tankroom` | *The inside wall of a cold aquarium room: frosted riveted plates, thick insulated pipes wrapped in canvas, blue-faced brass gauges and a valve wheel, rime crystals growing in the corners, cold pale-blue light.* |
| `inside_moonpool` | *The inside wall of a wet, cold dive room: riveted plates glistening with damp, coiled ropes and a hanging net on hooks, a brass diving lamp, a row of hooks with harness straps, a little ice in the seams, blue-green light reflected up from water.* |

## 2. Props (three paintings, isolated on pure white)

| File | Size | Prompt |
| --- | --- | --- |
| `prop_console` | 3:2 | *A Victorian brass-and-mahogany control console desk seen from the side and slightly front: a glowing green round screen, rows of brass levers and dials, a speaking tube, a little stack of papers. Isolated on pure white.* |
| `prop_bunk` | 2:1 | *A narrow fold-down ship's bunk on brass chains against nothing, with a patchwork quilt, a small pillow and a reading lamp clipped to it. Side view. Isolated on pure white.* |
| `prop_hatch` | 4:1 | *A moon-pool hatch in a ship's floor, seen exactly from the side: a wide, low brass rim around dark blue-green water, short brass railings on each side, a coiled rope beside it. Isolated on pure white.* |

## 3. Linnea's jar (Colin, Nov 29, 2026: "Yes I want the axolotl painted too")

**`src/art/europa/prop_jar.webp`**, about 3:4, **isolated on pure white**. It stands on the floor upstairs in the hab, in place of the drawn jar. Match Linnea's painted head (`src/art/creatures/linnea.webp`): warm coral-peach skin, a soft blush on the cheek, big glossy brown eyes, a cream belly and a gentle smile.

> *A tall, rounded glass specimen jar full of clear, faintly blue water, standing on a small brass tripod stand with a brass screw lid and a little brass name plate, a few pebbles and a sprig of pale water-weed at the bottom. Inside, a small, friendly axolotl floats curled toward the viewer: warm coral-peach skin, three feathery deeper-coral gill fronds on each side of her head, big glossy brown eyes, a cream belly, a soft blush and a gentle smile. Side view. Isolated on pure white.* + style line

**Prep note:** the jar's water is pale, so it isn't in the prep script's `POCKETS` list. Check that the glass keeps its water after keying.

Kestrel's Earth ladders and gratings are used as they are.
