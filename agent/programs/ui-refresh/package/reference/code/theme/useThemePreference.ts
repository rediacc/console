// Sketch: one preference value replaces today's light/dark/system setting.
// Stored per account (decision T10, assumption) with this device's value as the fallback.
// Adapt `usePreference`/`savePreference` to the app's real preference API.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { type ThemePreference, STYLES, isStyle } from './themes';

const KEY = 'rdc:theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function apply(pref: ThemePreference) {
  const root = document.documentElement;
  if (isStyle(pref)) {
    const style = STYLES.find((s) => s.id === pref)!;
    root.dataset.style = style.id;
    root.dataset.theme = style.mode; // the app's own light/dark CSS follows the style's mode
    return;
  }
  delete root.dataset.style;
  root.dataset.theme = pref === 'system' ? (media().matches ? 'dark' : 'light') : pref;
}

const listeners = new Set<() => void>();
const read = (): ThemePreference => (localStorage.getItem(KEY) as ThemePreference | null) ?? 'system';

export function useThemePreference(savePreference?: (v: ThemePreference) => Promise<void>) {
  const value = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, read);

  useEffect(() => {
    apply(value);
    if (value !== 'system') return;
    const m = media(); const onChange = () => apply('system');
    m.addEventListener('change', onChange);
    return () => m.removeEventListener('change', onChange);
  }, [value]);

  const set = useCallback((next: ThemePreference) => {
    localStorage.setItem(KEY, next);
    listeners.forEach((l) => l());
    void savePreference?.(next); // account sync; the device value already applied
  }, [savePreference]);

  return [value, set] as const;
}

// Before first paint (index.html inline script or the app bootstrap), call apply(read())
// so a dark style does not flash light on load.
export const applyStoredThemeEarly = () => apply(read());
