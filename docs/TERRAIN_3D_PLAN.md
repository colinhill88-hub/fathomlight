# Plan: the terrain in 3D

Colin, Dec 4, 2026: "after you do that, let's make a plan to change the terrain into 3d as well."

The background behind the playfield and the sea's surface are now real 3D (`src/scene/backdrop3d.ts`). The terrain you swim over, the rock and the caves, is still 2D. It is drawn by `src/world/scenery.ts` and the painted seabed, and lit by the 2D lighting with relief maps. This plan makes that terrain 3D too, so the ground in front runs straight into the 3D seabed behind it.

## What stays the same

- **Gameplay stays 2D.** Collision and navigation keep using the same functions: `isSolid`, `groundY`, `caveField`, `caveShapes` and the Corvina, Fulmar and sanctum shapes in `src/world/terrain.ts`, and `floorY`/`ceilY` in `europaTerrain.ts`. The 3D terrain is built *from* these functions, so what you see and what you bump into can't drift apart.
- **Saves:** nothing new is stored. Terrain that changes with progress (the boom gate, the kelp walls, the hidden tunnel, the seam, the cleft, the sanctum door, broken floes, the skylight) is rebuilt from the save when it changes, as `drawTerrain()` does now.
- **Fallback:** `?scenery3d=off`, or no WebGL2, keeps today's 2D terrain.

## The idea: a slab with a cut face

The playfield is the plane Z = 0. The 3D terrain is a thick slab of rock built around that plane:

- **The cut face** (the side facing the camera) is the 2D cross-section: wherever `isSolid` is true at Z = 0, the slab is there. It is shaded like rock and shows strata and a dark cut-away inside caves. This is the part that has to match the collision exactly.
- **Top surfaces** (the seabed you swim over, ledges, reef tops) run back from the edge into Z < 0 and join the backdrop's seabed. The seamless rule from the backdrop applies: never higher than the ground in front.
- **A shallow lip in front** (Z > 0, about 40 to 120 units) only on open seabed, so the ground has a rounded front edge and real depth. In caves and tunnels there is no lip (it would hide the tunnel), so the cut face sits at Z = 0.
- **Overhangs and cave roofs** come for free: the slab follows the 2D solid shape, so a cave is a hollow through it, seen in section.

## How it's built

1. **Sample the solid field** on a grid of about 12 to 16 units, chunk by chunk. Use `isSolid`, with a smooth distance from `caveField` and `groundY` where that's available, so the edges aren't stair-stepped.
2. **Marching squares** turn the samples into outline polygons at Z = 0 (the cut face) and give the boundary normals.
3. **Extrude** the outlines back to Z = −D (about 300) with a rounded bevel, then add the lip in front on open floors. Displace with noise for rock detail, but only *into* the rock and never at Z = 0, so the playable line doesn't move by more than a couple of units.
4. **Join to the backdrop:** at Z = −D the top surface hands over to the backdrop's `Line` seabed, which already starts from the same ground line.
5. **Vertex colour and material** by biome, as the backdrop does: sand, reef rock with coral crust, kelp-forest rock, silt, basalt, the trench's terraces, and ice and rimed rock on Europa. A little triplanar noise adds grain.
6. **Chunks** about 1000 units wide, built at load (later in a worker) and rebuilt when the progress-dependent shapes above change.

## Rendering and light

This is the hard part, because the 2D terrain is lit by the game's lighting: the diver's lamp, the moss glows and brackets, shadows and the relief maps.

- **Phase 1:** draw the 3D terrain into the lit layer with an ambient, sun and caustics model matching the backdrop. Pass the lamp and the strongest few point lights to its shader as uniforms, so the lamp still lights the rock. Shadows are left out at first.
- **Phase 2:** write the terrain's normals into the buffer the 2D lighting reads (the relief map), so the existing lights and shadows work on it unchanged.
- **One GL context:** the backdrop now draws into its own canvas and is uploaded to Pixi as a texture every frame. That upload is wasted, and doubles with a second 3D layer. Move both into Pixi's own WebGL2 context, with a custom render pipe and a shared depth buffer if possible. The backdrop, terrain and sea then also share one depth test, so the sea's underside and the rocks overlap correctly at the waterline.

## The painted art

The painted shallows seabed, the reef sprites and the 2D kelp would go wherever the 3D terrain covers, as the zone paintings went for the backdrop. The front kelp layer (the soft dark kelp in front of the diver) can stay; it's a separate decision.

## Phases

| Phase | What | Done when |
|---|---|---|
| 0, spike | The Sunlit shallows only (no caves): slab, lip, join to the backdrop, simple light | Colin compares it side by side with 2D (`?terrain3d=on`) and the seam test passes |
| 1, caves | The kelp caves and the cave under the island: cut-away faces, no lip, roofs | Swimming through every tunnel shows no rock covering the way |
| 2, light | Lamp and point lights, then normals into the 2D lighting, then shadows | Dark caves read as they do now; the lamp lights rock |
| 3, all of Earth | The kelp forest, the wreck shelf, Corvina's hull, the trench ledges, the Fulmar station and the sanctum; terrain that changes with progress | The whole map, with the 2D terrain art fading out where 3D covers |
| 4, Europa | Ice ceilings as slabs from above, the ice wall, floes (rebuilt as they break), caverns, plumes | The same on Europa |
| 5, cleanup | One GL context, workers for building, LOD, remove the dead 2D terrain art | Frame time on Colin's PC no worse than now |

## Checks

- **Seam test (automatic, in `scripts/`):** sample the 3D cut face at Z = 0 along the whole map and compare with `isSolid`/`groundY`. Fail if they differ by more than 3 units anywhere you can swim.
- **Progression test:** unchanged, since collision doesn't change.
- **In the browser:** every biome at the default zoom and zoomed out, every cave and tunnel, and the dark zones with the lamp on and off.
- **On Colin's PC:** frame time before and after. The preview pane here renders on the CPU, so its timings don't count.

## Status (Dec 4, 2026)

Colin asked for all of Earth in one pass. Phases 0 to 3 are built together on `claude/terrain3d-earth`:

- **The mesh:** `src/world/terrainMesh.ts` (pure data; tiles of 1024 units).
- **The renderer:** `src/scene/terrain3d.ts`.
- **The shared camera:** `src/scene/view3d.ts`.
- **The seam test:** `scripts/test-terrain-seam.mjs`.

Where it differs from the plan above:

- **Light:** the terrain's picture is drawn into the lit layer in place of the painted ground, so the existing 2D lighting (lamp, lights, shadows, shade) lights it directly. There are no lamp uniforms and no normals pass; the renderer only adds a soft overhead light for shape. That was phase 2.
- **No join seam to manage:** the sides simply end 720 units back. The backdrop's seabed carries on behind.
- **Ground props:** coral and the like stand on the terrain, drawn in the terrain's own pass, because the backdrop is composited behind the lit layer and couldn't overlap it.
- **The switch** is `?terrain3d=off` (or `?scenery3d=off`).

Phase 4 (Europa) followed on Dec 5, 2026, on `claude/terrain3d-europa`. The builder takes a `TerrainWorld`, and Europa's is `EUROPA_TERRAIN`, built from `europaRock`. It differs from the plan in three ways:

- there are no back walls (the 3D background's ice shows behind);
- the floes and the icicles stay 2D;
- the terrain lights itself, because Europa has no lighting pass.

Fixes on Earth (Dec 5, 2026, on `claude/terrain3d-earth-fixes`):

- **The sides lined up with the collision.** Colin said the collision didn't line up with the character. In perspective, a wall's or a ceiling's side behind the playfield showed past its outline, by up to about 100 px, over water the diver can swim in. Cave back walls did the same past their mouths.
  - Now the vertex shader holds wall and ceiling sides within 7 units of their outline on screen, in every direction. A side looking back from a corner could still show past the next face, so a pull along its own normal alone was not enough.
  - Each side vertex carries its start on the outline (`TileMesh.front`) for this. (Replaced the same day by an oblique view: see below.)
  - Back walls show right where their cave's water is.
  - Ground up to openFloor's steepest slope keeps its receding top, so props stay rooted.
  - This is Earth only (`holdSides`). Europa's ice underside still runs back into the screen.
- **Floating props:** `floorTop` now follows the mesh. It uses the same outline normal, lean taken at the same depth rings and blended linearly between them, and the ring followed sideways on slopes. Before, it read the lean's noise in between the rings. Checked against the mesh in 650 samples, the median difference is 0.3 units and 90% are within 1.8.

Polish (Dec 5, 2026, on `claude/terrain-europa-polish`). Colin: "some of the terrain shapes aren't fitting seamlessly with the background now".

- **An oblique view in place of the hold.** Holding the sides to their outline left a rock's top running out sideways as a flat plank. Now everything behind the playfield shows straight above where it is, raised in proportion to its depth (about 0.13 a unit with the tilt). There is no sideways shift at all.
  - Each side vertex knows which way it rises and how far it may go (`TileMesh.rise`, replacing `front`). Walls and ceilings stop inside their own rock, so the cut face covers them. That matters at a corner where a ceiling meets a slanting wall.
  - The props rise the same way (`uShear`).
- **Cave back walls** no longer end in an upright edge under an overhang's tip. They are blurred 12 cells across and fade out by how roofed they are, not by depth.
- **Sea fans:** the terrain's fans are an open net of branches now (`uFan` in the prop shader), not a solid sheet.
- **Europa:** the brine pools and the glyph pillars are 3D, drawn with the terrain (`europaFeatures3d.ts`).

Still to do:

- 3D floes and icicles on Europa;
- phase 5 (one GL context, workers, LOD);
- a richer cut face.

The answers to the questions below:

1. **The lip:** a low, rounded lip on open seabed only, sloping down so it never rises above the ground line.
2. **Caves:** stay cut away, with 3D back walls.
3. **The painted seabed and reef:** replaced fully.
4. **The camera:** a slight downward tilt, done as a raised eye with a shifted lens (about 9°). `?tilt=0` turns it off.

## Questions for Colin before phase 0

1. **The lip:** a rounded front edge to the ground (more 3D), or the cut face flat at Z = 0 everywhere (closest to today's look)?
2. **Caves:** shown as a cut-away section (as now), or with the rock in front made see-through near the diver?
3. **The painted seabed and reef sprites:** replace them fully, or keep some painted detail on top of the 3D?
4. **Camera:** keep today's fixed perspective (eye 1400 units back), or try a slightly lower, tilted eye to show more of the ground's top?
