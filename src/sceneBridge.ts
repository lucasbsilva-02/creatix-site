/**
 * Ponte entre a página (DOM) e a cena 3D (Three.js, carregada sob demanda).
 * Dono: a trilha da cena. A página só chama initScene() e os métodos do objeto retornado.
 *
 * Contratos com o DOM (ver docs/PLAN-v3.md §6):
 *  - section[data-state="N"]            estados narrativos 0–11
 *  - [data-stage="N"]                   caixa (invisível) onde o objeto do estado N deve caber
 *  - html.intro / html.intro-out         fases da abertura (a página esconde a UI via CSS)
 *  - html[data-logo="dom"|"webgl"]        quem desenha o símbolo nos momentos planos
 *  - html.lockup-reveal                 dispara a revelação do wordmark (CSS)
 *  - evento 'creatix:themechange'       a cena relê as variáveis CSS do tema
 */
import { stateFromScroll, type Anchor } from './three/scrollState';
import type { Experience, Tier } from './three/Experience';

const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];

let experience: Experience | null = null;
let onIntroEndCb: () => void = () => {};

/* ------------------------------------------------------------------ scroll → estado */

let anchors: Anchor[] = [];

function measureAnchors() {
  const vh = window.innerHeight;
  const max = Math.max(0, document.documentElement.scrollHeight - vh);
  const list: Anchor[] = [];
  for (const el of $$<HTMLElement>('section[data-state]')) {
    const state = Number(el.dataset.state);
    const top = el.getBoundingClientRect().top + window.scrollY;
    const h = el.offsetHeight;
    if (state === 0) {
      list.push({ state, scroll: 0 });
      continue;
    }
    // Uma seção "possui" a cena desde o momento em que preenche a viewport até começar a sair.
    const enter = top - Math.max(0, vh - h) / 2;
    list.push({ state, scroll: Math.min(max, Math.max(0, enter)) });
    if (h > vh * 1.15) list.push({ state, scroll: Math.min(max, top + h - vh * 1.05) });
  }
  anchors = list;
}

/* ------------------------------------------------------------------ 3D */

function detectTier(): Tier {
  if (import.meta.env.DEV) {
    // somente em desenvolvimento: ?tier=high|mobile|low força o tier (testes visuais)
    const forced = new URLSearchParams(location.search).get('tier');
    if (forced === 'high' || forced === 'mobile' || forced === 'low') return forced;
  }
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

/* ------------------------------------------------------------------ abertura */

/**
 * O 3D tem 3,0 s para começar (o chunk three é o primeiro item do loading; PLAN-v5 §2); depois disso a abertura
 * curta em DOM assume. Com o 3D ativo, a abertura em si espera o criticalReady (gate dentro da cena).
 */
const LOAD_BUDGET_MS = 3000;
/** Duração da abertura curta de fallback. */
const FALLBACK_INTRO_MS = 1200;
/** Duração da abertura com movimento reduzido. */
const REDUCED_INTRO_MS = 800;

let introEnded = false;
let sceneStarted = false;
let fallbackTimer = 0;
let fallbackTaken = false;

/** intro → intro-out (cabeçalho e título do hero entram, em escalonamento, só depois do FLIP do lockup) → nada. */
function endIntro() {
  if (introEnded) return;
  introEnded = true;
  window.clearTimeout(fallbackTimer);
  window.removeEventListener('wheel', onIntroInput);
  window.removeEventListener('touchstart', onIntroInput);
  window.removeEventListener('keydown', onIntroInput);
  root.classList.add('intro-out');
  root.classList.remove('intro');
  window.setTimeout(() => root.classList.remove('intro-out'), 1800);
  onIntroEndCb();
}

/** Logo oficial em DOM + wordmark, sem 3D: usado sem WebGL, com 3D lento, com perda de contexto e com movimento reduzido. */
function domIntro(ms: number) {
  fallbackTaken = true;
  root.dataset.logo = 'dom';
  root.classList.add('lockup-reveal');
  window.setTimeout(endIntro, ms);
}

function onIntroInput() {
  experience?.skipIntro();
}

async function startScene() {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (!canvas || !supportsWebGL2()) {
    root.classList.add('no-webgl');
    if (!fallbackTaken) domIntro(FALLBACK_INTRO_MS);
    return;
  }
  try {
    const { Experience } = await import('./three/Experience');
    // Se o fallback já assumiu (3D demorou), a cena entra direto no estado atual, sem refazer a abertura.
    const skip = fallbackTaken || introEnded || reducedMotion;
    experience = new Experience(canvas, {
      tier: detectTier(),
      reducedMotion,
      skipIntro: skip,
      onIntroDone: endIntro,
    });
    window.clearTimeout(fallbackTimer);
    // somente em desenvolvimento (build --mode development para as medições): acesso à Experience para alternar recursos
    if (import.meta.env.DEV) (window as unknown as { __creatixExperience?: Experience }).__creatixExperience = experience;
    measureAnchors();
    experience.setState(stateFromScroll(window.scrollY, anchors));
    experience.setHighlight(highlight);
    experience.start();
    sceneStarted = true;
    root.classList.add('webgl-ready');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      experience?.dispose();
      experience = null;
      root.classList.remove('webgl-ready');
      root.classList.add('no-webgl');
      root.dataset.logo = 'dom';
      root.classList.add('lockup-reveal');
      endIntro();
    });
  } catch (err) {
    console.warn('[creatix] 3D desativado:', err);
    root.classList.add('no-webgl');
    if (!fallbackTaken) domIntro(FALLBACK_INTRO_MS);
    else root.dataset.logo = 'dom';
  }
}

export interface SceneBridge {
  /** chamar a cada frame de scroll (já agrupado em rAF pela página) */
  update(scrollY: number): void;
  /** etapa ativa do processo (-1 = nenhuma) */
  setHighlight(step: number): void;
  /** recalcular âncoras (resize / mudança de layout) */
  measure(): void;
  getExperience(): Experience | null;
  /** (testes) rolagem em que o estado contínuo vale `s`, pela inversa de stateFromScroll */
  scrollForState?(s: number): number;
}

let highlight = -1;

export function initScene(opts: { onIntroEnd: () => void }): SceneBridge {
  onIntroEndCb = opts.onIntroEnd;
  measureAnchors();

  if (reducedMotion) {
    // Sem vórtice, sem faixas: logo e wordmark no DOM de imediato; a interface entra em 800 ms.
    domIntro(REDUCED_INTRO_MS);
  } else {
    root.dataset.logo = 'webgl';
    window.addEventListener('wheel', onIntroInput, { passive: true });
    window.addEventListener('touchstart', onIntroInput, { passive: true });
    window.addEventListener('keydown', onIntroInput);
    // O 3D precisa começar em 2,0 s. Senão: logo oficial em DOM, wordmark revelado, interface em 1,2 s,
    // e a cena assume depois, direto no estado em que a página estiver.
    fallbackTimer = window.setTimeout(() => {
      if (!sceneStarted && !introEnded) domIntro(FALLBACK_INTRO_MS);
    }, LOAD_BUDGET_MS);
  }

  // Deixa a página pintar primeiro; o bundle 3D carrega logo depois.
  const idle = (cb: () => void) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 400 });
    else setTimeout(cb, 80);
  };
  if (document.readyState === 'complete') idle(startScene);
  else window.addEventListener('load', () => idle(startScene), { once: true });

  // Nunca deixa a página presa na abertura (≈ 9 s de abertura + até 6 s de espera pelo carregamento + o chunk).
  window.setTimeout(endIntro, 26000);
  document.addEventListener('creatix:themechange', () => experience?.refreshTheme());
  return {
    update: (y) => experience?.setState(stateFromScroll(y, anchors)),
    setHighlight: (s) => {
      highlight = s;
      experience?.setHighlight(s);
    },
    measure: measureAnchors,
    getExperience: () => experience,
    scrollForState: (s) => {
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      let lo = 0, hi = max;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (stateFromScroll(mid, anchors) < s) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    },
  };
}
