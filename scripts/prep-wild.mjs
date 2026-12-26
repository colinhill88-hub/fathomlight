// Turn the P55 to P63 paintings (distant hills, wild plants, anemones, the moon jelly, the caves' stone and kelp, old machines, the wreck shelf, the Sanctum's door, the shelf's scrap and drill seam, the Sanctum's heart, the trench's vents and probe, the lamp post and chain links) into what the game loads.
// Usage: node scripts/prep-wild.mjs <hills|life|caves|machines|shelf|door|scrap|heart|trench|iron> <folder of the .png masters>   (Node 22 and Chrome)
// See docs/art/SOURCES.md for the paintings.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MASTERS = {
  hills: ['range-a', 'range-b', 'tables-a', 'tables-b', 'tables-c'],
  life: ['seagrass', 'bladder', 'moss', 'anemone', 'moonjelly'],
  caves: ['hanging', 'standing', 'stalactites', 'rubble', 'kelpwall', 'kelpmat', 'stumps'],
  machines: ['boom', 'relay', 'strongbox', 'cradle'],
  shelf: ['salvage', 'hatch', 'vane', 'hinge', 'rocks'],
  door: ['door', 'dooropen', 'lock'],
  scrap: ['scrap', 'chain', 'slump', 'seam', 'crystal'],
  heart: ['heart', 'lens'],
  // 'vent' is the older vent painting (src/art/cut/landmarks/trench_vent.webp as a .png), for its light only.
  trench: ['probe', 'vents', 'smoke', 'vent'],
  iron: ['bracket', 'links'],
};
const [set, dir] = process.argv.slice(2);
if (!MASTERS[set] || !dir) throw new Error('Usage: node scripts/prep-wild.mjs <hills|life|caves|machines|shelf|door|scrap|heart|trench|iron> <folder>');
const out = join(fileURLToPath(new URL('..', import.meta.url)), 'src/art', set === 'hills' ? 'hills' : 'wild');
mkdirSync(out, { recursive: true });

/** Runs in the page. */
async function prep(src, set) {
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const pixels = (c) => c.getContext('2d', { willReadFrequently: true });
  const load = async (n) => { const i = new Image(); i.src = src[n]; await i.decode(); const c = canvas(i.width, i.height); pixels(c).drawImage(i, 0, 0); return c; };
  const files = {}, RIM = 0.478; // RIM: where the jelly's bell ends, as a share of the picture's height
  const write = (name, c, w, q = 0.86, steps = 0) => {
    const h = Math.round((c.height * w) / c.width), s = canvas(w, h), g = s.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, w, h);
    // The see-through part is stored without loss, so fewer steps in it make a much smaller file.
    if (steps) {
      const d = g.getImageData(0, 0, w, h), k = 255 / steps;
      for (let i = 3; i < d.data.length; i += 4) d.data[i] = Math.round(Math.round(d.data[i] / k) * k);
      g.putImageData(d, 0, 0);
    }
    files[name] = { data: s.toDataURL('image/webp', q).split(',')[1], w, h };
  };

  if (set === 'hills') {
    /** Paler paint is thinner: the white of the paper goes clear, and so does the painted mist. What is left is light and nearly grey, for the game to colour with the water. */
    const haze = async (n) => {
      const c = await load(n), g = pixels(c), d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const l = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11;
        const a = Math.max(0, Math.min(1, (247 - l) / 74));
        // The paint under the white.
        const under = a > 0.02 ? Math.max(0, (l - 255 * (1 - a)) / a) : 0;
        const v = 122 + 92 * Math.max(0, Math.min(1, (under - 55) / 125));
        for (let k = 0; k < 3; k++) p[i + k] = Math.max(0, Math.min(255, 172 + (v + (p[i + k] - l) * 0.35 - 172) * a ** 3));
        p[i + 3] = 255 * a * a * (3 - 2 * a);
      }
      g.putImageData(d, 0, 0);
      return c;
    };
    const W = 2048, H = 768;
    /** [painting, x, foot, width, flip, strength], far to near. Drawn again a period away, so the strip's ends meet. */
    const strip = async (name, body, parts) => {
      const c = canvas(W, H), g = pixels(c);
      g.imageSmoothingQuality = 'high';
      for (const [n, x, foot, w, flip, strength] of parts) {
        const art = await haze(n), h = (art.height * w) / art.width;
        g.globalAlpha = strength;
        for (const at of [x - W, x, x + W]) {
          g.save();
          g.translate(at + w / 2, foot - h);
          if (flip) g.scale(-1, 1);
          g.drawImage(art, -w / 2, 0, w, h);
          g.restore();
        }
      }
      // One quiet body under them all: every flank runs on down at an easy slope, so no hill ends in mid-water.
      const d = g.getImageData(0, 0, W, H).data, sky = new Float32Array(W);
      let crest = H;
      for (let px = 0; px < W; px++) {
        let py = 0;
        while (py < H && d[(py * W + px) * 4 + 3] < 110) py++;
        sky[px] = Math.min(py, body);
        crest = Math.min(crest, py);
      }
      const slope = 0.34, flank = sky.slice();
      for (let k = 1; k < W * 2; k++) flank[k % W] = Math.min(flank[k % W], flank[(k - 1) % W] + slope);
      for (let k = W * 2; k > 0; k--) flank[k % W] = Math.min(flank[k % W], flank[(k + 1) % W] + slope);
      const ease = (v) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };
      const layer = (R, start, reach, most) => {
        const c2 = canvas(W, H), m = pixels(c2), b = m.createImageData(W, H);
        for (let px = 0; px < W; px++) {
          let line = 0;
          for (let k = -R; k <= R; k++) line += flank[(px + k + W) % W] / (R * 2 + 1);
          for (let py = 0; py < H; py++) {
            const i = (py * W + px) * 4;
            b.data[i] = 184; b.data[i + 1] = 188; b.data[i + 2] = 186;
            b.data[i + 3] = 255 * most * ease((py - line - start) / reach);
          }
        }
        m.putImageData(b, 0, 0);
        return c2;
      };
      g.globalAlpha = 1;
      // The paint itself quietens into that body from the shoulders down.
      g.globalCompositeOperation = 'source-atop';
      g.drawImage(layer(60, 50, 230, 0.92), 0, 0);
      g.globalCompositeOperation = 'destination-over';
      g.drawImage(layer(14, 6, 60, 1), 0, 0);
      // Everything sinks out of sight towards the bottom.
      g.globalCompositeOperation = 'destination-in';
      const fade = g.createLinearGradient(0, H - 240, 0, H);
      fade.addColorStop(0, '#000');
      fade.addColorStop(1, 'transparent');
      g.fillStyle = fade;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      write(name, c, 1536, 0.62, 40);
      files[name].crest = crest / H;
    };
    await strip('far', 470, [['range-a', -160, 500, 1750, false, 1], ['range-b', 1130, 505, 1350, true, 1]]);
    await strip('mid', 500, [['range-b', -300, 520, 1500, false, 0.85], ['tables-a', 60, 590, 1280, false, 1], ['tables-b', 1120, 585, 1120, true, 1]]);
    await strip('near', 540, [['tables-a', 1180, 560, 1150, true, 0.9], ['tables-c', 260, 610, 1300, false, 1], ['tables-b', -420, 600, 1000, false, 1]]);
    return files;
  }

  /** White goes clear, between the leaves too; with `solid`, only the white joined to the edge of the picture. A lower `pale` takes painted sand with it. */
  const cut = async (n, solid = false, pale = 240) => {
    const c = await load(n), g = pixels(c), W = c.width, H = c.height, d = g.getImageData(0, 0, W, H), p = d.data, clear = new Uint8Array(W * H);
    const low = (i) => Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]);
    for (let i = 0; i < W * H; i++) clear[i] = !solid && low(i) > pale ? 1 : 0;
    if (solid) {
      const stack = [0];
      clear[0] = 1;
      while (stack.length) {
        const i = stack.pop(), x = i % W;
        for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (k >= 0 && k < W * H && !clear[k] && low(k) > pale) { clear[k] = 1; stack.push(k); }
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (clear[i]) { p[i * 4 + 3] = 0; continue; }
      let edge = false;
      for (let k = -2; k <= 2 && !edge; k++) for (let j = -2; j <= 2; j++) if (clear[Math.max(0, Math.min(H - 1, y + k)) * W + Math.max(0, Math.min(W - 1, x + j))]) { edge = true; break; }
      if (!edge) continue;
      const a = Math.max(0, Math.min(1, (250 - low(i)) / 90));
      for (let k = 0; k < 3; k++) p[i * 4 + k] = a > 0.02 ? Math.max(0, (p[i * 4 + k] - 255 * (1 - a)) / a) : 0;
      p[i * 4 + 3] = a * 255;
    }
    g.putImageData(d, 0, 0);
    return c;
  };
  const box = (c, x0 = 0, x1 = c.width, y0 = 0, y1 = c.height, over = 60) => {
    const w = x1 - x0, h = y1 - y0, p = pixels(c).getImageData(x0, y0, w, h).data;
    let l = w, r = 0, t = h, b = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > over) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    const s = canvas(r - l + 1, b - t + 1);
    s.getContext('2d').drawImage(c, x0 + l, y0 + t, s.width, s.height, 0, 0, s.width, s.height);
    return s;
  };
  /** Without the flecks that hang loose beside it. */
  const tidy = (c) => {
    const g = pixels(c), W = c.width, H = c.height, d = g.getImageData(0, 0, W, H), p = d.data, group = new Int32Array(W * H), sizes = [0];
    for (let s = 0; s < W * H; s++) {
      if (group[s] || p[s * 4 + 3] < 16) continue;
      const id = sizes.length, stack = [s];
      sizes.push(0);
      group[s] = id;
      while (stack.length) {
        const i = stack.pop(), x = i % W, y = (i - x) / W;
        sizes[id]++;
        for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) {
          const q = (y + k) * W + x + j;
          if (x + j >= 0 && x + j < W && y + k >= 0 && y + k < H && !group[q] && p[q * 4 + 3] >= 16) { group[q] = id; stack.push(q); }
        }
      }
    }
    const most = Math.max(...sizes);
    for (let i = 0; i < W * H; i++) if (group[i] && sizes[group[i]] < most * 0.03) p[i * 4 + 3] = 0;
    g.putImageData(d, 0, 0);
    return c;
  };
  /** The separate things standing in a row, left to right. */
  const row = (c, count) => {
    const p = pixels(c).getImageData(0, 0, c.width, c.height).data, spans = [], full = [];
    let from = -1, gap = 0;
    for (let x = 0; x <= c.width; x++) {
      let n = 0;
      if (x < c.width) for (let y = 0; y < c.height; y++) if (p[(y * c.width + x) * 4 + 3] > 90) n++;
      full.push(n);
      if (n > 1) { if (from < 0) from = x; gap = 0; } else if (from >= 0 && (++gap > 9 || x === c.width)) { if (x - gap - from > 24) spans.push([from, x - gap + 1]); from = -1; gap = 0; }
    }
    // Two whose tips meet: part them where there is least paint.
    while (spans.length && spans.length < count) {
      const at = spans.reduce((best, [a, b], i) => (b - a > spans[best][1] - spans[best][0] ? i : best), 0), [a, b] = spans[at], w = b - a;
      let mid = Math.round(a + w / 2);
      for (let x = Math.round(a + w * 0.3); x < a + w * 0.7; x++) if (full[x] < full[mid]) mid = x;
      spans.splice(at, 1, [a, mid], [mid, b]);
    }
    return spans.map(([a, b]) => box(tidy(box(c, a, b))));
  };
  /** Without the strips of painted shadow and sand that stick out beside its foot. */
  const trim = (c) => {
    const p = pixels(c).getImageData(0, 0, c.width, c.height).data, tall = [];
    for (let x = 0; x < c.width; x++) { let n = 0; for (let y = 0; y < c.height; y++) if (p[(y * c.width + x) * 4 + 3] > 90) n++; tall.push(n); }
    const least = Math.max(...tall) * 0.16;
    let a = 0, b = c.width;
    while (tall[a] < least) a++;
    while (tall[b - 1] < least) b--;
    return box(c, a, b);
  };
  /** Without the thin ground line painted under it: a last run of paint in a column that is only a few dots tall. */
  const unline = (c) => {
    const g = pixels(c), W = c.width, H = c.height, d = g.getImageData(0, 0, W, H), p = d.data, on = (x, y) => p[(y * W + x) * 4 + 3] > 40;
    for (let x = 0; x < W; x++) {
      let foot = H - 1;
      while (foot > H * 0.9 && !on(x, foot)) foot--;
      let top = foot;
      while (top > 0 && on(x, top)) top--;
      if (foot > H * 0.9 && foot - top < H * 0.045) for (let y = top; y < H; y++) p[(y * W + x) * 4 + 3] = 0;
    }
    g.putImageData(d, 0, 0);
    return box(tidy(c));
  };
  /** White closed in by paint (the eye of a ring, the gap behind a hose) goes clear too. */
  const pierce = (c, least = 60) => {
    const g = pixels(c), W = c.width, H = c.height, d = g.getImageData(0, 0, W, H), p = d.data, seen = new Uint8Array(W * H);
    const white = (i) => p[i * 4 + 3] > 200 && Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]) > 243;
    for (let s = 0; s < W * H; s++) {
      if (seen[s] || !white(s)) continue;
      const stack = [s], part = [];
      seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(), x = i % W;
        part.push(i);
        for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (k >= 0 && k < W * H && !seen[k] && white(k)) { seen[k] = 1; stack.push(k); }
      }
      if (part.length < least) continue;
      for (const i of part) for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) { const q = (i + k * W + j) * 4 + 3; if (q > 0 && q < p.length) p[q] = 0; }
    }
    g.putImageData(d, 0, 0);
    return c;
  };
  const items = [];
  const add = (name, c, scale) => items.push({ name, c, w: Math.round(c.width * scale), h: Math.round(c.height * scale) });
  const need = (list, n, what) => { if (list.length !== n) throw new Error(what + ': found ' + list.length + ' of ' + n); return list; };
  /** The top (or foot) of a stone melts into the rock it grows from. */
  const melt = (c, share, foot = false) => {
    const g = pixels(c), h = c.height, fade = g.createLinearGradient(0, foot ? h : 0, 0, foot ? h * (1 - share) : h * share);
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(1, '#000');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = fade;
    g.fillRect(0, 0, c.width, h);
    g.globalCompositeOperation = 'source-over';
    return c;
  };
  /** Its edge sinks softly into the rock round it. */
  const sink = (c, px) => {
    const g = pixels(c), m = canvas(c.width, c.height), mg = m.getContext('2d');
    mg.filter = 'blur(' + px + 'px)';
    mg.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), s = mg.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.data.length; i += 4) d.data[i] *= Math.max(0, Math.min(1, (s[i] / 255 - 0.5) / 0.42));
    g.putImageData(d, 0, 0);
    return c;
  };
  /** The light in carved grooves: wherever the paint is darker than the stone round it, by how far within(x, y, solid) lets it. */
  const grooves = (a, within) => {
    const W = a.width, H = a.height, soft = canvas(W, H), sg = pixels(soft);
    sg.filter = 'blur(14px)';
    sg.drawImage(a, 0, 0);
    const near = sg.getImageData(0, 0, W, H).data, own = pixels(a).getImageData(0, 0, W, H).data;
    const lines = canvas(W, H), lg = pixels(lines), out = lg.createImageData(W, H);
    const lum = (q, i) => q[i] * 0.3 + q[i + 1] * 0.59 + q[i + 2] * 0.11;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const dark = Math.max(0, Math.min(1, (lum(near, i) - lum(own, i) - 14) / 46)) * within(x, y, near[i + 3]);
      out.data[i] = out.data[i + 1] = out.data[i + 2] = 255;
      out.data[i + 3] = own[i + 3] > 200 ? 255 * dark : 0;
    }
    lg.putImageData(out, 0, 0);
    // A crisp line with a soft bloom round it.
    const glow = canvas(W, H), gg = glow.getContext('2d');
    gg.filter = 'blur(5px)';
    gg.globalAlpha = 0.7;
    gg.drawImage(lines, 0, 0);
    gg.filter = 'none';
    gg.globalAlpha = 1;
    gg.drawImage(lines, 0, 0);
    return glow;
  };
  /** The hot light in painted cracks and craters: the paint that glows orange, with a soft bloom round it. */
  const embers = (a, [hot, warm, red] = [222, 118, 28]) => {
    const W = a.width, H = a.height, own = pixels(a).getImageData(0, 0, W, H).data, lines = canvas(W, H), lg = pixels(lines), out = lg.createImageData(W, H);
    const up = (v) => Math.max(0, Math.min(1, v));
    for (let i = 0; i < own.length; i += 4) {
      const [r, gr, b] = [own[i], own[i + 1], own[i + 2]];
      out.data[i] = 255;
      out.data[i + 1] = Math.min(255, gr * 1.08 + 12);
      out.data[i + 2] = b;
      out.data[i + 3] = own[i + 3] > 200 ? 255 * up((r - hot) / 26) * up((r - b - warm) / 50) * up((r - gr - red) / 40) : 0;
    }
    lg.putImageData(out, 0, 0);
    const glow = canvas(W, H), gg = glow.getContext('2d');
    gg.filter = 'blur(9px)';
    gg.globalAlpha = 0.8;
    gg.drawImage(lines, 0, 0);
    gg.filter = 'none';
    gg.globalAlpha = 1;
    gg.drawImage(lines, 0, 0);
    return glow;
  };
  if (set === 'machines') {
    const [beam, post] = need(row(pierce(await cut('boom', true))), 2, 'boom');
    add('beam', beam, 620 / beam.height);
    add('post', post, 620 / post.height);
    const [relay, float] = need(row(pierce(await cut('relay', true, 150))), 2, 'relay').map(trim);
    add('relay', relay, 160 / relay.height);
    add('float', float, 150 / float.width);
    const [shut, open] = need(row(await cut('strongbox', true, 195)), 2, 'strongbox').map(trim);
    for (const [n, c] of [['box_shut', shut], ['box_open', open]]) add(n, c, 170 / shut.width);
    const cradle = box(tidy(await cut('cradle')));
    add('cradle', cradle, 170 / cradle.width);
  } else if (set === 'shelf') {
    const [drum, propeller, engine] = need(row(pierce(await cut('salvage', true, 170))), 3, 'salvage').map((c) => unline(trim(c)));
    add('drum', drum, 190 / drum.width);
    add('propeller', propeller, 165 / propeller.width);
    add('engine', engine, 205 / engine.width);
    const [shut, open] = need(row(await cut('hatch', true)), 2, 'hatch');
    add('hatch_shut', shut, 120 / shut.width);
    add('hatch_open', open, 166 / open.width);
    const vane = box(tidy(pierce(await cut('vane', true))));
    add('vane', vane, 860 / vane.width);
    const [hinge, locker] = need(row(await cut('hinge', true, 195)), 2, 'hinge').map(trim);
    add('hinge', hinge, 150 / hinge.width);
    add('locker', locker, 150 / locker.width);
    need(row(await cut('rocks', true, 215)), 2, 'rocks').map(trim).forEach((c, i) => add('rock_' + (i + 1), melt(c, 0.38, true), 230 / c.width));
  } else if (set === 'door') {
    // Shut and open are cut to one frame, so the one fits exactly over the other.
    const shut = tidy(await cut('door', true, 232)), open = tidy(await cut('dooropen', true, 232));
    const p = pixels(shut).getImageData(0, 0, shut.width, shut.height).data;
    let l = shut.width, r = 0, t = shut.height, b = 0;
    for (let y = 0; y < shut.height; y++) for (let x = 0; x < shut.width; x++) if (p[(y * shut.width + x) * 4 + 3] > 60) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    const frame = (c) => { const s = canvas(r - l + 1, b - t + 1); s.getContext('2d').drawImage(c, l, t, s.width, s.height, 0, 0, s.width, s.height); return s; };
    const a = frame(shut), scale = 430 / a.width;
    add('door_shut', a, scale);
    add('door_open', frame(open), scale);
    // The light in the grooves: wherever the paint is darker than the stone round it, inside the rim.
    add('door_light', grooves(a, (x, y) => Math.max(0, Math.min(1, (1 - Math.hypot((x - a.width / 2) / (a.width * 0.485), (y - a.height * 0.45) / (a.height * 0.44))) / 0.04))), scale);
    const lock = box(tidy(pierce(await cut('lock', true), 20000)));
    add('lock', lock, 440 / lock.height);
  } else if (set === 'scrap') {
    // Every piece melts away at the foot, where the silt has it.
    need(row(pierce(await cut('scrap', true))), 5, 'scrap').map(unline).forEach((c, i) => add('plate_' + (i + 1), melt(c, 0.3, true), 150 / c.width));
    need(row(pierce(await cut('chain', true))), 5, 'chain').map(unline).forEach((c, i) => {
      const name = ['chain', 'rib_1', 'heap', 'rib_2', 'cable'][i];
      add(name, melt(c, 0.2, true), name.startsWith('rib') ? 170 / c.height : 160 / c.width);
    });
    const slump = box(tidy(await cut('slump', true)));
    add('slump', slump, 330 / slump.width);
    const seam = box(tidy(await cut('seam', true)));
    add('seam', sink(seam, 8), 480 / seam.height);
    need(row(await cut('crystal', true)), 4, 'crystal').slice(0, 3).forEach((c, i) => add('crystal_' + (i + 1), melt(c, 0.25, true), 110 / c.width));
  } else if (set === 'heart') {
    const heart = box(tidy(await cut('heart', true))), scale = 540 / heart.width;
    add('heart', heart, scale);
    // Not the outline: only where there is stone all round.
    add('heart_light', grooves(heart, (x, y, solid) => Math.max(0, Math.min(1, (solid - 235) / 18))), scale * 0.6);
    // The veil is painted on black: the brighter the paint, the more solid it is.
    const lens = await load('lens'), g = pixels(lens), d = g.getImageData(0, 0, lens.width, lens.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const top = Math.max(p[i], p[i + 1], p[i + 2]), a = Math.max(0, Math.min(1, (top - 14) / 215));
      for (let k = 0; k < 3; k++) p[i + k] = a > 0.02 ? Math.min(255, p[i + k] / Math.max(a, top / 255)) : 0;
      p[i + 3] = 255 * a;
    }
    g.putImageData(d, 0, 0);
    const veil = box(lens, 0, lens.width, 0, lens.height, 24);
    add('lens', veil, 400 / veil.height);
  } else if (set === 'trench') {
    const probe = trim(box(tidy(pierce(await cut('probe', true, 232)))));
    // The pale line of ground between its feet.
    pixels(probe).clearRect(probe.width * 0.16, probe.height * 0.965, probe.width * 0.69, probe.height);
    add('probe', probe, 330 / probe.width);
    for (const [i, c] of need(row(await cut('vents', true, 236)), 3, 'vents').map(unline).entries()) {
      const name = ['vent_fork', 'vent_low', 'plug'][i], scale = (i === 0 ? 330 : 280) / c.height;
      add(name, melt(c, 0.07, true), scale);
      add(name + '_light', embers(c), scale * 0.6);
    }
    const vent = await load('vent');
    add('vent_light', embers(vent, [150, 80, 48]), 170 / vent.width);
    // Smoke is painted on black: the brighter the paint, the more solid it is.
    const smoke = await load('smoke'), g = pixels(smoke), d = g.getImageData(0, 0, smoke.width, smoke.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const top = Math.max(p[i], p[i + 1], p[i + 2]), a = Math.max(0, Math.min(1, (top - 16) / 190));
      for (let k = 0; k < 3; k++) p[i + k] = a > 0.02 ? Math.min(255, p[i + k] / Math.max(a, top / 255)) : 0;
      p[i + 3] = 255 * a;
    }
    g.putImageData(d, 0, 0);
    need(row(smoke, 3), 3, 'smoke').forEach((c, i) => add('smoke_' + (i + 1), c, 150 / c.width));
  } else if (set === 'iron') {
    const post = trim(box(tidy(pierce(await cut('bracket', true, 232)))));
    add('post', post, 110 / post.height);
    need(row(pierce(await cut('links', true, 232))), 2, 'links').forEach((c, i) => { const l = trim(box(c)); add(['link_face', 'link_side'][i], l, 56 / l.height); });
  } else if (set === 'caves') {
    need(row(await cut('hanging', true)), 2, 'hanging').forEach((c, i) => add('hanging_' + (i + 1), melt(c, 0.12), 420 / c.height));
    const mound = melt(box(tidy(await cut('standing', true))), 0.08, true);
    add('standing', mound, 380 / mound.height);
    // Without the thin flat crust they are painted on.
    need(row(await cut('stalactites', true)), 5, 'stalactites').forEach((c, i) => { const s = melt(box(c, 0, c.width, Math.round(c.width * 0.07), c.height), 0.2); add('stalactite_' + (i + 1), s, 140 / s.width); });
    need(row(await cut('rubble', true)), 6, 'rubble').forEach((c, i) => add('rubble_' + (i + 1), c, 150 / c.width));
    for (const [n, w] of [['kelpwall', 340], ['kelpmat', 380]]) { const c = box(tidy(await cut(n))); add(n, c, w / c.width); }
    need(row(await cut('stumps', true)), 5, 'stumps').forEach((c, i) => add('stump_' + (i + 1), c, 60 / c.height));
  } else {
    const grass = need(row(await cut('seagrass'), 6), 6, 'seagrass'), tallest = Math.max(...grass.map((c) => c.height));
    grass.forEach((c, i) => add('grass_' + (i + 1), c, 210 / tallest));
    const bladder = need(row(await cut('bladder')), 4, 'bladder'), high = Math.max(...bladder.map((c) => c.height));
    bladder.forEach((c, i) => add('bladder_' + (i + 1), c, 200 / high));
    need(row(await cut('moss')), 5, 'moss').filter((_, i) => i % 2 === 0).forEach((c, i) => add('moss_' + (i + 1), c, 150 / c.width));
    const parts = need(row(await cut('anemone', true)), 5, 'anemone');
    add('anemone_body', parts[0], 110 / parts[0].width);
    parts.slice(1, 4).forEach((c, i) => add('tentacle_' + (i + 1), c, 120 / c.height));
    // The jelly is painted on black: the brighter the paint, the more solid it is.
    {
      const c = await load('moonjelly'), g = pixels(c), d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const top = Math.max(p[i], p[i + 1], p[i + 2]), a = Math.max(0, Math.min(1, (top - 10) / 205));
        for (let k = 0; k < 3; k++) p[i + k] = a > 0.02 ? Math.min(255, p[i + k] / Math.max(a, top / 255)) : 0;
        p[i + 3] = 255 * a ** 0.8;
      }
      g.putImageData(d, 0, 0);
      const rim = Math.round(c.height * RIM), bell = box(c, 0, c.width, 0, rim, 40), arms = box(c, 0, c.width, rim - 14, c.height, 40);
      const scale = 132 / bell.width;
      add('jelly_bell', bell, scale);
      add('jelly_arms', arms, scale);
    }
  }
  // Packed in shelves, the tallest first.
  const W = 1024, PAD = 8, at = {};
  let x = PAD, y = PAD, shelf = 0;
  for (const it of [...items].sort((a, b) => b.h - a.h)) {
    if (x + it.w + PAD > W) { x = PAD; y += shelf + PAD; shelf = 0; }
    at[it.name] = [x, y, it.w, it.h];
    x += it.w + PAD;
    shelf = Math.max(shelf, it.h);
  }
  const all = canvas(W, y + shelf + PAD), g = pixels(all);
  g.imageSmoothingQuality = 'high';
  for (const it of items) g.drawImage(it.c, ...at[it.name]);
  const sheet = { life: 'life', caves: 'cave', machines: 'machine', shelf: 'shelf', door: 'door', scrap: 'scrap', heart: 'heart', trench: 'trench', iron: 'iron' }[set];
  if (set !== 'life') write(sheet, all, W, 0.76, 32);
  else write(sheet, all, W, 0.84);
  files[sheet].frames = Object.fromEntries(items.map((it) => [it.name, at[it.name]]));
  return files;
}

const input = Object.fromEntries(MASTERS[set].map((n) => [n, `data:image/png;base64,${readFileSync(join(dir, `${n}.png`)).toString('base64')}`]));
const profile = mkdtempSync(join(tmpdir(), 'fl-wild-'));
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=9394', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try { target = (await (await fetch('http://127.0.0.1:9394/json')).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const answer = new Promise((r) => (ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d); }));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(${prep})(${JSON.stringify(input)}, ${JSON.stringify(set)})`, awaitPromise: true, returnByValue: true } }));
  const d = await answer;
  if (d.error || d.result.exceptionDetails) throw new Error(JSON.stringify(d.error ?? d.result.exceptionDetails.exception?.description));
  const files = d.result.result.value;
  let total = 0;
  for (const [n, f] of Object.entries(files)) {
    const bytes = Buffer.from(f.data, 'base64');
    total += bytes.length;
    writeFileSync(join(out, `${n}.webp`), bytes);
    console.log(`${n.padEnd(10)} ${f.w}x${f.h}  ${(bytes.length / 1024).toFixed(0)} KB${f.crest === undefined ? '' : `  highest crest at ${f.crest.toFixed(3)} of the height`}`);
  }
  for (const [n, f] of Object.entries(files)) if (f.frames) writeFileSync(join(out, `${n}.json`), `{\n  "size": [${f.w}, ${f.h}],\n  "frames": {\n${Object.entries(f.frames).map(([n, r]) => `    "${n}": [${r.join(', ')}]`).join(',\n')}\n  }\n}\n`);
  console.log(`${(total / 1024).toFixed(0)} KB in all`);
} finally {
  proc.kill();
  await new Promise((r) => setTimeout(r, 400));
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome still closing */ }
}
