/**
 * The dive watch (Colin's request after milestone 1; redesigned Nov 24, 2026; made minimal
 * Nov 29, 2026, with the rest of the UI: "total minimalism, Swedish influence").
 *
 * A flat dark disc with one thin ring and a number:
 *  - the ring is the air: it empties clockwise from 12 o'clock; off-white when there's plenty,
 *    sand when getting low, pulsing clay when nearly gone, and it eases back when refilling;
 *  - the number is the depth in metres (sand near crush depth, pulsing clay past it);
 *  - under it, the dive time while underwater, and the air's seconds once it runs low;
 *  - two thin inner arcs appear only when they matter: suit damage (top) and the bag's load
 *    (bottom, with its weight in kg).
 * No bezel, ticks, needle, glare or labels: the painted world is the ornament.
 */

const TEXT = '#ece8df';
const DIM = 'rgba(236, 232, 223, 0.58)';
const LOW = '#d8c9a6';
const BAD = '#dc9a7e';
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export class DiveWatch {
  private ctx: CanvasRenderingContext2D;
  private size = 0;
  private dpr = 1;
  private last = 0;
  private shownFrac = -1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  private fit(): void {
    const size = this.canvas.clientWidth || 118;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (size !== this.size || dpr !== this.dpr) {
      this.size = size;
      this.dpr = dpr;
      this.canvas.width = Math.round(size * dpr);
      this.canvas.height = Math.round(size * dpr);
    }
  }

  /** oxygen and max in seconds; depth in metres; diveTime in seconds. Redraws at most ~30 times a second. */
  draw(
    now: number,
    oxygen: number,
    max: number,
    depth: number,
    diveTime: number,
    atSurface: boolean,
    bag: { kg: number; rated: number; max: number } = { kg: 0, rated: 1, max: 1 },
    suit = 1,
    /** Milestone 10: the suit's (or the sub's) crush depth in metres; the depth turns amber near it and red past it. */
    limit = Infinity,
  ): void {
    if (now - this.last < 33) return;
    const dt = this.last > 0 ? Math.min(0.15, (now - this.last) / 1000) : 0.05;
    this.last = now;
    this.fit();
    const c = this.ctx;
    const S = this.size;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, S, S);
    const cx = S / 2;
    const cy = S / 2;
    const R = S / 2 - 1;
    const targetFrac = Math.max(0, Math.min(1, oxygen / max));
    if (this.shownFrac < 0) this.shownFrac = targetFrac;
    else this.shownFrac += (targetFrac - this.shownFrac) * (1 - Math.exp(-10 * dt));
    const frac = this.shownFrac;

    const low = targetFrac < 0.35;
    const critical = targetFrac < 0.15;
    const pulse = critical ? 0.55 + 0.45 * Math.sin(now / 120) : 1;

    // The disc: one flat tone and a hairline, like the panels.
    c.fillStyle = 'rgba(18, 24, 26, 0.9)';
    c.beginPath();
    c.arc(cx, cy, R - 0.5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    c.lineWidth = 1;
    c.stroke();

    // The air ring.
    const ringR = R - S * 0.085;
    const ringW = Math.max(2.5, S * 0.035);
    c.lineCap = 'round';
    c.lineWidth = ringW;
    c.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    c.beginPath();
    c.arc(cx, cy, ringR, 0, Math.PI * 2);
    c.stroke();
    if (frac > 0.002) {
      c.globalAlpha = pulse;
      c.strokeStyle = critical ? BAD : low ? LOW : TEXT;
      c.beginPath();
      c.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
    }

    // Suit damage (top) and the bag's load (bottom): thin inner arcs, only when they matter.
    const subR = ringR - S * 0.075;
    c.lineWidth = Math.max(1.6, S * 0.018);
    if (suit < 0.995) {
      const s0 = Math.PI * 1.25;
      const s1 = Math.PI * 1.75;
      c.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      c.beginPath();
      c.arc(cx, cy, subR, s0, s1);
      c.stroke();
      if (suit > 0.002) {
        c.strokeStyle = suit < 0.35 ? BAD : suit < 0.7 ? LOW : TEXT;
        c.globalAlpha = suit < 0.35 ? 0.6 + 0.4 * Math.sin(now / 110) : 0.9;
        c.beginPath();
        c.arc(cx, cy, subR, s0, s0 + suit * (s1 - s0));
        c.stroke();
        c.globalAlpha = 1;
      }
    }
    const wf = Math.max(0, Math.min(1, bag.kg / bag.max));
    const over = bag.kg > bag.rated + 0.01;
    const full = bag.kg >= bag.max - 0.01;
    if (bag.kg > 0.01) {
      const a0 = Math.PI * 0.75;
      const a1 = Math.PI * 0.25;
      c.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      c.beginPath();
      c.arc(cx, cy, subR, a1, a0);
      c.stroke();
      c.strokeStyle = full ? BAD : over ? LOW : TEXT;
      c.globalAlpha = 0.9;
      c.beginPath();
      c.arc(cx, cy, subR, a0 - wf * (a0 - a1), a0);
      c.stroke();
      c.globalAlpha = 1;
    }

    // The depth, large; the unit small.
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = depth > limit ? (Math.sin(now / 110) > 0 ? BAD : TEXT) : depth > limit - 5 ? LOW : TEXT;
    c.font = `500 ${Math.round(S * 0.2)}px ${FONT}`;
    const dTxt = depth < 10 ? depth.toFixed(1) : String(Math.round(depth));
    c.fillText(dTxt, cx - S * 0.035, cy - S * 0.01);
    const numRight = cx - S * 0.035 + c.measureText(dTxt).width / 2;
    c.font = `400 ${Math.round(S * 0.075)}px ${FONT}`;
    c.fillStyle = DIM;
    c.textAlign = 'left';
    c.fillText('m', numRight + S * 0.02, cy + S * 0.03);
    c.textAlign = 'center';

    // Under it: the air's seconds once low, otherwise the dive time while underwater, and the bag's weight.
    c.font = `400 ${Math.round(S * 0.07)}px ${FONT}`;
    let line = '';
    if (low) {
      c.fillStyle = critical ? BAD : LOW;
      c.globalAlpha = pulse;
      line = `air ${Math.ceil(oxygen)} s`;
    } else if (!atSurface) {
      c.fillStyle = DIM;
      const m = Math.floor(diveTime / 60);
      const sec = Math.floor(diveTime % 60);
      line = `${m}:${String(sec).padStart(2, '0')}`;
    }
    if (line) c.fillText(line, cx, cy + S * 0.15);
    c.globalAlpha = 1;
    if (bag.kg > 0.01) {
      c.fillStyle = full ? BAD : over ? LOW : DIM;
      c.font = `400 ${Math.round(S * 0.06)}px ${FONT}`;
      c.fillText(full ? 'bag full' : `${bag.kg.toFixed(1)} kg`, cx, cy - S * 0.2);
    }
  }
}
