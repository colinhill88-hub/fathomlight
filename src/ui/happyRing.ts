/**
 * One happiness ring per creature (Colin, Nov 29, 2026): contentment (creatures.ts) drawn as a
 * ring, the single readout for "is it happy?" in the Habitat console and the tank's inspector.
 * Fed, comfort, water and trust stay one tap deeper, in the console's Details.
 */

/** The ring's colour: green when content, gold when settled or restless, red when unhappy. */
export function happyColour(v: number): string {
  return v >= 0.85 ? '#b8ec5a' : v >= 0.5 ? '#e8c25a' : '#f06a4e';
}

/** An inline SVG ring, `size` px across, filled to `v` (0..1), with the percentage inside when `label` is set. */
export function happyRing(v: number, size: number, label = false): string {
  const r = size / 2 - Math.max(2, size * 0.09);
  const c = 2 * Math.PI * r;
  const w = Math.max(2, size * 0.12);
  const pct = Math.round(Math.max(0, Math.min(1, v)) * 100);
  return `<svg class="happy-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Happiness ${pct}%"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="rgba(6,18,24,0.72)" stroke="rgba(255,255,255,0.14)" stroke-width="${w}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${happyColour(v)}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${((c * pct) / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>${
    label ? `<text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" font-size="${Math.round(size * 0.3)}" font-weight="700" fill="#f4f8f4">${pct}</text>` : ''
  }</svg>`;
}
