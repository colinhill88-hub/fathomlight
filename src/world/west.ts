/**
 * Which water lies past the home sea's west edge: the one the giant has swum to (P40, P42, P46). They share the
 * same stretch of map, since the base is only ever in one of them. `level` is how far the open surface there
 * stands below high water: at the river mouth it moves with the tide, anywhere else it is always 0.
 *
 * On its own, with nothing imported, so the rules and the terrain can both read it.
 * Change the place with setWest in terrain.ts, which also forgets the old seabed.
 */
export type Place = 'ice' | 'river' | 'village';
export const west: { place: Place; level: number } = { place: 'ice', level: 0 };
