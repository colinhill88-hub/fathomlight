import { audio } from '../audio/engine';
import { europaArtUrl, type EuropaArtKey } from '../art/europaArt';

/**
 * Europa's ending (phase 7, Colin, Nov 29, 2026): the Choir on Earth answers the kin's song. A few
 * pages of the answer (and Linnea's last word), then the credits, then "Keep exploring": the game
 * carries on. Uses the first-contact overlay's look (the #contact styles).
 */
const NOTE_HZ = [261.63, 329.63, 392, 493.88];

export const FINALE_PAGES: { title: string; text: string; art: EuropaArtKey }[] = [
  {
    title: 'The song comes home',
    art: 'finale_song',
    text: 'The Choir’s chamber is quiet when you come in. Then, very faintly, from far above, a note you know: the kin’s song, fallen all the way from Europa, ringing in the stone. The Choir rises out of its light, slowly, as if it can hardly believe it.',
  },
  {
    title: 'The Choir answers',
    art: 'finale_choir',
    text: 'It sings back. Not the song you taught it, and not the kin’s, but both at once, louder than you have ever heard it, every ring of light in the chamber blazing. Up through the water, up through the sky, up to the Petrel on her platform, whose core hums with it and sends it on. Somewhere far away, under the ice, the kin hear it. After all this time, the Choir has answered.',
  },
  {
    title: 'Linnea',
    art: 'finale_linnea',
    text: '“They can hear each other now,” Linnea says, very quietly, her nose against the glass of her jar. “The Petrel will carry it back and forth, as long as she’s there. Two worlds singing.” She curls her tail round herself. “I’m glad we came, Kestrel. I’m glad we went all that way.”',
  },
];

export class Finale {
  active = false;
  private el: HTMLDivElement | null = null;
  private page = 0;
  private onDone: () => void = () => {};

  start(onDone: () => void): void {
    if (this.active) return;
    this.active = true;
    this.onDone = onDone;
    this.page = 0;
    const el = document.createElement('div');
    el.id = 'contact';
    el.className = 'credits finale';
    document.body.appendChild(el);
    this.el = el;
    this.showPage();
  }

  private chime(rich: boolean): void {
    for (let n = 0; n < (rich ? 8 : 4); n++) audio.bell({ t: audio.now + n * 0.35, freq: NOTE_HZ[n % 4] * (n < 4 ? 1 : 2), gain: 0.1, decay: 2.4, bus: 'sfx' });
  }

  private showPage(): void {
    const el = this.el!;
    const p = FINALE_PAGES[this.page];
    // Each page has a painting once Colin's art is in (until then, words alone).
    const url = europaArtUrl(p.art);
    el.innerHTML = `<div class="contact-credits"><div class="finale-page">${url ? `<img class="finale-art" src="${url}" alt="">` : ''}<h2>${p.title}</h2><p>${p.text}</p></div>
      <button type="button" class="contact-go">Continue</button></div>`;
    this.chime(this.page === 1);
    const go = el.querySelector<HTMLButtonElement>('.contact-go')!;
    setTimeout(() => go.classList.add('show'), 2500);
    go.addEventListener('click', () => {
      this.page++;
      if (this.page < FINALE_PAGES.length) this.showPage();
      else this.rollCredits();
    });
  }

  private rollCredits(): void {
    const el = this.el!;
    el.innerHTML = `<div class="contact-credits"><div class="roll">
      <h1>FATHOMLIGHT</h1>
      <p>Two worlds singing</p>
      <p class="gap">Kestrel, KD-1 and Linnea<br>the floe ray<br>the Choir and its kin</p>
      <p class="gap">Designed and directed by Colin Hill</p>
      <p>Built one slice at a time with Claude Code</p>
      <p class="gap">Paintings made with image generation,<br>chosen and directed by Colin</p>
      <p>Sounds from public-domain and CC0 libraries<br>(see the game’s credits file)</p>
      <p class="gap">For the toy divers in the bathtub</p>
      <p class="gap">Thank you for diving, all the way to Europa.</p>
    </div>
    <button type="button" class="contact-go">Keep exploring</button></div>`;
    const go = el.querySelector<HTMLButtonElement>('.contact-go')!;
    setTimeout(() => go.classList.add('show'), 3500);
    go.addEventListener('click', () => this.finish());
    for (let n = 0; n < 6; n++) audio.tone({ t: audio.now + n * 0.5, freq: NOTE_HZ[n % 4] * (n < 4 ? 1 : 2), dur: 3, attack: 0.3, gain: 0.03, type: 'sine', bus: 'music', send: 1 });
  }

  /** For tests: straight to the credits. */
  skipToCredits(): void {
    if (this.active) this.rollCredits();
  }

  private finish(): void {
    if (!this.active) return;
    this.active = false;
    this.el?.remove();
    this.el = null;
    this.onDone();
  }
}
