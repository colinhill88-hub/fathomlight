# Fathomlight · PixiJS source map

[Start](revival/Start.md) · [Board and prompts](revival/Board.md) · [Project rules](../AGENTS.md) · [Test routes](revival/Fieldwork.md)

Use this page for navigation. Search for the symbol or file you need. Paths below are relative to `src/`. The board owns current status.

| Question | First place to look | Integration point |
|---|---|---|
| How does the diver move? | `actors/diver.ts` and `actors/kestrelMotion.ts` | Search `visualAction`, `working`, `diver.update` in `main.ts` |
| How does the rig change inside? | `actors/kestrel3d.ts`, `actors/walker.ts` | `interior/interior.ts`, `game/gear.ts` |
| Where is the painted dome interior? | `interior/paintedDome.ts` (crops, the painting-to-room column map, port doors, power tint, sea light, rail bars), `interior/roomArt.ts` (painted-room textures: load near, share, release away); art in `art/habitat/` | `interior/baselevel.ts` picks the painted rooms, `interior/interior.ts` layers the back and front shells around Kestrel, `interior/housingHull.ts` leaves their water windows open; `main.ts` `roomArtFrame` says when the art is wanted |
| Where are the painted one-story rooms (Lab, Filter pump, Workshop, Plate press, Kelp farm, Revival pool, Storage pod, Sorting pod, Auto feeder, Recompression room, Petrel works, Cross junction, Current turbine, Core generator, Corridor, Riser shaft, Salvage crane, Moon pool dock, Signal array, Crew quarters, Sanctuary tank room)? | `interior/paintedRoom.ts` (each kind's placement, lamps, porthole light, port collars, power tint, and the live `parts` the game moves: press ram and plates, farm harvest, turbine propeller; `marks` / `xmarks` in the prep spec fit a room in row bands and column slices and can cut a band out (shaft, dock), `holes` clear water bays; `paintedKindOf` picks the up/down corridor painting from the side-to-side one; where crates sit and a `hatch` reach for rooms with floor and ceiling hatches; the feeder's two sight windows); `prep-painted-room.mjs` takes a `deck` row for a two-deck room; `scripts/prep-painted-room.mjs` cuts a master painting into `art/rooms/` (it can paint a moving piece out and keep it in a strip under the image) | `interior/roomArt.ts` loads and frees the image, `interior/baselevel.ts` picks the rooms and draws their live effects, `interior/housingHull.ts` shortens the joints into them and reaches past a painted hatch |
| Where are the exterior collars painted? | `world/basegfx.ts` `paintedCollar`, `CAPS`, `capBlocked`, `drawJoins` and the ghost in `BuildOverlay` (drawn fallback `drawCollar`); art in `art/collars/` | `art/propArt.ts` `loadCollars` (no keying or cropping: the canvases are registered to the grid) |
| What differs across planets? | `actors/swimInputs.ts` (shared swim drive, action, visual current, travel reset, `SWIM` tuning), then `scene/europaScene.ts`, `game/europa.ts` | Search `earthSwim`, `euSwim`, `trackWake` in `main.ts` for each planet's explicit overrides |
| Where is water drawn? | `scene/water.ts`, `scene/sea3d.ts`, `scene/europaSea3d.ts` | Trace `surfaceMotion` and `sea3d` |
| Why does a phone look different? | `presets.ts` functions `sceneryEnabled` and `pixelRatioFor` | `scene/backdrop3d.ts`, `scene/terrain3d.ts`, `art/shallows.ts` |
| Who holds a WebGL context? | `actors/kestrel3d.ts` `KestrelRig`, `actors/vehicle3d.ts` `VehicleRig` (KD-1, KS-1, floe ray), `actors/creature3d.ts` `atlas`, `ui/kitPortrait.ts`. Retired unless `?base3d=on`: `scene/earthBase3d.ts`, `scene/base3d.ts` (gate: `presets.ts` `sceneryEnabled('base3d')`) | `main.ts` after `app.init`: Pixi's test context is released and `useSnapRenderer` gives creature portraits the game's renderer |
| How are Pixi trees torn down? | `scene/destroyTree.ts` `destroyTree` (frees each Graphics' own drawing; use it instead of `destroy({ children: true })` or a bare `destroy()` on a container with children) | A `Critter` goes through `Critter.destroy`, which also frees its `Creature3D` atlas cell. Leak harness: `local-evidence/P10i.1/leak.mjs` |
| Where are input and discovery handled? | `input.ts`, `controls/bindings.ts`, `game/scanner.ts` | `world/pickups.ts` and `world/wildlife.ts` |
| Where is dive-bag discarding? | `game/bag.ts`, `ui/fieldkit.ts` Bag tab; hold-release rule in `controls/latch.ts` | `input.ts` `lockDoors`, the `enter*`/`exit*` functions in `main.ts` |
| What persists between devices? | `game/state.ts` functions `loadSave`, `importSave`, `restoreBackup` | `ui/menu.ts` method `openCode`. Transfers use a code or file. |
| Why is a station idle? | `game/base.ts` class `BaseLayout` and `placementPower`, `game/factory.ts` | `ui/build.ts`, `ui/station.ts` |
| What guides the way to the first dive light? | `game/nextstep.ts` derives one line (and a material checklist) after first care: Lab, sled recorder, storage, Plate press, conveyor, rack, Workshop, dark cave; no saved state beyond the `darkcave` tip | `main.ts` cue rendering and `takeRack`, `interior/baselevel.ts` press rack action |
| What guides the first rescue? | `game/firstdive.ts` derives the cue from the save, including the live construction checklist (`rebuildCue`, `materialHint`, `powerCue`); collect reach lives in `game/reach.ts`, shared with `world/pickups.ts` | `main.ts` deposit and `#first-cue` rendering, `scene/sanctuaryView.ts` welcome, `game/creatures.ts` first meal |
| What protects or rewards the first rescue? | `game/firstrescue.ts` (air-blackout jar protection, the free first cutting, `plantInSanctuary`) | `main.ts` `depositJar` and blackout, `scene/sanctuaryView.ts` Flora and resident card; `scripts/test-first-rescue.mjs` |
| What does a base piece cost? | `game/base.ts` functions `pieceCost` (the only price, with the one-time Kestrel reconstruction discount), `buyPiece`, `releasePiece`, `refundOf` | `ui/build.ts` `place` and `removePiece`; `scripts/test-construction.mjs` |
| What drives the Sanctuary? | `game/creatures.ts` functions `tickCare`, `comfortTarget` | `scene/sanctuaryView.ts`, `ui/care.ts` |
| What does feeding cost and do? | `game/creatures.ts` functions `dropFood` (flakes and treats, paid before any effect), `handFeed`, `careExplain` | `scripts/test-care-economy.mjs`; Sanctuary food particles are visual only |
| How does Earth progression unlock travel? | `game/gear.ts`, `game/sub.ts`, `game/signals.ts` | `game/petrel.ts` (stages, keys, `keyHint`/`stageForeshadow`/`stageNeeds` for bred-only patterns the Choir-touched source, `platingHow` (with the second-press hint), `fuelNote` in europa.ts (first-trip fuel line on the Ready HUD) and `keyNote` (animals that do not count); the shared wording is `bredPatternHow`/`choirHow` in `game/traits.ts`, reused by `game/signals.ts`, the Fieldkit, the Log and the HUD note) and `ui/petrelPanel.ts`; Linnea's home lines in `game/linnea.ts` |

## Historical references

Search by feature, decision or milestone. Older notes may describe superseded behavior. Check current code and the accepted [direction](revival/Direction.md).

- [Pre-revival handoff](HANDOFF-before-P04a.md) preserves the detailed source inventory, compatibility notes and earlier workflow.
- [Progress history](../PROGRESS.md) and [original roadmap](ROADMAP.md) stay at their original paths for existing links. Use the board for revival updates.
- [Original design](../DESIGN.md) and [progression audit](phase-12-progression-audit.md) explain the original goals and route.

- Collect prompts: `hud.setCollect(label, progress, tap, info)` in `src/ui/hud.ts`. Real prompts go to the desktop control helper (`hud.collectOffer`); info-only lines (`info` true) show in `#collect-label.info`, styled in `src/style.css` under `ctl-helper-on` (P13f).
