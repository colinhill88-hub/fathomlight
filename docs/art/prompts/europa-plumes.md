# Image-generation prompts: the plume fields (Europa phase 5, Nov 29, 2026)

**Why:** biome 5 is built, drawn by code. Past the caverns' Memory chamber, hot vents erupt under thin ice and throw plumes of water up through fissures into space. Until it has paintings of its own, it borrows the caverns' paintings, tinted warm.

**The code is already wired** (`src/scene/plumesView.ts`, `src/scene/europaScene.ts`). Put the files in `src/art/europa/` and run `python3 -I scripts/prep-europa-art.py <folder>`.

**Style line** (add to every prompt): *Victorian watercolor and gouache illustration, soft hand-painted texture, dark ink outlines, underwater under thin cracked ice on Europa, dark blue-green water warmed with amber light from hot vents below, original design, not in the style of any existing game or film, side view.*

## 1. The layers (three paintings)

| File | Size | Prompt |
| --- | --- | --- |
| `plumes_bg` | 2:1, full painting, no white | *A wide, dim underwater plain beneath a thin ceiling of cracked ice: far off, columns of shimmering warm water rising from glowing vents up to bright cracks in the ice, a soft amber glow along the seabed and cold blue above. Very dark and soft, low contrast.* |
| `plumes_mid` | 2:1, on pure white | *A row of mineral vent chimneys of different heights along the bottom edge, crusted in rust-orange and pale salt, some breathing faint warm shimmer, with thin ice plates hanging along the top edge. The middle third open water. Shapes dissolving into white mist at the edges. Isolated on pure white.* |
| `plumes_fg` | 2:1, on pure white | *Very close to the viewer and softly out of focus: a dark crusted vent chimney rising from the bottom left corner, and a jagged edge of thin ice hanging from the top right corner. The centre completely empty. Isolated on pure white.* |

## 2. The landing beacon (one painting, isolated on pure white)

| File | Size | Prompt |
| --- | --- | --- |
| `beacon` | 2:3 | *A Victorian brass navigation buoy floating upright in water: a round riveted brass float with a band of rime, a slim iron lattice mast, and on top a caged lamp glowing warm amber. Side view. The waterline crosses the lower third of the float. Isolated on pure white.* |
