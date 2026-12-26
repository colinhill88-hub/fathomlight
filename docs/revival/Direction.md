# Direction and technical decisions

[Start](Start.md) · [Board](Board.md)

## Painted features and overlays (P15b)

Every procedural overlay should look like part of the painting underneath it. Anchor light, motion and interaction effects to the actual glass, switch, joint or moving part in the source image. Apply the same crop, scale, rotation and placement to both layers. Preserve the shape of circular features. Omit decorative indicators without a matching feature and retain useful state feedback.

Check the result at play scale and wide zoom. Powered rooms should stay lit as Kestrel crosses a threshold. Fade distant effects gradually within the existing mobile lighting budget.

## Grand Sanctuary art

Colin wants entirely painted Grand Tank assets. Use separate original painted layers and sprites. Code handles placement, animation, interaction and UI. Replace missing visual assets with painted alternatives. Avoid procedural shape substitutes. See [A4](A4.md) for remaining artwork.

## Painted objects (P55, Dec 25, 2026, Colin)

Everything a player would recognise as a thing (a plant, a rock, a hill, an animal, a machine) comes from an original painting, a painted texture or an authored 3D model. Code places, moves, lights and assembles it. Light, water, fog, bubbles, caustics, wakes and silt stay in code. Reuse a painting before making one, and add variants only where repeats look copied. Keep the drawn version for `?art=procedural` and for while the art loads. Taking over from a drawn object, use up the same random numbers, so nothing after it moves.

Distant hills are soft and low in contrast, never rise above the waterline, and are not drawn where a painting already fills the view.

A painted rock covers the solid shape the diver bumps into, or the lamp shows a pale rim round it. If there is a way past its end, the end must look open (P56).

Pale stone that carries Choir light is toned down, so the light sits in its carving and does not flatten it (P59). Glows fade out softly, with no hard-edged ellipses. Cave walls keep a soft pale lip along the water, so the way can be made out without the lamp (P61). A small hollow in the rock has an uneven edge that darkens softly, never an even outline. Heat and light in a painted object come from its own painted cracks, with no lines drawn over it (P62).

## Earth scenery (P06a)

Earth defaults to painted backgrounds and terrain on both profiles when available. Compare the 3D version with ?scenery3d=on. The diver retains its own settings. Keep the upper ledge visible at the Shallows arch (1700, 185).

Base pieces are painted too (P10i, Colin): the 3D base renderers, inside and outside, are retired on every profile. The paintings they baked from draw instead. `earthBase3d.ts` is kept for reference and returns with ?base3d=on. Characters, vehicles and creatures keep their 3D models.

## Graphics budget (P10i)

Keep live WebGL contexts at 8 or fewer on every profile, because Android Chrome allows 8. A new 3D layer shares an existing context (the `KestrelRig` and `VehicleRig` pattern) or is created the first time it draws. Off-screen pictures use the game's Pixi renderer.

Tear down Pixi trees with `destroyTree` (`scene/destroyTree.ts`), not `destroy({ children: true })` or a bare `destroy()` on a container with children, and tear down a `Critter` with `Critter.destroy`. Repeated base visits must not grow retained memory after warm-up (P10i.1).

## One world, two ways to play

PC browser is Colin’s preferred experience. Preserve rich scenery, lighting, sharp text and detailed equipment. Aim for smooth 60 fps or better on the reference PC where practical. On iPhone 16 Pro aim for sustained, evenly paced 30 fps with responsive touch. Faster is welcome. Keep simulation, content, rewards and saves identical. Do not force desktop to use phone quality.

Low is for computers that cannot run the rest (P29b, Dec 22, 2026, Colin asked for it): it uses the phone's smaller art and drops the costly light effects, and nothing about play changes. A computer starts on Low only when its browser reports 4 GB of memory or less. Any other computer gets at most one hint that Low exists. Switching to or from it saves and restarts. `?graphics=low` on the address chooses it once, for sending to someone.

A canvas painted once gets its context from `stillContext` (`art/stillCanvas.ts`), or the browser keeps a second copy in graphics memory. Canvases redrawn every frame do not.

Move a save already supports code and file transfer with a destination backup. Validate this first. Between devices, transfer the latest copy before continuing and avoid advancing two independent copies. A backup is not conflict resolution. For automatic continuation, make a separate decision on account identity, hosting, privacy and operating cost. Require offline local play, revision checks, explicit conflict choice and recoverable previous versions before enabling remote writes.

## Keep the game, replace specific parts

The large src/main.ts coordinates nearly everything. Its size signals coupling, not the cost of starting over. A blank project would have to reproduce saves, touch controls, progression, discovery, gear and creature genetics before a comparison was credible.

1. Capture a reproducible behavior in the existing build. Keep the existing save boundary and controls.
2. Move a calculation out only when it helps the current feature. Start with character pose inputs and joint output. Keep motion, animation and rendering separable.
3. Share actions and water responses between worlds. Pass environment inputs such as current, surface height and local abilities explicitly. Keep themed art and exceptional rules local.
4. Replace a subsystem in isolation if repeated changes still require parallel fixes or measurements show it misses budget. Compare on identical fixtures and remove the obsolete path after parity. Retain legacy save readers.
5. Reconsider an engine rewrite only if a measured constraint survives an isolated prototype and a migration test preserves an advanced world.

## Earth first

Explore → scan or rescue → return home → improve a habitat or craft gear → reach somewhere new. Give every trip one memorable discovery and a visible homecoming payoff. Preserve free exploration. Progress from safe air and the reef through a living Sanctuary, industry, wrecks, deep expeditions, Choir contact and the Petrel.

Use Colin’s archway as the visual reference. Prioritize overlapping silhouettes, light falloff, useful landmarks and swimming space. Keep a modular Blender diver. Use layered paintings or pre-rendered architecture where profiling supports it. The Sanctuary should visibly reward habitat choices and affection while automation makes long expeditions safe.

Starter construction (P10c): the first dome, current turbine and Sanctuary tank of a save each cost less once (Kestrel reconstruction, 29 kg in all against 52.5 kg). Every later copy pays the normal recipe. One function, `pieceCost`, prices previews, checklists and payment. Each piece refunds only what it paid. Cancelling an unwelded frame returns its discount; dismantling a finished piece does not. Saves from before P10c count every dome, turbine or creature tank they hold as already discounted. Four starter deposits around the build basin keep the first dome within about 30 m of home; the rest still comes from the shelf and the sled wreck.

Creature tank retired; the Sanctuary tank is the only creature tank (P11c, Dec 16).

Creature room retired (Dec 16, Colin): eggs are laid into the tank and hatch there, and pairing needs no room. New players cannot unlock or build it; rooms in older saves keep working, so `PieceKind` `hatch`, its drawing and its panel stay.

One world, and an ending (P35a, Dec 24, 2026, Colin): Europa is gone. A second, thinner sea took work from the first and left the story without an end. The Petrel is still built, and she carries the Choir home while Kestrel stays. The game then goes on: the sea, the base and Linnea are still there, and no goal is set. The clay toy film stays, because the child in the bath is who all this belongs to. Old saves keep their Europa data unread; everything up to `4694e1b` in git still has the second world.

Fewer unlocks (Dec 19, 2026, Colin): cutting something already built is fine when the game is better for it. Finds and scans teach the critical gear and 9 optional blueprints; don't add another without removing one. Optional gear is better earned by doing something: the first creature to trust Kestrel earns the satchel, a ray the dash, a lantern shrimp the Echo visor, a cinder snail the heat cowl, the Hull Keeper the RD-2, and the first bud of Linnea's tail the flare launcher. Cut: stun dart, recompression room, ballast pod, sonar dome and habitat pod. The grabber arm gathers loose materials by itself, so the tractor beam is gone too. KS-1 refills Kestrel's own tank from the start. Retired items leave the `*_ORDER` lists and keep their definitions, so saves that decoded, queued or built one can still use it. The one exception is the stun dart, gone for every save since Dec 24, 2026, because nothing in the game shoots.

Creatures are the raw material source (Dec 21, 2026, Colin): in place of a factory game's resource nodes, the tank supplies the materials, the factory refines them into parts, and KS-1, then the Petrel, is the growing project that uses them.

Care decides the supply (P27a, Dec 21, 2026, Colin): trust raises how fast a creature works, and trust with its tank's Harmony decides how many of its pieces are fine. A fine piece counts double at the press and the works, so good care shortens the ship. Keep the factory deeper, not wider: one press with three recipes, no new machines, and at most three inputs for a Petrel part. Nothing may need fine pieces.

No waiting for its own sake (P28a, Dec 21, 2026, Colin): finding the last clue teaches the blueprint on the spot, with no Lab step, and the Workshop still builds it. One required bred pattern on Earth, the Petrel's: the Choir's song opens to animals caught in the wild. Young grow up in 8 minutes, and trust makes that as much as half again as fast. New bases have no Lab; older ones keep theirs as a records room.

Trust teaches the gear that opens the map (Dec 21, 2026, Colin): a glowfin the dive light, a tinker crab the seized grapple, a puffcap the sonar pulse. The Workshop builds them. Befriending a species must be possible before its gear is needed, which is why the sonar is not the chime seahorse's: it lives past the places sonar opens.

The tank asks for a choice (Dec 21, 2026, Colin): it holds 12, and each species has one like or one dislike, shown before the animal goes in. A disliked neighbour stops growth and materials but never makes anyone sleepy. The rest wait in the reserve, which still counts for patterns and Petrel keys. Animals already together in older saves are used to each other, and nobody is turned out of an over-full tank.

First contact has the screen to itself (Dec 21, 2026, Colin): no HUD, the Choir centred, and on the last note the opening's bathtub in the Choir's colours. The bathtub returns only at moments like this.

Dungeon walls are paintings of real rooms, drawn to Kestrel's scale, and carry no gameplay: platforms, foes and finds are always drawn in front of them. Human wrecks are riveted, worn and industrial. The Choir's rooms are grown from shell and nacre, with no pipes, lamps or metal.

One look for every menu (P49, Dec 25, 2026, Colin; replaces the three materials). Dark glass with no frames or textures, an italic brass name at the top, a round cross to close, and plain rounded tiles and pills, all set in `src/ui/expedition.css`. Say each thing once, in one short line, by its plain name: no catalogue codes. Numbers show only when they help a choice, a problem shows alone, and longer notes stay folded. A pale fill means chosen, or the one main action.

Creatures are company, not only supply (P28b, Dec 21, 2026, Colin): each hums its own pattern, quietly, at most four at once, in a scale that cannot sound the Choir's chord. One that trusts Kestrel can dive beside him. The lightless grotto is the glowfin's place, and the glowfin has to trust him first. Crawlers stay in the jar until they reach their own work.

The tank has no modes for affection (P28c, Dec 21, 2026, Colin): a tap opens a creature’s card, a hold is a touch, and choosing a mate starts from the card and shows what the young might look like. New ways to care for a creature go on the creature, not in the toolbar. Making room in a full tank by resting creatures in the reserve stays the player’s own choice.

A new game opens by the buoy with one goal on screen (Dec 21, 2026, Colin). The build site is found later, once the drone works. When several things are in reach, Collect takes a one-off find first, then what the current goal is short of, then the nearest.

Neglect costs work, never the animal (P30a, Dec 22, 2026, Colin): there is no sickness. A creature short of something gets sleepy, dims and makes nothing until it is looked after, for as long as that takes, and one meal always wakes a hungry one. Nothing goes dormant, so the Revival pool is gone, and the strongbox that held its drawings now holds glowing blooms.

The factory matters before the Petrel (P30b, Dec 22, 2026, Colin): KS-1 is its first big project, built in three stages from what the creatures and the press supply. Hand-gathering still works, only slower. No new machines for it. The Petrel then asks for more of the same skills.

The chain is a circle (P38, Dec 24, 2026): creatures feed the press, the press builds homes at sea, and the friends in them feed the base. Letting a creature go must never feel like losing a worker. A home asks for plating and at most two other things, needs no upkeep, and always gives Kestrel something himself: air and a light. The same circle should carry over to any new water the giant visits.

Rooms link themselves (P50, Dec 25, 2026, Colin). Building a room near storage is all it takes; nobody has to learn wiring. Lines that draw themselves are free, a line the player removes stays removed, and what the player draws is never changed. A press on its own line stops once `PRESS_STOCK` parts are stored, and creatures' lines at `RAW_STOCK` of a kind, so nothing scarce is used up and no shelf fills with kelp unasked. Hand-drawn lines are for tuning: no goal or lesson may need one.

Only KS-1 opens the way to the Choir (P30b, Dec 22, 2026, Colin): the ring of the stone door seals against a hull, not a diver. Her deep shell carries the song, so the resonator comes with it. The door then stays open. Anything the story needs KS-1 for must leave a way to get her back, which is why a powered dock can call her home. Losing her costs the trip and no more (Dec 25, 2026, Colin): in her berth the crew always patches her to a quarter hull for nothing, and full mending takes plating.

A big machine is a puzzle in three short lessons (P30c, then P45, Dec 24, 2026, Colin). Each step adds one rule, said in one line as it starts, with one hint if it drags. An opening never does more than the step it is in, and leaving starts it over. The world does the work, not the net: a wall, a loose shield, a speaker, Kestrel’s own footsteps. Every attack has an answer on keyboard, pad and touch, and its wind-up happens on screen and lights the boss. There are no blackouts from machines any more (P44).

Small machines can be won over (P31a, Dec 23, 2026, Colin; the idea comes from his Unity version). A machine that has come home is yellow with one warm amber eye, has one job at the base, and there is room for six (P44; it was three). A spider tick with nothing to carry runs in a wheel for a few watts (P54, Dec 25, 2026, Colin): a pleasant extra to see, never the cure for a base that is short. Letting one go sends it back to its wreck.

Nothing is shot (P44, Dec 24, 2026, Colin). Kestrel catches machines with a net, and the skill is in the timing: each kind has one moment when it cannot get away, and a net thrown at any other time slides off. A machine can knock him over and nothing worse, and neither he nor it ends up in the bilge for it. The knots slip loose around anything alive, so the net is never used on a creature. Deep-sea hunters are avoided. Linnea ties the knots. The big ones are puzzles, not fights (P45): the Hull Keeper is tricked into a wall, switched off and brought home as a heavy lifter, with a place of its own; the blind Array Warden is led to its charger with sound, and stays there.

Linnea’s requests are the only small jobs (P31b, Dec 23, 2026, Colin). Two at a time, take one, and the two always differ in what they need and what they give. No timers and no failing. If one reward becomes the obvious pick every time, weaken it. They are also the only trade (P32b, Dec 23, 2026, Colin): no money and no shop. Decorations come from her and the book, and a keepsake for the quarters is earned by the deed it remembers.

KS-1’s crew are creatures (P31c, Dec 23, 2026, Colin). Two seats, one of a species, chosen at the dock. A rider makes nothing at home, so each trip is a choice. New abilities for her go to creatures, not to new modules.

The Petrel is three stages and five deliveries (P32c, Dec 23, 2026, Colin): few, big and different, never the same part again. Each delivery must change how she looks on the platform and give Kestrel something at once. Creatures are asked for once a stage, not once a delivery.

Raised creatures bring the sea back (P33, Dec 23, 2026, Colin): the home reef is always beautiful, and the water beyond it is faded until its animals come home. Only grown creatures count, so raising them matters. Every step must be plain to see from the water, not only in a menu, and wait until Kestrel is there to watch it. Friends keep their names and those that trusted him swim up to him. Nothing fades again and nothing is timed.

Faded water is pale and empty, never dark (P36b, Dec 24, 2026, Colin). The mist belongs behind things: near rock, animals and Kestrel stay crisp and he keeps his own colours, so he is always easy to find. Coming back means colour, and a step must never look darker than the one before it.

Linnea’s tail is the sea’s recovery you can love (P35b, Dec 24, 2026, Colin). An old net had it long ago; axolotls grow things back, but not in grey water. It shows a bud after the first step the sea takes, more with each, and all of it at the last. She is cheerful about it: never sore, never sad, nothing graphic, and she never asks him to hurry. She tells him once, and says one new thing at each stage. Pictures of her from outside the game’s clock (the ending) hide her tail, so they are true at any stage.

Linnea looks like her painting (P37, Dec 24, 2026, Colin). `src/art/creatures/linnea.webp` is the reference for any model of her: big head, large amber eye, rosy cheek, clear smile, cream jaw, coral and peach. She is bigger than life because she matters that much. Her gills and catchlights take no ink line.

Kestrel looks like his painting too (P39, Dec 24, 2026, Colin). `docs/art/kestrel_for_meshy.jpg` is the reference: his face fills the porthole, the suit is worn sage canvas, the leather is broad and dark. Judge him at the size he is played at, where the suit has to stay lighter than the water behind it. Bolts, buckles and hair take no ink line.

Each attachment is told apart by its shape and one main colour (P46b, Dec 24, 2026, Colin): red flare, brass and steel tanks, wooden grapple, green visor, silver cowl. A new piece of gear needs a `Gear_*` model, a card in the Field kit and its best side in `LOOKS` (`src/ui/kestrelPortrait.ts`). The light on a chosen piece is gold, never a Choir colour. Broad metal seen face on uses the `plate` finish; a full metal goes nearly black there.

The first friend goes home in front of her (P36a, Dec 24, 2026, Colin). The best idea in the game must not wait to be found: a new player should reach it within about 20 to 35 minutes. Linnea waits where the reef’s colour stops. She asks once, never presses, and says keeping it is all right too. She never asks for the only creature in the tank, nor for a glowfin that has not taught him its light. Nothing covers the colour coming back: no banner, no goal line, and the camera eases in while she shows the bud.

Letting a creature go is never punished (Dec 23, 2026): whatever it taught the base goes on counting (`known` in `game/sea.ts`), so nobody is kept in a tank just to be counted.

The giant under the base (Dec 23, 2026, Colin): the ground starts as a plain stepped hill with only hints of a shape, and ends, as the sea recovers, with plates, a flipper and a closed eye showing. Nothing in the game says what it is before the eye opens, and nothing denies it. Both paintings share one outline, which is the ground Kestrel swims against, so change the ground and the paintings together. Saves were broken for this once; the giant’s journeys must not need it again.

Friends share creatures, not progress (P32a, Dec 23, 2026, Colin). A bottle holds one egg’s looks and nothing about the sender, and needs no server or account. Radiance, an heirloom line and the Choir’s touch are earned at home and do not travel. Links already sent must keep opening, so the format in `game/bottle.ts` only grows at its end.

The goal line runs the whole story (P29f, Dec 22, 2026, Colin). After the dive light it follows Linnea's steps to the Petrel's launch: it says where to go, she hints at how. It shows in full for 20 seconds, then shrinks to a name and a distance. It is the same goal indoors and out (P51, Dec 25, 2026): a sleepy resident has its own notice and never takes the line. Indoors the banner keeps off the room signs.

A stop explains itself where it happens (P52, Dec 25, 2026): a room, tank or pair that waits says why in a few words, on the spot, and offers the cure in one press when there is one. No new panel, and no cure that would not work.

Care economy (P10): every food action has one cost and one effect, checked and paid before anything appears. Kelp flakes and each special treat cost 1 kelp fibre; flakes feed every eater once, treats never feed. Hand-feeding stays free on its cooldown and builds trust; after the free first meal it only tops hunger up to 50%, so meals come from fibre or a powered feeder. Care advances only with play time. Trust earned by hand-feeding and lure play stays permanently with each resident, including progress below the recognition threshold. Automation sustains needs without earning trust. Special treats consume fibre only if at least one resident benefits.

The giant’s trips (P40, Dec 24, 2026, Colin chose the place). A trip must play differently from home, not only look different: under the ice the surface is a roof. It costs spare raw material, never fine parts, and never the last of a pile; swimming home is always free. The first trip is a meal, each later new place a snack, and a place it knows costs nothing (P53, Dec 25, 2026, Colin). What the lines keep in storage by themselves must always leave it something to eat. The base comes along whole. Friends let go there do not count towards the home sea or Linnea’s tail. The trips come after first contact and belong to the story (P47, Colin, Dec 24, 2026): each place holds one thing the Petrel can’t be built without, a fallen star for her hull, a mangrove seedling for her garden, the note of the drowned bell for her core. One friend let go is enough to reach it, the choice of place stays free, and the base, the goals and the home sea’s steps go on working while he is away. The friends Kestrel lets go are what lets him go further, and homes for friends are his air. Colin chose the second place before he had played the first, so both stay easy to change.

The river mouth (P42, Dec 24, 2026, Colin chose the place). The water moves, and only there: the home sea always keeps its level. The tide never harms Kestrel. It sets him down gently, lifts him gently, and leaves air wherever it leaves him. A bell says when it turns, so nobody has to watch a clock. Low water is for walking and digging, high water for getting over the bank. Mud finds are spare raw pieces, a few each tide, never fine parts. KS-1 stays behind at the passage, because it is too shallow for her.

The strays (P43, Dec 24, 2026, Colin). The tide leaves one small animal behind at a time, and Kestrel carries it to the water it looks towards. The race with the tide is gentle: if he loses, it swims off happy and is there again next time. Rescued friends make an existing chore better (they turn the mud over and find what the base has least of) instead of paying out something new. There are four, then it is done.

The drowned village (P46, Dec 24, 2026, Colin chose the place). It is quiet, never sad: nobody drowned here, people moved up the hill long ago and left the houses to the sea. The houses are for going into, so every broken wall that looks like a way in is one, and the front fades when he is inside. The octopus is a playmate, not a quest giver. It wants to be found, waves when he is near, and its presents stay small. Where finding is the game, the goal line names the place to search and helps more only the longer he looks (P53, Dec 25, 2026, Colin).

The first Choir-touched egg is earned, not drawn (P53, Dec 25, 2026, Colin): two parents that trust Kestrel with all four hearts bring it. Luck still brings one by the fourth egg, and all the later ones.

One voice at a time (P41, Dec 24, 2026). Call `hud.toast` with the kind that fits: `item` or `done` answers a press, `warn` is danger, `place` is somewhere just reached, `big` is a lesson, `news` happened without him and makes no sound. If a reward card says it, use `hud.note`, which only files it under Lately. Never write a notice to repeat a card.

Less on screen (P48, Dec 25, 2026, Colin). One line at a time: a warning takes the goal’s place, and the goal never carries two jobs. The HUD shows what Kestrel carries and what needs attention, nothing that is simply fine. A hint goes away once its lesson is learnt. The tank has one score, one row of buttons and one card. A panel lists what can be done there, not what is already done or shown elsewhere.

Thumbs (P48). Nothing on a phone may need a thumb resting on the thing being looked at. A tap opens a panel; only doors and real work are held. A press clicks only what it began on.

Creature and sub models (P48). Each is modelled on its own painting and judged at the size it is played. Bred traits are separate named parts, so a pattern or fin can be switched on. KS-1 is copper and brass with warm lights only. Each module has one shape and one main colour, and the pale stone with cyan and violet lights is the Choir’s, worn only after first contact.
