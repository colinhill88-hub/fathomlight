import type { BaseLayout } from '../game/base';
import { type Factory, FEEDER_MASH_CAP, HOPPER_CAP, machineData, PRESS_COPPER_CAP, PRESS_PLATE_CAP, PRESS_SCRAP_CAP } from '../game/factory';
import type { SaveData } from '../game/state';

/** What the readings need from the factory: its live machine states, not its simulation. */
type MachineStates = Pick<Factory, 'feederState' | 'pressState' | 'stroke'>;

/**
 * Live machine readings for the base seen from outside (BaseView's PieceReadings) and the
 * rooms' status lines. They look at the save and the factory; nothing here advances them.
 */
export function exteriorReadings(save: SaveData, layout: BaseLayout, factory: MachineStates) {
  return {
    whorls: (id: number) => save.fitted[String(id)] ?? 0,
    feeder: (id: number) => {
      const m = machineData(save, id);
      return { hopper: Math.min(1, m.fibre / HOPPER_CAP), mash: Math.min(1, m.mash / FEEDER_MASH_CAP), run: factory.feederState.get(id) === 'running' };
    },
    // The job is looked up first: most stations are idle, so the piece list is rarely searched.
    station: (id: number) => !!save.jobs[String(id)] && layout.pieces.some((p) => p.id === id),
    press: (id: number) => {
      const m = machineData(save, id);
      return {
        scrap: Math.min(1, (m.scrap ?? 0) / PRESS_SCRAP_CAP),
        copper: Math.min(1, (m.copper ?? 0) / PRESS_COPPER_CAP),
        plates: Math.min(PRESS_PLATE_CAP, m.plate ?? 0),
        progress: m.press,
        since: factory.stroke.get(id) ?? 99,
        run: factory.pressState.get(id) === 'running',
      };
    },
  };
}
