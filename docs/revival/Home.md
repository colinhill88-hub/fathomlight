# Home · Copy one prompt

[Start](Start.md) · [Board](Board.md)

## P06

**Set the Shallows quality benchmark**

```text
Fathomlight PixiJS / P06 / Set the Shallows quality benchmark
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/art/shallows.ts, src/scene/backdrop3d.ts, src/presets.ts.
Compare docs/revival/reference/shallows.png with docs/revival/reference/shallows-extension-2048x1024.png. The extension is a concept for an adjacent stretch. Preserve the original arch. Check luminosity, pillar clearance and parallax on both profiles before runtime adoption. Locate the painted arch viewpoint from Colin’s reference. Compare current desktop, painted and mobile paths there. Compose one stretch with a distant silhouette, lighter middle arch, darker near reef, moving kelp and clear swim space. Use existing art first. Preserve desktop detail. Measure before changing phone effects.

Acceptance
Pan across the same stretch both ways at desktop and phone aspect ratios. Check parallax seams, landmark readability, collision silhouettes, character contrast and frame times. If the exact arch is unavailable, identify the closest match explicitly.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P07

**Give the first dive a payoff**

```text
Fathomlight PixiJS / P07 / Give the first dive a payoff
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/main.ts, src/game/linnea.ts, src/game/scanner.ts, src/game/state.ts.
Play a fresh start without fixtures. Trace oxygen, materials, habitat, jar by the anchor, first rescue and tank access. Fix the earliest confusing or repetitive step with one contextual cue or reward. Make a reason to return visible. Preserve exploration freedom.

Acceptance
Report actual times to first scan, safe air and first resident where reached. Target meaningful rescue and care within about 30 minutes. Check alternate order, blackout and reload. Distinguish uninterrupted play from seeded tests.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P08

**Make the base understandable**

```text
Fathomlight PixiJS / P08 / Make the base understandable
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/game/base.ts, src/ui/build.ts, src/game/factory.ts.
Make placement show connected collars, projected power margin and the reason an idle piece cannot run. Improve touch snapping for one belt and pipe route. Respect the three-turbine limit, welding and independent grids.

Acceptance
Build two disconnected grids, overload one, reconnect and restore it. Route farm to feeder to tank. Verify rotation, cancellation, costs, no duplicate lines and reload on mouse and touch.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P09

**Make the Sanctuary feel alive**

```text
Fathomlight PixiJS / P09 / Make the Sanctuary feel alive
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/game/creatures.ts, src/ui/care.ts, Sanctuary view.
Start close on the first resident and its surroundings. Widen the view smoothly as the collection grows, without chasing every turn. Keep the resident visible beside the welcome card and preserve accurate tap targets. Compare one resident, a small group and a crowded legacy tank on desktop and phone, including after reload. Check deposit, hand-feeding and decor placement at each zoom level.

Keep one shared Grand Sanctuary. Prototype one shelter and one open swimming area using existing plants, rocks and species preferences. Show an animal using its preferred space and reacting to the player. Reconcile visible legacy capacity text with actual rules. Preserve old residents and avoid imposing a new cap.

Acceptance
Compare the same named resident before and after habitat improvement. Verify observable behavior, accurate comfort feedback, no trapped swimmers and reload. Test a crowded legacy tank and measure simulation time.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P10

**Reward personal care and reliable automation**

```text
Fathomlight PixiJS / P10 / Reward personal care and reliable automation
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/game/creatures.ts (feedTank, eatTreat, tickCare), src/scene/sanctuaryView.ts (food drop and consumption), src/game/factory.ts and src/ui/care.ts.

First close the food exploit. After onboarding, tapping the water can spawn edible flakes even when feedTank rejects payment. Trace the console, water tap, special treats, free first hand-feed and automation. Give each action one explicit cost and effect. Prevent duplicate nutrition from a tank-wide grant plus particle bites. Reject unpaid actions before spawning edible food, granting comfort or playing success effects. Preserve intended free actions and cooldowns. Show the cost or failure reason and a useful recovery step.

Preserve P09a framing, painted scenery, controls and existing saves. Use existing painted sprites and motion for new feedback. No code-drawn tank assets. Keep art production separate from this task.
Connect hand feeding or lure play to a visible bond response. Show hunger, water and stalled growth through behavior and one clear explanation. Let powered automation cover essentials while personal care adds affection. Keep breeding, traits, dormancy and revival recoverable.

Acceptance
Compare a hand-fed juvenile, an automated tank and an interrupted supply. Trace food, filtration, growth, bond, a hatch and recovery. Test scarcity and a long expedition using reproducible simulated time. No offline punishment.
Add regression tests for zero fibre after onboarding, exact payment, a full tank, eggs only, treat cooldown, the free first meal across reload, and loss and restoration of power and feed supply. Assert inventory and resident deltas. Verify failed and successful water taps in a disposable browser profile, including a narrow landscape layout. Report measured results separately from physical phone testing.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```
