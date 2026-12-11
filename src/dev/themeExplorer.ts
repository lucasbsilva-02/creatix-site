/**
 * Explorador de temas (uso interno). Carregado só quando import.meta.env.DEV ou
 * VITE_THEME_EXPLORER === 'true'; em produção este módulo, themes.css e themes.ts nem entram no bundle.
 */
import '../theme/themes.css';
import { applyTheme } from '../theme/applyTheme';
import { THEMES, type Theme } from '../theme/themes';

const KEY = 'creatix-theme-explorer';

const CSS = `
.tx{position:fixed;right:max(1rem,env(safe-area-inset-right));bottom:max(1rem,env(safe-area-inset-bottom));z-index:90;font:500 .8rem/1 system-ui,sans-serif}
.tx__btn{height:36px;padding:0 .9rem;border:1px solid #fff6;border-radius:3px;background:#1b0d14;color:#fbe8ec;font:inherit;cursor:pointer}
.tx__panel{position:absolute;right:0;bottom:calc(100% + .5rem);width:16.5rem;padding:.35rem;border:1px solid #fff6;border-radius:4px;background:#1b0d14;display:grid;gap:.15rem;max-height:min(72svh,30rem);overflow-y:auto;overscroll-behavior:contain}
.tx__panel[hidden]{display:none}
.tx__row{display:flex;align-items:center;gap:.7rem;width:100%;min-height:40px;padding:.4rem .55rem;border:0;border-radius:3px;background:transparent;color:#fbe8ec;font:inherit;text-align:left;cursor:pointer}
.tx__row:hover{background:#ffffff1a}
.tx__row[aria-pressed=true]{box-shadow:inset 2px 0 0 #ff6fa8;background:#ffffff12}
.tx__sw{display:flex;flex:none;border:1px solid #fff5;border-radius:2px;overflow:hidden}
.tx__sw i{width:12px;height:20px}
.tx__btn{opacity:.72;transition:opacity .2s}.tx__btn:hover,.tx__btn:focus-visible,.tx__btn[aria-expanded=true]{opacity:1}
@media (max-width:640px){.tx__btn{width:44px;height:44px;padding:0;font-size:0;border-radius:50%;background:conic-gradient(#F04D4D,#E6007E,#F7DCE5,#F04D4D)}.tx__panel{width:min(16.5rem,calc(100vw - 2rem))}}
`;

export function mountThemeExplorer() {
  if (document.querySelector('.tx')) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const root = document.createElement('div');
  root.className = 'tx';
  root.innerHTML = `
    <button class="tx__btn" type="button" aria-label="Explorar temas" aria-expanded="false" aria-controls="tx-panel">Explorar temas</button>
    <div class="tx__panel" id="tx-panel" role="group" aria-label="Temas" hidden></div>`;
  const btn = root.querySelector<HTMLButtonElement>('.tx__btn')!;
  const panel = root.querySelector<HTMLElement>('.tx__panel')!;

  const rows = THEMES.map((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tx__row';
    b.dataset.id = t.id;
    b.innerHTML = `<span class="tx__sw">${t.swatches.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span>${t.name}</span>`;
    b.addEventListener('click', () => select(t));
    panel.append(b);
    return b;
  });

  function select(t: Theme) {
    applyTheme(t);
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
