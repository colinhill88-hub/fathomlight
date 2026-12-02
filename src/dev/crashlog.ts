/**
 * A crash trail (Colin, Dec 2, 2026: the game closed twice on his phone at the Petrel works and the
 * cause could not be reproduced off the device). The game notes what it is doing in a few words;
 * if the page goes away without the browser saying so (iOS closes a tab that runs out of memory),
 * the next start knows, and says what was happening. Errors are kept too. Saved on this device.
 */
const ALIVE = 'fathomlight.alive';
const LAST = 'fathomlight.lastCrash';
const TRAIL_MAX = 6;

let trail: string[] = [];

function store(k: string, v: string | null): void {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private mode: no trail */
  }
}
function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

export interface CrashNote {
  at: number;
  trail: string[];
  error?: string;
}

/** Note what the game is doing now ("opened the Petrel works"). */
export function crumb(what: string): void {
  trail = [...trail.slice(-(TRAIL_MAX - 1)), what];
  store(ALIVE, JSON.stringify({ at: Date.now(), trail }));
}

/**
 * Call once at start. Returns a note about the last session if it ended without the browser
 * closing it cleanly (a crash), and from then on keeps the trail and any errors.
 */
export function startCrashLog(): CrashNote | null {
  let note: CrashNote | null = null;
  const was = read(ALIVE);
  if (was) {
    try {
      const o = JSON.parse(was) as { at: number; trail: string[]; error?: string };
      note = { at: o.at, trail: o.trail ?? [], error: o.error };
      store(LAST, JSON.stringify(note));
    } catch {
      /* unreadable: ignore */
    }
  }
  crumb('started');
  // A page closed or hidden on purpose clears the flag; a crash doesn't get the chance.
  const clear = () => store(ALIVE, null);
  const mark = () => crumb(trail[trail.length - 1] ?? 'back');
  window.addEventListener('pagehide', clear);
  document.addEventListener('visibilitychange', () => (document.hidden ? clear() : mark()));
  const keepError = (msg: string) => {
    const o = { at: Date.now(), trail, error: msg.slice(0, 300) };
    store(ALIVE, JSON.stringify(o));
  };
  window.addEventListener('error', (e) => keepError(`${e.message} (${(e.filename ?? '').split('/').pop()}:${e.lineno})`));
  window.addEventListener('unhandledrejection', (e) => keepError(String((e as PromiseRejectionEvent).reason).slice(0, 300)));
  return note;
}

/** The last unexpected close, for Settings. */
export function lastCrash(): CrashNote | null {
  const v = read(LAST);
  if (!v) return null;
  try {
    return JSON.parse(v) as CrashNote;
  } catch {
    return null;
  }
}
