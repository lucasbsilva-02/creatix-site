import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import './styles/main.css';

import { CONTACT } from './config/site';
import { PROJECTS } from './content/projects';
import { initScene, type SceneBridge } from './sceneBridge';

const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];


/* ------------------------------------------------------------------ scroll director */

const topLinks = $$<HTMLAnchorElement>('.topnav a:not(.topnav__sheet-cta)');
const chapterSections = $$<HTMLElement>('[data-chapter-section]');
const topbar = $<HTMLElement>('[data-topbar]');
const steps = $$<HTMLElement>('[data-step]');
const processSection = $<HTMLElement>('#processo');
const groundSections = $$<HTMLElement>('section[data-ground]');

const desktopMQ = window.matchMedia('(min-width: 861px)');

/**
 * Geometria da página em coordenadas de documento, medida UMA vez (boot, resize, mudança de altura do corpo) e não
 * a cada quadro: o tratador de rolagem só faz aritmética com `scrollY`, sem getBoundingClientRect/offsetHeight (nenhum
 * layout ou recálculo de estilo forçado pela rolagem). Transformações de entrada (.reveal) não entram: usamos o
 * deslocamento de layout, que é o que a posição de rolagem realmente muda.
 */
interface Span { top: number; bottom: number }
const geo = {
  vh: window.innerHeight,
  topbarHalf: 0,
  chapters: [] as number[],
  grounds: [] as Span[],
  process: null as Span | null,
  stepMids: [] as number[],
  stepTops: [] as number[],
};

function docTop(el: HTMLElement): number {
  let y = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
  return y;
}
const spanOf = (el: HTMLElement): Span => {
  const top = docTop(el);
  return { top, bottom: top + el.offsetHeight };
};

function measureLayout() {
  geo.vh = window.innerHeight;
  geo.topbarHalf = (topbar?.offsetHeight ?? 0) / 2;
  geo.chapters = chapterSections.map(docTop);
  geo.grounds = groundSections.map(spanOf);
  geo.process = processSection ? spanOf(processSection) : null;
  geo.stepTops = steps.map(docTop);
  geo.stepMids = steps.map((s, i) => geo.stepTops[i] + s.offsetHeight / 2);
}

function currentChapter(y: number): string {
  const mid = geo.vh * 0.5;
  let id = 'inicio';
  for (let i = 0; i < chapterSections.length; i++) if (geo.chapters[i] - y <= mid) id = chapterSections[i].dataset.chapterSection!;
  return id;
}

/**
 * Etapa ativa do processo. Desktop: a seção é "sticky" e o progresso de scroll dentro dela escolhe a etapa.
 * Mobile: lista vertical, vale a etapa mais próxima do centro da tela.
 */
function activeStep(y: number): number {
  const p = geo.process;
  if (!p) return -1;
  const vh = geo.vh;
  const top = p.top - y;
  const bottom = p.bottom - y;
  if (bottom < vh * 0.3 || top > vh * 0.7) return -1;
  if (desktopMQ.matches) {
    const range = p.bottom - p.top - vh;
    const prog = range > 0 ? Math.min(1, Math.max(0, -top / range)) : 0;
    return Math.min(steps.length - 1, Math.floor(prog * steps.length));
  }
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < steps.length; i++) {
    const mid = geo.stepMids[i] - y;
    const d = Math.abs(mid - vh * 0.55);
    if (d < bestD && geo.stepTops[i] - y < vh * 0.85) {
      bestD = d;
      best = Number(steps[i].dataset.step);
    }
  }
  return best;
}

/**
 * O cabeçalho assume o "chão" (data-ground) da seção que está sob ele: base, s2, deep, band ou contrast.
 * No vão entre duas seções vale a mais próxima, o mesmo ponto onde o CSS troca a cor de fundo (meio do vão).
 */
function updateGround(y: number) {
  if (!topbar || !groundSections.length) return;
  if (root.classList.contains('menu-open')) {
    if (topbar.dataset.ground !== 'base') topbar.dataset.ground = 'base';
    return;
  }
  const probe = geo.topbarHalf;
  let ground = groundSections[0].dataset.ground!;
  let prevBottom = -Infinity;
  for (let i = 0; i < groundSections.length; i++) {
    const g = geo.grounds[i];
    const top = g.top - y;
    const boundary = Number.isFinite(prevBottom) ? (prevBottom + top) / 2 : top;
    if (boundary <= probe) ground = groundSections[i].dataset.ground!;
    prevBottom = g.bottom - y;
  }
  if (topbar.dataset.ground !== ground) topbar.dataset.ground = ground;
}

let lastChapter = '';
let lastStep = -2;
let lastScrolled: boolean | null = null;
let frameQueued = false;

/** Um único rAF por quadro (rolagem, resize e mudança de altura passam por aqui). Só lê `scrollY`; escreve só se mudou. */
function onScroll() {
  if (frameQueued) return;
  frameQueued = true;
  requestAnimationFrame(() => {
    frameQueued = false;
    const y = window.scrollY;
    const scrolled = y > geo.vh * 0.8;
    if (scrolled !== lastScrolled) {
      lastScrolled = scrolled;
      topbar?.classList.toggle('is-scrolled', scrolled);
    }
    updateGround(y);

    scene.update(y);

    const ch = currentChapter(y);
    if (ch !== lastChapter) {
      lastChapter = ch;
      for (const a of topLinks) {
        const on = a.getAttribute('href') === `#${ch}`;
        a.classList.toggle('is-current', on);
        if (on) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    }
    const st = activeStep(y);
    if (st !== lastStep) {
      lastStep = st;
      for (const s of steps) {
        const n = Number(s.dataset.step);
        s.classList.toggle('is-active', n === st && st >= 0);
        s.classList.toggle('is-done', n < st);
      }
      scene.setHighlight(st);
    }
  });
}

/** Mede a geometria (resize, ResizeObserver, fontes) uma vez por quadro, antes de processar a rolagem. */
let measureQueued = false;
function requestMeasure() {
  if (measureQueued) return;
  measureQueued = true;
  requestAnimationFrame(() => {
    measureQueued = false;
    measureLayout();
    scene.measure();
    onScroll();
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
  const header = topbar;
  if (!btn || !nav || !header) return;
  const mobileMQ = window.matchMedia('(max-width: 860px)');

  const set = (open: boolean, restoreFocus = false) => {
    btn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    root.classList.toggle('menu-open', open);
    btn.querySelector('.sr-only')!.textContent = open ? 'Fechar menu' : 'Abrir menu';
    // fora da folha, os links não entram na ordem de tabulação no mobile
    nav.toggleAttribute('inert', mobileMQ.matches && !open);
    if (open) nav.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
    else if (restoreFocus) btn.focus({ preventScroll: true });
    updateGround(window.scrollY);
  };
  const isOpen = () => btn.getAttribute('aria-expanded') === 'true';

  btn.addEventListener('click', () => set(!isOpen()));
  nav.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) set(false);
  });
  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      set(false, true);
      return;
    }
    if (e.key !== 'Tab') return;
    // foco preso na folha: brand, links, Contato, botão de menu
    const items = $$<HTMLElement>('a[href], button', header).filter((el) => el.offsetParent !== null || el === btn || nav.contains(el));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  });
  const onMQ = () => set(false);
  mobileMQ.addEventListener('change', onMQ);
  set(false);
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
    host.innerHTML = `<p class="projects-note">Os primeiros produtos e projetos serão apresentados aqui assim que forem publicados.</p>`;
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

/* ------------------------------------------------------------------ boot */

// Ferramentas de desenvolvimento (somem do build de produção): ?stages contorna os palcos, ?noscene não carrega a cena 3D.
const DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_THEME_EXPLORER === 'true';
const params = new URLSearchParams(window.location.search);
if (DEV_TOOLS && params.has('stages')) root.classList.add('dbg-stages');

function createScene(): SceneBridge {
  if (DEV_TOOLS && params.has('noscene')) {
    root.classList.add('no-webgl');
    root.classList.remove('intro');
    mountThemeExplorer();
    return { update() {}, setHighlight() {}, measure() {}, getExperience: () => null };
  }
  return initScene({ onIntroEnd: mountThemeExplorer });
}

function mountThemeExplorer() {
  // Substituído estaticamente no build: em produção a condição é `false` e o import dinâmico é removido.
  if (import.meta.env.DEV || import.meta.env.VITE_THEME_EXPLORER === 'true') {
    import('./dev/themeExplorer').then((m) => m.mountThemeExplorer());
  }
}

/** O link "Pular para o conteúdo" funciona também durante a abertura: espera a interface liberar e então foca o conteúdo. */
function setupSkipLink() {
  const link = $<HTMLAnchorElement>('.skip');
  const main = $<HTMLElement>('#conteudo');
  if (!link || !main) return;
  main.setAttribute('tabindex', '-1');
  link.addEventListener('click', (e) => {
    e.preventDefault();
    const go = () => {
      main.focus({ preventScroll: true });
      main.scrollIntoView({ behavior: 'auto', block: 'start' });
    };
    if (!root.classList.contains('intro')) return go();
    const started = performance.now();
    const wait = () => {
      if (!root.classList.contains('intro') || performance.now() - started > 27000) return go();
      requestAnimationFrame(wait);
    };
    wait();
  });
}

const scene = createScene();

measureLayout();
setupReveals();
setupMenu();
setupSkipLink();
setupContact();
renderProjects();
const year = $<HTMLElement>('[data-year]');
if (year) year.textContent = String(new Date().getFullYear());

scene.measure();
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', requestMeasure, { passive: true });
new ResizeObserver(requestMeasure).observe(document.body);
document.fonts?.ready.then(requestMeasure);
