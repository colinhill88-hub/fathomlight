import { BaseLayout, isDone, Placed } from '../game/base';
import { isKey } from '../controls/bindings';
import { MATERIAL_ORDER, MaterialId, SaveData } from '../game/state';
import { isRestoration, buildableNow, FINDS, GEAR, gearBlocker, jobOf, jobRunning, jobSecondsLeft, KIT_GEAR, queueAllGear, RESEARCH, RESEARCH_ORDER, researchBlocker, RETIRED_RESEARCH, shopList, startQueuedGear } from '../game/gear';
import { payCost } from '../game/creatures';
import { powerSays } from '../game/power';
import { haveFor, missingText } from '../game/sub';
import { entry, logsInPassing } from '../game/scanner';
import { MATERIAL_ICONS } from './hud';

/**
 * The Lab and Workshop panel (milestone 7). Stop by a finished Lab or
 * Workshop and tap the button that appears (top right; keyboard K). The
 * camera looks at the piece and a panel on the right shows:
 *  - Lab (older bases only, P28a): a read-only record of what is still to
 *    find and what is known;
 *  - Workshop: gear to build from the known blueprints.
 * Keyboard: K opens and closes, Esc closes.
 */

export interface StationDeps {
  save: SaveData;
  layout: BaseLayout;
  toast(text: string, kind?: 'item' | 'scan' | 'big' | 'warn'): void;
  refreshInventory(): void;
  persist(): void;
  refund(cost: Partial<Record<MaterialId, number>>): void;
  /** P52: open Build with the generator this room needs in hand. */
  fixPower(id: number): void;
}

function costChips(save: SaveData, cost: Partial<Record<MaterialId, number>>): string {
  return MATERIAL_ORDER.filter((k) => cost[k])
    .map((k) => {
      const have = save.bag[k] + save.stored[k];
      return `<span class="cost ${have >= cost[k]! ? '' : 'short'}">${MATERIAL_ICONS[k]}${have}/${cost[k]}</span>`;
    })
    .join('');
}

/** A blueprint's plain name: no catalogue code, no "blueprint". */
const plainName = (n: string) => n.replace(/ blueprint$/i, '').replace(/ [A-Z]{2,3}-[A-Z0-9]+$/, '');

export class StationMode {
  active = false;
  pieceId: number | null = null;
  available: number | null = null;

  private btn = document.getElementById('station-btn') as HTMLButtonElement;
  private lbl = this.btn.querySelector('.lbl') as HTMLElement;
  private panel = document.getElementById('station-panel')!;
  private lastHtml = '';
  private clock = 0;
  private cancelArmed = 0;

  constructor(private readonly deps: StationDeps) {
    this.btn.addEventListener('click', () => this.toggle());
    this.panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.panel.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled) return;
      const act = el.dataset.act!;
      if (act === 'build-all') this.buildAll();
      else if (act === 'clear-shop') {
        delete this.deps.save.shopQueue;
        this.deps.persist();
        this.render(true);
      }
      else if (act === 'make') this.make(el.dataset.id!);
      else if (act === 'cancel') this.cancel();
      else if (act === 'close') this.close();
      else if (act === 'power' && this.pieceId !== null) {
        const id = this.pieceId;
        this.close();
        this.deps.fixPower(id);
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (isKey('lab', k)) this.toggle();
      else if (!this.active) return;
      else if (k === 'escape') this.close();
      else return;
      e.preventDefault();
    });
  }

  /** Show the button while by a finished Lab or Workshop (its id), or hide it (null). */
  setAvailable(id: number | null): void {
    if (id === this.available) return;
    this.available = id;
    const p = id !== null ? this.deps.layout.pieces.find((q) => q.id === id) : null;
    if (p) {
      this.lbl.textContent = p.kind === 'lab' ? 'Lab' : 'Workshop';
      this.btn.setAttribute('aria-label', p.kind === 'lab' ? 'Lab' : 'Workshop');
      this.btn.dataset.kind = p.kind;
    }
    this.btn.classList.toggle('show', id !== null);
    if (id === null && this.active) this.close();
  }

  toggle(): void {
    if (this.active) this.close();
    else if (this.available !== null) this.open(this.available);
  }

  open(id: number): void {
    this.active = true;
    this.pieceId = id;
    this.panel.scrollTop = 0;
    document.body.classList.add('stationing');
    this.btn.setAttribute('aria-pressed', 'true');
    this.render(true);
  }

  close(): void {
    if (!this.active) return;
    this.active = false;
    this.pieceId = null;
    document.body.classList.remove('stationing');
    this.btn.setAttribute('aria-pressed', 'false');
    this.deps.persist();
  }

  private piece(): Placed | null {
    return this.deps.layout.pieces.find((p) => p.id === this.pieceId) ?? null;
  }

  /** Build all (Nov 30, 2026): queue every piece of gear that can be built; each is paid for as it starts. */
  private buildAll(): void {
    const { save, layout } = this.deps;
    const p = this.piece();
    if (!p) return;
    if (!layout.powered.has(p.id)) return this.deps.toast('The Workshop needs power: join it to a current turbine', 'warn');
    const added = queueAllGear(save);
    if (!added.length) return;
    if (!jobOf(save, p)) startQueuedGear(save, p);
    this.deps.refreshInventory();
    const mins = Math.ceil(added.reduce((t, id) => t + GEAR[id].seconds, 0) / 60);
    this.deps.toast(`${added.length} piece${added.length === 1 ? '' : 's'} of gear lined up: about ${mins} min of building. Each is paid for as it starts.`, 'big');
    this.deps.persist();
    this.render(true);
  }

  private make(id: string): void {
    const { save, layout } = this.deps;
    const p = this.piece();
    const g = GEAR[id as keyof typeof GEAR];
    if (!p || !g || jobOf(save, p) || (save.gear.includes(g.id) && !KIT_GEAR.includes(g.id))) return;
    if (!layout.powered.has(p.id)) return this.deps.toast('The Workshop needs power: join it to a current turbine', 'warn');
    if (!save.blueprints.includes(g.blueprint)) return this.deps.toast(id === 'light' ? 'A glowfin that trusts Kestrel can teach him this' : 'Its blueprint is not known yet', 'warn');
    const block = gearBlocker(save, g.id);
    if (block) return this.deps.toast(block, 'warn');
    if (jobRunning(save, `build:${g.id}`)) return this.deps.toast('Another Workshop is already building that', 'warn');
    if (!payCost(save, g.cost)) return this.deps.toast(`The ${g.name.toLowerCase()} still needs ${missingText(save, g.cost)}`, 'warn');
    save.jobs[String(p.id)] = { id: `build:${g.id}`, progress: 0 };
    if (save.shopQueue) save.shopQueue = save.shopQueue.filter((q) => q !== g.id);
    this.deps.refreshInventory();
    this.deps.toast(`Building: ${g.name}`, 'big');
    this.deps.persist();
    this.render(true);
  }

  /** Stop a Workshop job (two taps): its materials come back. */
  private cancel(): void {
    const { save } = this.deps;
    const p = this.piece();
    const j = p ? jobOf(save, p) : null;
    if (!p || !j || !j.id.startsWith('build:')) return;
    if (Date.now() - this.cancelArmed > 3000) {
      this.cancelArmed = Date.now();
      this.render(true);
      return;
    }
    this.cancelArmed = 0;
    delete save.jobs[String(p.id)];
    this.deps.refund(GEAR[j.id.slice(6) as keyof typeof GEAR].cost);
    this.deps.refreshInventory();
    this.deps.toast('Build stopped. Materials returned.');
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
    const p = this.piece();
    if (!p) return this.close();
    const powered = layout.powered.has(p.id);
    const lab = p.kind === 'lab';
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const j = jobOf(save, p);
    let body = '';
    if (!isDone(p)) {
      body = `<p class="why">Waiting for the drone</p>`;
    } else {
      if (lab) {
        const names = (ids: string[]) => ids.map(id => entry(id)?.name ?? id).join(', ');
        const needed: string[] = [];
        const waiting: string[] = [];
        for (const id of RESEARCH_ORDER) {
          const r = RESEARCH[id];
          if (save.blueprints.includes(id)) continue;
          // Blueprints whose finds are still out in the world stay hidden until you have seen what they come from.
          if (r.finds.length && !r.finds.some((f) => save.finds.includes(f))) continue;
          // Milestone 10: the trench's own blueprints stay hidden until you have scanned the trench.
          if (r.scans.includes('trench') && !save.scans.includes('trench')) continue;
          const missing = r.scans.filter(s => !save.scans.includes(s));
          const nearby = names(missing.filter(logsInPassing));
          const manual = names(missing.filter(s => !logsInPassing(s)));
          const instructions = [nearby && 'Swim near ' + nearby + '.', manual && 'Scan ' + manual + '.']
            .filter(Boolean).join(' ') || (researchBlocker(save, r) ?? r.text);
          needed.push(`<div class="mod"><div><b>${plainName(r.name)}</b><small>${instructions}</small></div></div>`);
          // A find is only listed while it waits on a scan.
          if (missing.length) for (const f of r.finds) if (save.finds.includes(f)) waiting.push(`<div class="mod"><div><b>${FINDS[f].name}</b><small>${FINDS[f].text}</small></div></div>`);
        }
        const known = [...RESEARCH_ORDER, ...RETIRED_RESEARCH]
          .filter((id) => id !== 'dart' && save.blueprints.includes(id))
          .map((id) => `<div class="mod"><div><b>${plainName(RESEARCH[id].name)}</b></div></div>`);
        if (needed.length) body += '<h3>Still to find</h3>' + needed.join('');
        if (waiting.length) body += '<h3>Waiting on a scan</h3>' + waiting.join('');
        if (known.length) body += '<h3>Known</h3>' + known.join('');
      } else {
        if (j?.id.startsWith('build:')) {
          const name = GEAR[j.id.slice(6) as keyof typeof GEAR].name;
          const armed = Date.now() - this.cancelArmed < 3000;
          body += `<h3>${name}</h3>
          <div class="need"><div class="row"><span>${powered ? `${jobSecondsLeft(j)} s` : 'Paused: no power'}</span><span>${pct(j.progress)}</span></div><div class="track"><i style="width:${pct(j.progress)}"></i></div></div>
          <button type="button" class="act ${armed ? 'armed' : ''}" data-act="cancel">${armed ? 'Tap again to stop' : 'Stop building'}</button>`;
        }
        const rows = shopList(save).map((id) => {
          const g = GEAR[id];
          const title = g.name;
          // What he already wears is in the Field kit.
          if (save.gear.includes(id)) return '';
          if (!save.blueprints.includes(g.blueprint) && id !== 'light') return '';
          const known = save.blueprints.includes(g.blueprint);
          if (j?.id === `build:${id}`) return '';
          const busy = !!j;
          if (jobRunning(save, `build:${id}`)) return `<div class="mod"><div><b>${title}</b><small>${isRestoration(g.blueprint) ? 'Restoring' : 'Building'} now.</small></div></div>`;
          const si = save.shopQueue?.indexOf(id) ?? -1;
          if (si >= 0)
            return `<div class="mod"><div><b>${title}</b><small>Queued</small><div class="costs">${costChips(save, g.cost)}</div></div></div>`;
          const block = known ? gearBlocker(save, id) : null;
          const ok = known && !block && haveFor(save, g.cost) && powered && !busy;
          const carried = id === 'relay' ? save.relayKits : id === 'tankkit' ? save.tankKits ?? 0 : id === 'displaykit' ? save.displayKits ?? 0 : 0;
          const kits = KIT_GEAR.includes(id) && carried ? ` <b>${carried} ${id === 'relay' ? 'carried' : 'ready to fit'}</b>` : '';
          return `<div class="mod"><div><b>${title}</b><small>${known ? (block ? `<b>${block}</b> ` : '') + g.job + kits : 'A glowfin that trusts Kestrel can teach him this.'}</small>${
            known ? `<div class="costs">${costChips(save, g.cost)}</div>` : ''
          }</div><button type="button" class="act" data-act="make" data-id="${id}" ${ok ? '' : 'disabled'}>${isRestoration(g.blueprint) ? 'Restore' : 'Build'}</button></div>`;
        }).join('');
        // Build all: shown when there's more than one to start, or one waiting while this Workshop is busy.
        const waiting = buildableNow(save).filter((id) => !save.shopQueue?.includes(id));
        const queued = save.shopQueue?.length ?? 0;
        const allBtn = powered && (waiting.length >= 2 || (waiting.length === 1 && !!j))
          ? `<button type="button" class="act decode-all" data-act="build-all">Build all <small>${waiting.length}</small></button>`
          : '';
        const clearBtn = queued ? `<button type="button" class="act" data-act="clear-shop">Clear queue <small>${queued}</small></button>` : '';
        if (!j || rows || allBtn || clearBtn) body += `${allBtn || clearBtn ? `<div class="lab-queue">${allBtn}${clearBtn}</div>` : ''}${rows || '<p>Nothing to make yet</p>'}`;
      }
      // A Lab only keeps records, so power makes no difference to it.
      const power = lab ? null : powerSays(save, layout, p.id);
      if (power) body += `<p class="why">${power.text}</p>${power.label ? `<button type="button" class="act" data-act="power">${power.label}</button>` : ''}`;
    }
    const html = `<div class="head"><b>${lab ? 'Lab' : 'Workshop'}</b>${lab || powered ? '' : '<span class="power-state">No power</span>'}
        <button type="button" class="x" data-act="close" aria-label="Close">✕</button></div>${body}`;
    if (force || html !== this.lastHtml) {
      this.lastHtml = html;
      if (force) this.panel.dataset.room = lab ? 'lab' : 'workshop';
      this.panel.innerHTML = html;
    }
  }
}
