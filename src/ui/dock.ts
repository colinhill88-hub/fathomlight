import { BaseLayout, isDone, pieceCode, Placed } from '../game/base';
import { isKey } from '../controls/bindings';
import { MATERIAL_ORDER, MaterialId, MATERIALS, SaveData } from '../game/state';
import {
  airClock,
  haveFor,
  holdCount,
  ks1Done,
  ks1Status,
  KS1_STAGES,
  missingText,
  moduleList,
  moduleKnown,
  MODULES,
  payFor,
  repairCost,
  setKs1Wait,
  startSub,
  SUB_AIR,
  supplyKs1,
} from '../game/sub';
import { stockValue } from '../game/stock';
import { MATERIAL_ICONS } from './hud';
import { CRUSH } from '../world/terrain';
import type { SubModule } from '../game/state';
import { eligibleRiders, leaveRider, MAX_RIDERS, pruneRiders, RIDER_PERK, riders, seatRider } from '../game/riders';
import { creatureName, SPECIES, SPECIES_ORDER } from '../game/creatures';
import { traitsOf } from '../game/traits';
import { snapImg } from './creatureSnap';

/**
 * The Moon pool dock panel (milestone 6). Swim (or drive) up to a finished
 * dock and tap Dock (top right; keyboard G). The camera looks at the dock
 * and a panel on the right shows the submersible:
 *  - no sub yet: what KS-1 is, and Lay the keel;
 *  - the build: her three stages, what the next section lacks, and Hand over what Kestrel carries;
 *  - berthed here: hull and air, Repair (hull plating), the deep shell, and fitted and available modules;
 *  - out on the reef: where it is.
 * Keyboard: G opens and closes, Esc closes, R repairs.
 */

export interface DockDeps {
  save: SaveData;
  layout: BaseLayout;
  toast(text: string, kind?: 'item' | 'scan' | 'big' | 'warn'): void;
  /** Phase 14: a reward moment for a KS-1 module. The first fit of each only. */
  reward?(what: SubModule): void;
  refreshInventory(): void;
  persist(): void;
  droneReady(): boolean;
  /** Seconds until KD-1 is back from a delivery run, or null if it is here (after milestone 12). */
  droneAway(): number | null;
  /** The drone is welding the sub frame right now. */
  weldingSub(): boolean;
  /** A sub was started, or its modules changed: update the drawing. */
  subChanged(): void;
  /** Give materials back (into storage while there is room, then carried). */
  refund(cost: Partial<Record<MaterialId, number>>): void;
  /** Metres from the dock to the sub. */
  subDistance(): number;
  /** Bring KS-1 to this dock from wherever she was left. */
  callHome(dock: number): void;
}

function costChips(save: SaveData, cost: Partial<Record<MaterialId, number>>): string {
  return MATERIAL_ORDER.filter((k) => cost[k])
    .map((k) => {
      const have = save.bag[k] + save.stored[k];
      return `<span class="cost ${have >= cost[k]! ? '' : 'short'}">${MATERIAL_ICONS[k]}${have}/${cost[k]}</span>`;
    })
    .join('');
}

export class DockMode {
  active = false;
  dockId: number | null = null;
  available: number | null = null;

  private btn = document.getElementById('dock-btn') as HTMLButtonElement;
  private panel = document.getElementById('dock-panel')!;
  private lastHtml = '';
  private clock = 0;
  private removeArmed: { m: SubModule | null; at: number } = { m: null, at: 0 };
  /** The empty seat's chooser is open. */
  private choosing = false;

  constructor(private readonly deps: DockDeps) {
    this.btn.addEventListener('click', () => this.toggle());
    this.panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.panel.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled) return;
      const act = el.dataset.act!;
      if (act === 'build') this.buildSub();
      else if (act === 'repair') this.repair();
      else if (act === 'fit') this.fit(el.dataset.id as SubModule);
      else if (act === 'unfit') this.unfit(el.dataset.id as SubModule);
      else if (act === 'supply') this.supply();
      else if (act === 'wait') this.wait();
      else if (act === 'seat' || act === 'ride' || act === 'leave') this.seats(act, Number(el.dataset.id));
      else if (act === 'home' && this.dockId !== null) {
        this.deps.callHome(this.dockId);
        this.render(true);
      }
      else if (act === 'close') this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (isKey('dock', k)) this.toggle();
      else if (!this.active) return;
      else if (k === 'escape') this.close();
      else if (isKey('repair', k)) this.repair();
      else return;
      e.preventDefault();
    });
  }

  /** Show the Dock button while at a finished dock (its id), or hide it (null). */
  setAvailable(id: number | null): void {
    if (id === this.available) return;
    this.available = id;
    this.btn.classList.toggle('show', id !== null);
    if (id === null && this.active) this.close();
  }

  toggle(): void {
    if (this.active) this.close();
    else if (this.available !== null) this.open(this.available);
  }

  open(id: number): void {
    this.active = true;
    this.dockId = id;
    this.choosing = false;
    document.body.classList.add('docking');
    this.btn.setAttribute('aria-pressed', 'true');
    this.render(true);
  }

  close(): void {
    if (!this.active) return;
    this.active = false;
    this.dockId = null;
    document.body.classList.remove('docking');
    this.btn.setAttribute('aria-pressed', 'false');
    this.deps.persist();
  }

  private dock(): Placed | null {
    return this.deps.layout.pieces.find((p) => p.id === this.dockId) ?? null;
  }

  /** The sub, if it is berthed in this dock and built. */
  private berthed() {
    const s = this.deps.save.sub;
    return s && s.stage === 'built' && s.docked && s.dock === this.dockId ? s : null;
  }

  private buildSub(): void {
    const { save, layout } = this.deps;
    const d = this.dock();
    if (!d || save.sub) return;
    if (!layout.powered.has(d.id)) return this.deps.toast('The dock needs power before it can build anything', 'warn');
    if (!this.deps.droneReady()) return this.deps.toast('The build drone has to weld the sub. Repair it first (by the survey sled wreck).', 'warn');
    startSub(save, d);
    this.deps.subChanged();
    this.deps.refreshInventory();
    this.deps.toast(`KS-1's keel is down in ${pieceCode(layout, d)}. The dock takes her plating out of base storage as the press makes it, and KD-1 welds it on.`, 'big');
    this.deps.persist();
    this.render(true);
  }

  private repair(): void {
    const s = this.berthed();
    if (!s || s.hull >= 1) return;
    const n = repairCost(s.hull);
    if (!payFor(this.deps.save, { plate: n })) return this.deps.toast(`Repairing the hull takes ${n} hull plating`, 'warn');
    s.hull = 1;
    this.deps.subChanged();
    this.deps.refreshInventory();
    this.deps.toast(`Hull repaired: −${n} hull plating. KS-1 is good as new.`, 'big');
    this.deps.persist();
    this.render(true);
  }

  private fit(m: SubModule): void {
    const s = this.berthed();
    if (!s || !moduleList(this.deps.save).includes(m) || s.modules.includes(m) || !moduleKnown(this.deps.save, m)) return;
    if (!payFor(this.deps.save, MODULES[m].cost)) return this.deps.toast(`${MODULES[m].name} still needs ${missingText(this.deps.save, MODULES[m].cost)}`, 'warn');
    s.modules.push(m);
    this.deps.subChanged();
    this.deps.refreshInventory();
    this.deps.reward?.(m);
    this.deps.toast(`${MODULES[m].name} fitted to KS-1`, 'big');
    this.deps.persist();
    this.render(true);
  }

  /** Give the dock what the next section lacks from the dive bag. */
  private supply(): void {
    const n = supplyKs1(this.deps.save);
    if (!n) return this.deps.toast('Nothing in the bag that KS-1 needs now', 'warn');
    this.deps.refreshInventory();
    this.deps.toast(`Handed over ${n} piece${n > 1 ? 's' : ''} for KS-1`);
    this.deps.persist();
    this.render(true);
  }

  private wait(): void {
    const { save } = this.deps;
    setKs1Wait(save, !save.sub?.works?.wait);
    this.deps.persist();
    this.render(true);
  }

  private seats(act: 'seat' | 'ride' | 'leave', id: number): void {
    if (!this.berthed()) return;
    const { save } = this.deps;
    if (act === 'seat') this.choosing = !this.choosing;
    else if (act === 'ride' ? seatRider(save, id) : leaveRider(save, id)) {
      this.choosing = false;
      this.deps.persist();
    }
    this.render(true);
  }

  /** Riding along: two seats, each filled or with a chooser of who could come. */
  private riding(): string {
    const { save } = this.deps;
    pruneRiders(save);
    const aboard = riders(save);
    const free = eligibleRiders(save).sort((a, b) => SPECIES_ORDER.indexOf(a.species) - SPECIES_ORDER.indexOf(b.species) || creatureName(a).localeCompare(creatureName(b)));
    const who = (c: (typeof free)[number]) => `<span class="rider-pic">${snapImg(c.species, traitsOf(c), '', 'grown', creatureName(c))}</span><div><b>${creatureName(c)}</b><small>${SPECIES[c.species].name}. ${RIDER_PERK[c.species]}</small></div>`;
    let rows = aboard.map((c) => `<div class="mod rider">${who(c)}<button type="button" class="act" data-act="leave" data-id="${c.id}">Leave home</button></div>`).join('');
    for (let i = aboard.length; i < MAX_RIDERS && free.length; i++) {
      const open = this.choosing && i === aboard.length;
      rows += `<div class="mod empty"><div><b>Empty seat</b></div>${i === aboard.length ? `<button type="button" class="act" data-act="seat" aria-expanded="${open}">${open ? 'Cancel' : 'Choose'}</button>` : ''}</div>`;
      if (open) rows += free.map((c) => `<div class="mod rider pick">${who(c)}<button type="button" class="act" data-act="ride" data-id="${c.id}">Take</button></div>`).join('');
    }
    return `<h3>Riding along</h3>${rows || '<p>Grown creatures that trust Kestrel can ride along.</p>'}${rows ? '<p>A rider makes nothing at home while KS-1 is out.</p>' : ''}`;
  }

  /** Her build: a line for each stage, and what the next section of the current one lacks. */
  private stages(): string {
    const { save, layout } = this.deps;
    const s = save.sub!;
    const st = ks1Status(save, layout.powered.has(s.dock));
    const done = ks1Done(save);
    const rows = KS1_STAGES.map((g, i) => {
      if (i < done) return `<div class="mod"><div><b>${g.name}</b><small class="ok">Finished. ${g.reward}</small></div></div>`;
      if (g !== st.stage) return `<div class="mod"><div><b>${g.name}</b><small>Next.</small></div></div>`;
      const parts = s.works?.parts ?? 0;
      const frac = (parts + (s.works?.paid ? (s.progress ?? 0) : 0)) / g.parts;
      const chips = (Object.entries(g.recipe) as [MaterialId, number][])
        .map(([k, n]) => {
          const have = Math.min(n, stockValue(save, s.works?.tray, k));
          return `<span class="cost ${have >= n ? '' : 'short'}">${MATERIAL_ICONS[k]}${have}/${n}</span>`;
        })
        .join('');
      const carried = st.lack.some(([k]) => save.bag[k] > 0);
      return `<div class="need"><div class="row"><span><b>${g.name}</b></span><span>${parts} of ${g.parts} ${g.part}</span></div><div class="track"><i style="width:${Math.round(frac * 100)}%"></i></div></div>
        ${st.state === 'locked' || s.works?.paid ? '' : `<div class="costs">${chips}</div>`}
        <p class="${st.state === 'weld' ? 'ok' : 'why'}">${st.state === 'weld' && !this.deps.weldingSub() ? 'The next section is ready. KD-1 welds it when it has finished what it is doing.' : st.why}</p>
        ${carried && st.state === 'short' ? '<button type="button" class="act big" data-act="supply">Hand over what you carry</button>' : ''}
        ${st.state === 'locked' ? '' : `<button type="button" class="act" data-act="wait">${s.works?.wait ? 'Take from storage again' : 'Leave storage alone for now'}</button>`}`;
    }).join('');
    return rows;
  }

  private unfit(m: SubModule): void {
    const s = this.berthed();
    if (!s || !s.modules.includes(m)) return;
    if (m === 'cargo' && (holdCount(s) > 0 || (s.aboard && MATERIAL_ORDER.some((k) => this.deps.save.bag[k] > 0)))) {
      return this.deps.toast('Empty the cargo bay into storage first (a powered storage pod must have room)', 'warn');
    }
    if (this.removeArmed.m !== m || Date.now() - this.removeArmed.at > 3000) {
      this.removeArmed = { m, at: Date.now() };
      this.render(true);
      return;
    }
    this.removeArmed = { m: null, at: 0 };
    s.modules = s.modules.filter((x) => x !== m);
    this.deps.refund(MODULES[m].cost);
    this.deps.subChanged();
    this.deps.refreshInventory();
    this.deps.toast(`${MODULES[m].name} taken off. Materials returned.`);
    this.deps.persist();
    this.render(true);
  }

  update(dt: number): void {
    if (!this.active) return;
    this.clock += dt;
    if (this.clock > 0.25) {
      this.clock = 0;
      this.render(false);
    }
  }

  private render(force: boolean): void {
    if (!this.active) return;
    const { save, layout } = this.deps;
    const d = this.dock();
    if (!d) return this.close();
    const powered = layout.powered.has(d.id);
    const code = pieceCode(layout, d);
    const s = save.sub;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    let body = '';
    if (!isDone(d)) {
      body = '<p class="why">This dock is still a frame. The drone has to finish welding it.</p>';
    } else if (!s) {
      const reason = !powered ? 'The dock needs power: join it to a current turbine.' : !this.deps.droneReady() ? 'The build drone has to weld the sub. Repair it first.' : '';
      body = `<h3>Submersible KS-1</h3>
        <p>A survey sub with a glass dome and ${SUB_AIR / 60} minutes of her own air, built in three stages: hull, windows, and a deep shell for the trench floor.</p>
        <p>The dock takes her parts out of base storage as your creatures and the press fill it. Fine pieces count double.</p>
        ${reason ? `<p class="why">${reason}</p>` : ''}
        <button type="button" class="act big" data-act="build" ${reason ? 'disabled' : ''}>Lay the keel</button>`;
    } else if (s.stage === 'frame') {
      body = `<h3>Submersible KS-1</h3>${this.stages()}`;
    } else if (!this.berthed()) {
      body = `<h3>Submersible KS-1</h3>
        <p>Out on the reef, about ${Math.round(this.deps.subDistance())} m away. Hull ${pct(s.hull)} · air ${airClock(s.air)}.</p>
        <p class="ok">Drive her slowly into the open berth under the pool and the clamps take her. Docked, she refills her air, unloads her cargo into storage, and can be repaired and refitted here.</p>
        ${layout.powered.has(this.dockId ?? -1) ? '<button type="button" class="act big" data-act="home">Call her home</button>' : '<p class="why">With power, this dock could call her home.</p>'}`;
    } else {
      const rc = repairCost(s.hull);
      const armed = (m: SubModule) => this.removeArmed.m === m && Date.now() - this.removeArmed.at < 3000;
      const fitted = moduleList(save).filter((m) => s.modules.includes(m)).map((m) => {
        return `<div class="mod"><div><b>${MODULES[m].name}</b> <small>${MODULES[m].code} · ${MODULES[m].job}</small></div><button type="button" class="act ${armed(m) ? 'armed' : ''}" data-act="unfit" data-id="${m}">${armed(m) ? 'Tap again' : 'Take off'}</button></div>`;
      }).join('');
      const spare = moduleList(save).filter((m) => !s.modules.includes(m) && moduleKnown(save, m));
      const fits = spare
        .map((m) => {
          const ok = haveFor(save, MODULES[m].cost);
          return `<div class="mod"><div><b>${MODULES[m].name}</b><small>${MODULES[m].job}</small><div class="costs">${costChips(save, MODULES[m].cost)}</div></div><button type="button" class="act" data-act="fit" data-id="${m}" ${ok ? '' : 'disabled'}>Fit</button></div>`;
        })
        .join('');
      body = `<h3>Submersible KS-1 · berthed</h3>
        <div class="need"><div class="row"><span>Hull</span><span>${pct(s.hull)}</span></div><div class="track"><i class="${s.hull < 0.35 ? 'low' : ''}" style="width:${pct(s.hull)}"></i></div></div>
        <div class="need"><div class="row"><span>Air</span><span>${airClock(s.air)}</span></div><div class="track"><i class="air" style="width:${pct(s.air / SUB_AIR)}"></i></div></div>
        ${
          s.hull < 1
            ? `<button type="button" class="act big" data-act="repair" ${haveFor(save, { plate: rc }) ? '' : 'disabled'}>Repair the hull <span class="costs">${costChips(save, { plate: rc })}</span></button>`
            : "<p class=\"ok\">Hull sound. The sub's air refills while berthed, and Kestrel's own tank refills whenever he is aboard.</p>"
        }
        ${s.hull <= 0 ? '<p class="why">The hull is breached: it must be repaired before anyone can take her out.</p>' : ''}
        ${this.riding()}
        <h3>Fitted modules</h3>
        ${fitted || '<p>No modules fitted yet.</p>'}
        ${fits ? `<h3>Modules to fit</h3>${fits}` : '<p class="ok">Every module available so far is fitted.</p>'}
        <h3>Deep shell</h3>
        ${ks1Done(save) >= KS1_STAGES.length ? `<div class="mod"><div><b>Deep shell</b> <small>Fitted: she is safe to ${CRUSH.plated} m.</small></div></div>` : this.stages()}
        <p>${s.aboard ? 'You are aboard: tap Exit (V) to climb out, or drive off.' : 'Swim up to the sub and tap Board (V) to take her out.'}</p>`;
    }
    const html = `<div class="head"><b>${code} · Moon pool dock</b><span>${powered ? 'powered' : 'no power'}</span>
        <button type="button" class="x" data-act="close" aria-label="Close">✕</button></div>${body}`;
    if (force || html !== this.lastHtml) {
      this.lastHtml = html;
      this.panel.innerHTML = html;
    }
  }
}

/** Plain text of a cost, for toasts: "3 hull plating, 2 scrap metal". */
export function costText(cost: Partial<Record<MaterialId, number>>): string {
  return MATERIAL_ORDER.filter((k) => cost[k])
    .map((k) => `${cost[k]} ${MATERIALS[k].name.toLowerCase()}`)
    .join(', ');
}
