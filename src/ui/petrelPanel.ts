import type { BaseLayout } from '../game/base';
import { deliverySeconds, firstDeliveryOf, keyHint, mentorFor, missingFind, missingKey, needsCulture, PETREL_DELIVERIES, PETREL_STAGES, petrelDone, petrelFraction, petrelStatus, speciesLabel, stageNeeds, worksValue, type PetrelDelivery, type PetrelStage } from '../game/petrel';
import { TREASURES } from '../game/treasures';
import { propArtUrl } from '../art/propArt';
import { MATERIALS, type MaterialId, type SaveData } from '../game/state';

/**
 * Beyond Earth (Nov 27, 2026): the Petrel works' panel. Opened at the works'
 * console inside the base. It shows the ship's three stages and the
 * deliveries inside them, what is missing now, and how she will look next. Shared storage feeds the works automatically. Hand delivery covers shortfalls.
 */

export interface PetrelPanelDeps {
  save(): SaveData;
  layout(): BaseLayout;
  code(): string;
  deliver(): void;
  /** P52: what is wrong with the works' power, and the way to cure it. */
  power(): { text: string; label: string | null } | null;
  fixPower(): void;
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export class PetrelPanel {
  open = false;
  private readonly el: HTMLDivElement;
  private timer = 0;
  private lastHtml = '';

  constructor(private readonly deps: PetrelPanelDeps) {
    this.el = document.createElement('div');
    this.el.id = 'petrel-panel';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Petrel works');
    this.el.hidden = true;
    document.body.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el || (e.target as HTMLElement).closest('[data-pw="close"]')) return this.close();
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pw]');
      if (b?.dataset.pw === 'stage') {
        this.el.querySelector('[data-stage="' + b.dataset.id + '"]')?.scrollIntoView({ block: 'start' });
        return;
      }
      if (b?.dataset.pw === 'power') {
        this.close();
        return this.deps.fixPower();
      }
      if (b?.dataset.pw === 'deliver') this.deps.deliver();
      if (b) this.render();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.open || e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
  }

  show(): void {
    this.open = true;
    this.el.hidden = false;
    // The card is built once per opening (it animates in); the timer only refreshes what is inside it.
    this.el.innerHTML = '<div class="pw-card"></div>';
    this.lastHtml = '';
    this.render();
    // The works keeps running while the panel is open: refresh the numbers now and then.
    this.timer = window.setInterval(() => this.render(), 1000);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.el.hidden = true;
    window.clearInterval(this.timer);
  }

  /** One delivery inside its stage: what it takes and what it gives. */
  private delivery(save: SaveData, d: PetrelDelivery, canDeliver: boolean): string {
    const done = petrelDone(save);
    const at = PETREL_DELIVERIES.indexOf(d);
    const state = at < done ? 'done' : at === done ? 'now' : 'later';
    const now = state === 'now';
    let hand = 0;
    const recipe = (Object.entries(d.recipe) as [MaterialId, number][])
      .map(([k, n]) => {
        const have = worksValue(save, k);
        if (now) hand += Math.min(save.bag[k] ?? 0, Math.max(0, n - have));
        return `<span class="pw-mat${now && have < n ? ' short' : ''}">${now ? `${Math.min(n, have)}/` : ''}${n} ${esc((n > 1 ? MATERIALS[k].plural : MATERIALS[k].name).toLowerCase())}</span>`;
      })
      .join('');
    const culture = d.id === 'air' && state !== 'done'
      ? `<span class="pw-label">${needsCulture(save, d) ? 'Oxygen culture, from the Kelp farm' : '✓ Oxygen culture'}</span>`
      : '';
    return `<li class="pw-del ${state}" data-delivery="${d.id}">
      <div class="pw-del-head"><strong>${esc(d.name)}</strong>${state === 'done' ? '<span class="pw-parts">✓</span>' : ''}</div>
      ${state === 'done' ? '' : `<div class="pw-recipe">${recipe}</div>${culture}`}
      ${now ? `<div class="pw-bar"><i style="width:${Math.round((save.petrel?.progress ?? 0) * 100)}%"></i></div>` : ''}
      ${now && hand && canDeliver ? `<button type="button" class="eu-btn" style="min-height:44px" data-pw="deliver">Hand over ${hand}</button>` : ''}
      ${now ? `<p class="pw-reward">${esc(d.reward)}</p>` : ''}
    </li>`;
  }

  private stage(save: SaveData, s: PetrelStage, i: number, canDeliver: boolean): string {
    const done = petrelDone(save);
    const deliveries = PETREL_DELIVERIES.filter((d) => d.stage === s.id);
    const first = firstDeliveryOf(s);
    const fitted = Math.max(0, Math.min(deliveries.length, done - first));
    const state = fitted === deliveries.length ? 'done' : done >= first ? 'now' : 'later';
    // A finished stage folds to two lines, so the one being built sits near the top.
    if (state === 'done') {
      return `
      <li class="pw-stage done" data-stage="${s.id}">
        <div class="pw-stage-head"><span class="pw-n">${i + 1}</span><strong>${esc(s.name)}</strong><span class="pw-parts">✓</span></div>
      </li>`;
    }
    // Once the first delivery is in, the works has learned what it needed.
    const learned = done > first;
    const met = (keys: PetrelStage['keys'], choir: boolean) => learned || !missingKey(save, { ...s, keys, choir });
    const row = (ok: boolean, words: string) => `<li class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${esc(words)}</li>`;
    const keys = s.keys
      .map((k) => {
        const need = k.count ?? 1;
        return row(met([k], false), `${need > 1 ? `${need} ` : ''}${speciesLabel(k.species)}${need > 1 ? 's' : ''}${k.patterns ? ` · ${k.patterns} patterns` : ''}`);
      })
      .concat(s.choir ? [row(met([], true), 'a Choir-touched creature')] : [])
      .join('');
    const find = learned ? null : missingFind(save, s);
    const far = TREASURES[s.find].name;
    const mentor = mentorFor(save, s);
    return `
      <li class="pw-stage ${state}" data-stage="${s.id}">
        <div class="pw-stage-head">
          <span class="pw-n">${i + 1}</span>
          <strong>${esc(s.name)}</strong>
          <span class="pw-parts">${fitted}/${deliveries.length}</span>
        </div>
        ${state === 'later' ? `<p class="pw-why">${esc(stageNeeds(s))}</p>` : `<ul class="pw-keys">${keys}${row(!find, far)}</ul>${mentor ? `<p class="pw-why">♥ ${esc(mentor)} helps: 20% faster</p>` : ''}
        <ul class="pw-dels">${deliveries.map((d) => this.delivery(save, d, canDeliver)).join('')}</ul>`}
      </li>`;
  }

  /** The next model, so there is something to build toward. */
  private nextLook(save: SaveData): string {
    const done = petrelDone(save);
    const next = PETREL_DELIVERIES[done];
    const url = next && propArtUrl('landmarks', `petrel_${done + 1}`);
    return url ? `<li class="pw-stage pw-next"><img src="${url}" alt=""><p>Next: ${esc(next.name.toLowerCase())}</p></li>` : '';
  }

  private render(): void {
    const save = this.deps.save();
    const layout = this.deps.layout();
    const st = petrelStatus(save, layout);
    const done = petrelDone(save);
    const pct = Math.round(petrelFraction(save) * 100);
    const canDeliver = st.state !== 'no-works' && st.state !== 'locked';
    const rows = PETREL_STAGES.map((s, i) => this.stage(save, s, i, canDeliver)).join('');
    const stages = PETREL_STAGES.map((s, i) => {
      const fitted = done >= firstDeliveryOf(s) + PETREL_DELIVERIES.filter((d) => d.stage === s.id).length;
      return `<button type="button" data-pw="stage" data-id="${s.id}" aria-label="${esc(s.name)}${fitted ? ', fitted' : ''}" title="${esc(s.name)}"
        class="${fitted ? 'fitted' : ''}" ${st.stage?.id === s.id ? 'aria-current="step"' : ''}>${fitted ? '✓' : i + 1}</button>`;
    }).join('');
    const stateLine =
      st.state === 'done'
        ? 'She is whole, and waits on the platform for her launch.'
        : st.state === 'running' && !st.waits
          ? `${esc(st.why)} ${Math.ceil((1 - (save.petrel?.progress ?? 0)) * deliverySeconds(save, st.delivery!))} s`
          : esc(st.why) + (st.state === 'needs-key' && st.stage && keyHint(save, st.stage) ? ` ${esc(keyHint(save, st.stage)!)}` : '');
    const power = st.state === 'done' ? null : this.deps.power();
    const card = this.el.querySelector<HTMLDivElement>('.pw-card');
    if (!card) return;
    const scroll = card.querySelector('.pw-stages')?.scrollTop ?? 0;
    const html = `
        <header class="pw-head">
          <div>
            <h2>The Petrel</h2>
          </div>
          <nav class="stage-rail" aria-label="Assembly stages">${stages}</nav>
          <div class="pw-ship">${pct}%</div>
          <button type="button" class="pw-close" data-pw="close" aria-label="Close">✕</button>
        </header>
        <div class="pw-status ${st.state}">${stateLine}</div>${power ? `
        <div class="pw-power"><span>${esc(power.text)}</span>${power.label ? `<button type="button" class="eu-btn" data-pw="power">${esc(power.label)}</button>` : ''}</div>` : ''}
        <ol class="pw-stages">${this.nextLook(save)}${rows}</ol>`;
    // Only redraw when something changed, so a tap is never lost to a redraw under the finger
    // (Nov 29, 2026: the panel now has buttons; it used to only read).
    if (html === this.lastHtml) return;
    this.lastHtml = html;
    card.innerHTML = html;
    const list = card.querySelector('.pw-stages');
    if (list) list.scrollTop = scroll;
  }
}
