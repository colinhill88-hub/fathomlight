# Prompts for Final Remaining Code-Drawn Pieces (Sky, Flora, Whorls & Relics)

After these **15 `.webp` sprites**, virtually every physical object in Fathomlight (Earth & Europa) is hand-painted art — leaving only live dynamic VFX (bubbles, sparks, water caustics, light cones, conveyor rails/pipes, and UI hairlines).

**Style & technical rules for every image:**
- **Victorian nautical / natural-history watercolor and gouache illustration**, subtle baked top-down sunlit highlights and cool shaded undersides, crisp hand-inked edges, **flat 2D orthographic side/front elevation**, **pure solid `#FFFFFF` white background**, no cast shadows, no text, no borders.
- **Colour rule:** cyan, violet, and magenta belong strictly to the Choir (`whorl.webp` and `sanctum_plinth.webp` may carry faint iridescent pearlescence; keep ordinary sky, flora, and brass strictly warm/natural).
- **Format:** `.webp` (quality `88`, max dimension `384px`, or `512px` for `nacre_vault.webp` / `trench_vent.webp`).

---

## Group E — Earth Skybox (`src/art/sky/`, 5 files)

| Filename in `src/art/sky/` | What & Where (`src/scene/skyLife.ts`) | Prompt |
| --- | --- | --- |
| `sun.webp` | Daytime Sun orb | Single isolated warm golden sunlit celestial sun disc painted in soft luminous watercolor and gouache, pale cream-gold glowing core softening gently outward into warm butter-amber watercolor brushstrokes, perfectly centered in a square frame, on a pure solid #FFFFFF white background, no rays, no text, no horizon. |
| `moon.webp` | Nighttime Full Moon | Single isolated pearlescent full moon disc painted in Victorian natural-history watercolor and gouache, soft ivory-silver lunar face with delicate pale slate-blue and warm taupe crater maria shading, perfectly centered in a square frame, on a pure solid #FFFFFF white background, no night sky, no stars, no text. |
| `ufo.webp` | Vintage Saucer UFO Easter egg | Single isolated whimsical vintage steampunk flying-saucer UFO in side profile, brushed pewter-silver and tarnished antique-brass domed saucer hull with a brass equator rim belt, tiny warm amber porthole windows, and a small glass cupola on top, Victorian watercolor and gouache, NO cyan/violet/magenta, on a pure solid #FFFFFF white background, no beam, no text, no shadow. |
| `gull_body.webp` | Articulated coastal Seagull body (faces right, no wings) | Single isolated sleek coastal seagull body in flight, straight-on flat 2D side profile facing right, NO wings (body, head, and fanned white tail only), clean white belly and head, soft slate-grey back mantle, small dark eye, and hooked golden-yellow beak, Victorian natural-history watercolor and gouache, on a pure solid #FFFFFF white background, no text, no shadow. |
| `gull_wing.webp` | Articulated coastal Seagull wing (shoulder at bottom-center, sweeps up-left; hinged for near & far flapping wings) | Single isolated graceful sweeping coastal seagull wing only, flat 2D side-3/4 profile (narrow pale grey shoulder attachment root at bottom-right curving upward and sweeping left into tapered charcoal-black primary feather tips with white dots), Victorian natural-history watercolor and gouache, on a pure solid #FFFFFF white background, no bird body, no text, no shadow. |

---

## Group F — Planted Aquarium Flora & Reef Corals (`src/art/landmarks/`, 5 files)

*(Note: `ribbon_kelp` already has painted art in `src/art/landmarks/ribbon_kelp.jpg`.)*

| Filename in `src/art/landmarks/` | What & Where (`tanklife.ts`, `scenery.ts`) | Prompt |
| --- | --- | --- |
| `plant_coral.webp` | Branching coral clump (tanks & sunlit reef) | Single isolated small branching staghorn reef coral clump growing upward from a narrow rocky base, warm rosy-terracotta and soft peach-coral forked branches with pale cream budding tips, flat 2D side elevation, Victorian natural-history watercolor and gouache, on a pure solid #FFFFFF white background, no sand, no fish, no text, no shadow. |
| `plant_grass.webp` | Seagrass tuft (tanks) | Single isolated lush tuft of underwater coastal ribbon seagrass blades fanning upward from a small root base, rich olive-emerald and warm sunlit chartreuse blades curving gracefully left and right, flat 2D side elevation, Victorian natural-history watercolor and gouache, on a pure solid #FFFFFF white background, no sand, no text, no shadow. |
| `plant_bladder.webp` | Bladder kelp clump (tanks) | Single isolated clump of compact amber-olive bladder kelp fronds rising from a holdfast base, warm bronze-olive leafy blades studded with round golden-ochre gas air bladders along the stalks, flat 2D side elevation, Victorian natural-history watercolor and gouache, on a pure solid #FFFFFF white background, no sand, no text, no shadow. |
| `plant_lumen.webp` | Lumen moss cushion on slate (tanks) | Single isolated low mound of softly glowing warm yellow-green bioluminescent lumen moss carpeting a small weathered dark-slate seabed pebble, tiny warm pale-gold spore dots along the velvet moss dome, flat 2D side elevation, Victorian natural-history watercolor and gouache, NO cyan/violet/magenta, on a pure solid #FFFFFF white background, no text, no shadow. |
| `sea_fan.webp` | Gorgonian sea fan coral (reef scenery) | Single isolated delicate lacy underwater gorgonian sea fan coral growing upward from a tiny rocky holdfast, fine branching terracotta-amber and warm burnt-sienna lattice fronds, flat 2D side elevation, Victorian natural-history watercolor and gouache, on a pure solid #FFFFFF white background, no sand, no text, no shadow. |

---

## Group G — Echo Whorl, Nacre Vault, Sanctum Plinth & Trench Vent (`src/art/landmarks/`, 4 files)

| Filename in `src/art/landmarks/` | What & Where | Prompt |
| --- | --- | --- |
| `whorl.webp` | Echo Whorl spiral nacre shell (`src/world/whorl.ts`) | Single isolated palm-sized ancient nautilus-like spiral sea shell (Echo Whorl) viewed straight-on from the side, pale cream-ivory mother-of-pearl nacre chambers coiling inward with delicate weathered grey ridge lines and a whisper of pearlescent sheen, flat 2D elevation centered in a square frame, Victorian natural-history watercolor and gouache, on a pure solid #FFFFFF white background, no glow halo, no text, no shadow. |
| `nacre_vault.webp` | Nacre Vault ancient archway (`src/world/nacreVault.ts`) | Single isolated ancient underwater carved pale pearl-stone archway vault (Nacre Vault), straight-on flat 2D front elevation, weathered tall ivory-slate megalithic arch with delicate spiral flute carvings and barnacles around its base, open hollow white center under the arch so the ocean shows through, Victorian watercolor and gouache, on a pure solid #FFFFFF white background, no ground, no text, no shadow. |
| `sanctum_plinth.webp` | Choir Sanctum Resonance Plinth (`src/interior/sanctum.ts`) | Single isolated ancient carved pale pearl-white stone altar plinth pedestal from a sunken underwater temple, straight-on flat 2D side elevation, tiered smooth pale ivory-silver stonework with fluted sides and a shallow concave bowl on top ready to hold light, Victorian watercolor and gouache, on a pure solid #FFFFFF white background, no light beam, no text, no shadow. |
| `trench_vent.webp` | Earth Deep Trench hydrothermal basalt chimney (`src/world/trenchgfx.ts`) | Single isolated tall rugged deep-sea hydrothermal volcanic basalt vent chimney, straight-on flat 2D side elevation, dark charcoal-slate craggy mineral spire with rust-ochre sulfur crust near the top crater rim and a faint warm amber glow inside the chimney lip, Victorian nautical watercolor and gouache, on a pure solid #FFFFFF white background, no smoke, no text, no shadow. |

---

## Group H — KS-1 Stern Propeller (`src/art/vehicles/`, 1 file)

| Filename in `src/art/vehicles/` | What & Where (`src/actors/sub.ts`) | Prompt |
| --- | --- | --- |
| `sub_prop.webp` | KS-1 spinning tarnished-brass stern propeller | Single isolated 3-blade tarnished antique-brass submarine stern propeller viewed edge-on / 3/4 side profile facing left (short dark-iron shaft hub on the right, three curved bronze blades mounted around a domed brass spinner cap on the left), Victorian nautical watercolor and gouache, on a pure solid #FFFFFF white background, no sub hull, no bubbles, no text, no shadow. |
