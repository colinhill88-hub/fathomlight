# Image-generation prompts: Europa's ending (phase 7, Nov 29, 2026)

**Status:** not made yet. **None are needed to play:** the ending works without them. The song crystal borrows the caverns' `song_crystal` painting, and the finale pages show words alone.

**Why:** phase 7 is built. The kin ask Kestrel to carry their song home. KD-1 builds a great song crystal beside the base. The floe ray, in its heat plating, carries it into the great plume, which throws the song toward Earth. Then the Choir answers, Linnea has the last word, and the credits roll.

**The code is already wired.** Put the files in `src/art/europa/` and run `python3 -I scripts/prep-europa-art.py <folder>`.
- `song_crystal_great` is an object on white.
- The three `finale_` files are full paintings.
- The game picks up whichever ones are there.

**Style line** (add to every prompt): *Victorian watercolor and gouache illustration, soft hand-painted texture, dark ink outlines, original design, not in the style of any existing game or film.*

## 1. The great song crystal (isolated on pure white)

| File | Size | Prompt |
| --- | --- | --- |
| `song_crystal_great` | 2:3 | *A great singing crystal hanging in a brass cradle: a tall cluster of clear prisms, bound round the middle by two riveted brass bands, with a brass ring and chain at the top. Inside it, small rings of light in icy cyan, violet, rose and pale gold turn slowly. Underwater, side view. Isolated on pure white.* |

## 2. The finale's three paintings (full paintings, no white)

These are shown above the words on each finale page, in a wide frame. Keep the important part in the middle: the top and bottom may be trimmed.

| File | Size | Prompt |
| --- | --- | --- |
| `finale_song` | 16:9 | *Seen from high above the icy moon Europa, at night: a thin bright column of vapour bursting up from a crack in the white, cracked ice, and at its tip a small glowing crystal note of cyan, violet and rose light streaking up into the black sky. Giant striped Jupiter fills one side of the sky. Far away, a tiny warm blue dot: Earth. Awe-filled, quiet.* |
| `finale_choir` | 16:9 | *An ancient underwater stone chamber deep in Earth's ocean, blazing with light: a great glowing being made of rings of light (the Choir) rising from a pool of light in the floor, singing, its rings ringing out in cyan, violet and rose to fill the whole chamber. A small brass diving-suit figure with a round helmet stands in the doorway, looking up, tiny in comparison. Warm, joyful, triumphant.* |
| `finale_linnea` | 16:9 | *A cosy Victorian brass-and-wood room inside an underwater base, lamplit: on a shelf by a round porthole sits a glass jar of water, and inside it a small pink axolotl presses her nose to the glass, looking out of the porthole at a faint glow of coloured light in the dark water beyond. Gentle, tender, quiet.* |

## 3. Optional: icons for the suit pieces from phase 6

The Petrel works panel already shows the suit lining and bag frame as words. If you want icons, these slot in the same way as the product icons (small, on white).

| File | Size | Prompt |
| --- | --- | --- |
| `icon_lining` | 1:1 | *A folded piece of quilted suit lining, woven from pale blue frond fibre with a fine silver thread, edged in leather. Isolated on pure white.* |
| `icon_frame` | 1:1 | *A small brass backpack frame set with violet-white crystal splinters and white salt-brick plates. Isolated on pure white.* |

The icons aren't wired yet. Tell me if you make them and I'll add them in a few minutes.
