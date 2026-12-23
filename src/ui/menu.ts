import { type BackupSlot, describeSave, exportSaveCode, importSave, listBackups, readSaveCode, restoreBackup, SaveData, saveLabel, setAsideUnreadable, unreadableSave } from '../game/state';

import lettering from '../art/menu_lettering.webp';

/**
 * Milestone 12: the menus.
 *
 *  - The title screen, on every start: Continue (or Begin the dive), New game,
 *    Move a save, Settings.
 *  - The pause menu, from the menu button (top right), Escape, or Start on a
 *    gamepad: Resume, Settings, Scanner log, Move a save, Title screen.
 *  - Move a save: the save as a code to copy, share (AirDrop on an iPhone) or
 *    save as a file, and a box to paste or open a code from another device.
 *
 * The world stands still while the title or the pause menu is up.
 */

export interface MenuDeps {
  getSave(): SaveData;
  /** Was a save loaded at start (Continue), or is this a fresh game? */
  hadSave: boolean;
  /** There is a save on this device that could not be opened (nothing has been written over it). */
  unreadable?: boolean;
  persist(): void;
  resetProgress(): void;
  /** `closed` is called when the player closes it again. */
  openSettings(closed: () => void): void;
  openLog(): void;
  buildId: string;
  /** Called when the world should stop or start. */
  onPause(paused: boolean): void;
  /** Called when the player starts or resumes play from the title screen. */
  onBegin?(): void;
  /** How much of the art where the save opens has loaded, 0 to 1. The title waits for it. */
  loading?(): number;
  /** Replay the claymation opening cutscene from the pause menu. */
  replayIntro?(): void;
  /** A friend's bottle link was pasted: takes it in and says what happened. */
  bottleLink?(text: string): string;
  /** Called right before reloading into an imported or restored save so pagehide doesn't overwrite it. */
  beforeReload?(): void;
  /** Is any game panel open (so Escape closes that first)? */
  panelOpen(): boolean;
}

function el(html: string): HTMLDivElement {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLDivElement;
}

/** A button for each earlier save on this device. */
function earlierSaves(attr: string): string {
  return listBackups().map((b) => `<button type="button" ${attr}="restore" data-slot="${b.slot}">${saveLabel(b)}</button>`).join('');
}

function download(text: string, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

export class Menus {
  private title: HTMLDivElement | null = null;
  private pause: HTMLDivElement | null = null;
  private code: HTMLDivElement | null = null;
  private padPrev = false;
  private wasPaused = false;
  /** The title or pause menu waiting behind Settings: the world stays stopped, and closing Settings returns to it. */
  private behind: HTMLElement | null = null;
  /** The player began again after a save that would not open. */
  private startedOver = false;
  /** Was a game panel open last frame? (Escape that just closed one shouldn't also pause.) */
  private panelWas = false;

  constructor(private deps: MenuDeps) {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.repeat) return;
      if (this.code) {
        this.closeCode();
        e.preventDefault();
      } else if (this.pause) {
        this.closePause();
        e.preventDefault();
      } else if (!this.title && !this.panelWas && !this.deps.panelOpen()) {
        this.openPause();
        e.preventDefault();
      }
    });
  }

  /** True while the world should stand still. */
  get paused(): boolean {
    return !!this.title || !!this.pause || !!this.code;
  }

  private sync(): void {
    const p = this.paused;
    if (p !== this.wasPaused) {
      this.wasPaused = p;
      this.deps.onPause(p);
      document.body.classList.toggle('menu-up', p);
    }
  }

  /** Start on a gamepad opens and closes the pause menu. Call every frame. */
  update(): void {
    const pad = (navigator.getGamepads?.() ?? []).find((q) => !!q);
    const start = !!pad?.buttons[9]?.pressed;
    if (start && !this.padPrev && !this.behind) {
      if (this.title && this.deps.unreadable && !this.startedOver) {
        /* the player has to choose what to do with the save first */
      } else if (this.title) this.begin();
      else if (this.code) this.closeCode();
      else if (this.pause) this.closePause();
      else if (!this.panelWas) this.openPause();
    }
    this.padPrev = start;
    this.panelWas = this.deps.panelOpen();
  }

  // ---- Title screen ----

  showTitle(): void {
    this.title?.remove();
    const broken = !!this.deps.unreadable && !this.startedOver;
    const has = !broken && (this.deps.hadSave || (this.deps.getSave().savedAt ?? 0) > 0);
    const save = this.deps.getSave();
    const earlier = broken ? earlierSaves('data-t') : '';
    const minutes = Math.floor((save.playSeconds ?? 0) / 60);
    const summary = [save.savedAt && new Date(save.savedAt).toLocaleDateString(),
      Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm played'].filter(Boolean).join('  ·  ');
    const t = el(`<div id="title-screen" role="dialog" aria-label="Fathomlight">
      <div class="title-card">
        <h1><img src="${lettering}" width="1080" height="306" alt="Fathomlight"></h1>
        ${broken ? `<p class="title-save title-broken" role="alert">Your save on this device could not be opened. It has not been changed or erased.${earlier ? ' You can go back to an earlier copy:' : ' Keep a copy of it before you start again.'}</p>` : ''}
        <div class="title-buttons">
          ${broken
            ? `${earlier}<button type="button" data-t="keep">Keep a copy of the save</button><button type="button" data-t="over">Start a new game</button>`
            : `<button type="button" data-t="go" class="primary">${has ? 'Continue' : 'Begin the dive'}</button>`}
          ${has ? '<button type="button" data-t="new">New game</button>' : ''}
          ${broken ? '' : '<button type="button" data-t="move">Move a save</button><button type="button" data-t="settings">Settings</button>'}
        </div>
        ${has ? `<p class="title-save">${summary}</p>` : ''}
        <p class="title-foot">${this.deps.buildId}</p>
      </div>
    </div>`);
    let armed = 0;
    t.addEventListener('pointerdown', (e) => e.stopPropagation());
    t.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      const act = b.dataset.t;
      if (act === 'go') this.begin();
      else if (act === 'restore') this.goBack(b.dataset.slot as BackupSlot, (m) => (b.textContent = m));
      else if (act === 'keep') {
        const raw = unreadableSave();
        if (raw) download(raw, 'fathomlight-unreadable-save.txt');
      } else if (act === 'over') {
        // The unreadable save moves aside under its own name; only then can a new game be saved.
        if (!setAsideUnreadable()) {
          b.textContent = 'No room to keep the old save. Keep a copy first.';
          return;
        }
        this.startedOver = true;
        this.hideTitle();
        this.deps.onBegin?.();
      } else if (act === 'new') {
        if (Date.now() - armed < 4000) {
          this.deps.resetProgress();
          return;
        }
        armed = Date.now();
        b.textContent = 'Tap again to start over (this save becomes the backup)';
        b.classList.add('armed');
        setTimeout(() => {
          b.textContent = 'New game';
          b.classList.remove('armed');
        }, 4000);
      } else if (act === 'move') this.openCode();
      else if (act === 'settings') {
        this.settingsOver(t);
      }
    });
    document.body.appendChild(t);
    document.body.classList.add('title-up');
    this.takeOver(t);
    this.title = t;
    this.sync();
  }

  /** The loading picture (index.html) is this same painting: the lettering slides up from there and the buttons fade in. */
  private takeOver(t: HTMLElement): void {
    const boot = document.getElementById('boot-screen');
    if (!boot) return;
    const card = t.querySelector<HTMLElement>('.title-card')!;
    t.style.animation = card.style.animation = 'none';
    const h1 = card.querySelector('h1')!;
    const up = (boot.querySelector('h1')?.getBoundingClientRect().top ?? 0) - h1.getBoundingClientRect().top;
    boot.remove();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    h1.animate([{ transform: `translateY(${up}px)` }, { transform: 'none' }], { duration: 450, easing: 'ease-out' });
    for (const el of card.querySelectorAll(':scope > :not(h1)')) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-in' });
  }

  /** Dive, as soon as the water around the save has been painted. */
  private begin(): void {
    const title = this.title;
    const go = title?.querySelector<HTMLButtonElement>('[data-t="go"]');
    if (!title || go?.disabled) return;
    const label = go?.textContent ?? '';
    let last = -1;
    let moved = 0;
    const check = (): void => {
      if (this.title !== title) return;
      const done = this.deps.loading?.() ?? 1;
      if (done !== last) moved = performance.now();
      last = done;
      // A stuck download does not keep the player out: the rest arrives while they swim.
      if (done >= 1 || performance.now() - moved > 12000) {
        this.hideTitle();
        this.deps.onBegin?.();
        return;
      }
      if (go) {
        go.disabled = true;
        go.textContent = `Loading ${Math.floor(done * 100)}%`;
        go.setAttribute('aria-label', `${label}, loading`);
      }
      setTimeout(check, 120);
    };
    check();
  }

  /** Put an earlier save back and restart into it. */
  private goBack(slot: BackupSlot, say: (text: string) => void): boolean {
    if (!restoreBackup(slot)) {
      say('This device could not put that save back.');
      return false;
    }
    this.deps.beforeReload?.();
    say('Going back. Restarting…');
    setTimeout(() => location.reload(), 400);
    return true;
  }

  private settingsOver(menu: HTMLElement): void {
    this.behind = menu;
    document.body.classList.add('settings-over');
    this.deps.openSettings(() => {
      this.behind = null;
      document.body.classList.remove('settings-over');
      menu.querySelector<HTMLElement>('[data-t="settings"], [data-p="settings"]')?.focus({ preventScroll: true });
    });
  }

  hideTitle(): void {
    this.title?.remove();
    this.title = null;
    document.body.classList.remove('title-up');
    this.sync();
  }

  // ---- Pause menu ----

  openPause(): void {
    if (this.pause) return;
    this.deps.persist();
    const p = el(`<div id="pause-menu" role="dialog" aria-label="Paused">
      <div class="pause-card">
        <h2>Paused</h2>
        <button type="button" data-p="resume" class="primary">Resume</button>
        <button type="button" data-p="settings">Settings</button>
        <button type="button" data-p="log">Scanner log</button>
        <button type="button" data-p="move">Move a save</button>
        <button type="button" data-p="title">Title screen</button>
        <p class="pause-note">Saved just now</p>
      </div>
    </div>`);
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    p.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b && e.target === p) {
        this.closePause();
        return;
      }
      const act = b?.dataset.p;
      if (act === 'resume') this.closePause();
      else if (act === 'settings') {
        this.settingsOver(p);
      } else if (act === 'log') {
        this.closePause();
        this.deps.openLog();
      } else if (act === 'intro') {
        this.closePause();
        this.deps.replayIntro?.();
      } else if (act === 'move') this.openCode();
      else if (act === 'title') {
        this.closePause();
        this.showTitle();
      }
    });
    document.body.appendChild(p);
    this.pause = p;
    this.sync();
  }

  closePause(): void {
    this.pause?.remove();
    this.pause = null;
    this.sync();
  }

  // ---- Move a save ----

  async openCode(): Promise<void> {
    if (this.code) return;
    const save = this.deps.getSave();
    const previousTime = save.savedAt; // persist refreshes the timestamp even on the title screen.
    this.deps.persist();
    const canShare = typeof navigator.share === 'function';
    const earlier = earlierSaves('data-c');
    const c = el(`<div id="save-code" role="dialog" aria-label="Move a save">
      <div class="code-card">
        <div class="head"><b>Move a save</b><button type="button" class="x" data-c="close" aria-label="Close">✕</button></div>
        <h3>From this device</h3>
        <p class="note">Copy this code, share it or save it as a file, then load it on your other device (phone, iPad or PC).</p>
        <textarea class="code-out" readonly rows="3" spellcheck="false">Making the code…</textarea>
        <p class="note small">${describeSave(save)}</p>
        <div class="row">
          <button type="button" data-c="copy">Copy code</button>
          ${canShare ? '<button type="button" data-c="share">Share…</button>' : ''}
          <button type="button" data-c="file">Save as file</button>
        </div>
        <h3>From another device</h3>
        <p class="note">Paste a code here, or open a save file. It replaces the progress on this device (this device's save is kept as a backup).</p>
        <textarea class="code-in" rows="3" spellcheck="false" placeholder="FATHOM1.…"></textarea>
        <div class="row">
          <button type="button" data-c="load">Review save</button>
          <button type="button" data-c="open">Open a file…</button>
        </div>
        ${this.deps.bottleLink ? `<h3>From a friend</h3>
        <p class="note">Were you sent an egg in a bottle? Opening its link brings it here. If you play from your Home Screen, paste the link here instead.</p>
        <input class="bottle-in" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="A friend's bottle link" placeholder="https://…">
        <div class="row"><button type="button" data-c="bottle">Take in the bottle</button></div>
        <p class="code-msg bottle-msg" aria-live="polite"></p>` : ''}
        ${earlier ? `<h3>Earlier saves on this device</h3><p class="note">Go back to one of these. Your current save is kept as the backup.</p><div class="row">${earlier}</div>` : ''}
        <div class="save-review" hidden>
          <p class="note current"></p>
          <p class="note incoming"></p>
          <p class="code-msg bad warning"></p>
          <div class="row">
            <button type="button" data-c="cancel">Cancel</button>
            <button type="button" data-c="replace">Replace local save</button>
          </div>
        </div>
        <p class="code-msg status" aria-live="polite"></p>
        <input type="file" accept=".txt,.fathom,text/plain" hidden />
      </div>
    </div>`);
    const out = c.querySelector<HTMLTextAreaElement>('.code-out')!;
    const inp = c.querySelector<HTMLTextAreaElement>('.code-in')!;
    const msg = c.querySelector<HTMLParagraphElement>('.code-msg.status')!;
    const file = c.querySelector<HTMLInputElement>('input[type=file]')!;
    const say = (t: string, bad = false) => {
      msg.textContent = t;
      msg.classList.toggle('bad', bad);
    };
    let code = '';
    exportSaveCode(save)
      .then((k) => {
        code = k;
        out.value = k;
      })
      .catch(() => (out.value = 'Could not make a code on this device.'));
    const review = c.querySelector<HTMLElement>('.save-review')!;
    const warning = review.querySelector<HTMLElement>('.warning')!;
    let pending: Partial<SaveData> | null = null;
    let generation = 0;
    let restarting = false;
    const cancel = () => {
      generation++;
      pending = null;
      review.hidden = true;
      say('');
    };
    inp.addEventListener('input', cancel);
    const preview = async (source: string | File) => {
      cancel();
      const request = generation;
      try {
        const text = typeof source === 'string' ? source : (await source.text()).trim();
        if (request !== generation || !c.isConnected) return;
        inp.value = text;
        const d = await readSaveCode(text);
        if (request !== generation || !c.isConnected) return;
        const older = (d.playSeconds ?? 0) < save.playSeconds ||
          (previousTime > 0 && !!d.savedAt && d.savedAt < previousTime);
        const missing = save.scans.some(id => !d.scans?.includes(id)) ||
          save.gear.some(id => !d.gear?.includes(id)) || save.kit.thruster > (d.kit?.thruster ?? 0) ||
          (save.sanctum.contact && !d.sanctum?.contact);
        review.querySelector('.current')!.textContent = 'This device · ' + describeSave({ ...save, savedAt: previousTime });
        review.querySelector('.incoming')!.textContent = 'Incoming · ' + describeSave(d);
        warning.textContent = older || missing
          ? 'This may be an older or different world. Replacing will overwrite local progress.'
          : 'Replacing keeps one backup. The two worlds will not merge.';
        warning.classList.toggle('bad', older || missing);
        pending = d;
        review.hidden = false;
        review.scrollIntoView({ block: 'nearest' });
      } catch (err) {
        if (request === generation) say((err as Error).message, true);
      }
    };
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
    c.addEventListener('keydown', (e) => e.stopPropagation());
    c.addEventListener('click', async (e) => {
      const b = (e.target as HTMLElement).closest('button');
      const act = b?.dataset.c;
      if (!act || restarting) return;
      if (act === 'close') this.closeCode();
      else if (act === 'copy') {
        if (!code) return;
        try {
          await navigator.clipboard.writeText(code);
          say('Copied. Paste it into Move a save on your other device.');
        } catch {
          out.select();
          say('Select the code above and copy it.');
        }
      } else if (act === 'share') {
        if (!code) return;
        try {
          const f = new File([code], 'fathomlight-save.txt', { type: 'text/plain' });
          if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: 'Fathomlight save' });
          else await navigator.share({ text: code, title: 'Fathomlight save' });
        } catch {
          /* cancelled */
        }
      } else if (act === 'file') {
        if (!code) return;
        download(code, `fathomlight-save-${new Date().toISOString().slice(0, 10)}.txt`);
        say('Saved as a file.');
      } else if (act === 'bottle') {
        const said = c.querySelector<HTMLElement>('.bottle-msg')!;
        said.textContent = this.deps.bottleLink!(c.querySelector<HTMLInputElement>('.bottle-in')!.value);
        said.scrollIntoView({ block: 'nearest' });
      } else if (act === 'load') await preview(inp.value);
      else if (act === 'cancel') cancel();
      else if (act === 'replace' && pending) {
        if (!importSave(pending)) return say('This device could not store the save. Check available storage.', true);
        restarting = true;
        cancel();
        this.deps.beforeReload?.();
        say('Loaded. Starting from the new save…');
        this.deps.onPause(true);
        setTimeout(() => location.reload(), 400);
      }
      else if (act === 'open') { cancel(); file.click(); }
      else if (act === 'restore') {
        cancel();
        restarting = this.goBack(b!.dataset.slot as BackupSlot, say);
      }
    });
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      file.value = '';
      await preview(f);
    });
    document.body.appendChild(c);
    this.code = c;
    this.sync();
  }

  closeCode(): void {
    this.code?.remove();
    this.code = null;
    this.sync();
  }
}
