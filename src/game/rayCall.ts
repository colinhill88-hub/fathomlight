/**
 * A called floe ray swimming over to Kestrel (no drawing here): straight at him, along under a
 * floe, or down (then up) past whatever is in the way. It gives up when it stops getting closer.
 */
export interface RayCall {
  best: number;
  stuck: number;
  detour: 1 | -1;
}
export const newRayCall = (): RayCall => ({ best: Infinity, stuck: 0, detour: 1 });

/** How close it comes before it waits, how fast it swims, and the seconds it looks for a way round. */
export const RAY_NEAR = 120;
const RAY_CALL_SPEED = 380;
const RAY_LOST = 8;

/** Move the ray one frame towards (tx, ty). Changes `ray` and `call`. */
export function stepRayCall(
  ray: { x: number; y: number },
  call: RayCall,
  tx: number,
  ty: number,
  dt: number,
  solid: (x: number, y: number) => boolean,
): 'coming' | 'here' | 'lost' {
  const dx = tx - ray.x;
  const dy = ty - ray.y;
  const d = Math.hypot(dx, dy);
  if (d < RAY_NEAR) return 'here';
  if (d < call.best - 20) {
    call.best = d;
    call.stuck = 0;
  } else call.stuck += dt;
  if (call.stuck >= RAY_LOST) return 'lost';
  const step = Math.min(d, RAY_CALL_SPEED * dt);
  const nx = ray.x + (dx / d) * step;
  const ny = ray.y + (dy / d) * step;
  const ax = ray.x + Math.sign(dx) * step;
  if (!solid(nx, ny)) {
    ray.x = nx;
    ray.y = ny;
    call.detour = 1;
  } else if (Math.abs(dx) > 60 && !solid(ax, ray.y)) ray.x = ax;
  else if (!solid(ray.x, ray.y + call.detour * step)) ray.y += call.detour * step;
  else if (call.detour > 0) call.detour = -1;
  else return 'lost';
  return 'coming';
}
