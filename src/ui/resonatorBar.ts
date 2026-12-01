import { isKey, keyName, keysFor, padName } from '../controls/bindings';
import { CHOIR_NOTE_HEX, CHOIR_NOTE_NAMES, knownSongs, matchSong, type ChoirNote, type SongDef, type SongId } from '../game/songs';
import type { SaveData } from '../game/state';

/**
 * Minimalist Swedish-inspired Resonator Song bar (#resonator-bar).
 *
 * Opens in open water when Kestrel presses Sing (P / U, D-pad Right, or Touch Sing).
 * Lets the player tap out a 3-note Choir phrase (Left = Cyan, Up = Violet, Right = Magenta)
 * or tap any learned song directly on touch/mouse.
 */

export interface ResonatorBarDeps {
  save: () => SaveData;
  device: () => 'touch' | 'keyboard' | 'mouse' | 'gamepad';
  cooldownLeft: (id: SongId) => number;
  onNote: (note: ChoirNote) => void;
  onSong: (song: SongDef) => void;
}

export class ResonatorBar {
  readonly el: HTMLDivElement;
  open = false;
  private notes: ChoirNote[] = [];
  private padPrev = { left: false, up: false, right: false, cancel: false };
  private closeTimer = 0;

  constructor(private readonly deps: ResonatorBarDeps) {
    this.el = document.createElement('div');
    this.el.id = 'resonator-bar';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Alien resonator');
    document.body.appendChild(this.el);

    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-res="close"]')) {
        this.close();
        return;
      }
      const nb = t.closest<HTMLElement>('[data-note]');
      if (nb) {
        this.pushNote(Number(nb.dataset.note) as ChoirNote);
        return;
      }
      const sb = t.closest<HTMLElement>('[data-song]');
      if (sb) {
        const id = sb.dataset.song as SongId;
        const song = knownSongs(this.deps.save()).find((s) => s.id === id);
        if (song && this.deps.cooldownLeft(song.id) <= 0) {
          this.notes = [...song.notes];
          for (const [i, n] of song.notes.entries()) {
            window.setTimeout(() => this.deps.onNote(n), i * 110);
          }
          this.render();
          this.finishWith(song, 340);
        }
      }
    });

    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.open || e.repeat) return;
        const k = e.key.toLowerCase();
        if (k === 'escape' || isKey('sing', k)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.close();
          return;
        }
        if (isKey('left', k) || k === '1') {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.pushNote(0);
        } else if (isKey('up', k) || k === '2') {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.pushNote(1);
        } else if (isKey('right', k) || k === '3') {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.pushNote(2);
        }
      },
      true,
    );
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(): void {
    if (this.open) return;
    this.open = true;
    this.notes = [];
    window.clearTimeout(this.closeTimer);
    this.closeTimer = 0;
    this.el.hidden = false;
    this.syncPadBaseline();
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.notes = [];
    window.clearTimeout(this.closeTimer);
    this.closeTimer = 0;
    this.el.hidden = true;
  }

  private syncPadBaseline(): void {
    const gp = navigator.getGamepads?.()?.[0];
    if (!gp) return;
    this.padPrev = {
      left: !!(gp.buttons[14]?.pressed || (gp.axes[0] ?? 0) < -0.6),
      up: !!(gp.buttons[12]?.pressed || (gp.axes[1] ?? 0) < -0.6),
      right: !!(gp.buttons[15]?.pressed || (gp.axes[0] ?? 0) > 0.6),
      cancel: !!(gp.buttons[1]?.pressed || gp.buttons[9]?.pressed),
    };
  }

  /** Poll gamepad directions while open so D-pad or left stick rings notes cleanly. */
  update(): void {
    if (!this.open || this.closeTimer) return;
    const gp = navigator.getGamepads?.()?.[0];
    if (!gp) return;
    const left = !!(gp.buttons[14]?.pressed || (gp.axes[0] ?? 0) < -0.6);
    const up = !!(gp.buttons[12]?.pressed || (gp.axes[1] ?? 0) < -0.6);
    const right = !!(gp.buttons[15]?.pressed || (gp.axes[0] ?? 0) > 0.6);
    const cancel = !!(gp.buttons[1]?.pressed);
    if (cancel && !this.padPrev.cancel) {
      this.padPrev.cancel = cancel;
      this.close();
      return;
    }
    if (left && !this.padPrev.left) this.pushNote(0);
    else if (up && !this.padPrev.up) this.pushNote(1);
    else if (right && !this.padPrev.right) this.pushNote(2);
    this.padPrev = { left, up, right, cancel };
  }

  private pushNote(note: ChoirNote): void {
    if (this.closeTimer) return;
    this.deps.onNote(note);
    this.notes.push(note);
    if (this.notes.length > 3) this.notes.shift();
    this.render();
    if (this.notes.length === 3) {
      const song = matchSong(this.notes, this.deps.save());
      if (song && this.deps.cooldownLeft(song.id) <= 0) {
        this.finishWith(song, 220);
      } else {
        // Brief pause then clear the 3 notes so the player can try again.
        this.closeTimer = window.setTimeout(() => {
          this.closeTimer = 0;
          this.notes = [];
          if (this.open) this.render();
        }, 420);
      }
    }
  }

  private finishWith(song: SongDef, delayMs: number): void {
    this.closeTimer = window.setTimeout(() => {
      this.closeTimer = 0;
      this.close();
      this.deps.onSong(song);
    }, delayMs);
  }

  private render(): void {
    const save = this.deps.save();
    const dev = this.deps.device();
    const songs = knownSongs(save);
    const hints =
      dev === 'touch'
        ? ['Tap', 'Tap', 'Tap']
        : dev === 'gamepad'
          ? ['←', '↑', '→']
          : [keyName(keysFor('left')[0] ?? 'a'), keyName(keysFor('up')[0] ?? 'w'), keyName(keysFor('right')[0] ?? 'd')];
    const closeHint = dev === 'gamepad' ? padName(1) : dev === 'touch' ? '✕' : keyName(keysFor('sing')[0] ?? 'p');

    const slots = [0, 1, 2]
      .map((i) => {
        const n = this.notes[i];
        return `<span class="res-slot${n !== undefined ? ' lit' : ''}" style="${n !== undefined ? `--c:${CHOIR_NOTE_HEX[n]}` : ''}"></span>`;
      })
      .join('');

    const keys = ([0, 1, 2] as ChoirNote[])
      .map(
        (n) => `<button type="button" class="res-note" data-note="${n}" style="--c:${CHOIR_NOTE_HEX[n]}">
          <span class="res-ring"></span>
          <b>${CHOIR_NOTE_NAMES[n]}</b>
          <small>${hints[n]}</small>
        </button>`,
      )
      .join('');

    const list = songs.length
      ? songs
          .map((s) => {
            const cd = Math.ceil(this.deps.cooldownLeft(s.id));
            const dots = s.notes.map((n) => `<i style="background:${CHOIR_NOTE_HEX[n]}"></i>`).join('');
            return `<button type="button" class="res-song" data-song="${s.id}" ${cd > 0 ? 'disabled' : ''} title="${s.summary}">
              <span class="res-dots">${dots}</span>
              <span class="res-name"><b>${s.name}</b><small>${cd > 0 ? `Resting · ${cd} s` : s.summary}</small></span>
            </button>`;
          })
          .join('')
      : `<p class="res-empty">Decode Signal Array pattern spools at the base to learn the Choir’s phrases.</p>`;

    this.el.innerHTML = `<div class="res-card">
      <div class="res-head">
        <b>Alien resonator</b>
        <div class="res-phrase" aria-label="Current phrase">${slots}</div>
        <button type="button" class="x" data-res="close" aria-label="Close (${closeHint})">✕</button>
      </div>
      <div class="res-keys">${keys}</div>
      <div class="res-songs">${list}</div>
    </div>`;
  }
}
