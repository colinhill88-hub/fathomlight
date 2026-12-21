import { BaseLayout, isDone, pieceCode, Placed } from '../game/base';
import { isKey } from '../controls/bindings';
import { MATERIAL_ORDER, MaterialId, SaveData } from '../game/state';
import { isRestoration, buildableNow, decodableNow, FINDS, GEAR, gearBlocker, jobOf, jobRunning, jobSecondsLeft, KIT_GEAR, labList, OTHER_BLUEPRINTS, PIECE_BLUEPRINTS, queueAllGear, queueAllResearch, RESEARCH, researchBlocker, shopList, startQueuedGear, startResearch } from '../game/gear';
import { payCost } from '../game/creatures';
import { haveFor, missingText } from '../game/sub';
import { entry, logsInPassing } from '../game/scanner';
import { MATERIAL_ICONS } from './hud';

function gearLabel(g: { name: string; code: string }): string {
  return g.name.includes(g.code) ? g.name : `${g.name} ${g.code}`;
}

/**
 * The Lab and Workshop panel (milestone 7). Stop by a finished Lab or
 * Workshop and tap the button that appears (top right; keyboard K). The
 * camera looks at the piece and a panel on the right shows:
 *  - Lab: data finds carried back, and blueprints to decode (each runs for
 *    a while, with power);
 *  - Workshop: blueprints decoded so far, and gear to build from them.
 * Keyboard: K opens and closes, Esc closes.
 */

export interface StationDeps {
  save: SaveData;
  layout: BaseLayout;
  toast(text: string, kind?: 'item' | 'scan' | 'big' | 'warn'): void;
  refreshInventory(): void;
  persist(): void;
  refund(cost: Partial<Record<MaterialId, number>>): void;
}

function costChips(save: SaveData, cost: Partial<Record<MaterialId, number>>): string {
  return MATERIAL_ORDER.filter((k) => cost[k])
    .map((k) => {
      const have = save.bag[k] + save.stored[k];
      return `<span class="cost ${have >= cost[k]! ? '' : 'short'}">${MATERIAL_ICONS[k]}${have}/${cost[k]}</span>`;
    })
    .join('');
}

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
      if (act === 'research') this.research(el.dataset.id!);
      else if (act === 'decode-all') this.decodeAll();
      else if (act === 'build-all') this.buildAll();
      else if (act === 'clear-shop') {
        delete this.deps.save.shopQueue;
        this.deps.persist();
        this.render(true);
      }
      else if (act === 'clear-queue') {
        delete this.deps.save.labQueue;
        this.deps.persist();
        this.render(true);
      }
      else if (act === 'make') this.make(el.dataset.id!);
      else if (act === 'cancel') this.cancel();
      else if (act === 'close') this.close();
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

  private research(id: string): void {
    const { save, layout } = this.deps;
    const p = this.piece();
    const r = RESEARCH[id as keyof typeof RESEARCH];
    if (!p || !r || jobOf(save, p)) return;
    if (!layout.powered.has(p.id)) return this.deps.toast('The Lab needs power: join it to a current turbine', 'warn');
    const why = researchBlocker(save, r);
    if (why) return this.deps.toast(why, 'warn');
    if (jobRunning(save, `research:${r.id}`)) return this.deps.toast('Another Lab is already decoding that', 'warn');
    startResearch(save, p, r.id);
    if (save.labQueue) save.labQueue = save.labQueue.filter((q) => q !== r.id);
    this.deps.toast(`${pieceCode(layout, p)} is decoding the ${r.name.toLowerCase()} (about ${r.seconds} s, while it has power)`, 'big');
    this.deps.persist();
    this.render(true);
  }

  /**
   * Decode all (Colin, Nov 30, 2026): queue every blueprint that can be decoded now. This Lab starts
   * the first at once if it's free; free Labs take the rest in turn, each at its own time.
   */
  private decodeAll(): void {
    const { save, layout } = this.deps;
    const p = this.piece();
    if (!p) return;
    if (!layout.powered.has(p.id)) return this.deps.toast('The Lab needs power: join it to a current turbine', 'warn');
    const added = queueAllResearch(save);
    if (!added.length) return;
    if (!jobOf(save, p) && save.labQueue?.length) startResearch(save, p, save.labQueue.shift()!);
    if (save.labQueue && !save.labQueue.length) delete save.labQueue;
    const mins = Math.ceil(added.reduce((t, id) => t + RESEARCH[id].seconds, 0) / 60);
    this.deps.toast(`${added.length} blueprint${added.length === 1 ? '' : 's'} lined up: about ${mins} min of decoding, one after another`, 'big');
    this.deps.persist();
    this.render(true);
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
    this.deps.toast(`${pieceCode(layout, p)} is building the ${gearLabel(g)} (about ${g.seconds} s)`, 'big');
    this.deps.persist();
    this.render(true);
  }

  /** Stop a Workshop job (two taps): its materials come back. Lab jobs can't be stopped. */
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
    const code = pieceCode(layout, p);
    const lab = p.kind === 'lab';
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const j = jobOf(save, p);
    let body = '';
    if (!isDone(p)) {
      body = `<p class="why">This ${lab ? 'Lab' : 'Workshop'} is still a frame. The drone has to finish welding it.</p>`;
    } else {
      if (j) {
        const [what, id] = j.id.split(':');
        const name = what === 'research' ? RESEARCH[id as keyof typeof RESEARCH].name : gearLabel(GEAR[id as keyof typeof GEAR]);
        const armed = Date.now() - this.cancelArmed < 3000;
        body += `<h3>${what === 'research' ? 'Decoding' : 'Building'}: ${name}</h3>
          <div class="need"><div class="row"><span>${powered ? `About ${jobSecondsLeft(j)} s left` : 'Paused: no power'}</span><span>${pct(j.progress)}</span></div><div class="track"><i style="width:${pct(j.progress)}"></i></div></div>
          ${what === 'build' ? `<button type="button" class="act ${armed ? 'armed' : ''}" data-act="cancel">${armed ? 'Tap again to stop' : 'Stop building'}</button>` : ''}`;
      }
      if (lab) {
        const finds = save.finds.filter((f) => f !== 'nurserylog').map((f) => `<div class="mod"><div><b>${FINDS[f].name}</b><small>${FINDS[f].text}</small></div></div>`).join('');
        const decoded: string[] = [];
        const needed: string[] = [];
        const rows = labList(save).map((id) => {
          const r = RESEARCH[id];
          if (save.blueprints.includes(id)) {
            decoded.push(`<div class="mod"><div><b>${r.name}</b><small>${PIECE_BLUEPRINTS[id] ? 'Decoded: its build card is in build mode now.' : (OTHER_BLUEPRINTS[id] ?? 'Decoded. Build it in a Workshop.')}</small></div></div>`);
            return '';
          }
          // Blueprints whose finds are still out in the world stay hidden until you have seen what they come from.
          if (r.finds.length && !r.finds.some((f) => save.finds.includes(f)) && id !== 'light') return '';
          // Milestone 10: the trench's own blueprints stay hidden until you have scanned the trench.
          if (r.scans.includes('trench') && !save.scans.includes('trench')) return '';
          if (j?.id === `research:${id}`) return '';
          if (jobRunning(save, `research:${id}`)) return `<div class="mod"><div><b>${r.name}</b><small>Decoding now.</small></div></div>`;
          const qi = save.labQueue?.indexOf(id) ?? -1;
          if (qi >= 0) return `<div class="mod"><div><b>${r.name}</b><small>In the queue (${qi + 1} of ${save.labQueue!.length}).</small><div class="costs"><span class="cost">${r.seconds} s</span></div></div></div>`;
          const why = researchBlocker(save, r);
          const missing = r.scans.filter(id => !save.scans.includes(id));
          const names = (ids: string[]) => ids.map(id => entry(id)?.name ?? id).join(', ');
          const nearby = names(missing.filter(logsInPassing));
          const manual = names(missing.filter(id => !logsInPassing(id)));
          const instructions = [nearby && 'Swim near ' + nearby + '.', manual && 'Scan ' + manual + '.']
            .filter(Boolean).join(' ') || (why ?? r.text);
          if (why) {
            needed.push(`<div class="mod"><div><b>${r.name}</b><small>${instructions}</small></div></div>`);
            return '';
          }
          const busy = !!j;
          return `<div class="mod"><div><b>${r.name}</b><small>${instructions}</small><div class="costs"><span class="cost">${r.seconds} s</span></div></div>
            <button type="button" class="act" data-act="research" data-id="${id}" ${busy || !powered ? 'disabled' : ''}>Decode</button></div>`;
        }).join('');
        // Decode all: shown when there's more than one to start, or one waiting while this Lab is busy.
        const waiting = decodableNow(save).filter((id) => !save.labQueue?.includes(id));
        const queued = save.labQueue?.length ?? 0;
        const allBtn = powered && (waiting.length >= 2 || (waiting.length === 1 && !!j))
          ? `<button type="button" class="act decode-all" data-act="decode-all">Decode all <small>${waiting.length}</small></button>`
          : '';
        const clearBtn = queued ? `<button type="button" class="act" data-act="clear-queue">Clear the queue <small>${queued}</small></button>` : '';
        if (rows || allBtn || clearBtn) body += `<h3>Decoding bench</h3>${allBtn || clearBtn ? `<div class="lab-queue">${allBtn}${clearBtn}</div>` : ''}${rows}`;
        if (needed.length) body += '<h3>Field research</h3>' + needed.join('');
        if (finds) body += '<h3>Samples recovered</h3>' + finds;
        if (decoded.length) body += '<h3>Decoded</h3>' + decoded.join('');
      } else {
        const fitted: string[] = [];
        const rows = shopList(save).map((id) => {
          const g = GEAR[id];
          const title = gearLabel(g);
          if (save.gear.includes(id)) {
            fitted.push(`<div class="mod fitted"><div><b>${title}</b><small>${g.job}</small></div></div>`);
            return '';
          }
          if (!save.blueprints.includes(g.blueprint) && id !== 'light') return '';
          const known = save.blueprints.includes(g.blueprint);
          if (j?.id === `build:${id}`) return '';
          const busy = !!j;
          if (jobRunning(save, `build:${id}`)) return `<div class="mod"><div><b>${title}</b><small>${isRestoration(g.blueprint) ? 'Restoring' : 'Building'} now.</small></div></div>`;
          const si = save.shopQueue?.indexOf(id) ?? -1;
          if (si >= 0)
            return `<div class="mod"><div><b>${title}</b><small>In the queue (${si + 1} of ${save.shopQueue!.length})${haveFor(save, g.cost) ? '' : `: waiting for ${missingText(save, g.cost)}`}.</small><div class="costs">${costChips(save, g.cost)}<span class="cost">${g.seconds} s</span></div></div></div>`;
          const block = known ? gearBlocker(save, id) : null;
          const ok = known && !block && haveFor(save, g.cost) && powered && !busy;
          const carried = id === 'relay' ? save.relayKits : id === 'tankkit' ? save.tankKits ?? 0 : id === 'displaykit' ? save.displayKits ?? 0 : 0;
          const kits = KIT_GEAR.includes(id) && carried ? ` <b>${carried} ${id === 'relay' ? 'carried, ready to plant' : 'ready to fit at a Habitat console'}.</b>` : '';
          return `<div class="mod"><div><b>${title}</b><small>${known ? (block ? `<b>${block}</b> ` : '') + g.job + kits : 'A glowfin that trusts Kestrel can teach him how. Hand-feed one in the Sanctuary tank.'}</small>${
            known ? `<div class="costs">${costChips(save, g.cost)}<span class="cost">${g.seconds} s</span></div>` : ''
          }</div><button type="button" class="act" data-act="make" data-id="${id}" ${ok ? '' : 'disabled'}>${isRestoration(g.blueprint) ? 'Restore' : 'Build'}</button></div>`;
        }).join('');
        // Build all: shown when there's more than one to start, or one waiting while this Workshop is busy.
        const waiting = buildableNow(save).filter((id) => !save.shopQueue?.includes(id));
        const queued = save.shopQueue?.length ?? 0;
        const allBtn = powered && (waiting.length >= 2 || (waiting.length === 1 && !!j))
          ? `<button type="button" class="act decode-all" data-act="build-all">Build all <small>${waiting.length}</small></button>`
          : '';
        const clearBtn = queued ? `<button type="button" class="act" data-act="clear-shop">Clear the queue <small>${queued}</small></button>` : '';
        if (!j || rows || allBtn || clearBtn) body += `<h3>Workbench</h3>${allBtn || clearBtn ? `<div class="lab-queue">${allBtn}${clearBtn}</div>` : ''}${rows || '<p>No gear waiting. Check the Lab for blueprints.</p>'}`;
        if (fitted.length) body += '<h3>In use</h3>' + fitted.join('');
      }
      if (!powered) body += '<p class="why">No power: join it to a current turbine to work.</p>';
      else if (layout.powerRate(p.id) < 1) body += `<p class="why">Short of power: the base draws more than it makes, so this ${lab ? 'Lab' : 'Workshop'} works at ${Math.round(layout.powerRate(p.id) * 100)}% speed. Add a power source.</p>`;
    }
    const html = `<div class="head"><b>${lab ? 'Lab' : 'Workshop'}</b><span class="station-code">${code}</span><span class="power-state ${powered ? 'online' : ''}">${powered ? 'Powered' : 'No power'}</span>
        <button type="button" class="x" data-act="close" aria-label="Close">✕</button></div>${body}`;
    if (force || html !== this.lastHtml) {
      this.lastHtml = html;
      if (force) this.panel.dataset.room = lab ? 'lab' : 'workshop';
      this.panel.innerHTML = html;
    }
  }
}
