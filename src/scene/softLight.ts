import { stillContext } from '../art/stillCanvas';
import { Texture } from 'pixi.js';

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(stillContext(canvas)!);
  return Texture.from(canvas);
}

let glow: Texture | undefined;

export function softGlow(): Texture {
  return (glow ??= canvasTexture(128, 128, (ctx) => {
    const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    falloff.addColorStop(0, 'white');
    falloff.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    falloff.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = falloff;
    ctx.fillRect(0, 0, 128, 128);
  }));
}
