import { Container, Graphics, type DestroyOptions } from 'pixi.js';

/**
 * Destroys a display tree like `node.destroy({ children: true })` does, and also frees the drawing
 * of every Graphics in it (P10i.1).
 *
 * In Pixi 8 a Graphics frees its own GraphicsContext only when `destroy()` is called with no
 * options. `destroy({ children: true })` destroys the Graphics but leaves its context registered with
 * the renderer until Pixi's GC drops it about a minute later. While it waits, it holds its GPU batch
 * data, and that data goes to Pixi's pool when it is finally dropped. Every base visit tore down
 * about 60 painted Graphics this way.
 *
 * Here each Graphics is destroyed with no options, so its own context is freed and a context it was
 * given (shared or cloned) is left alone, exactly as Pixi does by default. Other nodes get `options`
 * (for example `texture: true` on Sprites). When `options` asks for textures or the context to be
 * destroyed, a Graphics keeps Pixi's own path, unchanged.
 */
export function destroyTree(node: Container, options: DestroyOptions = { children: true }): void {
  if (node.destroyed) return;
  for (const child of node.children.slice()) destroyTree(child, options);
  if (node instanceof Graphics) {
    const more = typeof options === 'object' && (options.texture || options.textureSource || options.context);
    if (more) node.destroy(options);
    else node.destroy();
    return;
  }
  node.destroy(options);
}
