import { Texture, type Renderer, type TextureSource } from 'pixi.js';
import { crumb } from '../dev/crashlog';

type Bindable = { source: TextureSource | null };
type Binder = { bind(texture: Bindable, location?: number): void };

/**
 * One destroyed picture must not stop the game. If something is still drawn after its picture was
 * destroyed, Pixi throws ("Cannot read properties of null (reading 'addressModeU')") and its clock never
 * starts again: the playthrough of Dec 24, 2026 froze that way inside the base. Every picture WebGL draws
 * goes through `bind`, so a dead one is drawn as nothing there, and the crash trail names it once.
 */
export function guardTextures(renderer: Renderer): void {
  const system = renderer.texture as unknown as Binder;
  const bind = system.bind.bind(system);
  const told = new WeakSet<object>();
  system.bind = (texture, location) => {
    const source = texture.source;
    if (source && !source.destroyed && source.style) return bind(texture, location);
    if (!told.has(texture)) {
      told.add(texture);
      const name = `${source?.label || 'a picture'} ${source?.width ?? '?'}x${source?.height ?? '?'}`;
      console.warn(`Drawn after it was destroyed: ${name}`);
      crumb(`drew a destroyed picture (${name})`);
    }
    bind(Texture.EMPTY, location);
  };
}
