import type { Experience } from '../three/Experience';
import type { Theme } from './themes';

/** Tema pedido pelo explorador; reaplicado à cena quando ela termina de carregar. */
let current: Theme | null = null;

export function getCurrentTheme() {
  return current;
}

/**
 * Aplica um tema: variáveis CSS no <html>, cor da barra do navegador e (se a cena já existir) luzes,
 * cor de fundo e mistura das partículas. Instantâneo, sem recarregar nem reconstruir geometria.
 */
export function applyTheme(theme: Theme, experience?: Experience | null) {
  current = theme;
  const st = document.documentElement.style;
  const t = theme.tokens;
  st.setProperty('--c-base', t.base);
  st.setProperty('--c-surface', t.surface);
  st.setProperty('--c-text', t.text);
  st.setProperty('--c-accent', t.accent);
  st.setProperty('--c-accent-2', t.accent2);
  st.setProperty('--c-on-accent', t.onAccent);
  st.setProperty('--c-accent-text', t.accentText ?? 'var(--c-accent)');
  st.setProperty('--muted-pct', t.mutedPct ?? '62%');
  st.setProperty('--c-panel', t.panel ?? 'var(--c-surface)');
  st.colorScheme = t.scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.base);
  experience?.setTheme(theme.scene);
}
