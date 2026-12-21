import { audio } from '../audio/engine';
import { ChoirForm } from '../interior/sanctum';
import tubUrl from '../art/intro/intro_03_hold.webp';
import tubLitUrl from '../art/contact/tub-choir.webp';
import { OUTSTANDING_LINE, type ChoirSong, type SongWord } from '../game/choirSong';

/**
 * Milestone 11: first contact, the ending (Colin's choice: call and response,
 * then a reward). In the heart of the sanctum:
 *
 *  1. The Choir rises out of its light well.
 *  2. Three phrases, three, four and five notes long. The Choir sings each in
 *     light (and sound); you answer with the resonator by tapping the same
 *     colours in order. A wrong note only makes it sing the phrase again,
 *     slower: there is no way to fail. Each colour is named after one of the
 *     glow patterns your own creatures taught you.
 *     On the very last note (P26c) the scene cuts to the bathtub of the opening for a few
 *     seconds, where the Choir's colours light the toy diver, and back.
 *  3. It sings back every pattern you raised, as if naming them, and opens
 *     out to fill the room, with a few lines of text.
 *  4. Credits, then "Keep exploring": the game carries on, with its gifts.
 *
 * Keys 1-4 answer on a PC; on the phone, the four big buttons.
 *
 * Phase 23 (Colin: richer, same story): the naming grows with your collection
 * (src/game/choirSong.ts). It names every pattern your book holds, each in its
 * creature's colour, shown under the caption; with a richer collection it takes on
 * your colours (lights circling it, an outer ring), sings in harmony over a held
 * chord, sparkles for rare kinds and shimmers for heirloom and Choir-touched ones,
 * and an outstanding collection gets one special line. A raised creature carried in
 * the jar is an optional companion: after your last phrase the Choir lifts it out in
 * a bubble of light and sings to it alone, and it answers. Without one, nothing
 * changes. After first contact the heart's plinth lets you sing with it again (no
 * gifts, no credits).
 */

/** Phase 23: the companion, as main.ts hands it over. */
export interface ContactCompanion {
  name: string;
  word: SongWord;
  /** Its own call (the creature sound). */
  call(): void;
  choirTouched: boolean;
}

export interface ContactWord {
  /** e.g. "Glowfin · banded". */
  name: string;
}

const NOTE_HZ = [293.66, 369.99, 440, 554.37];
const NOTE_CSS = ['#5ff0ff', '#a27cff', '#ff5ad8', '#ffe7a0'];
/** Milestone 12: gamepad buttons for the four pads (A, B, X, Y; standard mapping 0, 1, 2, 3). */
const PAD_KEY = ['A', 'B', 'X', 'Y'];
const PHRASES = [
  [0, 2, 1],
  [1, 3, 0, 2],
  [2, 0, 3, 1, 0],
];
const LINES = [
  'It sings back every pattern you raised, one by one, as if it were naming them.',
  'Something like a smile goes round it, in rings.',
  'It has waited a very long time for someone to grow light, not only carry it.',
];

/** P26c: the bathtub, in seconds: the warm shot, the Choir's light coming up on it, then back to the heart. */
const TUB = { light: 1.1, lit: 2.9, fade: 4.8, end: 5.6 };
const ease = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

type Phase = 'rise' | 'sing' | 'answer' | 'tub' | 'joy' | 'companion' | 'name' | 'credits' | 'done';

export class Contact {
  active = false;
  /** The resonator sings while you answer (0..1), for the walker's crystal. */
  singing = 0;
  private phase: Phase = 'rise';
  private t = 0;
  private round = 0;
  private slow = 1;
  private noteI = 0;
  private answer: number[] = [];
  private el: HTMLDivElement | null = null;
  private caption!: HTMLDivElement;
  private pads: HTMLButtonElement[] = [];
  private onDone: () => void = () => {};
  private words: ContactWord[] = [];
  private nameI = 0;
  /** Phase 23. */
  private song: ChoirSong | null = null;
  private lines: string[] = LINES;
  private each = 0.55;
  private nameTime = LINES.length * 5 + 1;
  private wordEl: HTMLDivElement | null = null;
  private mate: ContactCompanion | null = null;
  private mateStep = 0;
  private replay = false;
  /** P26c: the bathtub shot and the same shot in the Choir's light. */
  private tub: { box: HTMLDivElement; shots: HTMLImageElement[] } | null = null;
  private tubNote = 0;
  /** Phase 23: the companion's bubble of light (0..1) and its glow, for main.ts to draw it. */
  companionK = 0;
  companionGlow = 0;
  /** For checks: the lines it will say while naming, and the words. */
  get debugLines(): string[] {
    return this.lines;
  }
  get debugWords(): number {
    return this.words.length;
  }
  private keyFn = (e: KeyboardEvent) => this.onKey(e);

  constructor(private readonly choir: ChoirForm) {}

  start(words: ContactWord[], onDone: () => void, opts: { song?: ChoirSong; companion?: ContactCompanion | null; replay?: boolean } = {}): void {
    this.active = true;
    this.words = words;
    this.onDone = onDone;
    this.song = opts.song ?? null;
    this.mate = opts.companion ?? null;
    this.replay = !!opts.replay;
    this.companionK = this.companionGlow = 0;
    this.mateStep = 0;
    const song = this.song;
    // The lines while it names your creatures: the same story, more of it for a richer collection.
    this.lines = [LINES[0]];
    if (song && song.tier >= 1) this.lines.push('As it names them, its light takes on their colours, one by one, until it shines with all of them.');
    this.lines.push(LINES[1], LINES[2]);
    if (song?.outstanding) this.lines.push(OUTSTANDING_LINE);
    const n = Math.max(4, this.words.length);
    this.each = Math.max(0.32, Math.min(0.55, 11 / n));
    this.nameTime = Math.max(this.lines.length * 5 + 1, n * this.each + 3);
    this.choir.echo = song ? [...new Set(song.words.map((w) => w.colour))] : [];
    this.choir.rich = 0;
    this.choir.flash = -1;
    this.choir.flashK = 0;
    this.choir.bubble = 0;
    this.phase = 'rise';
    this.t = 0;
    this.round = 0;
    this.slow = 1;
    this.choir.rise = 0;
    this.choir.note = -1;
    this.choir.noteK = 0;
    this.choir.bloom = 0;
    const el = document.createElement('div');
    el.id = 'contact';
    el.innerHTML = `<div class="contact-caption"></div><div class="contact-word"></div><div class="contact-pads"></div>`;
    this.caption = el.querySelector('.contact-caption')!;
    this.wordEl = el.querySelector('.contact-word');
    const padRow = el.querySelector('.contact-pads')!;
    const fallback = ['ring', 'ribbon', 'spiral', 'star'];
    this.pads = [0, 1, 2, 3].map((i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'contact-pad';
      b.style.setProperty('--c', NOTE_CSS[i]);
      b.innerHTML = `<i></i><span></span><small>${i + 1}<em class="padkey"> · ${PAD_KEY[i]}</em></small>`;
      b.querySelector('span')!.textContent = words[i]?.name ?? fallback[i];
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.tap(i);
      });
      padRow.appendChild(b);
      return b;
    });
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.tub = null;
    if (!this.replay) {
      const box = document.createElement('div');
      box.className = 'contact-tub';
      const shots = [tubUrl, tubLitUrl].map((src) => {
        const img = document.createElement('img');
        img.alt = '';
        img.src = src;
        box.appendChild(img);
        return img;
      });
      el.prepend(box);
      this.tub = { box, shots };
    }
    document.body.appendChild(el);
    // The scene has the screen to itself (style.css).
    document.body.classList.add('contact-playing');
    this.el = el;
    window.addEventListener('keydown', this.keyFn);
    this.say(this.replay ? 'You sing the first notes, and light gathers in the well again, and rises.' : 'Light gathers in the well below the plinth, and rises.');
    this.setPads(false);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.active || e.repeat) return;
    const n = Number(e.key);
    if (n >= 1 && n <= 4) {
      this.tap(n - 1);
      e.preventDefault();
    }
  }

  private say(text: string): void {
    this.caption.textContent = text;
    this.caption.classList.remove('show');
    void this.caption.offsetWidth;
    this.caption.classList.add('show');
  }

  private setPads(on: boolean): void {
    this.el?.classList.toggle('answering', on);
    for (const p of this.pads) p.disabled = !on;
  }

  private play(i: number, len = 0.9, gain = 0.07): void {
    audio.tone({ freq: NOTE_HZ[i], dur: len * 1.6, attack: 0.04, gain, type: 'sine', bus: 'music', send: 0.9 });
    audio.tone({ freq: NOTE_HZ[i] * 2, dur: len * 1.2, attack: 0.02, gain: gain * 0.3, type: 'triangle', bus: 'music', send: 0.9 });
    this.choir.note = i;
    this.choir.noteK = 1;
    const p = this.pads[i];
    p.classList.remove('lit');
    void p.offsetWidth;
    p.classList.add('lit');
  }

  private tap(i: number): void {
    if (this.phase !== 'answer') return;
    this.play(i, 0.6, 0.06);
    this.singing = 1;
    const want = PHRASES[this.round];
    this.answer.push(i);
    const k = this.answer.length - 1;
    if (want[k] !== i) {
      // No way to fail: it simply sings the phrase again, slower.
      this.phase = 'sing';
      this.t = -1.2;
      this.noteI = 0;
      this.slow = Math.min(1.8, this.slow + 0.3);
      this.setPads(false);
      this.say('It tilts, patient, and sings the phrase again, slower.');
      return;
    }
    if (this.answer.length === want.length) {
      this.setPads(false);
      // Only with both shots loaded: a slow connection goes straight on.
      if (this.round === PHRASES.length - 1 && this.tub?.shots.every((s) => s.complete && s.naturalWidth)) this.cutToTub();
      else this.rejoice();
    }
  }

  private rejoice(): void {
    this.phase = 'joy';
    this.t = 0;
    this.say(this.round === 0 ? 'The rings flare. It heard you.' : this.round === 1 ? 'It answers with a ripple that runs right round the room.' : 'Every ring lights at once.');
    // A little flourish up the scale.
    for (let n = 0; n < 4; n++) audio.tone({ t: audio.now + n * 0.12, freq: NOTE_HZ[n] * 2, dur: 1.2, attack: 0.02, gain: 0.03, type: 'sine', bus: 'music', send: 1 });
  }

  /** P26c: a hard cut on the last note, to the boy, the bath and the toy diver, and the opening's music box. */
  private cutToTub(): void {
    this.phase = 'tub';
    this.t = 0;
    this.tubNote = 0;
    this.caption.classList.remove('show');
    this.el!.classList.add('tub');
    for (const [i, f] of [659.25, 783.99, 1046.5].entries()) audio.tone({ t: audio.now + 0.15 + i * 0.24, freq: f, dur: 2.2, attack: 0.04, gain: 0.05, type: 'sine', bus: 'music', send: 0.6 });
  }

  /** For tests on slow machines: run the sequence faster. */
  debugSpeed = 1;
  private padPrev: boolean[] = [];

  /** Milestone 12: answer with A, B, X and Y on a gamepad. */
  private pollPad(): void {
    const pad = (navigator.getGamepads?.() ?? []).find((p) => !!p);
    if (!pad) return;
    for (let i = 0; i < 4; i++) {
      const down = !!pad.buttons[i]?.pressed;
      if (down && !this.padPrev[i]) this.tap(i);
      this.padPrev[i] = down;
    }
    // Any button press shows the pad letters on the pads.
    if (pad.buttons.some((b) => b.pressed)) this.el?.classList.add('pad');
  }

  update(dt: number): void {
    if (this.active) this.pollPad();
    if (!this.active) return;
    dt *= this.debugSpeed;
    this.t += dt;
    this.singing = Math.max(0, this.singing - dt * 2);
    this.choir.noteK = Math.max(0, this.choir.noteK - dt * 1.4);
    this.choir.flashK = Math.max(0, this.choir.flashK - dt * 1.8);
    const step = 0.95 * this.slow;
    switch (this.phase) {
      case 'rise':
        this.choir.rise = Math.min(1, this.t / 5);
        if (this.t > 6) {
          this.phase = 'sing';
          this.t = -0.5;
          this.noteI = 0;
          this.say('It sings to you: a phrase of light. Answer it with the resonator, colour by colour.');
        }
        break;
      case 'sing': {
        const want = PHRASES[this.round];
        if (this.t >= this.noteI * step && this.noteI < want.length && this.t >= 0) {
          this.play(want[this.noteI]);
          this.noteI++;
        }
        if (this.noteI >= want.length && this.t > want.length * step + 0.4) {
          this.phase = 'answer';
          this.answer = [];
          this.setPads(true);
          if (this.round > 0 || this.slow > 1) this.say('Your turn.');
          else this.say('Your turn: tap the colours in the order it sang them (keys 1-4 on a keyboard).');
        }
        break;
      }
      case 'answer':
        break;
      case 'tub': {
        const { box, shots } = this.tub!;
        shots[1].style.opacity = String(ease(TUB.light, TUB.lit, this.t));
        box.style.opacity = String(1 - ease(TUB.fade, TUB.end, this.t));
        // The opening's slow push in on this shot.
        for (const s of shots) s.style.transform = `scale(${(1.03 + 0.08 * Math.min(1, this.t / TUB.end)).toFixed(4)})`;
        // The Choir's four notes, far off, as its light comes up.
        if (this.tubNote < 4 && this.t >= TUB.light + this.tubNote * 0.45) {
          audio.tone({ freq: NOTE_HZ[this.tubNote], dur: 2.4, attack: 0.15, gain: 0.035, type: 'sine', bus: 'music', send: 1 });
          this.tubNote++;
        }
        // Back to the Choir, further open than he left it.
        this.choir.bloom = 0.6;
        if (this.t >= TUB.fade) {
          this.choir.note = 3;
          this.choir.noteK = 1;
        }
        if (this.t >= TUB.end) {
          this.el!.classList.remove('tub');
          box.remove();
          this.tub = null;
          this.rejoice();
        }
        break;
      }
      case 'joy':
        this.choir.bloom = Math.min(0.25 * (this.round + 1), this.choir.bloom + dt * 0.2);
        if (this.t > 2.6) {
          this.round++;
          this.slow = 1;
          if (this.round >= PHRASES.length) {
            for (const p of this.pads) p.classList.add('gone');
            if (this.mate) {
              this.phase = 'companion';
              this.t = 0;
              this.mateStep = 0;
              this.say(`In the jar at your belt, ${this.mate.name} stirs. A bubble of the Choir's light lifts it out, water and all, and carries it up beside you.`);
            } else this.startNaming();
          } else {
            this.phase = 'sing';
            this.t = -0.4;
            this.noteI = 0;
            this.say(this.round === 1 ? 'A longer phrase.' : 'Longer still.');
          }
        }
        break;
      case 'companion': {
        // Phase 23: the companion's moment. It rises in its bubble, the Choir sings it its own
        // pattern three times, and it answers glow for glow; then it is set back in the jar.
        const m = this.mate!;
        this.companionK = this.t < 9.5 ? Math.min(1, this.t / 1.6) : Math.max(0, 1 - (this.t - 9.5) / 1.4);
        this.choir.bubble = this.companionK;
        this.companionGlow = Math.max(0, this.companionGlow - dt * 1.2);
        const note = (m.word.pattern + m.word.species.length) % 4;
        const beats = [2.4, 3.3, 4.2];
        if (this.mateStep < 3 && this.t >= beats[this.mateStep]) {
          this.play(note, 0.6, 0.06);
          this.choir.flash = m.word.colour;
          this.choir.flashK = 1;
          this.mateStep++;
          if (this.mateStep === 1) this.say(`The Choir turns to ${m.name} and sings to it alone: ${m.word.name.split(' · ')[1]}, its own pattern, three times.`);
        }
        if (this.mateStep === 3 && this.t >= 5.2) {
          this.mateStep = 4;
          m.call();
          this.companionGlow = 1;
          // It answers: its note, a little higher, and a soft bell.
          audio.tone({ freq: NOTE_HZ[note] * 2, dur: 1.2, attack: 0.02, gain: 0.04, type: 'sine', bus: 'music', send: 0.9 });
          this.say(m.choirTouched
            ? `${m.name} answers, and the Choir's own light in it flares to meet the Choir's: it knows its own. For a moment the two shine as one.`
            : m.word.legendary
              ? `${m.name} answers, glow for glow, and its old line's gold shines in the Choir's light. The rings slow, as if to listen.`
              : `And ${m.name} answers, glow for glow. The rings ripple with something like delight.`);
        }
        if (this.mateStep === 4 && this.t >= 7.4) {
          this.mateStep = 5;
          this.companionGlow = 1;
          audio.tone({ freq: NOTE_HZ[note] * 2, dur: 1, attack: 0.02, gain: 0.035, type: 'sine', bus: 'music', send: 0.9 });
        }
        if (this.mateStep === 5 && this.t >= 9.5) {
          this.mateStep = 6;
          this.say(`The bubble sets ${m.name} gently back in your jar.`);
        }
        if (this.t > 11.4) {
          this.companionK = 0;
          this.choir.bubble = 0;
          this.startNaming();
        }
        break;
      }
      case 'name': {
        // It names each of your creatures' patterns in turn, each in its colour, then opens out.
        const n = Math.max(4, this.words.length);
        const song = this.song;
        if (this.t >= this.nameI * this.each && this.nameI < n) {
          const w = song?.words[this.nameI];
          const note = w ? (w.pattern + w.species.length) % 4 : this.nameI % 4;
          this.play(note, 0.5, 0.05);
          if (w) {
            this.choir.flash = w.colour;
            this.choir.flashK = 1;
            if (this.wordEl) {
              this.wordEl.textContent = w.name;
              this.wordEl.style.setProperty('--wc', `#${w.colour.toString(16).padStart(6, '0')}`);
              this.wordEl.classList.remove('show');
              void this.wordEl.offsetWidth;
              this.wordEl.classList.add('show');
            }
            const tier = song!.tier;
            // A richer collection: harmony, sparkles for rare kinds, a shimmer for the rarest.
            if (tier >= 1) audio.tone({ freq: NOTE_HZ[note] * 1.5, dur: 0.7, attack: 0.03, gain: 0.02, type: 'sine', bus: 'music', send: 0.9 });
            if (tier >= 2 && w.rare) audio.bell({ freq: NOTE_HZ[note] * 4, gain: 0.012, decay: 0.8, ratio: 2, index: 0.3, bus: 'music', send: 0.8 });
            if (tier >= 1 && w.legendary)
              for (let s = 0; s < 3; s++) audio.tone({ t: audio.now + 0.08 * s, freq: NOTE_HZ[(note + s) % 4] * 4, dur: 0.5, attack: 0.01, gain: 0.01, type: 'sine', bus: 'music', send: 1 });
          }
          this.nameI++;
        }
        this.choir.bloom = Math.min(1, this.choir.bloom + dt * 0.08);
        if (song) this.choir.rich = Math.min(song.richness, this.choir.rich + dt * 0.12);
        const li = Math.min(this.lines.length - 1, Math.floor(this.t / 5));
        if (this.caption.textContent !== this.lines[li]) {
          this.say(this.lines[li]);
          if (this.lines[li] === OUTSTANDING_LINE) {
            // Every colour at once: a held chord of all four notes.
            for (let i = 0; i < 4; i++) audio.tone({ freq: NOTE_HZ[i], dur: 4.5, attack: 0.6, gain: 0.025, type: 'sine', bus: 'music', send: 1 });
            this.choir.flashK = 0;
          }
        }
        if (this.t > this.nameTime) {
          this.wordEl?.classList.remove('show');
          if (this.replay) this.finish();
          else this.rollCredits();
        }
        break;
      }
      case 'credits':
        this.choir.bloom = 1;
        break;
      case 'done':
        break;
    }
  }

  private startNaming(): void {
    this.phase = 'name';
    this.t = 0;
    this.nameI = 0;
    this.say(this.lines[0]);
    // A held chord under the naming, for a richer collection.
    const song = this.song;
    if (song && song.tier >= 2)
      for (const [i, f] of [NOTE_HZ[0] / 2, NOTE_HZ[2] / 2, NOTE_HZ[3] / 2].entries())
        audio.tone({ t: audio.now + i * 0.3, freq: f, dur: this.nameTime, attack: 2.5, gain: song.tier >= 3 ? 0.018 : 0.012, type: 'sine', bus: 'music', send: 1 });
  }

  private rollCredits(): void {
    this.phase = 'credits';
    this.t = 0;
    const el = this.el!;
    el.classList.add('credits');
    const roll = document.createElement('div');
    roll.className = 'contact-credits';
    roll.innerHTML = `<div class="roll">
      <h1>FIRST CONTACT</h1>
      <p>The Choir has answered.</p>
      <p class="gap">Far beyond Earth’s ocean, beneath a crust of ice,<br>their kin are still singing.</p>
    </div>
    <button type="button" class="contact-go">Keep exploring</button>`;
    el.appendChild(roll);
    // The button appears after a moment, so the epilogue card is not skipped by a stray tap.
    const go = roll.querySelector<HTMLButtonElement>('.contact-go')!;
    setTimeout(() => go.classList.add('show'), 2200);
    go.addEventListener('click', () => this.finish());
    for (let n = 0; n < 6; n++) audio.tone({ t: audio.now + n * 0.5, freq: NOTE_HZ[n % 4] * (n < 4 ? 1 : 2), dur: 3, attack: 0.3, gain: 0.03, type: 'sine', bus: 'music', send: 1 });
  }

  private finish(): void {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.active = false;
    window.removeEventListener('keydown', this.keyFn);
    this.el?.remove();
    this.el = null;
    this.tub = null;
    document.body.classList.remove('contact-playing');
    this.choir.rise = 0;
    this.choir.bloom = 0;
    this.choir.note = -1;
    this.choir.rich = 0;
    this.choir.flash = -1;
    this.choir.bubble = 0;
    this.companionK = 0;
    this.onDone();
  }

  /** For tests: answer the current phrase correctly. */
  debugAnswer(): void {
    if (this.phase !== 'answer') return;
    for (const n of PHRASES[this.round].slice(this.answer.length)) this.tap(n);
  }
  /** For tests: skip to the credits' button. */
  debugFinish(): void {
    this.finish();
  }
  get debugPhase(): string {
    return this.phase;
  }
}
