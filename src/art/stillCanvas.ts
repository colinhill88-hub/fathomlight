/**
 * The drawing context for a picture that is painted once and then handed to the GPU as a texture.
 *
 * Chrome keeps an ordinary 2D canvas in graphics memory, on top of the texture made from it. With a few
 * hundred paintings that came to about a gigabyte (Dec 22, 2026). Asking for a canvas that is "read often"
 * keeps it in ordinary memory instead, so each picture is on the GPU once. Canvases redrawn every frame
 * from a WebGL canvas (Kestrel, the wildlife sheets) should stay ordinary: copying those here would be slow.
 */
export function stillContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  return canvas.getContext('2d', { willReadFrequently: true });
}
