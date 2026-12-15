# Local work · Earth revival

[Board](Board.md) · [Project rules](../../AGENTS.md) · [Colin’s Shallows reference](reference/shallows.png)

Use one block at a time. The model names are Colin’s local setup. No paid fallback without his choice. Use a fresh OpenCode session on the approved Pixi checkout, with no concurrent edits to the same files. For each trial record the model, retries, changed files, evidence and remaining defect. After two clean, independently verified small patches try one two-file task. Hand off after a single unsuccessful correction. Do not let a small fix turn into a rewrite.

## Q1 · Qwen 4 via OpenCode · First trial

```text
Fathomlight PixiJS / Q1 / Moon pool sign. After P04 review, inspect the interior “↓ DIVER ENTRY” sign in src/interior/baselevel.ts. Read only the matching drawRoom block, adjacent labels and the addText callback in src/interior/interior.ts. Use a seeded dock and reproduce the reported overlap during ladder ascent. The text may already be behind the walker. Distinguish a label crossing the climb path from a drawing order bug.

If reproducible, adjust only this sign’s placement in baselevel.ts so the words sit clear of the climbing silhouette and the entrance remains obvious. Check both facings, top, middle and bottom, starter and late kit. Keep the console and berth labels clear. Leave geometry, other rooms, ladders, camera, layer ordering, saves and movement unchanged. Do not edit the exterior signs. If it needs more than one file, return the relevant lines and stop. Follow AGENTS.md. No commit or push. Show a before and after crop or label any missing verification.
```

## Q2 · Qwen 4 via OpenCode · Small follow-up

```text
Fathomlight PixiJS / Q2 / Save summary grammar. Follow AGENTS.md. Edit only describeSave in src/game/state.ts. Show “1 gear upgrade” for exactly one and “0 gear upgrades” or “2 gear upgrades” otherwise. Preserve every other field, order, encoding, import and storage behavior. Exercise missing gear plus 0, 1 and 2 items with synthetic data. Report just the resulting phrases and checks. No real save codes, commits or pushes.
```

## Q3 · Qwen 4 via OpenCode · P05 preparation

```text
Read only. Search src/main.ts for diver.update, visualTarget, visualAction and visualCurrent. Compare the Earth free-swim call with Europa free swim. Read up to 12 nearby lines per match. List file and line, differing inputs, and which differences look intentional. Distinguish ray riding from free swim. Return at most six rows for Opus. Do not edit or build.
```

## Art direction · Qwen 2.1 image generation

Attach the [original screenshot](reference/shallows.png) as visual guidance when supported. Otherwise use the written descriptions. Keep the first batch to two low-resolution concepts per location. Change a single variable between them. Store drafts outside src and public. The screenshot is Colin’s reference, never a runtime texture. No player, HUD, labels, animals, bubbles, surface waves, foreground kelp or separate lighting effects baked into background plates. Keep cyan, violet and magenta for the Choir. Use the original game’s painterly brushwork.

### A1 · P06 · Shallows extension

```text
Create one original 2048 × 1024 underwater background painting for a side-scrolling game, straight side elevation, horizontal camera, no horizon or waterline. Match the reference’s translucent sea-green distance, warm lemon sunlight from upper left, mossy olive ledges, soft brush edges and enormous scale. Show a neighboring stretch beyond the reference arch. In the lower left third, a weathered limestone buttress curves into a low natural bridge. A distant broken pillar on the right dissolves into milky jade haze. Between them leave a broad luminous channel through the central half at swimmer height. Repeat successively paler, softer rock silhouettes at three depths. Confine fine warm sponge detail to the lowest fifth. Keep both outer edges quiet for overlap. No diver, fish, vegetation in front, man-made objects, text, interface, water surface, beams or particulate overlay.
```

Variant B changes only the bridge to a cantilevered shelf. Compare at 844 × 390 and desktop scale with Kestrel overlaid. Keep the existing arch scene intact.

### A2 · P12 · Wreck shelf

```text
Paint a 2048 × 1024 side-view submerged ship graveyard. Carry over the Shallows reference’s atmospheric depth and large framing silhouettes into cool slate-green water. A distant cargo hull slopes from the upper right toward the lower middle, its torn ribs making three broad irregular windows onto lighter water. A nearer rust-orange davit rises from the bottom left, framing a clear central swimming lane. Haze separates the hull from barely visible masts beyond. Reserve the darkest values and sharpest edges for the game’s foreground. No readable names, insignia, actor, animals, HUD, lettering, surface or light-ray overlay.
```

Variant B changes only the hull angle. Reject any image where decorative ribs look like solid playable obstacles. After selection, Neon can evaluate in-game composition and parallax. Have the owner separate distant and middle layers, fill occluded areas and test panning before importing optimized WebP assets. Log approved work in [art sources](../art/SOURCES.md).

### A3 · P08 · Blender modeling reference

```text
Create a single industrial design sheet for one compact underwater filter pump belonging to a handmade brass research habitat. Use a neutral warm-gray background. Show matching front, right and rear orthographic views at equal scale with aligned baselines, plus a smaller three-quarter view. One waist-high cylindrical pressure vessel, two bronze retaining hoops, one replaceable pleated cartridge visible through a single thick glass window, one inlet high on the left and one outlet low on the right, four bolted mounting feet. Weathered bottle-green enamel, warm brushed brass, charcoal rubber seals. Preserve exact part counts, proportions and connector heights in all views. Diffuse studio lighting. No labels, dimensions, diver, pipes leading out of frame, water effects or decoration behind the object.
```

Use a current in-game filter reference alongside the Shallows image. The game defines footprint and ports. Verify these against the existing filter before modeling. Resolve inconsistent views with a simple Blender blockout. Render a side-view sprite first and check it at actual build-menu size.
