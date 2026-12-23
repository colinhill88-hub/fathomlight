import { fillBagIcon } from './hud';
import { isKey } from '../controls/bindings';
import { DiscardAsk, showKg } from '../game/bag';
import { SPECIES, SPECIES_ORDER } from '../game/creatures';
import { GEAR } from '../game/gear';
import { LODES } from '../game/lodes';
import { SCAN_ENTRIES } from '../game/scanner';
import { FRAGMENTS, fragmentNeed, vocabulary } from '../game/signals';
import { orderReady, orderWants, takenOrder } from '../game/orders';
import { BASE_OXYGEN, bagLimits, carriedKg, EUROPA_KG, GearId, MATERIAL_ORDER, MATERIALS, MaterialId, SaveData, TANK_BONUS, TOTAL_AIR_TANKS, maxOxygen } from '../game/state';
import { KS1_STAGES, ks1Done, MODULES, moduleList } from '../game/sub';
import { CRUSH } from '../world/terrain';
import { emblemSvg, type RewardIcon } from './reward';
import type { JarLook, KitLook } from '../actors/diver';
import type { KitPart } from '../actors/walker';
import { KitPortrait } from './kitPortrait';
import { book, DECOR, DECOR_ORDER, FORM_ROW, formName, formsOf, formsPage, formTier, kindKey, kindName, pageOf, requestText, rewardText, sourceText, type FormId } from '../game/collection';
import { allKept, creatureName } from '../game/creatures';
import { COLOURS, PATTERNS, RARE_COLOUR, traitsOf, WILD_PATTERNS, type Traits } from '../game/traits';
import type { CreatureData, SpeciesId } from '../game/state';
import { snapImg } from './creatureSnap';
import { europaArtUrl } from '../art/europaArt';
import { HELPER_ROOM, HELPERS, helpersOf } from '../game/helpers';
import { ACHIEVEMENTS, afterSong } from '../game/achievements';
import { cap, friendsAt, SEA_STEPS, seaSteps, stepOf, STEPS, STRETCHES } from '../game/sea';
import { beenTo } from './zonemap';
import { EUROPA_CREATURES, isWarm, RAY_TRUST, TANK_TRAITS, type EuropaSpecies, type TankTrait } from '../game/europa';

/*
 * Phase 15: the Field kit (I, the View button, or the kit button by the log).
 * Phase 17a: the Kit tab's portrait is the real Kestrel rig (kitPortrait.ts),
 * and pointing at a card (hover, tap, or the gamepad's highlight) lights that
 * part up on the body; a part not found yet shows as a dark "???" shape.
 * A pause screen in the spirit of an adventure game's gear sub-screen:
 *
 *   Bag         what the dive bag weighs, piece by piece, and throwing cargo
 *               away (P10d; permanent, so it always asks first).
 *   Kit         Kestrel drawn wearing what the save has (suit tier, lamp,
 *               thrusters, boots, visor, cowl, jar and satchel, harpoon,
 *               resonator), each piece of gear as a card. Gear not found yet
 *               shows as a dark silhouette with no name: a hint that there is
 *               more out there, without a spoiler. KS-1 and KD-1 beside it.
 *   Collection  Creatures (scanned, kept, grown, bred), the Signal array's
 *               patterns and spools, and the finds that can be counted:
 *               air tanks, echo whorls, scanner log, drill lodes.
 *
 * The world holds still while it is open (main.ts treats it like the pause
 * menu). Esc, I or ✕ closes it; a gamepad's B closes it through PadNav, and
 * LB / RB switch tabs.
 */

const WHORLS_TOTAL = 5;

interface Slot {
  icon: RewardIcon;
  name: string;
  code?: string;
  line: string;
  have: boolean;
  /** Known but not in use (a module in the dock, not fitted). */
  dim?: boolean;
  /** Phase 17a: the part of Kestrel's body this card lights up in the portrait. */
  part?: KitPart;
}

export interface FieldKitDeps {
  save: () => SaveData;
  /** P10d: throw cargo away for good; returns how many went. */
  discard: (kind: MaterialId, count: number) => number;
  openLog: () => void;
  openMap: () => void;
  /** The zone map is the Signal array's: offer it once one is built and powered. */
  canMap: () => boolean;
  onOpenChange: (open: boolean) => void;
  /** Phase 17a: what Kestrel wears (the same look the world's rig uses) and the jar's creature. */
  kitLook: () => KitLook;
  jar: () => JarLook | null;
  /** Phase 20: open a creature's card (above the Field kit). */
  openCard: (c: CreatureData) => void;
  /** Send a won-over machine back to its wreck. */
  letMachineGo: (id: number) => void;
}

export class FieldKit {
  private el: HTMLDivElement;
  private tab: 'kit' | 'bag' | 'book' | 'collection' | 'goals' = 'kit';
  /** P10d: the discard waiting for a yes, and what the last one freed. */
  private discarding = new DiscardAsk();
  private freed = '';
  /** Phase 20: the book's open page and chosen cell. */
  private page: SpeciesId = 'glowfin';
  private cell: { colour: number; pattern: number } | null = null;
  /** Phase 22: the chosen rare form on the page. */
  private form: FormId | null = null;
  open = false;
  private portrait = new KitPortrait();
  /** The card under the mouse, and the one tapped or clicked (it stays lit until another is chosen). */
  private hoverCard: HTMLElement | null = null;
  private chosenId: string | null = null;

  constructor(private deps: FieldKitDeps) {
    this.el = document.createElement('div');
    this.el.id = 'field-kit';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Field kit');
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.dataset.part) {
        // A tap or click picks the card (again: lets it go), so touch can light parts too.
        this.chosenId = this.chosenId === b.dataset.id ? null : b.dataset.id ?? null;
        this.lightUp();
        return;
      }
      const act = b.dataset.act;
      if (act === 'close') this.close();
      else if (act === 'bag-one' || act === 'bag-all') this.askDiscard(b.dataset.id as MaterialId, act === 'bag-all');
      else if (act === 'bag-yes') this.confirmDiscard();
      else if (act === 'kit' || act === 'bag' || act === 'collection' || act === 'book' || act === 'goals') {
        this.tab = act;
        this.discarding.cancel();
        this.freed = '';
        this.render();
      } else if (act === 'bk-page') {
        this.page = b.dataset.id as SpeciesId;
        this.cell = null;
        this.form = null;
        this.render();
      } else if (act === 'bk-form') {
        const f = b.dataset.id as FormId;
        this.form = this.form === f ? null : f;
        this.cell = null;
        this.render();
      } else if (act === 'bk-cell') {
        const [colour, pattern] = (b.dataset.id ?? '0:0').split(':').map(Number);
        this.cell = this.cell && this.cell.colour === colour && this.cell.pattern === pattern ? null : { colour, pattern };
        this.form = null;
        this.render();
      } else if (act === 'bk-card') {
        const c = allKept(this.deps.save()).find((x) => x.id === Number(b.dataset.id));
        if (c) this.deps.openCard(c);
      } else if (act === 'mach-ask') {
        const id = Number(b.dataset.id);
        this.goAsk = this.goAsk === id ? null : id;
        this.render();
        this.el.querySelector<HTMLElement>(`[data-act="mach-ask"][data-id="${id}"]`)?.focus({ preventScroll: true });
      } else if (act === 'mach-yes') {
        this.goAsk = null;
        this.deps.letMachineGo(Number(b.dataset.id));
        this.render();
      } else if (act === 'log') {
        this.close();
        this.deps.openLog();
      } else if (act === 'map') {
        this.close();
        this.deps.openMap();
      }
    });
    this.el.addEventListener('pointerover', (e) => {
      if ((e as PointerEvent).pointerType !== 'mouse') return;
      const c = (e.target as HTMLElement).closest<HTMLElement>('.fk-slot[data-part]');
      if (c !== this.hoverCard) {
        this.hoverCard = c;
        this.lightUp();
      }
    });
    this.el.addEventListener('pointerleave', () => {
      this.hoverCard = null;
      this.lightUp();
    });
    // The gamepad's highlight (PadNav adds .pad-focus to the button it is on).
    new MutationObserver(() => this.lightUp()).observe(this.el, { subtree: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      // Phase 20: typing a name on a creature card (above the kit) must not close the kit.
      if ((e.target as HTMLElement)?.closest?.('input') || document.getElementById('creature-card')?.hidden === false) return;
      const k = e.key.toLowerCase();
      if (k === 'escape' || isKey('kit', k)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        // Escape backs out of a pending discard before it closes the kit.
        const ask = this.discarding.pending;
        if (k === 'escape' && ask) this.askDiscard(ask.kind, ask.all);
        else this.close();
      }
    }, true);
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  /** Phase 20: open straight at the collection book. */
  showBook(species?: SpeciesId): void {
    this.tab = 'book';
    if (species) this.page = species;
    if (this.open) this.render();
    else this.show();
  }

  show(): void {
    if (this.open) return;
    this.open = true;
    this.el.hidden = false;
    this.chosenId = null;
    this.hoverCard = null;
    this.discarding.cancel();
    this.goAsk = null;
    this.freed = '';
    this.portrait.setKit(this.deps.kitLook(), this.deps.jar());
    this.render();
    this.portrait.show();
    this.deps.onOpenChange(true);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.el.hidden = true;
    this.portrait.hide();
    this.deps.onOpenChange(false);
  }

  /** Ask before throwing anything away; asking the same thing again is "keep it". */
  private askDiscard(kind: MaterialId, all: boolean): void {
    this.discarding.ask(kind, all);
    this.freed = '';
    this.render();
    // Rest on the safe button (Keep, or the one just kept), never on the yes.
    this.el.querySelector<HTMLElement>(`[data-act="bag-${all ? 'all' : 'one'}"][data-id="${kind}"]`)?.focus({ preventScroll: true });
  }

  private confirmDiscard(): void {
    const yes = this.discarding.take(this.deps.save());
    if (!yes) return;
    const n = this.deps.discard(yes.kind, yes.count);
    const m = MATERIALS[yes.kind];
    this.freed = n ? `Discarded ${n} ${(n === 1 ? m.name : m.plural).toLowerCase()}. ${showKg(n * m.kg)} kg freed.` : '';
    this.render();
  }

  /** Light the chosen card's part on the portrait: the hovered card first, then the pad's, then a tapped one. */
  private lightUp(): void {
    if (!this.open) return;
    const cards = [...this.el.querySelectorAll<HTMLElement>('.fk-slot[data-part]')];
    const hover = this.hoverCard && this.hoverCard.isConnected ? this.hoverCard : null;
    const pad = cards.find((c) => c.classList.contains('pad-focus')) ?? null;
    const chosen = cards.find((c) => c.dataset.id === this.chosenId) ?? null;
    const card = hover ?? pad ?? chosen;
    for (const c of cards) {
      const on = c === card;
      if (c.classList.contains('lit') !== on) c.classList.toggle('lit', on);
      c.setAttribute('aria-pressed', String(c === chosen));
    }
    const part = (card?.dataset.part as KitPart | undefined) ?? null;
    const known = !card?.classList.contains('unknown');
    this.portrait.highlight(part, known);
    const cap = this.el.querySelector<HTMLElement>('.fk-portrait figcaption');
    if (cap) {
      const base = cap.dataset.base ?? '';
      const text = card ? (known ? card.querySelector('b')?.textContent?.trim() ?? base : '??? · not found yet') : base;
      if (cap.textContent !== text) cap.textContent = text;
    }
  }

  // ---------------------------------------------------------------------------

  private render(): void {
    const s = this.deps.save();
    const body = this.tab === 'kit' ? this.kitTab(s) : this.tab === 'bag' ? this.bagTab(s) : this.tab === 'book' ? this.bookTab(s) : this.tab === 'goals' ? this.goalsTab(s) : this.collectionTab(s);
    this.el.innerHTML = `<div class="fk-card">
      <header class="fk-head">
        <h2>Field kit</h2>
        <div class="tabs" role="tablist">
          <button type="button" role="tab" data-act="kit" class="tab${this.tab === 'kit' ? ' on' : ''}" aria-selected="${this.tab === 'kit'}">Kit</button>
          <button type="button" role="tab" data-act="bag" class="tab${this.tab === 'bag' ? ' on' : ''}" aria-selected="${this.tab === 'bag'}">Bag</button>
          <button type="button" role="tab" data-act="book" class="tab${this.tab === 'book' ? ' on' : ''}" aria-selected="${this.tab === 'book'}">Book</button>
          <button type="button" role="tab" data-act="collection" class="tab${this.tab === 'collection' ? ' on' : ''}" aria-selected="${this.tab === 'collection'}">Collection</button>
          <button type="button" role="tab" data-act="goals" class="tab${this.tab === 'goals' ? ' on' : ''}" aria-selected="${this.tab === 'goals'}">Goals</button>
        </div>
        <button type="button" class="fk-close" data-act="close" aria-label="Close">✕</button>
      </header>
      <div class="fk-body">${body}</div>
      <footer class="fk-foot">
        <button type="button" data-act="log">Scanner log</button>
        <button type="button" data-act="map" ${this.deps.canMap() ? '' : 'hidden'}>Zone map</button>
      </footer>
    </div>`;
    if (this.tab === 'bag') {
      this.el.querySelectorAll<HTMLElement>('.bag-art').forEach(icon => fillBagIcon(icon, icon.dataset.material as MaterialId));
    }
    // The live portrait canvas survives redraws: put it back in its frame.
    this.el.querySelector('.fk-portrait .fk-rig-box')?.appendChild(this.portrait.canvas);
    this.lightUp();
  }

  private card(sl: Slot): string {
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (!sl.have) return '';
    const cls = sl.dim ? 'fk-slot dim' : 'fk-slot';
    const inner = `<div class="fk-icon">${emblemSvg(sl.icon)}</div>
      <div class="fk-text"><b>${esc(sl.name)}${sl.code ? ` <span class="fk-code">${esc(sl.code)}</span>` : ''}</b><small>${esc(sl.line)}</small></div>`;
    // Phase 17a: cards for something Kestrel wears are buttons (hover, tap or pad) that light it on the portrait.
    if (sl.part) return `<button type="button" class="${cls}" data-part="${sl.part}" data-id="${sl.part}" aria-pressed="false">${inner}</button>`;
    return `<div class="${cls}">${inner}</div>`;
  }

  private bagTab(s: SaveData): string {
    const lim = bagLimits(s);
    const kg = carriedKg(s);
    const over = kg - lim.max > 0.05;
    const state = over ? 'full over' : kg >= lim.max - 0.01 ? 'full' : kg > lim.rated + 0.01 ? 'heavy' : '';
    const rows = MATERIAL_ORDER.filter((k) => s.bag[k] > 0).map((k) => {
      const m = MATERIALS[k];
      const n = s.bag[k];
      const ask = this.discarding.pending?.kind === k ? this.discarding.pending : null;
      const what = ask?.all ? `all ${n} ${(n === 1 ? m.name : m.plural).toLowerCase()}` : `1 ${m.name.toLowerCase()}`;
      // The button that asked turns into Keep, so a double tap can't throw anything away.
      const button = (all: boolean, label: string) => ask && ask.all !== all
        ? `<button type="button" class="fk-yes" data-act="bag-yes">Discard for good</button>`
        : `<button type="button" data-act="bag-${all ? 'all' : 'one'}" data-id="${k}">${ask ? 'Keep' : label}</button>`;
      return `<li class="fk-cargo${ask ? ' asking' : ''}">
        <span class="bag-art" data-material="${k}" aria-hidden="true"></span>
        <div class="fk-text"><b>${m.name} <span>×${n}</span></b><small>${ask ? `Discard ${what}? It is gone for good. Frees ${showKg((ask.all ? n : 1) * m.kg)} kg.` : `${m.kg} kg each · ${showKg(n * m.kg)} kg`}</small></div>
        <div class="fk-drop">${button(false, 'Discard 1')}${button(true, `Discard all ${n}`)}</div>
      </li>`;
    });
    // Europa's cargo weighs on the same bag; it is unloaded there, not thrown out here.
    const eu = s.europa?.bag;
    const other = eu ? (Object.keys(EUROPA_KG) as (keyof typeof EUROPA_KG)[]).reduce((a, k) => a + (eu[k] ?? 0) * EUROPA_KG[k], 0) : 0;
    return `<section class="fk-bag">
      <div class="fk-load ${state}"><b>${showKg(kg)} / ${lim.max} kg</b><small>${over ? `Over capacity by ${showKg(kg - lim.max)} kg: discard or unload at a pod` : state === 'full' ? 'Full' : state === 'heavy' ? 'Heavy: you swim slower' : 'Comfortable'} · easy up to ${lim.rated} kg</small><i><em style="width:${Math.min(100, (kg / lim.max) * 100)}%"></em></i></div>
      <p class="fk-freed" role="status">${this.freed}</p>
      ${rows.length ? `<ul>${rows.join('')}</ul>` : '<p>No materials in your dive bag.</p>'}
      ${other ? `<p>Europa cargo: ${showKg(other)} kg (unload it at the hab).</p>` : ''}
      <p class="fk-note">Discarding is permanent. Base storage and equipment are not touched.</p>
    </section>`;
  }

  private kitTab(s: SaveData): string {
    const g = (id: GearId) => s.gear.includes(id);
    const gear = (id: GearId, icon: RewardIcon, line: string, part?: KitPart): Slot => ({ icon, name: GEAR[id].name, code: GEAR[id].code, line, have: g(id), part });
    const suit: Slot = g('psuit2')
      ? { icon: 'suit', name: 'Pressure suit', code: 'PS-2', line: `Safe to ${CRUSH.ps2} m`, have: true, part: 'suit' }
      : g('psuit')
        ? { icon: 'suit', name: 'Pressure suit', code: 'PS-1', line: `Safe to ${CRUSH.ps1} m`, have: true, part: 'suit' }
        : { icon: 'suit', name: 'Kestrel salvage suit', line: `Safe to ${CRUSH.kestrel} m`, have: true, part: 'suit' };
    const th = s.kit.thruster;
    const thruster: Slot = g('dash')
      ? { icon: 'thruster', name: 'Dash head', code: 'TH-3', line: 'Boost, and double-tap to dash', have: true, part: 'thruster' }
      : th >= 2
        ? { icon: 'thruster', name: 'Twin-nozzle head', code: 'TH-2', line: 'A faster, longer boost', have: true, part: 'thruster' }
        : { icon: 'thruster', name: 'Hip thruster', code: 'TH-1', line: 'Boost through the water', have: th >= 1, part: 'thruster' };
    const tanks = s.tanks.length;
    const diver: Slot[] = [
      suit,
      { icon: 'tank', name: 'Air supply', line: `${maxOxygen(s)} s of air · ${tanks}/${TOTAL_AIR_TANKS} upgrades (+${TANK_BONUS} s each)`, have: true, part: 'tanks' },
      g('light') ? gear('light', 'light', 'Wide beam for dark caves', 'light') : { icon: 'light', name: 'Shoulder lamp', line: 'A small lamp. Something brighter exists.', have: true, part: 'light' },
      thruster,
      { icon: 'jar', name: g('satchel') ? 'Jar and satchel' : 'Specimen jar', code: g('satchel') ? 'SJ-2' : undefined, line: g('satchel') ? 'Carry two creatures at once' : 'Carry one egg or young creature', have: s.kit.jar, part: 'jar' },
      gear('cutter', 'cutter', 'Kelp walls and welded hatches'),
      gear('tow', 'gear', 'Swing across interior gaps', 'harpoon'),
      gear('sonar', 'sonar', 'Find hollows, send lurkers home'),
      gear('boots', 'boots', 'Clamp on to walk the seabed, out of the current', 'boots'),
      gear('visor', 'suit', 'See finds through rock', 'visor'),
      gear('cowl', 'suit', 'Vent heat scalds far less', 'cowl'),
      gear('flare', 'light', 'Light dark water ahead', 'flare'),
      ...(g('dart') ? [gear('dart', 'gear', 'Stun a predator', 'dart')] : []),
      gear('rivet', 'rivet', 'Shoot and brace in infested wrecks', 'rivet'),
      gear('resonator', 'fragment', "Sings the Choir's song", 'resonator'),
    ];
    if (s.relayKits > 0) diver.push({ icon: 'tank', name: 'Air relay kits', code: 'AR-1', line: `${s.relayKits} ready to plant`, have: true });

    const sub = s.sub;
    const built = !!sub && sub.stage === 'built';
    const subSlots: Slot[] = [
      { icon: 'module', name: 'Submersible', code: 'KS-1', line: built ? `Hull ${Math.round(sub!.hull * 100)}% · safe to ${sub!.plating ? CRUSH.plated : CRUSH.sub} m` : sub ? `Stage ${ks1Done(s) + 1} of ${KS1_STAGES.length}, in the dock` : 'Built at a Moon pool dock', have: built },
      // Modules show only once KS-1 exists, so the list doesn't fill with blanks before the sub is built.
      ...(!built ? [] : moduleList(s)).map((m): Slot => {
        const d = MODULES[m];
        const fitted = built && sub!.modules.includes(m);
        const known = !d.blueprint || s.blueprints.includes(d.blueprint);
        return { icon: 'module', name: d.name, code: d.code, line: fitted ? 'Fitted' : 'Ready to fit at the dock', have: built && known, dim: !fitted };
      }),
    ];
    if (built && sub!.plating) subSlots.push({ icon: 'module', name: 'Deep shell', code: 'DP-S', line: `Safe to ${CRUSH.plated} m`, have: true });
    const drone: Slot[] = [
      { icon: 'drone', name: 'Build drone', code: 'KD-1', line: s.drone === 'active' ? 'Welds what you build' : 'Waiting for repair', have: s.drone === 'active' },
      { icon: 'drone', name: GEAR.welder.name, code: GEAR.welder.code, line: 'Welds about twice as fast', have: g('welder') },
      { icon: 'drone', name: 'Cargo cradle', line: 'Flies your dive bag home', have: !!s.kit.carrier },
    ];
    const count = (l: Slot[]) => `${l.filter((x) => x.have).length}/${l.length}`;
    return `<div class="fk-kit">
      <figure class="fk-portrait"><div class="fk-rig-box"></div><figcaption data-base="Kestrel · ${suit.code ?? 'salvage suit'} · ${maxOxygen(s)} s air">Kestrel · ${suit.code ?? 'salvage suit'} · ${maxOxygen(s)} s air</figcaption></figure>
      <div class="fk-lists">
        <h3>Diver <span>${count(diver)}</span></h3>
        <div class="fk-grid">${diver.map((x) => this.card(x)).join('')}</div>
        <h3>KS-1 <span>${count(subSlots)}</span></h3>
        <div class="fk-grid">${subSlots.map((x) => this.card(x)).join('')}</div>
        <h3>KD-1 <span>${count(drone)}</span></h3>
        <div class="fk-grid">${drone.map((x) => this.card(x)).join('')}</div>
        ${this.machines(s)}
      </div>
    </div>`;
  }

  /**
   * Phase 20: the collection book. A page per species: its 4 colours across, its 3 glow
   * patterns down. A kind you have raised shows its portrait (gold-framed once a radiant one
   * has hatched); one you haven't is a dark shape marked ???. A finished row gives a tank
   * decoration and a finished page a rare egg. Below: Linnea's open requests, and what the
   * book has earned so far.
   */
  /** The machines won over in the wrecks: who lives here, what each does, and a way to let one go. */
  private machines(s: SaveData): string {
    if (!s.gear.includes('rivet') && !helpersOf(s).length) return '';
    const list = helpersOf(s);
    const rows = list
      .map((h) => {
        const ask = this.goAsk === h.id;
        return `<li><b>${h.name}</b><small>${HELPERS[h.kind].name} · ${HELPERS[h.kind].short}</small><span class="fk-mach-acts">${ask ? `<button type="button" class="fk-yes" data-act="mach-yes" data-id="${h.id}">Let ${h.name} go</button>` : ''}<button type="button" data-act="mach-ask" data-id="${h.id}">${ask ? 'Keep' : 'Let go'}</button></span></li>`;
      })
      .join('');
    const how = list.length < HELPER_ROOM ? '<p class="fk-mach-how">Small machines in the wrecks can come home. Brace against a tick\'s lunge, or send a drone\'s bolt back with a perfect brace. While it is down, mend it instead of shooting.</p>' : '';
    return `<h3>Machines at home <span>${list.length}/${HELPER_ROOM}</span></h3><ul class="fk-mach">${rows}</ul>${how}`;
  }
  private goAsk: number | null = null;

  private bookTab(s: SaveData): string {
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const b = book(s);
    const known = (sp: SpeciesId) => s.scans.includes(SPECIES[sp].scan) || Object.keys(b).some((k) => k.startsWith(`${sp}:`));
    if (!known(this.page)) this.page = SPECIES_ORDER.find(known) ?? 'glowfin';
    const sp = this.page;
    const pages = SPECIES_ORDER.map((id) => {
      const pg = pageOf(s, id);
      const k = known(id);
      return `<button type="button" class="bk-tab${id === sp ? ' on' : ''}${pg.complete ? ' done' : ''}" data-act="bk-page" data-id="${id}" ${k ? '' : 'disabled'}>${k ? SPECIES[id].name : '???'}<small>${k ? `${pg.filled}/12${pg.complete ? ' ✓' : ''}` : 'not met'}</small></button>`;
    }).join('');
    const pg = pageOf(s, sp);
    const claimed = s.bookClaimed ?? [];
    const head = `<div class="bk-row bk-colhead"><span></span>${COLOURS[sp]
      .map((c, i) => `<span class="${i === RARE_COLOUR ? 'rare' : ''}">${c}${i === RARE_COLOUR ? ' <em>rare</em>' : ''}</span>`)
      .join('')}<span></span></div>`;
    const rows = PATTERNS[sp]
      .map((pat, p) => {
        const cells = COLOURS[sp]
          .map((_, c) => {
            const e = pg.cells[p][c];
            const on = this.cell?.colour === c && this.cell.pattern === p;
            const look = { colour: c, pattern: p, radiant: !!e?.radiant };
            return `<button type="button" class="bk-cell${e ? ' have' : ''}${e?.radiant ? ' radiant' : ''}${on ? ' on' : ''}" data-act="bk-cell" data-id="${c}:${p}" aria-label="${e ? esc(kindName(sp, c, p)) : 'Not raised yet'}">${
              e ? snapImg(sp, look, '', 'grown') : `${snapImg(sp, { colour: 0, pattern: 0 }, 'shadow', 'grown')}<b>???</b>`
            }${e && e.src === 'bred' ? `<i>gen ${e.gen}</i>` : ''}</button>`;
          })
          .join('');
        const rid = `row:${sp}:${p}`;
        const done = pg.rows[p];
        return `<div class="bk-row"><span class="bk-pat${p >= WILD_PATTERNS ? ' rare' : ''}">${pat}${p >= WILD_PATTERNS ? ' <em>bred only</em>' : ''}</span>${cells}<span class="bk-prize${done ? ' won' : ''}" title="${done ? 'Row complete' : 'Raise every colour in this row for a tank decoration'}">${done && claimed.includes(rid) ? '✓' : '◇'}</span></div>`;
      })
      .join('');
    // The chosen cell: what it is, where it came from, and the ones you keep.
    let detail = `<p class="bk-hint">Tap a kind to see where it came from. ${pg.complete ? 'Page complete!' : `Finish a row for a tank decoration, the page for a rare egg.`}</p>`;
    if (this.cell) {
      const { colour, pattern } = this.cell;
      const e = b[kindKey(sp, colour, pattern)];
      const mine = allKept(s).filter((c) => c.species === sp && c.stage !== 'egg' && (c.traits?.colour ?? -1) === colour && (c.traits?.pattern ?? -1) === pattern);
      const pic = e
        ? snapImg(sp, { colour, pattern, radiant: !!e.radiant }, '', 'grown')
        : snapImg(sp, { colour: 0, pattern: 0 }, 'shadow', 'grown');
      detail = e
        ? `<div class="bk-detail"><div class="bk-detail-pic${e.radiant ? ' radiant' : ''}">${pic}</div><div class="bk-detail-body"><b>${esc(kindName(sp, colour, pattern))}</b><span>${sourceText(e)}${e.radiant ? ' · a radiant one has hatched' : ''}</span><div class="bk-mine">${
            mine.length ? mine.map((c) => `<button type="button" data-act="bk-card" data-id="${c.id}">${esc(creatureName(c))}${c.traits?.radiant ? ' ✦' : ''} →</button>`).join('') : '<small>None kept right now.</small>'
          }</div></div></div>`
        : `<div class="bk-detail"><div class="bk-detail-pic">${pic}</div><div class="bk-detail-body"><b>??? · ${COLOURS[sp][colour].toLowerCase()}, ${PATTERNS[sp][pattern]}</b><span>${
            colour === RARE_COLOUR || pattern >= WILD_PATTERNS ? 'Never seen in the wild: only breeding brings it out. Content, well-kept parents make it more likely.' : 'Seen in the wild, or bred from parents that carry it.'
          }</span></div></div>`;
    }
    // Phase 22: the rare forms row (sizes, shapes, heirloom lines and, after contact, the Choir's touch).
    const contact = !!s.sanctum?.contact;
    const fp = formsPage(s, sp);
    const formLook = (f: FormId): Traits => ({ colour: 0, pattern: 0, size: f === 'tiny' ? 'tiny' : f === 'giant' ? 'giant' : undefined, shape: f === 'shape1' ? 1 : f === 'shape2' ? 2 : undefined, heirloom: f === 'heirloom' || undefined, choir: f === 'choir' || undefined });
    const formCells = fp.map(({ form, entry }) => {
      const hidden = form === 'choir' && !contact && !entry;
      const tier = formTier(form);
      return `<button type="button" class="bk-cell bk-form ${tier}${entry ? ' have' : ''}${this.form === form ? ' on' : ''}" data-act="bk-form" data-id="${form}" aria-label="${hidden ? 'Not known yet' : esc(formName(sp, form))}">${
        entry ? snapImg(sp, formLook(form), '', 'grown') : `${snapImg(sp, formLook(form === 'choir' ? 'tiny' : form), 'shadow', 'grown')}<b>???</b>`
      }<small>${hidden ? '???' : esc(formName(sp, form))}</small></button>`;
    }).join('');
    const formsDone = FORM_ROW.every((f) => fp.find((x) => x.form === f)?.entry);
    const forms = `<h3 class="bk-forms-head">Rare forms <span>${fp.filter((x) => x.entry).length}/${contact ? 6 : 5}${formsDone ? ' · every size and shape ✓' : ' · every size and shape gives a decoration'}</span></h3><div class="bk-forms">${formCells}</div>`;
    if (this.form) {
      const f = this.form;
      const e = fp.find((x) => x.form === f)?.entry;
      const mine = allKept(s).filter((c) => c.species === sp && c.stage !== 'egg' && formsOf(traitsOf(c)).includes(f));
      const how: Record<FormId, string> = {
        tiny: 'About 1 in 16 hatchings, and now and then in the wild. Tiny parents often have tiny young.',
        giant: 'About 1 in 16 hatchings, and now and then in the wild. Giants often have giant young.',
        shape1: 'About 1 in 8 hatchings, and now and then in the wild. It runs in families.',
        shape2: 'About 1 in 25 hatchings, and never in the wild: only breeding brings it out.',
        heirloom: 'About 1 in 100 hatchings, and only from the 4th generation of breeding. Once a line has one, it is passed down often.',
        choir: contact ? 'About 1 in 150 hatchings now the Choir knows you. Its light runs in families.' : 'Something only the deep can give. Keep going.',
      };
      const fpic = e
        ? snapImg(sp, formLook(f), '', 'grown')
        : snapImg(sp, formLook(f === 'choir' ? 'tiny' : f), 'shadow', 'grown');
      detail = `<div class="bk-detail"><div class="bk-detail-pic">${fpic}</div><div class="bk-detail-body"><b>${f === 'choir' && !contact && !e ? '???' : esc(formName(sp, f))} <em class="rtag ${formTier(f) === 'uncommon' ? 'unc' : formTier(f) === 'rare' ? 'rare' : f}">${formTier(f)}</em></b><span>${e ? `${sourceText(e)}. ` : ''}${how[f]} Great care makes it up to twice as likely.</span>${
        e ? `<div class="bk-mine">${mine.length ? mine.map((c) => `<button type="button" data-act="bk-card" data-id="${c.id}">${esc(creatureName(c))} →</button>`).join('') : '<small>None kept right now.</small>'}</div>` : ''
      }</div></div>`;
    }
    const reqs = s.requests?.active ?? [];
    const requests = reqs.length
      ? `<h3>Linnea would love to see <span>${s.requests?.done ?? 0} shown so far</span></h3><ul class="bk-reqs">${reqs
          .map((q) => `<li><b>${esc(requestText(q).replace(/^./, (m) => m.toUpperCase()))}</b><small>Bring one to her in the jar · she'll give ${esc(rewardText(q.reward))}</small></li>`)
          .join('')}</ul>`
      : '';
    // Her order in one line, so it can be checked anywhere.
    const taken = takenOrder(s);
    const order = taken
      ? `<p class="bk-order">Linnea’s order: ${orderWants(s, taken)
          .map((w) => `${w.have}/${w.need} ${MATERIALS[w.mat].name.toLowerCase()}`)
          .join(' · ')}${orderReady(s) ? ' · ready to hand over at Linnea’s buoy' : ''}</p>`
      : '';
    const decor = DECOR_ORDER.filter((d) => (s.decor?.[d] ?? 0) > 0).map((d) => `${DECOR[d].name}${(s.decor?.[d] ?? 0) > 1 ? ` ×${s.decor![d]}` : ''}`);
    const gifts = s.gifts?.length ?? 0;
    const earned = decor.length || gifts ? `<p class="bk-earned">${decor.length ? `To place at a Habitat console: ${esc(decor.join(', '))}. ` : ''}${gifts ? `${gifts} rare egg${gifts > 1 ? 's' : ''} waiting for a tank (they go in once one is built).` : ''}</p>` : '';
    return `<div class="fk-book">
      <nav class="bk-pages">${pages}</nav>
      <section class="bk-page">
        <header><b>${SPECIES[sp].name}</b><span>${pg.filled}/12 kinds${pg.radiant ? ` · ${pg.radiant} radiant` : ''}</span></header>
        ${detail}
        <div class="bk-grid">${head}${rows}</div>
        ${forms}
        ${order}
        ${requests}
        ${earned}
      </section>
    </div>`;
  }

  /** Goals (Nov 30, 2026): the story's beats, then the long game once the credits have rolled. */
  private goalsTab(s: SaveData): string {
    const got = new Set(s.achieved ?? []);
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const row = (a: (typeof ACHIEVEMENTS)[number]) =>
      `<div class="fk-goal${got.has(a.id) ? ' done' : ''}"><span class="fk-goal-mark" aria-hidden="true">${got.has(a.id) ? '✓' : ''}</span><div><b>${esc(a.name)}</b><small>${esc(a.line)}</small></div></div>`;
    const story = ACHIEVEMENTS.filter((a) => !a.after);
    const after = ACHIEVEMENTS.filter((a) => a.after);
    const n = (list: typeof ACHIEVEMENTS) => list.filter((a) => got.has(a.id)).length;
    return `<section class="fk-goals">
      <h3>The story <span>${n(story)} of ${story.length}</span></h3>
      <div class="fk-goal-list">${story.map(row).join('')}</div>
      ${afterSong(s)
        ? `<h3>After the song <span>${n(after)} of ${after.length}</span></h3><p class="fk-goal-note">The ending is reached, but the sea is still full of things to raise and find.</p><div class="fk-goal-list">${after.map(row).join('')}</div>`
        : ''}
    </section>`;
  }

  private collectionTab(s: SaveData): string {
    const rows = SPECIES_ORDER.map((id) => {
      const sp = SPECIES[id];
      const known = s.scans.includes(sp.scan);
      const kept = s.creatures.filter((c) => c.species === id);
      const nursery = s.nursery.filter((c) => c.species === id).length;
      const grown = kept.filter((c) => c.stage === 'grown').length;
      const bred = kept.some((c) => (c.traits?.gen ?? 1) >= 2) || s.nursery.some((c) => c.species === id && (c.traits?.gen ?? 1) >= 2);
      const patterns = new Set(kept.filter((c) => c.stage === 'grown').map((c) => c.traits?.pattern ?? 0)).size;
      // One of Kestrel's own if there is one, else the common look.
      const own = known ? (kept.find((c) => c.stage === 'grown') ?? kept[0]) : undefined;
      return `<div class="fk-slot${known ? '' : ' unknown'}">
        <div class="fk-pic">${snapImg(id, own ? traitsOf(own) : { colour: 0, pattern: 0 })}</div>
        <div class="fk-text"><b>${known ? sp.name : '???'}</b><small>${
          known ? `${kept.length + nursery} kept · ${grown} grown${patterns ? ` · ${patterns} pattern${patterns === 1 ? '' : 's'}` : ''}${bred ? ' · bred' : ''}` : 'Not scanned yet'
        }</small></div>
      </div>`;
    }).join('');
    const europa = this.europaCreatures(s);
    const scans = SCAN_ENTRIES.filter((e) => s.scans.includes(e.id)).length;
    const lodes = LODES.filter((l) => (s.lodeNotes ?? []).includes(l.id)).length;
    const found = s.signals.found.length;
    const decoded = s.signals.decoded.length;
    const vocab = vocabulary(s);
    const next = FRAGMENTS.find((f) => !s.signals.decoded.includes(f.id));
    const stat = (icon: RewardIcon, name: string, have: number, total: number, line: string, choir = false) => `<div class="fk-stat${choir ? ' choir' : ''}">
      <div class="fk-icon">${emblemSvg(icon)}</div>
      <div class="fk-text"><b>${name}</b><small>${line}</small></div>
      <div class="fk-meter"><i style="width:${total ? Math.round((have / total) * 100) : 0}%"></i><span>${have}/${total}</span></div>
    </div>`;
    return `<div class="fk-collection">
      <h3>Creatures</h3>
      <div class="fk-grid">${rows}</div>${europa}${this.seaSection(s)}
      <h3>Finds</h3>
      <div class="fk-stats">
        ${stat('tank', 'Air tank upgrades', s.tanks.length, TOTAL_AIR_TANKS, `${BASE_OXYGEN} s base, +${TANK_BONUS} s each`)}
        ${stat('whorl', 'Echo whorls', s.whorls.length, WHORLS_TOTAL, 'Boost tanks, farms, feeders or presses', true)}
        ${stat('data', 'Scanner log', scans, SCAN_ENTRIES.length, 'Creatures, plants, wrecks and places')}
        ${stat('gear', 'Drill lodes', lodes, LODES.length, 'First drills of each mineral lode')}
      </div>
      <h3>The Choir's song</h3>
      <div class="fk-stats">
        ${stat('fragment', 'Pattern spools', found, FRAGMENTS.length, 'Found in the deep', true)}
        ${stat('fragment', 'Fragments decoded', decoded, FRAGMENTS.length, next ? `Next needs ${fragmentNeed(next)} · tanks show ${vocab}` : 'Every fragment is read', true)}
      </div>
    </div>`;
  }

  /** P33: each stretch of sea, how far it has come back, and who lives there. */
  private seaSection(s: SaveData): string {
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const rows = STRETCHES.filter((st) => beenTo(s, st.x0 + 200, st.x1)).map((st) => {
      const step = stepOf(s, st.id);
      const n = friendsAt(s, st.id);
      const next = st.at.find((need) => need > n);
      const kinds = st.who.filter((id) => s.scans.includes(SPECIES[id].scan)).map((id) => `${SPECIES[id].name.toLowerCase()}${id === 'shrimp' ? '' : 's'}`);
      const names = (s.sea?.friends ?? []).filter((f) => f.at === st.id).map((f) => f.name);
      const from = st.who.length ? (kinds.length ? `Home of ${kinds.join(', ')}` : 'Nobody you know lives here yet') : 'Creatures swim on here once their own stretch is whole';
      const how = next === undefined ? 'Whole again. Materials grow back twice as fast.' : n ? `${from}. ${next - n} more and it changes again.` : `${from}.${st.who.length ? ' Send one home and it starts to change.' : ''}`;
      return `<li><b>${esc(cap(st.name))}</b><small>${how}${names.length ? `<br>Living here: ${esc(names.join(', '))}` : ''}</small><span class="fk-sea" role="img" aria-label="${step} of ${STEPS} steps">${[1, 2, 3].map((k) => `<i class="${k <= step ? 'on' : ''}"></i>`).join('')}</span></li>`;
    });
    if (!rows.length) return '';
    return `<h3>The sea <span>${seaSteps(s)} of ${SEA_STEPS}</span></h3><p class="fk-mach-how">Grown creatures you release swim home, and the grey water comes back to life around them.</p><ul class="fk-mach fk-seas">${rows.join('')}</ul>`;
  }

  /** Europa's creatures (Colin, Dec 4, 2026), once Kestrel has been there: what's scanned, kept and grown. */
  private europaCreatures(s: SaveData): string {
    const e = s.europa;
    if (!e?.visited) return '';
    const cold = e.coldTank?.creatures ?? [];
    const warm = e.warmTank?.creatures ?? [];
    const slots = (Object.keys(EUROPA_CREATURES) as EuropaSpecies[]).map((sp) => {
      const known = e.scans.includes(sp);
      let line = 'Not scanned yet';
      if (known && sp === 'floeray') {
        const ray = e.ray;
        const calf = ray?.calf;
        line = [ray && ray.trust >= RAY_TRUST ? 'Befriended' : 'Wild', calf ? (calf.stage === 'egg' ? 'an egg case in the pen' : calf.stage === 'calf' ? 'a calf in the pen' : 'a grown pack ray') : ''].filter(Boolean).join(' · ');
      } else if (known && isWarm(sp)) {
        const kept = warm.filter((c) => c.species === sp);
        line = `${kept.length} in the warm tank · ${kept.filter((c) => c.grown).length} grown`;
      } else if (known) {
        const kept = cold.filter((c) => c.species === sp);
        const looks = [...new Set(kept.map((c) => c.trait).filter((x): x is TankTrait => !!x))].map((k) => TANK_TRAITS[k].name.toLowerCase());
        line = `${kept.length} in the cold tank · ${kept.filter((c) => c.grown).length} grown${looks.length ? ` · ${looks.join(', ')}` : ''}`;
      }
      return `<div class="fk-slot${known ? '' : ' unknown'}">
        <div class="fk-pic"><img src="${europaArtUrl(sp === 'floeray' ? 'floe_ray' : sp) ?? ''}" alt="" draggable="false"></div>
        <div class="fk-text"><b>${known ? EUROPA_CREATURES[sp].name : '???'}</b><small>${line}</small></div>
      </div>`;
    });
    const scanned = (Object.keys(EUROPA_CREATURES) as EuropaSpecies[]).filter((sp) => e.scans.includes(sp)).length;
    return `<h3>Europa <span>${scanned} of ${slots.length} scanned</span></h3>
      <div class="fk-grid">${slots.join('')}</div>`;
  }
}
