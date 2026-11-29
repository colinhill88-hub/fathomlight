# Image-generation prompts: Europa's animals' loop (Nov 29, 2026)

**Why:** Colin wants the loop to be "animals, generate resources, unlock gear that allows progression". Every Europa creature now makes a product only it makes, and each product grows the gear for the next stretch:
- **frost scales** (rime moths) go into the air bladder;
- **horn lenses** (glasshorns) go into the glow gland;
- **krill oil** (lantern krill) grows the calf fast;
- **song shards** now come only from bellwings;
- **vent pearls** (the new **vent snail**) and **kindling cores** (the new **hearth eel**) go into **heat plating**, the only way past the great plume.

The two new creatures live in a new **warm tank**.

**The code is already wired.** Everything below is code-drawn until the paintings arrive. Put the files in `src/art/europa/` and run `python3 -I scripts/prep-europa-art.py <folder>`. The prep script knows `snail` and `eel` as creatures, `_glow` sheets as glow, and `ray_` files as gear overlays.

**Style line** (add to every prompt): *Victorian watercolor and gouache illustration, soft hand-painted texture, dark ink outlines, original design, not in the style of any existing game or film, side view, isolated on pure white.*

## 1. The new creatures (four paintings)

| File | Size | Prompt |
| --- | --- | --- |
| `snail` | 1:1 | *A fist-sized sea snail clinging to rock: a thick spiral shell crusted with rust-orange and pale salt minerals, a faint warm glow from deep inside the shell's opening where a pearl grows, a soft grey foot and two short stalks. Facing right.* + style line |
| `snail_glow` | 1:1, **on pure black** | *The same snail's glow alone, as soft warm amber light on pure black: the glow inside the shell's opening and a faint rim, nothing else.* It must line up exactly with `snail`. |
| `eel` | 2:1 | *A long, slender eel winding in a gentle S-curve: deep red body, a line of ember-orange glowing spots down its back, small dark eyes, soft fins along its length, a calm face. Facing right.* + style line |
| `eel_glow` | 2:1, **on pure black** | *The same eel's glow alone: the line of ember-orange spots down its back as soft light on pure black, nothing else.* It must line up exactly with `eel`. |

## 2. The warm tank (one painting)

| File | Size | Prompt |
| --- | --- | --- |
| `warmtank` | 2:3 | *A small round Victorian aquarium tank of steaming warm water on a short brass stand, thick glass in brass bands, a little coal-red burner glowing under it, a pressure gauge and a curl of steam from a vent on top, a few warm stones inside. Empty of animals* (they swim in it in the game). + style line |

## 3. Heat plating on the floe ray (one overlay)

| File | Size | Prompt |
| --- | --- | --- |
| `ray_plating` | **Same canvas as `floe_ray`** | *Only the heat plating, as worn by the floe ray in `floe_ray.webp`: a row of overlapping coppery plates of polished vent pearl along the ray's back from shoulder to tail root, bright-edged, with nothing else in the picture. Isolated on pure white.* Like the other ray gear overlays, it must line up with the ray painting. Easiest: paint it **over a copy of `floe_ray.webp`** and then remove the ray. |

## 4. The products (four small icons, isolated on pure white, about 1:1)

These show in the console and the tank trays.

| File | Prompt |
| --- | --- |
| `scale` | *A single frost scale from a moth's wing: a thin, rounded, iridescent pale-blue scale with fine frost veins, glinting.* |
| `lens` | *A glasshorn's shed horn tip: a short clear glass cone, faintly lit from inside with blue-white light, like a tiny lens.* |
| `oil` | *A small corked glass vial of glowing pale-green oil with a few tiny floating specks of light.* |
| `pearl` | *A single round pearl, coppery-orange, glowing faintly warm from within, with a fine mineral crust on one side.* |
