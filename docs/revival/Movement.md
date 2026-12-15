# Movement · Copy one prompt

[Start](Start.md) · [Board](Board.md)

## P01

**Make swimming feel natural**

```text
Fathomlight PixiJS / P01 / Make swimming feel natural
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/actors/diver.ts, src/actors/kestrel3d.ts.
Record the existing swim first. Improve hover, acceleration into a hip-led flutter kick, delayed knee and flexible fin follow-through, gliding, braking and reversals. Keep the current Blender rig. Let speed and effort shape the stroke. Preserve control authority, collision, oxygen, gear stats and normal travel times. Extract a small pose function only if useful.

Acceptance
Show matched before/after at gameplay scale and a close crop. From rest, swim right, coast, reverse, dive diagonally, boost and stop. Check both directions with touch and keyboard, bare and upgraded. Compare distance and stopping drift. Flag any input or camera lag separately.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P02

**Keep swimming through interactions**

```text
Fathomlight PixiJS / P02 / Keep swimming through interactions
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/main.ts visualAction and visualTarget, src/actors/diver.ts useScubaSwim.
Keep the accepted lower-body swim running during scan, collection and welding. Blend the working arm toward a reachable target in torso space, constrain shoulder and elbow, and ease back on release. Separate tool poses from generic busy states. Keep grapple, breach and ray riding distinct.

Acceptance
Show a moving scan, stationary pickup, interrupted weld and target behind the diver. Check both facings, no overhead snap, no leg reset, no phantom reach on opening a menu. Confirm each completed action still registers once.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P03

**Continue the same world across devices**

```text
Fathomlight PixiJS / P03 / Continue the same world across devices
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/ui/menu.ts and src/game/state.ts.
Exercise Move a save with disposable profiles. Improve the handoff only where needed. Show incoming and current progress before replacement, warn on a possible older copy and keep existing backup recovery. Preserve v1, code and file import. No account service, remote uploads or automatic merge.

Acceptance
PC profile builds and names a creature. Transfer to phone profile, earn an upgrade, return to PC. Compare base layout, inventory, creature identity, scans, gear and story flags. Test stale, corrupt and cancelled imports, recovery and autosave after reload. Never print codes. Label emulation.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P04

**Connect swimming, walking and gear**

```text
Fathomlight PixiJS / P04 / Connect swimming, walking and gear
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/actors/diver.ts, src/actors/kestrel3d.ts, src/interior, src/game/gear.ts.
Blend surface tread, descent and entry into an interior. Keep fins underwater, remove for indoor walking and restore on exit. Map actual saved gear to consistent attachment points across poses. Fix the first visible mismatch, keeping each upgrade recognizable.

Acceptance
Show one uninterrupted swim, surface, enter, walk, exit and dive with starter and late gear. Check boot clamping, door alignment, no floating feet or doubled equipment and persistence after reload.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```

## P04a

**Reduce startup reading and keep history searchable**

```text
Fathomlight PixiJS / P04a / Documentation efficiency
Follow AGENTS.md and docs/revival/Start.md. Use an isolated branch if P04 is active. Preserve the latest P04 status on integration. Keep changes to Markdown. Leave gameplay, dependencies, saves and running previews untouched.

Keep routine reading to the agent rules, Start, one board row and one prompt. Keep a short map for targeted lookups. Preserve previous decisions and history with working links. Keep Codex, Claude and Gemini aligned.

Verify relative links, milestone anchors, referenced source paths and archive fidelity. Measure the reading set in bytes and distinguish that from measured session tokens. Record any remaining duplication. Leave code extraction for the relevant gameplay milestone.
```

## P05

**Share diver and water behavior across planets**

```text
Fathomlight PixiJS / P05 / Share diver and water behavior across planets
Work in the Pixi revival checkout. Follow AGENTS.md and docs/revival/Start.md. Preserve existing edits, saves and bindings. PC browser is primary. Target playable 30 fps on iPhone 16 Pro. No deployment.

Start with src/main.ts Earth and Europa update paths, src/scene/sea3d.ts, src/scene/europaSea3d.ts.
Trace one duplicated action or water input at a time. Centralize common diver action, target, current and waterline inputs. Make planet-specific overrides explicit. Share a surface or wake calculation where equivalent. Keep ice, local chemistry, ray riding and Earth-only abilities separate. Avoid replacing both renderers.

Q3 findings at e59d633 in src/main.ts
- Earth 3603–3620 and Europa 7033–7034 both pass seven inputs. Share the 1.22 slipstream multiplier and thruster gating. Preserve Earth's 1.15 acclimation multiplier, pool and air-pocket levels, and Europa's bell and default waterline.
- Earth freeSwimming excludes suspended controls, peek, boost, boarding, scan, collection, flare and dart. Europa checks control, collection and scan. This gates surface reactions in Diver.update. Test interrupted ascents before deciding which exclusions to share.
- Earth 3161–3164 supplies action, target and visualCurrent. Europa 7015–7019 clears the target, handles different actions and does not explicitly refresh visualCurrent. Preserve Earth grapple and dart handling. Check Europa scanning against local targets.
- Test physical diver.current separately. Earth 3359–3374 sets race, squeeze and vent forces. Travel with nonzero prior currents and a target, then check both directions for stale state. Treat carryover as an unconfirmed risk. Preserve local flow.
- Keep Floe Ray riding 6998–7011 separate. Position before update, force free pose, suppress solo swim and respect gland lamp routing. Test dismount. Preserve P01–P04 swimming, quiet torso, arm reaches, fins and gear.

Acceptance
Replay swim, scan, turn, surface and resume on both planets with fixtures. Check stale Earth targets and currents after travel. Show one common tuning change reaches both without duplicated edits, then restore it. Preserve Earth footage.

Implement and verify in this pass. Use the relevant Fieldwork route. Return the result, evidence and any unverified point briefly. No separate planning response.
```
