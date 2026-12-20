// Run with node scripts/test-wash-mask.mjs. No browser, real saves or graphics context.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const { WashMask } = await server.ssrLoadModule('/src/scene/washMask.ts');
  for (const [width, height] of [[384, 177], [384, 256], [192, 384]]) {
    for (const dirt of [0, .015, .12, .5, 1]) {
      for (const tank of [1, 17, 121]) {
        const data = new Uint8ClampedArray(width * height * 4);
        const mask = new WashMask({ data, width, height }, dirt, tank);
        const alpha = () => {
          let sum = 0;
          for (let i = 3; i < data.length; i += 4) sum += data[i];
          return sum;
        };
        const start = alpha(), w = width * 3, h = height * 3;
        assert.equal(mask.remaining, dirt ? 1 : 0);
        assert.equal(mask.wipe(-200, -200, -100, -100, 38, w, h), false);
        assert.equal(mask.wipe(w/2, 0, w/2, 0, 38, w, h), false);
        let partial = false;
        for (let y = 0; y <= h; y += 32) {
          const prev = mask.remaining, count = mask.cleared;
          const hit = mask.wipe(-50, y, w + 50, y, 38, w, h);
          assert.equal(hit, mask.remaining < prev);
          assert.equal(mask.remaining, start ? alpha() / start : 0);
          assert.ok(mask.cleared >= count && mask.cleared <= mask.patches);
          if (mask.cleared && mask.remaining) partial = true;
        }
        assert.equal(mask.remaining, 0);
        assert.equal(mask.cleared, mask.patches);
        assert.equal(partial, !!dirt);
        assert.equal(mask.wipe(w/2, h/2, w/2, h/2, 38, w, h), false);
      }
    }
  }
  console.log('Glass cleaning checks passed across 45 masks.');
} finally {
  await server.close();
}
