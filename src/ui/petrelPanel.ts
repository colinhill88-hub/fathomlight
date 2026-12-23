import type { BaseLayout } from '../game/base';
import { deliverySeconds, firstDeliveryOf, keyHint, mentorFor, missingKey, needsCulture, PETREL_DELIVERIES, PETREL_STAGES, petrelDone, petrelFraction, petrelStatus, speciesLabel, stageNeeds, worksStock, worksValue, type PetrelDelivery, type PetrelStage } from '../game/petrel';
import { propArtUrl } from '../art/propArt';
import { fineOf } from '../game/fine';
import { MATERIALS, type MaterialId, type SaveData } from '../game/state';
import { europaArtUrl } from '../art/europaArt';
import { COIL_COST, goodName, HOME_RECIPES, type HomeGood, type HomeRecipeId } from '../game/europa';

/**
 * Beyond Earth (Nov 27, 2026): the Petrel works' panel. Opened at the works'
 * console inside the base. It shows the ship's three stages and the
 * deliveries inside them, what is missing now, and how she will look next. Shared storage feeds the works automatically. Hand delivery covers shortfalls.
 */

export interface PetrelPanelDeps {
  save(): SaveData;
  layout(): BaseLayout;
  code(): string;
  /** Phase 6 (Nov 29, 2026): Earth recipes with Europa's goods, and copper coils for Europa. */
  makeHome(id: HomeRecipeId): void;
  windCoil(): void;
  deliver(): void;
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
      if (b?.dataset.pw === 'make') this.deps.makeHome(b.dataset.id as HomeRecipeId);
      if (b?.dataset.pw === 'deliver') this.deps.deliver();
      if (b?.dataset.pw === 'coil') this.deps.windCoil();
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

  /** Phase 6: Europa's goods brought home by pod, the recipes they make, and copper coils for Europa. */
  private europaRows(save: SaveData): string {
    if (!save.europa?.visited) return '';
    const h = save.europa.home;
    const goods = (Object.entries(h?.goods ?? {}) as [HomeGood, number][]).filter(([, n]) => n > 0);
    const goodsText = goods.length
      ? goods.map(([k, n]) => `<span class="pw-mat">${n} ${esc(goodName(k, n))}</span>`).join('')
      : '<span class="pw-mat">None yet: load the pod at the hab on Europa and send it home</span>';
    const recipes = (Object.keys(HOME_RECIPES) as HomeRecipeId[])
      .map((id) => {
        const r = HOME_RECIPES[id];
        const made = !!h?.made.includes(id);
        const need = [
          ...(Object.entries(r.goods) as [HomeGood, number][]).map(([k, n]) => `<span class="pw-mat${(h?.goods[k] ?? 0) < n ? ' short' : ''}">${n} ${esc(goodName(k, n))}</span>`),
          ...(Object.entries(r.earth) as [MaterialId, number][]).map(([k, n]) => `<span class="pw-mat${(save.stored[k] ?? 0) < n ? ' short' : ''}">${n} ${esc((n > 1 ? MATERIALS[k].plural : MATERIALS[k].name).toLowerCase())}</span>`),
        ].join('');
        const ok = !made && (Object.entries(r.goods) as [HomeGood, number][]).every(([k, n]) => (h?.goods[k] ?? 0) >= n) && (Object.entries(r.earth) as [MaterialId, number][]).every(([k, n]) => (save.stored[k] ?? 0) >= n);
        // Colin's painted icons for the lining and the frame (Nov 29, 2026).
        const icon = europaArtUrl(`icon_${id}` as 'icon_lining');
        return `<li class="pw-stage ${made ? 'done' : 'now'}"><div class="pw-stage-head"><strong>${icon ? `<img class="pw-recipe-icon" src="${icon}" alt="">` : ''}${esc(r.name)}</strong><span class="pw-parts">${made ? 'Made' : ''}</span></div>
          <p class="pw-why">${esc(r.job)}</p>
          ${made ? '' : `<div class="pw-recipe">${need}<button type="button" class="eu-btn" data-pw="make" data-id="${id}" ${ok ? '' : 'disabled'}>Make it</button></div>`}</li>`;
      })
      .join('');
    const coilOk = (Object.entries(COIL_COST) as [MaterialId, number][]).every(([k, n]) => (save.stored[k] ?? 0) >= n);
    const coilCost = (Object.entries(COIL_COST) as [MaterialId, number][]).map(([k, n]) => `<span class="pw-mat${(save.stored[k] ?? 0) < n ? ' short' : ''}">${n} ${esc((n > 1 ? MATERIALS[k].plural : MATERIALS[k].name).toLowerCase())}</span>`).join('');
    return `<li class="pw-stage now"><div class="pw-stage-head"><strong>From Europa</strong></div>
        <p class="pw-why">What the pod has brought home from the hab on Europa.</p><div class="pw-recipe">${goodsText}</div></li>
      ${recipes}
      <li class="pw-stage now"><div class="pw-stage-head"><strong>Copper coils, for Europa</strong><span class="pw-parts">${h?.coils ?? 0} wound</span></div>
        <p class="pw-why">Only Earth has the copper to wind them. Order them from the hab on Europa and the pod takes them out: they build a warm tank extension and coil-heated workshops there.</p>
        <div class="pw-recipe">${coilCost}<button type="button" class="eu-btn" data-pw="coil" ${coilOk ? '' : 'disabled'}>Wind a coil</button></div></li>`;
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
        const fine = Math.min(fineOf(save, k), worksStock(save, k));
        const tray = save.petrel?.delivered?.[k] ?? 0;
        if (now) hand += Math.min(save.bag[k] ?? 0, Math.max(0, n - have));
        return `<span class="pw-mat${now && have < n ? ' short' : ''}">${n} ${esc((n > 1 ? MATERIALS[k].plural : MATERIALS[k].name).toLowerCase())}${now ? ` <em>(${save.stored[k]} stored${tray ? ` + ${tray} delivered` : ''}${fine ? `, ${fine} fine: count double` : ''})</em>` : ''}</span>`;
      })
      .join('');
    const culture = d.id === 'air' && state !== 'done'
      ? `<span class="pw-label">${needsCulture(save, d) ? 'Grow oxygen culture at the Kelp farm' : 'Oxygen culture secured'}</span>`
      : '';
    return `<li class="pw-del ${state}" data-delivery="${d.id}">
      <div class="pw-del-head"><strong>${esc(d.name)}</strong><span class="pw-parts">${state === 'done' ? '✓ Fitted' : now ? 'Next to fit' : 'Later'}</span></div>
      ${state === 'done' ? '' : `<div class="pw-recipe">${recipe}</div>${culture}`}
      ${now ? `<div class="pw-bar"><i style="width:${Math.round((save.petrel?.progress ?? 0) * 100)}%"></i></div>` : ''}
      ${now && hand && canDeliver ? `<button type="button" class="eu-btn" style="min-height:44px" data-pw="deliver">Deliver ${hand} from bag</button>` : ''}
      <p class="pw-reward"><span class="pw-label">${state === 'done' ? 'Gave' : 'When fitted'}</span> ${esc(d.reward)}</p>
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
        <div class="pw-stage-head"><span class="pw-n">${i + 1}</span><strong>${esc(s.name)}</strong><span class="pw-parts">Fitted</span></div>
        <p class="pw-why">${deliveries.map((d) => `✓ ${esc(d.name)}`).join(' · ')}</p>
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
    const mentor = mentorFor(save, s);
    const hint = state === 'now' && !learned ? keyHint(save, s) : null;
    return `
      <li class="pw-stage ${state}" data-stage="${s.id}">
        <div class="pw-stage-head">
          <span class="pw-n">${i + 1}</span>
          <strong>${esc(s.name)}</strong>
          <span class="pw-parts">${fitted}/${deliveries.length} fitted</span>
        </div>
        <p class="pw-why">${esc(s.why)} ${mentor ? `♥ ${esc(mentor)} · 20% less build time` : 'Earn a listed creature’s trust to build it faster.'}</p>
        ${state === 'later'
          ? `<p class="pw-why"><span class="pw-label">Will need</span> ${esc(stageNeeds(s))}</p>`
          : state === 'now'
            ? `<span class="pw-label">Creatures it learns from</span><ul class="pw-keys">${keys}</ul>${hint ? `<p class="pw-why pw-hint">${esc(hint)}</p>` : ''}`
            : ''}
        <ul class="pw-dels">${deliveries.map((d) => this.delivery(save, d, canDeliver)).join('')}</ul>
      </li>`;
  }

  /** The next model, so there is something to build toward. */
  private nextLook(save: SaveData): string {
    const done = petrelDone(save);
    const next = PETREL_DELIVERIES[done];
    const url = next && propArtUrl('landmarks', `petrel_${done + 1}`);
    return url ? `<li class="pw-stage pw-next"><img src="${url}" alt=""><p><span class="pw-label">How she looks next</span>With the ${esc(next.name.toLowerCase())} fitted.</p></li>` : '';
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
        ? 'The Petrel is whole. She waits on the platform for her launch.'
        : st.state === 'running'
          ? `${esc(st.why)} About ${Math.ceil((1 - (save.petrel?.progress ?? 0)) * deliverySeconds(save, st.delivery!))} s left.`
          : esc(st.why) + (st.state === 'needs-key' && st.stage && keyHint(save, st.stage) ? ` ${esc(keyHint(save, st.stage)!)}` : '');
    const card = this.el.querySelector<HTMLDivElement>('.pw-card');
    if (!card) return;
    const scroll = card.querySelector('.pw-stages')?.scrollTop ?? 0;
    const html = `
        <header class="pw-head">
          <div>
            <h2>Petrel Works <span class="pw-code">${esc(this.deps.code())}</span></h2>
            <span class="pw-sub">Uses base storage. You can also hand over from your bag.</span>
          </div>
          <nav class="stage-rail" aria-label="Assembly stages">${stages}</nav>
          <div class="pw-ship"><span>${pct}%</span> of the ship</div>
          <button type="button" class="pw-close" data-pw="close" aria-label="Close">✕</button>
        </header>
        <div class="pw-status ${st.state}">${stateLine}</div>
        <ol class="pw-stages">${this.nextLook(save)}${this.europaRows(save)}${rows}</ol>`;
    // Only redraw when something changed, so a tap is never lost to a redraw under the finger
    // (Nov 29, 2026: the panel now has buttons; it used to only read).
    if (html === this.lastHtml) return;
    this.lastHtml = html;
    card.innerHTML = html;
    const list = card.querySelector('.pw-stages');
    if (list) list.scrollTop = scroll;
  }
}
