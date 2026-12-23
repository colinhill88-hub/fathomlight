import { requestText, rewardText } from '../game/collection';
import { SONG_BONUS } from '../game/creatures';
import { ensureOrders, handOverOrder, orderRewardName, orderRewardText, orderWants, songLeft, takeOrder } from '../game/orders';
import { MATERIALS } from '../game/state';
import type { Order, SaveData } from '../game/state';
import { MATERIAL_ICONS } from './hud';

export interface ExchangeDeps {
  save(): SaveData;
  persist(): void;
  changed(): void;
  toast(text: string, kind?: 'item' | 'scan' | 'big' | 'warn'): void;
  refreshInventory(): void;
  /** One of Linnea's orders was completed and its reward given. */
  onOrder(order: Order, line: string): void;
}

/** Linnea's buoy: her two orders, then the creatures she would love to see. */
export class ExchangePanel {
  open = false;
  private el: HTMLDivElement;

  constructor(private readonly deps: ExchangeDeps) {
    this.el = document.createElement('div');
    this.el.id = 'exchange-panel';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Linnea’s buoy');
    this.el.hidden = true;
    document.body.appendChild(this.el);

    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) {
        this.close();
        return;
      }
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-ex]');
      if (!btn) return;
      const act = btn.dataset.ex!;
      if (act === 'close') this.close();
      else if (act === 'take-order') this.take(Number(btn.dataset.id));
      else if (act === 'hand-over') this.handOver();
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
    ensureOrders(this.deps.save());
    this.open = true;
    this.el.hidden = false;
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.el.hidden = true;
    this.deps.persist();
  }

  private take(orderId: number): void {
    const s = this.deps.save();
    const hadGiven = Object.keys(s.orders?.tray ?? {}).length > 0;
    if (!takeOrder(s, orderId)) return;
    if (hadGiven) this.deps.toast('What you had handed over is back in base storage.', 'item');
    this.deps.refreshInventory();
    this.deps.persist();
    this.rerender();
  }

  private handOver(): void {
    const s = this.deps.save();
    const res = handOverOrder(s);
    this.deps.refreshInventory();
    this.deps.persist();
    if (res.done) {
      this.deps.changed();
      this.deps.onOrder(res.done.order, res.done.line);
    } else if (res.moved) this.deps.toast(`Handed Linnea ${res.moved} piece${res.moved > 1 ? 's' : ''}.`, 'item');
    this.rerender();
  }

  /** Redraw without losing the place on the page. */
  private rerender(): void {
    const scroll = this.el.querySelector('.ex-body')?.scrollTop ?? 0;
    this.render();
    const body = this.el.querySelector('.ex-body');
    if (body) body.scrollTop = scroll;
  }

  private renderOrder(s: SaveData, o: Order, taken: number | undefined): string {
    const mine = taken === o.id;
    const wants = orderWants(s, o);
    const rows = wants
      .map((w) => `<li class="${w.have >= w.need ? 'met' : ''}">${MATERIAL_ICONS[w.mat]}<span>${MATERIALS[w.mat].name}${w.given ? `<small>${w.given} handed over</small>` : ''}</span><b>${w.have}/${w.need}</b></li>`)
      .join('');
    // Anything in the bag or storage that this order still lacks?
    const canGive = mine && wants.some((w) => w.have > w.given);
    const button = mine
      ? `<button type="button" class="ex-go primary" data-ex="hand-over" ${canGive ? '' : 'disabled'}>${canGive ? 'Hand over' : 'Nothing to hand over yet'}</button>`
      : `<button type="button" class="ex-go" data-ex="take-order" data-id="${o.id}">${taken === undefined ? 'Take this one' : 'Switch to this one'}</button>`;
    return `<article class="ex-order${mine ? ' taken' : taken === undefined ? '' : ' other'}">
      ${mine ? '<em class="ex-o-mark">Taken</em>' : ''}
      <p class="ex-o-line">“${o.line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}”</p>
      <ul class="ex-o-wants">${rows}</ul>
      <div class="ex-o-reward"><small>She gives</small><b>${orderRewardName(o.reward)}</b><p>${orderRewardText(o.reward)}</p></div>
      ${button}
    </article>`;
  }

  private renderLinnea(s: SaveData): string {
    const st = ensureOrders(s);
    const left = songLeft(s);
    const reqs = s.requests?.active ?? [];
    const wishes = reqs
      .map((q) => `<li><b>${requestText(q).replace(/^./, (m) => m.toUpperCase())}</b><small>Bring one to her in the jar · she'll give ${rewardText(q.reward)}</small></li>`)
      .join('');
    return `
      ${left > 0 ? `<p class="ex-song">♪ Linnea is humming: creatures make ${SONG_BONUS * 100}% faster · ${left >= 60 ? `${Math.ceil(left / 60)} min` : `${Math.ceil(left)} s`} left</p>` : ''}
      <h3 class="ex-sec-title">Choose one for Linnea <span>No time limit${st.done ? ` · ${st.done} done` : ''}</span></h3>
      <div class="ex-orders">${st.offer.map((o) => this.renderOrder(s, o, st.taken)).join('')}</div>
      ${wishes ? `<h3 class="ex-sec-title">She’d love to see <span>${s.requests?.done ?? 0} shown so far</span></h3><ul class="bk-reqs">${wishes}</ul>` : ''}`;
  }

  render(): void {
    if (!this.open) return;
    this.el.innerHTML = `<div class="ex-card">
      <header class="ex-head">
        <div>
          <h2>Linnea’s buoy</h2>
          <span class="ex-sub">Moored just east of the base</span>
        </div>
        <button type="button" class="fk-close" data-ex="close" aria-label="Close">✕</button>
      </header>
      <div class="ex-body">${this.renderLinnea(this.deps.save())}</div>
    </div>`;
  }
}
