import { ColdTankView } from './scene/coldTankView';
import { loadEuropaArt } from './art/europaArt';
import { Application, BlurFilter, Container, Graphics, Matrix, RenderTexture, Sprite, Texture, UPDATE_PRIORITY, getMaxFragmentPrecision, getTestContext } from 'pixi.js';
import { useSnapRenderer } from './ui/creatureSnap';
import * as roomArt from './interior/roomArt';
import { enableWreckArt, updateWreckArt, type WreckSite } from './interior/wreckRooms';
import { paintedKindOf } from './interior/paintedRoom';
import { isKey, keyName, keysFor, padFor, padName, type Action } from './controls/bindings';
import { destroyTree } from './scene/destroyTree';
/** Phase 13: the first key bound to an action, for messages. */
const keyLabel = (a: Action): string => keyName(keysFor(a)[0] ?? '?');
import { along, FADE, fadeAt, goHome, homeLine, inOpenWater, swimIn, SHOAL, shownStep, stepLine, stepOf, STEPS, STRETCHES, cap as capital, type StretchId } from './game/sea';
import { Regrowth } from './world/regrowth';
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
import { isWaterAir, setWaterWorld, ventLensAt, WaterMotion } from './scene/waterMotion';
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
import { initSettingsUI } from './ui';
import { Input } from './input';
import { Diver, type KitLook } from './actors/diver';
import { SWIM, type SwimContext, resetWaterState, swimAction, swimDrive, visualCurrentOf } from './actors/swimInputs';
import { MAG } from './game/magboots';
import { Walker } from './actors/walker';
import { SiltPuffs } from './fx/siltPuffs';
import { Glowfin } from './actors/glowfin';
import { Bubbles } from './fx/bubbles';
import { Light, Lighting } from './fx/lighting';
import { bakeEuropaLight, EUROPA_H, europaAreas, europaLook, europaOpenSpans, europaWave } from './fx/europaLight';
import { Scenery } from './world/scenery';
import { bagRestingPlace, DroppedBagView, EFFORT, Pickups, type BagEvent } from './world/pickups';
import { isFangfish3DLoaded, School, setFangfish3DEnabled } from './actors/school';
import { TrenchGlow } from './actors/trenchGlow';
import { Stelly } from './actors/stelly';
import { releaseWildlifeBiome, releaseWildlifeSheets, wildlife3dStats } from './actors/wildlife3dPool';
import { mulberry32 } from './rng';
import { OceanCapture, type OceanRect, type OceanRegistration } from './interior/oceanCapture';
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
  AIR_POCKETS,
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
import { PETREL_DELIVERIES, deliverToWorks, partHow, worksValue, petrelDone, petrelScald, petrelStatus, stageOf, tickPetrel } from './game/petrel';
import { setSolidOverride } from './world/terrain';
import {
  bagHasRoom,
  bagLimits,
  bagLoad,
  bagWeight,
  carriedKg,
  europaCarryKg,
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
import { airClock, DENT_PER_SPEED, DENT_SPEED, docks, fitOldSub, fitSection, holdKg, isSubSilent, KS1_SAILS, KS1_STAGES, ks1Done, ks1Frame, ks1Spent, ks1Status, lackText, ringReady, SECTION_SECONDS, stockKs1, SUB_AIR, SUB_HUNTER_DENT, subDock } from './game/sub';
import { DockMode } from './ui/dock';
import { BaseView, BuildOverlay, storageCapacity } from './world/basegfx';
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
import { EuropaScene } from './scene/europaScene';
import { EuropaPanel } from './ui/europaPanel';
import { rayGearWhere, whereToBuild, type EuropaView } from './game/europaRooms';
import { newRayCall, stepRayCall } from './game/rayCall';
import { Finale } from './ui/finale';
import { buildEuropaLevel, europaBaseSignature, EuropaBaseHooks } from './interior/europaBaseLevel';
import { VoyageCutscene, type VoyageKind } from './ui/voyageCutscene';
import { KinSong } from './ui/kinSong';
import {
  arrive,
  canLaunch,
  EUROPA_CREATURES,
  EUROPA_LOG,
  EUROPA_MAT,
  EUROPA_MATS,
  EUROPA_MODULES,
  EUROPA_SPOTS,
  europaOf,
  flyHome,
  fuelNote,
  GLYPHS,
  isPresent,
  readGlyph,
  startModule,
  sendPod,
  tickSupply,
  upgradeSupply,
  SUPPLY_LEVELS,
  takeSpot,
  catchYoung,
  releaseToTank,
  tickColdTank,
  autoTendTank,
  takeTray as takeColdTray,
  takeTrayOne,
  feedTank,
  chillTank,
  courtRays,
  queuePart,
  tickProduction,
  EUROPA_PART,
  type EuropaMat,
  feedCalf,
  tickRayCalf,
  claimRequest,
  grantWishGear,
  WILD_RAYS,
  youngPresent,
  YOUNG_SPOTS,
  EUROPA_CREATURES as EU_CREATURES,
  euBagHasRoom,
  europaBag,
  unloadEuropa,
  dropCargo,
  europaWeld,
  loadCargo,
  tickEuropa,
  tickBase,
  pieceRect as euPieceRect,
  placeBase,
  moveFittingsIndoors,
  fittingSpot,
  BASE_KINDS,
  type BaseKind,
  type EuropaModuleId,
  RAY_GEAR,
  RAY_HOME,
  RAY_TRUST,
  rayOf,
  rayTrusts,
  hasRayGear,
  offerFrond,
  tickRayGear,
  canCrossPassage,
  PASSAGE_CURRENT,
  breakIce,
  startGear,
  type RayGearId,
  kinOf,
  kinRestored,
  meetKin,
  makeCore,
  ventNeeds,
  rekindle,
  KIN_GATES,
  kinCanAsk,
  kinAsk,
  sendSong,
  choirAnswers,
  FINALE_TEXT,
  makeHome,
  windCoil,
  HOME_RECIPES,
  sendHome,
  goodName,
  type HomeGood,
  isWarm,
  tickWarmTank,
  feedWarmTank,
  takeWarmTray,
  letGoCold,
  letGoWarm,
  type TankSpecies,
  type WarmSpecies,
  feedCalfOil,
  BELL_AT,
  BEACON_AT,
  HOP_COST,
  hopPetrel,
  openCrack,
  CRYSTALS,
  CRYSTAL_R,
  CRYSTAL_GATE,
  TUNES,
  NOTE_NAMES,
  SEALS,
  sealOpen,
  singMouth,
  ringNote,
  hearMemory,
} from './game/europa';
import { ABYSS, BRINE_POOLS, caveAir, ceilY, DEAD_VENTS, EUROPA_W, europaBrokenKey, europaSolid, inCaverns, inPlumeField, plumeAt, plumeEruption, PLUME_PERIOD, PLUMES, FLOE_X0, FLOES, HEARTH, inBlackWater, inWarmDeep, floorY, habAir, habSpawn, ICE_WALL_X, inPassage, LANDER, OPEN, openToSky, setEuropaBroken, SKYLIGHT } from './world/europaTerrain';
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
import { nextStepCue } from './game/nextstep';
import { storyCue } from './game/storygoal';
import { emptyJarForBlackout, initFirstRescue, RESCUE_NOTE, settleResident } from './game/firstrescue';
import { greenhouse } from './ui/greenhouse';
import { KNOWS_KESTREL, clashesIn, fitNote, keepOldNames, settleOldMates, TANK_FULL, creatureName, creaturesIn, releaseFromJar as releaseJar, jarRoom, newCreature, putInJar, takeFromJar, PLANTS, SPECIES, tankCapacity, tankDataFor, tankNumber, tickCare, wildAllowed, WILD_CAP } from './game/creatures';
import { airFactor, currentFactor, EEL_REACH, eelShock, firstRide, glowfinMarking, GLOWFIN_REACH, knockFactor, patchHull, perk, RIDER_PERK, riders, speedFactor } from './game/riders';
import { creatureMilestone, creatureSiteHint, type CreatureSite } from './game/discovery';
import { HatchPanel } from './ui/hatch';
import { COLOURS, traitsOf, traitText } from './game/traits';
import { RatesPanel } from './ui/rates';
import { Factory, TRAY_CAP, FARM_TRAY, bedsOf, heldIn, hold, machineData, pressRecipe, PRESS_MAIN, PRESS_SECOND, recipeText, setPressRecipe, spareCopper, type PressMakes, PRESS_PLATE_CAP, whorlMult, whorlsFree } from './game/factory';
import { LinesView } from './world/linegfx';
import { StationMode } from './ui/station';
import { earnTrustGear } from './game/trustgear';
import { awardKeeperGear, DIVE_LIGHT, FINDS, GEAR, hasGear, LAMP, learnBlueprints, signalArrayNote, OTHER_BLUEPRINTS, PIECE_BLUEPRINTS, RESEARCH, tickStations } from './game/gear';
import type { BlueprintId, FindId, CreatureData, DroppedBag, GearId, SpeciesId } from './game/state';
import { audio } from './audio/engine';
import { SoundDirector, WorkKind, zoneMix } from './audio/director';
import { Lurkers } from './actors/lurker';
import { Interior, InteriorEvent } from './interior/interior';
import { CORVINA_MAP, CORVINA_OPTS } from './interior/corvina';
import { ENGINE_MAP, ENGINE_OPTS, engineLayout } from './interior/engineRoom';
import { CombatLayer } from './interior/combatLayer';
import { hintLine, roundLine } from './game/bossTalk';
import { KEEPER_BEATEN, WAKE_SUIT, afterHit, combatOn, engineDoorOpen, keeperBeaten, mendSuit, type FoeSpawn } from './game/combat';
import { HELPER_ROOM, HELPERS, helperRoom, letGo, stillWild, winOver, type HelperKind } from './game/helpers';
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
import { discardFromBag, fullBagText, kgShort } from './game/bag';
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
  // P10i: Pixi keeps a hidden WebGL context alive only to test shader precision. The answer is cached
  // once asked, so release that context (phones allow about 8 live ones).
  getMaxFragmentPrecision();
  getTestContext()?.getExtension('WEBGL_lose_context')?.loseContext();
  // Creature portraits draw with this renderer instead of a second one of their own.
  useSnapRenderer(renderer);
  perf.attach((renderer as unknown as { gl: WebGL2RenderingContext }).gl);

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
  const backdrop = new Backdrop();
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

  // Progress from the last visit (or a fresh start at the Kestrel buoy).
  const loaded = loadSave(START.x, START.y);
  const save: SaveData = loaded.data;
  // Opened passages count from the very first frame, so a diver saved inside one isn't pushed out (after milestone 12).
  hidden.open = !!save.hiddenOpen;
  seam.open = !!save.seamOpen;
  // Saves that already beat the Corvina's Hull Keeper, or met Linnea's first wish on Europa, get the gear it now gives.
  if (keeperBeaten(save.corvina.engine)) awardKeeperGear(save);
  grantWishGear(save);
  // Goals (Nov 30, 2026): a save from before goals existed records what it has already earned, quietly.
  if (save.achieved === undefined) checkAchievements(save);
  // The Petrel is built in single deliveries: a save made with parts keeps what was put in.
  fitPetrelSave(save);
  fitOldSub(save);
  if (BENCH) seedBenchSave(save);

  const visualMode = (flag: string, approved = 'painted') => (urlq.get(flag) ?? approved) === approved;
  const redesigned = urlq.get('character') !== 'original';
  /**
   * P05: the swim wake, shared by Earth and Europa. A mount (KS-1, Floe Ray) passes its wider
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
  const zoneBackdrop = new ZoneBackdrop(forestMidground, shelfMidground, worldArt, !!shallowsArt);
  zoneBackdrop.build();
  const shallowsBackdrop = shallowsArt ? new ShallowsBackdrop(shallowsArt) : null;
  // The first two biomes in live 3D (Colin, Dec 4, 2026): replaces the 2D backdrop layers there once loaded.
  // Earth uses painted scenery by default. Keep bases, actors and Europa independent.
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
    const bottom = onEuropa ? floorY(floorX) : groundY(floorX);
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
  function talkToLinnea(): void {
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
        grant((shown.req.reward.kind === 'display' ? major : notable)(shown.req.reward.kind === 'egg' ? 'egg' : 'piece', 'Linnea is delighted', `Request: ${what}`, shown.line, 'life'));
        hud.toast(`Linnea's request done: ${shown.line}.`, 'big');
      }
      const fresh = topUpRequests(save);
      if (fresh.length) {
        const ask = fresh.map((q) => requestText(q));
        lines = [...lines, `I've been dreaming of ${an(ask[0])}${ask[1] ? `, and ${an(ask[1])}` : ''}. If you ever raise one, would you bring it to show me?`];
        hud.toast(`Linnea would love to see: ${ask.join('; ')}. Bring one in the jar to show her. Her wishes are in the Field kit's Book.`, 'big');
      } else if (!shown && save.requests?.active.length && Math.random() < 0.35) {
        lines = [...lines, `I still dream about ${an(requestText(save.requests.active[0]))}...`];
      }
      // Her two orders, once per new pair (not on top of the very first hello).
      const orders = hello ? null : linneaOrderLine(save);
      if (orders) lines = [...lines, orders];
      // P33: the faded water, once there is someone grown to send home; then each stretch that is whole.
      if (!hello) {
        const whole = STRETCHES.find((s) => shownStep(save, s.id) >= STEPS && !save.tips.includes(`sea-whole-${s.id}`));
        if (eyeOpen(save) && !save.tips.includes('hill-awake')) {
          save.tips.push('hill-awake');
          lines = ['It opened its eye! I always say good night to it. It never said it back, but I think it was listening.', ...lines];
        } else if (shedSeen(save) > 0 && !eyeOpen(save) && !save.tips.includes('hill-hums')) {
          save.tips.push('hill-hums');
          lines = [...lines, 'The hill hums at night. I thought everyone knew.'];
        } else if (whole) {
          save.tips.push(`sea-whole-${whole.id}`);
          lines = [`I swam through ${whole.name} today. It's loud again! Everybody's talking at once.`, ...lines];
        } else if (!save.sea && !save.tips.includes('sea-told') && save.creatures.some((c) => c.stage === 'grown')) {
          save.tips.push('sea-told');
          lines = [...lines, 'The water\'s so grey past the reef. The animals went away, and the colour went after them.', 'You have grown ones at home now. If you let one go... do you think it would come back?'];
        }
      }
      line = linneaSay.start(lines);
      persist();
    }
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
  };
  const comebacks: Record<StretchId, School[]> = {
    drop: [new School(14, { x0: 5200, x1: 6700, y0: 260, y1: 560 }, false, mulberry32(8501), 0.92, 'anthias')],
    meadow: [new School(14, { x0: 6900, x1: 8300, y0: 330, y1: 480 }, false, mulberry32(8502), 0.9, 'anthias')],
    forest: [new School(16, { x0: 10900, x1: 13900, y0: 480, y1: 1000 }, false, mulberry32(8503), 1.0, 'perch')],
    shelf: [new School(16, { x0: 20600, x1: 24800, y0: 760, y1: 1180 }, false, mulberry32(8504), 1.0, 'perch')],
    vents: [new School(14, { x0: 29300, x1: 30300, y0: 3700, y1: 4000 }, false, mulberry32(8505), 0.95, 'lanternfish')],
  };
  const comebackList = Object.values(comebacks).flat();
  const regrowth = new Regrowth(preset.detail);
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
    // Rare eggs waiting from before (or bought before a tank was built) go into the tank (Dec 2, 2026).
    if (save.gifts?.length && settleGifts(save) > 0) {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
    }
    return events;
  }
  const linesView = new LinesView();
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
      scenery.view,
      sleeper.view,
      regrowth.view,
      baseView.view,
      ...(oceanSupports ? [oceanSupports] : []),
      ...(oceanFoundations ? [oceanFoundations] : []),
      tankLife.view,
      linesView.view,
      pickups.view,
      lodeArt.view,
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
      siltPuffs.view,
      bubbles.view,
      baseView.front,
      scenery.over,
    );
    emissiveCam.addChild(gearFx.emissive, lodeArt.emissive, scenery.emissive, baseView.emissive, tankLife.emissive, pickups.emissive, wildlife.emissive, supplyBuoy.emissive, petrelView.emissive, escort.emissive, lurkers.emissive, hunters.emissive, ...fangfishSchools.map((s) => s.view), trenchGlow.view, sub.emissive, drone.emissive, ...fish.map((f) => f.lure), diver.lens, diver.resonDot, stelly.emissive, surfaceFx.view);
    if (livingBases) emissiveCam.addChild(poolFx.view);
    if (wake) emissiveCam.addChildAt(wake.view, 0);
    glowCam.addChild(scenery.glow, baseView.glow, tankLife.glow, pickups.glow, wildlife.glow, linnea.glow, supplyBuoy.glow, driftBottle.glow, petrelView.glow, escort.glow, lurkers.glow, hunters.glow, ...fangfishSchools.map((s) => s.glow!).filter(Boolean), trenchGlow.glow, sub.glow, drone.glow, ...fish.map((f) => f.halo), diver.lensGlow, diver.resonGlow);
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
  const housingSea = surroundHousing ? new HousingSea(mask, worldArt, surfaceMotion) : undefined;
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
      hud.toast(divesWith(c) ? `${creatureName(c)} the ${SPECIES[c.species].name.toLowerCase()} is coming along. It will swim beside Kestrel outside.` : `${creatureName(c)} the ${SPECIES[c.species].name.toLowerCase()} is in the specimen jar.`, 'item');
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
  // Beyond Earth (Nov 27, 2026): Europa, shown in place of the Earth ocean while Kestrel is there.
  const euSurface = new SurfaceMotion(europaWave);
  const euSurfaceFx = new SurfaceFx(euSurface);
  const europaScene = new EuropaScene(euSurface);
  europaScene.overLit.addChild(euSurfaceFx.view);
  hdrRoot.addChild(europaScene.view);
  /** P14d: Earth's lighting and light shafts with Europa's own light map; made on the first visit. */
  let euLit: { canvas: HTMLCanvasElement; mask: Texture; key: string; lighting: Lighting; shafts: Shafts3D | null } | null = null;
  const euWater = { play: 0 };
  const euCamera = new Matrix();
  const euGlandLight: Light = { x: 0, y: 0, radius: 980, intensity: 0, color: [0.84, 1, 0.95], coneCos: 0.78, coneSoft: 0.16, haze: 0.34, shadow: true };
  /** What moves between the two worlds (Kestrel, KD-1, the wake, bubbles, silt, flares and specks), and its place on Earth. */
  const onLoan = new Map<Container, { parent: Container; index: number }>();
  const europaLayers = [europaScene.overLit, europaScene.actors, europaScene.light, europaScene.specks];
  function lend(view: Container, to: Container, index = to.children.length): void {
    if (view.parent && !europaLayers.includes(view.parent)) {
      onLoan.delete(view);
      onLoan.set(view, { parent: view.parent, index: view.parent.getChildIndex(view) });
    }
    to.addChildAt(view, Math.min(index, to.children.length));
  }
  /** Europa's own dropped bag. */
  const euBag = new DroppedBagView();
  europaScene.actors.addChildAt(euBag.view, 0);
  europaScene.light.addChild(euBag.lamp, euBag.halo);
  function attachToEuropa(): void {
    if (wake) lend(wake.view, europaScene.overLit, 0);
    for (const v of [drone.view, diver.view, siltPuffs.view, bubbles.view]) lend(v, europaScene.actors);
    for (const v of [gearFx.emissive, drone.emissive, drone.glow]) lend(v, europaScene.light);
    lend(snow.view, europaScene.specks);
    snow.view.visible = true;
    siltPuffs.view.tint = 0x9db8cc;
  }
  /** Everything back to its place on Earth (last out, first in, so the saved places still fit). */
  function returnToEarth(): void {
    for (const [view, { parent, index }] of [...onLoan].reverse()) parent.addChildAt(view, Math.min(index, parent.children.length));
    onLoan.clear();
    siltPuffs.view.tint = 0xffffff;
  }
  const voyage = new VoyageCutscene();
  const europaHud = document.createElement('div');
  europaHud.id = 'europa-hud';
  europaHud.hidden = true;
  document.body.appendChild(europaHud);
  let onEuropa = false;
  worldLayers.push(overlayCam);
  /** Which interior you're on foot in, if any. */
  let inside: 'corvina' | 'base' | 'fulmar' | 'sanctum' | 'engine' | 'europa' | null = null;
  /** The Europa base on foot (stage 2, Nov 28, 2026). */
  let euHooks: EuropaBaseHooks | null = null;
  let euFitSig = '';
  let euExitPending: 'hab' | 'moonpool' | null = null;
  /** Biome 5: the plume eruption that last scalded Kestrel (so each one only stings once). */
  let euScalded = '';
  /** Phase 7: Europa's ending, the Choir's answer and the credits. */
  const finale = new Finale();
  /** The Petrel's hop (biome 5): between the hab and the landing beacon in the plume fields. */
  function hopTo(dest: 'hab' | 'beacon'): void {
    const why = hopPetrel(save);
    if (why) return hud.toast(why, 'warn');
    europaPanel.close();
    if (inside === 'europa') exitEuropaBase('hab');
    const r = rayOf(save);
    if (r.riding) dismountRay();
    const to = dest === 'hab' ? habSpawn() : { x: BEACON_AT.x + 90, y: BEACON_AT.y + 140 };
    diver.x = to.x;
    diver.y = to.y;
    diver.vx = diver.vy = 0;
    // Your ray comes along, if it trusts you (it rides in the Petrel's moon pool).
    if (rayTrusts(save)) {
      r.x = to.x - 160;
      r.y = to.y + 60;
    }
    camCX = diver.x;
    camCY = diver.y;
    drone.teleport(diver.x, diver.y);
    sound.clip();
    hud.toast(dest === 'hab' ? 'The Petrel lifts off the ice, hops back over the shelf and sets down over the bore shaft.' : 'The Petrel lifts off over the shaft, crosses the ice in one long hop, and sets down beside the beacon in the plume fields.', 'big');
    persist();
  }
  /** Biome 4: which singing crystals Kestrel is inside now, and how far along each seal's tune he is. */
  const euCrystalIn = new Set<number>();
  const euTune: Partial<Record<'s1' | 's2', number>> = {};
  /** The four notes, as the kin sing them. */
  const CRYSTAL_HZ = [261.63, 329.63, 392, 493.88];
  /** Milestone 11: the Choir in the sanctum's heart, and first contact (the ending). */
  const choir = new ChoirForm(livingCreatures);
  const contact = new Contact(choir);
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
    hud.toast(`Its ${traitText(species, t!)} look will turn up on the reef from now on.`, 'big');
  }
  /** A creature let go for good (the tank, the reserve or the jar). Returns what to tell the player. */
  function setFree(c: CreatureData): string {
    const name = creatureName(c);
    wildlife.release(c.species, c.stage, save);
    noteRestock(c.species, c.traits);
    const home = goHome(save, c, name, traitsOf(c), (c.bond ?? 0) >= KNOWS_KESTREL);
    if (!home) return `Released. ${name} heads home to ${SPECIES[c.species].home}. Only grown creatures bring the water back.`;
    wildlife.settle(save);
    return `${name} swims home to ${home.stretch.name}. ${homeLine(home)}`;
  }
  /** P33: how far each stretch has come back, as drawn (0..3). It moves while Kestrel watches. */
  const seaLook = Object.fromEntries(STRETCHES.map((s) => [s.id, shownStep(save, s.id)])) as Record<StretchId, number>;
  const seaFade = (id: StretchId) => along(FADE, seaLook[id]);
  function updateSea(dt: number): void {
    const x = save.sub?.aboard ? sub.x : diver.x;
    if (!interior.active && !build.active) {
      const news = swimIn(save, x);
      if (news) {
        const { stretch, to } = news;
        const names = (save.sea?.friends ?? []).filter((f) => f.at === stretch.id).slice(-2).map((f) => f.name);
        const line = `${stepLine(to)}${names.length ? ` ${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} here somewhere.` : ''}`;
        grant((to >= STEPS ? major : notable)('creature', to >= STEPS ? 'The sea remembers' : 'The water is changing', capital(stretch.name), line, 'life'));
        persist();
      } else if (!save.tips.includes('sea-grey') && inOpenWater(x) && stepOf(save, inOpenWater(x)!.id) === 0) {
        save.tips.push('sea-grey');
        hud.toast('The water turns grey past the reef. Hardly anything swims here now.');
      }
    }
    for (const s of STRETCHES) {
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
      hud.toast(HILL_STIRS[shedSeen(save) - 1]);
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
      grant(major('creature', 'It was never a hill', 'The sleeper', 'Something very old has been lying under Kestrel all this time. The sea is loud enough to wake for.', 'life'));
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
      hud.toast(`${r.title}! ${r.line}.`, 'big');
    }
  }
  // Phase 15: the Field kit (I): Kestrel's gear, KS-1, KD-1 and the collection. The world holds still while it is open.
  const fieldKit = new FieldKit({
    openCard: (c) => creatureCard.show(c),
    letMachineGo: (id) => {
      const h = letGo(save, id);
      if (!h) return;
      hud.toast(`${h.name} is on its way back to the wreck. You can win it over again.`);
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
    openMap: () => zoneMap.show(save, interior.active ? null : { x: diver.x, y: diver.y }, (id) => {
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
  let peek: { kind: 'care' | 'station' | 'dock' | 'build'; id: number | null; select: number | null; x: number; y: number;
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
  /** Show a reward card; `then` runs once the cards have closed (a reading panel, for example). */
  const grant = (spec: RewardSpec | { tier: 'automation'; line: string }, then?: () => void) => {
    if (spec.tier === 'automation') {
      hud.toast(spec.line, 'scan', { group: 'automation', item: spec.line, summary: lines => lines.join(' · ') });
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
    makeHome: (id) => {
      const why = makeHome(save, id);
      if (why) return hud.toast(why, 'warn');
      grant(major('piece', 'Made with Europa’s goods', HOME_RECIPES[id].name, HOME_RECIPES[id].job, 'kestrel'));
      hud.refreshInventory();
      persist();
    },
    windCoil: () => {
      const why = windCoil(save);
      if (why) return hud.toast(why, 'warn');
      sound.clip();
      hud.toast(`A copper coil wound (${save.europa?.home?.coils ?? 0} waiting for the pod to Europa).`, 'item');
      persist();
    },
  });
  const exchangePanel = new ExchangePanel({
    save: () => save,
    persist,
    changed: () => {
      tankLife.sync(save, layout);
      baseHooks?.syncTanks();
    },
    toast: (text, kind) => hud.toast(text, kind),
    refreshInventory: () => hud.refreshInventory(),
    onOrder: (order, line) => {
      const kind = order.reward.kind;
      sound.toast('big');
      // A held card: it pops over the buoy's page, where a passing one would be hard to read.
      grant(major(kind === 'egg' ? 'egg' : kind === 'whorl' ? 'whorl' : kind === 'song' ? 'creature' : 'piece', 'Linnea is delighted', orderRewardName(order.reward), line, 'life'));
      hud.toast(kind === 'song' ? `Linnea hums over the radio. ${line}.` : `Linnea's order done: ${line}.`, 'big');
    },
  });
  {
    const toast = hud.toast.bind(hud);
    hud.toast = (text, kind = 'item', merge) => {
      // While a major card holds the screen, its notices wait until it closes (warnings don't).
      if (reward.holding && kind !== 'warn') {
        reward.whenClear(() => toast(text, kind, merge));
        return;
      }
      toast(text, kind, merge);
      // A reward's own sting already covers the "big" chime.
      if (!(reward.busy && kind === 'big')) sound.toast(kind);
    };
  }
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
      linesView.sync(save, layout);
      persist();
    },
    toast: (t, k) => hud.toast(t, k),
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
    toast: (t, k) => hud.toast(t, k),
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
    toast: (t, k) => hud.toast(t, k),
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
    toast: (t, k) => hud.toast(t, k),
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
      hud.toast(`KS-1 answers the dock's call and settles into ${pieceCode(layout, d)}.`, 'big');
      persist();
    },
  });
  // Milestone 7: the Lab and Workshop panel.
  const station = new StationMode({
    save,
    layout,
    toast: (t, k) => hud.toast(t, k),
    refreshInventory: () => hud.refreshInventory(),
    persist: () => persist(),
    refund,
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
    if (!onEuropa) bubbles.puff(diver.x, diver.y - 12, 0, -45, 10);

    if (song.id === 'stillness') {
      let calmed = 0;
      if (!onEuropa) {
        for (const l of lurkers.list) {
          const h = l.head();
          if (Math.hypot(h.x - diver.x, h.y - diver.y) < 950 && l.scare()) calmed++;
        }
        for (const h of hunters.list) {
          if (Math.hypot(h.x - diver.x, h.y - diver.y) < 1050 && h.scare()) calmed++;
        }
      }
      save.oxygen = Math.min(maxOxygen(save), save.oxygen + 12);
      hud.toast(
        calmed > 0
          ? `Song of Stillness: Choir light ripples out — ${calmed} hunter${calmed === 1 ? '' : 's'} turn back into the dark, and your breathing steadies (+12 s air).`
          : 'Song of Stillness: warm Choir light steadies your breathing (+12 s air) and quiets the surrounding water.',
        'big',
      );
      return;
    }

    if (song.id === 'echoes') {
      if (onEuropa) {
        const at = rayOf(save).riding ? rayOf(save) : diver;
        let best: { x: number; y: number; d: number } | null = null;
        for (const g of GLYPHS) {
          if (europaOf(save).scans.includes(`glyph_${g.id}`)) continue;
          const d = Math.hypot(g.x - at.x, g.y - at.y);
          if (!best || d < best.d) best = { x: g.x, y: g.y, d };
        }
        if (best) {
          const dir = best.x > at.x + 80 ? 'east' : best.x < at.x - 80 ? 'west' : best.y < at.y ? 'above' : 'deeper';
          hud.toast(`Song of Echoes: an unread Choir glyph sings back ${Math.max(1, Math.round(best.d / 75))} m ${dir}.`, 'big');
        } else {
          hud.toast('Song of Echoes: every Choir glyph in Europa’s ice already answers in harmony.', 'big');
        }
        return;
      }
      if (!save.hiddenOpen && Math.hypot(diver.x - HIDDEN.x, diver.y - HIDDEN.y) < 750) {
        save.hiddenOpen = true;
        hidden.open = true;
        scenery.setHidden(true);
        drone.cheer();
        grant(major('gear', 'Passage revealed', 'A hollow in the rock', 'The Choir echo parts the silt.', 'choir'));
        hud.toast('Song of Echoes: the silt Curtain shivers and parts — a hidden hollow opens in the rock face!', 'big');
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
        hud.toast(`Song of Echoes: ${nearest.label} chimes back ~${Math.max(1, Math.round(nearest.d / WU_PER_METRE))} m ${where}.`, 'big');
      } else {
        hud.toast('Song of Echoes: the whole reef answers clear — every whorl, tank, and lost log has been found.', 'big');
      }
      return;
    }

    if (song.id === 'kinship') {
      choirSlipstreamUntil = save.playSeconds + 20;
      if (onEuropa && rayTrusts(save) && !rayOf(save).riding) {
        rayRt.calling = true;
        hud.toast('Song of Kinship: Choir light braids a 20 s slipstream (+22% swim speed), and your floe ray turns to glide to you!', 'big');
      } else {
        hud.toast('Song of Kinship: Choir light braids a 20 s slipstream around your fins (+22% swim speed)!', 'big');
      }
      return;
    }

    if (song.id === 'passage') {
      if (onEuropa) {
        const r = rayOf(save);
        if (r.riding) dismountRay();
        const to = habSpawn();
        diver.x = to.x;
        diver.y = to.y;
        diver.vx = diver.vy = 0;
        if (rayTrusts(save)) {
          r.x = to.x - 150;
          r.y = to.y + 55;
        }
        save.oxygen = maxOxygen(save);
        camCX = diver.x;
        camCY = diver.y;
        shake = Math.min(1, shake + 0.3);
        persist();
        hud.toast('Song of Passage: Choir light folds around you and opens beneath the Petrel’s hab.', 'big');
      } else {
        diver.x = SANCTUM.homeGate.x + 160;
        diver.y = SANCTUM.homeGate.y - 120;
        diver.vx = diver.vy = 0;
        diver.surfaced = false;
        camCX = diver.x;
        camCY = diver.y;
        shake = Math.min(1, shake + 0.3);
        persist();
        hud.toast('Song of Passage: Choir light folds around you and opens on the Kestrel shelf.', 'big');
      }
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
    !station.active && !garden.active && !hatchPanel.active && !contact.active && !hud.reading && !zoneMap.open && !rates.open && !resonatorBar.open &&
    !europaPanel.open && !coldTankView.active && !menus.paused && settingsPanel.hidden && logPanel.hidden && !padNav.active;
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
      toast: "The Kestrel nursery log: the first crew raised their young right in the tank. The wild only spares two of each kind, so tap a grown one, choose Find a mate, and their eggs will hatch where they're laid.",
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
    const giftLine = !gift ? '' : gift.already ? ` A spare ${cutting} is saved for later.` : ` A free ${cutting} is waiting in the Flora tool.`;
    if (gift) {
      grant(notable('creature', 'Habitat gift', `Free ${cutting}`, gift.already ? 'Saved for a later planting.' : `For your ${sp.name.toLowerCase()}: plant it in Flora.`, 'life'));
    }
    if (first && j.stage !== 'egg') {
      save.tips.push('first-meal-pending');
      if (!sanctuary.active) hud.toast(`Welcome home! Your ${sp.name.toLowerCase()} is the first resident of Kestrel. Try a free hand-feed.${giftLine}`, 'big');
    } else hud.toast(`${j.stage === 'egg' ? `The ${sp.eggName} is` : `The ${sp.name.toLowerCase()} is`} in tank ${tankNumber(layout, tankId)}. ${livingBases ? 'Use the Habitat Console for care.' : 'Tap Tend to look after it.'}${giftLine}`, 'big');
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
    if (moved) hud.toast(`Stored ${moved} item${moved === 1 ? '' : 's'} in the base${MATERIALS_LIST.some((k) => save.bag[k]) ? ' (storage is full)' : ''}`, 'big');
    else hud.toast('Storage is full: build another storage pod', 'warn');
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
      while (save.bag[k] > 0 && bagWeight(save.bag) > lim.max + 1e-6) {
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
    if (!quiet) hud.toast(`Climbed out of KS-1${moved ? ` · ${moved} item${moved > 1 ? 's' : ''} left in the cargo bay` : ''}`, moved ? 'big' : 'item');
  }

  /** Climb into the sub. The cargo bay's hold joins what the diver carries. */
  function boardSub(quiet: boolean): void {
    const S = save.sub;
    if (!S || S.aboard || S.stage !== 'built') return;
    if (S.hull <= 0) {
      if (!quiet) hud.toast('The hull is breached. Repair it at the Moon pool dock (tap Dock) before taking it out.', 'warn');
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
        ? `Hull breached! You bail out, and the crew winches KS-1 home to ${pieceCode(layout, home)}. Repair it there with hull plating.`
        : 'Hull breached! You bail out. KS-1 sits where it is until a Moon pool dock can repair it.',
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
      dart: hasGear(save, 'dart'),
      rivet: hasGear(save, 'rivet'),
      rivet2: hasGear(save, 'rivet2'),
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
      hud.toast(`Release ${what}? It will not come back to your tanks. ${again} to let it go.`, 'warn');
      return;
    }
    releaseArm = null;
    // A wild catch goes back to its spot in the world; the jar logic (and the wild limit) is in creatures.ts.
    if (!j.keep) wildlife.release(j.species, j.stage, save);
    releaseJar(save);
    sound.release();
    hud.toast(j.keep && j.stage !== 'egg' ? setFree(j.keep) : `Released ${what}. ${j.stage === 'egg' ? 'The clutch drifts down to settle' : 'It swims off'} towards ${sp.home}.`);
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
  let loadState = 0;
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
      const d = Math.hypot(r.x - fromX, r.y - fromY);
      if (!best || d < best.d) {
        best = { x: r.x + 40, y: r.y - 60, dome: false, sub: false, d };
        relay = true;
      }
    }
    return best ? { ...best, relay } : { ...SPAWN, dome: false, sub: false, relay: false };
  }
  let insideDome: number | null = null;
  // ---- Milestone 10: crush depth (Colin's numbers: Kestrel suit 30 m, PS-1 60 m, PS-2 110 m; KS-1 45 m, plated 120 m) ----
  const acclimated = () => (save.acclimatedUntil ?? 0) > save.playSeconds;
  const consumeSuitShield = (): boolean => {
    if ((save.suitShield ?? 0) <= 0) return false;
    save.suitShield = (save.suitShield ?? 1) - 1;
    sound.clamps(false);
    hud.toast(save.suitShield > 0 ? `Pressurized seal absorbed the hit (${save.suitShield} charge left)` : 'Pressurized seal absorbed the hit (seal spent)', 'big');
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
  /** The goal line on screen: Collect serves it first when targets overlap. */
  let goalCue: FirstDiveCue | null = null;
  /** The story goal last shown, and until when its whole line stays up before it shrinks to a name and a distance. */
  let storyTitle = '';
  let storyFullUntil = 0;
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

  // ---- The dive itself, the same on Earth and Europa: each world's frame says only what its own water is doing ----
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
    const eu = onEuropa ? europaBag(save) : null;
    if (Object.values(save.bag).reduce((a, b) => a + b, 0) + (eu ? Object.values(eu).reduce((a, b) => a + b, 0) : 0) <= 0) return;
    const world: { dropped?: DroppedBag | null } = eu ? europaOf(save) : save;
    const empty = <K extends string>(bag: Record<K, number>, into: Partial<Record<K, number>>) => {
      for (const k of Object.keys(bag) as K[]) {
        if (bag[k] > 0) into[k] = (into[k] ?? 0) + bag[k];
        bag[k] = 0;
      }
      return into;
    };
    const items = empty(save.bag, { ...world.dropped?.items });
    world.dropped = { ...bagRestingPlace(diver.x, diver.y), items, ...(eu ? { eu: empty(eu, { ...world.dropped?.eu }) } : {}) };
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
      const left = (onEuropa ? europaOf(save) : save).dropped ? ' Your sample bag is on the seabed where you fell; its amber light is blinking.' : '';
      blackoutMsg = `${why}. The crew pulled you back to ${where}.${left}${note}`;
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
    const take = <K extends string>(into: Record<K, number>, from: Partial<Record<K, number>>) => {
      for (const k of Object.keys(from) as K[]) {
        into[k] += from[k] ?? 0;
        n += from[k] ?? 0;
      }
    };
    take(save.bag, ev.items);
    if (onEuropa) take(europaBag(save), ev.eu);
    hud.refreshInventory();
    sound.find('bag');
    hud.toast(
      ev.left > 0
        ? `Bag full: ${n ? `${n} item${n === 1 ? '' : 's'} recovered, ` : ''}some cargo left at the marker. Free some room and come back.`
        : `Sample bag recovered (${n} item${n === 1 ? '' : 's'})`,
      'big',
    );
  }
  const markBag = (p: { x: number; y: number } | null) =>
    p ? hud.setBagMarker((p.x - camX) * zoom, (p.y - camY) * zoom, Math.hypot(p.x - diver.x, p.y - diver.y) / WU_PER_METRE) : hud.setBagMarker(null, 0, 0);
  /** The dive bag getting heavy, then full. */
  function bagWeightNote(): void {
    const lim = bagLimits(save);
    const kg = carriedKg(save);
    const ls = kg >= lim.max - 0.01 ? 2 : kg > lim.rated + 0.01 ? 1 : 0;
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
    speed: acclimated() ? SWIM.acclimated : 1, busy: s.dart, hold: !!peek,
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
    const drive = swimDrive(swimContext(s, inControl));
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
    const w = diver.walkFrame(dt, inControl ? moveX : 0, inControl && s.boost, inControl && s.lamp, race);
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
  /** The Boots action: clamp on, or let go. */
  function toggleBoots(): void {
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
  /** And for something he rides (KS-1, the floe ray): further ahead, but never off a narrow screen. */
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
      if (onEuropa) attachToEuropa();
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
      intro.active || build.active || care.active || sanctuary.active || dockUI.active || station.active || garden.active || hatchPanel.active || contact.active || zoneMap.open || hud.reading || rates.open || fieldKit.open || exchangePanel.open || petrelPanel.open || europaPanel.open || coldTankView.active || resonatorBar.open || !settingsPanel.hidden || !logPanel.hidden,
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
    if (onEuropa) return EUROPA_MATS.reduce((n, k) => n + (save.europa?.cargo?.[k] ?? 0), 0);
    return MATERIALS_LIST.reduce((n, k) => n + (save.droneCargo?.[k] ?? 0), 0);
  }
  /** A point just above the powered storage pod nearest a spot, or null if there is none. */
  function haulPod(x: number, y: number): { x: number; y: number } | null {
    if (onEuropa) return habSpawn();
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
    if (!save.kit.carrier && !onEuropa) return;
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
    const bagged = onEuropa ? EUROPA_MATS.reduce((t, k) => t + europaBag(save)[k], 0) : MATERIALS_LIST.reduce((t, k) => t + save.bag[k], 0);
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
    if (onEuropa) loadCargo(save);
    else {
      const cargo = (save.droneCargo ??= {});
      for (const k of MATERIALS_LIST) {
        if (!save.bag[k]) continue;
        cargo[k] = (cargo[k] ?? 0) + save.bag[k];
        save.bag[k] = 0;
      }
    }
    const n = cargoCount();
    if (build.active) build.close();
    hud.refreshInventory();
    sound.find('bag');
    hud.toast(`KD-1 takes ${n} item${n === 1 ? '' : 's'} to ${onEuropa ? 'the hab' : 'base storage'}: back in about ${Math.ceil(eta)} s. No building until it's home.`, 'big');
    if (!save.tips.includes('haul')) {
      save.tips.push('haul');
      setTimeout(() => hud.toast('KD-1 flies the long way round, through open water: the further from the base you are, the longer the trip.', 'big'), 3200);
    }
    persist();
  }
  /** KD-1 is over the storage pod: unload what fits. */
  function haulDrop(): void {
    if (onEuropa) {
      const n = dropCargo(save);
      if (n) hud.toast(`KD-1 stored ${n} item${n === 1 ? '' : 's'} in the hab. Heading back.`, 'item');
      refreshEuropaHud();
      persist();
      return;
    }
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
    if (moved) hud.toast(`KD-1 stored ${moved} item${moved === 1 ? '' : 's'} in the base${left ? `; storage is full, so it keeps ${left}` : ''}. Heading back.`, 'item');
    else if (left) hud.toast(`Base storage is full: KD-1 keeps ${left} item${left === 1 ? '' : 's'} in its cradle. Build another storage pod.`, 'warn');
    hud.refreshInventory();
    persist();
  }
  function haulHome(): void {
    const left = cargoCount();
    hud.toast(left ? `KD-1 is back, still holding ${left} item${left === 1 ? '' : 's'} (storage was full). You can build again.` : 'KD-1 is back. You can build again.', 'big');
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
      if (got.length === 1) hud.toast(`Kestrel has worked out the ${names[0]}. ${where(got[0])}`, 'big');
      else hud.toast(`${got.length} blueprints learned: ${names.join(', ')}. New build cards are in build mode; gear plans go to a Workshop.`, 'big');
    }
    if (got.some((id) => !PIECE_BLUEPRINTS[id] && !OTHER_BLUEPRINTS[id]) && !layout.pieces.some((p) => p.kind === 'workshop'))
      setTimeout(() => hud.toast('A Workshop builds gear. First it needs hull plating: Storage pod, conveyor, then a Plate press.', 'big'), 2600);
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
            grant(major('module', 'New vessel', 'Submersible', 'Board her and take the reef further.', 'kestrel', 'KS-1'));
            hud.toast(
              `KS-1 sails! Swim up to her and tap Board${input.state.lastDevice === 'touch' ? '' : ' (V)'}. She carries her own air and is safe to ${CRUSH.sub} m. Fit modules from the Dock panel.`,
              'big',
            );
          } else {
            grant(major('module', `KS-1 · stage ${n} of ${KS1_STAGES.length}`, stage.name, stage.reward, 'kestrel', 'KS-1'));
            hud.toast(
              stage.id === 'hull'
                ? "KS-1's hull is whole. Next, her windows: set a press to lens glass, from quartz and brass."
                : `KS-1's deep shell is on. She is safe to ${CRUSH.plated} m now.`,
              'big',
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
        grant(major('drone', 'New companion', 'Build drone', 'It follows you and welds whatever you build.', 'kestrel', 'KD-1'));
        hud.toast('Build drone KD-1 repaired! It follows you now, and welds whatever you build at the Kestrel site.', 'big');
        persist();
      } else if (ev.type === 'finished') {
        layout.set(layout.pieces);
        baseView.sync(layout);
        const p = ev.piece;
        const pr = pieceRect(p);
        sound.weldDone(pr.x + pr.w / 2, pr.y + pr.h / 2);
        const powered = layout.powered.has(p.id);
        const net = layout.netFor(p.id);
        if (layout.pieces.filter((q) => q.kind === p.kind && isDone(q)).length === 1)
          grant(notable('piece', 'New base piece', PIECES[p.kind].name, POWER_MAKE[p.kind] || powered ? '' : 'Join it to power to bring it to life.'));
        if (net && net.rate < 1 && !save.tips.includes('powershort')) {
          save.tips.push('powershort');
          hud.toast(`The base now draws ${net.draw} W but makes ${net.make} W: machines run at ${Math.round(net.rate * 100)}% speed. Add a power source (the build title shows the meter).`, 'warn');
        }
        hud.toast(
          `Finished: ${PIECES[p.kind].name}${!POWER_MAKE[p.kind] && !powered ? ' (no power yet: join it to a current turbine)' : ''}`,
          'big',
        );
        // Pacing (Nov 27, 2026): breeding takes a while (a lay every 18 minutes, then hatching and growing), and the
        // Signal array later wants patterns bred at the base, so say so as soon as the Creature room is up.
        if (p.kind === 'hatch' && !save.tips.includes('breedearly')) {
          save.tips.push('breedearly');
          setTimeout(
            () =>
              hud.toast(
                'Tap a happy adult in the tank and choose Find a mate. Different glow patterns shorten the wait from 18 to 12 minutes.',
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
        hud.toast(`Goal reached: ${g.name}. ${g.line}`, 'big', { group: 'goal', item: g.name, summary: (it) => `Goals reached: ${it.join(', ')}` });
      // Gear a trusted creature has taught Kestrel. An older save can earn several at once: those share one card.
      const taught = earnTrustGear(save);
      if (taught.length) {
        if (taught.length === 1 && taught[0].recipe) grant(researchReward(GEAR[taught[0].gear].name, 'Ready to build in a Workshop.', 'Taught by a friend'));
        else if (taught.length === 1) grant(gearReward(taught[0].gear));
        else grant(major('creature', 'Taught by friends', `${taught.length} new lessons`, taught.map((t) => GEAR[t.gear].name).join(' · '), 'life'));
        for (const t of taught) hud.toast(t.text, 'big');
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
      if (ev.id === 'tankkit' || ev.id === 'displaykit') grant({ ...notable('tank', 'Kit built', g.name, 'Fit it at a Habitat console.', 'life'), code: g.code });
      else grant(gearReward(ev.id));
      hud.toast(
        ev.id === 'tankkit' || ev.id === 'displaykit'
          ? `${g.name} ${g.code} built! Stand at a tank's Habitat console and choose Upgrade to fit it.`
          : ev.id === 'light'
          ? `${g.name} ${g.code} built and clipped to your suit! It replaces the shoulder lamp: much brighter and wider. The dark cave in the east cliff is open to you now.`
          : ev.id === 'psuit'
            ? `${g.name} ${g.code} built! You wear it from now on: rated to 60 m instead of 30. The trench's upper ledges are in reach.`
            : ev.id === 'psuit2'
              ? `${g.name} ${g.code} built! Rated to 110 m: the trench floor, and the drowned station, are in reach.`
              : ev.id === 'resonator'
                ? `${g.name} ${g.code} built! Its hoop rides on your pack and its bracer on your arm, humming in colours nothing on the reef makes. The fourth fragment said: down and east, past the trench floor. Look for a door at the floor's far end.`
                : ev.id === 'rivet'
                  ? `${g.name} ${g.code} built and strapped to your forearm, its guard plate folded along the barrel. It only works on foot. The welded engine room door in the Corvina's hold can be forced now.`
                  : ev.id === 'rivet2'
                    ? `${g.name} ${g.code} built and strapped to your forearm! Hold Shoot to fire automatic bursts of heavier, faster rivets — built for the deeper decks of the Fulmar.`
                    : `${g.name} ${g.code} built!`,
        'big',
        { group: 'built', item: `${g.name} ${g.code}`, summary: (it) => `${it.length} pieces of gear built: ${it.join(', ')}. Check the Field kit for what each one opens.` },
      );
      persist();
    }

    // ---- Milestone 10: the Signal array decodes pattern spools ----
    for (const ev of tickSignals(save, layout, dt)) {
      if (ev.type === 'stuck') {
        // Said once for each spool: nothing else shows that the array has stopped, or why.
        if (save.tips.includes(`stuck:${ev.id}`)) continue;
        save.tips.push(`stuck:${ev.id}`);
        hud.toast(`The Signal array can't read the next spool yet: it needs ${ev.need} different glow patterns among grown creatures, and you have ${ev.have}. Raise another kind.`, 'big');
        persist();
        continue;
      }
      drone.cheer();
      const n = FRAGMENTS.findIndex((f) => f.id === ev.id) + 1;
      const learned = SONGS.find((sg) => sg.fragment === ev.id);
      grant(major('fragment', 'Signal decoded', `Fragment ${n} of ${FRAGMENTS.length}`, learned ? `Learned ${learned.name} for the Alien resonator.` : 'The Choir’s song comes a little clearer.', 'choir'));
      hud.toast(
        learned
          ? `The Signal array decoded fragment ${n} — and revealed the ${learned.name} for the Alien resonator!`
          : `The Signal array decoded fragment ${n}! Read it at the array's console, or in the scanner log.`,
        'big',
      );
      persist();
    }

    // KS-1's shell, tuned to all four patterns, sings: the resonator comes with it (Dec 22, 2026), with no separate build.
    if (ringReady(save)) {
      save.gear.push('resonator');
      grant(gearReward('resonator'));
      hud.toast("KD-1 tunes KS-1's deep shell to the four patterns, and the whole hull rings. A hoop of the same metal rides on Kestrel's pack. The fourth fragment said: down and east, past the trench floor.", 'big');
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
      hud.toast(
        whole
          ? 'The Petrel is whole. Swim up and look at her on the platform: she waits for her launch.'
          : `${ev.delivery.name} fitted to the Petrel! ${ev.delivery.reward}`,
        'big',
      );
      persist();
    }
    // Live Petrel build-progress HUD bar (shown while swimming and walking in the base).
    {
      const hasAnyWorks = layout.pieces.some((p) => p.kind === 'works');
      // Before the Petrel, the same bar follows KS-1's build, at home only: out on a dive it would be noise.
      const ks1 = !onEuropa && !save.sanctum?.contact && save.sub && (inside === 'base' || atKestrel(at.x, at.y)) ? ks1Status(save, layout.powered.has(save.sub.dock)) : null;
      const showPetrelHud = !onEuropa && !!save.sanctum?.contact && hasAnyWorks && !(save.europa?.visited && petrelDone(save) >= PETREL_DELIVERIES.length);
      if (ks1?.stage && ks1.state !== 'locked') {
        const parts = save.sub!.works?.parts ?? 0;
        const stalled = ks1.state !== 'weld';
        hud.setPetrel({
          done: ks1Done(save),
          total: KS1_STAGES.length,
          stageFrac: (parts + (save.sub!.works?.paid ? (save.sub!.progress ?? 0) : 0)) / ks1.stage.parts,
          title: `KS-1 · Stage ${ks1Done(save) + 1}/${KS1_STAGES.length}`,
          count: `${parts}/${ks1.stage.parts} ${ks1.stage.part}`,
          note: ks1.state === 'short' ? `Needs ${lackText(ks1.lack)}` : stalled ? ks1.why : ks1.stage.name,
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
            note: `Ready to launch on the surface platform. ${fuelNote(save)}`,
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
            const how = recipe.filter(([k, n]) => worksValue(save, k) < n).map(([k]) => partHow(k)).find(Boolean);
            const bagHelps = recipe.every(([k, n]) => worksValue(save, k) + (save.bag[k] ?? 0) >= n);
            note = !missing.length ? st.why : `⚠ Stalled: need ${missing.join(', ')} — ${bagHelps ? 'deliver at Works' : how ? 'press more' : 'dive for more'}`;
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
          hud.toast('The salvage crane broke down a piece: +4 scrap, +2 brass, +1 hull plating', 'big');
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
      for (const c of fresh) hud.toast(`New in your book: ${kindName(c.species, c.traits?.colour, c.traits?.pattern, c.traits?.radiant)}.`);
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
      );
    }
    for (const ev of careEvents) {
      const name = SPECIES[ev.c.species].name;
      // Phase 13: kept creatures are named (hatching eggs are still a clutch).
      const who = ev.c.stage === 'egg' ? `The ${name.toLowerCase()}` : `${creatureName(ev.c)} the ${name.toLowerCase()}`;
      const where = ev.c.tank < 0 ? "the Creature room" : `tank ${tankNumber(layout, ev.c.tank)}`;
      // Milestone 9: breeding (Colin, Nov 23, 2026: only celebrate the first egg laid;
      // later eggs lay quietly so the hatching moment carries the excitement).
      if (ev.type === 'egg-held') {
        hud.toast(`A ${name.toLowerCase()} pair has an egg ready, but ${where} is full. Rest a creature in the reserve and they will lay it.`, 'big');
        continue;
      }
      if (ev.type === 'laid') {
        if (!save.tips.includes('laid')) {
          const tp = layout.pieces.find((q) => q.id === ev.parents[0].tank);
          save.tips.push('laid');
          grant(notable('egg', 'New egg', `A ${name.toLowerCase()} egg`, traitText(ev.c.species, ev.c.traits!), 'life'));
          hud.toast(`A ${name.toLowerCase()} pair in ${tp ? pieceCode(layout, tp) : 'a tank'} laid an egg in the tank (${traitText(ev.c.species, ev.c.traits!)}).`, 'big');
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
          hud.toast(`A ${name.toLowerCase()} hatched in the Creature room (${traitText(ev.c.species, ev.c.traits!)}). No tank suits it yet: choose one at the Creature room console.`);
          if (!save.tips.includes('younghunger')) {
            save.tips.push('younghunger');
            setTimeout(() => hud.toast('Young in the Creature room get hungry while they wait: run a feed pipe from an auto feeder into it, or feed them by hand at its console.', 'big'), 5000);
          }
        } else if (shown) {
          hud.toast(`A ${name.toLowerCase()} hatched (${traitText(ev.c.species, ev.c.traits!)}) and swam to ${homeText} by itself.`);
        }
        baseHooks?.syncTanks();
        persist();
        continue;
      }
      if (ev.type === 'hatched') {
        const shown = hatchMoment(ev.c, `in ${where}`);
        if (shown) hud.toast(`The ${name.toLowerCase()} egg hatched in ${where}! The young one needs feeding.`);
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
                "What creatures make now waits in their tank's output tray (4 items). Stop by the tank and tap Collect to take it, or run a conveyor from the tank to a storage pod or a machine.",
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
    const europaGrade = onEuropa && !interior.active ? (() => {
      const sm = (v: number) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };
      const deep = sm((camCX - ABYSS.x0) / 360) * (1 - sm((camCX - (ABYSS.x1 - 240)) / 360)) * sm((camCY - ABYSS.blackTop) / 700);
      const cave = sm((camCX - 13700) / 500) * (1 - sm((camCX - 17500) / 500));
      const plume = sm((camCX - 17500) / 500);
      const ice = Math.max(0, 1 - Math.min(1, deep + cave + plume));
      const norm = Math.max(0.001, ice + deep + cave + plume);
      const wi = ice / norm, wd = deep / norm, wc = cave / norm, wp = plume / norm;
      return {
        tint: [
          0.91 * wi + 0.98 * wd + 0.98 * wc + 1.08 * wp,
          1.01 * wi + 0.96 * wd + 0.96 * wc + 1.00 * wp,
          1.11 * wi + 1.08 * wd + 1.12 * wc + 0.94 * wp,
        ] as [number, number, number],
        exposure: 1.04 * wi + 1.02 * wd + 1.07 * wc + 1.05 * wp,
        sat: 1.12 * wi + 1.06 * wd + 1.18 * wc + 1.14 * wp,
        contrast: 1.07 * wi + 1.11 * wd + 1.06 * wc + 1.08 * wp,
        lift: [
          0.002 * wi + 0.010 * wd + 0.012 * wc + 0.014 * wp,
          0.012 * wi + 0.006 * wd + 0.008 * wc + 0.008 * wp,
          0.026 * wi + 0.018 * wd + 0.028 * wc + 0.006 * wp,
        ] as [number, number, number],
      };
    })() : undefined;
    post.update({
      time,
      cssW,
      cssH,
      zone: interior.active || onEuropa ? null : zoneNow,
      europaGrade,
      fade: interior.active || onEuropa ? 0 : fadeAt(camCX, seaFade),
      alive: interior.active || onEuropa ? 0 : fadeAt(camCX, (id) => seaLook[id] / STEPS),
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
        if (onEuropa && !interior.active) {
          // Faint rays from the open water over the floe field: starlight and Jupiter, so no day or night.
          const rays = fx.rays ? preset.godRays * 0.6 * europaAreas(camCX, camCY).floes * Math.exp(-Math.max(0, camCY) / 650) : 0;
          return { rays, raySteps: preset.godRaySteps, rayPhase: camCX * 0.0016, raySunX: 0.6, rayTint: [0.6, 0.84, 1] as [number, number, number] };
        }
        const rays = fx.rays && !interior.active && !onEuropa ? preset.godRays * Math.exp(-Math.max(0, camCY) / 650) : 0;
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
    // Update before early returns so old directions never follow Kestrel through a doorway.
    {
      const show = !menus.paused && !introHoldingWorld && !fieldKit.open && !exchangePanel.open && !voyage.active &&
        !onEuropa && (!interior.active || inside === 'base') && !peek &&
        blackout === 0 && !input.suspended && !sanctuary.active && !care.active && !build.active && !hud.reading;
      // P11: once the first resident is cared for, the same line leads on to the dive light.
      // The bag leads the goal for about 20 s after a blackout, or until Kestrel is within 15 m of it.
      const bagLeads = time < bagCueUntil && (!save.dropped || Math.hypot(save.dropped.x - diver.x, save.dropped.y - diver.y) > 15 * 75);
      const story = () => {
        const at = { x: save.sub?.aboard ? sub.x : diver.x, inside: interior.active, baseX: baseOutside().x, petrelX: PETREL_X, sanctum: !interior.active && inSanctum(diver.x, diver.y) };
        const whole = storyCue(save, { ...at, full: true });
        if ((whole?.title ?? '') !== storyTitle) {
          storyTitle = whole?.title ?? '';
          storyFullUntil = time + 20;
        }
        // (A sleepy resident's line comes back whole either way.)
        return time < storyFullUntil ? whole : storyCue(save, { ...at, full: false });
      };
      const cue = !show ? null : save.sub?.aboard ? story() : firstDiveCue(save, diver.x, interior.active, diver.y, livingBases, nearestMaterial, layout, bagLeads)
        ?? (station.active ? null : nextStepCue(save, layout, { x: diver.x, y: diver.y, inside: interior.active, grottoX: (GROTTO.x0 + GROTTO.x1) / 2, caveX: CAVE_GATE_X, room: storageRoom, find: nearestMaterial }) ?? story());
      goalCue = cue;
      const line = cue ? `${cue.dir < 0 ? '◂ ' : ''}${cue.text}${cue.dir > 0 ? ' ▸' : ''}` : '';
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
      cueEl.classList.toggle('low', hasGear(save, 'light'));
      cueEl.dataset.state = cue?.state ?? '';
    }
    // The title screen, pause menu, and claymation intro hold the world still. So does a found recording in Earth's
    // open water: Kestrel can't move while it is up, so his air must not run either (rooms and Europa hold their own).
    const readingOutside = hud.reading && !onEuropa && !interior.active && blackout === 0;
    if (menus.paused || introHoldingWorld || fieldKit.open || exchangePanel.open || voyage.active || readingOutside) {
      // P13k: sorting the bag underwater is not free: air drains at a quarter of the usual rate while the kit is open.
      // (The kit already holds the world still; this changes only the air.)
      if (fieldKit.open && !menus.paused && !introHoldingWorld && !exchangePanel.open && !voyage.active && !interior.active && !save.sub?.aboard && blackout === 0 && !diver.surfaced) {
        const inPocket = onEuropa ? europaAir().fresh : AIR_POCKETS.some((a) => inShape(a.shape, diver.x, diver.y) && diver.y < a.waterY) || save.relays.some((r) => Math.hypot(diver.x - r.x, diver.y - (r.y - 50)) < 140);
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
    if (onEuropa) {
      if (interior.active && inside === 'europa') europaInsideFrame(dt);
      else europaFrame(dt);
      return;
    }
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
        if (sel) {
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
        `Moon pool dock: tap Dock${input.state.lastDevice === 'touch' ? '' : ` (${keyLabel('dock')})`} to build the submersible here, and later to repair and refit it`,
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
    if (S && aboard && S.docked && inControl && Math.hypot(s.moveX, s.moveY) > 0.5 && S.hull > 0) {
      S.docked = false;
      redockArmed = false;
      sub.vy = 120;
      hud.toast('Clamps released');
    }
    // Off the Choir's ring the same way: any push but down lets go.
    if (S?.ring && aboard && inControl && (s.moveY < -0.5 || Math.abs(s.moveX) > 0.5)) {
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
        canBreach: !onEuropa,
        speed: speedFactor(save),
      });
      if (aboard && raceBlocksEast(subBeforeRace) && sub.x > subBeforeRace) {
        sub.x = subBeforeRace;
        sub.vx = Math.min(0, sub.vx);
      }
      if (sub.splash > 0 && !onEuropa) {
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
            unloadClock = 0.3;
            const on = layout.powered.has(d.id);
            hud.toast(
              on ? `Docked in ${pieceCode(layout, d)}: air refilling, cargo going to storage. Tap Dock to repair or refit.` : `Docked in ${pieceCode(layout, d)}, but the dock has no power: no air or unloading.`,
              on ? 'big' : 'warn',
            );
            persist();
          }
        }
        if (near > 190) redockArmed = true;
      }
      // Dents: hard knocks against rock.
      if (aboard && S.stage === 'built' && !S.docked && impact > DENT_SPEED) {
        const dmg = (impact - DENT_SPEED) * DENT_PER_SPEED * knockFactor(save);
        S.hull = Math.max(0, S.hull - dmg);
        sound.dent(dmg);
        shake = Math.min(1, shake + 0.2 + dmg * 4);
        const hx = sub.x + Math.sign(sub.vx || sub.face) * 90;
        subBubbles.puff(hx, sub.y + 10, 0, -40, 6 + Math.round(dmg * 30));
        if (S.hull <= 0) breach();
        else if (time - dentToastAt > 1.4) {
          dentToastAt = time;
          hud.toast(`Hull dented: ${Math.round(S.hull * 100)}%${S.hull < 0.35 ? '. Get it to the Moon pool dock for repairs!' : ''}`, 'warn');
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
        hud.toast(`Riding along. ${first.map((c) => `${creatureName(c)} (${SPECIES[c.species].name.toLowerCase()}): ${RIDER_PERK[c.species]}`).join(' ')}`, 'big');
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
          hud.toast(`KS-1 unloaded ${moved} item${moved > 1 ? 's' : ''} into storage`, 'big');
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
    if (diver.clamped && (!bootsOwned || boarding || swimmingPool || peek || blackout > 0)) diver.setClamped(false);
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
      // Phase 17b: walking the seabed in clamped mag-boots. Jump (the same key as Boost) hops.
      // Sink off the shelf lip before taking the first step on the deep floor.
      const sinking = raceBlocksEast(diver.x) && !diver.onFloor && groundY(diver.x) - diver.y > 100;
      walkStep(dt, s, inControl, sinking ? 0 : s.moveX, raceHere);
    } else if (!aboard) {
      const pocketWater = !pool
        ? (AIR_POCKETS.find((a) => inShape(a.shape, diver.x, diver.y, 14) && diver.y <= a.waterY + 75 && !isSolid(diver.x, a.waterY - 12)) ?? null)
        : null;
      if (diver.surfaced && !pool && !pocketWater && diver.y > 120) {
        diver.surfaced = false;
        diver.cancelSurfaceReaction();
      }
      // Earth's waterline: the moon pool, then an air pocket, else the open surface.
      swimStep(dt, s, inControl, pool?.y ?? pocketWater?.waterY);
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
    const activePocket = !pool && !aboard ? (AIR_POCKETS.find((a) => inShape(a.shape, diver.x, diver.y, 18) && diver.y <= a.waterY + 85) ?? null) : null;
    if (diver.splash > 0) {
      if (pool) poolFx.splash(hx - pool.x, diver.splash * 0.58, time, diver.vx, diver.splashEntering);
      else if (activePocket) {
        bubbles.puff(hx, activePocket.waterY + 4, diver.vx * 0.25, -45, Math.max(4, Math.round(6 + diver.splash * 8)));
      } else if (surfaceMotion && !aboard) {
        const strength = Math.min(1.25, diver.splash * 0.74 + Math.max(Math.abs(incomingVY), Math.abs(diver.vy)) / 580 + Math.abs(diver.vx) / 960);
        surfaceFx.splash(hx, strength, time, diver.vx, diver.splashEntering);
        if (diver.splashEntering) bubbles.puff(hx, 14, diver.vx * 0.28, 95, 11);
      } else surfaceFx.splash(hx, diver.splash, time, diver.vx, diver.splashEntering);
    }
    if (diver.exhale && hy < 0) surfaceFx.breath(hx + (hx > diver.x ? 10 : -10), hy - 4, hx > diver.x ? 1 : -1);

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
        'big',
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
          ? `Bitten! Suit integrity ${Math.round(save.suit * 100)}%. It seals itself slowly; a dome, the sub, a relay or the surface repair it fully.`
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
      if (ev.type === 'bite') {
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
            hud.toast(`${who}! Hull ${Math.round(S.hull * 100)}%. Cut floodlights and ease off Boost to run silent!`, 'warn');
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
            hud.toast('Something huge locked onto KS-1\'s floodlights and thrusters! Switch off Floodlights and ease off Boost to slip past in silent running — or pulse Sonar.', 'warn');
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
            ? 'A pale shape is pacing KS-1 in the dark. Switch off Floodlights and coast quietly to lose it.'
            : 'Something pale is following you, just at the edge of your light.',
          'warn',
        );
      }
    }
    if (!aboard && diver.x > TRENCH.x0 + 200 && blackout === 0 && !save.tips.includes('trench')) {
      save.tips.push('trench');
      hud.toast('The trench. The shelf breaks off into the dark, ledge after ledge. Watch your depth: past your suit\'s crush depth the pressure crumples it.', 'big');
    }
    if (!aboard && Math.abs(diver.x - 29900) < 600 && diver.y > 3700 && blackout === 0 && !save.tips.includes('ventfield')) {
      save.tips.push('ventfield');
      hud.toast('The vent field: chimneys breathing scalding water. Keep out of the shimmering plumes. Little iron-shelled snails graze the crust.', 'big');
    }
    if (!aboard && diver.x > WRECK_SHELF.x0 && blackout === 0 && !save.tips.includes('wshelf')) {
      save.tips.push('wshelf');
      hud.toast('The wreck shelf. Twilight, cold, and old wrecks half sunk in silt. Something lives under the wreckage: watch for glowing lures.', 'big');
    }
    scenery.setHatches(save.hatches);
    const inKC = !aboard && inKelpCaves(diver.x, diver.y);
    if (inKC && blackout === 0 && !save.tips.includes('kcaves')) {
      save.tips.push('kcaves');
      hud.toast('The kelp caves. Cold water breathes out of the dark, and an earlier survey team left their gear in here. Air pockets in the roofs let you breathe.', 'big');
    }
    if (inBlack && blackout === 0 && !save.tips.includes('blackwater')) {
      save.tips.push('blackwater');
      hud.toast('Black water: silt so fine your light dies in it. Old lamp brackets cross the chamber. Set lumen moss from your bag on them (hold Collect) to light the way.', 'big');
    }
    const inCave = inCaveTunnel(diver.x, diver.y) && diver.x > CAVE.x0 + 120 && diver.x < CAVE_GATE_X + 40;
    // P11: the dive light's first use ends the next-step line.
    if (inCave && lit && !aboard && !save.tips.includes('darkcave')) save.tips.push('darkcave');
    // First time through to the kelp forest.
    if (!aboard && diver.x > FOREST.x0 - 150 && blackout === 0 && !save.tips.includes('forest')) {
      save.tips.push('forest');
      hud.toast('The kelp forest! Giant kelp from the floor to the surface, dim green light, and things watching your lamp. Swim close to kelp to log it.', 'big');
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
              ? 'Predator tracking KS-1 · switch off Floodlights and ease off Thrusters to run silent'
            : !aboard && canLaunch(save) && diver.surfaced && Math.abs(diver.x - PETREL_X) < 220
              ? 'Dive a little to climb aboard the Petrel'
            : '',
    );

    // ---- Oxygen ----
    const atSurface = aboard ? sub.surfaced : diver.surfaced;
    // Aboard the sub with air in its reserve: the diver breathes the sub's air.
    const subAir = aboard && !!S && S.air > 0;
    const maxO2 = maxOxygen(save);
    save.playSeconds += dt;
    // Inside a dome habitat with power: station air, like breathing at the surface.
    // The dome is closed now (the walkable base): its air is inside, through the airlock.
    const dome = null as Placed | null;
    const domeAir = false;
    // Milestone 7 part 2: trapped air in the kelp caves' roofs, and planted air relays.
    const pocketAir = blackout === 0 && !aboard && ((!!activePocket && diver.surfaced) || AIR_POCKETS.some((a) => inShape(a.shape, hx, hy) && hy < a.waterY));
    const relayAir = blackout === 0 && !aboard && save.relays.some((r) => Math.hypot(diver.x - r.x, diver.y - (r.y - 50)) < 140);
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
        hud.toast('Dome habitat: breathing station air · progress saved', 'big');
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
        refill: domeAir || subAir || freshAir || aboard || diver.surfaceTime > 0.4,
        work: diver.boosting ? 1.8 : pickups.working || drone.repairProgress > 0 ? 1.3 : 1,
        turn: aboard ? null : 'Start heading up.',
        low: () => {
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
        where: home.sub ? 'the sub, KS-1' : home.dome ? 'the dome habitat' : home.relay ? 'the nearest air relay' : 'the Kestrel buoy',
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
    linnea.setSpot(linneaPlan(save).spot);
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
          hud.toast(ev.friend.knows ? `${ev.friend.name} remembers you.` : `${ev.friend.name} lives here now.`);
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
        setTimeout(() => hud.toast(`That's the last ${SPECIES[ev.species].name.toLowerCase()} the wild will spare. For more, tap a grown one in the Sanctuary tank and choose Find a mate.`, 'big'), 4500);
      }
      drone.cheer();
      const sp = SPECIES[ev.species];
      const name = ev.stage === 'egg' ? sp.eggName : sp.youngName;
      const hasTank = layout.pieces.some((p) => isTankKind(p.kind));
      grant(notable(ev.stage === 'egg' ? 'egg' : 'jar', 'Specimen caught', name.replace(/^./, (m) => m.toUpperCase()), 'Safe in the specimen jar.', 'life'));
      hud.toast(
        `${name.replace(/^./, (m) => m.toUpperCase())} in the specimen jar! ${
          hasTank ? 'Take it into the base (through the dome airlock) and put it in the Sanctuary tank from inside.' : 'To keep it, rebuild Kestrel: the dome, a turbine and the Sanctuary tank. The goal shows the materials and the nearest one.'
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
              ? `You already keep a founding group of ${SPECIES[wildTarget.species].name.toLowerCase()}s. To raise more, tap a grown one in the Sanctuary tank and choose Find a mate.`
              : 'The specimen jar is full. Put its creature in a tank first.',
        'warn',
      );
    }
    const prevT = pickups.target;
    const bagFull = !!prevT && !bagHasRoom(save, prevT.kind);
    // P10d: say what won't fit and how to make room, once per hold.
    if (!bagWarned.read(s.collect) && bagFull && collectHeld && !atDrone && !focusChimney) {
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
        hud.toast(`+1 ${MATERIALS[ev.kind].name}`);
      } else if (ev.type === 'tank') {
        save.oxygen = maxOxygen(save);
        grant(tankReward(TANK_BONUS));
        hud.toast(`Air tank upgrade! Dive time +${TANK_BONUS} s`, 'big');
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
        hud.toast(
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
      hud.toast('To collect from the sub, fit a grabber arm at the Moon pool dock. Or climb out (Exit) and swim.', 'big');
    }
    // Base actions (unload at a pod, take a tank's tray) when nothing else wants Collect.
    const collectRaw = inControl && s.collect && !diver.surfaced;
    const collectTap = collectRaw && !collectWas;
    collectWas = collectRaw;
    const otherTarget = atDrone || !!pickups.relic || !!wildTarget || (!!pt && !focusChimney && (!aboard || grab));
    // Milestone 7: hold-to-do actions out in the world (the sled recorder, the boom winch).
    let holdAct: { key: string; label: string; seconds: number; done: () => void; door?: boolean } | null = null;
    let infoAct = '';
    // Beyond Earth: under the Petrel's platform, once she is whole, climb aboard and fly to Europa.
    if (!aboard && blackout === 0 && canLaunch(save) && Math.abs(diver.x - PETREL_X) < 220 && diver.y < 480) {
      const first = !save.europa?.visited;
      // Collect only holds under the water (collectHeld), so at the surface a banner says to dive instead of showing a hold that cannot fill.
      if (!diver.surfaced) holdAct = { key: 'launch', label: first ? 'Climb aboard the Petrel and launch' : 'Climb aboard the Petrel and fly to Europa', seconds: 1.4, done: () => startVoyage(first ? 'launch' : 'out') };
    }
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
              hud.toast('Sled spares salvaged: +6 scrap metal, +2 copper nodules.', 'big');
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
            hud.toast('The crew walked through the Race in these. Restore them in a Workshop with 2 plating, 3 copper and 2 resin.', 'big');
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
              hud.toast("The hatch drops into the dark. A ladder leads down into the Corvina: hold Collect to climb in.", 'big');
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
            hud.toast(`Inside the locker: 3 brass fittings and an Echo whorl (${save.whorls.length}), glowing in colours nothing else on the reef does.`, 'big');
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
            hud.toast('The flow vane locks in place. Silt rolls down the face of the shelf as the upper water clears. KS-1 now has a permanent route over the race.', 'big');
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
                hud.toast('The hatch falls open onto a dry cargo locker: 3 hull plating and 2 brass fittings, still crated.', 'big');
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
              hud.toast('The sluice wheel gives way! Rushing water roars up the limestone chimney and carries you to the upper shelf!', 'big');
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
              hud.toast(n >= BRACKETS.length ? 'All four brackets glow: the way through the black water is lit.' : `The moss glows on the bracket (${n} of ${BRACKETS.length} lit).`, 'big');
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
              hud.toast('The cutter torch clears the kelp wall. A rusted strongbox sits in the hollow below.', 'big');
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
              hud.toast('The cutter torch burns through the kelp wall. Something glints in the little chamber beyond.', 'big');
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
              hud.toast("The wheel grinds round and the hatch lifts. The airlock below is still sealed against the sea: the station's insides are dry. Hold Collect to climb in.", 'big');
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
            hud.toast(i === 0 ? 'The lens of light shivers, sings back, and folds itself away into the stone. The great hall lies beyond.' : 'The second lock sings with you and parts. The way down to the deepest pool is open.', 'big');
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
        const gyHere = groundY(Math.max(WORLD_X0, Math.min(WORLD_W, diver.x)));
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
              hud.toast('Air relay planted. Its float rises to the surface and air hisses down the hose: swim to the mooring to breathe. You wake up at the nearest relay after a blackout.', 'big');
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
            hud.toast('The boom gate grinds up out of the water. The sub can now cross the shelf on top of the east cliff, into the kelp forest.', 'big');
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
            sub.vx = sub.vy = 0;
            sound.hatchCue(true);
            hud.toast(
              save.sanctum.door
                ? 'KS-1 settles on the ring. Her keel hatch leads down.'
                : hasGear(save, 'resonator')
                  ? 'KS-1 settles on the ring, and the stone grips her hull. It is listening.'
                  : 'KS-1 settles on the ring, and the stone grips her hull. It is listening for a song she does not know yet.',
              'big',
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
              'KS-1 holds the ring and waits here with her air. Inside, the water holds no weight: no crush depth.',
            );
          },
        };
      else infoAct = 'The ring holds her fast. It is listening for a song: the Signal array has to read all four patterns.';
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
                'big',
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
                hud.toast(`The crane takes the salvage (${save.craneQueue} waiting). It breaks each piece into 4 scrap, 2 brass and 1 hull plating.`, 'big');
              },
            };
          else infoAct = 'The salvage crane has no power';
        }
      }
    }
    if (!holdAct || holdAct.key !== holdKey) holdProgress = 0;
    holdKey = holdAct?.key ?? '';
    if (holdAct && collectHeld && speed < 70 && !(holdAct.door && s.doorLocked)) {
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
        baseAct = { label: linneaSay.hasMore ? 'Listen to Linnea' : wish ? 'Show Linnea your creature' : 'Talk to Linnea', run: talkToLinnea };
      } else if (Math.hypot(supplyBuoy.x - (aboard ? sub.x : diver.x), supplyBuoy.y - (aboard ? sub.y : diver.y)) < 140 + (aboard ? 60 : 0)) {
        baseAct = { label: orderReady(save) ? 'Linnea’s order is ready to hand over' : 'See what Linnea needs', run: () => exchangePanel.show() };
      } else if (carried > 0 && Math.hypot(BUOY_X - (aboard ? sub.x : diver.x), groundY(BUOY_X) - 20 - (aboard ? sub.y : diver.y)) < 115) {
        baseAct = {
          label: `Stash ${carried} item${carried === 1 ? '' : 's'} in intake locker`,
          run: () => unloadAtPod({ powered: true, frame: false }),
        };
      }
    }
    if (baseAct && collectTap) baseAct.run();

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
    const kg = bagWeight(save.bag);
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
        if (deepScared) hud.toast(`The sonar pulse rolls out: ${deepScared === 1 ? 'the hunter' : `${deepScared} hunters`} turn away into the dark.`);
        if (!save.hiddenOpen && Math.hypot(px - HIDDEN.x, py - HIDDEN.y) < 700) {
          save.hiddenOpen = true;
          hidden.open = true;
          drone.cheer();
          grant(notable('sonar', 'Hidden chamber', 'Behind the silt', 'The pulse found a hollow.'));
          hud.toast('The pulse comes back hollow: there is a chamber behind the silt slump at the foot of the shelf edge. The silt slides away.', 'big');
          persist();
        }
      }
    }
    idTimer = Math.max(0, idTimer - dt);

    // ---- After milestone 12: suit attachments and the sub's new modules ----
    gearFrame(dt, aboard, s, inControl);
    if (inControl && s.haul && !padNav.active) sendHaul();
    haulBtn.hidden = !save.kit.carrier;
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
    }
    const prevX = camCX;
    const prevY = camCY;
    const panelView = care.active || dockUI.active || station.active;
    followCamera(dt, [lookX, lookY], {
      rate: build.active ? 10 : 3.2, free: build.active, lift: !panelView,
      sky: care.active ? 0 : skyRoom(aboard ? sub.breaching : diver.breaching), x0: WORLD_X0, x1: WORLD_W, h: WORLD_H,
    });
    if (wake && motion) {
      const source = aboard ? sub : diver;
      const active = blackout === 0 && !peek && !isWaterAir(source.x, source.y) && (aboard ? !S?.docked : !diver.surfaced && !pocketAir);
      motion.setSwimmer(diver.x, diver.y, diver.vx - diver.current.x, diver.vy - diver.current.y,
        active && !aboard && !diver.clamped && !interior.active);
      trackWake(dt, source, aboard ? 83 : null, active, time);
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
      lighting.setHeroClarity(diver.x, diver.y, 76, waterExp && !aboard && !interior.active && !onEuropa);
    }
    if (!onEuropa && !interior.active) {
      biomeGrounds.update(camX, camX + viewW, dt);
      if (!forestGroundDriven) {
        const nearForest = camX + viewW >= FOREST.x0 - 1100 && camX <= FOREST.x1 + 1100;
        if (nearForest !== stelly.active) stelly.setActive(nearForest);
      }
      if (stelly.active) {
        stelly.update(dt, time, diver.x, diver.y, sub.x, sub.y, aboard, camX, camX + viewW, surfaceMotion);
      }
    } else if (onEuropa && stelly.active) {
      stelly.setActive(false);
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
      );
    }
    for (const sc of schools) sc.update(dt, time, diver.x, diver.y, camX, camX + viewW, motion);
    for (const sc of basinSchools) sc.update(dt, time, diver.x, diver.y, camX, camX + viewW, motion);
    if (!onEuropa) {
      updateSea(dt);
      updateHill(dt, viewW);
      for (const sc of comebackList) if (sc.abundance > 0) sc.update(dt, time, diver.x, diver.y, camX, camX + viewW, motion);
      regrowth.update(time, camX, camX + viewW, (id) => seaLook[id]);
    }
    regrowth.view.visible = !onEuropa;
    if (onEuropa) sleeper.view.visible = false;
    if (!onEuropa && !interior.active) {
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
    if (terrain3d && !onEuropa && !interior.active) terrain3d.update(time, camX + viewW / 2, camY + viewH / 2, zoom, cssW, cssH, app.canvas.width / Math.max(1, cssW));
    if (!onEuropa && !interior.active) baseView.render3d(camX + viewW / 2, camY + viewH / 2, zoom, cssW, cssH, app.canvas.width / Math.max(1, cssW));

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
        const hold = sb.modules.includes('cargo') ? `<br>cargo <b>${kg.toFixed(0)}/${lim.max}</b> kg` : '';
        const sd = Math.max(0, sub.y - SURFACE_Y) / WU_PER_METRE;
        const deep = sub.x > TRENCH.x0 - 900 || sd > subLimit() - 8 ? `<br>depth <b>${Math.round(sd)}/${subLimit()} m</b>` : '';
        hud.setSubChip(
          `KS-1${sb.docked ? ' · berthed' : sb.ring ? ' · on the ring' : ''}<br>hull <b>${Math.round(sb.hull * 100)}%</b><br>air <b>${airClock(sb.air)}</b>${hold}${deep}`,
          sb.hull < 0.35 || sb.air < 60 || sd > subLimit() - 3,
        );
      } else hud.setSubChip(sb.stage === 'built' && holdKg(sb) > 0 ? `KS-1 cargo bay<br><b>${holdKg(sb).toFixed(0)} kg</b> waiting` : null);
      const dSub = Math.hypot(sub.x - diver.x, sub.y - diver.y);
      if (sb.stage === 'built' && !aboard && dSub > 700 && blackout === 0) hud.setSubMarker((sub.x - camX) * zoom, (sub.y - camY) * zoom, dSub / WU_PER_METRE);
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

    const lights: Light[] = [...(save.sub ? sub.lights : []), lampLight, ...gearFx.lights, ...drone.lights, ...scenery.lights, ...baseView.lights, ...pickups.lights, ...wildlife.lights, linnea.light, escort.light, ...lurkers.lights, ...hunters.lights, ...fangfishSchools.map((s) => s.light!).filter(Boolean), ...trenchGlow.lights, ...fish.map((f) => f.light)];
    // G2: soft contact shadows where things meet the seabed (the diver's, the sub's, the drone's and the base's feet).
    const contacts: [number, number, number, number][] = [];
    if (fx.contact && preset.contactShadows > 0) {
      const add = (x: number, y: number, r: number, strength: number) => {
        if (Math.abs(x - (camX + viewW / 2)) < viewW / 2 + r * 1.2 && strength > 0.02) contacts.push([x, y, r, strength]);
      };
      const under = (x: number, y: number, r: number, k: number, fall: number, reach: number) => {
        const f = groundY(Math.max(WORLD_X0, Math.min(WORLD_W, x)));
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
        add(cx, groundY(Math.max(WORLD_X0, Math.min(WORLD_W, cx))) + 4, r.w * 0.55, preset.contactStrength * 0.8);
      }
      const mx = camX + viewW / 2;
      contacts.sort((a, b) => Math.abs(a[0] - mx) - Math.abs(b[0] - mx));
      contacts.length = Math.min(contacts.length, preset.contactShadows);
    }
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
    water.update(time + skyOffset, camX, camY, viewW, viewH, app.canvas.width, app.canvas.height);
    sea3d?.update(time + skyOffset, camX, camY, viewW, viewH, app.canvas.width, app.canvas.height);
    shafts3d?.update(time + skyOffset, camX, camY, viewW, viewH, fx.rays && !interior.active && !onEuropa ? 1 : 0);
    skyLife.update(dt, time + skyOffset, camX, camY, viewW, viewH, cssW, cssH);
    backdrop.update(camCX, camCY, zoom, cssW, cssH, time + skyOffset);
    const shallowsCover = shallowsBackdrop ? shallowsBackdrop.update(camCX, camCY, zoom, cssW, cssH, time + skyOffset) : 0;
    zoneBackdrop.view.visible = fx.zones;
    zoneBackdrop.view.alpha = preset.zoneAlpha;
    const zoneCover = fx.zones ? zoneBackdrop.update(camCX, camCY, zoom, cssW, cssH, time, surfaceMotion, time + skyOffset) : 0;
    // Fade the repeating ridge and arch silhouettes out beneath the painted Shallows.
    backdrop.view.alpha = (1 - shallowsCover) * (1 - zoneCover * 0.58);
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
    snow.update(dt, time, (camCX - prevX) * zoom, (camCY - prevY) * zoom, Math.max(0.25, 1 - camCY / 1400), snowLamps, motion, camX, camY, zoom);

    perf.lights = lighting.lightCount;
    perf.pass('lit', () => renderer.render({ container: litCam, target: litRT, clear: true, clearColor: [0, 0, 0, 0] }));
    perf.pass('glow', () => renderer.render({ container: glowCam, target: glowRT, clear: true, clearColor: [0, 0, 0, 0] }));

    input.diverScreen = aboard ? { x: (sub.x - camX) * zoom, y: (sub.y - camY) * zoom } : { x: (diver.x - camX) * zoom, y: (diver.y - camY) * zoom };
    surfaceFx.update(dt, time, camX, camX + viewW, camY, diver.surfaced && !pool && !activePocket ? { x: hx } : null);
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
      else linneaSay.update(dt, (h.x - camX) * zoom, (h.y - camY) * zoom - 22 * zoom, cssW);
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
        ? 'Welded shut. Behind it, something scrapes and whirs. Build the Rivet driver first'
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
  /** A boss round's rule, or its hint, with the controls named for the device in hand. */
  function bossSay(line: typeof roundLine, boss: 'keeper' | 'warden', round: number, torn: boolean): void {
    const device = input.state.lastDevice;
    const name = (action: 'shoot' | 'jump' | 'collect', touch: string) =>
      device === 'touch' ? touch : device === 'gamepad' ? padName(padFor(action)[0] ?? 0) : keyLabel(action);
    hud.toast(line({ boss, round, torn, grapple: hasGear(save, 'tow') }, { shoot: name('shoot', 'Shoot'), jump: name('jump', 'Boost'), collect: name('collect', 'Collect') }), 'big');
  }
  /** Peaceful shooting layer for bases and upper Corvina decks: full rivet FX & sound, no enemies or ladder-blocking brace. */
  function peacefulGunHooks(): CombatLayer {
    const c = new CombatLayer(
      interior,
      { lamps: [], roomStarts: [], spawns: [], door: { x: 0, y: 0 } },
      () => undefined,
      {
        cue: (cue, x) => sound.foe(cue, x - interior.walker.x),
        hurt: () => {},
        lamp: () => {},
        keeperBeaten: () => {},
        round: () => {},
        hint: () => {},
      },
    );
    c.canBrace = false;
    c.armed = hasGear(save, 'rivet');
    c.rapid = hasGear(save, 'rivet2');
    return c;
  }

  function enterCorvina(mode: 'hatch' | 'engine' | 'door' = 'hatch'): void {
    input.lockDoors();
    if (!save.tips.includes(INSIDE_CORVINA)) save.tips.push(INSIDE_CORVINA);
    save.corvina.taken ??= [];
    if (mode !== 'engine') corvinaSurge = 0;
    combat = peacefulGunHooks();
    interior.enter(CORVINA_MAP, { breakers: save.corvina.breakers, taken: save.corvina.taken }, null, { ...corvinaOpts, combat },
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
          'big',
        );
      }, 900);
    persist();
  }
  function exitCorvina(viaDoor = false): void {
    input.lockDoors();
    corvinaSurge = 0;
    combat = null;
    interior.walker.guard = interior.walker.aiming = 0;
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
  /** A blackout in the fight: counts up while the screen goes dark and Kestrel wakes by the safe lamp. */
  let knockout = 0;
  let knockedWoke = false;
  function engineHooks(): CombatLayer {
    return new CombatLayer(interior, engineLay, () => save.corvina.engine, {
      ...helperHooks,
      round: (n, boss, torn) => bossSay(roundLine, boss, n, torn),
      hint: (n, boss, torn) => bossSay(hintLine, boss, n, torn),
      cue: (c, x, _y, kind) => {
        sound.foe(c, x - interior.walker.x);
        if (c === 'spared') machineDown();
        if (c === 'down') {
          if (kind) {
            const def = (save.defeatedFoes ??= []);
            if (!def.includes(kind)) def.push(kind);
          }
          hud.toast('Machine scrapped');
          persist();
        }
      },
      hurt: (attack, result) => {
        if (result === 'hit') {
          if (!consumeSuitShield()) {
            save.suit = afterHit(save.suit, attack, result);
            suitCalm = 0;
            hud.suitHit();
            sound.suitHit();
          }
          if (save.suit <= 0 && knockout === 0) {
            knockout = 0.0001;
            knockedWoke = false;
          }
        }
        if (result === 'perfect' && !save.tips.includes('perfectbrace')) {
          save.tips.push('perfectbrace');
          hud.toast('A perfect brace! Raise the guard just as a hit lands and it knocks the attacker back (a drone\'s bolt flies home).', 'big');
        }
      },
      lamp: () => {
        sound.safeLamp();
        if (!save.tips.includes('safelamp')) {
          save.tips.push('safelamp');
          hud.toast('A safe lamp lights as you pass. If your suit gives way in here, you wake beside the last one you lit, with everything you carry.', 'big');
        }
      },
      keeperBeaten: () => {
        const sec = (save.corvina.engine ??= { taken: [] });
        if (!sec.taken.includes(KEEPER_BEATEN)) sec.taken.push(KEEPER_BEATEN);
        const carbine = awardKeeperGear(save);
        if (combat) combat.rapid = hasGear(save, 'rivet2');
        grant(major('gear', 'Wreck cleared', 'The hull keeper is down', 'Its store is open.'));
        if (carbine) grant(gearReward('rivet2'));
        setTimeout(() => hud.toast(`The hull keeper shudders, its core gutters out, and it folds over its own shield. ${carbine ? 'Its rotary auto-core locks straight onto the Rivet driver: hold Shoot for automatic fire. ' : ''}Somewhere a relay clicks and the store's shutter grinds up.`, 'big'), 2400);
        persist();
      },
    });
  }
  function enterEngine(): void {
    input.lockDoors();
    const first = !save.corvina.engine;
    save.corvina.engine ??= { taken: [] };
    engineVisitTaken = [];
    combat = engineHooks();
    combat.armed = hasGear(save, 'rivet');
    combat.rapid = hasGear(save, 'rivet2');
    interior.enter(ENGINE_MAP, { breakers: [], taken: [...save.corvina.engine.taken] }, null, {
      ...ENGINE_OPTS,
      ambient: [0.24, 0.22, 0.2],
      combat,
    });
    inside = 'engine';
    knockout = 0;
    sound.hatchCue(true);
    if (first)
      setTimeout(() => {
        hud.toast(
          input.state.lastDevice === 'touch'
            ? "The weld gives. Inside: rust, the old engines, and the scrape of small machines. Shoot fires the Rivet driver. Hold the stick down to brace behind its guard. Watch each machine: it shows you what it's about to do."
            : input.state.lastDevice === 'gamepad'
              ? "The weld gives. Inside: rust, the old engines, and the scrape of small machines. RT fires the Rivet driver. Hold the stick down to brace behind its guard. Watch each machine: it shows you what it's about to do."
              : "The weld gives. Inside: rust, the old engines, and the scrape of small machines. X fires the Rivet driver. Hold S to brace behind its guard. Watch each machine: it shows you what it's about to do.",
          'big',
        );
      }, 900);
    persist();
  }
  function exitEngine(): void {
    input.lockDoors();
    combat = null;
    interior.walker.guard = interior.walker.aiming = 0;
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
  /** Machines stopped by a brace can be mended, and come home (helpers.ts). */
  const helperHooks = {
    wild: (spawns: FoeSpawn[]) => stillWild(save, spawns),
    mend: (kind: HelperKind, id: string): boolean => {
      const h = winOver(save, kind, id);
      if (!h) {
        hud.toast(`${HELPER_ROOM} machines already live at the base. Let one go from the Field kit to make room.`, 'warn');
        return false;
      }
      grant(major('drone', 'It is coming home', h.name, HELPERS[kind].job, 'kestrel'));
      persist();
      return true;
    },
  };
  function machineDown(): void {
    if (save.tips.includes('spared') || !helperRoom(save)) return;
    save.tips.push('spared');
    hud.toast(`It is down, but not broken. Leave it be and hold ${input.state.lastDevice === 'touch' ? 'Collect' : input.state.lastDevice === 'gamepad' ? padName(padFor('collect')[0] ?? 0) : keyLabel('collect')} beside it to mend it.`, 'big');
  }
  function fulmarHooks(hideWarden: boolean): CombatLayer {
    // Until Kestrel is armed the warden isn't there at all (as if beaten; nothing is saved).
    const section = () => (hideWarden ? { taken: [...save.fulmar.taken, KEEPER_BEATEN] } : save.fulmar);
    return new CombatLayer(interior, fulmarLay, section, {
      ...helperHooks,
      round: (n, boss, torn) => bossSay(roundLine, boss, n, torn),
      hint: (n, boss, torn) => bossSay(hintLine, boss, n, torn),
      cue: (c, x, _y, kind) => {
        sound.foe(c, x - interior.walker.x);
        if (c === 'spared') machineDown();
        if (c === 'down') {
          if (kind) {
            const def = (save.defeatedFoes ??= []);
            if (!def.includes(kind)) def.push(kind);
          }
          hud.toast(kind === 'spider' ? 'Abyssal spider driven off' : 'Machine scrapped');
          persist();
        }
      },
      hurt: (attack, result) => {
        if (result === 'hit') {
          if (!consumeSuitShield()) {
            save.suit = afterHit(save.suit, attack, result);
            suitCalm = 0;
            hud.suitHit();
            sound.suitHit();
          }
          if (save.suit <= 0 && knockout === 0) {
            knockout = 0.0001;
            knockedWoke = false;
          }
        }
        if (result === 'perfect' && !save.tips.includes('perfectbrace')) {
          save.tips.push('perfectbrace');
          hud.toast('A perfect brace! Raise the guard just as a hit lands and it knocks the attacker back (a drone\'s bolt flies home).', 'big');
        }
      },
      lamp: () => {
        sound.safeLamp();
        if (!save.tips.includes('safelamp')) {
          save.tips.push('safelamp');
          hud.toast('A safe lamp lights as you pass. If your suit gives way in here, you wake beside the last one you lit, with everything you carry.', 'big');
        }
      },
      keeperBeaten: () => {
        if (!save.fulmar.taken.includes(KEEPER_BEATEN)) save.fulmar.taken.push(KEEPER_BEATEN);
        save.fulmarEscape = true;
        const gotWhorl = !save.whorls.includes('whorl-fulmar');
        if (gotWhorl) save.whorls.push('whorl-fulmar');
        grant(
          major(
            gotWhorl ? 'whorl' : 'gear',
            'Station cleared',
            'The array warden is down',
            gotWhorl ? 'An Echo whorl, and the east hydrophone hatch unlocks.' : 'The east hydrophone hatch unlocks.',
            gotWhorl ? 'choir' : 'kestrel',
          ),
        );
        setTimeout(
          () =>
            hud.toast(
              gotWhorl
                ? 'The array warden topples and its ears go still. Inside its housing glows an Echo whorl, and the east hydrophone escape hatch unlocks.'
                : 'The array warden topples and its ears go still. The east hydrophone escape hatch unlocks.',
              'big',
            ),
          2200,
        );
        persist();
      },
    });
  }
  function enterFulmar(fromEast = false): void {
    input.lockDoors();
    fulmarVisitTaken = [];
    // Only spawn the heavy Array Warden once Kestrel is armed; unarmed visitors can grab the airlock schematic safely.
    const hideWarden = !hasGear(save, 'rivet') && !save.fulmar.taken.includes(KEEPER_BEATEN);
    combat = combatOn() ? fulmarHooks(hideWarden) : null;
    if (combat) {
      combat.armed = hasGear(save, 'rivet');
      combat.rapid = hasGear(save, 'rivet2');
    }
    const takenView = hideWarden ? [...save.fulmar.taken, KEEPER_BEATEN] : [...save.fulmar.taken];
    interior.enter(FULMAR_MAP, { breakers: save.fulmar.breakers, taken: takenView }, null, {
      ...FULMAR_OPTS,
      spots: 'W',
      spotAct: (ch, ev) => {
        if (ch !== 'W') return null;
        if (combatOn() && hasGear(save, 'rivet') && !fulmarWardenBeaten(save)) {
          return 'East hydrophone hatch locked while the array warden patrols this gallery';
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
    knockout = 0;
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
            ? "Inside the Fulmar. Dry, cold, and dark: her power is off, and something skitters in the lower decks. Find her breakers — and keep your Rivet driver ready."
            : "Inside the Fulmar. Dry, cold, and dark: her power is off, and something skitters in the lower decks. Check the countermeasure locker beside the airlock if you came unarmed.",
          'big',
        );
      }, 900);
    persist();
  }
  function exitFulmar(viaEast = false): void {
    input.lockDoors();
    combat = null;
    interior.walker.guard = interior.walker.aiming = 0;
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
    // Phase 7: the kin's song has reached Earth: the Choir answers, Linnea has the last word, the credits roll.
    if (save.europa?.finale?.sent && !save.europa.finale.answered)
      setTimeout(() => {
        if (inside !== 'sanctum' || !choirAnswers(save)) return;
        persist();
        finale.start(() => {
          grant(major('fragment', 'Two worlds singing', 'The Choir answered', 'The kin and the Choir sing to each other now, through the Petrel. Keep exploring both worlds.', 'choir'));
          persist();
        });
      }, 2500);
    if (!save.tips.includes('heartin'))
      setTimeout(() => {
        save.tips.push('heartin');
        hud.toast(
          'Through the arch, the water simply stops: dry air, cool and faintly sweet, and pale stone lit from inside. A chasm of light runs across the hall, with rings of light above it. Somewhere below, something is waiting.',
          'big',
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
      hud.toast(song.outstanding ? 'The light settles back into the well. Your whole collection is in its song now.' : 'The light settles back into the well, humming your creatures\' patterns.', 'big');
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
        "You come to yourself floating in the antechamber, the resonator still warm on your back. Where the water was empty, a ring of light now stands: a Choir gate. It carries you home to the Kestrel, and its twin by the buoy brings you back here.\n\nAnd in your mind, clear as a drawing, the shape of a Choir lantern: a seed of its light that powers the base anywhere on the site, no current needed. Its build card is in build mode now.\n\nSomething else stays with you, too. The Choir has heard your creatures now. Every so often, very rarely, an egg laid in your tank may carry a little of its light.\n\nAnd one more thing, the strangest. As the song ended the Choir showed you where it came from: not the deep at all, but the sky. A small, cold moon, white with ice, and under the ice a black ocean where others like it are still singing. Then a ship: Kestrel hardware on the outside, a ring of Choir light at its heart, standing on a platform above your base. You know how to build the shop that makes her parts: the Petrel works is in build mode now.\n\nThe game goes on. There is a whole ocean of creatures still to raise, a ship to build, and the plinth in the heart will sing with you again whenever you come back.",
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
    hud.toast(home ? 'Light folds round you, and opens on the Kestrel shelf.' : 'Light folds round you, and opens in the sanctum\'s antechamber.', 'big');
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
        hud.toast('The hull is breached. Repair it at the dock panel before taking it out.', 'warn');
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
      hud.toast('Recompression complete: Acclimated for 12 min (+25% O₂, +15% speed, +10 m depth) + 2-hit suit seal!', 'big');
      persist();
    },
    restInBed: () => {
      save.suit = 1;
      save.oxygen = maxOxygen(save);
      suitCalm = 99;
      skyOffset += 90;
      sound.clamps(true);
      hud.toast('Rested in Crew Quarters — suit & oxygen restored, and the ocean sky shifts toward the next horizon.', 'big');
      persist();
    },
    status: (p) => {
      const code = pieceCode(layout, p);
      if (!layout.powered.has(p.id)) return `${code}: no power. Join it to a current turbine.`;
      const net = layout.netFor(p.id)!;
      const watts = `${net.draw} of ${net.make} W used${net.rate < 1 ? ` · short of power, machines at ${Math.round(net.rate * 100)}%` : ''}`;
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
          const m = machineData(save, p.id);
          const { main, second, makes } = pressRecipe(m);
          const missing = [heldIn(m, main) < PRESS_MAIN && main, heldIn(m, second) < PRESS_SECOND && second].filter(Boolean);
          const part = makes === 'plate' ? `plate${r.plates === 1 ? '' : 's'}` : MATERIALS[makes].name.toLowerCase();
          return `${code}: ${r.run ? 'pressing' : r.plates >= PRESS_PLATE_CAP ? 'rack full' : missing.length ? 'needs ' + missing.join(' + ') : 'ready'} · ${r.plates} ${part} on the rack`;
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
  // ---- Beyond Earth (Nov 27, 2026): Europa ----
  /** Europa's own clocks. */
  let euHold = { key: '', progress: 0 };
  let euScan = { key: '', progress: 0 };
  /** P05: where Kestrel looks and reaches when scanning on Europa (last frame's local scan target). */
  let euLook: { id: string; x: number; y: number } | null = null;
  let euSaveClock = 0;
  const kinSong = new KinSong();
  // Cold-tank care (Phase 2): feeding (a frost frond) and chilling (a rime crystal), from the console or the tank.
  const doFeedTank = (): boolean => {
    const why = feedTank(save);
    if (why) {
      hud.toast(why, 'warn');
      return false;
    }
    sound.toast('item');
    hud.toast('You feed the cold tank: a frost frond, shredded fine.', 'item');
    persist();
    return true;
  };
  const doChillTank = (): boolean => {
    const why = chillTank(save);
    if (why) {
      hud.toast(why, 'warn');
      return false;
    }
    sound.release();
    hud.toast('A rime crystal into the chiller: the tank runs cold again.', 'item');
    persist();
    return true;
  };
  // Letting a creature go (Colin, Dec 4, 2026): it frees a place in a full tank.
  const letGoTank = (c: { species: TankSpecies | WarmSpecies; grown?: boolean } | null, tank: 'cold' | 'warm') => {
    if (!c) return;
    sound.toast('item');
    const name = EUROPA_CREATURES[c.species].name.toLowerCase();
    hud.toast(
      tank === 'warm'
        ? `You let a ${c.grown ? '' : 'young '}${name} go by the vents: it drifts down into the warm water. A place is free in the warm tank.`
        : `You let a ${c.grown ? '' : 'young '}${name} go through the hab’s lock: it slips away into the dark. A place is free in the cold tank.`,
      'item',
    );
    persist();
  };
  // Europa's cold tank, full screen (Colin, Nov 28, 2026), like the sanctuary tank on Earth.
  const coldTankView = new ColdTankView({
    letGo: (id) => letGoTank(letGoCold(save, { id }), 'cold'),
    feed: () => doFeedTank(),
    chill: () => doChillTank(),
    save: () => save,
    takeOne: (mat) => {
      if (takeTrayOne(save, mat)) {
        sound.find('bag');
        hud.toast(`+1 ${EUROPA_MAT[mat].name} into the hab's stores`, 'item');
        persist();
      }
    },
    takeAll: () => {
      const n = takeColdTray(save);
      if (n) {
        sound.find('bag');
        hud.toast(`Took ${n} from the cold tank into the hab's stores.`, 'big');
        persist();
      }
    },
    onClose: () => persist(),
  });
  app.stage.addChild(coldTankView.view);
  const openColdTank = () => {
    europaPanel.close();
    coldTankView.open(cssW, cssH);
  };
  const europaPanel = new EuropaPanel({
    save: () => save,
    makeCore: () => {
      const why = makeCore(save);
      if (why) hud.toast(why, 'warn');
      else {
        sound.clip();
        hud.toast(`A kindling core, warm in your hands (${kinOf(save).cores} carried). Take it down to a cold vent.`, 'big');
        persist();
      }
    },
    build: (id: EuropaModuleId) => {
      const why = startModule(save, id);
      if (why) hud.toast(why, 'warn');
      else {
        sound.clip();
        hud.toast(`KD-1 starts welding the ${EUROPA_MODULES[id].name.toLowerCase()}.`, 'big');
        persist();
      }
    },
    growGear: (id: RayGearId) => {
      const why = startGear(save, id);
      if (why) hud.toast(why, 'warn');
      else {
        sound.clip();
        hud.toast(`The brine vat starts growing the ${RAY_GEAR[id].name.toLowerCase()}.`, 'big');
        persist();
      }
    },
    flyHome: () => {
      const why = flyHome(save);
      if (why) return hud.toast(why, 'warn');
      europaPanel.close();
      persist();
      startVoyage('home');
    },
    upgradeSupply: () => {
      const why = upgradeSupply(save);
      if (why) return hud.toast(why, 'warn');
      sound.clip();
      hud.toast(`KD-1 rigs a bigger pod: it carries ${SUPPLY_LEVELS[(save.europa?.supply?.level ?? 1) - 1].kg} kg now.`, 'big');
      persist();
    },
    openTank: () => openColdTank(),
    hop: () => hopTo('beacon'),
    feedWarm: () => {
      const why = feedWarmTank(save);
      if (why) return hud.toast(why, 'warn');
      sound.toast('item');
      hud.toast('A brine salt into the warm tank’s burner: the water steams gently.', 'item');
      persist();
    },
    takeWarm: () => {
      const n = takeWarmTray(save);
      if (n) {
        sound.find('bag');
        hud.toast(`Took ${n} from the warm tank: vent pearls to the hab’s shelf, kindling cores into your pack.`, 'big');
        persist();
      }
    },
    letGo: (tank, sp) => {
      if (tank === 'warm') letGoTank(letGoWarm(save, sp as WarmSpecies), 'warm');
      else letGoTank(letGoCold(save, { species: sp as TankSpecies }), 'cold');
    },
    oilCalf: () => {
      const why = feedCalfOil(save);
      if (why) return hud.toast(why, 'warn');
      sound.toast('item');
      hud.toast('A cup of krill oil for the calf: it gulps it down, and you can almost see it grow.', 'item');
      persist();
    },
    placeBase: (kind: BaseKind, gx: number, gy: number) => {
      const why = placeBase(save, kind, gx, gy);
      if (why) {
        hud.toast(why, 'warn');
        return false;
      }
      sound.clip();
      hud.toast(`KD-1 starts welding the ${BASE_KINDS[kind].name.toLowerCase()}'s frame.`, 'item');
      persist();
      return true;
    },
    feedTank: () => void doFeedTank(),
    makePart: (part, n) => {
      const why = queuePart(save, part, n);
      if (why) return hud.toast(why, 'warn');
      sound.clip();
      hud.toast(`The ${EUROPA_MODULES[EUROPA_PART[part].maker].name.toLowerCase()} starts on ${n} ${EUROPA_PART[part].plural.toLowerCase()}.`, 'item');
      persist();
    },
    feedCalf: () => {
      const why = feedCalf(save);
      if (why) return hud.toast(why, 'warn');
      sound.toast('item');
      hud.toast('Two frost fronds for the calf: it gulps them down.', 'item');
      persist();
    },
    claimRequest: () => {
      const hadFlare = hasGear(save, 'flare');
      const got = claimRequest(save);
      if (typeof got === 'string') return hud.toast(got, 'warn');
      const what = Object.entries(got).map(([k, n]) => `${n} ${EUROPA_MAT[k as EuropaMat].plural.toLowerCase()}`).join(', ');
      grant(notable('piece', 'Linnea is delighted', 'A wish come true', `She shares what she's been saving: ${what}, into the hab's stores.`, 'life'));
      if (!hadFlare && hasGear(save, 'flare')) {
        grant(gearReward('flare'));
        hud.toast("Linnea remembered where the Petrel keeps her signal flares. Press Flare (Z, the flame button, or LT) to light dark water: they're free on Europa.", 'big');
      }
      persist();
    },
    chillTank: () => void doChillTank(),
    takeTray: () => {
      const n = takeColdTray(save);
      if (n) {
        sound.find('bag');
        hud.toast(`Took ${n} from the cold tank's tray into the hab's stores.`, 'big');
        persist();
      }
    },
    sendPod: (items, coils) => {
      const why = sendPod(save, items, coils);
      if (why) return hud.toast(why, 'warn');
      sound.clip();
      hud.toast('The call goes up the shaft. On Earth, the base loads a pod onto the Petrel’s platform and sends it.', 'big');
      persist();
    },
    sendHome: (goods) => {
      const why = sendHome(save, goods);
      if (why) return hud.toast(why, 'warn');
      sound.clip();
      hud.toast('KD-1 loads the pod and it rises up the shaft, bound for the Petrel’s platform on Earth.', 'big');
      persist();
    },
  });

  // Colin's painted Europa art: fetched only once Europa is in play (a voyage, or a save already there).
  const europaArtReady = (): Promise<void> =>
    loadEuropaArt()
      .then((a) => europaScene.applyArt(a))
      .catch(() => undefined);
  if (save.europa?.visited || save.roomDecor?.some((id) => id.startsWith('eu_'))) void europaArtReady();

  function startVoyage(kind: VoyageKind): void {
    crumb(`voyage ${kind}`);
    // Leaving: the welcome reading must not pop up over the flight home (P13e); exitEuropa clears it too.
    if (kind === 'home') clearTimeout(euWelcomeTimer);
    sound.clip();
    // Give the paintings a moment to arrive so the voyage opens on them (it plays regardless after 2.5 s).
    void Promise.race([europaArtReady(), new Promise((r) => setTimeout(r, 2500))]).then(() => playVoyage(kind));
  }

  function playVoyage(kind: VoyageKind): void {
    voyage.play(kind, () => {
      if (kind === 'home') exitEuropa();
      else enterEuropa(true);
    });
  }

  /** The HUD on Europa: what Kestrel is carrying (the hab's stores are on its console). */
  function refreshEuropaHud(): void {
    const b = europaBag(save);
    const lim = bagLimits(save);
    const html =
      EUROPA_MATS.map((k) => `<span>${EUROPA_MAT[k].name}: ${b[k]}</span>`).join('') +
      `<span class="${carriedKg(save) > lim.rated ? 'heavy' : ''}">Bag ${Math.round(carriedKg(save) * 10) / 10} / ${lim.max} kg</span>`;
    if (europaHud.innerHTML !== html) europaHud.innerHTML = html;
  }

  /** Inside the hab: unload the bag into its stores and let the jar's young into the cold tank. */
  function unloadAtHab(): void {
    // (And what KD-1 still holds from a trip that was cut short.)
    const n = unloadEuropa(save) + (drone.hauling ? 0 : dropCargo(save));
    if (n) {
      hud.toast(`Unloaded ${n} into the hab's stores`, 'big');
      sound.find('bag');
      refreshEuropaHud();
    }
    const young = releaseToTank(save);
    if (young) {
      grant(
        isWarm(young)
          ? notable('jar', 'Into the warm tank', `Young ${EU_CREATURES[young].name.toLowerCase()}`, young === 'snail' ? 'It will grow up here and make vent pearls.' : 'It will grow up here and make kindling cores.', 'life')
          : notable('jar', 'Into the cold tank', `Young ${EU_CREATURES[young].name.toLowerCase()}`, 'It will grow up here, make materials and its own product, and breed with another of its kind.', 'life'),
      );
      sound.find('bag');
    }
    if (n || young) persist();
  }
  /** At the hab or in a room: unload, then open that place's controls (the hab console, Linnea, or a room). */
  function openHab(view: EuropaView = 'hab'): void {
    unloadAtHab();
    europaPanel.show(view);
  }

  /** Into the Europa base on foot, by the hab's moon pool or the moon pool room's. */
  function enterEuropaBase(via: 'hab' | 'moonpool'): void {
    crumb('went into the Europa base');
    if (save.europa?.ray?.riding) dismountRay();
    const level = buildEuropaLevel(save);
    euHooks = new EuropaBaseHooks(level, euCtx);
    combat = peacefulGunHooks();
    interior.enter(level.map, { breakers: [], taken: [] }, euHooks, { combat });
    inside = 'europa';
    const at = euHooks.exitPoint(via);
    if (at) interior.place(at.x + (via === 'hab' ? 70 : -110), at.y, 1);
    interior.lampOn = diver.lampOn;
    europaScene.view.visible = false;
    goOnFoot();
    sound.hatchCue(true);
    unloadAtHab();
    if (!save.tips.includes('eu-base-foot'))
      setTimeout(() => {
        save.tips.push('eu-base-foot');
        hud.toast('Inside the base: dry air. The console and Linnea are in the hab; each room has its own controls, through the doors and up the ladders. Hold Collect at a station, and each tells you what it is doing.', 'big');
      }, 900);
    persist();
  }
  function exitEuropaBase(via: 'hab' | 'moonpool'): void {
    europaPanel.close();
    diver.lampOn = interior.lampOn;
    combat = null;
    interior.walker.guard = interior.walker.aiming = 0;
    shootBtn.hidden = true;
    interior.leave();
    inside = null;
    euHooks = null;
    euFitSig = '';
    europaScene.view.visible = true;
    document.body.classList.remove('on-foot');
    const mp = (save.europa?.base?.pieces ?? []).find((p) => p.kind === 'moonpool' && p.progress === undefined);
    const r = via === 'moonpool' && mp ? euPieceRect(mp) : null;
    const at = r ? { x: r.x + r.w / 2, y: r.y + r.h + 70 } : habSpawn();
    diver.x = at.x;
    diver.y = at.y;
    diver.vx = 0;
    diver.vy = 40;
    camCX = diver.x;
    camCY = diver.y;
    sound.hatchCue(false);
    persist();
  }
  // The ocean around the Europa base, seen from inside (Colin, Nov 29, 2026): captured from the
  // Europa scene the way Earth's base captures its ocean, behind a dark cold-water wash.
  const euWash = new Graphics();
  const europaOcean = new OceanCapture(renderer, europaScene.world, () => europaScene.oceanLayers(), (_b, w, h) => {
    euWash.clear().rect(0, 0, w, h).fill({ color: 0x061620 });
    return { view: euWash, terrainTint: 0xffffff };
  });
  europaOcean.setHighQuality(true);
  const euCtx = {
    oceanSurround: (registration: OceanRegistration) => europaOcean.source(registration),
    base3d: () => {
      europaScene.syncBase3D(save);
      return europaScene.base3d;
    },
    save: () => save,
    art: () => europaScene.art?.europa,
    openPanel: (view: EuropaView) => openHab(view),
    openTank: () => openColdTank(),
    // Taken after the interior's update, not in the middle of it.
    exit: (via: 'hab' | 'moonpool') => void (euExitPending = via),
  };

  /** The Europa base on foot: the walker, the rooms, and Europa's clocks running on. */
  function europaInsideFrame(dt: number): void {
    haulBtn.hidden = true;
    if (coldTankView.active) coldTankView.update(dt, cssW, cssH);
    input.suspended = padNav.active || europaPanel.open || coldTankView.active;
    input.update();
    const s = input.state;
    if (s.kit && !padNav.active && !menus.paused) fieldKit.toggle();
    // Waking up in the hab after a blackout: the screen fades back in here.
    blackoutFrame(dt);
    const paused = hud.reading || europaPanel.open || coldTankView.active || blackout > 0;
    if (!paused) save.playSeconds += dt;
    if (combat) {
      combat.armed = hasGear(save, 'rivet');
      combat.rapid = hasGear(save, 'rivet2');
      if ((s.shoot || (combat.rapid && s.shootHeld)) && !paused) combat.shoot();
    }
    shootBtn.hidden = !hasGear(save, 'rivet');
    // A piece finished welding while Kestrel is inside: rebuild the rooms around him.
    if (euHooks && euHooks.level.signature !== europaBaseSignature(save)) {
      const level = buildEuropaLevel(save);
      euHooks = new EuropaBaseHooks(level, euCtx);
      interior.reload(level.map, euHooks);
      if (!interior.standable(interior.walker.x, interior.walker.y)) interior.place(euHooks.spawn.x, euHooks.spawn.y, 1);
    }
    // The fittings' sprites follow what is built: rebuild when that changes.
    const fitSig = `${save.europa?.built.join(',')}|${save.europa?.welding?.id ?? ''}|${save.europa?.ray?.calf?.stage ?? ''}`;
    if (euHooks && fitSig !== euFitSig) {
      if (euFitSig) {
        const level = buildEuropaLevel(save);
        euHooks = new EuropaBaseHooks(level, euCtx);
        interior.reload(level.map, euHooks);
      }
      euFitSig = fitSig;
    }
    interior.walker.load = bagLoad(save);
    const evs = interior.update(
      dt,
      paused ? { moveX: 0, moveY: 0, jump: false, collect: false, lamp: false } : { moveX: s.moveX, moveY: s.moveY, jump: s.jumpHeld, sprint: s.sprint, collect: s.collect, lamp: s.lamp },
      paused,
    );
    for (const ev of evs) {
      if (ev.type === 'jump') sound.step(true);
      else if (ev.type === 'land') sound.step(false, ev.hard);
    }
    if (euExitPending) {
      const via = euExitPending;
      euExitPending = null;
      exitEuropaBase(via);
      return;
    }
    const maxO2 = maxOxygen(save);
    save.oxygen = Math.min(maxO2, save.oxygen + (maxO2 / 3) * dt);
    europaTicks(dt);
    if (!inside) return;
    hud.setCollect(paused ? null : interior.label, paused ? 0 : interior.progress, false, interior.labelInfo);
    hud.setBanner('');
    watch.draw(performance.now(), save.oxygen, maxO2, 0, 0, true, { kg: carriedKg(save), ...bagLimits(save) }, save.suit);
    refreshEuropaHud();
    sound.update({
      dt,
      x: SANCTUM.heart.x,
      y: SANCTUM.heart.y - 100,
      depthM: 25,
      surfaced: false,
      aboard: false,
      inDome: true,
      blackout: 0,
      panel: paused ? 'read' : '',
      speed: Math.abs(interior.walker.vx),
      boosting: false,
      lampOn: interior.lampOn,
      lowAir: 0,
      freeAir: true,
      work: interior.progress > 0 ? 'winch' : null,
      workX: SANCTUM.heart.x,
      workProgress: interior.progress,
      indoors: 'base',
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
    euSaveClock += dt;
    if (euSaveClock > 15) {
      euSaveClock = 0;
      persist();
    }
  }

  /** The first-arrival reading's timer: it must not fire once the player has flown home (P13e). */
  let euWelcomeTimer: ReturnType<typeof setTimeout> | undefined;
  function enterEuropa(fromVoyage: boolean): void {
    crumb('arrived on Europa');
    void europaArtReady();
    const first = arrive(save);
    onEuropa = true;
    document.body.classList.add('on-europa');
    hud.setPetrel(null);
    // Kestrel always arrives (or wakes) beside the hab, off the ray; it waits where it was left.
    if (save.europa?.ray) save.europa.ray.riding = false;
    setEuropaBroken(!!save.europa?.skylight, save.europa?.brokenFloes ?? [], save.europa?.caverns?.seals ?? []);
    setSolidOverride(europaSolid);
    // Saves from before the base (Nov 28, 2026): KD-1 moves anything built outside into rooms.
    const movedIn = moveFittingsIndoors(save);
    if (movedIn.length)
      setTimeout(() => hud.toast(`KD-1 built a base under the ice and moved everything indoors: ${movedIn.map((k) => BASE_KINDS[k].name.toLowerCase()).join(', ')}.`, 'big'), 1500);
    for (const l of worldLayers) l.visible = false;
    releaseWildlifeSheets(true);
    if (!euLit) {
      const canvas = document.createElement('canvas');
      bakeEuropaLight(canvas);
      const euMask = Texture.from(canvas);
      euMask.source.style.addressMode = 'clamp-to-edge';
      euMask.source.style.scaleMode = 'linear';
      const size = { w: EUROPA_W, h: EUROPA_H };
      euLit = { canvas, mask: euMask, key: europaBrokenKey(), lighting: new Lighting(litRT, euMask, euSurface, size), shafts: water3d ? new Shafts3D(euMask, euSurface, size) : null };
      europaScene.litSlot.addChild(euLit.lighting.view);
      if (euLit.shafts) europaScene.shaftSlot.addChild(euLit.shafts.view);
    }
    setWaterWorld(euWater);
    euSurfaceFx.reset();
    // Earth's last glow picture must not bleed into Europa's bloom.
    renderer.render({ container: new Container(), target: glowRT, clear: true, clearColor: [0, 0, 0, 0] });
    europaScene.view.visible = true;
    wake?.reset();
    attachToEuropa();
    const at = habSpawn();
    diver.x = at.x;
    diver.y = at.y;
    diver.vx = diver.vy = 0;
    diver.surfaced = false;
    diver.ridingRay = false;
    resetWaterState(diver);
    euLook = null;
    // Earth's scanner stays behind: its frame and prompt go with it.
    scanner.target = null;
    hud.setScanTarget(null, 0);
    scanner.overlay.visible = false;
    if (diver.clamped) diver.setClamped(false);
    diver.lampOn = true;
    gatherHold = false;
    drone.teleport(diver.x, diver.y);
    save.oxygen = maxOxygen(save);
    camCX = diver.x;
    camCY = diver.y;
    build.setAvailable(false);
    europaHud.hidden = false;
    refreshEuropaHud();
    persist();
    if (fromVoyage && first) {
      grant(major('ship', 'A new world', 'Europa', 'Under the ice. Kestrel, KD-1 and Linnea came along.', 'choir'));
      // The welcome reading waits until the reward card has had its moment.
      euWelcomeTimer = setTimeout(() => onEuropa && hud.showReading(
        'Under the ice',
        'The Petrel stands on the ice of Europa, and her hab hangs below it, at the foot of the shaft her drill bored: a bubble of warm air in a black ocean no sun has ever reached.\n\nKD-1 is folded in the hab’s hold. Linnea is in her jar by the porthole, gills wide, staring out.\n\nEarth’s hardware cracks in this cold, so nothing from the Kestrel kit can be built here. But the Choir’s kin left glyphs carved into the ice, and the Petrel’s core can read them. Find them, gather what this place grows, and when you want to go home, the hab’s console fuels the Petrel from Europa’s brine and rime.\n\nFar to the east, behind the ice, something is singing.',
        'Use the hab (hold Collect under it) for the console and Linnea.',
      ), 3800);
    } else if (fromVoyage) hud.toast('Back under the ice of Europa.', 'big');
  }

  function exitEuropa(): void {
    crumb('left Europa');
    clearTimeout(euWelcomeTimer);
    // Flying home from the console inside the base: off foot first.
    if (inside === 'europa') {
      interior.leave();
      inside = null;
      euHooks = null;
      euFitSig = '';
      document.body.classList.remove('on-foot');
    }
    onEuropa = false;
    document.body.classList.remove('on-europa');
    setSolidOverride(null);
    europaScene.view.visible = false;
    europaScene.leave();
    europaPanel.close();
    for (const l of worldLayers) l.visible = true;
    setWaterWorld(null);
    returnToEarth();
    diver.ridingRay = false;
    resetWaterState(diver);
    // Earth's scan and wildlife targets are from before the trip: refreshed on Earth's next scan pass.
    scanner.target = null;
    scanner.overlay.visible = true;
    wildlife.target = null;
    if (diver.clamped) diver.setClamped(false);
    wake?.reset();
    diver.x = PETREL_X - 160;
    diver.y = 120;
    drone.teleport(diver.x, diver.y, layout);
    diver.vx = diver.vy = 0;
    save.oxygen = maxOxygen(save);
    camCX = diver.x;
    camCY = diver.y;
    europaHud.hidden = true;
    hud.setCollect(null, 0);
    persist();
    hud.toast('Home. The Petrel is back on her platform, and the Kestrel base is just as you left it.', 'big');
  }

  /** The floe ray's moment-to-moment state (its place is saved in save.europa.ray). */
  const rayRt = { vx: 0, vy: 0, facing: 1, pitch: 0, effort: 0, time: 0, calling: false, call: newRayCall() };
  function callRay(): void {
    rayRt.calling = true;
    rayRt.call = newRayCall();
    hud.toast('You call. Far off, your floe ray turns and comes gliding.', 'item');
  }
  /** Collect is still held from the last ray action: these wait for a fresh press. */
  let euRayHeld = false;
  const RAY_HOLDS = new Set(['ray-mount', 'ray-off', 'ray-call']);
  /** Is there ice, rock or a floe where the ray's body would be? */
  function raySolid(x: number, y: number): boolean {
    return europaSolid(x, y) || europaSolid(x + 80, y) || europaSolid(x - 80, y) || europaSolid(x, y - 26) || europaSolid(x, y + 26);
  }
  function mountRay(): void {
    const ray = rayOf(save);
    ray.riding = true;
    rayRt.calling = false;
    rayRt.vx = rayRt.vy = 0;
    if (diver.clamped) diver.setClamped(false);
    diver.ridingRay = true;
    sound.rayMount(true);
    if (!save.tips.includes('eu-ride')) {
      save.tips.push('eu-ride');
      hud.toast('Riding! Steer as you swim, Boost for speed. Board (or hold Collect) to slide off.', 'big');
    }
  }
  function dismountRay(): void {
    const ray = rayOf(save);
    ray.riding = false;
    diver.ridingRay = false;
    diver.x = ray.x;
    diver.y = ray.y - 70;
    if (europaSolid(diver.x, diver.y)) diver.y = ray.y + 60;
    diver.vx = diver.vy = 0;
    rayRt.vx = rayRt.vy = 0;
    sound.rayMount(false);
  }
  /** The ice-breaker crest: rising fast into thin ice breaks it. */
  function rayRam(): void {
    const ray = rayOf(save);
    if (rayRt.vy > -140) return;
    const hitSky = !save.europa?.skylight && Math.abs(ray.x - SKYLIGHT.x) < SKYLIGHT.half + 40 && ceilY(SKYLIGHT.x) !== OPEN && ray.y - ceilY(SKYLIGHT.x) < 90;
    const floe = FLOES.find((f) => f.thin && !(save.europa?.brokenFloes ?? []).includes(f.id) && Math.abs(ray.x - f.x) < f.w / 2 + 30 && ray.y - f.depth < 90 && ray.y > f.depth - 20);
    if (!hitSky && !floe) return;
    if (!hasRayGear(save, 'crest')) {
      if (!save.tips.includes('eu-thin')) {
        save.tips.push('eu-thin');
        hud.toast('The ice here is thin and cracked. Something hard on the ray’s brow might break it.', 'item');
      }
      return;
    }
    if (breakIce(save, hitSky ? 'skylight' : floe!.id)) {
      setEuropaBroken(!!save.europa?.skylight, save.europa?.brokenFloes ?? [], save.europa?.caverns?.seals ?? []);
      audio.thump({ freq: 90, gain: 0.5, dur: 0.7 });
      grant(notable('creature', 'Ice broken', hitSky ? 'A skylight to the surface' : 'A thin floe', hitSky ? 'Air and sky, close to the icicle forest.' : 'A new lead opens.', 'life'));
      hud.toast(hitSky ? 'CRACK! The crest bursts up through the thin ice: a shaft of open water to the surface, and the sky.' : 'The thin floe shatters into floating shards: a new lead.', 'big');
      persist();
    }
  }

  /** One frame on Europa: swim, breathe, gather, read glyphs, scan, and the hab. */
  /** Europa's clocks: ray gear, workshops and rooms, the calf, the cold tank, the supply pod and KD-1's welding (outside and indoors). */
  function europaTicks(dt: number): void {
    const e = europaOf(save);
    // KD-1: the same drone as on Earth, following, welding what is on order and carrying the bag to the hab.
    const outside = !interior.active;
    const ride = rayOf(save);
    const v = outside && ride.riding ? rayRt : diver;
    const here = outside ? diver : habSpawn();
    drone.cradle = true;
    drone.loaded = cargoCount() > 0;
    for (const ev of drone.update(dt, time, {
      diverX: here.x, diverY: here.y, diverFace: outside ? diver.facing : 1, diverSpeed: outside ? Math.hypot(v.vx, v.vy) : 0,
      repairing: false, home: habSpawn(), rate: droneWeldRate(save), extra: europaWeld(save),
      gap: outside && ride.riding ? { x: 165, y: 86 } : undefined,
    })) {
      if (ev.type === 'haulDrop') haulDrop();
      else if (ev.type === 'haulHome') haulHome();
    }
    // The hab's brine vat: ray gear grows, then fits itself.
    const grown = tickRayGear(save, dt);
    if (grown) {
      const g = RAY_GEAR[grown];
      grant(major('creature', 'Floe ray gear', g.name, g.job, 'life'));
      hud.toast(`${g.name} grown and fitted to your floe ray! ${g.job}`, 'big');
      persist();
    }

    // Phase 3: the workshops and the rooms, on the play clock.
    const prod = tickProduction(save);
    if (prod.made.length) {
      const counts = prod.made.reduce<Record<string, number>>((a, p) => ((a[p] = (a[p] ?? 0) + 1), a), {});
      hud.toast(`Made: ${Object.entries(counts).map(([p, n]) => `${n} ${EUROPA_PART[p as keyof typeof EUROPA_PART].plural.toLowerCase()}`).join(', ')}`, 'item');
      persist();
    }
    if (prod.grown.length) persist();

    // The ray pen's egg case and calf, on the play clock.
    const calf = tickRayCalf(save);
    if (calf === 'hatched') hud.toast('The egg case in the ray pen splits: a floe ray calf! Feed it frost fronds at the hab.', 'big');
    if (calf === 'grown') {
      grant(major('creature', 'Floe ray calf', 'Your pack ray', 'Grown, it follows you about Europa and carries some of the load: the bag holds more.', 'life'));
      refreshEuropaHud();
    }
    if (calf) persist();

    // The cold tank, on the play clock. With the extension built, the hab tends it from its stores.
    const tended = autoTendTank(save);
    if (tended.fed || tended.chilled) {
      hud.toast(`The hab ${tended.fed && tended.chilled ? 'fed and chilled' : tended.fed ? 'fed' : 'chilled'} the cold tank from its stores.`, 'item');
      persist();
    }
    const tank = tickColdTank(save);
    for (const sp of tank.grew) hud.toast(`A young ${EU_CREATURES[sp].name.toLowerCase()} in the cold tank has grown up: it will make materials now.`, 'item');
    for (const sp of tank.born) hud.toast(`New young in the cold tank: a ${EU_CREATURES[sp].name.toLowerCase()}.`, 'big');
    if (tank.grew.length || tank.born.length) persist();
    // The warm tank (Nov 29, 2026).
    const warm = tickWarmTank(save);
    for (const sp of warm.grew) hud.toast(`A young ${EU_CREATURES[sp].name.toLowerCase()} in the warm tank has grown up: it will make ${sp === 'snail' ? 'vent pearls' : 'kindling cores'} now.`, 'item');
    if (warm.grew.length || warm.made.length) persist();

    // The supply line: a pod drops down the bore shaft when it is due.
    const podWas = save.europa?.supply?.pod;
    const landed = tickSupply(save);
    if (landed && podWas?.home) {
      // Phase 6: it landed on Earth with Europa's goods, and comes back empty.
      const what = (Object.entries(podWas.home) as [HomeGood, number][]).map(([k, n]) => `${n} ${goodName(k, n)}`).join(', ');
      hud.toast(`The pod lands on the Petrel’s platform on Earth: ${what}, waiting in the Petrel works. It is back at the hab, empty.`, 'big');
      persist();
    } else if (landed) {
      const what = [...Object.entries(landed).map(([k, n]) => `${n} ${MATERIALS[k as MaterialId].plural.toLowerCase()}`), ...(podWas?.coils ? [`${podWas.coils} copper coil${podWas.coils > 1 ? 's' : ''}`] : [])].join(', ');
      europaScene.podArrives();
      sound.find('bag');
      hud.toast(`A pod from Earth drops down the bore shaft: ${what}, in the crate at the hab.`, 'big');
      if (podWas?.coils && !save.tips.includes('eu-coils')) {
        save.tips.push('eu-coils');
        setTimeout(() => hud.toast('The Petrel’s core reads the works’ drawings that came with the coils: a warm tank extension, and coil-heated workshops. Build them in the moon pool and the workshop (at the hab console until you have those rooms).', 'big'), 2500);
      }
      refreshEuropaHud();
      persist();
    }

    // What KD-1 has finished welding: the base's frames (one at a time), then the fittings.
    const framed = tickBase(save, 0);
    if (framed) {
      const d = BASE_KINDS[framed.kind];
      if (framed.kind === 'corridor') hud.toast('Corridor welded and sealed.', 'item');
      else {
        grant(notable('piece', 'Europa base', d.name, d.job, 'kestrel'));
        hud.toast(`${d.name} ${d.code} welded! ${d.job}`, 'big');
      }
      persist();
    }

    const learnedBefore = e.learned.length;
    const finished = tickEuropa(save, 0);
    if (finished) {
      const d = EUROPA_MODULES[finished];
      grant(major('piece', 'Europa piece', d.name, d.job, 'kestrel', d.code));
      hud.toast(`${d.name} ${d.code} built! ${d.job}`, 'big');
      // Phase 7: KD-1 and Linnea with the finished song crystal.
      if (finished === 'songcrystal') setTimeout(() => hud.showReading('The song crystal', FINALE_TEXT.built, 'Take it to the great plume on your ray, in its heat plating.'), 3600);
      // Phase 3: a room the core can draw now that its workshops are built.
      for (const id of e.learned.slice(learnedBefore)) {
        const r = EUROPA_MODULES[id];
        grant(notable('piece', 'The core draws a new room', r.name, r.job, 'kestrel'));
      }
      persist();
    }
  }

  /** P14d: Europa through Earth's lighting. Its solid layers become the lit picture; its own lights, light map and colours do the rest. */
  function europaLitFrame(dt: number, viewW: number, spans: [number, number][], driftX: number, driftY: number, gland: boolean, ridingWithGland: boolean): void {
    if (!euLit) return;
    const ray = rayOf(save);
    if (euLit.key !== europaBrokenKey()) {
      euLit.key = europaBrokenKey();
      bakeEuropaLight(euLit.canvas);
      euLit.mask.source.update();
    }
    const L = euLit.lighting;
    const lp = diver.lampPose();
    const spec = hasGear(save, 'light') ? DIVE_LIGHT : LAMP;
    Object.assign(lampLight, { x: lp.x, y: lp.y, dirX: lp.dirX, dirY: lp.dirY, radius: spec.radius, coneCos: spec.coneCos, intensity: ridingWithGland ? 0 : spec.intensity * diver.lamp });
    const pitch = rayRt.pitch;
    Object.assign(euGlandLight, { x: ray.x + 100 * rayRt.facing, y: ray.y - 16, dirX: rayRt.facing * Math.cos(pitch), dirY: Math.sin(pitch), intensity: gland ? 2.2 : 0 });
    // A little of the lamp's light falls back on his suit, so he reads in the dark.
    const suit: Light = { x: diver.x, y: diver.y - 10, radius: 150, intensity: 0.5, color: [0.95, 0.97, 1], haze: 0.02 };
    const lights: Light[] = [lampLight, euGlandLight, suit, ...gearFx.lights, ...drone.lights, euBag.light, ...europaScene.lights];

    // Bent water: round Kestrel (or his ray), over an erupting plume, and above a hot vent.
    const src = ray.riding ? { x: ray.x, y: ray.y, vx: rayRt.vx, vy: rayRt.vy } : diver;
    const inWater = !isWaterAir(src.x, src.y) && !diver.surfaced;
    motion?.setSwimmer(diver.x, diver.y, diver.vx - diver.current.x, diver.vy - diver.current.y, inWater && !ray.riding && !diver.clamped);
    if (motion) {
      const flow = motion.sample(camCX, camCY, cameraFlow);
      L.setWaterFlow(flow.x, flow.y);
    }
    if (inWater && !ray.riding) L.setSwimmerFlow(src.x, src.y, src.vx, src.vy);
    else L.setWaterLocal(src.x - src.vx * 0.24, src.y - src.vy * 0.24, inWater ? Math.min(0.79, Math.hypot(src.vx, src.vy) / 420) : 0, 130, 0);
    L.setWaterLocal(0, 0, 0, 1, 1);
    const plume = PLUMES.find((p) => Math.abs(p.x - camCX) < viewW / 2 + 120);
    if (plume) L.setWaterLocal(plume.x, Math.max(90, Math.min(floorY(plume.x) - 130, camCY)), plumeEruption(plume, save.playSeconds) >= 0 ? 2.4 : 0.7, 190, 1);
    else if (camCY > 3500) {
      const hot = [HEARTH, ...DEAD_VENTS.filter((v) => save.europa?.kin?.vents?.includes(v.id))].find((v) => Math.abs(v.x - camCX) < viewW / 2);
      if (hot) L.setWaterLocal(hot.x, floorY(hot.x) - 330, 1.7, 165, 1);
    }
    droneWake(dt, L);
    L.setHeroClarity(diver.x, diver.y, 76, waterExp);

    const contacts: [number, number, number, number][] = [];
    if (fx.contact && preset.contactShadows > 0)
      for (const [x, y, r, k] of [[diver.x, diver.y, 70, 0.55], [ray.x, ray.y, 150, 0.45]] as const) {
        const f = floorY(x);
        const hgt = Math.max(0, f - y);
        if (hgt < 420 && Math.abs(x - camCX) < viewW / 2 + r) contacts.push([x, f + 6, r + hgt * 0.25, k * Math.exp(-hgt / 220)]);
      }
    const areas = europaAreas(camCX, camCY);
    L.setEuropa(europaLook(areas), spans);
    L.update({
      time, camX, camY, viewW, viewH, cssW, cssH, lights, maxLights: preset.maxLights,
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
    euLit.shafts?.update(time, camX, camY, viewW, viewH, fx.rays ? 0.85 : 0, spans);
    const snowLamps: SnowLight[] = fx.litSnow
      ? lights
          .filter((l) => l.intensity > 0.05 && Math.hypot(l.x - camCX, l.y - camCY) < viewW + l.radius)
          .sort((a, b) => b.intensity * b.radius - a.intensity * a.radius)
          .slice(0, 4)
          .map((l) => ({ x: (l.x - camX) * zoom, y: (l.y - camY) * zoom, r: l.radius * zoom, k: preset.snowLight * Math.min(1.2, l.intensity), dirX: l.dirX ?? 0, dirY: l.dirY ?? 0, cone: l.coneCos ?? -2 }))
      : [];
    snow.update(dt, time, driftX, driftY, 0.7, snowLamps, motion, camX, camY, zoom);
    perf.lights = L.lightCount;
    euCamera.set(zoom, 0, 0, zoom, -camX * zoom, -camY * zoom);
    perf.pass('lit', () => renderer.render({ container: europaScene.lit, target: litRT, transform: euCamera, clear: true, clearColor: [0, 0, 0, 0] }));
  }

  /** The air on Europa: the hab, a built air bell, the surface in the open leads, the vault's, and the ray's air bladder. */
  function europaAir(): { atSurface: boolean; fresh: boolean } {
    const ray = rayOf(save);
    // At the surface of open water (a lead, or a broken skylight): Kestrel's head is out, so he breathes.
    const atSurface = diver.surfaced || (!ray.riding && openToSky(diver.x) && diver.y < 64) || (ray.riding && openToSky(ray.x) && ray.y < 60);
    const fresh = atSurface || habAir(diver.x, diver.y) || EuropaScene.inBell(save, diver.x, diver.y) || caveAir(diver.x, diver.y) || (ray.riding && hasRayGear(save, 'bladder'));
    return { atSurface, fresh };
  }

  function europaFrame(dt: number): void {
    if (coldTankView.active) coldTankView.update(dt, cssW, cssH);
    singBtn.hidden = !canSingResonator(save);
    input.suspended = padNav.active || europaPanel.open || kinSong.active || coldTankView.active || resonatorBar.open;
    input.update();
    const s = input.state;
    if (s.kit && !padNav.active && !menus.paused) fieldKit.toggle();
    if (s.sing && !padNav.active && !menus.paused && canSingResonator(save)) {
      if (!resonatorBar.open) resonatorBar.show();
      else if (s.lastDevice === 'touch') resonatorBar.close();
    }
    const paused = hud.reading || europaPanel.open || kinSong.active || coldTankView.active || resonatorBar.open;
    const inControl = !paused && blackout === 0;
    // The play clock runs on Europa too (Nov 28, 2026 fix: it used to stand still here, so the
    // workshops, rooms, cold tank, calf and supply pod never moved on while Kestrel was on Europa).
    if (!paused) save.playSeconds += dt;
    const e = europaOf(save);
    const ray = rayOf(save);
    const trusted = rayTrusts(save);
    if (inControl && s.haul && !input.suspended) sendHaul();
    haulBtn.hidden = false;
    haulBtn.classList.toggle('away', drone.hauling);
    setEuropaBroken(!!e.skylight, e.brokenFloes ?? [], e.caverns?.seals ?? []);
    rayRt.time += dt;

    // ---- The floe ray: wild near the hab, waiting where it was left, called over, or ridden ----
    if (!ray.riding) {
      if (!trusted) {
        // Gliding a slow loop by the first pool, curious about the hab.
        const t = rayRt.time * 0.12;
        const nx = RAY_HOME.x + Math.sin(t) * 380;
        rayRt.facing = Math.cos(t) >= 0 ? 1 : -1;
        ray.x = nx;
        ray.y = RAY_HOME.y + Math.sin(t * 2) * 80;
        rayRt.effort = 0.15;
      } else if (rayRt.calling) {
        rayRt.facing = diver.x >= ray.x ? 1 : -1;
        const got = stepRayCall(ray, rayRt.call, diver.x, diver.y + 40, dt, raySolid);
        if (got !== 'coming') rayRt.calling = false;
        if (got === 'lost') hud.toast('Ice is in the way: your floe ray can\u2019t get any closer. Swim to it, or call again from open water.', 'warn');
        rayRt.effort = 0.6;
      } else rayRt.effort = 0.1;
    }
    // Board (V, RB, or the sub button): get on or off; called from afar, it swims over.
    if (inControl && s.board && trusted) {
      if (ray.riding) dismountRay();
      else if (Math.hypot(diver.x - ray.x, diver.y - ray.y) < 320) mountRay();
      else {
        callRay();
      }
    }

    if (ray.riding) {
      const rayGlide = ((rayRt as { glide?: number }).glide = Math.max(0, ((rayRt as { glide?: number }).glide ?? 0) - dt));
      if (inControl && s.boost && rayGlide <= 0.35) {
        (rayRt as { glide?: number }).glide = 1.25;
        const bx = Math.hypot(s.moveX, s.moveY) > 0.2 ? s.moveX : rayRt.facing;
        const by = Math.hypot(s.moveX, s.moveY) > 0.2 ? s.moveY * 0.85 : 0;
        const bl = Math.hypot(bx, by) || 1;
        rayRt.vx += (bx / bl) * 210;
        rayRt.vy += (by / bl) * 180;
        sound.dash();
      }
      const gliding = ((rayRt as { glide?: number }).glide ?? 0) > 0;
      const spd = (hasRayGear(save, 'saddle') ? 520 : 400) * (gliding ? 1.38 : 1) * (inSlipstream() ? 1.15 : 1);
      const steerEffort = Math.hypot(s.moveX, s.moveY);
      const k = 1 - Math.exp(-(steerEffort > 0.12 ? 3.4 : 1.5) * dt);
      let tvx = inControl ? s.moveX * spd : 0;
      const tvy = inControl ? s.moveY * spd * 0.82 : 0;
      // The passage's current turns back a ray that can't keep its rider breathing.
      const pushed = inPassage(ray.x) && !canCrossPassage(save);
      if (pushed) tvx -= PASSAGE_CURRENT;
      rayRt.vx += (tvx - rayRt.vx) * k;
      rayRt.vy += (tvy - rayRt.vy) * k;
      if (Math.abs(rayRt.vx) > 40) rayRt.facing = rayRt.vx > 0 ? 1 : -1;
      // Crest: ram thin ice from below at speed.
      rayRam();
      let nx = ray.x + rayRt.vx * dt;
      let ny = ray.y + rayRt.vy * dt;
      if (openToSky(nx) && ny < 34) {
        ny = 34;
        rayRt.vy = Math.max(0, rayRt.vy);
      }
      if (raySolid(nx, ny)) {
        if (!raySolid(nx, ray.y)) ny = ray.y;
        else if (!raySolid(ray.x, ny)) nx = ray.x;
        else {
          nx = ray.x;
          ny = ray.y;
        }
        rayRt.vx *= 0.5;
        rayRt.vy *= 0.5;
      }
      ray.x = nx;
      ray.y = ny;
      rayRt.effort = Math.min(1, Math.hypot(rayRt.vx, rayRt.vy) / 500);
      rayRt.pitch = Math.max(-1, Math.min(1, -rayRt.vy / 400));
      if (pushed && !save.tips.includes('eu-current')) {
        save.tips.push('eu-current');
        hud.toast('The current pours out of the passage, freezing. Your ray turns back: it won’t carry you through without air for you.', 'warn');
      }
      // Kestrel sits rock-solid on the Floe Ray's back/saddle (positioned BEFORE diver.update so there is zero 1-frame lag!).
      diver.ridingRay = true;
      diver.visualAction = 'free';
      diver.visualTarget = null; // Riding keeps its own pose: no scan glances from the saddle.
      diver.setFacing(rayRt.facing);
      diver.x = ray.x - rayRt.facing * 6;
      diver.y = ray.y - 26;
      diver.vx = rayRt.vx;
      diver.vy = rayRt.vy;
      const hasGland = hasRayGear(save, 'gland');
      if (hasGland && inControl && s.lamp) {
        ray.glandLit = !ray.glandLit;
        persist();
      }
      diver.update(dt, 0, 0, false, !hasGland && inControl && s.lamp, false);
      diver.current.x = diver.current.y = 0;
    } else {
      diver.ridingRay = false;
      diver.load = bagLoad(save);
      diver.noSink = paused;
      // Currents carry the body, as on Earth: the freezing water pouring out of the passage, and an erupting plume.
      const x0 = diver.x;
      const y0 = diver.y;
      const inFlow = inPassage(x0);
      const p = plumeAt(x0, Math.max(0, y0));
      const roaring = !!p && plumeEruption(p, save.playSeconds) >= 0;
      diver.current.x = inFlow ? -PASSAGE_CURRENT * 0.9 : roaring && p!.great ? -480 : 0;
      diver.current.y = roaring && y0 > 0 ? -560 : 0;
      if (redesigned) {
        diver.visualTarget = euLook; // Europa's own scan candidates.
        diver.visualAction = swimAction(swimContext(s, inControl));
        diver.visualCurrent = motion && !diver.clamped ? visualCurrentOf(motion.sample(x0, y0, cameraFlow, true).x, diver.facing) : 0;
      }
      // Mag-boots on Europa: clamp onto the seabed and walk!
      if (diver.clamped && (!hasGear(save, 'boots') || blackout > 0)) diver.setClamped(false);
      if (s.boots && inControl && !input.suspended) toggleBoots();
      if (diver.clamped) walkStep(dt, s, inControl, s.moveX);
      else {
        // Europa's waterline: the bell's air, else the open surface.
        const bellLine = EuropaScene.inBell(save, x0, y0) ? BELL_AT.y + 42 : undefined;
        const euIncomingVY = diver.vy;
        swimStep(dt, s, inControl, bellLine);
        const [euHx, euHy] = diver.helmetPoint();
        if (diver.splash > 0 && bellLine) europaScene.splash(diver.x, bellLine, diver.splash);
        else if (diver.splash > 0) {
          const strength = Math.min(1.25, diver.splash * 0.74 + Math.max(Math.abs(euIncomingVY), Math.abs(diver.vy)) / 580 + Math.abs(diver.vx) / 960);
          euSurfaceFx.splash(euHx, strength, time, diver.vx, diver.splashEntering);
          if (diver.splashEntering) bubbles.puff(euHx, 14, diver.vx * 0.28, 95, 11);
        }
        if (diver.exhale && euHy < 0) euSurfaceFx.breath(euHx + (euHx > diver.x ? 10 : -10), euHy - 4, euHx > diver.x ? 1 : -1);
      }
      if ((inFlow && !diver.clamped) || (roaring && p!.great)) holdBack(x0, y0);
      if (inFlow && !diver.clamped && !save.tips.includes('eu-current-swim')) {
        save.tips.push('eu-current-swim');
        hud.toast('A freezing current pours out of the passage. Nobody could swim against it.', 'warn');
      }
    }
    bootsNear = hasGear(save, 'boots') && !ray.riding && !diver.clamped && !diver.surfaced && blackout === 0 && footing();
    gearFx.update(dt, time, handGear(s, inControl && !input.suspended, !ray.riding), null, zoom);
    // First time out into the floe field.
    const at = ray.riding ? ray : diver;
    if (at.x > FLOE_X0 && !e.scans.includes('eu_floes')) {
      e.scans.push('eu_floes');
      grant(major('ship', 'A new place', 'The floe field', 'Open water, floating ice, and Jupiter.', 'kestrel'));
      setTimeout(() => hud.showReading(EUROPA_LOG.eu_floes.name, EUROPA_LOG.eu_floes.text, 'Surface in the leads between the floes to breathe.'), 3600);
      persist();
    }
    // Biome 4: first time into the crystal caverns.
    if (inCaverns(at.x) && !e.scans.includes('eu_caverns')) {
      e.scans.push('eu_caverns');
      grant(major('ship', 'A new place', 'The crystal caverns', 'Caves of singing crystal, where the kin led you.', 'choir'));
      setTimeout(() => hud.showReading(EUROPA_LOG.eu_caverns.name, EUROPA_LOG.eu_caverns.text, 'Air has gathered under the Hall of Echoes’ vault.'), 3600);
      persist();
    }
    // Biome 5: first time into the plume fields.
    if (inPlumeField(at.x) && !e.scans.includes('eu_plumes')) {
      e.scans.push('eu_plumes');
      grant(major('ship', 'A new place', 'The plume fields', 'Where Europa breathes out into space.', 'choir'));
      setTimeout(() => hud.showReading(EUROPA_LOG.eu_plumes.name, EUROPA_LOG.eu_plumes.text, 'The fissures above the vents are open to the sky: you can breathe there between eruptions.'), 3600);
      persist();
    }
    // Biome 5: an erupting plume throws whoever is in its column up toward the sky, and scalds the suit.
    let scald = 0;
    {
      const p = plumeAt(at.x, at.y);
      const k = p ? plumeEruption(p, save.playSeconds) : -1;
      // Heat plating (the animals' loop, Nov 29, 2026): a plated ray swims straight through, even the great plume.
      const plated = ray.riding && hasRayGear(save, 'plating');
      if (p && k >= 0 && plated) {
        if (!save.tips.includes('eu-plated')) {
          save.tips.push('eu-plated');
          hud.toast('The plume roars round you, and the heat plating shrugs it off: your ray swims straight through.', 'big');
        }
      } else if (p && k >= 0) {
        // The great plume never sleeps: it also throws you back the way you came.
        // (Swimming, it is a current: see the swim above.)
        if (ray.riding) {
          const nx = ray.x - 520 * dt;
          if (p.great && !europaSolid(nx, ray.y)) ray.x = nx;
          const ny = ray.y - 620 * dt;
          if (!europaSolid(ray.x, ny)) ray.y = ny;
          diver.x = ray.x;
          diver.y = ray.y - 52;
        }
        scald = 1;
        const cycle = `${p.id}:${Math.floor((save.playSeconds + p.phase) / PLUME_PERIOD)}`;
        if (euScalded !== cycle) {
          euScalded = cycle;
          if (!save.tips.includes('scald')) save.tips.push('scald');
          sound.clamps(true);
          hud.toast(
            p.great
              ? 'The great plume never sleeps: its scalding column throws you back. Only plates that shrug off the heat could take you through.'
              : ray.riding
                ? 'The plume erupts under you: your ray is thrown up the column, and the scalding water stings through your suit.'
                : 'The plume erupts: scalding water throws you up the column! Cross between eruptions.',
            'warn',
          );
        }
      }
    }

    // Biome 4: swimming through a singing crystal rings its note; in the tune's order, the seal opens.
    CRYSTALS.forEach((c, i) => {
      const inside = Math.hypot(at.x - c.x, at.y - c.y) < CRYSTAL_R;
      const was = euCrystalIn.has(i);
      if (inside && !was) {
        euCrystalIn.add(i);
        audio.bell({ freq: CRYSTAL_HZ[c.note], gain: 0.18, decay: 2.2, bus: 'sfx' });
        europaScene.ringCrystal(i);
        if (sealOpen(save, c.seal)) return;
        const before = euTune[c.seal] ?? 0;
        const r = ringNote(save, c.seal, before, c.note);
        euTune[c.seal] = r.progress;
        if (r.opened) {
          setEuropaBroken(!!e.skylight, e.brokenFloes ?? [], e.caverns?.seals ?? []);
          for (const [k, hz] of CRYSTAL_HZ.entries()) audio.bell({ t: k * 0.12, freq: hz * 2, gain: 0.12, decay: 2.6, bus: 'sfx' });
          grant(notable('fragment', 'The seal sings open', c.seal === 's1' ? 'The Hall of Echoes' : 'The Gallery', 'The ice rings with the whole tune and falls away into glittering dust.', 'choir'));
          hud.toast('Every crystal in the chamber rings at once, and the seal of ice shatters into glittering dust.', 'big');
          persist();
        } else if (r.wrong && before > 0) hud.toast(`The tune falls apart (${NOTE_NAMES[c.note]} was out of order). Start again from its first note.`, 'item');
        else if (!r.wrong) hud.toast(`${NOTE_NAMES[c.note][0].toUpperCase()}${NOTE_NAMES[c.note].slice(1)}… (${r.progress} of ${TUNES[c.seal].length})`, 'item');
      } else if (!inside && was) euCrystalIn.delete(i);
    });

    // The fitted gland grants passage. The lamp switch only changes illumination.
    const ridingWithGland = ray.riding && hasRayGear(save, 'gland');
    if (!ridingWithGland && inBlackWater(at.x, at.y + 20)) {
      if (ray.riding) {
        ray.y = Math.min(ray.y, ABYSS.blackTop - 30);
        rayRt.vy = Math.min(0, rayRt.vy);
      } else {
        diver.y = Math.min(diver.y, ABYSS.blackTop - 30);
        diver.vy = Math.min(0, diver.vy);
      }
      if (!save.tips.includes('eu-black')) {
        save.tips.push('eu-black');
        hud.toast(ray.riding ? 'Black water: you can’t see your own glove. Your ray balks. A light grown on its brow might show the way.' : 'Black water: you can’t see your own glove, and your lamp only lights the murk. You turn back up.', 'warn');
      }
    }
    if (inWarmDeep(at.x, at.y) && !e.scans.includes('eu_deep')) {
      e.scans.push('eu_deep');
      grant(major('fragment', 'A new place', 'The warm deep', 'The only warm water on Europa, and lights like the Choir’s.', 'choir'));
      setTimeout(() => hud.showReading(EUROPA_LOG.eu_deep.name, EUROPA_LOG.eu_deep.text, 'Kept in the Petrel’s Europa log.'), 3600);
      persist();
    }

    europaTicks(dt);

    // Camera: follow Kestrel (or his ray, a little wider), as on Earth.
    const euPrevX = camCX;
    const euPrevY = camCY;
    const viewW = easeView(dt, (ray.riding ? VIEW_H_SUB : VIEW_H) * swimZoom);
    followCamera(dt, ray.riding ? rideLook({ x: ray.x, y: ray.y, vx: rayRt.vx, vy: rayRt.vy, face: rayRt.facing }) : swimLook(dt), {
      lift: openToSky(at.x) || (at.x > FLOE_X0 && !inCaverns(at.x)), sky: skyRoom(diver.breaching), x0: -200, x1: EUROPA_W + 200, h: EUROPA_H,
    });
    overlayCam.scale.set(zoom);
    overlayCam.position.set(-camX * zoom, -camY * zoom);
    // The shared water: the surface, currents, bubbles, silt and swim wake.
    euWater.play = save.playSeconds;
    motion?.advance(time);
    euSurface.update(dt);
    const [euBx, euBy] = diver.bubblePoint();
    bubbles.update(dt, euBx, euBy, diver.vx, diver.vy, diver.takeBubbles(), (x) => {
      const c = ceilY(x);
      return c === OPEN ? 0 : c;
    });
    {
      const wvx = ray.riding ? rayRt.vx : diver.vx;
      const wvy = ray.riding ? rayRt.vy : diver.vy;
      // As on Earth, no swim wake while Kestrel treads in air (the bell).
      trackWake(dt, { x: at.x, y: at.y, vx: wvx, vy: wvy }, ray.riding ? 74 : null, !paused && (ray.riding || !diver.surfaced), time);
    }
    const gland = ridingWithGland && ray.glandLit === true;
    // The ray's wings lift silt as it skims the seabed.
    if (ray.riding && !paused && time >= nextWash && Math.abs(rayRt.vx) > 110) {
      const gap = floorY(ray.x) - ray.y;
      if (gap > 0 && gap < 130) {
        siltPuffs.puff(ray.x - rayRt.facing * 40, floorY(ray.x - rayRt.facing * 40) - 4, 0.8 * (1 - gap / 150), -rayRt.vx * 0.16);
        nextWash = time + (mobileProfile ? 0.24 : 0.16);
      }
    }
    siltPuffs.update(dt);
    const euSpans = europaOpenSpans(camX, viewW);
    europaScene.update(
      dt,
      save,
      { x: camX, y: camY, zoom },
      { w: cssW, h: cssH },
      { x: diver.x, y: diver.y, facing: diver.facing, lampOn: !ridingWithGland && diver.lampOn },
      { time, spans: euSpans },
      { x: ray.x, y: ray.y, facing: rayRt.facing, pitch: rayRt.pitch, effort: rayRt.effort, gear: ray.gear, glandLit: gland },
      gland,
    );
    for (const v of [diver.view, drone.view, drone.emissive, drone.glow]) v.alpha = 1;
    euSurfaceFx.update(dt, time, camX, camX + viewW, camY, diver.surfaced && openToSky(diver.x) ? { x: diver.helmetPoint()[0] } : null, euSpans);
    europaLitFrame(dt, viewW, euSpans, (camCX - euPrevX) * zoom, (camCY - euPrevY) * zoom, gland, ridingWithGland);
    input.diverScreen = { x: (at.x - camX) * zoom, y: (at.y - camY) * zoom };

    // Air, the suit and blacking out.
    const maxO2 = maxOxygen(save);
    const { atSurface, fresh: breathing } = europaAir();
    const ceilHere = ceilY(diver.x);
    const depthM = Math.max(0, (diver.y - (ceilHere === OPEN ? 0 : ceilHere)) / WU_PER_METRE);
    if (blackout === 0 && (!paused || breathing)) {
      airFrame(dt, {
        fresh: breathing,
        refill: !diver.surfaced || diver.surfaceTime > 0.4,
        work: !ray.riding && diver.boosting ? 1.8 : diver.working ? 1.3 : 1,
        turn: 'Head back for air.',
        low: () => `Oxygen low: head for the hab${save.europa?.built.includes('bell') ? ', the air bell' : ''} or open water`,
      });
      suitFrame(dt, { mend: breathing ? 0.25 : 0, scald, depthM });
      if (save.oxygen <= 0 || save.suit <= 0) {
        if (ray.riding) dismountRay();
        blackOut();
      }
    }
    if (blackoutFrame(dt, () => {
      const hab = habSpawn();
      diver.x = hab.x;
      diver.y = hab.y;
      drone.teleport(hab.x, hab.y);
      euHold = { key: '', progress: 0 };
      refreshEuropaHud();
      return { where: 'the hab', indoors: () => enterEuropaBase('hab') };
    })) return;
    const found = euBag.update(time, diver.x, diver.y, save, e);
    if (found) {
      bagRecovered(found);
      refreshEuropaHud();
      persist();
    }
    markBag(euBag.pos);
    bagWeightNote();
    watch.draw(performance.now(), save.oxygen, maxO2, breathing && atSurface ? 0 : depthM, diveTime, breathing, { kg: carriedKg(save), ...bagLimits(save) }, save.suit, diverLimit());
    suitHud(depthM, true, false);

    // Hold Collect: the nearest thing in reach.
    type Act = { key: string; label: string; seconds: number; done: () => void };
    let act: Act | null = null;
    const near = (x: number, y: number, r: number) => Math.hypot(at.x - x, at.y - y) < r;
    let rideInfo = '';
    if (!ray.riding && Math.hypot(diver.x - ray.x, diver.y - ray.y) < 240) {
      if (!trusted)
        act = {
          key: 'ray-offer',
          label: `Offer the floe ray a frost frond (${ray.trust}/${RAY_TRUST})`,
          seconds: 1,
          done: () => {
            const r = offerFrond(save);
            if (r === 'no-frond') hud.toast('It noses at your empty hands. Frost fronds grow on the seabed.', 'warn');
            else if (r === 'trusting') hud.toast(`The ray takes the frond from your glove and circles closer (${ray.trust}/${RAY_TRUST}).`, 'item');
            else if (r === 'trusts') {
              grant(major('creature', 'Befriended', 'Floe ray', 'It lets you ride. Hold Collect beside it, or press Board.', 'life'));
              hud.toast('The floe ray glides right up to you and waits. It trusts you now: climb on (hold Collect, or press Board).', 'big');
            }
            refreshEuropaHud();
          },
        };
      else act = { key: 'ray-mount', label: 'Climb onto your floe ray', seconds: 0.5, done: () => mountRay() };
    }
    const tankAt = e.built.includes('tank') ? fittingSpot(save, 'tank') : null;
    if (tankAt && near(tankAt.cx, tankAt.cy, 95))
      act = { key: 'coldtank', label: 'Look into the cold tank', seconds: 0.4, done: () => openColdTank() };
    else if (near(LANDER.x, ceilY(LANDER.x) + 200, 170)) act = { key: 'hab', label: europaCarryKg(save) > 0 ? 'Climb up into the hab and unload' : 'Climb up into the hab', seconds: 0.4, done: () => enterEuropaBase('hab') };
    else {
      // The moon pool room: a second way in, from under the base.
      const mp = (e.base?.pieces ?? []).find((p) => p.kind === 'moonpool' && p.progress === undefined);
      const r = mp ? euPieceRect(mp) : null;
      if (r && near(r.x + r.w / 2, r.y + r.h + 60, 130)) act = { key: 'moonpool-in', label: 'Climb up through the moon pool', seconds: 0.4, done: () => enterEuropaBase('moonpool') };
    }
    for (const g of GLYPHS) {
      if (europaOf(save).scans.includes(`glyph_${g.id}`) || !near(g.x, g.y, 130)) continue;
      act = {
        key: `glyph-${g.id}`,
        label: g.id === 'memory' ? 'Listen to the crystals’ song' : g.tune ? 'Read the tune in the crystal' : 'Read the glyph in the ice',
        seconds: 1.6,
        done: () => {
          readGlyph(save, g);
          if (g.module) {
            const m = EUROPA_MODULES[g.module];
            grant(major('blueprint', 'Choir glyph read', m.name, `The Petrel’s core drew it out. Build it ${whereToBuild(save, m.id)}.`, 'choir', m.code));
            hud.showReading('A glyph in the ice', g.text, `${m.name} ${m.code}: build it ${whereToBuild(save, m.id)}.`);
          } else if (g.gear) {
            const m = RAY_GEAR[g.gear];
            grant(major('creature', 'Floe ray gear', m.name, `Grow it ${rayGearWhere(save)}.`, 'choir'));
            hud.showReading('A glyph in the ice', g.text, `${m.name}: grow it ${rayGearWhere(save)}, and it fits your floe ray.`);
          } else if (g.tune) {
            // Biome 4: a tune. Its notes stay lit on the glyph.
            const words = g.tune.notes.map((n) => NOTE_NAMES[n]).join(', ');
            hud.showReading('A tune in the crystal', g.text, `The tune: ${words}. Its colours stay lit on the glyph. Swim through the crystals in that order.`);
          } else if (g.id === 'plumes') {
            grant(major('fragment', 'The oldest glyph', 'How the Choir left', 'On a plume, as seeds of song, to the warm blue world. The kin are still waiting for it to answer.', 'choir'));
            hud.showReading('The oldest glyph', g.text, 'The kin have waited a very long time for the Choir to answer.');
          } else if (g.id === 'memory') {
            hearMemory(save);
            // The song cracks the chamber's far wall: the way on, to the plume fields.
            if (openCrack(save)) {
              setEuropaBroken(!!e.skylight, e.brokenFloes ?? [], e.caverns?.seals ?? []);
              setTimeout(() => hud.toast('As the song ends, the far wall of the chamber cracks from floor to roof, and warm water pours through.', 'big'), 4200);
            }
            grant(major('fragment', 'The kin remember', 'Where the Choir came from', 'And the way they came: the plumes, where Europa breathes out into space.', 'choir'));
            hud.showReading('The kin’s memory', g.text, 'Next: the plume fields, where Europa’s water rises through the ice.');
          }
        },
      };
    }
    // Biome 3: the hearth (sing with the kin), the cold vents (rekindle them), and the kin's gates.
    const kin = e.kin;
    if (near(HEARTH.x, HEARTH.y - 80, 300)) {
      if (!kin?.met) {
        if (hasGear(save, 'resonator'))
          act = {
            key: 'kin-sing',
            label: 'Sing with the Choir’s kin (the resonator)',
            seconds: 0.8,
            done: () =>
              kinSong.start(
                (n) => europaScene.flashKin(n),
                () => {
                  meetKin(save);
                  grant(major('fragment', 'Second contact', 'The Choir’s kin', 'They are fading. Rekindle the cold vents.', 'choir'));
                  setTimeout(() => hud.showReading(EUROPA_LOG.eu_kin.name, EUROPA_LOG.eu_kin.text, 'Kindling cores are made at the hab’s console.'), 3600);
                  persist();
                },
              ),
          };
        else rideInfo = 'Faint rings of light turn toward you. You have no way to answer them.';
      } else
        rideInfo = kinRestored(save)
          ? sealOpen(save, 'mouth')
            ? 'The kin shine, whole again, and sing.'
            : 'The kin shine, whole again, and their song turns east: past the last floe, where the ice comes down, something sings back.'
          : `The kin glow faintly around the hearth (${kin.vents.length} of ${DEAD_VENTS.length} vents burning).`;
    }
    for (const v of DEAD_VENTS) {
      if (!near(v.x, floorY(v.x) - 180, 220) || kin?.vents.includes(v.id)) continue;
      const needs = ventNeeds(save, v.id);
      if (needs) rideInfo = `A cold vent. To rekindle it: ${needs}.`;
      else
        act = {
          key: `vent-${v.id}`,
          label: 'Rekindle the cold vent',
          seconds: 1.6,
          done: () => {
            if (!rekindle(save, v.id)) return;
            audio.thump({ freq: 80, gain: 0.5, dur: 1 });
            const k = kinOf(save);
            if (kinRestored(save)) {
              grant(major('fragment', 'The kin restored', 'Every vent burns', 'They left a gate of light: the hab to the hearth.', 'choir'));
              setTimeout(
                () =>
                  hud.showReading(
                    'The kin, restored',
                    'The last vent roars awake, and the warm deep fills with light. The kin rise from the hearth, bright and whole, and sing, and this time the song does not shiver.\n\nWhen it ends they leave something behind: two rings of light, one beside the hearth and one beside the Petrel’s hab, a gate between them. Whatever lies beyond the deep, they seem to say, they will show you when you are ready.',
                    'Step through either ring to cross between the hab and the hearth.',
                  ),
                3600,
              );
            } else {
              grant(notable('fragment', 'Vent rekindled', `${k.vents.length} of ${DEAD_VENTS.length}`, 'The kin brighten.', 'choir'));
              hud.toast(`The vent catches with a deep thud, and warm water pours up. The kin brighten (${k.vents.length} of ${DEAD_VENTS.length}).`, 'big');
            }
            persist();
          },
        };
    }
    if (kinRestored(save))
      for (const [from, to] of [
        [KIN_GATES.hab, KIN_GATES.deep],
        [KIN_GATES.deep, KIN_GATES.hab],
      ] as const)
        if (near(from.x, from.y, 120))
          act = {
            key: `kin-gate-${from === KIN_GATES.hab ? 'hab' : 'deep'}`,
            label: from === KIN_GATES.hab ? 'Step through the kin’s gate (to the hearth)' : 'Step through the kin’s gate (to the hab)',
            seconds: 0.8,
            done: () => {
              const dx = to.x + (to === KIN_GATES.hab ? 120 : 140);
              if (ray.riding) {
                ray.x = dx;
                ray.y = to.y;
              } else {
                diver.x = dx;
                diver.y = to.y;
              }
              camCX = dx;
              camCY = to.y;
              hud.toast('Light folds round you, and opens somewhere else.', 'big');
            },
          };
    // Phase 7: with the oldest glyph read, the kin at the hearth ask Kestrel to carry their song home.
    if (kinCanAsk(save) && near(HEARTH.x, HEARTH.y - 80, 300))
      act = {
        key: 'kin-ask',
        label: 'Tell the kin what the oldest glyph said',
        seconds: 1,
        done: () => {
          kinAsk(save);
          for (const [k, hz] of CRYSTAL_HZ.entries()) audio.bell({ t: k * 0.3, freq: hz, gain: 0.14, decay: 2.6, bus: 'sfx' });
          grant(major('fragment', 'The kin ask', 'Carry their song home', 'The core draws a song crystal: build it at the hab’s console.', 'choir', 'SC-1'));
          setTimeout(() => hud.showReading('The kin ask', FINALE_TEXT.ask, 'Song crystal SC-1: build it at the hab’s console. It takes something from every creature you keep.'), 3600);
          persist();
        },
      };
    // Phase 7: the plated ray carries the song crystal into the great plume, which throws the song toward Earth.
    {
      const p = plumeAt(at.x, at.y);
      if (p?.great && e.built.includes('songcrystal') && !e.finale?.sent && ray.riding && hasRayGear(save, 'plating'))
        act = {
          key: 'send-song',
          label: 'Give the song crystal to the great plume',
          seconds: 1.4,
          done: () => {
            if (sendSong(save)) return;
            europaScene.songRise();
            for (let n = 0; n < 8; n++) audio.bell({ t: n * 0.25, freq: CRYSTAL_HZ[n % 4] * (n < 4 ? 1 : 2), gain: 0.14, decay: 3, bus: 'sfx' });
            grant(major('fragment', 'The song is on its way', 'Home to the Choir', 'Fly home and go down to the Choir’s chamber to hear it answer.', 'choir'));
            setTimeout(() => hud.showReading('The great plume', FINALE_TEXT.sent, 'Fly home to Earth, and go down to the Choir’s chamber.'), 3600);
            persist();
          },
        };
    }
    // Biome 4: the mouth of the caverns, sung open with the kin's song once they are whole.
    const mouth = SEALS[0];
    if (!sealOpen(save, 'mouth') && Math.abs(at.x - (mouth.x - 80)) < 160 && at.y > ceilY(mouth.x) && at.y < floorY(mouth.x)) {
      if (kinRestored(save))
        act = {
          key: 'sing-mouth',
          label: 'Sing the kin’s song to the ice',
          seconds: 1.2,
          done: () => {
            if (singMouth(save)) return;
            setEuropaBroken(!!e.skylight, e.brokenFloes ?? [], e.caverns?.seals ?? []);
            for (const [k, hz] of CRYSTAL_HZ.entries()) audio.bell({ t: k * 0.18, freq: hz, gain: 0.16, decay: 2.4, bus: 'sfx' });
            grant(notable('fragment', 'The ice answers', 'The crystal caverns', 'The kin’s song opens the way into the ice.', 'choir'));
            hud.toast('You sing the kin’s song into the ice, and the ice sings it back, louder, until the seal rings itself apart.', 'big');
          },
        };
      else rideInfo = 'A wall of clear, ringing ice. Something behind it hums, too faint to answer. The kin might know it.';
    }
    // Biome 5: the landing beacon, floating in the third plume's crater: the Petrel hops you back to the hab.
    if (e.built.includes('beacon') && near(BEACON_AT.x, BEACON_AT.y, 170))
      act = {
        key: 'hop-hab',
        label: `Signal the Petrel: hop back to the hab (${HOP_COST.brine} brine salt for fuel)`,
        seconds: 0.8,
        done: () => hopTo('hab'),
      };
    // The crystal gate (the resonator): the hab and the caverns' Hall of Echoes.
    if (e.built.includes('resonator'))
      for (const [from, to] of [
        [CRYSTAL_GATE.hab, CRYSTAL_GATE.hall],
        [CRYSTAL_GATE.hall, CRYSTAL_GATE.hab],
      ] as const)
        if (near(from.x, from.y, 110))
          act = {
            key: `crystal-gate-${from === CRYSTAL_GATE.hab ? 'hab' : 'hall'}`,
            label: from === CRYSTAL_GATE.hab ? 'Step through the crystal gate (to the caverns)' : 'Step through the crystal gate (to the hab)',
            seconds: 0.8,
            done: () => {
              const dx = to.x + 130;
              if (ray.riding) {
                ray.x = dx;
                ray.y = to.y;
              } else {
                diver.x = dx;
                diver.y = to.y;
              }
              camCX = dx;
              camCY = to.y;
              for (const [k, hz] of CRYSTAL_HZ.entries()) audio.bell({ t: k * 0.08, freq: hz * 2, gain: 0.1, decay: 1.8, bus: 'sfx' });
              hud.toast('The crystal sings one long note, and the note carries you.', 'big');
            },
          };
    // Phase 2: ride your ray up to a wild one in the floe field, with the pen built, and they court.
    if (!act && ray.riding && e.built.includes('pen') && !ray.calf && at.x > WILD_RAYS.x0 && at.x < WILD_RAYS.x1) {
      const w = europaScene.nearestWildRay(at.x, at.y);
      if (w && w.d < 320)
        act = {
          key: 'court',
          label: 'Let your ray court the wild one',
          seconds: 2,
          done: () => {
            const why = courtRays(save);
            if (why) return hud.toast(why, 'warn');
            grant(notable('egg', 'The rays court', 'An egg case', 'The two rays circle each other, slowly, for a long time. Back at the hab, an egg case has appeared in the ray pen.', 'life'));
            persist();
          },
        };
    }
    // The cold tank's young (Colin, Nov 28, 2026: caught in the specimen jar, like on Earth).
    if (!act) {
      for (const y of YOUNG_SPOTS) {
        if (!youngPresent(save, y) || Math.hypot(at.x - y.x, at.y - y.y) > (ray.riding ? 150 : 90)) continue;
        const name = EU_CREATURES[y.species].name.toLowerCase();
        act = {
          key: `young-${y.id}`,
          label: `Catch the young ${name}`,
          seconds: 1.2,
          done: () => {
            const why = catchYoung(save, y);
            if (why) return hud.toast(why, 'warn');
            grant(notable('jar', 'Specimen caught', `Young ${name}`, `Safe in the specimen jar: take it to the ${isWarm(y.species) ? 'warm' : 'cold'} tank at the hab.`, 'life'));
            sound.find('bag');
            persist();
          },
        };
        break;
      }
    }
    let bestSpot: (typeof EUROPA_SPOTS)[number] | null = null;
    let bestD = ray.riding ? 160 : 90;
    for (const sp of EUROPA_SPOTS) {
      const d = Math.hypot(at.x - sp.x, at.y - sp.y);
      if (d < bestD && isPresent(save, sp)) {
        bestD = d;
        bestSpot = sp;
      }
    }
    if (bestSpot && ray.riding && !hasRayGear(save, 'saddle')) {
      rideInfo = 'Get off to gather (a saddle with a pouch would let you gather from its back)';
      bestSpot = null;
    }
    if (bestSpot && !euBagHasRoom(save, bestSpot.kind)) {
      // Colin, Nov 28, 2026: carried like on Earth, so a full bag means a trip to the hab.
      rideInfo = `Your bag is full (${Math.round(carriedKg(save))} kg): unload at the hab`;
      bestSpot = null;
    }
    if (bestSpot && !act) {
      const sp = bestSpot;
      const m = EUROPA_MAT[sp.kind];
      act = {
        key: `spot-${sp.id}`,
        label: `Gather ${m.name.toLowerCase()}`,
        seconds: m.effort,
        done: () => {
          if (takeSpot(save, sp)) {
            europaScene.collectSpot(sp.id, at.x, at.y);
            drone.cheer();
            hud.toast(`+1 ${m.name} in your bag (unload it at the hab)`, 'item');
            sound.find('bag');
            refreshEuropaHud();
          }
        },
      };
    }
    if (ray.riding && !act) act = { key: 'ray-off', label: 'Slide off your floe ray', seconds: 0.5, done: () => dismountRay() };
    // Touch has no Board button out here: calling the ray from afar is a hold of Collect when nothing else is in reach.
    if (!ray.riding && !act && trusted && !rayRt.calling && Math.hypot(diver.x - ray.x, diver.y - ray.y) > 320)
      act = {
        key: 'ray-call',
        label: 'Call your floe ray',
        seconds: 0.6,
        done: () => callRay(),
      };
    if (act && act.key !== euHold.key) euHold = { key: act.key, progress: 0 };
    // Getting on, off or calling takes a fresh press: one long hold used to flip Kestrel on and off the ray.
    if (!s.collect) euRayHeld = false;
    const gatheringNow = !!(act && inControl && s.collect && !(euRayHeld && RAY_HOLDS.has(act.key)) && (ray.riding || Math.hypot(diver.vx, diver.vy) < 90));
    const isGatherSpot = !!(gatheringNow && bestSpot && act?.key === `spot-${bestSpot.id}`);
    diver.working = !ray.riding && isGatherSpot && bestSpot ? { x: bestSpot.x, y: bestSpot.y } : null;
    gatherHold = !ray.riding && inControl && s.collect && !!bestSpot && act?.key === `spot-${bestSpot.id}`;
    holdAirNote(gatherHold, act?.seconds ?? 2, breathing);
    if (gatheringNow && act) {
      euHold.progress += dt / act.seconds;
      if (euHold.progress >= 1) {
        euHold = { key: '', progress: 0 };
        diver.working = null;
        // (After anything: gathering from the saddle must not slide into getting off.)
        euRayHeld = true;
        act.done();
        persist();
      }
    } else euHold.progress = Math.max(0, euHold.progress - dt);

    // Hold Scan: Europa's creatures and places go in its own log.
    let scanTarget: { key: string; name: string; text: string } | null = null;
    const c = europaScene.nearestCreature(diver.x, diver.y, 200);
    const krillNear = [9250, 10250, 11500, 12300].some((x) => near(x, 160, 320));
    if (!e.scans.includes('floeray') && Math.hypot(diver.x - ray.x, diver.y - ray.y) < 300 && !ray.riding)
      scanTarget = { key: 'floeray', name: EUROPA_CREATURES.floeray.name, text: EUROPA_CREATURES.floeray.text };
    else if (krillNear && !e.scans.includes('krill')) scanTarget = { key: 'krill', name: EUROPA_CREATURES.krill.name, text: EUROPA_CREATURES.krill.text };
    else if (c && !e.scans.includes(c.species)) scanTarget = { key: c.species, name: EUROPA_CREATURES[c.species].name, text: EUROPA_CREATURES[c.species].text };
    else if (!e.scans.includes('eu_brine') && BRINE_POOLS.some((p) => near(p.x, floorY(p.x) - 30, 260))) scanTarget = { key: 'eu_brine', ...EUROPA_LOG.eu_brine };
    else if (!e.scans.includes('eu_wall') && diver.x > ICE_WALL_X - 380) scanTarget = { key: 'eu_wall', ...EUROPA_LOG.eu_wall };
    // P05: the same look-and-reach Earth scans use, aimed at Europa's local target (read next frame).
    euLook = null;
    if (scanTarget) {
      const k = scanTarget.key;
      const pool = k === 'eu_brine' ? BRINE_POOLS.find((p) => near(p.x, floorY(p.x) - 30, 260)) : undefined;
      const krillX = k === 'krill' ? [9250, 10250, 11500, 12300].find((x) => near(x, 160, 320)) : undefined;
      const spot = k === 'floeray' ? ray : c && k === c.species ? c : pool ? { x: pool.x, y: floorY(pool.x) - 30 }
        : krillX !== undefined ? { x: krillX, y: 160 } : k === 'eu_wall' ? { x: ICE_WALL_X, y: diver.y } : null;
      if (spot) euLook = { id: k, x: spot.x, y: spot.y };
    }
    if (scanTarget && scanTarget.key !== euScan.key) euScan = { key: scanTarget.key, progress: 0 };
    if (scanTarget && inControl && s.scan) {
      euScan.progress += dt / 1.4;
      if (euScan.progress >= 1) {
        e.scans.push(scanTarget.key);
        euScan = { key: '', progress: 0 };
        sound.clip();
        hud.showReading(scanTarget.name, scanTarget.text, 'Kept in the Petrel’s Europa log.');
        persist();
      }
    }

    if (paused) hud.setCollect(null, 0);
    else if (scanTarget && s.scan) hud.setCollect(`Scanning: ${scanTarget.name}`, euScan.progress);
    else if (act) hud.setCollect(act.label, euHold.progress);
    else if (rideInfo) hud.setCollect(rideInfo, 0, false, true);
    else if (scanTarget) hud.setCollect(`Hold Scan: ${scanTarget.name}`, 0, false, true);
    else hud.setCollect(null, 0);

    refreshEuropaHud();
    const hearX = inCaverns(at.x) || inWarmDeep(at.x, at.y) ? SANCTUM.heart.x : at.x > FLOE_X0 ? 3500 : -1200;
    const hearY = Math.max(60, Math.min(3600, at.y + 300));
    // Drive Europa ambient music, underwater swim/exhale audio & gathering work sounds.
    sound.update({
      dt,
      x: hearX,
      y: hearY,
      depthM: breathing && atSurface ? 0 : depthM,
      surfaced: atSurface,
      aboard: false,
      inDome: false,
      blackout: blackoutDark(),
      panel: paused ? 'read' : '',
      // (KD-1 is placed by its real distance from him: the x and y above only pick the music.)
      speed: Math.hypot(ray.riding ? rayRt.vx : diver.vx, ray.riding ? rayRt.vy : diver.vy),
      boosting: !ray.riding && diver.boosting,
        thruster: save.kit.thruster,
        finSide: diver.strokeWake.side,
        finPower: ray.riding ? 0 : diver.strokeWake.strength,
        flowSpeed: ray.riding ? undefined : Math.hypot(diver.vx - diver.current.x, diver.vy - diver.current.y),
      lampOn: diver.lampOn,
      lowAir: breathing || blackout > 0 ? 0 : Math.max(0, 1 - save.oxygen / Math.max(1, maxO2 * 0.25)),
      freeAir: breathing,
      work: isGatherSpot ? 'ore' : null,
      workX: at.x,
      workProgress: euHold.progress,
      indoors: null,
      scanning: scanTarget && inControl && s.scan && euScan.progress > 0 ? euScan.progress : null,
      drone: { x: hearX + drone.x - at.x, y: hearY + drone.y - at.y, welding: drone.weldingSub },
      presses: [],
      feeders: [],
      sub: null,
      splash: diver.splash,
      exhale: !ray.riding && diver.exhale,
      surge: 0,
      inAir: breathing && atSurface,
      race: 0,
      suit: save.suit,
    });
    euSaveClock += dt;
    if (euSaveClock > 15) {
      euSaveClock = 0;
      persist();
    }
  }

  /**
   * Which painted rooms should be held: each kind's, when Kestrel is inside the base, blacking out
   * (he may wake there) or within about 20 m of one; dropped once every one is 40 m away.
   */
  function roomArtFrame(dt: number): void {
    const atHome = inside === 'base' || (blackout > 0 && !onEuropa);
    for (const kind of roomArt.ROOM_ART_KINDS) {
      let nearest = Infinity;
      for (const p of layout.pieces) {
        if (paintedKindOf(p) !== kind || onEuropa) continue;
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
    if (site === 'engine' || onEuropa) return 'far';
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
    combat = peacefulGunHooks();
    interior.enter(level.map, { breakers: [], taken: [] }, baseHooks, { combat });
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
          'big',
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
    interior.walker.guard = interior.walker.aiming = 0;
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
  function peekOut(kind: 'care' | 'station' | 'dock' | 'build', id: number | null, select: number | null = null): void {
    const w = interior.walker;
    peek = { kind, id, select, x: w.x, y: w.y, face: w.face,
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
    if (menus.paused || intro.active || blackout > 0 || boarding || hud.reading || zoneMap.open || contact.active || resonatorBar.open || padNav.active) return 'none';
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
      dart: hasGear(save, 'dart') && !aboard,
      haul: onEuropa ? outside : !!save.kit.carrier,
      release: outside && !aboard ? jarReleaseLabel() : null,
      sonar: hasGear(save, 'sonar') && !aboard,
      sing: outside && !aboard && canSingResonator(save),
      lights: aboard ? mods.includes('lights') : true,
      brace: false,
      boots: !outside || aboard || !hasGear(save, 'boots') ? null : bootsNear ? 'offer' : 'own',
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
    hud.toast(`The lode cracks open: +${parts.join(', +')}.${left ? ' The bag could not hold the rest.' : ''} It will seal over again in about ${Math.round(LODE_REGROW / 60)} minutes.`, first ? 'big' : 'item');
    if (first) hud.toast(l.note, 'scan');
    persist();
  }

  /** What Kestrel carries in his hands and on his suit, on either world: the boots button, flares, the stun dart and the Echo visor (its marks are returned). */
  function handGear(s: typeof input.state, live: boolean, free: boolean): { x: number; y: number; teal?: boolean; young?: boolean }[] {
    // Phase 17b: the Boots button shows once the boots are built, and stays lit while they are clamped.
    bootsBtn.hidden = !free || !hasGear(save, 'boots');
    if (bootsBtn.classList.contains('on') !== diver.clamped) {
      bootsBtn.classList.toggle('on', diver.clamped);
      bootsBtn.setAttribute('aria-pressed', String(diver.clamped));
    }
    flareBtn.hidden = !free || !hasGear(save, 'flare');
    dartBtn.hidden = !free || !hasGear(save, 'dart');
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
    // Stun dart (X, RT, or the dart button): the nearest predator ahead, sharing the sonar's cooldown.
    if (s.dart && live && hasGear(save, 'dart')) {
      if (time - sonarAt < 6) hud.toast(`The harpoon is recharging (${Math.ceil(6 - (time - sonarAt))} s)`, 'warn');
      else {
        const lp = diver.lampPose();
        let best: { x: number; y: number; hit: () => boolean } | null = null;
        let bd = 700;
        // (Europa has no predators yet: there it flies wide, and recharges as any miss does.)
        for (const p of onEuropa ? [] : [...lurkers.list, ...hunters.list]) {
          const { x, y } = 'head' in p ? p.head() : p;
          const dx = x - diver.x;
          const d = Math.hypot(dx, y - diver.y);
          if (dx * diver.facing > -60 && d < bd) {
            bd = d;
            best = { x, y, hit: () => p.scare() };
          }
        }
        sonarAt = time;
        const b = best as { x: number; y: number; hit: () => boolean } | null;
        if (b) {
          gearFx.fireDart(lp.x, lp.y, b.x, b.y);
          const stunned = b.hit();
          sound.dart(true);
          hud.toast(stunned ? 'The dart strikes: the predator jerks away into the dark.' : 'The dart strikes, but it was already retreating.');
        } else {
          gearFx.fireDart(lp.x, lp.y, lp.x + diver.facing * 520, lp.y);
          sound.dart(false);
          sonarAt = time - 4.5; // a miss recharges quicker
        }
      }
    }
    // Marks: the Echo visor (materials and young, about 20 m) and, in gearFrame, the sonar dome (materials, about 25 m).
    if (!hasGear(save, 'visor') || interior.active) return [];
    const close = (p: { x: number; y: number }) => Math.hypot(p.x - diver.x, p.y - diver.y) < 1500;
    const [loose, young] = onEuropa
      ? [EUROPA_SPOTS.filter((p) => isPresent(save, p)), YOUNG_SPOTS.filter((y) => youngPresent(save, y))]
      : [pickups.materials(), wildlife.youngSpots()];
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
            tractorBeam = { x0: sub.x + sub.face * 98, y0: sub.y + 24, x1: b.x, y1: b.y };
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
            hud.toast('The drill breaks through! Behind the seam, a sealed grotto: glowing blooms that never saw a lamp, vent ore, and an Echo whorl.', 'big');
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
  const shootBtn = document.getElementById('btn-shoot') as HTMLButtonElement;
  const dartBtn = document.getElementById('btn-dart') as HTMLButtonElement;
  const FIND_NOTE = 'Kept in your scanner log.';
  function interiorFrame(dt: number, deltaMS: number): void {
    // The full-screen tank, care and the other panels own the pointer while they are open, as in the
    // water (Colin, Nov 29, 2026: after feeding in the Great Creature case on a phone, the stick was stuck).
    input.suspended = padNav.active || petrelPanel.open || care.active || sanctuary.active || dockUI.active || station.active || garden.active || hatchPanel.active || build.active;
    input.update();
    const s = input.state;
    if (s.kit && !padNav.active && !menus.paused) fieldKit.toggle();
    const paused = hud.reading || zoneMap.open || finale.active;
    // The interior reads her state straight from the save, so they never drift apart.
    if (inside === 'corvina') interior.syncState(save.corvina.breakers, save.corvina.taken ?? []);
    if (inside === 'fulmar') interior.syncState(save.fulmar.breakers, [...save.fulmar.taken, ...fulmarVisitTaken]);
    if (inside === 'sanctum') interior.syncState([], save.sanctum.taken);
    if (inside === 'engine') interior.syncState([], [...(save.corvina.engine ??= { taken: [] }).taken, ...engineVisitTaken]);
    // Phase 19: the fight. Shoot fires the Rivet driver (RD-2 fires full-auto while held).
    if (combat) {
      combat.armed = hasGear(save, 'rivet');
      combat.rapid = hasGear(save, 'rivet2');
      if ((s.shoot || (combat.rapid && s.shootHeld)) && !paused && knockout === 0) combat.shoot();
    }
    shootBtn.hidden = !((inside === 'engine' || inside === 'fulmar' || inside === 'corvina' || inside === 'base') && hasGear(save, 'rivet'));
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
    const frozen = care.active || sanctuary.active || garden.active || hatchPanel.active || station.active || petrelPanel.open || contact.active || knockout > 0 || !!poolBoard;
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
      // Phase 19: in a fight the suit seals itself once the machines have been quiet a few seconds.
      else if (combat && knockout === 0) save.suit = mendSuit(save.suit, Math.min(suitCalm, combat.field.calm), dt);
      else if (suitCalm > 8) save.suit = Math.min(1, save.suit + dt * 0.012);
      if (inside === 'base') {
        const o = baseOutside();
        simBase(dt, { x: o.x, y: o.y, face: 1, speed: 0, repairing: false, aboard: false });
      }
    }
    // Phase 19: blacking out in the fight. Fade to dark, wake by the last safe lamp with everything, fade back in.
    if (knockout > 0 && !paused) {
      knockout += dt;
      const dark = knockout < 0.9 ? knockout / 0.9 : knockout < 2.4 ? 1 : Math.max(0, 1 - (knockout - 2.4) / 1);
      if (knockout >= 0.9 && !knockedWoke && combat) {
        knockedWoke = true;
        const at = combat.wake();
        interior.place(at.x, at.y, 1);
        interior.walker.guard = 0;
        save.suit = Math.max(save.suit, WAKE_SUIT);
        suitCalm = 0;
      }
      hud.setBlackout(dark, knockedWoke ? 'Your suit gave way and you blacked out. You wake by the safe lamp, with everything you carry.' : '');
      if (knockout >= 3.4) {
        knockout = 0;
        hud.setBlackout(0, '');
        persist();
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
          hud.toast('The heavy dogs slam back and the seaward bulkhead swings wide — you burst out onto the wreck shelf! This lower entrance stays open from now on.', 'big');
        }
        exitCorvina(true);
        return;
      } else if (e.type === 'door' && e.ch === 'W' && inside === 'fulmar') {
        const firstOpen = !save.fulmarEscape;
        save.fulmarEscape = true;
        if (firstOpen) {
          drone.cheer();
          grant(notable('gear', 'Shortcut opened', 'East hydrophone hatch', 'Fast deep-floor shortcut beside the Sanctum.'));
          hud.toast('The east hydrophone hatch grinds open onto the deep trench floor — a fast way back in and out of the Fulmar!', 'big');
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
          hud.toast(`Salvage crate: ${lootText} sent to base storage.`, 'big');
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
          hud.toast("The keeper's hoard: everything its machines scraped off the ship for years. 4 brass fittings, 4 copper, 3 quartz and 2 hull plating.", 'big');
        }
        persist();
      } else if (e.type === 'find' && inside === 'sanctum') {
        if (e.id === '1') {
          grant(notable('fragment', 'Song-lock opened', 'The heart', '', 'choir'));
          hud.toast('The resonator sings, the lens of light sings back, and the song-lock folds itself away.', 'big');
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
          hud.toast(`Deep salvage crate: ${lootText} sent to base storage.`, 'big');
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
              "Sealed in an emergency cylinder beside the Fulmar's airlock: duplicate Kestrel fleet drawings for the RD-1 Rivet Driver and its fold-out guard plate.\n\nA grease-pencil warning on the lid reads: \"Lower reactor & turbine decks overrun by maintenance drones and striders. Do NOT descend without a Rivet driver. Build one at your station first.\"",
              'Learned: a Workshop can build it.',
            );
          } else {
            save.stored.brass = (save.stored.brass ?? 0) + 2;
            save.stored.plate = (save.stored.plate ?? 0) + 1;
            hud.refreshInventory();
            hud.toast('Airlock countermeasure locker: 2 brass fittings and 1 hull plating sent to base storage.', 'big');
          }
        } else {
          save.bag.ore += 3;
          save.bag.brass += 2;
          save.bag.bloom += 1;
          hud.refreshInventory();
          hud.toast('A supply locker: 3 vent ore, 2 brass fittings, and a glowing bloom pressed in a jar.', 'big');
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
          // Phase 19: the Rivet driver drawings, beside the welded engine room door.
          if (!save.blueprints.includes('rivet') && !hasGear(save, 'rivet')) takeFind('rivetplans');
          hud.showReading(
            "The bosun's locker",
            "Oilcloth drawings stamped HULL KEEPER COUNTERMEASURE: a rivet driver that straps to the forearm, grown from a harpoon's barrel, with a guard plate that folds out to brace behind. Pencilled on the back: \"For when the keeper's machines take a diver for fouling. The engine room door is welded. Don't open it without one of these.\"",
            'Learned: a Workshop can build it.',
          );
        } else {
          save.bag.brass += 3;
          save.bag.plate += 2;
          hud.refreshInventory();
          hud.toast('A salvage crate: 3 brass fittings and 2 hull plating, still dry.', 'big');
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
    hud.setCollect(frozen ? null : interior.label, frozen ? 0 : interior.progress, interior.label === 'Fire the grapple', interior.labelInfo);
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
    ['opened the hab console', europaPanel, 'show'],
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
    finale: () => finale,
    enterHeart: () => enterHeart(),
    hopTo: (d: 'hab' | 'beacon') => hopTo(d),
    enterEuropaBase,
    exitEuropaBase,
    euHooks: () => euHooks,
    interiorRef: () => interior,
    crystals: () => CRYSTALS,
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
    // Beyond Earth: Europa (for checks).
    europaScene,
    youngSpots: YOUNG_SPOTS,
    coldTankView,
    europaPanel,
    voyage,
    loadEuropaArt,
    kinSong,
    resonatorBar,
    enterEuropa: () => enterEuropa(false),
    exitEuropa: () => exitEuropa(),
    startVoyage: (k: VoyageKind) => startVoyage(k),
    onEuropa: () => onEuropa,
  };
  // A save made on Europa starts there.
  if (save.europa?.here) enterEuropa(false);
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
