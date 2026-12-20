import { flushSync } from 'react-dom';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'ungfind_theme';

export function getStoredTheme(): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'dark' || val === 'light') return val;
    return null;
  } catch {
    return null;
  }
}

export function getInitialTheme(): ThemeMode {
  const stored = getStoredTheme();
  if (stored) return stored;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#0F141C' : '#004369');
  }
}

interface ViewTransitionLike {
  finished: Promise<void>;
}

let activeTransitionId = 0;

export function transitionThemeChange(
  nextTheme: ThemeMode,
  commitReactState: () => void,
  originElement?: HTMLElement | null
): void {
  saveTheme(nextTheme);

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    commitReactState();
    return;
  }

  const root = document.documentElement;
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) {
    commitReactState();
    applyTheme(nextTheme);
    return;
  }

  if (originElement) {
    const rect = originElement.getBoundingClientRect();
    const xPct = Math.min(
      94,
      Math.max(6, ((rect.left + rect.width / 2) / Math.max(1, window.innerWidth)) * 100)
    );
    root.style.setProperty('--theme-sweep-x', `${xPct.toFixed(1)}%`);
  } else {
    root.style.setProperty('--theme-sweep-x', '50%');
  }

  const myTransitionId = ++activeTransitionId;
  const docWithVT = document as Document & {
    startViewTransition?: (callback: () => void) => ViewTransitionLike;
  };

  if (typeof docWithVT.startViewTransition === 'function') {
    root.classList.add('theme-transitioning');
    try {
      const vt = docWithVT.startViewTransition(() => {
        flushSync(() => {
          commitReactState();
        });
        applyTheme(nextTheme);
      });
      vt.finished.finally(() => {
        if (activeTransitionId === myTransitionId) {
          root.classList.remove('theme-transitioning');
        }
      });
      return;
    } catch {
      root.classList.remove('theme-transitioning');
    }
  }

  root.classList.remove('theme-fallback-sweep');
  void root.offsetWidth;
  root.classList.add('theme-fallback-sweep');
  commitReactState();
  applyTheme(nextTheme);
  window.setTimeout(() => {
    if (activeTransitionId === myTransitionId) {
      root.classList.remove('theme-fallback-sweep');
    }
  }, 520);
}
