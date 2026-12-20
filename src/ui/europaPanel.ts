import { EUROPA_MAT, EUROPA_MATS, EUROPA_MODULES, europaOf, fuelCost, canAfford, linneaEuropa, RAY_GEAR, RAY_GEAR_ORDER, RAY_TRUST, CORE_COST, EARTH_ORE_PER_VENT, SUPPLY_LEVELS, POD_FLIGHT, podCapacity, canStand, orderKg, oreAtHand, EUROPA_CREATURES, TANK_SPECIES, tankSize, TANK_MAKES, TRAY_MAX, isGrown, growthOf, tankFed, tankChill, FEED_COST, CHILL_COST, calfFed, CALF_FEED_COST, RAY_PACK, currentRequest, EUROPA_REQUESTS, EUROPA_PART, EUROPA_PARTS, ROOM_MAKES, HOP_COST, COIL_KG, HOME_RECIPES, goodAtHab, goodKg, goodName, homeKg, type HomeGood, type HomeGoods, PRODUCT, PRODUCTS, WARM_FEED_COST, warmSize, warmLevel, type ProductId, BASE_KINDS, BASE_ORDER, BASE_COLS, BASE_ROWS, baseKindLearned, canPlace, cellOwner, roomFor, roomKindFor, type BaseKind, type EuropaPart, type EuropaMat, type EuropaModuleId, type RayGearId } from '../game/europa';
import { europaArtUrl } from '../art/europaArt';
import { EUROPA_VIEW_TITLES, europaViewContent, whereToBuild, type EuropaSection, type EuropaView } from '../game/europaRooms';
import { GEAR } from '../game/gear';
import { MATERIALS, MATERIAL_ORDER, type MaterialId, type SaveData } from '../game/state';

/**
 * Beyond Earth (Nov 27, 2026): the Petrel hab's console on Europa. Europa's stores, the
 * pieces learned from the Choir kin's glyphs (KD-1 welds them onto the hab), the fuel for the
 * trip home, and Linnea in her jar by the porthole. Each room of the base opens its own view of
 * it (which sections: src/game/europaRooms.ts).
 */
export interface EuropaPanelDeps {
  save(): SaveData;
  build(id: EuropaModuleId): void;
  growGear(id: RayGearId): void;
  makeCore(): void;
  flyHome(): void;
  upgradeSupply(): void;
  takeTray(): void;
  feedTank(): void;
  chillTank(): void;
  feedCalf(): void;
  makePart(part: EuropaPart, n: number): void;
  claimRequest(): void;
  openTank(): void;
  /** Biome 5: hop the Petrel to the landing beacon in the plume fields. */
  hop(): void;
  /** The animals' loop (Nov 29, 2026): the warm tank, and krill oil for the calf. */
  feedWarm(): void;
  takeWarm(): void;
  oilCalf(): void;
  /** Let a creature go from the cold or warm tank (the youngest of that species). */
  letGo(tank: 'cold' | 'warm', species: string): void;
  /** Place a base piece for KD-1 to weld; true if it went down. */
  placeBase(kind: BaseKind, gx: number, gy: number): boolean;
  sendPod(items: Partial<Record<MaterialId, number>>, coils: number): void;
  /** Phase 6: send the pod home to Earth with Europa's goods. */
  sendHome(goods: HomeGoods): void;
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const costText = (save: SaveData, cost: Partial<Record<EuropaMat, number>>) =>
  (Object.entries(cost) as [EuropaMat, number][])
    .map(([k, n]) => `<span class="pw-mat${(save.europa?.stores[k] ?? 0) < n ? ' short' : ''}">${n} ${esc((n > 1 ? EUROPA_MAT[k].plural : EUROPA_MAT[k].name).toLowerCase())}</span>`)
    .join('');

/** A product's painted icon (Nov 29, 2026), when there is one. */
const productIcon = (k: ProductId) => {
  const url = europaArtUrl(k);
  return url ? `<img class="pw-icon" src="${url}" alt="">` : '';
};
/** Animal products a thing needs, short ones marked. */
const productText = (save: SaveData, need: Partial<Record<ProductId, number>>) =>
  (Object.entries(need) as [ProductId, number][])
    .map(([k, n]) => `<span class="pw-mat prod${(save.europa?.products?.[k] ?? 0) < n ? ' short' : ''}">${productIcon(k)}${n} ${esc((n > 1 ? PRODUCT[k].plural : PRODUCT[k].name).toLowerCase())}</span>`)
    .join('');

const partsText = (save: SaveData, parts: Partial<Record<EuropaPart, number>> | undefined) =>
  (Object.entries(parts ?? {}) as [EuropaPart, number][])
    .map(([k, n]) => `<span class="pw-mat${(save.europa?.parts?.[k] ?? 0) < n ? ' short' : ''}">${n} ${esc((n > 1 ? EUROPA_PART[k].plural : EUROPA_PART[k].name).toLowerCase())}</span>`)
    .join('');
const hasAllParts = (save: SaveData, parts: Partial<Record<EuropaPart, number>> | undefined) =>
  (Object.entries(parts ?? {}) as [EuropaPart, number][]).every(([k, n]) => (save.europa?.parts?.[k] ?? 0) >= n);

export class EuropaPanel {
  open = false;
  private readonly el: HTMLDivElement;
  private timer = 0;
  private lastHtml = '';
  private view: EuropaView = 'hab';
  /** What the next pod should bring (chosen here, sent with "Send the pod"). */
  private draft: Partial<Record<MaterialId, number>> = {};
  /** Phase 6 (Nov 29, 2026): copper coils in the next order, which way the pod is being loaded, and the load for home. */
  private draftCoils = 0;
  /** Send the next order as a standing order (biggest pod only). */
  private repeat = false;
  private homeward = false;
  private homeDraft: HomeGoods = {};
  /** The base piece chosen in the planner, waiting for a cell. */
  private picked: BaseKind | null = null;
  /** A "let one go" waiting for its second click ("cold:moth"), so a creature is never let go by one slip. */
  private letGoAsk: string | null = null;

  constructor(private readonly deps: EuropaPanelDeps) {
    this.el = document.createElement('div');
    this.el.id = 'europa-panel';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Petrel hab');
    this.el.hidden = true;
    document.body.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-eu="close"]')) return this.close();
      const b = t.closest<HTMLElement>('[data-eu]');
      if (!b) return;
      const ask = this.letGoAsk;
      this.letGoAsk = null;
      if (b.dataset.eu === 'letgo') {
        const key = `${b.dataset.tank}:${b.dataset.id}`;
        if (ask === key) this.deps.letGo(b.dataset.tank as 'cold' | 'warm', b.dataset.id!);
        else this.letGoAsk = key;
      }
      if (b.dataset.eu === 'build') this.deps.build(b.dataset.id as EuropaModuleId);
      if (b.dataset.eu === 'grow') this.deps.growGear(b.dataset.id as RayGearId);
      if (b.dataset.eu === 'core') this.deps.makeCore();
      if (b.dataset.eu === 'home') this.deps.flyHome();
      if (b.dataset.eu === 'upgrade') this.deps.upgradeSupply();
      if (b.dataset.eu === 'tray') this.deps.takeTray();
      if (b.dataset.eu === 'feed') this.deps.feedTank();
      if (b.dataset.eu === 'calf') this.deps.feedCalf();
      if (b.dataset.eu === 'make') this.deps.makePart(b.dataset.id as EuropaPart, Number(b.dataset.n) || 1);
      if (b.dataset.eu === 'wish') this.deps.claimRequest();
      if (b.dataset.eu === 'chill') this.deps.chillTank();
      if (b.dataset.eu === 'tank') return this.deps.openTank();
      if (b.dataset.eu === 'hop') return this.deps.hop();
      if (b.dataset.eu === 'warmfeed') this.deps.feedWarm();
      if (b.dataset.eu === 'warmtray') this.deps.takeWarm();
      if (b.dataset.eu === 'oil') this.deps.oilCalf();
      if (b.dataset.eu === 'pick') this.picked = this.picked === b.dataset.id ? null : (b.dataset.id as BaseKind);
      if (b.dataset.eu === 'cell' && this.picked) {
        if (this.deps.placeBase(this.picked, Number(b.dataset.x), Number(b.dataset.y))) this.picked = null;
      }
      if (b.dataset.eu === 'more' || b.dataset.eu === 'less') this.adjust(b.dataset.id as MaterialId, b.dataset.eu === 'more' ? 1 : -1);
      if (b.dataset.eu === 'repeat') this.repeat = !this.repeat;
      if (b.dataset.eu === 'stoprepeat') {
        const sp = this.deps.save().europa?.supply;
        if (sp) delete sp.standing;
      }
      if (b.dataset.eu === 'send') {
        const order = { ...this.draft };
        this.deps.sendPod(this.draft, this.draftCoils);
        const sp = this.deps.save().europa?.supply;
        // Late-game automation: a standing order, sent again each time the pod lands.
        if (sp?.pod && this.repeat && canStand(this.deps.save()) && Object.keys(order).length) sp.standing = order;
        if (this.deps.save().europa?.supply?.pod) {
          this.draft = {};
          this.draftCoils = 0;
        }
      }
      if (b.dataset.eu === 'way') this.homeward = b.dataset.id === 'home';
      if (b.dataset.eu === 'coilmore' || b.dataset.eu === 'coilless') this.adjustCoils(b.dataset.eu === 'coilmore' ? 1 : -1);
      if (b.dataset.eu === 'homemore' || b.dataset.eu === 'homeless') this.adjustHome(b.dataset.id as HomeGood, b.dataset.eu === 'homemore' ? 1 : -1);
      if (b.dataset.eu === 'sendhome') {
        this.deps.sendHome(this.homeDraft);
        if (this.deps.save().europa?.supply?.pod) this.homeDraft = {};
      }
      this.render();
    });
    window.addEventListener('keydown', (e) => {
      if (this.open && e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
  }

  /** Open the hab console, or one room's controls. */
  show(view: EuropaView = 'hab'): void {
    window.clearInterval(this.timer);
    this.view = view;
    this.picked = null;
    this.letGoAsk = null;
    this.el.setAttribute('aria-label', EUROPA_VIEW_TITLES[view].name);
    this.open = true;
    this.el.hidden = false;
    this.el.innerHTML = '<div class="pw-card"></div>';
    this.lastHtml = '';
    this.render();
    this.timer = window.setInterval(() => this.render(), 1000);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.letGoAsk = null;
    this.el.hidden = true;
    window.clearInterval(this.timer);
  }

  /** Add or take one of a material from the next pod's load, within the pod's kg and Earth's storage. */
  private adjust(k: MaterialId, d: number): void {
    const save = this.deps.save();
    const n = Math.max(0, (this.draft[k] ?? 0) + d);
    const next = { ...this.draft, [k]: n };
    if (d > 0 && (orderKg(next) + this.draftCoils * COIL_KG > podCapacity(save) + 1e-6 || n > (save.stored[k] ?? 0))) return;
    this.draft = next;
  }
  private adjustCoils(d: number): void {
    const save = this.deps.save();
    const n = Math.max(0, this.draftCoils + d);
    if (d > 0 && (n > (save.europa?.home?.coils ?? 0) || orderKg(this.draft) + n * COIL_KG > podCapacity(save) + 1e-6)) return;
    this.draftCoils = n;
  }
  private adjustHome(k: HomeGood, d: number): void {
    const save = this.deps.save();
    const n = Math.max(0, (this.homeDraft[k] ?? 0) + d);
    const next = { ...this.homeDraft, [k]: n };
    if (d > 0 && (homeKg(next) > podCapacity(save) + 1e-6 || n > goodAtHab(save, k))) return;
    this.homeDraft = next;
  }

  /** The base planner (Colin, Nov 28, 2026): choose a piece, then a place on the grid beside the hab. */
  private baseRow(save: SaveData): string {
    const e = save.europa;
    if (!e) return '';
    const kinds = BASE_ORDER.filter((k) => baseKindLearned(save, k));
    // Only once a room is learned (corridors alone have nothing to join up).
    if (kinds.length < 2 && !(e.base?.pieces.length)) return '';
    const pick = this.picked && kinds.includes(this.picked) ? this.picked : null;
    const pieces = e.base?.pieces ?? [];
    const welding = pieces.find((p) => p.progress !== undefined);
    const pickers = kinds
      .map((k) => {
        const d = BASE_KINDS[k];
        const ok = canAfford(save, d.cost);
        return `<button type="button" class="eu-pick${pick === k ? ' on' : ''}" data-eu="pick" data-id="${k}" ${ok ? '' : 'disabled'} aria-pressed="${pick === k}">
          <strong>${esc(d.name)}</strong> <small>${d.w}×${d.h}</small><span>${costText(save, d.cost)}</span></button>`;
      })
      .join('');
    let cells = '';
    for (let gy = 0; gy < BASE_ROWS; gy++)
      for (let gx = 0; gx < BASE_COLS; gx++) {
        const o = cellOwner(save, gx, gy);
        const style = `grid-column:${gx + 1};grid-row:${gy + 1}`;
        if (o === 'hab') cells += `<span class="eu-cell hab" style="${style}"></span>`;
        else if (o) cells += `<span class="eu-cell k-${o.kind}${o.progress !== undefined ? ' weld' : ''}" style="${style}" title="${esc(BASE_KINDS[o.kind].name)}"></span>`;
        else {
          const can = pick && !canPlace(save, pick, gx, gy);
          cells += can
            ? `<button type="button" class="eu-cell ok" data-eu="cell" data-x="${gx}" data-y="${gy}" style="${style}" aria-label="Place here, column ${gx + 1} row ${gy + 1}"></button>`
            : `<span class="eu-cell" style="${style}"></span>`;
        }
      }
    // Which rooms the learned fittings are waiting for.
    const waiting = BASE_ORDER.filter((k) => k !== 'corridor' && e.learned.some((f) => roomKindFor(f) === k && !e.built.includes(f)) && !pieces.some((p) => p.kind === k));
    const hint = pick
      ? `Tap a lit square for the ${esc(BASE_KINDS[pick].name.toLowerCase())}’s top-left corner. It must join the hab or another piece.`
      : waiting.length
        ? `Waiting for a room: build a ${waiting.map((k) => esc(BASE_KINDS[k].name.toLowerCase())).join(', a ')} to fit what the core has drawn.`
        : 'Choose a piece, then where it goes. Rooms hold the hab’s fittings; corridors join them.';
    return `<li class="pw-stage now"><div class="pw-stage-head"><strong>The base</strong><span class="pw-parts">${welding ? `KD-1 welding the ${esc(BASE_KINDS[welding.kind].name.toLowerCase())} · ${Math.floor((welding.progress ?? 0) * 100)}%` : `${pieces.length} piece${pieces.length === 1 ? '' : 's'}`}</span></div>
      <p class="pw-why">${hint}</p>
      <div class="eu-picks">${pickers}</div>
      <div class="eu-grid" style="grid-template-columns:repeat(${BASE_COLS},1fr)">${cells}</div>
      <p class="eu-legend"><span class="eu-cell hab"></span>Hab <span class="eu-cell k-corridor"></span>Corridor <span class="eu-cell k-workshop"></span>Workshop <span class="eu-cell k-greenhouse"></span>Greenhouse <span class="eu-cell k-tankroom"></span>Tank room <span class="eu-cell k-moonpool"></span>Moon pool</p></li>`;
  }

  /** "Let one go" (Dec 4, 2026): frees a place in a full tank. It takes two clicks, and lets the youngest go. */
  private letGoBtn(tank: 'cold' | 'warm', sp: string, hasYoung: boolean): string {
    const sure = this.letGoAsk === `${tank}:${sp}`;
    const which = hasYoung ? 'the youngest' : 'a grown one';
    return `<button type="button" class="eu-btn eu-letgo${sure ? ' sure' : ''}" data-eu="letgo" data-tank="${tank}" data-id="${sp}">${sure ? `Sure? Let ${which} go` : 'Let one go'}</button>`;
  }

  /** The cold tank: who is in it, how they're growing, and the tray of what they've made. */
  private tankRow(save: SaveData): string {
    const e = save.europa;
    if (!e?.built.includes('tank')) return '';
    const t = e.coldTank;
    const all = t?.creatures ?? [];
    const lines = TANK_SPECIES.map((sp) => {
      const cs = all.filter((c) => c.species === sp);
      if (!cs.length) return '';
      const grown = cs.filter((c) => isGrown(save, c)).length;
      const young = cs.filter((c) => !isGrown(save, c));
      const growing = young.map((c) => `${Math.min(99, Math.floor(growthOf(save, c) * 100))}%`).join(', ');
      return `<p class="pw-why"><strong>${esc(EUROPA_CREATURES[sp].name)}</strong>: ${grown} grown${young.length ? `, ${young.length} young (growing ${growing})` : ''}. Grown, they make ${esc(EUROPA_MAT[TANK_MAKES[sp]].plural.toLowerCase())}${grown >= 2 ? '; two grown breed young.' : grown === 1 ? '; another grown one would let them breed.' : '.'} ${this.letGoBtn('cold', sp, young.length > 0)}</p>`;
    }).join('');
    const tray = t ? EUROPA_MATS.filter((k) => t.tray[k] > 0) : [];
    const trayText =
      tray.map((k) => `<span class="pw-mat">${t!.tray[k]} ${esc((t!.tray[k] > 1 ? EUROPA_MAT[k].plural : EUROPA_MAT[k].name).toLowerCase())}</span>`).join('') +
      PRODUCTS.filter((k) => (t?.trayP?.[k] ?? 0) > 0)
        .map((k) => `<span class="pw-mat prod">${productIcon(k)}${t!.trayP![k]} ${esc((t!.trayP![k]! > 1 ? PRODUCT[k].plural : PRODUCT[k].name).toLowerCase())}</span>`)
        .join('');
    const fed = Math.round(tankFed(save) * 100);
    const cold = Math.round(tankChill(save) * 100);
    const care = all.length
      ? `<p class="pw-why">Fed ${fed}% · cold ${cold}%. Content creatures (fed, cold, and with one of their kind: two of the three) grow fast, make materials and breed.</p>
        <div class="pw-recipe">${costText(save, FEED_COST)}<button type="button" class="eu-btn" data-eu="feed" ${canAfford(save, FEED_COST) ? '' : 'disabled'}>Feed</button>${costText(save, CHILL_COST)}<button type="button" class="eu-btn" data-eu="chill" ${canAfford(save, CHILL_COST) ? '' : 'disabled'}>Chill</button></div>${save.europa?.built.includes('bigtank') ? '<p class="pw-why">The extension’s feeder and chiller tend the tank from the hab’s stores whenever it runs low.</p>' : ''}`
      : '';
    return `<li class="pw-stage now">
      <div class="pw-stage-head"><strong>Cold tank <span class="pw-code">CT-1</span></strong><span class="pw-parts">${all.length} of ${tankSize(save)}</span></div>${care}
      ${lines || '<p class="pw-why">Empty. Catch young moths, glasshorns, krill and bellwings in your specimen jar (they keep near the grown ones) and bring them to the hab. Grown and content, each also makes its own product: frost scales, horn lenses, krill oil (bellwings make song shards).</p>'}
      ${e.jar ? `<p class="pw-why">A young ${esc(EUROPA_CREATURES[e.jar].name.toLowerCase())} is in your jar: it goes into the tank as you come in.</p>` : ''}
      <div class="pw-recipe">${trayText || `<span class="pw-mat">The tray is empty (it holds ${TRAY_MAX} of each)</span>`}<button type="button" class="eu-btn" data-eu="tray" ${trayText ? '' : 'disabled'}>Take the tray</button></div>
      <div class="pw-recipe"><button type="button" class="eu-btn" data-eu="tank">Look into the tank</button></div>
    </li>`;
  }

  /** The warm tank (Nov 29, 2026): vent snails and hearth eels, their warmth, and the tray. */
  private warmRow(save: SaveData): string {
    const e = save.europa;
    if (!e?.built.includes('warmtank')) return '';
    const w = e.warmTank;
    const all = w?.creatures ?? [];
    const lines = (['snail', 'eel'] as const)
      .map((sp) => {
        const cs = all.filter((c) => c.species === sp);
        if (!cs.length) return '';
        const grown = cs.filter((c) => c.grown).length;
        const young = cs.filter((c) => !c.grown).map((c) => `${Math.floor(c.growth * 100)}%`);
        return `<p class="pw-why"><strong>${esc(EUROPA_CREATURES[sp].name)}</strong>: ${grown} grown${young.length ? `, ${young.length} young (growing ${young.join(', ')})` : ''}. Grown, they make ${sp === 'snail' ? 'vent pearls' : 'kindling cores'}. ${this.letGoBtn('warm', sp, young.length > 0)}</p>`;
      })
      .join('');
    const warm = Math.round(warmLevel(save) * 100);
    const tray = w ? [w.tray.pearl ? `<span class="pw-mat prod">${productIcon('pearl')}${w.tray.pearl} vent pearl${w.tray.pearl > 1 ? 's' : ''}</span>` : '', w.tray.core ? `<span class="pw-mat">${w.tray.core} kindling core${w.tray.core > 1 ? 's' : ''}</span>` : ''].join('') : '';
    return `<li class="pw-stage now"><div class="pw-stage-head"><strong>Warm tank <span class="pw-code">WT-1</span></strong><span class="pw-parts">${all.length} of ${warmSize(save)}</span></div>
      <p class="pw-why">Warm ${warm}%${warm <= 25 ? ': too cold, they grow slowly and make nothing' : ''}. It burns a brine salt to keep warm.</p>
      ${lines || '<p class="pw-why">Empty. Catch young vent snails by the plume fields’ chimneys, and young hearth eels by the kin’s hearth, in your specimen jar.</p>'}
      <div class="pw-recipe">${costText(save, WARM_FEED_COST)}<button type="button" class="eu-btn" data-eu="warmfeed" ${canAfford(save, WARM_FEED_COST) ? '' : 'disabled'}>Warm it</button>
      ${tray || `<span class="pw-mat">The tray is empty (it holds ${TRAY_MAX} of each)</span>`}<button type="button" class="eu-btn" data-eu="warmtray" ${tray ? '' : 'disabled'}>Take the tray</button></div></li>`;
  }

  /** Phase 3: the workshops, their parts, and what they are making. */
  private workshopRow(save: SaveData): string {
    const e = save.europa;
    const makers = EUROPA_PARTS.filter((p) => e?.built.includes(EUROPA_PART[p].maker));
    if (!e || !makers.length) return '';
    const rows = makers
      .map((p) => {
        const d = EUROPA_PART[p];
        const q = e.queue?.[p];
        const have = e.parts?.[p] ?? 0;
        const status = q && q.n > 0 ? `making ${q.n} · ${Math.floor(q.progress * 100)}%` : 'idle';
        const can = (n: number) => (e.stores[d.from] ?? 0) >= d.per * n;
        return `<div class="eu-order"><span><strong>${esc(d.plural)}</strong>: ${have} <small>(${status}; ${d.per} ${esc(EUROPA_MAT[d.from].plural.toLowerCase())} each)</small></span>
          <button type="button" class="eu-btn" data-eu="make" data-id="${p}" data-n="1" ${can(1) ? '' : 'disabled'}>Make 1</button>
          <button type="button" class="eu-btn" data-eu="make" data-id="${p}" data-n="3" ${can(3) ? '' : 'disabled'}>Make 3</button></div>`;
      })
      .join('');
    return `<li class="pw-stage now"><div class="pw-stage-head"><strong>Workshops</strong></div>
      <p class="pw-why">Parts for the hab’s new rooms. The materials are taken when you set a workshop going; it keeps working while you’re out.</p>${rows}</li>`;
  }

  /** The ray pen: the egg case, the calf and its food, or the grown pack ray. */
  private penRow(save: SaveData): string {
    const e = save.europa;
    if (!e?.built.includes('pen')) return '';
    const c = e.ray?.calf;
    let body: string;
    if (!c) body = '<p class="pw-why">Empty. Ride your floe ray up to a wild one in the floe field: if they court, an egg case will appear here.</p>';
    else if (c.stage === 'egg') body = `<p class="pw-why">An egg case, tethered to the pen’s floor, faintly lit inside: ${Math.floor(c.growth * 100)}% to hatching.</p>`;
    else if (c.stage === 'calf') {
      const fed = Math.round(calfFed(save) * 100);
      body = `<p class="pw-why">A calf, circling the pen: ${Math.floor(c.growth * 100)}% grown. Fed ${fed}%${fed <= 15 ? ': it only grows while fed' : ''}.</p>
        <div class="pw-recipe">${costText(save, CALF_FEED_COST)}<button type="button" class="eu-btn" data-eu="calf" ${canAfford(save, CALF_FEED_COST) ? '' : 'disabled'}>Feed the calf</button>
        ${productText(save, { oil: 1 })}<button type="button" class="eu-btn" data-eu="oil" ${(save.europa?.products?.oil ?? 0) >= 1 ? '' : 'disabled'}>Krill oil (grows fast)</button></div>`;
    } else body = `<p class="pw-why">Grown! Your pack ray follows you about Europa and carries some of the load: the bag holds ${RAY_PACK.max} kg more.</p>`;
    return `<li class="pw-stage ${c?.stage === 'grown' ? 'done' : 'now'}"><div class="pw-stage-head"><strong>Ray pen <span class="pw-code">RP-1</span></strong></div>${body}</li>`;
  }

  /** Linnea's request: what she'd like to see, and her reward. */
  private wishRow(save: SaveData): string {
    const e = save.europa;
    if (!e?.built.includes('tank')) return '';
    const r = currentRequest(save);
    if (!r) return `<li class="pw-stage done"><div class="pw-stage-head"><strong>Linnea’s wishes</strong><span class="pw-parts">All ${EUROPA_REQUESTS.length} shown</span></div><p class="pw-why">“That’s everything I wanted to see. Thank you for bringing me all this way.”</p></li>`;
    const met = r.met(save);
    const reward = (Object.entries(r.reward) as [EuropaMat, number][]).map(([k, n]) => `<span class="pw-mat">${n} ${esc((n > 1 ? EUROPA_MAT[k].plural : EUROPA_MAT[k].name).toLowerCase())}</span>`).join('')
      + (r.gear && !save.gear.includes(r.gear) ? `<span class="pw-mat">${esc(GEAR[r.gear].name)}</span>` : '');
    return `<li class="pw-stage now"><div class="pw-stage-head"><strong>Linnea’s wish</strong><span class="pw-parts">${(e.requestsDone ?? 0) + 1} of ${EUROPA_REQUESTS.length}</span></div>
      <p class="pw-why">“${esc(r.text)}”</p>
      <div class="pw-recipe"><span class="pw-mat">She’ll share:</span>${reward}<button type="button" class="eu-btn" data-eu="wish" ${met ? '' : 'disabled'}>${met ? 'Show her' : 'Not yet'}</button></div></li>`;
  }

  /** The supply line: the pod's load, its trip, the crate at the hab, and the upgrade. */
  private supplyRow(save: SaveData): string {
    const sp = save.europa?.supply;
    const level = sp?.level ?? 1;
    const cap = podCapacity(save);
    const pod = sp?.pod;
    const crate = (MATERIAL_ORDER.filter((k) => (sp?.cargo[k] ?? 0) > 0) as MaterialId[]).map((k) => `<span class="pw-mat">${sp!.cargo[k]} ${esc(MATERIALS[k].plural.toLowerCase())}</span>`).join('');
    let body: string;
    const way = `<div class="pw-recipe"><button type="button" class="eu-pick${this.homeward ? '' : ' on'}" data-eu="way" data-id="out">Bring from Earth</button><button type="button" class="eu-pick${this.homeward ? ' on' : ''}" data-eu="way" data-id="home">Send home to Earth</button></div>`;
    if (pod) {
      const left = Math.max(0, Math.ceil(pod.arriveAt - save.playSeconds));
      const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (pod.home) {
        const what = (Object.entries(pod.home) as [HomeGood, number][]).map(([k, n]) => `${n} ${goodName(k, n)}`).join(', ');
        body = `<p class="pw-why">The pod is going home to Earth with ${esc(what)}: it lands on the Petrel’s platform in ${clock}, and comes back empty.</p>`;
      } else {
        const what = [...(Object.entries(pod.items) as [MaterialId, number][]).map(([k, n]) => `${n} ${MATERIALS[k].plural.toLowerCase()}`), ...(pod.coils ? [`${pod.coils} copper coil${pod.coils > 1 ? 's' : ''}`] : [])].join(', ');
        body = `<p class="pw-why">The pod is on its way with ${esc(what)}: it drops down the bore shaft in ${clock}.${sp?.standing ? ' It is a standing order: the same goes out again each time the pod lands.' : ''}</p>${sp?.standing ? '<div class="pw-recipe"><button type="button" class="eu-btn" data-eu="stoprepeat">Stop repeating</button></div>' : ''}`;
      }
    } else if (this.homeward) {
      // Phase 6: Europa's goods for the Petrel works on Earth (two new recipes there).
      const kinds = ([...EUROPA_MATS, ...EUROPA_PARTS, ...PRODUCTS] as HomeGood[]).filter((k) => goodAtHab(save, k) > 0 || (this.homeDraft[k] ?? 0) > 0);
      const used = homeKg(this.homeDraft);
      const rows = kinds
        .map((k) => {
          const n = this.homeDraft[k] ?? 0;
          const have = goodAtHab(save, k);
          const canMore = n < have && used + goodKg(k) <= cap + 1e-6;
          return `<div class="eu-order"><span>${esc(goodName(k, 2).replace(/^./, (c) => c.toUpperCase()))} <small>(${have} at the hab)</small></span>
            <button type="button" class="eu-step" data-eu="homeless" data-id="${k}" ${n > 0 ? '' : 'disabled'} aria-label="One less">−</button><b>${n}</b>
            <button type="button" class="eu-step" data-eu="homemore" data-id="${k}" ${canMore ? '' : 'disabled'} aria-label="One more">+</button></div>`;
        })
        .join('');
      const wants = (Object.keys(HOME_RECIPES) as (keyof typeof HOME_RECIPES)[])
        .filter((id) => !save.europa?.home?.made.includes(id))
        .map((id) => `${HOME_RECIPES[id].name}: ${(Object.entries(HOME_RECIPES[id].goods) as [HomeGood, number][]).map(([k, n]) => `${n} ${goodName(k, n)}`).join(', ')}`)
        .join('; ');
      body = `<p class="pw-why">Load the pod with Europa’s goods for the Petrel works on Earth${wants ? `, where they make ${esc(wants)}` : ''}.</p>
        ${rows || '<p class="pw-why">Nothing at the hab to send yet.</p>'}
        <div class="pw-recipe"><span class="pw-mat">${used.toFixed(1).replace(/\.0$/, '')} of ${cap} kg</span><button type="button" class="eu-btn" data-eu="sendhome" ${used > 0 ? '' : 'disabled'}>Send the pod home</button></div>`;
    } else {
      // Earth materials the base has in storage (vent ore always shows: the far vents need it).
      const kinds = MATERIAL_ORDER.filter((k) => k !== 'plate' && ((save.stored[k] ?? 0) > 0 || k === 'ore' || (this.draft[k] ?? 0) > 0));
      const used = orderKg(this.draft);
      const rows = kinds
        .map((k) => {
          const n = this.draft[k] ?? 0;
          const have = save.stored[k] ?? 0;
          const canMore = n < have && used + MATERIALS[k].kg <= cap + 1e-6;
          return `<div class="eu-order"><span>${esc(MATERIALS[k].plural)} <small>(${have} on Earth)</small></span>
            <button type="button" class="eu-step" data-eu="less" data-id="${k}" ${n > 0 ? '' : 'disabled'} aria-label="One less">−</button><b>${n}</b>
            <button type="button" class="eu-step" data-eu="more" data-id="${k}" ${canMore ? '' : 'disabled'} aria-label="One more">+</button></div>`;
        })
        .join('');
      // Phase 6: copper coils wound in the Petrel works on Earth (once any have been).
      const wound = save.europa?.home?.coils ?? 0;
      const coilRow =
        wound > 0 || this.draftCoils > 0
          ? `<div class="eu-order"><span>Copper coils <small>(${wound} wound in the works)</small></span>
            <button type="button" class="eu-step" data-eu="coilless" ${this.draftCoils > 0 ? '' : 'disabled'} aria-label="One less">−</button><b>${this.draftCoils}</b>
            <button type="button" class="eu-step" data-eu="coilmore" ${this.draftCoils < wound && used + (this.draftCoils + 1) * COIL_KG <= cap + 1e-6 ? '' : 'disabled'} aria-label="One more">+</button></div>`
          : '';
      const none = (save.stored.ore ?? 0) === 0 ? '<p class="pw-why">The base on Earth has no vent ore in storage. On a trip home, chip some from the trench vents and store it at the base, and the pod can bring it from then on.</p>' : '';
      body = `<p class="pw-why">A cargo pod shuttles on its own between the Petrel's platform and the hab. Choose what it brings from the base's storage on Earth: it lands ${POD_FLIGHT / 60} minutes after you send for it.</p>
        ${rows}${none}
        ${coilRow}
        ${canStand(save) ? `<div class="pw-recipe"><button type="button" class="eu-pick${this.repeat ? ' on' : ''}" data-eu="repeat" aria-pressed="${this.repeat}">Repeat this order each time the pod lands</button></div>` : ''}
        <div class="pw-recipe"><span class="pw-mat">${(used + this.draftCoils * COIL_KG).toFixed(1).replace(/\.0$/, '')} of ${cap} kg</span><button type="button" class="eu-btn" data-eu="send" ${used + this.draftCoils > 0 ? '' : 'disabled'}>Send the pod</button></div>`;
    }
    const nextLv = SUPPLY_LEVELS[level];
    const upgrade = nextLv
      ? `<div class="pw-recipe"><span class="pw-mat">A bigger pod: ${nextLv.kg} kg</span>${costText(save, nextLv.cost)}<button type="button" class="eu-btn" data-eu="upgrade" ${canAfford(save, nextLv.cost) ? '' : 'disabled'}>Enlarge</button></div>`
      : '';
    return `<li class="pw-stage now">
      <div class="pw-stage-head"><strong>Supply line: Earth and Europa</strong><span class="pw-parts">Pod ${cap} kg</span></div>
      ${pod ? '' : way}
      ${body}
      ${crate ? `<div class="pw-recipe"><span class="pw-mat">In the crate:</span>${crate}</div>` : ''}
      ${upgrade}
    </li>`;
  }

  private render(): void {
    const card = this.el.querySelector<HTMLDivElement>('.pw-card');
    if (!card) return;
    const save = this.deps.save();
    const e = europaOf(save);
    const stores =
      EUROPA_MATS.map((k) => `<span class="pw-mat">${e.stores[k]} ${esc(EUROPA_MAT[k].plural.toLowerCase())}</span>`).join('') +
      // Animal products (Nov 29, 2026), once there are any.
      PRODUCTS.filter((k) => (e.products?.[k] ?? 0) > 0)
        .map((k) => `<span class="pw-mat prod">${productIcon(k)}${e.products![k]} ${esc((e.products![k] > 1 ? PRODUCT[k].plural : PRODUCT[k].name).toLowerCase())}</span>`)
        .join('');
    const view = this.view;
    const c = europaViewContent(save, view);
    // Built pieces are summed up in one compact row (the cold tank and ray pen have rows of their own);
    // only pieces still to build get a full card.
    const shown = c.cards;
    const builtList = c.built;
    const builtRow = builtList.length
      ? `<li class="pw-stage done"><div class="pw-stage-head"><strong>${view === 'hab' ? 'Built on the hab' : `Built in the ${esc(EUROPA_VIEW_TITLES[view].name.toLowerCase())}`}</strong><span class="pw-parts">${builtList.length}</span></div>
        <p class="pw-why">${builtList
          .map((id) => {
            const d = EUROPA_MODULES[id];
            const r = ROOM_MAKES[id];
            return `${esc(d.name)} <span class="pw-code">${d.code}</span>${r ? ` <small>(${e.stores[r.mat] >= 40 ? 'resting, the stores are full' : `${Math.floor((e.roomProg?.[id] ?? 0) * 100)}% to the next ${esc(EUROPA_MAT[r.mat].name.toLowerCase())}`})</small>` : ''}`;
          })
          .join(' · ')}</p></li>`
      : '';
    const mods = shown.length
      ? shown
          .map((id) => {
            const d = EUROPA_MODULES[id];
            const built = e.built.includes(id);
            const welding = e.welding?.id === id;
            const rk = roomKindFor(id);
            const noRoom = !!rk && !roomFor(save, id);
            const ok = !built && !e.welding && !noRoom && canAfford(save, d.cost) && hasAllParts(save, d.parts);
            return `<li class="pw-stage ${built ? 'done' : 'now'}">
              <div class="pw-stage-head"><strong>${esc(d.name)} <span class="pw-code">${d.code}</span></strong>
              <span class="pw-parts">${built ? 'Built' : welding ? `KD-1 welding · ${Math.round((e.welding?.progress ?? 0) * 100)}%` : ''}</span></div>
              <p class="pw-why">${esc(d.job)}${noRoom && !welding ? ` <em>It goes inside a ${esc(BASE_KINDS[rk!].name.toLowerCase())}: build one on the base first.</em>` : ''}</p>
              ${built || welding ? '' : `<div class="pw-recipe">${costText(save, d.cost)}${partsText(save, d.parts)}<button type="button" class="eu-btn" data-eu="build" data-id="${id}" ${ok ? '' : 'disabled'}>Build</button></div>`}
            </li>`;
          })
          .join('')
      : '<li class="pw-stage later"><p class="pw-why">No Europa pieces yet. Earth’s hardware cracks in this cold: look for the glyphs the Choir’s kin carved into the ice, and the Petrel’s core will read them.</p></li>';
    // Learned fittings whose controls are in a room: one line each, at the hab.
    const pointerRow = c.pointers.length
      ? `<li class="pw-stage later"><p class="pw-why">${c.pointers
          .map((id) => {
            const d = EUROPA_MODULES[id];
            const where = esc(whereToBuild(save, id));
            return `${esc(d.name)} <span class="pw-code">${d.code}</span>: ${e.welding?.id === id ? 'KD-1 is welding it' : `build it ${where}`}.`;
          })
          .join('<br>')}</p></li>`
      : '';
    // The floe ray's gear, grown in the hab's brine vat: only what has been learned shows (one unlock at a time).
    const r = e.ray;
    let rayRows = '';
    if (r && r.trust > 0) {
      const learned = RAY_GEAR_ORDER.filter((id) => r.learned.includes(id));
      const next = RAY_GEAR_ORDER.length - learned.length;
      rayRows = `<li class="pw-stage ${r.trust >= RAY_TRUST ? 'now' : 'later'}"><div class="pw-stage-head"><strong>Your floe ray</strong><span class="pw-parts">${r.trust >= RAY_TRUST ? 'Befriended' : `Trust ${r.trust} of ${RAY_TRUST}`}</span></div>
        <p class="pw-why">${r.trust >= RAY_TRUST ? 'Gear for it grows here in the brine vat and fits itself. More is drawn in glyphs out in the ice.' : 'Offer it frost fronds (hold Collect beside it) until it trusts you.'}</p></li>`;
      rayRows += learned
        .map((id) => {
          const d = RAY_GEAR[id];
          const fitted = r.gear.includes(id);
          const growing = r.growing?.id === id;
          const needP = !d.products || (Object.entries(d.products) as [ProductId, number][]).every(([k, n]) => (e.products?.[k] ?? 0) >= n);
          const needC = !d.cores || (e.kin?.cores ?? 0) >= d.cores;
          const ok = !fitted && !r.growing && canAfford(save, d.cost) && needP && needC;
          return `<li class="pw-stage ${fitted ? 'done' : 'now'}">
            <div class="pw-stage-head"><strong>${esc(d.name)}</strong><span class="pw-parts">${fitted ? 'Fitted' : growing ? `Growing · ${Math.round((r.growing?.progress ?? 0) * 100)}%` : ''}</span></div>
            <p class="pw-why">${esc(d.job)}</p>
            ${fitted || growing ? '' : `<div class="pw-recipe">${costText(save, d.cost)}${d.products ? productText(save, d.products) : ''}${d.cores ? `<span class="pw-mat${(e.kin?.cores ?? 0) < d.cores ? ' short' : ''}">${d.cores} kindling core</span>` : ''}<button type="button" class="eu-btn" data-eu="grow" data-id="${id}" ${ok ? '' : 'disabled'}>Grow</button></div>`}
          </li>`;
        })
        .join('');
      if (r.trust >= RAY_TRUST && next > 0) rayRows += `<li class="pw-stage later"><p class="pw-why">${next} more piece${next > 1 ? 's' : ''} of ray gear to find, drawn in glyphs out in the ice.</p></li>`;
    }
    // Biome 3: kindling cores for the kin's cold vents (once they have sung with Kestrel).
    let kinRow = '';
    if (e.kin?.met) {
      const lit = e.kin.vents.length;
      const ok = e.built.includes('still') && canAfford(save, CORE_COST);
      kinRow = `<li class="pw-stage ${lit >= 3 ? 'done' : 'now'}">
        <div class="pw-stage-head"><strong>Kindling cores</strong><span class="pw-parts">${lit} of 3 vents burning · ${e.kin.cores} carried</span></div>
        <p class="pw-why">${lit >= 3 ? 'Every vent burns, and the kin are whole again.' : `Distilled in the Brine still. One rekindles a cold vent in the warm deep; the two far vents also need ${EARTH_ORE_PER_VENT} vent ore from Earth's trench: send for it on the supply line below, or carry it in your dive bag (${oreAtHand(save)} at hand).`}</p>
        ${lit >= 3 ? '' : `<div class="pw-recipe">${costText(save, CORE_COST)}<button type="button" class="eu-btn" data-eu="core" ${ok ? '' : 'disabled'}>${e.built.includes('still') ? 'Make a core' : 'Needs the Brine still'}</button></div>`}
      </li>`;
    }
    const fuel = fuelCost(save);
    const canGo = canAfford(save, fuel);
    const [l1, l2] = linneaEuropa(save);
    const part: Record<EuropaSection, () => string> = {
      stores: () => `<li class="pw-stage"><div class="pw-stage-head"><strong>Europa stores</strong></div><div class="pw-recipe">${stores}</div></li>`,
      base: () => this.baseRow(save),
      linnea: () => `<li class="pw-stage now"><div class="pw-stage-head"><strong>Linnea</strong></div><p class="pw-why">“${esc(l1)} ${esc(l2)}”</p></li>`,
      wish: () => this.wishRow(save),
      makes: () => this.workshopRow(save),
      built: () => builtRow,
      cards: () => mods,
      pointers: () => pointerRow,
      kin: () => kinRow,
      tank: () => this.tankRow(save),
      pen: () => this.penRow(save),
      warm: () => this.warmRow(save),
      ray: () => rayRows,
      supply: () => this.supplyRow(save),
      beacon: () => `<li class="pw-stage now"><div class="pw-stage-head"><strong>Landing beacon <span class="pw-code">LB-1</span></strong></div>
          <p class="pw-why">The beacon floats in a plume’s crater in the plume fields. The Petrel can hop you there over the ice, and back from beside the beacon.</p>
          <div class="pw-recipe">${costText(save, HOP_COST)}<button type="button" class="eu-btn" data-eu="hop" ${canAfford(save, HOP_COST) ? '' : 'disabled'}>Hop to the plume fields</button></div></li>`,
      flyhome: () => `<li class="pw-stage now">
          <div class="pw-stage-head"><strong>Fly home</strong><span class="pw-parts">${e.built.includes('still') ? 'Brine still fitted: half the fuel' : ''}</span></div>
          <p class="pw-why">The Choir core carries the Petrel out here for nothing, but going home takes fuel refined from Europa's brine and rime. It all grows back near the hab.</p>
          <div class="pw-recipe">${costText(save, fuel)}<button type="button" class="eu-btn" data-eu="home" ${canGo ? '' : 'disabled'}>Fuel up and fly home</button></div>
        </li>`,
    };
    const title = EUROPA_VIEW_TITLES[view];
    const html = `
      <header class="pw-head">
        <div><h2>${esc(title.name)} <span class="pw-code">${title.code}</span></h2><span class="pw-sub">${esc(title.sub)}</span></div>
        <button type="button" class="pw-close" data-eu="close" aria-label="Close">✕</button>
      </header>
      ${view === 'hab' ? `<div class="pw-status">Linnea: “${esc(l1)} ${esc(l2)}”</div>` : view === 'linnea' ? '' : `<div class="pw-status pw-recipe">${stores}</div>`}
      <ol class="pw-stages">
        ${c.sections.map((k) => part[k]()).join('') || '<li class="pw-stage later"><p class="pw-why">Nothing to do here yet.</p></li>'}
      </ol>`;
    // Only redraw when something changed, and preserve scroll position so live % ticks never jump back to top!
    if (html !== this.lastHtml) {
      const prevStagesScroll = card.querySelector<HTMLElement>('.pw-stages')?.scrollTop ?? 0;
      const prevCardScroll = card.scrollTop;
      const prevElScroll = this.el.scrollTop;
      this.lastHtml = html;
      card.innerHTML = html;
      const nextStages = card.querySelector<HTMLElement>('.pw-stages');
      if (nextStages && prevStagesScroll > 0) nextStages.scrollTop = prevStagesScroll;
      if (prevCardScroll > 0) card.scrollTop = prevCardScroll;
      if (prevElScroll > 0) this.el.scrollTop = prevElScroll;
    }
  }
}
