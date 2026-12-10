/**
 * Explorador de temas (uso interno). Carregado só quando import.meta.env.DEV ou
 * VITE_THEME_EXPLORER === 'true'; em produção este módulo nem é emitido no bundle.
 */
import type { Experience } from '../three/Experience';
import { applyTheme } from '../theme/applyTheme';
import { THEMES, type Theme } from '../theme/themes';

const KEY = 'creatix-theme-explorer';

const CSS = `
.tx{position:fixed;left:1rem;bottom:1rem;z-index:90;font:500 .8rem/1 var(--font-body,system-ui)}
.tx__btn{height:32px;padding:0 .8rem;border:1px solid rgba(255,255,255,.2);border-radius:3px;background:var(--c-surface);color:#f3f4f6;font:inherit;cursor:pointer}
.tx__panel{position:absolute;left:0;bottom:calc(100% + .5rem);width:15.5rem;padding:.35rem;border:1px solid rgba(255,255,255,.2);border-radius:4px;background:var(--c-surface);display:grid;gap:.15rem}
.tx__panel[hidden]{display:none}
.tx__row{display:flex;align-items:center;gap:.65rem;width:100%;padding:.55rem .6rem;border:0;border-radius:3px;background:transparent;color:#f3f4f6;font:inherit;text-align:left;cursor:pointer}
.tx__row:hover{background:rgba(255,255,255,.08)}
.tx__row[aria-pressed=true]{box-shadow:inset 2px 0 0 var(--c-accent)}
.tx__sw{display:flex;flex:none;border:1px solid rgba(255,255,255,.3);border-radius:2px;overflow:hidden}
.tx__sw i{width:11px;height:18px}
`;

export function mountThemeExplorer(getExperience: () => Experience | null) {
  if (document.querySelector('.tx')) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const root = document.createElement('div');
  root.className = 'tx';
  root.innerHTML = `
    <button class="tx__btn" type="button" aria-expanded="false" aria-controls="tx-panel">Explorar temas</button>
    <div class="tx__panel" id="tx-panel" role="group" aria-label="Temas" hidden></div>`;
  const btn = root.querySelector<HTMLButtonElement>('.tx__btn')!;
  const panel = root.querySelector<HTMLElement>('.tx__panel')!;

  const rows = THEMES.map((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tx__row';
    b.dataset.id = t.id;
    b.innerHTML = `<span class="tx__sw"><i style="background:${t.tokens.base}"></i><i style="background:${t.tokens.surface}"></i><i style="background:${t.tokens.accent}"></i></span><span>${t.name}</span>`;
    b.addEventListener('click', () => select(t));
    panel.append(b);
    return b;
  });

  function select(t: Theme) {
    applyTheme(t, getExperience());
    rows.forEach((r) => r.setAttribute('aria-pressed', String(r.dataset.id === t.id)));
    try {
      sessionStorage.setItem(KEY, t.id);
    } catch {
      /* ignore */
    }
  }
  function toggle(open: boolean) {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  }
  btn.addEventListener('click', () => toggle(!!panel.hidden));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      toggle(false);
      btn.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (!root.contains(e.target as Node)) toggle(false);
  });

  document.body.append(root);
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(KEY);
  } catch {
    /* ignore */
  }
  select(THEMES.find((t) => t.id === saved) ?? THEMES[0]);
}
