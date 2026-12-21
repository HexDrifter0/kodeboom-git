// Language system shared by every Kodeboom site (kept in sync by copy, like theme.ts).
// Order of choice: ?lang=xx in the URL > saved choice > browser languages > English.

export const LOCALES = [
  { id: 'es', name: 'Español', flag: '🇪🇸' },
  { id: 'en', name: 'English', flag: '🇬🇧' },
  { id: 'pt', name: 'Português (BR)', flag: '🇧🇷' },
  { id: 'fr', name: 'Français', flag: '🇫🇷' },
  { id: 'de', name: 'Deutsch', flag: '🇩🇪' },
  { id: 'it', name: 'Italiano', flag: '🇮🇹' },
] as const;

export type Locale = (typeof LOCALES)[number]['id'];
export const LANG_KEY = 'kodeboom:lang';
export const FALLBACK: Locale = 'en';

export function isLocale(x: unknown): x is Locale {
  return typeof x === 'string' && LOCALES.some((l) => l.id === x);
}

// "pt-BR" -> "pt", "EN_us" -> "en"
export function normalize(tag: string | null | undefined): Locale | null {
  if (!tag) return null;
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return isLocale(base) ? base : null;
}

export function pickLocale(opts: {
  query?: string | null;
  saved?: string | null;
  browser?: readonly string[];
}): Locale {
  return normalize(opts.query) ?? normalize(opts.saved) ?? (opts.browser ?? []).map(normalize).find((x): x is Locale => !!x) ?? FALLBACK;
}

export function currentLocale(): Locale {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    /* blocked storage */
  }
  const query = new URLSearchParams(location.search).get('lang');
  const loc = pickLocale({ query, saved, browser: navigator.languages ?? [navigator.language] });
  if (normalize(query)) saveLocale(loc); // a shared ?lang= link becomes the choice
  return loc;
}

export function saveLocale(l: Locale): void {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* ignore */
  }
}

// "Hola {name}" + {name: "Kai"} -> "Hola Kai"
export function fill(s: string, vars: Record<string, string | number> = {}): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

// Pick language from a button menu. Reloads with ?lang= so every string (and the URL) is consistent.
export function mountLangPicker(host: HTMLElement, current: Locale, label: string): void {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-ghost theme-btn lang-btn-pick';
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', label);
  const cur = LOCALES.find((l) => l.id === current)!;
  btn.textContent = `🌐 ${cur.id.toUpperCase()}`;
  const menu = document.createElement('div');
  menu.className = 'theme-menu';
  menu.hidden = true;
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', label);
  for (const l of LOCALES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'theme-opt';
    b.lang = l.id;
    b.setAttribute('aria-pressed', String(l.id === current));
    b.textContent = `${l.flag}  ${l.name}`;
    b.addEventListener('click', () => {
      saveLocale(l.id);
      const u = new URL(location.href);
      u.searchParams.set('lang', l.id);
      location.href = u.toString();
    });
    menu.append(b);
  }
  const close = () => {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };
  btn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) (menu.querySelector('[aria-pressed="true"]') as HTMLElement | null)?.focus();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !menu.hidden && (close(), btn.focus()));
  document.addEventListener('click', (e) => !host.contains(e.target as Node) && close());
  host.classList.add('theme-host');
  host.append(btn, menu);
}

// <html lang>, title, description, og tags, canonical + hreflang alternates.
export function applyMeta(loc: Locale, base: string, meta: { title: string; description: string }): void {
  document.documentElement.lang = loc;
  document.title = meta.title;
  const set = (sel: string, attr: string, v: string) => document.querySelector(sel)?.setAttribute(attr, v);
  set('meta[name="description"]', 'content', meta.description);
  set('meta[property="og:title"]', 'content', meta.title);
  set('meta[property="og:description"]', 'content', meta.description);
  set('meta[property="og:locale"]', 'content', loc);
  set('link[rel="canonical"]', 'href', loc === 'es' ? base : `${base}?lang=${loc}`);
}
