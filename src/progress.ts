// Progress lives only in this browser (localStorage). No accounts, no server.
export interface Progress {
  v: 1;
  xp: number;
  crashes: number;
  last: string;
  levels: Record<string, { broke: boolean; fixed: boolean }>;
  code: Record<string, string>;
  badges: string[];
}

const KEY = 'kodeboom-git:v1';
const MAX_CODE = 20_000;

export function fresh(): Progress {
  return { v: 1, xp: 0, crashes: 0, last: 'print', levels: {}, code: {}, badges: [] };
}

// Validate anything that comes from storage or an imported file.
export function sanitize(raw: unknown): Progress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return null;
  const p = fresh();
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(Math.floor(x), 1e7) : 0);
  p.xp = num(r.xp);
  p.crashes = num(r.crashes);
  if (typeof r.last === 'string' && /^[a-z]{1,20}$/.test(r.last)) p.last = r.last;
  if (r.levels && typeof r.levels === 'object') {
    for (const [k, v] of Object.entries(r.levels as Record<string, unknown>).slice(0, 50)) {
      if (!/^[a-z]{1,20}$/.test(k) || !v || typeof v !== 'object') continue;
      const o = v as Record<string, unknown>;
      p.levels[k] = { broke: o.broke === true, fixed: o.fixed === true };
    }
  }
  if (r.code && typeof r.code === 'object') {
    for (const [k, v] of Object.entries(r.code as Record<string, unknown>).slice(0, 50)) {
      if (/^[a-z]{1,20}$/.test(k) && typeof v === 'string') p.code[k] = v.slice(0, MAX_CODE);
    }
  }
  if (Array.isArray(r.badges)) p.badges = r.badges.filter((b): b is string => typeof b === 'string' && /^[a-z0-9]{1,10}$/.test(b)).slice(0, 30);
  return p;
}

export function load(store: Pick<Storage, 'getItem'> = localStorage): Progress {
  try {
    return sanitize(JSON.parse(store.getItem(KEY) ?? 'null')) ?? fresh();
  } catch {
    return fresh();
  }
}

export function save(p: Progress, store: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    store.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: keep playing without saving */
  }
}

export function exportProgress(p: Progress): string {
  return JSON.stringify({ app: 'kodeboom-js', ...p }, null, 2);
}

export function importProgress(text: string): Progress | null {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (raw.app !== 'kodeboom-js') return null;
    return sanitize(raw);
  } catch {
    return null;
  }
}
