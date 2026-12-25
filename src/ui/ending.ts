import { audio } from '../audio/engine';
import type { TailStage } from '../game/tail';
import aboardUrl from '../art/ending/aboard.webp';
import answerUrl from '../art/ending/answer.webp';
import linneaUrl from '../art/ending/linnea.webp';
import filmUrl from '../art/ending/petrel-clay.mp4?url';

/**
 * The ending (Colin, Dec 24, 2026: "drop Europa", keep the ship). The Petrel carries the Choir home and
 * Kestrel stays:
 *
 *  1. The Choir climbs aboard (a painting and a few words).
 *  2. The child sends the toy Petrel off from the bathtub (the clay film, about 9 s).
 *  3. The answer from the cold moon, then Linnea, whose words follow how much of her tail has grown.
 *  4. The credits, then "Keep exploring": the sea is still there.
 *
 * Skip goes from the film to the next page. The pages use first contact's overlay (the #contact styles).
 */
const NOTE_HZ = [261.63, 329.63, 392, 493.88];

interface Page {
  title: string;
  art: string;
  text: string;
}

const ABOARD: Page = {
  title: 'The Choir comes aboard',
  art: aboardUrl,
  text: 'The Choir comes up at dusk, slowly, the way you would leave a house you had lived in for a very long time. Ribbons of light climb out of the water and in at the round window, until the whole ship hums. One small light stays behind in the deep, because it likes it here. There is a seat for you. You both know you’re not going.',
};
const ANSWER: Page = {
  title: 'Someone sings back',
  art: answerUrl,
  text: 'It takes a long time to get there. Then one night a note falls out of the sky, very small and very bright, all the way from a cold white moon. You know that song. It’s louder than it was. There are a lot of them singing it now.',
};
/** What Linnea says last. It must be true of the tail she has. */
const HERS: Record<'whole' | 'growing' | 'none', string> = {
  whole: '“It got home,” says Linnea. She has come right up to the platform to watch, and she curls her tail round herself, all of it, twice. “So did everybody. You’re not going anywhere, are you?”',
  growing: '“It got home,” says Linnea. She has come right up to the platform to watch, and under the water her new tail goes like anything. “I’m not finished yet. Nor’s the sea. You’re not going anywhere, are you?”',
  none: '“It got home,” says Linnea. She has come right up to the platform to watch. “There’s still a lot of grey water out there. We could look after it. You’re not going anywhere, are you?”',
};

export class Ending {
  active = false;
  private el: HTMLDivElement | null = null;
  private pages: Page[] = [];
  private page = 0;
  private film: { root: HTMLDivElement; video: HTMLVideoElement; watchdog: number } | null = null;
  private onDone: () => void = () => {};
  private readonly onKey = (e: KeyboardEvent) => {
    if (!this.film || !['Escape', 'Enter', ' '].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    this.endFilm();
  };

  start(tail: TailStage, onDone: () => void): void {
    if (this.active) return;
    this.active = true;
    this.onDone = onDone;
    this.pages = [ABOARD, ANSWER, { title: 'Linnea', art: linneaUrl, text: HERS[tail === 'whole' ? 'whole' : tail === 'none' ? 'none' : 'growing'] }];
    for (const p of this.pages) new Image().src = p.art;
    this.page = 0;
    const el = document.createElement('div');
    el.id = 'contact';
    el.className = 'credits finale';
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(el);
    document.body.classList.add('contact-playing');
    this.el = el;
    this.showPage();
  }

  /** P40: one page of its own, while the giant swims. `under` runs once nothing behind the page can be seen. */
  voyage(p: { title: string; text: string; art: string; go: string }, under: () => void, onDone: () => void): void {
    if (this.active) return;
    this.active = true;
    this.onDone = onDone;
    const el = document.createElement('div');
    el.id = 'contact';
    el.className = 'credits finale voyage';
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(el);
    document.body.classList.add('contact-playing');
    this.el = el;
    el.innerHTML = `<div class="contact-credits"><div class="finale-page"><div class="finale-art"><img src="${p.art}" alt=""></div><h2>${p.title}</h2><p>${p.text}</p></div>
      <button type="button" class="contact-go">${p.go}</button></div>`;
    setTimeout(under, 1200);
    this.button(4200, () => this.finish());
  }

  /** P42: where it should swim. `onPick` gets the number of the choice, or null for "Not yet". */
  choose(p: { title: string; picks: { name: string; text: string; art: string; /** Marked, and chosen first by the pad: why the ship needs this one. */ wants?: string; /** What it costs, and whether it can't be chosen yet. */ note?: string; off?: boolean }[]; stay: string }, onPick: (i: number | null) => void): void {
    if (this.active) return;
    this.active = true;
    let picked: number | null = null;
    this.onDone = () => onPick(picked);
    const el = document.createElement('div');
    el.id = 'contact';
    el.className = 'credits finale voyage choice';
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.innerHTML = `<div class="contact-credits"><div class="finale-page"><h2>${p.title}</h2><div class="trip-picks">${p.picks
      .map((c, i) => `<button type="button" data-pick="${i}"${c.off ? ' disabled' : ''}><img src="${c.art}" alt=""><b>${c.name}</b><span>${c.text}</span>${c.wants ? `<em>${c.wants}</em>` : ''}${c.note ? `<i>${c.note}</i>` : ''}</button>`)
      .join('')}</div><button type="button" class="trip-stay" data-close>${p.stay}</button></div></div>`;
    document.body.appendChild(el);
    document.body.classList.add('contact-playing');
    this.el = el;
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.finish();
    });
    // A moment first, so the press that opened it cannot also choose.
    setTimeout(() => {
      if (this.el !== el) return;
      el.classList.add('ready');
      const open = p.picks.map((c, i) => ({ ...c, i })).filter((c) => !c.off);
      const first = open.find((c) => c.wants) ?? open[0];
      el.querySelector<HTMLButtonElement>(first ? `[data-pick="${first.i}"]` : '[data-close]')!.focus({ preventScroll: true });
      el.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest('button');
        if (!b) return;
        if (b.dataset.pick !== undefined) picked = Number(b.dataset.pick);
        this.finish();
      });
    }, 500);
  }

  private showPage(): void {
    const el = this.el!;
    const p = this.pages[this.page];
    el.innerHTML = `<div class="contact-credits"><div class="finale-page"><img class="finale-art" src="${p.art}" alt=""><h2>${p.title}</h2><p>${p.text}</p></div>
      <button type="button" class="contact-go">${this.page ? 'Continue' : 'Let it go'}</button></div>`;
    const rich = this.page === 1;
    for (let n = 0; n < (rich ? 8 : 4); n++) audio.bell({ t: audio.now + n * 0.35, freq: NOTE_HZ[n % 4] * (n < 4 ? 1 : 2), gain: 0.1, decay: 2.4, bus: 'sfx' });
    this.button(2500, () => {
      this.page++;
      if (this.page === 1) this.playFilm();
      else if (this.page < this.pages.length) this.showPage();
      else this.rollCredits();
    });
  }

  /** The page's one button: it shows after a moment, so a stray tap can't skip the page, and works once. */
  private button(after: number, run: () => void): void {
    const go = this.el!.querySelector<HTMLButtonElement>('.contact-go')!;
    setTimeout(() => {
      go.classList.add('show');
      go.focus({ preventScroll: true });
    }, after);
    go.addEventListener('click', run, { once: true });
  }

  private playFilm(): void {
    const root = document.createElement('div');
    root.id = 'voyage-cutscene';
    const video = document.createElement('video');
    video.className = 'voyage-film';
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('aria-label', 'The child flies the toy Petrel up from the bathtub, and on to a cold white moon.');
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'intro-skip';
    skip.textContent = 'Skip ▸';
    skip.addEventListener('pointerdown', (e) => e.stopPropagation());
    skip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.endFilm();
    });
    root.append(video, skip);
    // Inside the page's own layer: everything else on screen is hidden while it plays (body.contact-playing).
    this.el!.appendChild(root);
    const film = (this.film = { root, video, watchdog: 0 });
    window.addEventListener('keydown', this.onKey, true);
    // A film that will not load or play is passed over: the pages tell the story without it.
    const watch = () => {
      window.clearTimeout(film.watchdog);
      film.watchdog = window.setTimeout(() => this.endFilm(film), 4000);
    };
    let rang = 0;
    video.addEventListener('waiting', watch);
    video.addEventListener('playing', () => window.clearTimeout(film.watchdog));
    video.addEventListener('timeupdate', () => {
      for (const [i, at] of [0.3, 4.8].entries())
        if (rang === i && video.currentTime >= at) {
          rang++;
          audio.bell({ freq: i ? 523 : 392, gain: 0.08, decay: 2.6, bus: 'sfx' });
        }
    });
    video.addEventListener('error', () => this.endFilm(film), { once: true });
    video.addEventListener('ended', () => this.endFilm(film), { once: true });
    video.src = filmUrl;
    watch();
    void video.play().catch(() => this.endFilm(film));
  }

  private endFilm(which = this.film): void {
    if (!which || this.film !== which) return;
    this.film = null;
    window.clearTimeout(which.watchdog);
    window.removeEventListener('keydown', this.onKey, true);
    which.root.remove();
    which.video.pause();
    which.video.removeAttribute('src');
    which.video.load();
    this.showPage();
  }

  private rollCredits(): void {
    this.el!.innerHTML = `<div class="contact-credits"><div class="roll">
      <h1>FATHOMLIGHT</h1>
      <p>Everybody home</p>
      <p class="gap">Kestrel, KD-1 and Linnea<br>Stelly<br>the Choir and its kin<br>and everyone you raised</p>
      <p class="gap">Designed and directed by Colin Hill</p>
      <p class="gap">Built one slice at a time with Claude Code</p>
      <p>Paintings made with image generation,<br>chosen and directed by Colin</p>
      <p>Sounds from public-domain and CC0 libraries<br>(see the game’s credits file)</p>
      <p class="gap">For the toy divers in the bathtub</p>
      <p class="gap">Thank you for diving.</p>
    </div>
    <button type="button" class="contact-go">Keep exploring</button></div>`;
    this.button(3500, () => this.finish());
    for (let n = 0; n < 6; n++) audio.tone({ t: audio.now + n * 0.5, freq: NOTE_HZ[n % 4] * (n < 4 ? 1 : 2), dur: 3, attack: 0.3, gain: 0.03, type: 'sine', bus: 'music', send: 1 });
  }

  private finish(): void {
    if (!this.active) return;
    this.active = false;
    this.el?.remove();
    this.el = null;
    document.body.classList.remove('contact-playing');
    this.onDone();
  }
}
