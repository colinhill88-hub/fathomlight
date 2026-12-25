import { Application, BlurFilter, Container, Graphics, RenderTexture, Sprite, Texture, UPDATE_PRIORITY, getMaxFragmentPrecision, getTestContext } from 'pixi.js';
import { useSnapRenderer } from './ui/creatureSnap';
import * as roomArt from './interior/roomArt';
import { enableWreckArt, updateWreckArt, type WreckSite } from './interior/wreckRooms';
import { paintedKindOf } from './interior/paintedRoom';
import { isKey, keyName, keysFor, padFor, padName, type Action } from './controls/bindings';
import { destroyTree } from './scene/destroyTree';
/** Phase 13: the first key bound to an action, for messages. */
const keyLabel = (a: Action): string => keyName(keysFor(a)[0] ?? '?');
import { along, FADE, fadeAt, farewell, goHome, homeLine, inOpenWater, preview as homePreview, swimIn, SHOAL, isAwayWater, within, shownStep, stepLine, stepOf, STEPS, STRETCHES, stretchOf, WATERS, cap as capital, type StretchId } from './game/sea';
import { bringStar, dropStar, liftStar, SEED_X, seedState, STAR_KG, STAR_X, starState, starX, takeSeed } from './game/treasures';
import { PLACES, scarcest, beenThere, COLD_BREATH, digMud, fed, feed, grazeDue, headHome, holesOpen, hungry, isAway, KEEP_BACK, mealFor, MOUTHFUL, MUD_SPOTS, mudHolds, mudLeft, mudPieces, tended, placeWhole, readyToSwim, setOff, songDue, spareCount, wantsFor, spare, tideTime } from './game/trip';
import { iceArtUrl, iceTexture, loadIceArt } from './art/iceArt';
import { loadRiverArt, riverArtUrl, riverTexture } from './art/riverArt';
import { IceWater } from './world/iceWater';
import { west, type Place } from './world/west';
import { BOAT, RiverWater } from './world/riverWater';
import { bringHome, looks, strayNow, straysHome, wantsIt, type Stray } from './game/strays';
import { StrayAnimals } from './world/strays';
import { loadVillageArt, villageArtUrl, villageTexture } from './art/villageArt';
import { VillageWater } from './world/villageWater';
import { BELL, HOMES as VILLAGE_HOMES } from './world/villagePlan';
import { foundIt, GAME, GIFT_PIECES, giftsLeft, hasClapper, hiding, lived, lookFor, PRIZE, ringBell, ringsItself, tags, takeGift } from './game/village';
import { seaLevel, TIDE_CYCLE, tidePhase, tideRun, type TidePhase } from './game/tide';
import { Regrowth } from './world/regrowth';
import { FriendHomes } from './world/friendHomes';
import { giveParts, homeBuilt, homeRate, partsCarried, partsLeft, partsText, residents, tickHomes } from './game/homes';
import { EYE, NOSE, PAINTED, Sleeper } from './world/sleeper';
import { eyeOpen, ROCK_SCANS, rockScan, shedSeen, stir } from './game/hill';
import { LodeArt, LODES, LODE_REGROW, LODE_SECONDS, lodeAt, lodeFirst, lodeWait, lodeY, type Lode } from './world/lodes';
import { ControlHelper, type HelperMode, type HelperPref } from './ui/controlHelper';
import { perf, PerfOverlay } from './dev/perf';
import { PostStack, ZoneWeights } from './fx/post';
import { Bench, BENCH, BENCH_SCENES, STILL, scenePos, seedBenchSave } from './dev/bench';
import { mobileProfile, touchProfile, lowProfile, FxToggles, loadChoice, loadFx, pixelRatioFor, renderBoost, renderScale, RENDER_SCALE_MIN, Preset, PresetChoice, resolveChoice, saveChoice, saveFx } from './presets';
import { Water } from './scene/water';
import { Sea3D } from './scene/sea3d';
import { Shafts3D } from './scene/shafts3d';
import { SkyLife } from './scene/skyLife';
import { shallowNightTint } from './fx/shared';
import { isWaterAir, ventLensAt, WaterMotion } from './scene/waterMotion';
import { SurfaceMotion } from './fx/surfaceMotion';
import { moonpoolOf, POOL_HALF_WIDTH } from './world/moonpool';
import { WaterWake } from './fx/waterWake';
import { Backdrop } from './scene/backdrop';
import { MarineSnow, SnowLight } from './scene/particles';
import { ZoneBackdrop } from './scene/zonebackdrop';
import { loadShallowsArt, loadShallowsKelp, loadShallowsSeabed, ShallowsBackdrop } from './art/shallows';
import { BiomeGroundLoader } from './art/biomeGround';
import { Backdrop3D } from './scene/backdrop3d';
import { Terrain3D } from './scene/terrain3d';
import { loadPaintedDiver } from './art/paintedDiver';
import { loadPaintedSuit } from './art/paintedSuit';
import { loadForestMidground, loadForestOutcrop } from './art/forest';
import { loadWreckShelfMidground } from './art/wreckShelf';
import { loadWorldArt } from './art/worldArt';
import { loadHillArt } from './art/hillArt';
import { loadWildArt } from './art/wildArt';
import { loadCaveArt } from './art/caveArt';
import { loadMachineArt } from './art/machineArt';
import { initSettingsUI } from './ui';
import { Input } from './input';
import { Diver, type KitLook } from './actors/diver';
import { SWIM, type SwimContext, swimAction, swimDrive, visualCurrentOf } from './actors/swimInputs';
import { MAG } from './game/magboots';
import { Walker } from './actors/walker';
import { SiltPuffs } from './fx/siltPuffs';
import { Glowfin } from './actors/glowfin';
import { Bubbles } from './fx/bubbles';
import { Light, Lighting } from './fx/lighting';
import { Scenery } from './world/scenery';
import { bagRestingPlace, EFFORT, Pickups, type BagEvent } from './world/pickups';
import { isFangfish3DLoaded, School, setFangfish3DEnabled } from './actors/school';
import { TrenchGlow } from './actors/trenchGlow';
import { Stelly } from './actors/stelly';
import { releaseWildlifeBiome, wildlife3dStats } from './actors/wildlife3dPool';
import { mulberry32 } from './rng';
import { OceanCapture, type OceanRect } from './interior/oceanCapture';
import { HousingSea } from './interior/housingSea';
import {
  bakeSkyVisibility,
  CAVE,
  CAVE_GATE_X,
  caveBottom,
  caveTop,
  boom,
  FOREST,
  RECORDER_X,
  GROTTO,
  groundY,
  inCaveTunnel,
  isSolid,
  airPockets,
  BRACKETS,
  caveFloor,
  inShape,
  inKelpCaves,
  inLightless,
  LIGHTLESS_EDGE,
  KC,
  KC_FINDS,
  KELP_WALL,
  kelpWall,
  FOREST_KELP_WALL,
  forestKelpWall,
  smooth,
  CORVINA,
  LURKER_DENS,
  RACE,
  race,
  raceAt,
  raceBlocksEast,
  BOOT_LOCKER_X,
  cv,
  CV_HATCH,
  hidden,
  HIDDEN,
  seam,
  SEAM,
  SALVAGE,
  SALVAGE_REGROW,
  WRECK_SHELF,
  WRECKS,
  SPAWN,
  START,
  WORLD_H,
  WORLD_W,
  WORLD_X0,
  ice,
  PACK,
  setWest,
  waterTop,
  PASSAGE,
  SEA_X0,
  WU_PER_METRE,
  CRUSH,
  crushRate,
  TRENCH,
  cleft,
  CLEFT,
  CLEFT_FINDS,
  FULMAR_HATCH,
  FULMAR,
  TR_BUOY,
  TR_PROBE,
  TR_VENTS,
  TR_LANTERNJAWS,
  TR_STALKERS,
  TR_SPIDERS,
  SANCTUM,
  sanctum,
  inSanctum,
  BUOY_X,
} from './world/terrain';
import { DeepHunters } from './actors/deep';
import { FULMAR_MAP, FULMAR_OPTS, fulmarLayout } from './interior/fulmar';
import { hasArray, FRAGMENTS, nextFragment, signalStatus, tickSignals } from './game/signals';
import { PETREL_DELIVERIES, deliverToWorks, nextFind, partHow, worksValue, petrelDone, canLaunch, petrelScald, petrelStatus, stageOf, tickPetrel } from './game/petrel';
import {
  bagHasRoom,
  bagLimits,
  bagLoad,
  bagWeight,
  carriedKg,
  clearSave,
  diverLimits,
  DRONE_REPAIR_COST,
  droneWeldRate,
  listBackups,
  loadSave,
  MATERIAL_ORDER as MATERIALS_LIST,
  MATERIALS,
  type MaterialId,
  maxOxygen,
  RECENT_SECONDS,
  restoreBackup,
  SaveData,
  saveFailed,
  saveLabel,
  TANK_BONUS,
  writeSave,
} from './game/state';
import { Drone, REPAIR_SECONDS } from './actors/drone';
import { Scanner } from './game/scanner';
import { SurfaceFx } from './fx/surface';
import { Hud } from './ui/hud';
import { diving, homecoming, produced, firstDelivery, type DiveOutput } from './game/homecoming';
import { DiveWatch } from './ui/watch';
import { BaseLayout, berthOf, CELL, cellOpen, GRID_BASE, GRID_X0, GRID_X1, isDone, onSeabed, isStoreKind, isTankKind, pieceCode, PIECES, pieceRect, POWER_MAKE, settleShift, TURBINE_LIMIT, Placed, shapeOf, SORT_BAY, STORAGE_PER_POD } from './game/base';
import { Sub } from './actors/sub';
import { airClock, crewPatch, DENT_PER_SPEED, DENT_SPEED, docks, fitOldSub, fitSection, holdKg, isSubSilent, KS1_SAILS, KS1_STAGES, ks1Done, ks1Frame, ks1Rest, ks1Spent, ks1Status, lackText, ringReady, SECTION_SECONDS, stockKs1, SUB_AIR, SUB_HUNTER_DENT, subDock } from './game/sub';
import { DockMode } from './ui/dock';
import { BaseView, BuildOverlay, storageCapacity } from './world/basegfx';
import { autoLink, linkNote } from './game/autolink';
import { exteriorReadings } from './world/exteriorReadings';
import { BuildMode } from './ui/build';
import { Wildlife } from './world/wildlife';
import { TankLife } from './world/tanklife';
import { loadTankArt } from './art/tankArt';
import { loadCreatureArt } from './art/creatureArt';
import { Creature3D } from './actors/creature3d';
import { getPropArt, loadPropArt } from './art/propArt';
import { artLoaded, nearArtProgress, setArtPlace } from './art/artStream';
import { SupplyBuoy } from './world/supplyBuoy';
import { DriftBottle } from './world/driftBottle';
import { arrivalText, bottleArrives, bottleCodes, bottleHash, openBottle } from './game/bottle';
import { PetrelView } from './world/petrelView';
import { PetrelPanel } from './ui/petrelPanel';
import { PETREL_X } from './world/petrelView';
import { ExchangePanel } from './ui/exchange';
import { earnKeepsakes, INSIDE_CORVINA, keepsakeLine } from './game/keepsakes';
import { linneaOrderLine, orderReady, orderRewardName } from './game/orders';
import { Escort } from './actors/escort';
import { diveCompanion, divesWith, shyGlowfin } from './game/companions';
import { HUM_STEP, humPhrase } from './game/hum';
import { Critter } from './actors/critters';
import { CareMode } from './ui/care';
import { SanctuaryView } from './scene/sanctuaryView';
import { CreatureCard } from './ui/creatureCard';
import { HatchReveal } from './ui/hatchReveal';
import { an, book, claimBookRewards, settleGifts, matchesRequest, hatchTier, kindName, record, requestText, restock, rewardText, showToLinnea, sweepBook, topUpRequests } from './game/collection';
import { firstDiveCue, goalMaterials, type FirstDiveCue } from './game/firstdive';
import { firstHome } from './game/firsthome';
import { nextStepCue } from './game/nextstep';
import { storyCue, wreckCue } from './game/storygoal';
import { clearSpot, type Box, type Shift } from './ui/cuespot';
import { emptyJarForBlackout, initFirstRescue, RESCUE_NOTE, settleResident } from './game/firstrescue';
import { greenhouse } from './ui/greenhouse';
import { KNOWS_KESTREL, clashesIn, fitNote, keepOldNames, settleOldMates, TANK_FULL, creatureName, creaturesIn, releaseFromJar as releaseJar, jarRoom, newCreature, putInJar, takeFromJar, PLANTS, SPECIES, tankCapacity, tankDataFor, tankNumber, tickCare, wildAllowed, WILD_CAP } from './game/creatures';
import { airFactor, currentFactor, EEL_REACH, eelShock, firstRide, glowfinMarking, GLOWFIN_REACH, knockFactor, patchHull, perk, RIDER_PERK, riders, speedFactor } from './game/riders';
import { creatureMilestone, creatureSiteHint, type CreatureSite } from './game/discovery';
import { HatchPanel } from './ui/hatch';
import { COLOURS, traitsOf, traitText } from './game/traits';
import { RatesPanel } from './ui/rates';
import { powerSays } from './game/power';
import { tankWaits } from './game/mates';
import { pressStatus, Factory, TRAY_CAP, FARM_TRAY, bedsOf, heldIn, hold, machineData, pressRecipe, PRESS_MAIN, PRESS_SECOND, recipeText, setPressRecipe, spareCopper, type PressMakes, PRESS_PLATE_CAP, whorlMult, whorlsFree } from './game/factory';
import { LinesView } from './world/linegfx';
import { StationMode } from './ui/station';
import { earnTrustGear } from './game/trustgear';
import { TAIL_GIFT_LINE, tailGrown, tailStage, tailTalk } from './game/tail';
import { Ending } from './ui/ending';
import { awardKeeperGear, DIVE_LIGHT, FINDS, GEAR, hasGear, LAMP, learnBlueprints, signalArrayNote, OTHER_BLUEPRINTS, PIECE_BLUEPRINTS, RESEARCH, tickStations } from './game/gear';
import type { BlueprintId, FindId, CreatureData, GearId, SpeciesId } from './game/state';
import { audio } from './audio/engine';
import { SoundDirector, WorkKind, zoneMix } from './audio/director';
import { Lurkers } from './actors/lurker';
import { Interior, InteriorEvent } from './interior/interior';
import { CORVINA_MAP, CORVINA_OPTS } from './interior/corvina';
import { ENGINE_MAP, ENGINE_OPTS, engineLayout } from './interior/engineRoom';
import { CombatLayer, type CombatHooks } from './interior/combatLayer';
import { hintLine, roundLine } from './game/bossTalk';
import { KEEPER_BEATEN, combatOn, engineDoorOpen, keeperBeaten, mendSuit } from './game/combat';
import { HELPER_ROOM, HELPERS, helperRoom, letGo, stillWild, winOver } from './game/helpers';
import { BaseCtx, BaseHooks, OCEAN_POOL_DEPTH, baseSignature, buildBaseLevel } from './interior/baselevel';
import { SCAN_ENTRIES } from './game/scanner';
import { CHOIR_AT, ChoirForm, HEART_MAP, heartOptions, PLINTH_AT } from './interior/sanctum';
import { Contact, type ContactCompanion, type ContactWord } from './ui/contact';
import { choirSong, companion, companionWord, type ChoirSong } from './game/choirSong';
import { markSeen, ZoneMap } from './ui/zonemap';
import { PadNav } from './ui/padnav';
import { Menus } from './ui/menu';
import { IntroCutscene, preloadIntro } from './ui/introCutscene';
import { loadImageTexture } from './art/imageAssets';
import choirUrl from './art/contact/choir.webp';
import choirMobileUrl from './art/contact/choir-mobile.webp';
import { GearFx } from './world/gearfx';
import { initSoundUI } from './ui/sound';
import { Rewards, type RewardSpec } from './ui/reward';
import { FieldKit } from './ui/fieldkit';
import { ReleaseLatch } from './controls/latch';
import { discardFromBag, fullBagText, kgShort, showKg } from './game/bag';
import { gatherBrake } from './game/reach';
import { LinneaActor } from './world/linnea';
import { LINNEA_TALK_RANGE, linneaGreeting, linneaPlan, markLinneaMet } from './game/linnea';
import { LinneaSpeech } from './ui/linneaSpeech';
import { gearReward, kitReward, major, moduleReward, notable, researchReward, tankReward } from './ui/rewardSpecs';
import { checkAchievements } from './game/achievements';
import { CHOIR_NOTE_HZ, SONGS, canSingResonator, type SongDef, type SongId } from './game/songs';
import { ResonatorBar } from './ui/resonatorBar';
import { CORVINA_SURGE_SECONDS, FULMAR_EAST_EXIT, KC_FLUME, canOpenKcFlume, corvinaSurgeLevel, fulmarWardenBeaten, triggersCorvinaSurge } from './game/climaxes';
import { crumb, lastCrash, startCrashLog } from './dev/crashlog';
import { guardTextures } from './scene/safeTextures';
import { fitPetrelSave } from './game/petrel';

declare const __BUILD_ID__: string;

/** How many world units fit in the screen's height. Fixed, so every device frames the scene the same. */
const VIEW_H = 640;
/** The camera zooms in on a creature tank while tending it. */
const VIEW_H_CARE = 235;
/** Milestone 6: driving the sub shows more water; the dock panel frames the dock. */
const VIEW_H_SUB = 820;
const VIEW_H_DOCK = 470;
/** Milestone 7: the Lab and Workshop panel frames the piece. */
const VIEW_H_STATION = 400;

/*
 * How a frame is drawn (back to front):
 *  1. Water: a shader paints the open water, surface and light shafts.
 *  2. Backdrop: distant rock ridges with parallax and depth fog.
 *  3. Lit layer: sand, rock, plants, fish and the diver are drawn flat into an
 *     off-screen picture, then the lighting shader lights it onto the screen.
 *  4. Emissive: things that shine (lamp lens, lures, anemones) drawn unlit.
 *  5. Glow: soft copies of the shining things, drawn small, blurred and added.
 *  6. Marine snow in front of everything.
 *  7. Scanner brackets and beam, on top (unlit, world space).
 *
 * Game rules for milestone 2 (oxygen, blackout, pickups, scanning, saving)
 * are in the frame loop below; the pieces live in src/game and src/world.
 * Milestone 3 adds the base: rules in src/game/base.ts, drawing in
 * src/world/basegfx.ts and build mode in src/ui/build.ts. Base pieces are
 * drawn in the lit layer behind the diver; dome glass is drawn in front.
 */

/** The diver breathes when their helmet is at the surface. */
const SURFACE_Y = 40;
async function boot(): Promise<void> {
  // The crash trail: did the last session end without the browser closing it? (src/dev/crashlog.ts)
  const crashNote = startCrashLog();
  const host = document.getElementById('game')!;
  const urlq = new URLSearchParams(location.search);
  const livingCreatures = urlq.get('creatures') !== 'original';
  const livingBases = urlq.get('bases') !== 'original';
  const housingOcean = livingBases && urlq.get('housingOcean') !== 'original';
  const panorama = housingOcean && urlq.get('panorama') !== 'original';
  const surroundHousing = panorama && urlq.get('housingSurround') !== 'original';
  const modularHousing = surroundHousing && urlq.get('housingHull') !== 'original';
  const fidelity = urlq.get('render') !== 'original';
  let choice: PresetChoice = loadChoice();
  let preset: Preset = resolveChoice(choice);

  const app = new Application();
  await app.init({
    preference: 'webgl',
    // G1: the screen is only ever a full-screen quad (the post pass) plus thin overlays, and the
    // world's edges are antialiased in the pictures it is drawn from, so canvas MSAA bought nothing.
    antialias: false,
    background: '#0b2a33',
    resolution: pixelRatioFor(preset, window.innerWidth, window.innerHeight),
    autoDensity: true,
    width: window.innerWidth,
    height: window.innerHeight,
    powerPreference: 'high-performance',
  });
  host.appendChild(app.canvas);
  const renderer = app.renderer;
  guardTextures(renderer);
  // P10i: Pixi keeps a hidden WebGL context alive only to test shader precision. The answer is cached
  // once asked, so release that context (phones allow about 8 live ones).
  getMaxFragmentPrecision();
  getTestContext()?.getExtension('WEBGL_lose_context')?.loseContext();
  // Creature portraits draw with this renderer instead of a second one of their own.
  useSnapRenderer(renderer);
  perf.attach((renderer as unknown as { gl: WebGL2RenderingContext }).gl);

  // Progress from the last visit (or a fresh start at the Kestrel buoy). Read first, as it says which water the giant is in.
  const loaded = loadSave(START.x, START.y);
  const save: SaveData = loaded.data;
  setWest(save.trip?.at ?? 'ice');
  // Baked daylight/shadow map for the whole world (soft shadows under rock).
  const mask = Texture.from(bakeSkyVisibility(8, 3));
  mask.source.style.addressMode = 'clamp-to-edge';
  mask.source.style.scaleMode = 'linear';

  // Off-screen pictures for the lit layer and the glow layer.
  const litRT = RenderTexture.create({ width: 4, height: 4, antialias: preset.litMsaa });
  const glowRT = RenderTexture.create({ width: 4, height: 4 });
  // Graphics session G1: the world is drawn into one picture (half-float where the device can), then
  // the post stack (bloom, tone mapping, grading, vignette, grain) turns it into the screen.
  const post = new PostStack(renderer, glowRT, litRT);
  /** Everything of the world that goes through the post stack. Not on the stage: it is drawn into `post.sceneRT`. */
  const hdrRoot = new Container();

  const waterExp = urlq.get('waterExp') !== 'off';
  const motion = urlq.get('water') === 'original' ? undefined : new WaterMotion();
  const surfaceMotion = motion ? new SurfaceMotion() : undefined;
  const wake = motion ? new WaterWake(motion, mobileProfile) : undefined;
  const cameraFlow = { x: 0, y: 0, silt: 0, energy: 0 };
  // Dec 4, 2026 prototype: a 3D-looking sea surface (?water3d=off for the flat one).
  const water3d = waterExp && urlq.get('water3d') !== 'off';
  const water = new Water(mask, surfaceMotion, fidelity, waterExp);
  const sea3d = water3d && surfaceMotion ? new Sea3D(mask, surfaceMotion, fidelity) : null;
  // Depth underwater (Dec 4, 2026): light shafts as volumes, in perspective and parallax.
  const shafts3d = water3d && surfaceMotion ? new Shafts3D(mask, surfaceMotion) : null;
  // G3: subtle distant backdrop DoF when waterExp is active (Ultra).
  const bgDofBlur = new BlurFilter({ strength: 1.15, quality: 2 });
  let prevDroneX = 0;
  let prevDroneY = 0;
  let droneWakeWait = 0;
  const lighting = new Lighting(litRT, mask, surfaceMotion);
  const snow = new MarineSnow();

  const glowSprite = new Sprite(glowRT);
  glowSprite.blendMode = 'add';
  const blur = new BlurFilter({ strength: 10, quality: preset.glowQuality });
  glowSprite.filters = [blur];

  // World layers (each moved by the camera every frame).
  const litCam = new Container();
  const emissiveCam = new Container();
  const glowCam = new Container();
  const overlayCam = new Container();

  // Opened passages count from the very first frame, so a diver saved inside one isn't pushed out (after milestone 12).
  hidden.open = !!save.hiddenOpen;
  seam.open = !!save.seamOpen;
  // P40: under the ice, or at home. Nobody may open the save on the wrong side of the pack ice.
  ice.away = isAway(save);
  ice.open = holesOpen(save);
  if (save.trip?.at === 'river') west.level = seaLevel(tideTime(save));
  for (const at of [save, save.sub])
    if (at && (ice.away ? at.x > PACK.x0 - 30 : at.x < WORLD_X0)) Object.assign(at, PASSAGE.home.out);
  // Saves that already beat the Corvina's Hull Keeper get the gear it now gives.
  if (keeperBeaten(save.corvina.engine)) awardKeeperGear(save);
  // Goals (Nov 30, 2026): a save from before goals existed records what it has already earned, quietly.
  if (save.achieved === undefined) checkAchievements(save);
  // The Petrel is built in single deliveries: a save made with parts keeps what was put in.
  fitPetrelSave(save);
  fitOldSub(save);
  if (BENCH) seedBenchSave(save);

  const visualMode = (flag: string, approved = 'painted') => (urlq.get(flag) ?? approved) === approved;
  const redesigned = urlq.get('character') !== 'original';
  /**
   * P05: the swim wake. A mount (KS-1) passes its wider
   * radius and leaves no fin stroke; Kestrel alone trails her stroke wake.
   */
  const trackWake = (dt: number, src: { x: number; y: number; vx: number; vy: number }, mountRadius: number | null, active: boolean, now: number): void => {
    if (!wake) return;
    const mounted = mountRadius !== null;
    wake.track(dt, src.x, src.y, src.vx, src.vy, mountRadius ?? 45, active, !mounted, redesigned && !mounted ? diver.strokeWake : undefined);
    wake.update(dt, now);
  };
  const compact = redesigned && urlq.get('character') !== 'phase9';
  // art=procedural still switches the whole Shallows pilot back to procedural art.
  const useShallowsArt = visualMode('art', 'shallows');
  // The paintings stream in behind the title, nearest first (art/artStream.ts). Nothing here waits for them.
  // A new game opens on the bathtub, so its pictures go first.
  if (!loaded.loaded) preloadIntro();
  setArtPlace(save.x, save.pieces.some((p) => Math.abs(GRID_X0 + p.gx * CELL - save.x) < 3500));
  const propsOn = useShallowsArt && visualMode('worldArt');
  if (propsOn) loadPropArt();
  if (propsOn) loadWildArt();
  if (propsOn) loadCaveArt();
if (propsOn) loadMachineArt();
  if (propsOn && livingCreatures) loadCreatureArt(fidelity);
  const shallowsArt = useShallowsArt ? loadShallowsArt(fidelity) : null;
  const shallowsSeabed = useShallowsArt && visualMode('terrain') ? loadShallowsSeabed() : null;
  const shallowsKelp = useShallowsArt && visualMode('kelp') ? loadShallowsKelp() : null;
  const worldArt = visualMode('worldArt') ? loadWorldArt(fidelity) : undefined;
  const forestMidground = visualMode('forest') ? loadForestMidground() : undefined;
  const forestOutcrop = visualMode('forestTerrain') ? loadForestOutcrop() : undefined;
  const shelfMidground = visualMode('shelf') ? loadWreckShelfMidground() : undefined;
  const tankArt = propsOn ? loadTankArt(fidelity) : undefined;
  const [paintedFace, paintedSuit] = await Promise.all([
    !redesigned && visualMode('diver') ? loadPaintedDiver() : undefined,
    !redesigned && visualMode('suit') ? loadPaintedSuit() : undefined,
  ]);
  void artLoaded('all').then(() => Creature3D.loadUnseen());
  // Without a title to load behind (benchmarks and jumps to a place), wait for all of it.
  if (urlq.has('notitle') || urlq.has('at') || urlq.has('bench')) await artLoaded('all');
  // Painted rooms load when Kestrel comes near them, not at boot (interior/roomArt.ts).
  if (useShallowsArt && visualMode('worldArt') && modularHousing) {
    const art = { small: mobileProfile, upload: (t: Texture) => app.renderer.texture.initSource(t.source) };
    roomArt.enableRoomArt(art);
    enableWreckArt(art);
  }
  const hillArt = propsOn ? loadHillArt(fidelity) : undefined;
  const backdrop = new Backdrop(hillArt);
  const zoneBackdrop = new ZoneBackdrop(forestMidground, shelfMidground, worldArt, !!shallowsArt);
  zoneBackdrop.build();
  const shallowsBackdrop = shallowsArt ? new ShallowsBackdrop(shallowsArt) : null;
  // The first two biomes in live 3D (Colin, Dec 4, 2026): replaces the 2D backdrop layers there once loaded.
  // Earth uses painted scenery by default. Keep bases and actors independent.
  const fullScenery = ['on', '1'].includes(urlq.get('scenery3d') ?? '');
  const backdrop3d = fullScenery || !shallowsArt ? Backdrop3D.create() : null;
  let scenery = new Scenery(renderer, preset.detail, shallowsArt?.reef, shallowsSeabed ?? undefined, shallowsKelp ?? undefined, forestOutcrop, worldArt, livingCreatures, livingBases);
  const stelly = new Stelly();
  // P12z: ambient bioluminescent siphonophores, vampire squid, pyrosomes and sea pens around the Fulmar and Sanctum.
  const trenchGlow = new TrenchGlow();
  const stellyFront = new Container({ label: 'stelly-front' });
  const forestGroundDriven = useShallowsArt && visualMode('terrain');
  const biomeGrounds = new BiomeGroundLoader(
    forestGroundDriven,
    fidelity,
    (id, textures) => {
      scenery.setBiomeGround(id, textures);
      if (id === 'basin') sleeper.sand(textures.strip);
      if (id === 'trench' && useShallowsArt) {
        setFangfish3DEnabled(true);
        trenchGlow.setBiome(true);
      }
      if (id === 'forest') stelly.setActive(true);
    },
    (id) => {
      if (id === 'basin') sleeper.sand(null);
      scenery.clearBiomeGround(id);
      if (id === 'trench') {
        setFangfish3DEnabled(false);
        trenchGlow.setBiome(false);
      }
      if (id === 'forest') stelly.setActive(false);
      releaseWildlifeBiome(id);
    },
  );
  // Earth's terrain in 3D (Colin, Dec 4, 2026): in place of the painted ground, lit by the 2D lighting.
  const terrain3d = fullScenery || !shallowsSeabed || ['on', '1'].includes(urlq.get('terrain3d') ?? '')
    ? Terrain3D.create() : null;
  if (terrain3d) {
    scenery.useTerrain3d(terrain3d.view);
    terrain3d.grow(scenery.scanPoints.coral.map((p) => p.x), scenery.scanPoints.fan.map((p) => p.x));
  }
  const sleeper = new Sleeper(forestGroundDriven && !terrain3d, shedSeen(save));
  const pickups = new Pickups();
  const diver = new Diver(paintedFace, paintedSuit?.swimmer, visualMode('personality', 'surface'), redesigned, compact, fidelity);
  diver.x = save.x;
  diver.y = save.y;
  diver.lampOn = save.lampOn;
  // Phase 17b: the on-foot rig the diver stands in while the mag-boots are clamped (same look flags as the interior's).
  diver.attachWalker(new Walker(paintedFace, paintedSuit?.walker, redesigned, compact, fidelity));
  const siltPuffs = new SiltPuffs();
  let nextWash = 0;
  if (wake) wake.onWash = (x, y, dx, dy, strength) => {
    if (diver.clamped || time < nextWash || strength < 0.54 || dy > 0.55) return;
    const floorX = x - dx * 18;
    const bottom = groundY(floorX);
    const gap = bottom - y;
    const reach = 26 + strength * 35;
    if (gap < 0 || gap >= reach || isSolid(floorX, bottom - 5) || !isSolid(floorX, bottom + 3)) return;
    const lift = Math.min(1, strength * (1 - gap / reach));
    if (lift < 0.2) return;
    siltPuffs.puff(floorX, bottom - 4, lift, -dx * 56 * lift);
    nextWash = time + (mobileProfile ? 0.48 : 0.36);
  };
  const bubbles = new Bubbles(renderer);
  // The build drone: stuck in the sled wreck until repaired (milestone 3 follow-up).
  const drone = new Drone(save.drone === 'active');
  // The submersible KS-1 (milestone 6), once one has been started at a Moon pool dock.
  const sub = new Sub();
  const subBubbles = new Bubbles(renderer);
  if (save.sub) {
    // Left breached in her berth before the crew patched hulls.
    crewPatch(save.sub);
    sub.x = save.sub.x;
    sub.y = save.sub.y;
    sub.face = save.sub.face || 1;
    sub.setModules(save.sub.modules);
    if (save.sub.aboard) {
      diver.x = sub.x;
      diver.y = sub.y - 10;
    }
  }
  const fish = [0, 0, 1].map((look) => new Glowfin(look, GROTTO, livingCreatures));
  // Milestone 4: wild creatures to collect, and life inside the creature tanks.
  const wildlife = new Wildlife(livingCreatures);
  // Phase 18: Linnea, the axolotl guide. She waits at one spot at a time (src/game/linnea.ts).
  const linnea = new LinneaActor();
  linnea.setSpot(linneaPlan(save).spot);
  const linneaSay = new LinneaSpeech();
  // Linnea's buoy, just east of the base.
  const supplyBuoy = new SupplyBuoy();
  const driftBottle = new DriftBottle();
  // Beyond Earth: the Petrel's launch platform at the surface.
  const petrelView = new PetrelView();
  petrelView.refresh(save);
  /**
   * Talk to Linnea (the Collect action beside her): she says the first line of
   * her current hint, or the next line if she has another. The first time ever,
   * she says hello and her name first. Her mouth and chirps follow the words.
   */
  function talkToLinnea(auto = false): void {
    let line: string | null = null;
    if (linneaSay.hasMore) line = linneaSay.next();
    if (!line) {
      const plan = linneaPlan(save);
      const hello = linneaGreeting(save);
      markLinneaMet(save, plan.spot);
      // Phase 21: her creature requests. Showing her a creature she asked for (in the jar) comes first;
      // then any new request. Requests have no time limit, and you keep the creature.
      const shown = showToLinnea(save);
      let lines = hello ? [hello, ...plan.lines] : plan.lines;
      if (shown) {
        const what = requestText(shown.req);
        lines = [`Oh! Is that ${shown.who}? ${an(what).replace(/^a/, 'A')}... it's even lovelier than I imagined!`, `Thank you for showing me. Here, take ${rewardText(shown.req.reward)}.`];
        grant(notable(shown.req.reward.kind === 'egg' ? 'egg' : 'piece', 'Linnea is delighted', `Request: ${what}`, shown.line, 'life'));
        hud.note(`Linnea's request done: ${shown.line}.`);
      }
      // P36a: until the first friend is home she has one thing on her mind. Her wishes and orders wait.
      const first = plan.hint.startsWith('first-');
      const fresh = first ? [] : topUpRequests(save);
      if (fresh.length) {
        const ask = fresh.map((q) => requestText(q));
        lines = [...lines, `I've been dreaming of ${an(ask[0])}${ask[1] ? `, and ${an(ask[1])}` : ''}. If you ever raise one, would you bring it to show me?`];
        hud.toast(`Linnea would love to see: ${ask.join('; ')}. Her wishes are in the Field kit's Book.`, 'big');
      } else if (!shown && save.requests?.active.length && Math.random() < 0.35) {
        lines = [...lines, `I still dream about ${an(requestText(save.requests.active[0]))}...`];
      }
      // Her two orders, once per new pair (not on top of the very first hello).
      const orders = hello || first ? null : linneaOrderLine(save);
      if (orders) lines = [...lines, orders];
      // P35b: her tail comes first, then P33: the faded water, once there is someone grown to send home; then each stretch that is whole.
      const tail = tailTalk(save, !!hello);
      if (tail) {
        save.tips.push(...tail.tips);
        // At the first meeting it follows her name, before any hint.
        lines = hello ? [lines[0], ...tail.lines, ...lines.slice(1)] : [...tail.lines, ...(tail.gift ? [TAIL_GIFT_LINE] : []), ...lines];
        // It is his from the start of the talk, so leaving early loses nothing; the banner waits for her words below.
        if (tail.gift) save.gear.push('flare');
      } else if (!hello && !first) {
        const whole = STRETCHES.find((s) => shownStep(save, s.id) >= STEPS && !save.tips.includes(`sea-whole-${s.id}`));
        if (eyeOpen(save) && !save.tips.includes('hill-awake')) {
          save.tips.push('hill-awake');
          lines = ['It opened its eye! I always say good night to it. It never said it back, but I think it was listening.', 'It\'s been asleep for ages and ages. I bet it\'s hungry. You\'ve got lots of bits in your storage...', ...lines];
        } else if (shedSeen(save) > 0 && !eyeOpen(save) && !save.tips.includes('hill-hums')) {
          save.tips.push('hill-hums');
          lines = [...lines, 'The hill hums at night. I thought everyone knew.'];
        } else if (hasGear(save, 'rivet') && !save.tips.includes('net-knots')) {
          save.tips.push('net-knots');
          lines = ['You\'re carrying the net! I tied all the knots in it, you know. They\'re my own kind.', 'They come undone for anybody who\'s alive. It only holds the ones that need mending.', ...lines];
        } else if (whole) {
          save.tips.push(`sea-whole-${whole.id}`);
          lines = [`I swam through ${whole.name} today. It's loud again! Everybody's talking at once.`, ...lines];
        } else if (!save.sea && !save.tips.includes('sea-told') && save.creatures.some((c) => c.stage === 'grown')) {
          save.tips.push('sea-told');
          lines = [...lines, 'The water\'s so grey past the reef. The animals went away, and the colour went after them. Nothing grows right in it. Not even me!', 'You have grown ones at home now. If you let one go... do you think it would come back?'];
        }
      }
      line = linneaSay.start(lines, auto);
      persist();
    }
    // "Behind me": she turns her back to him for as long as she talks of it.
    if (line.startsWith('Look! No, behind me')) linnea.turned = 9;
    if (line === TAIL_GIFT_LINE) grant(major('gear', 'From Linnea', GEAR.flare.name, GEAR.flare.job, 'life'));
    const words = line.split(/\s+/).length;
    const chirps = Math.max(3, Math.min(8, Math.round(words / 2.2)));
    linnea.talk(0.5 + chirps * 0.21, chirps);
    sound.linneaChirp(linnea.chirpTimes(), Math.max(-0.6, Math.min(0.6, (linnea.x - diver.x) / 500)));
  }
  // Milestone 8: wreck lurkers in their dens on the shelf.
  const lurkers = new Lurkers(LURKER_DENS, livingCreatures);
  // Milestone 10: the trench's predators.
  const hunters = new DeepHunters(TR_LANTERNJAWS, TR_STALKERS, TR_SPIDERS, livingCreatures);
  // After milestone 12: flares, darts, visor marks, the tractor beam and drill sparks.
  const gearFx = new GearFx();
  // Phase 13: mineral lodes for KS-1's drill nose.
  const lodeArt = new LodeArt();
  const tankLife = new TankLife({ livingCreatures, livingBases, tankArt });
  // Milestone 9, P28b: a creature that trusts Kestrel leaves the jar and swims beside him.
  const escort = new Escort(livingCreatures);
  escort.onHum = (note) => sound.hum(note, 1.3);
  let workingSpecimen: Critter | null = null;
  let llSafe: { x: number; y: number } = LIGHTLESS_EDGE;
  const schools = [
    new School(22, { x0: 1850, x1: 3500, y0: 200, y1: 380 }, livingCreatures),
    new School(16, { x0: 6950, x1: 8250, y0: 300, y1: 450 }, livingCreatures),
    // Milestone 7: a wary shoal between the giant kelp.
    new School(18, { x0: 10400, x1: 14200, y0: 520, y1: 1050 }, livingCreatures),
  ];
  // Ambient non-capturable marine life across all biomes (outside the scanner/jar roster; reacts & schools around Kestrel).
  const basinSchools = [
    ...(panorama ? [-3600, -1880, 530].map((x, i) => {
      const bottom = groundY(x);
      return new School(9, { x0: x - 190, x1: x + 190, y0: bottom - 103, y1: bottom - 37 }, livingCreatures, mulberry32(8210 + i), 0.58, 'silverbar');
    }) : []),
    // Sunlit Shallows & Coral Garden: Golden Reef Anthias shoals.
    new School(18, { x0: 1550, x1: 3600, y0: 140, y1: 360 }, false, mulberry32(8301), 0.88, 'anthias'),
    new School(14, { x0: 3650, x1: 5200, y0: 210, y1: 420 }, false, mulberry32(8302), 0.92, 'anthias'),
    // Drop-off & Shallows overhang: translucent Moon Jelly drifters floating in open water above the ledge.
    new School(9, { x0: 5300, x1: 6800, y0: 170, y1: 410 }, false, mulberry32(8303), 1.05, 'jelly'),
    // Giant Kelp Forest: Striped Kelp Perch weaving between fronds.
    new School(16, { x0: 10200, x1: 12600, y0: 360, y1: 860 }, false, mulberry32(8304), 0.95, 'perch'),
    new School(14, { x0: 12500, x1: 14600, y0: 460, y1: 960 }, false, mulberry32(8305), 0.92, 'perch'),
    // Wreck Shelf: drifting Moon Jellies floating in open mid-water above the wrecks.
    new School(10, { x0: 20200, x1: 23800, y0: 620, y1: 1120 }, false, mulberry32(8306), 1.1, 'jelly'),
    // Deep Trench: glittering Abyssal Lanternfish shoals.
    new School(18, { x0: 27400, x1: 29800, y0: 1900, y1: 2900 }, false, mulberry32(8307), 0.95, 'lanternfish'),
    new School(16, { x0: 28600, x1: 31000, y0: 3100, y1: 4100 }, false, mulberry32(8308), 0.98, 'lanternfish'),
  ];
  // P12p: bioluminescent Glass Fangfish schools drifting in the Trench (scenery only: never scanned,
  // never collected, no save fields; one soft pale-lime light per school lifts nearby basalt).
  const ffCount = (desk: number, mob: number) => (mobileProfile || preset.detail < 0.85 ? mob : desk);
  const fangfishSchools = [
    // Rim & upper drop lip
    new School(ffCount(10, 6), { x0: 27140, x1: 27460, y0: 1470, y1: 1590 }, false, mulberry32(8401), 0.96, 'fangfish', { radius: 280, intensity: 0.95, haze: 0.01 }),
    // Ledge A (around crushed probe)
    new School(ffCount(12, 7), { x0: 27560, x1: 28160, y0: 2210, y1: 2375 }, false, mulberry32(8402), 1.00, 'fangfish', { radius: 300, intensity: 1.10, haze: 0.01 }),
    // Ledge B (fractured basalt terrace)
    new School(ffCount(12, 7), { x0: 28560, x1: 29140, y0: 3060, y1: 3215 }, false, mulberry32(8403), 1.00, 'fangfish', { radius: 300, intensity: 1.15, haze: 0.01 }),
    // Ledge C (vent field, east of cleft mouth)
    new School(ffCount(10, 6), { x0: 29580, x1: 30220, y0: 3910, y1: 4050 }, false, mulberry32(8404), 0.98, 'fangfish', { radius: 290, intensity: 1.00, haze: 0.01 }),
    // Sheer Drop wall (hugs open water just east of the vertical basalt face)
    new School(ffCount(12, 7), { x0: 30545, x1: 30750, y0: 5440, y1: 5760 }, false, mulberry32(8405), 1.02, 'fangfish', { radius: 320, intensity: 1.20, haze: 0.01 }),
    // Trench floor west of the Fulmar (strictly outside Fulmar hull and Sanctum)
    new School(ffCount(13, 8), { x0: 30820, x1: 31200, y0: 7060, y1: 7270 }, false, mulberry32(8406), 1.02, 'fangfish', { radius: 310, intensity: 1.20, haze: 0.01 }),
  ];
  // P33: the shoals that thin out in faded water, and the ones that only come once a stretch is recovering.
  const seaSchools: Record<StretchId, School[]> = {
    drop: basinSchools.slice(-6, -5),
    meadow: [schools[1]],
    forest: [schools[2], ...basinSchools.slice(-5, -3)],
    shelf: basinSchools.slice(-3, -2),
    vents: basinSchools.slice(-2),
    thin: [],
    old: [],
    flats: [],
    roots: [],
    lanes: [],
    green: [],
  };
  const comebacks: Record<StretchId, School[]> = {
    drop: [new School(14, { x0: 5200, x1: 6700, y0: 260, y1: 560 }, false, mulberry32(8501), 0.92, 'anthias')],
    meadow: [new School(14, { x0: 6900, x1: 8300, y0: 330, y1: 480 }, false, mulberry32(8502), 0.9, 'anthias')],
    forest: [new School(16, { x0: 10900, x1: 13900, y0: 480, y1: 1000 }, false, mulberry32(8503), 1.0, 'perch')],
    shelf: [new School(16, { x0: 20600, x1: 24800, y0: 760, y1: 1180 }, false, mulberry32(8504), 1.0, 'perch')],
    vents: [new School(14, { x0: 29300, x1: 30300, y0: 3700, y1: 4000 }, false, mulberry32(8505), 0.95, 'lanternfish')],
    thin: [new School(16, { x0: -8900, x1: -6300, y0: 620, y1: 1250 }, false, mulberry32(8506), 0.8, 'silverbar')],
    old: [new School(18, { x0: -12700, x1: -10100, y0: 700, y1: 1450 }, false, mulberry32(8507), 0.8, 'silverbar')],
    // P42: in the river they keep to the water that never runs out.
    flats: [new School(14, { x0: -6780, x1: -6060, y0: 420, y1: 690 }, false, mulberry32(8508), 0.8, 'silverbar')],
    roots: [new School(16, { x0: -12800, x1: -11600, y0: 440, y1: 800 }, false, mulberry32(8509), 0.8, 'perch')],
    // P46: over the roofs.
    lanes: [new School(16, { x0: -9000, x1: -6500, y0: 270, y1: 450 }, false, mulberry32(8510), 0.8, 'silverbar')],
    green: [new School(18, { x0: -11200, x1: -9800, y0: 330, y1: 640 }, false, mulberry32(8511), 0.8, 'perch')],
  };
  const comebackList = Object.values(comebacks).flat();
  const regrowth = new Regrowth(preset.detail);
  const homes = new FriendHomes(save);
  // P40: the water the giant swims to. Nothing of it is drawn or downloaded before the first trip.
  const iceWater = new IceWater();
  const riverWater = new RiverWater();
  const strays = new StrayAnimals();
  const villageWater = new VillageWater();
  /** P42: draw the water the giant has swum to, and nothing of the others. */
  function showWest(): void {
    if (ice.away && west.place === 'ice') void iceWater.arrive();
    else iceWater.leave();
    if (ice.away && west.place === 'river') void riverWater.arrive();
    else riverWater.leave();
    if (ice.away && west.place === 'village') void villageWater.arrive();
    else villageWater.leave();
  }
  zoneBackdrop.addLandscape(iceTexture('far'), { x: [-9800, WORLD_X0 + 80], y: [-900, 3400], center: [-7600, 900], width: 3000, depth: 0.3, opacity: 0.9, place: 'ice' });
  zoneBackdrop.addLandscape(iceTexture('far'), { x: [SEA_X0 - 700, -9100], y: [-900, 3400], center: [-11300, 980], width: 3200, depth: 0.3, opacity: 0.9, place: 'ice' }, true);
  zoneBackdrop.addLandscape(riverTexture('far'), { x: [-9800, WORLD_X0 + 80], y: [-900, 3400], center: [-7600, 560], width: 2900, depth: 0.3, opacity: 0.85, place: 'river' });
  zoneBackdrop.addLandscape(riverTexture('far'), { x: [SEA_X0 - 700, -9100], y: [-900, 3400], center: [-11300, 620], width: 3100, depth: 0.3, opacity: 0.85, place: 'river' }, true);
  zoneBackdrop.addLandscape(villageTexture('far'), { x: [-9800, WORLD_X0 + 80], y: [-900, 3400], center: [-7600, 640], width: 2900, depth: 0.3, opacity: 0.85, place: 'village' });
  zoneBackdrop.addLandscape(villageTexture('far'), { x: [SEA_X0 - 700, -9100], y: [-900, 3400], center: [-11300, 820], width: 3100, depth: 0.3, opacity: 0.85, place: 'village' }, true);
  showWest();
  let homeNews: { id: StretchId; wait: number } | null = null;
  boom.open = save.boomOpen;
  const scanner = new Scanner([
    { id: 'silverbar', points: () => schools.map((s) => ({ x: s.cx, y: s.cy })) },
    { id: 'glowfin', points: () => fish.map((f) => ({ x: f.light.x - 20, y: f.light.y + 18 })) },
    { id: 'anemone', points: () => scenery.scanPoints.anemone },
    { id: 'kelp', points: () => scenery.scanPoints.kelp },
    { id: 'coral', points: () => scenery.scanPoints.coral },
    { id: 'fan', points: () => scenery.scanPoints.fan },
    { id: 'grass', points: () => scenery.scanPoints.grass },
    { id: 'buoy', points: () => scenery.scanPoints.buoy },
    { id: 'anchor', points: () => scenery.scanPoints.anchor },
    { id: 'sled', points: () => scenery.scanPoints.sled },
    { id: 'drone', points: () => [drone.scanPoint()] },
    { id: 'beacon', points: () => scenery.scanPoints.beacon },
    { id: 'cave', points: () => scenery.scanPoints.cave },
  ]);
  overlayCam.addChild(scanner.overlay);
  scanner.candidates.push(
    { id: 'puffcap', points: () => wildlife.scanPoints('puffcap') },
    { id: 'ray', points: () => wildlife.scanPoints('ray') },
    { id: 'whorl', points: () => pickups.whorlPoints() },
    ...ROCK_SCANS.map((id) => ({ id, points: () => (rockScan(save) === id ? [{ x: EYE.x - 60, y: 1270 }, { x: EYE.x + 150, y: 1370 }] : []) })),
    { id: 'oldice', points: () => (ice.away && west.place === 'ice' ? [{ x: -7100, y: 260 }, { x: -9760, y: 700 }, { x: -6250, y: 230 }] : []) },
    { id: 'ringseal', points: () => iceWater.spots('seal') },
    { id: 'beluga', points: () => iceWater.spots('whale') },
    { id: 'tideflat', points: () => riverWater.spots('mud') },
    { id: 'mangrove', points: () => riverWater.spots('tree') },
    { id: 'heron', points: () => riverWater.spots('heron') },
    { id: 'manatee', points: () => riverWater.spots('manatee') },
    { id: 'oldboat', points: () => riverWater.spots('boat') },
    { id: 'oldhouse', points: () => villageWater.spots('house') },
    { id: 'belltower', points: () => villageWater.spots('bell') },
    { id: 'appletree', points: () => villageWater.spots('tree') },
    { id: 'octopus', points: () => villageWater.spots('octopus') },
    { id: 'catshark', points: () => villageWater.spots('cat') },
    { id: 'sunfish', points: () => villageWater.spots('sunfish') },
    { id: 'basin', points: () => [{ x: -2200, y: groundY(-2200) - 60 }, { x: 90, y: 1200 }] },
    // Milestone 7: the kelp forest.
    { id: 'boom', points: () => scenery.scanPoints.boom },
    { id: 'forest', points: () => scenery.scanPoints.forest },
    { id: 'gkelp', points: () => scenery.scanPoints.gkelp },
    { id: 'bladder', points: () => scenery.scanPoints.bladder },
    { id: 'lumen', points: () => scenery.scanPoints.lumen },
    { id: 'kcaves', points: () => scenery.scanPoints.kcaves },
    { id: 'airpocket', points: () => scenery.scanPoints.airpocket },
    { id: 'surge', points: () => scenery.scanPoints.surge },
    { id: 'blackwater', points: () => scenery.scanPoints.blackwater },
    {
      id: 'kwall',
      points: () => [
        ...(kelpWall.cut ? [] : scenery.scanPoints.kwall),
        ...(forestKelpWall.cut ? [] : [{ x: (FOREST_KELP_WALL.x0 + FOREST_KELP_WALL.x1) / 2, y: FOREST_KELP_WALL.y0 - 6 }]),
      ],
    },
    // Milestone 8: the wreck shelf.
    { id: 'wshelf', points: () => scenery.scanPoints.wshelf },
    { id: 'race', points: () => scenery.scanPoints.race },
    { id: 'ring', points: () => scenery.scanPoints.ring },
    { id: 'wreck', points: () => scenery.scanPoints.wreck },
    { id: 'corvina', points: () => scenery.scanPoints.corvina },
    { id: 'vane', points: () => scenery.scanPoints.vane },
    { id: 'cvhook', points: () => scenery.scanPoints.cvhook },
    { id: 'hidden', points: () => (save.hiddenOpen ? [] : scenery.scanPoints.hidden) },
    { id: 'crablock', points: () => (save.forestKelpCut ? [{ x: Scenery.LOCKER.x, y: Scenery.LOCKER.y - 24 }] : []) },
    { id: 'salvage', points: () => scenery.scanPoints.salvage },
    { id: 'lurker', points: () => lurkers.list.map((l) => l.head()) },
    { id: 'crab', points: () => wildlife.scanPoints('crab') },
    { id: 'shrimp', points: () => wildlife.scanPoints('shrimp') },
    { id: 'stelly', points: () => stelly.scanPoints() },
    // Milestone 10: the trench.
    { id: 'trench', points: () => scenery.trench.scanPoints.trench },
    { id: 'sigbuoy', points: () => scenery.trench.scanPoints.sigbuoy },
    { id: 'probe', points: () => scenery.trench.scanPoints.probe },
    // Phase 13: the drill nose's targets can be read before it exists.
    { id: 'seam', points: () => (seam.open ? [] : [{ x: SEAM.x - 10, y: SEAM.y }]) },
    { id: 'lode', points: () => LODES.map((l) => ({ x: l.x, y: lodeY(l) - 22 })) },
    { id: 'vents', points: () => scenery.trench.scanPoints.vents },
    { id: 'chimney', points: () => (save.cleftOpen ? [] : scenery.trench.scanPoints.chimney) },
    { id: 'fulmar', points: () => scenery.trench.scanPoints.fulmar },
    { id: 'snail', points: () => wildlife.scanPoints('snail') },
    // Phase 22: the kiln eel (trench floor) and the chime seahorse (the sanctum's antechamber).
    { id: 'eel', points: () => wildlife.scanPoints('eel') },
    { id: 'horse', points: () => (sanctum.door ? wildlife.scanPoints('horse') : []) },
    { id: 'lanternjaw', points: () => hunters.points('lanternjaw') },
    { id: 'stalker', points: () => hunters.points('stalker') },
    { id: 'spider', points: () => hunters.points('spider') },
    // Milestone 11: the sanctum.
    { id: 'sdoor', points: () => scenery.sanctum.scanPoints.sdoor },
    { id: 'shall', points: () => (sanctum.door ? scenery.sanctum.scanPoints.shall : []) },
    { id: 'slock', points: () => scenery.sanctum.scanPoints.slock.filter((_, i) => !sanctum.locks[i]) },
    { id: 'sheart', points: () => scenery.sanctum.scanPoints.sheart },
  );
  const surfaceFx = new SurfaceFx(surfaceMotion);
  const poolMotion = new SurfaceMotion();
  const poolFx = new SurfaceFx(poolMotion, true);
  const poolMask = new Graphics().rect(-POOL_HALF_WIDTH, -46, 2 * POOL_HALF_WIDTH, 61).fill(0xffffff);
  poolFx.view.addChild(poolMask);
  poolFx.view.mask = poolMask;
  poolFx.view.visible = false;

  // The base at the Kestrel site.
  // P33b: the basin's floor became a hill. An older base moves onto it whole (state.ts kept a copy of the save as it was).
  if (save.site < 3) {
    const move = settleShift(save.pieces);
    for (const p of move ? save.pieces : []) {
      p.gx += move!.dx;
      p.gy += move!.dy;
    }
    save.site = 3;
  }
  const layout = new BaseLayout(save.pieces);
  save.pieces = layout.pieces;
  drone.teleport(diver.x, diver.y, layout);
  const baseView = new BaseView(livingBases, housingOcean, panorama);
  const oceanSupports = panorama ? baseView.oceanSupports() : undefined;
  if (oceanSupports) oceanSupports.visible = false;
  const oceanFoundations = surroundHousing ? baseView.oceanFoundations(modularHousing) : undefined;
  if (oceanFoundations) oceanFoundations.visible = false;
  // The base in 3D (earthBase3d.ts): each piece's painting given depth, real piers and collars.
  // Retired in P10i: a no-op unless ?base3d=on, so the paintings draw and no context is made.
  baseView.use3d(renderer);
  baseView.sync(layout);
  tankLife.sync(save, layout);
  const buildOverlay = new BuildOverlay(livingBases, housingOcean, panorama);
  overlayCam.addChild(buildOverlay.view, gearFx.overlay);
  // Milestone 5: conveyors, feed pipes and the machines they join.
  const factory = new Factory();
  /** How many more items fit in the base's storage pods. */
  /**
   * Room left in the base's storage: for one material (its sorting-pod bay,
   * milestone 7 part 2, plus what is left of the shared storage pods), or in all.
   */
  const storageRoom = (k?: keyof typeof save.stored): number => {
    const bay = layout.countDone('sorter') * SORT_BAY;
    // Include the 20 starter slots of the Kestrel habitat intake locker (matches storageCapacity()).
    const pods = 20 + layout.countDone('storage') * STORAGE_PER_POD;
    let over = 0;
    for (const j of MATERIALS_LIST) over += Math.max(0, save.stored[j] - bay);
    const shared = Math.max(0, pods - over);
    if (k) return Math.max(0, bay - save.stored[k]) + shared;
    let free = shared;
    for (const j of MATERIALS_LIST) free += Math.max(0, bay - save.stored[j]);
    return free;
  };

  let away: DiveOutput | undefined;
  const atKestrel = (x: number, y: number) => x > GRID_X0 - 260 && x < GRID_X1 + 260 && y < GRID_BASE + 120;
  function tickBaseProduction(dt: number): ReturnType<typeof tickCare> {
    let events: ReturnType<typeof tickCare> = [];
    factory.tick(save, layout, dt, storageRoom, ship => { events = tickCare(save, layout, dt, ship); });
    // P38: what friends at sea send from the homes he built them.
    for (const { friend, item, at } of tickHomes(save, dt, storageRoom, (s) => SPECIES[s].makes)) {
      if (away) away.sea = (away.sea ?? 0) + 1;
      if (save.tips.includes('home-sent')) continue;
      save.tips.push('home-sent');
      hud.toast(`${friend.name} sent ${partsText([[item, 1]])} to the base from ${stretchOf(at).name}.`, 'big');
    }
    // Rare eggs waiting from before (or bought before a tank was built) go into the tank (Dec 2, 2026).
    if (save.gifts?.length && settleGifts(save) > 0) {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
    }
    return events;
  }
  const linesView = new LinesView();
  // P50: an older base's loose rooms link up as it loads.
  autoLink(save, layout.pieces);
  linesView.sync(save, layout);
  const readings = exteriorReadings(save, layout, factory);
  /** P33: friends met in the wild this session, so each is only announced once. */
  const metFriends = new Set<string>();
  /** Seconds left on the quick ID (name tags over things already scanned). */
  let idTimer = 0;
  const lampLight: Light = {
    x: 0,
    y: 0,
    radius: 560,
    intensity: 1.5,
    color: [1.0, 0.92, 0.78],
    coneCos: 0.86,
    coneSoft: 0.14,
    haze: 0.32,
    shadow: true,
  };

  function populate(): void {
    litCam.removeChildren();
    emissiveCam.removeChildren();
    glowCam.removeChildren();
    litCam.addChild(
      riverWater.shore,
      scenery.view,
      sleeper.view,
      iceWater.view,
      riverWater.view,
      villageWater.view,
      regrowth.view,
      homes.view,
      baseView.view,
      ...(oceanSupports ? [oceanSupports] : []),
      ...(oceanFoundations ? [oceanFoundations] : []),
      tankLife.view,
      linesView.view,
      pickups.view,
      lodeArt.view,
      iceWater.animals,
      iceWater.pack,
      riverWater.animals,
      riverWater.pack,
      villageWater.animals,
      villageWater.pack,
      strays.view,
      wildlife.view,
      stellyFront,
      linnea.view,
      supplyBuoy.view,
    driftBottle.view,
      petrelView.view,
      escort.view,
      lurkers.view,
      hunters.view,
      ...schools.map((s) => s.view),
      ...basinSchools.map((s) => s.view),
      ...comebackList.map((s) => s.view),
      ...fish.map((f) => f.view),
      sub.view,
      subBubbles.view,
      drone.view,
      diver.view,
      strays.front,
      iceWater.front,
      villageWater.walls,
      siltPuffs.view,
      bubbles.view,
      baseView.front,
      scenery.over,
    );
    emissiveCam.addChild(villageWater.emissive, gearFx.emissive, lodeArt.emissive, scenery.emissive, baseView.emissive, tankLife.emissive, pickups.emissive, wildlife.emissive, supplyBuoy.emissive, petrelView.emissive, escort.emissive, lurkers.emissive, hunters.emissive, ...fangfishSchools.map((s) => s.view), trenchGlow.view, sub.emissive, drone.emissive, ...fish.map((f) => f.lure), diver.lens, diver.resonDot, stelly.emissive, surfaceFx.view);
    if (livingBases) emissiveCam.addChild(poolFx.view);
    if (wake) emissiveCam.addChildAt(wake.view, 0);
    glowCam.addChild(iceWater.glow, scenery.glow, baseView.glow, tankLife.glow, pickups.glow, wildlife.glow, homes.glow, linnea.glow, supplyBuoy.glow, driftBottle.glow, petrelView.glow, escort.glow, lurkers.glow, hunters.glow, ...fangfishSchools.map((s) => s.glow!).filter(Boolean), trenchGlow.glow, sub.glow, drone.glow, ...fish.map((f) => f.halo), diver.lensGlow, diver.resonGlow);
    stelly.attachLayers(scenery.midCreatures, stellyFront);
  }
  populate();

  let oceanTime = -Infinity;
  function oceanScenery(bounds: OceanRect, dt: number) {
    const { x, y, w, h } = bounds;
    // The windows and the surround can capture on the same frame.
    const step = time === oceanTime ? 0 : dt;
    oceanTime = time;
    motion?.advance(time);
    scenery.update(time, -10000, y + h / 2, 0, x, x + w, motion, step);
    const nearbyShoals = x < 2200 ? [...basinSchools, ...schools] : schools;
    const shoals = nearbyShoals.filter((school) => school.cx >= x - 360 && school.cx <= x + w + 360);
    for (const s of shoals) s.update(step, time, -10000, -10000, x, x + w, motion);
    return [scenery.view, ...shoals.map((s) => s.view)];
  }
  const oceanCapture = panorama ? new OceanCapture(renderer, litCam, oceanScenery) : undefined;
  const housingSea = surroundHousing ? new HousingSea(mask, worldArt, surfaceMotion, hillArt) : undefined;
  const surroundCapture = housingSea ? new OceanCapture(renderer, litCam, oceanScenery,
    (bounds, w, h, at) => housingSea.prepare(bounds, w, h, at)) : undefined;

  const skyLife = new SkyLife();
  let skyOffset = 0;
  const worldLayers = [water.view, ...(sea3d ? [sea3d.above] : []), skyLife.view, backdrop.view, zoneBackdrop.view];
  if (shallowsBackdrop) worldLayers.push(shallowsBackdrop.view);
  if (backdrop3d) worldLayers.push(backdrop3d.view);
  // The 3D water's underside goes over the painted scenery (Dec 4, 2026 prototype).
  if (sea3d) worldLayers.push(sea3d.below);
  if (shafts3d) worldLayers.push(shafts3d.view);
  worldLayers.push(lighting.view, emissiveCam, glowSprite, snow.view);
  hdrRoot.addChild(...worldLayers);
  // On the stage after the post pass, so the scanner, the build grid and the collect rings stay crisp.
  app.stage.addChild(post.view, overlayCam);
  const sanctuary = new SanctuaryView(worldArt, {
    onSave: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
      persist();
    },
    onToast: (msg, merge) => hud.toast(msg, 'item', merge),
    onJet: (on, impact) => sound.glassJet(on, impact),
    onNote: (kind, root) => sound.sanctuaryNote(kind, root),
    onHum: (note, pan) => sound.hum(note, 1, pan),
    onSound: (kind) => {
      if (kind === 'pickup') sound.find('bag');
      else if (kind === 'feed') sound.toast('item');
      else if (kind === 'bubble') sound.release();
      else sound.clip();
    },
    jarLabel: () => jarText(),
    jarFit: (id) => (save.jar ? fitNote(save, id, save.jar.species) : null),
    toJar: (c) => {
      if (!save.kit.jar) return 'You have no specimen jar yet.';
      if (!jarRoom(save)) return hasGear(save, 'satchel') ? 'The jar and the satchel are both full.' : 'The specimen jar is already full.';
      save.creatures = save.creatures.filter((x) => x.id !== c.id);
      putInJar(save, { species: c.species, stage: c.stage, keep: c, traits: c.traits });
      hud.toast(divesWith(c) ? `${creatureName(c)} the ${SPECIES[c.species].name.toLowerCase()} is coming along. It will swim beside Kestrel outside.` : `${creatureName(c)} the ${SPECIES[c.species].name.toLowerCase()} is in the specimen jar.`, 'done');
      hud.setJar(jarText());
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
      persist();
      return null;
    },
    goHome: (c) => {
      save.creatures = save.creatures.filter((x) => x.id !== c.id);
      hud.toast(setFree(c), 'big');
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
      persist();
    },
    fixPower: (id) => fixPower(id),
    fromJar: (id) => {
      depositJar(id);
      hud.setJar(jarText());
    },
    onOpenClassic: (id) => {
      if (care.active) {
        care.close();
      } else {
        care.setAvailable(id);
        care.open(id);
      }
      sanctuary.setConsoleOpen(care.active);
    },
    onClose: () => {
      if (care.active) care.close();
      sanctuary.setConsoleOpen(false);
      document.body.classList.remove('sanctuary-open');
      tankLife.setSuspended(false);
      baseHooks?.tankLife.setSuspended(false);
    },
  }, { sand: shallowsSeabed ?? undefined, rock: forestOutcrop });
  app.stage.addChild(sanctuary.view);
  // After milestone 8 part 2: dry interiors on foot, drawn over the (hidden) world.
  const interior = new Interior(renderer, paintedFace, paintedSuit?.walker, worldArt, redesigned, compact, livingBases, fidelity);
  hdrRoot.addChild(interior.view);
  worldLayers.push(overlayCam);
  /** Which interior you're on foot in, if any. */
  let inside: 'corvina' | 'base' | 'fulmar' | 'sanctum' | 'engine' | null = null;
  /** Milestone 11: the Choir in the sanctum's heart, and first contact (the ending). */
  const choir = new ChoirForm(livingCreatures);
  const contact = new Contact(choir);
  const ending = new Ending();
  /** Milestone 11: the Signal array's zone map (opened at its console). */
  const zoneMap = new ZoneMap();
  // Phase 20: creature cards (from the Habitat console, the Hatchery and the collection book).
  const creatureCard = new CreatureCard({
    save,
    layout,
    persist: () => persist(),
    renamed: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
    },
  });
  // Phase 20: the hatching moment (a short reveal for every egg, with a name to keep or edit).
  const hatchReveal = new HatchReveal({
    named: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
      persist();
    },
    openBook: (c) => fieldKit.showBook(c.species),
  });
  let bookClock = 0;
  let keepsakeRedraw = false; // a new keepsake: redraw the quarters if Kestrel is inside
  // When the last sleepy line showed, in play seconds. Not saved: one more after a reload is fine.
  let sleepyToldAt = -Infinity;
  let courtToldAt = -Infinity;
  // Phase 20: the collection book starts from what is already kept (silently, for older saves).
  book(save);
  // Phase 20: names suggested at hatching are better mixed now; creatures already kept keep theirs.
  keepOldNames(save);
  settleOldMates(save);
  initFirstRescue(save);
  wildlife.applyRestock(save);
  wildlife.settle(save);
  /** Phase 21: a bred creature let go restocks the reef with its looks. */
  function noteRestock(species: SpeciesId, t: CreatureData['traits']): void {
    if (!restock(save, species, t)) return;
    wildlife.applyRestock(save);
    hud.toast(`Its ${traitText(species, t!)} look will turn up on the reef from now on.`, 'news');
  }
  /** P36a: when Linnea speaks up by herself (0: not waiting to), and whether her tail waits for it. */
  let linneaCall = 0;
  let budWaits = false;
  /** She has greeted the friend he brought. */
  let sawFriend = 0;
  /** Seconds the goal line has asked for the first friend. After five minutes the dive light takes it back. */
  let friendAsked = 0;
  /** A creature let go for good (the tank, the reserve or the jar, let go at `from`). Returns what to tell the player. */
  function setFree(c: CreatureData, from?: { x: number; y: number }): string {
    const name = creatureName(c);
    const tailBefore = tailGrown(save);
    wildlife.release(c.species, c.stage, save);
    noteRestock(c.species, c.traits);
    const home = goHome(save, c, name, traitsOf(c), (c.bond ?? 0) >= KNOWS_KESTREL);
    if (!home) return `Released. ${name} heads home to ${SPECIES[c.species].home}. Only grown creatures bring the water back.`;
    const grown = tailGrown(save) > tailBefore;
    const beside = !!from && linnea.present && Math.hypot(linnea.x - from.x, linnea.y - from.y) < 400;
    // It leaves on his far side, so it never hides what she has to show him.
    wildlife.settle(save, from && beside ? { x: from.x + (linnea.x > from.x ? -170 : 170), y: from.y - 30 } : from);
    // P36a: let go in its own water. The change plays around him, and Linnea, if she is close, has seen it all.
    if (from && inOpenWater(from.x)?.id === home.stretch.id) {
      if (grown && beside) {
        linneaSay.hide();
        linneaCall = time + 4.5;
        budWaits = true;
      }
      return `${name} is home.`;
    }
    // P35b: the sea takes a step, and so does she.
    const grew = grown && save.tips.includes('tail-told') ? ' Linnea will want to show you something.' : '';
    // P47: home is days away. The change waits until the base is back.
    if (isAway(save) && !isAwayWater(home.stretch.id)) return `${name} sets off for ${home.stretch.name}. It is a long swim, but it knows the way.${home.after > home.before ? ' The water there will have changed when the base is home.' : ''}`;
    if (isAwayWater(home.stretch.id)) return `${name} swims off to live ${within(home.stretch)}. ${homeLine(home)}`;
    return `${name} swims home to ${home.stretch.name}. ${homeLine(home)}${grew}`;
  }
  /** P33: how far each stretch has come back, as drawn (0..3). It moves while Kestrel watches. */
  const seaLook = Object.fromEntries(WATERS.map((s) => [s.id, shownStep(save, s.id)])) as Record<StretchId, number>;
  const seaFade = (id: StretchId) => along(FADE, seaLook[id]);
  function updateSea(dt: number): void {
    const x = save.sub?.aboard ? sub.x : diver.x;
    if (!interior.active && !build.active) {
      const news = swimIn(save, x);
      if (news) {
        const { stretch, to } = news;
        const names = (save.sea?.friends ?? []).filter((f) => f.at === stretch.id).slice(-2).map((f) => f.name);
        // Beside Linnea nothing covers the colour coming back: she says it better.
        if (budWaits) hud.toast(stepLine(to, stretch.id), 'big');
        // P40: the seals that come back keep more holes open.
        const holes = ice.open.filter(Boolean).length;
        ice.open = holesOpen(save);
        const opened = ice.open.filter(Boolean).length > holes ? ' The seals have opened a new breathing hole.' : '';
        const line = `${stepLine(to, stretch.id)}${opened}${names.length ? ` ${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} here somewhere.` : ''}`;
        if (!budWaits) grant((to >= STEPS ? major : notable)('creature', to >= STEPS ? 'The sea remembers' : 'The water is changing', capital(stretch.name), line, 'life'));
        persist();
      } else if (!save.tips.includes('sea-grey') && !firstHome(save) && inOpenWater(x) && stepOf(save, inOpenWater(x)!.id) === 0) {
        save.tips.push('sea-grey');
        hud.toast('The water turns grey past the reef. Hardly anything swims here now.', 'big');
      }
    }
    for (const s of WATERS) {
      const want = shownStep(save, s.id);
      seaLook[s.id] = want > seaLook[s.id] ? Math.min(want, seaLook[s.id] + dt / 4) : want;
      for (const sc of seaSchools[s.id]) sc.abundance = along(SHOAL, seaLook[s.id]);
      for (const sc of comebacks[s.id]) sc.abundance = Math.max(0, Math.min(1, seaLook[s.id] - 1));
    }
  }
  /** P33b: what the hill under the base does as the sea comes back (rules in game/hill.ts). One thing at a time, with Kestrel there. */
  const HILL_STIRS = [
    'Sand slides off the hill, all by itself.',
    'More sand slides away. The stone under it is laid in rows, like roof tiles.',
    'The long ridge by the boulder shrugs off its sand. It is not a ridge.',
    'The boulder is shedding its sand. The crack in it is curved.',
  ];
  let hillWait = 6;
  let hillBreath = 8;
  let hillNews = 0;
  function updateHill(dt: number, viewW: number): void {
    const aboard = !!save.sub?.aboard;
    const x = aboard ? sub.x : diver.x;
    const y = aboard ? sub.y : diver.y;
    const outside = !interior.active && !build.active;
    const near = outside && x > PAINTED.x0 - 100 && x < PAINTED.x1 + 420 && y > 520;
    hillWait = near ? Math.max(0, hillWait - dt) : Math.max(hillWait, 3);
    const did = hillWait ? null : stir(save, near, near && Math.hypot(x - EYE.x, y - EYE.y) < 640);
    if (did === 'shed') {
      hillWait = 32;
      hud.toast(HILL_STIRS[shedSeen(save) - 1], 'news');
      sound.hillStirs();
      shake = Math.max(shake, 0.35);
      persist();
    } else if (did === 'eye') {
      sleeper.wake();
      sound.hillStirs(true);
      shake = Math.max(shake, 0.6);
      hillNews = 7;
      persist();
    }
    // The words wait until he has seen it for himself.
    if (hillNews > 0 && (hillNews -= dt) <= 0)
      grant(major('creature', 'It was never a hill', 'The sleeper', 'Something very old has been lying under Kestrel all this time. The sea is loud again, and somebody in it has been singing. That is worth waking up for.', 'life'));
    // It has always breathed; hardly anyone looks.
    hillBreath -= dt;
    if (hillBreath <= 0) {
      hillBreath = shedSeen(save) ? 13 : 24;
      if (camX < NOSE.x && camX + viewW > NOSE.x) for (let i = 0; i < 5; i++) bubbles.puff(NOSE.x + i * 3, NOSE.y - i * 5, 12, -26, 1);
    }
    if (sleeper.falling > 0 && Math.random() < dt * 9) {
      const px = Math.max(PAINTED.x0 + 120, Math.min(PAINTED.x1 - 200, x + (Math.random() - 0.5) * viewW));
      siltPuffs.puff(px, groundY(px) + Math.random() * 90, 0.7);
    }
    sleeper.update(dt, camX, camX + viewW, shedSeen(save), eyeOpen(save), x, y);
  }
  // ---- P40: the giant's first trip (rules in game/trip.ts, drawing in world/iceWater.ts) ----
  /** Is this under the ice, past the passage? */
  const past = (x: number) => ice.away && x < WORLD_X0;
  const underIce = (x: number) => past(x) && west.place === 'ice';
  const atRiver = (x: number) => past(x) && west.place === 'river';
  const inVillage = (x: number) => past(x) && west.place === 'village';
  let passing: { t: number; to: 'home' | 'away'; moved: boolean } | null = null;
  let songWait = 5;
  let songAnswer = 0;
  let whaleWait = 9;
  let bagFetched = false;
  /** The base has arrived: under the ice, or home. Nobody sees this happen. */
  function baseArrives(): void {
    ice.away = isAway(save);
    if (save.trip?.at && save.trip.at !== west.place) {
      // The other water lies there now: its daylight goes into the west end of the same picture.
      setWest(save.trip.at);
      (mask.source.resource as HTMLCanvasElement).getContext('2d')!.drawImage(bakeSkyVisibility(8, 3, WORLD_X0), 0, 0);
      mask.source.update();
    }
    ice.open = holesOpen(save);
    west.level = 0;
    // P47: a bag he dropped in the water they leave would be lost, so the crew fetch it first.
    if (save.dropped) {
      for (const k of MATERIALS_LIST) save.stored[k] += save.dropped.items[k] ?? 0;
      save.dropped = null;
      bagFetched = true;
      hud.refreshInventory();
    }
    showWest();
    wildlife.settle(save);
    // KS-1 rides along, moored where she belongs.
    const S = save.sub;
    if (S?.stage === 'built' && !S.docked) {
      const dock = subDock(save, layout) ?? docks(layout)[0] ?? null;
      if (dock) berthSub(dock);
      else {
        delete S.ring;
        sub.x = -2300;
        sub.y = 640;
        sub.vx = sub.vy = 0;
      }
    }
    drone.teleport(diver.x, diver.y - 60, layout);
    persist();
  }
  /** What is said on the way to each place, the first time and after. */
  const VOYAGES: Record<Place, { art: () => string; first: string; again: string; name: string; there: string }> = {
    ice: {
      art: () => iceArtUrl('voyage'),
      first: 'The whole sea floor lifts. Sand pours off its sides for an hour. Then the long flippers find the water, and the base, the tanks, the lamps and everybody in them go along for the ride. Three days later the light turns pale, and it stops.',
      again: 'It remembers the way. Three days of slow, warm wingbeats, and the light turns pale again.',
      name: 'Under the ice',
      there: 'A passage has opened in the rock by its tail. It will swim home whenever you ask, for nothing.',
    },
    river: {
      art: () => riverArtUrl('voyage'),
      first: 'It swims south this time, close to the top, so that the sun lies on its back all day. The water turns from blue to green, and from green to gold. On the fourth morning it noses in between the roots of the trees, very carefully, and settles.',
      again: 'It knows the warm way south. Four days with the sun on its back, and the water turns to gold again.',
      name: 'The river mouth',
      there: 'A passage has opened by its tail, and past it the sea goes out and comes back again. It will swim home whenever you ask, for nothing.',
    },
    village: {
      art: () => villageArtUrl('voyage'),
      first: 'It swims east, along a coast with no lights on it. On the fifth evening it slows right down and goes the last mile with great care, the way you walk through a room where somebody is asleep. There are chimneys under it. It settles at the top of a lane.',
      again: 'It remembers where the chimneys are. Five days along the dark coast, and it settles at the top of the lane.',
      name: 'The drowned village',
      there: 'A passage has opened by its tail, and past it are houses. It will swim home whenever you ask, for nothing.',
    },
  };
  function travel(to: Place | 'home'): void {
    const from = save.trip?.at ?? 'ice';
    const first = to !== 'home' && !beenThere(save, to);
    const any = PLACES.every((p) => !beenThere(save, p));
    if (to === 'home' ? !headHome(save) : !setOff(save, to)) return;
    crumb(`trip:${to}`);
    sound.hillStirs(true);
    diver.vx = diver.vy = 0;
    const v = VOYAGES[to === 'home' ? from : to];
    // Whichever place comes first, the first time it ever moves is told.
    const lift = to !== 'ice' && any ? 'The whole sea floor lifts, and the base, the tanks, the lamps and everybody in them go along for the ride. ' : '';
    ending.voyage(
      to === 'home'
        ? { title: 'Going home', art: v.art(), go: 'Look outside', text: 'It turns round as gently as a harbour ship. Days later it settles back into its own hollow in the sand, sighs, and half closes its eye.' }
        : { title: 'It swims', art: v.art(), go: 'Look outside', text: first ? `${lift}${lift ? v.first.replace('It swims south this time', 'It swims south') : v.first}` : v.again },
      baseArrives,
      () => {
        shake = Math.max(shake, 0.4);
        if (to === 'home') hud.toast('Home. The sea is just as you left it.', 'place');
        else grant((first ? major : notable)('creature', first ? 'Somewhere new' : v.name, v.name, v.there, 'life'));
        if (bagFetched) hud.toast('The crew fetched the bag Kestrel had dropped before they left. It is in storage.', 'news');
        bagFetched = false;
        persist();
      },
    );
  }
  /** It eats out of storage, a mouthful or as much as it wants. */
  function feedSleeper(most = MOUTHFUL): void {
    const took = feed(save, most);
    hud.refreshInventory();
    sound.hillStirs();
    shake = Math.max(shake, 0.25);
    siltPuffs.puff(NOSE.x - 30, NOSE.y, 0.9);
    hud.toast(!hungry(save) ? 'It has had enough. Its flippers are moving under the sand.' : `It eats ${took} ${took === 1 ? 'piece' : 'pieces'} out of storage, very politely. ${fed(save)} of ${mealFor(save)}.`, 'done');
    persist();
  }
  /** P42: it is awake, and would swim. Where to? */
  function askWhere(): void {
    void loadIceArt('voyage');
    void loadRiverArt('voyage');
    void loadVillageArt('voyage');
    diver.vx = diver.vy = 0;
    // P47: the place that has what the ship needs next is marked, and he may still go anywhere.
    const need = nextFind(save);
    const wants = (at: Place) => (need?.at === at ? { wants: `The ship needs ${need.wants}` } : {});
    // P53: it knows the way back to a place for nothing, and eats on the spot for a new one.
    const have = spareCount(save);
    const costs = (at: Place) => {
      const left = wantsFor(save, at);
      if (!left) return beenThere(save, at) ? { note: 'It knows the way' } : {};
      if (!have) return { note: `It wants ${left} more pieces, and storage has none to spare`, off: true };
      return { note: have >= left ? `It eats ${left} spare pieces first` : `It wants ${left} pieces. Feed it the ${have} you can spare` };
    };
    ending.choose(
      {
        title: 'Where should it swim?',
        stay: 'Not yet',
        picks: [
          { name: 'Under the ice', text: 'Cold and quiet. The ice is a roof, and there is air only at a hole in it.', art: iceArtUrl('voyage'), ...wants('ice'), ...costs('ice') },
          { name: 'The river mouth', text: 'Warm and shallow. The sea goes out there, and comes back.', art: riverArtUrl('voyage'), ...wants('river'), ...costs('river') },
          { name: 'The drowned village', text: 'Quiet lanes and empty houses. Somebody is still at home.', art: villageArtUrl('voyage'), ...wants('village'), ...costs('village') },
        ],
      },
      (i) => {
        if (i === null) return;
        if (wantsFor(save, PLACES[i])) feedSleeper(mealFor(save));
        travel(PLACES[i]);
      },
    );
  }
  /** Swimming through the passage: a moment of dark between the two waters. */
  function passFrame(dt: number): void {
    if (!passing) return;
    passing.t += dt;
    const { t } = passing;
    if (!passing.moved && t >= 0.4) {
      passing.moved = true;
      const { out } = PASSAGE[passing.to === 'home' ? 'home' : west.place];
      const aboard = !!save.sub?.aboard;
      if (aboard) {
        sub.x = out.x;
        sub.y = out.y;
        sub.vx = passing.to === 'away' ? -60 : 60;
        sub.vy = 0;
      }
      diver.x = out.x;
      diver.y = out.y;
      diver.vx = passing.to === 'away' ? -60 : 60;
      diver.vy = 0;
      camCX = out.x;
      camCY = out.y;
      if (passing.to === 'home' && bringStar(save)) {
        loadState = loadLevel();
        grant(major('ship', 'Heavier than it looks', 'The fallen star', `Iron that has come through the sky already, and did not mind.${save.sanctum?.contact ? ' It will be the Petrel’s nose.' : ' Somebody will know what it is for.'}`, 'kestrel'));
      }
      // A delivery under way is finished first: it waits at the base until he is back.
      if (!drone.hauling) drone.teleport(out.x + 40, out.y - 60, layout);
      if (passing.to === 'away' && west.place === 'river' && !save.tips.includes('river-tide')) {
        save.tips.push('river-tide');
        hud.toast('Warm, shallow water, and it is moving. The sea goes out here and comes back in. When it is low you can walk.', 'place');
      }
      if (passing.to === 'away' && west.place === 'village' && !save.tips.includes('village-lane')) {
        save.tips.push('village-lane');
        hud.toast('A lane, going down into the green. There were people here once. The walls have fallen in here and there, and he can swim right inside.', 'place');
      }
      if (passing.to === 'away' && west.place === 'ice' && !save.tips.includes('ice-cold')) {
        save.tips.push('ice-cold');
        hud.toast('It is bitterly cold, and Kestrel uses his air much faster. The ice is a roof: come up only where there is a hole.', 'place');
      }
      persist();
    }
    hud.setBlackout(t < 0.4 ? t / 0.4 : t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.5), '');
    if (t >= 1.05) passing = null;
  }
  /** What the whales and the giant say to each other. */
  function updateIce(dt: number, viewW: number): void {
    if (!ice.away || west.place !== 'ice') return;
    const at = save.sub?.aboard ? sub : diver;
    iceWater.update({ dt, time, viewX0: camX, viewX1: camX + viewW, kestrel: at, thin: shownStep(save, 'thin'), old: shownStep(save, 'old'), open: ice.open,
      // Aboard KS-1 it is stowed.
      star: { state: starState(save) === 'hand' && save.sub?.aboard ? 'gone' : starState(save), x: starX(save), hand: diver.handPoint() } });
    if (iceWater.starLanded && iceWater.starRest) {
      const { x, y } = iceWater.starRest;
      const far = Math.hypot(at.x - x, at.y - y);
      siltPuffs.puff(x, y + 20, 1);
      if (far < 2200) sound.hillStirs();
      if (far < 900) shake = Math.max(shake, 0.25);
    }
    if (interior.active || build.active) return;
    const here = underIce(at.x);
    if (here && starState(save) === 'ice' && Math.abs(at.x - STAR_X) < 560 && !save.tips.includes('star-ice')) {
      save.tips.push('star-ice');
      hud.toast('Something dark is frozen into the new ice up there, with gold in its cracks. It is not a stone from here.', 'big');
    }
    if (here && songDue(save)) {
      songWait -= dt;
      if (songWait <= 0) {
        save.trip = { ...save.trip, sung: true };
        iceWater.singing = 11;
        songAnswer = 9.5;
        sound.whaleSong();
        persist();
      }
    }
    if (songAnswer > 0 && (songAnswer -= dt) <= 0) {
      sound.hillStirs(true);
      shake = Math.max(shake, 0.5);
      grant(major('creature', 'It sings back', 'Under the ice', 'The whales have asked the same thing all this time, and at last something very old answers from behind the rock. They know each other.', 'life'));
    }
    whaleWait -= dt;
    if (whaleWait <= 0) {
      whaleWait = 9 + Math.random() * 14;
      const near = iceWater.spots('whale').filter((w) => Math.abs(w.x - at.x) < 2600)[0];
      if (near && here && songAnswer <= 0) sound.whaleCall(Math.max(-0.7, Math.min(0.7, (near.x - at.x) / 900)), 1 - Math.abs(near.x - at.x) / 3400);
    }
  }
  // ---- P47: the fallen star and the seedling (rules in game/treasures.ts) ----
  /** He has just picked it up or put it down: Collect has to be let go first. */
  let starHeld = false;
  function dropLift(x: number): void {
    if (!dropStar(save, x)) return;
    loadState = loadLevel();
    persist();
  }
  /** Lifting it, or why he can't. Putting it down comes last, when nothing else wants Collect (`last`). */
  function starAct(last: boolean): { key: string; label: string; seconds: number; done: () => void } | string | null {
    if (starHeld || !underIce(diver.x)) return null;
    if (last)
      return starState(save) === 'hand' ? { key: 'star-down', label: 'Put the star down', seconds: 0.9, done: () => {
        starHeld = true;
        dropLift(diver.x);
      } } : null;
    const at = iceWater.starRest;
    if (starState(save) !== 'floor' || !at || Math.hypot(diver.x - at.x, diver.y - at.y) > 105) return null;
    const over = carriedKg(save) + STAR_KG - bagLimits(save).max;
    if (over > 0.05) return `${STAR_KG} kg: too heavy with this bag. Free ${showKg(Math.ceil(over * 10) / 10)} kg first`;
    return { key: 'star-up', label: `Lift the fallen star (${STAR_KG} kg)`, seconds: 1.4, done: () => {
      if (!liftStar(save)) return;
      starHeld = true;
      loadState = loadLevel();
      sound.pickup('ore');
      siltPuffs.puff(at.x, at.y + 20, 0.8);
      if (!save.tips.includes('star-heavy')) {
        save.tips.push('star-heavy');
        hud.toast(`It weighs ${STAR_KG} kg. Kestrel swims slower with it, sinks when he stops, and uses more air. He can put it down and come back.`, 'big');
      }
      persist();
    } };
  }
  function seedAct(): { key: string; label: string; seconds: number; done: () => void } | string | null {
    if (!atRiver(diver.x) || pail || Math.abs(diver.x - SEED_X) > 78 || groundY(SEED_X) - diver.y > 170) return null;
    const state = seedState(save);
    if (state === 'small') return 'Too small to move yet. The flats need some life in them first';
    return state === 'gone' ? null : { key: 'seed', label: 'Ease the seedling out of the mud', seconds: 1.2, done: () => {
      if (!takeSeed(save)) return;
      siltPuffs.puff(SEED_X, groundY(SEED_X), 0.6);
      grant(major('ship', 'It holds on with every toe', 'A mangrove seedling', `It drinks salt water and breathes out sweet air.${save.sanctum?.contact ? ' The Petrel’s garden will grow round it.' : ' Somebody will know where it should grow.'}`, 'life'));
      persist();
    } };
  }
  // ---- P42: the river mouth (rules in game/tide.ts and trip.ts, drawing in world/riverWater.ts) ----
  let tideWas: TidePhase | null = null;
  let scratch = 0;
  // P43: the strays (rules in game/strays.ts, drawing in world/strays.ts).
  let pail: Stray | null = null;
  /** The tide on which one was last brought home: the next is left behind on a later one. */
  let strayTide = -1;
  const tideNow = () => Math.floor(tideTime(save) / TIDE_CYCLE);
  /** The one in its puddle, while the mud round it is dry. */
  const puddle = (): Stray | null => {
    const s = pail || strayTide === tideNow() ? null : strayNow(save);
    return s && groundY(s.at) < west.level - 5 ? s : null;
  };
  const side = (d: number) => (d < 0 ? 'west' : 'east');
  function takeUp(s: Stray): void {
    pail = s;
    strays.splash(s.at, groundY(s.at), 9);
    sound.smallSplash(0, 1, true);
    if (save.tips.includes('stray-pail')) return;
    save.tips.push('stray-pail');
    hud.toast('It fits in the old boat’s pail, and leans out the way it wants to go. Take it there before the water comes back.', 'big');
  }
  function putBack(): void {
    const at = diver.handPoint();
    const s = bringHome(save, diver.x);
    pail = null;
    if (!s) return;
    strayTide = tideNow();
    strays.letGo(s, at.x, at.y + 12);
    sound.smallSplash(0, 1, true);
    grant((strayNow(save) ? notable : major)('creature', 'Back where it belongs', s.title, s.line, 'life'));
    persist();
  }
  /** What Kestrel can do about a stray here: something to hold, or a line to read. */
  function strayAct(): { key: string; label: string; seconds: number; done: () => void } | string | null {
    if (!atRiver(diver.x)) return null;
    if (pail) return wantsIt(pail, diver.x) ? { key: 'stray-go', label: 'Let it go here', seconds: 0.5, done: putBack } : `It is looking ${side(looks(pail, diver.x))}`;
    const s = ashore ? puddle() : null;
    return s && Math.abs(s.at - diver.x) < 78 ? { key: 'stray-up', label: 'Scoop it into the pail', seconds: 0.7, done: () => takeUp(s) } : null;
  }
  function updateStrays(dt: number, viewW: number, here: boolean): void {
    const outside = !interior.active && !build.active;
    if (pail && (!here || blackout > 0)) pail = null;
    // The water is back over the flats: it hops out and swims off. It is there again on the next tide.
    if (pail && tidePhase(tideTime(save)).phase === 'flood' && west.level < 262) {
      pail = null;
      strays.splash(diver.x, diver.y, 12);
      sound.smallSplash(0, 1, true);
      hud.toast('The tide got here first. It hops out of the pail and swims off, very pleased with itself.', 'done');
    }
    const s = here ? puddle() : null;
    strays.update({
      dt, time, viewX0: camX, viewX1: camX + viewW, sea: west.level, here, river: ice.away && west.place === 'river',
      night: shallowNightTint(time + skyOffset, 0), kestrel: diver, hand: diver.handPoint(), puddle: s, pail, home: straysHome(save),
    });
    if (!s || !outside) return;
    const far = s.at - diver.x;
    if (strays.splashed && Math.abs(far) < 1300) sound.smallSplash(Math.max(-0.7, Math.min(0.7, far / 700)), 1 - Math.abs(far) / 1500);
    const tip = `stray-${s.id}`;
    if (ashore && !save.tips.includes(tip)) {
      save.tips.push(tip);
      hud.toast(s.id === 'hatchling' ? `Something very small has been left behind on the mud, to the ${side(far)}.` : `Something is splashing in a puddle, to the ${side(far)}.`, 'big');
    }
  }
  /** The place in the mud within Kestrel's reach, once the water has left it. */
  function mudHere(): number | null {
    if (!atRiver(diver.x) || !ashore || pail) return null;
    return mudLeft(save).find((i) => Math.abs(MUD_SPOTS[i] - diver.x) < 74 && groundY(MUD_SPOTS[i]) < diver.seaTop) ?? null;
  }
  function dig(i: number): void {
    const kind = mudHolds(save, i);
    const pieces = mudPieces(save, i);
    if (!bagHasRoom(save, kind)) {
      hud.toast(`Your bag has no room for more ${MATERIALS[kind].plural.toLowerCase()}.`, 'warn');
      return;
    }
    if (!digMud(save, i)) return;
    let got = 0;
    for (; got < pieces && bagHasRoom(save, kind); got++) save.bag[kind]++;
    sound.pickup(kind);
    siltPuffs.puff(MUD_SPOTS[i], groundY(MUD_SPOTS[i]), 0.5);
    hud.refreshInventory(kind);
    reward.minor(hud.chip(kind));
    hud.toast(`+${got} ${MATERIALS[kind].name}`, 'item');
    persist();
  }
  function updateRiver(dt: number, viewW: number): void {
    updateStrays(dt, viewW, atRiver(diver.x) && !save.sub?.aboard);
    if (!ice.away || west.place !== 'river') {
      tideWas = null;
      return;
    }
    const at = save.sub?.aboard ? sub : diver;
    const outside = !interior.active && !build.active;
    const here = atRiver(at.x);
    riverWater.update({
      dt, time, viewX0: camX, viewX1: camX + viewW, sea: west.level, kestrel: at,
      night: shallowNightTint(time + skyOffset, 0), flats: seaLook.flats, roots: seaLook.roots, finds: here ? mudLeft(save) : [], seed: seedState(save), tended: (i) => tended(save, i),
      graze: placeWhole(save, 'river') && (outside || riverWater.grazing() > 0),
    });
    // The tide rings the bell in the old boat each time it turns.
    const { phase } = tidePhase(tideTime(save));
    if (tideWas && phase !== tideWas && here && outside && (phase === 'ebb' || phase === 'flood')) {
      const far = BOAT.x - at.x;
      sound.tideBell(phase === 'ebb' ? 2 : 3, Math.max(-0.7, Math.min(0.7, far / 1200)), Math.max(0.3, 1 - Math.abs(far) / 4200));
      const tip = `river-${phase}`;
      if (!save.tips.includes(tip)) {
        save.tips.push(tip);
        hud.toast(phase === 'ebb' ? 'A bell rings twice, somewhere over the flats. The water is going out.' : 'The bell rings three times. The water is coming back.', 'big');
      }
    }
    tideWas = phase;
    // Both waters whole: they come to the giant.
    if (grazeDue(save) && outside && !here && scratch === 0 && riverWater.grazing() >= 3) scratch = 4;
    if (scratch > 0 && (scratch -= dt) <= 0) {
      scratch = 0;
      save.trip = { ...save.trip, grazed: true };
      sound.hillStirs(true);
      shake = Math.max(shake, 0.3);
      grant(major('creature', 'Somebody is scratching its head', 'The river mouth', 'The manatees have come through the roots to eat the weed off its brow. It has been itching there for about four hundred years.', 'life'));
      persist();
    }
  }
  // ---- P46: the drowned village (rules in game/village.ts, drawing in world/villageWater.ts) ----
  /** Seconds until something that was set going happens. */
  let bellWait = 0;
  /** Put pieces in the bag, as many as fit. Returns how many. */
  function pocket(kind: MaterialId, pieces: number): number {
    let got = 0;
    for (; got < pieces && bagHasRoom(save, kind); got++) save.bag[kind]++;
    if (!got) return 0;
    sound.pickup(kind);
    hud.refreshInventory(kind);
    reward.minor(hud.chip(kind));
    return got;
  }
  function findOctopus(): void {
    const at = hiding(save);
    if (!at) return;
    const gives = foundIt(save, Math.random());
    villageWater.found(at.x, at.y);
    sound.octopusBubbles(true);
    if (gives) grant(notable('creature', 'Found it again', 'The clapper', 'It gives up. It has been sitting on this the whole time: the clapper of the village bell. It would like to hear it.', 'life'));
    else if (tags(save) > GAME) {
      const kind = scarcest(save);
      const got = pocket(kind, PRIZE);
      hud.toast(got ? `Found you! It was keeping something for Kestrel: +${got} ${MATERIALS[kind].name}` : 'Found you! It had something for Kestrel, but the bag is full.', 'done');
    } else hud.toast(tags(save) === 1 ? 'Found you! It turns red with joy, and is off again, further down the lane.' : 'Found you! Again! It goes off towards the bell tower.', 'done');
    persist();
  }
  function ring(first: boolean): void {
    villageWater.ring(1);
    sound.villageBell(first ? 3 : 1);
    if (first) shake = Math.max(shake, 0.25);
  }
  /** What Kestrel can do here, if anything. */
  function villageAct(): { key: string; label: string; seconds: number; done: () => void } | null {
    if (!inVillage(diver.x)) return null;
    const h = hiding(save);
    if (h && Math.hypot(diver.x - h.x, diver.y - h.y + 20) < 92) return { key: `octopus-${h.id}`, label: 'Found you!', seconds: 0.25, done: findOctopus };
    if (Math.hypot(diver.x - BELL.x, diver.y - BELL.y - 50) < 125) {
      if (hasClapper(save))
        return {
          key: 'bell-hang', label: 'Hang the clapper in the bell', seconds: 1.2, done: () => {
            if (!ringBell(save)) return;
            ring(true);
            grant(major('creature', 'It rings', 'The village bell', `One note, very deep, out over the roofs and the dead orchard. Far away in the dark, all the fish turn round to look.${save.sanctum?.contact ? ' The Choir has heard it too, and will not forget it.' : ''}`, 'life'));
            persist();
          },
        };
      if (save.trip?.bell && bellWait <= 0) return { key: 'bell-ring', label: 'Ring the bell', seconds: 0.35, done: () => { ring(false); bellWait = 2.4; } };
    }
    const g = giftsLeft(save).find((i) => Math.hypot(diver.x - VILLAGE_HOMES[i].gift, diver.y - groundY(VILLAGE_HOMES[i].gift) + 20) < 88);
    if (g === undefined) return null;
    const kind = scarcest(save);
    if (!bagHasRoom(save, kind)) return null;
    return { key: `gift-${g}`, label: 'See what they left', seconds: 0.4, done: () => {
      if (!takeGift(save, g)) return;
      const got = pocket(kind, GIFT_PIECES);
      hud.toast(`+${got} ${MATERIALS[kind].name}, left out for Kestrel`, 'item');
      persist();
    } };
  }
  function updateVillage(dt: number, viewW: number): void {
    if (!ice.away || west.place !== 'village') return;
    const at = save.sub?.aboard ? sub : diver;
    const outside = !interior.active && !build.active;
    const here = inVillage(at.x);
    bellWait = Math.max(0, bellWait - dt);
    villageWater.update({
      dt, time, viewX0: camX, viewX1: camX + viewW, night: shallowNightTint(time + skyOffset, 0), kestrel: at, swims: !save.sub?.aboard,
      lanes: seaLook.lanes, green: seaLook.green, lived: lived(save), gifts: here ? giftsLeft(save) : [], hide: hiding(save),
      carried: here && !save.sub?.aboard && hasClapper(save), hung: !!save.trip?.bell, hand: diver.handPoint(),
    });
    if (!here || !outside) return;
    lookFor(save, dt);
    const h = hiding(save);
    if (villageWater.peeked && h) sound.octopusBubbles(false, Math.max(-0.7, Math.min(0.7, (h.x - at.x) / 600)), Math.max(0.2, 1 - Math.abs(h.x - at.x) / 900));
    if (h && !tags(save) && !save.tips.includes('village-octopus')) {
      save.tips.push('village-octopus');
      hud.toast('Somebody in the lane waves an arm, and ducks down again. It wants to be found.', 'big');
    }
    // Every window lit: it goes up and rings the bell itself, but never on top of Kestrel's own first ring.
    if (ringsItself(save) && h && at.x < -8800) {
      save.trip = { ...save.trip, rang: true };
      villageWater.atBell();
      villageWater.ring(1.2);
      sound.villageBell(5, Math.max(-0.6, Math.min(0.6, (BELL.x - at.x) / 1500)));
      grant(major('creature', 'Somebody is ringing the bell', 'The drowned village', 'It is supper time, as far as the octopus can tell. Every window in the village is lit, and somebody has to call them all in.', 'life'));
      persist();
    }
  }
  /** Phase 20: a hatching, scaled by rarity. Call before the creature is in the book.
   *  Colin (Nov 23, 2026): meaningful notifications only — full popups for new book entries,
   *  rare/radiant/heirloom/Choir babies, Linnea's requests, and the first hatch ever;
   *  ordinary repeats settle quietly without interrupting play. */
  function hatchMoment(c: CreatureData, where: string, forceShow = false): boolean {
    const news = record(save, c);
    const tier = hatchTier(news);
    const sp = SPECIES[c.species];
    const tr = c.traits ?? traitsOf(c);
    const t = traitText(c.species, tr);
    const firstHatch = !save.tips.includes('hatched1');
    const wanted = (save.requests?.active ?? []).some((q) => matchesRequest(q, c.species, tr));
    // Only interrupt for genuinely NEW book entries (new kind, colour, pattern, radiant or form),
    // Linnea's active requests, or your very first hatch — never for repeat rare/radiant babies.
    const bookNew = news.newKind || news.newColour || news.newPattern || news.newRadiant || news.newForms.length > 0;
    const meaningful = forceShow || firstHatch || bookNew || wanted;
    if (firstHatch) save.tips.push('hatched1');
    if (meaningful) {
      if (tier !== 'reveal') {
        // Phase 22: the rarest first (Choir-touched, heirloom, a rare shape), then the older news.
        const ribbon = tr.choir ? 'Choir-touched!' : tr.heirloom ? (news.newForms.includes('heirloom') ? 'An heirloom line!' : 'Heirloom') : news.newForms.includes('shape2') ? 'A rare shape!'
          : news.newRadiant ? 'Radiant!' : news.newColour && news.newPattern ? 'New colour and glow' : news.newColour ? 'New colour' : news.newPattern ? 'New glow pattern'
          : news.newForms.includes('tiny') ? 'A tiny one!' : news.newForms.includes('giant') ? 'A giant!' : news.newForms.includes('shape1') ? 'A new shape' : tr.radiant ? 'Radiant' : 'Something special';
        grant((tier === 'major' ? major : notable)('creature', ribbon, `A young ${sp.name.toLowerCase()}`, t, tr.choir ? 'choir' : 'life'));
        reward.whenClear(() => hatchReveal.show(c, news, tier, where));
      } else {
        sound.toast('item');
        hatchReveal.show(c, news, tier, where);
      }
      if (wanted) hud.toast(`A young ${sp.name.toLowerCase()} hatched (${t}) — Linnea has been hoping to see one like this!`, 'big');
    }
    claimRewards();
    return meaningful;
  }
  /** Phase 20: rewards for completed book rows and pages (decorations and rare eggs). */
  function claimRewards(): void {
    for (const r of claimBookRewards(save)) {
      grant((r.page ? major : notable)(r.page ? 'egg' : 'piece', r.page ? 'Book page complete' : 'Book row complete', r.title, r.line, 'life'));
      hud.note(`${r.title}! ${r.line}.`);
    }
  }
  // Phase 15: the Field kit (I): Kestrel's gear, KS-1, KD-1 and the collection. The world holds still while it is open.
  const fieldKit = new FieldKit({
    openCard: (c) => creatureCard.show(c),
    lately: () => hud.lately,
    letMachineGo: (id) => {
      const h = letGo(save, id);
      if (!h) return;
      hud.toast(`${h.name} is on its way back to the wreck. You can win it over again.`, 'news');
      persist();
    },
    save: () => save,
    discard: (kind, count) => {
      const n = discardFromBag(save, kind, count);
      if (n) {
        hud.refreshInventory();
        persist();
      }
      return n;
    },
    openLog: () => document.getElementById('log-btn')!.click(),
    canMap: () => hasArray(layout),
    openMap: () => zoneMap.show(save, interior.active || past(diver.x) ? null : { x: diver.x, y: diver.y }, (id) => {
      const e = SCAN_ENTRIES.find((x) => x.id === id);
      if (e) hud.showReading(e.name, e.text, 'Kept in your scanner log.');
    }),
    kitLook: () => kitLook(),
    jar: () => save.jar,
    onOpenChange: (open) => {
      document.body.classList.toggle('kit-open', open);
      audio.setPaused(open);
    },
  });
  const padNav = new PadNav();
  let seenClock = 0;
  let prevPetrelState = '';
  // Saves from before the zone map: map the zones already reached.
  if (!save.mapSeen) {
    const reached = (x0: number, x1: number) => {
      for (let x = x0; x < x1; x += 250) markSeen(save, x, 0);
    };
    reached(-5600, 9000);
    if (save.gear.includes('light')) reached(8600, 19300);
    if (save.scans.includes('wshelf') || save.gear.includes('tow')) reached(19300, 27000);
    if (save.scans.includes('trench')) reached(26800, 33000);
  }
  /** The walkable base: the dome you came in by, and the level built from the layout. */
  let baseDome: number | null = null;
  let baseHooks: BaseHooks | null = null;
  let swimmingPool: Placed | null = null;
  /** A console inside the base has opened its panel out in the world for a moment. */
  let peek: { kind: 'care' | 'station' | 'dock' | 'build'; id: number | null; select: number | null; cure: boolean; x: number; y: number;
    face: number; screen: { x: number; y: number }; height: number; opened: boolean } | null = null;
  /** Where a dome's airlock is from outside: the round hatch on the front of its drum. */
  function airlockOutside(p: Placed): { x: number; y: number } {
    const r = pieceRect(p);
    return { x: r.x + r.w / 2, y: r.y + r.h - 46 };
  }
  /** Outside the dome you went in by (or the first dome). */
  function baseOutside(): { x: number; y: number } {
    const p = layout.pieces.find((q) => q.id === baseDome) ?? layout.pieces.find((q) => q.kind === 'dome');
    return p ? airlockOutside(p) : { x: diver.x, y: diver.y };
  }

  const input = new Input(host);
  const hud = new Hud(() => save);
  // Milestone 7b: sound, all made by code. The first tap or key press starts it.
  audio.attachUnlock();
  const sound = new SoundDirector();
  factory.harvested = item => produced(away, item);
  factory.cue = (kind, p, item) => {
    if (kind === 'plate') produced(away, item ?? 'plate');
    if (inside === 'base') {
      const offset = baseHooks?.machineOffset(p.id, interior.walker.x, interior.walker.y);
      if (offset) sound.factoryCue(kind, item, offset.x, offset.y);
    } else if (!inside && kind !== 'plate') {
      // The exterior director already plays the hydraulic press.
      const r = pieceRect(p);
      sound.factoryCue(kind, item, r.x + r.w / 2 - diver.x, r.y + r.h / 2 - diver.y);
    }
  };
  // Phase 14: reward moments (animation and fanfare) for gear, upgrades, finds and solved puzzles.
  const reward = new Rewards();
  /** Pickups in a row share one line: "+2 Scrap metal · +1 Quartz". */
  const pickedUp = (kind: MaterialId) => ({
    group: 'gathered',
    item: MATERIALS[kind].name,
    summary: (names: string[]) => [...new Set(names)].map((name) => `+${names.filter((x) => x === name).length} ${name}`).join(' · '),
  });
  /** Show a reward card; `then` runs once the cards have closed (a reading panel, for example). */
  const grant = (spec: RewardSpec | { tier: 'automation'; line: string }, then?: () => void) => {
    if (spec.tier === 'automation') {
      hud.toast(spec.line, 'news', { group: 'automation', item: spec.line, summary: lines => lines.join(' · ') });
      return;
    }
    reward.show(spec);
    if (then) reward.whenClear(then);
  };
  factory.delivered = kind => {
    const line = firstDelivery(save, kind);
    if (!line) return;
    grant({ tier: 'automation', line });
    saveTimer = 5; // Save at the end of this frame, after both machines and creatures have ticked.
  };
  // Beyond Earth: the Petrel works' panel (opened at its console indoors).
  let worksId = 0;
  const petrelPanel = new PetrelPanel({
    save: () => save,
    layout: () => layout,
    code: () => {
      const p = layout.pieces.find((q) => q.id === worksId);
      return p ? pieceCode(layout, p) : 'PW-1';
    },
    deliver: () => {
      const n = deliverToWorks(save, layout);
      if (!n) return;
      sound.factoryCue('arrival', 'plate', 0, 0);
      hud.refreshInventory();
      hud.toast('Delivered ' + n + ' to Petrel Works');
      persist();
    },
    power: () => powerSays(save, layout, worksId),
    fixPower: () => fixPower(worksId),
  });
  /** What a panel says answers a press: it never waits behind a story. */
  const answer = (text: string, kind?: 'item' | 'scan' | 'big' | 'warn') => hud.toast(text, kind === 'big' ? 'done' : kind);
  const exchangePanel = new ExchangePanel({
    save: () => save,
    persist,
    changed: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
    },
    toast: answer,
    refreshInventory: () => hud.refreshInventory(),
    onOrder: (order, line) => {
      const kind = order.reward.kind;
      sound.toast('big');
      // A held card: it pops over the buoy's page, where a passing one would be hard to read.
      grant(major(kind === 'egg' ? 'egg' : kind === 'whorl' ? 'whorl' : kind === 'song' ? 'creature' : 'piece', 'Linnea is delighted', orderRewardName(order.reward), line, 'life'));
      hud.note(kind === 'song' ? `Linnea hums over the radio. ${line}.` : `Linnea's order done: ${line}.`);
    },
  });
  // P41: stories wait for whoever is speaking, and nothing runs out behind a menu or a major card.
  hud.manners = {
    covered: () => reward.holding || document.body.classList.contains('menu-up') || document.body.classList.contains('intro-playing') || hud.reading,
    quiet: () => reward.busy || linneaSay.shown || budWaits || fieldKit.open || ending.active,
    // News makes no sound.
    shown: (kind) => {
      if (kind !== 'news' && kind !== 'home') sound.toast(kind === 'done' || kind === 'place' ? 'big' : kind);
    },
  };
  const soundUI = initSoundUI();
  document.getElementById('settings-btn')!.addEventListener('click', () => soundUI.refresh());
  const settingsPanel = document.getElementById('settings-panel')!;
  const logPanel = document.getElementById('log-panel')!;

  // Camera state, shared with build mode (which turns screen taps into world positions).
  let camX = 0;
  let camY = 0;
  let viewH = VIEW_H;
  let swimLead = 0;
  let baseCameraCut = false;
  const rates = new RatesPanel(() => ({ save, layout, factory, capacity: storageCapacity(layout) }));
  const build = new BuildMode(host, {
    showRates: () => rates.toggle(),
    save,
    layout,
    toWorld: (sx, sy) => ({ x: camX + sx / zoom, y: camY + sy / zoom }),
    changed: (fresh) => {
      baseView.sync(layout, fresh);
      tankLife.sync(save, layout);
      // A storage pod that went leaves its rooms to find another.
      autoLink(save, layout.pieces);
      linesView.sync(save, layout);
      persist();
    },
    toast: answer,
    refreshInventory: () => hud.refreshInventory(),
    capacity: () => storageCapacity(layout),
    droneReady: () => save.drone === 'active',
    droneAway: () => (drone.hauling ? Math.max(1, Math.ceil(drone.haulEta())) : null),
    welding: () => drone.welding,
    factory,
    lineAt: (x, y, reach) => linesView.lineAt(x, y, reach),
    lineRoute: (id) => linesView.route(id),
    saveRoutes: () => persist(),
    setRecipe,
    whorlSound: step => sound.tuneWhorl(step),
    linesChanged: () => {
      linesView.sync(save, layout);
      persist();
    },
  });

  const care = new CareMode({
    save,
    layout,
    livingBases,
    deposit: (id) => depositJar(id),
    toast: answer,
    refreshInventory: () => hud.refreshInventory(),
    persist: () => persist(),
    // Milestone 9: tending happens indoors too, so effects go to both views of the tank.
    // Only called after a paid feed (dropFood / careForAll), which already ends the welcome meal.
    fedFx: (id) => {
      tankLife.feed(id);
      baseHooks?.tankLife.feed(id);
      if (sanctuary.active) sanctuary.sync();
    },
    scrubFx: (id) => {
      tankLife.scrub(id);
      baseHooks?.tankLife.scrub(id);
      if (sanctuary.active) sanctuary.sync();
    },
    changed: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
      if (sanctuary.active) sanctuary.sync();
    },
    released: (c) => setFree(c),
    highlight: (id) => {
      tankLife.highlight = id;
      if (baseHooks) baseHooks.tankLife.highlight = id;
      if (sanctuary.active) sanctuary.select(id);
    },
    openCard: (c) => creatureCard.show(c),
    handFedFx: (id, cid) => {
      tankLife.handFeed(id, cid);
      baseHooks?.tankLife.handFeed(id, cid);
      sound.toast('item');
      if (sanctuary.active) sanctuary.sync();
    },
    tankChanged: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
      if (sanctuary.active) sanctuary.sync();
    },
    onOpenRequest: (id) => {
      if (!sanctuary.active) {
        document.body.classList.add('sanctuary-open');
        sanctuary.open(save, layout, id, cssW, cssH);
        return true;
      }
      return false;
    },
    onClose: () => {
      sanctuary.setConsoleOpen(false);
    },
  });
  // Milestone 9: the Hatchery's panel (it shares the care panel's frame).
  const garden = greenhouse(save, id => layout.powered.has(id), () => persist(), hz => sound.sanctuaryNote('wash', hz));
  const hatchPanel = new HatchPanel({
    save,
    layout,
    released: (c) => setFree(c),
    toast: answer,
    persist: () => persist(),
    openCard: (c) => creatureCard.show(c),
    changed: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
    },
  });
  /** Give materials back: into storage while there is room, the rest carried. */
  function refund(cost: Partial<Record<keyof typeof save.bag, number>>): void {
    for (const k of MATERIALS_LIST) {
      const n = cost[k] ?? 0;
      const into = Math.max(0, Math.min(n, storageRoom(k)));
      save.stored[k] += into;
      save.bag[k] += n - into;
    }
  }
  const dockUI = new DockMode({
    save,
    layout,
    toast: answer,
    reward: (what) => {
      // Only the first fit of each module is a moment; refits after swapping are routine.
      const tip = `fit:${what}`;
      if (save.tips.includes(tip)) return;
      save.tips.push(tip);
      grant(moduleReward(what));
    },
    refreshInventory: () => hud.refreshInventory(),
    persist: () => persist(),
    droneReady: () => save.drone === 'active',
    droneAway: () => (drone.hauling ? Math.max(1, Math.ceil(drone.haulEta())) : null),
    weldingSub: () => drone.weldingSub,
    subChanged: () => {
      if (save.sub) {
        sub.setModules(save.sub.modules);
        if (save.sub.stage === 'frame') {
          sub.x = save.sub.x;
          sub.y = save.sub.y;
          sub.vx = sub.vy = 0;
        }
      }
    },
    refund,
    subDistance: () => {
      const d = dockUI.dockId !== null ? layout.pieces.find((p) => p.id === dockUI.dockId) : null;
      if (!d) return 0;
      const b = berthOf(d);
      return Math.hypot(sub.x - b.x, sub.y - b.y) / WU_PER_METRE;
    },
    // Left on the reef or on the Choir's ring after a blackout, or a ride home through the gate: nobody should swim back
    // the length of the map for her (Dec 22, 2026). She needs a powered dock to answer to.
    callHome: (id) => {
      const d = layout.pieces.find((p) => p.id === id && p.kind === 'dock' && isDone(p));
      if (!d || !save.sub || save.sub.stage !== 'built' || save.sub.aboard || !layout.powered.has(id)) return;
      berthSub(d);
      sound.hatchCue(true);
      hud.toast(`KS-1 answers the dock's call and settles into ${pieceCode(layout, d)}.`, 'done');
      persist();
    },
  });
  // Milestone 7: the Lab and Workshop panel.
  const station = new StationMode({
    save,
    layout,
    toast: answer,
    refreshInventory: () => hud.refreshInventory(),
    persist: () => persist(),
    refund,
    fixPower: (id) => fixPower(id),
  });
  /** A finished Lab or Workshop the diver is beside. */
  function stationAround(x: number, y: number): Placed | null {
    for (const p of layout.pieces) {
      if ((p.kind !== 'lab' && p.kind !== 'workshop') || !isDone(p)) continue;
      const r = pieceRect(p);
      if (x > r.x - 50 && x < r.x + r.w + 50 && y > r.y - 60 && y < r.y + r.h + 40) return p;
    }
    return null;
  }
  /** Hold-to-do actions out in the world on the Collect button (milestone 7: the sled recorder, the boom winch). */
  let holdProgress = 0;
  let holdKey = '';
  /** 0..1: how far the boom gate has swung up. */
  let boomT = save.boomOpen ? 1 : 0;
  let prevDiverX = diver.x;
  let vaneT = save.vane ? 1 : 0;
  let sonarAt = -99;
  // After milestone 12: the dash, the drill and the tractor beam's clocks.
  let boostTapAt = -99;
  let dashAt = -99;
  let drillT = 0;
  /** The sound of a Collect hold action, by its key (null for airlock/hatch entries that use the recorded hatch sound). */
  const holdWork = (key: string): WorkKind | null =>
    key.startsWith('enterbase') ? null : key === 'snailgraze' || key === 'crablock' ? 'creature' : key === 'winch' || key === 'relay' || key === 'vane' || key === 'fulmarhatch' ? 'winch' : key === 'kwall' ? 'cutter' : key.startsWith('bracket') ? 'bracket' : 'recorder';
  /** Phase 16: the drill's progress for its sound loop (null while it is not biting). */
  let drillSound: number | null = null;
  let tractorAt = 0;
  let tractorBeam: { x0: number; y0: number; x1: number; y1: number } | null = null;
  let tractorBeamT = 0;
  let noFlareAt = -99;
  race.vane = save.vane;
  let suitCalm = 99;
  let blackoutCause: 'air' | 'suit' = 'air';
  // Older saves may already have emptied the wheelhouse.
  if (save.hatches.includes('trawler') && !save.blueprints.includes('tow') && !hasGear(save, 'tow') && !save.finds.includes('towcoil')) save.finds.push('towcoil');
  // P26b: the Corvina's sonar logs teach the pulse by themselves now, with no Lab.
  if (save.finds.includes('sonardata')) {
    save.finds = save.finds.filter((f) => f !== 'sonardata');
    if (!save.blueprints.includes('sonar')) save.blueprints.push('sonar');
  }
  scenery.setHatches(save.hatches);
  // After milestone 7 part 2 (Colin): the mouse wheel (or - and = keys) zooms the swimming view
  // in and out, like build mode. 1 = the normal view; bigger shows more. Saved on the device.
  const SWIM_ZOOM_MIN = 0.75;
  const SWIM_ZOOM_MAX = 2.2;
  let swimZoom = 1;
  try {
    const z = Number(localStorage.getItem('fathomlight.swimZoom'));
    if (z >= SWIM_ZOOM_MIN && z <= SWIM_ZOOM_MAX) swimZoom = z;
  } catch {
    /* storage blocked */
  }
  const setSwimZoom = (z: number) => {
    swimZoom = Math.max(SWIM_ZOOM_MIN, Math.min(SWIM_ZOOM_MAX, z));
    try {
      localStorage.setItem('fathomlight.swimZoom', swimZoom.toFixed(3));
    } catch {
      /* storage blocked */
    }
  };
  const singBtn = document.getElementById('btn-sing') as HTMLButtonElement;
  const songReadyAt: Partial<Record<SongId, number>> = {};
  let choirSlipstreamUntil = -99;
  const inSlipstream = () => save.playSeconds < choirSlipstreamUntil;
  let flumeRide: { t: number; up: boolean; x0: number; y0: number; x1: number; y1: number } | null = null;
  let corvinaSurge = 0;

  function playResonatorSong(song: SongDef): void {
    songReadyAt[song.id] = save.playSeconds + song.cooldown;
    for (const [i, n] of song.notes.entries()) {
      audio.bell({ t: i * 0.09, freq: CHOIR_NOTE_HZ[n] * 1.5, gain: 0.14, decay: 2.4, bus: 'sfx' });
    }
    diver.singing = 1;
    bubbles.puff(diver.x, diver.y - 12, 0, -45, 10);

    if (song.id === 'stillness') {
      let calmed = 0;
      for (const l of lurkers.list) {
        const h = l.head();
        if (Math.hypot(h.x - diver.x, h.y - diver.y) < 950 && l.scare()) calmed++;
      }
      for (const h of hunters.list) {
        if (Math.hypot(h.x - diver.x, h.y - diver.y) < 1050 && h.scare()) calmed++;
      }
      save.oxygen = Math.min(maxOxygen(save), save.oxygen + 12);
      hud.toast(
        calmed > 0
          ? `Song of Stillness: Choir light ripples out — ${calmed} ${calmed === 1 ? 'hunter turns' : 'hunters turn'} back into the dark, and your breathing steadies (+12 s air).`
          : 'Song of Stillness: warm Choir light steadies your breathing (+12 s air) and quiets the surrounding water.',
        'done',
      );
      return;
    }

    if (song.id === 'echoes') {
      if (!save.hiddenOpen && Math.hypot(diver.x - HIDDEN.x, diver.y - HIDDEN.y) < 750) {
        save.hiddenOpen = true;
        hidden.open = true;
        scenery.setHidden(true);
        drone.cheer();
        grant(major('gear', 'Passage revealed', 'A hollow in the rock', 'The Choir echo parts the silt.', 'choir'));
        hud.note('Song of Echoes: the silt curtain shivers and parts — a hidden hollow opens in the rock face!');
        persist();
        return;
      }
      type RelicTarget = { label: string; x: number; y: number };
      const targets: RelicTarget[] = pickups.unfoundRelics(save).map((r) => ({
        label: r.kind === 'whorl' ? 'an Echo whorl' : r.kind === 'tank' ? 'an air tank upgrade' : 'lost Kestrel kit',
        x: r.x,
        y: r.y,
      }));
      if (recorderOut()) targets.push({ label: 'a survey recorder', x: RECORDER_X, y: groundY(RECORDER_X) - 22 });
      for (const k of Object.keys(KC_FINDS) as (keyof typeof KC_FINDS)[]) {
        const f = FIND_INFO[k];
        const got = save.finds.includes(k) || save.blueprints.includes(f.research);
        if (!got) targets.push({ label: 'a survey log', x: KC_FINDS[k].x, y: f.y });
      }
      if (!save.signals.found.includes('sig1')) targets.push({ label: 'a pattern spool', x: TR_BUOY.x, y: groundY(TR_BUOY.x) - 40 });
      if (!save.finds.includes('hulllogs') && !save.blueprints.includes('plating'))
        targets.push({ label: 'a deep probe log', x: TR_PROBE.x, y: groundY(TR_PROBE.x) - 60 });
      if (!save.signals.found.includes('sig2')) targets.push({ label: 'a pattern spool', x: CLEFT_FINDS.spool.x, y: CLEFT.room.y + CLEFT.room.ry - 40 });
      let nearest: { label: string; x: number; y: number; d: number } | null = null;
      for (const t of targets) {
        const d = Math.hypot(t.x - diver.x, t.y - diver.y);
        if (!nearest || d < nearest.d) nearest = { ...t, d };
      }
      if (nearest) {
        const ew = nearest.x > diver.x + 120 ? 'east' : nearest.x < diver.x - 120 ? 'west' : '';
        const ud = nearest.y > diver.y + 160 ? 'deeper' : nearest.y < diver.y - 160 ? 'shallower' : '';
        const where = [ew, ud].filter(Boolean).join(' and ') || 'nearby';
        hud.toast(`Song of Echoes: ${nearest.label} chimes back ~${Math.max(1, Math.round(nearest.d / WU_PER_METRE))} m ${where}.`, 'done');
      } else {
        hud.toast('Song of Echoes: the whole reef answers clear — every whorl, tank, and lost log has been found.', 'done');
      }
      return;
    }

    if (song.id === 'kinship') {
      choirSlipstreamUntil = save.playSeconds + 20;
      hud.toast('Song of Kinship: Choir light braids a 20 s slipstream around your fins (+22% swim speed)!', 'done');
      return;
    }

    if (song.id === 'passage') {
      diver.x = SANCTUM.homeGate.x + 160;
      diver.y = SANCTUM.homeGate.y - 120;
      diver.vx = diver.vy = 0;
      diver.surfaced = false;
      camCX = diver.x;
      camCY = diver.y;
      shake = Math.min(1, shake + 0.3);
      persist();
      hud.toast('Song of Passage: Choir light folds around you and opens on the Kestrel shelf.', 'done');
    }
  }

  const resonatorBar = new ResonatorBar({
    save: () => save,
    device: () => input.state.lastDevice,
    cooldownLeft: (id) => Math.max(0, (songReadyAt[id] ?? 0) - save.playSeconds),
    onNote: (note) => {
      audio.bell({ freq: CHOIR_NOTE_HZ[note], gain: 0.16, decay: 1.8, bus: 'sfx' });
      diver.singing = 1;
    },
    onSong: (song) => playResonatorSong(song),
  });

  const zoomFree = () => !peek && !build.active && !care.active && !sanctuary.active && !dockUI.active &&
    !station.active && !garden.active && !hatchPanel.active && !contact.active && !ending.active && !hud.reading && !zoneMap.open && !rates.open && !resonatorBar.open &&
    !menus.paused && settingsPanel.hidden && logPanel.hidden && !padNav.active;
  const adjustZoom = (factor: number) => {
    if (inside) interior.adjustBaseZoom(factor);
    else setSwimZoom(swimZoom * factor);
  };
  host.addEventListener(
    'wheel',
    (e) => {
      // A trackpad's two-finger scroll zooms the game. Browser pinch remains available indoors.
      if (e.defaultPrevented || !zoomFree() || (inside && e.ctrlKey)) return;
      e.preventDefault();
      const d = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? cssH : 1);
      adjustZoom(Math.exp(Math.max(-0.4, Math.min(0.4, d * 0.0012))));
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (e.defaultPrevented || !zoomFree() || target?.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.altKey || e.metaKey || (e.ctrlKey && e.key !== '0')) return;
    const zk = e.key.toLowerCase();
    if (isKey('zoomOut', zk)) adjustZoom(1.15);
    else if (isKey('zoomIn', zk)) adjustZoom(1 / 1.15);
    else if (isKey('zoomReset', zk) && inside) interior.resetBaseZoom();
    else if (isKey('zoomReset', zk) && e.ctrlKey) setSwimZoom(1);
    else return;
    e.preventDefault();
  });
  /** Climbing into the sub (after milestone 7b): seconds to swim to the hatch, then to sink through it. */
  let boarding: { t: number; x0: number; y0: number; bubbled?: boolean } | null = null;
  let boardFade = 1;
  const BOARD_SWIM = 0.52;
  const BOARD_IN = 0.42;
  /** Climbing down the Moon Pool ladder into a docked KS-1 from inside the base. */
  let poolBoard: { t: number; x0: number; y0: number; lx: number; topY: number; botY: number; cued?: boolean } | null = null;
  /** How far from the claw the sub's grabber arm can take a material (a diver's hand reaches 72). */
  const GRAB_REACH = 150;
  /** P10f: Collect was held on a material last frame, so this frame's swim eases off. */
  let gatherHold = false;
  // Milestone 7 part 2: the kelp caves.
  let kcTime = 0;
  kelpWall.cut = save.kelpCut;
  forestKelpWall.cut = !!save.forestKelpCut;
  const SURGE_CYCLE = 7.5;
  const FIND_INFO: Record<keyof typeof KC_FINDS, { research: BlueprintId; label: string; toast: string; y: number }> = {
    relaylog: {
      research: 'relay',
      label: 'Take the KS RELAY 2 log',
      toast: 'KS RELAY 2 log taken! Its notes are about long dives round a big wreck. See one for yourself and the Air relay AR-1 will make sense.',
      y: 0,
    },
    weldchip: {
      research: 'welder',
      label: 'Pull the KD WELD control chip',
      toast: 'KD WELD control chip taken! It is tuned for heavy hull work. A Workshop can build the DR-2 welder from it, and the build drone will weld twice as fast.',
      y: 0,
    },
    nurserylog: {
      research: 'hatch',
      label: 'Take the Kestrel nursery log',
      toast: "The Kestrel nursery log: the first crew raised their young right in the tank. The wild only spares two of each kind, so tap a grown one, choose Mate, and their eggs will hatch where they're laid.",
      y: 0,
    },
    cache: {
      research: 'cutter',
      label: 'Open the survey cache',
      toast: 'The survey cache! Its cartridge holds the cutter torch design. A Workshop can build the torch now.',
      y: 0,
    },
  };
  for (const k of Object.keys(KC_FINDS) as (keyof typeof KC_FINDS)[]) FIND_INFO[k].y = caveFloor(KC_FINDS[k].x, KC_FINDS[k].from) - 24;
  // P12h/P12i/P12j/P12l/P12n/P12o: keep relays and dropped bags on reshaped biome ground seated on the new contour
  // (excluding deep caves, the LEDGE top, the East Cliff cave tunnel, Kelp Forest hollow, SEAM, CLEFT and SANCTUM).
  const onReshapedGround = (x: number, y: number): boolean =>
    (x >= 14750 && x <= 19350 && y < 600) ||
    (x >= 5030 && x <= 6650 && (x < 5690 || y > 750)) ||
    (x >= 6850 && x <= 8400) ||
    (x >= 8640 && x <= 9600 && y < 380) ||
    (x >= 10020 && x <= 14820 && !(x > 10180 && x < 10540 && y > 1320)) ||
    (x >= 19820 && x <= 25520) ||
    (x >= 26800 && x <= 27310 && y < 1800) ||
    (x >= 27400 && x <= 28310 && y < 2650) ||
    (x >= 28400 && x <= 29310 && y < 3450) ||
    (x >= 29450 && x <= 30480 && y < 4300) ||
    (x >= 30580 && x <= 31250 && y < 7550);
  for (const r of save.relays) {
    if (onReshapedGround(r.x, r.y)) r.y = Math.round(groundY(r.x));
  }
  if (save.dropped && onReshapedGround(save.dropped.x, save.dropped.y)) {
    save.dropped.y = Math.round(groundY(save.dropped.x) - 10);
  }
  scenery.setRelays(save.relays);

  /*
   * The tighter, stepped trench (Colin, after milestone 9; the terraces of
   * milestone 6 before it): pieces an older save had built where the rock is
   * now come out, with everything refunded (into storage first).
   * Creatures in such a tank move to another tank with room, or swim home.
   * Runs on every load, but only ever finds anything once.
   */
  {
    const buried = layout.pieces.filter((p) => {
      const sh = shapeOf(p);
      for (let i = 0; i < sh.w; i++) for (let j = 0; j < sh.h; j++) if (!cellOpen(p.gx + i, p.gy + j)) return true;
      return false;
    });
    let moved = 0;
    let freed = 0;
    for (const p of buried) {
      if (isTankKind(p.kind)) {
        for (const c of save.creatures.filter((q) => q.tank === p.id)) {
          const home = layout.pieces.find(
            (t) => isTankKind(t.kind) && t.id !== p.id && !buried.includes(t),
          );
          if (home) {
            c.tank = home.id;
            moved++;
          } else {
            save.creatures = save.creatures.filter((q) => q !== c);
            wildlife.release(c.species, c.stage, save);
            freed++;
          }
        }
      }
      if (p.kind === 'dock' && save.sub && save.sub.dock === p.id) {
        if (save.sub.stage === 'frame') {
          refund(ks1Spent(save));
          save.sub = null;
        } else save.sub.docked = false;
      }
      build.removePiece(p);
    }
    if (buried.length) {
      baseView.sync(layout);
      tankLife.sync(save, layout);
      autoLink(save, layout.pieces);
      linesView.sync(save, layout);
      const names = buried.map((p) => PIECES[p.kind].name.toLowerCase());
      setTimeout(
        () =>
          hud.toast(
            `The Kestrel trench has been reshaped into rock terraces. ${buried.length} piece${buried.length > 1 ? 's' : ''} inside the new rock came out (${names.join(', ')}), and everything in them is back in storage.${
              moved ? ` ${moved} creature${moved > 1 ? 's' : ''} moved to another tank.` : ''
            }${freed ? ` ${freed} creature${freed > 1 ? 's' : ''} had no tank with room and swam home.` : ''}`,
            'big',
          ),
        2000,
      );
      hud.refreshInventory();
    }
    // Lift the diver and the sub out if they were saved where the rock is now.
    for (let k = 0; k < 60 && isSolid(diver.x, diver.y); k++) diver.y -= 12;
    for (let k = 0; k < 60 && (isSolid(sub.x, sub.y) || isSolid(sub.x, sub.y + 40)); k++) sub.y -= 12;
    // P12h/P12i/P12j/P12l/P12n: ensure full body clearance above reshaped biome contours on load (strictly above caves/chambers/hollows).
    if (onReshapedGround(diver.x, diver.y)) {
      const safeY = Math.max(40, groundY(diver.x) - 36);
      if (diver.y > safeY) diver.y = safeY;
    }
    if (save.sub && onReshapedGround(sub.x, sub.y)) {
      const safeSubY = Math.max(50, groundY(sub.x) - 65);
      if (sub.y > safeSubY) sub.y = safeSubY;
    }
    // The old far basin is solid wall now: anyone still inside it goes back to the buoy.
    if (isSolid(diver.x, diver.y)) {
      diver.x = SPAWN.x;
      diver.y = SPAWN.y;
    }
    if (isSolid(sub.x, sub.y) || isSolid(sub.x, sub.y + 40)) {
      sub.x = SPAWN.x;
      sub.y = SPAWN.y + 60;
    }
    if (save.sub?.aboard) {
      diver.x = sub.x;
      diver.y = sub.y - 10;
    }
    // (Saved by the regular autosave a few seconds in: persist() isn't ready this early.)
  }

  /** A finished Moon pool dock the diver (or the sub) is at. */
  function dockAround(x: number, y: number): Placed | null {
    for (const p of layout.pieces) {
      if (p.kind !== 'dock' || !isDone(p)) continue;
      const r = pieceRect(p);
      if (x > r.x - 50 && x < r.x + r.w + 50 && y > r.y - 50 && y < r.y + r.h + 60) return p;
    }
    return null;
  }
  /** Find a finished dome reachable from this dock through open collars. */
  function moonpoolDome(dock: Placed): Placed | undefined {
    const byId = new Map(layout.pieces.filter(isDone).map((p) => [p.id, p]));
    const links = new Set([dock.id]);
    for (const id of links) {
      const p = byId.get(id);
      if (!p) continue;
      if (p.kind === 'dome') return p;
      for (const neighbor of layout.links.get(id) ?? []) links.add(neighbor);
    }
    return undefined;
  }
  /** Is the diver next to the parked sub (close enough to climb in)? */
  let nearSub = false;
  let wasNearSub = false;
  /** After undocking, the sub must leave the berth before it can dock again. */
  let redockArmed = true;
  let dentToastAt = -99;
  /** The clamps let go on a fresh push only: a stick still held from the way in is not one (player L, Dec 25, 2026). */
  let clampFree = true;
  /** A moment's grace after a dent, and after a hunter's bite, so several at once can't take all of it. */
  let dentAt = -99;
  let bittenAt = -99;
  const BITE_GRACE = 4;
  /** When a riding kiln eel is charged again (play time). */
  const eelCharge = { ready: 0 };
  let shake = 0;
  let subAirWarn = 0;
  let unloadClock = 0;
  let subWashClock = 0;
  let grabTipShown = false;

  /**
   * Base actions on the Collect button (Colin, after milestone 6): nothing
   * moves just by swimming past. Stop by a storage pod and tap Collect to
   * unload; stop by a tank and tap it to take what waits in the output tray.
   */
  /** Put the creature in the specimen jar into a tank (a tap of Collect at the tank). */
  function depositJar(tankId: number): void {
    const j = save.jar;
    if (!j) return;
    if (creaturesIn(save, tankId).length >= tankCapacity(layout, tankId, save)) {
      hud.toast(TANK_FULL, 'warn');
      return;
    }
    const [clash] = clashesIn(save, tankId, j.species);
    if (clash) hud.toast(`${fitNote(save, tankId, j.species).text}. Rest one in the reserve and both will thrive.`, 'warn');
    if (j.keep) {
      j.keep.tank = tankId;
      save.creatures.push(j.keep);
    } else newCreature(save, j.species, j.stage === 'egg' ? 'egg' : 'young', tankId, j.traits);
    takeFromJar(save); // the satchel's catch moves up at once, so a second deposit is offered
    hud.refreshInventory();
    tankLife.sync(save, layout);
    baseHooks?.syncTanks();
    drone.cheer();
    const sp = SPECIES[j.species];
    const first = !save.tips.includes('care') && save.creatures.length === 1;
    // P10e: ends blackout protection for good; the first resident past the egg brings a free cutting.
    const gift = settleResident(save, j, tankDataFor(save, tankId));
    const cutting = gift ? `${PLANTS[gift.plant].name.toLowerCase()} cutting` : '';
    const giftLine = !gift ? '' : gift.already ? ` A spare ${cutting} is saved for later.` : ` A free ${cutting} is waiting under Plants.`;
    if (gift) {
      grant(notable('creature', 'Habitat gift', `Free ${cutting}`, gift.already ? 'Saved for a later planting.' : `For your ${sp.name.toLowerCase()}: plant it in Flora.`, 'life'));
    }
    if (first && j.stage !== 'egg') {
      save.tips.push('first-meal-pending');
      if (!sanctuary.active) hud.toast(`Welcome home! Your ${sp.name.toLowerCase()} is the first resident of Kestrel. Try a free hand-feed.${giftLine}`, 'big');
    } else hud.toast(`${j.stage === 'egg' ? `The ${sp.eggName} is` : `The ${sp.name.toLowerCase()} is`} in tank ${tankNumber(layout, tankId)}. Tap Tend to look after it.${giftLine}`, 'big');
    if (!save.tips.includes('care')) {
      save.tips.push('care');
      setTimeout(
        () => hud.toast('Creatures need food (kelp flakes), comfort (the right plant and company) and clean water (a filter pump). Happy ones grow and make materials.', 'big'),
        2500,
      );
    }
    persist();
  }
  /** Parts waiting on a press's rack (P11: they can be taken off by hand). */
  const rackPlates = (id: number) => {
    const m = save.machines[String(id)];
    return layout.pieces.some((p) => p.id === id && p.kind === 'press') ? heldIn(m, pressRecipe(m).makes) : 0;
  };
  /** P27a: set what a press makes, from its room or from build mode. */
  function setRecipe(id: number, makes: PressMakes): void {
    if (!setPressRecipe(save, id, makes)) return;
    const p = layout.pieces.find((q) => q.id === id);
    const r = pressRecipe(save.machines[String(id)]);
    hud.toast(`${p ? pieceCode(layout, p) : 'The press'} now makes ${MATERIALS[makes].name.toLowerCase()} from ${recipeText(r)}. What it held is in storage.`, 'item');
    hud.refreshInventory();
    persist();
  }
  function gathered(stacks: [MaterialId, number][], full: boolean, partial = false): void {
    const origin = inside === 'base' ? interior.walkerScreenPosition()
      : { x: (diver.x - camX) * zoom / cssW, y: (diver.y - camY) * zoom / cssH };
    const receipt = stacks.map(([k, n]) => {
      const label = k === 'plate' ? (n === 1 ? 'hull plate' : 'hull plates') : (n === 1 ? MATERIALS[k].name : MATERIALS[k].plural).toLowerCase();
      return '+' + n + ' ' + label;
    });
    hud.dismissToasts('While you were away');
    hud.gather(stacks.map(([k]) => k), origin, full);
    sound.gather(stacks.reduce((sum, [, n]) => sum + n, 0), full);
    hud.toast(receipt.join(' · ') + (partial ? ' · Rest left in place' : full ? ' · Full haul' : ''), full ? 'scan' : 'item');
    persist();
  }

  function takeRack(id: number): void {
    const m = save.machines[String(id)];
    const k = pressRecipe(m).makes;
    let n = 0;
    while (m && heldIn(m, k) > 0 && bagHasRoom(save, k)) {
      hold(m, k, -1);
      save.bag[k]++;
      n++;
    }
    if (!n) return void hud.toast(`Dive bag full: unload first, the ${k === 'plate' ? 'plating' : MATERIALS[k].name.toLowerCase()} stays on the rack`, 'warn');
    gathered([[k, n]], n >= PRESS_PLATE_CAP, heldIn(m, k) > 0);
  }
  function takeTray(tankId: number): void {
    if (rackPlates(tankId)) return takeRack(tankId);
    const out = save.tankData[String(tankId)]?.out;
    if (!out) return;
    let took = 0;
    const what: [MaterialId, number][] = [];
    for (const k of MATERIALS_LIST) {
      let n = 0;
      while ((out[k] ?? 0) > 0 && bagHasRoom(save, k)) {
        out[k]!--;
        save.bag[k]++;
        n++;
      }
      if (!out[k]) delete out[k];
      if (n) what.push([k, n]);
      took += n;
    }
    if (took) {
      gathered(what, took >= TRAY_CAP, MATERIALS_LIST.some(k => (out[k] ?? 0) > 0));
    } else hud.toast('Dive bag full: the output tray stays where it is', 'warn');
  }
  function unloadAtPod(pod: { powered: boolean; frame: boolean }): void {
    if (pod.frame) {
      hud.toast('This storage pod is still a frame: the drone has to finish it first', 'warn');
      return;
    }
    let moved = 0;
    for (const k of MATERIALS_LIST) {
      const n = Math.min(storageRoom(k), save.bag[k]);
      save.bag[k] -= n;
      save.stored[k] += n;
      moved += n;
    }
    const left = MATERIALS_LIST.reduce((n, k) => n + save.bag[k], 0);
    // Full pods used to be a few words at the end of good news, and easy to miss.
    const room = hungry(save) && spare(save).length ? 'Build another storage pod, or feed the sleeper.' : 'Build another storage pod.';
    if (left) hud.toast(`Storage is full: ${moved ? `${moved} stored, ` : ''}${left} still in your bag. ${room}`, 'warn');
    else if (moved) hud.toast(`Stored ${moved} item${moved === 1 ? '' : 's'} in the base`, 'done');
    hud.refreshInventory();
    persist();
  }
  let collectWas = false;
  let pressureExitUntil = 0;

  /** Settled on the Choir's ring with the door open: the hatch in her keel leads down. */
  const ringOpen = () => !!save.sub?.ring && save.sanctum.door;
  /** Where KS-1 rests on the ring: her keel on the stone. */
  const ringRest = () => ({ x: SANCTUM.door.x, y: SANCTUM.door.y - 72 });

  function subExitPoint(): { x: number; y: number } {
    if (ringOpen()) return { x: SANCTUM.door.x, y: SANCTUM.door.y + 70 };
    let { x } = sub.domePoint();
    let y = sub.y - 92;
    if (isSolid(x, y) || y < 30) {
      y = sub.y + 80;
      if (isSolid(x, y)) {
        x = sub.x - sub.face * 160;
        y = sub.y;
      }
    }
    return { x, y: Math.max(30, y) };
  }

  function unsafeExitDepth(): number | null {
    const { x, y } = subExitPoint();
    const depth = Math.max(0, y - SURFACE_Y + 6) / WU_PER_METRE;
    return !inSanctum(x, y) && depth > diverLimit() ? depth : null;
  }

  /** Climb out of the sub. What the diver cannot carry stays in the cargo bay. */
  function leaveSub(quiet: boolean): void {
    const S = save.sub;
    if (!S || !S.aboard) return;
    pressureExitUntil = 0;
    S.aboard = false;
    const lim = diverLimits();
    let moved = 0;
    for (const k of [...MATERIALS_LIST].sort((a, b) => MATERIALS[b].kg - MATERIALS[a].kg)) {
      while (save.bag[k] > 0 && carriedKg(save) > lim.max + 1e-6) {
        save.bag[k]--;
        S.hold[k] = (S.hold[k] ?? 0) + 1;
        moved++;
      }
    }
    // Out through the hatch: above the hull, or below if rock is in the way.
    const { x, y } = subExitPoint();
    diver.x = x;
    diver.y = y;
    diver.vx = sub.vx * 0.5;
    diver.vy = ringOpen() ? 90 : -30;
    // Fade in as they climb out of the hatch (the pilot rises out of the seat in Sub.draw).
    diver.view.alpha = 0;
    diver.surfaced = false;
    camCX = diver.x;
    hud.refreshInventory();
    if (!quiet) hud.toast(`Climbed out of KS-1${moved ? ` · ${moved} item${moved > 1 ? 's' : ''} left in the cargo bay` : ''}`, 'item');
  }

  /** Climb into the sub. The cargo bay's hold joins what the diver carries. */
  function boardSub(quiet: boolean): void {
    const S = save.sub;
    if (!S || S.aboard || S.stage !== 'built') return;
    if (S.hull <= 0) {
      if (!quiet) hud.toast('The hull is breached. Repair it at the Moon pool dock (tap Dock) before taking her out.', 'warn');
      return;
    }
    S.aboard = true;
    for (const k of MATERIALS_LIST) {
      save.bag[k] += S.hold[k] ?? 0;
    }
    S.hold = {};
    diver.vx = diver.vy = 0;
    diver.surfaced = false;
    hud.refreshInventory();
    if (quiet) return;
    if (!save.tips.includes('sub')) {
      save.tips.push('sub');
      hud.toast(
        input.state.lastDevice === 'touch'
          ? 'Aboard KS-1: steer with the stick, Boost fires the thrusters, Lamp switches the lights. You breathe the sub\'s air. Exit climbs out. Mind the rock: hard knocks dent the hull.'
          : 'Aboard KS-1: WASD steers, Shift fires the thrusters, L switches the lights, V climbs out. You breathe the sub\'s air. Mind the rock: hard knocks dent the hull.',
        'big',
      );
    } else hud.toast(`Aboard KS-1 · hull ${Math.round(S.hull * 100)}% · air ${airClock(S.air)}`);
    persist();
  }

  /** KS-1 sits in this dock's berth, wherever she was. */
  function berthSub(home: Placed): void {
    const S = save.sub;
    if (!S) return;
    const b = berthOf(home);
    sub.x = b.x;
    sub.y = b.y;
    sub.vx = sub.vy = 0;
    S.docked = true;
    S.dock = home.id;
    crewPatch(S);
    delete S.ring;
    redockArmed = false;
  }

  /** The hull gave out: bail out here, and the crew winches the sub home to its dock. */
  function breach(): void {
    const S = save.sub;
    if (!S) return;
    sound.breach();
    leaveSub(true);
    S.hull = 0;
    delete S.ring;
    const home = subDock(save, layout) ?? docks(layout)[0] ?? null;
    if (home) berthSub(home);
    hud.toast(
      home
        ? `Hull breached! You bail out, and the crew winches KS-1 home to ${pieceCode(layout, home)} and patches her hull to ${Math.round(S.hull * 100)}%. Take her out again as she is, or mend her fully there with hull plating.`
        : 'Hull breached! You bail out. KS-1 stays where she is until a Moon pool dock can repair her.',
      'warn',
    );
    persist();
  }

  /** Where the sub is held still: its dock's berth while a frame or berthed. */
  function subHold(): { x: number; y: number } | null {
    const S = save.sub;
    if (S?.ring) return ringRest();
    if (!S || !(S.stage === 'frame' || S.docked)) return null;
    const d = layout.pieces.find((p) => p.id === S.dock && p.kind === 'dock');
    if (d) return berthOf(d);
    S.docked = false;
    return null;
  }

  /** The finished creature tank the diver is next to, if any. */
  function tankAround(x: number, y: number): Placed | null {
    for (const p of layout.pieces) {
      if (p.kind !== 'tank' || !isDone(p)) continue;
      const r = pieceRect(p);
      if (x > r.x - 50 && x < r.x + r.w + 50 && y > r.y - 60 && y < r.y + r.h + 40) return p;
    }
    return null;
  }
  let lastViewW = 1000;
  /** What the diver's kit looks like: the gear found and built so far, carried on the body. */
  function kitLook(): KitLook {
    return {
      tanks: save.tanks.length,
      spear: hasGear(save, 'tow'),
      jar: save.kit.jar,
      thruster: save.kit.thruster,
      psuit: hasGear(save, 'psuit2') ? 2 : hasGear(save, 'psuit') ? 1 : 0,
      resonator: hasGear(save, 'resonator'),
      satchel: hasGear(save, 'satchel'),
      flare: hasGear(save, 'flare'),
      visor: hasGear(save, 'visor'),
      boots: hasGear(save, 'boots'),
      cowl: hasGear(save, 'cowl'),
      dash: hasGear(save, 'dash'),
      rivet: hasGear(save, 'rivet'),
      rivet2: hasGear(save, 'rivet2'),
      light: hasGear(save, 'light'),
      cutter: hasGear(save, 'cutter'),
      sonar: hasGear(save, 'sonar'),
    };
  }
  let noThrusterAt = -99;
  /** The SLED 2 recorder still lies out on the sand. */
  function recorderOut(): boolean {
    return !save.finds.includes('recorder') && !save.blueprints.includes('light') && !hasGear(save, 'light');
  }
  /** Text for the jar chip (shows both slots when the upgraded satchel is carried). */
  function jarText(): string | null {
    const items = [save.jar, save.jar2].filter((j): j is NonNullable<typeof save.jar> => !!j);
    if (!items.length) return null;
    const cap = hasGear(save, 'satchel') || !!save.jar2 ? 2 : 1;
    const desc = items.map((j) => {
      const sp = SPECIES[j.species];
      const named = j.keep && j.stage !== 'egg' ? `${creatureName(j.keep)}, ` : '';
      return j.stage === 'egg' ? sp.eggName : j.stage === 'young' ? `${named}${sp.youngName}` : `${named}${sp.name.toLowerCase()}`;
    });
    return cap > 1 ? `Jar (${items.length}/2): ${desc.join(' · ')}` : `Jar: ${desc[0]}`;
  }

  /** Phase 15: what Release would let go (the satchel's newer catch first), for the helper and prompts. */
  function jarReleaseLabel(): string | null {
    const j = save.jar2 ?? save.jar;
    if (!j) return null;
    const sp = SPECIES[j.species];
    if (j.keep && j.stage !== 'egg') return `${creatureName(j.keep)} the ${sp.name.toLowerCase()}`;
    return `the ${j.stage === 'egg' ? sp.eggName : j.stage === 'young' ? sp.youngName : sp.name.toLowerCase()}`;
  }
  /** A named creature's release waits for a second press within 4 s (Colin, Nov 21, 2026). */
  let releaseArm: { id: number; until: number } | null = null;
  const releaseBtn = document.getElementById('btn-release') as HTMLButtonElement;
  const bootsBtn = document.getElementById('btn-boots') as HTMLButtonElement;
  function releaseFromJar(): void {
    const slot: 'jar' | 'jar2' | null = save.jar2 ? 'jar2' : save.jar ? 'jar' : null;
    if (!slot) return;
    const j = save[slot]!;
    const sp = SPECIES[j.species];
    const what = jarReleaseLabel()!;
    const again = input.state.lastDevice === 'touch' ? 'Tap Release again' : input.state.lastDevice === 'gamepad' ? `Press ${padName(padFor('release')[0] ?? 14)} again` : `Press ${keyLabel('release')} again`;
    if (j.keep && releaseArm?.id !== j.keep.id) {
      releaseArm = { id: j.keep.id, until: time + 4 };
      const home = homePreview(save, j.keep);
      const where = home && inOpenWater(diver.x)?.id === home.stretch.id ? `This ${isAwayWater(home.stretch.id) ? 'will be' : 'is'} its home, and it will stay here for good.` : farewell(save, j.keep, creatureName(j.keep), false, false)[0];
      hud.toast(`Let ${what} go? ${where} ${again}.`, 'warn');
      return;
    }
    releaseArm = null;
    // A wild catch goes back to its spot in the world; the jar logic (and the wild limit) is in creatures.ts.
    if (!j.keep) wildlife.release(j.species, j.stage, save);
    releaseJar(save);
    sound.release();
    hud.toast(j.keep && j.stage !== 'egg' ? setFree(j.keep, { x: diver.x, y: diver.y }) : `Released ${what}. ${j.stage === 'egg' ? 'The clutch drifts down to settle' : 'It swims off'} towards ${sp.home}.`, 'done');
    hud.setJar(jarText());
    persist();
  }

  /** Can the drone repair be paid for (carried first, then stored)? Lists what is missing. */
  function repairMissing(): string[] {
    return MATERIALS_LIST.filter((k) => save.bag[k] + save.stored[k] < (DRONE_REPAIR_COST[k] ?? 0)).map((k) => {
      const n = (DRONE_REPAIR_COST[k] ?? 0) - save.bag[k] - save.stored[k];
      return `${n} ${(n === 1 ? MATERIALS[k].name : MATERIALS[k].plural).toLowerCase()}`;
    });
  }
  /** 0 light, 1 heavy (past the rated load), 2 full. For the one-off messages. */
  /** Below 0: not looked at yet, so what he was already carrying when the game opened is no news. */
  let loadState = -1;
  let fullWarnAt = -99;
  /** P10d: the full-bag warning is said once per Collect hold. */
  const bagWarned = new ReleaseLatch();

  /** A powered dome habitat the diver is inside, or the first unpowered one. */
  function domeAround(x: number, y: number): Placed | null {
    for (const p of layout.pieces) {
      if (p.kind !== 'dome') continue;
      const r = pieceRect(p);
      const cx = r.x + r.w / 2;
      const drumTop = r.y + r.h - 100;
      const inDrum = y >= drumTop && y < r.y + r.h - 14 && x > r.x + 12 && x < r.x + r.w - 12;
      const inGlass = y < drumTop && ((x - cx) / 96) ** 2 + ((y - drumTop) / 112) ** 2 < 1;
      if (inDrum || inGlass) return p;
    }
    return null;
  }
  /**
   * Where to wake up after a blackout: inside a powered dome, or aboard the
   * sub if it has air and a sound hull (milestone 6: a mobile safe point),
   * whichever is nearer; else at the buoy.
   */
  function respawnPoint(fromX: number, fromY: number): { x: number; y: number; dome: boolean; sub: boolean; relay: boolean } {
    let best: { x: number; y: number; dome: boolean; sub: boolean; d: number } | null = null;
    const domes = layout.pieces.filter((p) => p.kind === 'dome' && layout.powered.has(p.id));
    if (domes.length) {
      const a = airlockOutside(domes[0]);
      const x = a.x;
      const y = a.y;
      best = { x, y, dome: true, sub: false, d: Math.hypot(x - fromX, y - fromY) };
    }
    const S = save.sub;
    if (S && S.stage === 'built' && S.hull > 0 && S.air > 20) {
      const d = Math.hypot(sub.x - fromX, sub.y - fromY);
      if (!best || d < best.d) best = { x: sub.x, y: sub.y - 10, dome: false, sub: true, d };
    }
    // Milestone 7 part 2: the nearest air relay.
    let relay = false;
    for (const r of save.relays) {
      // P40: those left in the home sea are out of reach while the base is away.
      if (ice.away && r.x > PACK.x0) continue;
      const d = Math.hypot(r.x - fromX, r.y - fromY);
      if (!best || d < best.d) {
        best = { x: r.x + 40, y: r.y - 60, dome: false, sub: false, d };
        relay = true;
      }
    }
    return best ? { ...best, relay } : { ...(ice.away ? PASSAGE.home.out : SPAWN), dome: false, sub: false, relay: false };
  }
  let insideDome: number | null = null;
  // ---- Milestone 10: crush depth (Colin's numbers: Kestrel suit 30 m, PS-1 60 m, PS-2 110 m; KS-1 45 m, plated 120 m) ----
  const acclimated = () => (save.acclimatedUntil ?? 0) > save.playSeconds;
  const consumeSuitShield = (): boolean => {
    if ((save.suitShield ?? 0) <= 0) return false;
    save.suitShield = (save.suitShield ?? 1) - 1;
    sound.clamps(false);
    hud.toast(save.suitShield > 0 ? `Pressurised seal absorbed the hit (${save.suitShield} charge left)` : 'Pressurised seal absorbed the hit (seal spent)', 'done');
    return true;
  };
  const diverLimit = () => (hasGear(save, 'psuit2') ? CRUSH.ps2 : hasGear(save, 'psuit') ? CRUSH.ps1 : CRUSH.kestrel) + (acclimated() ? 10 : 0);
  const subLimit = () => (save.sub?.plating ? CRUSH.plated : CRUSH.sub);
  let crushClock = 0;
  /** Milestone 11: whether the Choir gates are drawn (after contact). */
  let gatesShown = false;
  let crushWarnDiver = false;
  let crushWarnSub = false;
  /** Is the diver (or the sub) past its crush depth right now? For the banner. */
  let crushing: 'diver' | 'sub' | null = null;
  const watch = new DiveWatch(document.getElementById('watch') as HTMLCanvasElement);
  const hintEl = document.getElementById('hint')!;
  const touchHint = hintEl.querySelector<HTMLElement>('.touch-only')!;
  const cueEl = document.createElement('div');
  cueEl.id = 'first-cue';
  cueEl.setAttribute('role', 'status');
  document.body.appendChild(cueEl);
  let cueHtml = '';
  /** Indoors the goal banner keeps off the room signs: where it has moved to, and how long a sign has been under it. */
  let cueShift: Shift = { dx: 0, dy: 0 };
  let cueCheck = 0;
  let cueRoom: string | null = null;
  let signCovered = 0;
  function placeCue(dt: number, on: boolean): void {
    const put = (s: Shift) => {
      if (s.dx === cueShift.dx && s.dy === cueShift.dy) return;
      cueShift = s;
      cueEl.style.translate = s.dx || s.dy ? `${Math.round(s.dx)}px ${Math.round(s.dy)}px` : '';
    };
    if (!interior.active) {
      cueRoom = null;
      put({ dx: 0, dy: 0 });
      return;
    }
    if (!on || (cueCheck -= dt) > 0) return;
    cueCheck = 0.15;
    // Its own place, whatever it has moved by (offsets and `transform` leave `translate` out).
    const x0 = cueEl.offsetLeft + new DOMMatrix(getComputedStyle(cueEl).transform).m41;
    const y0 = cueEl.offsetTop;
    const home = { x0, y0, x1: x0 + cueEl.offsetWidth, y1: y0 + cueEl.offsetHeight };
    const keep: Box[] = interior.signsOnScreen(inside === 'base' ? baseHooks?.frontSigns() : undefined);
    for (const el of document.querySelectorAll('#watch-wrap > *, #hud > *, #petrel-bar, #sub-chip')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) keep.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom });
    }
    const next = clearSpot(home, keep, { x0: 8, y0: 8, x1: cssW - 8, y1: cssH * 0.42 }, cueShift);
    // Signs slide past while he walks: it moves once one stays under it, and at once on the way in.
    const same = next.dx === cueShift.dx && next.dy === cueShift.dy;
    signCovered = same ? 0 : signCovered + 0.15 * (Math.abs(interior.walker.vx) < 20 ? 1 : 0.25);
    if (cueRoom !== inside || signCovered >= 0.3) {
      cueRoom = inside;
      signCovered = 0;
      put(next);
    }
  }
  /** The goal line on screen: Collect serves it first when targets overlap. */
  let goalCue: FirstDiveCue | null = null;
  /** The story goal last shown, and how many seconds more its whole line stays up before it shrinks to a name and a distance. */
  let storyTitle = '';
  let storyFullFor = 0;
  /** A door or a job had Collect a moment ago. */
  let otherWork = false;
  const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  /** P10c: the nearest loose material of a kind still lying out, for the checklist's hint. */
  const nearestMaterial = (k: MaterialId) => {
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const m of pickups.materials()) {
      if (m.kind !== k) continue;
      const d = Math.hypot(m.x - diver.x, m.y - diver.y);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  };
  let hintTimer = 0;

  // ---- Saving ----
  let saveTimer = 0;
  let saveWarnAt = -Infinity;
  function persist(): void {
    if (blackout > 0) return; // save once the diver is back at the buoy
    const pool = swimmingPool && moonpoolOf(swimmingPool);
    const outAt = inside === 'base' || peek ? baseOutside() : pool ? { x: diver.x, y: pool.mouth + 11 } : null;
    save.x = outAt ? outAt.x : inside === 'corvina' || inside === 'engine' ? CV_HATCH.x : inside === 'fulmar' ? FULMAR_HATCH.x : inside === 'sanctum' ? SANCTUM.heart.x : diver.x;
    save.y = outAt ? outAt.y : inside === 'corvina' || inside === 'engine' ? CV_HATCH.y - 70 : inside === 'fulmar' ? FULMAR_HATCH.y - 70 : inside === 'sanctum' ? SANCTUM.heart.y - 70 : diver.y;
    save.lampOn = diver.lampOn;
    if (save.sub) {
      save.sub.x = sub.x;
      save.sub.y = sub.y;
      save.sub.face = sub.face;
    }
    if (!writeSave(save) && saveFailed() && performance.now() - saveWarnAt > 120_000) {
      saveWarnAt = performance.now();
      hud.toast('This device could not save your progress. Free some storage, or keep a copy with Move a save in the pause menu.', 'warn');
    }
    saveTimer = 0;
  }

  // ---- Oxygen and blacking out ----
  let diveTime = 0;
  let lowWarned = false;
  /** P13k: the 30-second air warning, once per breath; and the Collect-hold air check, once per hold. */
  let warned30 = false;
  let kitAirNoted = false;
  let holdAirChecked = false;
  /** P13k: until when the dropped bag leads the goal line (a short while after a blackout). */
  let bagCueUntil = 0;
  /** 0 = normal play. Counts up while blacking out, through the respawn and the fade back in. */
  let blackout = 0;
  let respawned = false;
  let blackoutMsg = '';
  /** P10e: the rescue notice waits for the black screen to clear, so it can be read. */
  let rescueNote = false;
  const endBlackout = () => {
    blackout = 0;
    hud.setBlackout(0, '');
    if (rescueNote) hud.toast(RESCUE_NOTE, 'big');
    rescueNote = false;
  };
  const BLACK_IN = 1.4;
  const BLACK_HOLD = 2.6;
  const BLACK_OUT = 1.2;

  // ---- The dive itself ----
  /** How fast air goes, before any hard work: acclimated divers use less, and a heavy bag makes him breathe harder. */
  const breathRate = () => (acclimated() ? 0.8 : 1) * (1 + 0.2 * Math.min(1.6, diver.load));

  /** One frame of air. `fresh`: there is air here (`refill` once he has taken a breath of it); `turn`: what the 30-second warning tells him to do. */
  function airFrame(dt: number, a: { fresh: boolean; refill: boolean; work: number; turn: string | null; low: () => string }): void {
    const maxO2 = maxOxygen(save);
    if (a.fresh) {
      if (a.refill) save.oxygen = Math.min(maxO2, save.oxygen + (maxO2 / 3) * dt);
      diveTime = 0;
      lowWarned = false;
      warned30 = false;
    } else {
      // Hard work uses air faster: boosting, and prying materials loose.
      save.oxygen = Math.max(0, save.oxygen - dt * a.work * breathRate());
      diveTime += dt;
    }
    const frac = save.oxygen / maxO2;
    // P13k: an early warning at 30 s left, with the same alarm the low-air one uses.
    if (save.oxygen > 34) warned30 = false;
    if (save.oxygen <= 30 && !warned30 && !a.fresh && a.turn) {
      warned30 = true;
      sound.toast('warn'); // the existing warning chime; no new audio
      hud.toast(`30 seconds of air left. ${a.turn}`, 'warn');
    }
    if (frac < 0.25 && !lowWarned && !a.fresh) {
      lowWarned = true;
      hud.toast(a.low(), 'warn');
    }
    hud.setLowOxygen(a.fresh ? 0 : Math.max(0, (0.25 - frac) / 0.25) * (0.75 + 0.25 * Math.sin(time * 5)));
  }

  /** P13k: at the start of a Collect hold, say so if the air will not last it (the work breathes harder, and a heavy bag more so). */
  function holdAirNote(holding: boolean, seconds: number, fresh: boolean): void {
    if (!holding) holdAirChecked = false;
    else if (!holdAirChecked) {
      holdAirChecked = true;
      if (!fresh && save.oxygen - 5 < seconds * 1.3 * breathRate()) hud.toast('Not enough air to finish', 'warn');
    }
  }

  /** One frame of the suit (milestone 8): it mends in air or calm water, scalds over a vent, and crumples past its rated depth (null: no weight on it). */
  function suitFrame(dt: number, o: { mend: number; scald: number; depthM: number | null }): void {
    suitCalm += dt;
    if (o.mend > 0) save.suit = Math.min(1, save.suit + dt * o.mend);
    else if (suitCalm > 8) save.suit = Math.min(1, save.suit + dt * 0.012);
    if (o.scald > 0) {
      // After milestone 12: the heat-shield cowl turns most of the heat away. Beyond Earth: spare Petrel heat tiles line the suit.
      save.suit = Math.max(0, save.suit - dt * 0.09 * o.scald * (hasGear(save, 'cowl') ? 0.2 : 1) * petrelScald(save));
      suitCalm = 0;
      if (!save.tips.includes('scald')) {
        save.tips.push('scald');
        hud.toast('Scalding water! The plume lifts you and blisters the suit. Get out of it.', 'warn');
      }
    }
    // ---- Milestone 10: crush depth. Past the rated depth the suit gives way, faster the deeper. ----
    crushing = null;
    crushClock -= dt;
    if (o.depthM === null) return;
    const lim = diverLimit();
    const cr = crushRate(o.depthM, lim);
    if (cr > 0) {
      crushing = 'diver';
      save.suit = Math.max(0, save.suit - cr * dt);
      suitCalm = 0;
      if (crushClock <= 0) {
        crushClock = Math.max(0.3, 1.5 - cr * 10);
        sound.creak(cr * 8);
        hud.suitHit();
        shake = Math.min(1, shake + 0.12);
      }
      if (!crushWarnDiver) {
        crushWarnDiver = true;
        hud.toast(`Crush depth! Your suit is rated to ${lim} m. The pressure is crumpling it: go back up.`, 'warn');
      }
    } else if (o.depthM < lim - 3) crushWarnDiver = false;
  }

  /** Out of air, or the suit gave way: everything goes dark (blackoutFrame does the rest). */
  function blackOut(): void {
    blackoutCause = save.suit <= 0 ? 'suit' : 'air';
    blackout = 0.0001;
    diver.cancelSurfaceReaction();
    respawned = false;
  }
  /** How dark the screen is: 0..1. */
  const blackoutDark = () =>
    blackout <= 0 ? 0 : blackout < BLACK_IN ? blackout / BLACK_IN : blackout < BLACK_IN + BLACK_HOLD ? 1 : Math.max(0, 1 - (blackout - BLACK_IN - BLACK_HOLD) / BLACK_OUT);

  /** Drop everything carried in a bag on the seabed (with whatever is still in one left there before). */
  function dropBag(): void {
    if (Object.values(save.bag).reduce((a, b) => a + b, 0) <= 0) return;
    const items = { ...save.dropped?.items };
    for (const k of MATERIALS_LIST) {
      if (save.bag[k] > 0) items[k] = (items[k] ?? 0) + save.bag[k];
      save.bag[k] = 0;
    }
    save.dropped = { ...bagRestingPlace(diver.x, diver.y), items };
    hud.refreshInventory();
  }
  /** Blacking out: dark, the bag dropped, awake somewhere safe (`wake` puts him there), and light again. True when he woke indoors: this frame is over. */
  function blackoutFrame(dt: number, wakeUp?: () => { where: string; note?: string; indoors?: () => void }): boolean {
    if (blackout <= 0) return false;
    blackout += dt;
    if (blackout >= BLACK_IN && !respawned && wakeUp) {
      respawned = true;
      bagCueUntil = time + 24;
      dropBag();
      // P47: the star stays where he let go of it.
      const starLeft = starState(save) === 'hand';
      dropLift(save.sub?.aboard ? sub.x : diver.x);
      const { where, note = '', indoors } = wakeUp();
      diver.vx = diver.vy = 0;
      diver.surfaced = false;
      camCX = diver.x;
      camCY = diver.y;
      save.oxygen = maxOxygen(save);
      save.suit = 1;
      diveTime = 0;
      lowWarned = false;
      hud.setLowOxygen(0);
      const why = blackoutCause === 'suit' ? 'Your suit gave way and you blacked out' : 'You blacked out';
      blackoutCause = 'air';
      const left = save.dropped ? ' Your sample bag is on the seabed where you fell; its amber light is blinking.' : '';
      const star = starLeft ? ' The star is lying where you let go of it.' : '';
      blackoutMsg = `${why}. The crew pulled you back to ${where}.${left}${star}${note}`;
      blackout = BLACK_IN + 0.0001;
      writeSave(Object.assign(save, { x: diver.x, y: diver.y }));
      if (indoors) {
        hud.setBlackout(1, blackoutMsg);
        indoors();
        return true;
      }
    }
    hud.setBlackout(blackoutDark(), respawned ? blackoutMsg : '');
    if (blackout >= BLACK_IN + BLACK_HOLD + BLACK_OUT) endBlackout();
    return false;
  }
  /** The dropped bag was picked up (or as much of it as fits). */
  function bagRecovered(ev: BagEvent): void {
    let n = 0;
    for (const k of MATERIALS_LIST) {
      save.bag[k] += ev.items[k] ?? 0;
      n += ev.items[k] ?? 0;
    }
    hud.refreshInventory();
    sound.find('bag');
    hud.toast(
      ev.left > 0
        ? `Bag full: ${n ? `${n} item${n === 1 ? '' : 's'} recovered, ` : ''}some cargo left at the marker. Free some room and come back.`
        : `Sample bag recovered (${n} item${n === 1 ? '' : 's'})`,
      'done',
    );
  }
  const markBag = (p: { x: number; y: number } | null) =>
    p && !interior.active ? hud.setBagMarker((p.x - camX) * zoom, (p.y - camY) * zoom, Math.hypot(p.x - diver.x, p.y - diver.y) / WU_PER_METRE) : hud.setBagMarker(null, 0, 0);
  /** The dive bag getting heavy, then full. */
  function loadLevel(): number {
    const lim = bagLimits(save);
    const kg = carriedKg(save);
    return kg >= lim.max - 0.01 ? 2 : kg > lim.rated + 0.01 ? 1 : 0;
  }
  function bagWeightNote(): void {
    const lim = bagLimits(save);
    const ls = loadLevel();
    if (loadState < 0) loadState = ls;
    if (ls > loadState && blackout === 0) {
      if (ls === 1) {
        if (!save.tips.includes('heavy')) {
          save.tips.push('heavy');
          hud.toast(`Dive bag heavy (over ${lim.rated} kg): you swim slower, sink when still and use more air. The watch shows the weight.`, 'big');
        } else hud.toast('Dive bag heavy', 'warn');
      } else hud.toast(`Dive bag full (${lim.max} kg)`, 'warn');
    }
    loadState = ls;
  }
  /** The suit bar (only once it is damaged: Colin, Nov 29, 2026) and the crush-depth chip (`near`: somewhere the limit matters). */
  function suitHud(depthM: number, shown: boolean, near: boolean, limited = true): void {
    const suitShown = shown && save.suit < 0.995;
    hud.setSuit(save.suit, suitShown);
    const lim = diverLimit();
    hud.setDepthLimit(shown && limited && blackout === 0 && (near || depthM > lim - 8) ? lim : null, depthM, suitShown ? 156 : 122);
  }

  /** P05: the swim's inputs. Read at each use: menus and boosts can change between the pose and the swim. */
  const swimContext = (s: typeof input.state, inControl: boolean): SwimContext => ({
    inControl, suspended: input.suspended, s, thruster: save.kit.thruster, slipstream: inSlipstream(),
    speed: acclimated() ? SWIM.acclimated : 1, hold: !!peek,
  });
  /** One frame of free swimming: kicks off rock, easing to a stop to gather, the swim itself, and the TH-3 dash. `waterline`: air here other than the open surface. */
  function swimStep(dt: number, s: typeof input.state, inControl: boolean, waterline?: number): void {
    // Without a thruster yet, Boost kicks off nearby rock/seabed; in open water, hint at the thruster.
    let earlyKick = false;
    if (inControl && s.boost && save.kit.thruster === 0) {
      earlyKick = diver.tryWallKick(s.moveX, s.moveY, false);
      if (!earlyKick && time - noThrusterAt > 6) {
        noThrusterAt = time;
        hud.toast('No thruster to boost with yet (press Boost near rock or the seabed to kick off!). A spare hip thruster lies near the drop-off beacon.', 'warn');
      }
    }
    // Held down, Boost kicks again each time the thruster is ready: a long swim should not need tapping.
    const again = s.boostHeld && save.kit.thruster > 0 && diver.boostReady && !s.collect && Math.hypot(s.moveX, s.moveY) > 0.2;
    const drive = swimDrive(swimContext(again ? { ...s, boost: true } : s, inControl));
    // Holding Collect in reach of a material eases Kestrel to a stop (P10f).
    if (gatherHold && inControl && s.collect && !diver.boosting && !diver.surfaced) {
      const keep = gatherBrake(Math.hypot(s.moveX, s.moveY), dt);
      diver.vx = diver.current.x + (diver.vx - diver.current.x) * keep;
      diver.vy = diver.current.y + (diver.vy - diver.current.y) * keep;
    }
    diver.slipstream = inSlipstream();
    diver.update(dt, drive.moveX, drive.moveY, drive.boost, drive.lamp, drive.freeSwimming, waterline);
    if (earlyKick || diver.kickedOff) {
      const kp = diver.kickedOff ?? { x: diver.x, y: diver.y + 18 };
      siltPuffs.puff(kp.x, kp.y, 0.32);
      nextWash = time + 0.45;
      sound.step(true);
    }
    // After milestone 12: the TH-3 dash head. A double tap of Boost dashes, every 3 s.
    if (inControl && s.boost && hasGear(save, 'dash')) {
      if (time - boostTapAt < 0.32 && time - dashAt > 3) {
        dashAt = time;
        const steering = Math.abs(s.moveX) > 0.2 || Math.abs(s.moveY) > 0.2;
        const mx = steering ? s.moveX : diver.facing;
        const my = steering ? s.moveY : 0;
        const l = Math.hypot(mx, my) || 1;
        diver.vx += (mx / l) * 1150;
        diver.vy += (my / l) * 900;
        diver.cueDash();
        sound.dash();
        if (!save.tips.includes('dash')) {
          save.tips.push('dash');
          hud.toast('Dash! The TH-3 head throws you a short way at once. It needs 3 s to recover.');
        }
      }
      boostTapAt = time;
    }
  }
  /** Phase 17b: one frame walking the seabed in clamped mag-boots. Jump (the same key as Boost) hops. `race`: 0..1, a current he leans into. */
  function walkStep(dt: number, s: typeof input.state, inControl: boolean, moveX: number, race = 0): void {
    const w = diver.walkFrame(dt, inControl ? moveX : 0, inControl && s.boost, inControl && s.lamp, race, ashore && diver.y < diver.seaTop + 46);
    if (w.step) {
      sound.magStep(Math.min(1, Math.abs(diver.vx) / 95), race);
      if (race > 0.1) siltPuffs.puff(w.stepX, w.stepY, 0.45, -110 * race);
      else siltPuffs.puff(w.stepX, w.stepY, 0.3);
    }
    if (w.landed > 0) {
      sound.magLand(w.landed);
      siltPuffs.puff(diver.x, diver.y + MAG.foot, 0.35 + 0.65 * w.landed);
      if (w.landed > 0.5) shake = Math.max(shake, 0.3 * w.landed);
    }
    if (w.hopped) siltPuffs.puff(diver.x, diver.y + MAG.foot, 0.25);
  }
  /** P42: at the river mouth he finds his feet when the water gets shallow, and floats off again when it comes back. */
  let ashore = false;
  function wade(): void {
    const floor = groundY(diver.x);
    const deep = floor - diver.seaTop;
    if (ashore && !diver.clamped) ashore = false;
    if (ashore) {
      if (atRiver(diver.x) && deep < 74 && (diver.onFloor || diver.y < diver.seaTop + 30)) return;
      ashore = false;
      diver.setClamped(false);
    } else if (atRiver(diver.x) && deep < 60 && !diver.clamped && blackout === 0 && diver.y + MAG.foot > floor - 14) {
      ashore = true;
      diver.setClamped(true);
    }
  }
  /** The Boots action: clamp on, or let go. */
  function toggleBoots(): void {
    if (ashore) return;
    if (!hasGear(save, 'boots')) {
      if (time - noBootsAt > 6) {
        noBootsAt = time;
        hud.toast("Find the salvage crew’s boots on the plateau before the Race. Restore them in a Workshop.", 'warn');
      }
      return;
    }
    diver.setClamped(!diver.clamped);
    sound.magClamp(diver.clamped);
    if (diver.clamped && !save.tips.includes('magwalk')) {
      save.tips.push('magwalk');
      const k = (a: 'boots' | 'jump') => keyName(keysFor(a)[0]);
      hud.toast(`Mag-boots clamped on. Walk the seabed: currents can't push you. ${k('jump')} hops. Press ${k('boots')} again to let go and swim.`);
      persist();
    }
  }
  /** Is there something to stand on close below? (The Boots offer.) */
  const footing = () => [60, 110, 170].some((d) => isSolid(diver.x, diver.y + d));
  /** A current nobody can swim against: whatever he tried, he ends the frame no further east than he began it. */
  function holdBack(x0: number, y0: number): void {
    if (diver.x <= x0) return;
    diver.x = x0;
    if (isSolid(diver.x, diver.y)) diver.y = y0;
    diver.vx = Math.min(0, diver.vx);
  }

  /** Ease the view to a height, and return its width. */
  function easeView(dt: number, wantH: number, rate = 4): number {
    viewH += (wantH - viewH) * (1 - Math.exp(-rate * dt));
    zoom = cssH / viewH;
    return (lastViewW = cssW / zoom);
  }
  /** Where the camera looks for a swimmer: a little ahead of him. */
  function swimLook(dt: number): [number, number] {
    const lead = Math.max(-110, Math.min(110, diver.vx * 0.38 + diver.facing * 28));
    swimLead += (lead - swimLead) * (1 - Math.exp(-5 * dt));
    return [diver.x + swimLead, diver.y + diver.vy * 0.25 + 30];
  }
  /** And for something he rides (KS-1): further ahead, but never off a narrow screen. */
  const rideLook = (v: { x: number; y: number; vx: number; vy: number; face: number }): [number, number] =>
    [v.x + Math.max(-0.3 * lastViewW, Math.min(0.3 * lastViewW, v.vx * 0.45 + v.face * 130)), v.y + v.vy * 0.25 + 20];
  /** Ease the camera there, within the world, and shake it. `lift`: near the open surface, show more sky than rock. `sky`: how much sky it may show. */
  function followCamera(dt: number, look: [number, number], o: { rate?: number; free?: boolean; lift: boolean; sky: number; x0: number; x1: number; h: number }): void {
    const k = 1 - Math.exp(-(o.rate ?? 3.2) * dt);
    const viewW = cssW / zoom;
    camCX += (look[0] - camCX) * k;
    camCY += (look[1] - camCY) * k;
    if (!o.free) {
      if (o.lift && look[1] < 420) {
        const zoomOut = Math.max(0, (viewH - VIEW_H) / VIEW_H);
        const nearSurf = Math.max(0, 1 - Math.max(0, look[1]) / 420);
        camCY += (look[1] - zoomOut * nearSurf * 170 - camCY) * (1 - Math.exp(-3.2 * dt));
      }
      camCX = viewW >= o.x1 - o.x0 ? (o.x0 + o.x1) / 2 : Math.max(o.x0 + viewW / 2, Math.min(o.x1 - viewW / 2, camCX));
      camCY = Math.max(viewH / 2 - o.sky, Math.min(o.h - viewH / 2, camCY));
    }
    // A jolt when the sub hits rock, the boots land hard, or the suit crumples.
    shake = Math.max(0, shake - dt * 2.5);
    const jx = shake > 0 ? Math.sin(time * 61) * shake * 9 : 0;
    const jy = shake > 0 ? Math.cos(time * 53) * shake * 7 : 0;
    camX = camCX - viewW / 2 + jx;
    camY = camCY - viewH / 2 + jy;
  }
  /** Generous sky headroom near the surface, and more in a breach. */
  const skyRoom = (breaching: boolean) => (breaching ? Math.max(260, viewH * 0.54) : Math.max(165, viewH * 0.44));

  /** KD-1's propeller bends the water (light slot 2) and leaves a faint slipstream. */
  function droneWake(dt: number, L: Lighting): void {
    const dvx = dt > 0.001 ? (drone.x - prevDroneX) / dt : 0;
    const dvy = dt > 0.001 ? (drone.y - prevDroneY) / dt : 0;
    const dSpd = Math.hypot(dvx, dvy);
    prevDroneX = drone.x;
    prevDroneY = drone.y;
    droneWakeWait = Math.max(0, droneWakeWait - dt);
    if (dSpd > 38 && dSpd < 900 && !isWaterAir(drone.x, drone.y)) {
      L.setWaterLocal(drone.x - dvx * 0.16, drone.y - dvy * 0.16, Math.min(0.42, dSpd / 420), 64, 2);
      if (wake && droneWakeWait <= 0) {
        wake.emit(drone.x - (dvx / dSpd) * 18, drone.y - (dvy / dSpd) * 18, dvx / dSpd, dvy / dSpd, Math.min(0.55, dSpd / 280), 12);
        droneWakeWait = 0.16;
      }
    } else L.setWaterLocal(0, 0, 0, 1, 2);
  }

  if (save.oxygen <= 0) save.oxygen = maxOxygen(save);

  let cssW = window.innerWidth;
  let cssH = window.innerHeight;
  let displayDensity = window.devicePixelRatio;
  let zoom = 1;
  // Phase 14: a major reward lifts off Kestrel (or KS-1) on screen.
  reward.heroPos = () => {
    if (interior.active) return interior.heroPx;
    const at = save.sub?.aboard ? sub : diver;
    return { x: (at.x - camX) * zoom, y: (at.y - camY) * zoom };
  };
  let builtDetail = preset.detail;

  /** Size the post stack's pictures and pick half-float or the 8-bit fallback (from the preset and the Settings toggles). */
  function applyPost(res = pixelRatioFor(preset, cssW, cssH)): void {
    const edges = fx.edges ?? preset.hdrMsaa;
    post.resize(cssW, cssH, res, preset.hdr && fx.hdr, preset.bloomLevels, fx.bloom && preset.bloom > 0, preset.bloomScale, edges);
    interior.resize(cssW, cssH, res, fidelity && edges);
    oceanCapture?.setHighQuality(fidelity && preset.id === 'ultra');
    surroundCapture?.setHighQuality(fidelity && preset.id === 'ultra');
    // G2: the interiors' lighting follows the same settings (the helmet lamp and the nearest room lamps cast shadows).
    interior.look = {
      shadowLights: fx.shadows && preset.lightShadows ? preset.lightShadows + 1 : 0,
      shadowSteps: Math.min(32, Math.round(preset.shadowSteps * 1.3)),
      relief: fx.relief ? preset.relief : 0,
      fidelity,
    };
  }

  function rebuild(): void {
    cssW = window.innerWidth;
    cssH = window.innerHeight;
    displayDensity = window.devicePixelRatio;
    const res = pixelRatioFor(preset, cssW, cssH);
    renderer.resize(cssW, cssH, res);
    app.ticker.maxFPS = preset.maxFps;
    zoom = cssH / VIEW_H;
    litRT.resize(cssW, cssH, res);
    applyPost(res);
    glowRT.resize(cssW, cssH, res * preset.glowResolution);
    blur.quality = preset.glowQuality;
    blur.resolution = res * preset.glowResolution;
    blur.strength = 9 * zoom;
    backdrop.build(preset.parallaxLayers);
    snow.build(renderer, preset.particleDensity, cssW, cssH, fx.litSnow ? preset.bokeh : 0);
    if (builtDetail !== preset.detail) {
      if (terrain3d) scenery.view.removeChild(terrain3d.view);
      if (stelly.view.parent === scenery.midCreatures) scenery.midCreatures.removeChild(stelly.view);
      destroyTree(scenery.view);
      scenery = new Scenery(renderer, preset.detail, shallowsArt?.reef, shallowsSeabed ?? undefined, shallowsKelp ?? undefined, forestOutcrop, worldArt, livingCreatures, livingBases);
      biomeGrounds.syncLoaded();
      if (terrain3d) scenery.useTerrain3d(terrain3d.view);
      builtDetail = preset.detail;
      populate();
    }
    ui.refresh();
  }

  // ---- Milestone 12: adaptive resolution ----
  // Every 2 s of play, compare the average frame time with the preset's budget.
  // Too slow: step the render scale down by 0.1. Comfortably at the cap for 8 s
  // (and 30 s after the last step down): step it back up. Only the render
  // targets are resized, not the scene.
  const adapt = { ms: 0, n: 0, good: 0, sinceDown: 99, slow: 0 };
  /** A computer still struggling at the lowest resolution hears about Low, once. */
  function suggestLow(slow: boolean): void {
    if (lowProfile || touchProfile || menus.paused) return;
    adapt.slow = slow ? adapt.slow + 1 : 0;
    if (adapt.slow < 4) return;
    adapt.slow = -Infinity;
    const KEY = 'fathomlight.lowTip';
    try {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, '1');
    } catch {
      return;
    }
    hud.toast('Running slowly? Settings has a Low graphics option for older computers.', 'big');
  }
  function resizeTargets(): void {
    const res = pixelRatioFor(preset, cssW, cssH);
    if (fidelity && res === renderer.resolution) return;
    renderer.resize(cssW, cssH, res);
    litRT.resize(cssW, cssH, res);
    applyPost(res);
    glowRT.resize(cssW, cssH, res * preset.glowResolution);
    blur.resolution = res * preset.glowResolution;
  }
  function adaptFrame(deltaMS: number): void {
    // A window can change monitors without changing its CSS dimensions.
    if (fidelity && displayDensity !== window.devicePixelRatio) {
      displayDensity = window.devicePixelRatio;
      resizeTargets();
    }
    if (!fx.adaptive || document.hidden || bench.active) {
      if (!fx.adaptive && renderScale.v !== 1) {
        renderScale.v = 1;
        resizeTargets();
      }
      return;
    }
    if (deltaMS > 250) return; // a hitch (tab switch, a long load), not a slow scene
    adapt.ms += deltaMS;
    adapt.n++;
    if (adapt.ms < 2000) return;
    const avg = adapt.ms / adapt.n;
    adapt.ms = 0;
    adapt.n = 0;
    adapt.sinceDown += 2;
    // Preserve native detail at a healthy 60 Hz even if the Ultra cap allows 120 fps.
    const budget = 1000 / (fidelity ? Math.min(60, preset.maxFps) : preset.maxFps);
    suggestLow(avg > 34 && renderScale.v <= RENDER_SCALE_MIN + 0.001);
    if (avg > budget * 1.18 && renderScale.v > RENDER_SCALE_MIN + 0.001) {
      renderScale.v = Math.max(RENDER_SCALE_MIN, Math.round((renderScale.v - 0.1) * 10) / 10);
      adapt.good = 0;
      adapt.sinceDown = 0;
      resizeTargets();
    } else if (avg <= budget * 1.04 && renderScale.v < 1) {
      adapt.good += 2;
      if (adapt.good >= 8 && adapt.sinceDown >= 30) {
        renderScale.v = Math.min(1, Math.round((renderScale.v + 0.1) * 10) / 10);
        adapt.good = 0;
        resizeTargets();
      }
    } else adapt.good = 0;
  }

  let fx: FxToggles = loadFx();
  renderBoost.v = fx.supersample ? preset.supersample : 1;
  const ui = initSettingsUI({
    getChoice: () => choice,
    getPreset: () => preset,
    getPixelSize: () => [app.canvas.width, app.canvas.height],
    getRendererName: () => (renderer.type === 1 ? 'WebGL' : 'WebGPU'),
    getSavedAt: () => save.savedAt,
    resetProgress: () => startOver(),
    buildId: __BUILD_ID__,
    onGear: () => menus.openPause(),
    getFx: () => fx,
    fxOn: (key) => (key === 'edges' ? (fx.edges ?? preset.hdrMsaa) : !!fx[key]),
    setFx: (key, on) => {
      fx = { ...fx, [key]: on };
      saveFx(fx);
      if (key === 'perf') perfOverlay.show(on);
      else if (key === 'supersample') {
        renderBoost.v = on ? preset.supersample : 1;
        rebuild();
      } else if (key === 'litSnow') snow.build(renderer, preset.particleDensity, cssW, cssH, on ? preset.bokeh : 0);
      else if (key === 'hdr' || key === 'bloom' || key === 'edges' || key === 'shadows' || key === 'relief') applyPost();
    },
    fxNote: () => (post.supportsHalfFloat ? (post.halfFloat ? 'HDR picture: half-float' : 'HDR picture: off (8-bit)') : 'This device cannot render to half-float, so the picture is 8-bit: tone mapping is off (nothing to roll off) and bloom starts lower.'),
    setChoice: (c) => {
      choice = c;
      saveChoice(c);
      // Low loads smaller art, so moving to or from it starts the game again.
      if ((resolveChoice(c).id === 'low') !== lowProfile) {
        persist();
        location.reload();
        return;
      }
      preset = resolveChoice(c);
      renderBoost.v = fx.supersample ? preset.supersample : 1;
      rebuild();
    },
  });

  // Settings: text size (Nov 30, 2026). The whole interface scales (CSS zoom on its containers, by
  // --ui-zoom), so layouts keep their shape. Saved on this device.
  {
    const KEY = 'fathomlight.textsize';
    const apply = (v: string) => {
      document.documentElement.style.setProperty('--ui-zoom', v);
      for (const b of document.querySelectorAll<HTMLButtonElement>('[data-textsize]')) b.setAttribute('aria-checked', String(b.dataset.textsize === v));
    };
    let v = '1';
    try {
      v = localStorage.getItem(KEY) ?? '1';
    } catch {
      /* private mode: Normal */
    }
    apply(['1', '1.15', '1.3'].includes(v) ? v : '1');
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-textsize]'))
      b.addEventListener('click', () => {
        apply(b.dataset.textsize!);
        try {
          localStorage.setItem(KEY, b.dataset.textsize!);
        } catch {
          /* not saved */
        }
      });
  }

  // Settings: one tap turns every graphics effect back to its default (they're saved per device,
  // so a switch turned off while comparing stays off). The game is saved, then reloads.
  document.getElementById('fx-reset')?.addEventListener('click', () => {
    persist();
    localStorage.removeItem('fathomlight.fx');
    location.reload();
  });

  // ---- Milestone 12: the title screen, the pause menu and moving a save ----
  const intro = new IntroCutscene();
  let introHoldingWorld = false;
  let triggerIntro: (isNewGame: boolean) => void = () => {};
  let bottleLink: (text: string) => string = () => '';
  /** New game: bottles still floating go along, by way of the address the page reloads into. */
  const startOver = () => {
    if (save.bottles?.waiting.length) history.replaceState(history.state, '', location.pathname + location.search + bottleHash(save.bottles.waiting));
    clearSave();
    resetting = true;
    location.reload();
  };
  const menus = new Menus({
    getSave: () => save,
    hadSave: loaded.loaded,
    unreadable: !!loaded.unreadable,
    persist: () => persist(),
    resetProgress: () => startOver(),
    bottleLink: (text) => bottleLink(text),
    openSettings: (closed) => {
      ui.open(closed);
      soundUI.refresh();
    },
    openLog: () => document.getElementById('log-btn')!.click(),
    buildId: __BUILD_ID__,
    onPause: (p) => audio.setPaused(p),
    onBegin: () => {
      // Ask the browser not to clear a real save when it tidies up.
      if (save.playSeconds > RECENT_SECONDS) navigator.storage?.persist?.().catch(() => undefined);
      if (!BENCH && !save.tips.includes('intro') && save.playSeconds < 5) triggerIntro(true);
    },
    replayIntro: () => triggerIntro(false),
    // A new game has the bathtub to watch while the sea loads.
    loading: () => (save.tips.includes('intro') || save.playSeconds >= 5 ? nearArtProgress() : 1),
    beforeReload: () => {
      resetting = true;
    },
    panelOpen: () =>
      intro.active || build.active || care.active || sanctuary.active || dockUI.active || station.active || garden.active || hatchPanel.active || contact.active || ending.active || zoneMap.open || hud.reading || rates.open || fieldKit.open || exchangePanel.open || petrelPanel.open || resonatorBar.open || !settingsPanel.hidden || !logPanel.hidden,
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !logPanel.hidden) document.getElementById('log-btn')!.click();
  });
  if (!urlq.has('notitle') && !urlq.has('at') && !urlq.has('bench')) menus.showTitle();
  else document.body.classList.remove('title-up');
  document.getElementById('boot-screen')?.remove();
  let pausedFrames = 0;

  let resetting = false;
  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(rebuild, 120);
    pausedFrames = -30;
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  rebuild();

  // Camera: follows the diver smoothly, looking a little ahead of where they swim.
  /** The benchmark's own zoom, on top of the player's (never saved). */
  let benchZoom = 1;
  let camCX = diver.x + 120;
  let camCY = diver.y + 40;
  let time = 0;

  triggerIntro = (isNewGame: boolean) => {
    introHoldingWorld = true;
    intro.play({
      onPlunge: () => {
        introHoldingWorld = false;
        if (isNewGame) {
          if (!save.tips.includes('intro')) save.tips.push('intro');
          diver.x = START.x;
          diver.y = 4;
          diver.vx = 0;
          diver.vy = 140;
          camCX = START.x + 60;
          camCY = 75;
          surfaceFx.splash(START.x, 1.25, time, 0, true);
          bubbles.puff(START.x, 22, 0, -25, 28);
          persist();
        }
      },
      onFinish: () => {
        introHoldingWorld = false;
      },
    });
  };
  // A friend's link ("#egg=..."): its bottle floats in, and the address is tidied so a reload doesn't ask again.
  let bottleNews = '';
  const takeBottles = (text: string): string => {
    let said = '';
    for (const code of bottleCodes(text)) said = arrivalText(bottleArrives(save, code));
    if (said) persist();
    return said;
  };
  const readBottleLink = () => {
    const said = takeBottles(location.hash);
    if (!said) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    bottleNews = said;
  };
  bottleLink = (text) => takeBottles(text) || 'That is not a bottle link. Copy the whole link from your friend’s message.';
  readBottleLink();
  window.addEventListener('hashchange', readBottleLink);
  function uncork(): void {
    const egg = openBottle(save);
    if (!egg) return;
    const t = traitsOf(egg);
    grant(major('egg', 'From a friend', `${COLOURS[egg.species][t.colour]} ${SPECIES[egg.species].name.toLowerCase()} egg`, egg.tank >= 0 ? 'It is safe in your tank, and will hatch there.' : 'Kestrel keeps it safe. It goes in your first tank.', 'kestrel'));
    if (egg.tank >= 0) {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
    }
    persist();
  }
  const siteLastSeen: Partial<Record<CreatureSite, number>> = {};
  function investigateCreatureSite(species: CreatureSite): string {
    const seen = `site:${species}:seen`;
    const revisited = `site:${species}:return`;
    if (!save.tips.includes(seen)) {
      save.tips.push(seen);
      persist();
    } else if (time - (siteLastSeen[species] ?? 0) > 20 && !save.tips.includes(revisited)) {
      save.tips.push(revisited);
      persist();
    }
    siteLastSeen[species] = time;
    return creatureSiteHint(save, species);
  }

  // ---- KD-1's delivery run (Colin, after milestone 12) ----
  /** Items in KD-1's cargo cradle. */
  function cargoCount(): number {
    return MATERIALS_LIST.reduce((n, k) => n + (save.droneCargo?.[k] ?? 0), 0);
  }
  /** A point just above the powered storage pod nearest a spot, or null if there is none. */
  function haulPod(x: number, y: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const p of layout.pieces) {
      if (!isStoreKind(p.kind) || !isDone(p) || !layout.powered.has(p.id)) continue;
      const r = pieceRect(p);
      const q = { x: r.x + r.w / 2, y: r.y - 34 };
      const d = Math.hypot(q.x - x, q.y - y);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }
  /** H (d-pad down, or the Send button): KD-1 takes the dive bag's materials to base storage. */
  function sendHaul(): void {
    if (!save.kit.carrier) return;
    if (save.drone !== 'active') {
      hud.toast('KD-1 has to be repaired before it can carry anything (it lies in the survey sled wreck).', 'warn');
      return;
    }
    const can = drone.canHaul();
    if (can === 'away') {
      hud.toast(`KD-1 is already on a delivery: back in about ${Math.ceil(drone.haulEta())} s.`, 'warn');
      return;
    }
    if (can === 'busy') {
      hud.toast('KD-1 is welding a frame. Send it once the frame is finished.', 'warn');
      return;
    }
    if (can !== 'ok') return;
    const bagged = MATERIALS_LIST.reduce((t, k) => t + save.bag[k], 0);
    if (!bagged && !cargoCount()) {
      hud.toast('Your dive bag is empty: nothing for KD-1 to carry.', 'warn');
      return;
    }
    const pod = haulPod(drone.x, drone.y);
    if (!pod) {
      hud.toast('KD-1 needs a finished, powered storage pod at the base to deliver to.', 'warn');
      return;
    }
    const eta = drone.startHaul(pod);
    if (eta === null) {
      hud.toast("KD-1 can't find a way through the water back to the base from here.", 'warn');
      return;
    }
    // Into the cradle: everything in the bag (creatures in the jar stay with you).
    const cargo = (save.droneCargo ??= {});
    for (const k of MATERIALS_LIST) {
      if (!save.bag[k]) continue;
      cargo[k] = (cargo[k] ?? 0) + save.bag[k];
      save.bag[k] = 0;
    }
    const n = cargoCount();
    if (build.active) build.close();
    hud.refreshInventory();
    sound.find('bag');
    hud.toast(`KD-1 takes ${n} item${n === 1 ? '' : 's'} to base storage: back in about ${Math.ceil(eta)} s. No building until it's home.`, 'done');
    if (!save.tips.includes('haul')) {
      save.tips.push('haul');
      setTimeout(() => hud.toast('KD-1 flies the long way round, through open water: the further from the base you are, the longer the trip.', 'big'), 3200);
    }
    persist();
  }
  /** KD-1 is over the storage pod: unload what fits. */
  function haulDrop(): void {
    const cargo = save.droneCargo ?? {};
    let moved = 0;
    for (const k of MATERIALS_LIST) {
      const n = Math.min(storageRoom(k), cargo[k] ?? 0);
      if (!n) continue;
      cargo[k] = (cargo[k] ?? 0) - n;
      if (!cargo[k]) delete cargo[k];
      save.stored[k] += n;
      moved += n;
    }
    const left = cargoCount();
    if (moved) hud.toast(`KD-1 stored ${moved} item${moved === 1 ? '' : 's'} in the base${left ? `; storage is full, so it keeps ${left}` : ''}. Heading back.`, 'news');
    else if (left) hud.toast(`Base storage is full: KD-1 keeps ${left} item${left === 1 ? '' : 's'} in its cradle. Build another storage pod.`, 'warn');
    hud.refreshInventory();
    persist();
  }
  function haulHome(): void {
    const left = cargoCount();
    hud.toast(left ? `KD-1 is back, still holding ${left} item${left === 1 ? '' : 's'} (storage was full). You can build again.` : 'KD-1 is back. You can build again.', 'news');
  }
  const haulBtn = document.getElementById('btn-haul') as HTMLButtonElement;
  // Benchmark runs only: a handle for headless checks of the delivery run.
  if (BENCH) (window as unknown as { __haul: unknown }).__haul = { drone, save, send: sendHaul, cargo: cargoCount };

  /**
   * P28a: learn every blueprint whose finds and scans are all in hand, with one moment for however many that is.
   * `quiet` leaves out the toast, for a find that has its own words.
   */
  function learnNow(quiet = false): BlueprintId[] {
    const got = learnBlueprints(save);
    if (!got.length) return got;
    drone.cheer();
    const names = got.map((id) => RESEARCH[id].name.replace(/ blueprint$/i, ''));
    const where = (id: BlueprintId) => (PIECE_BLUEPRINTS[id] ? 'A new build card is ready in build mode.' : (OTHER_BLUEPRINTS[id] ?? 'Ready to build in a Workshop.'));
    if (got.length === 1) grant(researchReward(names[0], where(got[0])));
    else grant(researchReward(`${got.length} new blueprints`, names.join(' · ')));
    if (!quiet) {
      if (got.length === 1) hud.note(`Kestrel has worked out the ${names[0]}. ${where(got[0])}`);
      else hud.note(`${got.length} blueprints learned: ${names.join(', ')}. New build cards are in build mode; gear plans go to a Workshop.`);
    }
    if (got.some((id) => !PIECE_BLUEPRINTS[id] && !OTHER_BLUEPRINTS[id]) && !layout.pieces.some((p) => p.kind === 'workshop'))
      setTimeout(() => hud.toast('A Workshop builds gear. First it needs hull plating: a Storage pod, with a Plate press near it.', 'big'), 2600);
    persist();
    return got;
  }
  /** Take a data find: it teaches its blueprint on the spot, or waits for the scan that completes it. */
  function takeFind(f: FindId): void {
    if (!save.finds.includes(f)) save.finds.push(f);
    if (learnNow(true).length) return;
    drone.cheer();
    grant(notable('data', 'Data found', FINDS[f].name, 'One more clue will make sense of it.'));
  }

  /**
   * The base's own clock: the build drone, Labs and Workshops, salvage cranes,
   * the factory lines and creature care. Runs outside, and inside the base on
   * foot (Colin: the base keeps working while you're in it).
   */
  function simBase(dt: number, at: { x: number; y: number; face: number; speed: number; repairing: boolean; aboard: boolean }): void {
    away = !inside && !atKestrel(at.x, at.y) ? diving(save, dt) : undefined;
    // ---- The build drone ----
    // KS-1's dock takes the next section's parts out of storage as soon as they are all there; KD-1 welds it on.
    if (stockKs1(save, layout)) {
      hud.refreshInventory();
      persist();
    }
    const subFrame = save.sub?.works?.paid && save.sub.docked ? save.sub : null;
    const subJob = subFrame
      ? {
          rect: { x: sub.x - 130, y: sub.y - 80, w: 260, h: 130 },
          get progress() {
            return subFrame.progress ?? 0;
          },
          set progress(v: number) {
            subFrame.progress = v;
          },
          buildTime: SECTION_SECONDS,
        }
      : null;
    drone.cradle = !!save.kit.carrier;
    drone.loaded = cargoCount() > 0;
    for (const ev of drone.update(dt, time, {
      diverX: at.x,
      diverY: at.y,
      diverFace: at.face,
      diverSpeed: at.speed,
      repairing: at.repairing,
      layout,
      rate: droneWeldRate(save),
      extra: subJob,
      gap: at.aboard ? { x: 165, y: 86 } : undefined,
    })) {
      if (ev.type === 'haulDrop') {
        haulDrop();
        continue;
      }
      if (ev.type === 'haulHome') {
        haulHome();
        continue;
      }
      if (ev.type === 'subDone' && save.sub) {
        const fit = fitSection(save);
        if (!fit) continue;
        const { stage, parts, finished } = fit;
        if (!finished) hud.toast(`KS-1: ${parts} of ${stage.parts} ${stage.part} welded on`);
        else {
          drone.cheer();
          const n = KS1_STAGES.indexOf(stage) + 1;
          if (n === KS1_SAILS) {
            grant(major('module', 'New vessel', 'Submersible', 'Board her and take the reef further.', 'kestrel'));
            hud.toast(
              `KS-1 sails! Swim up to her and ${input.state.lastDevice === 'touch' ? 'tap Board' : `press ${keyLabel('board')}`}. She carries her own air and is safe to ${CRUSH.sub} m. Fit modules from the Dock panel.`,
              'big',
            );
          } else {
            grant(major('module', `KS-1 · stage ${n} of ${KS1_STAGES.length}`, stage.name, stage.reward, 'kestrel'));
            hud.note(
              stage.id === 'hull'
                ? "KS-1's hull is whole. Next, her windows: set a press to lens glass, from quartz and brass."
                : `KS-1's deep shell is on. She is safe to ${CRUSH.plated} m now.`,
            );
          }
        }
        persist();
        continue;
      }
      if (ev.type === 'repaired') {
        for (const k of MATERIALS_LIST) {
          let need = DRONE_REPAIR_COST[k] ?? 0;
          const fromBag = Math.min(need, save.bag[k]);
          save.bag[k] -= fromBag;
          need -= fromBag;
          save.stored[k] -= need;
        }
        save.drone = 'active';
        hud.refreshInventory();
        grant(major('drone', 'New companion', 'Build drone', 'It follows you and welds whatever you build.', 'kestrel'));
        hud.note('Build drone KD-1 repaired! It follows you now, and welds whatever you build at the Kestrel site.');
        persist();
      } else if (ev.type === 'finished') {
        layout.set(layout.pieces);
        baseView.sync(layout);
        const p = ev.piece;
        const links = autoLink(save, layout.pieces);
        if (links.length) linesView.sync(save, layout);
        const linked = linkNote(links, layout.pieces, p.id);
        const pr = pieceRect(p);
        sound.weldDone(pr.x + pr.w / 2, pr.y + pr.h / 2);
        const powered = layout.powered.has(p.id);
        const net = layout.netFor(p.id);
        if (layout.pieces.filter((q) => q.kind === p.kind && isDone(q)).length === 1)
          grant(notable('piece', 'New base piece', PIECES[p.kind].name, POWER_MAKE[p.kind] || powered ? '' : 'Join it to power to bring it to life.'));
        if (net && net.rate < 1 && !save.tips.includes('powershort')) {
          save.tips.push('powershort');
          hud.toast(`The base is short of power: machines run at ${Math.round(net.rate * 100)}% speed. Build, or a slow room inside, offers more.`, 'warn');
        }
        hud.toast(
          `Finished: ${PIECES[p.kind].name}${!POWER_MAKE[p.kind] && !powered ? ' (no power yet: join it to a current turbine)' : ''}${linked ? `. ${linked}.` : ''}`,
          'news',
        );
        // Pacing (Nov 27, 2026): breeding takes a while (a lay every 18 minutes, then hatching and growing), and the
        // Signal array later wants patterns bred at the base, so say so as soon as the Creature room is up.
        if (p.kind === 'hatch' && !save.tips.includes('breedearly')) {
          save.tips.push('breedearly');
          setTimeout(
            () =>
              hud.toast(
                'Tap a happy adult in the tank and choose Mate. Different glow patterns shorten the wait from 18 to 12 minutes.',
                'big',
              ),
            2600,
          );
        }
        if (build.active) build.refresh();
        persist();
      }
    }
    if (build.active && (drone.welding || build.selected || build.selectedLine !== null) && Math.floor(time * 2) !== Math.floor((time - dt) * 2)) build.refresh();

    hud.setJar(jarText());

    // ---- Goals and achievements (Nov 30, 2026): announce each once, a few times a second at most ----
    if (Math.floor(time / 3) !== Math.floor((time - dt) / 3) && !intro.active) {
      for (const g of checkAchievements(save))
        hud.toast(`Goal reached: ${g.name}. ${g.line}`, 'news', { group: 'goal', item: g.name, summary: (it) => `Goals reached: ${it.join(', ')}` });
      // Gear a trusted creature has taught Kestrel. An older save can earn several at once: those share one card.
      const taught = earnTrustGear(save);
      if (taught.length) {
        if (taught.length === 1 && taught[0].recipe) grant(researchReward(GEAR[taught[0].gear].name, 'Ready to build in a Workshop.', 'Taught by a friend'));
        else if (taught.length === 1) grant(gearReward(taught[0].gear));
        else grant(major('creature', 'Taught by friends', `${taught.length} new lessons`, taught.map((t) => GEAR[t.gear].name).join(' · '), 'life'));
        for (const t of taught) {
          // One lesson is a story; several at once share the card.
          if (taught.length > 1) hud.note(t.text);
          else hud.toast(t.text, 'big');
        }
        persist();
      }
    }

    // ---- Blueprints from scans, and Workshops (milestone 7) ----
    learnNow();
    for (const ev of tickStations(save, layout, dt)) {
      if (ev.type === 'queued-build') {
        hud.refreshInventory?.();
        continue;
      }
      drone.cheer();
      const g = GEAR[ev.id];
      // Phase 21: tank kits are built again and again, so a smaller card.
      if (ev.id === 'tankkit' || ev.id === 'displaykit') grant(notable('tank', 'Kit built', g.name, 'Fit it at a tank.', 'life'));
      else grant(gearReward(ev.id));
      const next = ev.id === 'resonator' ? 'Look for a door at the far end of the trench floor.' : ev.id === 'rivet' ? 'It can also force the welded door in the Corvina’s hold.' : '';
      hud.note(`${g.name} built. ${g.job}${next ? ` ${next}` : ''}`);
      persist();
    }

    // ---- Milestone 10: the Signal array decodes pattern spools ----
    for (const ev of tickSignals(save, layout, dt)) {
      if (ev.type === 'stuck') {
        // Said once for each spool: nothing else shows that the array has stopped, or why.
        if (save.tips.includes(`stuck:${ev.id}`)) continue;
        save.tips.push(`stuck:${ev.id}`);
        hud.toast(`The Signal array needs ${ev.need} different glow patterns among your grown creatures. You have ${ev.have}.`, 'big');
        persist();
        continue;
      }
      drone.cheer();
      const n = FRAGMENTS.findIndex((f) => f.id === ev.id) + 1;
      const learned = SONGS.find((sg) => sg.fragment === ev.id);
      grant(major('fragment', 'Signal decoded', `${save.signals.decoded.length} of ${FRAGMENTS.length} read`, learned ? `Learned ${learned.name} for the Alien resonator.` : 'The Choir’s song comes a little clearer.', 'choir'));
      hud.note(
        learned
          ? `The Signal array decoded fragment ${n} — and revealed the ${learned.name} for the Alien resonator!`
          : `The Signal array decoded fragment ${n}! Read it at the array's console, or in the scanner log.`,
      );
      persist();
    }

    // KS-1's shell, tuned to all four patterns, sings: the resonator comes with it (Dec 22, 2026), with no separate build.
    if (ringReady(save)) {
      save.gear.push('resonator');
      grant(gearReward('resonator'));
      hud.toast("KS-1's deep shell rings with the four patterns. The last fragment said: down and east, past the trench floor.", 'big');
      persist();
    }

    // ---- Pacing (Nov 27, 2026): plating is the slow part with one press; say once that a second one helps ----
    // (Kits built again and again never count as owned, so they don't count as something being saved for.)
    const REPEAT_KITS: GearId[] = ['relay', 'tankkit', 'displaykit'];
    if (!save.tips.includes('press2') && Math.floor(time) % 3 === 0) {
      const presses = layout.pieces.filter((p) => p.kind === 'press' && isDone(p)).length;
      const plate = save.stored.plate + save.bag.plate;
      const wantsSub = ks1Status(save).lack.some(([k]) => k === 'plate');
      const wantsGear = (Object.keys(GEAR) as GearId[]).some(
        (id) => !REPEAT_KITS.includes(id) && save.blueprints.includes(GEAR[id].blueprint) && !hasGear(save, id) && (GEAR[id].cost.plate ?? 0) > plate,
      );
      // P11: not while the first gear is still being worked towards: the next-step line has that.
      if (presses === 1 && (wantsSub || (wantsGear && save.gear.length > 0)) && layout.powered.size > 0) {
        save.tips.push('press2');
        hud.toast('Hull plating is the slow part now. A second plate press, fed from storage like the first, would make it twice as fast.', 'big');
      }
    }

    // ---- Beyond Earth: the Petrel works makes the ship's deliveries from base storage ----
    for (const ev of tickPetrel(save, layout, dt)) {
      petrelView.shipment = { delivery: ev.delivery, start: save.playSeconds, works: ev.works };
      if (inside === 'base') {
        const delta = baseHooks?.machineOffset(ev.works, interior.walker.x, interior.walker.y);
        if (delta) sound.factoryCue('dispatch', 'plate', delta.x, delta.y);
      }
      drone.cheer();
      petrelView.refresh(save);
      if (away) away.stage = ev.index;
      const whole = ev.index + 1 === PETREL_DELIVERIES.length;
      grant(major('ship', `Petrel · ${stageOf(ev.delivery).name}`, ev.delivery.name, ev.delivery.reward, whole ? 'choir' : 'kestrel'));
      hud.note(
        whole
          ? 'The Petrel is whole. Swim up and look at her on the platform: she waits for her launch.'
          : `${ev.delivery.name} fitted to the Petrel! ${ev.delivery.reward}`,
      );
      persist();
    }
    // Live Petrel build-progress HUD bar (shown while swimming and walking in the base).
    {
      const hasAnyWorks = layout.pieces.some((p) => p.kind === 'works');
      // Before the Petrel, the same bar follows KS-1's build, at home only: out on a dive it would be noise.
      const ks1 = !save.sanctum?.contact && save.sub && (inside === 'base' || atKestrel(at.x, at.y)) ? ks1Status(save, layout.powered.has(save.sub.dock)) : null;
      const showPetrelHud = !!save.sanctum?.contact && hasAnyWorks && !save.ending;
      if (ks1?.stage && ks1.state !== 'locked') {
        const parts = save.sub!.works?.parts ?? 0;
        const stalled = ks1.state !== 'weld';
        hud.setPetrel({
          done: ks1Done(save),
          total: KS1_STAGES.length,
          stageFrac: (parts + (save.sub!.works?.paid ? (save.sub!.progress ?? 0) : 0)) / ks1.stage.parts,
          title: `KS-1 · Stage ${ks1Done(save) + 1}/${KS1_STAGES.length}`,
          count: `${parts}/${ks1.stage.parts} ${ks1.stage.part}`,
          // Out fetching with her, what she lacks still matters more than where she is.
          note: ks1.state === 'short' || (ks1.state === 'away' && !save.sub!.docked && ks1Rest(save).length) ? `Needs ${lackText(ks1Rest(save))}` : stalled ? ks1.why : ks1.stage.name,
          mode: stalled ? 'stalled' : 'running',
        });
      } else if (!showPetrelHud) {
        hud.setPetrel(null);
      } else {
        const st = petrelStatus(save, layout);
        const done = petrelDone(save);
        const total = PETREL_DELIVERIES.length;
        if (!st.delivery) {
          hud.setPetrel({
            done: total,
            total,
            stageFrac: 1,
            title: 'Petrel · Ready',
            count: `${total}/${total} fitted`,
            note: 'Ready to launch on the surface platform.',
            mode: 'ready',
          });
        } else {
          const recipe = Object.entries(st.delivery.recipe) as [MaterialId, number][];
          let note = st.why;
          let mode: 'running' | 'stalled' = 'running';
          if (st.state === 'short') {
            mode = 'stalled';
            const missing = recipe
              .filter(([k, n]) => worksValue(save, k) < n)
              .map(([k, n]) => {
                const left = n - worksValue(save, k);
                return `${left} ${k === 'plate' ? 'plating' : (left === 1 ? MATERIALS[k].name : MATERIALS[k].plural).toLowerCase()}`;
              });
            const lack = recipe.filter(([k, n]) => worksValue(save, k) < n).map(([k]) => k);
            const how = lack.map((k) => partHow(k)).find(Boolean);
            // Only what the press makes can be pressed: brass and ore are gathered.
            const racked = lack.some((k) => layout.pieces.some((p) => p.kind === 'press' && heldIn(save.machines[String(p.id)], k) > 0));
            const next = racked ? 'some is on the press rack' : lack.every((k) => partHow(k)) ? 'press more' : how ? 'press and dive for more' : 'dive for more';
            const bagHelps = recipe.every(([k, n]) => worksValue(save, k) + (save.bag[k] ?? 0) >= n);
            note = !missing.length ? st.why : `⚠ Stalled: need ${missing.join(', ')} — ${bagHelps ? 'deliver at Works' : next}`;
            if (missing.length && prevPetrelState === 'running') {
              hud.toast(`Petrel stalled: need ${missing.join(', ')} in base storage. ${how || 'Dive for more, or let your creatures make it.'}`, 'warn');
            }
          } else if (st.state === 'needs-key' || st.state === 'no-works') {
            mode = 'stalled';
            note = `⚠ ${st.why}`;
          }
          hud.setPetrel({
            done,
            total,
            stageFrac: save.petrel?.progress ?? 0,
            title: `Petrel · ${st.delivery.name}`,
            count: `${done}/${total} fitted`,
            note,
            mode,
          });
        }
        prevPetrelState = st.state;
      }
    }

    // ---- Salvage cranes (milestone 8 part 2): one piece a minute per crane, into storage ----
    {
      // Milestone 12: a crane on a network short of power works slower.
      const cranes = layout.pieces.filter((p) => p.kind === 'crane' && isDone(p) && layout.powered.has(p.id)).reduce((n, p) => n + layout.powerRate(p.id), 0);
      if (cranes && save.craneQueue > 0) {
        save.craneProgress = Math.min(1, save.craneProgress + (dt * cranes) / 60);
        // It waits, holding the piece, until storage has room for everything it makes.
        const roomFor = storageRoom('scrap') >= 4 && storageRoom('brass') >= 2 && storageRoom('plate') >= 1;
        if (save.craneProgress >= 1 && !roomFor && !save.tips.includes('cranefull')) {
          save.tips.push('cranefull');
          hud.toast('The salvage crane is waiting: storage needs room for 4 scrap, 2 brass and 1 plating.', 'warn');
        }
        if (save.craneProgress >= 1 && roomFor) {
          save.craneProgress = 0;
          save.craneQueue--;
          const out: [keyof typeof save.stored, number][] = [
            ['scrap', 4],
            ['brass', 2],
            ['plate', 1],
          ];
          let lost = 0;
          for (const [k, n] of out) {
            const into = Math.min(n, storageRoom(k));
            save.stored[k] += into;
            lost += n - into;
          }
          void lost;
          hud.toast('The salvage crane broke down a piece: +4 scrap, +2 brass, +1 hull plating', 'news');
          hud.refreshInventory();
          persist();
        }
      } else if (!save.craneQueue) save.craneProgress = 0;
    }
    // The salvage hanging from the sub's claw.
    {
      const sv = save.sub?.salvage ? SALVAGE.findIndex((x) => x.id === save.sub!.salvage) : -1;
      scenery.setCarried(sv >= 0 && save.sub ? sub.clawPoint() : null, sv);
    }

    // Run the factory and care together so a full tank tray can dispatch fresh output.
    const careEvents = tickBaseProduction(dt);

    // ---- Phase 20: the book notices creatures kept from the wild (and anything else new) ----
    bookClock += dt;
    if (bookClock > 1) {
      bookClock = 0;
      const keepsakes = earnKeepsakes(save);
      if (keepsakes.length) {
        grant({ tier: 'automation', line: keepsakeLine(keepsakes) });
        keepsakeRedraw = true;
        persist();
      }
      const fresh = sweepBook(save);
      for (const c of fresh) hud.toast(`New in your book: ${kindName(c.species, c.traits?.colour, c.traits?.pattern, c.traits?.radiant)}.`, 'news');
      if (fresh.length) {
        claimRewards();
        persist();
      }
    }
    // ---- Creature care: needs run on play time ----
    // One quiet line for everyone who dozed off this tick, and not again for ten minutes of play.
    const dozed = careEvents.filter((ev) => ev.type === 'sleepy');
    if (dozed.length && save.playSeconds - sleepyToldAt >= 600) {
      sleepyToldAt = save.playSeconds;
      const { c, why } = dozed[0];
      const name = creatureName(c);
      const who = `${name} the ${SPECIES[c.species].name.toLowerCase()}`;
      const need = { fed: 'is hungry', comfort: 'is unsettled', water: 'has dirty water' }[why];
      const until = { fed: 'it is fed', comfort: 'it is comfortable', water: 'the water is clean' }[why];
      hud.toast(
        dozed.length > 1
          ? `${who} and ${dozed.length - 1} ${dozed.length > 2 ? 'others' : 'other'} are sleepy: ${name} ${need}. They rest until they are looked after.`
          : `${who} is sleepy: it ${need}. It ${c.stage === 'young' ? 'will not grow' : 'makes nothing'} until ${until}.`,
          'news',
      );
    }
    for (const ev of careEvents) {
      const name = SPECIES[ev.c.species].name;
      // Phase 13: kept creatures are named (hatching eggs are still a clutch).
      const who = ev.c.stage === 'egg' ? `The ${name.toLowerCase()}` : `${creatureName(ev.c)} the ${name.toLowerCase()}`;
      const where = ev.c.tank < 0 ? "the Creature room" : `tank ${tankNumber(layout, ev.c.tank)}`;
      // Milestone 9: breeding (Colin, Nov 23, 2026: only celebrate the first egg laid;
      // later eggs lay quietly so the hatching moment carries the excitement).
      if (ev.type === 'court-paused') {
        // Once in ten minutes: a tank that keeps slipping shows it on its glass.
        if (save.playSeconds - courtToldAt >= 600) {
          courtToldAt = save.playSeconds;
          hud.toast(`${tankWaits(save, layout, ev.c.tank) ?? `${who} is unsettled`}, so courting waits. The tank shows what helps.`, 'news');
        }
        continue;
      }
      if (ev.type === 'egg-held') {
        hud.toast(`A ${name.toLowerCase()} pair has an egg ready, but ${where} is full. Rest a creature in the reserve and they will lay it.`, 'news');
        continue;
      }
      if (ev.type === 'laid') {
        if (!save.tips.includes('laid')) {
          const tp = layout.pieces.find((q) => q.id === ev.parents[0].tank);
          save.tips.push('laid');
          grant(notable('egg', 'New egg', `A ${name.toLowerCase()} egg`, traitText(ev.c.species, ev.c.traits!), 'life'));
          hud.note(`A ${name.toLowerCase()} pair in ${tp ? pieceCode(layout, tp) : 'a tank'} laid an egg in the tank (${traitText(ev.c.species, ev.c.traits!)}).`);
          setTimeout(() => hud.toast('Eggs hatch in the tank on their own. Tap one there to warm it and hurry it along.', 'big'), 2600);
        }
        baseHooks?.syncTanks();
        persist();
        continue;
      }
      if (ev.type === 'nursery-hatched') {
        // Phase 20: the hatching moment, scaled by rarity (it names the baby too).
        // Colin (Nov 23, 2026): ordinary repeat hatchlings that settle themselves do so quietly;
        // only meaningful births (new book entries, rare/special, Linnea's requests, first hatch)
        // or babies stuck waiting in a cradle show a popup/toast.
        const home = ev.home;
        const homeText = home === 'reserve' ? 'the reserve' : typeof home === 'number' ? (() => { const tp = layout.pieces.find((q) => q.id === home); return tp ? pieceCode(layout, tp) : 'a tank'; })() : null;
        const shown = hatchMoment(ev.c, homeText ? `and swam to ${homeText}` : 'in the Creature room');
        if (!homeText) {
          hud.toast(`A ${name.toLowerCase()} hatched in the Creature room (${traitText(ev.c.species, ev.c.traits!)}). Choose a tank for it in the Creature room.`, 'news');
          if (!save.tips.includes('younghunger')) {
            save.tips.push('younghunger');
            setTimeout(() => hud.toast('Young get hungry while they wait. Feed them in the Creature room, or run a feed pipe to it.', 'big'), 5000);
          }
        } else if (shown) {
          hud.toast(`A ${name.toLowerCase()} hatched (${traitText(ev.c.species, ev.c.traits!)}) and swam to ${homeText} by itself.`, 'news');
        }
        baseHooks?.syncTanks();
        persist();
        continue;
      }
      if (ev.type === 'hatched') {
        const shown = hatchMoment(ev.c, `in ${where}`);
        if (shown) hud.toast(`The ${name.toLowerCase()} egg hatched in ${where}! The young one needs feeding.`, 'news');
      }
      else if (ev.type === 'grown') {
        const ability = creatureMilestone(save, ev.c.species);
        const firstTip = `grown:${ev.c.species}`;
        const firstOfSpecies = !save.tips.includes(firstTip);
        const tr = ev.c.traits ?? traitsOf(ev.c);
        const wanted = (save.requests?.active ?? []).some((q) => matchesRequest(q, ev.c.species, tr));
        if (firstOfSpecies || ability || wanted) {
          if (firstOfSpecies) save.tips.push(firstTip);
          grant(notable('creature', 'Fully grown', `${creatureName(ev.c)} the ${name.toLowerCase()}`, ability ? 'It has a new ability.' : 'Watch for its mature glow.', 'life'));
          hud.toast(`${who} in ${where} is fully grown. ${ability || 'Look for its mature glow pattern and what it leaves in the tray.'}`, 'big');
        }
      }
      else if (ev.type === 'made') {
        const belt = save.lines.some((l) => l.kind === 'belt' && l.from === ev.c.tank);
        produced(away, ev.kind);
        if (!away) hud.toast(`+1 ${ev.fine ? `fine ${MATERIALS[ev.kind].name.toLowerCase()}` : MATERIALS[ev.kind].name} from the ${name.toLowerCase()} (${ev.shipped ? 'sent by conveyor' : `in ${where}'s output tray`})`);
        if (ev.fine && !away && !save.tips.includes('fine')) {
          save.tips.push('fine');
          hud.toast(`${name} made a fine piece. Fine materials go twice as far in a press and at the Petrel works. Trust and tank Harmony bring more of them.`, 'big');
        }
        if (!belt && !save.tips.includes('tray')) {
          save.tips.push('tray');
          setTimeout(
            () =>
              hud.toast(
                "What creatures make waits in their tank's output tray (4 items). Inside the base, hold Collect at the tray to take it, or put a Storage pod near the tank.",
                'big',
              ),
            2400,
          );
        }
      }
      if (ev.type !== 'made') {
        tankLife.sync(save, layout);
        baseHooks?.syncTanks();
      }
      persist();
    }


  }

  // ---- Measuring (graphics session G1): the performance overlay and the ?bench route ----
  const perfOverlay = new PerfOverlay();
  perfOverlay.show(fx.perf);
  const bench = new Bench({
    enter: (i) => {
      const sc = BENCH_SCENES[i];
      // Leave an interior left over from the last scene.
      if (interior.active && inside === 'base' && !sc.interior) exitBase(baseDome ?? -1);
      benchZoom = sc.zoom;
      if (sc.interior) {
        const dome = layout.pieces.find((q) => q.kind === 'dome');
        if (!dome) return;
        enterBase(dome.id);
        // Stand in the first press room (or any machine with a belt), where the ceiling lines run.
        const press = layout.pieces.find((q) => q.kind === 'press' && save.lines.some((l) => l.from === q.id || l.to === q.id)) ?? layout.pieces.find((q) => q.kind === 'press');
        const at = press && baseHooks ? baseHooks.dockSpawn(press.id) : null;
        if (at) interior.place(at.x, at.y, 1);
        // ?bench&scene=6&at=x,y stands in the base interior at that spot (tiles are 40 units), for screenshots.
        const atq = new URLSearchParams(location.search).get('at');
        if (atq) {
          const [ax, ay] = atq.split(',').map(Number);
          if (Number.isFinite(ax) && Number.isFinite(ay)) interior.place(ax, ay, 1);
        }
        interior.lampOn = true;
        return;
      }
      const p = scenePos(sc);
      diver.x = p.x;
      diver.y = p.y;
      diver.vx = diver.vy = 0;
      diver.surfaced = false;
      diver.lampOn = sc.lamp;
      camCX = p.x + 60;
      camCY = p.y + 30;
      viewH = VIEW_H * sc.zoom;
    },
    info: () => `${preset.label} preset · ${app.canvas.width}x${app.canvas.height} · ${renderer.type === 1 ? 'WebGL' : 'WebGPU'} · GPU ${perf.gpuName}${perf.software ? ' (SOFTWARE: frame times are relative only)' : ''} · timer queries ${perf.hasGpuTimer ? 'yes' : 'no'} · build ${__BUILD_ID__} · ${navigator.userAgent.slice(0, 90)}`,
    done: () => {
      if (interior.active && inside === 'base') exitBase(baseDome ?? -1);
      benchZoom = 1;
    },
  });
  if (BENCH) {
    perf.enable(true);
    perf.onFrame = (f) => bench.tick(f, performance.now());
    setTimeout(() => bench.start(performance.now()), 2500);
  }
  // Zone weights for the colour grade, eased so crossing a boundary never pops.
  const zoneNow: ZoneWeights = { shallows: 1, basin: 0, forest: 0, cave: 0, shelf: 0, trench: 0, sanctum: 0 };
  let zoneEased = false;
  function drawPost(deltaMS: number): void {
    if (sanctuary.active) {
      post.view.visible = false;
      overlayCam.visible = false;
      perf.pass('post', () => app.render());
      return;
    }
    post.view.visible = true;
    // (Indoors, nothing outside is marked.)
    overlayCam.visible = !interior.active || build.active;
    const dt = Math.min(deltaMS / 1000, 0.1);
    const at = save.sub?.aboard ? sub : diver;
    const target = zoneMix(at.x, at.y);
    const k = zoneEased ? 1 - Math.exp(-2.5 * dt) : 1;
    zoneEased = true;
    for (const z of ['shallows', 'basin', 'forest', 'cave', 'shelf', 'trench', 'sanctum'] as const) zoneNow[z] += (target[z] - zoneNow[z]) * k;
    const sea = waterTop(camCX);
    post.update({
      time,
      cssW,
      cssH,
      zone: interior.active ? null : zoneNow,
      fade: interior.active ? 0 : fadeAt(camCX, seaFade),
      alive: interior.active ? 0 : fadeAt(camCX, (id) => seaLook[id] / STEPS),
      depth: camCY - sea,
      hero: { x: ((at.x - camX) * zoom) / cssW, y: ((at.y - camY) * zoom) / cssH, r: ((at === sub ? 170 : 50) * zoom) / cssH },
      // An 8-bit picture can't hold light brighter than white, so there is nothing for the shoulder to roll off
      // (it would only dim the highlights), and bloom has to start lower to catch anything at all.
      tone: fx.tone && post.halfFloat ? preset.toneMap : 0,
      grade: fx.grade ? preset.grade : 0,
      bloom: fx.bloom ? preset.bloom : 0,
      vignette: fx.vignette ? preset.vignette : 0,
      grain: fx.grain ? preset.grain : 0,
      bloomThreshold: post.halfFloat ? preset.bloomThreshold : preset.bloomThreshold - 0.18,
      bloomGlowFeed: preset.bloomGlowFeed,
      // G3: rays only near the surface (they fade out with depth) and synced to water.ts's live 6-min Day/Night sun.
      ...(() => {
        const rays = fx.rays && !interior.active ? preset.godRays * Math.exp(-Math.max(0, camCY - sea) / 650) : 0;
        if (!waterExp || rays <= 0.01) return { rays, raySteps: preset.godRaySteps, rayPhase: camCX * 0.0016 };
        const dayPhase = (((time + skyOffset) / 360 + 0.715) % 1 + 1) % 1;
        const sunAngle = (dayPhase - 0.25) * Math.PI * 2;
        const sunElev = Math.sin(sunAngle);
        const dayAmt = Math.max(0, Math.min(1, (sunElev + 0.14) / 0.42));
        const du = (sunElev - 0.04) / 0.22;
        const duskAmt = Math.exp(-(du * du));
        const raySunX = 0.5 - Math.cos(sunAngle) * 0.42;
        const r = (0.52 + 0.26 * dayAmt) * (1 - duskAmt * 0.65) + 1.0 * duskAmt * 0.65;
        const g = (0.68 + 0.26 * dayAmt) * (1 - duskAmt * 0.65) + 0.74 * duskAmt * 0.65;
        const b = (0.86 + 0.04 * dayAmt) * (1 - duskAmt * 0.65) + 0.48 * duskAmt * 0.65;
        return { rays, raySteps: preset.godRaySteps, rayPhase: camCX * 0.0016, raySunX, rayTint: [r, g, b] as [number, number, number] };
      })(),
    });
    perf.pass('scene', () => renderer.render({ container: hdrRoot, target: post.sceneRT, clear: true, clearColor: '#0b2a33' }));
    perf.pass('rays', () => post.renderRays());
    perf.pass('bloom', () => post.renderBloom());
    perf.pass('post', () => app.render());
  }
  // First thing each frame: start the clock, and pin the benchmark's diver in place.
  app.ticker.add(
    () => {
      perf.frameStart();
      const sc = bench.scene;
      if (!bench.active || !sc || sc.interior || interior.active) return;
      const p = scenePos(sc);
      const sway = STILL ? 0 : Math.sin(bench.elapsed(performance.now()) * 0.7) * sc.sway;
      diver.x = p.x + sway;
      diver.y = p.y;
      diver.vx = diver.vy = 0;
      diver.surfaced = false;
      // Hold the framing too, so a slow machine's easing camera cannot differ between runs.
      camCX = diver.x + 60;
      camCY = diver.y + 30;
      viewH = VIEW_H * sc.zoom;
      save.oxygen = maxOxygen(save);
      save.suit = 1;
      diver.lampOn = sc.lamp;
    },
    undefined,
    UPDATE_PRIORITY.HIGH,
  );
  // Last: Pixi's own draw of the stage is timed as a pass of its own.
  app.ticker.remove(app.render, app);
  app.ticker.add(
    (ticker) => {
      perf.markUpdate();
      perf.width = app.canvas.width;
      perf.height = app.canvas.height;
      // Paused: draw a few frames to settle, then stop drawing (saves the battery; the picture stays).
      // (Settings over a menu keeps drawing, so a graphics change shows.)
      if (pausedFrames > 3 && settingsPanel.hidden) return;
      if (baseCameraCut) {
        // Keep the last presented frame until the destination camera has drawn its own targets.
        baseCameraCut = false;
        perf.frameEnd(ticker.elapsedMS);
        return;
      }
      if (pausedFrames === 0) adaptFrame(ticker.elapsedMS);
      drawPost(ticker.elapsedMS);
      perf.frameEnd(ticker.elapsedMS);
      perfOverlay.tick(perf.last, performance.now());
    },
    undefined,
    UPDATE_PRIORITY.LOW,
  );

  app.ticker.add((ticker) => {
    // Phase 14: a major reward drops the world into slow motion for a moment.
    const dt = Math.min(ticker.deltaMS / 1000, 0.05) * reward.timeScale();
    time += dt;
    roomArtFrame(dt);
    // Milestone 12: the gamepad drives whichever panel or menu is on screen.
    padNav.update(dt);
    menus.update();
    if (resonatorBar.open && (interior.active || save.sub?.aboard || menus.paused || fieldKit.open)) resonatorBar.close();
    resonatorBar.update();
    helperFrame(dt);
    // One panel at a time: the scanner log steps aside for whatever opens over it.
    if (!logPanel.hidden && (build.active || care.active || station.active || dockUI.active || garden.active || hatchPanel.active || fieldKit.open || exchangePanel.open || petrelPanel.open || zoneMap.open)) document.getElementById('log-btn')!.click();
    // Update before early returns so old directions never follow Kestrel through a doorway.
    {
      const show = !menus.paused && !introHoldingWorld && !fieldKit.open && !exchangePanel.open &&
        (!interior.active || inside === 'base' || inside === 'fulmar' || (inside === 'corvina' && corvinaSurge <= 0)) && !peek &&
        blackout === 0 && !input.suspended && !linneaSay.shown && !budWaits && !sanctuary.active && !care.active && !build.active && !hud.reading;
      // P11: once the first resident is cared for, the same line leads on to the dive light.
      // The bag leads the goal for about 20 s after a blackout, or until Kestrel is within 15 m of it.
      const bagLeads = time < bagCueUntil && (!save.dropped || Math.hypot(save.dropped.x - diver.x, save.dropped.y - diver.y) > 15 * 75);
      const story = () => {
        const at = { x: save.sub?.aboard ? sub.x : diver.x, y: save.sub?.aboard ? sub.y : diver.y, inside: interior.active, baseX: baseOutside().x, petrelX: PETREL_X, sanctum: !interior.active && inSanctum(diver.x, diver.y), slow: layout.nets.some((n) => n.draw > 0 && n.rate < 0.75), packed: storageRoom() <= 0 };
        const whole = storyCue(save, { ...at, full: true });
        if ((whole?.title ?? '') !== storyTitle) {
          storyTitle = whole?.title ?? '';
          storyFullFor = 20;
        }
        // One voice at a time: while a notice tells its story the goal is only a name and a distance.
        if (!hud.speaking) storyFullFor -= dt;
        return storyFullFor > 0 && !hud.speaking ? whole : storyCue(save, { ...at, full: false, speaking: hud.speaking });
      };
      const cue = !show ? null : inside === 'corvina' || inside === 'fulmar' ? wreckCue(save, inside) : save.sub?.aboard || isAway(save) ? story() : firstDiveCue(save, diver.x, interior.active, diver.y, livingBases, nearestMaterial, layout, bagLeads)
        ?? (station.active ? null : nextStepCue(save, layout, { x: diver.x, y: diver.y, inside: interior.active, grottoX: (GROTTO.x0 + GROTTO.x1) / 2, caveX: CAVE_GATE_X, room: storageRoom, find: nearestMaterial, patient: friendAsked < 300 }) ?? story());
      goalCue = cue;
      if (cue?.id === 'friend') friendAsked += dt;
      // Indoors there is no distance to give, but the room where it is done has a side or a floor.
      const way = cue?.room && inside === 'base' ? baseHooks?.roomWay(cue.room, interior.walker.x, interior.walker.y) ?? '' : '';
      const line = cue ? `${cue.dir < 0 ? '◂ ' : ''}${way && way !== '▸' ? `${way} ` : ''}${cue.text}${cue.dir > 0 || way === '▸' ? ' ▸' : ''}` : '';
      // P10c: the construction goal shows its live material checklist.
      const html = !cue?.title
        ? escapeHtml(line)
        : `<b>${escapeHtml(cue.title)}</b>${cue.items?.length ? `<span class="cue-items">${cue.items
            .map((i) => `<span class="${i.have >= i.need ? 'got' : 'need'}">${i.have >= i.need ? '✓' : '○'} ${escapeHtml(i.label)} ${Math.min(i.have, i.need)}/${i.need}</span>`)
            .join('')}</span>` : ''}<span class="cue-line">${escapeHtml(line)}</span>`;
      // With no goal the box fades out still holding its last words, never as an empty pill.
      if (cue && cueHtml !== html) {
        cueHtml = html;
        cueEl.innerHTML = html;
      }
      cueEl.classList.toggle('on', !!cue);
      cueEl.classList.toggle('list', !!cue?.title);
      cueEl.classList.toggle('brief', !!cue?.title && hud.speaking);
      cueEl.dataset.state = cue?.state ?? '';
      placeCue(dt, !!cue);
    }
    // The title screen, pause menu, and claymation intro hold the world still. So does a found recording in Earth's
    // open water: Kestrel can't move while it is up, so his air must not run either (rooms hold their own).
    const readingOutside = (hud.reading || ending.active) && !interior.active && blackout === 0;
    if (menus.paused || introHoldingWorld || fieldKit.open || exchangePanel.open || readingOutside) {
      // P13k: sorting the bag underwater is not free: air drains at a quarter of the usual rate while the kit is open.
      // (The kit already holds the world still; this changes only the air.)
      if (fieldKit.open && !menus.paused && !introHoldingWorld && !exchangePanel.open && !interior.active && !save.sub?.aboard && blackout === 0 && !diver.surfaced) {
        const inPocket = airPockets().some((a) => inShape(a.shape, diver.x, diver.y) && diver.y < a.waterY) || save.relays.some((r) => Math.hypot(diver.x - r.x, diver.y - (r.y - 50)) < 140);
        if (!inPocket && save.oxygen > 0) {
          if (!kitAirNoted) {
            kitAirNoted = true;
            hud.toast('Air still drains slowly while the kit is open.', 'item');
          }
          save.oxygen = Math.max(0, save.oxygen - dt * 0.25 * breathRate());
          // Out of air: close the kit so the blackout can happen.
          if (save.oxygen <= 0) fieldKit.toggle();
        }
      } else kitAirNoted = false;
      diver.cancelSurfaceReaction();
      pausedFrames++;
      return;
    }
    kitAirNoted = false;
    pausedFrames = 0;
    if (interior.active) {
      diver.cancelSurfaceReaction();
      // Phase 17b: indoors Kestrel walks anyway; the boots let go on the way in.
      if (diver.clamped) diver.setClamped(false);
      interiorFrame(dt, ticker.deltaMS);
      return;
    }

    motion?.advance(time);
    surfaceMotion?.update(dt);
    const incomingVY = diver.vy;
    // Build mode: only at the Kestrel site, and not while blacking out.
    const atSite = atKestrel(diver.x, diver.y);
    // Nothing can be welded before the drone works, so Build waits for it (the site reaches as far as the starting buoy).
    const canBuild = atSite && (save.drone === 'active' || save.pieces.length > 0);
    build.setAvailable(canBuild && blackout === 0 && !care.active && !dockUI.active && !station.active);
    const aboardNow = !!save.sub?.aboard;
    if (!padNav.active) build.pollPad(dt);
    build.tick(dt);
    if (!build.active && rates.open) rates.close();
    rates.update(dt);
    // The walkable base: tanks, Labs and Workshops are used from inside now. A console
    // inside opens their panel out here for a moment (peek), and closing it goes back in.
    if (peek && !peek.opened) {
      peek.opened = true;
      if (peek.kind === 'care' && peek.id !== null) {
        document.body.classList.add('sanctuary-open');
        sanctuary.open(save, layout, peek.id, cssW, cssH);
        care.setAvailable(peek.id);
        care.open(peek.id);
        sanctuary.setConsoleOpen(true);
      } else if (peek.kind === 'station' && peek.id !== null) {
        station.setAvailable(peek.id);
        station.open(peek.id);
      } else if (peek.kind === 'dock' && peek.id !== null) {
        dockUI.setAvailable(peek.id);
        dockUI.open(peek.id);
      } else {
        build.setAvailable(true);
        build.open();
        // Fitting whorls: the machine you stood at is already selected.
        const sel = peek.select !== null ? layout.pieces.find((q) => q.id === peek!.select) : null;
        if (sel && peek.cure) build.powerUp(sel.id);
        else if (sel) {
          build.selected = sel;
          build.refresh();
        }
      }
    } else if (peek && !build.active && !care.active && !dockUI.active && !station.active) {
      backInside();
      return;
    }
    void tankAround;
    void stationAround;
    const tankHere = null as Placed | null;
    care.setAvailable(tankHere?.id ?? (care.active ? care.tankId : null));
    care.update(dt);
    tankLife.setSuspended(sanctuary.active);
    if (sanctuary.active) sanctuary.update(dt, cssW, cssH);
    hatchReveal.update(dt);
    // Milestone 6: the Dock button at a finished Moon pool dock (or berthed in one).
    const dockHere =
      blackout === 0 && !build.active && !care.active
        ? aboardNow && save.sub?.docked
          ? (layout.pieces.find((p) => p.id === save.sub!.dock && isDone(p)) ?? null)
          : dockAround(diver.x, diver.y)
        : null;
    dockUI.setAvailable(dockHere?.id ?? (dockUI.active ? dockUI.dockId : null));
    dockUI.update(dt);
    // Milestone 7: the Lab / Workshop button beside a finished one.
    const stationHere =
      null as Placed | null;
    station.setAvailable(stationHere?.id ?? (station.active ? station.pieceId : null));
    station.update(dt);
    if (stationHere && !save.tips.includes('station-' + stationHere.kind) && blackout === 0) {
      save.tips.push('station-' + stationHere.kind);
      hud.toast(
        stationHere.kind === 'lab'
          ? 'Lab: the bench keeps a record of every blueprint'
          : `Workshop: tap Workshop${input.state.lastDevice === 'touch' ? '' : ` (${keyLabel('lab')})`} to build gear from the designs you have learned`,
        'big',
      );
    }
    if (dockHere && !save.tips.includes('dock') && blackout === 0) {
      save.tips.push('dock');
      hud.toast(
        `Moon pool dock: tap Dock${input.state.lastDevice === 'touch' ? '' : ` (${keyLabel('dock')})`} to ${save.sub?.stage === 'built' ? 'repair and refit KS-1' : 'build a submersible'}`,
        'big',
      );
    }
    if (build.active) hud.dismissToasts('Kestrel site: ');
    input.suspended = build.active || care.active || sanctuary.active || dockUI.active || station.active || petrelPanel.open || resonatorBar.open || padNav.active;
    if (canBuild && !save.tips.includes('build') && blackout === 0) {
      save.tips.push('build');
      hud.toast(
        input.state.lastDevice === 'touch'
          ? 'Kestrel site: tap Build (top right) to lay out the base'
          : `Kestrel site: press ${keyLabel('build')} (or Build, top right) to lay out the base`,
        'big',
      );
    }

    input.update();
    const s = input.state;
    if (s.kit && !padNav.active && !menus.paused) fieldKit.toggle();
    if (s.sing && !padNav.active && !menus.paused && !save.sub?.aboard && canSingResonator(save)) {
      if (!resonatorBar.open) resonatorBar.show();
      else if (s.lastDevice === 'touch') resonatorBar.close();
    }
    const inControl = blackout === 0 && !build.active && !care.active && !dockUI.active && !station.active && !resonatorBar.open && !boarding && !flumeRide;
    if (redesigned) {
      diver.visualAction = swimAction(swimContext(s, inControl), false);
      diver.visualTarget = s.scan ? scanner.target : wildlife.target ?? scanner.target;
      diver.visualCurrent = motion ? visualCurrentOf(motion.sample(diver.x, diver.y, cameraFlow, true).x, diver.facing) : 0;
    }

    // ---- The submersible (milestone 6) ----
    const S = save.sub;
    if (S && inControl && s.board) {
      if (S.aboard) {
        // Berthed in a finished dock inside a base with a dome: the moon pool leads up into the base.
        const dk = S.docked ? layout.pieces.find((p) => p.id === S.dock && p.kind === 'dock' && isDone(p)) : null;
        const dm = dk ? layout.pieces.find((p) => p.kind === 'dome' && isDone(p)) : null;
        if (dk && dm && layout.powered.has(dk.id)) {
          leaveSub(true);
          enterBase(dm.id, false, dk.id);
          return;
        }
        const depth = unsafeExitDepth();
        if (depth !== null && time >= pressureExitUntil) {
          pressureExitUntil = time + 4;
          hud.toast(`Outside is ${Math.ceil(depth)} m and your suit is rated for ${diverLimit()} m. Ascend, or press Exit again to risk the pressure.`, 'warn');
        } else leaveSub(false);
      } else if (nearSub) {
        // After milestone 7b (Colin): the diver swims to the hatch on top of the dome and climbs in.
        if (S.hull > 0) {
          boarding = { t: 0, x0: diver.x, y0: diver.y };
          diver.vx = diver.vy = 0;
        } else boardSub(false);
      }
    }
    const aboard = !!S && S.aboard;
    // Undock: push the stick while berthed, and the clamps let go.
    if (Math.hypot(s.moveX, s.moveY) < 0.3) clampFree = true;
    if (S && aboard && S.docked && inControl && clampFree && Math.hypot(s.moveX, s.moveY) > 0.5 && S.hull > 0) {
      S.docked = false;
      redockArmed = false;
      sub.vy = 120;
      hud.toast('Clamps released');
    }
    // Off the Choir's ring the same way: any push but down lets go.
    if (S?.ring && aboard && inControl && clampFree && (s.moveY < -0.5 || Math.abs(s.moveX) > 0.5)) {
      delete S.ring;
      sub.vy = -140;
      hud.toast('The ring lets go');
    }
    let impact = 0;
    const subBeforeRace = sub.x;
    // Milestone 8: the race carries the sub west too. Until the flow vane is raised it is
    // stronger than the sub's thrusters; after, the top is calm and the deep race only slows it.
    if (save.sub?.aboard && !save.sub.docked) {
      const sr = raceAt(sub.x, sub.y);
      if (sr > 0) {
        const nx = sub.x - RACE.speed * (save.vane ? 0.5 : 1.4) * sr * dt * currentFactor(save);
        if (!isSolid(nx - 150, sub.y) && !isSolid(nx - 150, sub.y + 40)) sub.x = nx;
      }
    }
    if (S) {
      const piloted = aboard && inControl;
      impact = sub.update(dt, {
        moveX: piloted ? s.moveX : 0,
        moveY: piloted ? s.moveY : 0,
        boost: piloted && s.boost,
        piloted,
        hold: subHold(),
        speed: speedFactor(save),
      });
      if (aboard && raceBlocksEast(subBeforeRace) && sub.x > subBeforeRace) {
        sub.x = subBeforeRace;
        sub.vx = Math.min(0, sub.vx);
      }
      if (sub.splash > 0) {
        surfaceFx.splash(sub.x + sub.face * 44, 1.25, time, sub.vx, sub.splashEntering);
        surfaceFx.splash(sub.x - sub.face * 34, 0.95, time, sub.vx * 0.7, sub.splashEntering);
        if (sub.splashEntering) {
          bubbles.puff(sub.x + sub.face * 48, 22, sub.vx * 0.25, 110, 18);
          bubbles.puff(sub.x - sub.face * 24, 18, sub.vx * 0.15, 80, 12);
          shake = Math.max(shake, 0.18);
        }
      }
      if (aboard) {
        if (piloted && s.lamp) S.lights = !S.lights;
        // The cave through the east cliff is too tight for the sub, from
        // either end (milestone 7: it goes over the cliff-top shelf instead).
        const inBand = (x: number) => sub.y > caveTop(x) - 70 && sub.y < caveBottom(x) + 60;
        const WEST_STOP = CAVE.x0 + 70;
        const EAST_STOP = 9740;
        if (sub.x < 9150 && sub.bowX() > WEST_STOP && sub.face > 0 && inBand(WEST_STOP)) {
          sub.x -= sub.bowX() - WEST_STOP;
          sub.vx = Math.min(0, sub.vx);
        }
        if (sub.x > 9150 && sub.bowX() < EAST_STOP && sub.face < 0 && inBand(EAST_STOP)) {
          sub.x += EAST_STOP - sub.bowX();
          sub.vx = Math.max(0, sub.vx);
        }
        diver.x = sub.x;
        diver.y = sub.y - 10;
        diver.vx = sub.vx;
        diver.vy = sub.vy;
        diver.surfaced = false;
        diver.splash = 0;
        diver.exhale = false;
      }
      // Docking: come slowly into a powered or unpowered dock's berth and the clamps take it.
      if (aboard && !S.docked && S.stage === 'built') {
        let near = Infinity;
        for (const d of docks(layout)) {
          const b = berthOf(d);
          const dist = Math.hypot(sub.x - b.x, sub.y - b.y);
          near = Math.min(near, dist);
          if (redockArmed && dist < 95 && Math.hypot(sub.vx, sub.vy) < 240) {
            S.docked = true;
            S.dock = d.id;
            clampFree = false;
            unloadClock = 0.3;
            const on = layout.powered.has(d.id);
            hud.toast(
              on ? `Docked in ${pieceCode(layout, d)}: air refilling, cargo going to storage.` : `Docked in ${pieceCode(layout, d)}, but the dock has no power: no air or unloading.`,
              on ? 'done' : 'warn',
            );
            if (crewPatch(S)) hud.toast(`The crew patches her hull to ${Math.round(S.hull * 100)}%.`, 'done');
            persist();
          }
        }
        if (near > 190) redockArmed = true;
      }
      // Dents: hard knocks against rock.
      if (aboard && S.stage === 'built' && !S.docked && impact > DENT_SPEED && time - dentAt > 1) {
        dentAt = time;
        const dmg = (impact - DENT_SPEED) * DENT_PER_SPEED * knockFactor(save);
        S.hull = Math.max(0, S.hull - dmg);
        sound.dent(dmg);
        shake = Math.min(1, shake + 0.2 + dmg * 4);
        const hx = sub.x + Math.sign(sub.vx || sub.face) * 90;
        subBubbles.puff(hx, sub.y + 10, 0, -40, 6 + Math.round(dmg * 30));
        if (S.hull <= 0) breach();
        else if (time - dentToastAt > 1.4) {
          dentToastAt = time;
          hud.toast(`Hull dented: ${Math.round(S.hull * 100)}%${S.hull < 0.35 ? '. Get her to the Moon pool dock for repairs!' : ''}`, 'warn');
        }
      }
      // Air: refills berthed in a powered dock or at the surface; used while aboard underwater.
      if (S.stage === 'built') {
        const dockOn = S.docked && layout.powered.has(S.dock);
        if (dockOn) S.air = Math.min(SUB_AIR, S.air + (SUB_AIR / 20) * dt);
        else if (sub.surfaced) S.air = Math.min(SUB_AIR, S.air + (SUB_AIR / 30) * dt);
        else if (S.aboard && inControl && blackout === 0) S.air = Math.max(0, S.air - dt * (sub.thrust > 0 ? 1.3 : 1) * airFactor(save));
        if (S.air > 120) subAirWarn = 0;
        if (S.aboard && S.air < 60 && subAirWarn === 0) {
          subAirWarn = 1;
          hud.toast("KS-1 air low: about a minute left. Surface, dock, or head for the dome.", 'warn');
        }
        if (S.aboard && S.air <= 0 && subAirWarn === 1) {
          subAirWarn = 2;
          hud.toast("KS-1's air reserve is empty: you are breathing from your own tank now.", 'warn');
        }
      }
      // Riders: the crab patches dents, and the first trip with any aboard says what each does.
      if (blackout === 0) patchHull(save, dt);
      const first = firstRide(save);
      if (first) {
        hud.toast(`Riding along. ${first.map((c) => `${creatureName(c)} (${SPECIES[c.species].name.toLowerCase()}): ${RIDER_PERK[c.species]}`).join(' ')}`, 'news');
        persist();
      }
      // Berthed in a powered dock: everything aboard goes into storage.
      unloadClock -= dt;
      if (S.docked && layout.powered.has(S.dock) && unloadClock <= 0 && S.stage === 'built') {
        unloadClock = 0.5;
        let moved = 0;
        for (const k of MATERIALS_LIST) {
          const fromHold = Math.min(storageRoom(k), S.hold[k] ?? 0);
          if (fromHold) {
            S.hold[k] = (S.hold[k] ?? 0) - fromHold;
            if (!S.hold[k]) delete S.hold[k];
            save.stored[k] += fromHold;
            moved += fromHold;
          }
          if (S.aboard) {
            const n = Math.min(storageRoom(k), save.bag[k]);
            save.bag[k] -= n;
            save.stored[k] += n;
            moved += n;
          }
        }
        if (moved) {
          hud.toast(`KS-1 unloaded ${moved} item${moved > 1 ? 's' : ''} into storage`, 'done');
          hud.refreshInventory();
          persist();
        }
      }
      // Propeller wash.
      subWashClock -= dt;
      const sp = Math.hypot(sub.vx, sub.vy);
      if (S.stage === 'built' && sp > 40 && subWashClock <= 0 && sub.y > 70) {
        subWashClock = sub.thrust > 0 ? 0.05 : 0.14;
        const w = sub.washPoint();
        subBubbles.puff(w.x, w.y, -sub.face * 60, 0, sub.thrust > 0 ? 2 : 1);
      }
    }
    subBubbles.update(dt, sub.x, 0, 0, 0, 0);
    nearSub = !!S && S.stage === 'built' && !S.aboard && blackout === 0 && Math.hypot(diver.x - sub.x, diver.y - (sub.y - 10)) < 170;
    const dockExit = !!S?.docked && layout.powered.has(S.dock) &&
      layout.pieces.some(p => p.id === S.dock && p.kind === 'dock' && isDone(p)) &&
      layout.pieces.some(p => p.kind === 'dome' && isDone(p));
    const exitDepth = aboard && inControl && !dockExit ? unsafeExitDepth() : null;
    if (exitDepth === null) pressureExitUntil = 0;
    hud.setBoard(inControl ? (aboard ? exitDepth === null ? 'Exit' : time < pressureExitUntil ? 'Exit anyway' : 'Exit ⚠' : nearSub ? (S!.hull > 0 ? 'Board' : 'Breached') : null) : null);
    if (nearSub && !wasNearSub && input.state.lastDevice !== 'touch' && !save.tips.includes('subkey')) {
      save.tips.push('subkey');
      hud.toast('KS-1: press V to climb in (RB on a gamepad)', 'big');
    }
    wasNearSub = nearSub;
    diver.view.visible = !aboard && !peek;
    diver.lens.visible = diver.lensGlow.visible = !aboard && !peek && !diver.is3D;

    // ---- The kelp caves (milestone 7 part 2): the cold surge in the squeeze ----
    kcTime += dt;
    const cyc = kcTime % SURGE_CYCLE;
    const surge = smooth(cyc / 0.7) * (1 - smooth((cyc - 3.6) / 0.7));
    const inSqueeze = !aboard && inShape(KC.squeeze, diver.x, diver.y) && !KC.pockets.some((p) => inShape(p, diver.x, diver.y));
    diver.current.x = inSqueeze ? -560 * surge - 25 : 0;
    // P42: the tide at the river mouth. The water runs hardest half-way, and carries whoever is afloat in it.
    if (ice.away && west.place === 'river') west.level = seaLevel(tideTime(save));
    surfaceFx.dry = west.level > 1 && atRiver(diver.x) ? (x) => groundY(x) < waterTop(x) : null;
    diver.seaTop = waterTop(diver.x);
    if (atRiver(diver.x) && !ashore) diver.current.x += tideRun(tideTime(save)) * 95;
    const raceStartX = diver.x;
    const raceStartY = diver.y;
    const raceHere = aboard ? 0 : raceAt(diver.x, diver.y);
    diver.current.x -= RACE.speed * raceHere * (0.85 + 0.15 * Math.sin(time * 0.7));
    scenery.updateRace(time, camX, camX + lastViewW);
    diver.current.y = 0;
    // Milestone 10: scalding plumes over the vent chimneys lift and burn; so does the sealed chimney.
    let scald = 0;
    if (!aboard && diver.x > TR_VENTS[0].x - 80 && diver.x < TR_VENTS[TR_VENTS.length - 1].x + 80) {
      for (const v of TR_VENTS) {
        const top = groundY(v.x) + 4 - v.h;
        if (Math.abs(diver.x - v.x) < 46 + (top - diver.y) * 0.08 && diver.y < top + 20 && diver.y > top - 360) {
          scald = Math.max(scald, 1 - (top - diver.y) / 400);
          diver.current.y = -240;
          diver.current.x += (diver.x - v.x) * 2;
        }
      }
    }
    if (!aboard && !save.cleftOpen && Math.hypot(diver.x - CLEFT.x, diver.y - CLEFT.y) < 75) scald = Math.max(scald, 0.5);
    // Phase 17b: the mag-boots clamp on and off with the Boots action (they no longer brace while Down is held).
    const bootsOwned = !aboard && hasGear(save, 'boots');
    // Offered on the control bar when the seabed is close below, or in the race.
    bootsNear = bootsOwned && !diver.clamped && !diver.surfaced && blackout === 0 &&
      (footing() || raceHere > 0.3);
    if (diver.clamped && ((!bootsOwned && !ashore) || boarding || swimmingPool || peek || blackout > 0)) diver.setClamped(false);
    // (KS-1 has no boots: the key does nothing aboard.)
    if (s.boots && inControl && !input.suspended && !peek && !aboard && !boarding && !swimmingPool) toggleBoots();
    // Milestone 8 part 2: the Corvina's state, and the hidden passage and salvage.
    cv.hatch = save.corvina.hatch;
    cv.door = save.corvina.door;
    cv.power = save.corvina.breakers.every(Boolean);
    hidden.open = save.hiddenOpen;
    seam.open = !!save.seamOpen;
    scenery.setSeam(seam.open);
    scenery.setCorvina(save.corvina);
    scenery.setHidden(save.hiddenOpen);
    forestKelpWall.cut = !!save.forestKelpCut;
    scenery.setForestKelpCut(forestKelpWall.cut);
    scenery.setLocker(save.lockerOpen);
    for (const sv of SALVAGE) if (sv.id in save.salvageTaken && save.playSeconds - save.salvageTaken[sv.id] > SALVAGE_REGROW && save.sub?.salvage !== sv.id) delete save.salvageTaken[sv.id];
    scenery.setSalvage(save.salvageTaken);
    // Milestone 11: the zone map fills in where you swim (or drive).
    seenClock -= dt;
    if (seenClock <= 0) {
      seenClock = 0.5;
      markSeen(save, aboard ? sub.x : diver.x);
    }
    // Milestone 10: the trench's state.
    cleft.open = save.cleftOpen;
    scenery.trench.setCleft(save.cleftOpen);
    scenery.trench.setFulmar(save.fulmar.open);
    scenery.trench.setProbeLogs(save.finds.includes('hulllogs') || save.blueprints.includes('plating'));
    scenery.trench.setBuoySpool(save.signals.found.includes('sig1'));
    // Milestone 11: the sanctum's doors and the Choir gates.
    if (sanctum.door !== save.sanctum.door) scenery.sanctum.setDoor(save.sanctum.door);
    if (sanctum.locks.some((l, i) => l !== save.sanctum.locks[i])) scenery.sanctum.setLocks(save.sanctum.locks);
    sanctum.door = save.sanctum.door;
    sanctum.locks = [...save.sanctum.locks];
    if (gatesShown !== save.sanctum.contact) {
      gatesShown = save.sanctum.contact;
      scenery.sanctum.setGates(gatesShown);
    }
    if (diver.x > 15800 && diver.x < 17200) scenery.updateKelpCaves(time, surge);
    scenery.setKelpCaves(save.brackets, save.kelpCut);
    kelpWall.cut = save.kelpCut;
  forestKelpWall.cut = !!save.forestKelpCut;

    // The dive bag's weight slows the diver (no sinking through a dome's floor).
    diver.load = bagLoad(save);
    diver.bagFill = bagWeight(save.bag) / bagLimits(save).rated;
    diver.jar = save.jar;
    diver.kit = kitLook();
    // Planning in build view (or reading a panel out here): the diver treads water where they are
    // instead of sinking with the bag's weight (Colin, after the terrain pass).
    diver.noSink = build.active || care.active || dockUI.active || station.active || linneaSay.shown;
    if (swimmingPool && (aboard || boarding || peek || blackout > 0 || !layout.pieces.includes(swimmingPool) || !isDone(swimmingPool))) {
      swimmingPool = null;
      diver.surfaced = false;
    }
    if (livingBases && inControl && !aboard && !swimmingPool && s.moveY < -0.35 && dockHere) {
      const p = moonpoolOf(dockHere);
      if (Math.abs(diver.x - p.x) < POOL_HALF_WIDTH - 24 && diver.y >= p.mouth - 5 && diver.y < p.mouth + 19 && moonpoolDome(dockHere)) {
        swimmingPool = dockHere;
        poolFx.reset();
      }
    }
    const pool = swimmingPool && moonpoolOf(swimmingPool);
    if (aboard || boarding) diver.cancelSurfaceReaction();
    if (boarding) {
      // Climbing into KS-1 from the water: actively swim up to the conning hatch, pop the lid open with bubbles, then drop in feet-first.
      boarding.t += dt;
      // On the open ring he comes home from below, up through the hatch in her keel.
      const under = ringOpen() && boarding.y0 > sub.y;
      const hatch = under ? { x: sub.x, y: sub.y + 44 } : sub.hatchPoint();
      const a = smooth(Math.min(1, boarding.t / BOARD_SWIM));
      const b = smooth(Math.max(0, (boarding.t - BOARD_SWIM) / BOARD_IN));
      const nx = boarding.x0 + (hatch.x - boarding.x0) * a;
      const ny = boarding.y0 + (hatch.y - boarding.y0) * a + b * (under ? -42 : 42);
      const dx = hatch.x - boarding.x0;
      const dy = hatch.y - boarding.y0;
      const len = Math.max(1, Math.hypot(dx, dy));
      // Drive the diver's swim kick animation while approaching the hatch, then vertical descent into the hatch.
      diver.update(dt, b > 0 ? 0 : (dx / len) * 0.75, b > 0 ? (under ? -0.85 : 0.85) : (dy / len) * 0.75, false, false, true);
      diver.x = nx;
      diver.y = ny;
      diver.vx = diver.vy = 0;
      diver.surfaced = false;
      // Swing the conning-hatch lid open as Kestrel arrives, then shut as she drops inside.
      sub.hatchOpen = under ? 0 : b < 0.75 ? smooth(Math.min(1, boarding.t / 0.25)) : 1 - smooth((b - 0.75) / 0.25);
      if (boarding.t >= BOARD_SWIM && !boarding.bubbled) {
        boarding.bubbled = true;
        subBubbles.puff(hatch.x, hatch.y + 8, 0, -55, 10);
        sound.hatchCue(true);
      }
      diver.view.scale.set(1 - b * 0.28);
      boardFade = 1 - b;
      if (boarding.t >= BOARD_SWIM + BOARD_IN) {
        boarding = null;
        boardFade = 1;
        sub.hatchOpen = 0;
        diver.view.scale.set(1);
        if (blackout === 0) boardSub(false);
      }
    } else if (flumeRide && !aboard) {
      flumeRide.t += dt / KC_FLUME.rideSeconds;
      const u = smooth(Math.min(1, flumeRide.t));
      const nx = flumeRide.x0 + (flumeRide.x1 - flumeRide.x0) * u;
      const ny = flumeRide.y0 + (flumeRide.y1 - flumeRide.y0) * u;
      diver.vx = (nx - diver.x) / Math.max(0.01, dt);
      diver.vy = (ny - diver.y) / Math.max(0.01, dt);
      diver.x = nx;
      diver.y = ny;
      diver.surfaced = false;
      diver.pose(dt);
      save.oxygen = Math.min(maxOxygen(save), save.oxygen + 28 * dt);
      if (Math.random() < 0.7) bubbles.puff(diver.x, diver.y, 0, flumeRide.up ? -90 : 35, 3);
      if (flumeRide.t >= 1) {
        const up = flumeRide.up;
        flumeRide = null;
        diver.vx = 0;
        diver.vy = up ? -220 : 50;
      }
    } else if (!aboard && diver.clamped) {
      if (ashore) wade();
      // Phase 17b: walking the seabed in clamped mag-boots. Jump (the same key as Boost) hops.
      // Sink off the shelf lip before taking the first step on the deep floor.
      const sinking = raceBlocksEast(diver.x) && !diver.onFloor && groundY(diver.x) - diver.y > 100;
      walkStep(dt, s, inControl, sinking ? 0 : s.moveX, raceHere);
    } else if (!aboard) {
      const pocketWater = !pool
        ? (airPockets().find((a) => inShape(a.shape, diver.x, diver.y, 14) && diver.y <= a.waterY + 75 && !isSolid(diver.x, a.waterY - 12)) ?? null)
        : null;
      if (diver.surfaced && !pool && !pocketWater && diver.y > diver.seaTop + 120) {
        diver.surfaced = false;
        diver.cancelSurfaceReaction();
      }
      // Earth's waterline: the moon pool, then an air pocket, else the open surface.
      swimStep(dt, s, inControl, pool?.y ?? pocketWater?.waterY);
      if (past(diver.x)) wade();
    }

    // The unturned vane drives water across the full water column, including
    // the surface. Neither impulse chaining nor a breach can swim upstream.
    if (!aboard && !diver.clamped && raceBlocksEast(raceStartX)) holdBack(raceStartX, raceStartY);
    const poolLadder = !!pool && diver.surfaced && Math.abs(diver.x - pool.ladder) < 16;
    if (pool && swimmingPool) {
      const dock = swimmingPool;
      const x = Math.max(pool.x - POOL_HALF_WIDTH + 23, Math.min(pool.x + POOL_HALF_WIDTH - 23, diver.x));
      if (diver.x !== x) {
        diver.x = x;
        diver.vx = 0;
      }
      if (!diver.surfaced && diver.y > pool.mouth + 10) swimmingPool = null;
      if (inControl && poolLadder && diver.surfaceTime >= 0.25 && s.moveY < -0.55) {
        const dome = moonpoolDome(dock);
        if (dome) {
          enterBase(dome.id, false, dock.id, true);
          return;
        }
      }
    }

    // Breaking the surface: a splash, then breath vapour with each breath out.
    const [hx, hy] = diver.helmetPoint();
    const activePocket = !pool && !aboard ? (airPockets().find((a) => inShape(a.shape, diver.x, diver.y, 18) && diver.y <= a.waterY + 85) ?? null) : null;
    if (diver.splash > 0) {
      if (pool) poolFx.splash(hx - pool.x, diver.splash * 0.58, time, diver.vx, diver.splashEntering);
      else if (activePocket) {
        bubbles.puff(hx, activePocket.waterY + 4, diver.vx * 0.25, -45, Math.max(4, Math.round(6 + diver.splash * 8)));
      } else if (surfaceMotion && !aboard) {
        const strength = Math.min(1.25, diver.splash * 0.74 + Math.max(Math.abs(incomingVY), Math.abs(diver.vy)) / 580 + Math.abs(diver.vx) / 960);
        surfaceFx.splash(hx, strength, time, diver.vx, diver.splashEntering);
        if (diver.splashEntering) bubbles.puff(hx, diver.seaTop + 14, diver.vx * 0.28, 95, 11);
      } else surfaceFx.splash(hx, diver.splash, time, diver.vx, diver.splashEntering);
    }
    if (diver.exhale && hy < diver.seaTop) surfaceFx.breath(hx + (hx > diver.x ? 10 : -10), hy - diver.seaTop - 4, hx > diver.x ? 1 : -1);

    // The cave in the east cliff is too dark to go further in without the
    // dive light (milestone 7), switched on.
    const hasLight = hasGear(save, 'light');
    const lit = hasLight && diver.lampOn;
    if (!aboard && !lit && prevDiverX <= CAVE_GATE_X + 2 && diver.x > CAVE_GATE_X && diver.x < CAVE_GATE_X + 140 && diver.y > caveTop(CAVE_GATE_X) - 30 && diver.y < caveBottom(diver.x) + 30) {
      diver.x = CAVE_GATE_X;
      if (diver.vx > 0) diver.vx = 0;
    }
    prevDiverX = diver.x;
    // Black water: the diver won't swim further into the dark than the last lit bracket's glow reaches.
    const litN = save.brackets.filter(Boolean).length;
    let litMaxX = 17460;
    let nearLit = Infinity;
    BRACKETS.forEach((b, i) => {
      if (!save.brackets[i]) return;
      litMaxX = Math.max(litMaxX, b.x);
      nearLit = Math.min(nearLit, Math.abs(diver.x - b.x));
    });
    const inBlack =
      !aboard && (inShape(KC.dark, diver.x, diver.y) || inShape(KC.exit, diver.x, diver.y) || (diver.x > 17480 && inShape(KC.downPassage, diver.x, diver.y)));
    const blackLimit = litN >= BRACKETS.length ? Infinity : litMaxX + 330;
    const atBlackEdge = inBlack && diver.x > blackLimit - 50;
    // ---- Milestone 9: the lightless passage. Only the light of a glowfin that trusts Kestrel gets through it. ----
    const mate = diveCompanion(save);
    escort.sync(mate, diver.x, diver.y);
    escort.update(dt, time, diver.x, diver.y, diver.facing, !aboard && blackout === 0);
    const mateTip = mate?.species === 'glowfin' ? 'escort' : 'escort:friend';
    if (mate && !aboard && !save.tips.includes(mateTip)) {
      save.tips.push(mateTip);
      hud.toast(`${creatureName(mate)} slips out of the jar and swims at Kestrel's shoulder, humming.${mate.species === 'glowfin' ? ' Its light reaches where no lamp can.' : ''}`, 'big');
    }
    const inLL = !aboard && inLightless(diver.x, diver.y);
    const llLit = escort.reach > 60;
    const llFar = (p: { x: number; y: number }) => inLightless(p.x, p.y) && Math.hypot(p.x - LIGHTLESS_EDGE.x, p.y - LIGHTLESS_EDGE.y) > 50;
    // A guide whose light is still coming up (just after loading) counts as light.
    if (!aboard && llFar(diver) && !llLit && mate?.species !== 'glowfin' && blackout === 0) {
      // Deep inside with no guide (its jar emptied, or an older save): Kestrel feels his way back to the edge.
      if (llFar(llSafe)) llSafe = LIGHTLESS_EDGE;
      diver.x = llSafe.x;
      diver.y = llSafe.y;
      diver.vx *= -0.2;
      diver.vy *= -0.2;
    } else llSafe = { x: diver.x, y: diver.y };
    const atLightless = inLL && !llLit;
    if (inLL && blackout === 0 && !save.tips.includes('lightless')) {
      save.tips.push('lightless');
      hud.toast(
        llLit
          ? 'Lightless water: not even the dive light gets into it. But the glowfin\'s glow does. Stay close to it.'
          : 'Lightless water: your dive light dies a hand\'s width out, and the dark is total. Something that makes its own light might show the way. A grown glowfin that trusts Kestrel, perhaps?',
        'place',
      );
    }
    scenery.setLightless(llLit ? 0.3 : 1);
    // P28b: the grotto at the end answers the glowfin that led the way in (once a save).
    if (mate && llLit && blackout === 0 && !save.tips.includes('grottohum') && Math.hypot(diver.x - KC.glowGrotto.x, diver.y - KC.glowGrotto.y) < 190) {
      save.tips.push('grottohum');
      escort.sing();
      const phrase = humPhrase('glowfin', traitsOf(mate).pattern);
      // The blooms hum it back, then something far below, an octave down and slower.
      for (const n of phrase) {
        const at = (n.step - phrase[0].step) * HUM_STEP;
        sound.hum({ ...n, freq: n.freq * 1.5 }, 0.9, 0.35, 2.6 + at);
        sound.hum({ ...n, freq: n.freq / 4, tone: 'low' }, 2.4, 0, 5.6 + at * 2);
      }
      const name = creatureName(mate);
      grant(major('creature', 'Led through the dark', name, 'The blooms hum its pattern back.', 'life'));
      hud.toast(`${name} hums into the dark, and the blooms hum it back. Then, far below the rock, something else does too. Slower. Once.`, 'big');
      persist();
    }
    if (inBlack && diver.x > blackLimit) {
      diver.x = blackLimit;
      if (diver.vx > 0) diver.vx = 0;
    }
    // ---- The wreck shelf (milestone 8): lurkers ----
    const lk = lurkers.update(dt, diver.x, diver.y, diver.lampOn, !aboard && blackout === 0 && !boarding, camX, camX + lastViewW, motion);
    if (lk.warn && !save.tips.includes('lurker')) {
      save.tips.push('lurker');
      hud.toast('Something stirs in the den ahead: a glowing lure, eyes catching your light. Back off, or wait for it to strike and pull back.', 'warn');
    }
    if (lk.warn) sound.lurkWarn(lk.warn.denX - diver.x);
    if (lk.bite) {
      if (!consumeSuitShield()) {
        save.suit = Math.max(0, save.suit - 0.3);
        suitCalm = 0;
      }
      shake = Math.min(1, shake + 0.7);
      const L = Math.max(1, Math.hypot(diver.x - lk.bite.denX, diver.y - lk.bite.denY));
      diver.vx = ((diver.x - lk.bite.denX) / L) * 420;
      diver.vy = ((diver.y - lk.bite.denY) / L) * 420 - 80;
      sound.bite();
      hud.suitHit();
      hud.toast(
        save.suit > 0
          ? `Bitten! Suit integrity ${Math.round(save.suit * 100)}%. It seals itself slowly; a dome, the sub, a relay or the surface repairs it fully.`
          : 'Bitten! Your suit gives way.',
        'warn',
      );
    }
    // ---- The trench (milestone 10): predators (silent running in KS-1 slips past; floodlights or loud thrusters draw them in) ----
    const subLightsOn = aboard && !!(S && S.lights && S.modules.includes('lights'));
    const subSpd = aboard ? Math.hypot(sub.vx, sub.vy) : 0;
    const subSilent = aboard && isSubSilent({ lightsOn: subLightsOn, thrusting: sub.thrust > 0, drilling: sub.drilling, speed: subSpd });
    const hunterTarget = blackout === 0 && !boarding && (!aboard || (!!S && S.stage === 'built' && !S.docked));
    for (const ev of hunters.update(
      dt,
      aboard
        ? { x: sub.x, y: sub.y, lampOn: subLightsOn, speed: subSpd, aboard: true, noisy: !subSilent }
        : { x: diver.x, y: diver.y, lampOn: diver.lampOn && diver.lamp > 0.3, speed: Math.hypot(diver.vx, diver.vy) },
      hunterTarget,
      camX,
      camX + lastViewW,
      camY,
      camY + viewH,
      motion,
    )) {
      if (ev.type === 'bite' && time - bittenAt < BITE_GRACE) continue;
      if (ev.type === 'bite') {
        bittenAt = time;
        if (aboard && S && eelShock(save, eelCharge, time)) {
          // A riding kiln eel: no dent, and the hunter backs off as from a sonar pulse.
          hunters.scare(ev.x, ev.y, EEL_REACH);
          sub.zap();
          sound.bite();
          subBubbles.puff(sub.x + Math.sign(ev.x - sub.x) * 80, sub.y, 0, -50, 12);
          hud.toast('The kiln eel shocks it off. No dent. It needs 20 s to charge again.');
        } else if (aboard && S) {
          const dent = ev.damage * SUB_HUNTER_DENT;
          S.hull = Math.max(0, S.hull - dent);
          shake = Math.min(1, shake + 0.65);
          const L = Math.max(1, Math.hypot(sub.x - ev.x, sub.y - ev.y));
          sub.vx += ((sub.x - ev.x) / L) * 260;
          sub.vy += ((sub.y - ev.y) / L) * 200 - 35;
          sound.dent(dent * 1.4);
          sound.bite();
          subBubbles.puff(sub.x + Math.sign(ev.x - sub.x) * 80, sub.y, 0, -50, 12);
          if (S.hull <= 0) breach();
          else {
            const who = ev.kind === 'lanternjaw' ? 'A lanternjaw slams KS-1' : ev.kind === 'stalker' ? 'The pale stalker rams KS-1' : 'A strider scrapes KS-1\'s hull';
            hud.toast(`${who}! Hull ${Math.round(S.hull * 100)}%. ${subLightsOn ? 'Put her floodlights out and go' : 'Go'} gently: they hunt by light and noise.`, 'warn');
          }
        } else {
          if (!consumeSuitShield()) {
            save.suit = Math.max(0, save.suit - ev.damage);
            suitCalm = 0;
          }
          shake = Math.min(1, shake + 0.7);
          const L = Math.max(1, Math.hypot(diver.x - ev.x, diver.y - ev.y));
          diver.vx = ((diver.x - ev.x) / L) * 420;
          diver.vy = ((diver.y - ev.y) / L) * 420 - 60;
          sound.bite();
          hud.suitHit();
          const who = ev.kind === 'lanternjaw' ? 'A lanternjaw snaps at you' : ev.kind === 'stalker' ? 'The pale stalker strikes' : 'The strider\'s legs close on you';
          hud.toast(save.suit > 0 ? `${who}! Suit integrity ${Math.round(save.suit * 100)}%.` : `${who}! Your suit gives way.`, 'warn');
        }
      } else if (ev.type === 'warn') {
        sound.lurkWarn(ev.x - (aboard ? sub.x : diver.x));
        if (aboard) {
          if (!save.tips.includes('hunt-sub')) {
            save.tips.push('hunt-sub');
            hud.toast(`Something huge has heard KS-1! ${save.sub?.lights ? 'Lights off, and coast' : 'Coast'} past it, or pulse Sonar.`, 'warn');
          }
        } else {
          const tip = 'hunt-' + ev.kind;
          if (!save.tips.includes(tip)) {
            save.tips.push(tip);
            hud.toast(
              ev.kind === 'lanternjaw'
                ? 'An amber lure drifts closer: something big hangs behind it, drawn by your lamp. Switch the lamp off and back away, or pulse your sonar.'
                : ev.kind === 'stalker'
                  ? 'The pale shape turns on you! It strikes when you stop or go dark. Keep moving with your lamp on, or pulse your sonar.'
                  : 'Long legs pick across the ledge towards your lamp: a strider. Lamp off and it loses interest; a sonar pulse sends it off.',
              'warn',
            );
          }
        }
      } else if (ev.type === 'follow' && !save.tips.includes(aboard ? 'hunt-sub-follow' : 'hunt-follow')) {
        save.tips.push(aboard ? 'hunt-sub-follow' : 'hunt-follow');
        hud.toast(
          aboard
            ? `A pale shape is pacing KS-1 in the dark. ${save.sub?.lights ? 'Lights off, and coast' : 'Coast'} quietly to lose it.`
            : 'Something pale is following you, just at the edge of your light.',
          'warn',
        );
      }
    }
    if (!aboard && diver.x > TRENCH.x0 + 200 && blackout === 0 && !save.tips.includes('trench')) {
      save.tips.push('trench');
      hud.toast('The trench. The shelf breaks off into the dark, ledge after ledge. Watch your depth: past your suit\'s crush depth the pressure crumples it.', 'place');
    }
    if (!aboard && Math.abs(diver.x - 29900) < 600 && diver.y > 3700 && blackout === 0 && !save.tips.includes('ventfield')) {
      save.tips.push('ventfield');
      hud.toast('The vent field: chimneys breathing scalding water. Keep out of the shimmering plumes. Little iron-shelled snails graze the crust.', 'place');
    }
    if (!aboard && diver.x > WRECK_SHELF.x0 && blackout === 0 && !save.tips.includes('wshelf')) {
      save.tips.push('wshelf');
      hud.toast('The wreck shelf. Twilight, cold, and old wrecks half sunk in silt. Something lives under the wreckage: watch for glowing lures.', 'place');
    }
    scenery.setHatches(save.hatches);
    const inKC = !aboard && inKelpCaves(diver.x, diver.y);
    if (inKC && blackout === 0 && !save.tips.includes('kcaves')) {
      save.tips.push('kcaves');
      hud.toast('The kelp caves. Cold water breathes out of the dark, and an earlier survey team left their gear in here. Air pockets in the roofs let you breathe.', 'place');
    }
    if (inBlack && blackout === 0 && !save.tips.includes('blackwater')) {
      save.tips.push('blackwater');
      hud.toast('Black water: silt so fine your light dies in it. Old lamp brackets cross the chamber. Set lumen moss from your bag on them (hold Collect) to light the way.', 'place');
    }
    const inCave = inCaveTunnel(diver.x, diver.y) && diver.x > CAVE.x0 + 120 && diver.x < CAVE_GATE_X + 40;
    // P11: the dive light's first use ends the next-step line.
    if (inCave && lit && !aboard && !save.tips.includes('darkcave')) save.tips.push('darkcave');
    // First time through to the kelp forest.
    if (!aboard && diver.x > FOREST.x0 - 150 && blackout === 0 && !save.tips.includes('forest')) {
      save.tips.push('forest');
      hud.toast('The kelp forest! Giant kelp from the floor to the surface, dim green light, and things watching your lamp. Swim close to kelp to log it.', 'place');
      persist();
    }
    const domeHere = blackout === 0 && !build.active && !aboard ? domeAround(diver.x, diver.y) : null;
    hud.setBanner(
      crushing === 'diver'
        ? `Crush depth: your suit is rated to ${diverLimit()} m. ${hasGear(save, 'psuit') ? 'A stronger pressure suit would go deeper.' : 'A pressure suit would go deeper.'} Climb!`
        : crushing === 'sub'
          ? `Crush depth: KS-1 is rated to ${subLimit()} m. Climb before the hull gives way!`
          : exitDepth !== null
            ? `Hatch at ${Math.ceil(exitDepth)} m · suit rated to ${diverLimit()} m. ${time < pressureExitUntil ? 'Press Exit again to leave the sub.' : 'Ascend before exiting.'}`
          : inCave && !hasLight
        ? 'Pitch black ahead. The shoulder lamp barely dents this darkness. A proper dive light would open the way. The glowfins in the grotto carry their own: win one\'s trust, and a Workshop can build it.'
        : inCave && !lit
          ? 'Too dark to go on: switch your dive light on (Lamp).'
          : !save.vane && (aboard ? raceAt(sub.x, sub.y) > 0.12 : diver.x > BOOT_LOCKER_X - 80 && diver.x < RACE.x1 && !diver.clamped)
            ? !hasGear(save, 'boots')
              ? save.blueprints.includes('boots') ? 'Restore the recovered mag-boots in a Workshop.' : 'Look for the boot locker on the plateau just before the current.'
              : aboard ? 'Leave KS-1 on the plateau. Walk east in mag-boots to the flow vane.' : 'Fill your tank, clamp the mag-boots and walk east to the winch.'
          : inSqueeze
            ? surge > 0.4
              ? 'Cold surge! Too strong to swim against: wait it out in a pocket in the roof.'
              : 'A lull: swim on to the next pocket before the surge comes back.'
            : atLightless
              ? shyGlowfin(save)
                ? 'Lightless water. The glowfin stays in the jar: it doesn\'t trust Kestrel enough to lead the way yet. Hand-feed it at home.'
                : 'Lightless water. Your dive light dies a hand\'s width out. A grown glowfin that trusts Kestrel would light the way: choose Dive together on its card in the tank.'
            : atBlackEdge
              ? `Black water. Your light dies in the silt a few metres out. Set lumen moss on the brackets to light a way through (${litN} of ${BRACKETS.length} lit).`
            : domeHere && !isDone(domeHere)
          ? 'This habitat is still a frame. The build drone has to finish welding it before there is air inside.'
          : domeHere && !layout.powered.has(domeHere.id)
            ? 'This habitat has no power. Join it to a current turbine (directly or through corridors) to get air here.'
            : aboard && !subSilent && sub.x > TRENCH.x0 - 200 && hunters.anyHunting(sub.x, sub.y, 820)
              ? `Something is hunting KS-1: ${save.sub?.lights ? 'lights off, and ' : ''}coast`
            : '',
    );

    // ---- Oxygen ----
    const atSurface = aboard ? sub.surfaced : diver.surfaced || (ashore && diver.y < diver.seaTop + 44);
    // Aboard the sub with air in its reserve: the diver breathes the sub's air.
    const subAir = aboard && !!S && S.air > 0;
    const maxO2 = maxOxygen(save);
    save.playSeconds += dt;
    // Inside a dome habitat with power: station air, like breathing at the surface.
    // The dome is closed now (the walkable base): its air is inside, through the airlock.
    const dome = null as Placed | null;
    const domeAir = false;
    // Milestone 7 part 2: trapped air in the kelp caves' roofs, and planted air relays.
    const pocketAir = blackout === 0 && !aboard && ((!!activePocket && diver.surfaced) || airPockets().some((a) => inShape(a.shape, hx, hy) && hy < a.waterY));
    // P38: a home he built for friends holds air too.
    const airHome = blackout === 0 && !aboard ? homes.near(save, diver.x, diver.y, 150) : null;
    const relayAir = blackout === 0 && !aboard && (save.relays.some((r) => Math.hypot(diver.x - r.x, diver.y - (r.y - 50)) < 140) || (!!airHome && homeBuilt(save, airHome.id)));
    // Milestone 8 part 2: inside a finished, powered recompression room.
    const recompHere = null as Placed | null;
    if (recompHere && !save.tips.includes('recomp')) {
      save.tips.push('recomp');
      hud.toast('Recompression room: the pressure eases, and the chamber mends your suit and refills your air.', 'big');
    }
    const freshAir = pocketAir || relayAir || !!recompHere;
    if (pocketAir && !save.tips.includes('pocket')) {
      save.tips.push('pocket');
      hud.toast('Air pocket: you can breathe here. Your tank refills.', 'big');
    }
    if ((dome?.id ?? null) !== insideDome) {
      insideDome = dome?.id ?? null;
      if (dome && domeAir) {
        hud.toast('Dome habitat: breathing station air · progress saved', 'item');
        persist();
      }
    }
    if ((build.active || care.active || dockUI.active || station.active) && blackout === 0) {
      // Planning the base, or tending a tank, pauses the air clock.
    } else if (blackout === 0) {
      const fresh = atSurface || domeAir || subAir || freshAir;
      airFrame(dt, {
        fresh,
        // Air comes in from the first breath after breaking the surface.
        refill: ashore || domeAir || subAir || freshAir || aboard || diver.surfaceTime > 0.4,
        work: (diver.boosting ? 1.8 : pickups.working || drone.repairProgress > 0 ? 1.3 : 1) * (underIce(diver.x) && !aboard ? COLD_BREATH : 1),
        turn: aboard ? null : underIce(diver.x) ? 'Find a hole in the ice.' : 'Start heading up.',
        low: () => {
          if (underIce(diver.x)) return `Oxygen low: find a hole in the ice${homeBuilt(save, 'thin') || homeBuilt(save, 'old') ? ', or a home' : ''}`;
          const sAir = save.sub && save.sub.stage === 'built' && save.sub.air > 20 && save.sub.hull > 0 && !aboard;
          return layout.powered.size && layout.count('dome')
            ? `Oxygen low: head for the surface${sAir ? ', the sub' : ''} or the dome`
            : `Oxygen low: head for the surface${sAir ? ' or the sub' : ''}`;
        },
      });
      suitFrame(dt, {
        mend: recompHere ? 0.6 : atSurface || domeAir || subAir || relayAir ? 0.25 : 0,
        scald: aboard ? 0 : scald,
        // Milestone 11: the Choir's water in the sanctum holds no weight.
        depthM: aboard || inSanctum(diver.x, diver.y) ? null : Math.max(0, diver.y - SURFACE_Y + 6) / WU_PER_METRE,
      });
      if (aboard && S && S.stage === 'built' && !S.docked) {
        const sd = Math.max(0, sub.y - SURFACE_Y) / WU_PER_METRE;
        const sl = subLimit();
        const sc = crushRate(sd, sl);
        if (sc > 0) {
          crushing = 'sub';
          S.hull = Math.max(0, S.hull - sc * dt);
          if (crushClock <= 0) {
            crushClock = Math.max(0.3, 1.5 - sc * 10);
            sound.creak(sc * 8);
            shake = Math.min(1, shake + 0.15);
          }
          if (!crushWarnSub) {
            crushWarnSub = true;
            hud.toast(
              S.plating ? `Crush depth! Even in her deep shell, KS-1 is rated to ${sl} m.` : `Crush depth! KS-1's hull is rated to ${sl} m: the plates are buckling. Her deep shell, built at the dock, would take her to ${CRUSH.plated} m.`,
              'warn',
            );
          }
          if (S.hull <= 0) breach();
        } else if (sd < sl - 3) crushWarnSub = false;
      }
      if (save.oxygen <= 0 || save.suit <= 0) {
        // Blacking out aboard: the crew pull the diver out of the sub first.
        if (aboard) leaveSub(true);
        blackOut();
      }
    }
    if (blackout === 0) passFrame(dt);
    else passing = null;
    const wokeInside = blackoutFrame(dt, () => {
      // The specimen jar: a creature taken from a tank goes back to it; a wild one swims home,
      // except the protected first rescue (P10e), which stays in the jar.
      let note = '';
      // Both slots: the satchel's catch is handled the same way as the jar's.
      const rescued = emptyJarForBlackout(save, blackoutCause, (j) => {
        const k = j.keep;
        if (k && layout.pieces.some((p) => p.id === k.tank)) {
          save.creatures.push(k);
          note = ` The crew put the ${SPECIES[j.species].name.toLowerCase()} from your jar back in its tank.`;
        } else if (k && layout.pieces.some((p) => p.kind === 'hatch' && isDone(p))) {
          // Milestone 9: one from the Hatchery (no tank yet) goes back to the Hatchery.
          k.tank = -1;
          save.nursery.push(k);
          note = ` The crew put the ${SPECIES[j.species].name.toLowerCase()} from your jar in the Creature room.`;
        } else {
          wildlife.release(j.species, j.stage, save);
          note = ` The specimen jar came open; the ${SPECIES[j.species].name.toLowerCase()} swam home.`;
        }
        tankLife.sync(save, layout);
      });
      rescueNote = !!rescued;
      const home = respawnPoint(diver.x, diver.y);
      diver.x = home.x;
      diver.y = home.y;
      if (home.sub) boardSub(true);
      const homeDome = home.dome ? layout.pieces.find((p) => p.kind === 'dome' && layout.powered.has(p.id)) : null;
      drone.teleport(home.x, home.y, layout);
      return {
        where: home.sub ? 'the sub, KS-1' : home.dome ? 'the dome habitat' : home.relay ? 'the nearest air relay' : ice.away ? 'the base' : 'the Kestrel buoy',
        note,
        // "You wake here after a blackout": inside the dome, by its airlock.
        indoors: homeDome ? () => enterBase(homeDome.id, true) : undefined,
      };
    });
    if (wokeInside) return;

    // ---- Pickups ----
    const speed = Math.hypot(diver.vx, diver.vy);
    // Aboard the sub, the grabber arm collects (if fitted) at its claw.
    const grab = aboard && !!S && S.modules.includes('grabber');
    const reachPt = aboard ? (grab ? sub.clawPoint() : { x: sub.x, y: sub.y }) : { x: diver.x, y: diver.y };
    // KS-1 over, or on, the stone ring of the Choir's door: Collect settles her, then sings, with or without a grabber.
    const atRing = aboard && !!S && !S.docked && Math.abs(sub.x - SANCTUM.door.x) < 150 && SANCTUM.door.y - sub.y < 280 && sub.y < SANCTUM.door.y;
    const collectHeld = inControl && s.collect && !diver.surfaced && (!aboard || grab || atRing);
    // Give the sealed throat its own interaction space. The ore nodule to the
    // east is still collectible when approached on its side.
    const focusChimney = !aboard && !save.cleftOpen &&
      Math.hypot(diver.x - (CLEFT.plug.x1 + 5), diver.y - (CLEFT.y - 15)) < 67;
    // The stranded drone takes the Collect button when the diver is next to it.
    // ...unless the repair is short of something the hand can already reach (a copper nodule lies beside it).
    const goalNeeds = goalMaterials(goalCue);
    const goalHere = !!pickups.target && goalNeeds.includes(pickups.target.kind);
    const atDrone = drone.inReach && !diver.surfaced && blackout === 0 && !aboard && !(goalHere && repairMissing().length > 0);
    // Wild creatures: the specimen jar takes the Collect button when one is in reach.
    // Keep a passing animal from stealing Collect at the ring.
    const wt = atRing ? null : wildlife.target;
    const wtKnown = !!wt && save.scans.includes(SPECIES[wt.species].scan);
    const wildSpare = !!wt && wildAllowed(save, wt.species);
    // After milestone 12: the specimen satchel is a second slot.
    const jarFull = !jarRoom(save);
    // The jar, an air tank or a whorl in reach, or a material the goal is short of, comes before a passing animal.
    const goalFirst = !aboard && (!!pickups.relic || (goalHere && goalCue?.id !== 'catch' && bagHasRoom(save, pickups.target!.kind)));
    const wildOk = !!wt && wtKnown && wildSpare && save.kit.jar && !jarFull && !diver.surfaced && !atDrone && !goalFirst;
    // Phase 18: Linnea at her current spot; she turns to Kestrel (or KS-1) as it comes near.
    // She never fades away in front of him: the move waits until he has gone.
    const toLinnea = Math.hypot(linnea.x - (aboard ? sub.x : diver.x), linnea.y - (aboard ? sub.y : diver.y));
    if (linnea.spot === null || (toLinnea > 900 && !linneaSay.shown)) linnea.setSpot(linneaPlan(save).spot);
    if (!linneaCall && !linneaSay.shown && !aboard && toLinnea < 300 && linnea.present) {
      const first = isAway(save) ? null : firstHome(save);
      if (first?.step === 'open' && sawFriend !== first.who!.id) {
        sawFriend = first.who!.id;
        linneaCall = time + 0.4;
      }
    }
    if (linneaCall && time >= linneaCall) {
      linneaCall = 0;
      budWaits = false;
      if (!aboard && blackout === 0 && toLinnea < 400 && linnea.present) talkToLinnea(true);
    }
    if (!budWaits) linnea.tail = tailGrown(save);
    linnea.update(dt, time, aboard ? sub.x : diver.x, aboard ? sub.y : diver.y, true);
    supplyBuoy.update(time);
    driftBottle.update(time, !!save.bottles?.waiting.length);
    if (bottleNews && !introHoldingWorld && !hud.reading) {
      hud.toast(bottleNews, 'big');
      bottleNews = '';
    }
    petrelView.refresh(save);
    petrelView.update(time, save);
    for (const ev of wildlife.update(dt, time, reachPt.x, reachPt.y, Math.hypot(diver.vx, diver.vy), aboard ? sub.thrust > 0 : diver.boosting, save, collectHeld && wildOk, camX - 200, camX + lastViewW + 200, motion)) {
      if (ev.type === 'met') {
        if (ev.friend.knows) for (const n of humPhrase(ev.friend.species, ev.friend.traits.pattern)) sound.hum(n, 1.3, 0, n.step * HUM_STEP);
        const key = `met-${ev.friend.id}`;
        if (!metFriends.has(key)) {
          metFriends.add(key);
          hud.toast(ev.friend.knows ? `${ev.friend.name} remembers you.` : `${ev.friend.name} lives here now.`, 'news');
        }
        continue;
      }
      const caughtJar = { species: ev.species, stage: ev.stage, traits: wildlife.traitsOf(ev.id) };
      sound.holdDone('creature');
      putInJar(save, caughtJar);
      save.wildCaught[ev.species] = (save.wildCaught[ev.species] ?? 0) + 1;
      const left = WILD_CAP - (save.wildCaught[ev.species] ?? 0);
      if (left <= 0 && !save.tips.includes(`wildcap-${ev.species}`)) {
        save.tips.push(`wildcap-${ev.species}`);
        setTimeout(() => hud.toast(`That's the last ${SPECIES[ev.species].name.toLowerCase()} the wild will spare. For more, tap a grown one in the Sanctuary tank and choose Mate.`, 'news'), 4500);
      }
      drone.cheer();
      const sp = SPECIES[ev.species];
      const name = ev.stage === 'egg' ? sp.eggName : sp.youngName;
      const hasTank = layout.pieces.some((p) => isTankKind(p.kind));
      grant(notable(ev.stage === 'egg' ? 'egg' : 'jar', 'Specimen caught', name.replace(/^./, (m) => m.toUpperCase()), 'Safe in the specimen jar.', 'life'));
      if (!save.tips.includes('care')) hud.toast(
        `${name.replace(/^./, (m) => m.toUpperCase())} in the specimen jar! ${
          hasTank ? 'Take it into the base (through the dome airlock) and put it in the Sanctuary tank from inside.' : 'To keep it, rebuild the base: the dome, a turbine and the Sanctuary tank. The goal shows the materials and the nearest one.'
        }`,
        'big',
      );
      persist();
    }
    const wildTarget = !atRing && wildlife.target && !atDrone && !diver.surfaced ? wildlife.target : null;
    // A creature the jar can't take (full, or not scanned yet) never hides a material in reach
    // (Colin, after the terrain pass: the grotto's nodules sat under the glowfin eggs).
    const wildBlocks = !!wildTarget && !goalFirst && (wildOk || !pickups.target);
    if (wildTarget && wildBlocks && collectHeld && !wildOk && time - fullWarnAt > 4) {
      fullWarnAt = time;
      hud.toast(
        !save.kit.jar
          ? 'Nothing to carry it in. A Kestrel specimen jar was lost by the old anchor in the coral garden.'
          : !save.scans.includes(SPECIES[wildTarget.species].scan)
            ? `Scan the ${SPECIES[wildTarget.species].name.toLowerCase()} first, to learn how to keep it`
            : !wildAllowed(save, wildTarget.species)
              ? `You already keep a founding group of ${SPECIES[wildTarget.species].name.toLowerCase()}s. To raise more, tap a grown one in the Sanctuary tank and choose Mate.`
              : 'The specimen jar is full. Put its creature in a tank first.',
        'warn',
      );
    }
    const prevT = pickups.target;
    const bagFull = !!prevT && !bagHasRoom(save, prevT.kind);
    // P10d: say what won't fit and how to make room, once per hold.
    if (!bagWarned.read(s.collect) && bagFull && collectHeld && !atDrone && !focusChimney && !otherWork) {
      bagWarned.arm();
      const device = input.state.lastDevice;
      const open = device === 'touch' ? 'Tap the Field kit button, then Bag,' : `Press ${device === 'gamepad' ? padName(padFor('kit')[0]) : keyLabel('kit')}, then choose Bag,`;
      hud.toast(fullBagText(save, prevT!.kind, open), 'warn');
    }
    // The sub's grabber arm reaches further than a diver's hand (after milestone 7b: Colin found it hard to line up).
    for (const ev of pickups.update(dt, time, reachPt.x, reachPt.y, save, collectHeld && !atDrone && !focusChimney && !bagFull && !wildBlocks, speed, grab ? GRAB_REACH : undefined, goalNeeds)) {
      if (ev.type === 'material') {
        save.bag[ev.kind]++;
        sound.pickup(ev.kind);
        drone.cheer();
        hud.refreshInventory(ev.kind);
        reward.minor(hud.chip(ev.kind));
        hud.toast(`+1 ${MATERIALS[ev.kind].name}`, 'item', pickedUp(ev.kind));
      } else if (ev.type === 'tank') {
        save.oxygen = maxOxygen(save);
        grant(tankReward(TANK_BONUS));
        hud.note(`Air tank upgrade! Dive time +${TANK_BONUS} s`);
        drone.cheer();
      } else if (ev.type === 'kit') {
        grant(kitReward(ev.what));
        drone.cheer();
        hud.refreshInventory();
        hud.toast(
          ev.what === 'jar'
            ? 'A specimen jar! It clips to your belt. Scan a creature to learn how to keep it, then hold Collect by an egg or a youngster to ease it in.'
            : ev.what === 'carrier'
              ? `A cargo cradle for KD-1! ${save.drone === 'active' ? 'It clips under the drone' : 'It will clip under KD-1 once the drone is repaired'}. ${input.state.lastDevice === 'touch' ? 'Tap Send' : input.state.lastDevice === 'gamepad' ? 'Press the d-pad down' : 'Press H'} and KD-1 carries your dive bag to base storage and comes back. The further out you are, the longer it takes, and nothing can be built while it's away.`
              : ev.what === 'thruster'
              ? 'A TH-1 hip thruster! It clips to your belt: Boost (Shift, Space or the Boost button) fires a short burst through the water.'
              : 'A TH-2 thruster head! Twin nozzles and a longer burn: your boost is faster and carries further.',
          'big',
        );
      } else if (ev.type === 'whorl') {
        grant(notable('whorl', 'Echo whorl', `Echo whorl ${save.whorls.length}`, 'Boost a tank, farm, feeder or press. Take it back anytime.', 'choir'));
        drone.cheer();
        if (save.whorls.length === 1) hud.toast(
          `Echo whorl found (${save.whorls.length})! Select a tank, farm, feeder or press in Build to preview the boost. Move it for free.`,
          'big',
        );
        if (!save.scans.includes('whorl')) {
          save.scans.push('whorl');
          hud.scanAnnounce('whorl');
        }
      } else {
        bagRecovered(ev);
      }
      persist();
    }
    const pt = pickups.target;
    gatherHold = !aboard && !!pt && collectHeld && !atDrone && !focusChimney && !bagFull && !wildBlocks && bagHasRoom(save, pt.kind);
    // Grabber auto-align: holding Collect with a material in range, the sub's
    // thrusters hover it so the claw sits right over the material.
    if (aboard && grab && collectHeld && pt && !wildTarget && Math.hypot(s.moveX, s.moveY) < 0.3 && S && !S.docked) {
      const claw = sub.clawPoint();
      const ex = pt.x - claw.x;
      const ey = pt.y - 6 - claw.y;
      const k = Math.min(1, dt * 3.5);
      const mx = Math.max(-160 * dt, Math.min(160 * dt, ex * k));
      const my = Math.max(-160 * dt, Math.min(160 * dt, ey * k));
      if (!isSolid(sub.x + mx, sub.y + my + 50)) {
        sub.x += mx;
        sub.y += my;
      }
      sub.vx *= 1 - Math.min(1, dt * 6);
      sub.vy *= 1 - Math.min(1, dt * 6);
    }
    const missing = atDrone ? repairMissing() : [];
    const repairing = atDrone && collectHeld && !missing.length && speed < 70;
    holdAirNote(!aboard && blackout === 0 && (repairing || (gatherHold && !!pt)),
      repairing ? REPAIR_SECONDS : (EFFORT[pt?.kind as keyof typeof EFFORT]?.seconds ?? 2), atSurface || pocketAir || relayAir);
    const workAt =
      wildlife.working && wildTarget ? { x: wildTarget.x, y: wildTarget.y } : pickups.working && pt ? { x: pt.x, y: pt.y } : repairing ? drone.scanPoint() : null;
    diver.working = aboard ? null : workAt;
    const subReach = aboard ? workAt : null;
    if (aboard && !grab && (pt || wildTarget) && !grabTipShown && blackout === 0) {
      grabTipShown = true;
      hud.toast('To collect from the sub, fit a grabber arm at the Moon pool dock. Or climb out (Exit) and swim.', 'done');
    }
    // Base actions (unload at a pod, take a tank's tray) when nothing else wants Collect.
    const collectRaw = inControl && s.collect && !diver.surfaced;
    const collectTap = collectRaw && !collectWas;
    collectWas = collectRaw;
    const otherTarget = atDrone || !!pickups.relic || !!wildTarget || (!!pt && !focusChimney && (!aboard || grab) && bagHasRoom(save, pt.kind));
    // Milestone 7: hold-to-do actions out in the world (the sled recorder, the boom winch).
    let holdAct: { key: string; label: string; seconds: number; done: () => void; door?: boolean } | null = null;
    let infoAct = '';
    // Beyond Earth: under the Petrel's platform, once she is whole, she takes the Choir home.
    if (!aboard && blackout === 0 && canLaunch(save) && Math.abs(diver.x - PETREL_X) < 220 && diver.y < 480) {
      // Collect only holds under the water (collectHeld), so nothing shows at the surface: the goal line says to dive.
      if (!diver.surfaced) holdAct = { key: 'launch', label: 'Let the Petrel carry the Choir home', seconds: 1.4, done: () => launchPetrel() };
    }
    // P40: the passage at the giant's tail, on foot or aboard KS-1.
    if (ice.away && !passing && !pail && blackout === 0 && inControl && !otherTarget && !(aboard && S?.docked)) {
      const at = aboard ? sub : diver;
      const from = past(at.x) ? 'away' : 'home';
      const p = PASSAGE[from === 'home' ? 'home' : west.place];
      if (Math.hypot(at.x - p.x, at.y - p.y) < (aboard ? 300 : 235)) {
        // P42: the water past it is no deeper than she is tall, twice a day.
        if (aboard && west.place === 'river') infoAct = 'Too shallow past here for KS-1. Moor her and swim through.';
        else holdAct = { key: 'passage', door: true, label: from === 'away' ? 'Go back through to the base' : 'Go through the passage', seconds: 0.5, done: () => (passing = { t: 0, to: from === 'away' ? 'home' : 'away', moved: false }) };
      }
    }
    // P40: at its eye, once it is awake.
    if (!holdAct && eyeOpen(save) && hillNews <= 0 && !aboard && blackout === 0 && inControl && !otherTarget && !diver.surfaced && Math.hypot(diver.x - EYE.x, diver.y - EYE.y) < 330) {
      if (isAway(save)) holdAct = { key: 'trip-home', label: 'Ask it to swim home', seconds: 2, done: () => travel('home') };
      else if (readyToSwim(save)) holdAct = { key: 'trip-out', label: 'Ask it to swim', seconds: 1.4, done: askWhere };
      else {
        const some = Math.min(MOUTHFUL, mealFor(save) - fed(save), spareCount(save));
        if (some > 0)
          holdAct = {
            key: 'trip-feed',
            label: `Feed it ${some} spare ${some === 1 ? 'piece' : 'pieces'}`,
            seconds: 1.3,
            done: () => {
              void loadIceArt('voyage');
              void loadRiverArt('voyage');
              void loadVillageArt('voyage');
              feedSleeper();
            },
          };
        else infoAct = `It wants ${mealFor(save) - fed(save)} more. Storage has none to spare: it leaves the base at least ${KEEP_BACK} of each.`;
      }
      if (!isAway(save) && !save.tips.includes('trip-hungry')) {
        save.tips.push('trip-hungry');
        void loadIceArt('voyage');
        hud.toast('It is looking at your storage pods, and then at the open sea.', 'big');
      }
    }
    // P43: a stray in its puddle, or in the pail. It comes before anything in the mud.
    const stray = !holdAct && !infoAct && !otherTarget && !aboard && blackout === 0 && inControl ? strayAct() : null;
    if (typeof stray === 'string') infoAct = stray;
    else if (stray) holdAct = stray;
    // P47: what the ship needs from here.
    if (!s.collect) starHeld = false;
    if (!holdAct && !infoAct && !otherTarget && !aboard && blackout === 0 && inControl) {
      const it = starAct(false) ?? seedAct();
      if (typeof it === 'string') infoAct = it;
      else if (it) holdAct = it;
    }
    // P42: what the tide has uncovered.
    const mud = !holdAct && !otherTarget && !aboard && blackout === 0 && inControl ? mudHere() : null;
    // P46: somebody hiding, the bell, or something left by a wall.
    if (!holdAct && !infoAct && !otherTarget && !aboard && blackout === 0 && inControl) holdAct = villageAct();
    if (mud !== null) holdAct = { key: `mud-${mud}`, label: 'Dig it out', seconds: 0.9, done: () => dig(mud) };
    const bootsMissing = !save.blueprints.includes('boots') && !hasGear(save, 'boots');
    scenery.setBootLocker(bootsMissing, time);
    scenery.setRecorder(recorderOut(), Math.abs(diver.x - RECORDER_X) < 260 && Math.abs(diver.y - groundY(RECORDER_X)) < 260, time);
    if (!otherTarget && blackout === 0 && inControl && !diver.surfaced && !aboard) {
      const rx = RECORDER_X;
      const ry = groundY(RECORDER_X) - 22;
      if (recorderOut() && Math.hypot(diver.x - rx, diver.y - ry) < 80)
        holdAct = {
          key: 'recorder',
          label: 'Unclip the SLED 2 recorder',
          seconds: 1.6,
          done: () => {
            save.finds.push('recorder');
            drone.cheer();
            grant(notable('data', 'Log found', 'SLED 2 recorder', 'The first crew\'s lamp notes.'));
            if (!save.blueprints.includes('light')) hud.showReading('SLED 2 recorder', 'A crackle, then a tired, happy voice.\n\n"Lamp trial nine. We stopped fighting the dark and went to ask the experts. The little glowfins under the ledge gather their light, they don\'t burn it. Took one home, fed it by hand. Second supper, it showed us everything."', 'The glowfins live in the dark grotto under the ledge.');
            // P11.1: the sled's salvage, once a save. Older saves that already took the recorder never get here.
            if (!save.tips.includes('recorderhaul')) {
              save.tips.push('recorderhaul');
              refund({ scrap: 6, copper: 2 });
              hud.refreshInventory();
              grant(notable('piece', 'Salvage', 'SLED 2 spares', '6 scrap metal and 2 copper nodules.'));
              hud.note('Sled spares salvaged: +6 scrap metal, +2 copper nodules.');
              persist();
            }
          },
        };
      if (bootsMissing && Math.hypot(diver.x - BOOT_LOCKER_X, diver.y - groundY(BOOT_LOCKER_X) + 32) < 100) {
        holdAct = {
          key: 'bootlocker', label: 'Recover damaged mag-boots', seconds: 1.2,
          done: () => {
            save.blueprints.push('boots');
            grant(notable('gear', 'Recovered', 'Damaged mag-boots', 'Restore in the Workshop.'));
            hud.note('The crew walked through the Race in these. Restore them in a Workshop with 2 plating, 3 copper and 2 resin.');
          },
        };
      }
      // Milestone 8 part 2: the Corvina.
      const near = (p: { x: number; y: number }, r = 100) => Math.hypot(diver.x - p.x, diver.y - p.y) < r;
      // The walkable base: in through a dome's airlock.
      for (const p of layout.pieces) {
        if (p.kind !== 'dome') continue;
        const r = pieceRect(p);
        const atDome = diver.x > r.x + 10 && diver.x < r.x + r.w - 10 && diver.y > r.y - 45 && diver.y < r.y + r.h + 45;
        if (!atDome && !near(airlockOutside(p), 95)) continue;
        if (!isDone(p)) infoAct = 'Dome habitat: still a frame. The drone has to finish it before the airlock works.';
        else
          holdAct = {
            key: 'enterbase' + p.id,
            door: true,
            label: 'Go in through the airlock',
            seconds: 0.6,
            done: () => enterBase(p.id),
          };
      }
      if (!hasGear(save, 'tow') && near({ x: CV_HATCH.x, y: CV_HATCH.y - 30 }, 90))
        infoAct = save.blueprints.includes('tow') ? 'Restore your grapple in the Workshop before entering.' : save.finds.includes('towcoil') ? 'Your grapple is seized. A tinker crab that trusts Kestrel can free it.' : 'Recover the grapple from the trawler west of here first.';
      else if (!save.corvina.hatch && near({ x: CV_HATCH.x, y: CV_HATCH.y - 30 }, 90)) {
        if (hasGear(save, 'cutter'))
          holdAct = {
            key: 'cvhatch',
            label: 'Cut the deck hatch open',
            seconds: 3,
            done: () => {
              save.corvina.hatch = true;
              drone.cheer();
              grant(notable('cutter', 'Way opened', 'The Corvina’s deck hatch'));
              hud.note("The hatch drops into the dark. A ladder leads down into the Corvina: hold Collect to climb in.");
            },
          };
        else infoAct = 'Deck hatch, welded shut: a cutter torch would open it';
      } else if (save.corvina.hatch && near({ x: CV_HATCH.x, y: CV_HATCH.y - 30 }, 90))
        holdAct = {
          key: 'cventer',
          door: true,
          label: 'Climb down into the Corvina',
          seconds: 0.8,
          done: () => enterCorvina(),
        };
      if (save.hiddenOpen && !save.hiddenLooted && near({ x: HIDDEN.room.x, y: HIDDEN.room.y + 20 }, 110))
        holdAct = {
          key: 'hiddenlocker',
          label: 'Open the old salvage locker',
          seconds: 2,
          done: () => {
            save.hiddenLooted = true;
            save.whorls.push('whorl-hidden');
            save.bag.brass += 3;
            hud.refreshInventory();
            grant(notable('whorl', 'Echo whorl', `Echo whorl ${save.whorls.length}`, 'And 3 brass fittings beside it.', 'choir'));
            hud.note(`Inside the locker: 3 brass fittings and an Echo whorl (${save.whorls.length}), glowing in colours nothing else on the reef does.`);
          },
        };
      // Milestone 9: the rusted strongbox in the west kelp forest pocket. A grown tinker crab picks its lock.
      if (save.forestKelpCut && !save.lockerOpen && near({ x: Scenery.LOCKER.x, y: Scenery.LOCKER.y - 24 }, 80)) {
        const crabJar = [save.jar, save.jar2].find(c => c?.species === 'crab' && c.stage === 'grown');
        const crabName = crabJar?.keep ? creatureName(crabJar.keep) : 'the tinker crab';
        if (crabJar)
          holdAct = {
            key: 'crablock',
            label: `Let ${crabName} pick the lock`,
            seconds: 2.6,
            done: () => {
              save.lockerOpen = true;
              save.bag.bloom += 3;
              hud.refreshInventory();
              scenery.setLocker(true);
              drone.cheer();
              grant(notable('creature', 'Puzzle solved', '3 glowing blooms', 'The strongbox gives way.', 'life'));
              hud.showReading(
                'The scored strongbox',
                `${crabName === 'the tinker crab' ? 'The crab' : crabName} clambers onto the padlock, works its fine claws into the keyhole, and with a crunch of rust the shackle drops. Inside, rooted in the damp lining: three glowing blooms.\n\nThey grow only where no lamp has ever shone. A shut box is dark enough. So is the deepest water in the kelp caves.`,
                `3 glowing blooms are in your bag. ${crabName === 'the tinker crab' ? 'The crab' : crabName} climbs back into the jar.`,
              );
            },
          };
        else {
          infoAct = investigateCreatureSite('crab');
          // The cache and the strongbox occupy the same small room. Leave the cache
          // action available on its own side, while examining the scored padlock.
          if (holdAct?.key === 'hiddenlocker' && near({ x: Scenery.LOCKER.x, y: Scenery.LOCKER.y - 24 }, 46)) holdAct = null;
        }
      }
      // The flow vane's winch, on the far side of the race.
      const vw = Scenery.vaneWinchPoint();
      if (!save.vane && Math.hypot(diver.x - vw.x, diver.y - vw.y) < 110)
        holdAct = {
          key: 'vane',
          label: 'Wind the flow vane winch',
          seconds: 3,
          done: () => {
            save.vane = true;
            race.vane = true;
            drone.cheer();
            grant(notable('gear', 'Route opened', 'The flow vane', 'KS-1 can cross above the race.'));
            shake = Math.max(shake, 0.18);
            hud.note('The flow vane locks in place. Silt rolls down the face of the shelf as the upper water clears. KS-1 now has a permanent route over the race.');
          },
        };
      // Sealed hatches on the small wrecks: the cutter torch opens them.
      for (const w of WRECKS) {
        const hy = groundY(w.hatchX) - 70;
        if (save.hatches.includes(w.id) || Math.hypot(diver.x - w.hatchX, diver.y - hy) > 110) continue;
        if (hasGear(save, 'cutter'))
          holdAct = {
            key: 'hatch-' + w.id,
            label: 'Cut the sealed hatch open',
            seconds: 3,
            done: () => {
              save.hatches.push(w.id);
              drone.cheer();
              if (w.id === 'trawler') {
                save.tanks.push('tank-trawler');
                save.oxygen = maxOxygen(save);
                grant(tankReward(TANK_BONUS));
                if (!save.blueprints.includes('tow') && !hasGear(save, 'tow') && !save.finds.includes('towcoil')) save.finds.push('towcoil');
                grant(notable('gear', 'Recovered', 'Damaged grapple', 'Its drum is seized solid.'));
                hud.toast('An emergency air cylinder and a damaged grapple! Its drum is seized. A tinker crab that trusts Kestrel could pick it free.', 'big');
              } else {
                save.bag.plate += 3;
                save.bag.brass += 2;
                hud.refreshInventory();
                grant(notable('piece', 'Salvage', 'A dry cargo locker', '3 hull plating and 2 brass fittings.'));
                hud.note('The hatch falls open onto a dry cargo locker: 3 hull plating and 2 brass fittings, still crated.');
              }
            },
          };
        else infoAct = 'Sealed hatch, rusted shut: a cutter torch would open it';
      }
      if (Math.hypot(diver.x - CORVINA.doorX, diver.y - (groundY(CORVINA.doorX) - 90)) < 140) {
        if (save.corvina.door)
          holdAct = {
            key: 'cvdoorenter',
            door: true,
            label: 'Go in through the seaward bulkhead',
            seconds: 0.7,
            done: () => enterCorvina('door'),
          };
        else infoAct = "The Corvina's bulkhead is sealed from inside. The service hatch is on deck, above the stern.";
      }
      // Kelp Caves climax & permanent shortcut: the outflow flume beside the survey cache, and its grate on the upper shelf.
      if (near(KC_FLUME.valve, 125)) {
        if (canOpenKcFlume(save))
          holdAct = {
            key: 'kcflume-open',
            label: 'Unseal the limestone outflow sluice',
            seconds: 1.8,
            done: () => {
              save.kcFlumeOpen = true;
              drone.cheer();
              shake = Math.max(shake, 0.35);
              grant(major('gear', 'Shortcut opened', 'The outflow flume', 'Rushing cave water launches you straight to the upper shelf.'));
              hud.note('The sluice wheel gives way! Rushing water roars up the limestone chimney and carries you to the upper shelf!');
              flumeRide = { t: 0, up: true, x0: diver.x, y0: diver.y, x1: KC_FLUME.top.x, y1: KC_FLUME.top.y };
            },
          };
        else if (save.kcFlumeOpen)
          holdAct = {
            key: 'kcflume-up',
            label: 'Ride the outflow flume to the upper shelf',
            seconds: 0.6,
            done: () => {
              sound.release();
              flumeRide = { t: 0, up: true, x0: diver.x, y0: diver.y, x1: KC_FLUME.top.x, y1: KC_FLUME.top.y };
            },
          };
        else infoAct = 'Sealed outflow sluice: check the survey cache beside it first';
      } else if (save.kcFlumeOpen && near(KC_FLUME.top, 135)) {
        holdAct = {
          key: 'kcflume-down',
          label: 'Dive down the cave sluice shaft',
          seconds: 0.7,
          done: () => {
            sound.hatchCue(true);
            flumeRide = { t: 0, up: false, x0: diver.x, y0: diver.y, x1: KC_FLUME.valve.x - 55, y1: KC_FLUME.valve.y };
          },
        };
      }
      // Milestone 7 part 2: the finds in the kelp caves.
      for (const k of Object.keys(KC_FINDS) as (keyof typeof KC_FINDS)[]) {
        const f = FIND_INFO[k];
        const got = save.finds.includes(k) || save.blueprints.includes(f.research);
        if (!got && Math.hypot(diver.x - KC_FINDS[k].x, diver.y - f.y) < 120)
          holdAct = {
            key: 'find-' + k,
            label: f.label,
            seconds: 1.8,
            done: () => {
              // P11b: the nursery log is lore only since the Creature room was retired.
              if (k === 'nurserylog') {
                save.finds.push(k);
                drone.cheer();
                grant(notable('data', 'Log found', FINDS[k].name, 'The first crew wrote about raising young.'));
              } else takeFind(k);
              hud.toast(f.toast, 'big');
            },
          };
      }
      // The brackets in the black chamber.
      BRACKETS.forEach((b, i) => {
        if (save.brackets[i] || Math.hypot(diver.x - b.x, diver.y - (b.y - 20)) > 110) return;
        if (save.bag.moss > 0)
          holdAct = {
            key: 'bracket' + i,
            label: 'Set lumen moss on the bracket',
            seconds: 1.2,
            done: () => {
              save.bag.moss--;
              save.brackets[i] = true;
              hud.refreshInventory();
              const n = save.brackets.filter(Boolean).length;
              if (n >= BRACKETS.length) grant(notable('light', 'Way lit', 'The black water', 'All four brackets glow.'));
              else reward.minor(null);
              hud.toast(n >= BRACKETS.length ? 'All four brackets glow: the way through the black water is lit.' : `The moss glows on the bracket (${n} of ${BRACKETS.length} lit).`, 'done');
            },
          };
        else infoAct = 'Old lamp bracket: bring lumen moss in your bag';
      });
      // The kelp wall in the seabed on the west side of the kelp forest.
      const fkw = { x: (FOREST_KELP_WALL.x0 + FOREST_KELP_WALL.x1) / 2, y: (FOREST_KELP_WALL.y0 + FOREST_KELP_WALL.y1) / 2 };
      if (!save.forestKelpCut && Math.hypot(diver.x - fkw.x, diver.y - fkw.y) < 130) {
        if (hasGear(save, 'cutter'))
          holdAct = {
            key: 'kwall',
            label: 'Cut through the kelp wall',
            seconds: 2.6,
            done: () => {
              save.forestKelpCut = true;
              forestKelpWall.cut = true;
              scenery.setForestKelpCut(true);
              drone.cheer();
              grant(notable('cutter', 'Way opened', 'Sunken kelp pocket', 'A rusted strongbox rests below.'));
              hud.note('The cutter torch clears the kelp wall. A rusted strongbox sits in the hollow below.');
            },
          };
        else infoAct = 'Kelp wall in the seabed: far too thick. A cutter torch would cut it.';
      }
      // The kelp wall across the side passage off the hall.
      const kw = { x: (KELP_WALL.x0 + KELP_WALL.x1) / 2, y: (KELP_WALL.y0 + KELP_WALL.y1) / 2 };
      if (!save.kelpCut && Math.hypot(diver.x - kw.x, diver.y - kw.y) < 140) {
        if (hasGear(save, 'cutter'))
          holdAct = {
            key: 'kwall',
            label: 'Cut through the kelp wall',
            seconds: 3,
            done: () => {
              save.kelpCut = true;
              kelpWall.cut = true;
              drone.cheer();
              grant(notable('cutter', 'Way opened', 'The kelp wall', 'Something glints beyond.'));
              hud.note('The cutter torch burns through the kelp wall. Something glints in the little chamber beyond.');
            },
          };
        else infoAct = 'Kelp wall: far too thick. A cutter torch would cut it.';
      }
      // ---- Milestone 10: the trench ----
      // The relay buoy on the rim: the first pattern spool.
      const takeSpool = (id: string, label: string, text: string) => ({
        key: 'spool-' + id,
        label,
        seconds: 1.6,
        done: () => {
          if (!save.signals.found.includes(id)) save.signals.found.push(id);
          drone.cheer();
          grant(notable('fragment', 'Signal found', 'Pattern spool', 'A Signal array could read it.', 'choir'));
          hud.toast(text, 'big');
        },
      });
      if (!save.signals.found.includes('sig1') && near({ x: TR_BUOY.x, y: groundY(TR_BUOY.x) - 40 }, 130))
        holdAct = takeSpool(
          'sig1',
          "Take the pattern spool from the buoy's recorder",
          'A pattern spool: hours of recorded light, rings and ribbons in colours nothing on the reef makes. A Signal array at the base could read it.',
        );
      // The crushed probe on ledge A: its hull stress logs (depth plating).
      const gotLogs = save.finds.includes('hulllogs') || save.blueprints.includes('plating');
      if (!gotLogs && near({ x: TR_PROBE.x, y: groundY(TR_PROBE.x) - 60 }, 130))
        holdAct = {
          key: 'hulllogs',
          label: "Pull the probe's stress recorder",
          seconds: 2,
          done: () => {
            takeFind('hulllogs');
            hud.toast("The probe's stress recorder: where its hull buckled, and the stronger skin its makers drew next: a deep shell for KS-1. The Moon pool dock can build it now.", 'big');
          },
        };
      // The sealed chimney across the cleft: a grown cinder snail grazes it away.
      if (!save.cleftOpen && near({ x: CLEFT.x + 40, y: CLEFT.y }, 120)) {
        const snailJar = [save.jar, save.jar2].find(c => c?.species === 'snail' && c.stage === 'grown');
        const snailName = snailJar?.keep ? creatureName(snailJar.keep) : 'the cinder snail';
        if (snailJar)
          holdAct = {
            key: 'snailgraze',
            label: `Let ${snailName} graze the chimney`,
            seconds: 4,
            done: () => {
              save.cleftOpen = true;
              cleft.open = true;
              shake = Math.max(shake, 0.27);
              drone.cheer();
              grant(major('creature', 'Puzzle solved', 'The cleft is open', `${snailName === 'the cinder snail' ? 'The snail' : snailName.replace(/^./, (m) => m.toUpperCase())} grazed the chimney away.`, 'life'));
              hud.showReading(
                'The chimney gives way',
                `${snailName === 'the cinder snail' ? 'The snail' : snailName} creeps out of the jar onto the hot crust and starts to graze, its ember seams brightening. Scale by scale the young chimney thins, cracks, and slumps into gravel. Beyond it, a dark cleft runs back into the rock.\n\n${snailName === 'the cinder snail' ? 'The snail' : snailName} climbs back into your jar, warm and pleased with itself.`,
                'The cleft is open.',
              );
            },
          };
        else infoAct = investigateCreatureSite('snail');
      }
      // In the cleft: a Fulmar cargo pod with the PS-2 drawings and a pattern spool.
      if (save.cleftOpen) {
        const fy = CLEFT.room.y + CLEFT.room.ry - 40;
        const gotPlans = save.finds.includes('ps2plans') || save.blueprints.includes('psuit2');
        if (!gotPlans && near({ x: CLEFT_FINDS.plans.x, y: fy }, 90))
          holdAct = {
            key: 'ps2plans',
            label: 'Take the drawings from the cargo pod',
            seconds: 1.8,
            done: () => {
              takeFind('ps2plans');
              hud.showReading(
                'PS-2 suit drawings',
                "A Fulmar cargo pod, fallen from a supply run and wedged in the cleft. Inside, in a sealed tube: drawings for the station's own deep suit. Vent-ore rings, a forged collar, rated to 110 m.\n\nA Workshop can build it. With it you could reach the trench floor, and the station.",
                'Learned: a Workshop can build it.',
              );
            },
          };
        if (!save.signals.found.includes('sig2') && near({ x: CLEFT_FINDS.spool.x, y: fy }, 70))
          holdAct = takeSpool('sig2', 'Take the pattern spool from the pod', 'A second pattern spool, labelled in grease pencil: "FULMAR · ANSWER?" ' + signalArrayNote(save));
      }
      // The Fulmar's airlock hatch, on top of the station, plus the east hydrophone shortcut hatch.
      if (near({ x: FULMAR_HATCH.x, y: FULMAR_HATCH.y - 50 }, 100)) {
        if (!save.fulmar.open)
          holdAct = {
            key: 'fulmarhatch',
            label: 'Wind the airlock hatch open',
            seconds: 2.6,
            done: () => {
              save.fulmar.open = true;
              drone.cheer();
              grant(notable('gear', 'Way opened', 'The Fulmar’s hatch'));
              hud.note("The wheel grinds round and the hatch lifts. The airlock below is still sealed against the sea: the station's insides are dry. Hold Collect to climb in.");
            },
          };
        else holdAct = { key: 'fulmarenter', door: true, label: 'Climb down into the Fulmar', seconds: 0.8, done: () => enterFulmar() };
      } else if (near(FULMAR_EAST_EXIT, 115)) {
        if (save.fulmarEscape)
          holdAct = {
            key: 'fulmareastin',
            door: true,
            label: 'Climb in through the east hydrophone hatch',
            seconds: 0.7,
            done: () => enterFulmar(true),
          };
        else infoAct = 'East hydrophone escape hatch: dogged shut from inside the Fulmar';
      }
      // ---- Milestone 11: the sanctum ----
      const hasReson = hasGear(save, 'resonator');
      const singAt = (key: string, label: string, done: () => void) => ({ key, label, seconds: 3, done });
      // The door in the trench floor opens only to a hull settled on its ring (the KS-1 block below).
      if (!save.sanctum.door && near({ x: SANCTUM.door.x, y: SANCTUM.door.y - 50 }, 150))
        infoAct = !save.scans.includes('sdoor')
          ? 'A disc of pale stone in the floor, leaking light. Swim closer.'
          : hasReson
            ? "The stone hums with Kestrel's hoop, but stays shut. Its ring is as wide as KS-1's hatch: settle her on it."
            : "A door of pale stone. It doesn't open to touch. The ring round it is as wide as a submersible's hatch.";
      // The song-locks across the narrows.
      SANCTUM.locks.forEach((l, i) => {
        if (save.sanctum.locks[i] || Math.abs(diver.x - l.x) > 150 || Math.abs(diver.y - l.y) > l.r + 60) return;
        if (hasReson)
          holdAct = singAt(`sing-lock${i}`, 'Sing to the song-lock', () => {
            save.sanctum.locks[i] = true;
            drone.cheer();
            grant(notable('fragment', 'Song-lock opened', i === 0 ? 'The great hall' : 'The deepest pool', '', 'choir'));
            hud.note(i === 0 ? 'The lens of light shivers, sings back, and folds itself away into the stone. The great hall lies beyond.' : 'The second lock sings with you and parts. The way down to the deepest pool is open.');
          });
        else infoAct = 'A song-lock: it parts only for the resonator.';
      });
      // The heart's arch, on the deep pool's floor.
      if (near({ x: SANCTUM.heart.x, y: SANCTUM.heart.y - 60 }, 120))
        holdAct = { key: 'heartenter', door: true, label: 'Go in through the glowing arch', seconds: 1, done: () => enterHeart() };
      // The Choir gates (after contact): home, and back.
      if (save.sanctum.contact) {
        if (near({ x: SANCTUM.gate.x, y: SANCTUM.gate.y }, 120))
          holdAct = { key: 'gatehome', label: 'Step through the Choir gate (home)', seconds: 1.2, done: () => choirGate(true) };
        if (near({ x: SANCTUM.homeGate.x, y: SANCTUM.homeGate.y - 110 }, 130))
          holdAct = { key: 'gatesanctum', label: 'Step through the Choir gate (to the sanctum)', seconds: 1.2, done: () => choirGate(false) };
      }
      // Planting an air relay on open seabed, away from the base and the caves.
      if (save.relayKits > 0) {
        const gyHere = groundY(Math.max(SEA_X0, Math.min(WORLD_W, diver.x)));
        const onFloor = gyHere - diver.y < 100 && gyHere - diver.y > 0 && gyHere > 200;
        const atBase = diver.x > GRID_X0 - 300 && diver.x < GRID_X1 + 300 && diver.y > 300;
        const spaced = save.relays.every((r) => Math.abs(r.x - diver.x) > 600);
        if (onFloor && !atBase && spaced && !inKelpCaves(diver.x, diver.y))
          holdAct = {
            key: 'relay',
            label: `Plant air relay AR-1 (${save.relayKits} carried)`,
            seconds: 2,
            done: () => {
              save.relays.push({ x: Math.round(diver.x), y: Math.round(gyHere) });
              save.relayKits--;
              scenery.setRelays(save.relays);
              hud.toast('Air relay planted. Breathe at its mooring, and wake up here after a blackout.', 'done');
            },
          };
      }
      const wp = Scenery.winchPoint();
      if (!save.boomOpen && Math.hypot(diver.x - wp.x, diver.y - wp.y) < 110)
        holdAct = {
          key: 'winch',
          label: 'Wind the boom winch',
          seconds: 3,
          done: () => {
            save.boomOpen = true;
            boom.open = true;
            drone.cheer();
            grant(notable('gear', 'Route opened', 'The boom gate', 'KS-1 can cross into the kelp forest.'));
            hud.note('The boom gate grinds up out of the water. The sub can now cross the shelf on top of the east cliff, into the kelp forest.');
          },
        };
    }
    // The Choir's door (Colin, Dec 22, 2026): "you need to dock with the entrance to where the seahorses live". KS-1 settles
    // on the stone ring, sings through her hull, and the door opens under her keel hatch. She waits there with air.
    if (atRing && S && blackout === 0 && inControl) {
      if (!S.ring)
        holdAct = {
          key: 'ring',
          label: 'Settle KS-1 on the stone ring',
          seconds: 1,
          done: () => {
            S.ring = true;
            clampFree = false;
            sub.vx = sub.vy = 0;
            sound.hatchCue(true);
            hud.toast(
              save.sanctum.door
                ? 'KS-1 settles on the ring. Her keel hatch leads down.'
                : hasGear(save, 'resonator')
                  ? 'KS-1 settles on the ring, and the stone grips her hull. It is listening.'
                  : 'KS-1 settles on the ring, and the stone grips her hull. It is listening for a song she does not know yet.',
              'done',
            );
          },
        };
      else if (save.sanctum.door) holdAct = { key: 'ringdown', door: true, label: 'Swim down through the keel hatch', seconds: 0.6, done: () => leaveSub(true) };
      else if (hasGear(save, 'resonator'))
        holdAct = {
          key: 'sing-door',
          label: 'Sing through the hull',
          seconds: 3,
          done: () => {
            save.sanctum.door = true;
            drone.cheer();
            grant(major('fragment', 'The door opens', 'The sanctum', 'The Choir’s song answers yours.', 'choir'));
            hud.showReading(
              'The door opens',
              "KS-1's whole hull starts to hum, then to sing: a pattern of light, rings inside rings, cyan into violet. The grooves in the stone take it up, brighter and brighter, until the disc beneath her is ringing like a struck glass.\n\nThen it parts. Petals of stone fold back into the rock, and below the keel hatch a shaft falls away, lit from inside. Warm water breathes up out of it.",
              'KS-1 holds the ring and waits here with her air. Inside, the water holds no weight: no crush depth. Your own tank has to last to the arch at the bottom, where there is air.',
            );
          },
        };
      else infoAct = 'The ring holds her fast. It is listening for a song: the Signal array has to read all four patterns.';
    }
    // P38: a home for the friends of this stretch, built from what the press makes. KS-1 can hand parts over from her bay.
    const homeAt = blackout === 0 && inControl && !otherTarget && !holdAct && !infoAct
      ? homes.near(save, aboard ? sub.x : diver.x, aboard ? sub.y : diver.y, aboard ? 260 : 170) : null;
    if (homeAt) {
      const { id } = homeAt;
      if (homeBuilt(save, id)) {
        const names = residents(save, id).slice(0, 2).map((f) => f.name);
        if (names.length) infoAct = `Home of ${names.join(' and ')}`;
      } else {
        const carried = partsCarried(save, id);
        if (carried.length)
          holdAct = {
            key: `home-${id}`,
            label: `Build their home: ${carried.reduce((n, [, k]) => n + k, 0)} pieces`,
            seconds: 1.6,
            done: () => {
              const { done } = giveParts(save, id);
              hud.refreshInventory();
              if (!done) {
                hud.toast(`It is taking shape. Still needs ${partsText(partsLeft(save, id))}.`, 'done');
                return;
              }
              wildlife.settle(save);
              drone.cheer();
              // Nothing covers the last plates going on: the card waits for them.
              homeNews = { id, wait: 1.6 };
            },
          };
        else infoAct = `A home for friends needs ${partsText(partsLeft(save, id))}`;
        if (!save.tips.includes('home-ring')) {
          save.tips.push('home-ring');
          hud.toast('Your friends have laid a ring of shells. A home could stand here. Bring what your press makes.', 'big');
        }
      }
    }
    // Milestone 8 part 2: heavy salvage, lifted by the sub's grabber and lowered onto a salvage crane.
    if (aboard && grab && S && S.stage === 'built' && blackout === 0 && inControl && !otherTarget) {
      const claw = sub.clawPoint();
      if (!S.salvage) {
        for (const sv of SALVAGE) {
          if (sv.id in save.salvageTaken || Math.hypot(claw.x - sv.x, claw.y - (groundY(sv.x) - 30)) > 170) continue;
          holdAct = {
            key: 'lift-' + sv.id,
            label: 'Lift the salvage',
            seconds: 2,
            done: () => {
              S.salvage = sv.id;
              save.salvageTaken[sv.id] = save.playSeconds;
              hud.toast(
                layout.pieces.some((p) => p.kind === 'crane')
                  ? 'Salvage hooked! Take it home and lower it onto the salvage crane.'
                  : 'Salvage hooked! A salvage crane at the base could break it down.',
                'done',
              );
            },
          };
        }
      } else {
        const crane = layout.pieces.find((p) => {
          if (p.kind !== 'crane' || !isDone(p)) return false;
          const r = pieceRect(p);
          return Math.hypot(sub.x - (r.x + r.w / 2), sub.y - (r.y + r.h / 2)) < 380;
        });
        if (crane) {
          if (layout.powered.has(crane.id))
            holdAct = {
              key: 'lower-salvage',
              label: 'Lower the salvage onto the crane',
              seconds: 1.5,
              done: () => {
                S.salvage = null;
                save.craneQueue++;
                hud.toast(`The crane takes the salvage (${save.craneQueue} waiting). It breaks each piece into 4 scrap, 2 brass and 1 hull plating.`, 'done');
              },
            };
          else infoAct = 'The salvage crane has no power';
        }
      }
    }
    let baseAct: { label: string; run: () => void } | null = null;
    if (!otherTarget && !atRing && blackout === 0 && inControl && !diver.surfaced) {
      const trayN = tankHere ? MATERIALS_LIST.reduce((a, k) => a + (save.tankData[String(tankHere.id)]?.out?.[k] ?? 0), 0) : 0;
      const carried = MATERIALS_LIST.reduce((a, k) => a + save.bag[k], 0);
      if (tankHere && save.jar) {
        const id = tankHere.id;
        const sp = SPECIES[save.jar.species];
        const full = creaturesIn(save, id).length >= tankCapacity(layout, id, save);
        const what = save.jar.stage === 'egg' ? sp.eggName : save.jar.stage === 'young' ? sp.youngName : sp.name.toLowerCase();
        baseAct = { label: full ? `Tank ${tankNumber(layout, id)} is full` : `Put ${what} in tank ${tankNumber(layout, id)} · ${fitNote(save, id, save.jar.species).text.toLowerCase()}`, run: () => depositJar(id) };
      } else if (tankHere && trayN) {
        const id = tankHere.id;
        baseAct = { label: `Take ${trayN} from tank ${tankNumber(layout, id)}'s tray`, run: () => takeTray(id) };
      } else if (!aboard && save.bottles?.waiting.length && Math.hypot(driftBottle.x - diver.x, driftBottle.y - diver.y) < 130) {
        baseAct = { label: 'Open the bottle', run: uncork };
      } else if (linnea.present && Math.hypot(linnea.x - (aboard ? sub.x : diver.x), linnea.y - (aboard ? sub.y : diver.y)) < LINNEA_TALK_RANGE + (aboard ? 60 : 0)) {
        // Phase 18: Linnea only speaks when Kestrel comes up to her and asks.
        // Phase 21: carrying a creature she asked for, the offer says so.
        const wish = !linneaSay.hasMore && [save.jar, save.jar2].some((j) => j && j.stage !== 'egg' && save.requests?.active.some((q) => matchesRequest(q, j.species, j.keep ? traitsOf(j.keep) : j.traits ?? { colour: -1, pattern: -1 })));
        baseAct = { label: linneaSay.hasMore ? 'Listen to Linnea' : wish ? 'Show Linnea your creature' : 'Talk to Linnea', run: () => talkToLinnea() };
      } else if (Math.hypot(supplyBuoy.x - (aboard ? sub.x : diver.x), supplyBuoy.y - (aboard ? sub.y : diver.y)) < 140 + (aboard ? 60 : 0)) {
        baseAct = { label: orderReady(save) ? 'Linnea’s order is ready to hand over' : 'See what Linnea needs', run: () => exchangePanel.show() };
      } else if (carried > 0 && Math.hypot(BUOY_X - (aboard ? sub.x : diver.x), groundY(BUOY_X) - 20 - (aboard ? sub.y : diver.y)) < 115) {
        baseAct = {
          label: `Stash ${carried} item${carried === 1 ? '' : 's'} in intake locker`,
          run: () => unloadAtPod({ powered: true, frame: false }),
        };
      }
    }
    if (!holdAct && !infoAct && !baseAct && !otherTarget && !aboard && blackout === 0 && inControl && !diver.surfaced) {
      const it = starAct(true);
      if (it && typeof it !== 'string') holdAct = it;
    }
    if (!holdAct || holdAct.key !== holdKey) holdProgress = 0;
    holdKey = holdAct?.key ?? '';
    // KS-1 hands parts to a home with or without a grabber. A stray is let go with his head above the water too.
    const handing = inControl && s.collect && (holdAct?.key === 'stray-go' || (aboard && (!!holdAct?.key.startsWith('home-') || holdAct?.key === 'passage')));
    if (holdAct && (collectHeld || handing) && (speed < 70 || holdAct.key === 'passage' || holdAct.key === 'stray-go') && !(holdAct.door && s.doorLocked)) {
      holdProgress += dt / holdAct.seconds;
      if (holdProgress >= 1) {
        holdProgress = 0;
        const doneWork = holdWork(holdAct.key);
        if (doneWork) sound.holdDone(doneWork, workAt ? workAt.x - diver.x : 0);
        holdAct.done();
        holdAct = null;
        holdKey = '';
        persist();
      }
    } else holdProgress = Math.max(0, holdProgress - dt * 0.5);
    // A creature works beside its diver, returning to the jar as the hold completes.
    const workSpecies = holdAct?.key === 'crablock' ? 'crab' : holdAct?.key === 'snailgraze' ? 'snail' : null;
    if (workingSpecimen && (holdProgress === 0 || workSpecies !== workingSpecimen.species)) {
      workingSpecimen.destroy();
      workingSpecimen = null;
    }
    if (workSpecies && holdProgress > 0) {
      if (!workingSpecimen) {
        const jar = [save.jar, save.jar2].find(c => c?.species === workSpecies && c.stage === 'grown');
        workingSpecimen = new Critter(workSpecies, 'grown', jar?.keep?.id ?? 1, jar?.keep?.traits ?? jar?.traits, livingCreatures);
        escort.view.addChild(workingSpecimen.view);
        escort.emissive.addChild(workingSpecimen.emissive);
        escort.glow.addChild(workingSpecimen.glow);
      }
      const target = workSpecies === 'crab' ? { x: Scenery.LOCKER.x - 20, y: Scenery.LOCKER.y - 22 } : { x: CLEFT.plug.x1 + 3, y: CLEFT.y + 16 };
      const reach = smooth(holdProgress / 0.22) * smooth((1 - holdProgress) / 0.18);
      const face = Math.sign(target.x - diver.x) || diver.facing;
      const x = diver.x + (target.x - diver.x) * reach;
      const y = diver.y + (target.y - diver.y) * reach;
      workingSpecimen.update(dt, time, x, y, face * (reach > 0.96 ? 10 : 40), 0, { vigour: 1, size: 0.95 });
    }
    // Milestone 11: the resonator sings while you hold Collect at a door, and the song spreads in rings.
    {
      const singing = !!holdAct && holdAct.key.startsWith('sing') && collectHeld ? 1 : 0;
      diver.singing += (singing - diver.singing) * Math.min(1, dt * 4);
      if (diver.singing > 0.02) scenery.sanctum.song = { ...(aboard ? { x: sub.x, y: sub.y + 40 } : diver.resonPoint()), k: Math.min(1, holdProgress * 1.2) };
      else scenery.sanctum.song = null;
    }
    boomT += ((save.boomOpen ? 1 : 0) - boomT) * Math.min(1, dt * 0.8);
    scenery.setBoom(boomT > 0.995 ? 1 : boomT);
    race.vane = save.vane;
    vaneT += ((save.vane ? 1 : 0) - vaneT) * Math.min(1, dt * 0.6);
    scenery.setVane(vaneT > 0.995 ? 1 : vaneT);
    if (baseAct && collectTap) baseAct.run();
    // A door or a job in reach goes before a nodule the full bag has no room for.
    otherWork = !!holdAct || !!baseAct;

    // P13k: Collect held near the broken drone, with nothing else in reach, but too far to work on it.
    if (collectHeld && !atDrone && !pt && !wildTarget && drone.mode === 'stranded' && Math.hypot(diver.x - drone.x, diver.y - drone.y) < 6 * 75 && time - fullWarnAt > 4) {
      fullWarnAt = time;
      hud.toast('Too far from the drone: swim right up to it (within about 2 m)', 'warn');
    }
    // Holding Collect steadies Kestrel for a creature, the drone or a find as it does for a material.
    gatherHold ||= !aboard && collectHeld && (wildOk || (atDrone && !missing.length) || (!!holdAct && !holdAct.door));
    if (pool && diver.surfaced) {
      hud.setCollect(null, 0);
      hud.setBanner(poolLadder ? 'Swim up to climb onto the catwalk' : 'Swim to the ladder on the right');
    }
    else if (holdAct) hud.setCollect(holdAct.label, holdProgress);
    else if (infoAct && !baseAct) hud.setCollect(infoAct, 0, false, true);
    else if (baseAct) hud.setCollect(baseAct.label, 0, true);
    else if (aboard && !grab) hud.setCollect(null, 0);
    else if (atDrone) {
      // P13k: say what is happening while Collect is held on the drone.
      hud.setCollect(missing.length ? `Repair drone: need ${missing.join(', ')}` : repairing && drone.repairProgress > 0 ? 'Repairing…' : 'Repair build drone', drone.repairProgress, false, missing.length > 0);
      if (collectHeld && missing.length && time - fullWarnAt > 4) {
        fullWarnAt = time;
        hud.toast(`Missing: ${missing.join(', ')}`, 'warn');
      }
    } else if (pickups.relic && !diver.surfaced) hud.setCollect(Pickups.relicLabel(pickups.relic.kind), 0, true);
    else if (wildTarget && wildBlocks) {
      const sp = SPECIES[wildTarget.species];
      hud.setCollect(
        !save.kit.jar
          ? 'No specimen jar yet'
          : !save.scans.includes(sp.scan)
          ? `Unknown creature: scan it first`
          : !wildAllowed(save, wildTarget.species)
            ? `Wild ${sp.name.toLowerCase()}: breed more at the base`
            : jarFull
            ? hasGear(save, 'satchel') ? 'Jar and satchel full' : 'Specimen jar full'
            : wildTarget.stage === 'egg'
              ? `Ease ${sp.eggName} into jar`
              : `Coax ${sp.youngName} into jar`,
        wildlife.progress,
        false,
        !save.kit.jar || !save.scans.includes(sp.scan) || !wildAllowed(save, wildTarget.species) || jarFull,
      );
    } else if (pt && !diver.surfaced) {
      const fits = bagHasRoom(save, pt.kind);
      hud.setCollect(fits ? Pickups.actionLabel(pt.kind) : `Bag full: free ${kgShort(save, pt.kind)} kg`, pickups.progress, false, !fits);
    } else hud.setCollect(null, 0);

    // ---- Dive bag weight messages ----
    const lim = bagLimits(save);
    const kg = carriedKg(save);
    bagWeightNote();

    simBase(dt, { x: diver.x, y: diver.y, face: aboard ? sub.face : diver.facing, speed, repairing, aboard });

    // ---- Scanner ----
    const done = new Set(save.scans);
    const lpose = aboard ? sub.domePoint() : diver.lampPose();
    const scanned = scanner.update(dt, diver.x, diver.y, inControl && s.scan, done, lpose.x, lpose.y, inControl);
    // Let autosave batch background discoveries instead of writing on every fly-by.
    if (scanner.discoveries.length) save.scans.push(...scanner.discoveries);
    if (scanned) {
      save.scans.push(scanned);
      drone.cheer();
      hud.scanAnnounce(scanned);
      if (scanned === 'stelly') {
        grant(notable('creature', 'Kelp Forest resident', 'Stelly', 'A gentle spotted shark who surfaces now and then.', 'life'));
      }
      persist();
    }
    hud.setScanTarget(scanner.target?.id ?? null, scanner.progress);
    // A tap of Scan names everything nearby that is already in the log, for a few seconds.
    if (inControl && s.scanTap && save.scans.length) {
      idTimer = 6;
      scanner.pulseIdentify(diver.x, diver.y);
      sound.ping();
      // Milestone 8 part 2: the sonar pulse (every 6 s — works aboard KS-1 too if sonar or sonar dome is fitted).
      const canSonar = hasGear(save, 'sonar') || !!(aboard && S?.modules.includes('sdome'));
      const px = aboard ? sub.x : diver.x;
      const py = aboard ? sub.y : diver.y;
      if (canSonar && time - sonarAt > 6) {
        sonarAt = time;
        sound.sonar();
        let scared = 0;
        for (const l of lurkers.list) if (Math.hypot(l.denX - px, l.denY - py) < 750 && l.scare()) scared++;
        if (scared) hud.toast(`The sonar pulse rolls out: ${scared === 1 ? 'a lurker shrinks' : `${scared} lurkers shrink`} back into ${scared === 1 ? 'its den' : 'their dens'}.`);
        const deepScared = hunters.scare(px, py, aboard ? 950 : 800);
        if (deepScared) hud.toast(`The sonar pulse rolls out: ${deepScared === 1 ? 'the hunter turns' : `${deepScared} hunters turn`} away into the dark.`);
        if (!save.hiddenOpen && Math.hypot(px - HIDDEN.x, py - HIDDEN.y) < 700) {
          save.hiddenOpen = true;
          hidden.open = true;
          drone.cheer();
          grant(notable('sonar', 'Hidden chamber', 'Behind the silt', 'The pulse found a hollow.'));
          hud.note('The pulse comes back hollow: there is a chamber behind the silt slump at the foot of the shelf edge. The silt slides away.');
          persist();
        }
      }
    }
    idTimer = Math.max(0, idTimer - dt);

    // ---- After milestone 12: suit attachments and the sub's new modules ----
    gearFrame(dt, aboard, s, inControl);
    if (inControl && s.haul && !padNav.active) sendHaul();
    haulBtn.hidden = !save.kit.carrier || (!drone.hauling && !MATERIALS_LIST.some((k) => save.bag[k] > 0));
    haulBtn.classList.toggle('away', drone.hauling);

    for (const f of fish) {
      const x = f.view.x;
      const y = f.view.y;
      const nearby = Math.abs(x - camCX) < 800 && Math.abs(y - camCY) < 480;
      const currentY = livingCreatures && nearby && motion ? motion.sample(x, y, cameraFlow).y : 0;
      f.update(dt, time, diver.x, diver.y, currentY);
      if (motion && dt > 0 && Math.floor(time * 4) !== Math.floor((time - dt) * 4) && Math.abs(f.view.x - camCX) < 800 && Math.abs(f.view.y - camCY) < 480) {
        const vx = (f.view.x - x) / dt;
        const vy = (f.view.y - y) / dt;
        if (Math.hypot(vx, vy) > 35) motion.disturb({ x: f.wakePoint.x, y: f.wakePoint.y, vx, vy, radius: 49, strength: 0.64 });
      }
    }
    const [bx, by] = diver.bubblePoint();
    bubbles.update(dt, bx, aboard ? 0 : by, diver.vx, diver.vy, diver.takeBubbles());
    siltPuffs.update(dt);

    if (Math.hypot(s.moveX, s.moveY) > 0.2 && hintTimer === 0) hintTimer = 0.001;
    if (touchProfile && hintTimer <= 8) {
      const next = !hintTimer ? 'Drag on the left to swim'
        : scanner.target ? 'Hold the crosshair button to scan'
        : save.scans.length ? 'Stop near materials and hold Collect'
        : 'Swim closer to a plant or creature';
      if (touchHint.textContent !== next) touchHint.textContent = next;
    }

    if (hintTimer > 0) {
      hintTimer += dt;
      if (hintTimer > (touchProfile ? 8 : 2.5)) hintEl.classList.add('gone');
    }

    // Zoom out while building (the build camera is steered by pan and pinch).
    // P36a: closer while Linnea shows him what has grown.
    const showing = linnea.turned > 0 && linneaSay.shown && !aboard;
    const wantH = build.active
      ? build.cam.h
      : care.active
        ? VIEW_H_CARE
        : dockUI.active
          ? VIEW_H_DOCK
          : station.active
            ? VIEW_H_STATION
            : aboard
              ? VIEW_H_SUB * swimZoom
              : showing
                ? Math.min(VIEW_H * swimZoom, VIEW_H * 0.56)
                : VIEW_H * swimZoom * benchZoom;
    const viewW = easeView(dt, wantH, build.active ? 10 : 4);
    let [lookX, lookY] = aboard ? rideLook(sub) : swimLook(dt);
    if (build.active) {
      lookX = build.cam.x;
      lookY = build.cam.y;
    } else if (dockUI.active && dockUI.dockId !== null) {
      const d = layout.pieces.find((p) => p.id === dockUI.dockId);
      if (d) {
        const r = pieceRect(d);
        const panelW = Math.min(380, cssW * 0.46) + 24;
        lookX = r.x + r.w / 2 + panelW / zoom / 2;
        lookY = r.y + r.h / 2 + 10;
      }
    } else if (station.active && station.pieceId !== null) {
      const p = layout.pieces.find((q) => q.id === station.pieceId);
      if (p) {
        const r = pieceRect(p);
        const panelW = Math.min(380, cssW * 0.46) + 24;
        lookX = r.x + r.w / 2 + panelW / zoom / 2;
        lookY = r.y + r.h / 2 + 10;
      }
    } else if (care.active && care.tankId !== null) {
      // The tank sits in the left part of the screen, beside the care panel.
      const t = layout.pieces.find((p) => p.id === care.tankId);
      if (t) {
        const r = pieceRect(t);
        const panelW = Math.min(360, cssW * 0.44) + 24;
        lookX = r.x + r.w / 2 + panelW / zoom / 2;
        lookY = r.y + r.h / 2 + 10;
      }
    } else if (showing) {
      lookX = (diver.x + linnea.x * 2) / 3;
      lookY = linnea.y - 24;
    }
    const prevX = camCX;
    const prevY = camCY;
    const panelView = care.active || dockUI.active || station.active;
    followCamera(dt, [lookX, lookY], {
      rate: build.active ? 10 : 3.2, free: build.active, lift: !panelView,
      sky: care.active ? 0 : skyRoom(aboard ? sub.breaching : diver.breaching),
      // P40: each water has its own edges, and pack ice hides the home reef while the base is away.
      x0: past(diver.x) ? SEA_X0 : WORLD_X0, x1: past(diver.x) ? WORLD_X0 : ice.away ? PACK.x0 + 190 : WORLD_W, h: WORLD_H,
    });
    if (wake && motion) {
      const source = aboard ? sub : diver;
      const active = blackout === 0 && !peek && !isWaterAir(source.x, source.y) && (aboard ? !S?.docked : !diver.surfaced && !pocketAir);
      motion.setSwimmer(diver.x, diver.y, diver.vx - diver.current.x, diver.vy - diver.current.y,
        active && !aboard && !diver.clamped && !interior.active);
      trackWake(dt, source, aboard ? 83 : null, active, time);
      lighting.sea = waterTop(camCX);
      const flow = motion.sample(camCX, camCY, cameraFlow);
      lighting.setWaterFlow(flow.x, flow.y);
      const plume = ventLensAt(camCX, camCY);
      if (plume) lighting.setWaterLocal(plume.x, plume.y - 114, 2.6, 185, 0);
      else if (active && !aboard && redesigned) lighting.setSwimmerFlow(source.x, source.y, source.vx, source.vy);
      else lighting.setWaterLocal(source.x - source.vx * 0.24, source.y - source.vy * 0.24, active ? Math.min(0.79, Math.hypot(source.vx, source.vy) / 370) : 0, 108, 0);
      if (waterExp) {
        // Slot 1: KS-1 thruster refraction when outside piloting Kestrel (or Kestrel when aboard).
        const other = aboard ? diver : sub;
        const oSpd = Math.hypot(other.vx, other.vy);
        if (!aboard && S && !S.docked && oSpd > 24 && !isWaterAir(other.x, other.y)) {
          lighting.setWaterLocal(other.x - other.vx * 0.22, other.y - other.vy * 0.22, Math.min(0.65, oSpd / 340), 118, 1);
        } else {
          lighting.setWaterLocal(0, 0, 0, 1, 1);
        }
        // Slot 2: KD-1 propeller optical wake & subtle slipstream emission when moving underwater.
        droneWake(dt, lighting);
        // Slot 3: Nearest active Glowfin wakePoint or nearby school optical disturbance.
        let bestW: { x: number; y: number; d2: number; strength: number; radius: number } | null = null;
        for (const f of fish) {
          const wp = f.wakePoint;
          if (!wp.x && !wp.y) continue;
          const d2 = (wp.x - camCX) ** 2 + (wp.y - camCY) ** 2;
          if (d2 < 460 * 460 && (!bestW || d2 < bestW.d2)) bestW = { x: wp.x, y: wp.y, d2, strength: 0.42, radius: 74 };
        }
        if (!bestW) {
          for (const sc of schools) {
            const d2 = (sc.cx - camCX) ** 2 + (sc.cy - camCY) ** 2;
            if (d2 < 460 * 460 && (!bestW || d2 < bestW.d2)) bestW = { x: sc.cx, y: sc.cy, d2, strength: 0.34, radius: 96 };
          }
        }
        if (bestW) lighting.setWaterLocal(bestW.x, bestW.y, bestW.strength, bestW.radius, 3);
        else lighting.setWaterLocal(0, 0, 0, 1, 3);
      }
      lighting.setHeroClarity(diver.x, diver.y, 76, waterExp && !aboard && !interior.active);
    }
    if (!interior.active) {
      biomeGrounds.update(camX, camX + viewW, dt);
      if (!forestGroundDriven) {
        const nearForest = camX + viewW >= FOREST.x0 - 1100 && camX <= FOREST.x1 + 1100;
        if (nearForest !== stelly.active) stelly.setActive(nearForest);
      }
      if (stelly.active) {
        stelly.update(dt, time, diver.x, diver.y, sub.x, sub.y, aboard, camX, camX + viewW, surfaceMotion);
      }
    }
    scenery.update(time, diver.x, diver.y, diver.vx, camX, camX + viewW, motion, dt, diver.vy);
    const storedNow = MATERIALS_LIST.reduce((a, k) => a + save.stored[k], 0);
    const cap = storageCapacity(layout);
    baseView.update(dt, time, layout, cap ? storedNow / cap : 0, camX, camX + viewW, drone.welding?.id ?? null, readings);
    linesView.update(dt, factory, camX, camX + viewW);
    buildOverlay.view.visible = build.active;
    if (build.active) {
      const gs = build.ghostState();
      buildOverlay.update(
        time,
        layout,
        build.ghost && gs ? { ...build.ghost, ok: gs.ok } : null,
        build.link ? null : build.selected,
        build.linkPreview(),
        build.selectedLine !== null ? linesView.route(build.selectedLine) : null,
        build.portMarkers(),
        build.markScale(),
        build.ghostLinks()?.routes,
      );
    }
    for (const sc of schools) sc.update(dt, time, diver.x, diver.y, camX, camX + viewW, motion);
    for (const sc of basinSchools) sc.update(dt, time, diver.x, diver.y, camX, camX + viewW, motion);
    updateSea(dt);
    updateHill(dt, viewW);
    updateIce(dt, viewW);
    updateRiver(dt, viewW);
    updateVillage(dt, viewW);
    for (const sc of comebackList) if (sc.abundance > 0) sc.update(dt, time, diver.x, diver.y, camX, camX + viewW, motion);
    regrowth.update(time, camX, camX + viewW, (id) => seaLook[id]);
    homes.update(save, dt, time, camX, camX + viewW);
    if (homeNews && homes.stands(save, homeNews.id) && (homeNews.wait -= dt) <= 0) {
      const { id } = homeNews;
      homeNews = null;
      grant(major('creature', 'A home at sea', capital(stretchOf(id).name), `There is air here for you too. Its friends will send about ${homeRate(save, id)} pieces an hour to the base.`, 'life'));
    }
    if (!interior.active) {
      for (const sc of fangfishSchools) sc.update(dt, time, diver.x, diver.y, camX, camX + viewW, motion, camY, camY + viewH);
      trenchGlow.update(dt, time, diver.x, diver.y, camX, camX + viewW, camY, camY + viewH);
    }
    // Phase 21: creatures that know Kestrel swim to the glass when he is near (outside, or walking the base).
    tankLife.kestrel = interior.active ? null : { x: diver.x, y: diver.y };
    if (baseHooks) baseHooks.tankLife.kestrel = interior.active && inside === 'base' ? { x: interior.walker.x, y: interior.walker.y } : null;
    tankLife.update(dt, time, save, camX, camX + viewW);
    // While tending a tank, the diver and drone fade so they don't hide it.
    const fade = (care.active ? 0.12 : dockUI.active || station.active ? 0.3 : 1) * (boarding ? boardFade : 1);
    diver.view.alpha += (fade - diver.view.alpha) * Math.min(1, dt * 6);
    drone.view.alpha = drone.emissive.alpha = drone.glow.alpha = diver.view.alpha;

    for (const c of [litCam, emissiveCam, glowCam, overlayCam]) {
      c.scale.set(zoom);
      c.position.set(-camX * zoom, -camY * zoom);
    }
    // The 3D terrain, drawn for exactly this camera (shake included) before the lighting reads it.
    if (terrain3d && !interior.active) terrain3d.update(time, camX + viewW / 2, camY + viewH / 2, zoom, cssW, cssH, app.canvas.width / Math.max(1, cssW));
    if (!interior.active) baseView.render3d(camX + viewW / 2, camY + viewH / 2, zoom, cssW, cssH, app.canvas.width / Math.max(1, cssW));

    // The sub: visible once started; its frame, dents, lights and grabber.
    sub.view.visible = sub.emissive.visible = sub.glow.visible = !!save.sub;
    if (save.sub) {
      sub.draw(dt, {
        frame: save.sub.stage === 'frame' ? ks1Frame(save) : null,
        hull: save.sub.hull,
        lightsOn: save.sub.lights,
        piloted: aboard && blackout === 0,
        occupied: aboard,
        reach: subReach,
        welding: drone.weldingSub,
        riders: riders(save),
        lantern: perk(save, 'shrimp'),
      });
      const sb = save.sub;
      if (aboard) {
        // Only what needs an eye now: a dented hull, air for a few minutes more, a full hold, the depth she can take.
        const hold = sb.modules.includes('cargo') && kg > lim.max * 0.8 ? `cargo <b>${kg.toFixed(0)}/${lim.max}</b> kg` : '';
        const sd = Math.max(0, sub.y - SURFACE_Y) / WU_PER_METRE;
        const deep = sub.x > TRENCH.x0 - 900 || sd > subLimit() - 8 ? `limit <b>${subLimit()} m</b>` : '';
        hud.setSubChip(
          [sb.hull < 0.7 ? `hull <b>${Math.round(sb.hull * 100)}%</b>` : '', sb.air < 180 && !sb.docked ? `air <b>${airClock(sb.air)}</b>` : '', hold, deep].filter(Boolean).join('<br>') || null,
          sb.hull < 0.35 || sb.air < 60 || sd > subLimit() - 3,
        );
      } else hud.setSubChip(sb.stage === 'built' && holdKg(sb) > 0 ? `KS-1 cargo bay<br><b>${holdKg(sb).toFixed(0)} kg</b> waiting` : null);
      const dSub = Math.hypot(sub.x - diver.x, sub.y - diver.y);
      // (Not in the frame he steps indoors: goOnFoot has just cleared it.)
    if (sb.stage === 'built' && !aboard && dSub > 700 && blackout === 0 && !interior.active) hud.setSubMarker((sub.x - camX) * zoom, (sub.y - camY) * zoom, dSub / WU_PER_METRE);
      else hud.setSubMarker(null, 0, 0);
    } else hud.setSubChip(null);

    // Shoulder lamp.
    const lp = diver.lampPose();
    lampLight.x = lp.x;
    lampLight.y = lp.y;
    lampLight.dirX = lp.dirX;
    lampLight.dirY = lp.dirY;
    // Milestone 7: the dive light DL-1 replaces the shoulder lamp: further, brighter and wider.
    const lampSpec = hasGear(save, 'light') ? DIVE_LIGHT : LAMP;
    // Black water swallows the light, except near a lit bracket.
    lampLight.radius = lampSpec.radius * (inBlack && nearLit > 260 ? 0.32 : 1) * (inLightless(diver.x, diver.y) && !aboard ? 0.15 : 1);
    lampLight.coneCos = lampSpec.coneCos;
    lampLight.intensity = aboard ? 0 : lampSpec.intensity * diver.lamp * diver.view.alpha;
    scenery.caveDark.alpha = hasGear(save, 'light') && diver.lamp > 0.5 && !aboard ? 0.15 : 1;
    if (camX + viewW > 8300 && camX < 10100) {
      const caveLampPower = aboard ? 0 : diver.lamp * diver.view.alpha * (hasGear(save, 'light') ? 1 : 0.42);
      scenery.updateCaveTunnel(
        camCX,
        camCY,
        time,
        lampLight.x,
        lampLight.y,
        caveLampPower,
        lampLight.radius,
        lampLight.dirX ?? 1,
        lampLight.dirY ?? 0,
        lampLight.coneCos ?? 0.78,
      );
    }
    wildlife.eyeShine(
      { x: lp.x, y: lp.y, dirX: lp.dirX, dirY: lp.dirY, radius: lampLight.radius, coneCos: lampLight.coneCos ?? 0.86, on: lampLight.intensity > 0.1 },
      fx.eyes ? preset.eyeShine : 0,
      time,
    );
    baseView.glassStreak = fx.glass ? preset.glassStreak : 0;
    diver.lens.position.set(lp.x, lp.y);
    diver.lens.alpha = (0.25 + 0.75 * diver.lamp) * diver.view.alpha;
    diver.lensGlow.position.set(lp.x, lp.y);
    diver.lensGlow.alpha = diver.lamp * diver.view.alpha;

    const lights: Light[] = [...(save.sub ? sub.lights : []), lampLight,
      // P40: Linnea keeps her colour in the grey water under the ice.
      ...(linnea.present && underIce(linnea.x) ? [{ x: linnea.x, y: linnea.y - 20, radius: 260, intensity: 0.75, color: [1, 0.86, 0.74], haze: 0.12 } satisfies Light] : []), ...gearFx.lights, ...drone.lights, ...scenery.lights, ...baseView.lights, ...pickups.lights, ...wildlife.lights, ...homes.lights, ...villageWater.lights, linnea.light, escort.light, ...lurkers.lights, ...hunters.lights, ...fangfishSchools.map((s) => s.light!).filter(Boolean), ...trenchGlow.lights, ...fish.map((f) => f.light)];
    // G2: soft contact shadows where things meet the seabed (the diver's, the sub's, the drone's and the base's feet).
    const contacts: [number, number, number, number][] = [];
    if (fx.contact && preset.contactShadows > 0) {
      const add = (x: number, y: number, r: number, strength: number) => {
        if (Math.abs(x - (camX + viewW / 2)) < viewW / 2 + r * 1.2 && strength > 0.02) contacts.push([x, y, r, strength]);
      };
      const under = (x: number, y: number, r: number, k: number, fall: number, reach: number) => {
        const f = groundY(Math.max(SEA_X0, Math.min(WORLD_W, x)));
        const h = f - y;
        if (h < reach) add(x, f + 6, r + h * 0.25, k * Math.exp(-Math.max(0, h) / fall));
      };
      if (!aboard) under(diver.x, diver.y, 70, 0.55, 220, 420);
      if (save.sub) under(sub.x, sub.y, 120, 0.5, 260, 500);
      if (drone.view.alpha > 0.1) under(drone.x, drone.y, 34, 0.35, 160, 300);
      for (const p of layout.pieces) {
        if (!isDone(p) || !onSeabed(p.gx, p.gy)) continue;
        const r = pieceRect(p);
        const cx = r.x + r.w / 2;
        add(cx, groundY(Math.max(SEA_X0, Math.min(WORLD_W, cx))) + 4, r.w * 0.55, preset.contactStrength * 0.8);
      }
      const mx = camX + viewW / 2;
      contacts.sort((a, b) => Math.abs(a[0] - mx) - Math.abs(b[0] - mx));
      contacts.length = Math.min(contacts.length, preset.contactShadows);
    }
    // P42: every drawing of the sea measures from its surface, which the tide moves at the river mouth.
    const sea = waterTop(camCX);
    lighting.update({
      time,
      camX,
      camY,
      viewW,
      viewH,
      cssW,
      cssH,
      lights,
      maxLights: preset.maxLights,
      chromatic: preset.chromaticCaustics,
      skipHiddenCaustics: preset.skipHiddenCaustics && fx.causticSkip,
      contacts,
      shadowLights: fx.shadows ? preset.lightShadows : 0,
      shadowSteps: preset.shadowSteps,
      relief: fx.relief ? preset.relief : 0,
      reliefWide: preset.reliefWide,
      grime: fx.grime ? preset.grime : 0,
      sheen: fx.sheen ? preset.sheen : 0,
      fidelity,
    });
    water.update(time + skyOffset, camX, camY, viewW, viewH, app.canvas.width, app.canvas.height, sea);
    sea3d?.update(time + skyOffset, camX, camY, viewW, viewH, app.canvas.width, app.canvas.height, sea);
    shafts3d?.update(time + skyOffset, camX, camY, viewW, viewH, fx.rays && !interior.active ? 1 : 0, sea);
    skyLife.trees = riverWater.shore.visible;
    skyLife.update(dt, time + skyOffset, camX, camY - sea, viewW, viewH, cssW, cssH);
    backdrop.update(camCX, camCY - sea, zoom, cssW, cssH, time + skyOffset);
    const shallowsCover = shallowsBackdrop ? shallowsBackdrop.update(camCX, camCY, zoom, cssW, cssH, time + skyOffset) : 0;
    zoneBackdrop.view.visible = fx.zones;
    zoneBackdrop.view.alpha = preset.zoneAlpha;
    const zoneCover = fx.zones ? zoneBackdrop.update(camCX, camCY, zoom, cssW, cssH, time, surfaceMotion, time + skyOffset, sea) : 0;
    // Fade the distant hills out beneath the painted Shallows. Where one zone painting fills the view
    // there is nothing to see behind it, so they are not drawn at all (P55).
    backdrop.view.alpha = (1 - shallowsCover) * (1 - zoneCover * 0.45) * (1 - Math.max(0, Math.min(1, (zoneBackdrop.filled - 0.72) / 0.23)));
    backdrop.view.visible = backdrop.view.alpha > 0.01;
    // Where the 3D backdrop covers, the 2D layers behind the playfield step aside.
    // (On the sky's clock, so its sea's waves and light match the 2D waterline and sky.)
    const cover3d = backdrop3d ? backdrop3d.update(time + skyOffset, camCX, camCY, zoom, cssW, cssH, app.canvas.width / Math.max(1, cssW), surfaceMotion) : 0;
    // Its own sea surface (full 3D water, Colin, Dec 4, 2026) replaces the flat-shader one.
    if (sea3d) sea3d.above.alpha = sea3d.below.alpha = 1 - cover3d;
    if (cover3d > 0) {
      backdrop.view.alpha *= 1 - cover3d;
      zoneBackdrop.view.alpha *= 1 - cover3d;
      if (shallowsBackdrop) shallowsBackdrop.view.alpha *= 1 - cover3d;
    }
    water.setShimmer(fx.shimmer ? preset.shimmer : 0);
    // Subtle distant backdrop DoF when underwater with waterExp (Ultra).
    const bgDofAmt = waterExp && fx.dof && preset.dof > 0 ? Math.max(0, Math.min(1, (camCY - 80) / 220)) : 0;
    bgDofBlur.strength = 1.15 * bgDofAmt;
    zoneBackdrop.view.filters = bgDofAmt > 0.04 && zoneBackdrop.view.visible ? [bgDofBlur] : null;
    // Marine snow catches the brightest lights.
    const snowLamps: SnowLight[] = fx.litSnow
      ? lights
          .filter((l) => l.intensity > 0.05)
          .sort((a, b) => b.intensity * b.radius - a.intensity * a.radius)
          .slice(0, 4)
          .map((l) => ({ x: (l.x - camX) * zoom, y: (l.y - camY) * zoom, r: l.radius * zoom, k: preset.snowLight * Math.min(1.2, l.intensity), dirX: l.dirX ?? 0, dirY: l.dirY ?? 0, cone: l.coneCos ?? -2 }))
      : [];
    snow.update(dt, time, (camCX - prevX) * zoom, (camCY - prevY) * zoom, Math.max(0.25, 1 - (camCY - sea) / 1400), snowLamps, motion, camX, camY, zoom);

    perf.lights = lighting.lightCount;
    perf.pass('lit', () => renderer.render({ container: litCam, target: litRT, clear: true, clearColor: [0, 0, 0, 0] }));
    perf.pass('glow', () => renderer.render({ container: glowCam, target: glowRT, clear: true, clearColor: [0, 0, 0, 0] }));

    input.diverScreen = aboard ? { x: (sub.x - camX) * zoom, y: (sub.y - camY) * zoom } : { x: (diver.x - camX) * zoom, y: (diver.y - camY) * zoom };
    surfaceFx.view.y = sea;
    surfaceFx.update(dt, time, camX, camX + viewW, camY - sea, diver.surfaced && !pool && !activePocket ? { x: hx } : null);
    poolFx.view.visible = !!pool;
    if (pool) {
      poolFx.view.position.set(pool.x, pool.y);
      poolMotion.update(dt);
      poolFx.update(dt, time, -POOL_HALF_WIDTH, POOL_HALF_WIDTH, 0, diver.surfaced ? { x: hx - pool.x } : null);
    }
    updateTags(camX, camY, viewW);
    // Phase 18: her words sit over her head, and fade as Kestrel swims off.
    if (linneaSay.shown) {
      const h = linnea.headWorld();
      const far = Math.hypot(linnea.x - (aboard ? sub.x : diver.x), linnea.y - (aboard ? sub.y : diver.y)) > LINNEA_TALK_RANGE + 260;
      if (far || !linnea.present || inside) linneaSay.hide();
      else if (linneaSay.update(dt, (h.x - camX) * zoom, (h.y - camY) * zoom - 22 * zoom, cssW)) talkToLinnea(true);
    }

    const depthM = Math.max(0, diver.y - SURFACE_Y + 6) / WU_PER_METRE;
    if (domeAir || subAir) diveTime = 0;
    watch.draw(performance.now(), save.oxygen, maxO2, atSurface ? 0 : depthM, diveTime, atSurface, { kg, ...lim }, save.suit, aboard ? subLimit() : inSanctum(diver.x, diver.y) ? 999 : diverLimit());
    suitHud(depthM, !aboard, diver.x > TRENCH.x0 - 900, !inSanctum(diver.x, diver.y));
    markBag(pickups.bag.pos);

    // ---- Sound (milestone 7b) ----
    {
      let work: WorkKind | null = null;
      if (holdAct && collectHeld && speed < 70)
        work = holdWork(holdAct.key);
      else if (repairing) work = 'repair';
      else if (wildlife.working && wildTarget) work = 'creature';
      else if (pickups.working && pt) work = pt.kind;
      // Phase 16: how far along the work is, so the strokes can build towards the release.
      const workProgress = !work ? 0 : holdAct && collectHeld && speed < 70 ? holdProgress : wildlife.working ? wildlife.progress : pickups.working ? pickups.progress : 0;
      const workX = workAt?.x ?? diver.x;
      const presses: { id: number; x: number; y: number; stroke: number }[] = [];
      const feeders: { x: number; y: number }[] = [];
      for (const p of layout.pieces) {
        if (p.kind === 'press' && isDone(p)) {
          const r = pieceRect(p);
          presses.push({ id: p.id, x: r.x + r.w / 2, y: r.y + r.h / 2, stroke: factory.stroke.get(p.id) ?? 99 });
        } else if (p.kind === 'feeder' && factory.feederState.get(p.id) === 'running') {
          const r = pieceRect(p);
          feeders.push({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
        }
      }
      const freeAir = atSurface || domeAir || subAir || freshAir;
      const frac = save.oxygen / maxO2;
      sound.update({
        dt,
        x: aboard ? sub.x : diver.x,
        y: aboard ? sub.y : diver.y,
        depthM: atSurface ? 0 : depthM,
        surfaced: !aboard && diver.surfaced,
        aboard,
        inDome: domeAir,
        blackout: blackoutDark(),
        panel: build.active ? 'build' : care.active ? 'care' : dockUI.active ? 'dock' : station.active ? 'station' : !settingsPanel.hidden ? 'settings' : !logPanel.hidden ? 'log' : '',
        speed,
        boosting: !aboard && diver.boosting,
        thruster: save.kit.thruster,
        finSide: diver.strokeWake.side,
        finPower: aboard ? 0 : diver.strokeWake.strength,
        flowSpeed: aboard ? undefined : Math.hypot(diver.vx - diver.current.x, diver.vy - diver.current.y),
        lampOn: diver.lampOn,
        lowAir: freeAir || blackout > 0 ? 0 : Math.max(0, (0.25 - frac) / 0.25),
        freeAir,
        work,
        workX,
        workProgress,
        drill: drillSound,
        scanning: inControl && s.scan && scanner.target && scanner.progress > 0 ? scanner.progress : null,
        drone: { x: drone.x, y: drone.y, welding: !!(drone.welding || drone.weldingSub) },
        presses,
        feeders,
        sub: S ? { x: sub.x, y: sub.y, speed: Math.hypot(sub.vx, sub.vy), thrust: sub.thrust > 0, docked: S.docked, built: S.stage === 'built' } : null,
        splash: aboard ? sub.splash : diver.splash,
        exhale: !aboard && diver.exhale,
        surge,
        inAir: pocketAir,
        race: aboard ? raceAt(sub.x, sub.y) : raceAt(diver.x, diver.y),
        suit: save.suit,
        critters: aboard ? wildlife.voices(sub.x, sub.y, 900) : wildlife.voices(diver.x, diver.y, 900),
      });
    }

    saveTimer += dt;
    if (saveTimer > 5) persist();
    ui.tick(ticker.deltaMS);
  });

  // ---- Dry interiors on foot (after milestone 8 part 2) ----
  /** Hide the world and its buttons while on foot. */
  function goOnFoot(): void {
    motion?.reset();
    wake?.reset();
    surfaceMotion?.reset();
    for (const l of worldLayers) l.visible = false;
    build.setAvailable(false);
    care.setAvailable(null);
    dockUI.setAvailable(null);
    station.setAvailable(null);
    hud.setCollect(null, 0);
    hud.setBanner('');
    hud.setTags([], 0);
    hud.setBagMarker(null, 0, 0);
    hud.setSubMarker(null, 0, 0);
    hud.setLowOxygen(0);
    singBtn.hidden = true;
    resonatorBar.close();
    document.body.classList.add('on-foot');
  }
  function backToWater(): void {
    for (const l of worldLayers) l.visible = true;
    document.body.classList.remove('on-foot');
  }
  /**
   * Phase 19 + Climax pass: the welded engine room door in the hold (E) and
   * the seaward bulkhead wheel (W) at the west end of the hold.
   */
  const corvinaOpts = {
    ...CORVINA_OPTS,
    spots: 'EW',
    spotAct: (ch: string, ev: InteriorEvent[]) => {
      if (ch === 'W') {
        return {
          key: 'cv-bulkhead',
          label: save.corvina.door ? 'Slip out through the seaward bulkhead' : corvinaSurge > 0 ? 'Spin the seaward bulkhead wheel & escape!' : 'Unseal the seaward bulkhead from inside',
          seconds: save.corvina.door ? 0.6 : 1.5,
          done: () => ev.push({ type: 'door', ch: 'W' }),
        };
      }
      if (ch !== 'E') return null;
      if (!combatOn()) return 'The engine room door is welded shut';
      if (engineDoorOpen(save))
        return { key: 'engine', label: save.corvina.engine ? 'Go into the engine room' : 'Force the engine room door', seconds: save.corvina.engine ? 0.6 : 1.4, done: () => ev.push({ type: 'door', ch: 'E' }) };
      return save.corvina.taken?.includes('6')
        ? 'Welded shut. Behind it, something scrapes and whirs. Make the Catch net first'
        : 'Welded shut. Behind it, something scrapes and whirs. The locker beside it?';
    },
    animate: (d: Graphics, de: Graphics, t: number) => {
      const wAt = corvinaSpot('W');
      d.roundRect(wAt.x - 16, wAt.y - 68, 32, 68, 4).fill({ color: 0x3b4449 }).stroke({ color: 0x67757d, width: 1.6 });
      d.circle(wAt.x, wAt.y - 34, 9).stroke({ color: 0xb99a62, width: 2.2 });
      const litCol = save.corvina.door ? 0x6fd09c : corvinaSurge > 0 ? 0xf09b38 : 0x8a5b3c;
      const pulse = corvinaSurge > 0 ? 0.55 + 0.45 * Math.sin(t * 7) : 0.75;
      de.circle(wAt.x, wAt.y - 58, 3.2).fill({ color: litCol, alpha: pulse });
      if (corvinaSurge > 0) {
        const lvl = corvinaSurgeLevel(corvinaSurge);
        const topY = 52 * 40 - lvl * 460 + Math.sin(t * 3.4) * 5;
        d.rect(40, topY, (CORVINA_MAP[0].length - 2) * 40, 54 * 40 - topY).fill({ color: 0x0d2630, alpha: 0.78 });
        de.moveTo(40, topY).lineTo((CORVINA_MAP[0].length - 1) * 40, topY).stroke({ color: 0x7ab4be, width: 2, alpha: 0.55 });
      }
    },
  };
  /** Where a spot letter sits in the Corvina (to enter or come back out by it). */
  function corvinaSpot(ch: string): { x: number; y: number } {
    const ty = CORVINA_MAP.findIndex((r) => r.includes(ch));
    return { x: CORVINA_MAP[ty].indexOf(ch) * 40 + 20, y: ty * 40 + 40 };
  }
  /** A control's name on the device in hand ('touch' is what its button says). */
  function named(action: 'net' | 'jump' | 'collect', touch: string): string {
    const device = input.state.lastDevice;
    return device === 'touch' ? touch : device === 'gamepad' ? padName(padFor(action)[0] ?? 0) : keyLabel(action);
  }
  /** A big machine's rule for the round, or its hint. */
  function bossSay(line: typeof roundLine, boss: 'keeper' | 'warden', round: number, torn: boolean): void {
    hud.toast(line({ boss, round, torn, grapple: hasGear(save, 'tow') }, { net: named('net', 'Net'), jump: named('jump', 'Boost'), collect: named('collect', 'Collect') }), 'done');
  }

  function enterCorvina(mode: 'hatch' | 'engine' | 'door' = 'hatch'): void {
    input.lockDoors();
    if (!save.tips.includes(INSIDE_CORVINA)) save.tips.push(INSIDE_CORVINA);
    save.corvina.taken ??= [];
    if (mode !== 'engine') corvinaSurge = 0;
    combat = null;
    interior.enter(CORVINA_MAP, { breakers: save.corvina.breakers, taken: save.corvina.taken }, null, corvinaOpts,
      oceanCapture?.source({ x: CORVINA.x0 - 165, y: CV_HATCH.y - 177, sx: 0.37, sy: 0.42 }));
    inside = 'corvina';
    if (mode === 'engine') {
      const at = corvinaSpot('E');
      interior.place(at.x, at.y, 1);
      persist();
      return;
    }
    if (mode === 'door') {
      const at = corvinaSpot('W');
      interior.place(at.x, at.y, 1);
    }
    goOnFoot();
    sound.hatchCue(true);
    if (!save.tips.includes('onfoot'))
      setTimeout(() => {
        save.tips.push('onfoot');
        hud.toast(
          input.state.lastDevice === 'touch'
            ? 'Inside the Corvina: dry, and dark. The stick walks, Boost jumps (hold for higher; down + Boost drops through a grating). When a ring is marked, tap Collect to fire the grapple and swing: the stick pumps the swing and climbs the line, Boost lets go and flies on.'
            : 'Inside the Corvina: dry, and dark. A/D walk, hold Shift to sprint, Space jumps (hold for higher; S + jump drops through a grating). When a ring is marked, tap C to fire the grapple and swing: A/D pump the swing, W/S climb the line, Space lets go and flies on.',
          'place',
        );
      }, 900);
    persist();
  }
  function exitCorvina(viaDoor = false): void {
    input.lockDoors();
    corvinaSurge = 0;
    combat = null;
    interior.walker.guard = interior.walker.aiming = interior.walker.tumble = 0;
    interior.leave();
    inside = null;
    backToWater();
    if (viaDoor) {
      diver.x = CORVINA.doorX - 36;
      diver.y = groundY(CORVINA.doorX) - 90;
      diver.vx = -80;
      diver.vy = -25;
    } else {
      diver.x = CV_HATCH.x;
      diver.y = CV_HATCH.y - 70;
      diver.vx = 0;
      diver.vy = -60;
    }
    diver.surfaced = false;
    camCX = diver.x;
    camCY = diver.y;
    sound.hatchCue(false);
    persist();
  }

  // ---- Phase 19: the Corvina's engine room, the first infested section ----
  const engineLay = engineLayout();
  let combat: CombatLayer | null = null;
  /** Per-visit repeatable salvage crates taken in the engine room (respawn on every fresh visit). */
  let engineVisitTaken: string[] = [];
  /** The machines of a wreck, and what the game says about them. */
  function wreckHooks(keeperBeaten: () => void): CombatHooks {
    /** Each thing about the net is said once, the first time it matters, and at once: a late "quick" is no use. */
    const teach = (tip: string, text: string) => {
      if (save.tips.includes(tip) || !hasGear(save, 'rivet')) return;
      save.tips.push(tip);
      hud.toast(text, 'done');
    };
    const net = () => (input.state.lastDevice === 'touch' ? 'tap Net' : `throw the net (${named('net', 'Net')})`);
    return {
      wild: (spawns) => stillWild(save, spawns),
      mend: (kind, id) => {
        const h = winOver(save, kind, id);
        if (!h) {
          hud.toast(`${HELPER_ROOM} small machines already live at the base. Let one go from the Field kit to make room.`, 'warn');
          return false;
        }
        grant(major('drone', 'It is coming home', h.name, HELPERS[kind].job, 'kestrel'));
        persist();
        return true;
      },
      round: (n, boss, torn) => bossSay(roundLine, boss, n, torn),
      hint: (n, boss, torn) => bossSay(hintLine, boss, n, torn),
      cue: (c, x, _y, kind) => {
        sound.foe(c, x - interior.walker.x);
        if (c === 'unheard') hud.toast("The Warden can't hear that one from where it is. Start nearer to it.", 'done');
        if ((c === 'tickLand' || c === 'tipped') && kind !== 'drone') teach('net-tick', `It is on its back. Quick, ${net()}!`);
        else if (c === 'tickTell' && kind === 'spider') teach('net-spider', 'This one pounces high. Net it in the air, or just as it lands.');
        else if (c === 'droneCool' || c === 'tipped') teach('net-drone', c === 'tipped' ? `It is down. Quick, ${net()}!` : `Its vents are open and it can hardly move. Get close and ${net()}!`);
        else if (c === 'slip' && kind === 'keeper') teach('net-big', 'It is far too strong for the net. A big machine has to be outwitted.');
        // Beside a big machine its own hints speak, not the small ones'.
        else if (c === 'slip' && !combat?.field.boss) teach('net-slip', 'The net slid off. Every machine has its moment: a tick when its lunge has missed you, a drone when it stops to cool.');
        else if (c === 'caught' && kind && kind !== 'keeper') {
          const met = (save.defeatedFoes ??= []);
          if (!met.includes(kind)) met.push(kind);
          if (helperRoom(save)) teach('net-home', `Got it! Hold ${named('collect', 'Collect')} beside it and it comes home with you.`);
          persist();
        }
      },
      hurt: (_attack, result) => {
        if (result === 'hit') {
          sound.tumble();
          teach('net-tumble', 'Knocked over, and no harm done. Jump out of the way, or hold Down to brace behind the guard plate.');
        }
        if (result === 'perfect') teach('perfectbrace', "A perfect brace! Raise the guard just as a blow lands and it knocks the machine back (a drone's bolt flies home).");
      },
      lamp: () => sound.safeLamp(),
      keeperBeaten,
    };
  }
  function engineHooks(): CombatLayer {
    return new CombatLayer(interior, engineLay, () => save.corvina.engine, { asleep: true, ...wreckHooks(() => {
        const sec = (save.corvina.engine ??= { taken: [] });
        if (!sec.taken.includes(KEEPER_BEATEN)) sec.taken.push(KEEPER_BEATEN);
        const wide = awardKeeperGear(save);
        grant(major('gear', 'Switched off', 'The hull keeper is asleep', 'Its store is open.'));
        if (wide) grant(gearReward('rivet2'));
        setTimeout(() => hud.toast(`The hull keeper gives one long sigh and folds up. After all these years, its watch is over. ${wide ? 'Its winch fits your wrist: the net opens wider now. ' : ''}The base could use a strong back: hold ${named('collect', 'Collect')} beside it and it comes home.`, 'big'), 2400);
        persist();
      }) });
  }
  function enterEngine(): void {
    input.lockDoors();
    const first = !save.corvina.engine;
    save.corvina.engine ??= { taken: [] };
    engineVisitTaken = [];
    combat = engineHooks();
    interior.enter(ENGINE_MAP, { breakers: [], taken: [...save.corvina.engine.taken] }, null, {
      ...ENGINE_OPTS,
      ambient: [0.24, 0.22, 0.2],
      combat,
    });
    inside = 'engine';
    sound.hatchCue(true);
    if (first)
      setTimeout(() => {
        hud.toast(`The weld gives. Inside: rust, the old engines, and the scrape of small machines. They can't hurt you, only knock you over. Watch each one, and when it can't get away, ${input.state.lastDevice === 'touch' ? 'tap Net' : `throw the net (${named('net', 'Net')})`}.`, 'place');
      }, 900);
    persist();
  }
  function exitEngine(): void {
    input.lockDoors();
    combat = null;
    interior.walker.guard = interior.walker.aiming = interior.walker.tumble = 0;
    interior.walker.view.alpha = 1;
    enterCorvina('engine');
    sound.hatchCue(false);
  }

  // ---- Milestone 10 + Fulmar combat expansion: the Fulmar deep station, on foot ----
  const fulmarLay = fulmarLayout(FULMAR_MAP);
  /** Per-visit repeatable salvage crates taken in the Fulmar (respawn on every fresh visit). */
  let fulmarVisitTaken: string[] = [];
  function fulmarSpot(ch: string): { x: number; y: number } {
    const ty = FULMAR_MAP.findIndex((r) => r.includes(ch));
    return { x: FULMAR_MAP[ty].indexOf(ch) * 40 + 20, y: ty * 40 + 40 };
  }
  function fulmarHooks(hideWarden: boolean): CombatLayer {
    // Until Kestrel has the net the warden isn't there at all (as if beaten; nothing is saved).
    const section = () => (hideWarden ? { taken: [...save.fulmar.taken, KEEPER_BEATEN] } : save.fulmar);
    return new CombatLayer(interior, fulmarLay, section, { asleep: !hideWarden, ...wreckHooks(() => {
        if (!save.fulmar.taken.includes(KEEPER_BEATEN)) save.fulmar.taken.push(KEEPER_BEATEN);
        save.fulmarEscape = true;
        const gotWhorl = !save.whorls.includes('whorl-fulmar');
        if (gotWhorl) save.whorls.push('whorl-fulmar');
        grant(
          major(
            gotWhorl ? 'whorl' : 'gear',
            'Home at last',
            'The array warden is on its charger',
            gotWhorl ? 'An Echo whorl, and the east hydrophone hatch unlocks.' : 'The east hydrophone hatch unlocks.',
            gotWhorl ? 'choir' : 'kestrel',
          ),
        );
        setTimeout(
          () =>
            hud.note(
              gotWhorl
                ? 'The array warden settles into its dock and its ears go still. It was only ever looking for its charger. A hatch in the cradle slides open on an Echo whorl, and the east escape hatch unlocks.'
                : 'The array warden settles into its dock and its ears go still. It was only ever looking for its charger. The east escape hatch unlocks.',
            ),
          2200,
        );
        persist();
      }) });
  }
  function enterFulmar(fromEast = false): void {
    input.lockDoors();
    fulmarVisitTaken = [];
    // Only spawn the heavy Array Warden once Kestrel has the net; without it he can grab the airlock schematic safely.
    const hideWarden = !hasGear(save, 'rivet') && !save.fulmar.taken.includes(KEEPER_BEATEN);
    combat = combatOn() ? fulmarHooks(hideWarden) : null;
    const takenView = hideWarden ? [...save.fulmar.taken, KEEPER_BEATEN] : [...save.fulmar.taken];
    interior.enter(FULMAR_MAP, { breakers: save.fulmar.breakers, taken: takenView }, null, {
      ...FULMAR_OPTS,
      spots: 'W',
      spotAct: (ch, ev) => {
        if (ch !== 'W') return null;
        if (combatOn() && hasGear(save, 'rivet') && !fulmarWardenBeaten(save)) {
          return 'East hydrophone hatch locked while the array warden is wandering this gallery';
        }
        return {
          key: 'fulmar-east',
          label: save.fulmarEscape ? 'Climb out the east hydrophone hatch' : 'Unseal the east hydrophone escape hatch',
          seconds: save.fulmarEscape ? 0.6 : 1.4,
          done: () => ev.push({ type: 'door', ch: 'W' }),
        };
      },
      animate: (d, de) => {
        const wAt = fulmarSpot('W');
        d.roundRect(wAt.x - 16, wAt.y - 68, 32, 68, 4).fill({ color: 0x354046 }).stroke({ color: 0x62737c, width: 1.6 });
        d.circle(wAt.x, wAt.y - 34, 9).stroke({ color: 0xaab8be, width: 2 });
        de.circle(wAt.x, wAt.y - 58, 3.2).fill({ color: save.fulmarEscape ? 0x6fd09c : 0xd0894a, alpha: 0.8 });
      },
      combat: combat ?? undefined,
    },
      oceanCapture?.source({ x: FULMAR.mainX1 - 320, y: FULMAR_HATCH.y - 383, sx: 0.52, sy: 0.78 }));
    inside = 'fulmar';
    if (fromEast) {
      const at = fulmarSpot('W');
      interior.place(at.x, at.y, -1);
    }
    goOnFoot();
    sound.hatchCue(true);
    if (!save.tips.includes('fulmarin'))
      setTimeout(() => {
        save.tips.push('fulmarin');
        hud.toast(
          hasGear(save, 'rivet')
            ? "Inside the Fulmar. Dry, cold, and dark: her power is off, and something skitters in the lower decks. Find her breakers, and keep your net ready."
            : "Inside the Fulmar. Dry, cold, and dark: her power is off, and something skitters in the lower decks. There is a locker beside the airlock.",
          'place',
        );
      }, 900);
    persist();
  }
  function exitFulmar(viaEast = false): void {
    input.lockDoors();
    combat = null;
    interior.walker.guard = interior.walker.aiming = interior.walker.tumble = 0;
    interior.walker.view.alpha = 1;
    interior.leave();
    inside = null;
    backToWater();
    if (viaEast) {
      diver.x = FULMAR_EAST_EXIT.x;
      diver.y = FULMAR_EAST_EXIT.y;
      diver.vx = 40;
      diver.vy = -40;
    } else {
      diver.x = FULMAR_HATCH.x;
      diver.y = FULMAR_HATCH.y - 70;
      diver.vx = 0;
      diver.vy = -60;
    }
    diver.surfaced = false;
    camCX = diver.x;
    camCY = diver.y;
    sound.hatchCue(false);
    persist();
  }

  // ---- Milestone 11: the heart of the sanctum, on foot, and first contact ----
  function enterHeart(): void {
    input.lockDoors();
    // Contact left unfinished (the game closed mid-song): the plinth waits again.
    // Phase 23: after contact it waits too, to sing with the Choir again (no gifts, no credits).
    save.sanctum.taken = save.sanctum.taken.filter((t) => t !== '9');
    interior.enter(HEART_MAP, { breakers: [], taken: save.sanctum.taken }, null, heartOptions(choir, save.sanctum.contact),
      oceanCapture?.source({ x: SANCTUM.hall.x - 670, y: SANCTUM.hall.y - 420, sx: 0.63, sy: 1.22 }));
    showChoir(true);
    inside = 'sanctum';
    goOnFoot();
    sound.hatchCue(true);
    if (!save.tips.includes('heartin'))
      setTimeout(() => {
        save.tips.push('heartin');
        hud.toast(
          'Through the arch, the water simply stops: dry air, cool and faintly sweet, and pale stone lit from inside. A chasm of light runs across the hall, with rings of light above it. Somewhere below, something is waiting.',
          'place',
        );
      }, 900);
    persist();
  }
  /** P26c: the painted Choir, loaded on the way in, well before it rises. */
  let choirShown = false;
  function showChoir(on: boolean): void {
    if (on === choirShown) return;
    choirShown = on;
    if (!on) return interior.removeActor(choir.view, choir.emissive, choir.glow);
    interior.addActor(choir.view, choir.emissive, choir.glow);
    void (mobileProfile ? loadImageTexture(choirMobileUrl, 512, 640) : loadImageTexture(choirUrl, 768, 960))
      .then((art) => choir.setPainted(art, !mobileProfile))
      .catch((e) => console.warn('The painted Choir did not load; drawing it in code.', e));
  }
  function exitHeart(at: { x: number; y: number } = { x: SANCTUM.heart.x, y: SANCTUM.heart.y - 70 }): void {
    input.lockDoors();
    interior.leave();
    showChoir(false);
    inside = null;
    backToWater();
    diver.x = at.x;
    diver.y = at.y;
    diver.vx = 0;
    diver.vy = -40;
    diver.surfaced = false;
    camCX = diver.x;
    camCY = diver.y;
    sound.hatchCue(false);
    persist();
  }
  /**
   * The patterns your creatures taught you (the Choir's words), named for the answer pads.
   * Phase 23: every pattern your book holds (not only grown ones in the tanks today), from
   * choirSong, which also sets how rich its answer is.
   */
  function contactWords(song: ChoirSong): ContactWord[] {
    return song.words.map((w) => ({ name: w.name }));
  }
  /** Phase 23: the companion's body in the heart (a creature carried in the jar), while contact runs. */
  let mateCritter: Critter | null = null;
  function dropMate(): void {
    if (!mateCritter) return;
    interior.removeActor(mateCritter.view, mateCritter.emissive, mateCritter.glow);
    mateCritter.destroy();
    mateCritter = null;
  }
  function startContact(): void {
    sweepBook(save);
    const song = choirSong(save);
    const again = save.sanctum.contact;
    const mate = companion(save);
    dropMate();
    let mateInfo: ContactCompanion | null = null;
    if (mate) {
      const t = traitsOf(mate);
      mateCritter = new Critter(mate.species, mate.stage === 'young' ? 'young' : 'grown', mate.id, t, livingCreatures);
      interior.addActor(mateCritter.view, mateCritter.emissive, mateCritter.glow);
      mateCritter.setVisible(false);
      mateInfo = { name: creatureName(mate), word: companionWord(mate), choirTouched: !!t.choir, call: () => sound.companionCall(mate.species, mate.stage === 'young') };
    }
    const finishReplay = () => {
      dropMate();
      save.sanctum.taken = save.sanctum.taken.filter((t) => t !== '9');
      hud.toast(song.outstanding ? 'The light settles back into the well. Your whole collection is in its song now.' : 'The light settles back into the well, humming your creatures\' patterns.', 'done');
      persist();
    };
    if (again) {
      contact.start(contactWords(song), finishReplay, { song, companion: mateInfo, replay: true });
      return;
    }
    contact.start(contactWords(song), () => {
      dropMate();
      save.sanctum.contact = true;
      if (!save.scans.includes('contact')) save.scans.push('contact');
      if (!save.blueprints.includes('lantern')) save.blueprints.push('lantern');
      if (!save.blueprints.includes('works')) save.blueprints.push('works');
      if (!save.scans.includes('farmoon')) save.scans.push('farmoon');
      // The Choir carries you out to its gate in the antechamber.
      exitHeart({ x: SANCTUM.gate.x - 150, y: SANCTUM.gate.y + 20 });
      hud.showReading(
        "The Choir's gifts",
        "You come to yourself floating in the antechamber, the resonator still warm on your back. Where the water was empty, a ring of light now stands: a Choir gate. It carries you home to the Kestrel, and its twin by the buoy brings you back here.\n\nAnd in your mind, clear as a drawing, the shape of a Choir lantern: a seed of its light that powers the base anywhere on the site, no current needed. Its build card is in build mode now.\n\nSomething else stays with you, too. The Choir has heard your creatures now. Every so often, very rarely, an egg laid in your tank may carry a little of its light.\n\nAnd one more thing, the strangest. As the song ended the Choir showed you where it came from: not the deep at all, but the sky. A small, cold moon, white with ice, and under the ice a black ocean where others like it are still singing. It would like to go home. Then a ship: Kestrel hardware on the outside, a ring of Choir light at her heart, standing on a platform above your base. You know how to build the shop that makes her parts: the Petrel works is in build mode now.\n\nThe game goes on. There is a whole ocean of creatures still to raise, a ship to build, and the plinth in the heart will sing with you again whenever you come back.",
        'First contact is in your scanner log.',
      );
      persist();
    }, { song, companion: mateInfo });
  }
  /** Step through a Choir gate: home to the Kestrel buoy, or back to the sanctum. */
  function choirGate(home: boolean): void {
    if (save.sub?.aboard) return;
    const to = home ? { x: SANCTUM.homeGate.x + 160, y: SANCTUM.homeGate.y - 120 } : { x: SANCTUM.gate.x - 160, y: SANCTUM.gate.y };
    diver.x = to.x;
    diver.y = to.y;
    diver.vx = diver.vy = 0;
    diver.surfaced = false;
    camCX = diver.x;
    camCY = diver.y;
    shake = Math.min(1, shake + 0.3);
    sound.find('bag');
    hud.toast(home ? 'Light folds round you, and opens on the Kestrel shelf.' : 'Light folds round you, and opens in the sanctum\'s antechamber.', 'done');
    persist();
  }

  // ---- The walkable base (after the Corvina on foot) ----
  const baseCtx: BaseCtx = {
    save,
    layout,
    livingCreatures,
    livingBases,
    housingOcean,
    modularHousing,
    renderer,
    basinBackdrop: worldArt?.plates.basin,
    tankArt,
    // The whole route shares one downward-facing sightline. The foundations and
    // seabed stay registered to the level as the camera follows the walker.
    panorama: oceanCapture ? (registration) =>
      oceanCapture.source({ ...registration, y: registration.y + OCEAN_POOL_DEPTH }, oceanSupports) : undefined,
    oceanSurround: surroundCapture ? (registration) => surroundCapture.source(registration, oceanFoundations) : undefined,
    carried: () => MATERIALS_LIST.reduce((a, k) => a + save.bag[k], 0),
    storageText: () => {
      const n = MATERIALS_LIST.reduce((a, k) => a + save.stored[k], 0);
      return `Storage: ${n} of ${storageCapacity(layout)} · nothing carried`;
    },
    unload: (id) => unloadAtPod({ powered: layout.powered.has(id), frame: false }),
    jarLabel: (id) => {
      const j = save.jar;
      if (!j) return null;
      const sp = SPECIES[j.species];
      const what = j.stage === 'egg' ? sp.eggName : j.stage === 'young' ? sp.youngName : sp.name.toLowerCase();
      return creaturesIn(save, id).length >= tankCapacity(layout, id, save) ? `Tank ${tankNumber(layout, id)} is full` : `Put ${what} in tank ${tankNumber(layout, id)} · ${fitNote(save, id, j.species).text.toLowerCase()}`;
    },
    deposit: (id) => depositJar(id),
    trayCount: (id) => rackPlates(id) || MATERIALS_LIST.reduce((a, k) => a + (save.tankData[String(id)]?.out?.[k] ?? 0), 0),
    takeCopper: (id) => {
      const m = save.machines[id];
      let n = 0;
      while (spareCopper(m) && bagHasRoom(save, 'copper')) {
        m.copper!--;
        save.bag.copper++;
        n++;
      }
      if (!n) return void hud.toast(spareCopper(m) ? 'Dive bag full' : 'Copper already routed');
      hud.toast('Recovered ' + n + ' spare copper', 'item');
      hud.refreshInventory();
      persist();
    },
    setRecipe,
    takeTray: (id) => takeTray(id),
    lines: () => save.lines,
    flow: (id) => factory.flows.get(id) ?? null,
    subDocked: (id) => !!save.sub && save.sub.stage === 'built' && save.sub.docked && save.sub.dock === id,
    boardSub: () => {
      if (!save.sub || save.sub.hull <= 0) {
        hud.toast('The hull is breached. Repair it at the dock panel before taking her out.', 'warn');
        return;
      }
      const berth = save.sub.dock != null ? baseHooks?.subBerthPos(save.sub.dock) : null;
      if (inside === 'base' && berth) {
        poolBoard = {
          t: 0,
          x0: interior.walker.x,
          y0: interior.walker.y,
          lx: berth.x,
          topY: interior.walker.y,
          botY: berth.y + 52,
        };
        return;
      }
      interior.leave();
      inside = null;
      backToWater();
      boardSub(false);
      persist();
    },
    whorlsFitted: (id) => save.fitted[String(id)] ?? 0,
    whorlsFree: () => whorlsFree(save),
    fitWhorl: (id, step) => {
      const p = layout.pieces.find((q) => q.id === id);
      if (!p) return;
      build.fitWhorlOn(p, step);
    },
    // Before milestone 11 (Colin): the lift car carries you, instead of a jump cut.
    lift: (x, y) => {
      interior.startRide(x, y);
      sound.clamps(true);
    },
    // Grand Sanctuary Tank (Colin, Nov 25, 2026): opens the full-screen interactive aquarium directly!
    tend: (id) => {
      document.body.classList.add('sanctuary-open');
      sanctuary.open(save, layout, id, cssW, cssH);
    },
    // The Lab and Workshop panel opens indoors too (Colin, after the terrain pass):
    // the camera frames the room and the walker waits while it is open.
    shipment: () => petrelView.shipment,
    works: (id) => {
      worksId = id;
      sound.clip();
      petrelPanel.show();
    },
    station: (id) => {
      station.setAvailable(id);
      station.open(id);
    },
    dock: (id) => peekOut('dock', id),
    build: () => peekOut('build', null),
    exit: (id) => exitBase(id),
    recompress: () => {
      save.suit = 1;
      save.oxygen = maxOxygen(save);
      save.acclimatedUntil = save.playSeconds + 12 * 60;
      save.suitShield = 2;
      suitCalm = 99;
      sound.clamps(true);
      hud.toast('Recompression complete: Acclimated for 12 min (+25% O₂, +15% speed, +10 m depth) + 2-hit suit seal!', 'done');
      persist();
    },
    restInBed: () => {
      save.suit = 1;
      save.oxygen = maxOxygen(save);
      suitCalm = 99;
      skyOffset += 90;
      sound.clamps(true);
      hud.toast('Rested in Crew Quarters — suit & oxygen restored, and the ocean sky shifts toward the next horizon.', 'done');
      persist();
    },
    tankWaits: (id) => tankWaits(save, layout, id),
    fixPower,
    powerOffer: (p) => {
      const says = powerSays(save, layout, p.id);
      if (!says?.label) return null;
      return !layout.powered.has(p.id) || !!POWER_MAKE[p.kind] || powerHolds(p)
        ? `${says.label}: ${layout.powered.has(p.id) ? `only ${Math.round(layout.powerRate(p.id) * 100)}% power` : 'no power'}` : null;
    },
    status: (p) => {
      const code = pieceCode(layout, p);
      const says = powerSays(save, layout, p.id);
      if (!layout.powered.has(p.id)) return `${code}: ${says?.text ?? 'No power'}`;
      const net = layout.netFor(p.id)!;
      const watts = `${net.draw} of ${net.make} W used${says ? ` · ${says.text}` : ''}`;
      switch (p.kind) {
        case 'turbine':
          if (layout.idleTurbine(p)) return `${code}: idle. The Kestrel current only drives ${TURBINE_LIMIT} turbines`;
          return `${code}: turning in the reef current · 12 W · ${watts}`;
        case 'thermal':
          return `${code}: sealed core glowing · 40 W · ${watts}`;
        case 'works': {
          const st = petrelStatus(save, layout);
          return `${code}: ${st.delivery ? `${st.delivery.name} · ` : ''}${st.why}`;
        }
        case 'lantern':
          return `${code}: the Choir's light · 100 W · ${watts}`;
        case 'feeder': {
          const f = readings.feeder(p.id);
          return `${code}: hopper ${Math.round(f.hopper * 100)}% · mash ${Math.round(f.mash * 100)}%${f.run ? ' · pressing' : factory.feederState.get(p.id) === 'full' ? ' · mash full' : ' · needs fibre'}`;
        }
        case 'press': {
          const r = readings.press(p.id);
          const { makes } = pressRecipe(machineData(save, p.id));
          const part = makes === 'plate' ? `plate${r.plates === 1 ? '' : 's'}` : MATERIALS[makes].name.toLowerCase();
          return `${code}: ${pressStatus(factory.pressState.get(p.id), save, p.id)}${r.plates ? ` · ${r.plates} ${part} on the rack` : ''}`;
        }
        case 'filter':
          return `${code}: pumping clean water to the tanks joined to it`;
        case 'crane':
          return `${code}: ${save.craneQueue ? `${save.craneQueue} salvage waiting` : 'idle. Lower salvage onto it from the sub, outside.'}`;
        case 'recomp':
          return `${code}: pressure chamber ready`;
        case 'farm': {
          const m = machineData(save, p.id);
          const beds = bedsOf(m);
          const culture = beds.find(b => b?.crop === 'oxygen');
          return `${code}: ${beds.filter(Boolean).length}/6 planted · ${beds.filter(b => b?.progress === 1).length} ripe · ${m.fibre} fibre, ${m.resin ?? 0} resin in tray${culture ? ' · oxygen ' + Math.floor(culture.progress * 100) + '%' : ''}`;
        }
        default:
          return `${code}: ${PIECES[p.kind].name}`;
      }
    },
    wheel: () => factory.wheel,
    pressStroke: (id) => {
      const age = factory.stroke.get(id) ?? 99;
      if (age < .55) return 1 - age / .55;
      return factory.pressState.get(id) === 'running' ? Math.pow(readings.press(id).progress, 8) : 0;
    },
    feederLevels: (id) => readings.feeder(id),
    stationBusy: (id) => readings.station(id),
    // ---- Milestone 9 ----
    hatchery: (id) => hatchPanel.open(id),
    nursery: () => save.nursery,
    farmCrop: (id) => {
      const m = machineData(save, id);
      const grow = m.grow ?? 'fibre';
      return {
        name: grow === 'fibre' ? 'kelp fibre' : grow === 'resin' ? 'resin' : `${PLANTS[grow].name.toLowerCase()} cuttings`,
        grow,
        progress: Math.min(1, m.press),
        tray: m.fibre + (m.resin ?? 0),
        cap: FARM_TRAY,
      };
    },
    openGreenhouse: id => garden.open(id),
    farmTake: (id) => {
      const m = machineData(save, id);
      const resin = m.resin ?? 0;
      if (m.fibre <= 0 && resin <= 0) return;
      save.bag.fibre += m.fibre;
      save.bag.resin += resin;
      const stacks: [MaterialId, number][] = [];
      if (m.fibre) stacks.push(['fibre', m.fibre]);
      if (resin) stacks.push(['resin', resin]);
      m.fibre = 0;
      m.resin = 0;
      gathered(stacks, stacks.some(([, n]) => n >= FARM_TRAY));
    },
    // ---- Milestone 10: the Signal array ----
    // Milestone 11: the console opens the zone map, which also reads the decoded fragments.
    signalLabel: () => {
      const status = signalStatus(save, layout);
      return { ok: true, text: `Open the zone map · ${status.replace(/^Signal array: /, '')}` };
    },
    signalRead: () => {
      zoneMap.show(save, { x: baseOutside().x, y: baseOutside().y }, (id) => {
        const e = SCAN_ENTRIES.find((x) => x.id === id);
        if (e) hud.showReading(e.name, e.text, 'Kept in your scanner log.');
      });
    },
    signalProgress: () => (nextFragment(save) && save.signals.progress > 0 ? save.signals.progress : -1),
    storedFrac: () => {
      const cap = storageCapacity(layout);
      return cap ? Math.min(1, MATERIALS_LIST.reduce((a, k) => a + save.stored[k], 0) / cap) : 0;
    },
  };
  /** Beyond Earth: the Petrel's launch from her platform, the game's ending (src/ui/ending.ts). */
  function launchPetrel(): void {
    crumb('launch');
    sound.clip();
    // Her platform is empty and the story counted once it has been seen through; a reload before that only starts it over.
    ending.start(tailStage(save), () => {
      save.ending ??= { at: save.playSeconds };
      grant(major('whorl', 'Homeward', 'The Choir is home', 'The Petrel’s platform is quiet. The sea is still yours.', 'choir'));
      persist();
    });
  }

  /**
   * Which painted rooms should be held: each kind's, when Kestrel is inside the base, blacking out
   * (he may wake there) or within about 20 m of one; dropped once every one is 40 m away.
   */
  function roomArtFrame(dt: number): void {
    const atHome = inside === 'base' || blackout > 0;
    for (const kind of roomArt.ROOM_ART_KINDS) {
      let nearest = Infinity;
      for (const p of layout.pieces) {
        if (paintedKindOf(p) !== kind) continue;
        const r = pieceRect(p);
        nearest = Math.min(nearest, Math.hypot(diver.x - r.x - r.w / 2, diver.y - r.y - r.h / 2));
      }
      // Inside the base every room of the level is at hand, if it has one of this kind.
      const here = atHome && nearest < Infinity;
      roomArt.update(kind, dt, here || nearest < 1500, !here && nearest > 3000);
    }
    updateWreckArt(dt, wreckNearness);
  }

  /** A wreck's painted walls are wanted inside it, or near its hatch. The engine room opens off the Corvina. */
  function wreckNearness(site: WreckSite): 'near' | 'between' | 'far' {
    const corvina = inside === 'corvina' || inside === 'engine';
    if (site === 'corvina' || site === 'engine' ? corvina : inside === (site === 'heart' ? 'sanctum' : site)) return 'near';
    if (site === 'engine') return 'far';
    const hatch = site === 'corvina' ? CV_HATCH : site === 'fulmar' ? FULMAR_HATCH : SANCTUM.heart;
    const d = Math.hypot(diver.x - hatch.x, diver.y - hatch.y);
    return d < 1500 ? 'near' : d > 3000 ? 'far' : 'between';
  }

  function enterBase(domeId: number, waking = false, viaDock: number | null = null, viaPool = false): void {
    crumb('went into the base');
    tankLife.release3d();
    input.lockDoors();
    const level = buildBaseLevel(layout, livingBases);
    if (!level) return;
    const screen = { x: (diver.x - camX) * zoom / cssW, y: (diver.y - camY) * zoom / cssH };
    baseDome = domeId;
    baseHooks = new BaseHooks(level, baseCtx, domeId);
    combat = null;
    interior.enter(level.map, { breakers: [], taken: [] }, baseHooks, {});
    const dsp = viaDock !== null ? baseHooks.dockSpawn(viaDock) : null;
    const ladder = viaPool && viaDock !== null ? baseHooks.moonpoolLadder(viaDock) : null;
    if (ladder) {
      interior.mountLadder(ladder.x, ladder.y, diver.facing, screen, viewH / Diver.WALK_K);
      interior.lampOn = diver.lampOn;
    } else if (dsp) interior.place(dsp.x, dsp.y, -1);
    else if (!waking) {
      // Through the airlock: same facing, and the same size on screen before the camera pushes in.
      interior.turnWalker(diver.facing);
      interior.frameWalker(screen, viewH / Diver.WALK_K);
    }
    swimmingPool = null;
    inside = 'base';
    goOnFoot();
    baseCameraCut = !waking;
    if (!waking && !viaPool) sound.hatchCue(true);
    away = undefined;
    const report = homecoming(save, waking || !save.tips.includes('basefoot') || reward.busy || hud.announcementActive);
    if (!save.tips.includes('basefoot')) {
      save.tips.push('basefoot');
      setTimeout(() => {
        if (inside !== 'base') return;
        hud.toast(
          input.state.lastDevice === 'touch'
            ? 'Inside the base: dry air, and everything is used from in here. Walk with the stick, push up or down at a ladder to climb, and hold Collect at a console, a storage rack or a tank window.'
            : 'Inside the base: dry air, and everything is used from in here. A/D walk (hold Shift to sprint), Space jumps, W/S climb ladders, and hold C at a console, a storage rack or a tank window.',
          'place',
        );
      }, 900);
    } else if (report) hud.toast(report, 'home');
    persist();
  }
  function exitBase(domeId: number): void {
    input.lockDoors();
    const screen = interior.walkerScreenPosition();
    const height = interior.cameraHeight;
    const facing = interior.walker.face;
    combat = null;
    interior.walker.guard = interior.walker.aiming = interior.walker.tumble = 0;
    interior.leave();
    inside = null;
    backToWater();
    const p = layout.pieces.find((q) => q.id === domeId);
    const a = p ? airlockOutside(p) : baseOutside();
    diver.x = a.x;
    diver.y = a.y + 10;
    diver.vx = 0;
    diver.vy = 30;
    diver.surfaced = false;
    diver.emerge('upright', facing);
    frameExteriorEntrance(screen, height);
    sound.hatchCue(false);
    persist();
  }

  function descendIntoMoonpool(dock: Placed): void {
    const pool = moonpoolOf(dock);
    const screen = interior.walkerScreenPosition();
    const height = interior.cameraHeight;
    diver.lampOn = interior.lampOn;
    const facing = interior.walker.face;
    interior.leave();
    inside = null;
    backToWater();
    swimmingPool = dock;
    diver.x = pool.ladder;
    diver.y = pool.y + Diver.FLOAT - 1;
    diver.vx = 0;
    diver.vy = 48;
    diver.surfaced = true;
    diver.surfaceTime = 0;
    diver.emerge('pool', facing);
    frameExteriorEntrance(screen, height);
    poolFx.reset();
    poolFx.splash(pool.ladder - pool.x, 0.34, time, 0, true);
    persist();
  }

  /** Keep the subject in roughly the same part of the screen across the cut. */
  function frameExteriorEntrance(screen: { x: number; y: number }, height: number): void {
    // The swimmer is drawn smaller than the indoor walker: start close enough that he doesn't shrink, then ease out.
    viewH = Math.max(VIEW_H * SWIM_ZOOM_MIN * Diver.WALK_K, Math.min(VIEW_H * SWIM_ZOOM_MAX, height * Diver.WALK_K));
    const width = viewH * cssW / cssH;
    camCX = diver.x + (0.5 - Math.max(0.16, Math.min(0.84, screen.x))) * width;
    camCY = diver.y + (0.5 - Math.max(0.20, Math.min(0.84, screen.y))) * viewH;
    camX = camCX - width / 2;
    camY = camCY - viewH / 2;
    zoom = cssH / viewH;
    lastViewW = width;
    swimLead = 0;
    baseCameraCut = true;
  }
  /** Open a panel out in the world (the console's view), then come back in where you stood. */
  function peekOut(kind: 'care' | 'station' | 'dock' | 'build', id: number | null, select: number | null = null, cure = false): void {
    const w = interior.walker;
    peek = { kind, id, select, cure, x: w.x, y: w.y, face: w.face,
      screen: interior.walkerScreenPosition(), height: interior.cameraHeight, opened: false };
    interior.leave();
    inside = null;
    backToWater();
    const p = layout.pieces.find((q) => q.id === (id ?? select ?? baseDome));
    if (p) {
      const r = pieceRect(p);
      diver.x = r.x + r.w / 2;
      diver.y = r.y + r.h / 2;
    }
    diver.vx = diver.vy = 0;
    camCX = diver.x;
    camCY = diver.y;
  }
  /** P52: Build, with the generator this room needs in hand. Closing it goes back to where he stood. */
  function fixPower(id: number): void {
    if (inside === 'base') peekOut('build', null, id, true);
  }
  /**
   * Is power what slows this machine? One that stands still for something else says that instead. Lines slow down with
   * the grid, so a hopper waiting for what lies in storage waits for power too.
   */
  function powerHolds(p: Placed): boolean {
    const m = machineData(save, p.id);
    const near = (k: MaterialId, need: number) => heldIn(m, k) + save.stored[k] >= need;
    if (p.kind === 'press') {
      const r = pressRecipe(m);
      const st = factory.pressState.get(p.id);
      return st === 'running' || (st === 'no-input' && near(r.main, PRESS_MAIN) && near(r.second, PRESS_SECOND));
    }
    if (p.kind === 'feeder') {
      const st = factory.feederState.get(p.id);
      return st === 'running' || (st === 'no-input' && save.stored.fibre > 0);
    }
    return p.kind === 'crane' && !!save.craneQueue;
  }
  function backInside(): void {
    const pk = peek!;
    peek = null;
    const level = buildBaseLevel(layout, livingBases);
    if (!level) {
      // No dome left to stand in: back outside, by the base.
      const a = baseOutside();
      diver.x = a.x;
      diver.y = a.y;
      return;
    }
    if (!level.airlocks.some((a) => a.id === baseDome)) baseDome = level.airlocks[0].id;
    baseHooks = new BaseHooks(level, baseCtx, baseDome);
    interior.enter(level.map, { breakers: [], taken: [] }, baseHooks);
    if (interior.standable(pk.x, pk.y)) {
      interior.place(pk.x, pk.y, pk.face);
      interior.frameWalker(pk.screen, pk.height);
    }
    inside = 'base';
    goOnFoot();
    baseCameraCut = true;
    persist();
  }

  /** After milestone 12: everything the new suit attachments and sub modules do each frame. */
  // ---- Phase 13: the contextual control helper ----
  const controlHelper = new ControlHelper();
  // Phase 16 (Colin, after round 3): the offer ping is off. It dinged every time a new action appeared,
  // which in a busy base or a copper field was every second or two. The bar's sonar ripple still shows
  // new offers. To bring the sound back, set: controlHelper.onOffer = () => sound.offerPing();
  let bootsNear = false;
  let noBootsAt = -99;
  function helperMode(): HelperMode {
    if (menus.paused || intro.active || blackout > 0 || boarding || hud.reading || zoneMap.open || contact.active || ending.active || resonatorBar.open || padNav.active) return 'none';
    if (build.active) return 'build';
    if (care.active || sanctuary.active || dockUI.active || station.active || petrelPanel.open || garden.active || hatchPanel.active || rates.open || !settingsPanel.hidden || !logPanel.hidden) return 'none';
    if (interior.active) return interior.swinging ? 'swing' : interior.pos.climbing ? 'climb' : 'foot';
    return save.sub?.aboard ? 'sub' : diver.clamped ? 'boots' : 'swim';
  }
  function helperFrame(dt: number): void {
    const s = input.state;
    const mode = helperMode();
    const aboard = !!save.sub?.aboard;
    const mods = save.sub && save.sub.stage === 'built' ? save.sub.modules : [];
    // Build mode and panels run their own controls: no Collect / Scan / Board offers from the swim frame.
    const outside = !interior.active && mode !== 'build';
    controlHelper.update(dt, {
      mode,
      device: s.lastDevice,
      collect: mode === 'build' ? null : hud.collectOffer,
      scan: outside ? hud.scanOffer : null,
      board: outside ? hud.boardOffer : null,
      build: outside && build.available && !build.active && !aboard,
      tend: outside && care.available !== null && !care.active,
      dock: outside && dockUI.available !== null && !dockUI.active,
      lab: outside && station.available !== null && !station.active,
      flare: hasGear(save, 'flare') && !aboard,
      haul: !!save.kit.carrier,
      release: outside && !aboard ? jarReleaseLabel() : null,
      sonar: hasGear(save, 'sonar') && !aboard,
      sing: outside && !aboard && canSingResonator(save),
      lights: aboard ? mods.includes('lights') : true,
      brace: false,
      boots: !outside || aboard || ashore || !hasGear(save, 'boots') ? null : bootsNear ? 'offer' : 'own',
      ladder: interior.active && interior.nearLadder,
      combat: (inside === 'engine' || inside === 'fulmar') && hasGear(save, 'rivet'),
      zoom: zoomFree(),
      moving: Math.hypot(s.moveX, s.moveY) > 0.2 || s.boost || s.jumpHeld,
    });
  }
  (window as unknown as { __helper: unknown }).__helper = controlHelper;
  {
    const prefButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-ctlpref]'));
    const showPref = (p: HelperPref) => {
      for (const b of prefButtons) b.setAttribute('aria-checked', String(b.dataset.ctlpref === p));
    };
    for (const b of prefButtons) b.addEventListener('click', () => controlHelper.setPreference(b.dataset.ctlpref as HelperPref));
    controlHelper.onPreference(showPref);
    showPref(controlHelper.preference);
  }

  /** Phase 13: a drilled lode's cuttings go into the dive bag (what fits), and it reseals over time. */
  function drillLode(l: Lode): void {
    const first = lodeFirst(save, l);
    const want: [MaterialId, number][] = [];
    for (const src of first ? [l.yield, l.first] : [l.yield]) for (const [k, n] of Object.entries(src) as [MaterialId, number][]) want.push([k, n]);
    const got: Partial<Record<MaterialId, number>> = {};
    let left = 0;
    for (const [k, n] of want)
      for (let i = 0; i < n; i++) {
        if (bagHasRoom(save, k)) {
          save.bag[k]++;
          got[k] = (got[k] ?? 0) + 1;
        } else left++;
      }
    const parts = (Object.entries(got) as [MaterialId, number][]).map(([k, n]) => `${n} ${n === 1 ? MATERIALS[k].name.toLowerCase() : MATERIALS[k].plural.toLowerCase()}`);
    if (!parts.length) {
      hud.toast('The cuttings spill away: the dive bag is full. Unload in the base or at the dock, then drill again.', 'warn');
      return;
    }
    save.lodes = { ...(save.lodes ?? {}), [l.id]: save.playSeconds };
    if (first) save.lodeNotes = [...(save.lodeNotes ?? []), l.id];
    hud.refreshInventory(Object.keys(got)[0] as MaterialId);
    if (first) grant(notable('gear', 'Lode cracked', `The ${l.where} lode`, `+${parts.join(', +')}`));
    else sound.find('bag');
    drone.cheer();
    hud.toast(`The lode cracks open: +${parts.join(', +')}.${left ? ' The bag could not hold the rest.' : ''} It will seal over again in about ${Math.round(LODE_REGROW / 60)} minutes.`, 'done');
    if (first) hud.toast(l.note, 'news');
    persist();
  }

  /** What Kestrel carries in his hands and on his suit: the boots button, flares and the Echo visor (its marks are returned). */
  function handGear(s: typeof input.state, live: boolean, free: boolean): { x: number; y: number; teal?: boolean; young?: boolean }[] {
    // Phase 17b: the Boots button shows once the boots are built, and stays lit while they are clamped.
    bootsBtn.hidden = !free || ashore || !hasGear(save, 'boots');
    if (bootsBtn.classList.contains('on') !== diver.clamped) {
      bootsBtn.classList.toggle('on', diver.clamped);
      bootsBtn.setAttribute('aria-pressed', String(diver.clamped));
    }
    flareBtn.hidden = !free || !hasGear(save, 'flare');
    if (!free) return [];
    // Flare launcher (Z, LT, or the flare button).
    if (s.flare && live) {
      if (!hasGear(save, 'flare')) {
        if (time - noFlareAt > 6) {
          noFlareAt = time;
          hud.toast('Kestrel has no flare launcher yet.', 'warn');
        }
      } else if (save.bag.quartz + save.stored.quartz < 1) hud.toast('Each flare takes 1 quartz (none carried or in base storage)', 'warn');
      else {
        if (save.bag.quartz > 0) save.bag.quartz--;
        else save.stored.quartz--;
        hud.refreshInventory();
        const lp = diver.lampPose();
        gearFx.fireFlare(lp.x, lp.y, diver.facing);
        sound.flare();
      }
    }
    // Marks: the Echo visor (materials and young, about 20 m) and, in gearFrame, the sonar dome (materials, about 25 m).
    if (!hasGear(save, 'visor') || interior.active) return [];
    const close = (p: { x: number; y: number }) => Math.hypot(p.x - diver.x, p.y - diver.y) < 1500;
    const loose = pickups.materials();
    const young = wildlife.youngSpots();
    return [...loose.filter(close).map((m) => ({ x: m.x, y: m.y })), ...young.filter(close).map((w) => ({ x: w.x, y: w.y, young: true }))];
  }

  function gearFrame(dt: number, aboard: boolean, s: typeof input.state, inControl: boolean): void {
    const S = save.sub;
    const mods = S && S.stage === 'built' ? S.modules : [];
    const live = inControl && blackout === 0;
    // The satchel's second slot moves into the jar once the jar is emptied.
    if (!save.jar && save.jar2) {
      save.jar = save.jar2;
      save.jar2 = null;
    }
    // Phase 15: release the creature in the jar (J, d-pad left, or the release button).
    releaseBtn.hidden = !(jarReleaseLabel() && !aboard);
    if (releaseArm && time > releaseArm.until) releaseArm = null;
    if (s.release && live && !aboard) releaseFromJar();
    const marks = handGear(s, live, !aboard);
    if (aboard && mods.includes('sdome')) {
      for (const m of pickups.materials()) if (Math.hypot(m.x - sub.x, m.y - sub.y) < 1900) marks.push({ x: m.x, y: m.y, teal: true });
    } else if (glowfinMarking(save, time)) {
      // A riding glowfin (the sonar dome, if she has one, marks all the time and is the better).
      for (const m of pickups.materials()) if (Math.hypot(m.x - sub.x, m.y - sub.y) < GLOWFIN_REACH) marks.push({ x: m.x, y: m.y });
    }
    // The grabber arm (and an older save's tractor beam): drive slowly and it draws the nearest loose material in, one every 1.2 s.
    tractorBeamT = Math.max(0, tractorBeamT - dt);
    if (tractorBeamT <= 0) tractorBeam = null;
    if (aboard && (mods.includes('grabber') || mods.includes('tractor')) && S && !S.docked && Math.hypot(sub.vx, sub.vy) < 260) {
      tractorAt -= dt;
      if (tractorAt <= 0) {
        tractorAt = 1.2;
        let best: { id: string; x: number; y: number } | null = null;
        let bd = 300;
        for (const m of pickups.materials()) {
          const d = Math.hypot(m.x - sub.x, m.y - sub.y);
          if (d < bd && bagHasRoom(save, m.kind)) {
            bd = d;
            best = m;
          }
        }
        const b = best as { id: string; x: number; y: number } | null;
        if (b) {
          const kind = pickups.tractorTake(b.id, save);
          if (kind) {
            save.bag[kind]++;
            hud.refreshInventory(kind);
            hud.toast(`+1 ${MATERIALS[kind].name} (${mods.includes('tractor') ? 'tractor beam' : 'grabber arm'})`);
            sound.tractor();
            const from = sub.pullPoint(mods.includes('tractor'));
          tractorBeam = { x0: from.x, y0: from.y, x1: b.x, y1: b.y };
            tractorBeamT = 0.6;
          }
        }
      }
    }
    // The drill nose (Phase 13: the seam plus mineral lodes along the sub's routes). Hold Collect with the bow
    // at it; the offer shows on the Collect label (and the control helper) like every other action.
    sub.drilling = false;
    drillSound = null;
    const seamNear = !seam.open && Math.hypot(sub.bowX() - SEAM.x, sub.y - SEAM.y) < 230;
    const lode = S && aboard && !seamNear ? lodeAt(sub.bowX(), sub.y) : null;
    if (S && aboard && (seamNear || lode) && !hud.collectOffer) {
      const wait = lode ? lodeWait(save, lode) : 0;
      if (!mods.includes('drill')) {
        hud.setCollect(seamNear ? 'Soft rock seam: a drill nose could bore it' : 'Mineral lode: too hard without a drill nose', 0, false, true);
        drillT = 0;
      } else if (wait > 0) {
        hud.setCollect(`Lode resealing · ready in about ${Math.ceil(wait / 60)} min`, 0, false, true);
        drillT = 0;
      } else {
        const secs = seamNear ? 3 : LODE_SECONDS;
        if (live && s.collect) {
          drillT += dt;
          sub.drilling = true;
          const bx = seamNear ? sub.bowX() + sub.face * 30 : lode!.x + (sub.bowX() - lode!.x) * 0.35;
          const by = seamNear ? sub.y + 5 : lodeY(lode!) - 26;
          gearFx.drillSparks(bx, by);
          motion?.disturb({ x: bx, y: by, vx: sub.face * 60, vy: -40, radius: 60, strength: 0.4 });
          shake = Math.min(1, Math.max(shake, 0.06));
        } else drillT = Math.max(0, drillT - dt * 1.5);
        hud.setCollect(seamNear ? 'Drill the soft seam' : `Drill the ${lode!.where} lode`, Math.min(1, drillT / secs));
        if (sub.drilling) drillSound = Math.min(1, drillT / secs);
        if (drillT >= secs) {
          drillT = 0;
          sound.drillBreak();
          if (seamNear) {
            seam.open = true;
            save.seamOpen = true;
            scenery.setSeam(true);
            drone.cheer();
            grant(major('gear', 'Way opened', 'A sealed grotto', 'The drill breaks through the seam.'));
            hud.note('The drill breaks through! Behind the seam, a sealed grotto: glowing blooms that never saw a lamp, vent ore, and an Echo whorl.');
            persist();
          } else if (lode) drillLode(lode);
        }
      }
    } else if (!sub.drilling) drillT = Math.max(0, drillT - dt);
    lodeArt.update(save, time);
    gearFx.update(dt, time, marks, tractorBeam, zoom);
    if (S) sub.setLook(!!S.plating, !!save.sanctum.contact);
    singBtn.hidden = aboard || !canSingResonator(save);
  }
  const flareBtn = document.getElementById('btn-flare') as HTMLButtonElement;
  const netBtn = document.getElementById('btn-net') as HTMLButtonElement;
  const FIND_NOTE = 'Kept in your scanner log.';
  function interiorFrame(dt: number, deltaMS: number): void {
    // Scanning is for the water: its name tags and its offer stay outside.
    if (idTimer > 0) {
      idTimer = 0;
      hud.setTags([], 0);
    }
    hud.setScanTarget(null, 0);
    // The full-screen tank, care and the other panels own the pointer while they are open, as in the
    // water (Colin, Nov 29, 2026: after feeding in the Great Creature case on a phone, the stick was stuck).
    input.suspended = padNav.active || petrelPanel.open || care.active || sanctuary.active || dockUI.active || station.active || garden.active || hatchPanel.active || build.active;
    input.update();
    const s = input.state;
    if (s.kit && !padNav.active && !menus.paused) fieldKit.toggle();
    const paused = hud.reading || zoneMap.open;
    // The interior reads her state straight from the save, so they never drift apart.
    if (inside === 'corvina') interior.syncState(save.corvina.breakers, save.corvina.taken ?? []);
    if (inside === 'fulmar') interior.syncState(save.fulmar.breakers, [...save.fulmar.taken, ...fulmarVisitTaken]);
    if (inside === 'sanctum') interior.syncState([], save.sanctum.taken);
    if (inside === 'engine') interior.syncState([], [...(save.corvina.engine ??= { taken: [] }).taken, ...engineVisitTaken]);
    // The machines of a wreck: Net throws the catch net.
    if (combat) {
      combat.armed = hasGear(save, 'rivet');
      combat.wide = hasGear(save, 'rivet2');
      if (s.net && !paused) combat.throwNet();
    }
    netBtn.hidden = !(combat && hasGear(save, 'rivet'));
    if (inside === 'base' && baseHooks && (keepsakeRedraw || baseHooks.level.signature !== baseSignature(layout))) {
      keepsakeRedraw = false;
      // A piece finished or was taken down while you were inside: rebuild the rooms around you.
      const level = buildBaseLevel(layout, livingBases);
      if (!level) {
        exitBase(baseDome ?? -1);
        return;
      }
      baseHooks = new BaseHooks(level, baseCtx, baseDome);
      interior.reload(level.map, baseHooks);
      if (!interior.standable(interior.walker.x, interior.walker.y)) interior.place(baseHooks.spawn.x, baseHooks.spawn.y, 1);
    }
    // The same dive bag as in the water, swinging at the hip.
    interior.walker.load = bagLoad(save);
    interior.walker.jar = save.jar;
    interior.walker.kit = kitLook();
    interior.canGrapple = hasGear(save, 'tow');
    // Tending a tank indoors: the walker waits at the window while the panel is open.
    // Milestone 9: the Hatchery's panel frames its cradles the same way.
    if (inside === 'base' && care.active && care.tankId !== null && baseHooks) {
      const f = baseHooks.tankFocus(care.tankId);
      interior.focus = f ? { ...f, panelPx: Math.min(360, cssW * 0.44) + 24, lampGain: livingBases ? 0.16 : 1 } : null;
    } else if (inside === 'base' && hatchPanel.active && hatchPanel.pieceId !== null && baseHooks) {
      const f = baseHooks.roomFocus(hatchPanel.pieceId);
      interior.focus = f ? { ...f, panelPx: Math.min(360, cssW * 0.44) + 24 } : null;
    } else if (inside === 'base' && station.active && station.pieceId !== null && baseHooks) {
      const f = baseHooks.roomFocus(station.pieceId);
      interior.focus = f ? { ...f, panelPx: Math.min(380, cssW * 0.46) + 24 } : null;
    } else if (inside === 'sanctum' && contact.active) {
      // First contact: the camera draws back to frame the Choir's chamber.
      // On a phone the answer pads take the bottom quarter, so the floor sits above them.
      interior.focus = { x: CHOIR_AT.x, y: CHOIR_AT.y + (cssH < 500 ? 110 : 40), h: cssH < 500 ? 1000 : 900, panelPx: 0, centred: true };
    } else {
      interior.focus = null;
      if (care.available !== null && !care.active) care.setAvailable(null);
      if (station.available !== null && !station.active) station.setAvailable(null);
    }
    if (inside !== 'base' && garden.active) garden.close();
    if (inside !== 'base' && hatchPanel.active) hatchPanel.close();
    if (inside !== 'base' && station.active) station.close();
    care.update(dt);
    hatchPanel.update(dt);
    station.update(dt);
    contact.update(dt);
    if (mateCritter && inside === 'sanctum') {
      // Phase 23: the companion floats in its bubble of light beside Kestrel, glowing as it answers.
      const k = contact.companionK;
      mateCritter.setVisible(k > 0.02);
      // Beside Kestrel at the plinth (or beside the plinth, if he has wandered off).
      const near = Math.abs(interior.walker.x - PLINTH_AT.x) < 260 && Math.abs(interior.walker.y - PLINTH_AT.y) < 200;
      const ax = near ? interior.walker.x : PLINTH_AT.x;
      const ay = near ? interior.walker.y : PLINTH_AT.y;
      const toward = Math.sign(CHOIR_AT.x - ax) || 1;
      const mx = ax + toward * 64;
      const my = ay - 90 - k * 50 + Math.sin(time * 1.6) * 3;
      choir.bubbleAt.x = mx;
      choir.bubbleAt.y = my;
      const g = contact.companionGlow;
      mateCritter.update(dt, time, mx, my, toward * (8 + g * 20), 0, { vigour: 0.6 + g * 0.4, size: Math.max(0.05, k) * 1.9, notice: g });
      mateCritter.glow.alpha = 0.6 + g * 0.8;
    }
    tankLife.setSuspended(sanctuary.active);
    baseHooks?.tankLife.setSuspended(sanctuary.active);
    if (sanctuary.active) sanctuary.update(dt, cssW, cssH);
    const frozen = care.active || sanctuary.active || garden.active || hatchPanel.active || station.active || petrelPanel.open || contact.active || !!poolBoard;
    const poolAt = livingBases && inside === 'base' ? baseHooks?.moonpoolAt(interior.walker.x, interior.walker.y) : undefined;
    // The resonator sings at the song-lock, and while you answer the Choir.
    {
      const want = Math.max(contact.singing, interior.label === 'Sing to the song-lock' && s.collect ? 1 : 0);
      interior.walker.singing += (want - interior.walker.singing) * Math.min(1, dt * 5);
    }
    const evs: InteriorEvent[] = interior.update(
      dt,
      frozen ? { moveX: 0, moveY: 0, jump: false, collect: false, lamp: false, sealVisor: !!poolBoard } : {
        moveX: s.moveX, moveY: s.moveY, jump: s.jumpHeld, sprint: s.sprint, collect: s.collect, doorsLocked: s.doorLocked, lamp: s.lamp,
        sealVisor: !!poolAt && (s.moveY > 0.5 || interior.pos.climbing),
      },
      paused,
    );
    // Moon Pool climb-down animation into docked KS-1: walk to the ladder, climb down the rungs into the sub hatch.
    if (poolBoard && inside === 'base' && !paused) {
      poolBoard.t += dt;
      const WALK_T = 0.24;
      const CLIMB_T = 0.54;
      if (poolBoard.t < WALK_T) {
        const u = smooth(poolBoard.t / WALK_T);
        const dir = Math.sign(poolBoard.lx - poolBoard.x0) || 1;
        interior.walker.face = dir;
        interior.walker.pose = 'walk';
        interior.walker.onGround = true;
        interior.walker.vx = dir * 130;
        interior.walker.x = poolBoard.x0 + (poolBoard.lx - poolBoard.x0) * u;
        interior.walker.y = poolBoard.topY;
      } else {
        const p = smooth(Math.min(1, (poolBoard.t - WALK_T) / CLIMB_T));
        interior.walker.pose = 'climb';
        interior.walker.onGround = false;
        interior.walker.vx = 0;
        interior.walker.vy = 180;
        interior.walker.climbPhase += dt * 8.5;
        interior.walker.x = poolBoard.lx;
        interior.walker.y = poolBoard.topY + (poolBoard.botY - poolBoard.topY) * p;
        if (p > 0.45 && !poolBoard.cued) {
          poolBoard.cued = true;
          sound.hatchCue(true);
        }
        interior.walker.view.alpha = p > 0.52 ? Math.max(0, 1 - (p - 0.52) / 0.48) : 1;
      }
      interior.walker.animate(dt);
      if (poolBoard.t >= WALK_T + CLIMB_T) {
        poolBoard = null;
        interior.walker.view.alpha = 1;
        interior.leave();
        inside = null;
        backToWater();
        boardSub(false);
        persist();
        return;
      }
    }
    if (livingBases && inside === 'base' && !paused && !frozen && s.moveY > 0.5) {
      const dock = baseHooks?.moonpoolAt(interior.walker.x, interior.walker.y);
      const ladder = dock && baseHooks?.moonpoolLadder(dock.id);
      if (dock && ladder && interior.walker.y >= ladder.y) {
        descendIntoMoonpool(dock);
        return;
      }
    }
    const maxO2 = maxOxygen(save);
    if (!paused) {
      save.playSeconds += dt;
      // Old, dry air in a sealed ship: breathable. The suit slowly mends between knocks.
      save.oxygen = Math.min(maxO2, save.oxygen + (maxO2 / 3) * dt);
      suitCalm += dt;
      if (inside === 'base') save.suit = Math.min(1, save.suit + dt * 0.25);
      // In the machines' wrecks the suit seals itself after a few quiet seconds (steam and bilge water still sting).
      else if (combat) save.suit = mendSuit(save.suit, suitCalm, dt);
      else if (suitCalm > 8) save.suit = Math.min(1, save.suit + dt * 0.012);
      if (inside === 'base') {
        const o = baseOutside();
        simBase(dt, { x: o.x, y: o.y, face: 1, speed: 0, repairing: false, aboard: false });
      }
    }
    // Waking up in the dome after a blackout: the screen fades back in here.
    blackoutFrame(dt);
    for (const e of evs) {
      if (e.type === 'exit') {
        if (inside === 'fulmar') exitFulmar();
        else if (inside === 'sanctum') exitHeart();
        else if (inside === 'engine') exitEngine();
        else exitCorvina();
        return;
      } else if (e.type === 'door' && e.ch === 'E' && inside === 'corvina') {
        enterEngine();
        return;
      } else if (e.type === 'door' && e.ch === 'W' && inside === 'corvina') {
        const firstOpen = !save.corvina.door;
        save.corvina.door = true;
        cv.door = true;
        corvinaSurge = 0;
        if (firstOpen) {
          drone.cheer();
          grant(major('gear', 'Escape & shortcut', 'Corvina seaward bulkhead', 'Lower hull shortcut permanently unsealed.'));
          hud.note('The heavy dogs slam back and the seaward bulkhead swings wide — you burst out onto the wreck shelf! This lower entrance stays open from now on.');
        }
        exitCorvina(true);
        return;
      } else if (e.type === 'door' && e.ch === 'W' && inside === 'fulmar') {
        const firstOpen = !save.fulmarEscape;
        save.fulmarEscape = true;
        if (firstOpen) {
          drone.cheer();
          grant(notable('gear', 'Shortcut opened', 'East hydrophone hatch', 'Fast deep-floor shortcut beside the Sanctum.'));
          hud.note('The east hydrophone hatch grinds open onto the deep trench floor — a fast way back in and out of the Fulmar!');
        }
        exitFulmar(true);
        return;
      } else if (e.type === 'find' && inside === 'engine') {
        if (e.id === '1' || e.id === '2' || e.id === '3') {
          // Repeatable Engine Room Salvage Crate: respawns on every visit, feeds base storage.
          if (!engineVisitTaken.includes(e.id)) engineVisitTaken.push(e.id);
          const loot = e.id === '1' ? 'brass' : e.id === '2' ? 'plate' : 'brass';
          save.stored[loot] = (save.stored[loot] ?? 0) + 1;
          if (e.id === '3') save.stored.plate = (save.stored.plate ?? 0) + 1;
          const lootText = e.id === '3' ? '1 brass fitting & 1 hull plating' : `1 ${MATERIALS[loot].name.toLowerCase()}`;
          hud.refreshInventory();
          hud.toast(`Salvage crate: ${lootText} sent to base storage.`, 'done');
        } else if (e.id === '7') {
          save.corvina.engine ??= { taken: [] };
          if (!save.corvina.engine.taken.includes(e.id)) save.corvina.engine.taken.push(e.id);
          grant(notable('data', 'Log found', 'The chief engineer’s log'));
          if (!save.scans.includes('enginelog')) save.scans.push('enginelog');
          hud.showReading("The chief engineer's log", SCAN_ENTRIES.find((x) => x.id === 'enginelog')!.text, FIND_NOTE);
        } else {
          save.corvina.engine ??= { taken: [] };
          if (!save.corvina.engine.taken.includes(e.id)) save.corvina.engine.taken.push(e.id);
          grant(notable('piece', 'Salvage', "The keeper's hoard", 'Brass, copper, quartz and hull plating.'));
          save.bag.brass += 4;
          save.bag.copper += 4;
          save.bag.quartz += 3;
          save.bag.plate += 2;
          hud.refreshInventory();
          hud.note("The keeper's hoard: everything its machines scraped off the ship for years. 4 brass fittings, 4 copper, 3 quartz and 2 hull plating.");
        }
        persist();
      } else if (e.type === 'find' && inside === 'sanctum') {
        if (e.id === '1') {
          grant(notable('fragment', 'Song-lock opened', 'The heart', '', 'choir'));
          hud.note('The resonator sings, the lens of light sings back, and the song-lock folds itself away.');
        } else if (e.id === '9') startContact();
        persist();
      } else if (e.type === 'breaker' && inside === 'fulmar') {
        sound.clip();
        if (e.power) grant(notable('light', 'Power restored', 'The Fulmar', 'Lamps, the lift and the array room.'));
        const left = save.fulmar.breakers.filter((b) => !b).length;
        hud.toast(
          e.power
            ? "With a groan the Fulmar's emergency power comes back: lamps along her decks, the lift, and the door to her array room."
            : `The breaker clunks over. ${left} more somewhere aboard.`,
          'big',
        );
        persist();
      } else if (e.type === 'find' && inside === 'fulmar') {
        if (e.id === '1' || e.id === '2' || e.id === '3') {
          // Repeatable Fulmar Deep Salvage Crate: respawns on every fresh visit, feeds base storage.
          if (!fulmarVisitTaken.includes(e.id)) fulmarVisitTaken.push(e.id);
          const loot = e.id === '1' ? 'brass' : e.id === '2' ? 'plate' : 'bloom';
          save.stored[loot] = (save.stored[loot] ?? 0) + 1;
          if (e.id === '3') save.stored.plate = (save.stored.plate ?? 0) + 1;
          const lootText = e.id === '3' ? '1 glowing bloom & 1 hull plating' : `1 ${MATERIALS[loot].name.toLowerCase()}`;
          hud.refreshInventory();
          hud.toast(`Deep salvage crate: ${lootText} sent to base storage.`, 'done');
          persist();
          continue;
        }
        if (!save.fulmar.taken.includes(e.id)) save.fulmar.taken.push(e.id);
        const needsRivetPlans = e.id === '8' && !save.finds.includes('rivetplans') && !save.blueprints.includes('rivet') && !hasGear(save, 'rivet');
        if (e.id !== '6' && !needsRivetPlans) grant(
          e.id === '4' || e.id === '5'
            ? notable('fragment', 'Signal found', 'Pattern spool', 'A Signal array could read it.', 'choir')
            : e.id === '7'
              ? notable('data', 'Log found', 'The Fulmar’s listening log')
              : e.id === '8'
                ? notable('piece', 'Salvage', 'Airlock countermeasure locker', 'Spare brass fittings and hull plating.')
                : notable('piece', 'Salvage', 'A supply locker', 'Vent ore, brass and a glowing bloom.'),
        );
        if (e.id === '4') {
          if (!save.signals.found.includes('sig3')) save.signals.found.push('sig3');
          hud.toast('A pattern spool from the comms rack, labelled "NIGHT 3,104 · BELOW". ' + signalArrayNote(save), 'big');
        } else if (e.id === '5') {
          if (!save.signals.found.includes('sig4')) save.signals.found.push('sig4');
          hud.toast('The last spool, still threaded in the array\'s reader: "LAST NIGHT · THE DOOR". ' + signalArrayNote(save), 'big');
        } else if (e.id === '6') {
          if (!save.blueprints.includes('resonator')) takeFind('resonplans');
          hud.showReading(
            'Resonator drawings',
            "Pinned over the array's reader: drawings for a ring of tuned crystal and vent ore, with the Choir's patterns written round it like music. The crew's last note: \"It sings their words back. The doors below answer to nothing else.\"",
            "Learned: a ring that wide needs a hull to carry it. KS-1's deep shell could, once the Signal array has read all four spools.",
          );
        } else if (e.id === '7') {
          if (!save.scans.includes('fulmarlog')) save.scans.push('fulmarlog');
          const entry = SCAN_ENTRIES.find((x) => x.id === 'fulmarlog')!;
          hud.showReading("The Fulmar's listening log", entry.text, FIND_NOTE);
        } else if (e.id === '8') {
          if (needsRivetPlans) {
            takeFind('rivetplans');
            hud.showReading(
              'Airlock countermeasure locker',
              "Sealed in an emergency cylinder beside the Fulmar's airlock: her crew's own drawings for the CN-1 catch net and its guard plate.\n\nA grease-pencil note on the lid: \"The maintenance machines have the reactor and turbine decks. They only want tidying up. Bring a net, and be kind to them.\"",
              'Learned: a Workshop can build it.',
            );
          } else {
            save.stored.brass = (save.stored.brass ?? 0) + 2;
            save.stored.plate = (save.stored.plate ?? 0) + 1;
            hud.refreshInventory();
            hud.toast('Airlock countermeasure locker: 2 brass fittings and 1 hull plating sent to base storage.', 'done');
          }
        } else {
          save.bag.ore += 3;
          save.bag.brass += 2;
          save.bag.bloom += 1;
          hud.refreshInventory();
          hud.toast('A supply locker: 3 vent ore, 2 brass fittings, and a glowing bloom pressed in a jar.', 'done');
        }
        persist();
      } else if (e.type === 'breaker') {
        sound.clip();
        if (e.power) grant(notable('light', 'Power restored', 'The Corvina', 'Lights, the lift and the survey lab.'));
        hud.toast(
          e.power
            ? "With a clunk and a hum the Corvina's emergency power comes back: lights along her decks, the lift, and the door to her survey lab."
            : 'The breaker clunks over. One more somewhere aboard brings her emergency power back.',
          'big',
        );
        persist();
      } else if (e.type === 'find') {
        if (e.id !== '2' && e.id !== '6') grant(
          e.id === '1'
            ? save.blueprints.includes('sonar') ? notable('data', 'Data found', 'Sonar test logs') : researchReward(GEAR.sonar.name, 'Ready to build in a Workshop.')
            : e.id === '3'
              ? notable('data', 'Log found', 'The Corvina’s log')
              : notable('piece', 'Salvage', 'A salvage crate', 'Brass fittings and hull plating.'),
        );
        if (e.id === '1') {
          if (!save.blueprints.includes('sonar')) save.blueprints.push('sonar');
          hud.showReading('Sonar test logs', "Pages of pulse tests from the Corvina's lab: echoes off rock, off silt, off something large that moved between pings.\n\nWith these a Workshop can build the sonar pulse: it maps hollows hidden behind silt and rock, and sends hunters back into their dens.", 'The Workshop can build it now.');
        } else if (e.id === '2') {
          if (!save.blueprints.includes('psuit')) takeFind('suitplans');
          const startSurge = triggersCorvinaSurge('2', save);
          hud.showReading(
            'Pressure suit drawings',
            startSurge
              ? "A waterproof roll of drawings: a deep-water suit, brass-ringed and pressure-sealed, safe far below the Kestrel suit.\n\nAs you lift the tube from its cradle, a rusted ballast valve groans below deck and cold seawater begins surging into the hold! Race down to the lower hold's west bulkhead wheel to vent and unseal the seaward shortcut!"
              : 'A waterproof roll of drawings: a deep-water suit, brass-ringed and pressure-sealed, safe far below the Kestrel suit.\n\nA Workshop can build it. You will need it for the trench.',
            startSurge ? 'Taken! Unseal the seaward bulkhead wheel (lower hold, far left)!' : 'Learned: a Workshop can build it.',
          );
          if (startSurge) {
            corvinaSurge = 0.001;
            shake = Math.max(shake, 0.35);
            sound.creak(1);
          }
        } else if (e.id === '3') {
          if (!save.scans.includes('cvlog')) save.scans.push('cvlog');
          const entry = SCAN_ENTRIES.find((x) => x.id === 'cvlog')!;
          hud.showReading("The Corvina's log", entry.text, FIND_NOTE);
        } else if (e.id === '6') {
          // Phase 19: the catch net drawings, beside the welded engine room door.
          if (!save.blueprints.includes('rivet') && !hasGear(save, 'rivet')) takeFind('rivetplans');
          hud.showReading(
            "The bosun's locker",
            "Oilcloth drawings stamped HULL KEEPER: a weighted net, and a guard plate for the forearm to brace behind. The knots must slip loose around anything alive, and not many people can still tie those. Pencilled on the back: \"For bringing the keeper's machines in for mending. They take a diver for fouling now, so wait till they fall over. The engine room door is welded. Don't open it without one of these.\"",
            'Learned: a Workshop can build it.',
          );
        } else {
          save.bag.brass += 3;
          save.bag.plate += 2;
          hud.refreshInventory();
          hud.toast('A salvage crate: 3 brass fittings and 2 hull plating, still dry.', 'done');
        }
        persist();
      } else if (e.type === 'hurt') {
        if (!consumeSuitShield()) {
          save.suit = Math.max(0, save.suit - e.amount);
          suitCalm = 0;
          hud.suitHit();
          sound.hurt(e.why);
        }
        if (e.why === 'bilge' && !save.tips.includes('bilge')) {
          save.tips.push('bilge');
          hud.toast('The bilge is deep, cold and full of wreckage: you haul yourself back out where you last stood. Your suit takes a knock.', 'warn');
        }
        if (save.suit <= 0) {
          // The suit gives way: back outside, and the usual blackout takes over.
          if (inside === 'fulmar') exitFulmar();
          else exitCorvina();
          return;
        }
      } else if (e.type === 'lift') sound.clamps(true);
      else if (e.type === 'grapple') sound.clip();
      else if (e.type === 'jump') sound.step(true);
      else if (e.type === 'land') sound.step(false, e.hard);
    }
    if (inside === 'corvina' && corvinaSurge > 0 && !paused) {
      corvinaSurge += dt;
      if (corvinaSurge >= CORVINA_SURGE_SECONDS) {
        const safe = corvinaSpot('1');
        interior.place(safe.x, safe.y, -1);
        corvinaSurge = 0.001;
        shake = Math.max(shake, 0.3);
        hud.toast('Cold bilge water surges through the hold — you haul yourself back up to the survey lab! Drop down and spin the west bulkhead wheel!', 'warn');
      }
    }
    hud.setCollect(frozen ? null : interior.label, frozen ? 0 : interior.progress, interior.labelTap, interior.labelInfo);
    const surgeBanner =
      inside === 'corvina' && corvinaSurge > 0
        ? `Rising bilge! Drop to the lower hold (west end) and spin the seaward bulkhead wheel · ${Math.max(1, Math.ceil(CORVINA_SURGE_SECONDS - corvinaSurge))} s`
        : '';
    hud.setBanner(frozen ? '' : surgeBanner || interior.banner);
    watch.draw(performance.now(), save.oxygen, maxO2, 0, 0, true, { kg: carriedKg(save), ...bagLimits(save) }, save.suit);
    hud.setSuit(save.suit, save.suit < 0.995);
    hud.setSubChip(null);
    hud.setBoard(null);
    hud.setJar(jarText());
    const soundAt = inside === 'base' ? baseOutside() : inside === 'sanctum' ? { x: SANCTUM.heart.x, y: SANCTUM.heart.y - 100 } : inside === 'fulmar' ? { x: FULMAR_HATCH.x, y: FULMAR_HATCH.y + 120 } : { x: CV_HATCH.x, y: CV_HATCH.y + 120 };
    sound.update({
      dt,
      x: soundAt.x,
      y: soundAt.y,
      depthM: 20,
      surfaced: false,
      aboard: false,
      inDome: true,
      blackout: 0,
      panel: paused ? 'read' : frozen ? 'care' : '',
      speed: Math.abs(interior.walker.vx),
      boosting: false,
      lampOn: interior.lampOn,
      lowAir: 0,
      freeAir: true,
      work: interior.progress > 0 && inside !== 'base' ? 'winch' : null,
      workX: soundAt.x,
      workProgress: interior.progress,
      indoors: inside === 'base' ? 'base' : inside === 'sanctum' ? null : 'wreck',
      walk: { speed: interior.walker.vx, ground: interior.walker.onGround },
      scanning: null,
      drone: { x: 0, y: 0, welding: false },
      presses: [],
      feeders: [],
      sub: null,
      splash: 0,
      exhale: false,
      surge: 0,
      inAir: true,
      race: 0,
      suit: save.suit,
    });
    saveTimer += dt;
    if (saveTimer > 5) persist();
    ui.tick(deltaMS);
  }

  /** Place the quick ID name tags over known things in view. */
  function updateTags(camX: number, camY: number, viewW: number): void {
    if (idTimer <= 0) {
      hud.setTags([], 0);
      return;
    }
    const done = new Set(save.scans);
    const found: { id: string; x: number; y: number; d: number }[] = [];
    for (const c of scanner.candidates) {
      if (!done.has(c.id)) continue;
      const pts = c
        .points()
        .filter((p) => p.x > camX && p.x < camX + viewW && p.y > camY && p.y < camY + viewH)
        .map((p) => ({ id: c.id, x: p.x, y: p.y, d: Math.hypot(p.x - diver.x, p.y - diver.y) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 2);
      found.push(...pts);
    }
    found.sort((a, b) => a.d - b.d);
    const tags: { id: string; sx: number; sy: number; detail: boolean; below: boolean }[] = [];
    for (const f of found) {
      const sx = (f.x - camX) * zoom;
      const sy = (f.y - camY) * zoom - 18;
      // Skip tags behind the touch buttons, or on top of one already placed.
      if (document.body.classList.contains('touch') && sx > cssW - 200 && sy > cssH - 300) continue;
      if (tags.some((t) => Math.abs(t.sx - sx) < 110 && Math.abs(t.sy - sy) < 26)) continue;
      const detail = tags.length === 0 && f.d < 240;
      // Keep tags on screen, and never cover the diver: a tag that would sits under its thing instead.
      const cx = Math.max(80, Math.min(cssW - 80, sx));
      const dsx = (diver.x - camX) * zoom;
      const dsy = (diver.y - camY) * zoom;
      const tall = detail ? 90 : 34;
      const below = Math.abs(dsx - cx) < 140 && dsy < sy + 10 && dsy > sy - tall - 30;
      tags.push({ id: f.id, sx: cx, sy: below ? sy + 40 : sy, detail, below });
      if (tags.length >= 8) break;
    }
    hud.setTags(tags, Math.min(1, idTimer / 0.8));
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!resetting) persist();
      app.ticker.stop();
    } else app.ticker.start();
  });
  window.addEventListener('pagehide', () => {
    if (!resetting) persist();
  });

  // For automated checks: lets a test drive the diver without real touches.
  // Touch controls (Colin, Dec 2, 2026: Sing and Boots overlapped on his phone). The pill buttons
  // that come and go (send the bag home, release, boots, sing) share one row, laid out right to
  // left by the browser and wrapping upward, so however many show at once none can overlap.
  {
    const rail = document.createElement('div');
    rail.id = 'touch-rail';
    for (const id of ['btn-haul', 'btn-release', 'btn-boots', 'btn-sing']) {
      const b = document.getElementById(id);
      if (b) rail.appendChild(b);
    }
    // The scan label rides just above the row, so it can't sit on a pill either.
    const stack = document.createElement('div');
    stack.id = 'touch-stack';
    const label = document.getElementById('scan-label');
    stack.appendChild(rail);
    if (label) stack.appendChild(label);
    document.getElementById('controls')?.appendChild(stack);
  }

  // The crash trail: note the panels as they open.
  for (const [what, obj, m] of [
    ['opened the Petrel works', petrelPanel, 'show'],
    ['opened the tank', sanctuary, 'open'],
    ['opened build mode', build, 'open'],
    ['opened the Field kit', fieldKit, 'show'],
    ['opened a Lab or Workshop', station, 'open'],
    ['opened a habitat console', care, 'open'],
  ] as const) {
    const o = obj as unknown as Record<string, (...a: unknown[]) => unknown>;
    const orig = o[m].bind(obj);
    o[m] = (...a: unknown[]) => {
      crumb(what);
      return orig(...a);
    };
  }
  if (crashNote) {
    const when = new Date(crashNote.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    setTimeout(() => hud.toast(`The game closed unexpectedly last time (${when}), just after it ${crashNote.trail[crashNote.trail.length - 1] ?? 'started'}. Settings keeps the details.`, 'warn'), 2500);
  }
  {
    const el = document.getElementById('stat-crash');
    const c = lastCrash();
    if (el) el.textContent = c ? `${new Date(c.at).toLocaleString()}: ${c.trail.join(' → ')}${c.error ? ` · error: ${c.error}` : ''}` : 'None';
  }
  (window as unknown as { __fathom: unknown }).__fathom = {
    artReady: () => nearArtProgress(),
    artLoaded,
    propArt: () => getPropArt(),
    enterHeart: () => enterHeart(),
    interiorRef: () => interior,
    perf,
    adaptFrame: (ms: number) => adaptFrame(ms),
    renderScale,
    diver,
    app,
    save,
    scanner,
    pickups,
    layout,
    build,
    drone,
    wildlife,
    stelly,
    linnea,
    tankLife,
    care,
    tickCare: (sec: number) => tickCare(save, layout, sec),
    factory,
    linesView,
    rates,
    whorlMult: (id: number) => whorlMult(save, id),
    tickFactory: (sec: number) => {
      for (let t = 0; t < sec; t += 0.5) {
        tickBaseProduction(0.5);
      }
    },
    sub,
    dockUI,
    station,
    audio,
    sound,
    tickStations: (sec: number) => {
      for (let t = 0; t < sec; t += 0.5) tickStations(save, layout, 0.5);
    },
    debug: () => ({ holdKey, holdProgress, label: document.getElementById('collect-label')?.textContent }),
    interior,
    enterCorvina: () => enterCorvina(),
    enterFulmar: () => enterFulmar(),
    // Phase 19: the engine room and its fight (for checks).
    enterEngine: () => {
      if (inside !== 'corvina') enterCorvina();
      enterEngine();
    },
    combat: () => combat,
    contact,
    // Phase 23: start the call and answer at once (checks), as the plinth does.
    startContact: () => startContact(),
    choirGate: (home: boolean) => choirGate(home),
    zoneMap: () => zoneMap.show(save, { x: diver.x, y: diver.y }, () => {}),
    hunters,
    fangfish: { schools: fangfishSchools, loaded3d: () => isFangfish3DLoaded() },
    trenchGlow: { stats: () => trenchGlow.stats(), view: trenchGlow.view },
    wildlife3d: () => wildlife3dStats(),
    enterBase: (id: number) => enterBase(id),
    baseHooks: () => baseHooks,
    where: () => ({ inside, peek }),
    hudReading: () => hud.reading,
    // Phase 14: fire a reward moment by hand (tests and tuning), and read the slow-motion scale.
    reward: (spec: RewardSpec) => grant(spec),
    rewardGear: (id: Parameters<typeof gearReward>[0]) => grant(gearReward(id)),
    rewardPickup: (kind: MaterialId) => reward.minor(hud.chip(kind)),
    rewardScale: () => reward.timeScale(),
    rewardPin: (ms: number | null) => reward.pin(ms),
    fieldKit,
    // Phases 20-21: the hatching moment and creature cards (for checks).
    hatchMoment: (id: number) => {
      const c = [...save.creatures, ...save.nursery].find((q) => q.id === id);
      if (c) hatchMoment(c, 'in the Creature room', true);
    },
    creatureCard,
    hatchReveal,
    hatchPanel,
    // Phase 17b: the boots' silt puffs and the swim wake (for checks).
    siltPuffs,
    wake,
    releaseJar: () => releaseFromJar(),
    audioLevel: () => audio.level(),
    audioPeak: () => audio.peak(),
    audioRunning: () => audio.running,
    cam: () => ({ camX, camY, camCX, camCY, viewH, zoom }),
    backdrop3d,
    terrain3d,
    snap: () => {
      camCX = diver.x;
      camCY = diver.y;
    },
    // Phase 13: for playthrough scripts (read-only helpers) and the control helper.
    groundY,
    seedBase: (s: SaveData) => seedBenchSave(s),
    helper: controlHelper,
    hud,
    // Mobile tank zoom (Nov 26, 2026): open the Grand Sanctuary tank directly (for checks).
    sanctuary,
    // Beyond Earth (Nov 27, 2026): the Petrel's platform and the works' panel (for checks).
    petrelView,
    petrelPanel,
    tickPetrel: (sec: number) => {
      for (let t = 0; t < sec; t += 0.5) tickPetrel(save, layout, 0.5);
    },
    resonatorBar,
    villageWater,
  };
}

boot().catch((err) => {
  console.error(err);
  document.getElementById('boot-screen')?.remove();
  const box = document.getElementById('boot-error')!;
  box.hidden = false;
  const say = document.createElement('div');
  say.textContent = 'Fathomlight could not start. Your save has not been changed. Please send this message to Colin: ' + String(err?.message ?? err);
  // A save can open and still stop the game from starting: offer the earlier copies.
  const saves = listBackups();
  if (saves.length) {
    const note = document.createElement('p');
    note.textContent = 'If it keeps happening after a reload, go back to an earlier save. The current one is kept.';
    say.append(note);
    for (const b of saves) {
      const go = document.createElement('button');
      go.type = 'button';
      go.textContent = saveLabel(b);
      go.addEventListener('click', () => {
        if (restoreBackup(b.slot)) location.reload();
        else note.textContent = 'This device could not put that save back.';
      });
      say.append(go, ' ');
    }
  }
  box.replaceChildren(say);
});
