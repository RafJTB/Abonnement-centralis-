import { useEffect } from 'react';
import type { ThemePreference } from '../db/db';

export const THEME_STORAGE_KEY = 'abonnements.theme';

function resolve(pref: ThemePreference): 'light' | 'dark' {
  if (pref !== 'system') return pref;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function apply(pref: ThemePreference) {
  const theme = resolve(pref);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#eef0f8' : '#0b0d1c');
}

/**
 * Applique le thème choisi (ou celui du système) et le recopie dans localStorage,
 * lu par theme-init.js avant le premier affichage pour éviter un flash.
 */
export function useTheme(pref: ThemePreference, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    apply(pref);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      /* stockage indisponible : sans conséquence */
    }
    if (pref !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const on = () => apply('system');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [pref, ready]);
}
