# Earth revival board

[Start](Start.md) · [Direction](Direction.md) · [Fieldwork](Fieldwork.md)

Work in milestone order unless Colin assigns a separate checkout. P12 repeats per region. P14 waits for Earth acceptance. P01 includes baseline capture.

| Prompt | Outcome | Lead | Status |
|---|---|---|---|
| [P01](Movement.md#p01) | Make swimming feel natural | Codex | Accepted |
| [P02](Movement.md#p02) | Keep swimming through interactions | Codex | Accepted |
| [P03](Movement.md#p03) | Continue the same world across devices | Codex | Accepted |
| [P04](Movement.md#p04) | Connect swimming, walking and gear | Sonnet | Accepted |
| [P04a](Movement.md#p04a) | Shorten agent startup and preserve historical decisions | Codex | Integrated |
| [P05](Movement.md#p05) | Share diver and water behavior across planets | Opus | Accepted |
| [P06](Home.md#p06) | Set the Shallows quality benchmark | Neon | Planned |
| [P07](Home.md#p07) | Give the first dive a payoff | Sonnet | Planned |
| [P08](Home.md#p08) | Make the base understandable | Codex | Planned |
| [P09](Home.md#p09) | Make the Sanctuary feel alive | Neon | Planned |
| [P10](Home.md#p10) | Reward personal care and reliable automation | Opus | Planned |
| [P11](Expeditions.md#p11) | Make industry earn the next expedition | Sonnet | Planned |
| [P12](Expeditions.md#p12) | Give one Earth region a landmark | Neon | Planned |
| [P13](Expeditions.md#p13) | Finish Earth and earn the Petrel | Opus | Planned |
| [P14](Expeditions.md#p14) | Prove Europa inherits Earth improvements | Codex | Deferred |

## Local trials

[Copy one prompt](Local.md) · [Shallows benchmark](reference/shallows.png)

| When | Owner | Assignment |
|---|---|---|
| Accepted | Qwen 4 in OpenCode | Q1 moved the moon pool sign clear of the ladder. Verified both facings and gear sets in a disposable browser profile. |
| Integrated | Qwen 4 in OpenCode | Q2 save grammar verified on Node 22 |
| Complete | Qwen 4 in OpenCode | Q3 findings included in P05 |
| P06 | Neon | [A1 Shallows extension](reference/shallows-extension-2048x1024.png) saved for review |
| P12 | Gemini | A2 wreck [low hull](reference/a2-wreck-1.png) and [raised stern](reference/a2-wreck-2.png) saved for Neon to compare in motion |
| P08 | Qwen 2.1 | A3 draft a filter pump reference for Blender |

## Suggested handoffs

- Codex owns movement continuity, touch construction and final integration. Keep P02 with P01 to preserve the approved swim.
- Claude Sonnet handles bounded changes with explicit checks, including save transfers, gear, onboarding and manufacturing.
- Claude Opus handles cross-system decisions for planet reuse, care economics and campaign dependencies.
- Gemini Neon owns visual composition, Sanctuary behavior and biome passes. Include the arch reference and matched captures for visual reviews.

Run one owner at a time in the same Pixi checkout. Before switching tools, verify the branch and local edits. Supply the prompt and the last accepted comparison. Keep unaccepted work separate. Assignments are suggestions, not active jobs.

## P05 review

Accepted on top of ff5f5a6. `src/actors/swimInputs.ts` holds the shared swim drive, free-swim gate, pose action, visual current and the `SWIM` tuning. Earth (`earthSwim`) and Europa (`euSwim`) pass only their own overrides. Earth keeps acclimation, dart, peek, grapple and the pool and air-pocket waterlines. Europa keeps the bell waterline. The Floe Ray, ice, the passage push and Earth-only abilities are unchanged. Both planets also share one wake call, `trackWake`.

- Fixed: Earth's water current used to follow Kestrel to Europa. At ff5f5a6, leaving from the race (current −356) meant 454 units of westward drift in 2 s with no input on Europa, swimming right went backwards and she couldn't reach the bell. Now travel clears current, target and action in both directions, Europa sets zero body current every frame, and the race leg causes no drift.
- Fixed: on return to Earth the first frame kept the pre-trip "ring" scan target. Earth's scan and wildlife targets are now cleared on exit.
- New on Europa: the visual current comes from the passage (±1 into the flow either way, 0 outside), not a stale Earth value. Scans look and reach toward Europa's own target. The free-swim gate also respects menus, Board, Flare and Boost. There's no swim wake in the bell's air.
- Unchanged: Earth swim, coast, scan, turn, surface and dive match ff5f5a6 to 0.1 unit. Europa now swims the same distance as Earth (398.1 in 2 s, 132.3 coasting).
- One edit reaches both planets: in a scratch build `SWIM.currentFull` 65 → 650 changed Europa's passage value to ±0.58 and shrank Earth's, with travel distances unchanged. The value is back at 65.

Fixed 30 Hz steps, keyboard events, `vite preview` production builds on fresh origins (built-in browser pane, desktop, no emulation), Node 22.24. The fixture is a fresh save sent to Europa via `__fathom.enterEuropa`, with the bell added and oxygen held full. Isolated mount, gland and dismount checks passed. Still unverified are live riding and dismount with a trusted ray, a matched visual frame strip, phone performance.

## P04 review

Colin accepted the changes from 22a90ca.

- Mag-boots stay visible while swimming and treading. They used to vanish under the fins.
- Walking into a base keeps Kestrel's on-screen size and facing, then the view eases in. They used to grow about 1.4x at once, and the airlock could flip them.
- Leaving through the airlock or moon pool starts upright and rolls into the swim. Mag-boot clamp and release turn the same way.
- The top of a ladder no longer bounces (affects every ladder).

Swimming speed, keys and the save format are unchanged. Headless Chrome 1280x720, stepped at 30 Hz, disposable profile, seeded base with an added moon pool dock, starter and late gear. Passed: the gear drawn matches the save when swimming, treading, climbing, standing, walking and mag-walking; one Kestrel on screen; a boot stays within 4 units of the floor; both doors line up; gear survives reload; `?kestrel3d=off` still gets in and out. Local comparisons `local-evidence/P04/P04-starter.mp4` and `P04-late.mp4` are outside Git.

Physical iPhone 16 Pro performance remains unverified. Europa and wreck entries and exits are not changed. The "Diver entry" floor sign still draws over Kestrel on the pool ladder, as before.

## P01 review

At a fixed 50 ms simulation step the starter keyboard and upgraded simulated touch runs both covered 860 world units over four seconds and coasted 171 more in two seconds, unchanged from baseline. Start at (5300, 175). The diagonal leg was shortened to 1.5 seconds to avoid the floor. Touch used a tier 2 thruster with pressure suit and light in a disposable profile. Local comparison P01.mp4 is outside Git. Physical iPhone timing and Colin’s visual acceptance remain open.

## P02 review

Compared with 029bc1f at fixed 30 Hz in a disposable browser profile. Positioned Kestrel for a moving scan, scrap collection and interrupted KD-1 repair with seeded repair materials. KD-1 performs base welding. Checked a rear target and pause menu. Cruise pitch excursion fell from 5.9 to 0.6 degrees over the same 50 frames. Local P02.mp4 is outside Git. Accepted by Colin.

## P03 review

Edge desktop and touch emulation in separate temporary profiles. Seeded a 31-piece base, named Glowfin, scans, materials and a story flag. Imported by code, positioned the diver at the TH-1 pickup, waited for autosave, reloaded and returned by file. Compared layout, inventory, resident identity, scans, kit, gear and Sanctum flags. Tested changed input, damaged code, cancel, stale warning and two backup swaps. Physical Safari and automatic sync are outside this test.
