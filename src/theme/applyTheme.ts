import type { Theme } from './themes';

let current: Theme | null = null;

export function getCurrentTheme() {
  return current;
}

/**
 * Aplica um tema do explorador: `data-theme` no <html> (as variáveis vêm de themes.css / :root),
 * cor da barra do navegador e o evento que faz a cena reler as variáveis `--scene-*`.
 * O tema 01 é o de produção (:root): não define variáveis extras.
 */
export function applyTheme(theme: Theme) {
  current = theme;
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.themeColor);
  document.dispatchEvent(new Event('creatix:themechange'));
}
