/**
 * The camera the 3D layers share (the backdrop and the 3D terrain), so they line up with each other
 * and with the 2D playfield.
 *
 * The eye sits EYE_D in front of the playfield plane (Z = 0). On Earth it is raised a little above
 * the 2D camera's centre and the lens is shifted down to match (an off-axis "tilt", Colin and Claude,
 * Dec 4, 2026), so the camera looks slightly down on the ground and shows more of its top, while
 * everything on the playfield plane stays exactly where the 2D camera puts it. `?tilt=0` turns it off
 * (to compare); `?tilt=<units>` sets the rise.
 */

export const EYE_D = 1400;
export const NEAR = 80;
export const FAR = 16000;

const tiltQuery = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('tilt') : null;
/** How far the eye is raised above the camera's centre (world units). About 9° at EYE_D. */
export const TILT_H = tiltQuery === null ? 220 : Math.max(0, Math.min(600, Number(tiltQuery) || 0));

/**
 * The rise for this camera height: near the surface it eases off, so the eye never goes above the
 * water while the camera is under it (the sea would then be seen from above).
 */
export function tiltFor(camCY: number, earth: boolean): number {
  if (!earth || TILT_H <= 0) return 0;
  return Math.min(TILT_H, Math.max(0, (camCY - 20) * 0.7));
}

export interface View3D {
  /** Column-major projection, for `gl_Position = P * (world - eye)`. */
  P: Float32Array;
  eye: [number, number, number];
  /** Focal length (in NDC units per unit of view slope). */
  f: number;
  aspect: number;
  /** The lens shift in NDC y (f·h/EYE_D). */
  shift: number;
}

/** The 3D camera for a 2D camera centred on (camCX, camCY) at this zoom (CSS px per world unit). */
export function view3d(camCX: number, camCY: number, zoom: number, cssW: number, cssH: number, h: number): View3D {
  const viewH = cssH / zoom;
  const f = (2 * EYE_D) / viewH;
  const aspect = cssW / cssH;
  const nf = 1 / (NEAR - FAR);
  const shift = (f * h) / EYE_D;
  const P = new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, -shift, (FAR + NEAR) * nf, -1, 0, 0, 2 * FAR * NEAR * nf, 0]);
  return { P, eye: [camCX, -camCY + h, EYE_D], f, aspect, shift };
}
