import { bedsOf, strain, harvestBed, machineData, FARM_TRAY, type Crop } from '../game/factory';
import { PLANTS, PLANT_ORDER } from '../game/creatures';
import type { SaveData } from '../game/state';
import './greenhouse.css';

function label(c: Crop) {
  return c === 'oxygen' ? 'Oxygen culture' : c === 'fibre' ? 'Kelp fibre' : c === 'resin' ? 'Resin' : PLANTS[c].name + ' cutting';
}

export function greenhouse(save: SaveData, powered: (id: number) => boolean, persist: () => void, note: (hz: number) => void) {
  const panel = document.createElement('dialog');
  panel.className = 'greenhouse';
  panel.setAttribute('aria-label', 'Kelp farm');
  document.body.append(panel);
  let timer = 0;
  panel.onclose = () => window.clearInterval(timer);
  panel.onkeydown = e => e.stopPropagation();
  return {
    get active() { return panel.open; },
    close() { panel.close(); },
    open(id: number) {
      if (panel.open) return;
      const m = machineData(save, id);
      const beds = bedsOf(m);
      const auto = save.lines.some(l => l.kind === 'belt' && l.from === id);
      const crops: Crop[] = ['fibre', 'oxygen'];
      if (save.scans.includes(PLANTS.bladder.scan)) crops.push('resin');
      for (const c of PLANT_ORDER) if (save.scans.includes(PLANTS[c].scan)) crops.push(c);
      const hasStarter = () => Object.values(save.machines).some(machine => machine.beds?.some(b => b?.crop === 'oxygen'));
      let choice: Crop = save.oxygenCulture || hasStarter() ? 'fibre' : 'oxygen';
      let confirm = -1;
      let message = '';
      let pitch = 0;
      panel.innerHTML = `<header><strong>Kelp farm</strong><span></span><button>Close</button></header>
        <nav></nav><p></p>
        <section>${beds.map((_, i) => `<button data-bed="${i}"><i></i><span></span></button>`).join('')}</section>
        <footer aria-live="polite"></footer>`;
      panel.querySelector('header button')!.addEventListener('click', () => panel.close());
      const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('section button'));
      const selectors = crops.map(c => {
        const b = document.createElement('button');
        b.textContent = label(c);
        b.onclick = () => { choice = c; confirm = -1; message = ''; render(); };
        panel.querySelector('nav')!.append(b);
        return b;
      });
      function render() {
        panel.querySelector('header span')!.textContent = powered(id) ? (auto ? 'Belt harvest' : 'Hand harvest') : 'No power';
        selectors.forEach((b, i) => {
          b.setAttribute('aria-pressed', String(choice === crops[i]));
          b.disabled = crops[i] === 'oxygen' && !!save.oxygenCulture;
        });
        panel.querySelector('p')!.textContent = choice === 'oxygen' ? 'Plant in an empty bed. Harvest once for the Petrel’s life support (45s at full power).' :
          'Tap to plant. Sweep ripe beds to harvest. Crops regrow and share the lamps.';
        buttons.forEach((b, i) => {
          const bed = beds[i];
          const art = b.querySelector('i')!;
          art.hidden = !bed;
          if (bed) {
            art.style.backgroundPosition = (strain(bed.crop) * 50) + '% 100%';
            art.style.transform = 'scale(' + (0.18 + 0.82 * bed.progress) + ')';
          }
          b.classList.toggle('ripe', !!bed && bed.progress >= 1);
          b.querySelector('span')!.textContent = bed ? label(bed.crop) + ' · ' +
            (bed.progress >= 1 ? 'Harvest' : Math.floor(100 * bed.progress) + '%') : '+ Plant';
        });
        panel.querySelector('footer')!.textContent = message || (save.oxygenCulture ? 'Petrel culture secured. ' : '') +
          'Tray · ' + m.fibre + '/' + FARM_TRAY + ' fibre · ' + (m.resin ?? 0) + '/' + FARM_TRAY + ' resin · Collect on the right';
      }
      function act(i: number, sweep: boolean) {
        const bed = beds[i];
        if (bed && confirm === i && bed.progress >= 1 && !sweep && bed.crop !== choice) {
          // A full cutting store must never permanently occupy all six beds.
          beds[i] = null;
          confirm = -1;
          message = 'Bed cleared. Tap to plant.';
          persist();
        } else if (bed && bed.progress >= 1) {
          confirm = -1;
          if (harvestBed(save, m, i)) {
            note([392, 440, 523, 587, 659, 784][pitch++ % 6]);
            const fronds = buttons[i].querySelector('i')!;
            if (bed.crop !== 'oxygen') fronds.animate([
              { transform: 'skewX(0deg) scale(1)' }, { transform: 'skewX(-17deg) scale(.8)' },
              { transform: 'skewX(5deg) scale(.18)' },
            ], { duration: 310, easing: 'ease-out' });
            buttons[i].classList.remove('picked');
            void buttons[i].offsetWidth;
            buttons[i].classList.add('picked');
            message = bed.crop === 'oxygen' ? 'Oxygen culture secured for the Petrel.' :
              bed.crop === 'resin' || bed.crop === 'fibre' ? '+1 ' + label(bed.crop) + ' in the tray on the right.' : '+1 ' + label(bed.crop) + ' for your tank.';
            if (bed.crop === 'oxygen') choice = 'fibre';
            persist();
          } else if (bed.crop === 'fibre' || bed.crop === 'resin') {
            message = 'Tray full. Collect on the right.';
          } else {
            if (!sweep && choice !== bed.crop) confirm = i;
            message = 'Cuttings full. Use one in a tank.' + (confirm === i ? ' Tap again to discard this plant.' : '');
          }
        } else if (!sweep) {
          if (bed?.crop === choice) message = 'Growing. Come back when the crop is ripe.';
          else if (choice === 'oxygen' && (save.oxygenCulture || hasStarter())) message = 'One oxygen culture is enough for the Petrel.';
          else if (bed && confirm !== i) {
            confirm = i;
            message = 'Tap again to replace ' + label(bed.crop) + ' and lose its growth.';
          } else {
            beds[i] = { crop: choice, progress: 0 };
            confirm = -1;
            message = '';
            note(330);
            persist();
          }
        }
        render();
      }
      const rack = panel.querySelector('section')!;
      const visited = new Set<number>();
      buttons.forEach((b, i) => {
        b.onclick = e => { if (!e.detail) { pitch = 0; act(i, false); } };
        b.onpointerdown = e => {
          if (!e.isPrimary || e.button !== 0) return;
          visited.clear();
          visited.add(i);
          pitch = 0;
          if (beds[i]?.progress === 1 && confirm !== i) rack.setPointerCapture(e.pointerId);
          act(i, false);
        };
      });
      rack.onpointermove = e => {
        if (!rack.hasPointerCapture(e.pointerId)) return;
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('button');
        const i = buttons.indexOf(target as HTMLButtonElement);
        if (i >= 0 && !visited.has(i)) { visited.add(i); act(i, true); }
      };
      render();
      panel.showModal();
      timer = window.setInterval(render, 500);
    },
  };
}
