import { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';

const STORAGE_KEY = 'diksha.appearance';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const AppearanceContext = createContext(null);
const readMode = (value) => value === 'light' || value === 'dark' ? value : 'system';

export function AppearanceProvider({ children }) {
  const [mode, setMode] = useState(() => readMode(document.documentElement.dataset.appearance));
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(DARK_QUERY).matches);
  const theme = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useLayoutEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const handleScheme = (event) => setSystemDark(event.matches);
    const handleStorage = (event) => {
      if (event.key === STORAGE_KEY || event.key === null) setMode(readMode(event.newValue));
    };
    media.addEventListener('change', handleScheme);
    window.addEventListener('storage', handleStorage);
    return () => {
      media.removeEventListener('change', handleScheme);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = mode;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121212' : '#f7f7f7');
  }, [mode, theme]);

  const setAppearance = useCallback((value) => {
    const next = readMode(value);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* theme still applies for this visit */ }
    setMode(next);
  }, []);

  return <AppearanceContext.Provider value={{ mode, theme, setAppearance }}>{children}</AppearanceContext.Provider>;
}

export const useAppearance = () => useContext(AppearanceContext);
