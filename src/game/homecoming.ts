import { MATERIALS, MATERIAL_ORDER, type MaterialId, type SaveData } from './state';
import { PETREL_DELIVERIES } from './petrel';
import { FARM_TRAY, heldIn, pressRecipe, PRESS_PLATE_CAP, TRAY_CAP, trayCount } from './factory';

export interface DiveOutput {
  seconds: number;
  made: Partial<Record<MaterialId, number>>;
  /** Pieces sent home by friends at sea (P38). */
  sea?: number;
  /** The Petrel delivery fitted during the trip. */
  stage?: number;
}

// Only advance with Earth simulation time beyond the construction site.
export function diving(save: SaveData, dt: number): DiveOutput {
  const trip = save.diveOutput ??= { seconds: 0, made: {} };
  trip.seconds += dt;
  return trip;
}

export function produced(trip: DiveOutput | undefined, item: MaterialId): void {
  if (trip) trip.made[item] = (trip.made[item] ?? 0) + 1;
}

function fullTray(save: SaveData): string {
  for (const p of save.pieces) {
    const m = save.machines[p.id];
    if (p.kind === 'press' && heldIn(m, pressRecipe(m).makes) >= PRESS_PLATE_CAP) return m?.makes ? 'Press rack full' : 'Plate rack full';
    if (p.kind === 'farm' && m && (m.fibre >= FARM_TRAY || (m.resin ?? 0) >= FARM_TRAY)) return 'Farm tray full';
    if (trayCount(save.tankData[p.id]) >= TRAY_CAP && !save.lines.some(l => l.from === p.id && l.kind === 'belt'))
      return 'Tank tray full';
  }
  return '';
}

// Consume even a short or suppressed trip. Door cycling must never bank messages.
export function homecoming(save: SaveData, quiet = false): string {
  const trip = save.diveOutput;
  delete save.diveOutput;
  if (!trip || quiet || trip.seconds < 300 || save.playSeconds - (save.lastHomeNote ?? -Infinity) < 720) return '';
  const goods = MATERIAL_ORDER.filter(k => trip.made[k]).sort((a, b) => trip.made[b]! - trip.made[a]!);
  const total = goods.reduce((sum, k) => sum + trip.made[k]!, 0);
  const stage = trip.stage === undefined ? undefined : PETREL_DELIVERIES[trip.stage];
  const sea = trip.sea ?? 0;
  if (!stage && total + sea < 6) return '';
  save.lastHomeNote = save.playSeconds;
  const lines: string[] = [];
  if (stage) lines.push(stage.name + ' fitted');
  if (sea) lines.push(`${sea} ${sea === 1 ? 'piece' : 'pieces'} sent home by friends`);
  const slots = 3 - lines.length;
  let remaining = total;
  for (const k of goods.slice(0, goods.length > slots ? slots - 1 : slots)) {
    const n = trip.made[k]!;
    const label = k === 'plate' ? (n === 1 ? 'plate pressed' : 'plates pressed')
      : (n === 1 ? MATERIALS[k].name : MATERIALS[k].plural).toLowerCase();
    lines.push(n + ' ' + label);
    remaining -= n;
  }
  if (remaining) lines.push(remaining + (remaining === 1 ? ' other item' : ' other items'));
  const hint = fullTray(save);
  if (hint) lines.push(hint);
  return 'While you were away\n' + lines.join('\n');
}

export const FIRST_DELIVERY = {
  feed: 'Automatic feeding · Mash reached a tank',
  plate: 'Hull production · First plate sent to storage',
};

export function firstDelivery(save: SaveData, kind: keyof typeof FIRST_DELIVERY): string {
  const key = 'delivery:' + kind;
  if (save.tips.includes(key)) return '';
  save.tips.push(key);
  return FIRST_DELIVERY[kind];
}
