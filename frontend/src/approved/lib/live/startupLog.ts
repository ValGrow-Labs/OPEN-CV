// A small log of every scan start on this device, kept across page loads (localStorage), so a run of consecutive cold
// starts (protocol session A3: close the tab, reopen, start again) can be downloaded as one file at the end. Startup
// timings and outcomes only: no images, no coin results.

const KEY = "millimesh.m1c.startups";
const MAX_ENTRIES = 200;

export interface StartupEntry {
  run: string;
  startedAt: string;
  [key: string]: unknown;
}

export function readStartups(): StartupEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as StartupEntry[]) : [];
  } catch {
    return [];
  }
}

/** Add or update the entry for this run. */
export function saveStartup(entry: StartupEntry): void {
  try {
    const list = readStartups();
    const i = list.findIndex((e) => e.run === entry.run);
    if (i >= 0) list[i] = { ...list[i], ...entry };
    else list.push(entry);
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_ENTRIES)));
  } catch {
    // Private browsing or a full store: the run's own report still has everything.
  }
}

export function clearStartups(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
