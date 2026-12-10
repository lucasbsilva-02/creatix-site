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

const stateSections = $$<HTMLElement>('[data-state]');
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

const chapterLinks = $$<HTMLAnchorElement>('[data-chapter]');
const topLinks = $$<HTMLAnchorElement>('.topnav a:not(.topnav__cta)');
const chapterSections = $$<HTMLElement>('[data-chapter-section]');
const progressBar = $<HTMLElement>('[data-progress-bar]');
const topbar = $<HTMLElement>('[data-topbar]');
const steps = $$<HTMLElement>('[data-step]');
const processSection = $<HTMLElement>('#processo');

function currentChapter(): string {
  const mid = window.innerHeight * 0.5;
  let id = 'inicio';
  for (const s of chapterSections) if (s.getBoundingClientRect().top <= mid) id = s.dataset.chapterSection!;
  return id;
}

function activeStep(): number {
  if (!processSection) return -1;
  const r = processSection.getBoundingClientRect();
  const vh = window.innerHeight;
  if (r.bottom < vh * 0.3 || r.top > vh * 0.7) return -1;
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
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (progressBar) progressBar.style.transform = `scaleX(${Math.min(1, y / max)})`;
    topbar?.classList.toggle('is-scrolled', y > 24);

    experience?.setState(stateFromScroll(y, anchors));

    const ch = currentChapter();
    if (ch !== lastChapter) {
      lastChapter = ch;
      for (const a of chapterLinks) a.classList.toggle('is-current', a.dataset.chapter === ch);
      for (const a of topLinks) a.classList.toggle('is-current', a.getAttribute('href') === `#${ch}`);
      for (const a of chapterLinks) a.toggleAttribute('aria-current', a.dataset.chapter === ch);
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
  const targets = $$<HTMLElement>('.scene, .step, .model, .contact');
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

function setupContact() {
  $$<HTMLButtonElement>('[data-intent]').forEach((b) =>
    b.addEventListener('click', () => selectIntent(b.dataset.intent as 'projeto' | 'parceria')),
  );
  form?.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).name === 'tipo') updateMessageLabel();
  });

  const channels = $<HTMLUListElement>('[data-channels]');
  if (channels) {
    const items: string[] = [];
    if (CONTACT.email) items.push(`<li>E-mail: <a href="mailto:${CONTACT.email}">${CONTACT.email}</a></li>`);
    if (CONTACT.whatsapp)
      items.push(`<li><a href="https://wa.me/${CONTACT.whatsapp}" target="_blank" rel="noopener">WhatsApp</a></li>`);
    if (CONTACT.instagram) items.push(`<li><a href="${CONTACT.instagram}" target="_blank" rel="noopener">Instagram</a></li>`);
    if (CONTACT.linkedin) items.push(`<li><a href="${CONTACT.linkedin}" target="_blank" rel="noopener">LinkedIn</a></li>`);
    channels.innerHTML = items.join('');
    channels.hidden = items.length === 0;
  }

  const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!CONTACT.email && submit) {
    // No official channel documented yet: never pretend the message was sent.
    submit.disabled = true;
    if (status) status.textContent = 'O canal de envio será habilitado em breve.';
    if (import.meta.env.DEV) console.info('[creatix] Preencha CONTACT.email em src/config/site.ts para habilitar o formulário.');
  }

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form || !CONTACT.email) return;
    let firstInvalid: HTMLInputElement | HTMLTextAreaElement | null = null;
    for (const f of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[required], textarea[required]')) {
      const ok = f.checkValidity() && f.value.trim() !== '';
      f.setAttribute('aria-invalid', String(!ok));
      if (!ok && !firstInvalid) firstInvalid = f;
    }
    if (firstInvalid) {
      status?.classList.add('is-error');
      if (status) status.textContent = 'Preencha nome, um e-mail válido e a mensagem.';
      firstInvalid.focus();
      return;
    }
    status?.classList.remove('is-error');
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
    if (status) status.textContent = 'Abrimos seu aplicativo de e-mail com a mensagem pronta para envio.';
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
        <p>Os projetos serão apresentados aqui à medida que forem documentados para publicação.</p>
        <a href="#contato">Tem uma ideia que pode ser a próxima? Fale com a gente.</a>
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

async function startScene() {
  const canvas = $<HTMLCanvasElement>('#scene');
  if (!canvas || !supportsWebGL2()) {
    root.classList.add('no-webgl');
    root.classList.remove('intro-pending');
    return;
  }
  try {
    const { Experience } = await import('./three/Experience');
    experience = new Experience(canvas, {
      tier: detectTier(),
      reducedMotion,
      onIntroDone: () => root.classList.remove('intro-pending'),
    });
    measureAnchors();
    experience.setState(stateFromScroll(window.scrollY, anchors));
    experience.setHighlight(activeStep());
    experience.start();
    root.classList.add('webgl-ready');
    // reveal hero copy as the band reaches the symbol, even if the intro is still finishing
    window.setTimeout(() => root.classList.remove('intro-pending'), reducedMotion ? 0 : 2600);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      experience?.stop();
      root.classList.remove('webgl-ready');
      root.classList.add('no-webgl');
    });
  } catch (err) {
    console.warn('[creatix] 3D desativado:', err);
    root.classList.add('no-webgl');
    root.classList.remove('intro-pending');
  }
}

/* ------------------------------------------------------------------ boot */

if (!reducedMotion) root.classList.add('intro-pending');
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

// Let the page paint first; the 3D bundle loads right after.
const idle = (cb: () => void) => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 600 });
  else setTimeout(cb, 120);
};
if (document.readyState === 'complete') idle(startScene);
else window.addEventListener('load', () => idle(startScene), { once: true });

// safety net: never keep the hero copy hidden
window.setTimeout(() => root.classList.remove('intro-pending'), 5000);
