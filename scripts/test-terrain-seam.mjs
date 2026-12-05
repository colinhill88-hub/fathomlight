// The 3D terrain's seam test (Dec 4, 2026): the rock you see must be the rock you bump into.
//
// For every tile of the 3D terrain (src/world/terrainMesh.ts), Earth's and Europa's, the cut face
// (the rock's cross-section at the playfield, Z = 0) is sampled on a grid and compared with the
// collision (the world's `solid`). Anywhere they disagree must be within 3 units of the rock's edge
// (or in a notch narrower than the 16-unit grid, which is too small to swim into and is smoothed
// over). It also checks that each world's `solid` is the game's collision everywhere except where
// the things drawn as objects are (on Earth the boom gate, the kelp walls, the Corvina, the Fulmar
// and the sanctum's doors; on Europa the song seals and the floes, and the air above the ice).
//
// Run: node scripts/test-terrain-seam.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const terrain = await server.ssrLoadModule('/src/world/terrain.ts');
  const eu = await server.ssrLoadModule('/src/world/europaTerrain.ts');
  const mesh = await server.ssrLoadModule('/src/world/terrainMesh.ts');
  const { TILE, KIND_CUT, EARTH_TERRAIN, EUROPA_TERRAIN } = mesh;
  const STEP = 8;
  const TOL = 3;
  const t0 = performance.now();
  let samples = 0;
  let edgeTiles = 0;
  let slivers = 0;
  const bad = [];

  /** Compare the cut face of each tile `want(x0, y0)` accepts with `world.solid`. */
  const checkTiles = (world, state, want) => {
    const solidAt = world.solid;
    const T = world.tiles;
    for (let ti = T.i0; ti <= T.i1; ti++) {
      for (let tj = T.j0; tj <= T.j1; tj++) {
        const x0 = ti * TILE;
        const y0 = tj * TILE;
        if (!want(x0, y0)) continue;
        const m = mesh.buildTile(ti, tj, world);
        const tris = [];
        for (let k = 0; k < m.index.length; k += 3) {
          const a = m.index[k], b = m.index[k + 1], c = m.index[k + 2];
          if (m.col[a * 4 + 3] !== KIND_CUT) continue;
          // 3D y is up: back to world y.
          tris.push([m.pos[a * 3], -m.pos[a * 3 + 1], m.pos[b * 3], -m.pos[b * 3 + 1], m.pos[c * 3], -m.pos[c * 3 + 1]]);
          assert.equal(m.pos[a * 3 + 2], 0, 'the cut face lies on the playfield');
        }
        // Only the tiles with an edge in them.
        const hasEdge = m.index.length > 0 && [...m.col].some((v, i) => i % 4 === 3 && v === 0);
        if (!hasEdge) continue;
        edgeTiles++;
        // Bucket the triangles by 32-unit cells.
        const B = 32;
        const buckets = new Map();
        for (const t of tris) {
          const bx0 = Math.floor(Math.min(t[0], t[2], t[4]) / B), bx1 = Math.floor(Math.max(t[0], t[2], t[4]) / B);
          const by0 = Math.floor(Math.min(t[1], t[3], t[5]) / B), by1 = Math.floor(Math.max(t[1], t[3], t[5]) / B);
          for (let bx = bx0; bx <= bx1; bx++) for (let by = by0; by <= by1; by++) {
            const key = bx * 100003 + by;
            let l = buckets.get(key);
            if (!l) buckets.set(key, (l = []));
            l.push(t);
          }
        }
        const covered = (x, y) => {
          const l = buckets.get(Math.floor(x / B) * 100003 + Math.floor(y / B));
          if (!l) return false;
          for (const [ax, ay, bx, by, cx, cy] of l) {
            const d1 = (x - bx) * (ay - by) - (ax - bx) * (y - by);
            const d2 = (x - cx) * (by - cy) - (bx - cx) * (y - cy);
            const d3 = (x - ax) * (cy - ay) - (cx - ax) * (y - ay);
            const neg = d1 < 0 || d2 < 0 || d3 < 0;
            const pos = d1 > 0 || d2 > 0 || d3 > 0;
            if (!(neg && pos)) return true;
          }
          return false;
        };
        for (let y = y0 + STEP / 2; y < y0 + TILE; y += STEP) {
          for (let x = x0 + STEP / 2; x < x0 + TILE; x += STEP) {
            samples++;
            const solid = solidAt(x, y);
            if (covered(x, y) === solid) continue;
            // Allowed only right at the edge: is there a change of solidity within TOL?
            let near = false;
            for (let a = 0; a < 16 && !near; a++) {
              const ang = (a / 16) * Math.PI * 2;
              if (solidAt(x + Math.cos(ang) * TOL, y + Math.sin(ang) * TOL) !== solid) near = true;
            }
            if (near) continue;
            // A notch or sliver narrower than the grid (under 16 units across) can be smoothed over:
            // nothing that small can be swum into. Counted, not failed.
            let sliver = false;
            for (let a = 0; a < 16 && !sliver; a++) {
              const ang = (a / 16) * Math.PI * 2;
              if (solidAt(x + Math.cos(ang) * 8, y + Math.sin(ang) * 8) !== solid) sliver = true;
            }
            if (sliver) slivers++;
            else bad.push({ world: world.id, x, y, solid, state });
          }
        }
      }
    }
  };

  // ---- Earth: with the tunnels shut, then (only the tunnels' tiles) open ----
  for (const state of [false, true]) {
    terrain.hidden.open = terrain.seam.open = terrain.cleft.open = state;
    checkTiles(EARTH_TERRAIN, state ? 'tunnels open' : 'tunnels shut', (x0, y0) =>
      y0 >= 0 &&
      (!state || (x0 < 19900 && x0 + TILE > 19300 && y0 < 1700 && y0 + TILE > 1400) || (x0 < 27600 && x0 + TILE > 26500 && y0 < 2400 && y0 + TILE > 1900) || (x0 < 29600 && x0 + TILE > 28600 && y0 < 4300 && y0 + TILE > 3800)),
    );
  }
  terrain.hidden.open = terrain.seam.open = terrain.cleft.open = false;

  // rockSolid is isSolid but for the objects drawn on their own.
  const objects = [
    [terrain.BOOM_X - 20, terrain.BOOM_X + 20, -100, terrain.SHELF.floor + 10],
    [terrain.KELP_WALL.x0, terrain.KELP_WALL.x1, terrain.KELP_WALL.y0, terrain.KELP_WALL.y1],
    [terrain.FOREST_KELP_WALL.x0, terrain.FOREST_KELP_WALL.x1, terrain.FOREST_KELP_WALL.y0, terrain.FOREST_KELP_WALL.y1],
    [25400, 26900, -100, 3000], // the Corvina
    [29000, 32500, 7250, 99999], // the sanctum's doors
    [31200, 32200, -100, 99999], // the Fulmar
  ];
  const inObject = (x, y) => objects.some(([a, b, c, d]) => x >= a && x <= b && y >= c && y <= d);
  let objMismatch = 0;
  for (let x = terrain.WORLD_X0 + 5; x < terrain.WORLD_W; x += 23) {
    for (let y = 5; y < Math.min(terrain.WORLD_H, x < terrain.TRENCH.x0 - 300 ? 2400 : terrain.WORLD_H); y += 17) {
      if (terrain.rockSolid(x, y) !== terrain.isSolid(x, y)) {
        if (inObject(x, y)) objMismatch++;
        else bad.push({ world: 'earth', x, y, solid: terrain.rockSolid(x, y), state: 'isSolid' });
      }
    }
  }

  // ---- Europa: with the skylight whole, then broken (its tiles only) ----
  for (const broken of [false, true]) {
    eu.setEuropaBroken(broken, [], []);
    checkTiles(EUROPA_TERRAIN, broken ? 'skylight broken' : 'skylight whole', (x0) => !broken || Math.abs(x0 + TILE / 2 - eu.SKYLIGHT.x) < TILE);
  }
  // europaRock is europaSolid but for the song seals and the floes (drawn on their own), and the air above the ice.
  eu.setEuropaBroken(false, [], []);
  let euObj = 0;
  for (let x = 5; x < eu.EUROPA_W; x += 23) {
    for (let y = -40; y < eu.ABYSS.floor + 600; y += 17) {
      if (mesh.europaRock(x, y) === eu.europaSolid(x, y)) continue;
      const seal = eu.SEALS.some((s) => Math.abs(x - s.x) < 36);
      if (seal || eu.floeAt(x, y) !== null) euObj++;
      else bad.push({ world: 'europa', x, y, solid: mesh.europaRock(x, y), state: 'europaSolid' });
    }
  }

  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  if (bad.length) {
    console.error(`Seam test: ${bad.length} places where the 3D cut face and the collision disagree by more than ${TOL} units:`);
    for (const b of bad.slice(0, 25)) console.error(`  ${b.world} (${b.x}, ${b.y}) rock=${b.solid} ${b.state}`);
  }
  assert.equal(bad.length, 0, 'the 3D terrain must match the collision');
  console.log(
    `Seam test passed: ${samples} samples in ${edgeTiles} tiles with edges (Earth and Europa), within ${TOL} units (${slivers} samples in notches under 16 units wide smoothed over; ${objMismatch} differences inside Earth's objects drawn on their own, ${euObj} in Europa's seals and floes), ${secs}s.`,
  );
} finally {
  await server.close();
}
