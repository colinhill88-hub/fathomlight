import { Container, Sprite, Texture } from 'pixi.js';
import { mulberry32, WORLD_SEED } from '../rng';
import { iceTexture, type IceArtKey } from '../art/iceArt';
import { riverTexture, type RiverArtKey } from '../art/riverArt';
import { villageTexture, type VillageArtKey } from '../art/villageArt';
import { getPropArt } from '../art/propArt';
import { BottomAnimal, type BottomKind } from '../actors/bottomLife';
import { isHere, placeOf, STEPS, type StretchId } from '../game/sea';
import type { Place } from './west';
import { groundIn, SANCTUM } from './terrain';

/**
 * P33: what grows back as each stretch of sea recovers (rules in src/game/sea.ts). Every step has
 * its own plants at fixed places, so a stretch always comes back the same way. They only ever grow
 * out of the painted seabed: scenery, never collected or scanned.
 */

type Plant = 'coral' | 'fan' | 'grass' | 'bladder' | 'icecoral' | 'icesponge' | 'icekelp' | 'icewhite' | 'seagrass' | 'oyster' | 'seedling' | 'reeds' | 'rose' | 'lettuce' | 'oarweed' | 'pinkfan' | BottomKind;

/** Where each stretch has open seabed, what grows there, and how many at each step. */
const BEDS: Record<StretchId, { spans: [number, number][]; kinds: Plant[]; each: number }> = {
  drop: { spans: [[4950, 6750]], kinds: ['fan', 'coral', 'sponge', 'lily', 'coral', 'star'], each: 13 },
  meadow: { spans: [[6850, 8380]], kinds: ['grass', 'grass', 'coral', 'grass', 'star', 'fan'], each: 10 },
  forest: { spans: [[10100, 14650]], kinds: ['bladder', 'sponge', 'bladder', 'fan', 'lily'], each: 14 },
  shelf: { spans: [[19500, 25450]], kinds: ['fan', 'sponge', 'coral', 'lily', 'worm', 'fan'], each: 16 },
  vents: { spans: [[27150, 30350], [30800, 32450]], kinds: ['worm', 'pen', 'lily', 'worm', 'sponge'], each: 14 },
  thin: { spans: [[-9250, -6250]], kinds: ['icecoral', 'sponge', 'icekelp', 'icesponge', 'star', 'lily', 'icewhite'], each: 16 },
  old: { spans: [[-12950, -9700]], kinds: ['icekelp', 'icewhite', 'icesponge', 'lily', 'icecoral', 'sponge'], each: 16 },
  flats: { spans: [[-9280, -7340], [-6820, -6080]], kinds: ['seagrass', 'oyster', 'seagrass', 'seagrass'], each: 18 },
  roots: { spans: [[-11240, -9540], [-12950, -11740]], kinds: ['seedling', 'seagrass', 'oyster', 'reeds', 'seagrass'], each: 18 },
  lanes: { spans: [[-6560, -6060], [-7560, -7250], [-8410, -8150], [-9400, -9210]], kinds: ['rose', 'lettuce', 'oarweed', 'rose', 'pinkfan'], each: 15 },
  green: { spans: [[-9760, -9420], [-11500, -10740], [-13000, -11960]], kinds: ['lettuce', 'pinkfan', 'rose', 'oarweed', 'lettuce'], each: 18 },
};
const SIZE: Record<Plant, number> = { coral: 84, fan: 88, grass: 80, bladder: 96, lily: 46, sponge: 40, worm: 40, star: 22, pen: 42, icecoral: 92, icesponge: 84, icekelp: 150, icewhite: 86, seagrass: 74, oyster: 44, seedling: 88, reeds: 104, rose: 52, lettuce: 58, oarweed: 128, pinkfan: 84 };
const PAINTED: Partial<Record<Plant, 'plant_coral' | 'sea_fan' | 'plant_grass' | 'plant_bladder' | 'ice_coral' | 'ice_sponge' | 'ice_kelp' | 'ice_white' | `river_${'seagrass' | 'oyster' | 'seedling' | 'reeds'}` | `village_${'anemone' | 'lettuce' | 'oarweed' | 'pinkfan'}`>> = {
  coral: 'plant_coral',
  fan: 'sea_fan',
  grass: 'plant_grass',
  bladder: 'plant_bladder',
  icecoral: 'ice_coral',
  icesponge: 'ice_sponge',
  icekelp: 'ice_kelp',
  icewhite: 'ice_white',
  seagrass: 'river_seagrass',
  oyster: 'river_oyster',
  seedling: 'river_seedling',
  reeds: 'river_reeds',
  rose: 'village_anemone',
  lettuce: 'village_lettuce',
  oarweed: 'village_oarweed',
  pinkfan: 'village_pinkfan',
};
const SWAY: readonly Plant[] = ['grass', 'bladder', 'icekelp', 'seagrass', 'reeds', 'oarweed'];

interface Grown {
  view: Container;
  x: number;
  /** It is up between these two points of the stretch's step (0..3). */
  from: number;
  phase: number;
  /** It leans out from a slope. */
  lean: number;
  sways: boolean;
}

export class Regrowth {
  readonly view = new Container({ label: 'regrowth' });
  private readonly beds: { id: StretchId; view: Container; x0: number; x1: number; list: Grown[] }[] = [];

  /** detail: the preset's, so slower devices grow fewer. */
  constructor(detail: number) {
    const rng = mulberry32(WORLD_SEED ^ 0x33ea);
    for (const [id, bed] of Object.entries(BEDS) as [StretchId, (typeof BEDS)[StretchId]][]) {
      const view = new Container();
      const list: Grown[] = [];
      const place = placeOf(id);
      const ground = (x: number) => groundIn(place, x);
      const span = bed.spans.reduce((n, [a, b]) => n + b - a, 0);
      const each = Math.max(6, Math.round(bed.each * Math.min(1, detail)));
      for (let step = 0; step < STEPS; step++)
        for (let i = 0; i < each; i++) {
          // Spread evenly along the bed, each step filling the gaps of the last.
          const kind = bed.kinds[(i + step) % bed.kinds.length];
          const roll = rng();
          const big = 0.8 + rng() * 0.4 + step * 0.14;
          const phase = rng() * Math.PI * 2;
          let at = ((i + (step + 0.2 + roll * 0.6) / STEPS) / each) * span;
          let x = 0;
          for (const [a, b] of bed.spans) {
            if (at <= b - a) {
              x = a + at;
              break;
            }
            at -= b - a;
          }
          const slope = (ground(x + 20) - ground(x - 20)) / 40;
          // Not on a cliff, nor in a narrow pit, where finds lie.
          const pit = ground(x) - Math.max(ground(x - 90), ground(x + 90)) > 25;
          if (!x || Math.abs(slope) > 1.3 || pit) continue;
          const flip = rng() < 0.5;
          // Nor on the Sanctum's door, where they would hang over the open well.
          if (id === 'vents' && Math.abs(x - SANCTUM.door.x) < SANCTUM.door.r + 40) continue;
          const plant = this.make(kind, SIZE[kind] * big, x, phase, flip, place);
          if (!plant) continue;
          view.addChild(plant);
          const lean = Math.atan(slope) * 0.45;
          list.push({ view: plant, x, lean, from: step + (i / each) * 0.55, phase, sways: SWAY.includes(kind) });
        }
      view.visible = false;
      this.view.addChild(view);
      this.beds.push({ id, view, x0: bed.spans[0][0] - 120, x1: bed.spans[bed.spans.length - 1][1] + 120, list });
    }
  }

  private make(kind: Plant, size: number, x: number, phase: number, flip: boolean, place: Place | null): Container | null {
    const key = PAINTED[kind];
    if (!key) {
      const animal = new BottomAnimal(kind as BottomKind, 0, 0, size, phase);
      const holder = new Container();
      holder.addChild(animal.view);
      holder.position.set(x, groundIn(place, x) + 3);
      return holder;
    }
    const texture: Texture | undefined = key.startsWith('ice_') ? iceTexture(key.slice(4) as IceArtKey) : key.startsWith('river_') ? riverTexture(key.slice(6) as RiverArtKey) : key.startsWith('village_') ? villageTexture(key.slice(8) as VillageArtKey) : getPropArt().landmarks[key as 'plant_coral'];
    if (!texture) return null;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 0.96);
    sprite.scale.set((size / Math.max(texture.width, texture.height)) * (flip ? -1 : 1), size / Math.max(texture.width, texture.height));
    const holder = new Container();
    holder.addChild(sprite);
    holder.position.set(x, groundIn(place, x) + 5);
    return holder;
  }

  /** step(id): 0..3, moving smoothly while a stretch is changing. */
  update(time: number, viewX0: number, viewX1: number, step: (id: StretchId) => number): void {
    for (const bed of this.beds) {
      const at = step(bed.id);
      bed.view.visible = at > 0 && isHere(bed.id) && viewX1 > bed.x0 && viewX0 < bed.x1;
      if (!bed.view.visible) continue;
      for (const p of bed.list) {
        const up = Math.max(0, Math.min(1, (at - p.from) / 0.45));
        p.view.visible = up > 0 && p.x > viewX0 - 90 && p.x < viewX1 + 90;
        if (!p.view.visible) continue;
        // Up a little past its height, then back.
        const s = up >= 1 ? 1 : 1 + 2.2 * (up - 1) ** 3 + 1.2 * (up - 1) ** 2;
        p.view.scale.set(0.6 * s + 0.4 * up, s);
        p.view.rotation = p.lean + (p.sways ? Math.sin(time * 0.8 + p.phase) * 0.05 : 0);
      }
    }
  }
}
