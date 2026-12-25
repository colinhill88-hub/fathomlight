import { isDone, isStoreKind, isTankKind, PIECES, type PieceKind, type Placed } from './base';
import { lineRoute, linkProblem, newLineLane, type LineKind } from './factory';
import type { SavedLine, SaveData } from './state';

/**
 * Lines that draw themselves (P50, Colin, Dec 25, 2026). A finished room links to the nearest room it works with: a press
 * and a feeder draw from storage; presses, farms and tanks send what they make to it; a feeder pipes to the tanks.
 * It costs nothing. Drawing by hand is there for tuning, and a line taken away by hand stays away.
 */

type End = 'in' | 'out';
interface Want {
  kind: LineKind;
  /** The room's own end of the line: 'in' receives, 'out' sends. */
  end: End;
  partner: (k: PieceKind) => boolean;
}
const isFeeder = (k: PieceKind): boolean => k === 'feeder';
const eats = (k: PieceKind): boolean => isTankKind(k) || k === 'hatch';

function wantsOf(k: PieceKind): Want[] {
  const out: Want[] = [];
  if (k === 'press' || k === 'feeder') out.push({ kind: 'belt', end: 'in', partner: isStoreKind });
  if (k === 'press' || k === 'farm' || isTankKind(k)) out.push({ kind: 'belt', end: 'out', partner: isStoreKind });
  if (eats(k)) out.push({ kind: 'pipe', end: 'in', partner: isFeeder });
  return out;
}
const keyOf = (w: Pick<Want, 'kind' | 'end'>, id: number): string => `${w.kind}:${w.end}:${id}`;
const own = (l: SavedLine, end: End): number => (end === 'in' ? l.to : l.from);
const other = (l: SavedLine, end: End): number => (end === 'in' ? l.from : l.to);

/** Any line in will do (a farm feeding a feeder, say). What a room makes needs a way to storage, or its tray clogs. */
function met(lines: SavedLine[], pieces: readonly Placed[], p: Placed, w: Want): boolean {
  return lines.some((l) => {
    if (l.kind !== w.kind || own(l, w.end) !== p.id) return false;
    const far = pieces.find((q) => q.id === other(l, w.end));
    return !!far && (w.end === 'in' || w.partner(far.kind));
  });
}

/** The lines that would draw themselves now. Nothing is changed. */
export function planLinks(save: SaveData, pieces: Placed[], ready: (p: Placed) => boolean = isDone): SavedLine[] {
  const off = new Set(save.unlinked ?? []);
  const draft: SaveData = { ...save, lines: [...save.lines] };
  const grid = { pieces };
  const rooms = pieces.filter(ready);
  const added: SavedLine[] = [];
  let id = save.nextLineId;
  const join = (p: Placed, kind: LineKind, end: End, partners: Placed[]): void => {
    let best: { from: Placed; to: Placed; cells: number } | null = null;
    for (const q of partners) {
      const [from, to] = end === 'in' ? [q, p] : [p, q];
      if (linkProblem(draft, grid, kind, from, to)) continue;
      const { cells } = lineRoute(from, to, kind, newLineLane(draft, grid, kind, from, to));
      if (!best || cells < best.cells) best = { from, to, cells };
    }
    if (!best) return;
    const line: SavedLine = { id: id++, kind, from: best.from.id, to: best.to.id, tier: 1, auto: true };
    draft.lines.push(line);
    added.push(line);
  };
  for (const kind of ['belt', 'pipe'] as const)
    for (const p of rooms)
      for (const w of wantsOf(p.kind)) {
        if (w.kind !== kind || off.has(keyOf(w, p.id)) || met(draft.lines, pieces, p, w)) continue;
        join(p, w.kind, w.end, rooms.filter((q) => w.partner(q.kind)));
      }
  // A feeder with nobody to feed helps the nearest tank that can take a second pipe.
  for (const f of rooms) {
    if (!isFeeder(f.kind) || draft.lines.some((l) => l.kind === 'pipe' && l.from === f.id)) continue;
    join(f, 'pipe', 'out', rooms.filter((q) => eats(q.kind) && !off.has(keyOf({ kind: 'pipe', end: 'in' }, q.id))));
  }
  return added;
}

/** Draw them. Returns the new lines. */
export function autoLink(save: SaveData, pieces: Placed[]): SavedLine[] {
  if (save.unlinked) {
    const ids = new Set(pieces.map((p) => p.id));
    save.unlinked = save.unlinked.filter((k) => ids.has(Number(k.split(':')[2])));
    if (!save.unlinked.length) delete save.unlinked;
  }
  const added = planLinks(save, pieces);
  save.lines.push(...added);
  save.nextLineId += added.length;
  return added;
}

/** The wants a line answers, at either end. */
function answered(line: SavedLine, pieces: readonly Placed[]): string[] {
  const from = pieces.find((p) => p.id === line.from);
  const to = pieces.find((p) => p.id === line.to);
  if (!from || !to) return [];
  const keys = (p: Placed, far: Placed, end: End): string[] =>
    wantsOf(p.kind).filter((w) => w.kind === line.kind && w.end === end && w.partner(far.kind)).map((w) => keyOf(w, p.id));
  return [...keys(from, to, 'out'), ...keys(to, from, 'in')];
}

/** The player took this line away: don't draw it again for them. */
export function lineCut(save: SaveData, pieces: readonly Placed[], line: SavedLine): void {
  const keys = answered(line, pieces);
  if (keys.length) save.unlinked = [...new Set([...(save.unlinked ?? []), ...keys])];
}

/** The player drew this line: those ends may look after themselves again. */
export function lineDrawn(save: SaveData, pieces: readonly Placed[], line: SavedLine): void {
  if (!save.unlinked) return;
  const keys = answered(line, pieces);
  save.unlinked = save.unlinked.filter((k) => !keys.includes(k));
  if (!save.unlinked.length) delete save.unlinked;
}

/** "Linked to storage", for the room `id`. Empty when none of these lines reach it. */
export function linkNote(lines: readonly SavedLine[], pieces: readonly Placed[], id: number): string {
  const far = new Set(lines.filter((l) => l.from === id || l.to === id).map((l) => (l.from === id ? l.to : l.from)));
  if (!far.size) return '';
  const names = [...new Set(pieces.filter((p) => far.has(p.id)).map((p) => (isStoreKind(p.kind) ? 'storage' : PIECES[p.kind].name.toLowerCase())))];
  return names.length > 2 ? `Linked to ${far.size} rooms` : `Linked to ${names.join(' and ')}`;
}

export interface LinkPreview {
  routes: [number, number][][];
  note: string;
  /** It would stand too far from the storage it needs. */
  lone: boolean;
}

/** What the room in hand would link to here, once everything is welded. */
export function previewLinks(save: SaveData, pieces: Placed[], ghost: Omit<Placed, 'id'>): LinkPreview | null {
  const k = ghost.kind;
  if (!wantsOf(k).length && !isStoreKind(k)) return null;
  const p: Placed = { ...ghost, id: save.nextPieceId };
  const all = [...pieces, p];
  const lines = planLinks(save, all, () => true).filter((l) => l.from === p.id || l.to === p.id);
  const drawn: SaveData = { ...save, lines: [...save.lines] };
  const routes = lines.map((l) => {
    const from = all.find((q) => q.id === l.from)!;
    const to = all.find((q) => q.id === l.to)!;
    const { pts } = lineRoute(from, to, l.kind, newLineLane(drawn, { pieces: all }, l.kind, from, to));
    drawn.lines.push(l);
    return pts;
  });
  return { routes, note: linkNote(lines, all, p.id), lone: wantsOf(k).some((w) => w.kind === 'belt') && !lines.some((l) => l.kind === 'belt') };
}
