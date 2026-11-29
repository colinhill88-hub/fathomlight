# Image-generation prompts: the crystal caverns (Europa phase 4, Nov 29, 2026)

**Status:** all nine are **made and in the game** (Colin, Nov 29, 2026).

**Why:** biome 4 is built, drawn by code: past the last floe the ice shelf comes back down as a cliff, and inside it are caves of singing crystal. Until the caverns have paintings of their own, they borrow the ice shelf's.

**The code is already wired** (`src/scene/cavernsView.ts`, `src/scene/europaScene.ts`). Put the files in `src/art/europa/` and run `python3 -I scripts/prep-europa-art.py <folder>`. It works out each file's role from its name: `_bg` is a full painting, `_mid` and `_fg` are layers on white, `bellwing` is a creature, and the rest are objects on white.

**Style line** (add to every prompt): *Victorian watercolor and gouache illustration, soft hand-painted texture, dark ink outlines, underwater inside Europa's ice, cold blue-black water, clear crystal lit from within in four soft colours (icy cyan, violet, rose and pale gold), original design, not in the style of any existing game or film, side view.*

## 1. The caverns' layers (three paintings)

The same format as the other zones' layers.

| File | Size | Prompt |
| --- | --- | --- |
| `caverns_bg` | 2:1, full painting, no white | *A vast cave inside blue-black glacier ice, seen from the side: far walls of clear crystal columns fading into dark water, faint coloured light glowing deep inside the ice, a high vaulted roof. Very dark and soft, low contrast.* |
| `caverns_mid` | 2:1, on pure white | *A row of tall crystal columns and hanging crystal clusters of different heights, clear and pale with soft coloured light inside them, rising from the bottom edge and hanging from the top edge, with open water between them. The middle third fairly open. Shapes dissolving softly into white mist at the edges. Isolated on pure white.* |
| `caverns_fg` | 2:1, on pure white | *Very close to the viewer and softly out of focus: a few big crystal spikes rising from the bottom corners and hanging from the top corners, dark and glassy with a faint coloured edge. The centre completely empty. Isolated on pure white.* |

## 2. Objects and the creature (six paintings, isolated on pure white)

| File | Size | Prompt |
| --- | --- | --- |
| `song_crystal` | 2:3 | *One great singing crystal: a tall cluster of clear prisms growing from a rocky base, faintly glowing from inside, with fine rings of light etched round its middle. Neutral clear-white light* (the game tints each one to its note's colour). *Isolated on pure white.* |
| `song_seal` | 1:4, tall | *A tall plug of clear, ringing ice filling a narrow cave throat from roof to floor: smooth and glassy, with four small coloured lights set down its middle (cyan, violet, rose, gold) and fine cracks of light across it. Isolated on pure white.* |
| `shard` | 1:1 | *A small cluster of three violet-white crystal splinters, glowing softly, the kind you could pick up in one hand. Isolated on pure white.* |
| `bellwing` | 1:1 | *A small, gentle creature like a bell made of living crystal: a clear domed bell the size of a lantern, faintly blue, with a bright glassy rim and a fringe of fine glassy threads trailing below it, rings of soft light inside. Side view. Isolated on pure white.* |
| `bellwing_glow` | 1:1, on pure black | *The same bellwing's glow alone, as soft cyan light on pure black: the rim and the rings inside the bell, nothing else.* (It's drawn as added light, like the other glow sheets. It must line up with `bellwing`.) |
| `resonator` | 3:4 | *A tall oval hoop of song crystal standing on its own, made of clear prisms set edge to edge, glowing softly in cyan, violet, rose and gold around its ring, the inside of the hoop empty and shimmering faintly. Isolated on pure white.* |
