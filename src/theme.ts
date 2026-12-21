// Theme system shared by every Kodeboom site (copy kept in sync, see test).
// "system" follows the OS light/dark setting; any other choice is saved in localStorage.

export const THEMES = [
  { id: 'system', name: 'Como el sistema', swatch: ['#fff4e0', '#1b1712'] },
  { id: 'papel', name: 'Papel', swatch: ['#fff4e0', '#ff5a1f'] },
  { id: 'noche', name: 'Noche', swatch: ['#17130f', '#ffd23f'] },
  { id: 'menta', name: 'Menta', swatch: ['#e6fbef', '#0f9d58'] },
  { id: 'matrix', name: 'Matrix', swatch: ['#06120a', '#39ff88'] },
  { id: 'uva', name: 'Uva', swatch: ['#f1e9ff', '#7b3fe4'] },
  { id: 'chicle', name: 'Chicle', swatch: ['#ffe8f3', '#ff3d8b'] },
  { id: 'oceano', name: 'Océano', swatch: ['#0b1d2e', '#36c5f0'] },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
export const THEME_KEY = 'kodeboom:theme';

export function isTheme(x: unknown): x is ThemeId {
  return typeof x === 'string' && THEMES.some((t) => t.id === x);
}

// Which concrete palette to paint for a choice.
export function resolve(choice: ThemeId, prefersDark: boolean): Exclude<ThemeId, 'system'> {
  if (choice === 'system') return prefersDark ? 'noche' : 'papel';
  return choice;
}

export function readChoice(store: Pick<Storage, 'getItem'> | null): ThemeId {
  try {
    const v = store?.getItem(THEME_KEY);
    return isTheme(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(choice: ThemeId, opts: { animate?: boolean } = {}): void {
  const root = document.documentElement;
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (opts.animate && !reduced) {
    root.classList.add('theme-anim');
    setTimeout(() => root.classList.remove('theme-anim'), 450);
  }
  root.dataset.theme = resolve(choice, dark);
  root.dataset.themeChoice = choice;
  const meta = document.querySelector('meta[name="theme-color"]');
  const bg = getComputedStyle(root).getPropertyValue('--paper').trim();
  if (meta && bg) meta.setAttribute('content', bg);
}

export function setChoice(choice: ThemeId): void {
  try {
    if (choice === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* private mode: still apply for this visit */
  }
  applyTheme(choice, { animate: true });
}

// Theme picker: a button that opens a small menu of swatches.
export function mountThemePicker(host: HTMLElement, i18n: { label: string; menu: string; names?: Partial<Record<ThemeId, string>> } = { label: 'Tema', menu: 'Elige un tema' }): void {
  const btn = document.createElement('button');
  btn.className = 'btn btn-ghost theme-btn';
  btn.type = 'button';
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');
  btn.textContent = `🎨 ${i18n.label}`;
  const menu = document.createElement('div');
  menu.className = 'theme-menu';
  menu.hidden = true;
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', i18n.menu);
  const render = () => {
    const cur = readChoice(localStorage);
    menu.replaceChildren(
      ...THEMES.map((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'theme-opt';
        b.setAttribute('aria-pressed', String(cur === t.id));
        const sw = document.createElement('span');
        sw.className = 'theme-sw';
        sw.style.background = `linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)`;
        b.append(sw, document.createTextNode(i18n.names?.[t.id] ?? t.name));
        b.addEventListener('click', () => {
          setChoice(t.id);
          render();
        });
        return b;
      }),
    );
  };
  const close = () => {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };
  btn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      render();
      (menu.querySelector('[aria-pressed="true"]') as HTMLElement | null)?.focus();
    }
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !menu.hidden && (close(), btn.focus()));
  document.addEventListener('click', (e) => !host.contains(e.target as Node) && close());
  host.classList.add('theme-host');
  host.append(btn, menu);
  // Follow the OS live when on "system".
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (readChoice(localStorage) === 'system') applyTheme('system', { animate: true });
  });
}
