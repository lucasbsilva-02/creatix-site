import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import './styles/main.css';

import { CONTACT } from './config/site';
import { PROJECTS } from './content/projects';
import { stateFromScroll, type Anchor } from './three/scrollState';
import type { Experience, Tier } from './three/Experience';

const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];

let experience: Experience | null = null;

/* ------------------------------------------------------------------ scroll director */

const stateSections = $$<HTMLElement>('section[data-state]');
let anchors: Anchor[] = [];

function measureAnchors() {
  const vh = window.innerHeight;
  const max = Math.max(0, document.documentElement.scrollHeight - vh);
  const list: Anchor[] = [];
  for (const el of stateSections) {
    const state = Number(el.dataset.state);
    const top = el.getBoundingClientRect().top + window.scrollY;
    const h = el.offsetHeight;
    if (state === 0) {
      list.push({ state, scroll: 0 });
      continue;
    }
    // A section "owns" the scene from the moment it fills the viewport until it starts to leave.
    const enter = top - Math.max(0, vh - h) / 2;
    list.push({ state, scroll: Math.min(max, Math.max(0, enter)) });
    if (h > vh * 1.15) list.push({ state, scroll: Math.min(max, top + h - vh * 1.05) });
  }
  anchors = list;
}

const topLinks = $$<HTMLAnchorElement>('.topnav a:not(.topnav__sheet-cta)');
const chapterSections = $$<HTMLElement>('[data-chapter-section]');
const topbar = $<HTMLElement>('[data-topbar]');
const steps = $$<HTMLElement>('[data-step]');
const processSection = $<HTMLElement>('#processo');

function currentChapter(): string {
  const mid = window.innerHeight * 0.5;
  let id = 'inicio';
  for (const s of chapterSections) if (s.getBoundingClientRect().top <= mid) id = s.dataset.chapterSection!;
  return id;
}

const desktopMQ = window.matchMedia('(min-width: 861px)');

/**
 * Etapa ativa do processo. Desktop: a seção é "sticky" e o progresso de scroll dentro dela escolhe a etapa.
 * Mobile: lista vertical, vale a etapa mais próxima do centro da tela.
 */
function activeStep(): number {
  if (!processSection) return -1;
  const r = processSection.getBoundingClientRect();
  const vh = window.innerHeight;
  if (r.bottom < vh * 0.3 || r.top > vh * 0.7) return -1;
  if (desktopMQ.matches) {
    const range = r.height - vh;
    const p = range > 0 ? Math.min(1, Math.max(0, -r.top / range)) : 0;
    return Math.min(steps.length - 1, Math.floor(p * steps.length));
  }
  let best = -1;
  let bestD = Infinity;
  for (const s of steps) {
    const b = s.getBoundingClientRect();
    const d = Math.abs(b.top + b.height / 2 - vh * 0.55);
    if (d < bestD && b.top < vh * 0.85) {
      bestD = d;
      best = Number(s.dataset.step);
    }
  }
  return best;
}

let lastChapter = '';
let lastStep = -2;
let ticking = false;

function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const y = window.scrollY;
    topbar?.classList.toggle('is-scrolled', y > window.innerHeight * 0.8);

    experience?.setState(stateFromScroll(y, anchors));

    const ch = currentChapter();
    if (ch !== lastChapter) {
      lastChapter = ch;
      for (const a of topLinks) {
        const on = a.getAttribute('href') === `#${ch}`;
        a.classList.toggle('is-current', on);
        if (on) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    }
    const st = activeStep();
    if (st !== lastStep) {
      lastStep = st;
      for (const s of steps) s.classList.toggle('is-active', Number(s.dataset.step) <= st && st >= 0);
      experience?.setHighlight(st);
    }
  });
}

/* ------------------------------------------------------------------ reveals (reversible) */

function setupReveals() {
  const targets = $$<HTMLElement>('.scene');
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.target.classList.toggle('is-in', e.isIntersecting);
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.05 },
  );
  targets.forEach((t) => io.observe(t));
}

/* ------------------------------------------------------------------ mobile menu */

function setupMenu() {
  const btn = $<HTMLButtonElement>('[data-menu-toggle]');
  const nav = $<HTMLElement>('#topnav');
  if (!btn || !nav) return;
  const set = (open: boolean) => {
    btn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    root.classList.toggle('menu-open', open);
    btn.querySelector('.sr-only')!.textContent = open ? 'Fechar menu' : 'Abrir menu';
  };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) set(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') set(false);
  });
}

/* ------------------------------------------------------------------ contact */

const form = $<HTMLFormElement>('[data-contact-form]');
const status = $<HTMLElement>('[data-form-status]');

type FormState = 'idle' | 'sending' | 'error' | 'success';
function setFormState(state: FormState, message = '') {
  if (!form) return;
  form.dataset.state = state;
  if (status) status.textContent = message;
}

function selectIntent(intent: 'projeto' | 'parceria') {
  if (!form) return;
  const radio = form.querySelector<HTMLInputElement>(`input[name="tipo"][value="${intent}"]`);
  if (radio) radio.checked = true;
  updateMessageLabel();
  form.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  window.setTimeout(() => form.querySelector<HTMLInputElement>('input[name="nome"]')?.focus({ preventScroll: true }), reducedMotion ? 0 : 650);
}

function updateMessageLabel() {
  const label = $<HTMLElement>('[data-message-label]');
  const tipo = form?.querySelector<HTMLInputElement>('input[name="tipo"]:checked')?.value;
  if (label) label.textContent = tipo === 'parceria' ? 'Conte sobre a oportunidade ou ideia' : 'Conte sobre o desafio';
}

// Postel: aceitar o máximo (qualquer algo@algo.tld, espaços nas pontas), emitir o mínimo.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MESSAGES = {
  nome: 'Como podemos te chamar?',
  email: 'Confere o e-mail? Parece faltar alguma parte.',
  mensagem: 'Conta um pouco mais, assim já chegamos com contexto.',
} as const;

function fieldError(name: string, raw: string): string {
  const v = raw.trim();
  if (name === 'nome') return v ? '' : MESSAGES.nome;
  if (name === 'email') return EMAIL_RE.test(v) ? '' : MESSAGES.email;
  if (name === 'mensagem') return v.length >= 10 ? '' : MESSAGES.mensagem;
  return '';
}

function showFieldError(f: HTMLInputElement | HTMLTextAreaElement, msg: string) {
  f.setAttribute('aria-invalid', String(msg !== ''));
  const out = form?.querySelector<HTMLElement>(`[data-error-for="${f.name}"]`);
  if (out) out.textContent = msg;
}

const VALIDATED = ['nome', 'email', 'mensagem'];

function setupContact() {
  $$<HTMLButtonElement>('[data-intent]').forEach((b) =>
    b.addEventListener('click', () => selectIntent(b.dataset.intent as 'projeto' | 'parceria')),
  );
  form?.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).name === 'tipo') updateMessageLabel();
  });

  // valida ao sair do campo (não a cada tecla) e limpa o erro assim que a pessoa volta a digitar
  form?.addEventListener('focusout', (e) => {
    const f = e.target as HTMLInputElement | HTMLTextAreaElement;
    if (VALIDATED.includes(f.name)) showFieldError(f, fieldError(f.name, f.value));
  });
  form?.addEventListener('input', (e) => {
    const f = e.target as HTMLInputElement | HTMLTextAreaElement;
    if (!VALIDATED.includes(f.name)) return;
    if (f.getAttribute('aria-invalid') === 'true') showFieldError(f, '');
    if (form.dataset.state !== 'idle') setFormState('idle');
  });

  const channels = $<HTMLUListElement>('[data-channels]');
  if (channels) {
    const items: string[] = [];
    if (CONTACT.email) items.push(`<li><a href="mailto:${CONTACT.email}">${CONTACT.email}</a></li>`);
    if (CONTACT.whatsapp)
      items.push(`<li><a href="https://wa.me/${CONTACT.whatsapp}" target="_blank" rel="noopener">WhatsApp</a></li>`);
    if (CONTACT.instagram) items.push(`<li><a href="${CONTACT.instagram}" target="_blank" rel="noopener">Instagram</a></li>`);
    if (CONTACT.linkedin) items.push(`<li><a href="${CONTACT.linkedin}" target="_blank" rel="noopener">LinkedIn</a></li>`);
    channels.innerHTML = items.join('');
    channels.hidden = items.length === 0;
  }

  const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!CONTACT.email && submit) {
    // Nenhum canal oficial documentado ainda: nunca fingir que a mensagem foi enviada.
    submit.disabled = true;
    setFormState('idle', 'O canal de envio será habilitado em breve.');
    if (import.meta.env.DEV) console.info('[creatix] Preencha CONTACT.email em src/config/site.ts para habilitar o formulário.');
  }

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form || !CONTACT.email) return;
    let firstInvalid: HTMLInputElement | HTMLTextAreaElement | null = null;
    for (const f of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
      // normaliza antes de validar
      if (f.type !== 'radio') f.value = f.value.trim();
      if (f.name === 'email') f.value = f.value.toLowerCase();
      if (!VALIDATED.includes(f.name)) continue;
      const msg = fieldError(f.name, f.value);
      showFieldError(f, msg);
      if (msg && !firstInvalid) firstInvalid = f;
    }
    if (firstInvalid) {
      setFormState('error', 'Revise os campos destacados e tente de novo.');
      firstInvalid.focus();
      return;
    }
    setFormState('sending', 'Preparando a mensagem…');
    const data = new FormData(form);
    const tipo = data.get('tipo') === 'parceria' ? 'Oportunidade de parceria' : 'Solicitação de proposta';
    const body = [
      `Nome: ${data.get('nome')}`,
      `E-mail: ${data.get('email')}`,
      data.get('empresa') ? `Empresa: ${data.get('empresa')}` : '',
      '',
      String(data.get('mensagem') ?? ''),
    ]
      .filter((l, i) => l !== '' || i === 3)
      .join('\n');
    window.location.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(`[Site] ${tipo}`)}&body=${encodeURIComponent(body)}`;
    setFormState('success', 'Abrimos seu app de e-mail com a mensagem pronta. É só enviar.');
  });
}

/* ------------------------------------------------------------------ projects */

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function renderProjects() {
  const host = $<HTMLElement>('[data-projects]');
  if (!host) return;
  if (!PROJECTS.length) {
    host.innerHTML = `
      <div class="projects-empty">
        <p>Os primeiros projetos serão publicados aqui em breve.</p>
        <a href="#contato">Fale com a Creatix</a>
      </div>`;
    return;
  }
  host.innerHTML = `<ul class="project-list">${PROJECTS.map(
    (p) => `
      <li class="project">
        <div class="project__head"><h3>${escapeHtml(p.name)}</h3><span class="project__meta">${escapeHtml(p.kind)} · ${escapeHtml(p.stage)}</span></div>
        <p>${escapeHtml(p.summary)}</p>
        <span class="project__tags">${p.tags.map(escapeHtml).join(' · ')}</span>
        ${p.url ? `<p><a href="${encodeURI(p.url)}" target="_blank" rel="noopener">Conhecer ${escapeHtml(p.name)}</a></p>` : ''}
      </li>`,
  ).join('')}</ul>`;
}

/* ------------------------------------------------------------------ 3D */

function detectTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || window.innerWidth < 760;
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  if (weak && (coarse || small)) return 'low';
  if (coarse || small) return 'mobile';
  return weak ? 'low' : 'high';
}

function supportsWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ intro */

let introEnded = false;
let sceneStarted = false;

function mountThemeExplorer() {
  // Substituído estaticamente no build: em produção a condição é `false` e o import dinâmico é removido.
  if (import.meta.env.DEV || import.meta.env.VITE_THEME_EXPLORER === 'true') {
    import('./dev/themeExplorer').then((m) => m.mountThemeExplorer(() => experience));
  }
}

/** intro → intro-out (900 ms: cabeçalho e título do hero entram) → nada. */
function endIntro() {
  if (introEnded) return;
  introEnded = true;
  window.removeEventListener('wheel', onIntroInput);
  window.removeEventListener('touchstart', onIntroInput);
  window.removeEventListener('keydown', onIntroInput);
  root.classList.add('intro-out');
  root.classList.remove('intro');
  window.setTimeout(() => root.classList.remove('intro-out'), 900);
  mountThemeExplorer();
}

function onIntroInput() {
  experience?.skipIntro();
}

async function startScene() {
  const canvas = $<HTMLCanvasElement>('#scene');
  if (!canvas || !supportsWebGL2()) {
    root.classList.add('no-webgl');
    endIntro();
    return;
  }
  try {
    const { Experience } = await import('./three/Experience');
    experience = new Experience(canvas, {
      tier: detectTier(),
      reducedMotion,
      // se a interface já foi liberada (WebGL lento), a logo aparece pronta, sem refazer a intro
      skipIntro: introEnded,
      onIntroDone: () => (reducedMotion ? window.setTimeout(endIntro, 600) : endIntro()),
    });
    measureAnchors();
    experience.setState(stateFromScroll(window.scrollY, anchors));
    experience.setHighlight(activeStep());
    experience.start();
    sceneStarted = true;
    root.classList.add('webgl-ready');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      experience?.stop();
      root.classList.remove('webgl-ready');
      root.classList.add('no-webgl');
      endIntro();
    });
  } catch (err) {
    console.warn('[creatix] 3D desativado:', err);
    root.classList.add('no-webgl');
    endIntro();
  }
}

/* ------------------------------------------------------------------ boot */

setupReveals();
setupMenu();
setupContact();
renderProjects();
const year = $<HTMLElement>('[data-year]');
if (year) year.textContent = String(new Date().getFullYear());

measureAnchors();
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', () => {
  measureAnchors();
  onScroll();
});
new ResizeObserver(() => {
  measureAnchors();
  onScroll();
}).observe(document.body);

if (!reducedMotion) {
  window.addEventListener('wheel', onIntroInput, { passive: true });
  window.addEventListener('touchstart', onIntroInput, { passive: true });
  window.addEventListener('keydown', onIntroInput);
}

// Deixa a página pintar primeiro; o bundle 3D carrega logo depois.
const idle = (cb: () => void) => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 600 });
  else setTimeout(cb, 120);
};
if (document.readyState === 'complete') idle(startScene);
else window.addEventListener('load', () => idle(startScene), { once: true });

// Rede de segurança: se o WebGL não iniciar em 2,5 s, libera a interface (fica a logo estática de fallback).
window.setTimeout(() => {
  if (!sceneStarted) endIntro();
}, 2500);
// E nunca deixa a página presa na intro.
window.setTimeout(endIntro, 15000);
