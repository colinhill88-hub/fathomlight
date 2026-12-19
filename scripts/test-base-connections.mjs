import assert from 'node:assert/strict';
import { createServer } from 'vite';

/**
 * P15a: geometry of base connections. For a spread of layouts (flat chains, tall neighbours,
 * stacks, rotated corridors, shafts, terraces) every joined port pair must meet at one world point
 * facing opposite ways, its two doorways must be open through both walls at the same floor, a
 * ladder must run through both a joined floor and ceiling at the same column, and every finished
 * room must be reachable on foot from the dome.
 */
export const SCENES = {
  catalog0: [
    ['bracket', 20, 7, 0],
    ['thermal', 21, 7, 0],
    ['dome', 22, 7, 0],
    ['shaft', 24, 7, 0],
    ['gtank', 25, 7, 0],
    ['feeder', 28, 7, 0],
    ['recomp', 29, 7, 0],
    ['junction', 31, 7, 0],
    ['corridor', 31, 8, 1],
    ['storage', 31, 9, 0],
    ['press', 29, 9, 0],
    ['workshop', 27, 9, 0],
    ['farm', 25, 9, 0],
    ['turbine', 23, 9, 0],
    ['bedroom', 20, 9, 0],
    ['sorter', 31, 10, 0],
    ['lantern', 31, 11, 0],
    ['filter', 30, 11, 0],
    ['lab', 29, 11, 0],
  ],
  catalog1: [
    ['bracket', 45, 9, 1],
    ['works', 43, 9, 0],
    ['signal', 41, 9, 0],
    ['thermal', 40, 9, 0],
    ['shaft', 39, 9, 0],
    ['crane', 37, 9, 0],
    ['dome', 35, 9, 0],
    ['storage', 34, 9, 0],
    ['junction', 34, 10, 0],
    ['press', 37, 11, 0],
    ['workshop', 35, 11, 0],
    ['lab', 34, 11, 0],
    ['dock', 30, 10, 0],
    ['revive', 40, 11, 0],
    ['corridor', 42, 11, 0],
    ['turbine', 43, 11, 0],
    ['sorter', 44, 11, 0],
    ['filter', 45, 11, 0],
    ['storage', 43, 10, 0],
  ],
  chain: [['dome', 46, 11, 0], ['corridor', 48, 11, 0], ['turbine', 49, 11, 0], ['corridor', 50, 11, 0], ['feeder', 51, 11, 0], ['corridor', 52, 11, 0], ['press', 53, 11, 0], ['corridor', 55, 11, 0], ['workshop', 56, 11, 0]],
  direct: [['dome', 46, 11, 0], ['gtank', 48, 11, 0], ['recomp', 51, 11, 0], ['revive', 53, 11, 0], ['workshop', 55, 11, 0]],
  tall: [['dome', 46, 11, 0], ['corridor', 48, 11, 0], ['turbine', 49, 11, 0], ['corridor', 50, 11, 0], ['corridor', 50, 12, 0], ['thermal', 51, 11, 0], ['corridor', 52, 11, 0], ['bedroom', 53, 11, 0]],
  shaft: [['dome', 46, 11, 0], ['corridor', 48, 11, 0], ['shaft', 49, 11, 0], ['corridor', 50, 11, 0], ['turbine', 51, 11, 0], ['corridor', 50, 13, 0], ['farm', 51, 13, 0]],
  stack: [['dome', 46, 11, 0], ['corridor', 48, 11, 0], ['storage', 49, 11, 0], ['corridor', 49, 12, 1], ['junction', 49, 13, 0], ['corridor', 50, 13, 0], ['lab', 51, 13, 0]],
  terrace: [['dome', 42, 9, 0], ['corridor', 44, 9, 0], ['shaft', 45, 9, 0], ['corridor', 46, 11, 0], ['storage', 47, 11, 0], ['corridor', 48, 11, 0], ['gtank', 49, 11, 0]],
  decks: [['dome', 46, 11, 0], ['corridor', 48, 11, 0], ['turbine', 49, 11, 0], ['corridor', 50, 12, 0], ['crane', 51, 12, 0], ['signal', 53, 12, 0], ['thermal', 55, 12, 0]],
};

const OPP = { L: 'R', R: 'L', U: 'D', D: 'U' };

/** Walk the level's tile map: stand on solid or grating, step sideways through open air, climb ladders. */
function reach(level, start) {
  const m = level.map;
  const at = (x, y) => (m[y] ?? '')[x] ?? 'X';
  const open = (x, y) => at(x, y) === ' ' || at(x, y) === 'H';
  const solid = (x, y) => '#='.includes(at(x, y)) || at(x, y) === 'H';
  const seen = new Set([`${start.x},${start.y}`]);
  const q = [start];
  while (q.length) {
    const { x, y } = q.pop();
    const go = (nx, ny) => {
      const k = `${nx},${ny}`;
      if (!seen.has(k)) { seen.add(k); q.push({ x: nx, y: ny }); }
    };
    for (const dx of [-1, 1]) if (open(x + dx, y) && (solid(x + dx, y + 1) || at(x + dx, y) === 'H')) go(x + dx, y);
    if (at(x, y) === 'H') {
      if (open(x, y - 1) || at(x, y - 1) === '=') go(x, y - 1);
      if (open(x, y + 1)) go(x, y + 1);
    }
    // Step down onto a ladder top / hatch below the floor row.
    if (at(x, y + 1) === 'H') go(x, y + 1);
  }
  return seen;
}

/** Sweep every Earth port alignment, including both decks and rotated pieces.
 * Use a separate dome only to enable the interior builder for isolated pairs.
 * Full connected layouts below cover placement, terrain and walking from home.
 */
function checkPortPairs(base, buildBaseLevel) {
  const { PIECE_ORDER, RETIRED_PIECES, PIECES, BaseLayout, collarsOf, collarPoint, isTankKind } = base;
  // Retired pieces are checked too: older saves still stand on them.
  const variants = [...PIECE_ORDER, ...RETIRED_PIECES].flatMap(kind => PIECES[kind].shapes.map((_, rot) => ({ kind, rot, gx: 0, gy: 0 })));
  let doors = 0, ladders = 0;
  const covered = new Set();
  for (const a of variants) for (const b of variants) {
    if (isTankKind(a.kind) && isTankKind(b.kind)) continue;
    for (const c of collarsOf(a)) for (const d of collarsOf(b)) {
      if ((c.dir !== 'R' && c.dir !== 'U') || d.dir !== OPP[c.dir]) continue;
      const side = c.dir === 'R';
      const p = { ...a, id: 1, gx: 30, gy: 8 };
      const q = { ...b, id: 2, gx: p.gx + c.gx - d.gx + Number(side), gy: p.gy + c.gy - d.gy + Number(!side) };
      const layout = new BaseLayout([p, q, { kind: 'dome', id: 3, rot: 0, gx: 40, gy: 8 }]);
      const key = [a, b].map(v => v.kind + '/' + v.rot);
      key.forEach(k => covered.add(k));
      const label = key.join(side ? ' right to ' : ' up to ') + ' at ' + c.gx + ',' + c.gy;
      const ca = { ...c, gx: p.gx + c.gx, gy: p.gy + c.gy };
      const cb = { ...d, gx: q.gx + d.gx, gy: q.gy + d.gy };
      assert.equal(layout.collarPartner(ca)?.id, q.id, label);
      assert.equal(layout.collarPartner(cb)?.id, p.id, label);
      const pt = collarPoint(ca), other = collarPoint(cb);
      assert.ok(pt.x === other.x && pt.y === other.y && pt.dx === -other.dx && pt.dy === -other.dy, label);
      const level = buildBaseLevel(layout, true);
      const r = level.rooms.find(room => room.piece.id === p.id);
      const x = r.tx0 + (c.gx + (side ? 1 : 0.5)) * r.tw / r.w;
      const y = r.ty0 + r.th - (c.gy + Number(!side)) * r.th / r.h;
      if (side) {
        for (const tx of [x - 1, x]) {
          assert.ok(level.doors.some(o => o.tx === tx && !o.sealed && o.floorTy === y - 1), label);
          assert.ok('#='.includes(level.map[y - 1][tx]), label);
          for (let row = y - 4; row < y - 1; row++) assert.ok(' H'.includes(level.map[row][tx]), label);
        }
        doors++;
      } else {
        for (let row = y - 1; row < y + r.th / r.h - 1; row++) assert.equal(level.map[row][x], 'H', label);
        ladders++;
      }
    }
  }
  assert.equal(covered.size, variants.length);
  console.log(`Earth port sweep: ${variants.length} variants, ${doors} door and ${ladders} ladder alignments`);
}

export async function runBaseConnectionChecks(server) {
  const base = await server.ssrLoadModule('/src/game/base.ts');
  const { buildBaseLevel } = await server.ssrLoadModule('/src/interior/baselevel.ts');
  const { BaseLayout, collarsOf, collarPoint, shapeOf, pieceRect } = base;
  checkPortPairs(base, buildBaseLevel);
  const catalog = new Set();
  for (const [name, list] of Object.entries(SCENES)) {
    const layout = new BaseLayout([]);
    let id = 1;
    for (const [kind, gx, gy, rot] of list) {
      const piece = { kind, gx, gy, rot };
      if (name.startsWith('catalog')) catalog.add(kind + '/' + rot);
      assert.equal(layout.check(piece), null, `${name}: ${kind} at ${gx},${gy} must be a legal placement`);
      layout.set([...layout.pieces, { id: id++, ...piece }]);
    }
    // Both sides of every port: same point, opposite facing, inside their own piece.
    let joins = 0;
    for (const p of layout.pieces) {
      const r = pieceRect(p);
      const s = shapeOf(p);
      for (const c of collarsOf(p)) {
        assert.ok(c.gx >= p.gx && c.gx < p.gx + s.w && c.gy >= p.gy && c.gy < p.gy + s.h, `${name}: ${p.kind} ${p.id} has a collar outside its footprint`);
        const pt = collarPoint(c);
        assert.ok(pt.x >= r.x - 0.01 && pt.x <= r.x + r.w + 0.01 && pt.y >= r.y - 0.01 && pt.y <= r.y + r.h + 0.01, `${name}: ${p.kind} ${p.id} collar point is off its rectangle`);
        const o = layout.collarPartner(c);
        if (!o) continue;
        joins++;
        const back = collarsOf(o).find((k) => k.dir === OPP[c.dir] && k.gx === c.gx + pt.dx && k.gy === c.gy - pt.dy && layout.collarPartner(k)?.id === p.id);
        assert.ok(back, `${name}: ${p.kind} ${p.id} and ${o.kind} ${o.id} do not mate both ways`);
        const q = collarPoint(back);
        assert.ok(Math.abs(pt.x - q.x) < 0.01 && Math.abs(pt.y - q.y) < 0.01, `${name}: ${p.kind} ${p.id} and ${o.kind} ${o.id} meet at different points`);
      }
    }
    assert.ok(joins > 0, `${name}: no joins`);
    // Indoors.
    const level = buildBaseLevel(layout, name.startsWith('catalog'));
    assert.ok(level, `${name}: base level`);
    const m = level.map;
    const at = (x, y) => (m[y] ?? '')[x] ?? 'X';
    for (const d of level.doors) {
      if (d.sealed) continue;
      const face = d.dir === 'L' ? d.tx - 1 : d.tx + 1;
      for (let ty = d.floorTy - 3; ty < d.floorTy; ty++) {
        assert.ok(' H'.includes(at(d.tx, ty)), `${name}: doorway at ${d.tx},${ty} is shut on its own side`);
        assert.ok(' H'.includes(at(face, ty)), `${name}: doorway at ${d.tx},${ty} opens onto a wall of ${d.other.kind} ${d.other.id}`);
      }
      assert.ok('#='.includes(at(d.tx, d.floorTy)) && '#='.includes(at(face, d.floorTy)), `${name}: doorway floor at ${d.tx},${d.floorTy} is not level across the join`);
    }
    const dome = level.rooms.find((r) => r.kind === 'dome');
    const seen = reach(level, { x: dome.tx0 + 3, y: dome.ty0 + dome.th - 2 });
    for (const r of level.rooms) {
      const ok = [...seen].some((k) => {
        const [x, y] = k.split(',').map(Number);
        return x > r.tx0 && x < r.tx0 + r.tw - 1 && y > r.ty0 && y < r.ty0 + r.th - 1;
      });
      assert.ok(ok, `${name}: ${r.kind} ${r.piece.id} cannot be reached on foot from the dome`);
    }
  }
  for (const kind of [...base.PIECE_ORDER, ...base.RETIRED_PIECES]) {
    for (const rot of base.PIECES[kind].shapes.keys())
      assert.ok(catalog.has(kind + '/' + rot), 'Missing catalog layout for ' + kind + '/' + rot);
  }
}

if (process.argv[1]?.endsWith('test-base-connections.mjs')) {
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runBaseConnectionChecks(server);
    console.log('Base connection checks passed');
  } finally {
    await server.close();
  }
}
