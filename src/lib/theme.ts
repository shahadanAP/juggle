export type Theme = 'light' | 'dark';

const KEY = 'juggle:theme';

export function readTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function apply(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171a20' : '#2746a6');
}

/** Apply before the app renders to avoid a flash of the wrong palette. */
export function initTheme() {
  apply(readTheme());
}

export function setTheme(theme: Theme) {
  apply(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Theme still applies for this page even if storage is unavailable.
  }
}
