# Image-generation prompts: the minimal UI (Nov 29, 2026)

**Status:** not made yet. The game works without them: the title screen falls back to the live ocean behind a soft vignette.

**Why so few:** Colin asked for total minimalism in the UI, with a Swedish influence. The interface is now flat type, hairlines and line icons, and the painted world is the only ornament. So the UI itself needs no art: no frames, corners, textures or painted buttons. The one place a painting helps is **behind the title screen**, where the minimal wordmark and three plain choices need a quiet, beautiful image to sit on.

**Style line** (add to the prompt): *Victorian watercolor and gouache illustration, soft hand-painted texture, original design, not in the style of any existing game or film.*

## 1. The title backdrop

| File | Size | Prompt |
| --- | --- | --- |
| `title_backdrop` | 16:9, at least 2560 px wide | *A calm, minimal underwater painting with a great deal of empty space. Deep teal water fading to near-black at the bottom. High in the upper third, soft light shafts from the surface. Far below and slightly left of centre, one tiny warm lamp glow of a lone diver in a round brass helmet, very small in the frame. A faint violet glow deep at the bottom edge, barely visible. No text, no logo, no creatures in the foreground, no clutter: the middle of the image is open water for the title to sit on. Quiet, still, spacious.* |

**Where it goes:** `src/art/title_backdrop.webp` (about 300 KB at most). Log it in `docs/art/SOURCES.md`. It's wired as the `#title-screen` background, under the vignette.

## Not needed

- **Icons:** the UI uses one set of line icons drawn in code (`src/ui/icons.ts`). Painted icons would fight the minimal style, so none are wanted.
- **Panel frames, corners, textures:** none. Panels are flat by design.
