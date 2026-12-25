/**
 * UI polish (Colin, Nov 29, 2026): one set of small line icons for the tank HUDs, in place of
 * emoji (which look different on every device and clash with the painted style). Drawn in a
 * 24-unit box with round strokes in currentColor, so they take the button's colour.
 * If painted icons are made later (docs/art/prompts/ui-polish.md), they can replace these one by one.
 */
const PATHS: Record<string, string> = {
  // Feed: flakes falling from a pinch.
  feed: '<path d="M6 4c2 1 3 3 3 5"/><path d="M12 3c-.5 2 0 4 1.5 5.5"/><circle cx="8" cy="14" r="1.2"/><circle cx="13" cy="12.5" r="1.2"/><circle cx="11" cy="18" r="1.2"/><circle cx="16.5" cy="16.5" r="1.2"/>',
  // Play: a bob on a line.
  lure: '<path d="M12 2v8"/><circle cx="12" cy="13.5" r="3.5"/><path d="M12 17c-2 2-1.5 4-3.5 5"/>',
  // Scrub: a sponge with a sweep.
  scrub: '<rect x="4" y="9" width="13" height="8" rx="2.5"/><path d="M7 12h.01M10.5 13.5h.01M14 12h.01"/><path d="M19 6c1.5 1.5 1.5 3.5 0 5"/>',
  // Pair & Breed: two rings joined.
  breed: '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
  // Decor: an anchor.
  decor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v13"/><path d="M8 10h8"/><path d="M5 14c0 3.5 3 6 7 6s7-2.5 7-6"/>',
  // Flora: a sprig.
  flora: '<path d="M12 21V9"/><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5z"/><path d="M12 10c0-3 2-6 5-6 0 3-2 6-5 6z"/>',
  // Zen: a viewfinder.
  zen: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="2.5"/>',
  // The Habitat console: a clipboard.
  console: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
  // Gather all: a fish.
  gather: '<path d="M3 12c3-4.5 9-5.5 13-2l4-3v10l-4-3c-4 3.5-10 2.5-13-2z"/><circle cx="8" cy="11" r=".8"/>',
  // Chill: a frost star.
  chill: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M10 5l2 2 2-2M10 19l2-2 2 2"/>',
  // The specimen jar.
  jar: '<path d="M8 4h8v3H8z"/><path d="M7 7h10v11a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3z"/><path d="M10 14c1.2-1.3 2.8-1.3 4 0-1.2 1.3-2.8 1.3-4 0z"/>',
  // The tank's scenery: two hills under a sun.
  scape: '<circle cx="16.5" cy="7" r="2.2"/><path d="M3 19l6-8 4 5 2.500-3 5.500 6z"/>',
  // Rest: a moon. Home: a wave under an arrow out. More: three dots.
  rest: '<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/>',
  home: '<path d="M12 13V4M8.5 7.5L12 4l3.5 3.5"/><path d="M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>',
  // Close.
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  // Lock (uncharted wings).
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  // Treats: kelp flakes, growth pellets, shimmer spores, mineral grit.
  flakes: '<path d="M5 19c4-2 6-6 6-14"/><path d="M11 9c2 0 4 1 5 3"/><path d="M10 13c2.5 0 5 1 6.5 4"/>',
  growth: '<path d="M12 21v-8"/><path d="M12 14c-3.5 0-6-2.5-6-6 3.5 0 6 2.5 6 6z"/><path d="M12 12c0-3 2.5-5.5 6-5.5 0 3-2.5 5.5-6 5.5z"/>',
  shimmer: '<path d="M12 3l1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6z"/><path d="M18.5 16.5l.6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6z"/>',
  grit: '<path d="M5 15l3-6 6-2 5 4-1 6-7 2z"/><path d="M9 11l4 2 3-1"/>',
  // A hand-fed treat.
  treat: '<path d="M7 14c0-4 3-7 7-7 2 0 3 1 3 3 0 4-4 7-8 7-1 0-2-1-2-3z"/><path d="M14 7c1-2 3-3 5-3"/>',
  // Exit.
  exit: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>',
};

/** A small inline line icon, sized in em so it scales with its button's text. */
export function icon(name: keyof typeof PATHS | string, label = ''): string {
  const d = PATHS[name] ?? '';
  return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${d}</svg>`;
}
