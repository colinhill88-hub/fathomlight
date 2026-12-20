# Earth before Europa · 20 December 2026

## P17a · What to change first

Baseline PR #140, source cb69aa9. No simulation or artwork changes in this pass.

Production preview, Chrome mobile preset 844×390 at 1× on the development PC. Two disposable saves used the same dome and generator site. The larger one used the 19-piece catalog0 fixture, including a legacy room. No residents. One 2.8 second sample per view after settling, 163–164 frames each. The figures below are medians. See local-evidence/P17a/sample.mjs and samples.json. Build into local-evidence/P17a/dist and run the harness with Node 22.

| View | Draw calls, 2 → 19 pieces | CPU update ms | CPU render ms |
|---|---:|---:|---:|
| Away, diver x ≈ 2503 | 94 → 119 | 1.2 → 1.2 | 1.2 → 1.3 |
| Outside dome | 94 → 124 | 1.0 → 1.1 | 1.0 → 1.1 |
| Inside dome | 28 → 35 | 0.7 → 0.8 | 0.4 → 0.4 |

Median frame interval 19 ms and p95 19.5 ms in all six samples. No browser errors. Render timings measure CPU submission, not GPU duration. The extra 25 draws away merit investigation. These are whole-scene counts. The comparison cannot identify their source or predict iPhone speed. No crowded tank, transition spikes or memory measurements in these samples.

### P17b · Isolate extra work before refactoring

1. Repeat with alternating fixture order, fixed camera, zoom, time and matched residents. Count exterior body, window, glow, line and TankLife submissions separately in a diagnostic build. Check the actual camera bounds. Measure p95, resident textures and return from far away. Include a crowded Grand Sanctuary and a real iPhone run before claiming a win.
2. In src/world/basegfx.ts BaseView.update hides view/front and limits model baking by grid visibility, then still visits live pieces for readings, rotors, gauges and lighting. Separate visual animation from power and weld state. Only skip invisible cosmetics after proving their cost. Reconcile immediately on return. Preserve construction, deliveries, welfare, lights and production while away. Interior baselevel.ts already skips distant dynamic drawing. Keep that behavior.
3. Start the source split with the readings passed from src/main.ts to BaseView. Replace repeated station searches with an ID lookup if profiling warrants it. Next isolate Earth exterior presentation from the ticker, then extract the shared dive functions as one tested unit. Keep PR #140's air, bag, currents and drone rules shared. Avoid changing simulation and rendering behavior in the same commit.
4. Run typecheck, build, progression, both stacking orders, distance return, welding and power toggles. Compare the same fixtures and keep only measured performance wins. Treat maintainability work separately.

## P17b · Exterior drawing and readings

The base now hides its body, front, emissive and glow layers beyond the actual horizontal span of its pieces plus 300 units. Simulation continues. Factory readings moved to src/world/exteriorReadings.ts. The fixed away view in the mobile preset went from 93 to 86 draws with two pieces and 118 to 86 with 19 pieces, both empty and with 24 residents. Both passes agreed (local-evidence/P17b/samples-diag-before.json and gpt-samples-diag-after.json). All nine connection layouts passed in both orders including power, welding and return after leaving. Check real iPhone frame time and Sanctuary memory separately. This does not address the cost of rendering a visible base.

## P18 · Home remembers the journey

Dome, Workshop, Crew Quarters, Petrel Works, Lab and Salvage Crane prototypes ready for review. Other proposals below remain design only. First prototype one view that players revisit constantly. The dome should still look like the original home at the end. A repaired survey chart, a few personal objects and working equipment should tell the story even with the HUD off. Leave quiet space.

| Room | Proposed visible change |
|---|---|
| Habitat dome | First repair leaves a brass KD-1 service mount. Discoveries fill an inset survey chart in the lower wall bay. Petrel readiness adds a plotted departure course. Keep the planner, hatch and ladder clear. |
| Crew Quarters | Keep the existing purchased miniatures on their actual shelf. Add a voyage sketch to the desk after Corvina, without granting shop items. |
| Workshop | A fitted optical jig after shrimp trust earns the visor, and a shell heat shield sample after the snail teaches the cowl. |
| Lab | Start with empty sample positions. Show a few actual finds from successive regions in fitted specimen cases. |
| Petrel Works | The model grows from a keel to the completed ship using actual finished stages. Match the launch platform. |
| Sanctuary and Grand Sanctuary | Preserve the selected panorama across views. Trusted species gain painted shelter variations rooted in the seabed, with room for real swimmers. |
| Moon Pool | Use an empty cradle, docked vehicle and installed arm matching real ownership and docking state. |
| Kelp Farm | Keep live harvest cues. Compare cut and mature rows against the painted beds. |
| Filter Pump and Auto-feeder | Show operating flow and actual hopper contents at existing glass, with no additional status labels. |
| Storage and Sorter | Keep real fill cues. Use crate and case silhouettes on painted shelves, no decorative inventory. |
| Plate Press and Salvage Crane | Tie material stacks and hanging loads to actual work and pickup state. |
| Turbine and Core Generator | Retain recognizable moving and powered states. Seat earned upgrades in existing housings. |
| Signal Array and Choir Lantern | Let decoded patterns appear in the receiver and resonator. Reserve Choir colors for this story. |
| Revival Pool | Show a bloom in the cradle during a real revival. |
| Corridor, shaft, junction and cliff bracket | Keep travel space clear. Use continuous structural detail, no reward badges or extra lights. |
| Legacy Creature Room and recompression room | Preserve existing saves and fallbacks. No new progression depends on them. |

### Prototype and acceptance

Prototype scope and review criteria. Check the available wall space and actual sightlines before generating art. Use local Qwen with the approved room as a locked reference. Prepare small matched transparent inserts with painted contact shadows and fixed anchors. Reuse existing save facts, including gear acquired before the unlock changes. Avoid a second milestone system, permanent per-frame polling, full-room variants and new dynamic lights. Refresh when facts change or when a room loads. Share and release assets with room textures. Check a new, midgame and departure save at phone scale, powered and dark, with neighboring rooms attached. A player should recognize the change without reading a notification.

## Earth review notes

Hold animal work while Earth is in focus. Keep Claude's plan for hand-feeding, trust-taught ray upgrades and ice glyphs as animal clues. Before resuming, test PR #140 on iPhone for blackout and bag recovery, cold currents and plumes, and KD-1 delivery. A complete cross-world playthrough is still outstanding.

### P18a · Review build

The first recorded scan hangs a chart between the ladder and the hatch. Completing Petrel adds the course. The Workshop jig appears when the visor is owned. These are illustrative details with no interaction or new save fields. Both inherit the room tint, use the existing 0.4 s interior sync and release with the room. Intermediate chart discoveries remain future work.

Local check in local-evidence/P18/check.mjs at 852×393 using a disposable connected base, simulated save milestones and forced power loss. Verify at actual iPhone scale before expanding.

### P18b · A record of the voyage

The Corvina log hangs a framed ink sketch above the desk, clear of purchased miniatures. The cowl leaves an armored shell on the Workshop tooling cabinet. Petrel Works keeps its original plinth with an empty wall patch, then shows the same five stage paintings used outside. Only completed stages count. No gameplay changes.

Visible base diagnostic on the P17b build, 844×390 mobile preset at maximum swim zoom, 19 rooms. Local harness local-evidence/P18/wide.mjs. Median draws 131 empty, 132 with 24 residents. Hiding the piece layer removed roughly 25 draws in both cases. Supports cost about 3 and tank life 6–7. Single runs with fluctuating batches, not additive. Next profile piece textures and batching on hardware before trading memory for fewer draws. This does not test opening the tank panel.

### P18c · Repair and discovery

KD-1 active shows a wall socket beside the dome fern. This is usually present at first entry since repair precedes building. The Lab shelf holds kelp, coral and vent samples only after the corresponding scans. Each painted crane shows up to three bins from the shared salvage queue. Existing press animation and plate counts unchanged. See local-evidence/P18/check-d.mjs. Art checked in a connected fixture with simulated power and save facts.

### P17c · Sanctuary

Compared the mobile preset at 844×390 in Chrome with 6, 24 and 60 residents (six species, two opens each). Removed per-frame text signatures and egg filtering. Compare life stage against the rendered critter so an in-place hatch replaces the rig. Transfer, hatch and drop mutations passed. See local-evidence/P18/tanks.mjs and verify.mjs. In the 60-resident case median frame interval stayed ~19 ms. First synchronous open went from 11.3 to 13.3 ms, second from 6.9 to 6.6 ms. A single run with different instrumentation cannot establish speedup. No physical iPhone or peak GPU memory measurement. Test the original late save on iPhone before closing the crash report.
