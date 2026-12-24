import { Container, Mesh, MeshGeometry, Texture } from 'pixi.js';
import { smooth } from './terrain';

/** Painted strips: a band of points laid along a line, and an animal's painting that bends as it swims (P40, P42). */
export type Points = { positions: number[]; uvs: number[]; indices: number[] };
export const strip = (): Points => ({ positions: [], uvs: [], indices: [] });
/** Join the last two columns of `rows` points with triangles. */
export function join(p: Points, rows: number): void {
  const n = p.positions.length / 2;
  if (n < rows * 2) return;
  for (let r = 0; r < rows - 1; r++) {
    const a = n - rows * 2 + r;
    const b = n - rows + r;
    p.indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
}
export const meshOf = (p: Points, texture: Texture): Mesh =>
  new Mesh({ geometry: new MeshGeometry({ positions: new Float32Array(p.positions), uvs: new Float32Array(p.uvs), indices: new Uint32Array(p.indices) }), texture });

/** A painted band along a line of ground, laid square to the slope: `up` above the line and `down` below it (less where the ground bends sharply, or it would fold). */
export function groundBand(line: [number, number][], texture: Texture, up: number, down: number | ((x: number) => number), repeat: number): Mesh {
  const p = strip();
  let along = 0;
  let last = -1e9;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i];
    along += Math.hypot(x - line[i - 1][0], y - line[i - 1][1]);
    if (along - last < 22) continue;
    last = along;
    const a = line[Math.max(0, i - 5)];
    const b = line[Math.min(line.length - 1, i + 5)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / l;
    const ny = -(b[0] - a[0]) / l;
    const deep = typeof down === 'number' ? down : down(x);
    p.positions.push(x + nx * up, y + ny * up, x - nx * deep, y - ny * deep);
    p.uvs.push(along / repeat, 0, along / repeat, 1);
    join(p, 2);
  }
  return meshOf(p, texture);
}

const COLS = 16;
export interface Bent {
  body: Container;
  mesh: Mesh;
  rest: Float32Array;
  len: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  swing: number;
  face: number;
}

/** An animal's painting (facing right) on a strip that bends. */
export function bentMesh(texture: Texture, len: number): { mesh: Mesh; rest: Float32Array } {
  const h = (len * texture.height) / texture.width;
  const p = strip();
  for (let i = 0; i <= COLS; i++) {
    const u = i / COLS;
    p.positions.push((u - 0.55) * len, -h / 2, (u - 0.55) * len, h / 2);
    p.uvs.push(u, 0, u, 1);
    join(p, 2);
  }
  return { mesh: meshOf(p, texture), rest: new Float32Array(p.positions) };
}

/** Draw it where it is, swimming: `top` is its best speed, `beat` how quickly the tail follows it. */
export function bend(a: Bent, dt: number, top: number, beat: number): void {
  const speed = Math.hypot(a.vx, a.vy);
  if (Math.abs(a.vx) > top * 0.1) a.face += (Math.sign(a.vx) - a.face) * (1 - Math.exp(-4 * dt));
  a.swing += dt * (1.4 + (speed / top) * beat);
  const p = a.mesh.geometry.getBuffer('aPosition');
  const at = p.data as Float32Array;
  const amp = a.len * (0.018 + 0.035 * Math.min(1, speed / top));
  for (let i = 0; i <= COLS; i++) {
    const tail = 1 - i / COLS;
    const y = Math.sin(a.swing - tail * 2.6) * amp * tail ** 1.6 * 2;
    at[i * 4 + 1] = a.rest[i * 4 + 1] + y;
    at[i * 4 + 3] = a.rest[i * 4 + 3] + y;
  }
  p.update();
  // Turning, it is seen for a moment from the front, never quite flat.
  const f = Math.abs(a.face) < 0.18 ? 0.18 * (a.face < 0 ? -1 : 1) : a.face;
  a.body.scale.x = f;
  a.body.rotation = Math.max(-0.9, Math.min(0.9, Math.atan2(a.vy, Math.max(40, Math.abs(a.vx))))) * smooth(speed / 40) * Math.sign(f);
  a.body.position.set(a.x, a.y);
}
