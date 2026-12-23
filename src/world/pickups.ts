import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { mulberry32, WORLD_SEED } from '../rng';
import { isSolid, CREVICE_X, caveBottom, groundY, WALL_NOOK, WORLD_H, SEAM, seam } from './terrain';
import { WhorlArt } from './whorl';
import { MATERIALS, MaterialId, ReefMaterial, regrowSeconds, SaveData, DroppedBag } from '../game/state';
import { regrowAt } from '../game/sea';
import { splitDropped } from '../game/bag';
import type { PointLight } from './scenery';
import { getPropArt, type PickupArtKey } from '../art/propArt';
import { COLLECT_REACH, COLLECT_STILL_SPEED, inCollectReach } from '../game/reach';

/**
 * Things the diver collects:
 *  - materials (scrap metal, copper, quartz, kelp fibre). These take work
 *    (Colin's feedback after milestone 2): stop next to one and hold Collect
 *    while the diver chips, pries, digs or cuts it free. They grow back after
 *    10 minutes of play time, a timer that carries on through blackouts and
 *    across closing the app.
 *  - hidden air tank upgrades, picked up by swimming into them,
 *  - the sample bag dropped after blacking out, also picked up by touch.
 * Every pickup has a fixed place, so the world is the same on every play.
 */

const worldRand = mulberry32(WORLD_SEED ^ 0x9e11);
const starterRand = mulberry32(WORLD_SEED ^ 0x5c10);
let rand = worldRand;
const R =(a: number, b: number) => a + rand() * (b - a);

/** The first solid y at x, searching down from `from`. */
function surfaceAt(x: number, from = 0): number {
  for (let y = from; y < WORLD_H; y += 2) if (isSolid(x, y)) return y;
  return WORLD_H;
}

interface Spot {
  id: string;
  kind: ReefMaterial | 'tank' | 'whorl' | KitFind;
  x: number;
  y: number;
  /** P10c starter deposits: drawn from their own random stream so the world's draws stay put. */
  starter?: true;
}

/** Kit found out in the world (Colin, before milestone 11): the specimen jar and the hip thrusters. */
export type KitFind = 'jar' | 'thruster' | 'thruster2' | 'carrier';
function isKit(k: Spot['kind']): k is KitFind {
  return k === 'jar' || k === 'thruster' || k === 'thruster2' || k === 'carrier';
}
/** Has this kit find been picked up? */
export function kitFound(save: SaveData, k: KitFind): boolean {
  if (k === 'carrier') return !!save.kit.carrier;
  return k === 'jar' ? save.kit.jar : save.kit.thruster >= (k === 'thruster' ? 1 : 2);
}

const SPOTS: Spot[] = (() => {
  const s: Spot[] = [];
  const add = (kind: ReefMaterial, xs: (number | [number, number])[]) =>
    xs.forEach((p, i) => {
      const [x, from] = Array.isArray(p) ? p : [p, 0];
      s.push({ id: `${kind}-${i}`, kind, x, y: surfaceAt(x, from) - (kind === 'quartz' ? 3 : 5) });
    });
  // Scarcer after milestone 4 (Colin: "I seem to have more than I need"), so
  // kept creatures, which make materials, matter more. 39 spots became 28.
  // Four more after milestone 7b (Colin: early scrap was too slow), appended so
  // saved ids (scrap-0 … scrap-7) keep their places.
  // The grotto's scrap and copper sit well clear of the glowfin egg clutches (6040, 6390) after
  // the terrain pass (Colin: a nodule right beside the eggs was hard to take).
  add('scrap', [3960, 4040, 4210, 4290, 4930, 7420, [6215, 760], 2890, 2050, 3620, 5600, 6560]);
  add('copper', [520, 1260, 2660, 3400, 4460, 7120, [5860, 760]]);
  // quartz-0 moved from the old west wall (now the basin) to the top of the cliff.
  add('quartz', [372, 2220, 3140, 4720, 5310, 6020, 6420]);
  add('fibre', [1650, 1910, 2560, 3300, 6960, 7900]);
  s.push({ id: 'tank-grotto', kind: 'tank', x: 6720, y: surfaceAt(6720, 760) - 12 });
  s.push({ id: 'tank-crevice', kind: 'tank', x: CREVICE_X, y: surfaceAt(CREVICE_X) - 12 });
  // Echo whorls (milestone 5): rare, glowing in the Choir's colours. One in
  // the nook in the basin's west wall, one just inside the dark cave mouth.
  s.push({ id: 'whorl-nook', kind: 'whorl', x: WALL_NOOK.x, y: groundY(WALL_NOOK.x) - 9 });
  s.push({ id: 'whorl-cave', kind: 'whorl', x: 8660, y: caveBottom(8660) - 9 });
  // Milestone 7: the kelp forest. Resin beside giant kelp holdfasts, lumen
  // moss on shaded rock (the outcrops and the foot of the east wall), and a
  // little wreckage the tinker crabs have been picking at.
  // After milestone 12 (Colin): resin is scarce in the wild (5 spots, 20 minutes to regrow), so the Kelp farm's resin crop matters.
  add('resin', [10300, 10990, 11720, 13330, 9930]);
  add('moss', [11080, 12880, 13980, 14720, 10920, [15720, 1100], [15880, 1100], [17270, 1320]]);
  s.push({ id: 'scrap-f0', kind: 'scrap', x: 12160, y: surfaceAt(12160) - 5 });
  s.push({ id: 'scrap-f1', kind: 'scrap', x: 13560, y: surfaceAt(13560) - 5 });
  // An air tank hidden at the mouth of the kelp caves.
  s.push({ id: 'tank-forest', kind: 'tank', x: 14860, y: surfaceAt(14860, 1100) - 12 });
  // Milestone 8: brass fittings on the wreck shelf. Two lie in front of lurker dens, on purpose.
  add('brass', [22480, 23000, 23300, 24050, 24400, 25000, 25460, 26300]);
  // Milestone 9: glowing blooms and an Echo whorl in the hidden grotto
  // past the lightless passage. Only a grown glowfin's light gets you there.
  add('bloom', [[16250, 1600], [16430, 1600], [16590, 1600]]);
  s.push({ id: 'whorl-grotto', kind: 'whorl', x: 16330, y: surfaceAt(16330, 1600) - 9 });
  // Milestone 10: vent ore on the trench's ledges (most on the vent field), and glowing blooms
  // in the dark of the cleft and the trench floor.
  add('ore', [28620, 29080, 29540, 29760, 30010, 30250, 30430, [29150, 3990]]);
  s.push({ id: 'bloom-cleft', kind: 'bloom', x: 28810, y: surfaceAt(28810, 3960) - 5 });
  s.push({ id: 'bloom-floor0', kind: 'bloom', x: 30860, y: surfaceAt(30860, 6000) - 5 });
  // (Milestone 11: moved west from 32380, where the sanctum's door is now: a material in reach takes Collect first.)
  s.push({ id: 'bloom-floor1', kind: 'bloom', x: 31120, y: surfaceAt(31120, 6000) - 5 });
  // Milestone 7 part 2: the fourth, behind the kelp wall in the caves (the cutter torch opens it).
  s.push({ id: 'tank-kwall', kind: 'tank', x: 15545, y: surfaceAt(15545, 1500) - 12 });
  // The kit, found piece by piece (Colin, before milestone 11). Appended last so the
  // random draws for everything above stay the same.
  // The specimen jar: dropped by the old anchor in the coral garden, before the first creatures.
  s.push({ id: 'kit-jar', kind: 'jar', x: 2770, y: surfaceAt(2770) - 6 });
  // The TH-1 hip thruster: in the sand at the foot of the survey beacon, at the drop-off.
  s.push({ id: 'kit-thruster', kind: 'thruster', x: 5090, y: surfaceAt(5090) - 7 });
  // The TH-2 thruster head (a bigger boost): deep in the kelp forest, by a holdfast.
  s.push({ id: 'kit-thruster2', kind: 'thruster2', x: 13760, y: surfaceAt(13760) - 8 });
  // After milestone 12: the sealed grotto behind the drill seam (hidden until it is bored open).
  const floorOf = (x: number) => SEAM.room.y + SEAM.room.ry * Math.sqrt(Math.max(0, 1 - ((x - SEAM.room.x) / SEAM.room.rx) ** 2));
  s.push({ id: 'seam-bloom-0', kind: 'bloom', x: 26760, y: floorOf(26760) - 8 });
  s.push({ id: 'seam-bloom-1', kind: 'bloom', x: 26965, y: floorOf(26965) - 8 });
  s.push({ id: 'seam-ore-0', kind: 'ore', x: 26860, y: floorOf(26860) - 6 });
  s.push({ id: 'seam-ore-1', kind: 'ore', x: 27040, y: floorOf(27040) - 6 });
  s.push({ id: 'whorl-seam', kind: 'whorl', x: 26690, y: floorOf(26690) - 9 });
  // After the line-drag pass (Colin: copper was the early-game bottleneck): three more nodules on
  // the flat floor at the bottom of the basin's west side, between the foot of the western slope
  // (x -2196) and the first sand mound. Appended last so earlier ids and random draws keep their places.
  for (const [i, x] of [-2110, -1930, -1720].entries()) s.push({ id: `copper-b${i}`, kind: 'copper', x, y: groundY(x) - 5 });
  // KD-1's cargo cradle (Colin, after milestone 12): a Kestrel survey crate's drone cradle, lost in the
  // kelp forest between the wreckage the tinker crabs pick at (12160) and the moss at 12880.
  s.push({ id: 'kit-carrier', kind: 'carrier', x: 12500, y: surfaceAt(12500) - 7 });
  // P10c: Kestrel debris around the build basin, so the first dome and turbine can be gathered near home
  // (before, the nearest scrap was 49 m east and fibre 44 m). Appended last, with their own random stream
  // (see the constructor), so earlier ids, places and draws stay the same.
  for (const [id, kind, x] of [['scrap-k0', 'scrap', -2390], ['scrap-k1', 'scrap', -1060], ['quartz-k0', 'quartz', -560], ['fibre-k0', 'fibre', -200]] as const)
    s.push({ id, kind, x, y: groundY(x) - (kind === 'quartz' ? 3 : 5), starter: true });
  return s;
})();

// ---- Drawing (all code-drawn, small and weathered) ----

function drawScrap(g: Graphics): void {
  const pts = [-11, -3, -4, -7, 9, -5, 12, 2, 4, 6, -9, 4];
  g.poly(pts).fill({ color: 0x6a5a4c });
  g.poly([-11, -3, -4, -7, 9, -5, 8, -3, -4, -5, -10, -1]).fill({ color: 0xa8a199, alpha: 0.35 });
  for (let i = 0; i < 4; i++) g.circle(R(-8, 8), R(-4, 3), R(1.5, 3)).fill({ color: 0x8a3a20, alpha: 0.7 });
  g.circle(-6, -2, 0.9).fill({ color: 0x2b2622 });
  g.circle(6, -1, 0.9).fill({ color: 0x2b2622 });
  g.moveTo(-10, 4).lineTo(-13, 7).stroke({ color: 0x4a3f36, width: 1.4 });
}

function drawCopper(g: Graphics): void {
  g.ellipse(0, 0, 9, 6).fill({ color: 0x5b4a3a });
  g.ellipse(5, -2, 6, 4.5).fill({ color: 0x6e5440 });
  for (let i = 0; i < 6; i++) g.circle(R(-7, 9), R(-5, 3), R(1.2, 2.6)).fill({ color: 0x5f9a72, alpha: 0.8 });
  g.ellipse(-2, -3, 3, 1.4).fill({ color: 0xd99a62, alpha: 0.7 });
}

function drawQuartz(g: Graphics): void {
  const prism = (x: number, h: number, w: number, lean: number) => {
    g.poly([x - w, 0, x - w + lean, -h, x + lean, -h - w, x + w + lean, -h, x + w, 0]).fill({ color: 0xe8ecdf, alpha: 0.85 });
    g.poly([x + lean, -h - w, x + w + lean, -h, x + w, 0, x, 0]).fill({ color: 0xa9b5ad, alpha: 0.6 });
    g.moveTo(x - w * 0.5, -1).lineTo(x - w * 0.5 + lean, -h + 1).stroke({ color: 0xffffff, width: 0.8, alpha: 0.8 });
  };
  prism(-5, 9, 2.6, -2);
  prism(4, 8, 2.4, 2.5);
  prism(0, 14, 3.2, 0.5);
  g.ellipse(0, 1, 10, 2.5).fill({ color: 0x4c5d61 });
}

function drawFibre(g: Graphics): void {
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i / 8 - 0.5) * 2.2;
    const l = R(8, 15);
    g.moveTo(0, 2).quadraticCurveTo(Math.cos(a) * l * 0.5 + R(-3, 3), Math.sin(a) * l * 0.6, Math.cos(a) * l, Math.sin(a) * l)
      .stroke({ color: i % 2 ? 0xc9a24a : 0xa4823a, width: 1.4, cap: 'round' });
  }
  g.ellipse(0, 2, 6, 3.5).fill({ color: 0x8a6d32 });
  g.ellipse(-1.5, 1, 2.5, 1.2).fill({ color: 0xe8cf86, alpha: 0.7 });
}

function drawTank(g: Graphics): void {
  // A small spare air cylinder in Kestrel yellow, lying on its side.
  g.roundRect(-16, -6, 30, 12, 6).fill({ color: 0xc29b45 });
  g.roundRect(-16, 1, 30, 5, 3).fill({ color: 0x8c6f31, alpha: 0.7 });
  g.roundRect(-14, -5, 26, 2.5, 1.2).fill({ color: 0xffffff, alpha: 0.25 });
  g.rect(-4, -6, 2, 12).fill({ color: 0x3b4448 });
  g.rect(14, -2.5, 4, 5).fill({ color: 0x8a9496 });
  g.circle(19.5, 0, 2.6).fill({ color: 0xa8402e });
  for (let i = 0; i < 3; i++) {
    const x = R(-12, 10);
    g.moveTo(x, -2).lineTo(x + R(-1, 1), R(2, 6)).stroke({ color: 0x8a3a20, width: 1, alpha: 0.6 });
  }
  for (let i = 0; i < 5; i++) g.circle(R(-15, 12), R(3, 6), R(1, 2)).fill({ color: 0x5e7a3c, alpha: 0.8 });
}

function drawJarFind(g: Graphics): void {
  // The specimen jar, on its side in the sand: glass, a chrome lid and its belt clip.
  g.ellipse(0, 6, 13, 3).fill({ color: 0x000000, alpha: 0.2 });
  g.roundRect(-10, -6, 18, 12, 4).fill({ color: 0x2e5a62, alpha: 0.6 });
  g.roundRect(-10, -6, 18, 12, 4).stroke({ color: 0xc8eef2, width: 1, alpha: 0.9 });
  g.rect(-8, -4, 12, 1.6).fill({ color: 0xffffff, alpha: 0.45 });
  g.roundRect(8, -7, 4, 14, 1.5).fill({ color: 0x4d5d77 });
  g.rect(8, -7, 1.2, 14).fill({ color: 0xd6e0ee, alpha: 0.7 });
  g.rect(-1, -6, 2, 12).fill({ color: 0xe0a02a, alpha: 0.8 });
  g.rect(12, -1.5, 5, 3).fill({ color: 0xb3302a });
}

/** KD-1's cargo cradle, lying in the sand: two yellow-ended steel rails with a folded net pouch. */
function drawCarrierFind(g: Graphics): void {
  g.ellipse(0, 7, 17, 3).fill({ color: 0x000000, alpha: 0.2 });
  g.moveTo(-11, 1).quadraticCurveTo(-12, 8, 0, 8).quadraticCurveTo(12, 8, 11, 1).closePath().fill({ color: 0x5a4a32, alpha: 0.9 });
  for (let k = -8; k <= 8; k += 4) g.moveTo(k, 1).lineTo(k * 0.8, 7.5).stroke({ color: 0xc9a24a, width: 0.8, alpha: 0.8 });
  g.roundRect(-14, -3, 28, 4, 2).fill({ color: 0x3b4448 });
  g.roundRect(-14, -3, 28, 1.4, 0.7).fill({ color: 0xffffff, alpha: 0.25 });
  g.roundRect(-16, -4.5, 5, 7, 1.5).fill({ color: 0xc49a42 });
  g.roundRect(11, -4.5, 5, 7, 1.5).fill({ color: 0xc49a42 });
  g.circle(-13.5, -1, 0.9).fill({ color: 0x1d2325 });
  g.circle(13.5, -1, 0.9).fill({ color: 0x1d2325 });
}

function drawThrusterFind(g: Graphics, mk2 = false): void {
  // A hip thruster, half buried: white housing, chrome mount and the lime nozzle.
  g.ellipse(0, 7, mk2 ? 20 : 16, 3).fill({ color: 0x000000, alpha: 0.2 });
  const w = mk2 ? 30 : 24;
  g.roundRect(-w / 2, -6, w, 12, 5).fill({ color: 0xd8dde0 });
  g.roundRect(-w / 2 + 2, -5, w - 4, 3, 1.5).fill({ color: 0xffffff, alpha: 0.6 });
  g.rect(-1, -6, 2, 12).fill({ color: 0x8e979c });
  g.roundRect(-w / 2 - 6, -4.5, 8, 9, 2).fill({ color: 0x2c3647 });
  g.circle(-w / 2 - 6, 0, 4).fill({ color: 0xc6f03a, alpha: 0.9 });
  if (mk2) {
    // TH-2: a second nozzle, lime fins and a brass ring.
    g.roundRect(-w / 2 - 4, -11, 7, 6, 2).fill({ color: 0x2c3647 });
    g.circle(-w / 2 - 4, -8, 2.6).fill({ color: 0xc6f03a, alpha: 0.9 });
    g.poly([w / 2 - 6, -6, w / 2 + 4, -12, w / 2 + 2, -6]).fill({ color: 0xc6f03a });
    g.poly([w / 2 - 6, 6, w / 2 + 4, 12, w / 2 + 2, 6]).fill({ color: 0xc6f03a });
    g.rect(4, -6, 3, 12).fill({ color: 0xc9a13a });
  }
}

function drawBag(g: Graphics): void {
  g.ellipse(0, 4, 13, 9).fill({ color: 0x4a4436 });
  g.ellipse(-3, 1, 7, 4).fill({ color: 0x6a624e, alpha: 0.8 });
  g.moveTo(-6, -4).quadraticCurveTo(0, -10, 6, -4).stroke({ color: 0x232524, width: 2 });
  g.rect(-9, 4, 18, 2).fill({ color: 0xa8402e });
  g.roundRect(8, -1, 5, 7, 1).fill({ color: 0xc29b45 });
}

function drawResin(g: Graphics): void {
  // A knot of holdfast root weeping amber resin.
  for (let i = 0; i < 6; i++) {
    const a = Math.PI + (i / 5) * Math.PI;
    g.moveTo(0, 0).lineTo(Math.cos(a) * 11, 3 + Math.sin(a) * -2).stroke({ color: 0x5a4a2a, width: 2.4, cap: 'round' });
  }
  g.ellipse(0, -2, 8, 5).fill({ color: 0x4e4026 });
  g.moveTo(-3, -9).bezierCurveTo(-7, -2, -6, 3, -1, 3).bezierCurveTo(4, 3, 5, -2, -3, -9).fill({ color: 0xc8862e, alpha: 0.92 });
  g.circle(4, -4, 2.6).fill({ color: 0xd89a3a, alpha: 0.9 });
  g.ellipse(-3, -2, 1.4, 2.4).fill({ color: 0xffe0a0, alpha: 0.6 });
}

/** Milestone 8: a green-crusted brass porthole ring and a valve wheel, half buried in silt. */
function drawBrass(g: Graphics): void {
  g.ellipse(0, 2, 14, 4).fill({ color: 0x4a4638, alpha: 0.8 });
  g.circle(-3, -5, 9).fill({ color: 0x9a7a2e });
  g.circle(-3, -5, 5.5).fill({ color: 0x223034 });
  g.circle(-3, -5, 9).stroke({ color: 0x6f9a80, width: 1.6, alpha: 0.7 });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    g.circle(-3 + Math.cos(a) * 7.3, -5 + Math.sin(a) * 7.3, 0.9).fill({ color: 0xe8c870 });
  }
  g.circle(8, -1, 4).stroke({ color: 0xa8822e, width: 1.8 });
  g.moveTo(4, -1).lineTo(12, -1).moveTo(8, -5).lineTo(8, 3).stroke({ color: 0xa8822e, width: 1.2 });
  g.circle(-6, -9, 1.5).fill({ color: 0xffe8a0, alpha: 0.6 });
}

function drawMoss(g: Graphics): void {
  g.ellipse(0, 1, 12, 4).fill({ color: 0x3e4e2a });
  for (let i = 0; i < 9; i++) g.circle(R(-10, 10), R(-5, 1), R(2.2, 4.2)).fill({ color: rand() < 0.5 ? 0x8aa84a : 0xa8c860 });
  for (let i = 0; i < 6; i++) g.circle(R(-9, 9), R(-6, 0), R(0.6, 1.1)).fill({ color: 0xf0f8b0 });
}

/** Milestone 9: a glowing bloom (only where no lamp has ever shone). Pale petals around a bright heart. */
function drawBloom(g: Graphics): void {
  g.moveTo(0, 2).quadraticCurveTo(-2, -6, 1, -12).stroke({ color: 0x6a7a4a, width: 1.4 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.ellipse(1 + Math.cos(a) * 4.5, -14 + Math.sin(a) * 3.2, 3.6, 2.2).fill({ color: i % 2 ? 0xf8f0d0 : 0xfff8e8, alpha: 0.9 });
  }
  g.circle(1, -14, 2.6).fill({ color: 0xfff2a0 });
  g.ellipse(-4, -2, 4, 1.6).fill({ color: 0x7a8a50 });
}

/** Milestone 10: a crust of vent ore: dark, knobbly, metallic, with warm cracks. */
function drawOre(g: Graphics): void {
  g.ellipse(0, 2, 13, 4).fill({ color: 0x2a2624, alpha: 0.8 });
  g.poly([-11, 1, -9, -6, -3, -10, 4, -9, 10, -4, 12, 1]).fill({ color: 0x3a3230 });
  for (let i = 0; i < 6; i++) g.circle(R(-8, 9), R(-8, 0), R(1.6, 3.4)).fill({ color: rand() < 0.5 ? 0x5a4a40 : 0x6a6058 });
  for (let i = 0; i < 4; i++) g.circle(R(-7, 8), R(-7, -1), R(0.6, 1.2)).fill({ color: 0xd8c890, alpha: 0.8 });
  g.moveTo(-4, -2).lineTo(-1, -6).lineTo(3, -4).stroke({ color: 0xff9a40, width: 1, alpha: 0.9 });
}

const DRAW: Record<Spot['kind'], (g: Graphics) => void> = {
  ore: drawOre,
  bloom: drawBloom,
  resin: drawResin,
  moss: drawMoss,
  brass: drawBrass,
  scrap: drawScrap,
  copper: drawCopper,
  quartz: drawQuartz,
  fibre: drawFibre,
  tank: drawTank,
  whorl: () => undefined,
  jar: drawJarFind,
  thruster: (g) => drawThrusterFind(g),
  thruster2: (g) => drawThrusterFind(g, true),
  carrier: drawCarrierFind,
};

interface Item {
  spot: Spot;
  view: Graphics;
  glint: Graphics;
  present: boolean;
  /** 0 while sitting still; counts up while being pulled in towards the diver. */
  pull: number;
  phase: number;
}

/** Seconds of work to free one of each material, and what the work is called. */
export const EFFORT: Record<ReefMaterial, { seconds: number; verb: string }> = {
  fibre: { seconds: 1.6, verb: 'Cut' },
  scrap: { seconds: 2.2, verb: 'Pry loose' },
  copper: { seconds: 2.6, verb: 'Dig out' },
  quartz: { seconds: 3.0, verb: 'Chip off' },
  resin: { seconds: 2.0, verb: 'Scrape off' },
  moss: { seconds: 1.4, verb: 'Peel off' },
  brass: { seconds: 2.6, verb: 'Unbolt' },
  bloom: { seconds: 1.8, verb: 'Ease up' },
  ore: { seconds: 3.2, verb: 'Chip off' },
};

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: number;
  r: number;
  spark: boolean;
}

export type PickupEvent =
  | { type: 'material'; kind: ReefMaterial; x: number; y: number }
  | { type: 'tank'; id: string }
  | { type: 'whorl'; id: string }
  | { type: 'kit'; what: KitFind }
  | BagEvent;
export type BagEvent = { type: 'bag'; items: Partial<Record<MaterialId, number>>; eu: NonNullable<DroppedBag['eu']>; left: number };

const total = (m: Partial<Record<string, number>>): number => Object.values(m).reduce<number>((a, b) => a + (b ?? 0), 0);

/** The sample bag a blackout leaves on the seabed, on either world: its amber light blinks, and swimming up to it picks it up. */
export class DroppedBagView {
  readonly view = new Graphics();
  readonly lamp = new Graphics();
  readonly halo = new Graphics();
  readonly light: PointLight = { x: 0, y: 0, radius: 160, intensity: 0, color: [1, 0.7, 0.3] };
  /** Where it lies, if there is one (for the off-screen marker). */
  pos: { x: number; y: number } | null = null;
  /** It was touched with a full bag: don't repeat the message until Kestrel swims off (P13k). */
  private blocked = false;

  constructor() {
    const { satchel } = getPropArt().kestrel;
    if (satchel) {
      this.view.ellipse(0, 6, 13, 3.2).fill({ color: 0x071214, alpha: 0.34 });
      const spr = new Sprite(satchel);
      spr.anchor.set(0.5, 0.85);
      spr.scale.set(26 / Math.max(1, satchel.width));
      spr.position.set(0, 6);
      this.view.addChild(spr);
    } else {
      drawBag(this.view);
    }
    this.lamp.circle(0, 0, 2.2).fill({ color: 0xffc070 });
    this.halo.circle(0, 0, 18).fill({ color: 0xffa040 });
  }

  /** `world` holds the bag: the save for Earth's, save.europa for Europa's. */
  update(time: number, dx: number, dy: number, save: SaveData, world: { dropped?: DroppedBag | null }): BagEvent | null {
    const bag = world.dropped;
    this.pos = bag ? { x: bag.x, y: bag.y } : null;
    this.view.visible = this.lamp.visible = this.halo.visible = !!bag;
    this.light.intensity = 0;
    if (!bag) return null;
    this.view.position.set(bag.x, bag.y);
    const blink = (time % 1.6) < 0.25 ? 1 : 0.25;
    this.lamp.position.set(bag.x + 10.5, bag.y + 1);
    this.halo.position.set(bag.x + 10.5, bag.y + 1);
    this.lamp.alpha = blink;
    this.halo.alpha = blink * 0.8;
    this.light.x = bag.x + 10;
    this.light.y = bag.y;
    this.light.intensity = blink * 0.7;
    const dist = Math.hypot(dx - bag.x, dy - bag.y);
    if (dist >= 48) {
      if (dist > 110) this.blocked = false;
      return null;
    }
    // P13k: only what fits comes up; the rest stays at the marker (and says so once per visit).
    const { taken, left, eu } = splitDropped(save, bag);
    const nLeft = total(left) + total(eu.left);
    if (total(taken) + total(eu.taken) === 0 && (nLeft === 0 || this.blocked)) return null;
    if (nLeft > 0) {
      bag.items = left;
      if (bag.eu) bag.eu = eu.left;
      this.blocked = true;
    } else world.dropped = null;
    return { type: 'bag', items: taken, eu: eu.taken, left: nLeft };
  }
}

export class Pickups {
  readonly view = new Container();
  readonly emissive = new Container();
  readonly glow = new Container();
  readonly lights: PointLight[] = [];

  private items: Item[] = [];
  readonly bag: DroppedBagView;
  private tankLights = new Map<string, PointLight>();
  private whorls = new Map<string, WhorlArt>();

  constructor() {
    const propArt = getPropArt();
    const paintedPickup = (kind: Spot['kind']): { tex: Texture; size: number; rot?: number } | null => {
      if (kind in propArt.pickups) {
        const tex = propArt.pickups[kind as PickupArtKey];
        if (tex) {
          const sizes: Record<PickupArtKey, number> = {
            scrap: 32, copper: 28, quartz: 28, fibre: 30, resin: 26, moss: 28, brass: 26, bloom: 30, ore: 30,
          };
          return { tex, size: sizes[kind as PickupArtKey] };
        }
      }
      if (kind === 'tank' && (propArt.kestrel.pack_single ?? propArt.kestrel.pack)) {
        return { tex: (propArt.kestrel.pack_single ?? propArt.kestrel.pack)!, size: 36 };
      }
      if (kind === 'jar' && propArt.kestrel.jar) {
        return { tex: propArt.kestrel.jar, size: 22, rot: 1.25 };
      }
      if (kind === 'thruster' && propArt.kestrel.thruster) {
        return { tex: propArt.kestrel.thruster, size: 30 };
      }
      if (kind === 'thruster2' && (propArt.kestrel.thruster_mk2 ?? propArt.kestrel.thruster)) {
        return { tex: (propArt.kestrel.thruster_mk2 ?? propArt.kestrel.thruster)!, size: 34 };
      }
      return null;
    };
    for (const spot of SPOTS) {
      rand = spot.starter ? starterRand : worldRand;
      let view = new Graphics();
      const painted = spot.kind === 'whorl' ? null : paintedPickup(spot.kind);
      if (spot.kind === 'whorl') {
        const art = new WhorlArt(1.1);
        view = art.shell;
        this.emissive.addChild(art.light);
        this.glow.addChild(art.halo);
        this.whorls.set(spot.id, art);
        DRAW[spot.kind](view);
      } else if (painted) {
        view.ellipse(0, 4, painted.size * 0.42, 3).fill({ color: 0x071214, alpha: 0.34 });
        const spr = new Sprite(painted.tex);
        spr.anchor.set(0.5, 0.9);
        const sc = painted.size / Math.max(1, Math.max(painted.tex.width, painted.tex.height));
        spr.scale.set(sc);
        spr.position.set(0, 4);
        if (painted.rot) spr.rotation = painted.rot;
        view.addChild(spr);
      } else {
        DRAW[spot.kind](view);
      }
      view.position.set(spot.x, spot.y);
      view.rotation = spot.kind === 'tank' ? R(-0.15, 0.15) : R(-0.25, 0.25);
      const glint = new Graphics();
      const s = spot.kind === 'tank' ? 7 : 4;
      glint.poly([0, -s, s * 0.22, 0, 0, s, -s * 0.22, 0]).fill({ color: 0xfff6d8 });
      glint.poly([-s, 0, 0, s * 0.22, s, 0, 0, -s * 0.22]).fill({ color: 0xfff6d8 });
      glint.position.set(spot.x + (spot.kind === 'quartz' ? 0 : 3), spot.y - (spot.kind === 'quartz' ? 9 : 4));
      this.view.addChild(view);
      this.emissive.addChild(glint);
      this.items.push({ spot, view, glint, present: true, pull: 0, phase: rand() * 10 });
      if (spot.kind === 'tank' || spot.kind === 'whorl' || spot.kind === 'bloom' || isKit(spot.kind)) {
        // A faint warm light makes the hidden tanks findable in the dark;
        // a whorl's own cold light gives it away.
        const l: PointLight =
          spot.kind === 'whorl'
            ? { x: spot.x, y: spot.y - 6, radius: 150, intensity: 0.6, color: [0.55, 0.7, 1.0] }
            : spot.kind === 'bloom'
              ? { x: spot.x, y: spot.y - 14, radius: 130, intensity: 0.75, color: [1, 0.95, 0.75] }
              : { x: spot.x, y: spot.y - 10, radius: 110, intensity: 0.5, color: [1, 0.85, 0.5] };
        this.tankLights.set(spot.id, l);
        this.lights.push(l);
      }
    }
    rand = worldRand;
    this.bag = new DroppedBagView();
    this.view.addChild(this.bag.view);
    this.emissive.addChild(this.bag.lamp);
    this.glow.addChild(this.bag.halo);
    this.lights.push(this.bag.light);
  }

  /** Echo whorls still lying out in the world (for the scanner). */
  whorlPoints(): { x: number; y: number }[] {
    return this.items.filter((it) => it.spot.kind === 'whorl' && it.present).map((it) => ({ x: it.spot.x, y: it.spot.y }));
  }

  /** A one-off find (kit, air tank or whorl) in reach of a hand: Collect takes it before any material. */
  relic: { id: string; kind: 'tank' | 'whorl' | KitFind } | null = null;
  /** The material within reach that Collect would work on, if any. */
  target: { id: string; kind: ReefMaterial; x: number; y: number } | null = null;
  /** 0..1 work done on the target. */
  progress = 0;
  /** True while the diver is actually working (held, in reach and still). */
  working = false;

  private bits: Bit[] = [];
  private bitsG = new Graphics();
  private sparksG = new Graphics();
  private ring = new Graphics();
  private strikeClock = 0;
  private lastTarget = '';
  private selected: Item | null = null;

  /** Call once after construction: adds the work effects to the layers. */
  private ensureFx(): void {
    if (this.bitsG.parent) return;
    this.view.addChild(this.bitsG);
    this.emissive.addChild(this.sparksG, this.ring);
  }

  /**
   * now: play time in seconds (save.playSeconds). held: the Collect control
   * is held. speed: how fast the diver is moving. wants: what the current goal is
   * short of, taken before anything else in reach.
   */
  update(dt: number, time: number, dx: number, dy: number, save: SaveData, held: boolean, speed: number, reach = COLLECT_REACH, wants: readonly MaterialId[] = []): PickupEvent[] {
    this.ensureFx();
    const now = save.playSeconds;
    const events: PickupEvent[] = [];
    let best: Item | null = null;
    let bestD = reach;
    let wanted: Item | null = null;
    let wantedD = reach;
    let relic: Item | null = null;
    let relicD = reach;
    const byHand = reach === COLLECT_REACH;
    const take = (it: Item) => {
      const { spot } = it;
      it.pull = 0.0001;
      if (isKit(spot.kind)) {
        if (spot.kind === 'jar') save.kit.jar = true;
        else if (spot.kind === 'carrier') save.kit.carrier = true;
        else save.kit.thruster = Math.max(save.kit.thruster, spot.kind === 'thruster' ? 1 : 2) as 1 | 2;
        events.push({ type: 'kit', what: spot.kind });
      } else if (spot.kind === 'whorl') {
        save.whorls.push(spot.id);
        events.push({ type: 'whorl', id: spot.id });
      } else {
        save.tanks.push(spot.id);
        events.push({ type: 'tank', id: spot.id });
      }
      const l = this.tankLights.get(spot.id);
      if (l) l.intensity = 0;
    };
    for (const it of this.items) {
      const { spot } = it;
      const isWhorl = spot.kind === 'whorl';
      // Air tanks, whorls and the kit are picked up by touch, once.
      const kit = isKit(spot.kind) ? spot.kind : null;
      const isTank = spot.kind === 'tank' || isWhorl || !!kit;
      const found = (id: string) => (kit ? kitFound(save, kit) : isWhorl ? save.whorls.includes(id) : save.tanks.includes(id));
      const taken = isTank ? found(spot.id) : spot.id in save.taken;
      if (!isTank && taken && now - save.taken[spot.id] > regrowSeconds(spot.kind) * regrowAt(save, spot.x)) delete save.taken[spot.id];
      // The drill seam's grotto stays sealed (and its finds hidden) until KS-1 bores it open.
      const sealed = (spot.id.startsWith('seam-') || spot.id === 'whorl-seam') && !seam.open;
      const gone = sealed || (isTank ? found(spot.id) : spot.id in save.taken);
      const art = this.whorls.get(spot.id);
      if (art) {
        art.setPosition(it.view.x, it.view.y);
        art.light.visible = art.halo.visible = it.view.visible && !gone;
        art.light.scale.set(it.view.scale.x);
        art.halo.scale.set(it.view.scale.x);
        art.pulse(time);
      }

      if (it.pull > 0) {
        // Being pulled in: slide towards the diver and shrink, then vanish.
        it.pull += dt / 0.25;
        const t = Math.min(1, it.pull);
        it.view.position.set(spot.x + (dx - spot.x) * t, spot.y + (dy - spot.y) * t);
        it.view.scale.set(1 - t * 0.8);
        it.glint.visible = false;
        if (t >= 1) {
          it.pull = 0;
          it.view.visible = false;
          it.present = false;
        }
        continue;
      }
      if (gone) {
        if (it.present) {
          it.present = false;
          it.view.visible = false;
          it.glint.visible = false;
        }
        const l = this.tankLights.get(spot.id);
        if (l) l.intensity = 0;
        continue;
      }
      if (!it.present) {
        it.present = true;
        it.view.visible = true;
        it.view.position.set(spot.x, spot.y);
        it.view.scale.set(1);
      }
      // Twinkle: a short sparkle every few seconds, each pickup on its own beat.
      const beat = (time + it.phase) % (isTank ? 2.2 : 3.6);
      const tw = beat < 0.5 ? Math.sin((beat / 0.5) * Math.PI) : 0;
      it.glint.visible = tw > 0.02;
      it.glint.alpha = tw;
      it.glint.scale.set(0.5 + tw * 0.7);
      it.glint.rotation = time * 0.8;
      const l = this.tankLights.get(spot.id);
      if (l) l.intensity = 0.4 + 0.2 * Math.sin(time * 2.4);

      const dist = Math.hypot(dx - spot.x, dy - spot.y);
      if (isTank) {
        if (dist < 46) take(it);
        else if (byHand && inCollectReach(dx, dy, spot.x, spot.y, relicD)) {
          relicD = dist;
          relic = it;
        }
        continue;
      }
      // (The sub's grabber passes its own longer reach, and works as it did.)
      const within = (d: number) => (byHand ? inCollectReach(dx, dy, spot.x, spot.y, d) : dist < d);
      if (within(bestD)) {
        bestD = dist;
        best = it;
      }
      if (wants.includes(spot.kind as MaterialId) && within(wantedD)) {
        wantedD = dist;
        wanted = it;
      }
    }
    // One-off finds first, then what the goal is short of, then whatever is nearest.
    best = relic ? null : wanted ?? best;
    this.relic = relic ? { id: relic.spot.id, kind: relic.spot.kind as 'tank' | 'whorl' | KitFind } : null;
    if (relic && held && speed < COLLECT_STILL_SPEED) take(relic);

    // ---- Working on a material ----
    const t = best ? { id: best.spot.id, kind: best.spot.kind as ReefMaterial, x: best.spot.x, y: best.spot.y } : null;
    if (!t || t.id !== this.lastTarget) this.progress = 0;
    // The selected material stands a little larger than its neighbours.
    if (this.selected && this.selected !== best && this.selected.pull === 0) this.selected.view.scale.set(1);
    this.selected = best;
    best?.view.scale.set(1.18);
    this.lastTarget = t?.id ?? '';
    this.target = t;
    this.working = !!t && held && speed < COLLECT_STILL_SPEED;
    if (t && this.working) {
      const effort = EFFORT[t.kind];
      this.progress += dt / effort.seconds;
      // Each stroke knocks off a few bits (and sparks when prying metal).
      this.strikeClock -= dt;
      if (this.strikeClock <= 0) {
        this.strikeClock = 0.24;
        this.strike(t.kind, t.x, t.y - 4);
      }
      // The material shakes a little as it is worked loose.
      if (best) best.view.position.set(t.x + Math.sin(time * 40) * 0.8 * this.progress, t.y);
      if (this.progress >= 1 && best) {
        this.progress = 0;
        best.pull = 0.0001;
        save.taken[t.id] = now;
        events.push({ type: 'material', kind: t.kind, x: t.x, y: t.y });
        for (let i = 0; i < 3; i++) this.strike(t.kind, t.x, t.y - 4);
        this.popBurst(t.kind, t.x, t.y - 6);
      }
    } else if (t) {
      // Let go: the work slips back slowly, so a short pause does not lose it all.
      this.progress = Math.max(0, this.progress - dt * 0.35);
    }
    this.drawFx(dt, time);

    // The dropped sample bag.
    const found = this.bag.update(time, dx, dy, save, save);
    if (found) events.push(found);
    return events;
  }

  private strike(kind: ReefMaterial, x: number, y: number): void {
    const colors: Record<ReefMaterial, number[]> = {
      scrap: [0x8a3a20, 0x6a5a4c, 0xa8a199],
      copper: [0x9f8d66, 0xcdb98c, 0x5f9a72],
      quartz: [0xe8ecdf, 0xffffff, 0xa9b5ad],
      fibre: [0xc9a24a, 0x8a6d32, 0x6f8a45],
      resin: [0xc8862e, 0xffe0a0, 0x5a4a2a],
      moss: [0x8aa84a, 0xe8f6a0, 0x4e6a30],
      brass: [0xa8822e, 0xe8c870, 0x6f9a80],
      bloom: [0xfff8e0, 0xfff2a0, 0xe8e0c0],
      ore: [0x3a3230, 0xff9a40, 0x6a6058],
    };
    const cs = colors[kind];
    const n = kind === 'copper' ? 6 : 4;
    for (let i = 0; i < n; i++) {
      this.bits.push({
        x: x + R(-6, 6),
        y: y + R(-4, 4),
        vx: R(-70, 70),
        vy: kind === 'copper' ? R(-40, -5) : R(-90, -20),
        life: 1,
        color: cs[Math.floor(rand() * cs.length)],
        r: kind === 'copper' ? R(3, 7) : R(0.8, 2),
        spark: false,
      });
    }
    if (kind === 'scrap' || kind === 'quartz') {
      for (let i = 0; i < (kind === 'scrap' ? 3 : 2); i++)
        this.bits.push({ x, y, vx: R(-120, 120), vy: R(-120, -30), life: 1, color: kind === 'scrap' ? 0xffc070 : 0xfffbe8, r: 1, spark: true });
    }
  }

  /** Crisp radial burst of material-matched glints & mineral motes when a pickup pops free. */
  private popBurst(kind: ReefMaterial, x: number, y: number): void {
    const glints: Record<ReefMaterial, number[]> = {
      scrap: [0xffc070, 0xb8a696, 0x9c4628],
      copper: [0xe6a86a, 0x76b88e, 0xd8c496],
      quartz: [0xffffff, 0xe8f4ee, 0xc8d8d0],
      fibre: [0xe8c46a, 0x8aa852, 0xc9a24a],
      resin: [0xffe090, 0xe09838, 0xc87a24],
      moss: [0xe8f898, 0xa8d458, 0x7aa440],
      brass: [0xffe088, 0xd4aa4a, 0x82b294],
      bloom: [0xfffce8, 0xfff090, 0xf2e4b0],
      ore: [0xffb454, 0xff8232, 0x827468],
    };
    const pal = glints[kind];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + R(-0.22, 0.22);
      const spd = R(55, 135);
      this.bits.push({
        x: x + Math.cos(a) * 4,
        y: y + Math.sin(a) * 4,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 24,
        life: 1,
        color: pal[i % pal.length],
        r: i % 2 === 0 ? 1.2 : R(1.4, 2.2),
        spark: i % 2 === 0,
      });
    }
  }

  private drawFx(dt: number, time: number): void {
    const g = this.bitsG;
    const sg = this.sparksG;
    g.clear();
    sg.clear();
    for (const b of this.bits) {
      b.life -= dt / (b.spark ? 0.3 : b.r > 2.5 ? 1.4 : 0.9);
      b.vx *= 1 - dt * 3;
      b.vy += (b.spark ? 200 : b.r > 2.5 ? -10 : 60) * dt; // sand clouds drift, chips sink
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0) continue;
      if (b.spark) sg.moveTo(b.x, b.y).lineTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02).stroke({ color: b.color, width: 1.2, alpha: b.life });
      else if (b.r > 2.5) g.circle(b.x, b.y, b.r * (1.6 - b.life * 0.6)).fill({ color: b.color, alpha: 0.35 * b.life });
      else g.rect(b.x, b.y, b.r, b.r).fill({ color: b.color, alpha: b.life });
    }
    this.bits = this.bits.filter((b) => b.life > 0);

    // The selected material: a warm halo, a turning ring and a marker above it; an arc fills while working.
    const r = this.ring;
    r.clear();
    const t = this.target;
    if (!t) return;
    const rad = 19;
    const cy = t.y - 5;
    const beat = 0.5 + 0.5 * Math.sin(time * 4);
    r.circle(t.x, cy, rad + 2 + beat * 2).fill({ color: 0xffd98a, alpha: 0.13 + 0.07 * beat });
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI * 2 + time * 0.6;
      r.moveTo(t.x + Math.cos(a0) * rad, cy + Math.sin(a0) * rad).arc(t.x, cy, rad, a0, a0 + 0.7).stroke({ color: 0x3a2a10, width: 3.6, alpha: 0.45 });
      r.moveTo(t.x + Math.cos(a0) * rad, cy + Math.sin(a0) * rad).arc(t.x, cy, rad, a0, a0 + 0.7).stroke({ color: 0xffe9b8, width: 2, alpha: 0.95 });
    }
    const top = cy - rad - 9 - beat * 3;
    r.poly([t.x - 6, top - 6, t.x + 6, top - 6, t.x, top + 1]).fill({ color: 0xffe9b8 }).stroke({ color: 0x3a2a10, width: 1.2, alpha: 0.7 });
    if (this.progress > 0) r.moveTo(t.x, cy - rad - 4).arc(t.x, cy, rad + 4, -Math.PI / 2, -Math.PI / 2 + this.progress * Math.PI * 2).stroke({ color: 0xfff1d0, width: 3, alpha: 0.95 });
  }

  /** The label for the Collect button beside a one-off find. */
  static relicLabel(kind: 'tank' | 'whorl' | KitFind): string {
    return { jar: 'Take the specimen jar', thruster: 'Take the hip thruster', thruster2: 'Take the thruster head', carrier: 'Take the cargo cradle', tank: 'Take the air tank', whorl: 'Take the Echo whorl' }[kind];
  }

  /** The label for the Collect button, e.g. "Chip off quartz". */
  static actionLabel(kind: ReefMaterial): string {
    return `${EFFORT[kind].verb} ${MATERIALS[kind].name.toLowerCase()}`;
  }

  /** Where pickups of a kind lie (the scanner uses these). */
  /** After milestone 12: loose materials lying out now (for the Echo visor, the sonar dome and the tractor beam). */
  materials(): { id: string; kind: ReefMaterial; x: number; y: number }[] {
    const out: { id: string; kind: ReefMaterial; x: number; y: number }[] = [];
    for (const it of this.items) {
      const k = it.spot.kind;
      if (!it.present || it.pull > 0 || k === 'tank' || k === 'whorl' || isKit(k)) continue;
      out.push({ id: it.spot.id, kind: k as ReefMaterial, x: it.spot.x, y: it.spot.y });
    }
    return out;
  }

  /** After milestone 12: the tractor beam takes a material at once (it slides into the sub). */
  tractorTake(id: string, save: SaveData): ReefMaterial | null {
    const it = this.items.find((q) => q.spot.id === id);
    if (!it || !it.present || it.pull > 0) return null;
    it.pull = 0.0001;
    save.taken[id] = save.playSeconds;
    return it.spot.kind as ReefMaterial;
  }

  /** Uncollected Echo whorls, air tank upgrades, and kit finds out in the world (for the Song of Echoes). */
  unfoundRelics(save: SaveData): { id: string; kind: 'tank' | 'whorl' | KitFind; x: number; y: number }[] {
    const out: { id: string; kind: 'tank' | 'whorl' | KitFind; x: number; y: number }[] = [];
    for (const s of SPOTS) {
      if (s.kind === 'whorl') {
        if (!save.whorls.includes(s.id)) out.push({ id: s.id, kind: 'whorl', x: s.x, y: s.y });
      } else if (s.kind === 'tank') {
        if (!save.tanks.includes(s.id)) out.push({ id: s.id, kind: 'tank', x: s.x, y: s.y });
      } else if (isKit(s.kind)) {
        if (!kitFound(save, s.kind)) out.push({ id: s.id, kind: s.kind, x: s.x, y: s.y });
      }
    }
    return out;
  }

  static spotsOf(kind: Spot['kind']): { x: number; y: number }[] {
    return SPOTS.filter((s) => s.kind === kind).map((s) => ({ x: s.x, y: s.y }));
  }
}

/** Somewhere sensible to put the bag: on the seabed below where the diver blacked out. */
export function bagRestingPlace(x: number, y: number): { x: number; y: number } {
  let yy = y;
  while (yy < WORLD_H && !isSolid(x, yy + 12)) yy += 4;
  return { x, y: Math.min(yy, WORLD_H - 30) };
}

