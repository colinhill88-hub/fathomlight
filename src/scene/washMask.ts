/** The same low-resolution alpha mask drives the picture, tool feedback and meter. */
export class WashMask {
  private readonly owners: Uint8Array;
  private readonly mass: number[] = [];
  private readonly start: number[] = [];
  private total = 0;
  private left = 0;
  cleared = 0;
  impact = 0;

  constructor(private readonly pixels: ImageData, soil: number, tank: number) {
    const { width: w, height: h, data } = pixels;
    this.owners = new Uint8Array(w * h);
    if (soil < .014) return;
    let seed = tank + 1;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    // Stagger colonies between two lanes clear of the toolbar. Their edges
    // can overlap, but a pixel belongs only to its most opaque colony.
    const count = 3 + Math.round(8 * Math.min(1, soil));
    for (let i = 0; i < count; i++) {
      const cx = w * (.105 + .79 * (i + .22 * (rand() - .5)) / (count - 1));
      const cy = h * ((i % 2 ? .57 : .36) + (rand() - .5) * .095);
      const r = Math.min(w, h) * (.118 + .05 * rand());
      this.mass.push(0);
      for (let y = Math.floor(h * .21); y < h * .73; y++) {
        for (let x = Math.max(0, Math.floor(cx - 2*r)); x < Math.min(w, cx + 2*r); x++) {
          const dx = (x - cx) / (1.45*r), dy = (y - cy) / r;
          const grain = rand();
          const ripple = .15 * Math.sin(x*.43 + y*.22) + .16 * Math.cos(y*.48 - x*.17);
          const density = 1 - dx*dx - dy*dy + ripple + .11 * Math.sin(x*.94 + dy*2);
          if (density <= 0) continue;
          const j = y*w + x, p = j*4;
          const a = Math.round(Math.min(1, density*2.6) * (114 + grain*89));
          if (a <= data[p+3]) continue;
          this.mass[this.owners[j]] -= data[p+3];
          this.owners[j] = i;
          this.mass[i] += a;
          data[p] = 54 + 58*grain + 18*dx;
          data[p+1] = 83 + 55*grain;
          data[p+2] = 51 + 20*grain;
          data[p+3] = a;
        }
      }
    }
    this.start = this.mass.slice();
    this.total = this.left = this.mass.reduce((sum, n) => sum + n, 0);
  }

  get remaining(): number { return this.total ? this.left / this.total : 0; }
  get patches(): number { return this.start.length; }

  /** Sweep the fan along the entire path, including between sparse touch events. */
  wipe(ax: number, ay: number, bx: number, by: number, radius: number, width: number, height: number): boolean {
    this.impact = 0;
    if (!this.left) return false;
    const { width: w, height: h, data } = this.pixels;
    const sx = w / width, sy = h / height;
    const ry = radius * .68;
    const dx = (bx - ax) / radius, dy = (by - ay) / ry;
    const length2 = dx*dx + dy*dy || 1;
    const x0 = Math.max(0, Math.floor((Math.min(ax,bx)-radius)*sx));
    const y0 = Math.max(0, Math.floor((Math.min(ay,by)-ry)*sy));
    const x1 = Math.min(w, Math.ceil((Math.max(ax,bx)+radius)*sx));
    const y1 = Math.min(h, Math.ceil((Math.max(ay,by)+ry)*sy));
    const before = this.left;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const j = y*w+x, p = j*4+3;
      if (!data[p]) continue;
      const u = ((x+.5)/sx-ax)/radius, v = ((y+.5)/sy-ay)/ry;
      const t = Math.max(0, Math.min(1, (u*dx+v*dy)/length2));
      const d2 = (u-t*dx)**2 + (v-t*dy)**2;
      if (d2 >= 1) continue;
      const removed = Math.ceil(data[p]*Math.min(1, (1-d2)*3.7));
      data[p] -= removed;
      this.mass[this.owners[j]] -= removed;
      this.left -= removed;
    }
    if (this.left === before) return false;
    this.impact = Math.min(1, (before - this.left) / (radius * ry * sx * sy * 55));
    // Snap away tiny islands once per colony. Never count their pixels twice.
    let finished = 0;
    const lastPass = this.remaining <= .045;
    for (let i = 0; i < this.mass.length; i++) {
      if (this.mass[i] < 0 || (!lastPass && this.mass[i] > this.start[i] * .075)) continue;
      this.left -= this.mass[i];
      this.mass[i] = -1;
      this.cleared++;
      finished |= 1 << i;
    }
    if (finished) {
      for (let j = 0; j < this.owners.length; j++) {
        if (finished & (1 << this.owners[j])) data[j*4+3] = 0;
      }
    }
    return true;
  }
}
